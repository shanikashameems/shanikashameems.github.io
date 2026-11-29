(() => {
  const archive = window.ARCHIVE_DATA;
  if (!archive) return;

  const $ = (selector, root = document) => root.querySelector(selector);
  const $$ = (selector, root = document) => Array.from(root.querySelectorAll(selector));
  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const gsap = window.gsap;
  const ScrollTrigger = window.ScrollTrigger;
  const motion = Boolean(gsap && !reduced);
  if (gsap && ScrollTrigger) gsap.registerPlugin(ScrollTrigger);

  const escapeHTML = value => String(value == null ? "" : value).replace(/[&<>"']/g, character => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  }[character]));

  const plainText = html => {
    const node = document.createElement("div");
    node.innerHTML = html || "";
    return (node.textContent || "").replace(/\s+/g, " ").trim();
  };

  const formatDate = date => new Intl.DateTimeFormat("en", { day: "2-digit", month: "short", year: "numeric", timeZone: "UTC" }).format(new Date(date + "T12:00:00Z")).toUpperCase();
  const readingTime = html => Math.max(1, Math.ceil(plainText(html).split(/\s+/).filter(Boolean).length / 200));
  const newestFirst = items => items.slice().sort((a, b) => Date.parse(b.date + "T00:00:00Z") - Date.parse(a.date + "T00:00:00Z"));
  const essays = newestFirst(archive.essays || []);
  const books = (archive.books || []).slice();
  const essaysById = new Map(essays.map(post => [post.id, post]));
  const views = new Map($$("[data-view]").map(view => [view.dataset.view, view]));
  const navLinks = $$("[data-view-link]");
  const nav = $(".main-nav");
  const navIndicator = $("#nav-indicator");
  const mobileToggle = $("#mobile-nav-toggle");
  const readerDialog = $("#reader-dialog");
  const readerScroll = $("#reader-scroll");
  const bookDialog = $("#book-dialog");
  let activeView = "posts";
  let activeFilter = "all";
  let searchQuery = "";
  let transitionToken = 0;
  let previousBookTrigger = null;

  const getView = () => {
    const hash = location.hash.replace(/^#/, "").toLowerCase();
    if (hash === "contact") return "connect";
    if (hash === "notes") return "note";
    return views.has(hash) ? hash : "posts";
  };

  const moveNavIndicator = () => {
    const active = $('.main-nav a[aria-current="page"]');
    if (!active || window.innerWidth <= 700 || !navIndicator) return;
    if (motion) gsap.to(navIndicator, { x: active.offsetLeft, width: active.offsetWidth, duration: .65, ease: "power4.out", overwrite: true });
    else {
      navIndicator.style.transform = "translateX(" + active.offsetLeft + "px)";
      navIndicator.style.width = active.offsetWidth + "px";
    }
  };

  const animateReveals = root => {
    if (!motion || !ScrollTrigger || !root) return;
    const items = $$(".essay-card, .book-card, .social-card, .author-note-card, .mail-panel, .social-panel", root)
      .filter(item => item.dataset.revealReady !== "true");
    items.forEach(item => { item.dataset.revealReady = "true"; });
    if (items.length) gsap.fromTo(items, { opacity: 0, y: 22 }, {
      opacity: 1, y: 0, duration: .72, stagger: .055, ease: "power3.out", clearProps: "opacity,transform",
      scrollTrigger: { trigger: items[0], start: "top 90%", once: true }
    });
    requestAnimationFrame(() => ScrollTrigger.refresh());
  };

  const switchView = (target, options = {}) => {
    const name = views.has(target) ? target : "posts";
    const incoming = views.get(name);
    const outgoing = views.get(activeView);
    if (!incoming) return;
    if (name === activeView && !options.force) {
      nav?.classList.remove("is-open");
      mobileToggle?.setAttribute("aria-expanded", "false");
      return;
    }
    const token = ++transitionToken;
    navLinks.forEach(link => {
      if (link.dataset.viewLink === name) link.setAttribute("aria-current", "page");
      else link.removeAttribute("aria-current");
    });
    nav?.classList.remove("is-open");
    mobileToggle?.setAttribute("aria-expanded", "false");
    incoming.hidden = false;
    incoming.classList.add("is-active");
    if (outgoing && outgoing !== incoming) {
      outgoing.classList.remove("is-active");
      if (motion) {
        gsap.to(outgoing, { opacity: 0, y: -10, duration: .22, ease: "power2.in", onComplete: () => {
          if (token === transitionToken) outgoing.hidden = true;
          gsap.set(outgoing, { clearProps: "opacity,transform" });
        }});
        gsap.fromTo(incoming, { opacity: 0, y: 16 }, { opacity: 1, y: 0, duration: .64, delay: .05, ease: "power4.out", clearProps: "opacity,transform" });
      } else outgoing.hidden = true;
    }
    activeView = name;
    if (options.updateHash !== false && location.hash !== "#" + name) history.pushState(null, "", "#" + name);
    window.scrollTo({ top: 0, behavior: reduced ? "auto" : "smooth" });
    requestAnimationFrame(() => {
      moveNavIndicator();
      animateReveals(incoming);
      if (ScrollTrigger) ScrollTrigger.refresh();
    });
  };

  navLinks.forEach(link => link.addEventListener("click", event => {
    event.preventDefault();
    switchView(link.dataset.viewLink);
  }));

  $$('.brand[href="#posts"], .site-footer a[href="#posts"]').forEach(link => link.addEventListener("click", event => {
    if (activeView !== "posts") {
      event.preventDefault();
      switchView("posts");
    }
  }));

  window.addEventListener("hashchange", () => switchView(getView(), { updateHash: false }));
  window.addEventListener("popstate", () => switchView(getView(), { updateHash: false }));

  if (mobileToggle && nav) mobileToggle.addEventListener("click", () => {
    const open = nav.classList.toggle("is-open");
    mobileToggle.setAttribute("aria-expanded", String(open));
    mobileToggle.setAttribute("aria-label", open ? "Close navigation" : "Open navigation");
  });

  const filterButtons = $$(".filter-button");
  const filterIndicator = $("#filter-indicator");
  const postGrid = $("#essay-grid");
  const postSearch = $("#post-search");

  const moveFilterIndicator = () => {
    const active = $(".filter-button.is-active");
    if (!active || !filterIndicator) return;
    filterIndicator.style.width = active.offsetWidth + "px";
    filterIndicator.style.transform = "translateX(" + (active.offsetLeft - 4) + "px)";
  };

  const matchesPost = post => {
    const categoryMatch = activeFilter === "all" || post.category === activeFilter;
    const query = searchQuery.toLowerCase();
    const words = [post.title, post.excerpt, post.category, plainText(post.body)].join(" ").toLowerCase();
    return categoryMatch && (!query || words.includes(query));
  };

  const postCard = post => '<article class="essay-card" tabindex="0" role="button" aria-label="Read ' + escapeHTML(post.title) + '" data-essay-id="' + escapeHTML(post.id) + '">' +
    '<div class="essay-card-top"><span class="essay-category">' + escapeHTML(post.category || "Journal") + '</span><time datetime="' + escapeHTML(post.date) + '">' + formatDate(post.date) + '</time></div>' +
    '<h3>' + escapeHTML(post.title) + '</h3><p>' + escapeHTML(post.excerpt || "") + '</p>' +
    '<div class="essay-card-bottom"><span>' + readingTime(post.body) + ' MIN READ</span><span class="essay-open" aria-hidden="true">↗</span></div></article>';

  const renderPosts = () => {
    const visible = essays.filter(matchesPost);
    postGrid.innerHTML = visible.map(postCard).join("");
    $("#essay-count").textContent = String(visible.length).padStart(2, "0") + " / " + String(essays.length).padStart(2, "0");
    $("#essay-empty").hidden = visible.length > 0;
    const allCount = $('[data-filter-count="all"]');
    if (allCount) allCount.textContent = essays.length;
    animateReveals(postGrid);
    moveFilterIndicator();
  };

  filterButtons.forEach(button => button.addEventListener("click", () => {
    activeFilter = button.dataset.filter;
    filterButtons.forEach(item => {
      const selected = item === button;
      item.classList.toggle("is-active", selected);
      item.setAttribute("aria-pressed", String(selected));
    });
    renderPosts();
  }));

  postSearch.addEventListener("input", () => {
    searchQuery = postSearch.value.trim();
    renderPosts();
  });

  postGrid.addEventListener("click", event => {
    const card = event.target.closest("[data-essay-id]");
    if (card) openReader(card.dataset.essayId);
  });
  postGrid.addEventListener("keydown", event => {
    if ((event.key === "Enter" || event.key === " ") && event.target.matches("[data-essay-id]")) {
      event.preventDefault();
      openReader(event.target.dataset.essayId);
    }
  });

  const readerDate = $("#reader-date");
  const readerTime = $("#reader-reading-time");
  const readerCategory = $("#reader-category");
  const readerTitle = $("#reader-title");
  const readerExcerpt = $("#reader-excerpt");
  const readerBody = $("#reader-body");
  const readerProgress = $("#reader-progress");

  const updateReaderProgress = () => {
    const maxScroll = readerScroll.scrollHeight - readerScroll.clientHeight;
    const percent = maxScroll > 0 ? Math.min(100, Math.max(0, readerScroll.scrollTop / maxScroll * 100)) : 0;
    readerProgress.style.width = percent + "%";
  };

  const openReader = id => {
    const post = essaysById.get(id);
    if (!post || readerDialog.open) return;
    readerDate.textContent = formatDate(post.date);
    readerTime.textContent = readingTime(post.body) + " MIN READ";
    readerCategory.textContent = post.category || "Journal";
    readerTitle.textContent = post.title;
    readerExcerpt.textContent = post.excerpt || "";
    readerBody.innerHTML = post.body || "";
    readerScroll.scrollTop = 0;
    readerProgress.style.width = "0%";
    readerDialog.showModal();
    if (motion) gsap.fromTo(".reader-article", { opacity: 0, y: 20 }, { opacity: 1, y: 0, duration: .62, ease: "power4.out" });
    updateReaderProgress();
  };

  const closeReader = () => {
    if (!readerDialog.open) return;
    if (motion) gsap.to(".reader-article", { opacity: 0, y: 12, duration: .22, ease: "power2.in", onComplete: () => readerDialog.close() });
    else readerDialog.close();
  };

  $("#close-reader").addEventListener("click", closeReader);
  $("#reader-return").addEventListener("click", closeReader);
  readerDialog.addEventListener("cancel", event => {
    event.preventDefault();
    closeReader();
  });
  readerDialog.addEventListener("click", event => {
    if (event.target === readerDialog) closeReader();
  });
  readerScroll.addEventListener("scroll", updateReaderProgress, { passive: true });

  const bookGrid = $("#book-grid");
  bookGrid.innerHTML = books.map((book, index) =>
    '<button class="book-card" type="button" data-book-id="' + escapeHTML(book.id) + '" style="--book-hue:' + Number(book.hue || 155) + '" aria-haspopup="dialog">' +
      '<span class="book-spine"><span class="book-number">' + String(index + 1).padStart(2, "0") + '</span><strong>' + escapeHTML(book.title) + '</strong></span>' +
      '<span class="book-author">' + escapeHTML(book.author) + '</span>' +
      '<span class="book-card-bottom"><span class="status-pill ' + (book.status === "Finished" ? "is-finished" : "is-reading") + '">' + escapeHTML(book.status || "On the shelf") + '</span><span class="book-open-mark" aria-hidden="true">↗</span></span>' +
    '</button>'
  ).join("");
  $("#book-count").textContent = String(books.length).padStart(2, "0") + " TITLES INDEXED";
  $("#books-meta-count").textContent = String(books.length).padStart(2, "0") + " TITLES";

  const modalCard = $(".book-modal-card", bookDialog);
  const openBookModal = id => {
    const book = books.find(item => item.id === id);
    if (!book || bookDialog.open) return;
    previousBookTrigger = $('[data-book-id="' + CSS.escape(id) + '"]', bookGrid);
    $("#book-modal-title").textContent = book.title;
    $("#book-modal-author").textContent = book.author;
    $("#book-modal-description").textContent = book.description || "";
    $("#book-modal-takeaway").textContent = book.takeaway || "";
    $("#book-modal-status").textContent = String(book.status || "ON THE SHELF").toUpperCase();
    bookDialog.showModal();
    if (motion) gsap.fromTo(modalCard, { opacity: 0, scale: .92, y: 24 }, { opacity: 1, scale: 1, y: 0, duration: .55, ease: "power4.out", clearProps: "transform" });
    $("#close-book-dialog").focus();
  };

  const closeBookModal = () => {
    if (!bookDialog.open) return;
    if (motion) gsap.to(modalCard, { opacity: 0, scale: .96, y: 16, duration: .22, ease: "power2.in", onComplete: () => {
      bookDialog.close();
      gsap.set(modalCard, { clearProps: "all" });
      if (previousBookTrigger) previousBookTrigger.focus();
    }});
    else {
      bookDialog.close();
      if (previousBookTrigger) previousBookTrigger.focus();
    }
  };

  bookGrid.addEventListener("click", event => {
    const card = event.target.closest("[data-book-id]");
    if (card) openBookModal(card.dataset.bookId);
  });
  $("#close-book-dialog").addEventListener("click", closeBookModal);
  bookDialog.addEventListener("cancel", event => {
    event.preventDefault();
    closeBookModal();
  });
  bookDialog.addEventListener("click", event => {
    if (event.target === bookDialog) closeBookModal();
  });

  const email = "shanikashameem7@gmail.com";
  const copyButton = $("#copy-email");
  copyButton.addEventListener("click", async () => {
    try {
      await navigator.clipboard.writeText(email);
    } catch (error) {
      const fallback = document.createElement("textarea");
      fallback.value = email;
      fallback.style.position = "fixed";
      fallback.style.opacity = "0";
      document.body.appendChild(fallback);
      fallback.select();
      document.execCommand("copy");
      fallback.remove();
    }
    copyButton.classList.add("is-copied");
    $("#copy-email-label").textContent = "Copied!";
    setTimeout(() => {
      copyButton.classList.remove("is-copied");
      $("#copy-email-label").textContent = "Copy email";
    }, 2400);
  });

  $("#mail-compose-form").addEventListener("submit", event => {
    event.preventDefault();
    const form = event.currentTarget;
    if (!form.reportValidity()) return;
    const sender = $("#mail-name").value.trim();
    const senderEmail = $("#mail-address").value.trim();
    const subject = $("#mail-subject").value.trim();
    const message = $("#mail-message").value.trim();
    const body = "From: " + sender + "\nReply email: " + senderEmail + "\n\n" + message;
    const mailto = "mailto:" + email + "?subject=" + encodeURIComponent(subject) + "&body=" + encodeURIComponent(body);
    $("#mail-form-status").textContent = "Opening your email app with the message draft...";
    window.location.href = mailto;
  });

  $$(".send-button, .copy-email, .filter-button, .reader-return").forEach(element => {
    element.addEventListener("pointermove", event => {
      if (reduced || window.innerWidth <= 700) return;
      const rect = element.getBoundingClientRect();
      const dx = (event.clientX - rect.left - rect.width / 2) * .08;
      const dy = (event.clientY - rect.top - rect.height / 2) * .1;
      element.style.transform = "translate(" + dx + "px," + dy + "px)";
    });
    element.addEventListener("pointerleave", () => { element.style.transform = ""; });
  });

  const cursorOrb = $("#cursor-orb");
  if (cursorOrb && window.matchMedia("(pointer:fine)").matches) {
    window.addEventListener("pointermove", event => {
      cursorOrb.style.left = event.clientX + "px";
      cursorOrb.style.top = event.clientY + "px";
      cursorOrb.classList.add("is-visible");
    }, { passive: true });
    document.addEventListener("pointerover", event => {
      cursorOrb.classList.toggle("is-hover", Boolean(event.target.closest("a,button,[role=button]")));
    });
  }

  document.addEventListener("keydown", event => {
    if (event.key === "/" && activeView === "posts" && !readerDialog.open && !["INPUT", "TEXTAREA"].includes(document.activeElement.tagName)) {
      event.preventDefault();
      postSearch.focus();
    }
  });

  $("#current-year").textContent = String(new Date().getFullYear());
  renderPosts();
  const initialView = getView();
  views.forEach((view, key) => {
    const selected = key === initialView;
    view.hidden = !selected;
    view.classList.toggle("is-active", selected);
  });
  activeView = initialView;
  navLinks.forEach(link => {
    if (link.dataset.viewLink === activeView) link.setAttribute("aria-current", "page");
    else link.removeAttribute("aria-current");
  });
  requestAnimationFrame(() => {
    moveNavIndicator();
    animateReveals(views.get(activeView));
    if (ScrollTrigger) ScrollTrigger.refresh();
  });
  window.addEventListener("resize", () => {
    moveNavIndicator();
    moveFilterIndicator();
  }, { passive: true });

  const finishPreloader = () => {
    const preloader = $("#preloader");
    if (!preloader || preloader.classList.contains("is-leaving")) return;
    const progress = $("#preloader-progress");
    if (motion) gsap.to(progress, { width: "100%", duration: .45, ease: "power2.out", onComplete: () => preloader.classList.add("is-leaving") });
    else {
      progress.style.width = "100%";
      preloader.classList.add("is-leaving");
    }
    setTimeout(() => preloader.remove(), 1450);
  };
  window.addEventListener("load", finishPreloader, { once: true });
  if (document.readyState === "complete") finishPreloader();
  setTimeout(finishPreloader, 3200);
})();
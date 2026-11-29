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
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;"
  }[character]));

  const plainText = html => {
    const node = document.createElement("div");
    node.innerHTML = html || "";
    return (node.textContent || "").replace(/\s+/g, " ").trim();
  };

  const formatDate = date => new Intl.DateTimeFormat("en", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    timeZone: "UTC"
  }).format(new Date(date + "T12:00:00Z")).toUpperCase();

  const readingTime = html => Math.max(1, Math.ceil(plainText(html).split(/\s+/).filter(Boolean).length / 200));
  const newestFirst = items => items.slice().sort((a, b) => Date.parse(b.date + "T00:00:00Z") - Date.parse(a.date + "T00:00:00Z"));
  const essays = newestFirst(archive.essays || []);
  const notes = newestFirst(archive.fieldNotes || []);
  const books = (archive.books || []).slice();

  const views = new Map($$("[data-view]").map(view => [view.dataset.view, view]));
  const nav = $(".main-nav");
  const navLinks = $$("[data-view-link]");
  const navIndicator = $("#nav-indicator");
  const mobileToggle = $("#mobile-nav-toggle");
  const preloader = $("#preloader");
  const preloaderProgress = $("#preloader-progress");
  let activeView = "posts";
  let activeFilter = "all";
  let searchQuery = "";
  let activeBookIndex = 0;
  let dragState = null;
  let dragOffset = 0;
  let suppressBookClick = false;
  let transitionToken = 0;
  let detailRevealed = false;

  const normalizeView = value => {
    const target = String(value || "").replace(/^#/, "").toLowerCase();
    if (target === "notes") return "note";
    return views.has(target) ? target : "posts";
  };

  const moveNavIndicator = () => {
    const active = $('.main-nav a[aria-current="page"]');
    if (!active || !navIndicator || window.innerWidth <= 700) return;
    if (motion) {
      gsap.to(navIndicator, { x: active.offsetLeft, width: active.offsetWidth, duration: .65, ease: "power4.out", overwrite: true });
    } else {
      navIndicator.style.transform = "translateX(" + active.offsetLeft + "px)";
      navIndicator.style.width = active.offsetWidth + "px";
    }
  };

  const animateReveals = root => {
    if (!motion || !ScrollTrigger) return;
    const targets = $$(".essay-card, .author-note-card, .contact-card, .message-form, .book-detail-panel", root).filter(element => !element.dataset.revealed);
    targets.forEach(element => { element.dataset.revealed = "true"; });
    if (targets.length) {
      gsap.fromTo(targets, { y: 24, opacity: 0 }, {
        y: 0,
        opacity: 1,
        duration: .72,
        stagger: .065,
        ease: "power3.out",
        scrollTrigger: { trigger: targets[0], start: "top 88%", once: true }
      });
    }
    requestAnimationFrame(() => ScrollTrigger.refresh());
  };

  const switchView = (target, options = {}) => {
    const next = normalizeView(target);
    const incoming = views.get(next);
    const outgoing = views.get(activeView);
    if (!incoming) return;
    if (next === activeView && !options.force) {
      if (nav) nav.classList.remove("is-open");
      if (mobileToggle) mobileToggle.setAttribute("aria-expanded", "false");
      return;
    }
    const token = ++transitionToken;
    navLinks.forEach(link => {
      if (link.dataset.viewLink === next) link.setAttribute("aria-current", "page");
      else link.removeAttribute("aria-current");
    });
    if (nav) nav.classList.remove("is-open");
    if (mobileToggle) mobileToggle.setAttribute("aria-expanded", "false");
    incoming.hidden = false;
    incoming.classList.add("is-active");
    if (outgoing && outgoing !== incoming) {
      outgoing.classList.remove("is-active");
      if (motion) {
        gsap.to(outgoing, {
          opacity: 0,
          y: -10,
          duration: .22,
          ease: "power2.in",
          onComplete: () => {
            if (token === transitionToken) outgoing.hidden = true;
            gsap.set(outgoing, { clearProps: "opacity,transform" });
          }
        });
        gsap.fromTo(incoming, { opacity: 0, y: 18 }, {
          opacity: 1,
          y: 0,
          duration: .68,
          delay: .06,
          ease: "power4.out",
          clearProps: "opacity,transform"
        });
      } else {
        outgoing.hidden = true;
        incoming.style.opacity = "1";
        incoming.style.transform = "none";
      }
    }
    activeView = next;
    if (options.writeHash !== false && location.hash !== "#" + next) history.pushState(null, "", "#" + next);
    window.scrollTo({ top: 0, behavior: reduced ? "auto" : "smooth" });
    requestAnimationFrame(() => {
      moveNavIndicator();
      animateReveals(incoming);
      if (next === "books") updateBookCarousel();
      if (ScrollTrigger) ScrollTrigger.refresh();
    });
  };

  navLinks.forEach(link => link.addEventListener("click", event => {
    event.preventDefault();
    switchView(link.dataset.viewLink);
  }));

  $$('.brand[href="#posts"], .site-footer a[href="#posts"], .reader-header a[href="#posts"]').forEach(link => {
    link.addEventListener("click", event => {
      if (activeView !== "posts") {
        event.preventDefault();
        switchView("posts");
        if ($("#reader-dialog").open) closeReader();
      }
    });
  });

  window.addEventListener("hashchange", () => switchView(location.hash, { writeHash: false }));
  window.addEventListener("popstate", () => switchView(location.hash, { writeHash: false }));

  if (mobileToggle && nav) {
    mobileToggle.addEventListener("click", () => {
      const open = nav.classList.toggle("is-open");
      mobileToggle.setAttribute("aria-expanded", String(open));
      mobileToggle.setAttribute("aria-label", open ? "Close navigation" : "Open navigation");
    });
  }

  const filterBar = $("#essay-filters");
  const filterIndicator = $("#filter-indicator");
  const filterButtons = $$(".filter-button");
  const postGrid = $("#essay-grid");
  const postSearch = $("#post-search");
  const essayCount = $("#essay-count");
  const essayEmpty = $("#essay-empty");

  const matchesPost = post => {
    const categoryMatches = activeFilter === "all" || post.category === activeFilter;
    const query = searchQuery.toLowerCase();
    const text = [post.title, post.excerpt, post.category, plainText(post.body)].join(" ").toLowerCase();
    return categoryMatches && (!query || text.includes(query));
  };

  const postCard = post => {
    const category = escapeHTML(post.category || "Journal");
    return '<article class="essay-card" tabindex="0" role="button" aria-label="Read ' + escapeHTML(post.title) + '" data-essay-id="' + escapeHTML(post.id) + '">' +
      '<div class="essay-card-top"><span class="essay-category">' + category + '</span><time datetime="' + escapeHTML(post.date) + '">' + formatDate(post.date) + '</time></div>' +
      '<h3>' + escapeHTML(post.title) + '</h3>' +
      '<p>' + escapeHTML(post.excerpt || "") + '</p>' +
      '<div class="essay-card-bottom"><span>' + readingTime(post.body) + ' MIN READ</span><span class="essay-open" aria-hidden="true">↗</span></div>' +
      '</article>';
  };

  const moveFilterIndicator = () => {
    if (!filterBar || !filterIndicator) return;
    const active = $(".filter-button.is-active", filterBar);
    if (!active) return;
    filterIndicator.style.width = active.offsetWidth + "px";
    filterIndicator.style.transform = "translateX(" + (active.offsetLeft - 4) + "px)";
  };

  const renderPosts = () => {
    const visible = essays.filter(matchesPost);
    postGrid.innerHTML = visible.map(postCard).join("");
    essayCount.textContent = String(visible.length).padStart(2, "0") + " / " + String(essays.length).padStart(2, "0");
    essayEmpty.hidden = visible.length !== 0;
    animateReveals(postGrid);
    moveFilterIndicator();
  };

  filterButtons.forEach(button => button.addEventListener("click", () => {
    activeFilter = button.dataset.filter;
    filterButtons.forEach(item => {
      const active = item === button;
      item.classList.toggle("is-active", active);
      item.setAttribute("aria-pressed", String(active));
    });
    renderPosts();
  }));

  if (postSearch) postSearch.addEventListener("input", () => {
    searchQuery = postSearch.value.trim();
    renderPosts();
  });

  if (postGrid) {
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
  }

  const readerDialog = $("#reader-dialog");
  const readerScroll = $("#reader-scroll");
  const readerProgress = $("#reader-progress");
  const readerDate = $("#reader-date");
  const readerTime = $("#reader-reading-time");
  const readerCategory = $("#reader-category");
  const readerTitle = $("#reader-title");
  const readerExcerpt = $("#reader-excerpt");
  const readerBody = $("#reader-body");

  const updateReaderProgress = () => {
    if (!readerScroll || !readerProgress) return;
    const maxScroll = readerScroll.scrollHeight - readerScroll.clientHeight;
    const percent = maxScroll > 0 ? Math.min(100, Math.max(0, readerScroll.scrollTop / maxScroll * 100)) : 0;
    readerProgress.style.width = percent + "%";
  };

  const openReader = id => {
    const post = essays.find(item => item.id === id);
    if (!post || !readerDialog) return;
    readerDate.textContent = formatDate(post.date);
    readerTime.textContent = readingTime(post.body) + " MIN READ";
    readerCategory.textContent = post.category || "Journal";
    readerTitle.textContent = post.title;
    readerExcerpt.textContent = post.excerpt || "";
    readerBody.innerHTML = post.body || "";
    readerScroll.scrollTop = 0;
    updateReaderProgress();
    readerDialog.showModal();
    document.body.classList.add("reader-open");
    requestAnimationFrame(() => readerDialog.classList.add("is-ready"));
  };

  const closeReader = () => {
    if (!readerDialog || !readerDialog.open) return;
    readerDialog.close();
    document.body.classList.remove("reader-open");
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

  const notesGrid = $("#field-note-grid");
  if (notesGrid) {
    notesGrid.innerHTML = notes.map((note, index) =>
      '<article class="field-note-card"><span class="field-note-index">' + String(index + 1).padStart(2, "0") + '</span><time datetime="' + escapeHTML(note.date) + '">' + formatDate(note.date) + '</time><p>' + escapeHTML(note.text) + '</p><span class="field-note-source">' + escapeHTML(note.sourceLabel || "FIELD NOTE") + '</span></article>'
    ).join("");
  }

  const bookTrack = $("#book-track");
  const bookStage = $("#book-stage");
  const carousel = $("#book-carousel");
  const bookDetailPanel = $("#book-detail-panel");
  const bookDetailTitle = $("#book-detail-title");
  const bookDetailAuthor = $("#book-detail-author");
  const bookDetailDescription = $("#book-detail-description");
  const bookDetailTakeaway = $("#book-detail-takeaway");
  const bookDetailStatus = $("#book-detail-status");
  const bookCount = $("#book-count");
  const bookActiveIndex = $("#book-active-index");
  const bookActiveTitle = $("#book-active-title");
  const carouselProgress = $("#carousel-progress");

  const bookMarkup = (book, index) =>
    '<button class="book-card" type="button" data-book-index="' + index + '" aria-label="View ' + escapeHTML(book.title) + ' by ' + escapeHTML(book.author) + '" aria-pressed="false" style="--hue:' + Number(book.hue || 140) + '">' +
      '<span class="book-object">' +
        '<span class="book-page-edge"></span>' +
        '<span class="book-cover">' +
          '<span class="book-spine-light"></span><span class="book-glint"></span>' +
          '<span class="book-cover-top"><span>SHANIKA&#39;S SHELF</span><span>' + String(index + 1).padStart(2, "0") + '</span></span>' +
          '<span><span class="book-cover-title">' + escapeHTML(book.title) + '</span><span class="book-cover-author">' + escapeHTML(book.author) + '</span></span>' +
          '<span class="book-emblem"></span>' +
          '<span class="book-cover-bottom"><span>READING ARCHIVE</span><span>VOL. ' + String(index + 1).padStart(2, "0") + '</span></span>' +
        '</span>' +
      '</span>' +
    '</button>';

  if (bookTrack) {
    bookTrack.innerHTML = books.map(bookMarkup).join("");
    bookCount.textContent = String(books.length).padStart(2, "0") + " TITLES INDEXED";
  }

  const updateBookCarousel = () => {
    if (!bookTrack) return;
    const cards = $$(".book-card", bookTrack);
    const total = books.length;
    cards.forEach((card, index) => {
      let offset = index - activeBookIndex;
      if (offset > total / 2) offset -= total;
      if (offset < -total / 2) offset += total;
      const distance = Math.abs(offset);
      const scale = Math.max(.62, 1 - distance * .105);
      const opacity = distance > 3 ? 0 : Math.max(.15, 1 - distance * .23);
      card.style.setProperty("--x", (offset * 174 + dragOffset * .42) + "px");
      card.style.setProperty("--z", (-distance * 118) + "px");
      card.style.setProperty("--rotation", (offset * -24) + "deg");
      card.style.setProperty("--scale", scale);
      card.style.setProperty("--opacity", opacity);
      card.style.setProperty("--depth", 100 - distance);
      card.style.pointerEvents = distance > 3 ? "none" : "auto";
      card.setAttribute("aria-pressed", String(index === activeBookIndex));
    });
    bookActiveIndex.textContent = String(activeBookIndex + 1).padStart(2, "0") + " / " + String(total).padStart(2, "0");
    bookActiveTitle.textContent = books[activeBookIndex] ? books[activeBookIndex].title : "";
    carouselProgress.style.width = ((activeBookIndex + 1) / Math.max(1, total) * 100) + "%";
  };

  const selectBook = (index, reveal = true) => {
    if (!books.length) return;
    activeBookIndex = (index + books.length) % books.length;
    dragOffset = 0;
    updateBookCarousel();
    const book = books[activeBookIndex];
    if (reveal && bookDetailPanel) {
      bookDetailPanel.hidden = false;
      detailRevealed = true;
      bookDetailTitle.textContent = book.title;
      bookDetailAuthor.textContent = book.author;
      bookDetailDescription.textContent = book.description || "";
      bookDetailTakeaway.textContent = book.takeaway || "";
      bookDetailStatus.textContent = String(book.status || "ON THE SHELF").toUpperCase();
      if (motion) gsap.fromTo(bookDetailPanel, { opacity: 0, y: 18 }, { opacity: 1, y: 0, duration: .55, ease: "power3.out" });
    }
    const activeCard = $('.book-card[data-book-index="' + activeBookIndex + '"]', bookTrack);
    if (activeCard) {
      activeCard.classList.remove("is-glitch");
      void activeCard.offsetWidth;
      activeCard.classList.add("is-glitch");
      setTimeout(() => activeCard.classList.remove("is-glitch"), 500);
    }
  };

  $("#book-prev").addEventListener("click", () => selectBook(activeBookIndex - 1, detailRevealed));
  $("#book-next").addEventListener("click", () => selectBook(activeBookIndex + 1, detailRevealed));

  if (bookTrack) {
    bookTrack.addEventListener("click", event => {
      if (suppressBookClick) {
        suppressBookClick = false;
        return;
      }
      const card = event.target.closest("[data-book-index]");
      if (card) selectBook(Number(card.dataset.bookIndex), true);
    });
    bookTrack.addEventListener("pointermove", event => {
      const card = event.target.closest("[data-book-index]");
      if (!card || dragState) return;
      const rect = card.getBoundingClientRect();
      const x = (event.clientX - rect.left) / rect.width;
      const y = (event.clientY - rect.top) / rect.height;
      const object = $(".book-object", card);
      const cover = $(".book-cover", card);
      object.style.setProperty("--tilt-x", ((.5 - y) * 9) + "deg");
      object.style.setProperty("--tilt-y", ((x - .5) * 12) + "deg");
      cover.style.setProperty("--mx", (x * 100) + "%");
      cover.style.setProperty("--my", (y * 100) + "%");
    });
    bookTrack.addEventListener("pointerleave", () => {
      $$(".book-object", bookTrack).forEach(object => {
        object.style.setProperty("--tilt-x", "0deg");
        object.style.setProperty("--tilt-y", "0deg");
      });
    });
  }

  if (carousel) {
    carousel.addEventListener("pointerdown", event => {
      if (event.target.closest(".carousel-control")) return;
      dragState = { x: event.clientX, pointerId: event.pointerId };
      dragOffset = 0;
      carousel.setPointerCapture(event.pointerId);
    });
    carousel.addEventListener("pointermove", event => {
      if (!dragState) return;
      dragOffset = event.clientX - dragState.x;
      updateBookCarousel();
    });
    const finishDrag = event => {
      if (!dragState) return;
      const delta = event.clientX - dragState.x;
      dragState = null;
      if (Math.abs(delta) > 38) {
        suppressBookClick = true;
        selectBook(activeBookIndex + (delta < 0 ? 1 : -1), detailRevealed);
        setTimeout(() => { suppressBookClick = false; }, 100);
      } else {
        dragOffset = 0;
        updateBookCarousel();
      }
    };
    carousel.addEventListener("pointerup", finishDrag);
    carousel.addEventListener("pointercancel", () => {
      dragState = null;
      dragOffset = 0;
      updateBookCarousel();
    });
    carousel.addEventListener("wheel", event => {
      if (Math.abs(event.deltaY) < 18 && Math.abs(event.deltaX) < 18) return;
      event.preventDefault();
      selectBook(activeBookIndex + ((event.deltaY + event.deltaX) > 0 ? 1 : -1), detailRevealed);
    }, { passive: false });
    carousel.addEventListener("keydown", event => {
      if (event.key === "ArrowRight") {
        event.preventDefault();
        selectBook(activeBookIndex + 1, detailRevealed);
      }
      if (event.key === "ArrowLeft") {
        event.preventDefault();
        selectBook(activeBookIndex - 1, detailRevealed);
      }
    });
  }

  document.addEventListener("keydown", event => {
    if (event.key === "/" && activeView === "posts" && !readerDialog.open && !["INPUT", "TEXTAREA"].includes(document.activeElement.tagName)) {
      event.preventDefault();
      postSearch.focus();
    }
    if (!readerDialog.open && activeView === "books" && event.target === document.body) {
      if (event.key === "ArrowRight") selectBook(activeBookIndex + 1, detailRevealed);
      if (event.key === "ArrowLeft") selectBook(activeBookIndex - 1, detailRevealed);
    }
  });

  const copyButton = $("#copy-email");
  const emailAddress = "shanikashameem7@gmail.com";
  if (copyButton) {
    copyButton.addEventListener("click", async () => {
      try {
        await navigator.clipboard.writeText(emailAddress);
      } catch (error) {
        const fallback = document.createElement("textarea");
        fallback.value = emailAddress;
        fallback.style.position = "fixed";
        fallback.style.opacity = "0";
        document.body.appendChild(fallback);
        fallback.select();
        document.execCommand("copy");
        fallback.remove();
      }
      copyButton.classList.add("is-copied");
      $("#copy-email-label").textContent = "Email address copied";
      setTimeout(() => {
        copyButton.classList.remove("is-copied");
        $("#copy-email-label").textContent = "Copy email address";
      }, 2400);
    });
  }

  const messageForm = $("#message-form");
  const formStatus = $("#form-status");
  if (messageForm) {
    messageForm.addEventListener("submit", async event => {
      event.preventDefault();
      if (!messageForm.reportValidity()) return;
      const submitButton = $(".send-button", messageForm);
      submitButton.disabled = true;
      submitButton.querySelector("span").textContent = "Sending...";
      formStatus.textContent = "";
      try {
        const response = await fetch(messageForm.action, {
          method: "POST",
          body: new FormData(messageForm),
          headers: { Accept: "application/json" }
        });
        if (!response.ok) throw new Error("Message could not be sent.");
        formStatus.textContent = "Your message has been sent. Thank you for writing.";
        messageForm.reset();
      } catch (error) {
        formStatus.textContent = "The message could not be sent. Please use the email link instead.";
      } finally {
        submitButton.disabled = false;
        submitButton.querySelector("span").textContent = "Send message";
      }
    });
  }

  const magneticItems = $$(".send-button, .copy-email, .carousel-control, .filter-button, .reader-return");
  magneticItems.forEach(element => {
    element.addEventListener("pointermove", event => {
      if (reduced || window.innerWidth <= 700) return;
      const rect = element.getBoundingClientRect();
      const dx = (event.clientX - rect.left - rect.width / 2) * .09;
      const dy = (event.clientY - rect.top - rect.height / 2) * .12;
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

  $("#current-year").textContent = String(new Date().getFullYear());
  if (filterButtons.length) {
    const allCount = $('[data-filter-count="all"]');
    if (allCount) allCount.textContent = essays.length;
  }
  renderPosts();

  const initialView = normalizeView(location.hash || "posts");
  views.forEach((view, name) => {
    const active = name === initialView;
    view.hidden = !active;
    view.classList.toggle("is-active", active);
  });
  activeView = initialView;
  navLinks.forEach(link => {
    if (link.dataset.viewLink === activeView) link.setAttribute("aria-current", "page");
    else link.removeAttribute("aria-current");
  });
  requestAnimationFrame(() => {
    moveNavIndicator();
    animateReveals(views.get(activeView));
    if (activeView === "books") updateBookCarousel();
  });
  window.addEventListener("resize", moveNavIndicator);

  const finishPreloader = () => {
    if (!preloader || preloader.classList.contains("is-leaving")) return;
    if (preloaderProgress) preloaderProgress.style.width = "100%";
    setTimeout(() => preloader.classList.add("is-leaving"), 180);
    setTimeout(() => preloader.remove(), 1450);
  };
  window.addEventListener("load", finishPreloader, { once: true });
  if (document.readyState === "complete") finishPreloader();
  setTimeout(finishPreloader, 3200);
})();
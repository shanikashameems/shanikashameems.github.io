(() => {
  const archive = window.ARCHIVE_DATA;
  if (!archive) return;

  const $ = (selector, root = document) => root.querySelector(selector);
  const $$ = (selector, root = document) => Array.from(root.querySelectorAll(selector));
  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const gsap = window.gsap;
  const scrollTrigger = window.ScrollTrigger;
  const motion = Boolean(gsap && !reduced);

  if (gsap && scrollTrigger) gsap.registerPlugin(scrollTrigger);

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

  const readingTime = html => Math.max(1, Math.ceil(plainText(html).split(/\s+/).filter(Boolean).length / 200));
  const formatDate = date => new Intl.DateTimeFormat("en", { day: "2-digit", month: "short", year: "numeric", timeZone: "UTC" }).format(new Date(date + "T12:00:00Z")).toUpperCase();
  const newestFirst = items => items.slice().sort((a, b) => b.date.localeCompare(a.date));
  const essays = newestFirst(archive.essays);
  const notes = newestFirst(archive.fieldNotes);
  const books = archive.books.slice();

  const views = new Map($$("[data-view]").map(view => [view.dataset.view, view]));
  const nav = $(".main-nav");
  const navLinks = $$("[data-view-link]");
  const navIndicator = $("#nav-indicator");
  const mobileToggle = $("#mobile-nav-toggle");
  let activeView = location.hash.slice(1).toLowerCase();
  let transitionToken = 0;
  let activeFilter = "all";
  let searchQuery = "";
  let activeBookIndex = 0;
  let dragState = null;
  let dragOffset = 0;
  let suppressBookClick = false;
  let preloaderFinished = false;

  if (!views.has(activeView)) activeView = "posts";

  const moveNavIndicator = () => {
    const active = $('.main-nav a[aria-selected="true"]');
    if (!active || !navIndicator) return;
    if (motion) {
      gsap.to(navIndicator, { x: active.offsetLeft, width: active.offsetWidth, duration: .62, ease: "elastic.out(1,.72)", overwrite: true });
    } else {
      navIndicator.style.transform = "translateX(" + active.offsetLeft + "px)";
      navIndicator.style.width = active.offsetWidth + "px";
    }
  };

  const revealView = view => {
    view.hidden = false;
    view.classList.add("is-active");
    window.scrollTo({ top: 0, behavior: reduced ? "auto" : "smooth" });
    if (motion) gsap.fromTo(view, { opacity: 0, y: 18 }, { opacity: 1, y: 0, duration: .62, ease: "power4.out", clearProps: "opacity,transform" });
    if (view.dataset.view === "posts") animateHero();
    animateReveals(view);
    if (view.dataset.view === "books") requestAnimationFrame(updateBookCarousel);
    if (scrollTrigger) requestAnimationFrame(() => scrollTrigger.refresh());
  };

  const switchView = (name, updateHistory) => {
    if (!views.has(name)) name = "posts";
    if (name === activeView && views.get(name).classList.contains("is-active")) {
      moveNavIndicator();
      return;
    }
    const token = ++transitionToken;
    const outgoing = views.get(activeView);
    const incoming = views.get(name);
    activeView = name;
    if (updateHistory) history.pushState({ view: name }, "", "#" + name);
    navLinks.forEach(link => {
      const selected = link.dataset.viewLink === name;
      link.setAttribute("aria-selected", String(selected));
      link.tabIndex = selected ? 0 : -1;
    });
    nav.classList.remove("is-open");
    mobileToggle.setAttribute("aria-expanded", "false");
    mobileToggle.setAttribute("aria-label", "Open navigation");
    moveNavIndicator();

    const finish = () => {
      if (token !== transitionToken) return;
      views.forEach(view => {
        if (view !== incoming) {
          view.classList.remove("is-active");
          view.hidden = true;
        }
      });
      revealView(incoming);
    };

    if (motion && outgoing && outgoing !== incoming && !outgoing.hidden) {
      gsap.to(outgoing, { opacity: 0, y: -12, duration: .22, ease: "power2.in", onComplete: finish });
    } else {
      finish();
    }
  };

  navLinks.forEach(link => link.addEventListener("click", event => {
    event.preventDefault();
    switchView(link.dataset.viewLink, true);
  }));

  const syncViewFromHash = () => switchView(views.has(location.hash.slice(1)) ? location.hash.slice(1) : "posts", false);
  window.addEventListener("popstate", syncViewFromHash);
  window.addEventListener("hashchange", syncViewFromHash);
  if (!location.hash) history.replaceState({ view: "posts" }, "", "#posts");

  views.forEach((view, name) => {
    const selected = name === activeView;
    view.hidden = !selected;
    view.classList.toggle("is-active", selected);
  });
  navLinks.forEach(link => {
    const selected = link.dataset.viewLink === activeView;
    link.setAttribute("aria-selected", String(selected));
    link.tabIndex = selected ? 0 : -1;
  });

  mobileToggle.addEventListener("click", () => {
    const open = mobileToggle.getAttribute("aria-expanded") === "true";
    mobileToggle.setAttribute("aria-expanded", String(!open));
    mobileToggle.setAttribute("aria-label", open ? "Open navigation" : "Close navigation");
    nav.classList.toggle("is-open", !open);
  });

  document.addEventListener("click", event => {
    if (!nav.contains(event.target) && !mobileToggle.contains(event.target)) {
      nav.classList.remove("is-open");
      mobileToggle.setAttribute("aria-expanded", "false");
    }
  });

  const postGrid = $("#essay-grid");
  const filterButtons = $$("#essay-filters [data-filter]");
  const filterIndicator = $("#filter-indicator");
  const postSearch = $("#post-search");

  const moveFilterIndicator = () => {
    const active = $("#essay-filters .filter-button.is-active");
    if (!active || !filterIndicator) return;
    const x = active.offsetLeft - 4;
    const width = active.offsetWidth;
    if (motion) gsap.to(filterIndicator, { x, width, duration: .62, ease: "elastic.out(1,.72)", overwrite: true });
    else {
      filterIndicator.style.width = width + "px";
      filterIndicator.style.transform = "translateX(" + x + "px)";
    }
  };

  const matchesPost = essay => {
    const categoryMatches = activeFilter === "all" || essay.category === activeFilter;
    const query = searchQuery.trim().toLowerCase();
    const text = (essay.title + " " + essay.excerpt + " " + essay.category + " " + plainText(essay.body)).toLowerCase();
    return categoryMatches && (!query || text.includes(query));
  };

  const postCard = (essay, index) => {
    const category = escapeHTML(essay.category);
    return '<button class="essay-card" type="button" data-open-essay="' + escapeHTML(essay.id) + '" style="--card-order:' + index + '">' +
      '<span class="essay-card-top"><span class="essay-meta"><span>' + formatDate(essay.date) + '</span><span class="meta-dot"></span><span>' + readingTime(essay.body) + ' MIN READ</span></span><span class="category-pill">' + category + '</span></span>' +
      '<h3>' + escapeHTML(essay.title) + '</h3>' +
      '<p class="essay-card-excerpt">' + escapeHTML(essay.excerpt) + '</p>' +
      '<span class="essay-card-bottom"><span>OPEN ENTRY</span><span class="essay-arrow" aria-hidden="true">↗</span></span>' +
      '</button>';
  };

  const animateReveals = root => {
    if (!root || !motion || !scrollTrigger || root.hidden) return;
    const targets = $$(".essay-card, .field-note", root);
    targets.forEach((element, index) => {
      if (element.dataset.revealReady === "true") return;
      element.dataset.revealReady = "true";
      gsap.fromTo(element, { opacity: 0, y: 26 }, {
        opacity: 1,
        y: 0,
        duration: .72,
        delay: (index % 3) * .04,
        ease: "power3.out",
        clearProps: "opacity,transform",
        scrollTrigger: { trigger: element, start: "top 92%", once: true }
      });
    });
    scrollTrigger.refresh();
  };

  const renderPosts = () => {
    const visible = essays.filter(matchesPost);
    postGrid.innerHTML = visible.map(postCard).join("");
    $("#essay-count").textContent = String(visible.length).padStart(2, "0") + " / " + String(essays.length).padStart(2, "0") + " ENTRIES";
    $("#essay-empty").hidden = visible.length > 0;
    const count = $('[data-filter-count="all"]');
    if (count) count.textContent = String(essays.length).padStart(2, "0");
    animateReveals($("#posts"));
  };

  filterButtons.forEach(button => button.addEventListener("click", () => {
    activeFilter = button.dataset.filter;
    filterButtons.forEach(item => {
      const selected = item === button;
      item.classList.toggle("is-active", selected);
      item.setAttribute("aria-pressed", String(selected));
    });
    moveFilterIndicator();
    renderPosts();
  }));

  postSearch.addEventListener("input", event => {
    searchQuery = event.target.value;
    renderPosts();
  });

  const readerDialog = $("#reader-dialog");
  const readerScroll = $("#reader-scroll");
  let savedScrollY = 0;

  const updateReaderProgress = () => {
    const maxScroll = readerScroll.scrollHeight - readerScroll.clientHeight;
    const percent = maxScroll > 0 ? Math.min(100, Math.max(0, readerScroll.scrollTop / maxScroll * 100)) : 0;
    $("#reader-progress").style.width = percent + "%";
  };

  const openReader = essay => {
    if (!essay) return;
    savedScrollY = window.scrollY;
    $("#reader-date").textContent = formatDate(essay.date);
    $("#reader-reading-time").textContent = readingTime(essay.body) + " MIN READ";
    $("#reader-category").textContent = essay.category;
    $("#reader-title").textContent = essay.title;
    $("#reader-excerpt").textContent = essay.excerpt;
    $("#reader-body").innerHTML = essay.body;
    readerScroll.scrollTop = 0;
    $("#reader-progress").style.width = "0%";
    readerDialog.showModal();
    if (motion) gsap.fromTo($(".reader-article"), { opacity: 0, y: 22, scale: .99 }, { opacity: 1, y: 0, scale: 1, duration: .65, ease: "power4.out" });
    updateReaderProgress();
  };

  const closeReader = () => {
    if (readerDialog.open) readerDialog.close();
  };

  postGrid.addEventListener("click", event => {
    const card = event.target.closest("[data-open-essay]");
    if (card) openReader(essays.find(essay => essay.id === card.dataset.openEssay));
  });
  $("#close-reader").addEventListener("click", closeReader);
  $("#reader-return").addEventListener("click", closeReader);
  readerScroll.addEventListener("scroll", updateReaderProgress, { passive: true });
  readerDialog.addEventListener("click", event => {
    if (event.target === readerDialog) closeReader();
  });

  const renderNotes = () => {
    $("#note-count").textContent = String(notes.length).padStart(2, "0") + " FRAGMENTS";
    $("#field-note-grid").innerHTML = notes.map(note =>
      '<article class="field-note">' +
      '<div class="field-note-top"><span>' + formatDate(note.date) + '</span><span class="field-note-source">' + escapeHTML(note.sourceLabel || "FIELD NOTE") + '</span></div>' +
      '<p>' + escapeHTML(note.text) + '</p>' +
      '<div class="field-note-footer"><span class="status-dot"></span><span>ARCHIVE FRAGMENT</span></div>' +
      '</article>'
    ).join("");
    animateReveals($("#notes"));
  };

  const bookTrack = $("#book-track");
  const bookStage = $("#book-stage");
  const carousel = $("#book-carousel");

  const bookMarkup = (book, index) => {
    const title = escapeHTML(book.title);
    const author = escapeHTML(book.author);
    const takeaway = escapeHTML(book.takeaway || book.description || "");
    const status = escapeHTML(book.status || "Reading");
    return '<div class="book-slide" data-book-slide="' + index + '">' +
      '<button class="book-card" type="button" data-book-index="' + index + '" aria-pressed="false" aria-label="' + title + ' by ' + author + '. Activate to view reading note.">' +
        '<span class="book-object"><span class="book-flip">' +
          '<span class="book-cover" style="--book-hue:' + Number(book.hue || 145) + '">' +
            '<span class="book-kicker">PERSONAL READING ARCHIVE</span>' +
            '<span><span class="book-cover-title">' + title + '</span><span class="book-cover-author">' + author + '</span></span>' +
            '<span class="book-cover-mark" aria-hidden="true"></span>' +
            '<span class="book-cover-footer"><span>VOL. ' + String(index + 1).padStart(2, "0") + '</span><span>SHS / 2026</span></span>' +
          '</span>' +
          '<span class="book-back">' +
            '<span class="book-back-label">A NOTE FROM THE PAGES</span>' +
            '<span><h3>' + title + '</h3><p class="book-back-author">' + author + '</p><p class="book-back-takeaway">' + takeaway + '</p></span>' +
            '<span class="book-back-bottom"><span class="book-status">' + status + '</span><span>TURN TO RETURN</span></span>' +
          '</span>' +
        '</span><span class="book-spine-side" aria-hidden="true"></span><span class="book-pages" aria-hidden="true"></span><span class="book-spine-edge" aria-hidden="true"></span></span>' +
      '</button></div>';
  };

  const updateBookCarousel = () => {
    if (!bookStage || !bookTrack) return;
    activeBookIndex = Math.max(0, Math.min(books.length - 1, activeBookIndex));
    const width = window.innerWidth <= 380 ? 212 : window.innerWidth <= 680 ? 226 : window.innerWidth <= 900 ? 232 : 250;
    const gap = window.innerWidth <= 680 ? 22 : 30;
    bookTrack.style.setProperty("--book-width", width + "px");
    bookTrack.style.setProperty("--book-gap", gap + "px");
    const offset = bookStage.clientWidth / 2 - (activeBookIndex * (width + gap) + width / 2) + dragOffset;
    bookTrack.style.transform = "translate3d(" + offset + "px,0,0)";
    $$("[data-book-slide]", bookTrack).forEach((slide, index) => {
      const distance = index - activeBookIndex;
      const absolute = Math.abs(distance);
      const scale = Math.max(.68, 1 - absolute * .115);
      const z = -Math.min(420, absolute * 145);
      const y = Math.min(48, absolute * 16);
      slide.style.transform = "translate3d(0," + y + "px," + z + "px) rotateY(" + (distance * -22) + "deg) scale(" + scale + ")";
      slide.style.opacity = String(Math.max(.12, 1 - absolute * .22));
      slide.style.zIndex = String(100 - absolute);
      slide.classList.toggle("is-active", index === activeBookIndex);
      const card = $(".book-card", slide);
      if (index !== activeBookIndex) card.classList.remove("is-flipped");
      card.setAttribute("aria-pressed", String(index === activeBookIndex));
    });
    $("#book-active-index").textContent = String(activeBookIndex + 1).padStart(2, "0") + " / " + String(books.length).padStart(2, "0");
    $("#book-active-title").textContent = books[activeBookIndex] ? books[activeBookIndex].title : "";
    $("#carousel-progress").style.width = (books.length > 1 ? activeBookIndex / (books.length - 1) * 100 : 100) + "%";
  };

  const setBookIndex = index => {
    activeBookIndex = Math.max(0, Math.min(books.length - 1, index));
    dragOffset = 0;
    updateBookCarousel();
  };

  const renderBooks = () => {
    bookTrack.innerHTML = books.map(bookMarkup).join("");
    $("#book-count").textContent = String(books.length).padStart(2, "0") + " TITLES INDEXED";
    updateBookCarousel();
  };

  bookTrack.addEventListener("click", event => {
    if (suppressBookClick) {
      suppressBookClick = false;
      event.preventDefault();
      return;
    }
    const card = event.target.closest("[data-book-index]");
    if (!card) return;
    const index = Number(card.dataset.bookIndex);
    if (index !== activeBookIndex) setBookIndex(index);
    else card.classList.toggle("is-flipped");
  });

  $("#book-prev").addEventListener("click", () => setBookIndex(activeBookIndex - 1));
  $("#book-next").addEventListener("click", () => setBookIndex(activeBookIndex + 1));
  carousel.addEventListener("keydown", event => {
    if (event.key === "ArrowLeft") { event.preventDefault(); setBookIndex(activeBookIndex - 1); }
    if (event.key === "ArrowRight") { event.preventDefault(); setBookIndex(activeBookIndex + 1); }
  });

  bookStage.addEventListener("pointerdown", event => {
    if (event.button !== 0 && event.pointerType === "mouse") return;
    dragState = { x: event.clientX, id: event.pointerId };
    dragOffset = 0;
    bookStage.classList.add("is-dragging");
    bookTrack.classList.add("is-dragging");
    bookStage.setPointerCapture(event.pointerId);
  });

  bookStage.addEventListener("pointermove", event => {
    if (!dragState || dragState.id !== event.pointerId) return;
    dragOffset = event.clientX - dragState.x;
    const width = parseFloat(bookTrack.style.getPropertyValue("--book-width")) || 250;
    const gap = parseFloat(bookTrack.style.getPropertyValue("--book-gap")) || 30;
    const offset = bookStage.clientWidth / 2 - (activeBookIndex * (width + gap) + width / 2) + dragOffset;
    bookTrack.style.transform = "translate3d(" + offset + "px,0,0)";
  });

  const finishBookDrag = event => {
    if (!dragState || (event && dragState.id !== event.pointerId)) return;
    const delta = dragOffset;
    if (Math.abs(delta) > 45) {
      setBookIndex(activeBookIndex + (delta < 0 ? 1 : -1));
      suppressBookClick = true;
      window.setTimeout(() => { suppressBookClick = false; }, 260);
    } else {
      dragOffset = 0;
      updateBookCarousel();
    }
    dragState = null;
    bookStage.classList.remove("is-dragging");
    bookTrack.classList.remove("is-dragging");
  };

  bookStage.addEventListener("pointerup", finishBookDrag);
  bookStage.addEventListener("pointercancel", finishBookDrag);
  bookStage.addEventListener("lostpointercapture", finishBookDrag);
  bookStage.addEventListener("wheel", event => {
    const delta = Math.abs(event.deltaX) > Math.abs(event.deltaY) ? event.deltaX : event.deltaY;
    if (Math.abs(delta) < 12) return;
    event.preventDefault();
    setBookIndex(activeBookIndex + (delta > 0 ? 1 : -1));
  }, { passive: false });

  bookTrack.addEventListener("pointermove", event => {
    const card = event.target.closest(".book-card");
    if (!card) return;
    const rect = card.getBoundingClientRect();
    const x = (event.clientX - rect.left) / rect.width;
    const y = (event.clientY - rect.top) / rect.height;
    const object = $(".book-object", card);
    const cover = $(".book-cover", card);
    object.style.setProperty("--tilt-x", ((.5 - y) * 9) + "deg");
    object.style.setProperty("--tilt-y", ((x - .5) * 12) + "deg");
    cover.style.setProperty("--shine-x", (x * 100) + "%");
    cover.style.setProperty("--shine-y", (y * 100) + "%");
  });

  bookTrack.addEventListener("pointerleave", () => {
    $$(".book-object", bookTrack).forEach(object => {
      object.style.setProperty("--tilt-x", "0deg");
      object.style.setProperty("--tilt-y", "0deg");
    });
  });

  const addMagnet = elements => {
    if (reduced) return;
    elements.forEach(element => {
      if (!element || element.dataset.magnetReady === "true") return;
      element.dataset.magnetReady = "true";
      element.classList.add("magnetic");
      element.addEventListener("pointermove", event => {
        if (event.pointerType === "touch") return;
        const rect = element.getBoundingClientRect();
        const x = (event.clientX - rect.left - rect.width / 2) * .055;
        const y = (event.clientY - rect.top - rect.height / 2) * .055;
        element.style.translate = x + "px " + y + "px";
      });
      element.addEventListener("pointerleave", () => { element.style.translate = "0 0"; });
    });
  };

  const copyEmail = async () => {
    const email = "shanikashameem7@gmail.com";
    try {
      if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(email);
      } else {
        const field = document.createElement("textarea");
        field.value = email;
        field.style.position = "fixed";
        field.style.opacity = "0";
        document.body.appendChild(field);
        field.select();
        document.execCommand("copy");
        field.remove();
      }
      $("#copy-email-label").textContent = "Email copied";
      $("#copy-confirmation").classList.add("is-visible");
      window.setTimeout(() => {
        $("#copy-email-label").textContent = "Copy email address";
        $("#copy-confirmation").classList.remove("is-visible");
      }, 1900);
    } catch (error) {
      $("#copy-email-label").textContent = email;
    }
  };

  $("#copy-email").addEventListener("click", copyEmail);

  $("#message-form").addEventListener("submit", async event => {
    event.preventDefault();
    const form = event.currentTarget;
    const button = $(".send-button", form);
    const status = $("#form-status");
    if (!form.reportValidity()) return;
    button.disabled = true;
    $("span", button).textContent = "Sending...";
    status.textContent = "";
    try {
      const response = await fetch(form.action, {
        method: "POST",
        body: new FormData(form),
        headers: { Accept: "application/json" }
      });
      if (!response.ok) throw new Error("Message could not be sent");
      form.reset();
      status.textContent = "Your message has been sent. Thank you for reaching out.";
    } catch (error) {
      status.textContent = "The form could not send just now. Please email me directly instead.";
    } finally {
      button.disabled = false;
      $("span", button).textContent = "Send message";
    }
  });

  const animateHero = () => {
    if (!motion || activeView !== "posts") return;
    gsap.fromTo(".hero-eyebrow", { opacity: 0, y: 12 }, { opacity: 1, y: 0, duration: .7, ease: "power3.out" });
    gsap.fromTo(".hero-line > span", { yPercent: 112, opacity: 0 }, {
      yPercent: 0,
      opacity: 1,
      duration: 1.05,
      stagger: .13,
      ease: "power4.out",
      delay: .14
    });
    gsap.fromTo([".hero-description", ".hero-bottomline", ".hero-aside"], { opacity: 0, y: 17 }, {
      opacity: 1,
      y: 0,
      duration: .75,
      stagger: .1,
      ease: "power3.out",
      delay: .48
    });
  };

  let simulatedProgress = 0;
  let preloaderFrame = 0;
  const progressNode = $("#preloader-progress");

  const progressTick = () => {
    if (preloaderFinished) return;
    simulatedProgress += (88 - simulatedProgress) * .018;
    progressNode.style.width = simulatedProgress + "%";
    preloaderFrame = requestAnimationFrame(progressTick);
  };
  preloaderFrame = requestAnimationFrame(progressTick);

  const finishPreloader = () => {
    if (preloaderFinished) return;
    preloaderFinished = true;
    cancelAnimationFrame(preloaderFrame);
    const loader = $("#preloader");
    const reveal = () => {
      loader.classList.add("is-leaving");
      window.setTimeout(() => loader.remove(), 1150);
    };
    if (motion) {
      gsap.to(progressNode, { width: "100%", duration: .42, ease: "power2.out", onComplete: reveal });
    } else {
      progressNode.style.width = "100%";
      reveal();
    }
  };

  const waitForAssets = () => {
    const fontsReady = document.fonts ? document.fonts.ready : Promise.resolve();
    Promise.resolve(fontsReady).catch(() => {}).then(() => window.setTimeout(finishPreloader, 180));
  };
  if (document.readyState === "complete") waitForAssets();
  else window.addEventListener("load", waitForAssets, { once: true });
  window.setTimeout(finishPreloader, 3200);

  window.addEventListener("resize", () => {
    moveNavIndicator();
    moveFilterIndicator();
    updateBookCarousel();
  }, { passive: true });

  document.addEventListener("keydown", event => {
    const tag = document.activeElement && document.activeElement.tagName;
    const typing = tag === "INPUT" || tag === "TEXTAREA";
    if (event.key === "/" && !typing && activeView === "posts") {
      event.preventDefault();
      postSearch.focus();
    }
    if (event.key === "Escape" && nav.classList.contains("is-open")) {
      nav.classList.remove("is-open");
      mobileToggle.setAttribute("aria-expanded", "false");
    }
  });

  $("#current-year").textContent = new Date().getFullYear();
  renderPosts();
  renderNotes();
  renderBooks();
  addMagnet([...navLinks, ...filterButtons, $("#copy-email"), $("#book-prev"), $("#book-next"), $(".send-button")]);
  requestAnimationFrame(() => {
    moveNavIndicator();
    moveFilterIndicator();
    if (activeView === "posts") animateHero();
    animateReveals(views.get(activeView));
  });
})();
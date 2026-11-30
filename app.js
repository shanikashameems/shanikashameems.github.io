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
  const bookTrack = $("#book-track");
  const bookStage = $("#book-stage");
  const carousel = $("#book-carousel");
  let activeView = "posts";
  let activeFilter = "all";
  let searchQuery = "";
  let transitionToken = 0;
  let previousBookTrigger = null;
  let activeBookIndex = 0;
  let dragState = null;
  let dragOffset = 0;
  let suppressBookClick = false;

  const getView = () => {
    const hash = location.hash.replace(/^#/, "").toLowerCase();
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
    const items = $$(".essay-card, .book-slide, .author-note-card", root)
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
      if (name === "books") requestAnimationFrame(updateBookCarousel);
      if (name === "posts") { animateHero(); updateHeroScroll(); }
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

  const syncViewHash = () => {
    const next = getView();
    if (location.hash !== "#" + next) history.replaceState(null, "", "#" + next);
    switchView(next, { updateHash: false });
  };
  window.addEventListener("hashchange", syncViewHash);
  window.addEventListener("popstate", syncViewHash);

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

  const bookMarkup = (book, index) => {
    const title = escapeHTML(book.title);
    const author = escapeHTML(book.author);
    const status = escapeHTML(book.status || "Reading");
    return '<div class="book-slide" data-book-slide="' + index + '">' +
      '<button class="book-card" type="button" data-book-index="' + index + '" aria-pressed="false" aria-haspopup="dialog" aria-label="' + title + ' by ' + author + '. Open reading note.">' +
        '<span class="book-object">' +
          '<span class="book-cover" style="--book-hue:' + Number(book.hue || 145) + '">' +
            '<span class="book-kicker">PERSONAL READING ARCHIVE</span>' +
            '<span><span class="book-cover-title">' + title + '</span><span class="book-cover-author">' + author + '</span></span>' +
            '<span class="book-cover-mark" aria-hidden="true"></span>' +
            '<span class="book-cover-footer"><span>VOL. ' + String(index + 1).padStart(2, "0") + '</span><span>SHS / 2026</span></span>' +
          '</span>' +
          '<span class="book-spine-side" aria-hidden="true"></span><span class="book-pages" aria-hidden="true"></span><span class="book-spine-edge" aria-hidden="true"></span>' +
        '</span>' +
      '</button></div>';
  };

  const updateBookCarousel = () => {
    if (!bookStage || !bookTrack || !books.length) return;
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

  const modalCard = $(".book-modal-card", bookDialog);
  const openBookModal = id => {
    const book = books.find(item => item.id === id);
    if (!book || bookDialog.open) return;
    const index = books.findIndex(item => item.id === id);
    previousBookTrigger = $('[data-book-index="' + index + '"]', bookTrack);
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

  bookTrack.addEventListener("click", event => {
    if (suppressBookClick) {
      event.preventDefault();
      return;
    }
    if (event.detail !== 0) return;
    const card = event.target instanceof Element ? event.target.closest("[data-book-index]") : null;
    if (!card) return;
    const index = Number(card.dataset.bookIndex);
    setBookIndex(index);
    openBookModal(books[index].id);
  });

  $("#book-prev").addEventListener("click", () => setBookIndex(activeBookIndex - 1));
  $("#book-next").addEventListener("click", () => setBookIndex(activeBookIndex + 1));

  carousel.addEventListener("keydown", event => {
    if (event.key === "ArrowLeft") {
      event.preventDefault();
      setBookIndex(activeBookIndex - 1);
    }
    if (event.key === "ArrowRight") {
      event.preventDefault();
      setBookIndex(activeBookIndex + 1);
    }
  });

  bookStage.addEventListener("pointerdown", event => {
    if (event.button !== 0 && event.pointerType === "mouse") return;
    const pressedCard = event.target instanceof Element ? event.target.closest("[data-book-index]") : null;
    dragState = {
      x: event.clientX,
      id: event.pointerId,
      bookIndex: pressedCard ? Number(pressedCard.dataset.bookIndex) : null
    };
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
    const state = dragState;
    const delta = dragOffset;
    if (Math.abs(delta) > 45) {
      setBookIndex(activeBookIndex + (delta < 0 ? 1 : -1));
      suppressBookClick = true;
      window.setTimeout(() => { suppressBookClick = false; }, 260);
    } else {
      dragOffset = 0;
      updateBookCarousel();
      if (event?.type === "pointerup" && state.bookIndex !== null && books[state.bookIndex]) {
        setBookIndex(state.bookIndex);
        suppressBookClick = true;
        openBookModal(books[state.bookIndex].id);
        window.setTimeout(() => { suppressBookClick = false; }, 260);
      }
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
    if (!card || dragState) return;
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

  $("#close-book-dialog").addEventListener("click", closeBookModal);
  bookDialog.addEventListener("cancel", event => {
    event.preventDefault();
    closeBookModal();
  });
  bookDialog.addEventListener("click", event => {
    if (event.target === bookDialog) closeBookModal();
  });

  const animateHero = () => {
    const heroTitle = $("#posts-title");
    const heroCopy = $(".hero-copy");
    if (motion) {
      gsap.fromTo(".hero-eyebrow", { opacity: 0, y: 12 }, { opacity: 1, y: 0, duration: .7, ease: "power3.out" });
      gsap.fromTo(".hero-line > span", { y: 76, rotationX: -23, z: -58, opacity: 0 }, {
        y: 0, rotationX: 0, z: 28, opacity: 1, duration: 1.18, stagger: .16, ease: "power4.out", delay: .13, clearProps: "transform"
      });
      gsap.fromTo([".hero-description", ".hero-bottomline", ".hero-aside"], { opacity: 0, y: 17 }, {
        opacity: 1, y: 0, duration: .75, stagger: .1, ease: "power3.out", delay: .54
      });
    } else {
      $$(".hero-line > span").forEach(line => { line.style.transform = "none"; line.style.opacity = "1"; });
      if (heroCopy) heroCopy.style.opacity = "1";
    }
    if (!heroTitle) return;
  };

  const hero = $("#posts-hero");
  const heroScene = $("#hero-3d-scene");
  const heroBookWrap = $("#journal-book-wrap");
  const heroBook = $("#journal-book");
  const heroCover = $("#journal-front-cover");
  const heroPages = $("#journal-pages");
  const heroCopy = $(".hero-copy");
  const heroGrid = $(".hero-scene-grid", heroScene);
  const heroTags = $$(".hero-float-label", heroScene);
  let heroScrollFrame = 0;

  const updateHeroScroll = () => {
    if (!hero || !heroBook || !heroCover || !heroCopy || activeView !== "posts") return;
    if (heroScrollFrame) return;
    heroScrollFrame = requestAnimationFrame(() => {
      heroScrollFrame = 0;
      if (activeView !== "posts") return;
      const bounds = hero.getBoundingClientRect();
      const progress = reduced ? 0 : Math.min(1, Math.max(0, -bounds.top / Math.max(bounds.height, 1)));
      const coverRotation = -7 - progress * 132;
      const bookScale = 1 - progress * .055;
      heroCover.style.transform = "rotateY(" + coverRotation + "deg) translateZ(15px)";
      heroBook.style.transform = "rotateX(" + (10 - progress * 4) + "deg) rotateY(" + (-25 + progress * 13) + "deg) rotateZ(" + (-4 + progress * 3) + "deg) translateY(" + (-34 * progress) + "px) scale(" + bookScale + ")";
      if (heroPages) heroPages.style.transform = "translateZ(1px) rotateY(" + (-progress * 3) + "deg)";
      heroCopy.style.transform = "translate3d(0," + (-progress * 56) + "px,0)";
      heroCopy.style.opacity = String(1 - progress * .24);
      if (heroGrid) heroGrid.style.transform = "rotateX(68deg) rotateZ(-24deg) translate3d(0," + (progress * 64) + "px," + (-progress * 46) + "px) scale(" + (1 + progress * .12) + ")";
      heroTags.forEach((tag, index) => {
        const direction = index % 2 ? 1 : -1;
        tag.style.transform = "translate3d(" + (direction * progress * (index + 1) * 22) + "px," + (-progress * (index + 1) * 34) + "px,0) rotate(" + (direction * progress * 8) + "deg)";
        tag.style.opacity = String(1 - progress * .28);
      });
      if (heroScene) heroScene.style.setProperty("--scroll-progress", String(progress));
    });
  };

  if (hero && heroScene && heroBookWrap) {
    hero.addEventListener("pointermove", event => {
      if (reduced || event.pointerType === "touch") return;
      const bounds = hero.getBoundingClientRect();
      const x = (event.clientX - bounds.left) / bounds.width - .5;
      const y = (event.clientY - bounds.top) / bounds.height - .5;
      heroBookWrap.style.setProperty("--pointer-tilt-x", (-y * 5) + "deg");
      heroBookWrap.style.setProperty("--pointer-tilt-y", (x * 7) + "deg");
    }, { passive: true });
    hero.addEventListener("pointerleave", () => {
      heroBookWrap.style.setProperty("--pointer-tilt-x", "0deg");
      heroBookWrap.style.setProperty("--pointer-tilt-y", "0deg");
    });
    window.addEventListener("scroll", updateHeroScroll, { passive: true });
    window.addEventListener("resize", updateHeroScroll, { passive: true });
  }

  $$(".filter-button, .reader-return").forEach(element => {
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
    if (event.key === "Escape" && nav.classList.contains("is-open")) {
      nav.classList.remove("is-open");
      mobileToggle.setAttribute("aria-expanded", "false");
    }
  });

  $("#current-year").textContent = String(new Date().getFullYear());
  renderPosts();
  renderBooks();
  const initialView = getView();
  if (location.hash !== "#" + initialView) history.replaceState(null, "", "#" + initialView);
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
    moveFilterIndicator();
    if (activeView === "posts") { animateHero(); updateHeroScroll(); }
    if (activeView === "books") updateBookCarousel();
    animateReveals(views.get(activeView));
    if (ScrollTrigger) ScrollTrigger.refresh();
  });
  window.addEventListener("resize", () => {
    moveNavIndicator();
    moveFilterIndicator();
    updateBookCarousel();
    updateHeroScroll();
  }, { passive: true });

})();
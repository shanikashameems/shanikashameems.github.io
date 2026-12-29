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

  let depthObserver = null;
  if ("IntersectionObserver" in window) {
    depthObserver = new IntersectionObserver(entries => {
      entries.forEach(entry => {
        if (!entry.isIntersecting) return;
        entry.target.classList.add("is-in-depth");
        depthObserver.unobserve(entry.target);
      });
    }, { rootMargin: "0px 0px -8% 0px", threshold: 0.08 });
  }

  const animateReveals = root => {
    if (!root) return;
    const items = $$(".posts-heading, .post-toolbar, .essay-card, .view-intro, .author-note-card, .book-carousel, .carousel-caption, .book-interaction-hint", root);
    items.forEach((item, index) => {
      if (item.dataset.depthReady === "true") return;
      item.dataset.depthReady = "true";
      item.classList.add("depth-entry");
      item.style.setProperty("--depth-delay", (index % 4) * 65 + "ms");
      if (depthObserver) depthObserver.observe(item);
      else item.classList.add("is-in-depth");
    });
    if (ScrollTrigger) requestAnimationFrame(() => ScrollTrigger.refresh());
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
      updateScrollCompanion();
      if (name === "books") requestAnimationFrame(updateBookCarousel);
      if (name === "posts") animateHero();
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
    const width = window.innerWidth <= 380 ? 184 : window.innerWidth <= 680 ? 198 : window.innerWidth <= 900 ? 226 : 250;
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

  let wheelRemainder = 0;
  let wheelResetToken = 0;

  const beginBookDrag = (x, y, id, type, target) => {
    const pressedCard = target instanceof Element ? target.closest("[data-book-index]") : null;
    dragState = {
      x,
      y,
      id,
      type,
      bookIndex: pressedCard ? Number(pressedCard.dataset.bookIndex) : null,
      startIndex: activeBookIndex,
      isDragging: false
    };
    dragOffset = 0;
  };

  const moveBookDrag = (event, x, y) => {
    if (!dragState) return;
    const deltaX = x - dragState.x;
    const deltaY = y - dragState.y;

    if (!dragState.isDragging) {
      const horizontalIntent = Math.abs(deltaX) > 6 && Math.abs(deltaX) > Math.abs(deltaY) * 1.08;
      if (!horizontalIntent) return;
      dragState.isDragging = true;
      bookStage.classList.add("is-dragging");
      bookTrack.classList.add("is-dragging");
    }

    dragOffset = deltaX;
    const width = parseFloat(bookTrack.style.getPropertyValue("--book-width")) || 250;
    const gap = parseFloat(bookTrack.style.getPropertyValue("--book-gap")) || 30;
    const offset = bookStage.clientWidth / 2 - (dragState.startIndex * (width + gap) + width / 2) + dragOffset;
    bookTrack.style.transform = "translate3d(" + offset + "px,0,0)";

    if (event.cancelable && dragState.type === "touch") event.preventDefault();
  };

  const finishBookDrag = (event, cancelled = false) => {
    if (!dragState) return;
    const state = dragState;

    if (!cancelled && state.isDragging) {
      const width = parseFloat(bookTrack.style.getPropertyValue("--book-width")) || 250;
      const gap = parseFloat(bookTrack.style.getPropertyValue("--book-gap")) || 30;
      const pitch = width + gap;
      let steps = Math.round(-dragOffset / pitch);
      if (Math.abs(dragOffset) > 34 && steps === 0) steps = dragOffset < 0 ? 1 : -1;
      setBookIndex(state.startIndex + steps);
    } else if (!cancelled && state.bookIndex !== null && books[state.bookIndex]) {
      setBookIndex(state.bookIndex);
      suppressBookClick = true;
      openBookModal(books[state.bookIndex].id);
      window.setTimeout(() => { suppressBookClick = false; }, 260);
    } else {
      dragOffset = 0;
      updateBookCarousel();
    }

    dragState = null;
    bookStage.classList.remove("is-dragging");
    bookTrack.classList.remove("is-dragging");
  };

  bookStage.addEventListener("mousedown", event => {
    if (event.button !== 0) return;
    beginBookDrag(event.clientX, event.clientY, "mouse", "mouse", event.target);
  });

  window.addEventListener("mousemove", event => {
    if (!dragState || dragState.type !== "mouse") return;
    moveBookDrag(event, event.clientX, event.clientY);
    if (dragState?.isDragging && event.cancelable) event.preventDefault();
  }, { passive: false });

  window.addEventListener("mouseup", event => {
    if (!dragState || dragState.type !== "mouse") return;
    finishBookDrag(event);
  });

  bookStage.addEventListener("touchstart", event => {
    if (event.touches.length !== 1) return;
    const touch = event.touches[0];
    beginBookDrag(touch.clientX, touch.clientY, touch.identifier, "touch", event.target);
  }, { passive: true });

  window.addEventListener("touchmove", event => {
    if (!dragState || dragState.type !== "touch") return;
    const touch = Array.from(event.touches).find(item => item.identifier === dragState.id);
    if (!touch) return;
    moveBookDrag(event, touch.clientX, touch.clientY);
  }, { passive: false });

  window.addEventListener("touchend", event => {
    if (!dragState || dragState.type !== "touch") return;
    const ended = Array.from(event.changedTouches).some(item => item.identifier === dragState.id);
    if (ended) finishBookDrag(event);
  }, { passive: true });

  window.addEventListener("touchcancel", event => {
    if (!dragState || dragState.type !== "touch") return;
    const cancelled = Array.from(event.changedTouches).some(item => item.identifier === dragState.id);
    if (cancelled) finishBookDrag(event, true);
  }, { passive: true });

  bookStage.addEventListener("wheel", event => {
    let horizontalDelta = 0;
    if (Math.abs(event.deltaX) > Math.abs(event.deltaY) * 1.08) {
      horizontalDelta = event.deltaX;
    } else if (event.shiftKey) {
      horizontalDelta = event.deltaY;
    }
    if (Math.abs(horizontalDelta) < 2) return;

    event.preventDefault();
    wheelRemainder += horizontalDelta;
    while (Math.abs(wheelRemainder) >= 68) {
      const direction = wheelRemainder > 0 ? 1 : -1;
      setBookIndex(activeBookIndex + direction);
      wheelRemainder -= direction * 68;
    }

    const token = ++wheelResetToken;
    window.setTimeout(() => {
      if (token === wheelResetToken) wheelRemainder = 0;
    }, 180);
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
    const heroCopy = $(".hero-copy");
    if (motion) {
      gsap.fromTo(".hero-eyebrow", { opacity: 0, y: 12 }, { opacity: 1, y: 0, duration: .7, ease: "power3.out" });
      gsap.fromTo([".hero-description", ".hero-bottomline", ".hero-aside"], { opacity: 0, y: 17 }, {
        opacity: 1, y: 0, duration: .75, stagger: .1, ease: "power3.out", delay: .54
      });
    } else if (heroCopy) {
      heroCopy.style.opacity = "1";
    }
  };

  const scrollCompanion = $("#scroll-companion");
  const scrollProgressFill = $("#scroll-progress-fill");
  const scrollPercent = $("#scroll-percent");
  const scrollViewLabel = $("#scroll-view-label");
  let scrollCompanionFrame = 0;

  const updateScrollCompanion = () => {
    if (!scrollCompanion || scrollCompanionFrame) return;
    scrollCompanionFrame = requestAnimationFrame(() => {
      scrollCompanionFrame = 0;
      const documentHeight = document.documentElement.scrollHeight;
      const scrollRange = Math.max(0, documentHeight - window.innerHeight);
      const progress = reduced || scrollRange === 0
        ? 0
        : Math.min(1, Math.max(0, window.scrollY / scrollRange));
      const travel = Math.max(0, window.innerHeight * 0.68);
      const rotation = progress * 540;

      scrollCompanion.style.setProperty("--scroll-travel", (travel * progress) + "px");
      scrollCompanion.style.setProperty("--scroll-progress", String(progress));
      scrollCompanion.style.setProperty("--cube-rotate-x", (24 + rotation * 0.72) + "deg");
      scrollCompanion.style.setProperty("--cube-rotate-y", (-35 + rotation) + "deg");
      scrollCompanion.style.setProperty("--cube-rotate-z", (rotation * 0.42) + "deg");
      if (scrollProgressFill) scrollProgressFill.style.transform = "scaleY(" + progress + ")";
      if (scrollPercent) scrollPercent.textContent = String(Math.round(progress * 100)).padStart(2, "0");
      if (scrollViewLabel) scrollViewLabel.textContent = "/ " + activeView.toUpperCase();
    });
  };

  window.addEventListener("scroll", updateScrollCompanion, { passive: true });
  window.addEventListener("resize", updateScrollCompanion, { passive: true });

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
    if (activeView === "posts") animateHero();
    if (activeView === "books") updateBookCarousel();
    animateReveals(views.get(activeView));
    updateScrollCompanion();
    if (ScrollTrigger) ScrollTrigger.refresh();
  });
  window.addEventListener("resize", () => {
    moveNavIndicator();
    moveFilterIndicator();
    updateBookCarousel();
    updateScrollCompanion();
  }, { passive: true });

})();

/* Cursor-reactive Doomsday depth system. RAF + lerp keeps transforms smooth. */
(() => {
  const finePointer = window.matchMedia("(pointer:fine)").matches;
  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const hero = document.querySelector("#posts-hero");
  const core = document.querySelector(".orbital-mark");
  const cube = document.querySelector(".scroll-cube-scene");
  const title = document.querySelector("#posts-title");
  const spotlight = document.createElement("div");
  spotlight.className = "doom-cursor-spotlight";
  spotlight.setAttribute("aria-hidden","true");
  document.body.appendChild(spotlight);

  const label = document.querySelector(".hero-eyebrow");
  if (label) {
    const dot = label.querySelector(".status-dot");
    const text = document.createElement("span");
    text.className = "classified-copy";
    text.textContent = "DOOMSDAY ARCHIVE / EST. 2025";
    label.replaceChildren(...(dot ? [dot,text] : [text]));
    if (!reducedMotion) {
      const finalText = text.textContent;
      const glyphs = "▓▒░/\\<>01#*";
      let frame = 0;
      const total = 13;
      text.classList.add("is-decoding");
      const decode = () => {
        const progress = frame / total;
        text.textContent = finalText.split("").map((char,index) => {
          if (char === " " || char === "/") return char;
          return index / finalText.length < progress ? char : glyphs[Math.floor(Math.random()*glyphs.length)];
        }).join("");
        frame += 1;
        if (frame <= total) window.setTimeout(decode,34);
        else { text.textContent = finalText; text.classList.remove("is-decoding"); }
      };
      decode();
    }
  }

  if (title && !reducedMotion) {
    title.classList.remove("is-name-animating");
    requestAnimationFrame(() => title.classList.add("is-name-animating"));
  }

  if (!finePointer || reducedMotion) return;
  let targetX = window.innerWidth*.5, targetY = window.innerHeight*.4;
  let currentX = targetX, currentY = targetY;
  let targetRX = 0, targetRY = 0, currentRX = 0, currentRY = 0;
  let targetCX = 0, targetCY = 0, currentCX = 0, currentCY = 0;
  let targetTX = 0, targetTY = 0, currentTX = 0, currentTY = 0;
  let active = false, raf = 0;

  const tick = () => {
    raf = 0;
    currentX += (targetX-currentX)*.12;
    currentY += (targetY-currentY)*.12;
    currentRX += (targetRX-currentRX)*.1;
    currentRY += (targetRY-currentRY)*.1;
    currentCX += (targetCX-currentCX)*.09;
    currentCY += (targetCY-currentCY)*.09;
    currentTX += (targetTX-currentTX)*.1;
    currentTY += (targetTY-currentTY)*.1;
    spotlight.style.setProperty("--spot-x",currentX+"px");
    spotlight.style.setProperty("--spot-y",currentY+"px");
    if (core) core.style.transform = "perspective(900px) rotateX("+currentRX+"deg) rotateY("+currentRY+"deg) translate3d("+currentRY*.24+"px,"+currentRX*-.18+"px,24px)";
    if (cube) cube.style.transform = "perspective(700px) rotateX("+(22+currentCX)+"deg) rotateY("+(-34+currentCY)+"deg) rotateZ("+currentCY*.12+"deg) translate3d("+currentCY*.12+"px,"+currentCX*.12+"px,0)";
    if (title) title.style.transform = "perspective(1100px) rotateX("+currentTX+"deg) rotateY("+currentTY+"deg)";
    if (Math.abs(targetX-currentX)+Math.abs(targetY-currentY)+Math.abs(targetRX-currentRX)+Math.abs(targetRY-currentRY)+Math.abs(targetCX-currentCX)+Math.abs(targetCY-currentCY)+Math.abs(targetTX-currentTX)+Math.abs(targetTY-currentTY)>.25) raf=requestAnimationFrame(tick);
  };

  window.addEventListener("pointermove",event=>{
    targetX=event.clientX;targetY=event.clientY;
    const nx=(event.clientX/window.innerWidth-.5)*2;
    const ny=(event.clientY/window.innerHeight-.5)*2;
    targetRX=-ny*8;targetRY=nx*11;
    targetCX=-ny*13;targetCY=nx*18;
    targetTX=-ny*1.5;targetTY=nx*2.2;
    if(!raf) raf=requestAnimationFrame(tick);
  },{passive:true});
  window.addEventListener("pointerleave",()=>{
    targetRX=targetRY=targetCX=targetCY=targetTX=targetTY=0;
    if(!raf) raf=requestAnimationFrame(tick);
  });
  [core,title].forEach(element=>{
    if(!element)return;
    element.addEventListener("pointerenter",()=>element.classList.add("is-cursor-hot"));
    element.addEventListener("pointerleave",()=>element.classList.remove("is-cursor-hot"));
  });
  document.querySelectorAll(".main-nav a,.brand,.hero-bottomline span:last-child,.filter-button,.carousel-control").forEach(element=>{
    element.addEventListener("pointermove",event=>{
      const rect=element.getBoundingClientRect();
      const x=(event.clientX-rect.left)/rect.width-.5;
      const y=(event.clientY-rect.top)/rect.height-.5;
      element.style.transform="translate3d("+(x*4)+"px,"+(y*3)+"px,0)";
    });
    element.addEventListener("pointerleave",()=>{element.style.transform="";});
  });
})();

(() => {
  const archive = window.ARCHIVE_DATA;
  if (!archive) return;

  const $ = (selector, root = document) => root.querySelector(selector);
  const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];
  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const readerDialog = $("#reader-dialog");
  const readerPanel = $(".reader-panel", readerDialog);
  const searchDialog = $("#search-dialog");
  const searchInput = $("#archive-search-input");
  const searchResults = $("#search-results");
  const essayGrid = $("#essay-grid");
  const noteGrid = $("#field-note-grid");
  const bookGrid = $("#book-grid");
  const essaysById = new Map(archive.essays.map(essay => [essay.id, essay]));
  let activeFilter = "all";
  let activeSearch = "";

  const escapeHTML = value => String(value).replace(/[&<>"']/g, character => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;"
  })[character]);

  const plainText = html => {
    const node = document.createElement("div");
    node.innerHTML = html;
    return (node.textContent || "").replace(/\s+/g, " ").trim();
  };

  const readingTime = html => {
    const words = plainText(html).split(/\s+/).filter(Boolean).length;
    return Math.max(1, Math.ceil(words / 200));
  };

  const formatDate = date => {
    const value = new Date(`${date}T12:00:00`);
    return new Intl.DateTimeFormat("en", { day: "2-digit", month: "short", year: "numeric" }).format(value).toUpperCase();
  };

  const essayMatches = essay => {
    const categoryMatch = activeFilter === "all" || essay.category === activeFilter;
    const searchMatch = !activeSearch || `${essay.title} ${essay.excerpt} ${essay.category} ${plainText(essay.body)}`.toLowerCase().includes(activeSearch);
    return categoryMatch && searchMatch;
  };

  const essayCard = (essay, index) => `
    <button class="essay-card" type="button" data-open-essay="${escapeHTML(essay.id)}" style="--card-order:${index}">
      <span class="essay-card-top">
        <span class="essay-meta"><span>${formatDate(essay.date)}</span><span class="meta-dot"></span><span>${readingTime(essay.body)} MIN READ</span></span>
        <span class="category-pill">${escapeHTML(essay.category)}</span>
      </span>
      <h3>${escapeHTML(essay.title)}</h3>
      <p class="essay-card-excerpt">${escapeHTML(essay.excerpt)}</p>
      <span class="essay-card-bottom"><span>OPEN ENTRY</span><span class="essay-arrow" aria-hidden="true">↗</span></span>
    </button>`;

  const renderEssays = () => {
    const visible = archive.essays.filter(essayMatches);
    essayGrid.innerHTML = visible.map(essayCard).join("");
    $("#essay-count").textContent = `${String(visible.length).padStart(2, "0")} ENTRIES`;
    $("#essay-empty").hidden = visible.length > 0;
    const allCount = archive.essays.length;
    const allCountNode = $("[data-filter-count='all']");
    if (allCountNode) allCountNode.textContent = String(allCount).padStart(2, "0");
    animateReveals();
  };

  const renderFieldNotes = () => {
    noteGrid.innerHTML = archive.fieldNotes.map(note => `
      <a class="field-note" id="note-${escapeHTML(note.id)}" href="#essays" data-open-essay="${escapeHTML(note.sourceId)}">
        <span class="field-note-top"><span>${formatDate(note.date)}</span><span class="field-note-source">${escapeHTML(note.sourceLabel)}</span></span>
        <p>${escapeHTML(note.text)}</p>
        <span class="field-note-footer"><span class="status-dot"></span><span>ARCHIVE FRAGMENT</span></span>
      </a>`).join("");
    animateReveals();
  };

  const renderBooks = () => {
    bookGrid.innerHTML = archive.books.map((book, index) => `
      <button class="book-card" type="button" data-book-id="${escapeHTML(book.id)}" aria-expanded="false" style="--book-hue:${Number(book.hue) || 155}">
        <span class="book-spine"><span class="book-number">${String(index + 1).padStart(2, "0")}</span><strong>${escapeHTML(book.title)}</strong></span>
        <span class="book-author">${escapeHTML(book.author)}</span>
        <span class="book-card-bottom"><span class="status-pill ${book.status === "Finished" ? "is-finished" : "is-reading"}">${escapeHTML(book.status)}</span><span class="book-open-mark" aria-hidden="true">↗</span></span>
        <span class="book-takeaway-preview">${escapeHTML(book.takeaway)}</span>
      </button>`).join("");
    $("#book-count").textContent = `${String(archive.books.length).padStart(2, "0")} TITLES INDEXED`;
    animateReveals();
  };

  const setActiveFilter = filter => {
    activeFilter = filter;
    $$(".filter-button").forEach(button => {
      const isActive = button.dataset.filter === filter;
      button.classList.toggle("is-active", isActive);
      button.setAttribute("aria-pressed", String(isActive));
    });
    moveFilterIndicator();
    renderEssays();
  };

  const moveFilterIndicator = () => {
    const activeButton = $(".filter-button.is-active");
    const indicator = $("#filter-indicator");
    if (!activeButton || !indicator) return;
    const x = activeButton.offsetLeft - 4;
    const width = activeButton.offsetWidth;
    if (window.gsap && !reduceMotion) {
      window.gsap.to(indicator, { x, width, duration: 0.68, ease: "elastic.out(1, 0.76)", overwrite: true });
    } else {
      indicator.style.width = `${width}px`;
      indicator.style.transform = `translateX(${x}px)`;
    }
  };

  const openReader = essay => {
    if (!essay) return;
    $("#reader-date").textContent = formatDate(essay.date);
    $("#reader-reading-time").textContent = `${readingTime(essay.body)} MIN READ`;
    $("#reader-category").textContent = essay.category;
    $("#reader-title").textContent = essay.title;
    $("#reader-excerpt").textContent = essay.excerpt;
    $("#reader-body").innerHTML = essay.body;
    $("#reader-progress").style.width = "0%";
    readerPanel.scrollTop = 0;
    readerDialog.showModal();
    if (window.gsap && !reduceMotion) {
      window.gsap.set(readerPanel, { opacity: 0, scale: 0.985, y: 18 });
      window.gsap.to(readerPanel, { opacity: 1, scale: 1, y: 0, duration: 0.65, ease: "power4.out", clearProps: "transform" });
      window.gsap.fromTo($(".reader-article"), { opacity: 0, y: 20 }, { opacity: 1, y: 0, duration: 0.65, delay: 0.08, ease: "power3.out" });
    }
    updateReaderProgress();
  };

  const closeReader = () => {
    if (!readerDialog.open) return;
    if (window.gsap && !reduceMotion) {
      window.gsap.to(readerPanel, { opacity: 0, scale: 0.99, y: 12, duration: 0.28, ease: "power2.in", onComplete: () => readerDialog.close() });
    } else {
      readerDialog.close();
    }
  };

  const updateReaderProgress = () => {
    const scrollable = readerPanel.scrollHeight - readerPanel.clientHeight;
    const progress = scrollable > 0 ? Math.min(100, Math.max(0, readerPanel.scrollTop / scrollable * 100)) : 0;
    $("#reader-progress").style.width = `${progress}%`;
  };

  const openSearch = () => {
    if (!searchDialog.open) searchDialog.showModal();
    searchInput.value = "";
    renderSearchResults("");
    requestAnimationFrame(() => searchInput.focus());
  };

  const closeSearch = () => {
    if (searchDialog.open) searchDialog.close();
  };

  const searchableItems = () => [
    ...archive.essays.map(item => ({ id: item.id, kind: "essay", title: item.title, detail: `${formatDate(item.date)} · ${item.category}` })),
    ...archive.fieldNotes.map(item => ({ id: item.id, kind: "note", title: item.text, detail: `${formatDate(item.date)} · FIELD NOTE` })),
    ...archive.books.map(item => ({ id: item.id, kind: "book", title: item.title, detail: `${item.author} · ${item.status}` }))
  ];

  const renderSearchResults = query => {
    const cleanQuery = query.trim().toLowerCase();
    if (!cleanQuery) {
      searchResults.innerHTML = '<p class="search-hint">Search by title, category, author, or a phrase you remember.</p>';
      return;
    }
    const matches = searchableItems().filter(item => `${item.title} ${item.detail}`.toLowerCase().includes(cleanQuery)).slice(0, 12);
    if (!matches.length) {
      searchResults.innerHTML = '<p class="search-no-results">Nothing found. Try a different word.</p>';
      return;
    }
    searchResults.innerHTML = matches.map(item => `
      <button class="search-result" type="button" data-result-kind="${item.kind}" data-result-id="${escapeHTML(item.id)}">
        <strong>${escapeHTML(item.title)}</strong><small>${escapeHTML(item.detail)}</small><span aria-hidden="true">↗</span>
      </button>`).join("");
  };

  const openBookNote = bookId => {
    const card = $(`[data-book-id="${CSS.escape(bookId)}"]`, bookGrid);
    if (!card) return;
    const expanded = card.getAttribute("aria-expanded") === "true";
    $$(".book-card", bookGrid).forEach(item => item.setAttribute("aria-expanded", "false"));
    card.setAttribute("aria-expanded", String(!expanded));
  };

  const handleSearchResult = button => {
    const kind = button.dataset.resultKind;
    const id = button.dataset.resultId;
    closeSearch();
    if (kind === "essay") {
      openReader(essaysById.get(id));
      return;
    }
    if (kind === "note") {
      const note = archive.fieldNotes.find(item => item.id === id);
      const target = $(`#note-${CSS.escape(id)}`);
      if (target) target.scrollIntoView({ behavior: reduceMotion ? "auto" : "smooth", block: "center" });
      if (note && note.sourceId) target?.classList.add("search-highlight");
      return;
    }
    if (kind === "book") {
      const card = $(`[data-book-id="${CSS.escape(id)}"]`, bookGrid);
      card?.scrollIntoView({ behavior: reduceMotion ? "auto" : "smooth", block: "center" });
      openBookNote(id);
    }
  };

  const animateHero = () => {
    if (!window.gsap || !window.ScrollTrigger || reduceMotion) return;
    const gsap = window.gsap;
    gsap.registerPlugin(window.ScrollTrigger);
    gsap.fromTo(".hero-eyebrow", { opacity: 0, y: 12 }, { opacity: 1, y: 0, duration: 0.7, ease: "power3.out", delay: 0.12 });
    gsap.fromTo(".hero-line > span", { yPercent: 115, opacity: 0 }, { yPercent: 0, opacity: 1, duration: 1.1, stagger: 0.13, ease: "power4.out", delay: 0.2 });
    gsap.fromTo([".hero-description", ".hero-actions", ".hero-aside", ".hero-bottomline"], { opacity: 0, y: 18 }, { opacity: 1, y: 0, duration: 0.8, stagger: 0.1, ease: "power3.out", delay: 0.6 });
  };

  const animateReveals = () => {
    if (!window.gsap || !window.ScrollTrigger || reduceMotion) return;
    const gsap = window.gsap;
    $$(".essay-card, .field-note, .book-card").forEach((element, index) => {
      if (element.dataset.revealReady === "true") return;
      element.dataset.revealReady = "true";
      gsap.fromTo(element, { opacity: 0, y: 28 }, {
        opacity: 1,
        y: 0,
        duration: 0.75,
        delay: (index % 4) * 0.045,
        ease: "power3.out",
        clearProps: "opacity,transform",
        scrollTrigger: { trigger: element, start: "top 90%", once: true }
      });
    });
  };

  essayGrid.addEventListener("click", event => {
    const button = event.target.closest("[data-open-essay]");
    if (button) openReader(essaysById.get(button.dataset.openEssay));
  });

  noteGrid.addEventListener("click", event => {
    const link = event.target.closest("[data-open-essay]");
    if (link) {
      event.preventDefault();
      openReader(essaysById.get(link.dataset.openEssay));
    }
  });

  bookGrid.addEventListener("click", event => {
    const card = event.target.closest("[data-book-id]");
    if (card) openBookNote(card.dataset.bookId);
  });

  $("#essay-filters").addEventListener("click", event => {
    const button = event.target.closest("[data-filter]");
    if (button) setActiveFilter(button.dataset.filter);
  });

  $("#open-search").addEventListener("click", openSearch);
  $("#close-search").addEventListener("click", closeSearch);
  searchInput.addEventListener("input", event => renderSearchResults(event.target.value));
  searchResults.addEventListener("click", event => {
    const button = event.target.closest("[data-result-kind]");
    if (button) handleSearchResult(button);
  });
  searchInput.addEventListener("keydown", event => {
    if (event.key === "Enter") {
      const firstResult = $("[data-result-kind]", searchResults);
      if (firstResult) handleSearchResult(firstResult);
    }
  });

  $("#close-reader").addEventListener("click", closeReader);
  $("#reader-return").addEventListener("click", closeReader);
  readerPanel.addEventListener("scroll", updateReaderProgress, { passive: true });
  readerDialog.addEventListener("cancel", event => {
    event.preventDefault();
    closeReader();
  });
  readerDialog.addEventListener("click", event => {
    if (event.target === readerDialog) closeReader();
  });

  searchDialog.addEventListener("click", event => {
    if (event.target === searchDialog) closeSearch();
  });

  document.addEventListener("keydown", event => {
    if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
      event.preventDefault();
      if (searchDialog.open) closeSearch();
      else openSearch();
    }
    if (event.key === "Escape" && searchDialog.open) closeSearch();
  });

  const menuButton = $("#mobile-menu-trigger");
  const mainNav = $(".main-nav");
  menuButton.addEventListener("click", () => {
    const expanded = menuButton.getAttribute("aria-expanded") === "true";
    menuButton.setAttribute("aria-expanded", String(!expanded));
    mainNav.classList.toggle("is-open", !expanded);
  });
  mainNav.addEventListener("click", event => {
    if (event.target.closest("a")) {
      menuButton.setAttribute("aria-expanded", "false");
      mainNav.classList.remove("is-open");
    }
  });

  window.addEventListener("resize", moveFilterIndicator, { passive: true });
  $("#current-year").textContent = new Date().getFullYear();

  renderEssays();
  renderFieldNotes();
  renderBooks();
  requestAnimationFrame(moveFilterIndicator);
  animateHero();
  animateReveals();
})();
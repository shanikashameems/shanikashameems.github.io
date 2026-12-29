(() => {
  const preloader = document.getElementById("preloader");
  if (!preloader) return;

  let exitScheduled = false;
  let finished = false;
  const startedAt = Date.now();
  const minimumDisplayMs = 2850;

  const beginExit = () => {
    if (finished) return;
    finished = true;

    const progress = document.getElementById("preloader-progress");
    if (progress) progress.style.width = "100%";
    preloader.classList.add("is-leaving");

    // Signal the homepage only after the preloader has completely exited.
    window.setTimeout(() => {
      document.body.classList.add("loader-finished");
      preloader.remove();
      window.dispatchEvent(new Event("archive:ready"));
    }, 1450);
  };

  const requestExit = () => {
    if (exitScheduled || finished) return;
    exitScheduled = true;
    const remaining = Math.max(0, minimumDisplayMs - (Date.now() - startedAt));
    window.setTimeout(beginExit, remaining);
  };

  if (document.readyState === "complete") requestExit();
  else window.addEventListener("load", requestExit, { once: true });

  // Fail-safe: never let the loader block the page indefinitely.
  window.setTimeout(requestExit, 3200);
})();

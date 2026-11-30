(() => {
  let finished = false;

  const finish = () => {
    if (finished) return;
    const preloader = document.getElementById("preloader");
    if (!preloader) return;

    finished = true;
    const progress = document.getElementById("preloader-progress");
    if (progress) progress.style.width = "100%";
    preloader.classList.add("is-leaving");

    // The curtain finishes its 1.05s exit, and visibility flips at 1.18s.
    // Start the hero typewriter only after that transition has completed.
    window.setTimeout(() => {
      document.body.classList.add("loader-finished");
    }, 1220);

    window.setTimeout(() => preloader.remove(), 1450);
  };

  if (document.readyState === "complete") finish();
  else window.addEventListener("load", finish, { once: true });

  window.setTimeout(finish, 3200);
})();

// Section nav highlight and BibTeX copy (static/js/page.js).
(function () {
  // ---------- section nav: highlight the section in view ----------
  const links = [...document.querySelectorAll('.sec-nav a[href^="#"]')];
  const targets = links
    .map((a) => [a, document.querySelector(a.getAttribute('href'))])
    .filter(([, el]) => el);

  function update() {
    const line = window.innerHeight * 0.35;
    let current = null;
    for (const [a, el] of targets) {
      if (el.getBoundingClientRect().top <= line) current = a;
    }
    // At the very bottom, the last section is the current one.
    if (window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 4) {
      current = targets[targets.length - 1][0];
    }
    links.forEach((a) => {
      const on = a === current;
      a.classList.toggle('active', on);
      if (on) a.setAttribute('aria-current', 'true'); else a.removeAttribute('aria-current');
    });
    document.body.classList.toggle('scrolled', window.scrollY > 40);
  }
  let ticking = false;
  window.addEventListener('scroll', () => {
    if (ticking) return;
    ticking = true;
    requestAnimationFrame(() => { update(); ticking = false; });
  }, { passive: true });
  window.addEventListener('resize', update);
  update();

  // ---------- BibTeX copy ----------
  const btn = document.querySelector('.bib-copy');
  const code = document.querySelector('.bib pre');
  if (btn && code) {
    btn.addEventListener('click', async () => {
      const label = btn.querySelector('span');
      try {
        await navigator.clipboard.writeText(code.innerText.trim());
        label.textContent = 'Copied';
        btn.classList.add('done');
      } catch (e) {
        // Clipboard can be unavailable (e.g. insecure context): select the text instead.
        const range = document.createRange();
        range.selectNodeContents(code);
        const sel = window.getSelection();
        sel.removeAllRanges();
        sel.addRange(range);
        label.textContent = 'Press Ctrl+C';
      }
      setTimeout(() => { label.textContent = 'Copy'; btn.classList.remove('done'); }, 1600);
    });
  }
})();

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

  // ---------- scroll cue: on a tall screen, keep Method below the fold and point down to it ----------
  const cue = document.querySelector('.scroll-cue');
  const method = document.querySelector('#method');
  const hero = document.querySelector('.hero');
  function placeCue() {
    if (!cue || !method) return;
    cue.style.paddingTop = '';
    cue.style.paddingBottom = '';
    hero.style.paddingTop = '';
    // the section box, not its title: the title is offset by its reveal animation
    const top = method.getBoundingClientRect().top + window.scrollY;
    const extra = Math.max(0, window.innerHeight - top);
    // padding, not margin: a margin would collapse into the demo's own bottom margin
    // a third of the spare height above the title, the rest above the cue, so the top block sits centred
    if (extra) {
      const up = Math.round(extra / 3);
      hero.style.paddingTop = parseFloat(getComputedStyle(hero).paddingTop) + up + 'px';
      const lift = Math.min(36, extra - up);   // keep the cue a little above the bottom edge
      cue.style.paddingTop = 14 + extra - up - lift + 'px';
      cue.style.paddingBottom = lift + 'px';
    }
  }
  window.addEventListener('load', () => { placeCue(); setTimeout(placeCue, 800); });
  // clicking the cue glides down to Method instead of jumping
  if (cue && method) {
    cue.addEventListener('click', (e) => {
      if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
      e.preventDefault();
      const from = window.scrollY;
      const to = method.getBoundingClientRect().top + from - (parseFloat(getComputedStyle(method).scrollMarginTop) || 0);
      const dur = Math.min(1400, Math.max(700, Math.abs(to - from) * 0.9));
      const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
      const t0 = performance.now();
      let stop = false;
      const cancel = () => { stop = true; };
      window.addEventListener('wheel', cancel, { once: true, passive: true });
      window.addEventListener('touchstart', cancel, { once: true, passive: true });
      (function step(now) {
        if (stop) return;
        const t = Math.min(1, (now - t0) / dur);
        window.scrollTo(0, from + (to - from) * ease(t));
        if (t < 1) requestAnimationFrame(step);
        else history.replaceState(null, '', '#method');
      })(t0);
    });
  }
  window.addEventListener('resize', placeCue);
  placeCue();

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

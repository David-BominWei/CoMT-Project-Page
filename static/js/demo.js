// Live demo at the top of the page.
// One example plays at a time. CoMT's output (unedited up to the last visual span,
// then cut with an ellipsis) streams into the trace box. Every visual token (start, pads, end) appears as a chip. Spans
// with a decoder fly into it and the decoded output appears on the right.
// The bar at the bottom shows progress. Clicking the bar or a span tick jumps there.
(function () {
  const root = document.querySelector('.demo');
  const DATA = window.COMT_DEMO_TRACES;
  if (!root || !DATA) return;

  const SCENES = [
    {
      key: 'perceptual',
      name: 'Perceptual',
      kind: 'Perceptual reasoning',
      img: 'static/images/demo/bear.jpg',
      // decodes available for this run: the gdepth span and the three instance spans
      decode: { gdepth: true, sam: true },
    },
    {
      key: 'analytical',
      name: 'Analytical',
      kind: 'Analytical reasoning',
      img: 'static/images/demo/geometry.jpg',
      decode: {},
      // The one edit to a raw output: this run's gdepth span (and its "Front-to-back:"
      // label) is left out of the page, since no depth decode is shown for it.
      drop: /\s*Front-to-back:\s*<\|gdepth_start\|>[\s\S]*?<\|gdepth_end\|>/,
    },
  ];

  const CHAR_MS = 6;      // streaming speed of text (per character, revealed a word at a time)
  const PAD_MS = 38;      // one visual token
  const HOLD_MS = 3200;   // pause on the answer before the next scene
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  // ---------- parse the raw model output into text and token spans ----------
  const SPAN_RE = /<\|(gdino|gdepth|sam)_start\|>([\s\S]*?)<\|\1_(end|empty)\|>/g;
  function parse(sc) {
    const raw = sc.drop ? DATA[sc.key].output.replace(sc.drop, '') : DATA[sc.key].output;
    const think = raw.split('</think>')[0].replace(/^<think>\s*/, '');
    const ans = (raw.split('<answer>')[1] || '').split('</answer>')[0];
    const boxed = (ans.match(/\\boxed\{([^}]*)\}/) || [, DATA[sc.key].answer])[1];
    const steps = [['tag', '<think>\n']];
    let last = 0;
    let inst = 0;
    let m;
    SPAN_RE.lastIndex = 0;
    while ((m = SPAN_RE.exec(think))) {
      if (m.index > last) steps.push(['t', think.slice(last, m.index)]);
      const n = (m[2].match(/<\|[a-z_0-9]+\|>/g) || []).length;
      if (m[1] === 'gdino') steps.push(['k', 'gdino', n]);
      else if (m[1] === 'gdepth') steps.push(['k', 'gdepth', n, sc.decode.gdepth ? 'depth' : null]);
      else { inst += 1; steps.push(['k', 'inst' + inst, n, sc.decode.sam ? 'inst' : null, inst]); }
      last = SPAN_RE.lastIndex;
    }
    // The reasoning after the last visual span runs until the box is nearly full,
    // then it is cut (see fitTail) and marked with an ellipsis.
    steps.push(['tail', think.slice(last)]);
    steps.push(['el', ' …']);
    steps.push(['tag', '\n</think>']);
    // Show the question without its answer options; the chosen option's text follows the boxed answer.
    const lines = DATA[sc.key].prompt.replace(/^Hint:.*\n/, '').split('\n');
    const opts = {};
    const prompt = lines.filter((l) => {
      const o = l.match(/^([A-H])\.\s*(.*)$/);
      if (o) { opts[o[1]] = o[2]; return false; }
      return true;
    }).join('\n');
    return { steps, boxed, choice: opts[boxed] || '', prompt };
  }
  // First n words of text, keeping its leading whitespace and line breaks.
  function firstWords(text, n) {
    const re = /\S+/g;
    let m;
    let end = 0;
    for (let i = 0; i < n && (m = re.exec(text)); i++) end = m.index + m[0].length;
    return text.slice(0, end);
  }
  const countWords = (text) => (text.match(/\S+/g) || []).length;
  SCENES.forEach((sc) => Object.assign(sc, parse(sc)));

  // ---------- elements ----------
  const $ = (s) => root.querySelector(s);
  const stage = $('.stage');
  const img = $('.st-img');
  const kind = $('.st-kind');
  const q = $('.st-q');
  const trace = $('.st-trace');
  const answer = $('.st-answer');
  const ansBox = $('.ans-box');
  const ansChoice = $('.ans-choice');
  const decCol = $('.st-dec');
  const dec = {
    depth: root.querySelector('[data-dec="depth"]'),
    inst: root.querySelector('[data-dec="inst"]'),
  };
  const instLayers = [...root.querySelectorAll('.o-inst')];
  const playBtn = $('.tl-play');
  const scenesEl = $('.tl-scenes');
  const bar = $('.tl-bar');
  const fill = $('.tl-fill');
  const ticksEl = $('.tl-ticks');

  let paused = false;
  let visible = true;
  let instant = false;   // true while fast-forwarding after a jump
  let follow = true;     // keep the trace scrolled to the newest text
  let gen = 0;
  let elapsed = 0;
  let total = 1;
  let current = 0;

  trace.addEventListener('scroll', () => {
    follow = trace.scrollHeight - trace.scrollTop - trace.clientHeight < 24;
  });
  function scrollDown() { if (follow) trace.scrollTop = trace.scrollHeight; }

  function chip(cls) {
    const c = document.createElement('span');
    c.className = 'tok ' + cls;
    if (instant) c.style.animation = 'none';
    return c;
  }
  const once = (fn) => { let done = false; return () => { if (!done) { done = true; fn(); } }; };

  // ---------- a scene as a list of timed operations ----------
  // Each op is { ms, step(p) } with p going from 0 to 1, plus an optional tick class.
  function build(sc) {
    const ops = [];
    let caret;
    ops.push({ ms: 0, step: once(() => {
      caret = document.createElement('span');
      caret.className = 'caret';
      trace.append(caret);
    }) });
    for (let [type, val, n, decName, idx] of sc.steps) {
      if (type === 'tail') { type = 't'; val = sc.tailText; }
      if (type === 'tag' || type === 't' || type === 'el') {
        // Text appears word by word, each word fading in (no letter-by-letter typing).
        const pieces = val.match(/\S+\s*|\s+/g) || [];
        const ends = [];
        let acc = 0;
        for (const w of pieces) { acc += w.length; ends.push(acc); }
        let box;
        let shown = 0;
        const make = once(() => {
          box = document.createElement('span');
          if (type !== 't') box.className = type === 'tag' ? 'tag' : 'elide';
          trace.insertBefore(box, caret);
        });
        ops.push({ ms: Math.max(16, val.length * CHAR_MS), step: (p) => {
          make();
          const upto = p * val.length;
          while (shown < pieces.length && (ends[shown] <= upto || p >= 1)) {
            const w = document.createElement('span');
            w.className = 'w';
            if (instant) w.style.animation = 'none';
            w.textContent = pieces[shown++];
            box.append(w);
          }
          scrollDown();
        } });
        continue;
      }
      let g;
      ops.push({ ms: 80, tick: val, step: once(() => {
        g = document.createElement('span');
        g.className = 'tok-group';
        g.dataset.kind = val;
        g.dataset.n = n;
        g.dataset.dec = decName || '';
        g.dataset.idx = idx || '';
        g.tabIndex = 0;
        g.setAttribute('role', 'button');
        g.setAttribute('aria-label', `${kindName(val)} tokens, show decode`);
        trace.insertBefore(g, caret);
        g.append(chip('sp'));
        scrollDown();
      }) });
      for (let i = 0; i < n; i++) ops.push({ ms: PAD_MS, step: once(() => { g.append(chip(val)); scrollDown(); }) });
      ops.push({ ms: 180, step: once(() => { g.append(chip('sp')); scrollDown(); }) });
      if (!decName) continue;
      ops.push({ ms: 700, step: once(() => { if (!instant) fly(g, dec[decName].querySelector('.dec-box')); }) });
      ops.push({ ms: 500, step: once(() => {
        g.classList.add('sent');
        const box = dec[decName].querySelector('.dec-box');
        if (!instant) {
          box.classList.add('busy');
          setTimeout(() => box.classList.remove('busy'), 420);
        }
        dec[decName].querySelector('.dec-out').classList.add('on');
        if (decName === 'inst') instLayers[idx - 1].classList.add('on');
      }) });
    }
    ops.push({ ms: 300, step: once(() => caret.remove()) });
    ops.push({ ms: HOLD_MS, step: once(() => answer.classList.add('on')) });
    return ops;
  }

  // Copy a token group and move the copy into a decoder.
  function fly(group, target) {
    const r0 = root.getBoundingClientRect();
    const a = group.getBoundingClientRect();
    const b = target.getBoundingClientRect();
    const tr = trace.getBoundingClientRect();
    if (a.bottom < tr.top || a.top > tr.bottom) return;   // scrolled out of view
    const f = group.cloneNode(true);
    f.className = 'flyer';
    f.querySelectorAll('.tok').forEach((t) => { t.style.animation = 'none'; });
    f.style.left = a.left - r0.left + 'px';
    f.style.top = a.top - r0.top + 'px';
    root.append(f);
    const s = Math.min(1, (b.width - 16) / a.width);
    const dx = b.left + (b.width - a.width * s) / 2 - a.left;
    const dy = b.top + (b.height - a.height * s) / 2 - a.top;
    requestAnimationFrame(() => requestAnimationFrame(() => {
      f.style.transform = `translate(${dx}px, ${dy}px) scale(${s})`;
    }));
    setTimeout(() => { f.style.opacity = '0'; }, 380);
    setTimeout(() => f.remove(), 1200);
  }

  // ---------- click a token span: pause and replay its decode ----------
  const kindName = (k) => (k.startsWith('inst') ? 'instance' : k);
  const DEC_LABEL = { depth: 'Depth decoder', inst: 'SAM 3 decoder' };
  const pop = document.createElement('div');
  pop.className = 'tok-pop';
  pop.setAttribute('role', 'status');
  root.append(pop);
  let focused = null;
  let focusTimer = 0;

  function setPaused(v) {
    paused = v;
    playBtn.setAttribute('aria-pressed', String(paused));
    playBtn.setAttribute('aria-label', paused ? 'Play animation' : 'Pause animation');
  }

  function clearFocus() {
    clearTimeout(focusTimer);
    if (focused) focused.classList.remove('focus');
    focused = null;
    pop.classList.remove('on');
    root.querySelectorAll('.dec-out.focus').forEach((o) => o.classList.remove('focus'));
    root.querySelectorAll('.dec-box.busy').forEach((b) => b.classList.remove('busy'));
    instLayers.forEach((l) => l.classList.remove('dimmed'));
  }

  function focusSpan(g) {
    clearFocus();
    setPaused(true);
    focused = g;
    g.classList.add('focus');
    const kindKey = g.dataset.kind;
    const decName = g.dataset.dec;
    const idx = Number(g.dataset.idx);
    pop.innerHTML = '';
    const t = document.createElement('strong');
    t.textContent = `${kindName(kindKey)} · ${g.dataset.n} tokens`;
    const d = document.createElement('span');
    d.textContent = decName ? `→ ${DEC_LABEL[decName]}` : 'no decode shown here';
    pop.append(t, d);
    // place the label above the span (below it if there is no room)
    const r0 = root.getBoundingClientRect();
    const a = g.getBoundingClientRect();
    pop.classList.add('on');
    const left = Math.min(Math.max(8, a.left - r0.left + a.width / 2 - pop.offsetWidth / 2), root.clientWidth - pop.offsetWidth - 8);
    let top = a.top - r0.top - pop.offsetHeight - 8;
    if (a.top - pop.offsetHeight - 8 < trace.getBoundingClientRect().top - 40) top = a.bottom - r0.top + 8;
    pop.style.left = left + 'px';
    pop.style.top = top + 'px';
    if (!decName) return;
    fly(g, dec[decName].querySelector('.dec-box'));
    focusTimer = setTimeout(() => {
      const box = dec[decName].querySelector('.dec-box');
      const out = dec[decName].querySelector('.dec-out');
      box.classList.add('busy');
      setTimeout(() => box.classList.remove('busy'), 420);
      out.classList.add('on', 'focus');
      if (decName === 'inst') {
        instLayers.forEach((l, j) => {
          if (j === idx - 1) l.classList.add('on');
          l.classList.toggle('dimmed', j !== idx - 1);
        });
      }
    }, 600);
  }

  trace.addEventListener('click', (e) => {
    const g = e.target.closest('.tok-group');
    if (g && trace.contains(g)) focusSpan(g);
    else if (focused) { clearFocus(); setPaused(false); }
  });
  trace.addEventListener('keydown', (e) => {
    const g = e.target.closest && e.target.closest('.tok-group');
    if (g && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); focusSpan(g); }
  });

  // Static rendering of a whole scene's trace (used for measuring).
  function renderStatic(box, sc, tail) {
    box.textContent = '';
    for (const [type, val, n] of sc.steps) {
      if (type === 'tag' || type === 'el') {
        const e = document.createElement('span');
        e.className = type === 'tag' ? 'tag' : 'elide';
        e.textContent = val;
        box.append(e);
      } else if (type === 't' || type === 'tail') {
        box.append(type === 'tail' ? tail : val);
      } else {
        const g = document.createElement('span');
        g.className = 'tok-group';
        g.append(chip('sp'));
        for (let i = 0; i < n; i++) g.append(chip(val));
        g.append(chip('sp'));
        box.append(g);
      }
    }
  }

  // Find how much of the tail fits in the trace box with a little room to spare.
  // Prefers to stop at the end of a sentence, else after a comma.
  function fitTail(sc) {
    const col = root.querySelector('.st-text');
    const clone = col.cloneNode(true);
    // On phones the text column is display: contents, so measure with the trace's own width.
    const flat = getComputedStyle(col).display === 'contents';
    const w = flat ? trace.offsetWidth : col.offsetWidth;
    clone.style.cssText = `position:absolute;visibility:hidden;left:0;top:0;display:flex;flex-direction:column;width:${w}px;` +
      (flat ? '' : `height:${col.offsetHeight}px;`);
    clone.querySelector('.st-q').textContent = sc.prompt;
    clone.querySelector('.st-answer').classList.add('on');
    root.append(clone);
    const box = clone.querySelector('.st-trace');
    const room = box.clientHeight - 14;
    box.style.flex = 'none';
    box.style.height = 'auto';
    const tail = sc.steps.find((x) => x[0] === 'tail')[1];
    const fits = (k) => { renderStatic(box, sc, firstWords(tail, k)); return box.offsetHeight <= room; };
    let lo = 0;
    let hi = countWords(tail);
    while (lo < hi) {               // largest k that fits
      const mid = Math.ceil((lo + hi) / 2);
      if (fits(mid)) lo = mid; else hi = mid - 1;
    }
    clone.remove();
    const words = tail.match(/\S+/g) || [];
    let k = lo;
    for (let i = lo; i > Math.max(0, lo - 14); i--) {
      if (/[.?!]$/.test(words[i - 1])) { k = i; break; }
    }
    if (k === lo) {
      for (let i = lo; i > Math.max(0, lo - 8); i--) {
        if (/,$/.test(words[i - 1])) { k = i; break; }
      }
    }
    sc.tailText = firstWords(tail, Math.max(k, 1)).replace(/[,;:]$/, '');
  }

  function clearScene(sc) {
    clearFocus();
    root.querySelectorAll('.flyer').forEach((f) => f.remove());
    img.src = sc.img;
    kind.textContent = sc.kind;
    q.textContent = sc.prompt;
    ansBox.textContent = sc.boxed;
    ansChoice.textContent = sc.choice;
    trace.textContent = '';
    trace.scrollTop = 0;
    follow = true;
    answer.classList.remove('on');
    Object.values(dec).forEach((d) => d.querySelector('.dec-out').classList.remove('on'));
    instLayers.forEach((l) => l.classList.remove('on'));
    decCol.classList.toggle('idle', !Object.keys(sc.decode).length);
  }

  // ---------- timeline ----------
  function setProgress() {
    fill.style.width = Math.min(100, 100 * elapsed / total) + '%';
  }

  function drawTicks(ops) {
    ticksEl.textContent = '';
    let t = 0;
    for (const op of ops) {
      if (op.tick) {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'tl-tick tok ' + op.tick;
        b.style.left = (100 * t / total) + '%';
        b.setAttribute('aria-label', 'Jump to ' + op.tick.replace(/\d$/, '') + ' tokens');
        const at = t;
        b.addEventListener('click', (e) => { e.stopPropagation(); play(current, at); });
        ticksEl.append(b);
      }
      t += op.ms;
    }
  }

  bar.addEventListener('click', (e) => {
    const r = bar.getBoundingClientRect();
    const frac = Math.min(1, Math.max(0, (e.clientX - r.left) / r.width));
    play(current, frac * total);
  });

  // Advance one op over ms of playing time. Ends early on a jump or scene switch.
  function runOp(op, from, myGen) {
    return new Promise((resolve) => {
      if (op.ms === 0) { op.step(1); return resolve(true); }
      let t = from;
      let last = performance.now();
      op.step(t / op.ms);
      function tick(now) {
        if (myGen !== gen) return resolve(false);
        if (!paused && visible && !document.hidden) {
          const d = Math.min(now - last, op.ms - t);
          t += d;
          elapsed += d;
          op.step(t / op.ms);
          setProgress();
        }
        last = now;
        if (t >= op.ms) resolve(true); else requestAnimationFrame(tick);
      }
      requestAnimationFrame(tick);
    });
  }

  function pause(ms, myGen) {
    return runOp({ ms, step() {} }, 0, myGen).then((ok) => { return ok; });
  }

  const sceneBtns = SCENES.map((sc, i) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'tl-scene';
    b.setAttribute('role', 'tab');
    b.textContent = `${i + 1}  ${sc.name}`;
    b.addEventListener('click', () => play(i, 0));
    scenesEl.append(b);
    return b;
  });

  playBtn.addEventListener('click', () => {
    if (paused) clearFocus();
    setPaused(!paused);
  });

  if ('IntersectionObserver' in window) {
    new IntersectionObserver((e) => { visible = e[0].isIntersecting; }, { threshold: 0.05 }).observe(root);
  }

  // Play scene i from time `at` (ms), then keep looping through the scenes.
  async function play(i, at) {
    const myGen = ++gen;
    let idx = i;
    let start = at || 0;
    for (;;) {
      current = idx;
      const sc = SCENES[idx];
      sceneBtns.forEach((b, j) => b.setAttribute('aria-selected', String(j === idx)));
      fitTail(sc);
      const ops = build(sc);
      total = ops.reduce((s, o) => s + o.ms, 0);
      drawTicks(ops);

      if (start === 0 && !reduce && !paused) {
        elapsed = 0;
        setProgress();
        stage.classList.add('fading');
        if (!(await pause(300, myGen))) return;
        elapsed = 0;
        clearScene(sc);
        stage.classList.remove('fading');
        if (!(await pause(300, myGen))) return;
        elapsed = 0;
      } else {
        stage.classList.remove('fading');
        clearScene(sc);
      }

      // fast-forward to the start time without animation
      if (reduce) start = total;
      let k = 0;
      let into = 0;
      let t = 0;
      instant = true;
      trace.classList.add('instant');
      while (k < ops.length && t + ops[k].ms <= start) { ops[k].step(1); t += ops[k].ms; k++; }
      if (k < ops.length && start > t) { into = start - t; ops[k].step(into / ops[k].ms); }
      instant = false;
      trace.classList.remove('instant');
      elapsed = Math.min(start, total);
      setProgress();
      if (reduce) { playBtn.hidden = true; return; }

      for (; k < ops.length; k++) {
        if (!(await runOp(ops[k], into, myGen))) return;
        into = 0;
      }
      idx = (idx + 1) % SCENES.length;
      start = 0;
    }
  }

  let lastW = root.offsetWidth;
  let rt;
  window.addEventListener('resize', () => {
    clearTimeout(rt);
    rt = setTimeout(() => {
      if (root.offsetWidth === lastW) return;
      lastW = root.offsetWidth;
      play(current, Math.min(elapsed, total - 1));
    }, 250);
  });

  const go = () => play(0, 0);
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(go); else go();
})();

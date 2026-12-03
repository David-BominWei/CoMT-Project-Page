// Method section: a schematic animation of how CoMT is trained (train example from the paper's method figure).
// Stage 1 (SFT warm-up): the VLM writes one interleaved chain. Each visual token group moves onto its
// family's trained head (a projection, into Depth Anything V2 or the SAM 3 decoder). The decoded output and the
// frozen teacher's target meet in one loss box (target left, decoded right), which runs and adds that family's loss to the tally.
// Text tokens get the cross-entropy loss. The heads and teachers are not needed at inference.
// It starts when the section scrolls into view. The bar and its ticks jump between steps.
(function () {
  const root = document.querySelector('.mth');
  if (!root) return;

  const STEPS = {
    in: ['Input', 'The image and the question go into the vision-language model.'],
    gen: ['Reasoning', 'CoMT writes one reasoning chain. Text tokens and visual tokens are interleaved.'],
    gdino: ['gdino', 'A projection decodes the gdino tokens into DINOv2 features. The loss compares them with the DINOv2 features of the image.'],
    gdepth: ['gdepth', 'A projection sends the gdepth tokens into Depth Anything V2 to decode a depth map. The loss compares it with the depth that Depth Anything V2 predicts from the image.'],
    inst: ['instance', 'Each instance group is projected into a prompt for the SAM 3 decoder. The loss compares its mask with the SAM 3 mask of the same object.'],
    ce: ['Text', 'Text tokens are trained with the next-token cross-entropy loss.'],
    opt: ['Inference', 'At inference, CoMT reasons with its visual tokens directly. The heads and teachers are not needed.'],
  };
  const ORDER = Object.keys(STEPS);
  const LOSS = { gdino: 'DINO loss', gdepth: 'Depth loss', inst: 'Instance loss' };
  const IMG = 'static/images/method/';
  const OUT = {
    gdino: { pred: IMG + 'train_dino_pred.jpg', gt: IMG + 'train_dino_gt.jpg' },
    gdepth: { pred: IMG + 'train_depth_pred.jpg', gt: IMG + 'train_depth_gt.jpg' },
    inst: { pred: IMG + 'train_mask_pred.jpg', gt: IMG + 'train_mask_gt.jpg' },
  };

  // The train example, drawn as chips. Text runs are shortened.
  // Every visual token is drawn: 16 gdino pads, 4 per other group.
  const STREAM = [
    ['run', 7], ['grp', 'gdino', 'gdino', 16],
    ['run', 7], ['grp', 'gdepth', 'gdepth', 4],
    ['run', 7], ['grp', 'inst', 'inst1', 4],
    ['run', 7],
  ];

  const TEXT_MS = 45;
  const PAD_MS = 40;
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  const $ = (s, el = root) => el.querySelector(s);
  const input = $('.mth-input');
  const photo = $('.mth-img');
  const vlm = $('.mth-vlm');
  const stream = $('.mth-stream');
  const lossbox = $('.lossbox');
  const lbName = $('.lb-name');
  const slot = { pred: $('.lb-slot.pred'), gt: $('.lb-slot.gt') };
  const tally = $('.tally');
  const stepEl = $('.mth-step');
  const stepN = $('.mth-step-n');
  const stepT = $('.mth-step-t');
  const playBtn = $('.tl-play');
  const bar = $('.tl-bar');
  const fill = $('.tl-fill');
  const ticksEl = $('.tl-ticks');
  const tch = (k) => root.querySelector(`.tch[data-k="${k}"]`);
  const dec = (k) => root.querySelector(`.dec[data-k="${k}"]`);
  const proj = (k) => root.querySelector(`.proj[data-k="${k}"]`);

  let instant = false;
  let paused = false;
  let visible = false;
  let started = false;
  let gen = 0;
  let elapsed = 0;
  let total = 1;
  const timers = [];
  const later = (fn, ms) => { if (instant) fn(); else timers.push(setTimeout(fn, ms)); };
  const once = (fn) => { let done = false; return () => { if (!done) { done = true; fn(); } }; };

  // ---------- motion ----------
  // A copy flies from one element onto another and fades. It keeps its own shape: it starts fitted
  // inside `from` and lands fitted inside `to` (or filling `to` with fit = 'cover'). Nothing flies on jumps.
  function fly(from, to, copy, size, fit = 'contain', pad = 0) {
    if (instant || reduce) return;
    const r0 = root.getBoundingClientRect();
    const a = from.getBoundingClientRect();
    const b = to.getBoundingClientRect();
    if (!a.width || !b.width) return;
    const { w, h } = size;
    const s0 = Math.min(1.2, a.width / w, a.height / h);
    const fitTo = (bw, bh) => (fit === 'cover' ? Math.max(bw / w, bh / h) : Math.min(bw / w, bh / h));
    const s1 = Math.min(fit === 'cover' ? 99 : 1.2, fitTo(b.width - pad, b.height - pad));
    const left = a.left - r0.left + (a.width - w * s0) / 2;
    const top = a.top - r0.top + (a.height - h * s0) / 2;
    copy.classList.add('mth-fly');
    copy.style.left = left + 'px';
    copy.style.top = top + 'px';
    copy.style.width = w + 'px';
    copy.style.height = h + 'px';
    copy.style.transform = `scale(${s0})`;
    root.append(copy);
    const dx = b.left - r0.left + (b.width - w * s1) / 2 - left;
    const dy = b.top - r0.top + (b.height - h * s1) / 2 - top;
    requestAnimationFrame(() => requestAnimationFrame(() => {
      copy.style.transform = `translate(${dx}px, ${dy}px) scale(${s1})`;
    }));
    timers.push(setTimeout(() => { copy.style.opacity = '0'; }, 560));
    timers.push(setTimeout(() => copy.remove(), 1150));
  }
  const PIC = { w: 120, h: 90 };
  // a copy of a token group, as in the demo at the top
  function groupCopy(g) {
    const c = g.cloneNode(true);
    c.querySelectorAll('.tok').forEach((t) => { t.classList.remove('pop'); t.style.animation = 'none'; });
    const r = g.getBoundingClientRect();
    return [c, { w: r.width, h: r.height }];
  }
  function picture(src) {
    const i = document.createElement('img');
    i.src = src;
    i.alt = '';
    return i;
  }
  function feature(k) {
    const d = document.createElement('div');
    d.className = 'feat';
    d.style.background = getComputedStyle(tch(k)).backgroundColor;
    return d;
  }
  function busy(el) {
    if (instant) return;
    el.classList.add('busy');
    setTimeout(() => el.classList.remove('busy'), 420);
  }

  // ---------- state ----------
  function chip(cls) {
    const c = document.createElement('span');
    c.className = 'tok ' + cls;
    return c;
  }
  function setStep(key) {
    const [name, text] = STEPS[key];
    const n = `Step ${ORDER.indexOf(key) + 1} · ${name}`;
    if (stepT.textContent === text) return;
    if (instant || reduce) { stepN.textContent = n; stepT.textContent = text; return; }
    stepEl.classList.add('swap');
    timers.push(setTimeout(() => { stepN.textContent = n; stepT.textContent = text; stepEl.classList.remove('swap'); }, 200));
  }
  function setSlot(which, src) {
    const s = slot[which];
    if (!src) { s.classList.remove('on'); return; }
    s.querySelector('img').src = src;
    s.classList.add('on');
  }
  function addPill(cls, text) {
    const p = document.createElement('span');
    p.className = 'lpill ' + cls + (instant ? '' : ' pop');
    p.textContent = text;
    tally.append(p);
  }
  function reset() {
    timers.splice(0).forEach(clearTimeout);
    stepEl.classList.remove('swap');
    root.querySelectorAll('.mth-fly').forEach((f) => f.remove());
    root.querySelectorAll('.busy, .lit, .act').forEach((e) => e.classList.remove('busy', 'lit', 'act'));
    root.classList.remove('optional');
    lossbox.classList.remove('running');
    lossbox.removeAttribute('data-k');
    lbName.textContent = 'Loss';
    setSlot('pred', null);
    setSlot('gt', null);
    tally.textContent = '';
    stepN.textContent = '';
    stepT.textContent = '';
    // The whole chain is laid out up front with hidden chips, so nothing shifts while it plays.
    stream.textContent = '';
    for (const item of STREAM) {
      const el = document.createElement('span');
      if (item[0] === 'run') {
        el.className = 'run';
        const ce = document.createElement('span');
        ce.className = 'ce';
        ce.textContent = 'CE';
        el.append(ce);
        for (let i = 0; i < item[1]; i++) el.append(chip('tx off'));
      } else {
        el.className = 'grp';
        el.append(chip('sp off'));
        for (let i = 0; i < item[3]; i++) el.append(chip(item[2] + ' off'));
        el.append(chip('sp off'));
      }
      stream.append(el);
    }
  }

  // ---------- the scene as timed ops ----------
  // Each op is { ms, step(p) } with p from 0 to 1. Ops with a tick start a captioned step.
  function build() {
    const ops = [];
    const add = (ms, fn, tick) => ops.push({ ms, tick, step: once(fn) });

    add(1900, () => {
      setStep('in');
      input.classList.add('lit');
      fly(photo, vlm, picture(IMG + 'train.png'), PIC);
      later(() => vlm.classList.add('lit'), 550);
    }, 'in');
    add(0, () => setStep('gen'), 'gen');
    add(900, () => {});

    const show = (c) => { c.classList.remove('off'); c.parentElement.classList.add('shown'); if (!instant) c.classList.add('pop'); };
    const seen = {};
    STREAM.forEach((item, si) => {
      const el = () => stream.children[si];
      const n = item[0] === 'run' ? item[1] : item[3] + 2;
      for (let i = 0; i < n; i++) {
        const last = item[0] === 'grp' && i === n - 1;
        add(item[0] === 'run' ? TEXT_MS : (i === 0 ? 70 : last ? 160 : PAD_MS), () => show(el().querySelectorAll('.tok')[i]));
      }
      if (item[0] === 'run') return;

      // This group goes through its head, the teacher makes the target, and the loss box runs.
      const k = item[1];
      const first = !seen[k];
      seen[k] = true;
      // where the decoded output comes from
      const head = k === 'gdino' ? proj(k) : k === 'gdepth' ? tch(k) : dec(k);
      add(first ? 800 : 400, () => {
        if (first) setStep(k);
        root.querySelectorAll('.hrow').forEach((r) => r.classList.toggle('act', r.dataset.k === k));
        el().classList.add('sent');
        lossbox.dataset.k = k;
        lbName.textContent = LOSS[k];
        setSlot('pred', null);
        setSlot('gt', null);
        // the tokens are thrown onto this family's projection
        fly(el(), proj(k), ...groupCopy(el()), 'contain', 16);
      }, first ? k : undefined);
      add(650, () => busy(proj(k)));
      if (k === 'gdepth') {
        // Depth Anything V2 decodes the projected tokens into a depth map
        add(800, () => {
          fly(proj(k), tch(k), ...groupCopy(el()), 'contain', 16);
          later(() => busy(tch(k)), 600);
        });
      }
      if (k === 'inst') {
        // then on into the SAM 3 decoder, which also reads SAM 3's image features
        add(700, () => {
          fly(proj(k), dec(k), ...groupCopy(el()), 'contain', 16);
          busy(tch(k));
          fly(tch(k), dec(k), feature(k), { w: 14, h: 14 });
        });
        add(550, () => busy(dec(k)));
      }
      add(800, () => {
        fly(head, slot.pred.querySelector('.lb-img'), picture(OUT[k].pred), PIC, 'cover');
        later(() => setSlot('pred', OUT[k].pred), 600);
      });
      add(750, () => {
        // the target comes from the input image through the frozen teacher
        fly(photo, tch(k), picture(IMG + 'train.png'), PIC);
        later(() => busy(tch(k)), 550);
      });
      add(800, () => {
        fly(tch(k), slot.gt.querySelector('.lb-img'), picture(OUT[k].gt), PIC, 'cover');
        later(() => setSlot('gt', OUT[k].gt), 600);
      });
      add(1700, () => {
        if (!instant) lossbox.classList.add('running');
        later(() => { lossbox.classList.remove('running'); addPill(k, LOSS[k]); }, 1300);
      });
    });

    add(2600, () => {
      setStep('ce');
      lossbox.removeAttribute('data-k');
      root.querySelectorAll('.hrow').forEach((r) => r.classList.remove('act'));
      root.querySelectorAll('.run').forEach((r, i) => later(() => r.classList.add('ce-on'), i * 80));
      later(() => addPill('ce', 'CE loss'), 600);
    }, 'ce');
    add(3600, () => {
      setStep('opt');
      root.classList.add('optional');
    }, 'opt');
    return ops;
  }

  // ---------- timeline ----------
  const setProgress = () => { fill.style.width = Math.min(100, 100 * elapsed / total) + '%'; };
  function drawTicks(ops) {
    ticksEl.textContent = '';
    let t = 0;
    for (const op of ops) {
      if (op.tick) {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'tl-tick k-' + op.tick;
        b.style.left = (100 * t / total) + '%';
        b.setAttribute('aria-label', 'Jump to step: ' + STEPS[op.tick][0]);
        const at = t;
        b.addEventListener('click', (e) => { e.stopPropagation(); play(at + 1); });
        ticksEl.append(b);
      }
      t += op.ms;
    }
  }
  bar.addEventListener('click', (e) => {
    const r = bar.getBoundingClientRect();
    play(Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)) * total);
  });

  function setPaused(v) {
    paused = v;
    playBtn.setAttribute('aria-pressed', String(paused));
    playBtn.setAttribute('aria-label', paused ? 'Play animation' : 'Pause animation');
  }
  playBtn.addEventListener('click', () => { setPaused(!paused); if (!started) play(0); });

  function runOp(op, myGen) {
    return new Promise((resolve) => {
      if (op.ms === 0) { op.step(1); return resolve(true); }
      let t = 0;
      let last = performance.now();
      op.step(0);
      function tick(now) {
        if (myGen !== gen) return resolve(false);
        if (!paused && visible && !document.hidden) {
          const d = Math.min(now - last, op.ms - t);
          t += d;
          elapsed += d;
          setProgress();
        }
        last = now;
        if (t >= op.ms) resolve(true); else requestAnimationFrame(tick);
      }
      requestAnimationFrame(tick);
    });
  }

  // Play from time `at` (ms), then loop.
  async function play(at) {
    started = true;
    const myGen = ++gen;
    let start = at || 0;
    for (;;) {
      const ops = build();
      total = ops.reduce((s, o) => s + o.ms, 0);
      drawTicks(ops);
      reset();
      let k = 0;
      let t = 0;
      instant = true;
      while (k < ops.length && t + ops[k].ms <= start) { ops[k].step(1); t += ops[k].ms; k++; }
      instant = false;
      elapsed = t;
      setProgress();
      for (; k < ops.length; k++) {
        if (!(await runOp(ops[k], myGen))) return;
      }
      start = 0;
    }
  }

  // Reduced motion: show the finished diagram without the inference fade.
  function showStill() {
    started = true;
    const ops = build();
    total = ops.reduce((s, o) => s + o.ms, 0);
    reset();
    instant = true;
    ops.forEach((o) => o.step(1));
    instant = false;
    root.classList.remove('optional');
    elapsed = total;
    setProgress();
    playBtn.hidden = true;
  }

  // Start once the section is in view. Pause while it is off screen.
  if ('IntersectionObserver' in window) {
    new IntersectionObserver((e) => {
      visible = e[0].isIntersecting;
      if (visible && !started) {
        if (reduce) showStill(); else play(0);
      }
    }, { threshold: 0.35 }).observe(root);
  } else {
    visible = true;
    if (reduce) showStill(); else play(0);
  }
})();

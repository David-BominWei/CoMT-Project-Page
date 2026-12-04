// Method section: a schematic animation of how CoMT is trained, in two scenes.
// Stage 1 (SFT warm-up, train example from the paper's method figure): the VLM writes one interleaved chain.
// Each visual token group moves onto its family's trained head (a projection, into Depth Anything V2 or the
// SAM 3 decoder). The decoded output and the frozen teacher's target meet in one loss box (target left,
// decoded right), which runs and adds that family's loss to the tally. Text tokens get the cross-entropy loss.
// Stage 2 (RL, Sec. 3.3 of the paper): CoMT samples several rollouts of one question. The Stage 1 heads decode
// every visual group and score it against its teacher. The sequence-level reward then adds the answer reward and
// one segment per visual group, sized by that score. Rewards are compared across the rollouts to give each an
// advantage, and each score, compared across the rollouts, moves the advantage of its group's start token. On math
// and chart questions (the demo's geometry item) a text-only teacher distills the text tokens. The rollouts are
// schematic: their structure, rewards and scores are illustrative. Only the quality box shows real decodes.
// It starts when the section scrolls into view. The bar and its ticks jump between steps.
(function () {
  const root = document.querySelector('.mth');
  if (!root) return;

  const STEPS = {
    sft: {
      in: ['Input', 'The image and the question go into the vision-language model.'],
      gen: ['Reasoning', 'CoMT writes one reasoning chain. Text tokens and visual tokens are interleaved.'],
      gdino: ['gdino', 'A projection decodes the gdino tokens into DINOv2 features. The loss compares them with the DINOv2 features of the image.'],
      gdepth: ['gdepth', 'A projection sends the gdepth tokens into Depth Anything V2 to decode a depth map. The loss compares it with the depth that Depth Anything V2 predicts from the image.'],
      inst: ['instance', 'Each instance group is projected into a prompt for the SAM 3 decoder. The loss compares its mask with the SAM 3 mask of the same object.'],
      ce: ['Text', 'Text tokens are trained with the next-token cross-entropy loss.'],
      opt: ['Inference', 'At inference, CoMT reasons with its visual tokens directly. The heads and teachers are not needed.'],
    },
    rl: {
      roll: ['Rollouts', 'In RL, CoMT samples several reasoning chains for the same question.'],
      dec: ['Decode', 'The Stage 1 heads decode every visual token group. Each group gets a quality score against its teacher.'],
      rew: ['Reward', 'The sequence-level reward adds the answer reward and a reward for each visual token group. A better decoded group earns more.'],
      wrong: ['Wrong answer', 'A chain with a wrong answer earns no gdepth or instance reward. Its gdino tokens keep only the reward for being emitted.'],
      pen: ['Penalty', 'Instance tokens on a missing or repeated object earn nothing and are penalized.'],
      adv: ['Advantage', 'The rewards are compared across the chains. Chains above the group mean get a positive advantage. Every token in a chain shares it.'],
      tok: ['Token-level', 'Each quality score is also compared across the chains. It moves the advantage of its group\u2019s start token up or down.'],
      opd: ['Distillation', 'On math and chart questions, a text-only teacher guides the text tokens through on-policy distillation. The visual tokens are left to the rewards.'],
    },
  };
  const LOSS = { gdino: 'DINO loss', gdepth: 'Depth loss', inst: 'Instance loss' };
  const IMG = 'static/images/method/';
  const OUT = {
    gdino: { pred: IMG + 'train_dino_pred.jpg', gt: IMG + 'train_dino_gt.jpg' },
    gdepth: { pred: IMG + 'train_depth_pred.jpg', gt: IMG + 'train_depth_gt.jpg' },
    inst: { pred: IMG + 'train_mask_pred.jpg', gt: IMG + 'train_mask_gt.jpg' },
  };
  const INPUT = {
    train: { src: IMG + 'train.png', q: 'How many trains are in the image?', alt: 'A steam locomotive on a track in a forested valley' },
    geo: { src: 'static/images/demo/geometry.jpg', q: 'Square ABCD. CT is tangent to the semicircle. Find the angle ∠CTD.', alt: 'A square with a semicircle on one side and a tangent line' },
  };

  // Chains drawn as chips. Text runs are shortened. Every visual token is drawn: 16 gdino pads, 4 per other group.
  const TRAIN = [
    ['run', 7], ['grp', 'gdino', 'gdino', 16],
    ['run', 7], ['grp', 'gdepth', 'gdepth', 4],
    ['run', 7], ['grp', 'inst', 'inst1', 4],
    ['run', 7],
  ];

  // Four schematic rollouts of the train question, each with its own mix of visual token groups.
  // A group is ['grp', kind, chip class, pads, quality q in [0, 1], repeats an earlier object?].
  // `A` is the advantage bar. Rewards, scores and advantages are all illustrative.
  const ROLLS = [
    { ok: true, A: 0.54, chain: [['run', 4], ['grp', 'gdino', 'gdino', 16, 0.8], ['run', 4], ['grp', 'inst', 'inst1', 4, 0.85], ['run', 3], ['grp', 'gdepth', 'gdepth', 4, 0.7], ['run', 5]] },
    { ok: true, A: 0.24, chain: [['run', 5], ['grp', 'gdino', 'gdino', 16, 0.5], ['run', 4], ['grp', 'gdepth', 'gdepth', 4, 0.75], ['run', 9]] },
    { ok: false, A: -0.88, chain: [['run', 3], ['grp', 'gdino', 'gdino', 16, 0.6], ['run', 3], ['grp', 'inst', 'inst1', 4, 0.3], ['run', 2], ['grp', 'inst', 'inst1', 4, 0.4], ['run', 3], ['grp', 'gdepth', 'gdepth', 4, 0.35], ['run', 3]] },
    { ok: true, A: 0.12, chain: [['run', 4], ['grp', 'gdino', 'gdino', 16, 0.7], ['run', 3], ['grp', 'inst', 'inst1', 4, 0.8], ['run', 3], ['grp', 'inst', 'inst1', 4, 0.2, true], ['run', 4]] },
  ];
  // Reward sizes in the R bar (fractions of the bar): the answer, and per group a base for emitting it plus a
  // bonus that grows with its decode quality. gdepth and instance pay only with a correct answer.
  const REW = { answer: 0.4, gdino: [0.08, 0.08], gdepth: [0.06, 0.08], inst: [0.06, 0.08], pen: 0.08 };
  // The geometry rollouts for distillation: gdino and gdepth groups, then mostly text.
  const GEO_ROLLS = [
    [['run', 8], ['grp', 'gdino', 'gdino', 16], ['run', 6], ['grp', 'gdepth', 'gdepth', 4], ['run', 14]],
    [['run', 6], ['grp', 'gdino', 'gdino', 16], ['run', 22]],
    [['run', 9], ['grp', 'gdino', 'gdino', 16], ['run', 5], ['grp', 'gdepth', 'gdepth', 4], ['run', 12]],
    [['run', 7], ['grp', 'gdino', 'gdino', 16], ['run', 21]],
  ];

  const TEXT_MS = 45;
  const PAD_MS = 40;
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  const $ = (s, el = root) => el.querySelector(s);
  const input = $('.mth-input');
  const photo = $('.mth-img');
  const vlm = $('.mth-vlm');
  const stream = $('.mth-stream');
  const rollsEl = $('.mth-rolls');
  const eqt = (r) => rl.querySelector(`.eqt[data-r="${r}"]`);
  const top = { sft: $('.mth-top[data-scene="sft"]'), rl: $('.mth-top[data-scene="rl"]') };
  const sft = top.sft;
  const rl = top.rl;
  const lossbox = $('.lossbox', sft);
  const lbName = $('.lb-name', sft);
  const tally = $('.tally', sft);
  const qbox = $('.lb-q', rl);
  const stepEl = $('.mth-step');
  const stepN = $('.mth-step-n');
  const stepT = $('.mth-step-t');
  const playBtn = $('.tl-play');
  const bar = $('.tl-bar');
  const fill = $('.tl-fill');
  const ticksEl = $('.tl-ticks');
  const sceneBtns = [...root.querySelectorAll('.tl-scene')];
  const badge = $('.mth-badge');
  const tbox = $('.lb-t');
  const tSlot = { grp: $('.tq-grp', tbox), q: $('.tq-q', tbox), out: $('.tq-out', tbox) };
  const tVal = $('.tq-val', tbox);
  const tValHTML = tVal.innerHTML;
  function clearTbox() {
    Object.values(tSlot).forEach((sl) => { sl.classList.remove('on'); sl.querySelector('.tq-in').textContent = ''; });
    tVal.innerHTML = tValHTML;
    tVal.classList.remove('set');
  }
  const tch = (k) => sft.querySelector(`.tch[data-k="${k}"]`);
  const dec = (k) => sft.querySelector(`.dec[data-k="${k}"]`);
  const proj = (k) => sft.querySelector(`.proj[data-k="${k}"]`);

  let scene = 'sft';
  let chain = TRAIN;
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
  // land: called in the frame the copy arrives. The copy is then removed at once, so the real element takes its
  // place with no fade. Without land the copy fades out after it arrives.
  function fly(from, to, copy, size, fit = 'contain', pad = 0, land = null) {
    if (instant || reduce) { if (land) land(); return; }
    const r0 = root.getBoundingClientRect();
    const a = from.getBoundingClientRect();
    const b = to.getBoundingClientRect();
    if (!a.width || !b.width) { if (land) land(); return; }
    const { w, h } = size;
    const s0 = Math.min(1.2, a.width / w, a.height / h);
    const fitTo = (bw, bh) => (fit === 'cover' ? Math.max(bw / w, bh / h) : Math.min(bw / w, bh / h));
    const s1 = Math.min(fit === 'cover' ? 99 : 1.2, fitTo(b.width - pad, b.height - pad));
    // positions are measured from the root's padding box, inside its border
    const ox = r0.left + root.clientLeft;
    const oy = r0.top + root.clientTop;
    const left = a.left - ox + (a.width - w * s0) / 2;
    const tp = a.top - oy + (a.height - h * s0) / 2;
    copy.classList.add('mth-fly');
    copy.style.left = left + 'px';
    copy.style.top = tp + 'px';
    copy.style.width = w + 'px';
    copy.style.height = h + 'px';
    copy.style.transform = `scale(${s0})`;
    root.append(copy);
    // 'exact' lands on the target's own box, so the element that replaces the copy matches it to the pixel
    const sx = fit === 'exact' ? b.width / w : s1;
    const sy = fit === 'exact' ? b.height / h : s1;
    const dx = b.left - ox + (b.width - w * sx) / 2 - left;
    const dy = b.top - oy + (b.height - h * sy) / 2 - tp;
    requestAnimationFrame(() => requestAnimationFrame(() => {
      copy.style.transform = `translate(${dx}px, ${dy}px) scale(${sx}, ${sy})`;
    }));
    if (land) {
      let done = false;
      const finish = () => { if (done) return; done = true; land(); copy.remove(); };
      copy.addEventListener('transitionend', (e) => { if (e.propertyName === 'transform') finish(); });
      timers.push(setTimeout(finish, 900));
      return;
    }
    timers.push(setTimeout(() => { copy.style.opacity = '0'; }, 660));
    timers.push(setTimeout(() => copy.remove(), 900));
  }
  // A score ball that moves and grows by its real size, so its outline stays as thin as the ball it becomes
  function moveBall(from, to, q, land) {
    if (instant || reduce) { land(); return; }
    const r0 = root.getBoundingClientRect();
    const ox = r0.left + root.clientLeft;
    const oy = r0.top + root.clientTop;
    const a = from.getBoundingClientRect();
    const b = to.getBoundingClientRect();
    const c = document.createElement('span');
    c.className = 'qm mth-ball';
    c.style.setProperty('--q', q);
    // a ball inside a scaled-down group starts with its outline scaled the same way
    const k = a.width / (from.offsetWidth || a.width);
    const ring = getComputedStyle(from).boxShadow.replace(/(-?[\d.]+)px/g, (_, v) => v * k + 'px');
    Object.assign(c.style, { left: a.left - ox + 'px', top: a.top - oy + 'px', width: a.width + 'px', height: a.height + 'px', boxShadow: ring });
    root.append(c);
    const end = getComputedStyle(to).boxShadow;
    requestAnimationFrame(() => requestAnimationFrame(() => {
      Object.assign(c.style, { left: b.left - ox + 'px', top: b.top - oy + 'px', width: b.width + 'px', height: b.height + 'px', boxShadow: end });
    }));
    let done = false;
    const finish = () => { if (done) return; done = true; land(); c.remove(); };
    c.addEventListener('transitionend', (e) => { if (e.propertyName === 'width') finish(); });
    timers.push(setTimeout(finish, 900));
  }
  const PIC = { w: 120, h: 90 };
  // a copy of a token group, as in the demo at the top
  function groupCopy(g) {
    const c = g.cloneNode(true);
    // in RL the copy keeps the trace's text size, so it does not jump when it takes off or lands
    if (g.closest('.chain')) c.style.fontSize = getComputedStyle(g).fontSize;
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
  function pill(cls, text) {
    const p = document.createElement('span');
    p.className = 'lpill ' + cls;
    p.textContent = text;
    return p;
  }
  function busy(el) {
    if (instant) return;
    el.classList.add('busy');
    setTimeout(() => el.classList.remove('busy'), 420);
  }
  function flash(el) {
    if (instant) return;
    el.classList.add('flash');
    setTimeout(() => el.classList.remove('flash'), 450);
  }

  // ---------- state ----------
  function chip(cls) {
    const c = document.createElement('span');
    c.className = 'tok ' + cls;
    return c;
  }
  function setStep(key) {
    const [name, text] = STEPS[scene][key];
    const n = `Step ${Object.keys(STEPS[scene]).indexOf(key) + 1} · ${name}`;
    if (stepT.textContent === text) return;
    if (instant || reduce) { stepN.textContent = n; stepT.textContent = text; return; }
    stepEl.classList.add('swap');
    timers.push(setTimeout(() => { stepN.textContent = n; stepT.textContent = text; stepEl.classList.remove('swap'); }, 200));
  }
  function setSlot(box, which, src) {
    const s = box.querySelector('.lb-slot.' + which);
    if (!src) { s.classList.remove('on'); return; }
    s.querySelector('img').src = src;
    s.classList.add('on');
  }
  function addPill(where, cls, text) {
    const p = pill(cls + (instant ? '' : ' pop'), text);
    where.append(p);
  }
  function setInput(key) {
    const d = INPUT[key];
    const img = photo.querySelector('img');
    if (!img.src.endsWith(d.src)) { img.src = d.src; img.alt = d.alt; }
    $('.mth-q').textContent = d.q;
  }
  // Lay the whole chain out up front with hidden chips, so nothing shifts while it plays.
  // short: long groups show three pads, an ellipsis and two pads (Stage 2 only).
  function setChain(def, into = stream, short = false) {
    if (into === stream) chain = def;
    into.textContent = '';
    for (const item of def) {
      const el = document.createElement('span');
      el.dataset.kind = item[0] === 'run' ? 'run' : item[1];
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
        if (short && item[3] > 8) {
          for (let i = 0; i < 3; i++) el.append(chip(item[2] + ' off'));
          const e = chip('ell off');
          e.textContent = '\u2026';
          el.append(e);
          for (let i = 0; i < 2; i++) el.append(chip(item[2] + ' off'));
        } else {
          for (let i = 0; i < item[3]; i++) el.append(chip(item[2] + ' off'));
        }
        el.append(chip('sp off'));
      }
      into.append(el);
    }
  }
  const show = (c) => { c.classList.remove('off'); c.parentElement.classList.add('shown'); const r = c.closest('.roll'); if (r) r.classList.add('live'); if (!instant) c.classList.add('pop'); };
  // ---------- Stage 2 rollouts ----------
  const rows = () => [...rollsEl.querySelectorAll('.roll')];
  function buildRolls(defs) {
    rollsEl.textContent = '';
    // the policy on the left, its rollouts fanning out to the right
    const box = document.createElement('div');
    box.className = 'rvlm';
    box.textContent = 'Vision-language model';
    const list = document.createElement('div');
    list.className = 'rlist';
    rollsEl.append(box, list);
    const head = document.createElement('div');
    head.className = 'rhead';
    head.innerHTML = '<span class="rq"></span><span></span><span data-k="R">Reward</span><span data-k="A">Advantage</span>';
    // one frame around the reward and advantage columns
    const frame = document.createElement('div');
    frame.className = 'rabox';
    frame.setAttribute('aria-hidden', 'true');
    list.append(head, frame);
    defs.forEach((def, i) => {
      const row = document.createElement('div');
      row.className = 'roll';
      row.dataset.i = i;
      row.innerHTML = '<div class="chain"></div><span class="verdict"></span><div class="rbar"></div><div class="abar"><i></i></div>';
      setChain(def.chain || def, row.querySelector('.chain'), true);
      const kl = document.createElement('span');
      kl.className = 'klcol';
      kl.textContent = 'KL';
      row.children[1].after(kl);
      list.append(row);
    });
  }
  // The R bar of a rollout. Each paid item is one segment, in the order of the chain: the answer first,
  // then one per visual group, sized by its base plus its quality bonus. Groups that earn nothing although
  // their tokens are there show as outlines after the bar. A penalty is hatched off the end.
  function rewardItems(i) {
    const d = ROLLS[i];
    const items = [{ k: 'answer', v: d.ok ? REW.answer : 0, ghost: REW.answer, from: 'answer' }];
    let g = 0;
    d.chain.forEach((it) => {
      if (it[0] !== 'grp') return;
      const k = it[1];
      // a repeated object earns nothing and shows no outline: the penalty covers it
      if (it[5]) { g++; return; }
      const [base, bonus] = REW[k];
      let v;
      if (k === 'gdino') v = base + (d.ok ? bonus * it[4] : 0);
      else v = d.ok && !it[5] ? base + bonus * it[4] : 0;
      items.push({ k, v, ghost: v === 0 ? base + bonus * 0.5 : 0, from: g, rep: !!it[5] });
      g++;
    });
    if (d.chain.some((it) => it[5])) items.push({ k: 'pen', v: REW.pen, from: 'pen' });
    return items;
  }
  function addSeg(i, item) {
    const bar = rows()[i].querySelector('.rbar');
    const S = 0.92;   // the longest bar fills about this much of the column
    const paid = [...bar.querySelectorAll('.seg:not(.ghost):not(.seg-pen)')].reduce((a, e) => a + +e.dataset.v, 0);
    const seg = document.createElement('div');
    seg.dataset.v = item.v;
    if (item.k === 'pen') {
      seg.className = 'seg seg-pen';
      seg.style.left = (paid - item.v) / S * 100 + '%';
      seg.style.width = item.v / S * 100 + '%';
    } else if (!item.v) {
      const after = [...bar.querySelectorAll('.ghost')].reduce((a, e) => a + +e.dataset.w, 0);
      seg.className = 'seg ghost seg-' + item.k;
      seg.dataset.w = item.ghost;
      seg.dataset.v = 0;
      seg.style.left = (paid + after) / S * 100 + '%';
      seg.style.width = item.ghost / S * 100 + '%';
    } else {
      bar.querySelectorAll('.ghost').forEach((e) => { e.style.left = parseFloat(e.style.left) + item.v / S * 100 + '%'; });
      seg.className = 'seg seg-' + item.k;
      seg.style.left = paid / S * 100 + '%';
      seg.style.width = instant ? item.v / S * 100 + '%' : '0%';
      if (!instant) requestAnimationFrame(() => requestAnimationFrame(() => { seg.style.width = item.v / S * 100 + '%'; }));
    }
    bar.append(seg);
  }
  function judge(i) {
    const row = rows()[i];
    const d = ROLLS[i];
    const v = row.querySelector('.verdict');
    v.textContent = d.ok ? '\u2713' : '\u2717';
    v.className = 'verdict ' + (d.ok ? 'right' : 'wrong');
    row.classList.add('judged');
  }
  const focus = (i) => rows().forEach((r) => r.classList.toggle('focus', +r.dataset.i === i));
  const groupsOf = (i) => [...rows()[i].querySelectorAll('.chain > .grp')];
  const groupSpecs = (i) => ROLLS[i].chain.filter((it) => it[0] === 'grp');
  // a group's quality score: a ring that fills up, and the group's pads fading when it is low
  function score(i, g, full) {
    const el = groupsOf(i)[g];
    if (!el || el.querySelector('.qm')) return;
    const m = document.createElement('span');
    m.className = 'qm';
    el.append(m);
    const q = groupSpecs(i)[g][4];
    el.style.setProperty('--qt', q);
    el.classList.add('scored');
    if (instant || full) { el.style.setProperty('--q', q); return; }
    el.style.setProperty('--q', 0);
    requestAnimationFrame(() => requestAnimationFrame(() => el.style.setProperty('--q', q)));
  }
  function setAdv(i) {
    const a = ROLLS[i].A;
    const bar = rows()[i].querySelector('.abar i');
    bar.classList.toggle('neg', a < 0);
    bar.style.width = Math.abs(a) * 50 + '%';
    bar.style.left = (a < 0 ? 50 - Math.abs(a) * 50 : 50) + '%';
  }
  // a group's quality normalized across the rollouts (same kind of group), clipped to [-1, 1]
  function qNorm(i, g) {
    const spec = groupSpecs(i)[g];
    const all = ROLLS.flatMap((_, j) => groupSpecs(j)).filter((it) => it[1] === spec[1]).map((it) => it[4]);
    const mean = all.reduce((a, q) => a + q, 0) / all.length;
    const sd = Math.sqrt(all.reduce((a, q) => a + (q - mean) ** 2, 0) / all.length) || 1;
    return Math.max(-1, Math.min(1, (spec[4] - mean) / sd));
  }
  // the token-level step: a group's quality, compared with the same kind of group in the other rollouts
  function bump(i, g) {
    const grp = groupsOf(i)[g];
    if (!grp || grp.querySelector('.bump')) return;
    const spec = groupSpecs(i)[g];
    const all = ROLLS.flatMap((_, j) => groupSpecs(j)).filter((it) => it[1] === spec[1]).map((it) => it[4]);
    const mean = all.reduce((a, q) => a + q, 0) / all.length;
    const b = document.createElement('span');
    b.className = 'bump ' + (spec[4] >= mean ? 'up' : 'down');
    grp.firstElementChild.style.position = 'relative';
    grp.firstElementChild.append(b);
  }

  function reset() {
    timers.splice(0).forEach(clearTimeout);
    if (typeof closePop === 'function') closePop();
    stepEl.classList.remove('swap');
    root.querySelectorAll('.mth-fly').forEach((f) => f.remove());
    root.querySelectorAll('.busy, .lit, .act, .flash, .dim').forEach((e) => e.classList.remove('busy', 'lit', 'act', 'flash', 'dim'));
    root.classList.remove('optional');
    root.dataset.scene = scene;
    top.sft.hidden = scene !== 'sft';
    top.rl.hidden = scene !== 'rl';
    sceneBtns.forEach((b) => b.setAttribute('aria-selected', String(b.dataset.scene === scene)));
    lossbox.classList.remove('running');
    lossbox.removeAttribute('data-k');
    lbName.textContent = 'Loss';
    qbox.classList.remove('running');
    qbox.removeAttribute('data-k');
    $('.lb-k', qbox).textContent = '';
    [lossbox, qbox].forEach((b) => { setSlot(b, 'pred', null); setSlot(b, 'gt', null); });
    tally.textContent = '';
    root.classList.remove('opd-on');
    clearTbox();
    tbox.classList.remove('running');
    tbox.removeAttribute('data-k');
    buildRolls(ROLLS);
    stepN.textContent = '';
    stepT.textContent = '';
    setInput('train');
    setChain(TRAIN);
  }

  // ---------- scenes as timed ops ----------
  // Each op is { ms, step(p) } with p from 0 to 1. Ops with a tick start a captioned step.
  function revealChain(add, perText = TEXT_MS, hook) {
    chain.forEach((item, si) => {
      const el = () => stream.children[si];
      const n = item[0] === 'run' ? item[1] : item[3] + 2;
      for (let i = 0; i < n; i++) {
        const last = item[0] === 'grp' && i === n - 1;
        add(item[0] === 'run' ? perText : (i === 0 ? 70 : last ? 160 : PAD_MS), () => show(el().querySelectorAll('.tok')[i]));
      }
      if (hook) hook(item, si, el);
    });
  }

  function buildSft(add) {
    add(1900, () => {
      setStep('in');
      input.classList.add('lit');
      fly(photo, vlm, picture(INPUT.train.src), PIC);
      later(() => vlm.classList.add('lit'), 550);
    }, 'in');
    add(0, () => setStep('gen'), 'gen');
    add(900, () => {});

    const seen = {};
    revealChain(add, TEXT_MS, (item, si, el) => {
      if (item[0] === 'run') return;
      // This group goes through its head, the teacher makes the target, and the loss box runs.
      const k = item[1];
      const first = !seen[k];
      seen[k] = true;
      // where the decoded output comes from
      const head = k === 'gdino' ? proj(k) : k === 'gdepth' ? tch(k) : dec(k);
      add(first ? 800 : 400, () => {
        if (first) setStep(k);
        sft.querySelectorAll('.hrow').forEach((r) => r.classList.toggle('act', r.dataset.k === k));
        el().classList.add('sent');
        lossbox.dataset.k = k;
        lbName.textContent = LOSS[k];
        setSlot(lossbox, 'pred', null);
        setSlot(lossbox, 'gt', null);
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
        fly(head, lossbox.querySelector('.pred .lb-img'), picture(OUT[k].pred), PIC, 'cover');
        later(() => setSlot(lossbox, 'pred', OUT[k].pred), 600);
      });
      add(750, () => {
        // the target comes from the input image through the frozen teacher
        fly(photo, tch(k), picture(INPUT.train.src), PIC);
        later(() => busy(tch(k)), 550);
      });
      add(800, () => {
        fly(tch(k), lossbox.querySelector('.gt .lb-img'), picture(OUT[k].gt), PIC, 'cover');
        later(() => setSlot(lossbox, 'gt', OUT[k].gt), 600);
      });
      add(1700, () => {
        if (!instant) lossbox.classList.add('running');
        later(() => { lossbox.classList.remove('running'); addPill(tally, k, LOSS[k]); }, 1300);
      });
    });

    add(2600, () => {
      setStep('ce');
      lossbox.removeAttribute('data-k');
      sft.querySelectorAll('.hrow').forEach((r) => r.classList.remove('act'));
      root.querySelectorAll('.run').forEach((r, i) => later(() => r.classList.add('ce-on'), i * 80));
      later(() => addPill(tally, 'ce', 'CE loss'), 600);
    }, 'ce');
    add(3600, () => {
      setStep('opt');
      root.classList.add('optional');
    }, 'opt');
  }

  function buildRl(add) {
    add(0, () => { setStep('roll'); busy(rollsEl.querySelector('.rvlm')); }, 'roll');
    add(400, () => {});
    // the rollouts come out side by side, one chip per row at a time
    const longest = Math.max(...rows().map((r) => r.querySelectorAll('.tok').length));
    const toks = () => rows().map((r) => [...r.querySelectorAll('.tok')]);
    for (let t = 0; t < longest; t += 2) {
      add(34, () => toks().forEach((list) => { if (list[t]) show(list[t]); if (list[t + 1]) show(list[t + 1]); }));
    }
    add(800, () => {});

    // decode and score every visual group: rollout 1 through the quality box with its real decodes, then the rest
    const NAME = { gdino: 'gdino', gdepth: 'gdepth', inst: 'instance' };
    groupSpecs(0).forEach((spec, g) => {
      const k = spec[1];
      const el = () => groupsOf(0)[g];
      add(g ? 450 : 900, () => {
        if (!g) { setStep('dec'); focus(0); }
        el().classList.add('sent');
        qbox.dataset.k = k;
        $('.lb-k', qbox).textContent = '\u00b7 ' + NAME[k];
        setSlot(qbox, 'pred', null);
        setSlot(qbox, 'gt', null);
        fly(el(), qbox.querySelector('.pred .lb-img'), picture(OUT[k].pred), PIC, 'cover');
        later(() => { setSlot(qbox, 'pred', OUT[k].pred); setSlot(qbox, 'gt', OUT[k].gt); }, 600);
      }, g ? undefined : 'dec');
      add(1100, () => {
        if (!instant) qbox.classList.add('running');
        later(() => qbox.classList.remove('running'), 900);
      });
      add(900, () => {
        // the score leaves the box as a filled ball and lands where the group's ball sits
        const q = groupSpecs(0)[g][4];
        const spot = document.createElement('span');
        spot.className = 'qm';
        spot.style.visibility = 'hidden';
        el().append(spot);
        const ball = document.createElement('span');
        ball.className = 'qm';
        ball.style.setProperty('--q', q);
        const landed = () => { spot.remove(); el().classList.remove('sent'); score(0, g, true); };
        fly(qbox, spot, ball, { w: 11, h: 11 }, 'exact', 0, landed);
        spot.remove();
      });
    });
    add(500, () => focus(-1));
    ROLLS.forEach((d, i) => { if (i) add(450, () => groupSpecs(i).forEach((_, g) => later(() => score(i, g), g * 110))); });
    add(1500, () => {});

    // the sequence-level reward: the answer, then one segment per visual group, sized by its quality
    const src = (i, item) => {
      const chain = rows()[i].querySelector('.chain');
      if (item.from === 'answer') return chain.lastElementChild;
      if (item.from === 'pen') return null;
      return groupsOf(i)[item.from];
    };
    const give = (i, item, withFly) => () => {
      const from = withFly && src(i, item);
      flash(eqt(item.k));
      if (from) fly(from, rows()[i].querySelector('.rbar'), from.cloneNode(true), { w: from.offsetWidth, h: from.offsetHeight }, 'contain', 2);
      later(() => addSeg(i, item), from ? 550 : 0);
    };
    add(900, () => { setStep('rew'); focus(0); judge(0); }, 'rew');
    rewardItems(0).forEach((item) => add(900, give(0, item, true)));
    add(700, () => flash(eqt('sum')));
    add(400, () => { focus(1); judge(1); });
    rewardItems(1).forEach((item) => add(260, give(1, item, false)));
    add(1100, () => {});
    add(500, () => { setStep('wrong'); focus(2); judge(2); }, 'wrong');
    rewardItems(2).forEach((item) => add(320, give(2, item, false)));
    add(2000, () => {});
    add(500, () => { setStep('pen'); focus(3); judge(3); }, 'pen');
    rewardItems(3).filter((it) => it.k !== 'pen').forEach((item) => add(260, give(3, item, false)));
    add(800, () => groupsOf(3).forEach((el, g) => { if (groupSpecs(3)[g][5]) el.classList.add('sent'); }));
    add(2200, give(3, { k: 'pen', v: REW.pen, from: 'pen' }, false));

    // advantage: compared across the rollouts
    add(600, () => { setStep('adv'); focus(-1); rows()[3].querySelectorAll('.sent').forEach((g) => g.classList.remove('sent')); }, 'adv');
    ROLLS.forEach((d, i) => add(350, () => setAdv(i)));
    add(2600, () => {});

    // token-level: rollout 1's groups go through the box one by one. The group lands in its slot, its score circle
    // fills the waiting slot, the box runs and gives an arrow, and the arrow goes to the group's start token.
    // The other rollouts follow quickly.
    add(600, () => { setStep('tok'); flash(tbox); focus(0); }, 'tok');
    groupSpecs(0).forEach((spec, g) => {
      const el = () => groupsOf(0)[g];
      add(1000, () => {
        // the group, with its ball on top, moves into the first slot and lands at its final size
        clearTbox();
        tbox.dataset.k = spec[1];
        el().classList.add('sent');
        const slot = tSlot.grp.querySelector('.tq-in');
        // the slot shows the trace group itself, scaled down as a whole, so the flying copy lands on the same image
        const c = el().cloneNode(true);
        c.classList.remove('sent', 'focus');
        c.querySelectorAll('.tok').forEach((t) => { t.classList.remove('pop'); t.style.animation = 'none'; });
        c.style.fontSize = getComputedStyle(el()).fontSize;
        c.style.visibility = 'hidden';
        slot.append(c);
        const room = slot.clientWidth - 10;
        c.style.transform = `scale(${Math.min(1, room / c.offsetWidth)})`;
        tSlot.grp.classList.add('on');
        const [copy, size] = groupCopy(el());
        copy.classList.remove('sent');
        fly(el(), c, copy, size, 'exact', 0, () => { c.style.visibility = ''; });
      });
      add(1000, () => {
        // the ball leaves the group and grows into the round slot
        const small = tSlot.grp.querySelector('.qm');
        const slot = tSlot.q.querySelector('.tq-in');
        const big = document.createElement('span');
        big.className = 'qm big';
        big.style.setProperty('--q', spec[4]);
        big.style.visibility = 'hidden';
        slot.append(big);
        if (small) small.style.visibility = 'hidden';
        tSlot.q.classList.add('on');
        const landed = () => {
          big.style.visibility = '';
          const v = qNorm(0, g);
          tVal.textContent = (v >= 0 ? '+' : '\u2212') + Math.abs(v).toFixed(1);
          tVal.classList.add('set');
        };
        if (small) moveBall(small, big, spec[4], landed);
        else landed();
      });
      add(1300, () => {
        if (!instant) tbox.classList.add('running');
        later(() => {
          tbox.classList.remove('running');
          const b = document.createElement('span');
          b.className = 'bump ' + (qNorm(0, g) >= 0 ? 'up' : 'down');
          const slot = tSlot.out.querySelector('.tq-in');
          slot.textContent = '';
          slot.append(b);
          tSlot.out.classList.add('on');
        }, 900);
      });
      add(1100, () => {
        // the arrow leaves the box and shrinks onto the group's start token
        const b = tSlot.out.querySelector('.bump');
        bump(0, g);
        const mark = groupsOf(0)[g].querySelector('.bump');
        if (b && mark && !instant && !reduce) {
          mark.style.visibility = 'hidden';
          const c = document.createElement('span');
          c.className = 'fly-arrow ' + (b.classList.contains('up') ? 'up' : 'down');
          const r = b.getBoundingClientRect();
          mark.style.animation = 'none';
          fly(b, mark, c, { w: r.width, h: r.height }, 'exact', 0, () => { mark.style.visibility = ''; el().classList.remove('sent'); });
        } else el().classList.remove('sent');
      });
    });
    add(600, () => focus(-1));
    ROLLS.forEach((d, i) => { if (i) add(450, () => groupSpecs(i).forEach((_, g) => later(() => bump(i, g), g * 120))); });
    add(2400, () => {});

    // on-policy distillation on a math question
    add(1400, () => {
      setStep('opd');
      root.classList.add('opd-on');
      rl.querySelector('.rewards').classList.add('dim');
      rl.querySelector('.lossrow').classList.add('dim');
      setInput('geo');
      buildRolls(GEO_ROLLS);
      busy(rollsEl.querySelector('.rvlm'));
      rows().forEach((r) => r.querySelectorAll('.tok').forEach((t, i) => later(() => show(t), i * 6)));
    }, 'opd');
    add(1000, () => busy(rl.querySelector('.tchr')));
    add(3800, () => {
      const t = rl.querySelector('.tchr');
      rows().forEach((r, i) => later(() => {
        fly(t, r.querySelector('.chain'), pill('ce', 'KL'), { w: 34, h: 22 });
        later(() => r.classList.add('kl'), 600);
      }, i * 280));
    });
    add(1200, () => {});
  }

  function build() {
    const ops = [];
    const add = (ms, fn, tick) => ops.push({ ms, tick, step: once(fn) });
    if (scene === 'sft') buildSft(add); else buildRl(add);
    return ops;
  }


  // ---------- details on click ----------
  // What each part is and how it is trained, in the paper's words. Shown in a small card. Playback pauses while it is open.
  const SUB = (x) => `R<sub>${x}</sub>`;
  const INFO = {
    gdino: {
      title: 'gdino tokens',
      what: 'Patch-level semantic features across the image.',
      sft: 'A projection head reconstructs DINOv2 features. Their loss compares the two.',
      rl: `${SUB('gdino')} pays for emitting them for each image. A bonus grows with how well they reconstruct DINOv2 features, and it needs a correct answer.`,
    },
    gdepth: {
      title: 'gdepth tokens',
      what: 'Pixel-level relative depth of the scene.',
      sft: 'A projection head decodes them with Depth Anything V2 into a depth map. Their loss compares it with the Depth Anything V2 depth.',
      rl: `${SUB('gdepth')} pays for emitting them, with a bonus for how well the decoded depth matches Depth Anything V2.`,
    },
    inst: {
      title: 'instance tokens',
      what: 'The position, shape and semantic features of one object in the reasoning.',
      sft: 'A projection head turns them into a mask prompt for the SAM 3 decoder. Their loss compares the mask with the SAM 3 mask of the same object.',
      rl: `${SUB('instance')} pays for instance tokens that locate the objects in the question, with a bonus for mask quality. Tokens on a missing or repeated object are penalized.`,
    },
    text: {
      title: 'Text tokens',
      what: 'Free-form reasoning in text. Text tokens can attend to all earlier visual tokens.',
      sft: 'Trained with the next-token cross-entropy loss.',
      rl: 'Trained by the rewards like every token. On math and chart questions, on-policy distillation also pulls them toward a text-only teacher.',
    },
    start: {
      title: 'Start token',
      what: 'The special token that opens a visual token group. This is where CoMT decides to emit visual tokens.',
      rl: 'The token-level advantage of its group is added to this token.',
    },
    teach: { title: 'Frozen teachers', what: 'Pretrained vision experts that give the perceptual targets: DINOv2 features, Depth Anything V2 depth and SAM 3 masks. They are not trained.' },
    heads: { title: 'Trained heads', what: 'One lightweight head per visual token family. It maps the token hidden states to the teacher’s feature or prompt space. The heads are only needed for training.' },
    loss: { title: 'Alignment loss', what: 'Each family has its own loss between the decoded output and the teacher’s target. The warm-up adds them to the cross-entropy loss on text tokens.' },
    vlm: { title: 'Vision-language model', what: 'CoMT itself. It writes text and visual tokens in one chain and decides when to emit visual tokens.' },
    answer: { title: SUB('answer'), what: 'Pays for a correct final answer.' },
    sum: { title: 'Sequence-level reward', what: 'One reward per rollout. It scores the answer and the quality of the visual tokens.' },
    pen: { title: SUB('penalty'), what: 'Penalizes instance tokens that refer to a missing object or repeat an object mentioned before.' },
    quality: { title: 'Quality score', what: 'The Stage 1 heads decode a visual token group during the rollout. Its quality q is scored against the teacher. The scores feed the visual rewards. They are also normalized across the rollouts of the same prompt for the token-level advantage.' },
    opd: { title: 'On-policy distillation', what: 'The teacher is trained with RL from the same base model on the same data, without visual tokens. A KL loss pulls CoMT’s text-token distribution toward it on CoMT’s own rollouts.' },
    tadv: { title: 'Token-level advantage', what: 'Each group’s quality score is normalized across the rollouts of the same prompt. A well-decoded group raises the chance of opening a group at that point, and a poor one lowers it. The rest of the rollout keeps the shared advantage.' },
    R: { title: 'Reward', what: 'The sequence-level reward of this rollout. Each segment is one term: the answer, then one per visual token group.' },
    A: { title: 'Advantage', what: 'The advantage: this rollout’s reward compared with the other rollouts of the same question. Every token in the rollout shares it.' },
  };
  const pop = document.createElement('div');
  pop.className = 'mth-pop';
  pop.setAttribute('role', 'dialog');
  pop.hidden = true;
  root.append(pop);
  let popWasPaused = false;
  function closePop() {
    if (pop.hidden) return;
    pop.hidden = true;
    root.querySelectorAll('.picked').forEach((e) => e.classList.remove('picked'));
    if (!popWasPaused) setPaused(false);
  }
  function openPop(key, target) {
    const d = INFO[key];
    if (!d) return;
    if (pop.hidden) popWasPaused = paused;
    setPaused(true);
    root.querySelectorAll('.picked').forEach((e) => e.classList.remove('picked'));
    target.classList.add('picked');
    const stage = scene === 'sft' ? d.sft : d.rl;
    pop.innerHTML = `<p class="pop-t">${d.title}</p><p>${d.what}</p>` +
      (stage ? `<p>${stage}</p>` : '') +
      (key === 'R' ? whyReward(target) : '') +
      // the warm-up is already shown by then, so only the warm-up looks ahead to RL
      (scene === 'sft' && d.rl ? `<p class="pop-other">RL: ${d.rl}</p>` : '');
    pop.hidden = false;
    const r0 = root.getBoundingClientRect();
    const r = target.getBoundingClientRect();
    const w = pop.offsetWidth;
    const h = pop.offsetHeight;
    let x = r.left - r0.left + r.width / 2 - w / 2;
    x = Math.max(8, Math.min(x, root.clientWidth - w - 8));
    let y = r.bottom - r0.top + 8;
    if (y + h > root.clientHeight - 8) y = r.top - r0.top - h - 8;
    pop.style.left = x + 'px';
    pop.style.top = y + 'px';
  }
  // For a rollout's reward bar: why some of its segments are white or hatched.
  function whyReward(bar) {
    const row = bar.closest('.roll');
    if (!row || !ROLLS[+row.dataset.i]) return '';
    const items = rewardItems(+row.dataset.i);
    const out = [];
    if (!ROLLS[+row.dataset.i].ok) {
      out.push('This rollout answers wrong. The answer earns nothing, and so do its gdepth and instance groups, because those rewards need a correct answer. Their segments stay white as outlines. Its gdino tokens keep only the small reward for being emitted.');
    } else if (ROLLS[+row.dataset.i].chain.some((it) => it[5])) {
      out.push('Its second instance group repeats an object it has already located. That group earns nothing. The hatched part is the penalty for the repeat. It is taken off the end of the bar.');
    }
    return out.map((t) => `<p class="pop-why">${t}</p>`).join('');
  }
  // which detail a click asks for
  function infoKey(el) {
    if (el.closest('.mth-pop')) return null;
    const t = el.closest('.tok.sp');
    const g = el.closest('.grp');
    if (t && g && t === g.firstElementChild && scene === 'rl') return ['start', g];
    if (g) return [g.dataset.kind, g];
    const run = el.closest('.run');
    if (run) return ['text', run];
    const eq = el.closest('.eqt');
    if (eq) return [eq.dataset.r, eq];
    const map = [['.lb-t', 'tadv'], ['.teachers', 'teach'], ['.heads', 'heads'], ['.lb-sft', 'loss'], ['.lb-q', 'quality'], ['.opd', 'opd'], ['.rvlm', 'vlm'], ['.mth-vlm', 'vlm']];
    for (const [sel, key] of map) { const e = el.closest(sel); if (e) return [key, e]; }
    const head = el.closest('.rhead span[data-k]');
    if (head) return [head.dataset.k, head];
    if (el.closest('.rbar')) return ['R', el.closest('.rbar')];
    if (el.closest('.abar')) return ['A', el.closest('.abar')];
    return null;
  }
  root.querySelector('.mth-stage').addEventListener('click', (e) => {
    const k = infoKey(e.target);
    if (!k) { closePop(); return; }
    e.stopPropagation();
    if (!pop.hidden && k[1].classList.contains('picked')) { closePop(); return; }
    openPop(k[0], k[1]);
  });
  document.addEventListener('click', (e) => { if (!root.contains(e.target) || e.target.closest('.timeline')) closePop(); });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closePop(); });

  // ---------- timeline ----------
  const setProgress = () => { fill.style.width = Math.min(100, 100 * elapsed / total) + '%'; markSeg(); };
  // The bar is split into one segment per captioned step. A segment jumps to its step.
  function drawTicks(ops) {
    ticksEl.textContent = '';
    const starts = [];
    let t = 0;
    for (const op of ops) {
      if (op.tick) starts.push([t, op.tick]);
      t += op.ms;
    }
    starts.forEach(([at, key], n) => {
      const end = n + 1 < starts.length ? starts[n + 1][0] : total;
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'tl-seg';
      b.dataset.at = at;
      b.dataset.end = end;
      b.dataset.key = key;
      b.style.left = (100 * at / total) + '%';
      b.style.width = (100 * (end - at) / total) + '%';
      const name = STEPS[scene][key][0];
      b.title = `${n + 1} · ${name}`;
      b.setAttribute('aria-label', `Jump to step ${n + 1}: ${name}`);
      // name the steps that have their own block
      const tag = { tok: ['Token-level advantage', 'Adv.'], opd: ['OPD', 'OPD'] }[key];
      b.innerHTML = `<span>${n + 1}${tag ? `<b class="long">${tag[0]}</b><b class="short">${tag[1]}</b>` : ''}</span>`;
      b.addEventListener('click', (e) => { e.stopPropagation(); play(at + 1); });
      ticksEl.append(b);
    });
  }
  // fill each segment as far as it has played, and mark the one that is playing
  function markSeg() {
    ticksEl.querySelectorAll('.tl-seg').forEach((b) => {
      const at = +b.dataset.at;
      const end = +b.dataset.end;
      b.classList.toggle('cur', elapsed >= at && elapsed < end);
      b.style.setProperty('--f', Math.max(0, Math.min(1, (elapsed - at) / (end - at || 1))));
    });
  }
  bar.addEventListener('click', (e) => {
    const r = bar.getBoundingClientRect();
    play(Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)) * total);
  });
  sceneBtns.forEach((b) => b.addEventListener('click', () => {
    const changed = b.dataset.scene !== scene;
    scene = b.dataset.scene;
    if (reduce) showStill(); else play(0, changed);
  }));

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

  // Play the current scene from time `at` (ms). Then play the other scene, and so on.
  // Between scenes the stage fades out, takes the new scene's height, and fades back in.
  const stageEl = $('.mth-stage');
  const pauseMs = (ms, myGen) => new Promise((res) => setTimeout(() => res(myGen === gen), ms));
  async function changeScene(myGen) {
    const h0 = stageEl.offsetHeight;
    stageEl.style.height = h0 + 'px';
    stageEl.classList.add('swapping', 'sizing');
    if (!(await pauseMs(320, myGen))) return false;
    reset();
    stageEl.style.height = '';
    const h1 = stageEl.offsetHeight;
    stageEl.style.height = h0 + 'px';
    void stageEl.offsetHeight;
    stageEl.style.height = h1 + 'px';
    stageEl.classList.remove('swapping');
    const ok = await pauseMs(460, myGen);
    stageEl.style.height = '';
    stageEl.classList.remove('sizing');
    return ok;
  }
  function stopSwap() {
    stageEl.classList.remove('swapping', 'sizing');
    stageEl.style.height = '';
  }

  async function play(at, fade = false) {
    started = true;
    const myGen = ++gen;
    let start = at || 0;
    for (;;) {
      if (fade && !reduce) {
        if (!(await changeScene(myGen))) return;
      } else stopSwap();
      fade = true;
      reset();
      const ops = build();
      total = ops.reduce((s, o) => s + o.ms, 0);
      drawTicks(ops);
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
      scene = scene === 'sft' ? 'rl' : 'sft';
    }
  }

  // Reduced motion: show the finished scene. Stage 1 without the inference fade, Stage 2 before distillation.
  function showStill() {
    started = true;
    reset();
    const ops = build();
    total = ops.reduce((s, o) => s + o.ms, 0);
    drawTicks(ops);
    instant = true;
    let t = 0;
    for (const o of ops) {
      if (o.tick === (scene === 'sft' ? 'opt' : 'opd')) break;
      o.step(1);
      t += o.ms;
    }
    instant = false;
    elapsed = t;
    setProgress();
    playBtn.hidden = true;
  }
  if (reduce) {
    // ticks still step through the captions, without motion
    ticksEl.addEventListener('click', (e) => {
      const b = e.target.closest('.tl-seg');
      if (!b) return;
      e.stopPropagation();
      const i = [...ticksEl.children].indexOf(b);
      reset();
      const ops = build();
      instant = true;
      let seen = -1;
      for (const o of ops) { if (o.tick) seen++; if (seen > i) break; o.step(1); }
      instant = false;
    }, true);
  }


  // Start once the section is in view. Pause while it is off screen.
  if ('IntersectionObserver' in window) {
    new IntersectionObserver((e) => {
      visible = e[0].isIntersecting;
      if (visible && !started) {
        if (reduce) showStill(); else { play(0); if (badge) badge.classList.add('nudge'); }
      }
    }, { threshold: 0.35 }).observe(root);
  } else {
    visible = true;
    if (reduce) showStill(); else play(0);
  }
})();

// Ablations (static/js/ablation.js).
// Table: tables/ablations/visual_tokens.tex in the paper repo.
// Curves: figures/ablations/rl_effectiveness.pdf, values read from the figure's vector paths
// (they match every number quoted in Sec. 5.2 of the paper).
(function () {
  const root = document.querySelector('.abl');
  if (!root) return;
  const SVGNS = 'http://www.w3.org/2000/svg';
  const fmt = (x) => x.toFixed(1);
  const fmtD = (d) => (d > 0 ? '+' : d < 0 ? '−' : '±') + Math.abs(d).toFixed(1);

  // ---------- visual tokens table ----------
  const COLS = [
    ['CV 2D', 'CV-Bench 2D', 'P'], ['CV 3D', 'CV-Bench 3D', 'P'], ['HR 4K', 'HR-Bench 4K', 'P'],
    ['HR 8K', 'HR-Bench 8K', 'P'], ['MME-RW', 'MME-RealWorld-Lite', 'P'],
    ['CX-R', 'CharXiv reasoning', 'R'], ['CX-D', 'CharXiv descriptive', 'R'],
    ['Avg (P)', 'Perception-centric average', 'A'], ['Avg (R)', 'Reasoning-centric average', 'A'],
  ];
  const GROUP = { P: 'Perception-centric', R: 'Reasoning-centric', A: 'Average' };
  const COMT = [82.8, 92.9, 82.5, 78.9, 56.9, 49.9, 85.0, 78.8, 67.5];
  const NOTOK = [82.5, 90.5, 78.8, 75.8, 56.3, 51.6, 83.2, 76.8, 67.4];
  const DIFF = COMT.map((v, j) => Math.round((v - NOTOK[j]) * 10) / 10);
  const shade = (d) => {
    if (!d) return '';
    const a = Math.min(Math.abs(d) / 4, 1);
    return d > 0 ? `rgba(232, 177, 12, ${(0.12 + 0.55 * a).toFixed(3)})` : `rgba(91, 108, 123, ${(0.10 + 0.40 * a).toFixed(3)})`;
  };

  const tbl = root.querySelector('.abl-table');
  const narrow = window.matchMedia('(max-width: 700px)');
  function el(tag, cls, text) {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text !== undefined) e.textContent = text;
    return e;
  }
  function buildWide() {
    tbl.textContent = '';
    const thead = el('thead');
    const g = el('tr', 'abl-groups');
    g.append(el('th'));
    ['P', 'R', 'A'].forEach((k) => {
      const n = COLS.filter((c) => c[2] === k).length;
      const th = el('th', 'grp grp-' + k);
      th.colSpan = n;
      th.append(el('span', '', GROUP[k]));
      g.append(th);
    });
    const h = el('tr', 'abl-heads');
    h.append(el('th'));
    COLS.forEach(([s, full, k]) => {
      const th = el('th', 'col grp-' + k, s);
      th.title = full;
      th.scope = 'col';
      h.append(th);
    });
    thead.append(g, h);
    const tb = el('tbody');
    [['CoMT', COMT, 'ours'], ['w/o visual tokens', NOTOK, '']].forEach(([name, v, cls]) => {
      const tr = el('tr', cls);
      const th = el('th', 'abl-name');
      th.scope = 'row';
      th.append(el('span', '', name));
      tr.append(th);
      v.forEach((x, j) => {
        const td = el('td', 'cell' + (x >= Math.max(COMT[j], NOTOK[j]) ? ' best' : ''), fmt(x));
        tr.append(td);
      });
      tb.append(tr);
    });
    const tr = el('tr', 'abl-diff');
    const th = el('th', 'abl-name');
    th.scope = 'row';
    th.append(el('span', '', 'Visual tokens add'));
    tr.append(th);
    DIFF.forEach((d) => {
      const td = el('td', 'cell', fmtD(d));
      td.style.background = shade(d);
      tr.append(td);
    });
    tb.append(tr);
    tbl.append(thead, tb);
  }
  function buildNarrow() {
    tbl.textContent = '';
    const thead = el('thead');
    const h = el('tr', 'abl-heads');
    h.append(el('th'));
    ['CoMT', 'w/o vis. tokens', 'Tokens add'].forEach((t, i) => {
      const th = el('th', 'col' + (i === 0 ? ' ours' : ''), t);
      th.scope = 'col';
      h.append(th);
    });
    thead.append(h);
    const tb = el('tbody');
    let last = '';
    COLS.forEach(([s, full, k], j) => {
      if (k !== last) {
        const gr = el('tr', 'abl-grprow');
        const td = el('td', '', GROUP[k]);
        td.colSpan = 4;
        gr.append(td);
        tb.append(gr);
        last = k;
      }
      const tr = el('tr', k === 'A' ? 'is-avg' : '');
      const th = el('th', 'abl-name', full);
      th.scope = 'row';
      tr.append(th);
      [COMT[j], NOTOK[j]].forEach((x) => tr.append(el('td', 'cell' + (x >= Math.max(COMT[j], NOTOK[j]) ? ' best' : ''), fmt(x))));
      const td = el('td', 'cell', fmtD(DIFF[j]));
      td.style.background = shade(DIFF[j]);
      tr.append(td);
      tb.append(tr);
    });
    tbl.append(thead, tb);
  }
  const buildTable = () => {
    if (narrow.matches) buildNarrow(); else buildWide();
    // tag every cell with its row and column, for the hover highlight
    [...tbl.tBodies[0].rows].filter((r) => r.querySelector('.cell')).forEach((r, ri) => {
      r.dataset.r = ri;
      r.querySelectorAll('.cell').forEach((c, ci) => { c.dataset.r = ri; c.dataset.c = ci; c.tabIndex = 0; });
    });
    const heads = tbl.querySelectorAll('.abl-heads th');
    heads.forEach((h, i) => { if (i) h.dataset.c = i - 1; });
  };
  buildTable();

  // Hover (or tap) a cell: dim the rest, keep its row and column, and enlarge the cell. No detail card.
  function hl(cell) {
    tbl.classList.toggle('hovering', !!cell);
    tbl.querySelectorAll('.hl-row, .hl-col, .hl-cell').forEach((e) => e.classList.remove('hl-row', 'hl-col', 'hl-cell'));
    if (!cell) return;
    const { r, c } = cell.dataset;
    tbl.querySelectorAll(`tr[data-r="${r}"]`).forEach((e) => e.classList.add('hl-row'));
    tbl.querySelectorAll(`[data-c="${c}"]`).forEach((e) => e.classList.add('hl-col'));
    cell.classList.add('hl-cell');
  }
  tbl.addEventListener('pointerover', (e) => { const c = e.target.closest('.cell'); if (c) hl(c); });
  tbl.addEventListener('pointerleave', (e) => { if (e.pointerType === 'mouse') hl(null); });
  tbl.addEventListener('focusin', (e) => { const c = e.target.closest('.cell'); if (c) hl(c); });
  tbl.addEventListener('focusout', () => hl(null));
  document.addEventListener('pointerdown', (e) => { if (e.pointerType !== 'mouse' && !tbl.contains(e.target)) hl(null); });
  narrow.addEventListener('change', buildTable);

  // ---------- RL curves ----------
  const STEPS = [0, 50, 100, 150];
  const SERIES = [
    { id: 'comt', name: 'CoMT', about: 'Full training. Sequence-level reward (answer + visual), the token-level advantage for visual tokens, and on-policy distillation (OPD) for the text.', color: '#e8b10c', w: 3, mark: 'circle', ours: true,
      R: [56.0, 60.1, 62.8, 67.1], P: [62.4, 66.2, 66.5, 71.5] },
    { id: 'noadv', name: 'w/o tok. adv.', about: 'Drops the token-level advantage. Every visual token in a rollout gets the same sequence-level credit. Keeps the visual reward and OPD.', color: '#5b6c7b', w: 2, mark: 'diamond',
      R: [56.0, 61.2, 61.5, 62.1], P: [62.4, 65.7, 67.6, 66.6] },
    { id: 'noopd', name: 'w/o OPD', about: 'Drops on-policy distillation from the text-only teacher. The text is trained by the reward alone. Keeps the visual reward and the token-level advantage.', color: '#b4776a', w: 2, mark: 'triangle',
      R: [56.0, 56.8, 57.7, 59.7], P: [62.4, 64.1, 65.9, 67.6] },
    { id: 'none', name: 'w/o OPD & tok. adv.', about: 'Drops both token-level signals. Only the sequence-level reward (answer + visual) remains.', color: '#9aa6b1', w: 2, mark: 'square',
      R: [56.0, 56.5, 59.9, 59.9], P: [62.4, 63.5, 65.3, 65.7] },
    { id: 'ans', name: 'Answer reward only', about: 'Keeps only the answer reward. No visual reward, no token-level advantage and no OPD.', color: '#b9c1c8', w: 2, mark: 'circle', dash: '5 4',
      R: [56.0, 60.1, 63.3, 64.2], P: [62.4, 62.5, 66.3, 68.8] },
  ];
  const PANELS = [
    { key: 'R', title: 'Reasoning-centric', lo: 55, hi: 68, ticks: [56, 60, 64, 68] },
    { key: 'P', title: 'Perception-centric', lo: 61.5, hi: 72.5, ticks: [62, 64, 66, 68, 70, 72] },
  ];
  const hidden = new Set();
  let popTimer = 0;
  const legend = root.querySelector('.abl-legend');
  const charts = root.querySelector('.abl-charts');
  // popover explaining a variant, shown while its legend button is hovered or focused
  const pop = el('div', 'abl-pop');
  pop.setAttribute('role', 'tooltip');
  pop.id = 'abl-pop';
  pop.hidden = true;
  legend.after(pop);
  function explain(b, se) {
    if (!se) { pop.hidden = true; return; }
    pop.innerHTML = '';
    const t = el('strong', '', se.name);
    t.style.color = getComputedStyle(b).color;   // same colour as the legend label
    pop.append(t, el('span', '', se.about));
    pop.hidden = false;
    const r0 = legend.parentElement.getBoundingClientRect();
    const r = b.getBoundingClientRect();
    const w = pop.offsetWidth;
    const left = Math.min(Math.max(0, r.left - r0.left + r.width / 2 - w / 2), r0.width - w);
    pop.style.left = left + 'px';
    pop.style.top = r.bottom - r0.top + 8 + 'px';
  }

  SERIES.forEach((s) => {
    const b = el('button', 'abl-key' + (s.ours ? ' ours' : ''));
    b.type = 'button';
    b.dataset.s = s.id;
    b.setAttribute('aria-pressed', 'true');
    b.innerHTML = `<svg viewBox="0 0 26 12" aria-hidden="true"><line x1="1" y1="6" x2="25" y2="6" stroke="${s.color}" stroke-width="${s.w}" ${s.dash ? `stroke-dasharray="${s.dash}"` : ''} stroke-linecap="round"/></svg>`;
    b.append(el('span', '', s.name));
    b.addEventListener('click', () => {
      if (hidden.has(s.id)) hidden.delete(s.id); else if (hidden.size < SERIES.length - 1) hidden.add(s.id);
      b.setAttribute('aria-pressed', String(!hidden.has(s.id)));
      root.querySelectorAll(`[data-series="${s.id}"]`).forEach((g) => g.classList.toggle('off', hidden.has(s.id)));
    });
    b.setAttribute('aria-describedby', 'abl-pop');
    const on = () => { focus(s.id); explain(b, s); };
    const off = () => { clearTimeout(popTimer); focus(null); explain(null); };
    // mouse: show while hovered. keyboard: while focused. touch: briefly after a tap.
    b.addEventListener('pointerenter', (e) => { if (e.pointerType === 'mouse') on(); });
    b.addEventListener('pointerleave', (e) => { if (e.pointerType === 'mouse') off(); });
    b.addEventListener('focus', () => { if (b.matches(':focus-visible')) on(); });
    b.addEventListener('blur', off);
    b.addEventListener('pointerup', (e) => {
      if (e.pointerType === 'mouse') return;
      explain(b, s);
      clearTimeout(popTimer);
      popTimer = setTimeout(() => explain(null), 2600);
    });
    legend.append(b);
  });
  function focus(id) {
    root.classList.toggle('focusing', !!id);
    root.querySelectorAll('[data-series]').forEach((g) => g.classList.toggle('hl', g.dataset.series === id));
  }

  function svg(tag, attrs, parent) {
    const e = document.createElementNS(SVGNS, tag);
    Object.entries(attrs || {}).forEach(([k, v]) => e.setAttribute(k, v));
    if (parent) parent.append(e);
    return e;
  }
  function marker(g, kind, x, y, color) {
    const r = 4;
    if (kind === 'circle') svg('circle', { cx: x, cy: y, r, fill: color }, g);
    else if (kind === 'square') svg('rect', { x: x - r + 0.5, y: y - r + 0.5, width: 2 * r - 1, height: 2 * r - 1, fill: color }, g);
    else if (kind === 'diamond') svg('path', { d: `M${x} ${y - r - 1}L${x + r + 1} ${y}L${x} ${y + r + 1}L${x - r - 1} ${y}Z`, fill: color }, g);
    else svg('path', { d: `M${x} ${y - r - 0.5}L${x + r + 0.5} ${y + r - 1}L${x - r - 0.5} ${y + r - 1}Z`, fill: color }, g);
  }

  const W = 420, H = 260, M = { l: 40, r: 14, t: 14, b: 38 };
  const xs = (i) => M.l + (i / (STEPS.length - 1)) * (W - M.l - M.r);
  PANELS.forEach((p) => {
    const fig = el('figure', 'abl-panel');
    fig.append(el('figcaption', '', p.title));
    const s = svg('svg', { viewBox: `0 0 ${W} ${H}`, role: 'img',
      'aria-label': `${p.title} average accuracy against RL step for five training variants` });
    const ys = (v) => M.t + (1 - (v - p.lo) / (p.hi - p.lo)) * (H - M.t - M.b);
    // grid and axes
    p.ticks.forEach((t) => {
      svg('line', { x1: M.l, x2: W - M.r, y1: ys(t), y2: ys(t), class: 'grid' }, s);
      svg('text', { x: M.l - 8, y: ys(t) + 4, class: 'tick', 'text-anchor': 'end' }, s).textContent = t;
    });
    STEPS.forEach((st, i) => {
      svg('text', { x: xs(i), y: H - M.b + 18, class: 'tick', 'text-anchor': 'middle' }, s).textContent = st;
    });
    svg('text', { x: (M.l + W - M.r) / 2, y: H - 4, class: 'axis', 'text-anchor': 'middle' }, s).textContent = 'RL step';
    const guide = svg('line', { y1: M.t, y2: H - M.b, class: 'guide' }, s);
    // series, CoMT drawn last so it sits on top
    [...SERIES].reverse().forEach((se, k) => {
      const g = svg('g', { 'data-series': se.id, class: 'series' + (se.ours ? ' ours' : '') }, s);
      g.style.setProperty('--i', k);
      const d = se[p.key].map((v, i) => `${i ? 'L' : 'M'}${xs(i).toFixed(1)} ${ys(v).toFixed(1)}`).join('');
      const path = svg('path', { d, fill: 'none', stroke: se.color, 'stroke-width': se.w, 'stroke-linejoin': 'round', 'stroke-linecap': 'round' }, g);
      if (se.dash) path.setAttribute('stroke-dasharray', se.dash);
      se[p.key].forEach((v, i) => marker(g, se.mark, xs(i), ys(v), se.color));
      if (se.ours) {
        const last = se[p.key].length - 1;
        svg('text', { x: xs(last) - 8, y: ys(se[p.key][last]) - 9, class: 'endlab', 'text-anchor': 'end' }, g).textContent = fmt(se[p.key][last]);
      }
    });
    // hover readout
    const tip = el('div', 'abl-tip');
    tip.hidden = true;
    const hit = svg('rect', { x: M.l - 10, y: M.t, width: W - M.l - M.r + 20, height: H - M.t - M.b, class: 'hit' }, s);
    function show(i) {
      guide.setAttribute('x1', xs(i));
      guide.setAttribute('x2', xs(i));
      guide.classList.add('on');
      const rows = SERIES.filter((se) => !hidden.has(se.id))
        .map((se) => [se, se[p.key][i]]).sort((a, b) => b[1] - a[1]);
      tip.innerHTML = `<b>Step ${STEPS[i]}</b>` + rows.map(([se, v]) =>
        `<span class="${se.ours ? 'ours' : ''}"><i style="background:${se.color}"></i>${se.name}<em>${fmt(v)}</em></span>`).join('');
      tip.hidden = false;
      const box = s.getBoundingClientRect();
      const px = (xs(i) / W) * box.width;
      tip.style.left = px + 'px';
      tip.classList.toggle('left', i >= STEPS.length / 2);
    }
    function hide() { guide.classList.remove('on'); tip.hidden = true; }
    hit.addEventListener('pointermove', (e) => {
      const box = s.getBoundingClientRect();
      const x = ((e.clientX - box.left) / box.width) * W;
      let best = 0;
      STEPS.forEach((_, i) => { if (Math.abs(xs(i) - x) < Math.abs(xs(best) - x)) best = i; });
      show(best);
    });
    hit.addEventListener('pointerleave', (e) => { if (e.pointerType === 'mouse') hide(); });
    // touch: a tap shows the readout until the next tap elsewhere
    hit.addEventListener('pointerdown', (e) => {
      if (e.pointerType === 'mouse') return;
      const box = s.getBoundingClientRect();
      const x = ((e.clientX - box.left) / box.width) * W;
      let best = 0;
      STEPS.forEach((_, i) => { if (Math.abs(xs(i) - x) < Math.abs(xs(best) - x)) best = i; });
      show(best);
    });
    document.addEventListener('pointerdown', (e) => { if (e.pointerType !== 'mouse' && e.target !== hit) hide(); });
    fig.append(s, tip);
    charts.append(fig);
  });

  // draw the lines in once the charts scroll into view
  if ('IntersectionObserver' in window && !window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
    root.classList.add('pre');
    const io = new IntersectionObserver((es) => {
      if (es.some((e) => e.isIntersecting)) {
        root.classList.remove('pre');
        root.classList.add('drawn');
        io.disconnect();
        // the entrance runs once; after it, only quick fades for hover and toggles
        setTimeout(() => root.classList.replace('drawn', 'settled'), 1200);
      }
    }, { threshold: 0.35 });
    io.observe(charts);
  }
})();

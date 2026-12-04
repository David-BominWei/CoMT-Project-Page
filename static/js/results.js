// Results heat table (static/js/results.js).
// Numbers follow tables/experiments/main_results.tex in the paper repo (Qwen3-VL-4B family only).
// Cell colour = change from the row's base model. Text = score, or change when toggled.
(function () {
  const root = document.querySelector('.res');
  if (!root) return;

  const COLS = [
    // short label, full name, group
    ['CV 2D', 'CV-Bench 2D', 'P'],
    ['CV 3D', 'CV-Bench 3D', 'P'],
    ['PB', 'PerceptionBench', 'P'],
    ['BLINK', 'BLINK', 'P'],
    ['RWQA', 'RealWorldQA', 'P'],
    ['V*', 'V*', 'P'],
    ['HR 4K', 'HR-Bench 4K', 'P'],
    ['HR 8K', 'HR-Bench 8K', 'P'],
    ['MME-RW', 'MME-RealWorld', 'P'],
    ['MMT', 'MMT-Bench', 'P'],
    ['Hallu', 'HallusionBench', 'P'],
    ['MMMU', 'MMMU', 'R'],
    ['MathV', 'MathVista', 'R'],
    ['CX-R', 'CharXiv reasoning', 'R'],
    ['CX-D', 'CharXiv descriptive', 'R'],
    ['MMStar', 'MMStar', 'R'],
    ['Avg (P)', 'Average over the 11 perception-centric benchmarks', 'A'],
    ['Avg (R)', 'Average over the 5 reasoning-centric benchmarks', 'A'],
    ['Avg (All)', 'Average over all 16 benchmarks', 'A'],
  ];
  const GROUP_LABEL = { P: 'Perception-centric', R: 'Reasoning-centric', A: 'Average' };

  // base: id of the model the row was trained from. A row without a base is a reference.
  const ROWS = [
    { id: 'q3t', name: 'Qwen3-VL-4B-Thinking', short: 'Think.', isRef: true,
      v: [78.4, 92.8, 29.0, 63.8, 71.4, 75.4, 68.6, 68.3, 44.6, 67.7, 74.2, 66.6, 76.2, 49.8, 84.2, 69.3, 66.7, 69.2, 67.5] },
    { id: 'q3i', name: 'Qwen3-VL-4B-Instruct', short: 'Base', isBase: true,
      v: [77.5, 91.6, 30.3, 66.4, 72.0, 71.2, 71.8, 72.3, 46.3, 65.5, 71.0, 61.6, 73.3, 41.7, 79.2, 67.9, 66.9, 64.7, 66.2] },
    { id: 'covt4', name: '+ CoVT-4B', short: 'CoVT', base: 'q3i', indent: true,
      v: [77.9, 88.8, 23.7, 62.2, 75.2, 78.0, 72.4, 68.0, 50.8, 67.0, 72.8, 55.3, 74.7, 42.4, 81.7, 66.6, 67.0, 64.1, 66.1] },
    { id: 'vero', name: '+ Vero', short: 'Vero', base: 'q3i', indent: true,
      v: [80.9, 92.6, 30.2, 68.3, 73.5, 77.5, 73.5, 76.8, 49.3, 67.6, 73.5, 65.3, 78.7, 50.7, 85.7, 69.8, 69.4, 70.0, 69.6] },
    { id: 'comt', name: '+ CoMT (SFT + RL)', short: 'CoMT', base: 'q3i', indent: true, ours: true,
      v: [82.8, 92.9, 29.8, 66.5, 72.0, 80.6, 82.5, 78.9, 56.9, 68.8, 74.2, 65.7, 77.6, 49.9, 85.0, 70.7, 71.4, 69.8, 70.9] },
  ];
  const byId = Object.fromEntries(ROWS.map((r) => [r.id, r]));

  // Best and second best per column, as in the paper.
  const rank = COLS.map((_, j) => {
    const vals = [...new Set(ROWS.map((r) => r.v[j]))].sort((a, b) => b - a);
    return { best: vals[0], second: vals[1] };
  });

  const CLIP = 10; // points of change at full colour
  const fmt = (x) => x.toFixed(1);
  const fmtD = (d) => (d > 0 ? '+' : d < 0 ? '−' : '±') + Math.abs(d).toFixed(1);
  const delta = (r, j) => (r.base ? Math.round((r.v[j] - byId[r.base].v[j]) * 10) / 10 : null);

  function shade(d) {
    if (d === null || d === 0) return '';
    const a = Math.min(Math.abs(d) / CLIP, 1);
    return d > 0
      ? `rgba(232, 177, 12, ${(0.10 + 0.55 * a).toFixed(3)})`
      : `rgba(91, 108, 123, ${(0.08 + 0.42 * a).toFixed(3)})`;
  }

  const table = root.querySelector('table');
  const card = root.querySelector('.res-card');
  const wrap = root.querySelector('.res-scroll');
  const narrow = window.matchMedia('(max-width: 760px)');
  let pinned = null; // { row, col }

  const spacer = (tag) => {
    const e = document.createElement(tag);
    e.className = 'sp';
    e.setAttribute('aria-hidden', 'true');
    return e;
  };

  const idxOf = (g) => COLS.map((_, j) => j).filter((j) => COLS[j][2] === g);

  function makeCell(r, j) {
    const val = r.v[j];
    const d = delta(r, j);
    const td = document.createElement('td');
    td.className = 'cell' + (val === rank[j].best ? ' best' : val === rank[j].second ? ' second' : '') +
      (r.ours ? ' ours' : '');
    td.tabIndex = 0;
    td.dataset.row = r.id;
    td.dataset.col = j;
    td.style.setProperty('--bg', shade(d));
    td.setAttribute('aria-label', `${r.name.replace(/^\+\s*/, '')}, ${COLS[j][1]}: ${fmt(val)}` +
      (d === null ? '' : `, ${fmtD(d)} versus ${byId[r.base].name}`));
    td.innerHTML = `<span class="v-score">${fmt(val)}</span>` +
      `<span class="v-delta">${d === null ? fmt(val) : fmtD(d)}</span>`;
    return td;
  }

  // Narrow screens: benchmarks as rows and models as columns, so nothing scrolls sideways.
  // The base model and the three models trained from it come first, the reference last.
  function buildTransposed() {
    table.textContent = '';
    table.classList.add('t');
    const order = ['q3i', 'covt4', 'vero', 'comt', 'q3t'].map((id) => byId[id]);
    const thead = document.createElement('thead');
    const hr = document.createElement('tr');
    hr.className = 'res-heads';
    const corner = document.createElement('th');
    corner.className = 'res-corner';
    corner.textContent = 'Benchmark';
    hr.appendChild(corner);
    order.forEach((r) => {
      if (r.isRef) hr.appendChild(spacer('th'));
      const th = document.createElement('th');
      th.className = 'mcol' + (r.ours ? ' ours' : '') + (r.isRef ? ' is-ref' : '');
      th.dataset.row = r.id;
      th.title = r.name.replace(/^\+\s*/, '') + (r.isBase ? ' (base model)' : r.isRef ? ' (reference)' : '');
      th.innerHTML = `<span>${r.short}</span>`;
      hr.appendChild(th);
    });
    thead.appendChild(hr);

    const tbody = document.createElement('tbody');
    ['A', 'P', 'R'].forEach((g) => {
      const gr = document.createElement('tr');
      gr.className = 'res-family';
      const gt = document.createElement('td');
      gt.colSpan = order.length + 2;
      gt.textContent = GROUP_LABEL[g];
      gr.appendChild(gt);
      tbody.appendChild(gr);
      idxOf(g).forEach((j) => {
        const tr = document.createElement('tr');
        tr.className = 'res-brow';
        tr.dataset.col = j;
        const th = document.createElement('th');
        th.scope = 'row';
        th.className = 'res-name';
        th.title = COLS[j][1];
        th.innerHTML = `<span>${COLS[j][0]}</span>`;
        tr.appendChild(th);
        order.forEach((r) => {
          if (r.isRef) tr.appendChild(spacer('td'));
          tr.appendChild(makeCell(r, j));
        });
        tbody.appendChild(tr);
      });
    });
    table.append(thead, tbody);
    pinned = null;
    mark(null);
  }

  function build() {
    if (narrow.matches) { buildTransposed(); return; }
    table.textContent = '';
    table.classList.remove('t');
    const groups = ['P', 'R', 'A'].map(idxOf);
    const thead = document.createElement('thead');
    const gRow = document.createElement('tr');
    gRow.className = 'res-groups';
    gRow.appendChild(document.createElement('th'));
    const hRow = document.createElement('tr');
    hRow.className = 'res-heads';
    const corner = document.createElement('th');
    corner.className = 'res-corner';
    corner.textContent = 'Model';
    hRow.appendChild(corner);

    groups.forEach((cols, gi) => {
      const key = COLS[cols[0]][2];
      const th = document.createElement('th');
      th.colSpan = cols.length;
      th.className = `grp grp-${key}`;
      th.innerHTML = `<span>${GROUP_LABEL[key]}</span>`;
      gRow.appendChild(th);
      cols.forEach((j) => {
        const c = document.createElement('th');
        c.className = `col grp-${key}`;
        c.dataset.col = j;
        c.title = COLS[j][1];
        c.innerHTML = `<span>${COLS[j][0]}</span>`;
        hRow.appendChild(c);
      });
      if (gi < groups.length - 1) { gRow.appendChild(spacer('th')); hRow.appendChild(spacer('th')); }
    });
    thead.append(gRow, hRow);

    const tbody = document.createElement('tbody');
    const ncols = 1 + COLS.length + groups.length - 1;
    ROWS.forEach((r) => {
      const tr = document.createElement('tr');
      tr.className = 'res-row' + (r.ours ? ' ours' : '') + (r.isBase ? ' is-base' : '') + (r.isRef ? ' is-ref' : '');
      tr.dataset.row = r.id;
      const name = document.createElement('th');
      name.scope = 'row';
      name.className = 'res-name' + (r.indent ? ' indent' : '');
      name.innerHTML = `<span>${r.name}</span>` +
        (r.isBase ? '<em class="tag">base</em>' : r.isRef ? '<em class="tag">reference</em>' : '');
      tr.appendChild(name);
      groups.forEach((cols, gi) => {
        cols.forEach((j) => tr.appendChild(makeCell(r, j)));
        if (gi < groups.length - 1) tr.appendChild(spacer('td'));
      });
      tbody.appendChild(tr);
      // The reference model is not trained from the base, so a rule separates it.
      if (r.isRef) {
        const div = document.createElement('tr');
        div.className = 'res-divider';
        div.setAttribute('aria-hidden', 'true');
        const td = document.createElement('td');
        td.colSpan = ncols;
        div.appendChild(td);
        tbody.appendChild(div);
      }
    });
    table.append(thead, tbody);
    pinned = null;
    mark(null);
  }

  // ---------- mode toggle ----------
  root.querySelectorAll('.res-mode button').forEach((b) => {
    b.addEventListener('click', () => {
      root.dataset.mode = b.dataset.mode;
      root.querySelectorAll('.res-mode button').forEach((x) =>
        x.setAttribute('aria-pressed', String(x === b)));
    });
  });

  // ---------- hover / focus / pin ----------
  const cellAt = (p) => p && table.querySelector(`td.cell[data-row="${p.row}"][data-col="${p.col}"]`);

  function mark(td) {
    root.querySelectorAll('.hl-row, .hl-col, .hl-cell, .pinned').forEach((e) =>
      e.classList.remove('hl-row', 'hl-col', 'hl-cell', 'pinned'));
    if (!td) { root.classList.remove('hovering'); card.classList.remove('on'); return; }
    const { row, col } = td.dataset;
    root.classList.add('hovering');
    root.querySelectorAll(`[data-row="${row}"]`).forEach((e) => e.classList.add('hl-row'));
    root.querySelectorAll(`[data-col="${col}"]`).forEach((e) => e.classList.add('hl-col'));
    td.classList.add('hl-cell');
    if (pinned && pinned.row === row && pinned.col === col) td.classList.add('pinned');

    const r = byId[row];
    const j = +col;
    const d = delta(r, j);
    card.querySelector('.c-title').textContent = `${r.name.replace(/^\+\s*/, '')} · ${COLS[j][1]}`;
    card.querySelector('.c-score').textContent = fmt(r.v[j]);
    const sub = card.querySelector('.c-sub');
    sub.classList.toggle('up', d !== null && d > 0);
    sub.classList.toggle('down', d !== null && d < 0);
    sub.textContent = d === null
      ? (r.isBase ? 'Base model for CoVT-4B, Vero and CoMT' : 'Reference model')
      : `${fmtD(d)} vs. ${byId[r.base].name}`;

    const tb = td.getBoundingClientRect();
    const rb = root.getBoundingClientRect();
    card.classList.add('on');
    const cw = card.offsetWidth;
    let x = tb.left - rb.left + tb.width / 2 - cw / 2;
    x = Math.max(8, Math.min(x, rb.width - cw - 8));
    let y = tb.top - rb.top - card.offsetHeight - 10;
    if (y < 8) y = tb.bottom - rb.top + 10;
    card.style.transform = `translate(${x}px, ${y}px)`;
  }

  function togglePin(td) {
    const p = { row: td.dataset.row, col: td.dataset.col };
    pinned = pinned && pinned.row === p.row && pinned.col === p.col ? null : p;
    mark(pinned ? td : null);
  }

  table.addEventListener('pointerover', (e) => {
    if (pinned) return;
    const td = e.target.closest('td.cell');
    if (td) mark(td);
  });
  table.addEventListener('pointerleave', () => { if (!pinned) mark(null); });
  table.addEventListener('click', (e) => {
    const td = e.target.closest('td.cell');
    if (td) togglePin(td);
  });
  table.addEventListener('focusin', (e) => {
    const td = e.target.closest('td.cell');
    if (td && !pinned) mark(td);
  });
  table.addEventListener('focusout', () => {
    requestAnimationFrame(() => { if (!pinned && !table.contains(document.activeElement)) mark(null); });
  });
  table.addEventListener('keydown', (e) => {
    const td = e.target.closest('td.cell');
    if (!td) return;
    if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); togglePin(td); }
    if (e.key === 'Escape') { pinned = null; mark(null); td.blur(); }
  });
  document.addEventListener('click', (e) => {
    if (pinned && !root.contains(e.target)) { pinned = null; mark(null); }
  });
  wrap.addEventListener('scroll', () => mark(pinned ? cellAt(pinned) : null), { passive: true });

  build();
  narrow.addEventListener('change', build);
})();

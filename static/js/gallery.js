// Gallery of CoMT reasoning examples (static/js/gallery.js).
// One card per image. Clicking it opens a viewer with that image's questions; the chosen
// question plays CoMT's full, unedited output:
// text streams in word by word, every visual token is drawn as a chip, and token groups
// with a decoder show their decode on the right. Data: static/js/gallery_data.js.
(function () {
  const ITEMS = window.COMT_GALLERY;
  const sec = document.querySelector('.gal');
  if (!ITEMS || !sec) return;

  const GROUP_LABEL = { P: 'Perception', R: 'Reasoning' };
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  // Text streams at WORD_MS per word. Once every visual token group is out, the
  // remaining reasoning speeds up word by word, down to WORD_MIN_MS.
  const WORD_MS = 10;
  const WORD_MIN_MS = 1;
  const WORD_ACCEL = 0.995;  // after the last visual token: each word this much faster than the last
  const PAD_MS = 30;         // one visual token
  const DEC_MS = 520;        // pause while a decode appears

  // ---------- parse a raw output ----------
  const SPAN_RE = /<\|(gdino|gdepth|sam)_start\|>([\s\S]*?)<\|\1_(end|empty)\|>|<point>([\s\S]*?)<point_end>/g;
  function parse(it) {
    const raw = it.output;
    // blank lines between paragraphs shown as plain line breaks (whitespace only)
    const think = raw.split('</think>')[0].replace(/^<think>\s*/, '').replace(/\n\s*\n/g, '\n');
    const ans = (raw.split('<answer>')[1] || '').split('</answer>')[0];
    const boxed = ((ans || raw).match(/\\boxed\{([^}]*)\}/g) || []).map((b) => b.slice(7, -1)).pop() || '';
    const steps = [['tag', '<think>\n']];
    let last = 0;
    let inst = 0;
    let pt = 0;
    const refs = it.decode.points || [];
    let m;
    SPAN_RE.lastIndex = 0;
    while ((m = SPAN_RE.exec(think))) {
      if (m.index > last) steps.push(['t', think.slice(last, m.index)]);
      if (m[1]) {
        const n = (m[2].match(/<\|[a-z_0-9]+\|>/g) || []).length;
        const empty = m[3] === 'empty';
        if (m[1] === 'gdino') steps.push(['k', 'gdino', n]);
        else if (m[1] === 'gdepth') steps.push(['k', 'gdepth', n, it.decode.depth ? 'depth' : null]);
        else if (empty) steps.push(['k', 'empty', n]);
        else {
          inst += 1;
          steps.push(['k', 'inst', n, it.decode.inst[inst - 1] ? 'inst' : null, inst]);
        }
      } else {
        // a point refers back to an object grounded earlier (instance refs[pt])
        const ref = refs[pt++] || 0;
        steps.push(['k', 'point', 1, ref && it.decode.inst[ref - 1] ? 'point' : null, ref]);
      }
      last = SPAN_RE.lastIndex;
    }
    steps.push(['t', think.slice(last).replace(/\s+$/, '')]);
    steps.push(['tag', '\n</think>']);
    // Question without the answer options; the chosen option's text follows the boxed answer.
    const lines = it.prompt.replace(/^Hint:.*\n/, '').split('\n');
    const opts = {};
    const prompt = lines.filter((l) => {
      const o = l.match(/^([A-H])\.\s*(.*)$/);
      if (o) { opts[o[1]] = o[2]; return false; }
      return true;
    }).join('\n').trim();
    const norm = (s) => String(s).trim().toLowerCase();
    const correct = norm(boxed) === norm(it.reference);
    return { steps, boxed, choice: opts[boxed] || '', prompt, correct };
  }
  ITEMS.forEach((sc) => sc.questions.forEach((q) => Object.assign(q, parse(q))));

  // ---------- grid ----------
  const grid = sec.querySelector('.gal-grid');
  const filters = sec.querySelector('.gal-filters');
  const counts = { all: ITEMS.length, P: 0, R: 0 };
  ITEMS.forEach((it) => { counts[it.group] += 1; });

  [['all', 'All'], ['P', 'Perception'], ['R', 'Reasoning']].forEach(([key, label], i) => {
    if (key !== 'all' && !counts[key]) return;
    const b = document.createElement('button');
    b.type = 'button';
    b.dataset.filter = key;
    b.setAttribute('aria-pressed', String(i === 0));
    b.innerHTML = `${label} <span>${counts[key]}</span>`;
    b.addEventListener('click', () => {
      filters.querySelectorAll('button').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
      filter = key;
      page = 0;
      fullH = 0;
      grid.style.minHeight = '';
      layout();
    });
    filters.append(b);
  });

  // ---------- pages: at most 8 cards at a time (6 on the three-column layout) ----------
  let filter = 'all';
  let page = 0;
  const three = window.matchMedia('(max-width: 1000px) and (min-width: 761px)');
  const perPage = () => (three.matches ? 6 : 8);
  const pager = document.createElement('div');
  pager.className = 'gal-pager';
  pager.innerHTML =
    '<button type="button" class="gp-prev" aria-label="Previous examples"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 6l-6 6 6 6"/></svg></button>' +
    '<span class="gp-dots" role="group" aria-label="Pages"></span>' +
    '<button type="button" class="gp-next" aria-label="More examples"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 6l6 6-6 6"/></svg></button>';
  const dots = pager.querySelector('.gp-dots');
  const matching = () => [...grid.querySelectorAll('.gal-card')].filter((c) => filter === 'all' || c.dataset.group === filter);
  function layout() {
    const cards = matching();
    const n = perPage();
    const pages = Math.max(1, Math.ceil(cards.length / n));
    page = Math.min(Math.max(page, 0), pages - 1);
    grid.querySelectorAll('.gal-card').forEach((c) => { c.hidden = true; });
    cards.forEach((c, k) => { c.hidden = Math.floor(k / n) !== page; });
    pager.hidden = pages < 2;
    pager.querySelector('.gp-prev').disabled = page === 0;
    pager.querySelector('.gp-next').disabled = page === pages - 1;
    dots.textContent = '';
    for (let k = 0; k < pages; k++) {
      const d = document.createElement('button');
      d.type = 'button';
      d.setAttribute('aria-label', `Page ${k + 1} of ${pages}`);
      d.setAttribute('aria-current', String(k === page));
      d.addEventListener('click', () => turn(k));
      dots.append(d);
    }
  }
  // Keep the grid as tall as a full page while paging, so a short last page
  // does not shrink the document and move the page under the reader.
  let fullH = 0;
  function turn(k) {
    if (k === page) return;
    const dir = k > page ? 1 : -1;
    fullH = Math.max(fullH, grid.offsetHeight);
    page = k;
    layout();
    grid.style.minHeight = fullH + 'px';
    grid.classList.remove('turn-l', 'turn-r');
    void grid.offsetWidth;
    grid.classList.add(dir > 0 ? 'turn-r' : 'turn-l');
  }
  pager.querySelector('.gp-prev').addEventListener('click', () => turn(page - 1));
  pager.querySelector('.gp-next').addEventListener('click', () => turn(page + 1));
  grid.after(pager);
  three.addEventListener('change', () => { fullH = 0; grid.style.minHeight = ''; layout(); });
  window.addEventListener('resize', () => { fullH = 0; grid.style.minHeight = ''; });

  // Token kinds an image's questions use; for instance groups, the most any one question uses.
  function tokenSummary(sc) {
    const has = { gdino: false, gdepth: false, point: false };
    let inst = 0;
    sc.questions.forEach((q) => {
      let n = 0;
      q.steps.forEach(([type, val]) => {
        if (type !== 'k') return;
        if (val === 'inst') n += 1;
        else if (val in has) has[val] = true;
      });
      inst = Math.max(inst, n);
    });
    return { ...has, inst };
  }

  ITEMS.forEach((sc, i) => {
    const c = document.createElement('button');
    c.type = 'button';
    c.className = 'gal-card';
    c.dataset.group = sc.group;
    const nq = sc.questions.length;
    c.setAttribute('aria-label', `Open ${sc.title}: ${nq} question${nq > 1 ? 's' : ''}`);
    const t = tokenSummary(sc);
    const tok = [];
    if (t.gdino) tok.push('<span class="gc-tk"><i class="tok gdino"></i>gdino</span>');
    if (t.gdepth) tok.push('<span class="gc-tk"><i class="tok gdepth"></i>gdepth</span>');
    if (t.inst) {
      tok.push(`<span class="gc-tk">${Array.from({ length: t.inst }, (_, k) => `<i class="tok inst${(k % 3) + 1}"></i>`).join('')}` +
        `instance${t.inst > 1 ? ' \u00d7' + t.inst : ''}</span>`);
    }
    if (t.point) tok.push('<span class="gc-tk"><i class="tok point"></i>point</span>');
    if (!tok.length) tok.push('<span class="gc-tk gc-none">text only, no visual tokens</span>');
    const tags = [...new Set(sc.questions.map((q) => q.tag))];
    c.innerHTML =
      `<span class="gc-media"><img src="${sc.thumb}" alt="" loading="lazy"></span>` +
      `<span class="gc-body">` +
        `<span class="gc-head"><span class="gc-title"></span><span class="gc-n">${nq} question${nq > 1 ? 's' : ''}</span></span>` +
        `<span class="gc-src"></span>` +
        `<span class="gc-tags">${tags.map((x) => `<span class="gc-tag g-${sc.group}">${x}</span>`).join('')}</span>` +
        `<span class="gc-toks">${tok.join('')}</span>` +
      `</span>`;
    c.querySelector('.gc-title').textContent = sc.title;
    c.querySelector('.gc-src').textContent = sc.source;
    c.addEventListener('click', () => open(i));
    grid.append(c);
  });
  layout();

  // ---------- viewer ----------
  const dlg = document.querySelector('.gv');
  const $ = (s) => dlg.querySelector(s);
  const imgEl = $('.gv-img');
  const kindEl = $('.gv-kind');
  const qList = $('.gv-qs');
  const trace = $('.gv-trace');
  const ansRow = $('.gv-answer');
  const ansBox = $('.gv-ans-box');
  const ansChoice = $('.gv-ans-choice');
  const ansOk = $('.gv-ans-ok');
  const srcEl = $('.gv-src');
  const depthDec = $('[data-gdec="depth"]');
  const instDec = $('[data-gdec="inst"]');
  const depthImg = $('.gv-depth');
  const instStage = $('.gv-inst');
  const instPicks = $('.gv-picks');
  const playBtn = $('.gv-play');
  const counter = $('.gv-count');
  const pop = $('.gv-pop');

  let cur = 0;      // image
  let curQ = 0;     // question of that image
  let gen = 0;
  let paused = false;
  let finishing = false;   // render everything left without waiting
  let follow = true;

  trace.addEventListener('scroll', () => {
    follow = trace.scrollHeight - trace.scrollTop - trace.clientHeight < 24;
  });
  const scrollDown = () => { if (follow) trace.scrollTop = trace.scrollHeight; };

  function wait(ms, my) {
    return new Promise((resolve) => {
      if (finishing || reduce) return resolve(my === gen);
      let t = 0;
      let last = performance.now();
      function tick(now) {
        if (my !== gen) return resolve(false);
        if (finishing) return resolve(true);
        if (!paused) t += now - last;
        last = now;
        if (t >= ms) resolve(true); else requestAnimationFrame(tick);
      }
      requestAnimationFrame(tick);
    });
  }

  // Stream words into box on a time budget, so several words can appear in one frame
  // once the per-word time drops below a frame.
  function stream(box, pieces, my, accel) {
    return new Promise((resolve) => {
      let i = 0;
      let k = 0;          // words so far in this run
      let budget = 0;
      let last = performance.now();
      const delay = () => (accel ? Math.max(WORD_MIN_MS, WORD_MS * Math.pow(WORD_ACCEL, k)) : WORD_MS);
      function emit() {
        const p = pieces[i++];
        const w = document.createElement('span');
        w.className = 'w';
        if (finishing || reduce) w.style.animation = 'none';
        w.textContent = p;
        box.append(w);
        return /\S/.test(p);
      }
      function tick(now) {
        if (my !== gen) return resolve(false);
        if (finishing || reduce) {
          while (i < pieces.length) emit();
          scrollDown();
          return resolve(true);
        }
        if (!paused) budget += now - last;
        last = now;
        while (i < pieces.length && budget >= delay()) {
          if (emit()) { budget -= delay(); k += 1; }
        }
        scrollDown();
        if (i >= pieces.length) resolve(true); else requestAnimationFrame(tick);
      }
      // the first word appears at once
      if (pieces.length && !emit()) { /* leading whitespace */ }
      requestAnimationFrame(tick);
    });
  }

  function chip(cls) {
    const c = document.createElement('span');
    c.className = 'tok ' + cls;
    if (finishing || reduce) c.style.animation = 'none';
    return c;
  }

  // Copy a token group and move the copy into a decoder (same motion as the demo at the top).
  const panel = dlg.querySelector('.gv-panel');
  function fly(group, dec) {
    if (finishing || reduce) return;
    const target = dec.querySelector('.dec-box');
    const r0 = panel.getBoundingClientRect();
    const a = group.getBoundingClientRect();
    const b = target.getBoundingClientRect();
    const tr = trace.getBoundingClientRect();
    if (a.bottom < tr.top || a.top > tr.bottom || !b.width) return;   // out of view
    const f = group.cloneNode(true);
    f.className = 'flyer';
    f.removeAttribute('tabindex');
    f.removeAttribute('role');
    f.querySelectorAll('.tok').forEach((t) => { t.style.animation = 'none'; });
    f.style.left = a.left - r0.left + 'px';
    f.style.top = a.top - r0.top + 'px';
    f.style.fontSize = getComputedStyle(trace).fontSize;
    panel.append(f);
    const sc = Math.min(1, (b.width - 12) / a.width);
    const dx = b.left + (b.width - a.width * sc) / 2 - a.left;
    const dy = b.top + (b.height - a.height * sc) / 2 - a.top;
    requestAnimationFrame(() => requestAnimationFrame(() => {
      f.style.transform = `translate(${dx}px, ${dy}px) scale(${sc})`;
    }));
    setTimeout(() => { f.style.opacity = '0'; }, 380);
    setTimeout(() => f.remove(), 1200);
  }
  const FLY_MS = 620;
  const POINT_MS = 520;   // a point's dot travels back to its instance group
  let focusTimer = 0;

  // A point refers to an instance grounded earlier: send a dot from the point back to that
  // instance's token group, pulse the group, and show that instance in the SAM 3 decoder.
  function pointBack(g, idx, focus) {
    const target = trace.querySelector(`.tok-group[data-kind="inst"][data-idx="${idx}"]`);
    if (!target) return;
    const ping = () => {
      target.classList.remove('ping');
      void target.offsetWidth;
      target.classList.add('ping');
      setTimeout(() => target.classList.remove('ping'), 1100);
      const keep = finishing;
      finishing = false;
      showInst(idx, focus);
      finishing = keep;
    };
    if (reduce) return ping();
    const tr = trace.getBoundingClientRect();
    const a = g.getBoundingClientRect();
    const b = target.getBoundingClientRect();
    if (b.bottom < tr.top || b.top > tr.bottom) return ping();   // instance scrolled out of view
    const r0 = panel.getBoundingClientRect();
    const f = document.createElement('span');
    f.className = 'flyer point-flyer';
    f.append(Object.assign(document.createElement('span'), { className: 'tok point' }));
    f.style.left = a.left - r0.left + 'px';
    f.style.top = a.top - r0.top + 'px';
    f.style.fontSize = getComputedStyle(trace).fontSize;
    f.style.transitionDuration = POINT_MS + 'ms';
    panel.append(f);
    const dx = b.left + b.width / 2 - (a.left + a.width / 2);
    const dy = b.top + b.height / 2 - (a.top + a.height / 2);
    requestAnimationFrame(() => requestAnimationFrame(() => {
      f.style.transform = `translate(${dx}px, ${dy}px)`;
    }));
    setTimeout(() => { f.remove(); ping(); }, POINT_MS);
  }

  // decoder outputs
  function showDepth(on, focus) {
    depthDec.classList.toggle('on', on);
    depthDec.classList.toggle('focus', !!focus);
    if (on && !finishing) bump(depthDec);
  }
  function showInst(k, focus) {
    const it = ITEMS[cur].questions[curQ];
    instStage.querySelectorAll('img.layer').forEach((l, j) => {
      const mode = it.decode.inst[j].mode;
      if (mode === 'panel') l.classList.toggle('on', j === k - 1);
      else l.classList.toggle('on', j <= k - 1 && (!focus || j === k - 1));
    });
    instStage.classList.toggle('overlay', it.decode.inst[0] && it.decode.inst[0].mode === 'overlay');
    instDec.classList.add('on');
    instDec.classList.toggle('focus', !!focus);
    instPicks.querySelectorAll('button').forEach((b, j) => {
      if (j <= k - 1) b.disabled = false;
      b.setAttribute('aria-pressed', String(j === k - 1));
    });
    if (!finishing) bump(instDec);
  }
  function bump(dec) {
    const box = dec.querySelector('.dec-box');
    box.classList.add('busy');
    setTimeout(() => box.classList.remove('busy'), 420);
  }

  function setPaused(v) {
    paused = v;
    playBtn.setAttribute('aria-pressed', String(paused));
    playBtn.setAttribute('aria-label', paused ? 'Play' : 'Pause');
  }

  function renderQuestions(sc) {
    qList.textContent = '';
    sc.questions.forEach((q, j) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'gv-qbtn';
      b.setAttribute('aria-pressed', String(j === curQ));
      b.innerHTML = `<span class="qn">Q${j + 1}</span><span class="qt"></span><span class="qg"></span>`;
      b.querySelector('.qt').textContent = q.prompt;
      b.querySelector('.qg').textContent = q.tag;
      b.addEventListener('click', () => { if (j !== curQ) play(cur, j); });
      qList.append(b);
    });
    qList.classList.toggle('single', sc.questions.length === 1);
  }

  function reset(sc, it) {
    clearTimeout(focusTimer);
    panel.querySelectorAll('.flyer').forEach((f) => f.remove());
    trace.textContent = '';
    trace.scrollTop = 0;
    follow = true;
    pop.classList.remove('on');
    ansRow.classList.remove('on');
    if (imgEl.getAttribute('src') !== sc.img) imgEl.src = sc.img;
    kindEl.textContent = `${sc.title} · ${GROUP_LABEL[sc.group]}`;
    renderQuestions(sc);
    ansBox.textContent = it.boxed;
    ansChoice.textContent = it.choice;
    ansOk.hidden = !it.correct;
    srcEl.textContent = [sc.source, sc.imageSource && `Image: ${sc.imageSource}`].filter(Boolean).join(' · ');
    counter.textContent = `${cur + 1} / ${ITEMS.length}`;

    // decoder outputs take the image's aspect ratio (depth is stretched to it, as it covers the whole image)
    instStage.style.aspectRatio = sc.aspect;
    depthDec.querySelector('.gdec-out').style.aspectRatio = sc.aspect;
    depthDec.hidden = !it.decode.depth;
    depthDec.classList.remove('on', 'focus');
    if (it.decode.depth) depthImg.src = it.decode.depth;
    instDec.hidden = !it.decode.inst.length;
    instDec.classList.remove('on', 'focus');
    instStage.textContent = '';
    instPicks.textContent = '';
    if (it.decode.inst.length) {
      const overlay = it.decode.inst[0].mode === 'overlay';
      if (overlay) {
        const base = document.createElement('img');
        base.className = 'base';
        base.src = sc.img;
        base.alt = '';
        instStage.append(base);
      }
      it.decode.inst.forEach((d, j) => {
        const l = document.createElement('img');
        l.className = 'layer';
        l.src = d.src;
        l.alt = '';
        instStage.append(l);
        const b = document.createElement('button');
        b.type = 'button';
        b.className = `tok inst${(j % 3) + 1}`;
        b.textContent = j + 1;
        b.disabled = true;
        b.setAttribute('aria-label', `Show instance ${j + 1} decode`);
        b.addEventListener('click', () => showInst(j + 1, true));
        instPicks.append(b);
      });
    }
    $('.gv-dec').classList.toggle('idle', !it.decode.depth && !it.decode.inst.length);
    $('.gv-dec').classList.toggle('textonly', !it.steps.some((st) => st[0] === 'k'));
  }

  async function play(i, j = 0) {
    const my = ++gen;
    cur = (i + ITEMS.length) % ITEMS.length;
    const sc = ITEMS[cur];
    curQ = Math.min(j, sc.questions.length - 1);
    const it = sc.questions[curQ];
    finishing = false;
    setPaused(false);
    reset(sc, it);
    playBtn.hidden = false;
    const lastTok = it.steps.reduce((m, st, j) => (st[0] === 'k' ? j : m), -1);
    for (const [si, [type, val, n, decName, idx]] of it.steps.entries()) {
      if (my !== gen) return;
      if (type === 'tag' || type === 't') {
        const box = document.createElement('span');
        if (type === 'tag') box.className = 'tag';
        trace.append(box);
        const pieces = val.match(/\S+\s*|\s+/g) || [];
        if (!(await stream(box, pieces, my, si > lastTok))) return;
        continue;
      }
      const g = document.createElement('span');
      g.className = 'tok-group';
      g.dataset.kind = val;
      g.dataset.dec = decName || '';
      g.dataset.idx = idx || '';
      g.dataset.n = n;
      g.tabIndex = 0;
      g.setAttribute('role', 'button');
      const cls = val === 'inst' ? `inst${((idx - 1) % 3) + 1}` : val === 'empty' ? 'empty' : val;
      g.setAttribute('aria-label', `${val === 'inst' ? 'instance ' + idx : val} tokens`);
      trace.append(g);
      if (val === 'point') {
        g.append(chip('point'));
        scrollDown();
        if (decName && !finishing) {
          pointBack(g, idx);
          if (!(await wait(POINT_MS + 380, my))) return;
          continue;
        }
      } else {
        g.append(chip('sp'));
        for (let k = 0; k < n; k++) {
          g.append(chip(cls));
          scrollDown();
          if (!(await wait(PAD_MS, my))) return;
        }
        g.append(chip('sp'));
      }
      scrollDown();
      if (decName && val !== 'point') {
        fly(g, decName === 'depth' ? depthDec : instDec);
        if (!(await wait(FLY_MS, my))) return;
        g.classList.add('sent');
        if (decName === 'depth') showDepth(true); else showInst(idx);
        if (!(await wait(DEC_MS, my))) return;
      }
    }
    if (!(await wait(250, my))) return;
    ansRow.classList.add('on');
    playBtn.hidden = true;
    finishing = false;
  }

  // click a token group: pause and show its decode
  const LABEL = { gdino: 'gdino', gdepth: 'gdepth', inst: 'instance', point: 'point', empty: 'instance (empty)' };
  // Clicking a token group (or an instance button) shows its decode without pausing playback.
  function focusGroup(g) {
    trace.querySelectorAll('.tok-group.focus').forEach((x) => x.classList.remove('focus'));
    g.classList.add('focus');
    const kind = g.dataset.kind;
    const dec = g.dataset.dec;
    const idx = Number(g.dataset.idx);
    let note = 'no decode shown here';
    if (kind === 'point') note = dec ? `refers back to instance ${idx}` : 'refers back to an object grounded earlier';
    else if (kind === 'empty') note = 'the named object was not found';
    else if (dec === 'depth') note = '→ Depth decoder';
    else if (dec === 'inst') note = '→ SAM 3 decoder';
    pop.innerHTML = '';
    const s = document.createElement('strong');
    s.textContent = kind === 'inst' ? `instance ${idx}` : LABEL[kind] + (kind === 'point' ? '' : ` · ${g.dataset.n} tokens`);
    const d = document.createElement('span');
    d.textContent = note;
    pop.append(s, d);
    const r0 = dlg.querySelector('.gv-panel').getBoundingClientRect();
    const a = g.getBoundingClientRect();
    pop.classList.add('on');
    const left = Math.min(Math.max(8, a.left - r0.left + a.width / 2 - pop.offsetWidth / 2), r0.width - pop.offsetWidth - 8);
    let top = a.top - r0.top - pop.offsetHeight - 8;
    if (top < 8) top = a.bottom - r0.top + 8;
    pop.style.left = left + 'px';
    pop.style.top = top + 'px';
    clearTimeout(focusTimer);
    panel.querySelectorAll('.flyer').forEach((f) => f.remove());
    depthDec.classList.remove('focus');
    instDec.classList.remove('focus');
    if (!dec) return;
    if (dec === 'point') { pointBack(g, idx, true); return; }
    const target = dec === 'depth' ? depthDec : instDec;
    // clear the output so the decode visibly arrives with the tokens
    if (!reduce) {
      if (dec === 'depth') depthDec.classList.remove('on');
      else instStage.querySelectorAll('img.layer').forEach((l) => l.classList.remove('on'));
    }
    const wasFinishing = finishing;
    finishing = false;              // let the copy fly even after "Show all"
    fly(g, target);
    finishing = wasFinishing;
    focusTimer = setTimeout(() => {
      const keep = finishing;
      finishing = false;            // bump the decoder box as it receives the tokens
      if (dec === 'depth') showDepth(true, true); else showInst(idx, true);
      finishing = keep;
    }, reduce ? 0 : FLY_MS);
  }
  trace.addEventListener('click', (e) => {
    const g = e.target.closest('.tok-group');
    if (g) focusGroup(g);
    else { pop.classList.remove('on'); trace.querySelectorAll('.tok-group.focus').forEach((x) => x.classList.remove('focus')); }
  });
  trace.addEventListener('keydown', (e) => {
    const g = e.target.closest && e.target.closest('.tok-group');
    if (g && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); focusGroup(g); }
  });

  // controls
  playBtn.addEventListener('click', () => {
    pop.classList.remove('on');
    trace.querySelectorAll('.tok-group.focus').forEach((x) => x.classList.remove('focus'));
    depthDec.classList.remove('focus');
    instDec.classList.remove('focus');
    setPaused(!paused);
  });
  $('.gv-replay').addEventListener('click', () => play(cur, curQ));
  $('.gv-skip').addEventListener('click', () => { finishing = true; setPaused(false); follow = false; });
  $('.gv-prev').addEventListener('click', () => play(cur - 1));
  $('.gv-next').addEventListener('click', () => play(cur + 1));
  $('.gv-close').addEventListener('click', () => dlg.close());
  dlg.addEventListener('click', (e) => { if (e.target === dlg) dlg.close(); });
  dlg.addEventListener('keydown', (e) => {
    if (e.target.closest('.gv-trace') && (e.key === 'Enter' || e.key === ' ')) return;
    if (e.key === 'ArrowRight') { e.preventDefault(); play(cur + 1); }
    if (e.key === 'ArrowLeft') { e.preventDefault(); play(cur - 1); }
  });
  dlg.addEventListener('close', () => {
    gen += 1;
    document.body.classList.remove('gv-open');
    const card = grid.querySelectorAll('.gal-card')[cur];
    const k = matching().indexOf(card);
    if (k >= 0 && Math.floor(k / perPage()) !== page) { page = Math.floor(k / perPage()); layout(); }
    if (card && !card.hidden) card.focus({ preventScroll: true });
  });

  function open(i) {
    document.body.classList.add('gv-open');
    if (typeof dlg.showModal === 'function') dlg.showModal(); else dlg.setAttribute('open', '');
    play(i);
  }
})();

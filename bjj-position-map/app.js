/* Jiu-Jitsu Position Map.

   Two views of my Obsidian canvases, switched with Static / Dynamic.
   Static (canvases.js, made by build_canvases.py): the canvases exactly as I drew them, with pan, zoom, search and a top / bottom filter.
   Dynamic (graph.js, made by build_graph.py): one dot per position, joined where my canvases lead from one position to another,
   with a panel listing everything I drew under that position's Top and Bottom. Nothing is invented. A solid link is a position box
   I drew inside another position's tree, a dashed link is a technique whose own name says where it goes ("Side Control To Mount").
   Colours as in Obsidian: 1 red (submissions), 2 orange (attacks), 3 yellow (transitions), 4 green (sweeps), 5 cyan (notes),
   6 purple (positions). No libraries. */
(() => {
  'use strict';
  const ALL = window.BJJ_CANVASES;
  const root = document.getElementById('v-map');
  if (!ALL || !root) return;
  const $ = (s, el) => (el || document).querySelector(s);
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const tidy = (s) => s.replace(/^#+\s*/gm, '').replace(/\*\*(.+?)\*\*/g, '$1').replace(/\[\[(.+?)\]\]/g, '$1').trim();

  root.innerHTML = `<div class="tools">
      <label class="hint st-only" for="bjj-which">Diagram</label><select id="bjj-which" class="st-only">${ALL.map((c, i) => `<option value="${i}">${esc(c.name)}</option>`).join('')}</select>
      <div class="seg" id="bjj-mode" role="group" aria-label="Chart type"><span class="hint">Chart</span><button type="button" data-m="static">Static</button><button type="button" data-m="dynamic">Dynamic</button></div>
      <div class="seg" id="bjj-side" role="group" aria-label="Which side you are on"><span class="hint">You are</span><button type="button" data-s="">Either</button><button type="button" data-s="top">On top</button><button type="button" data-s="bottom">On bottom</button></div>
      <select id="bjj-jump" class="st-only" aria-label="Jump to a position"></select>
      <input id="bjj-find" type="search" placeholder="Search" aria-label="Search the diagram" autocomplete="off"><span class="hint" id="bjj-count"></span>
      <span class="zoom"><button type="button" id="bjj-in" aria-label="Zoom in">+</button><button type="button" id="bjj-out" aria-label="Zoom out">−</button><button type="button" id="bjj-fit">Fit</button></span>
    </div>
    <div class="cvwrap" id="bjj-wrap" tabindex="0" aria-label="Diagram. Drag to move, scroll to zoom."><div class="cv" id="bjj-cv"></div></div>
    <div class="detail" id="bjj-detail" aria-live="polite"></div>
    <div class="pm" id="bjj-pm" hidden><div class="pmgrid"><div class="pmcard"><svg id="bjj-pmsvg" role="img" aria-label="Graph of positions and the links between them"></svg><div class="pmleg"></div></div><aside class="pmside" id="bjj-pside" aria-live="polite"></aside></div></div>`;
  const G = window.BJJ_GRAPH;
  const wrap = $('#bjj-wrap'), cv = $('#bjj-cv'), detail = $('#bjj-detail'), jump = $('#bjj-jump'), find = $('#bjj-find'), count = $('#bjj-count');

  let mode = 'static', cur = null, side = '', view = { x: 0, y: 0, k: 0.1 }, els = {}, paths = [], kids = {}, sel = null;

  /* ---------------------------------------------------------------- drawing */
  function load(i) {
    cur = ALL[i]; els = {}; paths = []; kids = {}; sel = null; detail.textContent = ''; find.value = ''; count.textContent = '';
    cv.replaceChildren();
    const byId = {}; cur.nodes.forEach((n) => { byId[n.i] = n; });
    const groups = cur.nodes.filter((n) => n.t === 'g'), texts = cur.nodes.filter((n) => n.t === 't');
    groups.sort((a, b) => b.w * b.h - a.w * a.h).forEach((g) => {
      const d = document.createElement('div'); d.className = 'gp' + (g.c ? ' c' + g.c : ''); place(d, g);
      d.innerHTML = `<span>${esc(tidy(g.s))}</span>`; cv.append(d); els[g.i] = d;
    });
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.innerHTML = '<defs><marker id="bjj-ar" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="12" markerHeight="12" markerUnits="userSpaceOnUse" orient="auto"><path d="M0,0L10,5L0,10z" style="fill:var(--mute);stroke:none;opacity:1"/></marker></defs>';
    cv.append(svg);
    texts.forEach((n) => { const d = document.createElement('div'); d.className = 'nd' + (n.c ? ' c' + n.c : ''); place(d, n); d.innerHTML = `<span class="tx">${esc(tidy(n.s))}</span>`; d.dataset.id = n.i; cv.append(d); els[n.i] = d; });
    const DIR = { left: [-1, 0], right: [1, 0], top: [0, -1], bottom: [0, 1] };
    const pt = (n, s) => (s === 'left' ? [n.x, n.y + n.h / 2] : s === 'right' ? [n.x + n.w, n.y + n.h / 2] : s === 'top' ? [n.x + n.w / 2, n.y] : [n.x + n.w / 2, n.y + n.h]);
    cur.edges.forEach(([f, t, fs, ts]) => {
      const a = byId[f], b = byId[t]; if (!a || !b) return;
      const [x1, y1] = pt(a, fs), [x2, y2] = pt(b, ts), d = Math.hypot(x2 - x1, y2 - y1), o = Math.min(220, Math.max(40, d / 2));
      const [dx1, dy1] = DIR[fs] || [1, 0], [dx2, dy2] = DIR[ts] || [-1, 0];
      const p = document.createElementNS('http://www.w3.org/2000/svg', 'path');
      const curve = `M${x1},${y1}C${x1 + dx1 * o},${y1 + dy1 * o} ${x2 + dx2 * o},${y2 + dy2 * o} ${x2},${y2}`; p.setAttribute('d', curve);
      p.setAttribute('marker-end', 'url(#bjj-ar)'); p.style.vectorEffect = 'non-scaling-stroke';
      svg.append(p); paths.push({ p, f, t, curve });
      (kids[f] = kids[f] || []).push(t);
    });
    jump.innerHTML = '<option value="">Jump to…</option>' + groups.map((g) => ({ g, l: tidy(g.s) })).sort((a, b) => a.l.localeCompare(b.l)).map((o) => `<option value="${o.g.i}">${esc(o.l)}</option>`).join('');
    fit(); applySide();
  }
  function place(d, n) { d.style.left = n.x + 'px'; d.style.top = n.y + 'px'; d.style.width = n.w + 'px'; d.style.height = n.h + 'px'; }

  /* ---------------------------------------------------------------- pan and zoom */
  const apply = () => { cv.style.transform = `translate(${view.x}px,${view.y}px) scale(${view.k})` };
  function fitBox(b, pad) {
    const w = wrap.clientWidth, h = wrap.clientHeight, p = pad || 40;
    view.k = Math.min((w - p * 2) / b.w, (h - p * 2) / b.h, 2.5);
    view.x = (w - b.w * view.k) / 2 - b.x * view.k; view.y = (h - b.h * view.k) / 2 - b.y * view.k; apply();
  }
  function fit() {
    const ns = cur.nodes, x0 = Math.min(...ns.map((n) => n.x)), y0 = Math.min(...ns.map((n) => n.y - (n.t === 'g' ? 50 : 0))), x1 = Math.max(...ns.map((n) => n.x + n.w)), y1 = Math.max(...ns.map((n) => n.y + n.h));
    fitBox({ x: x0, y: y0, w: x1 - x0, h: y1 - y0 });
  }
  function zoomAt(cx, cy, f) {
    const r = wrap.getBoundingClientRect(), px = cx - r.left, py = cy - r.top, k = Math.max(0.02, Math.min(3, view.k * f)), s = k / view.k;
    view.x = px - (px - view.x) * s; view.y = py - (py - view.y) * s; view.k = k; apply();
  }
  const pts = new Map(); let moved = 0, pinch = 0;
  wrap.addEventListener('pointerdown', (e) => { wrap.setPointerCapture(e.pointerId); pts.set(e.pointerId, { x: e.clientX, y: e.clientY }); moved = 0; wrap.classList.add('drag'); if (pts.size === 2) { const [a, b] = [...pts.values()]; pinch = Math.hypot(a.x - b.x, a.y - b.y); } });
  wrap.addEventListener('pointermove', (e) => {
    const p = pts.get(e.pointerId); if (!p) return;
    const dx = e.clientX - p.x, dy = e.clientY - p.y; p.x = e.clientX; p.y = e.clientY; moved += Math.abs(dx) + Math.abs(dy);
    if (pts.size === 2) { const [a, b] = [...pts.values()], d = Math.hypot(a.x - b.x, a.y - b.y); if (pinch) zoomAt((a.x + b.x) / 2, (a.y + b.y) / 2, d / pinch); pinch = d; return; }
    view.x += dx; view.y += dy; apply();
  });
  const up = (e) => { pts.delete(e.pointerId); pinch = 0; if (!pts.size) wrap.classList.remove('drag'); if (moved < 5 && e.type === 'pointerup') { const n = e.target.closest('.nd'); choose(n ? n.dataset.id : null); } };
  wrap.addEventListener('pointerup', up); wrap.addEventListener('pointercancel', up);
  wrap.addEventListener('wheel', (e) => { e.preventDefault(); zoomAt(e.clientX, e.clientY, Math.exp(-e.deltaY * 0.0015)); }, { passive: false });
  wrap.addEventListener('keydown', (e) => { const s = 60; if (e.key === 'ArrowLeft') view.x += s; else if (e.key === 'ArrowRight') view.x -= s; else if (e.key === 'ArrowUp') view.y += s; else if (e.key === 'ArrowDown') view.y -= s; else if (e.key === '+' || e.key === '=') zoomAt(wrap.getBoundingClientRect().left + wrap.clientWidth / 2, wrap.getBoundingClientRect().top + wrap.clientHeight / 2, 1.25); else if (e.key === '-') zoomAt(wrap.getBoundingClientRect().left + wrap.clientWidth / 2, wrap.getBoundingClientRect().top + wrap.clientHeight / 2, 0.8); else return; e.preventDefault(); apply(); });
  const mid = () => { const r = wrap.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; };
  $('#bjj-in').onclick = () => (mode === 'dynamic' ? pmZoom(1 / 1.4) : zoomAt(...mid(), 1.4)); $('#bjj-out').onclick = () => (mode === 'dynamic' ? pmZoom(1.4) : zoomAt(...mid(), 1 / 1.4)); $('#bjj-fit').onclick = () => (mode === 'dynamic' ? pmFit() : fit());

  /* ---------------------------------------------------------------- choosing, jumping, searching */
  function choose(id) {
    if (sel && els[sel]) els[sel].classList.remove('sel');
    sel = id; if (id && els[id]) { els[id].classList.add('sel'); detail.textContent = tidy(cur.nodes.find((n) => n.i === id).s); } else detail.textContent = '';
  }
  jump.onchange = () => { const g = cur.nodes.find((n) => n.i === jump.value); if (g) fitBox({ x: g.x, y: g.y - 50, w: g.w, h: g.h + 50 }, 20); jump.value = ''; };
  let hits = [], hitAt = 0;
  find.addEventListener('input', () => {
    if (mode === 'dynamic') { pmSearch(find.value.trim().toLowerCase()); return; }
    const q = find.value.trim().toLowerCase();
    Object.values(els).forEach((d) => d.classList.remove('hit'));
    hits = q.length < 2 ? [] : cur.nodes.filter((n) => n.t === 't' && n.s.toLowerCase().includes(q));
    hits.forEach((n) => els[n.i].classList.add('hit')); hitAt = 0;
    count.textContent = q.length < 2 ? '' : hits.length ? `${hits.length} found, Enter for next` : 'No matches';
    if (hits.length) show(hits[0]);
  });
  find.addEventListener('keydown', (e) => { if (mode === 'dynamic') { if (e.key === 'Enter') pmNext(); return; } if (e.key === 'Enter' && hits.length) { hitAt = (hitAt + 1) % hits.length; show(hits[hitAt]); } });
  function show(n) { const k = Math.max(view.k, 0.7); view.k = k; view.x = wrap.clientWidth / 2 - (n.x + n.w / 2) * k; view.y = wrap.clientHeight / 2 - (n.y + n.h / 2) * k; apply(); choose(n.i); }

  /* ---------------------------------------------------------------- top / bottom filter */
  /** Keep the boxes that follow a "Top" (or "Bottom") box, plus the box each one hangs from. Boxes of the other side are dimmed. */
  function applySide() {
    root.querySelectorAll('#bjj-side button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.s === side)));
    const all = Object.values(els), edgeEls = paths;
    if (!side) { all.forEach((d) => d.classList.remove('off')); edgeEls.forEach((e) => e.p.classList.remove('off')); return; }
    const other = side === 'top' ? 'bottom' : 'top', text = {}; cur.nodes.forEach((n) => { text[n.i] = n.s.trim().toLowerCase(); });
    const on = new Set(), stack = [];
    cur.nodes.forEach((n) => { if (text[n.i] === side) { on.add(n.i); stack.push(n.i); } });
    paths.forEach((e) => { if (text[e.t] === side) on.add(e.f); });
    while (stack.length) { const id = stack.pop(); (kids[id] || []).forEach((c) => { if (!on.has(c) && text[c] !== other) { on.add(c); stack.push(c); } }); }
    cur.nodes.forEach((n) => { if (n.t === 't') els[n.i].classList.toggle('off', !on.has(n.i)); });
    paths.forEach((e) => e.p.classList.toggle('off', !(on.has(e.f) && on.has(e.t))));
    cur.nodes.forEach((n) => { if (n.t === 'g') els[n.i].classList.add('off'); });
    cur.nodes.forEach((n) => { if (n.t === 'g') { const inside = cur.nodes.some((m) => m.t === 't' && on.has(m.i) && m.x >= n.x && m.x + m.w <= n.x + n.w && m.y >= n.y && m.y + m.h <= n.y + n.h); els[n.i].classList.toggle('off', !inside); } });
  }
  $('#bjj-side').addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) { side = b.dataset.s; applySide(); if (PM.built) { PM.role = ''; PM.alpha = 0.5; pmKick(); pmRefresh(); } } });
  $('#bjj-which').onchange = (e) => load(+e.target.value);

  /* ---------------------------------------------------------------- dynamic: position map */
  const CK = { 1: 'var(--k1)', 2: 'var(--k2)', 3: 'var(--k3)', 4: 'var(--k4)', 5: 'var(--k5)', 6: 'var(--k6)' };
  const KIND = { 1: 'Submission', 2: 'Attack', 3: 'Transition', 4: 'Sweep', 5: 'Note', 6: 'Position' };
  const colour = (c) => CK[c] || 'var(--mute)';
  const SV = 'http://www.w3.org/2000/svg';
  const pmEl = $('#bjj-pm'), psvg = $('#bjj-pmsvg'), pside = $('#bjj-pside');
  const PM = { built: false, nodes: [], links: [], byId: {}, sel: 'closed guard', role: '', q: '', hits: [], hitAt: 0, view: { x: 0, y: 0, w: 1000, h: 700 }, alpha: 0, running: false, drag: null };
  const svgn = (t, a) => { const n = document.createElementNS(SV, t); Object.entries(a || {}).forEach(([k, v]) => n.setAttribute(k, v)); return n; };
  const nOf = (p, r) => (r ? p.n[r] || 0 : p.n.top + p.n.bottom + p.n.any);
  const edgeOn = (e) => !side || !e.r.length || e.r.includes(side);
  const radius = (p) => 8 + Math.sqrt(nOf(p, side)) * 1.7;
  const lookup = {}; if (G) G.positions.forEach((p) => { lookup[p.id] = p; });
  /** Does a box, or anything under it, contain the search text? */
  const has = (t, q) => t.t.toLowerCase().includes(q) || (t.ch || []).some((c) => has(c, q));
  const posHit = (p, q) => p.name.toLowerCase().includes(q) || ['top', 'bottom', 'any'].some((r) => p[r].some((t) => has(t, q)));

  function pmBuild() {
    PM.built = true;
    PM.nodes = G.positions.map((p, i) => { const a = i / G.positions.length * Math.PI * 2; return { id: p.id, p, x: 600 * Math.cos(a), y: 420 * Math.sin(a), vx: 0, vy: 0 }; });
    PM.nodes.forEach((n) => { PM.byId[n.id] = n; });
    psvg.replaceChildren();
    const defs = svgn('defs');
    ['', 1, 2, 3, 4, 5, 6].forEach((c) => { const m = svgn('marker', { id: 'pm-a' + c, viewBox: '0 0 10 10', refX: 9, refY: 5, markerWidth: 7, markerHeight: 7, orient: 'auto' }); m.append(svgn('path', { d: 'M0,0L10,5L0,10z', style: 'fill:' + colour(c) })); defs.append(m); });
    const ge = svgn('g'), gn = svgn('g'); psvg.append(defs, ge, gn);
    PM.links = G.edges.filter((e) => PM.byId[e.a] && PM.byId[e.b]).map((e) => {
      const path = svgn('path', { class: 'pe' + (e.named ? ' named' : ''), style: `stroke:${colour(e.c)}`, 'marker-end': `url(#pm-a${e.c || ''})` });
      const t = svgn('title'); t.textContent = `${PM.byId[e.a].p.name} to ${PM.byId[e.b].p.name}: ${e.l.slice(0, 4).join('; ')}`; path.append(t); ge.append(path);
      return { e, s: PM.byId[e.a], t: PM.byId[e.b], path };
    });
    PM.nodes.forEach((n) => {
      const g = svgn('g', { class: 'pn', tabindex: 0 }); g.dataset.id = n.id; n.g = g;
      n.c = svgn('circle', { style: 'fill:var(--k6)' }); g.append(n.c);
      const t = svgn('text', { 'text-anchor': 'middle' }); t.textContent = n.p.name; n.t = t; g.append(t);
      g.addEventListener('keydown', (e) => { if (e.key === 'Enter') pmSelect(n.id); });
      gn.append(g);
    });
    PM.nodes.forEach((n) => { n.r = radius(n.p); });
    for (let i = 0; i < 300; i++) pmStep(1 - i / 300);
    pmPaint(); pmFit(); pmRefresh();
    psvg.addEventListener('pointerdown', (e) => {
      psvg.setPointerCapture(e.pointerId); const g = e.target.closest('.pn'); PM.drag = g ? { n: PM.byId[g.dataset.id], moved: 0 } : { pan: true, moved: 0 };
      PM.last = { x: e.clientX, y: e.clientY };
    });
    psvg.addEventListener('pointermove', (e) => {
      if (!PM.drag || !PM.last) return;
      const dx = e.clientX - PM.last.x, dy = e.clientY - PM.last.y; PM.last = { x: e.clientX, y: e.clientY }; PM.drag.moved += Math.abs(dx) + Math.abs(dy);
      const r = psvg.getBoundingClientRect(), k = Math.max(PM.view.w / r.width, PM.view.h / r.height);
      if (PM.drag.n) { if (PM.drag.moved < 4) return; PM.drag.n.x += dx * k; PM.drag.n.y += dy * k; PM.drag.n.vx = PM.drag.n.vy = 0; PM.alpha = Math.max(PM.alpha, 0.3); pmKick(); pmPaint(); }
      else { PM.view.x -= dx * k; PM.view.y -= dy * k; pmView(); }
    });
    const end = (e) => { if (PM.drag && PM.drag.n && PM.drag.moved < 4 && e.type === 'pointerup') pmSelect(PM.drag.n.id); PM.drag = null; PM.last = null; };
    psvg.addEventListener('pointerup', end); psvg.addEventListener('pointercancel', end);
    psvg.addEventListener('wheel', (e) => { e.preventDefault(); const r = psvg.getBoundingClientRect(), k = Math.max(PM.view.w / r.width, PM.view.h / r.height), px = PM.view.x + PM.view.w / 2 + (e.clientX - r.left - r.width / 2) * k, py = PM.view.y + PM.view.h / 2 + (e.clientY - r.top - r.height / 2) * k, f = Math.exp(e.deltaY * 0.0015); PM.view = { x: px - (px - PM.view.x) * f, y: py - (py - PM.view.y) * f, w: PM.view.w * f, h: PM.view.h * f }; pmView(); }, { passive: false });
    pmEl.querySelector('.pmleg').innerHTML = [6, 1, 2, 3, 4, 5].map((c) => `<span><i style="background:${colour(c)}"></i>${KIND[c]}</span>`).join('') + '<span>Dot size is how much I drew under that position. Solid lines are a position I drew inside another. Dashed lines are a technique whose own name says where it goes. Line colour is that technique\'s colour. Drag a dot or the background, scroll to zoom.</span>';
  }
  /** A small physics step: linked positions pull together, all positions push apart. */
  function pmStep(a) {
    const v = PM.nodes;
    for (let i = 0; i < v.length; i++) for (let j = i + 1; j < v.length; j++) {
      let dx = v[i].x - v[j].x, dy = v[i].y - v[j].y, d2 = dx * dx + dy * dy || 1; const f = 16000 / (d2 + 300) * a;
      v[i].vx += dx * f / Math.sqrt(d2); v[i].vy += dy * f / Math.sqrt(d2); v[j].vx -= dx * f / Math.sqrt(d2); v[j].vy -= dy * f / Math.sqrt(d2);
    }
    PM.links.forEach((l) => { if (!edgeOn(l.e)) return; const dx = l.t.x - l.s.x, dy = l.t.y - l.s.y, d = Math.hypot(dx, dy) || 1, f = (d - (l.e.named ? 210 : 160)) / d * 0.05 * a; l.s.vx += dx * f; l.s.vy += dy * f; l.t.vx -= dx * f; l.t.vy -= dy * f; });
    v.forEach((n) => { n.vx -= n.x * 0.006 * a; n.vy -= n.y * 0.009 * a; if (PM.drag && PM.drag.n === n) return; n.vx *= 0.6; n.vy *= 0.6; n.x += n.vx; n.y += n.vy; });
    PM.alpha *= 0.98;
  }
  function pmKick() { if (PM.running) return; PM.running = true; requestAnimationFrame(pmTick); }
  function pmTick() { if (mode !== 'dynamic') { PM.running = false; return; } for (let i = 0; i < 2; i++) pmStep(Math.max(PM.alpha, 0.05)); pmPaint(); if (PM.alpha > 0.01 || PM.drag) requestAnimationFrame(pmTick); else PM.running = false; }
  function pmPaint() {
    PM.links.forEach((l) => {
      const dx = l.t.x - l.s.x, dy = l.t.y - l.s.y, d = Math.hypot(dx, dy) || 1, ux = dx / d, uy = dy / d, sx = l.s.x + ux * (l.s.r + 2), sy = l.s.y + uy * (l.s.r + 2), tx = l.t.x - ux * (l.t.r + 6), ty = l.t.y - uy * (l.t.r + 6);
      const k = (l.s.id < l.t.id ? 1 : -1) * d * 0.14, mx = (sx + tx) / 2 - uy * k, my = (sy + ty) / 2 + ux * k;
      l.path.setAttribute('d', `M${sx},${sy}Q${mx},${my} ${tx},${ty}`);
    });
    PM.nodes.forEach((n) => { n.g.setAttribute('transform', `translate(${n.x},${n.y})`); });
  }
  const pmView = () => psvg.setAttribute('viewBox', `${PM.view.x} ${PM.view.y} ${PM.view.w} ${PM.view.h}`);
  function pmFit() { const xs = PM.nodes.map((n) => n.x), ys = PM.nodes.map((n) => n.y), x0 = Math.min(...xs) - 90, x1 = Math.max(...xs) + 90, y0 = Math.min(...ys) - 60, y1 = Math.max(...ys) + 70; PM.view = { x: x0, y: y0, w: x1 - x0, h: y1 - y0 }; pmView(); }
  function pmZoom(f) { const v = PM.view, cx = v.x + v.w / 2, cy = v.y + v.h / 2; PM.view = { x: cx - v.w * f / 2, y: cy - v.h * f / 2, w: v.w * f, h: v.h * f }; pmView(); }
  /** Redraw what depends on the side filter, the selection and the search. */
  function pmRefresh() {
    if (!PM.built) return;
    PM.nodes.forEach((n) => { n.r = radius(n.p); n.c.setAttribute('r', n.r); n.t.setAttribute('dy', n.r + 14); });
    const vis = new Set(), near = new Set([PM.sel]);
    PM.links.forEach((l) => { const on = edgeOn(l.e), hot = l.s.id === PM.sel || l.t.id === PM.sel; if (on) { vis.add(l.s.id); vis.add(l.t.id); } if (on && hot) { near.add(l.s.id); near.add(l.t.id); } l.path.classList.toggle('off', !on); l.path.classList.toggle('dim', on && !hot); l.path.classList.toggle('hot', on && hot); });
    PM.nodes.forEach((n) => { n.g.classList.toggle('sel', n.id === PM.sel); n.g.classList.toggle('dim', !near.has(n.id)); n.g.classList.toggle('hit', PM.hits.includes(n.id)); n.g.classList.toggle('nolink', !vis.has(n.id) && !!side); });
    pmPaint(); pmPanel();
  }
  function pmSelect(id, role) { PM.sel = id; if (role) PM.role = role; else PM.role = ''; pmRefresh(); pside.scrollTop = 0; }
  function pmSearch(q) {
    PM.q = q.length < 2 ? '' : q; PM.hits = PM.q ? PM.nodes.filter((n) => posHit(n.p, PM.q)).map((n) => n.id) : []; PM.hitAt = 0;
    count.textContent = !PM.q ? '' : PM.hits.length ? `${PM.hits.length} position${PM.hits.length > 1 ? 's' : ''}, Enter for next` : 'No matches';
    if (PM.hits.length) pmSelect(PM.hits[0]); else pmRefresh();
  }
  function pmNext() { if (PM.hits.length) { PM.hitAt = (PM.hitAt + 1) % PM.hits.length; pmSelect(PM.hits[PM.hitAt]); } }

  function treeHtml(list, q, depth) {
    depth = depth || 0;
    return '<ul class="tl">' + list.map((t) => {
      const m = q && t.t.toLowerCase().includes(q), name = q && m ? t.t.replace(new RegExp('(' + q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + ')', 'i'), '\u0001$1\u0002') : t.t;
      const label = `<i class="dot" style="background:${colour(t.c)}" title="${KIND[t.c] || ''}"></i>` + (t.to ? `<button type="button" class="chip" data-p="${esc(t.to)}">${esc(t.t)} →</button>` : `<span class="nm${t.ref ? ' ref' : ''}">${esc(name).replace('\u0001', '<mark>').replace('\u0002', '</mark>')}${t.ref ? ' (see also)' : ''}</span>`) + (t.go && lookup[t.go] ? `<button type="button" class="chip to" data-p="${esc(t.go)}">→ ${esc(lookup[t.go].name)}</button>` : '');
      const kids = t.ch || [];
      return kids.length ? `<li><details${(q && has(t, q)) || depth === 0 ? ' open' : ''}><summary>${label}<span class="hint mono">${kids.length}</span></summary>${treeHtml(kids, q, depth + 1)}</details></li>` : `<li><div class="leaf">${label}</div></li>`;
    }).join('') + '</ul>';
  }
  function pmPanel() {
    const p = lookup[PM.sel]; if (!p) return;
    const roles = ['top', 'bottom'].concat(p.n.any ? ['any'] : []);
    let role = PM.role && roles.includes(PM.role) ? PM.role : (side && roles.includes(side) ? side : (p.n.top >= p.n.bottom ? 'top' : 'bottom'));
    if (!side && PM.role) role = PM.role;
    PM.role = role;
    const word = side === 'top' ? ' from the top' : side === 'bottom' ? ' from the bottom' : '';
    const out = PM.links.filter((l) => l.s.id === PM.sel && edgeOn(l.e)), inn = PM.links.filter((l) => l.t.id === PM.sel && edgeOn(l.e));
    const chip = (id) => `<button type="button" class="chip" data-p="${esc(id)}"><i class="dot" style="background:var(--k6)"></i>${esc(lookup[id].name)}</button>`;
    const label = (r) => ({ top: 'Top', bottom: 'Bottom', any: 'General' }[r]);
    pside.innerHTML = `<h2>${esc(p.name)}</h2><p class="meta">${nOf(p)} boxes drawn · ${p.n.top} top · ${p.n.bottom} bottom</p>
      <h3>From here you can go${word}</h3>
      ${out.length ? `<ul class="outlist">${out.map((l) => `<li><span class="row">${chip(l.e.b)}<span class="tagbox">${l.e.named ? 'in a technique name' : 'drawn link'}</span></span><span class="lbl"><i class="dot" style="background:${colour(l.e.c)}"></i> ${esc(l.e.l.slice(0, 3).join('; '))}</span></li>`).join('')}</ul>` : '<p class="hint">Nothing drawn leads out from here' + word + '.</p>'}
      <h3>You arrive from</h3>${inn.length ? `<div class="chips">${inn.map((l) => chip(l.e.a)).join('')}</div>` : '<p class="hint">Nothing drawn leads here yet.</p>'}
      <div class="rtabs" role="group" aria-label="Side">${roles.map((r) => `<button type="button" data-r="${r}" aria-pressed="${r === role}">${label(r)}<span class="n">${p.n[r]}</span></button>`).join('')}</div>
      ${p[role].length ? treeHtml(p[role], PM.q) : '<p class="hint">Nothing drawn on this side yet.</p>'}`;
  }
  pside.addEventListener('click', (e) => {
    const c = e.target.closest('[data-p]'); if (c) { pmSelect(c.dataset.p); return; }
    const r = e.target.closest('[data-r]'); if (r) { PM.role = r.dataset.r; pmPanel(); }
  });

  /* ---------------------------------------------------------------- switching views */
  function setMode(m) {
    if (m === mode) return; mode = m;
    root.querySelectorAll('#bjj-mode button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.m === mode)));
    const dyn = mode === 'dynamic';
    wrap.hidden = detail.hidden = dyn; pmEl.hidden = !dyn;
    root.querySelectorAll('.st-only').forEach((x) => { x.hidden = dyn; });
    find.value = ''; count.textContent = ''; PM.q = ''; PM.hits = [];
    if (dyn) { if (!PM.built) pmBuild(); else { pmRefresh(); } PM.alpha = 0.3; pmKick(); } else { fit(); }
  }
  root.querySelectorAll('#bjj-mode button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.m === mode)));
  $('#bjj-mode').addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) setMode(b.dataset.m); });
  function pmRefreshIfBuilt() { if (PM.built) pmRefresh(); }
  window.addEventListener('resize', () => { if (cur && mode === 'static') apply(); });
  load(0);
})();

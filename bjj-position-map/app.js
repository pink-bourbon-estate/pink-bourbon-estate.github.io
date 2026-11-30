/* Jiu-Jitsu Position Map.

   canvases.js (made by build_canvases.py) holds my Obsidian canvases: boxes with a position, size, colour and text, groups,
   and arrows between boxes. This file draws them as they are, with drag to pan, scroll or pinch to zoom, search, and a
   top / bottom filter. Nothing is interpreted except the filter, which follows the arrows out of every box that just says
   "Top" or "Bottom". Colours as in Obsidian: 1 red (submissions), 2 orange (attacks), 3 yellow (transitions),
   4 green (sweeps), 5 cyan (notes), 6 purple (positions). No libraries. */
(() => {
  'use strict';
  const ALL = window.BJJ_CANVASES;
  const root = document.getElementById('v-map');
  if (!ALL || !root) return;
  const $ = (s, el) => (el || document).querySelector(s);
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const tidy = (s) => s.replace(/^#+\s*/gm, '').replace(/\*\*(.+?)\*\*/g, '$1').replace(/\[\[(.+?)\]\]/g, '$1').trim();

  root.innerHTML = `<div class="tools">
      <label class="hint" for="bjj-which">Diagram</label><select id="bjj-which">${ALL.map((c, i) => `<option value="${i}">${esc(c.name)}</option>`).join('')}</select>
      <div class="seg" role="group" aria-label="Which side you are on"><span class="hint">You are</span><button type="button" data-s="">Either</button><button type="button" data-s="top">On top</button><button type="button" data-s="bottom">On bottom</button></div>
      <select id="bjj-jump" aria-label="Jump to a position"></select>
      <input id="bjj-find" type="search" placeholder="Search" aria-label="Search the diagram" autocomplete="off"><span class="hint" id="bjj-count"></span>
      <span class="zoom"><button type="button" id="bjj-in" aria-label="Zoom in">+</button><button type="button" id="bjj-out" aria-label="Zoom out">−</button><button type="button" id="bjj-fit">Fit</button></span>
    </div>
    <div class="cvwrap" id="bjj-wrap" tabindex="0" aria-label="Diagram. Drag to move, scroll to zoom."><div class="cv" id="bjj-cv"></div></div>
    <div class="detail" id="bjj-detail" aria-live="polite"></div>`;
  const wrap = $('#bjj-wrap'), cv = $('#bjj-cv'), detail = $('#bjj-detail'), jump = $('#bjj-jump'), find = $('#bjj-find'), count = $('#bjj-count');

  let cur = null, side = '', view = { x: 0, y: 0, k: 0.1 }, els = {}, paths = [], kids = {}, sel = null;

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
    texts.forEach((n) => { const d = document.createElement('div'); d.className = 'nd' + (n.c ? ' c' + n.c : ''); place(d, n); d.textContent = tidy(n.s); d.dataset.id = n.i; cv.append(d); els[n.i] = d; });
    const DIR = { left: [-1, 0], right: [1, 0], top: [0, -1], bottom: [0, 1] };
    const pt = (n, s) => (s === 'left' ? [n.x, n.y + n.h / 2] : s === 'right' ? [n.x + n.w, n.y + n.h / 2] : s === 'top' ? [n.x + n.w / 2, n.y] : [n.x + n.w / 2, n.y + n.h]);
    cur.edges.forEach(([f, t, fs, ts]) => {
      const a = byId[f], b = byId[t]; if (!a || !b) return;
      const [x1, y1] = pt(a, fs), [x2, y2] = pt(b, ts), d = Math.hypot(x2 - x1, y2 - y1), o = Math.min(220, Math.max(40, d / 2));
      const [dx1, dy1] = DIR[fs] || [1, 0], [dx2, dy2] = DIR[ts] || [-1, 0];
      const p = document.createElementNS('http://www.w3.org/2000/svg', 'path');
      p.setAttribute('d', `M${x1},${y1}C${x1 + dx1 * o},${y1 + dy1 * o} ${x2 + dx2 * o},${y2 + dy2 * o} ${x2},${y2}`);
      p.setAttribute('marker-end', 'url(#bjj-ar)'); p.style.vectorEffect = 'non-scaling-stroke';
      svg.append(p); paths.push({ p, f, t });
      (kids[f] = kids[f] || []).push(t);
    });
    jump.innerHTML = '<option value="">Jump to…</option>' + groups.map((g) => ({ g, l: tidy(g.s) })).sort((a, b) => a.l.localeCompare(b.l)).map((o) => `<option value="${o.g.i}">${esc(o.l)}</option>`).join('');
    fit(); applySide();
  }
  function place(d, n) { d.style.left = n.x + 'px'; d.style.top = n.y + 'px'; d.style.width = n.w + 'px'; d.style.height = n.h + 'px'; }

  /* ---------------------------------------------------------------- pan and zoom */
  const apply = () => { cv.style.transform = `translate(${view.x}px,${view.y}px) scale(${view.k})`; };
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
  $('#bjj-in').onclick = () => zoomAt(...mid(), 1.4); $('#bjj-out').onclick = () => zoomAt(...mid(), 1 / 1.4); $('#bjj-fit').onclick = fit;

  /* ---------------------------------------------------------------- choosing, jumping, searching */
  function choose(id) {
    if (sel && els[sel]) els[sel].classList.remove('sel');
    sel = id; if (id && els[id]) { els[id].classList.add('sel'); detail.textContent = tidy(cur.nodes.find((n) => n.i === id).s); } else detail.textContent = '';
  }
  jump.onchange = () => { const g = cur.nodes.find((n) => n.i === jump.value); if (g) fitBox({ x: g.x, y: g.y - 50, w: g.w, h: g.h + 50 }, 20); jump.value = ''; };
  let hits = [], hitAt = 0;
  find.addEventListener('input', () => {
    const q = find.value.trim().toLowerCase();
    Object.values(els).forEach((d) => d.classList.remove('hit'));
    hits = q.length < 2 ? [] : cur.nodes.filter((n) => n.t === 't' && n.s.toLowerCase().includes(q));
    hits.forEach((n) => els[n.i].classList.add('hit')); hitAt = 0;
    count.textContent = q.length < 2 ? '' : hits.length ? `${hits.length} found, Enter for next` : 'No matches';
    if (hits.length) show(hits[0]);
  });
  find.addEventListener('keydown', (e) => { if (e.key === 'Enter' && hits.length) { hitAt = (hitAt + 1) % hits.length; show(hits[hitAt]); } });
  function show(n) { const k = Math.max(view.k, 0.7); view.k = k; view.x = wrap.clientWidth / 2 - (n.x + n.w / 2) * k; view.y = wrap.clientHeight / 2 - (n.y + n.h / 2) * k; apply(); choose(n.i); }

  /* ---------------------------------------------------------------- top / bottom filter */
  /** Keep the boxes that follow a "Top" (or "Bottom") box, plus the box each one hangs from. Boxes of the other side are dimmed. */
  function applySide() {
    root.querySelectorAll('.seg button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.s === side)));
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
  root.querySelector('.seg').addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) { side = b.dataset.s; applySide(); } });
  $('#bjj-which').onchange = (e) => load(+e.target.value);
  window.addEventListener('resize', () => { if (cur) apply(); });
  load(0);
})();

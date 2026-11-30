/* Jiu-Jitsu Position Map.

   The data is in data.js (made by build_data.py from my Obsidian canvases). It has:
     positions  name, family, how dominant it is (lvl), and the techniques on each side: roles.top / roles.bottom / roles.any.
                A technique is { n: name, k: kind, a: closed-guard hip angle, ref: 1 if it was a "see also", ch: variations }.
     edges      transitions between positions: a -> b, with labels, which side you are on (roles), and src:
                "yours" (drawn in my canvases) or "suggested" (added from general knowledge).
   Five views share one state object S: Map, Position, Game plan, Coverage and Principles. shell.js turns the five
   <div data-pbe-tab> blocks of index.html into tabs and adds the standard Sources / My Data / Example Data / FAQ tabs.
   No libraries. The map layout is a small force simulation written here. Saved game plans live in this browser only. */
(() => {
  'use strict';
  const D = window.BJJ_DATA;
  if (!D) return;
  const $ = (s, el) => (el || document).querySelector(s);
  const $$ = (s, el) => [...(el || document).querySelectorAll(s)];
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const norm = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

  /* ------------------------------------------------------------ data lookups */
  const P = {}; D.positions.forEach((p) => { P[p.name] = p; });
  const E = D.edges;
  const out = {}, inn = {};
  D.positions.forEach((p) => { out[p.name] = []; inn[p.name] = []; });
  E.forEach((e) => { out[e.a].push(e); inn[e.b].push(e); });

  const KINDS = { sub: 'Submissions and attacks', sweep: 'Sweeps', trans: 'Transitions', pass: 'Passing', escape: 'Escapes', defence: 'Defences and counters', tech: 'Other techniques', note: 'Notes and concepts' };
  const KORDER = ['sub', 'sweep', 'trans', 'pass', 'escape', 'defence', 'tech', 'note'];
  const ETYPE = { sub: 'Submission', sweep: 'Sweep', pass: 'Pass', trans: 'Transition', escape: 'Escape' };
  const PLURAL = { sub: 'Submissions', sweep: 'Sweeps', pass: 'Passes', trans: 'Transitions', escape: 'Escapes' };
  const FAMCOL = { Guard: 'var(--f-guard)', Dominant: 'var(--f-dom)', Neutral: 'var(--f-neutral)', Passing: 'var(--f-pass)', Submission: 'var(--f-sub)', Technique: 'var(--f-neutral)' };
  const FAMLABEL = { Guard: 'Guard', Dominant: 'Dominant position', Neutral: 'Neutral or scramble', Passing: 'Passing', Submission: 'Submission', Technique: 'Technique' };

  /** What "top" and "bottom" mean in each kind of position. */
  function roleLabel(p, r) {
    if (r === 'any') return 'General';
    if (p.fam === 'Guard') return r === 'top' ? 'Top: passing' : 'Bottom: playing guard';
    if (p.fam === 'Submission' || p.fam === 'Technique' || p.name === 'Standing') return r === 'top' ? 'Attacking' : 'Defending';
    return r === 'top' ? 'Top: controlling' : 'Bottom: escaping';
  }
  /** Number of techniques on a position (notes are not counted). */
  const count = (p, r) => Object.entries(p.cnt[r] || {}).reduce((n, [k, v]) => n + (k === 'note' ? 0 : v), 0);
  const total = (p) => count(p, 'top') + count(p, 'bottom') + count(p, 'any');
  const techniques = D.positions.reduce((n, p) => n + total(p), 0);
  const yours = E.filter((e) => e.src === 'yours').length;
  const KSHORT = { sub: 'Submission', sweep: 'Sweep', pass: 'Pass', trans: 'Transition', escape: 'Escape' };
  /** The techniques that take you along a transition: the ones in my notes, then any older one-line labels.
      m.u means the name does not say where it ends, so the destination is where that kind of move usually ends. */
  function movesOf(e, side) {
    const list = (e.moves || []).filter((m) => !side || side === 'both' || m.r === 'any' || m.r === side);
    const have = new Set(list.map((m) => norm(m.n)));
    (e.labels || []).forEach((l) => { if (!have.has(norm(l)) && (!e.moves || !e.moves.length)) list.push({ n: l, k: e.t || 'trans', r: 'any' }); });
    return list;
  }
  const moveHtml = (m) => `<li><i class="dot k k-${m.k === 'trans' ? 'trans' : m.k}" title="${KSHORT[m.k] || ''}"></i><span>${esc(m.n)}</span>${m.u ? '<span class="tagbox" title="The name does not say where it ends. This is where this kind of move usually ends.">usually</span>' : ''}</li>`;

  /* ------------------------------------------------------------ state and navigation */
  const S = { view: 'map', pos: 'Closed Guard', role: 'bottom', sel: 'Closed Guard', filter: '', side: 'both', showSug: true, showSub: false, showTech: false, plan: [{ pos: 'Closed Guard' }] };
  const VIEW_ID = { map: 'map', position: 'position', routes: 'game-plan', coverage: 'coverage', principles: 'principles' };
  const ID_VIEW = Object.fromEntries(Object.entries(VIEW_ID).map(([k, v]) => [v, k]));
  const el = { map: $('#v-map'), position: $('#v-position'), routes: $('#v-routes'), coverage: $('#v-coverage'), principles: $('#v-principles') };

  /** Open a view (and optionally a position and side). shell.js shows the tab when the address hash changes. */
  function go(view, pos, role) {
    if (pos) S.pos = pos;
    if (role) S.role = role;
    S.view = view;
    renderView(view);
    if (location.hash.slice(1) !== VIEW_ID[view]) location.hash = '#' + VIEW_ID[view];
    window.scrollTo({ top: 0 });
  }
  function renderView(v) {
    if (v === 'position') renderPosition();
    else if (v === 'routes') renderRoutes();
    else if (v === 'coverage') renderCoverage();
    else if (v === 'principles') renderPrinciples();
    else if (v === 'map') { refreshMap(); }
  }
  window.addEventListener('hashchange', () => { const v = ID_VIEW[location.hash.slice(1)]; if (v) { S.view = v; renderView(v); } });

  /* ------------------------------------------------------------ search box, shown at the top of each view */
  const INDEX = [];
  D.positions.forEach((p) => ['top', 'bottom', 'any'].forEach((r) => {
    (function walk(list) { list.forEach((t) => { if (!t.ref && t.k !== 'note') INDEX.push({ n: t.n, k: t.k, pos: p.name, role: r }); if (t.ch) walk(t.ch); }); })(p.roles[r]);
  }));
  /** A tools row with a search field. `extra` is any other controls to put in the row. */
  function toolsRow(extra) {
    const row = document.createElement('div'); row.className = 'tools';
    row.innerHTML = '<span class="extra"></span><div class="find"><input type="search" placeholder="Search all techniques" aria-label="Search all techniques" autocomplete="off"><div class="results" hidden></div></div>';
    if (extra) $('.extra', row).replaceWith(...extra); else $('.extra', row).remove();
    const input = $('input', row), box = $('.results', row);
    input.addEventListener('input', () => {
      const q = input.value.trim().toLowerCase();
      if (q.length < 2) { box.hidden = true; return; }
      const hits = INDEX.filter((t) => t.n.toLowerCase().includes(q)).slice(0, 40);
      const posHits = D.positions.filter((p) => p.name.toLowerCase().includes(q));
      box.innerHTML = posHits.map((p) => `<button type="button" data-p="${esc(p.name)}"><b>${esc(p.name)}</b><small>Position · ${FAMLABEL[p.fam]}</small></button>`).join('')
        + hits.map((t, i) => `<button type="button" data-i="${INDEX.indexOf(t)}"><span class="row" style="gap:6px"><i class="dot k k-${t.k}"></i>${esc(t.n)}</span><small>${esc(t.pos)} · ${roleLabel(P[t.pos], t.role)}</small></button>`).join('')
        || '<p class="hint" style="padding:10px 12px;margin:0">No matches.</p>';
      box.hidden = false;
    });
    box.addEventListener('click', (e) => {
      const b = e.target.closest('button'); if (!b) return;
      if (b.dataset.p) { S.filter = ''; go('position', b.dataset.p, 'bottom'); } else { const t = INDEX[b.dataset.i]; S.filter = t.n; go('position', t.pos, t.role); }
      box.hidden = true; input.value = '';
    });
    input.addEventListener('keydown', (e) => { if (e.key === 'Escape') { box.hidden = true; input.blur(); } });
    document.addEventListener('click', (e) => { if (!row.contains(e.target)) box.hidden = true; });
    return row;
  }

  /* ------------------------------------------------------------ MAP */
  const W = 1100, H = 720, SVGNS = 'http://www.w3.org/2000/svg';
  const svgEl = (tag, attrs) => { const n = document.createElementNS(SVGNS, tag); Object.entries(attrs || {}).forEach(([k, v]) => n.setAttribute(k, v)); return n; };
  let svg, gEdges, gTech, gNodes, nodes = [], links = [], layoutKey = null, layoutPos = {}, base = { x: 0, y: 0, w: W, h: H }, view = { x: 0, y: 0, w: W, h: H };
  let mapBuilt = false;

  /** Does this transition show with the current filters? (suggested on/off, and which side you are on) */
  const edgeOK = (e) => (S.showSug || e.src === 'yours') && (S.side === 'both' || !e.roles.length || e.roles.includes(S.side)) && (S.side === 'both' || !e.moves || movesOf(e, S.side).length > 0);
  const showNode = (p) => S.showSub || (p.fam !== 'Submission' && p.fam !== 'Technique');
  const radius = (p) => Math.max(9, Math.min(30, 6 + Math.sqrt(total(p)) * 1.9));

  /** Place the positions with a small force simulation: nodes push apart, linked nodes pull together,
      and each is drawn towards a column set by how dominant the position is (guards left, back control right). */
  function layout() {
    const key = S.showSub ? 's' : 'n'; if (layoutKey === key) return;
    const band = { Guard: 0.35, Dominant: 0.6, Neutral: 0.5, Passing: 0.5, Submission: 0.85, Technique: 0.85 };
    const ps = D.positions.filter(showNode), idx = {};
    const ns = ps.map((p, i) => { idx[p.name] = i; return { p, r: radius(p), x: 60 + p.lvl / 5 * (W - 120), y: H * (band[p.fam] || 0.5) + ((i * 97) % 140 - 70), vx: 0, vy: 0 }; });
    const es = E.filter((e) => idx[e.a] != null && idx[e.b] != null);
    const span = S.showSub ? 5 : 4, N = 420;
    for (let it = 0; it < N; it++) {
      const cool = 1 - it / N;
      for (let i = 0; i < ns.length; i++) for (let j = i + 1; j < ns.length; j++) {
        const a = ns[i], b = ns[j]; let dx = a.x - b.x, dy = a.y - b.y; let d2 = dx * dx + dy * dy || 0.01; const d = Math.sqrt(d2);
        let f = 420 / d2; const gap = a.r + b.r + 26; if (d < gap) f += (gap - d) * 0.06;
        dx /= d; dy /= d; a.vx += dx * f * d; a.vy += dy * f * d; b.vx -= dx * f * d; b.vy -= dy * f * d;
      }
      es.forEach((e) => { const a = ns[idx[e.a]], b = ns[idx[e.b]]; const dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy) || 0.01; const you = e.src === 'yours'; const f = (d - (you ? 70 : 110)) * (you ? 0.02 : 0.004); a.vx += dx / d * f; a.vy += dy / d * f; b.vx -= dx / d * f; b.vy -= dy / d * f; });
      ns.forEach((n) => { n.vx += (60 + n.p.lvl / span * (W - 120) - n.x) * 0.06; n.vy += (H * (band[n.p.fam] || 0.5) - n.y) * 0.025; n.x += n.vx * 0.5 * cool; n.y += n.vy * 0.5 * cool; n.vx *= 0.5; n.vy *= 0.5; });
    }
    layoutPos = {}; ns.forEach((n) => { layoutPos[n.p.name] = { x: n.x, y: n.y }; }); layoutKey = key;
  }

  function buildMapShell() {
    const sideBtn = (v, label) => `<button type="button" data-s="${v}" aria-pressed="${S.side === v}">${label}</button>`;
    const first = document.createElement('div'); first.className = 'seg'; first.setAttribute('role', 'group'); first.setAttribute('aria-label', 'Which side you are on');
    first.innerHTML = '<span class="hint">You are</span>' + sideBtn('both', 'Either') + sideBtn('top', 'On top') + sideBtn('bottom', 'On bottom');
    const sw = (id, label, on) => { const l = document.createElement('label'); l.className = 'hint'; l.style.cssText = 'display:inline-flex;gap:6px;align-items:center;cursor:pointer'; l.innerHTML = `<input type="checkbox" id="${id}" ${on ? 'checked' : ''}> ${label}`; return l; };
    const tools = toolsRow([first, sw('bjj-sug', 'Suggested links', true), sw('bjj-sub', 'Submissions', false), sw('bjj-tech', 'Techniques on every link', false), Object.assign(document.createElement('span'), { className: 'hint', id: 'bjj-hint' })]);
    el.map.append(tools);
    const grid = document.createElement('div'); grid.className = 'mapgrid';
    grid.innerHTML = '<div class="mapcard"><svg class="map" role="img" aria-label="Graph of positions and the transitions between them"></svg><div class="legend"></div></div><aside class="side" id="bjj-side" aria-live="polite"></aside>';
    el.map.append(grid);
    $('.legend', grid).innerHTML = ['Guard', 'Dominant', 'Neutral', 'Passing', 'Submission'].map((f) => `<span><i style="background:${FAMCOL[f]}"></i>${FAMLABEL[f]}</span>`).join('') + '<span>Dot size is how many techniques are mapped. Solid lines are my own links, dashed are suggested. Drag a dot, drag the background to pan, scroll to zoom, double-click to open.</span>';
    svg = $('svg.map', grid);
    first.addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) { S.side = b.dataset.s; refreshMap(); } });
    $('#bjj-sug').addEventListener('change', (e) => { S.showSug = e.target.checked; refreshMap(); });
    $('#bjj-sub').addEventListener('change', (e) => { S.showSub = e.target.checked; refreshMap(); });
    $('#bjj-tech').addEventListener('change', (e) => { S.showTech = e.target.checked; buildTech(); positionMap(); highlight(); });
    attachPanZoom();
    el.map.addEventListener('click', (e) => {
      const c = e.target.closest('[data-pos]'); if (c) { const n = c.dataset.pos; if (!showNode(P[n])) { S.showSub = true; $('#bjj-sub').checked = true; S.sel = n; refreshMap(); } else selectNode(n); return; }
      const o = e.target.closest('[data-open]'); if (o) { go('position', o.dataset.open); return; }
      const r = e.target.closest('[data-openrole]'); if (r) { go('position', r.dataset.openrole, S.side); }
    });
    mapBuilt = true;
  }
  function refreshMap() {
    if (!mapBuilt) buildMapShell();
    $$('.seg button', el.map).forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.s === S.side)));
    $('#bjj-hint').textContent = S.side === 'both' ? '' : S.side === 'top' ? 'Showing moves you make from the top.' : 'Showing moves you make from the bottom.';
    layout(); drawMap(); renderSide();
  }
  function drawMap() {
    svg.replaceChildren();
    const defs = svgEl('defs');
    [['bjj-arr', 'var(--mute)'], ['bjj-arrh', 'var(--ink)']].forEach(([id, c]) => { const m = svgEl('marker', { id, viewBox: '0 0 10 10', refX: 9, refY: 5, markerWidth: 6, markerHeight: 6, orient: 'auto-start-reverse' }); m.append(svgEl('path', { d: 'M0,0L10,5L0,10z', style: 'fill:' + c })); defs.append(m); });
    gEdges = svgEl('g'); gTech = svgEl('g'); gNodes = svgEl('g'); svg.append(defs, gEdges, gTech, gNodes);
    nodes = D.positions.filter(showNode).map((p) => ({ id: p.name, p, r: radius(p), x: layoutPos[p.name].x, y: layoutPos[p.name].y }));
    const idx = Object.fromEntries(nodes.map((n) => [n.id, n]));
    links = E.filter((e) => idx[e.a] && idx[e.b] && edgeOK(e)).map((e) => ({ s: idx[e.a], t: idx[e.b], e, path: svgEl('path', { class: 'edge' + (e.src === 'yours' ? '' : ' sug'), 'marker-end': 'url(#bjj-arr)' }) }));
    links.forEach((l) => { const t = svgEl('title'); t.textContent = `${l.e.a} to ${l.e.b}: ${movesOf(l.e, S.side).slice(0, 6).map((m) => m.n).join('; ') || ETYPE[l.e.t]} (${l.e.src === 'yours' ? 'my link' : 'suggested'})`; l.path.append(t); gEdges.append(l.path); });
    nodes.forEach((n) => {
      const g = svgEl('g', { class: 'node', tabindex: 0 }); g.dataset.id = n.id; n.g = g;
      g.append(svgEl('circle', { r: n.r, style: 'fill:' + FAMCOL[n.p.fam] }));
      const t = svgEl('text', { 'text-anchor': 'middle', dy: n.r + 13 }); t.textContent = n.id; g.append(t);
      const tt = svgEl('title'); tt.textContent = `${n.id} (${total(n.p)} techniques)`; g.append(tt);
      g.addEventListener('keydown', (ev) => { if (ev.key === 'Enter') selectNode(n.id); });
      gNodes.append(g);
    });
    const xs = nodes.map((n) => n.x), ys = nodes.map((n) => n.y);
    const x0 = Math.min(...xs) - 70, x1 = Math.max(...xs) + 70, y0 = Math.min(...ys) - 50, y1 = Math.max(...ys) + 50;
    base = { x: x0, y: y0, w: x1 - x0, h: y1 - y0 }; view = { ...base }; setView();
    if (!idx[S.sel]) S.sel = 'Closed Guard';
    buildTech(); positionMap(); highlight();
  }
  /** Set curved arrows and node positions from the node coordinates. */
  function positionMap() {
    links.forEach((l) => {
      const dx = l.t.x - l.s.x, dy = l.t.y - l.s.y, d = Math.hypot(dx, dy) || 1, ux = dx / d, uy = dy / d;
      const sx = l.s.x + ux * (l.s.r + 2), sy = l.s.y + uy * (l.s.r + 2), tx = l.t.x - ux * (l.t.r + 5), ty = l.t.y - uy * (l.t.r + 5);
      const k = (l.s.id < l.t.id ? 1 : -1) * d * 0.16, mx = (sx + tx) / 2 - uy * k, my = (sy + ty) / 2 + ux * k;
      l.path.setAttribute('d', `M${sx},${sy}Q${mx},${my} ${tx},${ty}`);
    });
    nodes.forEach((n) => n.g.setAttribute('transform', `translate(${n.x},${n.y})`));
    placeTech();
  }
  /** Technique dots between two positions: position, then one dot per sweep / pass / transition / submission, then the next position.
      They show for the selected position, or on every link when "Techniques on every link" is ticked. */
  function buildTech() {
    gTech.replaceChildren();
    links.forEach((l) => {
      l.tech = null; l.path.style.display = '';
      if (!(S.showTech || l.s.id === S.sel || l.t.id === S.sel)) return;
      let ms = movesOf(l.e, S.side);
      if (!ms.length && l.e.labels.length) ms = [{ n: l.e.labels[0], k: l.e.t || 'trans', r: 'any' }];
      if (!ms.length) return;
      l.path.style.display = 'none';
      const showText = ms.length <= 5 && !S.showTech;
      l.tech = ms.map((m, i) => {
        const g = svgEl('g', { class: 'tech k-' + m.k });
        const a = svgEl('path', { class: 'tl' }), b = svgEl('path', { class: 'tl', 'marker-end': 'url(#bjj-arr)' });
        const c = svgEl('circle', { r: S.showTech ? 3.5 : 5 });
        const tt = svgEl('title'); tt.textContent = `${l.e.a} → ${m.n} → ${l.e.b}${m.u ? ' (usually ends here)' : ''}`; c.append(tt);
        g.append(a, b, c);
        let txt = null;
        if (showText) { txt = svgEl('text', { class: 'tlabel', dy: 3 }); txt.textContent = m.n.length > 30 ? m.n.slice(0, 29) + '…' : m.n; g.append(txt); }
        gTech.append(g);
        return { g, a, b, c, txt, i, n: ms.length };
      });
    });
  }
  function placeTech() {
    links.forEach((l) => {
      if (!l.tech) return;
      const dx = l.t.x - l.s.x, dy = l.t.y - l.s.y, d = Math.hypot(dx, dy) || 1, ux = dx / d, uy = dy / d, vx = -uy, vy = ux;
      const n = l.tech.length, gap = n <= 5 ? 22 : n <= 12 ? 12 : 8;
      l.tech.forEach((t) => {
        const off = (t.i - (n - 1) / 2) * gap, along = n > 5 ? (t.i % 2 ? 0.58 : 0.42) : 0.5;
        const x = l.s.x + dx * along + vx * off, y = l.s.y + dy * along + vy * off;
        const trim = (nd, px, py, extra) => { const ex = px - nd.x, ey = py - nd.y, el_ = Math.hypot(ex, ey) || 1; return [nd.x + ex / el_ * (nd.r + extra), nd.y + ey / el_ * (nd.r + extra)]; };
        const [sx, sy] = trim(l.s, x, y, 2), [tx, ty] = trim(l.t, x, y, 5);
        t.a.setAttribute('d', `M${sx},${sy}L${x},${y}`); t.b.setAttribute('d', `M${x},${y}L${tx},${ty}`);
        t.c.setAttribute('cx', x); t.c.setAttribute('cy', y);
        if (t.txt) { t.txt.setAttribute('x', x + 9); t.txt.setAttribute('y', y); }
      });
    });
  }
  function highlight() {
    const s = S.sel, near = new Set([s]), linked = new Set();
    links.forEach((l) => { linked.add(l.s.id); linked.add(l.t.id); if (l.s.id === s) near.add(l.t.id); if (l.t.id === s) near.add(l.s.id); });
    nodes.forEach((n) => { n.g.classList.toggle('sel', n.id === s); n.g.classList.toggle('dim', !near.has(n.id) || (S.side !== 'both' && !linked.has(n.id) && n.id !== s)); });
    links.forEach((l) => { const hot = l.s.id === s || l.t.id === s; l.path.setAttribute('class', 'edge' + (l.e.src === 'yours' ? '' : ' sug') + (hot ? ' hot k-' + (l.e.t || 'trans') : ' dim')); l.path.setAttribute('marker-end', hot ? 'url(#bjj-arrh)' : 'url(#bjj-arr)');
      if (l.tech) l.tech.forEach((t) => { t.g.classList.toggle('hot', hot); t.g.classList.toggle('dim', !hot); }); });
  }
  function selectNode(n) { S.sel = n; buildTech(); positionMap(); highlight(); renderSide(); }
  const setView = () => svg.setAttribute('viewBox', `${view.x} ${view.y} ${view.w} ${view.h}`);

  /** Drag a dot to move it, drag the background to pan, wheel or pinch to zoom. */
  function attachPanZoom() {
    const pts = new Map(); let drag = null, moved = 0, pinch = 0;
    const toSvg = (cx, cy) => { const r = svg.getBoundingClientRect(); const k = Math.max(view.w / r.width, view.h / r.height); return { x: view.x + view.w / 2 + (cx - r.left - r.width / 2) * k, y: view.y + view.h / 2 + (cy - r.top - r.height / 2) * k, k }; };
    const zoomAt = (cx, cy, factor) => { const before = toSvg(cx, cy); const w = Math.max(base.w / 5, Math.min(base.w * 1.6, view.w * factor)); const s = w / view.w; view.w = w; view.h *= s; const after = toSvg(cx, cy); view.x += before.x - after.x; view.y += before.y - after.y; setView(); };
    svg.addEventListener('pointerdown', (e) => {
      svg.setPointerCapture(e.pointerId); pts.set(e.pointerId, { x: e.clientX, y: e.clientY }); moved = 0;
      const g = e.target.closest('.node'); drag = g ? { node: nodes.find((n) => n.id === g.dataset.id) } : { pan: true };
      if (pts.size === 2) { const [a, b] = [...pts.values()]; pinch = Math.hypot(a.x - b.x, a.y - b.y); drag = { pan: true }; }
    });
    svg.addEventListener('pointermove', (e) => {
      const p = pts.get(e.pointerId); if (!p) return;
      const dx = e.clientX - p.x, dy = e.clientY - p.y; p.x = e.clientX; p.y = e.clientY; moved += Math.abs(dx) + Math.abs(dy);
      if (pts.size === 2) { const [a, b] = [...pts.values()]; const d = Math.hypot(a.x - b.x, a.y - b.y); zoomAt((a.x + b.x) / 2, (a.y + b.y) / 2, pinch / d); pinch = d; return; }
      if (!drag || moved < 4) return;
      if (drag.node) { const q = toSvg(e.clientX, e.clientY); drag.node.x = q.x; drag.node.y = q.y; layoutPos[drag.node.id] = { x: q.x, y: q.y }; positionMap(); }
      else { const k = toSvg(0, 0).k; view.x -= dx * k; view.y -= dy * k; setView(); }
    });
    const end = (e) => { pts.delete(e.pointerId); if (drag && drag.node && moved < 4 && e.type === 'pointerup') selectNode(drag.node.id); drag = null; };
    svg.addEventListener('pointerup', end); svg.addEventListener('pointercancel', end);
    svg.addEventListener('dblclick', (e) => { const g = e.target.closest('.node'); if (g) go('position', g.dataset.id); });
    svg.addEventListener('wheel', (e) => { e.preventDefault(); zoomAt(e.clientX, e.clientY, Math.exp(e.deltaY * 0.0015)); }, { passive: false });
  }

  const chipPos = (n, extra) => `<button type="button" class="chip" data-pos="${esc(n)}"><i class="dot" style="background:${FAMCOL[P[n].fam]}"></i>${esc(n)}${extra || ''}</button>`;
  /** One destination with every technique that gets you there. */
  function destBlock(e, side) {
    const ms = movesOf(e, side);
    const head = `<div class="desthead">${chipPos(e.b)}<span class="hint">${ms.length ? ms.length + ' way' + (ms.length > 1 ? 's' : '') : ''}</span>${e.src === 'yours' ? '<span class="tagbox yours">mine</span>' : '<span class="tagbox">suggested</span>'}</div>`;
    if (!ms.length) return `<div class="dest">${head}<p class="hint">${esc(e.labels[0] || ETYPE[e.t] || '')}</p></div>`;
    const sideTag = (m) => (side === 'both' && m.r !== 'any' ? `<span class="hint">${m.r}</span>` : '');
    return `<details class="dest"${ms.length <= 4 ? ' open' : ''}><summary>${head}</summary><ul class="moves">${ms.map((m) => moveHtml(m).replace('</li>', sideTag(m) + '</li>')).join('')}</ul></details>`;
  }
  function renderSide() {
    const n = S.sel, p = P[n]; if (!p) return;
    const o = out[n].filter(edgeOK), i = inn[n].filter(edgeOK);
    const sideWord = S.side === 'both' ? '' : S.side === 'top' ? ' from the top' : ' from the bottom';
    const rows = ['top', 'bottom'].map((r) => `<span>${roleLabel(p, r)}</span><div class="meter" style="--c:${FAMCOL[p.fam]}"><b style="width:${Math.min(100, count(p, r) * 2.5)}%"></b></div><span class="mono">${count(p, r)}</span>`).join('');
    $('#bjj-side').innerHTML = `<h2>${esc(n)}</h2><p class="meta">${FAMLABEL[p.fam]} · ${total(p)} techniques mapped</p>
      <div class="row"><button type="button" data-open="${esc(n)}">Open ${esc(n)}</button>${S.side !== 'both' ? `<button type="button" data-openrole="${esc(n)}">${S.side === 'top' ? 'Top' : 'Bottom'} techniques</button>` : ''}</div>
      <div class="meterrows">${rows}</div>
      <h3>From here you can go${sideWord}</h3>
      ${o.length ? `<div class="dests">${o.map((e) => destBlock(e, S.side)).join('')}</div>` : `<p class="hint">Nothing mapped${sideWord} from here yet.</p>`}
      <h3>You arrive from</h3>
      ${i.length ? `<div class="chips">${i.map((e) => chipPos(e.a)).join('')}</div>` : '<p class="hint">Nothing leads here yet.</p>'}`;
  }

  /* ------------------------------------------------------------ POSITION */
  /** The position a technique name stands for, if it is exactly a position's name ("Armlock", "Triangle"). */
  const resolve = (name) => { const a = D.alias[norm(name)]; return a && P[a] ? a : null; };
  const matches = (t, q) => !q || t.n.toLowerCase().includes(q.toLowerCase()) || (t.ch || []).some((c) => matches(c, q));
  function mark(text) {
    const q = S.filter; if (!q) return esc(text);
    const i = text.toLowerCase().indexOf(q.toLowerCase()); if (i < 0) return esc(text);
    return esc(text.slice(0, i)) + '<mark>' + esc(text.slice(i, i + q.length)) + '</mark>' + esc(text.slice(i + q.length));
  }
  function techItem(t, q) {
    const kids = (t.ch || []).filter((c) => matches(c, q)), link = resolve(t.n), own = link && link !== S.pos ? link : null;
    const label = `<i class="dot k k-${t.k}" title="${KINDS[t.k]}"></i>${t.a ? `<span class="ang">${t.a}°</span>` : ''}<span class="nm${t.ref ? ' ref' : ''}">${mark(t.n)}${t.ref ? ' (see also)' : ''}</span>${own ? `<button type="button" class="chip" data-goto="${esc(own)}">${esc(own)} →</button>` : ''}${t.to && !own ? `<button type="button" class="chip to" data-goto="${esc(t.to)}" title="${t.u ? 'Usually ends here' : 'Ends here'}">→ ${esc(t.to)}${t.u ? ' (usually)' : ''}</button>` : ''}`;
    if (!kids.length) return `<li><div class="leaf">${label}</div></li>`;
    return `<li><details${q ? ' open' : ''}><summary>${label}<span class="hint mono">${kids.length}</span></summary><ul class="tl">${kids.map((c) => techItem(c, q)).join('')}</ul></details></li>`;
  }
  function renderPosition() {
    const p = P[S.pos], q = S.filter, o = out[p.name], i = inn[p.name];
    const roles = ['top', 'bottom'].concat(p.roles.any.length ? ['any'] : []);
    if (!roles.includes(S.role)) S.role = 'bottom';
    const items = p.roles[S.role].filter((t) => matches(t, q)), groups = {};
    items.forEach((t) => { (groups[t.k] = groups[t.k] || []).push(t); });
    const blocks = KORDER.filter((k) => groups[k]).map((k) => `<section class="grp k-${k}"><h3><i class="dot k k-${k}"></i>${KINDS[k]}<span class="n">${groups[k].length}</span></h3><ul class="tl">${groups[k].map((t) => techItem(t, q)).join('')}</ul></section>`).join('');
    const unmapped = !total(p) && !p.roles.top.length && !p.roles.bottom.length;
    const sideNow = S.role === 'any' ? 'both' : S.role;
    const oe = o.filter((e) => e.src === 'yours' || S.showSug).filter((e) => !e.moves || movesOf(e, sideNow).length);
    const leaving = oe.map((e) => destBlock(e, sideNow)).join('');
    const arriving = i.map((e) => { const ms = movesOf(e, 'both'); return `<details class="dest"><summary><div class="desthead">${chipPos(e.a)}<span class="hint">${ms.length} way${ms.length === 1 ? '' : 's'}</span></div></summary><ul class="moves">${ms.map(moveHtml).join('')}</ul></details>`; }).join('');
    const opts = D.positions.slice().sort((a, b) => a.name.localeCompare(b.name)).map((x) => `<option${x.name === p.name ? ' selected' : ''}>${esc(x.name)}</option>`).join('');
    el.position.innerHTML = `<div id="bjj-ptools"></div>
      <div class="poshead"><div><span class="tag">${FAMLABEL[p.fam]} · ${total(p)} techniques</span><h2>${esc(p.name)}</h2></div>
        <div class="row"><label class="hint" for="bjj-pick">Position</label><select id="bjj-pick">${opts}</select><input id="bjj-filter" type="search" class="namebox" style="width:180px" placeholder="Filter this position" value="${esc(q)}" aria-label="Filter this position"></div></div>
      <div class="flow"><div><h3>How you leave ${esc(p.name)}</h3>${leaving ? `<div class="dests">${leaving}</div>` : '<span class="hint">No outgoing transitions mapped on this side.</span>'}</div>
        <div><h3>How you arrive</h3><div class="dests">${arriving || '<span class="hint">Nothing leads here yet.</span>'}</div></div></div>
      ${unmapped ? `<div class="warnbox">Nothing is mapped for ${esc(p.name)} yet. It is here so the map connects, and it is a gap to fill.</div>` : ''}
      <div class="rtabs" role="group" aria-label="Side">${roles.map((r) => `<button type="button" data-role="${r}" aria-pressed="${r === S.role}">${roleLabel(p, r)}<span class="n">${r === 'any' ? p.roles.any.length : count(p, r)}</span></button>`).join('')}</div>
      ${blocks ? `<div class="groups">${blocks}</div>` : `<div class="empty">${q ? 'Nothing matches that filter.' : 'Nothing mapped on this side yet.'}</div>`}`;
    $('#bjj-ptools').replaceWith(Object.assign(toolsRow(), { id: 'bjj-ptools' }));
    $('#bjj-pick').onchange = (e) => { S.filter = ''; go('position', e.target.value); };
    $('#bjj-filter').oninput = (e) => { S.filter = e.target.value; const at = e.target.selectionStart; renderPosition(); const f = $('#bjj-filter'); f.focus(); f.setSelectionRange(at, at); };
    $$('[data-role]', el.position).forEach((b) => { b.onclick = () => { S.role = b.dataset.role; renderPosition(); }; });
  }
  document.addEventListener('click', (e) => {
    const g = e.target.closest('[data-goto]'); if (g && g.closest('.bjj')) { S.filter = ''; go('position', g.dataset.goto, g.dataset.role); }
    const c = e.target.closest('[data-pos]'); if (c && c.closest('#v-position, #v-routes')) { S.filter = ''; go('position', c.dataset.pos); }
  });

  /* ------------------------------------------------------------ GAME PLAN */
  const SAVE_KEY = 'pbe-bjj-plans-v1';
  const readSaved = () => { try { return JSON.parse(localStorage.getItem(SAVE_KEY) || '[]'); } catch (e) { return []; } };
  const writeSaved = (a) => { try { localStorage.setItem(SAVE_KEY, JSON.stringify(a)); } catch (e) { /* storage blocked: plans last for this visit only */ } };
  let saved = readSaved();
  const planText = (pl) => pl.map((s, i) => (i ? ` -[${s.label || 'move'}]-> ` : '') + s.pos).join('');
  const pnode = (n) => `<button type="button" class="pnode fam-${P[n].fam}" data-goto="${esc(n)}">${esc(n)}</button>`;
  const chain = (steps) => `<div class="path">${steps.map((s, i) => (i ? `<div class="parrow"><span>${esc(s.label || '')}</span><b>→</b>${s.src === 'yours' ? '<span class="tagbox yours">mine</span>' : '<span class="tagbox">suggested</span>'}</div>` : '') + `<div>${pnode(s.pos)}</div>`).join('')}</div>`;
  const posOptions = D.positions.filter((p) => p.fam !== 'Technique').map((p) => `<option>${esc(p.name)}</option>`).join('');
  let routeFrom = 'Closed Guard', routeTo = 'Back Control', routeSug = true;

  function renderRoutes() {
    el.routes.innerHTML = `<div id="bjj-rtools"></div><div class="two">
      <div><h2 class="sub" style="margin-top:0">Build a sequence</h2>
        <div class="routes-form"><label class="fld">Start position<select id="pl-start">${posOptions}</select></label><button type="button" id="pl-reset">Reset</button></div>
        <div id="pl-chain"></div><div id="pl-options"></div>
        <h3>Save this plan</h3>
        <div class="row" style="margin:4px 0 8px"><input id="pl-name" class="namebox" style="flex:1;min-width:160px" placeholder="Name, for example closed guard to back" aria-label="Plan name"><button type="button" id="pl-save">Save</button><button type="button" id="pl-copy">Copy as text</button></div>
        <div id="pl-saved"></div></div>
      <div><h2 class="sub" style="margin-top:0">Find a route</h2>
        <div class="routes-form"><label class="fld">From<select id="rt-from">${posOptions}</select></label><label class="fld">To<select id="rt-to">${posOptions}</select></label>
          <label class="hint" style="display:inline-flex;gap:6px;align-items:center"><input type="checkbox" id="rt-sug" ${routeSug ? 'checked' : ''}> Include suggested</label></div>
        <div id="rt-out"></div></div></div>`;
    $('#bjj-rtools').replaceWith(Object.assign(toolsRow(), { id: 'bjj-rtools' }));
    $('#pl-start').onchange = (e) => { S.plan = [{ pos: e.target.value }]; renderPlan(); };
    $('#pl-reset').onclick = () => { S.plan = [{ pos: $('#pl-start').value }]; renderPlan(); };
    $('#rt-from').value = routeFrom; $('#rt-to').value = routeTo;
    ['#rt-from', '#rt-to', '#rt-sug'].forEach((s) => { $(s).onchange = () => { routeFrom = $('#rt-from').value; routeTo = $('#rt-to').value; routeSug = $('#rt-sug').checked; renderRouteOut(); }; });
    $('#pl-save').onclick = () => { saved = saved.concat([{ name: $('#pl-name').value.trim() || planText(S.plan).slice(0, 40), steps: S.plan.slice() }]); writeSaved(saved); $('#pl-name').value = ''; renderSaved(); };
    $('#pl-copy').onclick = async () => { const b = $('#pl-copy'); try { await navigator.clipboard.writeText(planText(S.plan)); b.textContent = 'Copied'; } catch (e) { window.getSelection().selectAllChildren($('#pl-chain')); b.textContent = 'Select and copy'; } setTimeout(() => { b.textContent = 'Copy as text'; }, 1500); };
    renderPlan(); renderRouteOut(); renderSaved();
  }
  function renderPlan() {
    $('#pl-start').value = S.plan[0].pos;
    $('#pl-chain').innerHTML = chain(S.plan) + (S.plan.length > 1 ? '<p><button type="button" id="pl-undo">Undo last step</button></p>' : '');
    const cur = S.plan[S.plan.length - 1].pos, seen = new Set(S.plan.map((s) => s.pos));
    const groups = {};
    out[cur].filter((e) => !seen.has(e.b)).forEach((e) => {
      const ms = movesOf(e, 'both');
      (ms.length ? ms : [{ n: e.labels[0] || ETYPE[e.t] || '', k: e.t || 'trans', r: 'any' }]).forEach((m) => { (groups[m.k === 'defence' ? 'escape' : m.k] = groups[m.k === 'defence' ? 'escape' : m.k] || []).push({ e, m }); });
    });
    const html = ['sub', 'sweep', 'pass', 'trans', 'escape'].filter((k) => groups[k]).map((k) => `<div class="optgroup"><h4><i class="dot k k-${k}"></i>${PLURAL[k]}</h4>${groups[k].map(({ e, m }) => `<button type="button" class="opt" data-step="${esc(e.b)}|${esc(m.n)}|${e.src}"><b>${esc(m.n)}</b><span class="lbl">→ ${esc(e.b)}${m.u ? ' (usually)' : ''}${m.r !== 'any' ? ' · from ' + m.r : ''}</span></button>`).join('')}</div>`).join('');
    $('#pl-options').innerHTML = `<h3>From ${esc(cur)} you can</h3>` + (html || '<div class="empty">Dead end. Nothing leads out of here in the map.</div>');
    const u = $('#pl-undo'); if (u) u.onclick = () => { S.plan.pop(); renderPlan(); };
    $$('#pl-options [data-step]').forEach((b) => { b.onclick = () => { const [pos, label, src] = b.dataset.step.split('|'); S.plan.push({ pos, label, src }); renderPlan(); }; });
  }
  function renderSaved() {
    $('#pl-saved').innerHTML = saved.length ? saved.map((p, i) => `<div class="saved"><div><b>${esc(p.name)}</b><div class="hint">${esc(planText(p.steps))}</div></div><span class="row"><button type="button" data-load="${i}">Load</button><button type="button" data-del="${i}">Delete</button></span></div>`).join('') : '<p class="hint">Saved plans stay in this browser only.</p>';
    $$('#pl-saved [data-load]').forEach((b) => { b.onclick = () => { S.plan = saved[b.dataset.load].steps.slice(); renderPlan(); }; });
    $$('#pl-saved [data-del]').forEach((b) => { b.onclick = () => { saved = saved.filter((_, i) => i != b.dataset.del); writeSaved(saved); renderSaved(); }; });
  }
  /** Every route from one position to another of up to four moves, shortest first, preferring my own links. */
  function routes(from, to, sug) {
    const found = [];
    (function dfs(cur, path, seen) {
      if (path.length > 5) return;
      if (cur === to) { found.push(path.slice()); return; }
      out[cur].forEach((e) => {
        if (seen.has(e.b) || (!sug && e.src !== 'yours')) return;
        if (P[e.b].fam === 'Submission' && e.b !== to) return;
        seen.add(e.b); path.push({ pos: e.b, label: movesOf(e, 'both').slice(0, 2).map((m) => m.n).join(' / ') || e.labels[0] || ETYPE[e.t], src: e.src }); dfs(e.b, path, seen); path.pop(); seen.delete(e.b);
      });
    })(from, [{ pos: from }], new Set([from]));
    const mine = (r) => r.filter((s) => s.src === 'yours').length;
    return found.sort((a, b) => a.length - b.length || mine(b) - mine(a)).slice(0, 8);
  }
  function renderRouteOut() {
    if (routeFrom === routeTo) { $('#rt-out').innerHTML = '<div class="empty">Pick two different positions.</div>'; return; }
    const r = routes(routeFrom, routeTo, routeSug);
    $('#rt-out').innerHTML = r.length ? `<p class="hint">${r.length} route${r.length > 1 ? 's' : ''}, shortest first. Steps marked mine are links I drew.</p>` + r.map(chain).join('') : `<div class="empty">No route from ${esc(routeFrom)} to ${esc(routeTo)} within four moves${routeSug ? '' : '. Try including suggested links'}.</div>`;
  }

  /* ------------------------------------------------------------ COVERAGE */
  const COLS = ['sub', 'sweep', 'trans', 'pass', 'escape', 'defence'];
  const COLNAME = { sub: 'Attacks', sweep: 'Sweeps', trans: 'Moves', pass: 'Pass', escape: 'Escape', defence: 'Defend' };
  const GAPWORD = { sub: 'attacks', sweep: 'sweeps', trans: 'transitions', pass: 'passes', escape: 'escapes', defence: 'defences' };
  /** What I would normally expect to find on each side of each kind of position. */
  function expected(p, r) {
    if (p.name === 'Standing') return [];
    if (p.fam === 'Guard') return r === 'bottom' ? ['sub', 'sweep', 'trans'] : ['pass', 'defence'];
    if (p.fam === 'Dominant' || p.fam === 'Neutral') return r === 'top' ? ['sub', 'trans'] : ['escape'];
    if (p.fam === 'Passing') return r === 'top' ? ['pass'] : ['defence'];
    if (p.fam === 'Submission') return r === 'bottom' ? ['escape'] : [];
    return [];
  }
  function renderCoverage() {
    const real = D.positions.filter((p) => p.fam !== 'Technique'), gaps = []; let cells = 0, filled = 0;
    real.forEach((p) => ['top', 'bottom'].forEach((r) => expected(p, r).forEach((k) => { cells++; if ((p.cnt[r] || {})[k]) filled++; else gaps.push({ p, r, k, w: out[p.name].length + inn[p.name].length }); })));
    gaps.sort((a, b) => b.w - a.w);
    const moving = real.filter((p) => p.fam !== 'Submission');
    const dead = moving.filter((p) => !out[p.name].length), noMine = moving.filter((p) => !inn[p.name].some((e) => e.src === 'yours'));
    const top3 = real.slice().sort((a, b) => total(b) - total(a)).slice(0, 3), thin = moving.filter((p) => total(p) <= 8).map((p) => p.name);
    const head = '<th></th>' + ['top', 'bottom'].map((r) => `<th class="${r === 'bottom' ? 'sep' : ''}" colspan="${COLS.length}">${r === 'top' ? 'Top or attacking' : 'Bottom or defending'}</th>`).join('');
    const sub = '<th>Position</th>' + ['top', 'bottom'].map((r) => COLS.map((k, i) => `<th class="${r === 'bottom' && i === 0 ? 'sep' : ''}"><i class="dot k k-${k}"></i> ${COLNAME[k]}</th>`).join('')).join('');
    const rows = ['Guard', 'Dominant', 'Neutral', 'Passing', 'Submission'].map((f) => `<tr class="fam"><td colspan="${1 + COLS.length * 2}">${FAMLABEL[f]}</td></tr>` + real.filter((p) => p.fam === f).sort((a, b) => total(b) - total(a)).map((p) => `<tr><td><button type="button" class="rowlink" data-goto="${esc(p.name)}">${esc(p.name)}</button></td>` + ['top', 'bottom'].map((r) => COLS.map((k, i) => { const n = (p.cnt[r] || {})[k] || 0, ex = expected(p, r).includes(k); return `<td class="${n ? 'n' : ex ? 'gap' : 'zero'}${r === 'bottom' && i === 0 ? ' sep' : ''}">${n || (ex ? 'gap' : '·')}</td>`; }).join('')).join('') + '</tr>').join('')).join('');
    el.coverage.innerHTML = `<div id="bjj-ctools"></div>
      <p class="lede" style="font-size:16px">How well the map covers each position. A red <b>gap</b> is somewhere I would normally expect something, such as a guard with no sweeps or a mount with no escapes, and nothing is mapped.</p>
      <div class="stats"><div class="stat"><b>${Math.round(filled / cells * 100)}%</b><span>expected cells filled (${filled} of ${cells})</span></div><div class="stat"><b>${gaps.length}</b><span>gaps to fill</span></div><div class="stat"><b>${yours} of ${E.length}</b><span>transitions drawn by me</span></div><div class="stat"><b>${dead.length}</b><span>dead ends${dead.length ? ': ' + dead.map((p) => esc(p.name)).join(', ') : ''}</span></div></div>
      <div class="two"><div><h2 class="sub">Biggest gaps, most connected first</h2><ul class="gaplist">${gaps.slice(0, 18).map((g) => `<li><i class="dot k k-${g.k}"></i><span><button type="button" class="rowlink" data-goto="${esc(g.p.name)}" data-role="${g.r}">${esc(g.p.name)}</button> <span class="hint">${g.r}: no ${GAPWORD[g.k]}</span></span></li>`).join('')}</ul></div>
      <div><h2 class="sub">Reading the map</h2><p>Most developed: ${top3.map((p) => `<b>${esc(p.name)}</b> (${total(p)})`).join(', ')}.</p><p>Thin positions, eight techniques or fewer: ${thin.map(esc).join(', ') || 'none'}.</p><p>No link of mine leads into: ${noMine.map((p) => esc(p.name)).join(', ') || 'none'}. These connect only through suggested links, so check them against how you actually move.</p></div></div>
      <h2 class="sub">Every position</h2><div class="tablewrap"><table class="cov"><thead><tr>${head}</tr><tr>${sub}</tr></thead><tbody>${rows}</tbody></table></div>`;
    $('#bjj-ctools').replaceWith(Object.assign(toolsRow(), { id: 'bjj-ctools' }));
  }

  /* ------------------------------------------------------------ PRINCIPLES */
  function renderPrinciples() {
    el.principles.innerHTML = '<div id="bjj-xtools"></div><p class="lede" style="font-size:16px">The rules of thumb from my notes, kept apart from the positions.</p><div class="fw">' + D.frameworks.map((f) => `<div><span class="tag">${esc(f.where)}</span><h3>${esc(f.name)}</h3><ol>${f.items.map((i) => `<li><b>${esc(i[0])}</b><span>${esc(i[1])}</span></li>`).join('')}</ol></div>`).join('') + '</div>';
    $('#bjj-xtools').replaceWith(Object.assign(toolsRow(), { id: 'bjj-xtools' }));
  }

  /* ------------------------------------------------------------ start */
  if (typeof PBEshell !== 'undefined') {
    // My Data / Example Data: the only thing stored is the saved game plans.
    PBEshell.data({ id: 'bjj-position-map', title: 'Jiu-Jitsu Position Map', keys: [SAVE_KEY], sample: () => ({ [SAVE_KEY]: [{ name: 'Example plan: closed guard to back (example)', steps: [{ pos: 'Closed Guard' }, { pos: 'Back Control', label: 'Back take', src: 'yours' }] }] }) });
  }
  const startView = ID_VIEW[location.hash.slice(1)];
  if (startView) S.view = startView;
  ['map', 'position', 'routes', 'coverage', 'principles'].forEach(renderView);
})();

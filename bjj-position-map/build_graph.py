"""Reads my Obsidian canvases and writes graph.js: every position, what is under its Top and Bottom boxes, and which other
   positions it leads to. Nothing is invented: a position is a box that has Top / Bottom boxes under it, what sits under
   Top or Bottom is copied as it is with its colour, and a link between two positions exists only where I drew a purple
   position box inside another position's tree.

   python3 build_graph.py flow_detailed.canvas _bjj_closed_guard.canvas > graph.js"""
import json, re, sys
from collections import defaultdict
ROLES = {'top': 'top', 'bottom': 'bottom'}
def key(s): return re.sub(r'[^a-z0-9]+', ' ', s.lower()).strip()
def tidy(s):
    s = re.sub(r'\s+', ' ', s.replace('\n', ' ')).strip()
    s = re.sub(r'^#+\s*', '', s); s = re.sub(r'\*\*(.+?)\*\*', r'\1', s); s = re.sub(r'\[\[(.+?)\]\]', r'\1', s)
    return s
def nice(s):
    s = tidy(s).strip('[]() ')
    return s.title() if s.isupper() else s

canv = []
for fn in sys.argv[1:]:
    d = json.load(open(fn))
    N = {n['id']: n for n in d['nodes'] if n['type'] == 'text'}
    ch = defaultdict(list)
    for e in d['edges']:
        if e['fromNode'] in N and e['toNode'] in N: ch[e['fromNode']].append(e['toNode'])
    for k in ch: ch[k].sort(key=lambda i: (N[i]['y'], N[i]['x']))
    canv.append((N, ch))

# 1. positions: a purple box with a Top or Bottom box under it
POS = {}   # key -> display name
for N, ch in canv:
    for i, n in N.items():
        if any(key(N[c]['text']) in ROLES for c in ch[i]):
            POS.setdefault(key(n['text']), nice(n['text']))
# techniques and teaching notes that have Top / Bottom under them but are not positions
for k in list(POS):
    if k.startswith(('pressure passing', 'be the b o s s', 'over under pass', 'smash pass', 'double under stack')): del POS[k]

ALIAS = {}
for k in POS:
    ALIAS[k] = k
    for suf in (' guard', ' technical standup guard'):
        if k.endswith(suf): ALIAS[k[:-len(suf)]] = k
ALIAS.update({'heel hook': 'heelhook', 'sit up guard': 'sit up guard technical standup guard', 'collar and sleeve': 'collar and sleeve guard', 'de la riva': 'de la riva guard', 'single leg x': 'single leg x guard', 'shin to shin': 'shin to shin guard', 'half butterfly guard': 'half butterfly'})
ALIAS = {a: k for a, k in ALIAS.items() if k in POS and len(a) > 3}
ALIAS_RX = re.compile(r'\bto (?:the )?(' + '|'.join(sorted(map(re.escape, ALIAS), key=len, reverse=True)) + r')\b')
def named_dest(text, pos):
    """Where a technique says it ends: 'Side Control To Mount', 'Sweep to X guard', 'Back Take'. Only what its own name says."""
    t = key(text)
    m = list(ALIAS_RX.finditer(t))
    if m:
        d = ALIAS[m[-1].group(1)]
        return d if d != pos else None
    if re.search(r'\bback take', t) and 'back control' in POS and pos != 'back control': return 'back control'
    return None

# 2. trees
P = {k: {'name': v, 'top': [], 'bottom': [], 'any': []} for k, v in POS.items()}
EDGE = {}
def merge(into, items):
    """Merge a list of nodes into another list, joining nodes that have the same text."""
    for it in items:
        m = next((x for x in into if key(x['t']) == key(it['t']) and x['c'] == it['c'] and 'to' not in x and 'to' not in it), None)
        if m: merge(m.setdefault('ch', []), it.get('ch', []))
        else: into.append(it)
def walk(N, ch, nid, pos, role, path, seen, parent):
    n = N[nid]; t = tidy(n['text']); c = n.get('color') or ''
    k = key(n['text'])
    isdef = any(key(N[x]['text']) in ROLES for x in ch[nid])
    if k in POS and k != pos and (c == '6' or isdef):
        lab = ' › '.join([x for x in path[-2:] if x])
        e = EDGE.setdefault((pos, k), {'a': pos, 'b': k, 'l': [], 'r': [], 'c': ''})
        if lab and lab not in e['l']: e['l'].append(lab)
        if role != 'any' and role not in e['r']: e['r'].append(role)
        if not e['c'] and parent is not None and parent.get('c'): e['c'] = parent['c']
        return {'t': POS[k], 'c': '6', 'to': k}
    node = {'t': t, 'c': c}
    if nid in seen: node['ref'] = 1; return node
    dest = named_dest(t, pos) if c not in ('5',) else None
    if dest:
        node['go'] = dest
        e = EDGE.setdefault((pos, dest), {'a': pos, 'b': dest, 'l': [], 'r': [], 'c': '', 'named': 1})
        if t not in e['l']: e['l'].append(t)
        if role != 'any' and role not in e['r']: e['r'].append(role)
        if not e['c'] and c: e['c'] = c
    seen.add(nid)
    kids = [walk(N, ch, x, pos, role, path + [t], seen, node) for x in ch[nid]]
    kids = [x for x in kids if x]
    if kids: node['ch'] = kids
    return node
for N, ch in canv:
    seen = set()
    for i, n in N.items():
        k = key(n['text'])
        if not (k in POS and any(key(N[c]['text']) in ROLES for c in ch[i])): continue
        for c in ch[i]:
            r = ROLES.get(key(N[c]['text']))
            if r:
                merge(P[k][r], [x for x in (walk(N, ch, g, k, r, [], seen, None) for g in ch[c]) if x])
            else:
                x = walk(N, ch, c, k, 'any', [], seen, None)
                if x: merge(P[k]['any'], [x])
def count(l): return sum((0 if 'to' in x or x.get('ref') else 1) + count(x.get('ch', [])) for x in l)
for p in P.values(): p['n'] = {r: count(p[r]) for r in ('top', 'bottom', 'any')}
for e in list(EDGE):
    if e[0] not in P or e[1] not in P: del EDGE[e]
P = {k: v for k, v in P.items() if sum(v['n'].values())}
EDGE = {k: v for k, v in EDGE.items() if k[0] in P and k[1] in P}
out = {'positions': list(P.values()), 'edges': [dict(e, a=e['a'], b=e['b']) for e in EDGE.values()]}
# use position keys as ids
print('/* Generated by build_graph.py from my Obsidian canvases. Edit the canvases, not this file. */')
print('window.BJJ_GRAPH={"positions":[\n' + ',\n'.join(json.dumps(dict(p, id=k), separators=(',', ':')) for k, p in P.items()) + '\n],"edges":[\n' + ',\n'.join(json.dumps(e, separators=(',', ':')) for e in EDGE.values()) + '\n]};')
sys.stderr.write(f"{len(P)} positions, {len(EDGE)} links, {sum(sum(p['n'].values()) for p in P.values())} boxes\n")

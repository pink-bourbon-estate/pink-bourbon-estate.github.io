"""Builds data.js for the Jiu-Jitsu Position Map from two Obsidian canvas files.

   python3 build_data.py CANVAS_DIR flow_detailed.canvas closed_guard.canvas data.js

   Reading the canvases: each canvas is a tree. A purple (colour 6) node with Top/Bottom children is a position;
   under Top/Bottom come categories (attacks, sweeps, escapes ...) and then techniques. Red nodes are submissions,
   cyan nodes are notes, green are sweeps. A node that appears twice is kept once and the second time becomes a
   "see also". Links between positions that are written in the canvases are marked "yours"; the ones added here
   from general knowledge are marked "suggested" (the S list in the second half of this file). Plain Python, no libraries."""
import sys
if len(sys.argv)!=5: sys.exit(__doc__)
A,DETAILED,CLOSED,OUTFILE=sys.argv[1:5]
import json, re, sys, os
from collections import defaultdict, Counter

def load(fn):
    d=json.load(open(os.path.join(A,fn)))
    N={n['id']:n for n in d['nodes'] if n['type']=='text'}
    ch=defaultdict(list)
    for e in d['edges']:
        if e['fromNode'] in N and e['toNode'] in N: ch[e['fromNode']].append(e['toNode'])
    for k in ch: ch[k].sort(key=lambda i:N[i]['y'])
    inc=Counter(k for v in ch.values() for k in v)
    return N,ch,inc

def clean(t): return re.sub(r'\s+',' ',t.replace('\n',' ')).strip()

# ---- canonical positions -------------------------------------------------
POS = {  # canonical: (family, aliases)
 'Closed Guard':('Guard',['closed guard']),
 'Open Guard':('Guard',['open guard']),
 'Butterfly':('Guard',['butterfly']),
 'Half Butterfly':('Guard',['half butterfly']),
 'Sit-Up Guard':('Guard',['sit up guard','sit up guard technical standup guard','sit up guards']),
 'X Guard':('Guard',['x guard']),
 'Single Leg X':('Guard',['single leg x guard','single leg x']),
 'De La Riva':('Guard',['de la riva guard','de la riva']),
 'Reverse De La Riva':('Guard',['reverse de la riva']),
 'Spider Guard':('Guard',['spider guard','lasso guard']),
 'Collar & Sleeve':('Guard',['collar and sleeve guard']),
 'Shin to Shin':('Guard',['shin to shin guard']),
 '50/50':('Guard',['50/50']),
 'Half Guard':('Guard',['half guard']),
 'Side Control':('Dominant',['side control']),
 'Knee on Belly':('Dominant',['knee on belly']),
 'Mount':('Dominant',['mount']),
 'Technical Mount':('Dominant',['technical mount']),
 'S Mount':('Dominant',['s mount']),
 'North South':('Dominant',['north south']),
 'Back Control':('Dominant',['back control']),
 'Crucifix':('Dominant',['crucifix']),
 'Truck':('Dominant',['truck']),
 'Turtle':('Neutral',['turtle']),
 'Knee Slice':('Passing',['knee slice']),
 # submissions as "states" the user mapped with their own escapes
 'Triangle':('Submission',['triangle']),
 'Omoplata':('Submission',['omoplata']),
 'Armlock':('Submission',['armlock']),
 'Footlock':('Submission',['footlock']),
 'Kneebar':('Submission',['kneebar']),
 'Heel Hook':('Submission',['heelhook']),
 'Toe Hold':('Submission',['toe hold']),
 'Calf Lock':('Submission',['calf lock']),
 'Kimura':('Submission',['kimura']),
 'Arm Drag':('Technique',['arm drag']),
}
ALIAS={}
for c,(f,al) in POS.items():
    for a in al: ALIAS[a]=c
ALIAS.update({'high mount':'Mount','low mount':'Mount','hight mount':'Mount','side control set ups':'Side Control'})
def canon(text):
    k=re.sub(r'[^a-z0-9/ ]','',clean(text).lower().replace('[',' ').replace(']',' '))
    k=re.sub(r'\s+',' ',k).strip()
    return ALIAS.get(k)

ROLE={'top':'top','bottom':'bottom','attacker':'top','defender':'bottom'}
CATS={ # keyword -> category
 'passing':'pass','pass':'pass','attack':'attack','attacks':'attack','sweep':'sweep','sweeps':'sweep',
 'transition':'transition','escape':'escape','escapes':'escape','defence':'defence','defense':'defence',
 'counter':'counter','counters':'counter','choke':'choke','submissions':'attack','drag':'drag','details':'details',
 'maintainance':'maintain','maintenance':'maintain','maintaining':'maintain','retention':'maintain',
 'concepts':'details','armlock types':'attack','takedown':'transition','defence and counter':'defence',
 'submission escapes':'escape','succeed':'transition','fail':'transition','mount attempt':'transition',
 'escaping north south':'escape','pass details':'details',
}
ANGLE=re.compile(r'^(0|45|90|more than 90) degrees$')

KIND_BY_COLOR={'1':'sub','5':'note','4':'sweep','3':'trans','2':'atk'}
SUBWORDS=re.compile(r'\b(choke|armlock|armbar|kimura|triangle|omoplata|guillotine|americana|heel ?hook|toe ?hold|kneebar|footlock|calf|wrist ?lock|darce|ezekiel|twister|crank|anaconda|neck ?tie|bicep slicer|baseball bat|von flue|clock|honey hole|loop)\b',re.I)

def kind_of(name,cat,color):
    n=name.lower()
    if color=='5': return 'note'
    if cat=='sweep' or 'sweep' in n: return 'sweep'
    if cat=='escape' or re.search(r'\bescap',n): return 'escape'
    if cat in('defence','counter') or re.search(r'\b(defen[cs]e|counter|neutralis|prevent|avoid|stop|dealing)',n): return 'defence'
    if cat=='pass' or re.search(r'\bpass\b',n): return 'pass'
    if color=='1' or cat in('choke',) or (cat=='attack' and SUBWORDS.search(n)) or SUBWORDS.search(n) and cat not in('transition',): return 'sub'
    if cat=='transition' or re.search(r'\b(back take|to mount|transition|takedown|take)\b',n): return 'trans'
    if cat=='attack': return 'sub'
    if cat=='details': return 'note'
    if cat=='maintain': return 'note'
    return 'tech'

# ---- model ------------------------------------------------------------
P=defaultdict(lambda:{'top':[], 'bottom':[], 'any':[]})   # position -> role -> [tech trees]
EDGES=[]   # (from,to,label,role,kind)
NOTES=[]
FRAMEWORKS=[]
def tnode(name,kind,cat,angle=None,src=None):
    return {'n':name,'k':kind,'c':cat,**({'a':angle} if angle else {}),'ch':[], **({'src':src} if src else {})}

def walk_file(fn,srcname,default_pos=None):
    N,ch,inc=load(fn)
    seen=set()
    def visit(nid,pos,role,cat,angle,parent_list,pstack,path):
        node=N[nid]; text=clean(node['text']); color=node.get('color')
        low=text.lower()
        # url / long note text -> keep as note, trim
        lowk=re.sub(r'[^a-z0-9 ]','',low).strip()
        # role switch
        if low in ROLE and pos:
            role=ROLE[low]; cat=None; angle=None
            for c in ch[nid]: visit(c,pos,role,cat,angle,parent_list,pstack,path)
            return
        if ANGLE.match(low):
            for c in ch[nid]: visit(c,pos,role,cat,low.split()[0] if low[0]!='m' else '90+',parent_list,pstack,path)
            return
        cn=canon(text)
        has_tb=any(clean(N[c]['text']).lower() in ROLE for c in ch[nid])
        # position definition
        if cn and (has_tb or (pos is None and POS[cn][0] != 'Technique' and color in('6',None) and ch[nid])) and not (pos and cn==pos and False):
            if nid in seen:
                return
            seen.add(nid)
            # edge from current owner to this position (if nested definition)
            if pos and cn!=pos:
                EDGES.append((pos,cn,' › '.join(path[-2:]) or 'transition',role,'explicit'))
            newrole=role if False else None
            for c in ch[nid]: visit(c,cn,None,None,None,P[cn]['any'] if False else None,[cn],[])
            return
        # position reference (leaf purple or alias)
        if cn and pos and cn!=pos and (color=='6' or cat in('transition','pass','sweep') or POS[cn][0] in('Dominant','Guard')) and not ch[nid]:
            EDGES.append((pos,cn,' › '.join(path[-2:]) or 'transition',role or 'any','explicit'))
            return
        if cn and pos and cn!=pos and ch[nid] and color=='6':
            # purple node with children but no top/bottom: define under it & edge
            EDGES.append((pos,cn,' › '.join(path[-2:]) or 'transition',role or 'any','explicit'))
            if nid in seen: return
            seen.add(nid)
            for c in ch[nid]: visit(c,cn,None,None,None,None,[cn],[])
            return
        # category
        if lowk in CATS and pos:
            ncat=CATS[lowk]
            for c in ch[nid]: visit(c,pos,role,ncat,angle,parent_list,pstack,path+[text])
            return
        # no position => orphan root, becomes its own pseudo position "Misc"
        owner=pos or '_misc'
        r=role or 'any'
        kind=kind_of(text,cat,color)
        if nid in seen:
            # cross-reference: record as ref on current list
            tgt=canon(text)
            if parent_list is not None: parent_list.append({'n':text,'k':kind,'c':cat or '','ref':1,**({'a':angle} if angle else {})})
            if tgt and tgt!=owner: EDGES.append((owner,tgt,' › '.join(path[-2:]) or text,r,'explicit'))
            return
        seen.add(nid)
        t=tnode(text,kind,cat or '',angle,srcname)
        tgtlist = parent_list if parent_list is not None else P[owner][r]
        tgtlist.append(t)
        # Stage-based "steps" (numbered) notes
        for c in ch[nid]:
            visit(c,owner,role,cat,angle,t['ch'],pstack,path+[text])
    roots=sorted([n for n in N if inc[n]==0 and ch[n]],key=lambda k:(N[k]['x'],N[k]['y']))
    for r in roots: visit(r,default_pos,None,None,None,None,[],[])
    # isolated
    for n in N:
        if inc[n]==0 and not ch[n]:
            t=clean(N[n]['text'])
            P[default_pos or '_misc']['any'].append(tnode(t,kind_of(t,None,N[n].get('color')),'',None,srcname))
    return N

walk_file(DETAILED,'flow_detailed')
walk_file(CLOSED,'closed_guard','Closed Guard')



def write_js(out):
    """One position per line so the file reads (and diffs) well."""
    parts=['"alias":'+json.dumps(out['alias'],separators=(',',':')),
           '"positions":[\n'+',\n'.join(json.dumps(p,separators=(',',':')) for p in out['positions'])+'\n]',
           '"edges":[\n'+',\n'.join(json.dumps(e,separators=(',',':')) for e in out['edges'])+'\n]',
           '"frameworks":'+json.dumps(out['frameworks'],separators=(',',':'))]
    open(OUTFILE,'w').write('/* Generated by build_data.py from my Obsidian canvases. Edit the canvases, not this file. */\nwindow.BJJ_DATA={'+',\n'.join(parts)+'};\n')
    print(len(out['positions']),'positions,',len(out['edges']),'edges ->',OUTFILE)


E=EDGES
FW_NAMES={'POST','POSTURE','POSITION','PIVOT','PROTECT','UNDERHOOK','counter'}
FAM_COL={}
LEVEL={'Standing':0,'Closed Guard':1,'Open Guard':1,'Butterfly':1,'Half Butterfly':1,'Sit-Up Guard':1,'X Guard':1.1,'Single Leg X':1.1,'De La Riva':1,'Reverse De La Riva':1,'Spider Guard':1,'Collar & Sleeve':1,'Shin to Shin':1,'50/50':1.2,'Half Guard':1.4,'Turtle':1.8,'Knee Slice':2,'Side Control':2.6,'North South':3,'Knee on Belly':3,'Mount':3.4,'Technical Mount':3.6,'S Mount':3.6,'Crucifix':3.4,'Truck':3.4,'Back Control':4}
FAMILY={c:f for c,(f,_) in POS.items()}; FAMILY['Standing']='Neutral'
# ---- source for orphan edges
ORPHAN_SRC={'Gaining the Collar and Sleeve Guard':'Closed Guard','de la Riva entry from the closed guard':'Closed Guard','Armlock / Keylock From Guard Pass':'Side Control','Grip Break To Triangle':'Closed Guard'}
def norm(s): return re.sub(r'[^a-z0-9]+',' ',s.lower()).strip()
# ---- assign misc
names=sorted(ALIAS.keys(),key=len,reverse=True)
extra={'Mount Escape':'Mount','Closed Guard':'Closed Guard','Turtle':'Turtle','Knee Wrap':'Half Guard','Open Guard':'Open Guard','Butterfly':'Butterfly','Back Control':'Back Control','Back Escape':'Back Control','Choke from Behind':'Back Control','Neck Grab from Behind':'Back Control','Half Butterfly':'Half Butterfly','Reverse Omoplata':'Omoplata','Rolling Armlock':'Armlock','Americana':'Side Control','Rolling Kneebar':'Kneebar','Sao Paulo':'Closed Guard','Lumberjack':'Closed Guard','Scissor':'Closed Guard','Dead Lift':'Closed Guard','Guard Stalling':'Closed Guard','Triangle':'Triangle','Guillotine':'Closed Guard','Cross Collar':'Closed Guard','Lapel Choke':'Closed Guard','Armlock':'Armlock','Kimura':'Kimura'}
def place(name):
    n=norm(name)
    for k,v in extra.items():
        if norm(k) in n: return v
    for a in names:
        if re.search(r'\b'+re.escape(norm(a))+r'\b',n): return ALIAS[a]
    return None
MISC=P.pop('_misc')['any']
unplaced=[]
for t in MISC:
    if t['n'] in FW_NAMES or t['n'] in ORPHAN_SRC or re.match(r'^\d\.',t['n']) or t['n'].upper()=='MID RANGE PASSING': continue
    p=place(t['n'])
    if p: P[p]['any'].append(t)
    else: unplaced.append(t['n'])
print('unplaced',unplaced)
# ---- kind overrides
KO={'xanji':'sweep','hip bump':'sweep','flower sweep':'sweep','scissor sweep':'sweep','x collar':'sub','loop choke':'sub','bridge and roll':'sweep','armbar':'sub','guillotine':'sub'}
def fix(t):
    n=norm(t['n'])
    for k,v in KO.items():
        if n.startswith(k) and t['k'] in('tech',): t['k']=v
    if re.search(r'\bsweep\b',n) and t['k'] in('tech','trans'): t['k']='sweep'
    if t['k']=='tech' and re.search(r'(mount escape|escape)',n): t['k']='escape'
    return t
def dedupe(lst):
    out={}
    order=[]
    for t in lst:
        t=fix(t)
        key=(norm(t['n']),t.get('a',''))
        if t.get('ref'):
            key=(norm(t['n']),'ref')
        if key in out and not t.get('ref'):
            out[key]['ch']=dedupe(out[key].get('ch',[])+t.get('ch',[]))
            continue
        if key in out: continue
        if t.get('ref'):
            # drop a ref if the same name exists as a real item in this list
            if any(k[0]==key[0] and k[1]!='ref' for k in out): continue
        t=dict(t); t['ch']=dedupe(t.get('ch',[])) if t.get('ch') else []
        if not t['ch']: t.pop('ch')
        out[key]=t; order.append(key)
    return [out[k] for k in order]
def strip(t):
    d={'n':t['n'],'k':t['k']}
    if t.get('c'): d['c']=t['c']
    if t.get('a'): d['a']=t['a']
    if t.get('ref'): d['ref']=1
    if t.get('ch'): d['ch']=[strip(c) for c in t['ch']]
    return d
def count(l,kinds=None):
    n=0
    for t in l:
        if not t.get('ref') and t['k']!='note': n+=1
        n+=count(t.get('ch',[]))
    return n
# ---- positions
for p in ['Standing','Toe Hold','Calf Lock']: P[p]
FAMILY.update({'Toe Hold':'Submission','Calf Lock':'Submission'})
def reassign(p):
    fam=FAMILY.get(p,'Technique')
    if fam not in('Guard','Dominant','Neutral','Passing'): return
    keep=[]
    for t in P[p]['any']:
        k=t['k']
        if k=='note': keep.append(t); continue
        if k in('escape','defence'): r='top' if fam=='Guard' else 'bottom'
        elif k=='pass': r='top'
        else: r='bottom' if fam=='Guard' else 'top'
        if fam=='Passing': r='top'
        P[p][r].append(t)
    P[p]['any']=keep
for p in list(P): reassign(p)
POSOUT={}
for p,d in P.items():
    roles={r:[strip(t) for t in dedupe(d[r])] for r in ('top','bottom','any')}
    POSOUT[p]={'name':p,'fam':FAMILY.get(p,'Technique'),'lvl':LEVEL.get(p,5 if FAMILY.get(p)=='Submission' else 2),'roles':roles}
    # counts by role/kind
    def flat(l):
        for t in l:
            yield t
            yield from flat(t.get('ch',[]))
    cnt={}
    for r,l in roles.items():
        c={}
        for t in flat(l):
            if t.get('ref'): continue
            c[t['k']]=c.get(t['k'],0)+1
        cnt[r]=c
    POSOUT[p]['cnt']=cnt
# ---- edges
EDG={}
GEN={'transition','attack','attacks','choke','sweeps','sweep','top','bottom','mount attempt','succeed','details'}
def cleanlabel(l):
    parts=[x.strip() for x in (l or '').split('›')]
    parts=[x for x in parts if x and x.lower() not in GEN]
    if not parts: return ''
    x=parts[-1]
    return x[:1].upper()+x[1:] if x.islower() else x
def addedge(a,b,label,role,src,typ=None):
    label=cleanlabel(label) if src=='yours' else label
    if a==b or a not in POSOUT or b not in POSOUT: return
    k=(a,b)
    e=EDG.setdefault(k,{'a':a,'b':b,'labels':[],'src':src,'roles':[],'t':typ})
    if label and label not in e['labels']: e['labels'].append(label)
    if role and role not in('any',None) and role not in e['roles']: e['roles'].append(role)
    if src=='yours': e['src']='yours'
    if typ and not e['t']: e['t']=typ
def etype(label,b):
    l=(label or '').lower()
    if FAMILY.get(b)=='Submission': return 'sub'
    if 'sweep' in l: return 'sweep'
    if 'pass' in l or 'stack' in l: return 'pass'
    if 'escape' in l: return 'escape'
    if 'back' in l or 'take' in l: return 'trans'
    return 'trans'
for a,b,label,role,_ in E:
    if a=='_misc':
        a=ORPHAN_SRC.get(label,'Closed Guard')
    if a not in POSOUT: continue
    label=re.sub(r'\s+',' ',label)
    addedge(a,b,label,role,'yours',etype(label,b))
# ---- suggested edges
S=[]
def s(a,bs,typ,label,role='bottom'):
    for b in bs.split('|'): S.append((a,b,typ,label,role))
guards='Closed Guard|Open Guard|Butterfly|Half Butterfly|Sit-Up Guard|X Guard|Single Leg X|De La Riva|Reverse De La Riva|Spider Guard|Collar & Sleeve|Shin to Shin|50/50'.split('|')
for g in guards: s(g,'Side Control','pass','Guard pass','top')
for g in ['Open Guard','Butterfly','Half Butterfly','Sit-Up Guard','X Guard','De La Riva','Reverse De La Riva','Spider Guard','Collar & Sleeve','Shin to Shin']: s(g,'Half Guard','pass','Pass to half guard','top')
s('Closed Guard','Mount','sweep','Sweep to mount'); s('Closed Guard','Back Control','trans','Back take'); s('Closed Guard','Open Guard','trans','Open up / opponent opens'); s('Closed Guard','Butterfly','trans','Sit up to butterfly'); s('Closed Guard','X Guard','trans','Transition to X guard'); s('Closed Guard','Single Leg X','trans','Single leg X entry'); s('Closed Guard','Kimura','sub','Kimura'); s('Closed Guard','Footlock','sub','Footlock'); s('Closed Guard','Half Guard','trans','Opponent knee slice',"top")
s('Open Guard','Closed Guard','trans','Recover closed guard'); s('Open Guard','De La Riva','trans','Hook leg'); s('Open Guard','Spider Guard','trans','Grips on sleeves'); s('Open Guard','Butterfly','trans','Sit up'); s('Open Guard','X Guard','trans','Under the leg'); s('Open Guard','Triangle','sub','Triangle'); s('Open Guard','Reverse De La Riva','trans','Hook other side')
s('Butterfly','X Guard','sweep','Butterfly to X guard sweep'); s('Butterfly','Single Leg X','sweep','Butterfly to single leg X sweep'); s('Butterfly','Back Control','trans','Arm drag take back'); s('Butterfly','Mount','sweep','Sweep to mount'); s('Butterfly','Half Butterfly','trans','Half butterfly'); s('Butterfly','Armlock','sub','Straight armlock')
s('Half Butterfly','Mount','pass','Pass to mount','top'); s('Half Butterfly','Armlock','sub','Armlock')
s('Sit-Up Guard','Back Control','trans','Back take')
s('X Guard','Back Control','trans','Back take'); s('X Guard','Footlock','sub','Honey hole / footlock'); s('X Guard','Mount','sweep','Sweep to top')
s('Single Leg X','Toe Hold','sub','Toe hold'); s('Single Leg X','Heel Hook','sub','Heel hook'); s('Single Leg X','X Guard','sweep','Single leg X to X guard sweep')
s('De La Riva','Back Control','trans','Back take'); s('De La Riva','X Guard','trans','To X guard'); s('De La Riva','Single Leg X','trans','To single leg X')
s('Reverse De La Riva','Back Control','trans','Berimbolo')
s('Spider Guard','Omoplata','sub','Omoplata'); s('Spider Guard','Triangle','sub','Triangle'); s('Spider Guard','Armlock','sub','Bicep slicer / wristlock')
s('Collar & Sleeve','Triangle','sub','Triangle'); s('Collar & Sleeve','Omoplata','sub','Omoplata')
s('50/50','Heel Hook','sub','Heel hook'); s('50/50','Toe Hold','sub','Toe hold'); s('Omoplata','Armlock','sub','Omoplata to armlock'); s('Omoplata','50/50','trans','Omoplata to 50/50'); s('Triangle','Armlock','sub','Triangle to armlock'); s('Triangle','Omoplata','sub','Triangle to omoplata')
s('Half Guard','Closed Guard','trans','Replace closed guard'); s('Half Guard','Back Control','trans','Back take'); s('Half Guard','Butterfly','sweep','Shell to butterfly sweep'); s('Half Guard','Mount','pass','Pass to mount','top'); s('Half Guard','Side Control','pass','Half guard pass','top'); s('Half Guard','Kimura','sub','Kimura','top'); s('Half Guard','Kneebar','sub','Kneebar'); s('Half Guard','Armlock','sub','Armlock','top'); s('Half Guard','Open Guard','trans','Recover open guard'); s('Half Guard','Single Leg X','sweep','Sweep to top')
s('Knee Slice','Side Control','pass','Knee slice pass','top'); s('Knee Slice','Half Guard','trans','Opponent keeps half guard','bottom')
s('Side Control','Mount','trans','Side control to mount','top'); s('Side Control','Back Control','trans','Back take','top'); s('Side Control','Knee on Belly','trans','Knee on belly','top'); s('Side Control','North South','trans','Walk to north south','top'); s('Side Control','Armlock','sub','Armlock','top'); s('Side Control','Kimura','sub','Kimura','top'); s('Side Control','Turtle','escape','Escape to turtle','bottom'); s('Side Control','Half Guard','escape','Recapture half guard','bottom'); s('Side Control','Closed Guard','escape','Recover guard','bottom'); s('Side Control','Open Guard','escape','Escape to open guard','bottom')
s('Knee on Belly','Armlock','sub','Armlock','top'); s('Knee on Belly','Side Control','escape','Opponent escapes','bottom')
s('Mount','Technical Mount','trans','Technical mount','top'); s('Mount','S Mount','trans','S mount','top'); s('Mount','Armlock','sub','Mounted armlock','top'); s('Mount','Back Control','trans','Gift wrap / back take','top'); s('Mount','Half Guard','escape','Escape to half guard','bottom'); s('Mount','Closed Guard','escape','Escape to closed guard','bottom'); s('Mount','Footlock','sub','Footlock off mount escape','bottom')
s('S Mount','Armlock','sub','Armlock','top'); s('S Mount','Triangle','sub','Triangle','top'); s('S Mount','Back Control','trans','Flattened back control','top')
s('Technical Mount','Armlock','sub','Armbar','top'); s('North South','Kimura','sub','Kimura','top')
s('Back Control','Armlock','sub','Armlock from the back','top'); s('Back Control','Turtle','escape','Escape to turtle','bottom'); s('Back Control','Closed Guard','escape','Escape to guard','bottom'); s('Back Control','Mount','trans','Back to mount','top')
s('Turtle','Half Guard','escape','Sit guard / roll to guard','bottom'); s('Turtle','Closed Guard','escape','Roll to guard','bottom'); s('Turtle','Open Guard','escape','Sit out to guard','bottom')
s('Crucifix','Back Control','trans','Back control','top'); s('Truck','Calf Lock','sub','Calf slicer','top'); s('Truck','Heel Hook','sub','Twister / heel hook','top')
s('Standing','Closed Guard','trans','Pull guard','any'); s('Standing','Open Guard','trans','Pull guard / sit','any'); s('Standing','Side Control','trans','Takedown','top'); s('Standing','Turtle','trans','Takedown to turtle','top'); s('Standing','Half Guard','trans','Takedown to half guard','top'); s('Standing','Back Control','trans','Back take from standing','top'); s('Standing','Mount','trans','Takedown to mount','top')
for a,b,t,l,r in S: addedge(a,b,l,r,'suggested',t)
# ---- moves: which technique takes you from one position to the next
# Every sweep, pass, transition and escape in a position's notes is given the position it normally ends in.
# "named" = the technique's own name says where it ends (back take, sweep to mount, X guard sweep ...).
# "usual" = the name is silent, so this is where that kind of move normally ends (a guard pass: side control).
# Moves that stay in the same position (defending a submission, troubleshooting notes) get no destination.
SKIP=re.compile(r'troubleshoot|counter|defen[cs]e|detail|avoid|prevent|stalling|^option \d|^(high|low) mount$|^(armlock|americana)$|^escape second|^(clear|fall on)')
SUBDEST=[('arm ?lock|armbar','Armlock'),('triangle','Triangle'),('omoplata','Omoplata'),('kimura','Kimura'),('foot ?lock','Footlock'),('heel ?hook','Heel Hook'),('toe ?hold','Toe Hold'),('knee ?bar','Kneebar'),('calf','Calf Lock')]
NAMED=[('single leg takedown|takedown','Standing'),('back take|take back|back control|truck entries','Back Control'),
       ('mount','Mount'),('to regular x|to x ?guard|x ?guard sweep','X Guard'),('to single leg x|single leg x guard sweep','Single Leg X'),
       ('to butterfly','Butterfly'),('knee slice|knee cut','Side Control'),('^closed guard$','Closed Guard')]
ESC_DEFAULT={'Mount':'Half Guard','Technical Mount':'Half Guard','S Mount':'Half Guard','Side Control':'Half Guard','North South':'Half Guard','Back Control':'Half Guard','Turtle':'Open Guard'}
def where(p,role,t):
    """(destination, 'named' or 'usual') or None"""
    n=t['n'].lower(); k=t['k']; fam=FAMILY.get(p)
    if t.get('ref') or k not in('sub','sweep','pass','trans','escape') or SKIP.search(n): return None
    if k=='escape':
        if fam not in('Dominant','Neutral') or role!='bottom': return None
        if not re.search(r'escape|hip shovel|backdoor|scoop',n): return None
        if re.search(r'choke|armlock|americana|kimura|triangle|omoplata|footlock|heel|kneebar|lock',n): return None
        return (ESC_DEFAULT.get(p),'usual') if ESC_DEFAULT.get(p) else None
    if k=='sub' or re.search(r'to arm ?lock|^(modified |straight |lapel )?arm ?lock|armlock (from|off|while|variation)',n):
        if 'arm triangle' in n or 'choke' in n and k!='sub': return None
        for rx,b in SUBDEST:
            if re.search(rx,n) and b!=p: return (b,'named')
        return None
    for rx,b in NAMED:
        if re.search(rx,n) and b!=p and not (b=='Mount' and p in('Mount','Technical Mount','S Mount') and k!='trans'):
            if b=='Mount' and re.search(r'technical|s mount',n): continue
            return (b,'named')
    if k=='pass' and role=='top': return ('Side Control','usual')
    if k=='sweep': return ('Mount' if p=='Closed Guard' else 'Side Control','usual') if fam=='Guard' else None
    return None
def flat_t(l):
    for t in l:
        yield t
        yield from flat_t(t.get('ch',[]))
MOVES=0
for p,pd in POSOUT.items():
    for role in('top','bottom','any'):
        for t in flat_t(pd['roles'][role]):
            w=where(p,role,t)
            if not w or w[0] not in POSOUT or w[0]==p: continue
            t['to']=w[0]
            if w[1]=='usual': t['u']=1
            e=EDG.setdefault((p,w[0]),{'a':p,'b':w[0],'labels':[],'src':'yours','roles':[],'t':None})
            e['src']='yours'
            if role!='any' and role not in e['roles']: e['roles'].append(role)
            e.setdefault('moves',[])
            if norm(t['n']) not in [norm(m['n']) for m in e['moves']]:
                m={'n':t['n'],'k':t['k'],'r':role}
                if w[1]=='usual': m['u']=1
                e['moves'].append(m); MOVES+=1
            if not e['t']: e['t']={'sub':'sub','sweep':'sweep','pass':'pass','escape':'escape'}.get(t['k'],'trans')
print('moves',MOVES)
EL=[]
for e in EDG.values():
    e['labels']=e['labels'][:4]
    EL.append(e)
FRAMEWORKS=[
 {'name':'The 5 Ps of Sweeping','where':'Guard bottom','items':[['POST','Take away their post in the direction you want to sweep'],['POSTURE','Make sure their posture suits your sweep'],['POSITION','Put your hips above yours or above theirs'],['PIVOT','Pivot their upper body (turn the shoulders)'],['PROTECT','Protect yourself']]},
 {'name':'B.O.S.S. (half guard)','where':'Half Guard','items':[['TOP','Flatten their back. Do not let them get to side and shoulders'],['BOTTOM','Do not get flattened. Get to side and shoulders']]},
 {'name':'The 4 Keys (underhook)','where':'Half Guard bottom','items':[['1','Free the knee: rotate hips'],['2','Head control'],['3','Weight'],['4','Legs']]},
 {'name':'Passing ladder','where':'Guard top','items':[['1','Open the legs, or clear the soles/insteps'],['2','Control the legs'],['3','Control the hips'],['4','Control the upper body'],['5','Secure the pass']]},
 {'name':'Closed guard hip angle','where':'Closed Guard bottom','items':[['0°','Flower sweep, X-collar, guillotine'],['45°','Scissor sweep, omoplata, loop choke, kimura, armbar, triangle'],['90°','Xanji'],['90°+','Hip bump, bridge and roll, kimura']]},
]
ALIAS=dict(ALIAS); ALIAS.update({'heel hook':'Heel Hook','heelhook':'Heel Hook','standing':'Standing','toe hold':'Toe Hold','calf lock':'Calf Lock','kimura':'Kimura','sit up guards':'Sit-Up Guard'})
out={'alias':ALIAS,'positions':list(POSOUT.values()),'edges':EL,'frameworks':FRAMEWORKS,'unplaced':unplaced}
write_js(out)

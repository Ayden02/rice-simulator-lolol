import json, math, random
from geo import *
from shapely.geometry import Polygon, LineString, Point, MultiPolygon, box
from shapely.ops import unary_union, polygonize
from shapely.strtree import STRtree
random.seed(1912)
R=lambda v,n=1: round(v,n)
def flat(coords,n=1):
    o=[]
    for x,z in coords: o+= [R(x,n),R(z,n)]
    return o
def ring(P,n=2,simp=0.12):
    P2=P.simplify(simp) if simp else P
    if P2.is_empty or not isinstance(P2,Polygon): P2=P
    return flat(list(P2.exterior.coords)[:-1],n), [flat(list(i.coords)[:-1],n) for i in P2.interiors if Polygon(i).area>6]
def polys(G):
    if G.is_empty: return []
    if isinstance(G,Polygon): return [G]
    return [g for g in getattr(G,'geoms',[]) if isinstance(g,Polygon) and g.area>1]

WAYS=RAW['ways']; ONC=CAMPUS.buffer(25)
RENAME={'Abercrombie Engineering Laboratory':"Ralph S. O'Connor Building for Engineering and Science",
        'Maxfield Hall':'Mechanical Engineering Building',
        'Robert and Katherine Maxfield Hall':'Maxfield Hall'}
HOV={'Lovett Hall':13,'Fondren Library':24,'BioScience Research Collaborative':44,'Howard Keck Hall':16,'Duncan Hall':17,
     'Tudor Fieldhouse and Youngkin Center':17,'Waltrip Indoor Training Center':15,'Gibbs Recreation and Wellness Center':15,
     "Ralph S. O'Connor Building for Engineering and Science":24,'Brochstein Pavilion':6,'Rice Memorial Center':10,
     'Brockman Hall for Physics':18,'Alice Pratt Brown Hall':15,'Sewall Hall':15,'Herzstein Hall':15,'M.D. Anderson Hall':13,
     'Central Plant':11,'South Plant':11,'Baker College Tower':20,'McMurtry College':17,'Duncan College':17,'Martel College':17,
     'Jones College':16,'Brown College':24,'Wiess College':14,'Hanszen New Wing':14,'Hanszen Old Wing':13,'Kraft Hall':17,
     'Brian Patterson Sports Performance Center':12,'Sarofim Hall':15,'Moody Center for the Arts':11,'Cohen House':8}
FLAT={'BioScience Research Collaborative','Gibbs Recreation and Wellness Center','Brockman Hall for Physics','Waltrip Indoor Training Center',
      'Brian Patterson Sports Performance Center','Kraft Hall',"Ralph S. O'Connor Building for Engineering and Science",'Oshman Engineering Design Kitchen',
      'Central Plant','Solar Studios','Sarofim Hall','Lovett College','Chao College','South Main Servery','Rice Memorial Center','John L. Cox Fitness Center',
      'Rice University Public Safety','Delivery Services and Parking','Greenbriar Building','Farnsworth Pavilion','Rice Bikes','West Servery','Duncan College','McMurtry College','Wiess College'}
GLASS={'Brochstein Pavilion','BioScience Research Collaborative','Moody Center for the Arts'}

# ---------- buildings
blds=[]
def add_building(P,t,oid):
    if P is None or P.is_empty or P.area<12: return
    name=t.get('name'); name=RENAME.get(name,name)
    kind=t.get('building','yes'); on=ONC.contains(P.centroid)
    lv=None
    try: lv=float(t.get('building:levels','').split(';')[0])
    except: pass
    h=None
    try: h=float(t.get('height','').replace('m','').strip())
    except: pass
    est=h is None
    if h is None:
        if name in HOV: h=HOV[name]
        elif lv: h=lv*(4.0 if on else 3.3)+1.5
        elif kind in('house','detached','residential'): h=6.2+ (hash(oid)%10)/10.0
        elif kind in('garage','carport','roof','greenhouse','stable'): h=3.2
        elif kind=='grandstand': h=9
        elif kind=='parking': h=14
        elif kind=='hospital': h=38
        elif kind in('university','college','dormitory','school'): h=13.5 if on else 16
        elif on: h=4.5 if (P.area<160 or (name or '').startswith(('MOD','PCF'))) else 8.5
        else: h=7.5 if P.area<600 else 12
    rs=t.get('roof:shape')
    if name in FLAT or kind in('roof','parking','carport','grandstand','greenhouse','hospital','garage'): roof='flat'
    elif rs in('hipped','gabled','pyramidal'): roof='tile'
    elif rs: roof='flat'
    elif on: roof='tile' if (kind in('university','dormitory','house','college','detached','residential') or name) and h<=21 and P.area<6500 else 'flat'
    else: roof='tile' if kind in('house','detached','residential') or (kind=='yes' and P.area<420 and h<9) else 'flat'
    style='glass' if name in GLASS else ('canopy' if kind in('roof','carport') else ('brick' if on and kind not in('parking',) else ('house' if kind in('house','detached','residential') or (not on and P.area<420 and h<9) else 'city')))
    if on and kind=='parking': style='city'
    b={'id':oid,'n':name,'h':R(h,1),'k':style,'on':1 if on else 0,'P':P,'roof':roof}
    blds.append(b)
for w in WAYS:
    if 'building' in w['t']: add_building(poly(w['g']),w['t'],w['id'])
for r in RAW['rels']:
    outs=[LineString(xz(m['g'])) for m in r['m'] if m['r']=='outer' and len(m['g'])>=4]
    if not outs: continue
    O=unary_union(list(polygonize(unary_union(outs))))
    for m in r['m']:
        if m['r']=='inner':
            ip=poly(m['g'])
            if ip is not None: O=O.difference(ip)
    for P in polys(O): add_building(P,r['t'],r['id'])
# drop exact duplicates (way also member of a relation)
seen=[];out=[]
for b in sorted(blds,key=lambda b:-b['P'].area):
    c=b['P'].representative_point()
    if any(s['P'].contains(c) and s['P'].intersection(b['P']).area>0.8*b['P'].area for s in seen): continue
    seen.append(b)
blds=seen
print('buildings',len(blds),'on campus',sum(b['on'] for b in blds))

# ---------- sallyport
byname=lambda n:[b for b in blds if b['n']==n]
park=lambda n:[poly(w['g']) for w in WAYS if w['t'].get('name')==n and w['t'].get('leisure')=='park'][0]
QUAD=park('Academic Quadrangle'); FC=park("Rice Founder's Court")
lov=byname('Lovett Hall')[0]
a=FC.centroid; q=QUAD.centroid
dx,dz=q.x-a.x,q.y-a.y; L=math.hypot(dx,dz); ux,uz=dx/L,dz/L
axis=LineString([(a.x-ux*40,a.y-uz*40),(q.x+ux*40,q.y+uz*40)])
hit=axis.intersection(lov['P'])
assert not hit.is_empty, 'sallyport axis misses Lovett Hall'
mid=hit.centroid; frac=lov['P'].exterior.project(mid)
print('sallyport crossing length',R(hit.length,1),'at',R(mid.x),R(mid.y),'lovett bounds',[R(v) for v in lov['P'].bounds])
corr=LineString([(mid.x-ux*30,mid.y-uz*30),(mid.x+ux*30,mid.y+uz*30)]).buffer(3.0,cap_style=2)
tower=LineString([(mid.x-ux*30,mid.y-uz*30),(mid.x+ux*30,mid.y+uz*30)]).buffer(8.5,cap_style=2).intersection(lov['P'])
parts=polys(lov['P'].difference(corr))
print('lovett parts',[R(p.area) for p in parts])
blds.remove(lov)
for i,p in enumerate(parts):
    blds.append({**lov,'P':p,'id':f"lov{i}"})
SALLY={'c':[R(mid.x,2),R(mid.y,2)],'u':[R(ux,4),R(uz,4)],'w':6.0,'len':R(hit.length,2),'clear':7.0,'h':lov['h'],'towerH':lov['h']+7,
       'tower':ring(tower,2,0)[0]}

# ---------- roofs (inset rings)
for b in blds:
    P=b['P']; b['inset']=None
    if b['roof']=='tile':
        for d in (3.6,2.6,1.8,1.1):
            I=P.buffer(-d,join_style=2)
            ps=polys(I)
            if ps and sum(p.area for p in ps)>0.12*P.area:
                b['inset']=[ring(p,2,0.1) for p in ps]; b['rise']=R(d*0.62,2); break
        if not b['inset']: b['roof']='flat'

# ---------- roads & paths
roads=[];paths=[];paved=[]
RW={'primary':15,'primary_link':7,'secondary':12,'tertiary':9,'residential':7,'unclassified':7,'service':4.6}
PW={'footway':2.3,'path':1.8,'cycleway':2.6,'steps':2.3,'pedestrian':5}
for w in WAYS:
    t=w['t']; hw=t.get('highway')
    if not hw or t.get('tunnel') in('yes','building_passage') and hw in RW: continue
    p=xz(w['g'])
    if len(p)<2: continue
    closed=p[0]==p[-1] and len(p)>3
    if hw in PW and closed and (t.get('area')=='yes' or hw=='pedestrian'):
        P=poly(w['g'])
        if P is not None: paved.append(ring(P,1)[0]); continue
    ls=LineString(p).simplify(0.15)
    if hw in RW:
        wd=RW[hw]; 
        if t.get('service') in('parking_aisle','driveway'): wd=3.8
        roads.append({'w':wd,'k':0 if hw=='service' else 1,'n':t.get('name'),'p':flat(ls.coords)})
    elif hw in PW:
        paths.append({'w':PW[hw],'p':flat(p if ONC.intersects(ls) else ls.coords),'on':1 if ONC.intersects(ls) else 0})
print('roads',len(roads),'paths',len(paths),'paved',len(paved))

# ---------- areas
areas={k:[] for k in('grass','wood','water','pool','pitch','court','parking','sand','track','garden')}
named=[]; geom={k:[] for k in areas}
for w in WAYS:
    t=w['t']; P=None
    k=None
    if t.get('landuse') in('grass','recreation_ground','village_green','flowerbed') or t.get('leisure') in('park',) or t.get('natural')=='scrub': k='grass'
    elif t.get('leisure')=='garden': k='garden'
    elif t.get('natural')=='wood' or t.get('landuse')=='forest': k='wood'
    elif t.get('leisure')=='swimming_pool': k='pool'
    elif t.get('natural')=='water' or (t.get('amenity')=='fountain'): k='water'
    elif t.get('leisure')=='pitch': k='court' if t.get('sport') in('tennis','basketball','volleyball','pickleball') else 'pitch'
    elif t.get('amenity')=='parking' and 'building' not in t: k='parking'
    elif t.get('natural')=='sand': k='sand'
    elif t.get('leisure')=='track': k='track'
    if not k: continue
    P=poly(w['g'])
    if P is None or P.area<4: continue
    if k=='pitch' and t.get('sport')=='baseball': pass
    areas[k].append({'p':ring(P,1,0.2)[0],'s':t.get('sport')} if k in('pitch','court') else ring(P,1,0.2)[0]); geom[k].append(P)
    if t.get('name') and k in('grass','garden') :
        nm={'Herztein Field':'Herzstein Field',"Rice Founder's Court":"Founder's Court"}.get(t['name'],t['name'])
        named.append({'n':nm,'c':flat([P.centroid.coords[0]]),'p':ring(P,1,0.5)[0]})
print({k:len(v) for k,v in areas.items()})

# ---------- stadium
st=[w for w in WAYS if w['t'].get('name')=='Rice Stadium'][0]; SP=poly(st['g'])
field=[P for P in geom['pitch'] if SP.contains(P.centroid)]
print('stadium area',R(SP.area),'pitches inside',[R(f.area) for f in field])
gs=[b for b in blds if SP.buffer(5).contains(b['P'].centroid)]
print('stadium buildings',[(b['n'],R(b['P'].area),b['h']) for b in gs])
for b in gs: blds.remove(b)
F=max(field,key=lambda f:f.area) if field else SP.buffer(-60)
inner=F.buffer(14,join_style=1).simplify(1.0)
bowl=unary_union([g['P'] for g in gs]+[inner.buffer(1)]) if gs else SP
bowl=max(polys(bowl.buffer(2).buffer(-2)),key=lambda p:p.area).simplify(0.6)
STAD={'c':flat([F.centroid.coords[0]])}
band=Polygon(bowl.exterior).difference(inner)
d=1.25; rise=0.42; i=0; ntier=0
while True:
    a=inner.buffer(i*d,join_style=1); b2=inner.buffer((i+1)*d,join_style=1)
    capped=(i+1)*rise>=19.5
    reg=band.difference(a) if capped else band.intersection(b2.difference(a))
    for P in polys(reg):
        if P.area>3: blds.append({'id':'st%d'%i,'n':None,'h':R((i+1)*rise,2),'k':'stand','on':1,'P':P.simplify(0.25),'roof':'flat'}); ntier+=1
    if capped or reg.is_empty: break
    i+=1
print('stadium tiers',ntier,'top',(i+1)*rise)
named.append({'n':'Rice Stadium','c':flat([F.centroid.coords[0]]),'p':ring(Polygon(bowl.exterior),1,1.0)[0]})

# ---------- pois
pois=[]
OUT={'sculpture','statue','installation','skyspace'}
INDOOR={'Meeting','Suite from Aten Reign','Lift','Endeavor','Ladder descending a staircase','Radiant Pathway','Mirror' if False else '__'}
for n in RAW['nodes']:
    t=n['t']; (x,z),=xz(n['p'])
    if not ONC.contains(Point(x,z)): continue
    inside=any(b['P'].contains(Point(x,z)) for b in blds)
    if t.get('tourism')=='artwork':
        if t.get('artwork_type') not in OUT or inside or t.get('name') in INDOOR: continue
        k='sky' if t.get('artwork_type')=='skyspace' else ('heizer' if t.get('name','').startswith('45') else 'art')
        pois.append({'k':k,'n':t.get('name'),'a':t.get('artist_name'),'c':[R(x),R(z)]})
    elif t.get('amenity')=='fountain' and not inside:
        pois.append({'k':'fountain','n':t.get('name') or 'Fountain','c':[R(x),R(z)]})
    elif t.get('memorial')=='statue': pois.append({'k':'art','n':t.get('name'),'a':t.get('artist_name'),'c':[R(x),R(z)]})
pois.append({'k':'willy','n':"William Marsh Rice statue (“Willy’s Statue”)",'a':'John Angel','c':[R(q.x),R(q.y)]})
mx=[b for b in blds if b['n']=='Maxfield Hall'][0]; cp=[b for b in blds if b['n']=='Central Plant'][0]
from shapely.ops import nearest_points
p1,p2=nearest_points(mx['P'],cp['P']); cam=((p1.x+p2.x)/2,(p1.y+p2.y)/2)
pois.append({'k':'campanile','n':'The Campanile','c':[R(cam[0]),R(cam[1])]})
print('pois',len(pois),[p['n'] for p in pois])

# ---------- trees
trees=[]
for n in RAW['nodes']:
    if n['t'].get('natural')=='tree': trees.append(xz(n['p'])[0])
for w in WAYS:
    if w['t'].get('natural')=='tree_row':
        ls=LineString(xz(w['g'])); d=4
        while d<ls.length: p=ls.interpolate(d); trees.append((p.x,p.y)); d+=11
real=len(trees)
bt=STRtree([b['P'] for b in blds]); bl=[b['P'] for b in blds]
lines=[LineString(list(zip(r['p'][0::2],r['p'][1::2]))).buffer(r['w']/2+2.2) for r in roads]+[LineString(list(zip(r['p'][0::2],r['p'][1::2]))).buffer(r['w']/2+1.3) for r in paths]
block=unary_union(lines+[P.buffer(3) for k in('pitch','court','water','pool','parking','track','sand') for P in geom[k]]+[Polygon(list(zip(p[0::2],p[1::2]))).buffer(1.5) for p in paved]+[bowl.buffer(6),QUAD.centroid.buffer(14)])
from shapely.prepared import prep
pb=prep(block)
OPEN=[poly(w['g']) for w in WAYS if w['t'].get('leisure')=='park' and ('ield' in w['t'].get('name','') or w['t'].get('name') in('Academic Quadrangle',"Rice Founder's Court"))]
openU=prep(unary_union([o for o in OPEN if o is not None]))
grid={}
def ok(x,z,md):
    gx,gz=int(x//12),int(z//12)
    for i in range(gx-1,gx+2):
        for j in range(gz-1,gz+2):
            for (a,b) in grid.get((i,j),()):
                if (a-x)**2+(b-z)**2<md*md: return False
    return True
def put(x,z): grid.setdefault((int(x//12),int(z//12)),[]).append((x,z)); trees.append((x,z))
for (x,z) in list(trees): grid.setdefault((int(x//12),int(z//12)),[]).append((x,z))
def scatter(P,per,md):
    n=int(P.area/per); x0,z0,x1,z1=P.bounds; tries=0; got=0; pp=prep(P)
    while got<n and tries<n*12:
        tries+=1; x=random.uniform(x0,x1); z=random.uniform(z0,z1); pt=Point(x,z)
        if not pp.contains(pt) or pb.contains(pt) or openU.contains(pt) or not ok(x,z,md): continue
        if any(bl[i].distance(pt)<3.5 for i in bt.query(pt.buffer(4))): continue
        put(x,z); got+=1
for P in geom['wood']: scatter(P,70,6)
for k in('grass','garden'):
    for P in geom[k]:
        if ONC.intersects(P) or P.area>400: scatter(P,330,9)
print('trees',len(trees),'mapped/rows',real)

# ---------- colleges
COL=['Baker College','Will Rice College','Hanszen College','Wiess College','Jones College','Brown College','Lovett College','Sid Richardson College','Martel College','McMurtry College','Duncan College','Chao College']
ALIAS={'Baker College':['Baker Old','Baker College Commons','Baker New New','Baker College Tower','Baker Fourth and Fifth'],'Will Rice College':['Will Rice College Old Dorm','Will Rice College New Dorm','Will Rice College Commons'],'Hanszen College':['Hanszen Old Wing','Hanszen New Wing']}
colleges=[]
for c in COL:
    ps=[b['P'] for b in blds if b['n']==c or b['n'] in ALIAS.get(c,[])]
    assert ps, c
    U=unary_union(ps); cc=U.centroid
    rad=max(math.hypot(x-cc.x,y-cc.y) for g in polys(U) for x,y in g.exterior.coords)
    colleges.append({'n':c,'c':[R(cc.x),R(cc.y)],'r':R(rad+10)})
print([(c['n'],c['c'],c['r']) for c in colleges])

world={'v':1,'origin':[LAT0,LON0],'campus':flat(CAMPUS.exterior.coords),
 'buildings':[{'n':b['n'],'h':b['h'],'k':b['k'],'on':b['on'],'p':ring(b['P'],2,0.1)[0],'q':ring(b['P'],2,0.1)[1],'r':b.get('inset'),'ri':b.get('rise',0)} for b in blds],
 'roads':roads,'paths':paths,'paved':paved,'areas':areas,'named':named,'pois':pois,'trees':flat(trees),'colleges':colleges,'sally':SALLY,
 'spawn':[R(q.x-ux*40),R(q.y-uz*40)],'quadAxis':[R(ux,4),R(uz,4)]}
s=json.dumps(world,separators=(',',':'))
open('data/world_base.json','w').write(s); print('world.json',len(s))

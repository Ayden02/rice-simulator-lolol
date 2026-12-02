import json, math
from shapely.geometry import Polygon, LineString, Point, MultiPolygon
from shapely.ops import unary_union, polygonize, linemerge
RAW=json.load(open('data/osm_raw.json'))
def ll(g): return [(g[i]/1e7+29.71, g[i+1]/1e7-95.42) for i in range(0,len(g),2)]
camp=[w for w in RAW['ways'] if w['t'].get('amenity')=='university' and w['t'].get('name')=='Rice University'][0]
cl=ll(camp['g']); LAT0=sum(p[0] for p in cl)/len(cl); LON0=sum(p[1] for p in cl)/len(cl)
KX=111320*math.cos(math.radians(LAT0)); KZ=110574
def xz(g): return [((lo-LON0)*KX, -(la-LAT0)*KZ) for la,lo in ll(g)]
CAMPUS=Polygon(xz(camp['g']))
def poly(g):
    p=xz(g)
    if len(p)<4 or p[0]!=p[-1]: return None
    P=Polygon(p)
    if not P.is_valid: P=P.buffer(0)
    if P.is_empty: return None
    if isinstance(P,MultiPolygon): P=max(P.geoms,key=lambda a:a.area)
    return P

# Adds roof-eave outlines to data/world_base.json (from build.py) and writes the game's world.json.
import json
from shapely.geometry import Polygon
W = json.load(open('data/world_base.json')); n = 0
for b in W['buildings']:
    if b.get('r'):
        P = Polygon(list(zip(b['p'][0::2], b['p'][1::2])))
        if not P.is_valid: continue
        E = P.buffer(0.6 if b['on'] else 0.4, join_style=2)
        if E.geom_type == 'Polygon':
            c = list(E.exterior.coords)[:-1]; b['e'] = [round(v, 2) for xy in c for v in xy]; n += 1
json.dump(W, open('../world.json', 'w'), separators=(',', ':')); print('eaves', n)

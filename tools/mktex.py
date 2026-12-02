import numpy as np
from PIL import Image, ImageDraw, ImageFilter
rs=np.random.RandomState(1912)
def fbm(n,beta=2.0,seed=0,aniso=(1,1)):
    r=np.random.RandomState(seed); fx=np.fft.fftfreq(n)[:,None]*aniso[0]; fy=np.fft.fftfreq(n)[None,:]*aniso[1]
    f=np.sqrt(fx*fx+fy*fy); f[0,0]=1; amp=1/f**(beta/2); amp[0,0]=0
    x=np.fft.ifft2(amp*np.exp(2j*np.pi*r.rand(n,n))).real; x-=x.min(); return x/x.max()
def blur(a,s):
    k=np.fft.fftfreq(a.shape[0])[:,None]**2+np.fft.fftfreq(a.shape[1])[None,:]**2
    return np.fft.ifft2(np.fft.fft2(a)*np.exp(-2*(np.pi*s)**2*k)).real
def normal(h,strength):
    dx=(np.roll(h,-1,1)-np.roll(h,1,1))*strength; dy=(np.roll(h,-1,0)-np.roll(h,1,0))*strength
    n=np.dstack([-dx,dy,np.ones_like(h)]); n/=np.linalg.norm(n,axis=2,keepdims=True); return ((n*0.5+0.5)*255).astype(np.uint8)
def save(name,alb,h,strength,q=86):
    Image.fromarray(np.clip(alb,0,255).astype(np.uint8)).save(f'../tex/{name}_a.jpg',quality=q)
    Image.fromarray(normal(h,strength)).save(f'../tex/{name}_n.jpg',quality=90)
hexc=lambda s:np.array([int(s[i:i+2],16) for i in (1,3,5)],float)
# ---- brick (1024 = 1.6 m): 8 bricks x 24 courses, running bond
N=1024; cols,rows=8,24; bw=N/cols; bh=N/rows; m=4
yy,xx=np.mgrid[0:N,0:N]; row=(yy//bh).astype(int); xo=(xx+(row%2)*bw/2)%N; col=(xo//bw).astype(int)
ix=xo-col*bw; iy=yy-row*bh; mortar=(ix<m)|(iy<m)
pal=np.array([hexc(c) for c in ['#b8705a','#c88668','#d0a07a','#a86450','#c07a60','#d8b490','#b06a54','#c89070','#9c5c4a']]); wts=np.array([.17,.17,.12,.12,.14,.06,.1,.08,.04])
bid=rs.choice(len(pal),size=(rows,cols),p=wts); bj=rs.rand(rows,cols)*0.16+0.92
alb=pal[bid[row,col]]*bj[row,col][...,None]
g=fbm(N,1.2,1); g2=fbm(N,2.4,2)
alb=alb*(0.86+0.28*g[...,None])*(0.92+0.16*g2[...,None]); alb[mortar]=hexc('#d9cdb8')*(0.9+0.2*g[mortar][:,None])
h=np.where(mortar,0.0,1.0); h=blur(h,1.3)+0.25*g+0.1*(bj[row,col]-1)
save('brick',alb,h,3.2)
# ---- roof tile (1024 = 2.4 m): barrel tiles 8 across, 6 rows; v up = upslope (image row 0 = top = upslope)
cols,rows=8,6; u=xx/N*cols; v=yy/N*rows; row=np.floor(v).astype(int); col=np.floor(u).astype(int)
prof=np.abs(np.sin(np.pi*u)); fr=v-row
pal=np.array([hexc(c) for c in ['#b55a3c','#c26a45','#a44e36','#cc7a52','#b8623f','#9a4a34']]); tid=rs.choice(len(pal),size=(rows,cols))
alb=pal[tid[row,col]]*(0.8+0.3*fbm(N,1.5,3)[...,None])*(0.72+0.28*prof[...,None])*(0.86+0.14*np.clip(1-fr*1.0,0,1)[...,None])
edge=(fr>0.94); alb[edge]*=0.62
h=prof*1.0+ (1-fr)*0.35+0.08*fbm(N,1.5,4)
save('tile',alb,h,5.0)
# ---- lawn (1024 = 5 m)
a=fbm(N,2.6,5); b=fbm(N,1.0,6,(1,3)); c=fbm(N,0.4,7)
t=np.clip(0.55*a+0.3*b+0.15*c,0,1)
c1,c2,c3=hexc('#3f6a2a'),hexc('#5f8f3a'),hexc('#7da64a')
alb=np.where(t[...,None]<0.5,c1+(c2-c1)*(t[...,None]*2),c2+(c3-c2)*((t[...,None]-0.5)*2)); alb*= (0.9+0.2*c[...,None])
save('lawn',alb,0.6*b+0.4*c+0.5*a,2.2)
# ---- asphalt (512 = 3 m)
N=512; a=fbm(N,0.3,8); b=fbm(N,2.2,9); sp=(rs.rand(N,N)>0.965)
alb=np.ones((N,N,3))*hexc('#4b4c50')*(0.82+0.3*a[...,None])*(0.9+0.2*b[...,None]); alb[sp]=hexc('#8c8c8c')
save('asphalt',alb,a+0.3*b,2.6)
# ---- path concrete w/ exposed aggregate (512 = 3 m), joints every 1.5 m
a=fbm(N,0.2,10); b=fbm(N,2.4,11); alb=np.ones((N,N,3))*hexc('#cdc2b0')*(0.9+0.16*b[...,None])
for colr,p in [('#a08a70',0.06),('#8a7a6a',0.04),('#e6dccb',0.05),('#b79a84',0.04)]:
    mk=blur((rs.rand(N,N)<p).astype(float),0.8)>0.12; alb[mk]=hexc(colr)*(0.9+0.2*a[mk][:,None])
yy,xx=np.mgrid[0:N,0:N]; joint=((xx%256)<3)|((yy%256)<3); alb[joint]*=0.7
h=0.8*a+0.3*b; h[joint]-=1.2
save('path',alb,h,2.0)
# ---- limestone / stucco (512 = 2 m)
a=fbm(N,1.6,12); b=fbm(N,0.4,13); alb=np.ones((N,N,3))*hexc('#e1d7c2')*(0.9+0.14*a[...,None])*(0.96+0.08*b[...,None])
save('stone',alb,0.6*a+0.4*b,1.2)
# ---- flat roof gravel (512 = 3 m)
a=fbm(N,0.1,14); b=fbm(N,2.0,15); alb=np.ones((N,N,3))*hexc('#bdb8ad')*(0.8+0.3*a[...,None])*(0.9+0.2*b[...,None])
save('gravel',alb,a,2.2)
# ---- bark (512 = 1.2 m around x 2.4 m up)
a=fbm(N,1.8,16,(4,0.7)); b=fbm(N,0.6,17); r=np.clip((a-0.35)*2.2,0,1)
alb=(hexc('#3c332c')+(hexc('#7d6f62')-hexc('#3c332c'))*r[...,None])*(0.85+0.3*b[...,None])
save('bark',alb,r+0.2*b,3.5)
# ---- water normal
Image.fromarray(normal(fbm(N,1.9,18)+0.5*fbm(N,1.0,19),6.0)).save('../tex/water_n.jpg',quality=90)
# ---- leaf atlas (RGBA)
S=512; im=Image.new('RGBA',(S,S),(60,96,44,0)); d=ImageDraw.Draw(im); r2=np.random.RandomState(7)
leafc=[(46,84,36),(58,100,44),(72,116,52),(38,72,32),(88,128,58),(64,104,40)]
# a few twigs
for i in range(9):
    a0=r2.rand()*6.283; x0,y0=S/2,S/2; L=90+r2.rand()*120; d.line([(x0,y0),(x0+np.cos(a0)*L,y0+np.sin(a0)*L)],fill=(70,58,46,255),width=3)
for i in range(520):
    rad=(r2.rand()**0.6)*S*0.46; ang=r2.rand()*6.283; cx=S/2+np.cos(ang)*rad; cy=S/2+np.sin(ang)*rad
    L=13+r2.rand()*11; Wd=L*0.42; a=r2.rand()*6.283; cs,sn=np.cos(a),np.sin(a)
    pts=[]
    for k in range(12):
        t=k/12*6.283; px=np.cos(t)*L*(1.0 if np.cos(t)>0 else 0.9); py=np.sin(t)*Wd*(1-0.35*abs(np.cos(t))); pts.append((cx+px*cs-py*sn,cy+px*sn+py*cs))
    c=leafc[r2.randint(len(leafc))]; k=0.8+r2.rand()*0.4; c=tuple(int(min(255,v*k)) for v in c)
    d.polygon(pts,fill=c+(255,)); d.line([(cx-L*cs*0.9,cy-L*sn*0.9),(cx+L*cs*0.9,cy+L*sn*0.9)],fill=tuple(min(255,v+26) for v in c)+(255,),width=1)
im.save('../tex/leaf.png',optimize=True)

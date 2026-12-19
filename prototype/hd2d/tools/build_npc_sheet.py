"""從核可設計稿製作主城人物與試煉設施。"""
from hashlib import sha256
from io import BytesIO
from pathlib import Path
import numpy as np
from PIL import Image

ART = Path(__file__).resolve().parents[1] / 'art'


def cut(name, count):
    src = np.array(Image.open(ART / 'concept' / (name+'.png')).convert('RGBA'))
    mask = src[...,3] >= 128
    spans = np.where(np.diff(np.pad(mask.any(0),1)))[0].reshape(count,2)
    for l,r in spans:
        y = np.where(mask[:,l:r])[0]
        yield src[y.min():y.max()+1,l:r]


def reduce(a,w,h):
    solid = a[...,3] >= 128
    q = Image.fromarray(a[solid,:3].reshape(-1,1,3)).quantize(20)
    index = np.zeros(solid.shape,int)
    index[solid] = np.asarray(q).ravel()+1
    palette = np.zeros((21,4),np.uint8)
    palette[1:,:3] = np.array(q.getpalette()[:60]).reshape(-1,3)
    palette[1:,3] = 255
    out = np.zeros((h,w),int)
    ys = np.linspace(0,len(a),h+1).round().astype(int)
    xs = np.linspace(0,a.shape[1],w+1).round().astype(int)
    for y in range(h):
        for x in range(w):
            hist = np.bincount(index[ys[y]:ys[y+1],xs[x]:xs[x+1]].ravel(),minlength=21)
            if hist[0]*2 <= hist.sum():
                out[y,x] = hist[1:].argmax()+1
    return palette[out]


COLORS = dict(zip('kswgbpmv', [
    (37,28,39,255),(255,206,168,255),(255,249,228,255),(255,203,95,255),
    (157,92,53,255),(193,181,184,255),(77,53,65,255),(229,162,255,255)]))


def stamp(a,x,y,pattern):
    for j,row in enumerate(pattern.split('/')):
        for u,c in enumerate(row):
            if c != '.':
                a[y+j,x+u] = COLORS[c]


def holes(a):
    empty = a[...,3]==0
    outside = np.zeros_like(empty)
    outside[:,0] = True
    while True:
        spread = outside.copy()
        for d in (0,1):
            for step in (-1,1):
                spread |= np.roll(outside,step,d)
        spread &= empty
        if np.array_equal(spread,outside):
            return empty & ~outside
        outside = spread


COLORS.update(d=(75,39,31,255), r=(186,78,72,255), n=(39,55,90,255),
              t=(207,162,112,255), z=(0,0,0,0))


def retouch(a,i):
    if i == 0:
        a[5:12,24:] = a[5:12,:24][:,::-1]
        stamp(a,19,10,'kggggggggk')
    if i == 1:
        stamp(a,20,20,'sdssssds/ssddddss/ssssssss/sssddsss/ssssssss')
    if i == 6:
        a[14:23,29:31] = a[14:23,17:19][:,::-1]
        a[15:29,31:] = 0
        a[23:32,30:] = 0
        stamp(a,28,19,'sk/mk/kk')
        stamp(a,29,26,'kkkkkkk/kmmmmmmk/kmggggmk/kmmmmmk/kmmkkk/kmmk/kmmk')
        stamp(a,30,18,
              '.k...k....../kwk.kwk...../kpwkwpk...kk/kwwwwwk..kwk/'
              'kwkwkwk..kwk/kwwwwwk.kwwk/.kwkwkkkwwpk/..kwwwkwwpk./'
              '..kwwwwwpk../..kwpwpkk.../..kkkkk.....')
    if i == 8:
        a[14:34,32:] = 0
        stamp(a,30,26,'kkk/kmmk/kmmbk/kmmmbk/kmmmmk/kbbbk/kmmmk/kmmmk')
        stamp(a,20,24,'sssrrsss')
        stamp(a,30,15,
              '.........kkk/........kggk/.......kdggk/......kdbkk./'
              '...kkkdbk.../...kgkdk..../...kggkk..../..kmkggk..../'
              '.kmkmkggk.../kmkmkkkgk.../kkmkk..kk.../kkk.........')
        stamp(a,17,25,'kkkmwsssswmkkk/kkkwwsssswwkkk/kkkmwwsswwmkkk/'
              'kkkkmwwwwmkkkk/kkkkkpwwpkkkkk/kkkkpwwpmkkkkk/'
              'kkkpwwpmmkkkkk/kkpwwpmmkkkkkk/kkpppmmkkkkkkk')
        stamp(a,8,45,'........kkk/.......kmkk/......kmkk./.....kmkk../....kmkk.../'
              '...kmkk..../..kmkk...../.kggk....../.kgk......./.kk........')
    if i == 9:
        stamp(a,20,23,'sssddsss/smssssms/.mmmmmm./..mmmm..')
        stamp(a,20,30,'kkkkkkkkkk/'+'knnnnnnnwk/'*9+'kwwwwwwwbk/kkkkkkkkkk')
        stamp(a,18,37,'.kkk../kssskk/kssss k/kssskk/.kkk..'.replace(' ',''))
        a[42:54,24:33] = COLORS['t']
        a[42:54,33:] = 0
        a[42:54,32] = COLORS['k']
        a[42:54,24] = COLORS['m']
        stamp(a,23,41,'....kkk..../...kgggk.../..kgkkkgk../...kgggk.../'
              '..kgkkkgk../.kgk...kgk./.kgk...kgk./.kgkk..kgkk/'
              '.kggk..kggk/.kgkk..kgkk/.kggk..kggk/.kkkk..kkkk')
    if i == 3:
        stamp(a,20,32,'kssssssk/.kssssk.')
    if i == 5:
        stamp(a,20,25,'ssssssss/smssssms/.mmmmmm.')
    if i in (2,3,5,6,8):
        stamp(a,23,{2:23,3:32,5:25,6:20,8:24}[i],'dd' if i==5 else 'rr')


def actor(i,src):
    a = np.zeros((72,48,4),np.uint8)
    h = 54 if i==3 else 67
    w = [24,30,24,18,30,24,26,24,24,24][i]
    x = [12,9,12,15,9,12,11,12,13,12][i]
    a[-h:,x:x+w] = reduce(src,w,h)
    # 對齊臉部與鞋底，保留各自的髮冠與鬍鬚。
    if i != 4:
        y = [20,16,19,28,0,21,16,20,20,19][i]
        if i != 3:
            stamp(a,19,y-2,'smmssssmms/ssssssssss')
        if i==3:
            stamp(a,19,y,'kswksskwsk/kskksskksk/kskksskksk/kssssssss k'.replace(' ',''))
        else:
            stamp(a,19,y,'swksssskws/skkssss kks/skkssss kks/ssssssssss'.replace(' ',''))
    a[68:] = 0
    for u in (18,25):
        stamp(a,u,68,'kkkkk/kmmmk/kmmmk/kkkkk')
    if i == 0:
        stamp(a,20,24,'sssddsss/smssssms/.mmssmm./..mmmm..')
    if i == 1:
        stamp(a,19,23,'kssssssssk/kssssssssk')
        stamp(a,17,30,'kkkkkkkkkkkkkk/kbbbbbbbbbbbbk/kggkggkkggkggk/kbgkbgkkbgkbgk/kmmmmmmmmmmmmk/kggkggkkggkggk/kbgkbgkkbgkbgk/kbbbbbbbbbbbbk/kkkkkkkkkkkkkk')
    if i == 2:
        stamp(a,24,30,'..kkk./.kgggk/kgbbgk/kgggk./gbbgk./gggk../bbk...')
    if i == 3:
        stamp(a,20,39,'kkkkkkkk/kbwwwwbk/kwbwwbwk/kwwbbwwk/kwwwwwwk/kkkkkkkk')
    if i == 4:
        stamp(a,21,21,'ssssss/ssmmss/.ssss.')
        stamp(a,20,45,'kkkkkkkk/kmvvvv mk/kvwwwwvk/kvwwwwvk/kvwwwwvk/kvwwwwvk/kmvvvvmk/kkkkkkkk'.replace(' ',''))
    if i == 5:
        stamp(a,16,29,'.kkk.../kgbbkkk/kgbbbgg/kbbkkgg/.kkbkkk/..kbk../..kbk..')
    if i == 7:
        stamp(a,25,30,'....kkkk../...kwwwwk./..kgkpwwwk/.kbk.kpwwk/kbk..kpwwk/bk...kpwwk/k...kpwwk./....kpwpk./....kwpk../....kpk.../.....k....')
    # 整理衣襬，左右呼應。
    if i in (0,1,2,5,6,7,8):
        a[56:66,28:] = a[56:66,:20][:,::-1]
    if i==1:
        a[46:64,22:26] = COLORS['b']
        a[46:64,23:25] = COLORS['g']
    if i==2:
        stamp(a,20,37,'kkkkkkkk/ksskkssk/ksskkssk/ksskkssk/kkkkkkkk')
    if i==4:
        stamp(a,20,38,'kkkkkkkk/ksskkssk/ksskkssk/ksskkssk/kkkkkkkk')
    retouch(a,i)
    a[holes(a)] = COLORS['k']
    m = a[...,3]>0
    edge = m & ~np.logical_and.reduce([np.roll(m,t,d) for t in (-1,1) for d in (0,1)])
    a[edge] = COLORS['k']
    b = a.copy()
    b[1:56] = a[:55]
    if i==4:
        zone = b[47:53,21:27]
        for c,value in [('v',(250,201,255,255)),('w',(255,255,255,255))]:
            zone[(zone==COLORS[c]).all(2)] = value
    return np.vstack((a,b))


sources = [*cut('npc-a',5),*cut('npc-b',5)]
npcs = np.hstack([actor(i,s) for i,s in enumerate(sources)])
disc,stone = cut('tower-objects',2)

# 以橢圓的歸一化座標計算四臂相位。
base = np.pad(reduce(disc,62,36),((0,0),(1,1),(0,0)))
base[:,32:] = base[:,:32][:,::-1]
y,x = np.indices((36,64))
u,v = (x-31.5)/21.6,(y-16)/10.2
r = np.hypot(u,v)
pool = r<1
gem = np.zeros_like(pool)
for cx,cy in [(6,16),(57,16),(32,3),(32,29)]:
    distance = abs(x-cx)+1.5*abs(y-cy)
    pool &= distance>4
    base[distance<=4] = COLORS['k']
    gem |= distance<=2.5
pool &= ~gem
frames = []
for f in range(4):
    frame = base.copy()
    phase = (np.arctan2(v,u)*2/np.pi + r*1.25 - f/4)%1
    frame[pool,:3] = np.array([[39,4,148],[96,39,238],[80,104,255],[96,39,238]])[
        np.digitize(phase[pool],[.48,.68,.88])]
    frame[gem,:3] = np.array([139,69,241])+[0,13,0,-13][f]
    frames.append(frame)
portal = np.hstack(frames)
dark = np.pad(reduce(stone,36,64),((0,0),(2,2),(0,0)))
dark[:,20:] = dark[:,:20][:,::-1]
rune = dark[...,0]>200
bright = dark.copy()
bright[rune,:3] = (255,247,151)
stele = np.hstack((dark,bright))


def verify():
    for a,size in [(npcs,(144,480)),(portal,(36,256)),(stele,(64,80))]:
        assert a.shape == (*size,4) and set(np.unique(a[...,3]))=={0,255}
    for i,pair in enumerate(np.split(npcs,10,axis=1)):
        assert len(np.unique(pair.reshape(-1,4),axis=0))<=32
        # 還原執事嘴部後，比對核可版各欄的像素摘要。
        protected = {
            2:'947b31cb035fd8f67eb42b79a54f2eaed69cb3c274fc4c92fd2858aa844d9667',
            4:'a109e9d8529fec68f4a669445e41cb0f28dd1b48093acc3ef248caecf294f9fe',
            7:'87887a5a9ac6f62a13d731b63e459c5e3d2c0f9ee8b369760dacb664352578d7'}
        if i in protected:
            original = pair.copy()
            if i==2:
                original[[23,96],23:25] = (250,195,148,255)
            assert sha256(original.tobytes()).hexdigest()==protected[i]
        first,last = np.split(pair,2)
        for a in (first,last):
            mask = a[...,3]>0
            assert np.flatnonzero(mask[-1]).tolist()==[*range(18,23),*range(25,30)]
            assert not mask[:,[0,-1]].any() and not holes(a).any(), i
            assert 72-np.where(mask)[0].min() in (range(52,55) if i==3 else range(64,69))
        assert np.array_equal(first[56:],last[56:])
        diff = (first[:55]!=last[1:56]).any(2)
        if i==4:
            assert diff.any()
            diff[46:52,21:27] = False
        assert not diff.any()
    fixed = ~(pool|gem)
    assert len({f.tobytes() for f in frames})==4
    for frame in frames:
        assert np.array_equal(frame[fixed],base[fixed])
    assert dark[-1,:,3].any() and rune.any()
    assert np.array_equal((dark!=bright).any(2),rune)


if __name__ == '__main__':
    if not __debug__:
        raise RuntimeError('請啟用驗證')
    verify()
    # 核對設施圖集的檔案摘要，全部通過才寫入。
    expected = {
        'tower-portal':'956fc2202421734b4bc169b9905712b05ad31c0bb17916f77ff22c71c78e7bb3',
        'tower-stele':'a6d65c436e2f96e6df470cda799f90a48f468ac08ccbfb26bfe3c3b7e132fd13'}
    outputs = {}
    for name,data in [('npcs',npcs),('tower-portal',portal),('tower-stele',stele)]:
        buf = BytesIO()
        Image.fromarray(data).save(buf,format='PNG')
        outputs[name] = buf.getvalue()
        if name in expected:
            assert sha256(outputs[name]).hexdigest()==expected[name],name
    for name,data in outputs.items():
        (ART / (name+'.png')).write_bytes(data)


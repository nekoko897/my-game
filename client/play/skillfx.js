// 功法招式動畫引擎 SkillFX
/* =========================================================
 * 【招式動畫】SkillFX：劍修角色 + 普攻 + 所有功法的施展動畫
 * - 普攻：掌擊柔光
 * - 攻伐功法：依功法的屬性字（火／水／雷…）自動配對動畫，傷害倍率越高、品階越高越華麗
 * - 回復／靈力／增益功法：在施法者身上播放對應效果
 * - 野外畫在主城 Canvas 上；魔蛟、回合制戰鬥畫在整頁覆蓋層上
 * 想讓某個功法換別的動畫：SkillFX.OVERRIDE['功法id'] = 'thunder'（可用的型態見 KINDS）
 * ========================================================= */
/* =========================================================
 * 【人物造型】造型字串 'm00000' = 性別 髮型 髮色 膚色 衣色 服裝（伺服器 shared/game-rules.js 的 cleanLook 檢查範圍）
 * 底圖 img/characters/look-m.png、look-f.png（town/looks.py 產生）：欄 = 服裝、列 = 髮型，每格是 192×192 的完整角色圖 用固定標記色畫頭髮、皮膚、道袍，這裡依選擇換色後快取成畫布。
 * 要加顏色：在下面陣列加一筆，並把 game-rules.js 的 LOOK_OPTS 對應數量加一。
 * ========================================================= */
const Looks = (() => {
  const GENDER = [{ id: 'm', name: '男' }, { id: 'f', name: '女' }]
  const STYLE = { m: ['束髻', '披髮額帶', '道冠玉簪', '佛修光頭'], f: ['垂雲髻', '高馬尾', '雙丫髻', '齊瀏海短髮'] }
  const HAIR = [
    { name: '墨黑', c: ['#2b2433', '#4e4260', '#231d2a'] }, { name: '棕褐', c: ['#6e462d', '#966946', '#553420'] },
    { name: '銀白', c: ['#c8cdd7', '#f0f2f8', '#a0a5b4'] }, { name: '赤紅', c: ['#a0282d', '#d25050', '#781920'] },
    { name: '靛藍', c: ['#283c82', '#506ebe', '#1c2a5f'] }, { name: '金黃', c: ['#c89632', '#f0c864', '#a07323'] },
  ]
  const OUTFIT = ['道袍', '鎧甲', '長袍', '勁裝', '仙衣']
  const SKIN = [{ name: '自然', c: ['#f2c19c', '#d39a78'] }, { name: '白皙', c: ['#fcdec8', '#e6b9a0'] }, { name: '小麥', c: ['#d6a073', '#b47d55'] }]
  const ROBE = [
    { name: '雪白', c: ['#ecf1f5', '#a8b8ca', '#3b6fb6', '#284a80'] }, { name: '青碧', c: ['#8cd2be', '#5aa091', '#c8a03c', '#967328'] },
    { name: '緋紅', c: ['#d24646', '#a02d32', '#f0c85a', '#be9632'] }, { name: '玄黑', c: ['#3c3c48', '#282832', '#b43c3c', '#822828'] },
    { name: '紫霞', c: ['#a078d2', '#7355a0', '#f0dcfa', '#beaad2'] }, { name: '鵝黃', c: ['#f0d782', '#c8aa5a', '#5a8c5a', '#3c643c'] },
  ]
  // 底圖裡的標記色 → [類別, 第幾個顏色]
  const MARK = { '43,36,51': ['h', 0], '78,66,96': ['h', 1], '35,29,42': ['h', 2], '242,193,156': ['k', 0], '211,154,120': ['k', 1],
    '236,241,245': ['r', 0], '168,184,202': ['r', 1], '59,111,182': ['r', 2], '40,74,128': ['r', 3] }
  const DEFAULT = 'm00000'
  const RX = /^([mf])(\d)(\d)(\d)(\d)(\d?)([1-9]?)$/
  const parse = (lk) => { const m = RX.exec(lk || '') || RX.exec(DEFAULT); return { g: m[1], s: +m[2], h: +m[3], k: +m[4], r: +m[5], o: +(m[6] || 0), n: +m[7] } }
  const str = (o) => `${o.g}${o.s}${o.h}${o.k}${o.r}${o.o}${Number.isInteger(o.n) && o.n >= 1 && o.n <= 9 ? o.n : ''}`
  const bases = {}, heroes = {}, cache = {}
  const fallbackSkins = [
    null, { key: 'hero', name: { m: '雲逸', f: '師妹' } },
    { key: 'jianxian', name: '劍仙' }, { key: 'moxiu', name: '魔修' },
    { key: 'danshi', name: '丹師' }, { key: 'huxian', name: '狐仙' },
    { key: 'jiangjun', name: '將軍' }, { key: 'ruxiu', name: '儒修' },
    { key: 'xiake', name: '俠客' }, { key: 'gushi', name: '蠱師' }
  ]
  const skin = n => (typeof R !== 'undefined' && R.LOOK_SKINS && R.LOOK_SKINS[n]) || fallbackSkins[n]
  function heroName(g, n = 1) {
    if (n === 0) return '原本造型'
    const name = skin(n).name
    return typeof name === 'string' ? name : name[g]
  }
  const customCell = { w: 32, h: 48 }, heroCell = { w: 48, h: 72 }
  const cell = sh => sh && sh.width === 288 ? heroCell : customCell
  function loadSheet(file, retry = false) {
    const im = new Image()
    if (retry) im.onerror = () => setTimeout(() => { im.src = file }, 30000)
    im.onload = () => document.dispatchEvent(new Event('lookLoaded'))
    im.src = file
    return im
  }
  const base = g => bases[g] || (bases[g] = loadSheet('img/characters/look-' + g + '.png'))
  const hex = (h) => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)]
  const bodies = {}, attacks = {}
  function attackSheet(lk) {
    const sex = lk?.[0] === 'f' ? 'f' : 'm'
    if (sex === 'f' && !net.hero25Only) return null
    if (!(sex in attacks)) {
      attacks[sex] = null
      load25(sex,true)
    }
    return attacks[sex]
  }
  function wants25(lk, on) {
    return !!on && lk?.length === 7 && (lk[0] === 'm' || net.hero25Only === true) && lk[6] === '1' && RX.test(lk)
  }
  function silhouette(ctx, x, y, w, h) {
    ctx.save()
    ctx.translate(x, y)
    ctx.scale(w/48, h/72)
    ctx.fillStyle = 'rgba(131,166,174,.86)'
    ctx.beginPath()
    ctx.moveTo(-4,-62)
    ctx.bezierCurveTo(-10,-70,10,-70,4,-62)
    ctx.bezierCurveTo(12,-59,8,-49,11,-44)
    ctx.lineTo(20,-24)
    ctx.lineTo(13,-20)
    ctx.lineTo(9,-31)
    ctx.quadraticCurveTo(10,-18,18,-6)
    ctx.lineTo(9,-5)
    ctx.lineTo(10,0)
    ctx.lineTo(4,0)
    ctx.lineTo(0,-9)
    ctx.lineTo(-4,0)
    ctx.lineTo(-10,0)
    ctx.lineTo(-9,-5)
    ctx.lineTo(-18,-7)
    ctx.quadraticCurveTo(-10,-18,-9,-31)
    ctx.lineTo(-14,-20)
    ctx.lineTo(-21,-24)
    ctx.lineTo(-12,-43)
    ctx.quadraticCurveTo(-17,-38,-21,-40)
    ctx.bezierCurveTo(-7,-46,-13,-58,-4,-62)
    ctx.fill()
    ctx.restore()
  }
  function load25(sex, attack = false, failures = 0) {
    const image = new Image()
    const retry = () => setTimeout(() => load25(sex,attack,failures+1), [2000,10000][failures] || 30000)
    const loaded = () => {
      if (image.naturalWidth !== (attack ? 864 : 2592) || image.naturalHeight !== 864) return retry()
      if (attack) {
        attacks[sex] = image
        return
      }
      bodies[sex] = { sex, legs: sex === 'f' ? 9 : 16, get attack() { return attackSheet(sex) },
        image, cw: 144, ch: 216, foot: 3, walk: 16, idle: 2, walkMs: 31, idleMs: 600 }
      document.dispatchEvent(new Event('lookLoaded'))
    }
    image.onerror = retry
    image.onload = () => image.decode ? image.decode().then(loaded, retry) : loaded()
    image.src = '/hd2d/art/hero25-'+sex+(attack ? '-attack' : '')+'.webp'
  }
  function hd25(lk, on) {
    if (!wants25(lk,on)) return null
    const sex = lk[0]
    if (!(sex in bodies)) {
      bodies[sex] = null
      load25(sex)
    }
    return bodies[sex]
  }
  function gear(equipped) {
    return net.gearLook && typeof R !== 'undefined' && typeof R.gearLook === 'function' ? R.gearLook(equipped) || '' : ''
  }
  const partsCache = {}, tinted = {}
  const tints = ['#bc7950','#a4eaff','#138474','#bc8d30','#819bdf','#ff5136',
    '#ffea57','#981634','#899747','#209be3','#f6ffff','#ff9625']
  const lights = ['#bfc6cf','#ff421c','#ad50ff','#261c28','#44dfff','#bd0022',
    '#13dc85','#12eb92','#379fff','#ff9617','#a15aff','#36dec4','#36dec4']
  let blade, mantle, bladeCells, glowAtlas, auraCells = []
  // All FX cells are 160 square, grip (80,124). Rows 0..3 are complete
  // static backs, 4 flame, 5 sparkle, 6..15 blade highlights.
  const baseCols = 10, extraCols = 3
  const samples = () => typeof R !== 'undefined' && !!R.ITEMS?.thunderSpear
  const widthOf = im => im.naturalWidth || im.width
  const heightOf = im => im.naturalHeight || im.height
  const strips = {}
  let rebuildWeapons, rebuildTimer
  function loadStrip(name,size,cols) {
    return new Promise(resolve => {
      // 只限制首次組圖的等待時間，慢速下載完成後仍可補圖。
      const timer = setTimeout(() => resolve(null),5000)
      function request() {
        const im = new Image()
        im.onerror = () => {
          clearTimeout(timer)
          resolve(null)
          setTimeout(request,30000)
        }
        im.onload = async () => {
          if (widthOf(im) !== size*cols || heightOf(im) !== size) return im.onerror()
          try { if (im.decode) await im.decode() }
          catch { return im.onerror() }
          clearTimeout(timer)
          strips[name] = im
          resolve(im)
          if (rebuildWeapons) {
            clearTimeout(rebuildTimer)
            rebuildTimer = setTimeout(rebuildWeapons,50)
          }
        }
        im.src = 'img/characters/gear-'+name+'.webp'
      }
      request()
    })
  }
  function surface(w,h) {
    const c = document.createElement('canvas')
    c.width = w
    c.height = h
    return c.getContext('2d')
  }
  function filledCells(image,size) {
    const cols = widthOf(image)/size
    const g = surface(size*cols,size)
    g.drawImage(image,0,0)
    const pixels = g.getImageData(0,0,size*cols,size).data
    const cells = Array(cols).fill(false)
    for (let i=3;i<pixels.length;i+=4)
      if (pixels[i]) cells[Math.floor(i/(size*4))%cols] = true
    return cells
  }
  function joinStrip(base,extra,size) {
    const g = surface(size*(baseCols+extraCols),size)
    if (base) g.drawImage(base,0,0)
    g.drawImage(extra,baseCols*size,0,extraCols*size,size)
    return g.canvas
  }
  function loadWeapons(size,aura,extras) {
    const im = new Image()
    im.onerror = () => {
      if (size === 256) loadWeapons(128,aura,extras)
      else setTimeout(() => loadWeapons(128,aura,extras),30000)
    }
    im.onload = async () => {
      if (widthOf(im) !== size*baseCols || heightOf(im) !== size) return im.onerror()
      if (size === 256) await aura
      if (extras) await extras
      rebuildWeapons = () => buildWeapons(im,size)
      rebuildWeapons()
    }
    im.src = 'img/characters/gear-weapon'+(size === 256 ? '-v2' : '')+'.webp'
    return im
  }
  function buildWeapons(im,size) {
    let cells, sheet = im, cols = baseCols
    try {
      let art = size === 256 && strips['aura-v2']
      const body = strips['weapon-ext-v1'], fire = strips['aura-ext-v1']
      if (body) {
        sheet = joinStrip(im,body,size)
        cols += extraCols
        if (fire) art = joinStrip(art,fire,320)
      }
      cells = filledCells(sheet,size)
      const glow = surface(160*cols,160*16)
      if (art) auraCells = filledCells(art,320)
      cells.forEach((ok,i) => {
        if (ok) bakeWeapon(sheet,size,i,glow,auraCells[i] && art)
      })
      glowAtlas = glow.canvas
    } catch (err) {
      cells ||= Array(cols).fill(true)
      glowAtlas = null
      auraCells = []
      console.warn('Weapon FX unavailable',err)
    }
    bladeCells = cells
    blade = sheet
    for (const key in partsCache) if (key[0] === 'w') delete partsCache[key]
    document.dispatchEvent(new Event('lookLoaded'))
  }
  const hue = i => i === 3 ? '#9944ff' : lights[i]
  const highlights = ['#e0e6ef','#ffb078','#e1adff','#ffda68','#aef5ff',
    '#ff9295','#a2ffcd','#91ffbd','#98deff','#ffdf87','#ffda66','#fff1ab','#fff1ab']
  const accent = i => highlights[i]
  function bakeWeapon(im,size,i,g,art) {
    const mask = surface(160,160), x = i*160
    mask.drawImage(im,i*size,0,size,size,16,16,128,128)
    const a = mask.getImageData(0,0,160,160).data
    const N = 25600, outside = new Uint8Array(N), queue = new Uint16Array(N)
    let head = 0, tail = 0
    function visit(j) {
      if (!outside[j] && a[j*4+3] < 96) {
        outside[j] = 1
        queue[tail++] = j
      }
    }
    visit(0)
    while (head < tail) {
      const j = queue[head++]
      if (j%160) visit(j-1)
      if (j%160 !== 159) visit(j+1)
      if (j >= 160) visit(j-160)
      if (j < N-160) visit(j+160)
    }
    // Two-pass chamfer distance to solid pixels. Enclosed gaps stay clear.
    const d = new Uint8Array(N)
    for (let j=0;j<N;j++) d[j] = outside[j] ? 90 : 0
    for (let j=161;j<N-161;j++)
      d[j] = Math.min(d[j],d[j-1]+3,d[j-160]+3,d[j-161]+4,d[j-159]+4)
    for (let j=N-162;j>=161;j--)
      d[j] = Math.min(d[j],d[j+1]+3,d[j+160]+3,d[j+161]+4,d[j+159]+4)
    const rgb = c => parseInt(c.slice(1),16)
    const bright = rgb(accent(i)), color = rgb(hue(i))
    const rim = g.createImageData(160,160), b = rim.data
    for (let row=0;row<4;row++) {
      const boost = art ? 0 : Math.max(0,row-1)
      const width = 5+boost*1.4
      for (let j=0;j<N;j++) {
        if (!d[j] || d[j]>45) continue
        const r = d[j]/3, k = j*4
        const c = r<=2 ? bright : color
        b[k] = c>>16
        b[k+1] = (c>>8)&255
        b[k+2] = c&255
        b[k+3] = r<=2 ? (r===1 ? 250 : r<2 ? 210 : 116) :
          row ? (151+boost*32)*Math.exp(-((r-1)**2)/(width*width)) : 0
      }
      g.putImageData(rim,x,row*160)
    }
    if (art) {
      // Clear a margin around holes to allow for the small animated sway.
      const flame = surface(160,160)
      flame.drawImage(art,i*320,0,320,320,0,0,160,160)
      for (let j=0;j<N;j++) if (!outside[j] && a[j*4+3]<96)
        flame.clearRect(j%160-3,Math.floor(j/160)-3,7,7)
      g.drawImage(flame.canvas,x,640)
      g.globalAlpha = .55
      g.drawImage(flame.canvas,x,320)
      g.globalAlpha = 1
      g.drawImage(flame.canvas,x,480)
    }
    // Average the first solid scanline in the same coordinates as the FX.
    let tipX = 0, tipY = 0, count = 0
    if (i !== 6) for (let j=0;j<N;j++) {
      if (count && j>=160*(tipY+1)) break
      if (a[j*4+3]<96) continue
      tipY = Math.floor(j/160)
      tipX += j%160+.5
      count++
    }
    if (count) for (const y of [480.5+tipY,800.5+tipY]) {
      g.beginPath()
      for (let j=0;j<8;j++) {
        const r = j%2 ? 1.6 : 8
        g.lineTo(x+tipX/count+r*Math.cos(j*Math.PI/4),y+r*Math.sin(j*Math.PI/4))
      }
      g.strokeStyle = hue(i)
      g.lineWidth = 1
      g.stroke()
      g.fillStyle = accent(i)
      g.fill()
    }
    const end = i===3 ? 88 : 94
    const opacity = i===2 || i===7 || i===9 ? .21 : .46
    for (let f=0;f<10;f++) {
      const y = (6+f)*160, center = end+13-f*(end+10)/9
      const grad = g.createLinearGradient(0,y+center-24,0,y+center+24)
      for (const t of [0,.25,.5,.75,1])
        grad.addColorStop(t,accent(i)+Math.round(255*opacity*Math.sin(Math.PI*t)**2).toString(16).padStart(2,'0'))
      g.fillStyle = grad
      g.fillRect(x,y,160,end)
      g.globalCompositeOperation = 'destination-in'
      g.save()
      g.beginPath()
      g.rect(x,y,160,160)
      g.clip()
      g.drawImage(mask.canvas,x,y)
      g.restore()
      g.globalCompositeOperation = 'source-over'
    }
  }
  // Sample twice, pass=0,1. Scale and rotate about the grip.
  function auraSample(q,ms,pass) {
    const t = ms*.004+pass*Math.PI
    return {scale:1+.009*Math.sin(t),rot:.014*Math.cos(t),
      alpha:(q===3 ? .55 : 1)*(.55+.33*Math.sin(t+.7))}
  }
  const starAlpha = ms => .4+.6*Math.sin(ms*.008)**2
  let loadingWeapons = false
  const reducedMotion = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)')
  function gearMotion() {
    const hd = window.town?.view3d
    const quality = hd?.active ? hd.quality : gameSetting('gfx.quality')
    return !reducedMotion?.matches && quality !== 'low' && gameSetting('gfx.skillFx') !== 'lite'
  }
  const flowFrame = ms => 6+Math.floor(ms%1600/160)
  const nearest = Array(8), distances = new Float64Array(8)
  const sparks = Array.from({length:30},() => ({}))
  function rankGear(players,self,x,y) {
    nearest.fill(null)
    distances.fill(Infinity)
    if (!gearMotion()) return
    for (const name in players) {
      const p = players[name]
      if (name === self || p.ghost || !p.gv?.endsWith('.q4')) continue
      const d = (p.x-x)**2+(p.y-y)**2
      let j = 8
      while (j && d < distances[j-1]) {
        if (j < 8) {
          distances[j] = distances[j-1]
          nearest[j] = nearest[j-1]
        }
        j--
      }
      if (j < 8) {
        distances[j] = d
        nearest[j] = name
      }
    }
  }
  // Local coordinates relative to the grip. Consume immediately, slots are reused.
  function gearParticles(name,self,ms,emit) {
    const rank = name === self ? -1 : nearest.indexOf(name)
    if (rank < 0 && name !== self) return
    const start = rank < 0 ? 0 : 6+rank*3
    for (let j=0;j<(rank < 0 ? 6 : 3);j++) {
      const id = start+j, p = sparks[id], t = (ms/1300+id*.38197)%1
      p.x = (id%2 ? 1 : -1)*(12+13*t+4*Math.sin(id+t*7))
      p.y = -22-90*t
      p.r = 1.65*Math.sin(Math.PI*t)
      emit(p,id)
    }
  }
  const isFixed = lk => lk?.length === 7 && RX.test(lk)
  function gearParts(lk,l25,gv) {
    const hd = hd25(lk,l25)
    const fixed = !hd && isFixed(lk)
    const kind = hd ? (hd.sex === 'f' ? 'hd25f' : 'hd25') : fixed ? lk : lk?.[0] === 'm' ? 'customM' : 'custom'
    let weapon = null, armor = null
    if (net.gearLook && typeof gv === 'string' && gv &&
        (!fixed || cell(sheet(lk)).w === 48)) {
      const w = /(?:^|\.)w([1-9]|1[0-2])(?:\.|$)/.exec(gv)
      const a = /(?:^|\.)a([1-9]|1[0-2])(?:\.|$)/.exec(gv)
      if (w && (+w[1] <= baseCols || samples())) {
        if (!loadingWeapons) {
          loadingWeapons = true
          loadWeapons(256,loadStrip('aura-v2',320,baseCols),samples() && Promise.all([
            loadStrip('weapon-ext-v1',256,extraCols),loadStrip('aura-ext-v1',320,extraCols)
          ]))
        }
        const cell = +w[1]-1
        if (bladeCells?.[cell]) {
          const size = heightOf(blade)
          const q = +(gv.match(/\.q([1-4])$/)?.[1] || 0)
          weapon = partsCache['w'+cell+':'+size+':'+q] ||= {
            image:blade,cell,size,cols:bladeCells.length,q,light:q ? hue(cell) : lights[cell],accent:accent(cell),
            glow:glowAtlas && q ? {image:glowAtlas,col:cell,row:q-1} : null,
            aura:q >= 3 && auraCells[cell] ? {image:glowAtlas,col:cell,row:4} : null,
            star:glowAtlas && cell !== 6 && q === 4 ? {image:glowAtlas,col:cell,row:5} : null,
            flow:glowAtlas && q >= 3 ? {image:glowAtlas,col:cell} : null
          }
        }
      }
      if (a) {
        mantle ||= loadSheet('img/characters/gear-armor.webp', true)
        if (mantle.complete && mantle.naturalWidth === 432 && mantle.naturalHeight === 432)
          armor = partsCache['a'+a[1]] ||= {image:mantle,tint:tints[a[1]-1]}
      }
    }
    // 3D 共用姿勢介面，以造型後綴區分揮法。
    return {kind:weapon?.cell === 5 ? kind+':knife' : weapon?.cell === 6 ? kind+':whip' :
      weapon?.cell === 10 ? kind+':spear' : weapon?.cell === 11 ? kind+':fan' : kind,weapon,armor}
  }
  // 背劍、握把、肩甲寬度與高度修正。
  const anchors = {
    custom: [16,-44,17,10,-21,1,0],
    customM:[16,-45,17,11,-22,1,0],
    fixed:  [15,-54,15,12,-30,1,0],
    f2:     [13,-51,13,10,-27,.93,3],
    m6:     [17,-56,18,14,-31,1.15,-1],
    hd25f:  [18,-53,18,11,-30,.88,-3],
    hd25:   [15,-55,16,11,-30,1,0]
  }
  function profile(kind) {
    if (isFixed(kind)) return anchors[kind[0]+kind[6]] || anchors.fixed
    return anchors[kind] || anchors.fixed
  }
  function gearFit(kind) {
    const a = profile(kind.split(':',1)[0])
    return {width:a[5],offset:a[6]}
  }
  // Palm centers in 144x216 cells. Mirror the pixel index for right-facing frames.
  const palms = {
    d:[[57,142],[55,114],[47,107],[44,105],[45,107],[38,146]],
    l:[[66,122],[98,136],[24,113],[21,113],[26,113],[92,146]],
    u:[[120,147],[109,139],[126,95],[135,71],[129,85],[110,145]]
  }
  const malePalms = {
    d:[[56,140],[55,131],[49,114],[44,109],[44,115],[40,151]],
    l:[[83,141],[110,130],[32,122],[14,111],[19,115],[96,164]],
    u:[[102,156],[107,121],[119,101],[131,84],[129,91],[103,153]]
  }
  function swingFrame(ms) {
    return ms<40 ? 0 : ms<100 ? 1 : ms<160 ? 2 : ms<250 ? 3 : ms<340 ? 4 : 5
  }
  function bob(kind,col) {
    return kind === 'hd25' || kind === 'hd25f' ? [0,0,0,0,-.33,-.67,-.67,-.33][col%8] || 0 :
      ([0,-1,0,-1,0,1][col] || 0)*(kind === 'custom' || kind === 'customM' ? 3 : 1)
  }
  function gearPose(kind,dir,col,progress) {
    const knife = kind.endsWith(':knife'), whip = kind.endsWith(':whip')
    const spear = kind.endsWith(':spear'), fan = kind.endsWith(':fan')
    if (knife || whip || spear || fan) kind = kind.slice(0,kind.indexOf(':'))
    const [shoulder,baseY,side,reach,handY] = profile(kind)
    const sign = dir === 'l' || dir === 'd' ? -1 : 1
    const lateral = dir === 'l' || dir === 'r'
    const dy = bob(kind,col)
    const custom = kind === 'custom' || kind === 'customM'
    // 旋轉採順時針弧度，縮放為每個原圖像素所佔的角色單位。
    const back = {x:-sign*(lateral ? side : shoulder),y:baseY+dy,
      rot:Math.PI-sign*(lateral ? .055 : custom ? .76 : .64),
      front:dir === 'u' && kind !== 'hd25f',scale:custom ? .50 : .56}
    if (spear) {
      back.x = -sign*(lateral ? side : reach)
      back.y = handY+dy+10
      back.rot = sign*(lateral ? .88 : .94)
      back.scale *= 1.35
      back.front = dir === 'u'
    } else if (fan) {
      // 正面掛在腰帶外側，側面讓身體遮住後腰的扇柄。
      back.cell = 12
      back.x = -sign*(dir === 'u' ? 5 : lateral ? 9 : reach)
      back.y = handY+dy+(dir === 'u' ? 3 : 0)
      back.rot = dir === 'u' ? Math.PI-.42 : -sign*(Math.PI-.54)
      back.front = !lateral
      back.scale *= dir === 'u' ? .63 : .63*1.12
    }
    const usePalms = kind === 'hd25f' && attacks.f
    if (progress == null || progress < 0 || (progress === 0 && !usePalms) || progress >= 1) return back
    const ms = progress*420
    const phase = (a,b) => {
      const u = Math.max(0,Math.min(1,(ms-a)/(b-a)))
      return u*u*(3-2*u)
    }
    const held = phase(0,60)*(1-phase(340,420))
    const cut = knife ? phase(140,232) : phase(95,235), recover = phase(245,340)
    let x = sign*(reach+3), y = handY+dy
    if (kind === 'hd25') {
      x = sign*(5-18*phase(35,75)+33*phase(75,165)-11*recover)
      y = -29-8*phase(90,165)+10*recover
    }
    let rot = sign*(.65-1.45*phase(0,95)+3.12*cut-.95*recover)
    if (!lateral) {
      // 正面由右上掃過前方，背面反向越過頭頂。
      x = -sign*reach*(1-2*cut)
      y = handY+dy-sign*(4+6*Math.sin(Math.PI*cut))
      rot = dir === 'd' ? .66+3.65*cut : -1.25+2.5*cut
    }
    if (spear || fan) {
      if (usePalms || (kind === 'hd25' && attacks.m)) {
        const [px,py] = (usePalms ? palms : malePalms)[lateral ? 'l' : dir][swingFrame(ms)]
        x = (dir === 'r' ? 143-px : px)/3-24
        y = py/3-72+(usePalms ? 1 : 0)
      } else if (spear) {
        x = sign*(lateral ? reach-14*phase(0,85)+24*cut-10*recover : reach)
        y = handY+dy
      }
      if (spear) {
        if (dir === 'd') x -= 3
        rot = lateral ? sign*Math.PI/2 : dir === 'd' ? -Math.PI+.32 : .48
        back.scale *= 1+.08*held
        // Foreshorten along the shaft while keeping the palm fixed.
        back.height = 1-held*(lateral ? 0 : dir === 'd' ? .44 : .64)
        const grip = back.scale*back.height*(27+10*phase(0,85)-20*phase(90,185)+12*recover)
        x -= Math.sin(rot)*grip
        y += Math.cos(rot)*grip
      } else {
        rot = (lateral ? sign*1.48 : dir === 'd' ? Math.PI : 0)+sign*(2*cut-1-.5*recover)
        const open = phase(18,68)*(1-phase(335,397))
        back.cell = open > .02 ? 11 : 12
        back.width = back.cell === 11 ? .16+.84*open : 1
      }
      const delta = rot-back.rot
      back.x += (x-back.x)*held
      back.y += (y-back.y)*held
      back.rot += held*Math.atan2(Math.sin(delta),Math.cos(delta))
      if (held >= .5) back.front = dir !== 'u'
      if (fan) {
        const openScale = .13+.79*(custom ? .50 : .56)
        back.scale += (openScale-back.scale)*held
      }
      return back
    }
    if (knife) {
      x = lateral ? sign*(reach+6*cut) : sign*reach*(2*cut-1)
      y = handY+dy-14+22*cut-7*recover
      rot = lateral ? sign*(.27+2.05*cut-.8*recover) :
        dir === 'd' ? 1.18+2.06*cut : -1.12+1.94*cut
    }
    if (usePalms) {
      const [px,py] = palms[lateral ? 'l' : dir][swingFrame(ms)]
      x = (dir === 'r' ? 143-px : px)/3-24
      y = py/3-72+3/3
      if (whip && ms >= 60 && ms < 360)
        return {x,y,rot:lateral ? sign*1.57 : dir === 'd' ? Math.PI : 0,front:dir !== 'u',scale:0}
      if (dir === 'd') rot = 1.65+2.75*cut
      if (lateral) rot = sign*(.45-1.2*phase(0,95)+1.25*phase(95,120)+1.65*cut-.85*recover)
      const delta = rot-back.rot
      return {x,y,rot:held === 1 ? rot : back.rot+held*Math.atan2(Math.sin(delta),Math.cos(delta)),
        front:dir !== 'u',scale:back.scale-.11*held}
    }
    if (whip && ms >= 60 && ms < 360) {
      const snap = phase(95,210)*(1-phase(235,360))
      return {x:lateral ? sign*(4+17*snap) : sign*8,
        y:handY+dy-9+(lateral ? 6 : 9-sign*12)*snap,
        rot:lateral ? sign*1.57 : dir === 'd' ? Math.PI : 0,front:dir !== 'u',scale:0}
    }
    const delta = rot-back.rot
    const arc = lateral && ms < 60 ? rot+sign*(Math.PI+.055) : Math.atan2(Math.sin(delta),Math.cos(delta))
    return {x:back.x+(x-back.x)*held,y:back.y+(y-back.y)*held,
      rot:held === 1 ? rot : back.rot+held*arc,
      front:held < .5 ? back.front : dir !== 'u',
      scale:back.scale+((custom ? .51 : .45)-back.scale)*held}
  }
  function armorSheet({image,tint}) {
    if (tinted[tint]) return tinted[tint]
    const cv = document.createElement('canvas')
    cv.width = cv.height = 432
    const g = cv.getContext('2d')
    g.drawImage(image,0,0)
    const pixels = g.getImageData(0,0,432,432), rgb = hex(tint)
    for (let i=0;i<pixels.data.length;i++) if (i%4 !== 3) pixels.data[i] = rgb[i%4]*Math.pow(pixels.data[i]/255,.74)
    g.putImageData(pixels,0,0)
    return tinted[tint] = cv
  }
  // Shared weapon-local buffer. Transform the actor's torso into grip space.
  const frontFX = surface(160,160), torso = surface(80,128)
  torso.translate(40,64)
  torso.scale(34*Math.sqrt(1.15),58*Math.sqrt(1.15))
  const soft = torso.createRadialGradient(0,0,0,0,0,1)
  soft.addColorStop(.79,'rgba(0,0,0,.45)')
  soft.addColorStop(1,'rgba(0,0,0,0)')
  torso.fillStyle = soft
  torso.fillRect(-1,-1,2,2)
  function drawFXRow(ctx,glow,cell,row) {
    ctx.drawImage(glow.image,cell*160,row*160,160,160,-80,-124,160,160)
  }
  function drawGear(ctx,{lk,l25,gv,dir,col,x,y,w,h,layer,progress,name,time}) {
    if (!net.gearLook || !gv) return
    const {kind,weapon,armor} = gearParts(lk,l25,gv)
    const baseKind = kind.split(':',1)[0]
    if (!weapon && !armor) return
    const front = layer === 'front'
    ctx.save()
    ctx.translate(x,y)
    ctx.scale(w/48,h/72)
    ctx.imageSmoothingEnabled = true
    const capeBehind = baseKind === 'hd25f' && dir === 'u'
    if (armor && !(capeBehind && front)) {
      const a = profile(baseKind)
      ctx.save()
      ctx.scale((dir === 'r' ? -1 : 1)*a[5],1)
      ctx.drawImage(armorSheet(armor),dir === 'u' ? 288 : dir === 'd' ? 0 : 144,
        front || capeBehind ? 216 : 0,144,216,-24,-71+a[6]+bob(baseKind,col),48,72)
      ctx.restore()
    }
    if (weapon) {
      const pose = gearPose(kind,dir,col,progress)
      if (pose.scale && pose.front === front) {
        ctx.translate(pose.x,pose.y)
        ctx.rotate(pose.rot)
        const sx = pose.scale*(pose.width ?? 1)
        const sy = pose.scale*(pose.height ?? 1)
        ctx.scale(sx,sy)
        const cell = pose.cell ?? weapon.cell
        const {size,glow,flow} = weapon
        ctx.imageSmoothingQuality = 'high'
        const moving = flow && time != null && gearMotion()
        if (glow) {
          const fx = front ? frontFX : ctx
          if (front) {
            fx.setTransform(1,0,0,1,80,124)
            fx.clearRect(-80,-124,160,160)
          }
          drawFXRow(fx,glow,cell,moving ? (weapon.aura ? 1 : 2) : glow.row)
          if (moving && weapon.aura) for (let pass=0;pass<2;pass++) {
            const s = auraSample(weapon.q,time,pass)
            fx.save()
            fx.globalAlpha *= s.alpha
            fx.rotate(s.rot)
            fx.scale(s.scale,s.scale)
            drawFXRow(fx,glow,cell,weapon.aura.row)
            fx.restore()
          }
          if (moving && weapon.star) {
            fx.save()
            fx.globalAlpha *= starAlpha(time)
            drawFXRow(fx,glow,cell,weapon.star.row)
            fx.restore()
          }
          if (front) {
            fx.save()
            fx.globalCompositeOperation = 'destination-out'
            fx.scale(1/sx,1/sy)
            fx.rotate(-pose.rot)
            fx.drawImage(torso.canvas,-pose.x-20,-pose.y-65,40,64)
            fx.restore()
            ctx.drawImage(fx.canvas,-80,-124)
          }
        }
        ctx.drawImage(weapon.image,cell*size,0,size,size,-64,-108,128,128)
        if (moving) {
          ctx.drawImage(flow.image,cell*160,flowFrame(time)*160,160,160,-80,-124,160,160)
          if (weapon.q === 4) gearParticles(name,net.name,time,p => {
            const {x,y,r} = p
            ctx.fillStyle = weapon.accent
            ctx.beginPath()
            ctx.arc(x,y,r,0,Math.PI*2)
            ctx.fill()
          })
        }
      }
    }
    ctx.restore()
  }
  function sheet(lk,gv) {
    lk = lk || DEFAULT
    if (net.hero25Only === true && (lk[0] === 'm' || lk[0] === 'f')) return null
    if (isFixed(lk)) {
      const g = lk[0], n = +lk[6]
      const path = n === 1 ? `img/characters/hero-${g}.png` : `/hd2d/art/look-${skin(n).key}-${g}.png`
      const hero = heroes[path] || (heroes[path] = loadSheet(path))
      if (hero.complete && hero.naturalWidth === 288 && hero.naturalHeight === 288) return hero
      lk = lk.slice(0, 6)   // 載入中或失敗時只快取自訂造型
    }
    if (cache[lk]) return cache[lk]
    const o = parse(lk), im = base(o.g)
    if (!im.complete || !im.naturalWidth) return null
    const cv = document.createElement('canvas'); cv.width = 192; cv.height = 192
    const g = cv.getContext('2d'); g.drawImage(im, o.o * 192, o.s * 192, 192, 192, 0, 0, 192, 192)
    const d = g.getImageData(0, 0, cv.width, cv.height), a = d.data
    const pal = { h: (HAIR[o.h] || HAIR[0]).c.map(hex), k: (SKIN[o.k] || SKIN[0]).c.map(hex), r: (ROBE[o.r] || ROBE[0]).c.map(hex) }
    for (let i = 0; i < a.length; i += 4) {
      if (!a[i + 3]) continue
      const mk = MARK[a[i] + ',' + a[i + 1] + ',' + a[i + 2]]; if (!mk) continue
      const c = pal[mk[0]][mk[1]]; a[i] = c[0]; a[i + 1] = c[1]; a[i + 2] = c[2]
    }
    g.putImageData(d, 0, 0)
    return (cache[lk] = cv)
  }
  return {
    height: (lk,on) => net.hero25Only === true && wants25(lk,on) ? heroCell.h : cell(sheet(lk)).h,
    preloadBase() {
      if (net.hero25Only) return
      base('m')
      base('f')
      SkillFX.preloadBase()
    },
    gearMotion, rankGear, gearParticles, auraSample, starAlpha, flowFrame, gear, gearParts, gearPose, drawGear, attackSheet, gearFit, swingFrame,
    attackReady: lk => !!attacks[lk?.[0] || 'm'],
    GENDER, STYLE, OUTFIT, HAIR, SKIN, ROBE, DEFAULT, parse, str, sheet, cell, hd25, wants25, silhouette, heroName,
    get SKINS() {
      const g = typeof state !== 'undefined' && state.look ? parse(state.look).g : 'm'
      return fallbackSkins.map((_, n) => ({ n, name: heroName(g, n) }))
    }
  }
})()

const SkillFX = (() => {
  const sheet = new Image(), sword = new Image()
  function preloadBase() {
    if (!net.hero25Only && !sheet.src) sheet.src = 'img/characters/jianxiu.png'
  }
  sword.src = 'img/characters/jianxiu_sword.png'    // 10×22，劍尖朝下
  const ready = (im) => im.complete && im.naturalWidth > 0
  const reduce = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches
  const now = () => performance.now()
  const rnd = (a, b) => a + Math.random() * (b - a)
  const clamp01 = (t) => Math.max(0, Math.min(1, t))
  const easeOut = (t) => 1 - Math.pow(1 - t, 3)
  const easeIn = (t) => t * t * t
  const lerp = (a, b, t) => a + (b - a) * t
  const seg = (t, a, b) => clamp01((t - a) / (b - a))   // 把整段進度 t 切出 a~b 的子進度

  /* ---------- 屬性 → 動畫型態與配色 [亮, 主, 暗] ---------- */
  const KINDS = {
    palm:    ['#fffef2', '#ffe7ad', '#9cebe0'],
    sword:   ['#ffffff', '#9fe8ff', '#3b8fd8'],
    fire:    ['#fff3b0', '#ffb347', '#e8412c'],
    water:   ['#e6fbff', '#6fd3f5', '#1f7fc4'],
    ice:     ['#ffffff', '#c6f3ff', '#5ab8e8'],
    thunder: ['#ffffff', '#fff27a', '#a98bff'],
    wood:    ['#f0ffd0', '#8fe36a', '#2f8f3a'],
    earth:   ['#f3e2b8', '#c99a5b', '#7a5530'],
    blade:   ['#ffffff', '#ffe08a', '#c9962e'],
    wind:    ['#ffffff', '#c8f7e8', '#5cc8a8'],
    light:   ['#ffffff', '#fff6c8', '#ffd24a'],
    dark:    ['#f0d0ff', '#a05ae0', '#3b1d5c'],
    poison:  ['#eaffc0', '#9be04a', '#4f7a1f'],
    blood:   ['#ffd0d0', '#ff5a5a', '#8a1020'],
    orb:     ['#ffffff', '#9fe8ff', '#4f8fd8'],
  }
  const images = {}, balls = 'fire water ice wood wind dark poison blood orb'.split(' ')
  const names = [...Object.keys(KINDS).filter(k => k !== 'palm').map(k => k + '-hit'), ...balls.map(k => k + '-ball'),
    'heal-self', 'mp', 'shield', 'buff-atk', 'buff', 'hurt', 'digits-l', 'digits-s']
  function requestImage(im,url,onload) {
    if (im.src && !(now() >= im.retryAt)) return
    im.retryAt = Infinity
    im.onerror = () => { im.retryAt = now()+30000 }
    im.onload = onload || null
    im.src = url
  }
  function loadFx(name) {
    const im = images[name] ||= new Image()
    im.decoding = 'async'
    requestImage(im,'img/characters/fx/'+name+'.png',name === 'breath-hit' ? prepareBreaths : null)
  }
  function preload() {
    if (images.hurt) return
    for (const name of [...names, 'palm-wave', 'palm-hit']) loadFx(name)
  }
  function loaded(name) {
    const im = images[name]
    if (im && im.retryAt !== Infinity && now() >= im.retryAt) loadFx(name)
    return im && ready(im)
  }
  const assetsReady = () => names.every(loaded)
  function size(layer, st, skill, opt) {
    const base = st.tier === 2 || st.power >= 2.2 || skill?.aoe ? 1.5 : 1
    return Math.max(layer === 'screen' ? 1.5 : 0.75, Math.min(2, Math.round((opt.art ?? opt.scale ?? base) * 4) / 4))
  }
  function sprite(ctx, name, frame, x, y, z, flip = false, anchor = 64) {
    const h = name === 'thunder-hit' ? 192 : 128
    ctx.save()
    ctx.translate(Math.round(x), Math.round(y))
    if (flip) ctx.scale(-1, 1)
    ctx.drawImage(images[name], frame * 128, 0, 128, h, -64 * z, -anchor * z, 128 * z, h * z)
    ctx.restore()
  }
  const CHAR_KIND = {
    '火': 'fire', '炎': 'fire', '焰': 'fire', '烈': 'fire', '陽': 'light',
    '水': 'water', '浪': 'water', '潮': 'water', '雨': 'water',
    '冰': 'ice', '寒': 'ice', '霜': 'ice', '雪': 'ice',
    '雷': 'thunder', '電': 'thunder', '霆': 'thunder',
    '木': 'wood', '藤': 'wood', '葉': 'wood', '春': 'wood', '藥': 'wood', '花': 'wood',
    '土': 'earth', '石': 'earth', '山': 'earth', '岩': 'earth', '地': 'earth',
    '金': 'blade', '劍': 'sword', '刃': 'blade', '刀': 'blade',
    '風': 'wind', '嵐': 'wind',
    '光': 'light', '聖': 'light', '佛': 'light', '天': 'light', '日': 'light',
    '暗': 'dark', '魔': 'dark', '陰': 'dark', '冥': 'dark', '魂': 'dark', '幽': 'dark', '鬼': 'dark', '煞': 'dark',
    '毒': 'poison', '蠱': 'poison',
    '血': 'blood',
  }
  const OVERRIDE = { jgQuan: 'earth', jgZhang: 'earth', ysBen: 'earth', ymLun: 'dark', ysHou: 'wind' }
  function styleOf(skill) {
    if (!skill) return { kind: 'palm', c: KINDS.palm, power: 1, tier: 0 }
    let kind = OVERRIDE[skill.id]
    if (!kind) for (const ch of String(skill.element || '') + (R.skillV2() ? '' : String(skill.name || ''))) if (CHAR_KIND[ch]) { kind = CHAR_KIND[ch]; break }
    kind = KINDS[kind] ? kind : 'orb'
    const dmg = (skill.effects || []).find((e) => e.t === 'dmg')
    return { kind, c: KINDS[kind], power: dmg ? Math.max(1, Math.min(3, dmg.mult || 1)) : 1, tier: skill.grade === 'advanced' ? 2 : skill.grade === 'sect' ? 1 : 0 }
  }

  /* ---------- 座標：{x,y}、函式、CSS 選擇器、{sel,dx,dy} 都可以 ---------- */
  function P(p) {
    if (!p) return null
    if (typeof p === 'function') return p()
    if (typeof p === 'string') p = { sel: p }
    if (p.sel) {
      const el = document.querySelector(p.sel); if (!el) return null
      const r = el.getBoundingClientRect(); if (!r.width && !r.height) return null
      return { h: r.height, x: r.left + r.width / 2 + (p.dx || 0), y: r.top + r.height / 2 + (p.dy || 0) }
    }
    return p
  }

  /* ---------- 效果佇列：world＝主城 Canvas（世界座標 px），screen＝整頁覆蓋層（螢幕 px） ---------- */
  const layers = { world: [], claws: [], screen: [] }
  let shakeUntil = 0, shakeAmp = 0
  function add(layer, dur, draw, delay = 0) {
    const e = { t0: now() + delay, dur, draw }
    layers[layer].push(e)
    if (layer === 'screen') startOverlay()
    return e
  }
  function shake(amp, ms) { if (reduce) return; shakeAmp = Math.max(shakeAmp, amp); shakeUntil = Math.max(shakeUntil, now() + ms) }
  function shakeOffset() {
    const t = now(); if (t > shakeUntil) { shakeAmp = 0; return { x: 0, y: 0 } }
    return { x: Math.round(rnd(-shakeAmp, shakeAmp)), y: Math.round(rnd(-shakeAmp, shakeAmp)) }
  }
  // 簡化特效：不畫粒子與光暈、不留拖尾，持續時間縮短
  const isLite = () => gameSetting('gfx.skillFx') === 'lite'
  let simple = false   // 目前這輪繪製是否簡化
  function run(ctx, list, remote = false) {
    const t = now()
    simple = remote || isLite()
    for (let i = list.length - 1; i >= 0; i--) {
      const e = list[i], k = (t - e.t0) / e.dur
      if (k < 0) continue
      if (k >= 1) { list.splice(i, 1); continue }
      ctx.save(); ctx.imageSmoothingEnabled = false
      try { e.draw(ctx, k, t - e.t0) } catch (err) { list.splice(i, 1) }
      ctx.restore()
    }
    simple = false
  }
  // 數字獨立成層，讓較晚加入的招式也不會蓋住數字
  const numbers = { world: [], screen: [] }
  const smallWidths = [18, 16, 17, 17, 18, 17, 18, 17, 17, 18, 17, 17, 8]
  const largeWidths = [28, 24, 27, 27, 28, 27, 28, 27, 27, 27, 27, 27, 8]
  const extraColors = { sword:'#8deaff', thunder:'#ddd0ff', poison:'#baff73', combo:'#ff99b8', formation:'#ffe675', burst:'#ff7856', burn:'#ffba87', summon:'#cdb6ff' }
  function extraStrike(kind, p, color, delay, map) {
    if (gameSetting('gfx.quality') === 'low' || reduce) return
    add('world', 360, (ctx,k) => {
      if (town.map !== map || !R.skillV2() || gameSetting('gfx.quality') === 'low') return
      ctx.translate(p.x,p.y)
      ctx.globalAlpha = 1-k
      ctx.strokeStyle = color; ctx.lineWidth = 3
      ctx.shadowColor = color; ctx.shadowBlur = 6
      ctx.beginPath()
      if (kind === 'summon') {
        const me = fxMe()
        ctx.moveTo(me.x-28-p.x,me.y-16-p.y); ctx.lineTo(0,0)
      } else if (kind === 'thunder') {
        ctx.moveTo(10,-85); ctx.lineTo(-9,-40); ctx.lineTo(8,-45); ctx.lineTo(0,0)
      } else if (kind === 'sword' || kind === 'combo') {
        const r = 18+20*k
        ctx.moveTo(-r,r); ctx.lineTo(r,-r)
        if (kind === 'combo') { ctx.moveTo(-r,-r); ctx.lineTo(r,r) }
      } else if (kind === 'formation') {
        ctx.rotate(k)
        ctx.arc(0,0,26,0,Math.PI*2)
        ctx.rect(-18,-18,36,36)
      } else {
        for (let j=0;j<8;j++) {
          ctx.rotate(Math.PI/4)
          ctx.moveTo(10+k*25,0)
          if (kind === 'poison') ctx.arc(6+k*25,0,4,0,Math.PI*2)
          else ctx.lineTo(24+k*25,0)
        }
      }
      ctx.stroke()
    },delay)
  }
  function number(layer, at, value, row, delay = 0, suffix = '', target, extra, pet = false) {
    if (!Number.isFinite(value) || value < 0 || (row < 3 && !Number.isSafeInteger(value))) return
    const p = P(at)
    if (!p) return
    const list = numbers[layer], t0 = now() + delay
    const dot = extra?.dot, kind = extra?.h.x
    const tint = extraColors[kind] || '#ffdc93'
    if (extra && (!dot || kind === 'summon')) extraStrike(kind, p, tint, delay, extra.map)
    if (dot) {
      const prev = list.find(e => e.dot && e.kind === kind && e.target === target && e.mob === extra.mob && e.map === extra.map && t0-e.t0 < 2000)
      if (prev) { prev.total += value; return prev.lane * 26 }
    }
    const text = (row === 2 ? '-' : row >= 3 ? '+' : '') + Number(value.toFixed(2))
    const small = row === 2, widths = small ? smallWidths : largeWidths
    const sheetName = small ? 'digits-s' : 'digits-l', cw = small ? 20 : 30, h = small ? 24 : 36
    const chars = Array.from(text, ch => '0123456789+-.'.indexOf(ch))
    const width = chars.reduce((w, i) => w + widths[i] - 2, 2)
    const color = ['#ffffff', '#ffb347', '#de99ff', '#94ff98', '#89daff'][row]
    const step = small ? 18 : 26, span = extra ? 110 : width + (suffix ? 40 : 0)
    // 各層記錄最近佔用的數字，時間相同時以加入順序判斷。
    const occupied = Array(small ? 3 : 5).fill(-1)
    for (let j = 0; j < list.length; j++) {
      const n = list[j]
      if (extra || n.kind ? (row > 1 || n.row > 1 || Math.abs(t0 - n.t0) > (n.dot ? 2000 : 950)) : (n.row !== row || Math.abs(t0 - n.t0) > 500)) continue
      const same = target != null && target === n.target
      const near = Math.abs(n.x - p.x) < (span + n.span) / 2 + 4
      if (!same && !near) continue
      for (let i = 0; i < occupied.length; i++) {
        const overlap = near && Math.abs(p.y - i * step - n.baseY) < step
        if (!overlap && !(same && i === n.lane)) continue
        if (occupied[i] < 0 || n.t0 >= list[occupied[i]].t0) occupied[i] = j
      }
    }
    let lane = occupied.indexOf(-1)
    if (lane < 0) {
      const oldest = occupied.reduce((a, b) => list[a].t0 === list[b].t0 ? Math.min(a, b) : list[a].t0 < list[b].t0 ? a : b)
      lane = occupied.indexOf(oldest)
    }
    const useDigits = loaded(sheetName), offset = lane * step
    list.push({ t0, dur: dot ? 2000 : 950, dot, kind, mob: extra?.mob, map: extra?.map, total: value, lane, row, target, x: p.x, baseY: p.y - offset, span, draw(ctx, k) {
      if (row < 4 && gameSetting('gfx.dmgNumbers') === false) return   // 第 0–3 列是傷害與治療，修為與靈力照常
      if (layer === 'world' && window.town?.view3d.active) {
        const point = typeof at === 'function' ? P(at) : hdPoint(p.x / 32, (p.y + 6) / 32, 1)
        if (point) ctx.translate(point.x - p.x, point.y - p.y)
      }
      const ms = k * 950, fade = seg(ms, 650, 950)
      const z = reduce ? 1 : 1.5 - 0.5 * easeOut(clamp01(ms / 120))
      const rise = reduce ? 0 : 22 * easeOut(clamp01(ms / 180)) - 5 * easeOut(seg(ms, 180, 330)) + fade * 20
      const y = Math.round(p.y - 28 - offset - rise)
      ctx.globalAlpha = (reduce ? clamp01(ms / 100) : 1) * (1 - fade)
      ctx.font = '900 18px sans-serif'
      ctx.lineJoin = 'round'
      ctx.lineWidth = 5
      ctx.strokeStyle = row === 4 ? '#102961' : '#24172e'
      ctx.fillStyle = color
      ctx.textBaseline = 'middle'
      ctx.textAlign = 'center'
      if (extra) {
        if (!R.skillV2() || extra.map !== town.map) return
        const label = (extra.h.n || '') + ' ' + this.total
        ctx.font = dot ? 'bold 13px sans-serif' : '900 17px sans-serif'
        ctx.fillStyle = tint
        if (dot) ctx.globalAlpha *= .78
        ctx.strokeText(label,p.x,y); ctx.fillText(label,p.x,y)
        return
      }
      if (pet) {
        ctx.font = '900 16px sans-serif'
        ctx.fillStyle = '#92ffe0'
        ctx.strokeText(text, p.x + 16, y)
        ctx.fillText(text, p.x + 16, y)
        return
      }
      if (!useDigits) {
        ctx.strokeText(text + suffix, p.x, y)
        ctx.fillText(text + suffix, p.x, y)
        return
      }
      let x = p.x - (width * z + (suffix ? 40 : 0)) / 2
      for (let j = 0; j < chars.length; j++) {
        const i = chars[j], w = widths[i]
        if (i === 12) {
          ctx.save()
          ctx.beginPath()
          ctx.arc(Math.round(x + 4 * z), Math.round(y + 12 * z), 2 * z, 0, Math.PI * 2)
          ctx.lineWidth = 4 * z
          ctx.strokeStyle = '#fff'
          ctx.stroke()
          ctx.lineWidth = 2 * z
          ctx.strokeStyle = '#102961'
          ctx.stroke()
          ctx.fill()
          ctx.restore()
        } else {
          const left = i === 1 ? (small ? 2 : 3) : 1
          ctx.drawImage(images[sheetName], i * cw + left, row * h, w, h,
            Math.round(x), Math.round(y - h / 2 * z) + (j % 2) * 3, Math.round(w * z), Math.round(h * z))
        }
        x += (w - 2) * z
      }
      if (suffix) {
        ctx.strokeText(suffix, Math.round(x + 23), y)
        ctx.fillText(suffix, Math.round(x + 23), y)
      }
    } })
    if (layer === 'screen') startOverlay()
    return offset
  }
  const drawWorld = ctx => {
    if (town.view3d.active && !net.gearLook) actions.clear()
    else actions.forEach(pruneAction)
    if (town.ghost) roGhost(ctx)
    run(ctx, layers.world)
    run(ctx, layers.claws)
    run(ctx, numbers.world)
  }

  // 覆蓋層（魔蛟、回合制戰鬥用）：有效果時才建立並跑動畫迴圈
  let ov = null, ovRaf = 0
  function startOverlay() {
    if (!ov) {
      ov = document.createElement('canvas')
      ov.setAttribute('aria-hidden', 'true')
      ov.style.cssText = 'position:fixed;inset:0;width:100vw;height:100vh;pointer-events:none;z-index:80'
      document.body.appendChild(ov)
    }
    if (!ovRaf) ovRaf = requestAnimationFrame(ovFrame)
  }
  function ovFrame() {
    const dpr = window.devicePixelRatio || 1, w = window.innerWidth, h = window.innerHeight
    if (ov.width !== Math.round(w * dpr) || ov.height !== Math.round(h * dpr)) { ov.width = Math.round(w * dpr); ov.height = Math.round(h * dpr) }
    const ctx = ov.getContext('2d')
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.clearRect(0, 0, w, h); ctx.imageSmoothingEnabled = false
    run(ctx, layers.screen)
    run(ctx, numbers.screen)
    ovRaf = layers.screen.length || numbers.screen.length ? requestAnimationFrame(ovFrame) : 0
    if (!ovRaf) ctx.clearRect(0, 0, w, h)
  }

  /* ---------- 繪圖小工具 ---------- */
  function glow(ctx, x, y, r, color, a = 1) {
    if (simple) return
    const g = ctx.createRadialGradient(x, y, 0, x, y, r)
    g.addColorStop(0, color); g.addColorStop(1, 'rgba(0,0,0,0)')
    ctx.globalAlpha = a; ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill(); ctx.globalAlpha = 1
  }
  function ring(ctx, x, y, r, color, w, a, sy = 0.5) {
    ctx.globalAlpha = a; ctx.strokeStyle = color; ctx.lineWidth = w
    ctx.beginPath(); ctx.ellipse(x, y, r, r * sy, 0, 0, Math.PI * 2); ctx.stroke(); ctx.globalAlpha = 1
  }
  function drawSword(ctx, x, y, ang, s = 1, a = 1) {   // ang：劍尖指向的角度
    ctx.save(); ctx.globalAlpha = a; ctx.translate(x, y); ctx.rotate(ang - Math.PI / 2); ctx.scale(s, s)
    if (ready(sword)) ctx.drawImage(sword, -5, -11)
    else { ctx.fillStyle = '#d0ecff'; ctx.fillRect(-1.5, -10, 3, 20); ctx.fillStyle = '#e8c050'; ctx.fillRect(-4, -4, 8, 2) }
    ctx.restore()
  }
  const parts = (n, f) => Array.from({ length: n }, (_, i) => f(i))
  function slashX(ctx, x, y, r, c, a) {   // 交叉斬痕
    ctx.globalAlpha = a; ctx.lineCap = 'round'
    for (const [d, w, col] of [[1, 5, c[2]], [1, 2.5, c[0]]]) {
      ctx.strokeStyle = col; ctx.lineWidth = w * d
      ctx.beginPath(); ctx.moveTo(x - r, y - r); ctx.lineTo(x + r, y + r); ctx.moveTo(x + r, y - r); ctx.lineTo(x - r, y + r); ctx.stroke()
    }
    ctx.globalAlpha = 1
  }
  function burst(ctx, x, y, k, list, c, sizeMul = 1) {  // 往外噴的粒子
    if (simple) return
    for (const p of list) {
      const d = easeOut(k) * p.d, px = x + Math.cos(p.a) * d, py = y + Math.sin(p.a) * d * 0.7 + (p.g || 0) * k * k * 30
      ctx.globalAlpha = 1 - k; ctx.fillStyle = p.c || c[1]
      const s = Math.max(1, p.s * sizeMul * (1 - k * 0.6)); ctx.fillRect(px - s / 2, py - s / 2, s, s)
    }
    ctx.globalAlpha = 1
  }

  const breathColors = {frog:'#e7ac39',skyfox:'#ffac97',azure:'#26cbc9',qilin:'#ff602d',
    kunpeng:'#65ceff',baize:'#edf3ff',yinglong:'#ffdc32'}
  const pendingBreaths = new Set(), jets = {}
  function prepareBreaths() {
    const im = images['breath-hit']
    if (im.naturalWidth !== 1024 || im.naturalHeight !== 128) return im.onerror()
    for (const id of pendingBreaths) tintBreath(im,id)
    pendingBreaths.clear()
  }
  function tintBreath(im,id) {
    const color = breathColors[id], rgb = color.slice(1).match(/../g).map(v => parseInt(v,16))
    const c = document.createElement('canvas')
    c.width = 1024
    c.height = 128
    const g = c.getContext('2d')
    g.drawImage(im,0,0)
    const pixels = g.getImageData(0,0,1024,128), data = pixels.data
    // Use coverage as well as luminance because translucent edges are nearly white.
    for (let i=0;i<data.length;i+=4) {
      const alpha = data[i+3]/255
      if (!alpha) continue
      const v = alpha*data[i]/255
      const shade = Math.min(1,v/.63), white = Math.max(0,(v-.77)/.23)
      for (let j=0;j<3;j++) {
        const base = rgb[j], dark = base*base/510
        data[i+j] = (dark+(base-dark)*shade)*(1-white)+255*white
      }
      data[i+3] = 255*Math.pow(alpha,.78)
    }
    g.putImageData(pixels,0,0)
    const out = document.createElement('canvas')
    out.width = 1024
    out.height = 128
    const glow = out.getContext('2d')
    glow.shadowColor = color+'99'
    glow.shadowBlur = 10
    for (let x=0;x<1024;x+=128) {
      glow.save()
      glow.beginPath()
      glow.rect(x,0,128,128)
      glow.clip()
      glow.drawImage(c,x,0,128,128,x,0,128,128)
      glow.restore()
    }
    images['breath-'+id] = out
  }
  function makeJet(color) {
    const c = document.createElement('canvas')
    c.width = 128
    c.height = 48
    const g = c.getContext('2d'), band = g.createLinearGradient(0,0,0,48)
    for (const [t,col] of [[0,color+'00'],[.32,color],[.46,'#ffffff'],[.54,'#ffffff'],[.68,color],[1,color+'00']])
      band.addColorStop(t,col)
    g.fillStyle = band
    g.fillRect(0,0,128,48)
    const fade = g.createLinearGradient(0,0,128,0)
    fade.addColorStop(0,'transparent')
    fade.addColorStop(.16,'white')
    fade.addColorStop(.82,'white')
    fade.addColorStop(1,'transparent')
    g.globalCompositeOperation = 'destination-in'
    g.fillStyle = fade
    g.fillRect(0,0,128,48)
    return c
  }
  function petJet(ctx,id,x,y,tx,ty,k) {
    const jet = jets[id], d = Math.hypot(tx-x,ty-y)
    if (!jet || !d || reduce) return
    ctx.save()
    ctx.translate(x,y)
    ctx.rotate(Math.atan2(ty-y,tx-x))
    const alpha = ctx.globalAlpha*k
    if (!isLite()) {
      ctx.globalAlpha = alpha*.32
      ctx.drawImage(jet,0,-20,d,40)
    }
    ctx.globalAlpha = alpha
    ctx.drawImage(jet,0,-10,d,20)
    ctx.restore()
  }
  function petHit(kind, target, delay, flip, id) {
    const src = kind+'-hit', map = town.map, lite = isLite(), step = lite ? 25 : 35
    loadFx(src)
    if (kind === 'breath') {
      if (!reduce) jets[id] ||= makeJet(breathColors[id])
      if (!images['breath-'+id] && !pendingBreaths.has(id)) {
        pendingBreaths.add(id)
        if (ready(images[src])) queueMicrotask(prepareBreaths)
      }
    }
    const art = kind === 'breath' ? 'breath-'+id : src
    const lag = reduce ? 0 : lite ? 60 : 90
    add('claws', step * 8, (ctx, k, ms) => {
      if (town.map !== map) return
      const hit = (kind === 'breath' ? images[art] : loaded(art)) ? art : 'light-hit'
      if (hit === 'light-hit' && !loaded(hit)) return
      if (reduce) ctx.globalAlpha *= Math.min(1, k * 5, (1-k) * 3)
      sprite(ctx, hit, reduce ? 3 : Math.floor(ms / step), target.x, target.y - (target.centered ? 0 : 8), 1.2, flip)
    }, delay + lag)
  }

  const palmHalos = new Map()
  function palmGlow(ctx, x, y, radius, color, alpha) {
    let halo = palmHalos.get(color)
    if (!halo) {
      halo = document.createElement('canvas')
      halo.width = halo.height = 64
      const g = halo.getContext('2d'), grad = g.createRadialGradient(32,32,0,32,32,32)
      grad.addColorStop(0,color)
      grad.addColorStop(1,'transparent')
      g.fillStyle = grad
      g.fillRect(0,0,64,64)
      palmHalos.set(color,halo)
    }
    ctx.globalAlpha = alpha
    ctx.drawImage(halo,x-radius,y-radius,2*radius,2*radius)
    ctx.globalAlpha = 1
  }

  /* ---------- 攻擊招式：from 施法者、to 目標 ---------- */
  // 回傳命中時間（毫秒），讓傷害數字在動畫打到時才跳出來
  // 劍尖距握把 104 像素，外緣再延伸三個角色單位。
  // Shared centerline for the glow, braid and fittings.
  const whipY = new Float32Array(17)
  function whipTrail(ctx,kind,dir,col,ms,lite,weapon) {
    const p = Looks.gearPose(kind,dir,col,ms/420)
    ctx.translate(p.x,p.y)
    ctx.rotate(p.rot-Math.PI/2)
    const k = smooth(seg(ms,60,220))*(1-smooth(seg(ms,225,360)))
    const hd = weapon.size === 256, base = hd ? 14 : 6
    const q = weapon.q, moving = q && Looks.gearMotion()
    const n = lite ? 8 : 16, dx = (75-base)*k/n
    ctx.lineCap = ctx.lineJoin = 'round'
    for (let i=0;i<=n;i++) {
      const u = i/n
      whipY[i] = Math.sin(Math.PI*u)*Math.sin(6*u-ms*.032)*(17-10*k)*k
    }
    if (q && k>0) {
      ctx.beginPath()
      ctx.moveTo(base,0)
      for (let i=1;i<=n;i++) ctx.lineTo(base+i*dx,whipY[i])
      ctx.lineTo(base+n*dx+7*k,-2*k)
      ctx.save()
      if (moving && q>=2) {
        ctx.strokeStyle = weapon.light
        ctx.globalAlpha *= .17+.065*q+(q>=3 ? .08*Math.sin(ms*.045) : 0)
        ctx.lineWidth = 6+2*q
        ctx.stroke()
      }
      ctx.restore()
      ctx.strokeStyle = q>=3 ? weapon.accent : weapon.light
      ctx.lineWidth = 5.4+.7*q
      ctx.stroke()
    }
    for (let layer=1;layer>=0;layer--) {
      ctx.strokeStyle = layer ? '#32180e' : '#92502a'
      for (let i=1;i<=n;i++) {
        ctx.beginPath()
        ctx.moveTo(base+(i-1)*dx,whipY[i-1])
        ctx.lineTo(base+i*dx,whipY[i])
        ctx.lineWidth = 2.8-1.6*i/n+layer*1.35
        ctx.stroke()
      }
    }
    if (k>.04) for (let i=1;i<=n;i++) {
      const tip = i===n, dy = whipY[i]-whipY[i-1]
      ctx.save()
      ctx.translate(base+(tip ? i : i-.5)*dx,whipY[i]-(tip ? 0 : dy*.5))
      ctx.rotate(Math.atan2(dy,dx))
      ctx.scale(tip ? k : k*16/n,Math.min(1,k*3)*(1.12-.46*i/n))
      ctx.beginPath()
      if (tip) {
        ctx.moveTo(-1,-2.7)
        ctx.quadraticCurveTo(4,-1,8,-3)
        ctx.quadraticCurveTo(5,2.5,-1,2.7)
      } else if (i%2) {
        ctx.moveTo(-1,-1.4)
        ctx.lineTo(1,1.4)
        ctx.strokeStyle = '#d08b4c'
        ctx.lineWidth = 1
        ctx.stroke()
        ctx.restore()
        continue
      } else {
        ctx.moveTo(-2.6,-2.5)
        ctx.quadraticCurveTo(0,-.4,2.6,-2.5)
        ctx.lineTo(2.6,2.5)
        ctx.quadraticCurveTo(0,.4,-2.6,2.5)
      }
      ctx.closePath()
      ctx.strokeStyle = '#432411'
      ctx.lineWidth = 2
      ctx.stroke()
      ctx.fillStyle = '#ffe7af'
      ctx.fill()
      if (tip && moving && q===4) {
        ctx.strokeStyle = weapon.accent
        ctx.lineWidth = 1.8
        for (let j=-1;j<=1;j++) {
          const y = j*6+2*Math.sin(ms*.07)
          ctx.beginPath()
          ctx.moveTo(5,y+3)
          ctx.quadraticCurveTo(10,y+2,13-Math.abs(j)*2,y-3)
          ctx.stroke()
        }
      }
      ctx.restore()
    }
    ctx.rotate(Math.PI/2)
    ctx.scale(.42,.42)
    // V2 beast head starts at the bottom of the coil. Keep grip (128,216).
    if (hd) {
      ctx.beginPath()
      ctx.moveTo(-10,-33)
      ctx.lineTo(-5.5,-37.5)
      ctx.lineTo(0,-35)
      ctx.lineTo(5.5,-37.5)
      ctx.lineTo(10,-33)
      ctx.lineTo(10,17)
      ctx.lineTo(-10,17)
      ctx.closePath()
      ctx.clip()
      ctx.drawImage(weapon.image,weapon.cell*256+108,140,40,110,-10,-38,20,55)
    } else ctx.drawImage(weapon.image,weapon.cell*128+54,92,20,34,-10,-16,20,34)
  }
  function sampleTrail(ctx,kind,dir,col,ms,lite,weapon) {
    const p = Looks.gearPose(kind,dir,col,ms/420)
    const spear = weapon.cell === 10, q = weapon.q
    const detail = !lite && !reduce && Looks.gearMotion()
    const sign = dir === 'l' || dir === 'd' ? -1 : 1
    ctx.translate(p.x,p.y)
    ctx.rotate(p.rot)
    ctx.lineCap = 'round'
    const alpha = ctx.globalAlpha
    if (spear) {
      const tip = 104*p.scale*(p.height ?? 1)
      const length = (22+3*q)*(dir === 'u' ? .55 : 1)
      ctx.translate(0,-tip)
      // Keep the gold core visible even without animated glow.
      for (const [width,color,opacity] of [[10+q,'#923aff',.32],[5+.5*q,'#933aff',.93],[2,'#ffda56',1]]) {
        ctx.globalAlpha = alpha*opacity
        ctx.strokeStyle = color
        ctx.lineWidth = width
        ctx.beginPath()
        ctx.moveTo(0,tip*.32)
        ctx.lineTo(0,-length)
        ctx.stroke()
      }
      if (detail) for (const side of [-1,1]) {
        ctx.strokeStyle = side < 0 ? '#d394ff' : '#ffbf35'
        ctx.lineWidth = 1.4
        ctx.beginPath()
        ctx.moveTo(0,6)
        ctx.lineTo(side*(5+q),-length*.34)
        ctx.lineTo(side*3,-length*.28)
        ctx.lineTo(0,-length*.88)
        ctx.stroke()
      }
      return
    }
    const sweep = .45+1.55*seg(ms,95,235)
    for (let i=detail ? 3 : 2;i>=0;i--) {
      ctx.globalAlpha = alpha*(i === 0 ? .95 : .65/i/i)
      ctx.strokeStyle = i ? weapon.light : '#eaffff'
      ctx.lineWidth = (1.4+i*i*3.6)*(1+.09*q)
      ctx.beginPath()
      ctx.arc(0,0,(85-i*4)*p.scale,-Math.PI/2-sign*sweep,-Math.PI/2,sign<0)
      ctx.stroke()
    }
  }
  function swordTrail(ctx,kind,dir,col,ms,lite,weapon) {
    const knife = weapon.cell === 5, basic = !weapon.q
    const color = basic && weapon.cell === 3 ? '#683d91' : weapon.light
    const strong = weapon.q === 4 && Looks.gearMotion()
    const width = strong ? (knife ? 20 : 15.5) : knife ? 17 : 10
    const end = Math.min(235,ms), start = Math.max(95,end-105)
    const n = lite ? 10 : 20, points = []
    for (let i=0;i<=n;i++) {
      const u = i/n, pose = Looks.gearPose(kind,dir,col,lerp(start,end,u)/420)
      const dx = Math.sin(pose.rot), dy = -Math.cos(pose.rot), r = 104*pose.scale+3
      points.push({x:pose.x+r*dx,y:pose.y+r*dy,dx,dy,width:width*Math.sin(Math.PI*u)})
    }
    for (const [depth,shade] of [[1,color+(strong ? '66' : '56')],[.72,color+(strong ? 'b0' : '99')],[.44,color+'ee'],[strong ? .32 : .19,weapon.cell === 3 ? '#ffc344' : knife ? (basic ? '#ff6060' : '#ffe1bb') : weapon.accent]]) {
      ctx.fillStyle = shade
      ctx.beginPath()
      for (const p of points) ctx.lineTo(p.x,p.y)
      for (let i=n;i>=0;i--) {
        const p = points[i], d = p.width*depth
        ctx.lineTo(p.x-d*p.dx,p.y-d*p.dy)
      }
      ctx.fill()
    }
  }
  function strike(layer, skill, from, to, opt = {}) {
    const st = styleOf(skill), z = (opt.scale || (layer === 'screen' ? 1.7 : 1)) * (1 + (st.power - 1) * 0.3 + st.tier * 0.15)
    const palm = st.kind === 'palm'
    const big = st.tier >= 2 || st.power >= 2.2
    const lite = opt.remote || isLite(), step = palm ? (lite ? 21 : 30) : lite ? 40 : 60
    const T = ({ palm: 420, sword: 520, thunder: 560, earth: 640, light: 600, blade: 760 }[st.kind] || 620) * (lite ? .7 : 1)
    const hitAt = { palm: 220 / 420, sword: 0.42, thunder: 0.28, earth: 0.35, light: 0.3, blade: 0.55 }[st.kind] || 0.5
    const c = st.c
    const sparks = palm ? [] : parts(lite ? 4 : 10 + st.tier * 6, () => ({ a: rnd(0, Math.PI * 2), d: rnd(12, 30) * z, s: rnd(2, 4), g: rnd(0, 1), c: Math.random() < 0.5 ? c[0] : c[1] }))
    const trail = []
    const impactFx = () => { if (big && !opt.remote) shake(layer === 'world' ? 3 : 5, 200) }
    let impacted = false
    // 掌印從命中才播第零格，獨立留足八格，不延長角色動作。
    const hit = Math.round(T * hitAt), duration = Math.max(T, hit + step * (palm ? 8 : 7))
    const art = palm && !loaded('palm-hit') ? 'light-hit' : st.kind + '-hit', ball = st.kind + '-ball', scale = size(layer, st, skill, opt)
    const wave = palm && loaded('palm-wave'), start = lite ? 63 : 90
    const action = palm && layer === 'world' && actions.get(opt.owner)
    let hand
    const useHit = loaded(art), useBall = loaded(ball)
    add(layer, duration, (ctx, progress, ms) => {
      const k = ms / T
      if (action && cancelled(action)) return
      const a = action?.armed ? P(from) : hand || P(from)
      const b = layer === "world" && window.town?.view3d.active && typeof to !== "function" ? hdPoint(to.x / 32, (to.y + 6) / 32, 1) : P(to)
      if (!a || !b) return
      const ang = Math.atan2(b.y - a.y, b.x - a.x)
      if (ms >= hit && !impacted) { impacted = true; impactFx() }
      const kt = seg(k, 0, hitAt), ki = seg(k, hitAt, 1)
      if (palm) {
        if (action?.armed && net.gearLook) {
          const elapsed = (now()-action.time)/action.speed
          if (!reduce && (elapsed < 60 || elapsed >= 360)) return
          const self = action.name === net.name, who = self ? town.me : town.players[action.name]
          if (!who) return
          const lk = self ? state.look : who.lk
          const gv = self ? Looks.gear(state.equipped) : who.gv
          const {kind,weapon} = Looks.gearParts(lk,net.hero25 && (self ? state.look25 : who.l25),gv)
          if (!weapon) return
          const small = kind.startsWith('custom')
          const scale = action.in3d ? (a.foot-a.chest)/(.56*72) : small ? 2/3 : 1
          ctx.translate(a.x,a.foot)
          ctx.scale(scale,scale)
          const dir = action.drawDir || action.dir || who.f, col = action.col || 0
          const time = reduce ? 220 : elapsed
          if (weapon.cell === 6) whipTrail(ctx,kind,dir,col,time,lite,weapon)
          else if (time >= 95 && time < 325) {
            ctx.globalAlpha *= 1-seg(time,235,325)
            if (weapon.cell >= 10) sampleTrail(ctx,kind,dir,col,time,lite,weapon)
            else swordTrail(ctx,kind,dir,col,time,lite,weapon)
          }
          return
        }
        if (ms >= hit) {
          const fade = reduce ? Math.min(1,(ms-hit)/60,(duration-ms)/70) : 1
          ctx.globalAlpha = fade
          if (useHit) sprite(ctx,art,reduce ? 3 : Math.floor((ms-hit)/step),b.x,b.y,scale)
          else palmGlow(ctx,b.x,b.y,24*z,c[1],reduce ? fade : 1-ki)
          return
        }
        if (reduce || ms < start) return
        if (!hand) {
          const reach = from?.sel ? 0 : Math.min(14*z, Math.hypot(b.x-a.x,b.y-a.y)*.45)
          hand = {x:a.x+Math.cos(ang)*reach,y:a.y+Math.sin(ang)*reach}
        }
        const u = seg(ms,start,hit), x = lerp(hand.x,b.x,u), y = lerp(hand.y,b.y,u)
        if (wave) {
          ctx.translate(x,y)
          ctx.rotate(ang)
          if (b.x < hand.x) ctx.scale(1,-1)
          sprite(ctx,'palm-wave',Math.min(5,Math.floor(u*6)),0,0,scale*(.55+.3*u))
        } else {
          if (!lite) palmGlow(ctx,x,y,20*z,c[2],.45)
          palmGlow(ctx,x,y,13*z,c[1],.8)
          palmGlow(ctx,x,y,7*z,c[0],1)
        }
        return
      }
      if (useHit) {
        const frame = 1 + Math.floor((ms - hit) / step)
        const mirror = b.x < a.x && (st.kind === 'sword' || st.kind === 'blood')
        if (frame >= 0 && frame < 8) sprite(ctx, art, frame, b.x, b.y, scale, mirror, st.kind === 'thunder' ? 152 : 64)
        if (st.kind !== 'sword' && (!balls.includes(st.kind) || ms >= hit)) return
      }
      if (ms >= T) return
      switch (st.kind) {
        case 'sword': {   // 御劍：飛出 → 斬擊 → 收劍
          let x, y
          if (k < hitAt) { const e = easeOut(kt); x = lerp(a.x, b.x, e); y = lerp(a.y, b.y, e) - Math.sin(e * Math.PI) * 10 * z }
          else { const e = easeIn(seg(k, hitAt + 0.15, 1)); x = lerp(b.x, a.x, e); y = lerp(b.y, a.y, e) - Math.sin(e * Math.PI) * 14 * z }
          if (!lite) trail.push({ x, y }); if (trail.length > 7) trail.shift()
          ctx.lineCap = 'round'
          for (let i = 1; i < trail.length; i++) { ctx.globalAlpha = i / trail.length * 0.7; ctx.strokeStyle = c[1]; ctx.lineWidth = 3 * z * i / trail.length; ctx.beginPath(); ctx.moveTo(trail[i - 1].x, trail[i - 1].y); ctx.lineTo(trail[i].x, trail[i].y); ctx.stroke() }
          ctx.globalAlpha = 1
          glow(ctx, x, y, 10 * z, 'rgba(127,216,255,.55)')
          drawSword(ctx, x, y, k < hitAt ? ang : ang + Math.PI, z * (layer === 'screen' ? 1 : 1))
          if (!useHit && k >= hitAt && ki < 0.45) {
            const e = ki / 0.45
            ctx.globalAlpha = 1 - e; ctx.strokeStyle = c[0]; ctx.lineWidth = 3 * z
            ctx.beginPath(); ctx.arc(b.x, b.y, 14 * z, ang - 1.2 + e * 0.6, ang + 0.6 + e * 0.6); ctx.stroke()
            burst(ctx, b.x, b.y, e, sparks.slice(0, 8), c, z)
          }
          break
        }
        case 'thunder': {   // 天雷：從天而降
          const top = { x: b.x + rnd(-6, 6), y: b.y - 150 * z }
          if (k < hitAt + 0.25) {   // 雷光由上往下劈，命中後閃爍
            const reach = easeOut(seg(k, 0, hitAt)), n = 7
            const pts = [{ x: top.x, y: top.y }]
            for (let i = 1; i <= n; i++) { const e = i / n; if (e > reach) break; pts.push({ x: lerp(top.x, b.x, e) + (i === n ? 0 : rnd(-12, 12) * z), y: lerp(top.y, b.y, e) }) }
            if (reach < 1) pts.push({ x: lerp(top.x, b.x, reach), y: lerp(top.y, b.y, reach) })
            ctx.globalAlpha = k >= hitAt && Math.floor(k * 40) % 2 ? 0.5 : 1
            ctx.lineJoin = 'round'; ctx.lineCap = 'round'
            for (const [w, col] of [[7 * z, c[2]], [3 * z, c[1]], [1.5 * z, c[0]]]) {
              ctx.strokeStyle = col; ctx.lineWidth = w; ctx.beginPath()
              pts.forEach((q, i) => (i ? ctx.lineTo(q.x, q.y) : ctx.moveTo(q.x, q.y))); ctx.stroke()
            }
            ctx.globalAlpha = 1
          }
          if (k >= hitAt) {
            glow(ctx, b.x, b.y, 40 * z * (1 - ki), 'rgba(255,255,200,.9)', 1 - ki)
            ring(ctx, b.x, b.y + 6, 30 * z * easeOut(ki), c[2], 3, 1 - ki)
            burst(ctx, b.x, b.y, ki, sparks, c, z)
          }
          break
        }
        case 'earth': {   // 地刺：從目標腳下竄出
          const n = 3 + st.tier * 2
          for (let i = 0; i < n; i++) {
            const ox = (i - (n - 1) / 2) * 9 * z, h = 26 * z * (1 - Math.abs(i - (n - 1) / 2) / n) + 8 * z
            const rise = easeOut(seg(k, i * 0.04, hitAt + 0.1)), fall = seg(k, 0.75, 1)
            const hh = h * rise * (1 - fall)
            ctx.fillStyle = c[2]; ctx.beginPath(); ctx.moveTo(b.x + ox - 6 * z, b.y + 10); ctx.lineTo(b.x + ox, b.y + 10 - hh); ctx.lineTo(b.x + ox + 6 * z, b.y + 10); ctx.fill()
            ctx.fillStyle = c[1]; ctx.beginPath(); ctx.moveTo(b.x + ox - 2 * z, b.y + 10); ctx.lineTo(b.x + ox, b.y + 10 - hh); ctx.lineTo(b.x + ox + 3 * z, b.y + 10); ctx.fill()
          }
          if (k >= hitAt) burst(ctx, b.x, b.y + 8, ki, sparks, ['#ffffff', '#d8c8a0', '#8a7050'], z)
          ring(ctx, b.x, b.y + 10, 24 * z * easeOut(k), c[1], 2, 0.6 * (1 - k))
          break
        }
        case 'light': {   // 光束
          const w = 10 * z * Math.sin(Math.min(1, k * 1.6) * Math.PI)
          ctx.lineCap = 'round'
          for (const [ww, col, al] of [[w * 2.2, c[2], 0.35], [w, c[1], 0.8], [w * 0.4, c[0], 1]]) { ctx.globalAlpha = al; ctx.strokeStyle = col; ctx.lineWidth = Math.max(0.5, ww); ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke() }
          ctx.globalAlpha = 1
          glow(ctx, a.x, a.y, 14 * z * (1 - k), 'rgba(255,240,180,.8)')
          if (k >= hitAt) { glow(ctx, b.x, b.y, 34 * z * (1 - ki), 'rgba(255,250,210,.95)'); burst(ctx, b.x, b.y, ki, sparks, c, z) }
          break
        }
        case 'blade': {   // 萬劍歸宗：數把金劍從天而落
          const n = 3 + st.tier * 2
          for (let i = 0; i < n; i++) {
            const s0 = i * (hitAt / n) * 0.8, kk = seg(k, s0, s0 + hitAt * 0.5)
            if (kk <= 0) continue
            const ox = Math.sin(i * 2.3) * 16 * z, tx = b.x + ox, ty = b.y + Math.cos(i * 1.7) * 6
            if (kk < 1) drawSword(ctx, tx, lerp(ty - 120 * z, ty, easeIn(kk)), Math.PI / 2, z, 1)
            else { const e = seg(k, s0 + hitAt * 0.5, s0 + hitAt * 0.5 + 0.25); if (e < 1) { drawSword(ctx, tx, ty, Math.PI / 2, z, 1 - e); ring(ctx, tx, ty + 6, 12 * z * e, c[0], 2, 1 - e) } }
          }
          if (k >= hitAt) { slashX(ctx, b.x, b.y, 14 * z, c, 1 - ki); burst(ctx, b.x, b.y, ki, sparks, c, z) }
          break
        }
        default: {   // 飛行彈：火球、水箭、冰錐、藤葉、風刃、暗球、毒霧、血珠、靈氣彈
          if (k < hitAt) {
            const e = st.kind === 'wind' ? kt : easeIn(kt * 0.6 + 0.4 * kt)
            const x = lerp(a.x, b.x, e), y = lerp(a.y, b.y, e) - Math.sin(e * Math.PI) * (st.kind === 'fire' ? 18 : 6) * z
            if (!lite) trail.push({ x, y }); if (trail.length > 10) trail.shift()
            if (useBall) {
              ctx.fillStyle = c[1]
              for (let i = 0; i < trail.length; i += 2) {
                ctx.beginPath()
                ctx.arc(trail[i].x, trail[i].y, (1 + i / 4) * scale, 0, Math.PI * 2)
                ctx.fill()
              }
              ctx.translate(x, y)
              ctx.rotate(Math.atan2(b.y - y, b.x - x))
              if (b.x < a.x) ctx.scale(1, -1)
              ctx.drawImage(images[ball], Math.floor(ms / 70) % 4 * 64, 0, 64, 48, -32 * scale, -24 * scale, 64 * scale, 48 * scale)
            } else projectile(ctx, st, x, y, ang, z, k, trail)
          } else impact(ctx, st, b.x, b.y, ki, z, sparks, ang)
        }
      }
    })
    return Math.round(T * hitAt)
  }

  function projectile(ctx, st, x, y, ang, z, k, trail) {
    const c = st.c
    for (let i = 0; i < trail.length; i++) {   // 拖尾
      const p = trail[i], f = (i + 1) / trail.length
      ctx.globalAlpha = f * 0.5; ctx.fillStyle = st.kind === 'fire' ? (i % 2 ? c[2] : c[1]) : c[1]
      const s = (st.kind === 'fire' ? 6 : 3) * z * f; ctx.beginPath(); ctx.arc(p.x + (st.kind === 'fire' ? rnd(-2, 2) : 0), p.y, s, 0, Math.PI * 2); ctx.fill()
    }
    ctx.globalAlpha = 1
    ctx.save(); ctx.translate(x, y); ctx.rotate(ang)
    switch (st.kind) {
      case 'fire':
        glow(ctx, 0, 0, 18 * z, 'rgba(255,150,60,.8)')
        ctx.fillStyle = c[2]; ctx.beginPath(); ctx.arc(0, 0, 8 * z, 0, Math.PI * 2); ctx.fill()
        ctx.fillStyle = c[1]; ctx.beginPath(); ctx.arc(1, 0, 5.5 * z, 0, Math.PI * 2); ctx.fill()
        ctx.fillStyle = c[0]; ctx.beginPath(); ctx.arc(2, 0, 3 * z, 0, Math.PI * 2); ctx.fill()
        break
      case 'water': case 'ice':
        glow(ctx, 0, 0, 14 * z, st.kind === 'ice' ? 'rgba(200,245,255,.7)' : 'rgba(110,210,245,.7)')
        ctx.fillStyle = c[2]; ctx.beginPath(); ctx.moveTo(12 * z, 0); ctx.lineTo(-10 * z, -4 * z); ctx.lineTo(-6 * z, 0); ctx.lineTo(-10 * z, 4 * z); ctx.fill()
        ctx.fillStyle = c[0]; ctx.beginPath(); ctx.moveTo(10 * z, 0); ctx.lineTo(-4 * z, -1.5 * z); ctx.lineTo(-4 * z, 1.5 * z); ctx.fill()
        break
      case 'wood':
        for (let i = 0; i < 3; i++) {
          const r = k * 30 + i * 2.1
          ctx.save(); ctx.translate(Math.cos(r) * 6 * z, Math.sin(r) * 6 * z); ctx.rotate(r)
          ctx.fillStyle = i % 2 ? c[1] : c[2]; ctx.beginPath(); ctx.ellipse(0, 0, 5 * z, 2.2 * z, 0, 0, Math.PI * 2); ctx.fill(); ctx.restore()
        }
        glow(ctx, 0, 0, 10 * z, 'rgba(160,240,120,.6)')
        break
      case 'wind':
        for (let i = 0; i < 3; i++) {
          ctx.globalAlpha = 1 - i * 0.28; ctx.strokeStyle = i ? c[1] : c[0]; ctx.lineWidth = 2.5 * z
          ctx.beginPath(); ctx.arc(-i * 7 * z, 0, 10 * z, -1.1, 1.1); ctx.stroke()
        }
        break
      default: {   // dark / poison / blood / orb
        const wob = 1 + Math.sin(k * 60) * 0.12
        glow(ctx, 0, 0, 16 * z, st.kind === 'dark' ? 'rgba(160,90,224,.7)' : st.kind === 'poison' ? 'rgba(155,224,74,.6)' : st.kind === 'blood' ? 'rgba(255,90,90,.6)' : 'rgba(150,220,255,.7)')
        ctx.fillStyle = c[2]; ctx.beginPath(); ctx.arc(0, 0, 7 * z * wob, 0, Math.PI * 2); ctx.fill()
        ctx.fillStyle = c[1]; ctx.beginPath(); ctx.arc(-1, -1, 4.5 * z, 0, Math.PI * 2); ctx.fill()
        ctx.fillStyle = c[0]; ctx.fillRect(-2 * z, -3 * z, 2 * z, 2 * z)
      }
    }
    ctx.restore()
  }

  function impact(ctx, st, x, y, k, z, sparks, ang) {
    const c = st.c
    switch (st.kind) {
      case 'fire':
        glow(ctx, x, y, 36 * z * (0.6 + k * 0.6), 'rgba(255,170,60,.9)', 1 - k)
        ring(ctx, x, y + 6, 30 * z * easeOut(k), c[2], 4, 1 - k)
        burst(ctx, x, y, k, sparks.map((p) => ({ ...p, g: -p.g })), c, z * 1.2)
        break
      case 'water':
        ring(ctx, x, y + 6, 28 * z * easeOut(k), c[1], 3, 1 - k)
        ring(ctx, x, y + 6, 16 * z * easeOut(k), c[0], 2, 1 - k)
        burst(ctx, x, y - 4, k, sparks.map((p) => ({ ...p, g: 1.5 })), c, z)
        break
      case 'ice':
        ctx.lineCap = 'round'
        for (let i = 0; i < 8; i++) {
          const a = i * Math.PI / 4 + 0.3, r = 22 * z * easeOut(k)
          ctx.globalAlpha = 1 - k; ctx.strokeStyle = i % 2 ? c[0] : c[1]; ctx.lineWidth = 3 * z * (1 - k * 0.5)
          ctx.beginPath(); ctx.moveTo(x + Math.cos(a) * r * 0.3, y + Math.sin(a) * r * 0.3); ctx.lineTo(x + Math.cos(a) * r, y + Math.sin(a) * r * 0.8); ctx.stroke()
        }
        ring(ctx, x, y + 6, 26 * z * easeOut(k), c[2], 2, 1 - k)
        glow(ctx, x, y, 20 * z, 'rgba(220,250,255,.8)', 1 - k)
        break
      case 'wood':
        for (const p of sparks) {
          const d = easeOut(k) * p.d, px = x + Math.cos(p.a) * d, py = y + Math.sin(p.a) * d * 0.7 + k * k * 18
          ctx.save(); ctx.globalAlpha = 1 - k; ctx.translate(px, py); ctx.rotate(p.a + k * 6)
          ctx.fillStyle = p.c === c[0] ? c[1] : c[2]; ctx.beginPath(); ctx.ellipse(0, 0, 4 * z, 1.8 * z, 0, 0, Math.PI * 2); ctx.fill(); ctx.restore()
        }
        break
      case 'wind':
        ctx.lineCap = 'round'
        for (let i = 0; i < 3; i++) {
          const e = seg(k, i * 0.12, 0.6 + i * 0.12), r = 16 * z
          if (e <= 0 || e >= 1) continue
          ctx.globalAlpha = 1 - e; ctx.strokeStyle = c[i % 2 ? 1 : 0]; ctx.lineWidth = 3 * z
          ctx.beginPath(); ctx.moveTo(x - r + i * 4, y - r * (1 - 2 * e)); ctx.lineTo(x + r - i * 4, y + r * (1 - 2 * e) * 0.5); ctx.stroke()
        }
        break
      case 'dark': case 'poison': case 'blood': {
        const r = k < 0.35 ? 26 * z * (1 - k / 0.35) : 30 * z * easeOut(seg(k, 0.35, 1))   // 先內縮再炸開
        ring(ctx, x, y, r, c[1], 3, 1 - k * 0.8, 0.8)
        for (const p of sparks.slice(0, 8)) {   // 煙霧
          const e = seg(k, 0.35, 1), d = e * p.d
          ctx.globalAlpha = (1 - e) * 0.55; ctx.fillStyle = c[2]
          ctx.beginPath(); ctx.arc(x + Math.cos(p.a) * d, y + Math.sin(p.a) * d * 0.6 - e * 10, (4 + e * 8) * z, 0, Math.PI * 2); ctx.fill()
        }
        glow(ctx, x, y, 18 * z, st.kind === 'blood' ? 'rgba(255,60,60,.8)' : st.kind === 'poison' ? 'rgba(160,230,80,.7)' : 'rgba(170,100,240,.8)', 1 - k)
        break
      }
      default:
        glow(ctx, x, y, 28 * z * (0.5 + k), 'rgba(180,235,255,.9)', 1 - k)
        ring(ctx, x, y + 4, 24 * z * easeOut(k), c[1], 3, 1 - k)
        burst(ctx, x, y, k, sparks, c, z)
    }
  }

  /* ---------- 自身施展：回復、靈力、增益 ---------- */
  function selfCast(layer, skill, at, opt = {}) {
    const effects = skill.effects || []
    const scale = size(layer, styleOf(skill), skill, opt)
    const list = effects.length ? effects.filter(e => e.t !== 'dmg') : [{ t: 'buff' }]
    list.forEach((e, i) => {
      const name = ({ heal: 'heal-self', mp: 'mp', def: 'shield', atk: 'buff-atk' })[e.stat || e.t] || 'buff'
      if (!loaded(name)) {
        const fallback = { ...skill, effects: [e] }
        legacyCast(layer, fallback, at, opt, i * 150)
        return
      }
      add(layer, isLite() ? 500 : 720, (ctx, k) => {
        const p = P(at)
        if (p) sprite(ctx, name, Math.floor(k * 8), p.x, p.foot ?? p.y + (p.h ? p.h / 2 : 14 * scale), scale, false, 118)
      }, i * 150)
    })
  }
  function legacyCast(layer, skill, at, opt, delay) {
    const enqueue = (ms, draw) => add(layer, isLite() ? ms * .7 : ms, draw, delay)
    const z = opt.scale || (layer === 'screen' ? 1.6 : 1), st = styleOf(skill)
    const ef = (skill.effects || [])
    const has = (t) => ef.some((e) => e.t === t)
    const buff = ef.find((e) => e.t !== 'dmg' && e.t !== 'heal' && e.t !== 'mp')
    const count = isLite() ? 5 : 14
    const pts = parts(count, (i) => ({ a: i / count *Math.PI * 2 + rnd(-0.2, 0.2), r: rnd(14, 24), s: rnd(0.6, 1.2), d: rnd(0, 0.3) }))
    if (has('heal')) enqueue(1100, (ctx, k) => {   // 回復：綠光上升的「十」字
      const p = P(at); if (!p) return
      ring(ctx, p.x, p.y + 14 * z, 22 * z * easeOut(k), '#8fe36a', 3, 1 - k)
      glow(ctx, p.x, p.y, 26 * z, 'rgba(140,240,140,.55)', 1 - k)
      ctx.fillStyle = '#c8ffb0'
      for (const q of pts.slice(0, 8)) {
        const e = seg(k, q.d, q.d + 0.7); if (e <= 0 || e >= 1) continue
        const x = p.x + Math.cos(q.a) * q.r * z * 0.8, y = p.y + 12 * z - e * 36 * z, s = 2 * z * q.s
        ctx.globalAlpha = 1 - e; ctx.fillRect(x - s * 1.5, y - s / 2, s * 3, s); ctx.fillRect(x - s / 2, y - s * 1.5, s, s * 3)
      }
    })
    if (has('mp')) enqueue(1000, (ctx, k) => {   // 回靈：藍色靈氣向內收攏
      const p = P(at); if (!p) return
      for (const q of pts) {
        const e = easeIn(seg(k, q.d, q.d + 0.7)); if (e >= 1) continue
        const a = q.a + e * 2.5, r = q.r * 1.6 * z * (1 - e)
        ctx.globalAlpha = 0.9 * (1 - e * 0.3); ctx.fillStyle = e > 0.5 ? '#e6fbff' : '#6fd3f5'
        ctx.fillRect(p.x + Math.cos(a) * r - 1.5, p.y + Math.sin(a) * r * 0.8 - 1.5, 3 * q.s * z, 3 * q.s * z)
      }
      glow(ctx, p.x, p.y, 22 * z * k, 'rgba(110,210,245,.6)', 1 - k)
    })
    if (buff) {
      const stat = buff.stat || buff.t
      if (stat === 'def') enqueue(1300, (ctx, k) => {   // 減傷：金色護體罩
        const p = P(at); if (!p) return
        const r = 22 * z * (k < 0.2 ? easeOut(k / 0.2) : 1), a = k < 0.7 ? 0.9 : 0.9 * (1 - seg(k, 0.7, 1))
        ctx.globalAlpha = a * 0.25; ctx.fillStyle = '#ffe08a'
        hex(ctx, p.x, p.y, r); ctx.fill()
        ctx.globalAlpha = a; ctx.strokeStyle = '#ffd24a'; ctx.lineWidth = 2.5; hex(ctx, p.x, p.y, r); ctx.stroke()
        ctx.strokeStyle = '#fff6c8'; ctx.lineWidth = 1; hex(ctx, p.x, p.y, r * 0.75 + Math.sin(k * 20) * 1.5); ctx.stroke()
      })
      else enqueue(1200, (ctx, k) => {   // 攻擊／修煉／靈寵等增益：腳下陣圖 + 上升氣柱
        const p = P(at); if (!p) return
        const col = stat === 'atk' ? ['#ffe0a0', '#ff8a3c', '#c0301c'] : stat === 'cultivate' ? ['#ffffff', '#b8f0d8', '#4fb8a0'] : st.c
        const fy = p.y + 14 * z
        ctx.save(); ctx.translate(p.x, fy); ctx.scale(1, 0.45); ctx.rotate(k * 3)
        ctx.globalAlpha = 1 - k; ctx.strokeStyle = col[1]; ctx.lineWidth = 2
        ctx.beginPath(); ctx.arc(0, 0, 20 * z, 0, Math.PI * 2); ctx.stroke()
        ctx.beginPath(); for (let i = 0; i < 9; i++) { const a = i * Math.PI * 0.8; ctx.lineTo(Math.cos(a) * 18 * z, Math.sin(a) * 18 * z) } ctx.stroke()
        ctx.restore()
        for (const q of pts.slice(0, 10)) {
          const e = seg(k, q.d, q.d + 0.6); if (e <= 0 || e >= 1) continue
          const x = p.x + Math.cos(q.a) * 14 * z
          ctx.globalAlpha = (1 - e) * 0.9; ctx.fillStyle = e < 0.4 ? col[0] : col[1]
          ctx.fillRect(x - 1, fy - e * 40 * z, 2 * z, 7 * z)
        }
        glow(ctx, p.x, p.y, 24 * z, col[1] === '#ff8a3c' ? 'rgba(255,140,60,.45)' : 'rgba(180,240,210,.45)', 1 - k)
      })
    }
    if (!has('heal') && !has('mp') && !buff && !has('dmg')) enqueue(900, (ctx, k) => { const p = P(at); if (p) glow(ctx, p.x, p.y, 26 * z, 'rgba(180,235,255,.7)', 1 - k) })
  }
  function hex(ctx, x, y, r) { ctx.beginPath(); for (let i = 0; i < 6; i++) { const a = Math.PI / 6 + i * Math.PI / 3; ctx.lineTo(x + Math.cos(a) * r, y + Math.sin(a) * r * 1.1) } ctx.closePath() }

  /* ---------- 功法名稱浮字、受擊 ---------- */
  function callout(layer, at, text, color = '#ffe28a') {
    add(layer, 1100, (ctx, k) => {
      const p = P(at); if (!p) return
      const s = layer === 'screen' ? 22 : 15, y = p.y - 26 - easeOut(k) * 16
      ctx.globalAlpha = k < 0.15 ? k / 0.15 : 1 - seg(k, 0.65, 1)
      ctx.font = `900 ${s}px "Noto Serif TC", serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic'
      ctx.lineWidth = 4; ctx.strokeStyle = 'rgba(30,15,5,.85)'; ctx.strokeText(`「${text}」`, p.x, y)
      ctx.fillStyle = color; ctx.fillText(`「${text}」`, p.x, y)
    })
  }
  function hurt(layer, at) {
    const z = layer === 'screen' ? 1.6 : 1
    if (loaded('hurt')) return add(layer, 480, (ctx, k) => {
      const p = P(at)
      if (p) sprite(ctx, 'hurt', Math.floor(k * 8), p.x, p.chest ?? p.y, layer === 'screen' ? 1.5 : 1)
    })
    add(layer, 380, (ctx, k) => {
      const p = P(at); if (!p) return
      glow(ctx, p.x, p.y, 22 * z, 'rgba(255,60,40,.7)', 1 - k)
      slashX(ctx, p.x, p.y, 8 * z * (0.6 + k * 0.4), ['#ffffff', '#ff8a7a', '#c0301c'], 1 - k)
    })
  }

  /* ---------- 劍修角色（取代原本的方塊人；圖沒載到時回傳 false 改用舊畫法） ---------- */
  const ROW = { d: 0, l: 1, r: 2, u: 3 }
  const actors = {}
  const actions = new Map()
  function onCamera(x,y) {
    const c = town.cam
    return !c || (x >= c.x-24 && x <= c.x+town.vw/c.zoom+24 &&
      y >= c.y-10 && y <= c.y+town.vh/c.zoom+72)
  }
  function swing(data) {
    if (!net.gearLook || state.nav !== 'town') return
    const list = Array.isArray(data) ? data : Array.isArray(data?.list) ? data.list : [data]
    const outerMap = Array.isArray(data) ? undefined : data?.map
    for (const event of list) {
      const map = event?.map ?? outerMap
      if (map == null || map !== town.curMap || typeof event?.name !== 'string' || event.name === net.name ||
          !Number.isFinite(event.x) || !Number.isFinite(event.y)) continue
      const {name,x,y} = event, who = town.players[name]
      if (!who || who.dead || who.ghost || who.hp <= 0 || actions.has(name)) continue
      const source = () => {
        const height = Looks.height(who.lk,net.hero25 && who.l25)
        if (town.view3d.active) {
          const foot = hdPoint(who.x,who.y), chest = hdPoint(who.x,who.y,(height === 72 ? 3 : 2.75)*.56)
          if (chest.visible === false || chest.x < 0 || chest.x > town.vw || chest.y < 0 || chest.y > town.vh) return null
          return {x:chest.x,y:chest.y,foot:foot.y,chest:chest.y}
        }
        if (!onCamera(who.x*32,who.y*32)) return null
        const foot = who.y*32+9, chest = foot-height*.56
        return {x:who.x*32,y:chest,chest,foot}
      }
      if (!source()) continue
      act(name,'attack',event)
      strike('world',null,source,{x:x*32,y:y*32-6},{owner:name})
    }
  }
  function act(name, type, target) {
    const previous = actions.get(name)
    actions.delete(name)
    const self = name === net.name, who = self ? town.me : town.players[name]
    const in3d = !!town.view3d.active
    if (!who || (in3d ? !net.gearLook : !self && !onCamera(who.x*32,who.y*32))) return
    const cast = type === 'cast'
    const dx = target?.x-who.x, dy = target?.y-who.y
    const aimed = Number.isFinite(dx+dy) && (dx !== 0 || dy !== 0 || !cast)
    const dir = !aimed ? null : Math.abs(dx)>Math.abs(dy) ? (dx>0?'r':'l') : (dy>0?'d':'u')
    const gv = self ? Looks.gear(state.equipped) : who.gv
    const lk = self ? state.look : who.lk
    const waiting = net.hero25Only === true && Looks.wants25(lk,net.hero25 && (self ? state.look25 : who.l25)) && !Looks.hd25(lk,true)
    const armed = !cast && !waiting && !!gv && !!Looks.gearParts(lk,net.hero25 && (self ? state.look25 : who.l25),gv).weapon
    actions.set(name, {name,cast,dir,in3d,armed,charged:cast && !!previous?.chant && previous.release == null,time:now(),speed:cast ? 1 : isLite() ? .7 : 1,map:town.map,
      sheet:Looks.attackReady(lk)})
  }
  function cancelled(a) {
    const other = a.name !== net.name
    const who = other && town.players[a.name]
    if (a.map !== town.map || a.in3d !== !!town.view3d.active || (a.in3d && !net.gearLook) ||
        (net.gearLook && (other ? who?.ghost : state.ghost || state.dead)) ||
        (other ? !who || who.dead || who.hp <= 0 : state.hp <= 0)) a.cancel = true
    return a.cancel
  }
  function pruneAction(a,name) {
    const expired = a.chant ? a.release != null && now()-a.release >= 145 :
      now()-a.time >= a.speed*(a.cast ? 460 : 420)
    if (cancelled(a) || (a.in3d ? expired : !a.seen)) actions.delete(name)
    a.seen = false
  }
  const smooth = u => u*u*(3-2*u)
  function motion(name,hd,px,py) {
    const t = now(), self = name === net.name
    let action = actions.get(name)
    const chant = self && state.hp > 0 && town.casting
    if (chant && !chant.waiting && !reduce && (!town.view3d.active || net.gearLook) && action?.chant !== chant) {
      const opt = chant.opt
      act(name,'cast',town.mobs[opt.target] || opt)
      action = actions.get(name)
      if (action) action.chant = chant
    }
    if (action?.chant && action.chant !== chant && action.release == null &&
        town.pending?.opt !== action.chant.opt) action.release = t
    const cast = action?.cast, hold = action?.chant
    const ms = action ? Math.max(0,t-action.time)/action.speed : 420
    const charge = hold ? smooth(seg(ms,0,100))*(1-smooth(seg(t-(action.release ?? t),0,145))) : 0
    const active = action && (hold ? action.release == null || charge > 0 : ms < (cast ? 460 : 420)) &&
      !cancelled(action) && (action.in3d || onCamera(px,py))
    if (action && !active) actions.delete(name)
    if (active) action.seen = true
    if (active && hd && (cast || net.gearLook)) {
      const attack = hd.attack
      if (net.gearLook) action.sheet = !!attack
    }
    return {t,action,cast,hold,ms,charge,active}
  }
  function assignMotion(actor) {
    actor.swing = actor.cast = null
    if (!net.gearLook || !town.view3d.active) return
    const {action,active,ms,hold,charge,cast} = motion(actor.id,actor.hd25)
    if (!active) return
    const dir = action.dir || actor.f || 'd'
    if (cast) actor.cast = {dir,progress:hold ? charge : ms/460,hold:!!hold}
    else {
      action.armed = !!Looks.gearParts(actor.lk,!!actor.hd25,actor.gv).weapon
      actor.swing = {dir,progress:(reduce && action.armed ? 220 : ms)/420,armed:action.armed}
    }
  }
  function drawActor(ctx, px, py, f, name, lk, actor, l25) {
    const hd = actor ? actor.hd25 : Looks.hd25(lk, l25)
    if (hd && name === net.name && net.hero25 && state.look25) {
      void hd.attack
    }
    const gv = actor ? actor.gv : name === net.name ? Looks.gear(state.equipped) :
      net.gearLook ? town.players[name]?.gv || '' : ''
    const only = net.hero25Only === true
    const waiting = only && !hd && Looks.wants25(lk,l25)
    preloadBase()
    const sh = waiting || hd ? null : Looks.sheet(lk,gv) || (!only && ready(sheet) ? sheet : null)
    if (!sh && !hd && !waiting) return false
    ctx.save(); ctx.imageSmoothingEnabled = false
    const {t,action,cast,hold,ms,charge,active} = actor ? {t:now()} : motion(name,hd,px,py)
    if (active && !cast && net.gearLook)
      action.armed = !waiting && !!Looks.gearParts(lk,!!hd,gv).weapon
    const support = cast && !action.dir
    const attack = active && hd && action.sheet && hd.attack
    const dir = active && action.dir && (!reduce || attack || action.armed) ? action.dir : ROW[f] != null ? f : 'd'
    const ax = actor ? actor.x * 32 : px
    const ay = actor ? actor.y * 32 : py
    let s = actors[name]
    if (!s) s = actors[name] = { x: ax, y: ay, mv: 0 }
    if (Math.hypot(ax - s.x, ay - s.y) > 0.25) s.mv = t
    s.x = ax
    s.y = ay
    const moving = t - s.mv < 140
    const col = moving ? Math.floor(t / 125) % 4 : 4 + (Math.floor(t / 500) % 2)
    const { w, h } = hd || waiting ? { w: 48, h: 72 } : Looks.cell(sh)
    const scale = w / Looks.cell(null).w
    if (actor) {
      const zoom = actor.height * 24 / h
      ctx.scale(zoom, zoom)
    }
    if (!actor) {
      ctx.fillStyle = 'rgba(0,0,0,.3)'
      ctx.beginPath()
      ctx.ellipse(px, py + 8, 10 * scale, 4 * scale, 0, 0, Math.PI * 2)
      ctx.fill()
    }
    if (waiting) {
      Looks.silhouette(ctx,px,py+9,w,h)
      ctx.restore()
      return true
    }
    const split = active && cast && moving && !attack && !reduce
    const frame = hd && (moving ? Math.floor(t / hd.walkMs) % hd.walk : hd.walk + Math.floor(t / hd.idleMs) % hd.idle)
    const overlay = !actor && gv && (hd || lk?.length !== 7 || w === 48) && {
      lk,l25:!!hd,gv,dir,col:hd ? frame : col,x:hd ? px : Math.round(px),y:hd ? py+9 : Math.round(py+9),w,h,
      name,time:t,layer:'back',progress:active && action.armed && !cast ? (reduce ? 220 : ms)/420 : null
    }
    if (overlay && overlay.progress != null) { action.col = overlay.col; action.drawDir = dir }
    if (split) {
      ctx.save()
      if (overlay) Looks.drawGear(ctx,overlay)
      const cut = hd ? py+9+hd.foot*h/hd.ch-hd.legs : Math.round(py+9-h*.23)
      if (hd) {
        const walk = Math.floor(t/hd.walkMs)%hd.walk
        ctx.drawImage(hd.image,walk*hd.cw,(ROW[dir]+1)*hd.ch-hd.legs*3,hd.cw,hd.legs*3,
          px-w/2,cut,w,hd.legs)
      } else {
        const legs = Math.round(py+9)-cut
        ctx.drawImage(sh,col*w,(ROW[dir]+1)*h-legs,w,legs,Math.round(px-w/2),cut,w,legs)
      }
      ctx.beginPath()
      ctx.rect(px-w,py-h*1.2,2*w,cut-py+h*1.2)
      ctx.clip()
    }
    if (active && cast && !reduce) {
      const pulse = hold ? Math.sin(ms/170)*charge : 0
      const wind = hold ? charge : action.charged ? 1 : smooth(seg(ms,0,120))
      const push = hold ? 0 : smooth(seg(ms,120,205))
      const back = hold ? 0 : smooth(seg(ms,345,460))
      const drive = -.42*wind+1.42*push-back
      const side = dir === 'l' ? -1 : dir === 'r' ? 1 : 0
      const depth = dir === 'u' ? -1 : dir === 'd' ? 1 : 0
      const step = support || attack ? 0 : drive*(moving ? 3.5 : 7)
      const stretch = attack && !support ? pulse*.012 : -.085*wind+.15*push-.065*back+.015*pulse
      ctx.translate(px+side*step,py+9+depth*step)
      ctx.transform(1-.4*stretch,0,support || attack ? 0 : -.15*side*drive,
        1+stretch+(support || attack ? 0 : .055*depth*drive),0,0)
      ctx.translate(-px,-py-9)
    } else if (active && !hd && !reduce) {
      const side = dir === 'l' ? -1 : dir === 'r' ? 1 : 0
      const depth = dir === 'u' ? -1 : dir === 'd' ? 1 : 0
      const wind = smooth(seg(ms,0,95)), thrust = smooth(seg(ms,95,205))
      const push = -.43*wind + 1.43*thrust - smooth(seg(ms,245,420))
      // 起步後平滑收短跨距，這一擊內停步也不再往前滑。
      if (moving && action.moveAt == null) action.moveAt = ms
      const stride = action.moveAt == null ? 1 : 1 - .5*smooth(seg(ms-action.moveAt,0,90))
      const step = 7*push*stride
      const stretch = -.04*wind + .1*thrust - .125*smooth(seg(ms,220,270)) + .065*smooth(seg(ms,270,395))
      const zoom = 1 + .06*depth*push
      ctx.translate(px+side*step,py+9+depth*step)
      ctx.transform(zoom*(1-.5*stretch),0,-side*.158*push,zoom*(1+stretch),0,0)
      ctx.translate(-px,-py-9)
    } else if (active && !attack && !reduce) {
      const push = -0.45*smooth(seg(ms,0,95)) + 1.45*smooth(seg(ms,95,205)) - smooth(seg(ms,245,420))
      const side = dir === 'l' ? -1 : dir === 'r' ? 1 : 0
      const depth = dir === 'u' ? -1 : dir === 'd' ? 1 : 0
      const step = 1.6*push*smooth(seg(t-s.mv,140,240))
      ctx.translate(px+side*step,py+9+depth*step)
      ctx.transform(1+.025*push,.012*side*push,-side*push*4/h,1-(.025+.04*depth)*push,0,0)
      ctx.translate(-px,-py-9)
    }
    if (!split && overlay) Looks.drawGear(ctx,overlay)
    const alpha = ctx.globalAlpha
    if (!hd) {
      ctx.drawImage(sh, col * w, ROW[dir] * h, w, h, Math.round(px - w / 2), Math.round(py + 9 - h), w, h)
    } else if (!actor) {
      ctx.imageSmoothingEnabled = true
      ctx.imageSmoothingQuality = 'high'
      const x = px-w/2, y = py+9-h+hd.foot*h/hd.ch
      let blend = 1
      if (hold) blend = charge
      else if (reduce) blend = cast ? Math.min(seg(ms,80,205),1-seg(ms,345,460)) :
        Math.min(seg(ms,70,155),1-seg(ms,245,420))
      else if (support) blend = (action.charged ? 1 : smooth(seg(ms,0,120)))*(1-smooth(seg(ms,120,230)))
      if (!attack || blend < 1) {
        ctx.drawImage(hd.image, frame*hd.cw, ROW[dir]*hd.ch, hd.cw, hd.ch, x,y,w,h)
      }
      if (attack && blend > 0) {
        const i = reduce ? 3 : hold || support ? 1 : cast ?
          (ms<45 && !action.charged ? 0 : ms<120 ? 1 : ms<205 ? 2 : ms<345 ? 3 : ms<410 ? 4 : 5) : Looks.swingFrame(ms)
        ctx.globalAlpha *= blend
        // 移動時保留走路格的衣襬和雙腳，兩張圖共用腳底基準。
        const legs = moving && !reduce ? hd.legs : 0
        if (legs && hd.sex === 'f') {
          // Tuck the walking boots under the curved hem, including the raised rear foot.
          const side = dir === 'l' || dir === 'r'
          const overlap = side ? 8 : 4
          const rows = legs*3+overlap
          ctx.drawImage(hd.image,frame*hd.cw,(ROW[dir]+1)*hd.ch-rows,
            hd.cw,rows,x,y+h-rows/3,w,rows/3)
          const drop = i === 5 ? 1 : i < 2 ? [2,6,6,8][ROW[dir]] : [1,4,4,5][ROW[dir]]
          const hem = y+h-legs+drop/3
          ctx.save()
          ctx.beginPath()
          ctx.moveTo(x,y)
          ctx.lineTo(x+w,y)
          ctx.lineTo(x+w,hem-10.4)
          ctx.quadraticCurveTo(x+w/2,hem+10.4,x,hem-10.4)
          ctx.clip()
          if (dir === 'u' && i >= 2 && i <= 4) {
            ctx.beginPath()
            ctx.moveTo(x,y)
            ctx.lineTo(x+w,y)
            ctx.lineTo(x+w,hem-15)
            ctx.lineTo(x+31,hem-1)
            ctx.lineTo(x,hem+5)
            ctx.clip()
          }
          ctx.drawImage(attack,i*144,ROW[dir]*216,144,216,x,y,w,h)
          ctx.restore()
        } else {
          ctx.drawImage(attack,i*144,ROW[dir]*216,144,216-legs*3,x,y,w,h-legs)
          if (legs) ctx.drawImage(hd.image,frame*hd.cw,(ROW[dir]+1)*hd.ch-legs*3,
            hd.cw,legs*3,x,y+h-legs,w,legs)
        }
      }
      ctx.imageSmoothingEnabled = false
    }
    if (split) ctx.restore()
    if (overlay) {
      ctx.globalAlpha = alpha
      overlay.layer = 'front'
      Looks.drawGear(ctx,overlay)
    }
    ctx.restore()
    return true
  }

  // 把舊動畫交給同一個播放佇列，載圖中的招式也受數量與地圖限制。
  function fieldFallback(skill, from, to, remote) {
    const index = layers.world.length
    const opt = remote ? {scale:.65,remote:true} : {}
    const hit = roAttackSkill(skill) ? strike('world',skill,from,to,opt) : 0
    if (!hit) selfCast('world',skill,from,opt)
    const parts = layers.world.splice(index)
    const dur = Math.max(1,...parts.map(p => p.t0 + p.dur - now()))
    return {hit,dur,draw(ctx,t,layer) {
      if (layer !== 'front') return
      ctx.translate(-from.x,-from.foot)
      run(ctx,parts,remote)
    }}
  }
  return { swing, act, assignMotion, attackSheet:Looks.attackSheet, petJet, petHit, reduce, fieldFallback, preloadBase, preload, assetsReady, number, strike, selfCast, callout, hurt, drawActor, drawWorld, shakeOffset, shake, styleOf, OVERRIDE, KINDS }
})()

function onSwing(data) { SkillFX.swing(data) }

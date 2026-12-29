// 圖片快取跨地圖共用，跟隨與撲擊只保留目前顯示的靈寵。
const petSprites = (() => {
  const monsters = {
    rabbit:'rabbit', fox:'redfox', sparrow:'thunderhawk', frog:'toad',
    lynx:'snowleopard', snowwolf:'snowwolf', roc:'windeagle', python:'forestpython',
    marten:'crystalfox', azure:'clouddragon', whitetiger:'tiger',
    vermilion:'phoenix', tortoise:'stonebeetle', qilin:'jadeqilin',
    hedgehog:'hedgehog', owl:'owl', boar:'boar', deer:'antlerdeer',
    bee:'goldbee', ape:'mandrill', skyfox:'skyfox', bear:'armorbear',
    crane:'cranedemon', rhino:'thunderrhino', lion:'lion', scorpion:'firescorpion',
    kunpeng:'frosthawk', baize:'snowleopard', yinglong:'stormjiao', starbeast:'starbeast'
  }
  const flying = new Set(['sparrow','roc','vermilion','azure','owl','bee','crane','kunpeng','yinglong'])
  const divine = new Set(['azure','whitetiger','vermilion','tortoise','qilin','kunpeng','baize','yinglong','starbeast'])
  const cache = new Map(), followers = new Map()
  let map, halo, frame = 0

  function canvas(w, h) {
    const c = document.createElement('canvas')
    c.width = w
    c.height = h
    return c
  }

  // 只在載入時裁掉透明邊，讓不同怪物的腳底與高度一致。
  function crop(img, w, h) {
    const c = canvas(w,h), g = c.getContext('2d')
    g.drawImage(img,0,0,w,h,0,0,w,h)
    const data = g.getImageData(0,0,w,h).data
    let l = w, r = -1, t = h, b = -1
    for (let y=0; y<h; y++) for (let x=0; x<w; x++) {
      if (data[(y*w+x)*4+3] < 24) continue
      l = Math.min(l,x)
      r = Math.max(r,x)
      t = Math.min(t,y)
      b = y
    }
    if (r < l) return null
    const out = canvas(r-l+1,b-t+1)
    out.getContext('2d').drawImage(c,-l,-t)
    return out
  }

  function validId(id) {
    return typeof id === 'string' && /^[a-z]{1,10}$/.test(id) && !Object.hasOwn(Object.prototype,id)
  }

  function sprite(id) {
    if (cache.has(id)) return cache.get(id)
    const tpl = typeof PET_TEMPLATES !== 'undefined' && PET_TEMPLATES?.find(t => t.id === id)
    const c = canvas(64,64), g = c.getContext('2d')
    g.font = '48px sans-serif'
    g.textAlign = 'center'
    g.textBaseline = 'middle'
    g.fillText(tpl?.icon || '🐾',32,32)
    const s = { image:c, label:tpl?.name || '靈寵', pending:[] }
    cache.set(id,s)
    function load(mon) {
      const img = new Image()
      function finish(result) {
        if (!result && !mon && Object.hasOwn(monsters,id)) return load(true)
        if (result) {
          s.image = result
          s.original = !mon
        }
        for (const paint of s.pending) paint()
        s.pending = null
      }
      img.onload = () => {
        let result
        try {
          result = mon ? crop(img,192,144) : crop(img,256,256)
        } catch {
          return finish(null)
        }
        finish(result)
      }
      img.onerror = () => finish(null)
      img.src = '/hd2d/art/' + (mon ? 'mon-' + monsters[id] : 'pet-' + id) + '.png'
    }
    if (validId(id)) load(false)
    else s.pending = null
    return s
  }

  function icon(id, size = 32) {
    const s = sprite(id), c = canvas(size*2,size*2), g = c.getContext('2d')
    c.style.cssText = 'vertical-align:middle;pointer-events:none;width:'+size+'px;height:'+size+'px'
    c.setAttribute('role','img')
    c.setAttribute('aria-label',s.label)
    function paint() {
      const a = s.image, k = size / Math.max(a.width,a.height)
      g.clearRect(0,0,c.width,c.height)
      g.drawImage(a,size-a.width*k,size-a.height*k,2*a.width*k,2*a.height*k)
    }
    paint()
    s.pending?.push(paint)
    return c
  }

  const attacks = {
    whitetiger:'claw', lynx:'claw', ape:'claw', bear:'claw', lion:'claw', marten:'claw',
    fox:'bite', snowwolf:'bite', python:'bite', scorpion:'bite', starbeast:'bite',
    rabbit:'ram', hedgehog:'ram', boar:'ram', deer:'ram', rhino:'ram', tortoise:'ram',
    frog:'breath', skyfox:'breath', azure:'breath', qilin:'breath', kunpeng:'breath', baize:'breath', yinglong:'breath',
    sparrow:'dive', owl:'dive', bee:'dive', roc:'dive', crane:'dive', vermilion:'dive'
  }
  const poses = new Map()
  const poseRetry = new Map()
  const poseScale = {azure:1.16,kunpeng:1.12,skyfox:1.13,rabbit:1.15,owl:1.1}
  // Mouth offsets from the cropped bottom center, measured left and up.
  const mouths = {frog:[.37,.67],kunpeng:[.41,.51],skyfox:[.38,.45],azure:[.34,.56],
    qilin:[.39,.55],baize:[.32,.56],yinglong:[.36,.48]}
  function loadPose(id) {
    if (poses.has(id) || performance.now() < poseRetry.get(id)) return
    poseRetry.delete(id)
    poses.set(id,null)
    const img = new Image()
    img.onerror = () => {
      poses.delete(id)
      poseRetry.set(id,performance.now()+30000)
    }
    img.onload = () => {
      const pose = img.naturalWidth === 256 && img.naturalHeight === 256 && crop(img,256,256)
      if (pose) poses.set(id,pose)
      else img.onerror()
    }
    img.src = '/hd2d/art/pet-'+id+'-attack.png'
  }
  function lunge(name, target, delay = 0) {
    const p = followers.get(name ?? net.name), now = performance.now()
    if (hd.active || !p?.visible || map !== town.curMap || now < p.start + 350 ||
        !Number.isFinite(target?.x) || !Number.isFinite(target.y)) return null
    const id = name == null || name === net.name ? state.pets?.find(v => v.uid === state.activePet)?.tpl : town.players[name]?.pt
    if (id !== p.id) return null
    const contact = SkillFX.reduce ? delay : Math.max(175,delay)
    if (attacks[id]) {
      SkillFX.petHit(attacks[id],target.at || {x:target.x*TS,y:target.y*TS-6},contact,target.x<p.x,id)
    }
    if (SkillFX.reduce) return delay
    p.impact = target.at
    p.start = now + contact - 175
    p.tx = target.x
    p.ty = target.y
    return contact
  }

  // 站姿四向最遠到中心外 53/144 格圖寬，保守留 3/8。立體每格 4/3 世界單位。
  const base = {}, top = {}, probe = {}, at = {}
  function follow(name, owner, id, now) {
    let p = followers.get(name)
    const side = owner.f === 'r' ? -1 : owner.f === 'l' ? 1 : p?.side || 1
    const y = owner.y + (owner.f === 'd' ? -.22 : .22)
    const source = sprite(id), img = source.image, rare = divine.has(id)
    const height = rare ? .95 : .68, width = height*Math.min(1.45,img.width/img.height)
    let tile = TS, unit = 44, half = 18, offset = 0, center = owner.x*TS, head, feet
    if (hd.active) {
      // 同一深度的水平投影等距。把人物頭腳的透視偏移也算進半寬。
      hd.view.project(owner.x,owner.y,0,base)
      hd.view.project(owner.x,owner.y,3,top)
      hd.view.project(owner.x+1,owner.y,3,probe)
      center = base.x
      head = top.y
      feet = base.y
      half = .5625*(probe.x-top.x)+Math.abs(top.x-center)
      hd.view.project(owner.x,y,0,base)
      hd.view.project(owner.x+1,y,0,probe)
      hd.view.project(owner.x,y,2.75,top)
      tile = probe.x-base.x
      unit = base.y-top.y
      offset = side*(base.x-center)
    }
    const distance = tile > 0 ? Math.max(.91,(half+width*unit/2-offset)/tile+.07) : .91
    const x = owner.x + side*distance
    if (p?.id !== id || p.owner !== owner || Math.hypot(owner.x-p.x,owner.y-p.y)>5 ||
        Math.hypot(owner.x-p.ox,owner.y-p.oy)>5) {
      p = { id, owner, x, y, face:-side, time:now, start:-Infinity }
      followers.set(name,p)
    }
    const k = 1-Math.exp((p.time-now)/105)
    p.time = now
    p.img = img
    p.height = height
    p.width = width
    p.rare = rare
    p.center = center
    p.head = head
    p.feet = feet
    p.half = half
    p.frame = frame
    p.side = side
    p.ox = owner.x
    p.oy = owner.y
    p.moving = Math.hypot(x-p.x,y-p.y) > .055
    if (Math.abs(x-p.x) > .04) p.face = Math.sign(x-p.x)
    p.x += (x-p.x)*k
    p.y += (y-p.y)*k
    p.ax = p.x
    p.ay = p.y
    p.jump = p.stretch = 0
    const u = SkillFX.reduce ? 1 : (now-p.start)/350
    p.jet = 0
    p.pose = source.original && u >= .28 && u < .71 && poses.get(p.id)
    if (u >= 0 && u < 1) {
      const dx = p.tx-p.x, dy = p.ty-p.y
      const reach = Math.max(0,1-.45/Math.max(.01,Math.hypot(dx,dy)))
      const a = Math.sin(Math.PI*u)
      const kind = attacks[id], t = 1-Math.abs(2*u-1)
      let travel = reach*a
      p.jump = a*.25
      p.stretch = .16*Math.sin(4*Math.PI*u)
      if (kind === 'bite') {
        const snap = Math.max(0,1-Math.abs(u-.5)*10)
        travel = reach*(.84*Math.min(1,t*1.35)+.16*snap)
        p.jump = .06*a
        p.stretch = .22*snap
      } else if (kind === 'ram') {
        const bump = Math.max(0,1-Math.abs(u-.56)*12)
        travel = reach*(u<.5 ? t*t : Math.min(1,t*1.4)) + bump*Math.min(.15,.22/Math.max(.01,Math.hypot(dx,dy)))
        p.jump = -.12*a
        p.stretch = .18*a-.32*bump
      } else if (kind === 'dive') {
        travel = reach*(u<.5 ? t*t*t : a)
        p.jump = u<.5 ? 1.35*Math.sin(Math.PI*t) : .3*Math.sin(Math.PI*t)
        p.stretch = .14*a
      } else if (kind === 'breath') {
        const v = Math.min(1,t/.65)
        travel = .5*v*(2-v)
        p.jump = .12*v
        p.jet = Math.max(0,1-Math.abs(u-.53)*6)
      }
      p.ax += dx*travel
      p.ay += dy*travel
      if (dx) p.face = Math.sign(dx)
    }
    return p
  }

  function glow() {
    if (halo) return halo
    halo = canvas(96,96)
    const g = halo.getContext('2d'), grad = g.createRadialGradient(48,48,0,48,48,48)
    grad.addColorStop(0,'#ffe89a50')
    grad.addColorStop(1,'#ffe89a00')
    g.fillStyle = grad
    g.fillRect(0,0,96,96)
    return halo
  }

  function draw(ctx,p,quality) {
    if (hd.active) hd.view.project(p.ax,p.ay,0,at)
    else {
      at.x = p.ax*TS
      at.y = p.ay*TS
    }
    p.visible = false
    if (hd.active && (!at.visible || hd.view.occluded?.(p.ax,p.ay,1.2))) return
    if (hd.active) hd.view.project(p.ax,p.ay,2.75,top)
    const unit = hd.active ? at.y-top.y : 44
    if (!(unit > 0)) return
    const cam = town.cam
    if (!hd.active && cam && (at.x < cam.x-40 || at.x > cam.x+town.vw/cam.zoom+40 ||
        at.y < cam.y-10 || at.y > cam.y+town.vh/cam.zoom+72)) return
    p.visible = true
    if (!hd.active && attacks[p.id] && !SkillFX.reduce) loadPose(p.id)
    const img = p.img, fly = flying.has(p.id), rare = p.rare
    const h = unit*p.height, w = unit*p.width
    const breath = Math.sin(p.time/300), step = p.moving ? Math.sin(p.time/68) : 0
    const lift = p.jump + (fly ? .23+.055*breath : .12*Math.abs(step))
    ctx.save()
    // 立體人物已畫在底層，換邊穿過主人時淡出。
    if (hd.active) {
      const bottom = at.y-h*lift
      const tall = h*(1-p.stretch+.028*breath)
      const shift = step ? tall*Math.sin(step*.09)/2 : 0
      const span = w*(1+p.stretch)/2*(step ? Math.cos(step*.09) : 1)+Math.abs(shift)
      const overlap = p.half+span-Math.abs(at.x+shift-p.center)
      if (overlap > 0 && bottom > p.head && bottom-tall < p.feet) {
        ctx.globalAlpha *= 1-.92*Math.min(1,overlap/Math.min(span,p.half)*3)
      }
    }
    ctx.translate(at.x,at.y+(hd.active ? 0 : 8))
    ctx.fillStyle = fly ? '#15102324' : '#15102335'
    ctx.beginPath()
    ctx.ellipse(0,0,h*(fly ? .21 : .31),h*.08,0,0,Math.PI*2)
    ctx.fill()
    ctx.translate(0,-h*lift)
    const k = h*1.25*(poseScale[p.id] || 1)/img.height
    const pw = p.pose ? p.pose.width*k : w, ph = p.pose ? p.pose.height*k : h
    if (p.jet && !hd.active) {
      const mouth = p.pose && mouths[p.id]
      const x = p.face*pw*(mouth ? mouth[0] : .32)*(1+p.stretch)
      const y = -ph*(mouth ? mouth[1] : .62)*(1-p.stretch+.028*breath)
      const cos = Math.cos(step*.09), sin = Math.sin(step*.09)
      SkillFX.petJet(ctx,p.id,x*cos-y*sin,x*sin+y*cos,(p.impact?.x ?? p.tx*TS)-at.x,
        (p.impact?.y ?? p.ty*TS-6)-at.y-8+h*lift,p.jet)
    }
    ctx.rotate(step*.09)
    ctx.scale(-p.face*(1+p.stretch),1-p.stretch+.028*breath)
    if (rare && quality !== 'low') ctx.drawImage(glow(),-h,-1.5*h,2*h,2*h)
    ctx.drawImage(p.pose || img,-pw/2,-ph,pw,ph)
    ctx.restore()
  }

  const near = [], soloQueue = []
  function scene(ctx, acts) {
    frame++
    if (map !== town.curMap) {
      followers.clear()
      map = town.curMap
    }
    const now = performance.now(), me = town.me
    const quality = hd.active ? hd.quality : gameSetting('gfx.quality')
    near.length = 0
    const limit = townPhone() || quality !== 'high' ? 4 : 8
    if (map !== 'cave' && gameSetting('gfx.otherPets') !== false) {
      for (const name in town.players) {
        const o = town.players[name]
        if (name === net.name || !validId(o.pt)) continue
        const d = (o.x-me.x)**2 + (o.y-me.y)**2
        if (near.length === limit && near[limit-1].d <= d) continue
        let i = near.length
        while (i && near[i-1].d > d) i--
        near.push(null)
        for (let j=near.length-1;j>i;j--) near[j] = near[j-1]
        near[i] = {name,o,id:o.pt,d}
        if (near.length > limit) near.pop()
      }
    }
    const id = state.activePet != null && state.pets?.find(p => p.uid === state.activePet)?.tpl
    if (validId(id)) near.push({name:net.name,o:me,id})
    soloQueue.length = 0
    const queue = acts || soloQueue
    for (const item of near) {
      const p = follow(item.name,item.o,item.id,now)
      const crossing = Math.abs(p.ax-p.ox)*TS < 18+p.width*22*(1+p.stretch) && Math.abs(p.ay-p.oy) < .6
      queue.push({y:crossing ? Math.min(p.ay,p.oy-.01) : p.ay,f:() => draw(ctx,p,quality)})
    }
    for (const [name,p] of followers) if (p.frame !== frame) followers.delete(name)
    if (!acts) queue.sort((a,b) => a.y-b.y).forEach(a => a.f())
  }
  return {icon,lunge,scene}
})()

function petIcon(tplId,size) { return petSprites.icon(tplId,size) }
function petLunge(name,target,delayMs) { return petSprites.lunge(name,target,delayMs) }
function petScene(ctx,acts) { petSprites.scene(ctx,acts) }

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
        if (result) s.image = result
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

  function lunge(name, target, delay = 0) {
    const p = followers.get(name ?? net.name), now = performance.now()
    if (!p?.visible || map !== town.curMap || now < p.start + 350 ||
        !Number.isFinite(target?.x) || !Number.isFinite(target.y)) return
    p.start = now + Math.max(0,delay)
    p.tx = target.x
    p.ty = target.y
  }

  function follow(name, owner, id, now) {
    let p = followers.get(name)
    const side = owner.f === 'r' ? -1 : owner.f === 'l' ? 1 : p?.side || 1
    const x = owner.x + side*.91, y = owner.y + (owner.f === 'd' ? -.22 : .22)
    if (p?.id !== id || p.owner !== owner || Math.hypot(owner.x-p.x,owner.y-p.y)>5 ||
        Math.hypot(owner.x-p.ox,owner.y-p.oy)>5) {
      p = { id, owner, x, y, face:-side, time:now, start:-Infinity }
      followers.set(name,p)
    }
    const k = 1-Math.exp((p.time-now)/105)
    p.time = now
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
    const u = (now-p.start)/350
    if (u >= 0 && u < 1) {
      const dx = p.tx-p.x, dy = p.ty-p.y
      const reach = Math.max(0,1-.45/Math.max(.01,Math.hypot(dx,dy)))
      const a = Math.sin(Math.PI*u)
      p.ax += dx*reach*a
      p.ay += dy*reach*a
      p.jump = a*.25
      p.stretch = .16*Math.sin(4*Math.PI*u)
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
    const at = hdPoint(p.ax,p.ay)
    p.visible = false
    if (hd.active && (!at.visible || hd.view.occluded?.(p.ax,p.ay,1.2))) return
    const unit = hd.active ? at.y-hdPoint(p.ax,p.ay,2.75).y : 44
    if (!(unit > 0)) return
    p.visible = true
    const img = sprite(p.id).image, fly = flying.has(p.id), rare = divine.has(p.id)
    const h = unit*(rare ? .95 : .68), w = Math.min(h*1.45,h*img.width/img.height)
    const breath = Math.sin(p.time/300), step = p.moving ? Math.sin(p.time/68) : 0
    const lift = p.jump + (fly ? .23+.055*breath : .12*Math.abs(step))
    ctx.save()
    // 立體人物已畫在底層，換邊穿過主人時淡出。
    if (hd.active && Math.abs(p.ax-p.ox) < .8 && Math.abs(p.ay-p.oy) < 1) {
      ctx.globalAlpha *= .15 + .85*Math.abs(p.ax-p.ox)/.8
    }
    ctx.translate(at.x,at.y+(hd.active ? 0 : 8))
    ctx.fillStyle = fly ? '#15102324' : '#15102335'
    ctx.beginPath()
    ctx.ellipse(0,0,h*(fly ? .21 : .31),h*.08,0,0,Math.PI*2)
    ctx.fill()
    ctx.translate(0,-h*lift)
    ctx.rotate(step*.09)
    ctx.scale(-p.face*(1+p.stretch),1-p.stretch+.028*breath)
    if (rare && quality !== 'low') ctx.drawImage(glow(),-h,-1.5*h,2*h,2*h)
    ctx.drawImage(img,-w/2,-h,w,h)
    ctx.restore()
  }

  function scene(ctx, acts) {
    frame++
    if (map !== town.curMap) {
      followers.clear()
      map = town.curMap
    }
    const now = performance.now(), me = town.me
    const quality = hd.active ? hd.quality : gameSetting('gfx.quality')
    const near = [], limit = townPhone() || quality !== 'high' ? 4 : 8
    if (map !== 'cave' && gameSetting('gfx.otherPets') !== false) {
      for (const name in town.players) {
        const o = town.players[name]
        if (name === net.name || !validId(o.pt)) continue
        const d = (o.x-me.x)**2 + (o.y-me.y)**2
        if (near.length === limit && near[limit-1].d <= d) continue
        let i = near.length
        while (i && near[i-1].d > d) i--
        near.splice(i,0,{name,o,id:o.pt,d})
        if (near.length > limit) near.pop()
      }
    }
    const id = state.activePet != null && state.pets?.find(p => p.uid === state.activePet)?.tpl
    if (validId(id)) near.push({name:net.name,o:me,id})
    const queue = acts || []
    for (const item of near) {
      const p = follow(item.name,item.o,item.id,now)
      const crossing = Math.abs(p.ax-p.ox) < .8 && Math.abs(p.ay-p.oy) < .6
      queue.push({y:crossing ? Math.min(p.ay,p.oy-.01) : p.ay,f:() => draw(ctx,p,quality)})
    }
    for (const [name,p] of followers) if (p.frame !== frame) followers.delete(name)
    if (!acts) queue.sort((a,b) => a.y-b.y).forEach(a => a.f())
  }
  return {icon,lunge,scene}
})()

function petIcon(tplId,size) { return petSprites.icon(tplId,size) }
function petLunge(name,target,delayMs) { petSprites.lunge(name,target,delayMs) }
function petScene(ctx,acts) { petSprites.scene(ctx,acts) }

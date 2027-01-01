// 野外戰鬥、招式動畫銜接、試煉塔
  /* ---------- 野外即時戰鬥 ---------- */
  const roCosts = new Map()
  function roCost(s) {
    if (!R.skillV2()) return s.cost
    const level = R.skillLayer(state, s.id)
    const cached = roCosts.get(s.id)
    if (cached?.level === level) return cached.cost
    const adjusted = R.skillStats(state, s.id)?.cost
    const cost = adjusted == null ? s.cost : adjusted
    roCosts.set(s.id, { level, cost })
    return cost
  }

  let roAtlas, roMastery, roOwner
  function roIcon(ctx, i, x, y, size) {
    if (!roAtlas) {
      roAtlas = new Image()
      roAtlas.src = '/hd2d/art/ui-skills2.png'
    }
    if (roAtlas.naturalWidth) ctx.drawImage(roAtlas, i % 8 * 96, Math.floor(i / 8) * 96, 96, 96, x, y, size, size)
  }

  function roPlaceBar(el, anchor) {
    const wrap = town.wrap
    if (!el.isConnected || !anchor.offsetWidth) return
    if (anchor.id === 'phTL') {
      // 額外狀態過長時才壓縮至角色框寬度。
      const scale = Math.min(1, anchor.offsetWidth / el.offsetWidth)
      el.style.transform = scale < 1 ? 'scaleX(' + scale + ')' : ''
      return
    }
    const bounds = wrap.getBoundingClientRect(), bar = anchor.getBoundingClientRect()
    const w = el.offsetWidth, h = el.offsetHeight
    const x = Math.max(4, bar.right - bounds.left - w)
    let y = bar.top - bounds.top - h - 5
    // 導航與互動提示可能伸出快捷列。
    const obstacles = wrap.querySelectorAll('#townPrompt button, #navBar button, #orpgMenu button')
    for (const b of obstacles) {
      const rect = b.getBoundingClientRect()
      if (!rect.width || rect.right <= bounds.left+x || rect.left >= bounds.left+x+w) continue
      if (rect.top < bounds.top+y+h && rect.bottom > bounds.top+y) y = rect.top - bounds.top - h - 4
    }
    y = Math.max(4, y)
    const left = bounds.left + x, top = bounds.top + y
    const covered = el.panels.some(panel => {
      const rect = panel.getBoundingClientRect()
      return rect.width && rect.height && rect.left < left+w && rect.right > left &&
        rect.top < top+h && rect.bottom > top
    })
    el.style.visibility = covered ? 'hidden' : ''
    el.style.left = x + 'px'
    el.style.top = y + 'px'
  }

  let roSeenOwner, roSeenArts, roSeenSecrets
  function roArtNotice() {
    const got = state.arts?.got, secrets = state.secret?.got
    if ((!got && !secrets) || !net.name || !town.me || (townPhone() && !$('phTip'))) return
    const key = 'roSeenArts:' + net.name
    if (roSeenOwner !== net.name) {
      roSeenOwner = net.name
      roSeenSecrets = null
      roSeenArts = new Set()
      try { roSeenArts = new Set(JSON.parse(localStorage.getItem(key))) } catch {}
    }
    const names = [], hearts = [], learned = []
    if (secrets) {
      // 首次同步只記錄已學會的秘傳，換宗時也不重複提示。
      const initial = !roSeenSecrets
      if (initial) roSeenSecrets = new Set()
      for (const id in secrets) {
        if (!secrets[id] || roSeenSecrets.has(id)) continue
        roSeenSecrets.add(id)
        const skill = R.skillById(id)
        if (!initial && skill) learned.push('「' + skill.name + '」')
      }
    }
    for (const id in got) {
      if (!got[id] || roSeenArts.has(id)) continue
      const skill = R.skillById(id)
      const art = skill || R.HEARTS.find(h => h.id === id)
      if (!art) continue
      roSeenArts.add(id)
      const group = skill ? names : hearts
      group.push('「' + art.name + '」')
    }
    if (!names.length && !hearts.length && !learned.length) return
    const parts = []
    if (learned.length) parts.push('秘傳功法' + learned.join('、'))
    if (names.length) parts.push('共用功法' + names.join('、'))
    if (hearts.length) parts.push('共用心法' + hearts.join('、'))
    roTip('習得' + parts.join('、'), '#ffd27a')
    try { localStorage.setItem(key, JSON.stringify([...roSeenArts])) } catch {}
  }

  function roResBar() {
    if (!R.skillV2()) {
      town.resEl?.observer?.disconnect()
      town.resEl?.remove()
      town.resEl = town.ghost = roMastery = null
      roSeenSecrets = null
      return
    }
    if (!town.wrap || !state) return
    if (roOwner !== net.name) { roOwner = net.name; roMastery = null }
    const mastery = { ...state.mastery, ...state.arts?.m, ...state.secret?.m }
    if (roMastery && fxTownOn()) {
      for (const id in mastery) {
        if (mastery[id] === roMastery[id]) continue
        const level = R.skillLayer(state, id)
        const skill = R.skillById(id) || R.HEARTS.find(h => h.id === id)
        if (skill && level > R.skillLayer({ mastery: roMastery }, id)) {
          SkillFX.callout('world', () => ({ ...fxMe(), y: fxMe().y - 30 }), skill.name + ' 第 ' + level + ' 層')
        }
      }
    }
    roMastery = mastery
    const r = R.resourceOf(state), target = roMob()
    const n = r.where === 'self' ? r.n : (target?.hp > 0 && target.roFx?.find(a => a.k === r.key)?.n) || 0
    const shield = state.shield?.v || 0
    if (town.ghost && town.ghost.map !== town.map) town.ghost = null
    const left = town.ghost?.left || 0
    const phone = townPhone()
    const sig = [r.key, n, shield, left, phone].join('|')
    let el = town.resEl
    if (el?.parentNode !== town.wrap) {
      el?.observer?.disconnect()
      el = town.resEl = document.createElement('div')
      el.id = 'roResource'
      town.wrap.appendChild(el)
    }
    if (el.sig === sig) return
    el.sig = sig
    el.className = (phone ? 'mobile ' : '') + (n === r.max ? 'full' : '')
    const icon = i => '<i style="background-position:-' + i%8*22 + 'px -' + Math.floor(i/8)*22 + 'px"></i>'
    el.innerHTML = icon(r.icon) + r.name + Array.from({ length: r.max }, (_, j) => j < n ? '<b class="lit"></b>' : '<b></b>').join('') +
      (shield ? icon(22) + Number(shield) : '') + (left ? (phone ? '鬼將 ' : '　鬼將 ') + Number(left) + '秒' : '')
    const anchor = town.wrap.querySelector(phone ? '#phTL' : '#townBar')
    if (anchor && el.anchor !== anchor) {
      el.anchor = anchor
      el.observer?.disconnect()
      el.style.cssText = ''
      el.panels = phone ? [] : [...town.wrap.querySelectorAll('#townSide, #orpgCoreWin, #wmWin')]
      el.observer = new ResizeObserver(() => roPlaceBar(el, anchor))
      const extra = phone ? [] : [town.wrap, ...el.panels, ...town.wrap.querySelectorAll('#townPrompt, #navBar')]
      for (const node of [anchor, el, ...extra]) el.observer.observe(node)
    }
  }

  function roFoeFx(d) {
    if (!R.skillV2() || (d.m != null && d.m !== town.curMap)) return
    for (const o of Object.values(town.mobs)) o.roFx = null
    for (const { mi, fx } of d.list) {
      const o = town.mobs[mi]
      if (o?.hp > 0 && fx.length) o.roFx = fx
    }
    town.ghost = d.summon?.left ? { map: town.map, left: d.summon.left } : null
    roResBar()
  }

  function roDrawStatus(ctx, o, x, y) {
    if (!R.skillV2() || o.hp <= 0) return
    ctx.save()
    ctx.font = 'bold 12px sans-serif'
    ctx.textBaseline = 'bottom'; ctx.textAlign = 'right'
    ctx.lineWidth = 3; ctx.strokeStyle = '#32190b'; ctx.fillStyle = '#fff2bf'
    x -= o.roFx.length * 11
    for (const a of o.roFx) {
      roIcon(ctx, a.k === 'burn' ? 20 : a.k === 'poison' ? 21 : 23, x, y, 18)
      const label = a.k === 'slow' ? '緩' : a.k === 'root' ? '定' : a.n
      ctx.strokeText(label, x+21, y+21); ctx.fillText(label, x+21, y+21)
      x += 22
    }
    ctx.restore()
  }

  function roGhost(ctx) {
    if (!R.skillV2() || town.ghost.map !== town.map || gameSetting('gfx.quality') === 'low') return
    const p = fxMe()
    ctx.save()
    ctx.globalAlpha = .68
    roIcon(ctx, 16, p.x-44, p.y-32+4*Math.sin(performance.now()/320), 32)
    ctx.restore()
  }

  // 每次施放只建立一次，兩層共用世界座標與時間。
  const fieldEffects = (() => {
    const mine = [], others = [], zones = new Map(), retry = new Map()
    let map, loading = false
    let enteredAt = performance.now(), lastCast = -Infinity
    const queued = new Set(), primed = new Set(), primeRetry = new Map()
    let priming = null
    function syncMap() {
      if (map === town.map) return
      map = town.map
      enteredAt = performance.now()
      mine.length = others.length = 0
      zones.clear()
    }
    function canPrime() {
      if (!net.name || !state || document.hidden || !R.skillV2()) return false
      syncMap()
      const now = performance.now()
      if (town.map?.id === 'town' && state.nav === 'town' && (hd.loading || now < hd.warmUntil)) return true
      return !hd.active && now - enteredAt >= 3000 && !mine.length && !others.length &&
        now - lastCast >= 2000
    }
    async function pumpPrime() {
      const api = window.SkillEffects
      if (typeof api?.prime !== 'function' || !canPrime()) return
      const usable = new Set(usableSkills().map(skill => skill.id))
      for (const id of usable) {
        if (id === priming || primed.has(id) || queued.has(id) || primeRetry.get(id) > performance.now()) continue
        if (api.has(id) && api.ready(id)) queued.add(id)
      }
      if (priming !== null || !queued.size) return
      for (const id of queued) if (!usable.has(id)) queued.delete(id)
      // 每次取下一門時重讀快捷列，剩餘功法依可用順序。
      for (const id of new Set([...roHotbar(), ...usable])) {
        if (!queued.delete(id) || !api.ready(id)) continue
        priming = id
        primeRetry.delete(id)
        // 記住分步中止的原因，即使 Promise 回來時已恢復閒置。
        let stopped = false
        const canRun = () => {
          if (!canPrime()) stopped = true
          return !stopped
        }
        try {
          const simple = townNpcMotion.matches || gameSetting('gfx.skillFx') === 'lite'
          if (await api.prime(id, canRun, {simple})) primed.add(id)
          else if (!stopped) primeRetry.set(id, performance.now() + 30000)
        } finally { priming = null }
        if (queued.size || stopped) setTimeout(pumpPrime, 0)
        return
      }
    }
    async function load(id) {
      try { await window.SkillEffects.load(id) }
      catch { retry.set(id, performance.now() + 30000) }
      if (typeof window.SkillEffects?.prime === 'function') setTimeout(pumpPrime, 0)
    }
    async function warm() {
      const api = window.SkillEffects
      if (loading || !net.name || !state || !R.skillV2() || !api) return
      loading = true
      try {
        for (const {id} of usableSkills()) {
          if (!R.skillV2()) break
          if (!api.has(id) || api.ready(id) || retry.get(id) > performance.now()) continue
          await load(id)
          await new Promise(resolve => setTimeout(resolve, 150))
        }
      } finally { loading = false }
    }
    setInterval(() => {
      warm()
      if (typeof window.SkillEffects?.prime === 'function') setTimeout(pumpPrime, 0)
    }, 2000)

    function enqueue(entry,remote) {
      const list = remote ? others : mine
      if (list.length >= (remote ? 4 : 3)) list.shift()
      list.push(entry)
    }
    function fallback(skill,at,remote) {
      const x = at.x*TS, y = at.y*TS+9
      const from = {x,y:y-21,foot:y,chest:y-21}
      const fx = SkillFX.fieldFallback(skill,from,{x:at.tx*TS,y:at.ty*TS-6},remote)
      enqueue({fx,x,y,dx:at.tx*TS-x,dy:at.ty*TS-y,radius:TS*4,start:performance.now(),dur:fx.dur,simple:true},remote)
      return [fx.hit]
    }
    function play(skill, at, hits = [], remote = false) {
      const api = window.SkillEffects
      if (!at || hd.active || !R.skillV2()) return
      syncMap()
      if (!remote) lastCast = performance.now()
      const id = skill.id
      if (!api?.has(id)) return fallback(skill,at,remote)
      if (!api.ready(id)) {
        if (!(retry.get(id) > performance.now())) load(id)
        return fallback(skill,at,remote)
      }
      const {dur,hits:beats,shape} = api.info(id)
      const simple = remote || townNpcMotion.matches || gameSetting('gfx.skillFx') === 'lite'
      const dx = (at.tx-at.x)*TS, dy = (at.ty-at.y)*TS
      const points = (skill.shape || shape).kind === 'chain'
        ? hits.filter(h => !h.x).map(h => ({x:(h.mx-at.x)*TS,y:(h.my-at.y)*TS}))
        : undefined
      const {r,len,w,deg} = skill.shape || shape
      let fx
      try {
        fx = api.create(id,{tile:TS,dx,dy,simple,mobile:townPhone(),r:r || skill.pulse?.r,len,w,deg,points})
      } catch { return fallback(skill,at,remote) }
      const times = beats.length ? beats.map(t => t*dur) : [0]
      const start = performance.now()
      const radius = TS * (3 + (len || r || shape.r || shape.len || 1))
      enqueue({fx,start,dur,simple,big:skill.req >= 1,
        x:at.x*TS,y:at.y*TS+9,dx,dy,radius},remote)
      if (!simple && hits.length) for (const ms of times) {
        setTimeout(() => { if (town.map === map && mine.some(e => e.fx === fx)) SkillFX.shake(1.5,110) },ms)
      }
      return times
    }
    function receive(d) {
      if (!R.skillV2() || (hd.active && !net.gearLook) || d.n === net.name || !fxTownOn()) return
      const skill = R.skillById(d.s)
      if (!skill) return
      SkillFX.act(d.n,'cast',roAttackSkill(skill) && (d.tx !== d.x || d.ty !== d.y) ? {x:d.tx,y:d.ty} : null)
      if (hd.active) return
      const beats = play(skill,d,[],true)
      // 世界王廣播以施放者自身為目標，沒有地圖上的撲擊位置。
      if ((d.tx !== d.x || d.ty !== d.y) && skill.effects?.some(e => e.t === 'dmg') &&
          typeof petLunge === 'function') {
        petLunge(d.n, {x:d.tx,y:d.ty}, Math.min(700, beats?.[0] ?? 0))
      }
    }
    const zoneColors = { gySha:'#d9b36a', ddZhen:'#ff7224', ymYu:'#9782ff', xtWang:'#a88bff', xsYu:'#e0405a' }
    function zone(d) {
      if (d.sec <= 0) { zones.delete(d.id); return }
      if (!R.skillV2() || hd.active) return
      syncMap()
      zones.set(d.id,{x:d.x*TS,y:d.y*TS+9,r:d.r*TS,end:performance.now()+d.sec*1000,
        color:zoneColors[d.s] || '#77ed63'})
    }
    function draw(ctx,layer,x,y,w,h,now) {
      if (!R.skillV2() || hd.active) return false
      syncMap()
      const ground = layer === 'ground'
      if (ground) for (const [id,z] of zones) {
        if (now >= z.end) { zones.delete(id); continue }
        if (z.x+z.r<x || z.x-z.r>x+w || z.y+z.r<y || z.y-z.r>y+h) continue
        ctx.save()
        const g = ctx.createRadialGradient(z.x,z.y,0,z.x,z.y,z.r)
        g.addColorStop(0,z.color+'42')
        g.addColorStop(.85,z.color+'24')
        g.addColorStop(1,z.color+'77')
        ctx.globalAlpha = Math.min(1,(z.end-now)/350)
        ctx.fillStyle = g
        ctx.strokeStyle = z.color
        ctx.lineWidth = 2
        ctx.beginPath()
        ctx.arc(z.x,z.y,z.r,0,Math.PI*2)
        ctx.fill()
        ctx.stroke()
        ctx.restore()
      }
      let visible = false, dim = 0
      for (const list of [others,mine]) for (let i=list.length-1;i>=0;i--) {
        const e = list[i], t = (now-e.start)/e.dur
        if (t >= 1) { list.splice(i,1); continue }
        if (e.x+Math.max(0,e.dx)+e.radius<x || e.x+Math.min(0,e.dx)-e.radius>x+w ||
            e.y+Math.max(0,e.dy)+e.radius<y || e.y+Math.min(0,e.dy)-e.radius>y+h) continue
        visible = true
        if (ground && e.big && !e.simple) dim = Math.max(dim,.21*Math.sin(Math.PI*t))
        ctx.save()
        ctx.translate(e.x,e.y)
        if (list === others) ctx.globalAlpha = .5
        try { e.fx.draw(ctx,t,layer) }
        catch { list.splice(i,1) }
        finally { ctx.restore() }
      }
      if (dim) {
        ctx.save()
        ctx.fillStyle = 'rgba(6,4,20,'+dim+')'
        ctx.fillRect(x,y,w,h)
        ctx.restore()
      }
      return visible
    }
    return {play,receive,zone,draw}
  })()

  function meleePoint(mob, x, y) {
    if (mob?.bossArt) return { x:x*TS, y:y*TS - mob.bossArt.height*.45, centered:true }
    return { x:x*TS, y:y*TS + mobImpact(mob) }
  }

  function roShowHits(hits, map, skill, targets, tg, hitMs, dot, r = {}) {
    const v2 = R.skillV2()
    if (v2 && map !== town.map) return
    const primary = hits.find(h => !h.x)
    let lunged = false, contact = null
    let sounds = skill?.aoe || hits.some(h => h.mi !== hits[0].mi) ? 3 : 6
    const isCombo = h => h.x && h.n === '靈寵合擊' && state.activePet != null && state.activePet !== ''
    let reservePet = hits.some(h => h.pd > 0 || (isCombo(h) && h.dmg > 0))
    let killed = false, lootAfter = 0
    function sound(name, delay, rate = 1) {
      if (dot || sounds <= (reservePet && name !== 'pet' ? 1 : 0)) return
      if (window.SFX?.play(name, {delay, rate})) {
        sounds--
        if (name === 'pet') reservePet = false
      }
    }
    for (const [i, h] of hits.entries()) {
      const beats = Array.isArray(hitMs) ? hitMs : null
      const delay = beats ? Math.min(700,beats[0]) : hitMs + i * 40
      const mob = targets?.[h.mi] || town.mobs[h.mi] || (!skill?.aoe && tg)
      const extra = v2 && h.x ? { h, dot, mob, map } : null
      const at = { x:h.mx*TS, y:h.my*TS + (mob?.bossArt ? -mob.bossArt.height : mobImpact(mob)) }
      const pd = h.pd || 0
      const owner = h.dmg - pd
      const combo = isCombo(h)
      if (!dot && !lunged && map === town.map && typeof petLunge === 'function' &&
          (primary?.pd > 0 ? h === primary : combo)) {
        contact = petLunge(null, {x:h.mx,y:h.my,at:meleePoint(mob,h.mx,h.my)}, delay)
        lunged = true
      }
      const petDelay = Math.max(delay,contact ?? delay)
      const petKill = h.hp === 0 && (combo || (pd > 0 && (!mob?.hp || owner < mob.hp)))
      const fallDelay = petKill ? petDelay : delay
      const count = pd && !owner ? 0 : beats && !extra ? Math.min(beats.length,owner || 1) : 1
      let offset
      for (let j=0;j<count;j++) {
        const amount = count === 1 ? owner : Math.floor(owner/count) + (j < owner%count ? 1 : 0)
        const when = j ? beats[j] : combo ? petDelay : delay
        if (amount > 0 && !combo) sound(skill ? 'skill' : 'hit', when, 1 + Math.min(j * .02, .08))
        offset = SkillFX.number('world',at,amount,skill ? 1 : 0,when,'',h.mi,extra)
      }
      if (pd > 0 || (combo && owner > 0)) sound('pet', petDelay)
      if (!dot && !killed && h.hp === 0 && !mob?.dummy && !h.dummy) {
        const killDelay = count > 0 && beats ? Math.max(fallDelay, beats[count-1]) : fallDelay
        if (window.SFX?.play('kill', {delay:killDelay})) lootAfter = performance.now() + killDelay + 120
        killed = true
      }
      if (pd > 0) offset = SkillFX.number('world',at,pd,skill ? 1 : 0,petDelay,'',h.mi,null,true)
      if (!dot && h.hp === 0 && offset != null && map === town.map) {
        const name = (i === 0 && r.name) || (mob && map.types?.[mob.t]?.name)
        fieldKill.rewardFx(map, name, performance.now() + fallDelay + 450, null, lootAfter)
      }
      if (petKill && mob && map === town.map) mob.fallAt = performance.now() + fallDelay
      const o = town.mobs[h.mi]
      if (map === town.map && o) {
        if (beats && h.dmg > 0) {
          const start = performance.now()
          o.flashAt = start + beats[0]
          o.skillFlash = true
          for (const ms of beats.slice(1)) setTimeout(() => {
            if (map === town.map && town.mobs[h.mi] === o) o.flashAt = start + ms
          },ms)
        } else if (o.dummy ? h.dmg > 0 : h.hp < o.hp && mobSheet(mobType(o))) o.flashAt = performance.now() + delay
        if (!o.dummy) o.hp = h.hp
        if (v2 && !o.hp) o.roFx = null
      }
    }
  }

  function roDot(d) {
    if (!R.skillV2() || (d.m != null && d.m !== town.curMap)) return
    roShowHits(d.hits, town.map, null, null, null, 0, true)
    roResBar()
  }

  async function fieldEnter(id) {
    if (!isOnline()) return addLog('需要登入連線才能進入野外。', 'danger')
    if (town.curMap === 'trib') return tribQuit()   // 【渡劫】渡劫中要去別處＝放棄渡劫，先確認
    const r = await api('enter', { map: id })
    if (!r.ok) { addLog(r.error || '無法進入野外。', 'danger'); return renderInfo() }
    applyServerState(r.state)
    roReset()
    town.map = r.map; town.curMap = r.map.id; town.players = {}; town.mobs = {}; town.fx = []; town.inited = true
    town.me.x = r.x; town.me.y = r.y; town.lastSent = ''; town.barSig = ''; town.near = undefined
    town.big = true; state.lastNav = state.nav; state.nav = 'town'; state.townPanel = null; town.panelNpc = null
    addLog(`踏入「${r.map.name}」野外，妖獸四處遊蕩，小心！`, 'gold')
    renderNav(); renderInfo()
  }
  async function roWarp(i) {   // 【野外世界】
    gatherStop()
    town.warping = true; town.path = null
    const r = await api('warp', { i })
    if (!r || !r.ok) { if (r && r.error && !r.cd) roTip(r.error); setTimeout(() => { town.warping = false }, 800); return }
    setTimeout(() => { town.warping = false }, 600)
    applyWarp(r)
  }
  // 套用換地圖結果（傳點、小秘境進出共用）。r 與 /api/warp 的成功回應同格式：{ map, x, y, logs, state }
  function applyWarp(r) {
    if (!r || !r.map) return
    gatherStop(); town.path = null   // 被動傳送時可能正在採集或移動；詠唱與鎖定由下面的 roReset 清除
    if (r.state) applyServerState(r.state)
    for (const [t, tone] of r.logs || []) addLog(t, tone)   // 【洞府】走出洞府時的出關訊息
    if (r.map.id === 'town') toTown(r.map, r.x, r.y)
    else { town.map = r.map; town.curMap = r.map.id; town.players = {}; town.mobs = {}; town.fx = []; town.me.x = r.x; town.me.y = r.y; town.lastSent = ''; town.barSig = ''; town.near = undefined }
    roReset(); town.roMap = town.curMap
    const w = r.map.world
    if (r.map.sectHome) addLog(`來到「${r.map.name}」，此地是宗門安全區。`, 'gold')   // 【宗門駐地】走路、回程符共用
    else if (r.map.mijing || /^mj\d/.test(r.map.id)) addLog(`進入小秘境「${r.map.name}」`, 'gold')   // 【小秘境】副本不顯示圈數與境界
    else addLog(w ? `來到「${r.map.name}」——第 ${w.ring} 圈・${REALMS[w.realm]}期區域${w.realm > state.realm ? '，此地妖獸遠比你強大，務必小心！' : '。'}` : `回到「${r.map.name}」。`, w && w.realm > state.realm ? 'danger' : 'gold')
    render()
  }
  window.applyWarp = applyWarp   // 供 client/ui 收到小秘境傳送時呼叫
  function toTown(map, x, y) {
    roReset()
    town.map = town.townMap = map; town.curMap = 'town'; town.players = {}; town.mobs = {}; town.fx = []
    town.me.x = x; town.me.y = y; town.lastSent = ''; town.barSig = ''; town.near = undefined
  }
  function inMijing() { return /^mj/.test(town.curMap) || !!town.map?.mijing }
  /* ---------- 【宗門駐地】進出：野外入口、回程符共用 ---------- */
  function inSectHome() { return !!town.map?.sectHome || /^home_/.test(town.curMap) }
  function canFight() { return inCave() ? !!town.map?.dummy : inFieldMap() && !inSectHome() }   // 駐地是安全區，不能攻擊
  let sectHomeBusy = false
  async function sectHomeGo(path, payload) {
    if (!isOnline()) return addLog('需要登入連線才能進出宗門駐地。', 'danger')
    if (sectHomeBusy || town.warping) return
    sectHomeBusy = town.warping = true
    roReset()   // 停下移動、施法與採集，避免等待時走離入口
    if (town.nav) town.nav.auto = false
    let timer
    try {
      // api 本身沒有時限，逾時就放開按鈕讓玩家重按；伺服器若其實已換圖，重按會回 already
      const r = await Promise.race([api(path, payload), new Promise(done => {
        timer = setTimeout(() => done({ ok: false, error: '連線逾時，請再試一次' }), 8000)
      })])
      if (!(r?.ok || r?.already) || !r.map) {
        const error = r?.error || '目前無法進出宗門駐地'
        if (r?.state) applyServerState(r.state)
        roTip(error)
        addLog(error, 'danger')
        return
      }
      // 從背包或其他面板使用回程符時，也回到地圖畫面
      if (typeof closeInventoryWindows === 'function') closeInventoryWindows()
      else if (bagOpen()) closeBagPanel()
      town.panelNpc = state.townPanel = null
      if (state.nav !== 'town') { town.big = true; state.lastNav = state.nav; state.nav = 'town' }
      town.inited = true
      if (r.already && r.map.id === town.curMap) {   // 畫面早已換好（例如重連時），只校正位置，不重複顯示訊息
        if (r.state) applyServerState(r.state)
        roReset()   // 作廢等待期間送出的移動
        town.me.x = r.x; town.me.y = r.y; town.lastSent = ''; town.near = undefined
        render()
      } else applyWarp(r)
      renderNav(); renderInfo()
    } finally {
      clearTimeout(timer)
      // 稍等再開放，避免連按時一到就折返
      setTimeout(() => { sectHomeBusy = town.warping = false }, 600)
    }
  }
  function enterSectHome(via) { return sectHomeGo('sect/home/enter', { via: via === 'scroll' ? 'scroll' : 'gate' }) }
  function leaveSectHome() { return sectHomeGo('sect/home/leave', {}) }

  // 入口、建築、出口的互動點。與 NPC 一樣靠近才出現提示，不會自動觸發。
  function sectSpots(m) {
    const deco = m?.deco
    if (!deco) return []
    if (m._sectSpots) return m._sectSpots
    const spots = []
    if (deco.sectGate) spots.push({ ...deco.sectGate, sectSpot: 'gate' })
    for (const b of deco.sectBuilds || []) {
      const def = R.SECT_BUILD?.list.find(d => d.id === b.id)
      if (def) spots.push({ id: b.id, x: b.x, y: b.y, name: def.name, icon: def.icon, sectSpot: 'build' })
    }
    if (deco.sectExit) spots.push({ x: deco.sectExit.x, y: deco.sectExit.y, name: '離開駐地', sectSpot: 'exit' })
    return m._sectSpots = spots
  }
  const sectGateMine = gate => !!state.sect && state.sect === gate.sect
  function sectSpotLabel(spot) {
    if (spot.sectSpot === 'build') return '查看' + spot.name
    if (spot.sectSpot === 'exit') return '離開駐地'
    return sectGateMine(spot) ? '進入' + spot.name : spot.name + '・只限本宗弟子'
  }
  function sectSpotUse(spot) {
    if (spot.sectSpot === 'exit') return leaveSectHome()
    if (spot.sectSpot === 'gate') return sectGateMine(spot) ? enterSectHome('gate') : roTip(sectSpotLabel(spot))
    if (typeof openSectBuild === 'function') return openSectBuild(spot.id)
    roTip('宗門建築暫時無法查看')
  }

  async function fieldLeave() {
    if (inMijing() && !window.confirm('離開小秘境後無法返回，今天的次數不會退還。確定要離開嗎？')) return
    if (town.curMap === 'trib') return tribQuit()   // 【渡劫】回城＝放棄渡劫，要先確認
    gatherStop()
    const r = await api('enter', { map: 'town' })
    if (r.ok) { applyServerState(r.state); for (const [t, tone] of r.logs || []) addLog(t, tone); const fromCave = town.curMap === 'cave'; toTown(r.map, r.x, r.y); roReset(); addLog(fromCave ? '走出洞府，回到主城。' : '施展遁術，回到主城。') }
    render(); renderInfo()
  }
  function fieldHit(d) {   // 伺服器已扣好氣血，這裡只顯示
    if (d.dmg > 0) window.SFX?.play('hurt')
    if (d.gatherStop || d.hp <= 0) gatherStop()
    mobAttack(d)
    if (R.skillV2() && (d.v == null || d.v >= (state.v || 0))) {
      if (d.shield != null) {
        const used = (state.shield?.v || 0) - d.shield
        state.shield = { ...state.shield, v: d.shield }
        if (used > 0) SkillFX.callout('world', () => ({ ...fxMe(), y: fxMe().y - 32 }), '盾 -' + used, '#a7eeff')
      }
      if (d.res != null) state.res = { ...state.res, key: R.resourceOf(state).key, n: d.res }
      roResBar()
    }
    if (d.v != null && d.v >= (state.v || 0)) { state.hp = d.hp; state.v = d.v }
    for (const [t, tone] of d.logs || []) addLog(t, tone)
    if (town.curMap !== 'town') { SkillFX.number('world', fxMe, d.dmg, 2); if (fxTownOn()) SkillFX.hurt('world', fxMe) }   // 【招式動畫】受擊
    render()
  }
  function fieldDefeat(d) {   // 伺服器判定重傷：已扣修為、門票作廢、送回主城
    applyServerState(d.state)
    for (const [t, tone] of d.logs || []) addLog(t, tone)
    toTown(d.map, d.x, d.y)
    render(); renderInfo()
  }
  // 擊殺通知只有名稱，同名妖獸依序配對。只等待畫面，結算照常進行。
  fieldKill.rewardFx = function (map, name, due, reward, lootAfter = 0) {
    if (map !== town.map || town.curMap === 'town') return
    const queue = town.rewardFx || (town.rewardFx = [])
    const index = queue.findIndex(e => e.map === map && !!e.reward !== !!reward && (!name || !e.name || e.name === name))
    function show(d, time) {
      const wait = time - performance.now()
      if (wait > 0) return setTimeout(() => show(d, time), wait)
      if (town.map !== map) return
      const offset = SkillFX.number('world', fxMe, d.exp, 4, 0, '修為') || 0
      const { x, y } = town.me
      if (d.loot?.length) setTimeout(() => {
        if (town.map !== map) return
        // 只延後聲音，掉落飄字仍照原時間顯示。
        const remaining = lootAfter - performance.now()
        if (remaining > 0) setTimeout(() => {
          if (town.map === map) window.SFX?.play('loot')
        }, Math.ceil(remaining))
        else window.SFX?.play('loot')
        let line = 0
        for (const l of d.loot) if (ITEMS[l.item]) townFloat(x, y - (58 + offset + line++ * 18) / TS, `${ITEMS[l.item].name}×${l.qty}`, '#8fd0ff', 0, l.item)
      }, 250)
    }
    if (index >= 0) {
      const [other] = queue.splice(index, 1)
      clearTimeout(other.timer)
      if (reward) lootAfter = other.lootAfter
      show(reward || other.reward, due == null ? other.due : due)
      return
    }
    const entry = { map, name, due, reward, lootAfter }
    queue.push(entry)
    entry.timer = setTimeout(() => {
      queue.splice(queue.indexOf(entry), 1)
      if (reward) show(reward, 0)
    }, reward ? 400 : Math.max(400, due - performance.now()))
  }
  function fieldKill(d) {   // 伺服器已結算修為、掉落、任務進度
    if (town.map && town.map.tower) towerBossDeath()   // 【試煉塔 BOSS】
    applyServerState(d.state)
    for (const [t, tone] of d.logs || []) addLog(t, tone)
    fieldKill.rewardFx(town.map, d.name, null, d)
    render()
    if (typeof renderInventoryWindows === 'function') renderInventoryWindows()
    else if (bagOpen()) renderBagPanel(true)
  }
  const sendingSkills = new Map()
  function fieldAttack(skill, opt = {}, deadline = Infinity) {
    if (!skill) {
      if (!town.pending && !town.casting) return sendFieldAttack(null, opt)
      return
    }
    // 放進 pending，等出手間隔到了再送出
    const job = town.pending = { attack: true, skill, opt, map: town.map, deadline,
      ready: town.atkAt ? town.atkAt + 480 : 0, retry: false, sending: false }
    stepFieldAttack(job, performance.now())
  }

  function stepFieldAttack(job, t) {
    const { skill, opt } = job
    const mob = town.mobs[opt.target]
    if ((R.skillV2() && !usableSkills().includes(skill)) || town.map !== job.map || town.warping || !canFight() || state.hp <= 0 ||
        (opt.target != null && (town.target !== opt.target || !mob || mob.st === 2))) {
      town.pending = null
      return
    }
    if (job.sending) return true
    if (t >= job.deadline) {
      town.pending = null
      roTip('施放逾時，請再試一次')
      return
    }
    if (t < job.ready) return true
    if (state.cooldowns[skill.id] > 0 || state.mp < roCost(skill)) {
      town.pending = null
      roTip(state.cooldowns[skill.id] > 0 ? `「${skill.name}」冷卻中` : '靈力不足')
      return
    }
    job.sending = true
    sendingSkills.set(skill.id, job)
    const release = () => {
      if (sendingSkills.get(skill.id) === job) sendingSkills.delete(skill.id)
      if (town.pending === job && job.sending) town.pending = null
    }
    const timer = setTimeout(() => {
      job.timedOut = true
      release()
      roTip('施放逾時，請再試一次')
    }, 6000)
    sendFieldAttack(skill, opt, job).catch(err => {
      console.error(err)
      if (town.pending === job) roTip('施放失敗，請再試一次')
    }).finally(() => {
      clearTimeout(timer)
      if (!job.timedOut) release()
    })
    return true
  }

  async function sendFieldAttack(skill, opt, job) {
    gatherStop()   // 【RO 操作】opt.target：妖獸編號；opt.x/opt.y：範圍功法的施放位置
    town.atkAt = performance.now()
    const tg = opt.target != null ? town.mobs[opt.target] : null
    const aim = tg || (opt.x != null ? { x: opt.x, y: opt.y } : null)
    if (aim) roFace(aim.x, aim.y)
    let impactAt = 0
    if (!skill && tg && fxTownOn()) {
      const weapon = window.SFX && R.gearLook(state.equipped).split('.')[0]
      if (weapon === 'w7') window.SFX?.play('whip')
      else window.SFX?.play('swing', {rate:weapon === 'w12' ? 1.2 : weapon === 'w6' || weapon === 'w11' ? .8 : 1})
      SkillFX.act(net.name, 'attack', tg)
      const palmFrom = () => {
        const a = fxMe()
        const on = net.hero25 && state.look25
        a.y = !hd.active && (net.hero25Only === true ? Looks.wants25(state.look,on) : Looks.hd25(state.look,on)) ? a.foot-38 : a.chest
        return a
      }
      impactAt = performance.now() + SkillFX.strike('world', null, palmFrom,
        meleePoint(tg,tg.x,tg.y), { owner: net.name })
    }
    const map = town.map
    const targets = skill && (R.skillV2() || skill.aoe) ? { ...town.mobs } : null
    const body = { skill: skill ? skill.id : null, target: opt.target ?? null, x: opt.x, y: opt.y }
    if (skill && R.skillV2() && roKind(skill) === 'circle') {
      if (tg) { body.x = tg.x; body.y = tg.y }
      else delete body.target
    }
    const r = await api('attack', body)
    if (r.state) applyServerState(r.state)
    for (const [t, tone] of r.logs || []) addLog(t, tone)
    if (!r.ok) {
      if (job?.timedOut) return
      if (r.cd) {
        if (!skill || town.pending !== job) return
        if (job.retry) return roTip('出手太快，請再試一次')
        job.retry = true
        job.ready = performance.now() + 200
        job.sending = false
        return
      }
      if (r.dead) { town.stopPhoneAttack?.(); town.resetStick?.(); town.target = null; return }
      if (r.far) { if (skill) roTip(r.error || '距離太遠'); return }   // 普攻：下一格畫面會自動再走近
      if (r.error) { roTip(r.error); if (!r.interrupted) addLog(r.error, 'danger') }
      render(); return
    }
    const hits = r.hits && r.hits.length ? r.hits : r.mi != null ? [r] : []
    let hitMs = 0
    if (skill && fxTownOn() && (!R.skillV2() || map === town.map)) {   // 【招式動畫】功法動畫，傷害數字等打中才跳
      const at = R.skillV2() && r.fxAt ? {x:r.fxAt.tx,y:r.fxAt.ty} : skill.aoe ? { x: opt.x, y: opt.y } : { x: r.mx, y: r.my }
      if (map === town.map) SkillFX.act(net.name,'cast',roKind(skill) === 'self' ? null : at)
      hitMs = fieldEffects.play(skill,r.fxAt,hits) || SkillFX.strike('world', skill, fxMe, { x: at.x * TS, y: at.y * TS + (skill.aoe ? -6 : mobImpact(tg || town.mobs[r.mi])) }, { owner: net.name })
      SkillFX.callout('world', fxMe, skill.name)   // 出招時喊出功法名
    }
    if (impactAt) hitMs = Math.max(0, impactAt - performance.now())
    roShowHits(hits, map, skill, targets, tg, hitMs, false, r)
    if (R.skillV2()) roResBar()
    if (!job?.timedOut && skill && skill.aoe && !hits.length) roTip('範圍內沒有妖獸')
    render()
  }

  /* ---------- 【招式動畫】把戰鬥事件接到 SkillFX（引擎在檔案開頭的 <script>） ---------- */
  const fxMe = () => {
    if (hd.active) {
      const foot = hdPoint(town.me.x, town.me.y)
      const chest = hdPoint(town.me.x, town.me.y, hd.frame.me.height * .56)
      return { x: chest.x, y: chest.y, foot: foot.y, chest: chest.y }
    }
    const foot = town.me.y * TS + 9
    return { x: town.me.x * TS, y: foot - 21, foot, chest: foot - Looks.height(state.look,net.hero25 && state.look25) * 0.56 }
  }
  const fxTownOn = () => state.nav === 'town' && !!town.cv && town.cv.isConnected
  function fxFieldSkill(skill, r) {   // 野外施展攻伐功法；回傳打中目標的時間（毫秒）
    if (!fxTownOn()) return 0
    SkillFX.callout('world', fxMe, skill.name)
    return SkillFX.strike('world', skill, fxMe, { x: r.mx * TS, y: r.my * TS + mobImpact(town.mobs[r.mi]) }, { owner: net.name })
  }
  function fxSkillCast(skill, r, before) {   // 野外以外施展成功：回合制的攻伐功法、各處的回復／靈力／增益功法
    if (fxTownOn()) SkillFX.act(net.name,'cast',roAttackSkill(skill) && r.fxAt ? {x:r.fxAt.tx,y:r.fxAt.ty} : null)
    const beats = fxTownOn() && fieldEffects.play(skill,r.fxAt,r.hits || [])
    if (R.skillV2() && r.hits?.length) {
      roShowHits(r.hits, town.map, skill, null, null, beats || 0, false, r)
      roResBar()
    }
    const dmg = skill.effects.some((e) => e.t === 'dmg')
    const me = '#infoBody .combatant .avatar', mon = '#infoBody .combatant .monster-icon'
    if (dmg) {
      if (state.battle) {
        SkillFX.callout('screen', me, skill.name)
        const hit = SkillFX.strike('screen', skill, me, mon)
        fxBattleNumbers(r, skill, hit)
      }
      return
    }
    const world = fxTownOn(), anchor = world ? fxMe : state.battle && document.querySelector(me) ? me : '#game-screen .who .avatar'
    const layer = world ? 'world' : 'screen'
    const hp = r.state?.hp - before.hp, mp = r.state?.mp - before.mp + roCost(skill)
    if (hp > 0 && skill.effects.some(e => e.t === 'heal')) SkillFX.number(layer, anchor, hp, 3)
    // 成功操作的版本會增加兩次。若夾有其他更新或超過戰報回靈量，就略過。
    const consecutive = before.v == null || r.state?.v == null || r.state.v === before.v + 2
    const reported = r.logs?.find(([line]) => line.startsWith(R.skillV2() ? '施展「' : '施展「' + skill.name + '」'))?.[0].match(/靈力 \+(\d+)/)
    if (consecutive && (!reported || mp <= Number(reported[1])) && mp > 0 && Number.isSafeInteger(skill.cost) && skill.effects.some(e => e.t === 'mp')) SkillFX.number(layer, anchor, mp, 4)
    if (r.state?.battle) fxBattleNumbers(r, skill, 0)
    if (world) { SkillFX.callout('world', fxMe, skill.name); if (!beats) SkillFX.selfCast('world', skill, fxMe); return }
    const at = anchor
    SkillFX.callout('screen', { sel: at, dy: at === me ? 0 : 70 }, skill.name); SkillFX.selfCast('screen', skill, at)
  }
  // 戰報最新在前，只讀本回合反擊、靈寵之後的第一筆玩家紀錄
  function fxBattleNumbers(r, skill, hit) {
    const log = r.state?.battle?.log
    if (!log?.length) return
    const counter = log[0].match(/反擊，你受到 (\d+) 點傷害。$/)
    let i = counter ? 1 : 0
    if (log[i]?.startsWith('靈寵「')) i++
    const line = log[i] || ''
    if (!line.startsWith(!skill ? '你攻擊「' : R.skillV2() ? '你施展「' : '你施展「' + skill.name + '」')) return
    const dealt = line.match(/，造成 (\d+) 點傷害。$/)
    if (dealt) SkillFX.number('screen', '#infoBody .combatant .monster-icon', Number(dealt[1]), skill ? 1 : 0, hit)
    if (counter) SkillFX.number('screen', '#infoBody .combatant .avatar', Number(counter[1]), 2, hit + 250)
  }
  function fxBattleHit(hp0, r) {   // 回合制普攻：掌擊，被反擊時頭像閃紅
    const me = '#infoBody .combatant .avatar', hit = SkillFX.strike('screen', null, me, '#infoBody .combatant .monster-icon')
    fxBattleNumbers(r, null, hit)
    if (state.hp < hp0) setTimeout(() => SkillFX.hurt('screen', me), hit + 250)
  }
  function fxBossHit(skill, r) {   // 魔蛟：從魔蛟卡片下方出招
    const boss = '#infoBody .monster-icon'
    if (skill) SkillFX.callout('screen', { sel: boss, dy: 110 }, skill.name)
    const hit = SkillFX.strike('screen', skill, { sel: boss, dy: 150 }, boss)
    SkillFX.number('screen', boss, r.dmg, skill ? 1 : 0, hit)
    const counter = r.bossLog?.[1]?.match(/你受到 (\d+) 點傷害/)
    if (counter) SkillFX.number('screen', '#game-screen .who .avatar', Number(counter[1]), 2, hit + 250)
  }

  /* ---------- 【試煉塔】九層試煉：進度由伺服器保存；擊敗該層 BOSS（BOSS 未設定的樓層為試煉石碑）才能挑戰下一層 ---------- */
  net.tower = null
  const towerBgImgs = {}
  function townDrawMapBg(ctx, m) {   // 有整張背景圖的地圖（試煉塔樓層）：直接貼圖，沒有就回傳 false 改畫地磚
    if (!m.bg) return false
    let im = towerBgImgs[m.bg]
    if (!im) { im = towerBgImgs[m.bg] = new Image(); im.onload = () => { if (town.cv && town.map === m) townDraw() }; im.src = m.bg }
    if (!(im.complete && im.naturalWidth > 0)) return false
    ctx.drawImage(im, 0, 0, m.w * TS, m.h * TS)
    return true
  }
  async function loadTower() {
    const r = await api('tower', {})
    if (r && r.ok) { net.tower = r; if (infoView() === 'tower') renderInfo() }
    else if (r && r.error) addLog(r.error, 'danger')
  }
  function towerUpdate(d) {   // 伺服器通知：通關
    net.tower = d
    if (d.justCleared) {
      const last = d.justCleared >= d.floors.length
      addLog(`🏯 通關試煉塔第 ${d.justCleared} 層！${last ? '九層全數通關，可喜可賀！' : `第 ${d.justCleared + 1} 層已開啟。`}`, 'gold')
      if (town.curMap !== 'town') townFloat(town.me.x, town.me.y - 1, `第 ${d.justCleared} 層通關！`, '#ffd966')
    }
    if (infoView() === 'tower') renderInfo()
  }
  async function towerClearStone() {   // 觸碰試煉石碑（BOSS 未設定時的暫代通關方式）
    const r = await api('tower/clear', {})
    if (!r.ok) return addLog(r.error || '無法通關', 'danger')
    net.tower = r
    if (r.already) addLog('這一層你已經通關過了。', 'normal')
  }
  function renderTower() {
    const t = net.tower
    if (!t) { loadTower(); return '<p class="xs muted">正在感應試煉塔…</p>' }
    const cards = t.floors.slice().reverse().map((f) => {
      const cleared = f.floor <= t.best, open = f.floor <= t.best + 1
      const status = cleared ? '<span class="xs" style="color:var(--primary);white-space:nowrap">已通關</span>'
        : open ? '<span class="xs" style="color:var(--accent);white-space:nowrap">可挑戰</span>'
        : `<span class="xs muted">需通關第 ${f.floor - 1} 層</span>`
      return `
        <li class="card" style="${open ? '' : 'opacity:.55'}">
          <div class="row tower-head">
            <div class="col"><span class="bold">第${NUM[f.floor - 1] || f.floor}層 · ${esc(f.realm)}</span>
              <span class="xs muted" style="margin-top:4px">守關：${f.boss ? esc(f.boss) : 'BOSS 尚未降臨（暫以試煉石碑代替，觸碰即通關）'}</span>${f.advice ? `<span class="xs" style="margin-top:2px;color:var(--accent)">建議：${esc(f.advice)}</span>` : ''}</div>
            ${status}
          </div>
          <div class="actions" style="justify-content:flex-start;margin-top:8px">
            <button type="button" class="small-btn" data-tower-enter="${f.id}" ${open ? '' : 'disabled'}>${cleared ? '再次挑戰' : '進入'}</button>
          </div>
        </li>`
    }).join('')
    return `
      <p class="xs muted" style="line-height:1.7;margin-bottom:10px">試煉塔共 ${t.floors.length} 層，每層一隻守關 BOSS。目前通關至第 <span class="bold" style="color:var(--accent)">${t.best}</span> 層；擊敗該層 BOSS 才能挑戰下一層。每次挑戰限時 10 分鐘，同一層人越多 BOSS 血量越高（每多一人 +60%）。氣血歸零或時間到會被送回主城，進度不會消失。</p>
      <ul class="stack">${cards}</ul>`
  }
  /* ---------- 【試煉塔 BOSS】像素 BOSS、技能預警圈、技能動畫 BOSS_V2 ----------
   * 伺服器事件：bcast＝BOSS 開始施法（在地上畫紅色預警範圍、BOSS 蓄力發紅光、頭上浮出招式名）
   *             bfx  ＝技能生效（播放技能特效；傷害由伺服器另外以 hit 事件送來）
   * 動作圖依樓層載入，舊圖共用作為備援。高度、陰影半徑與點擊半寬均為世界像素。 */
  const tbArt = [
    { id: 'ghostking', scale: .62, height: 137, shadow: 39, radius: 54 },
    { id: 'lavageneral', scale: .64, height: 132, shadow: 45, radius: 59 },
    { id: 'demonlord', scale: .70, height: 132, shadow: 44, radius: 60 },
    { id: 'icespirit', scale: .65, height: 135, shadow: 38, radius: 54 },
    { id: 'treespirit', scale: .62, height: 134, shadow: 49, radius: 63 },
    { id: 'tigerking', scale: .64, height: 134, shadow: 47, radius: 62 },
    { id: 'seadragon', scale: .62, height: 138, shadow: 41, radius: 55 },
    { id: 'heavengeneral', scale: .62, height: 134, shadow: 44, radius: 57 },
    { id: 'thunderroc', scale: .63, height: 141, shadow: 42, radius: 59 }
  ]
  const towerBossImg = new Image()
  towerBossImg.src = './img/tower/bosses.png'
  const tb = { st: {}, warns: [], waves: [], last: null, tint: null, left: null, leftAt: 0, leftMap: null }
  const tbSkill = (fx, mult) => ({ id: 'tb', name: '', element: fx || '', effects: [{ t: 'dmg', mult: mult || 2 }], grade: 'advanced' })
  const tbPx = (p) => ({ x: p.x * TS, y: p.y * TS })
  function tbState(i) {
    if (tb.group !== town.mobs) {
      tb.group = town.mobs
      tb.st = {}; tb.last = null
    }
    let s = tb.st[i]
    if (!s) s = tb.st[i] = { x: null, y: null, mv: -Infinity, flip: true, hp: null, hurt: -Infinity, wind: 0, guard: 0, max: 0 }
    return s
  }
  function towerBossMax(d) {   // 伺服器每秒同步：BOSS 目前的血量上限（依人數）與剩餘時間
    if (!town.map || d.m !== town.curMap) return
    tbState(d.i).max = d.max
    tb.left = d.left; tb.leftAt = performance.now(); tb.leftMap = d.m
  }
  // 等手機介面完成排版，再快取兩側框的位置（畫面像素）。
  let towerHud
  function cacheTowerHud() {
    towerHud = null
    if (!townPhone()) return
    requestAnimationFrame(() => {
      if (!townPhone()) return
      const status = town.wrap.querySelector('#phTL').getBoundingClientRect()
      const map = town.wrap.querySelector('#phTR').getBoundingClientRect()
      towerHud = { status, map }
      if (towerSpace) towerSpace.sheet.cssRules[0].style.top = status.bottom + 'px'
    })
  }
  window.addEventListener('phoneui', cacheTowerHud)
  window.addEventListener('resize', cacheTowerHud)

  // 方向牌會避開任務欄，將倒數區納入任務欄的透明上邊框。
  let towerSpace
  // 畫面上方是否有倒數（試煉塔的 10 分鐘倒數，或渡劫的雷劫條）
  const towerTimerShown = () => !!town.map?.trib || !!(town.map?.tower && tb.left != null && tb.leftMap === town.curMap)
  function reserveTowerSpace() {
    if (towerSpace || !towerHud || !towerTimerShown()) return
    const style = towerSpace = document.createElement('style')
    style.textContent = `#townWrap.orpg.phoneUi #phTask.phoneSlot {
      display:block; box-sizing:content-box; top:${towerHud.status.bottom}px; border-top:30px solid transparent;
      background-clip:padding-box; min-width:130px;
    }`
    document.head.appendChild(style)
    requestAnimationFrame(function checkTowerSpace() {
      if (townPhone() && towerTimerShown())
        return requestAnimationFrame(checkTowerSpace)
      style.remove()
      towerSpace = null
    })
  }
  function towerDrawTimer(ctx, W) {   // 試煉塔的 10 分鐘倒數
    if (tb.left == null || tb.leftMap !== town.curMap) return
    const left = Math.max(0, Math.ceil(tb.left - (performance.now() - tb.leftAt) / 1000))
    const txt = `⏳ 剩餘 ${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`
    const kind = left > 60 ? 'wood' : Math.floor(performance.now() / 400) % 2 ? 'flash' : 'target'
    if (townPhone()) {
      if (!towerHud) return
      const timer = tagImage(txt, kind, 13, 14, 22, true)
      const { left, bottom } = towerHud.status
      tagDraw(ctx, timer, left + timer.w / 2, bottom + 4 + timer.h / 2)
    } else tagDraw(ctx, tagImage(txt, kind, 15, 24, 26, true), W / 2, 19)
  }
  function tbBossTop(i) {
    const o = town.mobs[i] || tb.last
    const art = o && o.bossArt
    return o ? { x: o.x * TS, y: o.y * TS - (art ? art.height : 46) } : { x: 0, y: 0 }
  }
  function tbFacePlayer(o, s, now) {
    if (now < s.turnAt) return
    let nearest = town.me, dist = Math.hypot(nearest.x - o.x, nearest.y - o.y)
    for (const name in town.players) {
      if (name === net.name) continue
      const p = town.players[name], d = Math.hypot(p.x - o.x, p.y - o.y)
      if (d < dist) { nearest = p; dist = d }
    }
    const dx = nearest.x - o.x
    if (Math.abs(dx) > .25 && s.flip !== (dx < 0)) {
      s.flip = dx < 0
      s.turnAt = now + 500
    }
  }
  function tbPose(s, now, moving, wind) {
    // 出招優先於下一次蓄力，每次生效都重新計時。
    const elapsed = now - s.fxAt
    if (elapsed < 400) {
      s.row = 2
      s.frame = elapsed < 250 ? 2 : 3
    } else if (wind) {
      s.row = 2
      s.frame = now < (s.windStart + s.wind) / 2 ? 0 : 1
    } else {
      s.row = moving ? 1 : 0
      s.frame = Math.floor(now * (moving ? 7 : 5) / 1000) % 4
    }
  }
  function towerBossDraw(ctx, o, ty, isTarget) {
    const now = performance.now(), s = tbState(o.i), config = tbArt[ty.sprite || 0]
    if (config && tb.config !== config) {
      tb.config = config
      tb.img = new Image()
      tb.img.src = '/hd2d/art/boss-' + config.id + '.png'
    }
    const art = o.bossArt = config && tb.img.complete && tb.img.naturalWidth === 1280 && tb.img.naturalHeight === 768 ? config : null
    if (!art && !(towerBossImg.complete && towerBossImg.naturalWidth)) return false
    if (s.x != null && Math.hypot(o.x - s.x, o.y - s.y) > 0.004) { s.mv = now; if (Math.abs(o.x - s.x) > 0.002) s.flip = o.x < s.x }
    if (s.hp != null && o.hp < s.hp) s.hurt = now
    if (art && s.hp != null && o.hp > s.hp) SkillFX.number('world', tbBossTop(o.i), o.hp - s.hp, 3)
    s.x = o.x; s.y = o.y; s.hp = o.hp; tb.last = o
    const px = o.x * TS, py = o.y * TS, moving = now - s.mv < 160, wind = s.wind > now, hurt = now - s.hurt < 140
    const maxHp = s.max || ty.hp, rage = o.hp <= maxHp * 0.2
    if (art && !moving) tbFacePlayer(o, s, now)
    if (art) tbPose(s, now, moving, wind)
    else { s.frame = Math.floor(now / 240) % 4; s.row = ty.sprite || 0 }
    o.bossPose = s
    const bob = !art && moving ? -Math.abs(Math.sin(now / 110)) * 4 : 0
    const tilt = !art && moving ? Math.sin(now / 110) * .06 : 0
    const sc = wind ? 1 + (art ? .025 : .07) * Math.sin(now / 60) : 1
    const h = art ? art.height : 96, radius = art ? art.shadow : 32
    const mid = py + 8 - h / 2, glow = h * .67
    ctx.save()
    ctx.fillStyle = 'rgba(0,0,0,.32)'; ctx.beginPath(); ctx.ellipse(px, py + 8, radius, radius * .28, 0, 0, Math.PI * 2); ctx.fill()
    if (isTarget) {
      ctx.strokeStyle = 'rgba(255,220,120,.9)'; ctx.lineWidth = 2
      ctx.beginPath(); ctx.ellipse(px, py + 8, radius + 7, radius * .38, 0, 0, Math.PI * 2); ctx.stroke()
    }
    if (rage) {
      const g = ctx.createRadialGradient(px, mid, 4, px, mid, glow)
      g.addColorStop(0, 'rgba(255,40,40,' + (.29 + .1 * Math.sin(now / 120)) + ')')
      g.addColorStop(1, 'rgba(255,40,40,0)')
      ctx.fillStyle = g; ctx.fillRect(px - glow, mid - glow, glow * 2, glow * 2)
    }
    const w = art ? 320 : 48, fh = art ? 256 : 48
    let src = art ? tb.img : towerBossImg, sx = s.frame * w, sy = s.row * fh
    if (hurt) {
      if (!tb.tint) {
        const c = document.createElement('canvas')
        c.width = 320; c.height = 256
        tb.tint = c.getContext('2d')
      }
      const g = tb.tint
      g.clearRect(0, 0, w, fh); g.drawImage(src, sx, sy, w, fh, 0, 0, w, fh)
      g.globalCompositeOperation = 'source-atop'; g.fillStyle = 'rgba(255,60,60,.38)'
      g.fillRect(0, 0, w, fh); g.globalCompositeOperation = 'source-over'
      src = g.canvas; sx = 0; sy = 0
    }
    ctx.translate(px + (hurt ? Math.sin(now / 18) * 2 : 0), py + 8 + bob)
    if (tilt) ctx.rotate(tilt)
    if (wind || rage) { ctx.shadowColor = 'rgba(255,55,55,.8)'; ctx.shadowBlur = wind ? 18 : 10 }
    tbDrawCell(ctx, art, s.flip, src, sx, sy, sc)
    ctx.restore()
    if (s.guard > now) {
      ctx.save(); ctx.globalAlpha = .35 + .2 * Math.sin(now / 90); ctx.strokeStyle = '#ffe08a'; ctx.lineWidth = 3
      ctx.beginPath(); ctx.ellipse(px, mid, h * .55, h * .6, 0, 0, Math.PI * 2); ctx.stroke()
      ctx.globalAlpha = .1; ctx.fillStyle = '#ffe08a'; ctx.fill(); ctx.restore()
    }
    const label = tagImage(ty.name + (rage ? '・狂暴' : ''), isTarget || rage ? 'target' : 'wood', 13, 12, 18, true)
    const width = art ? 116 : 96, half = Math.max(label.w, width) / 2 + 3
    const cam = town.cam, z = cam.zoom, right = cam.x + town.vw / z
    const phone = townPhone()
    const top = cam.y + (phone ? townSafe.t + 8 : 37) / z + label.h / 2
    let x = px, y = py - h - 18
    // 手機貼頂時仍對準頭部，只有碰到兩側介面才往內移。
    if (phone) {
      y = Math.max(y, top)
      if (towerHud) {
        const { status, map } = towerHud
        const edge = (y - label.h / 2 - cam.y) * z
        if (edge < status.bottom) x = Math.max(x, cam.x + status.right / z + half)
        if (edge < map.bottom) x = Math.min(x, cam.x + map.left / z - half)
      }
    } else if (y < top) {
      y = top
      x += (px < (cam.x + right) / 2 ? 1 : -1) * (half + (art ? art.radius : 48) + 6)
    }
    x = Math.max(cam.x + half, Math.min(right - half, x))
    if (o.roFx) roDrawStatus(ctx, o, x, y - label.h / 2 - 23)
    townHealth(ctx, x, y + label.h / 2 + 2, width, 8, Math.max(0, Math.min(1, o.hp / maxHp)), rage ? '#ff3030' : '#e0533d')
    tagDraw(ctx, label, x, y)
    return true
  }
  function tbDrawCell(ctx, art, flip, src, sx, sy, pulse) {
    const scale = pulse * (art ? art.scale : 2)
    ctx.scale((art ? !flip : flip) ? -scale : scale, scale)
    ctx.imageSmoothingEnabled = !!art
    if (art) ctx.drawImage(src, sx, sy, 320, 256, -160, -236, 320, 256)
    else ctx.drawImage(src, sx, sy, 48, 48, -24, -48, 48, 48)
  }
  function tbFade(o) {
    const s = o.bossPose
    if (!s) return
    const art = o.bossArt
    tb.fallen = { group: town.mobs, o, art, src: art ? tb.img : towerBossImg, start: performance.now(),
      sx: s.frame * (art ? 320 : 48), sy: s.row * (art ? 256 : 48), flip: s.flip }
    delete tb.st[o.i]
  }
  function towerDrawWarn(ctx) {   // 地上的紅色預警範圍（畫在角色底下）
    if (townPhone()) reserveTowerSpace()
    const now = performance.now()
    const f = tb.fallen
    if (f) {
      const alpha = 1 - (now - f.start) / 600
      if (alpha <= 0 || f.group !== town.mobs) tb.fallen = null
      else {
        ctx.save(); ctx.globalAlpha *= alpha; ctx.translate(f.o.x * TS, f.o.y * TS + 8)
        tbDrawCell(ctx, f.art, f.flip, f.src, f.sx, f.sy, 1)
        ctx.restore()
      }
    }
    tb.warns = tb.warns.filter((w) => now < w.end)
    for (const w of tb.warns) {
      const k = Math.max(0, Math.min(1, (now - w.start) / (w.end - w.start)))
      ctx.save()
      for (const a of w.at) {
        const x = a.x * TS, y = a.y * TS, r = a.r * TS, sq = w.circle ? 1 : 0.6   // 【渡劫】伺服器用圓形判定，畫正圓才準
        ctx.globalAlpha = 0.18; ctx.fillStyle = w.rage ? '#ff1a1a' : '#ff3b3b'
        ctx.beginPath(); ctx.ellipse(x, y, r, r * sq, 0, 0, Math.PI * 2); ctx.fill()          // 整個範圍
        ctx.globalAlpha = 0.3 + 0.25 * k
        ctx.beginPath(); ctx.ellipse(x, y, r * k, r * k * sq, 0, 0, Math.PI * 2); ctx.fill()  // 由內往外填滿 = 還剩多久生效
        ctx.globalAlpha = 0.95; ctx.strokeStyle = w.rage ? '#ff2a2a' : '#ff5a5a'; ctx.lineWidth = w.rage ? 4 : 3
        ctx.setLineDash([10, 6]); ctx.lineDashOffset = -now / 40
        ctx.beginPath(); ctx.ellipse(x, y, r, r * sq, 0, 0, Math.PI * 2); ctx.stroke(); ctx.setLineDash([])
      }
      if (w.line) {
        const L = w.line, x1 = L.x1 * TS, y1 = L.y1 * TS, x2 = L.x2 * TS, y2 = L.y2 * TS, ww = L.w * TS * 2
        ctx.lineCap = 'round'
        ctx.globalAlpha = 0.22; ctx.strokeStyle = '#ff3b3b'; ctx.lineWidth = ww; ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke()
        ctx.globalAlpha = 0.35 + 0.25 * k; ctx.lineWidth = ww * k; ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke()
        ctx.globalAlpha = 0.9; ctx.strokeStyle = '#ff6a6a'; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x1 + (x2 - x1) * k, y1 + (y2 - y1) * k); ctx.stroke()
      }
      ctx.restore()
    }
    tb.waves = tb.waves.filter((w) => now < w.end)
    for (const w of tb.waves) {   // 技能命中瞬間的衝擊波
      if (now < w.start) continue   // 還沒到出現時間
      const k = (now - w.start) / (w.end - w.start), r = Math.max(0, w.r * TS * (0.3 + 0.9 * k))
      ctx.save(); ctx.globalAlpha = 1 - k; ctx.strokeStyle = w.c; ctx.lineWidth = 6 * (1 - k) + 1
      ctx.beginPath(); ctx.ellipse(w.x * TS, w.y * TS, r, r * 0.6, 0, 0, Math.PI * 2); ctx.stroke(); ctx.restore()
    }
  }
  const TB_WAVE = { 火: '#ff8a3c', 岩: '#c99a5b', 土: '#c99a5b', 冰: '#bdf0ff', 水: '#6fd3f5', 潮: '#6fd3f5', 雷: '#fff27a', 光: '#fff6c8', 聖: '#ffe08a', 金: '#ffe08a', 木: '#8fe36a', 藤: '#8fe36a', 花: '#ffb3d1', 毒: '#9be04a', 風: '#c8f7e8', 刀: '#ffffff', 刃: '#ffffff', 血: '#ff5a5a' }
  function towerBossCast(d) {   // BOSS 開始施法
    if (!town.map || d.m !== town.curMap) return
    if (d.i === -1 || town.map.trib) return tribCast(d)   // 【渡劫】場上沒有 BOSS（i = -1）
    const now = performance.now(), s = tbState(d.i)
    s.windStart = now
    s.wind = now + d.dur
    if (d.at.length || d.line) tb.warns.push({ start: now, end: now + d.dur, at: d.at, line: d.line, rage: d.rage })
    SkillFX.callout('world', () => { const p = tbBossTop(d.i); return { x: p.x, y: p.y - (town.mobs[d.i]?.bossArt ? 38 : 70) } }, d.name, d.rage ? '#ff4a3a' : '#ff9a8a')
    if (d.rage) { SkillFX.shake(4, 500); addLog(`⚠ BOSS 施展殘血技「${d.name}」！快離開紅圈！`, 'danger') }
  }
  function towerBossFx(d) {   // 技能生效
    if (!town.map || d.m !== town.curMap) return
    if (d.i === -1 || town.map.trib) return tribFx(d)   // 【渡劫】落雷
    const s = tbState(d.i), boss = () => tbBossTop(d.i), sk = tbSkill(d.fx, d.rage ? 3 : 2), sc = d.rage ? 2 : 1.6
    const pt = (a) => ({ x: a.x * TS, y: a.y * TS - 8 })
    const wc = TB_WAVE[d.fx] || '#c08aff', t0 = performance.now()
    s.fxAt = t0
    s.wind = 0
    for (const a of d.at || []) tb.waves.push({ x: a.x, y: a.y, r: a.r, c: wc, start: t0 + (d.kind === 'nova' ? 0 : 320), end: t0 + (d.kind === 'nova' ? 700 : 900) })
    switch (d.kind) {
      case 'bolt': case 'rain': d.at.forEach((a, j) => setTimeout(() => SkillFX.strike('world', sk, boss, pt(a), { scale: sc, art: d.kind === 'rain' || d.at.length > 1 ? 1 : sc }), j * 60)); break
      case 'aoe': { const a = d.at[0]; SkillFX.strike('world', sk, boss, pt(a), { scale: sc * 1.2 }); for (const k of [0, 2.1, 4.2]) SkillFX.strike('world', sk, boss, { x: a.x * TS + Math.cos(k) * a.r * TS * 0.6, y: a.y * TS + Math.sin(k) * a.r * TS * 0.35 - 8 }, { scale: sc, art: 1 }); break }
      case 'nova': { const a = d.at[0], n = d.rage ? 12 : 8; for (let j = 0; j < n; j++) { const k = j / n * Math.PI * 2; SkillFX.strike('world', sk, () => ({ x: a.x * TS, y: a.y * TS - 20 }), { x: a.x * TS + Math.cos(k) * a.r * TS, y: a.y * TS + Math.sin(k) * a.r * TS * 0.6 }, { scale: sc, art: 1 }) } SkillFX.shake(d.rage ? 6 : 3, 300); break }
      case 'line': SkillFX.strike('world', tbSkill('光', 3), boss, tbPx(d.line ? { x: d.line.x2, y: d.line.y2 } : d.to), { scale: 2 }); if (d.fx !== '光') SkillFX.strike('world', sk, boss, tbPx(d.to || { x: d.line.x2, y: d.line.y2 }), { scale: sc }); break
      case 'dash': { const a = d.at[0]; SkillFX.strike('world', tbSkill(d.fx || '刀', 3), { x: a.x * TS - 30, y: a.y * TS - 60 }, pt(a), { scale: sc }); SkillFX.shake(3, 250); break }
    }
    if (d.heal) SkillFX.selfCast('world', { id: 'tb', name: '', element: '木', effects: [{ t: 'heal', pct: d.heal }], grade: 'advanced' }, () => { const p = boss(); return { x: p.x, y: p.y + 20 } }, { scale: 2.2 })
    if (d.guard) { s.guard = performance.now() + d.guard * 1000; SkillFX.selfCast('world', { id: 'tb', name: '', element: '土', effects: [{ t: 'buff', stat: 'def', value: 0.5, sec: d.guard }], grade: 'advanced' }, () => { const p = boss(); return { x: p.x, y: p.y + 20 } }, { scale: 2.4 }) }
  }
  function towerBossDeath() {   // BOSS 倒下：爆散特效
    if (!tb.last || tb.group !== town.mobs) return
    const p = { x: tb.last.x * TS, y: tb.last.y * TS - 40 }
    for (let j = 0; j < 10; j++) { const k = j / 10 * Math.PI * 2; SkillFX.strike('world', tbSkill('光', 3), p, { x: p.x + Math.cos(k) * 70, y: p.y + Math.sin(k) * 45 }, { scale: 1.6, art: 1 }) }
    SkillFX.shake(6, 400)
    tb.st = {}; tb.warns = []
  }

  /* ---------- 【渡劫】渡劫台：雷劫倒數條、暗色雷雨氛圍、落雷特效、成功／失敗大字 ----------
   * 伺服器事件：bcast（i = -1）＝落雷預警紅圈；bfx（i = -1）＝落雷；hit＝被擊中；trib＝每秒倒數，結束時 { done, ok }
   * 結束時伺服器先送 defeat 把人送回主城（沿用 fieldDefeat），再送 trib { done:true, ok }。
   * net.js 目前沒有註冊 'trib' 事件，這裡自己掛到 SSE 連線上（重連後 net.es 會換新，所以定時檢查）。 */
  const trib = { left: null, leftAt: 0, wave: 0, waves: 0, hits: 0, bolts: [], flashAt: -Infinity, nextFlash: 0, banner: null, busy: false, doneAt: 0 }
  const tribReduce = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : { matches: false }
  function tribHook() {   // 把 'trib' 事件掛到目前的串流連線（每條連線只掛一次）
    const es = net.es
    if (!es || es.__tribHooked) return
    es.__tribHooked = true
    for (const type of ['skillfx','zone']) es.addEventListener(type,e => {
      if (es !== net.es) return
      try {
        const data = JSON.parse(e.data)
        if (type === 'zone') fieldEffects.zone(data)
        else fieldEffects.receive(data)
      } catch (err) {}
    })
    es.addEventListener('trib', (e) => { try { tribUpdate(JSON.parse(e.data)) } catch (err) {} })
  }
  setInterval(tribHook, 1000)
  function tribConfirm(message) {   // 沿用面板確認框（wood 對話框）的樣式，標題固定為「渡劫」
    const dialog = document.createElement('dialog')
    if (!dialog.showModal) return Promise.resolve(window.confirm(message))
    dialog.className = 'wood'
    dialog.setAttribute('aria-label', message)
    dialog.innerHTML = '<h2>⚡ 渡劫</h2><p style="line-height:1.8"></p><form method="dialog" class="actions"><button value="ok" class="btn-gold" autofocus>確定</button><button value="cancel">取消</button></form>'
    dialog.querySelector('p').textContent = message
    dialog.addEventListener('keydown', e => e.stopPropagation())   // 對話框開著時不觸發遊戲快捷鍵
    document.body.appendChild(dialog)
    town.resetStick?.(); town.keys = {}; town.pad = {}   // 停下移動，避免確認時角色還在走
    return new Promise(resolve => {
      dialog.onclose = () => { dialog.remove(); resolve(dialog.returnValue === 'ok') }
      dialog.showModal()
    })
  }
  async function tribEnter() {   // 介面部「渡劫」按鈕呼叫
    if (!isOnline()) return addLog('需要登入連線才能渡劫。', 'danger')
    if (town.curMap === 'trib') return roTip('你正在渡劫中')
    if (trib.busy) return
    const list = R.TRIB || [], def = list[Math.min(list.length - 1, Math.max(0, state.realm || 0))]
    const secs = def ? def.secs : '?'
    trib.busy = true
    try {
      if (!await tribConfirm(`渡劫需撐過 ${secs} 秒天雷。地上出現紅圈時要立刻離開；被擊中會扣大量氣血，可以服用丹藥。氣血歸零或中途離開都算失敗，會損失一半修為。準備好了嗎？`)) return
      tribHook()
      gatherStop()
      const r = await api('trib/start', {})
      if (r.state) applyServerState(r.state)
      for (const [t, tone] of r.logs || []) addLog(t, tone)
      if (!r.ok) { addLog(r.error || '無法渡劫。', 'danger'); return renderInfo() }
      roReset()
      const m = r.mapInfo
      town.map = m; town.curMap = m.id || 'trib'; town.players = {}; town.mobs = {}; town.fx = []; town.inited = true
      town.me.x = r.x; town.me.y = r.y; town.me.f = 'u'; town.lastSent = ''; town.barSig = ''; town.near = undefined; town.path = null; town.target = null
      town.big = true; state.lastNav = state.nav; state.nav = 'town'; state.townPanel = null; town.panelNpc = null
      tb.warns = []; tb.waves = []
      Object.assign(trib, { left: r.secs, leftAt: performance.now(), wave: 0, waves: 0, hits: 0, bolts: [], banner: null, nextFlash: performance.now() + 2000 })
      addLog(`⚡ 踏上「${m.name || '渡劫台'}」，天雷滾滾而來！撐過 ${r.secs} 秒即可突破。`, 'gold')
      renderNav(); renderInfo()
    } finally { trib.busy = false }
  }
  async function tribQuit() {   // 渡劫中按回城（B）：確認後放棄，算失敗
    if (trib.busy) return
    trib.busy = true
    try {
      if (!await tribConfirm('現在離開等於放棄渡劫（算失敗），確定嗎？')) return
      if (town.curMap !== 'trib') return
      const r = await api('trib/quit', {})
      if (!r.ok) addLog(r.error || '無法放棄渡劫。', 'danger')   // 成功時伺服器會送 defeat 把人送回主城
    } finally { trib.busy = false }
  }
  function tribUpdate(d) {   // 伺服器 'trib' 事件
    if (d.done) {
      const now = performance.now()
      if (now - trib.doneAt < 1500) return   // 同一次結束只處理一次（避免重複註冊時跑兩遍）
      trib.doneAt = now
      trib.left = null; trib.bolts = []; tb.warns = []; tb.waves = []
      trib.banner = { ok: !!d.ok, start: now }
      if (d.ok) SkillFX.shake(3, 300)
      return
    }
    trib.left = d.left; trib.leftAt = performance.now()
    trib.wave = d.wave; trib.waves = d.waves; trib.hits = d.hits
  }
  function tribCast(d) {   // 落雷預警：地上畫紅圈（正圓，與伺服器判定一致）
    const now = performance.now()
    if (d.at && d.at.length) tb.warns.push({ start: now, end: now + d.dur, at: d.at, rage: d.rage, circle: true })
    if (d.kind === 'aoe' && d.name) SkillFX.callout('world', () => ({ x: town.me.x * TS, y: town.me.y * TS - 78 }), d.name, d.rage ? '#ff4a3a' : '#d6c4ff')
    if (d.rage && d.kind === 'aoe') SkillFX.shake(2, 300)
  }
  function tribFx(d) {   // 落雷：每個圈各一道從天而降的閃電＋地面衝擊光圈
    const t0 = performance.now()
    for (const [j, a] of (d.at || []).entries()) trib.bolts.push(tribBolt(a, t0 + j * 45))
    SkillFX.shake(d.kind === 'aoe' ? 3 : 1.5, 180)
  }
  function tribBolt(a, start) {   // 預先算好鋸齒折線與分岔，整段動畫形狀不跳動
    const bx = a.x * TS, by = a.y * TS, height = 9 * TS, n = 10
    const topX = bx + (Math.random() - 0.5) * 40
    const pts = [{ x: topX, y: by - height }]
    for (let i = 1; i < n; i++) {
      const e = i / n, jit = 18 * (1 - e * 0.6)
      pts.push({ x: topX + (bx - topX) * e + (Math.random() - 0.5) * 2 * jit, y: by - height * (1 - e) })
    }
    pts.push({ x: bx, y: by })
    const forks = []
    for (let f = 0; f < 2; f++) {   // 兩條小分岔，往斜下方延伸
      const at = 2 + Math.floor(Math.random() * (n - 5)), dir = Math.random() < 0.5 ? -1 : 1
      const fp = [pts[at]]
      for (let i = 1; i <= 3; i++) fp.push({ x: fp[i - 1].x + dir * (8 + Math.random() * 12), y: fp[i - 1].y + 14 + Math.random() * 10 })
      forks.push(fp)
    }
    return { x: bx, y: by, r: a.r * TS, start, dur: 560, pts, forks }
  }
  const TRIB_GROW = 90, TRIB_HOLD = 280   // 閃電劈到地面的時間、閃爍停留時間（毫秒）
  function tribPath(ctx, pts, count) {
    ctx.beginPath()
    for (let i = 0; i < count && i < pts.length; i++) { if (i) ctx.lineTo(pts[i].x, pts[i].y); else ctx.moveTo(pts[i].x, pts[i].y) }
    ctx.stroke()
  }
  function tribDrawGround(ctx, cx, cy, W, H) {   // 畫在地面之上、角色與紅圈之下：整體壓暗成深藍紫
    ctx.save()
    ctx.fillStyle = 'rgba(18,14,48,.38)'
    ctx.fillRect(cx - 4, cy - 4, W + 8, H + 8)
    ctx.restore()
  }
  function tribDrawBolts(ctx) {   // 世界座標：落雷與地面衝擊
    if (!trib.bolts.length) return
    const now = performance.now()
    trib.bolts = trib.bolts.filter((b) => now < b.start + b.dur)
    ctx.save()
    ctx.lineJoin = 'round'; ctx.lineCap = 'round'
    for (const b of trib.bolts) {
      const t = now - b.start
      if (t < 0) continue
      if (t >= TRIB_GROW) {   // 地面衝擊：閃電劈到後才出現
        const k = (t - TRIB_GROW) / (b.dur - TRIB_GROW)
        const gr = b.r * (0.9 + 0.3 * k)
        const g = ctx.createRadialGradient(b.x, b.y, 0, b.x, b.y, gr)
        g.addColorStop(0, `rgba(255,255,255,${0.75 * (1 - k)})`)
        g.addColorStop(0.35, `rgba(200,170,255,${0.45 * (1 - k)})`)
        g.addColorStop(1, 'rgba(140,90,255,0)')
        ctx.globalAlpha = 1; ctx.fillStyle = g
        ctx.beginPath(); ctx.arc(b.x, b.y, gr, 0, Math.PI * 2); ctx.fill()
        ctx.globalAlpha = 1 - k; ctx.strokeStyle = '#e6d8ff'; ctx.lineWidth = 5 * (1 - k) + 1
        ctx.beginPath(); ctx.arc(b.x, b.y, b.r * (0.3 + 0.9 * k), 0, Math.PI * 2); ctx.stroke()
      }
      // 閃電本體：由上往下長出，打到地面後閃爍再淡出
      const fade = TRIB_GROW + TRIB_HOLD
      if (t >= fade + 120) continue
      const count = t < TRIB_GROW ? Math.max(2, Math.ceil(b.pts.length * t / TRIB_GROW)) : b.pts.length
      const alpha = t < TRIB_GROW ? 1 : t < fade ? (Math.floor(t / 45) % 2 ? 0.6 : 1) : 1 - (t - fade) / 120
      for (const [w, col, al] of [[11, '#8a5cff', 0.35], [5, '#d9c8ff', 0.9], [2, '#ffffff', 1]]) {
        ctx.globalAlpha = alpha * al; ctx.strokeStyle = col; ctx.lineWidth = w
        tribPath(ctx, b.pts, count)
        if (t >= TRIB_GROW) { ctx.lineWidth = w * 0.5; for (const f of b.forks) tribPath(ctx, f, f.length) }
      }
    }
    ctx.restore()
  }
  function tribDrawFlash(ctx, W, H) {   // 畫面座標：每 3～5 秒一下很短的白色閃光（100 毫秒、不刺眼）
    const now = performance.now()
    if (!trib.nextFlash) trib.nextFlash = now + 3000
    if (now >= trib.nextFlash) { trib.flashAt = now; trib.nextFlash = now + 3000 + Math.random() * 2000 }
    const t = now - trib.flashAt
    if (t >= 100 || tribReduce.matches) return
    ctx.save()
    ctx.globalAlpha = 0.16 * (1 - t / 100)
    ctx.fillStyle = '#f4f0ff'
    ctx.fillRect(0, 0, W, H)
    ctx.restore()
  }
  function tribDrawBar(ctx, W) {   // 畫面上方中央的雷劫條
    const now = performance.now()
    const left = trib.left == null ? null : Math.max(0, Math.ceil(trib.left - (now - trib.leftAt) / 1000))
    const txt = `⚡ 雷劫 剩餘 ${left == null ? '—' : left} 秒｜第 ${trib.wave}／${trib.waves || '?'} 波｜被擊中 ${trib.hits} 次`
    const urgent = left != null && left <= 5, blink = urgent && Math.floor(now / 300) % 2
    const phone = townPhone(), size = phone ? 13 : 15
    ctx.save()
    ctx.font = `bold ${size}px sans-serif`
    const w = Math.ceil(ctx.measureText(txt).width) + 24, h = size + 13
    let x = W / 2, y = Math.max(19, townSafe.t + 6 + h / 2)
    if (phone) {
      if (towerHud) {   // 手機：放在左上狀態框（血條）與右上小地圖之間；放不下就放到狀態框下面
        const { status, map } = towerHud
        if (map.left - status.right - 12 >= w) { x = (status.right + map.left) / 2; y = Math.max(status.top, townSafe.t + 4) + h / 2 }
        else { x = Math.max(status.left + w / 2, Math.min(W - w / 2 - 4, W / 2)); y = status.bottom + 4 + h / 2 }
      } else y = Math.max(8, townSafe.t) + 58 + h / 2
    }
    x = Math.max(w / 2 + 4, Math.min(W - w / 2 - 4, x))
    ctx.fillStyle = urgent ? (blink ? '#b0201a' : '#5c0d12') : 'rgba(28,18,64,.88)'
    ctx.strokeStyle = urgent ? '#ffd0a0' : '#b89cff'; ctx.lineWidth = 2
    ctx.beginPath(); ctx.roundRect(Math.round(x - w / 2), Math.round(y - h / 2), w, h, h / 2); ctx.fill(); ctx.stroke()
    ctx.fillStyle = urgent ? (blink ? '#ffffff' : '#ff8a80') : '#f1eaff'
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle'
    ctx.fillText(txt, Math.round(x), Math.round(y) + 1)
    ctx.restore()
  }
  function tribDrawBanner(ctx, W, H) {   // 結束大字：成功金色、失敗灰紅，持續 2 秒
    const b = trib.banner
    if (!b) return
    const t = performance.now() - b.start
    if (t >= 2000) { trib.banner = null; return }
    const pop = t < 220 ? 0.6 + 0.4 * (t / 220) + 0.12 * Math.sin(t / 220 * Math.PI) : 1
    const alpha = t > 1600 ? 1 - (t - 1600) / 400 : Math.min(1, t / 120)
    const size = Math.round((townPhone() ? 34 : 48) * pop), x = W / 2, y = H * 0.36
    const txt = b.ok ? '渡劫成功！' : '渡劫失敗'
    ctx.save()
    ctx.globalAlpha = alpha
    if (b.ok) {   // 金色光暈
      const gr = ctx.createRadialGradient(x, y, 0, x, y, size * 3)
      gr.addColorStop(0, 'rgba(255,220,120,.45)'); gr.addColorStop(1, 'rgba(255,200,80,0)')
      ctx.fillStyle = gr; ctx.fillRect(x - size * 3, y - size * 3, size * 6, size * 6)
    }
    ctx.font = `900 ${size}px serif`
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.lineJoin = 'round'
    ctx.lineWidth = Math.max(4, size / 8)
    ctx.strokeStyle = b.ok ? '#5a2a06' : '#2a1414'
    ctx.strokeText(txt, x, y)
    if (b.ok) {
      const g = ctx.createLinearGradient(0, y - size / 2, 0, y + size / 2)
      g.addColorStop(0, '#fff6c0'); g.addColorStop(0.5, '#ffd257'); g.addColorStop(1, '#e09a1c')
      ctx.fillStyle = g; ctx.shadowColor = 'rgba(255,210,90,.9)'; ctx.shadowBlur = 18
    } else { ctx.fillStyle = '#b89a9a'; ctx.shadowColor = 'rgba(150,30,30,.8)'; ctx.shadowBlur = 12 }
    ctx.fillText(txt, x, y)
    ctx.restore()
  }
  function tribHud(ctx, m, W, H) {   // townHud 最後呼叫：雷劫條＋結束大字（大字回主城後也要顯示）
    if (m && m.trib) tribDrawBar(ctx, W)
    tribDrawBanner(ctx, W, H)
  }

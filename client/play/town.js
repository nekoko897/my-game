// 玩家設定、地圖狀態、縮放觸控、手機版切換、立體主城
  /* ---------- 玩家設定：由介面部的 window.gameSettings 提供，沒有時一律用預設值 ---------- */
  const SETTING_DEFAULTS = {
    'gfx.otherPets': true,
    'gfx.dmgNumbers': true, 'gfx.nameplates': true, 'gfx.skillFx': 'full', 'gfx.fps': 60, 'gfx.quality': 'high',
    'ctl.mode': 'auto', 'ctl.joystick': 'medium', 'ctl.dragAim': true, 'ctl.autoTarget': true, 'ctl.keys': {}
  }
  function gameSetting(key) {
    try { return window.gameSettings?.get(key) ?? SETTING_DEFAULTS[key] } catch { return SETTING_DEFAULTS[key] }
  }
  // 程式原本的按鍵。選單類的按鍵沿用 ORPG_MENU。
  const KEY_DEFAULTS = {
    up: 'w', down: 's', left: 'a', right: 'd', interact: 'e', attack: ' ', target: 'tab', chat: 'enter',
    slot1: '1', slot2: '2', slot3: '3', slot4: '4', slot5: '5', slot6: '6', slot7: '7', slot8: '8', slot9: '9'
  }
  function normKey(key) {
    const k = String(key ?? '').toLowerCase()
    return k === 'space' || k === 'spacebar' ? ' ' : k
  }
  const customKey = id => (gameSetting('ctl.keys') || {})[id]
  const originalKey = id => Object.hasOwn(KEY_DEFAULTS, id) ? KEY_DEFAULTS[id] : ORPG_MENU.find(m => m.id === id)?.key || ''
  function keyActions() {
    const list = window.gameSettings?.KEY_ACTIONS
    if (Array.isArray(list)) return list
    return [...Object.keys(KEY_DEFAULTS), ...ORPG_MENU.filter(m => m.key).map(m => m.id)].map(id => ({ id }))
  }
  const actionDefault = a => normKey(a.def ?? originalKey(a.id))
  // 查動作目前的按鍵：玩家設定 → KEY_ACTIONS 的預設 → 程式原本的按鍵
  function keyOf(actionId) {
    const custom = customKey(actionId)
    if (custom != null) return normKey(custom)
    return actionDefault(keyActions().find(a => a.id === actionId) || { id: actionId })
  }
  // 把按下的鍵換回程式原本的按鍵，快捷鍵處理不必知道介面部的動作 id。已被改走的鍵回傳空字串。
  function keyCommand(pressed) {
    const k = normKey(pressed)
    if (!window.gameSettings || k === 'escape') return k
    const actions = keyActions(), hits = actions.filter(a => keyOf(a.id) === k)
    const hit = hits.find(a => actionDefault(a) !== k) || hits[0]   // 玩家改過的優先於預設
    if (hit) return originalKey(hit.id) || actionDefault(hit)
    return actions.some(a => actionDefault(a) === k) ? '' : k
  }
  // 提示文字用：程式原本的按鍵 → 玩家目前的按鍵名稱
  function keyLabel(original) {
    const action = window.gameSettings && keyActions().find(a => (originalKey(a.id) || actionDefault(a)) === original)
    const k = action ? keyOf(action.id) : original
    if (!k || keyCommand(k) !== original) return '未設定'
    return k === ' ' ? '空白鍵' : k[0].toUpperCase() + k.slice(1)
  }
  function slotKeysLabel() {
    for (let i = 1; i <= 9; i++) if (keyLabel(String(i)) !== String(i)) return '快捷鍵'
    return '1–9'
  }
  const stickScale = () => ({ small: .8, large: 1.25 })[gameSetting('ctl.joystick')] || 1
  const fpsCapped = () => Number(gameSetting('gfx.fps')) === 30
  // 30 FPS 模式略過多餘的動畫幀，4 毫秒容許螢幕更新時間的誤差。
  function skipFrame(clock, t) {
    if (!fpsCapped()) { clock.next = 0; return false }
    if (t < (clock.next || 0) - 4) return true
    clock.next = Math.max((clock.next || 0) + 1000 / 30, t)
    return false
  }
  window.addEventListener('settingschange', ({ detail }) => {
    const key = detail?.key || ''
    syncPhoneUi()
    if (!key || key === 'gfx.quality') {
      const quality = gameSetting('gfx.quality')
      if (quality !== hd.setting) {
        hd.setting = quality
        if (!coarsePointer.matches) {
          hdLimit(null)
          hdSample()
          hdReset(performance.now(), 2000)
        }
        if (hd.view && hdEffective() !== 'flat') {
          try { hdApply() } catch (error) { hdFail(error) }
        }
      }
    }
    if (key && !key.startsWith('ctl.')) return
    // 按住期間改鍵會收不到對應的放開事件，直接全部放開。
    resetTownTouches()
    town.keys = {}
    town.pad = {}
    // 重畫含有按鍵名稱的提示、導航列與快捷列
    town.near = undefined
    town.navSig = null
    if (!town.hotEdit) town.barSig = ''
  })

  /* ========== 主城即時地圖（階段 1）==========
   * 地圖由伺服器 hello 提供（town.map）。繪圖全用 Canvas 程式碼；之後要換成圖片，
   * 只要在 TOWN_ASSETS 填入圖片網址（key 為地形字元或 'player' / 'npc'），有載入成功就會改用圖片。 */
  const TOWN_ASSETS = { /* 地形 32×32：'.': 'img/tiles/grass.png', ',': 'img/tiles/pave.png', '=': 'img/tiles/road.png', '~': 'img/tiles/water.png', H: 'img/tiles/bridge.png', W: 'img/tiles/wall.png'；樹 40×50：tree: 'img/tiles/tree.png'；建築（依 kind 整張貼）：bld_palace / bld_hall / bld_shop / bld_garden / bld_house / bld_forge / bld_gate；角色：player / npc */ }
  const townImgs = {}
  const mobImgs = {}
  const MOB_SCALE = 1.5
  for (const [k, u] of Object.entries(TOWN_ASSETS)) { const im = new Image(); im.onload = () => { townImgs[k] = im }; im.src = u }
  // 天玄仙城整張美術底圖：放在專案的 img/tianxuan-city.png
  const townMapBackground = new Image()
  townMapBackground.onload = () => { if (town.cv && town.map && !town.raf && state.nav === 'town') townDraw() }
  townMapBackground.src = './img/town-yunding.jpg'   // 【主城：雲頂仙京】
  const TS = 32
  function readTownZoom() {
    try {
      const z = Number(localStorage.getItem('townZoom'))
      if (z >= 0.75 && z <= 1.8) return z
    } catch {}
    return 1
  }
  function setTownZoom(z, save = true) {
    town.zoomTo = Math.max(0.75, Math.min(1.8, z))
    if (!save) return
    try { localStorage.setItem('townZoom', String(town.zoomTo)) } catch {}
  }
  // 只收畫布上開始的觸控。多指操作後，等全部放開才接受下一次短按。
  const townTouches = new Map()
  let townPinch = null
  function finishTownPinch() {
    if (townPinch?.changed) setTownZoom(town.zoomTo)
    townPinch = null
  }
  function bindTownStick(area) {
    const knob = area.querySelector('i')
    let id = null
    function reset(e) {
      if (e && e.pointerId !== id) return
      id = null
      town.stick = null
      area.classList.remove('held')
      knob.style.transform = ''
    }
    function move(e) {
      if (e.pointerId !== id) return
      const r = area.getBoundingClientRect()
      const x = e.clientX - r.left - r.width / 2
      const y = e.clientY - r.top - r.height / 2
      const d = Math.hypot(x, y)
      const size = stickScale(), radius = 60 * size
      const scale = 35 * size / Math.max(radius, d)
      knob.style.transform = 'translate(' + x * scale + 'px,' + y * scale + 'px)'
      town.stick = d > radius * .18 ? { x:x/d, y:y/d } : null
      if (town.stick) gatherStop()
    }
    area.addEventListener('pointerdown', e => {
      e.preventDefault()
      if (!townPhone() || id !== null || e.button !== 0 || state.hp <= 0) return
      area.setPointerCapture(e.pointerId)
      id = e.pointerId
      area.classList.add('held')
      move(e)
    })
    area.addEventListener('pointermove', move)
    for (const type of ['pointerup','pointercancel','lostpointercapture']) area.addEventListener(type, e => {
      // 放開搖桿不應結束另一指按住的普攻或技能。
      e.stopPropagation()
      reset(e)
    })
    town.resetStick = reset
    reset()
  }
  function resetTownTouches() {
    town.cancelSkillDrag?.()
    town.stopPhoneAttack?.()
    town.resetStick?.()
    finishTownPinch()
    townTouches.clear()
  }
  function updateTownPinch() {
    const { a, b } = townPinch
    const distance = Math.hypot(a.x - b.x, a.y - b.y)
    if (!townPinch.start) {
      if (distance >= 20) townPinch.start = distance
      return
    }
    setTownZoom(townPinch.zoom * distance / townPinch.start, false)
    townPinch.changed = true
  }
  function townPointerDown(e) {
    if (town.skillDrag) { e.preventDefault(); return }
    if (e.pointerType !== 'touch') return roClick(e)
    e.preventDefault()
    town.cv.setPointerCapture(e.pointerId)
    const point = { down: e, x: e.clientX, y: e.clientY, tap: !townTouches.size }
    townTouches.set(e.pointerId, point)
    if (townTouches.size === 2) {
      const [a, b] = townTouches.values()
      if (a.extra) { b.extra = true; return }
      a.tap = false
      townPinch = { a, b, zoom: town.zoomTo }
      updateTownPinch()
    } else if (townTouches.size > 2) point.extra = true
  }
  function townPointerMove(e) {
    const p = townTouches.get(e.pointerId)
    if (!p || p.extra) return
    p.x = e.clientX
    p.y = e.clientY
    if (Math.hypot(p.x - p.down.clientX, p.y - p.down.clientY) >= 10) p.tap = false
    if (townPinch) updateTownPinch()
  }
  function townPointerEnd(e) {
    const p = townTouches.get(e.pointerId)
    if (!p) return
    const up = e.type === 'pointerup'
    if (up) townPointerMove(e)
    townTouches.delete(e.pointerId)
    if (townPinch && !p.extra) finishTownPinch()
    if (up && p.tap) roClick(p.down)
  }
  function townWheel(e) {
    if (e.ctrlKey || e.metaKey) return
    e.preventDefault()
    const unit = e.deltaMode === 1 ? 1 / 3 : e.deltaMode === 2 ? 1 : 0.01
    const factor = Math.pow(1.1, -e.deltaY * unit)
    setTownZoom(town.zoomTo * Math.max(1 / 1.15, Math.min(1.15, factor)))
  }
  const initialZoom = readTownZoom()
  const town = { zoom: initialZoom, zoomTo: initialZoom, map: null, players: {}, me: { x: 20.5, y: 13.5, f: 'd' }, inited: false, keys: {}, pad: {}, host: null, cv: null, raf: 0, lastT: 0, lastSend: 0, lastSent: '', sending: false, near: null, wrap: null, big: true, curMap: 'town', townMap: null, mobs: {}, fx: [], atkAt: 0, barSig: '', barAt: 0 }
  // 主城共用一個場景，換地圖只暫停繪製。
  window.town = town
  const controlModes = { auto:'自動', phone:'手機', desktop:'電腦' }
  let townControls = 'auto', phoneUi = false
  try {
    const saved = localStorage.getItem('townControls')
    if (saved && Object.hasOwn(controlModes, saved)) townControls = saved
  } catch {}
  // 有設定系統時以它為準，舊頁面沿用 localStorage 的 townControls。
  function controlMode() {
    if (!window.gameSettings) return townControls
    const mode = gameSetting('ctl.mode')
    return Object.hasOwn(controlModes, mode) ? mode : 'auto'
  }
  const coarsePointer = matchMedia('(pointer: coarse)')
  const landscape = matchMedia('(orientation: landscape)')
  town.skillDrag = null
  function townPhone() { return phoneUi }
  const townSafe = { t:0, l:0, r:0, b:0 }
  function cacheTownSafe() {
    const css = getComputedStyle(document.documentElement)
    for (const side in townSafe) townSafe[side] = parseFloat(css.getPropertyValue('--safe-' + side)) || 0
  }
  window.addEventListener('resize', cacheTownSafe)
  window.addEventListener('phoneui', cacheTownSafe)
  cacheTownSafe()
  function syncPhoneUi() {
    const wrap = town.wrap, mode = controlMode()
    document.documentElement.style.setProperty('--stick-scale', stickScale())
    const next = !!(ORPG && town.big && wrap?.isConnected && wrap.classList.contains('orpg') &&
      landscape.matches && (mode === 'phone' ||
        (mode === 'auto' &&coarsePointer.matches && innerHeight <= 560)))
    wrap?.classList.toggle('phoneUi', next)
    if (next === phoneUi) return
    phoneUi = next
    if (wm.open && wrap?.isConnected) wmSize()
    window.dispatchEvent(new CustomEvent('phoneui', { detail:next }))
  }
  for (const query of [coarsePointer, landscape]) query.addEventListener('change', syncPhoneUi)
  for (const type of ['fullscreenchange','webkitfullscreenchange']) document.addEventListener(type, syncPhoneUi)

  const hdModes = { auto: '自動', high: '立體', low: '立體（省電）', flat: '平面' }
  const hdLimitKey = coarsePointer.matches ? 'townDisplaySlow' : 'townDisplaySlowDesktopV2'
  const hd = town.view3d = {
    view: null, mode: 'auto', quality: 'high', active: false, loading: false,
    setting: gameSetting('gfx.quality'), hz: 0, sample: null,
    failures: 0, retryAt: 0, limit: null,
    frame: { me: {}, players: [], marker: null }, pool: [], marker: {}
  }
  try {
    const mode = localStorage.getItem('townDisplay')
    if (Object.hasOwn(hdModes, mode)) hd.mode = mode
    const limit = localStorage.getItem(hdLimitKey)
    if (limit === 'medium' || limit === 'low' || limit === 'flat') hd.limit = limit
  } catch {}
  document.addEventListener('pointerdown', e => {
    if (hd.list && !hd.list.contains(e.target) && e.target !== hd.button) hd.list.remove()
  }, true)
  window.addEventListener('resize', () => hd.list?.remove())
  function hdMenu(menu) {
    const button = document.createElement('button')
    button.type = 'button'
    button.id = 'townDisplay'
    button.hidden = true
    const controls = document.createElement('div')
    controls.id = 'displayControls'
    controls.append(button, fullscreenButton)
    menu.append(controls)
    hd.button = button
    button.onclick = () => {
      const list = document.createElement('div')
      list.className = 'hud displayList'
      list.style.cssText = 'position:absolute;left:var(--display-left,132px);top:30px;padding:6px;display:grid;gap:4px;z-index:5;background:var(--display-bg);border-radius:8px;transform-origin:top left;transform:scale(var(--display-scale,1))'
      if (hd.list?.isConnected) return hd.list.remove()
      hd.list = list
      for (const [mode, label] of Object.entries(hdModes)) {
        const item = document.createElement('button')
        item.type = 'button'
        item.className = 'small-btn'
        item.textContent = (mode === hd.mode ? '✓ ' : '') + label
        item.onclick = () => {
          list.remove()
          hdMode(mode)
        }
        list.append(item)
      }
      menu.append(list)
      // 設定系統若不提供寫入，就只能在設定視窗切換。
      const settings = window.gameSettings
      if (settings && typeof settings.set !== 'function') return
      const heading = document.createElement('strong')
      heading.textContent = '操作介面'
      list.append(heading)
      for (const [mode, label] of Object.entries(controlModes)) {
        const item = document.createElement('button')
        item.type = 'button'
        item.className = 'small-btn'
        item.textContent = (mode === controlMode() ? '✓ ' : '') + label
        item.onclick = () => {
          list.remove()
          if (settings) settings.set('ctl.mode', mode)
          else {
            townControls = mode
            try { localStorage.setItem('townControls', mode) } catch {}
          }
          syncPhoneUi()
        }
        list.append(item)
      }
    }
    hdCaption()
  }
  function hdCaption() {
    if (!hd.button) return
    const suffix = hd.mode === 'auto' ? ({ medium: '（中）', low: '（省電）', flat: '（平面）' }[hd.limit] || '') : ''
    hd.button.title = '主城畫面・' + hdModes[hd.mode] + suffix
    hd.button.textContent = '畫面：' + hdModes[hd.mode] + suffix
  }
  function hdLimit(value) {
    hd.limit = value
    try {
      if (value) localStorage.setItem(hdLimitKey, value)
      else localStorage.removeItem(hdLimitKey)
    } catch {}
    hdCaption()
  }
  function hdEffective() {
    const mode = hd.mode === 'auto' ? hd.limit || 'high' : hd.mode
    if (mode === 'flat') return mode
    if (coarsePointer.matches) return hd.setting
    if (mode === 'low' || hd.setting === 'low') return 'low'
    return mode === 'medium' ? 'medium' : hd.setting
  }
  function hdApply() {
    const quality = hdEffective()
    hd.view.setQuality(quality)
    hd.quality = quality
  }
  function hdMode(mode) {
    hd.mode = mode
    if (mode === 'auto') hdLimit(null)
    hdReset(performance.now(), 2000)
    if (mode === 'auto') hdSample()
    else hd.sample = null
    hdCaption()
    try { localStorage.setItem('townDisplay', mode) } catch {}
    if (mode === 'flat') hdDispose()
    else {
      hd.retryAt = 0
      hd.failures = 0
      if (hd.view?.lost || hd.mode === 'high' && hd.view) hdDispose()
    }
  }
  function hdHide(hiddenTab = false) {
    hd.last = null
    if (!hiddenTab) hd.resume = false
    if (!hd.active) return
    hd.resume = hiddenTab && !coarsePointer.matches
    hd.active = false
    hd.canvas.hidden = true
    town.cv.style.background = '#1d2b1f'
  }
  function hdWanted() {
    return isOnline() && !dc.fatal && hdEffective() !== 'flat'
  }
  function hdStay() {
    if (hd.timer) clearTimeout(hd.timer)
    hd.timer = null
  }
  function hdLeave() {
    if (!hdWanted()) return hdDispose()
    hdHide()
    if (!hd.timer && (hd.view || hd.loading)) {
      hd.timer = setTimeout(() => {
        hd.timer = null
        if (state.nav !== 'town' || town.map?.id !== 'town') hdDispose()
      }, 60000)
    }
  }
  function hdDispose() {
    hdStay()
    hdHide()
    hd.sample = null
    hd.loading = null
    const { view, canvas } = hd
    hd.view = null
    hd.canvas = null
    try { view?.dispose() } catch {}
    canvas?.remove()
  }
  function hdFail(error) {
    console.warn('立體主城無法顯示', error)
    hdDispose()
    hd.failures++
    hd.retryAt = hd.failures < 2 ? performance.now() + 60000 : Infinity
    if (!hd.warned) roTip('立體主城無法顯示，已切換平面')
    hd.warned = true
  }
  async function hdLoad() {
    const request = hd.loading = {}
    hdSample()
    try {
      const mod = await import('/hd2d/town-embed.js')
      if (request !== hd.loading || !hdWanted()) return
      const canvas = hd.canvas = document.createElement('canvas')
      canvas.hidden = true
      canvas.style.cssText = 'position:absolute;pointer-events:none;border-radius:inherit'
      town.cv.before(canvas)
      hd.width = 0
      hd.left = null
      hd.inset = undefined
      hd.quality = hdEffective()
      const view = await mod.createTownView({
        canvas, quality: hd.quality, mediumProfile: coarsePointer.matches ? 'legacy' : 'lite', drawActor: hdActor,
        actorSize: { w: 96, h: 96, foot: 84, unitsPerPixel: 1 / 24 }
      })
      if (request !== hd.loading || !hdWanted()) {
        try { view.dispose() } catch {}
        canvas.remove()
        if (canvas === hd.canvas) hd.canvas = null
        return
      }
      hd.view = view
      hd.waitUntil = performance.now() + 2000
      canvas.addEventListener('webglcontextlost', () => {
        if (canvas === hd.canvas) hdFail(new Error('WebGL 情境遺失'))
      })
    } catch (error) {
      if (request === hd.loading && hdWanted()) hdFail(error)
    } finally {
      if (request === hd.loading) hd.loading = null
    }
  }
  function hdActor(ctx, actor, cx, footY) {
    ctx.save()
    ctx.translate(cx, footY)
    ctx.imageSmoothingEnabled = false
    townActor(ctx, 0, -9 / TS, actor === hd.frame.me ? '#e8e1c8' : '#7fb0e0', actor.id, actor.f, false, actor === hd.frame.me, actor.lk, actor, null, actor.wants25)
    ctx.restore()
  }
  function hdAssign(actor, id, pos, lk) {
    actor.id = id
    actor.x = pos.x
    actor.y = pos.y
    actor.f = pos.f
    actor.lk = lk
    actor.wants25 = Looks.wants25(lk, net.hero25 && (id === net.name ? state.look25 : pos.l25))
    actor.hd25 = Looks.hd25(lk, actor.wants25)
    const waiting = net.hero25Only === true && actor.wants25 && !actor.hd25
    actor.gv = waiting ? '' : id === net.name ? Looks.gear(state.equipped) : net.gearLook ? pos.gv || '' : ''
    SkillFX.assignMotion(actor)
    actor.height = actor.hd25 || waiting || Looks.cell(Looks.sheet(lk)).h === 72 ? 3 : 2.75
    return actor
  }
  // 獨立於遊戲限幀，取較短的兩成分位間隔，減少載入時掉幀的影響。
  function hdSample() {
    if (coarsePointer.matches || hd.mode !== 'auto' || !(hd.loading || hd.view)) return
    const intervals = hd.sample = []
    let prev
    function tick(t) {
      if (hd.sample !== intervals) return
      const dt = t - prev
      prev = document.hidden ? undefined : t
      if (!document.hidden && dt >= 2 && dt <= 100) intervals.push(dt)
      if (intervals.length < 20) return requestAnimationFrame(tick)
      intervals.sort((a, b) => a - b)
      // 立體畫面卡頓時，重新採樣只能提高原有基準。
      const hz = 1000 / intervals[4]
      const median = (intervals[9] + intervals[10]) / 2
      if (hz >= 50 || intervals.filter(dt => Math.abs(dt - median) < median * 0.15).length >= 18) {
        hd.hz = Math.max(hd.hz, hz)
      }
      hd.sample = null
      hdReset(t)
    }
    requestAnimationFrame(tick)
  }
  function hdReset(t, delay = 0) {
    hd.start = hd.last = null
    hd.frames = hd.slow = hd.verySlow = 0
    hd.warmUntil = Math.max(hd.warmUntil || 0, t + delay)
  }
  function hdPause() {
    if (!coarsePointer.matches) hdReset(performance.now(), 2000)
  }
  document.addEventListener('visibilitychange', () => {
    if (coarsePointer.matches) hd.last = null
    else hdPause()
  })
  window.addEventListener('resize', hdPause)
  // 使用未截斷的動畫時間，每秒計算一次平均幀率。
  function hdBudget(t) {
    const phone = coarsePointer.matches
    if (!hd.active) {
      hdReset(t, hd.resume ? 2000 : 5000)
      hd.resume = false
    }
    if (hd.mode !== 'auto' || t < hd.warmUntil) return
    if (!phone && hd.last != null && t - hd.last >= 1000) hdReset(t)
    if (hd.last == null) {
      hd.start = hd.last = t
      hd.frames = hd.slow = hd.verySlow = 0
      return
    }
    hd.last = t
    hd.frames++
    const elapsed = t - hd.start
    if (elapsed < 1000) return
    const fps = hd.frames * 1000 / elapsed
    hd.start = t
    hd.frames = 0
    const capped = fpsCapped()
    const quality = phone ? hd.limit : hdEffective()
    const low = quality === 'low'
    const hz = phone ? 0 : hd.hz
    const floor = !phone && !hz ? 24
      : low ? Math.min(capped ? 18 : 24, hz ? hz * 0.4 : Infinity)
      : hz ? Math.min(capped ? 25 : 45, hz * 0.75) : capped ? 22 : 30
    hd.slow = fps < floor ? hd.slow + elapsed : 0
    hd.verySlow = quality === 'high' && hz && fps < Math.min(capped ? 20 : 30, hz * 0.5)
      ? hd.verySlow + elapsed : 0
    if (hd.verySlow >= 3000) hdLimit('low')
    else if (hd.slow >= (low || !hz ? 5000 : 3000)) {
      if (low) {
        hdLimit('flat')
        hdDispose()
        roTip('畫面速度較慢，已切換平面，可從主城畫面改回')
        return
      }
      hdLimit(hz && quality === 'high' ? 'medium' : 'low')
    } else return
    hdReset(t, phone ? 0 : 2000)
    if (phone) hd.start = hd.last = t
    else if (hd.limit === 'low') roTip('畫面速度較慢，已降低主城畫質，可從主城畫面重選自動')
  }
  // 只計入遮住主角所在欄的介面，每秒最多量四次。
  // CSS 定位和各繪製模式共用快捷列量測。只有立體鏡頭需要量中央遮擋。
  function townInsets(kind, wrap = town.wrap) {
    if (kind === 'layout') {
      const bar = wrap.querySelector('#townBar')
      if (bar) {
        const safeBottom = townSafe.b
        wrap.style.setProperty('--bar-h', bar.offsetHeight + 18 + safeBottom + 'px')
      }
    }
    const barH = ORPG && wrap ? parseFloat(wrap.style.getPropertyValue('--bar-h')) || 130 : 0
    if (townPhone()) {
      const top = Math.max(8,townSafe.t) + 54
      if (kind === 'arrow') return {left:townSafe.l+24,right:townSafe.r+24,top:townSafe.t+24,bottom:townSafe.b+24}
      const bottom = wrap.clientHeight - wrap.querySelector('#phChat').offsetTop
      return { top, left:townSafe.l, right:townSafe.r, bottom }
    }
    const wide = ORPG && innerWidth > 1100 && innerHeight > 480
    const insets = { top:0, left:0, right:wide ? 144 : ORPG ? 100 : 0, bottom:barH ? barH - 10 : 0 }
    if (kind === 'arrow') return { left:40, right:wide ? 154 : ORPG ? 110 : 40, top:44, bottom:ORPG ? barH + 26 : 40, menuRight:wide ? 126 : 0 }
    if (kind !== 'hd') return insets
    const rect = town.cv.getBoundingClientRect()
    const center = rect.left + rect.width / 2
    let bottom = 0
    for (const el of town.wrap.querySelectorAll('#townBar,#orpgChat,#townPrompt')) {
      if (!el.firstElementChild) continue
      if (el.id === 'townPrompt' && innerHeight < 480 && innerWidth > innerHeight) continue
      const r = el.getBoundingClientRect()
      if (r.height && r.right > center - 80 && r.left < center + 80 && r.bottom > rect.top) {
        bottom = Math.max(bottom, rect.bottom - r.top)
      }
    }
    return { ...insets, bottom:Math.min(rect.height * .66, bottom) }
  }
  function hdInset(t) {
    if (t < hd.nextMeasure) return
    hd.nextMeasure = t + 250
    const { bottom:px } = townInsets('hd')
    if (px === hd.inset) return
    hd.view.setInset?.(px)
    hd.inset = px
  }
  function hdRender(t, dt) {
    const inTown = state.nav === 'town' && town.map.id === 'town'
    const showControls = inTown || townPhone()
    if (hd.button && hd.button.hidden === showControls) hd.button.hidden = !showControls
    if (!showControls) hd.list?.remove()
    if (!inTown) { hdLeave(); return false }
    hdStay()
    if (!hdWanted()) { hdDispose(); return false }
    if (document.hidden) { hdHide(true); return false }
    if (!hd.view) {
      if (!hd.loading && performance.now() >= hd.retryAt) hdLoad()
      return false
    }
    try {
      const { view, frame, canvas } = hd
      if (view.lost) throw new Error('WebGL 情境遺失')
      if (!hd.active && hd.sample && !coarsePointer.matches && t < hd.waitUntil) return false
      const cv = town.cv
      const w = cv.clientWidth
      const h = cv.clientHeight
      const dpr = window.devicePixelRatio || 1
      const left = cv.offsetLeft + cv.clientLeft
      const top = cv.offsetTop + cv.clientTop
      if (hd.left !== left || hd.top !== top) {
        hd.left = left
        hd.top = top
        canvas.style.left = left + 'px'
        canvas.style.top = top + 'px'
      }
      if (!w || !h) return hdHide()
      if (hd.active && (w !== hd.width || h !== hd.height || dpr !== hd.dpr)) hdPause()
      hdBudget(t)
      if (!hd.view) return false
      if (hdEffective() !== hd.quality) hdApply()
      if (w !== hd.width || h !== hd.height || dpr !== hd.dpr || !hd.active) {
        hd.width = w
        hd.height = h
        hd.dpr = dpr
        canvas.style.width = w + 'px'
        canvas.style.height = h + 'px'
        canvas.style.borderRadius = getComputedStyle(cv).borderRadius
        view.setSize(w, h, dpr)
      }
      hdAssign(frame.me, net.name, town.me, state.look)
      let count = 0
      for (const id in town.players) {
        if (id === net.name) continue
        const pos = town.players[id]
        const actor = hd.pool[count] ||= {}
        frame.players[count++] = hdAssign(actor, id, pos, pos.lk)
      }
      frame.players.length = count
      frame.time = t
      frame.nearNpc = town.near?.id ?? null
      frame.goalPortal = navPortal() || null
      const mk = town.marker
      frame.marker = null
      if (mk && town.path && t - mk.t0 < 700) {
        hd.marker.x = mk.x
        hd.marker.y = mk.y
        hd.marker.a = Math.max(0, (t - mk.t0) / 700)
        frame.marker = hd.marker
      }
      hdInset(t)
      view.setZoom?.(town.zoom)
      view.update(dt, frame)
      if (view.lost) throw new Error('WebGL 情境遺失')
      if (!hd.active) {
        hd.active = true
        canvas.hidden = false
        cv.style.background = 'transparent'
        if (!townNpcMotion.matches) canvas.animate?.([{ opacity: .3 }, { opacity: 1 }], 220)
      }
      return true
    } catch (error) {
      hdFail(error)
      return false
    }
  }
  // 投影回疊層的邏輯像素，窄版面可能有額外的 CSS 縮放。
  function hdPoint(x, y, height = 0) {
    if (!hd.active) return { x: x * TS, y: y * TS }
    const p = hd.view.project(x, y, height, {})
    // 鏡頭後方的地面會反向投影，沿玩家到目標的方向校正。
    if (!p.visible && height === 0 && y > town.me.y) {
      const origin = hd.view.project(town.me.x, town.me.y, 0, {})
      if (p.y < origin.y) {
        p.x = 2 * origin.x - p.x
        p.y = 2 * origin.y - p.y
      }
    }
    p.x *= town.vw / hd.width
    p.y *= town.vh / hd.height
    return p
  }
  // 圖樣與量寬共用有界快取，避開每幀排字。
  const tagCache = new Map()
  const tagColors = {
    gmBadge: ['#a01818', '#ffe08a', '#ffe08a'],
    gmBubble: ['#ffe08a', '#d49a19', '#7a1010'],
    gold: ['#ffd257', '#753611', '#46200d'],
    paper: ['#fff1cf', '#753611', '#46200d'],
    mate: ['#17351fef', '#7CFC9A', '#7CFC9A'],   // 【組隊】隊友：綠字深色描邊，淺底看不清楚所以用深綠底
    wood: ['#6b3217', '#efbd65', '#ffe6a8'],
    mob: ['#492310ef', '#9c5325', '#fff1cf'],
    target: ['#a32718', '#ffd257', '#fff1cf'],
    flash: ['#a32718', '#ffd257', '#ffd257']
  }
  document.fonts?.addEventListener('loadingdone', () => tagCache.clear())
  function tagImage(text, kind, size = 12, pad = 10, h = size + 5, bold = false, tint = '') {
    const gmBubble = kind === 'gmBubble'
    const bubble = kind === 'bubble' || gmBubble
    const light = kind === 'paper' || kind === 'bubble' || (kind === 'gold' && !bold)
    if (light || gmBubble) bold = true
    const d = (town.dpr || 1) * (hd.active || town.zoom <= 1 ? 1 : town.zoom <= 1.5 ? 1.5 : 2)
    const limit = bubble ? Math.min(144, town.vw - 24) : 0
    const key = tint + '/' + d + '/' + kind + '/' + size + '/' + pad + '/' + h + '/' + light + '/' + bold + '/' + limit + '/' + text
    const hit = tagCache.get(key)
    if (hit) return hit
    const cv = document.createElement('canvas'), g = cv.getContext('2d')
    const font = (bold ? 'bold ' : '') + size + 'px sans-serif'
    g.font = font
    const width = s => g.measureText(s).width
    const lines = ['']
    if (limit) {
      let i = 0
      for (const ch of text) {
        if (ch === '\n' || width(lines[i] + ch) > limit) {
          if (i === 2) {
            const last = Array.from(lines[i])
            while (last.length && width(last.join('') + '…') > limit) last.pop()
            lines[i] = last.join('') + '…'
            break
          }
          lines[++i] = ''
          if (ch === '\n') continue
        }
        lines[i] += ch
      }
      h = lines.length * 16 + 6
    } else lines[0] = text
    const measured = Math.max(...lines.map(width))
    const w = Math.max(limit ? 36 : h, Math.ceil(measured) + pad)
    const height = h + (limit ? 6 : 0)
    const margin = gmBubble ? 1 : 0
    const fullWidth = w + margin * 2, fullHeight = height + margin * 2
    cv.width = Math.ceil(fullWidth * d)
    cv.height = Math.ceil(fullHeight * d)
    g.scale(cv.width / fullWidth, cv.height / fullHeight)
    if (gmBubble) g.translate(margin, margin)
    const [bg, edge, ink] = tagColors[kind === 'bubble' ? 'paper' : kind]
    g.fillStyle = bg
    g.strokeStyle = edge
    g.lineWidth = limit || kind === 'target' || kind === 'flash' ? 2 : 1
    const a = g.lineWidth / 2
    g.beginPath()
    if (limit) {
      const mid = w / 2
      g.moveTo(9, 1)
      g.arcTo(w - 1, 1, w - 1, h - 1, 8)
      g.arcTo(w - 1, h - 1, mid, h - 1, 8)
      g.lineTo(mid + 6, h - 1)
      g.bezierCurveTo(mid + 2, h + 6, mid - 2, h + 6, mid - 6, h - 1)
      g.arcTo(1, h - 1, 1, 1, 8)
      g.arcTo(1, 1, 9, 1, 8)
      g.closePath()
    } else g.roundRect(a, a, w - 2 * a, h - 2 * a, h / 2)
    if (gmBubble) {
      g.save()
      g.strokeStyle = ink
      g.lineWidth = 4
      g.stroke()
      g.restore()
    }
    g.fill()
    g.stroke()
    g.font = font
    g.fillStyle = tint || (light ? '#3b2112' : ink)
    g.textAlign = 'center'
    g.textBaseline = 'middle'
    if (kind === 'mate') {
      g.lineJoin = 'round'; g.lineWidth = 3; g.strokeStyle = '#0b1f11'
      g.strokeText(text, Math.round(w / 2), Math.round(h / 2))
    }
    lines.forEach((line, i) => g.fillText(line, Math.round(w / 2), Math.round(h / 2) + (i - (lines.length - 1) / 2) * 16))
    const image = { cv, w: fullWidth, h: fullHeight, measured }
    if (tagCache.size >= 200) tagCache.delete(tagCache.keys().next().value)
    tagCache.set(key, image)
    return image
  }
  function tagDraw(ctx, image, x, y) {
    if (town.fxTags) { town.fxTags.push([image,x,y]); return }
    const { cv, w, h } = image
    ctx.drawImage(cv, Math.round(x - w / 2), Math.round(y - h / 2), w, h)
  }
  function townHealth(ctx, x, y, w, h, ratio, color) {
    const left = Math.round(x - w / 2)
    y = Math.round(y)
    ctx.fillStyle = '#51230e'
    ctx.beginPath()
    ctx.roundRect(left - 1, y - 1, w + 2, h + 2, h)
    ctx.fill()
    if (!ratio) return
    ctx.fillStyle = color
    ctx.beginPath()
    ctx.roundRect(left + 1, y + 1, (w - 2) * ratio, h - 2, h / 2)
    ctx.fill()
  }

  // 【組隊】隊友快取（道號 → 隊伍成員，不含自己）。介面部每次更新都換新的 partyState 物件，物件沒換就不重建。
  const townMateCache = { party: null, self: '', map: new Map() }
  function townMates() {
    const party = window.partyState || null, self = net.name || '', cache = townMateCache
    if (cache.party !== party || cache.self !== self) {
      cache.party = party
      cache.self = self
      cache.map.clear()
      for (const mate of party?.members || []) if (mate.name !== self) cache.map.set(mate.name, mate)
    }
    return cache.map
  }
  // 名牌與泡泡在 tagImage 內量字、換行並繪製到離屏畫布。
  function playerTextImage(...args) {
    return window.I18N && I18N.raw ? I18N.raw(() => tagImage(...args)) : tagImage(...args)
  }

  function playerBadge(name, self) {
    if (name.toLowerCase() === 'gm') return playerTextImage('官方GM', 'gmBadge', 12, 10, 17, true)
    return !self && townMates().has(name) ? playerTextImage(name, 'mate', 12, 10, 17, true) : playerTextImage(name, self ? 'gold' : 'paper')
  }

  // 帳號唯一。先照常算出名牌範圍供避讓，只延後本幀可見 GM 的名牌與泡泡。
  let gmOverlay
  function drawGMOverlay(ctx) {
    if (!gmOverlay) return
    const { badge, x, y, bubble } = gmOverlay
    gmOverlay = null
    if (badge) tagDraw(ctx, badge, x, y)
    bubble?.()
  }

  // 兩種場景共用名牌範圍，讓對話與傳送提示避開稱號。
  function playerTag(ctx, name, self, badge, x, y) {
    const shown = self || gameSetting('gfx.nameplates') !== false   // 關閉名牌時仍保留隊友血條
    if (name.toLowerCase() === 'gm') gmOverlay = { name, badge: shown ? badge : null, x, y }
    else if (shown) tagDraw(ctx, badge, x, y)
    const mate = self ? null : townMates().get(name)
    if (mate && mate.maxHp > 0) townHealth(ctx, x, y + badge.h / 2 + 2, 34, 4, Math.max(0, Math.min(1, (mate.hp || 0) / mate.maxHp)), '#5cc26a')   // 【組隊】隊友細血條，貼在名牌下緣
    const title = self ? state.title : town.players[name]?.tt
    if (!title || !shown) return { x, y, w:badge.w, h:badge.h }
    const text = '〔' + title + '〕'
    ctx.save()
    ctx.font = 'bold 11px sans-serif'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.lineJoin = 'round'
    ctx.lineWidth = 3
    ctx.strokeStyle = '#321b0b'
    ctx.fillStyle = '#ffda68'
    const ty = Math.round(y - badge.h / 2 - 9)
    ctx.strokeText(text, x, ty)
    ctx.fillText(text, x, ty)
    const w = Math.max(badge.w, Math.ceil(ctx.measureText(text).width) + 4)
    ctx.restore()
    return { x, y:y - 8, w, h:badge.h + 16 }
  }

  function hdLabel(ctx, actor, npc, selfLabel) {
    const me = hd.frame.me
    if (actor !== me && Math.hypot(actor.x - me.x, actor.y - me.y) > 18) return
    const name = npc ? actor.name : actor.id
    const height = npc ? (actor.id === 'exit' ? .6 : (actor.id === 'world' ? 54 : 67) / 24) : actor.height
    const p = hdPoint(actor.x, actor.y, height)
    if (!p.visible) return
    if (actor !== me && hd.view.occluded?.(actor.x, actor.y, height)) return
    const image = npc ? tagImage(name, 'wood') : playerBadge(name, actor === me)
    const w = image.measured + 8
    if (selfLabel && Math.abs(p.x - selfLabel.x) < (w + selfLabel.w) / 2 && Math.abs(p.y - selfLabel.y) < 15 + selfLabel.extra / 2) {
      p.y = selfLabel.y - 17 - selfLabel.extra / 2
    }
    if (npc) {
      tagDraw(ctx, image, p.x, p.y - 11)
      townStoryDraw(ctx, actor, p.x, p.y - 11 - image.h / 2)
      return
    }
    const tag = playerTag(ctx, name, actor === me, image, p.x, p.y - 11)
    const extra = tag.h - image.h
    townBubble(ctx, name, actor.x, actor.y, actor.lk, p, tag)
    if (actor === me) return { x:p.x, y:p.y - extra / 2, w:extra ? tag.w : w, extra, tag }
  }
  function hdOverlay(ctx, m) {
    gmOverlay = null
    if (typeof petScene === 'function') petScene(ctx)
    for (const actor of hd.frame.players) hdLabel(ctx, actor, false)
    const selfLabel = hdLabel(ctx, hd.frame.me, false)
    for (const n of m.npcs) if (!n.obj) hdLabel(ctx, n, true, selfLabel)
    for (const p of m.deco?.portals || []) if (p.to) townPortalLabel(ctx, p, m, selfLabel?.tag)
    drawGMOverlay(ctx)
    navDrawPortal(ctx)
    roDrawWorld(ctx)
    SkillFX.drawWorld(ctx)
    townDrawFx(ctx)
    if (m.deco?.zones) townZoneLabels(ctx, m.deco.zones)
  }


  function townSetPlayers(list) {
    const seen = {}
    for (const p of list || []) {
      if (p.m !== town.curMap) continue
      seen[p.n] = 1
      const o = town.players[p.n]
      if (!o) town.players[p.n] = { x: p.x, y: p.y, tx: p.x, ty: p.y, f: p.f, lk: p.lk, tt: p.tt }
      else { o.tx = p.x; o.ty = p.y; o.f = p.f; o.lk = p.lk; o.tt = p.tt }   // lk：人物造型
      town.players[p.n].l25 = net.hero25 ? (p.n === net.name ? state.look25 : p.l25) : undefined
      town.players[p.n].gv = net.gearLook && typeof p.gv === 'string' ? p.gv : ''
      town.players[p.n].pt = p.pt
      if (p.n === net.name && !town.inited) { town.me.x = p.x; town.me.y = p.y; town.inited = true }
    }
    if (net.name && !seen[net.name]) { seen[net.name] = 1; if (!town.players[net.name]) town.players[net.name] = { x: town.me.x, y: town.me.y, tx: town.me.x, ty: town.me.y, f: town.me.f } }   // 【洞府】洞府裡的人不廣播，自己仍要畫出來
    for (const n of Object.keys(town.players)) if (!seen[n]) delete town.players[n]
  }

  const townBlocked = (x, y) => {
    const m = town.map, tx = Math.floor(x), ty = Math.floor(y)
    if (!m || tx < 0 || ty < 0 || tx >= m.w || ty >= m.h) return true
    const c = m.rows[ty][tx]
    return c === '#' || c === '~' || c === 'B' || c === 'R' || c === 'W' || c === 'F'
  }
  const townCollide = (x, y) => { const r = town.map.r; return townBlocked(x - r, y - r) || townBlocked(x + r, y - r) || townBlocked(x - r, y + r) || townBlocked(x + r, y + r) }

  const TOWN_SIDE_W = 380
  let INFO_SEC = null, INFO_HOME = null
  function infoSecHome() {   // 把右側資訊面板放回原位
    if (INFO_SEC && INFO_SEC.parentNode !== INFO_HOME) { INFO_HOME.insertBefore(INFO_SEC, INFO_HOME.firstChild); INFO_SEC.style.maxHeight = '' }
  }
  function closeTownPanel() { if (!state.townPanel) return; state.townPanel = null; town.panelNpc = null; renderInfo() }

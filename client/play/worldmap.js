// 世界地圖、區域地圖與導航
  /* =========================================================
   * 【世界地圖】按 M（或右側選單「地圖」、點右上小地圖）開啟
   *   世界：15×15 野外棋盤＋中央主城，拖曳平移、滾輪／按鈕縮放；點一張地圖看資訊並可「導航」
   *         導航時路線畫在世界地圖上，遊戲中下一個要走的傳點會亮金光，畫面上方有導航列，可「自動前往」
   *   區域：目前所在地圖的全圖，標出 NPC、傳點、其他修士、妖獸；點地圖上的位置會自動走過去
   *   資料：/api/worldmap（伺服器 world.json 的摘要）；縮圖：img/world-atlas.jpg（town/atlas.py 產生）
   * ========================================================= */
  const WM_RING = ['#e7c35a', '#8fd46a', '#5fc3c8', '#6a9fe0', '#b07ae0', '#e07a9a', '#e0a05a', '#e05a5a']   // 第 0（主城）～7 圈的代表色
  const wm = { open: false, tab: 'world', data: null, byId: {}, atlas: null, homes: new Map(), zoom: 0, cx: 0, cy: 0, sel: null, hover: null, imgs: {}, drag: null }
  const wmImg = (url) => { let im = wm.imgs[url]; if (!im) { im = wm.imgs[url] = new Image(); im.src = url } return im }
  const wmCellOf = (id) => wm.byId[id] || null
  // 洞府、試煉塔都算在主城；宗門駐地算在入口所在的地圖
  const wmHere = () => {
    if (wm.byId[town.curMap]) return town.curMap
    const gate = inSectHome() && R.sectHomeOf?.(town.map?.sectHome)?.map
    return wm.byId[gate] ? gate : 'town'
  }
  const wmRealmTxt = (c) => (c.id === 'town' ? '主城・安全區' : `第 ${c.ring} 圈・${REALMS[c.realm]}期`)
  async function wmLoad() {
    const week = sectWarWeek()
    if (wm.data && wm.week === week) return true
    if (!wm.loading) wm.loading = wmFetch(week).finally(() => { wm.loading = null })
    return wm.loading
  }
  async function wmFetch(week) {
    const r = await api('worldmap', {}).catch(() => null)
    if (!r || !r.ok) { roTip('世界地圖載入失敗，請稍後再試'); return false }
    wm.data = r; wm.byId = {}
    wm.week = week
    wm.warMaps = new Set(r.warMaps || [])
    wm.homes = new Map((r.sectHomes || []).map((h) => [h.map, h]))   // 【宗門駐地】入口地圖 id → { sect, map, name }
    for (const c of r.cells) wm.byId[c.id] = c
    wm.atlas = new Image(); wm.atlas.src = './' + r.atlas
    return true
  }
  // 導航：BFS 找最少換圖次數的路線（傳點都是雙向）
  function wmRoute(from, to) {
    if (!wm.byId[from] || !wm.byId[to]) return null
    const prev = { [from]: null }, q = [from]
    while (q.length) {
      const id = q.shift()
      if (id === to) break
      for (const nx of wm.byId[id].links) if (!(nx in prev) && wm.byId[nx]) { prev[nx] = id; q.push(nx) }
    }
    if (!(to in prev)) return null
    const path = []
    for (let id = to; id != null; id = prev[id]) path.unshift(id)
    return path
  }
  const WM_HOME_TIP = '請先離開駐地，再使用導航'
  function navResetMove() {
    town.target = town.goalNpc = town.pending = town.aim = town.path = null
  }
  function navSet(id, auto) {
    if (inMijing()) return roTip('小秘境中無法導航')
    if (inSectHome()) { roTip(WM_HOME_TIP); return addLog(WM_HOME_TIP) }   // 地圖視窗會蓋住浮動提示，紀錄也寫一筆
    const c = wmCellOf(id); if (!c) return
    if (id === town.curMap) { town.nav = null; return roTip('你就在這裡') }
    if (auto) navResetMove()
    town.nav = { to: id, auto: !!auto }; town.navMap = town.curMap; town.navExpect = null; town.navSig = ''
    addLog(`🧭 開始導航：前往「${c.name}」（${wmRealmTxt(c)}）${c.realm > state.realm ? '——此地妖獸遠比你強大，務必小心！' : ''}`, c.realm > state.realm ? 'danger' : 'gold')
    wmPanel()
  }
  function navClear(msg) { if (!town.nav) return; town.nav = null; if (msg) addLog(msg); wmPanel() }
  // 目前地圖上，導航要走的下一個傳點的目的地（洞府、試煉塔要先回主城）
  function navNext() {
    const n = town.nav
    if (!n || !wm.data) return null
    if (!wm.byId[town.curMap]) return 'town'
    const r = wmRoute(town.curMap, n.to)
    return r && r.length > 1 ? r[1] : null
  }
  function navPortal() {
    const nx = navNext(), m = town.map
    return nx && m && m.deco ? (m.deco.portals || []).find((p) => p.to === nx) || null : null
  }
  // 每幀檢查：抵達目的地、自動前往、導航列
  function navTick(t) {
    const n = town.nav, bar = $('navBar')
    if (n && town.navMap !== town.curMap) {   // 換了地圖：不是導航預期的下一站（例如戰敗被送回主城）就暫停自動前往
      if (n.auto && town.navMap && town.curMap !== town.navExpect && town.curMap !== n.to) { n.auto = false; addLog('🧭 你不在預定的路線上，自動前往已暫停。', 'danger') }
      town.navMap = town.curMap
    }
    if (n) town.navExpect = navNext()
    if (n && town.curMap === n.to) { addLog(`🧭 已抵達「${wm.byId[n.to].name}」。`, 'gold'); town.nav = null; wmPanel() }
    if (bar) {
      const nx = town.nav ? navNext() : null
      const sig = town.nav ? `${town.nav.to}|${town.curMap}|${town.nav.auto}|${nx}` : ''
      if (sig !== town.navSig) {
        town.navSig = sig
        bar.hidden = !town.nav
        if (town.nav) {
          const r = wm.byId[town.curMap] ? wmRoute(town.curMap, town.nav.to) : null, left = r ? r.length - 1 : '?'
          const nxTxt = inMijing() ? '擊敗所有妖獸與秘境守衛即可通關' : inSectHome() ? '先離開駐地' : !nx ? '找不到路線' : !navPortal() ? `先回主城（按 ${esc(keyLabel('b'))}）` : `下一站「${wm.byId[nx] ? wm.byId[nx].name : '主城'}」`
          bar.innerHTML = `<span>🧭 前往「<b>${esc(wm.byId[town.nav.to].name)}</b>」・${nxTxt}${r ? `・還有 ${left} 站` : ''}</span>
            <button type="button" class="small-btn" data-nav="auto">${town.nav.auto ? '⏸ 停止自動' : '▶ 自動前往'}</button><button type="button" class="small-btn" data-nav="map">地圖</button><button type="button" class="small-btn" data-nav="x" aria-label="取消導航">✕</button>`
        }
      }
    }
    if (inMijing() || !town.nav || !town.nav.auto || t - (town.navAt || 0) < 400) return
    town.navAt = t
    if (town.casting || town.warping || town.target != null || (town.path && town.path.length)) return
    if (inSectHome()) { town.nav.auto = false; return roTip(WM_HOME_TIP) }
    const p = navPortal()
    if (p) roGo(p.x, p.y)
    else if (navNext() === 'town' && town.curMap !== 'town') { town.nav.auto = false; roTip(`請先回主城（按 ${keyLabel('b')}），再繼續導航`) }
  }
  let wmRequest = 0
  function wmToggle(force, tab) {
    const request = ++wmRequest
    const open = force == null ? !wm.open : force
    if (open && !town.wrap) return
    const win = $('wmWin')
    if (!open) {
      if (wm.open) resetTownTouches()
      wm.open = false
      if (win) win.hidden = true
      return
    }
    // 記錄開圖前的視窗狀態，載入期間若已切換視窗就不再開啟地圖。
    const panel = state.townPanel, bag = bagOpen(), core = orpgCoreOpen()
    wmLoad().then((ok) => {
      if (!ok || request !== wmRequest || !win || win !== $('wmWin') || !town.wrap) return
      if (panel !== state.townPanel || bag !== bagOpen() || core !== orpgCoreOpen()) return
      const here = wmCellOf(wmHere())
      if (!here) return
      resetTownTouches()
      if (typeof closeInventoryWindows === 'function') closeInventoryWindows()
      else closeBagPanel()
      if (state.townPanel) closeTownPanel()
      if (orpgCoreOpen()) orpgToggleCore(false)
      $('help-modal').hidden = true
      if ($('settingsWin')?.open) $('settingsWin').close()
      wm.open = true
      if (tab) wm.tab = tab
      wm.sel = here.id
      win.hidden = false
      wmSize()
      wm.zoom = Math.max(70, Math.min(320, wm.cvW / 5.2)); wm.cx = here.gx; wm.cy = here.gy
      wmPanel(); wmTabs()
      if (!wm.raf) wm.raf = requestAnimationFrame(wmFrame)
    })
  }
  function wmSize() {
    const cv = $('wmCv'); if (!cv) return
    const r = cv.parentNode.getBoundingClientRect(), dpr = Math.min(2, window.devicePixelRatio || 1)
    wm.cvW = r.width; wm.cvH = r.height
    cv.width = Math.round(r.width * dpr); cv.height = Math.round(r.height * dpr); wm.dpr = dpr
  }
  function wmTabs() { for (const b of document.querySelectorAll('[data-wm-tab]')) b.setAttribute('aria-pressed', b.dataset.wmTab === wm.tab) }
  function wmFrame(t) {
    wm.raf = 0
    if (!wm.open) return
    const cv = $('wmCv'); if (!cv) return
    if (skipFrame(wm, t)) { wm.raf = requestAnimationFrame(wmFrame); return }
    const ctx = cv.getContext('2d'); ctx.setTransform(wm.dpr, 0, 0, wm.dpr, 0, 0)
    const W = wm.cvW, H = wm.cvH
    if (wm.panelMap !== town.curMap) { wm.panelMap = town.curMap; wmPanel() }   // 換了地圖：右側資訊跟著更新
    if (wm.tab === 'world') wmDrawWorld(ctx, W, H, t)
    else wmDrawRegion(ctx, W, H, t)
    wm.raf = requestAnimationFrame(wmFrame)
  }
  // ---- 世界檢視 ----
  const wmToS = (x, y) => [wm.cvW / 2 + (x - wm.cx) * wm.zoom, wm.cvH / 2 + (y - wm.cy) * wm.zoom / 1.4]
  const wmToW = (sx, sy) => [wm.cx + (sx - wm.cvW / 2) / wm.zoom, wm.cy + (sy - wm.cvH / 2) / (wm.zoom / 1.4)]
  const wmCellAt = (sx, sy) => { const [x, y] = wmToW(sx, sy), gx = Math.round(x), gy = Math.round(y); return wm.data.cells.find((c) => c.gx === gx && c.gy === gy) || null }
  function wmMeWorld() {   // 自己在世界座標上的位置
    if (inMijing()) return null
    const c = wmCellOf(wmHere()), m = town.map
    if (!c) return null
    if (c.id !== town.curMap || !m) return { x: c.gx, y: c.gy }
    return { x: c.gx - 0.5 + town.me.x / m.w, y: c.gy - 0.5 + town.me.y / m.h }
  }
  function wmLabel(ctx, txt, x, y, font, color, bg) {
    ctx.font = font; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'
    if (bg) { const w = ctx.measureText(txt).width + 10, h = parseInt(font.match(/(\d+)px/)[1]) + 6; ctx.fillStyle = bg; ctx.beginPath(); ctx.roundRect ? ctx.roundRect(x - w / 2, y - h / 2, w, h, 5) : ctx.rect(x - w / 2, y - h / 2, w, h); ctx.fill() }
    ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(0,0,0,.85)'; ctx.strokeText(txt, x, y); ctx.fillStyle = color; ctx.fillText(txt, x, y)
  }
  function wmDrawWorld(ctx, W, H, t) {
    const d = wm.data, cw = wm.zoom, ch = cw / 1.4
    ctx.fillStyle = '#0c1218'; ctx.fillRect(0, 0, W, H)
    const atlasOk = wm.atlas && wm.atlas.complete && wm.atlas.naturalWidth > 0, big = cw > 240
    for (const c of d.cells) {
      const [x, y] = wmToS(c.gx - 0.5, c.gy - 0.5)
      if (x > W || y > H || x + cw < 0 || y + ch < 0) continue
      let ok = false
      if (big) { const im = wmImg(c.bg); if (im.complete && im.naturalWidth) { ctx.drawImage(im, x, y, cw + 0.5, ch + 0.5); ok = true } }
      if (!ok && atlasOk) ctx.drawImage(wm.atlas, (c.gx + 7) * d.cw, (c.gy + 7) * d.ch, d.cw, d.ch, x, y, cw + 0.5, ch + 0.5)
      if (c.realm > state.realm) { ctx.fillStyle = `rgba(70,0,0,${Math.min(0.5, 0.14 + 0.09 * (c.realm - state.realm))})`; ctx.fillRect(x, y, cw, ch) }   // 境界不夠的地方偏紅偏暗
      ctx.strokeStyle = 'rgba(0,0,0,.6)'; ctx.lineWidth = 1; ctx.strokeRect(x + 0.5, y + 0.5, cw - 1, ch - 1)
    }
    // 各圈外框與標籤
    for (let r = 1; r <= 7; r++) {
      const [x0, y0] = wmToS(-r - 0.5, -r - 0.5), [x1, y1] = wmToS(r + 0.5, r + 0.5)
      ctx.strokeStyle = WM_RING[r]; ctx.globalAlpha = 0.75; ctx.lineWidth = 2; ctx.strokeRect(x0, y0, x1 - x0, y1 - y0); ctx.globalAlpha = 1
      wmLabel(ctx, `第 ${r} 圈・${REALMS[r - 1]}期`, x0 + 52, y0 + 9, 'bold 11px sans-serif', WM_RING[r], 'rgba(10,14,20,.8)')
    }
    // 傳點（相鄰兩圖之間的通道；縮得很小時不畫，免得蓋住地圖）
    const gate = Math.max(3, Math.min(8, cw * 0.05))
    if (cw >= 70) for (const c of d.cells) for (const to of c.links) {
      const o = wm.byId[to]; if (!o || c.id > to) continue
      const [x, y] = wmToS((c.gx + o.gx) / 2, (c.gy + o.gy) / 2)
      if (x < -10 || y < -10 || x > W + 10 || y > H + 10) continue
      ctx.fillStyle = '#b48cff'; ctx.strokeStyle = '#fff'; ctx.lineWidth = 1.5
      ctx.beginPath(); ctx.moveTo(x, y - gate); ctx.lineTo(x + gate, y); ctx.lineTo(x, y + gate); ctx.lineTo(x - gate, y); ctx.closePath(); ctx.fill(); ctx.stroke()
    }
    // 導航路線
    const n = town.nav, route = n && !inMijing() && !inSectHome() ? wmRoute(wmHere(), n.to) : null
    if (route && route.length > 1) {
      ctx.save(); ctx.strokeStyle = '#ffd27a'; ctx.lineWidth = Math.max(2.5, cw * 0.03); ctx.setLineDash([10, 7]); ctx.lineDashOffset = -t / 40; ctx.lineCap = 'round'
      ctx.beginPath(); route.forEach((id, i) => { const c = wm.byId[id], [x, y] = wmToS(c.gx, c.gy); i ? ctx.lineTo(x, y) : ctx.moveTo(x, y) }); ctx.stroke(); ctx.restore()
      const dc = wm.byId[n.to], [fx, fy] = wmToS(dc.gx, dc.gy)
      ctx.font = `${Math.max(18, Math.min(34, cw * 0.22))}px sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'bottom'; ctx.fillText('🚩', fx + 4, fy + 2)
    }
    // 【宗門駐地】標在格子右下角，先畫；左上角的爭鋒標示後畫，縮到最小時也不會被蓋住
    for (const h of wm.homes.values()) {
      const c = wmCellOf(h.map); if (!c) continue
      const [x, y] = wmToS(c.gx + .5, c.gy + .5)
      if (x < 0 || y < 0 || x - cw > W || y - ch > H) continue
      const mine = h.sect === state.sect
      const size = Math.max(8, Math.min(mine ? 17 : 13, Math.round(ch * (mine ? .3 : .24))))
      const text = mine && cw >= 140 ? '🏯 本宗' : '🏯', font = `bold ${size}px sans-serif`
      ctx.font = font
      const w = ctx.measureText(text).width + 10
      if (mine) {
        ctx.strokeStyle = `rgba(255,210,87,${.65 + .35 * Math.sin(t / 300)})`; ctx.lineWidth = 3
        ctx.strokeRect(x - cw + 6, y - ch + 6, cw - 12, ch - 12)
      }
      wmLabel(ctx, text, x - w / 2 - 4, y - size / 2 - 6, font, '#fff', mine ? '#c98a12' : '#1f6b56')
    }
    // 爭奪地圖內框留出選取框的位置
    for (const id of wm.warMaps) {
      const c = wmCellOf(id); if (!c) continue
      const [x, y] = wmToS(c.gx - .5, c.gy - .5)
      ctx.strokeStyle = '#ff9999'; ctx.lineWidth = 2
      ctx.strokeRect(x + 3, y + 3, cw - 6, ch - 6)
      const size = Math.min(16, Math.round(ch * .58))
      wmLabel(ctx, '⚔', x + size / 2 + 5, y + size / 2 + 3, `bold ${size}px sans-serif`, '#fff', '#aa2020')
    }
    // 選取、滑過
    for (const [id, col, lw] of [[wm.hover && wm.hover.id, 'rgba(255,255,255,.85)', 2], [wm.sel, '#ffd27a', 3]]) {
      const c = id && wm.byId[id]; if (!c) continue
      const [x, y] = wmToS(c.gx - 0.5, c.gy - 0.5)
      ctx.strokeStyle = col; ctx.lineWidth = lw; ctx.strokeRect(x + 1.5, y + 1.5, cw - 3, ch - 3)
    }
    // 地圖名稱
    if (cw >= 62) {
      const fs = Math.round(Math.max(10, Math.min(16, cw * 0.1)))
      for (const c of d.cells) {
        const [x, y] = wmToS(c.gx, c.gy)
        if (x < -cw || y < -ch || x > W + cw || y > H + ch) continue
        const town0 = c.id === 'town'
        wmLabel(ctx, c.name, x, y - (cw >= 120 ? fs * 0.45 : 0), `bold ${town0 ? fs + 2 : fs}px sans-serif`, town0 ? '#ffd27a' : '#f2ecd8')
        if (cw >= 120) wmLabel(ctx, town0 ? '主城' : `${REALMS[c.realm]}期`, x, y + fs * 0.85, `${Math.max(9, fs - 3)}px sans-serif`, c.realm > state.realm ? '#ff9f8f' : WM_RING[c.ring])
      }
    } else { const c = wm.byId.town, [x, y] = wmToS(c.gx, c.gy); wmLabel(ctx, c.name, x, y, 'bold 12px sans-serif', '#ffd27a') }
    // 自己的位置
    const me = wmMeWorld()
    if (me) {
      const [x, y] = wmToS(me.x, me.y), pulse = 0.5 + 0.5 * Math.sin(t / 220)
      ctx.strokeStyle = `rgba(255,210,122,${0.9 - pulse * 0.6})`; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(x, y, 8 + pulse * 10, 0, 7); ctx.stroke()
      ctx.fillStyle = '#ffd27a'; ctx.strokeStyle = '#3a2508'; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(x, y, 6, 0, 7); ctx.fill(); ctx.stroke()
      wmLabel(ctx, town.curMap === 'cave' ? '你（洞府中）' : inSectHome() ? '你（宗門駐地中）' : town.map && town.map.tower ? '你（試煉塔中）' : '你', x, y - 18, 'bold 12px sans-serif', '#ffd27a', 'rgba(10,14,20,.75)')
    }
    // 滑過時的名稱提示（縮小時看不到名稱）
    if (wm.hover && cw < 62 && wm.mouse) wmLabel(ctx, `${wm.hover.name}・${wmRealmTxt(wm.hover)}`, wm.mouse.x, wm.mouse.y - 18, 'bold 12px sans-serif', '#fff', 'rgba(10,14,20,.85)')
  }
  // ---- 區域檢視：目前地圖的全圖 ----
  function wmRegionFit(W, H) {
    const m = town.map, k = Math.min((W - 24) / m.w, (H - 24) / m.h)
    return { k, ox: (W - m.w * k) / 2, oy: (H - m.h * k) / 2 }
  }
  function wmDrawRegion(ctx, W, H, t) {
    const m = town.map
    ctx.fillStyle = '#0c1218'; ctx.fillRect(0, 0, W, H)
    if (!m) return
    const { k, ox, oy } = wmRegionFit(W, H), P = (x, y) => [ox + x * k, oy + y * k]
    const bgi = m.id === 'town' ? townMapBackground : m.bg ? (towerBgImgs[m.bg] || wmImg(m.bg)) : null
    if (bgi && bgi.complete && bgi.naturalWidth) ctx.drawImage(bgi, ox, oy, m.w * k, m.h * k)
    else {
      if (!m._mini) { const c = document.createElement('canvas'); c.width = m.w * 2; c.height = m.h * 2; const g = c.getContext('2d'); for (let y = 0; y < m.h; y++) for (let x = 0; x < m.w; x++) { g.fillStyle = MINI_C[m.rows[y][x]] || MINI_C['.']; g.fillRect(x * 2, y * 2, 2, 2) } m._mini = c }
      ctx.drawImage(m._mini, ox, oy, m.w * k, m.h * k)
    }
    ctx.strokeStyle = 'rgba(231,195,90,.6)'; ctx.lineWidth = 2; ctx.strokeRect(ox, oy, m.w * k, m.h * k)
    gatherDots(ctx, m, P, 3.4)
    // 妖獸、其他修士
    for (const o of Object.values(town.mobs)) if (o.st !== 2) { const [x, y] = P(o.x, o.y); ctx.fillStyle = '#ff5a4a'; ctx.beginPath(); ctx.arc(x, y, 2.6, 0, 7); ctx.fill() }
    for (const [n, o] of Object.entries(town.players)) if (n !== net.name) { const [x, y] = P(o.x, o.y); ctx.fillStyle = '#7fc8ff'; ctx.strokeStyle = '#0a1a2a'; ctx.lineWidth = 1; ctx.beginPath(); ctx.arc(x, y, 3.5, 0, 7); ctx.fill(); ctx.stroke() }
    // 傳點（導航的下一站亮金光）
    const np = navPortal()
    for (const p of (m.deco && m.deco.portals) || []) {
      if (!p.to) continue
      const [x, y] = P(p.x, p.y), hot = p === np, pulse = 0.5 + 0.5 * Math.sin(t / 200)
      if (hot) { ctx.strokeStyle = `rgba(255,210,122,${1 - pulse * 0.6})`; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(x, y, 10 + pulse * 8, 0, 7); ctx.stroke() }
      ctx.fillStyle = hot ? '#ffd27a' : '#b48cff'; ctx.strokeStyle = '#fff'; ctx.lineWidth = 1.5
      ctx.beginPath(); ctx.moveTo(x, y - 7); ctx.lineTo(x + 7, y); ctx.lineTo(x, y + 7); ctx.lineTo(x - 7, y); ctx.closePath(); ctx.fill(); ctx.stroke()
      const lx = Math.max(ox + 50, Math.min(ox + m.w * k - 50, x)), ly = y < oy + 20 ? y + 18 : y - 16
      wmLabel(ctx, `${hot ? '🧭 ' : '➜ '}${p.name}`, lx, ly, 'bold 12px sans-serif', hot ? '#ffd27a' : '#e8dcff', 'rgba(10,14,20,.78)')
    }
    // 【宗門駐地】入口、建築、出口
    for (const s of sectSpots(m)) {
      const [x, y] = P(s.x, s.y)
      drawSectDot(ctx, s, x, y, 9)
      wmLabel(ctx, s.name, x, y - 15, 'bold 12px sans-serif', '#d8ffe9', 'rgba(10,14,20,.78)')
    }
    // NPC、設施
    for (const n of m.npcs) { const [x, y] = P(n.x, n.y); ctx.fillStyle = '#ffd27a'; ctx.strokeStyle = '#3a2508'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.arc(x, y, 4, 0, 7); ctx.fill(); ctx.stroke(); wmLabel(ctx, n.name, x, y - 12, '11px sans-serif', '#ffe9b0', 'rgba(10,14,20,.7)') }
    // 自動走路的目的地
    if (town.path && town.path.length) { const e = town.path[town.path.length - 1], [x, y] = P(e.x, e.y); ctx.strokeStyle = '#9be39b'; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(x, y, 6, 0, 7); ctx.stroke(); ctx.beginPath(); ctx.moveTo(x - 4, y); ctx.lineTo(x + 4, y); ctx.moveTo(x, y - 4); ctx.lineTo(x, y + 4); ctx.stroke() }
    // 自己
    const [x, y] = P(town.me.x, town.me.y), pulse = 0.5 + 0.5 * Math.sin(t / 220)
    ctx.strokeStyle = `rgba(255,210,122,${0.9 - pulse * 0.6})`; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(x, y, 8 + pulse * 9, 0, 7); ctx.stroke()
    ctx.fillStyle = '#ffd27a'; ctx.strokeStyle = '#3a2508'; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(x, y, 6, 0, 7); ctx.fill(); ctx.stroke()
    wmLabel(ctx, '你', x, y - 18, 'bold 12px sans-serif', '#ffd27a', 'rgba(10,14,20,.75)')
  }
  // ---- 右側資訊欄 ----
  const wmWarInfo = c => c && wm.warMaps.has(c.id) ? `<p class="xs" style="color:var(--tone-danger);margin:5px 0">⚔ 本週宗門爭鋒爭奪地圖：在此擊殺妖獸可為宗門賺取 ${c.ring} 分</p>` : ''
  function wmHomeInfo(c) {   // 【宗門駐地】
    const h = c && wm.homes.get(c.id)
    return h ? `<p class="xs" style="margin:5px 0;color:var(${h.sect === state.sect ? '--tone-gold' : '--primary'})">🏯 ${esc(h.name)}（只限本宗弟子）</p>` : ''
  }
  function wmPanel() {
    const el = $('wmInfo'); if (!el || !wm.data) return
    if (wm.tab === 'region') {
      const m = town.map, c = wmCellOf(town.curMap)
      el.innerHTML = `<b style="font-size:15px;color:var(--accent)">${esc((m && m.name) || '')}</b>
        <p class="xs muted" style="margin:4px 0 8px">${inMijing() ? '你正在小秘境中' : inSectHome() ? '宗門駐地・安全區' : c ? wmRealmTxt(c) : town.curMap === 'cave' ? '個人洞府' : m && m.tower ? '試煉塔' : ''}</p>
        ${wmWarInfo(c)}${wmHomeInfo(c)}
        <p class="xs" style="line-height:1.9">點地圖上的位置，角色會自動走過去。</p>
        <ul class="xs" style="list-style:none;padding:0;margin:8px 0 0;line-height:2">
          <li><span style="color:var(--tone-gold)">●</span> 你　<span style="color:var(--tone-gold)">●</span> NPC／設施</li><li><span style="color:var(--tone-purple)">◆</span> 傳點（金色＝導航下一站）</li>
          <li><span style="color:var(--tone-info-2)">●</span> 其他修士　<span style="color:var(--tone-alert)">●</span> 妖獸</li></ul>${wmNavHtml()}`
      return
    }
    const c = wmCellOf(wm.sel) || wmCellOf(wmHere()), here = c.id === wmHere() && wm.byId[town.curMap]
    const danger = c.realm > state.realm ? `<p class="xs" style="color:var(--tone-danger);margin-top:4px">⚠ 此地是${REALMS[c.realm]}期的區域，妖獸遠比你強大</p>` : ''
    const mons = c.mons.length ? `<ul style="list-style:none;padding:0;margin:4px 0 0">${c.mons.map((o) => `<li class="xs" style="line-height:1.9">${o.i} ${esc(o.n)} <span class="muted">氣血 ${o.hp.toLocaleString()}</span></li>`).join('')}</ul>` : '<p class="xs muted">沒有妖獸，安全區。</p>'
    const links = c.links.map((id) => wm.byId[id]).filter(Boolean).map((o) => `<button type="button" class="small-btn" data-wm-sel="${o.id}" style="margin:2px">${esc(o.name)}</button>`).join('')
    const nav = inMijing() ? '<p class="xs" style="color:var(--tone-gold)">你正在小秘境中</p>' : here ? '<p class="xs" style="color:var(--tone-gold);margin-top:8px">📍 你在這裡</p>'
      : `${inSectHome() ? `<p class="xs" style="color:var(--tone-gold);margin-top:8px">${WM_HOME_TIP}</p>` : ''}<div class="actions" style="justify-content:flex-start;gap:6px;margin-top:10px;flex-wrap:wrap"><button type="button" class="small-btn" data-wm-nav="go" style="border-color:var(--accent);color:var(--accent)">🧭 導航到這裡</button><button type="button" class="small-btn" data-wm-nav="auto">▶ 自動前往</button></div>`
    const route = !inMijing() && !inSectHome() && !here ? wmRoute(wmHere(), c.id) : null
    el.innerHTML = `<b style="font-size:16px;color:${c.id === 'town' ? 'var(--tone-gold)' : 'var(--accent)'}">${esc(c.name)}</b>
      <p class="xs" style="margin:2px 0 0;color:var(--primary)">${wmRealmTxt(c)}</p>${wmWarInfo(c)}${wmHomeInfo(c)}${danger}
      ${c.ring > 0 ? `<p class="xs" style="margin:4px 0 0">${c.ring >= 3 ? '妖獸會主動攻擊' : '妖獸不會主動攻擊'}</p>` : ''}
      ${route ? `<p class="xs muted" style="margin-top:4px">從這裡出發要換 ${route.length - 1} 次地圖</p>` : ''}
      ${nav}
      <h4 class="xs" style="margin:12px 0 2px;color:var(--accent);letter-spacing:.15em">妖獸</h4>${mons}
      <h4 class="xs" style="margin:12px 0 2px;color:var(--accent);letter-spacing:.15em">相連地圖</h4><div>${links}</div>${wmNavHtml()}
      <p class="xs" style="color:var(--tone-danger)">⚔ 宗門爭鋒爭奪地圖</p>${wm.homes.size ? '<p class="xs" style="color:var(--primary)">🏯 宗門駐地（金色＝本宗）</p>' : ''}`
  }
  const wmNavHtml = () => (!inMijing() && town.nav ? `<div class="card" style="margin-top:12px;padding:8px"><span class="xs">🧭 導航中：前往「${esc(wm.byId[town.nav.to].name)}」</span><div class="actions" style="justify-content:flex-start;gap:6px;margin-top:6px"><button type="button" class="small-btn" data-wm-nav="toggle">${town.nav.auto ? '⏸ 停止自動' : '▶ 自動前往'}</button><button type="button" class="small-btn" data-wm-nav="clear">取消導航</button></div></div>` : '')
  function wmBind(w) {
    const cv = w.querySelector('#wmCv')
    const pos = (e) => { const r = cv.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top } }
    cv.addEventListener('pointerdown', (e) => {
      const p = pos(e)
      if (wm.tab === 'region') {
        const m = town.map; if (!m) return
        const { k, ox, oy } = wmRegionFit(wm.cvW, wm.cvH), x = (p.x - ox) / k, y = (p.y - oy) / k
        if (x < 0 || y < 0 || x > m.w || y > m.h) return
        if (town.nav) town.nav.auto = false
        navResetMove()
        if (roGo(x, y)) town.marker = { x, y, t0: performance.now() }; else roTip('走不過去')
        return
      }
      wm.drag = { x: p.x, y: p.y, cx: wm.cx, cy: wm.cy, moved: false, id: e.pointerId }
      cv.setPointerCapture(e.pointerId)
    })
    cv.addEventListener('pointermove', (e) => {
      const p = pos(e); wm.mouse = p
      if (wm.tab !== 'world' || !wm.data) return
      const g = wm.drag
      if (g) {
        if (Math.hypot(p.x - g.x, p.y - g.y) > 4) g.moved = true
        wm.cx = g.cx - (p.x - g.x) / wm.zoom; wm.cy = g.cy - (p.y - g.y) / (wm.zoom / 1.4)
        wm.cx = Math.max(-7.5, Math.min(7.5, wm.cx)); wm.cy = Math.max(-7.5, Math.min(7.5, wm.cy))
      }
      wm.hover = wmCellAt(p.x, p.y)
      cv.style.cursor = g && g.moved ? 'grabbing' : wm.hover ? 'pointer' : 'grab'
    })
    const up = (e) => {
      const g = wm.drag; wm.drag = null
      if (!g || g.moved || wm.tab !== 'world') return
      const c = wmCellAt(g.x, g.y); if (c) { wm.sel = c.id; wmPanel() }
    }
    cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', () => { wm.drag = null })
    cv.addEventListener('pointerleave', () => { wm.hover = null })
    cv.addEventListener('wheel', (e) => { e.preventDefault(); if (wm.tab === 'world') wmZoom(e.deltaY < 0 ? 1.18 : 1 / 1.18, pos(e)) }, { passive: false })
    w.querySelector('#wmHead').addEventListener('click', (e) => {
      const b = e.target.closest('button'); if (!b) return
      if (b.dataset.wmTab) { wm.tab = b.dataset.wmTab; wmTabs(); wmPanel(); return }
      const a = b.dataset.wm
      if (a === 'close') wmToggle(false)
      if (a === 'in') wmZoom(1.3); if (a === 'out') wmZoom(1 / 1.3)
      if (a === 'me') { const c = wmCellOf(wmHere()); wm.cx = c.gx; wm.cy = c.gy; wm.sel = c.id; wmPanel() }
    })
    w.querySelector('#wmInfo').addEventListener('click', (e) => {
      const s = e.target.closest('[data-wm-sel]'); if (s) { const c = wm.byId[s.dataset.wmSel]; wm.sel = c.id; wm.cx = c.gx; wm.cy = c.gy; return wmPanel() }
      const n = e.target.closest('[data-wm-nav]'); if (!n) return
      const a = n.dataset.wmNav
      if (a === 'go' || a === 'auto') navSet(wm.sel, a === 'auto')
      if (a === 'toggle' && town.nav) { town.nav.auto = !town.nav.auto; if (town.nav.auto) navResetMove(); wmPanel() }
      if (a === 'clear') navClear('🧭 已取消導航。')
      if (a === 'auto') wmToggle(false)
    })
  }
  const wmMinZoom = () => Math.max(24, Math.min(wm.cvW / 15.4, wm.cvH * 1.4 / 15.4))   // 最小縮放：整個世界剛好放得下
  function wmZoom(f, at) {
    if (!wm.data) return
    const p = at || { x: wm.cvW / 2, y: wm.cvH / 2 }, [wx, wy] = wmToW(p.x, p.y)
    wm.zoom = Math.max(wmMinZoom(), Math.min(900, wm.zoom * f))
    const [nx, ny] = wmToW(p.x, p.y)
    wm.cx = Math.max(-7.5, Math.min(7.5, wm.cx + wx - nx)); wm.cy = Math.max(-7.5, Math.min(7.5, wm.cy + wy - ny))
  }
  // 遊戲畫面裡：導航要走的傳點上方加一道金色光柱
  function navDrawPortal(ctx) {
    const p = navPortal(); if (!p) return
    const { x, y } = hdPoint(p.x, p.y)
    const t = (town.lastT || performance.now()) / 1000
    const g = ctx.createLinearGradient(0, y - 150, 0, y)
    g.addColorStop(0, 'rgba(255,210,122,0)'); g.addColorStop(1, 'rgba(255,210,122,.45)')
    ctx.fillStyle = g; ctx.fillRect(x - 14, y - 150, 28, 150)
    ctx.save(); ctx.translate(x, y); ctx.scale(1, 0.45); ctx.rotate(t * 1.2)
    ctx.strokeStyle = 'rgba(255,215,120,.95)'; ctx.lineWidth = 4; ctx.setLineDash([14, 10]); ctx.beginPath(); ctx.arc(0, 0, 36 + Math.sin(t * 3) * 3, 0, 7); ctx.stroke(); ctx.restore()
    tagDraw(ctx, tagImage('🧭 導航', 'gold', 13, 12, 20, true), x, y - 160 + Math.sin(t * 2.5) * 4)
  }
  window.addEventListener('resize', () => { if (wm.open) wmSize() })


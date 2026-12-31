// 主迴圈、鍵盤滑鼠、移動、鎖定、詠唱、快捷列
  const gatherHeight = 1.7
  let gatherMap = null, gatherNodes = [], gatherJob = null
  let gatherTimer, gatherRetry, gatherFailures = 0, gatherUp
  let gatherLoading = null, gatherPending = false, gatherUnsupported = false

  function gatherNodeHeight(n) {
    return gatherHeight * (n.corpse ? .9 : n.resource.kind === 'wood' ? 1.5 : 1)
  }

  // 查詢期間收到的推播與移除優先，避免舊快照覆蓋或復活獸屍。
  function corpseAdd({ m, node }) {
    if (m !== town.curMap || !town.map || !node?.corpse || !R.LIFE_NODES[node.t]?.corpse) return
    if (town.map !== gatherMap) gatherMapSync(town.map)
    gatherLoading?.changed.add(node.i)
    const now = performance.now()
    let n = gatherNodes.find(o => o.i === node.i)
    if (!n) gatherNodes.push(n = {})
    Object.assign(n, node, { resource: R.LIFE_NODES[node.t], ready: now, expire: now + node.ttl })
    // 與伺服器同步，每張地圖只保留編號最大的八具獸屍。
    const corpses = gatherNodes.filter(o => o.corpse)
    if (corpses.length > 8) {
      const oldest = corpses.reduce((a, b) => Number(a.i) < Number(b.i) ? a : b)
      const gathering = gatherJob?.node === oldest
      corpseRemove(oldest)
      if (gathering) roTip('獸屍已消散')
    }
    gatherArtLoad()
  }

  function corpseRemove(n) {
    gatherLoading?.changed.add(n.i)
    gatherNodes = gatherNodes.filter(o => o !== n)
    if (gatherJob?.node === n) gatherJob = town.path = null
  }

  function corpseExpire(t) {
    for (const n of gatherNodes) {
      if (n.corpse && t >= n.expire && !(gatherJob?.node === n && gatherJob.busy)) corpseRemove(n)
    }
  }

  function gatherMapSync(map) {
    const reconnect = net.up && !gatherUp
    if (net.up && (gatherUp === false || awayWhileOffline)) sendPlayAway()
    gatherUp = net.up
    if (map === gatherMap && !reconnect) return
    if (map !== gatherMap) {
      gatherStop()
      gatherMap = map
      gatherNodes = []
    }
    clearTimeout(gatherTimer)
    clearTimeout(gatherRetry)
    gatherFailures = 0
    gatherLoading?.abort()
    if (map) gatherRefresh(map)
  }

  async function gatherRefresh(map) {
    if (!map || map !== gatherMap || map !== town.map || gatherUnsupported) return
    if (gatherLoading) { gatherPending = true; return }
    clearTimeout(gatherTimer)
    clearTimeout(gatherRetry)
    const controller = gatherLoading = new AbortController()
    controller.changed = new Set()
    try {
      // 共用的 api 會捨棄狀態碼，這裡需區分舊版伺服器與暫時斷線。
      const response = await fetch('/api/nodes', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token: net.token }), signal: controller.signal
      })
      if (response.status === 404) { gatherUnsupported = true; return }
      const r = response.ok && await response.json()
      if (controller.signal.aborted || map !== gatherMap || map !== town.map || gatherPending) return
      if (!r?.ok || r.m !== town.curMap || !Array.isArray(r.nodes)) throw new Error('採集點資料不完整')
      gatherFailures = 0
      const now = performance.now()
      // 重生時重新取得靈韻與次數，保留正在操作的點位物件。
      const old = new Map(gatherNodes.map(n => [n.i, n]))
      const bodies = gatherNodes.filter(n => n.corpse)
      gatherNodes = r.nodes.filter(n => !n.corpse).map(n => {
        const prev = old.get(n.i)
        const resetAt = n.reset > 0 ? now + n.reset : 0
        return Object.assign(prev || {}, n, { left: n.left ?? 1, max: n.max ?? 1, r: n.r ?? 0,
          resetAt, ready: now + (n.wait || 0), resource: R.LIFE_NODES[n.t] })
      }).filter(n => n.resource).concat(bodies)
      for (const node of r.nodes) {
        if (node.corpse && !controller.changed.has(node.i)) corpseAdd({ m: r.m, node })
      }
      corpseExpire(now)
      gatherSchedule(map)
      if (gatherNodes.length) gatherArtLoad()
    } catch {
      if (!controller.signal.aborted && map === gatherMap && map === town.map) {
        const delay = [2000, 5000, 10000][gatherFailures++] ?? 15000
        gatherRetry = setTimeout(() => gatherRefresh(map), delay)
      }
    } finally {
      gatherLoading = null
      if (gatherPending) {
        gatherPending = false
        gatherRefresh(gatherMap)
      }
    }
  }

  function gatherSchedule(map) {
    if (gatherUnsupported || gatherFailures || map !== gatherMap) return
    clearTimeout(gatherTimer)
    const now = performance.now()
    let next = Infinity
    for (const n of gatherNodes) {
      if (n.corpse) continue
      if (n.ready > now) next = Math.min(next, n.ready)
      if (n.resetAt) next = Math.min(next, n.resetAt)
    }
    if (next < Infinity) gatherTimer = setTimeout(() => {
      if (map === gatherMap) gatherRefresh(map)
    }, next - now + 50)
  }

  function gatherError(n) {
    try { R.gatherCheck(state, n.t) } catch (e) { return e.message || String(e) }
    return ''
  }

  function gatherNeed({ t, resource: { kind, lv, ring } }) {
    if (!R.toolFor(state, t)) return '需' + R.ITEMS[R.toolId(kind, ring)].name
    return (state.life?.[kind]?.lv || 1) < lv ? '需' + R.LIFE[kind].name + ' ' + lv + ' 級' : ''
  }

  function gatherNear(t) {
    if (!gatherNodes.length || gatherJob || town.casting || state.hp <= 0) return null
    let best = null, range = Infinity, danger
    for (const n of gatherNodes) {
      if (n.ready > t || gatherNeed(n)) continue
      const d = Math.hypot(n.x - town.me.x, n.y - town.me.y)
      if (d > range || d > (n.corpse ? 3 : R.GATHER.range)) continue
      if (n.corpse) {
        // 妖獸快照只有追擊狀態，未提供追擊對象。
        danger ??= town.target != null || Object.values(town.mobs).some(o =>
          o.st === 1 && Math.hypot(o.x - town.me.x, o.y - town.me.y) <= 4)
        if (danger) continue
      }
      range = d
      best = n
    }
    return best
  }

  function gatherHit(p, touch) {
    if (!gatherNodes.length || gatherMap !== town.map) return null
    for (const [name, o] of Object.entries(town.players)) {
      if (name !== net.name && Math.abs(p.x - o.x) < .7 && p.y > o.y - 1.5 && p.y < o.y + .3) return null
    }
    let hit = null, best = Infinity
    const min = touch ? 44 / (TS * town.cam.zoom) : 0
    const now = performance.now()
    for (const n of gatherNodes) {
      const radius = gatherNodeHeight(n) / 2
      const d = Math.hypot(p.x - n.x, p.y - n.y + radius)
      if (d <= Math.max(radius + .07, min) && d < best && (n.ready <= now || d < radius)) {
        best = d
        hit = { node: n }
      }
    }
    return hit
  }

  function gatherSelect(n) {
    if (gatherMap !== town.map || town.casting || town.warping || townStoryOpen() || state.hp <= 0 || !gatherNodes.includes(n)) return
    if (n.ready > performance.now()) return roTip('採集點尚未重生')
    const error = gatherError(n)
    if (error) return roTip(error)
    if (gatherJob?.node === n) return
    gatherStop()
    if (town.nav) town.nav.auto = false
    town.stopPhoneAttack?.()
    town.keys.atk = town.pad.atk = false
    town.target = town.pending = town.goalNpc = town.path = town.marker = town.aim = null
    gatherJob = { node: n, map: town.map, m: town.curMap, label: R.LIFE[n.resource.kind].name }
  }

  function gatherStop() {
    if (!gatherJob) return
    const busy = gatherJob.busy
    gatherJob = town.path = null
    if (busy) roTip('採集中斷')
  }

  function gatherTick(dt, t) {
    const g = gatherJob, n = g.node
    if (state.hp <= 0 || town.casting || town.pending || town.target != null) { gatherStop(); return true }
    if (!g.busy) {
      if (!roApproach(n.x, n.y, R.GATHER.range, t)) {
        if (town.path?.length) roWalk(dt)
        else { gatherStop(); roTip('走不過去') }
        return true
      }
      // 等前一筆移動校正完成，開始請求一併同步最後位置。
      if (!town.sending) {
        const error = gatherError(n)
        if (error) { gatherStop(); roTip(error); return true }
        roFace(n.x, n.y)
        g.busy = true
        gatherRequest(g, 'start')
      }
    } else if (g.ms && !g.finishing && t >= g.start + g.ms) {
      g.finishing = true
      gatherRequest(g, 'finish')
    }
    return true
  }

  // 每次等待後檢查同一筆操作，避免舊回覆覆寫新地圖或新採集。
  function gatherCurrent(g) {
    if (gatherJob !== g) return false
    if (town.map === g.map && town.curMap === g.m && isOnline() && state.hp > 0 && !townStoryOpen()) return true
    gatherStop()
    return false
  }

  async function gatherRequest(g, step, retry = false) {
    const { x, y, f } = town.me
    const payload = { i: g.node.i, m: g.m, step }
    if (step === 'start') Object.assign(payload, { x, y, f })
    const r = await api('gather', payload)
    const gone = g.node.corpse && r.gone
    const current = gatherJob === g
    if (gone && g.map === gatherMap) {
      g.node.left = 0
      corpseRemove(g.node)
      if (!r.ok && current) roTip(r.error || '妖獸遺骸已消失')
    }
    // 移動只取消演出，伺服器已結算的收益仍須同步。
    if (step === 'finish' && r.ok) {
      showResult(r)
      if (!g.node.corpse && g.map === gatherMap && g.map === town.map && g.m === town.curMap) {
        const n = g.node, now = performance.now()
        n.left = r.left ?? 0
        n.max = r.max ?? n.max
        n.r = r.r ?? n.r
        n.ready = now + (r.wait ?? (n.left ? 0 : R.GATHER.respawnMs))
        if (r.reset != null) n.resetAt = r.reset > 0 ? now + r.reset : 0
        // 結算前送出的查詢可能仍帶有舊次數。
        if (gatherLoading) gatherPending = true
        gatherSchedule(g.map)
      }
    }
    if (gone ? !current || !r.ok || step !== 'finish' : !gatherCurrent(g)) return
    const now = performance.now()
    if (!g.node.corpse && !r.ok && r.wait && !r.left) { g.node.ready = now + r.wait; gatherSchedule(g.map) }
    if (!r.ok) {
      if (step === 'finish' && !retry && /尚未到|太早|操作太快/.test(r.error)) {
        setTimeout(() => { if (gatherCurrent(g)) gatherRequest(g, step, true) }, 200)
        return
      }
      gatherJob = null
      return roTip(r.interrupted ? '採集中斷' : r.error || '採集失敗')
    }
    if (step === 'start') {
      g.tool = R.TOOLS[R.toolFor(state, g.node.t)]
      g.start = now
      g.ms = r.ms
      return
    }
    const n = g.node
    g.busy = g.finishing = false
    g.ms = 0
    let delay = 0
    for (const { item, qty } of r.items) {
      townFloat(x, y, R.ITEMS[item].name + ' ×' + qty, '#afffa6', delay)
      delay += 300
    }
    townFloat(x, y, g.label + ' +' + r.xp, '#ffdf83', delay)
    if (!n.left) townFloat(x, y, '採集完成', '#ffe399', delay + 300)
    if (!gatherCurrent(g)) return
    const error = r.dur === 0 ? (R.ITEMS[r.tool]?.name || '工具') + '已損壞，請先修理。' : n.left && gatherError(n)
    if (!n.left || error) {
      gatherJob = null
      if (error) roTip(error)
    }
    // 尚有次數時由下一幀重新確認距離並開始。
  }

  function townMount() {
    const host = $('townHost'); if (!host && !town.big) return
    if (!INFO_SEC) { INFO_SEC = $('info-title').closest('section'); INFO_HOME = INFO_SEC.parentNode }
    if (!(town.big && state.townPanel)) infoSecHome()   // 先把面板放回原位，地圖才能塞回面板裡
    if (!town.wrap) {
      const w = document.createElement('div')
      w.innerHTML = `
        <div id="townHead" style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px"><b id="townTitle" style="color:var(--accent)">主城</b><button type="button" class="small-btn" id="townToggle"></button></div>
        <div id="townMain" style="display:flex;gap:12px;align-items:flex-start;justify-content:center;width:100%">
        <div id="townCol" style="display:flex;flex-direction:column;align-items:center;min-width:0;flex:0 1 auto;width:100%">
        <canvas id="townCv" style="width:100%;display:block;border-radius:10px;border:1px solid var(--border);background:#1d2b1f;touch-action:none" aria-label="主城地圖"></canvas>
        <div id="townBar" style="margin:8px 0 0;width:100%"></div>
        <div id="townPrompt" style="margin:8px 0;min-height:38px"></div>
        <div id="townPad" style="display:grid;grid-template-columns:repeat(3,56px);grid-template-rows:repeat(2,44px);gap:6px;justify-content:center;margin:6px 0">
          <span></span><button type="button" class="btn btn-ghost" style="padding:0;min-width:0;width:100%" data-pad="u" aria-label="上">▲</button><span></span>
          <button type="button" class="btn btn-ghost" style="padding:0;min-width:0;width:100%" data-pad="l" aria-label="左">◀</button><button type="button" class="btn btn-ghost" style="padding:0;min-width:0;width:100%" data-pad="d" aria-label="下">▼</button><button type="button" class="btn btn-ghost" style="padding:0;min-width:0;width:100%" data-pad="r" aria-label="右">▶</button>
        </div>
        <p class="xs muted" id="townHelp">滾動滑鼠滾輪可拉近、拉遠視角，按滑鼠中鍵恢復預設。手機可用兩指張開拉近、捏合拉遠。手機橫向時可用左下搖桿移動。滑鼠點地面移動、點妖獸自動連續攻擊、點 NPC 交談。Tab 切換最近的妖獸，Shift+Tab 反向。1–9（或 F1–F9）施展快捷列功法，單體功法沒有目標時，會自動鎖定附近最近的妖獸。範圍功法再點地面施放，右鍵或 Esc 取消選取。詠唱中會站定，不會被方向鍵打斷，按 Esc 可取消。WASD／方向鍵也能移動。</p>
        </div>
        <div id="townSide" style="display:none"><div style="display:flex;justify-content:flex-end;margin-bottom:6px"><button type="button" class="small-btn" id="townSideClose">關閉面板 ✕（Esc）</button></div></div>
        </div>
        ${ORPG ? ORPG_HUD : ''}`
      town.wrap = w; w.id = 'townWrap'
      if (ORPG) { orpgBind(w); wmBind(w); w.querySelector('#navBar').addEventListener('click', (e) => { const b = e.target.closest('[data-nav]'); if (!b || !town.nav) return; const a = b.dataset.nav; if (a === 'auto') { if (inMijing()) return roTip('小秘境中無法導航'); if (inSectHome()) return roTip(WM_HOME_TIP); town.nav.auto = !town.nav.auto; if (town.nav.auto) navResetMove(); town.navSig = '' } if (a === 'map') wmToggle(true, 'world'); if (a === 'x') { navClear('🧭 已取消導航。'); town.navSig = '' } }) }   // 【ORPG 介面】選單、聊天、世界地圖、導航列
      town.cv = w.querySelector('#townCv')
      town.cv.addEventListener('wheel', townWheel, { passive: false })
      town.cv.addEventListener('mousedown', e => {
        if (e.button === 1) { e.preventDefault(); setTownZoom(1) }
      })
      town.cv.addEventListener('pointerdown', townPointerDown)
      town.cv.addEventListener('pointermove', townPointerMove)
      for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) {
        town.cv.addEventListener(type, townPointerEnd)
      }
      town.cv.addEventListener('gesturestart', e => e.preventDefault(), { passive: false })
      town.cv.addEventListener('pointermove', roHover)
      town.cv.addEventListener('pointerleave', () => { town.pointer = null })
      town.cv.addEventListener('contextmenu', (e) => { e.preventDefault(); if (!townTouches.size || e.pointerType === 'mouse' || e.pointerType === 'pen') town.aim = null })
      w.querySelectorAll('[data-pad]').forEach((b) => {
        const k = b.dataset.pad
        const on = (e) => { e.preventDefault(); town.pad[k] = true }
        const off = () => { town.pad[k] = false }
        b.addEventListener('pointerdown', on); b.addEventListener('pointerup', off); b.addEventListener('pointerleave', off); b.addEventListener('pointercancel', off)
      })
      w.querySelector('#townToggle').addEventListener('click', () => { town.big = !town.big; if (!town.big && state.townPanel) { state.townPanel = null; town.panelNpc = null; renderInfo() } else townMount() })
      w.querySelector('#townSideClose').addEventListener('click', closeTownPanel)
      w.querySelector('#townPrompt').addEventListener('click', (e) => { if (e.target.closest('[data-town-npc]')) townInteract() })
    }
    const wr = town.wrap, tg = wr.querySelector('#townToggle')
    if (town.big && ORPG) {   // 【ORPG 介面】全螢幕地圖，HUD 疊在上面
      wr.classList.add('orpg'); wr.style.cssText = ''
      if (wr.parentNode !== document.body) document.body.appendChild(wr)
      document.body.style.overflow = 'hidden'
    } else if (town.big) {
      wr.style.cssText = 'position:fixed;inset:0;z-index:50;background:var(--background);padding:10px 12px;overflow:auto;display:flex;flex-direction:column;align-items:center'
      document.body.appendChild(wr); tg.textContent = '縮小（返回選單）'
    } else {
      wr.style.cssText = ''; host.appendChild(wr); tg.textContent = '放大全螢幕'
    }
    if (ORPG) town.syncChatScroll()
    if (!isOnline() || !town.map) { town.wrap.querySelector('#townPrompt').innerHTML = '<p class="muted">需要登入連線後才能進入主城。</p>'; town.near = undefined }   // 連上後下一格畫面會換成正常提示
    townResize()
    syncPhoneUi()
    // NPC 面板：寬螢幕放地圖右側，窄螢幕（手機）放地圖下方
    const side = wr.querySelector('#townSide'), main = wr.querySelector('#townMain')
    if (town.big && state.townPanel && ORPG) {   // 【ORPG 介面】面板是疊在地圖上的視窗
      side.style.cssText = 'display:block'; INFO_SEC.style.maxHeight = ''
      if (INFO_SEC.parentNode !== side) side.appendChild(INFO_SEC)
    } else if (town.big && state.townPanel) {
      const wide = window.innerWidth >= 900
      main.style.flexDirection = wide ? 'row' : 'column'; main.style.alignItems = wide ? 'flex-start' : 'center'
      side.style.cssText = wide ? `display:block;width:${TOWN_SIDE_W}px;flex:none` : 'display:block;width:100%;max-width:640px'
      INFO_SEC.style.maxHeight = wide ? Math.max(300, town.vh + 140) + 'px' : '60vh'
      if (INFO_SEC.parentNode !== side) side.appendChild(INFO_SEC)
    } else { side.style.display = 'none'; main.style.flexDirection = 'row'; infoSecHome() }
    if (!town.raf) { town.lastT = performance.now(); town.raf = requestAnimationFrame(townFrame) }
  }
  function townUnmount() { gatherStop(); hdLeave(); infoSecHome(); if (town.wrap && town.wrap.parentNode) town.wrap.parentNode.removeChild(town.wrap); syncPhoneUi(); if (town.raf) { cancelAnimationFrame(town.raf); town.raf = 0 }; town.keys = {}; town.pad = {} }
  function townResize() {
    const cv = town.cv; if (!cv) return
    let w, h
    const sideW = state.townPanel && window.innerWidth >= 900 ? TOWN_SIDE_W + 12 : 0
    if (town.big && ORPG) { w = window.innerWidth; h = window.innerHeight }   // 【ORPG 介面】地圖佔滿整個畫面
    else if (town.big) { w = Math.max(260, Math.min(1000, window.innerWidth - 24 - sideW)); h = Math.max(180, Math.min(640, window.innerHeight - 330)) }
    else { w = Math.max(240, Math.min(720, (cv.parentElement && cv.parentElement.clientWidth) || 480)); h = Math.round(w * 0.65) }
    cv.style.maxWidth = w + 'px'; cv.style.width = '100%'
    const dpr = window.devicePixelRatio || 1
    const col = cv.parentElement; if (col && col.id === 'townCol') col.style.width = town.big ? w + 'px' : '100%'
    if (cv.width !== Math.round(w * dpr) || cv.height !== Math.round(h * dpr)) { cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr) }
    cv.style.height = h + 'px'
    town.vw = w; town.vh = h; town.dpr = dpr
  }
  window.addEventListener('resize', () => { if (state.nav === 'town') townMount(); else syncPhoneUi() })

  // 台灣時間週一零時換週，1970 年元旦為週四。
  const sectWarWeek = () => Math.floor((Date.now() + 80 * 3600000) / 604800000)
  const warTipSeen = new Map()
  function checkWarTip(map) {
    const week = sectWarWeek(), key = 'sectWarTip:' + map.id
    if (warTipSeen.get(key) === week) return
    warTipSeen.set(key, week)
    try {
      if (localStorage.getItem(key) === String(week)) return
      localStorage.setItem(key, String(week))
    } catch (e) {} // 停用儲存時仍在本次遊戲內去重
    roTip('這裡是本週宗門爭鋒的爭奪地圖，擊殺妖獸可為宗門賺積分！')
  }
  let aggroMap, aggroName
  const aggroSeen = new Set()
  function checkAggroTip(map) {
    if (aggroMap === map && aggroName === net.name) return
    aggroMap = map
    aggroName = net.name
    if (!net.name || !inFieldMap() || map.tower || !(map.world?.ring >= 3)) return
    const key = 'aggroTip:' + net.name
    if (aggroSeen.has(key)) return
    try { if (localStorage.getItem(key)) return } catch (e) {}

    const tip = document.createElement('dialog')
    tip.id = 'aggroTip'
    tip.className = 'wood'
    tip.setAttribute('aria-labelledby', 'aggroTitle')
    tip.innerHTML = `<h3 id="aggroTitle">⚠ 妖獸會主動攻擊</h3>
      <p>從第 3 圈開始，妖獸看到你就會主動攻擊。建議先把療傷丹放上快捷列，並留意自己的氣血。</p>
      <button type="button" class="btn btn-primary">知道了</button>`
    tip.querySelector('button').onclick = () => tip.close()
    tip.onclose = () => tip.remove()
    document.body.appendChild(tip)
    tip.showModal()
    // 瀏覽器停用儲存時，同一次遊戲仍只提醒一次。
    aggroSeen.add(key)
    try { localStorage.setItem(key, '1') } catch (e) {}
  }
  function townStoryOpen() {
    // 原生對話框關閉後仍留在頁面上，只有開啟時才有 open 屬性。
    return !!document.querySelector('#storyDialog[open], #aggroTip[open]')
  }
  function useBattleHotkeys() {
    if (townStoryOpen()) return false
    return !!state.battle || (infoView() === 'boss' && !!net.boss?.alive)
  }
  const townTyping = () => { const a = document.activeElement; return a && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName) }
  window.addEventListener('keydown', (e) => {
    if (townStoryOpen()) return
    if (townPhone() && (town.hotEdit || (['Enter',' '].includes(e.key) && e.target.closest?.('#townWrap button')))) return
    if (e.key === 'Enter' && e.target.closest?.('#townBar [data-hotset]')) return
    if (state.nav !== 'town' || townTyping() || $('lookWin')?.offsetWidth) return   // 【人物造型】創建畫面開著時不操作角色
    const k = keyCommand(e.key)   // 以下一律比對程式原本的按鍵，玩家改過的鍵由查表換回
    const map = { w: 'u', arrowup: 'u', s: 'd', arrowdown: 'd', a: 'l', arrowleft: 'l', d: 'r', arrowright: 'r' }
    if (townPhone() && k !== 'escape' && !map[k]) {
      const current = phoneVisiblePanel() || (wm.open ? 'map' : state.townPanel)
      if (current) {
        if (!ORPG || e.altKey || e.ctrlKey || e.metaKey) return
        const id = ORPG_KEYS[k]
        if (id !== current && !(current === 'equip' && id === 'character' && hasCharacterPanel())) return
        e.preventDefault()
        if (!e.repeat) {
          if (current === 'help') $('closeHelpBtn').click()
          else orpgOpen(current)
        }
        return
      }
    }
    if (k === 'tab' && canFight() && !wm.open && !state.townPanel &&
        !(ORPG && orpgCoreOpen()) && !e.target.isContentEditable && !e.ctrlKey && !e.altKey && !e.metaKey) {
      e.preventDefault()
      if (!e.repeat) roCycleTarget(e.shiftKey)
      return
    }
    if (k === 'escape' && (town.aim || town.casting || town.pending)) { town.aim = null; town.pending = null; if (town.casting) { town.casting = null; roTip('取消詠唱') } return }   // 【RO 操作】
    if (/^f[1-9]$/.test(k)) { e.preventDefault(); roUseSlot(Number(k.slice(1)) - 1); return }   // 【RO 操作】F1–F9 快捷列
    if (k === 'escape' && wm.open) { wmToggle(false); return }   // 【世界地圖】
    if (k === 'escape' && state.townPanel) { closeTownPanel(); return }
    if (k === 'escape' && ORPG) {
      if (orpgCoreOpen()) orpgToggleCore(false)
      else if (town.target != null) town.target = town.path = null
      return
    }   // 【ORPG 介面】不會退回舊選單
    if (k === 'escape' && town.big) { town.big = false; townMount(); return }
    if (map[k]) {
      e.preventDefault()
      // 對話期間按住的方向鍵，放開再按才恢復移動。
      if (e.repeat) return
      gatherStop(); town.keys[map[k]] = true
      if (town.nav) town.nav.auto = false
    }
    else if ((k === 'enter' || k === 'e') && town.near?.resource) { e.preventDefault(); if (!e.repeat) townInteract() }
    else if (k === 'enter' && ORPG) { e.preventDefault(); const i = $('orpgChatInput'); if (i) i.focus() }   // 【ORPG 介面】Enter 聊天
    else if (ORPG && !e.altKey && !e.ctrlKey && !e.metaKey && ORPG_KEYS[k]) {
      e.preventDefault()
      const panel = ORPG_KEYS[k]
      if (!e.repeat || (!townPhone() && panel !== 'bag')) orpgOpen(panel)
    }
    else if (k === 'e' || k === 'enter') { if (!e.repeat || !town.near?.sectSpot) townInteract() }   // 按住不放不會反覆進出駐地
    else if (k === ' ' || k === 'j') { gatherStop(); town.keys.atk = true; e.preventDefault() }
    else if (/^[1-9]$/.test(k) && !useBattleHotkeys()) roUseSlot(Number(k) - 1)
  })
  window.addEventListener('keyup', (e) => {
    const map = { w: 'u', arrowup: 'u', s: 'd', arrowdown: 'd', a: 'l', arrowleft: 'l', d: 'r', arrowright: 'r' }
    const key = keyCommand(e.key), k = map[key]; if (k) town.keys[k] = false
    if (key === ' ' || key === 'j') town.keys.atk = false
  })
  window.addEventListener('blur', () => { resetTownTouches(); town.keys = {}; town.pad = {} })

  // 同一次切換可能觸發多個事件，單純失焦時保留導航。
  let playAway = false
  let awayRetry, awayVersion = 0, awayWhileOffline = false
  function sendPlayAway() {
    // 背景暫停動畫幀時，可能只有切回事件觀察到斷線。
    awayWhileOffline = !net.up
    clearTimeout(awayRetry)
    const version = ++awayVersion, token = net.token
    async function send(retries) {
      if (!token || token !== net.token || version !== awayVersion) return
      const result = await api('away', { away: document.hidden }).catch(() => null)
      // 舊請求可能比新狀態晚回來，不能再排入重送。
      if (result?.ok === true || retries >= 3 || version !== awayVersion || token !== net.token) return
      awayRetry = setTimeout(() => send(retries + 1), 1000)
    }
    send(0)
  }
  function syncPlayAway() {
    if (document.hidden === playAway || !net.token) return
    playAway = document.hidden
    if (playAway) {
      roReset()
      town.keys = {}
      town.pad = {}
      if (town.nav?.auto) {
        town.nav.auto = false
        addLog('🧭 畫面切到背景，自動前往已暫停。')
      }
    } else {
      addLog('回到畫面')
    }
    sendPlayAway()
  }
  document.addEventListener('visibilitychange', syncPlayAway)
  window.addEventListener('pagehide', syncPlayAway)
  window.addEventListener('blur', syncPlayAway)
  window.addEventListener('pageshow', syncPlayAway)
  window.addEventListener('pointerup', () => { if (!townPhone()) town.pad.atk = false })

  // 舊版也有 showEquipPanel，但無法記住導師。
  function hasCharacterPanel() {
    return typeof showEquipPanel === 'function' && typeof equipNpc === 'function'
  }

  function townInteract() {
    if (caveEditor) return
    if (townStoryOpen()) return
    resetTownTouches()
    const n = town.near; if (!n) return
    if (n.resource) return gatherSelect(n)
    if (n.sectSpot) return sectSpotUse(n)   // 【宗門駐地】
    if (n.panel === '__exit') return fieldLeave()
    if (n.panel === '__towerclear') return towerClearStone()   // 【試煉塔】
    if (!n.obj && !n.tab && typeof storyTalk === 'function' && storyTalk(n)) return
    if (n.tab) state.caveTab = n.tab   // 【洞府】設施直接開到對應分頁
    if (n.panel === 'character' && hasCharacterPanel()) {
      gameWindows.closeAll()
      showEquipPanel('attr', n)
      return
    }
    if (town.big) { state.townPanel = n.panel; town.panelNpc = n; renderInfo(); return }   // 全螢幕：面板開在地圖右側
    state.lastNav = state.nav; state.nav = n.panel
    renderNav(); renderInfo()
  }

  function townFrame(t) {
    if (caveEditor && (state.nav !== 'town' || town.map?.id !== 'cave')) caveEditor.close()
    if (state.nav !== 'town' || !town.cv) {
      town.cancelSkillDrag?.()
      town.resetStick?.()
      hd.list?.remove()
      hdLeave()
      town.raf = 0
      return
    }
    town.raf = requestAnimationFrame(townFrame)
    if (skipFrame(town.clock ||= {}, t)) return
    // 避免背景殘留的動畫幀送出移動，解除離開狀態。
    if (document.hidden) return
    const dt = Math.min(0.1, (t - town.lastT) / 1000); town.lastT = t
    const m = town.map
    if (m?.id === 'cave') {
      const d = m.dummy
      if (d && town.mobs[0]?.dummy !== d) {
        town.mobs[0] = { dummy:d, i:0, x:d.x, y:d.y, tx:d.x, ty:d.y, st:0, hp:1e9 }
      } else if (!d && town.mobs[0]?.dummy) {
        delete town.mobs[0]
        roReset()
      }
    }
    if (town.skillDrag && !phoneDragValid(town.skillDrag, false)) town.cancelSkillDrag()
    if (caveEditor) return
    gatherMapSync(m && isOnline() && canFight() && !inCave() && !m.tower && !m.trib ? m : null)   // 試煉塔、渡劫台不能採集
    if (!m || !isOnline()) { if (town.casting || town.pending || town.skillDrag) roReset(); return hdLeave() }
    checkAggroTip(m)
    if (m.war && !$('aggroTip')) checkWarTip(m)
    corpseExpire(t)
    // 移動（客戶端預測，伺服器會再驗證）
    const windowOpen = townPhone() && phoneWindowOpen(false)
    const talking = townStoryOpen()
    if (talking) {
      if (!town.storyPaused || town.path || town.goalNpc || town.target != null || town.pending || town.casting || town.aim) {
        roReset()
        town.keys = {}
        town.pad = {}
      }
      if (town.stick?.x || town.stick?.y) town.resetStick?.()
      if (town.nav) town.nav.auto = false
    }
    // 關閉後保留本幀收到的新操作，直接恢復移動與尋路。
    town.storyPaused = talking
    const k = town.keys, p = town.pad
    let dx = ((k.r || p.r) ? 1 : 0) - ((k.l || p.l) ? 1 : 0), dy = ((k.d || p.d) ? 1 : 0) - ((k.u || p.u) ? 1 : 0)
    if (townPhone() && town.pad.atk && phoneFightBlocked(false)) town.stopPhoneAttack()
    if (state.hp <= 0 && townPhone()) town.resetStick?.()
    if (town.stick) {
      dx += town.stick.x
      dy += town.stick.y
    }
    const manual = !!(dx || dy)
    if (manual) {
      gatherStop()
      town.path = null; town.goalNpc = null
      if (!town.casting && !town.pending) town.target = null
    }

    const beforeX = town.me.x, beforeY = town.me.y
    if (talking || roStep(dt, t, manual, windowOpen)) { dx = 0; dy = 0 }
    const chased = !town.goalNpc && (town.target != null || town.pending?.ground) &&
      (town.me.x !== beforeX || town.me.y !== beforeY)
    if (dx || dy) {
      town.chasePortal = null
      const len = Math.hypot(dx, dy); dx /= len; dy /= len
      const step = m.speed * dt
      const me = town.me
      if (!townCollide(me.x + dx * step, me.y)) me.x += dx * step
      if (!townCollide(me.x, me.y + dy * step)) me.y += dy * step
      me.f = Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'r' : 'l') : (dy > 0 ? 'd' : 'u')
    }
    if ((k.atk || p.atk) && canFight() && !talking && !windowOpen) townBasicAttack(!!k.atk, true)
    // 追擊或施法走進的傳點，結束戰鬥後仍須離開或主動移動才可使用。
    const portals = m.deco?.portals
    const i = portals?.findIndex((q) => q.to && Math.hypot(q.x - town.me.x, q.y - town.me.y) < 0.9) ?? -1
    if (i < 0) town.chasePortal = null
    else if (chased) town.chasePortal = portals[i]
    else if (!town.warping && !town.casting && town.chasePortal !== portals[i]) roWarp(i)
    townSync(t)
    for (const i in town.mobs) {
      const o = town.mobs[i], a = Math.min(1, dt * 10)
      const dx = (o.tx - o.x) * a, dy = (o.ty - o.y) * a
      o.x += dx; o.y += dy
      if (o.animated) mobMove(o, dx, dy, t)
    }
    if (townPhone() && town.lastPhoneHp !== state.hp) {
      town.lastPhoneHp = state.hp
      town.barAt = -Infinity
    }
    townBarUpdate(t)
    if (ORPG) orpgHud(t)   // 【ORPG 介面】
    if (ORPG && !talking) navTick(t)   // 【世界地圖】導航
    // 其他玩家平滑插值
    for (const [n, o] of Object.entries(town.players)) {
      if (n === net.name) continue
      const a = Math.min(1, dt * 12); o.x += (o.tx - o.x) * a; o.y += (o.ty - o.y) * a
    }
    // 最近的 NPC
    let best = null, bd = 1.8
    for (const n of m.npcs) { const d = Math.hypot(n.x - town.me.x, n.y - town.me.y); if (d < bd) { bd = d; best = n } }
    if (!best && !town.warping && !m.trib) {   // 【渡劫】渡劫台不能採集
      best = gatherNear(t)
      if (best) bd = Math.hypot(best.x - town.me.x, best.y - town.me.y)
    }
    if (!town.warping) for (const n of sectSpots(m)) {   // 【宗門駐地】入口、建築、出口
      // 野外入口不擋採集與剝皮：採集途中不提示；別宗與散修讓給採集點，本宗弟子取較近的
      if (n.sectSpot === 'gate' && (gatherJob || (best?.resource && !sectGateMine(n)))) continue
      const d = Math.hypot(n.x - town.me.x, n.y - town.me.y)
      if (d < 1.8 && d < bd) { bd = d; best = n }
    }
    const spot = best?.sectSpot ? sectSpotLabel(best) : ''   // 加入或離開宗門時，入口提示跟著改
    if (best !== town.near || spot !== (town.spotLabel || '')) {
      town.near = best
      town.spotLabel = spot
      const el = town.wrap.querySelector('#townPrompt')
      // 手機只顯示兩字動作，避免資源名稱超出按鈕。
      const resource = best?.resource
      const action = resource && esc(R.LIFE[resource.kind].name)
      const gatherLabel = resource && (townPhone() ? action : action + '「' + esc(resource.name) + '」')
      el.innerHTML = best ? `<button type="button" class="btn btn-primary" data-town-npc="1">${spot ? esc(spot) : resource ? gatherLabel : best.panel === '__exit' ? '踏入傳送陣，返回主城' : best.obj ? '使用「' + esc(best.name) + '」' : '與「' + esc(best.name) + '」交談'}${townPhone() ? '' : `（${esc(keyLabel('e'))}）`}</button>` : `<span class="xs muted">${inMijing() ? '擊敗所有妖獸與秘境守衛即可通關' : m.trib ? '⚡ 地上出現紅圈立刻離開！氣血不足就服用丹藥' : town.curMap === 'town' ? '靠近 NPC 可互動' : inSectHome() ? (townPhone() ? '靠近長老、建築或出口可互動' : `靠近長老、建築或出口按 ${esc(keyLabel('e'))} 互動；按 ${esc(keyLabel('b'))} 回主城`) : townPhone() ? (inCave() ? '靠近設施使用；走進下方傳送陣回主城' : '點妖獸或按普攻攻擊；走進傳點前往相鄰地圖') : inCave() ? `靠近設施按 ${esc(keyLabel('e'))} 使用；走進下方傳送陣或按 ${esc(keyLabel('b'))} 回主城` : `點妖獸攻擊，${slotKeysLabel()} 施展功法；走進傳點前往相鄰地圖，${esc(keyLabel('b'))} 回城`}</span>`
    }
    if (townPhone()) {
      const prompt = town.wrap.querySelector('#townPrompt')
      if (town.promptMap !== m) {
        town.promptMap = m
        town.promptUntil = t + 6000
      }
      prompt.classList.toggle('fade', !best && inFieldMap() && t > town.promptUntil)
    }
    if (state.townPanel && town.panelNpc && Math.hypot(town.panelNpc.x - town.me.x, town.panelNpc.y - town.me.y) > 3.5) closeTownPanel()   // 走遠自動關閉
    if (hasCharacterPanel() && equipOpen()) {
      const npc = equipNpc()
      if (npc && Math.hypot(npc.x - town.me.x, npc.y - town.me.y) > 3.5) closeEquipPanel()
    }
    townDraw(t, dt)
  }

  async function townSync(t) {
    if (gatherJob?.busy || town.casting || town.sending || t - town.lastSend < 110) return
    const me = town.me, sig = me.x.toFixed(2) + ',' + me.y.toFixed(2)
    if (sig === town.lastSent) return
    const epoch = town.moveEpoch
    town.lastSend = t; town.sending = true; town.lastSent = sig
    const r = await api('move', { x: +me.x.toFixed(3), y: +me.y.toFixed(3), f: me.f })
    town.sending = false
    if (epoch !== town.moveEpoch) return
    if (r && r.ok === false && typeof r.x === 'number') { me.x = r.x; me.y = r.y; town.lastSent = '' }   // 被伺服器拉回
  }

  /* ---------- 【RO 操作】點地移動、點怪自動連續攻擊、F1–F9 功法快捷列與詠唱 ----------
   * 點地面：自動尋路走過去（會繞過建築、水）。點妖獸：走到攻擊距離內後持續普攻，直到妖獸倒下或點別的地方。
   * 點 NPC：走過去自動交談。1–9（或 F1–F9）施展快捷列上的功法：
   *   單體攻伐功法 → 打目前鎖定的妖獸；沒鎖定就進入「選擇目標」，再點一隻妖獸。
   *   範圍攻伐功法 → 進入「選擇位置」，點地面施放。
   *   回復／增益功法 → 直接施展。
   * 有詠唱時間的功法：詠唱期間不能移動（Esc 取消）；伺服器會檢查詠唱是否真的完成、期間有沒有移動。
   * WASD／方向鍵仍可移動，按了就會取消自動尋路與自動攻擊。 */
  const RO_ASPD_MS = 800        // 普攻間隔（毫秒）；之後的六圍屬性會讓敏捷影響它
  const RO_MELEE_REACH = 1.6    // 普攻要走到多近（伺服器判定 2 格）
  Object.assign(town, { path: null, target: null, selectionOnly: false, goalNpc: null, pending: null, aim: null, casting: null, marker: null, mouse: null, roMap: null, chaseAt: -Infinity, stuck: 0 })

  function roReset() { roEndDrag(); gatherStop(); resetTownTouches(); town.moveEpoch = (town.moveEpoch || 0) + 1; Object.assign(town, { path: null, target: null, goalNpc: null, pending: null, aim: null, casting: null, marker: null }) }
  function roNearbyMobs(range) {
    const { x, y } = town.me
    return Object.values(town.mobs)
      .filter(m => m.st !== 2)
      .map(m => ({ m, d: Math.hypot(m.x - x, m.y - y) }))
      .filter(({ d }) => d <= range)
      .sort((a, b) => a.d - b.d)
  }

  function roCycleTarget(reverse) {
    const nearby = roNearbyMobs(town.map?.dummy ? Infinity : 12)
    if (!nearby.length) return roTip('附近沒有妖獸')
    const current = nearby.findIndex(({ m }) => m.i === town.target)
    const index = current < 0 ? 0 : (current + (reverse ? -1 : 1) + nearby.length) % nearby.length
    const { m } = nearby[index]
    // 只顯示選取圈，等玩家普攻或施展功法才追擊。
    town.pending = town.path = town.goalNpc = town.marker = null
    town.selectionOnly = true
    town.target = m.i
    roTip(mobType(m).name)
  }

  const roMob = () => (town.target != null ? town.mobs[town.target] : null)
  const roTip = (txt, color) => {
    if (!townPhone()) return townFloat(town.me.x, town.me.y - 1.2, txt, color || '#ddd')
    const tip = $('phTip')
    tip.textContent = txt
    clearTimeout(town.tipTimer)
    town.tipTimer = setTimeout(() => { tip.textContent = '' }, 2000)
  }

  // 螢幕座標 → 地圖格座標
  function roWorld(e) {
    const r = town.cv.getBoundingClientRect(), cam = town.cam || { x: 0, y: 0 }
    if (hd.active && town.map.id === 'town') {
      try {
        return hd.view.pick(e.clientX - r.left - town.cv.clientLeft, e.clientY - r.top - town.cv.clientTop, {})
      } catch (error) {
        hdFail(error)
        return null
      }
    }
    const z = cam.zoom || 1
    return { x: ((e.clientX - r.left - town.cv.clientLeft) * town.vw / town.cv.clientWidth / z + cam.x) / TS,
      y: ((e.clientY - r.top - town.cv.clientTop) * town.vh / town.cv.clientHeight / z + cam.y) / TS }
  }
  // 點到了什麼：妖獸優先，其次 NPC
  function roHit(p, touch = false) {
    if (!p) return null
    if (hd.active && town.map.id === 'town' && p.npc != null) {
      const npc = town.map.npcs.find(n => n.id === p.npc)
      if (npc) return { npc }
    }
    let best = null, bd = 1e9
    for (const o of Object.values(town.mobs)) {
      if (o.st === 2) continue
      if (o.dummy) {
        const dx = Math.abs(p.x-o.x), dy = p.y-o.y
        if (dx < (touch ? .8 : .55) && dy >= .5-caveDummyHeight()/TS && dy < .5) best = { mob:o }
        continue
      }
      const big = mobType(o).boss ? 1.6 : 1
      const dx = Math.abs(p.x - o.x), dy = p.y - o.y
      const sheet = o.bossArt || mobSheet(mobType(o))
      if (sheet) {
        if (dx * TS <= sheet.radius && dy * TS >= 8 - sheet.height && dy * TS <= 12) {
          const d = dx + Math.abs(dy - mobImpact(o) / TS)
          if (d < bd) { bd = d; best = { mob: o } }
        }
        continue
      }
      if (dx < 0.75 * big && dy > -1.3 * big && dy < 0.5) { const d = dx + Math.abs(dy + 0.4); if (d < bd) { bd = d; best = { mob: o } } }
    }
    if (best && !best.mob.dummy) return best
    if (town.map.dummy && R.CAVE_OBJ) {
      for (const obj of town.map.caveLayout || []) {
        const def = R.CAVE_OBJ[obj.t]
        if (!def?.fac || p.x < obj.x || p.x >= obj.x+def.w || p.y < obj.y || p.y >= obj.y+def.h) continue
        const npc = town.map.npcs.find(n => n.obj && n.tab === def.fac)
        if (npc) return { npc }
      }
    }
    for (const n of town.map.npcs) {
      const dx = Math.abs(p.x - n.x), dy = p.y - n.y
      const art = !n.obj && townNpcArt.get(n.id)
      if (art && townImgs[art.key]) {
        if (n.id === 'exit' ? dx * TS <= 32 && Math.abs(dy * TS) <= 18
          : dx < 0.7 && dy * TS >= 9 - art.height && dy < 0.5) return { npc: n }
      } else if (dx < 0.7 && dy > -1.4 && dy < 0.5) return { npc: n }
    }
    return best || gatherHit(p, touch)
  }

  // A* 尋路（8 方向，不切牆角），回傳路徑點（格中心）；找不到回傳 null
  function roFindPath(sx, sy, tx, ty) {
    const m = town.map, W = m.w, H = m.h
    const free = (x, y) => x >= 0 && y >= 0 && x < W && y < H && !townCollide(x + 0.5, y + 0.5)
    let gx = Math.floor(tx), gy = Math.floor(ty)
    if (!free(gx, gy)) {   // 目標格不能走：找最近的可走格
      let found = null
      for (let r = 1; r <= 3 && !found; r++) for (let dy = -r; dy <= r && !found; dy++) for (let dx = -r; dx <= r; dx++) if (free(gx + dx, gy + dy)) { found = [gx + dx, gy + dy]; break }
      if (!found) return null
      ;[gx, gy] = found
    }
    const s0 = Math.floor(sx) + Math.floor(sy) * W, goal = gx + gy * W
    const g = new Map([[s0, 0]]), from = new Map(), heap = [[0, s0]], closed = new Set()
    const hfn = (i) => { const dx = Math.abs(i % W - gx), dy = Math.abs(Math.floor(i / W) - gy); return Math.max(dx, dy) + 0.414 * Math.min(dx, dy) }
    const push = (f, i) => { heap.push([f, i]); let c = heap.length - 1; while (c > 0) { const p = (c - 1) >> 1; if (heap[p][0] <= heap[c][0]) break; [heap[p], heap[c]] = [heap[c], heap[p]]; c = p } }
    const pop = () => { const top = heap[0], last = heap.pop(); if (heap.length) { heap[0] = last; let c = 0; for (;;) { const l = 2 * c + 1, r = l + 1; let m2 = c; if (l < heap.length && heap[l][0] < heap[m2][0]) m2 = l; if (r < heap.length && heap[r][0] < heap[m2][0]) m2 = r; if (m2 === c) break; [heap[m2], heap[c]] = [heap[c], heap[m2]]; c = m2 } } return top }
    let n = 0
    while (heap.length && n++ < 8000) {
      const [, cur] = pop()
      if (cur === goal) break
      if (closed.has(cur)) continue
      closed.add(cur)
      const cx = cur % W, cy = Math.floor(cur / W)
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]]) {
        const nx = cx + dx, ny = cy + dy
        if (!free(nx, ny) || (dx && dy && (!free(cx + dx, cy) || !free(cx, cy + dy)))) continue
        const ni = nx + ny * W, ng = g.get(cur) + (dx && dy ? 1.414 : 1)
        if (ng < (g.has(ni) ? g.get(ni) : Infinity)) { g.set(ni, ng); from.set(ni, cur); push(ng + hfn(ni), ni) }
      }
    }
    if (!from.has(goal) && goal !== s0) return null
    const pts = []
    for (let c = goal; c !== s0; c = from.get(c)) pts.push({ x: c % W + 0.5, y: Math.floor(c / W) + 0.5 })
    pts.reverse()
    if (pts.length && Math.floor(tx) === gx && Math.floor(ty) === gy && !townCollide(tx, ty)) pts[pts.length - 1] = { x: tx, y: ty }   // 終點用實際點的位置
    // 拉直：看得到的點就直接走過去
    const clear = (a, b) => { const d = Math.hypot(b.x - a.x, b.y - a.y), k = Math.ceil(d / 0.25); for (let i = 1; i <= k; i++) if (townCollide(a.x + (b.x - a.x) * i / k, a.y + (b.y - a.y) * i / k)) return false; return true }
    const out = []; let from0 = { x: sx, y: sy }, i = 0
    while (i < pts.length) { let j = pts.length - 1; while (j > i && !clear(from0, pts[j])) j--; out.push(pts[j]); from0 = pts[j]; i = j + 1 }
    return out
  }
  function roGo(x, y, approach = false) {
    town.path = roFindPath(town.me.x, town.me.y, x, y)
    town.stuck = 0
    if (town.path && !approach) town.chasePortal = null
    return !!town.path
  }

  // 沿路徑走一步；回傳是否還在移動
  function roWalk(dt) {
    const me = town.me, m = town.map
    if (!town.path || !town.path.length) { town.path = null; return false }
    const wp = town.path[0], dx = wp.x - me.x, dy = wp.y - me.y, d = Math.hypot(dx, dy)
    if (d < 0.08) { town.path.shift(); return roWalk(dt) }
    const step = Math.min(d, m.speed * dt), ux = dx / d, uy = dy / d
    const ox = me.x, oy = me.y
    if (!townCollide(me.x + ux * step, me.y)) me.x += ux * step
    if (!townCollide(me.x, me.y + uy * step)) me.y += uy * step
    me.f = Math.abs(ux) > Math.abs(uy) ? (ux > 0 ? 'r' : 'l') : (uy > 0 ? 'd' : 'u')
    if (Math.hypot(me.x - ox, me.y - oy) < step * 0.3) { if ((town.stuck += dt) > 0.4) town.path = null } else town.stuck = 0
    return true
  }
  const roFace = (x, y) => { const dx = x - town.me.x, dy = y - town.me.y; town.me.f = Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'r' : 'l') : (dy > 0 ? 'd' : 'u') }

  // 同 server.js 的 skillBlocked，包含終點格。
  function roVisible(tx, ty) {
    const { x, y } = town.me
    const steps = Math.ceil(Math.hypot(tx-x, ty-y) * 4)
    for (let i = 1; i <= steps; i++) {
      const tile = town.map.rows[Math.floor(y+(ty-y)*i/steps)]?.[Math.floor(x+(tx-x)*i/steps)]
      if (!tile || '#BRWF'.includes(tile)) return false
    }
    return true
  }

  let roBlockedAt = -Infinity
  function roBlockedTip(t) {
    if (t - roBlockedAt < 2500) return
    roBlockedAt = t
    roTip('被障礙物擋住')
  }

  // 候選已按距離排序。用編號記錄失敗者，避免怪物移動換序時漏查。
  function roAcquire(skill, range, strict = false, tried = town.pending?.search?.tried ?? new Set(), t = performance.now()) {
    const nearby = roNearbyMobs(range).filter(({d}) => !strict || d < range)
    if (!nearby.length) {
      if (town.pending?.search) town.pending = null
      return roTip('附近沒有妖獸')
    }
    let mob = nearby.find(({m,d}) => (!skill && d <= RO_MELEE_REACH) || roVisible(m.x,m.y))?.m
    if (!mob && skill && roKind(skill) === 'self' && town.path?.length)
      mob = nearby.find(({m}) => m.i === town.target)?.m
    const circle = skill && roKind(skill) === 'circle'
    if (mob && circle) mob = roCluster(mob,skill.shape.r)
    if (!mob || mob.i !== town.target) town.path = null
    town.target = town.pending = town.goalNpc = null
    if (!mob) {
      const rest = nearby.filter(({m}) => !tried.has(m.i))
      if (rest.length && t >= town.chaseAt + 450) {
        town.chaseAt = t
        for (const {m} of rest.slice(0,5)) {
          if (roGo(m.x,m.y,true) && town.path.length) { mob = m; break }
          tried.add(m.i)
        }
      }
      if (!mob) {
        if (nearby.every(({m}) => tried.has(m.i))) return roBlockedTip(t)
        town.pending = {skill, search: {range, strict, tried}}
        return
      }
    }
    town.target = mob.i
    town.selectionOnly = false
    if (circle) town.pending = {skill,ground:true,target:mob.i,x:mob.x,y:mob.y}
    else if (skill) town.pending = {skill}
    return mob
  }

  // 朝某個點靠近到 reach 格內；回傳是否已到達
  function roApproach(x, y, reach, t, manual, combat = false) {
    const d = Math.hypot(x - town.me.x, y - town.me.y)
    if (d <= reach && (!combat || !town.pending?.skill || roVisible(x,y))) { town.path = null; return true }
    if (manual) return false
    if (combat) {
      if (t < town.chaseAt + 450) return false
      town.chaseAt = t
      if (!roGo(x,y,true) || !town.path.length) {
        town.target = town.pending = town.path = null
        roBlockedTip(t)
      }
    } else if (!town.path || t - town.chaseAt > 450) { town.chaseAt = t; roGo(x, y, true) }
    return false
  }

  function roSkillReach(skill) {
    if (!R.skillV2()) return skill.range - 0.4
    const h = skill.shape
    if (h.kind === 'self') return h.r - 0.5
    const reach = Math.max(1, skill.range - 0.8)
    return h.kind === 'line' || h.kind === 'cone' ? Math.min(reach, h.len - 0.5) : reach
  }

  function roTrackCircle(point) {
    if (!R.skillV2() || point.target == null) return true
    const m = town.mobs[point.target]
    if (!m || m.st === 2) return false
    point.x = m.x
    point.y = m.y
    return true
  }

  // 回傳 true 表示本幀站定，包含瞬發與詠唱完成的那一幀。
  function roStep(dt, t, manual, blockAttack) {
    if (town.roMap !== town.curMap) { roReset(); town.roMap = town.curMap }
    if (blockAttack && (town.casting || town.pending?.attack)) town.casting = town.pending = null
    const me = town.me
    if (town.casting) {   // 詠唱中：不動，時間到就出招
      const c = town.casting
      if (roKind(c.skill) === 'circle' && !roTrackCircle(c.opt)) {
        town.casting = null
        return true
      }
      if (!c.waiting && t - c.t0 >= c.ms) { town.casting = null; fieldAttack(c.skill, c.opt, c.t0 + c.ms + 3800) }
      return true
    }
    if (gatherJob) return gatherTick(dt, t)
    if (town.pending?.search) {
      if (t < town.chaseAt + 450) return
      const {range, strict, tried} = town.pending.search
      if (!roAcquire(town.pending.skill, range, strict, tried, t)) return
    }
    const pending = town.pending
    if (R.skillV2() && pending?.skill && !pending.attack && roKind(pending.skill) === 'self') {
      const nearest = roNearbyMobs(pending.skill.shape.r).find(({m}) => roVisible(m.x,m.y))
      if (nearest) town.target = nearest.m.i
    }
    if (pending?.attack) {
      const waiting = stepFieldAttack(pending, t)
      return !manual && waiting
    }
    if (manual && !pending) return
    if (manual && pending.until == null) pending.until = t + 1500
    if (!manual && pending) pending.until = null
    if (manual && t >= pending.until) {
      town.pending = town.target = town.path = null
      roTip('距離太遠')
      return
    }
    if (town.goalNpc) {
      const n = town.goalNpc
      if (roApproach(n.x, n.y + 0.2, 1.3, t)) { town.goalNpc = null; town.near = n; townInteract(); return }
    } else if (town.pending && town.pending.ground) {   // 範圍功法：走到射程內再施放
      const pg = town.pending
      if (!roTrackCircle(pg)) { town.pending = town.target = town.path = null; return }
      if (roApproach(pg.x, pg.y, roSkillReach(pg.skill), t, manual, true)) {
        town.pending = null
        if (blockAttack) return
        roFace(pg.x, pg.y)
        const opt = { x: pg.x, y: pg.y }
        if (R.skillV2() && pg.target != null) opt.target = pg.target
        roCast(pg.skill, opt)
        return !manual || !!town.casting
      }
    } else if (town.target != null && canFight()) {
      const o = roMob()
      if (!o || o.st === 2) { town.target = town.pending = town.path = null }
      else if (!town.selectionOnly) {
        const sk = town.pending && town.pending.skill
        const reach = sk ? roSkillReach(sk) : RO_MELEE_REACH
        if (roApproach(o.x, o.y, reach, t, manual, true)) {
          if (blockAttack) return
          roFace(o.x, o.y)
          if (sk) { town.pending = null; roCast(sk, roKind(sk) === 'self' ? {} : { target: o.i }); return !manual || !!town.casting }
          else if (t - town.atkAt >= RO_ASPD_MS) fieldAttack(null, { target: o.i })
          return
        }
      }
    }
    if (!manual) roWalk(dt)
  }

  // 施展攻伐功法：有詠唱時間就先詠唱
  async function roCast(skill, opt) {
    if (R.skillV2() && !usableSkills().includes(skill)) return
    gatherStop()
    if ((state.cooldowns[skill.id] || 0) > 0) return roTip(`「${skill.name}」冷卻中`)
    if (state.mp < roCost(skill)) return roTip('靈力不足')
    if (sendingSkills.has(skill.id)) return
    if (!skill.cast) return fieldAttack(skill, opt)
    town.path = null
    town.moveEpoch = (town.moveEpoch || 0) + 1
    town.lastSent = ''
    const { x, y, f } = town.me
    const payload = { skill: skill.id, x: +x.toFixed(3), y: +y.toFixed(3), f }
    const c = town.casting = { skill, opt, waiting: true, t0: performance.now(), ms: skill.cast * 1000, progress: 0 }
    const fail = message => {
      if (town.casting !== c) return
      town.casting = null
      roTip(message || '施放失敗')
    }
    const timeout = setTimeout(() => fail('施放逾時，請再試一次'), 6000)
    try {
      for (let attempt = 0; attempt < 2; attempt++) {
        if (town.casting !== c) return
        const sent = performance.now()
        const r = await api('cast', payload)
        const received = performance.now()
        if (town.casting !== c) return
        if (r.state) applyServerState(r.state)
        if (!r.ok && r.cd && !attempt) {
          await new Promise(resolve => setTimeout(resolve, 260))
          continue
        }
        if (!r.ok || !(r.ms > 0)) return fail(r.error || (r.cd ? '功法冷卻中' : '施放失敗'))
        c.t0 = (sent + received) / 2
        c.ms = r.ms
        c.waiting = false
        return
      }
    } catch (err) {
      fail(err?.message)
    } finally {
      clearTimeout(timeout)
    }
  }

  // 使用快捷列第 i 格
  function roUseSlot(i) {
    const id = roHotbar()[i]; if (!id) return
    const pill = roSlotPill(id)
    if (pill && roPillCooldown(pill) > 0) return roTip('丹藥冷卻中')
    if (pill) return state.inventory[pill] > 0 ? useItem(pill) : roTip(ITEMS[pill].name + '用完了')
    const s = SKILLS.find((x) => x.id === id)
    if (!s || !usableSkills().includes(s)) return roTip('這一格的功法目前無法使用')
    roUseSkill(s)
  }
  function roAttackSkill(s) {
    return !!s && (R.skillV2() ? s.effects.some(e => e.t === 'dmg') : !!s.range)
  }
  function roKind(s) {
    return R.skillV2() ? s.shape.kind : s.aoe ? 'circle' : 'single'
  }
  function roTag(s) {
    return roAttackSkill(s) ? {single:'單體',line:'直線',cone:'扇形',circle:'範圍',self:'周身',chain:'連鎖'}[roKind(s)] : '輔助'
  }

  // 水面不可走，但伺服器允許在水面指定施放點。
  function roGroundBlocked(x,y) {
    return townBlocked(x,y) && !(R.skillV2() && town.map?.rows?.[Math.floor(y)]?.[Math.floor(x)] === '~')
  }
  function roCluster(lock, r) {
    const distance = (a,b) => Math.hypot(a.x-b.x,a.y-b.y)
    const mobs = Object.values(town.mobs).filter(m => m.st !== 2)
    const score = p => mobs.filter(m => distance(m,p) <= r).length
    let best = lock, count = score(lock)
    for (const p of mobs) {
      if (distance(p,lock) > 2*r) continue
      const n = score(p)
      if (n > count && !roGroundBlocked(p.x,p.y) && roVisible(p.x,p.y)) { best = p; count = n }
    }
    return best
  }
  function roUseSkill(s, auto = false) {
    if (R.skillV2() && !usableSkills().includes(s)) return
    gatherStop()
    if (sendingSkills.has(s.id)) return
    if (!roAttackSkill(s)) { if (town.pending?.attack) town.pending = null; return castSkill(s) }   // 回復、增益：照舊直接施展
    if (!canFight()) return roTip('攻伐功法只能在野外施展')
    if (town.casting) return
    if ((state.cooldowns[s.id] || 0) > 0) return roTip(`「${s.name}」冷卻中`)
    if (state.mp < roCost(s)) return roTip('靈力不足')
    const kind = roKind(s)
    const manual = !auto || town.selectionOnly
    if (kind === 'circle') {
      if (R.skillV2() && (auto || gameSetting('ctl.autoTarget') !== false)) {
        const m = roMob()
        if (auto && (!m || m.st === 2)) {
          town.aim = null
          return roAcquire(s, town.map?.dummy ? Infinity : 12)
        }
        if (m && m.st !== 2) {
          const p = auto && roVisible(m.x,m.y) ? roCluster(m,s.shape.r) : m
          town.aim = town.goalNpc = null
          if (manual) { town.chaseAt = -Infinity; town.path = null }
          town.selectionOnly = false
          town.target = p.i
          town.pending = {skill:s,ground:true,target:p.i,x:p.x,y:p.y}
          return
        }
      }
      if (town.pending || R.skillV2()) town.pending = town.target = town.path = null
      town.aim = s
      return roTip(`點選「${s.name}」的施放位置`, '#ffd27a')
    }
    town.aim = null
    if (R.skillV2()) town.goalNpc = null
    const o = roMob()
    if (kind === 'self' || !o || o.st === 2) {
      if (!auto && kind !== 'self' && gameSetting('ctl.autoTarget') === false) return roTip('請先選擇目標')
      return roAcquire(s, town.map?.dummy ? Infinity : 12)
    }
    if (manual) { town.chaseAt = -Infinity; town.path = null }
    town.selectionOnly = false
    town.pending = { skill: s }
  }

  // 滑鼠／觸控點擊地圖
  function roClick(e) {
    if (e.button === 1) return
    if (!town.map || !isOnline()) return
    if (e.button === 2) { town.aim = null; return }
    const cr = town.cv.getBoundingClientRect(), mr = town.miniRect, mx = e.clientX - cr.left, my = e.clientY - cr.top
    if (mr && mx >= mr.x && mx <= mr.x + mr.w && my >= mr.y && my <= mr.y + mr.h) { e.preventDefault(); return wmToggle(true, 'region') }   // 【世界地圖】點小地圖開區域地圖
    if (town.nav) town.nav.auto = false   // 自己點了別的地方：停止自動前往
    e.preventDefault()
    const p = roWorld(e), hit = roHit(p, e.pointerType === 'touch' || townPhone())
    if (!p) return
    if (town.casting) return
    town.selectionOnly = false
    if (!town.aim && hit?.node) return gatherSelect(hit.node)
    gatherStop()
    if (town.aim) {
      const s = town.aim; town.aim = null
      town.chaseAt = -Infinity
      if (roKind(s) === 'circle') { if (roGroundBlocked(p.x, p.y)) return roTip('那裡無法施放'); town.target = null; town.pending = { skill: s, ground: true, x: p.x, y: p.y }; return }
      if (hit && hit.mob) { town.target = hit.mob.i; town.pending = { skill: s }; return }
      return roTip('已取消')
    }
    town.pending = null; town.goalNpc = null
    if (hit && hit.mob && canFight()) { town.target = hit.mob.i; town.path = null; town.chaseAt = -Infinity; return }
    if (hit && hit.npc) { town.target = null; town.goalNpc = hit.npc; town.path = null; return }
    town.target = null
    if (roGo(p.x, p.y)) town.marker = { x: p.x, y: p.y, t0: performance.now() }
    else roTip('走不過去')
  }
  function roHover(e) {
    if (!town.map) return
    town.pointer = { clientX:e.clientX, clientY:e.clientY }
    const p = roWorld(e), hit = roHit(p); town.mouse = p
    town.cv.style.cursor = town.aim ? 'crosshair' : hit && hit.mob && canFight() ? 'url("data:image/svg+xml;utf8,<svg xmlns=%22http://www.w3.org/2000/svg%22 width=%2224%22 height=%2224%22><path d=%22M3 3 L14 14 M14 14 L11 17 M14 14 L17 11 M15 15 L20 20%22 stroke=%22%23ffe08a%22 stroke-width=%223%22 stroke-linecap=%22round%22/><path d=%22M3 3 L14 14%22 stroke=%22%23222%22 stroke-width=%221%22/></svg>") 3 3, crosshair' : hit && (hit.npc || hit.node) ? 'pointer' : 'default'
    town.hover = hit
  }

  // 畫在地圖上的提示：目的地標記、範圍預覽、詠唱條
  function roDrawWorld(ctx) {
    function rangePath(pos, radius) {
      ctx.beginPath()
      if (!hd.active && R.skillV2()) return ctx.arc(pos.x*TS,pos.y*TS,radius*TS,0,2*Math.PI)
      if (!hd.active) {
        ctx.ellipse(pos.x * TS, pos.y * TS, radius * TS, radius * TS * .62, 0, 0, 7)
        return
      }
      for (let i = 0; i < 64; i++) {
        const angle = i * Math.PI / 32
        const p = hdPoint(pos.x + radius * Math.cos(angle), pos.y + radius * Math.sin(angle))
        ctx.lineTo(p.x, p.y)
      }
      ctx.closePath()
    }
    const now = performance.now(), me = town.me
    const mk = town.marker
    if (!hd.active && mk && now - mk.t0 < 700 && town.path) {
      const a = (now - mk.t0) / 700
      ctx.strokeStyle = `rgba(255,236,160,${1 - a})`; ctx.lineWidth = 2
      ctx.beginPath(); ctx.ellipse(mk.x * TS, mk.y * TS, 10 + a * 8, 5 + a * 4, 0, 0, 7); ctx.stroke()
    }
    const d = town.skillDrag
    if (d && R.skillV2()) {
      const h = d.skill.shape
      const m = phoneAimTarget(me,town.mobs,d,town.target)
      const angle = d.aimed ? Math.atan2(d.dy,d.dx) : m ? Math.atan2(m.y-me.y,m.x-me.x) : 0
      ctx.save()
      ctx.strokeStyle = d.cancel ? '#ff5757' : '#ffe69ccc'
      ctx.fillStyle = d.cancel ? '#ff303044' : '#ffdc8033'
      ctx.lineWidth = 2
      ctx.beginPath()
      function vertex(x,y) {
        const a = me.x+x*Math.cos(angle)-y*Math.sin(angle)
        const b = me.y+x*Math.sin(angle)+y*Math.cos(angle)
        const p = hd.active ? hdPoint(a,b) : {x:a*TS,y:b*TS}
        ctx.lineTo(p.x,p.y)
      }
      if (h.kind === 'line') {
        vertex(0,-h.w/2); vertex(h.len,-h.w/2); vertex(h.len,h.w/2); vertex(0,h.w/2)
      } else if (h.kind === 'cone') {
        vertex(0,0)
        for (let i=-24;i<=24;i++) {
          const a = (i/24) * (h.deg/2) * Math.PI/180
          vertex(h.len*Math.cos(a),h.len*Math.sin(a))
        }
      } else if (h.kind === 'circle') {
        ctx.setLineDash([7,5]); rangePath(me,d.skill.range); ctx.stroke(); ctx.setLineDash([])
        const p = d.aimed ? phoneAimPoint(me,d,roGroundBlocked) : m && roCluster(m,h.r)
        rangePath(p || me,h.r)
      } else if (h.kind === 'self') rangePath(me,h.r)
      else {
        rangePath(me,d.skill.range)
        ctx.stroke()
        if (m) rangePath(m,.6)
      }
      ctx.closePath(); ctx.fill(); ctx.stroke()
      ctx.restore()
    } else if (d) {
      ctx.save()
      ctx.translate(me.x * TS, me.y * TS)
      ctx.strokeStyle = d.cancel ? '#ff5757' : '#ffe69c'
      ctx.fillStyle = d.cancel ? '#ff303044' : '#ffcf5033'
      ctx.lineWidth = 2
      function circle(x,y,r,fill) {
        ctx.beginPath()
        ctx.arc(x*TS,y*TS,r*TS,0,2*Math.PI)
        if (fill) ctx.fill()
        ctx.stroke()
      }
      ctx.globalAlpha = .7
      ctx.setLineDash([7,5])
      circle(0,0,d.skill.range,false)
      ctx.setLineDash([])
      if (d.skill.aoe) {
        const p = d.aimed ? phoneAimPoint(me,d,townBlocked) : phoneAimTarget(me,town.mobs,d,town.target)
        if (p) {
          const x = p.x-me.x, y = p.y-me.y
          ctx.beginPath(); ctx.moveTo(0,0); ctx.lineTo(x*TS,y*TS); ctx.stroke()
          ctx.globalAlpha = 1
          circle(x,y,d.skill.aoe,true)
        }
      } else if (d.aimed) {
        const a = Math.atan2(d.dy,d.dx), half = 35*Math.PI/180
        ctx.beginPath(); ctx.moveTo(0,0)
        ctx.arc(0,0,d.skill.range*TS,a-half,a+half)
        ctx.closePath(); ctx.fill(); ctx.stroke()
        const m = phoneAimTarget(me,town.mobs,d)
        if (m) {
          ctx.globalAlpha = 1
          ctx.lineWidth = 4
          ctx.shadowColor = ctx.strokeStyle
          ctx.shadowBlur = 8
          circle(m.x-me.x,m.y-me.y,.6,true)
        }
      }
      ctx.restore()
    }
    const s = !d && (town.aim || (town.pending && town.pending.ground && town.pending.skill))
    if (s && roKind(s) === 'circle') {
      const p = town.aim ? town.mouse || (R.skillV2() && me) : town.pending
      if (R.skillV2() && town.aim) {
        ctx.save()
        ctx.strokeStyle = '#ffe69c88'
        ctx.setLineDash([6,6])
        rangePath(me,s.range)
        ctx.stroke()
        ctx.restore()
      }
      if (p) {
        const far = Math.hypot(p.x - me.x, p.y - me.y) > s.range
        ctx.fillStyle = far ? 'rgba(255,120,80,.12)' : 'rgba(255,214,120,.16)'; ctx.strokeStyle = far ? 'rgba(255,120,80,.8)' : 'rgba(255,214,120,.9)'; ctx.lineWidth = 2
        rangePath(p, R.skillV2() ? s.shape.r : s.aoe)
        ctx.fill()
        ctx.stroke()
      }
    }
    if (town.aim && roKind(town.aim) !== 'circle') {
      ctx.strokeStyle = 'rgba(255,214,120,.35)'
      ctx.setLineDash([6, 6])
      rangePath(me, town.aim.range)
      ctx.stroke()
      ctx.setLineDash([])
    }
    const bar = (x, y, f, label, below = false) => {
      const point = hdPoint(x, y, below ? 0 : 3)
      const w = 54
      const px = point.x - w / 2
      const py = point.y + (below ? 26 : hd.active ? -32 : -58)
      ctx.fillStyle = 'rgba(0,0,0,.65)'; ctx.fillRect(px - 1, py - 1, w + 2, 7)
      ctx.fillStyle = '#7fd3ff'; ctx.fillRect(px, py, w * Math.min(1, f), 5)
      if (label) {
        ctx.font = '11px sans-serif'
        ctx.textAlign = 'center'
        ctx.textBaseline = 'alphabetic'
        ctx.save()
        ctx.lineJoin = 'round'
        ctx.strokeStyle = '#50220e'
        ctx.lineWidth = 4
        ctx.strokeText(label, point.x, py - 3)
        ctx.fillStyle = '#ffe6a8'
        ctx.fillText(label, point.x, py - 3)
        ctx.restore()
      }
    }
    if (gatherJob?.busy) {
      const g = gatherJob
      bar(me.x, me.y, g.ms ? Math.min(1, Math.max(0, (now - g.start) / g.ms)) : 0, g.label + '中', true)
    }
    if (town.casting) {
      const c = town.casting
      c.progress = Math.max(c.progress, Math.min(c.waiting ? 0.95 : 1, (now - c.t0) / c.ms))
      bar(me.x, me.y, c.progress, c.skill.name)
    }
    for (const [n, o] of Object.entries(town.players)) if (o.cast && n !== net.name) { const f = (now - o.cast.t0) / o.cast.ms; if (f < 1) bar(o.x, o.y, f, o.cast.s); else o.cast = null }
  }
  function roOtherCast(d) { const o = town.players[d.n]; if (o) o.cast = { s: d.s, ms: Math.max(1, d.ms), t0: performance.now() } }

  // 快捷列：每個角色各自記在瀏覽器裡（9 格功法 id）
  const RO_SLOTS = 9
  function roPill(id) {
    const item = ITEMS[id]
    return item?.type === 'pill' && ['restoreHp','restoreMp','restoreAll','buff'].includes(item.effect?.type)
  }
  function roSlotPill(slot) {
    const id = typeof slot === 'string' && slot.startsWith('item:') && slot.slice(5)
    return id && roPill(id) ? id : ''
  }
  function roBagPills() {
    return Object.keys(state.inventory).filter(id => state.inventory[id] > 0 && roPill(id))
  }
  function roPillCooldown(id) {
    return typeof R.isRestorePill === 'function' && R.isRestorePill(id) ? state.cooldowns.pill || 0 : 0
  }
  function roPillFace(id) {
    return `<span class="skillFace">${itemArt(id) || esc(ITEMS[id].icon)}<small>${state.inventory[id] || 0}</small><em></em></span>`
  }
  function roAutoLevel() {
    try {
      const n = Number(localStorage.getItem('roAutoPill:' + (net.name || '')))
      if (n === 30 || n === 50) return n
    } catch (e) {}
    return 0
  }
  let roPillNext = 0, roPillBusy = false
  async function roAutoPill(max) {
    const now = performance.now(), pct = state.hp * 100 / max
    if (roPillBusy || now < roPillNext || state.cooldowns.pill > 0 || !town.curMap || !inFieldMap() || inSectHome() || !isOnline() || !(pct > 0 && pct < roAutoLevel())) return
    const pills = roBagPills(), normal = pills.filter(id => baseItem(id) !== 'bigHpPill')
    const id = normal.filter(k => ITEMS[k].effect.type === 'restoreHp')
      .sort((a,b) => ITEMS[a].effect.value - ITEMS[b].effect.value)[0]
      || normal.find(k => ITEMS[k].effect.type === 'restoreAll')
      || (pct < 15 && pills.find(k => baseItem(k) === 'bigHpPill'))
    if (!id) return
    // 送出前先鎖定，避免回應延遲或重繪時重複服藥。
    roPillNext = now + 3000
    roPillBusy = true
    try {
      const result = await useItem(id)
      if (result?.ok) addLog('🩹 自動服用' + ITEMS[id].name)
    } finally { roPillBusy = false }
  }
  function roHotbar() {
    const bar = roStoredBar()
    if (!R.skillV2()) return bar
    const active = new Set(usableSkills().map(s => s.id))
    return bar.map(id => active.has(id) || roSlotPill(id) ? id : '')
  }
  function roStoredBar() {
    const key = 'roHotbar:' + (net.name || '')
    let bar = null
    try { bar = JSON.parse(localStorage.getItem(key) || 'null') } catch (e) {}
    if (!Array.isArray(bar)) {
      const sk = usableSkills()
      bar = [...sk.filter(roAttackSkill), ...sk.filter(s => !roAttackSkill(s))].slice(0, RO_SLOTS).map((s) => s.id)
      // 未手動編排時也保留卸下的格位，新招依序補入剩餘空格。
      if (R.skillV2() && net.name) {
        const autoKey = key + ':default:' + (state.sect || '')
        try {
          const saved = JSON.parse(localStorage.getItem(autoKey))
          if (Array.isArray(saved)) bar = [...new Set([...saved, ...bar])].slice(0, RO_SLOTS)
          if (bar.length !== saved?.length) localStorage.setItem(autoKey, JSON.stringify(bar))
        } catch {}
      }
    }
    while (bar.length < RO_SLOTS) bar.push('')
    return bar.slice(0, RO_SLOTS)
  }
  function roSetSlot(i, id) {
    if (R.skillV2() && id && !roSlotPill(id) && !usableSkills().some(s => s.id === id)) return
    const bar = roStoredBar()
    if (id) bar.forEach((value, j) => { if (value === id) bar[j] = '' })
    bar[i] = id
    try { localStorage.setItem('roHotbar:' + (net.name || ''), JSON.stringify(bar)) } catch (e) {}
    if (!town.hotEdit) town.barSig = ''
  }
  const skillCells = Object.freeze({
    basic:0, flame:1, wind:2, thunder:3, water:4,
    qyJian:5, qyGang:6, qyWanjian:7, qyFeixian:8,
    xtTuna:9, xtLei:10, xtZhao:11, xtSanhua:12,
    ddHui:13, ddHuo:14, ddHuan:15, ddZhen:16,
    jgShen:17, jgQuan:18, jgBu:19, jgZhang:20,
    xsYing:21, xsKuang:22, xsHai:23, xsGui:24,
    wdYan:25, wdGu:26, wdXin:27, wdBu:28,
    ymZhua:29, ymShi:30, ymYu:31, ymLun:32,
    ysYu:33, ysHou:34, ysBen:35, ysLong:36,
    wbBiao:37, wbHu:38, wbCai:39, wbBao:40,
    gyXing:41, gyFeng:42, gyXi:43, gyShi:44, gyDian:45,
    gySha:46, gyShuang:47, gyHong:48, gyHu:49, gyLai:50,
    qyYue:51, qyCun:52, xtWang:53, xtXian:54, ddWu:55, ddXian:56,
    jgKou:57, jgLian:58, xsSi:59, xsYu:60, wdZhen:61, wdShe:62,
    ymDeng:63, ymQiao:64, ysChao:65, ysYi:66, wbLv:67, wbJing:68
  })
  const skillSheet = new Image()
  skillSheet.onload = () => document.documentElement.classList.add('skillsLoaded')
  skillSheet.src = './hd2d/art/ui-skills.png'
  function skillArt(id, glyph) {
    const n = skillCells[id], mapped = Number.isInteger(n) && (n <= 50 || R.skillV2())
    if (R.skillV2() && mapped && n > 0) {
      const i = n - 1
      return `<span aria-hidden="true" class="skillArt mapped v3" style="background-position:${i%8*100/7}% ${Math.floor(i/8)*100/8}%">${esc(glyph)}</span>`
    }
    const pos = mapped ? `background-position:${n % 8 * 100 / 7}% ${Math.floor(n / 8) * 20}%` : ''
    return `<span aria-hidden="true" class="skillArt${mapped ? ' mapped' : ''}" style="${pos}">${esc(glyph)}</span>`
  }
  function updateTimers(el, bar) {
    for (const timer of el.querySelectorAll('.skillFace em')) {
      const slot = timer.closest('[data-fslot],[data-phone-slot]')
      const id = bar[slot.dataset.fslot ?? slot.dataset.phoneSlot], pill = roSlotPill(id)
      const cd = pill ? roPillCooldown(pill) : state.cooldowns[id] || 0
      const label = cd > 0 ? String(Math.ceil(cd)) : ''
      if (timer.textContent === (window.I18N ? I18N.t(label) : label)) continue
      timer.textContent = label
      slot.classList.toggle('cooling', cd > 0)
      if (cd > 0) {
        const duration = pill ? R.PILL_CD || 3 : SKILLS.find(s => s.id === id)?.cooldown || cd
        timer.style.setProperty('--remaining', Math.min(100, 100 * cd / duration) + '%')
      }
    }
  }
  function roHotbarHtml(inField) {   // 快捷列：標示 1–9；可以拖曳互換位置，也可以從「功法」視窗把功法拖進來
    const bar = roHotbar(), usable = usableSkills()
    if (town.hotEdit) {
      const pills = roBagPills(), level = roAutoLevel()
      const opts = (cur) => `<option value="">（空）</option>` + usable.map((s) => `<option value="${s.id}" ${s.id === cur ? 'selected' : ''}>${esc(s.name)}${'・' + roTag(s)}</option>`).join('')
        + '<optgroup label="丹藥">' + pills.map(id => `<option value="item:${id}" ${cur === 'item:' + id ? 'selected' : ''}>${esc(ITEMS[id].name)} × ${state.inventory[id]}</option>`).join('')
        + (roSlotPill(cur) && !pills.includes(roSlotPill(cur)) ? `<option selected disabled value="${cur}">${esc(ITEMS[roSlotPill(cur)].name)} × 0</option>` : '') + '</optgroup>'
      return `<div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(150px,1fr));gap:6px;width:100%">${bar.map((id, i) => `<label class="xs" style="display:flex;gap:4px;align-items:center"><b>${i + 1}</b><select data-hotslot="${i}" style="flex:1;min-width:0">${opts(id)}</select></label>`).join('')}</div>
        <label>氣血低於 <select data-auto-pill>${[0,30,50].map(n => `<option value="${n}" ${level === n ? 'selected' : ''}>${n ? n + '%' : '關閉'}</option>`).join('')}</select> 自動服藥</label>
        <button type="button" class="btn btn-primary" style="padding:4px 12px;margin-top:6px" data-hotset>完成</button>`
    }
    const key = (i) => `<b style="position:absolute;left:4px;top:2px;font-size:11px;color:var(--tone-gold-2)">${esc(keyLabel(String(i + 1)))}</b>`
    const base = 'position:relative;padding:4px 6px 4px 16px;font-size:12px;min-width:58px'
    return bar.map((id, i) => {
      const pill = roSlotPill(id)
      if (pill) {
        const name = esc(ITEMS[pill].name), count = state.inventory[pill] || 0
        return `<button type="button" class="btn btn-ghost skillSlot" style="${count ? '' : 'filter:grayscale(1);opacity:.55'}" draggable="true" data-fslot="${i}" title="${name} × ${count}｜拖曳可換位置">${key(i)}${roPillFace(pill)}<span class="skillName">${name}</span></button>`
      }
      const s = id && SKILLS.find((x) => x.id === id), ok = s && usable.includes(s)
      if (!ok) return `<button type="button" class="btn btn-ghost" style="${base}" data-fslot="${i}" aria-label="快捷鍵 ${esc(keyLabel(String(i + 1)))} 空格" title="空格：把功法或丹藥拖到這裡">${key(i)}</button>`
      const low = state.mp < roCost(s)
      const tag = R.skillV2() ? roTag(s) : s.range ? (s.aoe ? '範圍' : s.cast ? `詠唱${s.cast}s` : '瞬發') : '輔助'
      const label = `${esc(keyLabel(String(i + 1)))} ${esc(s.name)}，消耗 ${roCost(s)} 靈力`
      return `<button type="button" class="btn btn-ghost skillSlot ${roAttackSkill(s) && !inField ? 'unavailable' : ''} ${low ? 'lowMana' : ''} ${town.casting?.skill.id === id ? 'chant' : ''}" draggable="true" data-fslot="${i}" aria-label="${label}" title="${label}｜${esc(s.description)}（${tag}，射程 ${s.range || '—'}）｜拖曳可換位置">
        ${key(i)}<span class="skillFace">${skillArt(id, s.element)}<small>${roCost(s)}</small><em></em></span><span class="skillName">${esc(s.name)}</span></button>`
    }).join('') + `<button type="button" class="btn btn-ghost" style="padding:4px 8px;font-size:12px;flex:none;width:auto;min-width:0" data-hotset title="用選單設定快捷列（手機用）">設定</button>`
  }
  function roSwapSlots(a, b) {
    if (R.skillV2() && !roHotbar()[a]) return
    const bar = roStoredBar(); [bar[a], bar[b]] = [bar[b], bar[a]]
    try { localStorage.setItem('roHotbar:' + (net.name || ''), JSON.stringify(bar)) } catch (e) {}
    town.barSig = ''
  }
  window.quickPill = {
    can(id) {
      return typeof id === 'string' && roPill(id) && state.inventory[id] > 0
    },
    slots() {
      const skills = usableSkills()
      return roHotbar().map((id, i) => ({
        i, label: keyLabel(String(i + 1)),
        name: ITEMS[roSlotPill(id)]?.name || skills.find(s => s.id === id)?.name || '空'
      }))
    },
    put(i, id) {
      if (!Number.isInteger(i) || i < 0 || i >= RO_SLOTS || !quickPill.can(id)) return false
      const value = 'item:' + id, from = roHotbar().indexOf(value)
      if (from < 0) roSetSlot(i, value)
      else if (from !== i) roSwapSlots(from, i)
      if (roHotbar()[i] !== value) return false
      town.barSig = ''   // 設定選單也要更新，townBarUpdate 會等 select 失焦再重畫
      roTip(`已放到快捷列第 ${i + 1} 格`, '#ffd27a')
      return true
    }
  }
  let roDragTimer, roDragObserver
  function roEndDrag() {
    if (!town.dragging) return
    clearTimeout(roDragTimer)
    roDragObserver?.disconnect()
    roDragObserver = null
    town.dragging = false
    town.barSig = ''
    document.body.classList.remove('item-dragging')
    document.querySelectorAll('[data-fslot]').forEach(el => { el.style.outline = '' })
  }
  // 只有背包格消失時取消拖曳，功法與快捷列重畫後仍可放下。
  function roWatchDrag(source) {
    roDragObserver = new MutationObserver(() => {
      if (!source.isConnected || source.closest('.hidden,[hidden],dialog:not([open])')) roEndDrag()
    })
    for (let el = source; el; el = el.parentElement) {
      roDragObserver.observe(el, { childList: true, attributeFilter: ['class','hidden','open'] })
    }
  }
  document.addEventListener('dragstart', (e) => {
    roEndDrag()
    const item = e.target.closest?.('[data-item-drag]')
    const sl = e.target.closest && e.target.closest('[data-fslot]'), sk = e.target.closest && e.target.closest('[data-skill-drag]')
    if (sl) { e.dataTransfer.setData('text/plain', 'slot:' + sl.dataset.fslot); e.dataTransfer.effectAllowed = 'move'; town.dragging = true }
    else if (sk) { e.dataTransfer.setData('text/plain', 'skill:' + sk.dataset.skillDrag); e.dataTransfer.effectAllowed = 'copy'; town.dragging = true }
    else if (item) {
      const id = item.dataset.itemDrag
      if (!quickPill.can(id)) return e.preventDefault()
      e.dataTransfer.setData('text/plain', 'item:' + id)
      e.dataTransfer.effectAllowed = 'copy'
      town.dragging = true
      roDragTimer = setTimeout(() => document.body.classList.add('item-dragging'), 0)
      roWatchDrag(item)
    } else return
    const art = item ? item.querySelector('.itemArt') || item.firstElementChild : (sl || sk).querySelector('.skillArt')
    if (art) e.dataTransfer.setDragImage(art, art.offsetWidth / 2, art.offsetHeight / 2)
  })
  document.addEventListener('dragover', (e) => { const sl = e.target.closest && e.target.closest('[data-fslot]'); if (sl && town.dragging) { e.preventDefault(); sl.style.outline = '2px solid var(--accent)' } })
  document.addEventListener('dragleave', (e) => { const sl = e.target.closest && e.target.closest('[data-fslot]'); if (sl) sl.style.outline = '' })
  window.addEventListener('drop', roEndDrag, true)
  window.addEventListener('dragend', roEndDrag, true)
  window.addEventListener('blur', roEndDrag)
  window.addEventListener('pagehide', roEndDrag)
  document.addEventListener('visibilitychange', () => { if (document.hidden) roEndDrag() })
  // 來源格重畫後 dragend 可能無法冒泡，恢復一般滑鼠操作時補清理。
  function roCheckDragButtons(e) {
    if (town.dragging && !roDragObserver && (e.type === 'mousedown' || e.buttons === 0)) roEndDrag()
  }
  window.addEventListener('mousedown', roCheckDragButtons, true)
  window.addEventListener('mousemove', roCheckDragButtons, true)
  window.addEventListener('pointermove', roCheckDragButtons, true)
  document.addEventListener('drop', (e) => {
    const sl = e.target.closest && e.target.closest('[data-fslot]'); if (!sl) return
    e.preventDefault(); sl.style.outline = ''
    const d = e.dataTransfer.getData('text/plain') || '', to = Number(sl.dataset.fslot)
    if (d.startsWith('slot:')) { const from = Number(d.slice(5)); if (from !== to) roSwapSlots(from, to) }
    else if (d.startsWith('item:')) quickPill.put(to, d.slice(5))
    else if (d.startsWith('skill:')) {
      const id = d.slice(6)
      if (R.skillV2() && !usableSkills().some(s => s.id === id)) return
      const bar = roHotbar(), was = bar.indexOf(id)
      if (was >= 0 && was !== to) roSwapSlots(was, to); else if (was < 0) roSetSlot(to, id)
      roTip(`已放到快捷列第 ${to + 1} 格`, '#ffd27a')
    }
  })


// 野外戰鬥、招式動畫銜接、試煉塔
  /* ---------- 野外即時戰鬥 ---------- */
  async function fieldEnter(id) {
    if (!isOnline()) return addLog('需要登入連線才能進入野外。', 'danger')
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
    applyServerState(r.state)
    for (const [t, tone] of r.logs || []) addLog(t, tone)   // 【洞府】走出洞府時的出關訊息
    if (r.map.id === 'town') toTown(r.map, r.x, r.y)
    else { town.map = r.map; town.curMap = r.map.id; town.players = {}; town.mobs = {}; town.fx = []; town.me.x = r.x; town.me.y = r.y; town.lastSent = ''; town.barSig = ''; town.near = undefined }
    roReset(); town.roMap = town.curMap
    const w = r.map.world
    addLog(w ? `來到「${r.map.name}」——第 ${w.ring} 圈・${REALMS[w.realm]}期區域${w.realm > state.realm ? '，此地妖獸遠比你強大，務必小心！' : '。'}` : `回到「${r.map.name}」。`, w && w.realm > state.realm ? 'danger' : 'gold')
    setTimeout(() => { town.warping = false }, 600)
    render()
  }
  function toTown(map, x, y) {
    roReset()
    town.map = town.townMap = map; town.curMap = 'town'; town.players = {}; town.mobs = {}; town.fx = []
    town.me.x = x; town.me.y = y; town.lastSent = ''; town.barSig = ''; town.near = undefined
  }
  async function fieldLeave() {
    gatherStop()
    const r = await api('enter', { map: 'town' })
    if (r.ok) { applyServerState(r.state); for (const [t, tone] of r.logs || []) addLog(t, tone); const fromCave = town.curMap === 'cave'; toTown(r.map, r.x, r.y); roReset(); addLog(fromCave ? '走出洞府，回到主城。' : '施展遁術，回到主城。') }
    render(); renderInfo()
  }
  function fieldHit(d) {   // 伺服器已扣好氣血，這裡只顯示
    if (d.gatherStop || d.hp <= 0) gatherStop()
    mobAttack(d)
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
  fieldKill.rewardFx = function (map, name, due, reward) {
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
        let line = 0
        for (const l of d.loot) if (ITEMS[l.item]) townFloat(x, y - (58 + offset + line++ * 18) / TS, `${ITEMS[l.item].name}×${l.qty}`, '#8fd0ff', 0, l.item)
      }, 250)
    }
    if (index >= 0) {
      const [other] = queue.splice(index, 1)
      clearTimeout(other.timer)
      show(reward || other.reward, due ?? other.due)
      return
    }
    const entry = { map, name, due, reward }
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
    if (bagOpen()) renderBagPanel(true)
  }
  async function fieldAttack(skill, opt = {}) {
    gatherStop()   // 【RO 操作】opt.target：妖獸編號；opt.x/opt.y：範圍功法的施放位置
    town.atkAt = performance.now()
    const tg = opt.target != null ? town.mobs[opt.target] : null
    const aim = tg || (opt.x != null ? { x: opt.x, y: opt.y } : null)
    if (aim) roFace(aim.x, aim.y)
    let impactAt = 0
    if (!skill && tg && fxTownOn()) impactAt = performance.now() + SkillFX.strike('world', null, fxMe, { x: tg.x * TS, y: tg.y * TS + mobImpact(tg) }, { owner: net.name })   // 【招式動畫】普攻：御劍出擊
    const map = town.map
    const targets = skill?.aoe ? { ...town.mobs } : null
    const r = await api('attack', { skill: skill ? skill.id : null, target: opt.target != null ? opt.target : null, x: opt.x, y: opt.y })
    if (r.state) applyServerState(r.state)
    for (const [t, tone] of r.logs || []) addLog(t, tone)
    if (!r.ok) {
      if (r.dead) { town.stopPhoneAttack?.(); town.resetStick?.(); town.target = null; return }
      if (r.far) { if (skill) roTip(r.error || '距離太遠'); return }   // 普攻：下一格畫面會自動再走近
      if (r.error) { roTip(r.error); if (!r.interrupted) addLog(r.error, 'danger') }
      render(); return
    }
    const hits = r.hits && r.hits.length ? r.hits : r.mi != null ? [r] : []
    let hitMs = 0
    if (skill && fxTownOn()) {   // 【招式動畫】功法動畫，傷害數字等打中才跳
      const at = skill.aoe ? { x: opt.x, y: opt.y } : { x: r.mx, y: r.my }
      hitMs = SkillFX.strike('world', skill, fxMe, { x: at.x * TS, y: at.y * TS + (skill.aoe ? -6 : mobImpact(tg || town.mobs[r.mi])) }, { owner: net.name })
      SkillFX.callout('world', fxMe, skill.name)   // 出招時喊出功法名
    }
    if (impactAt) hitMs = Math.max(0, impactAt - performance.now())
    for (const [i, h] of hits.entries()) {
      const delay = hitMs + i * 40
      const mob = targets?.[h.mi] || town.mobs[h.mi] || (!skill?.aoe && tg)
      const offset = SkillFX.number('world', { x: h.mx * TS, y: h.my * TS + (mob?.bossArt ? -mob.bossArt.height : mobImpact(mob)) }, h.dmg, skill ? 1 : 0, delay, '', h.mi)
      if (h.hp === 0 && offset != null && map === town.map) {
        const name = (i === 0 && r.name) || (mob && map.types?.[mob.t]?.name)
        fieldKill.rewardFx(map, name, performance.now() + delay + 450)
      }
      const o = town.mobs[h.mi]
      if (map === town.map && o) {
        if (h.hp < o.hp && mobSheet(mobType(o))) o.flashAt = performance.now() + delay
        o.hp = h.hp
      }
    }
    if (skill && skill.aoe && !hits.length) roTip('範圍內沒有妖獸')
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
    return { x: town.me.x * TS, y: foot - 21, foot, chest: foot - Looks.cell(Looks.sheet(state.look)).h * 0.56 }
  }
  const fxTownOn = () => state.nav === 'town' && !!town.cv && town.cv.isConnected
  function fxFieldSkill(skill, r) {   // 野外施展攻伐功法；回傳打中目標的時間（毫秒）
    if (!fxTownOn()) return 0
    SkillFX.callout('world', fxMe, skill.name)
    return SkillFX.strike('world', skill, fxMe, { x: r.mx * TS, y: r.my * TS + mobImpact(town.mobs[r.mi]) }, { owner: net.name })
  }
  function fxSkillCast(skill, r, before) {   // 野外以外施展成功：回合制的攻伐功法、各處的回復／靈力／增益功法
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
    const hp = r.state?.hp - before.hp, mp = r.state?.mp - before.mp + skill.cost
    if (hp > 0 && skill.effects.some(e => e.t === 'heal')) SkillFX.number(layer, anchor, hp, 3)
    // 成功操作的版本會增加兩次。若夾有其他更新或超過戰報回靈量，就略過。
    const consecutive = before.v == null || r.state?.v == null || r.state.v === before.v + 2
    const reported = r.logs?.find(([line]) => line.startsWith('施展「' + skill.name + '」'))?.[0].match(/靈力 \+(\d+)/)
    if (consecutive && (!reported || mp <= Number(reported[1])) && mp > 0 && Number.isSafeInteger(skill.cost) && skill.effects.some(e => e.t === 'mp')) SkillFX.number(layer, anchor, mp, 4)
    if (r.state?.battle) fxBattleNumbers(r, skill, 0)
    if (world) { SkillFX.callout('world', fxMe, skill.name); SkillFX.selfCast('world', skill, fxMe); return }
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
    if (!line.startsWith(skill ? '你施展「' + skill.name + '」' : '你攻擊「')) return
    const dealt = line.match(/，造成 (\d+) 點傷害。$/)
    if (dealt) SkillFX.number('screen', '#infoBody .combatant .monster-icon', Number(dealt[1]), skill ? 1 : 0, hit)
    if (counter) SkillFX.number('screen', '#infoBody .combatant .avatar', Number(counter[1]), 2, hit + 250)
  }
  function fxBattleHit(hp0, r) {   // 回合制普攻：御劍出擊，被反擊時頭像閃紅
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
  function reserveTowerSpace() {
    if (towerSpace || !towerHud || tb.left == null || tb.leftMap !== town.curMap) return
    const style = towerSpace = document.createElement('style')
    style.textContent = `#townWrap.orpg.phoneUi #phTask.phoneSlot {
      display:block; box-sizing:content-box; top:${towerHud.status.bottom}px; border-top:30px solid transparent;
      background-clip:padding-box; min-width:130px;
    }`
    document.head.appendChild(style)
    requestAnimationFrame(function checkTowerSpace() {
      if (townPhone() && town.map?.tower && tb.left != null && tb.leftMap === town.curMap)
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
        const x = a.x * TS, y = a.y * TS, r = a.r * TS
        ctx.globalAlpha = 0.18; ctx.fillStyle = w.rage ? '#ff1a1a' : '#ff3b3b'
        ctx.beginPath(); ctx.ellipse(x, y, r, r * 0.6, 0, 0, Math.PI * 2); ctx.fill()          // 整個範圍
        ctx.globalAlpha = 0.3 + 0.25 * k
        ctx.beginPath(); ctx.ellipse(x, y, r * k, r * k * 0.6, 0, 0, Math.PI * 2); ctx.fill()  // 由內往外填滿 = 還剩多久生效
        ctx.globalAlpha = 0.95; ctx.strokeStyle = w.rage ? '#ff2a2a' : '#ff5a5a'; ctx.lineWidth = w.rage ? 4 : 3
        ctx.setLineDash([10, 6]); ctx.lineDashOffset = -now / 40
        ctx.beginPath(); ctx.ellipse(x, y, r, r * 0.6, 0, 0, Math.PI * 2); ctx.stroke(); ctx.setLineDash([])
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
    const now = performance.now(), s = tbState(d.i)
    s.windStart = now
    s.wind = now + d.dur
    if (d.at.length || d.line) tb.warns.push({ start: now, end: now + d.dur, at: d.at, line: d.line, rage: d.rage })
    SkillFX.callout('world', () => { const p = tbBossTop(d.i); return { x: p.x, y: p.y - (town.mobs[d.i]?.bossArt ? 38 : 70) } }, d.name, d.rage ? '#ff4a3a' : '#ff9a8a')
    if (d.rage) { SkillFX.shake(4, 500); addLog(`⚠ BOSS 施展殘血技「${d.name}」！快離開紅圈！`, 'danger') }
  }
  function towerBossFx(d) {   // 技能生效
    if (!town.map || d.m !== town.curMap) return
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

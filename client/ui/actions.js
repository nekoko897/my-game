// 送出動作、伺服器狀態套用、傳書視窗
  /* 氣血／靈力自然回復速度倍率（1 = 原速，數字越小越慢）。丹藥因此更有價值。 */
  const regenAcc = { hp: 0, mp: 0 }

  /* =========================================================
   * 與伺服器同步（第二、三階段：伺服器權威）
   * 所有會改變數值的操作都送到伺服器，由伺服器依 shared/game-rules.js 計算後回傳最新狀態，前端只負責顯示。
   *   - 一般操作：act(類型, 參數) → POST /api/act
   *   - 野外攻擊：/api/attack；魔蛟：/api/boss/attack；拍賣：各自的 API
   * 前端的 tick() 只做「畫面預測」（回血、冷卻倒數、閉關），每 3 秒向伺服器同步一次，以伺服器數值為準。
   * 在主控台改 state 只會改到畫面，下一次同步就會被伺服器的數值蓋回來。
   * ========================================================= */
  let pendingLookRestore = false
  function receiveLookFlags(r, login = false) {
    if (login) pendingLookRestore = false
    if (!r || !login && !('gearLook' in r || 'hero25' in r || 'hero25Only' in r)) return false
    const hero = login || 'hero25' in r ? r.hero25 === true : net.hero25
    const gear = login || 'gearLook' in r ? r.gearLook === true : net.gearLook
    const only = login || 'hero25Only' in r ? r.hero25Only === true : net.hero25Only
    if (hero === net.hero25 && gear === net.gearLook && only === net.hero25Only) return false
    // hello 可能先於同步存檔抵達，回退時等伺服器送回原造型。
    if (only !== net.hero25Only) pendingLookRestore = !login && net.hero25Only === true && !only
    if (!login && only && !net.hero25Only) {
      const outfit = R.outfitOf?.(state)
      const prefix = R.OUTFITS?.find(o => o.id === outfit)?.look || state.look?.[0] || 'm'
      state.look = prefix + (state.look?.slice(1, 6) || '00000') + '1'
      state.look25 = 1
    }
    net.hero25Only = only
    if (only && $('lookWin')) lookClose()
    net.hero25 = hero
    net.gearLook = gear
    if (!login) {
      document.dispatchEvent(new Event('lookLoaded'))
      renderNav()
    }
    return true
  }
  function applyServerState(sv) {
    if (!sv) return
    if (state.v != null && sv.v != null && sv.v < state.v) return   // 比目前舊的回應（網路先後順序），忽略
    const gv = Looks.gear(state.equipped)
    Object.assign(state, sv)   // 伺服器狀態不含介面欄位（目前分頁等），不會被蓋掉
    if (pendingLookRestore && 'look' in sv) {
      pendingLookRestore = false
      if (sv.look === null) lookOpen(false)
    }
    if (gv !== Looks.gear(state.equipped)) document.dispatchEvent(new Event('lookLoaded'))
    if (R.skillV2() && typeof roResBar === 'function') roResBar()
  }
  function showResult(r, opt = {}) {
    if (!r) return r
    if (r.state) applyServerState(r.state)
    for (const [t, tone] of r.logs || []) addLog(t, tone)
    if (r.ok === false && r.error) addLog(r.error, 'danger')
    render()
    if (opt.info !== false && infoView() !== 'town') renderInfo()
    else caveSyncView()   // 【洞府】定期同步時爐火若自動收取、接續排程，立即更新畫面
    renderInventoryWindows(true)
    return r
  }
  async function act(type, p = {}, opt) {
    if (!isOnline()) { addLog('需要登入連線。', 'danger'); return null }
    const r = await api('act', { type, p })
    // 拒絕時若未附存檔，立即取回背包與爐位排程，保留原操作的錯誤訊息。
    if ((type === 'caveCraft' || type === 'buy') && r?.ok === false && !r.state) {
      await act('sync')
    }
    if (type === 'sync') {
      const lookChanged = receiveLookFlags(r)
      const changed = receiveSkillMode(r)
      if (changed || lookChanged) opt = { ...opt, info: true }
      else if (R.skillV2() && infoView() === 'techniques' && r.state) {
        const progress = s => [s.heart, s.sect, s.mastery, s.masteryDay, s.res, s.learned, s.arts, s.secret, s.contribution, s.inventory, s.story, s.codex, s.adv]
        if (JSON.stringify(progress(state)) !== JSON.stringify(progress(r.state))) opt = { ...opt, info: true }
      }
    }
    if (r && !r.state && (type === 'sync' || r.error === '操作太快')) return r   // 點太快被伺服器擋下：安靜略過，不洗版
    const result = showResult(r, opt)
    if (type === 'sync' && (r.needLook === false || (r.needLook == null && r.hero25Only === false))) closeLookPicker()
    return result
  }
  const mailPopup = { el: null, ids: [], messages: [] }
  function mailBuild() {
    if (mailPopup.el) return mailPopup.el
    const el = document.createElement('div')
    el.setAttribute('role', 'alertdialog'); el.setAttribute('aria-modal', 'true'); el.setAttribute('aria-labelledby', 'mailTitle')
    el.style.cssText = 'position:fixed;inset:0;z-index:80;display:none;align-items:center;justify-content:center;padding:16px;background:var(--modal-overlay);backdrop-filter:blur(3px)'
    el.innerHTML = '<div class="panel" style="width:min(480px,92vw);padding:24px"><h2 id="mailTitle" class="panel-title">天道傳書</h2><div id="mailMessages" class="stack" style="max-height:55vh;overflow:auto;margin:16px 0"></div><div style="text-align:center"><button type="button" class="btn btn-gold" id="mailAccept">收下</button></div></div>'
    document.body.appendChild(el)
    const close = () => { el.style.display = 'none'; const ids = mailPopup.ids.splice(0); mailPopup.messages.length = 0; if (ids.length) { api('mail/ack', { ids }); render(); renderInventoryWindows(); if (['market', 'auction', 'pets'].includes(infoView())) renderInfo() } }
    el.querySelector('#mailAccept').addEventListener('click', close)
    window.addEventListener('keydown', (e) => { if (e.key === 'Escape' && el.style.display === 'flex') { e.preventDefault(); e.stopPropagation(); close() } })
    mailPopup.el = el
    return el
  }
  function mailPaint() {
    if ($('lookPicker')?.open) return
    const el = mailBuild()
    el.querySelector('#mailMessages').innerHTML = mailPopup.messages.map((m) => {
      let text = esc(m.text || '收到一封傳書。')
      if (m.kind === 'item' && Object.hasOwn(ITEMS, m.item)) {
        const { icon, name } = ITEMS[m.item]
        const art = itemArt(m.item)
        const literal = (s) => esc(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
        const pattern = icon && new RegExp(literal(icon) + '(?=\\s*「?\\s*' + literal(name || m.item) + ')')
        text = pattern && pattern.test(text) ? text.replace(pattern, () => art) : art + ' ' + text
        if (ITEMS[m.item].quality) text = text.replace(esc(name), () => gearName(m.item))
      }
      return `<p class="xs" style="white-space:pre-wrap">${text}</p>`
    }).join('')
    el.style.display = 'flex'
    setTimeout(() => el.querySelector('#mailAccept').focus(), 0)
  }
  function applyMail(list) {   // 傳書已由伺服器入帳，這裡只顯示訊息並標記已讀
    const ids = []
    for (const m of list || []) {
      if (net.seenMail.has(m.id)) continue
      net.seenMail.add(m.id); ids.push(m.id)
      addLog(m.text || '收到一封傳書。', m.kind === 'stones' && m.amount < 0 ? 'danger' : 'gold')
    }
    if (ids.length) { mailPopup.ids.push(...ids); mailPopup.messages.push(...(list || []).filter((m) => ids.includes(m.id))); mailPaint() }
  }

  /* ---------- 修煉 ---------- */
  const cultivate = () => act('cultivate', {}, { info: false })
  const breakthrough = () => {
    // 【渡劫】第九層晉入下一境界不再擲骰子，改進入渡劫台（tribEnter 由操作部提供）
    if (R.tribNeeded && R.tribNeeded(state)) {
      if (typeof tribEnter === 'function') tribEnter()
      else addLog('渡劫功能載入中，請稍後再試。')
      return
    }
    act('breakthrough', {}, { info: false })
  }
  const toggleSeclusion = () => act('seclude', {}, { info: false })

  /* ---------- 功法 ---------- */
  function castSkill(skill, { bossSupport = false } = {}) {
    if (!skill || !usableSkills().includes(skill)) return
    if ((state.cooldowns[skill.id] || 0) > 0 || state.mp < uiSkillStats(skill).cost) return
    if ((skill.req || 0) > state.realm) { addLog(`「${skill.name}」需達到${REALMS[skill.req]}期方能施展。`, 'danger'); return }
    const isDmg = skill.effects.some((e) => e.t === 'dmg')
    const bossMode = infoView() === 'boss' && net.boss && net.boss.alive
    const fieldMode = state.nav === 'town' && (inFieldMap() || (town.curMap === 'cave' && !!town.map?.dummy))
    if (bossMode && (isDmg || (bossSupport && R.skillV2()))) return attackBoss(skill)
    if (isDmg && fieldMode) return roUseSkill(skill)   // 【RO 操作】選目標／選位置、詠唱
    if (isDmg) { addLog(`「${skill.name}」是攻伐功法，需在野外、洞府木樁，或在『魔蛟』分頁對世界王施展。`, 'danger'); return }
    const before = { hp: state.hp, mp: state.mp, v: state.v }
    return act('cast', skillPayload(skill)).then((r) => { if (r && r.ok !== false && !r.error) fxSkillCast(skill, r, before); return r })   // 【招式動畫】
  }

  /* ---------- 背包、交易所 ---------- */
  async function useItem(id) {
    if (id !== 'sectScroll') return act('use', { id })
    const sect = currentSect()
    if (!sect) return window.alert('請先加入宗門')
    const home = R.sectHomeOf?.(sect.id)
    if (!home || typeof enterSectHome !== 'function') return
    const ask = bagOpen() ? bagUI.ask : panelConfirm
    if (!await ask(`使用宗門回程符回到${home.name}？（離開時回到主城）`)) return
    if (currentSect()?.id !== sect.id || !(state.inventory[id] > 0)) return
    closeInventoryWindows()
    if (typeof closeTownPanel === 'function') closeTownPanel()
    if (state.nav !== 'town') { state.nav = 'town'; render(); renderInfo() }
    return enterSectHome('scroll')
  }
  const sellItem = (id) => act('sell', { id })
  const pendingBuys = new Set()
  async function buyItem(id) {
    if (pendingBuys.has(id)) return
    const qty = shopQuantities.get(id) || 1
    pendingBuys.add(id)
    refreshShop(id)
    try {
      const result = await act('buy', { id, qty })
      if (result && result.ok !== false && !result.error) shopQuantities.delete(id)
      return result
    } finally {
      pendingBuys.delete(id)
      refreshShop(id)
    }
  }
  const exchangeCurrency = (amount) => act('exchange', { amount })
  const equipItem = (id) => act('equip', { id })
  const removingSlots = new Set()
  async function unequipSlot(slot) {
    if (removingSlots.has(slot)) return
    removingSlots.add(slot)
    try { return await act('unequip', { slot }) }
    finally { removingSlots.delete(slot) }
  }
  const forgeItem = (id, aura) => act('forge', { id, aura })

  /* ---------- 靈寵 ---------- */
  const feedPet = (uid, item) => act('feed', { uid, item })
  const toggleActivePet = (uid) => act('petActive', { uid })
  async function releasePet(uid) {
    const p = state.pets.find((x) => x.uid === uid)
    if (!p || !await panelConfirm(`確定要放生「${petTpl(p).name}」（${realmText(p.realm, p.layer)}）嗎？放生後無法找回。`)) return
    return act('petRelease', { uid })
  }

  /* ---------- 宗門 ---------- */
  async function joinSect(id) {
    const s = SECTS.find((x) => x.id === id), old = currentSect()
    if (!s || state.sect === id) return
    if (old && !await panelConfirm(`改投「${s.name}」將離開「${old.name}」，目前 ${state.contribution} 點貢獻會歸零、進行中的任務作廢。確定嗎？`)) return
    const r = await act('sectJoin', { id })
    if (r && r.ok) { state.sectTab = 'mine'; renderInfo() }
  }
  async function leaveSect() {
    const s = currentSect()
    if (!s || !await panelConfirm(`確定要離開「${s.name}」嗎？目前 ${state.contribution} 點貢獻會歸零、進行中的任務作廢。`)) return
    return act('sectLeave')
  }
  const acceptQuest = (qid) => act('questAccept', { qid })
  const abandonQuest = (qid) => act('questAbandon', { qid })
  const completeQuest = (qid) => act('questComplete', { qid })
  const buySectItem = (item) => act('sectBuy', { item })
  const buySectSkill = (id) => act('sectSkill', { id })

  /* ---------- 秘境（回合制戰鬥已移除，只保留舊存檔的「離開」）---------- */
  const backToLocations = () => act('leaveLoc')


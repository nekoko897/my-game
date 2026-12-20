// 世界王、拍賣動作、每秒更新、面板事件
  /* ---------- 世界王 ---------- */
  async function attackBoss(skill = null) {
    const r = await api('boss/attack', skill ? { skill: skill.id } : {})
    for (const t of (r && r.bossLog) || []) bossLogPush(t)
    showResult(r, { info: infoView() === 'boss' })
    if (r && r.ok) fxBossHit(skill, r)   // 【招式動畫】
  }

  /* ---------- 拍賣 ---------- */
  async function netBidWithRate(id, rate) {
    const a = net.auctions.find((x) => x.id === id); if (!a) return
    const basePrice = a.bidder ? a.current : a.start
    const target = basePrice + Math.ceil(basePrice * Number(rate))
    if (state.stones < target) { addLog('靈石不足，無法出價。', 'danger'); render(); return }
    const r = await api('auction/bid', { id, amount: target })   // 伺服器檢查並扣款
    if (!r.ok) { addLog(r.error, 'danger'); return }
    applyServerState(r.state)
    addLog(`你出價 ${r.amount} 靈石（加價 ${Number(rate) * 100}%）。`, 'gold')
    render()
  }
  let listingPending = false
  async function netList() {
    if (listingPending) return
    const itemId = $('listItemSelect') && $('listItemSelect').value
    const price = Math.max(0, Math.floor(Number($('listPrice') && $('listPrice').value) || 0))
    if (!itemId || (state.inventory[itemId] || 0) <= 0) { addLog('沒有可上架的物品。', 'danger'); return }
    if (SHOP_ITEMS.includes(itemId)) { addLog('交易所販售的道具無法上架拍賣場。', 'danger'); return }
    const qty = Math.max(1, Math.floor(Number($('listQty') && $('listQty').value) || 1))
    if (price <= 0) { addLog('請輸入有效的每件起標價格。', 'danger'); return }
    if (qty > (state.inventory[itemId] || 0)) { addLog('物品數量不足，無法上架這麼多。', 'danger'); return }
    const total = price * qty // 伺服器的起標價為整組總價
    listingPending = true
    try {
      const r = await api('auction/list', { item: itemId, price: total, qty })   // 伺服器驗證並扣除背包
      if (!r.ok) addLog(r.error, 'danger')
      else { applyServerState(r.state); addLog(`將「${ITEMS[itemId].name}」× ${qty} 送上全服拍賣，每件 ${price} 靈石，起標總價 ${total} 靈石。`, 'gold') }
      render(); renderInfo()
    } finally {
      listingPending = false
    }
  }

  /* ---------- 每秒：畫面預測＋定期同步 ---------- */
  function tick() {
    if ($('game-screen').classList.contains('hidden')) return
    if (isOnline()) {
      R.tickSecond(state, null)   // 與伺服器同一套每息規則，只是先在畫面上預演（不寫日誌）
      if (++net.tickN % 3 === 0) act('sync', {}, { info: false })   // 每 3 秒以伺服器數值為準
    }
    tickTimers()
    render()
  }

  $('btnCultivate').addEventListener('click', cultivate)
  $('btnBreak').addEventListener('click', breakthrough)
  $('btnSeclude').addEventListener('click', toggleSeclusion)

  /* ---------- 遊戲說明 ----------
   * 右上角「？」按鈕開啟。內容用到的數字（運功耗靈力、閉關耗靈石、兌換匯率、境界名稱）都直接讀程式裡的常數，
   * 之後調整數值不用回來改說明。要改文字就改 helpHTML()。 */
  function helpHTML() {
    const h3 = (t) => `<h3 class="xs" style="color:var(--accent);letter-spacing:.2em;margin:14px 0 6px">${t}</h3>`
    const p = (t) => `<p class="xs" style="line-height:1.8;margin:0 0 4px">${t}</p>`
    const li = (t) => `<li class="xs" style="line-height:1.8;margin-bottom:3px">${t}</li>`
    const navList = NAV.filter((n) => !n.gm || state.isGM).map((n) => li(`<span class="bold">${n.label}</span>　<span class="muted">${NAV_HELP[n.id] || ''}</span>`)).join('')
    return `
      ${h3('遊戲簡介')}
      ${p('這是一款修仙 ORPG：在主城與其他修士同圖，進入秘境野外擊殺妖獸、挑戰試煉塔與魔蛟累積修為，突破境界變得更強；也可以拜入宗門、與其他修士交易。')}
      ${h3('境界與修為')}
      ${p(`境界依序為：${REALMS.join(' → ')}，每個境界分 ${MAX_LAYER} 層。越高的境界與層數，需要的修為越多，氣血與靈力上限也越高。`)}
      ${p('中央圓環顯示目前修為進度；修為圓滿後，才能按「突破」晉升到下一層（第九層圓滿則晉入下一個境界）。')}
      ${h3('修為從哪裡來')}
      ${p('擊殺秘境妖獸、服用增加修為的丹藥、擊敗試煉塔 BOSS 與魔蛟都能獲得修為。悟性、悟道茶與部分佩飾會提高打怪獲得的修為。')}
      ${h3('個人洞府')}
      ${p(`在主城西南涼亭找「洞府管事」，花 ${CAVE_BUY.toLocaleString()} 靈石購置洞府，之後按 F 打開「洞府」即可隨時傳送回去（只有你自己看得到自己）。洞府裡可以：`)}
      <ul style="margin:0 0 4px 18px">${[
        `閉關：消耗靈石換修為，下線也會繼續（一次最長 ${CAVE_SEC_MAX_H} 小時）；本層修為滿了會先蘊藏起來，突破後自動灌注。走出洞府就會出關。`,
        '靈田：向洞府管事買種子，播種後照真實時間生長，熟了就能收成。',
        '獸欄：買靈獸幼崽放進獸欄，餵食後定時產出材料；收取後要再餵食。',
        '丹房、煉器台、符案：煉丹、煉器、制符，開爐後離開也會照常煉成，時間到回來出爐。',
        '擴建：花靈石（後期還要材料與境界）擴建，開放更多靈田、獸欄，提升閉關與煉製效率。',
      ].map(li).join('')}</ul>
      ${h3('野外')}
      ${p('主城東、南、西、北四個傳點通往第一圈野外（煉氣期）。野外是以主城為中心的棋盤，共七圈，依序對應煉氣到大乘，第 N 圈有 8×N 張地圖；每張地圖上下左右都有傳點，走進去就到相鄰地圖，同圈可以繞一圈，往外圈更強、往內圈較弱。進出不需門票，境界不足也能闖，但妖獸很強。按 B 或右側「回城」可隨時回主城。')}
      ${h3('操作')}
      ${p('手機橫向時，拖左下搖桿移動。短按普攻會自動追擊，長按連打、放開停止。點技能施放，點 1–6 切換至 7–9。雙指縮放地圖，點底部聊天框展開對話。')}
      ${p('滾動滑鼠滾輪可拉近、拉遠視角，按滑鼠中鍵恢復預設。手機可用兩指張開拉近、捏合拉遠。手機橫向時可用左下搖桿移動。滑鼠點地面移動、點妖獸自動連續攻擊、點 NPC 交談；1–9（或 F1–F9）施展快捷列功法，單體功法沒有目標時，會自動鎖定附近最近的妖獸。範圍功法再點地面施放；右鍵或 Esc 取消選取。詠唱中會站定，不會被方向鍵打斷，按 Esc 可取消。Enter 聊天。')}
      ${p('右側選單：突破 V、角色 C、背包 I、功法 K、靈寵 P、宗門 G、試煉塔 T、洞府 F、生活 L、地圖 M、世界 O、說明 H。交易所、拍賣場、秘境、魔蛟請找主城 NPC。')}
      ${p('地圖（M，或點右上角小地圖）：「世界」看整個野外棋盤，拖曳移動、滾輪縮放，點地圖看妖獸與相連地圖，可「導航」或「自動前往」；導航時下一個要走的傳點會亮金光。「區域」是目前所在地圖的全圖，點哪裡角色就自動走過去。')}
      ${h3('突破')}
      ${p('按鈕上的百分比是目前的突破成功率。層數越高越難，第九層晉入下一境界最難。宗門加成、幸運屬性與突破類丹藥可以提高成功率。')}
      ${p('突破失敗會損失部分修為並受傷，但不會掉境界。')}
      ${h3('靈石與仙玉')}
      ${p(`靈石是主要貨幣：用於購買秘境門票、買賣與煉器。仙玉較稀有，用於購買部分高級道具，可在交易所用 ${JADE_RATE} 靈石兌換 1 仙玉。`)}
      ${h3('氣血與靈力')}
      ${p('氣血與靈力會自然回復，但速度很慢，需要時請善用丹藥。')}
      ${h3('左側選單')}
      <ul style="margin:0;padding:0;list-style:none">${navList}</ul>
      ${h3('聊天')}
      ${p('世界頻道與私訊的內容都會被記錄，管理員可能檢視。請文明發言；不當言論或騷擾可能被禁言，部分字詞會被自動以 *** 取代。')}
      ${h3('存檔')}
      ${p('所有進度都由伺服器即時計算並保存，不需要手動儲存；換裝置登入也會接續同一份進度。')}`
  }
  const helpModal = $('help-modal')
  const openHelp = () => { $('helpBody').innerHTML = helpHTML(); helpModal.hidden = false; $('helpBody').scrollTop = 0 }
  const closeHelp = () => { helpModal.hidden = true }
  $('btnHelp').addEventListener('click', () => { resetTownTouches(); openHelp() })
  $('closeHelpBtn').addEventListener('click', closeHelp)
  helpModal.addEventListener('click', (e) => { if (e.target === helpModal) closeHelp() })
  window.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !helpModal.hidden) closeHelp() })
  $('nav').addEventListener('click', (e) => {
  const btn = e.target.closest('[data-nav]')
  if (!btn) return

  // 如果點到的是「背包」，就開啟彈跳視窗並結束，不切換右側面板
  if (btn.dataset.nav === 'bag') {
    toggleBagPanel()
    return
  }

  if (btn.dataset.nav !== 'report') state.lastNav = state.nav
  state.townPanel = null; town.panelNpc = null
  resetTownTouches()
  state.nav = btn.dataset.nav
  renderNav()
  renderInfo()
})

// 綁定彈窗右上角的「關閉」按鈕
$('closeBagBtn').addEventListener('click', closeBagPanel)
window.addEventListener('resize', () => { if (bagOpen()) placeBagPanel() })
window.addEventListener('keydown', (e) => { if (e.key === 'Escape' && bagOpen()) closeBagPanel() })

  // 換選物品 → 自動帶入建議價；改價格／數量 → 即時更新判斷與總價
  $('infoBody').addEventListener('change', (e) => { if (e.target.id === 'listItemSelect') updateListSuggest(true) })
  // 編輯時保留原本的輸入節點，只更新同類配方的用量、選項與按鈕。
  $('infoBody').addEventListener('input', e => {
    const field = e.target, batch = field.dataset.batch
    if (!batch) return
    craftUI.batch[batch] = Math.max(1, Math.min(+field.max, Math.floor(+field.value || 1)))
    const fresh = document.createElement('template')
    fresh.innerHTML = caveFac(state.caveTab)
    for (const next of fresh.content.querySelectorAll('[data-batch="' + batch + '"]')) {
      const card = next.closest('li'), old = $(card.id)
      if (!old) continue
      if (!old.contains(field)) old.replaceWith(card)
      else {
        const col = old.querySelector('.col'), actions = field.closest('.actions')
        const paragraphs = card.querySelectorAll('.col > p')
        col.querySelectorAll(':scope > p').forEach((p,i) => p.replaceWith(paragraphs[i]))
        const controls = field.parentElement
        while (controls.nextElementSibling) controls.nextElementSibling.remove()
        actions.append(...Array.from(next.closest('.actions').children).slice(1))
      }
    }
  })
  $('infoBody').addEventListener('click', e => {
    const btn = e.target.closest('button')
    if (!btn) return
    const d = btn.dataset
    if (d.refineLink) {
      craftUI.groups[state.caveTab] = '精煉'
      renderInfo()
      return $('recipe-' + d.refineLink)?.scrollIntoView({ block: 'center' })
    }
    if (d.craftGroup) craftUI.groups[state.caveTab] = d.craftGroup
    else if (d.realmKey) craftUI.realms[d.realmKey] = +d.craftRealm
    else if (d.maxBatch) craftUI.batch[d.maxBatch] = +d.count
    else return
    renderInfo()
  })
  $('infoBody').addEventListener('toggle', e => {
    const key = e.target.dataset.recipeGroup
    if (key) craftUI.expanded[e.target.open ? 'add' : 'delete'](key)
  }, true)
  $('infoBody').addEventListener('change', (e) => {   // 【洞府】記住選擇的種子、幼崽、開爐份數
    if (e.target.id === 'caveSeed') state.caveSeed = e.target.value
    if (e.target.id === 'caveCub') state.caveCub = e.target.value
    const { batch, craftAura } = e.target.dataset
    if (batch) e.target.value = craftUI.batch[batch]
    if (craftAura) {
      craftUI.aura[craftAura] = e.target.value
      renderInfo()
    }
  })
  $('infoBody').addEventListener('input', (e) => { if (e.target.id === 'listPrice' || e.target.id === 'listQty') updateListSuggest(false) })
  for (const body of [$('infoBody'), $('bagModalBody')]) {
    body.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-tool-action]')
      if (btn) act(btn.dataset.toolAction, { id: btn.dataset.tool })
    })
  }

  $('infoBody').addEventListener('click', async (e) => {
    if (e.target.id !== 'changeLook' || switchingLook) return
    if (!state.look) return lookOpen(false)
    switchingLook = e.target.disabled = true
    try {
      await act('setHeroLook', { on: !Looks.parse(state.look).n })
    } finally {
      switchingLook = false
      if ($('changeLook')) $('changeLook').disabled = false
    }
  })
  $('infoBody').addEventListener('click', (e) => {
    const lifeButton = e.target.closest('[data-life]')
    if (lifeButton) {
      state.lifeOpen = state.lifeOpen === lifeButton.dataset.life ? null : lifeButton.dataset.life
      return renderInfo()
    }
    const cvTab = e.target.closest('[data-cave-tab]'); if (cvTab) { state.caveTab = cvTab.dataset.caveTab; return renderInfo() }   // 【洞府】
    const cvGo = e.target.closest('[data-cave-go]'); if (cvGo) return cvGo.dataset.caveGo === '1' ? caveGo() : fieldLeave()
    const cvAct = e.target.closest('[data-cave-act]')
    if (cvAct) {
      const p = JSON.parse(cvAct.dataset.caveP || '{}')
      if (p.seed === '@') p.seed = ($('caveSeed') || {}).value || ''
      if (p.cub === '@') p.cub = ($('caveCub') || {}).value || ''
      cvAct.disabled = true
      return act(cvAct.dataset.caveAct, p).then((r) => {   // 開始閉關：走到石室的蒲團上坐下
        const q = town.map && town.map.deco && town.map.deco.cave && town.map.deco.cave.fac.sec
        if (r && r.ok && p.on === true && inCave() && q) roGo(q.x, q.y + 0.3)
      })
    }
    const twBtn = e.target.closest('[data-tower-enter]'); if (twBtn) return fieldEnter(twBtn.dataset.towerEnter)   // 【試煉塔】
    if (e.target.closest('[data-suggest-apply]')) return updateListSuggest(true)
    if (e.target.closest('[data-gm-send]')) return sendGM()
    if (e.target.closest('[data-gm-broadcast]')) return sendGMBroadcast()
    if (e.target.closest('[data-chatlog-load]')) return loadChatLog()
    if (e.target.closest('[data-pw-change]')) return changePw()
    if (e.target.closest('[data-rn-bad]')) return gmNames('')   // 【GM 改名】
    if (e.target.closest('[data-rn-find]')) { const q = ($('gmRnQ') || {}).value || ''; if (!q.trim()) return addLog('請輸入要搜尋的道號關鍵字。', 'danger'); return gmNames(q) }
    const rn = e.target.closest('[data-rn-go]'); if (rn) return gmRename(Number(rn.dataset.rnGo))
    if (e.target.closest('[data-pw-gen]')) return genPw()
    if (e.target.closest('[data-pw-reset]')) return resetPw()
    const muteDo = e.target.closest('[data-mute-do]')
    if (muteDo) return doMute($('gmMuteTarget') && $('gmMuteTarget').value, Number($('gmMuteMin') && $('gmMuteMin').value) || 0)
    const muteLift = e.target.closest('[data-mute-lift]')
    if (muteLift) return doMute(muteLift.dataset.muteLift, 0)
    const muteFill = e.target.closest('[data-mute-fill]')
    if (muteFill) { const i = $('gmMuteTarget'); if (i) { i.value = muteFill.dataset.muteFill; i.focus() } return }
    if (e.target.closest('[data-report-send]')) return sendReport()
    if (e.target.closest('[data-report-reload]')) return loadReports()
    const rAct = e.target.closest('[data-report-act]')
    if (rAct) return actReport(rAct.dataset.reportAct, rAct.dataset.act)
    const nbRate =e.target.closest('[data-net-bid-rate]')
    if (nbRate) return netBidWithRate(nbRate.dataset.netBidRate, nbRate.dataset.rate)
    const useBtn = e.target.closest('[data-use-item]')
    if (useBtn) return useItem(useBtn.dataset.useItem)
    const equipBtn = e.target.closest('[data-equip-item]')
    if (equipBtn) return equipItem(equipBtn.dataset.equipItem)
    const unequipBtn = e.target.closest('[data-unequip]')
    if (unequipBtn) return unequipSlot(unequipBtn.dataset.unequip)
    const forgeBtn = e.target.closest('[data-forge]')
    if (forgeBtn) return forgeItem(forgeBtn.dataset.forge, forgeBtn.dataset.aura)
    const sellBtn = e.target.closest('[data-sell-item]')
    if (sellBtn) return sellItem(sellBtn.dataset.sellItem)
    const buyBtn = e.target.closest('[data-buy-item]')
    if (buyBtn) return buyItem(buyBtn.dataset.buyItem)
    const exchangeBtn = e.target.closest('[data-exchange]')
    if (exchangeBtn) {
      const input = $('exchangeAmount')
      const amt = Math.max(0, Math.floor(Number(input && input.value) || 0))
      return exchangeCurrency(amt)
    }
    const feBtn = e.target.closest('[data-field-enter]')
    if (feBtn) return fieldEnter(feBtn.dataset.fieldEnter)
    const locBtn = e.target.closest('[data-location]')
    if (locBtn) return enterLocation(locBtn.dataset.location)
    const backBtn = e.target.closest('[data-back-location]')
    if (backBtn) return backToLocations()
    const challengeBtn = e.target.closest('[data-monster]')
    if (challengeBtn) {
      const loc = LOCATIONS.find((l) => l.id === state.selectedLocation)
      const mon = loc && loc.monsters.find((m) => m.id === challengeBtn.dataset.monster)
      if (mon) startBattle(mon)
      return
    }
    const atkBtn = e.target.closest('[data-attack]')
    if (atkBtn) return attackMonster()
    const fleeBtn = e.target.closest('[data-flee]')
    if (fleeBtn) return fleeBattle()
    const sectEl = e.target.closest('[data-sect]')
    if (sectEl) return joinSect(sectEl.dataset.sect)
    const bagSlot = e.target.closest('[data-bag-slot]')
    if (bagSlot) { state.bagSlot = bagSlot.dataset.bagSlot; renderInfo(); if (bagOpen()) renderBagPanel(true); return }
    const bagTab = e.target.closest('[data-bag-tab]')
    if (bagTab) { state.bagTab = bagTab.dataset.bagTab; renderInfo(); if (bagOpen()) renderBagPanel(true); return }
    const sectTab = e.target.closest('[data-sect-tab]')
    if (sectTab) { state.sectTab = sectTab.dataset.sectTab; return renderInfo() }
    if (e.target.closest('[data-sect-leave]')) return leaveSect()
    const qAccept = e.target.closest('[data-quest-accept]')
    if (qAccept) return acceptQuest(qAccept.dataset.questAccept)
    const qDone = e.target.closest('[data-quest-done]')
    if (qDone) return completeQuest(qDone.dataset.questDone)
    const qAbandon = e.target.closest('[data-quest-abandon]')
    if (qAbandon) return abandonQuest(qAbandon.dataset.questAbandon)
    const sectBuy = e.target.closest('[data-sect-buy]')
    if (sectBuy) return buySectItem(sectBuy.dataset.sectBuy)
    const sectSkill = e.target.closest('[data-sect-skill]')
    if (sectSkill) return buySectSkill(sectSkill.dataset.sectSkill)
    const hatchBtn = e.target.closest('[data-hatch]')
    if (hatchBtn) return useItem(hatchBtn.dataset.hatch)
    const feedBtn = e.target.closest('[data-pet-feed]')
    if (feedBtn) return feedPet(feedBtn.dataset.petFeed, feedBtn.dataset.feed)
    const petActBtn = e.target.closest('[data-pet-active]')
    if (petActBtn) return toggleActivePet(petActBtn.dataset.petActive)
    const petRelBtn = e.target.closest('[data-pet-release]')
    if (petRelBtn) return releasePet(petRelBtn.dataset.petRelease)
    if (e.target.closest('[data-net-list]')) return netList()
    const pv = e.target.closest('[data-pvp]')
    if (pv) return challengePlayer(pv.dataset.pvp)
    const wh = e.target.closest('[data-whisper]')
    if (wh) { const i = $('chatInput'); if (i) { i.value = `/w ${wh.dataset.whisper} `; i.focus() } return }
    if (e.target.closest('[data-boss-attack]')) return attackBoss()
  })
  $('infoBody').addEventListener('submit', (e) => {
    if (e.target.id !== 'chatForm') return
    e.preventDefault()
    const i = $('chatInput'); const v = i.value; i.value = ''
    sendChat(v)
  })
  $('skills').addEventListener('click', (e) => {
    const btn = e.target.closest('[data-skill]')
    if (btn) castSkill(usableSkills()[Number(btn.dataset.skill)])
  })
  window.addEventListener('keydown', (e) => {
    if (e.ctrlKey || e.altKey || e.metaKey || $('lookWin')) return
    if (e.target.closest('input, textarea, select, [contenteditable="true"]')) return
    if (state.nav === 'town' && !useBattleHotkeys()) return
    const i = Number(e.key) - 1
    const list = usableSkills()
    if (i >= 0 && i < list.length) castSkill(list[i])
  })

  setInterval(tick, 1000)
  // 宗門任務冷卻倒數：每秒更新畫面上的剩餘時間，歸零時重繪讓按鈕恢復
  setInterval(() => {
    const els = document.querySelectorAll('[data-cd-until]')
    if (!els.length) return
    let done = false
    els.forEach((el) => { const left = Number(el.dataset.cdUntil) - srvNow(); if (left <= 0) done = true; else el.textContent = fmtCd(left) })
    if (done) refreshSect()
  }, 1000)

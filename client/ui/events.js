// control.js 對選單按鍵會連續觸發，攔截角色視窗（C、U）的重複事件，長按只切換一次。
window.addEventListener('keydown', e => {
  if (e.repeat && !e.isComposing && !e.target.closest?.('input,textarea,[contenteditable]') &&
      !e.ctrlKey && !e.metaKey && !e.altKey && ['character','equip'].includes(ORPG_KEYS[keyCommand(e.key)])) {
    e.preventDefault()
    e.stopImmediatePropagation()
  }
}, true)
// 世界王、每秒更新、面板事件
  /* ---------- 世界王 ---------- */
  async function attackBoss(skill = null) {
    const r = await api('boss/attack', skill ? skillPayload(skill, { boss: true }) : {})
    const lines = r?.bossLog || []
    if (R.skillV2()) net.bossLog = [...lines, ...net.bossLog].slice(0, Math.max(6, lines.length))
    else for (const t of lines) bossLogPush(t)
    showResult(r, { info: infoView() === 'boss' })
    if (r && r.ok) fxBossHit(skill, r)   // 【招式動畫】
  }

  /* ---------- 拍賣 ---------- */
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
      ${h3('裝備與背包')}
      ${p(gearHelp)}
      ${outfitHelp() ? p(outfitHelp()) : ''}
      ${p(bagHelp)}
      ${p(`${ITEMS.thunderSpear.name}、${ITEMS.cloudFan.name}由煉器取得，可在宗門工坊或洞府煉器台製作，穿戴需達${REALMS[ITEMS.thunderSpear.equip.req]}境界。`)}
      ${h3('宗門駐地')}
      ${p('駐地是僅限本宗弟子進入的安全區。查看「宗門」的「本宗」分頁，步行至野外入口，或在寶庫花 20 貢獻兌換宗門回程符直達。步行進入可原路返回，用符進入則回到主城。點選駐地建築可查看等級並捐獻靈石或材料。')}
      ${h3('境界與修為')}
      ${p(`境界依序為：${REALMS.join(' → ')}，每個境界分 ${MAX_LAYER} 層。越高的境界與層數，需要的修為越多，氣血與靈力上限也越高。`)}
      ${p('中央圓環顯示目前修為進度；修為圓滿後，才能按「突破」晉升到下一層（第九層圓滿則要渡劫，才能晉入下一個境界）。')}
      ${h3('修為從哪裡來')}
      ${p('擊殺秘境妖獸、服用增加修為的丹藥、擊敗試煉塔 BOSS 與魔蛟都能獲得修為。悟性、悟道茶與部分佩飾會提高打怪獲得的修為。')}
      ${(R.XP_PILLS || []).length ? p(`${(R.XP_PILLS || []).map(id => ITEMS[id].name).join('、')}可由野外妖獸掉落，物品詳情會列出掉落圈數。丹房無法煉製這三種丹藥，商店也沒有販售。`) : ''}
      ${h3('個人洞府')}
      ${p(`${caveHelp}${dummyHelp}按 ${keyText('f')} 打開「洞府」即可隨時傳送回去（只有你自己看得到自己）。洞府裡可以：`)}
      <ul style="margin:0 0 4px 18px">${[
        `閉關：消耗靈石換修為，下線也會繼續（一次最長 ${CAVE_SEC_MAX_H} 小時）；本層修為滿了會先蘊藏起來，突破後自動灌注。走出洞府就會出關。`,
        '靈田：向洞府管事買種子，播種後照真實時間生長，熟了就能收成。',
        '獸欄：買靈獸幼崽放進獸欄，餵食後定時產出材料；收取後要再餵食。',
        '丹房、煉器台、符案：煉丹、煉器、制符，開爐後離開也會照常煉成並自動收進背包；爐位滿了會排入排程，依序接著煉。',
        '擴建：花靈石（後期還要材料與境界）擴建，開放更多靈田、獸欄，提升閉關與煉製效率。',
      ].map(li).join('')}</ul>
      ${h3('野外')}
      ${p(`主城東、南、西、北四個傳點通往第一圈野外（煉氣期）。野外是以主城為中心的棋盤，共七圈，依序對應煉氣到大乘，第 N 圈有 8×N 張地圖；每張地圖上下左右都有傳點，走進去就到相鄰地圖，同圈可以繞一圈，往外圈更強、往內圈較弱。進出不需門票，境界不足也能闖，但妖獸很強。按 ${keyText('b')} 或右側「回城」可隨時回主城。`)}
      ${h3('小秘境')}
      ${p(`野外每一圈各有一座小秘境（${R.MIJING.names.join('、')}），入口是該圈某張野外地圖上的紫色光門，走到旁邊按 ${keyText('e')} 或點提示按鈕即可進入。`)}
      ${p(`秘境裡有 ${R.MIJING.waves.length} 波妖獸與一隻守關 BOSS，限時 ${Math.round(R.MIJING.timeLimit / 60)} 分鐘，通關後每人可開一次寶箱，獲得靈石與材料，偶爾有仙玉。每人每天可進入 ${R.MIJING.daily} 次，進入就會扣次數。`)}
      ${p(`組隊時由隊長開啟，入口附近 ${R.PARTY.range} 格內的隊友會一起進入，每人都會扣次數。`)}
      ${h3('操作')}
      ${p('手機橫向時，拖左下搖桿移動。短按普攻會自動追擊，長按連打、放開停止。點技能施放，點 1–6 切換至 7–9。雙指縮放地圖，點底部聊天框展開對話。')}
      ${p(`滾動滑鼠滾輪可拉近、拉遠視角，按滑鼠中鍵恢復預設。手機可用兩指張開拉近、捏合拉遠。手機橫向時可用左下搖桿移動。滑鼠點地面移動、點妖獸自動連續攻擊、點 NPC 交談；${slotKeysLabel()}（或 F1–F9）施展快捷列功法，單體功法沒有目標時，會自動鎖定附近最近的妖獸。範圍功法再點地面施放；右鍵或 Esc 取消選取。詠唱中會站定，不會被方向鍵打斷，按 Esc 可取消。${keyText('enter')} 聊天。`)}
      ${p(`右側選單：${[...'vciukpgtflnmoh'].map((k) => `${ORPG_MENU.find((m) => m.key === k).label} ${keyText(k)}`).join('、')}，以及隊伍、拍賣場、設定（語言、畫面、操作、聲音）。在設定的「聲音」分頁可分別調整音樂和音效的音量與靜音。右側選單和主城拍賣官都能開啟拍賣場，查看最近 100 筆成交紀錄。交易所、秘境、魔蛟請找主城 NPC。`)}
      ${p(`地圖（${keyText('m')}，或點右上角小地圖）：「世界」看整個野外棋盤，拖曳移動、滾輪縮放，點地圖看妖獸與相連地圖，可「導航」或「自動前往」；導航時下一個要走的傳點會亮金光。「區域」是目前所在地圖的全圖，點哪裡角色就自動走過去。`)}
      ${h3('突破')}
      ${p('第一～八層：按鈕上的百分比是目前的突破成功率，層數越高越難。宗門加成、幸運屬性與突破類丹藥可以提高成功率。突破失敗會損失部分修為並受傷，但不會掉境界。')}
      ${p('大境界突破需要渡劫：在渡劫台撐過天雷即可晉升。第九層修為圓滿後按鈕會變成「⚡ 渡劫」，破境丹、渡劫靈符與裝備的突破加成會轉為雷劫減傷（最高 60%）；渡劫失敗會損失一半修為並受傷，但不會掉境界。')}
      ${h3('靈石與仙玉')}
      ${p(`靈石是主要貨幣：用於購買秘境門票、買賣與煉器。仙玉較稀有，用於購買部分高級道具，可在交易所用 ${JADE_RATE} 靈石兌換 1 仙玉。`)}
      ${h3('氣血與靈力')}
      ${p('氣血與靈力會自然回復，但速度很慢，需要時請善用丹藥。')}
      ${h3('左側選單')}
      <ul style="margin:0;padding:0;list-style:none">${navList}</ul>
      ${h3('組隊')}
      ${p('從「隊伍」面板或「世界」的線上名單邀請其他修士，也可以在世界頻道發布招募。輸入「/p 內容」只有隊友看得到。')}
      ${p(partyRules())}
      ${h3('聊天')}
      ${p('綜合顯示聊天與天道公告，進出與個人日誌請看系統。世界可篩選閒聊、交易與招募，招募由隊伍面板發布。點名字可密語。聊天窗可用 /p 隊伍、/s 宗門、/t 交易（指令後加空格與內容），或 /w 道號 內容。世界面板只發閒聊，不支援指令。')}
      ${p('各頻道與私訊的內容都會被記錄，管理員可能檢視。請文明發言；不當言論或騷擾可能被禁言，部分字詞會被自動以 *** 取代。')}
      ${h3('存檔')}
      ${p('所有進度都由伺服器即時計算並保存，不需要手動儲存；換裝置登入也會接續同一份進度。')}`
  }
  const helpModal = $('help-modal')
  const openHelp = () => { $('helpBody').innerHTML = helpHTML(); helpModal.hidden = false; $('helpBody').scrollTop = 0 }
  const closeHelp = () => { helpModal.hidden = true }
  // 改按鍵後，立即更新開著的說明、功法列與面板上的按鍵名稱
  window.addEventListener('settingschange', ({ detail }) => {
    if (detail.key !== 'ctl.keys' || $('game-screen').classList.contains('hidden')) return
    if (!helpModal.hidden) $('helpBody').innerHTML = helpHTML()
    renderNav()
    renderSkills()
    if (infoView() === 'realm') renderInfo()
  })
  $('btnHelp').addEventListener('click', () => { resetTownTouches(); gameWindows.closeAll(); openHelp() })
  $('closeHelpBtn').addEventListener('click', closeHelp)
  helpModal.addEventListener('click', (e) => { if (e.target === helpModal) closeHelp() })
  window.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !helpModal.hidden) closeHelp() })
  $('nav').addEventListener('click', (e) => {
  const btn = e.target.closest('[data-nav]')
  if (!btn) return

  // 如果點到的是「背包」，就開啟彈跳視窗並結束，不切換右側面板
  if (btn.dataset.nav === 'character') return toggleEquipPanel()
  if (btn.dataset.nav === 'bag') {
    toggleBagPanel()
    return
  }

  closeInventoryWindows()
  if (btn.dataset.nav !== 'report') state.lastNav = state.nav
  state.townPanel = null; town.panelNpc = null
  resetTownTouches()
  state.nav = btn.dataset.nav
  renderNav()
  renderInfo()
})

// 綁定彈窗右上角的「關閉」按鈕

  // 換選物品 → 自動帶入建議價；改價格／數量 → 即時更新判斷與總價
  // 編輯時保留原本的輸入節點，只更新同類配方的用量、選項與按鈕。
  function setShopQuantity(input, value, editing = false) {
    const id = input.dataset.shopQty
    shopQuantities.set(id, Math.max(1, Math.min(99, Math.trunc(value) || 1)))
    refreshShop(id, editing)
  }
  for (const type of ['input', 'change', 'focusout']) {
    $('infoBody').addEventListener(type, e => {
      if (e.target.matches('[data-shop-qty]')) setShopQuantity(e.target, e.target.value, type === 'input')
    })
  }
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
      if (state.caveTab === 'qi') craftUI.sub['精煉'] = R.REFINE[d.refineLink].kind
      craftUI.groups[state.caveTab] = '精煉'
      renderInfo()
      return $('recipe-' + d.refineLink)?.scrollIntoView({ block: 'center' })
    }
    if (d.sub) craftUI.sub[d.subGroup] = d.sub
    else if (d.craftGroup) craftUI.groups[state.caveTab] = d.craftGroup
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
  $('infoBody').addEventListener('click', (e) => {
    const btn = e.target.closest('[data-tool-action]')
    if (btn) act(btn.dataset.toolAction, { id: btn.dataset.tool })
  })

  // 回傳是否換裝成功，由角色視窗決定要不要切回裝備頁。
  async function chooseCharacterLook(btn) {
    const id = btn.dataset.outfit
    if (switchingLook || btn.disabled || (net.hero25Only && (!id || !R.OUTFITS))) return
    const menu = $('lookChoices')
    function setBusy(busy) {
      switchingLook = busy
      if ($('changeLook')) $('changeLook').disabled = busy
      for (const card of document.querySelectorAll('#lookChoices button:not([aria-current])')) card.disabled = busy
    }
    setBusy(true)
    try {
      if (id) {
        const error = $('outfitError')
        error.textContent = ''
        try {
          const r = await act('setOutfit', {id})
          if (!r?.ok) {
            error.textContent = r?.error || '連線失敗，請重試。'
            return false
          }
        } catch (e) {
          error.textContent = e.message || '連線失敗，請重試。'
          return false
        }
        document.dispatchEvent(new Event('lookLoaded'))
        return true
      }
      const payload = btn.hasAttribute('data-look25') ? { skin: 1, v25: true }
        : menu ? { skin: Number(btn.dataset.lookSkin) } : { on: !Looks.parse(state.look).n }
      const r = await act('setHeroLook', payload)
      drawHudPortrait()
      return !!r?.ok
    } finally {
      setBusy(false)
    }
  }
  $('infoBody').addEventListener('click', (e) => {
    const fate = e.target.closest('[data-life-tab],[data-node-fate],[data-up-fate],[data-reset-fate]')
    if (fate) {
      const d = fate.dataset
      const confirmed = lifeUI.confirm
      lifeUI.confirm = null
      if (d.lifeTab) lifeUI.tab = d.lifeTab
      else if (d.nodeFate) lifeUI.node = lifeUI.node === d.nodeFate ? null : d.nodeFate
      else if (d.upFate) return act('fateUp', { id: d.upFate })
      else {
        const cost = R.fatePoints(state).used * 200
        if (confirmed === cost) return act('fateReset')
        lifeUI.confirm = cost
      }
      return renderInfo()
    }
    const lifeButton = e.target.closest('[data-life]')
    if (lifeButton) {
      state.lifeOpen = state.lifeOpen === lifeButton.dataset.life ? null : lifeButton.dataset.life
      return renderInfo()
    }
    const cvTab = e.target.closest('[data-cave-tab]'); if (cvTab) { state.caveTab = cvTab.dataset.caveTab; return renderInfo() }   // 【洞府】
    if (e.target.closest('[data-cave-edit]')) return caveEditOpen()   // 【洞府佈置】
    const cvGo = e.target.closest('[data-cave-go]'); if (cvGo) return cvGo.dataset.caveGo === '1' ? caveGo() : fieldLeave()
    const cvAct = e.target.closest('[data-cave-act]')
    if (cvAct) {
      const p = JSON.parse(cvAct.dataset.caveP || '{}')
      if (p.seed === '@') p.seed = ($('caveSeed') || {}).value || ''
      if (p.cub === '@') p.cub = ($('caveCub') || {}).value || ''
      cvAct.disabled = true
      return act(cvAct.dataset.caveAct, p).then((r) => {
        if (!r || !r.ok || p.on !== true || !inCave() || !town.map) return
        const q = cavePositions(town.map)?.fac.sec
        if (!q) return
        if (!Array.isArray(town.map.caveLayout)) { roGo(q.x, q.y + 0.3); return }
        // 蒲團不可踩，優先走到下方，受阻時再試其他相鄰格。
        const { w, h } = R.CAVE_OBJ.sec
        const x = q.x - w / 2, y = q.y - h / 2
        const walk = (a, b) => !townCollide(a, b) && roGo(a, b)
        for (let i = 0.5; i < w; i++) {
          if (walk(x + i, y + h + 0.5) || walk(x + i, y - 0.5)) return
        }
        for (let i = 0.5; i < h; i++) {
          if (walk(x - 0.5, y + i) || walk(x + w + 0.5, y + i)) return
        }
      })
    }
    const twBtn = e.target.closest('[data-tower-enter]'); if (twBtn) return fieldEnter(twBtn.dataset.towerEnter)   // 【試煉塔】
    const gmPreset = e.target.closest('[data-gm-msg-preset]')
    if (gmPreset) {
      const input = $(gmPreset.dataset.gmMsgPreset)
      const text = gmPreset.dataset.gmText
      input.value = input.value === text ? '' : text
      return
    }
    if (e.target.closest('[data-gm-send]')) return sendGM()
    if (e.target.closest('[data-gm-broadcast]')) return sendGMBroadcast()
    if (e.target.closest('[data-chatlog-load]')) return loadChatLog()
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
    const useBtn = e.target.closest('[data-use-item]')
    if (useBtn) return useItem(useBtn.dataset.useItem)
    const forgeBtn = e.target.closest('[data-forge]')
    if (forgeBtn) return forgeItem(forgeBtn.dataset.forge, forgeBtn.dataset.aura)
    const sellBtn = e.target.closest('[data-sell-item]')
    if (sellBtn) return bagUI.sell(sellBtn.dataset.sellItem, 1, sellBtn)
    const step = e.target.closest('[data-shop-step]')?.dataset.shopStep
    if (step) {
      const input = e.target.closest('.shop-order').querySelector('input')
      const qty = Number(input.value)
      return setShopQuantity(input, step === 'ten' ? qty * 10 : qty + Number(step))
    }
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
    // 回合制戰鬥已移除：只剩舊存檔的「離開」按鈕
    if (e.target.closest('[data-leave-loc]')) return backToLocations()
    const sectEl = e.target.closest('[data-sect]')
    if (sectEl) return joinSect(sectEl.dataset.sect)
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
    const wh = e.target.closest('[data-whisper],[data-chat-name]')
    if (wh) {
      const name = wh.dataset.whisper || wh.dataset.chatName
      closeTownPanel()
      town.whisper(name)
      return
    }
    const support = e.target.closest('[data-boss-support]')
    if (support && R.skillV2()) return castSkill(R.skillById(support.dataset.bossSupport), { bossSupport: true })
    if (e.target.closest('[data-boss-attack]')) return attackBoss()
  })
  $('infoBody').addEventListener('submit', (e) => {
    if (e.target.id !== 'chatForm') return
    e.preventDefault()
    const i = $('chatInput'), v = i.value
    sendChat(v, 'world', true).then(ok => { const current = $('chatInput'); if (ok && current?.value === v) current.value = '' })
  })
  $('skills').addEventListener('click', (e) => {
    const btn = e.target.closest('[data-skill]')
    if (btn) castSkill(usableSkills()[Number(btn.dataset.skill)])
  })
  window.addEventListener('keydown', (e) => {
    if (e.ctrlKey || e.altKey || e.metaKey || $('lookWin')) return
    if (e.target.closest('input, textarea, select, [contenteditable="true"]')) return
    if (state.nav === 'town' && !useBattleHotkeys()) return
    const i = Number(keyCommand(e.key)) - 1   // 換回快捷列原本的 1～9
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

  /* =========================================================
   * 【背景音樂】依場合換曲、淡入淡出、音量與靜音
   * 曲目表由伺服器 /audio/bgm.json 提供；抓不到或場合沒有曲子時保持安靜。
   * ========================================================= */
  ;(function () {
    const FADE_MS = 1000, STEP_MS = 50, HOLD_MS = 450, RETRY_MS = 30000
    const audio = new Audio()
    audio.loop = true
    audio.preload = 'none'
    const tracks = new Map()   // 場合 → 曲目
    let volume, muted          // 由 gameSettings 讀入，與設定畫面共用
    let unlocked = false       // 玩家互動過才能播放
    let current = null         // 目前載入的曲目；暫停時保留，回來可接續播放
    let gain = 0               // 淡入淡出進度 0～1
    let pending = null         // 尚未完成的 play()
    let timer = 0, lastStep = 0

    function load() {
      volume = gameSettings.get('audio.bgmVolume')
      muted = gameSettings.get('audio.bgmMuted')
    }
    load()
    // 只負責存值；畫面與播放由下方的 settingschange 統一更新。
    function save(nextVolume, nextMuted) {
      if (nextMuted !== muted) gameSettings.set('audio.bgmMuted', nextMuted)
      if (nextVolume !== volume) gameSettings.set('audio.bgmVolume', nextVolume)
    }

    /* ---- 場合 ---- */
    function scene() {
      try {
        if (!net.token) return 'login'
        const map = town.map
        if (map?.trib) return 'trib'
        if (map?.tower) return 'tower'
        // 魔蛟沒有所在地圖，以「正開著魔蛟面板」代表在場；沒有 boss 曲時維持原場合的音樂。
        if (tracks.has('boss') && net.boss?.alive && infoView() === 'boss') return 'boss'
        if (map?.sectHome) return 'town'
        if (town.curMap === 'town' || town.curMap === 'cave') return town.curMap
        const ring = map?.world?.ring
        return ring >= 1 && ring <= 7 ? 'ring' + ring : null
      } catch { return 'login' }   // 全域變數還沒準備好
    }
    const silent = () => muted || volume === 0
    function wanted() {
      if (!unlocked || silent() || document.hidden) return null
      const track = tracks.get(scene())
      return track && Date.now() >= track.retryAt ? track : null
    }

    /* ---- 播放 ---- */
    function applyVolume() {
      audio.volume = Math.max(0, Math.min(1, volume / 100 * (current?.volume ?? 1) * gain))
    }
    function start() {
      const track = current
      const attempt = pending = Promise.resolve(audio.play())
      attempt.then(() => { if (pending === attempt) pending = null }, (error) => {
        if (pending !== attempt) return   // 已暫停或換曲，舊的結果不用理會
        pending = null
        if (error?.name === 'NotAllowedError') unlocked = false   // 等下一次互動再試
        else { track.retryAt = Date.now() + RETRY_MS; current = null }   // 載入失敗：稍後重新載入
      })
    }
    function halt() {
      pending = null
      gain = 0
      audio.pause()
      applyVolume()
    }
    function step() {
      const now = performance.now()
      const delta = Math.min(200, now - lastStep) / FADE_MS
      lastStep = now
      const want = wanted()
      if (want && want === current) {
        if (audio.paused && !pending) { gain = 0; applyVolume(); start() }
        else if (!pending) gain = Math.min(1, gain + delta)
      } else {
        gain = audio.paused || pending ? 0 : Math.max(0, gain - delta)
        if (gain === 0) {
          halt()
          if (want) {
            current = want
            audio.src = '/audio/bgm/' + encodeURIComponent(want.id) + '.mp3'
            applyVolume()
            start()
          }
        }
      }
      applyVolume()
      const settled = want ? want === current && gain === 1 && !audio.paused : gain === 0
      if (settled) { clearInterval(timer); timer = 0 }
    }
    function sync() {
      if (timer) return
      const want = wanted()
      if (want ? want === current && gain === 1 && !audio.paused : audio.paused) return
      lastStep = performance.now()
      timer = setInterval(step, STEP_MS)
      step()
    }
    // 手機瀏覽器可能只承認放開手指後的事件，所以一併監聽 pointerup 與 click。
    for (const type of ['pointerdown', 'pointerup', 'click', 'keydown']) {
      window.addEventListener(type, () => {
        if (unlocked) return
        unlocked = true
        sync()
      }, true)
    }
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) halt()
      else sync()
    })

    /* ---- 喇叭按鈕與音量滑桿 ---- */
    const box = document.createElement('div')
    box.id = 'bgmControls'
    box.innerHTML = `<button type="button" id="bgmMute"></button>
      <button type="button" id="bgmMore" title="音樂音量" aria-label="音樂音量" aria-expanded="false" aria-controls="bgmPanel">▾</button>`
    const mute = box.querySelector('#bgmMute'), more = box.querySelector('#bgmMore')
    const panel = document.createElement('div')
    panel.id = 'bgmPanel'
    panel.hidden = true
    panel.innerHTML = '<span aria-hidden="true">♪</span><input type="range" min="0" max="100" step="1" aria-label="音樂音量"><output></output>'
    const slider = panel.querySelector('input'), output = panel.querySelector('output')
    document.body.append(panel)

    function paint() {
      const label = silent() ? '開啟音樂' : '音樂靜音'
      mute.textContent = silent() ? '🔇' : '🔊'
      mute.title = label + '（長按調整音量）'
      mute.setAttribute('aria-label', label)
      slider.value = volume
      output.textContent = volume + '%'
    }
    window.addEventListener('settingschange', ({ detail }) => {
      if (detail.key !== 'audio.bgmVolume' && detail.key !== 'audio.bgmMuted') return
      load()
      paint()
      if (silent()) halt()
      applyVolume()
      sync()
    })
    function togglePanel(open, anchor) {
      if (open) {
        const rect = anchor.getBoundingClientRect()
        panel.hidden = false
        panel.style.left = Math.max(8, Math.min(innerWidth - panel.offsetWidth - 8, rect.left)) + 'px'
        panel.style.top = Math.max(8, Math.min(innerHeight - panel.offsetHeight - 8, rect.bottom + 4)) + 'px'
      } else {
        slider.blur()   // 焦點留在滑桿上會擋住遊戲快捷鍵
        panel.hidden = true
      }
      more.setAttribute('aria-expanded', String(open))
    }

    let holdTimer = 0, held = false
    mute.addEventListener('pointerdown', (e) => {
      if (e.button !== 0) return
      held = false
      clearTimeout(holdTimer)
      holdTimer = setTimeout(() => { held = true; togglePanel(true, mute) }, HOLD_MS)
    })
    for (const type of ['pointerup', 'pointercancel', 'pointerleave']) mute.addEventListener(type, () => clearTimeout(holdTimer))
    box.addEventListener('contextmenu', (e) => e.preventDefault())
    mute.addEventListener('click', (e) => {
      if (e.detail) mute.blur()
      if (held && e.detail) { held = false; return }   // 長按已打開滑桿，不切換靜音
      if (silent()) save(volume || 70, false)
      else save(volume, true)
    })
    more.addEventListener('click', (e) => {
      if (e.detail) more.blur()
      togglePanel(panel.hidden, more)
    })
    // 按鈕取得焦點時，Enter 與空白鍵只操作按鈕，不會同時開聊天或普攻。
    box.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') e.stopPropagation() })
    slider.addEventListener('input', () => {
      const next = Math.round(+slider.value)
      save(next, next ? false : muted)
    })
    slider.addEventListener('pointerup', () => slider.blur())
    panel.addEventListener('keydown', (e) => {
      e.stopPropagation()
      if (e.key === 'Escape') togglePanel(false)
    })
    document.addEventListener('pointerdown', (e) => {
      if (!panel.hidden && !panel.contains(e.target) && !box.contains(e.target)) togglePanel(false)
    }, true)

    // 登入前放在畫面左上角；進遊戲後跟著全螢幕按鈕，上排放不下時改放進左上狀態框。
    function place() {
      let home = document.body
      try {
        const wrap = town.wrap
        if (net.token && wrap?.isConnected) {
          const controls = wrap.querySelector('#displayControls')
          if (townPhone()) home = controls
          else {
            const others = controls.offsetWidth - (box.parentNode === controls ? box.offsetWidth + 4 : 0)
            const need = Math.max(124, hd.reserved || 0, others + 74)
            home = hd.room >= need ? controls : wrap.querySelector('#orpgStatus')
          }
        }
      } catch {}
      if (box.parentNode === home) return
      togglePanel(false)
      home.append(box)
    }
    window.addEventListener('phoneui', () => queueMicrotask(place))   // 等常駐介面搬完按鈕

    paint()
    place()
    setInterval(() => { place(); sync() }, 1000)

    fetch('/audio/bgm.json').then((r) => r.ok ? r.json() : null).then((data) => {
      if (!Array.isArray(data?.tracks)) return
      for (const t of data.tracks) {
        if (!t?.id || !Array.isArray(t.use)) continue
        const level = Number(t.volume ?? 1)
        const track = { id: String(t.id), volume: Number.isFinite(level) ? Math.max(0, level) : 1, retryAt: 0 }
        for (const use of t.use) if (!tracks.has(use)) tracks.set(use, track)
      }
      sync()
    }).catch(() => {})   // 沒有音樂也不影響遊戲
  })()

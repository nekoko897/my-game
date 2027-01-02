// 回報、GM 工具、密碼、世界王與拍賣面板
  /* ---------- 玩家回報（BUG／建議）----------
   * 玩家在「回報」分頁送出 → /api/report → 存進伺服器 db.reports（最多 200 筆），GM 在 GM 分頁查看、標記已處理或刪除。
   * 會自動附上：目前分頁、境界、宗門、瀏覽器資訊，方便重現問題。 */
  const REPORT_TYPES = ['BUG／錯誤', '建議', '其他']
  function renderReport() {
    return `
      <div class="card stack" style="gap:10px">
        <h3 class="xs muted" style="letter-spacing:.2em">回報問題 · 意見反饋</h3>
        <p class="xs muted" style="line-height:1.7">遇到錯誤、數值異常或有想法，請在這裡告訴我們。寫清楚「在哪個畫面、做了什麼、發生什麼事」最容易處理。系統會自動附上你的道號、境界與目前畫面。</p>
        <label class="xs">類型
          <select id="reportType" class="exchange-input">${REPORT_TYPES.map((t) => `<option>${t}</option>`).join('')}</select>
        </label>
        <label class="xs">內容（最多 500 字）
          <textarea id="reportText" class="exchange-input" rows="6" maxlength="500" placeholder="例如：在拍賣場上架物品後，背包數量沒有減少…" style="resize:vertical;width:100%"></textarea>
        </label>
        <button type="button" class="small-btn" data-report-send>送出回報</button>
      </div>`
  }
  let reportSending = false
  async function sendReport() {
    if (reportSending) return
    const original = $('reportText').value
    const text = original.trim(), type = $('reportType').value
    if (text.length < 5) return addLog('請至少寫 5 個字，說明遇到的問題。', 'danger')
    const ctx = { page: state.lastNav || state.nav, realm: state.realm, layer: state.layer, sect: state.sect || '', ua: String(navigator.userAgent || '').slice(0, 120) }
    reportSending = true
    try {
      const r = await api('report', { type, text, ctx })
      if (!r.ok) return addLog(r.error || '回報失敗', 'danger')
      const input = $('reportText')
      if (input && input.value === original) input.value = ''
      addLog('回報已送出，感謝你的反饋！', 'gold')
    } finally {
      reportSending = false
    }
  }
  async function loadReports() {
    const r = await api('gm/reports', {})
    state.gmReports = r.ok ? r.reports : []
    if (infoView() === 'gm') renderInfo()
  }
  function panelConfirm(message, title = $('info-title').textContent) {
    const dialog = document.createElement('dialog')
    if (!dialog.showModal) return window.confirm(message)
    dialog.className = 'wood'
    dialog.setAttribute('aria-label', message)
    dialog.innerHTML = '<h2></h2><p></p><form method="dialog" class="actions"><button value="ok" class="btn-gold" autofocus>確定</button><button value="cancel">取消</button></form>'
    dialog.querySelector('h2').textContent = title
    dialog.querySelector('p').textContent = message
    dialog.addEventListener('keydown', e => e.stopPropagation())
    document.body.appendChild(dialog)
    return new Promise(resolve => {
      dialog.onclose = () => {
        dialog.remove()
        resolve(dialog.returnValue === 'ok')
      }
      dialog.showModal()
    })
  }

  async function actReport(id, action) {
    if (action === 'delete' && !await panelConfirm('確定刪除這筆回報？')) return
    const r = await api('gm/report', { id, action })
    if (!r.ok) return addLog(r.error || '操作失敗', 'danger')
    loadReports()
  }
  function renderGMReports() {
    if (state.gmReports === undefined) { state.gmReports = null; loadReports() }
    const list = state.gmReports
    const fmt = (t) => new Date(t).toLocaleString('zh-TW', { hour12: false })
    const items = !list ? '<p class="xs muted">載入中…</p>' : !list.length ? '<p class="xs muted">目前沒有回報。</p>' : list.slice().reverse().map((x) => `
      <div class="card" style="${x.done ? 'opacity:.55' : ''}">
        <div class="row" style="align-items:baseline"><span class="bold" translate="no">${esc(x.from)}</span><span class="xs muted">${fmt(x.t)}</span></div>
        <span class="xs" style="color:var(--accent)">${esc(x.type)}${x.done ? ' · 已處理' : ''}</span>
        <p class="xs" style="margin-top:4px;line-height:1.7;white-space:pre-wrap;word-break:break-all" translate="no">${esc(x.text)}</p>
        <p class="xs muted" style="margin-top:4px;word-break:break-all">畫面：${esc((x.ctx || {}).page || '?')}　境界：${esc((x.ctx || {}).realm)}-${esc((x.ctx || {}).layer)}　宗門：${esc((x.ctx || {}).sect || '無')}<br>${esc((x.ctx || {}).ua || '')}</p>
        <div class="actions" style="justify-content:flex-start;gap:8px;margin-top:6px">
          <button type="button" class="small-btn" data-report-act="${x.id}" data-act="${x.done ? 'undone' : 'done'}">${x.done ? '標為未處理' : '標為已處理'}</button>
          <button type="button" class="small-btn" data-report-act="${x.id}" data-act="delete">刪除</button>
        </div>
      </div>`).join('')
    return `
      <div class="card stack" style="gap:10px;margin-top:14px">
        <div class="row"><h3 class="xs muted" style="letter-spacing:.2em">玩家回報${list ? `（${list.filter((x) => !x.done).length} 筆未處理）` : ''}</h3><button type="button" class="small-btn" data-report-reload>重新整理</button></div>
        ${items}
      </div>`
  }

  /* GM 面板：發送獎勵給指定玩家或全服。伺服器會再次驗證 GM 身分。 */
  function pollOptionField() {
    return `<div class="row"><input class="exchange-input" name="option" placeholder="選項" aria-label="選項" required>
      <button type="button" class="small-btn" data-remove-option>移除</button></div>`
  }

  function gmPollForm() {
    return `<section class="card stack pollBox">
      <h3>天道公投</h3>
      <form id="gmPollForm" class="stack">
        <label>題目<input class="exchange-input" name="question" required></label>
        <label>說明<textarea class="exchange-input" name="desc" rows="3"></textarea></label>
        <div id="pollOptions" class="stack">${pollOptionField()}${pollOptionField()}</div>
        <button type="button" class="small-btn" id="addPollOption">新增選項（最多四個）</button>
        <label>投票天數（1～7）<input class="exchange-input" type="number" name="days" min="1" max="7" value="3" required></label>
        <button class="small-btn" type="submit">發布</button>
      </form>
      <div id="gmPolls" class="stack">${pollCards(true)}</div>
    </section>`
  }

  document.addEventListener('click', e => {
    if (!e.target.closest('#addPollOption, [data-remove-option]')) return
    const box = $('pollOptions')
    if (e.target.closest('#addPollOption')) {
      if (box.childElementCount < 4) box.insertAdjacentHTML('beforeend', pollOptionField())
    } else if (box.childElementCount > 2) e.target.closest('.row').remove()
    $('addPollOption').disabled = box.childElementCount >= 4
  })

  document.addEventListener('submit', async e => {
    const form = e.target
    if (form.id !== 'gmPollForm') return
    e.preventDefault()
    const data = new FormData(form)
    const title = data.get('question').trim()
    const options = data.getAll('option').map(s => s.trim())
    if (!title || options.includes('')) return addLog('請填寫題目與所有選項', 'danger')
    const btn = form.querySelector('[type="submit"]')
    btn.disabled = true
    const r = await api('gm/poll/create', { title, desc: data.get('desc').trim(), options, days: Number(data.get('days')) })
    btn.disabled = false
    if (r.error || r.ok === false) return addLog(r.error || '公投發布失敗', 'danger')
    form.reset()
    form.querySelector('#pollOptions').innerHTML = pollOptionField() + pollOptionField()
    form.querySelector('#addPollOption').disabled = false
    addLog('天道公投已發布')
    loadPolls()
  })

  function gmMsgPresets(fieldId) {
    const items = ['停機維護補償', '更新維護補償', '異常問題補償', '活動獎勵', '節日賀禮']
    if (fieldId === 'gmMsg') items.push('感謝回報問題')
    return `<div style="display:flex;flex-wrap:wrap;gap:6px;min-width:0">
      ${items.map(item => `<button type="button" class="small-btn" style="min-height:40px" data-gm-msg-preset="${fieldId}" data-gm-text="${esc(item)}">${esc(item)}</button>`).join('')}
    </div>`
  }
  const gmCategories = {
    all: '全部', pill: '丹藥', talisman: '符籙', weapon: '武器', armor: '防具', charm: '飾品',
    tool: '工具', material: '材料', treasure: '珍寶', pet: '靈寵', cave: '洞府', bag: '禮袋'
  }
  let gmCategory = 'all'
  function gmItemCategory(d) {
    if (d.type === 'equip') return ['head', 'boots'].includes(d.equip.slot) ? 'armor' : d.equip.slot
    if (['egg', 'feed'].includes(d.type)) return 'pet'
    if (['seed', 'cub'].includes(d.type)) return 'cave'
    return d.type
  }
  function gmItemText(id) {
    return ITEMS[id] ? `${ITEMS[id].name || id}・${ITEMS[id].rarity || '—'}` : '不送道具'
  }
  function gmItemLabel(id) {
    return (ITEMS[id] ? itemArt(id) : '') + esc(gmItemText(id))
  }
  function gmItemField(field) {
    const value = $(field)?.value || ''
    return `<div class="xs">道具（可留空）
      <div class="gmItemField">
        <input type="hidden" id="${field}" value="${esc(value)}">
        <button type="button" class="small-btn" data-gm-pick="${field}" aria-haspopup="dialog">${gmItemLabel(value)}</button>
        <button type="button" class="small-btn" data-gm-pick-clear="${field}">清除</button>
      </div></div>`
  }
  function setGMItem(field, id) {
    const input = $(field)
    if (!input) return
    input.value = id
    input.parentElement.querySelector('[data-gm-pick]').innerHTML = gmItemLabel(id)
  }

  function openGMItems(field) {
    const rank = { '普通': 0, '精良': 1, '稀有': 2, '史詩': 3 }
    const items = Object.entries(ITEMS).filter(([id]) => !ITEMS[id].quality && /^[A-Za-z]{1,24}$/.test(id))
      .sort(([, a], [, b]) => Number(!!a.equip) - Number(!!b.equip) ||
        (a.equip ? a.equip.req - b.equip.req : (rank[a.rarity] || 0) - (rank[b.rarity] || 0)) ||
        a.name.localeCompare(b.name, 'zh-TW'))
    const dialog = document.createElement('dialog')
    dialog.id = 'gmItemPicker'
    dialog.className = 'wood'
    dialog.setAttribute('aria-labelledby', 'gmItemTitle')
    dialog.innerHTML = `
      <div class="row"><strong id="gmItemTitle">${field === 'gmItem' ? '單人發送' : '全服發放'} · 選擇道具</strong>
        <button type="button" class="small-btn" autofocus>關閉</button></div>
      <div class="gmCurrent">目前選取　${gmItemLabel($(field).value)}</div>
      <div class="gmCats">${Object.entries(gmCategories).map(([key, name]) =>
        `<button type="button" class="small-btn" data-gm-cat="${key}">${name}</button>`).join('')}</div>
      <input id="gmItemSearch" class="exchange-input" type="search" placeholder="搜尋全部分類" aria-label="搜尋全部分類">
      <div class="gmItemList"></div>`
    document.body.append(dialog)
    const search = $('gmItemSearch'), list = dialog.querySelector('.gmItemList')
    function refresh() {
      const q = search.value.trim()
      for (const button of dialog.querySelectorAll('[data-gm-cat]')) {
        button.setAttribute('aria-pressed', button.dataset.gmCat === (q ? 'all' : gmCategory))
      }
      let lastRarity
      list.innerHTML = items.filter(([, d]) => q
        ? d.name.includes(q) || I18N.t(d.name).includes(q)
        : gmCategory === 'all' || gmItemCategory(d) === gmCategory
      ).map(([id, d]) => {
        const selected = $(field).value === id
        const heading = !q && gmCategory === 'material' && lastRarity !== d.rarity
        lastRarity = d.rarity
        const sect = d.sect && R.SECTS.find(s => s.id === d.sect)
        return `${heading ? `<h4>${esc(d.rarity)}</h4>` : ''}
          <button type="button" data-gm-item="${id}" aria-pressed="${selected}">
            ${gmItemLabel(id)}
            ${d.equip ? `<small>${REALMS[d.equip.req]}期・${sect ? esc(sect.name) : '不限宗門'}</small>` : ''}
            ${selected ? '✓ 已選' : ''}
          </button>`
      }).join('') || '<div role="status">找不到符合的道具</div>'
      list.scrollTop = 0
    }
    search.oninput = refresh
    dialog.onkeydown = e => e.stopPropagation()
    dialog.querySelector('button').onclick = () => dialog.close()
    dialog.onclick = e => {
      const button = e.target.closest('button')
      if (!button) return
      if (button.dataset.gmCat) {
        gmCategory = button.dataset.gmCat
        search.value = ''
        refresh()
      } else if (button.dataset.gmItem) {
        setGMItem(field, button.dataset.gmItem)
        dialog.close()
      }
    }
    dialog.onclose = () => {
      dialog.remove()
      document.querySelector(`[data-gm-pick="${field}"]`)?.focus()
    }
    refresh()
    dialog.showModal()
    dialog.querySelector('[data-gm-cat][aria-pressed="true"]').scrollIntoView({ block: 'nearest', inline: 'nearest' })
  }
  document.addEventListener('click', e => {
    const button = e.target.closest('[data-gm-pick], [data-gm-pick-clear]')
    if (!button || !state.isGM) return
    if (button.dataset.gmPick) openGMItems(button.dataset.gmPick)
    else setGMItem(button.dataset.gmPickClear, '')
  })

  function renderGM() {
    if (!state.isGM) return '<p class="xs muted">無權限。</p>'
    loadPolls()
    const online = net.online.map((p) => `<option value="${esc(p.name)}"></option>`).join('')
    const contributionField = (id) => `
        <label class="xs" style="min-width:0">宗門貢獻（可留空）
          <input id="${id}" class="exchange-input" type="number" min="0" max="10000000" step="1" placeholder="0" style="width:100%;box-sizing:border-box" />
          <span class="xs muted" style="display:block;white-space:normal">只會加給已加入宗門的玩家</span>
        </label>`
    return `
      <div class="card stack" style="gap:10px">
        <h3 class="xs muted" style="letter-spacing:.2em">天道傳書 · 發送獎勵／補償</h3>
        <p class="xs muted">玩家在線會立即收到；離線則下次登入時自動入帳。</p>
        <label class="xs">玩家道號
          <input id="gmTarget" class="exchange-input" list="gmOnlineList" maxlength="12" placeholder="輸入道號（線上玩家可下拉選）" autocomplete="off" />
          <datalist id="gmOnlineList">${online}</datalist>
        </label>
        <label class="xs">靈石數量（可留空）
          <input id="gmStones" class="exchange-input" type="number" min="0" max="1000000000" placeholder="0" />
        </label>
        ${contributionField('gmContribution')}
        ${gmItemField('gmItem')}
        <label class="xs">道具數量
          <input id="gmQty" class="exchange-input" type="number" min="1" max="99999" value="1" />
        </label>
        <label class="xs">傳書備註（玩家會看到，例如「停機補償」）
          <input id="gmMsg" class="exchange-input" maxlength="60" placeholder="選填" autocomplete="off" />
        </label>
        ${gmMsgPresets('gmMsg')}
        <button type="button" class="small-btn" data-gm-send>發送</button>
      </div>
      <div class="card stack" style="gap:10px;margin-top:14px">
        <h3 class="xs muted" style="letter-spacing:.2em">天道傳書 · 全服發放</h3>
        <p class="xs muted">發給目前全服所有玩家；離線玩家下次登入時自動入帳。</p>
        <label class="xs">靈石數量（可留空）<input id="gmBroadcastStones" class="exchange-input" type="number" min="0" max="1000000000" placeholder="0" /></label>
        ${contributionField('gmBroadcastContribution')}
        ${gmItemField('gmBroadcastItem')}
        <label class="xs">道具數量<input id="gmBroadcastQty" class="exchange-input" type="number" min="1" max="99999" value="1" /></label>
        <label class="xs">傳書備註<input id="gmBroadcastMsg" class="exchange-input" maxlength="60" placeholder="選填" autocomplete="off" /></label>
        ${gmMsgPresets('gmBroadcastMsg')}
        <button type="button" class="small-btn" data-gm-broadcast>全服發放</button>
      </div>${gmPollForm()}${renderGMRename()}${renderGMResetPw()}${renderGMChat()}${renderGMReports()}`
  }
  async function sendGM() {
    const target = $('gmTarget').value.trim(), stones = Math.floor(Number($('gmStones').value) || 0)
    const item = $('gmItem').value, qty = Math.floor(Number($('gmQty').value) || 1), text = $('gmMsg').value.trim()
    if (!target) return addLog('請輸入玩家道號', 'danger')
    const contributionInput = $('gmContribution')
    if (!contributionInput.reportValidity()) return
    const contribution = Number(contributionInput.value)
    if (stones <= 0 && !item && contribution === 0) return addLog('靈石、道具、宗門貢獻請至少填寫一項', 'danger')
    const parts = []
    if (stones > 0) parts.push(`${stones} 靈石`)
    if (contribution > 0) parts.push(`${contribution} 宗門貢獻`)
    if (item) parts.push(`${gmItemText(item)} × ${qty}`)
    if (!await panelConfirm(`確定發送給「${target}」？\n${parts.join('、')}${text ? `\n備註：${text}` : ''}`)) return
    const r = await api('gm/send', { target, stones: Math.max(0, stones), contribution, item, qty, text })
    if (!r.ok) return addLog(r.error || '發送失敗', 'danger')
    addLog(`已發送給「${r.to}」：${parts.join('、')}（${r.online ? '對方在線，已即時送達' : '對方離線，下次登入入帳'}）`, 'gold')
    $('gmContribution').value = ''
    $('gmStones').value = ''; setGMItem('gmItem', ''); $('gmQty').value = '1'; $('gmMsg').value = ''
  }
  async function sendGMBroadcast() {
    const stones = Math.floor(Number($('gmBroadcastStones').value) || 0)
    const item = $('gmBroadcastItem').value, qty = Math.floor(Number($('gmBroadcastQty').value) || 1), text = $('gmBroadcastMsg').value.trim()
    const contributionInput = $('gmBroadcastContribution')
    if (!contributionInput.reportValidity()) return
    const contribution = Number(contributionInput.value)
    if (stones <= 0 && !item && contribution === 0) return addLog('靈石、道具、宗門貢獻請至少填寫一項', 'danger')
    const parts = []
    if (stones > 0) parts.push(`${stones} 靈石`)
    if (contribution > 0) parts.push(`${contribution} 宗門貢獻`)
    if (item) parts.push(`${gmItemText(item)} × ${qty}`)
    if (!await panelConfirm(`確定發放給全服所有玩家？\n${parts.join('、')}${text ? `\n備註：${text}` : ''}`)) return
    const r = await api('gm/broadcast', { stones: Math.max(0, stones), contribution, item, qty, text })
    if (!r.ok) return addLog(r.error || '全服發放失敗', 'danger')
    addLog(`已全服發放：${parts.join('、')}（共 ${r.count} 人，其中 ${r.online} 人在線已即時送達）`, 'gold')
    $('gmBroadcastContribution').value = ''
    $('gmBroadcastStones').value = ''; setGMItem('gmBroadcastItem', ''); $('gmBroadcastQty').value = '1'; $('gmBroadcastMsg').value = ''
  }

  /* ---------- GM：聊天紀錄與禁言 ----------
   * 伺服器記錄最近 500 則聊天（含密語、含被關鍵字過濾前的原文），這裡查詢最近 200 則；禁言與解除走 /api/gm/mute。 */
  async function loadChatLog() {
    const q = ($('gmChatQ') && $('gmChatQ').value.trim()) || ''
    const r = await api('gm/chatlog', { q })
    if (!r.ok) addLog(r.error || '載入聊天紀錄失敗', 'danger')
    state.gmChat = r.ok ? r.log : []
    state.gmMutes = r.ok ? r.mutes : []
    if (infoView() === 'gm') renderInfo()
  }
  const muteLabel = (m) => (m >= 525600 ? '永久' : m >= 1440 ? `${m / 1440} 天` : m >= 60 ? `${m / 60} 小時` : `${m} 分鐘`)
  async function doMute(name, minutes) {
    name = String(name || '').trim()
    if (!name) return addLog('請輸入要禁言的道號', 'danger')
    if (!await panelConfirm(minutes > 0 ? `確定禁言「${name}」${muteLabel(minutes)}？` : `確定解除「${name}」的禁言？`)) return
    const r = await api('gm/mute', { target: name, minutes })
    if (!r.ok) return addLog(r.error || '操作失敗', 'danger')
    addLog(minutes > 0 ? `已禁言「${r.name}」${muteLabel(minutes)}。` : `已解除「${r.name}」的禁言。`, 'gold')
    loadChatLog()
  }
  /* ---------- 密碼：玩家自行修改（角色分頁最下方）與 GM 重設（GM 分頁）----------
   * 伺服器只存密碼的雜湊值，任何人（包括 GM）都看不到原密碼；玩家忘記時由 GM 重設一組新密碼再告知玩家。 */
  function renderChangePw() {
    if (state.isGM || !isOnline()) return ''
    return `
      <div class="card stack" style="gap:8px;margin-top:14px">
        <h3 class="xs muted" style="letter-spacing:.2em">帳號安全 · 修改密碼</h3>
        <input id="pwOld" class="exchange-input" type="password" maxlength="64" placeholder="目前密碼" autocomplete="current-password" />
        <input id="pwNew" class="exchange-input" type="password" maxlength="64" placeholder="新密碼（至少 6 字元）" autocomplete="new-password" />
        <input id="pwNew2" class="exchange-input" type="password" maxlength="64" placeholder="再輸入一次新密碼" autocomplete="new-password" />
        <button type="button" class="small-btn" data-pw-change>修改密碼</button>
        <p class="xs muted">修改後，其他裝置上的登入會被登出。</p>
      </div>`
  }
  async function changePw() {
    const old = $('pwOld').value, pw = $('pwNew').value, pw2 = $('pwNew2').value
    if (!old) return addLog('請輸入目前密碼。', 'danger')
    if (pw.length < 6) return addLog('新密碼至少 6 字元。', 'danger')
    if (pw !== pw2) return addLog('兩次輸入的新密碼不一致。', 'danger')
    const r = await api('password', { old, pw })
    if (!r.ok) return addLog(r.error || '修改密碼失敗', 'danger')
    $('pwOld').value = ''; $('pwNew').value = ''; $('pwNew2').value = ''
    addLog('密碼已修改，下次登入請使用新密碼。', 'gold')
  }
  // 【GM 改名】列出道號有亂碼（�）的帳號，或搜尋道號，直接幫玩家改正確的道號
  function renderGMRename() {
    const list = state.gmNames
    const rows = !list ? '<p class="xs muted">按「列出亂碼道號」或輸入關鍵字搜尋。</p>' : !list.length ? '<p class="xs muted">沒有符合的帳號。</p>' : list.map((x, i) => `
      <div class="row" style="gap:8px;flex-wrap:wrap;align-items:center;padding:6px 0;border-bottom:1px dashed var(--border)">
        <span style="min-width:8em"><b translate="no">${esc(x.name)}</b> <span class="xs muted">${REALMS[x.realm] || ''}期 ${x.layer} 層${x.online ? '・在線' : ''}${x.created ? '・' + new Date(x.created).toLocaleDateString('zh-TW') + ' 建立' : ''}</span></span>
        <input class="exchange-input" data-rn-new="${i}" maxlength="12" placeholder="正確的新道號" autocomplete="off" style="min-width:110px" />
        <button type="button" class="small-btn" data-rn-go="${i}">改名</button>
      </div>`).join('')
    return `
      <div class="card stack" style="gap:8px;margin-top:14px">
        <h3 class="xs muted" style="letter-spacing:.2em">修改玩家道號</h3>
        <div class="row" style="gap:8px;flex-wrap:wrap">
          <button type="button" class="small-btn" data-rn-bad>列出亂碼道號（含 �）</button>
          <input id="gmRnQ" class="exchange-input" maxlength="12" placeholder="或輸入道號關鍵字" autocomplete="off" style="min-width:110px" />
          <button type="button" class="small-btn" data-rn-find>搜尋</button>
        </div>
        ${rows}
        <p class="xs muted">改名後玩家會被登出，請他用新道號＋原本的密碼重新登入；等級、道具、造型都不變。</p>
      </div>`
  }
  async function gmNames(q) {
    const r = await api('gm/names', { q: q || '' })
    if (!r.ok) return addLog(r.error || '查詢失敗', 'danger')
    state.gmNames = r.list; renderInfo()
  }
  async function gmRename(i) {
    const x = (state.gmNames || [])[i], el = document.querySelector(`[data-rn-new="${i}"]`)
    const name = el ? el.value.trim() : ''
    if (!x) return
    if (name.length < 2) return addLog('請輸入 2–12 字的新道號。', 'danger')
    if (!await panelConfirm(`確定把「${x.name}」改名為「${name}」？\n該玩家會被登出，需用新道號＋原密碼重新登入。`)) return
    const r = await api('gm/rename', { key: x.key, name })
    if (!r.ok) return addLog(r.error || '改名失敗', 'danger')
    addLog(`已把「${r.from}」改名為「${r.name}」。`, 'gold')
    state.gmNames = state.gmNames.filter((y) => y !== x); renderInfo()
  }
  function renderGMResetPw() {
    return `
      <div class="card stack" style="gap:8px;margin-top:14px">
        <h3 class="xs muted" style="letter-spacing:.2em">重設玩家密碼（玩家忘記密碼時使用）</h3>
        <div class="row" style="gap:8px;flex-wrap:wrap">
          <input id="gmPwTarget" class="exchange-input" maxlength="12" placeholder="玩家道號" autocomplete="off" style="min-width:100px" />
          <input id="gmPwNew" class="exchange-input" type="text" maxlength="64" placeholder="新密碼（至少 6 字元）" autocomplete="off" style="min-width:120px" />
          <button type="button" class="small-btn" data-pw-gen>隨機產生</button>
          <button type="button" class="small-btn" data-pw-reset>重設</button>
        </div>
        <p class="xs muted">無法查看玩家原本的密碼。重設後該玩家會被登出，請把新密碼告訴玩家，並提醒他到「角色」分頁最下方自行改掉。</p>
      </div>`
  }
  function genPw() {
    const cs = 'abcdefghjkmnpqrstuvwxyz23456789', a = new Uint32Array(8)
    crypto.getRandomValues(a)
    const el = $('gmPwNew'); if (el) el.value = [...a].map((n) => cs[n % cs.length]).join('')
  }
  async function resetPw() {
    const target = $('gmPwTarget').value.trim(), pw = $('gmPwNew').value
    if (!target) return addLog('請輸入玩家道號。', 'danger')
    if (pw.length < 6) return addLog('新密碼至少 6 字元。', 'danger')
    if (!await panelConfirm(`確定把「${target}」的密碼重設為：${pw}？\n該玩家會被登出。`)) return
    const r = await api('gm/resetpw', { target, pw })
    if (!r.ok) return addLog(r.error || '重設失敗', 'danger')
    addLog(`已重設「${r.name}」的密碼為：${pw}（請轉告玩家）`, 'gold')
    $('gmPwTarget').value = ''; $('gmPwNew').value = ''
  }
  function renderGMChat() {
    if (state.gmChat === undefined) { state.gmChat = null; loadChatLog() }
    const fmt = (t) => new Date(t).toLocaleString('zh-TW', { hour12: false })
    const list = state.gmChat
    const rows = !list ? '<p class="xs muted">載入中…</p>' : !list.length ? '<p class="xs muted">沒有符合的聊天紀錄。</p>' : list.slice().reverse().map((m) => `
      <div class="card" style="padding:8px;${m.to ? 'border-color:color-mix(in oklch, var(--primary) 50%, transparent)' : ''}">
        <div class="row xs"><span><span class="bold" style="font-size:12px" translate="no">${esc(m.from)}</span>${m.to ? ` <span style="color:var(--primary)">→ ${rawText(m.to)}（密語）</span>` : ''}</span><span class="muted">${fmt(m.t)}</span></div>
        <p class="xs" style="margin-top:4px;line-height:1.6;word-break:break-all" translate="no">${esc(m.text)}</p>
        ${m.raw ? `<p class="xs" style="margin-top:2px;color:var(--destructive);word-break:break-all">原文：${rawText(m.raw)}</p>` : ''}
        <div class="actions" style="justify-content:flex-start;margin-top:4px"><button type="button" class="small-btn" data-mute-fill="${esc(m.from)}">帶入禁言</button></div>
      </div>`).join('')
    const mutes = (state.gmMutes || []).map((x) => `<li class="row xs"><span>${rawText(x.name)}　<span class="muted">剩餘 ${x.left >= 525600 ? '永久' : x.left + ' 分鐘'}</span></span><button type="button" class="small-btn" data-mute-lift="${esc(x.name)}">解除</button></li>`).join('') || '<li class="xs muted">目前沒有人被禁言。</li>'
    return `
      <div class="card stack" style="gap:10px;margin-top:14px">
        <h3 class="xs muted" style="letter-spacing:.2em">聊天紀錄 · 禁言（含密語，最近 200 則）</h3>
        <div class="row" style="gap:8px">
          <input id="gmChatQ" class="exchange-input" maxlength="30" placeholder="搜尋道號或關鍵字（可留空）" autocomplete="off" />
          <button type="button" class="small-btn" data-chatlog-load>查詢</button>
        </div>
        <div class="stack" style="gap:8px;max-height:320px;overflow-y:auto">${rows}</div>
        <h3 class="xs muted" style="letter-spacing:.2em;margin-top:6px">禁言管理</h3>
        <div class="row" style="gap:8px;flex-wrap:wrap">
          <input id="gmMuteTarget" class="exchange-input" maxlength="12" placeholder="玩家道號" autocomplete="off" style="min-width:100px" />
          <select id="gmMuteMin" class="exchange-input" style="flex:0 0 auto"><option value="10">10 分鐘</option><option value="60">1 小時</option><option value="1440">1 天</option><option value="10080">7 天</option><option value="525600">永久</option></select>
          <button type="button" class="small-btn" data-mute-do>禁言</button>
        </div>
        <ul class="stack" style="gap:6px">${mutes}</ul>
      </div>`
  }

  function renderBoss() {
    const b = net.boss
    if (!b) return '<p class="xs muted">正在感應魔蛟氣息…</p>'
    const pct = Math.max(0, Math.min(100, (b.hp / b.maxHp) * 100))
    const top = (b.top || []).map((t, i) => `<li class="row xs"><span>${i + 1}. ${rawText(t.name)}</span><span class="num muted">${t.dmg.toLocaleString()}</span></li>`).join('') || '<li class="xs muted">尚無人出手</li>'
    return `
      <div class="card" style="margin-bottom:14px;text-align:center">
        <div class="monster-icon" style="width:72px;height:72px;font-size:38px;margin:0 auto 8px">🐉</div>
        <div class="bold">${esc(b.name)}</div>
        <div class="track" style="margin:10px 0 4px"><div class="fill" style="background:var(--destructive);width:${pct}%"></div></div>
        <span class="xs muted num">${b.hp.toLocaleString()} / ${b.maxHp.toLocaleString()}</span>
        ${b.alive ? '' : `<p class="xs" style="color:var(--accent);margin-top:8px">已被擊殺 · <span data-respawn="${b.respawnAt}"></span> 後再現</p>`}
        ${b.alive && b.hp / b.maxHp < 0.3 ? '<p class="xs" style="color:var(--destructive);margin-top:8px">魔蛟已陷入狂暴，反擊傷害 ×1.5！</p>' : ''}
        <div class="track" style="margin:12px auto 4px;width:60%"><div class="fill" style="background:var(--primary);width:${Math.max(0, Math.min(100, (state.hp / maxHp()) * 100))}%"></div></div>
        <span class="xs muted num">你的氣血 ${state.hp} / ${maxHp()}　靈力 ${state.mp} / ${maxMp()}</span>
        <div class="actions" style="margin-top:12px"><button type="button" class="btn btn-gold" data-boss-attack ${b.alive ? '' : 'disabled'}>出手<small>${bossAtkCost()} 靈力</small></button></div>
        ${R.skillV2() && b.alive ? '<div class="actions" style="flex-wrap:wrap;margin-top:8px">' + usableSkills().filter(s => !s.effects.some(e => e.t === 'dmg')).map(s =>
          `<button type="button" class="btn" data-boss-support="${s.id}" ${!R.skillReqOk(state, s) ? 'disabled' : ''}>${s.name}<small>${uiSkillStats(s).cost} 靈力 · 普攻傷害</small></button>`).join('') + '</div>' : ''}
        ${net.bossLog.length ? `<ol class="battle-log xs muted" style="margin-top:12px;text-align:left">${net.bossLog.map((l) => `<li>${esc(l)}</li>`).join('')}</ol>` : ''}
      </div>
      <h3 class="panel-title" style="font-size:12px;margin-bottom:8px">傷害榜</h3>
      <ul class="stack" style="gap:8px">${top}</ul>
      <p class="xs muted" style="margin-top:12px;line-height:1.7">擊殺獎勵：全體參與者依傷害占比獲得靈石與修為；最後一擊得雷晶，傷害第一得破損玉簡。</p>
      <p class="xs" style="margin-top:6px;line-height:1.7;color:var(--accent)">${REALMS[BOSS_LOOT_MIN_REALM]}期以上每次出手皆有機緣（由伺服器判定，以傳書送達）：神獸蛋 ${+(BOSS_PET_LOOT[0].chance * 100).toFixed(2)}%、神級寵物飼料 ${+(BOSS_PET_LOOT[1].chance * 100).toFixed(2)}%、五行造化丹 ${+(BOSS_PET_LOOT[2].chance * 100).toFixed(2)}%；傷害第一另得神級寵物飼料。魔蛟血量隨在線人數變化。</p>
      <p class="xs" style="margin-top:6px;line-height:1.7;color:var(--primary)">在此分頁也能施展攻伐功法（點功法列或按數字鍵）：消耗該功法的靈力與冷卻，傷害依功法倍率放大，不需再付出手的靈力。</p>
      <p class="xs" style="margin-top:6px;line-height:1.7;color:var(--destructive)">魔蛟會在你出手後反擊（蛟尾橫掃、噬魂利爪、滅世龍息、蛟嘯震魂）。氣血低於 ${Math.ceil(maxHp() * BOSS_MIN_HP_RATIO)} 時無法出手，記得備好療傷丹。</p>`
  }
  /* 世界王反擊：每次你出手後，魔蛟會隨機施展一種招式回敬。
   *   w 權重（越大越常出現）｜mul 傷害倍率｜mp 額外削減的靈力
   * 魔蛟氣血低於 30% 會進入狂暴，傷害 ×1.5 */
  net.bossLog = []
  const bossLogPush = (t) => { net.bossLog.unshift(t); if (net.bossLog.length > 6) net.bossLog.pop() }
  // 目前能否向世界王出手（回傳不能的原因，可以則回傳空字串）
  // skill 有值 = 以攻伐功法出手：靈力與冷卻已在 castSkill 扣除，傷害倍率為 mult；失敗時退還

  // 沿用同款均價與商店基準價的建議公式
  function suggestPrice(id) {
    const def = ITEMS[id]; if (!def) return null
    const base = def.sell
    const same = (net.auctions || []).filter((a) => a.item === id && a.qty > 0 && a.bidder)
    const low = Math.max(1, Math.round(base * 1.1)), high = Math.max(low, Math.round(base * 1.8))
    const average = same.length ? same.reduce((s, a) => s + a.current / a.qty, 0) / same.length : base * 1.4
    const rec = Math.min(high, Math.max(low, Math.round(average)))
    return { base, market: same.length ? rec : 0, count: same.length, low, rec, high }
  }
  function tickTimers() {
    auctionUI.tick()
    document.querySelectorAll('[data-ends]').forEach((el) => { el.textContent = Math.max(0, Math.ceil((Number(el.dataset.ends) - serverNow()) / 1000)) })
    document.querySelectorAll('[data-respawn]').forEach((el) => { el.textContent = Math.max(0, Math.ceil((Number(el.dataset.respawn) - serverNow()) / 1000)) + 's' })
  }

  /* 存檔：進度存於伺服器（Supabase），這裡只負責同步 */

  // 舊存檔沒有靈寵欄位、或資料不完整時補齊

  // 保留搜尋框所在的節點，其他 GM 工具仍可獨立重繪。
  const gmTravel = (() => {
    let stealth, switching, moving, session = 0
    function reset() {
      session++
      stealth = switching = moving = undefined
      $('gmTravel')?.remove()
      document.querySelectorAll('.gmBadge').forEach(b => b.hidden = true)
    }
    function receive(on) {
      stealth = typeof on === 'boolean' ? on : undefined
      updateSwitch()
    }
    function updateSwitch() {
      const btn = $('gmSwitch')
      if (!btn) return
      btn.disabled = switching || stealth === undefined
      btn.textContent = stealth === undefined ? '同步中…' : stealth ? '隱身中 · 解除' : '未隱身 · 開啟'
      btn.setAttribute('aria-pressed', String(stealth === true))
    }
    async function toggle() {
      if (!state.isGM || switching || stealth === undefined) return
      const id = session
      switching = true
      updateSwitch()
      const r = await api('gm/stealth', { on: !stealth })
      if (id !== session) return
      switching = false
      updateSwitch()
      if (!r.ok) showLogNotice(r.error, true)
    }
    function mount(body, html, changed) {
      if (!changed && $('gmOther')) {
        $('gmOther').innerHTML = html
        return
      }
      body.innerHTML = `<div id="gmTravel" class="stack">
        <div class="card stack">
          <div class="gmLine"><h3>隱身</h3><button type="button" class="small-btn" id="gmSwitch" disabled></button></div>
          <p class="xs muted">隱身時玩家看不到你，你也不能出手。</p>
        </div>
        <div class="card stack">
          <h3>傳送到玩家身邊</h3>
          <div class="gmLine"><input id="gmSearch" class="exchange-input" autocomplete="off" placeholder="搜尋道號" aria-label="搜尋道號">
          <button type="button" class="small-btn" id="gmRefresh">重新整理</button></div>
          <div id="gmPlayers" class="xs"></div>
        </div></div><div id="gmOther" class="stack">${html}</div>`
      const search = $('gmSearch'), refresh = $('gmRefresh'), rows = $('gmPlayers')
      let players = [], loading, error
      function paint() {
        refresh.disabled = loading || !!moving
        const q = search.value.trim().toLowerCase()
        rows.innerHTML = loading ? '讀取中…' : error ? esc(error) : !players.length ? '目前沒有其他玩家在線' :
          players.map((p, i) => p.name.toLowerCase().includes(q) ? `
            <div class="gmLine"><div><b translate="no">${esc(p.name)}</b> · ${esc(p.map)}
              ${p.can ? '' : '<br>' + esc(p.why || '無法傳送')}</div>
              <button type="button" class="small-btn" data-goto-index="${i}" ${!p.can || moving ? 'disabled' : ''}>傳送</button>
            </div>` : '').join('') || '找不到符合的玩家'
      }
      async function load() {
        if (loading || !state.isGM) return
        loading = true
        paint()
        const r = await api('gm/players', {})
        if (!rows.isConnected) return
        loading = false
        error = r.error
        players = r.list || []
        paint()
      }
      rows.onclick = async e => {
        const p = players[e.target.dataset.gotoIndex]
        if (!state.isGM || moving || !p?.can) return
        const id = session
        moving = true
        paint()
        const r = await api('gm/goto', { name: p.name })
        if (id !== session) return
        moving = false
        if (!r.ok) {
          showLogNotice(r.error, true)
          $('gmRefresh')?.onclick()
          return
        }
        if (state.townPanel === 'gm') closeTownPanel()
        if (town.nav) town.nav.auto = false
        town.path = null
        window.applyWarp(r)
        showLogNotice(`已傳送到「${p.name}」身邊`, true)
      }
      search.oninput = () => { paint(); rows.scrollTop = 0 }
      refresh.onclick = load
      $('gmSwitch').onclick = toggle
      updateSwitch()
      load()
    }
    return { mount, reset, receive, hidden: () => state.isGM && stealth === true }
  })()

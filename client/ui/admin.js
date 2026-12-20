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
  function panelConfirm(message) {
    const dialog = document.createElement('dialog')
    if (!dialog.showModal) return window.confirm(message)
    dialog.className = 'wood'
    dialog.setAttribute('aria-label', message)
    dialog.innerHTML = '<h2></h2><p></p><form method="dialog" class="actions"><button value="ok" class="btn-gold" autofocus>確定</button><button value="cancel">取消</button></form>'
    dialog.querySelector('h2').textContent = $('info-title').textContent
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
        <div class="row" style="align-items:baseline"><span class="bold">${esc(x.from)}</span><span class="xs muted">${fmt(x.t)}</span></div>
        <span class="xs" style="color:var(--accent)">${esc(x.type)}${x.done ? ' · 已處理' : ''}</span>
        <p class="xs" style="margin-top:4px;line-height:1.7;white-space:pre-wrap;word-break:break-all">${esc(x.text)}</p>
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

  /* GM 面板：發送靈石／道具給指定玩家（用於活動、補償）。伺服器會再次驗證 GM 身分，這裡只是介面。 */
  function renderGM() {
    if (!state.isGM) return '<p class="xs muted">無權限。</p>'
    const rank = { '普通': 0, '精良': 1, '稀有': 2, '史詩': 3 }
    const opts = Object.entries(ITEMS).filter(([id]) => !ITEMS[id].quality && /^[A-Za-z]{1,24}$/.test(id))
      .sort((a, b) => (rank[a[1].rarity] || 0) - (rank[b[1].rarity] || 0) || String(a[1].name).localeCompare(String(b[1].name)))
      .map(([id, d]) => `<option value="${id}">${esc(d.name || id)}（${d.rarity || '—'}）</option>`).join('')
    const online = net.online.map((p) => `<option value="${esc(p.name)}"></option>`).join('')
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
        <label class="xs">道具（可留空）
          <select id="gmItem" class="exchange-input"><option value="">— 不送道具 —</option>${opts}</select>
        </label>
        <label class="xs">道具數量
          <input id="gmQty" class="exchange-input" type="number" min="1" max="99999" value="1" />
        </label>
        <label class="xs">傳書備註（玩家會看到，例如「停機補償」）
          <input id="gmMsg" class="exchange-input" maxlength="60" placeholder="選填" autocomplete="off" />
        </label>
        <button type="button" class="small-btn" data-gm-send>發送</button>
      </div>
      <div class="card stack" style="gap:10px;margin-top:14px">
        <h3 class="xs muted" style="letter-spacing:.2em">天道傳書 · 全服發放</h3>
        <p class="xs muted">發給目前全服所有玩家；離線玩家下次登入時自動入帳。</p>
        <label class="xs">靈石數量（可留空）<input id="gmBroadcastStones" class="exchange-input" type="number" min="0" max="1000000000" placeholder="0" /></label>
        <label class="xs">道具（可留空）<select id="gmBroadcastItem" class="exchange-input"><option value="">— 不送道具 —</option>${opts}</select></label>
        <label class="xs">道具數量<input id="gmBroadcastQty" class="exchange-input" type="number" min="1" max="99999" value="1" /></label>
        <label class="xs">傳書備註<input id="gmBroadcastMsg" class="exchange-input" maxlength="60" placeholder="選填" autocomplete="off" /></label>
        <button type="button" class="small-btn" data-gm-broadcast>全服發放</button>
      </div>${renderGMRename()}${renderGMResetPw()}${renderGMChat()}${renderGMReports()}`
  }
  async function sendGM() {
    const target = $('gmTarget').value.trim(), stones = Math.floor(Number($('gmStones').value) || 0)
    const item = $('gmItem').value, qty = Math.floor(Number($('gmQty').value) || 1), text = $('gmMsg').value.trim()
    if (!target) return addLog('請輸入玩家道號', 'danger')
    if (stones <= 0 && !item) return addLog('請至少填寫靈石數量或選擇道具', 'danger')
    const parts = []
    if (stones > 0) parts.push(`${stones} 靈石`)
    if (item) parts.push(`${(ITEMS[item] || {}).name || item} × ${qty}`)
    if (!await panelConfirm(`確定發送給「${target}」？\n${parts.join('、')}${text ? `\n備註：${text}` : ''}`)) return
    const r = await api('gm/send', { target, stones: Math.max(0, stones), item, qty, text })
    if (!r.ok) return addLog(r.error || '發送失敗', 'danger')
    addLog(`已發送給「${r.to}」：${parts.join('、')}（${r.online ? '對方在線，已即時送達' : '對方離線，下次登入入帳'}）`, 'gold')
    $('gmStones').value = ''; $('gmItem').value = ''; $('gmQty').value = '1'; $('gmMsg').value = ''
  }
  async function sendGMBroadcast() {
    const stones = Math.floor(Number($('gmBroadcastStones').value) || 0)
    const item = $('gmBroadcastItem').value, qty = Math.floor(Number($('gmBroadcastQty').value) || 1), text = $('gmBroadcastMsg').value.trim()
    if (stones <= 0 && !item) return addLog('請至少填寫靈石數量或選擇道具', 'danger')
    const parts = []
    if (stones > 0) parts.push(`${stones} 靈石`)
    if (item) parts.push(`${(ITEMS[item] || {}).name || item} × ${qty}`)
    if (!await panelConfirm(`確定發放給全服所有玩家？\n${parts.join('、')}${text ? `\n備註：${text}` : ''}`)) return
    const r = await api('gm/broadcast', { stones: Math.max(0, stones), item, qty, text })
    if (!r.ok) return addLog(r.error || '全服發放失敗', 'danger')
    addLog(`已全服發放：${parts.join('、')}（共 ${r.count} 人，其中 ${r.online} 人在線已即時送達）`, 'gold')
    $('gmBroadcastStones').value = ''; $('gmBroadcastItem').value = ''; $('gmBroadcastQty').value = '1'; $('gmBroadcastMsg').value = ''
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
        <span style="min-width:8em"><b>${esc(x.name)}</b> <span class="xs muted">${REALMS[x.realm] || ''}期 ${x.layer} 層${x.online ? '・在線' : ''}${x.created ? '・' + new Date(x.created).toLocaleDateString('zh-TW') + ' 建立' : ''}</span></span>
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
        <div class="row xs"><span><span class="bold" style="font-size:12px">${esc(m.from)}</span>${m.to ? ` <span style="color:var(--primary)">→ ${esc(m.to)}（密語）</span>` : ''}</span><span class="muted">${fmt(m.t)}</span></div>
        <p class="xs" style="margin-top:4px;line-height:1.6;word-break:break-all">${esc(m.text)}</p>
        ${m.raw ? `<p class="xs" style="margin-top:2px;color:var(--destructive);word-break:break-all">原文：${esc(m.raw)}</p>` : ''}
        <div class="actions" style="justify-content:flex-start;margin-top:4px"><button type="button" class="small-btn" data-mute-fill="${esc(m.from)}">帶入禁言</button></div>
      </div>`).join('')
    const mutes = (state.gmMutes || []).map((x) => `<li class="row xs"><span>${esc(x.name)}　<span class="muted">剩餘 ${x.left >= 525600 ? '永久' : x.left + ' 分鐘'}</span></span><button type="button" class="small-btn" data-mute-lift="${esc(x.name)}">解除</button></li>`).join('') || '<li class="xs muted">目前沒有人被禁言。</li>'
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
    const top = (b.top || []).map((t, i) => `<li class="row xs"><span>${i + 1}. ${esc(t.name)}</span><span class="num muted">${t.dmg.toLocaleString()}</span></li>`).join('') || '<li class="xs muted">尚無人出手</li>'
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
  async function challengePlayer(name) {
    const r = await api('pvp', { target: name })
    if (!r.ok) { addLog(r.error, 'danger'); return }
    applyServerState(r.state); render()
    addLog(r.win ? `你與「${name}」切磋，獲勝！` : `你與「${name}」切磋，惜敗。`, r.win ? 'success' : 'danger')
  }

  function renderNetAuction() {
    const me = (net.name || '').toLowerCase()
    const cards = net.auctions.map((a) => {
      const def = ITEMS[a.item]; if (!def) return ''
      const mineSell = a.seller.toLowerCase() === me, lead = a.bidder && a.bidder.toLowerCase() === me
      
      // 計算四種百分比的新出價金額 (10%, 30%, 50%, 100%)
      const basePrice = a.bidder ? a.current : a.start;
      const bid10 = basePrice + Math.ceil(basePrice * 0.1);
      const bid30 = basePrice + Math.ceil(basePrice * 0.3);
      const bid50 = basePrice + Math.ceil(basePrice * 0.5);
      const bid100 = basePrice + Math.ceil(basePrice * 1.0);
      return `
        <li class="card">
          <div class="row" style="align-items:flex-start">
            <div class="cluster"><div class="item-icon">${itemArt(a.item)}</div>
              <div class="col"><span class="bold">${gearName(a.item)} <span class="xs muted">× ${a.qty}</span></span>
              <span class="xs muted">賣家：${esc(a.seller)}${mineSell ? '（你）' : ''} · ${a.bidder ? `最高：${lead ? '你' : esc(a.bidder)}` : '尚無人出價'}</span></div></div>
            <span class="xs muted num" style="white-space:nowrap">剩餘 <span data-ends="${a.endsAt}"></span>s</span>
          </div>
          <div style="margin-top:6px">${itemInfo(a.item)}</div>
          <div class="row" style="margin-top:8px">
            <span class="xs muted">目前 <span class="bold num" style="color:var(--accent)">${a.current}</span> 靈石${a.qty > 1 ? `（每件約 ${Math.round(a.current / a.qty)}）` : ''}</span>
          </div>
          <div class="actions" style="justify-content:flex-start; margin-top:8px; gap:4px; flex-wrap:wrap;">
            <button type="button" class="small-btn" data-net-bid-rate="${a.id}" data-rate="0.1" ${mineSell || lead ? 'disabled' : ''}>+10% (${bid10})</button>
            <button type="button" class="small-btn" data-net-bid-rate="${a.id}" data-rate="0.3" ${mineSell || lead ? 'disabled' : ''}>+30% (${bid30})</button>
            <button type="button" class="small-btn" data-net-bid-rate="${a.id}" data-rate="0.5" ${mineSell || lead ? 'disabled' : ''}>+50% (${bid50})</button>
            <button type="button" class="small-btn" data-net-bid-rate="${a.id}" data-rate="1.0" ${mineSell || lead ? 'disabled' : ''}>+100% (${bid100})</button>
          </div>
        </li>`
    }).join('') || '<li class="xs muted">目前沒有拍賣品，成為第一個上架的人吧。</li>'
    const eligible = Object.entries(state.inventory).filter(([id, q]) => q > 0 && !SHOP_ITEMS.includes(id) && ITEMS[id])
    const options = eligible.length ? eligible.map(([id, q]) => `<option class="grade${ITEMS[id].quality || 0}" value="${id}">${esc(ITEMS[id].name)}（持有 ${q}）</option>`).join('') : '<option value="">（目前沒有可上架的物品）</option>'
    return `
      <h3 class="panel-title" style="font-size:12px;margin-bottom:8px">全服拍賣</h3>
      <ul class="stack" style="margin-bottom:18px">${cards}</ul>
      <div class="card">
        <h3 class="xs muted" style="letter-spacing:.2em;margin-bottom:10px">上架我的物品（可選數量，價格為每件單價，最多同時 5 件）</h3>
        <div class="row" style="gap:8px;flex-wrap:wrap">
          <select id="listItemSelect" class="exchange-input" style="flex:2;min-width:140px">${options}</select>
          <input id="listQty" class="exchange-input" type="number" min="1" step="1" value="1" placeholder="數量" style="flex:0 0 70px;min-width:60px" aria-label="上架數量" />
          <input id="listPrice" class="exchange-input" type="number" min="1" placeholder="每件起標靈石" style="flex:1;min-width:100px" aria-label="每件起標價格" />
          <button type="button" class="small-btn" data-net-list>上架</button>
        </div>
        <div id="listSuggest" class="xs" style="margin-top:10px;line-height:1.7"></div>
      </div>`
  }
  /* 拍賣建議售價（每件單價）
   *   參考一：全服目前同款拍賣品的每件單價平均（有市場行情時優先採用）
   *   參考二：道具基準價 ITEMS.sell；NPC 上架價約為其 0.8～1.6 倍，所以建議區間取 0.8～1.6 倍，推薦 1.2 倍
   *   起標價太高會流拍，太低會吃虧：推薦價 = 行情均價（或 1.2 倍基準價），保守價 = 0.8 倍、搶手價 = 1.6 倍 */
  function suggestPrice(id) {
    const def = ITEMS[id]; if (!def) return null
    const base = def.sell
    const same = (net.auctions || []).filter((a) => a.item === id && a.qty > 0)
    const market = same.length ? Math.round(same.reduce((s, a) => s + a.current / a.qty, 0) / same.length) : 0
    const rec = Math.max(1, market || Math.round(base * 1.4))
    return { base, market, count: same.length, low: Math.max(1, Math.round(base * 1.1)), rec, high: Math.max(rec, Math.round(base * 1.8)) }
  }
  function updateListSuggest(fill) {
    const box = $('listSuggest'); if (!box) return
    const sel = $('listItemSelect'), id = sel && sel.value
    const s = id && suggestPrice(id)
    if (!s) { box.innerHTML = ''; return }
    const qty = Math.max(1, Math.floor(Number($('listQty') && $('listQty').value) || 1))
    const price = Math.floor(Number($('listPrice') && $('listPrice').value) || 0)
    if (fill && $('listPrice')) $('listPrice').value = s.rec
    const cur = fill ? s.rec : price
    const verdict = !cur ? '' : cur < s.low ? '<span style="color:var(--destructive)">低於建議區間，可能賣虧</span>' : cur > s.high ? '<span style="color:var(--destructive)">高於建議區間，容易流拍</span>' : '<span style="color:var(--primary)">在合理區間內</span>'
    box.innerHTML = `
      <div class="muted">基準價 ${s.base} 靈石／件${s.count ? `　全服同款 ${s.count} 筆，行情均價約 ${s.market}` : '　目前全服無同款行情'}</div>
      <div>建議每件 <span class="bold num" style="color:var(--accent)">${s.rec}</span> 靈石（合理區間 ${s.low}～${s.high}）　${cur ? `${verdict}　` : ''}<button type="button" class="small-btn" data-suggest-apply>套用建議價</button></div>
      <div class="muted">${qty} 件起標總價：${(cur * qty).toLocaleString()} 靈石</div>`
  }
  function tickTimers() {
    document.querySelectorAll('[data-ends]').forEach((el) => { el.textContent = Math.max(0, Math.ceil((Number(el.dataset.ends) - serverNow()) / 1000)) })
    document.querySelectorAll('[data-respawn]').forEach((el) => { el.textContent = Math.max(0, Math.ceil((Number(el.dataset.respawn) - serverNow()) / 1000)) + 's' })
  }

  /* 存檔：進度存於伺服器（Supabase），這裡只負責同步 */

  // 舊存檔沒有靈寵欄位、或資料不完整時補齊


// 【小秘境】入口提示、確認視窗、副本狀態列、通關視窗
const mijingUI = (() => {
  const M = R.MIJING, minutes = Math.round(M.timeLimit / 60)
  const inside = () => /^mj\d/.test(town.curMap)   // 副本地圖 id 為 'mj' + 流水號
  let gate = null, dialog = null, busy = false

  /* ---------- 入口提示：放進 #townPrompt，沿用剝皮／交談提示的位置、樣式與手機觸控 ---------- */
  const btn = document.createElement('button')
  btn.type = 'button'
  btn.id = 'mijingBtn'
  btn.className = 'btn btn-primary'
  btn.onclick = () => { btn.blur(); openConfirm() }
  let watched = null
  function syncPrompt() {
    const host = town.wrap?.querySelector('#townPrompt')
    if (!host) return
    if (watched !== host) {
      watched = host
      new MutationObserver(syncPrompt).observe(host, { childList: true })   // 操作部重畫提示時補回按鈕
    }
    if (!gate) return btn.remove()
    // 互動鍵被其他提示占用時，這顆按鈕只能點，不標示按鍵
    const label = I18N.t(`進入小秘境「${gate.name}」${townPhone() || town.near ? '' : `（${keyLabel('e')}）`}`)
    if (btn.textContent !== label) btn.textContent = label
    if (btn.parentNode !== host) host.append(btn)
  }
  // 操作部在靠近／離開入口時呼叫：info 為 deco.mijing 或 null
  window.mijingNear = (info) => {
    gate = info || null
    if (!gate && dialog?.dataset.kind === 'enter') dialog.close()
    syncPrompt()
  }
  window.addEventListener('settingschange', ({ detail }) => { if (detail.key.startsWith('ctl.')) syncPrompt() })
  // 與交談共用「互動」按鍵（KEY_ACTIONS 的 interact，預設 E）
  window.addEventListener('keydown', (e) => {
    if (keyCommand(e.key) !== 'e' || e.repeat || e.defaultPrevented || e.ctrlKey || e.altKey || e.metaKey) return
    if (!gate || town.near || state.nav !== 'town' || state.townPanel || wm.open || townTyping() || townStoryOpen()) return
    if (document.querySelector('dialog[open],#help-modal:not([hidden]),#lookWin')) return
    e.preventDefault()
    openConfirm()
  })

  /* ---------- 視窗 ---------- */
  function show(kind, title, body, buttons) {
    dialog?.close()
    const box = dialog = document.createElement('dialog')
    box.id = 'mijingDialog'
    box.className = 'wood'
    box.dataset.kind = kind
    box.setAttribute('aria-labelledby', 'mijingTitle')
    // 焦點放在標題：戰鬥中按住空白鍵時才不會誤按按鈕
    box.innerHTML = `<h2 id="mijingTitle" tabindex="-1" autofocus>${esc(title)}</h2>${body}<form method="dialog" class="actions">${buttons}</form>`
    box.addEventListener('keydown', (e) => e.stopPropagation())
    box.onclose = () => {
      box.remove()
      if (dialog === box) dialog = null
    }
    document.body.appendChild(box)
    resetTownTouches()
    box.showModal()
    return box
  }

  function openConfirm() {
    if (!gate || busy) return
    const left = R.mijingLeft(state, serverNow()), party = window.partyState
    const reason = party && !partyLeads() ? '只有隊長能開啟小秘境，請等隊長帶你進入。' : left <= 0 ? '今天的次數已用完，明天再來。' : ''
    const box = show('enter', gate.name, `
      <p>共 ${M.waves.length} 波妖獸，最後是守關 BOSS。限時 ${minutes} 分鐘，通關後每人可開一次寶箱。</p>
      <p>今日剩餘次數 <b>${left}/${M.daily}</b></p>
      ${party ? `<p>隊長帶附近 ${R.PARTY.range} 格內的隊友一起進入，每人都會扣次數。</p>` : ''}
      <p>組隊時隊友要按「同意」才會一起進入；境界太低（低於該圈境界一級）不能進入。</p>
      <p class="mijingWarn" role="alert">${reason}</p>`,
      `<button type="button" class="btn-gold" ${reason ? 'disabled' : ''}>進入</button><button value="cancel">取消</button>`)
    box.querySelector('.btn-gold').onclick = () => enter(box)
  }
  async function enter(box) {
    if (busy) return
    const go = box.querySelector('.btn-gold')
    busy = go.disabled = true
    answers = null
    roReset()   // 停下移動與攻擊，避免等待時走離入口
    if (town.nav) town.nav.auto = false
    try {
      const r = await api('mijing/enter', {})
      if (r.ok && r.waiting) {
        box.close()
        if (!inside()) showWait(r.until)   // 開門的傳送可能比這個回應早到
      } else if (r.ok) {
        box.close()
        window.applyWarp?.(r)
      } else {
        const error = r.error || '無法進入小秘境。'
        addLog(error, 'danger')
        box.querySelector('.mijingWarn').textContent = error
      }
    } finally { busy = go.disabled = false }
  }

  /* ---------- 組隊：邀請隊友、等待回覆 ---------- */
  let answers = null   // 最近一次 mijingWait：{ names: 已同意, declined: 已拒絕 }
  // 更新視窗裡的 .mijingCount；時間到自動關閉
  function countdown(box, until) {
    const end = Number(until) || serverNow() + 15000
    const tick = () => {
      if (!box.open) return clearInterval(timer)
      const sec = Math.ceil((end - serverNow()) / 1000)
      if (sec <= 0) { clearInterval(timer); return box.close() }
      const el = box.querySelector('.mijingCount')
      if (el.textContent !== String(sec)) el.textContent = sec
    }
    const timer = setInterval(tick, 250)
    tick()
  }
  // 隊友：收到隊長的邀請。逾時由伺服器視同拒絕，不用回覆
  function ask(d) {
    if (!d) return
    const left = Number.isFinite(d.left) ? d.left : R.mijingLeft(state, serverNow())
    const box = show('ask', '小秘境邀請', `
      <p>隊長「${esc(d.leader)}」邀請你一起進入小秘境「${esc(d.name)}」，會用掉 1 次（今日剩 ${left} 次）</p>
      <p class="mijingState"><b class="mijingCount"></b> 秒後自動關閉（視同拒絕）</p>
      <p class="mijingWarn" role="alert"></p>`,
      '<button type="button" class="btn-gold">同意</button><button type="button">拒絕</button>')
    const [yes, no] = box.querySelectorAll('.actions button')
    let replied = false
    const refuse = () => {
      if (replied) return
      replied = true
      api('mijing/answer', { accept: false })
    }
    no.onclick = () => { refuse(); box.close() }
    box.addEventListener('cancel', refuse)   // Esc 或手機返回鍵
    yes.onclick = async () => {
      replied = yes.disabled = no.disabled = true
      const r = await api('mijing/answer', { accept: true })
      if (r.ok) {
        if (!box.open) return
        box.querySelector('.mijingState').innerHTML = '已同意，等待隊伍進入…（<b class="mijingCount"></b> 秒）'
        box.querySelector('.actions').hidden = true
        return
      }
      const error = r.error || '回覆失敗，請再試一次。'
      addLog(error, 'danger')
      box.querySelector('.mijingWarn').textContent = error
      replied = yes.disabled = no.disabled = false
    }
    countdown(box, d.until)
  }
  // 隊長：等待隊友回覆。隱藏視窗不會取消邀請
  function showWait(until) {
    const box = show('wait', '等待隊友回覆', `
      <p>等待隊友回覆…（<b class="mijingCount"></b> 秒）</p>
      <div class="mijingAnswers" aria-live="polite"></div>`,
      '<button value="hide">隱藏視窗</button>')
    paintAnswers()
    countdown(box, until)
  }
  function paintAnswers() {
    if (dialog?.dataset.kind !== 'wait') return
    const list = (names) => names?.length ? names.map(rawText).join('、') : '無'
    dialog.querySelector('.mijingAnswers').innerHTML = `<p>已同意：${list(answers?.names)}</p><p>已拒絕：${list(answers?.declined)}</p>`
  }
  function wait(d) {
    answers = d
    paintAnswers()
  }
  // 收到傳送：收掉邀請與等待視窗（通關視窗要留著）
  function warped() {
    if (['ask', 'wait'].includes(dialog?.dataset.kind)) dialog.close()
  }

  /* ---------- 副本狀態列 ---------- */
  const bar = document.createElement('div')
  bar.id = 'mijingBar'
  bar.hidden = true
  bar.setAttribute('role', 'timer')
  let info = null, wasInside = false
  function status(d) {
    info = d
    paint()
  }
  function paint() {
    // 只在「離開副本」時清除：第一波通知可能比換地圖的回應早到
    const now = inside()
    if (!now && wasInside) info = null
    wasInside = now
    bar.hidden = !info || !now
    if (bar.hidden) return
    const w = town.wrap
    if (!w) return
    if (bar.parentNode !== w) w.append(bar)
    const left = Math.max(0, Math.ceil((info.end - serverNow()) / 1000))
    const wave = info.wave > M.waves.length ? '守關 BOSS' : `第 ${info.wave} 波`
    const parts = info.done ? [info.name, info.done] :
      [info.name, wave, `剩餘 ${info.left} 隻`, `倒數 ${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`]
    const text = parts.map((t) => I18N.t(t)).join('　')   // 畫面上的文字已翻譯，要用譯文比較
    if (bar.textContent !== text) bar.innerHTML = parts.map((t) => `<span>${esc(t)}</span>`).join('　')
    bar.classList.toggle('urgent', !info.done && left <= 60)
    // 窄螢幕上方放不下，移到左上各框的下面
    let top = ''
    if (!townPhone() && innerWidth <= 900) {
      const bottoms = ['#orpgStatus', '#storyBar', '#partyFrames'].map((id) => w.querySelector(id)?.getBoundingClientRect().bottom || 0)
      top = Math.round(Math.max(...bottoms) + 6) + 'px'
    }
    if (bar.style.top !== top) bar.style.top = top
  }
  setInterval(paint, 250)

  /* ---------- 結束 ---------- */
  function done(d) {
    const name = info?.name || '小秘境'
    if (info) info.done = d.win ? '已通關' : '時間到'
    let body = '<p>時間到，未能通關。</p>'
    if (d.win && d.idle) {
      const text = '秘境通關！但你出手太少（低於全隊傷害 5%），沒有獲得寶箱。'
      body = `<p>${text}</p>`
      showResult({ state: d.state, logs: [[text, 'normal']] })
    } else if (d.win) {
      const { stones = 0, items = [], jade = 0 } = d.reward || {}
      const rows = []
      if (stones) rows.push(['<span class="mijingIcon" aria-hidden="true">💎</span>', '靈石', stones])
      for (const { item, qty } of items) if (R.ITEMS[item]) rows.push([itemArt(item), R.ITEMS[item].name, qty])
      if (jade) rows.push(['<span class="mijingIcon" aria-hidden="true">🔮</span>', '仙玉', jade])
      body = `<p>「${esc(name)}」寶箱獎勵</p><ul class="mijingLoot">${rows.map(([icon, label, n]) => `<li>${icon}<span>${esc(label)}</span><b>× ${Number(n).toLocaleString()}</b></li>`).join('')}</ul>`
      showResult({ state: d.state, logs: [[`小秘境「${name}」通關，獲得 ${rows.map(([, label, n]) => `${label} ×${n}`).join('、')}。`, 'gold']] })
    }
    if (R.skillV2() && d.logs?.length) {
      for (const [text, tone] of d.logs) addLog(text, tone)
      body += `<ul>${d.logs.map(([text]) => `<li>${esc(text)}</li>`).join('')}</ul>`
    }
    const ended = info
    paint()
    show('done', d.win ? '秘境通關' : '秘境結束', body, '<button value="ok" class="btn-gold">確定</button>')
      .addEventListener('close', () => {
        if (info === ended) info = null
        paint()
      })
  }

  return { status, done, ask, wait, warped }
})()

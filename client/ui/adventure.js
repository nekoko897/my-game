// 非模態視窗，保留戰鬥操作。定時檢查也涵蓋登入讀檔與一般同步。
const adventureUI = (() => {
  const box = document.createElement('section')
  box.id = 'advWindow'
  box.hidden = true
  box.setAttribute('role', 'dialog')
  box.setAttribute('aria-label', '奇遇')
  const mini = document.createElement('button')
  mini.id = 'advMini'
  mini.hidden = true
  mini.textContent = '❗奇遇'
  document.body.append(box, mini)
  let active, finished, busy = false, result = false
  const key = p => p && [p.id, p.ring, p.at, p.exp].join('/')
  function fold(small) {
    box.hidden = small
    mini.hidden = !small
  }
  mini.onclick = () => { update(); if (active) fold(false) }
  function close() {
    finished = key(active)
    active = null
    result = false
    box.hidden = mini.hidden = true
  }
  function costOf(i) {
    // 規則整理過的 pending 沒有 choices，改由事件表換算圈數倍率與道具代稱
    const p = state.adv?.pending
    const choice = p && R.ADV_EVENTS?.find(e => e.id === p.id)?.choices?.[i]
    const { stones, item } = p?.choices?.[i]?.cost || (R.advCost && choice ? R.advCost(choice, p.ring) : null) || {}
    const parts = []
    if (stones) parts.push('花費 ' + stones + ' 靈石')
    if (item) parts.push('消耗 ' + (item.name || R.ITEMS?.[item.id]?.name || item.id) + ' ×' + (item.n || 1))
    const short = (state.stones || 0) < (stones || 0) || !!item && (state.inventory?.[item.id] || 0) < (item.n || 1)
    return { short, text: parts.join('、') + (short ? '（不足）' : '') }
  }
  function update() {
    if (busy || result) return
    const p = state.adv?.pending
    const now = serverNow()
    if (active && active.exp <= now) {
      close()
      addLog('奇遇消散了')
    }
    if (active && key(active) !== key(p)) close()
    if (!p || p.exp <= now || key(p) === finished) return
    const event = R.ADV_EVENTS?.find(e => e.id === p.id)
    if (!event) return
    if (!active) {
      active = p
      box.innerHTML = '<header><strong></strong><time></time><button>縮小</button></header><article></article><footer></footer>'
      box.querySelector('strong').textContent = '奇遇・' + event.title
      box.querySelector('article').textContent = event.text
      box.querySelector('button').onclick = () => fold(true)
      const footer = box.querySelector('footer')
      event.choices.forEach((c, i) => {
        const b = document.createElement('button')
        b.onclick = () => submit(i, c)
        footer.append(b)
      })
      const leave = document.createElement('button')
      leave.textContent = '暫且離開'
      leave.onclick = () => submit()
      footer.append(leave)
      box.scrollTop = 0
      fold(false)
    }
    box.querySelector('time').textContent = Math.ceil((p.exp - now) / 1000) + ' 秒'
    const buttons = box.querySelectorAll('footer button')
    event.choices.forEach((c, i) => {
      const { short, text } = costOf(i)
      const label = I18N.t(c.label + (text ? '　' + text : ''))
      if (buttons[i].textContent !== label) buttons[i].textContent = label
      buttons[i].disabled = short
    })
  }
  async function submit(choice, option) {
    // 奇遇已不存在就只刷新畫面，不計算花費
    if (!state.adv?.pending) return update()
    if (busy || result || !active || key(active) !== key(state.adv?.pending) ||
        active.exp <= serverNow() || (option && costOf(choice).short)) return update()
    busy = true
    const footer = box.querySelector('footer')
    footer.querySelectorAll('button').forEach(b => { b.disabled = true })
    try {
      const r = option ? await act('advChoose', { choice }) : await act('advDismiss', {})
      if (!r || r.ok === false || r.error) return
      if (!option) return close()
      result = true
      box.querySelector('time').remove()
      const article = box.querySelector('article')
      article.replaceChildren()
      for (const [text, tone] of r.logs?.length ? r.logs : [['奇遇已結束']]) {
        const line = document.createElement('div')
        line.className = ['danger', 'bad', 'red', 'error'].includes(tone) ? 'loss' : 'gain'
        line.textContent = text
        article.append(line)
      }
      footer.innerHTML = '<button>確定</button>'
      footer.firstChild.onclick = () => { close(); update() }
      box.scrollTop = 0
    } finally {
      busy = false
      footer.lastChild.disabled = false
      update()
    }
  }
  setInterval(update, 250)
  return update
})()

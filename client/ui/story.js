const storyUI = (() => {
  let book, active, pending = false, lastVisit, destination, folded = false
  try { folded = localStorage.getItem('storyFold') === '1' } catch {}
  const delays = [2000, 5000, 10000]
  let loading = false, retryTimer, failures = 0
  async function loadBook() {
    if (book || loading) return
    // 恢復連線時取消原本的排程，避免重複請求。
    clearTimeout(retryTimer)
    loading = true
    try {
      const response = await fetch('./content/story-main-1.json')
      const data = response.ok && await response.json()
      if (Array.isArray(data?.quests) && data.quests.length) book = data
    } catch {
      // 網路中斷與解析失敗都沿用下方的重試排程。
    } finally {
      loading = false
    }
    if (!book) {
      retryTimer = setTimeout(loadBook, delays[failures++] ?? 30000)
      return
    }
    window.removeEventListener('online', loadBook)
    // 任務列與 NPC 標記每 250 毫秒會透過 current() 讀取最新劇情。
  }
  window.addEventListener('online', loadBook)
  loadBook()

  function current() {
    if (!book) return
    const s = state.story, q = s && GameRules.STORY?.[s.i]
    const copy = q && book.quests.find(c => c.id === q.id)
    if (!copy) return
    const qty = q.goal.qty || 1
    return { s, q, copy, qty, ready: s.on && s.n >= qty }
  }
  function mark(id) {
    const c = current()
    if (!c) return null
    const { s, q, ready } = c
    if (!s.on) return id === q.giver ? 'new' : null
    if (ready && id === q.turnIn) return 'ready'
    if (ready && q.turnIn === 'cave') return null
    return id === q.giver || id === q.turnIn ? 'doing' : null
  }
  const npcById = id => town.townMap?.npcs?.find(n => n.id === id) || town.map?.npcs?.find(n => n.id === id)
  const name = id => id === 'player' ? pname() : npcById(id)?.name || GameRules.STORY_NPCS?.[id] || id
  const fill = str => String(str || '').replaceAll('{name}', () => pname())
  function rewards(reward) {
    const r = reward || {}
    const parts = []
    if (r.cave) parts.push(state.cave ? '靈石 ×' + (r.caveAlt ?? 3000) + '（已有洞府）' : '洞府一座')
    for (const [key, label] of [['xp','修為'], ['stones','靈石'], ['contribution','宗門貢獻']]) {
      if (r[key]) parts.push(label + ' +' + r[key])
    }
    for (const [id, n] of Object.entries(r.items || {})) parts.push((ITEMS[id]?.name || id) + ' ×' + n)
    return parts.length ? '獎勵　' + parts.join('、') : ''
  }

  const box = document.createElement('dialog')
  box.id = 'storyDialog'
  box.setAttribute('role','dialog')
  box.setAttribute('aria-labelledby','storySpeaker')
  box.setAttribute('aria-describedby','storyText')
  box.innerHTML = '<canvas width="96" height="96" aria-hidden="true"></canvas><strong id="storySpeaker"></strong><div id="storyText" aria-live="polite"></div><div role="alert"></div><footer><button type="button"></button><button type="button"></button></footer>'
  const [face, speaker, body, error, footer] = box.children
  const [primary, secondary] = footer.children
  let atlas
  function portrait(who) {
    face.hidden = true
    const ctx = face.getContext('2d')
    ctx.clearRect(0,0,96,96)
    ctx.imageSmoothingEnabled = false
    if (who === 'player') {
      const src = town.wrap?.querySelector('#orpgStatus canvas,#phFace canvas')
      if (!src) return
      ctx.drawImage(src,0,0,96,96)
    } else {
      const art = townNpcArt.get(who)
      if (art?.col == null) return
      if (!townImgs[art.key] && !atlas) {
        atlas = new Image()
        atlas.onload = () => { if (active) portrait(active.lines[active.index]?.who) }
        atlas.src = './img/characters/' + art.key + '.png'
      }
      const img = townImgs[art.key] || atlas
      if (!img.naturalWidth) return
      ctx.drawImage(img,art.col * art.w,art.h - art.height,art.w,art.w,0,0,96,96)
    }
    face.hidden = false
  }
  function close() {
    if (active?.retry != null) {
      clearTimeout(active.retry)
      pending = false
    }
    active = null
    box.close()
  }
  function panel(npc) {
    close()
    if (npc.panel === 'character') return showEquipPanel('attr', npc)
    if (npc.tab) state.caveTab = npc.tab
    if (town.big) { state.townPanel = npc.panel; town.panelNpc = npc }
    else { state.lastNav = state.nav; state.nav = npc.panel; renderNav() }
    renderInfo()
  }
  function valid(a) {
    return isOnline() && net.up !== false && !state.battle && state.hp > 0 &&
      state.nav === 'town' && town.curMap === a.map && town.target == null &&
      !town.casting && !town.pending
  }
  function watch(a) {
    if (active !== a) return
    if (!valid(a) || (a.retry != null && !canSubmit(a))) return close()
    requestAnimationFrame(() => watch(a))
  }
  function draw() {
    const { lines, index, kind, npc, copy, q } = active
    const line = lines[index]
    const doing = kind === 'doing', end = kind === 'outro'
    const summary = !line && !doing && !end
    speaker.textContent = fill(line?.title || (line?.who ? name(line.who) : copy.name))
    portrait(line?.who)
    const text = [line?.text || copy.brief]
    if (summary) {
      const reward = rewards(q.reward)
      if (reward) text.push(reward)
      if (kind === 'ready' && q.reward?.xp && state.xp >= required()) text.push('修為已滿，先突破再領比較划算')
    }
    body.textContent = text.map(fill).join('\n')
    error.textContent = ''
    primary.textContent = doing ? '開啟' + npc.name : end ? '關閉' : !summary ? '下一句' : kind === 'new' ? '接下任務' : '領取'
    secondary.hidden = end
    secondary.textContent = summary && kind === 'ready' && npc.id === 'cave' ? '開啟洞府面板' : summary || doing ? '關閉' : '略過'
    primary.disabled = false
    if (!box.open) box.showModal()
    primary.focus({ preventScroll:true })
    box.scrollTop = 0
  }
  function start(a) {
    roReset()
    town.keys = {}
    town.pad = {}
    if (town.nav) town.nav.auto = false
    destination = null
    if (!box.isConnected) document.body.append(box)
    active = { ...a, index:0, map:town.curMap }
    draw()
    watch(active)
  }
  function talk(npc) {
    const kind = mark(npc.id)
    if (!kind) return false
    if (active) return true
    const c = current(), { q, s, copy } = c
    if (!valid({map:town.curMap}) || (kind === 'doing' && !c.ready && q.goal.type === 'visitPanel' && q.goal.panel === npc.panel)) return false
    const lines = []
    if (kind === 'new' && !s.i) lines.push({ title:book.title, text:book.intro })
    if (kind === 'doing') lines.push(copy.dialogDoing[0])
    else lines.push(...(kind === 'new' ? copy.dialogStart : copy.dialogEnd))
    start({ ...c, npc, kind, lines })
    return true
  }
  function canSubmit(a) {
    return mark(a.npc.id) === a.kind && current()?.q.id === a.q.id
  }
  async function submit(a, retries = 0) {
    if (pending || !canSubmit(a)) return close()
    pending = true
    primary.disabled = true
    const accept = a.kind === 'new'
    let r
    try { r = await act(accept ? 'storyAccept' : 'storyClaim', { id:a.q.id }) }
    catch { r = null }
    finally { pending = false }
    if (active !== a) return
    if (!valid(a)) return close()
    // 限流期間保持按鈕停用，關閉對話時一併取消等待。
    if (!r?.ok && r?.error === '操作太快') {
      if (!canSubmit(a)) return close()
      if (retries < 3) {
        pending = true
        a.retry = setTimeout(() => {
          a.retry = null
          pending = false
          if (active !== a) return
          if (!valid(a)) return close()
          submit(a, retries + 1)
        }, 300)
        return
      }
      primary.disabled = false
      primary.focus()
      return
    }
    if (!r?.ok) {
      error.textContent = r?.error || '連線失敗，請稍後再試'
      primary.disabled = false
      primary.focus()
      return
    }
    if (accept) return panel(a.npc)
    close()
    const cave = a.q.id === 'main-1-12'
    const hint = '到洞府管事處可進入洞府'
    if (cave) {
      if (townPhone()) town.updateTasks?.()
      else if (town.wrap) update()
    }
    if (state.story.i === GameRules.STORY.length) {
      const text = cave ? [book.outro, hint, '洞府內有木樁可測傷害。'].filter(Boolean).join('\n') : book.outro
      start({ ...a, kind:'outro', lines:[{title:book.title,text}] })
    } else if (cave) {
      roTip(hint)
    } else if (mark(a.npc.id) === 'new') talk(a.npc)
  }
  function advance(button, skip) {
    const a = active
    if (!a || !valid(a)) return close()
    if (a.kind === 'outro') return close()
    if (skip && a.kind === 'ready' && a.npc.id === 'cave' && !a.lines[a.index] && !pending) return panel(a.npc)
    if (skip && (a.kind === 'doing' || !a.lines[a.index])) return close()
    if (pending) return
    if (a.kind === 'doing') { if (button) panel(a.npc); return }
    if (a.lines[a.index]) {
      a.index = skip ? a.lines.length : a.index + 1
      draw()
    } else if (button) submit(a)
  }
  box.onclick = e => {
    if (e.detail > 1 && (!active || !active.lines[active.index])) return
    advance(e.target === primary, e.target === secondary)
  }
  box.oncancel = e => { e.preventDefault(); close() }
  window.addEventListener('offline', () => { close(); cancelVisit() })
  // 對話結束後，仍攔住同一次長按產生的重複按鍵。
  const held = new Set()
  window.addEventListener('keyup', e => held.delete(e.key), true)
  window.addEventListener('blur', () => held.clear())
  window.addEventListener('keydown', e => {
    if (e.repeat && held.has(e.key)) {
      e.stopImmediatePropagation()
      e.preventDefault()
      return
    }
    if (!active) return
    e.stopImmediatePropagation()
    if (e.key === 'Tab') return
    held.add(e.key)
    e.preventDefault()
    if (e.repeat) return
    if (e.key === 'Escape') close()
    else if ([' ','Enter'].includes(e.key) || keyCommand(e.key) === 'e') advance(true, document.activeElement === secondary)
  }, true)

  let visiting = false
  function visitId() {
    const c = current(), panel = equipOpen() ? 'character' : c?.q.goal.panel === 'cave' ? infoView() : state.townPanel
    if (panel === 'cave') {
      const npc = npcById('cave')
      if (town.curMap !== 'town' || !npc || !town.me ||
          Math.hypot(town.me.x - npc.x, town.me.y - npc.y) > 3) return
    }
    if (c?.s.on && !c.ready && c.q.goal.type === 'visitPanel' &&
        panel === c.q.goal.panel && isOnline() && net.up !== false && navigator.onLine !== false) return c.q.id
  }
  function cancelVisit() {
    clearTimeout(lastVisit?.timer)
    lastVisit = null
  }
  function visit() {
    const id = visitId()
    if (lastVisit && lastVisit.id !== id) cancelVisit()
    if (id == null || lastVisit || visiting) return
    lastVisit = { id, panel:current().q.goal.panel, failures:0 }
    sendVisit(lastVisit)
  }
  async function sendVisit(job) {
    if (lastVisit !== job || visitId() !== job.id) return visit()
    visiting = true
    let r
    try { r = await act('storyVisit', { panel:job.panel }) }
    catch { r = null }
    finally { visiting = false }
    // 關閉後重開時先等舊請求結束，舊回應不計入新面板的失敗次數。
    if (lastVisit !== job || visitId() !== job.id) return visit()
    if (r?.ok) return
    if (++job.failures < 5) {
      job.timer = setTimeout(() => sendVisit(job), 400)
    } else {
      roTip(r?.error && r.error !== '操作太快' ? r.error : '任務進度未更新，請重新開啟面板')
    }
  }
  function row() {
    const c = current()
    if (!c) return ''
    const { s, q, copy, qty, ready } = c
    const status = !s.on ? '去找' + name(q.giver) : ready ? '回報' + name(q.turnIn) :
      q.goal.panel === 'cave' ? '找主城洞府管事開啟面板' : fill(copy.brief)
    const progress = s.on && !ready ? esc(s.n + '/' + qty) : ''
    return `<button type="button" class="storyRow"><b>主線・${esc(fill(copy.name))}</b><span><i>${esc(status)}</i>${progress}</span></button>`
  }
  function approach(id) {
    const npc = town.map?.npcs.find(n => n.id === id)
    if (!npc) return wmToggle(true)
    roReset()
    navClear()
    town.goalNpc = npc
  }
  async function navigate() {
    const c = current()
    if (!c) return
    const { s, q, ready } = c
    const panelNpc = q.goal.panel && town.townMap?.npcs.find(n => n.panel === q.goal.panel)
    const id = !s.on ? q.giver : ready ? q.turnIn : panelNpc?.id || q.goal.npc || q.goal.panel || q.giver
    let map = s.on && !ready && q.goal.map || 'town'
    destination = null
    if (s.on && !ready && q.goal.type === 'skillHit' && !q.goal.map) {
      if (town.map?.sectHome) return roTip('請先離開宗門駐地，到野外對妖獸施展功法，擊中三次即可')
      // 野外與試煉塔都能直接練習功法。
      if (town.map?.tower || (town.curMap !== 'town' && town.curMap !== 'cave')) {
        return roTip('對妖獸施展功法，擊中三次即可')
      }
      map = 'luoxiagu'
    }
    if (map === 'town' && town.curMap === map) return approach(id)
    if (!await wmLoad() || !wmCellOf(map)) return wmToggle(true)
    navSet(map,true)
    if (map === 'town') destination = id
  }
  let prev
  function update() {
    visit()
    if (destination && town.curMap === 'town') {
      const id = destination
      destination = null
      approach(id)
    } else if (!town.nav?.auto || town.nav.to !== 'town') destination = null
    if (townPhone()) return
    const status = town.wrap.querySelector('#orpgStatus')
    if (!status) return
    const main = row()
    let bar = status.querySelector('#storyBar')
    if (!main) { bar?.remove(); return }
    if (!bar) {
      bar = document.createElement('div')
      bar.id = 'storyBar'
      status.append(bar)
      bar.onclick = e => {
        if (e.target.closest('.storyRow')) return navigate()
        folded = !folded
        try { localStorage.setItem('storyFold', folded ? '1' : '0') } catch {}
        update()
        bar.firstElementChild.focus()
      }
    }
    const html = `<button aria-expanded="${!folded}" aria-label="切換主線任務">${folded ? '主線' : ''}</button>` + (folded ? '' : main)
    if (prev !== html || !bar.firstChild) { bar.innerHTML = html; prev = html }
  }
  return { mark, talk, row, navigate, visit, update }
})()
function storyMark(npcId) { return storyUI.mark(npcId) }
function storyTalk(npc) { return storyUI.talk(npc) }

// 常駐介面：狀態、選單、聊天、任務追蹤
  /* ---------- 【ORPG 介面】登入後直接進入主城全螢幕；HUD：左上狀態、左下聊天與日誌、下方快捷列、右側選單 ----------
   * 選單（也可用快捷鍵，以下為預設，玩家可在設定更改）：回城 B、突破 V、角色 C、背包 I、功法 K、靈寵 P、宗門 G、試煉塔 T、洞府 F、生活 L、圖鑑 N、地圖 M、世界 O、說明 H、設定；Enter 聊天，Esc 關閉視窗。
   * 交易所、秘境、魔蛟、宗門任務等仍要找主城裡的 NPC 交談。 */
  const ORPG = true
  const ORPG_MENU = [
    { id: 'core', label: '突破', key: 'v', icon: ICON('<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="4"/><path d="M12 3v2M12 19v2M3 12h2M19 12h2"/>') },
    { id: 'character', label: '角色', key: 'c' }, { id: 'bag', label: '背包', key: 'i' }, { id: 'techniques', label: '功法', key: 'k' },
    { id: 'pets', label: '靈寵', key: 'p' }, { id: 'sect', label: '宗門', key: 'g' }, { id: 'tower', label: '試煉塔', key: 't' },
    { id: 'cave', label: '洞府', key: 'f' }, { id: 'map', label: '地圖', key: 'm', icon: ICON('<path d="M9 4 3 6v14l6-2 6 2 6-2V4l-6 2-6-2z"/><path d="M9 4v14M15 6v14"/>') }, { id: 'world', label: '世界', key: 'o' }, { id: 'home', label: '回城', key: 'b', icon: ICON('<path d="M3 21h18"/><path d="M5 21V7l7-4 7 4v14"/><path d="M9 21v-6h6v6"/>') }, { id: 'report', label: '回報', key: '' },
    { id: 'help', label: '說明', key: 'h', icon: ICON('<circle cx="12" cy="12" r="10"/><path d="M9.1 9a3 3 0 0 1 5.8 1c0 2-3 3-3 3"/><path d="M12 17h.01"/>') },
    { id: 'gm', label: 'GM', key: '', gm: true },
    { id: 'life', label: '生活', key: 'l' },
    { id: 'codex', label: '圖鑑', key: 'n' },
    { id: 'party', label: '隊伍', key: '' },
    { id: 'auction', label: '拍賣場', key: '' },
    { id: 'settings', label: '設定', key: '', icon: ICON('<circle cx="12" cy="12" r="3"/><circle cx="12" cy="12" r="7"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9 7 7M17 17l2.1 2.1M4.9 19.1 7 17M17 7l2.1-2.1"/>') },
    { id: 'equip', label: '裝備', key: 'u', icon: ICON('<path d="M8 3l-6 4 2 5 3-1-1 10h12l-1-10 3 1 2-5-6-4-4 5zM8 3l8 10M7 15h10M7 18h10"/>') },
  ]
  const ORPG_KEYS = Object.fromEntries(ORPG_MENU.filter((m) => m.key).map((m) => [m.key, m.id]))
  const ORPG_HUD = `
    <div class="phoneSlot" id="phTL">
      <button type="button" id="phFace" aria-label="角色"></button>
      <section id="phStats"><header><b id="phName" translate="no"></b><strong class=gmBadge hidden>隱身中</strong><i class="casualIcon" role="img" title="休閒模式" aria-label="休閒模式" hidden>🍵</i><span id="phRealm"></span></header>
        <div class="meter" aria-label="氣血" style="--fill:#c03935"></div>
        <div class="meter" aria-label="靈力" style="--fill:#217bc3"></div>
        <div><i id="phXp"></i></div></section>
    </div>
    <div class="phoneSlot" id="phTR"><button type="button" id="phMap" aria-label="開啟區域地圖"><canvas width="192" height="192"></canvas><span></span></button></div>
    <div class="phoneSlot" id="phMenu"><button type="button" id="phToggle" aria-label="展開選單" aria-expanded="false" aria-controls="orpgMenu displayControls">☰</button></div>
    <div class="phoneSlot" id="phTask"></div>
    <div class="phoneSlot" id="phStick"><i></i></div>
    <div class="phoneSlot" id="phFight">
      <button type="button" id="phAttack" aria-label="普攻"></button>
      <button type="button" id="phPage" aria-label="切換快捷列">1-6</button>
      <button type="button" id="phSettings" aria-label="快捷列設定">⚙</button>
    </div>
    <dialog id="phEditor" aria-label="快捷列設定"></dialog>
    <div class="phoneSlot" id="phChat"></div><div class="phoneSlot" id="phTip" role="status"></div>
    <div id="orpgStatus" class="hud"><span class="portrait"><canvas width="96" height="96" aria-label="目前造型"></canvas></span><div class="nm" id="orpgName"><div class="nameRow"><span translate="no"></span><strong class=gmBadge hidden>隱身中</strong><i class="casualIcon" role="img" title="休閒模式" aria-label="休閒模式" hidden>🍵</i></div><span class="sectRow"></span></div><div id="orpgRealm"></div><div class="xpbar"><div id="orpgXp"></div></div><div id="orpgXpTxt" class="xs" style="opacity:.8"></div><div id="orpgWallet" class="xs" style="opacity:.85"></div></div>
    <div id="partyFrames" aria-label="隊友" hidden></div>
    <nav id="orpgMenu" class="hud" aria-label="選單"></nav>
    <div id="orpgChat" class="hud">
      <div class="chatTabs"></div><div class="chatFilters"></div>
      <ol id="orpgChatLog" aria-live="polite"></ol>
      <div id="chatError" role="alert"></div>
      <form id="orpgChatForm"><select aria-label="發言頻道"></select><input id="chatTo" placeholder="道號" aria-label="密語對象" hidden autocomplete="off">
      <input id="orpgChatInput" maxlength="100" title="/p 隊伍、/s 宗門、/t 交易、/w 道號 內容" autocomplete="off" aria-label="聊天訊息" /><button type="submit" class="small-btn">發送</button></form></div>
    <div id="navBar" class="hud" hidden></div>
    <div id="wmWin" hidden><div id="wmHead"><b style="color:var(--accent);margin-right:6px">🗺️ 地圖</b><button type="button" class="small-btn" data-wm-tab="world">世界</button><button type="button" class="small-btn" data-wm-tab="region">區域</button><span class="sp"></span><button type="button" class="small-btn" data-wm="me">📍 我的位置</button><button type="button" class="small-btn" data-wm="out" aria-label="縮小">－</button><button type="button" class="small-btn" data-wm="in" aria-label="放大">＋</button><button type="button" class="small-btn" data-wm="close" aria-label="關閉">✕</button></div>
      <div id="wmBody"><div id="wmCvBox"><canvas id="wmCv" aria-label="世界地圖"></canvas></div><div id="wmInfo"></div></div></div>
    <div id="orpgCoreWin" hidden><div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:4px"><b style="color:var(--accent)">境界突破</b><button type="button" class="small-btn" data-core-close aria-label="關閉">✕</button></div></div>`
  town.hudLog = []
  const recentNotices = new Map()
  function clearLogNotices() {
    recentNotices.clear()
    $('logNotices')?.remove()
  }
  function showLogNotice(text, info) {
    // 戰鬥數字會變，每次受擊與收益細節只留在系統日誌。
    if (/你受到 *[0-9]+ *點傷害|^血煞之力反哺|^閒置過久，未分得隊伍收益|^此地境界過高，修為僅得/.test(text)) return
    if (recentNotices.has(text)) return
    const tip = document.createElement('div')
    tip.className = 'log-notice' + (info ? ' info' : '')
    tip.setAttribute('role', 'status')
    recentNotices.set(text, tip)
    const host = document.querySelectorAll('dialog[open]')
    const parent = Array.from(host).find(d => d.contains(document.activeElement)) || host[host.length - 1] || document.body
    let stack = $('logNotices')
    if (!stack || stack.parentNode !== parent) {
      stack?.remove()
      stack = document.createElement('div')
      stack.id = 'logNotices'
      parent.append(stack)
      if (stack.showPopover) {
        stack.popover = 'manual'
        stack.showPopover()
      }
    }
    if (stack.childElementCount >= 2) stack.firstElementChild.remove()
    stack.append(tip)
    tip.textContent = text
    setTimeout(() => {
      if (recentNotices.get(text) === tip) recentNotices.delete(text)
      tip.remove()
      if (!stack.childElementCount) stack.remove()
    }, 3000)
  }
  function orpgLog(text, tone, notice) {
    try { town.hudLog.push({ ch: 'log', t: Date.now(), text: String(text), tone: tone || 'normal' }); if (town.hudLog.length > 80) town.hudLog.shift() } catch (e) {}
    if (tone === 'danger') town.chatUnread?.('log')
    if (tone === 'danger' || notice === 'info') showLogNotice(String(text), notice === 'info')
  }
  // 按鍵名稱依玩家設定顯示；ORPG_MENU 的 key 是程式原本的按鍵，不可更改
  function orpgKeyLabels(w) {
    for (const m of ORPG_MENU) {
      if (!m.key) continue
      const button = w.querySelector(`#orpgMenu [data-orpg="${m.id}"]`), key = keyLabel(m.key)
      button.title = `${m.label}（${key}）`
      button.querySelector('kbd').textContent = key
    }
    w.querySelector('#orpgChatInput').placeholder = `${keyLabel('enter')} 聊天`
  }
  function orpgBind(w) {
    bindTownStick(w.querySelector('#phStick'))
    bindPhoneFight(w)
    const menu = w.querySelector('#orpgMenu')
    menu.innerHTML = ORPG_MENU.map((m, i) => `<button type="button" data-orpg="${m.id}" ${m.id === 'equip' ? 'hidden style="display:none"' : ''} ${m.gm ? 'data-gm-only' : ''} title="${m.label}">${['settings','equip'].includes(m.id) ? m.icon : ['life', 'codex', 'party', 'auction'].includes(m.id) ? NAV.find(n => n.id === m.id).icon : `<i aria-hidden="true" style="--icon:${i % 7 * 100 / 6}% ${i < 7 ? 0 : 100}%"></i>`}<span>${m.label}</span>${m.key ? '<kbd></kbd>' : ''}</button>`).join('')
    orpgKeyLabels(w)
    window.addEventListener('settingschange', ({ detail }) => { if (detail.key === 'ctl.keys') orpgKeyLabels(w) })
    hdMenu(w.querySelector('#townCol'))
    const slot = w.querySelector('#phMenu'), toggle = w.querySelector('#phToggle')
    const controls = w.querySelector('#displayControls'), portrait = w.querySelector('.portrait')
    const face = w.querySelector('#phFace'), canvas = portrait.querySelector('canvas')
    const map = w.querySelector('#phMap')
    town.smallMap = map.querySelector('canvas').getContext('2d')
    town.mapLabel = map.querySelector('span')
    town.phoneMeters = w.querySelectorAll('#phStats .meter')
    face.onclick = () => orpgOpen('character')
    // 【休閒模式】圖示：滑鼠移上由 title 顯示，觸控長按則跳提示
    for (const icon of w.querySelectorAll('.casualIcon')) {
      let hold = 0
      icon.addEventListener('pointerdown', e => {
        if (e.pointerType === 'mouse') return
        clearTimeout(hold)
        hold = setTimeout(() => roTip('休閒模式'), 450)
      })
      for (const type of ['pointerup', 'pointercancel', 'pointerleave']) icon.addEventListener(type, () => clearTimeout(hold))
      icon.addEventListener('contextmenu', e => e.preventDefault())
    }
    map.onclick = () => wmToggle(true, 'region')
    for (const b of menu.children) b.setAttribute('aria-label', b.querySelector('span').textContent)
    hd.button.setAttribute('aria-label', '畫面')
    function expand(open) {
      slot.classList.toggle('open', open)
      toggle.setAttribute('aria-expanded', String(open))
      toggle.setAttribute('aria-label', open ? '收合選單' : '展開選單')
      toggle.textContent = open ? '×' : '☰'
    }
    toggle.onclick = () => expand(!slot.classList.contains('open'))
    slot.addEventListener('click', e => { if (e.target !== toggle) expand(false) })
    document.addEventListener('pointerdown', e => {
      if (slot.classList.contains('open') && !slot.contains(e.target)) {
        expand(false)
        if (e.target === town.cv) {
          e.preventDefault()
          e.stopPropagation()
        }
      }
    }, true)
    window.addEventListener('phoneui', ({ detail }) => {
      expand(false)
      town.resetStick?.()
      hd.list?.remove()
      town.miniRect = null
      if (detail) {
        face.append(canvas)
        slot.append(menu, controls)
      } else {
        portrait.append(canvas)
        w.querySelector('#phChatHome').before(menu)
        w.querySelector('#townCol').append(controls)
      }
      town.hudAt = town.barAt = -Infinity
    })
    menu.addEventListener('click', (e) => { const b = e.target.closest('[data-orpg]'); if (b) orpgOpen(b.dataset.orpg) })
    w.querySelector('[data-core-close]').addEventListener('click', () => orpgToggleCore(false))
    const form = w.querySelector('#orpgChatForm'), inp = w.querySelector('#orpgChatInput')
    const channel = form.querySelector('select'), target = form.querySelector('#chatTo')
    const tabs = {all:'綜合', world:'世界', sect:'宗門', party:'隊伍', whisper:'密語', sys:'系統'}
    const filters = {all:'全部', world:'閒聊', trade:'交易', recruit:'招募'}
    const drafts = new Map(), unread = new Set()
    let tab = 'all', world = 'all'
    try {
      const saved = JSON.parse(localStorage.getItem('chatUi'))
      if (Object.keys(tabs).includes(saved?.tab)) tab = saved.tab
      if (Object.keys(filters).includes(saved?.world)) world = saved.world
    } catch {}
    const buttons = labels => Object.entries(labels).map(([k,v]) =>
      `<button type="button" value="${k}">${v}</button>`).join('')
    const bar = w.querySelector('.chatTabs'), sub = w.querySelector('.chatFilters')
    bar.innerHTML = buttons(tabs)
    sub.innerHTML = buttons(filters)
    channel.innerHTML = ['world','trade','sect','party','whisper'].map(k =>
      `<option value="${k}">${chatLabels[k]}</option>`).join('')
    function choose(ch) {
      if (channel.dataset.tone) drafts.set(channel.dataset.tone, inp.value)
      channel.value = channel.dataset.tone = ch
      target.hidden = ch !== 'whisper'
      inp.value = drafts.get(ch) || ''
      w.querySelector('#chatError').textContent = ''
    }
    channel.onchange = () => choose(channel.value)
    form.addEventListener('submit', async e => {
      e.preventDefault()
      const v = inp.value, ch = channel.value, to = target.value.trim()
      if (!await sendChat(v, ch, false, to)) return
      if (channel.value !== ch) {
        if (drafts.get(ch) === v) drafts.delete(ch)
      } else if (inp.value === v && target.value.trim() === to) {
        inp.value = ''
        if (!townPhone()) inp.blur()
      }
    })
    inp.addEventListener('keydown', (e) => { if (e.key === 'Escape') { e.stopPropagation(); if (e.isComposing) return; inp.value = ''; inp.blur() } })
    const chat = w.querySelector('#orpgChat'), slotChat = w.querySelector('#phChat')
    const log = w.querySelector('#orpgChatLog'), tasks = w.querySelector('#phTask')
    log.addEventListener('click', partyClick)   // 【組隊】招募公告的「申請加入」
    const home = document.createElement('span'), close = document.createElement('button')
    home.hidden = true
    home.id = 'phChatHome'
    chat.before(home)
    close.type = 'button'
    close.textContent = '收合'
    let followChat = true, scrollUntil = 0, draggingLog = false
    function chatInput() {
      if (log.clientHeight) scrollUntil = performance.now() + 250
    }
    log.addEventListener('wheel', chatInput, { passive:true })
    log.addEventListener('touchmove', chatInput, { passive:true })
    log.addEventListener('keydown', e => {
      if (['ArrowUp','ArrowDown','PageUp','PageDown','Home','End',' '].includes(e.key)) chatInput()
    })
    log.addEventListener('pointerdown', e => {
      if (e.pointerType === 'mouse' && e.button === 0 && e.target === log) {
        draggingLog = true
        chatInput()
      }
    })
    function releaseLog() {
      if (draggingLog) chatInput()
      draggingLog = false
    }
    window.addEventListener('pointerup', releaseLog, true)
    window.addEventListener('pointercancel', releaseLog, true)
    window.addEventListener('blur', releaseLog)
    log.addEventListener('scroll', () => {
      if (!log.clientHeight || (!draggingLog && performance.now() >= scrollUntil)) return
      followChat = log.scrollHeight - log.clientHeight - log.scrollTop <= 8
      chatInput()
    })
    log.addEventListener('scrollend', () => { scrollUntil = 0 })
    function scrollChat() {
      if (followChat && log.clientHeight) log.scrollTop = log.scrollHeight
    }
    // Moving or resizing the log can reset scrollTop without player input.
    town.syncChatScroll = () => {
      draggingLog = false
      scrollUntil = 0
      requestAnimationFrame(scrollChat)
    }
    window.addEventListener('resize', town.syncChatScroll)
    if (window.ResizeObserver) new ResizeObserver(town.syncChatScroll).observe(log)
    town.scrollChat = scrollChat
    function visible(ch) {
      if (tab === 'all') return !['quiet','log'].includes(ch)
      if (tab === 'sys') return ['sys','quiet','log'].includes(ch)
      if (tab === 'world') return ['world','trade','recruit'].includes(ch) && (world === 'all' || world === ch)
      return tab === ch
    }
    function dots() {
      for (const b of bar.children) {
        b.classList.toggle('unread', b.value === 'world' ? ['world','trade','recruit'].some(k => unread.has(k)) : unread.has(b.value === 'sys' ? 'log' : b.value))
      }
    }
    town.chatUnread = ch => {
      if (['world','trade','recruit','sect','party','whisper','log'].includes(ch) && (!visible(ch) || !followChat)) unread.add(ch)
      dots()
    }
    function readChat() {
      for (const k of unread) if (visible(k)) unread.delete(k)
      dots()
    }
    log.addEventListener('scroll', () => { if (followChat && unread.size) readChat() })
    town.renderChat = () => {
      const hint = tab === 'sect' && !state.sect ? '拜入宗門後即可與同門聊天。' :
        tab === 'party' && !window.partyState ? '加入隊伍後即可與隊友聊天。' : ''
      const logs = tab === 'sys' ? town.hudLog : []
      const sig = [tab,world,!!window.partyState,hint,logs.length,logs.at(-1)?.t].join(':')
      if (town.chatSig === sig) return
      town.chatSig = sig
      const rows = net.chat.filter(m => visible(m.quiet ? 'quiet' : m.ch))
      if (logs.length) rows.push(...logs)
      rows.sort((a,b) => a.t - b.t)
      const anchor = !followChat && Array.from(log.children).find(li => li.getBoundingClientRect().bottom > log.getBoundingClientRect().top)
      const y = anchor && anchor.getBoundingClientRect().top
      log.innerHTML = rows.slice(hint ? -99 : -100).map(m => `<li data-mid="${esc(m.id ?? m.t)}">${chatHtml(m)}</li>`).join('') + (hint ? '<li>'+hint+'</li>' : '')
      if (anchor) {
        const next = Array.from(log.children).find(li => li.dataset.mid === anchor.dataset.mid)
        if (next) log.scrollTop += next.getBoundingClientRect().top - y
      }
      scrollChat()
    }
    function switchTab(next, filter = world) {
      tab = next
      world = filter
      try { localStorage.setItem('chatUi', JSON.stringify({tab,world})) } catch {}
      for (const b of bar.children) b.setAttribute('aria-pressed', b.value === tab)
      for (const b of sub.children) b.setAttribute('aria-pressed', b.value === world)
      sub.hidden = tab !== 'world'
      if (!['all','sys'].includes(tab)) choose(tab === 'world' && world === 'trade' ? 'trade' : tab)
      followChat = true
      readChat()
      town.renderChat()
      scrollChat()
    }
    bar.onclick = e => { if (e.target.value) switchTab(e.target.value) }
    sub.onclick = e => { if (e.target.value) switchTab('world', e.target.value) }
    town.showSentWorld = () => {
      if (tab === 'world' && world === 'recruit') switchTab('world', 'all')
    }
    town.resetChat = () => {
      drafts.clear()
      unread.clear()
      target.value = inp.value = ''
      log.replaceChildren()
      town.chatSig = null
      choose('world')
      switchTab(tab)
    }
    town.whisper = name => {
      if (townPhone()) town.expandChat(true)
      switchTab('whisper')
      if (name !== target.value && inp.value) {
        w.querySelector('#chatError').textContent = '請先處理原本的密語草稿'
        return
      }
      target.value = name
      inp.focus()
    }
    log.onclick = e => {
      const b = e.target.closest('[data-chat-name]')
      if (b) town.whisper(b.dataset.chatName)
    }
    town.resetChat()
    function fitChat() {
      if (!slotChat.classList.contains('open')) return
      const v = window.visualViewport
      const height = v?.height || innerHeight
      const bottom = slotChat.getBoundingClientRect().bottom
      const lift = Math.max(0, bottom - (v?.offsetTop || 0) - height + 4)
      chat.classList.toggle('shortChat', bottom - lift - (v?.offsetTop || 0) < 140)
      chat.style.setProperty('--lift', lift + 'px')
      chat.style.setProperty('--visible', (bottom - lift - (v?.offsetTop || 0) - 6) + 'px')
    }
    town.expandChat = open => {
      slotChat.classList.toggle('open', open)
      if (!open) {
        inp.blur()
        target.blur()
        chat.classList.remove('shortChat')
        followChat = true
        scrollUntil = 0
      }
      fitChat()
      town.syncChatScroll()
    }
    close.onclick = () => town.expandChat(false)
    for (const event of ['scroll','resize']) window.visualViewport?.addEventListener(event,fitChat)
    window.addEventListener('resize', fitChat)
    window.addEventListener('phoneui', ({detail}) => {
      town.near = undefined
      town.promptMap = null
      w.querySelector('#townPrompt').classList.remove('fade')
      if (detail) {
        slotChat.append(chat)
        form.append(close)
      } else {
        town.expandChat(false)
        close.remove()
        home.after(chat)
      }
      town.syncChatScroll()
    })
    w.addEventListener('pointerdown', e => {
      if (!slotChat.classList.contains('open') || chat.contains(e.target)) return
      town.expandChat(false)
      if (!e.target.closest('button,input,select,a,#phStick,#townSide,#wmWin,#orpgCoreWin')) {
        e.preventDefault()
        e.stopImmediatePropagation()
        slotChat.setPointerCapture(e.pointerId)
      }
    }, true)
    let folded = false, taskSig
    try { folded = localStorage.getItem('phTaskFold') === '1' } catch {}
    town.updateTasks = () => {
      const list = (currentSect()?.quests || []).filter(q => q.id in state.quests)
      const compact = folded || innerHeight < 330
      const main = storyUI.row()
      const count = list.length + Number(!!main)
      const rows = main + list.map(q => {
        const kill = q.type === 'kill'
        const n = (kill ? state.quests[q.id] : state.inventory[q.item]) || 0
        const label = kill ? '擊殺' + (monsterById(q.monster)?.m.name || q.monster) : '上交' + ITEMS[q.item].name
        const ready = n >= q.qty
        return `<button type="button" class="${ready ? 'ready' : ''}"><span>${esc(label)}</span>${ready ? '可回報' : esc(String(n) + '/' + q.qty)}</button>`
      }).join('')
      const html = !count ? '' : compact ? `<button aria-label="展開任務">📜${count}</button>` :
        `<button>任務 ▴</button><section>${rows}</section>`
      if (taskSig === html) return
      taskSig = html
      const scroll = tasks.querySelector('section')?.scrollTop || 0
      tasks.classList.toggle('fold',compact)
      tasks.innerHTML = html
      if (scroll && tasks.lastElementChild) tasks.lastElementChild.scrollTop = scroll
    }
    tasks.onclick = e => {
      if (e.target.closest('.storyRow')) return storyUI.navigate()
      if (e.target === tasks.firstElementChild && innerHeight >= 330) {
        folded = !folded
        try { localStorage.setItem('phTaskFold', folded ? '1' : '0') } catch {}
        town.updateTasks()
      } else {
        state.sectTab = 'quests'
        if (state.townPanel === 'sect') renderInfo()
        else orpgOpen('sect')
      }
    }
  }
  const orpgCoreOpen = () => { const c = $('orpgCoreWin'); return !!c && !c.hidden }
  function orpgToggleCore(force) {
    resetTownTouches()
    const win = $('orpgCoreWin'); if (!win) return
    const open = force == null ? win.hidden : force
    if (open && $('core').parentNode !== win) win.appendChild($('core'))   // 把原本的修為圓盤（運功、突破、閉關）搬進視窗
    if (open) gameWindows.closeAll()
    win.hidden = !open
    if (open) gameWindows.layout()
  }
  function orpgOpen(id) {
    resetTownTouches()
    if (id === 'map') return wmToggle()   // 【世界地圖】
    if (id === 'bag') return toggleBagPanel()
    if (id === 'character' || id === 'equip') return toggleEquipPanel()
    if (id === 'core') return orpgToggleCore()
    if (id === 'help') return $('btnHelp').click()
    if (id === 'settings') { gameWindows.closeAll(); return gameSettings.open() }
    if (id === 'home') gameWindows.closeAll()
    if (id === 'home') { if (town.curMap === 'town') return roTip('你已在主城'); if (town.casting) return; return fieldLeave() }   // 【野外世界】回城
    if (id === 'gm' && !state.isGM) return
    if (state.townPanel === id) return closeTownPanel()
    state.townPanel = id; town.panelNpc = null; renderInfo()
  }
  const ORPG_TONE = { danger: 'var(--tone-danger-2)', gold: 'var(--tone-gold)', success: 'var(--tone-success)', normal: 'var(--tone-text)' }
  function drawHudPortrait(force = false) {
    const face = town.wrap?.querySelector('#orpgStatus canvas,#phFace canvas')
    if (!face) return
    const hd = net.hero25 && state.look25 && Looks.hd25(state.look, true)
    const gv = Looks.gear(state.equipped)
    const placeholder = !hd && lookPlaceholder(state.look, state.look25)
    const sheet = hd ? hd.image : placeholder || Looks.sheet(state.look, gv)
    if (sheet && (force || face.sourceSheet !== sheet || face.gearView !== gv || face.look !== state.look)) {
      const ctx = face.getContext('2d')
      ctx.imageSmoothingEnabled = !!hd
      face.style.imageRendering = hd ? 'auto' : ''
      ctx.clearRect(0, 0, 96, 96)
      if (placeholder) {
        Looks.silhouette(ctx, 48, 120, 80, 120)
      } else if (gv) {
        const {w, h} = hd ? {w:48,h:72} : Looks.cell(sheet)
        const scale = hd ? 80/w : 96/Math.min(w, h*.65)
        drawEquippedLook(ctx, state.look, gv, hd, sheet, 48-w*scale/2, hd ? 0 : -h*.04*scale, w*scale, h*scale)
      } else if (hd) {
        // The portrait clips a 180% canvas. Leave room for the crown and shoulders.
        ctx.drawImage(sheet, 16 * hd.cw, 0, hd.cw, hd.cw, 8, 0, 80, 80)
      } else {
        const { w: width, h } = Looks.cell(sheet), size = Math.min(width, h * .65)
        ctx.drawImage(sheet, 4.5 * width - size / 2, h * .04, size, size, 0, 0, 96, 96)
      }
      // 只讀取現有圖像的透明邊距，透過 CSS 對齊髮頂。
      let top = 0
      try {
        const pixels = ctx.getImageData(0, 0, 96, 96).data
        const first = pixels.findIndex((a, i) => i % 4 === 3 && a > 32)
        if (first >= 0) top = Math.floor(first / 384)
      } catch { /* 跨來源圖像保留完整上緣 */ }
      const wide = hd?.sex === 'f'
      face.style.width = face.style.height = wide ? '132%' : ''
      face.style.marginLeft = wide ? '-16%' : ''
      face.style.marginTop = ((wide ? 14 : 7) - top * (wide ? 132 : 180) / 96) + '%'
      face.sourceSheet = sheet
      face.gearView = gv
      face.look = state.look
    }
  }
  document.addEventListener('lookLoaded', drawHudPortrait)
  function orpgHud(t) {
    if (t - (town.hudAt || 0) < 250 || !town.wrap) return
    town.hudAt = t
    if (dummyPanel && (!inCave() || !town.map?.dummy || dummyPanel.parentNode !== town.wrap)) clearDummyPanel()
    storyUI.update()
    const w = town.wrap, req = required()
    drawHudPortrait()
    for (const badge of w.querySelectorAll('.gmBadge')) badge.hidden = !gmTravel.hidden()
    // 只改文字、不重建節點，圖示的滑鼠提示才不會一直被中斷
    w.querySelector('#orpgName .nameRow span').textContent = pname()
    w.querySelector('#orpgName .sectRow').textContent = $('sectBadge').textContent
    for (const icon of w.querySelectorAll('.casualIcon')) icon.hidden = !R.casualOn(state)   // 【休閒模式】
    w.querySelector('#orpgRealm').textContent = $('realmLine').textContent
    const secOn = state.cave && state.cave.sec, xpv = secOn ? caveEst().xp : state.xp   // 【洞府】閉關中：修為條即時推算
    w.querySelector('#orpgXp').style.width = Math.min(100, xpv / req * 100) + '%'
    if (townPhone()) {
      town.updateTasks()
      w.querySelector('#phName').textContent = pname()
      w.querySelector('#phRealm').textContent = REALMS[state.realm] + NUM[state.layer - 1] + '層'
      w.querySelector('#phXp').style.width = w.querySelector('#orpgXp').style.width
    }
    w.querySelector('#orpgXpTxt').textContent = `修為 ${Math.floor(xpv)} / ${req}${xpv >= req ? (R.tribNeeded && R.tribNeeded(state) ? '　可渡劫！' : '　可突破！') : ''}${secOn ? '　（閉關中）' : ''}`
    w.querySelector('#orpgWallet').textContent = `靈石 ${state.stones.toLocaleString()}　仙玉 ${state.jade.toLocaleString()}`
    for (const b of w.querySelectorAll('[data-orpg]')) {
      const id = b.dataset.orpg
      b.setAttribute('aria-pressed', id === 'character' || id === 'equip' ? equipOpen() : id === 'bag' ? bagOpen() : id === 'core' ? orpgCoreOpen() : id === 'map' ? wm.open : state.townPanel === id)
      if (b.hasAttribute('data-gm-only')) b.style.display = state.isGM ? '' : 'none'
    }
    townInsets('layout', w)
    partyFrames(w)
    town.renderChat?.()
  }

  /* ---------- 【組隊】隊友框、邀請與申請視窗、隊伍面板 ----------
   * 隊伍狀態由伺服器推送（事件 party，約每 2 秒一次），存在 window.partyState。 */
  const PARTY_ASK_MS = R.PARTY.inviteMs
  const partyUI = { frames: '', shape: '', asks: new Map() }
  const partySame = (a, b) => String(a || '').toLowerCase() === String(b || '').toLowerCase()
  const partyMembers = () => window.partyState?.members || []
  const partyHas = (name) => partyMembers().some((m) => partySame(m.name, name))
  const partyLeads = () => !!window.partyState && partySame(window.partyState.leader, net.name)
  const partyLayer = (m) => `${REALMS[m.realm] || ''}${NUM[m.layer - 1] || ''}層`
  const partyMap = (m) => m.mapName || (m.map === 'cave' ? '洞府' : '')
  const partyCrown = (m) => partySame(m.name, window.partyState?.leader) ? '👑' : ''
  function partyRules() {
    const share = Array.from({ length: R.PARTY.max }, (_, i) => Math.round(R.partyShare(i + 1) * 100) + '%').join('／')
    return `隊伍最多 ${R.PARTY.max} 人。同圖距妖獸 ${R.PARTY.range} 格內共享修為，1～${R.PARTY.max} 人時每人各得 ${share}。<br>離開分頁無收益，閒置 30 秒不分隊伍收益。<br>掉落歸傷害最高的隊伍或散人。不組隊時修為依傷害比例分。`
  }

  function partySet(party) {
    window.partyState = party && Array.isArray(party.members) ? party : null
    I18N.keepNames(partyMembers().map((m) => m.name))
    // 已經失效的詢問視窗直接收掉
    for (const ask of [...partyUI.asks.values()]) {
      if (ask.kind === 'invite' ? window.partyState : !partyLeads() || partyHas(ask.name)) ask.close()
    }
    // 血量與位置常變，只有成員或隊長變動時才重畫面板，輸入到一半的內容才不會被打斷
    const shape = window.partyState ? JSON.stringify([party.leader, ...party.members.map((m) => m.name)]) : ''
    const changed = shape !== partyUI.shape
    partyUI.shape = shape
    if (changed) {
      if (infoView() === 'party') renderInfo()
      if (infoView() === 'world') { updateOnline(); updateChat() }
      return
    }
    const list = $('partyList')
    if (!list) return
    const html = partyListHtml()
    if (list.partyHtml !== html) { list.innerHTML = html; list.partyHtml = html }
  }

  // 呼叫隊伍 API；失敗時把原因寫進日誌
  async function partyCall(path, body, done) {
    const r = await api('party/' + path, body)
    if (!r?.ok) { addLog(r?.error || '隊伍操作失敗。', 'danger'); return false }
    if (done) addLog(done, 'gold', 'info')
    return true
  }

  /* 隊友框：桌機放在主線任務框下方；手機或空間不足時改用精簡版，左側放不下就移到狀態框右邊 */
  function partyFrames(w) {
    const box = w.querySelector('#partyFrames')
    const mates = partyMembers().filter((m) => !partySame(m.name, net.name))
    box.hidden = !mates.length
    if (!mates.length) return
    const html = mates.map((m) => {
      const hp = Math.max(0, Math.round(m.hp || 0)), max = Math.max(1, Math.round(m.maxHp || 1))
      // 洞府是各自獨立的地圖，不算在一起
      const away = m.map !== town.curMap || m.map === 'cave'
      const place = m.online ? partyMap(m) : '離線'
      return `<div class="mate${m.online ? '' : ' off'}${away ? ' away' : ''}">
        <div class="mateHead"><b translate="no">${partyCrown(m)}${esc(m.name)}</b><span class="mateRealm">${partyLayer(m)}</span></div>
        <div class="mateHp"><i style="width:${Math.min(100, hp / max * 100)}%"></i><span>${hp}/${max}</span></div>
        <div class="matePlace">${m.online && away && place ? '📍' : ''}${esc(place)}</div></div>`
    }).join('')
    if (partyUI.frames !== html || !box.firstChild) { box.innerHTML = html; partyUI.frames = html }

    const rect = (id) => w.querySelector(id)?.getBoundingClientRect() || { height: 0, bottom: 0, right: 0 }
    const phone = townPhone(), nav = rect('#navBar')
    const status = rect(phone ? '#phTL' : '#orpgStatus'), task = rect(phone ? '#phTask' : '#storyBar')
    let top = Math.max(status.bottom, task.bottom) + 6, left = status.left
    let floor = rect(phone ? '#phStick' : '#orpgChat').top
    if (!phone && nav.height && nav.left < status.right && nav.top > top) floor = Math.min(floor, nav.top)
    const room = floor - top - 6
    const mini = phone || room < mates.length * 64
    if (mini && room < mates.length * 24) {
      left = Math.max(status.right, task.right) + 6
      top = phone && nav.height ? nav.bottom + 4 : status.top
    }
    box.classList.toggle('mini', mini)
    box.style.left = Math.round(left) + 'px'
    box.style.top = Math.round(top) + 'px'
  }

  /* 邀請／申請的詢問視窗：同一人只留一個，多個視窗由上往下排。
   * 不用 alertdialog：手機版看到它會停用戰鬥鈕，陌生人的邀請不該讓人無法還手。 */
  function partyAsk({ kind, name, text, yes, no, onYes, onNo }) {
    const key = kind + ':' + name.toLowerCase()
    partyUI.asks.get(key)?.close()
    let stack = $('partyAsks')
    if (!stack) {
      stack = document.createElement('div')
      stack.id = 'partyAsks'
      stack.setAttribute('aria-live', 'polite')
      stack.addEventListener('keydown', (e) => e.stopPropagation())
      document.body.appendChild(stack)
    }
    const box = document.createElement('div')
    box.className = 'partyAsk'
    box.setAttribute('role', 'dialog')
    box.setAttribute('aria-label', text)
    box.innerHTML = `<p>${esc(text)}</p><small></small>
      <div><button type="button" class="btn btn-gold">${yes}</button><button type="button" class="btn btn-ghost">${no}</button></div>`
    const until = Date.now() + PARTY_ASK_MS, left = box.querySelector('small')
    const ask = { kind, name, close() {
      clearInterval(timer)
      box.remove()
      if (partyUI.asks.get(key) === ask) partyUI.asks.delete(key)
    } }
    function count() {
      const sec = Math.ceil((until - Date.now()) / 1000)
      if (sec > 0) { left.textContent = `${sec} 秒後自動關閉`; return }
      ask.close()
      addLog(`未回應「${name}」的${kind === 'invite' ? '組隊邀請' : '入隊申請'}，已自動關閉。`, 'normal')
    }
    const timer = setInterval(count, 1000)
    const [accept, refuse] = box.querySelectorAll('button')
    accept.onclick = () => { ask.close(); onYes() }
    refuse.onclick = () => { ask.close(); onNo() }
    partyUI.asks.set(key, ask)
    count()
    stack.appendChild(box)
  }
  function partyInviteShow(d) {
    if (!d?.from) return
    const from = String(d.from)
    partyAsk({
      kind: 'invite', name: from, text: `「${from}」邀請你加入隊伍`, yes: '接受', no: '婉拒',
      onYes: () => partyCall('accept', { from }, `你加入了「${from}」的隊伍。`),
      onNo: () => partyCall('decline', { from }),
    })
  }
  function partyApplyShow(d) {
    if (!d?.from) return
    const name = String(d.from)
    partyAsk({
      kind: 'apply', name, text: `「${name}」申請加入隊伍`, yes: '同意', no: '拒絕',
      onYes: () => partyCall('approve', { name }, `「${name}」加入了隊伍。`),
      onNo: () => partyCall('reject', { name }),
    })
  }

  /* 隊伍面板 */
  function partyListHtml() {
    const leads = partyLeads()
    return partyMembers().map((m) => {
      const me = partySame(m.name, net.name)
      return `<li class="card row${m.online ? '' : ' partyOff'}"><span><b translate="no">${partyCrown(m)}${esc(m.name)}</b>${me ? '（你）' : ''}<br>
        <span class="xs muted">${partyLayer(m)}・${m.online ? esc(partyMap(m)) || '在線' : '離線'}</span></span>
        ${leads && !me ? `<button type="button" class="small-btn" data-party-kick="${esc(m.name)}">踢出</button>` : ''}</li>`
    }).join('')
  }
  function renderParty() {
    const party = window.partyState, manage = !party || partyLeads(), full = partyMembers().length >= R.PARTY.max
    const head = party
      ? `<h3 class="panel-title">隊伍成員（${party.members.length}/${R.PARTY.max}）</h3>
        <ul class="stack" id="partyList">${partyListHtml()}</ul>
        <button type="button" class="small-btn" data-party-leave>離開隊伍</button>`
      : '<p>你目前沒有隊伍。邀請其他修士，或發布招募等人申請加入。</p>'
    const forms = !manage ? '<p class="muted">只有隊長能邀請、招募與踢人。</p>' : full ? '<p class="muted">隊伍已滿。</p>' : `
      <form class="partyForm" data-party-form="invite">
        <input id="partyName" class="exchange-input" maxlength="24" placeholder="輸入道號邀請" autocomplete="off" aria-label="要邀請的道號" />
        <button type="submit" class="small-btn">邀請</button></form>
      <form class="partyForm" data-party-form="recruit">
        <input id="partyText" class="exchange-input" maxlength="40" placeholder="招募說明（可不填，40 字內）" autocomplete="off" aria-label="招募說明" />
        <button type="submit" class="small-btn">發布招募</button></form>`
    return `<div id="partyPanel">${head}${forms}<p class="xs muted">${partyRules()}<br>輸入「/p 內容」可在隊伍頻道聊天。</p></div>`
  }

  function partyInvite(name) {
    return partyCall('invite', { name }, `已邀請「${name}」加入隊伍，等待對方回應（${PARTY_ASK_MS / 1000} 秒）。`)
  }
  async function partyClick(e) {
    const btn = e.target.closest('[data-party-invite],[data-party-apply],[data-party-kick],[data-party-leave]')
    if (!btn || btn.disabled) return
    const d = btn.dataset
    btn.blur()   // 焦點留在按鈕上，之後按空白鍵會重複觸發
    btn.disabled = true
    try {
      if (d.partyInvite) await partyInvite(d.partyInvite)
      else if (d.partyApply) await partyCall('apply', { leader: d.partyApply }, `已向「${d.partyApply}」申請加入隊伍，等待隊長回應。`)
      else if (d.partyKick) {
        if (await panelConfirm(`確定要把「${d.partyKick}」移出隊伍嗎？`)) await partyCall('kick', { name: d.partyKick }, `已將「${d.partyKick}」移出隊伍。`)
      } else if (await panelConfirm('確定要離開隊伍嗎？')) await partyCall('leave', {}, '你離開了隊伍。')
    } finally { btn.disabled = false }
  }
  $('infoBody').addEventListener('click', partyClick)
  $('infoBody').addEventListener('submit', async (e) => {
    const kind = e.target.dataset.partyForm
    if (!kind) return
    e.preventDefault()
    const input = e.target.querySelector('input'), btn = e.target.querySelector('button'), text = input.value.trim()
    if (btn.disabled) return
    if (kind === 'invite' && !text) return addLog('請輸入要邀請的道號。', 'danger')
    btn.disabled = true
    try {
      const ok = kind === 'invite' ? await partyInvite(text) : await partyCall('recruit', { text }, '已在世界頻道發布招募。')
      // 建立隊伍時面板會重畫，所以重新找輸入框；期間改過的內容不清掉
      const now = $(input.id)
      if (ok && now && now.value.trim() === text) now.value = ''
    } finally { btn.disabled = false }
  })


// 【設定系統】設定存取（window.gameSettings）、設定畫面、第一次開遊戲的語言選擇
// 在 index.html 的 <body> 開頭同步載入，比其他 client 程式早，因此不可使用其他檔案的全域變數。
window.gameSettings = (() => {
  const STORE = 'gameSettings'
  const ON_OFF = [[true, '開'], [false, '關']]

  // 鍵名供其他部門讀取，不可更名。options 為 [值, 顯示文字]，第一次使用時採用 def。
  const FIELDS = {
    lang: { def: 'zh-Hant', options: [['zh-Hant', '繁體中文'], ['zh-Hans', '简体中文']] },
    'gfx.quality': { def: 'high', label: '畫質', options: [['high', '高'], ['medium', '中'], ['low', '低']] },
    'gfx.dmgNumbers': { def: true, label: '傷害數字', options: ON_OFF },
    'gfx.otherPets': { def: true, label: '其他玩家的靈寵', options: ON_OFF },
    'gfx.nameplates': { def: true, label: '名牌', options: ON_OFF },
    'gfx.skillFx': { def: 'full', label: '技能特效', options: [['full', '完整'], ['lite', '精簡']] },
    'gfx.fps': { def: 60, label: '畫面更新率', options: [[60, '60'], [30, '30']] },
    'ctl.mode': { def: 'auto', label: '操作模式', options: [['auto', '自動'], ['phone', '手機'], ['desktop', '電腦']] },
    'ctl.joystick': { def: 'medium', label: '手機搖桿大小', options: [['small', '小'], ['medium', '中'], ['large', '大']] },
    'ctl.dragAim': { def: true, label: '技能拖曳瞄準', options: ON_OFF },
    'ctl.autoTarget': { def: true, label: '單體技能自動鎖定', options: ON_OFF },
    'ctl.keys': { def: {} },
    'audio.sfxVolume': { def: 60 },
    'audio.sfxMuted': { def: false, label: '音效靜音', options: ON_OFF },
    'audio.bgmVolume': { def: 70 },
    'audio.bgmMuted': { def: false, label: '音樂靜音', options: ON_OFF },
  }

  // 功能面板的 id 與 hud.js 的 ORPG_MENU 相同，可直接交給 orpgOpen()。
  const KEY_ACTIONS = [
    ['moveUp', '向上移動', 'w'], ['moveDown', '向下移動', 's'], ['moveLeft', '向左移動', 'a'], ['moveRight', '向右移動', 'd'],
    ['attack', '普攻', ' '], ['target', '切換目標', 'tab'], ['interact', '互動／交談', 'e'], ['chat', '聊天', 'enter'],
    ...Array.from({ length: 9 }, (_, i) => ['slot' + (i + 1), '快捷列 ' + (i + 1), String(i + 1)]),
    ['core', '突破', 'v'], ['character', '角色', 'c'], ['bag', '背包', 'i'], ['techniques', '功法', 'k'],
    ['pets', '靈寵', 'p'], ['sect', '宗門', 'g'], ['tower', '試煉塔', 't'], ['cave', '洞府', 'f'],
    ['life', '生活', 'l'], ['codex', '圖鑑', 'n'], ['map', '地圖', 'm'], ['world', '世界', 'o'],
    ['home', '回城', 'b'], ['help', '說明', 'h'], ['equip', '裝備', 'u'],
  ].map(([id, label, def]) => ({ id, label, def }))

  /* ---------- 存取 ---------- */
  const copy = (value) => JSON.parse(JSON.stringify(value))
  // 傳回可以存的值；不合法時傳回 undefined
  function clean(key, value) {
    const field = Object.hasOwn(FIELDS, key) && FIELDS[key]
    if (!field) return
    if (field.options) return field.options.some(([v]) => v === value) ? value : undefined
    if (key === 'audio.bgmVolume' || key === 'audio.sfxVolume') return Number.isFinite(value) ? Math.max(0, Math.min(100, Math.round(value))) : undefined
    if (!value || typeof value !== 'object' || Array.isArray(value)) return
    return Object.fromEntries(KEY_ACTIONS.filter(({ id }) => typeof value[id] === 'string' && value[id])
      .map(({ id }) => [id, value[id].toLowerCase()]))
  }

  const values = Object.fromEntries(Object.entries(FIELDS).map(([key, field]) => [key, copy(field.def)]))
  function adopt(key, value) {
    const ok = clean(key, value)
    if (ok !== undefined) values[key] = ok
  }
  let firstRun = false
  try {
    const raw = localStorage.getItem(STORE)
    firstRun = raw === null
    // 舊設定搬移：舊鍵保留不刪，town.js 改讀 ctl.mode 之前仍會用到 townControls。
    adopt('ctl.mode', localStorage.getItem('townControls'))
    const volume = localStorage.getItem('bgmVolume')
    if (volume) adopt('audio.bgmVolume', Number(volume))
    adopt('audio.bgmMuted', ['1', 'true'].includes(localStorage.getItem('bgmMuted')))
    if (raw) for (const [key, value] of Object.entries(JSON.parse(raw) || {})) adopt(key, value)
  } catch {}   // 瀏覽器停用儲存或內容損壞時使用預設值
  let loadedLang = values.lang

  const get = (key) => Object.hasOwn(values, key) ? copy(values[key]) : undefined
  const all = () => copy(values)
  function set(key, value) {
    const ok = clean(key, value)
    if (ok === undefined) return console.warn('設定值無效', key, value)
    values[key] = ok
    try { localStorage.setItem(STORE, JSON.stringify(values)) } catch {}
    window.dispatchEvent(new CustomEvent('settingschange', { detail: { key, value: get(key) } }))
  }

  /* ---------- 設定畫面 ---------- */
  const TABS = [['lang', '語言'], ['gfx', '畫面'], ['ctl', '操作'], ['audio', '聲音']]
  const KEY_NAMES = { ' ': '空白鍵', tab: 'Tab', enter: 'Enter', backspace: 'Backspace', insert: 'Insert', delete: 'Delete', home: 'Home', end: 'End', pageup: 'Page Up', pagedown: 'Page Down' }
  const keyName = (key) => KEY_NAMES[key] || key.toUpperCase()
  const keyOf = ({ id, def }) => values['ctl.keys'][id] || def
  let win = null, waiting = null   // waiting：正在等新按鍵的動作

  const options = (key) => FIELDS[key].options.map(([, text], i) =>
    `<button type="button" data-set="${key}" data-i="${i}"${key === 'lang' ? ` lang="${FIELDS.lang.options[i][0]}" translate="no"` : ''}>${text}</button>`).join('')
  const optionRow = (key) =>
    `<div class="setRow" role="group" aria-label="${FIELDS[key].label}"><span>${FIELDS[key].label}</span><div>${options(key)}</div></div>`
  const rows = (tab) => Object.keys(FIELDS).filter((key) => key.startsWith(tab + '.') && FIELDS[key].options).map(optionRow).join('')
  const audioGroup = (channel, label) => `
    <div>
      <label class="setRow"><span>${label}音量</span><div class="setVolume"><input data-channel="${channel}" type="range" min="0" max="100" step="1"><output></output></div></label>
      ${optionRow('audio.' + channel + 'Muted')}
    </div>`

  function build() {
    win = document.createElement('dialog')
    win.id = 'settingsWin'
    win.className = 'wood'
    win.setAttribute('aria-labelledby', 'settingsTitle')
    win.innerHTML = `
      <div class="row"><h2 id="settingsTitle">設定</h2><button type="button" data-close>關閉</button></div>
      <nav class="setTabs" aria-label="設定分頁">${TABS.map(([id, text]) => `<button type="button" data-tab="${id}">${text}</button>`).join('')}</nav>
      <div class="setBody">
        <section data-page="lang">
          <div class="langList">${options('lang')}</div>
          <div class="langApply" role="status"><p>重新整理後套用。遊戲中套用需要重新登入。</p><button type="button" class="btn-gold" data-reload>立即套用</button></div>
        </section>
        <section data-page="gfx">${rows('gfx')}</section>
        <section data-page="ctl">${rows('ctl')}
          <div class="setRow"><span>按鍵設定（鍵盤）</span><div><button type="button" data-keys-reset>恢復預設</button></div></div>
          <p class="keyNote" role="status"></p>
          <div class="keyList">${KEY_ACTIONS.map(({ id, label }) => `<div><span>${label}</span><button type="button" data-key-id="${id}"></button></div>`).join('')}</div>
        </section>
        <section data-page="audio">
          ${audioGroup('bgm', '音樂')}
          ${audioGroup('sfx', '音效')}
        </section>
      </div>`
    win.addEventListener('click', onClick)
    for (const slider of win.querySelectorAll('[data-channel]')) {
      const channel = slider.dataset.channel
      const prefix = 'audio.' + channel
      slider.addEventListener('input', () => {
        const volume = slider.valueAsNumber
        if (volume > 0 && values[prefix + 'Muted']) set(prefix + 'Muted', false)
        set(prefix + 'Volume', volume)
      })
      if (channel === 'sfx') slider.addEventListener('change', () => window.SFX?.play('hit'))
    }
    win.addEventListener('close', () => stopWaiting())
    window.addEventListener('settingschange', paint)
    document.body.append(win)
  }

  function paint() {
    for (const b of win.querySelectorAll('[data-set]')) {
      b.setAttribute('aria-pressed', String(FIELDS[b.dataset.set].options[b.dataset.i][0] === values[b.dataset.set]))
    }
    for (const b of win.querySelectorAll('[data-key-id]')) {
      const action = KEY_ACTIONS.find((a) => a.id === b.dataset.keyId), on = action === waiting
      b.textContent = on ? '請按鍵…' : keyName(keyOf(action))
      b.setAttribute('aria-pressed', String(on))
      b.setAttribute('aria-label', `${action.label}：${b.textContent}`)
    }
    win.querySelector('.langApply').hidden = values.lang === loadedLang
    for (const slider of win.querySelectorAll('[data-channel]')) {
      const volume = values['audio.' + slider.dataset.channel + 'Volume']
      slider.value = volume
      slider.nextElementSibling.textContent = volume + '%'
    }
  }
  function showTab(tab) {
    for (const b of win.querySelectorAll('[data-tab]')) b.setAttribute('aria-pressed', String(b.dataset.tab === tab))
    for (const page of win.querySelectorAll('[data-page]')) page.hidden = page.dataset.page !== tab
    win.querySelector('.setBody').scrollTop = 0
  }
  function note(text, bad = false) {
    const el = win.querySelector('.keyNote')
    el.textContent = text
    el.classList.toggle('bad', bad)
  }
  function stopWaiting(text = '點一下按鍵，再按新的按鍵即可更改。') {
    waiting = null
    note(text)
    paint()
  }

  function onClick(e) {
    const b = e.target.closest('button')
    if (!b) return
    const d = b.dataset, previous = waiting
    stopWaiting()
    if ('close' in d) win.close()
    else if (d.tab) showTab(d.tab)
    else if (d.set) set(d.set, FIELDS[d.set].options[d.i][0])
    else if ('reload' in d) location.reload()
    else if ('keysReset' in d) {
      set('ctl.keys', {})
      note('已恢復預設按鍵。')
    } else if (d.keyId && previous?.id !== d.keyId) {   // 再點一次同一格＝取消
      waiting = KEY_ACTIONS.find((a) => a.id === d.keyId)
      note(`請按下「${waiting.label}」的新按鍵（Esc 取消）。`)
      paint()
    }
  }

  // 遊戲固定使用的按鍵，不能改給其他動作
  function fixedUse(key, action) {
    if (key.startsWith('arrow')) return '移動'
    if (/^f[1-9]$/.test(key)) return '快捷列 ' + key.slice(1)
    if (key === 'j' && action.id !== 'attack') return '普攻'
  }
  function assign(e) {
    const key = e.key.toLowerCase(), action = waiting
    if (e.repeat || ['shift', 'control', 'alt', 'meta'].includes(key)) return
    if (key === 'escape') return stopWaiting('已取消，按鍵沒有變更。')
    if (e.isComposing || key === 'process' || /^[^\x00-\x7f]$/.test(key)) return note('請先把輸入法切換成英文，再按一次。', true)
    const other = KEY_ACTIONS.find((a) => a !== action && keyOf(a) === key)?.label || fixedUse(key, action)
    if (other) return note(`「${keyName(key)}」已經是「${other}」的按鍵，請換一個鍵。`, true)
    if (e.ctrlKey || e.altKey || e.metaKey || (key.length > 1 && !KEY_NAMES[key])) return note('這個按鍵不能使用，請換一個鍵。', true)
    const keys = get('ctl.keys')
    if (key === action.def) delete keys[action.id]
    else keys[action.id] = key
    waiting = null
    set('ctl.keys', keys)
    note(`「${action.label}」已改為「${keyName(key)}」。`)
  }

  function open() {
    if (!win) build()
    if (win.open) return
    showTab('lang')
    stopWaiting()
    win.showModal()
  }

  /* ---------- 第一次開遊戲：先選語言，背景不透明，選好才看到封面 ---------- */
  let pick = null
  function pickLang() {
    pick = document.createElement('dialog')
    pick.id = 'langPick'
    pick.className = 'wood'
    pick.setAttribute('translate', 'no')
    pick.setAttribute('aria-label', '選擇語言 / 选择语言')
    pick.innerHTML = `<h2>語言 / 语言</h2><div class="langList">${options('lang')}</div>`
    let done = false
    pick.addEventListener('click', (e) => {
      const b = e.target.closest('[data-set]')
      if (!b) return
      done = true
      set('lang', FIELDS.lang.options[b.dataset.i][0])
      loadedLang = values.lang   // 第一次選語言時直接套用，不用重新整理
      window.I18N?.start()
      pick.close()
    })
    pick.addEventListener('cancel', (e) => e.preventDefault())
    pick.addEventListener('close', () => {
      if (done) pick.remove()
      else pick.showModal()   // 瀏覽器可能強制關閉（例如手機返回鍵），還沒選就再打開
    })
    document.body.append(pick)
    pick.showModal()
  }

  // 視窗開著時按鍵不傳給遊戲。用 capture 攔截，焦點不在視窗內時也有效；Esc、Tab、滑桿等瀏覽器行為照常。
  window.addEventListener('keydown', (e) => {
    if (!win?.open && !pick?.open) return
    e.stopImmediatePropagation()
    if (waiting) {
      e.preventDefault()
      assign(e)
    } else if (pick?.open && e.key === 'Escape') e.preventDefault()
  }, true)

  if (firstRun) pickLang()
  return { get, set, all, open, KEY_ACTIONS }
})()

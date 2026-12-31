// 【多語言】翻譯引擎（window.I18N）：原文一律是繁體中文，在「顯示到畫面上」的時候才轉成簡體
// 在 index.html 緊接 settings.js 之後同步載入，比其他 client 程式早，因此不可使用其他檔案的全域變數。
// 語言是 zh-Hant 時不載入資料、不監看畫面、不包裝任何瀏覽器函式。
// 不想被翻譯的元素加上 translate="no"（聊天內容、玩家名字）。
window.I18N = (() => {
  const DATA = '/content/i18n/zh-hans.json'
  const WAIT_MS = 3000      // 翻譯資料最多等這麼久，之後先顯示畫面
  const CACHE_MAX = 20000
  const HAN = /\p{Script=Han}/u
  const ATTRS = ['title', 'placeholder', 'aria-label', 'alt']

  let lang = 'zh-Hant'
  let ready = false         // 翻譯資料已載入、可以翻譯
  let epoch = 0             // 每次重建資料加一，讓已翻過的節點重新翻譯
  let rawDepth = 0
  const cache = new Map()
  const names = new Set()   // 已知的玩家名字：整段相同或在「」裡時不翻譯

  /* ---------- 查表工具 ---------- */
  // 用前兩個字分組，長的排前面
  function buildIndex(keys) {
    const index = new Map()
    for (const key of keys) {
      if (key.length < 2 || !HAN.test(key)) continue
      const head = key.slice(0, 2), list = index.get(head)
      if (list) list.push(key)
      else index.set(head, [key])
    }
    for (const list of index.values()) list.sort((a, b) => b.length - a.length)
    return index
  }

  // 逐段替換：長的優先、不重疊；「玩家名字」保留原樣。rest 處理沒有替換到的部分。
  function replaceParts(text, index, map, rest) {
    const hits = [], used = new Uint8Array(text.length)
    if (names.size) {
      for (const m of text.matchAll(/「([^「」]+)」/g)) {
        if (!names.has(m[1])) continue
        const at = m.index + 1
        used.fill(1, at, at + m[1].length)
        hits.push({ at, key: m[1], out: m[1], fixed: true })
      }
    }
    const found = []
    for (let i = 0; i < text.length - 1; i++) {
      for (const key of index.get(text.slice(i, i + 2)) || []) {
        if (text.startsWith(key, i)) found.push({ at: i, key, out: map.get(key) })
      }
    }
    found.sort((a, b) => b.key.length - a.key.length || a.at - b.at)
    for (const hit of found) {
      const end = hit.at + hit.key.length
      if (used.subarray(hit.at, end).includes(1)) continue
      used.fill(1, hit.at, end)
      hits.push(hit)
    }
    hits.sort((a, b) => a.at - b.at)

    let result = '', at = 0
    for (const hit of hits) {
      if (hit.at > at) result += rest(text.slice(at, hit.at))
      result += hit.out
      at = hit.at + hit.key.length
    }
    if (at < text.length) result += rest(text.slice(at))
    return result
  }

  /* ---------- 簡體 ---------- */
  let chars = new Map(), phrases = new Map(), phraseIndex = new Map()
  function loadHans(data) {
    chars = new Map(Object.entries(data?.chars || {}))
    phrases = new Map()
    for (const [key, value] of Object.entries(data?.phrases || {})) (key.length < 2 ? chars : phrases).set(key, value)
    phrases.set('選擇你的樣貌', '选择你的样貌')
    phrases.set('之後可在角色視窗免費更換', '之后可在角色窗口免费更换')
    phrases.set('穿著中', '穿着中')
    phrases.set('角色視窗', '角色窗口')
    phrases.set('煉器台', '炼器台')
    phrases.set('處理中…', '处理中…')
    phraseIndex = buildIndex(phrases.keys())
  }
  const hansChars = (text) => {
    let out = ''
    for (const ch of text) out += chars.get(ch) ?? ch
    return out
  }
  // 詞的結果不再逐字轉換，例如「乾坤」不可變成「干坤」
  const toHans = (text) => names.has(text) ? text : replaceParts(text, phraseIndex, phrases, hansChars)

  function translate(text) {
    if (!HAN.test(text)) return text
    let out = cache.get(text)
    if (out === undefined) {
      out = toHans(text)
      if (cache.size >= CACHE_MAX) cache.clear()
      cache.set(text, out)
    }
    return out
  }
  const t = (text) => ready && text != null ? translate(String(text)) : text

  // 登記玩家名字，讓「某某加入了隊伍」這類句子裡的名字保持原樣
  function keepNames(list) {
    if (lang === 'zh-Hant') return
    const before = names.size
    for (const name of list) if (name) names.add(String(name))
    if (names.size !== before) cache.clear()
  }

  /* ---------- 畫面文字 ---------- */
  const NO = '[translate="no"],script,style'
  const NO_TEXT = NO + ',textarea,[contenteditable]:not([contenteditable="false"])'
  const textDone = new WeakMap()   // 文字節點 → { src 原文, out 譯文, epoch }
  const attrDone = new WeakMap()   // 元素 → { 屬性名: 同上 }
  const autoValue = new WeakSet()  // 由這裡補上 value 的 <option>

  // 傳回要寫入的文字；已經翻過而且沒被改動時傳回 null
  function renew(old, value, save) {
    const same = old?.out === value
    if (same && old.epoch === epoch) return null
    const src = same ? old.src : value, out = translate(src)
    if (old || out !== src) save({ src, out, epoch })
    return out === value ? null : out
  }
  function doText(node) {
    const value = node.nodeValue, parent = node.parentNode
    const out = renew(textDone.get(node), value, (rec) => textDone.set(node, rec))
    if (parent?.nodeName === 'OPTION') {
      // 沒有 value 的選項以文字為值，翻譯前先固定成原文，送出的資料才不會變
      if (autoValue.has(parent) ? textDone.get(node)?.out !== value : out !== null && !parent.hasAttribute('value')) {
        parent.setAttribute('value', value.trim().replace(/\s+/g, ' '))
        autoValue.add(parent)
      }
    }
    if (out !== null) node.nodeValue = out
  }
  function doAttr(el, name) {
    const value = el.getAttribute(name)
    if (!value) return
    const done = attrDone.get(el)
    const out = renew(done?.[name], value, (rec) => {
      if (done) done[name] = rec
      else attrDone.set(el, { [name]: rec })
    })
    if (out !== null) el.setAttribute(name, out)
  }
  const isButton = (el) => el.nodeName === 'INPUT' && (el.type === 'button' || el.type === 'submit')
  function walk(node) {
    if (node.nodeType === Node.TEXT_NODE) return doText(node)
    if (node.nodeType === Node.ELEMENT_NODE) {
      if (node.matches(NO)) return
      if (node.hasAttributes()) {
        for (const name of ATTRS) doAttr(node, name)
        if (isButton(node)) doAttr(node, 'value')
      }
      if (node.matches(NO_TEXT)) return
    } else if (node.nodeType !== Node.DOCUMENT_FRAGMENT_NODE) return
    for (let child = node.firstChild; child; child = child.nextSibling) walk(child)
  }
  // 立刻翻譯一個元素或 template 內容，不等監看（要和畫面上已翻譯的內容比較時使用）
  const apply = (root) => { if (ready) walk(root) }

  let observer = null
  function onMutations(records) {
    const blocked = new Map()
    const skip = (el) => {
      if (!el) return true
      if (!blocked.has(el)) blocked.set(el, !!el.closest(NO_TEXT))
      return blocked.get(el)
    }
    for (const r of records) {
      if (!r.target.isConnected) continue
      if (r.type === 'childList') {
        if (r.addedNodes.length && !skip(r.target)) for (const node of r.addedNodes) if (node.isConnected) walk(node)
      } else if (r.type === 'characterData') {
        if (r.target.nodeType === Node.TEXT_NODE && !skip(r.target.parentElement)) doText(r.target)
      } else if (!r.target.closest(NO) && (r.attributeName !== 'value' || isButton(r.target))) doAttr(r.target, r.attributeName)
    }
    observer.takeRecords()   // 丟掉剛才自己寫入造成的紀錄，避免無限迴圈
  }

  function activate() {
    epoch++
    cache.clear()
    ready = true
    const title = document.querySelector('title')
    if (title) walk(title)
    walk(document.body)
    if (observer) return void observer.takeRecords()
    observer = new MutationObserver(onMutations)
    observer.observe(document.body, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: [...ATTRS, 'value'] })
    if (title) observer.observe(title, { childList: true, subtree: true, characterData: true })
  }

  /* ---------- 彈窗與 canvas ---------- */
  function wrapBrowser() {
    for (const name of ['alert', 'confirm', 'prompt']) {
      const original = window[name]
      window[name] = (...args) => {
        if (args.length) args[0] = t(args[0])
        return original.apply(window, args)
      }
    }
    const proto = CanvasRenderingContext2D.prototype
    for (const name of ['fillText', 'strokeText', 'measureText']) {
      const original = proto[name]
      proto[name] = function (text, ...rest) {
        return original.call(this, rawDepth ? text : t(text), ...rest)
      }
    }
  }
  // 在 fn 執行期間 canvas 不翻譯（畫玩家名字、聊天泡泡用）
  function raw(fn) {
    rawDepth++
    try { return fn() } finally { rawDepth-- }
  }

  /* ---------- 載入 ---------- */
  const loadData = () => fetch(DATA).then((r) => r.ok ? r.json() : null)
    .catch((e) => console.warn('翻譯資料載入失敗', e))

  // 開始使用目前設定的語言。settings.js 在第一次選好語言時會再呼叫一次。
  function start() {
    if (lang !== 'zh-Hant') return   // 已經開始；之後換語言要重新整理
    lang = window.gameSettings.get('lang')
    const root = document.documentElement
    root.lang = lang
    if (lang === 'zh-Hant') return
    root.classList.add('i18n-loading')
    const show = () => root.classList.remove('i18n-loading')
    wrapBrowser()

    setTimeout(show, WAIT_MS)   // 不論發生什麼事，時間到一定顯示畫面；資料之後才到仍會翻譯
    const parsed = new Promise((resolve) => {
      if (document.readyState !== 'loading') resolve()
      else document.addEventListener('readystatechange', resolve, { once: true })
    })
    Promise.all([loadData(), parsed]).then(([data]) => {
      if (!data) return   // 沒有資料就照原文顯示
      loadHans(data)
      activate()
    }).catch(console.error).finally(show)
  }

  start()
  return { get lang() { return lang }, t, raw, apply, keepNames, start }
})()

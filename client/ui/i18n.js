// 【多語言】翻譯引擎（window.I18N）：原文一律是繁體中文，在「顯示到畫面上」的時候才翻譯
// 在 index.html 緊接 settings.js 之後同步載入，比其他 client 程式早，因此不可使用其他檔案的全域變數。
// 語言是 zh-Hant 時不載入資料、不監看畫面、不包裝任何瀏覽器函式。
// 不想被翻譯的元素加上 translate="no"（聊天內容、玩家名字）。
window.I18N = (() => {
  const BASE = '/content/i18n/'
  const WAIT_MS = 3000      // 翻譯資料最多等這麼久，之後先顯示畫面
  const CACHE_MAX = 20000
  const HAN = /\p{Script=Han}/u
  const HAN_ALL = /\p{Script=Han}/gu
  const WORD = /[A-Za-z0-9]/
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
  function replaceParts(text, index, map, rest, spaced) {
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
    const add = (part) => {
      // 中文詞之間沒有空格，換成英文後要補上
      if (spaced && result && part && WORD.test(result.at(-1)) && WORD.test(part[0])) result += ' '
      result += part
    }
    for (const hit of hits) {
      if (hit.at > at) add(rest(text.slice(at, hit.at)))
      add(hit.out)
      at = hit.at + hit.key.length
    }
    if (at < text.length) add(rest(text.slice(at)))
    return result
  }

  /* ---------- 簡體 ---------- */
  let chars = new Map(), phrases = new Map(), phraseIndex = new Map()
  function loadHans(data) {
    chars = new Map(Object.entries(data?.chars || {}))
    phrases = new Map()
    for (const [key, value] of Object.entries(data?.phrases || {})) (key.length < 2 ? chars : phrases).set(key, value)
    phraseIndex = buildIndex(phrases.keys())
  }
  const hansChars = (text) => {
    let out = ''
    for (const ch of text) out += chars.get(ch) ?? ch
    return out
  }
  // 詞的結果不再逐字轉換，例如「乾坤」不可變成「干坤」
  const toHans = (text) => names.has(text) ? text : replaceParts(text, phraseIndex, phrases, hansChars, false)

  /* ---------- 英文 ---------- */
  let exact = new Map(), exactIndex = new Map()
  let buckets = new Map()   // 樣板用固定文字裡最少見的字分組，比對時只看文字裡有出現的組
  function loadEn(files) {
    exact = new Map()
    const templates = new Map()
    for (const file of files) {
      for (const [src, out] of Object.entries(file?.exact || {})) {
        if (typeof out === 'string' && out) exact.set(src.trim(), out.trim())
      }
      for (const [src, out] of Object.entries(file?.patterns || {})) {
        if (typeof out === 'string' && out) templates.set(src.trim(), out.trim())
      }
    }
    exactIndex = buildIndex(exact.keys())

    const patterns = [], count = new Map()
    for (const [src, out] of templates) {
      const parts = src.split(/\{(\d+)\}/)   // 固定文字與編號交錯
      const fixed = parts.filter((_, i) => i % 2 === 0), ids = parts.filter((_, i) => i % 2)
      const size = fixed.join('').length
      if (!size || !ids.length) continue
      const han = [...new Set(fixed.join('').match(HAN_ALL))]
      for (const ch of han) count.set(ch, (count.get(ch) || 0) + 1)
      patterns.push({ fixed, ids, out, size, han, regex: null })
    }
    patterns.sort((a, b) => b.size - a.size)
    buckets = new Map()
    patterns.forEach((p, order) => {
      p.order = order
      const head = p.han.reduce((a, b) => !a || count.get(b) < count.get(a) ? b : a, '')
      if (buckets.has(head)) buckets.get(head).push(p)
      else buckets.set(head, [p])
    })
  }

  function matchPattern(p, text) {
    const { fixed } = p, last = fixed.length - 1
    if (text.length < p.size + p.ids.length || !text.startsWith(fixed[0]) || !text.endsWith(fixed[last])) return null
    // 固定文字沒有依序出現就不必執行正規表示式
    let at = fixed[0].length
    for (let i = 1; i < last; i++) {
      at = text.indexOf(fixed[i], at)
      if (at < 0) return null
      at += fixed[i].length
    }
    p.regex ||= new RegExp('^' + fixed.map((s) => s.replace(/[\\^$.*+?()[\]{}|/-]/g, '\\$&')).join('(.+?)') + '$', 's')
    return p.regex.exec(text)
  }
  function byPattern(text) {
    const list = [...(buckets.get('') || [])]
    for (const ch of new Set(text)) if (buckets.has(ch)) list.push(...buckets.get(ch))
    list.sort((a, b) => a.order - b.order)
    for (const p of list) {
      const m = matchPattern(p, text)
      if (!m) continue
      const values = {}
      p.ids.forEach((id, i) => { values[id] ??= translate(m[i + 1]) })
      return p.out.replace(/\{(\d+)\}/g, (all, id) => values[id] ?? all)
    }
  }
  function toEn(text) {
    const core = text.trim()
    const out = exact.get(core) ?? (names.has(core) ? core : byPattern(core)) ??
      replaceParts(core, exactIndex, exact, (part) => part, true)
    const start = text.indexOf(core)
    return text.slice(0, start) + out + text.slice(start + core.length)
  }

  function translate(text) {
    if (!HAN.test(text)) return text
    let out = cache.get(text)
    if (out === undefined) {
      out = lang === 'en' ? toEn(text) : toHans(text)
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
  const getJson = (path) => fetch(BASE + path).then((r) => r.ok ? r.json() : null).catch(() => null)
  // 每拿到一份就放進 files，逾時的時候可以先用已經到的部分
  async function loadFiles(files) {
    if (lang === 'zh-Hans') {
      const data = await getJson('zh-hans.json')
      if (data) files.push(data)
      return
    }
    const index = await getJson('index.json')
    const areas = Array.isArray(index?.areas) ? index.areas : []
    await Promise.all(areas.map(async (area, i) => {
      const data = await getJson('en/' + encodeURIComponent(area) + '.json')
      if (data) files[i] = data
    }))
  }
  function build(files) {
    const list = files.filter(Boolean)
    if (!list.length) return   // 沒有資料就照原文顯示
    if (lang === 'en') loadEn(list)
    else loadHans(list[0])
    activate()
  }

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

    const files = []
    let complete = false
    const data = loadFiles(files).catch((e) => console.warn('翻譯資料載入失敗', e)).then(() => { complete = true })
    const timeout = new Promise((resolve) => setTimeout(resolve, WAIT_MS))
    timeout.then(show)   // 不論發生什麼事，時間到一定顯示畫面
    const parsed = new Promise((resolve) => {
      if (document.readyState !== 'loading') resolve()
      else document.addEventListener('readystatechange', resolve, { once: true })
    })
    Promise.all([parsed, Promise.race([data, timeout])]).then(() => {
      const late = !complete
      if (late) data.then(() => build(files)).catch(console.error)   // 逾時後才到的資料：到齊再翻一次
      build(files)
    }).catch(console.error).finally(show)
  }

  start()
  return { get lang() { return lang }, t, raw, apply, keepNames, start }
})()

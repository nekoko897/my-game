/* 問道長生 · ORPG 伺服器（零依賴，只需 Node 16+）
 * 啟動：node server.js   → 開啟 http://localhost:3000
 * 資料存於 Supabase 雲端資料庫（使用內建 https 模組）。
 * 遊戲規則與資料在 shared/game-rules.js（前端與伺服器共用）。伺服器是唯一計算與保存數值的地方。
 * HERO25=1 → 開放男女 2.5D 造型（預設關閉）。
 * HERO25ONLY=1 → 搭配 HERO25=1，只顯示男女 2.5D 造型，新帳號可首次選角。
 * REPORTS_KEY 供工作室看板讀取玩家回報與匿名營運統計（線上、註冊、登入），未設定時停用。
 * 測試用環境變數：ACCOUNT_PER_IP=0 → 不限制同一網路建立帳號的數量與間隔（預設最多 3 個、每 2 天 1 個；正式環境不要設定）。
 */
const http = require('http'), https = require('https'), fs = require('fs'), path = require('path'), crypto = require('crypto')
const PORT = process.env.PORT || 3000
// 【第二、三階段】遊戲規則與資料全部來自共用檔 shared/game-rules.js（前端載入同一份）。
// 伺服器是唯一計算與保存數值的地方：前端只送出「我要做什麼」，結果由這裡算好、存檔，再傳回前端顯示。
const R = require('./shared/game-rules.js')
const skillV2 = process.env.SKILL_V2 === '1'
const hero25 = process.env.HERO25 === '1'
// 僅轉換送出的外觀，保留存檔供回退。
const hero25Only = hero25 && process.env.HERO25ONLY === '1'
const gearLook = process.env.GEARLOOK === '1' && typeof R.gearLook === 'function'
if (skillV2) R.setSkillV2(true)
const TOWER = require('./tower.js')   // 【試煉塔】樓層地圖與 BOSS 設定
const CAVE_MAP = require('./cave.json')   // 【洞府】個人洞府地圖（由地圖產生器輸出：碰撞、設施位置）
const WORLD = require('./world.json')   // 【野外世界】15×15 棋盤、主城在正中央，第 N 圈有 8N 張地圖（共 224 張），上下左右互通（由地圖產生器輸出：碰撞、傳點、妖獸）
const ITEM_DEFS = R.ITEMS

// ===== GM 帳號 =====
// GM 道號（小寫比對）與密碼。強烈建議在部署環境用環境變數 GM_PASSWORD 設定密碼，不要把真密碼寫進程式碼。
// 一般玩家無法註冊或登入 GM 道號；只有密碼正確才會被視為 GM。
const GM_NAMES = ['gm']
const GM_PASSWORD = process.env.GM_PASSWORD || ''
const isGMKey = (k) => GM_NAMES.includes(k)
const REPORTS_KEY = String(process.env.REPORTS_KEY || '').trim()   // 工作室看板讀取玩家回報用的金鑰；未設定時停用

// ===== 測試用開關 =====
//   ACCOUNT_PER_IP=0  關閉「同一個網路最多 3 個帳號、每 2 天最多建立 1 個」限制（僅供測試；正式環境不要設定，未設定時照常限制）
const ACCOUNT_PER_IP_OFF = process.env.ACCOUNT_PER_IP === '0'

// ===== Supabase 雲端資料庫設定 =====
// 【第一階段】金鑰不再寫死在程式碼，一律從環境變數讀（Render → Environment）：
//   SUPABASE_HOST  例：xxxx.supabase.co（或改填 SUPABASE_URL：https://xxxx.supabase.co，兩者擇一）
//   SUPABASE_KEY   請用「secret key」（sb_secret_...），它只放在伺服器，不會給玩家看到
// 缺少任一個就拒絕啟動，避免伺服器在「連不上資料庫」的狀態下運作。
const SUPABASE_HOST = String(process.env.SUPABASE_HOST || process.env.SUPABASE_URL || '').trim().replace(/^https?:\/\//, '').replace(/\/.*$/, '')
const SUPABASE_KEY = String(process.env.SUPABASE_KEY || '').trim()
if (!SUPABASE_HOST || !SUPABASE_KEY) {
  console.error('【啟動失敗】缺少環境變數 SUPABASE_HOST（或 SUPABASE_URL）與 SUPABASE_KEY，請到 Render 的 Environment 設定。')
  process.exit(1)
}
if (SUPABASE_KEY.startsWith('sb_publishable_')) console.warn('【警告】SUPABASE_KEY 目前是 publishable key，建議改用 secret key（sb_secret_...），並開啟資料表的 RLS。')

const AUCTION_LOG_LIMIT = 100
let db = { players: {}, nextId: 1, auctions: [], auctionLog: [] }

// 封裝一個用來跟 Supabase 溝通的標準 HTTPS 請求函式
function supabaseRequest(method, endpoint, data = null) {
  let timer
  return new Promise((resolve, reject) => {
    const bodyStr = data ? JSON.stringify(data) : ''
    const options = {
      hostname: SUPABASE_HOST,
      path: endpoint,
      method: method,
      headers: {
        'apikey': SUPABASE_KEY,
        // 新版金鑰（sb_publishable_ / sb_secret_）不是 JWT，只能放在 apikey；舊版 JWT 金鑰（eyJ 開頭）才另外放 Authorization
        ...(SUPABASE_KEY.startsWith('eyJ') ? { 'Authorization': `Bearer ${SUPABASE_KEY}` } : {}),
        'Content-Type': 'application/json',
        ...(bodyStr ? { 'Content-Length': Buffer.byteLength(bodyStr) } : {}),
        'Prefer': 'return=minimal'
      }
    }

    const req = https.request(options, (res) => {
      res.on('error', reject)
      // 收完全部位元組再一次轉文字：整份存檔很大、會分很多段收到，逐段轉文字時切在中文字中間就會變成「�」
      // （這就是道號偶爾變成「貓���者」的原因：伺服器每次重啟讀雲端時隨機弄壞，之後又存回雲端）
      const parts = []
      res.on('data', (chunk) => { parts.push(chunk) })
      res.on('end', () => {
        const rawData = Buffer.concat(parts).toString('utf8')
        try {
          const json = rawData ? JSON.parse(rawData) : null
          resolve({ status: res.statusCode, data: json })
        } catch (e) {
          resolve({ status: res.statusCode, data: rawData })
        }
      })
    })

    req.on('error', (e) => { reject(e) })
    // 限制整次寫入時間，包含等待連線和讀取回應。
    if (method === 'PATCH') timer = setTimeout(() => {
      req.destroy()
      reject(new Error('雲端存檔逾時'))
    }, 20000)
    if (bodyStr) req.write(bodyStr)
    req.end()
  }).finally(() => clearTimeout(timer))
}

// 從 Supabase 雲端載入資料
// 【第一階段】回傳是否「確實讀到雲端」。讀不到（網路錯誤、金鑰錯誤、權限不足）時回傳 false，
// 伺服器就不會啟動，也絕不會把空白資料寫回雲端（舊版在這種情況會把全部玩家資料洗掉）。
let cloudReady = false
async function loadFromCloud() {
  try {
    const result = await supabaseRequest('GET', '/rest/v1/game_store?id=eq.main_db&select=data')
    if (result.status >= 200 && result.status < 300 && Array.isArray(result.data)) {
      const rows = result.data
      if (!rows.length) console.warn('【警告】資料表 game_store 找不到 id = main_db 的資料列，存檔會寫不進去，請先在 Supabase 建立這一列。')
      if (rows.length > 0 && rows[0].data && Object.keys(rows[0].data).length > 0) {
        db = Object.assign(db, rows[0].data)
        db.auctionLog = Array.isArray(db.auctionLog)
          ? db.auctionLog.filter(r => r !== null && typeof r === 'object' && !Array.isArray(r)).slice(0, AUCTION_LOG_LIMIT)
          : []
        console.log('成功從雲端載入遊戲資料！')
      } else {
        console.log('雲端目前資料為空，使用初始空資料')
      }
      cloudReady = true
      return true
    }
    console.error('從雲端載入失敗，HTTP 狀態碼：', result.status, result.data)
  } catch (e) {
    console.error('從雲端載入發生例外錯誤：', e.message)
  }
  return false
}

// 寫入資料到 Supabase 雲端
let dirty = false
const persist = () => { dirty = true }
let writing = null
function persistToCloud() {
  if (!cloudReady) return   // 還沒成功讀過雲端，就不准寫，避免空資料覆蓋
  if (writing || !dirty) return writing
  // 只清除本次快照的標記，寫入期間的新變更留給下一輪。
  dirty = false
  writing = writeSnapshot().finally(() => { writing = null })
  return writing
}
async function writeSnapshot() {
  try {
    const result = await supabaseRequest('PATCH', '/rest/v1/game_store?id=eq.main_db', { data: db })
    if (result.status < 200 || result.status >= 300) {
      console.error('雲端存檔失敗，HTTP 狀態碼：', result.status, result.data)
      dirty = true // 失敗時保留變更，下次重試
      return false
    }
    return true
  } catch (e) {
    console.error('雲端存檔發生例外錯誤：', e.message)
    dirty = true
    return false
  }
}
const saveInterval = setInterval(persistToCloud, 5000)
// 【第一階段】Render 重新部署／重啟時送的是 SIGTERM（本機按 Ctrl+C 是 SIGINT），兩種都要先存檔再關
let shuttingDown = false
async function shutdown(sig) {
  if (shuttingDown) return
  shuttingDown = true
  console.log(`收到 ${sig}，存檔後關閉…`)
  clearInterval(saveInterval)
  if (writing) await writing
  if (cloudReady) {
    settleAllPlay()
    dirty = true
    for (let attempt = 0; attempt < 3; attempt++) {
      if (attempt) await new Promise(resolve => setTimeout(resolve, 500))
      if (await persistToCloud()) break
    }
  }
  process.exit(0)
}
process.on('SIGINT', () => shutdown('SIGINT'))
process.on('SIGTERM', () => shutdown('SIGTERM'))

const sessions = new Map()   // 登入憑證 → 帳號與最後使用時間
const clients = new Map()    // 連線識別碼 → { res, key, token }
const playerOf = key => Object.hasOwn(db.players, key) ? db.players[key] : undefined
const reservedNames = new Set(Object.getOwnPropertyNames(Object.prototype).map(n => n.toLowerCase()))
const lookalikeLetters = {
  а: 'a', α: 'a', в: 'b', β: 'b', с: 'c', е: 'e', ε: 'e', ԍ: 'g', ɡ: 'g',
  н: 'h', η: 'h', і: 'i', ι: 'i', ј: 'j', к: 'k', κ: 'k', м: 'm', μ: 'm',
  ν: 'v', о: 'o', ο: 'o', р: 'p', ρ: 'p', ѕ: 's', т: 't', τ: 't',
  х: 'x', χ: 'x', у: 'y', υ: 'y', ζ: 'z',
}
function resemblesOfficialName(name) {
  const normalized = name.normalize('NFKC').toLowerCase()
    .replace(/[\p{Script=Cyrillic}\p{Script=Greek}ɡ]/gu, c => lookalikeLetters[c] || c)
    .replace(/[^a-z0-9\p{Script=Han}]/gu, '')
  return /(?:^|[^a-z])gm(?![a-z])/.test(normalized)
    || /官方|管理員|管理员|遊戲管理|游戏管理|客服/.test(normalized)
    || /^(天道|系統|系统)$/.test(normalized)
}
const SESSION_IDLE = 7 * 86400000
function revokeSession(token) {
  sessions.delete(token)
  for (const [id, c] of clients) if (c.token === token) {
    removeClient(id)
    c.res.end()
  }
}
function sessionKey(token) {
  const s = sessions.get(token)
  if (!s) return
  const t = now()
  if (t - s.lastUsed > SESSION_IDLE || !Object.hasOwn(db.players, s.key)) {
    revokeSession(token)
    return
  }
  s.lastUsed = t
  return s.key
}
function issueToken(key) {
  const token = crypto.randomBytes(24).toString('hex'), t = now()
  const active = []
  // 依核發順序淘汰，先排除已過期的憑證
  for (const [id, s] of sessions) if (s.key === key) {
    if (t - s.lastUsed > SESSION_IDLE) revokeSession(id)
    else active.push(id)
  }
  while (active.length >= 5) revokeSession(active.shift())
  sessions.set(token, { key, lastUsed: t })
  return token
}
setInterval(() => {
  const t = now()
  for (const [id, s] of sessions) if (t - s.lastUsed > SESSION_IDLE) revokeSession(id)
}, 3600000)
const chatHistory = [], systemHistory = [], whisperHistory = []
const chatCh = ['world', 'trade', 'sect', 'party', 'whisper']
const chatBoot = Date.now() + '-' + crypto.randomBytes(8).toString('hex')
let chatSeq = 0
function chatStamp(ch) {
  return { id: chatBoot + '-' + (++chatSeq), ch, t: now(), seq: chatSeq }
}
function loginChat(key) {
  return [...chatHistory, ...systemHistory, ...whisperHistory.filter(m => m.fromKey === key || m.toKey === key)]
    .sort((a, b) => a.seq - b.seq).map(stripKeys)
}
const lastAct = {}           // rate limit: key+action -> ts
const rnd = (a, b) => Math.floor(Math.random() * (b - a + 1)) + a
const now = () => Date.now()
const limited = (key, act, ms) => { const k = key + act, t = now(); if (lastAct[k] && t - lastAct[k] < ms) return true; lastAct[k] = t; return false }
// 【第一階段】限流紀錄每 10 分鐘清掉舊的，避免記憶體越長越大
setInterval(() => {
  const t = now()
  for (const k of Object.keys(lastAct)) if (t - lastAct[k] > 600000) delete lastAct[k]
  // 密碼與金鑰的輸錯紀錄：超過 30 分鐘沒動就清掉（鎖定時間較短，不會提早解鎖）
  for (const fails of [loginFails, reportsFails]) for (const [id, f] of fails) if (t - f.t > FAIL_EXPIRE_MS) fails.delete(id)
}, 600000)

// 【第一階段】取得玩家真實 IP：Render 前面有代理，req.socket.remoteAddress 只會拿到代理的 IP（全服共用同一個）
function clientIp(req) {
  const h = req.headers
  const xff = String(h['x-forwarded-for'] || '').split(',').map((s) => s.trim()).filter(Boolean)
  return String((process.env.TRUST_CF === '1' && h['cf-connecting-ip']) || xff[xff.length - 1] || req.socket.remoteAddress || '')
}
// 【同網路建帳號限制】把 IP 轉成「網路」識別：IPv4 用完整位址；IPv6 只取前 64 位元（前 4 組），同一台裝置換位址仍算同一個網路
function ipNetwork(ip) {
  let s = String(ip || '').trim().toLowerCase().replace(/^\[|\].*$/g, '').replace(/%.*$/, '')
  if (!s.includes(':')) return s
  // 結尾夾帶 IPv4 的寫法（例如 ::ffff:1.2.3.4）先換成兩組十六進位
  s = s.replace(/:(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/, (_, a, b, c, d) => `:${(a * 256 + +b).toString(16)}:${(c * 256 + +d).toString(16)}`)
  const halves = s.split('::')
  const head = halves[0] ? halves[0].split(':') : [], tail = halves[1] ? halves[1].split(':') : []
  const gap = 8 - head.length - tail.length
  const parts = halves.length === 2 && gap > 0 ? [...head, ...Array(gap).fill('0'), ...tail] : head
  if (halves.length > 2 || parts.length !== 8 || !parts.every((g) => /^[0-9a-f]{1,4}$/.test(g))) return s   // 格式不明：整串比對
  const g = parts.map((x) => parseInt(x, 16))
  // ::ffff:a.b.c.d 其實是 IPv4，還原後照 IPv4 比對（否則所有 IPv4 會被當成同一個網路）
  if (g.slice(0, 5).every((x) => x === 0) && g[5] === 0xffff) return [g[6] >> 8, g[6] & 255, g[7] >> 8, g[7] & 255].join('.')
  return g.slice(0, 4).map((x) => x.toString(16)).join(':') + '::/64'
}
// db.ipAccounts：網路 → [{ key: 帳號, at: 建立時間 }, …]（依建立時間由舊到新）。每個網路最多 3 個帳號，且每 48 小時最多建立 1 個
const IP_ACCOUNT_MAX = 3, IP_ACCOUNT_MS = 48 * 3600000
// 讀取某網路的紀錄並統一成陣列。相容舊資料：單一物件 { key, at } → 單元素陣列；字串（只有帳號名稱）→ at: 0（算進總數，但不擋 2 天間隔）
function ipAccountList(v) {
  return (Array.isArray(v) ? v : [v])
    .map((r) => (typeof r === 'string' ? { key: r, at: 0 } : r))
    .filter((r) => r && typeof r.key === 'string')
    .map((r) => ({ key: r.key, at: Number.isFinite(r.at) ? r.at : 0 }))
    .sort((a, b) => a.at - b.at)
}
// 移除帳號已不存在的紀錄，陣列空了就刪掉該網路（每小時一次，建立帳號時也會先清）。不可依時間刪除，否則 3 個的上限會失效
function cleanIpAccounts() {
  const recs = db.ipAccounts || {}
  for (const net of Object.keys(recs)) {
    const list = ipAccountList(recs[net]).filter((r) => Object.hasOwn(db.players, r.key))
    if (Array.isArray(recs[net]) && list.length === recs[net].length) continue   // 沒有變動
    if (list.length) recs[net] = list; else delete recs[net]
    dirty = true
  }
}
setInterval(cleanIpAccounts, 3600000)
// 【第一階段】同一道號在同一 IP 連續輸錯密碼 5 次 → 鎖 5 分鐘（防止別人一直猜密碼）
const LOGIN_MAX_FAIL = 5, LOGIN_LOCK_MS = 5 * 60000
const FAIL_EXPIRE_MS = 30 * 60000   // 距上次失敗超過這段時間就重新計數
const loginFails = new Map()   // 道號小寫與 IP → { n, until, t: 最後失敗時間 }
// 取出輸錯紀錄；沒有紀錄或已過期時回傳全新的計數
const failRecord = (fails, id) => { const f = fails.get(id); return f && now() - f.t <= FAIL_EXPIRE_MS ? f : { n: 0, until: 0, t: 0 } }
// 【工作室看板】檢查 x-reports-key 金鑰；同一 IP 連續錯 5 次鎖 10 分鐘。通過回傳 true，否則已送出錯誤回應並回傳 false
const REPORTS_LOCK_MS = 10 * 60000
const reportsFails = new Map()   // IP → { n, until, t: 最後失敗時間 }
function checkReportsKey(req, res) {
  if (!REPORTS_KEY) { json(res, 404, { error: '找不到' }); return false }
  const ip = clientIp(req), f = failRecord(reportsFails, ip)
  if (f.until > now()) { json(res, 429, { error: '金鑰錯誤次數過多，請稍後再試' }); return false }
  const got = Buffer.from(String(req.headers['x-reports-key'] || '')), want = Buffer.from(REPORTS_KEY)
  if (got.length === want.length && crypto.timingSafeEqual(got, want)) { reportsFails.delete(ip); return true }
  f.n++; f.t = now()
  if (f.n >= LOGIN_MAX_FAIL) { f.n = 0; f.until = now() + REPORTS_LOCK_MS; console.log(`[回報看板] 金鑰連錯 ${LOGIN_MAX_FAIL} 次，鎖定 10 分鐘（IP ${ip}）`) }
  reportsFails.set(ip, f)
  json(res, 403, { error: '金鑰錯誤' })
  return false
}

/* ---------- 聊天管理 ----------
 * 所有玩家聊天（含密語）都記錄在 db.chatLog（保留最近 CHAT_LOG_MAX 則，隨資料庫一起存雲端），GM 分頁可查詢。
 * 禁言：db.mutes = { 道號小寫: 解除時間(毫秒) }；被禁言的玩家無法發言（世界頻道與密語都不行）。
 * 關鍵字過濾：命中 BAD_WORDS 的字會被換成 ***；GM 紀錄裡仍保留原文（raw），方便舉證。清單請自行增減。 */
const CHAT_LOG_MAX = 500
const BAD_WORDS = ['幹你娘', '操你媽', '操你妈', '去死', '幹你', '三字經', 'fuck', 'bitch', 'shit']
const filterText = (t) => BAD_WORDS.reduce((s, w) => s.replace(new RegExp(w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'gi'), (m) => '*'.repeat(m.length)), t)
const muteLeft = (key) => { const u = (db.mutes || {})[key]; if (!u) return 0; if (u <= Date.now()) { delete db.mutes[key]; dirty = true; return 0 } return u - Date.now() }
const muteList = () => Object.keys(db.mutes || {}).map((k) => ({ name: nameOf(k), left: Math.ceil(muteLeft(k) / 60000) })).filter((m) => m.left > 0)

/* ---------- 工具 ---------- */
function hashPw(pw, salt) { return crypto.scryptSync(pw, salt, 32).toString('hex') }
// 設定新密碼：重新產生 salt 與雜湊；除了 keepToken 以外，該道號的其他登入一律失效
function setPassword(key, pw, keepToken) {
  const pl = db.players[key], salt = crypto.randomBytes(16).toString('hex')
  pl.salt = salt; pl.hash = hashPw(pw, salt); dirty = true
  for (const [t, s] of sessions) if (s.key === key && t !== keepToken) revokeSession(t)
}
// ===== 工作室營運統計（台灣日曆日） =====
const statTests = new Set(['測試隊甲', '測試隊乙', '測試隊丙', '測試隊丁', '測試隊戊', '調度測試49'])
const statPlayer = k => !isNpc(k) && !isGMKey(k) && !statTests.has(k)
const statDate = t => new Date(t + TW_OFFSET).toISOString().slice(0, 10)
function safeStats(fn) {
  try { fn() } catch (e) { console.error('營運統計錯誤', e) }
}
function validStats(s) {
  const count = n => Number.isSafeInteger(n) && n >= 0
  const record = v => v && typeof v === 'object' && !Array.isArray(v)
  if (!record(s) || !count(s.since) || s.since > now() || !count(s.logins) || !record(s.days)) return false
  let total = 0
  for (const [d, row] of Object.entries(s.days)) {
    const t = Date.parse(d)
    if (!Number.isFinite(t) || d !== statDate(t) || !record(row)) return false
    if (![row.l, row.u, row.p].every(count) || row.u > row.l) return false
    total += row.l
  }
  return total <= s.logins
}
let retainedDay
function statsDay(t) {
  const d = statDate(t)
  if (retainedDay !== d) {
    const cutoff = statDate(t - 59 * DAY_MS)
    for (const key of Object.keys(db.stats.days)) {
      if (key < cutoff) { delete db.stats.days[key]; persist() }
    }
    retainedDay = d
  }
  return d
}
function initStats() {
  if (!validStats(db.stats)) {
    db.stats = { since: now(), logins: 0, days: {} }
    persist()
    for (const pl of Object.values(db.players)) if (pl) delete pl.statDay
  }
  statsDay(now())
}
function recordLogin(key, pl) {
  if (!statPlayer(key)) return
  const d = statsDay(now()), row = db.stats.days[d] ||= { l: 0, u: 0, p: 0 }
  db.stats.logins++
  row.l++
  if (pl.statDay !== d) { row.u++; pl.statDay = d }
  persist()
}
function updatePeak() {
  safeStats(() => {
    const d = statsDay(now()), online = onlineKeys().filter(statPlayer).length
    if (online > (db.stats.days[d]?.p || 0)) {
      const row = db.stats.days[d] ||= { l: 0, u: 0, p: 0 }
      row.p = online
      persist()
    }
  })
}
// 每個帳號共用一個時鐘。改名時舊 key 已搬走，尾數仍寫回原帳號。
const playClocks = new Map()
let playDirty = false
function readPlay(pl, t) {
  const p = pl.play && typeof pl.play === 'object' && !Array.isArray(pl.play) ? pl.play : {}
  const seconds = n => Number.isFinite(n) && n >= 0 ? n : 0
  const d = statDate(t)
  return {
    a: seconds(p.a), w: seconds(p.w), d,
    da: p.d === d ? seconds(p.da) : 0, dw: p.d === d ? seconds(p.dw) : 0,
    t: seconds(p.t)
  }
}
function settlePlay(key, clock) {
  safeStats(() => {
    const tick = performance.now(), t = now()
    const elapsed = Math.min(30000, Math.max(0, tick - clock.tick))
    clock.tick = tick
    const p = readPlay(clock.pl, t)
    const field = isAway(positions.get(key), t) ? 'w' : 'a'
    // 保留小數秒，今日只算台灣午夜之後的部分。
    p[field] += elapsed / 1000
    p['d' + field] += Math.min(elapsed, (t + TW_OFFSET) % DAY_MS) / 1000
    p.t = t
    clock.pl.play = p
    playDirty = true
  })
}
function settleAllPlay() {
  for (const [key, clock] of playClocks) settlePlay(key, clock)
}
function initPlay() {
  const t = now()
  if (!Number.isSafeInteger(db.playSince) || db.playSince <= 0 || db.playSince > t) {
    db.playSince = t
    playDirty = true
  }
  setInterval(settleAllPlay, 15000)
  setInterval(() => {
    if (!playDirty) return
    persist()
    playDirty = false
  }, 60000)
}
function playersReport() {
  const t = now(), players = [], connected = new Set(onlineKeys())
  for (const [key, pl] of Object.entries(db.players)) {
    if (isNpc(key) || !pl) continue
    safeStats(() => {
      const p = readPlay(pl, t), online = connected.has(key)
      const active = Math.floor(p.a), away = Math.floor(p.w)
      const todayActive = Math.floor(p.da), todayAway = Math.floor(p.dw)
      players.push({
        name: typeof pl.name === 'string' ? pl.name : '',
        tag: isGMKey(key) ? 'gm' : statTests.has(key) ? 'test' : '',
        realm: Number.isFinite(pl.save?.realm) ? pl.save.realm : null,
        layer: Number.isFinite(pl.save?.layer) ? pl.save.layer : null,
        created: Number.isSafeInteger(pl.created) && pl.created > 0 && pl.created <= t ? pl.created : null,
        last: p.t || null, online, afk: online && isAway(positions.get(key), t),
        total: active + away, active, away, todayTotal: todayActive + todayAway, todayActive, todayAway
      })
    })
  }
  return { ok: true, now: t, since: db.playSince, players }
}
function removeClient(id) {
  const client = clients.get(id)
  if (!client) return
  updatePeak()
  clients.delete(id)
  const clock = playClocks.get(client.key)
  if (clock && !onlineKeys().includes(client.key)) {
    settlePlay(client.key, clock)
    playClocks.delete(client.key)
  }
}
function statsReport() {
  const t = now(), { since, logins, days: history } = db.stats
  const keys = onlineKeys().filter(statPlayer), online = keys.length
  const away = keys.filter(k => isAway(positions.get(k), t)).length
  const first = statDate(since), days = []
  for (let i = 13; i >= 0; i--) {
    const d = statDate(t - i * DAY_MS), row = history[d]
    days.push({ d, reg: 0, logins: d < first ? null : row?.l ?? 0,
      unique: d < first ? null : row?.u ?? 0, peak: d < first ? null : row?.p ?? 0 })
  }
  const byDate = new Map(days.map(row => [row.d, row]))
  let accounts = 0
  for (const [key, pl] of Object.entries(db.players)) {
    if (!statPlayer(key)) continue
    accounts++
    if (Number.isFinite(pl?.created) && pl.created > 0 && pl.created <= t) {
      const row = byDate.get(statDate(pl.created))
      if (row) row.reg++
    }
  }
  const today = days[days.length - 1]
  today.peak = Math.max(today.peak, online)
  return { ok: true, now: t, since, online, away, accounts, loginsTotal: logins, today, days }
}

function onlineKeys() { return [...new Set([...clients.values()].map((c) => c.key))] }
function presence() {
  // 只在世界的線上修士名單隱藏 GM，保留組隊與後台對 GM 在線狀態的判斷。
  return onlineKeys().filter((k) => !isGMKey(k)).map((k) => {
    const p = db.players[k], s = p.save || {}
    if (p.hideRealm === true) return { name: p.name, sect: s.sect || '', hidden: true }
    return { name: p.name, realm: s.realm || 0, layer: s.layer || 1, sect: s.sect || '' }
  })
}
function send(res, event, data) { res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`) }
function broadcast(event, data) { for (const c of clients.values()) send(c.res, event, data) }
function sendTo(key, event, data) { for (const c of clients.values()) if (c.key === key) send(c.res, event, data) }
function chat(msg) {
  Object.assign(msg, chatStamp(msg.ch))
  // 各自限量，避免公告洗掉玩家聊天
  if (!msg.quiet && !['party', 'sect'].includes(msg.ch)) {
    const history = msg.sys ? systemHistory : msg.toKey ? whisperHistory : chatHistory
    history.push(msg)
    if (history.length > (msg.sys ? 20 : 60)) history.shift()
  }
  if (!msg.sys) {   // 記錄到資料庫（含密語、隊伍聊天），供 GM 查詢
    db.chatLog = db.chatLog || []
    const to = msg.sect ? `[宗門·${sectName(msg.sect)}]` : msg.ch === 'trade' ? '[交易]' : msg.party ? '[隊伍]' : msg.to || null
    db.chatLog.push({ t: msg.t, ch: msg.ch, from: msg.from, to, text: msg.text, raw: msg.raw && msg.raw !== msg.text ? msg.raw : undefined })
    if (db.chatLog.length > CHAT_LOG_MAX) db.chatLog.splice(0, db.chatLog.length - CHAT_LOG_MAX)
    dirty = true
  }
  const data = stripKeys(msg)
  if (msg.ch === 'sect') {
    for (const c of clients.values()) {
      if (c.chatV2 && msg.sect && db.players[c.key]?.save?.sect === msg.sect) send(c.res, 'chat', data)
    }
  } else if (msg.party) { for (const k of msg.partyKeys) sendTo(k, 'chat', data) }
  else if (msg.toKey) { for (const k of new Set([msg.toKey, msg.fromKey])) sendTo(k, 'chat', data) }
  else broadcast('chat', data)
}
const stripKeys = (m) => ({ id: m.id, ch: m.ch, quiet: m.quiet, t: m.t, from: m.from, gm: isGMKey(m.fromKey) || undefined, to: m.to, text: m.text, sys: m.sys, recruit: m.recruit, party: m.party })   // recruit：招募訊息；party：隊伍聊天
function sysChat(text, quiet = false) { chat({ ch: 'sys', from: '天道', text, sys: true, quiet: quiet || undefined }) }
function systemMessage(text) { return stripKeys({ ...chatStamp('sys'), from: '天道', text, sys: true }) }

function chatCooldown(key, ch) {
  const t = now()
  const seconds = (action, ms) => Math.ceil((ms - (t - (lastAct[key + action] ?? -Infinity))) / 1000)
  const trade = ch === 'trade' ? seconds('chatTrade', 10000) : 0
  if (trade > 0) return `交易頻道請再等 ${trade} 秒`
  if (seconds('chat', 1000) > 0) return '說話太快了，請再等 1 秒'
  if (ch === 'recruit' && seconds('partyRecruit', 60000) > 0) return '招募每 60 秒只能發一次'
  lastAct[key + 'chat'] = t
  if (ch === 'trade') lastAct[key + 'chatTrade'] = t
  if (ch === 'recruit') lastAct[key + 'partyRecruit'] = t
}
// 傳書：伺服器發給玩家的東西（拍賣所得、退款、GM 贈送、魔蛟獎勵…）。
// 【第二階段】在這裡「直接入帳」到伺服器存檔，再通知前端顯示訊息；前端不再自己加減數值。
// pl.mail 只保留通知文字（玩家離線時，下次登入會看到），最多 50 則。
function hasStock(inv, item, qty) {
  return inv != null && Object.hasOwn(inv, item) && Number.isSafeInteger(inv[item]) && inv[item] > 0 && inv[item] >= qty
}
function creditItem(inv, item, qty) {
  const count = Object.hasOwn(inv, item) ? inv[item] : 0
  if (!Number.isSafeInteger(count) || count < 0 || !Number.isSafeInteger(qty) || qty <= 0 || !Number.isSafeInteger(count + qty)) return false
  inv[item] = count + qty
  return true
}
function mail(key, m) {
  const p = playerOf(key); if (!p) return
  const s = getSave(key)
  if (m.kind === 'stones') s.stones = Math.max(0, s.stones + (Number(m.amount) || 0))
  else if (m.kind === 'item') {
    if (!Object.hasOwn(R.ITEMS, m.item) || !creditItem(s.inventory, m.item, Number(m.qty ?? 1))) return
  }
  else if (m.kind === 'xp') s.xp = Math.min(R.required(s), s.xp + R.xpGain(s, Number(m.amount) || 0))
  else if (m.kind === 'reward') { s.stones = Math.max(0, s.stones + (Number(m.stones) || 0)); s.jade = Math.max(0, (Number(s.jade) || 0) + (Number(m.jade) || 0)) }   // 【宗門爭鋒】靈石＋仙玉
  else if (m.kind === 'contribution') {
    // 宗門貢獻（GM 贈送、宗門爭鋒結算）：有宗門才入帳；沒有宗門則不入帳，只在訊息後附提示。
    // 傳書在這裡只處理一次（寄出當下入帳），信件本身只留通知文字，不會重複入帳。
    if (s.sect) s.contribution = Math.max(0, (Number(s.contribution) || 0) + (Number(m.amount) || 0))
    else { m.text = String(m.text || '') + '（尚未加入宗門，宗門貢獻無法入帳）' }
  }
  s.v = (s.v || 0) + 1
  m.id = db.nextId++; p.mail = p.mail || []; p.mail.push(m); if (p.mail.length > 50) p.mail.splice(0, p.mail.length - 50)
  dirty = true
  sendTo(key, 'mail', { mail: [m], state: clientSave(s) })
}
// 取得玩家存檔（必要時建立新存檔，或把舊格式轉成新格式）
// 記錄已做過「補缺欄位」的存檔物件，避免每次 getSave() 都重複檢查
const patchedSaves = new WeakSet()
// 以 R.newSave() 為範本補齊同版本存檔缺少的欄位（不呼叫 R.migrate，避免刪除既有任務或資料）
function patchSave(s) {
  if (!s || typeof s !== 'object' || patchedSaves.has(s)) return false
  patchedSaves.add(s)
  const tpl = R.newSave()
  let fixed = false
  for (const [k, dv] of Object.entries(tpl)) {
    if (s[k] === undefined) {
      s[k] = dv
      fixed = true
    } else if (Array.isArray(dv)) {
      if (!Array.isArray(s[k])) { s[k] = dv; fixed = true }
    } else if (dv !== null && typeof dv === 'object') {
      if (!s[k] || typeof s[k] !== 'object' || Array.isArray(s[k])) { s[k] = dv; fixed = true }
    }
  }
  if (s.acc && typeof s.acc === 'object' && !Array.isArray(s.acc)) {
    if (s.acc.hp === undefined) { s.acc.hp = 0; fixed = true }
    if (s.acc.mp === undefined) { s.acc.mp = 0; fixed = true }
  }
  // 舊的 5 碼造型轉成完整格式（已有 6 碼或 7 碼新造型的不動）
  if (typeof s.look === 'string' && s.look.length === 5) {
    const lk = R.cleanLook(s.look)
    if (lk !== null && lk !== s.look) { s.look = lk; fixed = true }
  }
  return fixed
}
function getSave(key) {
  const p = db.players[key]
  const wasGM = p.save?.gm === true
  if (p.save && typeof p.save === 'object') p.save.gm = isGMKey(key)
  if (!p.save || p.save.fmt !== R.SAVE_FMT) { p.save = R.migrate(p.save); dirty = true }
  if (patchSave(p.save)) dirty = true
  p.save.gm = isGMKey(key)
  if (wasGM && !p.save.gm) { R.usableSkills(p.save); dirty = true }
  return p.save
}
const NPC_PREFIX = 'npc_'
const isNpc = (k) => typeof k === 'string' && k.startsWith(NPC_PREFIX)
const nameOf = (k) => (playerOf(k) || {}).name || (isNpc(k) ? k.slice(NPC_PREFIX.length) : k)
// 拍賣最低加價：目前基準價格的 10%，無條件進位，至少 1 靈石
const auctionMinInc = (price) => Math.max(1, Math.ceil(price * 0.1))
function auctionIncrement(a) {
  const base = a.bidder ? a.current : a.start
  return Math.min(auctionMinInc(base), (a.buyout ?? Infinity) - base)
}
const pubAuctions = () => db.auctions.map((a) => ({ id: a.id, seller: nameOf(a.seller), item: a.item, qty: a.qty, start: a.start, current: a.current, bidder: a.bidder ? nameOf(a.bidder) : null, buyout: a.buyout ?? null, inc: auctionIncrement(a), endsAt: a.endsAt }))
const hiddenGM = key => isGMKey(key) && db.players[key]?.gmStealth === true
const bossName = name => isGMKey(name?.toLowerCase()) ? '無名修士' : name
const pubBoss = () => ({ name: boss.name, maxHp: boss.maxHp, hp: boss.hp, alive: boss.alive, respawnAt: boss.respawnAt, top: topDamage(5).map(row => ({ ...row, name: bossName(row.name) })) })

/* ---------- 世界 Boss ---------- */
const boss = { name: '九幽魔蛟', maxHp: 50000, hp: 50000, alive: true, respawnAt: 0, damage: {}, lastHit: null }
// 世界王掉落由伺服器判定（客戶端不再自己擲）：每次出手各擲一次，境界須達 BOSS_LOOT_MIN_REALM（0 煉氣…3 元嬰）才有機會
const BOSS_LOOT_MIN_REALM = R.BOSS_LOOT_MIN_REALM, BOSS_PET_LOOT = R.BOSS_PET_LOOT   // 機率在 shared/game-rules.js
const bossMaxHpNow = () => Math.min(500000, 30000 + 20000 * Math.max(1, onlineKeys().filter(k => !hiddenGM(k)).length))   // 重生時依在線人數調整血量
function dailyBossShare(key, dmg) {
  const day = Math.floor((now() + TW_OFFSET) / DAY_MS)
  if (boss.daily?.day !== day) boss.daily = { day, damage: new Map() }
  const damage = boss.daily.damage
  const total = (damage.get(key) || 0) + dmg
  damage.set(key, total)
  return Math.min(1, total / boss.maxHp)
}
function topDamage(n) { return Object.entries(boss.damage).sort((a, b) => b[1] - a[1]).slice(0, n).map(([k, d]) => ({ name: (playerOf(k) || {}).name || k, dmg: d })) }
function atkRange(s) { const base = 8 + (s.realm || 0) * 10 + (s.layer || 1) * 2, v = Math.round(base * 0.3); return [Math.max(1, base - v), base + v] }
function killBoss() {
  if (skillV2) delete boss.fx
  boss.alive = false; boss.respawnAt = now() + 120000
  const total = Object.values(boss.damage).reduce((a, b) => a + b, 0) || 1
  const top = topDamage(1)[0]
  for (const [k, d] of Object.entries(boss.damage)) {
    const share = d / total
    // 保底獎勵（200 靈石、50 修為）只給傷害 ≥ 魔蛟最大血量 1% 的人，避免打一下就領保底
    const base = d / (boss.maxHp || 1) >= 0.01
    const stones = (base ? 200 : 0) + Math.floor(share * 3000), xp = (base ? 50 : 0) + Math.floor(share * 300)
    const swPts = base ? sectWarAdd(k, swCfg().bossPts) : 0   // 【宗門爭鋒】傷害 ≥ 1% 的參與者各加積分
    const note = base ? '' : '（傷害不足 1%，未獲得保底獎勵）'
    if (stones > 0) mail(k, { kind: 'stones', amount: stones, text: `討伐「${boss.name}」有功（傷害占比 ${Math.round(share * 100)}%），獲得靈石。${note}${swPts > 0 ? `\n⚔ 宗門爭鋒 +${swPts} 積分` : ''}` })
    else mail(k, { kind: 'stones', amount: 0, text: `討伐「${boss.name}」：傷害不足 1%，未獲得保底獎勵。` })
    const xpGot = playerOf(k) ? Math.floor(R.casualXp(getSave(k), xp)) : xp   // 【休閒模式】魔蛟修為也打折；玩家不存在時照原值
    if (xpGot > 0) mail(k, { kind: 'xp', amount: xpGot, text: `魔蛟精元入體，修為增加。${note}` })
  }
  if (boss.lastHit) mail(boss.lastHit, { kind: 'item', item: 'thunderCrystal', qty: 1, text: '你給予魔蛟最後一擊，獲得雷晶。' })
  if (top) {
    const key = Object.keys(db.players).find((k) => db.players[k].name === top.name)
    if (key) {
      mail(key, { kind: 'item', item: 'jadeSlip', qty: 1, text: '你是傷害第一，獲得破損玉簡。' })
      mail(key, { kind: 'item', item: 'divineFeed', qty: 1, text: '你是傷害第一，另獲神級寵物飼料。' })
    }
  }
  sysChat(`「${boss.name}」被眾修士合力擊殺！最後一擊：${bossName(playerOf(boss.lastHit)?.name || '?')}，傷害第一：${top ? bossName(top.name) : '?'}。`)
  broadcast('boss', pubBoss())
}
setInterval(() => {
  if (!boss.alive && now() >= boss.respawnAt) { if (skillV2) { delete boss.fx; delete boss.daily } boss.maxHp = bossMaxHpNow(); Object.assign(boss, { hp: boss.maxHp, alive: true, damage: {}, lastHit: null, respawnAt: 0 }); sysChat(`「${boss.name}」再次現世，速往魔蛟頁籤討伐！`); broadcast('boss', pubBoss()) }
}, 1000)

/* ---------- 拍賣 ---------- */
function validAuctionItem(a) {
  return Object.hasOwn(R.ITEMS, a.item) && Number.isSafeInteger(a.qty) && a.qty > 0
}
function npcBidLimit(a) {
  if (!validAuctionItem(a)) return 0
  const sell = R.ITEMS[a.item]?.sell
  return sell > 0 ? Math.floor(sell * a.qty * 1.3) : 0
}
function settleSale(a) {
  const fee = a.hours == null ? 0 : R.auctionSaleFee(a.current)
  const net = a.current - fee
  mail(a.seller, { kind: 'stones', amount: net, text: `「${nameOf(a.bidder)}」標得你的拍賣品。成交價 ${a.current}，手續費 ${fee}，實收 ${net} 靈石。` })
  mail(a.bidder, { kind: 'item', item: a.item, qty: a.qty, text: `你以 ${a.current} 靈石標得拍賣品。` })
  db.auctionLog.unshift({
    id: a.id, at: now(), item: a.item, qty: a.qty, price: a.current,
    seller: String(nameOf(a.seller)), buyer: String(nameOf(a.bidder)),
  })
  if (db.auctionLog.length > AUCTION_LOG_LIMIT) db.auctionLog.length = AUCTION_LOG_LIMIT
}

setInterval(() => {
  const t = now(); let changed = false
  db.auctions = db.auctions.filter((a) => {
    if (a.endsAt > t) return true
    changed = true; dirty = true
    if (!validAuctionItem(a)) {
      if (a.bidder && !isNpc(a.bidder)) mail(a.bidder, { kind: 'stones', amount: a.current, text: '拍賣品無效，退還靈石。' })
      return false
    }
    // 舊拍賣若已有超額的 NPC 出價，按流標退回，避免超額付款。
    if (a.bidder && (!isNpc(a.bidder) || a.current <= npcBidLimit(a))) {
      settleSale(a)
    } else if (!a.unchargedItem) mail(a.seller, { kind: 'item', item: a.item, qty: a.qty, text: '你上架的物品流拍，已退回。' })
    return false
  })
  if (changed) broadcast('auctions', pubAuctions())
}, 1000)

/* ---------- 全服拍賣 NPC 隨機上架 ----------
 * 每隔 1～5 分鐘（隨機）會有一位 NPC 上架一件物品；物品越高級，被選中的機率越低。
 * NPC 物品池排除交易所販售品與品質變體，凡品裝備仍可隨機上架。
 * 調整頻率改 NPC_LIST_MIN／NPC_LIST_MAX（秒）；調整稀有度機率改 NPC_RARITY_WEIGHT。 */
const NPC_NAMES = ['天機子', '素衣仙子', '赤霄道人', '青鸞上仙']
const NPC_LIST_MIN = 60, NPC_LIST_MAX = 300
const NPC_RARITY_WEIGHT = { '普通': 60, '精良': 25, '稀有': 10, '史詩': 3 }   // 相對權重：越高級越低
const NPC_RARITY_QTY = { '普通': [1, 6], '精良': [1, 4], '稀有': [1, 2], '史詩': [1, 1] }  // 上架數量範圍
const NPC_MAX_LISTINGS = 6                                                      // NPC 同時上架的上限
const NPC_LISTING = false // 改 true 即恢復 NPC 自動上架
let NPC_POOL = []
function loadNpcPool() {
  NPC_POOL = Object.entries(R.ITEMS)
    .filter(([, d]) => ![].concat(d.effect).some(effect => effect?.type === 'addXpPercent'))
    .filter(([id, d]) => !d.craftOnly && !d.quality && !R.SHOP_ITEMS.includes(id) && NPC_RARITY_WEIGHT[d.rarity] && d.sell > 0)
    .map(([id, d]) => ({ id, name: d.name || id, icon: d.icon || '', rarity: d.rarity, sell: d.sell, w: NPC_RARITY_WEIGHT[d.rarity] }))
  // 以「稀有度」為單位分配機率（普通約 60%、史詩約 3%…），同稀有度內平均分配，不受該稀有度道具種類多寡影響
  const cnt = {}; NPC_POOL.forEach((x) => { cnt[x.rarity] = (cnt[x.rarity] || 0) + 1 })
  NPC_POOL.forEach((x) => { x.w = NPC_RARITY_WEIGHT[x.rarity] / cnt[x.rarity] })
  console.log(`拍賣 NPC 物品池：${NPC_POOL.length} 種`)
}
loadNpcPool()
let nextNpcListAt = now() + rnd(NPC_LIST_MIN, NPC_LIST_MAX) * 1000
if (NPC_LISTING) setInterval(() => {
  const t = now()
  if (t < nextNpcListAt) return
  nextNpcListAt = t + rnd(NPC_LIST_MIN, NPC_LIST_MAX) * 1000
  if (!NPC_POOL.length || !clients.size) return                                  // 沒人在線就不上架，避免無人理會
  if (db.auctions.filter((a) => isNpc(a.seller)).length >= NPC_MAX_LISTINGS) return
  let roll = Math.random() * NPC_POOL.reduce((n, x) => n + x.w, 0)
  const pick = NPC_POOL.find((x) => (roll -= x.w) < 0) || NPC_POOL[0]
  const [qlo, qhi] = NPC_RARITY_QTY[pick.rarity]
  const qty = rnd(qlo, qhi)
  // 起標單價為出售價的 1.5～2.2 倍，首口再加至少 10%，高於最高售價加成 59%。
  const unit = Math.ceil(pick.sell * (1.5 + Math.random() * 0.7))
  const price = Math.ceil(unit * qty)
  const npc = NPC_PREFIX + NPC_NAMES[rnd(0, NPC_NAMES.length - 1)]
  db.auctions.push({ id: 'a' + db.nextId++, seller: npc, item: pick.id, qty, start: price, current: price, bidder: null, inc: auctionMinInc(price), endsAt: t + 180000 })
  dirty = true
  broadcast('auctions', pubAuctions())
  sysChat(`「${nameOf(npc)}」在拍賣場上架了 ${pick.icon}「${pick.name}」× ${qty}，起標 ${price} 靈石。`)
}, 1000)

/* ---------- 全服拍賣 NPC 隨機競標（降低頻率）---------- */
const NPC_BIDDING = false // 改 true 即恢復 NPC 自動競標
if (NPC_BIDDING) setInterval(() => {
  const t = now();
  db.auctions.forEach(a => {
    if (a.endsAt > t && !a.bidder && !isNpc(a.seller) && Math.random() < 0.01) {
      const randomNpc = NPC_NAMES[Math.floor(Math.random() * NPC_NAMES.length)];
      const rate = Math.random() < 0.7 ? 0.1 : 0.3;
      const inc = Math.ceil(a.current * rate);
      const limit = npcBidLimit(a);
      const total = a.current + inc;
      if (!limit || a.start > limit || total > limit) return;
      a.current = total;
      a.bidder = NPC_PREFIX + randomNpc;
      a.inc = auctionMinInc(a.current);
      dirty = true;
      broadcast('auctions', pubAuctions());
    }
  });
}, 5000);

/* ---------- 【組隊】隊伍、邀請、招募 ----------
 * 隊伍存在 db.parties = [{ id, leader, members: [key...] }] 與 db.partySeq，伺服器重啟後由 partyRestore 還原；邀請與申請只存在記憶體。
 * 數值在 shared/game-rules.js 的 R.PARTY 與 R.partyShare；規則端尚未提供時用下面的預設值。 */
const PARTY = Object.assign({ max: 4, range: 15, inviteMs: 60000, share: [0, 1, 0.8, 0.7, 0.6] }, R.PARTY)
const partyShare = (n) => (typeof R.partyShare === 'function' ? R.partyShare(n) : PARTY.share[Math.min(n, PARTY.share.length - 1)])
const PARTY_OFFLINE_MS = 5 * 60000   // 離線超過這段時間自動離隊
const PARTY_LEAD_MS = 60000          // 隊長離線超過這段時間，隊長交給在線成員（人仍留在隊伍）
const PARTY_BOOT_MS = 10 * 60000     // 伺服器啟動後的這段時間內，離線離隊時間也放寬為這麼長，讓大家有時間重新連線
const parties = new Map()      // 隊伍編號 -> { id, leader, members: [key...], applicants: Set<key> }
const partyOf = new Map()      // key -> 隊伍編號
const invites = new Map()      // 被邀請者 key -> Map<邀請者 key, 到期時間>
const partyOffAt = new Map()   // 離線隊員 key -> 開始離線的時間
let partySeq = 1
let partyBootAt = 0            // 伺服器啟動（還原隊伍）的時間
const partyGet = (key) => parties.get(partyOf.get(key))
// 隊伍有變動時寫回 db，跟著存檔保留
function partySave() {
  db.parties = [...parties.values()].map(({ id, leader, members }) => ({ id, leader, members: [...members] }))
  db.partySeq = partySeq
  dirty = true
}
// 啟動載入 db 後還原隊伍：略過已不存在的帳號，剩 1 人以下的隊伍丟掉；全員先視為離線，從現在開始計時
function partyRestore() {
  partyBootAt = now()
  const saved = (Array.isArray(db.parties) ? db.parties : []).filter((o) => o && Number.isSafeInteger(o.id) && Array.isArray(o.members))
  partySeq = Math.max(partySeq, Number(db.partySeq) || 1, ...saved.map((o) => o.id + 1))
  for (const { id, leader, members: keys } of saved) {
    const members = [...new Set(keys)].filter((k) => playerOf(k) && !partyOf.has(k))
    if (members.length <= 1 || parties.has(id)) continue
    parties.set(id, { id, leader: members.includes(leader) ? leader : members[0], members, applicants: new Set() })
    for (const k of members) { partyOf.set(k, id); partyOffAt.set(k, partyBootAt) }
  }
  partySave()
}
function partyInfo(pt) {
  if (!pt) return null
  const online = new Set(onlineKeys())
  return {
    leader: nameOf(pt.leader),
    members: pt.members.map((k) => {
      const s = getSave(k), on = online.has(k), me = on ? positions.get(k) : null
      return { name: nameOf(k), realm: s.realm || 0, layer: s.layer || 1, hp: s.hp, maxHp: R.maxHp(s), map: me ? me.m : null, mapName: me ? (MAPS[me.m] || {}).name || '' : '', x: me ? +me.x.toFixed(2) : null, y: me ? +me.y.toFixed(2) : null, online: on }
    }),
  }
}
function partyPush(pt) { const info = partyInfo(pt); for (const k of pt.members) sendTo(k, 'party', info) }
function partyJoin(pt, key) {
  pt.members.push(key); partyOf.set(key, pt.id)
  partySave()
  invites.delete(key)
  for (const other of parties.values()) other.applicants.delete(key)   // 已有隊伍，其他申請作廢
  partyPush(pt)
}
function partyCreate(key) {
  const pt = { id: partySeq++, leader: key, members: [], applicants: new Set() }
  parties.set(pt.id, pt)
  partyJoin(pt, key)
  return pt
}
// 離隊（主動離開、被踢、離線過久共用）：隊長離開就交給下一位；只剩 1 人時解散
function partyRemove(pt, key) {
  const drop = (k) => { partyOf.delete(k); partyOffAt.delete(k); sendTo(k, 'party', null) }
  pt.members = pt.members.filter((k) => k !== key)
  drop(key)
  if (pt.members.length <= 1) { parties.delete(pt.id); partySave(); pt.members.forEach(drop); return }
  if (pt.leader === key) pt.leader = pt.members[0]
  partySave()
  partyPush(pt)
}
// GM 改名：把隊伍資料裡的 key 換成新的
function partyRename(old, key) {
  if (key !== old) {
    const move = (map) => { if (map.has(old)) { map.set(key, map.get(old)); map.delete(old) } }
    for (const map of [partyOf, partyOffAt, invites, ...invites.values()]) move(map)
    for (const pt of parties.values()) {
      if (pt.leader === old) pt.leader = key
      pt.members = pt.members.map((k) => (k === old ? key : k))
      if (pt.applicants.delete(old)) pt.applicants.add(key)
    }
    partySave()
  }
  const pt = partyGet(key)
  if (pt) partyPush(pt)
}
// 該玩家的隊伍中「在線、同一張地圖、與妖獸距離在範圍內」的隊員（含自己）；沒有隊伍回傳空陣列
function partyNear(key, map, mon) {
  const pt = partyGet(key); if (!pt) return []
  const online = onlineKeys()
  return pt.members.filter((k) => {
    const p = positions.get(k)
    return p && p.m === map.id && online.includes(k) && Math.hypot(p.x - mon.x, p.y - mon.y) <= PARTY.range
  })
}
// 每 2 秒：清掉過期邀請、處理離線過久的隊員、更新血量與位置
function partyTick() {
  const t = now(), online = new Set(onlineKeys())
  for (const [k, list] of invites) {
    for (const [from, until] of list) if (until <= t) list.delete(from)
    if (!list.size) invites.delete(k)
  }
  const offlineMs = t - partyBootAt < PARTY_BOOT_MS ? PARTY_BOOT_MS : PARTY_OFFLINE_MS   // 剛啟動時放寬
  for (const k of [...partyOf.keys()]) {
    if (online.has(k)) { partyOffAt.delete(k); continue }
    if (!partyOffAt.has(k)) partyOffAt.set(k, t)
    else if (t - partyOffAt.get(k) > offlineMs) { const pt = partyGet(k); if (pt) partyRemove(pt, k) }
  }
  for (const pt of parties.values()) {
    if (!online.has(pt.leader) && t - (partyOffAt.get(pt.leader) ?? t) > PARTY_LEAD_MS) {
      const next = pt.members.find((k) => online.has(k))
      if (next) { pt.leader = next; partySave() }
    }
    partyPush(pt)
  }
}
setInterval(() => { try { partyTick() } catch (e) { console.error('隊伍更新錯誤：', e && e.stack || e) } }, 2000)
// /api/party/* 的處理；回傳 { ok, error? }，未知的動作回傳 null
function partyApi(key, act, b) {
  const fail = (error) => ({ ok: false, error }), done = { ok: true }
  const keyOf = (v) => String(v || '').trim().toLowerCase()
  const isOnline = (k) => !!playerOf(k) && !hiddenGM(k) && onlineKeys().includes(k)
  const full = (x) => x.members.length >= PARTY.max
  const pt = partyGet(key), leads = !!pt && pt.leader === key
  if (act === 'invite') {
    const tk = keyOf(b.name)
    if (tk === key) return fail('不能邀請自己')
    if (!isOnline(tk)) return fail('對方不在線上')
    if (pt && !leads) return fail('只有隊長能邀請')
    if (partyOf.has(tk)) return fail('對方已有隊伍')
    if (pt && full(pt)) return fail('隊伍已滿')
    if (limited(key, 'partyInvite', 2000)) return fail('操作太快，請稍後再試')
    if (!pt) partyCreate(key)
    if (!invites.has(tk)) invites.set(tk, new Map())
    invites.get(tk).set(key, now() + PARTY.inviteMs)
    sendTo(tk, 'partyInvite', { from: nameOf(key) })
    return done
  }
  if (act === 'accept' || act === 'decline') {
    const fk = keyOf(b.from), list = invites.get(key), until = list && list.get(fk)
    if (!until || until <= now()) return fail('邀請不存在或已過期')
    if (act === 'decline') {
      list.delete(fk)
      sendTo(fk, 'partyDeclined', { name: nameOf(key) })
      return done
    }
    if (pt) return fail('你已有隊伍')
    const to = partyGet(fk)
    if (!to || to.leader !== fk) { list.delete(fk); return fail('隊伍已不存在') }
    if (full(to)) return fail('隊伍已滿')
    partyJoin(to, key)
    return done
  }
  if (act === 'leave') {
    if (!pt) return fail('你沒有隊伍')
    partyRemove(pt, key)
    return done
  }
  if (act === 'kick') {
    const tk = keyOf(b.name)
    if (!leads) return fail('只有隊長能踢人')
    if (tk === key) return fail('不能踢自己')
    if (!pt.members.includes(tk)) return fail('對方不在隊伍中')
    partyRemove(pt, tk)
    sendTo(tk, 'partyKicked', {})
    return done
  }
  if (act === 'recruit') {
    if (pt && !leads) return fail('只有隊長能招募')
    if (pt && full(pt)) return fail('隊伍已滿')
    const ml = muteLeft(key)   // 招募會在世界頻道發言，同樣受禁言限制
    if (ml > 0) return fail(`你已被管理員禁言，剩餘約 ${Math.ceil(ml / 60000)} 分鐘。`)
    const cooldown = chatCooldown(key, 'recruit')
    if (cooldown) return fail(cooldown)
    const team = pt || partyCreate(key), raw = String(b.text || '').trim().slice(0, 40) || '招募隊友', name = nameOf(key)
    chat({ ch: 'recruit', from: name, fromKey: key, text: filterText(raw), raw, recruit: { leader: name, n: team.members.length, max: PARTY.max } })
    return done
  }
  if (act === 'apply') {
    const lk = keyOf(b.leader), to = partyGet(lk)
    if (pt) return fail('你已有隊伍')
    if (!to || to.leader !== lk) return fail('隊伍已不存在')
    if (full(to)) return fail('隊伍已滿')
    if (!isOnline(lk)) return fail('隊長不在線上')
    if (limited(key, 'partyApply', 5000)) return fail('操作太快，請稍後再試')
    to.applicants.add(key)
    sendTo(lk, 'partyApply', { from: nameOf(key) })
    return done
  }
  if (act === 'approve' || act === 'reject') {
    const tk = keyOf(b.name)
    if (!leads) return fail('只有隊長能處理申請')
    if (!pt.applicants.has(tk)) return fail('申請不存在')
    if (act === 'reject') { pt.applicants.delete(tk); return done }
    if (partyOf.has(tk)) { pt.applicants.delete(tk); return fail('對方已有隊伍') }
    if (full(pt)) return fail('隊伍已滿')
    if (!isOnline(tk)) return fail('對方不在線上')
    partyJoin(pt, tk)
    return done
  }
  return null
}

/* ---------- 天道公投 ----------
 * db.polls = [{ id, title, desc, options, votes: { 玩家key: 選項序號 }, start, end, closed, by }]，隨資料庫一起存雲端。
 * GM 出題，築基期以上每個帳號每則一票（可改票）；期限到由 pollTick 自動結束並公告。 */
const POLL_KEEP = 20, POLL_ACTIVE_MAX = 3, POLL_MIN_REALM = 1
// 是否仍可投票（期限已到但還沒輪到定時檢查時，也視為已結束）
const pollOpen = (poll) => !poll.closed && now() < poll.end
function pollCounts(poll) {
  const counts = poll.options.map(() => 0)
  for (const o of Object.values(poll.votes)) counts[o]++
  return counts
}
// 傳給前端的格式。進行中且尚未投票時 counts 回 null（避免從眾）；GM 永遠看得到
function pollView(poll, key) {
  const mine = Object.hasOwn(poll.votes, key) ? poll.votes[key] : null, open = pollOpen(poll)
  return {
    id: poll.id, title: poll.title, desc: poll.desc, options: poll.options,
    counts: !open || mine !== null || isGMKey(key) ? pollCounts(poll) : null, total: Object.keys(poll.votes).length,
    mine, start: poll.start, end: poll.end, closed: !open,
  }
}
// 進行中的在前，同類依開始時間新到舊
const pollList = (key) => [...(db.polls || [])].sort((a, b) => pollOpen(b) - pollOpen(a) || b.start - a.start).slice(0, POLL_KEEP).map((poll) => pollView(poll, key))
// 結束公投並公告票數最高的選項（平手全部列出）
function closePoll(poll) {
  poll.closed = true; dirty = true
  const counts = pollCounts(poll), total = Object.keys(poll.votes).length, top = Math.max(...counts)
  const result = total
    ? poll.options.filter((_, i) => counts[i] === top).map((o) => `${o}（${top} 票，${Math.round(top / total * 100)}%）`).join('、')
    : '無人投票'
  sysChat(`【天道公投】「${poll.title}」已結束，結果：${result}`)
  broadcast('poll', { id: poll.id })
}
function pollTick() { for (const poll of db.polls || []) if (!poll.closed && now() >= poll.end) closePoll(poll) }
setInterval(() => { try { pollTick() } catch (e) { console.error('天道公投檢查錯誤：', e && e.stack || e) } }, 60000)

/* ---------- 宗門共建 ----------
 * db.sectBuild = { 宗門id: { lv: { 建築id: 等級 }, prog: { 建築id: { stones, qty } }, log: [{ t, name, text }]（舊到新，最近 20 筆） } }，隨資料庫一起存雲端。
 * 建築、花費、貢獻換算都在 shared/game-rules.js；等級變動後要呼叫 sectBuildSync，加成才會生效。 */
const SECT_BUILD_LOG_MAX = 20
// 取得某宗門的建築資料（sect 必須是 R.SECTS 裡的 id），缺少的欄位補齊
function sectBuildOf(sect) {
  db.sectBuild = db.sectBuild || {}
  const o = db.sectBuild[sect] || (db.sectBuild[sect] = {})
  o.lv = o.lv || {}; o.prog = o.prog || {}; o.log = o.log || []
  for (const { id } of R.SECT_BUILD.list) {
    o.lv[id] = num(o.lv[id], 0, R.SECT_BUILD.maxLv)
    o.prog[id] = o.prog[id] || { stones: 0, qty: 0 }
  }
  return o
}
// 全部宗門的建築等級 { 宗門id: { 建築id: 等級 } }
const sectBuildLvs = () => Object.fromEntries(R.SECTS.map(({ id }) => [id, { ...sectBuildOf(id).lv }]))
const sectBuildSync = () => R.setSectBuild(sectBuildLvs())
// 玩家所屬宗門的建築資料（/api/sect/build 的內容）；散修回 null
function sectBuildInfo(key) {
  const s = getSave(key)
  if (!R.SECTS.some((x) => x.id === s.sect)) return null
  const { lv, prog, log } = sectBuildOf(s.sect)
  const cost = Object.fromEntries(R.SECT_BUILD.list.map(({ id }) => [id, R.sectBuildCost(id, lv[id] + 1)]))   // 滿級時為 null
  return { sect: s.sect, lv, prog, cost, log, left: R.sectDonateLeft(s, now()) }
}
function sectBuildLog(o, name, text) {
  o.log.push({ t: now(), name, text })
  if (o.log.length > SECT_BUILD_LOG_MAX) o.log.splice(0, o.log.length - SECT_BUILD_LOG_MAX)
}
// 捐獻靈石或材料（可同時）；成功回傳 { ok, build, gain, state }，失敗回傳 { error }
function sectDonate(key, b) {
  const s = getSave(key), fail = (error) => ({ error })
  if (!R.SECTS.some((x) => x.id === s.sect)) return fail('散修沒有宗門建築')
  const build = R.SECT_BUILD.list.find((x) => x.id === b.id)
  if (!build) return fail('沒有這座建築')
  const o = sectBuildOf(s.sect), prog = o.prog[build.id], cost = R.sectBuildCost(build.id, o.lv[build.id] + 1)
  if (!cost) return fail(`「${build.name}」已經滿級`)
  const wantStones = Number(b.stones || 0), wantQty = Number(b.qty || 0)
  if (![wantStones, wantQty].every((n) => Number.isSafeInteger(n) && n >= 0)) return fail('捐獻數量必須是正整數')
  if (!wantStones && !wantQty) return fail('請填寫捐獻數量')
  if (wantQty && !Object.hasOwn(R.ITEMS, build.mat)) return fail('無此道具')
  if (wantQty && b.item !== build.mat) return fail(`「${build.name}」只收「${R.ITEMS[build.mat].name}」`)
  // 超過這一級剩餘所需的部分不收
  const stones = Math.min(wantStones, Math.max(0, cost.stones - prog.stones)), qty = Math.min(wantQty, Math.max(0, cost.qty - prog.qty))
  if (!stones && !qty) return fail('這一級所需的數量已經足夠，不用再捐')
  // 全部檢查完才扣除（GM 物品無限，與拍賣上架相同）
  const inv = s.inventory
  if (s.stones < stones) return fail('靈石不足')
  if (qty && !hasStock(inv, build.mat, qty)) return fail('背包中的材料數量不足')
  s.stones -= stones
  if (qty && !s.gm) { inv[build.mat] -= qty; if (inv[build.mat] <= 0) delete inv[build.mat] }
  const gain = R.sectDonateAdd(s, R.donateContrib('stones', stones) + R.donateContrib('item', qty, build.mat), now())   // 套用每日上限並更新 s.sectDonate
  s.contribution = (Number(s.contribution) || 0) + gain
  s.v = (s.v || 0) + 1
  prog.stones += stones; prog.qty += qty
  const gave = [stones ? `${stones} 靈石` : '', qty ? `${R.ITEMS[build.mat].name}×${qty}` : ''].filter(Boolean).join('、')
  sectBuildLog(o, nameOf(key), `${nameOf(key)} 捐獻了 ${gave} 給 ${build.name}`)
  dirty = true
  if (prog.stones >= cost.stones && prog.qty >= cost.qty) sectBuildUp(s.sect, build)
  return { ok: true, build: sectBuildInfo(key), gain, state: clientSave(s) }
}
// 升一級：進度歸零、更新加成，通知同宗門在線成員並全服公告
function sectBuildUp(sect, build) {
  const o = sectBuildOf(sect), lv = ++o.lv[build.id]
  o.prog[build.id] = { stones: 0, qty: 0 }
  const text = `宗門「${build.name}」升至 ${lv} 級`
  sectBuildLog(o, '天道', text)
  sectBuildSync(); dirty = true
  broadcast('sectBuildLv', sectBuildLvs())   // 先讓前端更新加成，再通知成員
  for (const k of onlineKeys()) if (getSave(k).sect === sect) sendTo(k, 'sectBuild', { ...sectBuildInfo(k), logs: [[text, 'gold']] })   // logs：給前端寫進修仙日誌
  sysChat(`【宗門】${sectName(sect)}的「${build.name}」升至 ${lv} 級！`)
}

/* ---------- HTTP ---------- */
const MIME = { '.json': 'application/json; charset=utf-8', '.webmanifest': 'application/manifest+json; charset=utf-8', '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.ico': 'image/x-icon', '.gif': 'image/gif', '.mp3': 'audio/mpeg', '.wav': 'audio/wav' }
function body(req) {
  // 先把收到的位元組全部接起來再一次轉成文字：中文一個字是 3 個位元組，
  // 若逐段轉文字，剛好被切在一個字中間時會變成「�」（例：道號「貓貓者」變成「貓���者」）
  return new Promise((resolve) => {
    const parts = []; let n = 0
    req.on('data', (c) => { parts.push(c); n += c.length; if (n > 30000) { req.destroy(); resolve({}) } })
    req.on('end', () => {
      try {
        const v = JSON.parse(Buffer.concat(parts).toString('utf8') || '{}')
        resolve(v && typeof v === 'object' && !Array.isArray(v) ? v : {})   // null、陣列、數字、字串一律當作空物件
      } catch (e) { resolve({}) }
    })
  })
}
const json = (res, code, obj) => { res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8' }); res.end(JSON.stringify(obj)) }
// 【修正亂碼道號】找出道號含「�」、其餘字都對得上、密碼也正確的舊帳號，改成正確道號（只會找到唯一一個才改）
//   回傳：修好的帳號；'badpw' = 有對得上的亂碼帳號但密碼錯；null = 沒有對得上的
function repairBrokenName(key, name, pw) {
  const esc = (t) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const like = Object.entries(db.players).filter(([k, v]) => {
    if (!v || !v.name || !v.name.includes('\ufffd') || isGMKey(k)) return false
    const rx = new RegExp('^' + v.name.split(/\ufffd+/).map(esc).join('.{1,4}') + '$', 'i')
    return rx.test(name)
  })
  if (!like.length) return null
  const found = like.filter(([, v]) => hashPw(pw, v.salt) === v.hash)
  if (found.length !== 1) return 'badpw'
  const [old, pl] = found[0]
  console.log(`[道號修正] ${JSON.stringify(pl.name)} → ${name}`)
  renamePlayer(old, name)
  return pl
}
// 把帳號 old（db.players 的鍵）改成新道號 name：搬移帳號、拍賣、禁言；該帳號所有裝置登出，要用新道號＋原密碼重新登入
function renamePlayer(old, name) {
  const key = name.toLowerCase(), pl = playerOf(old)
  if (!pl) return null
  if (key !== old) { delete db.players[old]; db.players[key] = pl }
  pl.name = name
  for (const a of db.auctions) { if (a.seller === old) a.seller = key; if (a.bidder === old) a.bidder = key }
  if (db.mutes && db.mutes[old] && key !== old) { db.mutes[key] = db.mutes[old]; delete db.mutes[old] }
  // 【同網路建帳號限制】紀錄跟著改名，否則會被當成帳號已不存在而少算
  if (key !== old && db.ipAccounts) for (const net of Object.keys(db.ipAccounts)) db.ipAccounts[net] = ipAccountList(db.ipAccounts[net]).map((r) => (r.key === old ? { key, at: r.at } : r))
  // 【天道公投】投票紀錄跟著改名，否則改名後可以重複投票
  if (key !== old) for (const { votes } of db.polls || []) if (Object.hasOwn(votes, old)) { votes[key] = votes[old]; delete votes[old] }
  // 【宗門爭鋒】個人積分（鍵為「道號|宗門」，道號可能含「|」，從最後一個切開）與試煉塔已計分樓層跟著改名
  if (key !== old && db.sectWar) {
    const { pts, tower } = db.sectWar
    for (const id of Object.keys(pts || {})) {
      const i = id.lastIndexOf('|')
      if (i >= 0 && id.slice(0, i) === old) { pts[swKey(key, id.slice(i + 1))] = pts[id]; delete pts[id] }
    }
    if (tower && Object.hasOwn(tower, old)) { tower[key] = tower[old]; delete tower[old] }
  }
  for (const [t, s] of sessions) if (s.key === old) revokeSession(t)
  if (skillV2) leaveFx(old, positions.get(old))
  dropPractice(old)
  combat.delete(old)
  positions.delete(old)
  partyRename(old, key)   // 【組隊】隊伍、邀請、申請跟著改名
  if (key !== old) mjRename(old, key)   // 【小秘境】副本成員與等待中的隊友邀請跟著改名（mijingRun 在存檔裡，已隨帳號搬移）
  for (const m of whisperHistory) {
    if (m.fromKey === old) { m.fromKey = key; m.from = name }
    if (m.toKey === old) { m.toKey = key; m.to = name }
  }
  dirty = true; posDirty = true
  return pl
}
const cleanName = (n) => String(n || '').trim().replace(/[<>&"'\s]/g, '').slice(0, 12)
const num = (v, lo, hi) => Math.max(lo, Math.min(hi, Math.floor(Number(v) || 0)))

/* ---------- 地圖與即時戰鬥 ----------
 * 地圖資料以伺服器為準（MAPS），進入時傳給客戶端。座標單位為「格」（浮點數）。
 * 圖例：. 草地  , 石板地坪  = 道路  H 橋  # 樹（不可走）  ~ 水（不可走）  B 建築（不可走）  R 岩石（不可走）  W 城牆（不可走）  F 圍籬（不可走）
 * 主城（town）是安全區；每個秘境（LOCATIONS）各有一張野外地圖，妖獸由伺服器生成、移動、攻擊。
 * 【第三階段】全部由伺服器計算：妖獸氣血/位置/AI、玩家攻擊距離與冷卻、傷害（境界、宗門、增益、神識、靈寵）、
 * 功法靈力與冷卻、妖獸對玩家的傷害與重傷撤退、擊殺的修為／掉落／任務進度。前端只負責畫面。 */
const MOVE_SPEED = 5.5, MOVE_R = 0.3
const CAST_MOVE_SLACK = 1.5   // 容許詠唱開始後才抵達的移動封包
const TOWN_NPCS = [
  { id: 'character', name: '修煉導師', x: 21.5, y: 16.5, panel: 'character', color: '#5f8f5a' },   // 西北：修煉殿門前
  { id: 'market', name: '交易所掌櫃', x: 7.5, y: 14.5, panel: 'market', color: '#c9a24a' },        // 西北：坊市攤棚前
  { id: 'techniques', name: '藏經閣執事', x: 36.5, y: 22.5, panel: 'techniques', color: '#8a6bd1' }, // 北：二層樓閣門前
  { id: 'world', name: '傳訊童子', x: 63.5, y: 20.5, panel: 'world', color: '#5aa5b5' },           // 東北：掛匾正廳前
  { id: 'realm', name: '秘境引路人', x: 31.5, y: 32.5, panel: 'realm', color: '#6a4ab5' },         // 中央廣場：傳送陣旁
  { id: 'auction', name: '拍賣官', x: 44.5, y: 45.5, panel: 'auction', color: '#b35a3c' },          // 中南：大樓門口
  { id: 'pets', name: '靈寵司', x: 6.5, y: 37.5, panel: 'pets', color: '#3a9a6a' },               // 西：魚池邊沙地
  { id: 'sect', name: '宗門長老', x: 21.5, y: 51.5, panel: 'sect', color: '#4a7fb5' },            // 西南：宗門大殿台階下
  { id: 'boss', name: '鎮魔使', x: 63.5, y: 43.5, panel: 'boss', color: '#a33' },                // 東南：殿前廣場
  { id: 'cave', name: '洞府管事', x: 17.5, y: 47.5, panel: 'cave', color: '#9a7a3a' },             // 西南：涼亭前（購置、擴建、傳送洞府）
]
const TOWN_SPAWN = { x: 36.5, y: 33.5 }   // 中央噴泉南側
/* 天玄城：整張背景圖 img/new.jpg（1200×896）切成 75×56 格，每格對應原圖 16px（畫面上放大成 32px）。
 * .可走  B建築／樹叢／圍籬（不可走）  ~水（不可走）。碰撞一律以 rows 為準，前端直接貼整張圖。 */
const TOWN_ZONES = []
const TOWN_BUILDINGS = []
const TOWN_PORTALS = [{ x: 32.5, y: 30.0, name: '秘境傳送陣' }]
// 【屋頂遮擋】O = 高建築的屋頂、o = 屋簷壓到的路面：兩者都可以通行，角色走到屋頂後面時會被屋頂蓋住（前端 townRoofActs ＋ img/town-roofs.png）
const TOWN_ROWS = [
  '............BBB.......................BBB..B...BBBBBBBBBBBBBBBBBBBBBBBBBBBB',
  '............BBB...............BBBBBBBBBBB..B...BBBBBBBBBBBBBBBBBBBBBBBBBBBB',
  'BBBBBBBBBBBBBBBBBBBBBBBBB.....BBBBBBBBBB...B...BBBBBBBBBBBBBBBBBBBBBBBBBBBB',
  'BBBBBBBBBBBBBBBBBBBBBBBBB.....BBBBBBBBBB...B...BB.BB.BBBBBBBBBBBBBBBBBBBBBB',
  'BBBBBBBBBBBBBBBBBBBBBBBBB.....BBBBBBBBBB...B...BB....BBBBBBBBBBBBBBBBBBBBBB',
  'BBBBBBBBBBBBBBBBBBBBBBBBB..................B...BB....BBBBBBBBBBBBBBBBBBBBBB',
  'BBBBBBBBBBBBBBBBBBBBBBBBB..................B..BBBBBBBBBBBBBBBBBBBBBBBBBBBBB',
  'BBBBBBBBBBBBBBBBBBBBBBBBB.....................BBB...BBBBBBBBBB.BBBBB.BBBBBB',
  'BBBBBBBBBBBBBBBBBBBBBBBBBBBB...................BB....BB..BBBBB.oBBBB.BBBBB.',
  'BBBBBBBBBBBBBBBBBBBBBBBBBB~~..BB............................o.oOo.o........',
  'BBBBBBBBBBBBBBBBBBBBBBBBBBBB.BBB..........BB................OOOOOOO........',
  'BBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBB...BBBBBBBBBBBBBOOOOOOOBBBBBBBB',
  'BBB.BBB.BBB.BBBBBBBBBBBBBBBBBBBB.o.oBB..oBBB...BBBBBBBBBBBBBOOOOOOOBBBBBBBB',
  'BBB.BBB.BBB.BBBBBBBBBBBOOOOOOOO.oOOOOOOOoBBB...B....oOOOOOO.OOOOOOO.OOOOO.O',
  '...............BB.BBBBBOOOOOOOOBOOOOOOOOOOBB...B..BBoOOOOOOBBBBBBBB.OOOOOBO',
  'OOOOOOO.........BBBBBBBOOOOOOOOBOOOOOOOOOOBB...B.....BBBBBBBBBBBBBBBBBBBBBB',
  'OOOOOOO............B...OOOOOOOBBOOOOOOOOOOBB...B.....BBBBBBBBBBBBBBBBBBBBBB',
  'OOOOOOO..o......BB.....BBBBBBBBBOOOOOOOOOOBB...BBBBBBBBBBBBBBBBBBBBBBBBBBBB',
  'BBBB..B.OOO.....BBB....BBBBBBBOOOOOOOOOOOOBB........BBBBB.BBBBB.BBBBB.BBBBB',
  'BBBBBBBBBOB.....BBB....OOOOOOOOOBBBBBBBBOOBB........BBBBB.BBBBB.BBBBB..BBBB',
  'BBBBBBBBBBB.....BBo....OOOOOOOOOBBBBBBBBBBBB...............................',
  '.BBBB.BBBBB.....OOO....BBBBOOBBBBBBBBBBBBBBB...............................',
  'BBB.BBB...B.....BBB....BBBBBBBB....................BBBBBBBBBBBBBBBBBBBBBBBB',
  'BBBBBBBBB.BBB.......oooooooo................o....oBBBBBBBBBBBBBBBBBBBBBBBBB',
  'BBBBBBBBBBBBBB......OOOOOOO................oOOOOOOBBBBBBBBBBBBBBBBBBBBBBBBB',
  '..BBBBBBBBBBBB......OOOOOOO................BOOOOOOBBBBBBBBBBBBBBBBBBBBBBBBB',
  '...OOOOOOOOB........OOOOOOO.B.............BBOOOOOOBBBBBBBBBBBBBBBBBBBBBBBBB',
  'BBBOOOOOOBOo.....B..BBBBBBB.BBB...BB~~~B..BBOOOOOOBBBBBBBBBBBBBBBBBBBBBBBBB',
  'BBBOBBOBBBB....BBB.BBBBBBBBBBBBB..~~~BBB.BBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBB',
  'BBBBBBBBBBBB....BB.BBBBBBBBB.BBB..~BB~~B.BBBBBBBBBBB~~~~~~~~~~~~~~~~~~~~~~~',
  'BBBBBBB.BBB.....BBBBBBBBBB...BB...BB~~BB..BBBBBBBBBB~~~~~~~~~~~~~~~~~~~~~~~',
  'BBBBBBB.BBB....BBBBBBBBBBB...BB....BB.B...BBBBBBBBBB~~~~~~~~~~~~~~~~~~~~~~~',
  '................BBBBBBBBBB...BB...................BB~~~~~~~~~~~~~~~~~~~~~~~',
  '...................B.........BB.............B.BB..BB~~~~~~~~~BBBBB~~~~~~~~~',
  '..........B........B.........BBBB......OOOOOOOOOOOOOO~~~~~~~BBBBBB~~~~~~~~~',
  'BBBB.....BBBBBBB...B.BBBBB...BBBB......OOOOOOOOOOOOOO~BBBBBBBBBBBBBBBB.B~~~',
  '~~~~B....BBBBBBBBBBBBBBBBBBB...........OOOOOOOOOOOOOOBBBBBBBBBBBBBBBBBBB~~~',
  '~~~~B...BBBB...............BBBBBBBB....BOOOOOOOOOOOOOBBBBBBBBBBBBBBBBBBB~~~',
  '~~~~B...BBBB....................BB.....oBBBBBBBBBBBBBBBBBBBBBBBBBBBBBB.B~~~',
  'BBBB....BBBB..BBB...............BO...BBBBBBBBBBBBBBBBBBOOOO.BBBBBBBBBBBB~~~',
  '........BBBB.BBBB.o.....o.......BB...BBBBBBBBBBBBBBBBBBOBBO.BBBBBBBBBBBB~~~',
  'BBBBBBBBBBBB.BBB.OOOOOOOOOBBB~~BBBB..BBBBBBBBBBBBBBBBB.OOOO.BBBBBBB..BBB~~~',
  'BBBBBBBBBBBB.....OOOOOOOOOBB~~~BBBB...BBBBBBBBBBBBBBBB.BBBB.BB.........B~~~',
  '~~~~~~~~~~BB.....OOOOOOOOOOB~~~BBBB.....BBBBBBBBBBBBBB.BBBB.B.........BB~~~',
  '~~~~~~~~~~BB.....OOOOOOOOOOB~~~BBB......BBBBBBBBBBBBBB................BBB~~',
  'BBBBBBBBBBBB.....OOOOOOOOOOB~~~BBB.......B.....BBBBBBB.....................',
  'BBBBBBBBBBBB.....BOOOOOOOOBB~~~BBB.....oOB.BB.BBBBBBBB................BBBBB',
  '~~~~~~~~~~BB....BBBBBBBBBBBB~~~BBBB.....BB....BBB~~~~B................BB~~~',
  '~~~~~~~~~~BB....BBBB...BBBBB~~~BBB............BBB~~~~BBBBBBBB....BBBBBBB~~~',
  '~~~~~~~~~~BB.....BBB...BBB.B~~~BBB...............................BBBBBBB~~~',
  '~~~~~~~~~~BB.....B.B.......B~~~BBB...............................B.....B~~~',
  '.B.B..B...BB.....BBB....BBBB~~~BBBB....BBB....BBBBBBBBBBBBBBB....BBBBBBB~~~',
  '.B.BB.B.B.BB.....BBB....BBB.BBB........BBBB...BBBBBBBBBBBBBBB....BBBBBBB~~~',
  'BBBBBBBBBBB.....................B......BB.B...B~~~~~~~~~~~~~~B...B~BBBBB~~~',
  'BBBBBBBBBBB..B..B.B..B..B.B..B..BB.....BBBB...B~~~~~~~~~~~~~~B...BBBBBBBBB~',
  'BBBBBB.BBBB..BBBB.BB.BBBBBB.BBBBBB.....BBBBB..B~~~~~~~~~~~~~~BB.BBBBBBBBB.B'
]
/* 【主城：雲頂仙京】九座浮島＋中央傳送陣（背景 img/town-yunding.jpg、屋頂遮擋 img/town-yunding-roofs.png）。
 * 這一段會蓋掉上面舊天玄城的地圖、NPC 位置、出生點與傳送陣；想換回舊地圖，把這段刪到「雲頂仙京 結束」即可（index.html 的兩張圖也要改回）。
 * 圖例：. 可走  O 屋頂（可走，角色會被屋頂蓋住）  o 樹冠／屋簷下（可走，會被蓋住）  B 建築、樹幹、欄杆（不可走）  ~ 雲海／水（不可走） */
const TOWN_NAME = '雲頂仙京'
TOWN_ROWS.splice(0, TOWN_ROWS.length,
  '~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~.....~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~',
  '~~~~~~~~OOOOOOO~~~~~~~~~~~~~~~.............~~~~~~~~~~~~~~~~~~~~~~..~~~~~~~~',
  '~~~~~~~.OOOOOOO.~~~~~~~~~~~~...OOOOOOOOOOOOO..~~~~~~~~~~~~~~~~.......~~~~~~',
  '~~~~~~..OOOOOOO..~~~~~~~~~~~...OOOOOOOOOOOOO....~~~~~~~~~oooOOOOOOOOO..~~~~',
  '~~~~o...OOOOOOO..o~~~~~~~~~....OOOOOOOOOOOOO....o~~~~~~~..B.OOOOOOOOO...~~~',
  '~~~B..ooOOOOOOO...B~~~~~~~oo...OOOOOOOOOOOOOooooo~~~~~~.....OOOOOOOOO...~~~',
  '~~...oooOOOOOOO..o..~~~~~.B...oOOOOOOOOOOOOOoB..B.~~~~~ooo.oOOOOOOOOOoOOO~~',
  '~~.oooB.OOOOOOO.ooo......oooo.oBBBBBBBBBBBBBo.....o.....B..oBBBBBBBBBoOOO~~',
  '~...B...OOOOOOO..B......ooooo..BBBBBBBBBBBBB......oo........BBBBBBBBBoBBB~~',
  '~......oBBBBBBBo.........B.B...BBBBBBBBBBBBB...o..B.........BBBBBBBBB.BBB~~',
  '~....o..BBBBBBB.....~~~~~.ooo.B..............B.oo..~~~~.ooo............o.~~',
  '~~..ooo........ooo..~~~~~~.B.....B........B....B..~~~~~..B............oo~~~',
  '~~~..B..........B...~~~~~~......................~~~~~~~~..B...........BB~~~',
  '~~~...B.........B..~~~~~~~~~..................~~~~~~~~~~...............~~~~',
  '~~~~...............~~~~~~~~~~~~...........~~~~~~~~~~~~~~~~.............~~~~',
  '~~~~~~..........~~~~~~~~~~~~~~~~~~.....~~~~~~~~~~~~~~~~~~~~~~.........~~~~~',
  '~~~~~~~~~...~~~~~~~~~~~~~~~~~~~~~~~~...~~~~~~~~~~~~~~~~~~~~~~~~.....~~~~~~~',
  '~~~~~~~~~...~~~~~~~~~~~~~~~~~~~~~~~~...~~~~~~~~~~~~~~~~~~~~~~~~...~~~~~~~~~',
  '~~~~~~~~~...~~~~~~~~~~~~~~~~~~~~~~.....~~~~~~~~~~~~~~~~~~~~~~~~...~~~~~~~~~',
  '~~~~~~~~~...~~~~~~~~~~~~~~~~~~~~.........~~~~~~~~~~~~~~~~~~~~~~...~~~~~~~~~',
  '~~~~~~~~~...~~~~~~~~~~~~~~~~~B~............~~~B~~~~~~~~~~~~~~~~...~~~~~~~~~',
  '~~~~~OOOOOoOOO~~~~~~~~~~~~~~~................~~~~~~~~~~~~~~~OOOOoOOOOOO~~~~',
  '~~~~~OOOOOOOOO~~~~~~~~~~~~~B..................~~B~~~~~~~~~~~OOOOOOOOOOO~~~~',
  '~~~~oOOOOOOOOOo~~~~~~~~~~~~.....................~~~~~~~~~~B~OOOOOOOOOOO~~~~',
  '~~oooBBBBBBBBBo.B~~~~~~~~~.....B............B....~~~~~~~~~~oOOOOOOOOOOOoB~~',
  '~.B..BBBBBBBBB.B..~~~~~~~B...B................B...B~~~~~~~.oBBBBBBBBBBBo~~~',
  '~....BBBBBBBBB....~~~~~~~..........................~~~~~~~..BBBBBBBBBBB..~~',
  '~...........................................................BBBBBBBBBBB...~',
  '~..B......................................................................~',
  '~.........................................................................~',
  '~....B.......B...~~~~~~~~.........................~~~~~~~.................~',
  '~~.............B.~~~~~~~~B........................B~~~~~~.ooo.........ooo.~',
  '~~~oB....B.....o~~~~~~~~~~o......................o~~~~~~~~.B.BB.....BB.B.~~',
  '~~~B............B~~~~~~~~~oo...B............B...o~~~~~~~~~~.............~~~',
  '~~~~~..........~~~~~~~~~~~B..................o..~B~~~~~~~~~~~.........~~~~~',
  '~~~~~~~~~....~~~~~~~~~~~~~~~.ooo............oo~~~~~~~~~~~~~~~~~...~~~~~~~~~',
  '~~~~~~~~~...~~~~~~~~~~~~~~~~~.B.............~B~~~~~~~~~~~~~~~~~...~~~~~~~~~',
  '~~~~~~~~~...~~~~~~~~~~~~~~~~~~~...~~...~~~~~~~~~~~~~~~~~~~~~~~~.o.~~~~~~~~~',
  '~~~~~~~~~...~~~~~~~~~~~~~~~~~~~~~~~~...~~~~~~~~~~~~~~~~~~~~~OOOOoOOOO~~~~~~',
  '~~~~~~~~~...~~~~~~~~~~~~~~~~~~~~~~~~...~~~~~~~~~~~~~~~~~~~~~OOOOoOOOO~~~~~~',
  '~~~~~~o.......~~~~~~~~~~~~~~~~~~~~..........~~~~~~~~~~~~~~~.OOOOOOOOO~~~~~~',
  '~~~~.B...........~~~~~~~~~~~~~OOOOOOOOOOOOOOO~~~~~~~~~~~~.o.OOOOOOOOO.~~~~~',
  '~~~................B~~~~~~~~~.OOOOOOOOOOOOOOO.~~~~~~~~~~~oooOOOOOOOOO..~~~~',
  '~~ooo.........OOOOO.~~~~~~~~o.OOOOOOOOOOOOOOO..~~~~~~~~~B.B.OOOOOOOOO...B~~',
  '~~.B.........oOOOOOo.~~~~~~B..OOOOOOOOOOOOOOO...B~~~~~~~....OOOOOOOOO....~~',
  '~~....~~~~~.BoBBBBBo.~~~~~...oOOOOOOOOOOOOOOOoo.~~~~~~~.....OOOOOOOOO....~~',
  '~....~~~~~~~..BBBBB.......o..oBBBBBBBBBBBBBBBooo.o..........OOOOOOOOO.....~',
  '~~.B~~~~~~~~~............ooo..BBBBBBBBBBBBBBB.B.ooo.......BoBBBBBBBBBoB...~',
  '~~..o~~~~~~~..............B...BBBBBBBBBBBBBBB....B..........BBBBBBBBB.....~',
  '~~~ooo~~~~~.........~~~~~........................~~~~~~..o.............o.~~',
  '~~~.B..............~~~~~~~..oB................Bo.~~~~~~.oooB.........Booo~~',
  '~~~~........o.....o~~~~~~~~.oo.................o~~~~~~~~.B.............B.~~',
  '~~~BBBBB...ooo...~~B~~~~~~~~B..................B~~~~~~~~~.............~~~~~',
  '~~~~~.......B..~~~~~~~~~~~~~~~~..............~~~~~~~~~~~~~~........~~~~~~~~',
  '~~~~~~~~....~~~~~~~~~~~~~~~~~~~~~~~~......~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~',
  '~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~'
)
{
  const pos = { realm: [33.5, 28.5], character: [37.5, 11.5], techniques: [11.5, 12.5], world: [64.5, 11.5], market: [9.5, 28.5], auction: [65.5, 29.5], pets: [13.5, 49.5], sect: [37.5, 51.5], boss: [64.5, 50.5], cave: [17.5, 47.5] }
  const spare = [[41.5,28.5],[33.5,31.5],[41.5,31.5],[35.5,24.5],[39.5,24.5],[30.5,28.5],[44.5,28.5]]   // 之後新增、這裡沒列到的 NPC 會依序放到中央廣場
  for (const n of TOWN_NPCS) { const p = pos[n.id] || spare.shift(); if (p) { n.x = p[0]; n.y = p[1] } }
}
Object.assign(TOWN_SPAWN, { x: 37.5, y: 32.5 })   // 中央廣場、傳送陣南側
TOWN_PORTALS.splice(0, TOWN_PORTALS.length, { x: 37.5, y: 27.8, name: '秘境傳送陣', art: true })   // art：背景圖已畫好陣法，前端只疊光環動畫
// 【主城：雲頂仙京 結束】
// 【野外世界】主城東南西北四個傳點，走進去就到第一圈（煉氣期）的野外
for (const p of WORLD.town) TOWN_PORTALS.push({ x: p.x, y: p.y, name: p.name, to: p.to, ax: p.ax, ay: p.ay })

const mkTownRows = () => {
  const g = TOWN_ROWS.map((r) => r.split(''))
  // 保證出生點、NPC 與傳送陣落在可通行格
  for (const n of [...TOWN_NPCS, TOWN_SPAWN, ...TOWN_PORTALS]) {
    const tx = Math.floor(n.x), ty = Math.floor(n.y)
    if (g[ty] && g[ty][tx] && g[ty][tx] !== '.') g[ty][tx] = '.'
  }
  return g.map((r) => r.join(''))
}
const mkTownProps = () => []   // 燈籠、木桶等已畫在背景圖上，不再額外疊加
const MAPS = {}
MAPS.town = { id: 'town', name: '天玄城', rows: mkTownRows(), npcs: TOWN_NPCS, spawn: TOWN_SPAWN, theme: { g1: '#4f744d', g2: '#52784f' }, deco: { zones: TOWN_ZONES.map(({ name, x, y, w, h }) => ({ name, x, y, w, h })), buildings: TOWN_BUILDINGS, portals: TOWN_PORTALS } }
MAPS.town.deco.props = mkTownProps(MAPS.town.rows)
MAPS.town.theme = { g1: '#7cc24f', g2: '#79be4c' }
MAPS.town.name = TOWN_NAME   // 【主城：雲頂仙京】
// 【洞府】個人洞府：大家共用同一張地圖，但洞府裡的人不會廣播給別人（posList 排除），所以只看得到自己
const CAVE_EXIT = { x: 18.5, y: 48.6 }   // 走出洞府回到主城的位置（洞府管事旁）
MAPS.cave = {
  id: 'cave', name: '個人洞府', rows: CAVE_MAP.rows, npcs: CAVE_MAP.npcs, spawn: { x: CAVE_MAP.spawn[0], y: CAVE_MAP.spawn[1] }, cave: true,
  theme: { g1: '#5f8f4a', g2: '#628f4c' }, bg: 'img/cave.jpg', occ: 'img/cave-occ.png',
  deco: { portals: [{ x: CAVE_MAP.exit.x, y: CAVE_MAP.exit.y, name: '主城・雲頂仙京', to: 'town', ax: CAVE_EXIT.x, ay: CAVE_EXIT.y, kind: 's' }], cave: CAVE_MAP.spots },
}
// 【洞府自由佈置】每位玩家一份洞府地圖：以 MAPS.cave 為底，碰撞與設施依該玩家的佈局產生；依佈局內容快取，佈局改變才重算
const caveMapCache = new Map()   // key -> { ref, map, idle }；ref＝存檔裡的佈局陣列參照（每次存佈局都會換成新陣列；null＝預設佈局）
function caveMapFor(key) {
  const s = db.players[key] ? getSave(key) : null
  if (!s || typeof R.caveLayoutOf !== 'function' || typeof R.caveGrid !== 'function') return MAPS.cave   // 規則端尚未提供時沿用預設洞府
  const ref = (s.cave && s.cave.layout) || null, hit = caveMapCache.get(key)
  if (hit && hit.ref === ref) return hit.map   // 每次移動都會查，只比參照、不序列化
  const layout = R.caveLayoutOf(s) || []
  const rows = R.caveGrid(layout)
  const map = Object.assign({}, MAPS.cave, {
    rows: Array.isArray(rows) && rows.length ? rows : MAPS.cave.rows,
    npcs: typeof R.caveNpcs === 'function' ? R.caveNpcs(layout) : MAPS.cave.npcs,
    caveLayout: layout,   // 給前端畫洞府物件
  })
  const point = R.caveDummyOf?.(s) || caveSpawnOf(map)
  map.dummy = { i:0, x:Math.floor(point.x)+0.5, y:Math.floor(point.y)+0.5, name:'木樁' }
  caveMapCache.set(key, { ref, map, idle: false })
  return map
}
// 玩家離線 1～2 分鐘後清掉他的洞府快取（第一次掃到先標記，下一次仍離線才刪）
setInterval(() => {
  const online = new Set(onlineKeys())
  for (const [key, c] of caveMapCache) {
    if (online.has(key)) c.idle = false
    else if (c.idle) caveMapCache.delete(key)
    else c.idle = true
  }
}, 60000)
// 進洞府時站的位置：出生點可走就用出生點；被物件擋住時，從傳送陣前方做 BFS，取走得到且離出生點最近的格子
function caveSpawnOf(map) {
  const sp = MAPS.cave.spawn
  if (!mapCollide(map, sp.x, sp.y)) return { x: sp.x, y: sp.y }
  let best = null, bd = Infinity
  for (const [tx, ty] of reachableTiles(map.rows, { x: CAVE_MAP.exit.x, y: CAVE_MAP.exit.y - 1 })) {
    const x = tx + 0.5, y = ty + 0.5, d = Math.hypot(x - sp.x, y - sp.y)
    if (d < bd && !mapCollide(map, x, y)) { bd = d; best = { x, y } }
  }
  return best || { x: sp.x, y: sp.y }
}
// 玩家目前所在地圖：洞府用他自己的那一份，其餘地圖照舊
const mapOfPos = (key, me) => (me && me.m === 'cave' ? caveMapFor(key) : MAPS[me && me.m])

let LOCS = []
// 【野外世界】妖獸出生點：從傳點走得到、離傳點與中央 5 格以上的空地（中央可能是湖，所以從第一個傳點開始找）
function reachableTiles(rows, origin) {
  const H = rows.length, W = rows[0].length, cx = Math.floor(origin.x), cy = Math.floor(origin.y)
  const ok = (x, y) => x >= 0 && y >= 0 && x < W && y < H && '.oO'.includes(rows[y][x])
  const seen = new Set([cy * W + cx]), q = [[cx, cy]]
  for (let k = 0; k < q.length; k++) {
    const [x, y] = q[k]
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const nx = x + dx, ny = y + dy, i = ny * W + nx; if (ok(nx, ny) && !seen.has(i)) { seen.add(i); q.push([nx, ny]) } }
  }
  return q
}
function worldSpots({ rows, portals, spawn: [sx, sy] }) {
  const H = rows.length, W = rows[0].length, out = []
  // 部分預設出生點位於水中或孤島，取傳點可達區內最近的安全格。
  let spawn = { x: sx, y: sy }, best = Infinity
  for (const [x, y] of reachableTiles(rows, portals[0])) {
    if (x === Math.floor(sx) && y === Math.floor(sy) && !mapCollide({ rows }, sx, sy)) {
      best = 0
      spawn = { x: sx, y: sy }
    } else if (best > 0) {
      const d = Math.hypot(x + 0.5 - sx, y + 0.5 - sy)
      if (d < best) { best = d; spawn = { x: x + 0.5, y: y + 0.5 } }
    }
    if (rows[y][x] === '.' && Math.hypot(x + 0.5 - W / 2, y + 0.5 - H / 2) > 5 && portals.every((p) => Math.hypot(x + 0.5 - p.x, y + 0.5 - p.y) > 5)) out.push([x, y])
  }
  return { spots: out, spawn, originalSpawn: { x: sx, y: sy } }
}
const codexMon = Object.create(null)
function loadGameData() {   // 【野外世界】原本的 10 張秘境保留名稱、妖獸與掉落，併入各圈；其餘 214 張用 world.json 的新妖獸
  LOCS = R.LOCATIONS
  const old = Object.fromEntries(LOCS.map((l) => [l.id, l]))
  for (const w of WORLD.maps) {
    const loc = old[w.id] ? Object.assign({}, old[w.id], { reqRealm: w.realm }) : { id: w.id, name: w.name, icon: '🗺️', reqRealm: w.realm, desc: '', monsters: w.monsters }
    const scale = R.ringAtkScale ? R.ringAtkScale(w.ring) : 1
    // 複製妖獸再套用倍率，避免修改共用資料或重載時重複縮放。
    loc.monsters = R.withXpPills(loc.monsters, w.realm).map((m) => ({
      ...m,
      atkMin: Math.max(1, Math.round(m.atkMin * scale)),
      atkMax: Math.max(1, Math.round(m.atkMax * scale)),
    }))
    // 圖鑑沿用圈數倍率調整後的數值，同名妖獸只補上出沒地圖。
    for (const { name, icon, hp, atkMin, atkMax, exp, loot } of loc.monsters) {
      if (!codexMon[name]) codexMon[name] = { icon, realm: w.realm, hp, atkMin, atkMax, exp, loot, maps: [] }
      const maps = codexMon[name].maps
      if (maps.length < 6 && !maps.includes(w.name)) maps.push(w.name)
    }
    MAPS[w.id] = {
      id: w.id, name: w.name, loc, world: { ring: w.ring, dir: w.dir, realm: w.realm, gx: w.gx, gy: w.gy }, rows: w.rows, npcs: [], ...worldSpots(w),
      theme: { g1: '#3d5a3a', g2: '#40603d' }, bg: w.bg, occ: w.occ,
      types: loc.monsters.map((m) => ({ id: m.id, name: m.name, icon: m.icon, hp: m.hp, atkMin: m.atkMin, atkMax: m.atkMax, exp: m.exp })),
      deco: { portals: w.portals.map((p) => ({ x: p.x, y: p.y, name: p.name, to: p.to, ax: p.ax, ay: p.ay })) },
    }
  }
  console.log(`野外地圖：${WORLD.maps.length} 張（7 圈，棋盤式上下左右互通）`)
}
const mkRng = (seed) => () => { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296 }
function genField(loc, idx) {
  const W = 56, H = 36, rnd = mkRng([...loc.id].reduce((a, c) => a * 31 + c.charCodeAt(0) | 0, 7))
  const g = Array.from({ length: H }, () => Array(W).fill('.'))
  const px = 28, py = 33
  const near = (x, y, r) => Math.hypot(x - px, y - py) < r
  for (let x = 0; x < W; x++) { g[0][x] = '#'; g[H - 1][x] = '#' }
  for (let y = 0; y < H; y++) { g[y][0] = '#'; g[y][W - 1] = '#' }
  for (let i = 0; i < 12; i++) {   // 水塘
    const w = 3 + Math.floor(rnd() * 4), h = 2 + Math.floor(rnd() * 3), x0 = 2 + Math.floor(rnd() * (W - w - 4)), y0 = 2 + Math.floor(rnd() * (H - h - 8))
    for (let y = y0; y < y0 + h; y++) for (let x = x0; x < x0 + w; x++) g[y][x] = '~'
  }
  for (let i = 0; i < 150; i++) { const x = 1 + Math.floor(rnd() * (W - 2)), y = 1 + Math.floor(rnd() * (H - 2)); if (g[y][x] === '.' && !near(x, y, 5)) g[y][x] = rnd() < 0.75 ? '#' : 'R' }
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (near(x, y, 2.6) && g[y][x] === '.') g[y][x] = '='
  const sx = Math.floor(px), sy = Math.floor(py)
  // 由傳送陣向外淹水式搜尋可走區域，妖獸只生在連得到的地方
  const seen = new Set([sy * W + sx]), q = [[sx, sy]], reach = []
  while (q.length) {
    const [x, y] = q.shift(); reach.push([x, y])
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = x + dx, ny = y + dy, k = ny * W + nx
      if (nx < 0 || ny < 0 || nx >= W || ny >= H || seen.has(k) || '#~BR'.includes(g[ny][nx])) continue
      seen.add(k); q.push([nx, ny])
    }
  }
  const spots = reach.filter(([x, y]) => Math.hypot(x - px, y - py) > 9)
  const hue = (idx * 41 + 95) % 360
  return {
    id: loc.id, name: loc.name, loc, rows: g.map((r) => r.join('')),
    npcs: [{ id: 'exit', name: '傳送陣（返回主城）', x: px + 0.5, y: py + 0.5, panel: '__exit', color: '#8a6bd1' }],
    spawn: { x: px + 0.5, y: py - 1.5 }, spots,
    theme: { g1: `hsl(${hue} 28% 27%)`, g2: `hsl(${hue} 30% 30%)` },
    types: loc.monsters.map((m) => ({ id: m.id, name: m.name, icon: m.icon, hp: m.hp, atkMin: m.atkMin, atkMax: m.atkMax, exp: m.exp })),
  }
}
/* ---------- 【試煉塔】9 層，每層一張地圖、一隻守關 BOSS；打完第 N 層才能進第 N+1 層 ----------
 * 樓層地圖與 BOSS 設定在 tower.js。進度存在 db.players[key].tower = { best: 已通關的最高層 }，由伺服器判定，前端改不了。
 * BOSS 還沒設定（boss: null）的樓層，BOSS 位置放「試煉石碑」，走過去觸碰即通關；設定 BOSS 後石碑自動消失，改成要擊敗 BOSS。 */
const towerBest = (key) => ((playerOf(key) || {}).tower || {}).best || 0
const towerInfo = (key) => ({ best: towerBest(key), floors: TOWER.FLOORS.map((f) => ({ floor: f.floor, id: f.id, realm: f.realm, boss: f.boss ? f.boss.name : null, advice: f.advice || '' })) })   // 【試煉塔 BOSS】含建議
// 換圖、攻擊與擊殺結算都會統一更新版本並標記存檔。
function storyProgress(s, ev, logs) {
  return typeof R.storyEvent === 'function' && R.storyEvent(s, ev, logs)
}
// 同秒內的進度合併補查，避免最後一次達標被限流略過。
const artChecks = new WeakMap()
function checkArts(key, s, logs, force = false) {
  if (!skillV2) return
  const prev = artChecks.get(s), t = now()
  if (!force && prev && t < prev.next) {
    if (!prev.timer) prev.timer = setTimeout(() => {
      prev.timer = null
      if (playerOf(key)?.save === s) pushArtCheck(key, s)
    }, prev.next - t)
    return
  }
  if (prev?.timer) clearTimeout(prev.timer)
  artChecks.set(s, { next: t + 1000 })
  const ev = { t: 'check', towerBest: towerBest(key) }, sw = db.sectWar
  if (sw?.week && s.sect && !isGMKey(key)) ev.war = { week: sw.week, pts: swPtsOf(sw, key, s.sect) }
  // 宗印不在 artEvent 回傳的功法清單內。
  const before = s.secret?.sealWeek || ''
  return R.artEvent(s, ev, logs).length || (s.secret?.sealWeek || '') !== before
}
function pushArtCheck(key, s, force = false) {
  const logs = []
  if (checkArts(key, s, logs, force)) {
    s.v++; dirty = true
    sendTo(key, 'state', { logs, state: clientSave(s) })
  }
}
// 在 advance 更新存檔前拒絕無權施展的秘傳。
function invalidSecretCast(key, id) {
  const k = R.skillById(String(id || ''))
  if (k?.grade !== 'secret') return false
  const s = getSave(key)
  R.usableSkills(s)
  if (!R.skillReqOk(s, k)) return `「${k.name}」需達到${R.REALMS[k.req]}期方能施展。`
  if (typeof id !== 'string' || !s.arts?.load?.includes(id) || !R.knownSkills(s).includes(k)) return '目前無法施展這個功法。'
  return false
}
function towerClear(key, floor, s, logs) {
  const p = playerOf(key); if (!p) return
  const t = p.tower || (p.tower = { best: 0 })
  // 擊敗守關妖獸時才傳入存檔與紀錄，重打也計入劇情。
  if (s && floor <= t.best + 1) storyProgress(s, { t: 'tower', floor }, logs)
  if (floor !== t.best + 1) return   // 已通關過的樓層、或跳層（不可能發生）都不改進度
  t.best = floor; t.at = now(); dirty = true
  sendTo(key, 'tower', Object.assign(towerInfo(key), { justCleared: floor }))
  if (!hiddenGM(key)) sysChat(`🏯「${p.name}」通關了試煉塔第 ${floor} 層！`)
}
function loadTower() {
  for (const f of TOWER.FLOORS) {
    const rows = f.rows.map((r) => r.split(''))
    for (const pt of [f.spawn, f.exit, f.bossAt]) if (rows[pt.y] && rows[pt.y][pt.x]) rows[pt.y][pt.x] = '.'   // 保證關鍵位置可走
    const boss = f.boss ? Object.assign({ id: f.id + 'boss', icon: '👹', exp: 0, loot: [], skills: [], move: {} }, f.boss) : null   // 【試煉塔 BOSS】
    if (boss && boss.atk) { boss.atkMin = boss.atkMin || Math.round(boss.atk * 0.8); boss.atkMax = boss.atkMax || Math.round(boss.atk * 1.2) }
    const npcs = [{ id: 'exit', name: '傳送陣（返回主城）', x: f.exit.x + 0.5, y: f.exit.y + 0.5, panel: '__exit', color: '#8a6bd1' }]
    if (!boss) npcs.push({ id: 'stele', name: '試煉石碑', x: f.bossAt.x + 0.5, y: f.bossAt.y + 0.5, panel: '__towerclear', color: '#c9a24a' })
    MAPS[f.id] = {
      id: f.id, name: f.name, rows: rows.map((r) => r.join('')), npcs, bg: f.bg, tower: f, spots: [],
      spawn: { x: f.spawn.x + 0.5, y: f.spawn.y + 0.5 }, theme: { g1: '#2a2f3a', g2: '#2d3340' },
      loc: boss ? { id: f.id, name: f.name, reqRealm: 0, monsters: [boss] } : null,
      types: boss ? [{ id: boss.id, name: boss.name, icon: boss.icon, hp: boss.hp, atkMin: boss.atkMin, atkMax: boss.atkMax, exp: boss.exp, boss: true, sprite: boss.sprite || 0 }] : null,
    }
  }
  console.log(`試煉塔：${TOWER.FLOORS.length} 層（已設定 BOSS：${TOWER.FLOORS.filter((f) => f.boss).length} 層）`)
}
/* ---------- 【試煉塔 BOSS】技能 AI（每 0.1 秒由野外迴圈呼叫）BOSS_V2 ----------
 * 流程：發現玩家 → 依冷卻挑技能 →「預警」（地上紅圈，位置在出招當下鎖定）→ 預警結束才判定命中，玩家可以趁機走出紅圈。
 * 殘血技（rage: true）在血量 ≤ hpBelow（預設 20%）時施放一次；沒在施法時會間歇走動；玩家碰到 BOSS 會受到觸碰傷害。
 * BOSS 血量依同層人數增加（每多一人 +TOWER.TEAM_HP，預設 60%）；每位玩家進場起算 TOWER.TIME_LIMIT 秒（預設 600），時間到沒打倒就送回主城。
 * 所有判定都在伺服器，前端只負責畫：bcast（開始施法＋預警範圍）、bfx（技能生效）、bmax（BOSS 目前血量上限＋剩餘時間）。 */
const towerEnterAt = new Map()   // 道號 -> { m: 樓層地圖 id, t: 進場時間 }
// 只在離層時清除本人的參戰紀錄，同層移動與斷線不處理。
function leaveTower(key, mapId) {
  if (!MAPS[mapId]?.tower) return
  for (const boss of fields[mapId]?.mons || []) delete boss.dmg[key]
}
function towerTimeout(key) {   // 時間到：送回主城（不扣修為，進度保留）
  towerEnterAt.delete(key)
  const me = positions.get(key); if (!me) return
  leaveTower(key, me.m)
  clearSpot(me, key); me.m = 'town'; me.x = TOWN_SPAWN.x; me.y = TOWN_SPAWN.y; me.t = Date.now(); me.f = 'd'; posDirty = true
  const s = getSave(key); s.v = (s.v || 0) + 1; dirty = true
  sendTo(key, 'defeat', { dmg: 0, logs: [[`試煉時間已到（${Math.round((TOWER.TIME_LIMIT || 600) / 60)} 分鐘），你被傳送回主城。整理裝備再來挑戰吧！`, 'danger']], state: clientSave(s), map: townInfo(), x: TOWN_SPAWN.x, y: TOWN_SPAWN.y })
}
function towerSend(mapId, ev, data) { for (const [k, p] of positions) if (p.m === mapId && onlineKeys().includes(k)) sendTo(k, ev, data) }
const tbRoll = (atk, mul) => Math.max(1, Math.round(atk * (mul || 1) * (0.9 + Math.random() * 0.2)))
function towerBossTick(mapId, map, m, def, players, dt) {
  const t = now(), mv = def.move || {}, skills = def.skills || []
  const ai = m.ai || (m.ai = { gcd: 1.5, cds: skills.map((s) => (s.cd || 6) * (0.3 + Math.random() * 0.5)), cast: null, rageUsed: false, touch: {}, walk: 1 + Math.random() * 2, walkTo: null, walkLeft: 0, sync: 0 })
  // 血量依人數增加：有人加入就按比例補血；有人離開不降（避免出去再進來洗血）
  if (!m.maxHp) m.maxHp = def.hp
  const want = Math.round(def.hp * (1 + (TOWER.TEAM_HP != null ? TOWER.TEAM_HP : 0.6) * Math.max(0, players.filter(([, p]) => !isAway(p, t)).length - 1)))
  if (want > m.maxHp) { m.hp = m.hp * want / m.maxHp; m.maxHp = want }
  // 10 分鐘時限＋每秒同步血量上限與剩餘時間
  const limitMs = (TOWER.TIME_LIMIT || 600) * 1000
  ai.sync -= dt
  for (const [k] of players) {
    const e = towerEnterAt.get(k)
    if (!e || e.m !== mapId || t - e.last > 3000) { towerEnterAt.set(k, { m: mapId, t, last: t }); continue }   // 新進場（或離開後再進來）重新計時
    e.last = t
    if (t - e.t >= limitMs) { towerTimeout(k); continue }
    if (ai.sync <= 0) sendTo(k, 'bmax', { m: mapId, i: m.i, max: m.maxHp, left: Math.ceil((limitMs - (t - e.t)) / 1000) })
  }
  if (ai.sync <= 0) ai.sync = 1
  players = players.filter(([, p]) => !isAway(p, t))
  // 觸碰傷害：每位玩家每秒最多一次
  for (const [k, p] of players) {
    if (Math.hypot(p.x - m.x, p.y - m.y) <= (def.touchR || 1.1) && (ai.touch[k] || 0) <= t) { ai.touch[k] = t + 1000; monHit(k, def, tbRoll(def.atk, def.touch || 0.6), m); if (m.st === 2) return }
  }
  const near = players.filter(([, p]) => Math.hypot(p.x - m.x, p.y - m.y) < (def.aggro || 12))
  m.st = near.length ? 1 : 0
  if (ai.cast) {   // 施法中：等預警時間到才生效
    ai.cast.left -= dt
    if (ai.cast.left <= 0) { const c = ai.cast; ai.cast = null; ai.gcd = 1.0; towerBossResolve(mapId, map, m, def, c) }
    return
  }
  if (!near.length) {   // 附近沒人：走回原位
    ai.walkLeft = 0
    if (Math.hypot(m.x - m.sx, m.y - m.sy) > 0.3) stepMon(map, m, m.sx, m.sy, 2, dt)
    return
  }
  ai.gcd -= dt
  for (let i = 0; i < ai.cds.length; i++) ai.cds[i] -= dt
  const tgt = near.reduce((a, b) => (Math.hypot(b[1].x - m.x, b[1].y - m.y) < Math.hypot(a[1].x - m.x, a[1].y - m.y) ? b : a))
  // 殘血技：血量低於門檻時，插隊施放一次
  const ri = skills.findIndex((s) => s.rage)
  if (ri >= 0 && !ai.rageUsed && m.hp <= m.maxHp * (skills[ri].hpBelow || 0.2)) { ai.rageUsed = true; ai.walkLeft = 0; return towerBossStart(mapId, m, def, ri, tgt[1]) }
  if (ai.gcd <= 0) {
    const ready = skills.map((s, i) => i).filter((i) => !skills[i].rage && ai.cds[i] <= 0 && (skills[i].kind !== 'heal' || m.hp < m.maxHp * 0.85))
    if (ready.length) { const i = ready[Math.floor(Math.random() * ready.length)]; ai.cds[i] = skills[i].cd || 6; ai.walkLeft = 0; return towerBossStart(mapId, m, def, i, tgt[1]) }
  }
  // 間歇走動：每隔約 every 秒，往玩家附近走一小段（不離開原位 range 格）
  if (ai.walkLeft > 0) {
    ai.walkLeft -= dt
    stepMon(map, m, ai.walkTo.x, ai.walkTo.y, mv.speed || 1.8, dt)
    if (ai.walkLeft <= 0 || Math.hypot(ai.walkTo.x - m.x, ai.walkTo.y - m.y) < 0.1) { ai.walkLeft = 0; ai.walk = (mv.every || 4) * (0.7 + Math.random() * 0.6) }
  } else if ((ai.walk -= dt) <= 0) {
    const ang = Math.atan2(tgt[1].y - m.y, tgt[1].x - m.x) + (Math.random() - 0.5) * 1.8, d = 1.5 + Math.random() * 2
    let x = m.x + Math.cos(ang) * d, y = m.y + Math.sin(ang) * d
    const hx = x - m.sx, hy = y - m.sy, hd = Math.hypot(hx, hy), R = mv.range || 4
    if (hd > R) { x = m.sx + hx / hd * R; y = m.sy + hy / hd * R }
    ai.walkTo = { x, y }; ai.walkLeft = mv.dur || 1.6
  }
}
function towerBossStart(mapId, m, def, i, p) {   // 開始施法：鎖定位置、通知前端畫預警
  const sk = def.skills[i], at = [], tele = sk.tele || 1
  let line = null, to = null
  const ang = Math.atan2(p.y - m.y, p.x - m.x)
  if (sk.kind === 'bolt') { const n = sk.count || 1; for (let j = 0; j < n; j++) { const o = (j - (n - 1) / 2) * 1.3; at.push({ x: p.x - Math.sin(ang) * o, y: p.y + Math.cos(ang) * o, r: sk.r || 0.9 }) } }
  else if (sk.kind === 'aoe') at.push({ x: p.x, y: p.y, r: sk.r || 2.2 })
  else if (sk.kind === 'rain') { const n = sk.count || 3; for (let j = 0; j < n; j++) { const a = Math.random() * Math.PI * 2, d = j ? 1 + Math.random() * 2.6 : 0; at.push({ x: p.x + Math.cos(a) * d, y: p.y + Math.sin(a) * d * 0.8, r: sk.r || 1.2 }) } }
  else if (sk.kind === 'nova') at.push({ x: m.x, y: m.y, r: sk.r || 3.2 })
  else if (sk.kind === 'line') { const L = sk.len || 8; to = { x: m.x + Math.cos(ang) * L, y: m.y + Math.sin(ang) * L }; line = { x1: m.x, y1: m.y, x2: to.x, y2: to.y, w: sk.w || 0.9 } }
  else if (sk.kind === 'dash') { to = { x: p.x, y: p.y }; at.push({ x: p.x, y: p.y, r: sk.r || 1.6 }) }
  m.ai.cast = { i, left: tele, at, line, to }
  towerSend(mapId, 'bcast', { m: mapId, i: m.i, name: sk.name, kind: sk.kind, fx: sk.fx || '', rage: !!sk.rage, dur: Math.round(tele * 1000), at, line, from: { x: m.x, y: m.y } })
}
function towerBossResolve(mapId, map, m, def, c) {   // 預警結束：判定命中、播放技能
  const sk = def.skills[c.i], hit = []
  for (const [k, p] of positions) {
    if (p.m !== mapId || !onlineKeys().includes(k) || isAway(p, now())) continue
    let ok = c.at.some((a) => Math.hypot(p.x - a.x, p.y - a.y) <= a.r)
    if (!ok && c.line) {
      const L = c.line, vx = L.x2 - L.x1, vy = L.y2 - L.y1, u = Math.max(0, Math.min(1, ((p.x - L.x1) * vx + (p.y - L.y1) * vy) / (vx * vx + vy * vy || 1)))
      ok = Math.hypot(p.x - (L.x1 + vx * u), p.y - (L.y1 + vy * u)) <= L.w
    }
    if (ok) hit.push(k)
  }
  const from = { x: m.x, y: m.y }
  if (sk.kind === 'dash' && c.to && !mapCollide(map, c.to.x, c.to.y, MON_R)) { m.x = c.to.x; m.y = c.to.y }
  if (sk.heal) m.hp = Math.min(m.maxHp || def.hp, m.hp + (m.maxHp || def.hp) * sk.heal)
  if (sk.kind === 'guard') m.guardUntil = now() + (sk.sec || 5) * 1000
  towerSend(mapId, 'bfx', { m: mapId, i: m.i, kind: sk.kind, fx: sk.fx || '', rage: !!sk.rage, at: c.at, line: c.line, from, to: c.to, heal: sk.heal || 0, guard: sk.kind === 'guard' ? (sk.sec || 5) : 0 })
  if (hit.length) setTimeout(() => {
    if (skillV2 && (m.st === 2 || !fields[mapId]?.mons.includes(m))) return
    for (const k of hit) if ((positions.get(k) || {}).m === mapId) monHit(k, def, tbRoll(def.atk, sk.mul), m)
  }, 250)   // 等動畫打到才扣血
}

function makeTowerField(map) {   // 試煉塔樓層只生成一隻 BOSS，站在 bossAt、不遊蕩
  const b = map.tower.bossAt, def = map.loc.monsters[0], x = b.x + 0.5, y = b.y + 0.5
  return { mons: [{ i: 0, t: 0, x, y, sx: x, sy: y, hp: def.hp, st: 0, tg: null, cd: 1, wt: 1e9, wx: x, wy: y, rs: 0, dmg: {} }], acc: 0 }
}
const mapInfo = (m) => ({ id: m.id, name: m.name, w: m.rows[0].length, h: m.rows.length, rows: m.rows, npcs: m.npcs, speed: MOVE_SPEED, r: MOVE_R, theme: m.theme, types: m.types || null, deco: m.deco || null, bg: m.bg || null, occ: m.occ || null, world: m.world || null, tower: m.tower ? { floor: m.tower.floor } : null, trib: !!m.trib, mijing: m.mijing ? { ring: m.mijing.ring } : null, war: isWarMap(m.id), sectHome: m.sectHome || null, dummy:m.dummy, caveLayout: m.cave ? (m.caveLayout || null) : undefined })   // caveLayout：洞府佈局（只有洞府帶）；war：本週宗門爭鋒爭奪地圖；trib：渡劫台旗標，前端據此畫紅圈預警、落雷、暗色與倒數條
const tileBlocked = (m, x, y) => {
  const tx = Math.floor(x), ty = Math.floor(y)
  if (tx < 0 || ty < 0 || ty >= m.rows.length || tx >= m.rows[0].length) return true
  return '#~BRWF'.includes(m.rows[ty][tx])
}
const mapCollide = (m, x, y, r = MOVE_R) => tileBlocked(m, x - r, y - r) || tileBlocked(m, x + r, y - r) || tileBlocked(m, x - r, y + r) || tileBlocked(m, x + r, y + r)
// 安全落點用的位移：以 0.25 格為步長、最遠 4 格，由近到遠排序
const SAFE_OFFSETS = []
for (let i = -16; i <= 16; i++) for (let j = -16; j <= 16; j++) if (i * i + j * j <= 256) SAFE_OFFSETS.push([i * 0.25, j * 0.25])
SAFE_OFFSETS.sort((a, b) => Math.hypot(...a) - Math.hypot(...b))
// 把玩家放到新座標前先檢查：沒碰撞就原樣回傳；和障礙物重疊就找最近的可站位置；4 格內都沒有則回傳地圖出生點
function safeSpot(map, x, y) {
  if (!mapCollide(map, x, y)) return { x, y }
  for (const [dx, dy] of SAFE_OFFSETS) if (!mapCollide(map, x + dx, y + dy)) return { x: x + dx, y: y + dy }
  return { x: map.spawn.x, y: map.spawn.y }
}
// 把玩家座標設到 map 的 (x, y)，必要時移到旁邊的安全落點
function placeAt(me, map, x, y) { const at = safeSpot(map, x, y); me.x = at.x; me.y = at.y }
// 換地圖前一律先呼叫（所有改 me.m 的地方）：清掉只在原地圖有效的獸屍與宗門駐地進入紀錄
function clearSpot(me, key) { dropPractice(key); if (skillV2) leaveFx(key, me); combat.delete(key); delete me.corpses; delete me.homeFrom }

loadGameData()
loadTower()   // 【試煉塔】
const positions = new Map()   // key -> { x, y, f, t, m, awayReq, lastAct }（只存在記憶體，不寫入雲端）
let posDirty = false
const GATHER_MOVE_SLACK = 0.6   // 以開始請求同步後的位置為準
function markActive(p, t) {
  p.lastAct = t
  p.awayReq = 0
}
function isAway(p, t) {
  if (!p) return false
  const idle = t - p.lastAct
  // 主動操作後保留三秒反擊時間，野外另防分頁凍結而漏送離開通知。
  return (p.awayReq !== 0 && idle > 3000) || (!!MAPS[p.m]?.world && idle > 10000)
}
/* ---------- 【奇遇】野外觸發 ----------
 * 只在一般野外地圖觸發：MAPS 裡只有 world.json 產生的野外地圖帶 world（含圈數 ring 1～7）；
 * 原本的 10 張舊秘境已在 loadGameData 併入各圈，同樣帶 world.ring。主城、洞府、渡劫台、試煉塔都沒有 world，
 * 本週宗門爭鋒的爭奪地圖雖是野外地圖，但屬特殊玩法，也不觸發。
 * 萬一某張野外地圖缺 ring：依它的境界推算（第 1 圈＝煉氣期＝realm 0，所以圈數＝realm＋1），再不行就當第 1 圈。 */
function advRingOf(map) {
  if (!map || !map.world || map.tower || map.trib || map.cave || map.mijing || isWarMap(map.id)) return 0
  const r = Number(map.world.ring)
  if (Number.isInteger(r) && r >= 1 && r <= 7) return r
  const realm = Number(map.world.realm)
  return Number.isFinite(realm) ? Math.min(7, Math.max(1, Math.floor(realm) + 1)) : 1
}
// 擲一次奇遇；出現事件就標記存檔並用 SSE 推 'adv' 給該玩家，讓前端立刻跳出視窗（同時只會有一個 pending、每日上限由規則端控管）
function advTry(key, s, src, ring) {
  if (!ring || !s || typeof R.advRoll !== 'function') return null   // 規則端尚未提供時不動作
  let pending = null
  try { pending = R.advRoll(s, src, ring, now()) } catch (e) { if (!e.game) throw e; return null }
  if (!pending) return null
  s.v = (s.v || 0) + 1; dirty = true
  sendTo(key, 'adv', { pending, state: clientSave(s) })
  return pending
}
// 走動奇遇：只累積正常移動的距離（傳送、換地圖、被拉回都不經過 updatePosition 的成功路徑，所以不算），每滿 walkTiles 格擲一次
function advWalk(key, me, map, d) {
  const tiles = R.ADV && Number(R.ADV.walkTiles)
  if (!key || !(tiles > 0) || !(d > 0.001)) return
  const ring = advRingOf(map)
  if (!ring) return
  me.walk = (me.walk || 0) + d
  while (me.walk >= tiles) {
    me.walk -= tiles
    const s = getSave(key)
    if (advTry(key, s, 'walk', ring)) { me.walk = 0; break }   // 已有事件就不必再擲
  }
}
const MOVE_CHECK_R = MOVE_R - 0.01   // 只用在驗證移動：容許前端座標四捨五入到小數三位的誤差
// 線段是否可通過：沿途每 0.1 格檢查一次，終點也檢查
function pathClear(map, x0, y0, x1, y1) {
  const d = Math.hypot(x1 - x0, y1 - y0)
  for (let step = 0.1; step < d; step += 0.1) {
    const ratio = step / d
    if (mapCollide(map, x0 + (x1 - x0) * ratio, y0 + (y1 - y0) * ratio, MOVE_CHECK_R)) return false
  }
  return !mapCollide(map, x1, y1, MOVE_CHECK_R)
}
function updatePosition(me, map, nx, ny, facing, t, key) {   // key：玩家道號（給走動奇遇用，可省略）
  if (!Number.isFinite(nx) || !Number.isFinite(ny)) return null
  const dt = Math.min(500, Math.max(50, t - me.t)), maxD = MOVE_SPEED * dt / 1000 * 1.35 + 0.35   // dt 上限 500ms：容許網路延遲，避免正常走路被拉回
  const d = Math.hypot(nx - me.x, ny - me.y)
  me.t = t
  if (d > maxD || mapCollide(map, nx, ny, MOVE_CHECK_R)) return false
  // 前端是先走 X 再走 Y 的貼牆滑行，繞牆角時走 L 形；直線、先水平再垂直、先垂直再水平，有一條通過就接受
  // 脫困：目前位置已和障礙物重疊時不檢查路徑，讓卡住的人走得出來。
  // 用 MOVE_CHECK_R 判斷，正常貼牆走的人（容許 0.01 格誤差）不會被當成卡住而能穿牆
  const x0 = me.x, y0 = me.y, stuck = mapCollide(map, x0, y0, MOVE_CHECK_R)
  if (!stuck && !pathClear(map, x0, y0, nx, ny) &&
    !(pathClear(map, x0, y0, nx, y0) && pathClear(map, nx, y0, nx, ny)) &&
    !(pathClear(map, x0, y0, x0, ny) && pathClear(map, x0, ny, nx, ny))) return false
  if (d > 0.001) { posDirty = true; markActive(me, t) }
  me.x = nx; me.y = ny
  if (key) advWalk(key, me, map, d)   // 【奇遇】走動累積
  if (me.gather && Math.hypot(nx - me.gather.x, ny - me.gather.y) > GATHER_MOVE_SLACK) delete me.gather
  if (['u', 'd', 'l', 'r'].includes(facing)) me.f = facing
  return true
}
// 從出生點可達的格子中選點。只用地圖編號決定洗牌順序，重啟後編號與位置保持一致。
const nodeCache = new Map()
function nodesOf(map) {
  if (!map.world || map.mijing) return []   // 小秘境副本沒有採集點
  if (nodeCache.has(map.id)) return nodeCache.get(map.id).nodes
  const types = R.lifeNodesOf(map.world.ring)
  const herbs = types.filter(t => R.LIFE_NODES[t].kind === 'herb')
  const mines = types.filter(t => R.LIFE_NODES[t].kind === 'mine')
  const tiles = reachableTiles(map.rows, map.spawn), nodes = []
  const avoid = [map.spawn, map.originalSpawn, ...map.deco.portals]
  const rnd = mkRng([...map.id].reduce((a, c) => a * 31 + c.charCodeAt(0) | 0, 7))
  for (let j = tiles.length - 1; j > 0; j--) {
    const k = Math.floor(rnd() * (j + 1))
    ;[tiles[j], tiles[k]] = [tiles[k], tiles[j]]
  }
  function placeNodes(startGap) {
    nodes.length = 0
    for (let gap = startGap; gap >= 2 && nodes.length < 8; gap--) {
      for (const [tx, ty] of tiles) {
        const x = tx + 0.5, y = ty + 0.5
        if (avoid.some(p => Math.hypot(x - p.x, y - p.y) < 3)) continue
        if (nodes.some(p => Math.hypot(x - p.x, y - p.y) < gap)) continue
        // 半徑 0.6 格會碰到相鄰八格，邊與角都要檢查。
        if ([-1, 0, 1].some(d => tileBlocked(map, x + d, y - 1) || tileBlocked(map, x + d, y) || tileBlocked(map, x + d, y + 1))) continue
        const i = nodes.length, pool = i % 2 ? mines : herbs
        nodes.push({ i, t: pool[Math.floor(i / 2) % pool.length], x, y })
        if (nodes.length === 8) break
      }
    }
  }
  // 沿用原本的採集位置，另洗牌出生格，避免妖獸集中在傳點附近。
  placeNodes(6)
  const spots = map.spots.slice()
  for (let j = spots.length - 1; j > 0; j--) {
    const k = Math.floor(rnd() * (j + 1))
    ;[spots[j], spots[k]] = [spots[k], spots[j]]
  }
  const homes = []
  function placeHomes() {
    homes.length = 0
    for (const [tx, ty] of spots) {
      const x = tx + 0.5, y = ty + 0.5
      if (nodes.some(p => (x - p.x) ** 2 + (y - p.y) ** 2 < 7.5 ** 2)) continue
      if (homes.some(p => (x - p.x) ** 2 + (y - p.y) ** 2 < 2.5 ** 2)) continue
      homes.push({ x, y })
      if (homes.length === MON_SPAWN) break
    }
  }
  placeHomes()
  // 狹窄地圖才將採集點集中在角落，保留另一側給妖獸。
  if (homes.length < 12) {
    tiles.sort(([x, y], [u, v]) => x + y - u - v)
    placeNodes(2)
    placeHomes()
  }
  // 原八點與妖獸排定後才用獨立亂數挑樹，優先保留出生點。
  const treeRnd = mkRng([...map.id].reduce((a, c) => a * 31 + c.charCodeAt(0) | 0, 97))
  const candidates = []
  for (const [tx, ty] of tiles) {
    const x = tx + 0.5, y = ty + 0.5
    const dist2 = p => (x - p.x) ** 2 + (y - p.y) ** 2
    const d = Math.min(...nodes.map(dist2))
    if (d < 2.5 ** 2 || d > 36 || avoid.some(p => dist2(p) < 9)) continue
    if ([-1, 0, 1].some(dx => [-1, 0, 1].some(dy => tileBlocked(map, x + dx, y + dy)))) continue
    candidates.push({ x, y, rank: (d >= 9 && d <= 25 ? 0 : 1) + treeRnd() })
  }
  candidates.sort((a, b) => a.rank - b.rank)
  while (nodes.length < 11) {
    let best, loss = homes.length - 12 + 1
    for (const p of candidates) {
      if (nodes.some(n => n.i >= 8 && (p.x - n.x) ** 2 + (p.y - n.y) ** 2 < 9)) continue
      const near = homes.filter(h => (p.x - h.x) ** 2 + (p.y - h.y) ** 2 < 7.5 ** 2)
      if (near.length >= loss) continue
      best = { ...p, near }
      loss = near.length
      if (!loss) break
    }
    if (!best) break
    for (const h of best.near) homes.splice(homes.indexOf(h), 1)
    nodes.push({ i: nodes.length, t: R.treeOf(map.world.ring), x: best.x, y: best.y })
  }
  nodeCache.set(map.id, { nodes, homes })
  return nodes
}

// 啟動密鑰只供伺服器重算未採集點，輪次依帳號保留。
const nodeSecret = crypto.randomBytes(32)
const nodeRounds = new WeakMap()
const respawns = new Map()
function nodeState(key, m, i, t) {
  const id = m + ':' + i
  const active = respawns.get(key)?.get(id)
  if (active && active.end > t) {
    const { left, max, r, end } = active
    return { left, max, r, wait: left ? 0 : end - t, reset: left && left < max ? end - t : 0 }
  }
  const round = nodeRounds.get(db.players[key])?.get(id) || 0
  const hash = crypto.createHmac('sha256', nodeSecret).update(JSON.stringify([key, m, i, round])).digest()
  const { chargesMin, chargesMax } = R.GATHER
  const max = chargesMin + Math.floor(hash.readUInt32BE(0) / 2 ** 32 * (chargesMax - chargesMin + 1))
  const r = R.rollRarity(() => hash.readUInt32BE(4) / 2 ** 32)
  return { left: max, max, r, wait: 0, reset: 0 }
}

function consumeNode(key, m, i, t, { left, max, r }) {
  const id = m + ':' + i
  // 首次採集即記下下一輪，清理過期資料時不再推進輪次。
  if (left === max) {
    const player = db.players[key]
    if (!nodeRounds.has(player)) nodeRounds.set(player, new Map())
    const rounds = nodeRounds.get(player)
    rounds.set(id, (rounds.get(id) || 0) + 1)
  }
  if (!respawns.has(key)) respawns.set(key, new Map())
  left--
  respawns.get(key).set(id, { left, max, r, end: t + R.GATHER.respawnMs })
  return { left, max, r, wait: left ? 0 : R.GATHER.respawnMs, reset: left ? R.GATHER.respawnMs : 0 }
}
setInterval(() => {
  const t = now()
  for (const me of positions.values()) {
    if (!me.corpses) continue
    for (const [i, node] of me.corpses) {
      if (node.end <= t && !(me.gather?.i === i && t <= me.gather.end + 4000)) me.corpses.delete(i)
    }
  }
  for (const [key, waits] of respawns) {
    for (const [id, { end }] of waits) if (end <= t) waits.delete(id)
    if (!waits.size) respawns.delete(key)
  }
}, 60000)

// 編號全服遞增，避免不同玩家或重新連線後誤用同號獸屍。
let nextCorpse = 1000
function corpseNode({ i, t, x, y, r, end }, time) {
  return { i, t, x, y, left: 1, max: 1, r, wait: 0, reset: 0, corpse: true, ttl: end - time }
}

function dropCorpse(key, map, mon) {
  const me = positions.get(key), time = now()
  let { x, y } = mon
  if (mapCollide(map, x, y)) {
    let nearest = Infinity
    for (const [tx, ty] of reachableTiles(map.rows, map.spawn)) {
      const d = (mon.x - tx - 0.5) ** 2 + (mon.y - ty - 0.5) ** 2
      if (d < nearest) { nearest = d; x = tx + 0.5; y = ty + 0.5 }
    }
  }
  const list = me.corpses ??= new Map()
  const node = { i: nextCorpse++, t: R.corpseOf(map.world.ring), x, y, m: map.id, r: R.rollRarity(), end: time + 60000 }
  list.set(node.i, node)
  if (list.size > 8) list.delete(list.keys().next().value)
  sendTo(key, 'corpse', { m: map.id, node: corpseNode(node, time) })
}

function gather(key, me, b) {
  const { i, m, step } = b, t = now(), start = step === 'start'
  const fail = error => ({ ok: false, error })
  const stopped = { ...fail('採集已中斷，請重新開始。'), interrupted: true }
  if (!start && step !== 'finish') return fail('採集步驟無效。')
  const g = me.gather
  const finishing = !start && g && g.i === i && g.m === m && g.token === b.token
  const corpse = Number.isInteger(i) && i >= 1000
  const body = corpse && me.corpses?.get(i)
  // 期限內開始的剝皮可沿用原本的完成寬限時間。
  if (corpse && (!body || body.m !== me.m || (body.end <= t && !(finishing && t <= g.end + 4000)))) {
    return { ...fail('獸屍已消散。'), gone: true }
  }
  if (limited(key, 'gather:' + step, 100)) return fail('操作太快，請稍後再試。')
  if (!start && !finishing) return stopped
  if (me.m !== m || !Number.isInteger(i)) return fail('地圖或採集點有誤。')
  const map = MAPS[m], node = corpse ? body : nodesOf(map)[i]
  if (!node) return fail('沒有這個採集點。')
  if (start) {
    if (!updatePosition(me, map, b.x, b.y, b.f, t, key)) return fail('位置無效，請重新靠近採集點。')
  } else {
    // 同步消耗開始紀錄，避免雙開或重送時重複發獎。
    delete me.gather
    if (t > g.end + 4000 || Math.hypot(me.x - g.x, me.y - g.y) > GATHER_MOVE_SLACK) return stopped
    if (t < g.end - 120) return fail('採集時間尚未到。')
  }
  const point = corpse ? corpseNode(body, t) : nodeState(key, m, i, t), { wait } = point
  if (wait) return { ...fail('採集點尚未重生。'), wait, reset: 0 }
  if (Math.hypot(me.x - node.x, me.y - node.y) > R.GATHER.range + 0.4) return fail('離採集點太遠。')
  const s = getSave(key), c = casting.get(key)
  if (s.hp <= 0) return fail('重傷時無法採集。')
  if (c && !c.interrupted && c.end > t) return fail('詠唱中無法採集。')
  const tool = R.toolFor(s, node.t)
  if (!start && tool !== g.tool) return stopped
  try { R.gatherCheck(s, node.t) } catch (e) { if (e.game) return fail(e.message); throw e }
  if (start) {
    casting.delete(key)
    const ms = R.gatherMs(s, node.t)
    me.gather = { i, m, tool, token: b.token, end: t + ms, x: me.x, y: me.y }
    return { ok: true, ms }
  }
  const logs = [], reward = R.gatherReward(s, node.t, logs, point.r)
  checkArts(key, s, logs)
  if (corpse) me.corpses.delete(i)
  const remaining = corpse ? { left: 0, max: 1, wait: 0, reset: 0, gone: true } : consumeNode(key, m, i, t, point)
  me.gatherUntil = t + 1000   // 保留連續採集之間的短暫空檔
  s.v++; dirty = true
  advTry(key, s, 'gather', advRingOf(map))   // 【奇遇】採集（含伐木、剝皮）成功後擲一次
  return { ok: true, ...reward, i, ...remaining, logs, state: clientSave(s) }
}

function activePetId(s) {
  if (!s?.activePet || !Array.isArray(s.pets)) return
  const id = s.pets.find(p => p?.uid === s.activePet)?.tpl
  if (id && R.PET_TEMPLATES?.some(t => t.id === id)) return id
}
// 外型代號依武器與護甲快取，裝備沒變就不重算
const gearCache = new WeakMap()
function gearView(s) {
  if (!gearLook || !s?.equipped) return ''
  const { weapon, armor } = s.equipped
  const cached = gearCache.get(s)
  if (cached && cached.weapon === weapon && cached.armor === armor) return cached.gv
  const gv = R.gearLook(s.equipped)
  gearCache.set(s, { weapon, armor, gv })
  return gv
}
function needsLook(pl) {
  return hero25Only && pl.lookPending === true && !pl.save?.look
}
function clientLook(s) {
  const look = s?.look || null
  if (hero25Only && typeof R.outfitOf === 'function') {
    const outfit = R.outfitOf(s || {})
    const prefix = R.OUTFITS?.find(o => o.id === outfit)?.look
    if (prefix) return { outfit, look: prefix + (look?.slice(1, 6) || '00000') + '1', look25: 1 }
  }
  if (hero25Only && (look === null || look.startsWith('m') || look.startsWith('f'))) {
    return { look: look === null ? 'm000001' : look.slice(0, 6) + '1', look25: 1 }
  }
  return { look, look25: hero25 ? (s?.look25 || null) : null }
}
// 普攻只暫存到下一批，送出前再核對連線與地圖，私人洞府不廣播。
const pendingSwings = new Map()
function queueSwing(key, me, hit) {
  if (!gearLook || me.m === 'cave' || !hit || limited(key, 'swing', 250)) return
  if (!pendingSwings.size) setTimeout(flushSwings, 60)
  pendingSwings.set(key, { me, map: me.m, x: +hit.mx.toFixed(2), y: +hit.my.toFixed(2) })
}
function flushSwings() {
  const live = [...clients.values()].filter(({ res }) => !res.destroyed && !res.writableEnded)
  const online = new Set(live.map(c => c.key))
  const groups = new Map()
  for (const [key, { me, map, x, y }] of pendingSwings) {
    if (!online.has(key) || positions.get(key) !== me || me.m !== map) continue
    if (!groups.has(map)) groups.set(map, new Map())
    groups.get(map).set(key, { name: db.players[key].name, x, y })
  }
  pendingSwings.clear()
  for (const { key, res } of live) {
    const map = positions.get(key)?.m, group = groups.get(map)
    if (!group || res.writableNeedDrain) continue
    const list = []
    for (const [actor, swing] of group) if (actor !== key) list.push(swing)
    if (list.length) send(res, 'swing', { map, list })
  }
}

function posList() {
  const online = new Set(onlineKeys())
  return [...positions.entries()].filter(([k, p]) => p.m !== 'cave' && online.has(k) && !hiddenGM(k)).map(([k, p]) => posRow(k, p))
}
function posRow(k, p) {
  const { name, save } = db.players[k]
  const gv = gearView(save)
  const { look, look25 } = clientLook(save)
  return { n: name, x: +p.x.toFixed(2), y: +p.y.toFixed(2), f: p.f, m: p.m, pt: activePetId(save),
    lk: look || undefined, ...(look25 === 1 && { l25: 1 }), tt: save?.title || undefined, ...(gv && { gv }) }
}
function ownPos(key, list) {
  const me = positions.get(key)
  return isGMKey(key) && me && (hiddenGM(key) || me.m === 'cave') ? [...list, posRow(key, me)] : list
}
const ensurePos = (key) => { if (!positions.has(key)) { positions.set(key, { x: TOWN_SPAWN.x, y: TOWN_SPAWN.y, f: 'd', t: Date.now(), m: 'town', awayReq: 0, lastAct: now() }); posDirty = true } return positions.get(key) }
const townInfo = () => mapInfo(MAPS.town)
// 【世界地圖】M 鍵大地圖用的資料：每張地圖的位置、圈數、境界、妖獸、相連的傳點（不含碰撞與掉落）
let WORLD_INFO = null
function worldInfo() {   // warMaps：本週宗門爭鋒爭奪地圖（每次即時帶上，其餘內容快取）
  const warMaps = (db.sectWar && Array.isArray(db.sectWar.maps)) ? db.sectWar.maps.slice() : []
  const sectHomes = Object.entries(R.SECT_HOMES).map(([sect, { map, name }]) => ({ sect, map, name }))   // 【宗門駐地】map：入口所在的野外地圖
  return Object.assign({}, worldInfoBase(), { warMaps, sectHomes })
}
function worldInfoBase() {
  if (WORLD_INFO) return WORLD_INFO
  const cells = WORLD.maps.map((w) => ({ id: w.id, name: w.name, gx: w.gx, gy: w.gy, ring: w.ring, realm: w.realm, bg: w.bg, w: w.rows[0].length, h: w.rows.length,
    links: w.portals.map((p) => p.to), mons: ((MAPS[w.id] && MAPS[w.id].types) || []).map((t) => ({ n: t.name, i: t.icon, hp: t.hp, exp: t.exp })) }))
  cells.push({ id: 'town', name: TOWN_NAME, gx: 0, gy: 0, ring: 0, realm: -1, bg: 'img/town-yunding.jpg', w: MAPS.town.rows[0].length, h: MAPS.town.rows.length, links: WORLD.town.map((p) => p.to), mons: [] })
  WORLD_INFO = { atlas: 'img/world-atlas.jpg', n: 15, cw: 140, ch: 100, cells }
  return WORLD_INFO
}

/* ---------- 每週宗門爭鋒 ----------
 * 設定在 shared/game-rules.js 的 R.SECT_WAR；資料存在 db.sectWar（跟著存檔上雲端）：
 *   { week: 'YYYY-Www'（台灣時間 ISO 週）, maps: [地圖 id], score: { 宗門id: 分 }, pts: { '道號小寫|宗門id': 分 },
 *     fmt: 2, tower: { 道號小寫: [本週已計分樓層] }, last: 上週結算結果 | null }
 * 個人積分依「玩家＋宗門」分開記；排名與獎勵只看玩家目前宗門的那一份。
 * 舊格式（pts 以道號為鍵、另有 who 記宗門）由 swUpgrade 轉換。
 * 每分鐘檢查一次週數，換週時先結算舊週、再開新週。 */
const SW_DEFAULT = { maps: 3, rings: [1, 3], towerPts: 5, bossPts: 20, winExp: 0.05, winDays: 7, memberContribution: 50, memberMin: 30, topRewards: [] }
const swCfg = () => Object.assign({}, SW_DEFAULT, R.SECT_WAR || {})
const DAY_MS = 86400000, TW_OFFSET = 8 * 3600000
// 台灣時間的 ISO 週：回傳週數字串、本週開始與結束（真實毫秒時間）
function twWeek(t) {
  const d = new Date(t + TW_OFFSET)
  const dow = (d.getUTCDay() + 6) % 7   // 週一 = 0
  const mon = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()) - dow * DAY_MS   // 台灣時間週一 00:00（位移後）
  const thu = new Date(mon + 3 * DAY_MS), y = thu.getUTCFullYear()   // ISO 週的年份以該週週四為準
  const wk = Math.floor((thu.getTime() - Date.UTC(y, 0, 1)) / DAY_MS / 7) + 1
  return { week: `${y}-W${String(wk).padStart(2, '0')}`, start: mon - TW_OFFSET, end: mon + 7 * DAY_MS - TW_OFFSET }
}
const sectName = (id) => ((R.SECTS || []).find((x) => x.id === id) || {}).name || id || '散修'
// 依週數字串（當亂數種子）挑選爭奪地圖：只挑野外地圖、圈數在 rings 範圍內，結果可重現
function pickWarMaps(week) {
  const c = swCfg(), rg = c.rings
  const lo = Array.isArray(rg) ? Number(rg[0]) : Number((rg || {}).min), hi = Array.isArray(rg) ? Number(rg[rg.length - 1]) : Number((rg || {}).max)
  const pool = WORLD.maps.filter((w) => {
    const m = MAPS[w.id]
    if (!m || !m.world || m.tower || m.trib || ['town', 'cave', 'trib'].includes(w.id)) return false   // 不挑主城、洞府、試煉塔、渡劫台
    if (!m.loc || !(m.loc.monsters || []).length) return false
    return (!Number.isFinite(lo) || w.ring >= lo) && (!Number.isFinite(hi) || w.ring <= hi)
  }).map((w) => w.id).sort()
  const rng = mkRng([...week].reduce((a, ch) => a * 31 + ch.charCodeAt(0) | 0, 17))
  for (let i = pool.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1));[pool[i], pool[j]] = [pool[j], pool[i]] }
  return pool.slice(0, Math.max(1, Number(c.maps) || 3))
}
const isWarMap = (id) => !!(db.sectWar && Array.isArray(db.sectWar.maps) && db.sectWar.maps.includes(id))
const swKey = (key, sect) => key + '|' + sect
const swPtsOf = (sw, key, sect) => (sect && (sw.pts || {})[swKey(key, sect)]) || 0
// 舊資料轉成新格式：本週已累積的分數記到當時所屬宗門名下
function swUpgrade(sw) {
  if (!sw || sw.fmt === 2) return
  const pts = {}
  for (const [k, v] of Object.entries(sw.pts || {})) {
    const sect = (sw.who || {})[k] || ((playerOf(k) || {}).save || {}).sect
    if (sect) pts[swKey(k, sect)] = v
  }
  sw.pts = pts; sw.fmt = 2; delete sw.who
  dirty = true
}
// 所有有效的個人積分（仍在該宗門的人才算），高到低；道號可能含「|」，所以從最後一個「|」切開
function swMembers(sw) {
  return Object.entries(sw.pts || {}).map(([id, v]) => { const i = id.lastIndexOf('|'); return { key: id.slice(0, i), sect: id.slice(i + 1), pts: v } })
    .filter((e) => { const p = playerOf(e.key); return e.pts > 0 && p && p.save && p.save.sect === e.sect })
    .sort((a, b) => b.pts - a.pts)
}
const swTop = (sw, n) => swMembers(sw).slice(0, n).map((e) => ({ key: e.key, name: nameOf(e.key), sect: e.sect, pts: e.pts }))
// 第 r 名（1 起算）的獎勵：支援 [{stones, jade}]、[[靈石, 仙玉]]、[{ rank, … }]、[{ from, to, … }] 幾種寫法
function swRankReward(r) {
  const list = swCfg().topRewards
  if (!Array.isArray(list) || !list.length) return null
  const norm = (e) => Array.isArray(e) ? { stones: Number(e[0]) || 0, jade: Number(e[1]) || 0 } : { stones: Number((e || {}).stones) || 0, jade: Number((e || {}).jade) || 0 }
  const ranged = list.find((e) => e && !Array.isArray(e) && (e.rank === r || (Number.isFinite(e.from) && r >= e.from && r <= (Number.isFinite(e.to) ? e.to : e.from))))
  if (ranged) return norm(ranged)
  if (list.some((e) => e && !Array.isArray(e) && (e.rank !== undefined || e.from !== undefined))) return null
  return list[r - 1] ? norm(list[r - 1]) : null
}
// 結算舊的一週
function settleSectWar(sw) {
  const c = swCfg(), t = now(), min = Number(c.memberMin) || 0
  let winner = null, best = 0
  for (const [id, v] of Object.entries(sw.score || {})) if (v > best) { best = v; winner = id }   // 同分取先達到（先寫入）的宗門
  // 冠軍宗門中，本週替該宗門拿到 memberMin 分以上的成員（不論是否在線）下週打怪修為加成
  if (winner) {
    const until = t + (Number(c.winDays) || 7) * DAY_MS
    for (const k of Object.keys(db.players)) {
      if (isNpc(k) || !db.players[k] || !db.players[k].save || db.players[k].save.sect !== winner) continue
      const s = getSave(k)   // 先補齊／轉換存檔格式，再寫入，避免被轉換蓋掉
      if (s.sect !== winner || swPtsOf(sw, k, winner) < min) continue
      s.sectWin = { until, sect: winner }; s.v = (s.v || 0) + 1
      sendTo(k, 'mail', { mail: [], state: clientSave(s) })   // 在線者即時更新狀態
    }
  }
  const top = swTop(sw, 10)
  top.forEach((e, i) => {   // 個人前 10 名寄信發獎（只發給還存在且仍在原宗門的人）
    const p = playerOf(e.key), rw = swRankReward(i + 1)
    if (!p || !p.save || p.save.sect !== e.sect || !rw || (!rw.stones && !rw.jade)) return
    mail(e.key, { kind: 'reward', stones: rw.stones, jade: rw.jade, text: `⚔ 宗門爭鋒 ${sw.week} 個人第 ${i + 1} 名（${e.pts} 積分），獲得 ${rw.stones} 靈石、${rw.jade} 仙玉。` })
  })
  const add = Number(c.memberContribution) || 0
  if (add > 0) for (const { key: k, pts: v } of swMembers(sw)) {   // 本週積分達標者加宗門貢獻（仍在同一宗門才給）
    if (v < min) continue
    mail(k, { kind: 'contribution', amount: add, text: `⚔ 宗門爭鋒 ${sw.week}：你本週貢獻 ${v} 積分，宗門貢獻 +${add}。` })
  }
  const last = { week: sw.week, winner, score: Object.assign({}, sw.score || {}), top: top.map(({ name, sect, pts }) => ({ name, sect, pts })) }
  const medal = ['🥇', '🥈', '🥉']
  const podium = Object.entries(sw.score || {}).filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1]).slice(0, 3).map(([id, v], i) => `${medal[i]}${sectName(id)} ${v} 分`).join('、')
  if (winner) sysChat(`⚔ 宗門爭鋒 ${sw.week} 結算：冠軍「${sectName(winner)}」！本週積分達 ${min} 的成員 ${Number(c.winDays) || 7} 天內打怪修為 +${Math.round((Number(c.winExp) || 0) * 100)}%。前三名：${podium}`)
  else sysChat(`⚔ 宗門爭鋒 ${sw.week} 結算：本週無宗門得分，冠軍從缺。`)
  dirty = true
  return last
}
// 開新的一週
function openSectWar(week, last, announce) {
  const maps = pickWarMaps(week)
  db.sectWar = { week, maps, score: {}, pts: {}, fmt: 2, tower: {}, last: last || null }
  dirty = true
  if (announce) sysChat(`⚔ 本週宗門爭鋒開始！爭奪地圖：${maps.map((id) => (MAPS[id] || {}).name || id).join('、')}`)
}
// 檢查週數：不同就先結算舊週、再開新週
function sectWarTick() {
  if (!cloudReady) return
  const { week } = twWeek(now())
  const sw = db.sectWar
  swUpgrade(sw)
  if (sw && sw.week === week && Array.isArray(sw.maps)) return
  if (sw && sw.week && sw.week !== week) {
    // 同一輪加分可能跨週，先補查舊週達標者（含離線玩家）。
    if (skillV2) for (const [id, pts] of Object.entries(sw.pts || {})) {
      try {
        const i = id.lastIndexOf('|'), key = id.slice(0, i)
        if (pts < 50 || i < 0 || !playerOf(key) || isGMKey(key)) continue
        const s = getSave(key)
        if (s.sect === id.slice(i + 1) && s.secret?.sealWeek !== sw.week) pushArtCheck(key, s, true)
      } catch (e) { console.error('週結算宗印補查錯誤：', id, e) }
    }
    let last = sw.last || null
    try { last = settleSectWar(sw) } catch (e) { console.error('宗門爭鋒結算錯誤：', e && e.stack || e) }
    openSectWar(week, last, true)
  } else openSectWar(week, sw ? sw.last : null, true)
  // 【小秘境】爭奪地圖換了，入口重新挑選（啟動時由 start 放第一次）
  if (mjGatesPlaced) try { mjPlaceGates() } catch (e) { console.error('小秘境入口更新錯誤：', e && e.stack || e) }
}
setInterval(() => { try { sectWarTick() } catch (e) { console.error('宗門爭鋒檢查錯誤：', e && e.stack || e) } }, 60000)
// 加積分：玩家必須有宗門；同時加到個人與宗門。回傳實際加的分數
function sectWarAdd(key, n) {
  n = Math.floor(Number(n) || 0)
  if (n <= 0 || !Object.hasOwn(db.players, key) || isGMKey(key)) return 0   // GM 不計分
  sectWarTick()
  const sw = db.sectWar, s = getSave(key)
  if (!sw || !s.sect || !(R.SECTS || []).some((x) => x.id === s.sect)) return 0
  sw.pts = sw.pts || {}; sw.score = sw.score || {}
  const id = swKey(key, s.sect)
  const before = swPtsOf(sw, key, s.sect)
  sw.pts[id] = before + n
  // 等本輪獎勵與 state 更新完成，跳過一秒限流。
  if (skillV2 && before < 50 && sw.pts[id] >= 50) queueMicrotask(() => {
    try {
      if (db.sectWar === sw && playerOf(key)?.save === s) pushArtCheck(key, s, true)
    } catch (e) { console.error('宗印即時發放錯誤：', id, e) }
  })
  sw.score[s.sect] = (sw.score[s.sect] || 0) + n
  dirty = true
  return n
}
// 試煉塔：擊敗第 floor 層守關 BOSS，本週每層只計一次
function sectWarTower(key, floor) {
  sectWarTick()
  const sw = db.sectWar; if (!sw) return 0
  const s = getSave(key); if (!s.sect) return 0
  sw.tower = sw.tower || {}
  const done = sw.tower[key] || (sw.tower[key] = [])
  if (done.includes(floor)) return 0
  const n = sectWarAdd(key, (Number(swCfg().towerPts) || 0) * floor)
  if (n > 0) done.push(floor)
  return n
}
function sectWarInfo(key) {
  sectWarTick()
  const sw = db.sectWar || { maps: [], score: {}, pts: {}, last: null }
  const w = twWeek(now()), s = getSave(key)
  return {
    ok: true, week: sw.week || w.week, endsAt: w.end,
    maps: (sw.maps || []).map((id) => ({ id, name: (MAPS[id] || {}).name || id, ring: ((MAPS[id] || {}).world || {}).ring || 0 })),
    score: (R.SECTS || []).map((x) => ({ sect: x.id, name: x.name, pts: (sw.score || {})[x.id] || 0 })).sort((a, b) => b.pts - a.pts),
    me: { pts: swPtsOf(sw, key, s.sect), sect: s.sect || '' },
    top: swTop(sw, 10).map(({ name, sect, pts }) => ({ name, sect, pts })),
    last: sw.last || null,
  }
}
// 【洞府】換到別張地圖（主城、野外、試煉塔）時閉關中止（先結算到現在）；回傳要顯示的訊息
function caveLeave(me, s) {
  if (!s.cave || !s.cave.sec) return []
  const out = []
  R.caveSettle(s, now(), out)
  R.caveSecStop(s, out, 'leave')
  s.v = (s.v || 0) + 1; dirty = true
  return out
}
setInterval(() => {
  if (!posDirty) return
  posDirty = false
  const list = posList(), gmList = ownPos('gm', list)
  for (const c of clients.values()) send(c.res, 'pos', isGMKey(c.key) ? gmList : list)
}, 150)

const casting = new Map()   // 【RO 戰鬥】詠唱中的功法：key -> { skill, end, x, y, m }
/* ---- 野外妖獸（每張地圖一個共享場景，沒人時釋放，下次進入重新生成）---- */
const fields = {}
const rint = (a, b) => Math.floor(Math.random() * (b - a + 1)) + a
const MON_R = 0.35, AGGRO = 6.5, LEASH = 15, MON_SPAWN = 20
function makeField(map) {
  if (map.tower) return makeTowerField(map)   // 【試煉塔】
  const mons = []
  const defs = map.loc.monsters
  if (map.world) nodesOf(map)
  const homes = map.world && nodeCache.get(map.id).homes
  const count = homes ? homes.length : map.spots.length ? MON_SPAWN : 0
  for (let i = 0; i < count; i++) {
    const spot = !homes && map.spots[Math.floor(Math.random() * map.spots.length)]
    const { x, y } = homes ? homes[i] : { x: spot[0] + 0.5, y: spot[1] + 0.5 }
    const t = homes ? i % defs.length : Math.floor(Math.random() * defs.length)
    mons.push({ i, t, x, y, sx: x, sy: y, hp: defs[t].hp, st: 0, tg: null, cd: 1, wt: Math.random() * 3, wx: x, wy: y, rs: 0, dmg: {} })
  }
  return { mons, acc: 0 }
}
function stepMon(map, m, tx, ty, speed, dt) {
  if (skillV2) {
    if (m.rootUntil && m.rootUntil > now()) return
    if (m.slow && m.slow.until > now()) speed *= 1 - m.slow.pct
  }
  const d = Math.hypot(tx - m.x, ty - m.y); if (d < 0.05) return
  const k = Math.min(d, speed * dt) / d, dx = (tx - m.x) * k, dy = (ty - m.y) * k
  if (!mapCollide(map, m.x + dx, m.y, MON_R)) m.x += dx
  if (!mapCollide(map, m.x, m.y + dy, MON_R)) m.y += dy
}
// 【宗門爭鋒】【試煉塔】計分與推進塔層的個人傷害門檻（占比）
const SHARE_WAR = 0.2, SHARE_TOWER = 0.1
const combat = new Map()
const COMBAT_SEC = 6
const recentHit = t => now() - t < COMBAT_SEC * 1000
const inCombat = key => recentHit(combat.get(key))
// 換圖、陣亡或斷線會清除功法交戰狀態，靈寵仍須等滿 6 秒。
// 角色改名沿用同一物件，刪除後紀錄可隨物件回收。
const recentSales = new WeakMap()
const petCombat = new WeakMap()
function markCombat(key) {
  const t = now()
  combat.set(key, t)
  petCombat.set(db.players[key], t)
}
const activeFields = new Set()
// 洞府不加入共用 fields。效果排程以場地物件為鍵，對外仍使用 cave。
const practices = new Map()
const practiceState = new WeakMap()
const fieldOf = map => map?.practice || fields[map?.id]
function emptyPractice(s) {
  const key = s.sect ? R.resourceOf?.(s)?.key || '' : ''
  return { res:{ key, n:0 }, shield:{ v:0, left:0 } }
}
function combatMap(key, at) {
  if (at?.m !== 'cave') return MAPS[at?.m]
  if (practices.has(key)) return practices.get(key).map
  const s = getSave(key)
  if (!s.cave) return
  const cm = caveMapFor(key)
  if (!cm.dummy) return
  const mon = { ...cm.dummy, hp:1e9, maxHp:1e9, st:0, t:0 }
  const f = { key, save:s, mons:[mon], state:emptyPractice(s) }
  f.map = { ...cm, practice:f, loc:{ monsters:[cm.dummy] } }
  practices.set(key,f)
  practiceState.set(s,f)
  return f.map
}
function dropPractice(key) {
  const f = practices.get(key)
  if (f) {
    endZone(f, key, 'cave')
    caveMapCache.delete(key)
    activeFields.delete(f)
    practiceState.delete(f.save)
    practices.delete(key)
  }
  if (casting.get(key)?.m === 'cave') casting.delete(key)
}
function resetPractice(key) {
  if (positions.get(key)?.m !== 'cave') return
  dropPractice(key)
  combatMap(key,positions.get(key))
  sendTo(key,'foefx',{ m:'cave', list:[] })
  sendTo(key,'dummy',dummyInfo())
}
function practiceRun(s, f, fn) {
  if (!f) return fn(s)
  if (R.withPractice) return R.withPractice(s,f.state,fn)
  const { res, shield } = s
  Object.assign(s,f.state)
  try { return fn(s) }
  finally {
    Object.assign(f.state,{ res:s.res, shield:s.shield })
    Object.assign(s,{ res, shield })
  }
}
function fightingBoss(key) {
  const last = lastAct[key + 'boss']
  return boss.alive && last && now() - last < 10000
}
function clientSave(s) {
  const f = practiceState.get(s), state = R.publicSave(s)
  if (f && !fightingBoss(f.key)) Object.assign(state,f.state)
  Object.assign(state, clientLook(s))
  return state
}
function dummyInfo(a) {
  if (!a) return { on:false,total:0,dps:0,max:0,hits:0,ms:0,by:[] }
  const { on,total,max,hits,first,last,by } = a, ms = last-first
  return { on,total,dps:total/Math.max(1,ms/1000),max,hits,ms,
    by:[...by.values()].sort((a,b)=>b.dmg-a.dmg) }
}
function publishDummy(f,t) {
  f.stats.sent = t
  f.stats.changed = false
  sendTo(f.key,'dummy',dummyInfo(f.stats))
}
function expireDummy(f,t) {
  if (f.stats?.on && t-f.stats.last >= 10000) {
    f.stats.on = false
    Object.assign(f.state,emptyPractice(f.save))
    publishDummy(f,t)
  }
}
function dummyHit(f,dmg,id='atk',pet=0) {
  const t = now()
  expireDummy(f,t)
  const start = !f.stats?.on
  if (start) f.stats = { on:true,first:t,total:0,max:0,hits:0,by:new Map() }
  const a = f.stats
  a.last = t
  a.total += dmg
  a.max = Math.max(a.max,dmg)
  a.hits++
  a.changed = true
  function credit(id,value) {
    if (!value) return
    const name = id === 'atk' ? '普攻' : id === 'pet' ? '靈寵' : R.skillById(id)?.name
    if (!a.by.has(id)) a.by.set(id,{ id,name,dmg:0 })
    a.by.get(id).dmg += value
  }
  credit(id,dmg-pet)
  credit('pet',pet)
  if (start) publishDummy(f,t)
}
setInterval(() => {
  const t = now()
  for (const [key,f] of practices) {
    if (positions.get(key)?.m !== 'cave') { dropPractice(key); continue }
    expireDummy(f,t)
    if (f.stats?.changed && t-f.stats.sent >= 1000) publishDummy(f,t)
  }
},250)

const kinds = ['burn', 'poison']
const fxNames = { burn: '灼燒', poison: '中毒', summon: '鬼將' }
function foeContext(m, key, t = now()) {
  const own = m?.fx?.[key]
  const count = k => own?.[k] && own[k].until > t ? own[k].n : 0
  return { burn: count('burn'), poison: count('poison') }
}
function nearest(f, p) {
  let best = 6, target
  for (const m of f.mons) {
    if (m.st === 2) continue
    const d = Math.hypot(m.x - p.x, m.y - p.y)
    if (d <= best) { best = d; target = m }
  }
  return target
}
function supportTarget(f, at, key, skill, target) {
  const t = now()
  let best, stacks = 0, distance = Infinity
  for (const m of f.mons) {
    if (m.st === 2) continue
    const d = dist(m, at)
    if (d > 7) continue
    if (Number.isInteger(target) && m.i === target) return m
    if (skill !== 'ddHui') continue
    const burn = foeContext(m, key, t).burn
    if (burn && (burn > stacks || (burn === stacks && d < distance))) {
      best = m
      stacks = burn
      distance = d
    }
  }
  return best || nearest(f, at)
}
function clearMonFx(m) { delete m.fx; delete m.slow; delete m.rootUntil; delete m.rootReady }
function endZone(f, key, mapId) {
  const z = f.zones?.get(key)
  if (!z) return
  f.zones.delete(key)
  if (z.sec <= 0) return
  const area = { ...z.area, sec:0 }
  if (mapId === 'cave') return sendTo(key, 'zone', area)
  for (const other of onlineKeys()) {
    if (positions.get(other)?.m === mapId) sendTo(other, 'zone', area)
  }
}
function leaveFx(key, p) {
  const f = fields[p?.m]
  if (!f || !activeFields.has(p.m)) return
  endZone(f, key, p.m)
  f.ghosts?.delete(key)
  f.sent?.delete(key)
  for (const m of f.mons) if (m.fx) delete m.fx[key]
}
function elite(map, m) { return map.tower || (map.mijing && m.t === map.loc.monsters.length - 1) }
function slowMon(map, m, slow) {
  const pct = slow.pct * (elite(map, m) ? 0.5 : 1), t = now()
  if (!(m.slow?.until > t && m.slow.pct > pct)) m.slow = { pct, until: t + slow.sec * 1000 }
  activeFields.add(map.practice || map.id)
}
function skillBlocked(map, x, y, tx, ty) {
  const steps = Math.ceil(Math.hypot(tx-x, ty-y) * 4)
  for (let i = 1; i <= steps; i++) {
    const tile = map.rows[Math.floor(y+(ty-y)*i/steps)]?.[Math.floor(x+(tx-x)*i/steps)]
    if (!tile || '#BRWF'.includes(tile)) return true
  }
  return false
}
function visibleMob(map, p, m) {
  return map.loc && map.id !== 'town' && !map.sectHome && m.st !== 2 &&
    !skillBlocked(map, p.x, p.y, m.x, m.y)
}
function nearby(map, p, r, max) {
  return fieldOf(map).mons.filter(m => dist(p,m) <= r && visibleMob(map,p,m))
    .sort((a,b) => dist(p,a)-dist(p,b)).slice(0,max)
}
function controlMon(map, m, cc) {
  if (!cc || m.st === 2) return
  if (cc.kind === 'slow') return slowMon(map,m,cc)
  const t = now()
  if (cc.kind !== 'root' || elite(map,m) || t < m.rootReady) return
  m.rootUntil = t + cc.sec * 1000
  m.rootReady = m.rootUntil + 3000
  activeFields.add(map.practice || map.id)
}
function castVisual(key, at, k, aim = at, zone, power) {
  if (!at) return
  const round = v => +v.toFixed(2)
  const fxAt = { x:round(at.x), y:round(at.y), tx:round(aim.x), ty:round(aim.y) }
  const n = nameOf(key), s = k.id, f = practices.get(key) || fields[at.m]
  let area
  if (zone && f) {
    const { r, sec } = zone
    area = { id:key, n, s, x:fxAt.tx, y:fxAt.ty, r, sec }
    f.zones ||= new Map()
    f.zones.set(key, { ...zone, area, source:s, x:aim.x, y:aim.y, name:k.name, power, next:now()+1000 })
    activeFields.add(f.map ? f : at.m)
  }
  const showSkill = !limited(key,'skillfx',300)
  const showZone = area && !limited(key,'zone',300)
  if (showSkill || showZone) for (const other of onlineKeys()) {
    if (positions.get(other)?.m !== at.m || (at.m === 'cave' && other !== key)) continue
    if (showSkill && other !== key) sendTo(other,'skillfx',{ n, s, ...fxAt })
    if (showZone) sendTo(other,'zone',area)
  }
  return fxAt
}
function addTimed(m, key, spec, base, t) {
  m.fx ||= Object.create(null)
  const own = m.fx[key] ||= {}
  const kind = spec.kind || 'summon'
  own[kind] = timedEffect(own[kind], spec, base, t)
}
function timedEffect(old, spec, base, t) {
  const prev = old?.until > t ? old : null
  const n = spec.kind ? Math.min(spec.max, (prev?.n || 0) + spec.add) : 1
  return { source:spec.source, n, base, mult: spec.mult, left: spec.sec, until: t + spec.sec * 1000,
    last: prev?.last ?? t, carry: prev?.carry || 0 }
}
// 保留不足一秒與不足一點的餘數，魔蛟可一次補算多秒。
function accrue(a, t) {
  const seconds = Math.min(a.left, Math.floor((t - a.last) / 1000))
  if (seconds <= 0) return 0
  a.last += seconds * 1000
  a.left -= seconds
  const value = a.carry + seconds * a.n * a.base * a.mult
  const dmg = Math.floor(value + 1e-9)
  a.carry = value - dmg
  return dmg
}
function burstDamage(m, key, burst, base, t) {
  const a = m.fx?.[key]?.[burst.kind]
  if (!a || a.until <= t) return 0
  const dmg = Math.round(a.n * base * burst.mult)
  if (burst.keep) a.n = Math.min(a.n, burst.keep)
  else delete m.fx[key][burst.kind]
  return dmg
}
function applyFieldFx(map, key, targets, base, fx, hits) {
  if (!fx) return 0
  const f = fieldOf(map), main = targets[0], t = now()
  let total = 0
  if (fx.consume && main?.fx?.[key]) delete main.fx[key][fx.consume]
  if (fx.summon) {
    activeFields.add(map.practice || map.id)
    f.ghosts ||= new Map()
    f.ghosts.set(key, timedEffect(f.ghosts.get(key), { ...fx.summon, source:f.source }, base, t))
  }
  if (fx.dot || fx.burst) for (const m of targets) {
    if (m.st === 2) continue
    if (fx.burst) {
      const dmg = burstDamage(m, key, fx.burst, base, t)
      if (dmg) total += hurtMon(map, m, key, dmg, { hits, extra: { kind: 'burst', name: '引爆' } })
    }
    if (fx.dot && m.st !== 2) {
      activeFields.add(map.practice || map.id)
      addTimed(m, key, { ...fx.dot, source:f.source }, base, t)
    }
  }
  if (fx.spread && fx.dot && main.st !== 2) {
    const dist = m => Math.hypot(m.x - main.x, m.y - main.y)
    const near = f.mons.filter(m => m !== main && dist(m) <= 2.5 && visibleMob(map,main,m))
    near.sort((a,b) => foeContext(a,key,t).poison - foeContext(b,key,t).poison || dist(a) - dist(b))
    for (const m of near.slice(0,2)) addTimed(m, key, { ...fx.dot, add: 1 }, base, t)
  }
  return total
}
function tickFieldFx(token, online, t) {
  const privateField = typeof token === 'object' ? token : null
  const id = privateField ? 'cave' : token
  const f = privateField || fields[id], map = privateField?.map || MAPS[id]
  if (!f || !map) return activeFields.delete(token)
  const here = key => !hiddenGM(key) && (!privateField || key === f.key) && online.has(key) && positions.get(key)?.m === id
  const packets = new Map()
  function strike(key, m, kind, dmg, source) {
    if (!dmg || !m || m.st === 2) return
    if (!packets.has(key)) packets.set(key, [])
    hurtMon(map, m, key, dmg, { source, hits: packets.get(key), extra: { kind, name: fxNames[kind] } })
  }
  if (f.zones) for (const [key,z] of f.zones) {
    if (!here(key) || getSave(key).hp <= 0) { endZone(f, key, id); continue }
    while (z.sec && z.next <= t && f.zones.get(key) === z) {
      z.next += 1000
      z.sec--
      for (const m of nearby(map,z,z.r,8)) {
        if (!packets.has(key)) packets.set(key, [])
        hurtMon(map,m,key,Math.max(1,Math.round(z.power*z.mult)), {
          source:z.source, hits:packets.get(key), extra:{ kind:'zone', name:z.name }
        })
        if (z.slow && m.st !== 2) slowMon(map,m,{ pct:z.slow, sec:1 })
      }
    }
    if (!z.sec) f.zones.delete(key)
  }
  const visible = []
  for (const m of f.mons) {
    if (m.st === 2) continue
    if (m.slow?.until <= t) delete m.slow
    if (m.rootUntil <= t) delete m.rootUntil
    if (m.fx) for (const [key, own] of Object.entries(m.fx)) {
      if (!here(key)) { delete m.fx[key]; continue }
      for (const k of kinds) {
        const a = own[k]
        if (!a) continue
        strike(key, m, k, accrue(a, t), a.source)
        if (!a.left || t >= a.until) delete own[k]
      }
      if (!m.fx) break
      if (!own.burn && !own.poison) delete m.fx[key]
    }
    if (m.fx && !Object.keys(m.fx).length) delete m.fx
    if (m.fx || m.slow || m.rootUntil) visible.push(m)
  }
  if (f.ghosts) for (const [key, a] of f.ghosts) {
    if (!here(key)) { f.ghosts.delete(key); continue }
    strike(key, nearby(map,positions.get(key),6,1)[0], 'summon', accrue(a, t), a.source)
    if (!a.left) f.ghosts.delete(key)
  }
  for (const [key, hits] of packets) sendTo(key, 'dot', { m: id, hits })
  f.sent ||= new Map()
  for (const key of online) {
    if (!here(key)) continue
    const list = []
    for (const m of visible) {
      const fx = []
      for (const k of kinds) {
        const a = m.fx?.[key]?.[k]
        if (a) fx.push({ k, n: a.n, left: a.left })
      }
      if (m.slow) fx.push({ k: 'slow', n: 1, left: Math.ceil((m.slow.until-t)/1000) })
      if (m.rootUntil) fx.push({ k: 'root', n: 1, left: Math.ceil((m.rootUntil-t)/1000) })
      if (fx.length) list.push({ mi: m.i, fx })
    }
    const ghost = f.ghosts?.get(key)
    const data = { m: id, list, ...(ghost && { summon: { left: ghost.left } }) }
    const sig = list.length || ghost ? JSON.stringify(data) : undefined
    if (f.sent.get(key) === sig) continue
    sendTo(key, 'foefx', data)
    if (sig) f.sent.set(key, sig)
    else f.sent.delete(key)
  }
  if (!visible.length && !f.zones?.size && !f.ghosts?.size) activeFields.delete(token)
}
if (skillV2) setInterval(() => {
  if (!activeFields.size) return
  const online = new Set(onlineKeys()), t = now()
  for (const id of activeFields) {
    try { tickFieldFx(id, online, t) } catch (e) { console.error('field fx', id, e) }
  }
}, 1000)
function bossEffects(key, fx, base, t, logs) {
  let total = 0
  const own = boss.fx?.[key]
  if (own) for (const k of [...kinds, 'summon']) {
    const a = own[k]
    if (!a) continue
    const dmg = accrue(a, t)
    if (dmg) { total += dmg; logs.push(fxNames[k] + '造成 ' + dmg + ' 點傷害。') }
    if (!a.left || t >= a.until) delete own[k]
  }
  if (fx?.burst) {
    const dmg = burstDamage(boss, key, fx.burst, base, t)
    if (dmg) { total += dmg; logs.push('引爆造成 ' + dmg + ' 點傷害。') }
  }
  if (fx?.consume && own) delete own[fx.consume]
  if (fx?.dot) addTimed(boss, key, fx.dot, base, t)
  if (fx?.summon) addTimed(boss, key, fx.summon, base, t)
  if (own && !Object.keys(own).length) delete boss.fx[key]
  return total
}

if (skillV2) {
  setInterval(() => {
    for (const key of combat.keys()) {
      if (!inCombat(key) || !Object.hasOwn(db.players, key)) { combat.delete(key); continue }
      const s = getSave(key)
      if (s.heart !== 'heartCycle') continue
      const logs = []
      R.advance(s, now(), logs)
      s.mp = Math.min(R.maxMp(s), s.mp + R.heartMp(s))
      s.v++; dirty = true
      if (logs.length) sendTo(key, 'state', { logs, state: clientSave(s) })
    }
  }, 10000)

  // runAction 在 advance 後的副本上施法；透過伺服器的回呼取回效果，保留原檢查、日誌與失敗回復。
  const cast = R.ACTIONS.cast
  R.ACTIONS.cast = (s, p, out, ctx) => {
    const hp = s.hp, mp = s.mp, shield = s.shield?.v || 0, buffs = { ...s.buffs }
    const result = cast(s, p, out, ctx)
    const effective = s.hp > hp || s.mp > mp || (s.shield?.v || 0) > shield ||
      Object.entries(s.buffs).some(([stat, b]) => (buffs[stat]?.left || 0) < b.left / 2)
    ctx?.onSupport?.(result.fx, effective)
    return result
  }
}

function finishSkill(s, k, effective, active, logs, f) {
  if (f) {
    // 舊規則尚未支援練習時，在副本結算，僅取回資源與護盾。
    return practiceRun(s,f,work => {
      const target = R.withPractice ? work : JSON.parse(JSON.stringify(work))
      R.onCastHit(target,k.id,{ effective,inCombat:true,practice:true })
      work.res = target.res
      work.shield = target.shield
    })
  }
  const result = R.onCastHit(s, k.id, { effective, inCombat: active, practice:false })
  const report = (name, r) => {
    if (r.up) logs.push([`「${name}」熟練度提升至第 ${r.layer} 層`, 'gold'])
  }
  report(k.name, result)
  if (!effective || !active || (!result.gained && R.masteryInfo(s, k.id).todayLeft)) return
  const heart = R.usableHearts(s).find(h => h.id === s.heart)
  if (heart) report(heart.name, R.gainMastery(s, heart.id, Math.max(3, k.cooldown)))
}

// 回傳不含溢傷的有效傷害。持續傷害可省略 hits。
// 靈寵傷害已計入總傷害，僅按減傷後的顯示值拆分。
function petHitInfo(pet, dmg, dealt) {
  if (!(pet > 0 && dmg > 0)) return
  const pd = Math.min(dealt, Math.round(pet * dealt / dmg))
  if (pd > 0) return { pd }
}

function hurtMon(map, m, key, dmg, { hits, extra, onHit, source, pet } = {}) {
  if (hiddenGM(key)) return 0
  if (m.st === 2) return 0
  if (map.practice) {
    dummyHit(map.practice,dmg,source || map.practice.source,pet)
    hits?.push({ mi:0,dmg,...petHitInfo(pet, dmg, dmg),hp:1e9,mx:m.x,my:m.y,...(extra && { x:extra.kind,n:extra.name }) })
    return dmg
  }
  const dealt = m.guardUntil > now() ? Math.max(1, Math.round(dmg * 0.5)) : dmg
  const eff = Math.min(dealt, Math.max(0, m.hp))
  m.hp -= dealt; m.tg = key; m.st = 1
  const rec = m.dmg[key] || (m.dmg[key] = { d: 0, e: 0 })
  rec.d += dmg; rec.e += eff
  if (map.mijing) map.mijing.dmg.set(key, (map.mijing.dmg.get(key) || 0) + eff)
  hits?.push({ mi: m.i, dmg: dealt, ...petHitInfo(pet, dmg, dealt), hp: Math.max(0, Math.ceil(m.hp)), mx: m.x, my: m.y,
    ...(extra && { x: extra.kind, n: extra.name }) })
  if (eff && positions.get(key)?.m === map.id) markCombat(key)
  onHit?.()
  if (m.hp <= 0) killMon(map, fields[map.id], m)
  return eff
}

function fieldExtras(map, key, main, base, bonus, fx, hits) {
  let total = 0
  if (!fx?.extra?.length || map.id === 'town') return 0
  const mons = fieldOf(map).mons.filter(m => visibleMob(map,positions.get(key),m))
  const origin = main
  for (const extra of fx.extra) {
    if (main.st === 2) {
      main = nearestSpot(mons.filter(m => m.st !== 2 && dist(m, origin) <= 3), origin)
      if (!main) break
    }
    const targets = [main]
    if (extra.aoe && targets.length < extra.targets) {
      for (const m of mons) {
        if (m.st !== 2 && !targets.includes(m) && dist(m, main) <= extra.aoe) targets.push(m)
        if (targets.length >= extra.targets) break
      }
    }
    for (const m of targets) {
      const dmg = Math.max(1, Math.round(rint(Math.round(base * 0.7), Math.round(base * 1.3)) * extra.mult * (1 + bonus)))
      total += hurtMon(map, m, key, dmg, { hits, extra })
      if (fx.slow && extra.kind === 'formation' && m.st !== 2) slowMon(map, m, fx.slow)
    }
  }
  return total
}

function strongestIndex(monsters) {
  return monsters.reduce((best, m, i) => {
    const a = monsters[best]
    return m.exp > a.exp || (m.exp === a.exp && m.hp >= a.hp) ? i : best
  }, 0)
}
const killSkipAt = new Map()
function fieldKillUnits(map, m, hits) {
  const t = now(), units = new Map(), entries = []
  function eligible(k, teamed) {
    const p = positions.get(k), idle = t - p.lastAct
    if (p.awayReq !== 0 && idle > 3000) return false
    if (!teamed || idle <= (R.KILL?.idleMs ?? 30000)) return true
    if (t - (killSkipAt.get(k) ?? -Infinity) >= 60000) {
      killSkipAt.set(k, t)
      sendTo(k, 'killSkip', { why: 'idle' })
    }
    return false
  }
  // 依首次出手順序建單位，同分時保留先出手的單位與隊員。
  for (const [k, rec] of hits) {
    const pt = partyGet(k)
    if (!eligible(k, pt)) continue
    const p = positions.get(k)
    const team = pt && Math.hypot(p.x - m.x, p.y - m.y) <= PARTY.range
    const id = team ? pt : k
    if (!units.has(id)) units.set(id, { team, damage: 0, top: k, best: 0, members: new Map() })
    const unit = units.get(id)
    unit.members.set(k, rec)
    unit.damage += rec.e
    if (rec.e > unit.best) { unit.best = rec.e; unit.top = k }
  }
  let winner
  for (const unit of units.values()) {
    if (!unit.damage) continue
    if (!winner || unit.damage > winner.damage) winner = unit
    if (unit.team) {
      for (const k of partyNear(unit.top, map, m)) {
        if (!unit.members.has(k) && eligible(k, true)) unit.members.set(k, { e: 0 })
      }
    }
    unit.party = unit.team ? partyShare(unit.members.size) : 1
    for (const [k, rec] of unit.members) entries.push([k, rec, unit])
  }
  return { entries, winner }
}
function killMon(map, f, m) {
  if (skillV2) clearMonFx(m)
  const def = map.loc.monsters[m.t]
  m.st = 2; m.rs = 10 + Math.random() * 6; m.tg = null
  // 有效傷害（rec.e，不含溢傷）的占比；分母取「總有效傷害」與「最大血量」較大者：BOSS 回過血、或有人離層被清掉紀錄時都不會灌高別人的占比
  const effBase = Math.max(m.maxHp || def.hp || 1, Object.values(m.dmg).reduce((a, x) => a + x.e, 0))
  const hits = Object.entries(m.dmg).filter(([k]) => onlineKeys().includes(k) && (positions.get(k) || {}).m === map.id)
  m.dmg = {}
  const field = map.world && !map.mijing && !map.tower && !map.trib && !map.sectHome
  const { entries, winner } = field ? fieldKillUnits(map, m, hits) : { entries: hits }
  if (!entries.length) return
  const bossMax = m.maxHp || def.hp || 1   // 【試煉塔】先記下 BOSS 最大血量（下一行會歸零），用來算個人傷害比例
  if (map.tower) { m.rs = TOWER.BOSS_RESPAWN || 60; m.ai = null; m.guardUntil = 0; m.maxHp = 0 }   // 【試煉塔】擊敗 BOSS 即通關
  const top = field ? winner.top : entries.sort((a, b) => b[1].d - a[1].d)[0][0]
  if (map.world && !map.tower && !map.mijing) dropCorpse(top, map, m)   // 小秘境不留獸屍
  const rollLoot = (k) => {   // 掉落加成依拿掉落那個人的存檔計算
    const lm = 1 + R.sectBonus(getSave(k), 'loot'), loot = []
    for (const e of def.loot) if (Math.random() < e.chance * lm && R.ITEMS[e.item]) loot.push({ item: e.item, qty: rint(e.min, e.max) })
    return loot
  }
  // 小秘境等地圖保留原本的組隊結算。
  const teamMap = !!map.world && !map.tower && !map.trib
  if (teamMap && !field) {
    const got = new Set(entries.map(([k]) => k))
    for (const k of [...got]) for (const mate of partyNear(k, map, m)) if (!got.has(mate)) { got.add(mate); entries.push([mate, { d: 0, e: 0 }]) }
  }
  for (const [k, rec, unit] of entries) {
    const s = getSave(k), out = [], scored = rec.e / effBase >= (map.tower ? SHARE_TOWER : SHARE_WAR) - 1e-9
    R.advance(s, now(), out)
    const inTeam = teamMap && partyOf.has(k)
    const mine = (field ? unit === winner : inTeam || k === top) ? rollLoot(k) : []
    if (map.tower) {   // 未達傷害門檻：不推進塔層、不計積分
      if (scored) towerClear(k, map.tower.floor, s, out)
      else out.push([`你對守關 BOSS 的傷害不足 ${Math.round(SHARE_TOWER * 100)}%，本次不計通關。`, 'danger'])
    }
    // 【試煉塔】BOSS 修為依個人傷害比例分配：exp × max(0.1, 個人傷害 ÷ 最大血量)，上限為全額（第一次通關也照比例）
    let kdef = def
    if (map.tower) {
      const d = (entries.find((e) => e[0] === k) || [0, { d: 0 }])[1].d || 0
      const ratio = Math.min(1, Math.max(0.1, d / bossMax))
      kdef = Object.assign({}, def, { exp: Math.floor((def.exp || 0) * ratio) })
    }
    // 【組隊】修為依範圍內的隊員人數打折
    let share
    if (field) {
      const level = map.world.realm
      const realm = R.killRealmMul ? R.killRealmMul(s, level)
        : Number.isFinite(level) && level - s.realm >= (R.KILL?.realmGap ?? 2) ? (R.KILL?.realmMul ?? 0.25) : 1
      share = { part: unit.damage / effBase, party: unit.party, realm }
      kdef = { ...def, exp: (def.exp || 0) * share.part * share.party * realm }
    } else if (inTeam) kdef = Object.assign({}, def, { exp: (def.exp || 0) * partyShare(Math.max(1, partyNear(k, map, m).length)) })
    const exp = R.fieldKill(s, kdef, mine, out)
    if (skillV2 && teamMap && !map.mijing && !map.sectHome && m.t === strongestIndex(map.loc.monsters))
      R.artEvent(s, { t: 'kill', strong: true }, out)
    checkArts(k, s, out)
    // 【宗門爭鋒】爭奪地圖擊殺妖獸 +圈數分；試煉塔守關 BOSS 本週每層首次 +towerPts × 層數；都要達到傷害門檻
    const swPts = !scored ? 0 : map.tower ? (map.tower.boss ? sectWarTower(k, map.tower.floor) : 0)
      : isWarMap(map.id) && map.world ? sectWarAdd(k, map.world.ring) : 0
    if (swPts > 0) out.push([`⚔ 宗門爭鋒 +${swPts} 積分`, 'gold'])
    s.v++; dirty = true
    sendTo(k, 'kill', { name: def.name, exp, ...(share && { share }), loot: mine, logs: out, state: clientSave(s) })
    advTry(k, s, 'kill', advRingOf(map))   // 【奇遇】每位分到擊殺的玩家各擲一次（試煉塔沒有 world，不會觸發）
  }
}
// 妖獸打中玩家：伺服器扣氣血；氣血歸零就重傷、送回主城
function monHit(key, def, raw, m) {
  if (hiddenGM(key)) return
  if (skillV2 && m.st === 2) return
  if (isAway(positions.get(key), now())) return
  const s = getSave(key), out = []
  R.advance(s, now(), out)
  const pos = positions.get(key), world = MAPS[pos?.m]?.world
  const r = skillV2 ? R.fieldHit(s, raw, world?.realm, { poisoned: foeContext(m, key).poison > 0 })
    : world ? R.fieldHit(s, raw, world.realm) : R.fieldHit(s, raw)
  if (skillV2 && r.counter) {
    const map = MAPS[pos.m], { mult, root } = r.counter
    const base = 8 + s.realm * 10 + s.layer * 2
    const bonus = (1 + R.sectBonus(s, 'atk') + R.buffVal(s, 'atk')) * (1 + R.statBonus(s, 'soul'))
    hurtMon(map, m, key, Math.max(1, Math.round(base * mult * bonus)))
    if (root > 0) controlMon(map,m,{ kind:'root', sec:root })
  }
  s.v++; dirty = true
  const g = pos?.gather
  if (g) delete pos.gather
  markCombat(key)
  if (r.dead) combat.delete(key)
  if (!r.dead) return sendTo(key, 'hit', { ...(skillV2 && { shield: s.shield?.v || 0, res: s.res?.n || 0 }), ...(g && now() <= g.end + 4000 ? { gatherStop: true } : {}), name: def.name, icon: def.icon, dmg: r.dmg, hp: s.hp, v: s.v, logs: out })
  R.fieldDefeat(s, out); s.v++
  const me = positions.get(key)
  if (me) leaveTower(key, me.m)
  if (me) { clearSpot(me, key); me.m = 'town'; me.x = TOWN_SPAWN.x; me.y = TOWN_SPAWN.y; me.t = Date.now(); me.f = 'd'; posDirty = true }
  sendTo(key, 'defeat', { dmg: r.dmg, logs: out, state: clientSave(s), map: townInfo(), x: TOWN_SPAWN.x, y: TOWN_SPAWN.y })
}
/* ---------- 【渡劫】雷劫小關卡（大境界突破：第 9 層 → 下一境界）----------
 * 地圖 'trib'（渡劫台）：48×32 格，可走範圍是橢圓 ((x-23.5)/22)²+((y-15.5)/14)² ≤ 1（x、y 為格子編號），出生點格 (24,20)。
 * 沒有 NPC、妖獸、傳送陣，不能採集；多人可同時在場，但每個人的雷劫各自獨立，落雷只鎖定自己、事件只送給自己。
 * 流程沿用試煉塔 BOSS 的「bcast 預警 → 時間到判定位置 → bfx 特效」，命中扣 R.tribHit(s) 氣血，送 'hit' 事件。
 * 撐到時間結束且所有落雷都結算完 → R.tribResult(s, true)；斷線期間倒數暫停；氣血歸零、離開渡劫台、斷線超過 10 秒、主動放棄 → R.tribResult(s, false)。結束一律送回主城。
 * 雷劫狀態只存在記憶體（tribs），伺服器重啟就清空、不結算；玩家位置本來也不存檔，重新登入會在主城。 */
const TRIB_W = 48, TRIB_H = 32
const tribInTile = (x, y) => ((x - 23.5) / 22) ** 2 + ((y - 15.5) / 14) ** 2 <= 1   // 格子編號是否在可走橢圓內
const tribInside = (x, y) => tribInTile(x - 0.5, y - 0.5)   // 連續座標（格子中心 = 編號 + 0.5）
MAPS.trib = {
  id: 'trib', name: '渡劫台', trib: true, npcs: [], spots: [],
  rows: Array.from({ length: TRIB_H }, (_, y) => Array.from({ length: TRIB_W }, (_, x) => (tribInTile(x, y) ? '.' : 'B')).join('')),
  spawn: { x: 24.5, y: 20.5 }, bg: '/hd2d/art/trib-arena.jpg', theme: { g1: '#2a2f3a', g2: '#2d3340' },
}
const tribs = new Map()   // 道號 -> { realm, start, end, nextWave, wave, waves, hits, casts, hitWaves, syncAt, seen, last, off, x, y }（last：上次檢查時間；off：斷線中，重連後要補處理）
const TRIB_LOCKED = '渡劫中無法離開，請按放棄'
const TRIB_NAMES = ['天雷', '紫霄神雷', '九霄雷劫']
const TRIB_FIRST = 1000   // 進場後第一波落雷的延遲（毫秒），讓前端有時間切換地圖
const tribDef = (realm) => R.TRIB[Math.min(R.TRIB.length - 1, Math.max(0, realm))]
function tribStatus(key, tr, t) {   // 每秒送一次倒數
  sendTo(key, 'trib', { left: Math.max(0, Math.ceil((tr.end - t) / 1000)), wave: tr.wave, waves: tr.waves, hits: tr.hits })
}
function tribFinish(key, ok, reason) {   // 結算並送回主城
  const tr = tribs.get(key); if (!tr || !Object.hasOwn(db.players, key)) { tribs.delete(key); return }
  tribs.delete(key)
  const s = getSave(key), logs = []
  R.advance(s, now(), logs)
  if (reason) logs.push([reason, 'danger'])
  R.tribResult(s, ok, logs)
  s.v = (s.v || 0) + 1; dirty = true
  const me = positions.get(key)
  if (me) { delete me.gather; clearSpot(me, key); me.m = 'town'; me.x = TOWN_SPAWN.x; me.y = TOWN_SPAWN.y; me.t = Date.now(); me.f = 'd'; posDirty = true }
  casting.delete(key)
  sendTo(key, 'defeat', { dmg: 0, logs, state: clientSave(s), map: townInfo(), x: TOWN_SPAWN.x, y: TOWN_SPAWN.y })   // 沿用試煉塔時間到的送回主城事件
  sendTo(key, 'trib', { done: true, ok })
  if (ok && !hiddenGM(key)) {
    const pl = db.players[key]
    const msg = pl.hideRealm === true ? '境界更上一層' : `晉入${R.REALMS[s.realm]}期`
    sysChat(`⚡「${pl.name}」渡過雷劫，${msg}！`)
  }
  broadcast('presence', presence())
}
function tribCast(key, tr, me, t) {   // 發動一波：鎖定玩家位置的 aoe ＋ 周圍隨機落雷 rain
  const def = tribDef(tr.realm), wave = ++tr.wave
  const name = TRIB_NAMES[(wave - 1) % TRIB_NAMES.length], rage = t >= tr.end - 5000
  const from = { x: me.x, y: me.y - 6 }   // 雷從頭頂落下
  const rain = []
  for (let j = 0; j < def.rain.count; j++) {
    let pt = null
    for (let n = 0; n < 20 && !pt; n++) {
      const a = Math.random() * Math.PI * 2, d = Math.random() * 5, x = me.x + Math.cos(a) * d, y = me.y + Math.sin(a) * d
      if (tribInside(x, y)) pt = { x, y }
    }
    pt = pt || { x: me.x, y: me.y }
    rain.push({ x: +pt.x.toFixed(2), y: +pt.y.toFixed(2), r: def.rain.r })
  }
  const list = [
    { kind: 'aoe', tele: def.aoe.tele, at: [{ x: +me.x.toFixed(2), y: +me.y.toFixed(2), r: def.aoe.r }] },
    { kind: 'rain', tele: def.rain.tele, at: rain },
  ]
  for (const c of list) {
    tr.casts.push({ wave, kind: c.kind, at: c.at, name, rage, from, due: t + c.tele * 1000 })
    sendTo(key, 'bcast', { m: 'trib', i: -1, name, kind: c.kind, fx: '雷', rage, dur: Math.round(c.tele * 1000), at: c.at, line: null, from })
  }
}
function tribResolve(key, tr, me, c) {   // 預警結束：用伺服器記錄的最新位置判定（渡劫不受 isAway 保護）
  sendTo(key, 'bfx', { m: 'trib', i: -1, kind: c.kind, fx: '雷', rage: c.rage, at: c.at, line: null, from: c.from, to: null, heal: 0, guard: 0 })
  if (tr.hitWaves.has(c.wave) || !c.at.some((a) => Math.hypot(me.x - a.x, me.y - a.y) <= a.r)) return
  tr.hitWaves.add(c.wave); tr.hits++
  // 命中當下立即扣血，不延遲：避免最後一擊還沒扣就先結算成功
  const s = getSave(key), out = []
  R.advance(s, now(), out)
  const dmg = R.tribHit(s)
  s.hp = Math.max(0, s.hp - dmg)
  s.v = (s.v || 0) + 1; dirty = true
  out.push([`「${c.name}」轟然劈落，你受到 ${dmg} 點傷害！`, 'danger'])
  sendTo(key, 'hit', { ...(skillV2 && { shield: s.shield?.v || 0, res: s.res?.n || 0 }), name: c.name, icon: '⚡', dmg, hp: s.hp, v: s.v, logs: out })
  if (s.hp <= 0) tribFinish(key, false, '你被天雷擊倒，肉身崩毀……')
}
function tribTick(t) {   // 由遊戲迴圈每 0.1 秒呼叫
  if (!tribs.size) return
  const online = new Set(onlineKeys())
  for (const [key, tr] of [...tribs]) {
    if (!Object.hasOwn(db.players, key)) { tribs.delete(key); continue }
    const me = positions.get(key), gap = Math.max(0, t - tr.last)
    tr.last = t
    if (!online.has(key) || !me) {   // 斷線：倒數暫停，10 秒內重新連線可繼續，超過算失敗
      tr.off = true
      tr.end += gap; tr.nextWave += gap
      for (const c of tr.casts) c.due += gap
      if (t - tr.seen > 10000) tribFinish(key, false, '渡劫途中神識離體過久，雷劫失敗。')
      continue
    }
    tr.seen = t
    if (me.m !== 'trib') { tribFinish(key, false, '你中途離開渡劫台，雷劫失敗。'); continue }
    tr.x = me.x; tr.y = me.y
    if (tr.off) {   // 剛重連：下一波至少隔 1 秒；還沒落下的紅圈重送一次，讓重新整理後的畫面也看得到
      tr.off = false
      tr.nextWave = Math.max(tr.nextWave, t + 1000)
      for (const c of tr.casts) if (c.due > t) sendTo(key, 'bcast', { m: 'trib', i: -1, name: c.name, kind: c.kind, fx: '雷', rage: c.rage, dur: Math.round(c.due - t), at: c.at, line: null, from: c.from })
    }
    // 先結算到期的預警圈
    const due = tr.casts.filter((c) => c.due <= t)
    if (due.length) { tr.casts = tr.casts.filter((c) => c.due > t); for (const c of due) { tribResolve(key, tr, me, c); if (tribs.get(key) !== tr) break } }
    if (tribs.get(key) !== tr) continue   // 已被天雷擊倒並結算
    // 成功條件：時間到、每一波都放完、而且沒有未落下的紅圈
    if (t >= tr.end && tr.wave >= tr.waves && !tr.casts.length) { tribFinish(key, true); continue }
    if (tr.wave < tr.waves && t >= tr.nextWave) { tribCast(key, tr, me, t); tr.nextWave = Math.max(tr.nextWave + tribDef(tr.realm).every * 1000, t + 1000) }
    if (t >= tr.syncAt) { tr.syncAt += 1000; if (tr.syncAt < t) tr.syncAt = t + 1000; tribStatus(key, tr, t) }
  }
}
/* ---------- 【宗門駐地】每宗一張安全地圖 'home_' + 宗門 id ----------
 * 設定在 shared/game-rules.js 的 R.SECT_HOMES：map 是野外入口所在的地圖，沒有可用專圖時沿用它的地形與背景。
 * 駐地沒有 loc、world，所以沒有妖獸、採集、奇遇與爭鋒積分；map.sectHome = 宗門 id，只限本宗弟子停留。
 * me.homeFrom：'gate'（走野外入口）| 'scroll'（用回程符），離開駐地時由 clearSpot 清除。
 * 位置只依地形計算、不用亂數，每次啟動都相同。 */
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y)
const openSpot = (map, p) => [-1, 0, 1].every((dx) => [-1, 0, 1].every((dy) => !tileBlocked(map, p.x + dx, p.y + dy)))   // 周圍八格都可走，不會堵住通道
const nearestSpot = (list, p) => list.reduce((a, b) => (!a || dist(b, p) < dist(a, p) ? b : a), null)
// 野外入口：離傳點、出生點、採集點 5 格以上，取離出生點最近的開闊格子
function sectGateSpot(map) {
  const far = (p, list, d) => list.every((q) => dist(p, q) >= d), nodes = nodesOf(map)
  const spots = map.spots.map(([x, y]) => ({ x: x + 0.5, y: y + 0.5 }))   // worldSpots 已保證走得到、離傳點 5 格以上
    .filter((p) => openSpot(map, p) && far(p, [map.spawn], 5))
  for (let gap = 5; gap >= 2; gap--) {
    const at = nearestSpot(spots.filter((p) => far(p, nodes, gap)), map.spawn)
    if (!at) continue
    if (gap < 5) console.error(`宗門駐地入口：「${map.name}」空間不足，離採集點只有 ${gap} 格`)
    return at
  }
  return null
}
// 駐地內：出生點、出口、長老、四座建築，彼此至少隔 3 格；空間不足時逐步放寬，仍放不下回傳 null
const HOME_OFFSETS = [[0, 4], [0, -4], [-5, -2], [5, -2], [-5, 3], [5, 3]]   // 依序：出口、長老、四座建築相對出生點的理想位置
function sectHomeSpots(src) {
  const all = reachableTiles(src.rows, src.spawn).filter(([x, y]) => src.rows[y][x] === '.').map(([x, y]) => ({ x: x + 0.5, y: y + 0.5 }))
  const open = all.filter((p) => openSpot(src, p))
  // reachableTiles 由近到遠排序，先只用步行較近的格子，避免隔著水或山繞遠路
  for (const [pool, gap] of [[open.slice(0, 400), 4], [open.slice(0, 400), 3], [open, 3], [all, 3]]) {
    const spawn = nearestSpot(pool, src.spawn)
    if (!spawn) continue
    const used = [spawn]
    for (const [dx, dy] of HOME_OFFSETS) {
      const at = nearestSpot(pool.filter((p) => used.every((q) => dist(p, q) >= gap)), { x: spawn.x + dx, y: spawn.y + dy })
      if (!at) break
      used.push(at)
    }
    if (used.length > HOME_OFFSETS.length) return used
  }
  return null
}
// 檢查 WebP 容器與實際影格尺寸（含透明圖的 VP8X / ALPH 區塊）。
function checkSectWebp(file) {
  const buf = fs.readFileSync(file)
  const tag = (i) => buf.toString('latin1', i, i + 4)
  const invalid = () => { throw new Error(`${path.basename(file)} 須為完整的 1792×1280 WebP`) }
  if (tag(0) !== 'RIFF' || tag(8) !== 'WEBP' || buf.readUInt32LE(4) + 8 !== buf.length) invalid()
  let frame = false
  for (let i = 12; i < buf.length;) {
    const type = tag(i), size = buf.readUInt32LE(i + 4), start = i + 8
    i = start + size + (size % 2)
    if (i > buf.length) invalid()
    if (type === 'VP8X') {
      if (size !== 10 || buf.readUIntLE(start + 4, 3) !== 1791 || buf.readUIntLE(start + 7, 3) !== 1279) invalid()
    } else if (type === 'VP8 ') {
      if (size <= 10 || buf.readUIntLE(start + 3, 3) !== 0x2a019d ||
          (buf.readUInt16LE(start + 6) & 0x3fff) !== 1792 || (buf.readUInt16LE(start + 8) & 0x3fff) !== 1280) invalid()
      frame = true
    } else if (type === 'VP8L') {
      if (size <= 5 || buf[start] !== 0x2f) invalid()
      const dims = buf.readUInt32LE(start + 1)
      if ((dims & 0x3fff) !== 1791 || ((dims >>> 14) & 0x3fff) !== 1279) invalid()
      frame = true
    }
  }
  if (!frame) invalid()
}
function readSectArt(sect) {
  const base = path.join(__dirname, 'prototype', 'hd2d', 'art', 'sect-home', sect)
  try {
    const files = ['.json', '.webp', '-occ.webp'].map((suffix) => base + suffix)
    const missing = files.filter((file) => !fs.statSync(file, { throwIfNoEntry: false }))
    if (missing.length === files.length) {
      console.log(`宗門駐地「${sect}」尚無專圖，沿用野外地圖`)
      return null
    }
    if (missing.length) throw new Error('缺少檔案：' + missing.map((file) => path.basename(file)).join('、'))
    const { rows, spawn, exit, elder, builds } = JSON.parse(fs.readFileSync(files[0], 'utf8').replace(/^\uFEFF/, ''))
    if (!Array.isArray(rows) || rows.length !== 40 || !rows.every((row) => typeof row === 'string' && /^[.B~Oo]{56}$/.test(row)))
      throw new Error('地形須為 40 列，每列 56 格，只允許 .B~Oo')
    const points = [['spawn', spawn], ['exit', exit], ['elder', elder], ...R.SECT_BUILD.list.map(({ id }) => [id, builds?.[id]])]
    const spots = points.map(([name, point]) => {
      const { x, y } = point || {}
      if (typeof x !== 'number' || typeof y !== 'number' || x % 1 !== 0.5 || y % 1 !== 0.5 ||
          !'.Oo'.includes(rows[y - 0.5]?.[x - 0.5])) throw new Error(`${name} 必須在可走格中心`)
      return { x, y }
    })
    const reachable = new Set(reachableTiles(rows, spawn).map(([x, y]) => y * 56 + x))
    for (const [name, { x, y }] of points) {
      if (!reachable.has((y - 0.5) * 56 + x - 0.5)) throw new Error(`出生點走不到 ${name}`)
    }
    checkSectWebp(files[1])
    checkSectWebp(files[2])
    const url = '/hd2d/art/sect-home/' + sect
    return { rows, spots, bg: url + '.webp', occ: url + '-occ.webp' }
  } catch (err) {
    console.error(`宗門駐地「${sect}」專圖載入失敗，沿用野外地圖：`, err.message)
    return null
  }
}
function loadSectHomes() {
  for (const [sect, home] of Object.entries(R.SECT_HOMES)) {
    const src = MAPS[home.map], gate = src && sectGateSpot(src), art = readSectArt(sect)
    const spots = art ? art.spots : src && sectHomeSpots(src)
    if (!gate || !spots) { console.error(`宗門駐地：「${home.name}」找不到可用位置（入口地圖 ${home.map}）`); continue }
    const [spawn, exit, elder, ...builds] = spots, id = 'home_' + sect
    const terrain = art || src
    MAPS[id] = {
      id, name: home.name, sectHome: sect, rows: terrain.rows.slice(), bg: terrain.bg, occ: terrain.occ, theme: { ...src.theme }, spots: [], spawn: { ...spawn },
      npcs: [{ id: 'sect', name: '宗門長老', x: elder.x, y: elder.y, panel: 'sect', color: '#4a7fb5' }],
      deco: { sectBuilds: R.SECT_BUILD.list.map((b, i) => ({ id: b.id, ...builds[i] })), sectExit: { ...exit } },
    }
    if (art) MAPS[id].deco.sectArt = true
    src.deco.sectGate = { x: gate.x, y: gate.y, sect, name: home.name }
    console.log(`宗門駐地：「${home.name}」入口在「${src.name}」(${gate.x}, ${gate.y})`)
  }
}
loadSectHomes()   // 要早於 mjPlaceGates，小秘境入口才會避開
// 人在不屬於自己的駐地（退宗、改投他宗等）：立即送回主城；有送回才回傳 true
function sectHomeCheck(key) {
  const home = MAPS[positions.get(key)?.m]?.sectHome
  if (isGMKey(key) || !home || !Object.hasOwn(db.players, key) || getSave(key).sect === home) return false
  sendTo(key, 'warp', mjMove(key, MAPS.town, TOWN_SPAWN, [['你已不是本宗弟子，被送離宗門駐地，回到主城。', 'danger']]))
  return true
}
setInterval(() => { for (const key of [...positions.keys()]) try { sectHomeCheck(key) } catch (e) { console.error('宗門駐地檢查錯誤：', e && e.stack || e) } }, 1000)
// 上一次進出其實已成功、但回應在網路上遺失：只回報目前位置讓前端重新同步，不扣符、不移動、不更改 homeFrom
function sectHomeResync(key, me, s) {
  if (limited(key, 'secthome', 800)) return { ok: false, cd: true, error: '操作太快，請稍後再試。' }
  return { ok: true, already: true, map: mapInfo(MAPS[me.m]), x: me.x, y: me.y, logs: [], state: clientSave(s) }
}
function sectHomeEnter(key, via) {   // POST /api/sect/home/enter
  const fail = (error) => ({ ok: false, error })
  if (via !== 'gate' && via !== 'scroll') return fail('進入方式無效。')
  if (tribs.has(key)) return fail(TRIB_LOCKED)
  const me = ensurePos(key), s = getSave(key), cur = MAPS[me.m]
  if (cur?.tower) return fail('試煉塔中無法前往宗門駐地。')
  if (cur?.mijing) return fail('小秘境中無法前往宗門駐地。')
  if (cur?.sectHome) return (via === 'gate' && isGMKey(key)) || cur.sectHome === s.sect ? sectHomeResync(key, me, s) : fail('你已在宗門駐地中。')
  if (via === 'gate') {
    const gate = cur?.deco?.sectGate
    if (!gate || dist(me, gate) > 2.2) return fail('請走到宗門駐地入口旁。')
    if (gate.sect !== s.sect) return fail('只有本宗弟子才能進入')
  }
  if (!R.sectHomeOf(s.sect)) return fail('散修沒有宗門駐地，請先加入宗門。')
  const map = MAPS['home_' + s.sect]
  if (!map) return fail('宗門駐地暫時無法進入。')
  if (limited(key, 'secthome', 800)) return { ...fail('操作太快，請稍後再試。'), cd: true }
  if (via === 'scroll') {   // 所有檢查都通過才扣符，之後不再有會失敗的檢查
    const used = R.useSectScroll(s)
    if (!used.ok) return fail(used.error)
  }
  const logs = caveLeave(me, s)   // 【洞府】
  logs.push([`你回到了「${map.name}」。`, 'gold'])
  const r = mjMove(key, map, map.spawn, logs)
  me.homeFrom = via
  return r
}
function sectHomeLeave(key) {   // POST /api/sect/home/leave：走入口進來的回到入口旁，其餘一律回主城
  const me = ensurePos(key), s = getSave(key), cur = MAPS[me.m]
  if (!cur?.sectHome) {   // 離開後只會在主城或本宗入口地圖
    if (me.m === 'town' || (cur && me.m === R.sectHomeOf(s.sect)?.map)) return sectHomeResync(key, me, s)
    return { ok: false, error: '你不在宗門駐地中。' }
  }
  if (limited(key, 'secthome', 800)) return { ok: false, cd: true, error: '操作太快，請稍後再試。' }
  const src = me.homeFrom === 'gate' && s.sect === cur.sectHome ? MAPS[R.SECT_HOMES[cur.sectHome].map] : null
  const gate = src?.deco.sectGate, map = gate ? src : MAPS.town, logs = [[`你離開了「${cur.name}」。`, 'gold']]
  storyProgress(s, { t: 'enter', map: map.id }, logs)
  return mjMove(key, map, gate ? { x: gate.x, y: gate.y + 1 } : TOWN_SPAWN, logs)
}
/* ---------- 【小秘境】每圈一座的副本 ----------
 * 入口在啟動時與宗門爭鋒換週時決定，放在該地圖的 deco.mijing = { x, y, ring, name }。每次進入建立一張獨立地圖 'mj' + 流水號（帶 world，沿用野外的妖獸 AI、攻擊、擊殺）。
 * map.mijing = { ring, members: [key...], wave: 0～4（4＝BOSS）, end, done,
 *   n: 進入人數（決定血量與數量）, from: 入口地圖 id, left: 上次通知的剩餘數, nextAt: 下一波時間（0＝未排定）, backAt: 通關後送回時間,
 *   seq: 妖獸編號, tiles: 可走格子（離中央由近到遠）, last: 道號 -> { x, y, t }（最後在線位置與時間，斷線重連用）,
 *   gate: 進入時的入口（換週後入口會搬走，送回時仍用這個位置）, start: 開啟時間, dmg: 道號 -> 對妖獸的有效傷害總和 }
 * 存檔欄位 s.mijingRun = { day, t }：人在副本中的記號，離開時刪除；登入時還在但找不到副本＝伺服器重啟過，退還次數。
 *   game-rules.js 的 migrate 與 runAction 都會保留未知欄位（不會清掉），publicSave 只挑固定欄位，所以可以直接放在存檔裡。
 * 只存在記憶體；成員全部離開就刪除 MAPS 與 fields。數值在 shared/game-rules.js 的 R.MIJING。 */
const MJ_OFFLINE_MS = 60000, MJ_WAVE_GAP = 3000, MJ_FIRST = 1000, MJ_BACK_MS = 5000   // MJ_FIRST：第一波前留時間讓前端切換地圖
const mjMaps = new Map()   // 副本 id -> 地圖
let mjSeq = 1
let mjGatesPlaced = false
const MJ_ASK_MS = 15000, MJ_IDLE_SHARE = 0.05   // 隊友回覆期限；傷害占全隊比例低於此值沒有寶箱
const mjAsks = new Map()   // 等待隊友回覆：隊長 key -> { until, src, gate, asks: Map<隊友 key, null 未回覆 | true | false>, notes: 要告知隊長的日誌 }
const mjOf = (key) => [...mjMaps.values()].find((m) => m.mijing.members.includes(key))
// 從 origin 走得到、站得下的格子，依離 (x, y) 的距離由近到遠
const mjTiles = (map, origin, x, y) => reachableTiles(map.rows, origin).map(([tx, ty]) => ({ x: tx + 0.5, y: ty + 0.5 }))
  .filter((p) => !mapCollide(map, p.x, p.y, MON_R)).sort((a, b) => Math.hypot(a.x - x, a.y - y) - Math.hypot(b.x - x, b.y - y))
function mjPlaceGates() {   // 每圈挑 id 排序第一張、非爭奪地圖的野外地圖；整圈都是爭奪地圖時仍用第一張
  mjGatesPlaced = true
  for (const map of Object.values(MAPS)) if (map.deco) delete map.deco.mijing   // 先清掉舊入口
  R.MIJING.names.forEach((name, i) => {
    const ring = i + 1
    const maps = WORLD.maps.filter((w) => w.ring === ring).map((w) => MAPS[w.id]).sort((a, b) => (a.id < b.id ? -1 : 1))
    for (const map of [...maps.filter((m) => !isWarMap(m.id)), ...maps.filter((m) => isWarMap(m.id))]) {
      const far = (p, list, d) => list.every((q) => Math.hypot(p.x - q.x, p.y - q.y) > d)
      const W = map.rows[0].length, H = map.rows.length, nodes = nodesOf(map)
      const spots = map.spots.map(([x, y]) => ({ x: x + 0.5, y: y + 0.5 }))   // worldSpots 已保證走得到、離傳點 5 格以上
        .filter((p) => !mapCollide(map, p.x, p.y) && far(p, [map.spawn, map.originalSpawn], 5) && (!map.deco.sectGate || far(p, [map.deco.sectGate], 5)))   // 也避開宗門駐地入口
        .sort((a, b) => Math.hypot(a.x - W / 2, a.y - H / 2) - Math.hypot(b.x - W / 2, b.y - H / 2))
      const open = (p) => [-1, 0, 1].every((dx) => [-1, 0, 1].every((dy) => !tileBlocked(map, p.x + dx, p.y + dy)))
      const at = spots.find((p) => open(p) && far(p, nodes, 3)) || spots.find(open) || spots[0]   // 盡量選開闊、不壓到採集點的位置
      if (!at) continue
      map.deco.mijing = { x: at.x, y: at.y, ring, name }
      return console.log(`小秘境入口：第 ${ring} 圈「${name}」在「${map.name}」(${at.x}, ${at.y})`)
    }
    console.error(`小秘境入口：第 ${ring} 圈找不到可用位置`)
  })
}
// 妖獸種類：前面是入口地圖原本的種類（血量依人數放大），最後一隻是守關 BOSS
function mjDefs(monsters, n) {
  const M = R.MIJING, mul = M.hpMul[Math.min(n, M.hpMul.length) - 1]
  const top = skillV2 ? monsters[strongestIndex(monsters)] : monsters.reduce((a, b) => (b.exp > a.exp ? b : a))
  return [
    ...monsters.map((m) => ({ ...m, hp: Math.round(m.hp * mul) })),
    { ...top, name: '秘境守衛・' + top.name, base: top.name, hp: Math.round(top.hp * M.bossHp * mul), atkMin: Math.round(top.atkMin * M.bossAtk), atkMax: Math.round(top.atkMax * M.bossAtk) },
  ]
}
const mjNames = (keys) => keys.map((k) => `「${nameOf(k)}」`).join('、')
const mjTell = (key, text) => sendTo(key, 'chat', systemMessage(text))   // 只給本人看的系統訊息
// 在線、與入口同一張地圖、離入口 15 格內
function mjNear(key, src, gate, online) {
  const p = positions.get(key)
  return !hiddenGM(key) && !!p && p.m === src.id && online.includes(key) && Math.hypot(p.x - gate.x, p.y - gate.y) <= 15
}
function mjEnter(key) {   // POST /api/mijing/enter：沒有可邀請的隊友就直接進入，否則先詢問隊友
  const fail = (error) => ({ ok: false, error }), t = now(), online = onlineKeys()
  if (mjAsks.has(key)) return fail('正在等待隊友回覆')
  if (tribs.has(key)) return fail(TRIB_LOCKED)
  const me = ensurePos(key), src = MAPS[me.m]
  if (src?.tower) return fail('試煉塔中無法進入小秘境。')
  if (src?.mijing) return fail('你已在小秘境中。')
  const gate = src?.deco?.mijing
  if (!gate || Math.hypot(me.x - gate.x, me.y - gate.y) > 2.5) return fail('請走到小秘境入口旁。')
  if (!online.includes(key)) return fail('請先連線再進入小秘境。')   // 沒有即時連線收不到波次，也會被當成離線
  if (limited(key, 'mijing', 1000)) return fail('操作太快，請稍後再試。')
  const pt = partyGet(key)
  if (pt && pt.leader !== key) return fail('只有隊長能開啟小秘境。')
  const need = Math.max(0, src.world.realm - 1), low = (k) => getSave(k).realm < need, spent = (k) => R.mijingLeft(getSave(k), t) <= 0
  if (low(key)) return fail(`境界不足，至少需要${R.REALMS[need]}期。`)
  if (spent(key)) return fail(`今天的小秘境次數已用完（每天 ${R.MIJING.daily} 次）。`)
  const mates = pt ? pt.members.filter((k) => k !== key && mjNear(k, src, gate, online)) : []
  const lows = mates.filter(low), spents = mates.filter((k) => !low(k) && spent(k)), able = mates.filter((k) => !low(k) && !spent(k))
  const notes = []
  if (lows.length) notes.push([`${mjNames(lows)}境界不足（至少需要${R.REALMS[need]}期），無法一同進入小秘境。`, 'danger'])
  if (spents.length) notes.push([`${mjNames(spents)}今天的小秘境次數已用完，無法一同進入。`, 'danger'])
  if (!able.length) return mjOpen(src, gate, [key], notes)
  const until = t + MJ_ASK_MS
  mjAsks.set(key, { until, src, gate, asks: new Map(able.map((k) => [k, null])), notes })
  for (const k of able) sendTo(k, 'mijingAsk', { leader: nameOf(key), name: gate.name, ring: gate.ring, left: R.mijingLeft(getSave(k), t), until })
  return { ok: true, waiting: true, until }
}
function mjAnswer(key, accept) {   // POST /api/mijing/answer：隊友回覆
  if (typeof accept !== 'boolean') return { ok: false, error: '回覆無效' }
  const t = now(), found = [...mjAsks].filter(([, a]) => a.until > t && a.asks.get(key) === null).pop()
  if (!found) return { ok: false, error: '邀請不存在或已過期' }
  const [leader, ask] = found
  ask.asks.set(key, accept)
  sendTo(leader, 'mijingWait', mjWait(ask))
  if (![...ask.asks.values()].includes(null)) mjAskEnd(leader)
  return { ok: true }
}
function mjWait(ask) {
  const pick = (v) => [...ask.asks].filter(([, a]) => a === v).map(([k]) => nameOf(k))
  return { names: pick(true), declined: pick(false) }
}
function mjAskEnd(leader) {   // 全部回覆或時間到：重新確認資格後，帶隊長與同意的人進入
  const ask = mjAsks.get(leader), { src, gate, notes } = ask, t = now(), online = onlineKeys(), pt = partyGet(leader)
  mjAsks.delete(leader)
  const agreed = [...ask.asks].filter(([, a]) => a).map(([k]) => k)
  let r
  if (!mjNear(leader, src, gate, online)) r = { ok: false, error: '隊長已離開小秘境入口，開啟取消。' }
  else if (pt && pt.leader !== leader) r = { ok: false, error: '隊長已更換，小秘境開啟取消。' }
  else if (R.mijingLeft(getSave(leader), t) <= 0) r = { ok: false, error: '隊長今天的小秘境次數已用完，開啟取消。' }
  else {
    const go = agreed.filter((k) => pt?.members.includes(k) && mjNear(k, src, gate, online) && R.mijingLeft(getSave(k), t) > 0)
    const skip = agreed.filter((k) => !go.includes(k))
    if (skip.length) notes.push([`${mjNames(skip)}已離開隊伍、不在入口附近或次數已用完，未能一同進入。`, 'danger'])
    r = mjOpen(src, gate, [leader, ...go], notes)
  }
  if (r.ok) return sendTo(leader, 'warp', r)
  sendTo(leader, 'mijingWait', { ...mjWait(ask), error: r.error })   // error：開啟取消，前端可關閉等待視窗
  for (const k of [leader, ...agreed]) mjTell(k, r.error)
}
// 建立副本並帶 keys 進入（第一位是隊長），回傳隊長的換地圖資料；notes 是只給隊長看的日誌。資格由呼叫端檢查
function mjOpen(src, gate, keys, notes) {
  const t = now()
  // 先把副本建好再扣次數
  const n = keys.length, defs = mjDefs(src.loc.monsters, n), { portals, mijing, sectGate, ...deco } = src.deco   // 副本不帶傳點與入口
  const tiles = mjTiles(src, src.spawn, src.rows[0].length / 2, src.rows.length / 2)
  if (!tiles.length) return { ok: false, error: '小秘境暫時無法進入。' }
  const map = {
    id: 'mj' + mjSeq++, name: gate.name, rows: src.rows, npcs: [], spots: [], spawn: { ...tiles[0] }, theme: src.theme, bg: src.bg, occ: src.occ, deco,
    world: { ring: gate.ring, realm: src.world.realm },
    loc: { ...src.loc, name: gate.name, monsters: defs },
    types: defs.map(({ id, name, base, icon, hp, atkMin, atkMax, exp }) => ({ id, name, base, icon, hp, atkMin, atkMax, exp })),   // base：BOSS 原本的妖獸名稱，供前端找圖
    mijing: { ring: gate.ring, members: keys.slice(), wave: 0, end: t + R.MIJING.timeLimit * 1000, done: false, n, from: src.id, left: 0, nextAt: t + MJ_FIRST, backAt: 0, seq: 0, tiles, last: new Map(), gate, start: t, dmg: new Map() },
  }
  MAPS[map.id] = map; mjMaps.set(map.id, map); fields[map.id] = { mons: [], acc: 0 }
  let mine = null
  keys.forEach((k, i) => {
    const s = getSave(k)
    R.mijingUse(s, t)
    s.mijingRun = { day: s.mijing.day, t }   // 人在副本中的記號，伺服器重啟後退還次數用
    const r = mjMove(k, map, tiles[i % tiles.length], [...(i ? [] : notes), [`踏入小秘境「${map.name}」，限時 ${Math.round(R.MIJING.timeLimit / 60)} 分鐘，擊敗所有妖獸與秘境守衛！`, 'gold']])
    map.mijing.last.set(k, { x: r.x, y: r.y, t })
    if (!i) mine = r
    else sendTo(k, 'warp', r)
  })
  return mine
}
// 離開副本（通關、時間到、死亡、離開、移出）：刪除記號。比對開啟時間，避免誤刪之後另一次進入的記號
function mjRunEnd(map, key) {
  if (!Object.hasOwn(db.players, key)) return
  const s = getSave(key)
  if (s.mijingRun && s.mijingRun.t === map.mijing.start) { delete s.mijingRun; dirty = true }
}
// 登入時：有記號卻不在任何副本＝副本因伺服器重啟消失，當天的退還 1 次
function mjRefund(key) {
  const s = getSave(key), run = s.mijingRun
  if (!run || mjOf(key)) return
  delete s.mijingRun; dirty = true
  const today = new Date(now() + TW_OFFSET).toISOString().slice(0, 10)
  if (run.day !== today) return
  if (s.mijing.day === today) s.mijing.n = Math.max(0, s.mijing.n - 1)
  mail(key, { kind: 'note', text: '小秘境因伺服器維護中斷，已退還 1 次進入次數。' })   // 傳書會寫進日誌，並帶上最新存檔
}
// GM 改名：副本與等待中邀請的 key 換成新的
function mjRename(old, key) {
  const move = (map) => { if (map.has(old)) { map.set(key, map.get(old)); map.delete(old) } }
  for (const { mijing: mj } of mjMaps.values()) {
    mj.members = mj.members.map((k) => (k === old ? key : k))
    move(mj.last); move(mj.dmg)
  }
  move(mjAsks)
  for (const ask of mjAsks.values()) move(ask.asks)
}
function gmRestrictedMap(key) {
  const map = MAPS[positions.get(key)?.m]
  if (tribs.has(key) || map?.trib) return '渡劫台'
  if (map?.mijing || mjOf(key)) return '小秘境'
  if (map?.tower) return '試煉塔'
}

function gmDestination(target, online, origin) {
  if (isGMKey(target)) return { error: '不能傳送到自己身邊。' }
  const at = positions.get(target)
  if (!online.has(target) || !at) return { error: '對方不在線上' }
  if (origin) return { error: '請先離開' + origin + '。' }
  const blocked = at.m === 'cave' ? '洞府' : gmRestrictedMap(target)
  if (blocked) return { error: '對方在' + blocked + '，無法傳送。' }
  const map = MAPS[at.m]
  if (!map || !Number.isFinite(at.x) || !Number.isFinite(at.y) || mapCollide(map, at.x, at.y, MOVE_CHECK_R))
    return { error: '對方位置無效。' }
  const portals = (map.deco?.portals || []).filter(pt => pt?.to && MAPS[pt.to])
  let fallback
  for (const [dx, dy] of SAFE_OFFSETS) {
    const d = Math.hypot(dx, dy)
    if (d < 1) continue
    if (d > 2) break
    const x = at.x + dx, y = at.y + dy
    if (mapCollide(map, x, y) || !pathClear(map, at.x, at.y, x, y)) continue
    const dest = { map, spot: { x, y } }
    if (!portals.some(pt => Math.hypot(x - pt.x, y - pt.y) <= 1.5)) return dest
    fallback ||= dest
  }
  if (fallback) return fallback
  // 預先檢查完整碰撞半徑，避免 placeAt 回退到出生點。
  if (mapCollide(map, at.x, at.y)) return { error: '附近沒有安全落點。' }
  return { map, spot: at }
}

function gmTravelApi(key, route, b) {
  const me = positions.get(key), origin = gmRestrictedMap(key)
  if (route === '/api/gm/stealth') {
    const { on } = b
    if (typeof on !== 'boolean') return { error: '請指定是否隱身。' }
    if (on) {
      if (partyGet(key)) return { error: '請先退出隊伍再隱身。' }
      if (origin) return { error: '請先離開' + origin + '再隱身。' }
      leaveFx(key, me)
      if (boss.fx) delete boss.fx[key]
      combat.delete(key)
      petCombat.delete(db.players[key])
      if (casting.has(key) && me) {
        for (const [other, pos] of positions) if (pos.m === me.m && (me.m !== 'cave' || other === key))
          sendTo(other, 'cast', { n: nameOf(key), s: '', ms: 0 })
      }
      casting.delete(key)
      pendingSwings.delete(key)
      dropPractice(key)
      if (me) { delete me.gather; delete me.gatherUntil }
      getSave(key).battle = null
    }
    db.players[key].gmStealth = on
    dirty = posDirty = true
    sendTo(key, 'gmStealth', { on })
    return { ok: true, on }
  }
  const online = new Set(onlineKeys())
  if (route === '/api/gm/players') {
    const list = []
    for (const target of online) {
      if (isGMKey(target) || !playerOf(target)) continue
      const { error } = gmDestination(target, online, origin)
      const map = MAPS[positions.get(target)?.m]?.name || '未知地圖'
      list.push({ name: nameOf(target), map, can: !error, ...(error && { why: error }) })
    }
    return { ok: true, list }
  }
  if (typeof b.name !== 'string' || !b.name.trim()) return { error: '請指定玩家。' }
  const dest = gmDestination(b.name.trim().toLowerCase(), online, origin)
  if (dest.error) return dest
  const logs = me?.m === 'cave' ? caveLeave(me, getSave(key)) : []
  return mjMove(key, dest.map, dest.spot, logs)
}

// 把玩家移到 map 的 at，回傳與 /api/warp 相同格式的資料
function mjMove(key, map, at, logs) {
  const me = ensurePos(key), s = getSave(key)
  s.battle = null; s.selectedLocation = null; s.v = (s.v || 0) + 1; dirty = true
  casting.delete(key)
  delete me.gather; clearSpot(me, key)
  me.m = map.id; placeAt(me, map, at.x, at.y); me.t = Date.now(); me.f = 'd'; posDirty = true
  return { ok: true, map: mapInfo(map), x: me.x, y: me.y, logs, state: clientSave(s) }
}
const mjStatus = (map) => ({ name: map.name, wave: Math.max(1, map.mijing.wave), left: map.mijing.left, end: map.mijing.end })
function mjWave(map) {   // 生成下一波；三波之後是 BOSS
  const mj = map.mijing, M = R.MIJING, defs = map.loc.monsters, boss = mj.wave >= M.waves.length
  const count = boss ? 1 : M.waves[mj.wave] + (mj.n - 1) * M.partyExtra
  // 生在中央附近 5～13 格、離玩家 4 格以上；地形太窄時放寬
  const c = map.spawn, inside = [...positions.values()].filter((p) => p.m === map.id)
  const clear = mj.tiles.filter((p) => inside.every((q) => Math.hypot(p.x - q.x, p.y - q.y) > 4))
  const near = clear.filter((p) => { const d = Math.hypot(p.x - c.x, p.y - c.y); return d >= 5 && d <= 13 })
  const pool = near.length >= count ? near : clear.length ? clear : mj.tiles
  const mons = []
  for (let j = 0; j < count; j++) {
    const { x, y } = pool[Math.floor(Math.random() * pool.length)], t = boss ? defs.length - 1 : Math.floor(Math.random() * (defs.length - 1))
    mons.push({ i: mj.seq++, t, x, y, sx: x, sy: y, hp: defs[t].hp, st: 0, tg: null, cd: 1, wt: Math.random() * 3, wx: x, wy: y, rs: 0, dmg: {} })   // 編號不重複，前端才不會和上一波混淆
  }
  fields[map.id].mons = mons
  mj.wave++; mj.nextAt = 0; mj.left = count
  towerSend(map.id, 'mijing', mjStatus(map))
}
function mjReward(map, key, online) {   // 通關寶箱：在線直接入帳；斷線中的成員改寄傳書（背包沒有上限，不會放不下）
  const reward = R.mijingReward(map.mijing.ring)
  const logs = []
  if (skillV2 && reward) {
    const s = getSave(key)
    R.artEvent(s, { t: 'mijing' }, logs)
    if (!online) { s.v++; dirty = true }
  }
  if (!online) {
    const text = `小秘境「${map.name}」通關寶箱` + (logs.length ? '，' + logs.map(([msg]) => msg).join(' ') : '')
    mail(key, { kind: 'reward', stones: reward.stones, jade: reward.jade, text: `${text}：靈石 ${reward.stones}${reward.jade ? `、仙玉 ${reward.jade}` : ''}` })
    for (const { item, qty } of reward.items) if (Object.hasOwn(R.ITEMS, item)) mail(key, { kind: 'item', item, qty, text: `${text}：${R.ITEMS[item].name} × ${qty}` })
    return
  }
  const s = getSave(key)
  s.stones += reward.stones
  s.jade = (Number(s.jade) || 0) + reward.jade
  for (const { item, qty } of reward.items) if (Object.hasOwn(R.ITEMS, item)) creditItem(s.inventory, item, qty)
  s.v = (s.v || 0) + 1; dirty = true
  sendTo(key, 'mijingDone', { win: true, reward, ...(skillV2 && { logs }), state: clientSave(s) })
}
function mjClose(map, logs) {   // 把還在裡面的人送回入口旁，刪除副本
  const src = MAPS[map.mijing.from], gate = map.mijing.gate
  const tiles = mjTiles(src, gate, gate.x, gate.y).slice(1, 9)   // 跳過入口本身
  let i = 0
  for (const [k, p] of positions) if (p.m === map.id && Object.hasOwn(db.players, k)) sendTo(k, 'warp', mjMove(k, src, tiles.length ? tiles[i++ % tiles.length] : gate, logs))
  mjDrop(map)
}
function mjDrop(map) {
  mjMaps.delete(map.id); delete MAPS[map.id]; delete fields[map.id]; if (skillV2) activeFields.delete(map.id)
  tickErrs.delete(map.id); tickErrs.delete(map.id + '#step')
  for (const k of map.mijing.members) mjRunEnd(map, k)
}
function mjAbort(map) {   // 副本連續出錯：送回入口並刪除；連送回都失敗時改送主城
  const logs = [[`小秘境「${map.name}」發生異常，你被傳送離開。`, 'danger']]
  try { return mjClose(map, logs) } catch (e) { console.error('小秘境關閉錯誤：', e && e.stack || e) }
  for (const [k, p] of positions) if (p.m === map.id) try { sendTo(k, 'warp', mjMove(k, MAPS.town, TOWN_SPAWN, logs)) } catch (e) { console.error('小秘境送回錯誤：', e && e.stack || e) }
  mjDrop(map)
}
// 主迴圈錯誤紀錄：id -> { n: 連續出錯次數, logAt: 上次印出時間 }。同一張地圖 60 秒內只印一次；小秘境連續 3 次就關閉副本
const tickErrs = new Map()
function tickOk(id) { const r = tickErrs.get(id); if (r) r.n = 0 }
function tickFail(id, map, e) {
  const r = tickErrs.get(id) || { n: 0, logAt: 0 }, t = now()
  tickErrs.set(id, r); r.n++
  if (t - r.logAt >= 60000) { r.logAt = t; console.error(`遊戲迴圈錯誤（${id}）：`, e && e.stack || e) }
  if (map?.mijing && r.n >= 3) mjAbort(map)
}
function mjTick(t) {   // 由遊戲迴圈每 0.1 秒呼叫
  for (const [leader, ask] of [...mjAsks]) if (t >= ask.until) try { mjAskEnd(leader) } catch (e) { console.error('小秘境開啟錯誤：', e && e.stack || e) }
  if (!mjMaps.size) return
  const online = new Set(onlineKeys())
  for (const map of [...mjMaps.values()]) {
    const id = map.id + '#step'
    try { mjStep(map, t, online); tickOk(id) } catch (e) { tickFail(id, map, e) }
  }
}
function mjStep(map, t, online) {
  const mj = map.mijing
  // 死亡、回城、去別處＝離開；斷線超過 60 秒也移出
  const before = mj.members
  mj.members = before.filter((k) => {
    if (!Object.hasOwn(db.players, k)) return false
    const at = mj.last.get(k)
    if (!online.has(k)) return t - at.t <= MJ_OFFLINE_MS
    const p = positions.get(k)
    if (!p || p.m !== map.id) return false
    at.x = p.x; at.y = p.y; at.t = t
    return true
  })
  for (const k of before) if (!mj.members.includes(k)) mjRunEnd(map, k)
  if (!mj.members.length) return mjDrop(map)
  if (mj.done) { if (t >= mj.backAt) mjClose(map, [[`離開小秘境「${map.name}」。`, 'gold']]); return }
  const left = fields[map.id].mons.filter((m) => m.st !== 2).length
  if (left !== mj.left) { mj.left = left; towerSend(map.id, 'mijing', mjStatus(map)) }
  if (!left && mj.wave > R.MIJING.waves.length) {   // BOSS 倒下＝通關
    mj.done = true; mj.backAt = t + MJ_BACK_MS
    const total = [...mj.dmg.values()].reduce((a, d) => a + d, 0)
    for (const k of mj.members) {
      mjRunEnd(map, k)
      const idle = mj.n > 1 && (mj.dmg.get(k) || 0) < total * MJ_IDLE_SHARE   // 組隊掛機不出手：沒有寶箱
      if (idle) sendTo(k, 'mijingDone', { win: true, reward: null, idle: true, state: clientSave(getSave(k)) })
      else mjReward(map, k, online.has(k))
    }
    return
  }
  if (t >= mj.end) {
    towerSend(map.id, 'mijingDone', { win: false })
    return mjClose(map, [[`小秘境「${map.name}」時間已到，你被傳送回入口。`, 'danger']])
  }
  if (left) return
  if (!mj.nextAt) mj.nextAt = t + MJ_WAVE_GAP
  else if (t >= mj.nextAt) mjWave(map)
}
setInterval(() => {
  const dt = 0.1, byMap = {}, tickTime = now()
  try { tribTick(tickTime) } catch (e) { tickFail('trib', null, e) }   // 【渡劫】
  mjTick(tickTime)     // 【小秘境】裡面每個副本各自有錯誤保護
  const online = new Set(onlineKeys())
  for (const [k, p] of positions) if (!hiddenGM(k) && p.m !== 'town' && p.m !== 'cave' && online.has(k)) (byMap[p.m] = byMap[p.m] || []).push([k, p])
  for (const id of Object.keys(fields)) if (!byMap[id] && !MAPS[id]?.mijing) {   // 小秘境副本由 mjTick 管理（全員短暫斷線時保留）
    delete fields[id]
    if (skillV2) activeFields.delete(id)
    for (const k of GM_NAMES) if (hiddenGM(k) && positions.get(k)?.m === id) sendTo(k, 'mon', { m: id, list: [] })
  }
  for (const id of Object.keys(byMap)) {
    const map = MAPS[id]; if (!map || !map.loc) continue
    try {   // 每張地圖各自保護：一張出錯不影響其他地圖，也不會中斷主迴圈
    const f = fields[id] || (fields[id] = makeField(map)), defs = map.loc.monsters
    const targets = byMap[id].filter(([, p]) => !isAway(p, tickTime))
    for (const m of f.mons) {
      const def = defs[m.t]
      if (m.st === 2 && map.mijing) continue   // 【小秘境】副本妖獸不重生
      if (m.st === 2) { m.rs -= dt; if (m.rs <= 0) { if (skillV2) clearMonFx(m); m.st = 0; m.hp = def.hp; m.x = m.sx; m.y = m.sy; m.dmg = {} } continue }
      m.cd -= skillV2 && !map.tower && m.slow?.until > tickTime ? dt / (1 + m.slow.pct) : dt
      if (map.tower) { towerBossTick(id, map, m, def, byMap[id], dt); continue }   // 【試煉塔 BOSS】技能 AI
      // 練氣、築基妖獸只追擊傷害處理指定的玩家，失去目標後直接回家。
      const PASSIVE_MAX_RING = 2
      const passive = map.world?.ring >= 1 && map.world.ring <= PASSIVE_MAX_RING
      let tgt = m.tg && targets.find(([k]) => k === m.tg), best = tgt ? Math.hypot(tgt[1].x - m.x, tgt[1].y - m.y) : Infinity
      if (best > AGGRO * 2) tgt = null
      if (hiddenGM(m.tg)) m.returning = true
      if (m.returning && (tgt || m.st !== 1)) delete m.returning
      if (!tgt && !passive && !m.returning) {
        best = AGGRO
        for (const e of targets) {
          const p = e[1], d = Math.hypot(p.x - m.x, p.y - m.y)
          // 只限制新目標，採集有效期包含完成請求的延遲容許時間。
          if (d > 3 && ((p.gather && tickTime <= p.gather.end + 4000) || tickTime < p.gatherUntil)) continue
          if (d < best) { best = d; tgt = e }
        }
      }
      if (tgt && Math.hypot(m.x - m.sx, m.y - m.sy) > LEASH) tgt = null
      if (tgt) {
        m.tg = tgt[0]; m.st = 1
        const d = Math.hypot(tgt[1].x - m.x, tgt[1].y - m.y)
        if (d > 1.0) stepMon(map, m, tgt[1].x, tgt[1].y, 2.6, dt)
        if (d < 1.25 && m.cd <= 0) { m.cd = 1.5 + Math.random() * 0.4; monHit(tgt[0], def, rint(def.atkMin, def.atkMax), m) }
      } else {
        m.tg = null
        const away = Math.hypot(m.x - m.sx, m.y - m.sy)
        if (m.st === 1 || away > LEASH) { m.st = 1; stepMon(map, m, m.sx, m.sy, 4, dt); m.hp = Math.min(def.hp, m.hp + def.hp * 0.05 * dt); if (away < 0.6) { if (skillV2) clearMonFx(m); m.st = 0; m.hp = def.hp; m.dmg = {} } }   // 回滿血時傷害紀錄一併清空
        else {
          m.wt -= dt
          if (m.wt <= 0) {
            m.wt = 2 + Math.random() * 3
            const x = m.sx + (Math.random() - 0.5) * 6, y = m.sy + (Math.random() - 0.5) * 6
            // 每次只試一點，太靠近採集點就保留舊目標，等下次再選。
            if (!map.world || !nodesOf(map).some(p => (x - p.x) ** 2 + (y - p.y) ** 2 < 6.5 ** 2)) {
              m.wx = x; m.wy = y
            }
          }
          if (!mapCollide(map, m.wx, m.wy, MON_R)) stepMon(map, m, m.wx, m.wy, 0.9, dt) }
      }
    }
    f.acc += dt
    if (f.acc >= 0.2) {
      f.acc = 0
      const list = f.mons.map((m) => [m.i, m.t, +m.x.toFixed(2), +m.y.toFixed(2), Math.ceil(m.hp), m.st])
      for (const [k] of byMap[id]) sendTo(k, 'mon', { m: id, list })
      // 旁觀者接收妖獸位置，但不維持空地圖的刷新。
      for (const k of GM_NAMES) if (hiddenGM(k) && positions.get(k)?.m === id) sendTo(k, 'mon', { m: id, list })
    }
    tickOk(id)
    } catch (e) { tickFail(id, map, e) }
  }
}, 100)


// 【渡劫】場地圖為 jpg；【功法特效】art/ 與 art/town/ 另開放 webp；【洞府自由佈置】art/cave/ 只開放 png，以及剛好 art/cave/objects.json 這一個 json
const HD2D_FILE = /^(?:[\w-][\w.-]*\.js|town-data\.json|art\/(?:town\/)?[\w-][\w.-]*\.(?:png|jpg|webp)|art\/cave\/[\w-][\w.-]*\.png|art\/sect-home\/[\w-]+\.webp|art\/cave\/objects\.json)$/
function serveHd2d(req, res, rawPath) {
  const missing = () => { res.writeHead(404); res.end('Not found') }
  const file = rawPath.slice('/hd2d/'.length)
  if (req.method !== 'GET' || !rawPath.startsWith('/hd2d/') || !HD2D_FILE.test(file) ||
      file.includes('..') || /^(?:serve\.js$|embed-test\.)/i.test(file)) return missing()

  fs.readFile(path.join(__dirname, 'prototype', 'hd2d', file), (err, buf) => {
    if (err) return missing()
    const tag = '"' + crypto.createHash('sha256').update(buf).digest('hex') + '"'
    const headers = { 'Cache-Control': 'no-cache', ETag: tag }
    const tags = (req.headers['if-none-match'] || '').split(',').map(t => t.trim().replace(/^W\//, ''))
    if (tags.includes('*') || tags.includes(tag)) {
      res.writeHead(304, headers)
      return res.end()
    }
    // 依副檔名決定：.json（town-data.json、art/cave/objects.json）皆為 application/json; charset=utf-8
    headers['Content-Type'] = MIME[path.extname(file).toLowerCase()] || 'application/octet-stream'
    res.writeHead(200, headers)
    res.end(buf)
  })
}

// 【背景音樂與音效】只開放曲目表 /audio/bgm.json、/audio/bgm/<檔名>.mp3 與 /audio/sfx/<檔名>.wav，其餘 /audio/ 路徑一律 404
const AUDIO_FILE = /^\/audio\/(?:bgm\.json|bgm\/[a-z0-9][a-z0-9_-]{0,31}\.mp3|sfx\/[a-z0-9][a-z0-9_-]{0,31}\.wav)$/
// 解析 Range 標頭：回傳 null＝送整個檔案、false＝範圍不合法（416）、{ start, end }＝部分內容
function parseRange(value, size) {
  // 非 bytes 單位、或一次要求多段範圍時，依 HTTP 規範可忽略 Range，直接送整個檔案
  if (!value || !/^\s*bytes\s*=/i.test(value) || value.includes(',')) return null
  const m = /^\s*bytes\s*=\s*(\d*)-(\d*)\s*$/i.exec(value)
  if (!m || (!m[1] && !m[2])) return false
  let start, end
  if (!m[1]) {   // bytes=-N：最後 N 個位元組
    if (Number(m[2]) === 0) return false
    start = Math.max(0, size - Number(m[2])); end = size - 1
  } else {
    start = Number(m[1]); end = m[2] ? Number(m[2]) : Infinity
    if (end < start) return false
    end = Math.min(end, size - 1)
  }
  return start < size ? { start, end } : false
}
function serveAudio(req, res, rawPath) {
  const missing = () => { res.writeHead(404); res.end('Not found') }
  const head = req.method === 'HEAD'
  if ((req.method !== 'GET' && !head) || !AUDIO_FILE.test(rawPath)) return missing()

  const full = path.join(__dirname, rawPath)
  fs.stat(full, (err, st) => {
    if (err || !st.isFile()) return missing()
    const ext = path.extname(full), isAudio = ext === '.mp3' || ext === '.wav'
    const tag = `"${st.size.toString(16)}-${Math.floor(st.mtimeMs).toString(16)}"`
    const headers = { 'Cache-Control': isAudio ? 'public, max-age=86400' : 'no-cache', ETag: tag }
    if (isAudio) headers['Accept-Ranges'] = 'bytes'
    const tags = (req.headers['if-none-match'] || '').split(',').map(t => t.trim().replace(/^W\//, ''))
    if (tags.includes('*') || tags.includes(tag)) { res.writeHead(304, headers); return res.end() }

    // If-Range 與目前版本不符時要送整個檔案，避免新舊檔案的片段混在一起；HEAD 不處理 Range
    const ifRange = req.headers['if-range']
    const range = isAudio && !head && (!ifRange || ifRange.trim() === tag) ? parseRange(req.headers.range, st.size) : null
    if (range === false) {
      res.writeHead(416, { 'Content-Range': `bytes */${st.size}`, 'Accept-Ranges': 'bytes', 'Cache-Control': 'no-store' })
      return res.end()
    }
    const start = range ? range.start : 0, end = range ? range.end : st.size - 1
    headers['Content-Type'] = MIME[ext]
    headers['Content-Length'] = end - start + 1
    if (range) headers['Content-Range'] = `bytes ${start}-${end}/${st.size}`
    const status = range ? 206 : 200
    if (head || st.size === 0) { res.writeHead(status, headers); return res.end() }

    // 串流傳送，不一次讀進記憶體；檔案成功開啟後才送標頭，開檔失敗仍可回 404
    const stream = fs.createReadStream(full, { start, end })
    stream.on('error', () => { if (res.headersSent) res.destroy(); else missing() })
    stream.on('open', () => {
      if (res.destroyed) return stream.destroy()
      res.writeHead(status, headers)
      stream.pipe(res)
    })
    res.on('close', () => stream.destroy())   // 玩家中途斷線或切歌時關閉檔案
  })
}

// 【多語言】只開放簡體對照表 zh-hans.json，其餘 /content/i18n/ 路徑一律 404；用白名單比對整個原始路徑，防止 ../ 跳出資料夾
const I18N_FILE = /^\/content\/i18n\/zh-hans\.json$/
function serveI18n(res, rawPath) {
  fs.readFile(path.join(__dirname, rawPath), (err, buf) => {
    if (err) { res.writeHead(404); return res.end('Not found') }
    res.writeHead(200, { 'Content-Type': MIME['.json'], 'Cache-Control': 'public, max-age=300' })
    res.end(buf)
  })
}

async function handle(req, res) {
  // 用原始路徑驗證，避免 URL 正規化消除 .. 或轉換反斜線。
  const rawPath = req.url.split('?', 1)[0]
  if (/^\/hd2d(?:[\/\\%#]|$)/.test(rawPath)) return serveHd2d(req, res, rawPath)
  if (/^\/audio(?:[\/\\%#]|$)/.test(rawPath)) return serveAudio(req, res, rawPath)
  if (req.method === 'GET' && I18N_FILE.test(rawPath)) return serveI18n(res, rawPath)
  // 直接比對原始路徑，避免解碼或網址正規化放行其他內容。
  const storyFile = req.method === 'GET' && /^\/content\/(?:story-[a-z0-9-]+|updates)\.json$/.test(rawPath)
  if (/^\/content(?:[\/\\%#]|$)/i.test(rawPath) && !storyFile) { res.writeHead(404); return res.end('Not found') }
  const url = new URL(req.url, 'http://x')
  const p = url.pathname
  if (p.startsWith('/hd2d/')) { res.writeHead(404); return res.end('Not found') }

  // 【工作室看板】伺服器對伺服器呼叫：用專用金鑰驗證，不需玩家登入，也不加 CORS 標頭
  if (req.method === 'GET' && p === '/api/reports/players') {
    res.setHeader('Cache-Control', 'no-store')
    if (!checkReportsKey(req, res)) return
    return json(res, 200, playersReport())
  }
  if (req.method === 'GET' && p === '/api/reports/stats') {
    res.setHeader('Cache-Control', 'no-store')
    if (!checkReportsKey(req, res)) return
    return json(res, 200, statsReport())
  }
  if (req.method === 'GET' && p === '/api/reports/feed') {
    if (!checkReportsKey(req, res)) return
    res.setHeader('Cache-Control', 'no-store')
    // 只挑必要欄位（不含帳號 key），依時間新到舊
    const reports = (db.reports || []).map(({ id, t, from, type, text, ctx, done }) => ({ id, t, from, type, text, ctx, done: !!done })).reverse().sort((a, b) => b.t - a.t)
    return json(res, 200, { ok: true, reports })
  }
  if (req.method === 'GET' && p === '/api/reports/ipcheck') {
    // IP 判定診斷：只回這次請求自己的標頭，不寫入 log 或資料庫
    if (!checkReportsKey(req, res)) return
    res.setHeader('Cache-Control', 'no-store')
    const h = req.headers, ip = clientIp(req)
    return json(res, 200, {
      xff: h['x-forwarded-for'] || null, cf: h['cf-connecting-ip'] || null, tci: h['true-client-ip'] || null, real: h['x-real-ip'] || null,
      remote: req.socket.remoteAddress || null, clientIp: ip, net: ipNetwork(ip), trustCf: process.env.TRUST_CF === '1',
    })
  }
  if (req.method === 'POST' && p === '/api/reports/mark') {
    if (!checkReportsKey(req, res)) return
    const b = (await body(req)) || {}
    if (typeof b.done !== 'boolean') return json(res, 400, { error: 'done 必須是 true 或 false' })
    const r = (db.reports || []).find((x) => x.id === b.id)
    if (!r) return json(res, 404, { error: '找不到這筆回報' })
    r.done = b.done; dirty = true
    return json(res, 200, { ok: true })
  }

  if (req.method === 'GET' && p === '/api/codex') {
    res.setHeader('Cache-Control', 'private, no-store')
    const token = /^Bearer (\S+)$/i.exec(req.headers.authorization || '')?.[1] || url.searchParams.get('token')
    const key = sessionKey(token)
    if (!key) return json(res, 401, { error: '請先登入' })
    const kills = db.players[key].save?.codex?.m
    const mon = Object.create(null)
    for (const [name, info] of Object.entries(codexMon)) {
      mon[name] = kills?.[name] >= R.CODEX_DETAIL ? info : { ...info, loot: null }
    }
    return json(res, 200, { ok: true, mon })
  }
  if (req.method === 'GET' && p === '/api/sectwar') {   // 【宗門爭鋒】本週地圖、宗門排名、個人積分、上週結算
    res.setHeader('Cache-Control', 'private, no-store')
    const token = /^Bearer (\S+)$/i.exec(req.headers.authorization || '')?.[1] || url.searchParams.get('token')
    const key = sessionKey(token)
    if (!key) return json(res, 401, { error: '請先登入' })
    return json(res, 200, sectWarInfo(key))
  }
  if (req.method === 'GET' && p === '/api/stream') {
    const token = url.searchParams.get('token'), key = sessionKey(token)
    if (!key) { res.writeHead(401); return res.end() }
    res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache', Connection: 'keep-alive', 'X-Accel-Buffering': 'no' })
    const wasOnline = onlineKeys().includes(key)
    const hadPos = positions.has(key)
    sectHomeCheck(key)   // 【宗門駐地】重新驗證資格，不符合先送回主城，下面的 hello 會帶主城位置
    const cid = Symbol()
    clients.set(cid, { res, key, token, chatV2: url.searchParams.get('chat') === '2' })
    if (!wasOnline && !isNpc(key)) safeStats(() => playClocks.set(key, { pl: db.players[key], tick: performance.now() }))
    updatePeak()
    const streams = [...clients].filter(([, c]) => c.key === key)
    if (streams.length > 3) {
      const [oldId, oldest] = streams[0]
      removeClient(oldId)
      oldest.res.end()
    }
    let here = null
    if (wasOnline && hadPos) {
      // 同帳號雙開：沿用目前連線的地圖與座標，不把原本視窗拉回主城
      const me = positions.get(key), cur = mapOfPos(key, me) || MAPS.town
      placeAt(me, cur, me.x, me.y)
      here = { map: mapInfo(cur), x: me.x, y: me.y }
    } else { const me = ensurePos(key), sv = getSave(key)   // 閉關的結算與出關訊息留給前端下一次同步（act sync）顯示
      delete me.gather
      const tr = tribs.get(key), mj = mjOf(key)
      if (tr) { tr.off = true; clearSpot(me, key); me.m = 'trib'; placeAt(me, MAPS.trib, tr.x, tr.y); here = { map: mapInfo(MAPS.trib), x: me.x, y: me.y } }   // 【渡劫】斷線 10 秒內重連：回到渡劫台繼續
      else if (mj) { const at = mj.mijing.last.get(key); clearSpot(me, key); me.m = mj.id; placeAt(me, mj, at.x, at.y); here = { map: mapInfo(mj), x: me.x, y: me.y } }   // 【小秘境】斷線 60 秒內重連：回到副本繼續
      else if (sv.cave && sv.cave.sec) { const cm = caveMapFor(key), sp = caveSpawnOf(cm); clearSpot(me, key); me.m = 'cave'; placeAt(me, cm, sp.x, sp.y); here = { map: mapInfo(cm), x: me.x, y: me.y } }   // 【洞府】閉關中重新連線：留在洞府（用自己的佈局）
      else { clearSpot(me, key); me.m = 'town'; placeAt(me, MAPS.town, TOWN_SPAWN.x, TOWN_SPAWN.y) }
      me.t = Date.now() }
    posDirty = true
    combatMap(key,positions.get(key))
    partyOffAt.delete(key)   // 【組隊】重新上線，離線計時歸零
    send(res, 'hello', { hideRealm: db.players[key].hideRealm === true, hero25Only, gearLook, ...(skillV2 && { towerInfo: towerInfo(key) }), party: partyInfo(partyGet(key)), town: townInfo(), here, pos: ownPos(key, posList()), ...(isGMKey(key) && { gmStealth: hiddenGM(key) }), serverTime: now(), sectBuild: sectBuildLvs(), online: presence(), auctions: pubAuctions(), boss: pubBoss(), chatCh, chat: loginChat(key) })
    mjRefund(key)   // 【小秘境】伺服器重啟中斷的副本退還次數
    const mjHere = MAPS[positions.get(key)?.m]
    if (mjHere?.mijing && !mjHere.mijing.done) send(res, 'mijing', mjStatus(mjHere))   // 【小秘境】補送目前波次與剩餘時間
    if (!wasOnline) { broadcast('presence', presence()); if (!isGMKey(key)) sysChat(`「${db.players[key].name}」進入了修仙界。`, true) }
    const hb = setInterval(() => res.write(': hb\n\n'), 20000)
    req.on('close', () => {
      clearInterval(hb); removeClient(cid)
      const me = positions.get(key)
      if (me?.gather?.token === token && ![...clients.values()].some(c => c.token === token)) delete me.gather
      if (Object.hasOwn(db.players, key) && !onlineKeys().includes(key)) { dropPractice(key); if (skillV2) leaveFx(key, me); combat.delete(key); positions.delete(key); posDirty = true; broadcast('presence', presence()); if (!isGMKey(key)) sysChat(`「${db.players[key].name}」離開了修仙界。`, true) }
    })
    return
  }

  if (req.method === 'POST' && p.startsWith('/api/')) {
    const b = await body(req)
    if (p === '/api/login') {
      if (limited(clientIp(req), 'login', 500)) return json(res, 429, { error: '操作太頻繁' })
      const name = cleanName(b.name), pw = String(b.password || '')
      if (name.toLowerCase().startsWith(NPC_PREFIX)) return json(res, 400, { error: '道號不可使用此前綴' })
      if (name.length < 2) return json(res, 400, { error: '道號需 2–12 字' })
      if (pw.length < 4) return json(res, 400, { error: '密碼至少 4 字元' })
      const key = name.toLowerCase()
      const failKey = key + '\0' + clientIp(req)
      const lf = loginFails.get(failKey)
      if (lf && lf.until > now()) return json(res, 429, { error: `密碼錯誤次數過多，請 ${Math.ceil((lf.until - now()) / 60000)} 分鐘後再試` })
      const failLogin = () => {
        const f = failRecord(loginFails, failKey)
        f.n++; f.t = now()
        if (f.n >= LOGIN_MAX_FAIL) { f.n = 0; f.until = now() + LOGIN_LOCK_MS; console.log(`[登入] ${key} 密碼連錯 ${LOGIN_MAX_FAIL} 次，鎖定 5 分鐘（IP ${clientIp(req)}）`) }
        loginFails.set(failKey, f)
        return json(res, 403, { error: '密碼錯誤' })
      }
      let pl = playerOf(key)
      if (!pl && reservedNames.has(key)) return json(res, 400, { error: '道號不可使用保留名稱' })
      let created = false
      if (isGMKey(key)) {
        if (!GM_PASSWORD) return json(res, 403, { error: '伺服器尚未設定 GM_PASSWORD，GM 帳號停用' })
        if (pw !== GM_PASSWORD) return failLogin()
        if (!pl) { const salt = crypto.randomBytes(16).toString('hex'); pl = db.players[key] = { name: 'GM', salt, hash: hashPw(pw, salt), save: null, mail: [], created: now() }; created = true; dirty = true }
      } else if (!pl && (pl = repairBrokenName(key, name, pw)) === 'badpw') {
        return failLogin()   // 【修正亂碼道號】有對應的亂碼舊帳號但密碼不對：不要另外開新帳號
      } else if (pl) {
        // 【修正亂碼道號】以前收資料的 bug 讓少數道號變成「貓���者」；用正確道號＋原密碼登入時，自動把舊帳號改回正確道號
        if (!Object.hasOwn(db.players, key) || db.players[key] !== pl || hashPw(pw, pl.salt) !== pl.hash) return failLogin()
      } else if (!pl) {
        if (resemblesOfficialName(name)) return json(res, 400, { error: '道號太像官方人員，請換一個' })
        if (pw.length < 6) return json(res, 400, { error: '建立新角色時，密碼至少 6 字元' })   // 舊帳號仍可用原本的 4 字密碼登入
        // 同一個網路最多 3 個帳號，且每 48 小時最多建立 1 個（db.ipAccounts 隨存檔上雲端）；已不存在的帳號不計
        // 測試開關：ACCOUNT_PER_IP=0 時完全跳過此限制（不檢查、也不記錄 db.ipAccounts）
        const net = ACCOUNT_PER_IP_OFF ? '' : ipNetwork(clientIp(req))
        db.ipAccounts = db.ipAccounts || {}
        cleanIpAccounts()   // 先移除帳號已不存在的紀錄，並把舊格式轉成陣列
        const made = net && Object.hasOwn(db.ipAccounts, net) ? db.ipAccounts[net] : []
        if (made.length >= IP_ACCOUNT_MAX) return json(res, 403, { error: `這個網路最多只能建立 ${IP_ACCOUNT_MAX} 個帳號。` })
        const waitMs = made.length ? made[made.length - 1].at + IP_ACCOUNT_MS - now() : 0   // 距離最新一筆滿 48 小時還要多久
        if (waitMs > 0) return json(res, 403, { error: `這個網路 2 天內只能建立 1 個帳號，請在 ${Math.ceil(waitMs / 3600000)} 小時後再試。` })
        const salt = crypto.randomBytes(16).toString('hex')
        pl = db.players[key] = { name, salt, hash: hashPw(pw, salt), save: null, mail: [], created: now() }; created = true; dirty = true
        if (net) db.ipAccounts[net] = [...made, { key, at: now() }]
      } else if (hashPw(pw, pl.salt) !== pl.hash) return failLogin()
      if (created && hero25Only) pl.lookPending = true
      loginFails.delete(failKey)
      const token = issueToken(key)
      // 不在線時：不補算離線時間，戰鬥、門票、閉關狀態重設（與舊版重新整理頁面時的行為相同）；已在線（同帳號雙開）時不重設這些狀態
      const sv = getSave(key)
      if (!onlineKeys().includes(key)) { sv.t = now(); sv.battle = null; sv.selectedLocation = null; sv.secluded = false }
      const logs = []   // 離線煉製、出關等訊息，交給前端寫進修仙日誌
      R.advance(sv, now(), logs)   // 不補算時間（t 剛設為現在），只套用 GM 全道具等即時設定，並結算洞府
      checkArts(key, sv, logs, true)
      sv.v = (sv.v || 0) + 1; dirty = true
      safeStats(() => recordLogin(key, pl))
      return json(res, 200, { token, skillV2, hero25, hero25Only, gearLook, name: pl.name, created, ...(hero25Only && { needLook: needsLook(pl) }), gm: isGMKey(key), save: clientSave(sv), mail: pl.mail || [], logs })
    }
    const key = sessionKey(b.token)
    if (p === '/api/gm/stealth' || p === '/api/gm/players' || p === '/api/gm/goto') {
      if (!isGMKey(key)) return json(res, 403, { error: '無權限' })
      const result = gmTravelApi(key, p, b)
      return json(res, result.error ? 400 : 200, result)
    }
    if (!key) return json(res, 401, { error: '登入已失效，請重新登入' })
    if (p === '/api/auction/history') return json(res, 200, { ok: true, records: db.auctionLog })
    const pl = db.players[key]

    if (hiddenGM(key)) {
      if (['/api/auction/list', '/api/auction/bid', '/api/sect/donate'].includes(p))
        return json(res, 403, { error: '隱身中無法拍賣或捐獻，請先解除隱身。' })
      if (['/api/cast', '/api/attack', '/api/boss/attack', '/api/gather'].includes(p) ||
          (p === '/api/act' && ['cast', 'battleStart', 'battleAttack', 'battleFlee'].includes(String(b.type)))) {
        return json(res, 403, { error: '隱身中無法出手，請先解除隱身。' })
      }
      if (p.startsWith('/api/party/')) return json(res, 403, { error: '隱身中無法組隊。' })
      if (['/api/trib/start', '/api/mijing/enter', '/api/mijing/answer', '/api/tower/clear'].includes(p))
        return json(res, 403, { error: '隱身中無法進入渡劫台、小秘境或試煉塔。' })
    }

    // 請求處理後外型有變就通知其他玩家
    if (gearLook) {
      const before = gearView(pl.save)
      // 正常完成與中途斷線都會觸發 close。
      res.once('close', () => {
        if (before !== gearView(pl.save)) posDirty = true
      })
    }

    if (p === '/api/act' && String(b.type) === 'setOutfit' && (!hero25Only || needsLook(pl))) {
      if (limited(key, 'act', 60)) return json(res, 429, { error: '操作太快' })
      if (!hero25Only) return json(res, 200, { ok: false, error: '這個造型尚未開放。' })
      return json(res, 200, { ok: false, error: '請先選擇樣貌。', needLook: true })
    }
    const pick25 = hero25Only && p === '/api/act' && String(b.type) === 'setLook' && b.p?.pick25 === true
    if (pick25) {
      // 重複選角先回傳最新造型，合法選角沿用下方一般操作的限流。
      const needLook = needsLook(pl)
      if (!needLook || (b.p.look !== 'm00000' && b.p.look !== 'f00000')) {
        if (limited(key, 'act', 60)) return json(res, 429, { error: '操作太快' })
        return json(res, 200, { ok: false, error: needLook ? '造型資料不正確' : '此帳號無法再次選擇造型。', needLook, state: clientSave(pl.save) })
      }
    } else if (hero25Only && p === '/api/act') {
      const type = String(b.type)
      if ((type === 'setLook' || type === 'setHeroLook') && limited(key, 'act', 60)) return json(res, 429, { error: '操作太快' })
      // 讓舊分頁能關閉創角窗，存檔仍保留未選擇狀態。
      if (type === 'setLook' && pl.save.look == null) {
        return json(res, 200, { ok: true, logs: [], state: clientSave(pl.save) })
      }
      if (type === 'setLook' || type === 'setHeroLook') {
        return json(res, 200, { ok: false, error: '目前只開放 2.5D 造型' })
      }
    }
    if (!hero25 && p === '/api/act' && String(b.type) === 'setHeroLook' && b.p?.v25) {
      return json(res, 200, { ok: false, error: '這個造型尚未開放。' })
    }
    if (p === '/api/away') {
      if (typeof b.away !== 'boolean') return json(res, 400, { error: '離開狀態無效' })
      if (b.away && limited(key, 'away', 300)) return json(res, 429, { error: '操作太快' })
      const me = ensurePos(key), t = now()
      if (b.away) me.awayReq = t
      else markActive(me, t)
      return json(res, 200, { ok: true, away: isAway(me, t) })
    }
    // 排除同步、輪詢及原地回報。
    if ((p === '/api/act' && b.type !== 'sync') || p.startsWith('/api/party/') || [
      '/api/gather', '/api/enter', '/api/warp', '/api/cave', '/api/tower/clear', '/api/mijing/enter', '/api/mijing/answer',
      ...(skillV2 ? ['/api/loadout'] : []), '/api/dummy', '/api/heart', '/api/cast', '/api/attack', '/api/chat', '/api/auction/list', '/api/auction/bid',
      '/api/boss/attack', '/api/report', '/api/poll/vote', '/api/sect/donate', '/api/sect/home/enter', '/api/sect/home/leave', '/api/password', '/api/trib/start', '/api/trib/quit',
    ].includes(p)) {
      const me = positions.get(key)
      if (me) markActive(me, now())
    }

    if (p === '/api/save') {
      // 【第二、三階段】已停用：存檔完全由伺服器保存，前端上傳的存檔一律不收（舊版網頁快取請重新整理）
      return json(res, 410, { error: '遊戲已更新，請重新整理頁面。' })
    }
    if (skillV2 && (p === '/api/cast' || p === '/api/attack' || p === '/api/boss/attack' || (p === '/api/act' && b.type === 'cast'))) {
      const error = invalidSecretCast(key, p === '/api/act' ? b.p?.skill : b.skill)
      if (error) return json(res, 200, { ok: false, error })
    }
    if (p === '/api/dummy') {
      if (limited(key,'dummy',500)) return json(res,429,{ error:'操作太快' })
      if (b.op !== 'reset' || positions.get(key)?.m !== 'cave' || !getSave(key).cave) return json(res,400,{ ok:false,error:'參數錯誤' })
      resetPractice(key)
      return json(res,200,{ ok:true,state:clientSave(getSave(key)) })
    }
    if (skillV2 && p === '/api/loadout') {
      if (limited(key, 'loadout', 1000)) return json(res, 429, { ok: false, error: '更換出戰配置間隔至少一秒。' })
      const s = getSave(key)
      let error = null
      if (inCombat(key)) error = '交戰中無法更換出戰配置。'
      else if (!Array.isArray(b.ids) || b.ids.length > R.LOADOUT_MAX || b.ids.some(id => typeof id !== 'string' || id.length > 64)) error = '出戰配置無效。'
      else {
        try { practiceRun(s,combatMap(key,positions.get(key))?.practice,()=>R.setLoadout(s, b.ids)); resetPractice(key); s.v++; dirty = true }
        catch (e) { if (!e.game) throw e; error = e.message }
      }
      return json(res, 200, { ok: !error, error, state: clientSave(s) })
    }
    if (p === '/api/heart') {
      if (limited(key, 'heart', 1000)) return json(res, 429, { ok: false, error: '更換心法間隔至少一秒。' })
      const s = getSave(key)
      let error = null
      if (!skillV2) error = '心法尚未開放。'
      else if (inCombat(key)) error = '交戰中無法更換心法。'
      else if (typeof b.id !== 'string') error = '心法無效。'
      else {
        try { practiceRun(s,combatMap(key,positions.get(key))?.practice,()=>R.setHeart(s, b.id)); resetPractice(key); s.v++; dirty = true }
        catch (e) { if (!e.game) throw e; error = e.message }
      }
      return json(res, 200, { ok: !error, error, state: clientSave(s) })
    }
    if (p === '/api/act') {
      // 所有會改變數值的操作都走這裡：前端送 { type, p }，規則在 shared/game-rules.js 的 ACTIONS
      const type = String(b.type || '')
      const params = b.p && typeof b.p === 'object' ? b.p : {}
      const player = db.players[key]
      // 先判斷重送再節流，查詢至成功登記之間保持同步。
      let sales
      if (type === 'sellMany') {
        const id = params.requestId
        if (typeof id !== 'string' || !/^[A-Za-z0-9_-]{8,64}$/.test(id)) {
          return json(res, 400, { error: '批次出售請求編號無效。' })
        }
        sales = recentSales.get(player) || new Map()
        const t = now()
        for (const [requestId, until] of sales) if (until <= t) sales.delete(requestId)
        if (sales.has(id)) return json(res, 200, { ok: true, duplicate: true, state: clientSave(getSave(key)) })
      }
      if (type === 'sync' ? limited(key, 'sync', 900) : limited(key, 'act', 60)) return json(res, 429, { error: '操作太快' })
      // 舊版快取仍可送出已移除的操作。在 runAction 推進時間、結算排程前回傳原存檔。
      const retiredCraft = type === 'caveCraft' && String(params.fac) === 'dan' &&
        R.RETIRED_RECIPES.dan.some(recipe => recipe.id === String(params.r))
      const removedPurchase = type === 'buy' && R.XP_PILLS.includes(String(params.id))
      if (retiredCraft || removedPurchase) {
        const error = retiredCraft ? '此丹已不能煉製，可從妖獸身上取得' : '商店沒有販售這個道具。'
        return json(res, 200, { ok: false, error, logs: [], state: clientSave(player.save) })
      }
      if (inCombat(key) || recentHit(petCombat.get(player))) {
        const save = player.save
        if (type === 'petActive' ||
            (type === 'petRelease' && save?.activePet && params.uid === save.activePet) ||
            (type === 'use' && ITEM_DEFS[String(params.id || '')]?.effect?.type === 'hatch' && !(save && R.activePet(save)))) {
          const error = type === 'use'
            ? `交戰中無法孵化，請停手 ${COMBAT_SEC} 秒後再孵化。`
            : `交戰中無法更換靈寵，請停手 ${COMBAT_SEC} 秒後再試。`
          return json(res, 200, { ok: false, error })
        }
      }
      const s = getSave(key), before = s.realm + '|' + s.layer + '|' + s.sect, titleBefore = s.title, petBefore = activePetId(s)
      let logs, error = null
      const at = positions.get(key)
      if (skillV2 && type === 'secretLearn' && !R.secretInfo(s).some(k => k.id === params.id && k.canClaim)) {
        return json(res, 200, { ok: false, error: '目前無法習得此秘傳。' })
      }
      delete params.ctx
      const support = skillV2 && type === 'cast', hits = []
      const area = combatMap(key,at), oldSect = s.sect
      if (area?.practice) expireDummy(area.practice,now())
      // 討伐時輔助功法不能選中木樁；入退宗須由規則重設正式資源。
      const map = area?.practice && support && fightingBoss(key) ? undefined : area
      const f = type === 'sectJoin' || type === 'sectLeave' ? undefined : map?.practice
      const npc = MAPS.town.npcs.find(n=>n.id === 'cave')
      const nearCave = at?.m === 'town' && !!npc && dist(at,npc) <= 3
      let fx, effective, main, fxAt
      if (support) {
        if (typeof params.skill !== 'string') params.skill = ''
        if (at && fieldOf(map)) main = supportTarget({ mons: fieldOf(map).mons.filter(m => visibleMob(map,at,m)) }, at, key, params.skill, params.target)
        params.ctx = { inCombat: !!f || inCombat(key), practice:!!f, foe: foeContext(main, key), offer: params.offer === true }
      }
      if (type === 'cast') delete params.target
      const onSupport = (effects, valid) => { fx = effects; effective = valid }
      try { logs = practiceRun(s,f,()=>R.runAction(s, type, params, now(), { nearCave, onSupport, now: now(), inCave: !!at && at.m === 'cave', towerBest: towerBest(key), map: at ? at.m : type === 'setCasual' ? '' : 'town' })) }   // 休閒模式只能在主城切換，位置不明時不當成主城   // now：奇遇 advChoose/advDismiss 判斷過期用   // 【洞府】設施只有人在洞府裡才能用
      catch (e) { if (!e.game) throw e; logs = e.out || []; error = e.message }
      if (area?.practice && oldSect !== s.sect) resetPractice(key)
      if (!error && !(f && type === 'cast')) checkArts(key, s, logs)
      if (support && !error) {
        if (f) f.source = params.skill
        const k = R.skillById(params.skill)
        const bonus = (1 + R.sectBonus(s, 'atk') + R.buffVal(s, 'atk')) * (1 + R.statBonus(s, 'soul')) - 1
        const base = 8 + s.realm * 10 + s.layer * 2, power = base * (1 + bonus)
        const field = fx && map?.loc && fieldOf(map) && map.id !== 'town' && !map.sectHome
        if (field) {
          const { pulse, cc, ccR, pulseDot } = fx
          if ((pulse || cc) && (params.ctx.inCombat || nearby(map,at,6,1).length)) {
            const near = nearby(map,at,pulse?.r || ccR,12)
            for (const m of near) controlMon(map,m,cc)
            if (pulse) {
              const wave = near.slice(0,pulse.max)
              for (const m of wave) {
                if (hurtMon(map,m,key,Math.max(1,Math.round(power*pulse.mult)),{ hits })) effective = true
              }
              if (pulseDot) applyFieldFx(map,key,wave,power,{ dot:pulseDot },hits)
            }
          }
          if (main) {
            applyFieldFx(map,key,[main],power,fx,hits)
            if (fieldExtras(map,key,main,base,bonus,fx,hits)) effective = true
          }
        }
        fxAt = castVisual(key,at,k,at,field && fx.zone,power)
        finishSkill(s,k,effective,params.ctx.inCombat || inCombat(key),logs,f)
      }
      if (pick25 && !error) delete pl.lookPending
      if ((type === 'setLook' || type === 'setHeroLook' || type === 'setOutfit' || type === 'setTitle') && !error) posDirty = true   // 造型或稱號變更時通知其他玩家
      if (sales && error === null) {
        sales.set(params.requestId, now() + 10 * 60 * 1000)
        if (sales.size > 50) sales.delete(sales.keys().next().value)
        recentSales.set(player, sales)
      }
      if (petBefore !== activePetId(s)) posDirty = true
      if (s.title !== titleBefore) posDirty = true   // 善惡稱號被自動卸下時也要通知
      dirty = true
      if (before !== s.realm + '|' + s.layer + '|' + s.sect) broadcast('presence', presence())
      let changedMap
      if ((type === 'caveLayout' || type === 'caveDummyMove') && !error) {
        // 【洞府自由佈置】佈局存好後重算本人的洞府地圖並推送；若原本站的位置被物件蓋住，送回洞府出生點
        caveMapCache.delete(key)
        resetPractice(key)
        const cm = caveMapFor(key), ev = { map: mapInfo(cm) }
        changedMap = ev.map
        if (at && at.m === 'cave' && mapCollide(cm, at.x, at.y)) {
          const sp = caveSpawnOf(cm)
          at.x = sp.x; at.y = sp.y; at.t = Date.now(); delete at.gather; posDirty = true
          ev.x = at.x; ev.y = at.y
        }
        sendTo(key, 'caveMap', ev)
      }
      sectHomeCheck(key)   // 【宗門駐地】退宗或改投他宗：立即送回主城
      return json(res, 200, { ok: !error, error, logs, map:changedMap, ...(support && { hits }), ...(fxAt && { fxAt }), ...(type === 'sync' && { skillV2, hero25, hero25Only, gearLook }),
        ...(hero25Only && (type === 'sync' || pick25) && { needLook: needsLook(pl) }), state: clientSave(s) })
    }
    if (p === '/api/mail/ack') {
      // 傳書在送出時已入帳，這裡只是清掉已讀的通知
      if (!Array.isArray(b.ids)) return json(res, 400, { error: 'ids 必須是陣列' })
      const ids = new Set(b.ids.map(Number))
      pl.mail = (pl.mail || []).filter((m) => !ids.has(m.id)); dirty = true
      return json(res, 200, { ok: true })
    }
    if (p === '/api/gm/send') {
      // GM 專用：發送靈石／道具給指定玩家（離線也可，下次登入時由傳書自動入帳）
      if (!isGMKey(key)) return json(res, 403, { error: '無權限' })
      if (limited(key, 'gmsend', 300)) return json(res, 429, { error: '操作太快' })
      const tk = cleanName(b.target).toLowerCase(), tp = playerOf(tk)
      if (!tp || isNpc(tk)) return json(res, 404, { error: '找不到此道號的玩家' })
      const stones = num(b.stones, 0, 1e9)
      const item = String(b.item || ''), qty = num(b.qty || 1, 1, 99999)
      const contribution = num(b.contribution, 0, 1e7)   // 宗門貢獻（0～1e7）
      if (!stones && !item && !contribution) return json(res, 400, { error: '請至少填寫靈石、選擇道具或填寫宗門貢獻' })
      if (item && !(/^[A-Za-z]{1,24}$/.test(item) && Object.hasOwn(ITEM_DEFS, item))) return json(res, 400, { error: '無此道具' })
      const reason = String(b.text || '').trim().replace(/[<>]/g, '').slice(0, 60), note = reason ? `（${reason}）` : ''
      if (stones) mail(tk, { kind: 'stones', amount: stones, text: `天道傳書：獲贈 ${stones} 靈石${note}` })
      if (item) mail(tk, { kind: 'item', item, qty, text: `天道傳書：獲贈 ${ITEM_DEFS[item].icon || ''}「${ITEM_DEFS[item].name || item}」× ${qty}${note}` })
      if (contribution) mail(tk, { kind: 'contribution', amount: contribution, text: `天道傳書：獲贈 ${contribution} 宗門貢獻${note}` })
      db.gmLog = db.gmLog || []
      db.gmLog.push({ t: now(), gm: key, to: tk, stones, item, qty: item ? qty : 0, contribution, text: reason })
      if (db.gmLog.length > 500) db.gmLog.shift()
      dirty = true
      console.log(`[GM] ${key} -> ${tk}: 靈石 ${stones}${item ? `, ${item} x${qty}` : ''}${contribution ? `, 宗門貢獻 ${contribution}` : ''} ${reason}`)
      return json(res, 200, { ok: true, to: tp.name, online: onlineKeys().includes(tk) })
    }
    if (p === '/api/gm/broadcast') {
      // GM 專用：發送靈石／道具給全服所有玩家（排除 NPC 與 GM；離線也可，下次登入時由傳書自動入帳）
      if (!isGMKey(key)) return json(res, 403, { error: '無權限' })
      if (limited(key, 'gmbcast', 3000)) return json(res, 429, { error: '操作太快' })
      const stones = num(b.stones, 0, 1e9)
      const item = String(b.item || ''), qty = num(b.qty || 1, 1, 99999)
      const contribution = num(b.contribution, 0, 1e7)   // 宗門貢獻（0～1e7）
      if (!stones && !item && !contribution) return json(res, 400, { error: '請至少填寫靈石、選擇道具或填寫宗門貢獻' })
      if (item && !(/^[A-Za-z]{1,24}$/.test(item) && Object.hasOwn(ITEM_DEFS, item))) return json(res, 400, { error: '無此道具' })
      const reason = String(b.text || '').trim().replace(/[<>]/g, '').slice(0, 60), note = reason ? `（${reason}）` : ''
      const targets = Object.keys(db.players).filter((k) => Object.hasOwn(db.players, k) && !isNpc(k) && !isGMKey(k))
      const onlineSet = new Set(onlineKeys())
      let online = 0
      for (const tk of targets) {
        if (onlineSet.has(tk)) online++
        if (stones) mail(tk, { kind: 'stones', amount: stones, text: `天道傳書（全服）：獲贈 ${stones} 靈石${note}` })
        if (item) mail(tk, { kind: 'item', item, qty, text: `天道傳書（全服）：獲贈 ${ITEM_DEFS[item].icon || ''}「${ITEM_DEFS[item].name || item}」× ${qty}${note}` })
        if (contribution) mail(tk, { kind: 'contribution', amount: contribution, text: `天道傳書（全服）：獲贈 ${contribution} 宗門貢獻${note}` })
      }
      const count = targets.length
      db.gmLog = db.gmLog || []
      db.gmLog.push({ t: now(), gm: key, to: '*全服*', count, stones, item, qty: item ? qty : 0, contribution, text: reason })
      if (db.gmLog.length > 500) db.gmLog.shift()
      dirty = true
      console.log(`[GM] ${key} -> *全服* (${count} 人，在線 ${online} 人): 靈石 ${stones}${item ? `, ${item} x${qty}` : ''}${contribution ? `, 宗門貢獻 ${contribution}` : ''} ${reason}`)
      return json(res, 200, { ok: true, count, online })
    }
    if (p === '/api/report') {
      // 玩家回報 BUG／建議：存進 db.reports（保留最近 200 筆），並通知在線 GM
      if (limited(key, 'report', 30000)) return json(res, 429, { error: '回報太頻繁，請稍後再試（30 秒）' })
      const text = String(b.text || '').trim().slice(0, 500)
      if (text.length < 5) return json(res, 400, { error: '內容太短' })
      const type = ['BUG／錯誤', '建議', '其他'].includes(b.type) ? b.type : '其他'
      const c = b.ctx && typeof b.ctx === 'object' ? b.ctx : {}
      const ctx = { page: String(c.page || '').slice(0, 20), realm: num(c.realm, 0, 6), layer: num(c.layer, 1, 9), sect: String(c.sect || '').slice(0, 16), ua: String(c.ua || '').slice(0, 120) }
      db.reports = db.reports || []
      db.reports.push({ id: 'r' + db.nextId++, t: now(), key, from: pl.name, type, text, ctx, done: false })
      if (db.reports.length > 200) db.reports.shift()
      dirty = true
      console.log(`[回報] ${pl.name} (${type}): ${text.slice(0, 80)}`)
      const notice = systemMessage(`📮 收到新回報：「${pl.name}」（${type}）`)
      for (const gk of GM_NAMES) sendTo(gk, 'chat', notice)
      return json(res, 200, { ok: true })
    }
    if (p === '/api/gm/reports') {
      if (!isGMKey(key)) return json(res, 403, { error: '無權限' })
      return json(res, 200, { ok: true, reports: db.reports || [] })
    }
    if (p === '/api/gm/report') {
      if (!isGMKey(key)) return json(res, 403, { error: '無權限' })
      const list = db.reports || [], r = list.find((x) => x.id === b.id)
      if (!r) return json(res, 404, { error: '找不到這筆回報' })
      if (b.action === 'delete') db.reports = list.filter((x) => x !== r)
      else r.done = b.action === 'done'
      dirty = true
      return json(res, 200, { ok: true })
    }
    if (p === '/api/gm/chatlog') {
      // GM 專用：查詢聊天紀錄（含密語、含被過濾前的原文）與目前的禁言名單
      if (!isGMKey(key)) return json(res, 403, { error: '無權限' })
      const q = String(b.q || '').trim().toLowerCase().slice(0, 30)
      let log = db.chatLog || []
      if (q) log = log.filter((m) => [m.ch, m.from, m.to, m.text, m.raw].some((x) => x && String(x).toLowerCase().includes(q)))
      return json(res, 200, { ok: true, log: log.slice(-200), mutes: muteList() })
    }
    if (p === '/api/hide-realm') {
      const { on } = b
      if (typeof on !== 'boolean') return json(res, 400, { error: 'on 必須是布林值' })
      if (limited(key, 'hideRealm', 1000)) return json(res, 429, { error: '操作太頻繁' })
      if ((pl.hideRealm === true) !== on) {
        if (on) pl.hideRealm = true
        else delete pl.hideRealm
        persist()
        sendTo(key, 'hideRealm', { on })
        broadcast('presence', presence())
      }
      return json(res, 200, { ok: true, on })
    }
    if (p === '/api/password') {
      // 玩家自行修改密碼：需輸入舊密碼；新密碼至少 6 字元。成功後其他裝置的登入會失效。
      if (limited(key, 'pw', 1500)) return json(res, 429, { error: '操作太頻繁，請稍後再試' })
      if (isGMKey(key)) return json(res, 400, { error: 'GM 帳號的密碼由伺服器環境變數 GM_PASSWORD 設定' })
      const oldPw = String(b.old || ''), newPw = String(b.pw || '')
      const failKey = key + '\0' + clientIp(req)
      const lf = loginFails.get(failKey)
      if (lf && lf.until > now()) return json(res, 429, { error: `密碼錯誤次數過多，請 ${Math.ceil((lf.until - now()) / 60000)} 分鐘後再試` })
      if (hashPw(oldPw, pl.salt) !== pl.hash) {
        const f = failRecord(loginFails, failKey)
        f.n++; f.t = now(); if (f.n >= LOGIN_MAX_FAIL) { f.n = 0; f.until = now() + LOGIN_LOCK_MS }
        loginFails.set(failKey, f)
        return json(res, 403, { error: '舊密碼錯誤' })
      }
      if (newPw.length < 6 || newPw.length > 64) return json(res, 400, { error: '新密碼需 6–64 字元' })
      if (newPw === oldPw) return json(res, 400, { error: '新密碼不能與舊密碼相同' })
      setPassword(key, newPw, b.token)
      console.log(`[密碼] ${key} 自行修改密碼`)
      return json(res, 200, { ok: true })
    }
    if (p === '/api/gm/resetpw') {
      // GM 專用：重設玩家密碼（玩家忘記密碼時使用）。密碼只以雜湊保存，無法查看原密碼。
      if (!isGMKey(key)) return json(res, 403, { error: '無權限' })
      if (limited(key, 'gmpw', 1000)) return json(res, 429, { error: '操作太頻繁' })
      const tk = cleanName(b.target).toLowerCase(), tp = playerOf(tk)
      if (!tp || isNpc(tk)) return json(res, 404, { error: '找不到此道號的玩家' })
      if (isGMKey(tk)) return json(res, 400, { error: '不能重設 GM 帳號的密碼' })
      const newPw = String(b.pw || '')
      if (newPw.length < 6 || newPw.length > 64) return json(res, 400, { error: '新密碼需 6–64 字元' })
      setPassword(tk, newPw, null)   // 該玩家所有裝置都會被登出，需用新密碼重新登入
      for (const id of loginFails.keys()) if (id.startsWith(tk + '\0')) loginFails.delete(id)          // 順便解除登入鎖定
      db.gmLog = db.gmLog || []
      db.gmLog.push({ t: now(), gm: key, to: tk, resetPw: true })   // 只記錄動作，不記錄密碼
      if (db.gmLog.length > 500) db.gmLog.shift()
      console.log(`[GM] ${key} 重設了 ${tk} 的密碼`)
      return json(res, 200, { ok: true, name: tp.name })
    }
    if (p === '/api/gm/names') {
      // GM 專用：列出道號裡有「�」（亂碼）的帳號；q 有值時改成搜尋道號包含 q 的帳號
      if (!isGMKey(key)) return json(res, 403, { error: '無權限' })
      const q = String(b.q || '').trim().toLowerCase()
      const list = Object.entries(db.players).filter(([k, v]) => v && !isNpc(k) && (q ? k.includes(q) : String(v.name).includes('\ufffd')))
        .slice(0, 50).map(([k, v]) => ({ key: k, name: v.name, realm: v.save ? v.save.realm : 0, layer: v.save ? v.save.layer : 0, created: v.created || 0, online: onlineKeys().includes(k) }))
      return json(res, 200, { ok: true, list })
    }
    if (p === '/api/gm/rename') {
      // GM 專用：幫玩家改道號（key = 目前帳號的鍵，可以含亂碼，由上面的列表帶入）。玩家會被登出，改用新道號＋原密碼登入
      if (!isGMKey(key)) return json(res, 403, { error: '無權限' })
      if (limited(key, 'gmrename', 1000)) return json(res, 429, { error: '操作太頻繁' })
      const old = String(b.key || ''), tp = playerOf(old), name = cleanName(b.name), nk = name.toLowerCase()
      if (!tp || isNpc(old)) return json(res, 404, { error: '找不到這個帳號' })
      if (isGMKey(old) || isGMKey(nk)) return json(res, 400, { error: '不能更改 GM 帳號' })
      if (name.length < 2) return json(res, 400, { error: '新道號需 2–12 字' })
      if (name.includes('\ufffd') || reservedNames.has(nk) || nk.startsWith(NPC_PREFIX)) return json(res, 400, { error: '新道號含有不允許的字' })
      if (nk !== old && Object.hasOwn(db.players, nk)) return json(res, 400, { error: `道號「${db.players[nk].name}」已經有人使用` })
      const from = tp.name
      renamePlayer(old, name)
      db.gmLog = db.gmLog || []
      db.gmLog.push({ t: now(), gm: key, to: nk, rename: from })
      if (db.gmLog.length > 500) db.gmLog.shift()
      console.log(`[GM] ${key} 把道號 ${JSON.stringify(from)} 改成 ${name}`)
      return json(res, 200, { ok: true, from, name })
    }
    if (p === '/api/gm/mute') {
      // GM 專用：禁言／解除禁言。minutes = 0 代表解除；上限 525600（一年，視為永久）
      if (!isGMKey(key)) return json(res, 403, { error: '無權限' })
      const tk = cleanName(b.target).toLowerCase(), tp = playerOf(tk)
      if (!tp || isNpc(tk)) return json(res, 404, { error: '找不到此道號的玩家' })
      if (isGMKey(tk)) return json(res, 400, { error: '不能禁言 GM' })
      const minutes = num(b.minutes, 0, 525600)
      db.mutes = db.mutes || {}
      if (minutes <= 0) delete db.mutes[tk]; else db.mutes[tk] = now() + minutes * 60000
      db.gmLog = db.gmLog || []
      db.gmLog.push({ t: now(), gm: key, to: tk, mute: minutes })
      if (db.gmLog.length > 500) db.gmLog.shift()
      dirty = true
      sendTo(tk, 'chat', systemMessage(minutes > 0 ? `你已被管理員禁言 ${minutes >= 525600 ? '（永久）' : minutes + ' 分鐘'}。` : '你的禁言已被解除。'))
      console.log(`[GM] ${key} ${minutes > 0 ? '禁言' : '解除禁言'} ${tk}${minutes > 0 ? ` ${minutes} 分鐘` : ''}`)
      return json(res, 200, { ok: true, name: tp.name, mutes: muteList() })
    }
    if (p === '/api/poll/list') return json(res, 200, { polls: pollList(key) })
    if (p === '/api/poll/vote') {
      // 【天道公投】投票或改票：每個帳號每則一票，再投就覆蓋
      if (limited(key, 'pollvote', 1000)) return json(res, 429, { error: '操作太快' })
      if (getSave(key).realm < POLL_MIN_REALM) return json(res, 403, { error: '築基期以上才能投票' })
      const poll = (db.polls || []).find((x) => x.id === b.id)
      if (!poll) return json(res, 404, { error: '找不到這則公投' })
      if (!pollOpen(poll)) return json(res, 400, { error: '這則公投已經結束' })
      if (!Number.isInteger(b.option) || b.option < 0 || b.option >= poll.options.length) return json(res, 400, { error: '無此選項' })
      poll.votes[key] = b.option; dirty = true
      return json(res, 200, { ok: true, poll: pollView(poll, key) })
    }
    if (p === '/api/gm/poll/create') {
      // GM 專用：發起公投
      if (!isGMKey(key)) return json(res, 403, { error: '無權限' })
      if (limited(key, 'gmpoll', 1000)) return json(res, 429, { error: '操作太快' })
      const clean = (v) => filterText(String(v || '').replace(/[<>]/g, '').trim())
      const title = clean(b.title), desc = clean(b.desc), options = Array.isArray(b.options) ? b.options.map(clean) : []
      if (title.length < 2 || title.length > 30) return json(res, 400, { error: '題目需 2–30 字' })
      if (desc.length > 200) return json(res, 400, { error: '說明最多 200 字' })
      if (options.length < 2 || options.length > 4) return json(res, 400, { error: '選項需 2–4 個' })
      if (options.some((o) => !o || o.length > 30)) return json(res, 400, { error: '每個選項需 1–30 字' })
      const days = Number(b.days)
      if (!Number.isInteger(days) || days < 1 || days > 7) return json(res, 400, { error: '期限需 1–7 天' })
      pollTick()   // 先結束已到期的，避免佔用名額
      db.polls = db.polls || []
      if (db.polls.filter(pollOpen).length >= POLL_ACTIVE_MAX) return json(res, 400, { error: `同時最多 ${POLL_ACTIVE_MAX} 則進行中的公投` })
      const t = now(), poll = { id: 'p' + db.nextId++, title, desc, options, votes: {}, start: t, end: t + days * 86400000, closed: false, by: pl.name }
      db.polls.push(poll)
      // 只保留最近幾則：從最舊的已結束公投開始刪，不刪進行中的（進行中最多 3 則，必定找得到已結束的）
      while (db.polls.length > POLL_KEEP) db.polls.splice(db.polls.findIndex((x) => x.closed), 1)
      dirty = true
      console.log(`[GM] ${key} 發起公投 ${poll.id}：${title}（${days} 天）`)
      sysChat(`【天道公投】新議題：「${title}」，築基期以上的道友可在「世界」面板投票。`)
      broadcast('poll', { id: poll.id })
      return json(res, 200, { ok: true, poll: pollView(poll, key) })
    }
    if (p === '/api/gm/poll/close') {
      // GM 專用：提前結束，照自動結束一樣公告結果
      if (!isGMKey(key)) return json(res, 403, { error: '無權限' })
      const poll = (db.polls || []).find((x) => x.id === b.id)
      if (!poll) return json(res, 404, { error: '找不到這則公投' })
      if (poll.closed) return json(res, 400, { error: '這則公投已經結束' })
      closePoll(poll)
      console.log(`[GM] ${key} 提前結束公投 ${poll.id}：${poll.title}`)
      return json(res, 200, { ok: true, poll: pollView(poll, key) })
    }
    if (p === '/api/gm/poll/delete') {
      // GM 專用：刪除公投，不公告，只通知前端重新抓清單
      if (!isGMKey(key)) return json(res, 403, { error: '無權限' })
      const poll = (db.polls || []).find((x) => x.id === b.id)
      if (!poll) return json(res, 404, { error: '找不到這則公投' })
      db.polls = db.polls.filter((x) => x !== poll); dirty = true
      console.log(`[GM] ${key} 刪除公投 ${poll.id}：${poll.title}`)
      broadcast('poll', { id: poll.id })
      return json(res, 200, { ok: true })
    }
    if (p === '/api/sect/build') {   // 【宗門共建】建築等級、進度、下一級花費
      const info = sectBuildInfo(key)
      return info ? json(res, 200, info) : json(res, 400, { error: '散修沒有宗門建築' })
    }
    if (p === '/api/sect/donate') {
      if (limited(key, 'sectdonate', 1000)) return json(res, 429, { error: '操作太快' })
      const r = sectDonate(key, b)
      return json(res, r.error ? 400 : 200, r)
    }
    if (p === '/api/sect/home/enter') return json(res, 200, sectHomeEnter(key, b.via))   // 【宗門駐地】
    if (p === '/api/sect/home/leave') return json(res, 200, sectHomeLeave(key))
    if (p === '/api/nodes') {
      const { m } = ensurePos(key), t = now()
      const nodes = nodesOf(MAPS[m]).map(n => ({ ...n, ...nodeState(key, m, n.i, t) }))
      for (const node of ensurePos(key).corpses?.values() || []) {
        if (node.m === m && node.end > t) nodes.push(corpseNode(node, t))
      }
      return json(res, 200, { ok: true, m, nodes })
    }
    if (p === '/api/gather') return json(res, 200, gather(key, ensurePos(key), b))
    if (p === '/api/move') {
      const me = ensurePos(key), map = mapOfPos(key, me) || MAPS.town, t = Date.now()   // 洞府用自己的碰撞
      if (limited(key, 'move', 80)) return json(res, 200, { ok: true, x: me.x, y: me.y })
      const ok = updatePosition(me, map, Number(b.x), Number(b.y), b.f, t, key)
      if (ok === null) return json(res, 400, { error: '座標無效' })
      if (ok) {
        // 詠唱中只要曾經離開起點超過容許距離，就標記為已中斷（避免走出去再走回來仍可施放）
        const c = casting.get(key)
        if (c && c.m === me.m && Math.hypot(me.x - c.x, me.y - c.y) > CAST_MOVE_SLACK) c.interrupted = true
      }
      return json(res, 200, { ok, x: me.x, y: me.y })
    }
    if (p === '/api/enter') {   // 換地圖：主城 <-> 秘境野外
      const id = String(b.map || ''), map = Object.hasOwn(MAPS, id) && MAPS[id]
      if (!map) return json(res, 400, { error: '地圖不存在' })
      if (tribs.has(key)) return json(res, 403, { error: TRIB_LOCKED })   // 【渡劫】
      if (map.cave) return json(res, 403, { error: '請用「洞府」選單傳送回洞府' })
      if (map.trib) return json(res, 403, { error: '渡劫台只能透過渡劫進入' })   // 【渡劫】
      if (map.sectHome) return json(res, 403, { error: '請從宗門駐地入口或使用宗門回程符進入' })   // 【宗門駐地】
      if (limited(key, 'enter', 600)) return json(res, 429, { error: '操作太頻繁' })
      const s = getSave(key), me = ensurePos(key)
      if (map.tower && hiddenGM(key)) return json(res, 403, { error: '隱身中無法進入試煉塔。' })
      if (map.tower) {   // 【試煉塔】要先通關上一層，不需門票
        if (map.tower.floor > towerBest(key) + 1) return json(res, 403, { error: `需先通關試煉塔第 ${map.tower.floor - 1} 層` })
        s.battle = null
      } else if (map.world) {   // 【野外世界】不能直接跳過去，要走傳點（/api/warp）
        return json(res, 403, { error: '請從主城四方的傳點走過去' })
      } else if (map.loc) {
        if (s.realm < map.loc.reqRealm) return json(res, 403, { error: '境界不足，無法進入' })
        if (s.selectedLocation !== id) return json(res, 403, { error: '請先在「秘境」購買此地門票。' })
        s.battle = null
      } else if (me.m !== 'town') s.selectedLocation = null   // 離開野外：門票作廢
      const logs = caveLeave(me, s)   // 【洞府】
      const back = me.m === 'cave' && id === 'town'   // 從洞府回城：出現在洞府管事旁
      s.v = (s.v || 0) + 1; dirty = true
      const changedMap = me.m !== id
      if (changedMap) leaveTower(key, me.m)
      delete me.gather
      clearSpot(me, key); me.m = id; placeAt(me, map, back ? CAVE_EXIT.x : map.spawn.x, back ? CAVE_EXIT.y : map.spawn.y); me.t = Date.now(); me.f = 'd'; posDirty = true
      if (changedMap) storyProgress(s, { t: 'enter', map: me.m }, logs)
      return json(res, 200, { ok: true, map: mapInfo(map), x: me.x, y: me.y, logs, state: clientSave(s) })
    }
    if (p === '/api/warp') {   // 【野外世界】踩進傳點：伺服器確認人真的站在傳點上，再送到相連地圖的對應傳點旁
      if (tribs.has(key)) return json(res, 200, { ok: false, error: TRIB_LOCKED })   // 【渡劫】
      const me = ensurePos(key), cur = MAPS[me.m] || MAPS.town
      const list = (cur.deco && cur.deco.portals) || [], i = Math.floor(Number(b.i))
      const pt = list[i]
      if (!pt || !pt.to || !MAPS[pt.to]) return json(res, 400, { error: '這裡沒有傳點' })
      if (Math.hypot(me.x - pt.x, me.y - pt.y) > 2.2) return json(res, 200, { ok: false, far: true, error: '離傳點太遠' })
      if (limited(key, 'warp', 800)) return json(res, 200, { ok: false, cd: true })
      const map = MAPS[pt.to], s = getSave(key)
      const logs = caveLeave(me, s)   // 【洞府】
      s.battle = null; s.selectedLocation = null; s.v = (s.v || 0) + 1; dirty = true
      casting.delete(key)
      const changedMap = me.m !== map.id
      if (changedMap) leaveTower(key, me.m)
      delete me.gather
      clearSpot(me, key); me.m = map.id; placeAt(me, map, pt.ax, pt.ay); me.t = Date.now(); posDirty = true
      if (changedMap) storyProgress(s, { t: 'enter', map: me.m }, logs)
      return json(res, 200, { ok: true, map: mapInfo(map), x: me.x, y: me.y, logs, state: clientSave(s) })
    }
    if (p === '/api/mijing/enter') return json(res, 200, mjEnter(key))   // 【小秘境】開啟副本
    if (p === '/api/mijing/answer') return json(res, 200, mjAnswer(key, b.accept))   // 【小秘境】隊友回覆是否一起進入
    if (p === '/api/sectwar') return json(res, 200, sectWarInfo(key))   // 【宗門爭鋒】（POST 帶 token 也可）
    if (p === '/api/worldmap') return json(res, 200, Object.assign({ ok: true }, worldInfo()))   // 【世界地圖】
    if (p === '/api/cave') {   // 【洞府】傳送回自己的洞府（任何地方都能回去；只有自己看得到自己）
      if (tribs.has(key)) return json(res, 200, { ok: false, error: TRIB_LOCKED })   // 【渡劫】
      const s = getSave(key), me = ensurePos(key)
      if (!s.cave) return json(res, 200, { ok: false, error: '你還沒有洞府，請到主城找「洞府管事」購置。' })
      if (me.m === 'cave') return json(res, 200, { ok: false, error: '你已在洞府中。' })
      if (limited(key, 'enter', 600)) return json(res, 429, { error: '操作太頻繁' })
      s.battle = null; s.selectedLocation = null; s.v = (s.v || 0) + 1; dirty = true
      casting.delete(key)
      leaveTower(key, me.m)
      delete me.gather
      const cm = caveMapFor(key), sp = caveSpawnOf(cm)
      clearSpot(me, key); me.m = 'cave'; placeAt(me, cm, sp.x, sp.y); me.t = Date.now(); me.f = 'u'; posDirty = true
      combatMap(key,me)
      return json(res, 200, { ok: true, map: mapInfo(cm), x: me.x, y: me.y, state: clientSave(s) })   // 用自己的洞府佈局
    }
    if (p === '/api/trib/start') {   // 【渡劫】進入雷劫：檢查條件、記錄狀態、把玩家移到渡劫台
      if (limited(key, 'tribstart', 1000)) return json(res, 429, { error: '操作太頻繁' })
      if (!onlineKeys().includes(key)) return json(res, 200, { ok: false, error: '請先連線再渡劫' })   // 沒有即時連線就看不到紅圈，也無法判定斷線
      const s = getSave(key), me = ensurePos(key), t = now(), logs = []
      R.advance(s, t, logs)
      s.v = (s.v || 0) + 1; dirty = true
      if (tribs.has(key)) return json(res, 200, { ok: false, error: '你正在渡劫中。', state: clientSave(s) })
      if (MAPS[me.m]?.tower) return json(res, 200, { ok: false, error: '試煉塔中無法渡劫，請先回到主城。', state: clientSave(s) })
      if (lastAct[key + 'boss'] && t - lastAct[key + 'boss'] < 10000) return json(res, 200, { ok: false, error: '正在討伐魔蛟，無法渡劫。', state: clientSave(s) })
      try { R.tribCheck(s) } catch (e) { if (!e.game) throw e; return json(res, 200, { ok: false, error: e.message, logs, state: clientSave(s) }) }
      if (s.hp <= 0) return json(res, 200, { ok: false, error: '重傷時無法渡劫，請先療傷。', state: clientSave(s) })
      const def = tribDef(s.realm), maxTele = Math.max(def.aoe.tele, def.rain.tele)
      const waves = Math.max(1, Math.floor((def.secs * 1000 - TRIB_FIRST - maxTele * 1000) / (def.every * 1000)) + 1)   // 預警能在時間內結束的波數
      logs.push(...caveLeave(me, s))   // 【洞府】閉關中止
      s.battle = null; s.selectedLocation = null
      casting.delete(key)
      leaveTower(key, me.m)
      delete me.gather
      clearSpot(me, key); me.m = 'trib'; placeAt(me, MAPS.trib, MAPS.trib.spawn.x, MAPS.trib.spawn.y); me.t = Date.now(); me.f = 'u'; markActive(me, t); posDirty = true
      tribs.set(key, { realm: s.realm, start: t, end: t + def.secs * 1000, nextWave: t + TRIB_FIRST, wave: 0, waves, hits: 0, casts: [], hitWaves: new Set(), syncAt: t, seen: t, last: t, off: false, x: me.x, y: me.y })
      logs.push([`天雷滾滾，${R.REALMS[s.realm]}期雷劫降臨！撐過 ${def.secs} 秒即可晉入${R.REALMS[s.realm + 1]}期。`, 'gold'])
      return json(res, 200, { ok: true, map: 'trib', x: me.x, y: me.y, secs: def.secs, realm: s.realm, mapInfo: mapInfo(MAPS.trib), logs, state: clientSave(s) })
    }
    if (p === '/api/trib/quit') {   // 【渡劫】主動放棄：算失敗
      if (!tribs.has(key)) return json(res, 200, { ok: false, error: '你不在渡劫中。' })
      tribFinish(key, false, '你放棄了渡劫，雷劫反噬。')
      return json(res, 200, { ok: true, state: clientSave(getSave(key)) })
    }
    if (p === '/api/tower') return json(res, 200, Object.assign({ ok: true }, towerInfo(key)))   // 【試煉塔】進度
    if (p === '/api/tower/clear') {   // 【試煉塔】暫代：BOSS 尚未設定的樓層，走到試煉石碑旁觸碰即通關
      const me = positions.get(key), map = me && MAPS[me.m]
      if (!map || !map.tower) return json(res, 400, { error: '你不在試煉塔中' })
      if (map.tower.boss) return json(res, 400, { error: '這一層需要擊敗守關 BOSS 才能通關' })
      const b = map.tower.bossAt
      if (Math.hypot(me.x - (b.x + 0.5), me.y - (b.y + 0.5)) > 2.5) return json(res, 400, { error: '請走到試煉石碑旁' })
      const already = map.tower.floor <= towerBest(key)
      towerClear(key, map.tower.floor)
      if (skillV2 && !already) pushArtCheck(key, getSave(key))
      return json(res, 200, Object.assign({ ok: true, already }, towerInfo(key)))
    }
    if (p === '/api/cast') {   // 【RO 戰鬥】開始詠唱攻伐功法：先檢查能不能放，記下開始位置與結束時間；時間到前端再呼叫 /api/attack 出招
      const me = positions.get(key), map = combatMap(key,me)
      if (!map || !map.loc || !fieldOf(map)) return json(res, 200, { ok: false, error: '攻伐功法只能在秘境野外施展' })
      if (limited(key, 'cast', 250)) return json(res, 200, { ok: false, cd: true })
      const k = R.skillById(String(b.skill || ''))
      if (!k || !k.range || (skillV2 && !k.effects.some(e => e.t === 'dmg'))) return json(res, 200, { ok: false, error: '這不是攻伐功法' })
      const s = getSave(key), out = []
      practiceRun(s,map.practice,()=>R.advance(s, now(), out))
      let err = null
      if (!R.usableSkills(s).includes(k)) err = '目前無法施展這個功法'
      else if (!R.skillReqOk(s, k)) err = `「${k.name}」需達到${R.REALMS[k.req]}期方能施展。`
      else if ((s.cooldowns[k.id] || 0) > 0) err = `「${k.name}」冷卻中。`
      else if (s.mp < R.skillStats(s, k.id).cost) err = '靈力不足。'
      if (err) return json(res, 200, { ok: false, error: err, state: clientSave(s) })
      updatePosition(me, map, b.x, b.y, b.f, Date.now(), key)
      const ms = Math.round((k.cast || 0) * 1000)
      delete me.gather
      casting.set(key, { skill: k.id, end: now() + ms, x: me.x, y: me.y, m: me.m })
      const who = db.players[key].name
      for (const [k2, p2] of positions) if (!map.practice && k2 !== key && p2.m === me.m) sendTo(k2, 'cast', { n: who, s: k.name, ms })   // 同圖玩家看得到詠唱條
      return json(res, 200, { ok: true, ms })
    }
    if (p === '/api/attack') {   // 【RO 戰鬥】打指定的妖獸（target）；功法要先詠唱完；範圍功法打點選位置（x, y）周圍的所有妖獸
      const me = positions.get(key), map = combatMap(key,me)
      if (!map || !map.loc || !fieldOf(map)) return json(res, 200, { ok: false, miss: true })
      delete me.gather
      if (limited(key, 'atk', 450)) return json(res, 200, { ok: false, cd: true })
      const skillId = b.skill ? String(b.skill) : null, k = skillId ? R.skillById(skillId) : null
      if (skillId && (!k || !k.range || (skillV2 && !k.effects.some(e => e.t === 'dmg')))) return json(res, 200, { ok: false, error: '這不是攻伐功法' })
      const range = k ? k.range : 2.0, SLACK = 0.8   // SLACK：網路延遲造成的位置誤差
      const mons = fieldOf(map).mons.filter(m=>!map.practice || visibleMob(map,me,m)), alive = (m) => m && m.st !== 2
      let targets = []
      const shape = skillV2 && k?.shape
      let picked, aim
      if (shape) {
        const { kind } = shape
        const ti = typeof b.target === 'string' && /^\d+$/.test(b.target) ? Number(b.target) : b.target
        const lock = Number.isSafeInteger(ti) && ti >= 0 && mons.find(m => m.i === ti)
        if (ti != null && !alive(lock)) return json(res,200,{ ok:false, miss:true, dead:true })
        const point = 'x' in b || 'y' in b
        if (!(lock && kind === 'circle') && (point || kind === 'circle') && (!Number.isFinite(b.x) || !Number.isFinite(b.y) ||
            b.x < 0 || b.y < 0 || b.x >= map.rows[0].length || b.y >= map.rows.length))
          return json(res,200,{ ok:false, far:true })
        const pool = mons.filter(m => alive(m) && map.id !== 'town' && !map.sectHome)
        const blocked = (...args) => skillBlocked(map,...args)
        let origin = me
        if (lock) {
          const reach = kind === 'self' ? shape.r : kind === 'line' || kind === 'cone' ? shape.len : range
          const d = dist(me,lock)
          const eps = 1e-10 // Allow for rounding at the inclusive range boundary.
          if (d > reach + SLACK + eps || !visibleMob(map,me,lock))
            return json(res,200,{ ok:false, far:true })
          if (d > reach) {
            const t = (d - reach + eps) / d
            origin = { x:me.x+(lock.x-me.x)*t, y:me.y+(lock.y-me.y)*t }
            if (blocked(me.x,me.y,origin.x,origin.y) || blocked(origin.x,origin.y,lock.x,lock.y))
              return json(res,200,{ ok:false, far:true })
          }
        }
        aim = lock ? { x:lock.x, y:lock.y } : point ? b : nearestSpot(pool.filter(m => visibleMob(map,me,m)),me)
        if (!aim || (kind === 'circle' && !lock && (dist(me,aim) > range || blocked(me.x,me.y,aim.x,aim.y))))
          return json(res,200,{ ok:false, far:true })
        const direct = kind === 'single' || kind === 'chain'
        if (lock && direct && pool.includes(lock)) pool.unshift(lock)   // 同格時優先鎖定者，規則端依物件去重
        picked = R.pickTargets(shape,origin,aim,pool,blocked)
        targets = picked.map(hit => hit.m)
        if (kind !== 'circle' && (!targets.length || (direct && lock && targets[0] !== lock)))
          return json(res,200,{ ok:false, far:true })
        if (direct) aim = targets[0]
      } else if (k && k.aoe) {
        const cx = Number(map.dummy ? b.x ?? map.dummy.x : b.x), cy = Number(map.dummy ? b.y ?? map.dummy.y : b.y)
        if (!isFinite(cx) || !isFinite(cy)) return json(res, 200, { ok: false, error: '請點選施放位置' })
        if (Math.hypot(cx - me.x, cy - me.y) > range + SLACK) return json(res, 200, { ok: false, far: true, error: '施放位置太遠' })
        targets = mons.filter((m) => alive(m) && Math.hypot(m.x - cx, m.y - cy) <= k.aoe).sort((a, c) => Math.hypot(a.x - cx, a.y - cy) - Math.hypot(c.x - cx, c.y - cy)).slice(0, R.RO_AOE_MAX)
      } else {
        const ti = b.target == null ? null : (typeof b.target === 'number' && Number.isInteger(b.target) && b.target >= 0) || (typeof b.target === 'string' && /^\d+$/.test(b.target)) ? Number(b.target) : -1
        let tm = ti != null && Number.isSafeInteger(ti) && ti >= 0 ? mons.find((m) => m.i === ti) : null
        if (ti != null && (!tm || !alive(tm))) return json(res, 200, { ok: false, miss: true, dead: true })   // 指定目標無效、不存在或已死亡，不改打別隻
        if (!tm) { let bd = range; for (const m of mons) { if (!alive(m)) continue; const d = Math.hypot(m.x - me.x, m.y - me.y); if (d < bd) { bd = d; tm = m } } }
        if (!tm) return json(res, 200, { ok: false, miss: true })
        if (Math.hypot(tm.x - me.x, tm.y - me.y) > range + SLACK) return json(res, 200, { ok: false, far: true, mi: tm.i })
        targets = [tm]
      }
      if (k && k.cast) {   // 詠唱檢查：要先呼叫 /api/cast、時間到、而且詠唱期間沒有移動
        const c = casting.get(key); casting.delete(key)
        if (!c || c.skill !== k.id || c.m !== me.m) return json(res, 200, { ok: false, error: '需要先詠唱（請重新整理頁面）' })
        if (now() < c.end - 120) return json(res, 200, { ok: false, error: '詠唱尚未完成' })
        if (now() > c.end + 4000) return json(res, 200, { ok: false, error: '詠唱已失效' })
        if (c.interrupted || Math.hypot(me.x - c.x, me.y - c.y) > CAST_MOVE_SLACK) return json(res, 200, { ok: false, interrupted: true, error: '移動打斷了詠唱' })
      }
      const s = getSave(key), out = []
      const f = map.practice
      if (f) { expireDummy(f,now()); f.source = k?.id || 'atk' }
      practiceRun(s,map.practice,()=>R.advance(s, now(), out))
      let prm
      const hpBefore = s.hp, mpBefore = s.mp
      try { prm = practiceRun(s,f,()=>R.fieldStrikeParams(s, skillId, skillV2 ? { foe: foeContext(targets[0], key), inCombat: !!f || inCombat(key), practice:!!f } : undefined)) }   // 檢查功法、扣靈力、上冷卻、算加成（攻擊、神識、靈寵）
      catch (e) { if (!e.game) throw e; s.v++; dirty = true; return json(res, 200, { ok: false, error: e.message, logs: out, state: clientSave(s) }) }
      s.v++; dirty = true
      if (f && k) {
        // 攻擊功法的附帶回復在 castCore 內結算，練習只保留消耗。
        s.hp = Math.min(s.hp,hpBefore)
        s.mp = Math.min(s.mp,mpBefore-R.skillStats(s,k.id).cost)
      }
      const base = 8 + s.realm * 10 + s.layer * 2, legacyScale = !shape && k && k.aoe ? R.RO_AOE_SCALE : 1
      const hits = []
      let total = 0
      for (const [i,tm] of targets.entries()) {
        const scale = shape ? picked[i].scale : legacyScale
        const pet = !shape || !i || (shape.falloff[0] === 0.75 && i < 8) ? prm.pet : 0
        const dmg = Math.max(1, Math.round(rint(Math.round(base * 0.7), Math.round(base * 1.3)) * prm.mult * scale * (1 + prm.bonus))) + pet
        const onHit = !f && skillId && !hits.length ? () => storyProgress(s, { t: 'skillHit' }, out) : null
        total += hurtMon(map, tm, key, dmg, { hits, onHit, pet })
        if (shape) controlMon(map,tm,prm.cc)
      }
      if (skillV2 && k && hits.length) {
        total += applyFieldFx(map, key, targets, base * (1 + prm.bonus), prm.fx, hits)
        total += fieldExtras(map, key, targets[0], base, prm.bonus, prm.fx, hits)
        finishSkill(s, k, total > 0, true, out, f)
      }
      const fxAt = shape && castVisual(key,me,k,aim,prm.zone,base*(1+prm.bonus))
      const h0 = hits[0] || { mi: null, dmg: 0, hp: 0, mx: Number(b.x) || me.x, my: Number(b.y) || me.y }
      const def = h0.mi != null ? map.loc.monsters[targets[0].t] : null
      if (!skillId) queueSwing(key, me, hits[0])
      return json(res, 200, { ok: true, ...(fxAt && { fxAt }), ...h0, name: def ? def.name : '', hits, logs: out, state: clientSave(s) })
    }
    if (p === '/api/chat') {
      const raw = String(b.text || '').trim().slice(0, 100), text = filterText(raw)
      if (!raw) return json(res, 400, { error: '訊息為空' })
      const ml = muteLeft(key)
      if (ml > 0) return json(res, 403, { error: `你已被管理員禁言，剩餘約 ${Math.ceil(ml / 60000)} 分鐘。` })
      const legacy = !Object.hasOwn(b, 'ch')
      const ch = legacy ? (b.party === true ? 'party' : b.to ? 'whisper' : 'world') : b.ch
      if (raw.startsWith('／') || ((legacy || ch === 'world') && raw.startsWith('/'))) return json(res, 400, { error: '請確認聊天指令格式' })
      if (!legacy && (!chatCh.includes(ch) ||
          (b.party !== undefined && b.party !== (ch === 'party')) ||
          (ch === 'whisper' ? typeof b.to !== 'string' || !b.to.trim() : b.to !== undefined))) {
        return json(res, 400, { error: '聊天頻道或欄位錯誤' })
      }
      const msg = { ch, from: pl.name, fromKey: key, text, raw }
      if (ch === 'sect') {
        msg.sect = pl.save?.sect
        if (!msg.sect || !R.SECTS.some(x => x.id === msg.sect)) return json(res, 400, { error: '你還沒有加入宗門' })
      } else if (ch === 'party') {
        const pt = partyGet(key)
        if (!pt) return json(res, 400, { error: '你沒有隊伍' })
        Object.assign(msg, { party: true, partyKeys: pt.members })
      }
      const cooldown = chatCooldown(key, ch)
      if (cooldown) return json(res, 429, { error: cooldown })
      if (ch === 'whisper') {
        const tk = String(b.to).toLowerCase()
        if (hiddenGM(tk) || !Object.hasOwn(db.players, tk) || !onlineKeys().includes(tk)) return json(res, 404, { error: '對方不在線上' })
        Object.assign(msg, { to: db.players[tk].name, toKey: tk })
      }
      chat(msg)
      return json(res, 200, { ok: true })
    }
    if (p.startsWith('/api/party/')) {   // 【組隊】
      const r = partyApi(key, p.slice('/api/party/'.length), b)
      if (r) return json(res, 200, r)
    }
    if (p === '/api/auction/list') {
      // price 為整組起標總價（客戶端 = 每件單價 × 數量），qty 為上架數量
      const item = String(b.item || ''), qty = num(b.qty || 1, 1, 99999), price = num(b.price, 1, 1e12)
      if (!Object.hasOwn(R.ITEMS, item)) return json(res, 400, { error: '無此道具' })
      if (!/^[A-Za-z]{1,24}$/.test(item) || price < 1 || qty < 1) return json(res, 400, { error: '參數錯誤' })
      const { hours, buyout = null } = b
      if (!R.AUCTION.durations.some(d => d.hours === hours)) return json(res, 400, { error: '請重新整理網頁' })
      if (buyout !== null && (!Number.isInteger(buyout) || buyout < price || buyout > 1e12)) return json(res, 400, { error: '一口價須不低於起標價' })
      if (db.auctions.filter((a) => a.seller === key).length >= R.AUCTION.maxListings) return json(res, 400, { error: `最多同時上架 ${R.AUCTION.maxListings} 件` })
      if (R.ITEMS[item].noAuction) return json(res, 400, { error: '這個物品不能上架拍賣場。' })   // 功法殘頁等
      if (R.SHOP_ITEMS.includes(item)) return json(res, 400, { error: '交易所販售的道具無法上架拍賣場。' })
      // 以伺服器存檔驗證持有數量，並在伺服器端扣除（GM 物品無限）
      const s = getSave(key), inv = s.inventory
      if (R.isLocked?.(s, item)) return json(res, 400, { error: '「' + R.ITEMS[item].name + '」已上鎖，請先解鎖。' })
      if (!hasStock(inv, item, qty)) return json(res, 400, { error: '背包中的物品數量不足' })
      const fee = R.auctionListFee(item, qty, price, hours, buyout ?? 0)
      if (s.stones < fee) return json(res, 400, { error: '靈石不足，無法支付上架費' })
      s.stones -= fee
      if (!s.gm) { inv[item] -= qty; if (inv[item] <= 0) delete inv[item] }
      s.v = (s.v || 0) + 1
      const a = { id: 'a' + db.nextId++, seller: key, item, qty, start: price, current: price, bidder: null, hours, buyout, unchargedItem: !!s.gm, endsAt: now() + hours * 3600000 }
      a.inc = auctionIncrement(a)
      db.auctions.push(a); dirty = true
      broadcast('auctions', pubAuctions())
      return json(res, 200, { ok: true, fee, state: clientSave(s) })
    }
    if (p === '/api/auction/bid') {
      const a = db.auctions.find((x) => x.id === b.id)
      if (!a || a.endsAt <= now()) return json(res, 404, { error: '拍賣已結束' })
      if (!validAuctionItem(a)) return json(res, 400, { error: '無此道具' })
      if (a.seller === key) return json(res, 400, { error: '不能競標自己的物品' })
      const minBid = (a.bidder ? a.current : a.start) + auctionIncrement(a)
      const offer = b.amount == null ? minBid : Math.floor(Number(b.amount))
      const bought = a.buyout != null && offer >= a.buyout
      if (bought && (b.amount == null || b.buyout !== a.buyout)) return json(res, 400, { error: '請重新確認一口價' })
      const leading = a.bidder === key
      if (leading && !bought) return json(res, 400, { error: '你已是最高出價者' })
      if (!Number.isFinite(offer) || offer < minBid) return json(res, 400, { error: `出價至少要 ${minBid} 靈石` })
      const amount = bought ? a.buyout : offer
      if (amount > 1e12) return json(res, 400, { error: '出價金額超出上限' })
      const paid = leading ? amount - a.current : amount
      const ps = getSave(key)
      if (ps.stones < paid) return json(res, 400, { error: '靈石不足，無法出價' })
      if (limited(key, 'bid', 400)) return json(res, 429, { error: '操作太快' })
      ps.stones -= paid; ps.v = (ps.v || 0) + 1
      if (bought) db.auctions.splice(db.auctions.indexOf(a), 1)
      if (a.bidder && !leading) mail(a.bidder, { kind: 'stones', amount: a.current, text: `你在拍賣中被超越，退還 ${a.current} 靈石。` })
      a.current = amount; a.bidder = key
      if (bought) settleSale(a)
      else {
        a.inc = auctionIncrement(a)
        if (a.endsAt - now() < 15000) a.endsAt += 15000
      }
      dirty = true
      
      broadcast('auctions', pubAuctions())
      return json(res, 200, { ok: true, amount, paid, bought, state: clientSave(ps) })
    }
    if (p === '/api/pvp' || p.startsWith('/api/pvp/')) return json(res, 410, { error: '切磋功能已移除，請重新整理網頁。' })
    if (p === '/api/boss/attack') {
      if (!boss.alive) return json(res, 400, { error: '魔蛟尚未現世' })
      if (MAPS[positions.get(key)?.m]?.mijing) return json(res, 200, { ok: false, error: '小秘境中無法討伐魔蛟。' })   // 【小秘境】
      delete positions.get(key)?.gather
      if (limited(key, 'boss', 1800)) return json(res, 429, { error: '出手太快' })
      const s = getSave(key), out = []
      R.advance(s, now(), out)
      let prm
      try { prm = R.bossStrikeParams(s, b.skill ? String(b.skill) : null, skillV2 ? { foe: foeContext(boss, key), inCombat: true, offer: b.offer === true } : undefined) }   // 檢查氣血門檻、扣靈力或功法消耗、算倍率
      catch (e) { if (!e.game) throw e; s.v++; dirty = true; return json(res, 200, { ok: false, error: e.message, logs: out, state: clientSave(s) }) }
      s.v++; dirty = true
      const fxAt = skillV2 && prm.skill && castVisual(key,positions.get(key),prm.skill)
      const r = atkRange(s), main = Math.round(rnd(r[0], r[1]) * 3 * prm.mult)
      let dmg = main
      const extras = []
      if (skillV2) {
        dmg += bossEffects(key, prm.fx, (r[0] + r[1]) * 1.5, now(), extras)
        for (const extra of prm.fx?.extra || []) {
          const amount = Math.round(rnd(r[0], r[1]) * 3 * extra.mult)
          dmg += amount
          extras.push(`「${extra.name}」造成 ${amount} 點傷害。`)
        }
        if (prm.skill) finishSkill(s, prm.skill, dmg > 0, true, out, null)
      }
      markCombat(key)
      boss.hp = Math.max(0, boss.hp - dmg); boss.damage[key] = (boss.damage[key] || 0) + dmg; boss.lastHit = key
      if (skillV2) R.artEvent(s, { t: 'boss', share: dailyBossShare(key, dmg) }, out)
      out.push([prm.skill ? `你施展「${prm.skill.name}」轟向「${boss.name}」，造成 ${dmg} 點傷害。` : `你向「${boss.name}」發出一擊，造成 ${dmg} 點傷害。`, 'success'])
      const bossLog = [prm.skill ? `你施展「${prm.skill.name}」，造成 ${main} 點傷害。` : `你出手造成 ${main} 點傷害。`, ...extras]
      if (s.realm >= BOSS_LOOT_MIN_REALM) {
        for (const l of BOSS_PET_LOOT) if (Math.random() < l.chance) mail(key, { kind: 'item', item: l.item, qty: 1, text: `魔蛟鱗甲崩落之間，你眼明手快拾得 ${(ITEM_DEFS[l.item] || {}).icon || ''}「${(ITEM_DEFS[l.item] || {}).name || l.item}」！` })
      }
      const killed = boss.hp <= 0
      if (killed) killBoss()
      else { bossLog.push(R.bossCounter(s, boss.name, boss.hp / boss.maxHp < 0.3, out)); broadcast('boss', pubBoss()) }
      if (skillV2 && !killed && s.hp <= 1) {
        combat.delete(key)
        leaveFx(key, positions.get(key))
        if (boss.fx) delete boss.fx[key]
      }
      return json(res, 200, { ok: true, ...(fxAt && { fxAt }), dmg, killed, logs: out, bossLog, state: clientSave(s) })
    }
    return json(res, 404, { error: '未知的請求' })
  }

  // 靜態檔案
  // 【第一階段】改成白名單：只開放遊戲畫面用得到的檔案（index.html、style.css、根目錄圖片、img/ 底下的圖片）。
  // 舊版是黑名單，package.json、game.js、python/、node_modules 等全都能被下載。要開放新檔案就改 PUBLIC_FILE。
  // shared/game-rules.js 是前端也要載入的共用規則（沒有任何密碼或金鑰）。
  let f
  try { f = decodeURIComponent(rawPath === '/' ? '/index.html' : rawPath) } catch (e) { res.writeHead(400); return res.end('Bad request') }
  if ((!storyFile && !PUBLIC_FILE.test(f)) || f.split('/').some((seg) => seg.startsWith('.'))) { res.writeHead(404); return res.end('Not found') }
  const full = path.join(__dirname, f)
  if (!full.startsWith(__dirname + path.sep)) { res.writeHead(403); return res.end('Forbidden') }
  fs.readFile(full, (err, buf) => {
    if (err) { res.writeHead(404); return res.end('Not found') }
    const file = f.toLowerCase()
    if (storyFile || file === '/index.html' || file.startsWith('/client/') || file === '/shared/game-rules.js' || (gearLook && file.startsWith('/img/characters/') && file.endsWith('.webp'))) {
      const tag = '"' + crypto.createHash('sha1').update(buf).digest('hex') + '"'
      res.setHeader('Cache-Control', 'no-cache')
      res.setHeader('ETag', tag)
      const match = req.headers['if-none-match']
      if (match && match.split(',').some(value => value.trim().replace(/^W\//, '') === tag || value.trim() === '*')) {
        res.writeHead(304); return res.end()
      }
    } else if (file === '/manifest.webmanifest') res.setHeader('Cache-Control', 'no-cache')
    res.writeHead(200, { 'Content-Type': MIME[path.extname(full).toLowerCase()] || 'application/octet-stream' }); res.end(buf)
  })
}
const PUBLIC_FILE = /^\/(?!.*\\)(?:client\/(?:ui|play)\/[a-z0-9_-]+\.(?:js|css)|index\.html|style\.css|manifest\.webmanifest|shared\/game-rules\.js|[^/]+\.(?:jpe?g|png|webp|gif|svg|ico)|img\/(?:[^/]+\/)*[^/]+\.(?:jpe?g|png|webp|gif|svg|ico))$/i
// 【第一階段】任何請求出錯都只回 500，不會讓整個伺服器當掉
// （舊版：瀏覽器打開 /%E0 這種壞網址，decodeURIComponent 會丟錯，Node 會直接結束程序 → 全服斷線）
const server = http.createServer((req, res) => {
  handle(req, res).catch((e) => {
    console.error('請求處理錯誤：', req.method, req.url, e && e.stack || e)
    try { if (!res.headersSent) { res.writeHead(500); res.end('Server error') } else res.end() } catch (_) {}
  })
})

// 先從雲端載入資料後，再啟動伺服器
// 【第一階段】雲端讀取成功才開放連線；失敗就每 5 秒重試，期間玩家連不進來，但資料絕對不會被空白覆蓋
async function start() {
  for (let i = 1; !(await loadFromCloud()); i++) {
    console.error(`雲端資料讀取失敗（第 ${i} 次），5 秒後重試…（請檢查 SUPABASE_HOST／SUPABASE_KEY 與網路）`)
    await new Promise((r) => setTimeout(r, 5000))
  }
  const gm = playerOf('gm')
  if (gm && gm.name !== 'GM') { gm.name = 'GM'; dirty = true }
  safeStats(initStats)
  safeStats(initPlay)
  setInterval(updatePeak, 60000)
  try { sectBuildSync() } catch (e) { console.error('宗門共建初始化錯誤：', e && e.stack || e) }   // 【宗門共建】把雲端的建築等級套用到加成計算
  try { partyRestore() } catch (e) { console.error('隊伍還原錯誤：', e && e.stack || e) }   // 【組隊】還原重啟前的隊伍
  try { sectWarTick() } catch (e) { console.error('宗門爭鋒初始化錯誤：', e && e.stack || e) }   // 【宗門爭鋒】啟動時檢查週數（必要時結算並開新週）
  try { mjPlaceGates() } catch (e) { console.error('小秘境入口初始化錯誤：', e && e.stack || e) }   // 【小秘境】要等宗門爭鋒選好本週地圖
  server.once('error', (e) => { console.error('伺服器無法監聽連線：', e && e.stack || e); process.exit(1) })   // 例如埠號被占用：照舊結束，不被下面的保護吞掉
  server.listen(PORT, '0.0.0.0', () => console.log(`問道長生 ORPG 已啟動：http://localhost:${PORT}`))
}
// 漏接的錯誤只記錄、不結束程式，避免全服斷線。放在最後：載入階段的錯誤仍會照常中止啟動
process.on('uncaughtException', (e) => console.error('未攔截的錯誤：', e && e.stack || e))
process.on('unhandledRejection', (e) => console.error('未處理的 Promise 錯誤：', e && e.stack || e))
start()

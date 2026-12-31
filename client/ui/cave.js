
  // 只記住介面選擇，份數分成精煉與一般兩種。
  const craftUI = { groups: {}, sub: {}, realms: {}, aura: {}, batch: { refine: 1, normal: 1 }, expanded: new Set() }
  const craftRealm = key => craftUI.realms[key] ?? state.realm ?? 0
  function realmButtons(key) {
    return '<div class="craftControls">' + REALMS.map((name, i) =>
      '<button class="small-btn" data-realm-key="' + key + '" data-craft-realm="' + i + '" aria-pressed="' + (i === craftRealm(key)) + '">' + esc(name) + '</button>').join('') + '</div>'
  }
  function recipeGroups(fac) {
    const groups = new Map(['精煉','工具','材料','裝備','丹藥','符籙'].map(label => [label, []]))
    for (const r of CAVE_RECIPES[fac]) {
      const label = r.refine ? '精煉'
        : ITEMS[r.item].equip ? '裝備' : R.TOOLS[r.item] ? '工具'
        : fac === 'dan' ? '丹藥' : fac === 'fu' ? '符籙' : '材料'
      groups.get(label).push(r)
    }
    return [...groups].filter(([, rows]) => rows.length)
  }
  function craftStock(id) {
    if (!ITEMS[id].equip) return '持有 ' + (state.inventory[id] || 0)
    const worn = Object.values(state.equipped).find(k => baseItem(k) === id)
    const counts = Object.keys(ITEMS).filter(k => baseItem(k) === id && state.inventory[k] > 0)
      .map(k => qualityMark(ITEMS[k].quality, qualityLabels[ITEMS[k].quality || 0] + ' ' + state.inventory[k]))
    return (worn ? '已穿戴 ' + gearName(worn) + '・' : '') + '持有 ' + (counts.join('・') || '0')
  }
  function craftAura(r, key, n) {
    if (!ITEMS[r.item].equip) return { html: '', aura: '', enough: true }
    const dose = Math.ceil((ITEMS[r.item].equip.req + 1) / 2)
    const aura = craftUI.aura[key] || ''
    const enough = !aura || (state.inventory[aura] || 0) >= dose * n
    const options = ['auraFine','auraRare','auraPeak'].map(id => {
      const have = state.inventory[id] || 0
      return '<option value="' + id + '"' + (aura === id ? ' selected' : '') + (have < dose*n ? ' disabled' : '') + '>' + esc(ITEMS[id].name) + '（持有 ' + have + '）</option>'
    }).join('')
    const odds = R.qualityOdds(state.life?.qi?.lv || 1, aura, R.fateLv(state, 'qiC')).map((p,i) => qualityMark(i, qualityLabels[i] + ' ' + (100*p).toFixed(1) + '%')).join(' ')
    const html = '<div class="craftControls">靈髓每件 ' + dose + ' 個<select aria-label="靈髓" id="aura-' + esc(key) + '" data-craft-aura="' + esc(key) + '"><option value="">不使用</option>' + options + '</select>' + (enough ? '' : '靈髓不足') + '</div><div class="craftOdds">成功後品質 ' + odds + '</div>'
    return { html, aura, dose, enough }
  }
  function craftAmounts(r, batch, n, choice) {
    const cap = R.recipeBatch(r)
    const max = Math.floor(Math.min(cap, r.stones ? state.stones / r.stones : cap,
      choice.aura ? (state.inventory[choice.aura] || 0) / choice.dose : cap,
      ...Object.entries(r.mats).map(([id,k]) => (state.inventory[id] || 0) / k)))
    return '<div class="craftControls">份數<input type="number" aria-label="份數" data-batch="' + batch + '" min="1" max="' + cap + '" value="' + n + '">／' + cap +
      '<button class="small-btn" data-max-batch="' + batch + '" data-count="' + max + '"' + (max ? '' : ' disabled') + '>最大 ' + max + '</button></div>'
  }
  function refineLink(id, fac, missing) {
    const name = esc(ITEMS[id].name)
    if (!R.REFINE[id]) return name
    const source = R.REFINE[id].kind === 'dew' ? 'dan' : 'qi'
    const label = (missing ? '缺少' : '') + name
    return source === fac ? '<button class="small-btn" data-refine-link="' + esc(id) + '">' + label + '</button>'
      : label + (source === 'qi' ? '（煉器台煉製）' : '（丹房煉製）')
  }
// 煉器工坊與洞府面板
  /* ---------- 宗門煉器工坊 ---------- */
  function renderForgeCard(r, sectOnly) {
    const def = ITEMS[r.item], fee = r.fee || 0
    const mats = Object.entries(r.mats).map(([m, n]) => {
      const have = state.inventory[m] || 0
      return `<span class="xs num ${have < n ? 'itemShort' : ''}" style="color:${have >= n ? 'var(--accent)' : 'var(--muted-fg)'}">${itemArt(m)} ${refineLink(m, '', have < n)} ${have}/${n}</span>`
    }).join('　')
    const ok = Object.entries(r.mats).every(([m, n]) => (state.inventory[m] || 0) >= n) && state.stones >= r.stones && state.contribution >= fee
    const choice = craftAura(r, 'forge-' + r.item, 1)
    return `
      <li class="item-card">
        <div class="item-icon">${itemArt(r.item)}</div>
        <div class="col" style="flex:1;min-width:0">
          <div class="row" style="align-items:baseline"><span class="bold">${esc(def.name)}</span><span class="xs muted">${craftStock(r.item)}</span></div>
          <span class="xs" style="color:${rarityColor(def.rarity)}">${def.rarity}${sectOnly ? ' · 本宗專屬' : ''}</span>
          <p class="xs muted" style="margin-top:2px;line-height:1.6">${def.desc}</p>
          <p class="xs" style="margin-top:2px;line-height:1.6;color:var(--accent)">${equipText(r.item)}</p>
          <p style="margin-top:4px;line-height:1.8">${mats}</p>
          <p class="xs" style="margin-top:2px;color:${state.stones >= r.stones ? 'var(--accent)' : 'var(--muted-fg)'}">失敗率 <span style="color:${forgeFailRate(r) >= 0.35 ? 'var(--destructive)' : 'var(--muted-fg)'}">${Math.round(forgeFailRate(r) * 100)}%</span>　靈石 ${r.stones.toLocaleString()}${fee ? `　<span style="color:${state.contribution >= fee ? 'var(--accent)' : 'var(--muted-fg)'}">貢獻 ${fee}</span>` : ''}</p>
          ${choice.html}<div class="actions" style="justify-content:flex-start;margin-top:6px">
            <button type="button" class="small-btn" data-forge="${esc(r.item)}" data-aura="${esc(choice.aura)}" ${ok && choice.enough ? '' : 'disabled'}>煉製</button>
          </div>
        </div>
      </li>`
  }
  function renderSectForge(s) {
    const f = SECT_FORGE[s.id]
    const own = f ? f.recipes.map((r) => renderForgeCard(r, true)).join('') : ''
    const gen = FORGE_RECIPES.filter(r => ITEMS[r.item].equip.req === craftRealm('forge')).map((r) => renderForgeCard(r, false)).join('')
    return `
      <div class="card" style="margin-bottom:12px">
        <span class="bold" style="font-size:15px">🔨 ${f ? f.name : '煉器工坊'}</span>
        <p class="xs muted" style="margin-top:6px;line-height:1.7">煉器等級與靈髓影響成功後的品質。失敗扣全部靈石與各材料的一半（含靈髓，無條件進位），不扣貢獻。裝備煉成後到背包「裝備」，不同部位可同時穿戴。</p>
        <p class="xs" style="margin-top:6px">靈石：<span class="bold num" style="color:var(--accent)">${state.stones.toLocaleString()}</span>　貢獻：<span class="bold num" style="color:var(--accent)">${state.contribution.toLocaleString()}</span></p>
      </div>
      ${own ? `<h3 class="panel-title" style="font-size:12px;margin:14px 0 8px">本宗專屬</h3><ul class="item-list">${own}</ul>` : ''}
      <h3 class="panel-title" style="font-size:12px;margin:18px 0 8px">通用煉器</h3>${realmButtons('forge')}
      <ul class="item-list">${gen}</ul>`
  }

  /* =========================================================
   * 【洞府】個人洞府：主城「洞府管事」購置後可隨時傳送回來（只有自己看得到自己）
   * 閉關、靈田、獸欄、丹房、煉器台、符案。規則與數值都在 shared/game-rules.js（CAVE_*），
   * 這裡只負責畫面與送出操作；設施要人在洞府裡才能用（伺服器會再檢查）。
   * ========================================================= */
  const { CAVE_BUY, CAVE_SEC_MAX_H, CAVE_BATCH, CAVE_BANK_MAX, CAVE_LEVELS, CAVE_MAX_LV, CAVE_SHOP, CAVE_CROPS, CAVE_BEASTS, CAVE_FACS, CAVE_RECIPES } = R
  const CAVE_TABS = [
    { id: 'home', label: '總覽', icon: '🏯' }, { id: 'sec', label: '閉關', icon: '🧘' }, { id: 'farm', label: '靈田', icon: '🌾' }, { id: 'ranch', label: '獸欄', icon: '🐔' },
    { id: 'dan', label: '丹房', icon: '⚗️' }, { id: 'qi', label: '煉器', icon: '🔨' }, { id: 'fu', label: '符案', icon: '📜' }, { id: 'shop', label: '商店', icon: '🛒' },
    { id: 'deco', label: '擺設', icon: '🏮' },
  ]
  const inCave = () => town.curMap === 'cave'
  let dummyPanel = null
  function clearDummyPanel() {
    dummyPanel?.remove()
    dummyPanel = null
  }

  function showDummyStats(data) {
    if (!inCave() || !town.map?.dummy || !town.wrap) return clearDummyPanel()
    if (!data || typeof data.on !== 'boolean') return
    const num = v => Number.isFinite(v) && v > 0 ? v : 0
    if (!data.on && !num(data.total) && !num(data.hits) && !data.by?.length) {
      if (data.total === 0 || data.hits === 0) clearDummyPanel()
      return
    }
    if (!dummyPanel) {
      if (!data.on) return
      const panel = document.createElement('aside')
      panel.id = 'dummyStats'
      panel.innerHTML = `<header><strong>測傷</strong><span>每秒傷害 <b></b></span><span>總傷害 <b></b></span>
        <button type="button">重設</button><button type="button"></button></header>
        <section><div><span>最高一擊 <b></b></span><span>命中次數 <b></b></span><span>時間 <b></b></span></div>
        ${'<div class="dummyRow"><span></span><b></b><small></small></div>'.repeat(8)}</section>`
      const [reset, toggle] = panel.querySelectorAll('button')
      const details = panel.querySelector('section')
      function fold(closed) {
        details.hidden = closed
        toggle.textContent = closed ? '展開' : '收合'
        toggle.setAttribute('aria-expanded', String(!closed))
      }
      fold(town.wrap.classList.contains('phoneUi'))
      toggle.onclick = () => fold(!details.hidden)
      reset.onclick = async () => {
        reset.disabled = true
        const result = await api('dummy', { op: 'reset' })
        reset.disabled = false
        // 以重設推送為準，避免較晚抵達的回應清掉下一輪。
        if (result?.ok === false) addLog(result.error || '重設失敗', 'danger')
      }
      town.wrap.append(panel)
      dummyPanel = panel
    }
    const fmt = v => v >= 1e8 ? +(v / 1e8).toFixed(2) + '億'
      : v >= 1e4 ? +(v / 1e4).toFixed(2) + '萬' : String(Math.round(v))
    const values = [data.dps, data.total, data.max, data.hits].map(v => fmt(num(v)))
    values.push((num(data.ms) / 1000).toFixed(1) + '秒')
    dummyPanel.querySelectorAll('header b, section > div:first-child b').forEach((el, i) => {
      el.textContent = values[i]
    })
    const rows = Array.isArray(data.by) ? data.by.filter(Boolean) : []
    if (rows.length > 8) {
      const dmg = rows.splice(7).reduce((sum, row) => sum + num(row.dmg), 0)
      rows.push({ name: '其他', dmg })
    }
    dummyPanel.querySelectorAll('.dummyRow').forEach((el, i) => {
      const row = rows[i]
      el.hidden = !row
      if (!row) return
      const dmg = num(row.dmg)
      const share = num(data.total) ? Math.min(100, dmg / data.total * 100) : 0
      const name = row.name || ({ atk: '普攻', pet: '靈寵' })[row.id] || '其他'
      if (el.firstChild.title !== name) el.firstChild.title = el.firstChild.textContent = name
      el.children[1].textContent = fmt(dmg)
      el.lastChild.textContent = share.toFixed(1) + '%'
      el.style.setProperty('--share', share + '%')
    })
  }
  const inFieldMap = () => town.curMap !== 'town' && town.curMap !== 'cave'   // 野外、試煉塔（可以打怪的地方）
  // 閉關中：用共用規則把存檔推算到現在（只是顯示；伺服器在下一個動作時正式結算）
  function caveEst() {
    if (!state.cave || !state.cave.sec) return state
    const s = JSON.parse(JSON.stringify({ realm: state.realm, layer: state.layer, xp: state.xp, stones: state.stones, sect: state.sect, attrs: state.attrs, equipped: state.equipped, buffs: state.buffs, gm: state.gm, cave: { ...state.cave, jobs: { dan: [], qi: [], fu: [] }, queue: { dan: [], qi: [], fu: [] } } }))   // 只推算閉關，爐火由伺服器結算
    R.caveSettle(s, serverNow(), [])
    return s
  }
  const caveLvFor = (key, i) => { for (let lv = 1; lv <= CAVE_MAX_LV; lv++) if (CAVE_LEVELS[lv][key] > i) return lv; return CAVE_MAX_LV }
  // 【煉製】爐位與排程：爐位數、排程上限以共用規則為準；規則尚未支援時視為單一爐位、沒有排程
  const caveSlotsAt = (lv) => (R.caveSlots ? R.caveSlots({ ...state, cave: { ...state.cave, lv } }) : 1)
  const caveSlotLv = (i) => { for (let lv = 1; lv <= CAVE_MAX_LV; lv++) if (caveSlotsAt(lv) > i) return lv; return CAVE_MAX_LV }
  function caveJobs(fac) {
    const j = state.cave.jobs[fac], list = Array.isArray(j) ? j : [j]
    return Array.from({ length: Math.max(list.length, caveSlotsAt(state.cave.lv)) }, (_, i) => list[i] || null)
  }
  const caveQueue = (fac) => (state.cave.queue && state.cave.queue[fac]) || []
  const caveOverdue = (j) => !!j && serverNow() - j.end > 10000   // 正常會自動收取，拖太久才給手動按鈕
  // 爐火狀態的摘要，與上次畫面不同就要重畫
  const caveJobSig = () => (state.cave ? JSON.stringify([state.cave.lv, state.cave.jobs, state.cave.queue, Object.keys(CAVE_FACS).map((f) => caveJobs(f).map(caveOverdue))]) : '')
  const cropEnd = (p) => p.at + CAVE_CROPS[p.seed].min * 60000
  const beastEnd = (p) => p.at + CAVE_BEASTS[p.cub].min * 60000
  const caveTimer = (end) => `<span class="num" data-cave-until="${end}">${fmtCd(Math.max(0, end - serverNow()))}</span>`
  const caveBar = (f) => `<div class="mini-track" style="margin-top:4px" aria-hidden="true"><div style="width:${Math.max(2, Math.min(100, f * 100))}%"></div></div>`
  const caveMats = (mats, n = 1, fac = '') => Object.entries(mats).map(([m, k]) => { const h = state.inventory[m] || 0, need = k * n; return `<span class="xs num ${h < need ? 'itemShort' : ''}" style="color:${h >= need ? 'var(--accent)' : 'var(--destructive)'}">${itemArt(m)} ${refineLink(m, fac, h < need)} ${h}/${need}</span>` }).join('　')
  const caveBtn = (label, type, p = {}, opt = {}) => `<button type="button" class="small-btn" data-cave-act="${type}" data-cave-p="${esc(JSON.stringify(p))}" ${opt.disabled ? 'disabled' : ''} ${opt.hi ? 'style="border-color:var(--accent);color:var(--accent)"' : ''}>${label}</button>`
  const caveNote = (t) => `<p class="xs muted" style="margin-top:6px;line-height:1.7">${t}</p>`
  const caveAway = () => (inCave() ? '' : caveNote('<span style="color:var(--tone-gold)">你不在洞府裡：</span>回到洞府才能操作（作物、靈獸、爐火不在時也照常進行）。'))
  function caveBadge(id) {
    const c = state.cave, now = serverNow()
    if (!c) return ''
    let n = 0
    if (id === 'farm') n = c.plots.filter((p) => p && now >= cropEnd(p)).length
    else if (id === 'ranch') n = c.pens.filter((p) => p && ((p.at && now >= beastEnd(p)) || !p.at)).length
    else if (CAVE_FACS[id]) n = caveJobs(id).filter((j) => j && now >= j.end).length
    else if (id === 'sec') return c.sec ? ' <span style="color:var(--tone-gold)">●</span>' : ''
    return n ? ` <span class="num" style="color:var(--tone-gold)">${n}</span>` : ''
  }
  function renderCave() {
    const c = state.cave
    craftUI.jobSig = caveJobSig()
    if (!c) return renderCaveBuy()
    const tab = CAVE_TABS.some((t) => t.id === state.caveTab) ? state.caveTab : 'home'
    const L = CAVE_LEVELS[c.lv]
    const head = `
      <div class="card" style="margin-bottom:10px">
        <div class="row" style="align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap">
          <span class="bold" style="font-size:15px">🏯 ${L.name} <span class="xs muted">（${c.lv} / ${CAVE_MAX_LV} 級）</span></span>
          ${inCave() ? '<button type="button" class="small-btn" data-cave-go="0">返回主城</button>' : '<button type="button" class="small-btn" data-cave-go="1" style="border-color:var(--accent);color:var(--accent)">傳送回洞府</button>'}
        </div>
        <div class="xs muted">木樁：測試自身傷害，不給修為與掉落</div>
        ${caveAway()}
      </div>
      <div class="actions" style="justify-content:flex-start;gap:6px;margin-bottom:10px;flex-wrap:wrap">${CAVE_TABS.map((t) => `<button type="button" class="small-btn" data-cave-tab="${t.id}" style="${t.id === tab ? 'background:color-mix(in oklch, var(--primary) 20%, transparent)' : ''}">${t.icon} ${t.label}${caveBadge(t.id)}</button>`).join('')}</div>`
    const body = { home: caveHome, sec: caveSec, farm: caveFarm, ranch: caveRanch, dan: () => caveFac('dan'), qi: () => caveFac('qi'), fu: () => caveFac('fu'), shop: caveShopHtml, deco: caveDecoHtml }[tab]()
    return head + body
  }
  function renderCaveBuy() {
    return `
      <div class="card">
        <span class="bold" style="font-size:15px">🏯 購置個人洞府</span>
        ${caveNote('洞府管事遞上一卷地契：「道友可有落腳之處？此地背倚青山、靈泉環繞，只屬於你一人。」')}
        <ul class="xs" style="margin:8px 0 0 18px;line-height:1.9">
          <li>🧘 閉關：消耗靈石換取修為，下線也會繼續（一次最長 ${CAVE_SEC_MAX_H} 小時）</li>
          <li>🌾 靈田：種靈草、朱果、火蓮、雪蓮、悟道茶、千年靈芝，照真實時間生長</li>
          <li>🐔 獸欄：飼養靈雞、雲紋羊、吐絲靈蠶、赤炎蜥、墨鱗玄龜，定時產出材料</li>
          <li>⚗️ 丹房、🔨 煉器台、📜 符案：煉丹、煉器、制符，開爐後離開也會照常煉成</li>
          <li>🏗️ 可逐級擴建到「${CAVE_LEVELS[CAVE_MAX_LV].name}」，開放更多靈田、獸欄並提升效率</li>
        </ul>
        <p class="xs" style="margin-top:8px">價格：<b class="num" style="color:var(--accent)">${CAVE_BUY.toLocaleString()}</b> 靈石（你有 ${state.stones.toLocaleString()}）</p>
        <div class="actions" style="justify-content:flex-start;margin-top:8px">${caveBtn('購置洞府', 'caveBuy', {}, { disabled: state.stones < CAVE_BUY, hi: true })}</div>
      </div>`
  }
  function caveUnitCost(rate, cost) {
    return rate > 0 ? (cost / rate).toFixed(1) : '—'
  }
  function caveHuntComparison(rate) {
    if (!Array.isArray(R.LOCATIONS) || typeof R.xpGain !== 'function' ||
        typeof R.sectBonus !== 'function' || typeof R.cultivateBonus !== 'function') return ''
    // 同境界可能有多張地圖，每種妖獸各計一次。
    const monsters = R.LOCATIONS.filter(l => l.reqRealm === state.realm).flatMap(l => l.monsters || [])
    if (!monsters.length) return ''
    const avg = monsters.reduce((sum, m) => sum + m.exp, 0) / monsters.length
    const baseXp = avg * (1 + R.sectBonus(state, 'exp') + R.cultivateBonus(state))
    const xp = R.xpGain(state, R.casualXp(state, baseXp))
    if (!Number.isFinite(xp) || xp <= 0) return ''
    return `<div>打一隻同境界妖獸約得 ${Math.round(xp)} 修為，閉關 1 小時 ≈ 打 ${Math.round(rate / xp)} 隻妖獸</div>`
  }
  function caveHome() {
    const c = state.cave, L = CAVE_LEVELS[c.lv], next = CAVE_LEVELS[c.lv + 1], now = serverNow()
    const line = (icon, name, text) => `<li class="row" style="gap:8px;align-items:baseline;padding:4px 0;border-bottom:1px dashed color-mix(in oklch, var(--primary) 20%, transparent)"><span style="width:5.5em">${icon} ${name}</span><span class="xs" style="flex:1">${text}</span></li>`
    const plotTxt = (() => { const used = c.plots.filter(Boolean).length, ready = c.plots.filter((p) => p && now >= cropEnd(p)).length; return `${used} / ${c.plots.length} 塊已種${ready ? `，<b style="color:var(--tone-gold)">${ready} 塊可收成</b>` : ''}` })()
    const penTxt = (() => { const has = c.pens.filter(Boolean), ready = has.filter((p) => p.at && now >= beastEnd(p)).length, hungry = has.filter((p) => !p.at).length; return `${has.length} / ${c.pens.length} 座有靈獸${ready ? `，<b style="color:var(--tone-gold)">${ready} 座可收取</b>` : ''}${hungry ? `，${hungry} 隻等著餵食` : ''}` })()
    const facTxt = (f) => {
      const jobs = caveJobs(f), used = jobs.filter(Boolean), run = used.filter((j) => now < j.end), queued = caveQueue(f).length
      if (!used.length && !queued) return `爐火未起（${jobs.length} 個爐位）`
      return [`${run.length}/${jobs.length} 爐進行中`, queued ? `排程 ${queued}` : '',
        used.length > run.length ? `<b style="color:var(--tone-gold)">${used.length - run.length} 爐出爐中</b>` : '',
        run.length ? `最快剩 ${caveTimer(Math.min(...run.map((j) => j.end)))}` : ''].filter(Boolean).join('，')
    }
    const e = caveEst(), rate = R.caveSecRate(state), cost = R.caveSecCost(state)
    let html = `<div class="card"><ul style="list-style:none;padding:0;margin:0">
      ${line('🧘', '閉關', c.sec ? `<b style="color:var(--tone-gold)">閉關中</b>，本次已得修為約 ${Math.round(((e.cave && e.cave.sec) || c.sec).gain)}` : `未閉關，每小時約 +${Math.round(rate)} 修為、−${cost} 靈石（每點約 ${caveUnitCost(rate, cost)} 靈石）`)}
      ${(e.cave && e.cave.bank) > 0 ? line('💠', '蘊藏修為', `相當於本層的 ${Math.round(e.cave.bank * 100)}%（突破後自動灌注）`) : ''}
      ${line('🌾', '靈田', plotTxt)}
      ${line('🐔', '獸欄', penTxt)}
      ${Object.keys(CAVE_FACS).map((f) => line(CAVE_FACS[f].icon, CAVE_FACS[f].name, facTxt(f))).join('')}
    </ul></div>`
    html += `<div class="card" style="margin-top:10px">
      <span class="bold">🏗️ 洞府等級</span>
      <p class="xs" style="margin-top:6px;line-height:1.8">目前：靈田 ${L.plots} 塊、獸欄 ${L.pens} 座、閉關每小時得本層修為 ${Math.round(L.sec * 100)}%、煉製成功率 +${Math.round(L.craft * 100)}%、煉製時間 ×${L.speed}</p>`
    if (next) {
      const cost = next.cost, lackRealm = cost.realm && state.realm < cost.realm
      const ok = !lackRealm && state.stones >= cost.stones && Object.entries(cost.mats || {}).every(([m, k]) => (state.inventory[m] || 0) >= k)
      html += `<p class="xs" style="margin-top:8px;line-height:1.8">擴建為「<b>${next.name}</b>」：靈田 ${next.plots} 塊、獸欄 ${next.pens} 座、閉關 ${Math.round(next.sec * 100)}%／小時、成功率 +${Math.round(next.craft * 100)}%、時間 ×${next.speed}</p>
        <p style="margin-top:4px;line-height:1.8"><span class="xs num" style="color:${state.stones >= cost.stones ? 'var(--accent)' : 'var(--destructive)'}">💎 靈石 ${state.stones.toLocaleString()}/${cost.stones.toLocaleString()}</span>　${caveMats(cost.mats || {})}${cost.realm ? `　<span class="xs" style="color:${lackRealm ? 'var(--destructive)' : 'var(--accent)'}">需${REALMS[cost.realm]}期以上</span>` : ''}</p>
        <div class="actions" style="justify-content:flex-start;margin-top:6px">${caveBtn('擴建洞府', 'caveUpgrade', {}, { disabled: !ok, hi: ok })}</div>`
    } else html += caveNote('洞府已擴建到最高等級。')
    return html + '</div>' + caveLayoutCard()
  }
  // 【洞府佈置】石碑總覽的入口卡片；真正的編輯模式由操作部的 caveEditStart() 負責
  function caveLayoutCard() {
    const here = inCave()
    return `<div class="card" style="margin-top:10px">
      <span class="bold">🪨 洞府佈置</span>
      ${caveNote('可以自由移動洞府裡的設施、靈田、獸欄、樹木、石燈、水池與石板路；上方山壁與下方傳送陣固定。')}
      <div class="actions" style="justify-content:flex-start;margin-top:6px;gap:8px;align-items:center;flex-wrap:wrap">
        <button type="button" class="small-btn" data-cave-edit ${here ? 'style="border-color:var(--accent);color:var(--accent)"' : 'disabled'}>🛠 開始佈置</button>
        ${here ? '' : '<span class="xs" style="color:var(--tone-gold)">請先回到洞府</span>'}
      </div>
    </div>`
  }
  // 按下「開始佈置」：關閉面板回到全螢幕洞府，再交給操作部進入編輯模式
  function caveEditOpen() {
    if (!inCave()) { addLog('請先回到洞府。', 'danger'); return renderInfo() }
    if (typeof caveEditStart !== 'function') { addLog('佈置功能載入中，請稍候再試。', 'danger'); return }
    state.nav = 'town'; state.townPanel = null; town.panelNpc = null; town.big = true
    renderNav(); renderInfo()
    caveEditStart()
  }
  function caveSec() {
    const rate = R.caveSecRate(state), cost = R.caveSecCost(state), requiredXp = R.required(state)
    const c = state.cave, L = CAVE_LEVELS[c.lv], e = caveEst(), bank = (e.cave && e.cave.bank) || 0
    let html = `<div class="card">
      <span class="bold" style="font-size:15px">🧘 閉關石室</span>
      ${caveNote(`盤坐蒲團、開啟聚靈陣：每小時得到本層所需修為的 ${Math.round(L.sec * 100)}%（再加悟性、宗門與裝備的「打怪修為」加成，不含丹藥、符籙的暫時增益），同時消耗靈石。下線也會繼續，一次最長 ${CAVE_SEC_MAX_H} 小時；本層修為滿了會先蘊藏起來（最多 ${CAVE_BANK_MAX} 層），突破後自動灌注。走出洞府就會出關。`)}
      <p class="xs" style="margin-top:8px;line-height:1.8">每小時：修為 <b class="num" style="color:var(--accent)">+${Math.round(rate)}</b>　靈石 <b class="num">−${cost}</b>　｜　蘊藏修為：相當於本層的 <b class="num" data-cave-sec="bank">${Math.round(bank * 100)}%</b></p>
      <div class="xs" style="margin-top:8px;line-height:1.8;white-space:normal;overflow-wrap:anywhere">
        <b>划算嗎？</b>
        <div>每點修為約 ${caveUnitCost(rate, cost)} 靈石，閉關 1 小時 ≈ 本層修為的 ${requiredXp > 0 ? Math.round(rate / requiredXp * 100) + '%' : '—'}</div>
        ${caveHuntComparison(rate)}
        <div class="muted">閉關不用操作、下線也會繼續；打怪會額外掉落材料與靈石。</div>
      </div>`
    if (c.sec) {
      html += `<p class="xs" style="margin-top:6px;line-height:1.8;color:var(--tone-gold)">閉關中：已 <span class="num" data-cave-sec="dur">…</span>，修為 +<span class="num" data-cave-sec="gain">…</span>，耗費 <span class="num" data-cave-sec="paid">…</span> 靈石；<span data-cave-sec="left">…</span></p>
        <div class="actions" style="justify-content:flex-start;margin-top:8px">${caveBtn('出關', 'caveSeclude', { on: false }, { hi: true })}</div>`
    } else {
      const full = bank >= CAVE_BANK_MAX - 1e-6
      html += `<div class="actions" style="justify-content:flex-start;margin-top:8px;gap:8px;align-items:center">${caveBtn('開始閉關', 'caveSeclude', { on: true }, { disabled: !inCave() || full, hi: inCave() && !full })}${full ? '<span class="xs muted">蘊藏的修為已滿，先去突破吧</span>' : ''}</div>`
    }
    return html + '</div>'
  }
  // 閉關面板的即時數字（每秒更新）
  function caveSecTick() {
    const els = document.querySelectorAll('[data-cave-sec]')
    if (!els.length || !state.cave) return
    const e = caveEst(), sec = e.cave && e.cave.sec, now = serverNow()
    if (state.cave.sec && !sec) { if (Date.now() - (town.caveSyncAt || 0) > 8000) { town.caveSyncAt = Date.now(); act('sync', {}, { info: true }) } return }   // 推算到已自動出關：跟伺服器同步一次
    els.forEach((el) => {
      const k = el.dataset.caveSec
      if (k === 'bank') el.textContent = Math.round(((e.cave && e.cave.bank) || 0) * 100) + '%'
      if (!sec) return
      if (k === 'dur') el.textContent = R.fmtDur((sec.t - sec.start) / 60000)
      if (k === 'gain') el.textContent = Math.round(sec.gain)
      if (k === 'paid') el.textContent = Math.round(sec.paid + sec.owe)
      if (k === 'left') el.textContent = `最多再 ${R.fmtDur((sec.start + CAVE_SEC_MAX_H * 3600000 - now) / 60000)}`
    })
  }
  function caveSelect(id, list, cur) {
    if (!list.length) return '<span class="xs muted">（沒有）</span>'
    return `<select id="${id}" style="max-width:14em">${list.map((x) => `<option value="${x}" ${x === cur ? 'selected' : ''}>${ITEMS[x].name} × ${state.inventory[x] || 0}</option>`).join('')}</select>`
  }
  function caveFarm() {
    const c = state.cave, now = serverNow(), here = inCave()
    const own = Object.keys(CAVE_CROPS).filter((id) => (state.inventory[id] || 0) > 0 && c.lv >= CAVE_CROPS[id].lv)
    const sel = own.includes(state.caveSeed) ? state.caveSeed : own[0] || ''
    const ready = c.plots.filter((p) => p && now >= cropEnd(p)).length, empty = c.plots.filter((p) => !p).length
    let html = `<div class="card">
      <span class="bold" style="font-size:15px">🌾 靈田</span>
      ${caveNote('買種子（商店）→ 播種 → 等作物長成 → 收成。作物照真實時間生長，下線也會長。')}
      <div class="actions" style="justify-content:flex-start;margin-top:8px;gap:8px;flex-wrap:wrap;align-items:center">
        種子：${caveSelect('caveSeed', own, sel)}
        ${caveBtn(`播種到全部空地（${empty}）`, 'cavePlant', { seed: '@' }, { disabled: !here || !sel || !empty })}
        ${caveBtn(`全部收成（${ready}）`, 'caveHarvest', {}, { disabled: !here || !ready, hi: here && ready })}
      </div></div><ul class="item-list" style="margin-top:10px">`
    for (let i = 0; i < CAVE_LEVELS[CAVE_MAX_LV].plots; i++) {
      const p = c.plots[i]
      let icon = '🟫', main, act = ''
      if (i >= c.plots.length) { icon = '🔒'; main = `<span class="xs muted">擴建到「${CAVE_LEVELS[caveLvFor('plots', i)].name}」開放</span>` }
      else if (!p) { main = '<span class="xs muted">空地</span>'; act = caveBtn('播種', 'cavePlant', { seed: '@', i }, { disabled: !here || !sel }) }
      else {
        const cr = CAVE_CROPS[p.seed], def = ITEMS[cr.crop], end = cropEnd(p)
        icon = now >= end ? itemArt(cr.crop) : '🌱'
        if (now >= end) { main = `<b>${def.name}</b> <span class="xs" style="color:var(--tone-gold)">已成熟，可收成 ${cr.qty[0]}–${cr.qty[1]} 個</span>`; act = caveBtn('收成', 'caveHarvest', { i }, { disabled: !here, hi: here }) }
        else { main = `<b>${def.name}</b> <span class="xs muted">生長中，還要 ${caveTimer(end)}</span>${caveBar((now - p.at) / (end - p.at))}`; act = caveBtn('剷除', 'caveClear', { i }, { disabled: !here }) }
      }
      html += `<li class="item-card"><div class="item-icon">${icon}</div><div class="col" style="flex:1;min-width:0"><span class="xs muted">第 ${i + 1} 塊靈田</span>${main}</div><div class="actions">${act}</div></li>`
    }
    html += '</ul><h3 class="panel-title" style="font-size:12px;margin:14px 0 8px">作物一覽</h3><ul class="item-list">'
    for (const [id, cr] of Object.entries(CAVE_CROPS)) {
      const lock = c.lv < cr.lv
      html += `<li class="item-card" style="${lock ? 'opacity:.55' : ''}"><div class="item-icon">${itemArt(cr.crop)}</div><div class="col" style="flex:1;min-width:0"><span><b>${ITEMS[cr.crop].name}</b> <span class="xs muted">← ${ITEMS[id].name}（持有 ${state.inventory[id] || 0}）</span></span><span class="xs muted">生長 ${R.fmtDur(cr.min)}・收成 ${cr.qty[0]}–${cr.qty[1]} 個${lock ? `・需「${CAVE_LEVELS[cr.lv].name}」` : ''}</span></div></li>`
    }
    return html + '</ul>'
  }
  function caveRanch() {
    const c = state.cave, now = serverNow(), here = inCave()
    const own = Object.keys(CAVE_BEASTS).filter((id) => (state.inventory[id] || 0) > 0 && c.lv >= CAVE_BEASTS[id].lv)
    const sel = own.includes(state.caveCub) ? state.caveCub : own[0] || ''
    const has = c.pens.filter(Boolean), ready = has.filter((p) => p.at && now >= beastEnd(p)).length, hungry = has.filter((p) => !p.at).length
    let html = `<div class="card">
      <span class="bold" style="font-size:15px">🐔 獸欄</span>
      ${caveNote('買幼崽（商店）→ 放進獸欄 → 餵食 → 等牠產出 → 收取，收取後要再餵食才會繼續產出。')}
      <div class="actions" style="justify-content:flex-start;margin-top:8px;gap:8px;flex-wrap:wrap;align-items:center">
        幼崽：${caveSelect('caveCub', own, sel)}
        ${caveBtn('放進空獸欄', 'caveCub', { cub: '@' }, { disabled: !here || !sel || !c.pens.some((p) => !p) })}
        ${caveBtn(`全部餵食（${hungry}）`, 'caveFeed', {}, { disabled: !here || !hungry })}
        ${caveBtn(`全部收取（${ready}）`, 'caveCollect', {}, { disabled: !here || !ready, hi: here && ready })}
      </div></div><ul class="item-list" style="margin-top:10px">`
    for (let i = 0; i < CAVE_LEVELS[CAVE_MAX_LV].pens; i++) {
      const p = c.pens[i]
      let icon = '🪵', main, act = ''
      if (i >= c.pens.length) { icon = '🔒'; main = `<span class="xs muted">擴建到「${CAVE_LEVELS[caveLvFor('pens', i)].name}」開放</span>` }
      else if (!p) { main = '<span class="xs muted">空獸欄</span>'; act = caveBtn('放入', 'caveCub', { cub: '@', i }, { disabled: !here || !sel }) }
      else {
        const b = CAVE_BEASTS[p.cub]
        icon = itemArt(p.cub)
        const feed = Object.entries(b.feed).map(([m, k]) => `${ITEMS[m].name} × ${k}`).join('、')
        if (!p.at) { main = `<b>${b.name}</b> <span class="xs" style="color:var(--tone-danger)">餓了，要餵 ${feed}</span>`; act = caveBtn('餵食', 'caveFeed', { i }, { disabled: !here || Object.entries(b.feed).some(([m, k]) => (state.inventory[m] || 0) < k), hi: here }) }
        else if (now >= beastEnd(p)) { main = `<b>${b.name}</b> <span class="xs" style="color:var(--tone-gold)">產出好了，可以收取</span>`; act = caveBtn('收取', 'caveCollect', { i }, { disabled: !here, hi: here }) }
        else main = `<b>${b.name}</b> <span class="xs muted">產出中，還要 ${caveTimer(beastEnd(p))}</span>${caveBar((now - p.at) / (beastEnd(p) - p.at))}`
        act += caveBtn('放生', 'caveRelease', { i }, { disabled: !here })
      }
      html += `<li class="item-card"><div class="item-icon">${icon}</div><div class="col" style="flex:1;min-width:0"><span class="xs muted">第 ${i + 1} 座獸欄</span>${main}</div><div class="actions" style="gap:6px">${act}</div></li>`
    }
    html += '</ul><h3 class="panel-title" style="font-size:12px;margin:14px 0 8px">靈獸一覽</h3><ul class="item-list">'
    for (const [id, b] of Object.entries(CAVE_BEASTS)) {
      const lock = c.lv < b.lv
      const outs = b.out.map((o) => `${ITEMS[o.item].name} ${o.qty[0] === o.qty[1] ? o.qty[0] : o.qty[0] + '–' + o.qty[1]}${o.p != null ? `（${Math.round(o.p * 100)}%）` : ''}`).join('、')
      html += `<li class="item-card" style="${lock ? 'opacity:.55' : ''}"><div class="item-icon">${itemArt(id)}</div><div class="col" style="flex:1;min-width:0"><span><b>${b.name}</b> <span class="xs muted">← ${ITEMS[id].name}（持有 ${state.inventory[id] || 0}）</span></span><span class="xs muted">每 ${R.fmtDur(b.min)}產出：${outs}</span><span class="xs muted">飼料：${Object.entries(b.feed).map(([m, k]) => `${ITEMS[m].name} × ${k}`).join('、')}${lock ? `・需「${CAVE_LEVELS[b.lv].name}」` : ''}</span></div></li>`
    }
    return html + '</ul>'
  }
  // 每個爐位一行，下面接排程清單
  function furnaceStatus(fac) {
    const F = CAVE_FACS[fac], here = inCave(), now = serverNow(), jobs = caveJobs(fac), queue = caveQueue(fac)
    const row = (tag, icon, main, btn = '') => `<li class="furnaceRow"><span class="furnaceTag xs muted">${tag}</span><span class="furnaceIcon">${icon}</span><div class="furnaceMain">${main}</div>${btn}</li>`
    const title = (j, r) => `<b>${esc(ITEMS[r.item].name)}</b> × ${j.n} 份${j.aura ? ' ' + esc(ITEMS[j.aura].name) : ''}`
    const unknown = (j, r) => !ITEMS[r?.item] || (j.aura && !ITEMS[j.aura])
    let html = '<ul class="furnaceList">'
    for (let i = 0; i < Math.max(jobs.length, caveSlotsAt(CAVE_MAX_LV)); i++) {
      const tag = `爐位 ${i + 1}`, job = jobs[i]
      if (i >= jobs.length) { html += row(tag, '🔒', `<span class="xs muted">洞府擴建到 ${caveSlotLv(i)} 級開放</span>`); continue }
      if (!job) { html += row(tag, F.icon, '<span class="xs muted">爐火未起</span>'); continue }
      const r = R.caveRecipe(fac, job.r), done = now >= job.end
      if (unknown(job, r)) { html += row(tag, F.icon, '未知道具，請重新整理'); continue }
      const status = done ? ' <span class="xs" style="color:var(--tone-gold)">出爐中…</span>'
        : ` <span class="xs muted">${F.verb}中，還要 ${caveTimer(job.end)}</span><div data-cave-bar="${job.at},${job.end}">${caveBar((now - job.at) / (job.end - job.at))}</div>`
      const btn = !done ? caveBtn('熄爐', 'caveCancel', { fac, slot: i, end: job.end }, { disabled: !here })
        : caveOverdue(job) ? caveBtn('收取', 'caveClaim', { fac, slot: i }, { disabled: !here, hi: here }) : ''
      html += row(tag, itemArt(r.item), title(job, r) + status, btn)
    }
    html += `</ul><div class="xs muted furnaceHead">排程 ${queue.length} / ${R.CAVE_QUEUE_MAX || 0}</div>`
    if (!queue.length) return html + '<p class="xs muted">排程空著，開爐時爐位滿了會自動排入</p>'
    return html + '<ul class="furnaceList">' + queue.map((q, i) => {
      const r = R.caveRecipe(fac, q.r)
      if (unknown(q, r)) return row(`第 ${i + 1} 順位`, F.icon, '未知道具，請重新整理')
      return row(`第 ${i + 1} 順位`, itemArt(r.item), `${title(q, r)} <span class="xs muted">約 ${R.fmtDur(q.ms / 60000)}</span>`, caveBtn('取消', 'caveDequeue', { fac, i, r: q.r, n: q.n }, { disabled: !here }))
    }).join('') + '</ul>'
  }
  function caveFac(fac) {
    const c = state.cave, F = CAVE_FACS[fac], here = inCave()
    const free = caveJobs(fac).some((j) => !j), full = !free && caveQueue(fac).length >= (R.CAVE_QUEUE_MAX || 0)
    const descs = { dan: '以靈田作物、獸欄產物與妖獸材料煉製丹藥。', qi: '精煉煉器材料，或煉製通用裝備（不需宗門）。精煉必定成功；其他配方失敗會損失該份的材料、靈髓與靈石。', fu: '以符紙、硃砂畫符，煉成可在戰鬥中使用的符籙。' }
    let html = `<div class="card"><span class="bold" style="font-size:15px">${F.icon} ${F.name}</span> <span class="lifeLevel">${lifeProgress(fac)}</span>${caveNote(descs[fac] + '開爐後離開洞府、下線都會照常煉製；煉好自動收進背包並接續排程，成功與否在出爐時決定。熄爐或取消排程會退回全部材料與靈石。')}`
    html += '<div id="furnaceStatus">' + furnaceStatus(fac) + '</div>'
    html += '</div>'
    const card = (r) => {
      const batch = r.refine ? 'refine' : 'normal'
      const n = craftUI.batch[batch]
      const choice = craftAura(r, 'cave-' + r.id, n)
      const craftTime = count => R.fmtDur(R.caveMs(state, r, count) / 60000)
      const duration = craftTime(n)
      const rate = r.refine ? '每份 ' + craftTime(1) + '・成功率 ' + lifePercent(R.caveRate(state, r)) + '%・額外多得 ' + lifePercent(R.craftLevels(state, r) * .02 + (fac === 'qi' ? 0 : R.fateLv(state, fac + 'C') * R.FATE[fac + 'C'].per)) + '%'
        : '成功率 ' + lifePercent(R.caveRate(state, r)) + '%'
      const def = ITEMS[r.item], lock = c.lv < r.lv
      const okMats = Object.entries(r.mats).every(([m, k]) => (state.inventory[m] || 0) >= k * n), stones = (r.stones || 0) * n
      const jobLock = r.job > (state.life?.[fac]?.lv || 1)
      // 名稱旁列出所有未達的等級需求，離開洞府時也能看到。
      const jobNeed = jobLock ? `需${R.LIFE[fac].name} ${r.job} 級` : ''
      const caveNeed = lock ? `需「${CAVE_LEVELS[r.lv].name}」` : ''
      const badge = [jobNeed, caveNeed].filter(Boolean).join('・')
      const reason = !here ? '需回洞府' : jobNeed || caveNeed ||
        (full ? '爐位與排程都滿了' : !okMats || !choice.enough ? '材料不足' : state.stones < stones ? '靈石不足' : '')
      const fx = r.refine ? refineUse(r.item) : def.type === 'tool' ? `需煉器 ${r.job || 1} 級` : def.equip ? equipText(r.item) : itemEffectText(r.item)
      return `<li class="item-card" id="recipe-${esc(r.id)}"><div class="item-icon">${itemArt(r.item)}</div><div class="col" style="flex:1;min-width:0">
        <div class="row" style="align-items:baseline;flex-wrap:wrap"><span class="bold">${esc(def.name)}${r.qty > 1 ? ` × ${r.qty}` : ''}</span>
          ${badge ? `<span style="color:#9b432e;font-size:12px;background:#fbe9dc;padding:1px 5px;border-radius:4px">${esc(badge)}</span>` : ''}
          <span class="xs muted">${craftStock(r.item)}</span></div>
        <span class="xs" style="color:${rarityColor(def.rarity)}">${def.rarity}${fx ? `<span class="muted">・${fx}</span>` : ''}</span>
        <p style="margin-top:4px;line-height:1.8">${caveMats(r.mats, n, fac)}${stones ? `　<span class="xs num" style="color:${state.stones >= stones ? 'var(--accent)' : 'var(--destructive)'}">💎 靈石 ${stones.toLocaleString()}</span>` : ''}</p>
        <p class="xs muted">${n} 份約 ${duration}・${rate}</p>
        <div class="actions" style="justify-content:flex-start;margin-top:4px">${craftAmounts(r,batch,n,choice)}${choice.html}${caveBtn(reason || `${free ? '開爐' : '排入排程'} × ${n}`, 'caveCraft', { fac, r: r.id, n, aura: choice.aura }, { disabled: !!reason })}</div></div></li>`
    }
    const groups = recipeGroups(fac)
    const selected = craftUI.groups[fac] || groups[0]?.[0]
    if (groups.length > 1) html += '<div class="craftControls craftGroups">' + groups.map(([name]) =>
      '<button class="small-btn" data-craft-group="' + name + '" aria-pressed="' + (name === selected) + '">' + name + '</button>').join('') + '</div>'
    for (const [label, rows] of groups) {
      if (label !== selected) continue
      const gear = label === '裝備'
      const names = fac !== 'qi' ? null : label === '工具' ? { herb:'藥鋤', mine:'礦鎬', wood:'斧', skin:'剝皮刀' }
        : label === '精煉' ? { ingot:'錠', plank:'木板', leather:'皮革' } : null
      const sub = names && (craftUI.sub[label] || Object.keys(names)[0])
      if (names) html += '<div class="craftControls lifeTabs">' + Object.entries(names).map(([key, name]) =>
        '<button class="small-btn" data-sub-group="' + label + '" data-sub="' + key + '" aria-pressed="' + (key === sub) + '">' + name + '</button>').join('') + '</div>'
      const visible = names ? rows.filter(r => (R.REFINE[r.item] || R.TOOLS[r.item]).kind === sub) : gear ? rows.filter(r => ITEMS[r.item].equip.req === craftRealm('cave')) : rows
      html += '<h3 class="panel-title craftHeading">' + label + '</h3>' + (gear ? realmButtons('cave') : '') +
        '<ul class="item-list">' + visible.map(card).join('') + '</ul>'
    }
    return html
  }
  function caveShopHtml() {
    let html = `<div class="card"><span class="bold" style="font-size:15px">🛒 洞府管事的貨架</span>${caveNote('種子、靈獸幼崽與畫符材料。到哪裡都能買，買好再回洞府種植、飼養。')}<p class="xs" style="margin-top:6px">靈石：<b class="num" style="color:var(--accent)">${state.stones.toLocaleString()}</b></p></div><ul class="item-list" style="margin-top:10px">`
    for (const id of CAVE_SHOP) {
      const def = ITEMS[id], price = buyPrice(id)
      const need = CAVE_CROPS[id] ? CAVE_CROPS[id].lv : CAVE_BEASTS[id] ? CAVE_BEASTS[id].lv : 1
      html += `<li class="item-card"><div class="item-icon">${itemArt(id)}</div><div class="col" style="flex:1;min-width:0">
        <div class="row" style="align-items:baseline"><span class="bold">${def.name}</span><span class="xs muted">持有 ${state.inventory[id] || 0}</span></div>
        <span class="xs muted" style="line-height:1.6">${def.desc}${need > state.cave.lv ? `<span style="color:var(--tone-danger)">（你的洞府還不能用）</span>` : ''}</span>
        <div class="actions" style="justify-content:flex-start;margin-top:4px;gap:6px">${[1, 5, 10].map((k) => caveBtn(`買 ${k}（${(price * k).toLocaleString()}）`, 'caveShop', { id, n: k }, { disabled: state.stones < price * k })).join('')}</div></div></li>`
    }
    return html + '</ul>'
  }
  // 【洞府裝飾】買或製作擺設；載入失敗的圖記下來，重畫時不再重複要求
  const caveDecoNoArt = new Set()
  function caveDecoCard(id, d) {
    const own = state.cave.deco?.[id] || 0, max = R.CAVE_DECO_OWN_MAX
    const art = caveDecoNoArt.has(id) ? '' : `<img src="/hd2d/art/cave/obj-${id}.png" alt="" style="max-width:48px;max-height:48px;object-fit:contain" onerror="caveDecoNoArt.add('${id}');this.remove()">`
    let mats = '', btns
    if (d.src === 'shop') {
      btns = [1, 5].map((k) => caveBtn(`買 ${k}（${(d.price * k).toLocaleString()}）`, 'caveDecoBuy', { id, n: k }, { disabled: state.stones < d.price * k || own + k > max })).join('')
    } else {
      const list = Object.entries(d.mats).map(([m, need]) => ({ m, need, have: state.inventory[m] || 0 }))
      const lack = list.some((x) => x.have < x.need)
      mats = `<div class="row" style="flex-wrap:wrap;justify-content:flex-start;gap:4px 12px;margin-top:4px">${list.map(({ m, need, have }) => `<span class="xs num ${have < need ? 'itemShort' : ''}" style="color:${have < need ? 'var(--destructive)' : 'var(--accent)'}">${itemArt(m)} ${esc(ITEMS[m].name)} ${have}/${need}</span>`).join('')}</div>`
      btns = caveBtn('製作', 'caveDecoCraft', { id }, { disabled: !inCave() || lack || own >= max })
    }
    return `<li class="item-card"><div class="item-icon" style="width:56px;height:56px;box-sizing:border-box">${art}</div><div class="col" style="flex:1;min-width:0">
        <div class="row" style="align-items:baseline;flex-wrap:wrap"><span class="bold">${esc(d.name)}</span><span class="xs muted">擁有 ${own}${own >= max ? '（已達上限）' : ''}</span></div>
        <span class="xs muted">${d.w}×${d.h} 格${d.walk ? '・可行走' : ''}</span>${mats}
        <div class="actions" style="justify-content:flex-start;margin-top:4px;gap:6px">${btns}</div></div></li>`
  }
  function caveDecoHtml() {
    const section = (title, src, note = '') => `<h3 class="panel-title" style="font-size:12px;margin:14px 0 8px">${title}</h3>${note}<ul class="item-list">${Object.entries(R.CAVE_DECO).filter(([, d]) => d.src === src).map(([id, d]) => caveDecoCard(id, d)).join('')}</ul>`
    return `<div class="card"><span class="bold" style="font-size:15px">🏮 洞府擺設</span>${caveNote('擺設純屬裝飾，買或做好後放進洞府倉庫，到洞府石碑的「佈置」裡擺放。擁有幾個就能擺幾個，收起來不會消失。')}<p class="xs" style="margin-top:6px">靈石：<b class="num" style="color:var(--accent)">${state.stones.toLocaleString()}</b></p></div>`
      + section('洞府管事的擺設（靈石）', 'shop')
      + section('煉器台製作（材料）', 'craft', inCave() ? '' : '<p class="xs" style="margin:0 0 8px;color:var(--tone-gold)">回洞府才能用煉器台製作</p>')
  }
  async function caveGo() {
    if (town.curMap === 'trib') return tribQuit()
    if (!isOnline()) return addLog('需要登入連線。', 'danger')
    if (town.casting) return
    const r = await api('cave', {})
    if (!r || !r.ok) { addLog((r && r.error) || '無法傳送回洞府。', 'danger'); return }
    applyServerState(r.state)
    caveArrive(r.map, r.x, r.y)
    addLog('掐訣遁回洞府，熟悉的靈氣撲面而來。', 'gold')
    renderNav(); renderInfo()
  }
  function caveArrive(map, x, y) {
    town.map = map; town.curMap = map.id; town.players = {}; town.mobs = {}; town.fx = []; town.inited = true
    if (!inCave() || !map.dummy) clearDummyPanel()
    town.me.x = x; town.me.y = y; town.me.f = 'u'; town.lastSent = ''; town.barSig = ''; town.near = undefined; town.path = null; town.target = null
    town.panelNpc = null
    if (typeof roReset === 'function') roReset()
    town.roMap = town.curMap
    town.big = true; state.nav = 'town'
  }
  // 靈田與獸欄各依佈局順序對應存檔，設施特效以物件中心定位。
  function cavePositions(m) {
    if (!Array.isArray(m.caveLayout)) return m.deco && m.deco.cave
    const plots = [], pens = [], fac = {}
    for (const { t, x, y } of m.caveLayout) {
      const d = R.CAVE_OBJ[t]
      if (!d || !d.fac) continue
      const { w, h } = d
      if (t === 'plot') plots.push({ x, y, w, h })
      else if (t === 'pen') pens.push({ x, y, w, h })
      else fac[d.fac] = { x: x + w / 2, y: y + h / 2 }
    }
    return { plots, pens, fac }
  }
  // 洞府地圖上的動態畫面：作物、靈獸、爐火、閉關光環、設施名牌
  function caveDrawGround(ctx, m) {
    const sp = cavePositions(m), c = state.cave
    if (!sp || !c) return
    const now = serverNow(), t = (town.lastT || 0) / 1000
    ctx.save(); ctx.textAlign = 'center'; ctx.textBaseline = 'middle'
    sp.plots.forEach((r, i) => {
      const X = r.x * TS, Y = r.y * TS, Wd = r.w * TS, Ht = r.h * TS
      if (i >= c.plots.length) { ctx.fillStyle = 'rgba(20,14,8,.55)'; ctx.fillRect(X, Y, Wd, Ht); ctx.font = '18px sans-serif'; ctx.fillText('🔒', X + Wd / 2, Y + Ht / 2); return }
      const p = c.plots[i]; if (!p) return
      const cr = CAVE_CROPS[p.seed]; if (!cr) return
      const f = Math.min(1, (now - p.at) / (cr.min * 60000)), ripe = f >= 1
      for (let ty = 0; ty < r.h; ty++) for (let tx = 0; tx < r.w; tx++) {
        const cx = X + tx * TS + TS / 2, cy = Y + ty * TS + TS / 2 + 4, sway = Math.sin(t * 2 + tx + ty * 2) * 1.5
        if (ripe) { drawItem(ctx, cr.crop, cx + sway, cy - 4, 22) }
        else {
          const h = 4 + f * 14
          ctx.strokeStyle = '#3f8a2e'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(cx, cy + 6); ctx.quadraticCurveTo(cx + sway, cy + 6 - h / 2, cx + sway, cy + 6 - h); ctx.stroke()
          ctx.fillStyle = f < 0.4 ? '#7ccf4f' : '#58b23a'
          ctx.beginPath(); ctx.ellipse(cx + sway - 4, cy + 6 - h * 0.7, 2 + f * 3, 1.5 + f * 1.5, -0.5, 0, 7); ctx.fill()
          ctx.beginPath(); ctx.ellipse(cx + sway + 4, cy + 6 - h * 0.55, 2 + f * 3, 1.5 + f * 1.5, 0.5, 0, 7); ctx.fill()
        }
      }
      if (ripe) { ctx.strokeStyle = `rgba(255,215,110,${0.55 + 0.4 * Math.sin(t * 4)})`; ctx.lineWidth = 3; ctx.strokeRect(X + 2, Y + 2, Wd - 4, Ht - 4); ctx.font = '16px sans-serif'; ctx.fillText('✨', X + Wd - 8, Y + 4 + Math.sin(t * 4) * 2) }
    })
    sp.pens.forEach((r, i) => {
      const X = r.x * TS, Y = r.y * TS, Wd = r.w * TS, Ht = r.h * TS
      if (i >= c.pens.length) { ctx.fillStyle = 'rgba(20,14,8,.5)'; ctx.fillRect(X, Y, Wd, Ht); ctx.font = '18px sans-serif'; ctx.fillText('🔒', X + Wd / 2, Y + Ht / 2); return }
      const p = c.pens[i]; if (!p) return
      const b = CAVE_BEASTS[p.cub]; if (!b) return
      const walk = Math.sin(t * 0.6 + i) * (Wd / 2 - 22), bob = Math.abs(Math.sin(t * 3 + i)) * 3
      const bx = X + Wd / 2 + walk, by = Y + Ht / 2 + 4 - bob
      ctx.save(); ctx.translate(bx, by); if (Math.cos(t * 0.6 + i) > 0) ctx.scale(-1, 1); drawItem(ctx, p.cub, 0, 0, 26); ctx.restore()
      const ready = p.at && now >= beastEnd(p)
      const bubble = !p.at ? '🍽️' : ready ? '✨' : ''
      if (bubble) { ctx.font = '15px sans-serif'; ctx.fillText(bubble, bx + 14, by - 20 + Math.sin(t * 4) * 2) }
      if (p.at && !ready) { const f = (now - p.at) / (beastEnd(p) - p.at); ctx.fillStyle = 'rgba(0,0,0,.45)'; ctx.fillRect(X + 8, Y + Ht - 8, Wd - 16, 4); ctx.fillStyle = '#8fd46a'; ctx.fillRect(X + 8, Y + Ht - 8, (Wd - 16) * f, 4) }
      if (ready) { ctx.strokeStyle = `rgba(255,215,110,${0.5 + 0.4 * Math.sin(t * 4)})`; ctx.lineWidth = 2; ctx.strokeRect(X + 2, Y + 2, Wd - 4, Ht - 4) }
    })
    ctx.restore()
  }
  function caveDrawTop(ctx, m) {
    const sp = cavePositions(m), c = state.cave
    if (!sp) return
    const now = serverNow(), t = (town.lastT || 0) / 1000
    ctx.save(); ctx.textAlign = 'center'; ctx.textBaseline = 'middle'
    if (c) for (const f of Object.keys(CAVE_FACS)) {
      const jobs = caveJobs(f).filter(Boolean), q = sp.fac[f]; if (!jobs.length || !q) continue
      const x = q.x * TS, y = q.y * TS
      if (jobs.every((j) => now >= j.end)) { ctx.font = '18px sans-serif'; ctx.fillText('✨', x + 18, y - 26 + Math.sin(t * 4) * 3) }
      else for (let k = 0; k < 4; k++) {   // 爐煙
        const u = ((t * 0.5 + k / 4) % 1), r = 4 + u * 10
        ctx.fillStyle = `rgba(235,235,240,${0.45 * (1 - u)})`; ctx.beginPath(); ctx.arc(x + Math.sin(u * 6 + k) * 6, y - 30 - u * 46, r, 0, 7); ctx.fill()
      }
    }
    if (c && c.sec && sp.fac.sec) {   // 閉關：蒲團上的聚靈光環
      const x = sp.fac.sec.x * TS, y = sp.fac.sec.y * TS
      for (let k = 0; k < 3; k++) {
        const u = ((t * 0.4 + k / 3) % 1)
        ctx.strokeStyle = `rgba(255,220,130,${0.7 * (1 - u)})`; ctx.lineWidth = 2; ctx.beginPath(); ctx.ellipse(x, y + 6, 10 + u * 40, (10 + u * 40) * 0.45, 0, 0, 7); ctx.stroke()
      }
      for (let k = 0; k < 6; k++) { const a = t * 1.3 + k * 1.05, rr = 26 + Math.sin(t * 2 + k) * 6; ctx.fillStyle = 'rgba(190,240,255,.85)'; ctx.fillRect(x + Math.cos(a) * rr - 1.5, y - 14 + Math.sin(a) * rr * 0.5 - 1.5, 3, 3) }
    }
    for (const n of m.npcs) {   // 設施名牌
      if (!n.obj) continue
      const x = n.x * TS, y = n.y * TS - 46, near = town.near === n
      tagDraw(ctx, tagImage(n.name, near ? 'gold' : 'wood', 12, 14, 18, true), x, y + 1)
    }
    ctx.restore()
  }
  // 收到新的伺服器狀態後呼叫：爐位或排程有變（自動收取、接續排程）就立刻重畫
  function caveSyncView() {
    if (craftUI.jobSig !== undefined && infoView() === 'cave' && craftUI.jobSig !== caveJobSig()) caveRepaint()
  }
  // 正在輸入份數或開著選單時只換爐火區與開爐按鈕，避免手機鍵盤收起；其他情況整頁重畫
  function caveRepaint(keepInput = false) {
    const active = document.activeElement
    if (!keepInput && !($('infoBody').contains(active) && active.matches('[data-batch],[data-craft-aura],#caveSeed,#caveCub'))) return renderInfo()
    const status = $('furnaceStatus')
    if (!status) return
    craftUI.jobSig = caveJobSig()
    const fresh = document.createElement('template')
    fresh.innerHTML = caveFac(state.caveTab)
    I18N.apply(fresh.content)   // 畫面上的內容已翻譯，要先翻譯再比較
    status.innerHTML = fresh.content.querySelector('#furnaceStatus').innerHTML
    for (const next of fresh.content.querySelectorAll('[data-cave-act="caveCraft"]')) {
      const old = $(next.closest('li').id)?.querySelector('[data-cave-act="caveCraft"]')
      if (old && old.outerHTML !== next.outerHTML) old.replaceWith(next)
    }
  }
  // 倒數歸零時重畫洞府面板（作物熟了、爐火好了）
  function updateCaveTimers(fromPush = false) {
    caveSecTick()
    const els = document.querySelectorAll('[data-cave-until]')
    let done = false
    els.forEach((el) => { const left = Number(el.dataset.caveUntil) - serverNow(); if (left <= 0) done = true; else el.textContent = fmtCd(left) })
    document.querySelectorAll('[data-cave-bar]').forEach((el) => {
      const [at, end] = el.dataset.caveBar.split(',').map(Number)
      el.querySelector('.mini-track > div').style.width = Math.max(2, Math.min(100, (serverNow() - at) / (end - at) * 100)) + '%'
    })
    if (fromPush) return caveRepaint(true)
    if (done && infoView() === 'cave') caveRepaint()
    else caveSyncView()
  }
  setInterval(updateCaveTimers, 1000)


// 各功能面板：角色、功法、背包、靈寵、交易所、宗門
  function renderNav() {
    $('nav').innerHTML = NAV.filter((n) => !n.gm || state.isGM).map((n) => `
      <li><button type="button" data-nav="${n.id}" title="${(NAV_HELP[n.id] || '').replace(/"/g, '&quot;')}" ${n.id === state.nav ? 'aria-current="page"' : ''}>${n.icon}${n.label}</button></li>`).join('')
  }

  // 目前右側面板顯示哪一頁：主城全螢幕時，跟 NPC 交談會在地圖旁開啟對應面板（state.townPanel）
  function infoView() { return (state.nav === 'town' && state.townPanel) || state.nav }
  let switchingLook = false
  function drawLookPreview() {
    const cv = $('characterLookCv')
    if (!cv) return
    drawLookFrame(cv, state.look, state.look25)
    drawHudPortrait()
    const menu = $('lookChoices')
    if (!menu || menu.hidden) return
    const base = state.look.slice(0, 6)
    for (const card of menu.querySelectorAll('[data-look-skin], [data-look25]')) {
      const v25 = card.hasAttribute('data-look25')
      drawLookFrame(card.querySelector('canvas'), base + (v25 ? '1' : Number(card.dataset.lookSkin) || ''), v25)
    }
  }
  function drawLookFrame(cv, look, v25) {
    const hd = net.hero25 && v25 && Looks.hd25(look, true)
    if (hd) {
      cv.width = 96
      cv.height = 144
      Object.assign(cv.style, { width: '48px', height: '72px', imageRendering: 'auto' })
      const ctx = cv.getContext('2d')
      ctx.imageSmoothingEnabled = true
      ctx.drawImage(hd.image, 16 * hd.cw, 0, hd.cw, hd.ch, 0, 0, cv.width, cv.height)
      return
    }
    if (cv.width === 96) {
      cv.width = 48
      cv.height = 72
      Object.assign(cv.style, { width: '', height: '', imageRendering: '' })
    }
    const sh = Looks.sheet(look)
    if (!sh) return
    const { w, h } = Looks.cell(sh), ctx = cv.getContext('2d')
    ctx.imageSmoothingEnabled = false
    ctx.clearRect(0, 0, cv.width, cv.height)
    ctx.drawImage(sh, 4 * w, 0, w, h, (cv.width - w) / 2, cv.height - h, w, h)
  }
  document.addEventListener('lookLoaded', drawLookPreview)

  function renderCharacterLook() {
    const lk = state.look || '', o = Looks.parse(lk), skins = lk && Looks.SKINS
    const trial = skins && net.hero25 && lk.startsWith('m')
    const wearing25 = !!(trial && o.n === 1 && state.look25)
    const choices = trial ? skins.flatMap(s => s.n === 1
      ? [s, { n: 1, name: '雲逸 2.5D', v25: true }] : [s]) : skins
    const selected = choices && choices.find(s => s.n === o.n && !!s.v25 === wearing25)
    const current = selected?.name ?? (o.n ? Looks.heroName(o.g) : '自訂造型')
    const label = !lk ? '創建人物造型' : skins ? '更換造型' : o.n ? '換回自訂造型' : `換上『${Looks.heroName(o.g)}』造型`
    return `<section id="characterLook" style="margin-bottom:12px"><b>人物造型</b>
      <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap">
        ${lk ? '<canvas id="characterLookCv" width="48" height="72"></canvas>' : ''}
        <div style="max-width:100%">
          ${lk ? `<div>${current}</div>` : ''}
          <button type="button" class="small-btn" id="changeLook" style="max-width:100%;white-space:normal" ${skins ? 'aria-controls="lookChoices" aria-expanded="false"' : ''} ${switchingLook ? 'disabled' : ''}>${label}</button>
        </div>
      </div>
      ${choices ? `<div id="lookChoices" class="card" hidden>${choices.map(s => `
        <button type="button" ${s.v25 ? 'data-look25' : 'data-look-skin'}="${s.n}" ${s === selected ? 'aria-current="true" disabled' : ''}>
          <canvas width="48" height="72" aria-hidden="true"></canvas>
          <span>${s.name}</span>${s === selected ? '<b>穿著中</b>' : ''}
        </button>`).join('')}</div>` : ''}
      </section><div id="characterDetails"></div>`
  }
  const lifeOrigin = kind => kind === 'skin' ? '妖獸剝皮' : kind === 'wood' ? '伐木' : '野外採集'
  function lifeSource(id) {
    const node = R.LIFE_NODES[id]
    if (!node) return ''
    return `<p class="lifeLevel">來源：第 ${node.ring} 圈${lifeOrigin(node.kind)}（${R.LIFE[node.kind].name} ${node.lv} 級）</p>`
  }

  function lifeProgress(kind) {
    const { lv, xp } = state.life?.[kind] || { lv: 1, xp: 0 }
    return `${R.LIFE[kind].name} ${lv} 級・${lv >= R.LIFE_MAX ? '已滿級' : '熟練度 ' + xp + '／' + R.lifeNeed(lv, kind)}`
  }

  const lifePercent = value => Math.round(value * 10000) / 100
  function lifeBonus(kind, lv) {
    const recipe = R.CAVE_RECIPES[kind]?.find(r => !r.refine)
    if (recipe) {
      // 排除洞府加成與配方成功率上限，只比較職業差異。
      const base = { ...recipe, rate: 0 }
      const current = { fate: state.fate, life: { [kind]: { lv } } }
      const rate = R.caveRate(current, base) - R.caveRate({}, base)
      const time = 1 - R.caveMs(current, base) / R.caveMs({}, base)
      return `成功率 +${lifePercent(rate)}%・時間 −${lifePercent(time)}%`
    }
    const id = kind + 'B'
    const chance = Math.min(.18, (lv - 1) * .02) + R.fateLv(state, id) * R.FATE[id].per
    return `多採一份機率 ${lifePercent(chance)}%`
  }

  function toolButton(id, label, repair = false) {
    return `<button type="button" class="small-btn" data-tool="${id}" data-tool-action="${repair ? 'toolRepair' : 'toolAdd'}">${label}</button>`
  }

  function bagToolAction(id) {
    const tool = R.TOOLS[id]
    if (!tool) return ''
    const left = R.cleanTools(state.tools)[tool.kind][id]
    if (left === 0) return toolButton(id, '更換')
    return left != null ? '工具袋已有此款' : toolButton(id, '放入工具袋')
  }

  // 分別記住各採集技能的展開狀態，面板重繪後仍可接續查看。
  const expandedTools = new Set()
  document.addEventListener('toggle', e => {
    const kind = e.target.dataset?.extraTools
    if (!kind || !e.target.isConnected) return
    if (e.target.open) expandedTools.add(kind)
    else expandedTools.delete(kind)
  }, true)

  function renderToolBag(kind, s) {
    const visible = [], extra = []
    for (const { id, tier, dur } of Object.values(R.TOOLS)) {
      if (R.TOOLS[id].kind !== kind) continue
      const left = s.tools[kind][id], owned = left != null
      const low = owned && left < dur * 0.2
      const source = tier === 1 ? '交易所購買' : '洞府煉器台製作'
      const action = owned
        ? left < dur ? toolButton(id, `修理（${R.toolRepairCost(s, id)} 靈石）`, true) : ''
        : state.inventory[id] > 0 ? toolButton(id, '放入') : ''
      const replace = left === 0 && state.inventory[id] > 0 ? toolButton(id, '更換') : ''
      // 一階與背包可直接放入的工具保持可見。
      const group = tier > 1 && !owned && !action ? extra : visible
      group.push(`<div class="lifeRow toolRow"><div class="lifeItem ${owned ? '' : 'missing'}">
        ${itemArt(id)}<div>${tier} 階・${ITEMS[id].name}
        <div class="${low ? 'toolLow' : ''}">耐久 ${owned ? left : '—'}／${dur} ${owned ? left === 0 ? '已損壞' : '' : source}
        <span class="lifeTrack"><span style="width:${(left || 0) * 100 / dur}%"></span></span></div>
      </div></div>${replace}${action}</div>`)
    }
    if (extra.length) visible.push(`<details class="extraTools" data-extra-tools="${kind}" ${expandedTools.has(kind) ? 'open' : ''}>
      <summary>其餘 ${extra.length} 階工具</summary>${extra.join('')}</details>`)
    const rows = visible.join('')
    return `<h3 class="panel-title">工具袋</h3>${rows}<p>優良、稀有、極品靈韻採集點會額外給予對應品質的靈髓。</p>`
  }

  // 保留選取節點，讓推播重繪時仍可查看；確認只適用於同一筆花費。
  const lifeUI = { tab: 'jobs', node: null, confirm: null }
  function fateBoard(s, { left, total, used }) {
    const cost = used * 200
    const reset = lifeUI.confirm === cost ? '確認重置（' + cost + ' 靈石）' : '重置'
    const head = `<div class="fateHead">可用點數 ${left}／已得 ${total}
      <button class="small-btn" data-reset-fate ${used ? '' : 'disabled'}>${reset}</button></div>`
    return head + Object.entries(R.LIFE).map(([kind, job]) => {
      let detail = ''
      const nodes = Object.entries(R.FATE).filter(([, n]) => n.kind === kind).map(([id, n]) => {
        const lv = R.fateLv(s, id), full = lv === n.max, open = lifeUI.node === id
        const locked = n.need && R.fateLv(s, n.need.id) < n.need.lv
        let reason = ''
        try { R.fateCheck(s, id) } catch (e) { reason = e.message }
        if (open) {
          const effect = level => (n.type === 'speed' ? '−' : '+') + lifePercent(n.per * level) + '%'
          detail = `<div class="fateDetail">${n.desc}<br>目前 ${effect(lv)}${full ? '' : ' → 下一級 ' + effect(lv + 1)}
            <button class="small-btn" data-up-fate="${id}" ${reason ? 'disabled' : ''}>提升（1 點）</button>
            ${esc(reason)}</div>`
        }
        const style = full ? 'lifeGold' : locked ? 'fateLocked' : reason ? '' : 'fateReady'
        return `<button class="small-btn ${style}" data-node-fate="${id}" aria-expanded="${open}">${n.name}<br>${lv}/${n.max}</button>`
      }).join('')
      return `<section class="card fateRow"><b>${job.icon} ${job.name}<br>${s.life[kind].lv} 級</b>
        <div class="fateNodes">${nodes}</div>${detail}</section>`
    }).join('')
  }

  function renderLife() {
    const s = { life: R.cleanLife(state.life), fate: state.fate }
    const points = R.fatePoints(s), board = lifeUI.tab === 'board'
    const tabs = `<div class="craftControls lifeTabs">
      <button class="small-btn" data-life-tab="jobs" aria-pressed="${!board}">職業</button>
      <button class="small-btn ${points.left ? 'lifeGold' : ''}" data-life-tab="board" aria-pressed="${board}">命運之板${points.left ? '（' + points.left + '）' : ''}</button></div>`
    return tabs + (board ? fateBoard(s, points) : lifeJobs(s.life))
  }

  function lifeJobs(life) {
    return Object.entries(R.LIFE).map(([kind, job]) => {
      const { lv, xp } = life[kind], open = state.lifeOpen === kind
      const width = lv >= R.LIFE_MAX ? 100 : xp * 100 / R.lifeNeed(lv, kind)
      const recipes = R.CAVE_RECIPES[kind]
      let detail = ''
      if (open) {
        const rows = recipes || Object.values(R.LIFE_NODES).filter(n => n.kind === kind)
        const s = { tools: R.cleanTools(state.tools) }
        const row = r => {
          const need = recipes ? r.job || 1 : r.lv
          const where = recipes ? '' : `第 ${r.ring} 圈${lifeOrigin(kind)}・${REALMS[r.ring - 1]}期 `
          const tool = recipes ? null : R.toolFor(s, r.id)
          const usage = recipes ? '' : tool ? `使用${ITEMS[tool].name}` : `缺可用的${ITEMS[R.toolId(kind, r.ring)].name}或更高階工具，請放入或修理`
          return `<div class="lifeRow ${lv < need ? 'locked' : ''}"><span class="lifeItem">${itemArt(r.item)} ${ITEMS[r.item].name}</span><span>${where}需${job.name} ${need} 級${usage ? `<br>${usage}` : ''}</span></div>`
        }
        detail = recipes ? recipeGroups(kind).map(([label, list]) => {
          const key = kind + label
          return '<details data-recipe-group="' + esc(key) + '"' + (craftUI.expanded.has(key) ? ' open' : '') + '><summary>' + esc(label) + '（' + list.length + '）</summary>' + list.map(row).join('') + '</details>'
        }).join('') : renderToolBag(kind, s) + rows.map(row).join('')
        if (kind === 'skin') detail = '<p>打倒野外妖獸後，60 秒內剝取遺骸</p>' + detail
        if (recipes) detail = `<p>${state.cave ? '到洞府煉製' : '請找主城洞府管事購置洞府'}</p>` + detail
      }
      return `<section class="card lifeCard"><button type="button" data-life="${kind}" aria-expanded="${open}">
        <b>${job.icon} ${lifeProgress(kind)} ${open ? '▴' : '▾'}</b>
        <span class="lifeTrack"><span style="width:${width}%"></span></span>
        ${lifeBonus(kind, lv)}</button>${detail}</section>`
    }).join('')
  }

  /* ---------- 【休閒模式】角色頁的開關區塊 ----------
   * 規則與冷卻以伺服器為準（act setCasual），這裡只負責顯示與確認。 */
  let casualBusy = false
  // 按鈕目前的文字與可否按下；冷卻優先於地點，免得玩家白跑一趟主城
  function casualButton() {
    const on = R.casualOn(state), left = R.casualCdLeft(state, serverNow())
    if (left > 0) return { text: `${Math.ceil(left / 3600000)} 小時後可再切換`, off: true }
    if (town.curMap !== 'town') return { text: '請回主城切換', off: true }
    return { text: on ? '關閉休閒模式' : '開啟休閒模式', off: casualBusy }
  }
  const casualEffect = () => `死亡只扣 ${Math.round(10 * R.CASUAL.deathMul)}% 修為（一般 10%），但打怪與閉關修為 -${Math.round((1 - R.CASUAL.xpMul) * 100)}%`
  function renderCasual() {
    const on = R.casualOn(state), b = casualButton()
    return `<section id="casualCard" class="card">
      <div class="casualHead"><b>🍵 休閒模式</b><span id="casualState">目前：${on ? '開' : '關'}</span></div>
      <p>${casualEffect()}。只能在主城切換，每 24 小時一次。</p>
      <button type="button" class="small-btn" id="casualToggle" ${b.off ? 'disabled' : ''}>${b.text}</button>
    </section>`
  }
  // 換地圖或冷卻倒數時面板不會重繪，所以每秒只更新這個區塊的文字與按鈕
  function casualRefresh() {
    const btn = $('casualToggle')
    if (!btn) return
    const b = casualButton(), text = I18N.t(b.text), label = I18N.t(`目前：${R.casualOn(state) ? '開' : '關'}`)
    if (btn.textContent !== text) btn.textContent = text
    if (btn.disabled !== b.off) btn.disabled = b.off
    if ($('casualState').textContent !== label) $('casualState').textContent = label
  }
  setInterval(casualRefresh, 1000)
  async function casualToggle() {
    if (casualBusy || casualButton().off) return
    const on = !R.casualOn(state)
    casualBusy = true
    try {
      const effect = on ? `開啟後，${casualEffect()}。` : '關閉後，死亡懲罰與修為獲得恢復正常。'
      if (!await panelConfirm(`確定要${on ? '開啟' : '關閉'}休閒模式嗎？\n${effect}\n切換後 24 小時內不能再切換。`)) return
      await act('setCasual', { on })
    } finally {
      casualBusy = false
      casualRefresh()
    }
  }
  $('infoBody').addEventListener('click', e => { if (e.target.closest('#casualToggle')) casualToggle() })

  function renderInfo() {
    if (state.nav === 'auction') {
      state.nav = 'town'
      state.townPanel = 'auction'
      renderNav()
    }
    storyUI.visit()
    syncSectWar()
    syncSectBuild()
    auctionUI.sync(infoView() === 'auction')
    if (infoView() === 'auction') return
    const view = infoView()
    const body = $('infoBody')
    $('info-title').textContent = NAV.find((n) => n.id === view).label
    // 重繪前記住輸入框內容與焦點，避免被每次更新清掉
    const keep = {}
    for (const id of ['exchangeAmount', 'chatInput', 'gmTarget', 'gmStones', 'gmItem', 'gmQty', 'gmMsg', 'reportType', 'reportText', 'gmChatQ', 'gmMuteTarget', 'gmMuteMin', 'gmPwTarget', 'gmPwNew', 'gmRnQ', 'pwOld', 'pwNew', 'pwNew2', 'partyName', 'partyText', 'caveSeed', 'caveCub']) { const el = $(id); if (el) keep[id] = el.value }
    const active = document.activeElement
    const focusId = active?.id
    // 份數可能由多張卡共用，洞府用配方編號，工坊用煉製按鈕的物品編號定位。
    const card = body.contains(active) && active.matches('[data-batch],[data-craft-aura]') ? active.closest('li') : null
    const forge = card?.querySelector('[data-forge]')?.dataset.forge
    let html = ''
    switch (view) {
      case 'character':
        html = `<p class="card">善惡值　${state.karma ?? 0}　${esc(R.karmaText?.(state.karma ?? 0) || '')}</p>${renderCasual()}<dl>` +ATTRIBUTES.map((a) => `
          <div class="attr">
            <div class="attr-head"><dt>${a.label}</dt><dd>${a.value + statPts(a.stat)}${statPts(a.stat) ? ` <span class="xs" style="color:var(--accent)">(+${statPts(a.stat)})</span>` : ''}</dd></div>
            <div class="mini-track" aria-hidden="true"><div style="width:${Math.min(100, a.value + statPts(a.stat))}%"></div></div>
            <p class="xs muted">${a.hint}${statPts(a.stat) ? `　丹藥加成：${STAT_META[a.stat].fx(statPts(a.stat))}` : ''}（丹藥已提升 ${statPts(a.stat)} / ${STAT_CAP}）</p>
          </div>`).join('') + '</dl>' + renderStatus() + renderChangePw()
        break
      case 'town':
        html = '<div id="townHost"></div>'
        break
      case 'techniques':
        html = renderTechniques()
        break
      case 'bag':
        html = renderBag()
        break
      case 'pets':
        html = renderPets()
        break
      case 'realm':
        html = renderRealm()
        break
      case 'market':
        html = renderMarket()
        break

      case 'world':
        html = renderWorld()
        break
      case 'tower':   // 【試煉塔】
        html = renderTower()
        break
      case 'codex':
        html = renderCodex()
        break
      case 'life':
        html = renderLife()
        break
      case 'cave':   // 【洞府】
        html = renderCave()
        break
      case 'boss':
        html = renderBoss()
        break
      case 'sect':
        html = renderSect()
        break
      case 'party':   // 【組隊】
        html = renderParty()
        break
      case 'report':
        html = renderReport()
        break
      case 'gm':
        html = renderGM()
        break
    }
    if (view === 'character') {
      // 同一造型只更新屬性，保留畫布與按鈕焦點
      const lookKey = JSON.stringify([state.look, !!state.look25, !!net.hero25])
      if (!$('characterLook') || $('characterLook').dataset.look !== lookKey) {
        $('infoBody').innerHTML = renderCharacterLook()
        $('characterLook').dataset.look = lookKey
        drawLookPreview()
      }
      $('characterDetails').innerHTML = html
    } else if (view === 'pets') updatePetPanel(body, html)
    else body.innerHTML = html
    if (view === 'market') refreshShop()
    for (const [id, v] of Object.entries(keep)) {
      const el = $(id)
      if (el && (el.tagName !== 'SELECT' || Array.from(el.options).some(opt => opt.value === v))) el.value = v
    }
    if (card) {
      const next = card.id ? $(card.id) : Array.from(body.querySelectorAll('[data-forge]'))
        .find(btn => btn.dataset.forge === forge)?.closest('li')
      next?.querySelector(active.matches('[data-batch]') ? '[data-batch]' : '[data-craft-aura]')?.focus({ preventScroll: true })
    } else if (focusId) $(focusId)?.focus({ preventScroll: true })
    if (state.nav === 'town') townMount(); else townUnmount()
    if (infoView() === 'world') { updateChat(); updateOnline() }
    tickTimers()
  }

  function skillTags(s) {
    const { kind, len, w, deg, r, max, hop } = s.shape
    const shape = {
      single: '單體', line: `直線 ${len}×${w} 格`, cone: `扇形 ${len} 格·${deg}°`,
      circle: `圓形 半徑 ${r} 格`, self: r ? `周身 半徑 ${r} 格` : '自身',
      chain: `連鎖最多 ${max} 隻`
    }[kind]
    const tags = [shape]
    if (s.range) tags.push(`射程 ${s.range} 格`)
    if (hop) tags.push(`每跳 ${hop} 格`)
    tags.push(s.cast ? `詠唱 ${s.cast} 秒` : '瞬發')
    if (max > 1 && kind !== 'chain') tags.push(`最多 ${max} 隻`)
    if (s.segments > 1) tags.push(`${s.segments} 段`)
    if (s.zone) tags.push(`地面持續 ${s.zone.sec} 秒`)
    if (s.pulse) tags.push('震波')
    if (s.cc) tags.push(`${s.cc.kind === 'root' ? '定身' : '減速'} ${s.cc.sec} 秒`)
    return `<div class="xs skillTags">${tags.map(t => `<span>${t}</span>`).join('')}</div>`
  }

  function panelGrade(grade) {
    const g = SKILL_GRADES[grade]
    return {label:g?.label || ({shared:'共用', secret:'秘傳'})[grade] || '功法', color:g?.color || 'var(--primary)'}
  }
  function panelSkillIcon(s) {
    if (!R.skillV2() || !['shared','secret'].includes(s.grade)) return skillArt(s.id, s.element)
    // 圖集依 SKILLS 排列，共用第 41–50 格、秘傳第 51–68 格。
    const i = SKILLS.findIndex(k => k.id === s.id)
    return `<span class="skillArt mapped v3" aria-hidden="true" style="background-position:${i%8*100/7}% ${Math.floor(i/8)*100/8}%"></span>`
  }
  const sharedHearts = ['heartSpring','heartHill','heartCloud']
  function heartIcon(h) {
    const i = sharedHearts.indexOf(h.id)
    if (i < 0) return studyIcon(R.HEARTS.indexOf(h))
    return `<span class="artHeart" aria-hidden="true">${h.name[0]}<img src="/hd2d/art/ui-hearts3.webp" alt="" style="left:-${i*100}%" onerror="this.hidden=true"></span>`
  }
  function lockedArt(a) {
    const heart = a.kind === 'heart'
    const k = heart ? R.HEARTS.find(h => h.id === a.id) : R.skillById(a.id)
    return `<li class="tech skillStudy artLocked">
      ${heart ? heartIcon(k) : '<span class="seal skillFrame">' + panelSkillIcon(k) + '</span>'}
      <div style="flex:1;min-width:0"><b>${a.name}</b><div class="muted">${heart ? k.desc : k.description}</div>
      <div>怎麼取得 · ${a.from}</div>
      ${(a.reqs || [{label:'', cur:a.cur, need:a.need}]).map(({label,cur,need}) =>
        `<div class="studyLine">${label}<progress aria-label="${a.name}${label}取得進度" value="${cur}" max="${need}"></progress>${cur} / ${need}</div>`).join('')}
      ${a.canClaim ? artButton(a.reqs ? 'secretClaim' : 'claim', a.id, '兌換') : ''}</div></li>`
  }
  let artBusy = false, towerPending = false
  function artButton(action, id, label) {
    return `<button type="button" class="btn btn-gold" data-art="${id}" data-command="${action}" ${artBusy ? 'disabled' : ''}>${label}</button><span role="alert" class="artError"></span>`
  }
  $('infoBody').addEventListener('click', async e => {
    const btn = e.target.closest('[data-art]')
    if (!btn || artBusy || !R.skillV2()) return
    const { art:id, command } = btn.dataset
    const error = msg => {
      const el = $('infoBody').querySelector(`[data-art="${id}"] + .artError`)
      if (el) el.textContent = msg
    }
    const ids = usableSkills().map(k => k.id)
    const remove = ids.includes(id)
    if (command === 'load') {
      if (remove && ids.length === 1) return error('至少留 1 門出戰')
      if (!remove && ids.length >= R.LOADOUT_MAX) return error('最多帶 8 門，請先卸下一門')
    }
    artBusy = btn.disabled = true
    try {
      if (command === 'claim' || command === 'secretClaim') {
        const r = await act(command === 'secretClaim' ? 'secretLearn' : 'artLearn', {id})
        if (!r?.ok) return error(r?.error || '兌換失敗')
      } else {
        const r = await api('loadout', {ids: remove ? ids.filter(x => x !== id) : [...ids,id]})
        if (!r?.ok) return error(r?.error || '出戰配置失敗')
        showResult(r)
      }
      if (ORPG && R.skillV2()) {
        // 更新後 roHotbar 會隱藏已卸下的功法，清格時要查原始配置。
        if (command === 'load' && remove) {
          const slot = roStoredBar().indexOf(id)
          if (slot >= 0) roSetSlot(slot, '')
        } else {
          if (!usableSkills().some(s => s.id === id)) return
          const bar = roHotbar()
          const slot = bar.indexOf('')
          if (slot >= 0 && !bar.includes(id)) roSetSlot(slot, id)
        }
        town.barSig = ''
        town.barAt = -Infinity
        townBarUpdate(performance.now())
      }
    } catch (err) {
      error(err.message || '操作失敗')
    } finally {
      artBusy = false
      $('infoBody').querySelectorAll('[data-art]').forEach(b => { b.disabled = false })
    }
  })
  function artSections(title) {
    if (!net.tower && !towerPending) {
      towerPending = true
      loadTower().finally(() => {
        towerPending = false
        if (net.tower && R.skillV2() && infoView() === 'techniques') renderInfo()
      })
    }
    const arts = R.artInfo(state, {towerBest:net.tower?.best || 0})
    const load = usableSkills(), known = R.knownSkills(state)
    return title(`出戰功法 ${load.length} / ${R.LOADOUT_MAX}`) +
      `<div class="artLoad">${load.map(k => `<span><i>${panelSkillIcon(k)}</i>${k.name}</span>`).join('')}</div>` +
      heartSection(title, arts) + title('共用功法') + '<ul class="stack">' +
      arts.filter(a => a.kind === 'skill').map(a => {
        const k = known.find(s => s.id === a.id)
        return k ? skillCard(k) : lockedArt(a)
      }).join('') + '</ul>'
  }

  function skillCard(s, extra = '', configure = true) {
    const v3 = R.skillV2()
    const g = panelGrade(s.grade)
    const battleOnly = s.effects.some((e) => e.t === 'dmg')
    const drag = ORPG && usableSkills().includes(s)   // 【RO 操作】已會的功法可以拖到快捷列
    return `
      <li class="tech" ${drag && !townPhone() ? `draggable="true" data-skill-drag="${s.id}" title="拖到下方快捷列的格子" style="cursor:grab"` : ''}>
        <span class="seal skillFrame" aria-hidden="true" style="color:${g.color};border-color:${g.color}">${panelSkillIcon(s)}</span>
        <div class="col" style="flex:1;min-width:0">
          <div class="row" style="align-items:baseline${v3 ? ';flex-wrap:wrap' : ''}"><span class="bold${v3 && s.grade === 'advanced' ? ' advancedSkill' : ''}">${s.name}</span><span class="xs" style="color:${g.color}">${g.label} · ${SKILL_TYPES[s.type]}</span></div>
          <span class="xs muted" style="line-height:1.6">${s.description}</span>
          ${v3 ? skillTags(s) : `<span class="xs" style="color:var(--accent);line-height:1.6">${skillEffectText(s)}</span>`}
          <span class="xs muted">消耗 ${uiSkillStats(s).cost} 靈力 · 冷卻 ${s.cooldown} 息 · ${REALMS[s.req]}期可用${battleOnly ? ' · 僅戰鬥中' : ''}</span>
          ${drag ? `<span class="xs" style="color:var(--tone-gold-2)">${townPhone() ? '在快捷列設定中選用' : '⇩ 拖到下方快捷列'}${roHotbar().includes(s.id) ? `（目前在第 ${roHotbar().indexOf(s.id) + 1} 格）` : ''}</span>` : ''}
          ${!v3 && s.range ? `<span class="xs muted">野外：${s.cast ? `詠唱 ${s.cast} 秒` : '瞬發'} · 射程 ${s.range} 格${s.aoe ? ` · 範圍 ${s.aoe} 格（每隻 ${Math.round(R.RO_AOE_SCALE * 100)}% 傷害）` : ' · 單體'}</span>` : ''}
          ${v3 ? skillDetails(s) : ''}${extra}
          ${v3 && configure && R.knownSkills(state).includes(s) ? '<div class="skillStudy"><div class="studyLine">' + artButton('load', s.id, usableSkills().includes(s) ? '卸下' : '帶上') + '</div></div>' : ''}
        </div>
      </li>`
  }
  function secretSection(title) {
    if (!R.skillV2()) return ''
    const arts = R.secretInfo(state)
    return title('秘傳功法') + (arts.length
      ? '<ul class="stack">' + arts.map(a => a.got ? skillCard(R.skillById(a.id)) : lockedArt(a)).join('') + '</ul>'
      : '<p class="xs muted">拜入宗門後可習得秘傳</p>')
  }
  function renderTechniques() {
    const sect = currentSect()
    const title = (t) => `<h3 class="panel-title" style="font-size:12px;margin:14px 0 8px">${t}</h3>`
    const basics = SKILLS.filter((s) => s.grade === 'basic')
    let html = (R.skillV2() ? artSections(title) : '') + title('基礎功法') + '<ul class="stack">' + basics.map((s) => skillCard(s)).join('') + '</ul>'
    if (!sect) {
      html += title('宗門功法') + '<p class="xs muted" style="line-height:1.7">' + (R.skillV2() ? '你目前是散修。' : '你目前是散修，只會基礎功法。') + '拜入宗門即可習得宗門專屬功法，並能以貢獻在宗門寶庫兌換高階功法。</p>'
      return html + secretSection(title)
    }
    const own = SKILLS.filter((s) => s.sect === sect.id)
    html += title(`${sect.name} · 宗門功法`) + '<ul class="stack">' + own.filter((s) => s.grade === 'sect').map((s) => skillCard(s)).join('') + '</ul>'
    html += secretSection(title)
    html += title(`${sect.name} · 高階功法`) + '<ul class="stack">' + own.filter((s) => s.grade === 'advanced').map((s) => skillCard(s,
      (R.skillV2() ? R.knownSkills(state).includes(s) : state.learned[s.id])
        ? '<span class="xs" style="color:var(--primary);margin-top:2px">已習得</span>'
        : `<span class="xs" style="color:var(--destructive);margin-top:2px">尚未習得 · 於宗門寶庫以 ${s.shopCost} 貢獻兌換</span>`)).join('') + '</ul>'
    const sealed = SKILLS.filter((s) => s.grade === 'advanced' && state.learned[s.id] && s.sect !== sect.id)
    if (sealed.length) html += title('封存中的高階功法') + `<p class="xs muted" style="line-height:1.7">${sealed.map((s) => `${s.name}（${(SECTS.find((x) => x.id === s.sect) || {}).name}）`).join('、')}：只有回到原宗門才能施展。</p>`
    return html
  }

  /* ---------- 背包分類 ----------
   * 依 ITEMS 的 type 分組；新增道具 type 時若沒列在這裡，會自動歸入「其他」。
   * 每個分類內依稀有度（高→低）再依名稱排序。 */
  const BAG_TABS = [
    { id: 'all', label: '全部' },
    { id: 'pill', label: '丹藥符籙', types: ['pill', 'talisman'] },
    { id: 'equip', label: '裝備', types: ['equip'] },
    { id: 'tool', label: '工具', types: ['tool'] },
    { id: 'material', label: '材料', types: ['material'] },
    { id: 'treasure', label: '天材地寶', types: ['treasure'] },
    { id: 'pet', label: '靈寵', types: ['egg', 'feed'] },
    { id: 'cave', label: '洞府', types: ['seed', 'cub'] },
    { id: 'other', label: '其他' },
  ]
  const RARITY_RANK = { '史詩': 0, '稀有': 1, '精良': 2, '普通': 3 }
  const bagTabOf = (id) => { const t = (ITEMS[id] || {}).type; const tab = BAG_TABS.find((x) => x.types && x.types.includes(t)); return tab ? tab.id : 'other' }
  const bagSorted = () => Object.entries(state.inventory).filter(([id, q]) => q > 0 && ITEMS[id])
    .sort(([a], [b]) => (RARITY_RANK[ITEMS[a].rarity] ?? 9) - (RARITY_RANK[ITEMS[b].rarity] ?? 9) || ITEMS[baseItem(a)].name.localeCompare(ITEMS[baseItem(b)].name, 'zh-Hant') || baseItem(a).localeCompare(baseItem(b)) || (ITEMS[b].quality || 0) - (ITEMS[a].quality || 0))
  function bagTabsHtml(all) {
    const cur = state.bagTab || 'all'
    const cnt = {}; all.forEach(([id]) => { const t = bagTabOf(id); cnt[t] = (cnt[t] || 0) + 1 })
    return `<div class="actions" style="justify-content:flex-start;gap:6px;margin-bottom:10px;flex-wrap:wrap">${BAG_TABS.filter((t) => t.id === 'all' || cnt[t.id] || t.id === cur).map((t) =>
      `<button type="button" class="small-btn" data-bag-tab="${t.id}" style="${cur === t.id ? 'background:color-mix(in oklch, var(--primary) 20%, transparent)' : ''}">${t.label}<span class="num muted"> ${t.id === 'all' ? all.length : cnt[t.id] || 0}</span></button>`).join('')}</div>`
  }
  const bagFiltered = (all) => {
    const cur = state.bagTab || 'all'
    let r = cur === 'all' ? all : all.filter(([id]) => bagTabOf(id) === cur)
    if (cur === 'equip' && state.bagSlot && state.bagSlot !== 'all') r = r.filter(([id]) => ITEMS[id].equip && ITEMS[id].equip.slot === state.bagSlot)
    return r
  }
  // 「裝備」分類下再依部位細分（兵器／護甲／頭冠／靴履／佩飾）
  function bagSlotTabsHtml(all) {
    if ((state.bagTab || 'all') !== 'equip') return ''
    const eq = all.filter(([id]) => bagTabOf(id) === 'equip'), cur = state.bagSlot || 'all'
    const cnt = (sl) => eq.filter(([id]) => ITEMS[id].equip && ITEMS[id].equip.slot === sl).length
    return `<div class="actions" style="justify-content:flex-start;gap:6px;margin:-4px 0 10px;flex-wrap:wrap">${[['all', '全部部位', eq.length], ...Object.entries(EQUIP_SLOTS).map(([k, v]) => [k, `${v.icon}${v.label}`, cnt(k)])].map(([k, label, n]) =>
      `<button type="button" class="small-btn" data-bag-slot="${k}" style="${cur === k ? 'background:color-mix(in oklch, var(--primary) 20%, transparent)' : ''}">${label}<span class="num muted"> ${n}</span></button>`).join('')}</div>`
  }

  // 已穿戴裝備卡片（每個部位一張，附「卸下」鍵）；attr 為卸下按鈕的 data 屬性名（資訊頁與背包視窗各自綁事件）
  function wornCards(attr) {
    return Object.entries(EQUIP_SLOTS).map(([slot, sd]) => {
      const id = state.equipped[slot], def = id && ITEMS[id]
      if (!def) return `<li class="card" style="list-style:none;margin-bottom:6px"><span class="xs muted">${sd.icon} ${sd.label}：空</span></li>`
      return `
      <li class="card" style="list-style:none;margin-bottom:6px">
        <div class="row" style="align-items:baseline"><span class="bold">${itemArt(id)} ${gearName(id)}</span><span class="xs" style="color:${rarityColor(def.rarity)}">${sd.label} · ${def.rarity} · 已穿戴</span></div>
        <p class="xs muted" style="margin-top:4px">${def.desc}</p>
        <p class="xs" style="margin-top:2px;color:var(--accent)">${def.equip.bonuses.map((b) => BONUS_TYPES[b.type](b.value)).join('、')}</p>
        <div class="actions" style="justify-content:flex-start;margin-top:6px"><button type="button" class="small-btn" ${attr}="${slot}">卸下</button></div>
      </li>`
    }).join('')
  }
  function renderBag() {
    const equipped = wornCards('data-unequip')
    const allEntries = bagSorted(), entries = bagFiltered(allEntries)
    const items = entries.length ? entries.map(([id, qty]) => {
      const def = ITEMS[id]
      return `
        <li class="item-card">
          <div class="item-icon">${itemArt(id)}</div>
          <div class="col" style="flex:1;min-width:0">
            <div class="row" style="align-items:baseline">
              <span class="bold">${gearName(id)}</span>
              <span class="xs num muted">× ${qty}</span>
            </div>
            <span class="xs" style="color:${rarityColor(def.rarity)}">${def.rarity}${def.equip ? ` · ${EQUIP_SLOTS[def.equip.slot].icon}${EQUIP_SLOTS[def.equip.slot].label}` : ''}</span>
            ${itemInfo(id)}
            <div class="actions" style="justify-content:flex-start;margin-top:6px;gap:8px">
              ${bagToolAction(id)}
              ${def.effect ? `<button type="button" class="small-btn" data-use-item="${id}">使用</button>` : ''}
              ${def.equip ? `<button type="button" class="small-btn" data-equip-item="${id}">穿戴</button>` : ''}
              ${def.sell > 0 ? `<button type="button" class="small-btn" data-sell-item="${id}">出售（${sellPrice(id)} 靈石）</button>` : ''}
            </div>
          </div>
        </li>`
    }).join('') : `<li class="xs muted">${allEntries.length ? '此分類沒有物品。' : '行囊空空，去秘境歷練拾取些物件吧。'}</li>`
    return `
      <h3 class="panel-title" style="font-size:12px;margin-bottom:8px">已穿戴裝備</h3>
      <ul class="worn-grid">${equipped}</ul>
      <h3 class="panel-title" style="font-size:12px;margin:18px 0 8px">物品欄</h3>
      ${bagTabsHtml(allEntries)}${bagSlotTabsHtml(allEntries)}
      <ul class="item-list">${items}</ul>`
  }

  /* ---------- 背包視窗（左側） ---------- */
  let bagHtmlCache = ''
  const bagOpen = () => !$('bag-modal').classList.contains('hidden')
  function renderBagPanel(force) {
    const body = $('bagModalBody')
    const allEntries = bagSorted(), entries = bagFiltered(allEntries)
    const curTab = state.bagTab || 'all'
    const worn = (curTab === 'all' || curTab === 'equip') ? `<h3 class="panel-title" style="font-size:12px;margin:0 0 8px">已穿戴裝備</h3><ul class="worn-grid" style="margin-bottom:12px">${wornCards('data-modal-unequip')}</ul>` : ''
    const html = (allEntries.length ? bagTabsHtml(allEntries) + bagSlotTabsHtml(allEntries) : '') + worn + (entries.length ? entries.map(([id, qty]) => {
      const def = ITEMS[id]
      return `
        <div class="item-card" style="margin-bottom: 10px;">
          <div class="item-icon">${itemArt(id)}</div>
          <div class="col" style="flex:1;min-width:0">
            <div class="row" style="align-items:baseline">
              <span class="bold">${gearName(id)}</span>
              <span class="xs num muted">× ${qty}</span>
            </div>
            <span class="xs" style="color:${rarityColor(def.rarity)}">${def.rarity}${def.equip ? ` · ${EQUIP_SLOTS[def.equip.slot].icon}${EQUIP_SLOTS[def.equip.slot].label}` : ''}</span>
            ${itemInfo(id)}
            <div class="actions" style="justify-content:flex-start;margin-top:6px;gap:8px">
              ${bagToolAction(id)}
              ${def.effect ? `<button type="button" class="small-btn" data-modal-use="${id}">使用</button>` : ''}
              ${def.equip ? `<button type="button" class="small-btn" data-modal-equip="${id}">穿戴</button>` : ''}
              ${def.sell > 0 ? `<button type="button" class="small-btn" data-modal-sell="${id}">出售（${sellPrice(id)} 靈石）</button>` : ''}
            </div>
          </div>
        </div>`
    }).join('') : `<p class="xs muted">${allEntries.length ? '此分類沒有物品。' : '行囊空空，去秘境歷練拾取些物件吧。'}</p>`)
    if (force || html !== bagHtmlCache) { const st = body.scrollTop; body.innerHTML = html; body.scrollTop = st; bagHtmlCache = html }
  }
  // 桌面（≥1200px）：把左欄加寬，背包視窗貼在導覽列右側，中間的修為圓盤只是被擠窄、不會被蓋住
  // 窄螢幕：背包改成貼在畫面底部的面板，高度只佔修為區塊下方的空間，修為與進度條仍看得到
  function placeBagPanel() {
    const m = $('bag-modal'), grid = document.querySelector('.grid'), main = grid.querySelector('main'), nav = document.querySelector('.nav')
    grid.classList.remove('bag-open'); grid.style.gridTemplateColumns = ''
    let docked = false
    if (window.innerWidth >= 1200) {
      const w = Math.max(280, Math.min(360, main.getBoundingClientRect().width - 340 - 12))
      grid.style.gridTemplateColumns = `${200 + 12 + w}px 1fr 300px`
      grid.classList.add('bag-open')
      const r = nav.getBoundingClientRect()
      Object.assign(m.style, { width: w + 'px', left: (r.right + 12) + 'px', right: 'auto', top: r.top + 'px', bottom: 'auto', maxHeight: Math.max(200, window.innerHeight - r.top - 12) + 'px' })
      // 保險：若版面沒有真的把修為區塊讓開（例如被其他樣式覆蓋），就退回底部面板
      docked = m.getBoundingClientRect().right <= $('core').getBoundingClientRect().left + 4
      if (!docked) { grid.classList.remove('bag-open'); grid.style.gridTemplateColumns = '' }
    }
    if (!docked) {
      // 高度只用「修為區塊」下方剩餘的空間，確保圓盤、進度與運功按鈕不被蓋住（空間太小時至少留 160px）
      const room = window.innerHeight - $('core').getBoundingClientRect().bottom - 16
      Object.assign(m.style, { width: 'auto', left: '8px', right: '8px', top: 'auto', bottom: '8px', maxHeight: Math.max(160, Math.min(room, window.innerHeight * 0.5)) + 'px' })
    }
  }
  function openBagModal() { resetTownTouches(); $('bag-modal').classList.remove('hidden'); placeBagPanel(); renderBagPanel(true) }
  function closeBagPanel() {
    $('bag-modal').classList.add('hidden'); bagHtmlCache = ''
    const grid = document.querySelector('.grid'); grid.classList.remove('bag-open'); grid.style.gridTemplateColumns = ''
  }
  const toggleBagPanel = () => (bagOpen() ? closeBagPanel() : openBagModal())

  let lastPetHtml = ''
  function updatePetPanel(body, html) {
    const list = body.querySelector('.pet-list')
    if (list && html === lastPetHtml) return
    // 內容沒變就不重畫，並沿用已載入的圖片，避免閃爍。
    const icons = new Map()
    for (const slot of body.querySelectorAll('[data-pet-slot]')) {
      if (slot.firstElementChild) icons.set(slot.dataset.petSlot, slot.firstElementChild)
    }
    const top = body.scrollTop
    body.innerHTML = html
    if (typeof petIcon === 'function') {
      for (const slot of body.querySelectorAll('[data-pet-slot]')) {
        const icon = icons.get(slot.dataset.petSlot) || petIcon(slot.dataset.tpl, Number(slot.dataset.size))
        if (icon) slot.replaceChildren(icon)
      }
    }
    body.scrollTop = top
    lastPetHtml = html
  }

  function renderPets() {
    const byEffect = (type) => Object.keys(ITEMS).filter((id) => ITEMS[id].effect && ITEMS[id].effect.type === type)
    const feeds = byEffect('feedPet')
    const eggCards = byEffect('hatch').filter((id) => (state.inventory[id] || 0) > 0).map((id) => {
      const def = ITEMS[id]
      return `
        <li class="card row">
          <div class="cluster">
            <div class="item-icon">${itemArt(id)}</div>
            <div class="col">
              <span class="bold">${gearName(id)} <span class="xs muted">× ${state.inventory[id]}</span></span>
              ${itemInfo(id)}
            </div>
          </div>
          <button type="button" class="small-btn" data-hatch="${id}">孵化</button>
        </li>`
    }).join('') || '<li class="xs muted" style="line-height:1.7">沒有靈獸蛋。普通靈獸蛋可在交易所購得；高級靈獸蛋掉落於秘境妖獸；神獸蛋唯有討伐世界王魔蛟方有機緣。</li>'

    const petCards = state.pets.slice().sort((a, b) => Number(b.uid === state.activePet) - Number(a.uid === state.activePet)).map((p) => {
      const t = petTpl(p), g = PET_GRADES[p.grade] || PET_GRADES.common
      const active = p.uid === state.activePet, maxed = petMaxed(p)
      const trait = petTraitLabel(t)
      const size = active ? 76 : 44
      const req = petRequired(p), pct = maxed ? 100 : Math.min(100, (p.xp / req) * 100)
      const feedBtns = feeds.map((f) => {
        const q = state.inventory[f] || 0
        return `<button type="button" class="small-btn" data-pet-feed="${p.uid}" data-feed="${f}" ${q <= 0 || maxed ? 'disabled' : ''} title="${ITEMS[f].name}：${itemEffectText(f)}">${itemArt(f)} ${ITEMS[f].name.replace('寵物', '')} ${q}</button>`
      }).join('')
      return `
        <li class="card" style="${p.grade !== 'common' ? `outline:2px solid ${g.color};outline-offset:-2px;` : ''}${active ? 'border-color:color-mix(in oklch, var(--accent) 60%, transparent);background:color-mix(in oklch, var(--accent) 6%, transparent)' : ''}">
          <div class="row" style="align-items:flex-start">
            <div class="cluster">
              <div class="monster-icon" data-pet-slot="${p.uid}-${t.id}-${size}" data-tpl="${t.id}" data-size="${size}" style="width:${size + 4}px;height:${size + 4}px;font-size:${size / 2}px;border-image:none;border-width:2px;overflow:hidden;border-color:${g.color}">${t.icon}</div>
              <div class="col">
                <span class="bold">${t.name} <span class="xs" style="color:${g.color}">${g.label}</span></span>
                <span class="xs muted">${realmText(p.realm, p.layer)} · 攻擊 ${petAtk(p)}</span>
              </div>
            </div>
            <span class="xs" style="color:${active ? 'var(--accent)' : 'var(--muted-fg)'};white-space:nowrap">${active ? '出戰中' : '休息中'}</span>
          </div>
          <p class="xs muted" style="margin-top:6px">${t.desc}</p>
          ${trait ? `<p class="xs pet-trait${active ? ' bold' : ''}">${esc(trait)}</p>` : ''}
          <div class="row xs" style="margin-top:8px">
            <span class="muted">資質上限：<span style="color:${g.color}">${REALMS[p.cap]}期</span></span>
            <span class="num muted">${maxed ? '已圓滿' : `修為 ${Math.floor(p.xp)} / ${req}`}</span>
          </div>
          <div class="mini-track" style="margin-top:4px" aria-hidden="true"><div style="width:${pct}%;${maxed ? 'background:var(--accent)' : ''}"></div></div>
          <div class="actions" style="justify-content:flex-start;gap:6px;margin-top:10px">
            <button type="button" class="small-btn" data-pet-active="${p.uid}">${active ? '休息' : '出戰'}</button>
            ${feedBtns}
            <button type="button" class="small-btn" data-pet-release="${p.uid}" style="border-color:color-mix(in oklch, var(--destructive) 50%, transparent);color:var(--destructive)">放生</button>
          </div>
        </li>`
    }).join('') || '<li class="xs muted">尚無靈寵，孵化一顆靈獸蛋吧。</li>'

    return `
      <p class="xs" style="margin-bottom:12px;line-height:1.7">只有出戰中的靈寵會發揮特色。交戰中不能更換，停手 6 秒後即可。</p>
      <h3 class="panel-title" style="font-size:12px;margin-bottom:8px">靈獸蛋</h3>
      <ul class="stack" style="margin-bottom:18px">${eggCards}</ul>
      <h3 class="panel-title" style="font-size:12px;margin-bottom:8px">我的靈寵（${state.pets.length}/${MAX_PETS}）</h3>
      <ul class="stack pet-list">${petCards}</ul>
      <p class="xs muted" style="margin-top:12px;line-height:1.7">出戰靈寵會跟在身邊，並協同攻擊。戰勝妖獸時與你一同獲得修為。靈寵修為圓滿會自動晉級，最高可修煉至資質上限的第九層。靈寵出戰時的戰力不會超過你自己的境界，戰鬥獲得的靈寵修為與你一樣受等級減速（餵食不受影響）。</p>`
  }

  function renderWorldGuide() {   // 【野外世界】秘境引路人：介紹七圈野外
    const inMijing = /^mj\d/.test(town.curMap)   // 【小秘境】副本沒有世界座標
    const here = !inMijing && town.map && town.map.world
    return `
      <p class="xs" style="line-height:1.8;margin-bottom:10px">「道友，秘境已與野外連成一片。出主城<b>東、南、西、北</b>四個傳點就是<b>第一圈</b>。第 N 圈有 8×N 張地圖，每張地圖<b>上下左右</b>都有傳點，同一圈可以繞一整圈，也能往<b>外圈</b>（更強）或<b>內圈</b>走。越往外妖獸越強，修為與掉落也越好；境界不足也能闖，但小心性命。」</p>
      ${inMijing ? '<p class="xs" style="color:var(--accent);margin-bottom:8px">你正在小秘境中</p>' : ''}
      ${here ? `<p class="xs" style="color:var(--accent);margin-bottom:8px">你現在在第 ${here.ring} 圈（${REALMS[here.realm]}期區域），座標 ${here.gx >= 0 ? '東' : '西'} ${Math.abs(here.gx)}・${here.gy >= 0 ? '南' : '北'} ${Math.abs(here.gy)}。</p>` : ''}
      <ul class="stack" style="gap:6px">${REALMS.map((r, i) => `
        <li class="card row" style="padding:8px 10px;${i === state.realm ? 'border-color:var(--accent)' : ''}">
          <span class="bold">第 ${i + 1} 圈</span><span>${r}期區域・${8 * (i + 1)} 張</span>
          <span class="xs ${i > state.realm ? '' : 'muted'}" style="${i > state.realm ? 'color:var(--destructive)' : ''}">${i < state.realm ? '輕鬆' : i === state.realm ? '適合你' : '危險'}</span>
        </li>`).join('')}</ul>
      <p class="xs muted" style="line-height:1.7;margin-top:10px">原本的十處秘境（落霞谷、迷霧沼澤、萬妖山脈……）都還在，分布在對應境界的那一圈，進出不再需要門票。迷路了可以按右側「回城」（${keyText('b')}）。</p>`
  }
  // 秘境面板：回合制戰鬥已移除，每張地圖只保留「進入野外（即時戰鬥）」按鈕（卡片本身不可點）
  function renderRealm() {
    // 舊存檔若仍有回合制戰鬥，只提供「離開」
    const old = state.battle ? `
      <div class="card row" style="margin-bottom:12px;border-color:var(--destructive)">
        <span class="xs">舊的回合制戰鬥已關閉</span>
        <button type="button" class="small-btn" data-leave-loc style="min-height:40px;min-width:64px">離開</button>
      </div>` : ''
    const cards = LOCATIONS.map((loc) => {
      const open = state.realm >= loc.reqRealm
      return `
        <li class="card ${open ? '' : 'locked'}">
          <div class="row" style="align-items:flex-start">
            <div class="col">
              <span class="bold">${loc.icon} ${loc.name}</span>
              <span class="xs muted" style="margin-top:4px">${loc.desc}</span>
            </div>
            <span class="xs" style="color:${open ? 'var(--primary)' : 'var(--muted-fg)'};white-space:nowrap">需${REALMS[loc.reqRealm]}期</span>
          </div>
          <button type="button" class="btn btn-gold" data-field-enter="${loc.id}" style="width:100%;margin-top:8px;min-height:40px">⚔ 進入野外（即時戰鬥）</button>
        </li>`
    }).join('')
    return `${old}${renderWorldGuide()}<ul class="stack" style="margin-top:12px">${cards}</ul>`
  }

  // 同步或購買會重繪面板，依商品保留數量及送出狀態。
  const shopQuantities = new Map()
  function refreshShop(onlyId, editing = false) {
    for (const btn of $('infoBody').querySelectorAll('[data-buy-item]')) {
      const id = btn.dataset.buyItem
      if (onlyId && id !== onlyId) continue
      const row = btn.closest('.shop-order')
      const input = row.querySelector('[data-shop-qty]')
      const qty = shopQuantities.get(id) || 1
      const jade = ITEMS[id].currency === 'jade'
      const cost = buyPrice(id) * qty
      const short = cost > (jade ? state.jade : state.stones)
      const busy = pendingBuys.has(id)
      if (input && !(editing && input.value === '') && input.value !== String(qty)) input.value = qty
      for (const control of row.querySelectorAll('input, [data-shop-step]')) control.disabled = busy
      const total = row.querySelector('output')
      total.textContent = `共 ${cost} ${jade ? '仙玉' : '靈石'}`
      total.style.color = short ? 'var(--destructive)' : 'var(--accent)'
      btn.disabled = busy || short || input?.value === ''
    }
  }

  function renderMarket() {
    const buy = SHOP_ITEMS.map((id) => {
      const def = ITEMS[id]
      return `
        <li class="card">
          <div class="cluster"><div class="item-icon">${itemArt(id)}</div><span class="bold">${gearName(id)}</span></div>
          <div style="margin-top:6px">${itemInfo(id)}</div>
          <div class="shop-order">
            ${R.TOOLS[id] || def.type === 'tool' ? '' : `
              <span class="xs muted">單價 ${buyPrice(id)} ${def.currency === 'jade' ? '仙玉' : '靈石'}</span>
              <div class="shop-controls">
                <button type="button" class="small-btn" data-shop-step="-1" aria-label="減少數量">−</button>
                <input id="shopQty-${id}" data-shop-qty="${id}" type="number" min="1" max="99" value="1" inputmode="numeric" aria-label="${def.name}購買數量">
                <button type="button" class="small-btn" data-shop-step="1" aria-label="增加數量">＋</button>
                <button type="button" class="small-btn" data-shop-step="ten">×10</button>
              </div>`}
            <output class="xs bold num"></output>
            <button type="button" class="small-btn" data-buy-item="${id}">購買</button>
          </div>
        </li>`
    }).join('')
    const entries = Object.entries(state.inventory).filter(([id, q]) => q > 0 && ITEMS[id]?.sell > 0)
    const sell = entries.length ? entries.map(([id, qty]) => {
      const def = ITEMS[id]
      return `
        <li class="card row">
          <div class="cluster">
            <div class="item-icon">${itemArt(id)}</div>
            <span class="bold">${gearName(id)} <span class="xs muted">× ${qty}</span></span>
          </div>
          <button type="button" class="small-btn" data-sell-item="${id}">出售（${sellPrice(id)} 靈石）</button>
        </li>`
    }).join('') : '<li class="xs muted">無可出售物品</li>'
    return `
      <div class="card" style="margin-bottom:18px">
        <h3 class="xs muted" style="letter-spacing:.2em;margin-bottom:10px">靈石兌仙玉（500 : 1）</h3>
        <div class="row" style="gap:8px">
          <input id="exchangeAmount" class="exchange-input" type="number" min="0" step="500" placeholder="靈石數量" />
          <button type="button" class="small-btn" data-exchange>兌換</button>
        </div>
      </div>
      <h3 class="panel-title" style="font-size:12px;margin-bottom:8px">仙品鋪</h3>
      <ul class="stack" style="margin-bottom:18px">${buy}</ul>
      <h3 class="panel-title" style="font-size:12px;margin-bottom:8px">出售物品</h3>
      <ul class="stack">${sell}</ul>`
  }



  /* ---------- 宗門畫面 ---------- */
  const bonusText = (s) => s.bonuses.map((b) => BONUS_TYPES[b.type](b.value)).join('、')
  const alignTag = (s) => `<span class="xs" style="color:${SECT_ALIGNS[s.align].color};border:1px solid currentColor;border-radius:3px;padding:0 4px;margin-left:6px">${SECT_ALIGNS[s.align].label}</span>`
  const rewardText = (r) => [`貢獻 ${r.contribution}`, r.stones ? `靈石 ${r.stones}` : '', r.xp ? `修為 ${Math.round(r.xp * 100)}%` : ''].filter(Boolean).join('、')
  const monsterById = (id) => { for (const l of LOCATIONS) { const m = l.monsters.find((x) => x.id === id); if (m) return { m, loc: l } } return null }

  // 面板會隨角色資料重繪，同一次開啟只維持一個更新計時器。
  let warSession = null
  function syncSectWar() {
    const sect = infoView() === 'sect' && state.sectTab === 'war' && currentSect()
    if (sect && warSession?.sect === sect.id && warSession.token === net.token) return
    if (warSession) {
      clearInterval(warSession.timer)
      warSession.controller.abort()
      warSession = null
    }
    if (!sect) return
    const session = warSession = { sect: sect.id, token: net.token, controller: new AbortController() }
    async function update() {
      if (infoView() !== 'sect' || state.sectTab !== 'war' || !currentSect()) return syncSectWar()
      if (session.loading) return
      session.loading = true
      try {
        const response = await fetch('/api/sectwar?token=' + encodeURIComponent(session.token),
          { signal: session.controller.signal, cache: 'no-store' })
        const data = await response.json()
        if (!response.ok || !data.ok) throw new Error()
        session.data = data
        session.failed = false
      } catch {
        session.failed = true
      } finally {
        session.loading = false
      }
      const box = $('sectWar')
      if (session === warSession && box) box.innerHTML = renderSectWar(session)
    }
    session.timer = setInterval(update, 30000)
    update()
  }

  function renderSectWar(session) {
    const warning = session.failed ? '<p>更新失敗，稍後自動重試。</p>' : ''
    if (!session.data) return warning || '讀取戰況中…'
    const { endsAt, maps, score, me, top, last } = session.data
    const hours = Math.max(0, Math.floor((new Date(endsAt) - Date.now()) / 3600000))
    const time = hours ? `${Math.floor(hours / 24)} 天 ${hours % 24} 小時` : '不足 1 小時'
    const { towerPts = 10, bossPts = 30, winExp = .05, memberMin = 50, memberContribution = 100 } = R.SECT_WAR || {}
    const sectName = id => esc(SECTS.find(s => s.id === id)?.name || id || '—')
    const points = n => Number(n).toLocaleString()
    const ranks = [...score].sort((a, b) => b.pts - a.pts)
    const max = Math.max(1, ...ranks.map(s => s.pts))
    const players = rows => rows.length ? rows.map((p, i) =>
      `<div class="warPlayer"><span>${i + 1}</span><b translate="no">${esc(p.name)}</b><span>${sectName(p.sect)}</span><span>${points(p.pts)} 分</span></div>`
    ).join('') : '尚無人上榜'
    return `${warning}
      <section class="card"><h3>本週剩餘 ${time}</h3>
        <b>我的本週積分　${points(me.pts)} 分</b>
        <h4>本週爭奪地圖</h4>
        ${maps.map(m => esc(m.name) + '（第 ' + Number(m.ring) + ' 圈）').join('、')}
        <p>在這些地圖擊殺妖獸可得 圈數 分</p>
        <p>本週首次擊敗試煉塔第 N 層＝${towerPts} × N 分</p>
        <p>魔蛟擊殺時傷害 ≥ 1%＝${bossPts} 分</p>
      </section>
      <section class="card"><h3>宗門排行</h3>
        ${ranks.map((s, i) => `<div class="warRank ${s.sect === me.sect ? 'warMine' : ''}">
          <b>${i + 1}　${esc(s.name)}</b><span>${points(s.pts)} 分</span>
          <div><div style="width:${100 * s.pts / max}%"></div></div></div>`).join('')}
      </section>
      <section class="card"><h3>個人前 10 名</h3>${players(top.slice(0, 10))}</section>
      <section class="card"><h3>每週獎勵</h3>
        <p>冠軍宗門全員下週打怪修為 +${Math.round(winExp * 100)}%</p>
        <p>個人前 10 名可得靈石與仙玉</p>
        <p>本週 ≥ ${memberMin} 分的成員可得 ${memberContribution} 宗門貢獻</p>
      </section>
      ${last ? `<section class="card"><h3>上週冠軍　${sectName(last.winner)}</h3>
        <h4>個人前三名</h4>${players(last.top.slice(0, 3))}</section>` : ''}`
  }

  /* ---------- 宗門共建 ----------
   * 建築等級、進度以伺服器為準：切到分頁、有建築升級、重新連線時抓一次，開著時每 30 秒更新。 */
  const sectBuild = { key: '', data: null, error: '', request: 0, busy: false, draft: {} }
  function openSectBuild(id) {
    if (!currentSect() || !R.SECT_BUILD.list.some(b => b.id === id)) return
    state.sectTab = 'build'
    sectBuild.target = id
    town.panelNpc = null
    if (town.big) state.townPanel = 'sect'
    else state.nav = 'sect'
    renderInfo()
    scrollSectBuild()
  }
  function scrollSectBuild() {
    if (!sectBuild.target) return
    requestAnimationFrame(() => {
      const card = document.querySelector('#sectBuild .sect-build-selected')
      if (card) card.scrollIntoView({ block: 'start' })
    })
  }
  function syncSectBuild() {
    const sect = infoView() === 'sect' && state.sectTab === 'build' && currentSect()
    const key = sect ? sect.id + ' ' + net.token : ''
    if (!key) sectBuild.target = null
    if (key === sectBuild.key) return
    Object.assign(sectBuild, { key, data: null, error: '', draft: {} })
    if (key) loadSectBuild()
  }
  async function loadSectBuild() {
    const { key } = sectBuild
    if (!key) return
    const request = ++sectBuild.request
    const r = await api('sect/build', {})
    if (request !== sectBuild.request || key !== sectBuild.key) return   // 已有較新的資料或離開分頁
    if (r.lv) Object.assign(sectBuild, { data: r, error: '' })
    else sectBuild.error = r.error || '宗門建築載入失敗'
    updateSectBuild()
  }
  setInterval(() => { if (sectBuild.key && !sectBuild.busy && !document.hidden) loadSectBuild() }, 30000)

  // 背景更新只換有變動的區塊，正在輸入的表單保留不動，避免手機鍵盤收起
  function updateSectBuild() {
    const box = $('sectBuild')
    if (!box) return
    const fresh = document.createElement('template')
    fresh.innerHTML = renderSectBuild()
    I18N.apply(fresh.content)   // 畫面上的內容已翻譯，要先翻譯再比較
    const parts = [...fresh.content.querySelectorAll('[data-build-part]')]
    const pairs = parts.map(next => [box.querySelector(`[data-build-part="${next.dataset.buildPart}"]`), next])
    if (!parts.length || pairs.some(([old]) => !old)) {
      box.replaceChildren(fresh.content)
      return scrollSectBuild()
    }
    const active = document.activeElement
    for (const [old, next] of pairs) {
      if (active?.matches('input') && old.contains(active)) continue
      if (old.innerHTML !== next.innerHTML) old.replaceWith(next)
    }
    box.querySelectorAll('[data-build-draft]').forEach(updateBuildGain)   // 保留不動的表單也要跟上今日剩餘
  }

  // 某座建築目前這一級的兩種需求：靈石與材料
  function sectBuildNeeds(id) {
    const cost = sectBuild.data.cost?.[id], prog = sectBuild.data.prog?.[id] || {}
    if (!cost) return []
    return [
      { kind: 'stones', label: '靈石', art: '💎', have: state.stones, done: prog.stones || 0, need: cost.stones },
      { kind: 'item', label: ITEMS[cost.mat].name, art: itemArt(cost.mat), item: cost.mat, have: state.inventory[cost.mat] || 0, done: prog.qty || 0, need: cost.qty },
    ].map(n => {
      const left = Math.max(0, n.need - n.done)
      return { ...n, left, max: Math.max(0, Math.min(Math.floor(n.have), left)) }
    })
  }

  // 實際會捐出的數量，以及可得的貢獻（不超過今日剩餘）
  const buildAmount = (need, value) => Math.max(0, Math.min(need.max, Math.floor(Number(value) || 0)))
  const buildGain = (need, amount) => Math.min(Number(sectBuild.data.left) || 0, R.donateContrib(need.kind, amount, need.item))
  function updateBuildGain(input) {
    const form = input.closest('[data-build-donate]'), { buildDonate, kind } = form.dataset
    const need = sectBuild.data && sectBuildNeeds(buildDonate).find(n => n.kind === kind)
    if (need) form.querySelector('output').textContent = `可得 ${buildGain(need, buildAmount(need, input.value)).toLocaleString()} 貢獻`
  }

  function sectBuildCard(b) {
    const lv = sectBuild.data.lv[b.id] || 0, needs = sectBuildNeeds(b.id)
    const full = lv >= R.SECT_BUILD.maxLv, bonus = n => BONUS_TYPES[b.type](b.per * n)
    const fmt = n => Number(n).toLocaleString()
    const progress = needs.map(n => `<div class="buildNeed"><span>${n.art} ${n.label}</span><span class="num">${fmt(n.done)} / ${fmt(n.need)}</span></div>
      <span class="lifeTrack"><span style="width:${Math.min(100, n.done * 100 / n.need)}%"></span></span>`).join('')
    const forms = needs.map(n => {
      const verb = n.kind === 'stones' ? '捐靈石' : '捐材料'
      if (!n.left) return `<p>${n.label}已足夠，不用再捐</p>`
      const key = b.id + '-' + n.kind, draft = sectBuild.draft[key]
      const value = draft == null ? n.max : draft === '' ? '' : Math.min(n.max, Number(draft))
      const off = !n.max || sectBuild.busy ? 'disabled' : ''
      return `<form class="buildDonate" data-build-donate="${b.id}" data-kind="${n.kind}" novalidate>
        <label for="build-${key}">持有${n.label} ${fmt(n.have)}</label>
        <input id="build-${key}" data-build-draft="${key}" class="exchange-input" type="number" inputmode="numeric" min="1" max="${n.max}" value="${value}" ${n.max ? '' : 'disabled'} aria-label="${b.name}${verb}數量">
        <button type="submit" class="small-btn" ${off}>${verb}</button>
        <output class="num" for="build-${key}">可得 ${fmt(buildGain(n, buildAmount(n, value)))} 貢獻</output></form>`
    }).join('')
    return `<section class="card${sectBuild.target === b.id ? ' sect-build-selected' : ''}">
      <div data-build-part="info-${b.id}">
        <h3><span aria-hidden="true">${b.icon}</span> ${b.name}<span class="num">等級 ${lv}/${R.SECT_BUILD.maxLv}</span></h3>
        <p>目前加成：${bonus(lv)}</p>
        ${full ? '<p class="bold">已達最高級</p>' : `<p>下一級加成：${bonus(lv + 1)}</p><p>升級所需：</p>${progress}`}
      </div>
      <div data-build-part="form-${b.id}">${full ? '' : forms}</div></section>`
  }

  function renderSectBuild() {
    const { data, error } = sectBuild
    if (!data) return `<p>${esc(error || '讀取宗門建築中…')}</p>`
    const { stonesPerContrib, dailyContribCap, list } = R.SECT_BUILD
    const time = t => {
      const d = new Date(t), two = n => String(n).padStart(2, '0')
      return `${d.getMonth() + 1}/${d.getDate()} ${two(d.getHours())}:${two(d.getMinutes())}`
    }
    const log = [...(data.log || [])].reverse()   // 伺服器由舊到新，畫面新的在上
    return `<div data-build-part="head">${error ? '<p>更新失敗，稍後自動重試。</p>' : ''}
        <p>今日還能從捐獻獲得 <b class="num">${Number(data.left) || 0}</b> 點宗門貢獻（每 ${stonesPerContrib} 靈石 1 點，材料依價值換算，每日上限 ${dailyContribCap}）</p>
        <p>目前貢獻：<b class="num">${state.contribution.toLocaleString()}</b></p></div>
      ${list.map(sectBuildCard).join('')}
      <section class="card" data-build-part="log"><h3>最近捐獻紀錄</h3>
        ${log.length ? `<ul>${log.map(l => `<li><span class="muted">${time(l.t)}</span> ${esc(l.text)}</li>`).join('')}</ul>` : '<p>尚無捐獻紀錄</p>'}</section>`
  }

  async function donateSectBuild(id, kind) {
    if (sectBuild.busy || !sectBuild.data) return
    const need = sectBuildNeeds(id).find(n => n.kind === kind)
    if (!need) return
    const draft = `${id}-${kind}`, value = sectBuild.draft[draft] ?? need.max
    const amount = buildAmount(need, value)
    if (amount < 1) return addLog('請輸入要捐獻的數量。', 'danger')
    const { key } = sectBuild
    if (!buildGain(need, amount)) {
      if (!await panelConfirm('這次捐獻不會得到宗門貢獻，確定要捐嗎？')) return
      if (sectBuild.busy || key !== sectBuild.key) return   // 確認期間已離開分頁
    }
    sectBuild.busy = true
    updateSectBuild()
    const r = await api('sect/donate', kind === 'stones' ? { id, stones: amount } : { id, item: need.item, qty: amount })
    sectBuild.busy = false
    if (r.ok) {
      if (key === sectBuild.key) {
        sectBuild.request++   // 捐獻前送出的查詢已過期
        delete sectBuild.draft[draft]
        if (r.build) Object.assign(sectBuild, { data: r.build, error: '' })
      }
      addLog(`捐獻成功，宗門貢獻 +${Number(r.gain) || 0}`, 'success')
    } else loadSectBuild()   // 可能是其他成員先捐滿了，重新取得進度
    showResult(r)
  }
  $('infoBody').addEventListener('input', e => {
    const key = e.target.dataset.buildDraft
    if (!key) return
    sectBuild.draft[key] = e.target.value
    updateBuildGain(e.target)
  })
  $('infoBody').addEventListener('submit', e => {
    const { buildDonate, kind } = e.target.dataset
    if (!buildDonate) return
    e.preventDefault()
    donateSectBuild(buildDonate, kind)
  })

  // 全部宗門的建築等級：套用到共用規則，讓畫面上的加成與伺服器一致
  function applySectBuildLv(levels) {
    if (!levels) return
    R.setSectBuild(levels)
    render()
    if (infoView() === 'character') renderInfo()
  }
  // 角色面板用：自己宗門已有的建築加成
  function sectBuildText(sect) {
    return R.SECT_BUILD.list.map(b => [b, R.sectBuildLv(sect.id, b.id)]).filter(([, lv]) => lv > 0)
      .map(([b, lv]) => `${b.name} ${lv} 級：${BONUS_TYPES[b.type](b.per * lv)}`).join('、') || '尚無建築加成'
  }

  function renderSect() {
    const sect = currentSect()
    const tab = sect || ['war', 'build'].includes(state.sectTab) ? state.sectTab : 'list'
    const options = sect ? [['mine', '本宗'], ['quests', '任務'], ['shop', '寶庫'], ['forge', '工坊']] : []
    options.push(['build', '宗門建築'], ['list', '宗門列表'], ['war', '⚔ 宗門爭鋒'])
    const tabs = `
      <div class="actions" style="justify-content:flex-start;flex-wrap:wrap;gap:6px;margin-bottom:14px">
        ${options.map(([k, label]) =>
          `<button type="button" class="small-btn" data-sect-tab="${k}" style="${tab === k ? 'background:color-mix(in oklch, var(--primary) 20%, transparent)' : ''}">${label}</button>`).join('')}
      </div>`
    let body = ''
    if (tab === 'war') return tabs + (sect ? `${R.skillV2() ? `<p class="xs">本週滿 50 分可得宗印 1 枚，目前宗印 ${state.secret?.seal?.[sect.id] || 0} 枚。</p>` : ''}<div id="sectWar" class="xs">${renderSectWar(warSession)}</div>` : '<p>加入宗門才能參加宗門爭鋒</p>')
    if (tab === 'build') return tabs + (sect ? `<div id="sectBuild">${renderSectBuild()}</div>` : '<p>加入宗門後才能參與宗門共建</p>')
    if (tab === 'mine') body = renderSectMine(sect)
    else if (tab === 'quests') body = renderSectQuests(sect)
    else if (tab === 'shop') body = renderSectShop(sect)
    else if (tab === 'forge') body = renderSectForge(sect)
    else body = renderSectList()
    return tabs + body
  }

  function renderSectMine(s) {
    const home = R.sectHomeOf?.(s.id)
    const mapName = home && typeof wmCellOf === 'function' && wmCellOf(home.map)?.name
    if (home && !mapName && typeof wmLoad === 'function') {
      wmLoad().then(ok => {
        const label = $('sectHomeMap')
        if (ok && label?.dataset.map === home.map && typeof wmCellOf === 'function')
          label.textContent = wmCellOf(home.map)?.name || '第二圈野外'
      })
    }
    const info = [['陣營', SECT_ALIGNS[s.align].label], ['掌門', s.master], ['貢獻', state.contribution.toLocaleString()], ['進行中任務', `${Object.keys(state.quests).length} / ${MAX_ACTIVE_QUESTS}`]]
    return `
      <div class="card" style="margin-bottom:12px">
        <span class="bold" style="font-size:16px">${s.name}</span>${alignTag(s)}
        <p class="xs muted" style="margin-top:6px;line-height:1.7">${s.desc}</p>
        ${home ? `<p class="xs" style="margin:8px 0;line-height:1.7;overflow-wrap:anywhere">${esc(home.name)}僅限本宗弟子進入。可步行至「<b id="sectHomeMap" data-map="${esc(home.map)}">${esc(mapName || '第二圈野外')}</b>」的入口，或在寶庫花 20 貢獻兌換宗門回程符直達。</p>
          ${state.inventory.sectScroll > 0 ? '<button type="button" class="small-btn" data-use-item="sectScroll">使用回程符</button>' : ''}` : ''}
        <h3 class="xs" style="margin-top:10px;color:var(--accent);letter-spacing:.2em">宗門特色</h3>
        <ul style="margin-top:4px">${s.bonuses.map((b) => `<li class="xs" style="color:var(--primary)">✦ ${BONUS_TYPES[b.type](b.value)}</li>`).join('')}</ul>
      </div>
      <dl class="sect-grid" style="margin-bottom:12px">${info.map(([k, v]) => `<div class="card"><dt class="xs muted">${k}</dt><dd class="bold">${v}</dd></div>`).join('')}</dl>
      <div class="card" style="margin-bottom:12px">
        <h3 class="xs" style="color:var(--accent);letter-spacing:.2em">宗門功法</h3>
        <ul style="margin-top:4px">${SKILLS.filter((k) => k.sect === s.id && k.grade === 'sect').map((k) => `<li class="xs" style="color:var(--primary)">✦ ${k.name}　<span class="muted">${skillEffectText(k)}</span></li>`).join('')}</ul>
      </div>
      <p class="xs muted" style="line-height:1.7;margin-bottom:10px">完成「任務」獲得貢獻，可在「寶庫」兌換本宗專屬天材地寶與高階功法，並在「工坊」煉製裝備。離開宗門貢獻將歸零，宗門功法會封存。</p>
      <button type="button" class="small-btn" data-sect-leave style="border-color:color-mix(in oklch, var(--destructive) 50%, transparent);color:var(--destructive)">離開宗門</button>`
  }

  function renderSectQuests(s) {
    const active = Object.keys(state.quests).length
    const cards = s.quests.map((q) => {
      let need, status
      const cdLeft = questCdLeft(q.id)
      if (cdLeft > 0) {
        need = q.type === 'kill' ? `擊殺 ${(monsterById(q.monster) || { m: { icon: '', name: q.monster } }).m.name} × ${q.qty}` : `上交 ${itemArt(q.item)} ${ITEMS[q.item].name} × ${q.qty}`
        status = `<span class="xs num" style="color:var(--muted-fg)">冷卻中 <span data-cd-until="${state.questCd[q.id]}">${fmtCd(cdLeft)}</span></span>`
      } else if (q.type === 'kill') {
        const info = monsterById(q.monster)
        const mName = info ? `${info.m.icon} ${info.m.name}` : q.monster
        const where = info ? `（${info.loc.name}，${REALMS[info.loc.reqRealm]}期可入）` : ''
        const accepted = q.id in state.quests
        const prog = state.quests[q.id] || 0
        need = `擊殺 ${mName} × ${q.qty}${where}`
        status = !accepted
          ? `<button type="button" class="small-btn" data-quest-accept="${q.id}" ${active >= MAX_ACTIVE_QUESTS ? 'disabled title="擊殺任務最多同時接 ' + MAX_ACTIVE_QUESTS + ' 個"' : ''}>接取</button>`
          : `<span class="xs num" style="color:${prog >= q.qty ? 'var(--accent)' : 'var(--muted-fg)'}">${prog} / ${q.qty}</span>
             ${prog >= q.qty ? `<button type="button" class="small-btn" data-quest-done="${q.id}">交付</button>` : ''}
             <button type="button" class="small-btn" data-quest-abandon="${q.id}">放棄</button>`
      } else {
        const def = ITEMS[q.item], have = state.inventory[q.item] || 0
        need = `上交 ${itemArt(q.item)} ${def.name} × ${q.qty}`
        status = `<span class="xs num" style="color:${have >= q.qty ? 'var(--accent)' : 'var(--muted-fg)'}">持有 ${have} / ${q.qty}</span>
                  <button type="button" class="small-btn" data-quest-done="${q.id}" ${have >= q.qty ? '' : 'disabled'}>上交</button>`
      }
      return `
        <li class="card">
          <div class="row" style="align-items:baseline"><span class="bold">${q.name}</span><span class="xs muted">${q.type === 'kill' ? '討伐' : '上交'} · 冷卻 ${q.cd || 0} 分</span></div>
          <p class="xs muted" style="margin-top:4px">${q.desc}</p>
          <p class="xs" style="margin-top:6px">${need}</p>
          <p class="xs" style="margin-top:2px;color:var(--accent)">獎勵：${rewardText(q.reward)}</p>
          <div class="actions" style="justify-content:flex-start;align-items:center;gap:8px;margin-top:8px">${status}</div>
        </li>`
    }).join('')
    return `
      <p class="xs muted" style="margin-bottom:10px">貢獻：<span class="bold num" style="color:var(--accent)">${state.contribution.toLocaleString()}</span>　任務可重複完成，但每個任務完成後都有冷卻時間；討伐任務需先接取（同時最多 ${MAX_ACTIVE_QUESTS} 個）。</p>
      <ul class="stack">${cards}</ul>`
  }

  function renderSectShop(s) {
    const cards = s.shop.map(({ item, cost }) => {
      const def = ITEMS[item]
      return `
        <li class="item-card">
          <div class="item-icon">${itemArt(item)}</div>
          <div class="col" style="flex:1;min-width:0">
            <div class="row" style="align-items:baseline"><span class="bold">${gearName(item)}</span><span class="xs muted">${craftStock(item)}</span></div>
            <span class="xs" style="color:${rarityColor(def.rarity)}">${def.rarity}${def.sect ? ' · 本宗專屬' : ''}</span>
            ${itemInfo(item)}
            <div class="actions" style="justify-content:flex-start;margin-top:6px">
              <button type="button" class="small-btn" data-sect-buy="${item}" ${state.contribution >= cost ? '' : 'disabled'}>兌換（${cost} 貢獻）</button>
            </div>
          </div>
        </li>`
    }).join('')
    const skillCards = SKILLS.filter((k) => k.grade === 'advanced' && k.sect === s.id).map((k) => {
      const learned = !!state.learned[k.id]
      return skillCard(k, `
        <div class="actions" style="justify-content:flex-start;margin-top:6px">
          ${learned ? '<span class="xs" style="color:var(--primary)">已習得</span>' : `<button type="button" class="small-btn" data-sect-skill="${k.id}" ${state.contribution >= k.shopCost ? '' : 'disabled'}>兌換（${k.shopCost} 貢獻）</button>`}
        </div>`, false)
    }).join('')
    return `
      <p class="xs muted" style="margin-bottom:10px">貢獻：<span class="bold num" style="color:var(--accent)">${state.contribution.toLocaleString()}</span></p>
      <ul class="item-list">${cards}</ul>
      <h3 class="panel-title" style="font-size:12px;margin:18px 0 8px">高階功法</h3>
      <p class="xs muted" style="line-height:1.7;margin-bottom:10px">兌換後永久習得，但只有身在「${s.name}」門下才能施展；改投他派會封存，重回本宗即可再用。</p>
      <ul class="stack">${skillCards}</ul>`
  }

  function renderSectList() {
    const groups = Object.entries(SECT_ALIGNS).map(([key, a]) => {
      const list = SECTS.filter((s) => s.align === key).map((s) => {
        const mine = state.sect === s.id
        return `
          <li class="card sect-card ${mine ? 'selected' : ''}">
            <div class="row" style="align-items:flex-start">
              <div class="col" style="min-width:0">
                <span class="bold">${s.name}</span>
                <span class="xs muted" style="margin-top:4px;line-height:1.6">${s.desc}</span>
                <span class="xs" style="color:var(--accent);margin-top:4px">${bonusText(s)}</span>
              </div>
              ${mine ? '<span class="xs" style="color:var(--primary);white-space:nowrap">目前宗門</span>' : `<button type="button" class="small-btn" data-sect="${s.id}">${state.sect ? '改投' : '拜入'}</button>`}
            </div>
          </li>`
      }).join('')
      return `<h3 class="panel-title" style="font-size:12px;margin:14px 0 8px;color:${a.color}">${a.label}</h3><ul class="stack">${list}</ul>`
    }).join('')
    return `${state.sect ? '' : '<p class="xs muted" style="line-height:1.7">你目前是散修。拜入宗門即可獲得宗門特色狀態，並能承接宗門任務、以貢獻兌換天材地寶。</p>'}${groups}`
  }

  function refreshSect() { render(); if (infoView() === 'sect') renderInfo() }

  // 角色分頁：目前宗門特色與增益狀態
  // 已穿戴裝備的加成總覽
  function gearSummary() {
    const types = Object.keys(BONUS_TYPES).filter((t) => gearBonus(t) > 0)
    return types.length ? types.map((t) => BONUS_TYPES[t](gearBonus(t))).join('、') : '尚未穿戴裝備'
  }
  function renderStatus() {
    const s = currentSect()
    const pet = activePet()
    const tpl = pet && petTpl(pet)
    const trait = petTraitLabel(tpl)
    const buffs = Object.entries(state.buffs).map(([k, b]) => `${buffText(k, b, ' ')}（剩 ${b.left} 息）`)
    if (state.breakBonus) buffs.push(`下一次突破機率 +${Math.round(state.breakBonus * 100)}%`)
    const warBonus = R.sectWarText?.(state)
    if (warBonus) buffs.push(esc(warBonus))
    return `
      <div class="card" style="margin-top:16px">
        <h3 class="xs" style="color:var(--accent);letter-spacing:.2em">宗門特色</h3>
        <p class="xs" style="margin-top:4px;line-height:1.7">${s ? `${s.name}：${bonusText(s)}` : '散修，無宗門加成'}</p>
        ${s ? `<h3 class="xs" style="color:var(--accent);letter-spacing:.2em;margin-top:10px">宗門建築</h3>
        <p class="xs" style="margin-top:4px;line-height:1.7">${sectBuildText(s)}</p>` : ''}
        <h3 class="xs" style="color:var(--accent);letter-spacing:.2em;margin-top:10px">裝備加成</h3>
        <p class="xs" style="margin-top:4px;line-height:1.7">${gearSummary()}</p>
        ${trait ? `<p class="xs pet-trait"><strong>${esc(tpl.name)}</strong> ${esc(trait)}</p>` : ''}
        <h3 class="xs" style="color:var(--accent);letter-spacing:.2em;margin-top:10px">增益狀態</h3>
        <p class="xs muted" style="margin-top:4px;line-height:1.7">${buffs.join('<br>') || '無'}</p>
      </div>`
  }

  const srvNow = () => Date.now() + ((typeof net !== 'undefined' && net && net.offset) || 0)
  const questCdLeft = (qid) => Math.max(0, ((state.questCd || {})[qid] || 0) - srvNow())   // 毫秒
  const fmtCd = (ms) => { const t = Math.ceil(ms / 1000), h = Math.floor(t / 3600), m = Math.floor((t % 3600) / 60), sec = t % 60; return h ? `${h}時${String(m).padStart(2, '0')}分` : `${m}:${String(sec).padStart(2, '0')}` }
  const findQuest = (qid) => { const s = currentSect(); return s ? s.quests.find((q) => q.id === qid) : null }
  // 擊殺妖獸時推進討伐任務

  function renderSkills() {
    $('skills').innerHTML = usableSkills().map((s, i) => {
      const cd = state.cooldowns[s.id] || 0
      const locked = (s.req || 0) > state.realm
      const disabled = cd > 0 || state.mp < uiSkillStats(s).cost || locked
      const g = panelGrade(s.grade)
      return `
        <li><button type="button" class="skill" data-skill="${i}" ${disabled ? 'disabled' : ''} title="${s.name}：${skillEffectText(s)}"
            aria-label="${s.name}，消耗 ${uiSkillStats(s).cost} 靈力${cd > 0 ? `，冷卻 ${cd} 秒` : ''}${locked ? `，需${REALMS[s.req]}期` : ''}">
          <span class="seal skillFrame" aria-hidden="true" style="color:${g.color};border-color:${g.color}">${panelSkillIcon(s)}</span>
          <span class="skill-text"><span class="bold">${s.name}</span><span class="xs muted">${locked ? `需${REALMS[s.req]}期` : `${uiSkillStats(s).cost} 靈力`} · <kbd>${keyText(String(i + 1))}</kbd></span></span>
          ${cd > 0 ? `<span class="cd" aria-hidden="true">${cd}</span>` : ''}
        </button></li>`
    }).join('')
  }

  function render() {
    const req = required()
    const ready = state.xp >= req
    const progress = Math.min(1, state.xp / req)

    const sect = currentSect()
    $('sectBadge').textContent = sect ? `${sect.name} · 門下弟子` : '散修'
    $('playerName').textContent = pname()
    $('realmLine').textContent = `${REALMS[state.realm]}期 · 第${NUM[state.layer - 1]}層`
    setBar('hpBar', 'hpVal', state.hp, maxHp())
    setBar('mpBar', 'mpVal', state.mp, maxMp())
    $('stones').textContent = state.stones.toLocaleString()
    $('jade').textContent = state.jade.toLocaleString()

    const core = $('core')
    core.classList.toggle('ready', ready)
    core.classList.toggle('secluded', state.secluded)
    const ring = $('ring')
    ring.setAttribute('stroke-dasharray', CIRC)
    ring.setAttribute('stroke-dashoffset', CIRC * (1 - progress))
    ring.setAttribute('stroke', ready ? 'var(--accent)' : 'var(--primary)')
    $('coreRealm').textContent = REALMS[state.realm]
    $('coreLayer').textContent = `第${NUM[state.layer - 1]}層`
    $('coreXp').textContent = `修為 ${Math.floor(state.xp)} / ${req}`
    // 【渡劫】第九層晉入下一境界改走雷劫：按鈕改成「⚡ 渡劫」、不顯示成功率，下方改列渡劫說明
    const trib = !!(R.tribNeeded && R.tribNeeded(state))
    const bl = $('breakLabel')
    if (bl) bl.textContent = trib ? '⚡ 渡劫' : '突破'
    $('chance').textContent = trib ? '' : Math.round(chance() * 100) + '%'
    $('chance').hidden = trib
    const tInfo = $('tribInfo')
    if (tInfo) {
      tInfo.hidden = !trib
      if (trib) {
        const t = (R.TRIB && R.TRIB[Math.min(R.TRIB.length - 1, Math.max(0, state.realm))]) || {}
        const guard = Math.round((R.tribGuard ? R.tribGuard(state) : 0) * 100)
        const html = [
          `⚡ 大境界瓶頸：需渡過 <b>${t.secs || '?'}</b> 秒雷劫，晉入 <b>${REALMS[state.realm + 1] || ''}</b> 期`,
          `🛡 雷劫減傷 <b>${guard}%</b>（破境丹、渡劫靈符與裝備的突破加成會轉為雷劫減傷，最高 60%）`,
          '⚠ 失敗會損失一半修為，30% 機率跌回第八層',
        ]
        if (!ready) html.push('<span class="trib-warn">修為尚未圓滿</span>')
        const s = html.map((x) => `<div>${x}</div>`).join('')
        if (tInfo.dataset.html !== s) { tInfo.dataset.html = s; tInfo.innerHTML = s }   // 內容沒變就不重繪
      }
    }

    $('btnCultivate').disabled = state.mp < cultCost() || ready
    $('btnBreak').disabled = !ready
    const sec = $('btnSeclude')
    sec.textContent = state.secluded ? '出關' : '閉關'
    sec.setAttribute('aria-pressed', state.secluded)
    const buffs = Object.entries(state.buffs).map(([k, b]) => `${buffText(k, b)}(${b.left})`)
    if (state.breakBonus) buffs.push(`突破+${Math.round(state.breakBonus * 100)}%`)
    const hint = trib
      ? (ready ? '修為已圓滿，可以前往渡劫台迎接雷劫！' : '擊殺妖獸、服用丹藥、擊敗 BOSS 累積修為；修為圓滿方可渡劫')
      : (ready ? '修為已圓滿，可以衝擊瓶頸！' : '擊殺妖獸、服用丹藥、擊敗 BOSS 累積修為；修為圓滿方可突破')
    $('coreHint').textContent = hint + (buffs.length ? ` ｜ 增益：${buffs.join('、')}` : '')

    renderSkills()
    if (bagOpen()) renderBagPanel()
    if (infoView() === 'codex' && codexSnapshot !== codexVersion()) renderInfo()
    // 拍賣場／戰鬥中的畫面需要每秒即時更新，其餘分頁（背包、交易所…）的刷新由各自的操作函式自行呼叫 renderInfo()
    if (infoView() === 'realm' && state.battle) renderInfo()
  }









  // 妖獸反擊；玩家倒下回傳 true（已處理敗北）
  // mult：傷害倍率（普通攻擊 = 1）；skill：以功法出手時帶入


  // 圖鑑只在紀錄或稱號變動時跟著常駐介面更新。
  let codexBook = 'm', codexEntry = '', codexSnapshot, codexMonsters, codexLoading = false
  const codexVersion = () => JSON.stringify([state.title, state.codex, state.karma])
  const codexNames = { m: '妖獸', g: '採集', c: '煉製' }
  const codexSpecies = new Map(R.CODEX_MON.map(mon => [mon.name, mon]))

  function codexArt(mon) {
    const key = typeof mobSheetKey === 'function' && mobSheetKey(mon)
    if (!key) return mon.icon
    // 動作圖為四欄三列，圖片載入成功才蓋住原本的圖示。
    return `<span class="codexSprite">${mon.icon}<img alt="" src="/hd2d/art/mon-${esc(key)}.png"></span>`
  }

  function codexDetail(id, count) {
    const mon = codexSpecies.get(id)
    if (codexBook !== 'm') return `<b>${ITEMS[id].name}</b>${itemInfo(id)}`
    const data = codexMonsters?.[id]
    let html = `<b>${id} · ${REALMS[mon.realm]}期</b>　已擊敗 ${count}`
    if (data) {
      html += `<div>出沒地圖　${esc(data.maps.join('、'))}</div>
        <div>氣血 ${esc(data.hp)}　攻擊 ${esc(data.atkMin)}～${esc(data.atkMax)}　修為 ${esc(data.exp)}</div>`
    }
    // 伺服器只回傳擊敗數達門檻的掉落資訊，其餘為 null，一律顯示解鎖提示。
    if (count < R.CODEX_DETAIL || (data && !Array.isArray(data.loot)))
      return html + `<div>再擊敗 ${Math.max(R.CODEX_DETAIL - count, 1)} 隻解鎖掉落資訊</div>`
    if (!data) return html
    return html + '<b>掉落資訊</b>' + (data.loot.map(l =>
      `<div class="lifeRow">${esc(ITEMS[l.item]?.name || l.item)}<span>${Number((l.chance * 100).toFixed(6))}%</span></div>`
    ).join('') || '　無')
  }

  function renderCodex() {
    codexSnapshot = codexVersion()
    const stats = R.codexStats(state), titles = (R.titlesOf || R.codexTitles)(state)
    const title = titles.length ? `<label>稱號 <select id="codexTitle"><option value="">不顯示</option>${titles.map(t =>
      `<option ${state.title === t ? 'selected' : ''}>${esc(t)}</option>`).join('')}</select></label>` : '收集圖鑑或累積善惡值可獲得稱號'
    const tabs = Object.entries(codexNames).map(([book, name]) =>
      `<button class="small-btn" data-book="${book}" aria-pressed="${book === codexBook}">${name}<br>已登錄 ${stats[book].join('／')}</button>`).join('')
    const counts = state.codex?.[codexBook] || {}
    const verb = { m: '已擊敗', g: '已採', c: '已煉' }[codexBook]
    const groups = R.CODEX_GROUPS.filter(g => g.book === codexBook).map(g => {
      const n = g.ids.filter(id => counts[id] > 0).length
      const bonus = g.book === 'm' ? '野外攻擊傷害 +' : g.name + (g.book === 'g' ? '時間 −' : '成功率 +')
      const done = R.codexDone(state, g.id)
      const cells = g.ids.map(id => {
        if (!counts[id]) return '<button disabled><span class="codexShadow">♟</span>？？？</button>'
        const monster = g.book === 'm'
        return `<button data-entry="${id}" aria-expanded="${codexEntry === id}">
          ${monster ? codexArt(codexSpecies.get(id)) : itemArt(id)}
          <b>${monster ? id : ITEMS[id].name}</b>${verb} ${counts[id]}</button>
          ${codexEntry === id ? `<div class="codexDetail">${codexDetail(id, counts[id])}</div>` : ''}`
      }).join('')
      return `<section class="card lifeCard"><div class="lifeRow"><b>${g.name}　${n}／${g.ids.length}</b>
        <span>${bonus}${g.bonus.val * 100}%</span>
        ${done ? `<strong class="codexGold">已集滿 · ${g.title}</strong>` : ''}</div>
        <div class="lifeTrack"><span style="width:${100*n/g.ids.length}%"></span></div>
        <div class="codexGrid">${cells}</div></section>`
    }).join('')
    return `<div class="codexHead">${title}<div>${tabs}</div></div>${groups}`
  }

  $('infoBody').addEventListener('load', e => {
    const img = e.target
    if (img.matches('.codexSprite img') && img.naturalWidth === 768 && img.naturalHeight === 432)
      img.parentElement.classList.add('loaded')
  }, true)

  $('infoBody').addEventListener('change', e => {
    if (e.target.id === 'codexTitle') act('setTitle', { title: e.target.value })
  })

  $('infoBody').addEventListener('click', async e => {
    const btn = e.target.closest('[data-book],[data-entry]')
    if (!btn || infoView() !== 'codex') return
    const { book, entry } = btn.dataset
    if (book) codexBook = book
    codexEntry = entry && entry !== codexEntry ? entry : ''
    renderInfo()
    $('infoBody').querySelector('.codexDetail')?.scrollIntoView({ block: 'nearest' })
    // 已有資料時，若本機擊敗數已達門檻但快取的掉落仍是 null，就重新抓一次。
    const cached = codexMonsters?.[codexEntry]
    const stale = cached && !Array.isArray(cached.loot) && (state.codex?.m?.[codexEntry] || 0) >= R.CODEX_DETAIL
    if (!codexEntry || codexBook !== 'm' || (codexMonsters && !stale) || codexLoading) return
    // 詳細資料需要登入憑證；離線（沒有 token）時不發請求，保留本機圖鑑。
    if (!net.token) return
    codexLoading = true
    try {
      const res = await fetch('/api/codex?token=' + encodeURIComponent(net.token))
      const data = res.ok && await res.json()
      if (data.ok && data.mon) codexMonsters = data.mon
    } catch {
      // 舊版伺服器沒有詳細資料，保留本機圖鑑。
    } finally { codexLoading = false }
    if (codexMonsters && infoView() === 'codex' && codexBook === 'm' && codexEntry) {
      renderInfo()
      $('infoBody').querySelector('.codexDetail')?.scrollIntoView({ block: 'nearest' })
    }
  })

  function skillDetails(s) {
    const known = R.knownSkills(state).includes(s)
    // 標籤已顯示形狀、上限與時間，保留倍率、衰減和地面每秒上限。
    const text = R.skillText(state, s.id)
      .replace(/^(?:單體射程|連鎖首擊|射程|自身|直線長|扇形長)[^，。]*(?:，(?:每跳|圓形半徑)[\d.]+格)?，/, '')
      .replace(/，最多\d+隻/, '')
      .replace(/震波最多\d+隻，各/, '震波每隻')
      .replace(/，定身持續\d+秒/, '')
      .replace(/(減速\d+%)持續\d+秒/, '$1')
      .replace(/地面半徑[\d.]+格，持續\d+秒，/, '地面')
    const description = state.sect && !s.sect ? text.replace(/^入宗後不累積相生[，。]/, '') : text
    return `<div class="skillStudy">${known ? masteryLine(s.id) : ''}
      <div>${description}</div>
      ${s.id === 'xsKuang' ? `<label class="offerChoice"><input type="checkbox" data-skill-offer ${skillOffer() ? 'checked' : ''}> <b>獻血</b>　交戰中施展時，扣 8% 目前氣血，直接集滿精血</label>` : ''}</div>`
  }
  function masteryLine(id) {
    const info = R.masteryInfo(state, id)
    const m = R.skillV2() ? {
      ...info, cur: Math.floor(info.cur), need: Math.floor(info.need), todayLeft: Math.floor(info.todayLeft)
    } : info
    return `<div class="studyLine"><b>第 ${m.layer} 層</b>
      <progress aria-label="熟練度" value="${m.need ? m.cur : 1}" max="${m.need || 1}"></progress>
      ${m.need ? m.cur + ' / ' + m.need : '已圓滿'}</div>
      ${m.need ? `<div class="muted">${m.todayLeft ? '今日還可累積 ' + m.todayLeft + ' 點' : '今日已達上限'}</div>` : ''}`
  }
  function studyIcon(i) {
    return `<span class="studyIcon" aria-hidden="true" style="background-position:${i % 8 * 100 / 7}% ${Math.floor(i / 8) * 50}%"></span>`
  }
  let heartBusy = false
  function heartSection(title, arts) {
    const r = R.resourceOf(state)
    return title('宗門玩法') + `<div class="tech skillStudy">${studyIcon(r.icon)}
      <div><b>${r.name}　${r.where === 'self' ? r.n + ' / ' + r.max : '見妖獸血條 · 上限 ' + r.max + ' 層'}</b><div>${r.desc}</div></div></div>` +
      title('心法') + '<ul class="stack">' + R.usableHearts(state).map(h => {
        const active = h.id === state.heart
        return `<li class="tech skillStudy">${heartIcon(h)}
          <div style="flex:1"><div class="studyLine"><b>${h.name}</b>
          ${active ? '<strong>運轉中</strong>' : `<button type="button" class="btn btn-gold" data-heart="${h.id}" ${heartBusy ? 'disabled' : ''}>運轉</button>`}</div>
          ${active ? R.heartInfo(state) : h.desc}${masteryLine(h.id)}</div></li>`
      }).join('') + arts.filter(a => a.kind === 'heart' && !a.got).map(lockedArt).join('') + '</ul>'
  }
  $('infoBody').addEventListener('change', e => {
    if (R.skillV2() && e.target.matches('[data-skill-offer]')) localStorage.setItem('skillOffer:' + net.name, e.target.checked ? '1' : '0')
  })
  $('infoBody').addEventListener('click', async e => {
    const btn = e.target.closest('[data-heart]')
    if (!btn || heartBusy || !R.skillV2()) return
    heartBusy = btn.disabled = true
    const cooldown = new Promise(resolve => setTimeout(resolve, 1000))
    try {
      const r = await api('heart', { id: btn.dataset.heart })
      if (r.ok) showResult(r)
      else {
        const error = document.createElement('div')
        error.setAttribute('role', 'alert')
        error.style.color = 'var(--destructive)'
        error.textContent = r.error || '心法切換失敗'
        const row = $('infoBody').querySelector(`[data-heart="${btn.dataset.heart}"]`)?.parentElement
        if (row?.nextElementSibling?.matches('[role=alert]')) row.nextElementSibling.remove()
        row?.after(error)
      }
    } finally {
      await cooldown
      heartBusy = false
      $('infoBody').querySelectorAll('[data-heart]').forEach(b => { b.disabled = false })
    }
  })

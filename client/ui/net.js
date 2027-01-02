// 連線層：API、即時推送、聊天、斷線提示
  function refreshAfterItem() {
    render()
    if (equipOpen()) renderEquipPanel()
    if (['market', 'auction', 'pets', 'sect'].includes(infoView())) renderInfo()
  }



  /* =========================================================
   * 連線層（ORPG）：登入、SSE 即時推送、聊天、共享拍賣、世界 Boss
   * 連線模式：登入後 net.token 才有值
   * ========================================================= */
  const net = { token: null, name: null, es: null, up: false, online: [], auctions: [], boss: null, chat: [], offset: 0, seenMail: new Set(), tickN: 0 }
  const isOnline = () => !!net.token
  // 【組隊】目前的隊伍：null 或 { leader, members: [{ name, realm, layer, hp, maxHp, map, mapName, x, y, online }] }。
  // 操作部會讀取這個變數（小地圖、頭頂名字顏色），名稱與格式不可更動。
  window.partyState = null
  const pname = () => net.name || (net.hero25Only ? '道友' : '雲逸')
  const serverNow = () => Date.now() + net.offset
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]))

  // 【多語言】玩家名字、聊天內容：顯示時不翻譯
  const rawText = (s) => `<span translate="no">${esc(s)}</span>`

  async function api(path, payload) {
    try {
      const r = await fetch('/api/' + path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(Object.assign({ token: net.token }, payload)) })
      const j = await r.json().catch(() => ({}))
      if (dc.since && !dc.fatal && net.up) hideDisconnect()   // 只有請求曾失敗、串流沒斷：請求成功即視為恢復
      if (!r.ok) return { ok: false, error: j.error || '請求失敗' }
      return j
    } catch (e) { if (net.token) showDisconnect(false); return { ok: false, error: '無法連線到伺服器' } }
  }
  // 存檔：伺服器若判定不合理會拒收（第一階段的存檔檢查），並傳回伺服器上的版本，這裡直接套用還原

  function setNet(up) {
    net.up = up
    I18N.keepNames([net.name, ...net.online.map((p) => p.name)])
    const b = $('netBadge'); if (!b) return
    b.textContent = up ? `在線 · ${net.online.length} 人` : '連線中…'
    b.style.color = up ? 'var(--primary)' : 'var(--destructive)'
  }



  /* ========== 斷線提醒視窗 ==========
   * 串流中斷時，瀏覽器會自動重連；超過 DC_GRACE 毫秒仍未恢復就彈出視窗，恢復連線後自動關閉。
   * 連線被伺服器判定失效（readyState = CLOSED，例如伺服器重啟）時立即彈出，只能重新整理。 */
  const DC_GRACE = 4000
  const dc = { el: null, timer: 0, fatal: false, since: 0, tm: 0 }
  function dcBuild() {
    if (dc.el) return dc.el
    const el = document.createElement('div')
    el.setAttribute('role', 'alertdialog'); el.setAttribute('aria-modal', 'true'); el.setAttribute('aria-labelledby', 'dcTitle')
    el.style.cssText = 'position:fixed;inset:0;z-index:90;display:none;align-items:center;justify-content:center;padding:16px;background:var(--modal-overlay);backdrop-filter:blur(3px)'
    el.innerHTML = `
      <div class="panel" style="width:min(380px,92vw);padding:24px;text-align:center">
        <div style="font-size:34px;line-height:1" aria-hidden="true">📡</div>
        <h2 id="dcTitle" class="panel-title" style="margin:10px 0 8px;font-size:16px">與天道的連線中斷</h2>
        <p id="dcMsg" class="xs" style="line-height:1.8;margin-bottom:6px"></p>
        <p id="dcTime" class="xs muted" style="margin-bottom:16px"></p>
        <div style="display:flex;gap:8px;justify-content:center;flex-wrap:wrap">
          <button type="button" class="btn btn-gold" id="dcReload">重新整理頁面</button>
          <button type="button" class="small-btn" id="dcClose">稍後再說</button>
        </div>
      </div>`
    document.body.appendChild(el)
    el.querySelector('#dcReload').addEventListener('click', () => location.reload())
    el.querySelector('#dcClose').addEventListener('click', () => { el.style.display = 'none' })
    dc.el = el
    return el
  }
  function dcPaint() {
    const el = dcBuild()
    el.querySelector('#dcMsg').innerHTML = dc.fatal
      ? '連線已被伺服器終止（可能是伺服器重啟或登入已失效）。<br>請重新整理頁面並重新登入。'
      : '正在嘗試自動重新連線……<br>連線期間你的角色無法同步，野外妖獸仍可能攻擊你。' +
        (/^mj\d/.test(town.curMap) ? '60 秒內重新連線會回到小秘境，超過就回到主城。' : '恢復後會回到主城。')   // 【小秘境】副本地圖 id 為 'mj' + 流水號
    el.querySelector('#dcTime').textContent = dc.since ? `已中斷 ${Math.max(1, Math.round((Date.now() - dc.since) / 1000))} 秒` : ''
    el.querySelector('#dcClose').style.display = dc.fatal ? 'none' : ''
  }
  function showDisconnect(fatal) {
    if (town.casting) roTip('無法連線到伺服器')
    if (town.casting || town.pending) roReset()
    if (!net.token) return
    if (!dc.since) dc.since = Date.now()
    if (fatal) {
      dc.fatal = true
      // 原生選角對話框會遮住必須重新登入的斷線提示。
      if ($('lookPicker')) closeLookPicker()
      hdDispose()
    }
    const open = () => { dc.timer = 0; closeInventoryWindows(); dcPaint(); dcBuild().style.display = 'flex'; if (!dc.tm) dc.tm = setInterval(dcPaint, 1000) }
    if (dc.fatal) { if (dc.timer) { clearTimeout(dc.timer); dc.timer = 0 } open(); return }
    if (!dc.timer && dc.el?.style.display !== 'flex') dc.timer = setTimeout(open, DC_GRACE)
  }
  function hideDisconnect() {
    if (dc.timer) { clearTimeout(dc.timer); dc.timer = 0 }
    if (dc.tm) { clearInterval(dc.tm); dc.tm = 0 }
    const was = dc.el && dc.el.style.display === 'flex'
    dc.since = 0; dc.fatal = false
    if (dc.el) dc.el.style.display = 'none'
    if (was) addLog('已重新連上伺服器。', 'success')
  }
  window.addEventListener('offline', () => showDisconnect(false))
  window.addEventListener('online', () => { if (dc.el && dc.el.style.display === 'flex' && !dc.fatal) dcPaint() })

  let realmNoticeMap = null
  function prepareChatOwner() {
    if (net.chatOwner !== net.name) {
      net.chatOwner = net.name
      net.chat = []
      town.hudLog = []
      clearLogNotices()
      $('log')?.replaceChildren()
      if ($('chatInput')) $('chatInput').value = ''
      if ($('worldChatError')) $('worldChatError').textContent = ''
      town.resetChat?.()
    }
  }
  function connectStream() {
    clearDummyPanel()
    net.chatCh = []
    const es = new EventSource('/api/stream?token=' + net.token + '&chat=2')
    net.es = es
    realmPending = null
    receiveHideRealm(undefined)
    es.addEventListener('hello', loadPolls)
    es.addEventListener('poll', loadPolls)
    const on = (ev, fn) => es.addEventListener(ev, (e) => { try { fn(JSON.parse(e.data)) } catch (err) {} })
    on('dummy', d => { if (es === net.es) showDummyStats(d) })
    on('gmStealth', d => { if (es === net.es && state.isGM) gmTravel.receive(d.on) })
    on('hideRealm', d => {
      if (es === net.es && typeof hideRealm === 'boolean') receiveHideRealm(d.on)
    })
    on('hello', (d) => {
      if (es !== net.es) return
      receiveHideRealm(d.hideRealm)
      gmTravel.receive(state.isGM ? d.gmStealth : undefined)
      net.chatCh = Array.isArray(d.chatCh) ? d.chatCh : []
      mergeChat(d.chat || [])
      if (es === net.es) receiveLookFlags(d)
      if (es === net.es) clearDummyPanel()
      // 同圖重連會換掉地圖物件，保留本次進圖的提示紀錄。
      if (d.town && realmNoticeMap && realmNoticeMap === town.map && d.here?.map.id === town.curMap) {
        realmNoticeMap = d.here.map
      }
      hideDisconnect(); if (d.town) { roReset(); town.map = town.townMap = d.town; town.curMap = 'town'; town.mobs = {}; town.players = {}; town.inited = false; townSetPlayers(d.pos); if (d.here) { town.map = d.here.map; town.curMap = d.here.map.id; town.me.x = d.here.x; town.me.y = d.here.y; town.inited = true; town.near = undefined } } net.offset = d.serverTime - Date.now(); net.online = d.online; net.auctions = d.auctions; net.boss = d.boss; partySet(d.party); setNet(true); applySectBuildLv(d.sectBuild); refreshNet('all'); loadSectBuild()
    })
    on('sectBuildLv', applySectBuildLv)   // 【宗門共建】全部宗門的建築等級
    on('sectBuild', (d) => {              // 【宗門共建】我的宗門有建築升級
      for (const [text, tone] of d?.logs || []) addLog(text, tone)
      loadSectBuild()
    })
    on('pos', (d) => townSetPlayers(d))
    on('state', (d) => {
      if (es !== net.es || !R.skillV2()) return
      if (d.state) applyServerState(d.state)
      for (const [text, tone] of d.logs || []) addLog(text, tone)
      render()
    })
    on('adv', ({ pending, state: sv }) => {
      if (es !== net.es) return
      applyServerState({ ...sv, adv: { ...(sv?.adv || state.adv), pending } })
      adventureUI()
      render()
    })
    on('mon', (d) => townSetMobs(d))
    on('dot', d => { if (R.skillV2() && typeof roDot === 'function') roDot(d) })
    on('foefx', d => { if (R.skillV2() && typeof roFoeFx === 'function') roFoeFx(d) })
    on('swing', data => { if (typeof onSwing === 'function') onSwing(data) })
    on('hit', (d) => fieldHit(d))
    on('corpse', d => { if (typeof corpseAdd === 'function') corpseAdd(d) })
    on('killSkip', d => {
      if (d.why === 'idle') addLog('閒置過久，未分得隊伍收益', 'danger')
    })
    on('kill', d => {
      fieldKill(d)
      const realm = d.share?.realm
      if (Number.isFinite(realm) && realm < 1 && town.map !== realmNoticeMap) {
        realmNoticeMap = town.map
        addLog(`此地境界過高，修為僅得 ${Math.round(realm * 100)}%`, 'danger')
      }
    })
    on('defeat', (d) => fieldDefeat(d))
    on('tower', (d) => towerUpdate(d))   // 【試煉塔】
    on('bcast', (d) => towerBossCast(d))   // 【試煉塔 BOSS】開始施法
    on('bfx', (d) => towerBossFx(d))       // 【試煉塔 BOSS】技能生效
    on('bmax', (d) => towerBossMax(d))     // 【試煉塔 BOSS】血量上限與剩餘時間
    on('mijingAsk', (d) => mijingUI.ask(d))        // 【小秘境】隊長邀請一起進入
    on('mijingWait', (d) => mijingUI.wait(d))      // 【小秘境】隊友的回覆（隊長收到）
    on('warp', (d) => { mijingUI.warped(); window.applyWarp?.(d) })   // 【小秘境】開門進入、結束送回
    on('mijing', (d) => mijingUI.status(d))        // 【小秘境】波次、剩餘妖獸與結束時間
    on('mijingDone', (d) => mijingUI.done(d))      // 【小秘境】通關或時間到
    on('cast', (d) => roOtherCast(d))     // 【RO 操作】其他玩家的詠唱條
    on('presence', (d) => { net.online = d; setNet(true); refreshNet('presence') })
    on('chat', m => {
      if (es !== net.es || !mergeChat([m])) return
      if (!partySame(m.from, net.name)) town.chatUnread?.(m.ch)
      refreshNet('chat')
    })
    on('auctions', (d) => { net.auctions = d; refreshNet('auctions') })
    on('boss', (d) => { net.boss = d; refreshNet('boss') })
    on('party', (d) => partySet(d))                  // 【組隊】隊伍狀態（沒有隊伍為 null）
    on('partyInvite', (d) => partyInviteShow(d))
    on('partyApply', (d) => partyApplyShow(d))
    on('partyDeclined', (d) => addLog(`「${d.name}」婉拒了組隊邀請。`, 'normal', 'info'))
    on('partyKicked', () => addLog('你被移出了隊伍。', 'danger', 'info'))
    on('mail', (d) => { if (d.state) applyServerState(d.state); applyMail(d.mail) })
    es.onerror = () => {
      if (es === net.es) clearDummyPanel()
      setNet(false)
      if (es.readyState === EventSource.CLOSED) { addLog('與伺服器的連線已中斷，請重新整理頁面並重新登入。', 'danger'); showDisconnect(true) }
      else showDisconnect(false)   // 瀏覽器會自動重連；超過寬限時間仍未恢復才彈窗
    }
  }

  function refreshNet(kind) {
    // 推播時保留原本的輸入欄位，避免手機鍵盤收起。玩家操作仍直接呼叫 renderInfo。
    const active = document.activeElement
    if ($('infoBody').contains(active) && active.matches('[data-batch],[data-craft-aura]')) {
      updateCaveTimers(true)
      return
    }
    if (kind === 'chat') { if (infoView() === 'world') updateChat(); return }
    if (kind === 'presence') { if (infoView() === 'world') updateOnline(); return }
    if (kind === 'auctions') { if (infoView() === 'auction') renderInfo(); return }
    if (kind === 'boss') { if (infoView() === 'boss') renderInfo(); return }
    renderInfo()
  }

  // 【組隊】招募公告與隊伍聊天的內容，世界面板與左下聊天視窗共用；一般訊息回傳空字串
  const chatLabels = { world:'世界', trade:'交易', recruit:'招募', sect:'宗門', party:'隊伍', whisper:'密語', sys:'天道', quiet:'進出', log:'日誌' }
  function mergeChat(messages) {
    const ids = new Set(net.chat.map(m => m.id))
    let changed = false
    for (const m of messages) {
      m.ch ||= m.sys ? 'sys' : m.recruit ? 'recruit' : m.party ? 'party' : m.to ? 'whisper' : 'world'
      m.id ??= JSON.stringify([m.t,m.ch,m.from,m.to,m.text])
      if (ids.has(m.id)) continue
      ids.add(m.id)
      net.chat.push(m)
      changed = true
    }
    if (changed) {
      const counts = new Map()
      net.chat.sort((a,b) => b.t - a.t)
      net.chat = net.chat.filter(m => {
        const key = m.quiet ? 'quiet' : m.ch
        counts.set(key, (counts.get(key) || 0) + 1)
        return counts.get(key) <= 80
      }).sort((a,b) => a.t - b.t)
      town.chatSig = null
    }
    return changed
  }
  function chatHtml(m) {
    const ch = m.quiet ? 'quiet' : m.ch
    const tag = `<b class="chatTag" data-tone="${esc(ch)}">${ch === 'world' ? '閒聊' : esc(chatLabels[ch])}</b> `
    if (m.sys || ch === 'sys') return tag + esc(m.text)
    if (ch === 'log') return tag + `<span style="color:${ORPG_TONE[m.tone] || ORPG_TONE.normal}">${esc(m.text)}</span>`
    const name = (n, official = false) => {
      const label = official ? '官方GM' : esc(n)
      if (partySame(n, net.name)) return official ? `<span class="gmBadge">${label}</span>` : rawText(n)
      return `<button type="button" class="chatName${official ? ' gmBadge' : ''}" data-chat-name="${esc(n)}" translate="no">${label}</button>`
    }
    let html = tag + name(m.from, m.gm === true) + (m.to ? ' → ' + name(m.to) : '') + '：' + rawText(m.text)
    if (m.recruit) {
      const {leader,n,max} = m.recruit
      html += `（${esc(n)}/${esc(max)}）`
      if (!window.partyState && !partySame(leader, net.name)) html += ` <button type="button" class="small-btn recruitBtn" data-party-apply="${esc(leader)}">申請加入</button>`
    }
    return html
  }
  function updateChat() {
    const el = $('chatLog')
    if (!el) return
    const follow = el.scrollHeight - el.scrollTop - el.clientHeight <= 8
    el.innerHTML = net.chat.filter(m => m.ch === 'world').map(m =>
      `<li>${new Date(m.t).toTimeString().slice(0,5)} ${chatHtml(m)}</li>`).join('')
    if (follow) el.scrollTop = el.scrollHeight
  }
  let hideRealm, realmPending = null
  function canHideRealm() {
    return net.token && !net.gm && !state.isGM && typeof hideRealm === 'boolean'
  }
  function receiveHideRealm(on) {
    hideRealm = on
    // 避免較晚返回的 HTTP 回應覆蓋其他分頁的操作。
    if (realmPending) realmPending.synced = true
    paintHideRealm()
  }
  function paintHideRealm() {
    const btn = $('hideRealmSwitch')
    if (!btn) return
    btn.parentElement.hidden = !canHideRealm()
    btn.setAttribute('aria-checked', String(hideRealm === true))
    btn.setAttribute('aria-disabled', String(!!realmPending))
    btn.lastElementChild.textContent = hideRealm ? '已開啟' : '已關閉'
  }
  document.addEventListener('click', async e => {
    if (!e.target.closest('#hideRealmSwitch') || realmPending || !canHideRealm()) return
    const request = { synced: false }
    realmPending = request
    paintHideRealm()
    const r = await api('hide-realm', { on: !hideRealm })
    if (realmPending !== request) return
    realmPending = null
    if (!r?.ok || typeof r.on !== 'boolean') addLog(r?.error || '隱藏修為設定失敗', 'danger')
    else if (!request.synced) hideRealm = r.on
    paintHideRealm()
  })

  function updateOnline() {
    const el = $('onlineList'); if (!el) return
    $('onlineCount').textContent = `（${net.online.length}）`
    el.innerHTML = net.online.map((p) => {
      const me = p.name.toLowerCase() === (net.name || '').toLowerCase()
      const sect = (SECTS.find((s) => s.id === p.sect) || {}).name || ''
      return `<li class="row xs"><span><span class="bold" style="font-size:13px" translate="no">${esc(p.name)}</span> <span class="muted">${p.hidden ? '修為已隱藏' : `${REALMS[p.realm] || ''}期第${NUM[p.layer - 1] || ''}層`} ${sect}</span></span>${me ? '<span class="muted">你</span>' : `<span style="display:flex;flex-wrap:wrap;justify-content:flex-end;gap:6px"><button type="button" class="small-btn" data-whisper="${esc(p.name)}">密語</button>${partyHas(p.name) ? '' : `<button type="button" class="small-btn" data-party-invite="${esc(p.name)}">組隊</button>`}</span>`}</li>`
    }).join('')
  }
  let polls = null, pollRequest = 0, pollDeadline = Infinity
  const pollEnded = p => p.closed || p.end <= serverNow()

  async function loadPolls() {
    const request = ++pollRequest
    const r = await api('poll/list', {})
    if (request !== pollRequest) return
    if (!Array.isArray(r.polls)) {
      addLog(r.error || '公投清單載入失敗', 'danger')
      if (!polls) polls = []
    } else polls = r.polls
    updatePolls()
  }

  function pollTime(p) {
    if (pollEnded(p)) return '已結束'
    const minutes = Math.ceil((p.end - serverNow()) / 60000)
    return `剩餘 ${Math.floor(minutes / 60)} 小時 ${minutes % 60} 分`
  }

  // 世界圖示紅點：築基期以上，且有進行中、自己還沒投的公投
  function updatePollDot() {
    const pending = state.realm >= 1 && polls.some(p => !pollEnded(p) && p.mine == null)
    document.querySelector('[data-orpg="world"]')?.classList.toggle('pollPending', pending)
  }

  function updatePolls() {
    const active = polls.filter(p => !pollEnded(p))
    pollDeadline = Math.min(Infinity, ...active.map(p => p.end))
    updatePollDot()
    if ($('worldPolls')) $('worldPolls').innerHTML = pollCards(false)
    if ($('gmPolls')) $('gmPolls').innerHTML = pollCards(true)
  }

  setInterval(() => {
    if (serverNow() >= pollDeadline) {
      updatePolls()
      loadPolls()
    }
    if (polls) updatePollDot()   // 境界提升或選單較晚建立時也能跟上
    document.querySelectorAll('[data-poll-time]').forEach(el => {
      const p = polls[el.dataset.pollTime]
      if (p) el.textContent = pollTime(p)
    })
  }, 1000)

  function pollCards(gm) {
    if (!polls) return '載入中…'
    return polls.map((p, i) => {
      const ended = pollEnded(p)
      const hint = ended ? '' : state.realm < 1 ? '築基期以上才能投票' :
        p.mine == null ? '投票後可查看結果' : '點選其他選項即可改票'
      const votes = (index) => {
        const count = p.counts?.[index] ?? 0
        const percent = p.total ? Math.round(count * 1000 / p.total) / 10 : 0
        return `<span>${count} 票（${percent}%）</span><progress max="100" value="${percent}"></progress>`
      }
      // 伺服器對 GM 永遠回傳 counts，管理區直接列出票數
      const controls = gm ? p.options.map((label, index) => `<div class="pollChoice">${esc(label)}${votes(index)}</div>`).join('') + `<div class="actions">
        ${ended ? '' : '<button type="button" class="small-btn" data-poll-action="close">提前結束</button>'}
        <button type="button" class="small-btn" data-poll-action="delete">刪除</button></div>` :
        `<small>${hint}</small>` + p.options.map((label, index) => {
          const chosen = p.mine === index
          const result = (ended || p.mine != null) && p.counts ? votes(index) : ''
          return `<button type="button" class="small-btn pollChoice" data-poll-action="vote" data-option="${index}"
            ${ended || chosen || state.realm < 1 ? 'disabled' : ''}>${esc(label)} ${chosen ? '✓ 你的選擇' : ''}${result}</button>`
        }).join('')
      return `<article class="card stack" data-poll-id="${esc(p.id)}"><strong>${esc(p.title)}</strong>
        <small><span data-poll-time="${i}">${pollTime(p)}</span> · 共 ${Number(p.total)} 票</small>
        <p>${esc(p.desc || '')}</p>${controls}</article>`
    }).join('') || '<p class="xs muted">目前沒有公投。</p>'
  }

  document.addEventListener('click', async e => {
    const btn = e.target.closest('[data-poll-action]')
    if (!btn) return
    const action = btn.dataset.pollAction
    const p = polls.find(item => String(item.id) === btn.closest('[data-poll-id]').dataset.pollId)
    if (!p || (action === 'delete' && !await panelConfirm(`確定刪除「${p.title}」？`))) return
    btn.disabled = true
    const vote = action === 'vote'
    const option = Number(btn.dataset.option)
    const r = vote ? await api('poll/vote', { id: p.id, option }) :
      await api('gm/poll/' + action, { id: p.id })
    btn.disabled = false
    if (r.error || r.ok === false) addLog(r.error || '公投操作失敗', 'danger')
    if (vote && r.ok && r.poll) {
      polls = polls.map(item => item.id === p.id ? r.poll : item)
      updatePolls()
      if (p.mine != null) addLog(`已改投「${p.options[option]}」`, 'success')   // p 是投票前的資料
    }
    loadPolls()
  })

  function renderWorld() {
    loadPolls()
    return `
      <div class="card" style="margin-bottom:12px">
        <h3 class="xs muted" style="letter-spacing:.2em;margin-bottom:8px">線上修士<span id="onlineCount"></span></h3>
        <div ${canHideRealm() ? '' : 'hidden'}>
          <button type="button" class="small-btn row" id="hideRealmSwitch" role="switch" aria-checked="${hideRealm === true}" aria-disabled="${!!realmPending}" aria-describedby="hideRealmHint" style="width:100%;min-height:44px">
            隱藏修為<span aria-hidden="true">${hideRealm ? '已開啟' : '已關閉'}</span>
          </button>
          <p class="xs muted" id="hideRealmHint" style="margin:6px 0 12px;line-height:1.6">開啟後，其他人看不到你的境界與層數；隊友與管理員仍可見。</p>
        </div>
        <ul class="stack" id="onlineList" style="gap:8px;max-height:150px;overflow-y:auto"></ul>
      </div>
      <ol class="battle-log xs" id="chatLog" style="max-height:230px;margin-top:0" aria-live="polite"></ol>
      <form id="chatForm" class="row" style="gap:8px;margin-top:10px">
        <input id="chatInput" class="exchange-input" maxlength="100" placeholder="只發世界閒聊，不支援指令" autocomplete="off" aria-label="聊天訊息" />
        <button type="submit" class="small-btn">發送</button>
      </form><div id="worldChatError" role="alert"></div>
      <p class="xs muted" style="margin-top:8px;line-height:1.7">聊天內容（含私訊）會被記錄，管理員可能檢視；不當言論或騷擾可能被禁言。</p>
      <section class="pollBox stack"><h3>天道公投</h3><div class="stack" id="worldPolls">${pollCards(false)}</div></section>`
  }
  async function sendChat(raw, channel = 'world', panel = false, recipient = '') {
    const error = $(panel ? 'worldChatError' : 'chatError')
    const fail = reason => { if (error) error.textContent = reason; return false }
    if (error) error.textContent = ''
    let text = raw.trim().replace(/^／/, '/'), ch = panel ? 'world' : channel, to
    if (!text) return fail('請輸入內容')
    const command = text.startsWith('/')
    if (command) {
      if (panel) return fail('世界面板只發閒聊，不支援指令')
      const cmd = text.match(/^\/([pstw])\s+(.+)$/i)
      if (!cmd) return fail('請用 /p、/s、/t 加空格與內容，或 /w 道號 內容')
      ch = ({p:'party',s:'sect',t:'trade',w:'whisper'})[cmd[1].toLowerCase()]
      text = cmd[2]
    }
    if (ch === 'whisper') {
      if (command) {
        const pair = text.match(/^(\S+)\s+(.+)$/)
        if (!pair) return fail('密語請輸入「/w 道號 內容」')
        to = pair[1]
        text = pair[2]
      } else {
        if (!recipient || /\s/.test(recipient)) return fail('請輸入密語對象的道號')
        to = recipient
      }
    }
    if (['trade','sect'].includes(ch) && !net.chatCh?.includes(ch)) return fail('伺服器尚未開放此頻道')
    const r = await api('chat', {text, ch, to, party: ch === 'party' ? true : undefined})
    if (!r.ok) return fail(r.error || '發送失敗')
    if (ch === 'world') town.showSentWorld?.()
    return true
  }


  let skillArtV3Sheet
  function receiveSkillMode(r) {
    if (typeof r?.skillV2 !== 'boolean' || typeof R.setSkillV2 !== 'function') return false
    const changed = R.skillV2() !== r.skillV2
    R.setSkillV2(r.skillV2)
    if (r.skillV2 && !skillArtV3Sheet) {
      skillArtV3Sheet = new Image()
      skillArtV3Sheet.onload = () => document.documentElement.classList.add('skillArtV3Ready')
      skillArtV3Sheet.onerror = () => { skillArtV3Sheet = null }
      skillArtV3Sheet.src = '/hd2d/art/ui-skills3.webp'
    }
    if (changed && !r.skillV2 && typeof roResBar === 'function') roResBar()
    return changed
  }

// 登入、人物造型視窗、日誌
  // 開始畫面 → 登入畫面
  function showLogin() {
    $('start-screen').classList.add('hidden')
    $('login-screen').classList.remove('hidden')
    $('loginName').focus()
  }
  $('loginBack').addEventListener('click', () => { $('login-screen').classList.add('hidden'); $('start-screen').classList.remove('hidden') })
  $('loginForm').addEventListener('submit', async (e) => {
    e.preventDefault()
    const err = $('loginErr'), btn = $('loginBtn')
    err.textContent = ''
    if (location.protocol === 'file:') { err.textContent = '連線模式需先執行 node server.js，並開啟 http://localhost:3000'; return }
    btn.disabled = true; btn.textContent = '連線中…'
    const r = await api('login', { name: $('loginName').value, password: $('loginPw').value })
    btn.disabled = false; btn.textContent = '連線登入'
    if (r.error || !r.token) { err.textContent = r.error || '登入失敗'; return }
    net.token = r.token; net.name = r.name
    prepareChatOwner()
    state.isGM = !!r.gm
    gmTravel.reset()
    receiveLookFlags(r, true)
    if (!net.hero25Only) Looks.preloadBase?.()
    receiveSkillMode(r)
    applyServerState(r.save)
    if (net.hero25Only) Looks.hd25(state.look, net.hero25 && state.look25)
    $('login-screen').classList.add('hidden')
    enterOnline(r)
  })
  function enterOnline(r) {
    $('game-screen').classList.remove('hidden')
    setTimeout(SkillFX.preload, 0)
    addLog(r.created ? `道友「${net.name}」初入修仙界，願你早登大道。` : `歡迎回來，${net.name}。`, 'gold')
    if (Array.isArray(r.logs)) for (const [text, tone] of r.logs) addLog(text, tone)
    if (ORPG) { state.nav = 'town'; state.townPanel = null; town.big = true }   // 【ORPG 介面】登入後直接進主城全螢幕
    if (r.needLook === true) openLookPicker()
    renderNav(); renderInfo(); render(); setNet(false)
    connectStream()
    updateNotice(r.created)
    applyMail(r.mail)
    if (R.skillV2()) setTimeout(skillIntro, 1100)
    if (!r.needLook && !net.hero25Only && !state.look) setTimeout(() => lookOpen(!!r.created), 400)
  }

  // 每個頁面只取一次，避免舊分頁重登時讀到新版公告。
  const pageUpdates = (async () => {
    try {
      const response = await fetch('/content/updates.json', { cache: 'no-cache' })
      if (!response.ok) return []
      const rows = await response.json()
      if (!Array.isArray(rows)) return []
      return rows.filter(row => Number.isSafeInteger(row?.id) && row.id > 0 &&
        typeof row.date === 'string' && typeof row.title === 'string' &&
        Array.isArray(row.items) && row.items.length &&
        row.items.every(item => typeof item === 'string' && item.trim()))
        .sort((a, b) => b.id - a.id).slice(0, 10)
    } catch { return [] }
  })()

  function updateNotice(created) {
    const { name, es } = net
    const key = 'updateSeen:' + name
    const current = () => net.name === name && net.es === es
    $('updateNotice')?.remove()

    function seen() {
      const id = Number(localStorage.getItem(key))
      return Number.isSafeInteger(id) && id > 0 ? id : 0
    }
    function markRead(id) {
      try { localStorage.setItem(key, String(Math.max(seen(), id))) } catch {}
    }
    if (created) {
      pageUpdates.then(rows => {
        if (rows.length) markRead(rows[0].id)
      })
      return
    }

    es.addEventListener('hello', async () => {
      const rows = await pageUpdates
      if (!rows.length || !current()) return
      function check() {
        if (!current()) return
        let last = 0
        try { last = seen() } catch {}
        if (last >= rows[0].id) return
        if (!net.up || dc.since || $('lookWin') || document.querySelector('dialog[open]') ||
            mailPopup.el?.style.display === 'flex' || infoView() !== 'town' ||
            !['town', 'cave'].includes(town.curMap) || !(state.hp > 0)) {
          setTimeout(check, 1000)
          return
        }
        const notice = document.createElement('dialog')
        notice.id = 'updateNotice'
        notice.className = 'panel wood skillIntro'
        notice.setAttribute('aria-labelledby', 'updateTitle')
        notice.innerHTML = `<h2 class="panel-title" id="updateTitle">更新公告</h2>
          <div tabindex="0"></div><button class="btn btn-gold">知道了</button>`
        const body = notice.querySelector('div')
        const unread = last ? rows.filter(row => row.id > last) : rows.slice(0, 1)
        for (const row of unread) {
          const title = document.createElement('h3')
          title.textContent = row.title
          const date = document.createElement('small')
          date.textContent = row.date
          const list = document.createElement('ul')
          for (const item of row.items) {
            const li = document.createElement('li')
            li.textContent = item
            list.append(li)
          }
          body.append(title, date, list)
        }
        notice.querySelector('button').onclick = () => {
          if (current()) markRead(rows[0].id)
          notice.close()
        }
        notice.onclose = () => notice.remove()
        document.body.append(notice)
        notice.show()
      }
      setTimeout(check, 1000)
    }, { once: true })
  }

  function openLookPicker() {
    if ($('lookPicker')) return
    const win = document.createElement('dialog')
    win.id = 'lookPicker'
    win.className = 'wood panel'
    win.setAttribute('aria-labelledby', 'pickTitle')
    win.innerHTML = `<h2 id="pickTitle">選擇你的樣貌</h2>
      <div>之後可在角色視窗免費更換</div>
      <div role="radiogroup" aria-labelledby="pickTitle">
        ${['m','f'].map(sex => `<label>
          <input type="radio" name="pick25" value="${sex}00000">
          <canvas width="144" height="216" aria-hidden="true"></canvas>
          <b>${sex === 'm' ? '男修' : '女修'}</b></label>`).join('')}
      </div>
      <div role="alert"></div>
      <button class="small-btn">登出</button>
      <button class="btn btn-gold" disabled>確定</button>`
    const radios = [...win.querySelectorAll('input')]
    const [logout, confirm] = win.querySelectorAll('button')
    const error = win.querySelector('[role=alert]')
    function paint() {
      for (const radio of radios) {
        const ctx = radio.nextElementSibling.getContext('2d')
        const hd = Looks.hd25(radio.value + '1', 1)
        ctx.clearRect(0, 0, 144, 216)
        if (hd) ctx.drawImage(hd.image, 16 * hd.cw, 0, hd.cw, hd.ch, 0, 0, 144, 216)
        else Looks.silhouette(ctx, 72, 216, 144, 216)
      }
    }
    logout.onclick = () => location.reload()
    win.oncancel = e => e.preventDefault()
    function blockGameKeys(e) {
      if (win.open) e.stopImmediatePropagation()
    }
    win.onchange = () => { confirm.disabled = false; error.textContent = '' }
    confirm.onclick = async () => {
      const selected = radios.find(r => r.checked)
      if (!selected || confirm.disabled) return
      confirm.disabled = true
      radios.forEach(r => r.disabled = true)
      confirm.textContent = '處理中…'
      error.textContent = ''
      try {
        const result = await act('setLook', { look: selected.value, pick25: true })
        if (result?.ok || result?.needLook === false) return closeLookPicker()
        error.textContent = result?.error || '請求失敗'
      } catch {
        error.textContent = '請求失敗'
      } finally {
        if (win.open) {
          radios.forEach(r => r.disabled = false)
          confirm.disabled = false
          confirm.textContent = '確定'
          confirm.focus()
        }
      }
    }
    let done = false
    win.onclose = () => {
      if (!done && !win.open) win.showModal()
    }
    win.finish = () => {
      done = true
      window.removeEventListener('keydown', blockGameKeys, true)
      document.removeEventListener('lookLoaded', paint)
      win.close()
      win.remove()
    }
    town.keys = {}
    town.path = null
    window.addEventListener('keydown', blockGameKeys, true)
    document.body.append(win)
    win.showModal()
    document.addEventListener('lookLoaded', paint)
    paint()
  }
  function closeLookPicker() {
    const win = $('lookPicker')
    if (!win) return
    win.finish()
    document.dispatchEvent(new Event('lookLoaded'))
    if (mailPopup.messages.length) mailPaint()
  }

  /* =========================================================
   * 【人物造型】創建畫面：新帳號登入後一定要先創建；舊帳號（還沒造型）登入時也會出現，可「稍後再說」
   * 造型一人只能創建一次（伺服器 ACTIONS.setLook 檢查）。底圖與配色在最前面的 Looks。
   * ========================================================= */
  const LOOK_DIRS = ['d', 'l', 'u', 'r'], LOOK_ROW = { d: 0, l: 1, r: 2, u: 3 }
  const lookUI = { o: null, dir: 0, spinAt: 0, raf: 0 }
  function lookOpen(isNew) {
    if (net.hero25Only || $('lookWin') || state.look) return
    lookUI.o = Looks.parse(Looks.DEFAULT); lookUI.isNew = !!isNew; lookUI.dir = 0; lookUI.spinAt = performance.now()
    const w = document.createElement('div'); w.id = 'lookWin'; w.setAttribute('role', 'dialog'); w.setAttribute('aria-modal', 'true'); w.setAttribute('aria-labelledby', 'lookTitle')
    w.innerHTML = `<div class="look-card">
      <h2 id="lookTitle">${isNew ? '塑造你的樣貌' : '創建人物造型'}</h2>
      <p class="xs muted">${isNew ? `道友「${esc(net.name)}」初入修仙界，先決定你的樣貌吧。` : '修仙界開放了人物造型：每位道友可以創建一次自己的樣貌。'}</p>
      <div class="look-main">
        <div class="look-pv"><canvas id="lookCv" width="200" height="250" aria-label="造型預覽"></canvas>
          <div class="actions" style="justify-content:center;gap:8px"><button type="button" class="small-btn" data-lk-rot="-1" aria-label="向左轉">⟲ 轉身</button><button type="button" class="small-btn" data-lk-rot="1" aria-label="向右轉">轉身 ⟳</button></div></div>
        <div class="look-opts" id="lookOpts"></div>
      </div>
      <div class="actions look-foot"><button type="button" class="small-btn" id="lookRand">🎲 隨機</button>${isNew ? '' : '<button type="button" class="small-btn" id="lookLater">稍後再說</button>'}<button type="button" class="btn btn-primary" id="lookOk">確定造型</button></div>
      <p class="xs muted" style="text-align:center;margin-top:6px">自訂造型創建後不能再修改，但可隨時在角色頁切換自訂與新造型。</p></div>`
    document.body.appendChild(w)
    w.addEventListener('click', (e) => {
      const b = e.target.closest('[data-lk]')
      if (b) { const [k, v] = b.dataset.lk.split(':'); lookUI.o[k] = k === 'g' ? v : +v; if (k === 'g') lookUI.o.s = 0; return lookOpts() }
      const r = e.target.closest('[data-lk-rot]')
      if (r) { lookUI.dir = (lookUI.dir + Number(r.dataset.lkRot) + 4) % 4; lookUI.spinAt = performance.now() + 6000 }
    })
    $('lookRand').addEventListener('click', () => {
      const rnd = (n) => Math.floor(Math.random() * n)
      lookUI.o = { n: 0, g: rnd(2) ? 'f' : 'm', s: rnd(Looks.STYLE.m.length), h: rnd(Looks.HAIR.length), k: rnd(Looks.SKIN.length), r: rnd(Looks.ROBE.length), o: rnd(Looks.OUTFIT.length) }
      lookOpts()
    })
    if ($('lookLater')) $('lookLater').addEventListener('click', () => { lookClose(); addLog('之後再次登入時，還可以創建人物造型。') })
    $('lookOk').addEventListener('click', async () => {
      const btn = $('lookOk'); btn.disabled = true
      const r = await act('setLook', { look: Looks.str(lookUI.o) })
      btn.disabled = false
      if (r && r.ok) lookClose()
    })
    lookOpts()
    lookUI.raf = requestAnimationFrame(lookFrame)
    setTimeout(() => $('lookOk') && $('lookOk').focus(), 50)
  }
  function lookClose() { const w = $('lookWin'); if (w) w.remove(); cancelAnimationFrame(lookUI.raf); lookUI.raf = 0 }
  function lookOpts() {
    const o = lookUI.o, el = $('lookOpts'); if (!el) return
    const chip = (k, v, label, on) => `<button type="button" class="look-chip" data-lk="${k}:${v}" aria-pressed="${on}">${label}</button>`
    const sw = (k, i, it) => `<button type="button" class="look-sw" data-lk="${k}:${i}" aria-pressed="${o[k] === i}" title="${it.name}" aria-label="${it.name}"><span style="background:${it.c[0]}"></span><small>${it.name}</small></button>`
    $('lookRand').disabled = !!o.n
    el.innerHTML = `
      <div class="look-row"><b>造型</b><div>${chip('n', 0, '自訂', !o.n)}${chip('n', 1, Looks.heroName(o.g), !!o.n)}</div></div>
      <div class="look-row"><b>性別</b><div>${Looks.GENDER.map((g) => chip('g', g.id, g.name, o.g === g.id)).join('')}</div></div>`
    if (o.n) {
      el.innerHTML += '<p class="xs muted">固定造型，之後可在角色頁換回自訂造型。</p>'
      return
    }
    el.innerHTML += `
      <div class="look-row"><b>髮型</b><div>${Looks.STYLE[o.g].map((n, i) => chip('s', i, n, o.s === i)).join('')}</div></div>
      <div class="look-row"><b>髮色</b><div>${o.g === 'm' && o.s === 3 ? '<span class="xs muted">光頭沒有頭髮</span>' : Looks.HAIR.map((it, i) => sw('h', i, it)).join('')}</div></div>
      <div class="look-row"><b>膚色</b><div>${Looks.SKIN.map((it, i) => sw('k', i, it)).join('')}</div></div>
      <div class="look-row"><b>服裝</b><div>${Looks.OUTFIT.map((n, i) => chip('o', i, n, o.o === i)).join('')}</div></div>
      <div class="look-row"><b>衣色</b><div>${Looks.ROBE.map((it, i) => sw('r', i, it)).join('')}</div></div>
      <p class="xs" style="margin-top:8px;color:var(--accent)">${o.g === 'f' ? '女' : '男'}・${Looks.STYLE[o.g][o.s]}・${o.g === 'm' && o.s === 3 ? '' : Looks.HAIR[o.h].name + '髮・'}${Looks.SKIN[o.k].name}・${Looks.ROBE[o.r].name}${Looks.OUTFIT[o.o]}</p>`
  }
  function lookFrame(t) {
    const cv = $('lookCv'); if (!cv) return
    lookUI.raf = requestAnimationFrame(lookFrame)
    if (t > lookUI.spinAt + 2600) { lookUI.dir = (lookUI.dir + 1) % 4; lookUI.spinAt = t }   // 沒在操作時自己慢慢轉一圈
    const g = cv.getContext('2d'), W = cv.width, H = cv.height
    g.clearRect(0, 0, W, H)
    const grd = g.createRadialGradient(W / 2, H - 34, 4, W / 2, H - 34, 80)
    grd.addColorStop(0, 'rgba(231,195,90,.35)'); grd.addColorStop(1, 'rgba(231,195,90,0)')
    g.fillStyle = grd; g.fillRect(0, 0, W, H)
    g.fillStyle = 'rgba(0,0,0,.35)'; g.beginPath(); g.ellipse(W / 2, H - 30, 46, 12, 0, 0, 7); g.fill()
    const sh = Looks.sheet(Looks.str(lookUI.o)); if (!sh) return
    const col = Math.floor(t / 160) % 4, row = LOOK_ROW[LOOK_DIRS[lookUI.dir]]
    g.imageSmoothingEnabled = false
    const { w, h } = Looks.cell(sh), zoom = Math.floor(Math.min(W / w, (H - 20) / h))
    g.drawImage(sh, col * w, row * h, w, h, (W - w * zoom) / 2, H - 20 - h * zoom, w * zoom, h * zoom)
  }

  function addLog(text, tone = 'normal', notice) {
    if (typeof orpgLog === 'function') orpgLog(text, tone, notice)   // 【ORPG 介面】也顯示在左下角
    const li = document.createElement('li')
    li.className = 'tone-' + tone
    li.textContent = text
    if (tone === 'gold' && String(text).includes('破殼而出——獲得')) {
      const tpl = PET_TEMPLATES.find(t => text.includes(`「${t.icon} ${t.name}」`))
      if (tpl) {
        $('petHatchNotice')?.remove()
        const tip = document.createElement('div')
        tip.id = 'petHatchNotice'
        tip.className = 'panel wood'
        tip.setAttribute('role', 'status')
        const info = document.createElement('div')
        info.textContent = '孵化成功！' + tpl.name
        const trait = petTraitLabel(tpl)
        if (trait) {
          const line = document.createElement('div')
          line.className = 'xs pet-trait'
          line.textContent = trait
          info.append(line)
        }
        tip.append((typeof petIcon === 'function' && petIcon(tpl.id, 48)) || tpl.icon, info)
        document.body.append(tip)
        setTimeout(() => tip.remove(), 3000)
      }
    }
    const log = $('log')
    log.prepend(li)
    while (log.children.length > 40) log.lastChild.remove()
  }

  function setBar(id, valId, value, max) {
    const bar = $(id)
    bar.firstElementChild.style.width = Math.max(0, Math.min(100, (value / max) * 100)) + '%'
    bar.setAttribute('aria-valuemax', max)
    bar.setAttribute('aria-valuenow', Math.round(value))
    $(valId).textContent = `${Math.round(value)}/${max}`
  }



  function skillIntro() {
    if (!R.skillV2() || localStorage.getItem('skillIntroSecret') || $('game-screen').classList.contains('hidden')) return
    if ($('lookWin') || document.querySelector('dialog[open]') || mailPopup.el?.style.display === 'flex' || infoView() !== 'town') {
      setTimeout(skillIntro, 1000)
      return
    }
    const notice = document.createElement('dialog')
    notice.className = 'panel wood skillIntro'
    const intro = [
      !localStorage.getItem('skillIntroV3') && '40 門功法名稱、效果與特效重作，已學功法自動換好。',
      !localStorage.getItem('skillIntroArts') && '新增 10 門共用功法與 3 門心法，最多帶 8 門出戰，脫戰可更換。',
      '各宗新增 2 門秘傳功法。用宗門貢獻或宗印兌換，在功法面板查看。'
    ].filter(Boolean).join('<br>')
    notice.innerHTML = `<h2 class="panel-title">功法開新篇</h2><p>${intro}</p><form method="dialog"><button class="btn btn-gold">知道了</button></form>`
    document.body.append(notice)
    notice.onclose = () => {
      notice.remove()
      localStorage.setItem('skillIntroV3', '1')
      localStorage.setItem('skillIntroArts', '1')
      localStorage.setItem('skillIntroSecret', '1')
    }
    notice.show()
  }

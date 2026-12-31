// 手機戰鬥鈕、快捷列操作
  function phoneFightBlocked(refresh = true) {
    return state.hp <= 0 || town.hotEdit || phoneWindowOpen(refresh)
  }
  const phonePanels = '#orpgCoreWin,#bag-modal,#equip-modal,#help-modal,#lookWin,dialog,[role=alertdialog]'
  let phonePanelCache
  // 視窗增減或顯示狀態改變時，清除手機面板快取。
  const phonePanelObserver = new MutationObserver(() => { phonePanelCache = undefined })
  window.addEventListener('resize', () => { phonePanelCache = undefined })
  function phoneVisiblePanel(refresh = true) {
    if (!refresh && phonePanelCache !== undefined) return phonePanelCache
    phonePanelObserver.disconnect()
    phonePanelObserver.observe(document.body, { childList: true })
    let panel = null
    for (const el of document.querySelectorAll(phonePanels)) {
      phonePanelObserver.observe(el, { attributeFilter: ['hidden','class','style','open'] })
      if (!el.offsetWidth || getComputedStyle(el).visibility !== 'visible') continue
      if (el.matches('#lookWin,dialog[open],[role=alertdialog]')) return phonePanelCache = 'modal'
      panel = ({'orpgCoreWin':'core','bag-modal':'bag','equip-modal':'equip','help-modal':'help'})[el.id] || 'modal'
    }
    return phonePanelCache = panel
  }
  function phoneWindowOpen(refresh = true) {
    return !!(state.townPanel || wm.open || phoneVisiblePanel(refresh))
  }
  // Track each finger separately. A delayed native click can land behind a closed window.
  const phonePanelTouches = new Map()
  window.addEventListener('pointerdown', e => {
    if (!townPhone()) return
    const panel = e.target.closest?.('#townSide,#orpgCoreWin,#wmWin,#bag-modal,#equip-modal')
    if (!panel) return
    const button = e.target.closest('button')
    if (!button && e.target.closest('.bagTitle,#wmHead,#info-title,#townSide > div:first-child,#orpgCoreWin > div:first-child')) {
      e.stopPropagation()
    }
    if (e.pointerType !== 'touch') return
    phonePanelTouches.set(e.pointerId, {panel, button, x:e.clientX, y:e.clientY})
  }, true)
  window.addEventListener('pointercancel', e => phonePanelTouches.delete(e.pointerId), true)
  window.addEventListener('pointerup', e => {
    const tap = phonePanelTouches.get(e.pointerId)
    if (!tap) return
    tap.released = true
    setTimeout(() => {
      if (phonePanelTouches.get(e.pointerId) === tap) phonePanelTouches.delete(e.pointerId)
    }, 700)
    // Inventory buttons already handle pointerup themselves.
    if (e.isPrimary || !tap.button || tap.panel.matches('#bag-modal,#equip-modal')) return
    if (Math.hypot(e.clientX-tap.x,e.clientY-tap.y) > 9 ||
        !tap.button.contains(document.elementFromPoint(e.clientX,e.clientY))) return
    tap.handled = true
    tap.button.click()
  }, true)
  window.addEventListener('click', e => {
    if (!e.detail || !townPhone()) return
    let id = e.pointerId
    if (id == null && e.sourceCapabilities?.firesTouchEvents !== false) {
      for (const [finger,t] of phonePanelTouches) {
        if (t.released && Math.hypot(t.x-e.clientX,t.y-e.clientY) < 10) { id = finger; break }
      }
    }
    const tap = phonePanelTouches.get(id)
    if (!tap) return
    phonePanelTouches.delete(id)
    if (tap.handled || !tap.panel.contains(e.target)) {
      e.preventDefault()
      e.stopImmediatePropagation()
    }
  }, true)
  function phoneAimPoint(me, d, blocked) {
    const length = Math.hypot(d.dx, d.dy) || 1
    for (let r = d.ratio * (d.skill.range - .6); r > 0; r -= .1) {
      const x = me.x + r * d.dx / length, y = me.y + r * d.dy / length
      if (!blocked(x,y)) return { x,y }
    }
    return blocked(me.x,me.y) ? null : { x:me.x, y:me.y }
  }
  function phoneAimTarget(me, mobs, d, locked) {
    let best = null, score = Infinity
    for (const m of Object.values(mobs)) {
      const x = m.x - me.x, y = m.y - me.y, dist = Math.hypot(x,y)
      if (m.st === 2 || dist > 12) continue
      if (!d.aimed && m.i === locked) return m
      const angle = d.aimed ? Math.atan2(Math.abs(d.dx*y - d.dy*x), d.dx*x + d.dy*y) : 0
      if (angle > 35*Math.PI/180) continue
      const value = angle + dist / 24
      if (value < score) { best = m; score = value }
    }
    return best
  }
  function phoneDragValid(d, refresh = true) {
    return townPhone() && canFight() && town.curMap === d.map && !phoneFightBlocked(refresh) &&
      !document.hidden && d.button.skill === d.skill && !d.button.hidden
  }
  function phoneSkillReady(s, slot) {
    let error
    if (phoneFightBlocked()) error = '目前無法施展功法'
    else if (roHotbar()[slot] !== s.id || !usableSkills().includes(s)) error = '這一格的功法目前無法使用'
    else if (town.casting) error = '詠唱中'
    else if (state.cooldowns[s.id] > 0) error = '「' + s.name + '」冷卻中'
    else if (state.mp < roCost(s)) error = '靈力不足'
    if (error) roTip(error)
    return !error
  }
  function phoneReleaseSkill(d) {
    gatherStop()
    const {skill,slot,aimed} = d
    if (sendingSkills.has(skill.id)) return
    if (!phoneSkillReady(skill,slot)) return
    if (R.skillV2()) {
      const kind = roKind(skill)
      if (!aimed || kind === 'self') return roUseSkill(skill,true)
      if (kind === 'line' || kind === 'cone') {
        const {x,y} = town.me
        const length = Math.hypot(d.dx,d.dy) || 1
        const edge = (pos,delta,size) => delta ? (delta > 0 ? size-.01-pos : -pos)/delta : Infinity
        const scale = Math.min(skill.shape.len/length,edge(x,d.dx,town.map.w),edge(y,d.dy,town.map.h))
        if (town.nav) town.nav.auto = false
        town.target = town.pending = town.goalNpc = town.path = town.aim = null
        town.chaseAt = -Infinity
        const point = {x:x+d.dx*scale,y:y+d.dy*scale}
        roFace(point.x,point.y)
        return roCast(skill,point)
      }
    }
    const circle = roKind(skill) === 'circle'
    if (!aimed && !circle) return roUseSlot(slot)
    const ground = aimed && circle
    const p = ground ? phoneAimPoint(town.me,d,roGroundBlocked) : phoneAimTarget(town.me,town.mobs,d,town.target)
    if (!p) return roTip(ground ? '那裡無法施放' : aimed ? '這個方向沒有妖獸' : '附近沒有妖獸')
    if (town.nav) town.nav.auto = false
    town.goalNpc = town.path = town.aim = null
    town.chaseAt = -Infinity
    town.selectionOnly = false
    town.target = circle ? null : p.i
    town.pending = circle ? { skill, ground:true, x:p.x, y:p.y } : { skill }
  }
  function bindPhoneFight(w) {
    const fight = w.querySelector('#phFight'), editor = w.querySelector('#phEditor')
    const attack = fight.querySelector('#phAttack'), page = fight.querySelector('#phPage')
    attack.innerHTML = skillArt('basic','攻')
    let offset = 0
    // 圓心相對右下角的距離，內圈與外圈各三格
    const centers = [[118,28],[103,103],[28,118],[172,28],[156,91],[91,156]]
    const slots = centers.map(([x,y]) => {
      const b = document.createElement('button')
      b.type = 'button'
      b.style.right = x + 'px'
      b.style.bottom = y + 'px'
      fight.append(b)
      return b
    })
    town.refreshFight = (bar = roHotbar(), skills = usableSkills(), field = canFight()) => {
      if (R.skillV2() && editor.open && editor.dataset.skills !== skills.map(s => s.id).join(',')) {
        renderEditor(skills)
      }
      slots.forEach((b,j) => {
        const i = offset + j
        b.hidden = i >= bar.length
        const pill = roSlotPill(bar[i]), count = state.inventory[pill] || 0
        const s = skills.find(skill => skill.id === bar[i])
        if (b.dataset.phoneSlot !== String(i) || b.skill !== s || b.pill !== pill || b.count !== count || b.mpCost !== (s && roCost(s))) {
          if (town.skillDrag?.button === b) town.cancelSkillDrag()
          b.dataset.phoneSlot = i
          b.skill = s
          b.mpCost = s && roCost(s)
          b.pill = pill
          b.count = count
          b.classList.remove('cooling')
          b.style.filter = pill && !count ? 'grayscale(1)' : ''
          b.classList.toggle('empty', !s && !pill)
          b.setAttribute('aria-label', (i+1) + ' ' + (s ? s.name + (R.skillV2() ? ' ' + roTag(s) : '') + ' 靈力' + roCost(s) : '設定空格'))
          b.innerHTML = s ? `<span class="skillFace">${skillArt(s.id,s.element)}<small>${roCost(s)}</small><em></em></span>` : '＋'
          if (pill) {
            b.setAttribute('aria-label', ITEMS[pill].name + ' × ' + count)
            b.innerHTML = roPillFace(pill)
          }
        }
        b.classList.toggle('dim', pill ? !count : !!s && (state.mp < roCost(s) || roAttackSkill(s) && !field))
        b.classList.toggle('chant', !!s && town.casting?.skill.id === s.id)
        b.classList.toggle('aiming', !!s && town.aim?.id === s.id)
      })
      updateTimers(fight,bar)
    }
    const owners = new Map()
    const wheel = document.createElement('div'), cancel = document.createElement('div')
    wheel.className = 'phWheel'
    wheel.innerHTML = '<i></i>'
    cancel.className = 'phCancel'
    cancel.innerHTML = '<strong>✕</strong>取消'
    wheel.hidden = cancel.hidden = true
    w.append(wheel,cancel)
    town.cancelSkillDrag = () => {
      const d = town.skillDrag
      if (!d) return
      town.skillDrag = null
      owners.delete(d.button)
      wheel.hidden = cancel.hidden = true
      cancel.classList.remove('over')
    }
    document.addEventListener('visibilitychange', () => { if (document.hidden) town.cancelSkillDrag() })
    function startDrag(button,e) {
      const skill = button.skill, slot = Number(button.dataset.phoneSlot)
      if (sendingSkills.has(skill.id)) return
      if (!phoneSkillReady(skill,slot)) return
      const rect = button.getBoundingClientRect()
      wheel.style.transform = 'translate(' + (rect.left + rect.width/2 - 48) + 'px,' + (rect.top + rect.height/2 - 48) + 'px)'
      wheel.firstChild.style.transform = 'translate(0,0)'
      wheel.hidden = cancel.hidden = false
      const c = cancel.getBoundingClientRect()
      town.skillDrag = { skill, slot, button, pointerId:e.pointerId, map:town.curMap,
        x:e.clientX, y:e.clientY, cx:c.left+c.width/2, cy:c.top+c.height/2,
        dx:0, dy:0, ratio:0, aimed:false, cancel:false }
    }
    function moveDrag(d,e) {
      const dx = e.clientX-d.x, dy = e.clientY-d.y, dist = Math.hypot(dx,dy)
      if (dist > 10) d.aimed = true
      // 依拖曳射線到螢幕邊界的距離調整滿格行程。
      const edgeX = dx ? (dx > 0 ? innerWidth-d.x : d.x)*dist/Math.abs(dx) : Infinity
      const edgeY = dy ? (dy > 0 ? innerHeight-d.y : d.y)*dist/Math.abs(dy) : Infinity
      d.ratio = Math.min(1, dist/Math.max(20,Math.min(48,edgeX,edgeY)))
      if (dist) { d.dx = dx; d.dy = dy }
      const scale = Math.min(1,48/(dist || 1))
      wheel.firstChild.style.transform = 'translate(' + dx*scale + 'px,' + dy*scale + 'px)'
      const over = Math.hypot(e.clientX-d.cx,e.clientY-d.cy) <= 30
      if (over !== d.cancel) cancel.classList.toggle('over',over)
      d.cancel = over
    }
    window.addEventListener('pointermove', e => {
      const d = town.skillDrag
      if (d && d.pointerId === e.pointerId) moveDrag(d,e)
    },true)
    let attackStart
    town.stopPhoneAttack = (keep = false) => {
      if (!owners.delete(attack) || !town.pad.atk) return
      town.pad.atk = false
      if (town.pending?.search && !town.pending.skill) town.pending = null
      if (!keep && !town.pending && town.target != null) town.target = town.path = null
    }
    function finishEdit() {
      editor.close()
      editor.replaceChildren()
      town.hotEdit = false
      town.barSig = ''
      town.barAt = -Infinity
    }
    editor.oncancel = e => { e.preventDefault(); finishEdit() }
    window.addEventListener('phoneui', () => {
      town.cancelSkillDrag()
      town.stopPhoneAttack()
      town.pad.atk = false
      owners.clear()
      finishEdit()
      if (townPhone()) town.refreshFight()
    })
    function renderEditor(skills) {
      if (R.skillV2()) editor.dataset.skills = skills.map(s => s.id).join(',')
      editor.innerHTML = '<h3 style="margin:0 0 10px">快捷列設定</h3>' + roHotbarHtml(canFight())
    }
    function trigger(b, pointer) {
      if (b.id === 'phChat') return town.expandChat(true)
      if (editor.contains(b)) return finishEdit()
      if (!fight.contains(b)) return b.click()
      if (phoneFightBlocked()) return
      if (b === attack) {
        if (pointer) { attackStart = performance.now(); town.pad.atk = true }
        return townBasicAttack()
      }
      if (b === page) {
        town.cancelSkillDrag()
        offset = offset ? 0 : 6
        page.textContent = offset ? '7-9' : '1-6'
      } else if (b.pill) {
        roUseSlot(Number(b.dataset.phoneSlot))
      } else if (!b.skill) {
        resetTownTouches()
        town.hotEdit = true
        renderEditor(usableSkills())
        editor.showModal()
        editor.querySelectorAll('select')[Number(b.dataset.phoneSlot) || 0].focus()
      } else if (roAttackSkill(b.skill) && canFight()) {
        if (!town.skillDrag) phoneReleaseSkill({skill:b.skill,slot:Number(b.dataset.phoneSlot),aimed:false})
      } else if (town.aim?.id === b.skill.id) {
        town.aim = null
        roTip('已取消指定地點')
      } else roUseSlot(Number(b.dataset.phoneSlot))
      town.refreshFight()
    }
    const controls = '#phChat:not(.open),#phChat button,#phTask > button,#phFight button,#phEditor button,#phMap,#phToggle,#phMenu [data-orpg=bag],#townPrompt button'
    w.addEventListener('pointerdown', e => {
      const b = e.target.closest(controls)
      if (!townPhone() || !b || e.button !== 0) return
      e.preventDefault()
      if (owners.has(b) || (town.skillDrag && b.skill)) return
      owners.set(b,e.pointerId)
      b.setPointerCapture(e.pointerId)
      if (roAttackSkill(b.skill) && canFight() && gameSetting('ctl.dragAim') !== false) return startDrag(b,e)
      trigger(b,true)
    }, true)
    for (const type of ['pointerup','pointercancel','lostpointercapture']) {
      window.addEventListener(type, e => {
        for (const [b,id] of owners) {
          if (id !== e.pointerId || (type === 'lostpointercapture' && b !== e.target)) continue
          const d = town.skillDrag
          if (d && d.button === b) {
            const release = type === 'pointerup' && phoneDragValid(d)
            if (release) moveDrag(d,e)
            town.cancelSkillDrag()
            if (release && !d.cancel) phoneReleaseSkill(d)
          } else if (b === attack) town.stopPhoneAttack(type === 'pointerup' && performance.now() - attackStart < 300)
          else owners.delete(b)
        }
      }, true)
    }
    window.addEventListener('blur', () => owners.clear())
    w.addEventListener('click', e => {
      const b = e.target.closest(controls)
      if (!townPhone() || !b) return
      if (e.detail === 0 && !fight.contains(b) && !editor.contains(b)) return
      e.preventDefault()
      e.stopPropagation()
      if (e.detail === 0) trigger(b,false)
    }, true)
  }
  function townBarUpdate(t) {
    const el = town.wrap && town.wrap.querySelector('#townBar'); if (!el || t - town.barAt < 200) return
    town.barAt = t
    if (R.skillV2()) roArtNotice()
    if (R.skillV2() || town.resEl) roResBar()
    const hp = maxHp(), mp = maxMp()
    roAutoPill(hp)
    const pct = (a, b) => Math.max(0, Math.min(100, (a / b) * 100))
    if (townPhone()) {
      for (const [i, value, max] of [[0,state.hp,hp],[1,state.mp,mp]]) {
        const meter = town.phoneMeters[i], text = Math.round(value) + '/' + max
        if (meter.textContent === (window.I18N ? I18N.t(text) : text)) continue
        meter.textContent = text
        meter.style.setProperty('--pct', pct(value,max) + '%')
      }
    }
    const ti = town.wrap.querySelector('#townTitle'); if (ti && town.map && ti.textContent !== (window.I18N ? I18N.t(town.map.name) : town.map.name)) ti.textContent = town.map.name
    const bar = roHotbar(), sk = usableSkills(), inField = canFight()
    if (R.skillV2()) {
      if (town.aim && !sk.includes(town.aim)) town.aim = null
      if (town.pending?.skill && !sk.includes(town.pending.skill)) town.pending = null
      if (town.casting && !sk.includes(town.casting.skill)) town.casting = null
    }
    if (townPhone()) return town.refreshFight(bar, sk, inField)
    const sig = town.hotEdit ? ['edit', inField, sk.map(s => s.id)].join('|') : [inField, town.casting?.skill.id, bar.map(id => state.inventory[roSlotPill(id)] || 0), bar.join(','), sk.map((s) => s.id + (R.skillV2() ? roCost(s) : "") + (state.mp >= roCost(s) ? 1 : 0)).join(',')].join('|')
    if (town.hotEdit && document.activeElement?.tagName === 'SELECT' && el.contains(document.activeElement)) return   // 正在選快捷列時不要重畫
    if (town.barHold || town.dragging) return   // 按著或拖曳快捷列時不要重畫，否則點擊／拖曳會失效
    const meters = [state.hp, hp, state.mp, mp].join('|')
    if (sig === town.barSig && el.firstElementChild) {
      if (meters !== town.meterSig) {
        const row = el.firstElementChild
        const values = row.querySelectorAll('.num')
        for (const [i, value, max] of [[0, state.hp, hp], [1, state.mp, mp]]) {
          values[i].textContent = Math.round(value) + '/' + max
          values[i].previousElementSibling.firstElementChild.style.width = pct(value, max) + '%'
        }
        town.meterSig = meters
      }
      return updateTimers(el, bar)
    }
    town.barSig = sig
    town.meterSig = meters
    el.innerHTML = `
      <div style="display:flex;gap:10px;align-items:center;margin-bottom:6px;font-size:12px">
        <span style="min-width:34px">氣血</span><div style="flex:1;height:10px;background:var(--track-bg-2);border-radius:5px;overflow:hidden"><div style="width:${pct(state.hp, hp)}%;height:100%;background:var(--hp-fill)"></div></div><span class="num" style="min-width:76px;text-align:right">${Math.round(state.hp)}/${hp}</span>
        <span style="min-width:34px">靈力</span><div style="flex:1;height:10px;background:var(--track-bg-2);border-radius:5px;overflow:hidden"><div style="width:${pct(state.mp, mp)}%;height:100%;background:var(--mp-fill)"></div></div><span class="num" style="min-width:60px;text-align:right">${Math.round(state.mp)}/${mp}</span>
      </div>
      <div style="display:flex;gap:6px;flex-wrap:wrap;justify-content:center">
        <button type="button" class="btn btn-primary skillSlot" style="padding:6px 14px" data-atk ${inField ? '' : 'disabled'} title="攻擊最近的妖獸（${esc(keyLabel(' '))}）" aria-label="普攻（${esc(keyLabel(' '))}）"><span class="skillFace">${skillArt('basic', '攻')}</span><span class="skillName">普攻</span></button>
        ${roHotbarHtml(inField)}
      </div>`
    updateTimers(el, bar)
  }

  function townBasicAttack(keyboard = false, held = false) {
    gatherStop()   // 【RO 操作】空白鍵／普攻按鈕：鎖定最近的妖獸，之後自動走過去連續攻擊
    if (townStoryOpen()) return
    if (!canFight() || town.casting) return
    if (town.pending) return
    const switching = !held || town.target != null
    let o = roMob()
    if (!o || o.st === 2 || (keyboard && Math.hypot(o.x - town.me.x, o.y - town.me.y) > 8)) {
      if (keyboard && town.target != null) town.target = town.path = null
      o = town.mobs[0]?.dummy ? town.mobs[0] : roAcquire(null, 8, !keyboard)
      if (!o) return
      if (switching && !town.path) town.chaseAt = -Infinity
    }
    if (town.selectionOnly) town.chaseAt = -Infinity
    town.selectionOnly = false
    town.target = o.i; town.goalNpc = null
    // 搖桿移動時 roStep 不會自動追擊，按住普攻仍可攻擊近身目標。
    if (townPhone() && town.pad.atk && performance.now() - town.atkAt >= RO_ASPD_MS &&
        Math.hypot(o.x - town.me.x, o.y - town.me.y) <= RO_MELEE_REACH) fieldAttack(null, { target:o.i })
  }

  /* 快捷列事件（用 pointerdown，避免快捷列每 0.2 秒重繪而吃掉 click） */
  document.addEventListener('pointerdown', (e) => {
    if (!town.wrap || !town.wrap.contains(e.target)) return
    if (e.target.closest('[data-atk]')) { e.preventDefault(); town.pad.atk = true; townBasicAttack(); return }
    if (e.target.closest('[data-fslot]')) { town.barHold = true; return }   // 【RO 操作】放開才施展（click），按住可拖曳
  })
  document.addEventListener('click', e => {
    const button = e.target.closest('#townBar [data-hotset]')
    if (!button || !town.wrap?.contains(button)) return
    town.hotEdit = !town.hotEdit
    town.barSig = ''
    town.barAt = -Infinity
    townBarUpdate(performance.now())
    if (!e.detail) town.wrap.querySelector(town.hotEdit ? '[data-hotslot]' : '[data-hotset]')?.focus()
  })
  document.addEventListener('change', (e) => {
    if (e.target.matches('[data-auto-pill]')) {
      try { localStorage.setItem('roAutoPill:' + (net.name || ''), e.target.value) } catch (err) {}
      return
    }
    const sel = e.target.closest?.('[data-hotslot]')
    if (!sel) return
    roSetSlot(Number(sel.dataset.hotslot), sel.value)
    const bar = roHotbar()
    for (const slot of town.wrap.querySelectorAll('[data-hotslot]')) slot.value = bar[slot.dataset.hotslot] || ''
  })
  document.addEventListener('click', (e) => { const sl = town.wrap && town.wrap.contains(e.target) && e.target.closest('[data-fslot]'); if (sl) { sl.blur(); roUseSlot(Number(sl.dataset.fslot)) } })
  document.addEventListener('pointerup', () => { setTimeout(() => { town.barHold = false }, 0) })
  document.addEventListener('pointercancel', () => { town.barHold = false })

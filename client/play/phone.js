// 手機戰鬥鈕、快捷列操作
  function phoneFightBlocked() {
    return state.hp <= 0 || state.townPanel || wm.open || town.hotEdit ||
      document.querySelector('#orpgCoreWin:not([hidden]),#bag-modal:not(.hidden),#help-modal:not([hidden]),#lookWin,dialog[open],[role=alertdialog]:not([hidden])')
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
    town.refreshFight = (bar = roHotbar(), skills = usableSkills(), field = inFieldMap()) => {
      slots.forEach((b,j) => {
        const i = offset + j
        b.hidden = i >= bar.length
        const s = skills.find(skill => skill.id === bar[i])
        if (b.dataset.phoneSlot !== String(i) || b.skill !== s) {
          b.dataset.phoneSlot = i
          b.skill = s
          b.classList.toggle('empty', !s)
          b.setAttribute('aria-label', (i+1) + ' ' + (s ? s.name + ' 靈力' + s.cost : '設定空格'))
          b.innerHTML = s ? `<span class="skillFace">${skillArt(s.id,s.element)}<small>${s.cost}</small><em></em></span>` : '＋'
        }
        b.classList.toggle('dim', !!s && (state.mp < s.cost || !!s.range && !field))
        b.classList.toggle('chant', !!s && town.casting?.skill.id === s.id)
        b.classList.toggle('aiming', !!s && town.aim?.id === s.id)
      })
      updateTimers(fight,bar)
    }
    const owners = new Map()
    let attackStart
    town.stopPhoneAttack = (keep = false) => {
      if (!owners.delete(attack) || !town.pad.atk) return
      town.pad.atk = false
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
      town.stopPhoneAttack()
      town.pad.atk = false
      owners.clear()
      finishEdit()
      if (townPhone()) town.refreshFight()
    })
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
        offset = offset ? 0 : 6
        page.textContent = offset ? '7-9' : '1-6'
      } else if (!b.skill) {
        resetTownTouches()
        town.hotEdit = true
        editor.innerHTML = '<h3 style="margin:0 0 10px">快捷列設定</h3>' + roHotbarHtml(inFieldMap())
        editor.showModal()
        editor.querySelectorAll('select')[Number(b.dataset.phoneSlot) || 0].focus()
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
      if (owners.has(b)) return
      owners.set(b,e.pointerId)
      b.setPointerCapture(e.pointerId)
      trigger(b,true)
    }, true)
    for (const type of ['pointerup','pointercancel','lostpointercapture']) {
      window.addEventListener(type, e => {
        for (const [b,id] of owners) {
          if (id !== e.pointerId || (type === 'lostpointercapture' && b !== e.target)) continue
          if (b === attack) town.stopPhoneAttack(type === 'pointerup' && performance.now() - attackStart < 300)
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
    const hp = maxHp(), mp = maxMp()
    const pct = (a, b) => Math.max(0, Math.min(100, (a / b) * 100))
    if (townPhone()) {
      for (const [i, value, max] of [[0,state.hp,hp],[1,state.mp,mp]]) {
        const meter = town.phoneMeters[i], text = Math.round(value) + '/' + max
        if (meter.textContent === text) continue
        meter.textContent = text
        meter.style.setProperty('--pct', pct(value,max) + '%')
      }
    }
    const ti = town.wrap.querySelector('#townTitle'); if (ti && town.map && ti.textContent !== town.map.name) ti.textContent = town.map.name
    const bar = roHotbar(), sk = usableSkills(), inField = inFieldMap()
    if (townPhone()) return town.refreshFight(bar, sk, inField)
    const sig = town.hotEdit ? ['edit', inField, sk.map(s => s.id)].join('|') : [inField, town.casting?.skill.id, '', bar.join(','), sk.map((s) => s.id + (state.mp >= s.cost ? 1 : 0)).join(',')].join('|')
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
        <button type="button" class="btn btn-primary skillSlot" style="padding:6px 14px" data-atk ${inField ? '' : 'disabled'} title="攻擊最近的妖獸（空白鍵）" aria-label="普攻（空白鍵）"><span class="skillFace">${skillArt('basic', '攻')}</span><span class="skillName">普攻</span></button>
        ${roHotbarHtml(inField)}
      </div>`
    updateTimers(el, bar)
  }

  function townBasicAttack() {   // 【RO 操作】空白鍵／普攻按鈕：鎖定最近的妖獸，之後自動走過去連續攻擊
    if (!inFieldMap() || town.casting) return
    if (townPhone() && town.pending) return
    const o = roMob() && roMob().st !== 2 ? roMob() : fieldTarget(8)
    if (!o) return roTip('附近沒有妖獸')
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
    const sel = e.target.closest?.('[data-hotslot]')
    if (!sel) return
    roSetSlot(Number(sel.dataset.hotslot), sel.value)
    const bar = roHotbar()
    for (const slot of town.wrap.querySelectorAll('[data-hotslot]')) slot.value = bar[slot.dataset.hotslot] || ''
  })
  document.addEventListener('click', (e) => { const sl = town.wrap && town.wrap.contains(e.target) && e.target.closest('[data-fslot]'); if (sl) { sl.blur(); roUseSlot(Number(sl.dataset.fslot)) } })
  document.addEventListener('pointerup', () => { setTimeout(() => { town.barHold = false }, 0) })
  document.addEventListener('pointercancel', () => { town.barHold = false })

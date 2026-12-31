// 暫時並排不覆寫 gameWindows 記住的拖曳位置。
function arrangeInventory(win) {
  const other = $(win.id === 'bag-modal' ? 'equip-modal' : 'bag-modal')
  for (const el of [win, other]) el.style.removeProperty('--inventory-x')
  if (!win.offsetWidth || !other.offsetWidth || townPhone() || innerWidth <= 600) return
  const a = win.getBoundingClientRect(), b = other.getBoundingClientRect()
  if (a.bottom <= b.top || a.top >= b.bottom || a.right <= b.left || a.left >= b.right) return
  const spare = innerWidth - a.width - b.width
  if (spare < 0) return
  const gap = Math.min(10, spare)
  const before = b.left > innerWidth - b.right
  const x = before ? Math.max(b.left, a.width + gap) : Math.min(b.left, spare - gap)
  other.style.setProperty('--inventory-x', x + 'px')
  win.style.setProperty('--inventory-x', (before ? x - a.width - gap : x + b.width + gap) + 'px')
}
window.addEventListener('pointerdown', e => {
  const win = e.target.closest('.bagTitle')?.closest('#bag-modal,#equip-modal')
  if (win && !townPhone() && innerWidth > 600 && !e.target.closest('button') && e.pointerType === 'mouse' && !e.button) {
    win.style.left = win.offsetLeft + 'px'
    win.style.removeProperty('--inventory-x')
  }
}, true)

;(() => {
  const win = $('equip-modal')
  win.setAttribute('aria-label', '角色')
  win.innerHTML = `
    <div class="bagTitle equipTitle"><strong>◆　角色</strong>
      <button class="inventorySwitch" data-op="bag">背包</button><button data-op="close" aria-label="關閉">✕</button>
    </div>
    <div class="equipTabs">
      <button data-page="equip">裝備</button><button data-page="attr">屬性</button>
    </div>
    <div class="characterScroll" hidden>
      ${['Basics','Casual','Stats','Status','Buffs','Title','Password'].map(s => `<div id="character${s}"></div>`).join('')}
    </div>
    <div class="lookPage" hidden><button data-page="equip">返回</button><div class="lookList"></div></div>
    <div class="equipBody">
      <div class="equipStage">
        <canvas width="48" height="72" aria-label="目前造型"></canvas>
        ${Object.entries(EQUIP_SLOTS).map(([slot,d]) =>
          `<button class="bagCell" data-slot="${slot}" aria-label="${d.label}"></button>`).join('')}
        <button id="changeLook">更換造型</button>
        <strong><span></span><span></span></strong>
      </div>
      <div class="equipInfo">
        <button data-op="pets">出戰靈寵<span></span>›</button>
        <div class="equipTotal"><b>總加成</b><span></span></div>
        <div class="bagDetail"><div class="bagText"></div>
          <div class="bagActions"><button data-op="off">卸下</button><button data-op="lock" hidden></button></div>
        </div>
      </div>
    </div>`
  const find = s => win.querySelector(s)
  const cells = [...win.querySelectorAll('[data-slot]')]
  const open = () => !win.classList.contains('hidden')
  let gearView, wardrobeHero, wardrobeGear
  let selected, hover, frame, sheet, look, petId, detailId
  const lock = find('[data-op=lock]')
  const off = find('[data-op=off]')
  let page, npc = null
  const attrs = find('.characterScroll')
  const wardrobe = find('.lookPage')
  const wardrobeKey = () => net.hero25Only && R.OUTFITS ? R.outfitOf(state) : net.hero25
  function switchPage(next) {
    page = net.hero25Only && !R.OUTFITS && next === 'look' ? 'equip' : next
    hover = null
    find('.equipBody').hidden = page !== 'equip'
    attrs.hidden = page !== 'attr'
    wardrobe.hidden = page !== 'look'
    find('.equipTabs').hidden = page === 'look'
    for (const b of win.querySelectorAll('.equipTabs button')) b.setAttribute('aria-pressed', b.dataset.page === page)
    wardrobeHero = wardrobeKey()
    find('.lookList').innerHTML = page === 'look' ? renderCharacterLook() : ''
    if (page === 'look') {
      wardrobeGear = Looks.gear(state.equipped)
      drawLookPreview()
    }
    render()
  }
  function updateSection(el, html) {
    if (el.source === html) return
    const focusId = el.contains(document.activeElement) && document.activeElement.id
    el.innerHTML = el.source = html
    if (focusId) $(focusId)?.focus({preventScroll:true})
  }
  function drawAttributes() {
    const scroll = attrs.scrollTop
    // 分區更新：增益倒數每息都變，不可連帶重建休閒按鈕與其他文字。
    updateSection($('characterBasics'), renderCharacterBasics())
    updateSection($('characterCasual'), renderCasual())
    updateSection($('characterStats'), renderCharacterStats())
    updateSection($('characterStatus'), renderStatus())
    updateSection($('characterBuffs'), renderBuffs())
    if (pendingTitle === null) drawTitle()
    // 密碼欄獨立保留，避免同步時重建正在輸入的節點。
    updateSection($('characterPassword'), renderChangePw())
    attrs.scrollTop = scroll
  }
  let pendingTitle = null
  function drawTitle() {
    updateSection($('characterTitle'), titleSelector((R.titlesOf || R.codexTitles)(state), 'characterTitleSelect'))
  }
  attrs.addEventListener('change', async e => {
    if (e.target.id !== 'characterTitleSelect') return
    const sending = pendingTitle !== null
    pendingTitle = e.target.value
    if (sending) return
    let title
    do {
      title = pendingTitle
      try { await act('setTitle', {title}) }
      catch (error) { console.error(error) }
    } while (pendingTitle !== title)
    pendingTitle = null
    drawTitle()
    const menu = $('characterTitleSelect')
    if (menu) menu.value = state.title || ''
  })
  attrs.addEventListener('keydown', e => {
    if (e.target.matches('input,select')) e.stopPropagation()
  })
  function detail() {
    for (const b of cells) b.classList.toggle('chosen', b === selected)
    const id = (hover?.item ? hover : selected)?.item || ''
    if (id !== detailId) {
      detailId = id
      find('.bagText').innerHTML = id && !ITEMS[id] ? '未知道具，請重新整理' :
        id ? `<b>${gearName(id)}</b> · ${ITEMS[id].rarity}${itemInfo(id)}` :
        '<span class="bagHint">選取裝備查看詳情，點空格前往背包</span>'
    }
    off.hidden = !selected?.item || id !== selected.item
    lock.hidden = off.hidden || !bagUI.modern()
    const label = bagUI.locked(id) ? '解鎖' : '上鎖'
    if (lock.source !== label) lock.textContent = lock.source = label
  }
  function draw() {
    frame = 0
    if (!open()) return
    find('#changeLook').hidden = net.hero25Only && !R.OUTFITS
    if (find('#changeLook').hidden && page === 'look') switchPage('equip')
    if (page === 'attr') return drawAttributes()
    const gv = Looks.gear(state.equipped)
    if (page === 'look') {
      if (wardrobeHero !== wardrobeKey()) switchPage('look')
      else if (wardrobeGear !== gv) {
        wardrobeGear = gv
        drawLookPreview()
      }
      return
    }
    const source = Looks.hd25(state.look, net.hero25 && state.look25) || lookPlaceholder(state.look, state.look25) || Looks.sheet(state.look, gv)
    if (source && (source !== sheet || gearView !== gv || look !== state.look)) {
      drawLookFrame(find('.equipStage canvas'), state.look, state.look25)
      gearView = gv
      sheet = source
      look = state.look
    }
    const [name, realm] = find('.equipStage strong').children
    const text = pname()
    const level = ' · ' + realmText(state.realm, state.layer)
    if (name.title !== text) name.textContent = name.title = text
    if (realm.textContent !== level) realm.textContent = level
    const pet = activePet(), tpl = pet && petTpl(pet)
    if (petId !== (tpl?.id || '')) {
      petId = tpl?.id || ''
      const label = find('[data-op=pets] span')
      label.replaceChildren(...(tpl ? [petIcon(tpl.id,34),tpl.name] : ['未出戰']))
    }
    let changed = false
    for (const b of cells) {
      const slot = b.dataset.slot, id = state.equipped[slot] || ''
      b.classList.toggle('itemLocked', !!id && bagUI.locked(id))
      if (b.item === id) continue
      changed = true
      if (selected === b) selected = null
      b.item = id
      const d = ITEMS[id], label = EQUIP_SLOTS[slot].label
      b.classList.toggle('vacant', !d)
      b.dataset.rarity = d?.rarity || ''
      b.setAttribute('aria-label', label + (d ? '・' + d.name : '・前往背包'))
      b.innerHTML = d ? itemArt(id) : label
    }
    if (changed) {
      const sums = new Map()
      for (const b of cells) for (const {type,value} of ITEMS[b.item]?.equip.bonuses || [])
        sums.set(type, (sums.get(type) || 0) + value)
      find('.equipTotal span').innerHTML = Array.from(sums, ([k,v]) => {
        const full = BONUS_TYPES[k](+v.toFixed(6))
        const text = k === 'lifesteal' ? full.replace('擊殺妖獸回復', '擊殺回血').replace(' 氣血', '') : full
        const split = text.indexOf(' ')
        return `<span>${text.slice(0,split)}<strong>${text.slice(split+1)}</strong></span>`
      }).join('') || '尚無裝備加成'
    }
    detail()
  }
  function render(force) {
    if (open() && !frame) frame = requestAnimationFrame(draw)
  }
  document.addEventListener('lookLoaded', () => { sheet = null; render() })
  function close() {
    if (!open()) return
    attrs.scrollTop = 0
    win.classList.add('hidden')
    touches.clear()
    cancelAnimationFrame(frame)
    frame = 0
    hover = null
    npc = null
    for (const input of attrs.querySelectorAll('input')) input.value = ''
    storyUI.visit()
  }
  function show(tab = 'equip', sourceNpc = null) {
    resetTownTouches()
    if (!open()) gameWindows.inventory('equip')
    npc = sourceNpc
    win.classList.remove('hidden')
    switchPage(tab)
    storyUI.visit()
    gameWindows.raise(win)
    arrangeInventory(win)
    detail()
  }
  function remove(b) {
    const slot = b?.dataset.slot
    if (b?.item && state.equipped[slot] === b.item) unequipSlot(slot)
  }
  function activate(b) {
    if (!open() || !b || b.hidden || b.disabled) return
    b.blur()
    const {op,slot} = b.dataset
    if (op === 'close') return close()
    if (op === 'pets') return orpgOpen('pets')
    if (op === 'bag') return bagOpen() ? gameWindows.raise($('bag-modal')) : toggleBagPanel()
    if (op === 'lock') return bagUI.toggleLock(selected?.item, b).finally(render)
    if (op === 'off') return remove(selected)
    if (b.dataset.page) return switchPage(b.dataset.page)
    if (b.id === 'casualToggle') return casualToggle()
    if (b.hasAttribute('data-pw-change')) return changePw()
    if (b.id === 'changeLook') {
      if (switchingLook) return
      if (net.hero25Only) {
        switchPage('look')
        wardrobe.querySelector('[data-outfit]:enabled')?.focus()
        return
      }
      if (!state.look) return lookOpen(false)
      if (Looks.SKINS) return switchPage('look')
      return chooseCharacterLook(b)
    }
    if (b.matches('[data-look-skin],[data-look25],[data-outfit]')) {
      return chooseCharacterLook(b).then(ok => {
        if (!ok && b.dataset.outfit && document.activeElement === document.body) b.focus()
        if (ok && open() && wardrobe.contains(b)) {
          switchPage('equip')
          find('#changeLook').focus()
        }
      })
    }
    if (!slot) return
    if (!b.item) return bagUI.showSlot(slot)
    selected = b
    hover = null
    detail()
  }
  const touches = bagUI.bindButtons(win, activate, b => b === off || b === lock ? selected?.item : b.item)
  win.addEventListener('pointerover', e => {
    if (e.pointerType !== 'mouse') return
    const next = e.target.closest('[data-slot]')
    if (next !== hover) { hover = next; detail() }
  })
  win.addEventListener('pointerleave', () => { hover = null; detail() })
  win.addEventListener('dblclick', e => {
    if (e.pointerType !== 'touch' && !e.sourceCapabilities?.firesTouchEvents) remove(e.target.closest('[data-slot]'))
  })
  Object.assign(window, {equipNpc:() => npc, equipOpen:open, closeEquipPanel:close, showEquipPanel:show,
    toggleEquipPanel:() => open() ? close() : show(), renderEquipPanel:render})
})()

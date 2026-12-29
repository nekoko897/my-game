// 暫時並排不覆寫 gameWindows 記住的拖曳位置。
function arrangeInventory(win) {
  const other = $(win.id === 'bag-modal' ? 'equip-modal' : 'bag-modal')
  for (const el of [win, other]) el.style.removeProperty('--inventory-x')
  if (!win.offsetWidth || !other.offsetWidth || townPhone()) return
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
window.addEventListener('resize', () => arrangeInventory($('equip-modal')))
window.addEventListener('pointerdown', e => {
  const win = e.target.closest('.bagTitle')?.closest('#bag-modal,#equip-modal')
  if (win && !e.target.closest('button') && e.pointerType === 'mouse' && !e.button) {
    win.style.left = win.offsetLeft + 'px'
    win.style.removeProperty('--inventory-x')
  }
}, true)

;(() => {
  const win = $('equip-modal')
  win.innerHTML = `
    <div class="bagTitle equipTitle"><strong>◆　裝備</strong>
      <button class="inventorySwitch" data-op="bag">背包</button><button data-op="close" aria-label="關閉">✕</button>
    </div>
    <div class="equipBody">
      <div class="equipStage">
        <canvas width="48" height="72" aria-label="目前造型"></canvas>
        ${Object.entries(EQUIP_SLOTS).map(([slot,d]) =>
          `<button class="bagCell" data-slot="${slot}" aria-label="${d.label}"></button>`).join('')}
        <strong></strong>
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
  let selected, hover, frame, sheet, look, petId, detailId
  const lock = find('[data-op=lock]')
  const off = find('[data-op=off]')
  function detail() {
    for (const b of cells) b.classList.toggle('chosen', b === selected)
    const id = (hover?.item ? hover : selected)?.item || ''
    if (id !== detailId) {
      detailId = id
      find('.bagText').innerHTML = id ? `<b>${gearName(id)}</b> · ${ITEMS[id].rarity}${itemInfo(id)}` :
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
    const source = Looks.hd25(state.look, net.hero25 && state.look25) || Looks.sheet(state.look)
    if (source && (source !== sheet || look !== state.look)) {
      drawLookFrame(find('canvas'), state.look, state.look25)
      sheet = source
      look = state.look
    }
    const title = pname() + ' · ' + realmText(state.realm, state.layer)
    const name = find('.equipStage strong')
    if (name.source !== title) name.textContent = name.source = title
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
  document.addEventListener('lookLoaded', render)
  function close() {
    if (!open()) return
    win.classList.add('hidden')
    touches.clear()
    cancelAnimationFrame(frame)
    frame = 0
    hover = null
  }
  function show() {
    resetTownTouches()
    if (open()) return gameWindows.raise(win)
    gameWindows.inventory('equip')
    win.classList.remove('hidden')
    gameWindows.raise(win)
    arrangeInventory(win)
    detail()
    render()
  }
  function remove(b) {
    const slot = b?.dataset.slot
    if (b?.item && state.equipped[slot] === b.item) unequipSlot(slot)
  }
  function activate(b) {
    if (!open() || !b || b.hidden) return
    b.blur()
    const {op,slot} = b.dataset
    if (op === 'close') return close()
    if (op === 'pets') return orpgOpen('pets')
    if (op === 'bag') return bagOpen() ? gameWindows.raise($('bag-modal')) : toggleBagPanel()
    if (op === 'lock') return bagUI.toggleLock(selected?.item, b).finally(render)
    if (op === 'off') return remove(selected)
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
  Object.assign(window, {equipOpen:open, closeEquipPanel:close, showEquipPanel:show,
    toggleEquipPanel:() => open() ? close() : show(), renderEquipPanel:render})
})()

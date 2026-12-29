const bagUI = (() => {
  const win = $('bag-modal')
  const tabs = [
    ['全部'], ['丹藥','pill','talisman'], ['裝備','equip','tool'],
    ['材料','material','treasure'], ['靈寵洞府','egg','feed','seed','cub'], ['其他']
  ]
  win.innerHTML = `
    <div class="bagTitle"><strong>◆　修仙行囊</strong><button data-op="close" aria-label="關閉">✕</button></div>
    <div class="bagTabs">${tabs.map(([name], i) => `<button data-tab="${i}">${name}</button>`).join('')}</div>
    <div class="bagBody">
      <div class="bagLeft"><small></small><div class="bagWorn"></div><div class="bagGrid"></div></div>
      <div class="bagDetail"><div class="bagText"></div><div class="bagActions"></div></div>
    </div>
    <div class="bagMoney"></div>
    <dialog aria-label="行囊確認"><p></p><button data-op="cancel" autofocus>取消</button>
      <button data-op="ok">確定</button></dialog>`
  const find = s => win.querySelector(s)
  const grid = find('.bagGrid'), worn = find('.bagWorn')
  const dialog = find('dialog')
  let confirmAfter = 0
  dialog.addEventListener('cancel', e => {
    e.preventDefault()
    dialog.close('cancel')
  })
  function ask(message) {
    if (dialog.open || dialog.onclose) return false
    dialog.querySelector('p').textContent = message
    return new Promise(resolve => {
      dialog.onclose = () => {
        dialog.onclose = null
        resolve(dialog.returnValue === 'ok')
      }
      dialog.returnValue = ''
      confirmAfter = performance.now() + 300
      dialog.showModal()
    })
  }
  const open = () => !win.classList.contains('hidden')
  const quickEffects = new Set(['restoreHp','restoreMp','restoreAll','buff'])
  const touches = new Map(), cells = new Map()
  let tab = 0, filterSlot, selected, hover, frame, drag, pos
  const storageKey = 'bag.position'
  try { pos = JSON.parse(localStorage.getItem(storageKey)) } catch {}
  function position(x = pos?.x, y = pos?.y) {
    const w = Math.max(0, innerWidth - win.offsetWidth), h = Math.max(0, innerHeight - win.offsetHeight)
    const limit = (n, max) => Number.isFinite(n) ? Math.min(max, Math.max(0,n)) : Math.round(max/2)
    pos = { x:limit(x,w), y:limit(y,h) }
    win.style.left = pos.x + 'px'
    win.style.top = pos.y + 'px'
  }
  function close() {
    if (!open()) return
    if (dialog.open) dialog.close('cancel')
    win.classList.add('hidden')
    document.querySelector('[data-nav="bag"]')?.setAttribute('aria-pressed','false')
    touches.clear()
    drag = null
    cancelAnimationFrame(frame)
    frame = 0
  }
  function toggle() {
    resetTownTouches()
    if (open()) return close()
    closeTownPanel()
    if (orpgCoreOpen()) orpgToggleCore(false)
    if (wm.open) wmToggle(false)
    win.classList.remove('hidden')
    document.querySelector('[data-nav="bag"]')?.setAttribute('aria-pressed','true')
    position()
    page(0)
  }
  function page(index) {
    tab = index
    filterSlot = null
    selected = hover = null
    cells.clear()
    grid.scrollTop = 0
    grid.replaceChildren()
    worn.replaceChildren()
    worn.hidden = tab !== 2
    win.querySelectorAll('[data-tab]').forEach((b,i) => b.setAttribute('aria-pressed', i === tab))
    refresh()
  }
  // Keep source strings separate from translated DOM text.
  const sources = new WeakMap()
  function patch(node, html) {
    if (sources.get(node) === html) return
    sources.set(node, html)
    node.innerHTML = html
  }
  function cell(parent) {
    const b = document.createElement('button')
    b.className = 'bagCell'
    b.disabled = true
    parent.append(b)
    return b
  }
  function update(b, id, qty, slot) {
    if (b.item === id && b.qty === qty && b.wornSlot === slot) return
    Object.assign(b, {item:id, qty, wornSlot:slot, disabled:!slot && !id})
    if (slot && !b.hasAttribute('aria-pressed')) b.setAttribute('aria-pressed', 'false')
    const d = ITEMS[id]
    b.dataset.rarity = d?.rarity || ''
    b.setAttribute('aria-label', slot ? `篩選${EQUIP_SLOTS[slot].label}，${d ? '已穿戴' + d.name : '未穿戴'}` : d?.name || '空格')
    b.classList.toggle('vacant', !!slot && !d)
    b.innerHTML = d ? itemArt(id) + (slot ? '' : `<span class="bagQty">${qty}</span>`) : slot ? EQUIP_SLOTS[slot].label : ''
  }
  function detail() {
    const previous = find('.chosen')
    if (previous !== selected) {
      previous?.classList.remove('chosen')
      selected?.classList.add('chosen')
    }
    const b = hover?.item ? hover : selected
    const id = b?.item, d = ITEMS[id]
    patch(find('.bagText'), d ? `<b>${gearName(id)}</b> · ${d.rarity}${b.wornSlot ? ' · 已穿戴' : ''}${itemInfo(id)}` : '<span class="bagHint">選取物品查看詳情</span>')
    const button = (op,label) => `<button data-op="${op}">${label}</button>`
    const key = selected?.item, def = ITEMS[key]
    patch(find('.bagActions'), !def ? '' : selected.wornSlot ? button('off','卸下') :
      bagToolAction(key) + (def.effect ? button('use','使用') : '') +
      (def.equip ? button('equip','穿戴') : '') +
      (def.sell > 0 ? button('sell',`出售 1 個 · ${sellPrice(key)} 靈石`) : ''))
  }
  function draw() {
    frame = 0
    if (!open()) return
    const money = n => Number(n || 0).toLocaleString('en-US')
    patch(find('.bagMoney'), `<span>靈石 ${money(state.stones)}</span><span>仙玉 ${money(state.jade)}</span>` +
      (state.sect ? `<span>貢獻 ${money(state.contribution)}</span>` : ''))
    if (tab === 2) Object.keys(EQUIP_SLOTS).forEach((slot,i) =>
      update(worn.children[i] || cell(worn), state.equipped[slot], 1, slot))
    const ids = Object.keys(state.inventory).filter(id => {
      if (!(state.inventory[id] > 0) || !ITEMS[id]) return false
      if (filterSlot) return ITEMS[id].type === 'equip' && ITEMS[id].equip?.slot === filterSlot
      const category = tabs.findIndex(t => t.includes(ITEMS[id].type))
      return !tab || tab === (category < 0 ? 5 : category)
    })
    patch(find('small'), `${filterSlot ? EQUIP_SLOTS[filterSlot].label + '・' : ''}共 ${ids.length} 種・無格數上限`)
    if (!cells.size) {
      const rank = ['史詩','稀有','精良','普通']
      ids.sort((a,b) => rank.indexOf(ITEMS[a].rarity) - rank.indexOf(ITEMS[b].rarity) ||
        ITEMS[a].name.localeCompare(ITEMS[b].name,'zh-Hant') || (ITEMS[b].quality || 0) - (ITEMS[a].quality || 0))
    }
    for (const id of ids) if (!cells.has(id)) cells.set(id, grid.children[cells.size] || cell(grid))
    for (const [id,b] of cells) {
      const q = state.inventory[id] || 0
      update(b, q > 0 ? id : null, q)
    }
    const columns = getComputedStyle(grid).gridTemplateColumns.split(' ').length
    const count = Math.max(cells.size, columns * Math.floor((grid.clientHeight + 2)/54))
    while (grid.childElementCount < count) cell(grid)
    while (grid.childElementCount > count) grid.lastChild.remove()
    detail()
  }
  function refresh() {
    if (open() && !frame) frame = requestAnimationFrame(draw)
  }
  new ResizeObserver(refresh).observe(grid)
  window.addEventListener('resize', () => { if (open()) { position(); refresh() } })
  async function activate(b) {
    if (!open() || !b || b.disabled || !win.contains(b) || document.querySelector('dialog.wood[open]')) return
    const {tab:index, op, toolAction, tool} = b.dataset
    if (dialog.open) {
      if (dialog.contains(b) && (op !== 'ok' || performance.now() >= confirmAfter)) dialog.close(op)
      return
    }
    if (dialog.contains(b)) return
    b.blur()
    if (op === 'close') return close()
    if (index != null) return page(+index)
    if (b.wornSlot) {
      filterSlot = filterSlot === b.wornSlot ? null : b.wornSlot
      for (const part of worn.children) part.setAttribute('aria-pressed', part.wornSlot === filterSlot)
      selected = b.item ? b : null
      hover = null
      cells.clear()
      grid.replaceChildren()
      grid.scrollTop = 0
      detail()
      return refresh()
    }
    if (b.item) {
      selected = b
      hover = null
      return detail()
    }
    const id = selected?.item, d = ITEMS[id]
    if (!d) return
    if (selected.wornSlot) {
      if (op === 'off' && state.equipped[selected.wornSlot] === id) unequipSlot(selected.wornSlot)
      return
    }
    if (!(state.inventory[id] > 0)) return
    if (toolAction && tool === id) act(toolAction, {id})
    if (op === 'equip' && d.equip) equipItem(id)
    if (op === 'use' && d.effect) useItem(id)
    if (op === 'sell' && d.sell > 0) {
      if (d.equip || d.type === 'egg' || d.currency === 'jade' || !['普通','精良'].includes(d.rarity)) {
        if (!await ask(`確定出售 1 個${d.name}，換取 ${sellPrice(id)} 靈石？`)) return
      }
      if (open() && selected?.item === id && state.inventory[id] > 0) sellItem(id)
    }
  }
  win.addEventListener('pointerover', e => {
    if (e.pointerType !== 'mouse') return
    const next = e.target.closest('.bagCell')
    if (next !== hover) { hover = next; detail() }
  })
  win.addEventListener('pointerleave', () => { hover = null; detail() })
  win.addEventListener('dblclick', e => {
    const b = e.target.closest('.bagCell'), id = b?.item
    if (!id || b.wornSlot || e.pointerType === 'touch' || e.sourceCapabilities?.firesTouchEvents || !(state.inventory[id] > 0)) return
    b.blur()
    const def = ITEMS[id]
    if (def.equip) return equipItem(id)
    const effects = [].concat(def.effect || [])
    if (effects.length && effects.every(effect => quickEffects.has(effect.type))) useItem(id)
  })
  const title = find('.bagTitle')
  win.addEventListener('pointerdown', e => {
    const b = e.target.closest('button')
    if (e.pointerType === 'touch' && b) {
      touches.set(e.pointerId, {b, x:e.clientX, y:e.clientY, item:b.item || selected?.item})
      b.setPointerCapture(e.pointerId)
    } else if (!b && title.contains(e.target) && e.button === 0 && e.pointerType === 'mouse') {
      drag = {id:e.pointerId, x:e.clientX-pos.x, y:e.clientY-pos.y}
      win.setPointerCapture(e.pointerId)
    }
  })
  function motion(e) {
    const t = touches.get(e.pointerId)
    if (t && Math.hypot(e.clientX-t.x,e.clientY-t.y) > 9) touches.delete(e.pointerId)
    if (drag?.id === e.pointerId) position(e.clientX-drag.x,e.clientY-drag.y)
  }
  win.addEventListener('pointermove', motion)
  // Compatibility clicks can target the game after the panel disappears.
  let recent = []
  const near = (t,e) => Math.hypot(e.clientX-t.x,e.clientY-t.y) <= 24
  window.addEventListener('pointerdown', e => {
    if (e.pointerType === 'mouse') recent = recent.filter(t => !near(t,e))
  }, true)
  function suppressTouchClick(e) {
    if (e.detail <= 0) return
    const now = performance.now()
    if (recent.some(t => now < t.until && near(t,e))) {
      e.preventDefault()
      e.stopImmediatePropagation()
    }
  }
  window.addEventListener('click', suppressTouchClick, true)
  window.addEventListener('dblclick', suppressTouchClick, true)
  win.addEventListener('pointerup', e => {
    motion(e)
    if (e.pointerType === 'touch') {
      const now = performance.now()
      recent = recent.filter(t => now < t.until)
      recent.push({x:e.clientX, y:e.clientY, until:now+700})
    }
    if (drag?.id === e.pointerId) {
      drag = null
      try { localStorage.setItem(storageKey, JSON.stringify(pos)) } catch {}
    }
    const t = touches.get(e.pointerId)
    touches.delete(e.pointerId)
    if (t && t.b.contains(document.elementFromPoint(e.clientX,e.clientY)) &&
        (!t.b.closest('.bagActions,.bagGrid,.bagWorn') || t.item === (t.b.item || selected?.item))) activate(t.b)
  })
  win.addEventListener('pointercancel', e => {
    touches.delete(e.pointerId)
    if (drag?.id === e.pointerId) drag = null
  })
  win.addEventListener('click', e => {
    if (e.detail && (e.pointerType === 'touch' || e.sourceCapabilities?.firesTouchEvents)) return
    activate(e.target.closest('button'))
  })
  function otherOverlay() {
    return [...document.querySelectorAll('dialog[open],[role="alertdialog"]')].some(el =>
      el !== dialog && el.getClientRects().length && getComputedStyle(el).visibility === 'visible')
  }
  let held = false
  window.addEventListener('keydown', e => {
    if (e.key === 'Escape') {
      if (!(open() || held && e.repeat) || otherOverlay()) return
      e.preventDefault()
      e.stopImmediatePropagation()
      if (e.repeat) return
      held = true
      if (dialog.open) dialog.close('cancel')
      else close()
      return
    }
    if (open() && e.repeat && (e.key === 'Enter' || e.key === ' ') &&
        (dialog.open || win.contains(e.target))) {
      e.preventDefault()
      e.stopImmediatePropagation()
    }
    // Preserve native focus traversal and button activation.
    if (dialog.open) e.stopImmediatePropagation()
  }, true)
  window.addEventListener('keyup', e => {
    if (e.key === 'Escape') held = false
    if (dialog.open) e.stopImmediatePropagation()
  }, true)
  return {open, close, toggle, refresh, ask}
})()
function bagOpen() { return bagUI.open() }
function closeBagPanel() { bagUI.close() }
function toggleBagPanel() { bagUI.toggle() }
function renderBagPanel(force) { bagUI.refresh() }

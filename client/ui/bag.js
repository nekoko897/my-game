const bagUI = (() => {
  const win = $('bag-modal')
  const tabs = [
    ['全部'], ['丹藥','pill','talisman'], ['裝備','equip','tool'],
    ['材料','material','treasure'], ['靈寵洞府','egg','feed','seed','cub'], ['其他']
  ]
  win.innerHTML = `
    <div class="bagTitle"><strong>◆　修仙行囊</strong><button class="inventorySwitch" data-op="wardrobe">裝備</button><button data-op="close" aria-label="關閉">✕</button></div>
    <div class="bagTabs">${tabs.map(([name], i) => `<button data-tab="${i}">${name}</button>`).join('')}</div>
    <div class="bagBody">
      <div class="bagLeft"><div class="bagCount"><small></small><button hidden data-op="batch">批次出售</button></div><div class="bagWorn"></div><div class="bagGrid"></div></div>
      <div class="bagDetail"><div class="bagText"></div><div class="bagActions"></div></div>
    </div>
    <div class="bagMoney"></div>
    <dialog aria-label="物品確認"><p></p><div></div><button data-op="cancel" autofocus>取消</button>
      <button data-op="ok">確定</button></dialog>`
  const find = s => win.querySelector(s)
  const grid = find('.bagGrid'), worn = find('.bagWorn')
  const dialog = find('dialog')
  dialog.className = 'itemConfirm'
  document.body.append(dialog)
  bindButtons(dialog, b => {
    if (!dialog.open || !b || b.disabled) return
    if (b.dataset.op !== 'cancel') {
      if (performance.now() < confirmAfter) return
      b.disabled = true
    }
    dialog.close(b.dataset.op)
  }, () => confirmAfter)
  let confirmAfter = 0
  dialog.addEventListener('cancel', e => {
    e.preventDefault()
    dialog.close('cancel')
  })
  function cancelAsk() {
    if (dialog.open) dialog.close('cancel')
  }
  function ask(message, content, picker = false) {
    if (dialog.open || dialog.onclose) return false
    dialog.querySelector('p').textContent = message
    dialog.querySelector('div').replaceChildren(...(content ? [content] : []))
    dialog.querySelector('[data-op=ok]').hidden = picker
    return new Promise(resolve => {
      dialog.onclose = () => {
        dialog.onclose = null
        resolve(picker ? dialog.returnValue : dialog.returnValue === 'ok')
      }
      dialog.querySelector('[data-op=ok]').disabled = false
      dialog.returnValue = ''
      confirmAfter = picker ? 0 : performance.now() + 300
      resetTownTouches()
      town.keys = {}
      dialog.showModal()
    })
  }
  async function chooseSlot(id) {
    const slots = document.createElement('section')
    slots.className = 'pillSlots'
    for (const {i,label,name} of quickPill.slots()) {
      const b = document.createElement('button')
      b.dataset.op = String(i)
      b.textContent = label + '\n' + name
      slots.append(b)
    }
    const result = await ask('選擇快捷列位置・' + ITEMS[id].name, slots, true)
    if (/^[0-8]$/.test(result)) quickPill.put(Number(result), id)
  }
  const modern = () => Array.isArray(state.locked)
  const locked = id => modern() && state.locked.includes(id)
  const locking = new Set()
  async function toggleLock(id, b) {
    if (!modern() || !id || locking.has(id)) return
    locking.add(id)
    b.disabled = true
    try { await act('lock', {id, on:!locked(id)}) }
    finally { locking.delete(id); b.disabled = false; refresh() }
  }
  let selling = false, nextSale = 0, amount = 1, amountId
  function requestId() {
    return globalThis.crypto?.randomUUID?.() ||
      Date.now().toString(36) + '_' + Math.random().toString(36).slice(2)
  }
  let batch = null
  const eligible = id => modern() && state.inventory[id] > 0 && ITEMS[id]?.sell > 0 && !locked(id)
  const valuable = d => !!(d.equip || d.type === 'equip' || d.type === 'egg' ||
    d.currency === 'jade' || !['普通','精良'].includes(d.rarity))
  function snapshot() {
    const items = []
    let count = 0, total = 0
    for (const id of batch) {
      if (!eligible(id)) { batch.delete(id); continue }
      const qty = state.inventory[id]
      items.push({id, qty, expectedQty:qty})
      count += qty
      total += qty * sellPrice(id)
    }
    return {items,count,total}
  }
  const money = n => Number(n || 0).toLocaleString('en-US')
  async function waitForSaleResponse(request) {
    let timer
    try {
      return await Promise.race([request, new Promise(resolve => {
        timer = setTimeout(() => resolve(null), 8000)
      })])
    } catch {
      return null
    } finally {
      clearTimeout(timer)
    }
  }
  async function sendSale(payload) {
    const token = net.token
    for (const delay of [0, 300, 900]) {
      if (delay) await new Promise(resolve => setTimeout(resolve, delay))
      if (net.token !== token) return
      const result = await waitForSaleResponse(act('sellMany', payload))
      if (result?.ok) return result
      if (result?.error && !['操作太快','無法連線到伺服器'].includes(result.error)) break
    }
    if (net.token === token) {
      await waitForSaleResponse(act('sync'))
      addLog('出售沒有完成，請確認數量後再試', 'danger')
    }
  }
  function confirmBatch({items,count,total}) {
    const list = document.createElement('section')
    list.className = 'batchList'
    items.sort((a,b) => valuable(ITEMS[b.id]) - valuable(ITEMS[a.id]))
    for (const {id,qty} of items) {
      const row = document.createElement('div'), d = ITEMS[id]
      row.textContent = (valuable(d) ? '【貴重】' : '') + d.name + ' × ' + money(qty)
      list.append(row)
    }
    return ask(`確定出售以下 ${money(count)} 件物品，換取 ${money(total)} 靈石？`, list)
  }
  async function sell(id, qty, button, selection = null) {
    const d = ITEMS[id], expectedQty = state.inventory[id]
    if (selling || performance.now() < nextSale) return
    const sale = selection && snapshot()
    if (sale ? !sale.items.length : locked(id) || !(d?.sell > 0) || !(expectedQty >= qty)) return
    const payload = modern() ? {requestId:requestId(), items:sale?.items || [{id,qty,expectedQty}]} : null
    const label = button.textContent
    selling = true
    try {
      if (sale) {
        if (!await confirmBatch(sale) || batch !== selection) return
      } else if (qty > 1 || valuable(d)) {
        if (!await ask(`確定出售 ${money(qty)} 個「${d.name}」，換取 ${money(qty * sellPrice(id))} 靈石？`)) return
      }
      if (locked(id)) return
      button.disabled = true
      button.textContent = '處理中…'
      if (sale) detail()
      const result = await (payload ? sendSale(payload) : sellItem(id))
      if (sale && result?.ok && batch === selection) batch = null
    } finally {
      selling = false
      nextSale = performance.now() + 300
      button.textContent = label
      button.disabled = locked(id)
      refresh()
    }
  }
  const open = () => !win.classList.contains('hidden')
  const quickEffects = new Set(['restoreHp','restoreMp','restoreAll','buff'])
  const cells = new Map()
  let tab = 0, filterSlot, selected, hover, frame
  function close() {
    if (!open()) return
    cancelAsk()
    batch = null
    win.classList.add('hidden')
    document.querySelector('[data-nav="bag"]')?.setAttribute('aria-pressed','false')
    touches.clear()
    cancelAnimationFrame(frame)
    frame = 0
  }
  function toggle() {
    resetTownTouches()
    if (open()) return close()
    gameWindows.inventory('bag')
    win.classList.remove('hidden')
    document.querySelector('[data-nav="bag"]')?.setAttribute('aria-pressed','true')
    gameWindows.raise(win)
    arrangeInventory(win)
    page(0)
  }
  function page(index) {
    amount = 1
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
    b.classList.toggle('itemLocked', !!id && locked(id))
    const drag = id && !slot && !batch && !$('townWrap')?.classList.contains('phoneUi') && window.quickPill?.can(id)
    if (drag) {
      if (b.dataset.itemDrag !== id) {
        b.draggable = true
        b.dataset.itemDrag = id
      }
    } else {
      b.removeAttribute('draggable')
      delete b.dataset.itemDrag
    }
    b.disabled = batch ? !!slot || !eligible(id) : !slot && !id
    b.classList.toggle('batchPicked', !!(!slot && batch?.has(id)))
    if (b.item === id && b.qty === qty && b.wornSlot === slot) return
    Object.assign(b, {item:id, qty, wornSlot:slot})
    if (slot && !b.hasAttribute('aria-pressed')) b.setAttribute('aria-pressed', 'false')
    const d = ITEMS[id]
    b.dataset.rarity = d?.rarity || ''
    b.setAttribute('aria-label', slot ? `篩選${EQUIP_SLOTS[slot].label}，${d ? '已穿戴' + d.name : '未穿戴'}` : d?.name || '空格')
    b.classList.toggle('vacant', !!slot && !d)
    b.innerHTML = d ? itemArt(id) + (slot ? '' : `<span class="bagQty">${qty}</span>`) : slot ? EQUIP_SLOTS[slot].label : ''
  }
  function detail(summary) {
    const button = (op,label) => `<button data-op="${op}">${label}</button>`
    if (batch) {
      const {items,count,total} = summary || snapshot()
      patch(find('.bagText'), `已選 ${items.length} 種・共 ${money(count)} 件・${money(total)} 靈石（上限 200 種）`)
      patch(find('.bagActions'), button('submit',selling ? '處理中…' : '出售') + button('clear','清除') + button('exit','取消'))
      for (const b of find('.bagActions').children) b.disabled = selling || (!items.length && b.dataset.op !== 'exit')
      return
    }
    const previous = find('.chosen')
    if (previous !== selected) {
      previous?.classList.remove('chosen')
      selected?.classList.add('chosen')
    }
    const b = hover?.item ? hover : selected
    const id = b?.item, d = ITEMS[id]
    patch(find('.bagText'), d ? `<b>${gearName(id)}</b> · ${d.rarity}${b.wornSlot ? ' · 已穿戴' : ''}${itemInfo(id)}` : '<span class="bagHint">選取物品查看詳情</span>')

    const key = selected?.item, def = ITEMS[key]
    if (amountId !== key || !modern()) amount = 1
    amountId = key
    amount = Math.max(1, Math.min(amount, state.inventory[key] || 1))
    let actions = ''
    if (def) {
      actions = selected.wornSlot ? button('off','卸下') :
        bagToolAction(key) + (def.effect ? button('use','使用') : '') + (def.equip ? button('equip','穿戴') : '')
      if (modern()) actions += button('lock', locked(key) ? '解鎖' : '上鎖')
      if (!selected.wornSlot && window.quickPill?.can(key)) actions += button('quick','快捷列')
      if (locked(key)) actions += '<span>已上鎖，不能出售或拍賣</span>'
      else if (!selected.wornSlot && def.sell > 0) {
        if (modern()) actions += `<div class="saleQty">${button('less','−')}<strong>${money(amount)}</strong>${button('more','＋')}${button('ten','＋10')}${button('all','全部')}</div>`
        actions += button('sell',selling ? '處理中…' : `出售 ${money(amount)} 個・${money(amount * sellPrice(key))} 靈石`)
      }
    }
    patch(find('.bagActions'), actions)
    const sale = find('[data-op=sell]'), lock = find('[data-op=lock]')
    if (sale) sale.disabled = selling
    if (lock) lock.disabled = locking.has(key)
  }
  function draw() {
    frame = 0
    if (!open()) return
    if (town.dragging) return refresh()
    if (!modern()) batch = null
    const summary = batch && snapshot()
    const start = find('[data-op=batch]')
    start.hidden = !modern() || !!batch
    start.disabled = selling
    win.classList.toggle('batchMode', !!batch)
    patch(find('.bagMoney'), `<span>靈石 ${money(state.stones)}</span><span>仙玉 ${money(state.jade)}</span>` +
      (state.sect ? `<span>貢獻 ${money(state.contribution)}</span>` : ''))
    if (tab === 2) Object.keys(EQUIP_SLOTS).forEach((slot,i) => {
      const b = worn.children[i] || cell(worn)
      update(b, state.equipped[slot], 1, slot)
      const pressed = String(filterSlot === slot)
      if (b.getAttribute('aria-pressed') !== pressed) b.setAttribute('aria-pressed', pressed)
    })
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
    detail(summary)
  }
  function refresh() {
    if (open() && !frame) frame = requestAnimationFrame(draw)
  }
  new ResizeObserver(refresh).observe(grid)
  window.addEventListener('resize', () => { if (open()) refresh() })
  async function activate(b) {
    if (!open() || !b || b.disabled || !win.contains(b) || document.querySelector('dialog.wood[open]')) return
    const {tab:index, op, toolAction, tool} = b.dataset
    if (dialog.open) return
    b.blur()
    if (op === 'wardrobe') return showEquipPanel()
    if (op === 'close') return close()
    if (index != null) return page(+index)
    if (op === 'batch' && modern() && !selling && !batch) {
      batch = new Set()
      selected?.classList.remove('chosen')
      selected = hover = null
      return refresh()
    }
    if (batch) {
      if (selling || b.wornSlot) return
      if (op === 'submit') return sell(null, 0, b, batch)
      if (op === 'exit') batch = null
      else if (op === 'clear') batch.clear()
      else if (eligible(b.item) && !batch.delete(b.item) && batch.size < 200) batch.add(b.item)
      return refresh()
    }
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
    if (op === 'lock') return toggleLock(id, b)
    if (selected.wornSlot) {
      if (op === 'off' && state.equipped[selected.wornSlot] === id) unequipSlot(selected.wornSlot)
      return
    }
    if (!(state.inventory[id] > 0)) return
    if (toolAction && tool === id) act(toolAction, {id})
    if (op === 'equip' && d.equip) equipItem(id)
    if (op === 'quick' && window.quickPill?.can(id)) return chooseSlot(id)
    if (op === 'use' && d.effect) useItem(id)
    if (op === 'sell') return sell(id, modern() ? amount : 1, b)
    if (op === 'less') amount--
    else if (op === 'more') amount++
    else if (op === 'ten') amount += 10
    else if (op === 'all') amount = state.inventory[id]
    else return
    detail()
  }
  win.addEventListener('pointerover', e => {
    if (batch || town.dragging || e.pointerType !== 'mouse') return
    const next = e.target.closest('.bagCell')
    if (next !== hover) { hover = next; detail() }
  })
  win.addEventListener('dragstart', refresh)
  win.addEventListener('pointerleave', () => { hover = null; if (!town.dragging) detail() })
  win.addEventListener('dblclick', e => {
    const b = e.target.closest('.bagCell'), id = b?.item
    if (batch || !id || b.wornSlot || e.pointerType === 'touch' || e.sourceCapabilities?.firesTouchEvents || !(state.inventory[id] > 0)) return
    b.blur()
    const def = ITEMS[id]
    if (def.equip) return equipItem(id)
    const effects = [].concat(def.effect || [])
    if (effects.length && effects.every(effect => quickEffects.has(effect.type))) useItem(id)
  })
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
  function bindButtons(win, activate, identity) {
    const touches = new Map()
    win.addEventListener('pointerdown', e => {
      const b = e.target.closest('button')
      if (e.pointerType === 'touch' && b) {
        touches.set(e.pointerId, {b, x:e.clientX, y:e.clientY, item:identity(b)})
        b.setPointerCapture(e.pointerId)
      }
    })
    function motion(e) {
      const t = touches.get(e.pointerId)
      if (t && Math.hypot(e.clientX-t.x,e.clientY-t.y) > 9) touches.delete(e.pointerId)
    }
    win.addEventListener('pointermove', motion)
    win.addEventListener('pointerup', e => {
      motion(e)
      if (e.pointerType === 'touch' && !e.target.closest('input,select,label,option')) {
        const now = performance.now()
        recent = recent.filter(t => now < t.until)
        recent.push({x:e.clientX, y:e.clientY, until:now+700})
      }
      const t = touches.get(e.pointerId)
      touches.delete(e.pointerId)
      if (t && t.b.contains(document.elementFromPoint(e.clientX,e.clientY)) &&
          t.item === identity(t.b)) activate(t.b)
    })
    win.addEventListener('pointercancel', e => {
      touches.delete(e.pointerId)
    })
    win.addEventListener('click', e => {
      if (e.detail && (e.pointerType === 'touch' || e.sourceCapabilities?.firesTouchEvents)) return
      activate(e.target.closest('button'))
    })
    return touches
  }
  const touches = bindButtons(win, activate, b =>
    b.closest('.bagActions,.bagGrid,.bagWorn') ? b.item || selected?.item : null)
  function showSlot(slot) {
    if (!open()) toggle()
    else gameWindows.raise(win)
    page(2)
    filterSlot = slot
  }
  window.addEventListener('keydown', e => {
    if (e.repeat && (e.key === 'Enter' || e.key === ' ') &&
        (dialog.open || win.contains(e.target))) {
      e.preventDefault()
      e.stopImmediatePropagation()
    }
    // Preserve native focus traversal and button activation.
    if (dialog.open) e.stopImmediatePropagation()
  }, true)
  for (const type of ['keyup','keypress']) window.addEventListener(type, e => {
    if (dialog.open) e.stopImmediatePropagation()
  }, true)
  return {modern, locked, toggleLock, sell, open, close, toggle, refresh, ask, cancelAsk, bindButtons, showSlot}
})()
function bagOpen() { return bagUI.open() }
function closeBagPanel() { bagUI.close() }
function toggleBagPanel() { bagUI.toggle() }
function renderBagPanel(force) { bagUI.refresh() }

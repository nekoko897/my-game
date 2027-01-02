function closeInventoryWindows() {
  bagUI.cancelAsk()
  closeBagPanel()
  window.closeEquipPanel?.()
}

function renderInventoryWindows(force) {
  if (bagOpen()) renderBagPanel(force)
  if (window.equipOpen?.()) window.renderEquipPanel?.(force)
}

const gameWindows = (() => {
  const inventorySelector = '#bag-modal,#equip-modal'
  const floating = '#townSide,#orpgCoreWin'
  const positions = new Map()
  const key = el => el.matches(floating) ? 'panel.position' : el.id === 'bag-modal' ? 'bag.position' : 'equip.position'
  let panel, drag, topInventory, observedWrap
  const compact = () => townPhone() || innerWidth <= 600

  function closeOthers() {
    wmToggle(false)
    if (orpgCoreOpen()) orpgToggleCore(false)
    $('help-modal').hidden = true
    if ($('settingsWin')?.open) $('settingsWin').close()
  }
  function switchPanel(next) {
    if (panel === next) return false
    panel = next
    if (next) {
      closeInventoryWindows()
      closeOthers()
    }
    return true
  }
  function closeAll() {
    closeInventoryWindows()
    closeTownPanel()
    closeOthers()
  }
  function inventory(which) {
    closeTownPanel()
    closeOthers()
    if (compact()) {
      if (which === 'bag') window.closeEquipPanel?.()
      else closeBagPanel()
    }
  }
  function raise(el) {
    if (el.matches(inventorySelector)) {
      topInventory = el
      for (const item of document.querySelectorAll(inventorySelector)) item.style.zIndex = item === el ? 61 : 60
    }
    place(el)
  }
  function place(el, point) {
    const side = el.matches(floating)
    if (compact()) {
      const style = side ? $('townWrap').style : el.style
      style.removeProperty(side ? '--panel-left' : 'left')
      style.removeProperty(side ? '--panel-top' : 'top')
      if (!side) style.removeProperty('--inventory-x')
      return
    }
    const id = key(el)
    if (!positions.has(id)) {
      let saved
      try { saved = JSON.parse(localStorage.getItem(id)) } catch {}
      positions.set(id, saved)
    }
    const wrap = $('townWrap')
    const menuWidth = innerWidth > 1100 && innerHeight > 480 ? 126 : 88
    const xMax = innerWidth - el.offsetWidth - (side ? menuWidth : 0)
    const yMax = innerHeight - el.offsetHeight - (side ? parseFloat(wrap.style.getPropertyValue('--bar-h')) || 130 : 0)
    const pos = point || positions.get(id)
    const limit = (v, max, fraction) => Math.max(0, Math.min(max, Number.isFinite(v) ? v : Math.round(max * fraction)))
    const x = limit(pos?.x, xMax, side ? .68 : .5)
    const y = limit(pos?.y, yMax, .5)
    if (point) positions.set(id, {x,y})
    const style = side ? wrap.style : el.style
    style.setProperty(side ? '--panel-left' : 'left', x + 'px')
    style.setProperty(side ? '--panel-top' : 'top', y + 'px')
  }
  const sizes = new ResizeObserver(entries => {
    for (const {target} of entries) if (target.offsetWidth) place(target)
  })
  // control.js can also remount directly on resize, without calling renderInfo.
  const mounts = new MutationObserver(() => {
    if (!observedWrap.style.getPropertyValue('--panel-width')) layout()
  })
  function layout() {
    const wrap = $('townWrap')
    if (!wrap?.classList.contains('orpg')) return
    if (wrap !== observedWrap) {
      mounts.disconnect()
      observedWrap = wrap
      mounts.observe(wrap, {attributes:true, attributeFilter:['style']})
    }
    const side = $('townSide')
    const close = $('townSideClose')
    if (!close.hasAttribute('aria-label')) {
      close.setAttribute('aria-label','關閉')
      close.textContent = '✕'
    }
    const wide = ['cave','sect','codex','life','market','gm'].includes(panel)
    wrap.style.setProperty('--panel-width', wide ? '760px' : ['report','party'].includes(panel) ? '440px' : '560px')
    if (panel || orpgCoreOpen()) townInsets('layout', wrap)
    // townMount clears both inline styles, even when only the contents changed.
    for (const el of [side, $('orpgCoreWin')]) {
      if (!el || el.hidden || el.style.display === 'none') continue
      sizes.observe(el)
      place(el)
    }
  }
  let resizeFrame
  function fitWindows() {
    cancelAnimationFrame(resizeFrame)
    resizeFrame = requestAnimationFrame(refit)
  }
  function refit() {
    layout()
    for (const el of document.querySelectorAll(inventorySelector)) if (el.offsetWidth) place(el)
    arrangeInventory($('equip-modal'))
  }
  window.addEventListener('resize', fitWindows)
  window.addEventListener('orientationchange', fitWindows)
  window.visualViewport?.addEventListener('resize', fitWindows)
  window.addEventListener('pointerdown', e => {
    const el = e.target.closest(floating + ',' + inventorySelector)
    if (!el) return
    if (el.matches(inventorySelector) && topInventory !== el) raise(el)
    if (compact() || e.pointerType !== 'mouse' || e.button || e.target.closest('button')) return
    if (!e.target.closest('#info-title,#townSide > div:first-child,#orpgCoreWin > div:first-child,.bagTitle,.equipTitle')) return
    const rect = el.getBoundingClientRect()
    drag = {el, id:e.pointerId, x:e.clientX-rect.left, y:e.clientY-rect.top}
    el.setPointerCapture(e.pointerId)
    e.preventDefault()
  }, true)
  function move(e) {
    if (drag?.id !== e.pointerId) return
    const {el,x,y} = drag
    if (!el.offsetWidth || compact()) { drag = null; return }
    place(el, {x:e.clientX-x, y:e.clientY-y})
    if (e.type === 'pointerup') {
      try { localStorage.setItem(key(el), JSON.stringify(positions.get(key(el)))) } catch {}
      drag = null
    }
  }
  window.addEventListener('pointermove', move, true)
  window.addEventListener('pointerup', move, true)
  window.addEventListener('pointercancel', () => { drag = null }, true)

  let held = false
  window.addEventListener('keyup', e => { if (e.key === 'Escape') held = false }, true)
  window.addEventListener('keydown', e => {
    if (e.key !== 'Escape' || e.isComposing) return
    if ($('lookPicker')?.open) {
      e.preventDefault()
      e.stopImmediatePropagation()
      return
    }
    if (document.querySelector('[aria-labelledby="dcTitle"]')?.offsetWidth) {
      held = true
      e.preventDefault()
      e.stopImmediatePropagation()
      return
    }
    if (e.target.id === 'orpgChatInput') { held = true; return }
    const active = document.activeElement
    const dialog = active.closest('dialog[open]') || document.querySelector('dialog[open]')
    const alert = [...document.querySelectorAll('[role=alertdialog]')].find(el => el.offsetWidth)
    let close
    if (held && e.repeat) {
      e.preventDefault()
      e.stopImmediatePropagation()
      return
    }
    if (alert && !dialog?.matches(':modal')) {
      if (!alert.contains($('mailAccept'))) return e.stopImmediatePropagation()
      close = () => $('mailAccept').click()
    } else if (active.matches('input,textarea,select,[contenteditable=true]') &&
               active.closest('dialog,' + floating + ',' + inventorySelector + ',#wmWin,#help-modal')) {
      close = () => active.blur()
    } else if (dialog) {
      close = () => {
        if (dialog.dispatchEvent(new Event('cancel', {cancelable:true})) && dialog.open) dialog.close('cancel')
      }
    } else if (!$('help-modal').hidden) close = () => $('closeHelpBtn').click()
    else if (window.equipOpen?.() && (!bagOpen() || topInventory?.id === 'equip-modal')) close = window.closeEquipPanel
    else if (bagOpen()) close = closeBagPanel
    else if (wm.open) close = () => wmToggle(false)
    else if (orpgCoreOpen()) close = () => orpgToggleCore(false)
    else if (state.townPanel) close = closeTownPanel
    if (!close) return
    e.preventDefault()
    e.stopImmediatePropagation()
    held = true
    if (!e.repeat) close()
  }, true)
  return {layout, raise, switchPanel, inventory, closeAll}
})()

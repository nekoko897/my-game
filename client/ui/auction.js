// 拍賣視窗獨立於側欄，推播時保留表單節點。
const auctionUI = (() => {
  const box = document.createElement('dialog')
  box.id = 'auctionWindow'
  box.setAttribute('aria-label', '拍賣場')
  const shade = document.createElement('div')
  shade.id = 'auctionShade'
  shade.hidden = true
  shade.onclick = () => closeTownPanel()
  document.body.append(shade, box)
  const money = n => Number(n).toLocaleString('zh-TW')
  const bidAt = (a,n) => Math.min(a.buyout ?? Infinity, a.current + Math.ceil(a.current*n/100))
  const get = key => box.querySelector('.au-' + key)
  const btn = (key, label) => `<button type="button" data-cmd="${esc(key)}">${label}</button>`
  const options = labels => labels.map((s,i) => `<option value="${i}">${esc(s)}</option>`).join('')
  const slots = Object.keys(EQUIP_SLOTS)
  const cats = ['全部','裝備','工具','材料','丹藥','其他']
  const gathered = new Set(Object.values(R.LIFE_NODES).map(n => n.item))
  function category(id) {
    const d = ITEMS[id]
    // 材料不限定取得來源。
    if (d.type === 'material') return '材料'
    if (d.equip) return '裝備'
    if (R.TOOLS[id]) return '工具'
    if (R.REFINE[id] || gathered.has(id)) return '材料'
    if (['pill','talisman'].includes(d.type)) return '丹藥'
    return '其他'
  }
  const tier = id => ITEMS[id].equip ? ITEMS[id].equip.req + 1 : R.TOOLS[id]?.tier || R.REFINE[id]?.tier || R.LIFE_NODES[id]?.ring
  const mine = name => !!name && name.toLowerCase() === net.name?.toLowerCase()
  const minimum = a => Math.min(a.buyout ?? Infinity, a.current + a.inc)
  const unit = a => a.current / a.qty
  const icon = id => `<span title="${esc(ITEMS[id].desc || '')}" class="au-icon gradeFrame grade${Number(ITEMS[id].quality || 0)}">${itemArt(id)}</span>`
  let hours, tab, cat, expanded, selected, pending = false, confirmation, lastDetail
  const selling = () => tab === 1
  const stock = () => Math.min(99999, state.inventory[selected] || 0)
  const current = () => net.auctions.find(a => a.id === selected)
  const own = () => net.auctions.filter(a => mine(a.seller))
  function sync(open) {
    shade.hidden = !open
    if (!open) { if (box.open) box.close(); return }
    if (!box.open) {
      resetTownTouches()
      town.keys = {}
      town.pad = {}
      town.path = town.goalNpc = null
      if (town.nav) town.nav.auto = false
      box.innerHTML = `
        <div class="au-top"><strong>拍賣場</strong><b class="au-money"></b>${btn('close','✕')}</div>
        <div class="au-tabs">${['購買','出售','我的交易','拍賣紀錄'].map((s,i)=>btn('tab'+i,s)).join('')}<span role="status" class="au-msg"></span></div>
        <div class="au-body">
          <div class="au-cats">${cats.map((s,i)=>btn('cat'+i,'')).join('')}</div>
          <div class="au-main">
            <div class="au-filters">
              <input class="au-search" placeholder="搜尋名稱" type="search" aria-label="搜尋名稱">
              <select class="au-sort" aria-label="排序">${options(['快結束','單價低到高','單價高到低','最新'])}</select>
              ${btn('filter','篩選')}
              <div class="au-extra" hidden>
                <select class="au-slot" aria-label="部位">${options(['全部部位',...slots.map(k=>EQUIP_SLOTS[k].label)])}</select>
                <select class="au-tier" aria-label="階級">${options(['全部階級',...'1234567'.split('').map(n=>n+' 階')])}</select>
                <select class="au-quality" aria-label="品質">${options(['全部品質',...qualityLabels])}</select>
                ${btn('reset','清除篩選')}
              </div>
            </div>
            <div class="au-list"></div>
          </div>
          <div class="au-detail"></div>
        </div>`
      box.show()
      switchTab(0)
    } else refresh()
  }
  function reset() {
    cat = 0
    expanded = false
    get('search').value = ''
    box.querySelectorAll('select').forEach(s => s.selectedIndex = 0)
    get('list').scrollTop = 0
    refresh()
  }
  let historyRequest = 0
  function historyRow(a) {
    const item = Object.hasOwn(ITEMS,a.item) && ITEMS[a.item]
    const name = item ? icon(a.item)+esc(item.name) : '已下架物品'
    const each = a.qty>1 ? '<small>每件 '+(a.price/a.qty).toLocaleString('zh-TW',{maximumFractionDigits:2})+'</small>' : ''
    return `<div class="au-record">
      <time>${new Date(a.at).toLocaleString('zh-TW',{hour12:false})}</time>
      <span>${name} ×${Number(a.qty)}</span>
      <span><b>${money(a.price)}</b>${each}</span>
      <span>${rawText(a.seller)} → ${rawText(a.buyer)}</span></div>`
  }
  async function loadHistory(request) {
    const list = get('list')
    list.innerHTML = '<p role="status">載入中…</p>'
    const r = await api('auction/history',{})
    if (!box.open || request !== historyRequest) return
    if (!r?.ok || !Array.isArray(r.records)) {
      list.innerHTML = '<p role="alert">讀取失敗 '+btn('tab3','重試')+'</p>'
      return
    }
    list.innerHTML = r.records.length
      ? '<div class="au-record au-recordHead"><span>成交時間</span><span>物品 × 數量</span><span>成交價</span><span>賣家 → 買家</span></div>'+r.records.map(historyRow).join('')
      : '<p role="status">目前沒有拍賣紀錄</p>'
  }
  function switchTab(i) {
    historyRequest++
    tab = i
    selected = confirmation = lastDetail = null
    box.dataset.tab = i
    get('msg').textContent = ''
    reset()
    if (tab === 3) loadHistory(historyRequest)
  }
  const heading = '<div class="au-row au-head"><span>物品</span><span>價格</span><span>剩餘</span><span>狀態</span></div>'
  function row(a) {
    const id = a.item
    if (selling()) return `<button class="au-row" data-pick="${esc(a.id)}" aria-pressed="${selected===a.id}">${icon(id)}<span>${esc(ITEMS[id].name)}</span><b>×${Number(a.qty)}</b></button>`
    const name = `${icon(id)}<span>${esc(ITEMS[id].name)} ×${Number(a.qty)}</span>`
    const status = tab !== 2 && mine(a.seller) ? '你的商品' : mine(a.bidder) ? '你領先'
      : !a.bidder ? '無人出價' : tab===2 ? '最高：'+rawText(a.bidder) : '有人出價'
    const each = a.qty>1 ? '<small>每件 '+unit(a).toLocaleString('zh-TW',{maximumFractionDigits:2})+'</small>' : ''
    return `<button class="au-row" data-pick="${esc(a.id)}" aria-pressed="${selected===a.id}">
      <span>${name}</span>
      <span><b>${money(a.current)}</b>${each}${a.buyout ? `<small>一口價 ${money(a.buyout)}</small>` : ''}</span><time data-until="${Number(a.endsAt)}"></time><span class="${mine(a.bidder)?'au-up':''}">${status}</span></button>`
  }
  function refresh() {
    if (!box.open) return
    get('money').textContent = '靈石 ◆ ' + state.stones.toLocaleString()
    const listed = own().filter(a => ITEMS[a.item]), leading = net.auctions.filter(a => ITEMS[a.item] && mine(a.bidder))
    const tabs = get('tabs').querySelectorAll('button')
    tabs.forEach((b,i)=>b.setAttribute('aria-pressed',tab===i))
    tabs[2].textContent = '我的交易 ('+(listed.length+leading.length)+')'
    const list = get('list')
    if (tab === 3) return
    let html
    if (tab === 2) {
      const group = (title,rows) => `<h3>${title}（${rows.length}）</h3>` + (rows.length ? heading+rows.map(row).join('') : '<p>目前沒有交易</p>')
      html = '<p>成交物品、款項與退款會以傳書寄到。</p>'+group('我上架的',listed)+group('我領先的競標',leading)
    } else {
      const all = selling() ? Object.entries(state.inventory)
        .filter(([id,q])=>q>0 && !bagUI.locked(id) && ITEMS[id] && !ITEMS[id].noAuction && /^[a-z]+$/i.test(id) && !SHOP_ITEMS.includes(id))
        .map(([id,qty])=>({id,item:id,qty})) : net.auctions.filter(a=>ITEMS[a.item])
      const matches = (a,i) => !i || category(a.item)===cats[i]
      get('cats').querySelectorAll('button').forEach((b,i)=>{
        b.textContent = cats[i]+' '+all.filter(a=>matches(a,i)).length
        b.setAttribute('aria-pressed',i===cat)
      })
      const q = +get('quality').value, t = +get('tier').value, search = get('search').value.trim().toLowerCase()
      // 收合只隱藏控制項，推播時仍沿用已選條件。
      const slot = +get('slot').value
      get('slot').hidden = cat>1
      get('extra').hidden = !expanded
      const count = [slot,t,q].filter(Boolean).length
      const filter = box.querySelector('[data-cmd=filter]')
      filter.textContent = count ? '篩選 ('+count+')' : '篩選'
      filter.setAttribute('aria-expanded',expanded)
      filter.classList.toggle('au-active',!!count)
      const rows = all.filter(a=>(!slot || ITEMS[a.item].equip?.slot===slots[slot-1]) &&
        matches(a,cat) && (!t || tier(a.item)===t) &&
        (!q || (ITEMS[a.item].quality||0)===q-1) && [ITEMS[a.item].name, I18N.t(ITEMS[a.item].name)].some(name=>name.toLowerCase().includes(search)))
      if (!selling()) rows.sort([(a,b)=>a.endsAt-b.endsAt,(a,b)=>unit(a)-unit(b),(a,b)=>unit(b)-unit(a),(a,b)=>Number(String(b.id).replace(/^a/,''))-Number(String(a.id).replace(/^a/,''))][get('sort').selectedIndex])
      html = rows.length ? (selling()?'':heading)+rows.map(row).join('') :
        '<p>'+(all.length ? '沒有符合篩選的商品 '+btn('reset','清除篩選') : selling()?'背包裡沒有可上架的物品':'目前沒有商品，稍後再來看看。')+'</p>'
    }
    // 清單重排後還原鍵盤焦點與捲動距離。
    const focus = list.contains(document.activeElement) && document.activeElement.dataset.pick
    const top = list.scrollTop
    list.innerHTML = html
    if (focus) Array.from(list.children).find(b=>b.dataset.pick===focus)?.focus({preventScroll:true})
    list.scrollTop = top
    detail()
    tick()
  }
  function compare(id) {
    const eq = ITEMS[id].equip
    if (!eq) return ''
    const old = state.equipped[eq.slot]
    const values = e => Object.fromEntries((e?.bonuses || []).map(b=>[b.type,b.value]))
    const before = values(ITEMS[old]?.equip), after = values(eq)
    return Object.keys({...before,...after}).map(k=>{
      const diff = (after[k]||0)-(before[k]||0)
      if (!diff) return ''
      const next = BONUS_TYPES[k](after[k]||0).replace(/^[^+\d-]+/,'')
      return `<div class="${diff>0?'au-up':'au-down'}">${esc(BONUS_TYPES[k](before[k]||0))} → ${esc(next)} ${diff>0?'▲':'▼'}</div>`
    }).join('')
  }
  const back = btn('back','‹ 返回')
  function detail() {
    if (tab === 3) return
    const panel = get('detail'), a = current()
    box.classList.toggle('picked',!!selected)
    if (!selected) { panel.innerHTML = tab===2 ? '' : '<div class="au-empty"><div>◇</div>點選物品查看</div>'; return }
    if (!selling() && (!a || a.endsAt<=serverNow())) {
      panel.innerHTML = back+'<p>這筆拍賣已結束</p>'
      lastDetail = confirmation = null
      return
    }
    const id = selling()?selected:a.item, d = ITEMS[id]
    if (lastDetail !== selected) {
      hours = 2
      lastDetail = selected
      const effect = d.equip ? d.equip.bonuses.map(b=>BONUS_TYPES[b.type](b.value)).join('、')+'・需'+REALMS[d.equip.req]+'期' : itemUseText(id).split(/[。；]/)[0]
      panel.innerHTML = `<div class="au-title">${back}<h3>${icon(id)}${esc(d.name)}${tier(id)?'<small>'+Number(tier(id))+'階</small>':''}</h3></div><div class="au-scroll">
        <div title="${esc(effect)}" class="au-effect">${esc(effect)}</div>${compare(id)}`+(selling()?`
        <div>商店收購價 ${money(R.sellPrice(state,id))} 靈石／件</div>
        <div class="au-field"><label>數量 <input class="au-qty" type="number" min="1" value="1"></label>${btn('all','全部')}</div>
        <input class="au-range" type="range" min="1" value="1" aria-label="調整數量">
        <div class="au-field"><label>每件單價 <input class="au-price" type="number" min="1" value="${suggestPrice(id).rec}"></label>${btn('suggest','建議價')}</div>
        <div class="au-bids au-hours">${R.AUCTION.durations.map(d=>btn('hours'+d.hours,d.hours+' 小時')).join('')}</div>
        <div class="au-field"><label>一口價／件（選填）<input class="au-buyout" type="number" min="1"></label></div>
        <div class="au-fees"></div>
        <div class="au-warning au-down"></div><div class="au-note"></div></div><div class="au-footer">`:`
        <div class="au-data"></div></div><div class="au-footer">
        <div class="au-bids">${btn('min','最低')}${btn('rate30','+30%')}${btn('rate100','+100%')}</div>
        <label>自訂金額 <input class="au-price" type="number" min="1" value="${minimum(a)}"></label>${btn('buy','')}`)+
        '<div class="au-summary"></div><div class="au-reason"></div>'+btn('review',selling()?'上架':'出價')+
        '<div class="au-confirm"><p></p>'+btn('submit',selling()?'確認上架':'確認出價')+btn('cancel','取消')+'</div></div>'
      panel.scrollTop = 0
    }
    if (selling()) {
      const s = suggestPrice(id)
      get('range').max = get('qty').max = stock()
      box.querySelector('[data-cmd=suggest]').textContent = '建議價 '+money(s.rec)
      get('note').textContent = `已上架 ${own().length}／${R.AUCTION.maxListings}`
    } else {
      get('bids').querySelectorAll('button').forEach(b=>{
        const n = Number(b.dataset.cmd.slice(4))
        b.textContent = n ? '+'+n+'% '+money(bidAt(a,n)) : '最低 '+money(minimum(a))
      })
      get('data').innerHTML = `賣家 ${rawText(a.seller)}・最高 ${a.bidder ? rawText(a.bidder) : '無人出價'}<b>目前價 ${money(a.current)}</b>剩餘 <time data-until="${Number(a.endsAt)}"></time>`
    }
    validate()
  }
  function validate() {
    const a = current(), price = +get('price').value, qty = selling()?+get('qty').value:1
    const sale = selling(), balance = state.stones
    const input = sale && get('buyout')
    const buyout = sale ? (input.value ? +input.value*qty : null) : a?.buyout
    const buying = !sale && buyout != null && price>=buyout
    const total = buying ? buyout : qty*price
    const credit = !sale && a && mine(a.bidder) ? a.current : 0
    const paid = buying ? total-credit : total
    let reason = '', fee
    if (pending) reason = '交易處理中'
    else if (sale) {
      if (bagUI.locked(selected)) reason = '已上鎖'
      else if (own().length>=R.AUCTION.maxListings) reason = '已達上架上限'
      else if (!Number.isInteger(qty)||qty<1||qty>stock()) reason = '請檢查背包數量'
    } else if (!a || a.endsAt<=serverNow()) reason = '這筆拍賣已結束'
    else if (mine(a.seller)) reason = '你的商品，無法出價'
    if (!reason && (!Number.isSafeInteger(price)||price<1||total>1e12)) reason = '請輸入有效的整數金額'
    if (sale) {
      const s = suggestPrice(selected)
      get('warning').textContent = get('price').value && (price<s.low || price>s.high) ? `超出建議區間 ${money(s.low)}～${money(s.high)}` : ''
      get('hours').querySelectorAll('button').forEach(b=>b.setAttribute('aria-pressed',b.dataset.cmd==='hours'+hours))
      if (!reason && (input.validity.badInput || (input.value && !Number.isInteger(+input.value)))) reason = '一口價須為整數'
      if (!reason && buyout!=null && buyout<total) reason = '一口價不可低於起標單價'
      if (!reason && buyout>1e12) reason = '一口價總額不可超過 1 兆'
      let fees = ''
      if (!reason) {
        fee = R.auctionListFee(selected,qty,total,hours,buyout ?? 0)
        const netIncome = value => {
          const n = value-R.auctionSaleFee(value)-fee
          return `<b class="${n<0?'au-down':''}">${money(n)}</b>`
        }
        const minimum = Math.min(buyout ?? Infinity, total + Math.max(1, Math.ceil(total * 0.1)))
        fees = `上架費 ${money(fee)}・最低淨收 ${netIncome(minimum)}` + (buyout ? '・一口價淨收 '+netIncome(buyout) : '')
        if (balance<fee) reason = '靈石不足以支付上架費'
      }
      if (get('fees').innerHTML!==fees) get('fees').innerHTML = fees
    } else {
      const buy = box.querySelector('[data-cmd=buy]')
      buy.hidden = buyout==null
      buy.disabled = pending || !a || mine(a.seller) || balance<buyout-credit
      buy.textContent = '直接買下 '+money(buyout)+(credit?'（只補差額 '+money(buyout-credit)+'）':'')
      if (!reason && credit && !buying) reason = '你已領先'
      if (!reason && balance<paid) reason = '靈石不足'
      if (!reason && price<minimum(a)) reason = '低於最低出價'
    }
    const key = JSON.stringify([tab,selected,buyout,...(sale ? ['list',qty,total,hours,fee] : buying ? ['buy',paid,balance] : ['bid',paid,a?.current,balance])])
    if (reason || confirmation!==key) confirmation = null
    get('summary').textContent = sale && !confirmation ? '起標總價 '+money(total)+' 靈石' : ''
    get('reason').textContent = reason
    const review = box.querySelector('[data-cmd=review]')
    review.disabled = !!reason
    review.hidden = !!confirmation
    review.textContent = sale?'上架':buying?'買下':'出價'
    get('confirm').hidden = !confirmation
    box.querySelector('[data-cmd=submit]').textContent = '確認'+review.textContent
    get('confirm').firstChild.textContent = sale
      ? `上架 ${qty} 件，${hours} 小時，起標總價 ${money(total)}，一口價 ${buyout?money(buyout):'未設'}，上架費 ${money(fee)} 靈石（不退）。`
      : `${buying?'將直接買下 '+money(total):'出價 '+money(total)+'，被超越會退還'}，實付 ${money(paid)} 靈石，剩餘 ${money(balance-paid)} 靈石。`
    return reason ? null : {key,total,qty,buyout,buying}
  }
  async function submit() {
    const order = validate()
    if (!order || confirmation!==order.key) return
    const sale = selling(), id = selected, {total,qty,buyout,buying} = order
    pending = true
    validate()
    try {
      const r = await api(sale?'auction/list':'auction/bid',sale
        ? {item:id,price:total,qty,hours,buyout}
        : {id,amount:total,...(buying ? {buyout} : {})})
      if (!r.ok) throw new Error(r.error)
      applyServerState(r.state)
      if (r.bought && !selling() && selected===id) selected = lastDetail = confirmation = null
      const msg = sale ? '上架成功，起標總價 '+money(total)+' 靈石'
        : (r.bought?'已買下，物品已寄傳書':'出價成功')+'，實付 '+money(r.paid)+' 靈石'
      get('msg').textContent = msg
      addLog(msg,'gold')
      render()
    } catch (e) { get('msg').textContent = e.message || '交易失敗' }
    finally { pending = false; refresh() }
  }
  function tick() {
    if (!box.open) return
    get('money').textContent = '靈石 ◆ ' + state.stones.toLocaleString()
    if (tab === 3) return
    const now = serverNow()
    box.querySelectorAll('time').forEach(el=>{
      const left = Math.max(0,Math.ceil((el.dataset.until-now)/1000))
      el.textContent = left>=3600 ? `${Math.floor(left/3600)}\u00a0小時 ${Math.floor(left/60)%60}\u00a0分` : Math.floor(left/60)+':'+String(left%60).padStart(2,'0')
      el.classList.toggle('au-down',el.dataset.until-now<30000)
    })
    if (lastDetail) {
      if (!selling() && (!current() || current().endsAt<=now)) detail()
      else validate()
    }
  }
  box.oninput = ({target})=>{
    if (target.closest('.au-filters')) { get('list').scrollTop=0; refresh(); return }
    if (target===get('range')) get('qty').value = target.value
    if (target===get('qty')) get('range').value = target.value
    validate()
  }
  box.onclick = e=>{
    const b = e.target.closest('button')
    if (!b) {
      const r = box.getBoundingClientRect()
      if (e.clientX<r.left || e.clientX>r.right || e.clientY<r.top || e.clientY>r.bottom) closeTownPanel()
      return
    }
    const k = b.dataset.cmd
    if (k==='close') return closeTownPanel()
    if (k==='filter') { expanded = !expanded; return refresh() }
    if (k==='reset') return reset()
    if (k==='back' || b.dataset.pick) {
      selected = b.dataset.pick || null
      confirmation = lastDetail = null
      get('msg').textContent = ''
      return refresh()
    }
    if (k.startsWith('tab')) return switchTab(+k.slice(3))
    if (k.startsWith('cat')) {
      cat = +k.slice(3)
      if (cat>1) get('slot').selectedIndex = 0
      get('list').scrollTop=0
      return refresh()
    }
    if (k==='submit') return submit()
    const a = current(), price = get('price')
    confirmation = null
    if (k.startsWith('hours')) hours = Number(k.slice(5))
    if (k==='buy') price.value = a.buyout
    if (k==='review' || k==='buy') confirmation = validate()?.key
    if (k==='min') price.value = minimum(a)
    if (k.startsWith('rate')) price.value = bidAt(a,Number(k.slice(4)))
    if (k==='all') get('range').value = get('qty').value = stock()
    if (k==='suggest') price.value = suggestPrice(selected).rec
    validate()

  }
  box.oncancel = e=>{ e.preventDefault(); closeTownPanel() }
  // 在遊戲的快捷鍵處理前攔截，仍讓瀏覽器處理輸入與方向鍵。
  window.addEventListener('keydown',e=>{
    if (!box.open) return
    // 上層通知自行處理鍵盤與關閉事件。
    if (mailPopup.el?.getClientRects().length || dc.el?.getClientRects().length) return
    e.stopImmediatePropagation()
    if (e.key==='Escape' && !e.isComposing) { e.preventDefault(); closeTownPanel() }
  },true)
  return {sync,tick}
})()

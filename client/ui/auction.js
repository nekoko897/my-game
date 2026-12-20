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
  const bidAt = (a,n) => a.current + Math.ceil(a.current*n/100)
  const get = key => box.querySelector('.au-' + key)
  const btn = (key, label) => `<button type="button" data-cmd="${esc(key)}">${label}</button>`
  const options = labels => labels.map((s,i) => `<option value="${i}">${esc(s)}</option>`).join('')
  const slots = Object.values(EQUIP_SLOTS).map(x => x.label)
  const cats = ['全部','裝備',...slots,'工具','精煉品','採集材料','妖獸素材','丹藥符籙','靈寵','其他']
  const gathered = new Set(Object.values(R.LIFE_NODES).map(n => n.item))
  const drops = new Set(R.LOCATIONS.flatMap(loc => loc.monsters.flatMap(m => m.loot.map(x => x.item))))
  function category(id) {
    const d = ITEMS[id]
    if (d.equip) return EQUIP_SLOTS[d.equip.slot].label
    if (R.TOOLS[id]) return '工具'
    if (R.REFINE[id]) return '精煉品'
    if (gathered.has(id)) return '採集材料'
    if (['pill','talisman'].includes(d.type)) return '丹藥符籙'
    if (['egg','feed'].includes(d.type)) return '靈寵'
    if (d.type === 'material' && drops.has(id)) return '妖獸素材'
    return '其他'
  }
  const tier = id => ITEMS[id].equip ? ITEMS[id].equip.req + 1 : R.TOOLS[id]?.tier || R.REFINE[id]?.tier
  const mine = name => !!name && name.toLowerCase() === net.name?.toLowerCase()
  const minimum = a => a.current + a.inc
  const unit = a => a.current / a.qty
  const icon = id => `<span class="au-icon gradeFrame grade${Number(ITEMS[id].quality || 0)}">${itemArt(id)}</span>`
  let tab, cat, expanded, selected, pending = false, confirmation, lastDetail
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
        <div class="au-tabs">${['購買','出售','我的交易'].map((s,i)=>btn('tab'+i,s)).join('')}<span role="status" class="au-msg"></span></div>
        <div class="au-body">
          <div class="au-cats">${cats.map((s,i)=>btn('cat'+i,'')).join('')}</div>
          <div class="au-main">
            <div class="au-filters">
              <input class="au-search" placeholder="搜尋名稱" type="search" aria-label="搜尋名稱">
              <select class="au-tier" aria-label="階級">${options(['全部階級',...'1234567'.split('').map(n=>n+' 階')])}</select>
              <select class="au-quality" aria-label="品質">${options(['全部品質',...qualityLabels])}</select>
              <select class="au-sort" aria-label="排序">${options(['快結束','單價低到高','單價高到低','最新'])}</select>
              ${btn('reset','清除篩選')}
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
  function switchTab(i) {
    tab = i
    selected = confirmation = lastDetail = null
    box.dataset.tab = i
    get('msg').textContent = ''
    reset()
  }
  const heading = '<div class="au-row au-head"><span>物品／數量</span><span>階級</span><span>賣家</span><span>單價</span><span>總價</span><span>剩餘</span><span>狀態</span></div>'
  function row(a) {
    const id = a.item
    if (selling()) return `<button class="au-row" data-pick="${esc(a.id)}" aria-pressed="${selected===a.id}">${icon(id)}<span>${esc(ITEMS[id].name)}</span><b>×${Number(a.qty)}</b></button>`
    const name = `${icon(id)}<span>${esc(ITEMS[id].name)} ×${Number(a.qty)}</span>`
    const status = tab !== 2 && mine(a.seller) ? '你的商品' : mine(a.bidder) ? '你領先' : a.bidder ? '最高：'+esc(a.bidder) : '無人出價'
    return `<button class="au-row" data-pick="${esc(a.id)}" aria-pressed="${selected===a.id}">
      <span>${name}</span>
      <span>${tier(id) ? Number(tier(id))+'階' : '—'}</span><span>${esc(a.seller)}</span>
      <span>${unit(a).toLocaleString('zh-TW',{maximumFractionDigits:2})}</span>
      <b>${money(a.current)}</b><time data-until="${Number(a.endsAt)}"></time><span>${status}</span></button>`
  }
  function refresh() {
    if (!box.open) return
    get('money').textContent = '靈石 ◆ ' + state.stones.toLocaleString()
    const listed = own(), leading = net.auctions.filter(a => mine(a.bidder))
    const tabs = get('tabs').querySelectorAll('button')
    tabs.forEach((b,i)=>b.setAttribute('aria-pressed',tab===i))
    tabs[2].textContent = '我的交易 ('+(listed.length+leading.length)+')'
    const list = get('list')
    let html
    if (tab === 2) {
      const group = (title,rows) => `<h3>${title}（${rows.length}）</h3>` + (rows.length ? heading+rows.map(row).join('') : '<p>目前沒有交易</p>')
      html = '<p>成交物品、款項與退款會以傳書寄到。</p>'+group('我上架的',listed)+group('我領先的競標',leading)
    } else {
      const all = selling() ? Object.entries(state.inventory)
        .filter(([id,q])=>q>0 && ITEMS[id] && /^[a-z]+$/i.test(id) && !SHOP_ITEMS.includes(id))
        .map(([id,qty])=>({id,item:id,qty})) : net.auctions.filter(a=>ITEMS[a.item])
      const matches = (a,i) => !i || (i===1 ? !!ITEMS[a.item].equip : category(a.item)===cats[i])
      get('cats').querySelectorAll('button').forEach((b,i)=>{
        b.hidden = !expanded && slots.includes(cats[i])
        b.textContent = (i===1 ? expanded?'▾ ':'▸ ' : '')+cats[i]+' '+all.filter(a=>matches(a,i)).length
        b.setAttribute('aria-pressed',i===cat)
      })
      const q = +get('quality').value, t = +get('tier').value, search = get('search').value.trim().toLowerCase()
      const rows = all.filter(a=>matches(a,cat) && (!t || tier(a.item)===t) &&
        (!q || (ITEMS[a.item].quality||0)===q-1) && ITEMS[a.item].name.toLowerCase().includes(search))
      if (!selling()) rows.sort([(a,b)=>a.endsAt-b.endsAt,(a,b)=>unit(a)-unit(b),(a,b)=>unit(b)-unit(a),(a,b)=>b.endsAt-a.endsAt][get('sort').selectedIndex])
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
    return '<p>對比 '+(ITEMS[old] ? '身上：'+esc(ITEMS[old].name) : '未穿戴')+'</p>'+Object.keys({...before,...after}).map(k=>{
      const diff = (after[k]||0)-(before[k]||0)
      return `<div class="${diff>0?'au-up':diff<0?'au-down':''}">${diff>0?'▲':diff<0?'▼':'＝'} ${esc(BONUS_TYPES[k](before[k]||0))} → ${esc(BONUS_TYPES[k](after[k]||0))}</div>`
    }).join('')
  }
  const back = btn('back','‹ 返回')
  function detail() {
    const panel = get('detail'), a = current()
    box.classList.toggle('picked',!!selected)
    if (!selected) { panel.innerHTML = tab===2 ? '<p>成交物品與靈石以傳書寄到。</p><p>起標後 3 分鐘結束，被超價時自動退款。</p>' : '<p>選取物品查看詳情</p>'; return }
    if (!selling() && (!a || a.endsAt<=serverNow())) {
      panel.innerHTML = back+'<p>這筆拍賣已結束</p>'
      lastDetail = confirmation = null
      return
    }
    const id = selling()?selected:a.item, d = ITEMS[id]
    if (lastDetail !== selected) {
      lastDetail = selected
      panel.innerHTML = `<div class="au-title">${back}<h3>${icon(id)}${esc(d.name)}</h3></div><div class="au-scroll">
        <p class="au-desc">${esc(d.desc)}</p><div>${esc(itemUseText(id))}</div>${compare(id)}
        <p>商店收購價　${money(R.sellPrice(state,id))} 靈石／件</p>
        <div class="au-data"></div>`+(selling()?`
        <label>數量 <input class="au-qty" type="number" min="1" value="1"></label>${btn('all','全部')}
        <input class="au-range" type="range" min="1" value="1" aria-label="調整數量">
        <label>每件單價 <input class="au-price" type="number" min="1" value="${suggestPrice(id).rec}"></label>
        <div>${btn('less','−10%')}${btn('more','+10%')}${btn('suggest','套用建議價')}</div>
        <p>起標後 3 分鐘結束。NPC 最多只會出到商店收購價的 1.3 倍。</p></div><div class="au-footer">`:`
        <div class="au-bids">${btn('min','最低出價')}${[10,30,50,100].map(n=>btn('rate'+n,'+'+n+'%')).join('')}</div>
        </div><div class="au-footer"><label>出價總額 <input class="au-price" type="number" min="1" value="${minimum(a)}"></label>`)+
        '<div class="au-summary"></div><div class="au-reason"></div>'+btn('review',selling()?'上架':'出價')+
        '<div class="au-confirm"><p></p>'+btn('submit',selling()?'確認上架':'確認出價')+btn('cancel','取消')+'</div></div>'
      panel.scrollTop = 0
    }
    if (selling()) {
      const s = suggestPrice(id)
      get('range').max = get('qty').max = stock()
      get('data').textContent = `建議每件 ${money(s.rec)}（${money(s.low)}～${money(s.high)}）・同款行情 ${s.count?s.count+' 筆，均價 '+money(s.market):'暫無'}・目前上架 ${own().length}／5`
    } else {
      get('bids').querySelectorAll('button').forEach(b=>{
        const n = Number(b.dataset.cmd.slice(4))
        b.textContent = n ? '+'+n+'%　'+money(bidAt(a,n)) : '最低出價　'+money(minimum(a))
      })
      get('data').textContent = `賣家 ${a.seller} ×${a.qty}・起標價 ${money(a.start)}・目前價 ${money(a.current)}・最低出價 ${money(minimum(a))}`
    }
    validate()
  }
  function validate() {
    const a = current(), price = +get('price').value, qty = selling()?+get('qty').value:1
    const total = qty*price
    let reason = ''
    if (pending) reason = '交易處理中'
    else if (selling()) {
      if (own().length>=5) reason = '已達上架上限'
      else if (!Number.isInteger(qty)||qty<1||qty>stock()) reason = '請檢查背包數量'
    } else if (!a || a.endsAt<=serverNow()) reason = '這筆拍賣已結束'
    else if (mine(a.seller)) reason = '你的商品，無法出價'
    else if (mine(a.bidder)) reason = '你已領先'
    else if (state.stones<Math.max(minimum(a),total)) reason = '靈石不足'
    else if (price<minimum(a)) reason = '低於最低出價'
    if (!reason && (!Number.isSafeInteger(price)||price<1||total>1e12)) reason = '請輸入有效的整數金額'
    const key = JSON.stringify([tab,selected,price,qty,a?.current,selling()?null:state.stones])
    if (reason || confirmation!==key) confirmation = null
    get('summary').textContent = selling() && !confirmation ? '起標總價 '+money(total)+' 靈石' : ''
    get('reason').textContent = reason
    const review = box.querySelector('[data-cmd=review]')
    review.disabled = !!reason
    review.hidden = !!confirmation
    get('confirm').hidden = !confirmation
    get('confirm').firstChild.textContent = selling() ? `上架 ${qty} 件，起標總價 ${money(total)} 靈石？` : `將支付 ${money(total)} 靈石，出價後剩 ${money(state.stones-total)} 靈石。`
    return reason ? null : {key,total,qty}
  }
  async function submit() {
    const order = validate()
    if (!order || confirmation!==order.key) return
    const sale = selling(), {total,qty} = order
    pending = true
    validate()
    try {
      const r = await api(sale?'auction/list':'auction/bid',sale?{item:selected,price:total,qty}:{id:selected,amount:total})
      if (!r.ok) throw new Error(r.error)
      applyServerState(r.state)
      const msg = (sale?'上架成功，起標總價 ':'出價成功，已支付 ')+money(total)+' 靈石'
      get('msg').textContent = msg
      addLog(msg,'gold')
      render()
    } catch (e) { get('msg').textContent = e.message || '交易失敗' }
    finally { pending = false; refresh() }
  }
  function tick() {
    if (!box.open) return
    get('money').textContent = '靈石 ◆ ' + state.stones.toLocaleString()
    const now = serverNow()
    box.querySelectorAll('time').forEach(el=>{
      const left = Math.max(0,Math.ceil((el.dataset.until-now)/1000))
      el.textContent = Math.floor(left/60)+':'+String(left%60).padStart(2,'0')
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
      if (cat===1) expanded = !expanded
      get('list').scrollTop=0
      return refresh()
    }
    if (k==='submit') return submit()
    const a = current(), price = get('price')
    confirmation = null
    if (k==='review') confirmation = validate()?.key
    if (k==='min') price.value = minimum(a)
    if (k.startsWith('rate')) price.value = bidAt(a,Number(k.slice(4)))
    if (k==='all') get('range').value = get('qty').value = stock()
    if (k==='suggest') price.value = suggestPrice(selected).rec
    if (k==='less'||k==='more') price.value = Math.max(1,Math[k==='less'?'floor':'ceil'](price.value*(k==='less'?90:110)/100))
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

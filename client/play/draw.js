// 地圖、建築、人物、妖獸繪製
  // 圖集與索引都可用才切圖，缺少素材時保留道具圖示。
  let gatherArt = null
  async function gatherArtLoad() {
    if (gatherArt) return
    const art = gatherArt = { image: new Image() }
    for (const [key, file] of Object.entries({ tools: 'life-tools', wild: 'life-wild', wildTools: 'life-wild-items' })) {
      const img = new Image()
      img.onload = () => { art[key] = img }
      img.onerror = () => { art[key] = null }
      img.src = '/hd2d/art/' + file + '.png'
    }
    try {
      // 圖集每列八格，第二列最後一格留空。
      const ids = [
        'spiritGrass', 'pigIron', 'forgeCoal', 'zhuguo', 'blackIron', 'fireLotus', 'spiritSand', 'snowLotus',
        'coldIronOre', 'thunderGrass', 'thunderCopper', 'sunGinseng', 'moltenGold', 'nineLeafZhi', 'starOre'
      ]
      art.image.src = '/hd2d/art/life-nodes.png'
      await art.image.decode()
      art.ids = ids
    } catch { /* 舊版素材包可能沒有採集圖集 */ }
  }

  const gatherColors = ['', '#67ffab', '#aa9aff', '#ffda61']
  const gatherPrefixes = ['', '優良・', '稀有・', '極品・']
  const gatherOre = { pigIron: '#aaaab3', forgeCoal: '#615d66', blackIron: '#667896',
    spiritSand: '#eda968', coldIronOre: '#84daff', thunderCopper: '#c69aff', moltenGold: '#ffbc39', starOre: '#99acff' }
  const gatherHalos = []
  function gatherGlow(ctx, r, x, y, time) {
    if (!gatherHalos[r]) {
      const cv = document.createElement('canvas')
      cv.width = cv.height = 96
      const c = cv.getContext('2d'), grad = c.createRadialGradient(48, 48, 0, 48, 48, 48)
      grad.addColorStop(0, gatherColors[r])
      grad.addColorStop(1, gatherColors[r] + '00')
      c.fillStyle = grad
      c.fillRect(0, 0, 96, 96)
      gatherHalos[r] = cv
    }
    const size = TS * gatherHeight * (1.45 + r * .24)
    ctx.save()
    const alpha = ctx.globalAlpha
    ctx.globalAlpha = alpha * (.28 + r * .15)
    ctx.drawImage(gatherHalos[r], x - size / 2, y - size / 2, size, size)
    ctx.fillStyle = gatherColors[r]
    for (let j = 0; j < r + 2; j++) {
      const u = (time / 2400 + j * .39) % 1
      ctx.globalAlpha = alpha * Math.sin(Math.PI * u)
      ctx.fillRect(x + Math.sin(j * 4 + u) * 19, y + 15 - u * 54, 2, 2)
    }
    ctx.restore()
  }

  // 握柄固定在手邊，落下與碎屑共用同一個時間軸。
  function gatherSwing(ctx, me, time) {
    const g = gatherJob
    if (!g?.ms || !g.tool || townNpcMotion.matches) return
    const { kind, tier, id } = g.tool
    const skin = kind === 'skin'
    const row = { herb: 0, mine: 1, wood: 4, skin: 5 }[kind]
    const img = row >= 4 ? gatherArt?.wildTools : gatherArt?.tools
    const phase = (time - g.start) % 600
    const k = phase < 210 ? phase / 210 : (600 - phase) / 390
    const dir = me.f === 'l' || g.node.x < me.x ? -1 : 1
    ctx.save()
    ctx.translate(me.x * TS + dir * 8, me.y * TS - (skin ? 8 : 20))
    ctx.scale(dir, 1)
    if (skin) ctx.translate(7 * k, 0)
    ctx.rotate(skin ? .8 + .3 * k : -.78 + 1.93 * k * k)
    if (img) ctx.drawImage(img, (tier - 1) * 96, row * 96, 96, 96, -8, -40, 48, 48)
    else {
      ctx.font = '24px sans-serif'
      ctx.fillStyle = '#fff'
      ctx.fillText(R.ITEMS[id]?.icon || R.LIFE[kind].icon, -8, 0)
    }
    ctx.restore()
  }

  function gatherDraw(ctx, n, time) {
    const x = n.x * TS, y = n.y * TS, h = TS * gatherNodeHeight(n)
    const wood = n.resource.kind === 'wood'
    const img = wood || n.corpse ? gatherArt?.wild : gatherArt?.image
    const i = n.corpse ? 7 : wood ? n.resource.ring - 1 : gatherArt?.ids?.indexOf(n.t) ?? -1
    ctx.save()
    const active = gatherJob?.node === n
    const color = gatherColors[n.r]
    const motion = !townNpcMotion.matches
    if (n.corpse && !(active && gatherJob.busy) && n.expire - time < 10000) {
      ctx.globalAlpha *= Math.max(0, (n.expire - time) / 10000) * (motion ? .8 + .2 * Math.cos(time / 100) : 1)
    }
    if (color && motion) gatherGlow(ctx, n.r, x, y - h * .42, time + n.i * 137)
    const hit = motion && active && gatherJob.ms ? (time - gatherJob.start) % 600 - 210 : -1
    ctx.save()
    if (hit >= 0 && hit < 130) ctx.translate(2 * Math.sin(hit / 13) * (1 - hit / 130), 0)
    if (img && i >= 0) {
      ctx.drawImage(img, i % 8 * 128, Math.floor(i / 8) * 128, 128, 128, x - h / 2, y - h, h, h)
    } else {
      ctx.font = h + 'px sans-serif'
      ctx.textAlign = 'center'
      ctx.textBaseline = 'bottom'
      ctx.fillStyle = '#fff'
      ctx.fillText(R.ITEMS[n.resource.item].icon || R.LIFE[n.resource.kind].icon, x, y)
    }
    ctx.restore()
    if (hit >= 0 && hit < 360) {
      const u = hit / 360
      ctx.fillStyle = wood ? '#c69257' : n.corpse ? '#c98d72' : gatherOre[n.t] || '#77dc60'
      ctx.globalAlpha = 1 - u
      for (let j = 0; j < 4; j++) ctx.fillRect(x + (j - 1.5) * 16 * u, y - h * .3 - (45 + j % 2 * 24) * u + 70 * u * u, 3, 2)
      ctx.globalAlpha = 1
    }
    const detail = active || town.hover?.node === n
    if ((detail && !n.corpse) || Math.hypot(town.me.x - n.x, town.me.y - n.y) <= 3) {
      const need = gatherNeed(n)
      const label = gatherPrefixes[n.r] + n.resource.name + (need ? '・' + need : '')
      tagDraw(ctx, tagImage(label, 'wood', 12, 10, 17, false, need ? '#bbb' : color), x, y - h - 10)
      if (detail) {
        const left = n.left || n.max
        tagDraw(ctx, tagImage('●'.repeat(left) + '○'.repeat(Math.max(0, n.max - left)), 'wood', 10), x, y - h - 27)
      }
    }
    ctx.restore()
  }

  function gatherDots(ctx, map, project, radius) {
    if (map !== gatherMap || !gatherNodes.length) return
    const now = performance.now()
    ctx.save()
    ctx.lineWidth = 1
    ctx.strokeStyle = '#17212a'
    for (const n of gatherNodes) {
      if (n.ready > now) continue
      const [x, y] = project(n.x, n.y)
      ctx.fillStyle = n.corpse ? '#c08a5a' : n.resource.kind === 'wood' ? '#2fa05a' : gatherNeed(n) ? '#999' : n.resource.kind === 'herb' ? '#60ed82' : '#ffa039'
      ctx.beginPath()
      ctx.strokeStyle = gatherColors[n.r] || "#17212a"
      ctx.lineWidth = n.r ? 1.6 : 1
      ctx.arc(x, y, (radius + (n.r ? 1 : 0)) * (n.corpse ? .7 : 1), 0, Math.PI * 2)
      ctx.fill()
      ctx.stroke()
    }
    ctx.restore()
  }

  function townAxis(pos, size, span, pad) {
    return size <= span ? (size - span) / 2 : Math.max(0, Math.min(size - span + pad, pos - span / 2))
  }
  let nearMijingMap = null
  function updateMijingNear(m) {
    const p = m?.deco?.mijing
    const near = p && Math.hypot(town.me.x - p.x, town.me.y - p.y) <= 2.5
    if (nearMijingMap && (nearMijingMap !== m || !near)) {
      nearMijingMap = null
      window.mijingNear?.(null)
    }
    if (near && !nearMijingMap) {
      nearMijingMap = m
      window.mijingNear?.(p)
    }
  }

  function drawMijingGate(ctx, p, time) {
    ctx.save()
    ctx.translate(p.x * TS, p.y * TS - 30)
    ctx.scale(.78, 1)
    const glow = ctx.createRadialGradient(0, 0, 0, 0, 0, 48)
    glow.addColorStop(0, '#f3edff')
    glow.addColorStop(.18, '#739aff')
    glow.addColorStop(.46, '#42118c')
    glow.addColorStop(.56, '#bd83ff')
    glow.addColorStop(1, 'rgba(95,80,255,0)')
    ctx.fillStyle = glow
    ctx.fillRect(-48, -48, 96, 96)
    // 石框固定，只有內圈的三道螺旋隨時間轉動
    ctx.beginPath()
    ctx.arc(0, 0, 30, 0, Math.PI * 2)
    ctx.lineWidth = 8
    ctx.strokeStyle = '#332946'
    ctx.stroke()
    ctx.setLineDash([14, Math.PI * 5 - 14])
    ctx.lineWidth = 5
    ctx.strokeStyle = '#968bad'
    ctx.stroke()
    ctx.setLineDash([])
    ctx.rotate((time || 0) * .0006)
    for (const color of ['#e9dbff', '#8ee5ff', '#bb8aff']) {
      ctx.beginPath()
      ctx.moveTo(0, 0)
      ctx.bezierCurveTo(12, -6, 16, 17, -2, 20)
      ctx.quadraticCurveTo(-18, 22, -24, 0)
      ctx.lineWidth = 2.5
      ctx.strokeStyle = color
      ctx.stroke()
      ctx.rotate(Math.PI * 2 / 3)
    }
    ctx.restore()
  }

  /* ---------- 【宗門駐地】野外山門、駐地建築與出口 ---------- */
  // 山門用青綠色，和紫色傳點、藍紫色小秘境區分；自己宗門的比較亮
  function drawSectGate(ctx, p, time) {
    const mine = sectGateMine(p), pulse = townNpcMotion.matches ? .5 : .5 + .5 * Math.sin(time * .003)
    ctx.save()
    ctx.translate(p.x * TS, p.y * TS)
    const glow = ctx.createRadialGradient(0, 0, 4, 0, 0, 62)
    glow.addColorStop(0, mine ? `rgba(110,255,190,${.55 + .25 * pulse})` : 'rgba(150,190,175,.4)')
    glow.addColorStop(1, 'rgba(110,255,190,0)')
    ctx.save()
    ctx.scale(1, .5)
    ctx.fillStyle = glow
    ctx.beginPath(); ctx.arc(0, 0, 62, 0, 7); ctx.fill()
    ctx.restore()
    // 門內光幕
    const veil = ctx.createLinearGradient(0, -58, 0, 4)
    veil.addColorStop(0, mine ? 'rgba(120,255,200,.15)' : 'rgba(160,190,180,.1)')
    veil.addColorStop(1, mine ? `rgba(60,230,160,${.55 + .25 * pulse})` : 'rgba(130,165,155,.4)')
    ctx.fillStyle = veil
    ctx.fillRect(-26, -58, 52, 62)
    // 石座、門柱、橫樑
    for (const x of [-32, 26]) {
      px1(ctx, x - 3, 0, '#8c8577', 12, 8); px1(ctx, x - 3, 0, '#d9d4c3', 12, 2)
      px1(ctx, x, -60, '#8f2a23', 6, 60); px1(ctx, x, -60, '#d9534a', 2, 60)
    }
    px1(ctx, -32, -52, '#8f2a23', 64, 5)
    px1(ctx, -13, -60, '#3a2412', 26, 14); px1(ctx, -11, -58, mine ? '#ffd257' : '#b9b3a0', 22, 10)
    // 飛簷
    ctx.fillStyle = '#1f6b56'
    ctx.beginPath(); ctx.moveTo(-48, -60); ctx.quadraticCurveTo(-30, -64, -22, -80); ctx.lineTo(22, -80); ctx.quadraticCurveTo(30, -64, 48, -60); ctx.closePath(); ctx.fill()
    px1(ctx, -24, -83, '#e9b53b', 48, 4); px1(ctx, -46, -61, '#e9b53b', 92, 2)
    ctx.restore()
  }
  const sectRoofs = { lib: '#2f5f9a', hall: '#a5382c', vault: '#b07a1c', ward: '#2c7a5c' }
  function drawSectBuild(ctx, b) {
    ctx.save()
    ctx.translate(b.x * TS, b.y * TS)
    ctx.fillStyle = 'rgba(0,0,0,.28)'
    ctx.beginPath(); ctx.ellipse(0, 8, 46, 11, 0, 0, 7); ctx.fill()
    px1(ctx, -40, -4, '#8c8577', 80, 13); px1(ctx, -40, -4, '#dcd6c4', 80, 4)   // 石造底座
    px1(ctx, -30, -46, '#ead9b6', 60, 42); px1(ctx, -30, -46, 'rgba(60,30,10,.25)', 60, 5)
    for (const x of [-32, -13, 9, 28]) px1(ctx, x, -46, '#8f2a23', 4, 42)
    ctx.fillStyle = sectRoofs[b.id] || '#5b5170'
    ctx.beginPath(); ctx.moveTo(-50, -44); ctx.quadraticCurveTo(-32, -50, -22, -70); ctx.lineTo(22, -70); ctx.quadraticCurveTo(32, -50, 50, -44); ctx.closePath(); ctx.fill()
    px1(ctx, -24, -73, '#e9b53b', 48, 4); px1(ctx, -48, -45, '#e9b53b', 96, 2)
    ctx.font = '24px sans-serif'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillStyle = '#fff'
    ctx.fillText(b.icon, 0, -22)
    ctx.restore()
  }
  function drawSectMarker(ctx, s) {
    const x = s.x * TS, y = s.y * TS
    ctx.save()
    ctx.beginPath()
    ctx.ellipse(x, y, 15, 8, 0, 0, Math.PI * 2)
    ctx.fillStyle = 'rgba(121,76,20,.2)'
    ctx.fill()
    ctx.strokeStyle = 'rgba(255,232,160,.8)'
    ctx.lineWidth = 2
    ctx.stroke()
    ctx.restore()
  }
  function drawSectExit(ctx, p, time) {
    const still = townNpcMotion.matches, pulse = still ? .5 : .5 + .5 * Math.sin(time * .003)
    ctx.save()
    ctx.translate(p.x * TS, p.y * TS)
    ctx.scale(1, .55)
    const glow = ctx.createRadialGradient(0, 0, 4, 0, 0, 52)
    glow.addColorStop(0, `rgba(255,205,110,${.5 + .25 * pulse})`)
    glow.addColorStop(1, 'rgba(255,205,110,0)')
    ctx.fillStyle = glow
    ctx.beginPath(); ctx.arc(0, 0, 52, 0, 7); ctx.fill()
    if (!still) ctx.rotate(time * .0008)
    ctx.strokeStyle = '#ffe9b0'; ctx.lineWidth = 3
    ctx.beginPath(); ctx.arc(0, 0, 26, 0, 7); ctx.stroke()
    ctx.setLineDash([7, 9])
    ctx.strokeStyle = '#e9a442'; ctx.lineWidth = 2
    ctx.beginPath(); ctx.arc(0, 0, 36, 0, 7); ctx.stroke()
    ctx.restore()
  }
  // 名稱牌畫在角色與樹之上；等級每次即時取得，升級後立刻更新
  function drawSectLabels(ctx, m, spots) {
    // 玩家名牌中心最高離腳底 34 + 36，另留兩塊名牌的半高。
    const buildHeight = m.deco?.sectArt === true ? 34 + 36 + Math.ceil((17 + 18) / 2) : 86
    for (const s of spots) {
      const gate = s.sectSpot === 'gate', build = s.sectSpot === 'build'
      const text = gate ? '🏯 ' + s.name : build ? `${s.name} Lv.${R.sectBuildLv?.(m.sectHome || state.sect, s.id) || 0}` : s.name
      const image = tagImage(text, gate && sectGateMine(s) ? 'gold' : 'wood', 12, 12, 18, true)
      tagDraw(ctx, image, s.x * TS, s.y * TS - (gate ? 98 : build ? buildHeight : 40))
    }
  }
  // 小地圖與區域地圖共用的菱形標記
  const sectSpotColors = { gate: '#18a878', build: '#e08a2a', exit: '#ffd257' }
  function drawSectDot(ctx, spot, x, y, size) {
    ctx.save()
    ctx.translate(x, y)
    ctx.rotate(Math.PI / 4)
    ctx.fillStyle = '#fff'
    ctx.fillRect(-size / 2 - 1, -size / 2 - 1, size + 2, size + 2)
    ctx.fillStyle = sectSpotColors[spot.sectSpot]
    ctx.fillRect(-size / 2, -size / 2, size, size)
    ctx.restore()
  }

  function townDraw(t = town.lastT, dt = 0) {
    const cv = town.cv, m = town.map, ctx = cv.getContext('2d')
    updateMijingNear(m)
    const furnished = caveArtReady(m)
    const changing = town.zoom !== town.zoomTo
    if (changing) {
      town.zoom += (town.zoomTo - town.zoom) * (1 - Math.exp(-dt / (townPinch ? 0.035 : 0.15)))
      if (townNpcMotion?.matches || Math.abs(town.zoomTo - town.zoom) < 0.001) town.zoom = town.zoomTo
    }
    const dpr = town.dpr
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    if (hdRender(t, dt)) {
      const W = town.vw, H = town.vh
      if (changing && town.pointer) roHover(town.pointer)
      ctx.clearRect(0, 0, W, H)
      ctx.save()
      try {
        hdOverlay(ctx, m)
      } catch (error) {
        hdFail(error)
      } finally {
        ctx.restore()
      }
      if (hd.active) return townHud(ctx, m, 0, 0, W, H)
    }
    const z = town.zoom, W = town.vw / z, H = town.vh / z
    ctx.fillStyle = m.id === 'town' ? '#d3e4f4' : '#141a20'; ctx.fillRect(0, 0, town.vw, town.vh)   // 地圖外的底色（主城是雲海）
    const me = town.me
    // 【ORPG 介面】鏡頭可以多捲過地圖右緣與下緣一點，讓地圖邊上的傳點不會被右側選單、下方快捷列蓋住
    const { right:padR, bottom:padB } = townInsets('camera')
    const fxSh = SkillFX.shakeOffset()
    const snap = (v, shake) => z === 1 ? Math.round(v) - shake : Math.round((v * z - shake) * dpr) / (z * dpr)
    const cx = snap(townAxis(me.x * TS, m.w * TS, W, padR / z), fxSh.x)
    const cy = snap(townAxis(me.y * TS, m.h * TS, H, padB / z), fxSh.y)
    town.cam = { x: cx, y: cy, zoom: z }
    if (changing && town.pointer) roHover(town.pointer)
    else if (town.aim && town.pointer) town.mouse = roWorld(town.pointer)
    ctx.save(); ctx.scale(z, z); ctx.translate(-cx, -cy)
    const x0 = Math.max(0, Math.floor(cx / TS)), x1 = Math.min(m.w - 1, Math.ceil((cx + W) / TS))
    const y0 = Math.max(0, Math.floor(cy / TS)), y1 = Math.min(m.h - 1, Math.ceil((cy + H) / TS))
    const hasTownArt = m.id === 'town' && townMapBackground.complete && townMapBackground.naturalWidth > 0   // 只有主城貼整張圖，秘境仍用地磚
    if (furnished) {
      caveBase(ctx, m.caveLayout)
    } else if (hasTownArt) {
      // 將整張主城美術圖縮放至伺服器地圖尺寸（原圖 16px＝1 格，放大 2 倍）；關閉平滑讓像素風保持銳利
      ctx.imageSmoothingEnabled = false
      ctx.drawImage(townMapBackground, 0, 0, m.w * TS, m.h * TS)
      ctx.imageSmoothingEnabled = true
    } else {
      // 圖片尚未載入或路徑錯誤時，沿用原本程式繪製的地磚
      if (!townDrawMapBg(ctx, m)) for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) townTile(ctx, m.rows[y][x], x, y)   // 【試煉塔】有背景圖就貼圖
    }
    const deco = furnished ? {} : m.deco || {}
    if (deco.zones) townZones(ctx, deco.zones)
    for (const p of deco.portals || []) townPortal(ctx, p)
    const spots = furnished ? [] : sectSpots(m)   // 【宗門駐地】
    for (const s of spots) {
      if (s.sectSpot === 'exit') drawSectExit(ctx, s, t)
      else if (s.sectSpot === 'build' && deco.sectArt === true) drawSectMarker(ctx, s)
    }
    if (m.trib) tribDrawGround(ctx, cx, cy, W, H)   // 【渡劫】雷雨天色：地面壓暗
    if (m.tower || m.trib) towerDrawWarn(ctx)   // 【試煉塔 BOSS／渡劫】地上的紅色預警範圍
    if (!hasTownArt) for (const b of deco.buildings || []) if (b.x * TS < cx + W + 64 && (b.x + b.w) * TS > cx - 64 && b.y * TS < cy + H + 64 && (b.y + b.h) * TS > cy - 64) townBuilding(ctx, b)
    // 依 y 排序畫 NPC 與玩家
    if (m.id === 'cave' && !furnished) caveDrawGround(ctx, m)
    const acts = [], npcTime = performance.now()
    if (typeof petScene === 'function') petScene(ctx, acts)
    const gate = deco.mijing
    if (gate) acts.push({ y: gate.y, f: () => drawMijingGate(ctx, gate, t) })
    for (const s of spots) {
      if (s.sectSpot === 'gate') acts.push({ y: s.y, f: () => drawSectGate(ctx, s, t) })
      else if (s.sectSpot === 'build' && deco.sectArt !== true) acts.push({ y: s.y, f: () => drawSectBuild(ctx, s) })
    }
    if (furnished) {
      caveObjects(ctx, m.caveLayout, acts)
      // 作物與靈獸要蓋在田地與獸欄上
      acts.push({ y: m.h + 1, f: () => caveDrawGround(ctx, m) })
    }
    for (const n of m.npcs) {
      if (n.obj) continue
      if (n.id === 'exit') townDrawNpc(ctx, n, npcTime)   // 地面法陣先於所有角色
      else acts.push({ y: n.y, f: () => townDrawNpc(ctx, n, npcTime) })
    }
    if (!hasTownArt && !furnished) for (let y = y0; y <= Math.min(m.h - 1, y1 + 1); y++) for (let x = x0; x <= x1; x++) if (m.rows[y][x] === '#') { const tx = x, ty = y; acts.push({ y: ty + 0.9, f: () => townTree(ctx, tx, ty) }) }
    for (const pr of deco.props || []) if (pr.x * TS > cx - 64 && pr.x * TS < cx + W + 64 && pr.y * TS > cy - 64 && pr.y * TS < cy + H + 64) acts.push({ y: pr.y, f: () => townProp(ctx, pr) })
    for (const n of gatherNodes) {
      if (n.ready > npcTime || n.x < x0 - 1 || n.x > x1 + 2 || n.y < y0 || n.y > y1 + 3) continue
      acts.push({ y: n.corpse ? -1 : n.y, f: () => gatherDraw(ctx, n, npcTime) })
    }
    if (net.gearLook) Looks.rankGear(town.players,net.name,me.x,me.y)
    for (const [n, o] of Object.entries(town.players)) {
      const self = n === net.name
      const px = self ? me.x : o.x, py = self ? me.y : o.y
      acts.push({ y: py, f: () => {
        const lk = self ? state.look : o.lk
        const l25 = net.hero25 && (self ? state.look25 : o.l25)
        const tag = townActor(ctx, px, py, self ? '#e8e1c8' : '#7fb0e0', n, self ? me.f : o.f, false, self, lk, null, null, l25)
        if (self) {
          town.selfTag = tag
          gatherSwing(ctx, me, npcTime)
        }
        townBubble(ctx, n, px, py, lk, null, tag, l25)
      } })
    }
    const tgt = canFight() ? (roMob() || (town.hover && town.hover.mob) || null) : null   // 【RO 操作】鎖定或滑鼠指著的妖獸
    const overlay = fieldEffects.draw(ctx,'ground',cx,cy,W,H,npcTime)
    if (overlay) town.fxTags = []
    if (fallenMobs.length) drawFallenMobs(ctx)
    for (const o of Object.values(town.mobs)) if (o.st !== 2) acts.push({ y: o.y + (o.dummy ? .5 : 0), f: () => townMob(ctx, o, o === tgt) })
    if (hasTownArt || m.occ) townRoofActs(ctx, acts, x0, x1, y0, y1)   // 【屋頂遮擋】屋頂、樹冠依前後順序蓋住角色
    town.selfTag = null
    gmOverlay = null
    acts.sort((a, b) => a.y - b.y).forEach((a) => a.f())
    if (overlay) {
      const tags = town.fxTags
      town.fxTags = null
      fieldEffects.draw(ctx,'front',cx,cy,W,H,npcTime)
      for (const [image,x,y] of tags) tagDraw(ctx,image,x,y)
    }
    for (const p of deco.portals || []) if (p.to) townPortalLabel(ctx, p, m)   // 【野外世界】傳點名稱牌（畫在角色與樹之上）
    if (gate) tagDraw(ctx, tagImage('小秘境・' + gate.name, 'wood', 12, 12, 18, true), gate.x * TS, gate.y * TS - 78)
    drawSectLabels(ctx, m, spots)
    if (m.id === 'cave') caveDrawTop(ctx, m)   // 【洞府】爐煙、閉關光環、設施名牌
    drawGMOverlay(ctx)
    navDrawPortal(ctx)   // 【世界地圖】導航的下一個傳點亮金光
    roDrawWorld(ctx)   // 【RO 操作】目的地、範圍預覽、詠唱條
    SkillFX.drawWorld(ctx)
    if (m.trib) tribDrawBolts(ctx)   // 【渡劫】落雷
    townDrawFx(ctx)
    if (deco.zones) townZoneLabels(ctx, deco.zones)
    ctx.restore()
    townHud(ctx, m, cx, cy, town.vw, town.vh)
  }
  let locationCache
  function locationLabel(ctx, text, limit) {
    text = window.I18N ? I18N.t(text) : text   // 先翻譯再截字
    if (locationCache?.text === text && locationCache.limit === limit) return locationCache
    let label = text
    const width = () => Math.ceil(ctx.measureText(label).width) + 14
    if (width() > limit) {
      const chars = Array.from(text)
      do { chars.pop(); label = chars.join('') + '…' } while (chars.length && width() > limit)
    }
    return locationCache = { text, limit, label, w:width() }
  }
  function townHud(ctx, m, cx, cy, W, H) {
    if (m.trib) tribDrawFlash(ctx, W, H)   // 【渡劫】偶爾的雷光
    townPortalArrows(ctx, m, cx, cy, W, H)   // 【野外世界】
    townMinimap(ctx, m, W)
    if (townPhone()) {
      if (m.tower) towerDrawTimer(ctx, W)
      tribHud(ctx, m, W, H)   // 【渡劫】雷劫條、結束大字
      return
    }
    ctx.font = 'bold 12px sans-serif'
    const edge = (town.miniRect ? town.miniRect.x : W - townSafe.r) - townSafe.l
    const badge = m.war ? '⚔ 爭奪中' : ''
    const badgeWidth = badge ? Math.ceil(ctx.measureText(badge).width) + 12 : 0
    const location = locationLabel(ctx, m.id === 'cave' ? `${(state.cave && CAVE_LEVELS[state.cave.lv].name) || m.name} · 只有你` : `${m.name || '主城'} · ${(net.online ?? []).filter((p) => Object.hasOwn(town.players, p.name)).length} 人在場`, edge - badgeWidth - (fullscreenButton.hidden ? (m.id === 'town' ? 100 : 12) : (m.id === 'town' ? 190 : 110)))
    const left = location.w + badgeWidth + 14
    if (hd.button) {
      const room = edge - left - 8
      const offset = town.cv.offsetLeft
      const reserved = (m.id === 'town' ? 124 : 0) + (fullscreenButton.hidden ? 0 : 88)
      if (reserved !== hd.reserved || room !== hd.room || offset !== hd.offset || left !== hd.labelLeft) {
        hd.reserved = reserved
        hd.room = room
        hd.labelLeft = left
        hd.offset = offset
        const style = hd.button.parentElement.parentElement.style
        style.setProperty('--display-left', offset + left + 'px')
        style.setProperty('--display-scale', Math.max(0, Math.min(1, room / Math.max(124, reserved))))
      }
    }
    ctx.save()
    ctx.translate(townSafe.l, townSafe.t)
    const parchment = ctx.createLinearGradient(0, 3, 0, 31)
    parchment.addColorStop(0, '#fffaf0')
    parchment.addColorStop(1, '#ffda96')
    ctx.fillStyle = parchment
    ctx.beginPath(); ctx.roundRect(6, 3, location.w, 28, 7); ctx.fill()
    ctx.strokeStyle = '#753611'; ctx.lineWidth = 2; ctx.stroke()
    ctx.beginPath(); ctx.roundRect(8, 5, location.w - 4, 24, 5)
    ctx.strokeStyle = '#e9a442'; ctx.lineWidth = 1; ctx.stroke()
    ctx.fillStyle = '#3b2112'; ctx.textBaseline = 'middle'; ctx.textAlign = 'left'
    ctx.fillText(location.label, 13, 16)
    if (badge) {
      ctx.fillStyle = '#982222'
      ctx.beginPath(); ctx.roundRect(location.w + 9, 5, badgeWidth, 24, 6); ctx.fill()
      ctx.fillStyle = '#fff'; ctx.fillText(badge, location.w + 15, 16)
    }
    ctx.restore()
    if (m.tower) towerDrawTimer(ctx, W)   // 【試煉塔 BOSS】10 分鐘倒數
    tribHud(ctx, m, W, H)   // 【渡劫】雷劫條、結束大字
  }

  /* ---- Tile 素材（亮色像素風）：每種地形一個繪製函式，畫好後快取成 32×32 小畫布重複使用 ----
   * .草地 ,石板地坪 =道路 H橋 ~河流 B建築 #樹 W城牆 R岩石 F圍籬
   * 要換成 PNG：在 TOWN_ASSETS 用同一個字元當 key 即可覆蓋。 */
  const townRow = (x, y) => { const r = town.map.rows[y]; return r ? r[x] : undefined }
  const tHash = (x, y) => ((x * 73856093) ^ (y * 19349663)) >>> 0
  const px1 = (g, x, y, c, w = 1, h = 1) => { g.fillStyle = c; g.fillRect(x, y, w, h) }
  const COBBLE = ['#c4c3bd', '#b9b8b2', '#cfcec8', '#b2b1ab']
  function drawGrass(g, v, th) {
    px1(g, 0, 0, v % 2 ? th.g1 : th.g2, TS, TS)
    const r = (i) => ((v * 7919 + i * 104729) >>> 0) % 29
    for (let i = 0; i < 5; i++) { const x = r(i), y = r(i + 9); px1(g, x, y, 'rgba(255,255,255,.16)', 2, 2) }   // 亮點
    for (let i = 0; i < 3; i++) { const x = r(i + 20), y = r(i + 30); px1(g, x, y + 2, 'rgba(30,90,20,.28)', 1, 2); px1(g, x + 2, y + 1, 'rgba(30,90,20,.28)', 1, 3) }   // 草叢
    if (v === 3) { px1(g, 20, 8, '#fff6b0', 2, 2); px1(g, 21, 10, '#4a9a30', 1, 2) }   // 小黃花
    if (v === 6) { px1(g, 7, 20, '#ffb3c8', 2, 2); px1(g, 8, 22, '#4a9a30', 1, 2) }
  }
  function drawCobble(g, v, tint) {
    px1(g, 0, 0, tint ? '#a5a49e' : '#9e9d97', TS, TS)
    for (let row = 0; row < 4; row++) for (let col = -1; col < 4; col++) {
      const x = col * 8 + (row % 2 ? 4 : 0) + 1, y = row * 8 + 1, k = ((v * 31 + row * 7 + col * 13) >>> 0) % 4
      px1(g, x, y, COBBLE[k], 7, 6); px1(g, x, y, 'rgba(255,255,255,.35)', 6, 1); px1(g, x, y + 6, 'rgba(0,0,0,.12)', 7, 1)
    }
  }
  const TILE_DRAW = {
    '.': (g, v, n, th) => drawGrass(g, v, th),
    ',': (g, v) => drawCobble(g, v, true),
    '=': (g, v, n) => {
      drawCobble(g, v, false)
      const e = (c) => c !== undefined && !'=H,'.includes(c)   // 跟草地交界畫淺色路緣石
      if (e(n.u)) { px1(g, 0, 0, '#e4e1d4', TS, 3); px1(g, 0, 3, 'rgba(0,0,0,.12)', TS, 1) }
      if (e(n.d)) px1(g, 0, TS - 3, '#e4e1d4', TS, 3)
      if (e(n.l)) px1(g, 0, 0, '#e4e1d4', 3, TS)
      if (e(n.r)) px1(g, TS - 3, 0, '#e4e1d4', 3, TS)
    },
    '~': (g, v, n) => {
      px1(g, 0, 0, '#56c3dc', TS, TS)
      px1(g, 4 + v * 3, 8 + v * 2, '#8fe0ef', 8, 2); px1(g, 18 - v, 22 - v, '#8fe0ef', 6, 2)
      const land = (c) => c !== undefined && c !== '~' && c !== 'H'   // 石砌河岸
      if (land(n.u)) { px1(g, 0, 0, '#d9d4c3', TS, 5); px1(g, 0, 5, '#3d9fb8', TS, 2) }
      if (land(n.d)) { px1(g, 0, TS - 4, '#b9b3a0', TS, 4) }
      if (land(n.l)) { px1(g, 0, 0, '#d9d4c3', 4, TS); px1(g, 4, 0, '#3d9fb8', 2, TS) }
      if (land(n.r)) { px1(g, TS - 4, 0, '#c9c3b0', 4, TS) }
    },
    'H': (g, v, n) => {
      const ew = n.u === '~' || n.d === '~'   // 上下是水 → 橋面東西向
      px1(g, 0, 0, '#b07a45', TS, TS)
      for (let i = 0; i < 4; i++) ew ? px1(g, i * 8 + 7, 0, '#7f5229', 1, TS) : px1(g, 0, i * 8 + 7, '#7f5229', TS, 1)
      for (let i = 0; i < 4; i++) ew ? px1(g, i * 8, 0, 'rgba(255,255,255,.15)', 1, TS) : px1(g, 0, i * 8, 'rgba(255,255,255,.15)', TS, 1)
      if (ew) { if (n.u === '~') { px1(g, 0, 0, '#b3362d', TS, 4); px1(g, 0, 0, '#d9534a', TS, 1) } if (n.d === '~') px1(g, 0, TS - 4, '#8f2a23', TS, 4) }
      else { if (n.l === '~') px1(g, 0, 0, '#b3362d', 4, TS); if (n.r === '~') px1(g, TS - 4, 0, '#8f2a23', 4, TS) }
    },
    'W': (g, v, n) => {
      px1(g, 0, 0, '#a19c90', TS, TS)
      for (let r = 0; r < 4; r++) { px1(g, 0, r * 8 + 7, '#7f7a6f', TS, 1); px1(g, (r % 2 ? 4 : 12) + 0, r * 8, '#7f7a6f', 1, 7); px1(g, (r % 2 ? 20 : 28), r * 8, '#7f7a6f', 1, 7) }
      if (n.u !== 'W') { px1(g, 0, 0, '#e9b53b', TS, 6); px1(g, 0, 6, '#b8761d', TS, 2); for (let i = 0; i < 8; i++) px1(g, i * 4, 0, '#c88d25', 1, 6) }   // 琉璃瓦牆頭
    },
    'R': (g, v, n, th) => {
      drawGrass(g, v, th)
      g.fillStyle = 'rgba(0,0,0,.2)'; g.beginPath(); g.ellipse(17, 25, 12, 4, 0, 0, 7); g.fill()
      g.fillStyle = '#8d8c94'; g.beginPath(); g.ellipse(16, 18, 12, 9, 0, 0, 7); g.fill()
      g.fillStyle = '#b4b3bb'; g.beginPath(); g.ellipse(13, 15, 6, 4, 0, 0, 7); g.fill()
    },
    '#': (g, v, n, th) => drawGrass(g, v, th),   // 樹的本體由 townTree 依 y 排序繪製
    'F': (g, v, n, th) => {
      drawGrass(g, v, th)
      const h = n.l === 'F' || n.r === 'F' || !(n.u === 'F' || n.d === 'F')
      px1(g, 0, 0, 'rgba(0,0,0,0)', 1, 1)
      if (h) {
        px1(g, 0, 12, '#9a6236', TS, 3); px1(g, 0, 20, '#9a6236', TS, 3); px1(g, 0, 15, 'rgba(0,0,0,.25)', TS, 1); px1(g, 0, 23, 'rgba(0,0,0,.25)', TS, 1)
        for (const x of [4, 20]) { px1(g, x, 8, '#7a4a26', 4, 20); px1(g, x, 8, '#b98250', 4, 2) }
      } else {
        px1(g, 13, 0, '#9a6236', 3, TS); px1(g, 16, 0, 'rgba(0,0,0,.25)', 1, TS)
        for (const y of [2, 18]) { px1(g, 11, y, '#7a4a26', 7, 10); px1(g, 11, y, '#b98250', 7, 2) }
      }
    },
    'B': (g, v, n, th) => drawCobble(g, v, true),   // 建築底下鋪石板，外觀交給 townBuilding
  }
  const tileCache = new Map()
  function townTile(ctx, c, x, y) {
    const px = x * TS, py = y * TS, img = townImgs[c]
    // 相鄰地磚共用同一條實體像素邊界
    const scale = town.zoom * town.dpr
    const dx = town.zoom === 1 ? px : Math.round(px * scale) / scale
    const dy = town.zoom === 1 ? py : Math.round(py * scale) / scale
    const dw = town.zoom === 1 ? TS : Math.round((px + TS) * scale) / scale - dx
    const dh = town.zoom === 1 ? TS : Math.round((py + TS) * scale) / scale - dy
    if (img) { ctx.drawImage(img, dx, dy, dw, dh); return }
    const th = (town.map && town.map.theme) || { g1: '#7cc24f', g2: '#79be4c' }
    const v = tHash(x, y) % 8
    const n = { u: townRow(x, y - 1), d: townRow(x, y + 1), l: townRow(x - 1, y), r: townRow(x + 1, y) }
    const key = c + v + (n.u || '_') + (n.d || '_') + (n.l || '_') + (n.r || '_') + th.g1
    let t = tileCache.get(key)
    if (!t) {
      t = document.createElement('canvas'); t.width = TS; t.height = TS
      ;(TILE_DRAW[c] || TILE_DRAW['.'])(t.getContext('2d'), v, n, th)
      tileCache.set(key, t)
    }
    ctx.drawImage(t, dx, dy, dw, dh)
    if (c === '~') {   // 水面波光動畫
      const k = Math.sin((town.lastT || 0) / 500 + x * 0.8 + y * 0.5)
      if (k > 0.6) { ctx.fillStyle = 'rgba(255,255,255,.45)'; ctx.fillRect(px + 10 + k * 6, py + 14, 6, 2) }
    }
  }
  const townIsB = (x, y) => town.map.rows[y] && town.map.rows[y][x] === 'B'

  function townTree(ctx, x, y) {
    const img = townImgs['tree']; const px = x * TS + 16, py = y * TS + 16
    if (img) { ctx.drawImage(img, px - 20, py - 34, 40, 50); return }
    ctx.fillStyle = 'rgba(0,0,0,.22)'; ctx.beginPath(); ctx.ellipse(px + 2, py + 13, 14, 5, 0, 0, 7); ctx.fill()
    ctx.fillStyle = '#7a4a26'; ctx.fillRect(px - 3, py + 2, 6, 11); ctx.fillStyle = '#5c3519'; ctx.fillRect(px + 1, py + 2, 2, 11)
    const blob = (cx, cy, r, c) => { ctx.fillStyle = c; ctx.beginPath(); ctx.arc(cx, cy, r, 0, 7); ctx.fill() }
    blob(px, py - 8, 16, '#2f6f2c')                                                     // 外輪廓
    blob(px - 7, py - 6, 10, '#3f8f3a'); blob(px + 7, py - 6, 10, '#3f8f3a'); blob(px, py - 13, 12, '#4fa443')
    blob(px - 4, py - 15, 7, '#6cc24f'); blob(px + 5, py - 9, 5, '#6cc24f'); blob(px - 6, py - 17, 3, '#a4e07a')
  }

  /* ---- 建築：黃琉璃瓦屋頂 + 紅牆 + 白格窗 + 燈籠 ---- */
  function roof(ctx, x, y, w, h, ridge) {
    ctx.fillStyle = '#b8761d'; ctx.beginPath(); ctx.moveTo(x - 8, y + h); ctx.lineTo(x + w + 8, y + h); ctx.lineTo(x + w - 6, y + 4); ctx.lineTo(x + 6, y + 4); ctx.closePath(); ctx.fill()
    ctx.fillStyle = '#e9b53b'; ctx.beginPath(); ctx.moveTo(x - 6, y + h - 5); ctx.lineTo(x + w + 6, y + h - 5); ctx.lineTo(x + w - 7, y + 5); ctx.lineTo(x + 7, y + 5); ctx.closePath(); ctx.fill()
    ctx.save(); ctx.clip()
    ctx.fillStyle = '#c0841f'; for (let i = x - 6; i < x + w + 6; i += 6) ctx.fillRect(i, y, 2, h)   // 瓦溝
    ctx.fillStyle = 'rgba(150,90,20,.25)'; for (let j = y + 14; j < y + h - 6; j += 10) ctx.fillRect(x - 8, j, w + 16, 2)
    ctx.fillStyle = 'rgba(255,245,190,.35)'; for (let i = x - 3; i < x + w + 6; i += 6) ctx.fillRect(i, y + 8, 1, h - 16)
    ctx.fillStyle = 'rgba(255,240,160,.45)'; ctx.fillRect(x - 6, y + 5, w + 12, 3)
    ctx.restore()
    ctx.fillStyle = '#a3541b'; ctx.fillRect(x + 4, y, w - 8, 7)                       // 屋脊
    ctx.fillStyle = '#d06a24'; ctx.fillRect(x + 4, y, w - 8, 2)
    ctx.fillStyle = '#a3541b'                                                       // 翹角
    ctx.beginPath(); ctx.moveTo(x - 10, y + h - 10); ctx.lineTo(x - 2, y + h - 4); ctx.lineTo(x - 8, y + h + 1); ctx.closePath(); ctx.fill()
    ctx.beginPath(); ctx.moveTo(x + w + 10, y + h - 10); ctx.lineTo(x + w + 2, y + h - 4); ctx.lineTo(x + w + 8, y + h + 1); ctx.closePath(); ctx.fill()
    if (ridge) { ctx.fillRect(x + 2, y - 5, 6, 8); ctx.fillRect(x + w - 8, y - 5, 6, 8) }  // 鴟吻
  }
  function lantern(ctx, x, y) {
    ctx.fillStyle = '#5c3519'; ctx.fillRect(x - 1, y - 6, 2, 4)
    ctx.fillStyle = '#d8342a'; ctx.beginPath(); ctx.ellipse(x, y + 2, 5, 6, 0, 0, 7); ctx.fill()
    ctx.fillStyle = '#f7c948'; ctx.fillRect(x - 3, y - 4, 6, 1); ctx.fillRect(x - 3, y + 7, 6, 1)
    ctx.fillStyle = 'rgba(255,220,120,.5)'; ctx.fillRect(x - 2, y, 2, 3)
  }
  function wallBody(ctx, x, y, w, h, b) {
    ctx.fillStyle = '#8c8577'; ctx.fillRect(x, y + h - 6, w, 6)                      // 石基
    ctx.fillStyle = '#b3362d'; ctx.fillRect(x, y, w, h - 6)
    ctx.fillStyle = '#efe6cf'; ctx.fillRect(x, y, w, 5)                             // 白色樑帶
    ctx.fillStyle = '#7a1f1a'; const cols = Math.max(2, Math.round(w / 56))
    for (let i = 0; i <= cols; i++) ctx.fillRect(x + Math.min(w - 5, i * w / cols), y, 5, h - 6)   // 柱
    const dw = Math.min(40, w * .26), dx = x + w / 2 - dw / 2, dh = Math.min(h - 10, 34)
    for (let i = 0; i < cols; i++) {                                                // 白格窗
      const cx = x + (i + .5) * w / cols
      if (Math.abs(cx - (x + w / 2)) < dw / 2 + 12) continue
      const ww = Math.min(26, w / cols - 14), wh = Math.min(18, h * .35)
      ctx.fillStyle = '#f3ead2'; ctx.fillRect(cx - ww / 2, y + 10, ww, wh)
      ctx.fillStyle = '#b3362d'; for (let k = 5; k < ww; k += 5) ctx.fillRect(cx - ww / 2 + k, y + 10, 1, wh); ctx.fillRect(cx - ww / 2, y + 10 + wh / 2, ww, 1)
    }
    ctx.fillStyle = '#e9b53b'; ctx.fillRect(dx - 3, y + h - 6 - dh - 3, dw + 6, dh + 3)   // 門框
    ctx.fillStyle = '#6b3f22'; ctx.fillRect(dx, y + h - 6 - dh, dw, dh)
    ctx.fillStyle = '#4e2c16'; ctx.fillRect(dx + dw / 2 - 1, y + h - 6 - dh, 2, dh)
    ctx.fillStyle = '#f7c948'; ctx.fillRect(dx + dw / 2 - 5, y + h - 6 - dh / 2, 2, 2); ctx.fillRect(dx + dw / 2 + 3, y + h - 6 - dh / 2, 2, 2)
    if (b.name) {                                                                    // 匾額
      tagDraw(ctx, tagImage(b.name, 'wood', 12, 10, 17, true), x + w / 2, y + h - 6 - dh - 12)
    }
    lantern(ctx, x + 10, y + 12); lantern(ctx, x + w - 10, y + 12)
  }
  function townBuilding(ctx, b) {
    const x = b.x * TS, y = b.y * TS, w = b.w * TS, h = b.h * TS, img = townImgs['bld_' + b.kind]
    if (img) { ctx.drawImage(img, x, y, w, h); return }
    ctx.fillStyle = 'rgba(0,0,0,.18)'; ctx.fillRect(x + 6, y + h - 2, w, 6)            // 地面陰影
    if (b.kind === 'fountain') {
      const cx = x + w / 2, cy = y + h / 2, oct = (r, ry) => { ctx.beginPath(); for (let i = 0; i < 8; i++) { const a = Math.PI / 8 + i * Math.PI / 4; ctx.lineTo(cx + Math.cos(a) * r, cy + Math.sin(a) * ry) } ctx.closePath() }
      ctx.fillStyle = '#8c8577'; oct(w / 2, h / 2); ctx.fill(); ctx.fillStyle = '#dcd6c4'; oct(w / 2 - 3, h / 2 - 5); ctx.fill()
      ctx.fillStyle = '#56c3dc'; oct(w / 2 - 12, h / 2 - 14); ctx.fill()
      ctx.fillStyle = '#3f9a45'; for (const [a, b2] of [[-20, -8], [18, 6], [-6, 14], [22, -12]]) { ctx.beginPath(); ctx.arc(cx + a, cy + b2, 6, 0, 7); ctx.fill() }
      ctx.fillStyle = '#f5a3c0'; ctx.fillRect(cx - 22, cy - 10, 3, 3); ctx.fillRect(cx + 20, cy + 4, 3, 3)
      const t = (town.lastT || 0) / 300; ctx.fillStyle = 'rgba(255,255,255,.6)'; ctx.fillRect(cx - 12 + (t * 7) % 24, cy + 2, 5, 2)
      return
    }
    if (b.kind === 'field') {
      ctx.fillStyle = '#8a5a32'; ctx.fillRect(x + 2, y + 2, w - 4, h - 4)
      for (let yy = y + 8; yy < y + h - 4; yy += 12) for (let xx = x + 8; xx < x + w - 6; xx += 10) {
        ctx.fillStyle = '#6a4224'; ctx.fillRect(xx - 4, yy + 4, 9, 2)
        ctx.fillStyle = '#3f8f3a'; ctx.fillRect(xx - 2, yy - 2, 4, 6); ctx.fillStyle = '#7fd35a'; ctx.fillRect(xx - 3, yy - 3, 2, 3); ctx.fillRect(xx + 1, yy - 4, 2, 3)
      }
      ctx.strokeStyle = '#7a4a26'; ctx.lineWidth = 3; ctx.strokeRect(x + 1.5, y + 1.5, w - 3, h - 3)
      return
    }
    if (b.kind === 'stall') {
      ctx.fillStyle = '#7a4a26'; ctx.fillRect(x + 6, y + 18, 4, h - 18); ctx.fillRect(x + w - 10, y + 18, 4, h - 18)
      ctx.fillStyle = '#9a6236'; ctx.fillRect(x + 4, y + 34, w - 8, 18); ctx.fillStyle = '#b98250'; ctx.fillRect(x + 4, y + 34, w - 8, 3)
      const goods = ['#e05a4a', '#f2c14e', '#7fd35a', '#f08bb0', '#e8e1c8']
      for (let i = 0; i < 6; i++) { ctx.fillStyle = goods[(b.x + i) % 5]; ctx.beginPath(); ctx.arc(x + 12 + i * 8, y + 32, 3.5, 0, 7); ctx.fill() }
      for (let i = 0; i < 4; i++) { ctx.fillStyle = i % 2 ? '#f3ead2' : '#d8342a'; ctx.fillRect(x + i * w / 4, y + 4, w / 4, 16) }   // 條紋布篷
      ctx.fillStyle = 'rgba(0,0,0,.2)'; ctx.fillRect(x, y + 20, w, 3)
      return
    }
    if (b.kind === 'gate') {
      ctx.fillStyle = '#b3362d'; ctx.fillRect(x + 20, y + 20, 14, h - 20); ctx.fillRect(x + w - 34, y + 20, 14, h - 20)   // 牌樓
      ctx.fillStyle = '#7a1f1a'; ctx.fillRect(x + 30, y + 20, 4, h - 20); ctx.fillRect(x + w - 24, y + 20, 4, h - 20)
      ctx.fillStyle = '#6b3217'; ctx.fillRect(x + 34, y + 26, w - 68, 12)
      roof(ctx, x + 4, y - 14, w - 8, 36, true)
      tagDraw(ctx, tagImage(b.name, 'wood', 14, 10, 18, true), x + w / 2, y + 32)
      lantern(ctx, x + 27, y + 46); lantern(ctx, x + w - 27, y + 46)
      return
    }
    if (b.kind === 'garden') {   // 靈植園：圍籬藥田 + 小亭
      ctx.fillStyle = '#7cc24f'; ctx.fillRect(x, y, w, h)
      townBuilding(ctx, { x: b.x + 1, y: b.y + 3, w: b.w - 2, h: b.h - 4, kind: 'field', name: '' })
      roof(ctx, x + w / 2 - 40, y + 2, 80, 36, false)
      tagDraw(ctx, tagImage(b.name, 'wood', 12, 10, 17, true), x + w / 2, y + 48)
      return
    }
    const roofH = Math.round(h * (b.kind === 'palace' ? .56 : .5))
    wallBody(ctx, x + 6, y + roofH - 6, w - 12, h - roofH + 6, b)
    roof(ctx, x, y + (b.kind === 'palace' ? 18 : 0), w, roofH - (b.kind === 'palace' ? 18 : 0), b.kind !== 'house')
    if (b.kind === 'palace') {   // 重簷：上層屋頂
      ctx.fillStyle = '#b3362d'; ctx.fillRect(x + w * .2, y + 8, w * .6, 22)
      roof(ctx, x + w * .18, y - 10, w * .64, 30, true)
    }
    if (b.kind === 'forge') {   // 煙囪與煙
      ctx.fillStyle = '#6e6a62'; ctx.fillRect(x + w - 48, y - 14, 16, 30); ctx.fillStyle = '#4a4640'; ctx.fillRect(x + w - 50, y - 16, 20, 5)
      const t = (town.lastT || 0) / 700
      for (let i = 0; i < 3; i++) { const k = (t + i / 3) % 1; ctx.fillStyle = `rgba(220,220,220,${.5 - k * .5})`; ctx.beginPath(); ctx.arc(x + w - 40 + k * 10, y - 20 - k * 34, 5 + k * 6, 0, 7); ctx.fill() }
    }
  }
  function townProp(ctx, p) {
    const x = p.x * TS, y = p.y * TS
    if (p.t === 'lantern') {
      ctx.fillStyle = 'rgba(0,0,0,.2)'; ctx.fillRect(x - 3, y + 8, 8, 3)
      ctx.fillStyle = '#7a1f1a'; ctx.fillRect(x - 2, y - 24, 4, 34); ctx.fillRect(x - 2, y - 24, 12, 3)
      lantern(ctx, x + 8, y - 15)
    } else if (p.t === 'barrel') {
      ctx.fillStyle = '#7a4a26'; ctx.fillRect(x - 8, y - 10, 16, 18); ctx.fillStyle = '#9a6236'; ctx.fillRect(x - 6, y - 10, 12, 18)
      ctx.fillStyle = '#4e4a44'; ctx.fillRect(x - 8, y - 6, 16, 2); ctx.fillRect(x - 8, y + 3, 16, 2)
      ctx.fillStyle = '#b98250'; ctx.beginPath(); ctx.ellipse(x, y - 10, 8, 3, 0, 0, 7); ctx.fill()
    } else if (p.t === 'crate') {
      ctx.fillStyle = '#9a6236'; ctx.fillRect(x - 9, y - 12, 18, 18); ctx.strokeStyle = '#6b3f22'; ctx.lineWidth = 2; ctx.strokeRect(x - 8, y - 11, 16, 16)
      ctx.beginPath(); ctx.moveTo(x - 8, y - 11); ctx.lineTo(x + 8, y + 5); ctx.stroke()
    } else if (p.t === 'bench') {
      ctx.fillStyle = '#7a4a26'; ctx.fillRect(x - 14, y - 2, 3, 8); ctx.fillRect(x + 11, y - 2, 3, 8)
      ctx.fillStyle = '#b07a45'; ctx.fillRect(x - 16, y - 6, 32, 6); ctx.fillStyle = '#c99560'; ctx.fillRect(x - 16, y - 6, 32, 2)
    } else if (p.t === 'well') {
      ctx.fillStyle = '#8c8577'; ctx.beginPath(); ctx.arc(x, y, 12, 0, 7); ctx.fill()
      ctx.fillStyle = '#dcd6c4'; ctx.beginPath(); ctx.arc(x, y - 2, 11, 0, 7); ctx.fill()
      ctx.fillStyle = '#244a5a'; ctx.beginPath(); ctx.arc(x, y - 2, 6, 0, 7); ctx.fill()
    }
  }
  function townZones() {}   // 城區邊界改由 F 圍籬 Tile 呈現
  function townZoneLabels(ctx, zones) {
    for (const z of zones) {
      const { x, y } = hdPoint(z.x + z.w / 2, z.y + 1.4)
      tagDraw(ctx, tagImage(z.name, 'wood', 16, 20, 24, true), x, y + 1)
    }
  }
  function townPortal(ctx, p) {
    const x = p.x * TS, y = p.y * TS, t = (town.lastT || 0) / 400
    if (!p.art && !p.to) { ctx.fillStyle = '#dcd6c4'; ctx.beginPath(); ctx.ellipse(x, y, 22, 13, 0, 0, 7); ctx.fill() }   // 【主城：雲頂仙京】背景已畫好陣法
    if (p.to) {   // 【野外世界】傳點：地面光暈、旋轉法陣、光柱、上升光點（名稱牌另外在角色之後畫，才不會被樹擋住）
      const t = (town.lastT || 0) / 1000, pulse = 0.5 + 0.5 * Math.sin(t * 3), big = town.map && town.map.id === 'town' ? 1.25 : 1
      const g = ctx.createRadialGradient(x, y, 4, x, y, 58 * big); g.addColorStop(0, `rgba(205,170,255,${0.55 + 0.25 * pulse})`); g.addColorStop(1, 'rgba(205,170,255,0)')
      ctx.fillStyle = g; ctx.beginPath(); ctx.ellipse(x, y, 58 * big, 32 * big, 0, 0, 7); ctx.fill()
      ctx.save(); ctx.translate(x, y); ctx.scale(1, 0.55); ctx.rotate(t * 0.8)
      ctx.strokeStyle = 'rgba(235,220,255,.95)'; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(0, 0, 30 * big, 0, 7); ctx.stroke()
      ctx.setLineDash([7, 9]); ctx.lineWidth = 2; ctx.strokeStyle = 'rgba(180,140,255,.9)'; ctx.beginPath(); ctx.arc(0, 0, 41 * big, 0, 7); ctx.stroke(); ctx.setLineDash([])
      ctx.fillStyle = '#fff3c4'; for (let k = 0; k < 8; k++) { const a = k * Math.PI / 4; ctx.fillRect(Math.cos(a) * 36 * big - 2, Math.sin(a) * 36 * big - 2, 4, 4) }
      ctx.restore()
      const pg = ctx.createLinearGradient(0, y - 130 * big, 0, y); pg.addColorStop(0, 'rgba(195,155,255,0)'); pg.addColorStop(0.5, `rgba(170,120,255,${0.18 + 0.12 * pulse})`); pg.addColorStop(1, `rgba(150,95,255,${0.5 + 0.25 * pulse})`)
      ctx.fillStyle = pg; ctx.fillRect(x - 16 * big, y - 130 * big, 32 * big, 130 * big)
      ctx.fillStyle = 'rgba(245,235,255,.9)'
      for (let k = 0; k < 7; k++) { const yy = y - ((t * 42 + k * 19) % (120 * big)), xx = x + Math.sin(k * 1.7 + t * 2) * 13 * big; ctx.fillRect(xx - 1.5, yy - 1.5, 3, 3) }
    }
    ctx.strokeStyle = '#79e5ed'; ctx.lineWidth = 3; ctx.beginPath(); ctx.ellipse(x, y, 16 + Math.sin(t) * 2, 9, 0, 0, 7); ctx.stroke()
    ctx.strokeStyle = '#b79cff'; ctx.lineWidth = 2; ctx.beginPath(); ctx.ellipse(x, y, 9, 5, t, 0, 7); ctx.stroke()
    ctx.fillStyle = 'rgba(156,244,255,.7)'; ctx.fillRect(x - 3, y - 18 - (t * 8) % 14, 2, 6); ctx.fillRect(x + 6, y - 12 - (t * 11) % 14, 2, 5)
  }
  function townPortalLabel(ctx, p, m, selfTag = hd.active ? null : town.selfTag) {   // 【野外世界】傳點名稱牌
    const point = hdPoint(p.x, p.y, 1.6)
    if (hd.active && (!point.visible || hd.view.occluded?.(p.x, p.y, 1.6))) return
    const inTown = m.id === 'town'
    const label = hd.active ? `➜ ${p.name}（煉氣期）` : `傳送陣 ➜ ${p.name}${inTown ? '（第一圈・煉氣期）' : ''}`
    const image = tagImage(label, p === navPortal() ? 'gold' : 'paper', inTown ? 14 : 12, 18, inTown ? 24 : 20, true)
    const w = image.measured + 18
    const margin = w / 2 + 2
    const x = hd.active ? Math.max(margin, Math.min(town.vw - margin, point.x)) : point.x
    const by = hd.active ? point.y : point.y - (inTown ? 172 : m.id === 'cave' ? 64 : 140)
    const overlap = selfTag && Math.abs(x - selfTag.x) < (image.w + selfTag.w) / 2 &&
      Math.abs(by + 1 - selfTag.y) < (image.h + selfTag.h) / 2 + 1
    tagDraw(ctx, image, x, overlap ? hdPoint(p.x, p.y).y + (inTown ? 56 : 45) : by + 1)
  }
  function townPortalArrows(ctx, m, cx, cy, W, H) {   // 【野外世界】傳點在畫面外時，畫面邊緣顯示方向箭頭
    const np = navPortal()
    const blocked = []
    if (townPhone()) {
      for (const el of town.wrap.querySelectorAll('#phTL,#roResource,#phTask,#phTR,#phMenu,#phFight,#phStick,#orpgChat,#phTip,#townPrompt,#navBar')) {
        const r = el.getBoundingClientRect()
        if (r.width && r.height && !el.classList.contains('fade')) blocked.push(r)
      }
    }
    const portals = m.deco?.portals || []
    const ordered = townPhone() && np && portals.includes(np) ? [np,...portals.filter(p => p !== np)] : portals
    for (const p of ordered) {
      if (!p.to) continue
      const point = hdPoint(p.x, p.y)
      const z = hd.active ? 1 : town.zoom
      const sx = (point.x - cx) * z
      const sy = (point.y - cy) * z
      if (sx > 20 && sx < W - 20 && sy > 20 && sy < H - 20) continue
      // 箭頭只放在 HUD 之間的空白區：右邊讓出選單、下面讓出快捷列
      if (townPhone()) {
        const me = hdPoint(town.me.x,town.me.y)
        const x = (me.x-cx)*z, y = (me.y-cy)*z - 18
        const angle = Math.atan2(sy-y,sx-x), hot = p === np
        const label = tagImage(p.name,hot ? 'gold' : 'wood',11,10,16,true)
        const half = Math.min(27,label.w/2) + 13
        const {left,right,top,bottom} = townInsets('arrow')
        const l = left + half - 18, r = W-right-half+18, b = H-bottom
        let best, score = Infinity
        function candidate(u,v) {
          if (Math.hypot(Math.max(0,Math.abs(u-x)-half),Math.max(0,Math.abs(v-y)-14)) < 110) return
          const rect = {left:u-half,right:u+half,top:v-14,bottom:v+14}
          if (blocked.some(o => rect.left < o.right+3 && rect.right > o.left-3 && rect.top < o.bottom+3 && rect.bottom > o.top-3)) return
          const cost = Math.abs(Math.sin((Math.atan2(v-y,u-x)-angle)/2))
          if (cost < score) { score = cost; best = rect }
        }
        for (let u=l;u<=r;u+=4) { candidate(u,top); candidate(u,b) }
        for (let v=top;v<=b;v+=4) { candidate(l,v); candidate(r,v) }
        if (!best) continue
        blocked.push(best)
        ctx.save()
        ctx.translate(best.left+12,best.top+14)
        ctx.drawImage(label.cv,13,-8,half*2-26,16)
        ctx.rotate(angle)
        ctx.fillStyle = hot ? '#ffd257' : '#fff1cf'
        ctx.strokeStyle = '#753611'
        ctx.lineWidth = 2
        ctx.beginPath(); ctx.moveTo(10,0); ctx.lineTo(-7,-7); ctx.lineTo(-3,0); ctx.lineTo(-7,7); ctx.closePath()
        ctx.stroke(); ctx.fill(); ctx.restore()
        continue
      }
      const { left:L, right, top:T, bottom, menuRight } = townInsets('arrow')
      const R = W - right, B = H - bottom
      const ccx = (L + R) / 2, ccy = (T + B) / 2, dx = sx - ccx, dy = sy - ccy
      const k = Math.min((R - L) / 2 / Math.abs(dx || 1e-6), (B - T) / 2 / Math.abs(dy || 1e-6))
      const ax = ccx + dx * k, ay = ccy + dy * k, ang = Math.atan2(dy, dx)
      const hot = p === np, sc = hot ? 1.35 : 1   // 【世界地圖】導航的下一站：金色、大一點
      ctx.save(); ctx.translate(ax, ay); ctx.rotate(ang); ctx.scale(sc, sc)
      ctx.fillStyle = hot ? '#ffd257' : '#fff1cf'; ctx.strokeStyle = '#753611'; ctx.lineWidth = 2
      ctx.beginPath(); ctx.moveTo(14, 0); ctx.lineTo(-8, -10); ctx.lineTo(-3, 0); ctx.lineTo(-8, 10); ctx.closePath(); ctx.fill(); ctx.stroke(); ctx.restore()
      const tx = Math.max(L, Math.min(R, ax - Math.cos(ang) * 32)), ty = Math.max(T - 20, Math.min(B, ay - Math.sin(ang) * 22))
      const label = tagImage((hot ? '🧭 ' : '') + p.name, hot ? 'gold' : 'wood', 11, 10, 16, true)
      // 金色導航牌含指南針，依實際寬度避開兩欄選單。
      tagDraw(ctx, label, menuRight ? Math.min(tx, W - menuRight - Math.ceil(label.w / 2)) : tx, ty)
    }
  }
  // 小地圖：整張地圖預先畫成離屏畫布，換地圖時重建
  const MINI_C = { '.': '#7cc24f', ',': '#b9b8b2', '=': '#c9c8c2', 'H': '#b07a45', '~': '#56c3dc', 'B': '#c9493c', '#': '#3f8f3a', 'W': '#a19c90', 'R': '#8d8c94', 'F': '#9a6236' }
  function townMinimap(ctx, m, W) {
    town.miniRect = null
    const phone = townPhone()
    if (!phone && m.w < 50) return
    if (!m._mini) {
      const c = document.createElement('canvas'); c.width = m.w * 2; c.height = m.h * 2
      const g = c.getContext('2d')
      for (let y = 0; y < m.h; y++) for (let x = 0; x < m.w; x++) { g.fillStyle = MINI_C[m.rows[y][x]] || MINI_C['.']; g.fillRect(x * 2, y * 2, 2, 2) }
      m._mini = c
    }
    const s = phone ? 2 : W < 520 ? 1 : 1.6, mw = m.w * s, mh = m.h * s
    const ox = phone ? 48 - town.me.x * s : W - mw - (innerWidth > 1100 && innerHeight > 480 ? 126 : 8) - townSafe.r
    const oy = phone ? 48 - town.me.y * s : 8 + townSafe.t
    if (phone) {
      ctx = town.smallMap
      ctx.setTransform(2,0,0,2,0,0)
      ctx.fillStyle = '#271b12'
      ctx.fillRect(0,0,96,96)
      // 和譯文比對，避免每幀重寫
      if (town.mapLabel.textContent !== (window.I18N ? I18N.t(m.name) : m.name)) town.mapLabel.textContent = m.name
      if (town.mapLabel.classList.contains('war') !== !!m.war) town.mapLabel.classList.toggle('war', !!m.war)
      ctx.save()
    } else {
      town.miniRect = { x:ox, y:oy, w:mw, h:mh }
      ctx.save()
      ctx.beginPath()
      ctx.roundRect(ox, oy, mw, mh, 9)
      ctx.strokeStyle = '#602c10'; ctx.lineWidth = 9; ctx.stroke()
      ctx.strokeStyle = '#ffcc64'; ctx.lineWidth = 5; ctx.stroke()
      ctx.clip()
    }
    ctx.globalAlpha = .9
    const bgi = m.id === 'town' ? townMapBackground : m.bg ? towerBgImgs[m.bg] : null, art = bgi && bgi.complete && bgi.naturalWidth > 0
    ctx.drawImage(art ? bgi : m._mini, ox, oy, mw, mh); ctx.restore()   // 有背景圖的地圖（主城、野外）小地圖直接用背景圖縮圖
    for (const p of (m.deco && m.deco.portals) || []) if (p.to) { ctx.fillStyle = '#fff'; ctx.fillRect(ox + p.x * s - 4, oy + p.y * s - 4, 8, 8); ctx.fillStyle = '#9a5cff'; ctx.fillRect(ox + p.x * s - 3, oy + p.y * s - 3, 6, 6) }   // 【野外世界】傳點
    if (phone) {
      ctx.fillStyle = '#ff674b'
      for (const mob of Object.values(town.mobs)) if (mob.st !== 2) ctx.fillRect(ox + mob.x*s - 1, oy + mob.y*s - 1, 3, 3)
    }
    gatherDots(ctx, m, (x, y) => [ox + x * s, oy + y * s], 2.4)
    const gate = m.deco?.mijing
    if (gate) {
      ctx.save()
      ctx.translate(ox + gate.x * s, oy + gate.y * s)
      ctx.rotate(Math.PI / 4)
      ctx.fillStyle = '#fff1ff'
      ctx.fillRect(-4, -4, 8, 8)
      ctx.fillStyle = '#932aff'
      ctx.fillRect(-3, -3, 6, 6)
      ctx.restore()
    }
    for (const spot of sectSpots(m)) drawSectDot(ctx, spot, ox + spot.x * s, oy + spot.y * s, 6)   // 【宗門駐地】
    ctx.fillStyle = '#ffd27a'
    for (const n of m.npcs) {
      const mark = townStoryMark(n), x = ox + n.x * s, y = oy + n.y * s
      if (mark === 'new' || mark === 'ready') {
        ctx.fillStyle = '#ffdf42'
        ctx.beginPath(); ctx.arc(x, y, 3.5, 0, Math.PI * 2); ctx.fill()
        ctx.fillStyle = '#ffd27a'
      } else ctx.fillRect(x - 1, y - 1, 3, 3)
    }
    // 【組隊】同地圖的隊友：優先用即時座標，沒有才用隊伍資料；洞府各自獨立，不算同一張
    if (m.id !== 'cave') for (const [name, mate] of townMates()) {
      const at = town.players[name] || (mate.online && mate.map === town.curMap && mate.x != null && mate.y != null ? mate : null)
      if (!at) continue
      ctx.fillStyle = '#2fe36b'; ctx.beginPath(); ctx.arc(ox + at.x * s, oy + at.y * s, 4, 0, 7); ctx.fill()
      ctx.strokeStyle = '#fff'; ctx.lineWidth = 1.5; ctx.stroke()
    }
    ctx.fillStyle = '#ff4d4d'; ctx.beginPath(); ctx.arc(ox + town.me.x * s, oy + town.me.y * s, 3, 0, 7); ctx.fill()
    ctx.strokeStyle = '#fff'; ctx.lineWidth = 1; ctx.stroke()
  }

  /* 【屋頂遮擋】高建築的屋頂（地圖 O 格）可以走到後面；o 格是屋簷壓到的路面。
   * img/town-roofs.png 是從主城圖抽出的「只有屋頂」透明圖：角色畫完後，依前後順序把屋頂像素蓋回去，連金邊、陰影面都會擋住角色。
   * 同一欄連續的 O/o 格算一段屋頂，排序位置 = 這段的最下緣；站在屋後的角色被蓋住，站在屋前的照常顯示。
   * 自己躲在屋頂下時，附近的屋頂變半透明，看得到自己在哪。 */
  const roOccImgs = {}
  function roOccImg(url) { let im = roOccImgs[url]; if (!im) { im = roOccImgs[url] = new Image(); im.src = url } return im }
  const townRoofImg = new Image()
  townRoofImg.src = './img/town-yunding-roofs.png'   // 【主城：雲頂仙京】
  function townRoofActs(ctx, acts, x0, x1, y0, y1) {
    const m = town.map, isRoof = (c) => c === 'O' || c === 'o'
    if (!m._roofRuns) {
      m._roofRuns = []
      for (let x = 0; x < m.w; x++) for (let y = 0; y < m.h; y++) {
        if (!isRoof(m.rows[y][x]) || (y > 0 && isRoof(m.rows[y - 1][x]))) continue
        let e = y; while (e + 1 < m.h && isRoof(m.rows[e + 1][x])) e++
        m._roofRuns.push({ x, a: y, b: e })
      }
    }
    if (!m._roofRuns.length) return
    const occ = m.id === 'town' ? townRoofImg : roOccImg(m.occ), base = m.id === 'town' ? townMapBackground : towerBgImgs[m.bg]   // 【野外世界】野外的樹冠也會蓋住角色
    const useRoofImg = occ.complete && occ.naturalWidth > 0
    if (!useRoofImg && !(base && base.complete && base.naturalWidth > 0)) return
    const img = useRoofImg ? occ : base, sw = img.naturalWidth / m.w, sh = img.naturalHeight / m.h
    const me = town.me, row = m.rows[Math.floor(me.y)], under = !!row && isRoof(row[Math.floor(me.x)])
    for (const r of m._roofRuns) {
      if (r.x < x0 - 1 || r.x > x1 + 1 || r.b < y0 - 1 || r.a > y1 + 1) continue
      acts.push({ y: r.b + 1, f: () => {
        ctx.imageSmoothingEnabled = false
        for (let y = r.a; y <= r.b; y++) {
          if (!useRoofImg && m.rows[y][r.x] !== 'O') continue   // 屋頂圖還沒載入：只蓋整格屋頂
          ctx.globalAlpha = under && Math.hypot(r.x + 0.5 - me.x, y + 0.5 - me.y) < 2.6 ? 0.45 : 1
          ctx.drawImage(img, r.x * sw, y * sh, sw, sh, r.x * TS, y * TS, TS, TS)
        }
        ctx.globalAlpha = 1; ctx.imageSmoothingEnabled = true
      } })
    }
  }

  const townNpcMotion = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)')
  const townNpcArt = new Map([
    ['exit', { key: 'tower-portal', w: 64, h: 36, ms: 150, frames: 4 }],
    ['stele', { key: 'tower-stele', w: 40, h: 64, height: 64, ms: 700, frames: 2 }]
  ])
  // 人物共用圖集，名牌和點擊上緣依實際身高計算
  const townNpcIds = ['character', 'market', 'techniques', 'world', 'realm', 'auction', 'pets', 'sect', 'boss', 'cave']
  townNpcIds.forEach((id, col) => townNpcArt.set(id, {
    key: 'npcs', col, w: 48, h: 72, height: id === 'world' ? 54 : 67, ms: 500, frames: 2
  }))
  // 名牌與小地圖共用查詢結果，沒有任務時也快取。
  const townStoryStates = new Map(), townStoryIcons = new Map()
  function townStoryMark(n) {
    if (typeof storyMark !== 'function' || n.obj || n.tab || n.panel === '__exit' || n.panel === '__towerclear') return null
    const now = performance.now()
    let entry = townStoryStates.get(n.id)
    if (!entry) {
      entry = { next: 0, mark: null }
      townStoryStates.set(n.id, entry)
    }
    if (now >= entry.next) {
      entry.mark = storyMark(n.id)
      entry.next = now + 250
    }
    return entry.mark
  }
  function townStoryIcon(mark) {
    if (townStoryIcons.has(mark)) return townStoryIcons.get(mark)
    const cv = document.createElement('canvas')
    cv.width = cv.height = 88
    const g = cv.getContext('2d')
    g.scale(2, 2)
    g.lineCap = g.lineJoin = 'round'
    g.beginPath()
    if (mark === 'new') {
      g.moveTo(22, 14); g.lineTo(22, 23)
    } else {
      g.moveTo(16, 18)
      g.bezierCurveTo(17, 11, 28, 12, 28, 17)
      g.bezierCurveTo(28, 21, 22, 20, 22, 24)
    }
    g.moveTo(22, 30); g.lineTo(22, 30.2)
    if (mark === 'ready') { g.shadowColor = '#ffdb52'; g.shadowBlur = 12 }
    g.strokeStyle = '#46280f'; g.lineWidth = 8; g.stroke()
    g.shadowBlur = 0
    g.strokeStyle = mark === 'doing' ? '#b2a392' : '#ffdf49'
    g.lineWidth = 4.5; g.stroke()
    townStoryIcons.set(mark, cv)
    return cv
  }
  function townStoryDraw(ctx, n, x, top) {
    const mark = townStoryMark(n)
    if (!mark) return
    const bob = mark === 'doing' || townNpcMotion.matches ? 0 : 2 * Math.sin(performance.now() * .003)
    const scale = hd.active ? 1 : 1 / town.zoom
    ctx.drawImage(townStoryIcon(mark), x - 22 * scale, top - (40 + bob) * scale, 44 * scale, 44 * scale)
  }
  function townDrawNpc(ctx, n, time) {
    const art = townNpcArt.get(n.id)
    if (art && !(art.key in townImgs)) {
      const im = new Image()
      townImgs[art.key] = null   // 載入中或失敗時沿用舊畫法，避免重複請求
      im.onload = () => { townImgs[art.key] = im }
      im.src = 'img/characters/' + art.key + '.png'
    }
    const img = art && townImgs[art.key]
    if (!img) return townActor(ctx, n.x, n.y, n.color, n.name, 'd', true, false, null, null, n)
    const px = Math.round(n.x * TS), py = Math.round(n.y * TS)
    const person = art.col != null, portal = n.id === 'exit'
    const frame = townNpcMotion.matches ? 0 : Math.floor((time + (person ? art.col * 137 : 0)) / art.ms) % art.frames
    const top = portal ? py - 18 : py + 9 - art.h
    const labelY = (portal ? top : py + 9 - art.height) - 7
    ctx.save()
    ctx.imageSmoothingEnabled = false
    if (person) {
      const small = n.id === 'world'
      ctx.fillStyle = 'rgba(0,0,0,.3)'; ctx.beginPath()
      ctx.ellipse(px, py + 8, small ? 12 : 15, small ? 5 : 6, 0, 0, Math.PI * 2); ctx.fill()
    }
    ctx.drawImage(img, (person ? art.col : frame) * art.w, person ? frame * art.h : 0,
      art.w, art.h, px - art.w / 2, top, art.w, art.h)
    const badge = tagImage(n.name, 'wood')
    tagDraw(ctx, badge, px, labelY - 4)
    ctx.restore()
    townStoryDraw(ctx, n, px, labelY - 4 - badge.h / 2)
  }
  function townActor(ctx, x, y, color, name, f, isNpc, self, lk, actor, npc, l25) {
    const px = x * TS, py = y * TS, img = townImgs[isNpc ? 'npc' : 'player']
    if (!isNpc && SkillFX.drawActor(ctx, px, py, f, name, lk, actor, l25)) {   // 【招式動畫】劍修角色（圖片沒載到才用下面的舊畫法）
      if (actor) return
      const badge = playerBadge(name, self), badgeY = py - townLookOffset(lk,l25) - 34
      return playerTag(ctx, name, self, badge, px, badgeY)
    }
    if (actor) {
      const zoom = actor.height * 24 / (img ? 36 : 31)
      ctx.scale(zoom, zoom)
    } else {
      ctx.fillStyle = 'rgba(0,0,0,.3)'
      ctx.beginPath()
      ctx.ellipse(px, py + 9, 9, 4, 0, 0, 7)
      ctx.fill()
    }
    if (img) ctx.drawImage(img, px - 16, py - 28, 32, 36)
    else {
      ctx.fillStyle = color; ctx.fillRect(px - 8, py - 10, 16, 18)                          // 身體（道袍）
      ctx.fillStyle = '#f0d3b0'; ctx.beginPath(); ctx.arc(px, py - 15, 7, 0, 7); ctx.fill()  // 頭
      ctx.fillStyle = '#222'; ctx.fillRect(px - 7, py - 22, 14, 5)                           // 髮
      ctx.fillStyle = '#222'
      if (f === 'd') { ctx.fillRect(px - 4, py - 14, 2, 2); ctx.fillRect(px + 2, py - 14, 2, 2) }
      else if (f === 'l') ctx.fillRect(px - 5, py - 14, 2, 2)
      else if (f === 'r') ctx.fillRect(px + 3, py - 14, 2, 2)
    }
    if (actor) return
    const badge = isNpc ? tagImage(name, 'wood') : playerBadge(name, self), badgeY = py - 32
    if (!isNpc) return playerTag(ctx, name, self, badge, px, badgeY)
    tagDraw(ctx, badge, px, badgeY)
    if (npc) townStoryDraw(ctx, npc, px, badgeY - badge.h / 2)
  }

  function townLookOffset(lk,l25) {
    return Looks.height(lk,l25) === Looks.cell(null).h ? 0 : 36
  }
  function townBubble(ctx, name, x, y, lk, head, tag,l25) {
    let m = null
    for (let i = net.chat.length - 1; i >= 0; i--) { const c = net.chat[i]; if (!c.sys && !c.to && c.from === name) { m = c; break } }
    if (!m || serverNow() - m.t > 6000) return
    const image = playerTextImage(m.text, m.gm === true ? 'gmBubble' : 'bubble', 12, 18)
    const px = head ? head.x : x * TS
    const py = head ? head.y - 25 : y * TS - 48 - townLookOffset(lk,l25)
    const cam = head ? { x: 0, y: 0 } : town.cam
    const right = cam.x + town.vw / (cam.zoom || 1) - 2
    let left = Math.max(cam.x + 2, Math.min(right - image.w, px - image.w / 2))
    const titled = tag.h > 17
    const bottom = titled ? tag.y - tag.h / 2 - 2 : py + 8
    const top = Math.max(cam.y + 2, Math.min(cam.y + town.vh / (cam.zoom || 1) - image.h - 2, bottom - image.h))
    // 橫向畫面上緣空間不足時，將氣泡移到名牌旁。
    if (titled && top + image.h > bottom) {
      const gap = tag.w / 2 + 3
      if (px + gap + image.w <= right) left = px + gap
      else if (px - gap - image.w >= cam.x + 2) left = px - gap - image.w
    }
    if (gmOverlay?.name === name) {
      gmOverlay.bubble = () => ctx.drawImage(image.cv, Math.round(left), Math.round(top), image.w, image.h)
    } else ctx.drawImage(image.cv, Math.round(left), Math.round(top), image.w, image.h)
  }


  /* ========== 野外即時戰鬥（階段 2）==========
   * 妖獸由伺服器生成與行動（mon 事件），玩家攻擊送 /api/attack 由伺服器判定射程與傷害；
   * 妖獸攻擊以 hit 事件通知（氣血仍由客戶端維護），擊殺以 kill 事件結算修為與掉落。 */
  const MOB_SHEETS = {
    __proto__: null,
    ox: { scale: .64, height: 76, radius: 47 },
    redfox: { scale: .58, height: 67, radius: 37 },
    goldbee: { scale: .54, height: 67, radius: 27 },
    chicken: { scale: .58, height: 63, radius: 32 },
    spotsnake: { scale: .56, height: 72, radius: 39 },
    bluewolf: { scale: .60, height: 77, radius: 38 },
    antlerdeer: { scale: .62, height: 79, radius: 30 },
    rabbit: { scale: .54, height: 69, radius: 25 },
    wolfking: { scale: .70, height: 90, radius: 47 },
    mandrill: { scale: .64, height: 76, radius: 37 },
    blackbear: { scale: .70, height: 88, radius: 38 },
    owl: { scale: .58, height: 73, radius: 35 },
    poisonspider: { scale: .62, height: 77, radius: 49 },
    treant: { scale: .66, height: 85, radius: 41 },
    forestpython: { scale: .66, height: 81, radius: 46 },
    hedgehog: { scale: .58, height: 75, radius: 41 },
    wolf: { scale: .60, height: 77, radius: 41 },
    bat: { scale: .55, height: 72, radius: 43 },
    boar: { scale: .65, height: 82, radius: 50 },
    toad: { scale: .56, height: 68, radius: 40 },
    leech: { scale: .55, height: 67, radius: 38 },
    croc: { scale: .65, height: 78, radius: 55 },
    tiger: { scale: .68, height: 78, radius: 47 },
    serpent: { scale: .66, height: 82, radius: 44 },
    golem: { scale: .72, height: 83, radius: 49 },
    wraith: { scale: .58, height: 75, radius: 31 },
    skeleton: { scale: .56, height: 72, radius: 33 },
    ghoul: { scale: .58, height: 75, radius: 29 },
    phoenix: { scale: .64, height: 82, radius: 39 },
    kraken: { scale: .66, height: 80, radius: 49 },
    lizard: { scale: .64, height: 78, radius: 47 },
    lion: { scale: .68, height: 86, radius: 49 },
    snowleopard: { scale: .66, height: 74, radius: 42 },
    icebear: { scale: .78, height: 86, radius: 50, shadowScale: 1.2 },
    thunderhawk: { scale: .68, height: 81, radius: 37 },
    thunderrhino: { scale: .74, height: 92, radius: 53, shadowScale: 1.15 },
    voideye: { scale: .62, height: 80, radius: 30 },
    shadow: { scale: .64, height: 82, radius: 33 },
    guardian: { scale: .66, height: 75, radius: 35 },
    emperor: { scale: .86, height: 110, radius: 44, shadowScale: 1.3 },
    sandworm: { scale: .64, height: 76, radius: 46 },
    sandscorpion: { scale: .64, height: 80, radius: 38 },
    camel: { scale: .68, height: 85, radius: 43 },
    drought: { scale: .60, height: 78, radius: 29 },
    stonebeetle: { scale: .64, height: 77, radius: 44 },
    sandlizard: { scale: .62, height: 63, radius: 40 },
    vulture: { scale: .64, height: 76, radius: 37 },
    sandfox: { scale: .60, height: 72, radius: 30 },
    // 第 4 圈雪原；高度一律從地面基準線算到待機與走路的最高點，懸浮與跳起時血條才不會壓到圖。
    snowape: { scale: .68, height: 87, radius: 43 },
    icesnake: { scale: .62, height: 71, radius: 37 },
    frosthawk: { scale: .64, height: 77, radius: 32 },
    snowdeer: { scale: .64, height: 83, radius: 31 },
    snowwolf: { scale: .62, height: 69, radius: 43 },
    coldtoad: { scale: .60, height: 76, radius: 42 },
    crystalfox: { scale: .60, height: 70, radius: 41 },
    armorbear: { scale: .74, height: 88, radius: 42, shadowScale: 1.15 },
    // 第 5 圈雷域
    eel: { scale: .60, height: 73, radius: 35 },
    thunderpython: { scale: .66, height: 85, radius: 39 },
    stormwolf: { scale: .64, height: 70, radius: 42 },
    windeagle: { scale: .66, height: 84, radius: 40 },
    thunderbeast: { scale: .72, height: 84, radius: 52, shadowScale: 1.15 },
    thunderspirit: { scale: .54, height: 66, radius: 27 },
    thunderspider: { scale: .62, height: 71, radius: 43 },
    stormjiao: { scale: .68, height: 88, radius: 40 },
    // 第 6 圈火域
    lavagiant: { scale: .74, height: 93, radius: 49, shadowScale: 1.2 },
    ashwolf: { scale: .62, height: 77, radius: 43 },
    lavaturtle: { scale: .66, height: 69, radius: 32, shadowScale: 1.1 },
    firespirit: { scale: .54, height: 66, radius: 28 },
    firescorpion: { scale: .64, height: 81, radius: 43 },
    flamedemon: { scale: .64, height: 83, radius: 36 },
    firecrow: { scale: .62, height: 76, radius: 38 },
    flamepython: { scale: .66, height: 79, radius: 42 },
    // 第 7 圈仙域
    goldwarrior: { scale: .68, height: 88, radius: 38 },
    skyfox: { scale: .64, height: 79, radius: 42 },
    cranedemon: { scale: .66, height: 84, radius: 42 },
    starbeast: { scale: .66, height: 78, radius: 46 },
    puppetsoldier: { scale: .68, height: 88, radius: 36 },
    clouddragon: { scale: .68, height: 84, radius: 38 },
    thundergod: { scale: .66, height: 78, radius: 41 },
    jadeqilin: { scale: .70, height: 79, radius: 39, shadowScale: 1.1 }
  }
  const MOB_BY_NAME = {
    __proto__: null,
    莽牛: 'ox', 赤狐: 'redfox', 金翅蜂: 'goldbee', 山雞精: 'chicken',
    花斑蛇: 'spotsnake', 青鬃狼: 'bluewolf', 角鹿: 'antlerdeer', 草原野兔: 'rabbit',
    野狼王: 'wolfking', 山魈: 'mandrill', 黑熊精: 'blackbear', 夜梟: 'owl',
    毒蛛: 'poisonspider', 樹妖: 'treant', 林蟒: 'forestpython', 刺蝟精: 'hedgehog',
    赤血狼: 'wolf', 夜魘蝠: 'bat', 鐵甲野豬: 'boar', 毒瘴蟾: 'toad',
    泥沼水蛭: 'leech', 沼澤鱷妖: 'croc', 玄紋妖虎: 'tiger', 赤焰蛟: 'serpent',
    岩甲傀儡: 'golem', 遊魂: 'wraith', 白骨衛士: 'skeleton', 血屍: 'ghoul',
    赤羽幻鳳: 'phoenix', 深淵章鬼: 'kraken', 熔岩蜥: 'lizard', 烈焰獅: 'lion',
    霜牙雪豹: 'snowleopard', 冰晶巨熊: 'icebear', 雷翼鷹: 'thunderhawk', 雷霆犀: 'thunderrhino',
    虛空之眼: 'voideye', 混沌魔影: 'shadow', 神墟守衛: 'guardian', 太古妖皇: 'emperor',
    沙蟲: 'sandworm', 沙蠍: 'sandscorpion', 駝妖: 'camel', 旱魃: 'drought',
    石甲蟲: 'stonebeetle', 黃沙蜥: 'sandlizard', 禿鷲: 'vulture', 沙狐: 'sandfox',
    雪猿: 'snowape', 冰蛇: 'icesnake', 霜鷹: 'frosthawk', 雪鹿: 'snowdeer',
    雪狼: 'snowwolf', 寒蟾: 'coldtoad', 冰晶狐: 'crystalfox', 冰甲熊: 'armorbear',
    電鰻: 'eel', 雷蟒: 'thunderpython', 霆狼: 'stormwolf', 風雷雕: 'windeagle',
    雷甲獸: 'thunderbeast', 雷精: 'thunderspirit', 雷蛛: 'thunderspider', 暴雨蛟: 'stormjiao',
    熔岩巨人: 'lavagiant', 灰燼狼: 'ashwolf', 熔甲龜: 'lavaturtle', 火靈: 'firespirit',
    火蠍: 'firescorpion', 炎魔: 'flamedemon', 火鴉: 'firecrow', 赤炎蟒: 'flamepython',
    金甲力士: 'goldwarrior', 天狐: 'skyfox', 仙鶴妖: 'cranedemon', 星獸: 'starbeast',
    天兵傀儡: 'puppetsoldier', 雲龍: 'clouddragon', 雷公: 'thundergod', 玉麒麟: 'jadeqilin'
  }
  function mobSheetKey(ty) {
    if (ty.boss && !ty.base) return null
    return MOB_BY_NAME[ty.base || ty.name] || (MOB_SHEETS[ty.id] ? ty.id : null)
  }
  function mobSheet(ty, key = mobSheetKey(ty)) {
    const s = MOB_SHEETS[key]
    if (!s) return null
    if (!s.requested) {
      s.requested = true
      const im = new Image()
      im.onload = () => {
        if (im.naturalWidth !== 768 || im.naturalHeight !== 432) return
        const mask = document.createElement('canvas')
        mask.width = 768; mask.height = 432
        const g = mask.getContext('2d')
        g.drawImage(im, 0, 0)
        g.globalCompositeOperation = 'source-in'
        g.fillStyle = '#fff'; g.fillRect(0, 0, 768, 432)
        s.mask = mask; s.img = im
      }
      im.src = '/hd2d/art/mon-' + key + '.png'
    }
    if (!s.img || !ty.base) return s.img ? s : null
    return { ...s, scale: s.scale * 1.4, height: s.height * 1.4, radius: s.radius * 1.4 }
  }
  function mobImpact(o) {
    const s = o && mobSheet(mobType(o))
    return s ? 8 - s.height * .45 : -6
  }
  function mobMove(o, dx, dy, now) {
    if (now < o.attackEnd) return
    if (Math.abs(dx) > .002) o.right = dx > 0
    if (dx * dx + dy * dy > .000002) o.walkEnd = now + 150
  }
  function mobAttack(d) {
    let actor = town.mobs[d.mi], dist = Infinity
    if (d.mi == null) {
      for (const i in town.mobs) {
        const o = town.mobs[i]
        if (o.st !== 1 || (d.name && mobType(o).name !== d.name)) continue
        const r = Math.hypot(o.x - town.me.x, o.y - town.me.y)
        if (r < dist) { actor = o; dist = r }
      }
    }
    if (!actor || !mobSheet(mobType(actor))) return
    const dx = town.me.x - actor.x
    if (Math.abs(dx) > .03) actor.right = dx > 0
    actor.attackEnd = performance.now() + 400
    actor.walkEnd = 0
  }
  const fallenMobs = []
  function drawMobSheet(ctx, o, s, now, fade = 0) {
    let row = 0, frame = 0
    if (!townNpcMotion.matches) {
      if (now < o.attackEnd) { row = 2; frame = Math.floor((now + 400 - o.attackEnd) / 100) }
      else if (now < o.walkEnd) { row = 1; frame = Math.floor(now / 125) % 4 }
      else frame = (Math.floor(now / 200) + Number(o.i)) & 3
    }
    ctx.save()
    ctx.imageSmoothingEnabled = true
    ctx.translate(o.x * TS, o.y * TS + 8)
    ctx.scale(o.right ? -s.scale : s.scale, s.scale * (1 - fade * .8))
    ctx.globalAlpha *= 1 - fade
    ctx.drawImage(s.img, frame * 192, row * 144, 192, 144, -96, -132, 192, 144)
    if (!townNpcMotion.matches && now >= o.flashAt && now < o.flashAt + 120) {
      ctx.globalAlpha *= .85 * (1 - (now - o.flashAt) / 120)
      ctx.drawImage(s.mask, frame * 192, row * 144, 192, 144, -96, -132, 192, 144)
    }
    ctx.restore()
  }
  function drawFallenMobs(ctx) {
    const now = performance.now()
    for (let i = fallenMobs.length - 1; i >= 0; i--) {
      const o = fallenMobs[i], fade = (now - (o.fallAt ?? o.flashAt)) / 350
      if (o.group !== town.mobs || fade >= 1 || townNpcMotion.matches) {
        fallenMobs[i] = fallenMobs[fallenMobs.length - 1]
        fallenMobs.pop()
      } else drawMobSheet(ctx, o, o.sheet, now, Math.max(0, fade))
    }
  }
  function townSetMobs(d) {
    if (!d || d.m !== town.curMap || town.map?.dummy) return
    const seen = {}
    for (const [i, t, x, y, hp, st] of d.list) {
      seen[i] = 1
      const o = town.mobs[i]?.st === 2 ? null : town.mobs[i]
      if (st === 2) {
        if (!o) continue
        const sheet = mobSheet(mobType(o))
        if (sheet && !townNpcMotion.matches) {
          o.sheet = sheet; o.group = town.mobs
          o.flashAt = Math.max(performance.now(), o.flashAt || 0)
          fallenMobs.push(o)
        }
        if (o.bossPose) tbFade(o)
        delete town.mobs[i]
        continue
      }
      if (o && hp < o.hp && mobSheet(mobType(o))) o.flashAt = performance.now()
      if (!o) town.mobs[i] = { i, t, x, y, tx: x, ty: y, hp, st }
      else { o.t = t; o.tx = x; o.ty = y; o.hp = hp; o.st = st }
    }
    for (const i of Object.keys(town.mobs)) if (!seen[i]) {
      if (town.mobs[i].bossPose) tbFade(town.mobs[i])
      delete town.mobs[i]
    }
  }
  const mobType = (o) => o.dummy ? { name: o.dummy.name, hp: 1e9 } : (town.map && town.map.types && town.map.types[o.t]) || { name: '妖獸', icon: '👹', hp: 100 }
  function fieldTarget(range) {
    let best = null, bd = range
    for (const o of Object.values(town.mobs)) { if (o.st === 2) continue; const d = Math.hypot(o.x - town.me.x, o.y - town.me.y); if (d < bd) { bd = d; best = o } }
    return best
  }
  function townFloat(x, y, txt, color, delay = 0, item = null) { town.fx.push({ x, y, txt, color, item, t0: performance.now() + delay, k: 'txt' }) }
  function townDrawFx(ctx) {
    const now = performance.now()
    town.fx = town.fx.filter((f) => now - f.t0 < 1000)
    for (const f of town.fx) {
      if (now < f.t0) continue
      const a = (now - f.t0) / (f.k === 'slash' ? 160 : 1000)
      const point = hdPoint(f.x, f.y)
      if (f.k === 'slash') {
        if (a >= 1) continue
        ctx.strokeStyle = `rgba(255,240,180,${1 - a})`
        ctx.lineWidth = 3
        ctx.beginPath()
        const end = hdPoint(f.x2, f.y2)
        ctx.moveTo(point.x, point.y - 10)
        ctx.lineTo(end.x, end.y - 10)
        ctx.stroke()
        continue
      }
      ctx.save(); ctx.lineJoin = 'round'; ctx.globalAlpha = 1 - a * a; ctx.font = '900 16px sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic'
      const y = point.y - 30 - a * 28
      ctx.strokeStyle = '#50220e'
      ctx.lineWidth = 5
      if (f.item) drawItem(ctx, f.item, point.x - ctx.measureText(f.txt).width / 2 - 12, y - 6, 18)
      ctx.strokeText(f.txt, point.x, y)
      ctx.fillStyle = f.color === '#8fd0ff' ? '#ffdc91' : f.color === '#ddd' ? '#fff1cf' : f.color
      ctx.fillText(f.txt, point.x, y)
      ctx.restore()
    }
  }
  function townMob(ctx, o, isTarget) {
    if (o.dummy) return caveDrawDummy(ctx, o.x, o.y, isTarget, o.flashAt)
    const ty = mobType(o), px = o.x * TS, py = o.y * TS
    if (ty.boss && !ty.base && towerBossDraw(ctx, o, ty, isTarget)) return   // 【試煉塔 BOSS】
    const key = mobSheetKey(ty)
    const sheet = mobSheet(ty, key)
    const size = ty.base ? 1.4 : 1
    const shadowScale = (MOB_SHEETS[key]?.shadowScale || 1) * size
    ctx.fillStyle = 'rgba(0,0,0,.3)'; ctx.beginPath(); ctx.ellipse(px, py + 8, 11 * shadowScale, 4 * shadowScale, 0, 0, 7); ctx.fill()
    if (isTarget) { ctx.strokeStyle = 'rgba(255,220,120,.9)'; ctx.lineWidth = 2; ctx.beginPath(); ctx.ellipse(px, py + 8, 15, 6, 0, 0, 7); ctx.stroke() }
    if (!sheet && !key && ['bat', 'boar', 'croc', 'leech', 'toad', 'wolf'].includes(ty.id) && !Object.prototype.hasOwnProperty.call(mobImgs, ty.id)) {
      mobImgs[ty.id] = undefined
      const im = new Image()
      im.onload = () => {
        try {
          const c = document.createElement('canvas'); c.width = 48; c.height = 48
          const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(im, 0, 0, 48, 48)
          const data = g.getImageData(0, 0, 48, 48).data
          let topPad = 48
          for (let y = 0; y < 48 && topPad === 48; y++) for (let x = 0; x < 48; x++) if (data[(y * 48 + x) * 4 + 3]) { topPad = y; break }
          im.topPad = topPad
        } catch (_) { im.topPad = 0 }
        mobImgs[ty.id] = im
      }
      im.onerror = () => { mobImgs[ty.id] = null }
      im.src = `./img/monsters/${ty.id}.png`
    }
    const img = mobImgs[ty.id]
    let barY = py - 32, nameY = py - 35
    o.animated = !!sheet
    if (sheet) {
      drawMobSheet(ctx, o, sheet, performance.now())
      barY = py - sheet.height
      nameY = barY - 3
    } else if (img) {
      const floatY = Math.round(Math.sin(performance.now() / 1000 * 2.5 + o.i * 1.7) * 1.5)
      const scale = MOB_SCALE * size
      const drawY = py + 8 - 46 * scale + floatY
      ctx.save(); ctx.imageSmoothingEnabled = false
      if (o.skillFlash && !townNpcMotion.matches && R.skillV2()) {
        const elapsed = performance.now() - o.flashAt
        if (elapsed >= 120) o.skillFlash = false
        else if (elapsed >= 0) ctx.filter = 'brightness(' + (1 + 5 * (1 - elapsed/120)) + ')'
      }
      ctx.drawImage(img, px - 24 * scale, drawY, 48 * scale, 48 * scale)
      ctx.restore()
      barY = drawY + img.topPad * scale - 8
      nameY = barY - 3
    } else { ctx.font = `${28 * size}px serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic'; ctx.fillStyle = '#fff'; ctx.fillText(ty.icon, px, py + 4) }
    const w = 34, r = Math.max(0, Math.min(1, o.hp / ty.hp))
    if (o.roFx) roDrawStatus(ctx, o, px, nameY - 36)
    townHealth(ctx, px, barY, w, 5, r, o.st === 1 ? '#e0533d' : '#5cc26a')
    // 關閉名牌仍保留血條；BOSS 與秘境守衛（有 base）的名牌照常。
    if (ty.boss || ty.base || gameSetting('gfx.nameplates') !== false) tagDraw(ctx, tagImage(ty.name, ty.base || isTarget ? 'target' : 'mob', 10, 10, 14), px, nameY - 5)
  }



// 洞府素材整批就緒才切換，避免半張地圖缺圖。
let caveArt, caveEditor, caveRetry = 0, caveButton
let dummyImage, dummyLoading = false
function caveDummyHeight() { return dummyImage?.naturalHeight || 48 }
function caveDrawDummy(ctx, x, y, targeted, flashAt) {
  if (!dummyLoading) {
    dummyLoading = true
    const img = new Image()
    const root = '/hd2d/art/cave/'
    img.onload = () => { dummyImage = img }
    img.onerror = () => {
      img.onerror = null
      img.src = root + 'obj-scarecrow.png'
    }
    img.src = root + 'obj-dummy.png'
  }
  ctx.save()
  ctx.translate(x*TS, (y+.5)*TS)
  ctx.lineWidth = 2
  if (targeted) {
    ctx.strokeStyle = '#ffe278'
    ctx.beginPath()
    ctx.ellipse(0,-4,17,7,0,0,7)
    ctx.stroke()
  }
  const elapsed = performance.now() - flashAt
  if (!townNpcMotion.matches && elapsed >= 0 && elapsed < 120) ctx.filter = 'brightness(2)'
  const h = caveDummyHeight()
  if (dummyImage) ctx.drawImage(dummyImage,-dummyImage.naturalWidth/2,-h)
  else {
    ctx.fillStyle = '#804422'
    ctx.fillRect(-7,-h,14,h)
    ctx.fillStyle = '#ce9652'
    ctx.fillRect(-5,-h,6,h-3)
    ctx.fillRect(-15,-32,30,6)
  }
  ctx.filter = 'none'
  ctx.font = 'bold 13px sans-serif'
  ctx.textAlign = 'center'
  ctx.strokeStyle = '#321e10'
  ctx.fillStyle = targeted ? '#ffe278' : '#fff'
  ctx.strokeText('木樁',0,-h-4)
  ctx.fillText('木樁',0,-h-4)
  ctx.restore()
}
async function loadCaveArt() {
  caveRetry = Infinity
  const root = '/hd2d/art/cave/'
  async function picture(file) {
    const img = new Image()
    img.src = root + file
    await img.decode()
    return img
  }
  try {
    const manifest = await (await fetch(root + 'objects.json')).json()
    const entries = await Promise.all(Object.entries(manifest.objects).map(async ([id, o]) =>
      [id, await picture(o.file).catch(() => null)]))
    caveArt = { ground: await picture(manifest.ground), images: Object.fromEntries(entries) }
  } catch {
    caveRetry = Date.now() + 15000
  }
}
function caveArtReady(m) {
  const here = m.id === 'cave' && Array.isArray(m.caveLayout)
  if (here && Date.now() >= caveRetry) loadCaveArt()
  const ready = !!(here && caveArt && R.CAVE_OBJ && m.caveLayout.every(o => R.CAVE_OBJ[o.t]))
  if (ready && !caveButton) {
    caveButton = document.createElement('button')
    // 外觀與位置見 phone.css 的 #caveEditBtn（暖木按鈕，放在右側功能列／小地圖左邊）
    caveButton.id = 'caveEditBtn'
    caveButton.type = 'button'
    caveButton.textContent = '🛠 佈置洞府'
    caveButton.onclick = caveEditStart
  }
  if (caveButton) {
    if (ready && caveButton.parentNode !== town.wrap) town.wrap.append(caveButton)
    caveButton.style.display = ready ? '' : 'none'
  }
  return ready
}
function caveRect(o) {
  const img = caveArt.images[o.t], { w, h } = R.CAVE_OBJ[o.t]
  return [(o.x + w / 2) * TS - img.naturalWidth / 2, (o.y + h) * TS - img.naturalHeight]
}
function caveBase(ctx, layout) {
  ctx.drawImage(caveArt.ground, 0, 0)
  for (const o of layout) if (o.t === 'path' && caveArt.images.path) ctx.drawImage(caveArt.images.path, ...caveRect(o))
}
function caveObjects(ctx, layout, acts) {
  for (const o of layout) if (o.t !== 'path' && caveArt.images[o.t]) {
    acts.push({ y: o.y + R.CAVE_OBJ[o.t].h, f: () => ctx.drawImage(caveArt.images[o.t], ...caveRect(o)) })
  }
}

// 每次重連後將新地圖套用到目前洞府，保留未指定的座標。
function caveMapHook() {
  const es = net.es
  if (!es || es.__caveMap) return
  es.__caveMap = true
  es.addEventListener('caveMap', e => {
    const { map, x, y } = JSON.parse(e.data)
    if (town.curMap !== 'cave' || map?.id !== 'cave') return
    roReset()
    town.map = map
    town.me.x = x ?? town.me.x
    town.me.y = y ?? town.me.y
    town.near = undefined
    town.lastSent = town.barSig = ''
  })
}
setInterval(caveMapHook, 1000)

function caveEditStart() {
  if (caveEditor) return
  if (!town.map || !caveArtReady(town.map) || !R.caveLayoutCheck || !R.caveEditable) return alert('洞府美術載入中')
  caveMapHook()
  closeTownPanel()
  roReset()
  town.resetStick?.()
  town.keys = {}
  town.pad = {}
  const layout = town.map.caveLayout.map(({ t, x, y }) => ({ t, x, y }))
  let original = JSON.stringify(layout)
  const d = town.map.dummy
  const dummy = d && { t:'dummy', x:Math.floor(d.x), y:Math.floor(d.y) }
  const types = { ...R.CAVE_OBJ, dummy:{ w:1, h:1 } }
  function dummyError() {
    if (!dummy) return ''
    const { x,y } = dummy
    if (!R.caveEditable(x,y)) return '木樁超出可以擺放的範圍。'
    if (layout.some(o => x >= o.x && x < o.x+types[o.t].w && y >= o.y && y < o.y+types[o.t].h)) return '木樁和物件重疊了。'
    if (!R.caveGrid || !R.caveKeepClear) return ''
    const rows = R.caveGrid(layout)
    const queue = [[x,y]], seen = new Set([y*40+x])
    for (const [a,b] of queue) {
      if (R.caveKeepClear(a,b)) return ''
      for (const [i,j] of [[a+1,b],[a-1,b],[a,b+1],[a,b-1]]) {
        const key = j*40+i
        if (seen.has(key) || !R.caveEditable(i,j) || rows[j][i] === 'B') continue
        seen.add(key)
        queue.push([i,j])
      }
    }
    return '木樁被擋住，走不過去。'
  }
  let selected, drag, paving = false, busy = false
  const box = document.createElement('dialog')
  // 外觀見 phone.css 的 #caveEditBox：上方提示、中間地圖（等比縮放）、下方兩排工具列
  box.id = 'caveEditBox'
  box.innerHTML = '<div class="caveEditMsg"></div><section><canvas width="1280" height="896"></canvas></section><div class="caveEditBar"><div class="caveEditRow caveEditOps"></div><div class="caveEditRow caveEditList"></div></div>'
  const msg = box.firstChild, cv = box.querySelector('canvas'), ctx = cv.getContext('2d')
  const opsRow = box.querySelector('.caveEditOps'), listRow = box.querySelector('.caveEditList')
  function button(label, fn, row = opsRow) {
    const b = document.createElement('button')
    b.type = 'button'
    b.textContent = label
    b.onclick = () => { if (!busy && !drag) fn() }
    row.append(b)
    return b
  }
  function close() {
    if (busy) return
    clearInterval(stockTimer)
    box.close()
    box.remove()
    window.removeEventListener('keydown', key, true)
    caveEditor = null
    roReset()
  }
  function key(e) {
    e.stopImmediatePropagation()
    if (e.key === 'Escape') { e.preventDefault(); close() }
  }
  async function save(reset) {
    if (busy) return
    if (reset ? !confirm('確定恢復洞府預設佈置？') : !R.caveLayoutCheck(layout, state.cave && state.cave.deco || {}).ok) return
    busy = true
    const buttons = box.querySelectorAll('button:enabled')
    buttons.forEach(b => { b.disabled = true })
    msg.textContent = '儲存中…'
    msg.classList.remove('bad')
    const wait = ms => new Promise(resolve => setTimeout(resolve, ms))
    async function send(type, data) {
      const response = await act(type, data)
      if (response?.error !== '操作太快') return response
      await wait(300)
      return act(type, data)
    }
    let result = { ok:true }
    try {
      caveMapHook()
      const snapshot = JSON.stringify(layout)
      if (reset || original !== snapshot) {
        result = await send('caveLayout', { layout: reset ? null : layout })
        if (result?.ok && !reset) {
          original = snapshot
          if (dummy) await wait(150)
        }
      }
      // 佈局更新可能讓伺服器自動移動木樁。
      const current = town.map?.dummy
      if (!reset && result?.ok && dummy && (dummy.x+.5 !== current?.x || dummy.y+.5 !== current?.y)) {
        result = await send('caveDummyMove', { x:dummy.x, y:dummy.y })
      }
    }
    catch { result = null }
    busy = false
    buttons.forEach(b => { b.disabled = false })
    if (result?.ok) close()
    else {
      msg.textContent = result?.error || '儲存失敗，請再試一次'
      msg.classList.add('bad')
    }
  }
  const saveBtn = button('儲存', () => save(false))
  saveBtn.className = 'caveEditSave'   // 主要按鈕：金色醒目
  button('取消', close)
  const remove = button('收起', () => {
    if (!types[selected?.t]?.removable || types[selected.t].fac) return
    layout.splice(layout.indexOf(selected), 1)
    selected = null
    paving = false
    paint()
  })
  button('恢復預設', () => save(true))
  const count = t => layout.filter(o => o.t === t).length
  const stock = t => state.cave?.deco?.[t] || 0
  const catalog = []
  for (const [t, def] of Object.entries(types)) {
    if (!def.removable || def.fac || !caveArt.images[t]) continue
    const b = button('', () => {
      if (def.deco && count(t) >= Math.min(stock(t), def.max)) return paint()
      if (t === 'path') paving = !paving
      else {
        paving = false
        selected = { t, x: Math.floor((40 - def.w) / 2), y: Math.floor((28 - def.h) / 2) }
        layout.push(selected)
      }
      paint()
    }, listRow)
    catalog.push({ t, def, b })
  }
  function paint() {
    const check = R.caveLayoutCheck(layout, state.cave && state.cave.deco || {})
    const error = check.error || dummyError()
    saveBtn.disabled = !check.ok || !!error
    remove.disabled = !types[selected?.t]?.removable || !!types[selected?.t]?.fac
    msg.classList.toggle('bad', !!error)   // 錯誤原因改用紅底白字提示
    msg.textContent = error || (paving ? '拖過空地鋪路，再按石板路結束' : '拖曳物件佈置洞府')
    for (const { t, def, b } of catalog) {
      const n = count(t)
      if (def.deco) {
        const owned = stock(t)
        const left = Math.max(0, Math.min(owned, def.max) - n)
        b.hidden = owned <= 0
        b.textContent = def.name + ' ' + left + '/' + owned
        b.disabled = left === 0
      } else {
        b.textContent = def.name + ' ' + n + '/' + def.max
        b.disabled = n >= def.max && !(t === 'path' && paving)
      }
      // 鋪路中或目前選中的物件種類，清單按鈕加上金色外框
      b.classList.toggle('on', t === 'path' ? paving : selected?.t === t)
    }
    caveBase(ctx, layout)
    const acts = []
    caveObjects(ctx, layout, acts)
    if (dummy) acts.push({ y:dummy.y+1, f:() => caveDrawDummy(ctx,dummy.x+.5,dummy.y+.5,selected === dummy) })
    acts.sort((a,b) => a.y - b.y).forEach(a => a.f())
    ctx.strokeStyle = '#ffffff44'
    ctx.fillStyle = '#0009'
    for (let y = 0; y < 28; y++) for (let x = 0; x < 40; x++) {
      if (!R.caveEditable(x,y)) ctx.fillRect(x*TS,y*TS,TS,TS)
      ctx.strokeRect(x*TS,y*TS,TS,TS)
    }
    const objects = dummy ? [...layout,dummy] : layout
    objects.forEach((o,i) => {
      const bad = (o === dummy && !!error) || check.bad?.includes(i) || (!check.ok && selected === o)
      if (!bad && selected !== o) return
      const r = [o.x*TS,o.y*TS,types[o.t].w*TS,types[o.t].h*TS]
      ctx.fillStyle = bad ? '#ff001177' : '#ffdf5533'
      ctx.strokeStyle = bad ? '#ff2535' : '#ffe278'
      ctx.fillRect(...r)
      ctx.lineWidth = 4
      ctx.strokeRect(...r)
      ctx.lineWidth = 1
    })
  }
  function point(e) {
    const r = cv.getBoundingClientRect()
    return { x: (e.clientX-r.left)*40/r.width, y: (e.clientY-r.top)*28/r.height }
  }
  function hit(x,y, sprite = false) {
    if (dummy && x >= dummy.x && x < dummy.x+1 && y < dummy.y+1 &&
        y >= (sprite ? dummy.y+1-caveDummyHeight()/TS : dummy.y)) return dummy
    let best, bottom = -Infinity, overhang, front = -Infinity
    for (const o of layout) {
      const { w,h } = types[o.t]
      const depth = o.t === 'path' ? -1 : o.y+h
      if (depth >= bottom && x >= o.x && x < o.x+w && y >= o.y && y < o.y+h) {
        if (sprite && selected === o) return o
        best = o
        bottom = depth
      }
      if (sprite && caveArt.images[o.t] && depth >= front && x >= o.x && x < o.x+w && y < o.y && y*TS >= caveRect(o)[1]) {
        overhang = o
        front = depth
      }
    }
    return best || overhang
  }
  function pave(x,y) {
    if (x < 0 || y < 0 || x >= 40 || y >= 28 || !R.caveEditable(x,y) || hit(x,y) || count('path') >= types.path.max) return
    selected = { t:'path', x, y }
    layout.push(selected)
  }
  cv.onpointerdown = e => {
    if (busy || drag || e.button !== 0) return
    const { x,y } = point(e)
    selected = hit(x,y,!paving)
    const road = paving && (!selected || selected.t === 'path')
    if (road || selected) {
      cv.setPointerCapture(e.pointerId)
      drag = { id:e.pointerId, road, x, y, dx:x-selected?.x, dy:y-selected?.y }
      if (road) pave(Math.floor(x),Math.floor(y))
      else paving = false
    }
    paint()
  }
  cv.onpointermove = e => {
    if (drag?.id !== e.pointerId) return
    const { x,y } = point(e)
    if (drag.road) {
      // 快速滑動時補齊兩次指標事件之間的格子
      const dx = x-drag.x, dy = y-drag.y
      let col = Math.floor(drag.x), row = Math.floor(drag.y)
      const sx = Math.sign(dx), sy = Math.sign(dy)
      while (Number.isFinite(dx) && Number.isFinite(dy) && (col !== Math.floor(x) || row !== Math.floor(y))) {
        const tx = col === Math.floor(x) ? Infinity : (col + (sx > 0 ? 1 : 0) - drag.x) / dx
        const ty = row === Math.floor(y) ? Infinity : (row + (sy > 0 ? 1 : 0) - drag.y) / dy
        if (tx <= ty) col += sx
        if (ty <= tx) row += sy
        pave(col,row)
      }
      drag.x = x
      drag.y = y
    } else {
      const { w,h } = types[selected.t]
      selected.x = Math.max(0,Math.min(40-w,Math.round(x-drag.dx)))
      selected.y = Math.max(0,Math.min(28-h,Math.round(y-drag.dy)))
    }
    paint()
  }
  cv.onpointerup = e => {
    if (drag?.id !== e.pointerId) return
    cv.onpointermove(e)
    drag = null
  }
  cv.onlostpointercapture = cv.onpointercancel = e => {
    if (drag?.id === e.pointerId) drag = null
  }
  const stockKey = () => JSON.stringify(state.cave?.deco || {})
  let lastStock = stockKey()
  const stockTimer = setInterval(() => {
    if (busy) return
    const next = stockKey()
    if (next === lastStock) return
    lastStock = next
    paint()
  }, 300)
  caveEditor = { close }
  window.addEventListener('keydown', key, true)
  box.oncancel = e => { e.preventDefault(); close() }
  document.body.append(box)
  box.showModal()
  paint()
}
window.caveEditStart = caveEditStart

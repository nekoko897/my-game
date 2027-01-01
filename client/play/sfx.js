// 每種音效的變體數、最短間隔（毫秒）
window.SFX = (() => {
  const specs = {
    swing:[2,100], whip:[1,100], hit:[3,60], skill:[2,60],
    pet:[2,60], kill:[1,150], hurt:[2,250], loot:[1,150]
  }
  const buffers = new Map(), failures = new Map(), voices = new Set()
  let ctx, master, volume

  async function load(key, retries = 0) {
    failures.delete(key) // 載入中不重複請求
    try {
      const response = await fetch('/audio/sfx/' + key + '.wav')
      if (!response.ok) throw new Error()
      buffers.set(key, await ctx.decodeAudioData(await response.arrayBuffer()))
    } catch {
      if (retries < 3) failures.set(key, {after:performance.now()+10000, retries:retries+1})
    }
  }

  function unlock() {
    try {
      if (!ctx) {
        ctx = new (window.AudioContext || window.webkitAudioContext)()
        master = ctx.createGain()
        master.gain.value = .4 // 100% 音量、八種齊播，48 組變體最高峰值 -1.63 dBFS
        const compressor = ctx.createDynamicsCompressor()
        compressor.threshold.value = -12
        compressor.ratio.value = 20
        compressor.attack.value = .002
        volume = ctx.createGain()
        master.connect(compressor)
        compressor.connect(volume)
        volume.connect(ctx.destination)
        for (const [name,[count]] of Object.entries(specs)) {
          for (let i=1;i<=count;i++) load(name+i)
        }
        // iOS 需在手勢事件內啟動無聲音源
        try {
          const silent = ctx.createBufferSource()
          silent.buffer = ctx.createBuffer(1,1,ctx.sampleRate)
          silent.connect(ctx.destination)
          silent.start()
        } catch {}
      }
      if (ctx.state !== 'running') ctx.resume().catch(() => {})
    } catch {}
  }
  for (const event of ['pointerdown','keydown','touchend']) {
    window.addEventListener(event, unlock, {capture:true, passive:true})
  }
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) {
      if (ctx) unlock()
      return
    }
    for (const voice of voices) {
      try { voice.source.stop() } catch {}
    }
    voices.clear()
  })

  function setting(key) {
    try { return window.gameSettings?.get(key) } catch {}
  }

  function play(name, {delay=0, rate=1, gain=1} = {}) {
    try {
      if (ctx?.state !== 'running' || document.hidden || !Object.hasOwn(specs,name)) return false
      const value = setting('audio.sfxVolume')
      const level = Number.isInteger(value) && value >= 0 && value <= 100 ? value : 60
      if (!level || setting('audio.sfxMuted') === true) return false
      const [count,gap] = specs[name]
      const ready = []
      for (let i=1;i<=count;i++) {
        const key = name+i, retry = failures.get(key)
        if (buffers.has(key)) ready.push(buffers.get(key))
        else if (retry && performance.now() >= retry.after) load(key,retry.retries)
      }
      if (!ready.length) return false
      const buffer = ready[Math.floor(Math.random()*ready.length)]
      const start = ctx.currentTime + Math.max(0,delay)/1000
      const speed = rate * (.95 + Math.random()*.1)
      const end = start + buffer.duration/speed
      // 新聲音可能插在已排程的聲音之前，逐一檢查重疊區間的起點。
      for (const v of voices) {
        if (v.name === name && Math.abs(v.start-start)*1000 < gap - 1e-6) return false
      }
      const overlap = [...voices].filter(v => v.start < end && v.end > start)
      if (overlap.length >= 8) {
        for (const t of [start,...overlap.map(v => v.start)]) {
          if (t >= start && overlap.filter(v => v.start <= t && v.end > t).length >= 8) return false
        }
      }
      volume.gain.value = level/100*2
      const source = ctx.createBufferSource(), voiceGain = ctx.createGain()
      source.buffer = buffer
      source.playbackRate.value = speed
      voiceGain.gain.value = gain
      source.connect(voiceGain)
      voiceGain.connect(master)
      const voice = {name,start,end,source}
      source.onended = () => {
        setTimeout(() => voices.delete(voice), Math.max(0,(start-ctx.currentTime)*1000 + gap))
      }
      source.start(start)
      voices.add(voice)
      return true
    } catch { return false }
  }
  return {play}
})()

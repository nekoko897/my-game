;(function(){
'use strict'
const ember=['#fff6ca','#ffb82f','#bf2404','#fff496','#ff6209']
const storm=['#ffffff','#d2bcff','#641fe4','#accfff','#8b47ff']
const blood=['#ffdfb5','#ff3422','#970012','#ff7060','#ff1324']
const jade=['#ffffce','#afff58','#007445','#ffd860','#19ee91']
const soul=['#ecffff','#91eaff','#322bba','#ce9bff','#7332fe']
const skills={
 qyJian:['裁雲劍','長 5 格 × 寬 1.5 格',1050,'青雲劍宗',undefined,[.35,.68]],
 qyGang:['雲鋒繞身','護身震波 · 半徑 2.5 格',1250,'青雲劍宗',undefined,[.55]],
 qyWanjian:['千鋒墜雲','四波劍雨 · 半徑 4 格',2800],
 qyFeixian:['一劍開霄','長 11 格 × 寬 3 格',2100],
 ddZhen:['傾爐焚野','火湖 · 半徑 5 格',2200,'丹鼎谷',['#fffdee','#ff9b18','#cd1c03','#ffda52','#ff4306'],[.4,.54,.68]],
 jgZhang:['覆山佛印','扇形 · 長 6 格 · 120 度',1800,'金剛寺',['#ffffff','#ffe990','#ec8d14','#ffca35','#ff7810'],[.5]],
 ymLun:['冥輪斷生','冥輪 · 半徑 5 格',2050,'幽冥殿',['#ffffff','#cf99ff','#5100ae','#a278ff','#704aff'],[.67]],
 ysLong:['荒龍臨身','周身 · 半徑 5.5 格',2150,'萬獸山莊',['#ffffee','#39ffba','#008666','#ffdf54','#98ce21'],[.72]],
 xtZhao:['雷幕天衣','周身 · 半徑 4.5 格',1900,'玄天道宮',['#ffffff','#adadff','#5424cd','#f8deff','#995aff'],[.5]],
 xtSanhua:['霆輪歸頂','周身 · 半徑 5.5 格',2150,'玄天道宮',['#ffffff','#b5caff','#5414cf','#f7daff','#884aff'],[.65]],
 ddHuan:['鼎開萬春','周身 · 半徑 4.5 格',2100,'丹鼎谷',['#ffffed','#63ffb1','#00885c','#ffe593','#ff9923'],[.5]],
 jgBu:['蓮座千鈞','周身 · 半徑 4.5 格',2000,'金剛寺',['#fffbd1','#ffdf57','#9b4006','#fff697','#ffa817'],[.45]],
 xsHai:['血潮吞岸','長 9 格 × 寬 4 格',2100,'血煞宗',['#970320','#81001c','#330016','#ff4533','#d50013'],[.72]],
 xsGui:['血蓮返生','周身 · 半徑 5.5 格',2100,'血煞宗',['#fff0ca','#ff2635','#800017','#ff8572','#dc1231'],[.48]],
 wdXin:['萬蟲破繭','三波 · 半徑 4 格',2150,'萬毒門',['#ebffcc','#60ff78','#135532','#ce82ff','#6500ca'],[.39,.55,.71]],
 wdBu:['碧蟾毒域','周身毒域 · 半徑 5.5 格',2200,'萬毒門',['#ddffba','#47ff90','#005938','#bc72ff','#751bcf'],[.48]],
 ymYu:['黃泉鬼潮','冥水 · 半徑 4 格',2000,'幽冥殿',['#fffedf','#95edff','#345492','#ffe595','#af651d'],[.32]],
 ysBen:['萬蹄踏荒','三波 · 長 10 格 × 寬 4 格',2100,'萬獸山莊',['#ffffed','#6affbd','#00735b','#ffda79','#b16726'],[.32,.51,.7]],
 wbCai:['寶雨傾盆','五波 · 半徑 4 格',2200,'萬寶商盟',['#fffce4','#ffcb53','#ac4905','#fff395','#ff7c21'],[.32,.435,.55,.665,.78]],
 wbBao:['八寶符樓','周身 · 半徑 5.5 格',2180,'萬寶商盟',['#fffce4','#ffcb53','#ac4905','#fff395','#ff7c21'],[.71]],
 flame:['雙燕離火','單體 · 兩段',1120,'基礎',ember,[.42,.69]],
 wind:['踏葉流風','護體 · 半徑 2.5 格',1100,'基礎',['#ffffff','#afff74','#00845b','#edff90','#44cc61'],[.55]],
 thunder:['野雲驚雷','落雷 · 半徑 3 格',1320,'基礎',['#ffffff','#acdeff','#2535aa','#ecfaff','#539aff'],[.32,.46,.59,.73]],
 water:['寒潭映月','護體 · 半徑 2.5 格',1300,'基礎',undefined,[.48]],
 xtTuna:['引霄納元','回靈 · 半徑 3 格',1150,'玄天道宮',storm,[.62]],
 xtLei:['貫霄雷珠','連鎖 · 三跳',1180,'玄天道宮',storm,[.32,.55,.78]],
 ddHui:['爐火生露','治療',1350,'丹鼎谷',['#ffffff','#75ffce','#009d82','#ffce46','#ff4805'],[.52]],
 ddHuo:['鼎火連珠','三段 · 半徑 1.5 格',1260,'丹鼎谷',ember,[.39,.58,.77]],
 jgShen:['梵音罩','護體 · 2.5 格',1180,'金剛寺',ember,[.35]],
 jgQuan:['撼鐘拳','兩段 · 長 3 格 × 寬 1.5 格',960,'金剛寺',ember,[.35,.65]],
 xsYing:['赤月血鐮','周身 · 半徑 2.2 格',980,'血煞宗',blood,[.5]],
 xsKuang:['沸血祭身','增益 · 2.5 格',1120,'血煞宗',blood,[.45]],
 wdYan:['腐螢毒瘴','瘴地 · 半徑 3 格',1400,'萬毒門',jade,[.39]],
 wdGu:['千足蠱甲','護體 · 2.5 格',1280,'萬毒門',jade,[.6]],
 ymZhua:['勾魂冥鉤','扇形 · 長 3 格 · 90 度',1060,'幽冥殿',soul,[.45]],
 ymShi:['提燈攝魄','回靈 · 3 格',1350,'幽冥殿',soul,[.64]],
 ysYu:['獸契同心','增益 · 2.5 格',1220,'萬獸山莊',jade,[.48]],
 ysHou:['裂谷獸吼','扇形 · 長 5 格 · 90 度',1190,'萬獸山莊',jade,[.32,.5,.68]],
 wbBiao:['疾符飛錢','連鎖 · 三跳',1180,'萬寶商盟',ember,[.32,.55,.78]],
 wbHu:['散財符陣','護體 · 3 格',1270,'萬寶商盟',ember,[.52]]
}
Object.assign(skills,{
 gyXing:['星芒穿林','直線 · 長 5 格 · 寬 1.2 格',1090,'共用',null,[.32,.49,.66]],
 gyFeng:['回風散葉','扇形 · 長 3 格 · 90 度',1180,'共用',null,[.28,.47,.66]],
 gyXi:['溪聲潤脈','自身治療',1300,'共用',null,[.52]],
 gyShi:['石衣覆身','自身護體',1150,'共用',null,[.62]],
 gyDian:['遊絲引電','連鎖 · 三跳',1120,'共用',null,[.28,.49,.7]],
 gySha:['沉沙陷野','圓形 · 半徑 3 格',1380,'共用',null,[.47,.72]],
 gyShuang:['清霜縛足','圓形 · 半徑 2.5 格',1400,'共用',null,[.48,.74]],
 gyHong:['歸鴻斷影','單體 · 三段',1290,'共用',null,[.24,.49,.74]],
 gyHu:['星落平湖','圓形 · 半徑 4.5 格',2100,'共用',null,[.31,.51,.75]],
 gyLai:['萬籟歸寂','周身 · 半徑 4.5 格',1940,'共用',null,[.56,.71,.86]]
})
const secrets={
 qyYue:['回鋒織月','周身 · 半徑 2.5 格',1150,'青雲劍宗',null,[.56]],
 qyCun:['寸芒問心','單體',1560,'青雲劍宗',null,[.5]],
 xtWang:['電網鎖川','地面 · 半徑 3 格',1180,'玄天道宮',null,[.48,.7]],
 xtXian:['驚霄一線','長 8 格 × 寬 2 格',1680,'玄天道宮',null,[.38]],
 ddWu:['暖霧承露','自身治療',1200,'丹鼎谷',null,[.6]],
 ddXian:['赤線牽爐','長 7 格 × 寬 2 格',1780,'丹鼎谷',null,[.42,.53,.64,.75]],
 jgKou:['伏塵三叩','單體 · 三段',1200,'金剛寺',null,[.23,.49,.75]],
 jgLian:['蓮台鎮岳','圓形 · 半徑 3.5 格',1860,'金剛寺',null,[.48]],
 xsSi:['朱絲纏心','單體',1190,'血煞宗',null,[.53]],
 xsYu:['緋雨蝕野','地面 · 半徑 4 格',1880,'血煞宗',null,[.32,.51,.7]],
 wdZhen:['幽針渡影','連鎖 · 三跳',1150,'萬毒門',null,[.28,.49,.7]],
 wdShe:['墨鱗噬脈','單體',1730,'萬毒門',null,[.54]],
 ymDeng:['魂燈護影','自身護體',1190,'幽冥殿',null,[.65]],
 ymQiao:['寒橋渡客','長 9 格 × 寬 2.5 格',1860,'幽冥殿',null,[.6]],
 ysChao:['靈巢守息','自身治療',1190,'萬獸山莊',null,[.55]],
 ysYi:['雙翼逐影','單體 · 二段',1650,'萬獸山莊',null,[.39,.57]],
 wbLv:['金縷縛行','地面 · 半徑 2.5 格',1180,'萬寶商盟',null,[.57]],
 wbJing:['懸鏡照魄','長 8 格 × 寬 2 格',1740,'萬寶商盟',null,[.56]]
}
Object.assign(skills,secrets)
const ids=Object.keys(skills)
const clamp=x=>Math.max(0,Math.min(1,x)), tau=Math.PI*2
const shapes=[
 {kind:'line',len:5,w:1.5},{kind:'self',r:2.5},{kind:'circle',r:4},{kind:'line',len:11,w:3},
 {kind:'circle',r:5},{kind:'fan',len:6,deg:120},{kind:'circle',r:5},
 ...[5.5,4.5,5.5,4.5].map(r=>({kind:'self',r})),
 {kind:'self',r:4.5},{kind:'line',len:9,w:4},{kind:'self',r:5.5},{kind:'circle',r:4},{kind:'self',r:5.5},
 {kind:'circle',r:4},{kind:'line',len:10,w:4},{kind:'circle',r:4},{kind:'self',r:5.5},
 {kind:'single'},{kind:'self',r:2.5},{kind:'circle',r:3},{kind:'self',r:2.5},
 {kind:'self',r:3},{kind:'chain',r:3},{kind:'self',r:1},{kind:'circle',r:1.5},
 {kind:'self',r:2.5},{kind:'line',len:3,w:1.5},{kind:'self',r:2.2},{kind:'self',r:2.5},
 {kind:'circle',r:3},{kind:'self',r:2.5},{kind:'fan',len:3,deg:90},{kind:'self',r:3},
 {kind:'self',r:2.5},{kind:'fan',len:5,deg:90},{kind:'chain',r:3},{kind:'self',r:3}
]
shapes.push({kind:'line',len:5,w:1.2},{kind:'fan',len:3,deg:90},
 {kind:'self',r:1},{kind:'self',r:1},{kind:'chain',r:3},
 {kind:'circle',r:3},{kind:'circle',r:2.5},{kind:'single'},{kind:'circle',r:4.5},{kind:'self',r:4.5})
shapes.push({kind:'self',r:2.5},{kind:'single'},{kind:'circle',r:3},
 {kind:'line',len:8,w:2},{kind:'self',r:1},{kind:'line',len:7,w:2},
 {kind:'single'},{kind:'circle',r:3.5},{kind:'single'})
shapes.push({kind:'circle',r:4},{kind:'chain',r:3},{kind:'single'},{kind:'self',r:1},
 {kind:'line',len:9,w:2.5},{kind:'self',r:1},{kind:'single'},{kind:'circle',r:2.5},{kind:'line',len:8,w:2})
const cache=new Map(), loaded=new Map()
function image(name){
 const url=api.base.replace(/\/?$/,'/')+name+'.webp'
 if(!cache.has(url)){
   const img=new Image()
   cache.set(url,new Promise((resolve,reject)=>{
     img.onload=()=>resolve(img)
     img.onerror=()=>{cache.delete(url);reject(Error('圖片載入失敗 '+url))}
     img.src=url
   }))
 }
 return cache.get(url)
}
// 進度跟著已載入的繪製函式，切換素材路徑時不會混用。
const primeStates=new WeakMap(), primeQueue=[]
let priming=false
function nextPrimeFrame(){
 return new Promise(resolve=>{
   const timer=setTimeout(()=>{cancelAnimationFrame(frame);resolve()},100)
   const frame=requestAnimationFrame(()=>{clearTimeout(timer);resolve()})
 })
}
async function runPrime({id,paint,assets,state,simple,canRun},canvas){
 const allowed=()=>canRun()&&loaded.get(api.base+'|'+id)===paint
 while(assets.decoded<assets.images.length){
   if(!allowed())return false
   let timer
   try{
     await Promise.race([
       assets.images[assets.decoded].decode(),
       new Promise(resolve=>{timer=setTimeout(resolve,5000)})
     ])
   }catch{}finally{clearTimeout(timer)}
   assets.decoded++
 }
 if(!allowed())return false
 const {shape,hits}=api.info(id)
 const samples=new Set(Array.from({length:96},(_,i)=>i/95))
 for(const hit of hits){samples.add(hit);samples.add(Math.min(1,hit+.02))}
 const times=[...samples].sort((a,b)=>a-b)
 canvas.width=Math.max(640,Math.min(innerWidth,1280))
 canvas.height=Math.max(360,Math.min(innerHeight,720))
 const ctx=canvas.getContext('2d')
 const dx=shape.len?shape.len*48:96
 const mobile=matchMedia('(pointer: coarse)').matches
 const effect=api.create(id,{tile:48,dx,dy:0,simple,mobile,points:[{x:96,y:0},{x:190,y:40},{x:240,y:-60}]})
 const offset=shape.len?dx/2:shape.kind==='circle'?dx:shape.kind==='chain'?120:0
 while(state.step<times.length){
   if(!allowed())return false
   for(let i=0;i<2&&state.step<times.length;i++){
     ctx.clearRect(0,0,canvas.width,canvas.height)
     ctx.save()
     ctx.translate(canvas.width/2-offset,canvas.height/2)
     effect.draw(ctx,times[state.step],'ground')
     effect.draw(ctx,times[state.step],'front')
     ctx.restore()
     state.step++
   }
   await nextPrimeFrame()
 }
 state.done=true
 return true
}
async function drainPrimes(){
 if(priming)return
 priming=true
 let canvas
 while(primeQueue.length){
   const job=primeQueue.shift()
   clearInterval(job.timer)
   try{
     if(job.state.done)job.resolve(true)
     else{
       canvas??=document.createElement('canvas')
       job.resolve(await runPrime(job,canvas))
     }
   }catch{job.resolve(false)}
   finally{if(canvas)canvas.width=canvas.height=0}
 }
 priming=false
}
const api=window.SkillEffects={
 base:new URL('art/',document.currentScript.src).href,
 ids:ids.slice(),
 label:id=>skills[id].slice(0,4),
 has:id=>ids.includes(id),
 ready:id=>loaded.has(api.base+'|'+id),
 info(id){
   const i=ids.indexOf(id)
   if(i<0)return null
   return {dur:skills[id][2],hits:[...(skills[id][5]||[[.27],[.22,.59],[.3,.405,.51,.615],[.24,.55]][i])],shape:{...shapes[i]}}
 },
 async load(id){
   if(!api.has(id))throw Error('未知功法 '+id)
   const key=api.base+'|'+id
   if(loaded.has(key))return
   const i=ids.indexOf(id)
   const pair=await Promise.all([i>=2&&i<4?image('fx2-qingyun-parts'):null,i!==2?image('fx2-big-'+id):null])
   if(!loaded.has(key))loaded.set(key,(secrets[id]||id.startsWith("gy"))?sharedEffect(id,pair[1]):makeEffect(pair[0],id,skills[id][4],pair[1]))
   const paint=loaded.get(key)
   // 兩種畫法共用圖片解碼進度，各自記錄繪製進度。
   if(!primeStates.has(paint))primeStates.set(paint,{
     images:pair.filter(Boolean),decoded:0,
     full:{step:0,done:false},simple:{step:0,done:false}
   })
 },
 async prime(id,canRun=()=>true,{simple=false}={}){
   try{
     const paint=loaded.get(api.base+'|'+id)
     const assets=primeStates.get(paint)
     if(!assets||!api.has(id))return false
     const state=simple?assets.simple:assets.full
     if(state.done)return true
     if(!canRun())return false
     return await new Promise(resolve=>{
       const job={id,paint,assets,state,simple,canRun,resolve}
       // 前一門可能仍在解碼，等待期間也要能取消。
       if(priming)job.timer=setInterval(()=>{
         try{if(canRun())return}catch{}
         clearInterval(job.timer)
         primeQueue.splice(primeQueue.indexOf(job),1)
         resolve(false)
       },50)
       primeQueue.push(job)
       drainPrimes()
     })
   }catch{return false}
 },
 create(id,{tile=48,dx=0,dy=0,simple=false,r,len,w,deg,mobile=false,points}={}){
   const paint=loaded.get(api.base+'|'+id)
   if(!paint)throw Error('功法尚未載入 '+id)
   const shape=api.info(id).shape
   // 連鎖座標與 dx、dy 同為相對施法者的畫布位移。
   const targets=(shape.kind==='chain'&&points?.length?points.slice(0,3):[{x:dx,y:dy}])
     .map(p=>[(p.x??p[0])*48/tile,(p.y??p[1])*48/tile])
   return {draw(ctx,t,layer){
     ctx.save()
     try{
       if(shape.kind==='circle')ctx.translate(dx,dy)
       if(shape.len){
         if(dx<0)ctx.scale(-1,1)
         ctx.rotate(Math.atan2(dy,Math.abs(dx)))
         const reach=(len||shape.len)/shape.len
         ctx.scale(reach,shape.w?(w||shape.w)/shape.w:reach*(deg||shape.deg)/shape.deg)
       }else if(r&&shape.r&&shape.kind!=='chain')ctx.scale(r/shape.r,r/shape.r)
       paint(ctx,tile,clamp(t),layer==='ground',simple,mobile,targets)
     }finally{ctx.restore()}
   }}
 }
}
// 動畫開頭與結尾各放慢一小段，中段維持原速。
function soften(v){
 const x=clamp(v),d=Math.min(x,1-x)
 if(d>=.12)return x
 const k=d/.12,p=d*k*(2-k)
 return x<.5?p:1-p
}
// 閃電每 100 毫秒換一次形狀，前 40 毫秒固定，後 60 毫秒平滑過渡。
function lightning(t,id){
 const phase=t*skills[id][2]/100,index=Math.floor(phase)
 const f=clamp((phase-index-.4)/.6)
 return {index,mix:f*f*(3-2*f)}
}
function sharedEffect(id,main){
 const {sin,cos,PI}=Math
 // 從原畫擷取葉、冰尖與流星，邊緣以漸層淡出。
 function fragment(x,y,w,h){
   const part=document.createElement('canvas')
   part.width=2*w;part.height=2*h
   const g=part.getContext('2d')
   g.scale(w,h)
   g.drawImage(main,x*2.048,y*2.048,w*2.048,h*2.048,0,0,2,2)
   g.globalCompositeOperation='destination-in'
   const fade=g.createRadialGradient(1,1,.48,1,1,1)
   fade.addColorStop(0,'white');fade.addColorStop(1,'transparent')
   g.fillStyle=fade;g.fillRect(0,0,2,2)
   return part
 }
 // 以水平漸層分離原畫，保留光暈。
 function band(left,right,fade){
   const part=document.createElement('canvas')
   part.width=part.height=512
   const g=part.getContext('2d')
   g.drawImage(main,0,0)
   const mask=g.createLinearGradient(0,0,512,0)
   if(left){mask.addColorStop(left,'transparent');mask.addColorStop(left+fade,'white')}
   if(right<1){mask.addColorStop(right-fade,'white');mask.addColorStop(right,'transparent')}
   g.globalCompositeOperation='destination-in';g.fillStyle=mask;g.fillRect(0,0,512,512)
   return part
 }
 const vines=id==='ysChao'?[band(0,.58,.16),band(.42,1,.16)]:null
 const mirror=id==='wbJing'?band(0,.56,.13):null
 const beam=id==='wbJing'?band(.34,1,.15):null
 const bridge=id==='ymQiao'?document.createElement('canvas'):null
 if(bridge){bridge.width=486;bridge.height=220}
 const lamps=id==='ymDeng'?[[74,15],[10,96],[137,96]].map(([x,y])=>fragment(x,y,102,122)):null
 const wings=id==='ysYi'?[fragment(29,0,176,133),fragment(25,117,204,120)]:null
 const ghost=id==='ymQiao'?fragment(54,53,42,58):null
 const leaf=id==='ysChao'?fragment(157,67,33,21):null
 const seals=id==='jgKou'?[66,124,181].map(y=>fragment(48,y-32,154,64)):null
 const chip=id==='gyFeng'?fragment(113,74,35,32):id==='gyXing'?fragment(169,98,36,22):
   id==='gyShuang'?fragment(104,24,42,79):id==='gyHu'?fragment(49,16,63,72):null
 // 以水面下半部鏡射成湖，保留完整落星作為最後一擊。
 const lake=id==='gyHu'?document.createElement('canvas'):null
 if(lake){
   lake.width=lake.height=512
   const g=lake.getContext('2d')
   g.translate(0,256)
   for(let i=0;i<2;i++){
     g.drawImage(main,0,327,512,185,0,0,512,374)
     g.scale(1,-1)
   }
   const fade=g.createRadialGradient(256,0,157,256,0,239)
   fade.addColorStop(0,'white');fade.addColorStop(1,'transparent')
   g.globalCompositeOperation='destination-in';g.fillStyle=fade;g.fillRect(0,-256,512,512)
 }
 const ink=id==='gyLai'?fragment(0,0,250,250):null
 if(ink){
   const g=ink.getContext('2d')
   g.globalCompositeOperation='source-in';g.fillStyle='#090d21';g.fillRect(0,0,2,2)
   g.globalCompositeOperation='destination-out'
   const hole=g.createRadialGradient(1,1,.17,1,1,.42)
   hole.addColorStop(0,'white');hole.addColorStop(1,'transparent')
   g.fillStyle=hole;g.fillRect(0,0,2,2)
 }
 return function(c,grid,t,ground,simple,mobile,targets){
   const n=simple?7:mobile?16:32
   const rise=clamp(t*6),end=clamp((1-t)*5)
   c.scale(grid/48,grid/48)
   c.globalAlpha*=rise*end
   function stamp(x,y,w,h,a=1,angle=0,img=main){
     if(a<=0||!w||!h)return
     c.save();c.translate(x,y);c.rotate(angle);c.globalAlpha*=clamp(a)
     c.drawImage(img,-w/2,-h/2,w,h);c.restore()
   }
   function ring(x,y,r,u,color='#a1faff',aspect=.52){
     if(u<=0||u>=1)return
     c.save();c.translate(x,y);c.scale(1,aspect)
     c.globalAlpha*=sin(PI*u)
     const g=c.createRadialGradient(0,0,0,0,0,r*u)
     g.addColorStop(0,color+'00');g.addColorStop(.84,color+'00')
     g.addColorStop(.96,color+'ab');g.addColorStop(1,color+'00')
     c.fillStyle=g;c.fillRect(-r,-r,2*r,2*r);c.restore()
   }
   function spark(x,y,r,a,color,angle=0,stretch=1){
     if(a<=0)return
     c.save();c.translate(x,y);c.rotate(angle);c.scale(r,r*stretch)
     c.globalAlpha*=clamp(a)
     const g=c.createRadialGradient(0,0,0,0,0,1)
     g.addColorStop(0,'white');g.addColorStop(.33,color);g.addColorStop(1,color+'00')
     c.fillStyle=g;c.fillRect(-1,-1,2,2);c.restore()
   }
   const blue='#91dcff',gold='#ffbd54'
   const [X,Y]=targets[0]
   const violet='#ac72ff',red='#ff3825'
   function arc(x,y,u,v,seed){
     c.save();c.translate(x,y);c.rotate(Math.atan2(v-y,u-x))
     const d=Math.hypot(u-x,v-y)
     c.beginPath();c.moveTo(0,0)
     const {index,mix}=lightning(t,id)
     for(let j=1;j<10;j++){
       const a=j*47.3+seed+index*4
       c.lineTo(d*j/10,6*((1-mix)*sin(a)+mix*sin(a+4))*sin(j*2))
     }
     c.lineTo(d,0);c.lineJoin='round';c.strokeStyle='#883aff75';c.lineWidth=4;c.stroke()
     c.strokeStyle='#efdfff';c.lineWidth=1;c.stroke();c.restore()
   }
   function scatter(x,y,u,r,color,fall=0){
     if(u<=0||u>=1)return
     for(let i=0;i<n;i++){
       const a=i*2.4,d=r*(.6+.38*sin(i*83))*Math.sqrt(u)
       spark(x+d*cos(a),y+d*sin(a)+fall*u*u,2+sin(i),sin(PI*Math.sqrt(u)),color,a+PI/2,2+9*(1-u))
     }
   }
   const green='#57ff99'
   if(id==='xsYu'){
     if(ground){
       for(const b of [.23,.42,.61])ring(0,0,192,(t-b)*2.55,red,1)
       spark(0,0,191,.26*rise,'#ae0026')
       return
     }
     const v=soften((t-.1)*4)
     stamp(0,-260+137*v,450*soften(t*6),390*(.24+.76*v),.83*clamp((.91-t)*4))
     for(let i=0;i<n*3;i++){
       const a=i*2.4,r=182*Math.sqrt((i+.5)/(3*n)),x=r*cos(a),y=r*sin(a)
       const u=(t-.32-i%3*.19-.065*sin(i*81))*5
       if(u<0&&u>-1)spark(x-18*u,y+235*u,1.7,1+u,red,.08,26)
       if(u>=0&&u<1){
         spark(x,y,28*u,1-u,'#c60024',0,.52)
         spark(x+19*u*sin(i),y-43*sin(u*PI),3,1-u,red,sin(i),4)
       }
     }
   }else if(id==='wdZhen'){
     if(ground)return
     let x=0,y=-32
     targets.forEach(([tx,ty],i)=>{
       const dx=tx-x,dy=ty-30-y,u=(t-.09-i*.21)/.19
       if(u>-.5&&u<1.8)for(let j=simple?0:3;j>=0;j--){
         const v=clamp(u-j*.13),a=Math.atan2(dy,dx)
         stamp(x+dx*v-46*cos(a),y+dy*v-46*sin(a),145,99,(j?.23:1)*clamp((u+.5)*3)*clamp(1.8-u),a)
       }
       scatter(tx,ty-30,(u-1)*.7,63,green)
       x=tx;y=ty-30
     })
   }else if(id==='wdShe'){
     const v=clamp(t*3),bite=clamp((t-.41)*7),u=clamp((t-.54)*2.5)
     if(ground){ring(X,Y,123,u,green);return}
     const side=X<0?-1:1
     c.save();c.translate(X,Y-30);c.scale(side,1)
     c.translate(-163+64*bite-42*u,36-105*v+49*bite-32*u)
     c.rotate(-.36*v+.56*bite-.25*u)
     c.scale(.54+.46*v,.16+.84*v)
     // 沿口縫分開上下顎，以下顎根部為軸。
     const jaw=new Path2D()
     jaw.moveTo(51,-22);jaw.lineTo(160,-25);jaw.lineTo(160,57);jaw.lineTo(68,45);jaw.closePath()
     c.save();c.clip(jaw,'evenodd')
     c.translate(52,-21);c.rotate(-.52*clamp((t-.52)*12));stamp(-52,21,300,300);c.restore()
     jaw.rect(-151,-151,302,302);c.clip(jaw,'evenodd')
     stamp(0,0,300,300);c.restore()
     scatter(X,Y-30,u,125,green)
     for(let i=0;i<n;i++)spark(X+96*u*cos(i*7),Y-32+u*(67*sin(i)-46),39,.18*sin(PI*u),green)
   }else if(id==='ymDeng'){
     const v=clamp((t-.34)*2.6)
     if(!ground){
       ring(0,-31,98,v*.94,blue,.69)
       for(let i=0;i<n;i++){
         const a=i*2.4+5*t
         spark(83*cos(a),-31+83*sin(a),2,v*.69,blue,a,9)
       }
       ring(0,-31,104,v*.92,blue,1)
     }
     lamps.forEach((img,i)=>{
       const a=t*5+i*tau/3-PI/2,b=clamp((t-.13*i)*8)
       if((sin(a)<0)!==ground)return
       const x=77*cos(a),y=-35+48*sin(a)
       spark(x,y,39,b*.46,blue)
       stamp(x,y,79*b,96*b,b,.13*sin(a),img)
     })
   }else if(id==='ymQiao'){
     const v=clamp((t-.14)/.46)
     if(ground){
       const g=bridge.getContext('2d'),step=v*9,k=step%1
       const x=27+48*(Math.floor(step)+k*k*(3-2*k))
       g.clearRect(0,0,486,220);g.drawImage(main,0,0,486,220)
       const mask=g.createLinearGradient(x-26,0,x+44,0)
       mask.addColorStop(0,'white');mask.addColorStop(1,'transparent')
       g.globalCompositeOperation='destination-in';g.fillStyle=mask;g.fillRect(0,0,486,220)
       g.globalCompositeOperation='source-over'
       stamp(216,0,486,220,1,0,bridge)
       return
     }
     for(let i=0;i<(simple?2:7);i++){
       const b=clamp((t-.16-i*.031)*2.25)
       stamp(b*432,-21-22*sin(b*PI)+13*sin(i*14),61,86,sin(b*PI),1.17,ghost)
     }
     const u=clamp((t-.59)*2.55)
     scatter(432,-25,u,126,violet)
     for(let i=-3;i<=3;i++)stamp(432+15*i,-94*u,78,172+50*cos(i),sin(PI*u),i*.15,ghost)
   }else if(id==='ysChao'){
     const v=clamp(t*2.5),u=clamp((t-.56)*2.6)
     if(ground)ring(0,0,107,t,green)
     for(const side of [-1,1]){
       c.save();c.translate(0,23);c.rotate(side*(1-v+u)*.38)
       stamp(0,-66*v,273,256*v,ground?.84:.26,0,vines[side>0?1:0])
       c.restore()
     }
     if(!ground)for(let i=0;i<n;i++){
       const a=i*2.4+t*3,b=(i*.731+t)%1,x=(52+47*u)*cos(a),y=-157*b
       if(i%3)spark(x,y,3,sin(PI*b),gold)
       else stamp(x,y,29,17,sin(PI*b),a,leaf)
     }
   }else if(id==='ysYi'){
     if(ground)return
     wings.forEach((img,i)=>{
       const side=i?-1:1,u=t-.39-i*.18
       c.save();c.translate(X,Y-34);c.scale(side,1)
       for(let j=simple?0:2;j>=0;j--){
         const b=u-.032*j,v=clamp(.5+b*2)
         stamp(389*(v-.5)-55,154*(v-.5)-27,289,201,(j?.19:1)*sin(PI*v),.21,img)
       }
       scatter(0,0,u*2.55,139,i?green:gold,38)
       spark(0,0,4,clamp(1-Math.abs(u)*7),gold,-1.13,37)
       c.restore()
     })
   }else if(id==='wbLv'){
     const v=soften(t*2.7),u=soften((t-.42)*4),r=120*v-26*u
     if(ground){ring(0,0,120,t*2,gold,1);return}
     stamp(0,-19*u,r*2.48,r*2.48,v,1.5*v-.69*u)
     for(let i=0;i<n;i++){
       const a=i*2.4+u,d=r*(.74+.24*sin(i*23))
       spark(d*cos(a),d*sin(a)-19*u,1.7,.84,gold,a+PI/2,2+22*(1-v)+8*sin(PI*u))
     }
   }else if(id==='wbJing'){
     if(ground)return
     const v=clamp((t-.32)/.24),u=clamp((t-.56)*2.5),y=-34-7*sin(7*t)
     c.save();c.translate(64,y);c.scale(clamp(t*4),rise)
     stamp(42,0,266,266,1,0,mirror)
     c.restore()
     const h=33+145*v*(1-u)
     if(v)c.drawImage(beam,174,0,338,512,62,y-h/2,354*v,h)
     spark(64,y,28,.64*(1-v),gold)
     scatter(384,y,u,115,gold)
   }else if(id==='qyYue'){
     const u=clamp(t/.58),v=clamp((t-.58)/.42),r=59+61*u+22*v
     if(ground){ring(0,0,135,(t-.32)*1.65,blue,1);return}
     stamp(0,-14,2.78*r,2.78*r,.94,tau*u+.65*v)
     for(let i=0;i<n;i++){
       const a=i*2.4+tau*u,rho=r*(.76+.19*sin(i*19+t*8))
       spark(rho*cos(a),rho*sin(a)-14,2.8,.88,blue,a,2+5*(1-u))
     }
     ring(0,-14,85,clamp((t-.31)*3)*.58+v,blue,1)
   }else if(id==='qyCun'){
     if(ground){
       c.fillStyle='#020a27';c.globalAlpha*=.52*clamp(1-Math.abs(t-.48)*5)
       c.fillRect(-2400,-2400,4800,4800);return
     }
     const u=clamp(t/.29),v=clamp((t-.41)/.12),b=clamp((t-.49)*5)
     const x=X*(.61+.57*v),y=Y*(.61+.57*v)-32,a=Math.atan2(Y,X)
     for(let i=0;i<n;i++){
       const h=i*2.4,r=(1-u)*(94+53*sin(i*12))
       spark(x+r*cos(h),y+r*sin(h),2,1-u,blue,h+PI/2,12)
     }
     spark(x,y,10,1-v,blue,0,1.6)
     const flash=clamp((t-.415)*12)*clamp((.73-t)*5)
     spark(X+67*cos(a),Y-32+67*sin(a),5,flash,blue,a+PI/2,56)
     stamp(x-72*cos(a),y-72*sin(a),245+147*v,304*(.05+.95*v),.32+.68*v,a)
     for(let i=0;i<9;i++)spark(X,Y-32,1.8,flash,blue,a+i*2.4,44+39*sin(i*19))
     scatter(X,Y-32,(t-.48)*2,166,blue,90)
     for(let i=0;i<2;i++)spark(X,Y-32,4,Math.sin(PI*b*.83),blue,a+i*PI/2,39*b)
   }else if(id==='xtWang'){
     const r=144-44*clamp((t-.19)*2)
     if(ground){
       stamp(0,0,316+r*.34,316+r*.34,.93,t*.43)
       ring(0,0,160,1-t*.83,violet,1)
     }else for(let i=0;i<n/2;i++){
       const a=i*2.4+t*.43,d=r*(.53+.43*sin(i*34))
       const x=d*cos(a),y=d*sin(a)
       spark(x,y,7,.8,violet)
       if(sin(t*49+i)>0)arc(x,y,x+19*sin(i*17),y-38,i)
     }
   }else if(id==='xtXian'||id==='ddXian'){
     const fire=id==='ddXian',L=fire?336:384,u=clamp((t-(fire?.04:.31))/(fire?.36:.08))
     const d=L*(fire?u:.55+.45*u),h=fire?32+158*u:9+189*u
     if(ground)return
     stamp(d*.49,-18,d*1.18,h*(1+.055*sin(t*90)),1)
     spark(d/2,-18,2,.95,fire?red:violet,PI/2,d*.29)
     if(fire){
       skills[id][5].forEach((beat,i)=>{
         const v=clamp((t-beat+.05)*4),x=L*(i+.63)/4
         stamp(x,-18-29*v,118*v,80,sin(PI*v),-PI/2)
         for(let j=0;j<n/2;j++)spark(x+29*v*sin(j*9),-18-v*(32+52*cos(j*17)),3,sin(PI*v),gold,j,2)
       })
     }else if(u>.1)for(let i=0;i<n/2;i++){
       const x=26+(d-80)*(i*.618%1),y=-18+(i%2?1:-1)*(33+14*sin(i*7+t*31))*u
       arc(x,-18,x+39,y,i)
       if(i%3===0)arc(x+39,y,x+60,y-13,i+2)
     }
   }else if(id==='ddWu'){
     if(ground){stamp(0,-67*t,156+44*t,99+137*t,.94,.25*sin(t*7));return}
     for(let i=0;i<n;i++){
       const u=clamp((t-i%7*.055)*1.62),a=i*2.4+u*2
       spark(74*(1-u)*cos(a),-44*u-44*sin(PI*u)+22*sin(a)*(1-u),3+i%4,sin(PI*u),gold,a,1.42)
     }
   }else if(id==='jgKou'){
     skills[id][5].forEach((beat,i)=>{
       const v=(t-beat)/.24,u=clamp(1+v),w=150+i*48
       if(ground)ring(X,Y,74+i*12,v,gold)
       else stamp(X,Y-34-137*(1-u*u)-18*clamp(v),w,w*.42,clamp(u*3)*(1-clamp(v)),0,seals[i])
     })
   }else if(id==='jgLian'){
     const u=clamp(t/.48),v=clamp((t-.48)/.52),w=198+97*u+112*(1-(1-v)**5)
     if(ground){
       ring(0,0,183,Math.sqrt(v),gold,1)
       ring(0,0,174,v,gold,1)
     }else{
       stamp(0,-46-158*(1-u*u)+18*v,w,322+47*u-87*v,.91)
       for(let i=0;i<n;i++){
         const a=i*2.4,d=(77+96*v)*(.86+.14*sin(i*7))
         spark(d*cos(a),d*sin(a)-(52+39*sin(i*11))*4*v*(1-v),4+i%5,sin(PI*v),i%2?'#684736':'#ae7439',a+9*v,.67)
       }
     }
   }else if(id==='xsSi'){
     if(ground)return
     const u=soften((t-.2)*2.7),w=246-117*u
     stamp(X,Y-32,w,w,clamp((.76-t)*6),-4*t)
     for(let i=0;i<n;i++){
       const v=clamp((t-.51-i%6*.022)*2.8),a=i*2.4+5*t,r=(81+28*sin(i*17)-63*u)*(1-v)
       spark(X*(1-v)+r*cos(a),Y*(1-v)-34+r*sin(a)-sin(v*PI)*(28+27*sin(i)),3+4*v,1-v**5,red,a+.79,1+9*(1-u))
     }
   }else if(id==='gyXing'||id==='gyFeng'){
     if(ground)return
     const wind=id==='gyFeng',u=clamp((t-.12)/.54),a=wind?(u-.5)*PI/2:0
     const d=wind?88*rise:240*u
     c.save();c.translate(0,-22);c.rotate(a)
     stamp(wind?87*rise:d-66*u,0,wind?190*rise:64*rise+124*u,wind?164:104,clamp((.88-t)*5))
     c.restore()
     for(let i=0;i<n;i++){
       const k=(i*.618)%1,v=clamp((t-.1-k*.52)/.41),b=(k-.5)*PI/2
       const x=wind?(52+102*v)*cos(b):k*240+35*v
       const y=wind?(52+102*v)*sin(b):0
       stamp(x,y-22+(20+34*v)*sin(i*17+v*4),20,6+12*Math.abs(cos(i+v*7)),sin(v*PI),i+v*6,chip)
     }
     if(!wind){
       const v=clamp((t-.64)/.34)
       for(let i=0;i<8;i++)spark(240+v*66*cos(i*PI/4),-22+v*66*sin(i*PI/4),3,sin(PI*v),blue,i*PI/4+PI/2,6+4*cos(i*PI))
       spark(d,-22,5,1-v,blue,0,4+v*6)
     }
   }else if(id==='gyXi'){
     if(ground){
       for(let i=0;i<3;i++)ring(0,0,77,(t-i*.22)*1.8)
       return
     }
     c.save();c.translate(0,-69*t);c.scale(1,.63)
     stamp(0,0,155,155,.94,t*6);c.restore()
     for(let i=0;i<n;i++){
       const u=(t+i*.617)%1
       spark(51*cos(i*13+t*5),-96*u+12*sin(i),3,sin(PI*u),blue,.25,1.6)
     }
   }else if(id==='gyShi'){
     if(ground)return ring(0,0,90,(t-.59)*3,gold)
     for(let i=0;i<10;i++){
       const a=i*tau/10,u=clamp((t-i*.033)/.32),v=(1-u)**2
       c.save();c.translate(44*v*cos(a),-31+v*(43-40*sin(a)))
       c.beginPath();c.moveTo(0,0);c.arc(0,0,120,a-.317,a+.317);c.closePath();c.clip()
       stamp(0,0,144,158,u);c.restore()
     }
   }else if(id==='gyDian'){
     if(ground)return
     let x=0,y=-30
     targets.forEach(([tx,ty],i)=>{
       const u=t-i*.21,dx=tx-x,dy=ty-26-y,v=clamp((u-.09)/.19)
       const len=Math.hypot(dx,dy)*v
       stamp(x+dx*v/2,y+dy*v/2,len*1.61,112+42*sin(t*77+i),clamp((.61-u)*4),Math.atan2(dy,dx))
       spark(x+dx*v,y+dy*v,10,v*clamp((.49-u)*6),blue)
       x=tx;y=ty-26
     })
   }else if(id==='gyHong'){
     if(ground)return
     const [x,y]=targets[0]
     for(let i=0;i<3;i++){
       const u=(t-.24-i*.25)/.34+.5,b=i===1?.55:-.49,d=(u-.5)*363
       if(u>0&&u<1)stamp(x+d*cos(b),y-32+d*sin(b),170+i*46,145+i*40,sin(PI*u),b+.2)
     }
   }else if(id==='gySha'){
     if(ground){
       const d=393*clamp(t*3.6)*(1-.65*clamp((t-.73)*3))
       stamp(0,0,d,d,.92,t*5)
     }else for(let i=0;i<n;i++){
       const u=(t+i*.618)%1,a=i*8+t*4,r=143*(1-u)
       spark(r*cos(a),r*sin(a)-58*sin(PI*u),4+i%9,.52*sin(PI*u),gold)
     }
   }else if(id==='gyShuang'){
     const v=clamp((t-.73)*4)
     if(ground){
       const d=303*soften(t*2.25)
       stamp(0,0,d,d,.84*(1-v),.28*rise)
     }else for(let i=0;i<n;i++){
       const a=i*2.4,r=53+i%5*14+v*49,h=soften((t-.22-i%5*.046)*7)*(49+i%4*10)
       stamp(r*cos(a),r*sin(a)-h*.36-40*sin(v*PI),34,h,1-v,a*.08+v*i,chip)
     }
   }else if(id==='gyHu'){
     const d=610*clamp(t*4)
     if(ground){
       stamp(0,0,d,d,.74,t*.38,lake)
     }
     for(let i=0;i<n;i++){
       const last=i===0,a=i*2.4,r=last?0:62+i%6*25,x=r*cos(a),y=r*sin(a)
       const u=t-(last?.75:i%2?.31:.51)-(last?0:.055*sin(i))
       if(ground)ring(x,y,last?235:71,u*(last?3.7:4.8),gold,.85)
       else if(u<0){
         const size=last?139:44
         stamp(x+u*405,y+u*1310,size,size,clamp((u+.22)*12),.27,chip)
         spark(x+u*405,y+u*1310, size*.056,clamp((u+.22)*12),gold,-.3,4)
       }else{
         const v=clamp(u*4)
         spark(x,y-48*sin(v*PI),4,1-v,blue,sin(a)*.32,6)
         if(last)stamp(0,-59,401,401,1-v*v)
       }
     }
   }else if(id==='gyLai'){
     if(!ground)return
     const u=clamp(t/.43),d=534*(1-u*u)
     stamp(0,0,d,d,.77,-u*3)
     stamp(0,0,d*1.12,d*1.12,1,u*4,ink)
     for(let i=0;i<3;i++){
       const v=clamp((t-.49-i*.15)/.29),w=556*v
       stamp(0,0,w,w,sin(v*PI),v*3,ink)
       ring(0,0,226,v,gold,1)
     }
   }
 }
}
// 青雲劍宗特效開始。傳入畫布、圖集及招式，回傳可分層繪製的函式。
function makeEffect(atlas,id,palette=['#ffffff','#48faff','#5021cb','#ffe6a0','#ff862e'],main){
 let c
 const row=ids.indexOf(id),guard=row===1,rain=row===2,big=row===3
 const [white,cyan,violet,gold,orange]=palette
 const {cos,sin,PI}=Math
 // 保留劍身原色，讓半透明光緣帶有宗門配色。
 const light=document.createElement('canvas')
 if(atlas){
 light.width=2048;light.height=1024
 const ink=light.getContext('2d')
 ink.drawImage(atlas,0,0,2048,1024)
 ink.globalCompositeOperation='source-atop'
 for(let n=1;n<8;n++){
   const x=n%4*512,y=(n>>2)*512
   const tint=ink.createLinearGradient(x,y,x+512,y+(n===4?0:512))
   tint.addColorStop(0,n===5?gold:cyan)
   tint.addColorStop(.55,n===5?gold:n===4?cyan:violet)
   tint.addColorStop(1,n===4?gold:cyan)
   ink.fillStyle=tint;ink.globalAlpha=n===5?.72:.48
   ink.fillRect(x,y,512,512)
 }
 }
 const wings=big&&Array.from({length:8},(_,n)=>n&&texture(256,g=>{
   for(const alpha of [1,n===7?.5:.65]){
     g.globalAlpha=alpha
     g.drawImage(light,n%4*512,(n>>2)*512,512,512,-128,-128,256,256)
     g.globalCompositeOperation='lighter'
   }
 }))
 function tile(n,x,y,w,h,a=1,angle=0){
   if(a<=0||!w||!h)return
   c.save();c.translate(x,y);c.rotate(angle);c.globalAlpha*=clamp(a)
   const paint=()=>c.drawImage(light,n%4*512,(n>>2)*512,512,512,-w/2,-h/2,w,h)
   if(n)c.globalAlpha*=[1,.84,.85,.76,.84,.83,.83,.69][n]
   if(big)c.drawImage(wings[n],-w/2,-h/2,w,h)
   else paint()
   if(!big&&n!==0){
     c.globalCompositeOperation='lighter';c.globalAlpha*=n===7?.5:.65
     paint()
   }
   c.restore()
 }
 function halo(x,y,w,h,a,warm=false){
   if(a<=0||!w)return
   c.save();c.translate(x,y);c.scale(w,h);c.globalAlpha*=clamp(a)
   const g=c.createRadialGradient(0,0,0,0,0,1)
   g.addColorStop(0,white);g.addColorStop(.25,warm?gold:cyan)
   g.addColorStop(.67,(warm?orange:violet)+'77');g.addColorStop(1,violet+'00')
   c.fillStyle=g;c.fillRect(-1,-1,2,2);c.restore()
 }
 function seal(x,y,size,aspect,angle,a,detail){
   c.save();c.translate(x,y);c.scale(1,aspect)
   tile(1,0,0,size,size,a,angle)
   if(detail)tile(1,0,0,size*.69,size*.69,a,-angle*1.6)
   c.restore()
 }
 function pillar(x,y,w,h,a){tile(6,x,y-h*.42,w,h,a)}
 function wave(x,y,size,u,aspect=.58){
   if(u<0||u>=1)return
   const d=size*(1-.84*(1-u)**3)
   tile(3,x,y,d,d*aspect,1-u*u)
 }
 function crack(x,y,d,u){
   if(u<0||u>=1)return
   d*=clamp(.38+u*5)
   tile(5,x,y,d,d*.74,1-u*u)
 }
 function blade(x,y,h,angle,a){
   c.save();c.translate(x,y);c.rotate(angle)
   if(guard){
     c.save();c.globalAlpha*=clamp(a)
     c.beginPath();c.moveTo(0,2);c.lineTo(-7,-h*.72);c.lineTo(0,-h*.94);c.lineTo(7,-h*.72)
     c.fillStyle='#082154';c.fill();c.restore()
   }
   c.save();c.translate(0,-h*.48);c.scale(h*.24,h*.6)
   const rim=c.createRadialGradient(0,0,0,0,0,1)
   rim.addColorStop(0,cyan);rim.addColorStop(.45,violet+'94');rim.addColorStop(1,cyan+'00')
   c.globalAlpha*=clamp(a)*.8;c.fillStyle=rim;c.fillRect(-1,-1,2,2)
   c.globalCompositeOperation='lighter';c.globalAlpha*=.6;c.fillRect(-1,-1,2,2);c.restore()
   tile(0,0,-h*.47,h*(guard?1.42:1.09),h*1.1,a);c.restore()
 }
 function orbit(t,count,radius,back,detail){
   const shot=clamp((t-.57)/.37),r=radius+41+64*shot
   for(let i=0;i<count;i++){
     const a=Math.min(t,.57)*tau*1.5+i*tau/count,z=sin(a)
     if((z<0)!==back)continue
     const x=r*cos(a),y=-30+r*.74*z
     if(detail&&shot<1)ribbon(u=>[r*cos(a+u-1),-30+r*.74*sin(a+u-1)],3,cyan)
     blade(x,y,82,Math.atan2(.74*z,cos(a))-PI/2,1-shot**5)
   }
 }
 function shower(t,count,radius,ground,detail){
   for(let i=0;i<count;i++){
     const u=(t-.13-i%4*.105-.062*(i*37%59)/59)/.143
     if(u<0||u>1.85)continue
     const a=i*2.4,r=radius*Math.sqrt((i+.5)/count),x=r*cos(a),y=r*sin(a)
     if(ground){
       if(u>=1){
         crack(x,y,104,(u-1)/.85)
         if(detail)wave(x,y,85,(u-1)/.8)
       }
       continue
     }
     const h=(1-Math.min(1,u)**2)*(y+211)
     if(detail&&u<1)tile(6,x+.19*h+19,y-h-100,30,218,.48*clamp((211+y-h)/95),.19)
     blade(x+.19*h,y-h,55+i%3*18,.19,clamp((1.85-u)*2)*clamp(u*5))
     if(u>=1&&detail){
       c.save();c.globalAlpha*=clamp(1-(u-1)*2)
       c.drawImage(sparks[7],x-20,y-20,40,40);c.restore()
     }
   }
 }
 // 沿曲線法向展開，兩端收尖。
 function ribbon(path,width,color){
   const left=[],right=[]
   let p=path(0)
   for(let i=0;i<=32;i++){
     const u=i/32,q=path(u+1/32),[x,y]=path(u)
     const a=Math.atan2(q[1]-p[1],q[0]-p[0]),w=width*sin(PI*u)*(.25+u)
     left.push([x-w*sin(a),y+w*cos(a)]);right.push([x+w*sin(a),y-w*cos(a)])
     p=[x,y]
   }
   const g=c.createLinearGradient(...left[0],...left[32])
   g.addColorStop(0,color+'00');g.addColorStop(.52,color);g.addColorStop(.9,white)
   c.beginPath()
   for(const p of left.concat(right.reverse()))c.lineTo(...p)
   c.fillStyle=g;c.fill()
 }
 const sparks=[white,cyan,gold].flatMap(color=>[0,1,2].map(kind=>{
   const sprite=document.createElement('canvas')
   sprite.width=sprite.height=40
   const g=sprite.getContext('2d'),light=g.createRadialGradient(20,20,0,20,20,20)
   light.addColorStop(0,white);light.addColorStop(.27,color+'bb');light.addColorStop(1,color+'00')
   g.fillStyle=light;g.fillRect(0,0,40,40)
   if(kind){
     g.translate(20,20);g.beginPath()
     for(let i=0;i<4;i++){
       g.lineTo(0,-19)
       if(kind===1)g.quadraticCurveTo(1,-1,19,0)
       else g.lineTo(6,0)
       g.rotate(kind===1?PI/2:PI)
     }
     g.fillStyle=color;g.fill()
   }
   return sprite
 }))
 function pierce(d,w,t,detail){
   const burst=(t-.55)/.42
   if(burst>=0){
     wave(528,0,398,burst,.88)
     tile(2,528,0,258,258,1-burst**2)
   }
   const tail=d-185
   tile(4,tail-71,0,350,w*1.57,.94)
   if(detail)for(const sign of [-1,1]){
     for(let i=0;i<5;i++){
       const k=(i+t*6)%5
       ribbon(u=>[tail-105-(1-u)*(145+k*29),sign*(15+(1-u)*(37+k*14)+10*sin(5*u+t*24+i))],5-i*.7, i===0?gold:cyan)
     }
     ribbon(u=>[d+10-78*(1-u)**2,sign*69*(1-u)],5,cyan)
   }
   const wrap=sign=>ribbon(u=>[tail-175+u*356,sign*48*sin(u*7-t*12)*sin(PI*u)],3,sign>0?gold:cyan)
   if(detail)wrap(-1)
   const size=354*(.68+.32*clamp(t*5))
   c.drawImage(main,d-size*.9,-size*.5,size,size)
   if(detail)wrap(1)
   c.drawImage(sparks[7],d-22,-22,44,44)
 }
 function motes(t,count,d,L,R){
   c.save();c.globalCompositeOperation='lighter'
   for(let i=0;i<count;i++){
     const a=i*2.4,v=(i*37%127)/127,u=(v+t*(1+i%5*.36))%1
     let x,y
     if(t<.2){
       const r=(1-t*5)*(65+v*162)
       x=r*cos(a)-(big?200*v:0);y=r*sin(a)-28
     }else if(rain&&t>.54){
       const k=t-.54,r=520*k*(.5+v)
       x=r*cos(a);y=r*sin(a)-k*160
       if(t>.647&&i%2){x=sin(a)*(14+k*85);y=-v*280-(t-.647)*330}
     }else if(big&&t>.55){
       x=L*v+18*sin(a+t*9);y=sin(a)*57+(t-.55)*(100+i%7*23)-70
     }else{
       const r=(guard||rain?R:90)*u
       x=(guard||rain?0:d)+r*cos(a);y=r*sin(a)-30
     }
     const size=(guard?.51:1)*(7+14*(i*.371%1))
     c.globalAlpha=clamp(t*8)*clamp((1-t)*4)*sin(PI*u)
     c.drawImage(sparks[i%9],x-size/2,y-size/2,size,size)
   }
   c.restore()
 }
 // 主圖以 300 點為座標，分層時保留原畫的光暈。
 const lava=id==='ddZhen'?document.createElement('canvas'):null
 const lake=lava&&document.createElement("canvas")
 if(lava){
   lava.width=lava.height=256
   const g=lava.getContext('2d'),mask=g.createRadialGradient(128,128,24,128,128,128)
   mask.addColorStop(0,'white');mask.addColorStop(1,'transparent')
   g.drawImage(main,68,454,280,258,0,0,256,256)
   g.globalCompositeOperation='destination-in';g.fillStyle=mask;g.fillRect(0,0,256,256)
   lake.width=lake.height=480
   const gnd=lake.getContext('2d'),r=240
   gnd.translate(r,r)
   {
     const g=gnd.createRadialGradient(0,0,0,0,0,r)
     ;['#fff296','#ff8115ee','#da230ad9','#ffbd32','#ff470000'].forEach((v,i)=>g.addColorStop([0,.28,.79,.9,1][i],v))
     gnd.fillStyle=g;gnd.fillRect(-r,-r,2*r,2*r)
     for(let i=0;i<9;i++){
       const a=i*2.4,rho=r*(i? .67:0)
       gnd.save();gnd.translate(rho*cos(a),rho*sin(a));gnd.rotate(a)
       gnd.drawImage(lava,-r*.49,-r*.49,r*.98,r*.98);gnd.restore()
     }
   }
 }
 const dragon=id==='ysLong'?document.createElement('canvas'):null
 if(dragon){
   dragon.width=dragon.height=560
   dragon.getContext('2d').drawImage(main,0,0,560,560)
 }
 const vortex=id==='ymLun'?document.createElement('canvas'):null
 if(vortex){
   vortex.width=vortex.height=384
   const g=vortex.getContext('2d')
   g.drawImage(main,0,0,384,384)
   const mask=g.createRadialGradient(192,192,98,192,192,121)
   mask.addColorStop(0,'white');mask.addColorStop(1,'transparent')
   g.globalCompositeOperation='destination-in';g.fillStyle=mask;g.fillRect(0,0,384,384)
 }

 function texture(size,paint){
   const sheet=document.createElement('canvas')
   sheet.width=sheet.height=size
   const g=sheet.getContext('2d')
   g.translate(size/2,size/2);paint(g)
   return sheet
 }
 const circle=row>=4&&row<=7&&!vortex&&texture(640,g=>{
   const lotus=id==='jgZhang'
   const wash=g.createRadialGradient(0,0,110,0,0,320)
   wash.addColorStop(0,cyan+'00');wash.addColorStop(.72,cyan+'22');wash.addColorStop(1,cyan+'00')
   g.fillStyle=wash;g.fillRect(-320,-320,640,640)
   function glow(w){
     for(const [width,color] of [[w+12,cyan+'12'],[w+5,cyan+'38'],[w,gold],[w*.42,white]]){
       g.lineWidth=width;g.strokeStyle=color;g.stroke()
     }
   }
   for(const [r,w] of [[183,1.6],[198,3],[279,2.6],[298,1]]){
     g.beginPath();g.arc(0,0,r,0,tau);glow(w)
   }
   g.beginPath()
   for(let i=0;i<96;i++){
     g.rotate(tau/96);g.moveTo(0,283);g.lineTo(0,i%4?289:296)
   }
   glow(1.6)
   g.beginPath()
   for(let i=0;i<16;i++){
     g.rotate(tau/16)
     if(lotus){
       g.moveTo(0,199);g.bezierCurveTo(-58,218,-19,249,0,277)
       g.bezierCurveTo(19,249,58,218,0,199)
       g.moveTo(0,211);g.quadraticCurveTo(-20,228,0,254);g.quadraticCurveTo(20,228,0,211)
     }else if(lava){
       g.moveTo(-7,203);g.bezierCurveTo(-52,222,-3,240,-10,274)
       g.bezierCurveTo(21,249,1,235,26,241);g.quadraticCurveTo(33,218,4,203)
       g.quadraticCurveTo(14,224,-6,238);g.quadraticCurveTo(0,216,-7,203)
     }else if(i%2){
       for(const y of [210,232]){g.moveTo(-40,y);g.quadraticCurveTo(0,y+67,40,y)}
     }else{
       g.moveTo(-22,217);g.quadraticCurveTo(0,262,22,217);g.quadraticCurveTo(0,202,-22,217)
       for(let j=-1;j<=1;j++){g.moveTo(j*19,240);g.quadraticCurveTo(j*26-12,251,j*24,269-Math.abs(j)*9);g.lineTo(j*19+5,241)}
     }
   }
   glow(2.4)
 })
 const sound=id==='jgZhang'&&texture(640,g=>{
   const rim=g.createRadialGradient(0,0,215,0,0,317)
   for(const [v,col] of [[0,'#ff890000'],[.68,'#ff980059'],[.78,'#ffe569aa'],[.8,'#fffdda'],[.83,'#ffbc4488'],[1,'#ff930000']])rim.addColorStop(v,col)
   g.fillStyle=rim;g.fillRect(0,-320,320,640)
   const sides=g.createConicGradient(0,0,0)
   for(const v of [0,.09,1/6,5/6,.91,1])sides.addColorStop(v,v===1/6||v===5/6?'transparent':'white')
   g.globalCompositeOperation='destination-in';g.fillStyle=sides;g.fillRect(0,-320,320,640)
 })
 const stream=lava&&texture(768,g=>{
   g.drawImage(main,-384,-384)
   const mask=g.createLinearGradient(-16,-202,-166,-95)
   mask.addColorStop(0,'white');mask.addColorStop(1,'transparent')
   g.globalCompositeOperation='destination-in';g.fillStyle=mask;g.fillRect(-384,-384,768,768)
 })
 const lotus=id==='jgZhang'&&texture(768,g=>{
   g.drawImage(main,-384,-384)
   const mask=g.createRadialGradient(0,19,16,0,19,82)
   mask.addColorStop(0,'white');mask.addColorStop(1,'transparent')
   g.globalCompositeOperation='destination-in';g.fillStyle=mask;g.fillRect(-384,-384,768,768)
 })
 // 只在圖片解碼完成時切一次，邊緣保留半透明光暈。
 const rings=id==='xtSanhua'&&[0,48,72,97,122].map((lo,i)=>texture([246,370,498,626,768][i],g=>{
   g.drawImage(main,-384,-384)
   const hi=[48,72,97,122,212][i]
   const mask=g.createRadialGradient(0,0,lo*2.56,0,0,hi*2.56)
   mask.addColorStop(0,i?'transparent':'white')
   mask.addColorStop(.08,'white');mask.addColorStop(.92,'white');mask.addColorStop(1,'transparent')
   g.globalCompositeOperation='destination-in';g.fillStyle=mask;g.fillRect(-384,-384,768,768)
 }))
 const pot=id==='ddHuan'&&[true,false].map(lid=>texture(384,g=>{
   g.scale(.5,.5)
   g.drawImage(main,-384,-384)
   g.scale(2.56,2.56)
   const mask=g.createLinearGradient(0,-64,6,-39)
   mask.addColorStop(0,'white');mask.addColorStop(1,'transparent')
   g.globalCompositeOperation=lid?'destination-in':'destination-out'
   g.fillStyle=mask;g.fillRect(-150,-150,300,300)
 }))
 const petals=pot&&[gold,'#ff99b8'].map(color=>texture(32,g=>{
   c=g;g.translate(-8,0)
   ribbon(q=>[16*q,4*sin(q*PI)],4,color)
 }))
 const flowers=pot&&[cyan,gold].map(color=>texture(320,g=>{
   g.scale(320/448,320/448)
   c=g
   for(let k=0;k<12;k++){
     g.rotate(tau/12)
     ribbon(q=>[216*(.38+.62*sin(PI*q)),30*sin(tau*q)],3,color)
   }
 }))
 function bolt(t,x,y,X,Y,base,width){
   const {index,mix}=lightning(t,id),seed=base+index
   const bend=a=>(1-mix)*sin(a)+mix*sin(a+1)
   const dx=42*((1-mix)*cos(seed)+mix*cos(seed+1)),dy=52*bend(seed)
   const path=v=>{
     const j=sin(PI*v)*(bend(seed+Math.floor(v*17)*43)*8+bend(seed+v*18)*6)
     return [x+(X-x)*v+j,y+(Y-y)*v+j*.68]
   }
   c.save();c.globalAlpha*=.28;ribbon(path,width*4,violet);c.restore()
   ribbon(path,width,cyan)
   const [a,b]=path(.5)
   ribbon(v=>[a+(X-a+dx)*v+5*sin(v*47),b+(Y-b+dy)*v],width*.54,gold)
 }
 const aureole=id==='jgBu'&&texture(768,g=>{
   g.drawImage(main,-384,-312)
   g.globalCompositeOperation='destination-in'
   const fade=g.createRadialGradient(0,0,156,0,0,247)
   fade.addColorStop(0,'transparent');fade.addColorStop(.55,'white');fade.addColorStop(1,'transparent')
   g.fillStyle=fade;g.fillRect(-384,-384,768,768)
 })
 // 按原畫縮圖座標裁件，遮罩只在首次載入時建立。
 function piece(x,y,w,h,points,soft=0.1){
   const canvas=document.createElement('canvas')
   canvas.width=Math.round(w*2.56);canvas.height=Math.round(h*2.56)
   const g=canvas.getContext('2d')
   g.scale(canvas.width/w,canvas.height/h)
   g.fillStyle='white'
   for(let i=0;i<10;i++){
     g.save();g.translate(w/2,h/2);g.scale(1-i*soft/9,1-i*soft/9)
     g.globalAlpha=1/(10-i);g.beginPath()
     if(points)for(const [a,b] of points)g.lineTo(a-x-w/2,b-y-h/2)
     else g.ellipse(0,0,w/2,h/2,0,0,tau)
     g.fill();g.restore()
   }
   g.globalCompositeOperation='source-in';g.drawImage(main,-x,-y,300,300)
   return canvas
 }
 const parts=id==='wbHu'?[piece(38,38,224,224,null,.05),piece(36,40,44,66,[[56,40],[80,46],[61,106],[36,98]])]:
 id==='ysYu'?[piece(92,89,116,108,null,.16)]:
 id==='wdGu'?[piece(112,50,34,49)]:
 id==='ymShi'?[piece(53,66,31,44)]:
 id==='flame'?[
   piece(22,24,218,182,[[22,206],[22,50],[184,24],[242,124],[182,163],[135,145],[70,206]],.32)
 ]:id==='qyGang'?[piece(125,8,50,122,[[150,8],[166,36],[163,75],[175,92],[162,101],[158,130],[142,130],[138,101],[125,92],[137,75],[134,36]],.17)]:
 id==='wind'?[piece(83,79,32,40,[[83,119],[86,90],[115,79],[109,106]],.35)]:
 id==='ddHuo'?[piece(2,96,160,137,null,.31)]:
 id==='ymYu'?[
   piece(65,78,170,158,null,.34),
   piece(32,155,81,103,[[32,234],[67,180],[92,155],[110,165],[99,193],[113,201],[82,218],[57,258]],.22),
   piece(102,193,52,75,null,.22),piece(171,25,25,57,null,.35)
 ]:id==='wbCai'?[
   piece(53,176,51,40,[[53,189],[79,180],[104,176],[99,202],[85,216],[61,211]],.14),
   piece(135,122,36,42),piece(109,104,29,30),piece(158,62,32,33),
   piece(183,213,41,37),piece(137,199,35,36),piece(40,5,83,114,[[40,65],[57,35],[104,5],[119,10],[70,53],[76,99],[123,119],[66,106]],.35)
 ]:id==='wbBao'?[
   piece(217,57,31,32),piece(31,187,33,32),piece(228,117,45,51),piece(26,116,44,46),
   piece(216,183,50,53),piece(79,140,18,31),piece(107,176,17,39)
 ]:[]
 function stamp(img,x,y,w,angle=0,a=1,stretch=1){
   if(a<=0||!w)return
   const h=Math.abs(w)*img.height/img.width*stretch
   c.save();c.translate(x,y);c.rotate(angle);c.globalAlpha*=clamp(a)
   if(w<0)c.scale(-1,1)
   c.drawImage(img,-Math.abs(w)/2,-h/2,Math.abs(w),h);c.restore()
 }
 function muse(t,ground,detail,mobile,targets){
   const fire=id==='ddZhen',palm=id==='jgZhang',wheel=id==='ymLun'
   const hit=skills[id][5][0],u=t-hit,open=clamp(t*5),burst=clamp(u*4)
   const R=palm?288:wheel||fire?240:264
   function picture(x,y,size,angle=0,a=1,clip,source=main){
     if(a<=0||size<=0)return
     c.save();c.translate(x,y);c.rotate(angle);c.scale(size/300,size/300)
     c.globalAlpha*=clamp(a)
     if(clip){c.beginPath();clip();c.clip()}
     c.drawImage(source,-150,-150,300,300);c.restore()
   }
   function pillar(x,y,w,h,a){
     c.save();c.globalCompositeOperation='lighter'
     halo(x,y-h*.43,w*.53,h*.68,a*.63)
     halo(x,y-h*.37,w*.19,h*.7,a*.83,true)
     halo(x,y-h*.36,w*.055,h*.68,a)
     c.restore()
   }
   function wave(x,y,size,v,aspect){
     if(v<=0||v>=1)return
     const r=size*.5*(1-.84*(1-v)**3)
     c.save();c.translate(x,y);c.scale(1,aspect);c.globalCompositeOperation='lighter'
     c.globalAlpha*=1-v*v
     const edge=c.createRadialGradient(0,0,r*.73,0,0,r)
     edge.addColorStop(0,cyan+'00');edge.addColorStop(.8,cyan+'55')
     edge.addColorStop(.86,gold);edge.addColorStop(1,cyan+'00')
     c.fillStyle=edge;c.fillRect(-r,-r,r*2,r*2);c.restore()
   }
   // 原畫座標以三百格縮圖為準，裁取花瓣、輪緣與蟲翼。
   const rnd=i=>Math.abs(sin(i*78.233+9)*43758.54)%1
   const count=detail?(mobile?28:55):0
   function ring(x,y,r,v,h=.84){
     c.save();c.globalAlpha*=.29;wave(x,y,r*2,v,h);c.restore()
   }
   function spray(x,y,r,v){
     for(let i=0;i<count;i++){
       const f=(v-rnd(i)*.24)*1.34
       if(f<=0||f>=1)continue
       const a=i*2.4,d=r*f*(.5+rnd(i+63)*.6),s=2+rnd(i+120)*6
       halo(x+d*cos(a),y+d*sin(a)*.62-65*sin(PI*f),s,s*1.7,1-f*f,i%3===0)
     }
   }
   if(row>=28){
     const shape=shapes[row],r=48*shape.r,f=clamp((1-t)*3),rise=1-(1-clamp(t*3))**3
     const charge=clamp(t/hit),flash=Math.exp(-Math.abs(u)*16)
     if(ground&&shape.r&&shape.kind!=='chain'){
       halo(0,0,r*rise,r*.74*rise,.35*f)
       ring(0,0,r,u*2.1)
     }
     if(id==='jgShen'){
       if(ground){
         ring(0,0,126,u*2.5)
         spray(0,0,122,u*2)
       }else{
         const y=-52-168*(1-charge**3)+7*flash*sin(u*65)
         picture(0,y,215+15*flash,.03*sin(u*50)*flash,(.87-.55*burst)*f)
         ring(0,-30,124,u*2,1)
       }
     }else if(id==='jgQuan'){
       for(const [i,b] of skills[id][5].entries()){
         const v=t-b,p=clamp(1+v/.27),x=24+100*p*p,y=-34+(i?10:-10)*(1-p)
         if(ground)halo(x,0,68,26,.44*clamp(1-Math.abs(v)*4))
         else{
           picture(x,y,115+60*p+i*15,0,clamp(p*3)*clamp(1-v*5))
           ring(138,y,68,v*3,1)
           ring(138,y,52,(v-.05)*3,1)
           spray(138,y,78,v*3)
         }
       }
     }else if(id==='xsYing'||id==='wdGu'){
       const armor=id==='wdGu',a=tau*soften((t-.08)/.71)+(armor?.5:0)
       const y=armor?-9-37*charge:-24,size=(armor?204-99*burst:253)*rise
       c.save();c.beginPath();c.rect(-180,ground?y-180:y,360,180);c.clip()
       picture(0,y,size,a,armor?1-burst:f)
       c.restore()
       if(armor){
         for(let i=0;i<12;i++){
           const b=a+i*tau/12
           if((sin(b)<0)===ground)stamp(parts[0],cos(b)*(73-48*burst),y+sin(b)*25,25,b+PI/2,burst*f)
         }
       }else if(!ground)spray(0,y,154,(t-.27)*1.48)
     }else if(id==='xsKuang'){
       if(ground){
         c.save();c.scale(1,.64);picture(0,0,283*rise,-3*t,.88);c.restore()
       }else{
         const h=charge**2
         picture(0,-60*h,203*rise,.14*sin(t*10),(.68+.21*sin(35*t))*f)
         for(let i=0;i<count;i++){
           const v=(rnd(i)+t*1.6)%1,x=sin(i*7)*90
           halo(x+9*sin(v*6+i),-v*150*h,3,18,sin(v*PI)*f)
         }
       }
     }else if(id==='wdYan'){
       if(ground)stamp(main,0,0,343*rise,-.2*t,.83,.79)
       else{
         picture(0,-28-16*sin(t*PI),326*rise,.09*sin(8*t),.76*f)
         for(let i=0;i<count;i++){
           const a=i*2.4,d=135*Math.sqrt(rnd(i))*rise,s=1+5*(.5+.5*sin(i+22*t))
           halo(d*cos(a)+11*sin(i+t*7),d*.57*sin(a)-64*t,s,s,1)
         }
       }
     }else if(id==='ymZhua'){
       const p=clamp((t-.14)/.59),a=(p*p*(3-2*p)-.5)*PI/2,d=rise*(1-.64*soften((t-.72)*4))
       if(!ground){
         for(let i=0;i<(detail?9:1);i++){
           c.save();c.globalAlpha*=.55*f*charge
           ribbon(q=>{
             const b=a-q*(.45+rnd(i))*p,l=(109+32*rnd(i))*(d+(1-d)*q)
             return [cos(b)*l,sin(b)*l-27+7*sin(q*6+i)]
           },1+rnd(i),cyan);c.restore()
         }
         picture(77*d*cos(a),77*d*sin(a)-27,181*d,a,f)
       }
     }else if(id==='ymShi'&&!ground){
       const y=-39-65*rise+7*sin(t*9)
       picture(0,y,172*rise,.11*sin(9*t),f)
       halo(0,y,21,35,.48*charge)
       for(let i=0;i<(detail?16:0);i++){
         const v=clamp((t-rnd(i)*.32)*1.65),a=i*2.4+v*1.6,d=145*(1-v*v)
         stamp(parts[0],cos(a)*d,y+(90+sin(a)*73)*(1-v*v),23+9*rnd(i),a,sin(v*PI))
       }
     }else if(id==='ysYu'){
       if(ground){
         c.save();c.scale(1,.76);picture(0,0,291*rise,3.8*rise+t,.9);c.restore()
       }else{
         stamp(parts[0],0,-79*charge,98*rise,0,charge*f)
         spray(0,-25,104,u*2)
       }
     }else if(id==='ysHou'&&!ground){
       picture(76+18*flash,-44,198*rise+27*flash,-.16*(1-charge),f)
       for(const b of skills[id][5]){
         const p=clamp((t-b+.1)*2.7),d=80+160*p
         c.save();c.globalAlpha*=sin(PI*p)
         for(const w of [12,2]){
           c.globalAlpha=clamp(c.globalAlpha*(w===12?.23:4))
           ribbon(q=>[d*cos((q-.5)*PI/2),d*sin((q-.5)*PI/2)-26],w,cyan)
         }
         c.restore()
       }
     }else if(id==='wbBiao'&&!ground){
       targets.forEach(([x,y],i)=>{
         const [X,Y]=targets[i-1]||[0,0],v=t-skills[id][5][i],p=clamp(1+v/.23)
         if(!p||v>.36)return
         const path=q=>[X+(x-X)*q,Y+(y-Y)*q-30-42*sin(PI*q)]
         c.save();c.globalAlpha*=clamp(p*4)*clamp(1-v*3)
         ribbon(q=>path(q*p),3,gold)
         const [cx,cy]=path(p)
         picture(cx,cy,139+16*sin(PI*p),Math.atan2(y-Y,x-X)+tau*p,clamp(1-v*7))
         c.restore()
         ring(x,y-28,53,v*3,1)
         spray(x,y-28,57,v*3)
       })
     }else if(id==='wbHu'){
       if(ground){
         c.save();c.scale(1,.76);stamp(parts[0],0,0,285*rise,t*3,.94);c.restore()
       }
       for(let i=0;i<4;i++){
         if(ground!==(i<2))continue
         const x=(i%2?108:-108)*rise,y=(i<2?-72:72)*rise,h=clamp((t-.15-i*.035)*4)
         pillar(x,y,43,129,h*f*.55)
         stamp(parts[1],x,y-39*h+4*sin(t*13+i),49*rise,.3+sin(i+t*8)*.09,h,.23+.77*h)
       }
     }
     return
   }
   if(row<2||row>=20){
     const beats=skills[id][5],release=clamp((t-.55)/.35)
     const ease=v=>1-(1-clamp(v))**3
     function impact(x,y,r,b){
       const v=(t-b)/.29
       if(v<0||v>=1)return
       if(ground)ring(x,y,r,v,.65)
       else{
         halo(x,y-24,r*.67,r*.52,.76*(1-v)**3,true)
         spray(x,y-18,r,v)
       }
     }
     if(id==='qyJian'){
       beats.forEach((b,i)=>{
         const v=(t-b+.2)/.39
         if(v<0||v>=1)return
         const x=240*clamp(v*1.26),side=i?-1:1
         c.save();c.globalAlpha*=clamp(v*6)*clamp((1-v)*3)
         if(ground)halo(x,0,85,32,.46)
         else{
           c.translate(x,-34);c.scale(1,side)
           if(detail)ribbon(k=>[-x*(1-k),24*sin(PI*k)-10],5,cyan)
           stamp(main,0,0,187+48*sin(PI*v),-1.25+v*1.45)
         }
         c.restore()
       })
     }else if(guard||id==='wind'){
       const spin=8*t-3*t*t,rad=120*ease(t*4)
       if(ground)ring(0,0,142,release)
       if(!ground)stamp(main,0,-37,rad*(2.2+release*.65),spin,1-clamp(release*2.5))
       const n=guard?6:detail?(mobile?13:26):0
       for(let i=0;i<n;i++){
         const a=spin+i*tau/n+(guard?0:rnd(i)*.5)
         const d=guard?rad*.56+release*115:rad*(.58+.39*rnd(i))+release*(55+75*rnd(i+9))
         const x=d*sin(a),y=-37-d*cos(a)*(guard?1:.78)
         if(ground!==(y<-42))continue
         stamp(parts[0],x,y,guard?47:10+14*rnd(i+7),guard?a:a+t*11,
           (guard?clamp(release*5):open)*(1-release**3))
       }
     }else if(id==='water'){
       if(ground){
         stamp(main,0,4,310*ease(t*4),.035*sin(t*10),1,.95)
         for(let i=0;i<4;i++)ring(0,12,147,(t-i*.15)*1.85,.56)
       }else for(let i=0;i<count;i++){
         const v=(t-rnd(i)*.54)*2,a=i*2.4
         if(v>0&&v<1)halo(108*cos(a)+7*sin(v*6),40*sin(a)-v*(64+95*rnd(i+4)),4,7,sin(v*PI))
       }
     }else if(id==='xtTuna'){
       const v=clamp(t/.62),r=150*(1-v**3)
       if(ground)ring(0,0,156,u*2.8)
       else{
         stamp(main,0,-34,2.55*r,-7*v,.88)
         if(detail&&r>4)for(let i=0;i<7;i++){
           const a=i*2.4-t*4
           bolt(t,r*cos(a),r*sin(a)-34,0,-34,i,.95)
         }
         halo(0,-34,24,24,clamp(1-Math.abs(u)*6))
       }
     }else if(id==='ddHui'){
       if(ground)ring(0,0,85,u*2.3)
       else{
         const y=-119-25*sin(t*PI)
         stamp(main,0,y,193*ease(t*5),.045*sin(t*11),clamp((.95-t)*4))
         for(let i=0;i<count;i++){
           const v=(t-rnd(i)*.25)/.38,a=i*2.4+v*3
           if(v>0&&v<1)halo(119*(1-v)*cos(a),y+24+79*(1-v)*sin(a),8,11,sin(v*PI),true)
           const f=(u+.09-rnd(i+13)*.22)*2.65
           if(f>0&&f<1)halo(48*sin(i*9)*sin(f*2),y+25+114*f*f,5,10,sin(f*PI))
         }
       }
     }else if(id==='thunder'){
       if(!ground)stamp(main,0,-149+56*ease(t*3),355*ease(t*5),.04*sin(t*12),clamp((.94-t)*5))
       beats.forEach((b,i)=>{
         const x=[-98,44,104,-18][i],y=[-27,75,-40,0][i]
         impact(x,y,77,b)
         if(!ground&&Math.abs(t-b)<.09){
           c.save();c.globalAlpha*=1-Math.abs(t-b)/.09
           for(let j=0;j<(detail?3:1);j++)bolt(t,x*.55,-114,x+j*23,y-16,i*7+j,j?1:3)
           c.restore()
         }
       })
     }else{
       const chain=id==='xtLei',bird=id==='flame'
       const [dx,dy]=targets[0]
       beats.forEach((b,i)=>{
         if(chain&&!targets[i])return
         const [X,Y]=chain?targets[i]:bird?[dx,dy]:[[0,-18],[-29,15],[28,13]][i]
         impact(X,Y,bird?99:72,b)
         const span=chain?(i?.23:.32):bird?.44:.39
         const v=(t-b+span)/span
         if(ground||v<=0||v>1.5)return
         const [sx,sy]=chain?(i?targets[i-1]:[0,0]):bird?[0,-55-i*94]:[-dx,-dy]
         const f=clamp(v),x=sx+(X-sx)*f
         const y=sy+(Y-sy)*f-32-(bird?(i?-15:95):chain?44:112+i*16)*sin(PI*f)
         const angle=Math.atan2(Y-sy-(bird?(i?-15:95):chain?44:112+i*16)*PI*cos(PI*f),X-sx)
         c.save();c.globalAlpha*=clamp(v*5)*clamp((1.5-v)*2)
         if(chain&&detail)bolt(t,sx,sy-32,x,y,i,2)
         if(!chain&&detail&&v<1){
           c.save();c.globalAlpha*=.48
           ribbon(k=>{
             const q=f*(.32+.68*k)
             return [sx+(X-sx)*q,sy+(Y-sy)*q-32-(bird?(i?-15:95):112+i*16)*sin(PI*q)]
           },2,orange)
           c.restore()
         }
         c.translate(x,y);c.rotate(angle)
         const size=(bird?202:chain?211:120)*(1-.5*clamp((v-1)*3))
         stamp(chain?main:parts[0],-size*(bird?.33:chain?.17:.21),bird?-7:0,size)
         c.restore()
       })
     }
     return
   }
   if(id==='ymYu'){
     const size=510*soften(t*4.2)*(1-.42*soften((t-.8)*5))
     if(ground){
       c.save();c.scale(1,.71)
       picture(0,0,size,-t*2,.87)
       stamp(parts[0],0,0,size*.57,t*7,.95)
       c.restore()
       ring(0,0,220,u*2,.7)
     }else{
       for(let i=0;i<(detail?13:5);i++){
         const v=(t-.13-.37*rnd(i))/.46
         if(v<=0||v>=1)continue
         const a=i*2.4+t*.38,d=72+94*rnd(i+6),x=d*cos(a),y=d*sin(a)*.67
         const lift=sin(PI*v)**.65,grip=clamp((v-.43)*6),w=(70+42*rnd(i+21))*(i%3?1:.68)
         halo(x,y,46,9,lift*.35)
         c.save();c.beginPath();c.rect(x-130,y-230,260,234);c.clip()
         stamp(parts[i%3?1:2],x,y+w*(.64-1.22*lift),Math.sign(-x)*w*(1-.34*grip),Math.sign(x)*(.46-.65*grip),lift,1+.36*grip)
         c.restore()
       }
       for(let i=0;i<count*.55;i++){
         const v=(t*1.8+rnd(i))%1,x=sin(i*24)*153+12*sin(9*v+i),y=78*cos(i*5)-184*v
         stamp(parts[3],x,y,12+19*rnd(i+2),sin(i+v*8)*.26,sin(PI*v)*open)
       }
     }
     return
   }
   if(id==='ysBen'){
     for(let i=0;i<3;i++){
       const v=t-skills[id][5][i],x=240+1300*v,y=[-49,44,0][i],stride=t*74+i*4
       const a=clamp((x+202)/154)*clamp((584-x)/112),w=[292,249,355][i]
       if(ground){
         for(let j=0;j<(detail?10:4);j++){
           const X=(j+.5)*(detail?48:120),Y=y+sin(j*7+i)*33,f=(x+72-X)/240
           if(f<=0||f>=1)continue
           halo(X-42*f,Y-23*f,62*f+14,38*f,.55*(1-f),true)
           for(let k=-1;k<=1;k++){
             c.save();c.globalAlpha*=1-f
             ribbon(q=>[X+q*(k*44+7*sin(11*q+i)),Y+q*(k?27:-32)+3*sin(q*15)],1.2,gold)
             c.restore()
           }
         }
         spray(474,y,116,(x-408)/221)
       }
       if(!a||ground!==(i===0))continue
       c.save();c.globalAlpha*=a
       if(detail)for(let j=0;j<5;j++)ribbon(q=>[x-260+q*263,y-23-j*13+10*sin(q*7+stride*.26+j)],1+j*.29,j%2?gold:cyan)
       picture(x,y-w*.24-12*Math.abs(sin(stride)),w,.058*cos(stride),i===0?1:.89)
       c.restore()
     }
     return
   }
   if(id==='wbCai'){
     const sky=open*clamp((.83-t)*6)
     if(!ground&&sky){
       halo(0,-265,220*open,66,sky*.75)
       c.save();c.translate(0,-265);c.scale(open,.38*open)
       for(let i=0;i<6;i++){
         const a=i*tau/6+t*5
         stamp(parts[6],117*cos(a),117*sin(a),137,a+PI,sky)
       }
       c.restore()
     }
     for(let i=0;i<5;i++)for(let j=(detail?8:3);j>=0;j--){
       const last=i===4&&!j,k=i*9+j,v=t-skills[id][5][i]-(j?rnd(k)*.045-(i===4?.067:0):0)
       if(v<-.21||v>.19)continue
       const d=last?0:174*Math.sqrt(rnd(k+73)),x=d*cos(k*2.4),y=d*sin(k*2.4)*.84
       const f=clamp(v/.19),p=clamp(1+v/.21),w=last?130:32+24*rnd(k+31)
       const n=last?0:k%6,col=[gold,'#5affa1','#ffeacd','#ff3040',cyan,'#519aff'][n]
       if(ground){
         ring(x,y,w*1.47,f,.54)
         continue
       }
       const X=x*(.45+.55*p)+sin(k)*f*25,Y=-265+(y+265-w*.28)*p*p-46*Math.abs(sin(f*PI*1.5))*(1-f)
       if(v<0&&detail)ribbon(q=>[X-x*.28*(1-q),Y-(1-q)*128*p],w*.067,col)
       if(v>=0&&detail)for(let h=0;h<5;h++){
         const a=h*2.4+k
         ribbon(q=>[x+w*cos(a)*(q+f)*f,y-w*f*(q+f)*(1+sin(a)*.86)],3*(1-f),col)
       }
       stamp(parts[n],X,Y,w, last?-.23:k+v*9,clamp(p*5)*(1-f*f))
     }
     return
   }
   if(id==='wbBao'){
     if(ground){
       halo(0,0,257*soften(open),89,open*.65)
       // 依樓簷高度逐層揭露。
       const h=[132,57,111].reduce((sum,height,i)=>{
         const f=clamp((t-i*.154)/.177)
         return sum+height*f*f*(3-2*f)
       },0)
       const edge=(43-h)*1.24
       if(h>=300)picture(0,-107*1.24,372)
       else if(h>0){
         for(let i=0;i<12;i++){
           const top=edge+i*3,bottom=i===11?43*1.24:Math.min(top+3,43*1.24)
           if(bottom<=top)break
           c.save();c.globalAlpha*=(i+1)/12
           c.drawImage(main,0,(top/1.24+257)*2.56,768,(bottom-top)/1.24*2.56,-186,top,372,bottom-top)
           c.restore()
         }
         halo(0,edge+18,158,28,.55*clamp(h/28)*clamp((300-h)/28))
       }
       ring(0,0,283,burst,.84)
       spray(0,-34,257,burst)
     }
     for(let i=0;i<8;i++){
       const a=i*tau/8+5*(1-(1-clamp(t/.71))**2)+.23
       if(ground!==(sin(a)<0))continue
       const d=(195+47*burst)*soften(open),x=cos(a)*d,y=sin(a)*d*.68-79+10*sin(17*t+i)
       if(detail)stamp(parts[6],x+14*sin(t*18+i),y+37,24,.36*sin(t*21+i),.93)
       halo(x,y,55,55,.58,true)
       stamp(parts[i%5],x,y,61,.22*sin(i+t*9))
       if(u>0&&detail){
         c.save();c.translate(x,y);c.rotate(a);c.globalAlpha*=sin(PI*burst)*.85
         ribbon(q=>[-12+q*172,0],9,gold)
         halo(0,0,93,9,.86);halo(0,0,8,61,.89);c.restore()
       }
     }
     return
   }
   if(id==='jgBu'){
     const lift=sin(PI*clamp(t/.45)),size=365*(.44+.56*soften(open)),y=6-32*lift
     if(ground){
       halo(0,y,235,135,.43)
       // 上半輪獨立轉動，蓮台掩住輪底。
       picture(0,y,size)
       picture(0,y-size*.094,size,t*2.6,.85,null,aureole)
       const f=1-(1-clamp(u*3))**3
       ring(0,0,225,u*2.2)
       if(f>0){
         c.save();c.scale(1,.84);c.globalAlpha*=clamp((1-t)*3)
         for(let i=0;i<12;i++){
           c.rotate(tau/12)
           const d=216*f*(.77+.23*rnd(i))
           if(detail)for(let j=0;j<5;j++){
             const x=d*(.29+j*.14),z=sin(i+j*7)*11
             ribbon(k=>[x+d*.17*k,z+(sin(i+j*7+7)*11-z)*k],2.6-j*.33,orange)
           }
           for(const sign of [-1,1])ribbon(k=>[f*(45+165*k),sign*40*sin(PI*k)*f],3,cyan)
         }
         c.restore()
       }
     }else{
       picture(0,y,size,0,1,()=>{c.moveTo(-96,-12);c.quadraticCurveTo(0,42,96,-12);c.lineTo(96,100);c.lineTo(-96,100)})
       spray(0,25,222,u*2)
     }
     return
   }
   if(id==='xsHai'){
     const x=48+384*clamp((t-.1)/.62),fall=clamp((t-.69)/.17)
     if(ground){
       for(let i=0;i<24;i++){
         const X=18*i
         if(X>x)break
         halo(X,22*sin(i*4),100,78+rnd(i)*22,.35)
         if(detail)ribbon(k=>[X-46*k,65*sin(i)+9*sin(k*4+t*12)],2+rnd(i)*4,orange)
       }
       ring(x,0,120,fall,.76)
     }else{
       const h=(92+217*clamp(t*3)+16*sin(32*t))*(1-.72*fall)
       c.save();c.translate(x-50,65);c.rotate(.14*sin(18*t)+fall*.46)
       c.globalAlpha*=1-fall
       // 逐條偏移浪峰，浪底固定在水痕上。
       const n=detail?48:1
       for(let i=0;i<n;i++){
         const z=detail?10*sin(i*.2-t*24):0
         c.drawImage(main,i*768/n,0,768/n,768,-150+i*300/n,-h+z,300/n+.55,h-z)
       }
       c.restore()
       spray(x,-36,152,(t-.69)*3.3)
     }
     return
   }
   if(id==='xsGui'){
     const back=clamp((t-.61)/.32),s=490*(.22+.78*soften(t*2.13))*(1-back*back)
     if(ground){
       halo(0,-30,280,224,.48)
       ring(0,0,280,u*2.7)
       c.save();c.translate(0,-28);c.rotate(t*1.45-.69)
       c.beginPath()
       for(let i=0;i<144;i++){
         const a=i*tau/144,r=s*(.09+.61*clamp((t-.055-.075*sin(8*a+t*5)-.03*cos(5*a))*2.6))
         c.lineTo(r*cos(a),r*sin(a))
       }
       c.clip();picture(0,0,s);c.restore()
     }else{
       spray(0,0,275,u*3)
       if(back>0&&back<1)for(let i=0;i<(detail?14:4);i++){
         const a=i*2.4+back*2,d=260*(1-back)*(.6+.4*rnd(i))
         ribbon(k=>[d*(1-k)*cos(a+k),-44+d*(1-k)*sin(a+k)*.82],3.2*sin(PI*back),i%2?cyan:gold)
       }
     }
     return
   }
   if(id==='wdXin'){
     const split=clamp(u*6),y=-240*(1-clamp(t*6))**2-45,size=290*(.73+.27*soften(open)+.05*sin(t*44)+split*.22)
     if(ground){
       for(let i=0;i<15;i++){
         const a=i*2.4+t,d=(30+135*burst)*rnd(i)
         halo(d*cos(a),d*sin(a),110,88,.135,i%2===0)
       }
       for(const beat of skills[id][5])ring(0,0,204,(t-beat)*4)
       for(const sign of [-1,1]){
         picture(sign*split*86,y,size,sign*split*.68,1-split,()=>{
           c.moveTo(sign*160,-160)
           for(let j=-15;j<=15;j++)c.lineTo(-j*2+6*sin(j*4),j*10)
           c.lineTo(sign*160,160)
         })
       }
       if(!split)ribbon(k=>[27-55*k+5*sin(k*35),y-73+141*k],9*t,cyan)
     }else{
       const insects=[[31,51,52,49],[207,50,66,53],[39,209,54,41],[221,174,49,43],[42,119,26,31]]
       for(let j=0;j<3;j++)for(let i=0;i<(detail?count/2:4);i++){
         const f=(u-j*.16-rnd(i)*.043)*3.7
         if(f<=0||f>=1)continue
         const a=i*2.4+j+sin(f*7+i)*.15,d=202*(1-(1-f)**2),[x,Y,w,h]=insects[i%5]
         c.save();c.translate(d*cos(a),d*sin(a)-32*(1-f));c.rotate(a+1.57)
         c.scale(.32+.68*Math.abs(cos(f*18+i)),1);c.globalAlpha*=clamp((1-f)*4)
         c.beginPath()
         if(i%5===4){
           c.ellipse(0,0,w*.32,h*.46,0,0,tau)
           for(const side of [-1,1])for(let leg=-1;leg<=1;leg++)
             c.ellipse(side*w*.32,leg*6,5,1.4,side*leg*.6,0,tau)
         }else{
         c.moveTo(0,-h*.1)
         for(const side of [1,-1]){
           c.quadraticCurveTo(side*w*.18,-h*.42,side*w*.44,-h*.44)
           c.quadraticCurveTo(side*w*.52,-h*.08,side*w*.29,0)
           c.quadraticCurveTo(side*w*.37,h*.47,side*w*.12,h*.29)
           c.lineTo(0,h*.11);c.lineTo(0,-h*.1)
         }
         }
         c.clip()
         c.drawImage(main,x*2.56,Y*2.56,w*2.56,h*2.56,-w/2,-h/2,w,h);c.restore()
       }
     }
     return
   }
   if(id==='wdBu'){
     const puff=sin(tau*clamp(t/.48))**2
     if(ground){
       const d=264*(.28+.72*(1-(1-burst)**3))
       halo(0,0,d,d,.49,true)
       for(let i=0;i<count;i++){
         const a=i*2.4,r=d*Math.sqrt(rnd(i)),x=r*cos(a),y=r*sin(a)
         halo(x,y,77,55,.32,i%3===0)
         if(u>0){
           const f=(u*3+rnd(i+99))%1,b=11*sin(PI*f)
           halo(x,y-27*f,b,b,.89)
           halo(x-2,y-27*f-2,2,2,.8,true)
         }
       }
       c.save();c.translate(0,-95-19*soften(open)+12*burst);c.scale(1+.1*puff,1+.13*puff)
       picture(0,0,258*(.6+.4*soften(open)+.19*sin(PI*burst)),0,clamp((.88-t)*4));c.restore()
       ring(0,-110,159,u*4,1);ring(0,0,283,u*2)
     }
     if(u>0)for(let i=0;i<(detail?38:10);i++){
       const a=i*2.4,f=(u-.09*rnd(i))*3
       if(f<=0||f>=1||ground!==(sin(a)<0))continue
       const r=55+194*(1-(1-f)**3),x=r*cos(a),y=r*sin(a),h=(45+122*rnd(i+60))*sin(PI*f)
       halo(x,y-h*.4,25,h*.75,.55,i%2===0)
       ribbon(k=>[x+22*k*k*cos(a),y-h*k],5,i%2?gold:cyan)
     }
     return
   }
   if(row>=8){
     const radius=rings?264:216
     if(ground){
       halo(0,0,radius,radius*.8,.34)
       wave(0,0,radius*2.2,u*2.6,.88)
       if(detail)wave(0,0,radius*2,(u-.06)*3,.88)
     }
     if(pot){
       const lift=clamp(t*4),lid=clamp((t-.24)*4.4),rise=1-(1-lid)**3
       const y=-108+112*(1-lift)**2+5*sin(15*t)
       if(ground){
         for(let j=0;j<3;j++){
           const v=clamp((t-.13*j)*2),r=(112+j*52)*v
           if(!v)continue
           c.save();c.scale(1,.82);c.rotate(t*.45+j*.27);c.globalAlpha*=.47
           c.drawImage(flowers[j%2],-r,-r,r*2,r*2)
           c.restore()
         }
         picture(0,y,300,0,1,null,pot[1])
         picture(-26*rise,y+89*(1-rise)-23*rise,.96*300,.27-.52*rise,1,null,pot[0])
         halo(0,y+21,78,24,.52*lid,true)
         if(detail)for(let i=0;i<11;i++){
           const a=i*2.4+t*4
           ribbon(q=>[sin(a+q*2)*q*q*177,y+22-lid*(320*q-297*q*q)+q*75*cos(a)],lid*(1+i%3)*(.7+.3*sin(19*t+i)),i%3?cyan:gold)
         }
       }
       if(detail)for(let i=0;i<(mobile?30:58);i++){
         const v=(i*.751+t*(.73+.21*sin(i*21)))%1,a=i*2.4+v*3+sin(i*19)*2,r=radius*Math.sqrt(v)*(.4+.6*lid)
         if((sin(a)<0)!==ground)continue
         c.save();c.translate(r*cos(a),r*.76*sin(a)-85*(1-v)-(80+40*cos(i*12))*sin(v*PI))
         c.rotate(a+6*v);c.globalAlpha*=sin(v*PI)
         c.scale(.5+Math.abs(sin(i+v*7)),1)
         c.drawImage(petals[i%3?0:1],-8,-16)
         c.restore()
       }
     }else if(rings){
       if(ground){
         for(let i=4;i>=0;i--){
           const v=clamp((t-.24-(4-i)*.048)/.21),k=v*v*(3-2*v)
           const size=(435*soften(open)*(1-k)+134*k)*(1+burst*2)
           picture(0,-107+32*(1-k),size*rings[i].width/768,t*(i%2?-1:1)*(3+i*.7),clamp(1-u*6),null,rings[i])
         }
       }else if(u>-.04&&u<.3){
         c.save();c.globalAlpha*=clamp((u+.04)*25)*clamp((.3-u)*6)
         if(u<.13){pillar(0,-72,80,390,.65*clamp((.13-u)*20));bolt(t,0,-410,0,-54,0,6)}
         for(let i=0;i<(detail?13:4);i++){
           const a=i*2.4,d=radius*clamp(u*12)*(.86+.14*sin(i*37))
           if(d)bolt(t,0,-97,d*cos(a),d*.85*sin(a),i,2+i%3)
         }
         c.restore()
       }
     }else{
       const spread=sin(PI*clamp((t-.36)*2.6)),close=clamp((t-.67)*4)
       const size=284-165*close,y=-113-96*(1-open)+69*close
       const width=size+spread*178,h=size*(.45+.55*clamp(t*3.8))
       c.save()
       c.translate(0,y-(size-h)/2)
       c.globalAlpha*=ground?.88:.32
       c.drawImage(main,-width/2,-h/2,width,h)
       c.restore()
       if(detail)for(const side of [-1,1]){
         for(let i=0;i<5;i++){
           const v=(i*.37+t*2)%1
           const px=side*width*(.05+.3*v),py=y-size/2+h*(.1+.72*v)
           halo(px,py,17,27,.32*sin(PI*v))
           if(!ground)bolt(t,px,py,px+side*size*.08,py+size*.16,i,1.6)
         }
       }
       if(!ground&&u>0&&u<.33){
         c.save();c.globalAlpha*=1-u*3
         const d=radius*(1-(1-clamp(u*4))**3)
         for(let i=0;i<(detail?10:4);i++){
           const a=i*tau/(detail?10:4)
           bolt(t,d*cos(a),d*.85*sin(a),d*cos(a+.67),d*.85*sin(a+.67),i,2)
         }
         c.restore()
       }
     }
     return
   }
   if(ground){
     if(circle){
       c.save();c.globalCompositeOperation='lighter';c.translate(0,palm?-48:0)
       c.scale(1,palm?1:.82)
       picture(0,0,(palm?206:R*2.15)*soften(open),t*.85,palm?clamp((.86-t)*4):.74,null,circle)
       c.restore()
     }
     if(palm){
       c.save();c.globalCompositeOperation='lighter'
       for(let i=0;i<(detail?5:2);i++){
         const v=clamp((t-.12-i*.095)/.49)
         picture(0,0,625*(.14+.86*v),0,Math.sin(PI*v)**.6,null,sound)
       }
       c.restore()
     }else{
       if(fire)wave(0,0,R*2.4,u*2.7,.84)
       if(fire&&u>0){
         const r=R*(1-(1-burst)**3)
         c.save();c.scale(1,.8)
         c.rotate(t*1.3);c.drawImage(lake,-r,-r,2*r,2*r)
         c.restore()
       }
       if(wheel){
         const size=574*open*(1-clamp((t-.45)/.22)**3),a=t+t*t*13
         c.save();c.scale(1,.82)
         picture(0,0,size,a)
         picture(0,0,size,-a*1.7,1,null,vortex)
         const r=90*clamp((t-.4)*5)*clamp(-u*16)
         if(r){
           const g=c.createRadialGradient(0,0,0,0,0,r)
           g.addColorStop(0,'#020012');g.addColorStop(.65,'#140025');g.addColorStop(1,'#58129800')
           c.fillStyle=g;c.fillRect(-r,-r,r*2,r*2)
         }
         c.restore()
       }
     }
   }
   if(fire&&!ground){
     const tilt=clamp((t-.12)*4),s=1.58*open,a=1.02*(1-tilt)
     c.save();c.translate(-171*(1-tilt),-196*(1-tilt));c.rotate(a);c.scale(s,s)
     const pour=clamp((t-.23)/.17)
     const opacity=clamp((.74-t)*6)
     picture(50,-65,300,0,opacity*(1-pour),null,stream)
     picture(50,-65,300,0,opacity*pour)
     c.restore()
     if(detail)for(let i=0;i<10;i++){
       const b=i*2.4,k=(u-i*.032)*4
       if(k>0&&k<1)pillar(176*cos(b),133*sin(b),98,240*sin(PI*k),sin(PI*k))
     }
   }
   if(palm&&!ground){
     const fade=clamp((.91-t)*6)
     for(let i=detail?3:0;i>=0;i--){
       const v=clamp((t-i*.046)/.5),k=v*v*(3-2*v)
       const d=(93+258*k)*open,x=49+239*k,y=-d*.025
       if(i)picture(x,y,d,0,fade*.24/i*clamp((.63-t)*9))
       else{
         picture(x,y,d,0,fade)
         c.save();c.globalCompositeOperation='lighter'
         picture(x,y,d,0,fade*(.055+.055*sin(t*29)),null,lotus);c.restore()
       }
     }
     if(detail)for(let i=0;i<19;i++){
       const a=sin(i*17)*.97,r=84+147*(i*.618%1)
       const v=(t-.32-r*.00053-.08*cos(i*4))/(.23+.17*(i*.37%1))
       if(v<=0||v>=1)continue
       const w=13+32*(i*.73%1)**2
       c.save();c.translate((r+65*v)*cos(a),(r+65*v)*sin(a)-(75+54*sin(i*7))*4*v*(1-v))
       c.rotate(i+v*7);c.globalAlpha*=clamp(v*9)*clamp((1-v)*6)
       c.drawImage(main,127,567,79,73,-w/2,-w*.46,w,w*.92);c.restore()
     }
   }
   if(!fire&&!palm){
     if(!wheel){
       const dive=clamp((t-.55)/.17),drop=dive*dive
       const a=tau*clamp(t/.55)+.52,d=502*open*(1-.82*drop)

       const x=-.235*d*dive,y=-54-121*sin(PI*dive)+17*drop+24*sin(a-.52)*(1-dive)
       if(u<0){
         c.save();c.translate(x,y);c.scale(1,.8+.045*sin(a-.52))
         c.beginPath();c.rect(-400,(ground?-400:0)-350*dive,800,400+350*dive*(ground?0:1));c.clip()
         picture(0,0,d,a,clamp(-u*70),null,dragon)
         c.restore()
       }
     }
     if(!ground&&u>=0){
       c.save();c.globalCompositeOperation='lighter'
       pillar(0,68,272,548,1-burst)
       halo(0,-18,218,156,(1-burst)**3)
       c.globalAlpha*=.43;wave(0,0,595,u*3,.88)
       wave(0,0,548,(u-.045)*4,.88);c.restore()
     }
   }
   if(!ground&&detail){
     c.save();c.globalCompositeOperation='lighter'
     for(let i=0;i<(mobile?42:94);i++){
       const v=(i*.754877666+t*(1.1+.57*sin(i*13)))%1,a=i*2.4+.47*sin(i*31)+(wheel?t*6:0)
       let r=R*(wheel&&u<0?1-v:Math.sqrt(v)),x=r*cos(a),y=r*.8*sin(a)
       if(palm){x=Math.abs(x)*open;y*=.67}
       if(fire)y-=v*125
       const w=6+i%11,h=wheel||fire?w*2:w
       c.globalAlpha=sin(v*PI)*open*clamp((1-t)*6)*(fire?burst:1)
       c.drawImage(sparks[3+i%6],x,y,w,h)
     }
     c.restore()
   }
 }
 return function draw(context,grid,t,ground,simple,mobile,targets){
   c=context
   const detail=!simple,R=rain?192:120,L=big?528:240,W=big?144:72
   const d=big?95+433*clamp((t-.2)/.35):L*clamp((t-.2)/.1),fade=clamp(t*8)*clamp((1-t)*4)
   c.save();c.scale(grid/48,grid/48)
   if(main&&!big){
     c.globalAlpha*=clamp(t*9)*clamp((1-t)*6)
     muse(t,ground,detail,mobile,targets);c.restore();return
   }

   c.globalAlpha*=fade
   if(ground){
     if(detail&&rain)halo(0,0,R*1.55,R*1.4,.37)
     if(guard){
       seal(0,0,245,.84,t*5,.5,false)
       if(detail){
         pillar(0,40,187,324,.75)
         tile(7,0,-28,277,220,.08,-t*7)
       }

     }else if(rain){
       const open=clamp(t*6)*clamp((.79-t)*5)
       if(detail)tile(7,0,-239,536,222,open,-t*5)
       seal(0,-240,478*clamp(t*6),.39,t*4,open,detail)
       shower(t,60,R,true,detail)
       crack(0,0,450,(t-.54)/.47)
     }else if(big){
       seal(-91,-26,204,1,-t*3,clamp((.95-t)*4),false)
       for(let i=0;i<9;i++)crack((i+.5)*L/9,38,194,(t-.2-.35*Math.max(0,((i+.5)*L/9-95)/433))/.75)
     }else seal(0,0,139,.65,t*7,clamp((.7-t)*3),detail)
   }else if(guard){
     if(detail)for(let i=0;i<3;i++){
       ribbon(u=>{
         const a=t*15+i*2+u*4.6
         return [86*cos(a),8-((t*2+i/3)%1)*116+32*sin(a)-28*u]
       },4,i?cyan:gold)
     }
     wave(0,-30,405,(t-.57)/.37,.83)
     orbit(t,6,106,true,detail)
     orbit(t,6,106,false,detail)
   }else if(rain){
     shower(t,60,R,false,detail)
     if(t>.44){
       const u=t-.54
       if(detail&&u>=0){
         pillar(0,50,232,510,clamp(1-u*4))
         tile(2,0,-27,343,314,1-u*5)
         wave(0,0,436,(u-.045)/.39,.83)
       }
       wave(0,0,525,u/.43,.8)
       blade(0,-255*clamp(-u*10),288,0,clamp((t-.44)*18)*clamp(1-(u-.3/2.8)*9))
     }
   }else if(big){
     c.translate(0,-26)
     pierce(d,W,t,detail)
   }else{
     c.translate(0,-22+29*(t-.4))
     if(detail)for(let i=0;i<4;i++)for(const sign of [-1,1]){
       const u=clamp((t-.2-.024*i)*2)
       tile(7,36+56*i,sign*(13+60*u),116,65,(1-u)*.13,sign*u*4)
     }
     tile(4,d-125,0,304,252,.89*clamp((.78-t)*3),-.38)
     if(detail)ribbon(u=>[d-263+263*u,54-108*u],5,cyan)
     if(detail&&t>.29){
       c.save();c.translate(L*(1-clamp((t-.29)*7)),0);c.scale(-1,1)
       tile(4,-124,0,304,186,.92*clamp((.91-t)*3),-.43)
       ribbon(u=>[-263+263*u,60-120*u],6,gold);c.restore()
     }
     if(t>=.29)halo(d,-16,46,46,clamp((.62-t)*3))
     if(t>=.29){
       tile(2,L,-16,150,150,clamp((.52-t)*5))
       wave(L,-16,211,(t-.29)/.64,1)
     }
   }
   if(!ground&&detail)motes(t,guard?(mobile?20:40):mobile?60:120,d,L,R)
   c.restore()
 }
}
})()

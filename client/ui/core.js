// 共用：規則捷徑、state、選單、道具圖示與說明
  /* =========================================================
   * 遊戲基礎數值設定
   * 要調整境界層數上限／氣血・靈力上限／運功消耗，改這裡即可。
   * ========================================================= */
  /* 遊戲資料與規則都在 shared/game-rules.js（前端與伺服器共用）。
   * 要調整數值、新增道具／秘境／宗門，請改那個檔案；這裡的前端只負責「顯示」與「把操作送給伺服器」。 */
  const R = GameRules
  const { REALMS, NUM, MAX_LAYER, CULTIVATE_COST, BASE_HP, BASE_MP, HP_PER_LV, MP_PER_LV, lvIdx, hpAt, mpAt, SKILL_GRADES, SKILL_TYPES, fxDmg, fxHeal, fxMp, fxBuff, SKILLS, ATTRIBUTES, STAT_CAP, STAT_META, JADE_RATE, ITEMS, SHOP_ITEMS, EQUIP_SLOTS, EQUIP_KEY, FORGE_FAIL, forgeFailRate, FORGE_RECIPES, SECT_FORGE, forgeMatUsers, LOOTBOX_POOL, LOCATIONS, PET_GRADES, PET_TEMPLATES, MAX_PETS, REALM_PET_LOOT, BOSS_LOOT_MIN_REALM, BOSS_PET_LOOT, REALM_COMMON_LOOT, LOCATION_FORGE_LOOT, MON_ATK_GROW, MON_HP_GROW, SECT_ALIGNS, BONUS_TYPES, SECTS, MAX_ACTIVE_QUESTS, QUEST_CD_KEY, XP_SLOW_BASE, XP_SLOW_PER_LEVEL, BOSS_SKILLS, BOSS_DMG_PCT, BOSS_MIN_HP_RATIO, REGEN_SCALE, SECLUDE_COST } = R
  // 顯示用的計算（以目前畫面上的 state 代入共用規則；真正的數值以伺服器為準）
  const maxHp = () => R.maxHp(state), maxMp = () => R.maxMp(state)
  const hpRatio = () => R.hpRatio(state), mpRatio = () => R.mpRatio(state)
  const cultCost = () => R.cultCost(state), required = () => R.required(state)
  const xpSlow = () => R.xpSlow(state), xpGain = (n) => R.xpGain(state, n)
  const statPts = (k) => R.statPts(state, k), statBonus = (k) => R.statBonus(state, k)
  const gearBonus = (type) => R.gearBonus(state, type), sectBonus = (type) => R.sectBonus(state, type)
  const buffVal = (stat) => R.buffVal(state, stat), currentSect = () => R.sectOf(state)
  const usableSkills = () => R.usableSkills(state), chance = () => R.chance(state), cultivateBonus = () => R.cultivateBonus(state)
  const sellPrice = (id) => R.sellPrice(state, id), buyPrice = (id) => R.buyPrice(state, id)
  const secludeCost = () => R.secludeCost(state), ticketCost = (loc) => R.ticketCost(state, loc), bossAtkCost = () => R.bossAtkCost(state)
  const realmText = R.realmText, petTpl = R.petTpl, petRequired = R.petRequired, petMaxed = R.petMaxed
  const petEff = (p) => R.petEff(state, p), petAtk = (p) => R.petAtk(state, p), activePet = () => R.activePet(state)
  const CIRC = 2 * Math.PI * 120


  // 已穿戴裝備提供的某種加成總值（type 同 BONUS_TYPES）
  const ICON = (d) => `<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`

  /* 左側導覽列：要新增分頁，就在這裡加一筆，並在 renderInfo() 的 switch 裡加對應 case */
  const NAV = [
    { id: 'town', label: '主城', icon: ICON('<path d="M3 21h18"/><path d="M5 21V7l7-4 7 4v14"/><path d="M9 21v-6h6v6"/>') },
    { id: 'character', label: '角色', icon: ICON('<circle cx="12" cy="8" r="5"/><path d="M20 21a8 8 0 0 0-16 0"/>') },
    { id: 'techniques', label: '功法', icon: ICON('<path d="M12 7v14"/><path d="M3 18a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h5a4 4 0 0 1 4 4 4 4 0 0 1 4-4h5a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1h-6a3 3 0 0 0-3 3 3 3 0 0 0-3-3z"/>') },
    { id: 'bag', label: '背包', icon: ICON('<path d="M16 21V5a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v16"/><rect x="2" y="7" width="20" height="14" rx="2"/>') },
    { id: 'pets', label: '靈寵', icon: ICON('<circle cx="11" cy="4" r="2"/><circle cx="18" cy="8" r="2"/><circle cx="20" cy="16" r="2"/><path d="M9 10a5 5 0 0 1 5 5v3.5a3.5 3.5 0 0 1-6.84 1.045Q6.52 17.48 4.46 16.84A3.5 3.5 0 0 1 5.5 10Z"/>') },
    { id: 'realm', label: '秘境', icon: ICON('<path d="m8 3 4 8 5-5 5 15H2L8 3z"/>') },
    { id: 'market', label: '交易所', icon: ICON('<path d="m16 3 4 4-4 4"/><path d="M20 7H4"/><path d="m8 21-4-4 4-4"/><path d="M4 17h16"/>') },
    { id: 'auction', label: '拍賣場', icon: ICON('<path d="m14.5 12.5-8 8a2.12 2.12 0 1 1-3-3l8-8"/><path d="m16 16 6-6"/><path d="m8 8 6-6"/><path d="m9 7 8 8"/><path d="m21 11-8-8"/>') },
    { id: 'world', label: '世界', icon: ICON('<circle cx="12" cy="12" r="10"/><path d="M12 2a14.5 14.5 0 0 0 0 20 14.5 14.5 0 0 0 0-20"/><path d="M2 12h20"/>') },
    { id: 'boss', label: '魔蛟', icon: ICON('<path d="M8.5 14.5A2.5 2.5 0 0 0 11 12c0-1.38-.5-2-1-3-1.07-2.14-.22-4.05 2-6 .5 2.5 2 4.9 4 6.5 2 1.6 3 3.5 3 5.5a7 7 0 1 1-14 0c0-1.15.43-2.29 1-3a2.5 2.5 0 0 0 2.5 2.5z"/>') },
    { id: 'tower', label: '試煉塔', icon: ICON('<path d="M12 2 7 6h10z"/><path d="M8 6v4h8V6"/><path d="M7 10h10v5H7z"/><path d="M6 15h12v7H6z"/><path d="M10 22v-3h4v3"/>') },   // 【試煉塔】
    { id: 'codex', label: '圖鑑', icon: ICON('<path fill="#ffd887" stroke="#603718" d="M12 6Q8 3 2 4v15q6-1 10 2 4-3 10-2V4q-6-1-10 2Z"/><path stroke="#603718" d="M12 6v15M5 9l4 1m6 0 4-1M5 13l4 1m6 0 4-1"/>') },
    { id: 'life', label: '生活', icon: ICON('<path fill="#89af54" stroke="#603718" d="M5 18Q1 6 21 3Q21 22 5 18Z"/><path stroke="#603718" d="M3 22 16 9"/>') },
    { id: 'cave', label: '洞府', icon: ICON('<path d="M2 20h20"/><path d="M4 20a8 8 0 0 1 16 0"/><path d="M9.5 20v-3a2.5 2.5 0 0 1 5 0v3"/>') },   // 【洞府】
    { id: 'sect', label: '宗門', icon: ICON('<path d="M10 5V3"/><path d="M14 5V3"/><path d="M15 21v-3a3 3 0 0 0-6 0v3"/><path d="M18 3v8"/><path d="M18 5H6"/><path d="M22 11H2"/><path d="M22 9v10a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V9"/><path d="M6 3v8"/>') },
    { id: 'party', label: '隊伍', icon: ICON('<path fill="#8fb7d9" stroke="#603718" d="M13 20q0-7 4.5-7t4.5 7Z"/><circle fill="#8fb7d9" stroke="#603718" cx="17" cy="8" r="3"/><path fill="#ffd887" stroke="#603718" d="M2 21q0-8 6-8t6 8Z"/><circle fill="#ffd887" stroke="#603718" cx="8" cy="7" r="4"/>') },   // 【組隊】
    { id: 'report', label: '回報', icon: ICON('<path d="M4 15s1-1 4-1 5 2 8 2 4-1 4-1V3s-1 1-4 1-5-2-8-2-4 1-4 1z"/><path d="M4 22v-7"/>') },
    { id: 'gm', label: 'GM', gm: true, icon: ICON('<path d="M20 12v10H4V12"/><path d="M2 7h20v5H2z"/><path d="M12 22V7"/><path d="M12 7H7.5a2.5 2.5 0 0 1 0-5C11 2 12 7 12 7z"/><path d="M12 7h4.5a2.5 2.5 0 0 0 0-5C13 2 12 7 12 7z"/>') },
  ]

  // 說明文字用：程式原本的按鍵 → 玩家目前的按鍵名稱（已跳脫，可直接放進 HTML）
  const keyText = (original) => esc(keyLabel(original))
  const moveKeysText = () => {
    const keys = [...'wasd'].map(keyText)
    return keys.join(keys.every((k) => k.length === 1) ? '' : '／')
  }
  const defaultSlotKeys = () => slotKeysLabel() === '1–9'

  // 含按鍵名稱的項目用 getter，每次讀取都是目前的設定
  const caveGift = R.STORY.find(q => q.reward.cave)
  const caveHelp = `完成新手主線最後一關「${caveGift.name}」可獲贈洞府，已有洞府則改領 ${caveGift.reward.caveAlt.toLocaleString()} 靈石。也可找主城「洞府管事」花 ${R.CAVE_BUY.toLocaleString()} 靈石購置。`
  const dummyHelp = '在洞府點選木樁普攻，或施展攻伐功法測試傷害。'
  const bagHelp = '選取物品後按「上鎖」可防止誤賣。按「批次出售」可一次賣出多件物品。'
  const gearHelp = '更換武器或護甲會改變外觀，其他玩家也看得到。武器品質越高，外觀越華麗。'
  const outfitHelp = () => net.hero25Only && R.OUTFITS ? '角色視窗 → 更換造型，隨時免費更換，不影響數值。' : ''
  const NAV_HELP = {
    get town() { return `主城：用 ${moveKeysText()}／方向鍵（手機用下方按鈕）自由走動，與其他玩家同圖。靠近 NPC 按 ${keyText('e')} 或點提示按鈕即可開啟對應功能。持門票後可從「秘境」面板進入野外即時戰鬥（${keyText(' ')}／J 普攻，${defaultSlotKeys() ? '數字鍵' : '快捷鍵'}施展功法）。` },
    get character() { return '「裝備」頁可查看與卸下裝備' + (net.hero25Only ? '。' + (net.gearLook ? gearHelp : '') + outfitHelp() : '、更換造型。') + '「屬性」頁可查看境界、屬性、宗門特色、裝備加成與目前的增益狀態，最下方可修改登入密碼。' },
    get techniques() { return `查看已習得的功法。戰鬥中可點擊功法或按${defaultSlotKeys() ? '鍵盤數字鍵 1～9 ' : '快捷鍵'}施放，施放後有冷卻時間。` },
    bag: '開啟行囊視窗：使用丹藥、穿上裝備、出售物品。已穿戴的裝備請到「角色」視窗查看與卸下。' + bagHelp,
    pets: '孵化靈獸蛋、餵養靈寵並選擇出戰靈寵。只有出戰中的靈寵會協同攻擊並發揮特色。交戰中不能更換、收回或放生出戰靈寵，最後一次打中或被打後須等 6 秒。',
    realm: '消耗靈石購買門票進入地圖，挑戰妖獸取得修為、材料、丹藥與靈石。越深的地圖門票越貴、需要的境界越高。氣血歸零會重傷撤退（只剩 20% 氣血），也可以隨時逃離。',
    market: `向商店購買回復氣血或靈力的丹藥、靈蛋等道具（部分要用仙玉），也能把背包物品賣給商店。靈石可兌換仙玉（${JADE_RATE} 靈石 = 1 仙玉）。`,
    auction: '從右側選單或主城拍賣官開啟拍賣場。「拍賣紀錄」顯示最近 100 筆成交紀錄，公開成交時雙方的道號。上架可選 2、6、24 小時，上架費依時長與價格計算，不退。成交收 5% 手續費。可設一口價，有人出價後仍可直接買下。',
    world: '可在線上修士上方隱藏自己的修為。世界面板只收發世界閒聊。請在聊天窗使用 /p 隊伍、/s 宗門、/t 交易、/w 道號 內容，或點名字密語。聊天內容（含私訊）會被記錄，管理員可能檢視，請文明發言。',
    boss: '全服玩家共同挑戰的魔蛟。每個人造成的傷害會累計並有排行，被擊殺後倒數重生；氣血低於 30% 會狂暴，反擊傷害 ×1.5。',
    tower: '試煉塔共九層，每層一張秘境地圖與一隻守關 BOSS。擊敗這一層的 BOSS 才能挑戰下一層，進度永久保存；不需門票。',
    sect: '拜入宗門可獲得特色加成與宗門功法。完成宗門任務（每個任務完成後有冷卻時間）賺取貢獻，到「寶庫」兌換專屬道具與高階功法、到「工坊」煉製裝備；在「宗門建築」捐靈石與材料，升級後全宗門共享加成。離開或改投宗門，貢獻會歸零。',
    codex: '查看妖獸、採集與煉製紀錄，集滿各組可獲得加成與稱號。',
    life: '點選職業查看各圈採集材料或洞府配方。',
    cave: caveHelp + dummyHelp + '可閉關（下線也累積修為）、種靈田、養靈獸、煉丹、煉器、制符，並能逐級擴建。',
    party: '邀請其他修士組隊、發布招募、查看隊員；附近的隊友會一起分修為。',
    report: '回報遊戲 BUG 或提出建議，GM 會看到。',
    gm: '（GM 專用）發送靈石或道具給指定玩家、重設玩家密碼、查看聊天紀錄與禁言。',
  }


  


  


  /* =========================================================
   * 玩家初始數值：開新遊戲、或找不到存檔時使用的起始狀態
   * ========================================================= */
  const state = {
    realm: 0, layer: 1, xp: 120, hp: 220, mp: 86,
    stones: 1000, jade: 1, secluded: false,
    cooldowns: {}, nav: 'character',
    inventory: { qi: 5, foundation: 2, spiritGrass: 3, commonEgg: 1, commonFeed: 5 },
    sect: '', contribution: 0, // 初始為散修，到「宗門」分頁拜入
    attrs: {},      // 屬性丹藥累積的點數 { root, insight, soul, luck }
    learned: {},    // 已在宗門寶庫兌換的高階功法 { 功法id: true }
    quests: {},     // 已接取的擊殺任務 { 任務id: 進度 }
    questCd: {},    // 任務冷卻 { 任務id: 可再次承接的時間(毫秒) }
    buffs: {},      // 限時增益 { stat: { value, left } }
    breakBonus: 0,  // 下一次突破額外機率
    sectTab: 'mine',
    selectedLocation: null, battle: null,
    pets: [], activePet: null, // 靈寵列表、出戰靈寵 uid
    equipped: {},   // 已穿戴的裝備 { 部位: 道具 id }
  }

  const $ = (id) => document.getElementById(id)
  /* 人物修為獲取速度：所有「人物修為」來源皆除以 xpSlow()，且等級越高除數越大（升級越慢）。
   *   XP_SLOW_BASE        1 級（煉氣 1 層）的減速倍數：原速 ÷ 5
   *   XP_SLOW_PER_LEVEL   每升一層，減速倍數增加的比例（等級序號 = 境界 × 9 + 層數 - 1，共 0～62）
   *   例：煉氣 1 層 ÷5、煉氣 9 層 ÷9、築基 1 層 ÷9.5、大乘 9 層 ÷36 */
  /* ---------- 宗門加成／增益 ---------- */
  // 目前宗門某種特色狀態的總值（沒有宗門 = 0）
  /* ---------- 功法可用性 ---------- */
  // 目前可施展：基礎功法 + 現任宗門的宗門功法 + 現任宗門且已兌換的高階功法（依 SKILLS 順序，也是快捷欄 1~9 號鍵順序）
  const uiSkillStats = s => R.skillV2() ? R.skillStats(state, s.id) : s
  const skillEffectText = (s) => uiSkillStats(s).effects.map((e) =>
    e.t === 'dmg' ? `造成 ${Math.round(e.mult * 100)}% 傷害`
    : e.t === 'heal' ? `回復 ${Math.round(e.pct * 100)}% 氣血`
    : e.t === 'mp' ? `回復 ${Math.round(e.pct * 100)}% 靈力`
    : `${BUFF_LABELS[e.stat] || e.stat} +${Math.round(e.value * 100)}%（${e.sec} 息）`).join('、')
  // 宗門特色 + 裝備加成（兩者合併計算，所有加成類型都走這個函式）
  const BUFF_LABELS = { atk: '攻擊', def: '減傷', cultivate: '打怪修為', petAtk: '靈寵攻擊' }
  /* ---------- 道具效果說明（依 effect 自動產生，含目前實際數值，確保和遊戲邏輯一致） ---------- */
  const BUFF_TEXT = { atk: (v) => `攻擊 +${Math.round(v * 100)}%`, def: (v) => `受到傷害 -${Math.round(v * 100)}%`, cultivate: (v) => `打怪修為 +${Math.round(v * 100)}%`, petAtk: (v) => `靈寵攻擊 +${Math.round(v * 100)}%` }
  const itemCells = Object.freeze({
    "qi": 0, "foundation": 1, "hpPill": 2, "bigQi": 3, "huichun": 4, "bigHpPill": 5, "xisui": 6, "ningyuan": 7,
    "pojing": 8, "kuangbao": 9, "wudaoTea": 10, "lingzhi": 11, "zhuanggu": 12, "kaiqiao": 13, "ningshen": 14, "zhuanyun": 15,
    "cuiguDan": 16, "tongmingDan": 17, "tongshenDan": 18, "tianmingDan": 19, "wuxingDan": 20, "commonEgg": 21, "advancedEgg": 22, "divineEgg": 23,
    "spiritGrass": 24, "beastHide": 25, "demonCore": 26, "jadeSlip": 27, "thunderCrystal": 28, "wolfFang": 29, "batWing": 30, "blackIron": 31,
    "beastBlood": 32, "tigerBone": 33, "snakeGall": 34, "golemCore": 35, "spiritJade": 36, "fireLotus": 37, "soulFire": 38, "iceSilk": 39,
    "ancientCoin": 40, "inkPearl": 41, "starIron": 42, "phoenixFeather": 43, "dragonScale": 44, "toadVenom": 45, "crocScale": 46, "boneShard": 47,
    "ghostJade": 48, "lavaCore": 49, "lionMane": 50, "frostCrystal": 51, "thunderEssence": 52, "chaosShard": 53, "voidPearl": 54, "ancientRelic": 55,
    "forgeCoal": 56, "pigIron": 57, "steelIngot": 58, "spiritSand": 59, "fireCrystal": 60, "iceIronEssence": 61, "thunderWood": 62, "skyGold": 63,
    "divineForgeStone": 64, "zhuguo": 65, "spiritEgg": 66, "snowLotus": 67, "talismanPaper": 68, "cinnabar": 69, "jianxinStone": 70, "qingmingPill": 71,
    "wanjianSlip": 72, "taiqingDew": 73, "xuantianFruit": 74, "zifuTalisman": 75, "baicaoMarrow": 76, "jiuzhuanPill": 77, "zaohuaPill": 78, "sheli": 79,
    "bodhiSeed": 80, "budongTalisman": 81, "bloodSoulBead": 82, "xueshaEssence": 83, "huaxuePill": 84, "guKing": 85, "biXuePill": 86, "wuduBead": 87,
    "ghostFire": 88, "samsaraFruit": 89, "soulBanner": 90, "beastSoul": 91, "dragonBlood": 92, "yushouRing": 93, "cornucopia": 94, "goldToad": 95,
    "wanbaoToken": 96, "commonFeed": 97, "advancedFeed": 98, "divineFeed": 99, "dujie": 100, "jinzhong": 101, "beastPill": 102, "stonePouch": 103,
    "jadePouch": 104, "treasureBox": 105, "seedGrass": 106, "seedZhuguo": 107, "seedFireLotus": 108, "seedSnowLotus": 109, "seedTea": 110, "seedLingzhi": 111,
    "liehuoFu": 112, "yushouFu": 113, "julingFu": 114, "xiangmoFu": 115, "tianleiFu": 116, "ironSword": 117, "hideRobe": 118, "ironCrown": 119,
    "wolfBoots": 120, "boneCharm": 121, "fireBlade": 122, "scaleArmor": 123, "spiritCrown": 124, "windBoots": 125, "jadePendant": 126, "thunderSword": 127,
    "dragonArmor": 128, "phoenixCrown": 129, "frostBoots": 130, "voidCharm": 131, "chaosSword": 132, "ancientArmor": 133, "godCrown": 134, "voidBoots": 135,
    "chaosCharm": 136, "qingshuangSword": 137, "wanjianRobe": 138, "taiqingCrown": 139, "zifuCharm": 140, "yaowangGourd": 141, "danhuoRobe": 142, "jingangHelm": 143,
    "arhatCassock": 144, "xuehunBlade": 145, "xuehaiArmor": 146, "wanduRing": 147, "duwuMask": 148, "zhaohunCharm": 149, "guiwangBoots": 150, "yushouArmor": 151,
    "yushouWhip": 152, "jinsuanPan": 153, "caishenBoots": 154, "cubChicken": 155, "cubSheep": 156, "cubSilkworm": 157, "cubLizard": 158, "cubTurtle": 159,
  })
  const itemSheet = new Image()
  itemSheet.onload = () => document.documentElement.classList.add('itemsLoaded')
  itemSheet.src = './hd2d/art/ui-items.png'
  const lifeCells = ['coldIronOre','thunderGrass','thunderCopper','sunGinseng','moltenGold','nineLeafZhi','starOre']
  const lifeSheet = new Image()
  lifeSheet.onload = () => document.documentElement.classList.add('lifeLoaded')
  lifeSheet.src = '/hd2d/art/life-items.png'
  // 工具與靈髓共用獨立圖集，載入完成前保留道具表情。
  const toolCells = ['hoeA','hoeB','hoeC','hoeD','hoeE','hoeF','hoeG',
    'pickA','pickB','pickC','pickD','pickE','pickF','pickG','auraFine','auraRare','auraPeak']
  const toolSheet = new Image()
  toolSheet.onload = () => document.documentElement.classList.add('toolsLoaded')
  toolSheet.src = '/hd2d/art/life-tools.png'
  const refineNames = { ingot: '錠', plank: '木板', leather: '皮革', dew: '靈液' }
  const wildCells = ['wood','skin','plank','leather','axe','knife'].flatMap(k => Array.from('ABCDEFG', t => k + t))
  const wildSheet = new Image()
  wildSheet.onload = () => document.documentElement.classList.add('wildLoaded')
  wildSheet.src = '/hd2d/art/life-wild-items.png'
  const gearCells = 'ingotB ingotC ingotD ingotE ingotF ingotG dewA dewB dewC dewD dewE dewF dewG jadeSword waterArmor greenCrown cloudBoots cinnabarCharm frostSword silkRobe moonCrown waveBoots snowCharm sunSword sunArmor solarCrown chaseBoots sunCharm'.split(' ')
  const gearSheet = new Image()
  gearSheet.onload = () => document.documentElement.classList.add('gearLoaded')
  gearSheet.src = '/hd2d/art/life-gear.png'
  const craftCells = ['thunderSpear', 'cloudFan']
  const craftSheet = new Image()
  craftSheet.onload = () => document.documentElement.classList.add('craftLoaded')
  craftSheet.src = '/hd2d/art/craft-weapons.png'
  const qualityLabels = ['凡品','良品','上品','珍品','神品']
  const baseItem = id => ITEMS[id]?.base || id
  const qualityMark = (q, label) => '<span class="grade' + (q || 0) + '">' + esc(label) + '</span>'
  const gearName = id => qualityMark(ITEMS[id].quality, ITEMS[id].name)
  function itemArt(id) {
    const q = ITEMS[id]?.quality
    if (q) return '<span class="gradeFrame grade' + q + '">' + itemArt(baseItem(id)) + '</span>'
    const w = wildCells.indexOf(id)
    if (w >= 0) return '<span class="itemArt wildArt" aria-hidden="true" style="--item-pos:' + w % 7 * 100 / 6 + '% ' + Math.floor(w / 7) * 100 / 5 + '%" data-fallback="' + esc(ITEMS[id].icon) + '"></span>'
    const g = gearCells.indexOf(id)
    if (g >= 0) return '<span class="itemArt gearArt" aria-hidden="true" style="--item-pos:' + g % 7 * 100 / 6 + '% ' + Math.floor(g / 7) * 100 / 3 + '%" data-fallback="' + esc(ITEMS[id].icon) + '"></span>'
    const c = craftCells.indexOf(id)
    if (c >= 0) return `<span class="itemArt craftArt" aria-hidden="true" style="--item-pos:${c * 100}% 0%" data-fallback="${esc(ITEMS[id]?.icon || '')}"></span>`
    const i = toolCells.indexOf(id)
    if (i >= 0) return `<span class="itemArt toolArt" aria-hidden="true" style="--item-pos:${i % 7 * 100 / 6}% ${Math.floor(i / 7) * 50}%" data-fallback="${esc(ITEMS[id].icon)}"></span>`
    const cell = lifeCells.indexOf(id)
    if (cell >= 0) return `<span class="itemArt lifeArt" aria-hidden="true" style="--item-pos:${cell * 100 / 6}% 0%" data-fallback="${esc(ITEMS[id].icon)}"></span>`
    const n = itemCells[id], mapped = Number.isInteger(n)
    const pos = mapped ? '--item-pos:' + (n % 16 * 100 / 15) + '% ' + (Math.floor(n / 16) * 100 / 9) + '%' : ''
    return '<span class="itemArt' + (mapped ? ' mapped' : '') + '" aria-hidden="true" style="' + pos + '" data-fallback="' + esc(ITEMS[id]?.icon || '') + '"></span>'
  }
  function drawItem(ctx, id, x, y, size) {
    const q = ITEMS[id]?.quality
    if (q) {
      drawItem(ctx, baseItem(id), x, y, size)
      ctx.save()
      ctx.strokeStyle = ctx.shadowColor = ['', '#208448','#266bc2','#893baf','#cd920e'][q]
      ctx.shadowBlur = 5
      ctx.lineWidth = 1
      ctx.strokeRect(x-size/2, y-size/2, size, size)
      ctx.restore()
      return
    }
    const w = wildCells.indexOf(id)
    if (w >= 0 && wildSheet.complete && wildSheet.naturalWidth)
      return ctx.drawImage(wildSheet, w % 7 * 96, Math.floor(w / 7) * 96, 96, 96, x-size/2, y-size/2, size, size)
    const g = gearCells.indexOf(id)
    if (g >= 0 && gearSheet.complete && gearSheet.naturalWidth)
      return ctx.drawImage(gearSheet, g % 7 * 96, Math.floor(g / 7) * 96, 96, 96, x-size/2, y-size/2, size, size)
    const c = craftCells.indexOf(id)
    if (c >= 0 && craftSheet.complete && craftSheet.naturalWidth)
      return ctx.drawImage(craftSheet, c * 96, 0, 96, 96, x-size/2, y-size/2, size, size)
    const i = toolCells.indexOf(id)
    if (i >= 0 && toolSheet.complete && toolSheet.naturalWidth)
      return ctx.drawImage(toolSheet, i % 7 * 96, Math.floor(i / 7) * 96, 96, 96, x - size / 2, y - size / 2, size, size)
    const cell = lifeCells.indexOf(id)
    if (cell >= 0 && lifeSheet.complete && lifeSheet.naturalWidth)
      return ctx.drawImage(lifeSheet, cell * 96, 0, 96, 96, x - size / 2, y - size / 2, size, size)
    const n = itemCells[id]
    if (Number.isInteger(n) && itemSheet.complete && itemSheet.naturalWidth) {
      ctx.drawImage(itemSheet, n % 16 * 96, Math.floor(n / 16) * 96, 96, 96, x - size / 2, y - size / 2, size, size)
    } else {
      ctx.save()
      ctx.font = size + 'px sans-serif'
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      ctx.fillText(ITEMS[id]?.icon || '', x, y)
      ctx.restore()
    }
  }

  function itemEffectText(id) {
    const def = ITEMS[id]
    if (!def || !def.effect) return ''
    const pillMul = 1 + sectBonus('pill') // 丹鼎谷加成：回復與修為類丹藥
    return (Array.isArray(def.effect) ? def.effect : [def.effect]).map((e) => {
      switch (e.type) {
        case 'sectHome': return '傳送至本宗駐地，離開時回到主城'
        case 'restoreMp': return `恢復 ${Math.round(e.value * pillMul * mpRatio())} 點靈力`
        case 'restoreHp': return e.value >= 9999 ? '氣血全滿' : `恢復 ${Math.round(e.value * pillMul * hpRatio())} 點氣血`
        case 'restoreAll': return '氣血、靈力全滿'
        case 'addXpPercent': { const req = required(), v = xpGain(req * e.value * pillMul); return `增加 ${v} 點修為（約當前層所需的 ${+(v / req * 100).toFixed(1)}%，不超過圓滿）` }
        case 'buff': return `${e.sec} 息內${BUFF_TEXT[e.stat] ? BUFF_TEXT[e.stat](e.value) : e.stat}`
        case 'breakBonus': return `下一次突破機率 +${Math.round(e.value * 100)}%（不疊加，取最高）`
        case 'stones': return `開出 ${e.min}～${e.max} 靈石`
        case 'jade': return `開出 ${e.min}～${e.max} 仙玉`
        case 'lootbox': return `隨機開出 ${e.rolls} 件寶物`
        case 'hatch': { const g = PET_GRADES[e.grade]; return `孵出${g.label}靈寵（${REALMS[g.minRealm]}～${REALMS[g.maxRealm]}期，資質上限：${REALMS[g.cap]}期）` }
        case 'feedPet': return `餵給出戰靈寵，靈寵修為 +${Math.round(e.value * (1 + sectBonus('petXp')))}`
        case 'stat': return `永久提升${STAT_META[e.stat].label} +${e.value}（${STAT_META[e.stat].fx(e.value)}；已提升 ${statPts(e.stat)} / ${STAT_CAP}）`
        default: return ''
      }
    }).filter(Boolean).join('；')
  }
  function refineUse(id) {
    const { tier, kind } = R.REFINE[id]
    const uses = Object.values(R.CAVE_RECIPES).flat().filter(r => r.mats[id]).map(r => ITEMS[r.item].name)
    return '第 ' + tier + ' 階' + refineNames[kind] + '・可煉製' + uses.slice(0, 3).map(esc).join('、') + (uses.length > 3 ? '等' : '')
  }
  function itemUseText(id) {
    const def = ITEMS[id]
    let t
    if (def.effect) t = `效果：${itemEffectText(id)}`
    else if (R.REFINE[id]) t = refineUse(id)
    else if (def.equip) t = `裝備：${equipText(id)}`
    else if (def.type === 'tool') t = `從背包放入工具袋後，自動用於第 ${R.TOOLS[id].tier} 圈及以下的${R.LIFE[R.TOOLS[id].kind].name}。每次消耗 1 耐久，可在生活面板修理。同款限放一把。`
    else if (def.type === 'seed') t = `種子：到洞府靈田播種，約 ${R.fmtDur(CAVE_CROPS[id].min)}後收成${ITEMS[CAVE_CROPS[id].crop].name}`
    else if (def.type === 'cub') t = `靈獸幼崽：放進洞府獸欄飼養（${CAVE_BEASTS[id].name}）`
    else {
      const users = SECTS.filter((s) => s.quests.some((q) => q.type === 'submit' && q.item === id)).map((s) => s.name)
      t = `材料：無法直接使用，可出售${users.length ? `；${users.join('、')}的宗門任務可上交` : ''}${forgeMatUsers(id) ? '；可在宗門煉器工坊用於煉製裝備' : ''}${Object.values(CAVE_RECIPES).some((l) => l.some((r) => r.mats[id])) || Object.values(CAVE_BEASTS).some((b) => b.feed[id]) ? '；洞府煉丹、煉器、制符或餵養靈獸會用到' : ''}`
    }
    const owner = def.sect && SECTS.find((s) => s.id === def.sect)
    return owner ? `${t}；${owner.name}寶庫可兌換` : t
  }
  // 裝備說明：部位、佩戴境界、加成
  const equipText = (id) => {
    const e = ITEMS[id].equip
    const q = ITEMS[id].quality || 0
    return `${q ? qualityLabels[q] + '加成 ×' + [1,1.06,1.12,1.20,1.30][q].toFixed(2) + '・' : ''}${EQUIP_SLOTS[e.slot].label}・${REALMS[e.req]}期可佩戴・${e.bonuses.map((b) => BONUS_TYPES[b.type](b.value)).join('、')}`
  }
  const itemInfo = (id) => `<p class="xs muted" style="margin-top:2px;line-height:1.6">${ITEMS[id].desc}</p>${lifeSource(id)}<p class="xs" style="margin-top:2px;line-height:1.6;color:var(--accent)">${itemUseText(id)}</p>`
  const randomInt = (min, max) => Math.floor(Math.random() * (max - min + 1)) + min
  const rarityColor = (r) => ({ '普通': 'var(--muted-fg)', '精良': 'var(--primary)', '稀有': 'var(--rare, var(--accent))', '史詩': 'var(--epic, var(--destructive))' }[r] || 'var(--muted-fg)')

  // GM：背包擁有全部物品，各 99999（伺服器存檔上限）；每息補滿，上架拍賣等直接扣數量的動作也不會用完

  /* ---------- 靈寵 ---------- */
  function petTraitLabel(tpl) {
    if (!tpl?.traits?.length || typeof R.petTraitText !== 'function') return ''
    const text = R.petTraitText(tpl)
    return text ? '出戰特色：' + text : ''
  }
  // 出戰時的等效境界不超過玩家本人（資質再高，也只能發揮到主人的境界）

  /* ---------- 靈寵存檔編碼（連線模式用） ----------
   * 伺服器 server.js 存檔只保留固定欄位，inventory 只收「英文字母 key（≤24 字）→ 0~99999 的數字」，
   * 所以連線模式把每隻靈寵編碼成一筆 inventory key 送上去，登入時再解回 state.pets：
   *   key   = 'zqpet' + 境界(a~g) + 層數(a~i) + 出戰(y/n) + uid(6 個小寫字母) + 模板 id
   *   value = 靈寵目前修為
   * 因此 PET_TEMPLATES 的 id 必須是純英文字母、最多 10 字。 */


  // 增加靈寵修為，滿了自動晉層／晉境，直到資質上限

  /* ---------- 裝備 ---------- */


  function skillOffer() {
    return R.skillV2() && localStorage.getItem('skillOffer:' + net.name) === '1'
  }
  function skillPayload(skill, { boss = false } = {}) {
    const data = { skill: skill.id }
    if (!R.skillV2()) return data
    if (skill.id === 'xsKuang') data.offer = skillOffer()
    if (!boss && !skill.effects.some((e) => e.t === 'dmg') && town.target != null) {
      const mob = town.mobs[town.target]
      const target = Number(town.target)
      if (mob && mob.st !== 2 && mob.hp > 0 && Number.isInteger(target)) data.target = target
    }
    return data
  }
  function buffText(k, b, gap = '') {
    if (R.skillV2() && ['venomReady', 'venomGuard', 'beastFree'].includes(k)) return R.BUFF_LABELS[k]
    return (BUFF_LABELS[k] || k) + gap + '+' + Math.round(b.value * 100) + '%'
  }

/* 問道長生 · 共用遊戲規則（前端與伺服器載入同一份）
 *
 * 這個檔案同時被兩邊使用：
 *   - 瀏覽器：index.html 用 <script src="shared/game-rules.js"> 載入，只拿來「顯示」（例如氣血上限、道具說明）
 *   - 伺服器：server.js 用 require('./shared/game-rules.js') 載入，真正「計算並保存」所有結果
 * 要調整數值、新增道具／秘境／宗門，改這個檔案即可，兩邊自動一致（不用再改兩份）。
 * 修改後重新部署伺服器（Render 會自動重新部署），玩家重新整理頁面即可。
 */
(function (root) {
  'use strict'
  // ───── 基礎數值（原 index.html）─────
  const REALMS = ['煉氣', '築基', '金丹', '元嬰', '化神', '渡劫', '大乘']
  const NUM = ['一', '二', '三', '四', '五', '六', '七', '八', '九']
  const MAX_LAYER = 9, CULTIVATE_COST = 5
  /* 氣血／靈力上限：隨境界與層數成長（總層數 lv = 境界 × 9 + 層數 − 1，大乘九層時 lv = 62）
   *   氣血上限 = BASE_HP + lv × HP_PER_LV（煉氣一層 260 → 大乘九層 1500）
   *   靈力上限 = BASE_MP + lv × MP_PER_LV（煉氣一層 120 → 大乘九層 368）
   * 伺服器 server.js 有同一組公式，修改時兩邊要一起改。 */
  const BASE_HP = 260, BASE_MP = 120, HP_PER_LV = 20, MP_PER_LV = 4
  const lvIdx = (realm, layer) => realm * MAX_LAYER + layer - 1
  const hpAt = (realm, layer) => BASE_HP + lvIdx(realm, layer) * HP_PER_LV
  const mpAt = (realm, layer) => BASE_MP + lvIdx(realm, layer) * MP_PER_LV

  // ───── 功法（原 index.html）─────
  /* =========================================================
   * 功法系統
   * 功法分三個品階（grade）：
   *   basic     基礎功法：所有人（含散修）都會，永遠可用
   *   sect      宗門功法：拜入某宗門即自動習得，離開／改投後封存（回到原宗門又可使用）
   *   advanced  高階功法：需在「所屬宗門寶庫」用貢獻兌換（shopCost），兌換後永久習得，但只在該宗門門下才能施展
   * 欄位：
   *   id         唯一識別字串，只能是英文字母、最多 19 字（連線存檔會把已習得功法編碼進背包欄位）
   *   name、element（圖示裡的字）、description
   *   grade      品階（見上）
   *   sect       所屬宗門 id（grade 為 sect／advanced 時必填，須對應 SECTS 的 id）
   *   type       attack 攻伐｜heal 回復｜guard 護體｜buff 增益（僅用於顯示分類）
   *   cost       消耗靈力
   *   cooldown   冷卻（息）
   *   req        施展所需境界（REALMS 索引：0=煉氣期即可，1=築基期…）
   *   shopCost   寶庫兌換所需貢獻（grade 為 advanced 時必填）
   *   effects    效果清單，可組合：
   *                fxDmg(倍率)            戰鬥中對妖獸造成「普通攻擊 × 倍率」傷害（含此效果的功法只能在戰鬥中施展）
   *                fxHeal(比例)           回復氣血上限的 比例
   *                fxMp(比例)             回復靈力上限的 比例
   *                fxBuff(屬性, 數值, 息)  限時增益；屬性：atk 攻擊｜def 減傷｜petAtk 靈寵攻擊｜cultivate 修煉速度
   * ========================================================= */
  const SKILL_GRADES = {
    basic: { label: '基礎', color: 'var(--muted-fg)' },
    sect: { label: '宗門', color: 'var(--primary)' },
    advanced: { label: '高階', color: 'var(--destructive)' },
  }
  const SKILL_TYPES = { attack: '攻伐', heal: '回復', guard: '護體', buff: '增益' }
  const fxDmg = (mult) => ({ t: 'dmg', mult })
  const fxHeal = (pct) => ({ t: 'heal', pct })
  const fxMp = (pct) => ({ t: 'mp', pct })
  const fxBuff = (stat, value, sec) => ({ t: 'buff', stat, value, sec })
  const SKILLS = [
    // ── 基礎功法（散修也會） ──
    { id: 'flame', name: '赤焰訣', element: '火', grade: 'basic', type: 'attack', cost: 12, cooldown: 3, req: 0, description: '凝聚丹火，焚盡妖邪', effects: [fxDmg(1.6)] },
    { id: 'wind', name: '御風術', element: '風', grade: 'basic', type: 'guard', cost: 8, cooldown: 2, req: 0, description: '踏風而行，身輕如燕，閃避來襲之力', effects: [fxBuff('def', 0.25, 15)] },
    { id: 'thunder', name: '九霄雷引', element: '雷', grade: 'basic', type: 'attack', cost: 25, cooldown: 6, req: 0, description: '引動天雷，威震八方', effects: [fxDmg(2.6)] },
    { id: 'water', name: '玄水護體', element: '水', grade: 'basic', type: 'heal', cost: 15, cooldown: 5, req: 0, description: '玄水環身，療傷護體，萬法不侵', effects: [fxHeal(0.15), fxBuff('def', 0.3, 10)] },

    // ── 青雲劍宗 ──
    { id: 'qyJian', name: '青雲劍訣', element: '劍', grade: 'sect', sect: 'qingyun', type: 'attack', cost: 14, cooldown: 3, req: 0, description: '宗門入門劍訣，劍氣縱橫三尺', effects: [fxDmg(1.8)] },
    { id: 'qyGang', name: '劍罡訣', element: '罡', grade: 'sect', sect: 'qingyun', type: 'guard', cost: 12, cooldown: 8, req: 0, description: '以劍氣凝成罡罩護身', effects: [fxBuff('def', 0.3, 20)] },
    { id: 'qyWanjian', name: '萬劍歸宗', element: '劍', grade: 'advanced', sect: 'qingyun', type: 'attack', cost: 40, cooldown: 10, req: 1, shopCost: 1500, description: '萬道劍影同出，鎮宗絕學', effects: [fxDmg(3.6)] },
    { id: 'qyFeixian', name: '天外飛仙', element: '仙', grade: 'advanced', sect: 'qingyun', type: 'attack', cost: 70, cooldown: 18, req: 2, shopCost: 3500, description: '人劍合一，一劍破天，劍意加身', effects: [fxDmg(5.6), fxBuff('atk', 0.3, 15)] },

    // ── 玄天道宮 ──
    { id: 'xtTuna', name: '太清吐納', element: '清', grade: 'sect', sect: 'xuantian', type: 'heal', cost: 10, cooldown: 30, req: 0, description: '吐納天地清氣，小耗靈力換取更多回氣', effects: [fxMp(0.12)] },
    { id: 'xtLei', name: '紫霄神雷', element: '雷', grade: 'sect', sect: 'xuantian', type: 'attack', cost: 16, cooldown: 4, req: 0, description: '道門正宗雷法', effects: [fxDmg(2.0)] },
    { id: 'xtZhao', name: '玄天靈罩', element: '罩', grade: 'advanced', sect: 'xuantian', type: 'guard', cost: 45, cooldown: 14, req: 1, shopCost: 1500, description: '道宮護山靈罩縮影，療傷並大幅減傷', effects: [fxHeal(0.4), fxBuff('def', 0.4, 20)] },
    { id: 'xtSanhua', name: '三花聚頂', element: '花', grade: 'advanced', sect: 'xuantian', type: 'buff', cost: 30, cooldown: 25, req: 2, shopCost: 3500, description: '精氣神三花聚頂，回氣並大幅提升攻擊', effects: [fxMp(0.2), fxBuff('atk', 0.6, 30)] },

    // ── 丹鼎谷 ──
    { id: 'ddHui', name: '回春訣', element: '春', grade: 'sect', sect: 'danding', type: 'heal', cost: 14, cooldown: 6, req: 0, description: '丹道生機之術，催動草木精華療傷', effects: [fxHeal(0.25)] },
    { id: 'ddHuo', name: '丹火焚天', element: '火', grade: 'sect', sect: 'danding', type: 'attack', cost: 16, cooldown: 4, req: 0, description: '以煉丹地火焚敵', effects: [fxDmg(1.9)] },
    { id: 'ddHuan', name: '九轉還魂訣', element: '魂', grade: 'advanced', sect: 'danding', type: 'heal', cost: 40, cooldown: 16, req: 1, shopCost: 1500, description: '九轉丹道秘術，氣血靈力同回', effects: [fxHeal(0.6), fxMp(0.15)] },
    { id: 'ddZhen', name: '煉丹真火', element: '爐', grade: 'advanced', sect: 'danding', type: 'attack', cost: 60, cooldown: 14, req: 2, shopCost: 3500, description: '谷主所傳本命真火，焚敵並反哺自身', effects: [fxDmg(4.2), fxHeal(0.1)] },

    // ── 金剛寺 ──
    { id: 'jgShen', name: '金剛護體', element: '金', grade: 'sect', sect: 'jingang', type: 'guard', cost: 12, cooldown: 8, req: 0, description: '運轉金剛不壞神功', effects: [fxBuff('def', 0.35, 20)] },
    { id: 'jgQuan', name: '羅漢拳', element: '拳', grade: 'sect', sect: 'jingang', type: 'attack', cost: 14, cooldown: 3, req: 0, description: '剛猛樸實的佛門拳法', effects: [fxDmg(1.8)] },
    { id: 'jgBu', name: '不動明王身', element: '王', grade: 'advanced', sect: 'jingang', type: 'guard', cost: 45, cooldown: 18, req: 1, shopCost: 1500, description: '心如不動，金身巍然，並回復氣血', effects: [fxBuff('def', 0.5, 25), fxHeal(0.2)] },
    { id: 'jgZhang', name: '大力金剛掌', element: '掌', grade: 'advanced', sect: 'jingang', type: 'attack', cost: 65, cooldown: 14, req: 2, shopCost: 3500, description: '一掌開碑裂石，鎮寺神功', effects: [fxDmg(4.8)] },

    // ── 血煞宗 ──
    { id: 'xsYing', name: '血影斬', element: '血', grade: 'sect', sect: 'xuesha', type: 'attack', cost: 15, cooldown: 3, req: 0, description: '化作血影一斬，飲血回氣', effects: [fxDmg(1.9), fxHeal(0.05)] },
    { id: 'xsKuang', name: '嗜血狂化', element: '狂', grade: 'sect', sect: 'xuesha', type: 'buff', cost: 14, cooldown: 12, req: 0, description: '激發嗜血本能，攻擊大增', effects: [fxBuff('atk', 0.4, 20)] },
    { id: 'xsHai', name: '血海滔天', element: '海', grade: 'advanced', sect: 'xuesha', type: 'attack', cost: 45, cooldown: 10, req: 1, shopCost: 1500, description: '血海翻湧淹沒敵人，吸取其精血', effects: [fxDmg(3.8), fxHeal(0.15)] },
    { id: 'xsGui', name: '萬血歸元', element: '元', grade: 'advanced', sect: 'xuesha', type: 'buff', cost: 70, cooldown: 22, req: 2, shopCost: 3500, description: '萬千血魂歸體，攻擊暴漲並大幅療傷', effects: [fxBuff('atk', 0.8, 25), fxHeal(0.3)] },

    // ── 萬毒門 ──
    { id: 'wdYan', name: '蝕骨毒煙', element: '毒', grade: 'sect', sect: 'wandu', type: 'attack', cost: 14, cooldown: 3, req: 0, description: '釋放蝕骨毒煙', effects: [fxDmg(1.8)] },
    { id: 'wdGu', name: '蠱蟲護身', element: '蠱', grade: 'sect', sect: 'wandu', type: 'guard', cost: 14, cooldown: 10, req: 0, description: '驅蠱蟲環繞周身，兼具攻守', effects: [fxBuff('def', 0.25, 20), fxBuff('atk', 0.15, 20)] },
    { id: 'wdXin', name: '萬蠱噬心', element: '蠱', grade: 'advanced', sect: 'wandu', type: 'attack', cost: 42, cooldown: 10, req: 1, shopCost: 1500, description: '萬蠱齊出噬心奪魄', effects: [fxDmg(3.7)] },
    { id: 'wdBu', name: '百毒不侵身', element: '毒', grade: 'advanced', sect: 'wandu', type: 'guard', cost: 65, cooldown: 22, req: 2, shopCost: 3500, description: '以毒養身，毒功大成，攻守皆強', effects: [fxBuff('def', 0.5, 30), fxBuff('atk', 0.3, 30)] },

    // ── 幽冥殿 ──
    { id: 'ymZhua', name: '幽冥鬼爪', element: '冥', grade: 'sect', sect: 'youming', type: 'attack', cost: 15, cooldown: 3, req: 0, description: '鬼爪撕裂神魂', effects: [fxDmg(1.9)] },
    { id: 'ymShi', name: '噬魂訣', element: '魂', grade: 'sect', sect: 'youming', type: 'heal', cost: 8, cooldown: 30, req: 0, description: '吞噬殘魂以補自身，略耗靈力', effects: [fxMp(0.10), fxHeal(0.05)] },
    { id: 'ymYu', name: '九幽鬼域', element: '域', grade: 'advanced', sect: 'youming', type: 'attack', cost: 45, cooldown: 11, req: 1, shopCost: 1500, description: '展開九幽鬼域，萬鬼噬敵', effects: [fxDmg(3.9)] },
    { id: 'ymLun', name: '輪迴印', element: '印', grade: 'advanced', sect: 'youming', type: 'attack', cost: 70, cooldown: 18, req: 2, shopCost: 3500, description: '引生死輪迴之力轟擊，並汲取其生機', effects: [fxDmg(5.2), fxHeal(0.2)] },

    // ── 萬獸山莊 ──
    { id: 'ysYu', name: '馭獸訣', element: '獸', grade: 'sect', sect: 'yushou', type: 'buff', cost: 12, cooldown: 15, req: 0, description: '與靈寵心神相通，靈寵攻擊大增', effects: [fxBuff('petAtk', 0.4, 30)] },
    { id: 'ysHou', name: '獸王咆哮', element: '吼', grade: 'sect', sect: 'yushou', type: 'attack', cost: 16, cooldown: 4, req: 0, description: '一聲咆哮震敵膽，靈寵士氣大振', effects: [fxDmg(1.7), fxBuff('petAtk', 0.2, 15)] },
    { id: 'ysBen', name: '百獸奔騰', element: '奔', grade: 'advanced', sect: 'yushou', type: 'attack', cost: 45, cooldown: 12, req: 1, shopCost: 1500, description: '百獸奔騰踐踏，靈寵同受鼓舞', effects: [fxDmg(3.5), fxBuff('petAtk', 0.5, 20)] },
    { id: 'ysLong', name: '祖龍附體', element: '龍', grade: 'advanced', sect: 'yushou', type: 'buff', cost: 70, cooldown: 25, req: 2, shopCost: 3500, description: '祖龍之魂附體，人寵攻擊大增並療傷', effects: [fxBuff('atk', 0.6, 30), fxBuff('petAtk', 0.8, 30), fxHeal(0.2)] },

    // ── 萬寶商盟 ──
    { id: 'wbBiao', name: '金錢鏢', element: '鏢', grade: 'sect', sect: 'wanbao', type: 'attack', cost: 14, cooldown: 3, req: 0, description: '以金錢鏢暗器傷敵', effects: [fxDmg(1.7)] },
    { id: 'wbHu', name: '破財消災', element: '財', grade: 'sect', sect: 'wanbao', type: 'guard', cost: 12, cooldown: 9, req: 0, description: '財氣護體，消災解厄', effects: [fxBuff('def', 0.3, 20)] },
    { id: 'wbCai', name: '天降橫財', element: '財', grade: 'advanced', sect: 'wanbao', type: 'attack', cost: 42, cooldown: 10, req: 1, shopCost: 1500, description: '萬貫銅錢從天而降砸向敵人', effects: [fxDmg(3.6)] },
    { id: 'wbBao', name: '萬寶護體', element: '寶', grade: 'advanced', sect: 'wanbao', type: 'guard', cost: 65, cooldown: 22, req: 2, shopCost: 3500, description: '祭出萬寶護身，攻守兼備', effects: [fxBuff('def', 0.45, 30), fxBuff('atk', 0.4, 30)] },
  ]

  // 【RO 戰鬥】攻伐功法的詠唱時間 cast（秒）、射程 range（格）、範圍半徑 aoe（格，0 = 單體）。
  // 近身功法瞬發、射程短；範圍功法要點地面施放，對半徑內每隻妖獸造成 75% 傷害（最多 8 隻）。
  const RO_MELEE = ['qyJian', 'jgQuan', 'jgZhang', 'xsYing', 'ymZhua']
  const RO_AOE = ['thunder', 'qyWanjian', 'xsHai', 'wdYan', 'wdXin', 'ymYu', 'ysBen', 'wbCai']
  const RO_AOE_SCALE = 0.75, RO_AOE_MAX = 8
  for (const k of SKILLS) {
    const d = k.effects.find((e) => e.t === 'dmg'); if (!d) continue
    const melee = RO_MELEE.includes(k.id)
    k.cast = melee ? 0 : Math.round((0.3 + d.mult * 0.25) * 10) / 10
    k.range = melee ? 2.2 : 7
    k.aoe = RO_AOE.includes(k.id) ? 2.5 : 0
  }

  // ───── 屬性（原 index.html）─────
  /* 角色屬性（僅顯示用，value 建議填 0-100 之間） */
  const ATTRIBUTES = [
    { stat: 'root', label: '根骨', value: 78, hint: '影響氣血上限' },
    { stat: 'insight', label: '悟性', value: 91, hint: '影響擊殺妖獸獲得的修為' },
    { stat: 'soul', label: '神識', value: 64, hint: '影響功法威力' },
    { stat: 'luck', label: '氣運', value: 52, hint: '影響突破機率' },
  ]
  /* 屬性丹藥：每項屬性靠丹藥最多提升 STAT_CAP 點（記在 state.attrs），每 1 點的實際效果見 per：
   *   根骨 +1%氣血上限｜悟性 +1%修煉速度｜神識 +1%功法傷害與回復｜氣運 +0.3%突破機率
   * 連線存檔把 state.attrs 編碼成背包欄位 'zqstat' + 屬性名（伺服器計算氣血上限時會讀 zqstatroot，要改根骨公式請兩邊一起改）。 */
  const STAT_CAP = 30
  const STAT_META = {
    root: { label: '根骨', per: 0.01, fx: (n) => `氣血上限 +${n}%` },
    insight: { label: '悟性', per: 0.01, fx: (n) => `打怪修為 +${n}%` },
    soul: { label: '神識', per: 0.01, fx: (n) => `功法傷害與回復 +${n}%` },
    luck: { label: '氣運', per: 0.003, fx: (n) => `突破機率 +${+(n * 0.3).toFixed(1)}%` },
  }

  // ───── 匯率（原 index.html）─────
  const JADE_RATE = 500 // 靈石兌換仙玉的匯率（幾靈石 = 1 仙玉）

  // ───── 道具（原 index.html）─────
  /* =========================================================
   * 道具總覽：背包／交易所／拍賣場共用這份清單
   * 新增道具只要在這個物件裡加一筆資料，key 就是道具 id。欄位：
   *   name     名稱
   *   icon     圖示（直接用一個 emoji）
   *   type     'pill' 丹藥 或 'material' 材料（目前只影響分類，非必填邏輯）
   *   rarity   稀有度：'普通' / '精良' / '稀有' / '史詩'（會決定文字顏色）
   *   sell     出售價格（靈石），背包、交易所出售都會用這個數字
   *   buy      購買價格（選填）：有填才會出現在「交易所」的仙品鋪
   *   currency 購買幣別（選填）：'jade' 用仙玉購買，不填預設用靈石
   *   effect   使用效果（選填）：沒有 effect 代表此道具不能使用、只能出售
   *            { type: 'restoreMp', value: 40 }        → 使用後恢復 40 點靈力
   *            { type: 'restoreHp', value: 80 }        → 恢復 80 點氣血（9999 = 補滿）
   *            { type: 'restoreAll' }                  → 氣血、靈力全滿
   *            { type: 'addXpPercent', value: 0.3 }    → 使用後增加目前層數 30% 修為
   *            { type: 'buff', stat, value, sec }      → 限時增益，stat：atk 攻擊／def 減傷／cultivate 修煉速度／petAtk 靈寵攻擊
   *            { type: 'breakBonus', value: 0.15 }     → 下一次突破機率 +15%（不疊加，取最高）
   *            { type: 'stones', min, max }            → 開出靈石；{ type: 'jade', min, max } 開出仙玉
   *            { type: 'lootbox', rolls }              → 從 LOOTBOX_POOL 抽 rolls 次
   *            { type: 'stat', stat, value }           → 永久提升屬性（stat：root 根骨／insight 悟性／soul 神識／luck 氣運，上限見 STAT_CAP）
   *   說明文字 desc 只寫風味描述，不要寫數值；「效果：…」那一行由 itemEffectText() 依 effect 自動產生（含實際數值），所以不會對不上。
   *            effect 也可以是陣列，一次套用多種效果
   *   sect     宗門專屬（選填）：填宗門 id，只能在該宗門寶庫用貢獻兌換
   *   desc     說明文字
   *   道具 id 只能用英文字母（連線伺服器只接受英文字母的道具 id）
   * 注意：SHOP_ITEMS 清單中的道具（可在交易所直接買到的）無法在拍賣場上架。
   * ========================================================= */
  const ITEMS = {
    coldIronOre: { name: '寒鐵礦', icon: '🧊', type: 'material', rarity: '稀有', sell: 55, desc: '深埋雪脈，可淬出寒鐵精華' },
    thunderGrass: { name: '雷心草', icon: '🌾', type: 'material', rarity: '稀有', sell: 60, desc: '葉心蓄雷，可引雷入符' },
    thunderCopper: { name: '雷紋銅', icon: '🟠', type: 'material', rarity: '稀有', sell: 65, desc: '銅面生有雷紋，研粉可製符' },
    sunGinseng: { name: '赤陽參', icon: '🥕', type: 'material', rarity: '史詩', sell: 75, desc: '吸飽日華的靈參，可助破境' },
    moltenGold: { name: '熔金石', icon: '🌋', type: 'material', rarity: '史詩', sell: 80, desc: '蘊有地火，可熔煉隕礦' },
    nineLeafZhi: { name: '九葉仙芝', icon: '🍄', type: 'material', rarity: '史詩', sell: 95, desc: '九葉俱全，可煉成仙芝液' },
    starOre: { name: '星隕礦', icon: '☄️', type: 'material', rarity: '史詩', sell: 100, desc: '墜自天外，可提煉星辰鐵' },
    qi: { name: '回氣丹', icon: '💊', type: 'pill', rarity: '普通', sell: 15, buy: 40, currency: 'stones', effect: { type: 'restoreMp', value: 40 }, desc: '以靈草煉成的基礎丹藥，服後靈力緩緩回流' },
    foundation: { name: '培元丹', icon: '🧪', type: 'pill', rarity: '精良', sell: 60, noAuction: true, effect: { type: 'addXpPercent', value: 0.20 }, desc: '固本培元的丹藥，助修士穩固根基' },
    spiritGrass: { name: '靈草', icon: '🌿', type: 'material', rarity: '普通', sell: 8, desc: '生長於靈氣濃郁之地的草藥，煉丹常用材料' },
    beastHide: { name: '靈獸皮', icon: '🦴', type: 'material', rarity: '普通', sell: 12, desc: '堅韌的靈獸毛皮，可用於製作法袍' },
    demonCore: { name: '妖丹', icon: '🔴', type: 'material', rarity: '精良', sell: 35, desc: '妖獸體內凝結的靈力結晶，煉丹煉器皆可用' },
    jadeSlip: { name: '破損玉簡', icon: '📜', type: 'material', rarity: '稀有', sell: 80, desc: '殘缺的功法玉簡，或許藏有秘密' },
    // 【奇遇】稀有獎勵：effect contribution → 有宗門時增加宗門貢獻；散修不能使用
    canye: { name: '功法殘頁', icon: '📃', type: 'treasure', rarity: '稀有', sell: 120, effect: { type: 'contribution', value: 80 }, noAuction: true, desc: '奇遇所得的上古功法殘頁，交由宗門長老參詳，可記一份功勞（不可拍賣）' },
    thunderCrystal: { name: '雷晶', icon: '⚡', type: 'material', rarity: '史詩', sell: 220, desc: '蘊含天雷之力的罕見晶石' },
    // ── 靈寵相關道具 ──
    //   effect { type: 'hatch', grade }   → 孵化靈獸蛋，grade 對應 PET_GRADES 的 key
    //   effect { type: 'feedPet', value } → 餵食靈寵，增加靈寵修為 value 點（背包「使用」= 餵給出戰靈寵）
    commonEgg: { name: '普通靈獸蛋', icon: '🥚', type: 'egg', rarity: '精良', sell: 150, buy: 600, currency: 'stones', effect: { type: 'hatch', grade: 'common' }, desc: '凡品靈獸所產之蛋，隱隱有生機流動' },
    advancedEgg: { name: '高級靈獸蛋', icon: '🪺', type: 'egg', rarity: '稀有', sell: 400, effect: { type: 'hatch', grade: 'advanced' }, desc: '秘境妖獸遺落的靈獸蛋，靈氣氤氳' },
    divineEgg: { name: '神獸蛋', icon: '🌟', type: 'egg', rarity: '史詩', sell: 2000, effect: { type: 'hatch', grade: 'divine' }, desc: '世界王魔蛟守護的上古神獸蛋，通體流轉神光' },
    commonFeed: { name: '普通寵物飼料', icon: '🌾', type: 'feed', rarity: '普通', sell: 8, buy: 30, currency: 'stones', effect: { type: 'feedPet', value: 40 }, desc: '靈寵愛吃的基礎飼料' },
    advancedFeed: { name: '高級寵物飼料', icon: '🍖', type: 'feed', rarity: '精良', sell: 60, effect: { type: 'feedPet', value: 400 }, desc: '精選靈材調製的飼料，秘境妖獸機率掉落' },
    divineFeed: { name: '神級寵物飼料', icon: '🍑', type: 'feed', rarity: '史詩', sell: 400, effect: { type: 'feedPet', value: 3000 }, desc: '神獸亦為之垂涎的珍饈，討伐世界王機率掉落' },

    // ── 丹藥・符籙 ──
    hpPill: { name: '療傷丹', icon: '🩹', type: 'pill', rarity: '普通', sell: 12, buy: 35, currency: 'stones', effect: { type: 'restoreHp', value: 80 }, desc: '行走江湖必備的療傷良藥' },
    bigQi: { name: '聚靈丹', icon: '🔵', type: 'pill', rarity: '精良', sell: 30, buy: 90, currency: 'stones', effect: { type: 'restoreMp', value: 120 }, desc: '聚攏天地靈氣的丹藥，服後靈力充盈' },
    huichun: { name: '回春丹', icon: '🌸', type: 'pill', rarity: '精良', sell: 60, buy: 160, currency: 'stones', effect: { type: 'restoreAll' }, desc: '枯木逢春之效，傷勢與耗損一併消除' },
    bigHpPill: { name: '九轉還魂丹', icon: '💖', type: 'pill', rarity: '稀有', sell: 150, effect: { type: 'restoreHp', value: 9999 }, desc: '起死回生的至寶丹藥' },
    xisui: { name: '洗髓丹', icon: '💠', type: 'pill', rarity: '稀有', sell: 200, effect: { type: 'addXpPercent', value: 0.5 }, desc: '洗經伐髓，煥發修為' },
    ningyuan: { name: '凝元丹', icon: '🔮', type: 'pill', rarity: '史詩', sell: 500, effect: { type: 'addXpPercent', value: 1.0 }, desc: '凝聚元氣的珍稀丹藥' },
    pojing: { name: '破境丹', icon: '🌀', type: 'pill', rarity: '稀有', sell: 180, effect: { type: 'breakBonus', value: 0.15 }, desc: '輔助衝擊瓶頸的丹藥' },
    dujie: { name: '渡劫靈符', icon: '🧧', type: 'talisman', rarity: '史詩', sell: 600, effect: { type: 'breakBonus', value: 0.3 }, desc: '以雷符護持，助渡難關的靈符' },
    kuangbao: { name: '狂暴丹', icon: '😤', type: 'pill', rarity: '精良', sell: 50, effect: { type: 'buff', stat: 'atk', value: 0.3, sec: 120 }, desc: '激發血氣的猛藥，服後戰意高昂' },
    jinzhong: { name: '金鐘符', icon: '🔔', type: 'talisman', rarity: '精良', sell: 50, effect: { type: 'buff', stat: 'def', value: 0.3, sec: 120 }, desc: '符成金鐘罩體，抵禦外傷' },
    sectScroll: { name: '宗門回程符', icon: '📜', type: 'talisman', rarity: '普通', sell: 0, effect: { type: 'sectHome' }, noAuction: true, desc: '使用後立即回到本宗駐地，離開時回到主城。限本宗弟子使用（不可拍賣）' },
    wudaoTea: { name: '悟道茶', icon: '🍵', type: 'pill', rarity: '稀有', sell: 120, effect: { type: 'buff', stat: 'cultivate', value: 0.5, sec: 300 }, desc: '悟道古樹所產茶葉，飲之神思清明' },
    lingzhi: { name: '千年靈芝', icon: '🍄', type: 'pill', rarity: '稀有', sell: 260, effect: [{ type: 'restoreAll' }, { type: 'addXpPercent', value: 0.2 }], desc: '千年靈芝，補益氣血與修為' },
    beastPill: { name: '獸元丹', icon: '🟤', type: 'feed', rarity: '精良', sell: 40, effect: { type: 'feedPet', value: 150 }, desc: '以妖獸內丹煉成，靈寵視若珍饈' },
    // ── 增加角色能力的丹藥（永久提升「角色」分頁的四項屬性，每項最多靠丹藥提升 STAT_CAP 點） ──
    //   effect { type: 'stat', stat: 'root'|'insight'|'soul'|'luck', value }  → 永久 +value 點；陣列可一次提升多項
    zhuanggu: { name: '壯骨丹', icon: '💪', type: 'pill', rarity: '精良', sell: 50, buy: 4, currency: 'jade', effect: { type: 'stat', stat: 'root', value: 1 }, desc: '強筋健骨的丹藥，藥力化入根基，永久有效' },
    kaiqiao: { name: '開竅丹', icon: '🧠', type: 'pill', rarity: '精良', sell: 50, buy: 4, currency: 'jade', effect: { type: 'stat', stat: 'insight', value: 1 }, desc: '開啟靈竅的丹藥，服後頓覺靈台清明，永久有效' },
    ningshen: { name: '凝神丹', icon: '👁️', type: 'pill', rarity: '精良', sell: 50, buy: 4, currency: 'jade', effect: { type: 'stat', stat: 'soul', value: 1 }, desc: '淬鍊神識的丹藥，服後神念更為凝練，永久有效' },
    zhuanyun: { name: '轉運丹', icon: '🍀', type: 'pill', rarity: '精良', sell: 50, buy: 4, currency: 'jade', effect: { type: 'stat', stat: 'luck', value: 1 }, desc: '逆轉氣數的丹藥，服後福緣漸豐，永久有效' },
    cuiguDan: { name: '淬骨靈丹', icon: '🏋️', type: 'pill', rarity: '稀有', sell: 220, effect: { type: 'stat', stat: 'root', value: 3 }, desc: '以妖獸精血與靈藥淬鍊筋骨的靈丹，永久有效' },
    tongmingDan: { name: '通明靈丹', icon: '💡', type: 'pill', rarity: '稀有', sell: 220, effect: { type: 'stat', stat: 'insight', value: 3 }, desc: '服後道心通明、觸類旁通的靈丹，永久有效' },
    tongshenDan: { name: '通神靈丹', icon: '🔭', type: 'pill', rarity: '稀有', sell: 220, effect: { type: 'stat', stat: 'soul', value: 3 }, desc: '拓展神識疆域的靈丹，永久有效' },
    tianmingDan: { name: '天命靈丹', icon: '🎲', type: 'pill', rarity: '稀有', sell: 220, effect: { type: 'stat', stat: 'luck', value: 3 }, desc: '竊取一線天機的靈丹，永久有效' },
    wuxingDan: { name: '五行造化丹', icon: '🌈', type: 'pill', rarity: '史詩', sell: 900, effect: [{ type: 'stat', stat: 'root', value: 2 }, { type: 'stat', stat: 'insight', value: 2 }, { type: 'stat', stat: 'soul', value: 2 }, { type: 'stat', stat: 'luck', value: 2 }], desc: '五行調和、奪天地造化的神丹，四項屬性同時精進，永久有效' },
    // ── 錦囊・寶箱 ──
    stonePouch: { name: '靈石袋', icon: '👝', type: 'bag', rarity: '精良', sell: 50, effect: { type: 'stones', min: 100, max: 500 }, desc: '內藏靈石的錦囊' },
    jadePouch: { name: '仙玉袋', icon: '👛', type: 'bag', rarity: '稀有', sell: 100, effect: { type: 'jade', min: 1, max: 5 }, desc: '內藏仙玉的錦囊' },
    treasureBox: { name: '秘境寶箱', icon: '🎁', type: 'bag', rarity: '稀有', sell: 120, effect: { type: 'lootbox', rolls: 2 }, desc: '秘境中的寶箱，內藏各式寶物' },
    // ── 材料（可出售，或上交宗門任務） ──
    wolfFang: { name: '狼牙', icon: '🦷', type: 'material', rarity: '普通', sell: 10, desc: '赤血狼的獠牙，鋒利異常' },
    batWing: { name: '蝠翼', icon: '🪽', type: 'material', rarity: '普通', sell: 10, desc: '夜魘蝠的翼膜，可入毒藥' },
    blackIron: { name: '玄鐵', icon: '⚙️', type: 'material', rarity: '精良', sell: 30, desc: '沉重的黑色礦石，鑄劍良材' },
    beastBlood: { name: '妖獸精血', icon: '🩸', type: 'material', rarity: '精良', sell: 35, desc: '妖獸心頭精血，蘊含旺盛生機' },
    tigerBone: { name: '虎骨', icon: '🦴', type: 'material', rarity: '精良', sell: 40, desc: '玄紋妖虎之骨，可煉強筋健骨之藥' },
    snakeGall: { name: '蛇膽', icon: '🟢', type: 'material', rarity: '精良', sell: 45, desc: '赤焰蛟的膽囊，至苦亦至補' },
    golemCore: { name: '傀儡核心', icon: '🔩', type: 'material', rarity: '稀有', sell: 70, desc: '驅動岩甲傀儡的陣法核心' },
    spiritJade: { name: '靈玉', icon: '🟩', type: 'material', rarity: '稀有', sell: 75, desc: '溫潤含靈的美玉，可用於佈陣' },
    fireLotus: { name: '火蓮', icon: '🪷', type: 'material', rarity: '稀有', sell: 90, desc: '生於地火之中的蓮花，煉丹聖品' },
    soulFire: { name: '幽魂火', icon: '👻', type: 'material', rarity: '稀有', sell: 85, desc: '飄忽不定的冥火，鬼道修士視為至寶' },
    iceSilk: { name: '冰蠶絲', icon: '🧵', type: 'material', rarity: '稀有', sell: 95, desc: '寒淵冰蠶所吐之絲，水火不侵' },
    ancientCoin: { name: '上古銅錢', icon: '🪙', type: 'material', rarity: '稀有', sell: 100, desc: '鑄有失傳文字的古錢，商盟高價收購' },
    inkPearl: { name: '墨珠', icon: '⚫', type: 'material', rarity: '稀有', sell: 140, desc: '深淵章鬼體內凝成的墨色寶珠' },
    starIron: { name: '星辰鐵', icon: '🌠', type: 'material', rarity: '史詩', sell: 200, desc: '天外隕鐵，煉製飛劍的無上材料' },
    phoenixFeather: { name: '鳳羽', icon: '🪶', type: 'material', rarity: '史詩', sell: 240, desc: '赤羽幻鳳的尾羽，餘溫不散' },
    dragonScale: { name: '蛟龍鱗', icon: '🐲', type: 'material', rarity: '史詩', sell: 260, desc: '赤焰蛟逆鱗，堅逾精鋼' },

    // ── 宗門專屬天材地寶（只能在所屬宗門寶庫用貢獻兌換） ──
    jianxinStone: { name: '劍心石', icon: '🗡️', type: 'treasure', rarity: '稀有', sell: 150, sect: 'qingyun', effect: { type: 'buff', stat: 'atk', value: 0.4, sec: 300 }, desc: '劍意凝石，持之劍意沛然' },
    qingmingPill: { name: '青冥劍丸', icon: '🟦', type: 'treasure', rarity: '稀有', sell: 250, sect: 'qingyun', effect: { type: 'addXpPercent', value: 0.6 }, desc: '以劍氣淬鍊的丹丸' },
    wanjianSlip: { name: '萬劍歸宗玉簡', icon: '📘', type: 'treasure', rarity: '史詩', sell: 400, sect: 'qingyun', effect: { type: 'breakBonus', value: 0.25 }, desc: '開山祖師劍意所留的玉簡' },
    taiqingDew: { name: '太清靈露', icon: '💧', type: 'treasure', rarity: '稀有', sell: 150, sect: 'xuantian', effect: { type: 'buff', stat: 'cultivate', value: 1.0, sec: 300 }, desc: '道宮靈露，飲之心神澄明' },
    xuantianFruit: { name: '玄天道果', icon: '🍐', type: 'treasure', rarity: '史詩', sell: 350, sect: 'xuantian', effect: { type: 'addXpPercent', value: 1.0 }, desc: '道宮古樹千年一結的道果' },
    zifuTalisman: { name: '紫府仙籙', icon: '📜', type: 'treasure', rarity: '史詩', sell: 450, sect: 'xuantian', effect: { type: 'breakBonus', value: 0.3 }, desc: '紫府仙籙，護持道心' },
    baicaoMarrow: { name: '百草靈髓', icon: '🌱', type: 'treasure', rarity: '稀有', sell: 150, sect: 'danding', effect: [{ type: 'restoreAll' }, { type: 'addXpPercent', value: 0.3 }], desc: '百草精華凝成的靈髓' },
    jiuzhuanPill: { name: '九轉金丹', icon: '🟡', type: 'treasure', rarity: '史詩', sell: 450, sect: 'danding', effect: { type: 'addXpPercent', value: 1.5 }, desc: '丹鼎谷鎮谷之丹' },
    zaohuaPill: { name: '造化丹', icon: '☯️', type: 'treasure', rarity: '史詩', sell: 400, sect: 'danding', effect: { type: 'breakBonus', value: 0.3 }, desc: '奪天地造化的丹藥' },
    sheli: { name: '舍利子', icon: '📿', type: 'treasure', rarity: '稀有', sell: 150, sect: 'jingang', effect: { type: 'buff', stat: 'def', value: 0.5, sec: 300 }, desc: '高僧坐化所留的舍利' },
    bodhiSeed: { name: '金剛菩提', icon: '🟠', type: 'treasure', rarity: '稀有', sell: 250, sect: 'jingang', effect: [{ type: 'restoreAll' }, { type: 'addXpPercent', value: 0.4 }], desc: '金剛菩提樹所結的種子' },
    budongTalisman: { name: '不動明王符', icon: '🛕', type: 'treasure', rarity: '史詩', sell: 400, sect: 'jingang', effect: { type: 'breakBonus', value: 0.25 }, desc: '心如不動，貼身護持的明王符' },
    bloodSoulBead: { name: '血魂珠', icon: '🔻', type: 'treasure', rarity: '稀有', sell: 150, sect: 'xuesha', effect: { type: 'buff', stat: 'atk', value: 0.5, sec: 180 }, desc: '凝聚萬千血魂的寶珠' },
    xueshaEssence: { name: '血煞精元', icon: '🫀', type: 'treasure', rarity: '史詩', sell: 280, sect: 'xuesha', effect: { type: 'addXpPercent', value: 0.8 }, desc: '血煞宗秘煉的血煞精元' },
    huaxuePill: { name: '化血神丹', icon: '💉', type: 'treasure', rarity: '稀有', sell: 200, sect: 'xuesha', effect: [{ type: 'restoreHp', value: 9999 }, { type: 'buff', stat: 'atk', value: 0.3, sec: 300 }], desc: '血煞宗化血療傷之丹' },
    guKing: { name: '萬毒蠱王', icon: '🦂', type: 'treasure', rarity: '稀有', sell: 200, sect: 'wandu', effect: { type: 'buff', stat: 'atk', value: 0.35, sec: 600 }, desc: '萬蠱相殘所剩之王' },
    biXuePill: { name: '碧血毒丹', icon: '🧫', type: 'treasure', rarity: '史詩', sell: 260, sect: 'wandu', effect: { type: 'addXpPercent', value: 0.7 }, desc: '以毒攻毒煉成的碧血毒丹' },
    wuduBead: { name: '五毒珠', icon: '🟣', type: 'treasure', rarity: '稀有', sell: 200, sect: 'wandu', effect: { type: 'buff', stat: 'def', value: 0.4, sec: 600 }, desc: '五毒凝珠，百毒不侵' },
    ghostFire: { name: '九幽鬼火', icon: '🔥', type: 'treasure', rarity: '史詩', sell: 450, sect: 'youming', effect: { type: 'breakBonus', value: 0.35 }, desc: '九幽之下的鬼火，燃燒心魔' },
    samsaraFruit: { name: '輪迴果', icon: '🍇', type: 'treasure', rarity: '史詩', sell: 400, sect: 'youming', effect: { type: 'addXpPercent', value: 1.2 }, desc: '生於忘川彼岸的果實' },
    soulBanner: { name: '噬魂幡', icon: '🏴', type: 'treasure', rarity: '稀有', sell: 180, sect: 'youming', effect: { type: 'buff', stat: 'atk', value: 0.4, sec: 300 }, desc: '招攬殘魂的幡旗' },
    beastSoul: { name: '獸王精魄', icon: '🦁', type: 'treasure', rarity: '稀有', sell: 120, sect: 'yushou', effect: { type: 'feedPet', value: 1500 }, desc: '獸王死後凝成的精魄' },
    dragonBlood: { name: '祖龍之血', icon: '🧪', type: 'treasure', rarity: '史詩', sell: 400, sect: 'yushou', effect: { type: 'feedPet', value: 6000 }, desc: '上古祖龍遺留的精血' },
    yushouRing: { name: '御獸金環', icon: '💫', type: 'treasure', rarity: '稀有', sell: 150, sect: 'yushou', effect: { type: 'buff', stat: 'petAtk', value: 0.5, sec: 600 }, desc: '御獸一脈的信物金環' },
    cornucopia: { name: '聚寶盆', icon: '🏺', type: 'treasure', rarity: '稀有', sell: 150, sect: 'wanbao', effect: { type: 'stones', min: 2000, max: 6000 }, desc: '取之不盡的聚寶盆' },
    goldToad: { name: '招財金蟾', icon: '🐸', type: 'treasure', rarity: '史詩', sell: 250, sect: 'wanbao', effect: { type: 'jade', min: 10, max: 30 }, desc: '口吐仙玉的招財金蟾' },
    wanbaoToken: { name: '萬寶令', icon: '🎫', type: 'treasure', rarity: '史詩', sell: 200, sect: 'wanbao', effect: { type: 'lootbox', rolls: 5 }, desc: '商盟秘庫的通行令' },
    // ── 新秘境材料 ──
    toadVenom: { name: '蟾毒囊', icon: '☠️', type: 'material', rarity: '普通', sell: 14, desc: '毒瘴蟾腹中的毒囊，煉毒藥的基礎材料' },
    crocScale: { name: '鱷鱗', icon: '🐊', type: 'material', rarity: '普通', sell: 18, desc: '沼澤鱷妖背上的厚鱗，刀劍難傷' },
    boneShard: { name: '白骨碎', icon: '💀', type: 'material', rarity: '精良', sell: 42, desc: '白骨衛士身上剝落的骨片，浸染陰氣' },
    ghostJade: { name: '鬼玉', icon: '🪬', type: 'material', rarity: '稀有', sell: 80, desc: '冥氣凝結的幽綠玉石，鬼修爭相搶購' },
    lavaCore: { name: '熔岩之心', icon: '🌋', type: 'material', rarity: '稀有', sell: 110, desc: '熔岩蜥體內不熄的地火核心' },
    lionMane: { name: '烈焰獅鬃', icon: '🦁', type: 'material', rarity: '精良', sell: 60, desc: '烈焰獅頸間燃燒的鬃毛，觸手生溫' },
    frostCrystal: { name: '寒魄晶', icon: '🧊', type: 'material', rarity: '史詩', sell: 230, desc: '九幽冰原千年不化的玄冰精華' },
    thunderEssence: { name: '雷霆精魄', icon: '🌩️', type: 'material', rarity: '史詩', sell: 320, desc: '九天雷澤妖獸體內凝聚的雷霆本源' },
    chaosShard: { name: '混沌碎片', icon: '🌑', type: 'material', rarity: '史詩', sell: 480, desc: '混沌虛空中崩落的世界殘片' },
    voidPearl: { name: '虛空珠', icon: '🫧', type: 'material', rarity: '史詩', sell: 520, desc: '虛空之眼凝成的寶珠，映照萬象' },
    ancientRelic: { name: '太古神器殘片', icon: '🗝️', type: 'material', rarity: '史詩', sell: 800, desc: '上古神墟中遺落的神器碎片，價值連城' },
    // ── 煉器材料（秘境妖獸掉落，宗門「煉器工坊」煉製裝備用） ──
    forgeCoal: { name: '赤炭', icon: '🪨', type: 'material', rarity: '普通', sell: 9, desc: '地火餘燼壓成的炭塊，煉器起爐必備的燃料' },
    pigIron: { name: '生鐵', icon: '⛓️', type: 'material', rarity: '普通', sell: 14, desc: '尚未淬鍊的粗鐵，是鑄造器胚的基底' },
    steelIngot: { name: '百煉精鋼', icon: '🔩', type: 'material', rarity: '精良', sell: 48, desc: '第 1 階錠，可製作工具、法器與玄鐵錠' },
    spiritSand: { name: '靈砂', icon: '✨', type: 'material', rarity: '精良', sell: 40, desc: '蘊含靈氣的細砂，煉器時摻入可穩固靈紋' },
    fireCrystal: { name: '離火晶', icon: '🔥', type: 'material', rarity: '稀有', sell: 125, desc: '離火精華凝成的赤紅晶石，灼手生煙' },
    iceIronEssence: { name: '玄冰鐵精', icon: '🧊', type: 'material', rarity: '稀有', sell: 135, desc: '寒鐵千年提煉出的精華，觸之刺骨' },
    thunderWood: { name: '雷擊木', icon: '🪵', type: 'material', rarity: '稀有', sell: 150, desc: '遭天雷劈過仍不死的靈木，木心蘊藏雷意' },
    skyGold: { name: '九天玄金', icon: '🟨', type: 'material', rarity: '史詩', sell: 420, desc: '九天罡風淬鍊的神金，輕如鴻毛、堅不可摧' },
    divineForgeStone: { name: '神鑄石', icon: '💎', type: 'material', rarity: '史詩', sell: 700, desc: '上古神匠遺留的鑄器靈石，能令凡鐵蛻變為道器' },
    // ── 裝備模板（type: 'equip'） ──
    //   equip { slot, req, bonuses }：slot 部位（見 EQUIP_SLOTS）｜req 佩戴所需境界（REALMS 索引）
    //   bonuses 為 [{ type, value }]，type 與宗門特色相同（見 BONUS_TYPES；另有 hp 氣血上限%），穿上後直接加進角色
    //   要新增裝備：在這裡加一筆，再到 FORGE_RECIPES（通用）或 SECT_FORGE（宗門專屬）加一筆煉製配方
    //   裝備 id 只能用英文字母且最多 19 字（連線存檔會把已穿戴的裝備編成背包欄位）
    // 法器（築基前可用）
    ironSword: { name: '玄鐵劍', icon: '⚔️', type: 'equip', rarity: '精良', sell: 90, equip: { slot: 'weapon', req: 0, bonuses: [{ type: 'atk', value: 0.05 }] }, desc: '以玄鐵鍛成的入門飛劍，鋒口樸實無華' },
    hideRobe: { name: '靈皮法袍', icon: '🥋', type: 'equip', rarity: '精良', sell: 80, equip: { slot: 'armor', req: 0, bonuses: [{ type: 'def', value: 0.04 }] }, desc: '以靈獸皮縫製的法袍，能卸去幾分衝擊' },
    ironCrown: { name: '精鐵道冠', icon: '👑', type: 'equip', rarity: '精良', sell: 80, equip: { slot: 'head', req: 0, bonuses: [{ type: 'hp', value: 0.05 }] }, desc: '束髮護頂的鐵冠，內刻簡易聚氣紋' },
    wolfBoots: { name: '狼筋靴', icon: '👢', type: 'equip', rarity: '精良', sell: 70, equip: { slot: 'boots', req: 0, bonuses: [{ type: 'hpRegen', value: 1 }] }, desc: '縫入狼筋的長靴，行走間氣血自然流轉' },
    boneCharm: { name: '護身骨符', icon: '📿', type: 'equip', rarity: '精良', sell: 85, equip: { slot: 'charm', req: 0, bonuses: [{ type: 'cultivate', value: 0.04 }] }, desc: '妖丹磨粉混入骨符，佩之心神略定' },
    // 靈器（金丹期可用）
    fireBlade: { name: '赤焰飛劍', icon: '🔥', type: 'equip', rarity: '稀有', sell: 300, equip: { slot: 'weapon', req: 2, bonuses: [{ type: 'atk', value: 0.12 }] }, desc: '劍身繞離火，出鞘如赤虹貫日' },
    scaleArmor: { name: '玄鱗護甲', icon: '🛡️', type: 'equip', rarity: '稀有', sell: 260, equip: { slot: 'armor', req: 2, bonuses: [{ type: 'def', value: 0.09 }] }, desc: '層層玄鱗疊成的護甲，刀劍難入' },
    spiritCrown: { name: '凝神玉冠', icon: '👑', type: 'equip', rarity: '稀有', sell: 260, equip: { slot: 'head', req: 2, bonuses: [{ type: 'hp', value: 0.12 }] }, desc: '靈玉嵌冠，戴上後精氣神自然充盈' },
    windBoots: { name: '御風靴', icon: '👢', type: 'equip', rarity: '稀有', sell: 230, equip: { slot: 'boots', req: 2, bonuses: [{ type: 'hpRegen', value: 2 }] }, desc: '冰蠶絲織就的輕靴，步步生風' },
    jadePendant: { name: '靜心玉佩', icon: '📿', type: 'equip', rarity: '稀有', sell: 280, equip: { slot: 'charm', req: 2, bonuses: [{ type: 'cultivate', value: 0.09 }] }, desc: '溫玉佩於胸前，雜念不生' },
    // 寶器（化神期可用）
    thunderSword: { name: '九霄雷劍', icon: '⚡', type: 'equip', rarity: '史詩', sell: 900, equip: { slot: 'weapon', req: 4, bonuses: [{ type: 'atk', value: 0.22 }] }, desc: '雷擊木為柄、雷晶為刃，揮動時雷鳴隱隱' },
    dragonArmor: { name: '蛟龍鎧', icon: '🐲', type: 'equip', rarity: '史詩', sell: 800, equip: { slot: 'armor', req: 4, bonuses: [{ type: 'def', value: 0.16 }] }, desc: '以蛟龍逆鱗鍛成的重鎧，龍威護體' },
    phoenixCrown: { name: '鳳羽冠', icon: '🪶', type: 'equip', rarity: '史詩', sell: 800, equip: { slot: 'head', req: 4, bonuses: [{ type: 'hp', value: 0.22 }] }, desc: '鳳羽織冠，浴火不滅的生機盡納其中' },
    frostBoots: { name: '寒霜履', icon: '👢', type: 'equip', rarity: '史詩', sell: 700, equip: { slot: 'boots', req: 4, bonuses: [{ type: 'hpRegen', value: 4 }] }, desc: '寒魄晶為底的戰靴，踏過之處凝霜成冰' },
    voidCharm: { name: '虛空靈佩', icon: '🫧', type: 'equip', rarity: '史詩', sell: 950, equip: { slot: 'charm', req: 4, bonuses: [{ type: 'cultivate', value: 0.15 }] }, desc: '佩中似有星河流轉，修行事半功倍' },
    // 道器（大乘期可用）
    chaosSword: { name: '混沌開天劍', icon: '🗡️', type: 'equip', rarity: '史詩', sell: 3000, equip: { slot: 'weapon', req: 6, bonuses: [{ type: 'atk', value: 0.35 }] }, desc: '混沌碎片與神金合鑄，一劍可開天闢地' },
    ancientArmor: { name: '太古神甲', icon: '🏛️', type: 'equip', rarity: '史詩', sell: 2800, equip: { slot: 'armor', req: 6, bonuses: [{ type: 'def', value: 0.25 }] }, desc: '上古神魔大戰遺留的戰甲，萬法不侵' },
    godCrown: { name: '神墟帝冠', icon: '👑', type: 'equip', rarity: '史詩', sell: 2800, equip: { slot: 'head', req: 6, bonuses: [{ type: 'hp', value: 0.35 }] }, desc: '神墟帝王的冠冕，戴之氣血如海' },
    voidBoots: { name: '踏虛靴', icon: '👢', type: 'equip', rarity: '史詩', sell: 2400, equip: { slot: 'boots', req: 6, bonuses: [{ type: 'hpRegen', value: 7 }] }, desc: '虛空珠為飾的戰靴，一步踏碎虛空' },
    chaosCharm: { name: '混沌道佩', icon: '☯️', type: 'equip', rarity: '史詩', sell: 3200, equip: { slot: 'charm', req: 6, bonuses: [{ type: 'cultivate', value: 0.24 }] }, desc: '混沌初開時的一縷道韻，悟道之寶' },
    // 宗門專屬裝備（只能在對應宗門的煉器工坊煉製）
    qingshuangSword: { name: '青霜劍', icon: '🗡️', type: 'equip', rarity: '稀有', sell: 400, sect: 'qingyun', equip: { slot: 'weapon', req: 1, bonuses: [{ type: 'atk', value: 0.10 }, { type: 'breakthrough', value: 0.02 }] }, desc: '青雲劍宗鑄劍閣的名劍，劍氣森寒，可斬妖邪' },
    wanjianRobe: { name: '萬劍法袍', icon: '🥋', type: 'equip', rarity: '史詩', sell: 1100, sect: 'qingyun', equip: { slot: 'armor', req: 4, bonuses: [{ type: 'atk', value: 0.12 }, { type: 'def', value: 0.10 }] }, desc: '袍上暗繡萬道劍紋，劍意護身' },
    taiqingCrown: { name: '太清道冠', icon: '🎓', type: 'equip', rarity: '稀有', sell: 400, sect: 'xuantian', equip: { slot: 'head', req: 1, bonuses: [{ type: 'cultivate', value: 0.08 }, { type: 'mpRegen', value: 1 }] }, desc: '玄天道宮弟子所戴的道冠，清靜無為' },
    zifuCharm: { name: '紫府靈符佩', icon: '📜', type: 'equip', rarity: '史詩', sell: 1100, sect: 'xuantian', equip: { slot: 'charm', req: 4, bonuses: [{ type: 'cultivate', value: 0.18 }, { type: 'breakthrough', value: 0.04 }] }, desc: '紫府仙籙化作的佩飾，護持道心' },
    yaowangGourd: { name: '藥王葫蘆', icon: '🏺', type: 'equip', rarity: '稀有', sell: 400, sect: 'danding', equip: { slot: 'charm', req: 1, bonuses: [{ type: 'pill', value: 0.15 }, { type: 'hpRegen', value: 1 }] }, desc: '丹鼎谷藥王親煉的葫蘆，內藏藥香不散' },
    danhuoRobe: { name: '丹火法衣', icon: '🧥', type: 'equip', rarity: '史詩', sell: 1100, sect: 'danding', equip: { slot: 'armor', req: 4, bonuses: [{ type: 'def', value: 0.10 }, { type: 'pill', value: 0.20 }, { type: 'hpRegen', value: 3 }] }, desc: '以煉丹地火淬過的法衣，火氣養身' },
    jingangHelm: { name: '金剛護首', icon: '⛑️', type: 'equip', rarity: '稀有', sell: 400, sect: 'jingang', equip: { slot: 'head', req: 1, bonuses: [{ type: 'def', value: 0.06 }, { type: 'hp', value: 0.08 }] }, desc: '金剛寺武僧所戴的銅首盔，剛猛厚重' },
    arhatCassock: { name: '羅漢金身衣', icon: '🧘', type: 'equip', rarity: '史詩', sell: 1100, sect: 'jingang', equip: { slot: 'armor', req: 4, bonuses: [{ type: 'def', value: 0.20 }, { type: 'hpRegen', value: 3 }] }, desc: '羅漢金身的外相，披之如入不動之境' },
    xuehunBlade: { name: '噬血刀', icon: '🔪', type: 'equip', rarity: '稀有', sell: 400, sect: 'xuesha', equip: { slot: 'weapon', req: 1, bonuses: [{ type: 'atk', value: 0.12 }, { type: 'lifesteal', value: 0.03 }] }, desc: '血煞宗血煉坊的魔刀，見血則鳴' },
    xuehaiArmor: { name: '血海魔甲', icon: '🩸', type: 'equip', rarity: '史詩', sell: 1100, sect: 'xuesha', equip: { slot: 'armor', req: 4, bonuses: [{ type: 'atk', value: 0.10 }, { type: 'def', value: 0.06 }, { type: 'lifesteal', value: 0.05 }] }, desc: '浸過血海的魔甲，越戰越是兇悍' },
    wanduRing: { name: '蝕骨毒環', icon: '💍', type: 'equip', rarity: '稀有', sell: 400, sect: 'wandu', equip: { slot: 'charm', req: 1, bonuses: [{ type: 'atk', value: 0.06 }, { type: 'loot', value: 0.10 }] }, desc: '萬毒門的毒環，環內藏針、見血封喉' },
    duwuMask: { name: '五毒面具', icon: '🎭', type: 'equip', rarity: '史詩', sell: 1100, sect: 'wandu', equip: { slot: 'head', req: 4, bonuses: [{ type: 'loot', value: 0.15 }, { type: 'def', value: 0.08 }] }, desc: '五毒凝成的面具，百毒不侵，連妖獸遺落之物都逃不過它的嗅覺' },
    zhaohunCharm: { name: '招魂靈佩', icon: '🪬', type: 'equip', rarity: '稀有', sell: 400, sect: 'youming', equip: { slot: 'charm', req: 1, bonuses: [{ type: 'exp', value: 0.10 }, { type: 'breakthrough', value: 0.02 }] }, desc: '幽冥殿的招魂佩，吞噬殘魂化為修為' },
    guiwangBoots: { name: '鬼王靴', icon: '👢', type: 'equip', rarity: '史詩', sell: 1100, sect: 'youming', equip: { slot: 'boots', req: 4, bonuses: [{ type: 'exp', value: 0.15 }, { type: 'breakthrough', value: 0.03 }, { type: 'hpRegen', value: 3 }] }, desc: '鬼帝賜下的戰靴，行走間陰風相隨' },
    yushouArmor: { name: '馭獸皮甲', icon: '🦬', type: 'equip', rarity: '稀有', sell: 400, sect: 'yushou', equip: { slot: 'armor', req: 1, bonuses: [{ type: 'petAtk', value: 0.15 }, { type: 'def', value: 0.05 }] }, desc: '萬獸山莊獸器坊的皮甲，靈獸嗅到氣息便格外親近' },
    yushouWhip: { name: '馭獸鞭', icon: '🪢', type: 'equip', rarity: '史詩', sell: 1100, sect: 'yushou', equip: { slot: 'weapon', req: 4, bonuses: [{ type: 'petAtk', value: 0.25 }, { type: 'petXp', value: 0.20 }, { type: 'atk', value: 0.08 }] }, desc: '以蛟龍筋與雷擊木編成的長鞭，揮舞間百獸臣服' },
    jinsuanPan: { name: '金算盤', icon: '🧮', type: 'equip', rarity: '稀有', sell: 400, sect: 'wanbao', equip: { slot: 'charm', req: 1, bonuses: [{ type: 'sell', value: 0.12 }, { type: 'discount', value: 0.08 }] }, desc: '萬寶商盟的招牌法寶，一撥珠子萬貫入帳' },
    caishenBoots: { name: '招財靴', icon: '👞', type: 'equip', rarity: '史詩', sell: 1100, sect: 'wanbao', equip: { slot: 'boots', req: 4, bonuses: [{ type: 'sell', value: 0.18 }, { type: 'discount', value: 0.12 }, { type: 'loot', value: 0.10 }] }, desc: '鞋底鑄有銅錢紋，行至哪裡財運跟到哪裡' },
    jadeSword: { name: '碧鋒劍', icon: '⚔️', type: 'equip', rarity: '精良', sell: 195, equip: { slot: 'weapon', req: 1, bonuses: [{ type: 'atk', value: 0.08 }] }, desc: '劍鋒三寸常泛碧光，出鞘便有清風相隨' },
    waterArmor: { name: '玄水甲', icon: '🥋', type: 'equip', rarity: '精良', sell: 170, equip: { slot: 'armor', req: 1, bonuses: [{ type: 'def', value: 0.065 }] }, desc: '甲上水紋隨息流轉，能將勁力卸入無形' },
    greenCrown: { name: '青玉冠', icon: '👑', type: 'equip', rarity: '精良', sell: 170, equip: { slot: 'head', req: 1, bonuses: [{ type: 'hp', value: 0.08 }] }, desc: '冠中一縷青氣直貫百會，令人血脈充盈' },
    cloudBoots: { name: '踏雲靴', icon: '👢', type: 'equip', rarity: '精良', sell: 150, equip: { slot: 'boots', req: 1, bonuses: [{ type: 'hpRegen', value: 1.5 }] }, desc: '足下白雲聚散，行過千峰仍覺氣息悠長' },
    cinnabarCharm: { name: '朱砂護符', icon: '📿', type: 'equip', rarity: '精良', sell: 182, equip: { slot: 'charm', req: 1, bonuses: [{ type: 'cultivate', value: 0.065 }] }, desc: '符上赤篆隨吐納明滅，引一線清氣入丹田' },
    frostSword: { name: '寒魄劍', icon: '⚔️', type: 'equip', rarity: '稀有', sell: 600, equip: { slot: 'weapon', req: 3, bonuses: [{ type: 'atk', value: 0.17 }] }, desc: '劍未出鞘寒意已至，一劍橫空萬籟俱寂' },
    silkRobe: { name: '冰蠶寶衣', icon: '🛡️', type: 'equip', rarity: '稀有', sell: 530, equip: { slot: 'armor', req: 3, bonuses: [{ type: 'def', value: 0.125 }] }, desc: '衣薄如霧，遇襲時自有千重寒氣護身' },
    moonCrown: { name: '霜月冠', icon: '👑', type: 'equip', rarity: '稀有', sell: 530, equip: { slot: 'head', req: 3, bonuses: [{ type: 'hp', value: 0.17 }] }, desc: '一彎冷月懸於眉心，夜夜引太陰之氣養身' },
    waveBoots: { name: '凌波履', icon: '👢', type: 'equip', rarity: '稀有', sell: 465, equip: { slot: 'boots', req: 3, bonuses: [{ type: 'hpRegen', value: 3 }] }, desc: '踏水無痕，足下漣漪每轉一圈便生一分暖意' },
    snowCharm: { name: '雪魄玉墜', icon: '📿', type: 'equip', rarity: '稀有', sell: 615, equip: { slot: 'charm', req: 3, bonuses: [{ type: 'cultivate', value: 0.12 }] }, desc: '入定時似聞空山落雪，紛紛雜念隨之消融' },
    sunSword: { name: '熔日神劍', icon: '⚡', type: 'equip', rarity: '史詩', sell: 1950, equip: { slot: 'weapon', req: 5, bonuses: [{ type: 'atk', value: 0.28 }] }, desc: '劍光初起如朝陽破海，鋒芒所至群魔辟易' },
    sunArmor: { name: '金烏戰甲', icon: '🐲', type: 'equip', rarity: '史詩', sell: 1800, equip: { slot: 'armor', req: 5, bonuses: [{ type: 'def', value: 0.205 }] }, desc: '甲上三足金烏振翅之際，真火環身不熄' },
    solarCrown: { name: '曜陽冠', icon: '🪶', type: 'equip', rarity: '史詩', sell: 1800, equip: { slot: 'head', req: 5, bonuses: [{ type: 'hp', value: 0.28 }] }, desc: '朝曦初照，冠上九道金紋齊放華光溫養周身' },
    chaseBoots: { name: '逐日靴', icon: '👢', type: 'equip', rarity: '史詩', sell: 1550, equip: { slot: 'boots', req: 5, bonuses: [{ type: 'hpRegen', value: 5.5 }] }, desc: '昔有道人穿此靴追日，至暮氣血猶如朝時' },
    sunCharm: { name: '日曜靈墜', icon: '🫧', type: 'equip', rarity: '史詩', sell: 2075, equip: { slot: 'charm', req: 5, bonuses: [{ type: 'cultivate', value: 0.195 }] }, desc: '墜中藏有一輪小日，閉關深谷亦能引陽入體' },
    // ↑ 在這裡繼續加新道具，例如：
    // newItem: { name: '新道具', icon: '✨', type: 'material', rarity: '稀有', sell: 50, desc: '描述文字' },
  }

  // ───── 商店（原 index.html）─────
  /* 交易所「仙品鋪」要賣什麼，就把 ITEMS 裡有設定 buy 價格的道具 id 填進這個陣列 */
  const SHOP_ITEMS = ['hoeA', 'pickA', 'axeA', 'knifeA', 'qi', 'bigQi', 'hpPill', 'huichun', 'commonEgg', 'commonFeed', 'zhuanggu', 'kaiqiao', 'ningshen', 'zhuanyun']

  // ───── 裝備煉器寶箱（原 index.html）─────
  /* =========================================================
   * 裝備系統
   * EQUIP_SLOTS：裝備部位，每個部位同時只能穿一件（背包裡按「裝備」，已穿戴的在背包頂端可「卸下」）
   * 裝備本身是 ITEMS 裡 type: 'equip' 的道具，加成透過 gearBonus() 併入 sectBonus()，所以攻擊、減傷、修煉、掉落…全部自動生效
   * FORGE_RECIPES：通用煉器配方，所有宗門的「煉器工坊」都能煉
   *   { item: 裝備 id, mats: { 材料 id: 數量 }, stones: 靈石 }
   * SECT_FORGE：各宗門專屬煉器工坊（key = 宗門 id）：
   *   { name 工坊名, desc 說明, recipes: [{ item, mats, stones, fee: 貢獻 }] }
   *   專屬配方只有該宗門弟子能煉，除了材料與靈石，還要消耗宗門貢獻
   * 散修沒有工坊可用，拜入任一宗門即可使用該宗的煉器工坊
   * ========================================================= */
  const EQUIP_SLOTS = {
    weapon: { label: '兵器', icon: '⚔️' },
    armor: { label: '護甲', icon: '🥋' },
    head: { label: '頭冠', icon: '👑' },
    boots: { label: '靴履', icon: '👢' },
    charm: { label: '佩飾', icon: '📿' },
  }
  const EQUIP_KEY = 'zqeqp'
  /* 煉製失敗率：依裝備佩戴境界 req（品階）決定，品階越高越容易失敗；配方也可自行加 fail 欄位（0~1）覆蓋
   * 失敗時：靈石全數損失、材料損失一半（無條件進位），宗門貢獻不扣 */
  const FORGE_FAIL = { 0: 0, 1: 0.03, 2: 0.05, 3: 0.07, 4: 0.10, 5: 0.12, 6: 0.15 }
  const forgeFailRate = (r) => (r.fail != null ? r.fail : (FORGE_FAIL[ITEMS[r.item].equip.req] || 0))
  const FORGE_RECIPES = [
    { item: 'ironSword', mats: { steelIngot: 5, dewA: 2, wolfFang: 2 }, stones: 150 },
    { item: 'hideRobe', mats: { steelIngot: 4, dewA: 3, beastHide: 4, batWing: 2 }, stones: 120 },
    { item: 'ironCrown', mats: { steelIngot: 3, dewA: 2, pigIron: 4 }, stones: 120 },
    { item: 'wolfBoots', mats: { steelIngot: 2, dewA: 3, wolfFang: 3 }, stones: 100 },
    { item: 'boneCharm', mats: { steelIngot: 2, dewA: 4, demonCore: 2 }, stones: 130 },
    { item: 'jadeSword', mats: { ingotB: 5, dewB: 2, tigerBone: 2 }, stones: 475 },
    { item: 'waterArmor', mats: { ingotB: 4, dewB: 3, beastHide: 4 }, stones: 410 },
    { item: 'greenCrown', mats: { ingotB: 3, dewB: 2, ghostJade: 2 }, stones: 410 },
    { item: 'cloudBoots', mats: { ingotB: 2, dewB: 3, tigerBone: 2 }, stones: 350 },
    { item: 'cinnabarCharm', mats: { ingotB: 2, dewB: 4, soulFire: 2 }, stones: 440 },
    { item: 'fireBlade', mats: { ingotC: 5, dewC: 2, fireCrystal: 1, lionMane: 2 }, stones: 800 },
    { item: 'scaleArmor', mats: { ingotC: 4, dewC: 3, crocScale: 4 }, stones: 700 },
    { item: 'spiritCrown', mats: { ingotC: 3, dewC: 2, spiritJade: 2 }, stones: 700 },
    { item: 'windBoots', mats: { ingotC: 2, dewC: 3, iceSilk: 2 }, stones: 600 },
    { item: 'jadePendant', mats: { ingotC: 2, dewC: 4, soulFire: 2 }, stones: 750 },
    { item: 'frostSword', mats: { ingotD: 5, dewD: 2, frostCrystal: 2, iceIronEssence: 1 }, stones: 2400 },
    { item: 'silkRobe', mats: { ingotD: 4, dewD: 3, iceSilk: 2 }, stones: 2100 },
    { item: 'moonCrown', mats: { ingotD: 3, dewD: 2, frostCrystal: 2 }, stones: 2100 },
    { item: 'waveBoots', mats: { ingotD: 2, dewD: 3, iceSilk: 2, iceIronEssence: 1 }, stones: 1800 },
    { item: 'snowCharm', mats: { ingotD: 2, dewD: 4, inkPearl: 2 }, stones: 2275 },
    { item: 'thunderSword', mats: { ingotE: 5, dewE: 2, thunderWood: 3, thunderCrystal: 1 }, stones: 4000 },
    { item: 'thunderSpear', mats: { ingotE: 5, plankE: 2, thunderEssence: 1, starIron: 1, thunderWood: 1 }, stones: 4000 },
    { item: 'cloudFan', mats: { ingotE: 5, plankE: 2, thunderEssence: 1, starIron: 1, inkPearl: 1 }, stones: 4000 },
    { item: 'dragonArmor', mats: { ingotE: 4, dewE: 3, dragonScale: 4, iceIronEssence: 1 }, stones: 3500 },
    { item: 'phoenixCrown', mats: { ingotE: 3, dewE: 2, phoenixFeather: 3 }, stones: 3500 },
    { item: 'frostBoots', mats: { ingotE: 2, dewE: 3, frostCrystal: 2 }, stones: 3000 },
    { item: 'voidCharm', mats: { ingotE: 2, dewE: 4, thunderEssence: 2 }, stones: 3800 },
    { item: 'sunSword', mats: { ingotF: 5, dewF: 2, chaosShard: 2, starIron: 1 }, stones: 8000 },
    { item: 'sunArmor', mats: { ingotF: 4, dewF: 3, voidPearl: 2 }, stones: 7250 },
    { item: 'solarCrown', mats: { ingotF: 3, dewF: 2, inkPearl: 2, starIron: 1 }, stones: 7250 },
    { item: 'chaseBoots', mats: { ingotF: 2, dewF: 3, voidPearl: 2 }, stones: 6000 },
    { item: 'sunCharm', mats: { ingotF: 2, dewF: 4, chaosShard: 2 }, stones: 7900 },
    { item: 'chaosSword', mats: { ingotG: 5, dewG: 2, chaosShard: 3, divineForgeStone: 1 }, stones: 12000 },
    { item: 'ancientArmor', mats: { ingotG: 4, dewG: 3, ancientRelic: 2, skyGold: 1 }, stones: 11000 },
    { item: 'godCrown', mats: { ingotG: 3, dewG: 2, voidPearl: 3, skyGold: 1 }, stones: 11000 },
    { item: 'voidBoots', mats: { ingotG: 2, dewG: 3, voidPearl: 2, skyGold: 1 }, stones: 9000 },
    { item: 'chaosCharm', mats: { ingotG: 2, dewG: 4, chaosShard: 4, divineForgeStone: 1 }, stones: 12000 },
  ]
  const SECT_FORGE = {
    qingyun: { name: '鑄劍閣', desc: '青雲劍宗歷代名劍皆出於此，閣中劍爐晝夜不熄。', recipes: [
      { item: 'qingshuangSword', mats: { blackIron: 4, steelIngot: 2, forgeCoal: 4 }, stones: 500, fee: 150 },
      { item: 'wanjianRobe', mats: { starIron: 2, steelIngot: 5, spiritSand: 3 }, stones: 3000, fee: 500 },
    ] },
    xuantian: { name: '天工閣', desc: '道宮以符陣入器，所煉之物皆含清靜道韻。', recipes: [
      { item: 'taiqingCrown', mats: { spiritJade: 2, spiritSand: 2, steelIngot: 1 }, stones: 500, fee: 150 },
      { item: 'zifuCharm', mats: { jadeSlip: 3, spiritJade: 3, skyGold: 1 }, stones: 3000, fee: 500 },
    ] },
    danding: { name: '丹器坊', desc: '丹鼎谷以煉丹地火煉器，所成法寶自帶藥氣。', recipes: [
      { item: 'yaowangGourd', mats: { spiritGrass: 8, demonCore: 3, forgeCoal: 3 }, stones: 500, fee: 150 },
      { item: 'danhuoRobe', mats: { fireCrystal: 3, fireLotus: 3, steelIngot: 4 }, stones: 3000, fee: 500 },
    ] },
    jingang: { name: '金剛鑄坊', desc: '金剛寺的鑄坊專煉護體之器，講究厚重剛猛。', recipes: [
      { item: 'jingangHelm', mats: { blackIron: 4, golemCore: 1, forgeCoal: 4 }, stones: 500, fee: 150 },
      { item: 'arhatCassock', mats: { dragonScale: 3, steelIngot: 5, golemCore: 4 }, stones: 3000, fee: 500 },
    ] },
    xuesha: { name: '血煉坊', desc: '血煞宗以血祭開爐，所煉兵刃嗜血而鳴。', recipes: [
      { item: 'xuehunBlade', mats: { beastBlood: 4, blackIron: 3, wolfFang: 4, forgeCoal: 3 }, stones: 500, fee: 150 },
      { item: 'xuehaiArmor', mats: { beastBlood: 8, dragonScale: 2, steelIngot: 4 }, stones: 3000, fee: 500 },
    ] },
    wandu: { name: '毒器坊', desc: '萬毒門的煉器坊終日毒煙繚繞，外人不敢靠近。', recipes: [
      { item: 'wanduRing', mats: { toadVenom: 6, snakeGall: 2, forgeCoal: 2 }, stones: 500, fee: 150 },
      { item: 'duwuMask', mats: { snakeGall: 4, soulFire: 3, ghostJade: 2, steelIngot: 3 }, stones: 3000, fee: 500 },
    ] },
    youming: { name: '幽煉殿', desc: '幽冥殿以鬼火煉器，器成之時殘魂低語不絕。', recipes: [
      { item: 'zhaohunCharm', mats: { soulFire: 3, boneShard: 3, forgeCoal: 2 }, stones: 500, fee: 150 },
      { item: 'guiwangBoots', mats: { ghostJade: 3, soulFire: 4, steelIngot: 3 }, stones: 3000, fee: 500 },
    ] },
    yushou: { name: '獸器坊', desc: '萬獸山莊的工匠專為御獸之人量身打造器具。', recipes: [
      { item: 'yushouArmor', mats: { beastHide: 8, tigerBone: 3, forgeCoal: 4 }, stones: 500, fee: 150 },
      { item: 'yushouWhip', mats: { dragonScale: 2, beastBlood: 6, steelIngot: 4, thunderWood: 1 }, stones: 3000, fee: 500 },
    ] },
    wanbao: { name: '天工坊', desc: '萬寶商盟重金延請天下巧匠，專煉招財進寶的奇物。', recipes: [
      { item: 'jinsuanPan', mats: { ancientCoin: 3, spiritJade: 2, forgeCoal: 3 }, stones: 500, fee: 150 },
      { item: 'caishenBoots', mats: { ancientCoin: 6, inkPearl: 2, steelIngot: 4 }, stones: 3000, fee: 500 },
    ] },
  }
  // 煉器材料被哪些配方用到（背包說明用）
  const AURAS = ['auraFine', 'auraRare', 'auraPeak']
  const grades = ['凡品', '良品', '上品', '珍品', '神品']
  const suffix = ['', 'QB', 'QC', 'QD', 'QE']
  // 按千分比指定各品質，避免兩項加成獨立取整後偏離雷劍總值。
  const weaponQualityStats = {
    thunderSpear: [[165, 40], [178, 40], [180, 48], [198, 48], [209, 56]],
    cloudFan: [[140, 80], [148, 85], [156, 90], [168, 96], [182, 104]],
  }
  const craftWeapon = (id, name, icon, secondary, desc) => ({
    name, icon, type: 'equip', craftOnly: true, rarity: '史詩', sell: 900, desc,
    equip: { slot: 'weapon', req: 4, bonuses: ['atk', secondary].map((type, i) => ({ type, value: weaponQualityStats[id][0][i] / 1000 })) },
  })
  ITEMS.thunderSpear = craftWeapon('thunderSpear', '驚雷破陣槍', '⚡', 'def', '槍出如雷，攻守兼備')
  ITEMS.cloudFan = craftWeapon('cloudFan', '流雲乾坤扇', '🍃', 'hp', '開合之間，生機流轉')
  for (const [base, d] of Object.entries(ITEMS)) {
    if (d.type !== 'equip') continue
    let prev = d.equip.bonuses
    for (let quality = 1; quality <= 4; quality++) {
      const factor = [1, 1.06, 1.12, 1.20, 1.30][quality]
      const bonuses = d.equip.bonuses.map(({ type, value }, i) => {
        if (weaponQualityStats[base]) return { type, value: weaponQualityStats[base][quality][i] / 1000 }
        const scale = type === 'hpRegen' ? 10 : 1000
        let units = Math.round((value * factor + Number.EPSILON) * scale)
        if (scale === 10) units = Math.max(units, Math.round(prev[i].value * 10) + 1)
        return { type, value: units / scale }
      })
      const sell = Math.round(d.sell * [1, 1.1, 1.25, 1.5, 2][quality])
      ITEMS[base + suffix[quality]] = { ...d, base, quality, name: grades[quality] + '・' + d.name, sell, equip: { ...d.equip, bonuses } }
      prev = bonuses
    }
  }

  function qualityOdds(lv, aura, artisan = 0) {
    const boost = 1 + 0.06 * (Math.min(10, Math.max(1, Number(lv) || 1)) - 1)
    const floor = aura === 'auraPeak' ? 2 : aura === 'auraRare' ? 1 : 0
    const mult = floor === 2 ? 4 : floor === 1 ? 2 : aura === 'auraFine' ? 1.5 : 1
    const odds = [0, .25, .09, .025, .005].map((p, i) => i > floor ? p * boost * mult : 0)
    const sum = odds.reduce((a, b) => a + b, 0)
    const shift = Math.min(1 - sum, Math.max(0, Math.min(5, artisan)) * FATE.qiC.per)
    for (let i = floor + 1; i < odds.length; i++) odds[i] += shift * odds[i] / sum
    odds[floor] = 1 - odds.reduce((a, b) => a + b, 0)
    return odds
  }
  function rollQuality(lv, aura, rnd = Math.random, artisan = 0) {
    let x = rnd()
    const odds = qualityOdds(lv, aura, artisan)
    for (let i = 0; i < 4; i++) if ((x -= odds[i]) < 0) return i
    return 4
  }
  function auraCost(r, aura) {
    if (aura == null || aura === '') return 0
    if (!AURAS.includes(aura) || !ITEMS[r.item].equip) fail('靈髓只能用於煉製裝備，請選擇有效的靈髓。')
    return Math.ceil((ITEMS[r.item].equip.req + 1) / 2)
  }
  function grantGear(s, id, n, aura, out, artisan = fateLv(s, 'qiC')) {
    const counts = grades.map(() => 0)
    for (let i = 0; i < n; i++) counts[rollQuality(s.life.qi.lv, aura, Math.random, artisan)]++
    counts.forEach((count, q) => {
      if (!count) return
      const key = id + suffix[q]
      addItem(s, key, count)
      log(out, '獲得「' + (q ? '' : '凡品・') + ITEMS[key].name + '」× ' + count + '。', q >= 3 ? 'gold' : 'success')
    })
  }

  const forgeMatUsers = (id) => AURAS.includes(id) || Object.values(CAVE_RECIPES).some(rs => rs.some(r => r.mats[id])) || FORGE_RECIPES.some((r) => r.mats[id]) || Object.values(SECT_FORGE).some((f) => f.recipes.some((r) => r.mats[id]))

  /* =====================================================================
   * 【洞府】個人洞府：主城「洞府管事」購置後，可隨時傳送進入（只有自己能進）
   *   s.cave = null（尚未購置）或 {
   *     lv:    洞府等級 1–5（CAVE_LEVELS）
   *     plots: [{ seed, at } | null]          靈田：種子、播種時間（伺服器時間 ms）
   *     pens:  [{ cub, at } | null]           獸欄：靈獸、開始餵食的時間（0 = 餓著，要先餵食才會產出）
   *     jobs:  { dan|qi|fu: [{ r, n, fate, at, end, stones, mats, aura? } | null] }   丹房／煉器台／符案各爐位正在煉製的東西（長度 = 爐位數）
   *     deco:  { 裝飾id: 擁有數量 }   洞府裝飾（CAVE_DECO），每種最多 99 個
   *     queue: { dan|qi|fu: [{ r, n, fate, ms, stones, mats, aura? }] }   煉製排程（最多 CAVE_QUEUE_MAX 筆，排入時已扣材料與靈石；ms = 所需毫秒）
   *     sec:   null | { start, t, gain, paid, owe }             閉關：開始時間、已結算到的時間、累計修為、已扣靈石、未滿 1 的靈石零頭
   *     bank:  蘊藏的修為（以「幾層」計）：本層修為滿了還在閉關，多出的修為先蘊藏起來，突破後自動灌注到下一層
   *   }
   *   作物、靈獸、煉製都照「真實時間」計算，離線也會繼續；閉關離線也累積，一次最長 CAVE_SEC_MAX_H 小時。
   *   要調整數值：價格、格數、效率改 CAVE_LEVELS；作物改 CAVE_CROPS；靈獸改 CAVE_BEASTS；配方改 CAVE_RECIPES。
   * ===================================================================== */
  const CAVE_BUY = 3000          // 購置洞府的價格（靈石）
  const CAVE_SEC_MAX_H = 12      // 閉關一次最長幾小時，離線也算
  const CAVE_BATCH = 10          // 一爐最多煉幾份
  const CAVE_BANK_MAX = 5        // 蘊藏修為上限（最多存幾層的量）
  const CAVE_QUEUE_MAX = 3       // 每個設施最多排程幾筆
  //   plots 靈田塊數｜pens 獸欄座數｜slots 每個煉製設施的爐位數｜sec 閉關每小時得到「本層所需修為」的幾成｜craft 煉製成功率加成｜speed 煉製時間倍率｜cost 擴建到這一級的花費
  const CAVE_LEVELS = [null,
    { name: '簡陋洞府', plots: 2, pens: 1, slots: 1, sec: 0.30, craft: 0, speed: 1 },
    { name: '清幽洞府', plots: 3, pens: 2, slots: 1, sec: 0.38, craft: 0.03, speed: 0.95, cost: { stones: 8000 } },
    { name: '靈氣洞天', plots: 4, pens: 2, slots: 2, sec: 0.46, craft: 0.06, speed: 0.9, cost: { stones: 20000, realm: 1, mats: { spiritJade: 5 } } },
    { name: '洞天福地', plots: 5, pens: 3, slots: 2, sec: 0.55, craft: 0.09, speed: 0.85, cost: { stones: 50000, realm: 2, mats: { spiritJade: 10, starIron: 2 } } },
    { name: '仙府秘境', plots: 6, pens: 4, slots: 3, sec: 0.65, craft: 0.12, speed: 0.8, cost: { stones: 120000, realm: 3, mats: { spiritJade: 20, ancientRelic: 1 } } },
  ]
  const CAVE_MAX_LV = CAVE_LEVELS.length - 1

  // 洞府用到的新道具：作物、種子、靈獸幼崽、符籙材料與新符籙
  Object.assign(ITEMS, {
    zhuguo: { name: '朱果', icon: '🍒', type: 'material', rarity: '普通', sell: 20, desc: '洞府靈田結出的朱紅靈果，煉丹常用，也是靈蠶的口糧' },
    spiritEgg: { name: '靈禽蛋', icon: '🥚', type: 'material', rarity: '普通', sell: 6, desc: '洞府靈雞所產的蛋，可入丹藥' },
    snowLotus: { name: '雪蓮', icon: '❄️', type: 'material', rarity: '稀有', sell: 70, desc: '要靈氣充沛的靈田才養得活的雪白蓮花，高階丹藥的主藥' },
    talismanPaper: { name: '符紙', icon: '📄', type: 'material', rarity: '普通', sell: 4, buy: 10, currency: 'stones', desc: '以靈蠶絲漿製成的黃紙，畫符必備' },
    cinnabar: { name: '硃砂', icon: '🟥', type: 'material', rarity: '普通', sell: 8, buy: 20, currency: 'stones', desc: '研成細粉的丹砂，調成符墨方能畫符' },
    // 種子（洞府管事販售，種在洞府靈田）
    seedGrass: { name: '靈草種子', icon: '🌱', type: 'seed', rarity: '普通', sell: 5, buy: 15, currency: 'stones', desc: '種在洞府靈田，半小時後可收成靈草' },
    seedZhuguo: { name: '朱果種子', icon: '🌱', type: 'seed', rarity: '普通', sell: 10, buy: 30, currency: 'stones', desc: '種在洞府靈田，一小時後可收成朱果' },
    seedFireLotus: { name: '火蓮種子', icon: '🌱', type: 'seed', rarity: '精良', sell: 25, buy: 80, currency: 'stones', desc: '需清幽洞府以上；兩小時後可收成火蓮' },
    seedSnowLotus: { name: '雪蓮種子', icon: '🌱', type: 'seed', rarity: '精良', sell: 20, buy: 60, currency: 'stones', desc: '需靈氣洞天以上；四小時後可收成雪蓮' },
    seedTea: { name: '悟道茶苗', icon: '🌱', type: 'seed', rarity: '稀有', sell: 30, buy: 100, currency: 'stones', desc: '需靈氣洞天以上；四小時後可採收悟道茶' },
    seedLingzhi: { name: '靈芝孢子', icon: '🌱', type: 'seed', rarity: '稀有', sell: 70, buy: 220, currency: 'stones', desc: '需洞天福地以上；八小時後長成千年靈芝' },
    // 靈獸幼崽（洞府管事販售，放進洞府獸欄飼養）
    cubChicken: { name: '靈雞雛', icon: '🐣', type: 'cub', rarity: '普通', sell: 60, buy: 200, currency: 'stones', desc: '放進獸欄養成靈雞，餵靈草就會下靈禽蛋' },
    cubSheep: { name: '雲紋羊羔', icon: '🐑', type: 'cub', rarity: '精良', sell: 150, buy: 500, currency: 'stones', desc: '放進獸欄養成雲紋羊，可剪取靈獸皮' },
    cubSilkworm: { name: '吐絲靈蠶', icon: '🐛', type: 'cub', rarity: '精良', sell: 270, buy: 900, currency: 'stones', desc: '需清幽洞府以上；吃朱果吐絲，產出符紙與冰蠶絲' },
    cubLizard: { name: '赤炎蜥幼崽', icon: '🦎', type: 'cub', rarity: '稀有', sell: 450, buy: 1500, currency: 'stones', desc: '需靈氣洞天以上；吞妖丹吐赤炭，偶爾吐出離火晶' },
    cubTurtle: { name: '墨鱗玄龜苗', icon: '🐢', type: 'cub', rarity: '稀有', sell: 900, buy: 3000, currency: 'stones', desc: '需洞天福地以上；以雪蓮為食，產出硃砂、靈砂，偶有墨珠' },
    // 洞府符案煉製的新符籙（背包「使用」即生效）
    liehuoFu: { name: '烈火符', icon: '🔥', type: 'talisman', rarity: '精良', sell: 45, effect: { type: 'buff', stat: 'atk', value: 0.25, sec: 120 }, desc: '符成烈焰附身，出手更添三分火勁' },
    yushouFu: { name: '御獸符', icon: '🐾', type: 'talisman', rarity: '精良', sell: 60, effect: { type: 'buff', stat: 'petAtk', value: 0.4, sec: 300 }, desc: '貼於靈寵額前，令其戰意大振' },
    julingFu: { name: '聚靈符', icon: '🌀', type: 'talisman', rarity: '稀有', sell: 110, effect: { type: 'buff', stat: 'cultivate', value: 0.3, sec: 600 }, desc: '聚攏四方靈氣，斬妖所得修為更多' },
    xiangmoFu: { name: '降魔符', icon: '⚔️', type: 'talisman', rarity: '稀有', sell: 140, effect: { type: 'buff', stat: 'atk', value: 0.45, sec: 300 }, desc: '降妖伏魔的古符，殺伐之氣沖天' },
    tianleiFu: { name: '天雷護身符', icon: '🌩️', type: 'talisman', rarity: '史詩', sell: 380, effect: { type: 'buff', stat: 'def', value: 0.5, sec: 300 }, desc: '引天雷化作護罩，萬邪不侵' },
  })
  // 洞府管事的商品
  const CAVE_SHOP = ['seedGrass', 'seedZhuguo', 'seedFireLotus', 'seedSnowLotus', 'seedTea', 'seedLingzhi', 'cubChicken', 'cubSheep', 'cubSilkworm', 'cubLizard', 'cubTurtle', 'talismanPaper', 'cinnabar']
  // 靈田作物：種子 id → { crop 收成的道具, qty 數量範圍, min 生長分鐘, lv 需要的洞府等級 }
  const CAVE_CROPS = {
    seedGrass: { crop: 'spiritGrass', qty: [4, 6], min: 30, lv: 1 },
    seedZhuguo: { crop: 'zhuguo', qty: [2, 4], min: 60, lv: 1 },
    seedFireLotus: { crop: 'fireLotus', qty: [1, 3], min: 120, lv: 2 },
    seedSnowLotus: { crop: 'snowLotus', qty: [1, 3], min: 240, lv: 3 },
    seedTea: { crop: 'wudaoTea', qty: [1, 2], min: 240, lv: 3 },
    seedLingzhi: { crop: 'lingzhi', qty: [1, 2], min: 480, lv: 4 },
  }
  // 獸欄靈獸：幼崽 id → { min 每輪分鐘, lv 需要的洞府等級, feed 每輪飼料, out 產出（p = 機率，不寫就是必定） }
  const CAVE_BEASTS = {
    cubChicken: { name: '靈雞', icon: '🐔', min: 60, lv: 1, feed: { spiritGrass: 2 }, out: [{ item: 'spiritEgg', qty: [2, 3] }] },
    cubSheep: { name: '雲紋羊', icon: '🐑', min: 120, lv: 1, feed: { spiritGrass: 3 }, out: [{ item: 'beastHide', qty: [2, 3] }, { item: 'beastBlood', qty: [1, 1], p: 0.5 }] },
    cubSilkworm: { name: '吐絲靈蠶', icon: '🐛', min: 180, lv: 2, feed: { zhuguo: 1 }, out: [{ item: 'talismanPaper', qty: [3, 5] }, { item: 'iceSilk', qty: [1, 1], p: 0.3 }] },
    cubLizard: { name: '赤炎蜥', icon: '🦎', min: 240, lv: 3, feed: { demonCore: 1 }, out: [{ item: 'forgeCoal', qty: [4, 6] }, { item: 'fireCrystal', qty: [1, 1], p: 0.25 }] },
    cubTurtle: { name: '墨鱗玄龜', icon: '🐢', min: 480, lv: 4, feed: { snowLotus: 1 }, out: [{ item: 'cinnabar', qty: [2, 3] }, { item: 'spiritSand', qty: [1, 2] }, { item: 'inkPearl', qty: [1, 1], p: 0.2 }] },
  }
  // 三種煉製設施
  // 採集按次數調整，煉製沿用原曲線，滿級不再累積。
  const LIFE = {
    herb: { name: '採藥', icon: '🌿' }, mine: { name: '採礦', icon: '⛏️' },
    wood: { name: '伐木', icon: '🪓' }, skin: { name: '剝皮', icon: '🔪' },
    dan: { name: '煉丹', icon: '⚗️' }, qi: { name: '煉器', icon: '🔨' }, fu: { name: '制符', icon: '📜' },
  }
  const LIFE_MAX = 10
  const gatherNeeds = [0, 40, 500, 850, 12000, 26000, 43000, 70000, 105000, 150000]
  const lifeNeed = (lv, kind = 'herb') => lv >= LIFE_MAX ? 0 :
    (Object.hasOwn(toolPrefixes, kind) ? gatherNeeds[lv] : 40 * lv * lv)
  function cleanLife(raw) {
    const life = {}
    for (const kind of Object.keys(LIFE)) {
      const p = raw && raw[kind] || {}
      const lv = Number.isFinite(p.lv) ? Math.max(1, Math.min(LIFE_MAX, Math.floor(p.lv))) : 1
      const xp = Number.isFinite(p.xp) ? Math.max(0, Math.min(lifeNeed(lv, kind) - 1, Math.floor(p.xp))) : 0
      life[kind] = { lv, xp }
    }
    return life
  }
  function lifeAdd(s, kind, xp, out) {
    if (!Object.prototype.hasOwnProperty.call(LIFE, kind)) fail('沒有這個生活職業。')
    const p = s.life[kind]
    if (!Number.isFinite(xp) || xp <= 0 || p.lv >= LIFE_MAX) return
    p.xp += Math.floor(xp)
    while (p.lv < LIFE_MAX && p.xp >= lifeNeed(p.lv, kind)) {
      p.xp -= lifeNeed(p.lv++, kind)
      log(out, LIFE[kind].name + '提升至 ' + p.lv + ' 級！', 'gold')
    }
    if (p.lv === LIFE_MAX) p.xp = 0
  }

  // 地圖端依玩家管理八個點位、距離及重生時間。
  const GATHER = { chargesMin: 3, chargesMax: 5, ms: 2500, respawnMs: 300000, range: 1.8,
    rarity: [{ r: 1, name: '優良', p: 0.08 }, { r: 2, name: '稀有', p: 0.02 }, { r: 3, name: '極品', p: 0.004 }] }
  const auraIds = [null, 'auraFine', 'auraRare', 'auraPeak']
  for (const { r, name } of GATHER.rarity) {
    ITEMS[auraIds[r]] = { name: name + '靈髓', icon: '💎', type: 'material', rarity: [null, '精良', '稀有', '史詩'][r],
      sell: [0, 2, 6, 15][r], desc: '靈韻凝成的髓珠，煉製裝備時加入，可提高品質' }
  }
  function rollRarity(rnd = Math.random) {
    let x = rnd()
    for (const { r, p } of GATHER.rarity) {
      if (x < p) return r
      x -= p
    }
    return 0
  }

  const toolPrefixes = { herb: 'hoe', mine: 'pick', wood: 'axe', skin: 'knife' }
  const FATE = {}
  for (const kind of Object.keys(LIFE)) {
    const nodes = toolPrefixes[kind] ? [
      ['熟手', '採集時間每級減少 2%', 'speed', .02],
      ['豐收', '每級增加 1.5% 機率多採一份', 'yield', .015],
      ['惜器', '每級增加 4% 機率保留耐久', 'save', .04],
    ] : [
      ['快手', '煉製時間每級減少 2%', 'speed', .02],
      ['穩爐', '每級增加 0.4% 成功率', 'rate', .004],
      kind === 'qi' ? ['巧匠', '煉製裝備時，每級增加 1.2% 機率提升品質', 'quality', .012]
        : ['餘韻', '每級增加 0.8% 機率多得一份成品', 'extra', .008],
    ]
    nodes.forEach(([name, desc, type, per], i) => {
      const need = i ? { id: kind + 'AB'[i - 1], lv: 2 } : null
      FATE[kind + 'ABC'[i]] = { kind, name, desc, max: 5, per, type, need }
    })
  }
  function fateLv(s, id) {
    const n = s.fate?.[id]
    return Object.hasOwn(FATE, id) && Number.isInteger(n) && n > 0 && n <= FATE[id].max ? n : 0
  }
  const fateBonus = (s, id) => fateLv(s, id) * (FATE[id]?.per || 0)
  function fatePoints(s) {
    const total = Object.keys(LIFE).reduce((n, k) => n + s.life[k].lv - 1, 0)
    const used = Object.keys(FATE).reduce((n, id) => n + fateLv(s, id), 0)
    return { total, used, left: total - used }
  }
  function cleanFate(s) {
    const clean = {}
    if (fatePoints(s).left < 0) return clean
    for (const [id, { need }] of Object.entries(FATE)) {
      const lv = fateLv(s, id)
      if (lv && (!need || clean[need.id] >= need.lv)) clean[id] = lv
    }
    return clean
  }
  function fateCheck(s, id) {
    if (typeof id !== 'string' || !Object.hasOwn(FATE, id)) fail('沒有這個命運節點。')
    const node = FATE[id], need = node.need
    if (fateLv(s, id) >= node.max) fail('此節點已滿級。')
    if (need && fateLv(s, need.id) < need.lv) fail('需要先將「' + FATE[need.id].name + '」提升至 2 級。')
    if (fatePoints(s).left <= 0) fail('命運點數不足。')
    return node
  }

  const TOOLS = {}
  const toolId = (kind, tier) => toolPrefixes[kind] + 'ABCDEFG'[tier - 1]
  for (const kind of Object.keys(toolPrefixes)) {
    for (let tier = 1; tier <= 7; tier++) {
      const id = toolId(kind, tier)
      const name = ['粗鐵', '玄鐵', '靈砂', '寒鐵', '雷紋', '熔金', '星隕'][tier - 1] + { herb: '藥鋤', mine: '礦鎬', wood: '斧', skin: '剝皮刀' }[kind]
      TOOLS[id] = { id, kind, tier, dur: 40 * tier }
      ITEMS[id] = { name, icon: LIFE[kind].icon, type: 'tool', rarity: '普通', sell: 5 * tier,
        desc: '第 ' + tier + ' 階' + LIFE[kind].name + '工具，可放入工具袋並修理。' }
      if (tier === 1) Object.assign(ITEMS[id], { buy: 60, currency: 'stones' })
    }
  }
  function cleanTools(raw) {
    const bag = { herb: {}, mine: {}, wood: {}, skin: {} }
    for (const kind of Object.keys(bag)) {
      if (raw == null || (['wood', 'skin'].includes(kind) && !Object.hasOwn(raw, kind))) {
        const id = toolId(kind, 1)
        bag[kind][id] = TOOLS[id].dur
      }
    }
    if (raw == null) return bag
    for (const { id, kind, dur } of Object.values(TOOLS)) {
      const n = raw[kind]?.[id]
      if (Number.isFinite(n)) bag[kind][id] = Math.max(0, Math.min(dur, Math.floor(n)))
    }
    return bag
  }
  function toolRepairCost(s, id) {
    const t = Object.prototype.hasOwnProperty.call(TOOLS, id) && TOOLS[id]
    const left = t && s.tools[t.kind][id]
    if (!Number.isFinite(left)) return 0
    const cost = (t.dur - left) * 3 * t.tier
    // 商店販售的工具，修理費最高為新品售價的八成。
    const buy = ITEMS[id].buy
    return buy == null ? cost : Math.min(cost, Math.floor(buy * 0.8))
  }
  function toolFor(s, typeId) {
    const node = LIFE_NODES[typeId]
    if (!node?.ring) return null
    for (let tier = node.ring; tier <= 7; tier++) {
      const id = toolId(node.kind, tier)
      if (s.tools[node.kind][id] > 0) return id
    }
    return null
  }
  function gatherMs(s, typeId) {
    const node = LIFE_NODES[typeId], t = TOOLS[toolFor(s, typeId)]
    if (!t) return GATHER.ms
    const ms = GATHER.ms - 60 * (s.life[node.kind].lv - 1) - 130 * (t.tier - node.ring)
    const base = Math.min(4500, Math.max(1200, Math.round(ms * (node.slow || 1))))
    return Math.round(base * (1 - fateBonus(s, node.kind + 'A')) * (1 - codexBonus(s, 'gather_' + node.kind)) * (1 - petBonus(s, 'gather_' + node.kind)))
  }
  const LIFE_NODES = {}
  ;[
    ['spiritGrass', 'pigIron', 'forgeCoal'], ['zhuguo', 'blackIron'],
    ['fireLotus', 'spiritSand'], ['snowLotus', 'coldIronOre'],
    ['thunderGrass', 'thunderCopper'], ['sunGinseng', 'moltenGold'], ['nineLeafZhi', 'starOre'],
  ].forEach((ids, i) => {
    const lv = [1, 2, 3, 4, 5, 7, 9][i]
    const item = ['spiritJade', 'spiritJade', 'fireCrystal', 'fireCrystal', 'starIron', 'starIron', 'skyGold'][i]
    ids.forEach((id, j) => {
      const name = { spiritGrass: '靈草叢', zhuguo: '朱果灌木', spiritSand: '靈砂礦',
        coldIronOre: '寒鐵礦脈', moltenGold: '熔金石礦', starOre: '星隕礦脈' }[id]
      LIFE_NODES[id] = { id, kind: j ? 'mine' : 'herb', name: name || ITEMS[id].name + (j ? '礦脈' : ''),
        item: id, ring: i + 1, lv, xp: 10 + i, qty: [1, 1], rare: [{ item, p: 0.005 }] }
    })
  })
  // 高價產物需要較長採集時間，每次都能取得主產物。
  LIFE_NODES.pigIron.slow = 1.12
  LIFE_NODES.blackIron.slow = 1.1
  LIFE_NODES.fireLotus.slow = 2.3
  LIFE_NODES.snowLotus.slow = 1.75
  LIFE_NODES.coldIronOre.slow = 1.1
  const lifeNodesOf = ring => Object.keys(LIFE_NODES).filter(id => LIFE_NODES[id].ring === ring && ['herb', 'mine'].includes(LIFE_NODES[id].kind))
  const treeOf = ring => 'wood' + 'ABCDEFG'[ring - 1]
  const corpseOf = ring => 'skin' + 'ABCDEFG'[ring - 1]
  const woods = ['青楊木', '鐵樺木', '火楓木', '寒松木', '雷紋桃木', '金絲楠木', '星紋神木']
  const skins = ['粗獸皮', '厚韌皮', '赤鱗皮', '霜毛皮', '雷紋皮', '熔甲皮', '星辰皮']
  woods.forEach((name, i) => {
    const ring = i + 1, herb = lifeNodesOf(ring)[0]
    const wood = treeOf(ring), skin = corpseOf(ring)
    const material = { type: 'material', rarity: ITEMS[herb].rarity, sell: ITEMS[herb].sell }
    ITEMS[wood] = { ...material, name, icon: '🪵', desc: '伐木取得，可精煉木板。' }
    ITEMS[skin] = { ...material, sell: [5, 13, 23, 22, 35, 49, 63][i], name: skins[i], icon: '🐾', desc: '剝皮取得，可精煉皮革。' }
    LIFE_NODES[wood] = { ...LIFE_NODES[herb], id: wood, item: wood, kind: 'wood', name }
    LIFE_NODES[skin] = { ...LIFE_NODES[herb], id: skin, item: skin, kind: 'skin', name: '妖獸遺骸',
      corpse: true, charges: 1, slow: 1 }
  })
  function gatherCheck(s, typeId) {
    if (!Object.prototype.hasOwnProperty.call(LIFE_NODES, typeId)) fail('沒有這個採集點。')
    const node = LIFE_NODES[typeId]
    if (s.life[node.kind].lv < node.lv) fail('採集' + node.name + '需要' + LIFE[node.kind].name + ' ' + node.lv + ' 級。')
    if (!toolFor(s, typeId)) {
      const broken = Object.values(TOOLS).find(t => t.kind === node.kind && t.tier >= node.ring && s.tools[t.kind][t.id] === 0)
      if (broken) fail(ITEMS[broken.id].name + '已損壞，請先修理。')
      const hint = node.ring === 1 ? '（可在萬寶商盟購買）' : '（可在洞府煉器台煉製，或到拍賣場購買）'
      fail('採集' + node.name + '需要' + ITEMS[toolId(node.kind, node.ring)].name + '或更高階工具。' + hint)
    }
    return node
  }
  function gatherReward(s, typeId, out, rarity = 0, rnd = Math.random) {
    const node = gatherCheck(s, typeId)
    const tool = toolFor(s, typeId)
    const save = fateBonus(s, node.kind + 'C')
    if (!save || rnd() >= save) s.tools[node.kind][tool]--
    const dur = s.tools[node.kind][tool]
    if (!Number.isInteger(rarity) || rarity < 0 || rarity > 3) rarity = 0
    const lv = s.life[node.kind].lv
    const [min, max] = node.qty
    let qty = min + Math.floor(rnd() * (max - min + 1))
    if (rnd() < Math.min(0.18, (lv - 1) * 0.02) + fateBonus(s, node.kind + 'B')) qty++
    const items = [{ item: node.item, qty }]
    if (rarity) items.push({ item: auraIds[rarity], qty: Math.ceil(node.ring / 2) })
    for (const drop of node.rare) if (rnd() < drop.p) items.push({ item: drop.item, qty: 1 })
    for (const d of items) addItem(s, d.item, d.qty)
    codexAdd(s, 'g', node.item, qty, out)
    const xp = lv === LIFE_MAX ? 0 : Math.max(1, Math.floor(node.xp * (1 + rarity * 0.5) / (1 + (lv - node.lv) * 0.5)))
    log(out, '採集獲得' + lootText(items) + '，' + LIFE[node.kind].name + '熟練度 +' + xp + '。', 'success')
    lifeAdd(s, node.kind, xp, out)
    if (!dur) log(out, ITEMS[tool].name + '已損壞，請修理。', 'danger')
    return { items, xp, tool, dur }
  }

  const CAVE_FACS = {
    dan: { name: '丹房', verb: '煉丹', icon: '⚗️' },
    qi: { name: '煉器台', verb: '煉器', icon: '🔨' },
    fu: { name: '符案', verb: '制符', icon: '📜' },
  }
  // 煉器：通用裝備沿用 FORGE_RECIPES（成功率 = 1 − 原本的失敗率），時間與洞府等級依佩戴境界而定
  const FORGE_CAVE_MIN = { 0: 20, 1: 30, 2: 45, 3: 60, 4: 90, 5: 120, 6: 150 }, FORGE_CAVE_LV = { 0: 1, 1: 1, 2: 2, 3: 3, 4: 3, 5: 4, 6: 4 }
  // 配方：{ id, item 產物, qty 每份產出幾個, mats 每份材料, stones 每份靈石, min 每份分鐘, lv 需要的洞府等級, rate 基礎成功率 }
  const XP_PILLS = ['foundation', 'xisui', 'ningyuan']
  // 僅供舊存檔的爐位與排程結算、退料，不列入新製作與圖鑑。
  const RETIRED_RECIPES = {
    dan: [
      { id: 'foundation', item: 'foundation', qty: 1, mats: { spiritGrass: 3, zhuguo: 2, spiritEgg: 1 }, min: 15, lv: 1, rate: 0.85 },
      { id: 'xisui', item: 'xisui', qty: 1, mats: { snowLotus: 2, fireLotus: 1, demonCore: 2 }, min: 40, lv: 3, rate: 0.7 },
      { id: 'zhiNingyuan', item: 'ningyuan', qty: 1, mats: { nineLeafZhi: 6, sunGinseng: 3 }, min: 60, lv: 5, job: 6, rate: 0.8 },
      { id: 'ningyuan', item: 'ningyuan', qty: 1, mats: { lingzhi: 2, snowLotus: 3, demonCore: 4 }, min: 90, lv: 5, rate: 0.55 },
    ],
  }
  const CAVE_RECIPES = {
    dan: [
      { id: 'qi', item: 'qi', qty: 3, mats: { spiritGrass: 2 }, min: 5, lv: 1, rate: 0.95 },
      { id: 'hpPill', item: 'hpPill', qty: 3, mats: { spiritGrass: 2, spiritEgg: 1 }, min: 5, lv: 1, rate: 0.95 },
      { id: 'bigQi', item: 'bigQi', qty: 2, mats: { spiritGrass: 3, zhuguo: 1 }, min: 10, lv: 1, rate: 0.9 },
      { id: 'beastPill', item: 'beastPill', qty: 2, mats: { demonCore: 1, spiritEgg: 2 }, min: 15, lv: 1, rate: 0.85 },
      { id: 'huichun', item: 'huichun', qty: 1, mats: { zhuguo: 2, spiritGrass: 2, beastBlood: 1 }, min: 20, lv: 2, rate: 0.85 },
      { id: 'kuangbao', item: 'kuangbao', qty: 1, mats: { fireLotus: 1, beastBlood: 1 }, min: 20, lv: 2, rate: 0.8 },
      { id: 'sunPojing', item: 'pojing', qty: 1, mats: { sunGinseng: 3, zhuguo: 3 }, min: 36, lv: 3, job: 4, rate: 0.8 },
      { id: 'pojing', item: 'pojing', qty: 1, mats: { snowLotus: 2, zhuguo: 3, spiritJade: 1 }, min: 45, lv: 3, rate: 0.7 },
      { id: 'bigHpPill', item: 'bigHpPill', qty: 1, mats: { lingzhi: 1, fireLotus: 2 }, min: 60, lv: 4, rate: 0.65 },
    ],
    qi: [

      { id: 'fireCrystal', item: 'fireCrystal', qty: 1, mats: { forgeCoal: 6, fireLotus: 1 }, min: 30, lv: 2, rate: 0.8 },
      { id: 'coldEssence', item: 'iceIronEssence', qty: 1, mats: { coldIronOre: 4, forgeCoal: 2 }, min: 24, lv: 2, job: 2, rate: 0.8 },
      { id: 'moltenStar', item: 'starIron', qty: 1, mats: { starOre: 2, moltenGold: 2 }, min: 48, lv: 4, job: 5, rate: 0.8 },
      { id: 'iceIronEssence', item: 'iceIronEssence', qty: 1, mats: { blackIron: 3, snowLotus: 1 }, min: 30, lv: 3, rate: 0.8 },
      ...FORGE_RECIPES.map((r) => { const req = ITEMS[r.item].equip.req; return { id: r.item, item: r.item, qty: 1, mats: r.mats, stones: r.stones, job: [1, 2, 3, 4, 5, 7, 9][req], min: FORGE_CAVE_MIN[req] || 60, lv: FORGE_CAVE_LV[req] || 1, rate: Math.round((1 - forgeFailRate(r)) * 100) / 100 } }),
    ],
    fu: [
      { id: 'jinzhong', item: 'jinzhong', qty: 2, mats: { talismanPaper: 2, cinnabar: 1, spiritSand: 1 }, min: 10, lv: 1, rate: 0.9 },
      { id: 'liehuoFu', item: 'liehuoFu', qty: 2, mats: { talismanPaper: 2, cinnabar: 1, forgeCoal: 2 }, min: 10, lv: 1, rate: 0.9 },
      { id: 'yushouFu', item: 'yushouFu', qty: 1, mats: { talismanPaper: 2, cinnabar: 1, beastBlood: 1 }, min: 15, lv: 2, rate: 0.85 },
      { id: 'julingFu', item: 'julingFu', qty: 1, mats: { talismanPaper: 3, cinnabar: 2, spiritJade: 1 }, min: 30, lv: 2, rate: 0.8 },
      { id: 'xiangmoFu', item: 'xiangmoFu', qty: 1, mats: { talismanPaper: 3, cinnabar: 2, fireCrystal: 1 }, min: 40, lv: 3, rate: 0.75 },
      { id: 'grassThunder', item: 'tianleiFu', qty: 1, mats: { thunderGrass: 5, thunderCopper: 5, talismanPaper: 2 }, min: 36, lv: 3, job: 3, rate: 0.8 },
      { id: 'tianleiFu', item: 'tianleiFu', qty: 1, mats: { talismanPaper: 4, cinnabar: 3, thunderEssence: 1 }, min: 60, lv: 4, rate: 0.65 },
      { id: 'dujie', item: 'dujie', qty: 1, mats: { talismanPaper: 4, cinnabar: 3, thunderCrystal: 1, inkPearl: 1 }, min: 90, lv: 4, rate: 0.6 },
    ],
  }
  const REFINE = {}
  const ingots = ['steelIngot', 'ingotB', 'ingotC', 'ingotD', 'ingotE', 'ingotF', 'ingotG']
  const dews = ['dewA', 'dewB', 'dewC', 'dewD', 'dewE', 'dewF', 'dewG']
  function addRefineChain(kind, ids, names) {
    const metal = kind === 'ingot'
    const recipes = ids.map((id, i) => {
      const tier = i + 1
      const [herb, ore] = lifeNodesOf(tier)
      const from = kind === 'plank' ? treeOf(tier) : kind === 'leather' ? corpseOf(tier) : metal ? ore : herb
      REFINE[id] = { kind, tier, from }
      const mats = { [from]: 3 }
      if (i) mats[ids[i - 1]] = 1
      else if (metal) mats.forgeCoal = 2
      // 逐階計入前階售價，折價兩成以吸收滿級額外產出。
      const cost = Object.entries(mats).reduce((sum, [m, n]) => sum + ITEMS[m].sell * n, 0)
      if (id !== 'steelIngot') {
        const use = tier === 7 ? (kind === 'dew' ? '煉丹' : '煉器') : '製作工具或精煉下一階'
        ITEMS[id] = { name: names[i], icon: { ingot: '🧱', dew: '⚗️', plank: '🪵', leather: '🐾' }[kind], type: 'material',
          rarity: i < 2 ? '精良' : i < 5 ? '稀有' : '史詩', sell: Math.floor(cost * 0.8),
          desc: '第 ' + tier + ' 階' + { ingot: '錠', dew: '靈液', plank: '木板', leather: '皮革' }[kind] + '，可用於' + use }
      }
      return { id, item: id, qty: 1, mats, refine: true, rate: 1, xp: 2 + tier,
        min: 0.5 + i * 0.25, job: [1, 2, 3, 4, 5, 7, 9][i], lv: [1, 1, 2, 2, 3, 3, 4][i] }
    })
    CAVE_RECIPES[kind === 'dew' ? 'dan' : 'qi'].unshift(...recipes)
  }
  addRefineChain('ingot', ingots, [ITEMS.steelIngot.name, '玄鐵錠', '靈砂錠', '寒鐵錠', '雷紋錠', '熔金錠', '星隕錠'])
  addRefineChain('dew', dews, ['靈草液', '朱果液', '火蓮液', '雪蓮液', '雷草液', '陽參液', '仙芝液'])

  const planks = dews.map(id => id.replace('dew', 'plank'))
  const leathers = dews.map(id => id.replace('dew', 'leather'))
  addRefineChain('plank', planks, woods.map(name => name + '板'))
  addRefineChain('leather', leathers, skins.map(name => name + '革'))

  // 舊爐火沒有扣料紀錄，保留改版前每份用量。
  const legacyMats = {
    steelIngot: { pigIron: 3, forgeCoal: 2 },
    ironSword: { blackIron: 3, forgeCoal: 4, wolfFang: 2 },
    hideRobe: { beastHide: 6, forgeCoal: 3 },
    ironCrown: { pigIron: 4, forgeCoal: 3 },
    wolfBoots: { beastHide: 4, wolfFang: 3, forgeCoal: 2 },
    boneCharm: { demonCore: 2, spiritGrass: 3, forgeCoal: 2 },
    fireBlade: { steelIngot: 4, fireCrystal: 1, forgeCoal: 4 },
    scaleArmor: { steelIngot: 3, crocScale: 6, spiritSand: 2 },
    spiritCrown: { spiritJade: 2, steelIngot: 3, spiritSand: 2 },
    windBoots: { iceSilk: 2, beastHide: 6, spiritSand: 2 },
    jadePendant: { spiritJade: 2, soulFire: 2, spiritSand: 3 },
    thunderSword: { thunderWood: 3, steelIngot: 6, thunderCrystal: 3 },
    dragonArmor: { dragonScale: 4, steelIngot: 6, iceIronEssence: 2 },
    phoenixCrown: { phoenixFeather: 3, fireCrystal: 3, steelIngot: 4 },
    frostBoots: { frostCrystal: 2, iceIronEssence: 2, iceSilk: 4 },
    voidCharm: { thunderEssence: 2, inkPearl: 2, skyGold: 1 },
    chaosSword: { skyGold: 5, chaosShard: 3, divineForgeStone: 2 },
    ancientArmor: { skyGold: 5, dragonScale: 6, ancientRelic: 2 },
    godCrown: { voidPearl: 3, skyGold: 4, ancientRelic: 1 },
    voidBoots: { voidPearl: 2, chaosShard: 2, skyGold: 3 },
    chaosCharm: { chaosShard: 4, voidPearl: 2, divineForgeStone: 2 },
  }
  // 洞府與通用配方共用材料表，換料前保留未記錄扣料的舊爐火。
  for (const { item, mats } of FORGE_RECIPES) {
    const chain = { weapon: planks, armor: leathers, boots: leathers }[ITEMS[item].equip.slot]
    if (!chain) continue
    for (const [i, dew] of dews.entries()) if (mats[dew]) {
      if (!legacyMats[item]) legacyMats[item] = { ...mats }
      mats[chain[i]] = mats[dew]
      delete mats[dew]
    }
  }
  const toolDrops = ['beastHide', 'demonCore', 'lavaCore', 'iceSilk', 'thunderEssence', 'voidPearl']
  for (const { id, tier } of Object.values(TOOLS)) {
    if (tier === 1) continue
    const [herb, ore] = lifeNodesOf(tier - 1)
    const i = tier - 2
    const kind = TOOLS[id].kind
    const chain = kind === 'wood' ? planks : kind === 'skin' ? leathers : dews
    if (chain === dews) legacyMats[id] = { [ore]: 4, [herb]: 2, [toolDrops[i]]: 1 }
    const mats = { [ingots[i]]: 2, [chain[i]]: 1, [toolDrops[i]]: 1 }
    CAVE_RECIPES.qi.push({ id, item: id, qty: 1, mats,
      min: 5 * tier, lv: Math.min(5, tier - 1), job: tier - 1, rate: 0.95 })
  }
  // 以配方編號找出所屬職業，介面傳入配方副本也能套用。
  const recipeKinds = {}
  for (const [kind, recipes] of [...Object.entries(CAVE_RECIPES), ...Object.entries(RETIRED_RECIPES)]) {
    for (const r of recipes) recipeKinds[r.id] = kind
  }
  const craftLevels = (s, r) => (s.life?.[recipeKinds[r.id]]?.lv || 1) - 1
  const caveLv = (s) => (s.cave && CAVE_LEVELS[s.cave.lv]) || null
  // 閉關每小時得到的修為：本層所需修為 × 洞府效率 × (1 + 悟性、宗門與裝備加成)；不吃丹藥、符籙的暫時增益（避免離線十二小時都吃到）
  const caveSecFrac = (s) => { const L = caveLv(s); return L ? casualXp(s, L.sec * (1 + sectBonus(s, 'cultivate') + statBonus(s, 'insight'))) : 0 }   // 每小時得到幾層的修為（休閒模式 ×0.9，介面顯示的速率也一致）
  const caveSecRate = (s) => required(s) * caveSecFrac(s)
  const caveSecCost = (s) => (s.gm ? 0 : Math.round(40 * Math.pow(1.5, s.realm)))   // 閉關每小時消耗的靈石
  const recipeBatch = r => r.refine ? 50 : CAVE_BATCH
  const batchMats = (mats, n) => Object.fromEntries(Object.entries(mats).map(([id, k]) => [id, k * n]))
  const craftRate = (s, r, bonus) => r.refine ? 1 : Math.min(Math.max(0.98, r.rate), r.rate + (caveLv(s) ? caveLv(s).craft : 0) + craftLevels(s, r) * 0.005 + bonus + codexBonus(s, 'craft_' + recipeKinds[r.id]))   // 煉製成功率
  const caveRate = (s, r) => craftRate(s, r, fateBonus(s, recipeKinds[r.id] + 'B'))
  // 爐火記錄的命運級數，缺少或非法時一律視為 0 級
  function cleanJobFate(fate) {
    const level = n => Number.isInteger(n) && n >= 0 && n <= 5 ? n : 0
    return { A: level(fate?.A), B: level(fate?.B), C: level(fate?.C) }
  }
  const caveMs = (s, r, n = 1) => Math.round(r.min * 60000 * n * (caveLv(s) ? caveLv(s).speed : 1) * (1 - craftLevels(s, r) * 0.01) * (1 - fateBonus(s, recipeKinds[r.id] + 'A')))   // 煉製所需時間
  const retiredRecipe = (fac, id) => RETIRED_RECIPES[fac]?.find((r) => r.id === id)
  const caveRecipe = (fac, id) => CAVE_RECIPES[fac]?.find((r) => r.id === id) || retiredRecipe(fac, id) || null
  const fmtDur = (min) => {
    // 不足一小時先換算成整秒，讓秒數自然進位。
    if (min > 0 && min < 60) {
      const total = Math.max(1, Math.round(min * 60))
      const m = Math.floor(total / 60), sec = total % 60
      if (sec) return (m ? m + ' 分 ' : '') + sec + ' 秒'
    }
    min = Math.max(0, Math.round(min))
    const h = Math.floor(min / 60), m = min % 60
    return h ? `${h} 小時${m ? ` ${m} 分` : ''}` : `${m} 分鐘`
  }
  const caveSlots = (s) => { const L = caveLv(s); return L ? L.slots : 0 }   // 目前洞府等級每個設施的爐位數
  const newCave = () => ({ lv: 1, plots: [null, null], pens: [null], jobs: { dan: [null], qi: [null], fu: [null] }, queue: { dan: [], qi: [], fu: [] }, sec: null, bank: 0, layout: null, deco: {}, dummy: { x: 23, y: 17 } })
  function fitCave(c, s) {
    const L = CAVE_LEVELS[c.lv]
    while (c.plots.length < L.plots) c.plots.push(null)
    while (c.pens.length < L.pens) c.pens.push(null)
    fitJobs(c, s)
  }
  // 退回一份工作（爐中或排程）實際付出的材料與靈石
  function caveRefund(s, fac, job) {
    const r = caveRecipe(fac, job.r)
    const mats = job.mats || batchMats(legacyMats[r.id] || r.mats, job.n)
    if (!job.mats && job.aura) mats[job.aura] = auraCost(r, job.aura) * job.n
    for (const [m, k] of Object.entries(mats)) addItem(s, m, k)
    s.stones += job.stones || 0
  }
  // 爐位與排程的形狀：舊格式（單一工作或 null）轉成陣列，長度依爐位數補 null 或截斷。
  // 同版本存檔讀取時不跑 migrate，所以 advance、洞府動作與 publicSave 也會呼叫；已是正確形狀時不做任何事。
  // 沒有傳 s 就無處退料，超出上限的排程會先保留。
  function fitJobs(c, s) {
    const L = CAVE_LEVELS[c.lv]
    if (!L) return
    if (!c.deco || typeof c.deco !== 'object') c.deco = {}   // 【洞府裝飾】舊存檔補上擁有數量
    if (!c.jobs || typeof c.jobs !== 'object') c.jobs = {}
    if (!c.queue || typeof c.queue !== 'object') c.queue = {}
    for (const f of Object.keys(CAVE_FACS)) {
      if (!Array.isArray(c.jobs[f])) c.jobs[f] = [c.jobs[f] || null]
      if (!Array.isArray(c.queue[f])) c.queue[f] = []
      const jobs = c.jobs[f], queue = c.queue[f]
      // 截掉的工作移到排程最前面，只需再煉剩下的時間（以存檔最後結算的時間計）
      const cut = jobs.splice(L.slots).filter(Boolean).map(({ at, end, ...job }) => ({ ...job, ms: Math.max(0, end - Math.max(at, (s && s.t) || at)) }))
      queue.unshift(...cut)
      while (jobs.length < L.slots) jobs.push(null)
      if (s) while (queue.length > CAVE_QUEUE_MAX) caveRefund(s, f, queue.pop())
    }
  }
  // 檢查一筆工作，不合格回傳 null；queued = 排程中的工作（有 ms，沒有 at、end）
  function cleanJob(f, j, queued) {
    const fin = (v) => typeof v === 'number' && isFinite(v)
    const r = j && caveRecipe(f, j.r)
    if (!r || !(j.n >= 1) || !(queued ? fin(j.ms) && j.ms >= 0 : fin(j.end) && fin(j.at))) return null
    const n = Math.min(recipeBatch(r), Math.floor(j.n))
    const job = { r: j.r, n, ...(queued ? { ms: j.ms } : { at: j.at, end: j.end }), stones: Math.max(0, Number(j.stones) || 0) }
    // 保留開爐時的實付材料，改版後仍可原數退回。
    if (j.mats && typeof j.mats === 'object' && !Array.isArray(j.mats)) {
      const entries = Object.entries(j.mats)
      if (entries.length && entries.length <= 8 && entries.every(([id, count]) =>
        Object.prototype.hasOwnProperty.call(ITEMS, id) && Number.isInteger(count) && count > 0 && count <= 5000)) job.mats = j.mats
    }
    if (ITEMS[r.item].equip && AURAS.includes(j.aura)) job.aura = j.aura
    if (j.fate) job.fate = cleanJobFate(j.fate)
    return job
  }
  // 存檔檢查：去掉不存在的作物、靈獸、配方，修正長度（傳入 s 時，超出上限的排程會退回材料與靈石）
  function cleanCave(c, s) {
    if (!c || typeof c !== 'object') return null
    const fin = (v) => typeof v === 'number' && isFinite(v)
    const lv = Math.min(CAVE_MAX_LV, Math.max(1, Math.floor(Number(c.lv) || 1))), L = CAVE_LEVELS[lv]
    const plots = (Array.isArray(c.plots) ? c.plots : []).slice(0, L.plots).map((x) => (x && CAVE_CROPS[x.seed] && fin(x.at) ? { seed: x.seed, at: x.at } : null))
    const pens = (Array.isArray(c.pens) ? c.pens : []).slice(0, L.pens).map((x) => (x && CAVE_BEASTS[x.cub] && fin(x.at) ? { cub: x.cub, at: Math.max(0, x.at) } : null))
    const jobs = {}, queue = {}
    for (const f of Object.keys(CAVE_FACS)) {
      const js = c.jobs && c.jobs[f], q = c.queue && c.queue[f]
      jobs[f] = (Array.isArray(js) ? js : [js]).map((j) => cleanJob(f, j, false))   // 舊格式是單一工作或 null
      queue[f] = (Array.isArray(q) ? q : []).map((j) => cleanJob(f, j, true)).filter(Boolean)
    }
    const sc = c.sec, sec = sc && fin(sc.start) && fin(sc.t) ? { start: sc.start, t: sc.t, gain: Number(sc.gain) || 0, paid: Number(sc.paid) || 0, owe: Number(sc.owe) || 0 } : null
    // 洞府佈置：不是有效陣列或檢查不通過就清成 null（= 用預設佈局）
    const deco = cleanCaveDeco(c.deco)   // 擁有的裝飾
    const layout = Array.isArray(c.layout) && caveLayoutCheck(c.layout, deco).ok ? caveLayoutClean(c.layout) : null
    const out = { lv, plots, pens, jobs, queue, sec, bank: Math.min(CAVE_BANK_MAX, Math.max(0, Number(c.bank) || 0)), layout, deco }
    out.dummy = caveDummyCell(layout || CAVE_DEFAULT_LAYOUT, c.dummy)
    fitCave(out, s)
    return out
  }
  // 清空爐位，並從排程取出下一項開爐（at = 開爐時間）
  function caveNext(c, fac, slot, at) {
    const q = c.queue[fac].shift()
    if (!q) { c.jobs[fac][slot] = null; return }
    const { ms, ...job } = q
    c.jobs[fac][slot] = { ...job, at, end: at + ms }
  }
  // 空爐位立刻從排程補上（洞府擴建增加爐位時）
  function caveFill(c, now) {
    for (const fac of Object.keys(CAVE_FACS)) c.jobs[fac].forEach((job, i) => { if (!job) caveNext(c, fac, i, now) })
  }
  // 出爐：依成功率結算成品、圖鑑與熟練度（自動收取與手動收取共用；不負責清空爐位）
  function craftFinish(s, fac, job, out) {
    const F = CAVE_FACS[fac], r = caveRecipe(fac, job.r)
    const { B, C } = cleanJobFate(job.fate)
    const bonus = fac === 'qi' ? 0 : C * FATE[fac + 'C'].per
    if (r.refine) {
      const chance = craftLevels(s, r) * 0.02 + bonus
      let extra = 0
      for (let i = 0; i < job.n; i++) if (Math.random() < chance) extra++
      addItem(s, r.item, job.n + extra)
      codexAdd(s, 'c', r.item, job.n + extra, out)
      lifeAdd(s, fac, job.n * r.xp, out)
      log(out, F.name + '精煉成功 ' + job.n + ' 份，額外多得 ' + extra + ' 個，共獲得「' + ITEMS[r.item].name + '」× ' + (job.n + extra) + '。', 'gold')
      return
    }
    const rate = craftRate(s, r, B * FATE[fac + 'B'].per)
    let ok = 0
    for (let i = 0; i < job.n; i++) if (Math.random() < rate) ok++
    if (ok && ITEMS[r.item].equip) grantGear(s, r.item, ok * r.qty, job.aura, out, C)
    let produced = ok
    if (bonus) for (let i = 0; i < ok; i++) if (Math.random() < bonus) produced++
    if (ok && !ITEMS[r.item].equip) addItem(s, r.item, produced * r.qty)
    if (ok) codexAdd(s, 'c', r.item, produced * r.qty, out)
    // 只在收爐時計算實際份數，失敗份數給兩成熟練度。
    const xp = 10 * r.lv + Math.ceil(r.min / 5)
    lifeAdd(s, fac, ok * xp + (job.n - ok) * Math.ceil(xp / 5), out)
    const def = ITEMS[r.item]
    if (ok && def.equip) return log(out, F.name + "出爐：成功 " + ok + " / " + job.n + " 份。", "success")
    log(out, ok ? `${F.name}出爐：成功 ${ok} / ${job.n} 份，獲得 ${def.icon}「${def.name}」× ${produced * r.qty}${ok < job.n ? `（${job.n - ok} 份失敗，材料化為灰燼）` : ''}。` : `${F.name}出爐：${job.n} 份全部失敗，材料化為灰燼……`, ok ? 'gold' : 'danger')
  }
  // 煉製結算：煉好的自動收進背包，並接著煉排程的下一項（離線也照算）；回傳這次有出爐的設施
  function caveCraftSettle(s, now, out) {
    const done = [], c = s.cave
    if (!c || !CAVE_LEVELS[c.lv]) return done
    fitJobs(c, s)
    for (const fac of Object.keys(CAVE_FACS)) {
      const jobs = c.jobs[fac]
      for (;;) {
        // 多爐位時先處理最早完成的，排程才會依實際時間順序接續
        let slot = -1
        jobs.forEach((job, i) => { if (job && job.end <= now && (slot < 0 || job.end < jobs[slot].end)) slot = i })
        if (slot < 0) break
        const job = jobs[slot]
        caveNext(c, fac, slot, job.end)
        if (!caveRecipe(fac, job.r)) continue   // 配方已移除：略過，避免每次動作都出錯
        craftFinish(s, fac, job, out)
        if (!done.includes(fac)) done.push(fac)
      }
    }
    caveFill(c, now)
    return done
  }
  // 蘊藏的修為灌注到本層（突破後下一次動作就會自動補上）
  function caveFlow(s) {
    const c = s.cave
    if (!c || !(c.bank > 0)) return
    const req = required(s), room = req - s.xp
    if (room <= 0) return
    const mv = Math.min(room, c.bank * req)
    s.xp = Math.min(req, Math.round((s.xp + mv) * 100) / 100)
    c.bank = c.bank - mv / req < 1e-6 ? 0 : c.bank - mv / req
  }
  // 閉關結算：把 sec.t 到 now 這段時間的修為、靈石算進存檔（先蘊藏、再灌注到本層）；靈石不足、蘊藏已滿、滿 12 小時都會自動出關
  function caveSettle(s, now, out) {
    if (!s.cave) return
    caveFlow(s)
    const c = s.cave, sec = c.sec
    if (!sec) return
    const HR = 3600000, endAt = sec.start + CAVE_SEC_MAX_H * HR
    const want = Math.max(0, (Math.min(now, endAt) - sec.t) / HR)
    const frac = caveSecFrac(s), req = required(s), cost = caveSecCost(s)
    const hPay = cost > 0 ? Math.max(0, (s.stones - sec.owe) / cost) : Infinity
    const hRoom = frac > 0 ? Math.max(0, CAVE_BANK_MAX - (c.bank || 0) + (req - s.xp) / req) / frac : 0
    const h = Math.min(want, hPay, hRoom)
    if (h > 0) {
      c.bank = (c.bank || 0) + frac * h
      sec.gain += frac * h * req
      caveFlow(s)
      if (c.bank > CAVE_BANK_MAX) c.bank = CAVE_BANK_MAX
      const total = sec.owe + cost * h, pay = Math.floor(total + 1e-9)
      s.stones = Math.max(0, s.stones - pay); sec.paid += pay; sec.owe = total - pay
      sec.t += h * HR
    }
    if (h < want && h >= hRoom) caveSecStop(s, out, 'bank')
    else if (h < want && h >= hPay) caveSecStop(s, out, 'stones')
    else if (now >= endAt) caveSecStop(s, out, 'time')
  }
  function caveSecStop(s, out, why) {
    const sec = s.cave && s.cave.sec
    if (!sec) return
    s.cave.sec = null
    const txt = { bank: `洞府蘊藏的修為已滿（${CAVE_BANK_MAX} 層），你緩緩出關，先去突破吧。`, stones: '靈石耗盡，聚靈陣停止運轉，你被迫出關。', time: `閉關已滿 ${CAVE_SEC_MAX_H} 小時，你緩緩出關。`, leave: '你離開洞府，閉關中止。' }[why] || '你收功出關。'
    const bank = s.cave.bank > 0 ? `尚有相當於 ${Math.round(s.cave.bank * 100)}% 本層的修為蘊藏於洞府，突破後會自動灌注。` : ''
    log(out, `${txt}此次閉關 ${fmtDur((sec.t - sec.start) / 60000)}，共得修為 ${Math.round(sec.gain)}，耗費 ${sec.paid} 靈石。${bank}`, why === 'stones' ? 'danger' : 'gold')
  }
  /* =====================================================================
   * 【洞府自由佈置】設施、靈田、獸欄、樹、石燈、竹子、石塊、水池、石板路可以自由擺放
   *   s.cave.layout = null（用預設佈局）或 [{ t: 物件id, x, y }]（x, y 為占地左上角格座標）
   *   上方山壁與洞口、左右下方邊緣樹林、下方傳送陣固定不動（CAVE_BASE）。
   *   瀏覽器沒有 cave.json，所以固定格局直接寫在這裡（從 cave.json 的 rows 轉來）。
   * ===================================================================== */
  const CAVE_W = 40, CAVE_H = 28
  // cave.json 原始 rows（只用來產生 CAVE_BASE）
  const CAVE_RAW_ROWS = [
    'BBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBB', 'BBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBB',
    'BBBBBBBBBBBBBBBBBBB...BBBBBBBBBBBBBBBBBB', 'BBBBBBBBBBBBBBBBBB.....BBBBBBBBBBBBBBBBB',
    'BBBBBBBBBBBBBBBBBB.....BBBBBBBBBBBBBBBBB', 'BBBBBBBBBBBBBBBBBB.....BBBBBBBBBBBBBBBBB',
    'o......ooo..oBBo..........BBoo..o.....oo', 'ooo....ooo...BB...........BBBooooo.....B',
    'B.B.....B.........B....B......B.B.....oo', 'oo.............o......................oB',
    'B.............ooo.......BBBBBB.BBBBBB.oo', 'oo.............B....B...BBBBBB.BBBBBB..B',
    'B.......................BBBBBB.BBBBBB.oo', 'oo......................BBBBBB.BBBBBB..B',
    'B.....................................oo', 'oooo....oo....o.........BBBBBB.BBBBBB..B',
    'B.ooo...oo...oo.........BBBBBB.BBBBBB.oo', 'o..B....B.....B.........BBBBBB.BBBBBB..B',
    'B............o..........BBBBBB.BBBBBB.oo', 'o...........ooo...B....B....o.ooo...o..B',
    'B.....~~~~.B.B.............oooooo...oooo', 'oo..B~~~~~~.....B...........B.BBB...B..B',
    'B....~~~~~~~........................o.oo', 'oo...~~~~~~.B.....B....B..........Booo.B',
    'B...o...o.o...o.o.........BBo.....o.B.oo', 'oooooooooooooBBooo.....ooooooooooooooooB',
    'BoBoBoBoBoBoBoBoBoo...ooBoBoBoBoBoBoBoBo', '.B.B.B.B.B.B.B.B.B.....B.B.B.B.B.B.B.B.B',
  ]
  // 可佈置區：第 1～38 欄 × 第 6～24 列，加上洞口內第 19～21 欄 × 第 2～5 列
  const caveInArea = (x, y) => (x >= 1 && x <= 38 && y >= 6 && y <= 24) || (x >= 19 && x <= 21 && y >= 2 && y <= 5)
  // 傳送陣前方到出生點的保留區（只能鋪可走的石板路）：第 19～21 欄 × 第 21～24 列
  // 出生點是 cave.json 的 spawn [20.5, 22.6]，也就是格子 (20,22)，必須在保留區內，否則玩家進洞府會卡在物件裡
  const caveKeepClear = (x, y) => x >= 19 && x <= 21 && y >= 21 && y <= 24
  const CAVE_KEEP_CELLS = []   // 保留區的所有格子 [x, y]
  for (let y = 0; y < CAVE_H; y++) for (let x = 0; x < CAVE_W; x++) if (caveKeepClear(x, y)) CAVE_KEEP_CELLS.push([x, y])
  // 該格可不可以佈置；保留區可以鋪石板路，其他物件由 caveLayoutCheck 擋下
  const caveEditable = (x, y) => Number.isInteger(x) && Number.isInteger(y) && caveInArea(x, y)
  // 固定格局：可佈置區全部清成 '.'，其他照原樣
  const CAVE_BASE = CAVE_RAW_ROWS.map((row, y) => row.split('').map((ch, x) => (caveInArea(x, y) ? '.' : ch)).join(''))

  // 物件目錄：w×h 占地；walk 可否走在上面；fac 對應的設施；max 數量上限（設施為固定數量）；removable 可否收起
  const CAVE_OBJ = {
    sec: { name: '閉關蒲團', w: 2, h: 2, walk: false, fac: 'sec', max: 1, removable: false },
    dan: { name: '丹爐', w: 2, h: 2, walk: false, fac: 'dan', max: 1, removable: false },
    qi: { name: '煉器台', w: 3, h: 2, walk: false, fac: 'qi', max: 1, removable: false },
    fu: { name: '符案', w: 3, h: 2, walk: false, fac: 'fu', max: 1, removable: false },
    home: { name: '洞府石碑', w: 1, h: 1, walk: false, fac: 'home', max: 1, removable: false },
    plot: { name: '靈田', w: 3, h: 2, walk: false, fac: 'farm', max: 6, removable: false },
    pen: { name: '獸欄', w: 4, h: 2, walk: false, fac: 'ranch', max: 4, removable: false },
    sakura: { name: '櫻花樹', w: 2, h: 2, walk: false, fac: null, max: 16, removable: true },
    pine: { name: '松樹', w: 1, h: 1, walk: false, fac: null, max: 16, removable: true },
    lamp: { name: '石燈', w: 1, h: 1, walk: false, fac: null, max: 10, removable: true },
    bamboo: { name: '竹叢', w: 1, h: 2, walk: false, fac: null, max: 6, removable: true },
    rock: { name: '石塊', w: 1, h: 1, walk: false, fac: null, max: 10, removable: true },
    pond: { name: '蓮花水池', w: 5, h: 4, walk: false, fac: null, max: 1, removable: true },
    path: { name: '石板路', w: 1, h: 1, walk: true, fac: null, max: 160, removable: true },
  }

  /* 【洞府裝飾】純擺設，沒有任何數值加成。
   *   src：shop = 商店用靈石買（price 靈石）；craft = 煉器台用材料做（mats 材料，即時完成）；max：洞府最多放幾個
   *   擁有數量存在 s.cave.deco = { id: 數量 }，不進背包，所以不能賣、不能拍賣、不能交易；從佈局收起來不會減少。 */
  const CAVE_DECO_OWN_MAX = 99   // 每種最多擁有幾個
  const CAVE_DECO = {
    stoneTable: { name: '石桌石凳', w: 2, h: 2, walk: false, src: 'shop', price: 1800, max: 10 },
    bench: { name: '木長椅', w: 2, h: 1, walk: false, src: 'shop', price: 800, max: 10 },
    flowerbed: { name: '花圃', w: 2, h: 1, walk: false, src: 'shop', price: 900, max: 10 },
    bonsai: { name: '盆景', w: 1, h: 1, walk: false, src: 'shop', price: 600, max: 10 },
    lantern: { name: '紅燈籠柱', w: 1, h: 1, walk: false, src: 'shop', price: 500, max: 10 },
    well: { name: '古井', w: 2, h: 2, walk: false, src: 'shop', price: 3000, max: 10 },
    swing: { name: '鞦韆', w: 2, h: 2, walk: false, src: 'shop', price: 2400, max: 10 },
    wineJars: { name: '酒罈堆', w: 1, h: 1, walk: false, src: 'shop', price: 450, max: 10 },
    fence: { name: '木柵欄', w: 1, h: 1, walk: false, src: 'shop', price: 300, max: 60 },
    teaTable: { name: '茶几蒲團', w: 2, h: 1, walk: false, src: 'shop', price: 1200, max: 10 },
    scarecrow: { name: '稻草人', w: 1, h: 1, walk: false, src: 'shop', price: 400, max: 10 },
    censer: { name: '銅鼎香爐', w: 1, h: 1, walk: false, src: 'craft', mats: { steelIngot: 4, ingotB: 2 }, max: 10 },
    screen: { name: '玉石屏風', w: 3, h: 1, walk: false, src: 'craft', mats: { spiritJade: 8, plankD: 3, ingotD: 1 }, max: 10 },
    craneStatue: { name: '仙鶴石雕', w: 1, h: 1, walk: false, src: 'craft', mats: { spiritJade: 4, ingotC: 1 }, max: 10 },
    fountain: { name: '靈泉噴池', w: 2, h: 2, walk: false, src: 'craft', mats: { spiritJade: 8, ingotE: 3, dewD: 3 }, max: 10 },
    pavilion: { name: '八角涼亭', w: 3, h: 3, walk: false, src: 'craft', mats: { plankE: 8, plankF: 4, ingotE: 4 }, max: 10 },
    moneyTree: { name: '招財玉樹', w: 1, h: 1, walk: false, src: 'craft', mats: { spiritJade: 4, plankC: 2, ancientCoin: 2 }, max: 10 },
    weaponRack: { name: '兵器架', w: 2, h: 1, walk: false, src: 'craft', mats: { plankB: 4, steelIngot: 3, leatherB: 2 }, max: 10 },
    lionStatue: { name: '石獅子', w: 1, h: 1, walk: false, src: 'craft', mats: { spiritSand: 6, ingotB: 2 }, max: 10 },
    bridge: { name: '小拱橋', w: 3, h: 2, walk: true, src: 'craft', mats: { plankD: 6, plankE: 2, ingotD: 2 }, max: 10 },
    bookshelf: { name: '書架', w: 2, h: 1, walk: false, src: 'craft', mats: { plankB: 4, plankC: 2, leatherA: 2 }, max: 10 },
    crystal: { name: '靈晶簇', w: 1, h: 1, walk: false, src: 'craft', mats: { spiritJade: 3, spiritSand: 4, fireCrystal: 1 }, max: 10 },
  }
  // 自我檢查（材料 id 打錯、和原本物件撞名就在載入時丟錯），並把裝飾併進物件目錄
  for (const [id, { name, w, h, walk, max, mats }] of Object.entries(CAVE_DECO)) {
    for (const m of Object.keys(mats || {})) if (!Object.hasOwn(ITEMS, m)) throw new Error(`洞府裝飾「${name}」的材料不存在：${m}`)
    if (Object.hasOwn(CAVE_OBJ, id)) throw new Error(`洞府裝飾 id 重複：${id}`)
    CAVE_OBJ[id] = { name, w, h, walk, fac: null, max, removable: true, deco: true }
  }
  // 擁有數量的乾淨複本：舊存檔沒有這個欄位時回傳 {}，不認得的 id 與不正確的數量去掉
  function cleanCaveDeco(raw) {
    const deco = {}
    if (!raw || typeof raw !== 'object') return deco
    for (const id of Object.keys(CAVE_DECO)) {
      const n = Object.hasOwn(raw, id) ? Math.floor(raw[id]) : 0
      if (Number.isFinite(n) && n > 0) deco[id] = Math.min(CAVE_DECO_OWN_MAX, n)
    }
    return deco
  }
  // 購買、製作共用的檢查：回傳錯誤訊息，沒問題回傳空字串
  function caveDecoBlock(s, id, src, qty) {
    if (!s.cave) return '你還沒有洞府，請到主城找「洞府管事」購置。'
    if (typeof id !== 'string' || !Object.hasOwn(CAVE_DECO, id) || CAVE_DECO[id].src !== src) return src === 'shop' ? '商店沒有販售這個擺設。' : '煉器台不能製作這個擺設。'
    if (!Number.isInteger(qty) || qty < 1 || qty > CAVE_DECO_OWN_MAX) return `數量必須是 1～${CAVE_DECO_OWN_MAX} 的整數。`
    const own = cleanCaveDeco(s.cave.deco)[id] || 0
    if (own + qty > CAVE_DECO_OWN_MAX) return `${CAVE_DECO[id].name}最多擁有 ${CAVE_DECO_OWN_MAX} 個（目前 ${own} 個）。`
    return ''
  }
  function addCaveDeco(s, id, qty) {
    const deco = cleanCaveDeco(s.cave.deco)
    deco[id] = (deco[id] || 0) + qty
    s.cave.deco = deco
  }
  // 商店購買裝飾 → { ok, error }；失敗時不改動存檔
  function buyCaveDeco(s, id, qty) {
    const error = caveDecoBlock(s, id, 'shop', qty)
    if (error) return { ok: false, error }
    const { name, price } = CAVE_DECO[id], cost = price * qty
    if (!(s.stones >= cost)) return { ok: false, error: `靈石不足：${name} × ${qty} 需要 ${cost} 靈石。` }
    s.stones -= cost
    addCaveDeco(s, id, qty)
    return { ok: true, error: '' }
  }
  // 煉器台製作裝飾（一次 1 個，即時完成，不走煉製排程）→ { ok, error }；失敗時不改動存檔
  function craftCaveDeco(s, id) {
    const error = caveDecoBlock(s, id, 'craft', 1)
    if (error) return { ok: false, error }
    const mats = Object.entries(CAVE_DECO[id].mats)
    const lack = mats.find(([m, n]) => have(s, m) < n)
    if (lack) return { ok: false, error: `材料不足：「${ITEMS[lack[0]].name}」還差 ${lack[1] - have(s, lack[0])} 個。` }
    for (const [m, n] of mats) consumeItem(s, m, n)
    addCaveDeco(s, id, 1)
    return { ok: true, error: '' }
  }
  const CAVE_LAYOUT_MAX = 300   // 佈局最多幾項

  // 預設佈局：盡量還原原本洞府的樣子（cave.jpg）
  const CAVE_DEFAULT_LAYOUT = (() => {
    const L = []
    const put = (t, x, y) => L.push({ t, x, y })
    // 設施
    put('sec', 19, 3); put('dan', 13, 6); put('qi', 26, 6); put('fu', 30, 20); put('home', 16, 21)
    for (const [x, y] of [[3, 10], [7, 10], [11, 10], [3, 14], [7, 14], [11, 14]]) put('plot', x, y)
    for (const [x, y] of [[25, 11], [32, 11], [25, 16], [32, 16]]) put('pen', x, y)
    // 左下蓮花水池
    put('pond', 5, 20)
    // 櫻花樹
    for (const [x, y] of [[1, 7], [7, 6], [15, 10], [29, 6], [32, 6], [36, 8], [37, 13], [1, 17], [13, 18], [35, 22], [2, 23], [11, 23], [24, 23]]) put('sakura', x, y)
    // 松樹
    for (const [x, y] of [[14, 16], [28, 20], [36, 19], [1, 12], [38, 17], [15, 24], [27, 24], [33, 24], [6, 24]]) put('pine', x, y)
    // 石燈（夾道）
    for (const [x, y] of [[18, 7], [22, 7], [18, 18], [22, 18], [18, 21], [22, 21]]) put('lamp', x, y)
    // 竹叢
    put('bamboo', 8, 16)
    // 石塊
    for (const [x, y] of [[2, 6], [12, 6], [31, 6], [36, 6], [11, 20], [4, 21], [10, 22], [34, 23]]) put('rock', x, y)
    // 石板路：中央直路（洞口到傳送陣前）
    for (let y = 6; y <= 22; y++) for (let x = 19; x <= 21; x++) put('path', x, y)
    // 上方橫路（丹爐到煉器台前）
    for (let y = 8; y <= 9; y++) for (let x = 12; x <= 28; x++) if (x < 19 || x > 21) put('path', x, y)
    // 中間橫路（廣場往右到獸欄之間）
    for (let y = 13; y <= 14; y++) for (let x = 15; x <= 30; x++) if (x < 19 || x > 21) put('path', x, y)
    // 圓形廣場其餘部分
    for (const [y, xs] of [[11, [17, 18, 22, 23]], [12, [16, 17, 18, 22, 23, 24]], [15, [16, 17, 18, 22, 23, 24]], [16, [17, 18, 22, 23]]]) for (const x of xs) put('path', x, y)
    return L
  })()

  // 只留 t、x、y 的乾淨複本
  const caveLayoutClean = (layout) => layout.map((o) => ({ t: o.t, x: o.x, y: o.y }))
  // 取得目前佈局：存檔有且通過檢查就用存檔的，否則用預設佈局的複本
  // 同版本（fmt 相同）的存檔讀取時不會跑 migrate，所以這裡也要檢查，不合新規則的舊佈局才不會繼續卡住玩家
  const caveLayoutOf = (s) => {
    const l = s && s.cave && s.cave.layout
    return Array.isArray(l) && caveLayoutCheck(l, s.cave.deco).ok ? l : caveLayoutClean(CAVE_DEFAULT_LAYOUT)
  }

  // 檢查佈局 → { ok, error, bad: [出問題的索引] }；owned = 擁有的裝飾數量（s.cave.deco），省略當作都沒有
  function caveLayoutCheck(layout, owned) {
    const no = (error, bad = []) => ({ ok: false, error, bad })
    if (!Array.isArray(layout)) return no('佈局資料格式錯誤。')
    if (layout.length > CAVE_LAYOUT_MAX) return no(`物件太多了，最多 ${CAVE_LAYOUT_MAX} 個。`)
    // 每一項的格式
    for (let i = 0; i < layout.length; i++) {
      const o = layout[i]
      if (!o || typeof o !== 'object' || !Object.prototype.hasOwnProperty.call(CAVE_OBJ, o.t)) return no('有不認得的物件。', [i])
      if (!Number.isInteger(o.x) || !Number.isInteger(o.y)) return no(`${CAVE_OBJ[o.t].name}的位置不正確。`, [i])
    }
    // 數量：設施要剛好，場景物不超過上限
    const idxOf = {}
    layout.forEach((o, i) => { (idxOf[o.t] = idxOf[o.t] || []).push(i) })
    const deco = cleanCaveDeco(owned)
    for (const [t, d] of Object.entries(CAVE_OBJ)) {
      const list = idxOf[t] || [], own = deco[t] || 0
      // 裝飾要擁有才能放；擁有數超過 max 時由下面的上限檢查擋
      if (d.deco && own < d.max && list.length > own) return no(`${d.name}只擁有 ${own} 個。`, list.slice(own))
      if (!d.removable && list.length !== d.max) return no(`${d.name}的數量必須是 ${d.max} 個（目前 ${list.length} 個）。`, list)
      if (d.removable && list.length > d.max) return no(`${d.name}最多只能放 ${d.max} 個。`, list.slice(d.max))
    }
    // 出生點與傳送陣前方必須可走：不可走的物件只要有一格壓到保留區就不行（先於重疊檢查，提示才明確）
    // 只比對保留區的格子（座標來自玩家，不能拿來當迴圈起點，極大值會跑不完）
    const blockers = []
    layout.forEach((o, i) => {
      const d = CAVE_OBJ[o.t]
      if (!d.walk && CAVE_KEEP_CELLS.some(([x, y]) => x >= o.x && x < o.x + d.w && y >= o.y && y < o.y + d.h)) blockers.push(i)
    })
    if (blockers.length) return no('傳送陣前方要留空。', blockers)
    // 範圍與重疊：occ[y][x] = 占據這格的物件索引
    const occ = Array.from({ length: CAVE_H }, () => new Array(CAVE_W).fill(-1))
    for (let i = 0; i < layout.length; i++) {
      const o = layout[i], d = CAVE_OBJ[o.t]
      for (let y = o.y; y < o.y + d.h; y++) for (let x = o.x; x < o.x + d.w; x++) {
        if (!caveEditable(x, y)) return no(`${d.name}超出可以擺放的範圍。`, [i])
        const j = occ[y][x]
        if (j >= 0) return no(`${d.name}和${CAVE_OBJ[layout[j].t].name}重疊了。`, [j, i])
        occ[y][x] = i
      }
    }
    // 路線：從傳送陣前保留區出發（四方向），只走沒被不可走物件擋住的格子
    const { seen } = caveReachable(layout, occ)
    const reached = (x, y) => x >= 0 && y >= 0 && x < CAVE_W && y < CAVE_H && seen[y][x]
    for (let i = 0; i < layout.length; i++) {
      const o = layout[i], d = CAVE_OBJ[o.t]
      if (!d.fac) continue
      let ok = false
      for (let x = o.x; x < o.x + d.w && !ok; x++) ok = reached(x, o.y - 1) || reached(x, o.y + d.h)
      for (let y = o.y; y < o.y + d.h && !ok; y++) ok = reached(o.x - 1, y) || reached(o.x + d.w, y)
      if (!ok) return no(`${d.name}被擋住，走不過去。`, [i])
    }
    return { ok: true, error: '', bad: [] }
  }

  function caveReachable(layout, occ) {
    const open = (x, y) => x >= 0 && y >= 0 && x < CAVE_W && y < CAVE_H && caveEditable(x, y) &&
      (occ[y][x] < 0 || CAVE_OBJ[layout[occ[y][x]].t].walk)
    const seen = Array.from({ length: CAVE_H }, () => new Array(CAVE_W).fill(false))
    const queue = []
    for (let y = 0; y < CAVE_H; y++) for (let x = 0; x < CAVE_W; x++) if (caveKeepClear(x, y)) { seen[y][x] = true; queue.push([x, y]) }
    const DIRS = [[1, 0], [-1, 0], [0, 1], [0, -1]]
    for (let q = 0; q < queue.length; q++) {
      const [x, y] = queue[q]
      for (const [dx, dy] of DIRS) {
        const nx = x + dx, ny = y + dy
        if (open(nx, ny) && !seen[ny][nx]) { seen[ny][nx] = true; queue.push([nx, ny]) }
      }
    }
    return { seen, queue }
  }

  // 木樁不參與碰撞。石板路可通行，選位時優先留給行人。
  function caveDummyCell(layout, pos, moving = false) {
    const occ = Array.from({ length: CAVE_H }, () => new Array(CAVE_W).fill(-1))
    layout.forEach(({ t, x, y }, i) => {
      const { w, h } = CAVE_OBJ[t]
      for (let row = y; row < y + h; row++) occ[row].fill(i, x, x + w)
    })
    const { seen, queue } = caveReachable(layout, occ)
    const valid = (x, y) => caveEditable(x, y) && seen[y][x] && occ[y][x] < 0
    if (valid(pos?.x, pos?.y)) return { x: pos.x, y: pos.y }
    if (moving) return null
    let best = { x: 21, y: 22 }, distance = Infinity
    for (const [x, y] of queue) {
      const d = Math.abs(x - 23) + Math.abs(y - 17)
      if (d < distance && valid(x, y)) {
        best = { x, y }
        distance = d
      }
    }
    return best
  }

  function caveDummyOf(s) {
    const pos = caveDummyCell(caveLayoutOf(s), s?.cave?.dummy)
    if (s?.cave) s.cave.dummy = pos
    return pos
  }

  function caveDummyMove(s, p, out, ctx) {
    const c = atCave(s, ctx)
    const pos = caveDummyCell(caveLayoutOf(s), p, true)
    if (!pos) fail('請選擇能走到的空地。')
    c.dummy = pos
  }

  // 碰撞格局：CAVE_BASE 為底，不可走物件占地填 'B'（伺服器拿來當洞府的 rows）
  function caveGrid(layout) {
    const g = CAVE_BASE.map((r) => r.split(''))
    for (const o of Array.isArray(layout) ? layout : []) {
      const d = o && CAVE_OBJ[o.t]
      if (!d || d.walk || !Number.isInteger(o.x) || !Number.isInteger(o.y)) continue
      for (let y = o.y; y < o.y + d.h; y++) for (let x = o.x; x < o.x + d.w; x++) if (y >= 0 && y < CAVE_H && x >= 0 && x < CAVE_W) g[y][x] = 'B'
    }
    return g.map((r) => r.join(''))
  }

  // 設施互動點（格式同 cave.json 的 npcs）：放在占地正下方中間；靈田、獸欄各只回傳第一塊
  const CAVE_NPC_ORDER = ['sec', 'dan', 'qi', 'fu', 'plot', 'pen', 'home']
  function caveNpcs(layout) {
    const list = Array.isArray(layout) ? layout : []
    const npcs = []
    for (const t of CAVE_NPC_ORDER) {
      const o = list.find((e) => e && e.t === t && Number.isInteger(e.x) && Number.isInteger(e.y))
      if (!o) continue
      const d = CAVE_OBJ[t]
      npcs.push({ id: 'cave_' + d.fac, name: d.name, x: o.x + d.w / 2, y: o.y + d.h + 0.4, panel: 'cave', tab: d.fac, obj: true, color: '#e7c35a' })
    }
    return npcs
  }

  const needCave = (s) => { if (!s.cave) fail('你還沒有洞府，請到主城找「洞府管事」購置。'); fitJobs(s.cave, s); return s.cave }
  const actionKey = value => typeof value === 'string' ? value : ''
  const actionIndex = value => {
    const i = typeof value === 'string' && value.trim() ? Number(value) : value
    return Number.isInteger(i) && i >= 0 ? i : -1
  }
  const caveFac = (p) => { const fac = actionKey(p.fac); if (!Object.hasOwn(CAVE_FACS, fac)) fail('沒有這個設施。'); return fac }
  const atCave = (s, ctx) => { const c = needCave(s); if (!ctx || !ctx.inCave) fail('要回到自己的洞府才能使用這裡的設施。'); return c }
  const pickIdx = (arr, i) => (i == null ? arr.map((_, k) => k) : [actionIndex(i)].filter((k) => k >= 0 && k < arr.length))
  function rollBeast(b) {
    const got = []
    for (const o of b.out) if (o.p == null || Math.random() < o.p) got.push({ item: o.item, qty: randomInt(o.qty[0], o.qty[1]) })
    return got
  }
  const sumLoot = (list) => { const m = {}; for (const l of list) m[l.item] = (m[l.item] || 0) + l.qty; return Object.entries(m).map(([item, qty]) => ({ item, qty })) }
  const CAVE_ACTIONS = {
    caveDummyMove,
    caveLayout(s, p, out, ctx) {   // 洞府自由佈置：儲存佈局（layout 為 null = 恢復預設）
      const c = needCave(s)
      if (!ctx || !ctx.inCave) fail('要回到自己的洞府才能佈置。')
      const layout = p ? p.layout : undefined
      if (layout === null) { c.layout = null; caveDummyOf(s); log(out, '洞府已恢復預設佈置。', 'gold'); return }
      const r = caveLayoutCheck(layout, c.deco)
      if (!r.ok) fail(r.error)
      c.layout = caveLayoutClean(layout)
      caveDummyOf(s)
      log(out, '洞府佈置已儲存。', 'gold')
    },
    caveBuy(s, p, out) {   // 主城洞府管事：購置洞府
      if (s.cave) fail('你已經擁有洞府了。')
      if (s.stones < CAVE_BUY) fail(`購置洞府需要 ${CAVE_BUY} 靈石，靈石不足。`)
      s.stones -= CAVE_BUY
      s.cave = newCave()
      log(out, `花費 ${CAVE_BUY} 靈石，購得一處「${CAVE_LEVELS[1].name}」！從此有了自己的修行之所：可閉關、種田、養殖、煉丹、煉器、制符。`, 'gold')
    },
    caveUpgrade(s, p, out, ctx) {
      const c = needCave(s), next = CAVE_LEVELS[c.lv + 1]
      if (!next) fail('洞府已擴建到最高等級。')
      const cost = next.cost
      if (cost.realm && s.realm < cost.realm) fail(`擴建為「${next.name}」需要${REALMS[cost.realm]}期以上的修為。`)
      const lack = Object.entries(cost.mats || {}).find(([m, n]) => have(s, m) < n)
      if (lack) fail(`擴建材料不足：「${ITEMS[lack[0]].name}」還差 ${lack[1] - have(s, lack[0])} 個。`)
      if (s.stones < cost.stones) fail(`擴建需要 ${cost.stones} 靈石，靈石不足。`)
      s.stones -= cost.stones
      for (const [m, n] of Object.entries(cost.mats || {})) consumeItem(s, m, n)
      c.lv++
      fitCave(c, s)
      caveFill(c, ctx ? ctx.now : Date.now())   // 新增的爐位立刻接上排程
      log(out, `洞府擴建為「${next.name}」！靈田 ${next.plots} 塊、獸欄 ${next.pens} 座、煉製爐位 ${next.slots} 個，閉關與煉製效率提升。`, 'gold')
    },
    caveShop(s, p, out) {
      const id = actionKey(p.id), def = validItemId(id) && ITEMS[id]
      if (!def || !def.buy || !CAVE_SHOP.includes(id)) fail('洞府管事沒有販售這個。')
      const n = Math.max(1, Math.min(99, Math.floor(Number(p.n) || 1))), price = buyPrice(s, id) * n
      if (s.stones < price) fail(`靈石不足：${def.name} × ${n} 需要 ${price} 靈石。`)
      s.stones -= price
      addItem(s, id, n)
      log(out, `花費 ${price} 靈石，向洞府管事購得「${def.name}」× ${n}。`, 'gold')
    },
    caveDecoBuy(s, p, out) {   // 洞府裝飾：用靈石購買（和 caveShop 一樣，不必人在洞府）
      needCave(s)
      const r = buyCaveDeco(s, p.id, p.n)
      if (!r.ok) fail(r.error)
      log(out, `買下「${CAVE_DECO[p.id].name}」×${p.n}，已放進洞府倉庫。`, 'gold')
    },
    caveDecoCraft(s, p, out, ctx) {   // 洞府裝飾：在煉器台用材料製作 1 個，即時完成
      atCave(s, ctx)
      const r = craftCaveDeco(s, p.id)
      if (!r.ok) fail(r.error)
      log(out, `在煉器台做好「${CAVE_DECO[p.id].name}」，已放進洞府倉庫。`, 'gold')
    },
    caveSeclude(s, p, out, ctx) {
      const c = needCave(s)
      if (p.on === false) { if (!c.sec) fail('你目前沒有在閉關。'); return caveSecStop(s, out, 'stop') }
      if (!ctx.inCave) fail('要回到自己的洞府才能閉關。')
      if (c.sec) fail('你已經在閉關了。')
      if ((c.bank || 0) >= CAVE_BANK_MAX - 1e-6) fail(`洞府蘊藏的修為已滿（${CAVE_BANK_MAX} 層），請先突破境界。`)
      const cost = caveSecCost(s)
      if (cost > 0 && s.stones < cost) fail(`靈石不足：閉關每小時消耗 ${cost} 靈石，至少要備妥一小時的份量。`)
      c.sec = { start: ctx.now, t: ctx.now, gain: 0, paid: 0, owe: 0 }
      log(out, `你盤坐蒲團、開啟聚靈陣閉關：每小時約得修為 ${Math.round(caveSecRate(s))}、耗費 ${cost} 靈石。下線也會繼續，最長 ${CAVE_SEC_MAX_H} 小時；本層修為滿了會先蘊藏起來，突破後自動灌注。離開洞府即出關。`, 'gold')
    },
    cavePlant(s, p, out, ctx) {
      const c = atCave(s, ctx), seed = actionKey(p.seed), crop = Object.hasOwn(CAVE_CROPS, seed) && CAVE_CROPS[seed]
      if (!crop) fail('沒有這種種子。')
      if (c.lv < crop.lv) fail(`「${ITEMS[seed].name}」需要洞府擴建到「${CAVE_LEVELS[crop.lv].name}」才能種植。`)
      const idx = pickIdx(c.plots, p.i)
      if (!idx.length) fail('沒有這塊靈田。')
      if (p.i != null && c.plots[idx[0]]) fail('這塊靈田已經種了東西。')
      let n = 0
      for (const i of idx) { if (c.plots[i] || have(s, seed) <= 0) continue; consumeItem(s, seed); c.plots[i] = { seed, at: ctx.now }; n++ }
      if (!n) fail(c.plots.every(Boolean) ? '靈田都種滿了。' : `沒有「${ITEMS[seed].name}」了，可向洞府管事購買。`)
      log(out, `在 ${n} 塊靈田播下「${ITEMS[seed].name}」，約 ${fmtDur(crop.min)}後可收成。`, 'success')
    },
    caveHarvest(s, p, out, ctx) {
      const c = atCave(s, ctx), got = []
      let n = 0
      for (const i of pickIdx(c.plots, p.i)) {
        const pl = c.plots[i], crop = pl && CAVE_CROPS[pl.seed]
        if (!crop || ctx.now < pl.at + crop.min * 60000) continue
        const q = randomInt(crop.qty[0], crop.qty[1])
        addItem(s, crop.crop, q); got.push({ item: crop.crop, qty: q })
        c.plots[i] = null; n++
      }
      if (!n) fail('還沒有可以收成的作物。')
      log(out, `收成 ${n} 塊靈田：${lootText(sumLoot(got))}。`, 'gold')
    },
    caveClear(s, p, out, ctx) {   // 剷除還沒長好的作物（種子不退）
      const c = atCave(s, ctx), i = actionIndex(p.i)
      if (!c.plots[i]) fail('這塊靈田是空的。')
      c.plots[i] = null
      log(out, '你剷除了靈田上的作物。')
    },
    caveCub(s, p, out, ctx) {   // 把靈獸幼崽放進獸欄
      const c = atCave(s, ctx), cub = actionKey(p.cub), b = Object.hasOwn(CAVE_BEASTS, cub) && CAVE_BEASTS[cub]
      if (!b) fail('沒有這種靈獸。')
      if (c.lv < b.lv) fail(`「${b.name}」需要洞府擴建到「${CAVE_LEVELS[b.lv].name}」才能飼養。`)
      if (have(s, cub) <= 0) fail(`沒有「${ITEMS[cub].name}」，可向洞府管事購買。`)
      const i = p.i == null ? c.pens.findIndex((x) => !x) : actionIndex(p.i)
      if (!(i >= 0 && i < c.pens.length)) fail('獸欄都滿了。')
      if (c.pens[i]) fail('這座獸欄已經有靈獸了。')
      consumeItem(s, cub)
      c.pens[i] = { cub, at: 0 }
      log(out, `「${b.icon} ${b.name}」住進了獸欄。餵牠${Object.entries(b.feed).map(([m, k]) => `${ITEMS[m].name} × ${k}`).join('、')}就會開始產出。`, 'success')
    },
    caveFeed(s, p, out, ctx) {
      const c = atCave(s, ctx)
      let n = 0, lack = null
      for (const i of pickIdx(c.pens, p.i)) {
        const pen = c.pens[i], b = pen && CAVE_BEASTS[pen.cub]
        if (!b || pen.at) continue
        const miss = Object.entries(b.feed).find(([m, k]) => have(s, m) < k)
        if (miss) { lack = lack || `「${b.name}」要吃的「${ITEMS[miss[0]].name}」不夠（每次 ${miss[1]} 個）`; continue }
        for (const [m, k] of Object.entries(b.feed)) consumeItem(s, m, k)
        pen.at = ctx.now; n++
      }
      if (!n) fail(lack ? `${lack}。` : '沒有需要餵食的靈獸。')
      log(out, `餵食了 ${n} 隻靈獸${lack ? `（${lack}）` : ''}。`, 'success')
    },
    caveCollect(s, p, out, ctx) {
      const c = atCave(s, ctx), got = []
      let n = 0
      for (const i of pickIdx(c.pens, p.i)) {
        const pen = c.pens[i], b = pen && CAVE_BEASTS[pen.cub]
        if (!b || !pen.at || ctx.now < pen.at + b.min * 60000) continue
        const g = rollBeast(b); g.forEach((l) => addItem(s, l.item, l.qty)); got.push(...g)
        pen.at = 0; n++
      }
      if (!n) fail('靈獸還沒有產出。')
      log(out, `從 ${n} 座獸欄收取：${lootText(sumLoot(got))}。靈獸餓了，記得再餵食。`, 'gold')
    },
    caveRelease(s, p, out, ctx) {
      const c = atCave(s, ctx), i = actionIndex(p.i), pen = c.pens[i]
      if (!pen) fail('這座獸欄是空的。')
      c.pens[i] = null
      log(out, `你將「${(CAVE_BEASTS[pen.cub] || {}).name || '靈獸'}」放歸山林。`)
    },
    caveCraft(s, p, out, ctx) {
      const c = atCave(s, ctx), fac = caveFac(p), F = CAVE_FACS[fac], queue = c.queue[fac]
      if (retiredRecipe(fac, actionKey(p.r))) fail('此丹已不能煉製，可從妖獸身上取得')
      const slot = c.jobs[fac].findIndex((job) => !job)   // -1 = 沒有空爐位，改排入排程
      if (slot < 0 && queue.length >= CAVE_QUEUE_MAX) fail('爐位與排程都滿了。')
      const r = caveRecipe(fac, actionKey(p.r))
      if (!r) fail('沒有這個配方。')
      if (r.job && s.life[fac].lv < r.job) fail('此配方需要' + LIFE[fac].name + ' ' + r.job + ' 級。')
      if (c.lv < r.lv) fail(`這個配方需要洞府擴建到「${CAVE_LEVELS[r.lv].name}」。`)
      const n = Math.max(1, Math.min(recipeBatch(r), Math.floor(Number(p.n) || 1)))
      const mats = batchMats(r.mats, n)
      const dose = auraCost(r, p.aura)
      if (dose) mats[p.aura] = dose * n
      const lack = Object.entries(mats).find(([m, k]) => have(s, m) < k)
      if (lack) fail(`材料不足：「${ITEMS[lack[0]].name}」需要 ${lack[1]} 個，你只有 ${have(s, lack[0])} 個。`)
      const stones = (r.stones || 0) * n
      if (s.stones < stones) fail(`需要 ${stones} 靈石，靈石不足。`)
      s.stones -= stones
      for (const [m, k] of Object.entries(mats)) consumeItem(s, m, k)
      const ms = caveMs(s, r, n)
      const fate = { A: fateLv(s, fac + 'A'), B: fateLv(s, fac + 'B'), C: fateLv(s, fac + 'C') }
      const job = { r: r.id, n, fate, stones, mats, ...(dose ? { aura: p.aura } : {}) }
      if (slot < 0) {
        queue.push({ ...job, ms })
        log(out, `${F.name}爐位已滿，「${ITEMS[r.item].name}」× ${n} 份已排入第 ${queue.length} 順位${stones ? `，耗費 ${stones} 靈石` : ''}，需時 ${fmtDur(ms / 60000)}。`, 'success')
        return
      }
      c.jobs[fac][slot] = { ...job, at: ctx.now, end: ctx.now + ms }
      log(out, `${F.name}開爐${F.verb}：「${ITEMS[r.item].name}」× ${n} 份${stones ? `，耗費 ${stones} 靈石` : ''}，約 ${fmtDur(ms / 60000)}後完成。`, 'success')
    },
    caveClaim(s, p, out, ctx) {
      const c = atCave(s, ctx), fac = caveFac(p), jobs = c.jobs[fac]
      let slot = p.slot == null ? jobs.findIndex((x) => x && x.end <= ctx.now) : actionIndex(p.slot)
      // runAction 會先跑 advance，煉好的此時已自動收進背包，不必再報錯
      if (!(jobs[slot] && jobs[slot].end <= ctx.now) && ctx.caveDone && ctx.caveDone.includes(fac)) return
      if (p.slot == null && slot < 0) slot = jobs.findIndex(Boolean)
      const job = jobs[slot]
      if (!job) fail('爐中沒有東西。')
      if (ctx.now < job.end) fail(`還要 ${fmtCd(job.end - ctx.now)} 才完成。`)
      caveNext(c, fac, slot, job.end)
      craftFinish(s, fac, job, out)
    },
    caveCancel(s, p, out, ctx) {   // 中途熄爐：材料與靈石全數退回，並接著煉排程的下一項
      const c = atCave(s, ctx), fac = caveFac(p), jobs = c.jobs[fac]
      let slot = p.slot == null ? jobs.findIndex((x) => x && x.end > ctx.now) : actionIndex(p.slot)
      if (p.slot == null && slot < 0) slot = jobs.findIndex(Boolean)
      const job = jobs[slot]
      if (!job) fail('爐中沒有東西。')
      // 操作前會先自動出爐並接續排程，爐位可能已換成下一筆；有帶 end 就核對是不是同一爐
      if (p.end != null && job.end !== Number(p.end)) fail('這一爐已經換成下一項了，請再確認一次。')
      if (ctx.now >= job.end) fail('已經煉好了，直接收取吧。')
      caveRefund(s, fac, job)
      caveNext(c, fac, slot, ctx.now)
      log(out, `${CAVE_FACS[fac].name}熄爐，材料${job.stones ? '與靈石' : ''}已全數取回。`)
    },
    caveDequeue(s, p, out, ctx) {   // 取消排程第 i 筆（從 0 起算）：材料與靈石全數退回
      const c = atCave(s, ctx), fac = caveFac(p), i = p.i == null ? -1 : actionIndex(p.i), job = c.queue[fac][i]
      if (!job) fail('沒有這筆排程。')
      // 排程可能已往前遞補；有帶配方 r、份數 n 就核對是不是同一筆
      if ((p.r != null && job.r !== p.r) || (p.n != null && job.n !== Number(p.n))) fail('排程已經變動了，請再確認一次。')
      c.queue[fac].splice(i, 1)
      caveRefund(s, fac, job)
      log(out, `已取消${CAVE_FACS[fac].name}排程「${ITEMS[caveRecipe(fac, job.r).item].name}」× ${job.n} 份，材料${job.stones ? '與靈石' : ''}已全數取回。`)
    },
  }

  /* 寶箱（秘境寶箱、萬寶令）開出的物品池：weight 越大越容易開到 */
  const LOOTBOX_POOL = [
    { item: 'stonePouch', weight: 20, min: 1, max: 2 },
    { item: 'hpPill', weight: 18, min: 2, max: 4 },
    { item: 'bigQi', weight: 14, min: 1, max: 3 },
    { item: 'huichun', weight: 10, min: 1, max: 2 },
    { item: 'kuangbao', weight: 8, min: 1, max: 2 },
    { item: 'jinzhong', weight: 8, min: 1, max: 2 },
    { item: 'spiritJade', weight: 8, min: 1, max: 2 },
    { item: 'ancientCoin', weight: 7, min: 1, max: 2 },
    { item: 'advancedFeed', weight: 6, min: 1, max: 2 },
    { item: 'pojing', weight: 4, min: 1, max: 1 },
    { item: 'jadePouch', weight: 4, min: 1, max: 1 },
    { item: 'starIron', weight: 3, min: 1, max: 1 },
    { item: 'zhuanggu', weight: 3, min: 1, max: 1 },
    { item: 'kaiqiao', weight: 3, min: 1, max: 1 },
    { item: 'ningshen', weight: 3, min: 1, max: 1 },
    { item: 'zhuanyun', weight: 3, min: 1, max: 1 },
    { item: 'cuiguDan', weight: 1, min: 1, max: 1 },
    { item: 'tongmingDan', weight: 1, min: 1, max: 1 },
    { item: 'tongshenDan', weight: 1, min: 1, max: 1 },
    { item: 'tianmingDan', weight: 1, min: 1, max: 1 },
    { item: 'dujie', weight: 1, min: 1, max: 1 },
  ]

  // ───── 秘境靈寵掉落（原 index.html）─────
  /* =========================================================
   * 秘境／狩獵地點：依境界解鎖
   * 新增地點：在陣列中加入一個物件。欄位：
   *   id、name、icon  地點識別、名稱、圖示
   *   reqRealm        需要的境界，對應 REALMS 陣列的索引（0=煉氣期即可進入，1=築基期…以此類推）
   *   ticket          門票價格（靈石）：每次進入該秘境要先購票，離開後再次進入須重新購票；不填或 0 = 免費
   *   desc            地點說明
   *   monsters        此地點可挑戰的怪物陣列，每筆欄位：
   *     id、name、icon      怪物識別、名稱、圖示
   *     hp                  氣血
   *     atkMin / atkMax     攻擊力區間
   *     exp                 擊敗後獲得的修為（經驗）
   *     loot                掉落表，陣列每筆為
   *                         { item: 道具id(需存在於 ITEMS), chance: 掉落機率(0~1), min, max: 掉落數量範圍 }
   * ========================================================= */
  const LOCATIONS = [
    {
      id: 'luoxiagu', name: '落霞谷', icon: '🍂', reqRealm: 0, ticket: 20,
      desc: '妖獸出沒的荒谷，適合煉氣期弟子歷練身手。',
      monsters: [
        { id: 'wolf', name: '赤血狼', icon: '🐺', hp: 60, atkMin: 4, atkMax: 9, exp: 18, loot: [{ item: 'beastHide', chance: 0.6, min: 1, max: 2 }, { item: 'spiritGrass', chance: 0.4, min: 1, max: 1 }, { item: 'wolfFang', chance: 0.5, min: 1, max: 2 }, { item: 'beastBlood', chance: 0.08, min: 1, max: 1 }] },
        { id: 'bat', name: '夜魘蝠', icon: '🦇', hp: 45, atkMin: 3, atkMax: 7, exp: 14, loot: [{ item: 'spiritGrass', chance: 0.5, min: 1, max: 2 }, { item: 'batWing', chance: 0.55, min: 1, max: 2 }, { item: 'soulFire', chance: 0.06, min: 1, max: 1 }] },
        { id: 'boar', name: '鐵甲野豬', icon: '🐗', hp: 90, atkMin: 6, atkMax: 12, exp: 28, loot: [{ item: 'beastHide', chance: 0.7, min: 1, max: 3 }, { item: 'demonCore', chance: 0.15, min: 1, max: 1 }, { item: 'beastBlood', chance: 0.2, min: 1, max: 1 }, { item: 'blackIron', chance: 0.12, min: 1, max: 1 }] },
      ],
    },
    {
      id: 'wanyao', name: '萬妖山脈', icon: '🏔️', reqRealm: 1, ticket: 100,
      desc: '妖氣濃郁的連綿山脈，築基期以上弟子方能全身而退。',
      monsters: [
        { id: 'tiger', name: '玄紋妖虎', icon: '🐯', hp: 160, atkMin: 12, atkMax: 20, exp: 55, loot: [{ item: 'demonCore', chance: 0.4, min: 1, max: 2 }, { item: 'beastHide', chance: 0.5, min: 1, max: 2 }, { item: 'tigerBone', chance: 0.35, min: 1, max: 1 }, { item: 'beastBlood', chance: 0.3, min: 1, max: 2 }] },
        { id: 'serpent', name: '赤焰蛟', icon: '🐍', hp: 220, atkMin: 16, atkMax: 26, exp: 75, loot: [{ item: 'demonCore', chance: 0.45, min: 1, max: 2 }, { item: 'jadeSlip', chance: 0.1, min: 1, max: 1 }, { item: 'snakeGall', chance: 0.35, min: 1, max: 1 }, { item: 'fireLotus', chance: 0.1, min: 1, max: 1 }, { item: 'dragonScale', chance: 0.04, min: 1, max: 1 }] },
        { id: 'golem', name: '岩甲傀儡', icon: '🗿', hp: 300, atkMin: 10, atkMax: 18, exp: 65, loot: [{ item: 'thunderCrystal', chance: 0.08, min: 1, max: 1 }, { item: 'beastHide', chance: 0.6, min: 2, max: 4 }, { item: 'blackIron', chance: 0.5, min: 1, max: 2 }, { item: 'golemCore', chance: 0.25, min: 1, max: 1 }, { item: 'spiritJade', chance: 0.15, min: 1, max: 1 }, { item: 'starIron', chance: 0.04, min: 1, max: 1 }] },
      ],
    },
    {
      id: 'taixu', name: '太虛幻境', icon: '🌌', reqRealm: 2, ticket: 400,
      desc: '虛實交錯的秘境，金丹期以上方可窺其堂奧。',
      monsters: [
        { id: 'phoenix', name: '赤羽幻鳳', icon: '🐦', hp: 480, atkMin: 28, atkMax: 42, exp: 160, loot: [{ item: 'thunderCrystal', chance: 0.25, min: 1, max: 2 }, { item: 'jadeSlip', chance: 0.3, min: 1, max: 1 }, { item: 'phoenixFeather', chance: 0.2, min: 1, max: 1 }, { item: 'fireLotus', chance: 0.3, min: 1, max: 1 }, { item: 'spiritJade', chance: 0.25, min: 1, max: 2 }] },
        { id: 'kraken', name: '深淵章鬼', icon: '🐙', hp: 560, atkMin: 24, atkMax: 38, exp: 150, loot: [{ item: 'jadeSlip', chance: 0.35, min: 1, max: 2 }, { item: 'inkPearl', chance: 0.25, min: 1, max: 1 }, { item: 'iceSilk', chance: 0.3, min: 1, max: 2 }, { item: 'soulFire', chance: 0.2, min: 1, max: 1 }, { item: 'starIron', chance: 0.06, min: 1, max: 1 }] },
      ],
    },
    {
      id: 'miwu', name: '迷霧沼澤', icon: '🌫️', reqRealm: 0, ticket: 25,
      desc: '終年瘴氣瀰漫的濕地，毒物遍布，卻也盛產靈草，適合初入道途者磨練。',
      monsters: [
        { id: 'toad', name: '毒瘴蟾', icon: '🐸', hp: 70, atkMin: 5, atkMax: 10, exp: 20, loot: [{ item: 'toadVenom', chance: 0.55, min: 1, max: 2 }, { item: 'spiritGrass', chance: 0.5, min: 1, max: 2 }, { item: 'beastBlood', chance: 0.06, min: 1, max: 1 }] },
        { id: 'leech', name: '泥沼水蛭', icon: '🪱', hp: 55, atkMin: 4, atkMax: 8, exp: 15, loot: [{ item: 'spiritGrass', chance: 0.55, min: 1, max: 2 }, { item: 'beastHide', chance: 0.3, min: 1, max: 1 }, { item: 'soulFire', chance: 0.04, min: 1, max: 1 }] },
        { id: 'croc', name: '沼澤鱷妖', icon: '🐊', hp: 120, atkMin: 8, atkMax: 14, exp: 36, loot: [{ item: 'crocScale', chance: 0.6, min: 1, max: 2 }, { item: 'demonCore', chance: 0.15, min: 1, max: 1 }, { item: 'blackIron', chance: 0.12, min: 1, max: 1 }, { item: 'beastBlood', chance: 0.15, min: 1, max: 1 }] },
      ],
    },
    {
      id: 'youming', name: '幽冥鬼域', icon: '🪦', reqRealm: 1, ticket: 120,
      desc: '陰風慘慘的亂葬荒原，遊魂白骨徘徊不去，築基期以上方敢涉足。',
      monsters: [
        { id: 'wraith', name: '遊魂', icon: '👻', hp: 190, atkMin: 14, atkMax: 22, exp: 60, loot: [{ item: 'soulFire', chance: 0.35, min: 1, max: 1 }, { item: 'ghostJade', chance: 0.08, min: 1, max: 1 }, { item: 'jadeSlip', chance: 0.08, min: 1, max: 1 }] },
        { id: 'skeleton', name: '白骨衛士', icon: '💀', hp: 260, atkMin: 12, atkMax: 20, exp: 70, loot: [{ item: 'boneShard', chance: 0.5, min: 1, max: 2 }, { item: 'blackIron', chance: 0.4, min: 1, max: 2 }, { item: 'ancientCoin', chance: 0.1, min: 1, max: 1 }] },
        { id: 'ghoul', name: '血屍', icon: '🧟', hp: 340, atkMin: 16, atkMax: 24, exp: 88, loot: [{ item: 'demonCore', chance: 0.4, min: 1, max: 2 }, { item: 'ghostJade', chance: 0.2, min: 1, max: 1 }, { item: 'beastBlood', chance: 0.35, min: 1, max: 2 }, { item: 'soulFire', chance: 0.2, min: 1, max: 1 }] },
      ],
    },
    {
      id: 'fentian', name: '焚天火山', icon: '🌋', reqRealm: 2, ticket: 450,
      desc: '地火噴湧、岩漿奔流的絕地，唯有金丹期的護體靈力才撐得住酷熱。',
      monsters: [
        { id: 'lizard', name: '熔岩蜥', icon: '🦎', hp: 353, atkMin: 33, atkMax: 44, exp: 107, loot: [{ item: 'lavaCore', chance: 0.2, min: 1, max: 1 }, { item: 'fireLotus', chance: 0.3, min: 1, max: 1 }, { item: 'spiritJade', chance: 0.2, min: 1, max: 2 }, { item: 'starIron', chance: 0.05, min: 1, max: 1 }] },
        { id: 'lion', name: '烈焰獅', icon: '🦁', hp: 409, atkMin: 32, atkMax: 44, exp: 118, loot: [{ item: 'lionMane', chance: 0.45, min: 1, max: 2 }, { item: 'fireLotus', chance: 0.3, min: 1, max: 1 }, { item: 'thunderCrystal', chance: 0.15, min: 1, max: 1 }, { item: 'phoenixFeather', chance: 0.08, min: 1, max: 1 }] },
      ],
    },
    {
      id: 'jiuyouice', name: '九幽冰原', icon: '❄️', reqRealm: 3, ticket: 1200,
      desc: '極北寒域，冰風蝕骨。元嬰期修士方能以元神抵禦刺骨寒意。',
      monsters: [
        { id: 'snowleopard', name: '霜牙雪豹', icon: '🐆', hp: 537, atkMin: 22, atkMax: 30, exp: 152, loot: [{ item: 'iceSilk', chance: 0.4, min: 1, max: 2 }, { item: 'frostCrystal', chance: 0.1, min: 1, max: 1 }, { item: 'inkPearl', chance: 0.12, min: 1, max: 1 }, { item: 'starIron', chance: 0.08, min: 1, max: 1 }] },
        { id: 'icebear', name: '冰晶巨熊', icon: '🐻‍❄️', hp: 632, atkMin: 24, atkMax: 32, exp: 174, loot: [{ item: 'frostCrystal', chance: 0.18, min: 1, max: 1 }, { item: 'iceSilk', chance: 0.35, min: 1, max: 2 }, { item: 'dragonScale', chance: 0.08, min: 1, max: 1 }, { item: 'jadeSlip', chance: 0.3, min: 1, max: 2 }] },
      ],
    },
    {
      id: 'jiutianlei', name: '九天雷澤', icon: '⚡', reqRealm: 4, ticket: 2500,
      desc: '雷霆終日不歇的天外澤國，化神期修士才能在雷罰中立足。',
      monsters: [
        { id: 'thunderhawk', name: '雷翼鷹', icon: '🦅', hp: 617, atkMin: 25, atkMax: 33, exp: 218, loot: [{ item: 'thunderCrystal', chance: 0.4, min: 1, max: 2 }, { item: 'thunderEssence', chance: 0.12, min: 1, max: 1 }, { item: 'phoenixFeather', chance: 0.12, min: 1, max: 1 }, { item: 'starIron', chance: 0.1, min: 1, max: 1 }] },
        { id: 'thunderrhino', name: '雷霆犀', icon: '🦏', hp: 720, atkMin: 26, atkMax: 35, exp: 251, loot: [{ item: 'thunderEssence', chance: 0.2, min: 1, max: 1 }, { item: 'thunderCrystal', chance: 0.35, min: 1, max: 2 }, { item: 'dragonScale', chance: 0.12, min: 1, max: 1 }, { item: 'ningyuan', chance: 0.015, min: 1, max: 1 }] },
      ],
    },
    {
      id: 'hundunvoid', name: '混沌虛空', icon: '🕳️', reqRealm: 5, ticket: 5000,
      desc: '天地未分的混沌夾縫，法則錯亂。渡劫期大能方可窺其一隅。',
      monsters: [
        { id: 'voideye', name: '虛空之眼', icon: '👁️', hp: 693, atkMin: 27, atkMax: 37, exp: 316, loot: [{ item: 'voidPearl', chance: 0.15, min: 1, max: 1 }, { item: 'chaosShard', chance: 0.2, min: 1, max: 1 }, { item: 'inkPearl', chance: 0.3, min: 1, max: 2 }, { item: 'starIron', chance: 0.15, min: 1, max: 1 }] },
        { id: 'shadow', name: '混沌魔影', icon: '🌑', hp: 802, atkMin: 29, atkMax: 39, exp: 364, loot: [{ item: 'chaosShard', chance: 0.3, min: 1, max: 2 }, { item: 'voidPearl', chance: 0.12, min: 1, max: 1 }, { item: 'thunderEssence', chance: 0.15, min: 1, max: 1 }, { item: 'dujie', chance: 0.02, min: 1, max: 1 }] },
      ],
    },
    {
      id: 'shangguxu', name: '上古神墟', icon: '🏛️', reqRealm: 6, ticket: 9000,
      desc: '上古大戰後遺留的神魔廢墟，唯有大乘期至尊敢踏入，亦是世間機緣所在。',
      monsters: [
        { id: 'guardian', name: '神墟守衛', icon: '🛡️', hp: 765, atkMin: 30, atkMax: 40, exp: 463, loot: [{ item: 'ancientRelic', chance: 0.15, min: 1, max: 1 }, { item: 'chaosShard', chance: 0.25, min: 1, max: 2 }, { item: 'frostCrystal', chance: 0.2, min: 1, max: 1 }, { item: 'treasureBox', chance: 0.08, min: 1, max: 1 }] },
        { id: 'emperor', name: '太古妖皇', icon: '👹', hp: 918, atkMin: 30, atkMax: 41, exp: 532, loot: [{ item: 'ancientRelic', chance: 0.3, min: 1, max: 1 }, { item: 'voidPearl', chance: 0.2, min: 1, max: 1 }, { item: 'divineFeed', chance: 0.05, min: 1, max: 1 }, { item: 'ningyuan', chance: 0.03, min: 1, max: 1 }, { item: 'dujie', chance: 0.03, min: 1, max: 1 }] },
      ],
    },
    // ↑ 在這裡繼續加新地點，記得 reqRealm 對應 REALMS 的索引
  ]

  /* =========================================================
   * 靈寵系統
   * PET_GRADES：靈獸蛋品階
   *   minRealm / maxRealm  孵化時的初始境界範圍（REALMS 索引；越高的境界機率越低）
   *   cap                  資質上限：靈寵最高可修煉到的境界（到該境界第九層即圓滿）
   * PET_TEMPLATES：靈寵模板，加一筆就多一種靈寵。欄位：
   *   id、name、icon  識別、名稱、圖示
   *   grade           品階，對應 PET_GRADES 的 key（決定由哪種蛋孵出）
   *   atk             攻擊倍率（出戰時協同攻擊的傷害）
   *   desc            說明
   * ========================================================= */
  const PET_GRADES = {
    common:   { label: '凡品', color: 'var(--muted-fg)', minRealm: 0, maxRealm: 1, cap: 1 }, // 煉氣～築基，上限築基
    advanced: { label: '靈品', color: 'var(--primary)', minRealm: 2, maxRealm: 3, cap: 3 },  // 金丹～元嬰，上限元嬰
    divine:   { label: '神品', color: 'var(--accent)', minRealm: 4, maxRealm: 6, cap: 6 },   // 化神～大乘，上限大乘
  }
  const PET_TEMPLATES = [
    { id: 'rabbit', name: '玉兔', icon: '🐇', grade: 'common', atk: 0.9, traits: [{ type: 'gather_herb', value: 0.06 }], desc: '月下靈兔，性情溫馴，善於尋覓靈草。' },
    { id: 'fox', name: '赤狐', icon: '🦊', grade: 'common', atk: 1.0, traits: [{ type: 'atk', value: 0.015 }], desc: '狡黠靈狐，擅使幻術迷惑敵人。' },
    { id: 'sparrow', name: '青羽雀', icon: '🐦', grade: 'common', atk: 0.95, traits: [{ type: 'mpRegen', value: 0.1 }], desc: '羽色青碧，鳴聲可清心寧神。' },
    { id: 'frog', name: '金蟾', icon: '🐸', grade: 'common', atk: 0.85, traits: [{ type: 'loot', value: 0.03 }], desc: '口吐金霧，傳說能招財納福。' },
    { id: 'lynx', name: '山猞', icon: '🐈', grade: 'common', atk: 1.05, traits: [{ type: 'gather_skin', value: 0.06 }], desc: '山林間的靈貓，身手矯健。' },
    { id: 'hedgehog', name: '靈刺蝟', icon: '🦔', grade: 'common', atk: 0.9, traits: [{ type: 'def', value: 0.01 }], desc: '遇敵縮身成團，背刺凝聚靈氣。' },
    { id: 'owl', name: '夜明鴞', icon: '🦉', grade: 'common', atk: 0.95, traits: [{ type: 'exp', value: 0.02 }], desc: '雙目映月，能看破林間幻術。' },
    { id: 'boar', name: '鐵牙豚', icon: '🐗', grade: 'common', atk: 1.05, traits: [{ type: 'gather_mine', value: 0.06 }], desc: '雙牙如玄鐵，低頭可破山石。' },
    { id: 'deer', name: '靈角鹿', icon: '🦌', grade: 'common', atk: 0.95, traits: [{ type: 'hpRegen', value: 0.2 }], desc: '雙角凝露，滴落之處靈草生。' },
    { id: 'bee', name: '金玉蜂', icon: '🐝', grade: 'common', atk: 0.9, traits: [{ type: 'hp', value: 0.02 }], desc: '採百花靈氣，釀成金色玉蜜。' },
    { id: 'ape', name: '山靈猿', icon: '🐒', grade: 'common', atk: 0.95, traits: [{ type: 'gather_wood', value: 0.06 }], desc: '飛身過千峰，長嘯引山風。' },
    { id: 'snowwolf', name: '雪狼王', icon: '🐺', grade: 'advanced', atk: 1.2, traits: [{ type: 'petAtk', value: 0.08 }], desc: '北原狼群之主，寒氣凝爪。' },
    { id: 'roc', name: '金翅鵬', icon: '🦅', grade: 'advanced', atk: 1.3, traits: [{ type: 'atk', value: 0.03 }], desc: '一翼九萬里，雙爪可裂金石。' },
    { id: 'python', name: '碧鱗蟒', icon: '🐍', grade: 'advanced', atk: 1.25, traits: [{ type: 'lifesteal', value: 0.015 }], desc: '鱗甲如碧玉，毒牙穿心。' },
    { id: 'marten', name: '紫電貂', icon: '🦡', grade: 'advanced', atk: 1.25, traits: [{ type: 'mpRegen', value: 0.15 }], desc: '來去如紫電，專噬敵之靈力。' },
    { id: 'skyfox', name: '九尾天狐', icon: '🌕', grade: 'advanced', atk: 1.3, traits: [{ type: 'loot', value: 0.04 }], desc: '九尾拂月，一夢困人千年。' },
    { id: 'bear', name: '玄甲熊', icon: '🐻', grade: 'advanced', atk: 1.2, traits: [{ type: 'def', value: 0.015 }], desc: '身披玄石重甲，掌落山河震。' },
    { id: 'crane', name: '仙鶴', icon: '🕊️', grade: 'advanced', atk: 1.25, traits: [{ type: 'exp', value: 0.04 }], desc: '乘清風遊雲海，長鳴引仙人。' },
    { id: 'rhino', name: '雷角犀', icon: '🦏', grade: 'advanced', atk: 1.25, traits: [{ type: 'hp', value: 0.04 }], desc: '獨角引天雷，一擊震碎妖陣。' },
    { id: 'lion', name: '金鬃獅', icon: '🦁', grade: 'advanced', atk: 1.3, traits: [{ type: 'atk', value: 0.02 }, { type: 'hp', value: 0.01 }], desc: '金鬃如烈日，一吼群妖伏。' },
    { id: 'scorpion', name: '赤焰蠍', icon: '🦂', grade: 'advanced', atk: 1.2, traits: [{ type: 'atk', value: 0.015 }, { type: 'lifesteal', value: 0.005 }], desc: '尾鉤藏赤焰，火毒直入經脈。' },
    { id: 'azure', name: '青龍', icon: '🐉', grade: 'divine', atk: 1.6, traits: [{ type: 'exp', value: 0.03 }, { type: 'mpRegen', value: 0.2 }], desc: '東方神獸，行雲布雨，威懾萬靈。' },
    { id: 'whitetiger', name: '白虎', icon: '🐅', grade: 'divine', atk: 1.65, traits: [{ type: 'atk', value: 0.04 }, { type: 'lifesteal', value: 0.01 }], desc: '西方神獸，主殺伐，金氣凜然。' },
    { id: 'vermilion', name: '朱雀', icon: '🔥', grade: 'divine', atk: 1.6, traits: [{ type: 'atk', value: 0.02 }, { type: 'hpRegen', value: 0.5 }], desc: '南方神獸，浴火不滅，焚盡邪祟。' },
    { id: 'tortoise', name: '玄武', icon: '🐢', grade: 'divine', atk: 1.5, traits: [{ type: 'def', value: 0.02 }, { type: 'hp', value: 0.03 }], desc: '北方神獸，龜蛇合體，萬法難侵。' },
    { id: 'qilin', name: '麒麟', icon: '🦄', grade: 'divine', atk: 1.7, traits: [{ type: 'loot', value: 0.05 }, { type: 'exp', value: 0.02 }], desc: '祥瑞之首，踏火而行，福澤主人。' },
    { id: 'kunpeng', name: '鯤鵬', icon: '🐋', grade: 'divine', atk: 1.6, traits: [{ type: 'hp', value: 0.06 }, { type: 'mpRegen', value: 0.1 }], desc: '入海為鯤，出水化鵬遮天。' },
    { id: 'baize', name: '白澤', icon: '🐏', grade: 'divine', atk: 1.64, traits: [{ type: 'exp', value: 0.05 }, { type: 'loot', value: 0.02 }], desc: '通萬物之言，知天下妖鬼之名。' },
    { id: 'yinglong', name: '應龍', icon: '🐲', grade: 'divine', atk: 1.6, traits: [{ type: 'petAtk', value: 0.10 }, { type: 'hpRegen', value: 0.3 }], desc: '雙翼聚風雲，振翅降甘霖。' },
    { id: 'starbeast', name: '噬星獸', icon: '🌌', grade: 'divine', atk: 1.6, traits: [{ type: 'lifesteal', value: 0.02 }, { type: 'mpRegen', value: 0.1 }], desc: '夜遊天河，吞星光以養神魂。' },
    // ↑ 在這裡繼續加新靈寵，grade 決定由哪種蛋孵出
  ]
  const MAX_PETS = 12 // 最多可同時擁有的靈寵數

  /* 靈寵蛋 / 飼料掉落設定（chance = 機率 0~1） */
  // 秘境：所有地點的每隻妖獸都會加上這份掉落表
  // minRealm：只有解鎖境界（reqRealm）≥ 此值的秘境才會掉（0 煉氣…），低階地圖不掉高價值物品
  const REALM_PET_LOOT = [
    { item: 'advancedEgg', chance: 0.003, min: 1, max: 1, minRealm: 1 },
    { item: 'advancedFeed', chance: 0.05, min: 1, max: 2 },
  ]
  // 世界王：每次出手由「伺服器」判定一次（只用來顯示說明；實際機率在 server.js，兩邊要一起改），境界須達 BOSS_LOOT_MIN_REALM
  const BOSS_LOOT_MIN_REALM = 3
  const BOSS_PET_LOOT = [
    { item: 'divineEgg', chance: 0.001, min: 1, max: 1 },
    { item: 'divineFeed', chance: 0.005, min: 1, max: 1 },
    { item: 'wuxingDan', chance: 0.0005, min: 1, max: 1 },
  ]
  // 秘境：所有妖獸共通的稀有掉落（錦囊、寶箱、丹藥）
  const REALM_COMMON_LOOT = [
    { item: 'stonePouch', chance: 0.02, min: 1, max: 1 },
    { item: 'ancientCoin', chance: 0.015, min: 1, max: 1, minRealm: 1 },
    { item: 'treasureBox', chance: 0.005, min: 1, max: 1, minRealm: 1 },
    { item: 'hpPill', chance: 0.04, min: 1, max: 1 },
    { item: 'kuangbao', chance: 0.015, min: 1, max: 1 },
    { item: 'jinzhong', chance: 0.015, min: 1, max: 1 },
    { item: 'wudaoTea', chance: 0.005, min: 1, max: 1, minRealm: 1 },
    { item: 'lingzhi', chance: 0.003, min: 1, max: 1, minRealm: 2 },
    { item: 'beastPill', chance: 0.02, min: 1, max: 1 },
    { item: 'jadePouch', chance: 0.003, min: 1, max: 1, minRealm: 1 },
    { item: 'pojing', chance: 0.003, min: 1, max: 1, minRealm: 1 },
    { item: 'zhuanggu', chance: 0.002, min: 1, max: 1, minRealm: 1 },
    { item: 'kaiqiao', chance: 0.002, min: 1, max: 1, minRealm: 1 },
    { item: 'ningshen', chance: 0.002, min: 1, max: 1, minRealm: 1 },
    { item: 'zhuanyun', chance: 0.002, min: 1, max: 1, minRealm: 1 },
    { item: 'cuiguDan', chance: 0.0005, min: 1, max: 1, minRealm: 2 },
    { item: 'tongmingDan', chance: 0.0005, min: 1, max: 1, minRealm: 2 },
    { item: 'tongshenDan', chance: 0.0005, min: 1, max: 1, minRealm: 2 },
    { item: 'tianmingDan', chance: 0.0005, min: 1, max: 1, minRealm: 2 },
  ]
  /* 煉器材料掉落：依秘境加進該地所有妖獸的掉落表（chance = 機率 0~1） */
  const LOCATION_FORGE_LOOT = {
    luoxiagu: [{ item: 'forgeCoal', chance: 0.35, min: 1, max: 2 }, { item: 'pigIron', chance: 0.2, min: 1, max: 2 }],
    miwu: [{ item: 'forgeCoal', chance: 0.3, min: 1, max: 2 }, { item: 'pigIron', chance: 0.15, min: 1, max: 2 }, { item: 'spiritSand', chance: 0.05, min: 1, max: 1 }],
    wanyao: [{ item: 'forgeCoal', chance: 0.3, min: 1, max: 2 }, { item: 'pigIron', chance: 0.3, min: 1, max: 2 }, { item: 'steelIngot', chance: 0.12, min: 1, max: 1 }, { item: 'spiritSand', chance: 0.08, min: 1, max: 1 }],
    youming: [{ item: 'forgeCoal', chance: 0.2, min: 1, max: 2 }, { item: 'steelIngot', chance: 0.12, min: 1, max: 1 }, { item: 'spiritSand', chance: 0.12, min: 1, max: 1 }],
    taixu: [{ item: 'steelIngot', chance: 0.12, min: 1, max: 1 }, { item: 'spiritSand', chance: 0.15, min: 1, max: 2 }, { item: 'fireCrystal', chance: 0.04, min: 1, max: 1 }],
    fentian: [{ item: 'steelIngot', chance: 0.12, min: 1, max: 1 }, { item: 'fireCrystal', chance: 0.1, min: 1, max: 1 }, { item: 'spiritSand', chance: 0.1, min: 1, max: 1 }],
    jiuyouice: [{ item: 'steelIngot', chance: 0.1, min: 1, max: 1 }, { item: 'iceIronEssence', chance: 0.1, min: 1, max: 1 }, { item: 'spiritSand', chance: 0.1, min: 1, max: 1 }],
    jiutianlei: [{ item: 'steelIngot', chance: 0.1, min: 1, max: 1 }, { item: 'thunderWood', chance: 0.1, min: 1, max: 1 }, { item: 'skyGold', chance: 0.03, min: 1, max: 1 }],
    hundunvoid: [{ item: 'skyGold', chance: 0.08, min: 1, max: 1 }, { item: 'thunderWood', chance: 0.08, min: 1, max: 1 }],
    shangguxu: [{ item: 'skyGold', chance: 0.12, min: 1, max: 1 }, { item: 'divineForgeStone', chance: 0.04, min: 1, max: 1 }],
  }
  // 各境界每隻妖獸的額外掉落率，個別妖獸原有的同種掉落優先。
  const XP_PILL_RATES = [
    { foundation: 0.03 },
    { foundation: 0.03, xisui: 0.015 },
    { xisui: 0.025, ningyuan: 0.005 },
    { xisui: 0.025, ningyuan: 0.005 },
    { xisui: 0.015 },
    { xisui: 0.025, ningyuan: 0.005 },
    { xisui: 0.005 },
  ]
  LOCATIONS.sort((a, b) => a.reqRealm - b.reqRealm) // 依解鎖境界排序
  /* 妖獸成長：玩家氣血上限隨境界提高，妖獸數值也要跟著放大。
   * 以「該秘境解鎖境界、第一層」的氣血上限相對起始值的倍率 k 為基準：
   *   攻擊 × (1 + (k-1) × MON_ATK_GROW)　氣血 × (1 + (k-1) × MON_HP_GROW)　修為 × 氣血倍率
   * 上面 LOCATIONS 內寫的是基礎值，實際數值在這裡換算（介面顯示的是換算後的數字）。 */
  const MON_ATK_GROW = 0.85, MON_HP_GROW = 0.25
  LOCATIONS.forEach((loc) => {
    const k = hpAt(loc.reqRealm, 1) / BASE_HP
    const ka = 1 + (k - 1) * MON_ATK_GROW, kh = 1 + (k - 1) * MON_HP_GROW
    loc.monsters.forEach((m) => {
      m.hp = Math.round(m.hp * kh); m.exp = Math.round(m.exp * kh)
      m.atkMin = Math.round(m.atkMin * ka); m.atkMax = Math.round(m.atkMax * ka)
    })
  })
  LOCATIONS.forEach((loc) => loc.monsters.forEach((m) => m.loot.push(...[...REALM_PET_LOOT, ...REALM_COMMON_LOOT].filter((e) => (e.minRealm || 0) <= loc.reqRealm), ...(LOCATION_FORGE_LOOT[loc.id] || []))))
  function withXpPills(monsters, realm) {
    const rates = Object.entries(XP_PILL_RATES[realm] || {})
    return monsters.map(m => {
      const loot = (m.loot || []).map(e => ({ ...e }))
      for (const [item, chance] of rates) {
        if (!loot.some(e => e.item === item)) loot.push({ item, chance, min: 1, max: 1 })
      }
      return { ...m, loot }
    })
  }
  for (const loc of LOCATIONS) loc.monsters = withXpPills(loc.monsters, loc.reqRealm)

  // ───── 宗門（原 index.html）─────
  /* =========================================================
   * 宗門系統
   * 加入宗門即獲得宗門特色狀態（bonuses）；完成宗門任務得貢獻，貢獻可在宗門寶庫兌換該宗專屬天材地寶。
   * 離開宗門（或改投他派）貢獻值歸零、進行中的任務作廢。
   *
   * SECT_ALIGNS：陣營（顯示分組與顏色）
   * BONUS_TYPES：宗門特色狀態的種類（數值已實際串接到遊戲邏輯）
   *   atk 攻擊%｜hp 氣血上限%（僅裝備提供）｜def 受到傷害減免%｜cultivate 運功/閉關修為%｜breakthrough 突破機率(加算)
   *   mpRegen 每息靈力回復｜hpRegen 每息氣血回復｜pill 丹藥效果%｜lifesteal 擊殺回復氣血上限%
   *   loot 秘境掉落機率%｜exp 擊殺修為%｜petAtk 靈寵攻擊%｜petXp 靈寵修為獲取%
   *   sell 出售價格%｜discount 交易所購買折扣%
   * SECTS 欄位：
   *   id（英文字母）、name、align（SECT_ALIGNS 的 key）、master 掌門、desc
   *   bonuses   [{ type, value }]
   *   shop      宗門寶庫 [{ item: 道具 id, cost: 貢獻 }]
   *   quests    宗門任務（可重複接）：
   *             { id（英文字母，≤18 字）, name, desc, type: 'kill', monster: 怪物 id, qty, reward }
   *             { id, name, desc, type: 'submit', item: 道具 id, qty, reward }
   *             reward = { contribution, stones?, xp?(當前層修為比例) }
   *             cd = 完成（交付）後的冷卻時間，單位「分鐘」，冷卻中不能再接取／上交（以伺服器時間計算，下線也照常倒數）
   * ========================================================= */
  const SECT_ALIGNS = {
    righteous: { label: '正道', color: 'var(--primary)' },
    evil: { label: '邪道', color: 'var(--destructive)' },
    beast: { label: '靈獸', color: 'oklch(0.78 0.13 130)' },
    neutral: { label: '中立', color: 'var(--accent)' },
  }
  // 僅顯示時四捨五入至小數第一位。
  const fmtBonus = (v) => Math.round(v * 10) / 10
  const BONUS_TYPES = {
    atk: (v) => `攻擊 +${fmtBonus(v * 100)}%`,
    hp: (v) => `氣血上限 +${fmtBonus(v * 100)}%`,
    def: (v) => `受到傷害 -${fmtBonus(v * 100)}%`,
    cultivate: (v) => `打怪修為 +${fmtBonus(v * 100)}%`,
    breakthrough: (v) => `突破機率 +${fmtBonus(v * 100)}%`,
    mpRegen: (v) => `靈力回復 +${fmtBonus(v)}/息`,
    hpRegen: (v) => `氣血回復 +${fmtBonus(v)}/息`,
    pill: (v) => `丹藥效果 +${fmtBonus(v * 100)}%`,
    lifesteal: (v) => `擊殺妖獸回復 ${fmtBonus(v * 100)}% 氣血`,
    loot: (v) => `秘境掉落機率 +${fmtBonus(v * 100)}%`,
    exp: (v) => `擊殺修為 +${fmtBonus(v * 100)}%`,
    petAtk: (v) => `靈寵攻擊 +${fmtBonus(v * 100)}%`,
    petXp: (v) => `靈寵修為獲取 +${fmtBonus(v * 100)}%`,
    sell: (v) => `出售價格 +${fmtBonus(v * 100)}%`,
    discount: (v) => `交易所購買 -${fmtBonus(v * 100)}%`,
  }
  const SECTS = [
    // ── 正道 ──
    {
      id: 'qingyun', name: '青雲劍宗', align: 'righteous', master: '玄真子',
      desc: '正道劍修魁首，一劍光寒十九州，弟子以斬妖除魔為己任。',
      bonuses: [{ type: 'atk', value: 0.1 }, { type: 'breakthrough', value: 0.03 }],
      shop: [{ item: 'jianxinStone', cost: 300 }, { item: 'qingmingPill', cost: 500 }, { item: 'wanjianSlip', cost: 800 }],
      quests: [
        { id: 'qyWolf', name: '斬妖除魔', desc: '落霞谷赤血狼傷及山民，前往斬殺。', type: 'kill', monster: 'wolf', qty: 5, cd: 20, reward: { contribution: 10, stones: 100 } },
        { id: 'qyIron', name: '鑄劍之材', desc: '劍閣需玄鐵重鑄弟子佩劍。', type: 'submit', item: 'blackIron', qty: 3, cd: 20, reward: { contribution: 15 } },
        { id: 'qyTiger', name: '試劍萬妖山', desc: '以妖虎磨礪劍意。', type: 'kill', monster: 'tiger', qty: 3, cd: 40, reward: { contribution: 25, xp: 0.2 } },
        { id: 'qyStar', name: '星辰劍胚', desc: '掌門欲以天外隕鐵煉製鎮宗飛劍。', type: 'submit', item: 'starIron', qty: 1, cd: 120, reward: { contribution: 45 } },
      ],
    },
    {
      id: 'xuantian', name: '玄天道宮', align: 'righteous', master: '太虛真人',
      desc: '道門正統，講究清靜無為、吐納天地，修行之速冠絕天下。',
      bonuses: [{ type: 'cultivate', value: 0.2 }, { type: 'mpRegen', value: 1 }],
      shop: [{ item: 'taiqingDew', cost: 300 }, { item: 'xuantianFruit', cost: 700 }, { item: 'zifuTalisman', cost: 900 }],
      quests: [
        { id: 'xtGrass', name: '採藥童子', desc: '為丹房採集靈草。', type: 'submit', item: 'spiritGrass', qty: 5, cd: 20, reward: { contribution: 10 } },
        { id: 'xtBat', name: '驅散夜魘', desc: '夜魘蝠擾人清修，前往驅除。', type: 'kill', monster: 'bat', qty: 6, cd: 20, reward: { contribution: 10, stones: 80 } },
        { id: 'xtJade', name: '護山大陣', desc: '大陣靈玉耗損，需補充。', type: 'submit', item: 'spiritJade', qty: 2, cd: 40, reward: { contribution: 25 } },
        { id: 'xtKraken', name: '鎮壓章鬼', desc: '太虛幻境深淵章鬼作亂。', type: 'kill', monster: 'kraken', qty: 2, cd: 120, reward: { contribution: 50, xp: 0.3 } },
      ],
    },
    {
      id: 'danding', name: '丹鼎谷', align: 'righteous', master: '藥王孫思玄',
      desc: '天下丹道之源，谷中丹爐千年不熄，懸壺濟世。',
      bonuses: [{ type: 'pill', value: 0.3 }, { type: 'hpRegen', value: 2 }],
      shop: [{ item: 'baicaoMarrow', cost: 300 }, { item: 'jiuzhuanPill', cost: 900 }, { item: 'zaohuaPill', cost: 800 }],
      quests: [
        { id: 'ddGrass', name: '百草入爐', desc: '丹房缺靈草煉製回氣丹。', type: 'submit', item: 'spiritGrass', qty: 8, cd: 20, reward: { contribution: 15 } },
        { id: 'ddCore', name: '妖丹藥引', desc: '以妖丹為藥引煉製丹藥。', type: 'submit', item: 'demonCore', qty: 3, cd: 40, reward: { contribution: 20 } },
        { id: 'ddSnake', name: '取膽入藥', desc: '獵殺赤焰蛟取其蛇膽。', type: 'kill', monster: 'serpent', qty: 3, cd: 60, reward: { contribution: 30, stones: 200 } },
        { id: 'ddLotus', name: '地火金蓮', desc: '谷主閉關煉丹，需火蓮為引。', type: 'submit', item: 'fireLotus', qty: 2, cd: 60, reward: { contribution: 30 } },
      ],
    },
    {
      id: 'jingang', name: '金剛寺', align: 'righteous', master: '了塵大師',
      desc: '佛門體修聖地，金身不壞，以慈悲心降妖伏魔。',
      bonuses: [{ type: 'def', value: 0.15 }, { type: 'hpRegen', value: 2 }],
      shop: [{ item: 'sheli', cost: 300 }, { item: 'bodhiSeed', cost: 500 }, { item: 'budongTalisman', cost: 800 }],
      quests: [
        { id: 'jgBoar', name: '護田降豬', desc: '鐵甲野豬毀壞寺田。', type: 'kill', monster: 'boar', qty: 5, cd: 20, reward: { contribution: 15, stones: 100 } },
        { id: 'jgHide', name: '縫製僧袍', desc: '為弟子縫製禦寒僧袍。', type: 'submit', item: 'beastHide', qty: 6, cd: 20, reward: { contribution: 10 } },
        { id: 'jgGolem', name: '破傀儡陣', desc: '萬妖山脈岩甲傀儡擋住朝聖之路。', type: 'kill', monster: 'golem', qty: 3, cd: 60, reward: { contribution: 30, xp: 0.2 } },
        { id: 'jgCoin', name: '古剎香火', desc: '收集上古銅錢重修古剎。', type: 'submit', item: 'ancientCoin', qty: 2, cd: 60, reward: { contribution: 30 } },
      ],
    },
    // ── 邪道 ──
    {
      id: 'xuesha', name: '血煞宗', align: 'evil', master: '血屠老祖',
      desc: '以殺證道的魔門，越戰越勇，飲血療傷。',
      bonuses: [{ type: 'atk', value: 0.15 }, { type: 'lifesteal', value: 0.08 }],
      shop: [{ item: 'bloodSoulBead', cost: 300 }, { item: 'xueshaEssence', cost: 560 }, { item: 'huaxuePill', cost: 400 }],
      quests: [
        { id: 'xsWolf', name: '血祭', desc: '以狼血祭煉血旗。', type: 'kill', monster: 'wolf', qty: 8, cd: 20, reward: { contribution: 15, stones: 120 } },
        { id: 'xsBlood', name: '精血供奉', desc: '上交妖獸精血供老祖修煉。', type: 'submit', item: 'beastBlood', qty: 3, cd: 40, reward: { contribution: 25 } },
        { id: 'xsBone', name: '白骨魔座', desc: '以虎骨打造魔座。', type: 'submit', item: 'tigerBone', qty: 2, cd: 40, reward: { contribution: 20 } },
        { id: 'xsPhoenix', name: '獵鳳', desc: '奪幻鳳真血煉製血魂珠。', type: 'kill', monster: 'phoenix', qty: 2, cd: 120, reward: { contribution: 50, xp: 0.3 } },
      ],
    },
    {
      id: 'wandu', name: '萬毒門', align: 'evil', master: '毒仙子',
      desc: '精於毒術蠱道，手段詭譎難防，搜刮天下奇物。',
      bonuses: [{ type: 'atk', value: 0.08 }, { type: 'loot', value: 0.2 }],
      shop: [{ item: 'guKing', cost: 400 }, { item: 'biXuePill', cost: 520 }, { item: 'wuduBead', cost: 400 }],
      quests: [
        { id: 'wdBat', name: '收集毒源', desc: '夜魘蝠體內毒腺可煉蠱。', type: 'kill', monster: 'bat', qty: 6, cd: 20, reward: { contribution: 10, stones: 80 } },
        { id: 'wdWing', name: '蝠翼毒粉', desc: '上交蝠翼研磨毒粉。', type: 'submit', item: 'batWing', qty: 4, cd: 20, reward: { contribution: 15 } },
        { id: 'wdGall', name: '蛇膽煉蠱', desc: '以蛇膽餵養蠱王。', type: 'submit', item: 'snakeGall', qty: 2, cd: 40, reward: { contribution: 25 } },
        { id: 'wdSerpent', name: '毒蛟之爭', desc: '赤焰蛟佔據毒潭，前往剿滅。', type: 'kill', monster: 'serpent', qty: 3, cd: 60, reward: { contribution: 30, xp: 0.2 } },
      ],
    },
    {
      id: 'youming', name: '幽冥殿', align: 'evil', master: '冥河鬼帝',
      desc: '鬼道魂修，掌生死輪迴之秘，吞噬魂魄精進修為。',
      bonuses: [{ type: 'exp', value: 0.25 }, { type: 'breakthrough', value: 0.05 }],
      shop: [{ item: 'ghostFire', cost: 900 }, { item: 'samsaraFruit', cost: 800 }, { item: 'soulBanner', cost: 360 }],
      quests: [
        { id: 'ymBat', name: '收魂', desc: '收取夜魘蝠殘魂。', type: 'kill', monster: 'bat', qty: 8, cd: 20, reward: { contribution: 15, stones: 100 } },
        { id: 'ymSlip', name: '殘卷尋蹤', desc: '尋回失落的鬼道玉簡。', type: 'submit', item: 'jadeSlip', qty: 1, cd: 40, reward: { contribution: 20 } },
        { id: 'ymSoul', name: '冥火燃燈', desc: '上交幽魂火點燃引魂燈。', type: 'submit', item: 'soulFire', qty: 2, cd: 60, reward: { contribution: 30 } },
        { id: 'ymKraken', name: '深淵噬魂', desc: '吞噬深淵章鬼之魂。', type: 'kill', monster: 'kraken', qty: 2, cd: 120, reward: { contribution: 50, xp: 0.3 } },
      ],
    },
    // ── 靈獸宗 ──
    {
      id: 'yushou', name: '萬獸山莊', align: 'beast', master: '百獸真君',
      desc: '御獸一脈，與靈獸同修共生，獸寵戰力冠絕修仙界。',
      bonuses: [{ type: 'petAtk', value: 0.3 }, { type: 'petXp', value: 0.5 }],
      shop: [{ item: 'beastSoul', cost: 240 }, { item: 'dragonBlood', cost: 800 }, { item: 'yushouRing', cost: 300 }, { item: 'advancedEgg', cost: 1000 }],
      quests: [
        { id: 'ysHide', name: '獸欄修繕', desc: '上交靈獸皮修繕獸欄。', type: 'submit', item: 'beastHide', qty: 5, cd: 20, reward: { contribution: 10 } },
        { id: 'ysBlood', name: '精血育獸', desc: '以妖獸精血餵養幼獸。', type: 'submit', item: 'beastBlood', qty: 2, cd: 40, reward: { contribution: 20 } },
        { id: 'ysTiger', name: '降服妖虎', desc: '擊敗玄紋妖虎，挫其凶性。', type: 'kill', monster: 'tiger', qty: 3, cd: 40, reward: { contribution: 25, stones: 150 } },
        { id: 'ysFeather', name: '鳳羽為信', desc: '取得鳳羽，與鳳族結盟。', type: 'submit', item: 'phoenixFeather', qty: 1, cd: 120, reward: { contribution: 45 } },
      ],
    },
    // ── 中立 ──
    {
      id: 'wanbao', name: '萬寶商盟', align: 'neutral', master: '金算盤錢百通',
      desc: '不問正邪、只論買賣的中立商盟，財可通神。',
      bonuses: [{ type: 'sell', value: 0.2 }, { type: 'discount', value: 0.15 }],
      shop: [{ item: 'cornucopia', cost: 300 }, { item: 'goldToad', cost: 500 }, { item: 'wanbaoToken', cost: 400 }],
      quests: [
        { id: 'wbHide', name: '皮貨收購', desc: '商盟大量收購靈獸皮。', type: 'submit', item: 'beastHide', qty: 10, cd: 40, reward: { contribution: 20, stones: 150 } },
        { id: 'wbBoar', name: '護送商隊', desc: '清除商路上的鐵甲野豬。', type: 'kill', monster: 'boar', qty: 4, cd: 20, reward: { contribution: 15, stones: 200 } },
        { id: 'wbCoin', name: '古錢鑑寶', desc: '上交上古銅錢供鑑寶閣研究。', type: 'submit', item: 'ancientCoin', qty: 3, cd: 60, reward: { contribution: 30 } },
        { id: 'wbPearl', name: '奇珍異寶', desc: '貴客高價求購墨珠。', type: 'submit', item: 'inkPearl', qty: 1, cd: 120, reward: { contribution: 35, stones: 300 } },
      ],
    },
    // ↑ 在這裡繼續加新宗門（同時要在下面的 SECT_HOME_MAPS 加上駐地入口）
  ]
  // 【宗門駐地】各宗入口所在的第 2 圈野外地圖 id（不可重複）
  const SECT_HOME_MAPS = {
    xuantian: 'f0705', danding: 'f0805', qingyun: 'f0906',
    yushou: 'wanyao', wanbao: 'f0908', xuesha: 'f0809',
    jingang: 'f0709', wandu: 'f0609', youming: 'youming',
  }
  // { 宗門 id: { map, name } }
  const SECT_HOMES = Object.fromEntries(SECTS.map(({ id, name }) => [id, { map: SECT_HOME_MAPS[id], name: name + '駐地' }]))
  // 散修、空值、不存在的宗門 id 一律回 null
  const sectHomeOf = (sectId) => (typeof sectId === 'string' && Object.hasOwn(SECT_HOMES, sectId) ? SECT_HOMES[sectId] : null)
  // 【宗門回程符】每宗寶庫第一格都有，用 sectBuy 兌換
  const SECT_SCROLL_COST = 20
  for (const x of SECTS) x.shop.unshift({ item: 'sectScroll', cost: SECT_SCROLL_COST })
  const MAX_ACTIVE_QUESTS = 3 // 擊殺任務最多同時接取數
  const QUEST_CD_KEY = 'zqqcd'   // 任務冷卻存檔：key = 'zqqcd' + 任務 id，value = 可再次承接的時間（伺服器時間，分鐘）

  // ───── 修為減速（原 index.html）─────
  const XP_SLOW_BASE = 5

  // ───── 修為減速（原 index.html）─────
  const XP_SLOW_PER_LEVEL = 0.1

  // ───── 魔蛟招式（原 index.html）─────
  const BOSS_SKILLS = [
    { name: '蛟尾橫掃', w: 55, mul: 1.0 },
    { name: '噬魂利爪', w: 25, mul: 1.4 },
    { name: '滅世龍息', w: 12, mul: 2.2 },
    { name: '蛟嘯震魂', w: 8, mul: 0.6, mp: 20 },
  ]

  // ───── const BOSS_DMG_PCT =（原 index.html）─────
  const BOSS_DMG_PCT = [0.08, 0.13] // 基礎傷害 = 你的氣血上限的 8%～13%（再乘招式倍率、狂暴倍率）

  // ───── const BOSS_MIN_HP_RATIO =（原 index.html）─────
  const BOSS_MIN_HP_RATIO = 0.25              // 氣血低於此比例，不可再向世界王出手

  // ───── const SECLUDE_COST =（原 index.html）─────
  const SECLUDE_COST = 2 // 閉關每息消耗靈石的基礎值（GM 免費）；實際成本隨等級增加，見 secludeCost()

  // ───── const REGEN_SCALE =（原 index.html）─────
  const REGEN_SCALE = 0.16


  /* =====================================================================
   * 規則（純函式）：s = 一位玩家的存檔
   * 伺服器用這些函式「計算並保存」結果；前端只用來顯示（例如顯示氣血上限、突破機率）。
   * 所有會改變存檔的動作都在下面的 ACTIONS，只會在伺服器上執行。
   * ===================================================================== */
  const SAVE_FMT = 3                       // 存檔格式版本（2 = 伺服器權威版，3 = 功法熟練度）
  const OFFLINE_TICK_CAP = 60              // 太久沒連線時，最多補算幾息（避免離線也一直閉關、回血）
  // 圖鑑只記錄上線後的取得次數。妖獸按世界地圖、舊地圖的首次出現順序去重。
  const CODEX_DETAIL = 50
  const CODEX_MON = [
    { name: '莽牛', icon: '🐂', realm: 0 },
    { name: '赤狐', icon: '🦊', realm: 0 },
    { name: '金翅蜂', icon: '🐝', realm: 0 },
    { name: '山雞精', icon: '🐓', realm: 0 },
    { name: '花斑蛇', icon: '🐍', realm: 0 },
    { name: '青鬃狼', icon: '🐺', realm: 0 },
    { name: '角鹿', icon: '🦌', realm: 0 },
    { name: '草原野兔', icon: '🐇', realm: 0 },
    { name: '野狼王', icon: '🐺', realm: 1 },
    { name: '山魈', icon: '🐒', realm: 1 },
    { name: '黑熊精', icon: '🐻', realm: 1 },
    { name: '夜梟', icon: '🦉', realm: 1 },
    { name: '毒蛛', icon: '🕷️', realm: 1 },
    { name: '樹妖', icon: '🌳', realm: 1 },
    { name: '林蟒', icon: '🐍', realm: 1 },
    { name: '刺蝟精', icon: '🦔', realm: 1 },
    { name: '沙蟲', icon: '🪱', realm: 2 },
    { name: '沙蠍', icon: '🦂', realm: 2 },
    { name: '駝妖', icon: '🐪', realm: 2 },
    { name: '旱魃', icon: '👹', realm: 2 },
    { name: '石甲蟲', icon: '🪲', realm: 2 },
    { name: '黃沙蜥', icon: '🦎', realm: 2 },
    { name: '禿鷲', icon: '🦅', realm: 2 },
    { name: '沙狐', icon: '🦊', realm: 2 },
    { name: '雪猿', icon: '🦍', realm: 3 },
    { name: '冰蛇', icon: '🐍', realm: 3 },
    { name: '霜鷹', icon: '🦅', realm: 3 },
    { name: '雪鹿', icon: '🦌', realm: 3 },
    { name: '雪狼', icon: '🐺', realm: 3 },
    { name: '寒蟾', icon: '🐸', realm: 3 },
    { name: '冰晶狐', icon: '🦊', realm: 3 },
    { name: '冰甲熊', icon: '🐻', realm: 3 },
    { name: '電鰻', icon: '🐟', realm: 4 },
    { name: '雷蟒', icon: '🐍', realm: 4 },
    { name: '霆狼', icon: '🐺', realm: 4 },
    { name: '風雷雕', icon: '🦅', realm: 4 },
    { name: '雷甲獸', icon: '🦏', realm: 4 },
    { name: '雷精', icon: '⚡', realm: 4 },
    { name: '雷蛛', icon: '🕷️', realm: 4 },
    { name: '暴雨蛟', icon: '🐉', realm: 4 },
    { name: '熔岩巨人', icon: '🗿', realm: 5 },
    { name: '灰燼狼', icon: '🐺', realm: 5 },
    { name: '熔甲龜', icon: '🐢', realm: 5 },
    { name: '火靈', icon: '🔥', realm: 5 },
    { name: '火蠍', icon: '🦂', realm: 5 },
    { name: '炎魔', icon: '👹', realm: 5 },
    { name: '火鴉', icon: '🐦', realm: 5 },
    { name: '赤炎蟒', icon: '🐍', realm: 5 },
    { name: '金甲力士', icon: '💪', realm: 6 },
    { name: '天狐', icon: '🦊', realm: 6 },
    { name: '仙鶴妖', icon: '🦢', realm: 6 },
    { name: '星獸', icon: '🌟', realm: 6 },
    { name: '天兵傀儡', icon: '🗿', realm: 6 },
    { name: '雲龍', icon: '🐉', realm: 6 },
    { name: '雷公', icon: '👺', realm: 6 },
    { name: '玉麒麟', icon: '🦄', realm: 6 },
    { name: '赤血狼', icon: '🐺', realm: 0 },
    { name: '夜魘蝠', icon: '🦇', realm: 0 },
    { name: '鐵甲野豬', icon: '🐗', realm: 0 },
    { name: '毒瘴蟾', icon: '🐸', realm: 0 },
    { name: '泥沼水蛭', icon: '🪱', realm: 0 },
    { name: '沼澤鱷妖', icon: '🐊', realm: 0 },
    { name: '玄紋妖虎', icon: '🐯', realm: 1 },
    { name: '赤焰蛟', icon: '🐍', realm: 1 },
    { name: '岩甲傀儡', icon: '🗿', realm: 1 },
    { name: '遊魂', icon: '👻', realm: 1 },
    { name: '白骨衛士', icon: '💀', realm: 1 },
    { name: '血屍', icon: '🧟', realm: 1 },
    { name: '赤羽幻鳳', icon: '🐦', realm: 2 },
    { name: '深淵章鬼', icon: '🐙', realm: 2 },
    { name: '熔岩蜥', icon: '🦎', realm: 2 },
    { name: '烈焰獅', icon: '🦁', realm: 2 },
    { name: '霜牙雪豹', icon: '🐆', realm: 3 },
    { name: '冰晶巨熊', icon: '🐻‍❄️', realm: 3 },
    { name: '雷翼鷹', icon: '🦅', realm: 4 },
    { name: '雷霆犀', icon: '🦏', realm: 4 },
    { name: '虛空之眼', icon: '👁️', realm: 5 },
    { name: '混沌魔影', icon: '🌑', realm: 5 },
    { name: '神墟守衛', icon: '🛡️', realm: 6 },
    { name: '太古妖皇', icon: '👹', realm: 6 },
  ]
  const CODEX_GATHER = Object.values(LIFE_NODES).map(({ item, kind }) => ({ id: item, kind }))
  const CODEX_CRAFT = Object.entries(CAVE_RECIPES).flatMap(([fac, recipes]) =>
    [...new Set(recipes.filter(r => !ITEMS[r.item]?.craftOnly).map(r => r.item))].map(id => ({ id, fac })))
  const CODEX_GROUPS = [
    ...REALMS.map((name, realm) => ({
      id: 'm' + realm, book: 'm', name, ids: CODEX_MON.filter(m => m.realm === realm).map(m => m.name),
      bonus: { type: 'atk', val: 0.01 }, title: name + '斬妖人'
    })),
    ...[['herb', '採藥', '採藥人'], ['mine', '採礦', '礦工'], ['wood', '伐木', '樵夫'], ['skin', '剝皮', '獵戶']].map(([kind, name, title]) => ({
      id: 'g' + kind, book: 'g', name, ids: CODEX_GATHER.filter(x => x.kind === kind).map(x => x.id),
      bonus: { type: 'gather_' + kind, val: 0.03 }, title
    })),
    ...[['dan', '丹房', '煉丹師'], ['qi', '煉器台', '煉器師'], ['fu', '符案', '符籙師']].map(([fac, name, title]) => ({
      id: 'c' + fac, book: 'c', name, ids: CODEX_CRAFT.filter(x => x.fac === fac).map(x => x.id),
      bonus: { type: 'craft_' + fac, val: 0.005 }, title
    }))
  ]
  const codexBooks = { m: '萬妖譜主', g: '山野行者', c: '巧奪天工' }
  const codexIndex = { m: new Map(), g: new Map(), c: new Map() }
  for (const group of CODEX_GROUPS) for (const key of group.ids) codexIndex[group.book].set(key, group)

  function cleanCodex(raw) {
    const result = { m: {}, g: {}, c: {} }
    for (const book of Object.keys(result)) {
      for (const key of codexIndex[book].keys()) {
        const n = raw?.[book]?.[key]
        if (Number.isSafeInteger(n) && n >= 0) result[book][key] = n
      }
    }
    return result
  }
  const groupComplete = (s, group) => group.ids.every(key => s.codex?.[group.book]?.[key] > 0)
  function codexDone(s, groupId) {
    return CODEX_GROUPS.some(g => g.id === groupId && groupComplete(s, g))
  }
  function codexBonus(s, type) {
    return CODEX_GROUPS.reduce((sum, g) => sum + (g.bonus.type === type && groupComplete(s, g) ? g.bonus.val : 0), 0)
  }
  function codexStats(s) {
    const stats = {}
    for (const book of Object.keys(codexBooks)) {
      const keys = [...codexIndex[book].keys()]
      stats[book] = [keys.filter(k => s.codex?.[book]?.[k] > 0).length, keys.length]
    }
    return stats
  }
  function codexTitles(s) {
    const done = CODEX_GROUPS.filter(g => groupComplete(s, g))
    const titles = done.map(g => g.title)
    for (const [book, title] of Object.entries(codexBooks)) {
      if (CODEX_GROUPS.every(g => g.book !== book || done.includes(g))) titles.push(title)
    }
    if (done.length === CODEX_GROUPS.length) titles.push('長生百曉')
    return titles
  }
  function codexAdd(s, book, key, n = 1, out) {
    if (!['m', 'g', 'c'].includes(book) || !Number.isSafeInteger(n) || n <= 0) return
    const group = codexIndex[book].get(key)
    if (!group) return
    const counts = s.codex[book], prev = counts[key] || 0
    counts[key] = Math.min(Number.MAX_SAFE_INTEGER, prev + n)
    if (prev) return
    log(out, '📖 圖鑑登錄：' + (book === 'm' ? key : ITEMS[key].name), 'gold')
    if (groupComplete(s, group)) {
      const desc = book === 'm' ? '野外攻擊傷害 +1%' : group.name + (book === 'g' ? '時間 −3%' : '成功率 +0.5%')
      log(out, '📖 集滿圖鑑「' + group.name + '」：' + desc + '，獲得稱號「' + group.title + '」', 'gold')
    }
  }

  const STATE_KEYS = ['locked', 'arts', 'secret', 'codex', 'title', 'fate', 'tools', 'life', 'story', 'realm', 'layer', 'xp', 'hp', 'mp', 'stones', 'jade', 'inventory', 'sect', 'contribution', 'attrs', 'learned', 'res', 'shield', 'mastery', 'masteryDay', 'heart', 'skillVer', 'quests', 'questCd', 'buffs', 'debuffs', 'adv', 'karma', 'breakBonus', 'cooldowns', 'pets', 'activePet', 'equipped', 'secluded', 'selectedLocation', 'battle', 'cave', 'look', 'sectWin']

  const randomInt = (min, max) => Math.floor(Math.random() * (max - min + 1)) + min
  const fail = (msg) => { const e = new Error(msg); e.game = true; throw e }
  const TURN_BATTLE_CLOSED = '回合制秘境已關閉，請從秘境引路人「進入野外（即時戰鬥）」。'   // 【停用回合制秘境】
  const log = (out, text, tone = 'normal') => { if (out) out.push([text, tone]) }

  /* ---------- 基礎計算 ---------- */
  const lv = (s) => lvIdx(s.realm, s.layer)
  const statPts = (s, k) => Math.min(STAT_CAP, (s.attrs && s.attrs[k]) || 0)
  const statBonus = (s, k) => statPts(s, k) * STAT_META[k].per
  const gearBonus = (s, type) => Object.values(s.equipped || {}).reduce((sum, id) => { const e = ITEMS[id] && ITEMS[id].equip; return sum + (e ? e.bonuses.filter((b) => b.type === type).reduce((a, b) => a + b.value, 0) : 0) }, 0)
  const sectOf = (s) => SECTS.find((x) => x.id === s.sect) || null
  /* 【宗門共建】同宗門成員捐靈石與材料升級建築，全宗門共享加成（每級加 per，type 對應 BONUS_TYPES）。
   * mat 選第 1～3 圈多種妖獸都會掉、掉落率高的低價材料，新手也捐得起，四種互不重複：
   *   藏經閣 靈草：第 1 圈多種妖獸 40～55% 掉落，製防蠹藥香護書
   *   演武堂 玄鐵：第 1、2 圈都有（岩甲傀儡 50%、白骨衛士 40%），鑄練武兵器
   *   聚寶閣 妖丹：第 1、2 圈都有（妖虎、赤焰蛟、血屍 40～45%），各方收購的硬通貨
   *   護山大陣 靈獸皮：第 1、2 圈最常見（30～70%，常一次多張），製作陣旗 */
  const SECT_BUILD = {
    maxLv: 5,
    list: [
      { id: 'lib', name: '藏經閣', icon: '📚', type: 'cultivate', per: 0.02, desc: '修煉速度', mat: 'spiritGrass' },
      { id: 'hall', name: '演武堂', icon: '⚔️', type: 'atk', per: 0.015, desc: '攻擊', mat: 'blackIron' },
      { id: 'vault', name: '聚寶閣', icon: '💰', type: 'loot', per: 0.03, desc: '掉落機率', mat: 'demonCore' },
      { id: 'ward', name: '護山大陣', icon: '🛡️', type: 'def', per: 0.015, desc: '減傷', mat: 'beastHide' },
    ],
    stonesPerContrib: 200,   // 捐 200 靈石得 1 點宗門貢獻
    dailyContribCap: 300,    // 每天從捐獻得到的貢獻上限（捐獻本身不限）
  }
  // 升到第 lv 級（1～maxLv）的花費；沒有這個建築或等級超出範圍時回傳 null
  function sectBuildCost(id, lv) {
    const b = SECT_BUILD.list.find((x) => x.id === id)
    if (!b || !Number.isInteger(lv) || lv < 1 || lv > SECT_BUILD.maxLv) return null
    return { stones: 20000 * lv * lv, mat: b.mat, qty: 40 * lv }
  }
  // 各宗門建築等級 { 宗門id: { lib: 等級, hall: 等級, ... } }：伺服器與前端各自用 setSectBuild 設定，不存在玩家存檔裡
  let sectBuildState = {}
  // 整份取代；只留已知的宗門與建築，等級限制在 0～maxLv（另存一份，之後改 obj 不會影響這裡）
  function setSectBuild(obj) {
    const next = {}
    for (const { id: sid } of SECTS) {
      const src = obj && obj[sid]
      if (!src || typeof src !== 'object') continue
      next[sid] = {}
      for (const { id } of SECT_BUILD.list) next[sid][id] = Math.min(SECT_BUILD.maxLv, Math.max(0, Math.floor(Number(src[id]) || 0)))
    }
    sectBuildState = next
  }
  const sectBuildLv = (sectId, id) => { const n = sectBuildState[sectId] && sectBuildState[sectId][id]; return Number.isInteger(n) ? n : 0 }
  const sectBuildBonus = (sectId, type) => SECT_BUILD.list.reduce((sum, b) => sum + (b.type === type ? sectBuildLv(sectId, b.id) * b.per : 0), 0)
  // 這次捐獻換算的貢獻（未套每日上限）：kind 為 'stones' 時捐靈石，其他值視為捐材料 itemId；數量或材料無效回 0
  function donateContrib(kind, amount, itemId) {
    if (!Number.isFinite(amount) || amount <= 0) return 0
    if (kind === 'stones') return Math.floor(amount / SECT_BUILD.stonesPerContrib)
    const def = Object.prototype.hasOwnProperty.call(ITEMS, itemId) ? ITEMS[itemId] : null
    return def && def.type === 'material' ? Math.floor(amount * Math.max(1, def.sell || 0) / 40) : 0
  }
  // 存檔欄位 s.sectDonate = { day: 台灣時間日期 YYYY-MM-DD, c: 當天已從捐獻得到的貢獻 }；換宗門不重置，避免繞過上限
  function cleanSectDonate(v) {
    const o = v && typeof v === 'object' && !Array.isArray(v) ? v : {}
    const day = typeof o.day === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(o.day) ? o.day : ''
    return { day, c: day && Number.isFinite(o.c) ? Math.max(0, Math.floor(o.c)) : 0 }
  }
  // 今天還能從捐獻得到多少貢獻（台灣時間換日重算；只讀取，不改存檔）
  function sectDonateLeft(s, now = Date.now()) {
    const d = cleanSectDonate(s && s.sectDonate)
    return Math.max(0, SECT_BUILD.dailyContribCap - (d.day === advDay(now) ? d.c : 0))
  }
  // 記錄今天得到的貢獻並套用每日上限，回傳實際可得的點數（s.contribution 由呼叫端增加）
  function sectDonateAdd(s, n, now = Date.now()) {
    const left = sectDonateLeft(s, now), got = Math.min(left, Math.max(0, Math.floor(Number(n) || 0)))
    s.sectDonate = { day: advDay(now), c: SECT_BUILD.dailyContribCap - left + got }
    return got
  }
  function activePet(s) {
    const uid = s?.activePet
    if (!Array.isArray(s?.pets) || !uid || typeof uid !== 'string') return null
    return s.pets.find(p => p?.uid === uid) || null
  }
  function petBonus(s, type) {
    const pet = activePet(s)
    if (!pet) return 0
    const tpl = PET_TEMPLATES.find(t => t.id === pet.tpl)
    return tpl?.traits.find(t => t.type === type)?.value ?? 0
  }
  const petTraitLabels = {
    atk: '攻擊 +', def: '受到傷害 -', hp: '氣血上限 +', exp: '打怪修為 +',
    loot: '掉落機率 +', lifesteal: '擊殺回血 +', petAtk: '靈寵攻擊 +',
    gather_herb: '採藥時間 -', gather_mine: '採礦時間 -', gather_wood: '伐木時間 -', gather_skin: '剝皮時間 -'
  }
  function petTraitText(tpl) {
    return (tpl?.traits || []).map(({ type, value }) => {
      if (type === 'hpRegen') return '氣血回復 +' + value + '（基礎）'
      if (type === 'mpRegen') return '靈力回復 +' + value + '（基礎）'
      return petTraitLabels[type] + fmtBonus(value * 100) + '%'
    }).join('、')
  }

  // 宗門特色 ＋ 宗門建築（散修兩者皆無）＋ 裝備 ＋ 出戰靈寵
  const sectBonus = (s, type) => { const x = sectOf(s); return (x ? x.bonuses.filter((b) => b.type === type).reduce((a, b) => a + b.value, 0) + sectBuildBonus(x.id, type) : 0) + gearBonus(s, type) + petBonus(s, type) }
  // 增益減去減益（s.debuffs 存的是減益幅度的正數，例如攻擊 -10% 存成 0.1）
  const buffVal = (s, stat) => (s.buffs && s.buffs[stat] ? s.buffs[stat].value : 0) - (s.debuffs && s.debuffs[stat] ? s.debuffs[stat].value : 0)
  const maxHp = (s) => Math.round(hpAt(s.realm, s.layer) * (1 + statBonus(s, 'root') + gearBonus(s, 'hp') + petBonus(s, 'hp')))
  const maxMp = (s) => mpAt(s.realm, s.layer)
  const hpRatio = (s) => maxHp(s) / BASE_HP
  const mpRatio = (s) => maxMp(s) / BASE_MP
  const cultCost = (s) => Math.max(CULTIVATE_COST, Math.round(CULTIVATE_COST * mpRatio(s)))
  const required = (s) => Math.round(100 * Math.pow(1.6, s.realm) * (1 + s.layer * 0.25))
  const xpSlow = (s) => XP_SLOW_BASE * (1 + (s.realm * MAX_LAYER + s.layer - 1) * XP_SLOW_PER_LEVEL)
  const xpGain = (s, n) => Math.round(n / xpSlow(s) * 100) / 100
  /* 【休閒模式】s.casual = { on: 是否開啟, at: 上次切換時間（0 = 從未切換）}
   *   deathMul 死亡懲罰倍率、xpMul 打怪與閉關修為倍率、cdMs 切換冷卻（毫秒） */
  const CASUAL = { deathMul: 0.5, xpMul: 0.9, cdMs: 24 * 3600000 }
  const cleanCasual = (v) => {
    const o = v && typeof v === 'object' && !Array.isArray(v) ? v : {}
    return { on: o.on === true, at: Number.isFinite(o.at) && o.at > 0 ? Math.floor(o.at) : 0 }
  }
  const casualOn = (s) => !!(s && s.casual && s.casual.on === true)
  // 剩餘冷卻毫秒，0 表示可以切換；從未切換過不受限制
  const casualCdLeft = (s, now = Date.now()) => {
    const at = cleanCasual(s && s.casual).at
    return at ? Math.min(CASUAL.cdMs, Math.max(0, at + CASUAL.cdMs - now)) : 0
  }
  // 打怪、閉關修為套用休閒模式倍率（丹藥、任務、奇遇不經過這裡）；不做四捨五入，由呼叫端處理
  const casualXp = (s, n) => (casualOn(s) ? n * CASUAL.xpMul : n)
  // 死亡扣修為：一般 10%，休閒模式減半；回傳日誌用的文字
  const DEATH_XP_LOSS = 0.1
  function deathXpLoss(s) {
    const on = casualOn(s), pct = DEATH_XP_LOSS * (on ? CASUAL.deathMul : 1)
    s.xp = Math.floor(s.xp * (1 - pct))
    return `損失 ${Math.round(pct * 100)}% 修為${on ? '（休閒模式）' : ''}`
  }
  const gmSkills = s => skillsEnabled && s.gm === true
  const skillReqOk = (s,k) => gmSkills(s) || (k.req || 0) <= s.realm
  const ownsSkill = (s,k) => {
    if (k.grade === 'secret') return k.sect === s.sect && s.secret?.got?.[k.id] === true
    if (k.grade === 'shared') return s.arts?.got?.[k.id] === true
    return k.grade === 'basic' || (s.sect && k.sect === s.sect && (k.grade === 'sect' || s.learned?.[k.id]))
  }
  const skillBorrowed = (s,k) => gmSkills(s) && !!k && !ownsSkill(s,k)
  const knownSkills = s => gmSkills(s) ? SKILLS.slice() : SKILLS.filter(k => ownsSkill(s,k))
  // 買入後可換裝、轉宗，統一按全宗門與各部位的最高折扣限制回售價。
  const bestDiscountBySlot = new Map()
  for (const { equip } of Object.values(ITEMS)) {
    if (!equip) continue
    const discount = equip.bonuses.reduce((sum, b) => sum + (b.type === 'discount' ? b.value : 0), 0)
    bestDiscountBySlot.set(equip.slot, Math.max(bestDiscountBySlot.get(equip.slot) || 0, discount))
  }
  const MAX_DISCOUNT = Math.max(0, ...SECTS.map(({ id }) => sectBonus({ sect: id }, 'discount')))
    + [...bestDiscountBySlot.values()].reduce((sum, value) => sum + value, 0)
  const sellPrice = (s, id) => {
    const { sell, buy, currency = 'stones' } = ITEMS[id]
    const price = Math.round(sell * (1 + sectBonus(s, 'sell')))
    if (!buy || currency !== 'stones') return price
    const discounted = buy * (1 - MAX_DISCOUNT)
    // 盡量保留原價，但必須比四捨五入後的最低買價少至少一靈石。
    const cap = Math.max(sell, Math.floor(discounted * 0.95))
    return Math.min(price, cap, Math.max(1, Math.round(discounted)) - 1)
  }
  const buyPrice = (s, id) => Math.max(1, Math.round(ITEMS[id].buy * (1 - sectBonus(s, 'discount'))))
  const cultivateBonus = (s) => sectBonus(s, 'cultivate') + buffVal(s, 'cultivate') + statBonus(s, 'insight')
  const chance = (s) => {
    const base = s.layer === MAX_LAYER ? 0.55 - s.realm * 0.05 : 0.92 - s.layer * 0.03
    return Math.min(0.9, Math.max(0.2, Math.min(0.95, base)) + sectBonus(s, 'breakthrough') + statBonus(s, 'luck') + (s.breakBonus || 0))
  }

  /* ---------- 【渡劫】大境界突破（第 9 層 → 下一境界）改為雷劫小關卡 ---------- */
  // 索引 = 目前境界 s.realm（0 煉氣 … 5 渡劫）；secs 需撐過的秒數、every 每波間隔秒數
  // aoe：鎖定玩家位置的一發（r 半徑、tele 紅圈預警秒數）；rain：玩家周圍 5 格內隨機落雷 count 發
  // dmg：每被擊中一次扣「最大氣血 × dmg」，再乘上 (1 − 減傷)
  const TRIB = Array.from({ length: 6 }, (_, realm) => ({
    secs: 30 + 6 * realm,
    every: 2.0,
    aoe: { r: 1.6, tele: Math.round((1.2 - 0.05 * realm) * 100) / 100 },
    rain: { count: 3 + realm, r: 1.2, tele: Math.round((1.3 - 0.05 * realm) * 100) / 100 },
    dmg: 0.18,
  }))
  // 是否處於需要渡劫的大境界瓶頸（大乘已是最高境界，不再渡劫）
  const tribNeeded = (s) => s.layer === MAX_LAYER && s.realm < REALMS.length - 1
  // 進入雷劫前的條件檢查，不符合直接 fail
  const tribCheck = (s) => {
    if (s.xp < required(s)) fail('修為尚未圓滿。')
    if (s.layer !== MAX_LAYER) fail('尚未到達大境界瓶頸。')
    if (s.realm >= REALMS.length - 1) fail('已臻大乘圓滿。')
  }
  // 雷劫減傷：突破加持（丹藥／靈符）＋裝備與宗門的突破加成（與 chance 同來源，不含基礎機率），上限 60%
  const tribGuard = (s) => Math.min(0.6, Math.max(0, (s.breakBonus || 0) + sectBonus(s, 'breakthrough')))
  // 被天雷擊中一次的傷害，至少 1
  const tribHit = (s) => {
    const t = TRIB[Math.min(TRIB.length - 1, Math.max(0, s.realm))]
    return absorb(s, Math.max(1, Math.round(maxHp(s) * t.dmg * (1 - tribGuard(s)) * (1-guard(s)))))
  }
  // 雷劫結算：ok = 是否撐過；out 為 log 陣列（可省略）
  const tribResult = (s, ok, out) => {
    if (s.breakBonus) { s.breakBonus = 0; log(out, '突破加持之力已消耗。') }
    if (ok) {
      const oldHp = maxHp(s), oldMp = maxMp(s)
      s.xp = 0
      storyEvent(s, { t: 'break' }, out)
      s.realm = Math.min(REALMS.length - 1, s.realm + 1); s.layer = 1
      log(out, `天降異象，霞光萬道！你渡過雷劫，成功踏入${REALMS[s.realm]}期！`, 'gold')
      s.hp = Math.min(maxHp(s), s.hp + Math.max(0, maxHp(s) - oldHp))
      s.mp = Math.min(maxMp(s), s.mp + Math.max(0, maxMp(s) - oldMp))
      if (s.cave && s.cave.bank > 0) { const x0 = s.xp; caveFlow(s); if (s.xp > x0) log(out, `洞府蘊藏的修為灌注而下，修為 +${Math.round(s.xp - x0)}。`, 'gold') }   // 【洞府】
    } else {
      s.xp = Math.floor(s.xp * 0.5)
      s.hp = Math.max(1, Math.round(maxHp(s) * 0.3))
      log(out, '雷劫加身，渡劫失敗……損失一半修為。', 'danger')
    }
    return s
  }
  const secludeCost = (s) => SECLUDE_COST + Math.floor(lv(s) / 4)
  const ticketCost = (s, loc) => (s.gm ? 0 : Math.max(0, loc.ticket || 0))
  const bossAtkCost = (s) => Math.round(10 * mpRatio(s))
  const realmText = (realm, layer) => `${REALMS[realm]}期第${NUM[layer - 1]}層`
  const BUFF_LABELS = { venomReady: '蠱蟲', venomGuard: '百毒不侵', beastFree: '龍魂', atk: '攻擊', def: '減傷', cultivate: '打怪修為', petAtk: '靈寵攻擊' }
  const rewardText = (r) => r.cave ? `洞府（已有洞府，改領補償 ${r.caveAlt} 靈石）` :
    [`貢獻 ${r.contribution}`, r.stones ? `靈石 ${r.stones}` : '', r.xp ? `修為 ${Math.round(r.xp * 100)}%` : ''].filter(Boolean).join('、')
  const bonusText = (x) => x.bonuses.map((b) => BONUS_TYPES[b.type](b.value)).join('、')
  const findLoc = (id) => LOCATIONS.find((l) => l.id === id) || null
  const monsterById = (id) => { for (const l of LOCATIONS) { const m = l.monsters.find((x) => x.id === id); if (m) return { m, loc: l } } return null }
  const findQuest = (s, qid) => { const x = sectOf(s); return x ? x.quests.find((q) => q.id === qid) : null }
  const questCdLeft = (s, qid, now) => Math.max(0, ((s.questCd || {})[qid] || 0) - now)
  const fmtCd = (ms) => { const t = Math.ceil(ms / 1000), h = Math.floor(t / 3600), m = Math.floor((t % 3600) / 60), sec = t % 60; return h ? `${h}時${String(m).padStart(2, '0')}分` : `${m}:${String(sec).padStart(2, '0')}` }

  /* ---------- 背包 ---------- */
  const addItem = (s, id, qty = 1) => { s.inventory[id] = (s.inventory[id] || 0) + qty }
  const consumeItem = (s, id, qty = 1) => {
    if (s.gm) return   // GM：物品無限
    s.inventory[id] = (s.inventory[id] || 0) - qty
    if (s.inventory[id] <= 0) delete s.inventory[id]
  }
  const have = (s, id) => s.inventory[id] || 0
  function rollTable(table, mul = 1) {
    const loot = []
    for (const e of table) if (Math.random() < e.chance * mul) loot.push({ item: e.item, qty: randomInt(e.min, e.max) })
    return loot
  }
  const rollLoot = (s, m) => rollTable(m.loot, 1 + sectBonus(s, 'loot'))
  function rollLootbox(rolls) {
    const total = LOOTBOX_POOL.reduce((a, e) => a + e.weight, 0), got = []
    for (let i = 0; i < rolls; i++) {
      let r = Math.random() * total
      const e = LOOTBOX_POOL.find((x) => (r -= x.weight) < 0) || LOOTBOX_POOL[0]
      got.push({ item: e.item, qty: randomInt(e.min, e.max) })
    }
    return got
  }
  const lootText = (loot) => loot.map((l) => `${ITEMS[l.item].name} × ${l.qty}`).join('、')

  /* ---------- 靈寵 ---------- */
  const petTpl = (p) => PET_TEMPLATES.find((t) => t.id === p.tpl) || PET_TEMPLATES[0]
  const petRequired = (p) => Math.round(80 * Math.pow(1.6, p.realm) * (1 + p.layer * 0.25))
  const petMaxed = (p) => p.realm >= p.cap && p.layer >= MAX_LAYER
  const petEff = (s, p) => { const e = Math.min(p.realm * MAX_LAYER + p.layer - 1, lv(s)); return { realm: Math.floor(e / MAX_LAYER), layer: e % MAX_LAYER + 1 } }
  const petAtk = (s, p) => { const e = petEff(s, p); return Math.round((4 + e.realm * 7 + e.layer * 1.2) * petTpl(p).atk * (1 + sectBonus(s, 'petAtk') + buffVal(s, 'petAtk'))) }
  const petStrike = (s, p) => { const a = petAtk(s, p); return randomInt(Math.round(a * 0.8), Math.round(a * 1.2)) }

  const newPetUid = () => Array.from({ length: 6 }, () => String.fromCharCode(97 + randomInt(0, 25))).join('')
  function hatchEgg(s, grade) {
    const g = PET_GRADES[grade], pool = PET_TEMPLATES.filter((t) => t.grade === grade)
    const tpl = pool[randomInt(0, pool.length - 1)]
    const span = g.maxRealm - g.minRealm + 1
    let r = Math.random() * (span * (span + 1) / 2), realm = g.minRealm
    for (let i = 0; i < span; i++) { r -= span - i; if (r < 0) { realm = g.minRealm + i; break } }
    let uid; do uid = newPetUid(); while (s.pets.some((p) => p.uid === uid))
    const pet = { uid, tpl: tpl.id, grade, realm, layer: randomInt(1, 3), xp: 0, cap: g.cap }
    s.pets.push(pet)
    if (!activePet(s)) s.activePet = pet.uid
    return pet
  }
  function addPetXp(s, p, amount, out) {
    if (!p || petMaxed(p)) return
    p.xp += Math.round(amount * (1 + sectBonus(s, 'petXp')) * 100) / 100
    let ups = 0
    while (!petMaxed(p) && p.xp >= petRequired(p)) {
      p.xp -= petRequired(p)
      if (p.layer < MAX_LAYER) p.layer++
      else { p.realm++; p.layer = 1 }
      ups++
    }
    if (petMaxed(p)) p.xp = 0
    if (ups) log(out, `靈寵「${petTpl(p).name}」修為精進，晉入${realmText(p.realm, p.layer)}${petMaxed(p) ? '，已達資質上限，圓滿無缺！' : '。'}`, 'success')
  }

  /* ---------- 增益／功法 ---------- */
  function addBuff(s, stat, value, sec) {
    const cur = s.buffs[stat]
    s.buffs[stat] = { value: Math.max(value, cur ? cur.value : 0), left: Math.max(sec, cur ? cur.left : 0) }   // 同類取較高數值、較長時間
  }
  // 減益：value 傳正數幅度（0.1 = -10%），與增益分開存放，同類取較重幅度、較長時間
  function addDebuff(s, stat, value, sec) {
    if (!s.debuffs || typeof s.debuffs !== 'object') s.debuffs = {}
    const cur = s.debuffs[stat]
    s.debuffs[stat] = { value: Math.max(value, cur ? cur.value : 0), left: Math.max(sec, cur ? cur.left : 0) }
  }
  // 施展功法的共同部分：檢查、扣靈力、上冷卻、套用回復／增益效果。傷害由呼叫者依場合計算
  // 關閉時仍可查詢既有進度，施法固定使用第一層。
  let skillsEnabled = false
  // 兩版共用耗靈、冷卻和基本效果。保留原欄位快照，切換時維持物件身分。
  const originalSkills = SKILLS.map(k => ({...k}))
  const originalLabels = {...BUFF_LABELS}
  const originalPage = ITEMS.canye.desc
  const originalSlipName = ITEMS.wanjianSlip.name
  function buildSkillsV2() {
    const eight = Array(8).fill(.75)
    const A = [...eight,...Array(4).fill(.35)], B = [1,...Array(11).fill(.45)], C = [1,.3,.3]
    const shape = (kind, dims, falloff) => ({kind,...dims,max:falloff.length,falloff:[...falloff]})
    const line = (len,w,f) => shape('line',{len,w},f)
    const cone = (len,deg,f) => shape('cone',{len,deg},f)
    const circle = (r,f) => shape('circle',{r},f)
    const chain = () => shape('chain',{hop:3},C)
    const slow = (pct,sec=2) => ({cc:{kind:'slow',pct,sec}})
    const ground = (r,sec,mult,slow=0) => ({zone:{r,sec,mult,max:8,slow}})
    const support = (r,mult,max=12) => ({
      shape:shape('self',{r},Array(r ? max : 1).fill(1)),
      ...(mult ? {pulse:{r,mult,max}} : r ? {ccR:r} : {})
    })
    const rows = {
      flame:['雙燕離火','兩隻火燕先後撲敵',.7,{shape:shape('single',{},[1]),segments:2,...slow(.15)}],
      wind:['踏葉流風','踏葉旋身，吹緩近敵',0,{...support(2.5),...slow(.25)}],
      thunder:['野雲驚雷','荒野烏雲降下亂雷',1,{shape:circle(3,eight),...slow(.2)}],
      water:['寒潭映月','月映寒潭，療傷護身',0,{...support(2.5),...slow(.2)}],
      qyJian:['裁雲劍','一劍裁開眼前流雲',0,{shape:line(5,1.5,C)}],
      qyGang:['雲鋒繞身','六柄雲劍環身守護',0,support(2.5,.2,4)],
      qyWanjian:['千鋒墜雲','雲海傾落千道劍鋒',1.2,{shape:circle(4,A),segments:4}],
      qyFeixian:['一劍開霄','巨劍貫野，劍意加身',1.7,{shape:line(11,3,B)}],
      xtTuna:['引霄納元','引天霄清氣歸入丹田',0,{...support(3),...slow(.2)}],
      xtLei:['貫霄雷珠','雷珠貫敵，再躍旁敵',.8,{shape:chain()}],
      xtZhao:['雷幕天衣','雷幕垂身，電麻群敵',0,{...support(4.5,.5),...slow(.3,3)}],
      xtSanhua:['霆輪歸頂','五重雷輪匯於頭頂',0,support(5.5,.7)],
      ddHui:['爐火生露','收回爐火，凝露療傷',0,support(0)],
      ddHuo:['鼎火連珠','鼎口連吐三枚火丹',.8,{shape:circle(1.5,C),segments:3}],
      ddHuan:['鼎開萬春','藥鼎大開，生機滿野',0,{...support(4.5,.5),...slow(.3,3)}],
      ddZhen:['傾爐焚野','傾倒丹爐，火漫荒野',1.4,{shape:circle(5,B),...ground(5,4,.1)}],
      jgShen:['梵音罩','梵音罩體，鎮住近敵',0,{...support(2.5),...slow(.3)}],
      jgQuan:['撼鐘拳','拳出如鐘，勁透敵陣',0,{shape:line(3,1.5,C),segments:2}],
      jgBu:['蓮座千鈞','蓮座鎮地，群敵難移',0,{...support(4.5,.5),cc:{kind:'root',pct:1,sec:1}}],
      jgZhang:['覆山佛印','巨大佛印迎面壓落',0,{shape:cone(6,120,B),...slow(.4)}],
      xsYing:['赤月血鐮','血月成鐮，環身一割',0,{shape:shape('self',{r:2.2},C)}],
      xsKuang:['沸血祭身','沸騰精血，換取狂力',0,support(2.5,.2,4)],
      xsHai:['血潮吞岸','血浪推進，吞沒前路',1.3,{shape:line(9,4,A),...slow(.3)}],
      xsGui:['血蓮返生','血蓮盛放，奪命返生',0,support(5.5,.8)],
      wdYan:['腐螢毒瘴','毒螢成群，瘴氣不散',.8,{shape:circle(3,eight),...ground(3,3,.05)}],
      wdGu:['千足蠱甲','百足蠱蟲纏成護甲',0,{...support(2.5),...slow(.25,3)}],
      wdXin:['萬蟲破繭','毒繭齊裂，蟲群噬敵',1.2,{shape:circle(4,A),segments:3,...slow(.25,3)}],
      wdBu:['碧蟾毒域','碧蟾踞地，毒域護主',0,{...support(5.5,.6),...ground(5.5,5,.05)}],
      ymZhua:['勾魂冥鉤','幽冥鐵鉤橫掃勾魂',0,{shape:cone(3,90,C),...slow(.2)}],
      ymShi:['提燈攝魄','冥燈一照，攝魄歸元',0,{...support(3,.2,4),...slow(.2)}],
      ymYu:['黃泉鬼潮','黃泉湧地，百鬼纏足',1.3,{shape:circle(4,A),...ground(4,4,.08,.3)}],
      ymLun:['冥輪斷生','冥輪鎖敵，一轉斷生',1.6,{shape:circle(5,B),...slow(.4)}],
      ysYu:['獸契同心','獸契相連，人寵同心',0,support(2.5,.2,4)],
      ysHou:['裂谷獸吼','吼聲裂谷，震懾敵群',.7,{shape:cone(5,90,C),...slow(.2)}],
      ysBen:['萬蹄踏荒','獸群奔過，踏平荒野',1.2,{shape:line(10,4,A),segments:3}],
      ysLong:['荒龍臨身','荒古龍影盤身助戰',0,support(5.5,.8)],
      wbBiao:['疾符飛錢','符錢出手，連彈三敵',.7,{shape:chain()}],
      wbHu:['散財符陣','撒錢布陣，以財擋災',0,{...support(3),...slow(.2)}],
      wbCai:['寶雨傾盆','奇珍異寶自天傾落',1.2,{shape:circle(4,A),segments:5}],
      wbBao:['八寶符樓','符樓鎮地，八寶齊明',0,{...support(5.5,.7),...slow(.3,3)}]
    }
    const single = () => ({shape:shape('single',{},[1])})
    const root = () => ({cc:{kind:'root',pct:1,sec:1}})
    const secretSect = {qy:'qingyun',xt:'xuantian',dd:'danding',jg:'jingang',xs:'xuesha',wd:'wandu',ym:'youming',ys:'yushou',wb:'wanbao'}
    const secrets = [
      ['qyYue','回鋒織月','劍','劍鋒迴轉織成明月，掃盡身旁妖邪',16,4,0,1,1.7,{shape:shape('self',{r:2.5},C)}],
      ['qyCun','寸芒問心','劍','凝盡劍氣為寸芒，直叩敵心一劍',42,12,1,2,3.6,single()],
      ['xtWang','電網鎖川','雷','引雷織網鎖山川，餘電盤桓不散',22,8,.8,1,1.5,{shape:circle(3,C),...ground(3,4,.08)}],
      ['xtXian','驚霄一線','雷','雷珠迸作一線青光，破陣驚霄',42,11,1.2,2,2,{shape:line(8,2,A)}],
      ['ddWu','暖霧承露','春','丹霧凝露滋養氣血，餘露化盾',24,12,0,1,[fxHeal(.18)],support(0),'heal'],
      ['ddXian','赤線牽爐','火','赤線牽動爐中火，引燃沿途餘燼',42,11,1.1,2,2.55,{shape:line(7,2,A)}],
      ['jgKou','伏塵三叩','拳','金剛拳勁連叩三回，震落凡塵',18,5,0,1,2.1,{...single(),segments:3}],
      ['jgLian','蓮台鎮岳','金','金身化作蓮台落，鎮住群妖如山岳',45,13,1,2,2,{shape:circle(3.5,A),...root()}],
      ['xsSi','朱絲纏心','血','朱絲纏住敵心，汲取精血養自身',18,5,0,1,[fxDmg(2),fxHeal(.05)],single()],
      ['xsYu','緋雨蝕野','血','精血化緋雨灑遍荒野，蝕骨不休',45,13,1.2,2,1.9,{shape:circle(4,A),...ground(4,4,.08)}],
      ['wdZhen','幽針渡影','毒','幽針穿行群影間，暗送一縷奇毒',16,4,.7,1,1.7,{shape:chain()}],
      ['wdShe','墨鱗噬脈','毒','墨鱗毒蛇噬入經脈，引動百毒',42,12,1,2,3.3,single()],
      ['ymDeng','魂燈護影','魂','點起魂燈護身影，凝光成障禦邪',16,10,0,1,[fxBuff('def',.25,15)],support(0),'guard'],
      ['ymQiao','寒橋渡客','冥','聚魂鋪就一座寒橋，渡敵入幽冥',44,12,1.2,2,2.9,{shape:line(9,2.5,A)}],
      ['ysChao','靈巢守息','獸','靈巢聚氣療身，吐納間獸威漸盛',18,10,0,1,[fxHeal(.18),fxBuff('petAtk',.2,15)],support(0),'heal'],
      ['ysYi','雙翼逐影','獸','人獸同心化雙翼，逐影連擊兩回',42,12,.8,2,3.3,{...single(),segments:2}],
      ['wbLv','金縷縛行','財','金縷交織成寶索，縛住群妖足跡',20,9,.7,1,1.4,{shape:circle(2.5,C),...root()}],
      ['wbJing','懸鏡照魄','財','懸鏡放光照魂魄，令敵步履遲滯',42,11,1,2,2.25,{shape:line(8,2,A),...slow(.2)}]
    ]
    const shared = [
      ['gyXing','星芒穿林','星','引北辰一縷星芒，穿林破群邪',12,3,0,0,1.5,{shape:line(5,1.2,C)}],
      ['gyFeng','回風散葉','風','袖底回風捲落葉，橫掃身前妖氛',14,4,0,0,1.6,{shape:cone(3,90,C)}],
      ['gyXi','溪聲潤脈','水','引山溪清音入脈，滋養一身氣血',14,8,0,0,[fxHeal(.2)],support(0),'heal'],
      ['gyShi','石衣覆身','土','凝山岩為石衣，護住周身要穴',12,10,0,0,[fxBuff('def',.25,15)],support(0),'guard'],
      ['gyDian','遊絲引電','雷','一縷遊絲牽雷電，輾轉逐群妖',14,4,.7,1,1.5,{shape:chain()}],
      ['gySha','沉沙陷野','土','催動黃沙沉陷四野，困敵傷身',28,9,1,1,2.4,{shape:circle(3,C),...ground(3,3,.05,.2)}],
      ['gyShuang','清霜縛足','冰','喚來清霜凝作寒鎖，縛住妖足',20,12,.8,1,1.2,{shape:circle(2.5,C),cc:{kind:'root',pct:1,sec:1}}],
      ['gyHong','歸鴻斷影','風','身化歸鴻掠空，三擊斬斷妖影',32,10,1,2,3.1,{shape:shape('single',{},[1]),segments:3}],
      ['gyHu','星落平湖','星','引九天星斗墜湖，激浪蕩群魔',58,18,1.5,2,4,{shape:circle(4.5,B)}],
      ['gyLai','萬籟歸寂','氣','萬籟俱寂真元湧，一息震退群妖',50,22,0,2,[fxBuff('atk',.25,25),fxBuff('def',.3,25)],support(4.5,.5),'buff']
    ].concat(secrets).map(([id,name,element,description,cost,cooldown,cast,req,fx,data,type='attack']) => {
      const sect = secretSect[id.slice(0,2)] || ''
      const {kind,r,len} = data.shape
      return {id,name,element,description,cost,cooldown,cast,req,type,grade:sect ? 'secret' : 'shared',sect,
        effects:Array.isArray(fx) ? fx : [fxDmg(fx)],range:kind==='self' ? r : len || 7,
        segments:1,...data,...(kind==='circle' ? {aoe:r} : {})}
    })
    return originalSkills.map(({aoe,...base}) => {
      const [name,description,cast,data] = rows[base.id]
      const {kind,r,len} = data.shape
      return {...base,name,description,cast,range:kind==='self' ? r : len || 7,
        segments:1,...data,...(kind==='circle' ? {aoe:r} : {})}
    }).concat(shared)
  }
  const revisedSkills = buildSkillsV2()
  const setSkillV2 = enabled => {
    if (skillsEnabled === (enabled === true)) return
    skillsEnabled = enabled === true
    SKILLS.length = originalSkills.length
    HEARTS.length = 10
    if (skillsEnabled) {
      HEARTS.push(...sharedHearts)
      SKILL_GRADES.shared = {label:'共用'}
      SKILL_GRADES.secret = {label:'秘傳'}
    } else {
      delete SKILL_GRADES.shared
      delete SKILL_GRADES.secret
    }
    ITEMS.canye.desc = skillsEnabled ? '可兌換共用功法或心法，直接使用可得80貢獻（不可拍賣）' : originalPage
    SKILLS.forEach((k,i) => {
      for (const key of Object.keys(k)) delete k[key]
      Object.assign(k,(skillsEnabled ? revisedSkills : originalSkills)[i])
    })
    if (skillsEnabled) SKILLS.push(...revisedSkills.slice(originalSkills.length))
    Object.assign(BUFF_LABELS,skillsEnabled ? {venomReady:'千足蠱甲',venomGuard:'碧蟾毒域',beastFree:'荒龍臨身'} : originalLabels)
    ITEMS.wanjianSlip.name = skillsEnabled ? skillById('qyWanjian').name+'玉簡' : originalSlipName
    RESOURCES.forEach((r,i) => {
      const j = originalSkills.findIndex(k => k.id === entry[i])
      r.desc = skillsEnabled ? resourceDescriptions[i].replace(originalSkills[j].name,SKILLS[j].name).replace('不同基礎功法','不同功法') : resourceDescriptions[i]
    })
  }

  function pickTargets(shape,origin,aim,mobs,blocked) {
    const point = p => Number.isFinite(p?.x) && Number.isFinite(p?.y)
    if (!shape || !point(origin) || !point(aim) || !Array.isArray(mobs) ||
      mobs.some(m => !point(m) || (m.st !== undefined && !Number.isFinite(m.st))) ||
      Object.values(shape).some(v => typeof v === 'number' && !Number.isFinite(v))) return []
    const {kind,r,len,w,deg,hop,max,falloff} = shape
    if (!Array.isArray(falloff) || max !== falloff.length || !falloff.every(Number.isFinite)) return []
    const dist = (a,b) => Math.hypot(a.x-b.x,a.y-b.y)
    const d = dist(origin,aim)
    if (!Number.isFinite(d) || (kind==='circle' && d>7)) return []
    const clear = (a,m) => !blocked || !blocked(a.x,a.y,m.x,m.y)
    const alive = [...new Set(mobs.filter(m => m.st!==2))]
    if (kind==='chain' || kind==='single') {
      const hits = [], seen = new Set()
      let from = origin
      while (hits.length<max) {
        let best, nearest = Infinity
        for (const m of alive) {
          if (seen.has(m) || dist(from,m) > (hits.length ? hop : 7)) continue
          const distance = dist(hits.length ? from : aim,m)
          if (distance<nearest && clear(from,m)) { best=m; nearest=distance }
        }
        if (!best) break
        hits.push({m:best,scale:falloff[hits.length]})
        if (kind==='single') break
        seen.add(best)
        from=best
      }
      return hits
    }
    const ux = d ? (aim.x-origin.x)/d : 0, uy = d ? (aim.y-origin.y)/d : 1
    const center = kind==='circle' ? aim : origin
    const inside = m => {
      const x=m.x-origin.x, y=m.y-origin.y, along=x*ux+y*uy
      if (kind==='line') return along>=-1e-10 && along<=len+1e-10 && Math.abs(x*uy-y*ux)<=w/2+1e-10
      if (kind==='cone') return dist(origin,m)<=len && along+1e-10>=dist(origin,m)*Math.cos(deg*Math.PI/360)
      return (kind==='circle' || kind==='self') && dist(center,m)<=r
    }
    return alive.filter(m => inside(m) && clear(origin,m))
      .sort((a,b) => dist(center,a)-dist(center,b)).slice(0,max).map((m,i) => ({m,scale:falloff[i]}))
  }

  function spatialFx(k) {
    if (!skillsEnabled || !k) return {}
    const out = {}
    for (const key of ['pulse','zone','cc','ccR']) if (k[key]) out[key]=k[key]
    return out
  }

  function spatialText(s,id) {
    const {shape:h,pulse,zone,cc,effects,segments} = skillStats(s,id)
    const parts = [{
      single:'單體射程7格',chain:'連鎖首擊7格，每跳'+h.hop+'格',
      circle:'射程7格，圓形半徑'+h.r+'格',self:h.r ? '自身周圍半徑'+h.r+'格' : '自身',
      line:'直線長'+h.len+'格、寬'+h.w+'格',cone:'扇形長'+h.len+'格、'+h.deg+'度'
    }[h.kind]]
    const mult = n => +n.toFixed(5)+'倍'
    for (const e of effects) {
      if (e.t==='dmg') {
        parts.push((segments>1 ? segments+'段合計' : '')+mult(e.mult)+'，最多'+h.max+'隻')
        if (h.falloff[0]===.75) parts.push('前8隻各75%'+(h.max>8 ? '，第9至12隻各35%' : ''))
        else if (h.max>1) parts.push('主目標100%，其餘各'+pctText(h.falloff[1]))
      } else if (e.t==='buff') parts.push(BUFF_LABELS[e.stat]+'+'+pctText(e.value)+'，持續'+e.sec+'秒')
      else parts.push((e.t==='heal' ? '回血' : '回靈')+pctText(e.pct))
    }
    if (pulse) parts.push('震波最多'+pulse.max+'隻，各'+mult(pulse.mult))
    else if (cc && h.kind==='self' && id!=='xsYing') parts.push('最多'+h.max+'隻')
    if (cc) parts.push((cc.kind==='root' ? '定身' : '減速'+pctText(cc.pct))+'持續'+cc.sec+'秒')
    if (zone) parts.push('地面半徑'+zone.r+'格，持續'+zone.sec+'秒，每秒最多'+zone.max+'隻各'+mult(zone.mult)+(zone.slow ? '，減速'+pctText(zone.slow) : ''))
    if (cc?.kind === 'root') parts.push('塔中首領與秘境守衛不受定身')
    if (cc?.kind === 'slow' || zone?.slow) parts.push('對塔中首領與秘境守衛減速減半')
    if (id==='ddHui') parts.push('附3%氣血護盾5秒')
    if (id==='ddHuan' || id==='wdBu') {
      const dot = id==='ddHuan' ? '灼燒' : '中毒'
      parts.push('震波附加1層'+dot, dot+'對魔蛟無效')
    }
    return parts.join('，')+'。'
  }
  const skillV2 = () => skillsEnabled
  // 本宗排在周天之前，供初次入宗及舊檔選用。
  const HEARTS = [
    { id: 'heartSword', name: '養劍', sect: 'qingyun', desc: '以氣養劍，凝聚劍意。' },
    { id: 'heartThunder', name: '五雷', sect: 'xuantian', desc: '引五雷入體。' },
    { id: 'heartFlame', name: '丹火', sect: 'danding', desc: '以丹火淬煉真元。' },
    { id: 'heartGold', name: '金身', sect: 'jingang', desc: '運氣護體，修成金身。' },
    { id: 'heartBlood', name: '煉血', sect: 'xuesha', desc: '凝煉精血。' },
    { id: 'heartVenom', name: '養毒', sect: 'wandu', desc: '以氣養毒。' },
    { id: 'heartSoul', name: '聚魂', sect: 'youming', desc: '聚幽冥魂氣。' },
    { id: 'heartBeast', name: '通靈', sect: 'yushou', desc: '與靈獸心意相通。' },
    { id: 'heartTreasure', name: '御寶', sect: 'wanbao', desc: '以神識駕馭法寶。' },
    { id: 'heartCycle', name: '周天', sect: '', desc: '戰鬥中自然回靈增加2%至8%，每十秒結算一次。' },
  ]
  const sharedHearts = [
    {id:'heartSpring',name:'聽泉',sect:'',desc:'治療提升',min:.01,max:.03},
    {id:'heartHill',name:'負山',sect:'',desc:'受到傷害減少',min:.007,max:.025},
    {id:'heartCloud',name:'行雲',sect:'',desc:'熟練度取得提升',min:.05,max:.1}
  ]
  const artsList = [...revisedSkills.filter(k => k.grade === 'shared'),...sharedHearts]
  const artIds = new Set(artsList.map(k => k.id))
  const usableHearts = s => HEARTS.filter(h => artIds.has(h.id) ? s.arts?.got?.[h.id] === true : !h.sect || h.sect === s.sect)
  function sharedPower(s,id) {
    if (!skillsEnabled || s.heart !== id || !s.arts?.got?.[id]) return 0
    const h = sharedHearts.find(k => k.id === id)
    return h.min+(h.max-h.min)*(heartLayer(s)-1)/9
  }
  function setHeart(s, id) {
    if (!usableHearts(s).some(h => h.id === id)) fail('目前無法運轉此心法。')
    s.heart = id
  }
  const LOADOUT_MAX = 8
  const secretSkills = revisedSkills.filter(k => k.grade === 'secret')
  const secretIds = new Set(secretSkills.map(k => k.id))
  function validWeek(w) {
    if (typeof w !== 'string' || !/^[1-9]\d{3}-W(0[1-9]|[1-4]\d|5[0-3])$/.test(w)) return false
    const y = Number(w.slice(0,4))
    return !w.endsWith('53') || new Date(Date.UTC(y,0,1)).getUTCDay() === 4 || new Date(Date.UTC(y,11,31)).getUTCDay() === 4
  }
  function cleanSecret(s) {
    const raw = s.secret || {}, day = advDay(Date.now())
    const a = s.secret = {got:{},m:{},d:{day,pts:{}},seal:{},sealWeek:validWeek(raw.sealWeek) ? raw.sealWeek : ''}
    for (const id of secretIds) {
      if (raw.got?.[id] !== true) continue
      a.got[id] = true
      for (const [src,dst,cap] of [[raw.m,a.m,MAX_MASTERY],[raw.d?.day === day && raw.d.pts,a.d.pts,DAILY_MASTERY]]) {
        if (Number.isFinite(src?.[id]) && src[id] >= 0) dst[id] = Math.min(src[id],cap)
      }
    }
    for (const {id} of SECTS) if (Number.isFinite(raw.seal?.[id])) a.seal[id] = count(raw.seal[id],1e9)
    return a
  }
  const secretFrom = k => k.req === 1 ? '藏經閣達1級，消耗2000宗門貢獻' : '爭鋒本週為本宗取得50分可領宗印一枚，每人每週限領一次，換宗不重發，消耗本宗宗印兩枚'
  function secretInfo(s) {
    if (!skillsEnabled || !sectOf(s)) return []
    return secretSkills.filter(k => k.sect === s.sect).map(k => {
      const {id,name} = k, got = s.secret?.got?.[id] === true
      const reqs = k.req === 1 ? [{label:'藏經閣等級',cur:sectBuildLv(s.sect,'lib'),need:1},
        {label:'宗門貢獻',cur:count(s.contribution,Number.MAX_SAFE_INTEGER),need:2000}]
        : [{label:'宗印',cur:count(s.secret?.seal?.[s.sect],1e9),need:2}]
      return {id,name,got,from:secretFrom(k),reqs,canClaim:!got && reqs.every(r => r.cur >= r.need)}
    })
  }
  function cleanArts(s) {
    cleanSecret(s)
    const day = advDay(Date.now())
    const raw = s.arts && typeof s.arts === 'object' && !Array.isArray(s.arts) ? s.arts : {}
    const a = s.arts = {got:{},load:Array.isArray(raw.load) ? raw.load : [],m:{},d:{day,pts:{}},
      pity:{gyDian:count(raw.pity?.gyDian,300),gySha:count(raw.pity?.gySha,12)},
      scale:count(raw.scale,1e9),scaleDay:raw.scaleDay === day ? day : '',
      mjDay:day,mjN:raw.mjDay === day ? count(raw.mjN,1e6) : 0}
    if (raw.manual === true) a.manual = true
    for (const id of artIds) {
      if (raw.got?.[id] !== true) continue
      a.got[id] = true
      for (const [src,dst,cap] of [[raw.m,a.m,MAX_MASTERY],[raw.d?.day === day && raw.d.pts,a.d.pts,DAILY_MASTERY]]) {
        if (Number.isFinite(src?.[id]) && src[id] >= 0) dst[id] = Math.min(src[id],cap)
      }
    }
    syncLoad(s)
    return a
  }
  function syncLoad(s, joining=false) {
    const a = s.arts
    // 手動少帶時只補新學的功法。配置失效則恢復依功法表自動補位。
    const known = knownSkills(s).map(k => k.id)
    const keep = [...new Set(a.load.filter(id => known.includes(id)))].slice(0,LOADOUT_MAX)
    if (!keep.length || keep.length !== a.load.length) delete a.manual
    if (joining) {
      const first = known.filter(id => {
        const k = skillById(id)
        return k.grade === 'sect' && k.sect === s.sect && !keep.includes(id)
      }).slice(0,LOADOUT_MAX)
      keep.splice(LOADOUT_MAX-first.length)
      keep.push(...first)
    }
    if (!a.manual) for (const id of known) {
      if (keep.length === LOADOUT_MAX) break
      if (!keep.includes(id)) keep.push(id)
    }
    a.load = keep
    return keep.map(skillById)
  }
  function usableSkills(s) {
    if (!skillsEnabled) return knownSkills(s)
    if (!Array.isArray(s.arts?.load)) cleanArts(s)
    return syncLoad(s)
  }
  function setLoadout(s,ids) {
    if (!skillsEnabled || !Array.isArray(ids) || !ids.length || ids.length > LOADOUT_MAX ||
        new Set(ids).size !== ids.length || !Array.from(ids).every(id => knownSkills(s).includes(skillById(id)))) fail('請選擇一至八門不重複的可用功法。')
    if (!s.arts) cleanArts(s)
    s.arts.load = [...ids]
    s.arts.manual = true
  }
  function addToLoad(s,id) {
    if (s.arts.load.length < LOADOUT_MAX && !s.arts.load.includes(id)) s.arts.load.push(id)
  }
  function artInfo(s,{towerBest=0}={}) {
    if (!skillsEnabled) return []
    const a = s.arts || cleanArts(s)
    const book = key => Object.values(s.codex?.[key] || {}).filter(n => n > 0).length
    const seen = Object.values(s.adv?.seen || {}).reduce((sum,n) => sum+count(n,1e6),0)
    const pages = count(s.inventory?.canye,1e9)
    const tower = n => ['試煉塔通關第'+n+'層',count(towerBest,1e6),n]
    const sources = {
      gyXing:['完成主線前11關',count(s.story?.i,11),11],
      gyFeng:['妖獸圖鑑登錄20種',book('m'),20],gyXi:['煉製圖鑑登錄10種',book('c'),10],
      gyShi:['採集圖鑑登錄12種',book('g'),12],gyDian:['擊殺一般野外地圖最強妖獸，機率0.4%，第300隻必得',a.pity.gyDian,300],
      gySha:['小秘境通關機率8%，第12次必得',a.pity.gySha,12],gyShuang:tower(2),
      gyHong:['功法殘頁12頁兌換',pages,12,true],gyHu:['魔蛟傷害占比達1%每日得一枚鱗印，七枚兌換',a.scale,7,true],
      gyLai:tower(4),heartSpring:['功法殘頁6頁兌換',pages,6,true],heartHill:tower(3),heartCloud:['累計奇遇15件',seen,15]
    }
    return artsList.map(({id,name}) => {
      const [from,cur,need,exchange] = sources[id], got = !!a.got[id]
      return {id,name,kind:skillById(id) ? 'skill' : 'heart',got,from,cur,need,canClaim:!!exchange && !got && cur >= need}
    })
  }
  function grantArt(s,id,out) {
    const k = artsList.find(k => k.id === id)
    s.arts.got[id] = true
    if (skillById(id)) addToLoad(s,id)
    log(out,'習得共用'+(skillById(id) ? '功法' : '心法')+'「'+k.name+'」。','gold')
  }
  function artEvent(s,ev,out,rng=Math.random) {
    if (!skillsEnabled) return []
    const a = s.arts || cleanArts(s), day = advDay(Date.now()), ids = []
    function roll(id,chance,max) {
      if (!a.got[id] && (++a.pity[id] >= max || rng() < chance)) ids.push(id)
    }
    if (ev.t === 'kill' && ev.strong === true) roll('gyDian',.004,300)
    if (ev.t === 'mijing') {
      roll('gySha',.08,12)
      if (a.mjDay !== day) { a.mjDay = day; a.mjN = 0 }
      if (++a.mjN === 3) { addItem(s,'canye'); log(out,'今日第三次通關小秘境，獲得功法殘頁一頁。','gold') }
    }
    if (ev.t === 'boss' && Number.isFinite(ev.share) && ev.share >= .01 && ev.share <= 1 && !a.got.gyHu && a.scaleDay !== day) {
      a.scaleDay = day
      a.scale++
      log(out,'獲得魔蛟鱗印一枚。','gold')
    }
    if (ev.t === 'check') {
      const {week,pts} = ev.war || {}
      if (sectOf(s) && validWeek(week) && Number.isFinite(pts) && pts >= 50) {
        const a = cleanSecret(s)
        if (week > a.sealWeek) {
          a.sealWeek = week
          a.seal[s.sect] = (a.seal[s.sect] || 0)+1
          log(out,'獲得本宗宗印一枚。','gold')
        }
      }
      const milestones = ['gyXing','gyFeng','gyXi','gyShi','gyShuang','heartHill','gyLai','heartCloud']
      for (const k of artInfo(s,ev)) {
        if (milestones.includes(k.id) && !k.got && k.cur >= k.need) ids.push(k.id)
      }
    }
    for (const id of ids) grantArt(s,id,out)
    return ids
  }
  const masteryIds = new Set([...SKILLS, ...HEARTS].map(k => k.id))
  const DAILY_MASTERY = 7200, MAX_MASTERY = 36000
  function cleanPoints(raw, cap) {
    const pts = {}
    if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
      for (const [id, n] of Object.entries(raw)) {
        if (masteryIds.has(id) && Number.isFinite(n) && n >= 0) pts[id] = Math.min(n, cap)
      }
    }
    return pts
  }
  function cleanMastery(s, first) {
    const day = advDay(Date.now())
    s.mastery = cleanPoints(s.mastery, MAX_MASTERY)
    s.masteryDay = { day, pts: s.masteryDay?.day === day ? cleanPoints(s.masteryDay.pts, DAILY_MASTERY) : {} }
    if (first) {
      // 習得清單已清理，包含換宗後封存的高階功法。
      for (const id of Object.keys(s.learned)) if (s.learned[id]) s.mastery[id] = 2400
      s.heart = usableHearts(s)[0].id
    } else if (!usableHearts(s).some(h => h.id === s.heart)) s.heart = 'heartCycle'
    s.skillVer = 1
  }
  // 第 n 層起點為前 n-1 次升層點數之和。
  const layerStart = n => 400 * n * (n - 1)
  const masteryStore = (s,id) => !skillsEnabled ? null : secretIds.has(id) ? s.secret : artIds.has(id) ? s.arts : null
  function skillLayer(s, id) {
    const m = masteryStore(s,id)?.m || s.mastery
    let layer = 1
    while (layer < 10 && m?.[id] >= layerStart(layer + 1)) layer++
    return layer
  }
  function masteryInfo(s, id, day = advDay(Date.now())) {
    const layer = skillLayer(s, id)
    const store = masteryStore(s,id)
    const pts = store ? store.m?.[id] || 0 : masteryIds.has(id) ? s.mastery?.[id] || 0 : 0
    const d = store ? store.d : s.masteryDay
    const used = d?.day === day ? d.pts[id] || 0 : 0
    return { layer, pts, cur: pts - layerStart(layer), need: layer === 10 ? 0 : layer * 800,
      todayLeft: Math.min(MAX_MASTERY - pts, DAILY_MASTERY - used) }
  }
  // 有效命中由伺服器判定，這裡只處理每日額度與升層。
  function gainMastery(s, id, pts) {
    const day = advDay(Date.now())
    const before = masteryInfo(s, id, day)
    const store = masteryStore(s,id)
    const shared = store?.got?.[id] === true && (!secretIds.has(id) || skillById(id).sect === s.sect)
    const borrowed = gmSkills(s) && skillBorrowed(s, skillById(id))
    const gained = skillsEnabled && !borrowed && (masteryIds.has(id) || shared) && Number.isFinite(pts) && pts > 0
      ? Math.min(pts*(1+sharedPower(s,'heartCloud')), before.todayLeft) : 0
    if (gained > 0 && shared) {
      if (store.d.day !== day) store.d = {day,pts:{}}
      const daily = store.d.pts
      daily[id] = (daily[id] || 0)+gained
      store.m[id] = before.pts+gained
    } else if (gained > 0) {
      if (s.masteryDay?.day !== day) s.masteryDay = { day, pts: {} }
      s.masteryDay.pts[id] = (s.masteryDay.pts[id] || 0) + gained
      s.mastery[id] = before.pts + gained
    }
    const layer = skillLayer(s, id)
    return { gained, layer, up: layer > before.layer }
  }
  const heartLayer = s => skillLayer(s, s.heart)
  const naturalMp = s => ((s.secluded ? 1 : 2) + sectBonus(s, 'mpRegen')) * mpRatio(s) * REGEN_SCALE
  const cycleRate = s => (heartLayer(s) + 2) / 150
  // 交戰每十秒呼叫一次，整點由呼叫端發放，餘數留給自然回靈。
  function heartMp(s) {
    if (!skillsEnabled || s.heart !== 'heartCycle') return 0
    s.acc.mp += naturalMp(s) * 10 * cycleRate(s)
    const points = Math.floor(s.acc.mp + 1e-12)
    s.acc.mp = Math.max(0, s.acc.mp - points)
    return points
  }

  // 複製效果，避免不同角色施法時改寫共用的功法表。
  const sectSharedAttack = (s,k) => skillsEnabled && s.sect && k.grade === 'shared' && k.type === 'attack'
  function skillStats(s, id) {
    const k = skillById(id)
    if (!k) return null
    const layer = skillsEnabled ? skillLayer(s, id) : 1
    const cost = layer >= 4 ? Math.max(1, Math.round(k.cost * 0.9)) : k.cost
    const boost = layer >= 7 && (k.grade === 'secret' ? k.req === 1 : k.grade === 'shared' && !(belongs(s,k) && spends[id])) ? 1.05 : 1
    const scale = (1000 + 16 * (layer - 1)) / 1000 * boost * (sectSharedAttack(s,k) ? .75 : 1)
    const effects = k.effects.map(ef => {
      if (ef.t === 'dmg') return { ...ef, mult: ef.mult * scale }
      if (ef.t === 'heal' || ef.t === 'mp') return { ...ef, pct: ef.pct * scale }
      if (ef.t === 'buff') return { ...ef, value:ef.value*boost, sec: layer === 1 ? ef.sec : Math.round(ef.sec * (100 + 2 * (layer - 1)) / 100) }
      return { ...ef }
    })
    const stats = { layer, cost, cooldown: k.cooldown, effects }
    if (skillsEnabled) {
      Object.assign(stats,spatialFx(k),{shape:k.shape,segments:k.segments})
      for (const key of ['pulse','zone']) if (k[key]) stats[key]={...k[key],mult:k[key].mult*scale}
    }
    return stats
  }

  const RES_TUNE = {
    slash: 0.27, sword: 0.05, lightning: 1.2, ward: 0.03,
    burn: 0.005, ignite: 0.075, collect: 0.04, overflow: 0.5,
    counter: 0.115, fist: 0.5, palm: 0.5, root: 1,
    blood: 0.14, restore: 0.04, offer: 0.08, minimum: 0.2, low: 0.3, rage: 0.02,
    poison: 0.004, venom: 0.075, outbreak: 0.25, resist: 0.12,
    ghost: 0.2, duration: 5, extend: 2, soul: 0.16,
    combo: 0.039, formation: 0.09, talisman: 0.025, slow: 0.3, slowSec: 3,
    cycle: 0.135, boost: 1.2, shield: 0.03, cap: 0.25, sec: 5, dotSec: 8
  }
  const T = RES_TUNE
  const RESOURCES = [
    ['sword','劍氣','青雲劍訣集滿斬出劍氣'],
    ['thunder','雷珠','紫霄神雷集滿引天雷'],
    ['burn','丹火','灼燒可收取或引爆'],
    ['gold','金身','受擊消耗金身反擊'],
    ['blood','精血','精血可增傷或回血'],
    ['poison','中毒','滿層再中毒時毒發'],
    ['soul','魂魄','幽冥鬼爪集滿召鬼將'],
    ['bond','默契','消耗默契發動合擊'],
    ['charm','符籙','消耗符籙發動符陣'],
    ['cycle','相生','改用不同基礎功法累積相生']
  ].map(([key,name,desc], i) => ({
    sect: HEARTS[i].sect, key, name, desc, icon: i + 10, max: key === 'cycle' ? 2 : 5,
    where: ['burn','poison'].includes(key) ? 'foe' : 'self'
  }))
  const entry = ['qyJian','xtLei','ddHuo','jgQuan','xsYing','wdYan','ymZhua','ysHou','wbBiao','flame']
  const finale = ['斬後留1點','天雷另擊2隻','引爆留1層','反擊定身'+T.root+'秒',
    '本宗攻伐在氣血低於'+T.low*100+'%時增傷'+T.rage*100+'%','毒發擴散至2隻','鬼將延長'+T.extend+'秒','合擊2次','符陣減速'+T.slow*100+'%，持續'+T.slowSec+'秒','耗用後留1點']
  const resourceDescriptions = RESOURCES.map(r => r.desc)
  const schoolIndex = new Map(HEARTS.map((h,i) => [h.sect,i]))
  const school = s => schoolIndex.has(s.sect) ? schoolIndex.get(s.sect) : 9
  const complete = s => skillsEnabled && skillLayer(s, entry[school(s)]) === 10
  const enhance = (s,id) => skillsEnabled && skillLayer(s,id) >= 7 ? T.boost : 1
  const count = (n,max=5) => Number.isFinite(n) ? Math.min(max, Math.max(0, Math.floor(n))) : 0
  function resourceOf(s) {
    const r = RESOURCES[school(s)]
    return { ...r, n: r.where === 'self' && s.res?.key === r.key ? count(s.res.n,r.max) : 0 }
  }
  function resetResource(s, load = false) {
    const r = resourceOf(s), last = s.res?.last
    s.res = { key: r.where === 'self' ? r.key : '', n: load ? r.n : 0 }
    if (load && !s.sect && (skillById(last)?.grade === 'basic' || (s.arts?.got?.[last] && cycleBuilder(skillById(last))))) s.res.last = last
    if (!load) for (const key of ['venomReady','venomGuard','beastFree']) delete s.buffs[key]
  }
  function addShield(s, pct, sec) {
    if (!skillsEnabled || !Number.isFinite(sec) || !(pct > 0 && sec > 0)) return 0
    const hp = maxHp(s)
    const v = Math.min(Math.floor(hp*T.cap), Math.round(hp*pct))
    if (v < (s.shield?.v || 0)) return s.shield.v
    s.shield = { v, left: Math.ceil(sec) }
    return v
  }
  function absorb(s, dmg) {
    if (!skillsEnabled || !s.shield?.left) return dmg
    const used = Math.min(s.shield.v, dmg)
    s.shield.v -= used
    if (!s.shield.v) s.shield.left = 0
    return dmg - used
  }
  const heartPower = s => skillsEnabled && s.sect && s.heart === HEARTS[school(s)].id ? (heartLayer(s)+2)/300 : 0
  const heartAttack = s => ['jingang','danding','xuantian'].includes(s.sect) ? 0 : heartPower(s)
  const guard = s => sharedPower(s,'heartHill') || (s.sect === 'jingang' ? heartPower(s) : 0)
  const pctText = v => +(v*100).toFixed(3)+'%'
  function heartInfo(s) {
    const h = HEARTS.find(h => h.id === s.heart) || HEARTS[9]
    if (artIds.has(h.id)) return h.name+'：'+h.desc+pctText(sharedPower(s,h.id))+'。'
    if (!h.sect) return '周天：交戰時自然回靈增加'+pctText(skillsEnabled ? cycleRate(s) : 0)+'，每10秒結算一次。'
    return h.name+'：'+({jingang:'受傷減少',danding:'治療提升',xuantian:'回靈與雷盾提升'}[s.sect] || '攻擊傷害提升')+pctText(heartPower(s))+'。'
  }

  const gains = { qyYue:1, xtWang:1, jgKou:1, xsSi:1, ymDeng:1, ysChao:1, wbLv:1, qyJian:1, qyGang:2, xtLei:1, xtTuna:2, xtSanhua:5, jgShen:3, jgBu:5,
    xsYing:1, xsKuang:1, ymZhua:1, ymShi:3, ymYu:1, ysHou:1, wbBiao:1, wbBao:5 }
  const triggers = ['qyJian','xtLei','ymZhua']
  const secretIgnite = .03
  const spends = { qyCun:.05, xtXian:.08, jgLian:.05, xsYu:.06, ymQiao:.08, ysYi:.06, wbJing:.06, qyWanjian:T.sword, qyFeixian:T.sword, jgQuan:T.fist, jgZhang:T.palm, xsHai:T.blood, ymLun:T.soul, flame:T.cycle, thunder:T.cycle, gyHong:T.cycle, gyHu:T.cycle }
  const cycleBuilder = k => k?.grade === 'shared' && k.type === 'attack' && !spends[k.id]
  const belongs = (s,k) => k && (k.grade === 'shared'
    ? !s.sect && k.type === 'attack'
    : (k.sect || '') === (s.sect || ''))
  function withPractice(s, st, fn) {
    const { res, shield, t } = s
    try {
      s.res = st.res ?? { key: '', n: 0 }
      s.shield = st.shield ?? { v: 0, left: 0 }
      return fn(s)
    } finally {
      const practiceRes = s.res, practiceShield = s.shield
      s.res = res
      s.shield = shield
      if (shield?.left && s.t > t) {
        shield.left = Math.max(0, shield.left - (s.t - t) / 1000)
        if (!shield.left) shield.v = 0
      }
      st.res = practiceRes
      st.shield = practiceShield
    }
  }

  function onCastHit(s,id,{effective,inCombat,practice} = {}) {
    const k = skillById(id)
    if (!skillsEnabled || !k || !usableSkills(s).includes(k)) return gainMastery(s,id,0)
    const attack = k.effects.some(e => e.t === 'dmg')
    const active = attack ? effective : inCombat
    if (active && belongs(s,k)) {
      const r = resourceOf(s)
      if (r.where === 'self') {
        if (s.res?.key !== r.key) resetResource(s)
        let add = gains[id] || 0
        if (!s.sect && (k.grade === 'basic' || cycleBuilder(k))) {
          add = s.res.last && s.res.last !== id ? 1 : 0
          s.res.last = id
        }
        s.res.n = Math.min(r.max,r.n+add)
        if (triggers.includes(id) && s.res.n === r.max) s.res.n = id === 'qyJian' && complete(s) ? 1 : 0
      }
    }
    return gainMastery(s,id,!practice && active && effective ? Math.max(3,k.cooldown) : 0)
  }

  const hasScaling = id => spends[id] || triggers.includes(id) ||
    ['xtZhao','ddHuo','ddHui','ddHuan','ddZhen','jgShen','xsGui','wdYan','wdXin','wdBu','ysYu','ysBen','wbHu','wbCai'].includes(id)
  function resourceFx(s,k,ctx = {}, before = s.hp) {
    if (!skillsEnabled) return { scale:1, fx:null }
    const id = k.id, b = enhance(s,id), own = belongs(s,k)
    if (id === 'gyShi') addShield(s,.05*(b > 1 ? 1.05 : 1),T.sec)
    if (id === 'ymDeng') addShield(s,.05*(b > 1 ? 1.05 : 1),T.sec)
    if (k.grade !== 'secret' && k.grade !== 'shared' && b > 1 && (!own || !hasScaling(id))) addShield(s,T.shield,T.sec)
    if (!own) return { scale:1, fx:null }
    const { n } = resourceOf(s), full = complete(s), fx = {}
    const extra = (kind,name,mult,targets=1,aoe=0) => {
      if (!fx.extra) fx.extra = []
      fx.extra.push({kind,name,mult:mult*b,targets,aoe})
    }
    let scale = 1
    // 轉成主招倍率，讓每點資源追加固定的基礎傷害，避免再乘招式倍率。
    if (n && spends[id]) {
      const used = id === 'jgQuan' ? 1 : n
      scale += used*spends[id]*b/k.effects.find(e => e.t === 'dmg').mult
      s.res.n = !s.sect && full ? 1 : n-used
    }
    if (s.sect === 'xuesha' && full && before < maxHp(s)*T.low) scale *= 1+T.rage
    if (n >= 4) {
      if (id === 'qyJian') extra('sword','劍氣',T.slash)
      if (id === 'xtLei') extra('thunder','天雷',T.lightning,full ? 3 : 1,full ? 2.5 : 0)
      if (id === 'ymZhua') fx.summon = { name:'鬼將', mult:T.ghost*b, sec:T.duration+(full ? T.extend : 0) }
    }
    if (id === 'xtZhao') addShield(s,n*T.ward*b*(1+heartPower(s)),T.sec)
    if (id === 'ddHui') addShield(s,T.shield,T.sec)
    if (id === 'ddHuan' || id === 'wdBu') {
      const kind = id === 'ddHuan' ? 'burn' : 'poison'
      fx.pulseDot = {kind,add:1,max:5,sec:T.dotSec,mult:T[kind]*b}
    }
    if (id === 'ddHuo' || id === 'wdYan' || id === 'wdZhen') {
      const kind = id === 'ddHuo' ? 'burn' : 'poison'
      fx.dot = {kind,add:1,max:5,sec:T.dotSec,mult:T[kind]*b}
      if (kind === 'poison') {
        if (id === 'wdYan' && s.buffs.venomReady) { fx.dot.add += 2; delete s.buffs.venomReady }
        if (count(ctx.foe?.poison) === 5) {
          extra('poison','毒發',T.outbreak,8,k.aoe)
          if (full) fx.spread = true
        }
      }
    }
    if (id === 'ddZhen') fx.burst = {kind:'burn',mult:T.ignite*b,keep:full ? 1 : 0}
    if (id === 'ddXian') fx.burst = {kind:'burn',mult:secretIgnite*b,keep:0}
    if (id === 'wdXin' || id === 'wdShe') fx.burst = {kind:'poison',mult:T.venom*b,keep:0}
    if (id === 'wdGu') addBuff(s,'venomReady',1,k.effects[0].sec)
    if (id === 'wdBu') addBuff(s,'venomGuard',T.resist*b,k.effects[0].sec)
    if (id === 'ysLong') addBuff(s,'beastFree',1,k.effects[0].sec)
    if (n && (id === 'ysYu' || id === 'ysBen')) {
      for (let i=0;i<(full ? 2 : 1);i++) extra('combo',activePet(s) ? '靈寵合擊' : '獸魂合擊',n*T.combo,id==='ysBen' ? k.shape.max : 1,id==='ysBen' ? 2.5 : 0)
      if (!s.buffs.beastFree) s.res.n = 0
    }
    if (n && (id === 'wbHu' || id === 'wbCai')) {
      extra('formation',id === 'wbHu' ? '符陣' : '符籙引爆',n*T.formation,8,2.5)
      if (id === 'wbHu') {
        addShield(s,n*T.talisman*b,T.sec)
        if (full) fx.slow = {pct:T.slow,sec:T.slowSec}
      }
      s.res.n = 0
    }
    if (id === 'xsKuang' && ctx.offer === true && ctx.inCombat && s.hp >= maxHp(s)*T.minimum) {
      s.hp -= Math.round(s.hp*T.offer)
      s.res = {key:'blood',n:5}
    }
    if (id === 'ddHui' && count(ctx.foe?.burn)) fx.consume = 'burn'
    if (id === 'xsGui' && n) s.res.n = 0
    return { scale, fx:Object.keys(fx).length ? fx : null }
  }

  function castSupport(s,id,ctx = {}) {
    const k = skillById(id)
    if (!k || k.effects.some(e => e.t === 'dmg')) fail('這不是輔助功法')
    const c = castCore(s,id,ctx)
    return {notes:c.notes,fx:skillsEnabled ? {...c.fx,...spatialFx(c)} : c.fx}
  }

  function skillText(s,id) {
    const k = skillById(id)
    if (!k) return ''
    const l = skillsEnabled ? skillLayer(s,id) : 1
    const b = enhance(s,id), i = school(s), full = complete(s)
    const rate = x => +(x*b).toFixed(4)+'倍'
    const details = {
      qyJian:'滿時斬出'+rate(T.slash), xtLei:'滿時天雷'+rate(T.lightning),
      xtZhao:'每珠護盾'+pctText(T.ward*b*(1+heartPower(s)))+'，持續5秒',
      ddHuo:'灼燒+1，8秒內每層每秒'+rate(T.burn), ddHui:'收目標全部灼燒，每層治療提升'+pctText(T.collect*b),
      ddHuan:'溢補的'+pctText(T.overflow*b)+'轉為5秒護盾', ddZhen:'引爆灼燒，每層'+rate(T.ignite),
      jgShen:'受擊耗1反擊'+rate(T.counter), jgBu:'受擊耗1反擊'+ +(T.counter*enhance(s,'jgShen')).toFixed(4)+'倍',
      xsKuang:'氣血至少20%可獻目前氣血8%集滿', xsGui:'耗盡，每點回復最大氣血'+pctText(T.restore*b),
      wdYan:'中毒+1，8秒內每層每秒'+rate(T.poison)+'，滿層再中毒發'+rate(T.outbreak),
      wdGu:skillsEnabled ? '下次腐螢毒瘴多2層' : '下次毒煙多2層', wdXin:'引爆中毒，每層'+rate(T.venom), wdBu:'中毒者傷害降低'+pctText(T.resist*b),
      ymZhua:'滿時召鬼將'+(T.duration+(full ? T.extend : 0))+'秒，每秒'+rate(T.ghost),
      ysYu:'耗盡合擊，每點'+rate(T.combo), ysBen:'耗盡範圍合擊，每點'+rate(T.combo),
      ysLong:'增益期間合擊不消耗默契', wbHu:'耗盡，每點護盾'+pctText(T.talisman*b)+'及符陣'+rate(T.formation),
      wbCai:'耗盡引爆，每點'+rate(T.formation)
    }
    const own = belongs(s,k), scaled = own && hasScaling(id)
    if (gmSkills(s) && k.sect && !own) return spatialText(s,id)+'跨宗施展，無宗門資源效果。'
    const finalText = finale[i] + (!skillsEnabled ? '' : i === 3 ? '，塔中首領與秘境守衛不受定身' : i === 8 ? '，對塔中首領與秘境守衛減速減半' : '')
    const parts = []
    if (k.grade === 'secret') {
      const res = RESOURCES.find(r => r.sect === k.sect)
      if (!own) parts.push('非本宗，已封存')
      if (gains[id]) parts.push(res.name+'+1'+(['qyYue','xtWang'].includes(id) ? '，滿時停在上限，不觸發追擊' : ''))
      if (spends[id]) parts.push('耗盡'+res.name+'，每點追加基礎傷害'+rate(spends[id]))
      if (id === 'ddWu') parts.push('溢補一半轉為5秒護盾，上限氣血5%')
      if (id === 'ymDeng') parts.push('氣血護盾'+pctText(l >= 7 ? .0525 : .05)+'持續5秒')
      if (id === 'wdZhen') parts.push(details.wdYan)
      if (id === 'ddXian') parts.push('引爆灼燒，每層'+rate(secretIgnite)+'，不留層數')
      if (id === 'wdShe') parts.push(details.wdXin+'，不留層數')
      parts.push('四層耗靈減10%',k.req === 1 ? '七層主效果提升5%' : '七層追加傷害提升20%')
      return spatialText(s,id)+parts.join('，')+'。'+secretFrom(k)+'。'
    }
    if (k.grade === 'shared') {
      if (id === 'gyShi') parts.push('氣血護盾'+pctText(l >= 7 ? .0525 : .05)+'持續5秒')
      if (scaled) parts.push('耗盡相生，每點追加基礎傷害'+rate(spends[id]))
      if (!s.sect && cycleBuilder(k)) parts.push('換用不同功法相生+1')
      parts.push('四層耗靈減10%',scaled ? '七層相生效果提升20%' : '七層主效果提升5%')
      if (sectSharedAttack(s,k)) parts.push('宗門弟子施展威力為75%')
      return spatialText(s,id)+parts.join('，')+'。'
    }
    if (!own) parts.push(k.sect ? '非本宗，已封存' : '入宗後不累積相生')
    else {
      if (!s.sect) parts.push(skillsEnabled ? '換用不同功法相生+1' : '換用不同基礎功法相生+1')
      if (gains[id]) parts.push(RESOURCES[i].name+(skillsEnabled && gains[id]===5 ? '集滿' : '+'+gains[id]))
      if (spends[id]) parts.push((id === 'jgQuan' ? '耗1' : '耗盡')+(skillsEnabled ? RESOURCES[i].name : '')+'，每點追加基礎傷害'+rate(spends[id]))
      if (details[id]) parts.push(details[id])
      if (full && id !== 'ymZhua') parts.push('十層特效：'+finalText)
    }
    if (!scaled && l >= 7) parts.push('附3%氣血護盾5秒')
    const next = l < 4 ? '第4層靈力消耗減10%' : l < 7 ? '第7層'+(scaled ? '資源效果提升20%' : '附3%氣血護盾5秒')
      : l < 10 ? '第10層'+(id === entry[i] ? finalText : '達到滿層，宗門特效由'+skillById(entry[i]).name+'解鎖') : '已滿層'
    return (skillsEnabled ? spatialText(s,id) : '')+parts.join('，')+'。'+next+'。'
  }

  function castCore(s, skillId, ctx = {}) {
    const before = s.hp
    const base = skillById(skillId)
    if (!base || !usableSkills(s).includes(base)) fail('目前無法施展這個功法')
    const k = { ...base, ...skillStats(s, skillId) }
    if (!skillReqOk(s,k)) fail(`「${k.name}」需達到${REALMS[k.req]}期方能施展。`)
    if ((s.cooldowns[k.id] || 0) > 0) fail(`「${k.name}」冷卻中。`)
    if (s.mp < k.cost) fail('靈力不足。')
    s.mp -= k.cost
    s.cooldowns[k.id] = k.cooldown
    const notes = []
    for (const ef of k.effects) {
      if (ef.t === 'heal') {
        const b = enhance(s,k.id), hp = maxHp(s)
        const collect = skillsEnabled && k.id === 'ddHui' ? count(ctx.foe?.burn)*T.collect*b : 0
        const restore = skillsEnabled && k.id === 'xsGui' && belongs(s,k) ? resourceOf(s).n*T.restore*b : 0
        const v = Math.round(hp * (ef.pct*(1+collect) * (1 + statBonus(s, 'soul')) + restore) * (1+sharedPower(s,'heartSpring')+(s.sect === 'danding' ? heartPower(s) : 0)))
        if (k.id === 'ddWu') addShield(s,Math.min(.05,(s.hp+v-hp)/hp*.5),5)
        if (k.id === 'ddHuan') addShield(s,(s.hp+v-hp)/hp*T.overflow*b,T.sec)
        s.hp = Math.min(hp,s.hp+v)
        notes.push(`氣血 +${v}`)
      }
      else if (ef.t === 'mp') { const v = Math.round(maxMp(s) * ef.pct * (1+(s.sect === 'xuantian' ? heartPower(s) : 0))); s.mp = Math.min(maxMp(s), s.mp + v); notes.push(`靈力 +${v}`) }
      else if (ef.t === 'buff') { addBuff(s, ef.stat, ef.value, ef.sec); notes.push(`${BUFF_LABELS[ef.stat]} +${Math.round(ef.value * 100)}%，${ef.sec} 息`) }
    }
    return { ...resourceFx(s,k,ctx,before), ...spatialFx(k), skill: k, dmgFx: k.effects.find((e) => e.t === 'dmg') || null, notes }
  }
  const skillById = (id) => SKILLS.find((x) => x.id === id) || null

  /* ---------- 宗門任務進度 ---------- */
  const STORY = [
    { id: 'main-1-01', name: '初識仙途', giver: 'character', turnIn: 'character', goal: { type: 'visitPanel', panel: 'character', qty: 1 }, reward: { stones: 100, items: { qi: 3 } } },
    { id: 'main-1-02', name: '初探落霞谷', giver: 'realm', turnIn: 'realm', goal: { type: 'enter', map: 'luoxiagu', qty: 1 }, reward: { items: { hpPill: 3 } } },
    { id: 'main-1-03', name: '平息狼群', giver: 'realm', turnIn: 'realm', goal: { type: 'kill', monster: 'wolf', map: 'luoxiagu', qty: 5 }, reward: { stones: 100 } },
    { id: 'main-1-04', name: '初次突破', giver: 'character', turnIn: 'character', goal: { type: 'breakthrough', qty: 1 }, reward: { items: { ironSword: 1 } } },
    { id: 'main-1-05', name: '備齊補給', giver: 'market', turnIn: 'market', goal: { type: 'buy', qty: 1 }, reward: { xp: 80, stones: 100 } },
    { id: 'main-1-06', name: '初試功法', giver: 'techniques', turnIn: 'techniques', goal: { type: 'skillHit', qty: 3 }, reward: { xp: 80, items: { bigQi: 2 } } },
    { id: 'main-1-07', name: '夜蝠與野豬線索', giver: 'techniques', turnIn: 'world', goal: { type: 'kill', monster: 'bat', map: 'luoxiagu', qty: 6 }, reward: { xp: 120, stones: 100 } },
    { id: 'main-1-08', name: '擇師入宗', giver: 'sect', turnIn: 'sect', goal: { type: 'joinSect', qty: 1 }, reward: { xp: 100, contribution: 20 } },
    { id: 'main-1-09', name: '迷霧尋蹤', giver: 'boss', turnIn: 'boss', goal: { type: 'kill', monster: 'toad', map: 'miwu', qty: 5 }, reward: { xp: 150, stones: 150, items: { hideRobe: 1 } } },
    { id: 'main-1-10', name: '整裝小憩', giver: 'boss', turnIn: 'pets', goal: { type: 'visitPanel', panel: 'pets', qty: 1 }, reward: { xp: 80, items: { commonFeed: 10 } } },
    { id: 'main-1-11', name: '初戰試煉塔', giver: 'boss', turnIn: 'boss', goal: { type: 'towerClear', floor: 1, qty: 1 }, reward: { xp: 200, stones: 300, items: { ironCrown: 1 } } },
    { id: 'main-1-12', name: '安身立命', giver: 'boss', turnIn: 'cave', goal: { type: 'visitPanel', panel: 'cave', qty: 1 }, reward: { cave: true, caveAlt: 3000 } },
  ]
  const STORY_NPCS = {
    cave: '洞府管事',
    character: '修煉導師', realm: '秘境引路人', market: '交易所掌櫃', techniques: '藏經閣執事',
    world: '傳訊童子', sect: '宗門長老', boss: '鎮魔使', pets: '靈寵司',
  }
  const STORY_EVENTS = { visitPanel: 'visit', breakthrough: 'break', joinSect: 'sect', towerClear: 'tower' }

  function storyEvent(s, ev, out) {
    const st = s.story
    if (!st || !st.on) return false
    const q = STORY[st.i]
    if (!q || st.n >= q.goal.qty) return false
    const g = q.goal
    if (ev.t !== (STORY_EVENTS[g.type] || g.type)) return false
    // 擊殺事件只帶妖獸編號，目標地圖供介面引導。
    if (ev.t === 'kill' && ev.monster !== g.monster) return false
    if (ev.t === 'enter' && ev.map !== g.map) return false
    if (ev.t === 'visit' && ev.panel !== g.panel) return false
    if (ev.t === 'tower' && ev.floor !== g.floor) return false
    st.n++
    if (st.n === g.qty) log(out, '主線「' + q.name + '」已達成，回去找' + STORY_NPCS[q.turnIn] + '回報吧。', 'gold')
    return true
  }

  function progressKillQuests(s, monsterId, out) {
    storyEvent(s, { t: 'kill', monster: monsterId }, out)
    for (const qid of Object.keys(s.quests)) {
      const q = findQuest(s, qid)
      if (!q || q.monster !== monsterId || s.quests[qid] >= q.qty) continue
      s.quests[qid]++
      if (s.quests[qid] >= q.qty) log(out, `宗門任務「${q.name}」已達成，回宗門交付吧。`, 'gold')
    }
  }

  /* ---------- 時間流逝：每一息（秒）的自然變化，伺服器依真實時間補算 ---------- */
  function tickSecond(s, out) {
    if (skillsEnabled && s.shield?.left && --s.shield.left <= 0) s.shield.v = 0
    if (s.secluded) s.secluded = false   // 【停用修煉】閉關已停用
    s.acc = s.acc || { hp: 0, mp: 0 }
    s.acc.mp += naturalMp(s)
    s.acc.hp += (1 + sectBonus(s, 'hpRegen')) * hpRatio(s) * REGEN_SCALE
    const gMp = Math.floor(s.acc.mp), gHp = Math.floor(s.acc.hp)
    s.acc.mp -= gMp; s.acc.hp -= gHp
    s.mp = Math.min(maxMp(s), s.mp + gMp)
    s.hp = Math.min(maxHp(s), s.hp + gHp)
    for (const k of Object.keys(s.cooldowns)) { if (s.cooldowns[k] > 1) s.cooldowns[k]--; else delete s.cooldowns[k] }
    for (const [k, b] of Object.entries(s.buffs)) if (--b.left <= 0) { delete s.buffs[k]; log(out, `${BUFF_LABELS[k] || k}增益的效力消散了。`) }
    if (!s.debuffs || typeof s.debuffs !== 'object') s.debuffs = {}
    for (const [k, b] of Object.entries(s.debuffs)) if (--b.left <= 0) { delete s.debuffs[k]; log(out, `${BUFF_LABELS[k] || k}減益已經解除。`, 'success') }
    if (s.secluded) {
      const req = required(s)
      if (s.xp >= req) { s.secluded = false; log(out, '修為已至圓滿，你緩緩出關，準備衝擊瓶頸。', 'gold') }
      else if (!s.gm && s.stones < secludeCost(s)) { s.secluded = false; log(out, '靈石耗盡，無以維持洞府靈陣，你被迫出關。', 'danger') }
      else {
        s.xp = Math.min(req, s.xp + casualXp(s, req * 0.03 / xpSlow(s) * (1 + cultivateBonus(s))))
        if (!s.gm) s.stones -= secludeCost(s)
      }
    }
  }
  function fillGM(s) {
    if (!s.gm) return
    for (const id of Object.keys(ITEMS)) if (!ITEMS[id].quality) s.inventory[id] = 99999
    // GM 不論身在哪個宗門，宗門貢獻永遠滿值（換宗門歸 0 後下次結算也會補回）
    s.contribution = 999999
  }
  // 補算到 now：每過一整秒跑一次 tickSecond；太久沒動作最多補 OFFLINE_TICK_CAP 息
  function autoTools(s, out) {
    for (const { id, kind, dur } of Object.values(TOOLS)) {
      const bag = s.tools[kind]
      if (have(s, id) < 1 || (id in bag && bag[id] !== 0)) continue
      consumeItem(s, id)
      bag[id] = dur
      log(out, ITEMS[id].name + '已自動放入工具袋。', 'success')
    }
  }

  // 回傳這次有自動出爐的煉製設施（給 caveClaim 判斷是否剛收過）
  function advance(s, now, out) {
    caveSettle(s, now, out)   // 【洞府】閉關照真實時間結算（離線也算）
    // 煉製不放進 caveSettle：前端畫面會自行呼叫 caveSettle 預估閉關進度，出爐有隨機結果，只能由 advance 結算
    const caveDone = caveCraftSettle(s, now, out)
    if (!s.t) s.t = now
    let n = Math.floor((now - s.t) / 1000)
    if (n > 0) {
      s.t += n * 1000
      n = Math.min(n, OFFLINE_TICK_CAP)
      for (let i = 0; i < n; i++) tickSecond(s, out)
    }
    fillGM(s)
    autoTools(s, out)
    advExpire(s, now)   // 【奇遇】過期未選擇的奇遇視同放棄
    // 【善惡】配戴的善惡稱號若已不符合（例如善惡值被改動）就卸下
    if (s.title && KARMA_TITLES.some((t) => t.title === s.title) && !karmaTitlesOf(clampKarma(s.karma)).includes(s.title)) { log(out, `稱號「${s.title}」已不符合目前善惡，已卸下。`, 'danger'); s.title = '' }
    return caveDone
  }

  /* ---------- 宗門爭鋒（每週）：積分規則與冠軍加成 ---------- */
  // 積分與結算由伺服器處理，這裡只放共用設定與冠軍加成的計算
  const SECT_WAR = {
    maps: 3,                 // 每週爭奪地圖數
    rings: [2, 5],           // 爭奪地圖從第 2～5 圈的野外地圖中挑
    killPts: 'ring',         // 在爭奪地圖擊殺一隻妖獸 = 該圖圈數 分（文件說明用）
    towerPts: 10,            // 本週第一次擊敗試煉塔第 N 層 BOSS = 10×N 分（每層每週一次）
    bossPts: 30,             // 魔蛟被擊殺時，傷害 ≥1% 的參與者各 30 分
    winExp: 0.05,            // 冠軍宗門全員下週打怪修為 +5%
    winDays: 7,              // 冠軍加成持續天數
    memberContribution: 100, // 個人本週 ≥ memberMin 分的成員結算時獲得的宗門貢獻
    memberMin: 50,
    // 個人積分前 10 名獎勵
    topRewards: [{ stones: 3000, jade: 5 }, { stones: 2000, jade: 3 }, { stones: 2000, jade: 3 }]
      .concat(Array.from({ length: 7 }, () => ({ stones: 1000, jade: 1 }))),
  }
  // 清理存檔中的冠軍紀錄：until 必須是數字、sect 必須是存在的宗門，否則為 null
  function cleanSectWin(w) {
    if (!w || typeof w !== 'object' || Array.isArray(w)) return null
    if (typeof w.until !== 'number' || !isFinite(w.until)) return null
    if (!SECTS.some((x) => x.id === w.sect)) return null
    return { until: w.until, sect: w.sect }
  }
  // 冠軍加成剩餘毫秒數；無效（沒有紀錄、過期、換了宗門）時回傳 0
  function sectWarLeft(s) {
    const w = s && s.sectWin
    if (!w || !s.sect || s.sect !== w.sect) return 0
    return Math.max(0, w.until - (s.t || Date.now()))
  }
  // 冠軍宗門成員的打怪修為加成
  function sectWarExp(s) { return sectWarLeft(s) > 0 ? SECT_WAR.winExp : 0 }
  // 角色頁、宗門頁顯示用文字；無效時回傳空字串
  function sectWarText(s) {
    const left = sectWarLeft(s)
    if (!(left > 0)) return ''
    const h = Math.ceil(left / 3600000), d = Math.floor(h / 24)
    return '宗門爭鋒冠軍：打怪修為 +' + Math.round(SECT_WAR.winExp * 100) + '%（剩 ' + d + ' 天 ' + (h % 24) + ' 小時）'
  }

  /* =====================================================================
   * 【奇遇】野外打怪、採集、走動時小機率觸發劇情事件，玩家選擇後由伺服器擲出結果
   *   伺服器：擊殺／採集完成時呼叫 advRoll(s, 'kill'|'gather', 圈數)；每走滿 ADV.walkTiles 格呼叫 advRoll(s, 'walk', 圈數)
   *           回傳非 null 代表觸發，s.adv.pending 已設定，前端用 publicSave 的 adv.pending 顯示視窗
   *   前端：送出動作 advChoose { choice: 選項索引 } 或 advDismiss
   * ===================================================================== */
  const ADV = { killChance: 0.015, gatherChance: 0.02, walkTiles: 300, walkChance: 0.05, dailyMax: 5, expireMs: 60000 }
  const ADV_SRC_CHANCE = { kill: 'killChance', gather: 'gatherChance', walk: 'walkChance' }
  const KARMA_MIN = -1000, KARMA_MAX = 1000
  // 善惡稱號：min 表示善惡值 ≥ min 才符合；max 表示 ≤ max 才符合
  const KARMA_TITLES = [
    { title: '俠義之士', min: 100 },
    { title: '仁心濟世', min: 300 },
    { title: '魔道中人', max: -100 },
    { title: '血手修羅', max: -300 },
  ]
  const clampKarma = (k) => Math.min(KARMA_MAX, Math.max(KARMA_MIN, Math.round(Number(k) || 0)))
  const karmaTitlesOf = (k) => KARMA_TITLES.filter((t) => (t.min != null && k >= t.min) || (t.max != null && k <= t.max)).map((t) => t.title)
  // 可配戴的全部稱號：圖鑑稱號＋善惡稱號
  function titlesOf(s) { return codexTitles(s).concat(karmaTitlesOf(clampKarma(s.karma))) }
  // 善惡值簡短文字，例如「正道 +120」「中立 0」「魔道 -150」
  function karmaText(karma) {
    const k = clampKarma(karma)
    return (k >= 100 ? '正道' : k <= -100 ? '魔道' : '中立') + ' ' + (k > 0 ? '+' : '') + k
  }
  // 變動善惡值；若目前配戴的稱號因此不再符合就卸下
  function karmaAdd(s, v, out) {
    s.karma = clampKarma(clampKarma(s.karma) + v)
    if (s.title && !titlesOf(s).includes(s.title)) { log(out, `善惡已變，稱號「${s.title}」不再相符，已卸下。`, 'danger'); s.title = '' }
  }

  // 台灣時間（UTC+8）的日期字串 YYYY-MM-DD
  const advDay = (now) => new Date(now + 8 * 3600000).toISOString().slice(0, 10)
  // 靈石依圈數放大的倍率：第 1 圈 ×1，每多一圈 +0.75（第 7 圈 ×5.5）
  const advRingMul = (ring) => 1 + (ring - 1) * 0.75
  // 事件資料中的道具代稱：依觸發時的圈數換成該圈的道具 id（通用事件就不必為每一圈各寫一份）
  const ringNode = (ring, kind) => Object.keys(LIFE_NODES).find((id) => LIFE_NODES[id].ring === ring && LIFE_NODES[id].kind === kind)
  const ADV_TOKENS = {
    '@herb': (r) => ringNode(r, 'herb'),                       // 該圈草藥（靈草、朱果、火蓮、雪蓮、雷心草、赤陽參、九葉仙芝）
    '@ore': (r) => ringNode(r, 'mine'),                        // 該圈礦石
    '@wood': (r) => treeOf(r),                                 // 該圈木材
    '@skin': (r) => corpseOf(r),                               // 該圈獸皮
    '@rare': (r) => LIFE_NODES[ringNode(r, 'herb')].rare[0].item,   // 該圈稀有材料（靈玉、離火晶、星辰鐵、九天玄金）
    '@heal': (r) => (r <= 2 ? 'hpPill' : r <= 4 ? 'huichun' : 'bigHpPill'),   // 療傷丹藥
    '@mana': (r) => (r <= 2 ? 'qi' : 'bigQi'),                // 回氣丹藥
    '@xp': (r) => (r <= 3 ? 'foundation' : 'xisui'),           // 修為丹藥
  }
  const advItemId = (tok, ring) => (ADV_TOKENS[tok] ? ADV_TOKENS[tok](ring) : tok)
  // 普通／精良材料的數量依圈數放大（每多一圈 +25%）；稀有以上材料、丹藥維持原數量
  const advItemQty = (id, n, ring) => {
    const d = ITEMS[id]
    return d.type === 'material' && ['普通', '精良'].includes(d.rarity) ? Math.max(1, Math.round(n * (1 + (ring - 1) * 0.25))) : n
  }

  /* 事件資料（之後擴充直接往陣列後面加即可）
   *   id      英文識別碼，不可重複
   *   ring    [最低圈, 最高圈]；[0, 0] 表示任意圈
   *   src     觸發來源：kill 打怪／gather 採集（含伐木、剝皮）／walk 走動
   *   choices 2～3 個選項：{ label, cost?: { stones?, item?: { id, n } }, outcomes: [{ p, text, reward }] }
   *   reward  { stones?（基準值，套圈數倍率）, items?: { id 或 @代稱: 基準數量 }, jade?, xpPct?（0.01～0.05）, karma?,
   *             hpPct?（負數扣血，最低留 1）, stoneLossPct?（最多 0.1，且上限 200×圈數）, buff?: { stat, value, sec }（負值為減益） }
   *   道具 id 可用上面 ADV_TOKENS 的代稱，會自動換成觸發圈數對應的道具 */
  const ADV_EVENTS = [
    // ───────── 通用（任意圈） ─────────
    { id: 'spring', ring: [0, 0], src: ['gather', 'walk'], title: '山中靈泉',
      text: '撥開一叢老藤，眼前竟是一汪清澈靈泉，泉面氤氳白霧，靈氣濃得幾乎化不開。只是泉底隱隱泛著一絲寒光，不知是福是禍。',
      choices: [
        { label: '掬水而飲', outcomes: [
          { p: 70, text: '泉水入喉化作暖流，遊走四肢百骸，傷勢盡復，修為也隨之精進一分。', reward: { hpPct: 0.3, xpPct: 0.02 } },
          { p: 30, text: '泉水陰寒刺骨，寒氣竄入經脈，你運功許久才勉強壓下，手腳仍有些發僵。', reward: { buff: { stat: 'atk', value: -0.1, sec: 300 } } },
        ] },
        { label: '裝一壺帶走', outcomes: [
          { p: 80, text: '你以玉壺盛滿泉水，回頭以秘法凝煉，竟得了幾枚回氣丹藥。', reward: { items: { '@mana': 2 } } },
          { p: 20, text: '玉壺剛觸及泉面，靈泉便如活物般縮回地底，只留下滿地濕潤的苔痕。', reward: {} },
        ] },
      ] },
    { id: 'injured', ring: [0, 0], src: ['kill', 'gather', 'walk'], title: '負傷散修',
      text: '路旁倒著一名渾身浴血的散修，胸前一道爪痕深可見骨，手中卻仍死死攥著一只儲物袋。他抬眼望向你，氣若游絲地吐出兩個字：「救我……」',
      choices: [
        { label: '贈丹相救', cost: { item: { id: '@heal', n: 1 } }, outcomes: [
          { p: 86, text: '丹藥下肚，散修面色漸復紅潤。他抱拳道謝，硬是塞給你一袋靈石作為謝禮。', reward: { stones: 80, karma: 15 } },
          { p: 7, text: '散修感激涕零，自懷中取出一頁泛黃殘卷：「此物於我無用，恩公收下吧。」', reward: { items: { canye: 1 }, karma: 15 } },
          { p: 7, text: '散修服丹後長嘆一聲，取出一枚仙玉相贈：「這是我最後的家當了，請收下。」', reward: { jade: 2, karma: 15 } },
        ] },
        { label: '奪其儲物袋', outcomes: [
          { p: 75, text: '你一把扯過儲物袋揚長而去，身後傳來散修絕望的咒罵，袋中靈石倒是不少。', reward: { stones: 150, karma: -20 } },
          { p: 25, text: '散修迴光返照，拚死拍出一掌，你雖奪得儲物袋，胸口卻挨了結結實實一記。', reward: { stones: 100, hpPct: -0.2, karma: -20 } },
        ] },
        { label: '轉身離去', outcomes: [
          { p: 100, text: '修仙路上生死各安天命，你收回目光，頭也不回地走入林間深處。', reward: {} },
        ] },
      ] },
    { id: 'peddler', ring: [0, 0], src: ['walk'], title: '神秘貨郎',
      text: '荒郊野嶺間，一名挑著擔子的貨郎笑咪咪地攔住你：「道友留步，小老兒這錦囊包羅萬象，只賣有緣人，一袋只收些許靈石，可要試試手氣？」',
      choices: [
        { label: '買一個錦囊', cost: { stones: 100 }, outcomes: [
          { p: 58, text: '拆開錦囊，裡頭竟是滿滿一袋靈石，比付出去的還多上不少，你不禁莞爾。', reward: { stones: 170 } },
          { p: 30, text: '錦囊中躺著一枚丹藥，藥香撲鼻，正是修士夢寐以求的增益修為之物。', reward: { items: { '@xp': 1 } } },
          { p: 7, text: '錦囊沉甸甸的，打開一看，竟是幾枚晶瑩剔透的仙玉！貨郎早已不見蹤影。', reward: { jade: 3 } },
          { p: 5, text: '錦囊中只有一頁殘破書頁，字跡古拙玄奧，似是某部上古功法的隻言片語。', reward: { items: { canye: 1 } } },
        ] },
        { label: '婉言謝絕', outcomes: [
          { p: 100, text: '貨郎也不惱，哈哈一笑挑起擔子，轉眼便消失在山道盡頭的霧氣之中。', reward: {} },
        ] },
      ] },
    { id: 'oldArray', ring: [0, 0], src: ['walk'], title: '古陣殘跡',
      text: '腳下土地忽然亮起一道道殘缺陣紋，似是某位前輩布下的護寶陣法，歷經歲月早已殘破。陣眼處隱約可見一抹寶光，誘人卻也凶險。',
      choices: [
        { label: '嘗試破陣', outcomes: [
          { p: 50, text: '你沿著陣紋縫隙一路推演，終於撬開陣眼，取出前輩遺下的一袋靈石。', reward: { stones: 130 } },
          { p: 35, text: '陣法殘力驟然反噬，數道光刃擦身而過，你狼狽退出陣外，衣衫盡裂。', reward: { hpPct: -0.25 } },
          { p: 8, text: '陣眼深處埋著一枚古舊玉簡，玉面裂痕斑斑，卻仍透出淡淡靈光。', reward: { items: { jadeSlip: 1 } } },
          { p: 7, text: '陣破之時寶光沖天，陣眼裡竟靜靜躺著兩枚溫潤的仙玉，你連忙收起。', reward: { jade: 2 } },
        ] },
        { label: '繞道而行', outcomes: [
          { p: 100, text: '來歷不明的陣法還是少碰為妙，你謹慎地繞開陣紋，繼續趕路。', reward: {} },
        ] },
      ] },
    { id: 'robber', ring: [0, 0], src: ['kill', 'walk'], title: '劫修攔路',
      text: '三道黑影自樹梢落下，將你團團圍住。為首的劫修把玩著飛刀冷笑：「此路是我開，識相的留下買路錢，否則休怪刀劍無眼！」',
      choices: [
        { label: '交出買路錢', outcomes: [
          { p: 100, text: '好漢不吃眼前虧，你丟出一袋靈石，劫修掂了掂分量，滿意地讓開去路。', reward: { stoneLossPct: 0.05 } },
        ] },
        { label: '拔劍迎戰', outcomes: [
          { p: 55, text: '你劍光如虹，三名劫修抵擋不住抱頭鼠竄，還丟下了搶來的贓物。', reward: { stones: 150, karma: 5 } },
          { p: 45, text: '劫修配合默契，你寡不敵眾，負傷突圍時儲物袋也被割破，靈石撒了一地。', reward: { hpPct: -0.3, stoneLossPct: 0.08 } },
        ] },
        { label: '施展遁術', outcomes: [
          { p: 60, text: '你掐訣一縱，化作一道流光遁出包圍，劫修們只能望塵興嘆。', reward: {} },
          { p: 40, text: '遁術雖成，卻被劫修一記鎖靈釘打中後背，靈力運轉滯澀了好一陣。', reward: { buff: { stat: 'atk', value: -0.1, sec: 300 } } },
        ] },
      ] },
    { id: 'fox', ring: [0, 0], src: ['gather', 'walk'], title: '受困靈狐',
      text: '一隻通體雪白的靈狐被獵妖夾夾住後腿，鮮血染紅了皮毛。牠見你走近，眼中滿是哀求，額間一點硃砂若隱若現，顯然已開了靈智。',
      choices: [
        { label: '解開獸夾放生', outcomes: [
          { p: 80, text: '靈狐一瘸一拐地跑遠，不久又叼著幾株靈藥回來放在你腳邊，這才鑽入山林。', reward: { items: { '@herb': 3 }, karma: 20 } },
          { p: 8, text: '靈狐繞著你轉了三圈，張口吐出兩枚晶瑩仙玉，似是答謝救命之恩。', reward: { jade: 2, karma: 20 } },
          { p: 12, text: '靈狐深深望了你一眼，轉身沒入密林。你心頭一暖，道心彷彿澄明了幾分。', reward: { karma: 20 } },
        ] },
        { label: '剝皮取丹', outcomes: [
          { p: 100, text: '你手起刀落取了狐丹與毛皮，林中忽起一陣陰風，似有無數雙眼睛在暗處注視。', reward: { items: { '@skin': 2, demonCore: 1 }, karma: -25 } },
        ] },
      ] },
    { id: 'chess', ring: [0, 0], src: ['walk'], title: '松下對弈',
      text: '古松下一位白髮老者獨自對著殘局，見你經過便招手笑道：「小友來得正好，陪老夫下完這一局如何？」棋盤上黑白交錯，隱含天地至理。',
      choices: [
        { label: '陪老者對弈', outcomes: [
          { p: 60, text: '一局終了，你雖落敗，卻在黑白攻守間領悟一絲天地妙理，修為悄然增長。', reward: { xpPct: 0.03 } },
          { p: 30, text: '老者棋力深不可測，你苦思良久仍一敗塗地，老者撫鬚大笑，飄然而去。', reward: {} },
          { p: 6, text: '老者見你棋風正直，自袖中取出一頁殘卷：「此物與你有緣，好生參悟。」', reward: { items: { canye: 1 } } },
          { p: 4, text: '終局竟是和棋，老者讚嘆不已，留下三枚仙玉後化作清風消散無蹤。', reward: { jade: 3 } },
        ] },
        { label: '拱手告辭', outcomes: [
          { p: 100, text: '你自認棋藝淺薄，拱手婉拒。回頭再望時，古松下早已空無一人。', reward: {} },
        ] },
      ] },
    { id: 'remains', ring: [0, 0], src: ['gather', 'walk'], title: '前人遺骸',
      text: '亂石堆中露出一具盤膝而坐的枯骨，衣袍早已朽爛，腰間儲物袋卻仍完好。看那姿勢，應是某位前輩坐化於此，身旁石壁刻著模糊字跡。',
      choices: [
        { label: '恭敬安葬', outcomes: [
          { p: 70, text: '你將前輩遺骨入土為安，墳前忽有微光一閃，石縫中露出一袋陳年靈石。', reward: { stones: 120, karma: 10 } },
          { p: 25, text: '安葬完畢，你在墓旁拾得前輩生前留下的丹瓶，瓶中丹藥藥效猶存。', reward: { items: { '@mana': 2 }, karma: 10 } },
          { p: 5, text: '石壁字跡在你立碑後忽然清晰，旁邊暗格中藏著一枚古舊玉簡。', reward: { items: { jadeSlip: 1 }, karma: 10 } },
        ] },
        { label: '搜刮遺物', outcomes: [
          { p: 60, text: '你翻遍枯骨上下，將儲物袋中的靈石盡數收入囊中，心中卻有些發毛。', reward: { stones: 200, karma: -10 } },
          { p: 40, text: '指尖剛觸及枯骨，一股屍毒便順著經脈竄上，你雖及時逼出，卻仍元氣大傷。', reward: { hpPct: -0.2, buff: { stat: 'def', value: -0.15, sec: 300 }, karma: -10 } },
        ] },
      ] },
    { id: 'beastCore', ring: [0, 0], src: ['kill'], title: '妖獸吐丹',
      text: '妖獸倒地之際喉頭一陣抽搐，竟將一枚尚帶溫熱的內丹吐了出來，丹上妖氣翻湧，卻也蘊藏著精純靈力。傳聞直接吞服可增修為，但凶險難料。',
      choices: [
        { label: '直接吞服', outcomes: [
          { p: 55, text: '內丹入腹化作滾滾靈力，你連忙運功煉化，修為隨之突飛猛進一截。', reward: { xpPct: 0.04 } },
          { p: 45, text: '妖力在體內橫衝直撞，你強行鎮壓才保住經脈，卻也受了不輕的內傷。', reward: { hpPct: -0.2, buff: { stat: 'atk', value: -0.1, sec: 240 } } },
        ] },
        { label: '收起內丹', outcomes: [
          { p: 100, text: '你以玉盒封存內丹，打算帶回去交給丹師，總比冒險吞服來得穩當。', reward: { items: { demonCore: 2 } } },
        ] },
      ] },
    { id: 'mushroom', ring: [0, 0], src: ['gather'], title: '七彩靈菇',
      text: '採集時你在腐木下發現一朵七彩斑斕的靈菇，菇傘上流轉著奇異光華，散發一股甜香。古籍記載此類靈菇藥效神奇，卻也常帶劇毒。',
      choices: [
        { label: '嚐一口', outcomes: [
          { p: 40, text: '菇肉入口即化，一股熱流直衝丹田，你頓覺氣血充盈，渾身充滿力氣。', reward: { hpPct: 0.5, buff: { stat: 'atk', value: 0.15, sec: 300 } } },
          { p: 40, text: '才嚥下便天旋地轉，眼前浮現七彩幻影，你足足緩了半晌才站穩腳步。', reward: { buff: { stat: 'def', value: -0.1, sec: 300 } } },
          { p: 20, text: '菇中靈氣溫和綿長，你閉目調息片刻，竟將其化作了一縷精純修為。', reward: { xpPct: 0.02 } },
        ] },
        { label: '採下收好', outcomes: [
          { p: 100, text: '你小心翼翼連同附近的靈藥一併採下，不明之物還是交給丹師處理為妙。', reward: { items: { '@herb': 3 } } },
        ] },
      ] },

    // ───────── 第 1～2 圈（森林、山谷） ─────────
    { id: 'wolfCub', ring: [1, 2], src: ['kill', 'walk'], title: '落單幼狼',
      text: '狼群散去後，草叢裡傳來細弱的嗚咽聲。一隻幼狼縮在母狼屍身旁瑟瑟發抖，見你靠近仍齜牙低吼，卻連站都站不穩。',
      choices: [
        { label: '餵食後放走', outcomes: [
          { p: 85, text: '幼狼吃飽後蹣跚離去。不多時，一頭老狼叼來幾株靈草放在遠處，向你低頭致意。', reward: { items: { spiritGrass: 4 }, karma: 15 } },
          { p: 15, text: '幼狼舔了舔你的手掌才跑開，原地留下牠玩耍時叼來的幾張獸皮。', reward: { items: { beastHide: 2 }, karma: 15 } },
        ] },
        { label: '斬草除根', outcomes: [
          { p: 100, text: '你一劍了結幼狼，剝下母子二狼的皮毛與獠牙，山谷中迴盪著淒厲狼嚎。', reward: { items: { beastHide: 3, wolfFang: 2 }, karma: -15 } },
        ] },
      ] },
    { id: 'village', ring: [1, 2], src: ['walk'], title: '山村求援',
      text: '山腳下的小村落被野豬妖接連踐踏田地，村長帶著一群面黃肌瘦的村民跪在路旁，哀求路過的仙師出手，願奉上全村湊出的微薄積蓄。',
      choices: [
        { label: '分文不取，出手相助', outcomes: [
          { p: 70, text: '你斬殺野豬妖，村民感激涕零，硬是塞給你幾瓶傷藥與一些碎靈石。', reward: { stones: 60, items: { hpPill: 2 }, karma: 20 } },
          { p: 30, text: '野豬妖兇悍異常，你雖將其斬殺，卻也被獠牙頂傷，村民哭著為你包紮。', reward: { hpPct: -0.15, stones: 60, karma: 20 } },
        ] },
        { label: '索要高額酬金', outcomes: [
          { p: 100, text: '你收下全村積蓄才肯出手，事成後村民雖千恩萬謝，眼底卻藏著怨懟。', reward: { stones: 180, karma: -10 } },
        ] },
        { label: '推說有事', outcomes: [
          { p: 100, text: '你推說另有要事，加快腳步離去，身後隱約傳來村民失望的嘆息聲。', reward: {} },
        ] },
      ] },
    { id: 'oldGarden', ring: [1, 2], src: ['gather'], title: '荒廢藥圃',
      text: '林間一角圍著半倒的竹籬，竟是一座荒廢多年的藥圃。雜草間仍頑強生長著靈草與朱果，籬邊卻嗡嗡飛著幾隻守園的靈蜂。',
      choices: [
        { label: '細心採摘', outcomes: [
          { p: 90, text: '你避開靈蜂細心採摘，收穫了一捆靈草與幾顆飽滿朱果，滿載而歸。', reward: { items: { spiritGrass: 5, zhuguo: 2 } } },
          { p: 10, text: '藥圃深處埋著前主人留下的丹瓶，瓶中幾枚培元丹藥香猶在。', reward: { items: { foundation: 1, spiritGrass: 3 } } },
        ] },
        { label: '連根拔起', outcomes: [
          { p: 60, text: '你大手一揮將藥圃掃蕩一空，靈草堆得滿懷都是，靈蜂也來不及反應。', reward: { items: { spiritGrass: 8 } } },
          { p: 40, text: '動靜太大驚動了蜂群，你被螫得滿頭包，只搶出一小把靈草倉皇逃走。', reward: { hpPct: -0.15, items: { spiritGrass: 2 } } },
        ] },
      ] },

    // ───────── 第 3 圈 ─────────
    { id: 'fireLotusBed', ring: [3, 3], src: ['gather', 'walk'], title: '地火蓮台',
      text: '赤紅岩縫間湧出地火，一座天然蓮台上盛開著數朵火蓮，花瓣如焰跳動。地火忽明忽暗，似乎隨時會噴湧而出，貿然靠近恐有凶險。',
      choices: [
        { label: '冒險摘取', outcomes: [
          { p: 50, text: '你趁地火平息的間隙閃身而入，摘下兩朵火蓮全身而退，衣角微焦。', reward: { items: { fireLotus: 2 } } },
          { p: 42, text: '指尖剛觸及花莖，地火轟然噴湧，你被烈焰燎過半身，只得狼狽後撤。', reward: { hpPct: -0.25 } },
          { p: 8, text: '火蓮根部竟凝結著一枚赤紅晶石，正是地火精華所化的離火晶。', reward: { items: { fireCrystal: 1 } } },
        ] },
        { label: '以靈石佈陣鎮火', cost: { stones: 150 }, outcomes: [
          { p: 90, text: '靈石陣壓住地火，你從容採下火蓮，順手收起蓮台下的幾捧靈砂。', reward: { items: { fireLotus: 2, spiritSand: 2 } } },
          { p: 10, text: '陣成之後地火退去，蓮台底部露出一枚離火晶，熠熠生輝。', reward: { items: { fireCrystal: 1, fireLotus: 1 } } },
        ] },
      ] },
    { id: 'captive', ring: [3, 3], src: ['kill', 'walk'], title: '妖修擒人',
      text: '山洞深處火光搖曳，一名妖修正將綁住手腳的少女推向丹爐，獰笑著要以她煉製血丹。少女看見你，眼中迸出一線求生的希望。',
      choices: [
        { label: '出手救人', outcomes: [
          { p: 65, text: '你一劍斬斷鐵鍊，妖修見勢不妙破壁而逃。少女的家族事後送來厚禮致謝。', reward: { stones: 200, karma: 30 } },
          { p: 30, text: '妖修垂死反撲，你身中數道妖火才將其斬殺，總算救下了少女。', reward: { hpPct: -0.2, karma: 30 } },
          { p: 5, text: '少女竟是世家千金，家主親自登門，奉上三枚仙玉以謝救命之恩。', reward: { jade: 3, karma: 30 } },
        ] },
        { label: '與妖修分贓', outcomes: [
          { p: 100, text: '你與妖修達成交易，分得一份靈石與洗髓丹。夜裡夢中盡是少女的哭喊聲。', reward: { stones: 250, items: { xisui: 1 }, karma: -40 } },
        ] },
        { label: '視而不見', outcomes: [
          { p: 100, text: '你不願招惹麻煩，悄悄退出山洞，可那雙求救的眼睛卻久久揮之不去。', reward: { karma: -5 } },
        ] },
      ] },
    { id: 'caravan', ring: [3, 3], src: ['kill', 'walk'], title: '商隊遇襲',
      text: '峽谷中殺聲震天，一支商盟車隊遭妖獸群圍攻，護衛死傷過半，貨箱散落一地。管事遠遠望見你，扯著嗓子高喊：「道友救命，必有重謝！」',
      choices: [
        { label: '出手護送', outcomes: [
          { p: 70, text: '你殺入獸群擊退妖獸，管事千恩萬謝，奉上一大袋靈石作為酬勞。', reward: { stones: 250, karma: 20 } },
          { p: 30, text: '獸群兇猛，你護得車隊周全卻也掛了彩，管事慚愧地奉上一份薄酬。', reward: { hpPct: -0.2, stones: 120, karma: 20 } },
        ] },
        { label: '趁亂劫掠貨物', outcomes: [
          { p: 60, text: '你趁亂捲走一箱靈石與靈砂，身後商隊的哭喊聲漸漸被獸吼淹沒。', reward: { stones: 300, items: { spiritSand: 2 }, karma: -30 } },
          { p: 40, text: '殘存護衛把你當成同夥圍攻，你負傷突圍，連自己的靈石都掉了不少。', reward: { hpPct: -0.3, stoneLossPct: 0.05, karma: -30 } },
        ] },
      ] },

    // ───────── 第 4 圈（雪原） ─────────
    { id: 'frozenMan', ring: [4, 4], src: ['walk'], title: '冰封修士',
      text: '雪原上一塊巨大玄冰中封著一名修士，眉睫結霜，胸口卻仍有微弱起伏。冰面映出他腰間鼓脹的儲物袋，寒風呼嘯間四下無人。',
      choices: [
        { label: '鑿冰救人', cost: { item: { id: 'huichun', n: 1 } }, outcomes: [
          { p: 80, text: '你鑿開玄冰餵下回春丹，修士悠悠轉醒，以幾塊寒鐵礦與靈石相贈。', reward: { stones: 150, items: { coldIronOre: 3 }, karma: 25 } },
          { p: 8, text: '修士醒轉後感念救命之恩，將隨身珍藏的一頁功法殘卷鄭重交給你。', reward: { items: { canye: 1 }, karma: 25 } },
          { p: 12, text: '修士一醒便化作遁光逃走，連聲謝都沒說，只在雪地上留下兩個深坑。', reward: { karma: 25 } },
        ] },
        { label: '取走儲物袋', outcomes: [
          { p: 70, text: '你從冰縫中勾出儲物袋，裡頭靈石不少，至於冰中人的死活便與你無關了。', reward: { stones: 300, karma: -30 } },
          { p: 30, text: '玄冰寒氣順著手臂侵入體內，你雖得手，卻冷得渾身打顫、真氣凝滯。', reward: { stones: 150, buff: { stat: 'atk', value: -0.12, sec: 300 }, karma: -30 } },
        ] },
      ] },
    { id: 'iceSilkNest', ring: [4, 4], src: ['gather'], title: '冰蠶巢穴',
      text: '冰崖下的裂縫中結滿晶瑩細絲，數隻通體透明的冰蠶正緩緩吐絲結繭。冰蠶絲水火不侵，價值不菲，但冰蠶受驚時會噴出刺骨寒霜。',
      choices: [
        { label: '小心取絲', outcomes: [
          { p: 70, text: '你屏息凝神，一縷一縷地挑下冰蠶絲，冰蠶渾然未覺，仍在專心吐絲。', reward: { items: { iceSilk: 1 } } },
          { p: 30, text: '一隻冰蠶突然驚醒，寒霜撲面而來，你手腳僵冷，只得空手而退。', reward: { hpPct: -0.15, buff: { stat: 'def', value: -0.1, sec: 300 } } },
        ] },
        { label: '放火燒巢', outcomes: [
          { p: 100, text: '烈火吞沒巢穴，冰蠶盡數化為焦炭，你從灰燼中撿出燒不壞的冰蠶絲。', reward: { items: { iceSilk: 2 }, karma: -15 } },
        ] },
      ] },

    // ───────── 第 5 圈（雷域） ─────────
    { id: 'thunderPool', ring: [5, 5], src: ['walk', 'gather'], title: '天雷淬體池',
      text: '雷雲之下有一方紫色水池，池面不時劈落細碎電弧，池畔長滿雷心草。傳聞以雷池淬體可脫胎換骨，但稍有不慎便會被雷火灼傷經脈。',
      choices: [
        { label: '踏入雷池淬體', outcomes: [
          { p: 50, text: '萬道電弧貫穿周身，你咬牙苦撐，雷力洗去雜質，修為隨之大進。', reward: { xpPct: 0.05 } },
          { p: 40, text: '一道粗大雷柱轟然劈落，你被震出雷池，渾身焦黑、氣血翻騰。', reward: { hpPct: -0.3 } },
          { p: 10, text: '雷力與你的真氣交融共鳴，體內隱隱有雷霆之音，出手威力大增。', reward: { buff: { stat: 'atk', value: 0.2, sec: 600 } } },
        ] },
        { label: '只採池邊靈草', outcomes: [
          { p: 100, text: '你沿著池畔採下一叢雷心草，草葉上電光閃爍，握在手中微微發麻。', reward: { items: { thunderGrass: 3 } } },
        ] },
      ] },
    { id: 'thunderHawk', ring: [5, 5], src: ['kill', 'walk'], title: '負傷雷鷹',
      text: '一隻翼展丈餘的雷鷹墜落在焦土上，羽翼被利器所傷，雷光在傷口處明滅不定。牠見你走近，勉力張開雙翅護住身下的巢穴。',
      choices: [
        { label: '為牠療傷', cost: { item: { id: '@heal', n: 1 } }, outcomes: [
          { p: 80, text: '雷鷹傷勢漸癒，振翅長鳴而去，臨走時從巢中銜出幾塊雷紋銅擲到你身前。', reward: { items: { thunderCopper: 2 }, karma: 20 } },
          { p: 6, text: '雷鷹盤旋三圈後俯衝而下，將一枚蘊含天雷之力的雷晶輕輕放在你掌心。', reward: { items: { thunderCrystal: 1 }, karma: 20 } },
          { p: 14, text: '雷鷹一聲清唳衝上雲霄，雖無所得，你卻覺心境開闊、神清氣爽。', reward: { karma: 20 } },
        ] },
        { label: '斬殺取寶', outcomes: [
          { p: 70, text: '你斬下鷹首，從牠體內取出妖丹，巢中尚有前人遺落的一袋靈石。', reward: { stones: 220, items: { demonCore: 2 }, karma: -20 } },
          { p: 30, text: '雷鷹臨死反撲，全身雷光爆發，你雖將其斬殺，卻也被雷電灼得遍體鱗傷。', reward: { hpPct: -0.25, items: { demonCore: 1 }, karma: -20 } },
        ] },
      ] },

    // ───────── 第 6 圈（火山） ─────────
    { id: 'phoenixFeather', ring: [6, 6], src: ['walk', 'gather'], title: '熔岩鳳羽',
      text: '滾燙的熔岩河中央，一塊黑曜岩上插著一根赤金羽毛，羽尖火光流轉，餘溫不散。四周岩漿翻騰，唯有幾塊浮石勉強可供落腳。',
      choices: [
        { label: '踏浮石取羽', outcomes: [
          { p: 52, text: '羽毛只是幻影，你卻在黑曜岩縫中撬出幾塊熔金石，也算不虛此行。', reward: { items: { moltenGold: 2 } } },
          { p: 40, text: '腳下浮石突然沉入熔岩，你拚命躍回岸邊，雙腿已被燙得皮開肉綻。', reward: { hpPct: -0.25 } },
          { p: 8, text: '你穩穩踏過浮石，拔起那根赤金羽毛，正是赤羽幻鳳遺落的真羽！', reward: { items: { phoenixFeather: 1 } } },
        ] },
        { label: '在岸邊撿拾礦石', outcomes: [
          { p: 100, text: '你不敢冒險，只在岸邊撿了些被熔岩沖上來的熔金石，倒也收穫頗豐。', reward: { items: { moltenGold: 1 } } },
        ] },
      ] },
    { id: 'fireCult', ring: [6, 6], src: ['kill', 'walk'], title: '火山祭壇',
      text: '火山口旁的祭壇上，數名魔修正將十餘名凡人綁在石柱上，準備獻祭給地底火靈換取魔功。為首魔修瞥見你，獰笑著邀你一同分享祭品之力。',
      choices: [
        { label: '阻止獻祭', outcomes: [
          { p: 60, text: '你擊潰魔修救下眾人，從魔修屍身上搜出不少靈石，獲救的凡人跪地叩謝。', reward: { stones: 300, karma: 30 } },
          { p: 40, text: '魔修以血祭之力反撲，你身受重創，總算將凡人們一一救下送離火山。', reward: { hpPct: -0.3, karma: 30 } },
        ] },
        { label: '加入儀式', outcomes: [
          { p: 70, text: '血祭之力湧入體內，你的修為暴漲一截，耳邊卻隱約迴盪著亡魂的哭嚎。', reward: { xpPct: 0.04, karma: -40 } },
          { p: 30, text: '魔氣入體難以煉化，你雖得了些許修為，周身護體真氣卻被侵蝕得千瘡百孔。', reward: { xpPct: 0.02, buff: { stat: 'def', value: -0.15, sec: 300 }, karma: -40 } },
        ] },
      ] },

    // ───────── 第 7 圈（仙境） ─────────
    { id: 'peachTree', ring: [7, 7], src: ['gather', 'walk'], title: '雲端仙桃',
      text: '雲霧繚繞的崖頂，一株仙桃樹結滿碩大桃果，果香沁人心脾。樹下石碑刻著深奧道紋，枝頭一隻仙鶴半睜著眼，似在守護這片仙林。',
      choices: [
        { label: '摘一顆仙桃', outcomes: [
          { p: 60, text: '仙桃入口甘甜如蜜，一股仙靈之氣直灌百骸，傷勢盡癒，修為亦有精進。', reward: { hpPct: 1, xpPct: 0.03 } },
          { p: 34, text: '守樹仙鶴驟然睜眼，長喙如劍般啄來，你肩頭見血，只得空手退下崖頂。', reward: { hpPct: -0.2 } },
          { p: 6, text: '桃核落地竟化作五枚仙玉，仙鶴輕鳴一聲，似乎默許了你的機緣。', reward: { jade: 5 } },
        ] },
        { label: '參悟石碑道紋', outcomes: [
          { p: 70, text: '道紋在你眼中化作流轉星河，你心神沉入其中，斬妖所得修為大有增益。', reward: { buff: { stat: 'cultivate', value: 0.3, sec: 600 } } },
          { p: 30, text: '道紋玄奧難懂，你參悟半日只得皮毛，所幸仍有一絲感悟化入修為。', reward: { xpPct: 0.02 } },
        ] },
      ] },
    { id: 'starCrater', ring: [7, 7], src: ['walk'], title: '星隕天坑',
      text: '夜空劃過一道流火，轟然墜落在不遠處的山谷，砸出一個冒著青煙的巨坑。坑底隱隱閃爍星輝，周圍空間卻扭曲不定，星火仍在燃燒。',
      choices: [
        { label: '下坑探查', outcomes: [
          { p: 55, text: '你頂著星火深入坑底，撬下數塊尚帶餘溫的星隕礦，星輝映亮了你的臉。', reward: { items: { starOre: 3 } } },
          { p: 37, text: '殘餘星火驟然爆燃，你護住要害急退，仍被灼得氣血大損、衣衫焦黑。', reward: { hpPct: -0.25 } },
          { p: 8, text: '坑底核心竟是一塊輕若鴻毛的金色神金，正是傳說中的九天玄金！', reward: { items: { skyGold: 1 } } },
        ] },
        { label: '坑邊撿拾碎礦', outcomes: [
          { p: 100, text: '你沒有冒進，只在坑緣撿拾被衝擊波拋出的碎礦，倒也有一塊星隕礦。', reward: { items: { starOre: 1 } } },
        ] },
      ] },
    { id: 'immortalCave', ring: [7, 7], src: ['walk'], title: '仙人遺府',
      text: '雲海深處浮出一座古樸洞府，洞門兩側刻著「有緣者入，無緣者退」八字。門上禁制靈光流轉，門後隱約傳來悠遠鐘聲，似在召喚來人。',
      choices: [
        { label: '叩門而入', outcomes: [
          { p: 55, text: '洞府中仙氣氤氳，石桌上擺著前輩留給後人的一袋靈石，你恭敬取走。', reward: { stones: 300 } },
          { p: 30, text: '殘存禁制驟然發動，數道金光打在身上，你被震出洞外，真氣紊亂。', reward: { hpPct: -0.3, buff: { stat: 'atk', value: -0.1, sec: 300 } } },
          { p: 8, text: '洞府玉台上供奉著四枚仙玉，旁邊留字：「贈有緣人，莫忘本心。」', reward: { jade: 4 } },
          { p: 7, text: '石壁上嵌著一頁金光燦燦的功法殘頁，你一伸手，它便自行飛入掌中。', reward: { items: { canye: 1 } } },
        ] },
        { label: '門外三拜而去', outcomes: [
          { p: 90, text: '你在洞府前恭敬三拜後轉身離去，鐘聲忽然一響，一縷仙氣沒入你的眉心。', reward: { xpPct: 0.01, karma: 10 } },
          { p: 10, text: '你三拜起身，洞門微開一縫，一株九葉仙芝自門縫中緩緩飄了出來。', reward: { items: { nineLeafZhi: 1 }, karma: 10 } },
        ] },
      ] },

    // ═════════ 第二批（奇遇 4） ═════════
    // ───────── 通用（任意圈） ─────────
    { id: 'lostPouch', ring: [0, 0], src: ['gather', 'walk'], title: '路遺錦袋',
      text: '草叢間落著一只繡有姓氏的錦袋，入手沉甸，袋口禁制早已鬆脫。遠處一名年輕修士正滿頭大汗地沿路翻找，神色焦急，幾乎要哭出聲來。',
      choices: [
        { label: '物歸原主', outcomes: [
          { p: 75, text: '年輕修士接過錦袋連連作揖，說這是師門採買的公款，硬要分你一份謝禮。', reward: { stones: 80, karma: 15 } },
          { p: 19, text: '修士身無長物，便將隨身丹藥塞進你手裡，一再道謝後才匆匆趕回師門。', reward: { items: { '@mana': 1 }, karma: 15 } },
          { p: 6, text: '修士的師尊循跡而來，讚你拾金不昧，以兩枚仙玉相贈，結下一段善緣。', reward: { jade: 2, karma: 15 } },
        ] },
        { label: '據為己有', outcomes: [
          { p: 70, text: '你將錦袋納入懷中，若無其事地與那修士擦肩而過，身後傳來他絕望的啜泣。', reward: { stones: 180, karma: -15 } },
          { p: 30, text: '錦袋內暗藏追魂印，失主的師兄循印追來，一掌將你打得氣血翻湧。', reward: { hpPct: -0.2, stones: 60, karma: -15 } },
        ] },
      ] },
    { id: 'drunkImmortal', ring: [0, 0], src: ['walk'], title: '醉臥酒仙',
      text: '一名衣衫襤褸的邋遢道人橫臥路中，抱著朱紅酒葫蘆鼾聲如雷。你正欲繞行，他忽然睜開一隻眼，嘿嘿笑道：「小子，敢不敢喝老道一口酒？」',
      choices: [
        { label: '仰頭痛飲', outcomes: [
          { p: 50, text: '酒液如火線入喉，丹田轟然一熱，你長嘯一聲，周身真氣比往日雄渾許多。', reward: { buff: { stat: 'atk', value: 0.15, sec: 600 } } },
          { p: 25, text: '一口酒下肚，你在醉夢中隨道人遨遊四海，醒來時修為竟已悄然精進。', reward: { xpPct: 0.03 } },
          { p: 25, text: '酒勁排山倒海而來，你踉蹌幾步栽倒在地，醒來時頭痛欲裂、手腳發軟。', reward: { buff: { stat: 'def', value: -0.12, sec: 300 } } },
        ] },
        { label: '買酒回敬道人', cost: { stones: 60 }, outcomes: [
          { p: 60, text: '道人喝得眉開眼笑，隨口指點了你幾句吐納關竅，竟字字珠璣，令你茅塞頓開。', reward: { xpPct: 0.03 } },
          { p: 34, text: '道人咂咂嘴，從破袖裡摸出一枚丹藥丟給你，翻個身又呼呼大睡過去。', reward: { items: { '@xp': 1 } } },
          { p: 6, text: '道人醉眼惺忪，隨手撕下一頁墊酒罈的舊紙給你，細看竟是上古功法殘頁！', reward: { items: { canye: 1 } } },
        ] },
        { label: '跨過道人離開', outcomes: [
          { p: 100, text: '你搖搖頭邁步離去，走出百步回頭一望，道人已不見蹤影，唯餘滿地酒香。', reward: {} },
        ] },
      ] },
    { id: 'rainTemple', ring: [0, 0], src: ['walk'], title: '破廟孤魂',
      text: '驟雨傾盆，你躲入一座荒廢破廟。燭火無風自燃，一道白衣女鬼自樑上幽幽飄落，並未害人，只垂淚求你將一封家書送回故里，好讓她安心轉世。',
      choices: [
        { label: '代送家書', outcomes: [
          { p: 72, text: '你將家書送到她年邁雙親手中，歸途上清風拂面，懷中多了一袋她生前的積蓄。', reward: { stones: 100, karma: 20 } },
          { p: 22, text: '家書送達之際，女鬼的身影在月下盈盈一拜，化作點點螢光，你的心境為之澄明。', reward: { xpPct: 0.02, karma: 20 } },
          { p: 6, text: '女鬼臨別前指點你掘開廟中神像底座，下頭竟藏著一枚殘破的上古玉簡。', reward: { items: { jadeSlip: 1 }, karma: 20 } },
        ] },
        { label: '煉化魂魄', outcomes: [
          { p: 65, text: '你掐訣將女鬼煉作一縷陰氣納入丹田，淒厲哭聲繞樑三日，久久不散。', reward: { xpPct: 0.04, karma: -30 } },
          { p: 35, text: '女鬼怨氣沖天，臨滅前化作厲鬼撲來，陰寒之氣深入骨髓，令你元氣大傷。', reward: { hpPct: -0.25, buff: { stat: 'atk', value: -0.1, sec: 300 }, karma: -30 } },
        ] },
        { label: '冒雨離去', outcomes: [
          { p: 100, text: '人鬼殊途，你不願沾染因果，拉緊衣襟衝入雨幕，身後只餘一聲幽幽嘆息。', reward: {} },
        ] },
      ] },
    { id: 'swordGrave', ring: [0, 0], src: ['kill', 'walk'], title: '斷劍孤塚',
      text: '荒草間立著一座無碑孤塚，塚前斜插一柄鏽跡斑斑的斷劍。你剛走近，劍身便嗡鳴震顫，一道凌厲劍意沖天而起，似在質問來者可敢一戰。',
      choices: [
        { label: '接下劍意', outcomes: [
          { p: 48, text: '你與劍意纏鬥百招，終在刀光劍影間窺得一線真意，出手比往日更添鋒芒。', reward: { buff: { stat: 'atk', value: 0.2, sec: 600 } } },
          { p: 45, text: '劍意凌厲無匹，你勉力接下三劍便已遍體鱗傷，只得抱拳認輸退下。', reward: { hpPct: -0.25 } },
          { p: 7, text: '劍意忽然收斂，斷劍應聲碎裂，劍柄中滑落一頁記載劍訣的泛黃殘頁。', reward: { items: { canye: 1 } } },
        ] },
        { label: '拔草掃墓', outcomes: [
          { p: 85, text: '你除盡荒草、拭去劍上塵土，劍鳴漸歇，一縷溫和劍氣環身護持而來。', reward: { buff: { stat: 'def', value: 0.12, sec: 600 } } },
          { p: 15, text: '清理塚前亂石時，你挖出一小罈前人供奉的靈石，權當是劍主的謝意。', reward: { stones: 110 } },
        ] },
      ] },
    { id: 'blindSeer', ring: [0, 0], src: ['walk'], title: '盲眼相師',
      text: '三岔路口支著一方褪色布幡，上書「一卦定乾坤」。盲眼相師側耳聽見你的腳步，忽然皺眉道：「閣下眉間氣機紊亂，吉凶只在一念，可願卜上一卦？」',
      choices: [
        { label: '付錢問卦', cost: { stones: 80 }, outcomes: [
          { p: 45, text: '相師指向東南方，你依言而去，果然在枯井中尋得一袋無主靈石。', reward: { stones: 160 } },
          { p: 35, text: '相師為你點破心中迷障，你豁然開朗，此後斬妖悟道皆事半功倍。', reward: { buff: { stat: 'cultivate', value: 0.25, sec: 600 } } },
          { p: 14, text: '相師掐指良久，只吐出一句「天機不可洩漏」，便收起銅錢不再言語。', reward: {} },
          { p: 6, text: '三枚銅錢齊齊立起，相師大驚失色，連忙奉上三枚仙玉，只求與你結個善緣。', reward: { jade: 3 } },
        ] },
        { label: '我命由我不由天', outcomes: [
          { p: 80, text: '相師聞言一怔，隨即撫掌大笑。你大步離去，心中豪氣頓生、道心更堅。', reward: { xpPct: 0.01 } },
          { p: 20, text: '你昂首而去，沒走幾步便被石頭絆了一跤，身後隱約傳來相師的竊笑。', reward: { hpPct: -0.05 } },
        ] },
      ] },
    { id: 'heartMirror', ring: [0, 0], src: ['kill', 'walk'], title: '古鏡心魔',
      text: '一面半埋土中的青銅古鏡映出你的身影，鏡中之人卻忽然勾起嘴角，露出一抹你從未有過的陰冷笑意，隨即提劍邁步，竟要從鏡中走出來。',
      choices: [
        { label: '直面心魔', outcomes: [
          { p: 50, text: '你與心魔激戰良久，終於一劍將其斬碎，念頭通達，修為水漲船高。', reward: { xpPct: 0.04 } },
          { p: 45, text: '心魔對你的招式瞭若指掌，你險些迷失神智，咬破舌尖才掙脫出來。', reward: { hpPct: -0.2, buff: { stat: 'atk', value: -0.1, sec: 300 } } },
          { p: 5, text: '心魔潰散，古鏡隨之碎裂，鏡背夾層中掉出兩枚溫潤無瑕的仙玉。', reward: { jade: 2 } },
        ] },
        { label: '一掌擊碎古鏡', outcomes: [
          { p: 70, text: '鏡面應聲碎裂，陰笑戛然而止，你從鏡框上拆下幾塊鑲嵌的靈石。', reward: { stones: 90 } },
          { p: 30, text: '碎片四濺劃破你的手臂，每一塊碎片裡，都有一個你在無聲冷笑。', reward: { hpPct: -0.12 } },
        ] },
      ] },
    { id: 'twoRivals', ring: [0, 0], src: ['kill', 'walk'], title: '鷸蚌相爭',
      text: '前方靈光迸射，兩名修士為一株靈藥打得難解難分，皆已傷痕累累，嘴裡還互罵對方背信棄義。兩人的靈力都快見底，誰也沒有留意到你。',
      choices: [
        { label: '出面調停', outcomes: [
          { p: 65, text: '你居中說和，二人才知是遭人挑撥，羞愧之餘平分靈藥，也分了你一份。', reward: { items: { '@herb': 3 }, karma: 15 } },
          { p: 30, text: '二人殺紅了眼，連你也一併打了進去，好不容易勸開時，你已挨了幾掌。', reward: { hpPct: -0.15, karma: 15 } },
          { p: 5, text: '二人握手言和後同謝於你，將爭奪之地掘出的殘破玉簡贈予你作紀念。', reward: { items: { jadeSlip: 1 }, karma: 15 } },
        ] },
        { label: '坐收漁利', outcomes: [
          { p: 62, text: '待二人力竭倒地，你施施然現身，將靈藥與靈石一併笑納，揚長而去。', reward: { stones: 140, items: { '@herb': 2 }, karma: -20 } },
          { p: 38, text: '二人見你趁火打劫，竟當場聯手反擊，你灰頭土臉地逃出數里才甩開追兵。', reward: { hpPct: -0.25, karma: -10 } },
        ] },
        { label: '悄然退走', outcomes: [
          { p: 100, text: '旁人恩怨與你無關，你收斂氣息悄悄退走，身後的打鬥聲漸漸遠去。', reward: {} },
        ] },
      ] },
    { id: 'treeSpirit', ring: [0, 0], src: ['gather'], title: '古木求情',
      text: '你正欲動手採集，身旁一株參天古木忽然簌簌作響，樹皮上浮現一張蒼老面孔，顫聲哀求：「老朽修行千載方得靈智，望仙長手下留情……」',
      choices: [
        { label: '以靈力滋養古木', outcomes: [
          { p: 70, text: '古木枝葉重煥生機，感激地抖落幾截自然脫落的靈枝，又從根下捧出靈藥。', reward: { items: { '@wood': 2, '@herb': 2 }, karma: 15 } },
          { p: 24, text: '古木垂下枝條輕撫你的頭頂，一縷草木清氣入體，新傷舊患盡數平復。', reward: { hpPct: 0.5, karma: 15 } },
          { p: 6, text: '古木自樹心吐出一枚包裹千年的珍稀靈材，說是昔年一位仙人所遺之物。', reward: { items: { '@rare': 1 }, karma: 15 } },
        ] },
        { label: '伐木取材', outcomes: [
          { p: 75, text: '斧落之處汁液如血，古木哀鳴著轟然倒下，你得了滿懷上好的靈木。', reward: { items: { '@wood': 5 }, karma: -20 } },
          { p: 25, text: '古木垂死掙扎，粗大根鬚破土抽來，你挨了幾記重擊才將它徹底伐倒。', reward: { hpPct: -0.2, items: { '@wood': 4 }, karma: -20 } },
        ] },
      ] },
    { id: 'treasureMouse', ring: [0, 0], src: ['gather'], title: '尋寶靈鼠',
      text: '一隻圓滾滾的金毛小鼠從土裡鑽出，鼻尖抽動，兩隻前爪比劃著朝你吱吱直叫，隨即往前跑幾步又回頭張望，似乎想帶你去什麼地方。',
      choices: [
        { label: '跟上靈鼠', outcomes: [
          { p: 58, text: '靈鼠帶你鑽進一處隱蔽岩縫，裡面堆著牠多年的珍藏，慷慨地分了你一些礦石。', reward: { items: { '@ore': 3 } } },
          { p: 35, text: '靈鼠左拐右繞，竟把你引到馬蜂窩前，自己抱著肚子笑得滿地打滾。', reward: { hpPct: -0.1 } },
          { p: 7, text: '靈鼠刨開老樹根，興奮地叼出一塊寶光隱隱的稀世靈材，得意地直拍肚皮。', reward: { items: { '@rare': 1 } } },
        ] },
        { label: '餵些靈石碎屑', cost: { stones: 40 }, outcomes: [
          { p: 80, text: '靈鼠吃得腮幫子鼓鼓，心滿意足地從頰囊裡吐出幾塊礦石作為回禮。', reward: { items: { '@ore': 3 } } },
          { p: 20, text: '靈鼠吃飽便鑽進土裡沒了蹤影，片刻後地面拱起，頂出一株帶泥的靈藥。', reward: { items: { '@herb': 2 } } },
        ] },
      ] },
    { id: 'almsMonk', ring: [0, 0], src: ['walk'], title: '化緣老僧',
      text: '一名芒鞋老僧托著缺口瓦缽立於道旁，身後跟著十餘名骨瘦如柴的孤兒。老僧合十道：「施主，貧僧不為己求，只為這些孩子討一口飯吃。」',
      choices: [
        { label: '慷慨布施', cost: { stones: 100 }, outcomes: [
          { p: 62, text: '孩子們捧著熱粥向你叩首，老僧低誦經文為你祈福，你頓覺靈台一片清明。', reward: { xpPct: 0.02, karma: 25 } },
          { p: 31, text: '老僧口宣佛號，一道金光沒入你的體內，周身如披金甲，邪祟難侵。', reward: { buff: { stat: 'def', value: 0.15, sec: 600 }, karma: 25 } },
          { p: 7, text: '老僧將瓦缽翻轉，三枚仙玉叮噹落入你掌心，抬頭時一行人已杳然無蹤。', reward: { jade: 3, karma: 25 } },
        ] },
        { label: '搶走瓦缽', outcomes: [
          { p: 40, text: '你奪過瓦缽倒出其中的碎靈石，孤兒們嚎啕大哭，老僧只是閉目長嘆。', reward: { stones: 100, karma: -30 } },
          { p: 60, text: '你的手剛碰到瓦缽，便覺重如山嶽，老僧袖袍輕拂，已將你震飛數丈。', reward: { hpPct: -0.3, karma: -30 } },
        ] },
        { label: '合十還禮離去', outcomes: [
          { p: 100, text: '你囊中羞澀，合十還了一禮。老僧並不強求，含笑目送你漸行漸遠。', reward: {} },
        ] },
      ] },

    // ───────── 第 1～2 圈（森林、山谷） ─────────
    { id: 'cliffWoodcutter', ring: [1, 2], src: ['gather', 'walk'], title: '懸崖樵夫',
      text: '山崖下傳來微弱呼救，一名樵夫失足墜落，半途掛在一棵歪脖子松樹上，樹根已鬆動大半。崖壁濕滑，你如今的身法也未必有十足把握。',
      choices: [
        { label: '攀崖救人', outcomes: [
          { p: 70, text: '你攀著藤蔓將樵夫背上崖頂，他千恩萬謝，把整捆上好的青楊木都送給了你。', reward: { items: { woodA: 5 }, karma: 20 } },
          { p: 24, text: '松樹轟然斷裂，你護著樵夫一路滑落谷底，摔得滿身青紫，所幸人已平安。', reward: { hpPct: -0.2, karma: 20 } },
          { p: 6, text: '救人時你瞥見崖縫中一抹溫潤碧光，順手一掏，竟是塊天然孕育的靈玉。', reward: { items: { spiritJade: 1 }, karma: 20 } },
        ] },
        { label: '先談好酬勞', outcomes: [
          { p: 100, text: '樵夫哭著答應交出全部家當，你這才垂下繩索，他上來後看你的眼神冷如寒冰。', reward: { stones: 130, karma: -10 } },
        ] },
        { label: '去喚山民相助', outcomes: [
          { p: 100, text: '你奔至山下喚來村民，眾人合力將樵夫拉了上來，樵夫遞給你一包乾糧傷藥。', reward: { items: { hpPill: 1 }, karma: 5 } },
        ] },
      ] },
    { id: 'monkeyWine', ring: [1, 2], src: ['gather', 'walk'], title: '猴兒酒',
      text: '循著一陣醉人果香，你在老樹洞中發現一汪琥珀色酒液，正是山中靈猴採百果釀成的猴兒酒。樹梢上，幾隻醉醺醺的猴子正東倒西歪地打盹。',
      choices: [
        { label: '偷喝幾口', outcomes: [
          { p: 60, text: '酒液甘醇綿長，百果靈氣在腹中化開，你舒服得直瞇眼，修為也長了一分。', reward: { hpPct: 0.3, xpPct: 0.03 } },
          { p: 40, text: '猴王驟然驚醒，一聲尖嘯，漫天野果石塊劈頭砸來，你抱頭鼠竄而去。', reward: { hpPct: -0.15 } },
        ] },
        { label: '以朱果換酒', cost: { item: { id: 'zhuguo', n: 2 } }, outcomes: [
          { p: 82, text: '猴王捧著朱果樂得直翻跟斗，大方地請你痛飲一番，又送你幾株野靈草。', reward: { xpPct: 0.04, items: { spiritGrass: 3 } } },
          { p: 12, text: '群猴與你勾肩搭背共飲至日落，你渾身燥熱，只覺有使不完的力氣。', reward: { buff: { stat: 'atk', value: 0.2, sec: 600 } } },
          { p: 6, text: '猴王從樹洞深處翻出兩枚墊酒罈的石頭送你，擦淨一看，竟是仙玉！', reward: { jade: 2 } },
        ] },
      ] },
    { id: 'herbGirl', ring: [1, 2], src: ['gather'], title: '採藥女童',
      text: '一名七八歲的女童背著比她還高的竹簍，雙手被荊棘劃得鮮血淋漓，仍在石縫間翻找靈草。她怯生生地告訴你，娘親重病在床，只差幾株靈草救命。',
      choices: [
        { label: '贈她靈草', cost: { item: { id: 'spiritGrass', n: 3 } }, outcomes: [
          { p: 76, text: '女童破涕為笑，將脖子上掛的一串古舊銅錢塞給你，說是爹爹留下的。', reward: { stones: 90, karma: 20 } },
          { p: 18, text: '女童的娘親病癒後，連夜為你熬製了幾枚家傳丹藥，託人輾轉送到你手中。', reward: { items: { foundation: 1 }, karma: 20 } },
          { p: 6, text: '女童回贈一塊撿來的「漂亮石板」，你定睛一看，竟是一枚破損的玉簡。', reward: { items: { jadeSlip: 1 }, karma: 20 } },
        ] },
        { label: '搶走她的竹簍', outcomes: [
          { p: 100, text: '你一把奪過竹簍，女童追著你跑了好遠，直到摔倒在地，哭聲仍隨風傳來。', reward: { items: { spiritGrass: 5 }, karma: -25 } },
        ] },
        { label: '指點藥草所在', outcomes: [
          { p: 100, text: '你為她指了一處靈草茂盛的向陽坡，女童用力點頭，蹦蹦跳跳地跑遠了。', reward: { karma: 5 } },
        ] },
      ] },
    { id: 'batCave', ring: [1, 2], src: ['kill', 'walk'], title: '蝠洞幽光',
      text: '山腹裂開一道窄縫，陰風裹著腥氣撲面而來，洞頂密密麻麻倒掛著無數夜蝠。洞穴盡頭卻有一點幽光忽明忽滅，像是什麼寶物正在呼吸。',
      choices: [
        { label: '屏息潛入', outcomes: [
          { p: 50, text: '你躡手躡腳走到盡頭，幽光原是一片發光礦脈，你敲下幾塊玄鐵悄然退出。', reward: { items: { blackIron: 3 } } },
          { p: 43, text: '腳下碎石一響，萬千夜蝠轟然驚飛，你被抓咬得渾身是傷，狼狽衝出洞外。', reward: { hpPct: -0.2, items: { batWing: 2 } } },
          { p: 7, text: '幽光來自一塊嵌在石筍裡的靈玉，握在掌心溫潤如水，寒意頓消。', reward: { items: { spiritJade: 1 } } },
        ] },
        { label: '在洞口點火薰煙', outcomes: [
          { p: 75, text: '濃煙滾滾灌入洞中，夜蝠成片墜落，你在洞口撿了一大把完整的蝠翼。', reward: { items: { batWing: 5 } } },
          { p: 25, text: '風向忽轉，濃煙倒灌而出，你被薰得涕淚橫流，半晌睜不開眼。', reward: { buff: { stat: 'atk', value: -0.1, sec: 240 } } },
        ] },
      ] },
    { id: 'oldMine', ring: [1, 2], src: ['gather', 'walk'], title: '廢棄礦坑',
      text: '半塌的木架撐著一條幽深礦道，石壁上還掛著生鏽的礦燈。坑口木牌寫著「內有凶險，擅入者死」，字跡卻像是有人故意用來嚇退旁人的。',
      choices: [
        { label: '深入礦道', outcomes: [
          { p: 58, text: '礦道盡頭果然還有餘礦，前人立牌只為獨占，你揮鎬敲下滿滿一袋礦石。', reward: { items: { pigIron: 5, blackIron: 1 } } },
          { p: 35, text: '頭頂木架吱呀一聲轟然坍塌，你灰頭土臉地爬出碎石堆，額角血流不止。', reward: { hpPct: -0.25 } },
          { p: 7, text: '你在礦工休憩的石室裡找到一只鐵匣，匣中藏著兩枚被遺忘多年的仙玉。', reward: { jade: 2 } },
        ] },
        { label: '只撿坑口煤渣', outcomes: [
          { p: 100, text: '你信了木牌上的警告，只在坑口撿拾散落的赤炭與鐵渣，倒也不算白來。', reward: { items: { forgeCoal: 4, pigIron: 1 } } },
        ] },
      ] },
    { id: 'riverBride', ring: [1, 2], src: ['walk'], title: '河神娶親',
      text: '河畔鑼鼓喧天，巫祝正將一名披紅蓋頭的少女推上木筏，說要獻給河神換取風調雨順。你運起靈目一看，河裡哪有什麼神明，不過是一條成精的鯉魚。',
      choices: [
        { label: '揭穿巫祝', outcomes: [
          { p: 68, text: '你一劍逼出鯉魚精，巫祝當場癱軟。村民退還歷年供奉，分出一份酬謝你。', reward: { stones: 110, karma: 25 } },
          { p: 32, text: '鯉魚精惱羞成怒掀起巨浪，你在水中苦戰良久方才將牠斬殺，渾身濕透帶傷。', reward: { hpPct: -0.2, items: { beastBlood: 2 }, karma: 25 } },
        ] },
        { label: '向巫祝索要封口費', outcomes: [
          { p: 100, text: '巫祝陪著笑塞給你一大袋供奉錢。木筏漂向河心，少女的哭聲漸漸沉入水底。', reward: { stones: 220, karma: -35 } },
        ] },
        { label: '不管閒事', outcomes: [
          { p: 100, text: '你壓低斗笠快步走過，鑼鼓聲在身後越來越響，卻始終蓋不住那細細的哭聲。', reward: { karma: -5 } },
        ] },
      ] },

    // ───────── 第 3 圈 ─────────
    { id: 'puppetHall', ring: [3, 3], src: ['kill', 'walk'], title: '機關傀儡殿',
      text: '岩壁後藏著一座石殿，數十具岩甲傀儡分列兩旁，眼窩中靈光將熄未熄。殿中石台刻著一道未解的機關棋盤，旁書：「解者得寶，誤者受罰。」',
      choices: [
        { label: '破解機關棋盤', outcomes: [
          { p: 50, text: '你凝神推演，機關咔嗒一聲應手而開，一具傀儡主動剖開胸甲獻上核心。', reward: { items: { golemCore: 2 } } },
          { p: 43, text: '最後一步落錯，滿殿傀儡齊齊睜眼，石拳如雨砸落，你拚死才衝出殿門。', reward: { hpPct: -0.3 } },
          { p: 7, text: '棋盤化開，露出夾層裡的一頁機關秘錄，竟是與上古功法同源的殘頁。', reward: { items: { canye: 1 } } },
        ] },
        { label: '拆一具殘破傀儡', outcomes: [
          { p: 75, text: '你挑了具靈光已滅的傀儡，敲敲打打拆出尚能使用的核心，又刮下些靈砂。', reward: { items: { golemCore: 1, spiritSand: 1 } } },
          { p: 25, text: '那傀儡竟只是假寐，抬臂便是一記重拳，把你從殿內直接轟到了殿外。', reward: { hpPct: -0.2 } },
        ] },
      ] },
    { id: 'redSnakeDen', ring: [3, 3], src: ['kill', 'gather'], title: '赤鱗蛇窟',
      text: '焦黑石縫間盤踞著一窩赤鱗火蛇，窟底散落著歷年吞噬修士後留下的儲物袋。蛇群正值蛻皮，行動遲緩，此刻或許是千載難逢的下手良機。',
      choices: [
        { label: '殺入蛇窟', outcomes: [
          { p: 55, text: '你劍走龍蛇斬殺數條火蛇，剖取蛇膽，又從窟底翻出幾只殘破儲物袋。', reward: { stones: 100, items: { snakeGall: 2 } } },
          { p: 45, text: '一條老蛇自背後竄出咬中你的小腿，火毒攻心，你只得封住穴道倉皇撤離。', reward: { hpPct: -0.25, buff: { stat: 'def', value: -0.1, sec: 300 } } },
        ] },
        { label: '撿拾窟口蛇蛻', outcomes: [
          { p: 100, text: '你耐心守在窟外，待蛇群蛻皮遊走後，拾得幾張完好的赤鱗皮，毫髮無傷。', reward: { items: { skinC: 2 } } },
        ] },
      ] },
    { id: 'swordSmith', ring: [3, 3], src: ['gather', 'walk'], title: '地火鑄劍師',
      text: '地火裂口旁，一名赤膊老匠正揮錘鑄劍，火星四濺。他頭也不抬地喝道：「小子，爐火正到要緊處，靈砂卻不夠了，肯幫把手便少不了你的好處！」',
      choices: [
        { label: '奉上靈砂', cost: { item: { id: 'spiritSand', n: 2 } }, outcomes: [
          { p: 78, text: '劍成之時龍吟震谷，老匠開懷大笑，將爐邊剩下的百煉精鋼與靈石都送了你。', reward: { stones: 100, items: { steelIngot: 2 } } },
          { p: 15, text: '老匠以新劍為你演示一套劍路，你看得如痴如醉，出招更添三分凌厲。', reward: { buff: { stat: 'atk', value: 0.2, sec: 600 } } },
          { p: 7, text: '劍胚淬火時析出一枚赤紅晶石，老匠隨手拋給你：「此物於我無用！」', reward: { items: { fireCrystal: 1 } } },
        ] },
        { label: '幫忙拉風箱', outcomes: [
          { p: 65, text: '你揮汗如雨地拉了半日風箱，老匠滿意地點點頭，付了一份豐厚工錢。', reward: { stones: 90 } },
          { p: 35, text: '一股地火猛然竄起，你躲避不及被燎傷手臂，老匠直罵你笨手笨腳。', reward: { hpPct: -0.15, stones: 40 } },
        ] },
      ] },
    { id: 'poisonWell', ring: [3, 3], src: ['walk'], title: '毒井疑雲',
      text: '荒鎮上家家戶戶臥病在床，你查出井中被人投了蝕骨毒，鎮外還藏著一名邪修，正等眾人斷氣後收取魂魄。他見行跡敗露，竟開價要你裝作不知。',
      choices: [
        { label: '擒邪修、解井毒', outcomes: [
          { p: 62, text: '你擊敗邪修逼出解藥，全鎮得救，鎮民湊了一袋靈石，跪送你直到十里之外。', reward: { stones: 160, karma: 30 } },
          { p: 33, text: '邪修臨死前噴出一口毒霧，你雖奪得解藥救下鎮民，自己也中毒不輕。', reward: { hpPct: -0.25, karma: 30 } },
          { p: 5, text: '你在邪修懷中搜出一頁殘破功法，顯然是他自某處古墓盜來的贓物。', reward: { items: { canye: 1 }, karma: 30 } },
        ] },
        { label: '收下封口費', outcomes: [
          { p: 75, text: '你掂了掂沉甸甸的靈石袋轉身離去，當夜荒鎮上空，飄起了數百點幽藍魂火。', reward: { stones: 300, karma: -40 } },
          { p: 25, text: '靈石袋上早已抹了劇毒，邪修陰笑著遁走，你運功逼毒，折騰了大半日。', reward: { stones: 150, hpPct: -0.25, karma: -40 } },
        ] },
      ] },
    { id: 'wantedMan', ring: [3, 3], src: ['kill', 'walk'], title: '懸賞逃犯',
      text: '一名滿身血污的男子跌跌撞撞撲到你跟前，正是城中懸賞的滅門兇徒。他卻取出一枚留影石，嘶聲道真兇另有其人，身後追兵的火把已越來越近。',
      choices: [
        { label: '信他一回，助其脫身', outcomes: [
          { p: 66, text: '你引開追兵，數日後真相大白，沉冤得雪的他登門拜謝，奉上厚禮。', reward: { stones: 200, karma: 25 } },
          { p: 29, text: '追兵將你當作同黨一陣猛攻，你負傷甩開他們，總算替他爭得一線生機。', reward: { hpPct: -0.2, karma: 25 } },
          { p: 5, text: '男子竟是沒落世家的少主，將藏在髮簪中的三枚仙玉盡數贈予你報恩。', reward: { jade: 3, karma: 25 } },
        ] },
        { label: '明知有冤仍綁去領賞', outcomes: [
          { p: 100, text: '你捏碎留影石，將他五花大綁交了出去。賞金入袋，他臨刑前卻始終盯著你。', reward: { stones: 280, karma: -30 } },
        ] },
        { label: '閃身避開', outcomes: [
          { p: 100, text: '真假難辨，你縱身躍上樹梢隱去身形，看著火把長龍從腳下呼嘯而過。', reward: {} },
        ] },
      ] },
    { id: 'flameButterfly', ring: [3, 3], src: ['gather', 'walk'], title: '焰蝶花海',
      text: '赤土盡頭竟有一片隨風搖曳的火色花海，走近才發現，那是成千上萬隻焰蝶棲在火蓮之上。蝶翼每次開合都灑下點點星火，美得令人屏息。',
      choices: [
        { label: '靜坐花海悟道', outcomes: [
          { p: 68, text: '焰蝶繞著你翩翩起舞，你在生滅明暗的火光中，悟得幾分離火真意。', reward: { xpPct: 0.03 } },
          { p: 32, text: '你一時看得入神，星火悄然落上衣袍，待回過神來，背後已燒出個大洞。', reward: { hpPct: -0.12 } },
        ] },
        { label: '闖入花海採蓮', outcomes: [
          { p: 55, text: '你以真氣護體疾行其中，摘得兩朵火蓮，身後焰蝶驚飛，如漫天流霞。', reward: { items: { fireLotus: 2 } } },
          { p: 38, text: '焰蝶受驚聚成一道火龍捲席捲而來，你連滾帶爬逃出花海，鬚髮皆焦。', reward: { hpPct: -0.25 } },
          { p: 7, text: '花海中央蝶群散開，露出一枚被萬蝶日夜溫養的離火晶，灼灼生輝。', reward: { items: { fireCrystal: 1 } } },
        ] },
      ] },

    // ───────── 第 4 圈（雪原） ─────────
    { id: 'snowMaiden', ring: [4, 4], src: ['walk'], title: '風雪琴音',
      text: '暴風雪中忽聞琴音清冷，一名素衣雪女端坐冰台撫琴，十指過處雪花凝成蝶形。她抬眸輕問：「此曲名為《寒江》，千年來無人聽完，君可願駐足？」',
      choices: [
        { label: '聽完一曲', outcomes: [
          { p: 58, text: '琴音如寒江流過心頭，洗去浮躁塵念，曲終人散時，你的修為已更上層樓。', reward: { xpPct: 0.04 } },
          { p: 36, text: '琴音越來越冷，你竟不知不覺被凍成半個雪人，奮力掙脫時四肢已然麻木。', reward: { hpPct: -0.2, buff: { stat: 'atk', value: -0.1, sec: 300 } } },
          { p: 6, text: '雪女展顏一笑，冰淚落在琴弦上，化作三枚仙玉滾到你腳邊，琴音自此而絕。', reward: { jade: 3 } },
        ] },
        { label: '以歌相和', outcomes: [
          { p: 65, text: '你的歌聲雖然粗獷，卻逗得雪女掩口輕笑，臨別贈你一朵凝霜的雪蓮。', reward: { items: { snowLotus: 2 } } },
          { p: 35, text: '雪女聽得蹙起眉頭，袖袍一揮，漫天風雪便將你連人帶歌捲出了三里之外。', reward: { hpPct: -0.12 } },
        ] },
      ] },
    { id: 'iceFishing', ring: [4, 4], src: ['gather', 'walk'], title: '寒湖獨釣',
      text: '冰封湖面上鑿著一個圓孔，旁邊插著一根無主的玉竹釣竿，魚線繃得筆直，正被水下某物一點一點往深處拖去。冰面隱隱傳來龜裂之聲。',
      choices: [
        { label: '奮力起竿', outcomes: [
          { p: 52, text: '你大喝一聲，竟釣起一只沉湖多年的木箱，箱中寒鐵礦與靈石安然無恙。', reward: { stones: 90, items: { coldIronOre: 2 } } },
          { p: 41, text: '冰面轟然碎裂，你連人帶竿栽進刺骨湖水，掙扎上岸時已凍得嘴唇發紫。', reward: { hpPct: -0.25 } },
          { p: 7, text: '鉤上掛著一塊寒氣逼人的烏黑鐵精，正是湖底千年凝成的玄冰鐵精！', reward: { items: { iceIronEssence: 1 } } },
        ] },
        { label: '剪斷魚線', outcomes: [
          { p: 85, text: '魚線一斷，湖底傳來一聲如釋重負的低鳴，幾株雪蓮順著冰孔浮了上來。', reward: { items: { snowLotus: 1 } } },
          { p: 15, text: '湖底靜默片刻，一股溫和水氣自冰孔湧出，將你周身傷勢撫平大半。', reward: { hpPct: 0.5 } },
        ] },
      ] },
    { id: 'avalanche', ring: [4, 4], src: ['kill', 'walk'], title: '雪崩將至',
      text: '頭頂雪峰傳來沉悶轟響，白浪正排山倒海般傾瀉而下。山腰處一隊採藥人渾然未覺，仍在低頭挖掘雪蓮，而你腳下便有一處足以藏身的岩洞。',
      choices: [
        { label: '衝上去示警救人', outcomes: [
          { p: 60, text: '你連拖帶拽將眾人推入岩洞，白浪從洞口呼嘯而過，採藥人含淚獻上雪蓮。', reward: { items: { snowLotus: 2 }, karma: 30 } },
          { p: 35, text: '你救下最後一人時已被雪浪吞沒，眾人徒手挖了半日，才將你從雪中刨出。', reward: { hpPct: -0.3, karma: 30 } },
          { p: 5, text: '雪崩過後山壁裸露，採藥人在新裂的岩縫中挖得一塊玄冰鐵精，執意贈你。', reward: { items: { iceIronEssence: 1 }, karma: 30 } },
        ] },
        { label: '獨自躲進岩洞', outcomes: [
          { p: 100, text: '天地間只剩轟鳴。風雪止息後你走出岩洞，山腰上已是一片死寂的潔白。', reward: { karma: -5 } },
        ] },
        { label: '待雪崩後搜刮行囊', outcomes: [
          { p: 100, text: '你從雪堆中翻出採藥人的行囊，對那隻露在雪外、仍微微顫動的手視而不見。', reward: { stones: 120, items: { snowLotus: 2 }, karma: -35 } },
        ] },
      ] },
    { id: 'frozenShip', ring: [4, 4], src: ['walk'], title: '冰川古船',
      text: '千仞冰川之中，赫然嵌著一艘巨大的古老飛舟，船帆仍保持著鼓滿的姿態，彷彿在航行途中瞬間凍結。船舷裂開一道口子，恰好容一人通過。',
      choices: [
        { label: '登船搜尋', outcomes: [
          { p: 55, text: '貨艙中堆滿了凍硬的箱籠，你撬開其中一只，裡頭是整袋未曾動用的靈石。', reward: { stones: 220 } },
          { p: 37, text: '船上禁制猶存，冰錐自四面八方激射而來，你破窗躍出，血灑雪地。', reward: { hpPct: -0.25, buff: { stat: 'def', value: -0.1, sec: 300 } } },
          { p: 8, text: '船長室的案上攤著一本凍結的航海日誌，其中夾著一枚破損的上古玉簡。', reward: { items: { jadeSlip: 1 } } },
        ] },
        { label: '拆取船身寒木', outcomes: [
          { p: 100, text: '船身以寒松木製成，千年不腐。你就地拆下幾塊尚稱完整的船板，滿載而歸。', reward: { items: { woodD: 3 } } },
        ] },
      ] },
    { id: 'snowApe', ring: [4, 4], src: ['kill', 'gather'], title: '雪猿求藥',
      text: '一頭丈高的白毛雪猿攔在路中央，你正要拔劍，牠卻噗通跪下，小心翼翼地捧出懷中一隻高燒不退的幼猿，指著你的行囊，不住地叩頭。',
      choices: [
        { label: '以雪蓮救治幼猿', cost: { item: { id: 'snowLotus', n: 1 } }, outcomes: [
          { p: 78, text: '幼猿退了燒，在你懷裡打起呼嚕。雪猿自洞中搬來一堆寒鐵礦，憨笑著推給你。', reward: { items: { coldIronOre: 3 }, karma: 20 } },
          { p: 16, text: '雪猿扛起你在雪峰間縱躍如飛，將牠珍藏的冰蠶絲塞進你手裡，這才依依道別。', reward: { items: { iceSilk: 1 }, karma: 20 } },
          { p: 6, text: '雪猿捶胸長嘯，自冰窟深處取出一塊烏光沉沉的玄冰鐵精，鄭重放在你掌心。', reward: { items: { iceIronEssence: 1 }, karma: 20 } },
        ] },
        { label: '趁機偷襲', outcomes: [
          { p: 60, text: '雪猿至死仍以身軀護住幼崽，你剝下霜毛皮、剖出妖丹，風雪聲宛如嗚咽。', reward: { items: { skinD: 2, demonCore: 1 }, karma: -30 } },
          { p: 40, text: '雪猿暴怒，一掌將你拍進雪堆，隨後抱著幼猿消失在茫茫風雪之中。', reward: { hpPct: -0.3, karma: -20 } },
        ] },
        { label: '搖頭離開', outcomes: [
          { p: 100, text: '你攤開空空的雙手，雪猿眼中的光芒黯淡下去，抱緊幼猿默默讓開了道路。', reward: {} },
        ] },
      ] },

    // ───────── 第 5 圈（雷域） ─────────
    { id: 'thunderTree', ring: [5, 5], src: ['gather'], title: '雷擊神木',
      text: '焦土中央矗立著一株通體漆黑的桃木，百道天雷輪番劈落，它卻在焦枯處不斷抽出嫩芽。若能取得一截木心，便是煉製雷屬法器的無上靈材。',
      choices: [
        { label: '趁雷歇取木心', outcomes: [
          { p: 52, text: '你掐準兩道天雷的間隙，迅速削下幾截雷紋桃木，轉身便有雷霆劈在原地。', reward: { items: { woodE: 3 } } },
          { p: 41, text: '天雷毫無預兆地提前落下，你被劈得頭髮倒豎、口吐黑煙，直挺挺倒飛出去。', reward: { hpPct: -0.3 } },
          { p: 7, text: '劍光一閃，你取得一截仍在脈動的雷擊木心，絲絲電弧在木紋間流淌不息。', reward: { items: { thunderWood: 1 } } },
        ] },
        { label: '樹下觀雷', outcomes: [
          { p: 70, text: '毀滅與新生在你眼前往復交替，你若有所悟，枯榮之道已在心中種下一粒種子。', reward: { xpPct: 0.03 } },
          { p: 30, text: '你只覺耳中轟鳴不絕，盯著雷光看得久了，眼前盡是揮之不去的白斑。', reward: { buff: { stat: 'atk', value: -0.08, sec: 240 } } },
        ] },
      ] },
    { id: 'tribulation', ring: [5, 5], src: ['kill', 'walk'], title: '渡劫之人',
      text: '劫雲壓頂，一名白髮修士正苦苦支撐最後三道天劫，護身法寶盡碎，氣息搖搖欲墜。他嘶聲高喊：「哪位道友助我一臂之力，老朽必有厚報！」',
      choices: [
        { label: '為其護法', outcomes: [
          { p: 56, text: '你替他擋下餘波，劫雲終散，老修士渡劫功成，仰天大笑，贈你重金答謝。', reward: { stones: 260, karma: 25 } },
          { p: 38, text: '天劫將你一併視作渡劫之人，雷光貫體，你重傷倒地，所幸老修士安然無恙。', reward: { hpPct: -0.3, xpPct: 0.02, karma: 25 } },
          { p: 6, text: '最後一道劫雷凝而不散，化作一枚晶瑩雷晶，老修士含笑將它推到你面前。', reward: { items: { thunderCrystal: 1 }, karma: 25 } },
        ] },
        { label: '趁虛偷襲奪寶', outcomes: [
          { p: 55, text: '你一劍刺入他的後心，老修士難以置信地回頭望你，隨即在雷光中化作飛灰。', reward: { stones: 320, karma: -40 } },
          { p: 45, text: '天道似有所感，劫雷驟然轉向朝你劈來，你抱著半只儲物袋焦頭爛額地逃走。', reward: { stones: 120, hpPct: -0.35, karma: -40 } },
        ] },
        { label: '遠遠避開', outcomes: [
          { p: 100, text: '天劫豈是兒戲，你化作遁光遠遠避開，身後雷聲如鼓，不知那人生死如何。', reward: {} },
        ] },
      ] },
    { id: 'thunderDrum', ring: [5, 5], src: ['walk'], title: '夔皮雷鼓',
      text: '孤峰之巔擺著一面丈許大鼓，鼓皮青黑，據說乃上古夔牛之皮所製。鼓旁石刻寫道：「一擊驚風雨，三擊動鬼神，非大毅力者不可擊之。」',
      choices: [
        { label: '連擊三響', outcomes: [
          { p: 45, text: '三聲鼓響震徹雲霄，雷霆應和，你渾身熱血沸騰，戰意直衝九天。', reward: { buff: { stat: 'atk', value: 0.25, sec: 600 } } },
          { p: 48, text: '第三槌尚未落下，鼓音反震便令你五臟移位，一口鮮血噴在了鼓面上。', reward: { hpPct: -0.3 } },
          { p: 7, text: '三響過後，鼓身緩緩升起，底座中滾出三枚仙玉，像是前輩留給勇者的獎賞。', reward: { jade: 3 } },
        ] },
        { label: '輕擊一響', outcomes: [
          { p: 100, text: '低沉鼓聲盪開雲霧，一道雷力在你周身流轉護持，久久沒有散去。', reward: { buff: { stat: 'def', value: 0.12, sec: 600 } } },
        ] },
      ] },
    { id: 'heroSouls', ring: [5, 5], src: ['kill', 'walk'], title: '雷域英靈',
      text: '雷光劃過，荒原上浮現出無數披甲虛影，仍在重演千年前抵禦魔潮的死戰。為首將軍的殘魂望向你，沉聲問道：「後來者，城……守住了嗎？」',
      choices: [
        { label: '告訴他：守住了', outcomes: [
          { p: 64, text: '將軍放聲大笑，千軍齊齊卸甲。虛影散盡之處，留下滿地斑駁的雷紋銅甲片。', reward: { items: { thunderCopper: 3 }, karma: 15 } },
          { p: 30, text: '將軍解下戰袍虛影披在你肩上：「往後，便拜託你們了。」戰意如潮湧入胸膛。', reward: { buff: { stat: 'atk', value: 0.18, sec: 600 }, karma: 15 } },
          { p: 6, text: '將軍欣慰闔眼，手中兵書化為實體落下，雖只餘一頁，仍透著凜然戰意。', reward: { items: { canye: 1 }, karma: 15 } },
        ] },
        { label: '以秘法收攝英魂', outcomes: [
          { p: 60, text: '你祭出法訣強行煉化英魂，精純魂力湧入識海，耳畔是千軍萬馬的怒吼。', reward: { xpPct: 0.05, karma: -35 } },
          { p: 40, text: '將軍怒目圓睜，一槍穿雲而至，千軍鐵蹄自你身上踏過，留下滿身青紫。', reward: { hpPct: -0.35, karma: -35 } },
        ] },
      ] },
    { id: 'dragonMolt', ring: [5, 5], src: ['gather', 'walk'], title: '雷蛟蛻皮',
      text: '沼澤深處，一條百丈雷蛟正痛苦地在岩石間翻滾蛻皮，舊鱗片片剝落，電光四溢。此刻牠最為虛弱，卻也最為暴躁，稍有驚動便是雷霆之怒。',
      choices: [
        { label: '潛近撿拾蛻皮', outcomes: [
          { p: 54, text: '你屏住呼吸匍匐而行，趁雷蛟翻身時捲走幾張帶著雷紋的舊皮，全身而退。', reward: { items: { skinE: 3 } } },
          { p: 41, text: '你不慎踩碎一片枯鱗，雷蛟怒吼一聲，尾巴裹著電光將你橫掃出數十丈外。', reward: { hpPct: -0.3 } },
          { p: 5, text: '舊皮之中竟夾著一片完整的蛟龍鱗，青光流轉，堅硬得連飛劍都難傷分毫。', reward: { items: { dragonScale: 1 } } },
        ] },
        { label: '遠遠觀摩', outcomes: [
          { p: 100, text: '你伏在遠處看牠褪盡舊軀、騰雲而起，對破繭重生之理多了一分體會。', reward: { xpPct: 0.02 } },
        ] },
      ] },

    // ───────── 第 6 圈（火山） ─────────
    { id: 'lavaTurtle', ring: [6, 6], src: ['kill', 'walk'], title: '負山火龜',
      text: '腳下的山丘忽然緩緩移動，你這才驚覺自己正站在一隻巨大火龜的背上。龜殼縫隙間結滿晶亮礦石，老龜慢悠悠地回過頭，用磨盤大的眼睛打量你。',
      choices: [
        { label: '替牠敲去背上礦瘤', outcomes: [
          { p: 63, text: '老龜舒服得直哼哼，任由你把敲下來的熔金石統統帶走，還馱了你一程。', reward: { items: { moltenGold: 2 } } },
          { p: 30, text: '你一鎬敲中牠的癢處，老龜渾身一抖，將你甩進滾燙的火山灰裡。', reward: { hpPct: -0.2 } },
          { p: 7, text: '最大的礦瘤中裹著一塊星光點點的隕鐵，老龜眨眨眼，示意你儘管拿走。', reward: { items: { starIron: 1 } } },
        ] },
        { label: '在龜背打坐', outcomes: [
          { p: 80, text: '龜息悠長，地火溫厚，你隨著它的吐納運轉周天，修為穩穩增進了一截。', reward: { xpPct: 0.03 } },
          { p: 20, text: '老龜竟沉入熔岩湖泡起了澡，你跳得雖快，鞋底仍被燒了個精光。', reward: { hpPct: -0.15 } },
        ] },
      ] },
    { id: 'madAlchemist', ring: [6, 6], src: ['walk'], title: '丹癡藥人',
      text: '火山腹地的丹房裡，一名雙目赤紅的丹師正守著爐火狂笑，牆邊鐵籠關著數名試藥的「藥人」，個個面色青紫。丹師招手道：「來得正好，新丹出爐了！」',
      choices: [
        { label: '砸爐救人', outcomes: [
          { p: 58, text: '你一劍劈開丹爐，趁亂放出所有藥人，又從丹師的櫃中取走不義之財。', reward: { stones: 260, karma: 30 } },
          { p: 36, text: '丹爐轟然炸裂，烈焰吞沒丹房，你以身護住藥人衝了出來，後背一片焦灼。', reward: { hpPct: -0.3, karma: 30 } },
          { p: 6, text: '爐灰之中滾出一枚完好無損的凝元丹，獲救的藥人們一致要你收下。', reward: { items: { ningyuan: 1 }, karma: 30 } },
        ] },
        { label: '替丹師抓人換丹', outcomes: [
          { p: 100, text: '你將兩名過路散修騙入丹房，丹師拋來兩枚洗髓丹，鐵籠隨即哐噹一聲落鎖。', reward: { items: { xisui: 2 }, karma: -40 } },
        ] },
        { label: '試服新丹', outcomes: [
          { p: 45, text: '丹藥雖來路不正，藥力卻著實霸道，你渾身筋骨噼啪作響，修為暴漲一截。', reward: { xpPct: 0.05 } },
          { p: 55, text: '腹中如吞炭火，你面色由紅轉青再轉紫，丹師在旁興奮地振筆疾書。', reward: { hpPct: -0.3, buff: { stat: 'def', value: -0.15, sec: 300 } } },
        ] },
      ] },
    { id: 'fireChild', ring: [6, 6], src: ['gather', 'walk'], title: '火靈童子',
      text: '一個渾身冒著小火苗的胖娃娃蹲在岩石後抽噎，原是剛化形的地火精靈，與家人走散了。他吸著鼻子拉住你的衣角，衣角立刻燒出一個小洞。',
      choices: [
        { label: '送他回地火深處', outcomes: [
          { p: 70, text: '火靈一家圍著你又唱又跳，將幾塊熔金石搓得圓滾滾的，塞滿你的行囊。', reward: { items: { moltenGold: 2 }, karma: 20 } },
          { p: 24, text: '地火深處酷熱難當，你被烤得頭昏眼花，胖娃娃在你臉上親了一口，更燙了。', reward: { hpPct: -0.15, items: { lavaCore: 1 }, karma: 20 } },
          { p: 6, text: '火靈族長取出珍藏的赤金鳳羽，插在你的髮間，胖娃娃拍著小手直叫好看。', reward: { items: { phoenixFeather: 1 }, karma: 20 } },
        ] },
        { label: '煉化成火種', outcomes: [
          { p: 65, text: '娃娃的哭聲在法訣中漸漸微弱，化作一縷精純離火，融入了你的丹田。', reward: { xpPct: 0.05, karma: -35 } },
          { p: 35, text: '地底傳來撕心裂肺的怒吼，熔岩巨掌破土拍下，火靈一族對你恨之入骨。', reward: { hpPct: -0.35, karma: -35 } },
        ] },
      ] },
    { id: 'volcanoMiners', ring: [6, 6], src: ['kill', 'gather'], title: '礦奴之困',
      text: '地面劇烈震顫，火山即將噴發。礦洞中數十名礦奴仍被鐵鍊鎖著，監工卻只顧往飛舟上搬運熔金石，還衝你喊道：「幫忙搬貨，分你三成！」',
      choices: [
        { label: '斬斷鐵鍊救礦奴', outcomes: [
          { p: 62, text: '你劍斷百鍊，領著眾人逃出生天。礦奴們將藏在鞋底的靈石湊成一捧謝你。', reward: { stones: 180, karma: 35 } },
          { p: 38, text: '熔岩已湧至洞口，你撐起護罩讓眾人先走，自己最後一個衝出，渾身灼傷。', reward: { hpPct: -0.3, stones: 80, karma: 35 } },
        ] },
        { label: '幫監工搬貨', outcomes: [
          { p: 78, text: '飛舟滿載而起，你分得一份熔金石與靈石。下方礦洞，轉眼便被火海淹沒。', reward: { stones: 200, items: { moltenGold: 2 }, karma: -35 } },
          { p: 22, text: '飛舟超載墜落半山，你摔得七葷八素，只從殘骸裡扒拉出一塊熔金石。', reward: { hpPct: -0.25, items: { moltenGold: 1 }, karma: -35 } },
        ] },
      ] },
    { id: 'runningGinseng', ring: [6, 6], src: ['gather'], title: '赤陽參娃',
      text: '你剛撥開火山灰，便見一株赤陽參長出小手小腳，扭頭看了你一眼，撒腿就跑。它身後跟著一串小參苗，跑得跌跌撞撞，頭頂的紅果叮噹作響。',
      choices: [
        { label: '拔腿就追', outcomes: [
          { p: 55, text: '你追了三座山頭，參娃累得癱倒，乖乖抖落幾段參鬚，央求你就此放過。', reward: { items: { sunGinseng: 2 } } },
          { p: 45, text: '參娃靈活地鑽進岩縫，你一頭撞上滾燙石壁，額頭登時腫起一個大包。', reward: { hpPct: -0.15 } },
        ] },
        { label: '繫紅繩設陷阱', cost: { stones: 80 }, outcomes: [
          { p: 82, text: '老辦法果然管用，參娃被紅繩纏了個結實，你剪下參鬚後便鬆繩放了它。', reward: { items: { sunGinseng: 2 } } },
          { p: 12, text: '紅繩只套住一株小參苗，它淚眼汪汪地望著你，你嘆口氣，只取了一段參鬚。', reward: { items: { sunGinseng: 1 } } },
          { p: 6, text: '參娃為了脫身，指點你挖開腳下灰土，裡頭竟埋著一塊天外星辰鐵。', reward: { items: { starIron: 1 } } },
        ] },
      ] },

    // ───────── 第 7 圈（仙境） ─────────
    { id: 'cloudWhale', ring: [7, 7], src: ['walk'], title: '雲海鯤影',
      text: '雲海翻湧，一頭遮天蔽日的巨鯤破雲而出，背上隱約可見亭台樓閣的殘影。牠自你頭頂緩緩游過，長鳴悠遠，似在邀人同遊九萬里長空。',
      choices: [
        { label: '縱身躍上鯤背', outcomes: [
          { p: 54, text: '你立於鯤背俯瞰萬里河山，胸中塊壘盡消，心境與修為俱是更進一步。', reward: { xpPct: 0.04 } },
          { p: 39, text: '巨鯤猛然翻身潛入雲底，你自萬丈高空墜落，撞斷三棵仙松才止住去勢。', reward: { hpPct: -0.3 } },
          { p: 7, text: '你在鯤背的殘破樓閣中尋得四枚仙玉，匾額上依稀可辨「逍遙」二字。', reward: { jade: 4 } },
        ] },
        { label: '以長嘯應和', outcomes: [
          { p: 100, text: '巨鯤似是聽懂了你的嘯聲，噴出漫天靈雨，沐浴其中，悟道之速倍增。', reward: { hpPct: 0.4, buff: { stat: 'cultivate', value: 0.2, sec: 600 } } },
        ] },
      ] },
    { id: 'fallenFairy', ring: [7, 7], src: ['kill', 'walk'], title: '謫仙墜塵',
      text: '一名羽衣染血的謫仙自雲端墜落，仙骨盡斷，懷中緊緊護著一盞將熄的魂燈。天際數道黑氣正急速逼近，她虛弱地說：「求你……護住這盞燈。」',
      choices: [
        { label: '挺身護燈', outcomes: [
          { p: 60, text: '你與黑氣苦戰至天明，魂燈重燃，謫仙恢復些許仙力，以靈石厚贈相謝。', reward: { stones: 280, karma: 35 } },
          { p: 34, text: '黑氣蝕體，你半跪在地仍未退後一步，直到援兵趕至，謫仙為你深深一拜。', reward: { hpPct: -0.3, xpPct: 0.03, karma: 35 } },
          { p: 6, text: '魂燈大放光明，燈焰中凝出一塊輕若無物的九天玄金，緩緩落入你的掌心。', reward: { items: { skyGold: 1 }, karma: 35 } },
        ] },
        { label: '奪燈獻給黑氣', outcomes: [
          { p: 65, text: '黑氣中傳來沙啞怪笑，一袋靈石拋落腳邊。謫仙眼中的光，比魂燈熄得更早。', reward: { stones: 360, karma: -45 } },
          { p: 35, text: '黑氣吞了魂燈，順道也咬了你一口，陰毒入骨，令你周身真氣滯澀難行。', reward: { stones: 150, hpPct: -0.25, buff: { stat: 'atk', value: -0.12, sec: 300 }, karma: -45 } },
        ] },
      ] },
    { id: 'jadeRabbit', ring: [7, 7], src: ['gather'], title: '玉兔搗藥',
      text: '月華如水的林間，一隻玉兔正抱著玉杵賣力搗藥，耳朵一抖一抖。牠見你手中提著藥鋤，眼睛一亮，將玉杵往你跟前一推，示意你來替班。',
      choices: [
        { label: '接過玉杵搗藥', outcomes: [
          { p: 68, text: '你搗得腰痠背痛，玉兔嘗了嘗藥粉，滿意地點頭，分你一株九葉仙芝。', reward: { items: { nineLeafZhi: 1 } } },
          { p: 25, text: '你力道過猛，一杵將玉臼敲出裂縫，玉兔氣得連蹬你好幾腳，腳腳見紅。', reward: { hpPct: -0.15 } },
          { p: 7, text: '藥粉凝成一枚渾圓丹丸，玉兔大方地推給你，竟是珍稀無比的凝元丹！', reward: { items: { ningyuan: 1 } } },
        ] },
        { label: '奉上仙芝入藥', cost: { item: { id: 'nineLeafZhi', n: 1 } }, outcomes: [
          { p: 92, text: '玉兔喜得原地蹦跳，搗好靈藥後分你一碗，飲下只覺通體舒泰、靈光乍現。', reward: { hpPct: 1, xpPct: 0.05 } },
          { p: 8, text: '玉兔感動得紅了眼眶，從月影裡刨出五枚仙玉，一枚一枚數進你的手心。', reward: { jade: 5 } },
        ] },
      ] },
    { id: 'heartStair', ring: [7, 7], src: ['walk'], title: '問心天梯',
      text: '九百九十九級白玉階懸於虛空，每一級都映出你過往的一幕。階前石碑僅刻四字：「問心無愧」。階旁另有一條雲中小徑，似可直達頂端。',
      choices: [
        { label: '逐級而上，直面過往', outcomes: [
          { p: 60, text: '你一步一叩問，悔過往之失、守來日之善，登頂時天光灑落，道心圓融。', reward: { xpPct: 0.04, karma: 15 } },
          { p: 34, text: '行至半途，舊日心結化作千鈞重擔，你力竭滾落階下，卻已看清自己幾分。', reward: { hpPct: -0.2, karma: 10 } },
          { p: 6, text: '階頂玉台上靜置著一頁功法殘頁，墨跡猶新，彷彿一直在等你前來。', reward: { items: { canye: 1 }, karma: 15 } },
        ] },
        { label: '抄小徑登頂', outcomes: [
          { p: 50, text: '你避過重重考驗登上階頂，取走玉台上供奉的靈石，石碑卻無聲裂開一道縫。', reward: { stones: 240, karma: -15 } },
          { p: 50, text: '小徑行至半途忽然消散，你一腳踏空，耳邊傳來一聲意味深長的輕笑。', reward: { hpPct: -0.3, karma: -10 } },
        ] },
      ] },
    { id: 'voidRift', ring: [7, 7], src: ['kill', 'gather'], title: '虛空裂隙',
      text: '半空中無聲綻開一道漆黑裂隙，邊緣流淌著七彩霞光，不時有奇異碎礦從中飄落。裂隙正緩緩癒合，深處似乎有什麼東西，也在注視著你。',
      choices: [
        { label: '探手入裂隙', outcomes: [
          { p: 53, text: '你抓住一把冰涼之物猛然抽手，攤開一看，竟是幾塊星光流轉的星隕礦。', reward: { items: { starOre: 3 } } },
          { p: 40, text: '裂隙深處有東西反握住你的手，你拚盡全力掙脫，整條手臂已血肉模糊。', reward: { hpPct: -0.3, buff: { stat: 'atk', value: -0.1, sec: 300 } } },
          { p: 7, text: '你撈出一塊沉甸甸的星辰鐵，裂隙隨即合攏，彷彿從未在世間出現過。', reward: { items: { starIron: 1 } } },
        ] },
        { label: '以靈石布陣封印', cost: { stones: 100 }, outcomes: [
          { p: 88, text: '陣成之際裂隙緩緩閉合，逸散的虛空之力化作精純靈氣，盡數歸你所有。', reward: { xpPct: 0.04 } },
          { p: 12, text: '裂隙被陣法強行壓合，吐出兩塊星隕礦，叮噹滾落在你布下的陣眼旁。', reward: { items: { starOre: 2 } } },
        ] },
      ] },
  ]
  const advEvent = (id) => ADV_EVENTS.find((e) => e.id === id) || null
  const advRingOk = (ev, ring) => ev.ring[0] === 0 || (ring >= ev.ring[0] && ring <= ev.ring[1])
  // 載入時檢查事件資料，寫錯（道具不存在、增益種類錯、機率不合法…）就直接報錯，方便擴充時發現
  ;(function advSelfCheck() {
    const ids = new Set()
    const bad = (ev, msg) => { throw new Error('ADV_EVENTS「' + ev.id + '」：' + msg) }
    for (const ev of ADV_EVENTS) {
      if (!/^[A-Za-z0-9]+$/.test(ev.id) || ids.has(ev.id)) bad(ev, 'id 重複或格式錯誤')
      ids.add(ev.id)
      if (!Array.isArray(ev.ring) || ev.ring.length !== 2 || ev.ring[0] > ev.ring[1] || ev.ring[1] > 7 || ev.ring[0] < 0) bad(ev, 'ring 錯誤')
      if (!Array.isArray(ev.src) || !ev.src.length || ev.src.some((x) => !ADV_SRC_CHANCE[x])) bad(ev, 'src 錯誤')
      if (!Array.isArray(ev.choices) || ev.choices.length < 1 || ev.choices.length > 3) bad(ev, 'choices 數量錯誤')
      const rings = ev.ring[0] === 0 ? [1, 2, 3, 4, 5, 6, 7] : Array.from({ length: ev.ring[1] - ev.ring[0] + 1 }, (_, i) => ev.ring[0] + i)
      const chkItem = (tok) => { for (const r of rings) if (!ITEMS[advItemId(tok, r)]) bad(ev, '道具 ' + tok + ' 不存在（第 ' + r + ' 圈）') }
      for (const c of ev.choices) {
        if (c.cost && c.cost.item) chkItem(c.cost.item.id)
        if (!Array.isArray(c.outcomes) || !c.outcomes.length || c.outcomes.some((o) => !(o.p > 0))) bad(ev, '「' + c.label + '」的 outcomes 錯誤')
        for (const o of c.outcomes) {
          const rw = o.reward || {}
          for (const tok of Object.keys(rw.items || {})) chkItem(tok)
          if (rw.buff && (!BUFF_LABELS[rw.buff.stat] || !rw.buff.value || !(rw.buff.sec > 0))) bad(ev, 'buff 錯誤')
          if (rw.xpPct != null && !(rw.xpPct > 0 && rw.xpPct <= 0.05)) bad(ev, 'xpPct 超出範圍')
          if (rw.stoneLossPct != null && !(rw.stoneLossPct > 0 && rw.stoneLossPct <= 0.1)) bad(ev, 'stoneLossPct 超出範圍')
        }
      }
    }
  })()

  // 清理存檔中的奇遇狀態
  function cleanAdv(raw) {
    const a = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {}
    const day = typeof a.day === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(a.day) ? a.day : ''
    const n = Math.min(ADV.dailyMax, Math.max(0, Math.floor(Number(a.n) || 0)))
    let pending = null
    const p = a.pending
    if (p && typeof p === 'object' && advEvent(p.id) && Number.isInteger(p.ring) && p.ring >= 1 && p.ring <= 7 && Number.isFinite(p.at) && Number.isFinite(p.exp)) pending = { id: p.id, ring: p.ring, at: p.at, exp: p.exp }
    const seen = {}
    if (a.seen && typeof a.seen === 'object') for (const [id, c] of Object.entries(a.seen)) if (advEvent(id) && Number.isFinite(c) && c > 0) seen[id] = Math.min(1e6, Math.floor(c))
    // last：最近一次奇遇的結果（選填，供前端在視窗內顯示結果）
    const l = a.last
    const last = l && typeof l === 'object' && typeof l.text === 'string'
      ? { id: String(l.id || ''), title: String(l.title || ''), label: String(l.label || ''), text: l.text, notes: Array.isArray(l.notes) ? l.notes.map(String) : [], tone: l.tone === 'danger' ? 'danger' : 'gold', at: Number(l.at) || 0 }
      : null
    return { day, n, pending, seen, last }
  }
  // 取得（並補齊）存檔中的奇遇狀態：舊存檔沒有 adv 欄位時也能用
  function advState(s) {
    s.adv = cleanAdv(s.adv)
    s.karma = clampKarma(s.karma)
    return s.adv
  }
  // 過期（或事件已不存在）的 pending 清掉，等同放棄
  function advExpire(s, now) {
    const a = s.adv
    if (!a || !a.pending) return
    if (!advEvent(a.pending.id) || !(now <= a.pending.exp)) a.pending = null
  }
  // 選項花費（已依圈數換算）
  function advCost(c, ring) {
    if (!c.cost) return null
    const o = {}
    if (c.cost.stones) o.stones = Math.round(c.cost.stones * advRingMul(ring))
    if (c.cost.item) { const id = advItemId(c.cost.item.id, ring); o.item = { id, n: c.cost.item.n || 1, name: ITEMS[id].name } }
    o.text = [o.stones ? `靈石 ${o.stones}` : '', o.item ? `${o.item.name} × ${o.item.n}` : ''].filter(Boolean).join('、')
    return o
  }
  // 給前端的奇遇資料：pending 附上事件標題、內文與選項
  function advPublic(s) {
    const a = cleanAdv(s.adv)
    const pd = a.pending, ev = pd && advEvent(pd.id)
    return {
      day: a.day, n: a.n, max: ADV.dailyMax, seen: a.seen, last: a.last,
      pending: ev ? { id: pd.id, ring: pd.ring, at: pd.at, exp: pd.exp, title: ev.title, text: ev.text,
        choices: ev.choices.map((c) => ({ label: c.label, cost: advCost(c, pd.ring) })) } : null,
    }
  }

  // 擲骰觸發奇遇。觸發時設定並回傳 s.adv.pending，否則回傳 null
  function advRoll(s, src, ring, now = Date.now(), rnd = Math.random) {
    if (!ADV_SRC_CHANCE[src] || !Number.isInteger(ring) || ring < 1 || ring > 7) return null
    const a = advState(s)
    const day = advDay(now)
    if (a.day !== day) { a.day = day; a.n = 0 }
    advExpire(s, now)
    if (a.pending || a.n >= ADV.dailyMax) return null
    if (!(rnd() < ADV[ADV_SRC_CHANCE[src]])) return null
    const pool = ADV_EVENTS.filter((e) => e.src.includes(src) && advRingOk(e, ring))
    if (!pool.length) return null
    const w = pool.map((e) => 1 / (1 + (a.seen[e.id] || 0)))   // 遇過越多次，權重越低
    let r = rnd() * w.reduce((x, y) => x + y, 0), ev = pool[0]
    for (let i = 0; i < pool.length; i++) { r -= w[i]; if (r < 0) { ev = pool[i]; break } }
    a.pending = { id: ev.id, ring, at: now, exp: now + ADV.expireMs }
    a.n++
    return a.pending
  }

  // 套用奇遇結果，回傳 { notes: 獲得／損失文字, bad: 是否含負面效果 }
  function advApply(s, rw, ring, out) {
    const notes = []
    let bad = false
    if (rw.stoneLossPct > 0) {   // 被搶：最多扣目前靈石 10%，且不超過 200×圈數
      const loss = Math.min(Math.floor(s.stones * Math.min(0.1, rw.stoneLossPct)), 200 * ring)
      if (loss > 0) { s.stones -= loss; notes.push(`靈石 −${loss}`) }
      bad = true
    }
    if (rw.stones) { const v = Math.round(rw.stones * advRingMul(ring)); s.stones += v; notes.push(`靈石 +${v}`) }
    for (const [tok, n] of Object.entries(rw.items || {})) {
      const id = advItemId(tok, ring), q = advItemQty(id, n, ring)
      addItem(s, id, q); notes.push(`${ITEMS[id].name} × ${q}`)
    }
    if (rw.jade) { s.jade += rw.jade; notes.push(`仙玉 +${rw.jade}`) }
    if (rw.xpPct > 0) {   // 目前境界所需修為的百分比（最多 5%），不超過圓滿
      const req = required(s), v = Math.round(req * Math.min(0.05, rw.xpPct) * 100) / 100
      const before = s.xp
      s.xp = Math.min(req, s.xp + v)
      notes.push(`修為 +${Math.round((s.xp - before) * 100) / 100}`)
    }
    if (rw.hpPct) {
      const mx = maxHp(s), before = s.hp
      if (rw.hpPct > 0) { s.hp = Math.min(mx, s.hp + Math.round(mx * rw.hpPct)); notes.push(`氣血 +${s.hp - before}`) }
      else { s.hp = Math.max(1, s.hp - Math.round(mx * Math.min(1, -rw.hpPct))); notes.push(`氣血 −${Math.max(0, before - s.hp)}`); bad = true }   // 絕不致死
    }
    if (rw.buff) {
      const b = rw.buff, label = BUFF_LABELS[b.stat] || b.stat
      if (b.value > 0) { addBuff(s, b.stat, b.value, b.sec); notes.push(`${label} +${Math.round(b.value * 100)}%（${b.sec} 息）`) }
      else { addDebuff(s, b.stat, -b.value, b.sec); notes.push(`${label} −${Math.round(-b.value * 100)}%（${b.sec} 息）`); bad = true }
    }
    if (rw.karma) { karmaAdd(s, rw.karma, out); notes.push(`善惡值 ${rw.karma > 0 ? '+' : '−'}${Math.abs(rw.karma)}（${karmaText(s.karma)}）`) }
    return { notes, bad }
  }

  /* ---------- 存檔：建立、舊格式轉換、傳給前端的版本 ---------- */
  const validItemId = id => typeof id === 'string' && Object.prototype.hasOwnProperty.call(ITEMS, id)
  const GEAR_LOOKS = Object.freeze({
    thunderSpear: 'w11', cloudFan: 'w12',
    ironSword: 'w1', fireBlade: 'w2', thunderSword: 'w3', chaosSword: 'w4', qingshuangSword: 'w5',
    xuehunBlade: 'w6', yushouWhip: 'w7', jadeSword: 'w8', frostSword: 'w9', sunSword: 'w10',
    hideRobe: 'a1', scaleArmor: 'a2', dragonArmor: 'a3', ancientArmor: 'a4',
    wanjianRobe: 'a5', danhuoRobe: 'a6', arhatCassock: 'a7', xuehaiArmor: 'a8',
    yushouArmor: 'a9', waterArmor: 'a10', silkRobe: 'a11', sunArmor: 'a12'
  })

  function gearLook(equipped) {
    if (!equipped || typeof equipped !== 'object') return ''
    try {
      if (Array.isArray(equipped)) return ''
      const codes = []
      let weaponQuality = 0
      for (const slot of ['weapon', 'armor']) {
        if (!Object.hasOwn(equipped, slot)) continue
        const id = equipped[slot]
        if (!validItemId(id) || ITEMS[id].equip?.slot !== slot) continue
        const base = ITEMS[id].base || id
        if (!Object.hasOwn(GEAR_LOOKS, base)) continue
        codes.push(GEAR_LOOKS[base])
        if (slot === 'weapon') weaponQuality = ITEMS[id].quality
      }
      if (weaponQuality) codes.push('q' + weaponQuality)
      return codes.join('.')
    } catch {
      return ''
    }
  }

  const cleanLocked = ids => Array.isArray(ids) ? [...new Set(ids.filter(validItemId))] : []
  const isLocked = (s, id) => validItemId(id) && Array.isArray(s.locked) && s.locked.includes(id)

  function newSave() {
    const s = { codex: cleanCodex(), title: '', fate: {}, tools: cleanTools(), life: cleanLife(), story: { i: 0, on: false, n: 0 }, fmt: SAVE_FMT, realm: 0, layer: 1, xp: 120, hp: 220, mp: 86, stones: 1000, jade: 1,
      locked: [], inventory: { qi: 5, foundation: 2, spiritGrass: 3, commonEgg: 1, commonFeed: 5 },
      sect: '', contribution: 0, attrs: {}, learned: {}, res: { key: 'cycle', n: 0 }, shield: { v: 0, left: 0 }, mastery: {}, masteryDay: { day: advDay(Date.now()), pts: {} }, heart: 'heartCycle', skillVer: 1, quests: {}, questCd: {}, buffs: {}, debuffs: {}, adv: cleanAdv(null), karma: 0, breakBonus: 0, cooldowns: {},
      pets: [], activePet: null, equipped: {}, secluded: false, selectedLocation: null, battle: null, cave: null, look: null, sectWin: null, casual: cleanCasual(null), mijing: cleanMijing(null), sectDonate: cleanSectDonate(null), acc: { hp: 0, mp: 0 }, t: 0, v: 0 }
    if (skillsEnabled) cleanArts(s)
    return s
  }
  const N = (c) => c.charCodeAt(0) - 97
  // 第一階段以前的存檔把靈寵、任務、功法、屬性、裝備編碼在 inventory 的 zq 開頭欄位裡，這裡解開成正式欄位
  // 退宗與讀取舊存檔時保留已接取的主線，重新入宗即可再次達成。
  function resetJoinSectProgress(s) {
    const st = s.story
    if (st.on && STORY[st.i].goal.type === 'joinSect') st.n = 0
  }

  function migrate(raw) {
    const s = Object.assign(newSave(), raw || {})
    s.locked = cleanLocked(s.locked)
    s.codex = cleanCodex(s.codex)
    s.karma = clampKarma(s.karma)   // 【奇遇】善惡值要先清理，稱號檢查才準
    s.adv = cleanAdv(s.adv)
    if (!titlesOf(s).includes(s.title)) s.title = ''
    const st = s.story && typeof s.story === 'object' && !Array.isArray(s.story) ? s.story : {}
    let i = Math.min(STORY.length, Math.max(0, Math.floor(Number(st.i) || 0)))
    if (s.caveGift !== true) delete s.caveGift
    else if (i === 11) i = 12 // 舊版讀檔會把已完成的進度限制在第 11 關
    const on = i < STORY.length && st.on === true
    const n = on ? Math.min(STORY[i].goal.qty, Math.max(0, Math.floor(Number(st.n) || 0))) : 0
    s.story = { i, on, n }
    for (const k of ['inventory', 'attrs', 'learned', 'quests', 'questCd', 'buffs', 'debuffs', 'cooldowns', 'equipped']) if (!s[k] || typeof s[k] !== 'object' || Array.isArray(s[k])) s[k] = {}
    for (const [k, b] of Object.entries(s.debuffs)) if (!BUFF_LABELS[k] || !b || !(b.value > 0) || !(b.left > 0)) delete s.debuffs[k]
    if (!Array.isArray(s.pets)) s.pets = []
    if (!raw || (raw.fmt !== 2 && raw.fmt !== SAVE_FMT)) {   // 依「原始資料」判斷是否為舊格式（s 已被新存檔預設值填過）
      const inv = s.inventory
      for (const [k, v] of Object.entries(inv)) {
        if (k.startsWith('zqpet')) {
          const body = k.slice(5), tpl = PET_TEMPLATES.find((t) => t.id === body.slice(9))
          if (tpl && s.pets.length < MAX_PETS) {
            const cap = PET_GRADES[tpl.grade].cap
            const p = { uid: body.slice(3, 9), tpl: tpl.id, grade: tpl.grade, realm: Math.min(cap, Math.max(0, N(body[0]))), layer: Math.min(MAX_LAYER, Math.max(1, N(body[1]) + 1)), xp: Number(v) || 0, cap }
            s.pets.push(p)
            if (body[2] === 'y') s.activePet = p.uid
          }
        } else if (k.startsWith('zqqst')) s.quests[k.slice(5)] = Number(v) || 0
        else if (k.startsWith('zqqcd')) s.questCd[k.slice(5)] = (Number(v) || 0) * 60000
        else if (k.startsWith('zqskl')) s.learned[k.slice(5)] = true
        else if (k.startsWith('zqstat')) { const st = k.slice(6); if (STAT_META[st]) s.attrs[st] = Math.min(STAT_CAP, Math.max(0, Number(v) || 0)) }
        else if (k.startsWith(EQUIP_KEY)) { const id = k.slice(EQUIP_KEY.length), eq = ITEMS[id] && ITEMS[id].equip; if (eq && Number(v) > 0 && !s.equipped[eq.slot]) s.equipped[eq.slot] = id }
        else continue
        delete inv[k]
      }
    }
    s.fmt = SAVE_FMT
    // 清理：不存在的道具、功法、靈寵；失效的宗門
    for (const [id, q] of Object.entries(s.inventory)) if (!ITEMS[id] || !(q > 0)) delete s.inventory[id]
    for (const id of Object.keys(s.learned)) if (!SKILLS.some((k) => k.id === id && k.grade === 'advanced')) delete s.learned[id]
    for (const [slot, id] of Object.entries(s.equipped)) if (!ITEMS[id] || !ITEMS[id].equip || ITEMS[id].equip.slot !== slot) delete s.equipped[slot]
    s.pets = s.pets.filter((p) => p && PET_TEMPLATES.some((t) => t.id === p.tpl)).slice(0, MAX_PETS)
    if (!s.pets.some((p) => p.uid === s.activePet)) s.activePet = null
    if (!sectOf(s)) { s.sect = ''; s.contribution = 0; s.quests = {}; resetJoinSectProgress(s) }
    if (skillsEnabled) cleanArts(s)
    cleanMastery(s, !raw || raw.skillVer !== 1)
    for (const qid of Object.keys(s.quests)) { const q = findQuest(s, qid); if (!q || q.type !== 'kill') delete s.quests[qid] }
    s.realm = Math.min(REALMS.length - 1, Math.max(0, Math.floor(Number(s.realm) || 0)))
    s.layer = Math.min(MAX_LAYER, Math.max(1, Math.floor(Number(s.layer) || 1)))
    for (const k of ['xp', 'hp', 'mp', 'stones', 'jade', 'contribution', 'breakBonus']) s[k] = Math.max(0, Number(s[k]) || 0)
    s.xp = Math.min(s.xp, required(s)); s.hp = Math.min(s.hp, maxHp(s)); s.mp = Math.min(s.mp, maxMp(s))
    resetResource(s, true)
    const left = count(s.shield?.left, Number.MAX_SAFE_INTEGER)
    const v = left ? count(s.shield?.v, Math.floor(maxHp(s)*T.cap)) : 0
    s.shield = { v, left: v ? left : 0 }
    if (!s.acc || typeof s.acc !== 'object') s.acc = { hp: 0, mp: 0 }
    s.tools = cleanTools(s.tools)
    s.life = cleanLife(s.life)
    s.fate = cleanFate(s)
    s.cave = cleanCave(s.cave, s)
    s.look = cleanLook(s.look)
    if (!findOutfit(s.outfit)) delete s.outfit
    if (s.look25 && s.look && s.look[0] === 'm' && s.look[6] === '1') s.look25 = 1
    else delete s.look25
    s.sectWin = cleanSectWin(s.sectWin)   // 宗門爭鋒冠軍紀錄
    s.casual = cleanCasual(s.casual)   // 【休閒模式】
    s.mijing = cleanMijing(s.mijing)   // 【小秘境】每日次數
    s.sectDonate = cleanSectDonate(s.sectDonate)   // 【宗門共建】今天從捐獻得到的貢獻
    // 【停用回合制秘境】舊存檔若還在回合制戰鬥或秘境中，一律清掉
    s.battle = null; s.selectedLocation = null
    return s
  }
  // 傳給前端的狀態（回合制戰鬥補上妖獸完整資料，方便顯示）
  function publicSave(s) {
    const o = { v: s.v || 0, gm: !!s.gm }
    if (s.cave) fitJobs(s.cave, s)   // 【洞府】前端一律拿到陣列格式的爐位與排程
    for (const k of STATE_KEYS) if ((k !== 'arts' && k !== 'secret') || k in s) o[k] = s[k]
    o.cave = s.cave || null
    o.locked = cleanLocked(s.locked)
    o.look = s.look || null
    o.look25 = s.look25 || null
    o.casual = cleanCasual(s.casual)   // 【休閒模式】
    o.mijing = cleanMijing(s.mijing)   // 【小秘境】前端用 mijingLeft(state, now) 顯示剩餘次數
    o.sectDonate = cleanSectDonate(s.sectDonate)   // 【宗門共建】前端用 sectDonateLeft(state, now) 顯示今天還能得多少貢獻
    o.debuffs = s.debuffs || {}
    o.karma = clampKarma(s.karma)
    o.adv = advPublic(s)   // 【奇遇】pending 附上標題、內文、選項（已依圈數換算）供前端直接顯示
    if (s.battle) { const loc = findLoc(s.battle.loc), m = loc && loc.monsters.find((x) => x.id === s.battle.mon); o.battle = m ? { monster: m, monsterHp: s.battle.monsterHp, log: s.battle.log } : null }
    return JSON.parse(JSON.stringify(o))
  }

  /* ---------- 回合制戰鬥 ---------- */
  const battleMon = (s) => { const b = s.battle, loc = b && findLoc(b.loc); return loc ? loc.monsters.find((m) => m.id === b.mon) || null : null }
  function battleLog(s, text) { s.battle.log.unshift(text); if (s.battle.log.length > 6) s.battle.log.pop() }
  function playerAtkRange(s) {
    const base = Math.round((8 + s.realm * 10 + s.layer * 2) * (1 + sectBonus(s, 'atk') + buffVal(s, 'atk')))
    const v = Math.round(base * 0.3)
    return [Math.max(1, base - v), base + v]
  }
  function monsterTurn(s, out) {
    const m = battleMon(s)
    const mitigation = Math.round(s.realm * 2 * hpRatio(s))
    const reduce = Math.min(0.8, sectBonus(s, 'def') + buffVal(s, 'def'))
    const d = Math.max(1, Math.round((randomInt(m.atkMin, m.atkMax) - mitigation) * (1 - reduce)))
    s.hp = Math.max(0, s.hp - d)
    battleLog(s, `「${m.name}」反擊，你受到 ${d} 點傷害。`)
    if (s.hp <= 0) { defeat(s, out); return true }
    return false
  }
  function defeat(s, out) {
    const m = battleMon(s)
    log(out, `不敵「${m ? m.name : '妖獸'}」，你身受重傷，狼狽撤退。`, 'danger')
    s.hp = Math.max(1, Math.round(maxHp(s) * 0.2))
    const lossText = deathXpLoss(s)
    s.selectedLocation = null; s.battle = null
    log(out, `傷重撤出秘境：${lossText}，門票作廢，再次進入須重新購票。`, 'danger')
  }
  function victory(s, out) {
    const m = battleMon(s)
    const exp = xpGain(s, casualXp(s, m.exp * (1 + sectBonus(s, 'exp'))))
    s.xp = Math.min(required(s), s.xp + exp)
    const loot = rollLoot(s, m)
    loot.forEach((l) => addItem(s, l.item, l.qty))
    log(out, `擊敗「${m.name}」，獲得 ${exp} 點修為${loot.length ? `，拾取 ${lootText(loot)}` : ''}。`, 'success')
    if (loot.some((l) => l.item === 'advancedEgg')) log(out, '妖獸巢穴中竟藏著一顆高級靈獸蛋！', 'gold')
    const heal = Math.round(maxHp(s) * sectBonus(s, 'lifesteal'))
    if (heal > 0) { s.hp = Math.min(maxHp(s), s.hp + heal); log(out, `血煞之力反哺，回復 ${heal} 點氣血。`, 'danger') }
    progressKillQuests(s, m.id, out)
    addPetXp(s, activePet(s), xpGain(s, m.exp), out)
    s.battle = null
  }
  function attackMonster(s, mult, skill, out) {
    const m = battleMon(s)
    const [lo, hi] = playerAtkRange(s)
    const dmg = Math.max(1, Math.round(randomInt(lo, hi) * mult))
    s.battle.monsterHp = Math.max(0, s.battle.monsterHp - dmg)
    battleLog(s, skill ? `你施展「${skill.name}」，造成 ${dmg} 點傷害。` : `你攻擊「${m.name}」，造成 ${dmg} 點傷害。`)
    const pet = activePet(s)
    if (pet && s.battle.monsterHp > 0) {
      const pd = petStrike(s, pet)
      s.battle.monsterHp = Math.max(0, s.battle.monsterHp - pd)
      battleLog(s, `靈寵「${petTpl(pet).name}」撲擊，造成 ${pd} 點傷害。`)
    }
    if (s.battle.monsterHp <= 0) return victory(s, out)
    monsterTurn(s, out)
  }

  /* ---------- 野外即時戰鬥（伺服器在妖獸出手／擊殺時呼叫）---------- */
  const REALM_SUPPRESS = 0.15
  const REALM_SUPPRESS_MAX = 0.45

  function ringAtkScale(ring) {
    return ring === 3 ? 0.75 : 1
  }

  function fieldHit(s, rawDmg, mapRealm, ctx = {}) {
    const mitigation = Math.round(s.realm * 2 * hpRatio(s))
    const reduce = Math.min(0.8, sectBonus(s, 'def') + buffVal(s, 'def'))
    // 境界壓制：玩家境界每高於地圖一級，傷害少 15%，最多少 45%。
    const suppress = typeof mapRealm === 'number' && s.realm > mapRealm
      ? Math.min(REALM_SUPPRESS_MAX, REALM_SUPPRESS * (s.realm - mapRealm))
      : 0
    const resist = skillsEnabled && ctx.poisoned && s.sect === 'wandu' ? buffVal(s,'venomGuard') : 0
    const dmg = absorb(s, Math.max(1, Math.round((rawDmg - mitigation) * (1 - reduce) * (1 - suppress) * (1-resist) * (1-guard(s)))))
    s.hp = Math.max(0, s.hp - dmg)
    let counter = null
    if (skillsEnabled && s.sect === 'jingang' && resourceOf(s).n) {
      s.res.n--
      counter = { mult:T.counter*enhance(s,'jgShen'), root:complete(s) ? T.root : 0 }
    }
    return { dmg, dead: s.hp <= 0, ...(skillsEnabled ? {counter} : {}) }
  }
  function fieldDefeat(s, out) {
    log(out, '你在野外不敵妖獸，身受重傷，被傳送陣送回主城。', 'danger')
    s.hp = Math.max(1, Math.round(maxHp(s) * 0.2))
    const lossText = deathXpLoss(s)
    s.selectedLocation = null
    log(out, `傷重撤出秘境：${lossText}，門票作廢，再次進入須重新購票。`, 'danger')
  }
  function fieldKill(s, def, loot, out) {
    const exp = xpGain(s, casualXp(s, def.exp * (1 + sectBonus(s, 'exp') + cultivateBonus(s) + sectWarExp(s))))   // 【停用修煉】原本加修煉速度的悟性、丹藥、裝備，改成加打怪修為；再加宗門爭鋒冠軍加成
    s.xp = Math.min(required(s), s.xp + exp)
    loot.forEach((l) => addItem(s, l.item, l.qty))
    log(out, `擊敗「${def.name}」，獲得 ${exp} 點修為${loot.length ? `，拾取 ${lootText(loot)}` : ''}。`, 'success')
    if (loot.some((l) => l.item === 'advancedEgg')) log(out, '妖獸巢穴中竟藏著一顆高級靈獸蛋！', 'gold')
    const heal = Math.round(maxHp(s) * sectBonus(s, 'lifesteal'))
    if (heal > 0) s.hp = Math.min(maxHp(s), s.hp + heal)
    codexAdd(s, 'm', def.name, 1, out)
    progressKillQuests(s, def.id, out)
    addPetXp(s, activePet(s), xpGain(s, def.exp), out)
    return exp
  }
  // 野外出手：回傳伺服器計算的傷害參數（取代舊版由前端傳來的 bonus／pet／lm）
  function fieldStrikeParams(s, skillId, ctx) {
    let skill = null, notes = []
    if (skillId) {
      const k = skillById(skillId)
      if (!k || !k.effects.some((e) => e.t === 'dmg')) fail('這不是攻伐功法')
      const c = castCore(s, skillId, ctx); skill = c; notes = c.notes
    }
    const atkB = sectBonus(s, 'atk') + buffVal(s, 'atk')
    const bonus = skill ? (1 + atkB) * (1 + statBonus(s, 'soul')) - 1 : atkB
    const pet = activePet(s)
    return { ...(skillsEnabled ? {fx:skill?.fx || null,...spatialFx(skill)} : {}), mult: (skill ? skill.dmgFx.mult * skill.scale : 1) * (1 + codexBonus(s, 'atk')) * (1+heartAttack(s)), bonus, pet: pet ? petStrike(s, pet) : 0, lm: 1 + sectBonus(s, 'loot'), skill: skill && skill.skill, notes }
  }

  /* ---------- 世界王 ---------- */
  function bossBlock(s) { return s.hp < maxHp(s) * BOSS_MIN_HP_RATIO ? `氣血過低（需高於 ${Math.ceil(maxHp(s) * BOSS_MIN_HP_RATIO)}），再戰恐有性命之憂，先服丹療傷吧。` : '' }
  // 出手前：檢查並扣除消耗，回傳傷害倍率
  function bossStrikeParams(s, skillId, ctx = {}) {
    const block = bossBlock(s); if (block) fail(block)
    if (skillId) {
      const k = skillById(skillId)
      if (!k || (!skillsEnabled && !k.effects.some(e => e.t === 'dmg'))) fail('這不是攻伐功法')
      const c = castCore(s, skillId, {inCombat:true,...ctx})
      let mult = c.dmgFx ? c.dmgFx.mult * c.scale * (1 + statBonus(s, 'soul')) * (1+heartAttack(s)) : 1
      if (skillsEnabled) {
        const first = k.shape.falloff[0]
        if (c.dmgFx) mult *= first === .75 ? 1 : first
        if (c.pulse) mult += c.pulse.mult
        if (c.zone) mult += c.zone.mult*c.zone.sec
        if (c.fx?.slow) delete c.fx.slow
      }
      return { mult, skill:c.skill, ...(skillsEnabled ? {fx:c.fx} : {}) }
    }
    if (s.mp < bossAtkCost(s)) fail('靈力不足，無法出手。')
    s.mp -= bossAtkCost(s)
    return { mult: 1+heartAttack(s), skill: null, ...(skillsEnabled ? {fx:null} : {}) }
  }
  // 出手後：魔蛟反擊
  function bossCounter(s, bossName, rage, out) {
    let roll = Math.random() * BOSS_SKILLS.reduce((a, k) => a + k.w, 0)
    const sk = BOSS_SKILLS.find((k) => (roll -= k.w) < 0) || BOSS_SKILLS[0]
    const reduce = Math.min(0.8, sectBonus(s, 'def') + buffVal(s, 'def'))
    const baseDmg = maxHp(s) * (BOSS_DMG_PCT[0] + Math.random() * (BOSS_DMG_PCT[1] - BOSS_DMG_PCT[0]))
    let dmg = Math.max(1, Math.round((baseDmg * sk.mul * (rage ? 1.5 : 1) - s.realm * 2 * hpRatio(s)) * (1 - reduce)))
    let text = `${rage ? '【狂暴】' : ''}「${bossName}」施展「${sk.name}」`
    const pet = activePet(s)
    if (pet && Math.random() < 0.25) { dmg = Math.max(1, Math.round(dmg * 0.4)); text += `，靈寵「${petTpl(pet).name}」捨身擋下大半` }
    dmg = absorb(s,Math.round(dmg*(1-guard(s))))
    s.hp = Math.max(0, s.hp - dmg)
    text += `，你受到 ${dmg} 點傷害`
    if (sk.mp) { const lost = Math.min(s.mp, Math.round(sk.mp * mpRatio(s))); s.mp -= lost; if (lost) text += `，靈力被震散 ${lost} 點` }
    text += '。'
    if (s.hp <= 0) { s.hp = 1; text += `你被${bossName}重創，僅存一口氣，需先調息或服丹再戰！` }
    log(out, text, 'danger')
    return text
  }

  /* =====================================================================
   * 動作：前端送 { type, p }，伺服器呼叫 ACTIONS[type](s, p, out, ctx)
   *   s = 存檔（會被修改）、p = 參數、out = 要顯示的日誌、ctx = { now: 伺服器時間 }
   *   不合法的操作用 fail('原因') 中止，存檔不會被改動（伺服器會先複製一份再執行）
   * ===================================================================== */
  const NO_CULTIVATE = '運功已停用：請靠擊殺妖獸、服用丹藥、擊敗 BOSS 獲得修為；想閉關請到主城找「洞府管事」購置個人洞府。'
  // 回復氣血或靈力的道具共用冷卻，單位為秒。
  const PILL_CD = 3
  function isRestorePill(id) {
    const effect = ITEMS[id]?.effect
    const effects = Array.isArray(effect) ? effect : [effect]
    return effects.some(e => ['restoreHp', 'restoreMp', 'restoreAll'].includes(e?.type))
  }

  function saleItem(s, id) {
    if (!validItemId(id)) fail('沒有這個道具。')
    const def = ITEMS[id]
    if (isLocked(s, id)) fail(`「${def.name}」已上鎖，請先解鎖。`)
    if (!(def.sell > 0)) fail(`「${def.name}」無法出售。`)
    return def
  }

  const ACTIONS = {
    secretLearn(s,p,out) {
      const info = secretInfo(s).find(k => k.id === p?.id)
      if (!info) fail('只能習得本宗秘傳。')
      if (info.got) fail('已習得此秘傳。')
      if (!info.canClaim) fail('尚未符合條件。'+info.from+'。')
      if (!s.arts) cleanArts(s)
      const a = cleanSecret(s), k = skillById(info.id)
      if (k.req === 1) s.contribution -= 2000
      else a.seal[s.sect] -= 2
      a.got[k.id] = true
      addToLoad(s,k.id)
      log(out,'習得秘傳功法「'+k.name+'」。','gold')
      if (!skillReqOk(s,k)) log(out,'需達到'+REALMS[k.req]+'期方能施展。')
      if (!s.arts.load.includes(k.id)) log(out,'出戰已滿，請到功法面板帶上。')
    },
    artLearn(s,{id},out) {
      const k = artInfo(s).find(k => k.id === id)
      if (!k?.canClaim) fail('尚未集齊兌換所需物品，或已習得。')
      if (id === 'gyHu') s.arts.scale -= k.need
      else consumeItem(s,'canye',k.need)
      grantArt(s,id,out)
    },
    setTitle(s, { title }) {
      if (title !== '' && !titlesOf(s).includes(title)) fail('尚未獲得這個稱號')
      s.title = title
    },
    // 【休閒模式】開關：只能在主城切換，每 24 小時一次（第一次不受限制）
    setCasual(s, { on } = {}, out, ctx) {
      ctx = ctx || {}
      const now = Number.isFinite(ctx.now) ? ctx.now : Date.now()
      if (typeof on !== 'boolean') fail('休閒模式設定不正確。')
      if (ctx.map !== 'town') fail('只能在主城切換休閒模式。')
      if (casualOn(s) === on) fail(on ? '休閒模式已經開啟了。' : '休閒模式已經關閉了。')
      const left = casualCdLeft(s, now)
      if (left > 0) fail(`休閒模式 24 小時內只能切換一次，還要 ${Math.ceil(left / 3600000)} 小時。`)
      s.casual = { on, at: now }
      log(out, on ? '已開啟休閒模式：死亡只損失 5% 修為，打怪與閉關獲得的修為減少 10%。24 小時後才能再次切換。'
        : '已關閉休閒模式：死亡懲罰與修為獲得恢復正常。24 小時後才能再次切換。', 'gold')
    },
    // 【奇遇】選擇選項：檢查並扣除花費、依權重擲出結果並套用
    advChoose(s, { choice } = {}, out, ctx) {
      ctx = ctx || {}
      const now = Number.isFinite(ctx.now) ? ctx.now : Date.now()
      const a = advState(s)
      advExpire(s, now)
      const pd = a.pending, ev = pd && advEvent(pd.id)
      if (!ev) { a.pending = null; fail('奇遇已經消散了。') }
      const i = typeof choice === 'number' ? choice : typeof choice === 'string' && /^\d+$/.test(choice) ? Number(choice) : NaN
      if (!Number.isInteger(i) || i < 0 || i >= ev.choices.length) fail('沒有這個選項。')
      const c = ev.choices[i], ring = pd.ring
      const cost = advCost(c, ring)
      if (cost) {   // 先全部檢查付得起，再一起扣
        if (cost.stones && s.stones < cost.stones) fail(`靈石不足，需要 ${cost.stones} 靈石。`)
        if (cost.item && have(s, cost.item.id) < cost.item.n) fail(`需要${cost.item.name} × ${cost.item.n}。`)
        if (cost.stones) s.stones -= cost.stones
        if (cost.item) consumeItem(s, cost.item.id, cost.item.n)
      }
      const rnd = typeof ctx.rnd === 'function' ? ctx.rnd : Math.random
      let r = rnd() * c.outcomes.reduce((x, o) => x + o.p, 0), oc = c.outcomes[0]
      for (const o of c.outcomes) { r -= o.p; if (r < 0) { oc = o; break } }
      a.seen[ev.id] = Math.min(1e6, (a.seen[ev.id] || 0) + 1)
      a.pending = null
      const res = advApply(s, oc.reward || {}, ring, out)
      const tone = res.bad ? 'danger' : 'gold'
      if (cost) res.notes.unshift(`花費 ${cost.text}`)
      a.last = { id: ev.id, title: ev.title, label: c.label, text: oc.text, notes: res.notes, tone, at: now }
      log(out, `【奇遇・${ev.title}】${oc.text}`, tone)
      if (res.notes.length) log(out, res.notes.join('、'), tone)
    },
    // 【奇遇】放棄目前的奇遇，不算任何結果
    advDismiss(s, p, out) {
      const a = advState(s)
      if (a.pending) { a.pending = null; log(out, '你沒有理會這段機緣，它很快便消散了。') }
    },
    fateUp(s, { id }, out) {
      const node = fateCheck(s, id)
      s.fate[id] = fateLv(s, id) + 1
      log(out, LIFE[node.kind].name + '「' + node.name + '」提升至 ' + s.fate[id] + ' 級。', 'gold')
    },
    fateReset(s, p, out) {
      const cost = fatePoints(s).used * 200
      if (s.stones < cost) fail('重置命運之板需要 ' + cost + ' 靈石。')
      s.stones -= cost
      s.fate = {}
      log(out, '花費 ' + cost + ' 靈石，命運點數已全數退回。')
    },
    storyAccept(s, p, out, ctx = {}) {
      const st = s.story, q = STORY[st.i]
      if (!q || q.id !== p.id || st.on) fail('目前無法接取此主線任務。')
      st.on = true
      st.n = 0
      const g = q.goal
      if (g.type === 'breakthrough' && (s.realm > 0 || s.layer > 1)) storyEvent(s, { t: 'break' }, out)
      if (g.type === 'joinSect' && s.sect) storyEvent(s, { t: 'sect' }, out)
      if (g.type === 'towerClear' && ctx.towerBest >= g.floor) storyEvent(s, { t: 'tower', floor: g.floor }, out)
      if (g.type === 'enter') storyEvent(s, { t: 'enter', map: ctx.map }, out)
    },
    storyVisit(s, p, out, ctx = {}) {
      if (p.panel === 'cave' && STORY[s.story.i]?.id === 'main-1-12' && ctx.nearCave !== true) fail('請到主城的洞府管事旁回報。')
      storyEvent(s, { t: 'visit', panel: p.panel }, out)
    },
    storyClaim(s, p, out, ctx = {}) {
      const st = s.story, q = STORY[st.i]
      if (!q || q.id !== p.id || !st.on) fail('目前無法回報此主線任務。')
      if (q.reward.cave && ctx.nearCave !== true) fail('請到主城的洞府管事旁回報。')
      if (q.reward.cave && s.caveGift === true) fail('目前無法回報此主線任務。')
      if (q.reward.contribution && !sectOf(s)) fail('請先加入宗門，再回來回報。')
      if (st.n < q.goal.qty) fail('目前無法回報此主線任務。')
      const r = q.reward, parts = []
      if (r.cave) {
        if (s.cave) {
          s.stones += r.caveAlt
          parts.push('靈石 +' + r.caveAlt + '（已有洞府，改領補償）')
        } else {
          s.cave = newCave()
          parts.push('洞府')
        }
        s.caveGift = true
      }
      if (r.xp) {
        const gain = Math.min(r.xp, Math.max(0, required(s) - s.xp))
        s.xp += gain
        parts.push('修為 +' + gain + (gain < r.xp ? '（修為已滿，請先突破）' : ''))
      }
      if (r.stones) { s.stones += r.stones; parts.push('靈石 +' + r.stones) }
      if (r.contribution) { s.contribution += r.contribution; parts.push('宗門貢獻 +' + r.contribution) }
      for (const [id, qty] of Object.entries(r.items || {})) {
        addItem(s, id, qty)
        parts.push(ITEMS[id].name + ' ×' + qty)
      }
      s.story = { i: st.i + 1, on: false, n: 0 }
      log(out, '主線「' + q.name + '」獲得' + parts.join('、') + '。', 'gold')
    },

    sync() {},   // 只是要最新狀態（時間流逝由 advance 處理）

    cultivate(s, p, out) {   // 【停用修煉】修為改靠打怪、丹藥、擊敗 BOSS 獲得
      fail(NO_CULTIVATE)
    },

    breakthrough(s, p, out) {
      if (s.xp < required(s)) fail('修為尚未圓滿。')
      if (tribNeeded(s)) fail('大境界突破需要渡劫，請到突破面板點「渡劫」。')   // 【渡劫】大境界改走雷劫（GM 亦同）
      const ok = Math.random() < chance(s)
      const oldHp = maxHp(s), oldMp = maxMp(s)
      if (s.breakBonus) { s.breakBonus = 0; log(out, '突破加持之力已消耗。') }
      if (ok) {
        s.xp = 0
        storyEvent(s, { t: 'break' }, out)
        if (s.layer < MAX_LAYER) { log(out, `突破成功！晉入${REALMS[s.realm]}期第${NUM[s.layer]}層。`, 'success'); s.layer++ }
        else if (s.realm < REALMS.length - 1) { s.realm++; s.layer = 1; log(out, `天降異象，霞光萬道！你成功踏入${REALMS[s.realm]}期！`, 'gold') }
        else log(out, '你已臻大乘圓滿，只待飛升之日。', 'gold')
        s.hp = Math.min(maxHp(s), s.hp + Math.max(0, maxHp(s) - oldHp))
        s.mp = Math.min(maxMp(s), s.mp + Math.max(0, maxMp(s) - oldMp))
        if (s.cave && s.cave.bank > 0) { const x0 = s.xp; caveFlow(s); if (s.xp > x0) log(out, `洞府蘊藏的修為灌注而下，修為 +${Math.round(s.xp - x0)}。`, 'gold') }   // 【洞府】
      } else {
        s.xp = Math.floor(s.xp * 0.5)
        s.hp = Math.max(1, s.hp - Math.round(40 * hpRatio(s)))
        log(out, '衝擊瓶頸失敗，靈氣逆衝經脈，氣血受損，損失一半修為。', 'danger')
      }
    },

    seclude(s, p, out) {   // 【停用修煉】閉關停用；還在閉關的人一律出關
      s.secluded = false
      fail(NO_CULTIVATE)
    },

    cast(s, p, out) {   // 非攻伐功法（回復、護體、增益）；攻伐功法改走野外（fieldStrikeParams）或魔蛟
      // 【停用回合制秘境】回合制戰鬥中對妖獸出手的路徑已關閉
      if (s.battle) fail(TURN_BATTLE_CLOSED)
      const k = skillById(actionKey(p.skill))
      if (!k) fail('功法無效')
      const isDmg = k.effects.some((e) => e.t === 'dmg')
      if (isDmg) fail(`「${k.name}」是攻伐功法，需在野外，或在「魔蛟」分頁對世界王施展。`)
      const c = castSupport(s, k.id, p.ctx)
      log(out, `施展「${k.name}」—— ${k.description}（${c.notes.join('，')}）。`, 'success')
      if (skillsEnabled) return c
    },

    use(s, p, out) {
      const id = actionKey(p.id), def = validItemId(id) && ITEMS[id]
      if (!def || !def.effect || have(s, id) <= 0) fail('沒有這個道具。')
      if (def.effect.type === 'hatch') {
        if (s.pets.length >= MAX_PETS) fail(`靈寵已達上限 ${MAX_PETS} 隻，請先放生部分靈寵。`)
        consumeItem(s, id)
        const pet = hatchEgg(s, def.effect.grade), g = PET_GRADES[pet.grade]
        return log(out, `${def.name}破殼而出——獲得${g.label}靈寵「${petTpl(pet).icon} ${petTpl(pet).name}」（${realmText(pet.realm, pet.layer)}，資質上限：${REALMS[pet.cap]}期）！`, 'gold')
      }
      if (def.effect.type === 'feedPet') {
        const pet = activePet(s)
        if (!pet) fail('尚無出戰靈寵，請先到「靈寵」分頁指定出戰靈寵再餵食。')
        return ACTIONS.feed(s, { uid: pet.uid, item: id }, out)
      }
      const effects = Array.isArray(def.effect) ? def.effect : [def.effect]
      // 需要切換地圖，由伺服器呼叫 useSectScroll 處理；這裡不扣道具
      if (effects.some((e) => e.type === 'sectHome')) fail(`「${def.name}」請從背包使用，由伺服器傳送回駐地。`)
      const restore = isRestorePill(id)
      if (restore && (s.cooldowns.pill || 0) > 0) fail(`丹藥冷卻中，${s.cooldowns.pill} 息後可再服用。`)
      const statFx = effects.filter((e) => e.type === 'stat')
      if (statFx.length && statFx.every((e) => statPts(s, e.stat) >= STAT_CAP)) fail(`「${def.name}」：該屬性已達丹藥可提升的上限（${STAT_CAP} 點），無法再服用。`)
      if (effects.some((e) => e.type === 'contribution') && !sectOf(s)) fail('需加入宗門才能參悟')
      consumeItem(s, id)
      const pillMul = 1 + sectBonus(s, 'pill'), notes = []
      for (const ef of effects) {
        if (ef.type === 'restoreMp') { const v = Math.round(ef.value * pillMul * mpRatio(s)); s.mp = Math.min(maxMp(s), s.mp + v); notes.push(`靈力 +${v}`) }
        else if (ef.type === 'restoreHp') { const v = Math.round(ef.value * pillMul * hpRatio(s)); s.hp = Math.min(maxHp(s), s.hp + v); notes.push(ef.value >= 9999 ? '氣血全滿' : `氣血 +${v}`) }
        else if (ef.type === 'restoreAll') { s.hp = maxHp(s); s.mp = maxMp(s); notes.push('氣血靈力全滿') }
        else if (ef.type === 'addXpPercent') { const req = required(s), v = xpGain(s, req * ef.value * pillMul); s.xp = Math.min(req, s.xp + v); notes.push(`修為 +${v}`) }
        else if (ef.type === 'buff') { addBuff(s, ef.stat, ef.value, ef.sec); notes.push(`${BUFF_LABELS[ef.stat]} +${Math.round(ef.value * 100)}%，持續 ${ef.sec} 息`) }
        else if (ef.type === 'stat') {
          const cur = statPts(s, ef.stat), gain = Math.min(STAT_CAP - cur, ef.value)
          if (gain > 0) { s.attrs[ef.stat] = cur + gain; notes.push(`${STAT_META[ef.stat].label} +${gain}（${STAT_META[ef.stat].fx(cur + gain)}）`) }
          else notes.push(`${STAT_META[ef.stat].label}已達上限`)
        }
        else if (ef.type === 'breakBonus') { s.breakBonus = Math.max(s.breakBonus || 0, ef.value); notes.push(`下次突破機率 +${Math.round(s.breakBonus * 100)}%`) }
        else if (ef.type === 'stones') { const v = randomInt(ef.min, ef.max); s.stones += v; notes.push(`獲得 ${v} 靈石`) }
        else if (ef.type === 'jade') { const v = randomInt(ef.min, ef.max); s.jade += v; notes.push(`獲得 ${v} 仙玉`) }
        else if (ef.type === 'lootbox') { const got = rollLootbox(ef.rolls); got.forEach((l) => addItem(s, l.item, l.qty)); notes.push(`開出 ${lootText(got)}`) }
        else if (ef.type === 'contribution') { s.contribution += ef.value; notes.push(`參悟殘頁，宗門貢獻 +${ef.value}`) }
      }
      if (restore) s.cooldowns.pill = PILL_CD
      const verb = ['bag', 'treasure'].includes(def.type) && effects.some((e) => ['stones', 'jade', 'lootbox'].includes(e.type)) ? '打開' : '使用'
      log(out, `${verb}「${def.name}」：${notes.join('，')}。`, effects.some((e) => ['addXpPercent', 'breakBonus', 'lootbox', 'jade', 'stat', 'contribution'].includes(e.type)) ? 'gold' : 'success')
    },

    lock(s, { id, on }) {
      if (!validItemId(id) || typeof on !== 'boolean') fail('無效的上鎖設定。')
      if (on && !(have(s, id) > 0) && !Object.values(s.equipped || {}).includes(id)) fail('沒有這個道具。')
      const locked = new Set(cleanLocked(s.locked))
      if (on) locked.add(id)
      else locked.delete(id)
      s.locked = [...locked]
    },

    sellMany(s, { requestId, items }, out) {
      if (typeof requestId !== 'string' || !/^[A-Za-z0-9_-]{8,64}$/.test(requestId)) fail('請求編號格式錯誤。')
      if (!Array.isArray(items) || items.length < 1 || items.length > 200) fail('請選擇一至兩百種道具。')
      const seen = new Set()
      let count = 0, total = 0
      for (const item of items) {
        const { id, qty, expectedQty } = item || {}
        const def = saleItem(s, id)
        if (seen.has(id)) fail('出售清單有重複的道具。')
        seen.add(id)
        if (!Number.isSafeInteger(qty) || qty < 1 || !Number.isSafeInteger(expectedQty) ||
            qty > expectedQty || !(expectedQty <= have(s, id))) {
          fail(`「${def.name}」數量已變動，請重新確認。`)
        }
        count += qty
        total += sellPrice(s, id) * qty
      }
      for (const { id, qty } of items) consumeItem(s, id, qty)
      s.stones += total
      const what = items.length === 1 ? `「${ITEMS[items[0].id].name}」` : ` ${items.length} 種共`
      log(out, `售出${what} ${count} 件，獲得 ${total.toLocaleString('zh-TW')} 靈石。`)
    },

    sell(s, p, out) {
      const id = p.id, def = saleItem(s, id)
      if (have(s, id) <= 0) fail('沒有這個道具。')
      consumeItem(s, id)
      const price = sellPrice(s, id)
      s.stones += price
      log(out, `售出「${def.name}」，獲得 ${price} 靈石。`)
    },

    toolAdd(s, p, out) {
      const id = actionKey(p.id)
      if (!Object.prototype.hasOwnProperty.call(TOOLS, id)) fail('沒有這個工具。')
      const t = TOOLS[id], bag = s.tools[t.kind]
      const replacing = bag[id] === 0
      if (id in bag && !replacing) fail('工具袋已有' + ITEMS[id].name + '，耐久不足時可修理。')
      if (have(s, id) < 1) fail('背包沒有此工具。')
      consumeItem(s, id)
      bag[id] = t.dur
      log(out, ITEMS[id].name + (replacing ? '新品已替換工具袋中損壞的舊工具。' : '已放入工具袋。'), 'success')
    },
    toolRepair(s, p, out) {
      const id = actionKey(p.id)
      if (!Object.prototype.hasOwnProperty.call(TOOLS, id) || !(id in s.tools[TOOLS[id].kind])) fail('工具袋沒有此工具。')
      const cost = toolRepairCost(s, id)
      if (!cost) fail('工具耐久已滿。')
      if (s.stones < cost) fail('修理需要 ' + cost + ' 靈石。')
      s.stones -= cost
      s.tools[TOOLS[id].kind][id] = TOOLS[id].dur
      log(out, '花費 ' + cost + ' 靈石修復' + ITEMS[id].name + '。', 'success')
    },

    buy(s, p, out) {
      const id = actionKey(p.id), def = validItemId(id) && ITEMS[id]
      if (!def || !def.buy || !SHOP_ITEMS.includes(id)) fail('商店沒有販售這個道具。')
      const n = typeof p.qty === 'string' ? Number(p.qty) : p.qty
      const qty = TOOLS[id] || !Number.isFinite(n) ? 1 : Math.max(1, Math.min(99, Math.floor(n)))
      const wallet = def.currency === 'jade' ? 'jade' : 'stones', price = buyPrice(s, id) * qty
      const currency = wallet === 'jade' ? '仙玉' : '靈石'
      if (s[wallet] < price) fail(`${currency}不足，購買「${def.name}」需要 ${price} ${currency}。`)
      s[wallet] -= price
      addItem(s, id, qty)
      storyEvent(s, { t: 'buy' }, out)
      log(out, `花費 ${price} ${currency}，購得「${def.name}」${qty > 1 ? '× ' + qty : ''}。`, 'gold')
    },

    exchange(s, p, out) {
      const amount = Math.max(0, Math.floor(Number(p.amount) || 0))
      const jadeGain = Math.floor(amount / JADE_RATE)
      if (jadeGain <= 0) fail('靈石數量不足以兌換仙玉。')
      const cost = jadeGain * JADE_RATE
      if (s.stones < cost) fail('靈石不足，無法完成兌換。')
      s.stones -= cost; s.jade += jadeGain
      log(out, `以 ${cost} 靈石兌換 ${jadeGain} 仙玉。`, 'gold')
    },

    equip(s, p, out) {
      const id = actionKey(p.id), def = validItemId(id) && ITEMS[id], eq = def && def.equip
      if (!eq || have(s, id) <= 0) fail('沒有這件裝備。')
      if (s.battle) fail('戰鬥中無法更換裝備。')
      if (s.realm < eq.req) fail(`「${def.name}」需${REALMS[eq.req]}期方可佩戴。`)
      const old = s.equipped[eq.slot]
      consumeItem(s, id)
      if (old) addItem(s, old, 1)
      s.equipped[eq.slot] = id
      s.hp = Math.min(s.hp, maxHp(s))
      log(out, `你換上「${def.name}」（${EQUIP_SLOTS[eq.slot].label}）${old ? `，換下「${ITEMS[old].name}」` : ''}。`, 'success')
    },

    unequip(s, p, out) {
      const slot = actionKey(p.slot), id = Object.hasOwn(s.equipped, slot) && s.equipped[slot]
      if (!id) fail('這個部位沒有裝備。')
      if (s.battle) fail('戰鬥中無法更換裝備。')
      delete s.equipped[slot]
      addItem(s, id, 1)
      s.hp = Math.min(s.hp, maxHp(s))
      log(out, `你卸下了「${ITEMS[id].name}」。`)
    },

    forge(s, p, out) {
      const x = sectOf(s); if (!x) fail('拜入宗門才能使用煉器工坊。')
      const itemId = actionKey(p.id)
      const own = ((SECT_FORGE[x.id] || {}).recipes || []).find((r) => r.item === itemId)
      const r = own || FORGE_RECIPES.find((rr) => rr.item === itemId)
      if (!r) fail('沒有這個配方。')
      const def = ITEMS[itemId], fee = r.fee || 0
      const mats = { ...r.mats }, dose = auraCost(r, p.aura)
      if (dose) mats[p.aura] = dose
      const lack = Object.entries(mats).find(([m, n]) => have(s, m) < n)
      if (lack) fail(`煉製「${def.name}」的材料不足：缺少「${ITEMS[lack[0]].name}」。`)
      if (s.stones < r.stones) fail(`煉製「${def.name}」需要 ${r.stones} 靈石，靈石不足。`)
      if (s.contribution < fee) fail(`煉製「${def.name}」需要 ${fee} 點宗門貢獻，貢獻不足。`)
      s.stones -= r.stones
      if (Math.random() < forgeFailRate(r)) {
        const lost = []
        for (const [m, n] of Object.entries(mats)) { const k = Math.ceil(n / 2); consumeItem(s, m, k); lost.push(`${ITEMS[m].name} × ${k}`) }
        return log(out, `爐火失控，煉製「${def.name}」失敗！損失 ${r.stones} 靈石與材料（${lost.join('、')}），貢獻未扣。`, 'danger')
      }
      for (const [m, n] of Object.entries(mats)) consumeItem(s, m, n)
      s.contribution -= fee
      grantGear(s, itemId, 1, p.aura, out)
      log(out, `爐火燃起，你煉成了${def.icon}「${def.name}」（${def.rarity}）！耗費 ${r.stones} 靈石${fee ? `、${fee} 點貢獻` : ''}。`, 'success')
    },

    feed(s, p, out) {
      const pet = s.pets.find((x) => x.uid === p.uid), id = actionKey(p.item), def = validItemId(id) && ITEMS[id]
      if (!pet || !def || !def.effect || def.effect.type !== 'feedPet') fail('無法餵食。')
      if (have(s, id) <= 0) fail(`沒有「${def.name}」了。`)
      if (petMaxed(pet)) fail(`「${petTpl(pet).name}」已達資質上限（${REALMS[pet.cap]}期圓滿），無法再精進。`)
      consumeItem(s, id)
      log(out, `餵食「${petTpl(pet).name}」${def.name}，靈寵修為 +${Math.round(def.effect.value * (1 + sectBonus(s, 'petXp')))}。`)
      addPetXp(s, pet, def.effect.value, out)
    },

    petActive(s, p, out) {
      const pet = s.pets.find((x) => x.uid === p.uid); if (!pet) fail('找不到這隻靈寵。')
      if (s.activePet === pet.uid) { s.activePet = null; log(out, `「${petTpl(pet).name}」回到靈獸袋中休息。`) }
      else { s.activePet = pet.uid; log(out, `「${petTpl(pet).name}」隨你出戰。`, 'success') }
      s.hp = Math.min(s.hp, maxHp(s))
    },

    petRelease(s, p, out) {
      const pet = s.pets.find((x) => x.uid === p.uid); if (!pet) fail('找不到這隻靈寵。')
      s.pets = s.pets.filter((x) => x !== pet)
      if (s.activePet === pet.uid) s.activePet = null
      s.hp = Math.min(s.hp, maxHp(s))
      log(out, `你將「${petTpl(pet).name}」放歸山林。`)
    },

    sectJoin(s, p, out) {
      const x = SECTS.find((y) => y.id === p.id); if (!x) fail('沒有這個宗門。')
      if (s.sect === x.id) fail('你已是本宗弟子。')
      const old = sectOf(s)
      if (old) log(out, `你離開了「${old.name}」，宗門貢獻歸零。`, 'danger')
      // 換宗時保留 s.questCd：冷卻 key 帶任務 id，保留可防退宗再入宗跳過冷卻重複領獎
      s.sect = x.id; s.contribution = 0; s.quests = {}
      s.heart = usableHearts(s)[0].id
      if (skillsEnabled) syncLoad(s,true)
      resetResource(s)
      storyEvent(s, { t: 'sect' }, out)
      log(out, `你拜入「${x.name}」，獲得宗門特色：${bonusText(x)}。`, 'gold')
      log(out, `習得宗門功法：${SKILLS.filter((k) => k.sect === x.id && k.grade === 'sect').map((k) => `「${k.name}」`).join('、')}。`, 'gold')
    },

    sectLeave(s, p, out) {
      const x = sectOf(s); if (!x) fail('你目前是散修。')
      // 退宗不清除 s.questCd，避免退宗再入宗即可重置宗門任務冷卻
      s.sect = ''; s.contribution = 0; s.quests = {}
      s.heart = 'heartCycle'
      if (skillsEnabled) syncLoad(s)
      resetResource(s)
      resetJoinSectProgress(s)
      log(out, `你離開了「${x.name}」，重歸散修，宗門貢獻歸零，宗門功法暫時封存。`, 'danger')
    },

    questAccept(s, p, out, ctx) {
      const q = findQuest(s, p.qid)
      if (!q || q.type !== 'kill') fail('沒有這個討伐任務。')
      if (q.id in s.quests) fail('已接取這個任務。')
      if (questCdLeft(s, q.id, ctx.now) > 0) fail(`「${q.name}」冷卻中，還需 ${fmtCd(questCdLeft(s, q.id, ctx.now))}。`)
      if (Object.keys(s.quests).length >= MAX_ACTIVE_QUESTS) fail(`討伐任務最多同時接取 ${MAX_ACTIVE_QUESTS} 個。`)
      s.quests[q.id] = 0
      log(out, `接取宗門任務「${q.name}」。`)
    },

    questAbandon(s, p, out) {
      const q = findQuest(s, p.qid)
      if (!q || !(q.id in s.quests)) fail('沒有接取這個任務。')
      delete s.quests[q.id]
      log(out, `放棄宗門任務「${q.name}」。`)
    },

    questComplete(s, p, out, ctx) {
      const q = findQuest(s, p.qid); if (!q) fail('沒有這個任務。')
      if (questCdLeft(s, q.id, ctx.now) > 0) fail(`「${q.name}」冷卻中，還需 ${fmtCd(questCdLeft(s, q.id, ctx.now))}。`)
      if (q.type === 'kill') {
        if ((s.quests[q.id] || 0) < q.qty) fail('任務尚未完成。')
        delete s.quests[q.id]
      } else {
        // 繳交裝備時先用凡品，再依品質由低至高扣除。
        const base = ITEMS[q.item].base || q.item
        const keys = ITEMS[base].equip ? suffix.map(t => base + t) : [base]
        if (keys.reduce((sum, id) => sum + have(s, id), 0) < q.qty) fail(`「${ITEMS[q.item].name}」數量不足。`)
        let left = q.qty
        for (const id of keys) {
          const take = Math.min(left, have(s, id))
          if (take) consumeItem(s, id, take)
          left -= take
          if (!left) break
        }
      }
      const r = q.reward
      if (q.cd) s.questCd[q.id] = ctx.now + q.cd * 60000
      s.contribution += r.contribution
      if (r.stones) s.stones += r.stones
      if (r.xp) { const req = required(s); s.xp = Math.min(req, s.xp + xpGain(s, req * r.xp)) }
      log(out, `完成宗門任務「${q.name}」，獲得${rewardText(r)}。${q.cd ? `（冷卻 ${q.cd} 分鐘）` : ''}`, 'gold')
    },

    sectSkill(s, p, out) {
      const x = sectOf(s)
      const k = x && SKILLS.find((y) => y.id === p.id && y.grade === 'advanced' && y.sect === x.id)
      if (!k) fail('本宗沒有這個高階功法。')
      if (s.learned[k.id]) fail('已經習得。')
      if (s.contribution < k.shopCost) fail('宗門貢獻不足。')
      s.contribution -= k.shopCost
      s.learned[k.id] = true
      if (skillsEnabled) addToLoad(s,k.id)
      if (skillsEnabled) delete s.mastery[k.id]
      else s.mastery[k.id] = 2400
      const hint = !skillReqOk(s,k) ? `（需${REALMS[k.req]}期方能施展）` : ''
      const equip = skillsEnabled && !s.arts.load.includes(k.id) ? '，出戰已滿，請到功法面板帶上' : hint ? '' : '，已可施展'
      log(out, `以 ${k.shopCost} 點貢獻兌換高階功法「${k.name}」${hint}${equip}。`, 'gold')
    },

    sectBuy(s, p, out) {
      const x = sectOf(s), entry = x && x.shop.find((y) => y.item === p.item)
      if (!entry) fail('本宗寶庫沒有這個道具。')
      if (s.contribution < entry.cost) fail('宗門貢獻不足。')
      s.contribution -= entry.cost
      addItem(s, entry.item, 1)
      log(out, `以 ${entry.cost} 點貢獻兌換「${ITEMS[entry.item].name}」。`, 'gold')
    },

    // 【停用回合制秘境】舊回合制秘境戰鬥全部關閉（沒有位置與重生限制，可被程式無限刷掉落）
    enterLoc(s, p, out) {
      fail(TURN_BATTLE_CLOSED)
      const loc = findLoc(p.id)
      if (!loc || s.realm < loc.reqRealm) fail('境界不足，無法進入。')
      if (s.selectedLocation === loc.id) return
      const cost = ticketCost(s, loc)
      if (cost > 0) {
        if (s.stones < cost) fail(`靈石不足：進入「${loc.name}」需購買門票 ${cost} 靈石。`)
        s.stones -= cost
        log(out, `購買「${loc.name}」門票，花費 ${cost} 靈石，踏入秘境。`, 'gold')
      }
      s.selectedLocation = loc.id; s.battle = null
    },

    leaveLoc(s) { s.selectedLocation = null; s.battle = null },   // 保留：讓卡在舊回合制狀態的玩家能離開，不報錯

    battleStart(s, p) {
      fail(TURN_BATTLE_CLOSED)
      const loc = findLoc(s.selectedLocation)
      if (!loc) fail('請先購買門票進入秘境。')
      if (s.battle) fail('正在戰鬥中。')
      const m = loc.monsters.find((x) => x.id === p.mon); if (!m) fail('這裡沒有這種妖獸。')
      s.battle = { loc: loc.id, mon: m.id, monsterHp: m.hp, log: [`你與「${m.name}」遭遇了！`] }
    },

    battleAttack(s, p, out) {
      fail(TURN_BATTLE_CLOSED)
      if (!s.battle || !battleMon(s)) fail('目前不在戰鬥中。')
      attackMonster(s, 1, null, out)
    },

    battleFlee(s, p, out) {
      fail(TURN_BATTLE_CLOSED)
      const m = battleMon(s); if (!m) fail('目前不在戰鬥中。')
      log(out, `你從「${m.name}」身邊脫身而逃。`)
      s.battle = null
    },
  }

  Object.assign(ACTIONS, CAVE_ACTIONS)   // 【洞府】

  /* 【人物造型】s.look 前 6 個字「性別 髮型 髮色 膚色 衣色 服裝」保留原本造型，每個帳號只能創建一次。舊存檔缺服裝時補 0。
   * 第 7 碼為 LOOK_SKINS 的索引，可隨時免費切換。自訂造型只存前 6 碼。 */
  const LOOK_SKINS = [
    null,
    { key: 'hero', name: { m: '雲逸', f: '師妹' } },
    { key: 'jianxian', name: { m: '劍仙', f: '劍仙' } },
    { key: 'moxiu', name: { m: '魔修', f: '魔修' } },
    { key: 'danshi', name: { m: '丹師', f: '丹師' } },
    { key: 'huxian', name: { m: '狐仙', f: '狐仙' } },
    { key: 'jiangjun', name: { m: '將軍', f: '將軍' } },
    { key: 'ruxiu', name: { m: '儒修', f: '儒修' } },
    { key: 'xiake', name: { m: '俠客', f: '俠客' } },
    { key: 'gushi', name: { m: '蠱師', f: '蠱師' } }
  ]
  const LOOK_OPTS = { g: ['m', 'f'], s: 4, h: 6, k: 3, r: 6, o: 5 }   // s：每個性別的髮型數；o：服裝（道袍、鎧甲、長袍、勁裝、仙衣）
  function cleanLook(v) {
    if (typeof v !== 'string') return null
    const m = /^([mf])([0-9])([0-9])([0-9])([0-9])(?:([0-9])([0-9])?)?$/.exec(v)
    if (!m) return null
    const [, g, st, h, k, r] = m, o = m[6] || '0'
    if (+st >= LOOK_OPTS.s || +h >= LOOK_OPTS.h || +k >= LOOK_OPTS.k || +r >= LOOK_OPTS.r || +o >= LOOK_OPTS.o) return null
    return g + st + h + k + r + o + (LOOK_SKINS[m[7]] ? m[7] : '')
  }
  const OUTFITS = [
    { id: 'm25', name: '男修', look: 'm' },
    { id: 'f25', name: '女修', look: 'f' }
  ]
  function findOutfit(id) {
    return OUTFITS.find(o => o.id === id)
  }
  function outfitOf(s) {
    if (findOutfit(s.outfit)) return s.outfit
    return s.look && s.look[0] === 'f' ? 'f25' : 'm25'
  }
  ACTIONS.setOutfit = (s, p, out) => {
    const outfit = findOutfit(p && p.id)
    if (!outfit) fail('造型資料不正確。')
    if (outfit.id === outfitOf(s)) fail('已經穿著這套造型了。')
    s.outfit = outfit.id
    log(out, `已換上『${outfit.name}』造型。`, 'gold')
  }
  ACTIONS.setLook = (s, p, out) => {
    if (s.look) fail('造型已經創建過了。')
    const lk = cleanLook(p.look)
    if (!lk) fail('造型資料不正確。')
    s.look = lk
    log(out, `造型創建完成！以${lk[0] === 'f' ? '仙子' : '修士'}之姿行走修仙界。`, 'gold')
  }
  ACTIONS.setHeroLook = (s, p, out) => {
    const hasSkin = p && Number.isInteger(p.skin) && p.skin >= 0 && p.skin < LOOK_SKINS.length
    if (!hasSkin && (!p || typeof p.on !== 'boolean')) fail('造型資料不正確。')
    if (!s.look) fail('請先創建人物造型。')
    if (Object.prototype.hasOwnProperty.call(p, 'v25') && typeof p.v25 !== 'boolean') fail('v25 必須是布林值。')
    const v25 = p.v25 === true
    if (v25 && p.skin !== 1) fail('2.5D 僅適用於雲逸造型。')
    if (v25 && s.look[0] !== 'm') fail('雲逸 2.5D 僅限男版角色穿著。')
    const skin = hasSkin ? p.skin : Number(p.on)
    if (Number(s.look[6] || 0) === skin && !!s.look25 === v25) {
      if (hasSkin) fail('已經穿著這套造型了。')
      fail(p.on ? '已經穿著新造型了。' : '已經穿著原本的造型了。')
    }
    s.look = s.look.slice(0, 6) + (skin || '')
    if (v25) {
      s.look25 = 1
      return log(out, '已換上『雲逸 2.5D』造型。', 'gold')
    }
    delete s.look25
    if (!skin) return log(out, '已換回原本的造型。', 'gold')
    const name = LOOK_SKINS[skin].name[s.look[0]]
    log(out, hasSkin ? `已換上『${name}』造型。` : `已換上「${name}」造型。`, 'gold')
  }

  /* 【組隊】max：隊伍人數上限；range：分擊殺修為的距離（同地圖、格）；inviteMs：邀請有效時間（毫秒）；
   * share[n]：n 人一起分時，每人拿單人修為的比例。掉落物各自擲各自的，不受影響。 */
  const PARTY = { max: 4, range: 15, inviteMs: 60000, share: [0, 1, 0.8, 0.7, 0.6] }
  // n 人分修為時每人拿的比例（n 取整數並夾在 1～PARTY.max，非數字視為 1 人）
  const partyShare = (n) => PARTY.share[Math.max(1, Math.min(PARTY.max, Math.floor(n) || 1))]

  const KILL = { idleMs: 30000, realmGap: 2, realmMul: 0.25 }
  const killRealmMul = (s, mapRealm) =>
    Number.isFinite(mapRealm) && mapRealm - s.realm >= KILL.realmGap ? KILL.realmMul : 1

  /* 【小秘境】每圈一座的獨立副本：依序打 waves 波妖獸，再打守關 BOSS，限時內通關每人開一次寶箱。
   *   daily 每人每天可進入次數（進入就扣）；timeLimit 限時（秒）
   *   waves 每波妖獸數量（單人），組隊時每多 1 人每波 +partyExtra 隻
   *   hpMul 依人數（1～4 人）的妖獸血量倍率
   *   bossHp / bossAtk 守關 BOSS：取該圈最強妖獸，血量 ×bossHp（再乘人數倍率）、攻擊 ×bossAtk
   *   names 第 1～7 圈小秘境名稱 */
  const MIJING = {
    daily: 3, timeLimit: 300,
    waves: [5, 6, 7], partyExtra: 2,
    hpMul: [1, 1.25, 1.5, 1.75],
    bossHp: 6, bossAtk: 1.6,
    names: ['落霞幽谷', '青冥竹海', '寒潭冰窟', '赤焰熔洞', '雷澤荒墟', '焚天火域', '九霄仙府'],
  }
  // 存檔欄位 s.mijing = { day: 台灣時間日期 YYYY-MM-DD, n: 當天已用次數 }；沒有或格式不對視為沒用過
  function cleanMijing(v) {
    const o = v && typeof v === 'object' && !Array.isArray(v) ? v : {}
    const day = typeof o.day === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(o.day) ? o.day : ''
    return { day, n: day && Number.isFinite(o.n) ? Math.max(0, Math.floor(o.n)) : 0 }
  }
  // 今天剩餘次數（台灣時間換日歸零；只讀取，不改存檔）
  function mijingLeft(s, now = Date.now()) {
    const m = cleanMijing(s && s.mijing)
    return Math.max(0, MIJING.daily - (m.day === advDay(now) ? m.n : 0))
  }
  // 扣一次進入次數：成功回 true，今天已用完回 false
  function mijingUse(s, now = Date.now()) {
    const left = mijingLeft(s, now)
    if (left <= 0) return false
    s.mijing = { day: advDay(now), n: MIJING.daily - left + 1 }
    return true
  }
  /* 該圈的寶箱材料：取自 LOCATIONS 中 reqRealm = 圈數 − 1 的地點（與 world.json 的圈數／境界對應相同，
   * 其餘野外地圖沿用同境界的掉落），只留 type 為 material 的道具；同一道具的掉落機率相加，當作抽選權重。 */
  function mijingMats(ring) {
    const w = {}
    for (const loc of LOCATIONS) if (loc.reqRealm === ring - 1)
      for (const m of loc.monsters) for (const e of m.loot)
        if (ITEMS[e.item] && ITEMS[e.item].type === 'material') w[e.item] = (w[e.item] || 0) + e.chance
    return Object.entries(w)
  }
  // 通關寶箱（每人各擲一次）：只回傳內容，由伺服器發放。回傳 { stones, items: [{ item, qty }], jade }
  function mijingReward(ring, rng = Math.random) {
    ring = Math.max(1, Math.min(MIJING.names.length, Math.floor(ring) || 1))
    const stones = Math.round(150 * Math.pow(ring, 1.6) * (0.9 + rng() * 0.2))
    const pool = mijingMats(ring), items = []
    for (let k = 2 + Math.floor(rng() * 2); k > 0 && pool.length; k--) {   // 2～3 種不重複材料，常見的較容易抽中
      let r = rng() * pool.reduce((sum, e) => sum + e[1], 0), i = 0
      while (i < pool.length - 1 && (r -= pool[i][1]) >= 0) i++
      items.push({ item: pool.splice(i, 1)[0][0], qty: 2 + Math.floor(rng() * 3) })   // 每種 2～4 個
    }
    const jade = rng() < 0.1 ? 1 : 0
    if (rng() < 0.05) items.push({ item: 'canye', qty: 1 })   // 功法殘頁
    return { stones, items, jade }
  }

  // 【宗門回程符】檢查並扣 1 張，傳送由伺服器負責；失敗時不改動存檔
  function useSectScroll(s) {
    if (!sectOf(s)) return { ok: false, error: '散修沒有宗門駐地，請先加入宗門。' }
    if (!sectHomeOf(s.sect)) return { ok: false, error: '本宗沒有駐地。' }
    if (have(s, 'sectScroll') < 1) return { ok: false, error: `背包沒有「${ITEMS.sectScroll.name}」。` }
    consumeItem(s, 'sectScroll')
    return { ok: true }
  }

  // 伺服器執行動作：先補算時間，再在「複本」上執行，成功才寫回（失敗不會留下半套修改）
  function runAction(save, type, p, now, extra) {   // extra：伺服器補充的情境（例如 inCave = 人在自己的洞府裡）
    const fn = typeof type === 'string' && Object.hasOwn(ACTIONS, type) && ACTIONS[type]
    if (!fn) fail('未知的操作')
    const out = []
    const caveDone = advance(save, now, out)
    save.v = (save.v || 0) + 1
    const work = JSON.parse(JSON.stringify(save))
    try { fn(work, p || {}, out, Object.assign({}, extra || {}, { now, caveDone })) } catch (e) { e.out = out; throw e }   // 失敗：存檔只保留時間流逝的部分
    autoTools(work, out)
    work.v = save.v + 1
    for (const k of Object.keys(save)) delete save[k]
    Object.assign(save, work)
    return out
  }

  // ????????????????
  const AUCTION = {
    durations: [
      { hours: 2, feePct: 1, minFee: 5 },
      { hours: 6, feePct: 2, minFee: 10 },
      { hours: 24, feePct: 4, minFee: 20 }
    ],
    saleFeePct: 5,
    maxListings: 5
  }
  function auctionListFee(item, qty, start, hours, buyout = 0) {
    const duration = AUCTION.durations.find(d => d.hours === hours)
    if (!duration) return null
    const base = Math.max(start, buyout, (ITEMS[item]?.sell ?? 0) * qty)
    return Math.max(duration.minFee, Math.ceil(base * duration.feePct / 100))
  }
  function auctionSaleFee(price) {
    return Math.ceil(price * AUCTION.saleFeePct / 100)
  }

  const API = { AUCTION, auctionListFee, auctionSaleFee, RETIRED_RECIPES, XP_PILLS, XP_PILL_RATES, withXpPills, isLocked, secretInfo, LOADOUT_MAX, skillReqOk, skillBorrowed, knownSkills, setLoadout, artInfo, artEvent, pickTargets, RESOURCES, RES_TUNE, resourceOf, addShield, absorb, withPractice, onCastHit, castSupport, heartInfo, skillText, HEARTS, setSkillV2, skillV2, skillLayer, masteryInfo, gainMastery, skillStats, usableHearts, setHeart, heartLayer, heartMp, SECT_HOMES, sectHomeOf, useSectScroll, SECT_BUILD, sectBuildCost, setSectBuild, sectBuildLv, donateContrib, sectDonateLeft, sectDonateAdd, MIJING, mijingReward, mijingLeft, mijingUse, PARTY, partyShare, KILL, killRealmMul, CASUAL, casualOn, casualCdLeft, casualXp, ADV, ADV_EVENTS, advRoll, advCost, karmaText, titlesOf, KARMA_TITLES, SECT_WAR, sectWarExp, sectWarText, cleanSectWin, CODEX_MON, CODEX_GATHER, CODEX_CRAFT, CODEX_GROUPS, CODEX_DETAIL, codexAdd, codexDone, codexBonus, codexTitles, codexStats, PILL_CD, isRestorePill, FATE, fatePoints, fateLv, fateCheck, toolId, treeOf, corpseOf, qualityOdds, rollQuality, REFINE, recipeBatch, TOOLS, cleanTools, toolFor, toolRepairCost, gatherMs, rollRarity, LIFE, LIFE_MAX, lifeNeed, lifeAdd, cleanLife, LIFE_NODES, lifeNodesOf, GATHER, gatherCheck, gatherReward, recipeKinds, craftLevels, STATE_KEYS, STORY, storyEvent, RO_AOE_SCALE, RO_AOE_MAX, REALMS, NUM, MAX_LAYER, CULTIVATE_COST, BASE_HP, BASE_MP, HP_PER_LV, MP_PER_LV, lvIdx, hpAt, mpAt, SKILL_GRADES, SKILL_TYPES, fxDmg, fxHeal, fxMp, fxBuff, SKILLS, ATTRIBUTES, STAT_CAP, STAT_META, JADE_RATE, ITEMS, GEAR_LOOKS, gearLook, SHOP_ITEMS, EQUIP_SLOTS, EQUIP_KEY, FORGE_FAIL, forgeFailRate, FORGE_RECIPES, SECT_FORGE, forgeMatUsers, LOOTBOX_POOL, LOCATIONS, PET_GRADES, PET_TEMPLATES, MAX_PETS, REALM_PET_LOOT, BOSS_LOOT_MIN_REALM, BOSS_PET_LOOT, REALM_COMMON_LOOT, LOCATION_FORGE_LOOT, MON_ATK_GROW, MON_HP_GROW, SECT_ALIGNS, BONUS_TYPES, SECTS, MAX_ACTIVE_QUESTS, QUEST_CD_KEY, XP_SLOW_BASE, XP_SLOW_PER_LEVEL, BOSS_SKILLS, BOSS_DMG_PCT, BOSS_MIN_HP_RATIO, REGEN_SCALE, SECLUDE_COST, SAVE_FMT, lv, statPts, statBonus, gearBonus, sectOf, sectBonus, buffVal, maxHp, maxMp, hpRatio, mpRatio, cultCost, required, xpSlow, xpGain, usableSkills, sellPrice, buyPrice, cultivateBonus, chance, TRIB, tribNeeded, tribCheck, tribGuard, tribHit, tribResult, secludeCost, ticketCost, bossAtkCost, realmText, BUFF_LABELS, rewardText, bonusText, findLoc, monsterById, findQuest, questCdLeft, fmtCd, randomInt, lootText, petTpl, petRequired, petMaxed, petEff, petAtk, petStrike, activePet, petBonus, petTraitText, playerAtkRange, newSave, migrate, publicSave, advance, runAction, ACTIONS, ringAtkScale, REALM_SUPPRESS, REALM_SUPPRESS_MAX, fieldHit, fieldDefeat, fieldKill, fieldStrikeParams, bossStrikeParams, bossCounter, bossBlock, skillById, tickSecond, LOOK_OPTS, LOOK_SKINS, cleanLook, OUTFITS, outfitOf, CAVE_BUY, CAVE_SEC_MAX_H, CAVE_BATCH, CAVE_BANK_MAX, caveSecFrac, CAVE_LEVELS, CAVE_MAX_LV, CAVE_SHOP, CAVE_CROPS, CAVE_BEASTS, CAVE_FACS, CAVE_RECIPES, caveSecRate, caveSecCost, caveRate, caveMs, caveRecipe, caveSettle, caveCraftSettle, caveSlots, CAVE_QUEUE_MAX, caveSecStop, cleanCave, newCave, fmtDur, CAVE_W, CAVE_H, CAVE_BASE, caveKeepClear, caveEditable, CAVE_OBJ, CAVE_DECO, CAVE_DECO_OWN_MAX, buyCaveDeco, craftCaveDeco, CAVE_DEFAULT_LAYOUT, caveLayoutOf, caveLayoutCheck, caveDummyOf, caveDummyMove, caveGrid, caveNpcs }
  if (typeof module !== "undefined" && module.exports) module.exports = API
  else root.GameRules = API
})(typeof window !== "undefined" ? window : globalThis)

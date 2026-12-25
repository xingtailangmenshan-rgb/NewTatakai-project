/**
 * 「戦い」仕様書8 — 中央設定ファイル
 * バージョン・マップ・時間・経路・道/橋・資源・建物・職業・武器・兵・敵国・AI・カメラの数値はすべてここで調整できます。
 */

export type BiomeType = 'water' | 'swamp' | 'plains' | 'sand' | 'forest' | 'mountain' | 'snow';

export type WaterKind = 'none' | 'sea' | 'river';

export type SurfaceType = 'water' | 'swamp' | 'plains' | 'forest' | 'rock' | 'snow' | 'sand';

export type BuildingCategory = 'civil' | 'economy' | 'industry' | 'military' | 'other';

export type RulePersonality = '猛将' | '知将' | '謀将' | '守将';

export type EnemyActionKind = '内政' | '侵攻' | '防衛' | '撤退' | '講和';

export type HumanJob =
  | 'unemployed'
  | 'farmer'
  | 'lumberjack'
  | 'miner'
  | 'fisherman'
  | 'carrier'
  | 'merchant'
  | 'recruit'
  | 'soldier';

export type AssignableJob = 'farmer' | 'lumberjack' | 'miner' | 'fisherman' | 'carrier' | 'merchant' | 'soldier';

export type WeaponType = 'sword' | 'spear' | 'bow';

export type FormationType = 'line' | 'wedge' | 'crane';

export type MarchStyle =
  | 'standard'
  | 'vanguard_screen'
  | 'cautious'
  | 'forced'
  | 'flank_envelop'
  | 'defense_line';

export type ResourceDisplayMode = 'prevDay' | 'avg3' | 'avg7';

export type CitizenStatus =
  | '勤務中'
  | '戦闘中'
  | '警戒中'
  | '見張り中'
  | '出漁中'
  | '自由時間'
  | '就寝中'
  | '輸送中'
  | '進軍中'
  | '召集整列'
  | '陣形整列'
  | '後退中'
  | '偵察中';

export type ResourceKey = 'gold' | 'food' | 'wood' | 'stone';

export type BuildingType =
  | 'capital'
  | 'office'
  | 'road'
  | 'bridge'
  | 'house'
  | 'market'
  | 'warehouse'
  | 'farm'
  | 'lumber'
  | 'quarry'
  | 'fishery'
  | 'barracks'
  | 'watchtower'
  | 'ballista'
  | 'wall'
  | 'gate_small'
  | 'gate_large'
  | 'well'
  | 'teahouse'
  | 'shrine'
  | 'plaza'
  | 'merchant_house'
  | 'inn'
  | 'palisade'
  | 'guard_post'
  | 'bonfire';

export type RoadKind = 'none' | 'road' | 'bridge';

export interface ResourceAmount {
  gold: number;
  food: number;
  wood: number;
  stone: number;
}

export interface BuildingConfig {
  type: BuildingType;
  name: string;
  shortName: string;
  size: number; // 正方形の一辺（マス）または長方形の最大辺
  sizeX?: number; // 横幅（rotation=0時）。省略時はsize
  sizeZ?: number; // 奥行（rotation=0時）。省略時はsize
  category?: BuildingCategory; // 建築メニュー5分類
  maxHp: number; // 耐久力
  cost: Partial<ResourceAmount>;
  buildHours: number; // ゲーム内時間（0なら即時完成）
  effectText: string;
  description: string; // 長押しで表示する詳細説明
  maxStorageBonus: Partial<ResourceAmount>;
  housingBonus: number;
  maxSoldierBonus: number;
  localStorageCap?: number; // 建物の貯蔵上限（上限60）
  maxWorkers?: number; // 所属できる働き手の上限（2人）
  workerJob?: AssignableJob; // 生産を担当する職業
  production?: {
    resource: ResourceKey;
    amount: number;
    intervalHours: number; // 1回の作業時間（ゲーム内時間: 0.5 = 30分）
  };
  requiredNearbyBiome?: {
    biomes: BiomeType[];
    radius: number;
    label: string;
  };
  requiresNearbyTreeRadius?: number; // 伐採所の周囲木判定半径（マス）
  requiresNearbyRockRadius?: number; // 石切場の周囲岩判定半径（マス）
  unique?: boolean;
  requiresCapital?: boolean;
  canTrainSoldiers?: boolean;
  isRoadLike?: boolean; // 道・橋フラグ
  isWaterOnly?: boolean; // 橋フラグ
  isWall?: boolean; // 城壁フラグ
  isGate?: boolean; // 城門フラグ
  freeFirst?: boolean; // 最初の1つ無料
  rotatable?: boolean; // 出入口90度回転対応
  allowOutsideTerritory?: boolean; // 統治可能範囲外でも設置可能（道・橋・役所）
  requiresSwampOnly?: boolean; // 沼地のみ設置可能（農場）
  requiresSeaPier?: boolean; // 陸上3×3＋海3×2の桟橋が必要（漁港）
  needsCategory?: 'hygiene' | 'rest' | 'faith' | 'plaza' | 'commerce' | 'defense';
  livingNeedRadius?: number;
  livingNeedScore?: number;
  commerceRadius?: number;
  commerceBonusRate?: number;
}

export interface WeaponConfig {
  type: WeaponType;
  name: string;
  range: number; // 射程（マス）
  arcDeg: number; // 扇の角度（度）
  cooldownSecAt1x: number; // 等速時のクールタイム（現実秒）
  damage: number; // 攻撃力
}

export interface NationPalette {
  id: number;
  name: string;
  borderColor: string;
  borderHex: number;
  bannerHex: number;
  roofAccentHex: number;
  isPlayer: boolean;
}

export interface JobProfile {
  label: string;
  toolLabel: string;
  actionLabel: string;
  baseHp: number;
  atk: number;
  def: number;
  weapon: string;
  armor: string;
}

export const GAME_CONFIG = {
  version: '0.24',

  // === 固定時間刻みシミュレーション ===
  simulation: {
    fixedStepSec: 1 / 60, // 固定ステップ幅（現実秒基準）
    maxSubstepsPerFrame: 24, // 高速時（10×等）のすり抜け防止上限
    maxFrameDtSec: 0.1,
  },

  // === 経路探索・移動・迂回（仕様書5 + 20分ごと再判定・前方の人迂回） ===
  path: {
    roadSpeedMultiplier: 1.3, // 道・橋の上での移動速度倍率
    roadCostMultiplier: 0.52, // 経路探索で道を優先
    bridgeCostMultiplier: 0.58, // 経路探索で橋を優先
    maxExpandedNodes: 48000, // 200×200でも十分届く探索ノード上限
    recheckIntervalHours: 20 / 60, // 20分（ゲーム内）ごとに経路を現状維持か更新か再判定
    stuckRepathHours: 10 / 60, // ゲーム内10分ほど進まない時は経路を作り直す
    aheadAvoidDistance: 1.45, // 進行方向の前方の人を検知する距離
    aheadAvoidHalfWidth: 0.72, // 進行方向の左右検知幅
    aheadAvoidStrength: 1.35, // 少し迂回する横方向ステア強度
  },

  // === マップ生成（蛇行・下流拡幅の河川＋6バイオーム） ===
  map: {
    size: 200,
    sourceSize: 1000,
    heightStep: 0.5,
    maxHeight: 9.5,
    seaLevel: 0.5,
    waterLevel: 0.5,
    seaRatioBase: 0.21,
    seaRatioJitter: 0.04,
    swampMaxHeight: 1.5,
    mountainMinHeight: 4.5,
    snowMinHeight: 7.0,
    riverMaxCount: 8,
    riverMinHeadwaterHeight: 3.0,
    riverMaxHeadwaterHeight: 9.0,
    riverMinHeadwaterSpacing: 28,
    riverMinLength: 28,
    maxMapGenRetries: 28,
    requiredCapitalSpots: 5,
    sandDistanceMin: 4, // 海から4〜8マス以内の平地は砂
    sandDistanceMax: 8,
    maxSlopeForCapital: 0.0,
    maxStepForLandRoute: 0.5,
    maxSlopeForBuilding: 0.0,
    territoryRadius: 30,
    officeTerritoryRadius: 15,
  },

  // === 時間 ===
  time: {
    monthsPerYear: 4,
    daysPerMonth: 31,
    hoursPerDay: 24,
    seasons: ['春', '夏', '秋', '冬'] as const,
    realSecondsPerGameHourAt1x: 15, // 仕様書11：等速でゲーム内1時間 = 現実15秒（2倍速相当、表記はそのまま）
    speeds: [0, 1, 2, 3, 5, 10] as const,
    initialHour: 7,
    initialDay: 1,
    initialMonth: 1,
    initialYear: 1,
  },

  // === 初期資源・保管上限・生産・人口 ===
  economy: {
    initialResources: {
      gold: 0,
      food: 50,
      wood: 200, // 仕様書13：初期木材200
      stone: 0,
    } as ResourceAmount,
    baseStorage: {
      gold: 0,
      food: 0,
      wood: 0,
      stone: 0,
    } as ResourceAmount,
    initialPopulation: 10,
    initialSoldiers: 0,
    foodConsumedPerPopPerDay: 0, // 仕様書12：自然減少を廃止（市場購入でのみ減少）
    goldProducedPerPopPerDay: 0, // 仕様書12：自然増加を廃止（市場取引でのみ増加）
    foodConsumedPerSoldierPerDay: 0, // 仕様書12：自然減少を廃止
    immigrantFoodCost: 30, // 仕様書7：移住者を招く（食糧30・1時間で1人）
    immigrantHours: 1.0,
    aiImmigrantFoodMargin: 60, // 他国が移住者を招く最低食糧余裕
    buildingStorageCap: 60,
    marketStorageCap: 100, // 仕様書12：市場専用の食糧貯蓄上限
    hunger: {
      maxCarriedFood: 10, // 1人が携帯できるパンの上限
      restockThreshold: 3, // パンが3個以下になったら市場へ買いに行く
      eatTriggerPct: 40, // 満腹度40%以下でパンを食べ始める
      eatTargetPct: 80, // 80%以上に達するまで消費
      foodRestorePct: 30, // パン1個で30%回復
      hungrySpeedThresholdPct: 30, // 30%以下で空腹アイコン＋移動0.6倍
      hungrySpeedMult: 0.6,
      drainMinPctPerHour: 6, // 就寝外1時間につき6〜10%減少
      drainMaxPctPerHour: 10,
      foodPriceGold: 0.5, // パン1個あたり換算（必ず2個単位で購入）
      foodBundleSize: 2, // 仕様書13：パンは2個で1銭（1個だけでは買えない）
      foodBundlePriceGold: 1, // 2個で1銭
    },
    carrierMaxLoad: 30,
    carrierLoadHoursPerUnit: 1 / 60, // 荷の積み下ろし：1個につきゲーム内1分
    workerCarryMax: 20, // 木こり・石工の最大携行量
    workerReturnHour: 17, // 17時になったら作業場へ戻る
    lumberChopRadius: 10,
    lumberChopHours: 0.5, // 30分
    lumberWoodPerTree: 6,
    treeRegrowthDays: 14, // 仕様書11：切った木は14日後に再生
    treeRegrowthHours: 14 * 24,
    quarryRadius: 10,
    rockYield: 10, // 旧互換既定値（種類1）
    rockMineHours: 1.0, // 旧互換既定値（種類1）
    rockRegrowthDays: 20, // 旧互換（指示書17で再生廃止）
    rockRegrowthHours: 20 * 24,
    rockWaterCap: 200, // 指示書17：水源性の岩の上限
    rockMountainCap: 100, // 指示書17：山性の岩の上限
    rockWaterInitial: 66, // 指示書17：初期配置（上限の1/3）
    rockMountainInitial: 33, // 指示書17：初期配置（上限の1/3）
    rockWaterDailySpawn: 15, // 指示書17：1日ごとの生成数
    rockMountainDailySpawn: 8, // 指示書17：1日ごとの生成数
    rockWaterRiverRadius: 6, // 指示書17：川から6マス以内
    rockCarryMax: 20, // 指示書17：1回の携行上限
    rockTypes: {
      1: { w: 1, d: 1, stone: 10, mineHours: 1.0 },
      2: { w: 1, d: 2, stone: 25, mineHours: 1.5 },
      3: { w: 2, d: 2, stone: 50, mineHours: 2.0 },
    } as Record<1 | 2 | 3, { w: number; d: number; stone: number; mineHours: number }>,
    quarryMineHours: 1.0,
    quarryStonePerTrip: 20, // 石工が持てるのは20まで（残りはその場に残す）
    farmWorkHours: 0.5, // 30分（モーション周期）
    farmFoodPerTrip: 5,
    farmFoodPer2HoursPerFarmer: 6, // 仕様書18：農夫1人につき2時間で食糧6固定生産
    fisheryTripHours: 3.0, // 仕様書18：漁船は3時間海域をさまよって帰港
    fisheryCatchMin: 5, // 仕様書18：漁獲量ランダム5〜12
    fisheryCatchMax: 12,
    fallDamageMinDrop: 3.0, // 仕様書18：3マス以上落ちるとダメージ（3で10, 6で80）
    fallDamageAt3: 10,
    fallDamageAt6: 80,
    ballistaRange: 8.0, // 仕様書18：バリスタ射程8マス
    ballistaCooldownHours: 20 / 60, // 仕様書18：20分に1発
    ballistaDamage: 50, // 仕様書18：50ダメージ
    watchtowerRangeMultiplier: 2.0, // 仕様書18：見張り台の弓射程2倍
    watchtowerMaxArchers: 4, // 見張り台1基あたり自動配置できる弓兵上限
    maxWorkersPerBuilding: 2, // 伐採所・石切場・農場・漁港は各2人
  },

  // === 視界・発見（仕様書11） ===
  vision: {
    angleDeg: 75, // 顔の向きを中心に75度
    range: 8, // 距離8マス
    headMaxYawDeg: 60, // 首は左右60度まで動く
    checkIntervalSec: 0.16, // 短い間隔で判定して軽量化
    spotDurationHours: 1.0, // 白い枠の表示時間（1時間）
    spotAlertRadius: 10, // 半径10マス以内の味方に位置を共有
    soldierHeadSweepSpeed: 0.65, // 兵士が自然に首を回して警戒する速度
  },

  // === 住民・職業ステータス ===
  citizens: {
    sleepStartHour: 22,
    sleepEndHour: 6,
    workStartHour: 6,
    workEndHour: 18,
    houseCapacity: 3, // 仕様書18：民家1軒の定員を3人へ変更
    barracksCapacity: 10,
    walkSpeed: 1.05,
    soldierMoveSpeed: 1.85,
    carrierSpeed: 1.35,
    separationRadius: 0.56,
    jobs: {
      unemployed: {
        label: '無職',
        toolLabel: 'なし',
        actionLabel: '待機',
        baseHp: 80,
        atk: 3,
        def: 2,
        weapon: 'なし（素手）',
        armor: 'ボロボロの麻布',
      },
      farmer: {
        label: '農夫',
        toolLabel: '鍬',
        actionLabel: '耕す・収穫',
        baseHp: 95,
        atk: 5,
        def: 3,
        weapon: '鉄鍬（くわ）',
        armor: '麦わら帽子・野良着',
      },
      lumberjack: {
        label: '木こり',
        toolLabel: '斧',
        actionLabel: '木を切る',
        baseHp: 105,
        atk: 8,
        def: 4,
        weapon: '木割り斧',
        armor: '厚手の仕事着',
      },
      miner: {
        label: '石工',
        toolLabel: 'つるはし',
        actionLabel: '岩を掘る',
        baseHp: 110,
        atk: 7,
        def: 5,
        weapon: '鉄製鶴嘴（つるはし）',
        armor: '手ぬぐい・革の前掛け',
      },
      fisherman: {
        label: '漁師',
        toolLabel: '釣り竿・籠',
        actionLabel: '漁船で魚を獲る',
        baseHp: 100,
        atk: 6,
        def: 4,
        weapon: '銛・釣り竿',
        armor: '麦わら笠・漁師服',
      },
      carrier: {
        label: '荷運び',
        toolLabel: '天秤棒',
        actionLabel: '荷を担いで運ぶ',
        baseHp: 95,
        atk: 4,
        def: 3,
        weapon: '天秤棒',
        armor: '鉢巻・半纏',
      },
      merchant: {
        label: '商人',
        toolLabel: '算盤・帳面',
        actionLabel: '屋台で食糧を売る',
        baseHp: 90,
        atk: 3,
        def: 3,
        weapon: '算盤（そろばん）',
        armor: '紺前掛け・頭巾',
      },
      recruit: {
        label: '雑兵（未訓練）',
        toolLabel: 'なし',
        actionLabel: '訓練待ち',
        baseHp: 85,
        atk: 4,
        def: 3,
        weapon: 'なし（未装備）',
        armor: '筒袖・国色帯',
      },
      soldier: {
        label: '兵士',
        toolLabel: '剣・槍・弓',
        actionLabel: '武器ごとの攻撃',
        baseHp: 100,
        atk: 10,
        def: 8,
        weapon: '剣',
        armor: '黒漆胴丸・陣笠',
      },
    } as Record<HumanJob, JobProfile>,
  },

  assignableJobOrder: ['farmer', 'lumberjack', 'miner', 'fisherman', 'carrier', 'merchant', 'soldier'] as AssignableJob[],

  // === 武器スペック ===
  weapons: {
    sword: {
      type: 'sword',
      name: '剣',
      range: 1.5,
      arcDeg: 120,
      cooldownSecAt1x: 1.0,
      damage: 10,
    },
    spear: {
      type: 'spear',
      name: '槍',
      range: 2.5,
      arcDeg: 45,
      cooldownSecAt1x: 1.5,
      damage: 14,
    },
    bow: {
      type: 'bow',
      name: '弓',
      range: 6.0,
      arcDeg: 30,
      cooldownSecAt1x: 2.0,
      damage: 8,
    },
  } as Record<WeaponType, WeaponConfig>,

  weaponOrder: ['sword', 'spear', 'bow'] as WeaponType[],

  // === 兵の訓練・召集・決戦（仕様書7） ===
  military: {
    soldierHp: 100,
    foodCost: 10,
    populationCost: 0, // 仕様書7：雑兵を訓練するため追加の人口は消費しない
    trainHours: 0.5, // 30分
    rallyDurationHours: 0.5, // 召集整列はゲーム内30分間
    retreatHpThreshold: 20, // 体力20未満で後ろへ下がる
    battleStandoffMaxHours: 0.5, // 両軍が整ってから30分で攻撃側が必ず突撃
    battleSpacing: 1.15, // 陣形内の兵士間隔（マス）
    battleInitialGap: 10.5, // 対峙時の両軍前線の距離
  },

  formations: {
    line: { type: 'line', name: '横陣', desc: '横に広い列（前：剣・槍／後：弓）' },
    wedge: { type: 'wedge', name: '魚鱗', desc: '中央を尖らせた突破三角形' },
    crane: { type: 'crane', name: '鶴翼', desc: '両翼を前に出した包み込みV字' },
  } as Record<FormationType, { type: FormationType; name: string; desc: string }>,

  formationOrder: ['line', 'wedge', 'crane'] as FormationType[],

  marchStyles: {
    standard: {
      type: 'standard',
      name: '通常行軍',
      speedMult: 1.0,
      vanguardLead: 1.8,
      spacing: 1.1,
      flankAngleDeg: 0,
      desc: '標準の行軍隊形。近接が前衛、弓兵が後衛に付き均衡を保って進む。',
    },
    vanguard_screen: {
      type: 'vanguard_screen',
      name: '先鋒警戒',
      speedMult: 0.94,
      vanguardLead: 2.8,
      spacing: 1.35,
      flankAngleDeg: 0,
      desc: '剣・槍の先鋒を先行させて警戒網を張り、弓兵を後方で保護して進む。',
    },
    cautious: {
      type: 'cautious',
      name: '慎重行軍',
      speedMult: 0.85,
      vanguardLead: 2.2,
      spacing: 1.25,
      flankAngleDeg: 0,
      desc: '隊列を保ちながら伏兵や側面奇襲に備えて堅実に前進する。',
    },
    forced: {
      type: 'forced',
      name: '強行軍',
      speedMult: 1.22,
      vanguardLead: 1.2,
      spacing: 0.95,
      flankAngleDeg: 0,
      desc: '速度を最優先して目標や救援地点へ急行する行軍様式。',
    },
    flank_envelop: {
      type: 'flank_envelop',
      name: '迂回包囲',
      speedMult: 1.06,
      vanguardLead: 2.2,
      spacing: 1.3,
      flankAngleDeg: 36,
      desc: '敵前衛の側面へ回り込み、後衛の弓兵や背後を突く機動行軍。',
    },
    defense_line: {
      type: 'defense_line',
      name: '防衛迎撃',
      speedMult: 1.06,
      vanguardLead: 2.4,
      spacing: 1.25,
      flankAngleDeg: 0,
      desc: '接近する敵の進路を先読みし、要所へ迎撃線を展開する防衛行軍。',
    },
  } as Record<
    MarchStyle,
    {
      type: MarchStyle;
      name: string;
      speedMult: number;
      vanguardLead: number;
      spacing: number;
      flankAngleDeg: number;
      desc: string;
    }
  >,

  marchStyleOrder: [
    'standard',
    'vanguard_screen',
    'cautious',
    'forced',
    'flank_envelop',
    'defense_line',
  ] as MarchStyle[],

  // === 敵国の配置・自動発展・侵略（仕様書11） ===
  enemies: {
    count: 4,
    preferredMinDistance: 41,
    fallbackMinDistance: 35,
    initialSoldiers: 0, // 仕様書11：開始時は宮廷と住民10人のみ
    initialPopulation: 10,
    aggroRadius: 8,
  },

  ai: {
    apiEnabled: false, // 仕様書11：指揮官AIのAPIは設定でオフ（コードは保持）
    model: 'gemini-3.5-flash-lite',
    thinkingLevel: 'minimal' as const,
    planIntervalDays: 3, // ゲーム内3日に1回のみ全敵国まとめて定期計画更新
    planMinActions: 5, // 定期呼び出しの最小行動数
    planMaxActions: 10, // 定期呼び出しの最大行動数
    planTargetHoursMin: 54, // 予想時間合計の下限（時間）
    planTargetHoursMax: 66, // 予想時間合計の上限（時間）
    planActionStallHours: 6, // 資源不足などで進めない場合に後ろへ回す時間
    planMinSteps: 5,
    planMaxSteps: 10,
    warUpdateCooldownMs: 60_000, // 戦争更新は現実時間1分以上あける
    warUpdatePeriodicHours: 24, // 戦争中に出来事がなくても1日ごとに戦争更新
    warCasualtyTriggerRatio: 0.3, // 部隊兵が3割以上減ったら戦争更新
    warCapitalDangerRadius: 20, // 敵軍が宮廷から20マス以内に来たら戦争更新
    intelVisionRadius: 10, // 自国の人・建物からの敵情報視界半径
    recentEventsPerNation: 5, // 各国に渡す直近の出来事件数
    squadMinSize: 3, // 部隊の最小人数（残兵3人未満の例外時を除く）
    squadMaxCount: 4, // 1か国あたりの最大部隊数
    fieldJudgmentIntervalHours: 1 / 60, // 現場判断の周期（ゲーム内1分）
    outnumberedRetreatRatio: 2.0, // 周囲の敵が味方の2倍以上なら味方の方へ下がる
    battleInterceptRadius: 7.5, // 進軍ルート上で防衛軍と立ちはだかった時に決戦発生
    ambushRevealRadius: 5.0, // 森林伏兵が敵に見える距離
    plunderMaxPerSoldier: 20, // 略奪で兵1人が奪える最大資源数
    feintDisengageRadius: 7.5, // 陽動で引き付けて下がる距離
    pursueMaxDistance: 16.0, // 追撃で追いかける最大距離
    scoutDurationHours: 6.0, // 偵察の滞在・調査時間
    truceMinDays: 3, // 講和の停戦日数下限
    truceMaxDays: 10, // 講和の停戦日数上限
    eventCooldownMs: 60_000,
    historyMaxEntries: 50, // 直近50件の呼び出し履歴を保持・保存
    playerSoldierSpikeDelta: 5, // 最近の出来事記録用のしきい値
    rallyCooldownHours: 24, // AI召集の最短間隔（ゲーム内1日）
    actionIntervalHours: 1.0, // ゲーム内1時間ごとに1つ判断・実行
    initialSoldierTarget: 5, // 兵の目標数は5人から
    soldierTargetPerDay: 1, // ゲーム内1日ごとに+1人
    peaceDays: 3, // 開始から3日間はどの国も開戦・侵攻できない
    minSoldiersToAttack: 6, // 兵が6人以上の国から侵攻可能
    attackChancePerDay: 0.82, // 1日1回の開戦判定率
    garrisonKeepSoldiers: 2, // 最小守備残置人数
    invasionCooldownDays: 1, // 撤退後の再出陣までの待機日数
    truceAfterPeaceDays: 5, // 講和後5日間は互いに攻めない
    peaceNoDestroyDays: 5, // 5日間どちらの建物も壊れていないと講和条件
    peaceEnemyEnemyDays: 7, // 敵国どうしは7日以上で講和受諾
    bridgeMaxSpan: 6, // 道がつながらない場合に架ける橋の最大幅
    battleAdvantageRatio: 0.9, // 決戦時にAIが自軍有利とみなす比率
    rulePersonalities: ['猛将', '知将', '謀将', '守将'] as const,
    rulePersonalityTable: {
      猛将: {
        minSoldiers: 5,
        ratio: 0.9,
        ratioWhenTargetDeployed: 0.8,
        garrisonKeep: 2,
        retreatRatio: 0.3,
        buildupTargetRatio: 0.45,
        foodReserveDays: 1.6,
        barracksPerPop: 12,
      },
      知将: {
        minSoldiers: 6,
        ratio: 1.15,
        ratioWhenTargetDeployed: 1.0,
        garrisonKeep: 2,
        retreatRatio: 0.45,
        buildupTargetRatio: 0.38,
        foodReserveDays: 2.0,
        barracksPerPop: 15,
      },
      謀将: {
        minSoldiers: 6,
        ratio: 1.05,
        ratioWhenTargetDeployed: 0.75,
        garrisonKeep: 2,
        retreatRatio: 0.45,
        buildupTargetRatio: 0.36,
        foodReserveDays: 1.8,
        barracksPerPop: 15,
      },
      守将: {
        minSoldiers: 7,
        ratio: 1.45,
        ratioWhenTargetDeployed: 1.35,
        garrisonKeep: 3,
        retreatRatio: 0.55,
        buildupTargetRatio: 0.40,
        foodReserveDays: 2.2,
        barracksPerPop: 14,
      },
    } as Record<
      RulePersonality,
      {
        minSoldiers: number;
        ratio: number;
        ratioWhenTargetDeployed: number;
        garrisonKeep: number;
        retreatRatio: number;
        buildupTargetRatio: number;
        foodReserveDays: number;
        barracksPerPop: number;
      }
    >,
    personalities: ['内政重視', '好戦的', '防備寄り', '機会主義'] as const,
    personalityModifiers: {
      内政重視: { soldierBonus: -1, garrisonKeep: 4, attackChance: 0.18, peaceBonusDays: 1 },
      好戦的: { soldierBonus: 2, garrisonKeep: 2, attackChance: 0.45, peaceBonusDays: 0 },
      防備寄り: { soldierBonus: 0, garrisonKeep: 4, attackChance: 0.15, peaceBonusDays: 1 },
      機会主義: { soldierBonus: 1, garrisonKeep: 3, attackChance: 0.35, peaceBonusDays: 0 },
    } as Record<
      '内政重視' | '好戦的' | '防備寄り' | '機会主義',
      { soldierBonus: number; garrisonKeep: number; attackChance: number; peaceBonusDays: number }
    >,
    actionLabels: {
      build_farm: '農場を建設',
      build_lumber: '伐採所を建設',
      build_quarry: '石切場を建設',
      build_fishery: '漁港を建設',
      build_warehouse: '倉庫を建設',
      build_barracks: '兵舎を建設',
      build_watchtower: '見張り台を建設',
      build_ballista: 'バリスタを建設',
      build_house: '民家を建設',
      build_bridge: '橋を架設',
      build_palisade: '木柵を建設',
      build_guard_post: '辻番所を建設',
      build_well: '井戸を建設',
      build_teahouse: '茶屋を建設',
      build_shrine: '神社を建設',
      build_plaza: '広場を建設',
      build_merchant_house: '商家を建設',
      build_inn: '旅籠を建設',
      build_bonfire: '篝火を建設',
      train_soldier: '兵士を訓練',
      rally: '兵を召集整列',
      launch_invasion: '侵攻を準備・出陣',
      idle: '資源を貯蓄・様子見',
    } as Record<string, string>,
  },

  // === 国カラー ===
  nations: [
    {
      id: 0,
      name: '自国',
      borderColor: '#facc15',
      borderHex: 0xfacc15,
      bannerHex: 0xeab308,
      roofAccentHex: 0xd4a438,
      isPlayer: true,
    },
    {
      id: 1,
      name: '朱の国',
      borderColor: '#ef4444',
      borderHex: 0xef4444,
      bannerHex: 0xdc2626,
      roofAccentHex: 0xb9342a,
      isPlayer: false,
    },
    {
      id: 2,
      name: '蒼の国',
      borderColor: '#3b82f6',
      borderHex: 0x3b82f6,
      bannerHex: 0x2563eb,
      roofAccentHex: 0x29538f,
      isPlayer: false,
    },
    {
      id: 3,
      name: '翠の国',
      borderColor: '#22c55e',
      borderHex: 0x22c55e,
      bannerHex: 0x16a34a,
      roofAccentHex: 0x246b48,
      isPlayer: false,
    },
    {
      id: 4,
      name: '紫の国',
      borderColor: '#a855f7',
      borderHex: 0xa855f7,
      bannerHex: 0x9333ea,
      roofAccentHex: 0x67358c,
      isPlayer: false,
    },
  ] as NationPalette[],

  // === 建物建設上限（仕様書18：nullは無制限、設定変更しやすい構造） ===
  buildingLimits: {
    capital: 1,
    office: 1,
    market: 1,
    warehouse: 1,
    farm: 2,
    lumber: 2,
    quarry: 1,
    fishery: 2,
    barracks: 1,
    watchtower: 3,
    ballista: 2,
    house: null,
    wall: null,
    gate_small: null,
    gate_large: null,
    road: null,
    bridge: null,
    well: null,
    teahouse: null,
    shrine: null,
    plaza: null,
    merchant_house: null,
    inn: null,
    palisade: null,
    guard_post: null,
    bonfire: null,
  } as Record<BuildingType, number | null>,

  // === 建物カテゴリ（仕様書12＋仕様書18拡張） ===
  buildingCategories: [
    { id: 'civil', label: '民事', types: ['capital', 'office', 'house', 'well', 'teahouse', 'shrine', 'plaza'] as BuildingType[] },
    { id: 'economy', label: '経済', types: ['market', 'warehouse', 'merchant_house', 'inn'] as BuildingType[] },
    { id: 'industry', label: '産業', types: ['farm', 'lumber', 'quarry', 'fishery'] as BuildingType[] },
    {
      id: 'military',
      label: '軍事',
      types: ['barracks', 'watchtower', 'ballista', 'wall', 'gate_small', 'gate_large', 'palisade', 'guard_post', 'bonfire'] as BuildingType[],
    },
    { id: 'other', label: 'その他', types: ['road', 'bridge'] as BuildingType[] },
  ] as ReadonlyArray<{ id: BuildingCategory; label: string; types: BuildingType[] }>,

  // === 建物一覧（仕様書12〜18） ===
  buildings: {
    capital: {
      type: 'capital',
      name: '宮廷',
      shortName: '宮廷',
      size: 5,
      sizeX: 5,
      sizeZ: 5,
      category: 'civil',
      maxHp: 500,
      cost: {},
      buildHours: 0,
      effectText: '全資源保管（金200/食200/木200/石100）・統治範囲30マス',
      description: '国の中心となる本殿。半径30マスが統治範囲となり、住民10人が集まります。最初の宮廷は無料。Rキーで回転可能。',
      maxStorageBonus: { gold: 200, food: 200, wood: 200, stone: 100 },
      housingBonus: 0,
      maxSoldierBonus: 0,
      unique: true,
      freeFirst: true,
      requiresCapital: false,
      rotatable: true,
    },
    office: {
      type: 'office',
      name: '役所',
      shortName: '役所',
      size: 4,
      sizeX: 4,
      sizeZ: 4,
      category: 'civil',
      maxHp: 260,
      cost: { wood: 120, stone: 20 },
      buildHours: 1.5,
      effectText: '統治範囲+15マス（範囲外にも建設可・上限1）',
      description: '領土を広げる地方の庁舎。統治可能範囲の外にも建てられ、完成すると半径15マスが自国の領土になります。他国の既存領土は上書きしません。',
      maxStorageBonus: {},
      housingBonus: 0,
      maxSoldierBonus: 0,
      requiresCapital: true,
      allowOutsideTerritory: true,
      rotatable: true,
    },
    road: {
      type: 'road',
      name: '道',
      shortName: '道',
      size: 1,
      sizeX: 1,
      sizeZ: 1,
      category: 'other',
      maxHp: 80,
      cost: { wood: 2 },
      buildHours: 0,
      effectText: '移動速度1.3倍・経路優先（沼地可・木2/マス）',
      description: '陸上や沼地に敷ける1マスの石畳道。統治可能範囲外にも敷設でき、標高差があると自動で階段がつながります。',
      maxStorageBonus: {},
      housingBonus: 0,
      maxSoldierBonus: 0,
      requiresCapital: true,
      isRoadLike: true,
      allowOutsideTerritory: true,
      rotatable: false,
    },
    bridge: {
      type: 'bridge',
      name: '橋',
      shortName: '橋',
      size: 1,
      sizeX: 1,
      sizeZ: 1,
      category: 'other',
      maxHp: 120,
      cost: { wood: 10 },
      buildHours: 0,
      effectText: '水上を通行可能・移動1.3倍（木10/マス・範囲外可）',
      description: '川や水域に架ける木橋。統治可能範囲外にも設置でき、地面との高低差は自動で階段状につながります。',
      maxStorageBonus: {},
      housingBonus: 0,
      maxSoldierBonus: 0,
      requiresCapital: true,
      isRoadLike: true,
      isWaterOnly: true,
      allowOutsideTerritory: true,
      rotatable: false,
    },
    house: {
      type: 'house',
      name: '民家',
      shortName: '民家',
      size: 3,
      sizeX: 3,
      sizeZ: 3,
      category: 'civil',
      maxHp: 180,
      cost: { wood: 30 },
      buildHours: 0.5,
      effectText: '居住+3（3×3・制限なし）',
      description: '住民3人が暮らす3×3の住まい。町屋風の庭と軒先を持ち、住民は職場に最も近い空きのある民家へ優先して移り住みます。Rキーで回転可能。',
      maxStorageBonus: {},
      housingBonus: 3,
      maxSoldierBonus: 0,
      requiresCapital: true,
      rotatable: true,
    },
    well: {
      type: 'well',
      name: '井戸',
      shortName: '井戸',
      size: 1,
      sizeX: 1,
      sizeZ: 1,
      category: 'civil',
      maxHp: 110,
      cost: { wood: 15, stone: 5 },
      buildHours: 0.25,
      effectText: '生活需要[衛生]・周囲の空腹低下を緩和（制限なし）',
      description: '住民の暮らしに欠かせない石組みの井戸。周囲8マスの住居・職場の生活充実度を高め、空腹の減りを抑えて作業能率を支えます。',
      maxStorageBonus: {},
      housingBonus: 0,
      maxSoldierBonus: 0,
      requiresCapital: true,
      rotatable: false,
      needsCategory: 'hygiene',
      livingNeedRadius: 9,
      livingNeedScore: 18,
    },
    teahouse: {
      type: 'teahouse',
      name: '茶屋',
      shortName: '茶屋',
      size: 2,
      sizeX: 2,
      sizeZ: 2,
      category: 'civil',
      maxHp: 130,
      cost: { wood: 35 },
      buildHours: 0.5,
      effectText: '生活需要[憩い]・移動と作業効率向上（制限なし）',
      description: '住民が一息つく赤い毛氈の茶屋。周囲10マスの生活充実度を高め、歩く速度と作業ペースを少し引き上げます。',
      maxStorageBonus: {},
      housingBonus: 0,
      maxSoldierBonus: 0,
      requiresCapital: true,
      rotatable: true,
      needsCategory: 'rest',
      livingNeedRadius: 11,
      livingNeedScore: 24,
    },
    shrine: {
      type: 'shrine',
      name: '神社',
      shortName: '神社',
      size: 2,
      sizeX: 2,
      sizeZ: 2,
      category: 'civil',
      maxHp: 180,
      cost: { wood: 40, stone: 15 },
      buildHours: 0.8,
      effectText: '生活需要[信仰]・士気と治安が安定（制限なし）',
      description: '朱の鳥居を構えた町の鎮守。周囲12マスの住民の士気と生活充実度を大きく高めます。',
      maxStorageBonus: {},
      housingBonus: 0,
      maxSoldierBonus: 0,
      requiresCapital: true,
      rotatable: true,
      needsCategory: 'faith',
      livingNeedRadius: 13,
      livingNeedScore: 28,
    },
    plaza: {
      type: 'plaza',
      name: '広場',
      shortName: '広場',
      size: 3,
      sizeX: 3,
      sizeZ: 3,
      category: 'civil',
      maxHp: 180,
      cost: { wood: 30, stone: 30 },
      buildHours: 0.8,
      effectText: '生活需要[交流]・街の賑わいと移動速度+（制限なし）',
      description: '石畳と桜木・提灯を備えた開かれた広場。周囲14マスの生活充実度と賑わいを高め、通行路としても使えます。',
      maxStorageBonus: {},
      housingBonus: 0,
      maxSoldierBonus: 0,
      requiresCapital: true,
      rotatable: true,
      needsCategory: 'plaza',
      livingNeedRadius: 14,
      livingNeedScore: 30,
    },
    market: {
      type: 'market',
      name: '市場',
      shortName: '市場',
      size: 7,
      sizeX: 7,
      sizeZ: 7,
      category: 'economy',
      maxHp: 240,
      cost: { wood: 100 },
      buildHours: 2.0,
      effectText: '商人5人まで・パン販売（2個1銭）・貯蓄100・上限1',
      description: '5つの屋台と荷積場を備えた市場。周囲に商家や旅籠があると売上金が増えます。',
      maxStorageBonus: {},
      housingBonus: 0,
      maxSoldierBonus: 0,
      localStorageCap: 100,
      maxWorkers: 5,
      workerJob: 'merchant',
      requiresCapital: true,
      rotatable: true,
    },
    warehouse: {
      type: 'warehouse',
      name: '倉庫',
      shortName: '倉庫',
      size: 3,
      sizeX: 3,
      sizeZ: 3,
      category: 'economy',
      maxHp: 150,
      cost: { wood: 80 },
      buildHours: 1,
      effectText: '全資源の最大保管量+200（個別貯蔵・上限1）',
      description: '金・食糧・木・石をそれぞれ200まで個別に保管します。満杯になると吹き出しで知らせます。',
      maxStorageBonus: { gold: 200, food: 200, wood: 200, stone: 200 },
      housingBonus: 0,
      maxSoldierBonus: 0,
      requiresCapital: true,
      rotatable: true,
    },
    merchant_house: {
      type: 'merchant_house',
      name: '商家',
      shortName: '商家',
      size: 2,
      sizeX: 2,
      sizeZ: 2,
      category: 'economy',
      maxHp: 160,
      cost: { wood: 45, gold: 10 },
      buildHours: 0.8,
      effectText: '市場連動：周囲14マスの市場販売で金収入+25%（制限なし）',
      description: '市場や住居の近くに建てる問屋・商家。市場でパンが売れるたびに追加の取引利益をもたらします。',
      maxStorageBonus: {},
      housingBonus: 0,
      maxSoldierBonus: 0,
      requiresCapital: true,
      rotatable: true,
      needsCategory: 'commerce',
      commerceRadius: 15,
      commerceBonusRate: 0.25,
    },
    inn: {
      type: 'inn',
      name: '旅籠',
      shortName: '旅籠',
      size: 3,
      sizeX: 3,
      sizeZ: 3,
      category: 'economy',
      maxHp: 210,
      cost: { wood: 70, gold: 15 },
      buildHours: 1.2,
      effectText: '市場連動：金収入+35%＆周囲生活需要+20（制限なし）',
      description: '旅人や商人が逗留する二階建ての宿屋。近隣の市場取引を活性化し、街の賑わいと生活充実度を底上げします。',
      maxStorageBonus: {},
      housingBonus: 0,
      maxSoldierBonus: 0,
      requiresCapital: true,
      rotatable: true,
      needsCategory: 'rest',
      livingNeedRadius: 12,
      livingNeedScore: 20,
      commerceRadius: 18,
      commerceBonusRate: 0.35,
    },
    farm: {
      type: 'farm',
      name: '農場',
      shortName: '農場',
      size: 3,
      sizeX: 3,
      sizeZ: 3,
      category: 'industry',
      maxHp: 150,
      cost: { wood: 40 },
      buildHours: 1,
      effectText: '沼地限定・農夫1人につき2時間で食糧+6（最大2人・貯蔵60・上限2）',
      description: '沼地にのみ建設できる水田農場。農夫が勤務していると移動時間に左右されず、1人につきゲーム内2時間で食糧+6を安定生産します。',
      maxStorageBonus: {},
      housingBonus: 0,
      maxSoldierBonus: 0,
      localStorageCap: 60,
      maxWorkers: 2,
      workerJob: 'farmer',
      production: { resource: 'food', amount: 6, intervalHours: 2.0 },
      requiresCapital: true,
      requiresSwampOnly: true,
      rotatable: true,
    },
    lumber: {
      type: 'lumber',
      name: '伐採所',
      shortName: '伐採所',
      size: 3,
      sizeX: 3,
      sizeZ: 3,
      category: 'industry',
      maxHp: 150,
      cost: { wood: 40 },
      buildHours: 1,
      effectText: '木+6 / 30分（半径10マス・最大2人・上限2）',
      description: '木こりが半径10マス以内の木を30分かけて伐採。切った木は14日後に再生します。最初の1軒は無料。',
      maxStorageBonus: {},
      housingBonus: 0,
      maxSoldierBonus: 0,
      localStorageCap: 60,
      maxWorkers: 2,
      workerJob: 'lumberjack',
      requiresNearbyTreeRadius: 10,
      freeFirst: true,
      requiresCapital: true,
      rotatable: true,
    },
    quarry: {
      type: 'quarry',
      name: '石切場',
      shortName: '石切場',
      size: 3,
      sizeX: 3,
      sizeZ: 3,
      category: 'industry',
      maxHp: 150,
      cost: { wood: 60 },
      buildHours: 1,
      effectText: '石10/25/50（1〜2時間・最大20携行・貯蔵60・上限1）',
      description: '石工が水源性の岩や山性の岩を採掘。小(1×1:石10/1h)・中(1×2:石25/1.5h)・大(2×2:石50/2h)。掘り終えた岩は消滅し、毎日少しずつ新たに湧きます。',
      maxStorageBonus: {},
      housingBonus: 0,
      maxSoldierBonus: 0,
      localStorageCap: 60,
      maxWorkers: 2,
      workerJob: 'miner',
      requiresNearbyRockRadius: 10,
      requiresCapital: true,
      rotatable: true,
    },
    fishery: {
      type: 'fishery',
      name: '漁港',
      shortName: '漁港',
      size: 5,
      sizeX: 3,
      sizeZ: 5,
      category: 'industry',
      maxHp: 220,
      cost: { wood: 80, stone: 20 },
      buildHours: 1.5,
      effectText: '海辺専用3×5・漁船3h漁で食糧5〜12（最大2人・上限2）',
      description: '陸3×3と海上の桟橋3×2からなる漁港（川は不可）。漁師が船を出し、海を3時間巡って食糧5〜12を持ち帰ります。Rキーで桟橋向きを回転。',
      maxStorageBonus: {},
      housingBonus: 0,
      maxSoldierBonus: 0,
      localStorageCap: 60,
      maxWorkers: 2,
      workerJob: 'fisherman',
      requiresCapital: true,
      requiresSeaPier: true,
      rotatable: true,
    },
    barracks: {
      type: 'barracks',
      name: '兵舎',
      shortName: '兵舎',
      size: 5,
      sizeX: 5,
      sizeZ: 5,
      category: 'military',
      maxHp: 300,
      cost: { wood: 100 },
      buildHours: 2,
      effectText: '最大兵力+10・剣/槍/弓を訓練・召集可能（上限1）',
      description: '住民を訓練して兵士へ育てます。「召集」で出陣中以外の全兵士を30分間整列させられます。',
      maxStorageBonus: {},
      housingBonus: 0,
      maxSoldierBonus: 10,
      requiresCapital: true,
      canTrainSoldiers: true,
      rotatable: true,
    },
    watchtower: {
      type: 'watchtower',
      name: '見張り台',
      shortName: '見張り台',
      size: 3,
      sizeX: 3,
      sizeZ: 3,
      category: 'military',
      maxHp: 320,
      cost: { stone: 50 },
      buildHours: 1.5,
      effectText: '3×3・防衛時に弓兵が登り射程2倍・城壁接続（上限3）',
      description: '城壁の内側に築く高い物見櫓。周囲8マスの城壁と接続でき、防衛時に味方の弓兵が自動で登って通常の2倍（12マス）の射程で射撃します。',
      maxStorageBonus: {},
      housingBonus: 0,
      maxSoldierBonus: 0,
      requiresCapital: true,
      isWall: true,
      rotatable: true,
    },
    ballista: {
      type: 'ballista',
      name: 'バリスタ',
      shortName: 'バリスタ',
      size: 3,
      sizeX: 3,
      sizeZ: 3,
      category: 'military',
      maxHp: 300,
      cost: { stone: 100 },
      buildHours: 2.0,
      effectText: '3×3・半径8マス自動追尾50ダメージ・20分/1発（上限2）',
      description: '見張り台と同じ高さの石造台座に据えた大型弩砲。半径8マス以内の敵1体を追尾する矢をゲーム内20分に1発放ち、50ダメージを与えます。',
      maxStorageBonus: {},
      housingBonus: 0,
      maxSoldierBonus: 0,
      requiresCapital: true,
      rotatable: true,
    },
    wall: {
      type: 'wall',
      name: '城壁',
      shortName: '城壁',
      size: 1,
      sizeX: 1,
      sizeZ: 1,
      category: 'military',
      maxHp: 300,
      cost: { stone: 10 },
      buildHours: 0.5,
      effectText: '耐久300・周囲8マスの城壁/門/見張り台と自動接続',
      description: '周囲8マスの城壁・城門・見張り台の位置に応じて形状が自動でつながる防御壁。移動・攻撃・視線を遮ります。',
      maxStorageBonus: {},
      housingBonus: 0,
      maxSoldierBonus: 0,
      requiresCapital: true,
      isWall: true,
      rotatable: false,
    },
    gate_small: {
      type: 'gate_small',
      name: '小城門',
      shortName: '小門',
      size: 1,
      sizeX: 1,
      sizeZ: 1,
      category: 'military',
      maxHp: 400,
      cost: { stone: 40 },
      buildHours: 1.0,
      effectText: '1×1 耐久400・平時は開放/戦時は味方のみ通行',
      description: '回転可能な1×1の城門。戦争時は閉まり、味方が通る時だけ開閉します。敵は壊さないと通れません。',
      maxStorageBonus: {},
      housingBonus: 0,
      maxSoldierBonus: 0,
      requiresCapital: true,
      isGate: true,
      rotatable: true,
    },
    gate_large: {
      type: 'gate_large',
      name: '大城門',
      shortName: '大門',
      size: 2,
      sizeX: 2,
      sizeZ: 1,
      category: 'military',
      maxHp: 700,
      cost: { stone: 80 },
      buildHours: 1.5,
      effectText: '1×2 耐久700・平時は開放/戦時は味方のみ通行',
      description: '横に広い巨大な城門（回転可）。出入り口マスには建物を置けません。敵は壊さないと通れません。',
      maxStorageBonus: {},
      housingBonus: 0,
      maxSoldierBonus: 0,
      requiresCapital: true,
      isGate: true,
      rotatable: true,
    },
    palisade: {
      type: 'palisade',
      name: '木柵',
      shortName: '木柵',
      size: 1,
      sizeX: 1,
      sizeZ: 1,
      category: 'military',
      maxHp: 140,
      cost: { wood: 8 },
      buildHours: 0.2,
      effectText: '木だけで築ける1×1防衛柵（耐久140・制限なし）',
      description: '石を使わず木材8で素早く設置できる簡易防衛柵。敵の侵入経路を狭め、街の外縁を守ります。',
      maxStorageBonus: {},
      housingBonus: 0,
      maxSoldierBonus: 0,
      requiresCapital: true,
      isWall: true,
      rotatable: false,
    },
    guard_post: {
      type: 'guard_post',
      name: '辻番所',
      shortName: '番所',
      size: 2,
      sizeX: 2,
      sizeZ: 2,
      category: 'military',
      maxHp: 200,
      cost: { wood: 30, stone: 10 },
      buildHours: 0.5,
      effectText: '2×2・街道の見張りと生活安心+16（制限なし）',
      description: '街道や門の脇に建てる木造の警備詰め所。視界を補い、付近の住民に安心感を与えて生活充実度を高めます。',
      maxStorageBonus: {},
      housingBonus: 0,
      maxSoldierBonus: 0,
      requiresCapital: true,
      rotatable: true,
      needsCategory: 'defense',
      livingNeedRadius: 11,
      livingNeedScore: 16,
    },
    bonfire: {
      type: 'bonfire',
      name: '篝火',
      shortName: '篝火',
      size: 1,
      sizeX: 1,
      sizeZ: 1,
      category: 'military',
      maxHp: 90,
      cost: { wood: 10 },
      buildHours: 0.2,
      effectText: '1×1・夜間の街角照らしと警戒士気+10（制限なし）',
      description: '石組の上に薪を焚く城下の篝火。夜間の町並みを明るく照らし、守備意識と街の雰囲気を高めます。',
      maxStorageBonus: {},
      housingBonus: 0,
      maxSoldierBonus: 0,
      requiresCapital: true,
      rotatable: false,
      needsCategory: 'defense',
      livingNeedRadius: 8,
      livingNeedScore: 10,
    },
  } as Record<BuildingType, BuildingConfig>,

  buildingOrder: [
    'capital',
    'office',
    'house',
    'well',
    'teahouse',
    'shrine',
    'plaza',
    'market',
    'warehouse',
    'merchant_house',
    'inn',
    'farm',
    'lumber',
    'quarry',
    'fishery',
    'barracks',
    'watchtower',
    'ballista',
    'wall',
    'gate_small',
    'gate_large',
    'palisade',
    'guard_post',
    'bonfire',
    'road',
    'bridge',
  ] as BuildingType[],

  // === カメラ操作（初期角度固定） ===
  camera: {
    initialFrustumSize: 48,
    titleFrustumSize: 64,
    minFrustumSize: 16,
    maxFrustumSize: 170,
    zoomSensitivity: 0.0014,
    panSpeed: 36,
    rotateSpeed: 1.45,
    dampingLambda: 9.5,
    elevationAngle: Math.atan(1 / Math.SQRT2),
    initialAzimuth: Math.PI / 4,
    distance: 220,
  },

  // === バイオーム配色（ver. 0.19 コントラスト強化） ===
  biomes: {
    water: { name: '水域', topHex: 0x206582, sideHex: 0x1c4152 },
    swamp: { name: '沼地', topHex: 0x435634, sideHex: 0x333125 },
    plains: { name: '平原', topHex: 0x6b973b, sideHex: 0x61482c },
    sand: { name: '砂浜', topHex: 0xdcc07c, sideHex: 0xa2864d },
    forest: { name: '森林', topHex: 0x346226, sideHex: 0x4c3723 },
    mountain: { name: '山岳', topHex: 0x66645d, sideHex: 0x484641 },
    snow: { name: '雪山', topHex: 0xf1f5f9, sideHex: 0x7c8693 },
  } as Record<BiomeType, { name: string; topHex: number; sideHex: number }>,
} as const;

export function getBuildingLimit(type: BuildingType): number | null {
  return GAME_CONFIG.buildingLimits[type] ?? null;
}


/**
 * 「戦い」仕様書8 — 中央設定ファイル
 * バージョン・マップ・時間・経路・道/橋・資源・建物・職業・武器・兵・敵国・AI・カメラの数値はすべてここで調整できます。
 */

export type BiomeType = 'water' | 'swamp' | 'plains' | 'forest' | 'mountain' | 'snow';

export type SurfaceType = 'water' | 'swamp' | 'plains' | 'forest' | 'rock' | 'snow' | 'sand';

export type HumanJob =
  | 'unemployed'
  | 'farmer'
  | 'lumberjack'
  | 'miner'
  | 'carrier'
  | 'recruit'
  | 'soldier';

export type AssignableJob = 'farmer' | 'lumberjack' | 'miner' | 'carrier' | 'soldier';

export type WeaponType = 'sword' | 'spear' | 'bow';

export type FormationType = 'line' | 'wedge' | 'crane';

export type CitizenStatus =
  | '勤務中'
  | '戦闘中'
  | '警戒中'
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
  | 'road'
  | 'bridge'
  | 'farm'
  | 'lumber'
  | 'quarry'
  | 'barracks'
  | 'house'
  | 'warehouse';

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
  size: number; // 正方形の一辺（マス）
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
  rotatable?: boolean; // 出入口90度回転対応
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
  version: '0.15',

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
    maxExpandedNodes: 16000, // 100×100でも十分届く探索ノード上限
    recheckIntervalHours: 20 / 60, // 20分（ゲーム内）ごとに経路を現状維持か更新か再判定
    stuckRepathHours: 10 / 60, // ゲーム内10分ほど進まない時は経路を作り直す
    aheadAvoidDistance: 1.45, // 進行方向の前方の人を検知する距離
    aheadAvoidHalfWidth: 0.72, // 進行方向の左右検知幅
    aheadAvoidStrength: 1.35, // 少し迂回する横方向ステア強度
  },

  // === マップ生成（蛇行・下流拡幅の河川＋6バイオーム） ===
  map: {
    size: 100,
    sourceSize: 500,
    heightStep: 0.5,
    maxHeight: 9.5,
    seaLevel: 0.5,
    waterLevel: 0.5,
    seaRatioBase: 0.21,
    seaRatioJitter: 0.04,
    swampMaxHeight: 1.5,
    mountainMinHeight: 4.5,
    snowMinHeight: 7.0,
    riverMaxCount: 6,
    riverMinHeadwaterHeight: 3.0,
    riverMaxHeadwaterHeight: 9.0,
    riverMinHeadwaterSpacing: 16,
    riverMinLength: 16,
    maxMapGenRetries: 28,
    requiredCapitalSpots: 5,
    maxSlopeForCapital: 0.0,
    maxStepForLandRoute: 0.5,
    maxSlopeForBuilding: 0.0,
    territoryRadius: 20,
  },

  // === 時間 ===
  time: {
    monthsPerYear: 4,
    daysPerMonth: 31,
    hoursPerDay: 24,
    seasons: ['春', '夏', '秋', '冬'] as const,
    realSecondsPerGameHourAt1x: 30, // 等速でゲーム内1時間 = 現実30秒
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
      wood: 60, // 道や橋もすぐ試せるよう余裕を確保
      stone: 0,
    } as ResourceAmount,
    baseStorage: {
      gold: 200,
      food: 50,
      wood: 60,
      stone: 0,
    } as ResourceAmount,
    initialPopulation: 10,
    initialSoldiers: 0,
    foodConsumedPerPopPerDay: 1,
    goldProducedPerPopPerDay: 2,
    foodConsumedPerSoldierPerDay: 2,
    immigrantFoodCost: 30, // 仕様書7：移住者を招く（食糧30・1時間で1人）
    immigrantHours: 1.0,
    aiImmigrantFoodMargin: 60, // 他国が移住者を招く最低食糧余裕
    buildingStorageCap: 60,
    carrierMaxLoad: 30,
    carrierLoadHoursPerUnit: 1 / 60, // 荷の積み下ろし：1個につきゲーム内1分
    workerCarryMax: 20, // 木こり・石工の最大携行量
    workerReturnHour: 17, // 17時になったら作業場へ戻る
    lumberChopRadius: 10,
    lumberChopHours: 0.5, // 30分
    lumberWoodPerTree: 6,
    treeRegrowthHours: 2.0, // 伐採所ごとにゲーム内2時間で1本再生
    quarryRadius: 10,
    quarryMineHours: 0.5, // 30分
    quarryStonePerTrip: 6,
    farmWorkHours: 0.5, // 30分
    farmFoodPerTrip: 5,
    maxWorkersPerBuilding: 2, // 伐採所・石切場・農場は各2人
  },

  // === 住民・職業ステータス ===
  citizens: {
    sleepStartHour: 22,
    sleepEndHour: 6,
    workStartHour: 6,
    workEndHour: 18,
    houseCapacity: 5,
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

  assignableJobOrder: ['farmer', 'lumberjack', 'miner', 'carrier', 'soldier'] as AssignableJob[],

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

  // === 敵国の配置・自動発展・侵略（仕様書6） ===
  enemies: {
    count: 4,
    preferredMinDistance: 41,
    fallbackMinDistance: 35,
    initialSoldiers: 5,
    initialPopulation: 10,
    aggroRadius: 11,
  },

  ai: {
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
    minSoldiersToAttack: 8, // 兵が8人以上の国が対象
    attackChancePerDay: 0.3, // 1日1回30%の確率で出陣
    garrisonKeepSoldiers: 3, // 3人は守りに残す
    invasionCooldownDays: 2, // 出陣後、次の出陣まで2日あける
    bridgeMaxSpan: 6, // 道がつながらない場合に架ける橋の最大幅
    battleAdvantageRatio: 0.9, // 決戦時にAIが自軍有利とみなす比率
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
      build_warehouse: '倉庫を建設',
      build_barracks: '兵舎を建設',
      build_house: '民家を建設',
      build_bridge: '橋を架設',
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

  // === 建物一覧 ===
  buildings: {
    capital: {
      type: 'capital',
      name: '首都（宮廷）',
      shortName: '宮廷',
      size: 5,
      maxHp: 500,
      cost: {},
      buildHours: 0,
      effectText: '食糧+200 / 木+200 保管・居住+10・木+2/時',
      description: '国の中心となる本殿。半径20マスが統治範囲となり、毎時木を2直接産出します。Rキーで出入口を回転できます。',
      maxStorageBonus: { food: 200, wood: 200 },
      housingBonus: 10,
      maxSoldierBonus: 0,
      production: { resource: 'wood', amount: 2, intervalHours: 1 },
      unique: true,
      requiresCapital: false,
      rotatable: true,
    },
    road: {
      type: 'road',
      name: '道',
      shortName: '道',
      size: 1,
      maxHp: 80,
      cost: { wood: 1 },
      buildHours: 0,
      effectText: '移動速度1.3倍・経路優先（木1/マス）',
      description: '陸上に敷ける1マスの石畳道。ドラッグで連続仮置きし「決定」で一括建設。自国の道や領土につながっていれば範囲外にも延長できます。',
      maxStorageBonus: {},
      housingBonus: 0,
      maxSoldierBonus: 0,
      requiresCapital: true,
      isRoadLike: true,
      rotatable: false,
    },
    bridge: {
      type: 'bridge',
      name: '橋',
      shortName: '橋',
      size: 1,
      maxHp: 120,
      cost: { wood: 5 },
      buildHours: 0,
      effectText: '水上を通行可能・移動1.3倍（木5/マス）',
      description: '川や水域に架ける木橋。ドラッグで連続仮置きできます。自国の道や領土につながっていれば範囲外にも架けられます。',
      maxStorageBonus: {},
      housingBonus: 0,
      maxSoldierBonus: 0,
      requiresCapital: true,
      isRoadLike: true,
      isWaterOnly: true,
      rotatable: false,
    },
    house: {
      type: 'house',
      name: '民家',
      shortName: '民家',
      size: 2,
      maxHp: 150,
      cost: { wood: 15 },
      buildHours: 0.5,
      effectText: '居住+5',
      description: '住民5人が暮らす住まい。夜（22時〜6時）に帰宅して就寝します。出入口はRキーで回転可能。',
      maxStorageBonus: {},
      housingBonus: 5,
      maxSoldierBonus: 0,
      requiresCapital: true,
      rotatable: true,
    },
    farm: {
      type: 'farm',
      name: '農場',
      shortName: '農場',
      size: 3,
      maxHp: 150,
      cost: { wood: 20 },
      buildHours: 1,
      effectText: '食糧+5 / 30分（最大2人・貯蔵60）',
      description: '農夫が農場内で30分耕し、納屋へ運ぶと食糧+5が貯蔵されます。荷運びが宮廷・倉庫へ搬入すると資源に加算されます。',
      maxStorageBonus: {},
      housingBonus: 0,
      maxSoldierBonus: 0,
      localStorageCap: 60,
      maxWorkers: 2,
      workerJob: 'farmer',
      production: { resource: 'food', amount: 5, intervalHours: 0.5 },
      requiresCapital: true,
      rotatable: true,
    },
    lumber: {
      type: 'lumber',
      name: '伐採所',
      shortName: '伐採所',
      size: 3,
      maxHp: 150,
      cost: { wood: 20 },
      buildHours: 1,
      effectText: '木+6 / 30分（半径10マス・最大2人・貯蔵60）',
      description: '木こりが半径10マス以内の木を30分かけて伐採し、運び戻ると木+6貯蔵。切った木は2時間ごとに1本再生します。',
      maxStorageBonus: {},
      housingBonus: 0,
      maxSoldierBonus: 0,
      localStorageCap: 60,
      maxWorkers: 2,
      workerJob: 'lumberjack',
      requiresNearbyTreeRadius: 10,
      requiresCapital: true,
      rotatable: true,
    },
    quarry: {
      type: 'quarry',
      name: '石切場',
      shortName: '石切場',
      size: 3,
      maxHp: 150,
      cost: { wood: 30 },
      buildHours: 1,
      effectText: '石+6 / 30分・石保管+100（半径10マスに岩・最大2人）',
      description: '石工が半径10マス以内の岩を30分掘り、運び戻ると石+6貯蔵（貯蔵上限60）。岩はなくなりません。',
      maxStorageBonus: { stone: 100 },
      housingBonus: 0,
      maxSoldierBonus: 0,
      localStorageCap: 60,
      maxWorkers: 2,
      workerJob: 'miner',
      requiresNearbyRockRadius: 10,
      requiresCapital: true,
      rotatable: true,
    },
    warehouse: {
      type: 'warehouse',
      name: '倉庫',
      shortName: '倉庫',
      size: 3,
      maxHp: 150,
      cost: { wood: 40 },
      buildHours: 1,
      effectText: '全資源の最大保管量+200',
      description: '金・食糧・木・石の保管上限をそれぞれ200増やします。荷運びが資源を運び込む拠点としても機能します。',
      maxStorageBonus: { gold: 200, food: 200, wood: 200, stone: 200 },
      housingBonus: 0,
      maxSoldierBonus: 0,
      requiresCapital: true,
      rotatable: true,
    },
    barracks: {
      type: 'barracks',
      name: '兵舎（訓練所）',
      shortName: '兵舎',
      size: 5,
      maxHp: 300,
      cost: { wood: 50 },
      buildHours: 2,
      effectText: '最大兵力+10・剣/槍/弓を訓練・召集可能',
      description: '住民を訓練して兵士へ育てます。「召集」で出陣中以外の全兵士を30分間整列させられます。',
      maxStorageBonus: {},
      housingBonus: 0,
      maxSoldierBonus: 10,
      requiresCapital: true,
      canTrainSoldiers: true,
      rotatable: true,
    },
  } as Record<BuildingType, BuildingConfig>,

  buildingOrder: [
    'capital',
    'road',
    'bridge',
    'house',
    'farm',
    'lumber',
    'quarry',
    'warehouse',
    'barracks',
  ] as BuildingType[],

  // === カメラ操作（初期角度固定） ===
  camera: {
    initialFrustumSize: 48,
    titleFrustumSize: 56,
    minFrustumSize: 16,
    maxFrustumSize: 115,
    zoomSensitivity: 0.0014,
    panSpeed: 32,
    rotateSpeed: 1.45,
    dampingLambda: 9.5,
    elevationAngle: Math.atan(1 / Math.SQRT2),
    initialAzimuth: Math.PI / 4,
    distance: 150,
  },

  // === バイオーム配色 ===
  biomes: {
    water: { name: '水域', topHex: 0x3b7a94, sideHex: 0x355c6e },
    swamp: { name: '沼地', topHex: 0x5c6e4b, sideHex: 0x4d4a3a },
    plains: { name: '平原', topHex: 0x88ab59, sideHex: 0x7c6142 },
    forest: { name: '森林', topHex: 0x568443, sideHex: 0x675038 },
    mountain: { name: '山岳', topHex: 0x7e7d78, sideHex: 0x64625e },
    snow: { name: '雪山', topHex: 0xe7edf2, sideHex: 0x9aa3ad },
  } as Record<BiomeType, { name: string; topHex: number; sideHex: number }>,
} as const;

/**
 * 「戦い」仕様書8 — 中央設定ファイル
 * バージョン・マップ・時間・経路・道/橋・資源・建物・職業・武器・兵・敵国・AI・カメラの数値はすべてここで調整できます。
 */

export type BiomeType = 'water' | 'swamp' | 'plains' | 'sand' | 'forest' | 'mountain' | 'snow';

export type WaterKind = 'none' | 'sea' | 'river';

export type SurfaceType = 'water' | 'swamp' | 'plains' | 'forest' | 'rock' | 'snow' | 'sand';

export type BuildingCategory = 'civil' | 'economy' | 'industry' | 'military' | 'other';

export type EraIndex = 0 | 1 | 2 | 3 | 4 | 5;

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

/** ver.0.30：剣と槍を1兵科（sword）へ統合しつつ、旧セーブ互換で spear を受理 */
export function normalizeWeaponType(w: WeaponType): 'sword' | 'bow' {
  return w === 'bow' ? 'bow' : 'sword';
}

export type WeaponVisualKind = 'sword' | 'spear' | 'bow' | 'gun';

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
  | 'wood_yard'
  | 'stone_yard'
  | 'farm'
  | 'lumber'
  | 'quarry'
  | 'fishery'
  | 'barracks'
  | 'blacksmith'
  | 'watchtower'
  | 'ballista'
  | 'wall'
  | 'gate_small'
  | 'gate_large';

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
  canResearchWeapons?: boolean;
  isRoadLike?: boolean; // 道・橋フラグ
  isWaterOnly?: boolean; // 橋フラグ
  isWall?: boolean; // 城壁フラグ
  isGate?: boolean; // 城門フラグ
  freeFirst?: boolean; // 最初の1つ無料
  rotatable?: boolean; // 出入口90度回転対応
  allowOutsideTerritory?: boolean; // 統治可能範囲外でも設置可能（道・橋・役所）
  requiresSeaPier?: boolean; // 陸上3×3＋海3×2の桟橋が必要（漁港）
  supplyResource?: 'wood' | 'stone'; // 資材置き場が供給する資源種別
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
  version: '0.34',

  // === 固定時間刻みシミュレーション ===
  simulation: {
    fixedStepSec: 1 / 60, // 固定ステップ幅（現実秒基準）
    maxSubstepsPerFrame: 24, // 高速時（10×等）のすり抜け防止上限
    maxFrameDtSec: 0.1,
  },

  // === 経路探索・移動・迂回（ver.0.32：負荷半減＆戦争開始時のスパイク解消） ===
  path: {
    roadSpeedMultiplier: 1.3, // 道・橋の上での移動速度倍率
    roadCostMultiplier: 0.52, // 経路探索で道を優先
    bridgeCostMultiplier: 0.58, // 経路探索で橋を優先
    maxExpandedNodes: 20000, // 上限最適化（通常移動・遠征ともに高速到達）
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
      wood: 500, // ver.0.26：初期木材500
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
    foodConsumedPerPopPerDay: 3, // ver.0.29：1日3食（8時・12時・21時）×1人1個
    mealHours: [8, 12, 21] as readonly number[], // ver.0.29：食事時刻
    foodPerMealPerPop: 1, // ver.0.29：1食につき1人1個消費
    starvationWorkSpeedMult: 0.5, // 食糧保存量0の間は作業速度半分
    goldProducedPerPopPerDay: 0, // 自然増加なし
    foodConsumedPerSoldierPerDay: 0, // 兵士も人口に含まれるため重複減算しない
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
    rockWaterCap: 300, // ver.0.30：水源性の岩の上限300
    rockMountainCap: 300, // ver.0.30：山性の岩の上限300
    rockWaterInitial: 100, // ver.0.30：初期配置（上限の1/3）
    rockMountainInitial: 100, // ver.0.30：初期配置（上限の1/3）
    rockWaterSpawnPer2Days: 60, // ver.0.30：2日に60個生成
    rockMountainSpawnPer2Days: 50, // ver.0.30：2日に50個生成
    rockWaterDailySpawn: 30, // 互換用（1日あたり平均）
    rockMountainDailySpawn: 25, // 互換用（1日あたり平均）
    rockWaterRiverRadius: 7, // ver.0.30：川から7マス以内
    rockMountainBaseRadius: 6, // ver.0.30：山の麓から6マス以内
    rockCarryMax: 20, // 指示書17：1回の携行上限
    rockTypes: {
      1: { w: 1, d: 1, stone: 10, mineHours: 1.0 },
      2: { w: 1, d: 2, stone: 25, mineHours: 1.5 },
      3: { w: 2, d: 2, stone: 50, mineHours: 2.0 },
    } as Record<1 | 2 | 3, { w: number; d: number; stone: number; mineHours: number }>,
    quarryMineHours: 1.0,
    quarryStonePerTrip: 20, // 石工が持てるのは20まで（残りはその場に残す）
    farmWorkHours: 0.5, // 30分（モーション周期）
    farmFoodPerTrip: 3,
    farmPlainsFoodPer2HoursPerFarmer: 3, // ver.0.26：平原・森林の農場は2時間で3
    farmSwampFoodPer2HoursPerFarmer: 6, // ver.0.26：沼地の農場は2時間で6
    farmFoodPer2HoursPerFarmer: 3, // 基準値（後方互換）
    supplyYard: {
      radius: 20, // 資材置き場の有効半径（マス・互換保持）
      woodCostPerConstructingPerDay: 10, // ver.0.28（仮）：建設中1件につき1日消費する木材
      speedupDaysPerDay: 0.5, // ver.0.28（仮）：1日あたり短縮する日数
      speedupHoursPerDay: 12, // ver.0.28（仮）：0.5日＝12時間分短縮
    },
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
        toolLabel: '帳面・手形',
        actionLabel: '国内商業・商隊交易',
        baseHp: 90,
        atk: 3,
        def: 3,
        weapon: '帳面・往来手形',
        armor: '商人の旅装束',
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

  // === 武器スペック（ver.0.30：剣・槍を1兵科へ統合し3段階の時代進化） ===
  weapons: {
    sword: {
      type: 'sword',
      name: '剣・槍兵',
      range: 1.5,
      arcDeg: 120,
      cooldownSecAt1x: 1.0,
      damage: 12,
    },
    spear: {
      type: 'spear',
      name: '剣・槍兵',
      range: 1.5,
      arcDeg: 120,
      cooldownSecAt1x: 1.0,
      damage: 12,
    },
    bow: {
      type: 'bow',
      name: '弓兵',
      range: 6.0,
      arcDeg: 30,
      cooldownSecAt1x: 2.0,
      damage: 10,
    },
  } as Record<WeaponType, WeaponConfig>,

  weaponOrder: ['sword', 'bow'] as WeaponType[],

  // === 鍛冶屋（原始・石器は「工房」）：武器研究・レベルアップ（ver.0.32：原始→石器→青銅器→鉄器→古代→中世の6段階） ===
  weaponResearch: {
    maxLevel: 6,
    tiers: {
      sword: [
        {
          level: 1,
          era: '原始時代',
          unitName: '棍棒戦士',
          className: '近接兵科',
          visualKind: 'sword',
          cost: { food: 60 },
          hours: 4,
          hp: 100,
          atkBonus: 3, // base 12 + 3 = 15
          rangeMult: 1.0, // 1.5
          visionMult: 1.0,
          cooldownMult: 0.9,
          speedMult: 1.22,
          traitLabel: '身軽',
          label: '原始・獣皮とこん棒',
          flavorDesc:
            '獣皮をまとい固い木の棍棒を振るう身軽な戦士。素早く駆け抜けて先陣を切る。',
        },
        {
          level: 2,
          era: '石器時代',
          unitName: '石槍戦士',
          className: '近接兵科',
          visualKind: 'spear',
          cost: { food: 110, wood: 50 },
          hours: 10,
          hp: 130,
          atkBonus: 3, // base 12 + 3 = 15
          rangeMult: 1.67, // 2.5
          visionMult: 1.0,
          cooldownMult: 1.0,
          speedMult: 1.0,
          traitLabel: '先制',
          label: '石器・石槍と木の盾',
          flavorDesc:
            '磨製石器の穂先を結んだ長槍と木の盾を携え、敵より先に間合いを制する縄文の守人。',
        },
        {
          level: 3,
          era: '青銅器時代',
          unitName: '銅剣盾兵',
          className: '近接兵科',
          visualKind: 'sword',
          cost: { food: 180, wood: 90, stone: 40 },
          hours: 18,
          hp: 200,
          atkBonus: 18, // base 12 + 18 = 30
          rangeMult: 1.0, // 1.5
          visionMult: 1.0,
          cooldownMult: 1.0,
          speedMult: 0.96,
          frontalDamageMult: 0.68,
          traitLabel: '盾守り',
          label: '青銅器・銅剣と大きな木盾',
          flavorDesc:
            '青緑に光る青銅剣と厚い大盾で正面からの攻勢を受け止める、環濠の村を守る精鋭。',
        },
        {
          level: 4,
          era: '鉄器時代',
          unitName: '鉄剣短甲兵',
          className: '近接兵科',
          visualKind: 'sword',
          cost: { food: 280, wood: 140, stone: 90 },
          hours: 28,
          hp: 265,
          atkBonus: 28, // base 12 + 28 = 40
          rangeMult: 1.0, // 1.5
          visionMult: 1.0,
          cooldownMult: 0.95,
          speedMult: 1.0,
          buildingDamageMult: 1.45,
          traitLabel: '突破',
          label: '鉄器・鉄剣と短甲',
          flavorDesc:
            '鍛え抜いた鉄剣と頑丈な短甲をまとい、盾の列も城門も力強く押し破る重装歩兵。',
        },
        {
          level: 5,
          era: '古代',
          unitName: '直刀挂甲兵',
          className: '近接兵科',
          visualKind: 'sword',
          cost: { food: 420, wood: 220, stone: 150 },
          hours: 44,
          hp: 280,
          atkBonus: 28, // base 12 + 28 = 40
          rangeMult: 1.0, // 1.5
          visionMult: 1.05,
          cooldownMult: 0.92,
          speedMult: 1.0,
          formationDefBonus: 0.25,
          traitLabel: '隊列',
          label: '古代・直刀と挂甲',
          flavorDesc:
            '朱塗りの都に仕え、整然と肩を並べて隊列の守りを固める直刀装備の正規軍兵。',
        },
        {
          level: 6,
          era: '中世',
          unitName: '大鎧太刀武者',
          className: '近接兵科',
          visualKind: 'sword',
          cost: { food: 650, wood: 350, stone: 240 },
          hours: 68,
          hp: 300,
          atkBonus: 38, // base 12 + 38 = 50
          rangeMult: 1.33, // 2.0
          visionMult: 1.1,
          cooldownMult: 0.95,
          speedMult: 1.02,
          cleaveCount: 3,
          traitLabel: '薙ぎ払い',
          label: '中世・太刀と大鎧',
          flavorDesc:
            '華麗な大鎧に身を包み、長大な太刀を一閃して群がる敵をまとめて薙ぎ払う中世の勇将。',
        },
      ],
      spear: [] as Array<{
        level: number;
        era: string;
        unitName: string;
        className: string;
        visualKind: WeaponVisualKind;
        cost: Partial<ResourceAmount>;
        hours: number;
        hp: number;
        atkBonus: number;
        rangeMult: number;
        visionMult: number;
        cooldownMult: number;
        speedMult?: number;
        frontalDamageMult?: number;
        buildingDamageMult?: number;
        formationDefBonus?: number;
        cleaveCount?: number;
        traitLabel?: string;
        label: string;
        flavorDesc: string;
      }>,
      bow: [
        {
          level: 1,
          era: '原始時代',
          unitName: '投げ槍兵',
          className: '遠距離兵科',
          visualKind: 'spear',
          cost: { food: 65, wood: 30 },
          hours: 5,
          hp: 75,
          atkBonus: 2, // base 10 + 2 = 12
          rangeMult: 0.75, // 4.5
          visionMult: 1.0,
          cooldownMult: 1.0,
          speedMult: 1.12,
          traitLabel: '投擲',
          label: '原始・獣皮と羽飾り',
          flavorDesc:
            '羽飾りを揺らしながら離れた獲物へ槍を投げる、野を駆ける原始の狩人。',
        },
        {
          level: 2,
          era: '石器時代',
          unitName: '短弓射手',
          className: '遠距離兵科',
          visualKind: 'bow',
          cost: { food: 120, wood: 65 },
          hours: 11,
          hp: 92,
          atkBonus: 5, // 15
          rangeMult: 0.92, // 5.5
          visionMult: 1.05,
          cooldownMult: 0.95,
          speedMult: 1.02,
          traitLabel: '早射ち',
          label: '石器・短い弓と矢筒',
          flavorDesc:
            'しなやかな短弓と編んだ矢筒を背負い、森陰から素早く矢を放つ石器の射手。',
        },
        {
          level: 3,
          era: '青銅器時代',
          unitName: '銅矢弓兵',
          className: '遠距離兵科',
          visualKind: 'bow',
          cost: { food: 190, wood: 110, stone: 30 },
          hours: 19,
          hp: 125,
          atkBonus: 12, // 22
          rangeMult: 1.0, // 6.0
          visionMult: 1.1,
          cooldownMult: 0.95,
          traitLabel: '銅矢',
          label: '青銅器・木の弓と銅の矢じり',
          flavorDesc:
            '青銅の鋭い矢じりを取り付けた矢を放ち、遠距離から敵陣を崩す新時代の弓兵。',
        },
        {
          level: 4,
          era: '鉄器時代',
          unitName: '長弓胸甲兵',
          className: '遠距離兵科',
          visualKind: 'bow',
          cost: { food: 290, wood: 165, stone: 70 },
          hours: 30,
          hp: 155,
          atkBonus: 20, // 30
          rangeMult: 1.13, // 6.8
          visionMult: 1.15,
          cooldownMult: 0.98,
          traitLabel: '強射',
          label: '鉄器・長めの弓と革の胸当て',
          flavorDesc:
            '強固な長弓と革の胸当てを備え、堅い陣地や壁の上からも長く戦い抜く熟練射手。',
        },
        {
          level: 5,
          era: '古代',
          unitName: '弩兵',
          className: '遠距離兵科',
          visualKind: 'bow',
          cost: { food: 440, wood: 240, stone: 130 },
          hours: 46,
          hp: 170,
          atkBonus: 26, // 36
          rangeMult: 1.3, // 7.8
          visionMult: 1.25,
          cooldownMult: 1.05,
          traitLabel: '貫通弩',
          label: '古代・弩と札をつないだ鎧',
          flavorDesc:
            '精緻なからくりの弩と札を連ねた鎧を帯び、遠い城外へ的確に矢を届ける古代の遠戦隊。',
        },
        {
          level: 6,
          era: '中世',
          unitName: '和弓武士',
          className: '遠距離兵科',
          visualKind: 'bow',
          cost: { food: 680, wood: 380, stone: 200 },
          hours: 70,
          hp: 185,
          atkBonus: 32, // 42
          rangeMult: 1.42, // 8.5
          visionMult: 1.35,
          cooldownMult: 0.98,
          traitLabel: '遠射',
          label: '中世・和弓と軽い鎧',
          flavorDesc:
            '丈高い和弓と身動きやすい軽鎧で戦場を駆け巡り、勝敗を決する矢を放つ中世の弓武者。',
        },
      ],
    } as Record<
      WeaponType,
      Array<{
        level: number;
        era: string;
        unitName: string;
        className: string;
        visualKind: WeaponVisualKind;
        cost: Partial<ResourceAmount>;
        hours: number;
        hp: number;
        atkBonus: number;
        rangeMult: number;
        visionMult: number;
        cooldownMult: number;
        speedMult?: number;
        frontalDamageMult?: number;
        buildingDamageMult?: number;
        formationDefBonus?: number;
        cleaveCount?: number;
        traitLabel?: string;
        label: string;
        flavorDesc: string;
      }>
    >,
  },

  // === 兵の訓練・召集・決戦（仕様書7・ver.0.29更新） ===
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
    // ver.0.28：他国で保留する建物フラグ（後でtrueにすれば再有効化可能）
    aiBuildWoodYardEnabled: true,
    aiBuildStoneYardEnabled: true,
    aiBuildMarketEnabled: true,
    // ver.0.28：よく通った場所から自然に道を整える設定（仮）
    naturalRoad: {
      evalIntervalDays: 3, // 3日ごとに判断
      minPassCount: 20, // 直近3日間の通行回数しきい値
      maxTilesPerEval: 30, // 1回の判断で敷く最大マス数
      detourBridgeRatio: 2.2, // 水で遠回りしている場合の橋候補比率
    },
    // ver.0.28：人口が住居上限に近づいたら民家を建てる余裕枠
    housingBuildMargin: 2,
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
    actionIntervalHours: 25 / 60, // ver.0.30：ゲーム内25分ごとに1回判断・実行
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
        minSoldiers: 4,
        ratio: 0.85,
        ratioWhenTargetDeployed: 0.72,
        garrisonKeep: 2,
        retreatRatio: 0.25,
        buildupTargetRatio: 0.52,
        foodReserveDays: 1.4,
        barracksPerPop: 10,
        warStyle: 'aggressive',
        focus: 'military',
        soldierEmphasis: 'quantity',
        summary: '戦争に積極的・軍備拡大と兵数を重視',
        targetWeaponLevel: 1,
      },
      守将: {
        minSoldiers: 7,
        ratio: 1.5,
        ratioWhenTargetDeployed: 1.38,
        garrisonKeep: 4,
        retreatRatio: 0.55,
        buildupTargetRatio: 0.46,
        foodReserveDays: 2.0,
        barracksPerPop: 11,
        warStyle: 'defensive',
        focus: 'military',
        soldierEmphasis: 'quantity',
        summary: '防衛重視・軍備拡大と兵数を重視',
        targetWeaponLevel: 1,
      },
      謀将: {
        minSoldiers: 5,
        ratio: 0.98,
        ratioWhenTargetDeployed: 0.72,
        garrisonKeep: 2,
        retreatRatio: 0.42,
        buildupTargetRatio: 0.34,
        foodReserveDays: 2.0,
        barracksPerPop: 16,
        warStyle: 'aggressive',
        focus: 'economy',
        soldierEmphasis: 'quality',
        summary: '戦争に積極的・国力/経済と兵の質(研究)を重視',
        targetWeaponLevel: 3,
      },
      知将: {
        minSoldiers: 6,
        ratio: 1.25,
        ratioWhenTargetDeployed: 1.05,
        garrisonKeep: 3,
        retreatRatio: 0.48,
        buildupTargetRatio: 0.35,
        foodReserveDays: 2.4,
        barracksPerPop: 16,
        warStyle: 'defensive',
        focus: 'economy',
        soldierEmphasis: 'quality',
        summary: '防衛重視・国力/経済と兵の質(研究)を重視',
        targetWeaponLevel: 3,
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
        warStyle: 'aggressive' | 'defensive';
        focus: 'military' | 'economy';
        soldierEmphasis: 'quantity' | 'quality';
        summary: string;
        targetWeaponLevel: number;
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
    foodBottleneckFullThresholdRatio: 0.8, // 食糧生産所の貯蓄80%以上判定
    foodBottleneckDurationHours: 6, // 6時間以上続いたら対応
    foodBottleneckRecheckHours: 12, // 12時間後に再診断
    foodBottleneckMaxCarriersPer12h: 2, // 12時間に荷運び追加は最大2人
    foodStorageReserveDaysTarget: 3, // 食糧最大保存量が人口消費の3日分未満なら倉庫増設
    foodConsumptionPerPopPerDayEstimate: 5.0, // ver.0.28：住民1人1日あたり消費量（foodConsumedPerPopPerDayと同値）
    jobSwitchCooldownHours: 24, // 転職クールダウン（1日）
    demolishSpotCooldownHours: 24, // 同じ場所の建て直し・再撤去クールダウン（1日）
    actionLabels: {
      build_farm: '農場を建設',
      build_lumber: '伐採所を建設',
      build_quarry: '石切場を建設',
      build_fishery: '漁港を建設',
      build_warehouse: '倉庫を建設',
      build_wood_yard: '木材置き場を建設',
      build_stone_yard: '石材置き場を建設',
      build_barracks: '兵舎を建設',
      build_watchtower: '見張り台を建設',
      build_ballista: '大弩砲を建設',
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

  // === 建物建設上限（nullは無制限、設定変更しやすい構造） ===
  buildingLimits: {
    capital: 1,
    office: 1,
    market: 1,
    warehouse: null,
    wood_yard: null,
    stone_yard: null,
    farm: 2,
    lumber: 2,
    quarry: 1,
    fishery: 2,
    barracks: 1,
    blacksmith: 1,
    watchtower: 3,
    ballista: 2,
    house: null,
    wall: null,
    gate_small: null,
    gate_large: null,
    road: null,
    bridge: null,
  } as Record<BuildingType, number | null>,

  // === 建物カテゴリ（ver.0.29更新） ===
  buildingCategories: [
    { id: 'civil', label: '民事', types: ['capital', 'office', 'house'] as BuildingType[] },
    { id: 'economy', label: '経済', types: ['market', 'warehouse', 'wood_yard', 'stone_yard'] as BuildingType[] },
    { id: 'industry', label: '産業', types: ['farm', 'lumber', 'quarry', 'fishery'] as BuildingType[] },
    {
      id: 'military',
      label: '軍事',
      types: ['barracks', 'blacksmith', 'watchtower', 'ballista', 'wall', 'gate_small', 'gate_large'] as BuildingType[],
    },
    { id: 'other', label: 'その他', types: ['road', 'bridge'] as BuildingType[] },
  ] as ReadonlyArray<{ id: BuildingCategory; label: string; types: BuildingType[] }>,

  // === 建物一覧（ver.0.28：木材置き場工期短縮・市場保留・発展度/自動建設廃止） ===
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
      effectText: '全資源保管（金200/食200/木800/石100）・統治範囲30マス',
      description: '国の中心となる本殿。半径30マスが統治範囲となり、住民10人が集まります。Rキーで回転可能。',
      maxStorageBonus: { gold: 200, food: 200, wood: 800, stone: 100 },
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
      cost: { wood: 600, stone: 20 },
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
      cost: { wood: 6 },
      buildHours: 0,
      effectText: '移動速度1.3倍・経路優先（沼地可・木6/マス）',
      description: '陸上や沼地に敷ける1マスの石畳道。道がなくても荷運びは可能ですが、道の上は移動速度1.3倍になります。',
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
      cost: { wood: 30 },
      buildHours: 0,
      effectText: '水上を通行可能・移動1.3倍（木30/マス・範囲外可）',
      description: '川や水域に架ける木橋。水上は橋がないと徒歩で渡れません。',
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
      cost: { wood: 90 },
      buildHours: 0.5,
      effectText: '居住+3（3×3）',
      description: '住民3人が暮らす3×3の住まい。Rキーで回転可能。',
      maxStorageBonus: {},
      housingBonus: 3,
      maxSoldierBonus: 0,
      requiresCapital: true,
      rotatable: true,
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
      cost: { wood: 300 },
      buildHours: 2.0,
      effectText: '商人配属で商業金貨収入＋通商相手国との商隊交易（上限1）',
      description: '商人（最大5名）が働き、国内商業で金貨を生み出すとともに、通商協定を結んだ他国へ商隊（キャラバン）を派遣して金貨と特産資源をもたらします。',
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
      cost: { wood: 240 },
      buildHours: 1,
      effectText: '全資源の最大保管量加算（木+400・他+200）',
      description: '金・食糧・石を200、木を400まで個別に保管します。生産施設からの資源は宮廷か倉庫へ運び込まれます。',
      maxStorageBonus: { gold: 200, food: 200, wood: 400, stone: 200 },
      housingBonus: 0,
      maxSoldierBonus: 0,
      requiresCapital: true,
      rotatable: true,
    },
    wood_yard: {
      type: 'wood_yard',
      name: '木材置き場',
      shortName: '木置場',
      size: 3,
      sizeX: 3,
      sizeZ: 3,
      category: 'economy',
      maxHp: 160,
      cost: { wood: 60 },
      buildHours: 0.5,
      effectText: '木材在庫で建設期間短縮（1日10消費・0.5日短縮）',
      description: '建設には必須ではありませんが、在庫に木材があると建設中の建物1件につき毎日木材10を消費し、残り期間を0.5日分短縮します。',
      maxStorageBonus: {},
      housingBonus: 0,
      maxSoldierBonus: 0,
      localStorageCap: 300,
      supplyResource: 'wood',
      freeFirst: true,
      requiresCapital: true,
      rotatable: true,
    },
    stone_yard: {
      type: 'stone_yard',
      name: '石材置き場',
      shortName: '石置場',
      size: 3,
      sizeX: 3,
      sizeZ: 3,
      category: 'economy',
      maxHp: 180,
      cost: { wood: 60 },
      buildHours: 0.5,
      effectText: '石材保管（貯蔵300・建設への必須条件なし）',
      description: '石材を一時保管できる置き場です。建設に必要な石材は画面上部の保存量から直接消費されます。',
      maxStorageBonus: {},
      housingBonus: 0,
      maxSoldierBonus: 0,
      localStorageCap: 300,
      supplyResource: 'stone',
      freeFirst: true,
      requiresCapital: true,
      rotatable: true,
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
      cost: { wood: 120 },
      buildHours: 1,
      effectText: '平原・森林(2h+3)／沼地(2h+6)（最大2人・貯蔵60・上限2）',
      description: '平原・森林・沼地に建設できる農場。通常地では農夫1人につき2時間で食糧+3、沼地では水田効果で2時間で食糧+6を生産します。',
      maxStorageBonus: {},
      housingBonus: 0,
      maxSoldierBonus: 0,
      localStorageCap: 60,
      maxWorkers: 2,
      workerJob: 'farmer',
      production: { resource: 'food', amount: 3, intervalHours: 2.0 },
      requiresCapital: true,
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
      cost: { wood: 120 },
      buildHours: 1,
      effectText: '木+6 / 30分（半径10マス・最大2人・上限2）',
      description: '木こりが半径10マス以内の木を30分かけて伐採。切った木は14日後に再生します。最初の1軒は無料です。',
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
      cost: { wood: 180 },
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
      cost: { wood: 240, stone: 20 },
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
      cost: { wood: 300 },
      buildHours: 2,
      effectText: '最大兵力+10・鍛冶屋で研究した武器を訓練・召集可能（上限1）',
      description: '雑兵を訓練して兵士へ育てます。開始時は武器が未研究のため、鍛冶屋で研究した武器のみ訓練可能です。',
      maxStorageBonus: {},
      housingBonus: 0,
      maxSoldierBonus: 10,
      requiresCapital: true,
      canTrainSoldiers: true,
      rotatable: true,
    },
    blacksmith: {
      type: 'blacksmith',
      name: '鍛冶屋',
      shortName: '鍛冶屋',
      size: 4,
      sizeX: 4,
      sizeZ: 4,
      category: 'military',
      maxHp: 320,
      cost: { stone: 100 },
      buildHours: 2.0,
      effectText: '4×4・武器（槍/刀/弓）の研究・レベル強化（上限1）',
      description: '兵舎での訓練に必要な武器（槍・刀・弓）を研究し、さらにレベルを上げて全兵士の攻撃力を強化します。',
      maxStorageBonus: {},
      housingBonus: 0,
      maxSoldierBonus: 0,
      requiresCapital: true,
      canResearchWeapons: true,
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
      name: '大弩砲',
      shortName: '大弩砲',
      size: 3,
      sizeX: 3,
      sizeZ: 3,
      category: 'military',
      maxHp: 300,
      cost: { stone: 100 },
      buildHours: 2.0,
      effectText: '3×3・半径8マス自動追尾50ダメージ・20分/1発（上限2）',
      description: '見張り台と同じ高さの基壇に据えた東洋式の大型床弩（大弩砲）。半径8マス以内の敵1体を自動追尾する太矢をゲーム内20分に1発放ち、50ダメージを与えます。',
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
  } as Record<BuildingType, BuildingConfig>,

  buildingOrder: [
    'capital',
    'office',
    'house',
    'market',
    'warehouse',
    'wood_yard',
    'stone_yard',
    'farm',
    'lumber',
    'quarry',
    'fishery',
    'barracks',
    'blacksmith',
    'watchtower',
    'ballista',
    'wall',
    'gate_small',
    'gate_large',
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

/** ver.0.33：6つの時代定義（原始→石器→青銅器→鉄器→古代→中世＋国家パッシブ恩恵） */
export interface EraPassiveBonuses {
  gatherRateMult: number;
  buildSpeedMult: number;
  marchSpeedMult: number;
  lootMult: number;
  bonusSummary: string;
}

export interface EraDefinition {
  index: EraIndex;
  id: 'primitive' | 'stone' | 'bronze' | 'iron' | 'ancient' | 'medieval';
  name: string;
  shortName: string;
  numeral: string;
  accentHex: string;
  upgradeCost: Partial<ResourceAmount>;
  upgradeHours: number;
  lumberCostWood: number;
  lumberBuildHours: number;
  lumberPer30MinPair: number; // 木こり2人の時の30分あたり生産量
  unlockSummary: string;
  maxResearchLevel: number;
  bonuses: EraPassiveBonuses;
}

export const ERAS: readonly EraDefinition[] = [
  {
    index: 0,
    id: 'primitive',
    name: '原始時代',
    shortName: '原始',
    numeral: 'Ⅰ',
    accentHex: '#b87d4b',
    upgradeCost: {},
    upgradeHours: 0,
    lumberCostWood: 120,
    lumberBuildHours: 1,
    lumberPer30MinPair: 5,
    unlockSummary: '族長の大幕舎・竪穴住居・踏み分け道・丸太渡し・伐採所・農場・石器工房・戦士の集会場・木材置き場',
    maxResearchLevel: 1,
    bonuses: {
      gatherRateMult: 1.0,
      buildSpeedMult: 1.0,
      marchSpeedMult: 1.0,
      lootMult: 1.0,
      bonusSummary: '基本状態（採集100%・建設100%）',
    },
  },
  {
    index: 1,
    id: 'stone',
    name: '石器時代',
    shortName: '石器',
    numeral: 'Ⅱ',
    accentHex: '#a3a89e',
    upgradeCost: { wood: 180, food: 80 },
    upgradeHours: 2,
    lumberCostWood: 250,
    lumberBuildHours: 3,
    lumberPer30MinPair: 10,
    unlockSummary: '石切場・漁場・石材置き場',
    maxResearchLevel: 2,
    bonuses: {
      gatherRateMult: 1.1,
      buildSpeedMult: 1.08,
      marchSpeedMult: 1.04,
      lootMult: 1.15,
      bonusSummary: '採集+10% · 建設+8% · 行軍+4% · 略奪+15%',
    },
  },
  {
    index: 2,
    id: 'bronze',
    name: '青銅器時代',
    shortName: '青銅',
    numeral: 'Ⅲ',
    accentHex: '#3fa796',
    upgradeCost: { wood: 420, stone: 80, food: 160 },
    upgradeHours: 8,
    lumberCostWood: 500,
    lumberBuildHours: 12,
    lumberPer30MinPair: 20,
    unlockSummary: '交易市・高床倉・見張り台・土塁壁・木戸門・通商と外交',
    maxResearchLevel: 3,
    bonuses: {
      gatherRateMult: 1.22,
      buildSpeedMult: 1.18,
      marchSpeedMult: 1.08,
      lootMult: 1.3,
      bonusSummary: '採集+22% · 建設+18% · 行軍+8% · 略奪+30%',
    },
  },
  {
    index: 3,
    id: 'iron',
    name: '鉄器時代',
    shortName: '鉄器',
    numeral: 'Ⅳ',
    accentHex: '#7d8fa3',
    upgradeCost: { wood: 950, stone: 220, food: 300 },
    upgradeHours: 20,
    lumberCostWood: 1200,
    lumberBuildHours: 24,
    lumberPer30MinPair: 50,
    unlockSummary: '郡衙（役所）・鍛冶屋・同盟外交',
    maxResearchLevel: 4,
    bonuses: {
      gatherRateMult: 1.35,
      buildSpeedMult: 1.28,
      marchSpeedMult: 1.13,
      lootMult: 1.5,
      bonusSummary: '採集+35% · 建設+28% · 行軍+13% · 略奪+50%',
    },
  },
  {
    index: 4,
    id: 'ancient',
    name: '古代',
    shortName: '古代',
    numeral: 'Ⅴ',
    accentHex: '#d9534f',
    upgradeCost: { wood: 2000, stone: 480, food: 500 },
    upgradeHours: 48,
    lumberCostWood: 2400,
    lumberBuildHours: 72,
    lumberPer30MinPair: 70,
    unlockSummary: '朱雀大門・大弩砲（床弩）・建設上限増加',
    maxResearchLevel: 5,
    bonuses: {
      gatherRateMult: 1.5,
      buildSpeedMult: 1.4,
      marchSpeedMult: 1.18,
      lootMult: 1.75,
      bonusSummary: '採集+50% · 建設+40% · 行軍+18% · 略奪+75%',
    },
  },
  {
    index: 5,
    id: 'medieval',
    name: '中世',
    shortName: '中世',
    numeral: 'Ⅵ',
    accentHex: '#eab308',
    upgradeCost: { wood: 4200, stone: 950, food: 800 },
    upgradeHours: 96,
    lumberCostWood: 5000,
    lumberBuildHours: 168,
    lumberPer30MinPair: 100,
    unlockSummary: '本丸御殿・楽市・天下布武の大鎧',
    maxResearchLevel: 6,
    bonuses: {
      gatherRateMult: 1.7,
      buildSpeedMult: 1.55,
      marchSpeedMult: 1.25,
      lootMult: 2.0,
      bonusSummary: '採集+70% · 建設+55% · 行軍+25% · 略奪+100%',
    },
  },
] as const;

/** ver.0.33：時代進化時に選択できる「文明方針（政策）」 */
export interface CivPolicyDef {
  id: string;
  era: EraIndex;
  branch: 'economy' | 'military';
  title: string;
  subtitle: string;
  effectText: string;
  gatherMult?: number;
  buildSpeedMult?: number;
  storageMult?: number;
  soldierAtkMult?: number;
  soldierHpMult?: number;
  trainSpeedMult?: number;
}

export const CIV_POLICIES: readonly CivPolicyDef[] = [
  {
    id: 'pol_1_econ',
    era: 1,
    branch: 'economy',
    title: '磨製石器の開墾',
    subtitle: '内政・生産方針',
    effectText: '全採集・生産速度 +12% ／ 建設・改修速度 +10%',
    gatherMult: 1.12,
    buildSpeedMult: 1.1,
  },
  {
    id: 'pol_1_mil',
    era: 1,
    branch: 'military',
    title: '黒曜石の武装',
    subtitle: '軍事・防衛方針',
    effectText: '全兵士の攻撃力 +10% ／ 訓練速度 +15%',
    soldierAtkMult: 1.1,
    trainSpeedMult: 1.15,
  },
  {
    id: 'pol_2_econ',
    era: 2,
    branch: 'economy',
    title: '青銅の倉と度量衡',
    subtitle: '内政・備蓄方針',
    effectText: '国全体の保管上限 +18% ／ 採集速度 +10%',
    storageMult: 1.18,
    gatherMult: 1.1,
  },
  {
    id: 'pol_2_mil',
    era: 2,
    branch: 'military',
    title: '青銅重装の陣',
    subtitle: '軍事・耐久方針',
    effectText: '全兵士の最大HP +12% ／ 攻撃力 +8%',
    soldierHpMult: 1.12,
    soldierAtkMult: 1.08,
  },
  {
    id: 'pol_3_econ',
    era: 3,
    branch: 'economy',
    title: '鉄製農具の普及',
    subtitle: '内政・普請方針',
    effectText: '全採集・生産速度 +15% ／ 建設・改修速度 +15%',
    gatherMult: 1.15,
    buildSpeedMult: 1.15,
  },
  {
    id: 'pol_3_mil',
    era: 3,
    branch: 'military',
    title: '鍛鉄の常備軍',
    subtitle: '軍事・精兵方針',
    effectText: '全兵士の攻撃力 +12% ／ 訓練速度 +20%',
    soldierAtkMult: 1.12,
    trainSpeedMult: 1.2,
  },
  {
    id: 'pol_4_econ',
    era: 4,
    branch: 'economy',
    title: '律令の都城制',
    subtitle: '内政・統治方針',
    effectText: '保管上限 +20% ／ 採集・建設速度 +14%',
    storageMult: 1.2,
    gatherMult: 1.14,
    buildSpeedMult: 1.14,
  },
  {
    id: 'pol_4_mil',
    era: 4,
    branch: 'military',
    title: '鎮守府の兵制',
    subtitle: '軍事・遠征方針',
    effectText: '全兵士の最大HP +15% ／ 攻撃力 +12%',
    soldierHpMult: 1.15,
    soldierAtkMult: 1.12,
  },
  {
    id: 'pol_5_econ',
    era: 5,
    branch: 'economy',
    title: '座と楽市の繁栄',
    subtitle: '内政・黄金方針',
    effectText: '採集速度 +20% ／ 保管上限 +20%',
    gatherMult: 1.2,
    storageMult: 1.2,
  },
  {
    id: 'pol_5_mil',
    era: 5,
    branch: 'military',
    title: '天下布武の軍令',
    subtitle: '軍事・覇道方針',
    effectText: '全兵士の攻撃力 +18% ／ HP +15% ／ 訓練 +25%',
    soldierAtkMult: 1.18,
    soldierHpMult: 1.15,
    trainSpeedMult: 1.25,
  },
] as const;

export function getPoliciesForEra(era: EraIndex): CivPolicyDef[] {
  return CIV_POLICIES.filter((p) => p.era === era);
}

export const BUILDING_UNLOCK_ERA: Record<BuildingType, EraIndex> = {
  capital: 0,
  house: 0,
  road: 0,
  bridge: 0,
  lumber: 0,
  farm: 0,
  wood_yard: 0,
  blacksmith: 0, // 原始・石器は「石器工房」、青銅器は「鋳造工房」、鉄器以降は「鍛冶屋」
  barracks: 0, // 原始・石器は「戦士の集会場」
  quarry: 1,
  fishery: 1,
  stone_yard: 1,
  market: 2, // 青銅器時代で「交易市」として解放
  warehouse: 2,
  watchtower: 2,
  wall: 2,
  gate_small: 2,
  office: 3,
  gate_large: 4,
  ballista: 4, // 古代以降「大弩砲（床弩）」として解放
};

export function getEraDef(era: number | undefined): EraDefinition {
  const idx = Math.max(0, Math.min(5, Math.floor(era ?? 0))) as EraIndex;
  return ERAS[idx];
}

export function getBuildingUnlockEra(type: BuildingType): EraIndex {
  return BUILDING_UNLOCK_ERA[type] ?? 0;
}

export function isBuildingUnlockedInEra(type: BuildingType, era: number | undefined): boolean {
  return Math.max(0, Math.floor(era ?? 0)) >= getBuildingUnlockEra(type);
}

/** 民家・道・橋は宮廷の時代に合わせて自動で外観が進化 */
export function isBuildingAutoEraVisual(type: BuildingType): boolean {
  return type === 'house' || type === 'road' || type === 'bridge';
}

/** 時代と日本・中国風世界観に応じた建物表示名 */
export function getBuildingDisplayName(type: BuildingType, era: number | undefined): string {
  const e = Math.max(0, Math.min(5, Math.floor(era ?? 0))) as EraIndex;
  switch (type) {
    case 'capital':
      return (['族長の大幕舎', '集落の本殿', '首長の館', '王宮', '宮廷', '本丸御殿'] as const)[e];
    case 'house':
      return (['竪穴住居', '茅葺住居', '民家', '民家', '町家', '町屋敷'] as const)[e];
    case 'barracks':
      return e <= 1 ? '戦士の集会場' : e <= 3 ? '兵舎' : '軍営';
    case 'blacksmith':
      return e <= 1 ? '石器工房' : e === 2 ? '鋳造工房' : '鍛冶屋';
    case 'market':
      return e <= 2 ? '交易市' : e <= 4 ? '市場' : '楽市';
    case 'warehouse':
      return e <= 2 ? '高床倉' : e === 3 ? '倉庫' : '土蔵';
    case 'fishery':
      return e <= 1 ? '漁場' : '漁港';
    case 'office':
      return e <= 4 ? '郡衙（役所）' : '代官役所';
    case 'wall':
      return e <= 2 ? '土塁壁' : e <= 4 ? '石塁（城壁）' : '石垣城壁';
    case 'gate_small':
      return e <= 2 ? '木戸門' : '小城門';
    case 'gate_large':
      return e <= 4 ? '朱雀大門' : '櫓大城門';
    case 'road':
      return e === 0 ? '踏み分け道' : e <= 2 ? '土道' : e <= 4 ? '石畳道' : '街道石畳';
    case 'bridge':
      return e === 0 ? '丸太渡し' : e <= 2 ? '木橋' : e === 4 ? '朱塗橋' : '大手橋';
    case 'ballista':
      return '大弩砲';
    default:
      return GAME_CONFIG.buildings[type].name;
  }
}

/** 時代に応じた住民・兵士の道具・武器・装束名（原始時代に鉄器や算盤が出る不整合を解消） */
export function getEraCitizenGearLabels(
  job: HumanJob,
  eraInput: number | undefined,
  weaponType: WeaponType = 'sword',
  weaponLevel = 1
): { toolLabel: string; weapon: string; armor: string } {
  const e = Math.max(0, Math.min(5, Math.floor(eraInput ?? 0))) as EraIndex;
  switch (job) {
    case 'farmer': {
      const tools = ['木の掘り棒', '磨製石鍬', '青銅鍬', '鍛鉄の鍬', '鉄鍬', '鋼鍬'] as const;
      const armors = ['獣皮の腰衣', '麻の貫頭衣', '編笠・麻野良着', '菅笠・野良着', '烏帽子・麻衣', '菅笠・藍染野良着'] as const;
      return { toolLabel: tools[e], weapon: tools[e], armor: armors[e] };
    }
    case 'lumberjack': {
      const tools = ['打製石斧', '磨製石斧', '青銅斧', '鉄製木割り斧', '大鉞（まさかり）', '鋼の木割り斧'] as const;
      const armors = ['獣皮の肩衣', '樹皮編みの衣', '厚手の麻衣', '手甲・仕事着', '柿渋の仕事着', '鉢巻・厚手仕事着'] as const;
      return { toolLabel: tools[e], weapon: tools[e], armor: armors[e] };
    }
    case 'miner': {
      const tools = ['鹿角の掘り具', '石槌と石鑿', '青銅の鑿・槌', '鍛鉄の鶴嘴', '鉄製鶴嘴', '鋼製鶴嘴'] as const;
      const armors = ['獣皮の前掛け', '麻布と革帯', '革の前掛け', '手ぬぐい・革前掛け', '鉢巻・革前掛け', '手ぬぐい・厚革前掛け'] as const;
      return { toolLabel: tools[e], weapon: tools[e], armor: armors[e] };
    }
    case 'fisherman': {
      const tools = ['骨角の銛', '石錘網・骨釣針', '青銅釣針・竹竿', '銛・竹釣り竿', '銛・漆塗り釣竿', '鋼銛・和竿'] as const;
      const armors = ['獣皮の腰衣', '編麻の海人衣', '編笠・海人衣', '菅笠・漁師服', '烏帽子・海人衣', '菅笠・藍染漁師服'] as const;
      return { toolLabel: tools[e], weapon: tools[e], armor: armors[e] };
    }
    case 'carrier': {
      const tools = ['背負い獣皮袋', '編籠と背負い縄', '木の天秤棒と竹籠', '樫の天秤棒と荷籠', '漆塗り天秤棒', '朱塗天秤棒・大荷籠'] as const;
      const armors = ['縄帯・獣皮衣', '麻の貫頭衣', '鉢巻・麻半纏', '鉢巻・半纏', '鉢巻・藍半纏', '印半纏・脚絆'] as const;
      return { toolLabel: tools[e], weapon: tools[e], armor: armors[e] };
    }
    case 'merchant': {
      const tools = ['物々交換の荷袋', '貝貨と麻袋', '青銅貨と木簡', '銭緡と木簡帳', '算木と往来手形', '算盤（そろばん）・往来手形'] as const;
      const armors = ['獣皮の旅衣', '麻の旅衣', '茜染めの商衣', '紺前掛け・商衣', '烏帽子・商衣', '頭巾・羽織前掛け'] as const;
      return { toolLabel: tools[e], weapon: tools[e], armor: armors[e] };
    }
    case 'recruit': {
      const armors = ['獣皮と国色縄', '麻衣と国色鉢巻', '筒袖・国色帯', '筒袖・国色帯', '雑色衣・国色帯', '足軽胴衣・国色帯'] as const;
      return { toolLabel: 'なし（訓練待ち）', weapon: 'なし（未武装）', armor: armors[e] };
    }
    case 'soldier': {
      const normW = normalizeWeaponType(weaponType);
      const lv = Math.max(1, Math.min(6, Math.floor(weaponLevel || 1)));
      const tier = GAME_CONFIG.weaponResearch.tiers[normW]?.find((t) => t.level === lv);
      const soldierArmors =
        normW === 'bow'
          ? (['獣皮の狩衣', '編麻衣と矢筒', '青銅胸当て・矢筒', '革の胸甲・鉄鉢', '紅漆の軽挂甲・冠', '黒漆軽鎧・頭巾兜'] as const)
          : (['獣皮の戦衣', '麻衣・木の盾', '青銅胸甲・大木盾', '鍛鉄の短甲・鉄兜', '紅漆の挂甲・冠兜', '黒漆金威の大鎧・鍬形兜'] as const);
      return {
        toolLabel: tier?.unitName ?? GAME_CONFIG.weapons[normW].name,
        weapon: tier?.unitName ?? GAME_CONFIG.weapons[normW].name,
        armor: soldierArmors[lv - 1],
      };
    }
    default: {
      const armors = ['粗末な獣皮', '粗麻の貫頭衣', '素朴な麻布', '麻の小袖', '庶民の麻衣', '町人の小袖'] as const;
      return { toolLabel: 'なし', weapon: 'なし（素手）', armor: armors[e] };
    }
  }
}

/** ver.0.33：時代ごとの建物実性能（HP・居住・貯蔵・生産倍率・兵員・訓練/研究速度・射程威力） */
export interface EraBuildingStats {
  era: EraIndex;
  maxHp: number;
  housingBonus: number;
  maxStorageBonus: Partial<ResourceAmount>;
  localStorageCap: number;
  maxSoldierBonus: number;
  gatherMult: number;
  trainSpeedMult: number;
  researchSpeedMult: number;
  watchtowerRange: number;
  ballistaDamage: number;
  ballistaRange: number;
  ballistaCooldownHours: number;
}

export function getEraBuildingStats(type: BuildingType, eraInput?: number): EraBuildingStats {
  const era = Math.max(0, Math.min(5, Math.floor(eraInput ?? 0))) as EraIndex;
  const cfg = GAME_CONFIG.buildings[type];
  const unlock = getBuildingUnlockEra(type);
  const deltaEra = Math.max(0, era - unlock);
  const hpMult = 1 + era * 0.28;
  const maxHp = Math.round(cfg.maxHp * hpMult);

  let housingBonus = cfg.housingBonus;
  if (type === 'house') {
    housingBonus = 3 + era; // 3 -> 4 -> 5 -> 6 -> 7 -> 8人
  } else if (type === 'capital') {
    housingBonus = era * 2; // 宮廷も時代ごとに直轄収容が増える
  }

  const maxStorageBonus: Partial<ResourceAmount> = {};
  const storageScale =
    type === 'capital'
      ? 1 + era * 0.45
      : type === 'warehouse'
        ? 1 + deltaEra * 0.35
        : 1;
  if (cfg.maxStorageBonus.gold) maxStorageBonus.gold = Math.round(cfg.maxStorageBonus.gold * storageScale);
  if (cfg.maxStorageBonus.food) maxStorageBonus.food = Math.round(cfg.maxStorageBonus.food * storageScale);
  if (cfg.maxStorageBonus.wood) maxStorageBonus.wood = Math.round(cfg.maxStorageBonus.wood * storageScale);
  if (cfg.maxStorageBonus.stone) maxStorageBonus.stone = Math.round(cfg.maxStorageBonus.stone * storageScale);

  const baseLocalCap = cfg.localStorageCap ?? 0;
  const localStorageCap =
    baseLocalCap > 0
      ? Math.round(baseLocalCap * (1 + deltaEra * 0.25))
      : 0;

  let maxSoldierBonus = cfg.maxSoldierBonus;
  if (type === 'barracks') {
    maxSoldierBonus = cfg.maxSoldierBonus + era * 3; // 10 -> 13 -> 16 -> 19 -> 22 -> 25
  } else if (type === 'capital') {
    maxSoldierBonus = era >= 2 ? era : 0; // 青銅以降、宮廷親衛枠加算
  }

  // 生産倍率（伐採所はERAS[].lumberPer30MinPair基準、農場/石切場/漁港は時代ごとに実効上昇）
  const gatherMult =
    type === 'lumber'
      ? Number((getEraDef(era).lumberPer30MinPair / Math.max(1, getEraDef(0).lumberPer30MinPair)).toFixed(2))
      : type === 'farm' || type === 'quarry' || type === 'fishery'
        ? Number((1 + deltaEra * 0.22).toFixed(2))
        : 1;

  const trainSpeedMult = type === 'barracks' ? Number((1 + era * 0.14).toFixed(2)) : 1;
  const researchSpeedMult = type === 'blacksmith' ? Number((1 + era * 0.16).toFixed(2)) : 1;
  const watchtowerRange =
    type === 'watchtower' ? Number((13.5 + deltaEra * 1.5).toFixed(1)) : 13.5;
  const ballistaDamage =
    type === 'ballista'
      ? Math.round(GAME_CONFIG.economy.ballistaDamage * (1 + deltaEra * 0.25))
      : GAME_CONFIG.economy.ballistaDamage;
  const ballistaRange =
    type === 'ballista'
      ? Number((GAME_CONFIG.economy.ballistaRange + deltaEra * 1.5).toFixed(1))
      : GAME_CONFIG.economy.ballistaRange;
  const ballistaCooldownHours =
    type === 'ballista'
      ? Number(Math.max(0.18, GAME_CONFIG.economy.ballistaCooldownHours / (1 + deltaEra * 0.15)).toFixed(2))
      : GAME_CONFIG.economy.ballistaCooldownHours;

  return {
    era,
    maxHp,
    housingBonus,
    maxStorageBonus,
    localStorageCap,
    maxSoldierBonus,
    gatherMult,
    trainSpeedMult,
    researchSpeedMult,
    watchtowerRange,
    ballistaDamage,
    ballistaRange,
    ballistaCooldownHours,
  };
}

/** ver.0.33：時代に応じた新規建設費用（解放時代以降は緩やかに費用も上昇） */
export function getEraInitialBuildCost(type: BuildingType, eraInput?: number): Partial<ResourceAmount> {
  const base = GAME_CONFIG.buildings[type].cost;
  const era = Math.max(0, Math.min(5, Math.floor(eraInput ?? 0)));
  const unlock = getBuildingUnlockEra(type);
  const delta = Math.max(0, era - unlock);
  if (delta === 0 || type === 'road' || type === 'bridge') {
    return { ...base };
  }
  const mult = 1 + delta * 0.22;
  const out: Partial<ResourceAmount> = {};
  if (base.gold) out.gold = Math.round(base.gold * mult);
  if (base.food) out.food = Math.round(base.food * mult);
  if (base.wood) out.wood = Math.round(base.wood * mult);
  if (base.stone) out.stone = Math.round(base.stone * mult);
  return out;
}

export function getEraInitialBuildHours(type: BuildingType, eraInput?: number): number {
  const base = GAME_CONFIG.buildings[type].buildHours;
  if (base <= 0) return 0;
  const era = Math.max(0, Math.min(5, Math.floor(eraInput ?? 0)));
  const unlock = getBuildingUnlockEra(type);
  const delta = Math.max(0, era - unlock);
  return Number((base * (1 + delta * 0.15)).toFixed(2));
}

export interface BuildingUpgradeDelta {
  label: string;
  before: string;
  after: string;
  delta: string;
}

export function getBuildingUpgradeEffectsList(
  type: BuildingType,
  fromEra: EraIndex,
  toEra: EraIndex
): BuildingUpgradeDelta[] {
  const cur = getEraBuildingStats(type, fromEra);
  const nxt = getEraBuildingStats(type, toEra);
  const out: BuildingUpgradeDelta[] = [];
  if (nxt.maxHp > cur.maxHp) {
    out.push({
      label: '耐久力 (HP)',
      before: `${cur.maxHp}`,
      after: `${nxt.maxHp}`,
      delta: `+${nxt.maxHp - cur.maxHp}`,
    });
  }
  if (nxt.housingBonus > cur.housingBonus) {
    out.push({
      label: '居住上限',
      before: `${cur.housingBonus}人`,
      after: `${nxt.housingBonus}人`,
      delta: `+${nxt.housingBonus - cur.housingBonus}人`,
    });
  }
  if ((nxt.maxStorageBonus.wood ?? 0) > (cur.maxStorageBonus.wood ?? 0)) {
    out.push({
      label: '木保管上限',
      before: `${cur.maxStorageBonus.wood ?? 0}`,
      after: `${nxt.maxStorageBonus.wood ?? 0}`,
      delta: `+${(nxt.maxStorageBonus.wood ?? 0) - (cur.maxStorageBonus.wood ?? 0)}`,
    });
  }
  if ((nxt.maxStorageBonus.food ?? 0) > (cur.maxStorageBonus.food ?? 0)) {
    out.push({
      label: '食/石/金上限',
      before: `${cur.maxStorageBonus.food ?? 0}`,
      after: `${nxt.maxStorageBonus.food ?? 0}`,
      delta: `+${(nxt.maxStorageBonus.food ?? 0) - (cur.maxStorageBonus.food ?? 0)}`,
    });
  }
  if (nxt.localStorageCap > cur.localStorageCap) {
    out.push({
      label: '施設貯蔵',
      before: `${cur.localStorageCap}`,
      after: `${nxt.localStorageCap}`,
      delta: `+${nxt.localStorageCap - cur.localStorageCap}`,
    });
  }
  if (nxt.maxSoldierBonus > cur.maxSoldierBonus) {
    out.push({
      label: '最大兵力枠',
      before: `+${cur.maxSoldierBonus}人`,
      after: `+${nxt.maxSoldierBonus}人`,
      delta: `+${nxt.maxSoldierBonus - cur.maxSoldierBonus}人`,
    });
  }
  if (nxt.gatherMult > cur.gatherMult) {
    const pct = Math.round((nxt.gatherMult / Math.max(0.01, cur.gatherMult) - 1) * 100);
    out.push({
      label: '採取・生産効率',
      before: `${Math.round(cur.gatherMult * 100)}%`,
      after: `${Math.round(nxt.gatherMult * 100)}%`,
      delta: `+${pct}%`,
    });
  }
  if (nxt.trainSpeedMult > cur.trainSpeedMult) {
    out.push({
      label: '訓練速度',
      before: `${Math.round(cur.trainSpeedMult * 100)}%`,
      after: `${Math.round(nxt.trainSpeedMult * 100)}%`,
      delta: `+${Math.round((nxt.trainSpeedMult - cur.trainSpeedMult) * 100)}%`,
    });
  }
  if (nxt.researchSpeedMult > cur.researchSpeedMult) {
    out.push({
      label: '研究速度',
      before: `${Math.round(cur.researchSpeedMult * 100)}%`,
      after: `${Math.round(nxt.researchSpeedMult * 100)}%`,
      delta: `+${Math.round((nxt.researchSpeedMult - cur.researchSpeedMult) * 100)}%`,
    });
  }
  if (type === 'watchtower' && nxt.watchtowerRange > cur.watchtowerRange) {
    out.push({
      label: '警戒・射程半径',
      before: `${cur.watchtowerRange}マス`,
      after: `${nxt.watchtowerRange}マス`,
      delta: `+${(nxt.watchtowerRange - cur.watchtowerRange).toFixed(1)}`,
    });
  }
  if (type === 'ballista' && nxt.ballistaDamage > cur.ballistaDamage) {
    out.push({
      label: '弩砲威力',
      before: `${cur.ballistaDamage}`,
      after: `${nxt.ballistaDamage}`,
      delta: `+${nxt.ballistaDamage - cur.ballistaDamage}`,
    });
  }
  if (type === 'capital') {
    const nextEraDef = getEraDef(toEra);
    out.push({
      label: '国家時代',
      before: getEraDef(fromEra).name,
      after: nextEraDef.name,
      delta: nextEraDef.numeral,
    });
  }
  return out;
}

/** 個別建物の次時代アップデート費用・時間 */
export function getBuildingUpgradeSpec(
  type: BuildingType,
  toEra: EraIndex
): { cost: Partial<ResourceAmount>; hours: number } {
  const eraDef = getEraDef(toEra);
  if (type === 'capital') {
    return { cost: eraDef.upgradeCost, hours: eraDef.upgradeHours };
  }
  if (type === 'lumber') {
    return {
      cost: { wood: eraDef.lumberCostWood },
      hours: eraDef.lumberBuildHours,
    };
  }
  const base = GAME_CONFIG.buildings[type].cost;
  const mult = [1, 1.8, 3.4, 6.2, 11, 18][toEra] ?? 1;
  const cost: Partial<ResourceAmount> = {};
  if (base.wood) cost.wood = Math.round(base.wood * mult);
  if (base.stone) cost.stone = Math.round(base.stone * mult);
  if (base.food) cost.food = Math.round(base.food * mult);
  if (Object.keys(cost).length === 0) cost.wood = Math.round(120 * mult);
  const hours = Math.max(1, Math.round((eraDef.lumberBuildHours || 1) * 0.65));
  return { cost, hours };
}

/** ver.0.31：道・橋・城壁・門を除く建物は移転可能 */
export function isBuildingRelocatable(type: BuildingType): boolean {
  return (
    type !== 'road' &&
    type !== 'bridge' &&
    type !== 'wall' &&
    type !== 'gate_small' &&
    type !== 'gate_large'
  );
}

/** ver.0.32：古代（era>=4）以降は建設上限が増加 */
export function getBuildingLimit(type: BuildingType, era?: number): number | null {
  const base = GAME_CONFIG.buildingLimits[type] ?? null;
  if (base === null) return null;
  if (type === 'capital') return 1;
  if ((era ?? 0) >= 4) {
    return Math.ceil(base * 1.5);
  }
  return base;
}

// 互換保持：旧コードが spear を参照した際は sword 配列を返す
GAME_CONFIG.weaponResearch.tiers.spear = GAME_CONFIG.weaponResearch.tiers.sword;

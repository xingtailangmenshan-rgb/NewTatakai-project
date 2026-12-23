/**
 * 「戦い」簡易版 — 中央設定ファイル
 * マップ・時間・資源・建物・兵・敵国・カメラ・住民の数値はすべてここで調整できます。
 */

export type BiomeType = 'water' | 'swamp' | 'plains' | 'forest' | 'mountain' | 'snow';

export type SurfaceType = 'water' | 'swamp' | 'plains' | 'forest' | 'rock' | 'snow' | 'sand';

export type HumanJob = 'unemployed' | 'farmer' | 'lumberjack' | 'miner' | 'soldier';

export type CitizenStatus = '勤務中' | '戦闘中' | '警戒中' | '自由時間' | '就寝中';

export type ResourceKey = 'gold' | 'food' | 'wood' | 'stone';

export type BuildingType =
  | 'capital'
  | 'farm'
  | 'lumber'
  | 'quarry'
  | 'barracks'
  | 'house'
  | 'warehouse';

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
  cost: Partial<ResourceAmount>;
  buildHours: number; // ゲーム内時間（0なら即時完成）
  effectText: string;
  maxStorageBonus: Partial<ResourceAmount>;
  housingBonus: number;
  maxSoldierBonus: number;
  production?: {
    resource: ResourceKey;
    amount: number;
    intervalHours: number; // ゲーム内時間（例: 0.5 = 30分, 1/3 = 20分）
  };
  requiredNearbyBiome?: {
    biomes: BiomeType[];
    radius: number; // 建物外周からの距離（マス）
    label: string;
  };
  unique?: boolean;
  requiresCapital?: boolean;
  canTrainSoldiers?: boolean;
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
  baseHp: number;
  atk: number;
  def: number;
  weapon: string;
  armor: string;
}

export const GAME_CONFIG = {
  // === マップ生成（緩やかな起伏と広い平地＋6バイオーム・河川） ===
  map: {
    size: 100, // 100×100マス
    sourceSize: 500, // 元コード基準サイズ（周波数・距離スケーリング用）
    heightStep: 0.5, // 高さ刻み
    maxHeight: 9.5, // 穏やかな地形に調和する最大標高
    seaLevel: 0.5, // 海面の高さ（陸地は0.5以上、海底は0.0）
    waterLevel: 0.5, // 描画・判定上の基準水面
    seaRatioBase: 0.21, // クォンタイル閾値（海・水域の基準比率）
    seaRatioJitter: 0.04, // シードに応じた比率ゆらぎ
    swampMaxHeight: 1.5, // 低湿地帯の高さ上限
    mountainMinHeight: 4.5, // 岩肌（山岳）開始高さ
    snowMinHeight: 7.0, // 雪山開始高さ
    riverMaxCount: 6, // 源流候補上限
    riverMinHeadwaterHeight: 3.0,
    riverMaxHeadwaterHeight: 9.0,
    riverMinHeadwaterSpacing: 16,
    riverMinLength: 16,
    maxMapGenRetries: 28,
    requiredCapitalSpots: 5, // 首都を置ける完全平地が最低5か所必要
    maxSlopeForCapital: 0.0, // 首都敷地内に標高差があると配置不可
    maxStepForLandRoute: 0.5, // 陸路接続時の隣接高低差上限
    maxSlopeForBuilding: 0.0, // 建設マス内に標高差があると建設不可
    territoryRadius: 20, // 首都中心から半径20マス
  },

  // === 時間 ===
  time: {
    monthsPerYear: 4,
    daysPerMonth: 31,
    hoursPerDay: 24,
    seasons: ['春', '夏', '秋', '冬'] as const,
    realSecondsPerGameHourAt1x: 30, // 等速でゲーム内1時間 = 現実30秒
    speeds: [0, 1, 2, 3, 5, 10] as const, // 0=停止, 1=等速, 2, 3, 5, 10倍
    initialHour: 7, // 朝7時開始（見やすい明るさ）
    initialDay: 1,
    initialMonth: 1,
    initialYear: 1,
  },

  // === 初期資源・保管上限・人口 ===
  economy: {
    initialResources: {
      gold: 0,
      food: 50,
      wood: 40,
      stone: 0,
    } as ResourceAmount,
    baseStorage: {
      gold: 200,
      food: 50,
      wood: 40,
      stone: 0,
    } as ResourceAmount,
    initialPopulation: 10,
    initialSoldiers: 0,
    foodConsumedPerPopPerDay: 1,
    goldProducedPerPopPerDay: 2,
    foodConsumedPerSoldierPerDay: 2,
    populationGrowthIntervalHours: 2, // 2時間ごとに+1（空き居住 & 食糧>0）
  },

  // === 住民・職業ステータス ===
  citizens: {
    sleepStartHour: 22,
    sleepEndHour: 6,
    workStartHour: 7,
    workEndHour: 18,
    houseCapacity: 5, // 民家1棟につき5人まで居住（帰宅先）
    barracksCapacity: 10, // 兵舎1棟につき10人まで宿舎として利用
    jobs: {
      unemployed: {
        label: '無職',
        baseHp: 80,
        atk: 3,
        def: 2,
        weapon: 'なし（素手）',
        armor: 'ボロボロの麻布',
      },
      farmer: {
        label: '農民',
        baseHp: 95,
        atk: 5,
        def: 3,
        weapon: '鉄鍬（くわ）',
        armor: '麻の野良着',
      },
      lumberjack: {
        label: '木こり',
        baseHp: 105,
        atk: 8,
        def: 4,
        weapon: '木割り斧',
        armor: '厚手の麻布・肩当て',
      },
      miner: {
        label: '石工',
        baseHp: 110,
        atk: 7,
        def: 5,
        weapon: '鉄製鶴嘴（つるはし）',
        armor: '革前垂れ・麻布',
      },
      soldier: {
        label: '兵士（足軽）',
        baseHp: 140,
        atk: 16,
        def: 12,
        weapon: '長槍（樫柄）',
        armor: '黒漆胴丸・陣笠',
      },
    } as Record<HumanJob, JobProfile>,
  },

  // === 兵の訓練 ===
  military: {
    foodCost: 10,
    populationCost: 1,
    trainHours: 0.5, // 30分
  },

  // === 敵国の配置 ===
  enemies: {
    count: 4,
    preferredMinDistance: 41,
    fallbackMinDistance: 35,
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
      shortName: '首都',
      size: 5,
      cost: {},
      buildHours: 0,
      effectText: '食糧+200 / 木+200 保管・居住+10・木+2/時',
      maxStorageBonus: { food: 200, wood: 200 },
      housingBonus: 10,
      maxSoldierBonus: 0,
      production: { resource: 'wood', amount: 2, intervalHours: 1 },
      unique: true,
      requiresCapital: false,
    },
    farm: {
      type: 'farm',
      name: '農場',
      shortName: '農場',
      size: 3,
      cost: { wood: 20 },
      buildHours: 1,
      effectText: '食糧+5 / 30分',
      maxStorageBonus: {},
      housingBonus: 0,
      maxSoldierBonus: 0,
      production: { resource: 'food', amount: 5, intervalHours: 0.5 },
      requiresCapital: true,
    },
    lumber: {
      type: 'lumber',
      name: '伐採所',
      shortName: '伐採所',
      size: 3,
      cost: { wood: 20 },
      buildHours: 1,
      effectText: '木+4 / 20分（3マス以内に森林）',
      maxStorageBonus: {},
      housingBonus: 0,
      maxSoldierBonus: 0,
      production: { resource: 'wood', amount: 4, intervalHours: 1 / 3 },
      requiredNearbyBiome: {
        biomes: ['forest'],
        radius: 3,
        label: '森林',
      },
      requiresCapital: true,
    },
    quarry: {
      type: 'quarry',
      name: '石切屋',
      shortName: '石切屋',
      size: 3,
      cost: { wood: 30 },
      buildHours: 1,
      effectText: '石+3 / 30分・石保管+100（3マス以内に山岳）',
      maxStorageBonus: { stone: 100 },
      housingBonus: 0,
      maxSoldierBonus: 0,
      production: { resource: 'stone', amount: 3, intervalHours: 0.5 },
      requiredNearbyBiome: {
        biomes: ['mountain', 'snow'],
        radius: 3,
        label: '山岳',
      },
      requiresCapital: true,
    },
    barracks: {
      type: 'barracks',
      name: '兵舎（訓練場）',
      shortName: '兵舎',
      size: 5,
      cost: { wood: 50 },
      buildHours: 2,
      effectText: '最大兵力+10・兵の訓練が可能',
      maxStorageBonus: {},
      housingBonus: 0,
      maxSoldierBonus: 10,
      requiresCapital: true,
      canTrainSoldiers: true,
    },
    house: {
      type: 'house',
      name: '民家',
      shortName: '民家',
      size: 2,
      cost: { wood: 15 },
      buildHours: 0.5,
      effectText: '居住+5',
      maxStorageBonus: {},
      housingBonus: 5,
      maxSoldierBonus: 0,
      requiresCapital: true,
    },
    warehouse: {
      type: 'warehouse',
      name: '倉庫',
      shortName: '倉庫',
      size: 3,
      cost: { wood: 40 },
      buildHours: 1,
      effectText: '全資源の最大保管量+200',
      maxStorageBonus: { gold: 200, food: 200, wood: 200, stone: 200 },
      housingBonus: 0,
      maxSoldierBonus: 0,
      requiresCapital: true,
    },
  } as Record<BuildingType, BuildingConfig>,

  buildingOrder: [
    'capital',
    'house',
    'farm',
    'lumber',
    'quarry',
    'warehouse',
    'barracks',
  ] as BuildingType[],

  // === カメラ操作 ===
  camera: {
    initialFrustumSize: 48,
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

  // === バイオーム配色（和中華・自然調） ===
  biomes: {
    water: { name: '水域', topHex: 0x3b7a94, sideHex: 0x355c6e },
    swamp: { name: '沼地', topHex: 0x5c6e4b, sideHex: 0x4d4a3a },
    plains: { name: '平原', topHex: 0x88ab59, sideHex: 0x7c6142 },
    forest: { name: '森林', topHex: 0x568443, sideHex: 0x675038 },
    mountain: { name: '山岳', topHex: 0x7e7d78, sideHex: 0x64625e },
    snow: { name: '雪山', topHex: 0xe7edf2, sideHex: 0x9aa3ad },
  } as Record<BiomeType, { name: string; topHex: number; sideHex: number }>,
} as const;

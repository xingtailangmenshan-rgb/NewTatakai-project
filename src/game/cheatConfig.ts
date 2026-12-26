/**
 * 製作者チート設定・リアルタイム上書き定義（仕様書15 第3部）
 * - 「自国」「他国」「全体」スコープ対応
 * - スライド／直接入力・項目別リセット・全体リセット・JSON書き出し／読み込み対応
 */

export type CheatScope = 'all' | 'self' | 'other';

export type CheatCategoryId =
  | 'time'
  | 'resource'
  | 'human'
  | 'building'
  | 'military'
  | 'market'
  | 'enemy'
  | 'display'
  | 'special';

export type CheatToolKind =
  | 'none'
  | 'spawn_citizen'
  | 'spawn_soldier'
  | 'delete';

export type CheatNumericKey =
  // 時間
  | 'gameSpeedMult'
  | 'treeRegrowthDays'
  // 資源
  | 'productionMult'
  | 'gatherTimeMult'
  | 'carrierMaxLoad'
  | 'carrierLoadMinPerUnit'
  | 'storageCapMult'
  | 'rockWaterCap'
  | 'rockMountainCap'
  | 'rockWaterDailySpawn'
  | 'rockMountainDailySpawn'
  // 人
  | 'moveSpeedMult'
  | 'houseCapacity'
  | 'immigrantFoodCost'
  | 'immigrantHours'
  | 'hungerDrainMult'
  | 'foodBundlePriceGold'
  // 建物
  | 'buildCostMult'
  | 'buildTimeMult'
  | 'buildingHpMult'
  | 'maxWorkersPerBuilding'
  | 'territoryRadius'
  // 軍事
  | 'soldierHp'
  | 'weaponDamageMult'
  | 'soldierDefMult'
  | 'weaponRangeMult'
  | 'weaponArcMult'
  | 'attackCooldownMult'
  | 'trainHours'
  | 'trainFoodCost'
  | 'visionAngleDeg'
  | 'visionRange'
  | 'spotAlertRadius'
  | 'spotDurationHours'
  // 市場
  | 'marketMaxMerchants'
  | 'marketStorageCap'
  | 'foodBundleSize'
  // 他国
  | 'aiActionIntervalHours'
  | 'aiProductionMult'
  | 'aiAggressionMult'
  | 'aiPeaceDays'
  // 表示と音
  | 'cameraMinFrustum'
  | 'cameraMaxFrustum'
  | 'ambientAudioRangeMult';

export interface CheatParamDef {
  key: CheatNumericKey;
  category: Exclude<CheatCategoryId, 'special'>;
  label: string;
  unit: string;
  defaultValue: number;
  min: number;
  max: number;
  step: number;
  scoped: boolean;
}

export const CHEAT_CATEGORIES: Array<{ id: CheatCategoryId; label: string }> = [
  { id: 'time', label: '時間' },
  { id: 'resource', label: '資源' },
  { id: 'human', label: '人' },
  { id: 'building', label: '建物' },
  { id: 'military', label: '軍事' },
  { id: 'market', label: '市場' },
  { id: 'enemy', label: '他国' },
  { id: 'display', label: '表示と音' },
  { id: 'special', label: '特別機能' },
];

export const CHEAT_PARAM_DEFS: CheatParamDef[] = [
  // 時間
  { key: 'gameSpeedMult', category: 'time', label: 'ゲーム速度倍率', unit: '倍', defaultValue: 1, min: 0.25, max: 10, step: 0.25, scoped: false },
  { key: 'treeRegrowthDays', category: 'time', label: '木の再生日数', unit: '日', defaultValue: 14, min: 0.5, max: 60, step: 0.5, scoped: false },
  // 資源
  { key: 'productionMult', category: 'resource', label: '生産量倍率', unit: '倍', defaultValue: 1, min: 0.1, max: 10, step: 0.1, scoped: true },
  { key: 'gatherTimeMult', category: 'resource', label: '採取時間倍率', unit: '倍', defaultValue: 1, min: 0.1, max: 5, step: 0.1, scoped: true },
  { key: 'carrierMaxLoad', category: 'resource', label: '荷運び運べる量', unit: '個', defaultValue: 30, min: 5, max: 200, step: 5, scoped: true },
  { key: 'carrierLoadMinPerUnit', category: 'resource', label: '荷の積み下ろし時間', unit: '分/個', defaultValue: 1, min: 0.1, max: 5, step: 0.1, scoped: true },
  { key: 'storageCapMult', category: 'resource', label: '倉庫容量倍率', unit: '倍', defaultValue: 1, min: 0.5, max: 10, step: 0.5, scoped: true },
  { key: 'rockWaterCap', category: 'resource', label: '水源性の岩の上限', unit: '個', defaultValue: 200, min: 0, max: 1000, step: 10, scoped: false },
  { key: 'rockMountainCap', category: 'resource', label: '山性の岩の上限', unit: '個', defaultValue: 100, min: 0, max: 500, step: 10, scoped: false },
  { key: 'rockWaterDailySpawn', category: 'resource', label: '水源性の岩1日生成', unit: '個/日', defaultValue: 15, min: 0, max: 100, step: 1, scoped: false },
  { key: 'rockMountainDailySpawn', category: 'resource', label: '山性の岩1日生成', unit: '個/日', defaultValue: 8, min: 0, max: 60, step: 1, scoped: false },
  // 人
  { key: 'moveSpeedMult', category: 'human', label: '移動速度倍率', unit: '倍', defaultValue: 1, min: 0.25, max: 5, step: 0.25, scoped: true },
  { key: 'houseCapacity', category: 'human', label: '住居の定員', unit: '人', defaultValue: 3, min: 1, max: 30, step: 1, scoped: true },
  { key: 'immigrantFoodCost', category: 'human', label: '移住招待の食糧費', unit: '食', defaultValue: 30, min: 0, max: 150, step: 5, scoped: true },
  { key: 'immigrantHours', category: 'human', label: '移住招待の時間', unit: '時間', defaultValue: 1, min: 0.1, max: 12, step: 0.1, scoped: true },
  { key: 'hungerDrainMult', category: 'human', label: '満腹度の減り方', unit: '倍', defaultValue: 1, min: 0, max: 5, step: 0.1, scoped: true },
  { key: 'foodBundlePriceGold', category: 'human', label: '食糧セット価格', unit: '銭', defaultValue: 1, min: 0, max: 20, step: 1, scoped: false },
  // 建物
  { key: 'buildCostMult', category: 'building', label: '建設費倍率', unit: '倍', defaultValue: 1, min: 0, max: 5, step: 0.1, scoped: true },
  { key: 'buildTimeMult', category: 'building', label: '建設時間倍率', unit: '倍', defaultValue: 1, min: 0.05, max: 5, step: 0.05, scoped: true },
  { key: 'buildingHpMult', category: 'building', label: '建物耐久力倍率', unit: '倍', defaultValue: 1, min: 0.2, max: 10, step: 0.2, scoped: true },
  { key: 'maxWorkersPerBuilding', category: 'building', label: '生産建物の働く人数', unit: '人', defaultValue: 2, min: 1, max: 8, step: 1, scoped: true },
  { key: 'territoryRadius', category: 'building', label: '統治範囲（宮廷）', unit: 'マス', defaultValue: 30, min: 10, max: 80, step: 2, scoped: false },
  // 軍事
  { key: 'soldierHp', category: 'military', label: '兵の体力', unit: 'HP', defaultValue: 100, min: 20, max: 1000, step: 10, scoped: true },
  { key: 'weaponDamageMult', category: 'military', label: '攻撃力倍率', unit: '倍', defaultValue: 1, min: 0.1, max: 10, step: 0.1, scoped: true },
  { key: 'soldierDefMult', category: 'military', label: '防御力倍率', unit: '倍', defaultValue: 1, min: 0.1, max: 5, step: 0.1, scoped: true },
  { key: 'weaponRangeMult', category: 'military', label: '射程倍率', unit: '倍', defaultValue: 1, min: 0.5, max: 3, step: 0.1, scoped: true },
  { key: 'weaponArcMult', category: 'military', label: '攻撃角度倍率', unit: '倍', defaultValue: 1, min: 0.5, max: 3, step: 0.1, scoped: true },
  { key: 'attackCooldownMult', category: 'military', label: '攻撃クールタイム', unit: '倍', defaultValue: 1, min: 0.1, max: 4, step: 0.1, scoped: true },
  { key: 'trainHours', category: 'military', label: '訓練時間', unit: '時間', defaultValue: 0.5, min: 0.05, max: 5, step: 0.05, scoped: true },
  { key: 'trainFoodCost', category: 'military', label: '訓練の食糧費', unit: '食', defaultValue: 10, min: 0, max: 100, step: 2, scoped: true },
  { key: 'visionAngleDeg', category: 'military', label: '視界の角度', unit: '度', defaultValue: 75, min: 20, max: 180, step: 5, scoped: true },
  { key: 'visionRange', category: 'military', label: '視界の距離', unit: 'マス', defaultValue: 8, min: 2, max: 24, step: 1, scoped: true },
  { key: 'spotAlertRadius', category: 'military', label: '発見情報共有半径', unit: 'マス', defaultValue: 10, min: 2, max: 40, step: 1, scoped: true },
  { key: 'spotDurationHours', category: 'military', label: '発見情報持続時間', unit: '時間', defaultValue: 1, min: 0.2, max: 12, step: 0.2, scoped: true },
  // 市場
  { key: 'marketMaxMerchants', category: 'market', label: '市場の商人人数', unit: '人', defaultValue: 5, min: 1, max: 12, step: 1, scoped: true },
  { key: 'marketStorageCap', category: 'market', label: '市場の貯蓄上限', unit: '食', defaultValue: 100, min: 20, max: 500, step: 10, scoped: true },
  { key: 'foodBundleSize', category: 'market', label: '1セットのパン数', unit: '個', defaultValue: 2, min: 1, max: 10, step: 1, scoped: false },
  // 他国
  { key: 'aiActionIntervalHours', category: 'enemy', label: '他国行動の間隔', unit: '時間', defaultValue: 1, min: 0.2, max: 12, step: 0.2, scoped: false },
  { key: 'aiProductionMult', category: 'enemy', label: '他国生産倍率', unit: '倍', defaultValue: 1, min: 0.1, max: 10, step: 0.1, scoped: false },
  { key: 'aiAggressionMult', category: 'enemy', label: '攻撃の積極性', unit: '倍', defaultValue: 1, min: 0, max: 3, step: 0.1, scoped: false },
  { key: 'aiPeaceDays', category: 'enemy', label: '開戦解禁までの日数', unit: '日', defaultValue: 3, min: 0, max: 20, step: 1, scoped: false },
  // 表示と音
  { key: 'cameraMinFrustum', category: 'display', label: '最大拡大（最小範囲）', unit: '幅', defaultValue: 16, min: 8, max: 40, step: 1, scoped: false },
  { key: 'cameraMaxFrustum', category: 'display', label: '最大縮小（最大範囲）', unit: '幅', defaultValue: 170, min: 60, max: 300, step: 5, scoped: false },
  { key: 'ambientAudioRangeMult', category: 'display', label: '環境音聞こえる距離', unit: '倍', defaultValue: 1, min: 0.2, max: 3, step: 0.1, scoped: false },
];

export type CheatValuesByScope = {
  all: Partial<Record<CheatNumericKey, number>>;
  self: Partial<Record<CheatNumericKey, number>>;
  other: Partial<Record<CheatNumericKey, number>>;
};

export interface CheatFlags {
  infiniteBuild: boolean;
  instantBuild: boolean;
  instantTrain: boolean;
  invincibleSelf: boolean;
  invincibleOther: boolean;
  freezeEnemies: boolean;
  revealAllMap: boolean;
}

export interface CheatStateSnapshot {
  enabled: boolean;
  values: CheatValuesByScope;
  flags: CheatFlags;
  activeTool: CheatToolKind;
  spawnNationId: number;
  spawnWeapon: 'sword' | 'spear' | 'bow';
}

export const CHEAT_SECRET_SEED = 'きのこの山最高';

export const DEFAULT_CHEAT_FLAGS: CheatFlags = {
  infiniteBuild: false,
  instantBuild: false,
  instantTrain: false,
  invincibleSelf: false,
  invincibleOther: false,
  freezeEnemies: false,
  revealAllMap: false,
};

export function createEmptyCheatValues(): CheatValuesByScope {
  return { all: {}, self: {}, other: {} };
}

export function resolveCheatParam(
  values: CheatValuesByScope,
  key: CheatNumericKey,
  defaultVal: number,
  nationId?: number
): number {
  if (nationId === 0 && values.self[key] !== undefined) {
    return values.self[key]!;
  }
  if (nationId !== undefined && nationId !== 0 && values.other[key] !== undefined) {
    return values.other[key]!;
  }
  if (values.all[key] !== undefined) {
    return values.all[key]!;
  }
  return defaultVal;
}

export function exportCheatConfigJson(state: CheatStateSnapshot): string {
  return JSON.stringify(
    {
      format: 'tatakai-cheat-v1',
      values: state.values,
      flags: state.flags,
    },
    null,
    2
  );
}

export function parseCheatConfigJson(raw: string): {
  values: CheatValuesByScope;
  flags: CheatFlags;
} | null {
  try {
    const parsed = JSON.parse(raw) as {
      format?: string;
      values?: Partial<CheatValuesByScope>;
      flags?: Partial<CheatFlags>;
    };
    if (!parsed || typeof parsed !== 'object') return null;
    const validKeys = new Set<string>(CHEAT_PARAM_DEFS.map((d) => d.key));
    const sanitizeMap = (src?: Record<string, unknown>) => {
      const out: Partial<Record<CheatNumericKey, number>> = {};
      if (!src || typeof src !== 'object') return out;
      for (const [k, v] of Object.entries(src)) {
        if (validKeys.has(k) && typeof v === 'number' && Number.isFinite(v)) {
          out[k as CheatNumericKey] = v;
        }
      }
      return out;
    };
    return {
      values: {
        all: sanitizeMap(parsed.values?.all as Record<string, unknown> | undefined),
        self: sanitizeMap(parsed.values?.self as Record<string, unknown> | undefined),
        other: sanitizeMap(parsed.values?.other as Record<string, unknown> | undefined),
      },
      flags: {
        infiniteBuild: Boolean(parsed.flags?.infiniteBuild),
        instantBuild: Boolean(parsed.flags?.instantBuild),
        instantTrain: Boolean(parsed.flags?.instantTrain),
        invincibleSelf: Boolean(parsed.flags?.invincibleSelf),
        invincibleOther: Boolean(parsed.flags?.invincibleOther),
        freezeEnemies: Boolean(parsed.flags?.freezeEnemies),
        revealAllMap: Boolean(parsed.flags?.revealAllMap),
      },
    };
  } catch {
    return null;
  }
}

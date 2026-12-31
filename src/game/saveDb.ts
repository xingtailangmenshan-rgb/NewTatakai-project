import { GAME_CONFIG, type BiomeType, type BuildingType, type EraIndex, type FormationType, type HumanJob, type MarchStyle, type ResourceAmount, type ResourceKey, type SurfaceType, type WaterKind, type WeaponType, type CitizenStatus } from './config';
import type { PeaceProposal, SquadState, TruceState, WarState } from './commanderAi';
import type { DiplomaticRelation } from './diplomacy';
import type { AiCallHistoryEntry, DailyResourceNetEntry, EnemyActionLogEntry, FishingBoatState, ImmigrantQueueItem, NationState, TrainingItem, WarChronicleEntry } from './types';

/**
 * 仕様書5・15：IndexedDB セーブ／ロード基盤（手動3枠＋オートセーブ別枠0）
 * - シード値だけでなく、地形変化・道・橋・建物・回転・木・人・兵士・敵国・資源・日時・速度・視点を丸ごと保存
 */

export const SAVE_DB_NAME = 'tatakai_saves_db';
export const SAVE_STORE_NAME = 'slots';
export const SAVE_SLOT_COUNT = 3;
export const AUTOSAVE_SLOT_ID = 0;

export interface SavedTileDelta {
  idx: number;
  height: number;
  waterHeight: number;
  biome: BiomeType;
  surface: SurfaceType;
  isRiver: boolean;
  waterKind?: WaterKind;
  slope: number;
  buildable: boolean;
  buildingId: string | null;
  nationId: number;
  road: 'none' | 'road' | 'bridge';
  roadNationId: number;
  development?: number;
  resourceAmount?: number;
}

export interface SavedDecorState {
  id: number;
  tx: number;
  tz: number;
  kind: 'pine' | 'bamboo' | 'rock' | 'reed';
  ox: number;
  oz: number;
  scale: number;
  rot: number;
  tint: number;
  removed: boolean;
  removedAtHours: number | null;
  removedByLumberId: string | null;
  variant?: 'green' | 'sakura'; // 仕様書11：木の種類を生成時に確定・保存
  remainingAmount?: number; // 岩の残り石量（旧仕様30／新仕様10・25・50）
  regrowAtHours?: number | null; // 木14日後（岩は指示書17で再生廃止）
  rockOrigin?: 'water' | 'mountain'; // 指示書17：水源性の岩 / 山性の岩
  rockType?: 1 | 2 | 3; // 指示書17：種類1(1×1) / 種類2(1×2) / 種類3(2×2)
  footprintW?: number;
  footprintD?: number;
  maxAmount?: number;
  mineHours?: number;
}

export interface SavedBuilding {
  id: string;
  type: BuildingType;
  nationId: number;
  originX: number;
  originZ: number;
  size: number;
  sizeX?: number;
  sizeZ?: number;
  rotation: number; // 0, 1, 2, 3 (×90°)
  baseHeight: number;
  hp: number;
  maxHp: number;
  progressHours: number;
  totalBuildHours: number;
  completed: boolean;
  productionTimerHours: number;
  storedResource: ResourceKey | null;
  storedAmount: number;
  activeTreeId: number | null;
  activeTreeProgressHours: number;
  regrowthTimerHours: number;
  paidCost?: Partial<ResourceAmount>;
  wasFreeBuild?: boolean;
  gateOpen?: boolean;
  storedResources?: Partial<ResourceAmount>;
  wallMask?: number;
  ballistaCooldownHours?: number;
  fishingBoats?: FishingBoatState[];
  legacyHouse2x2?: boolean;
  suppliedResources?: Partial<ResourceAmount>;
  supplyExempt?: boolean;
  era?: EraIndex;
  upgradingToEra?: EraIndex;
  upgradeRemainingHours?: number;
  upgradeTotalHours?: number;
}

export interface SavedCitizen {
  id: string;
  name: string;
  nationId: number;
  job: HumanJob;
  weaponType: WeaponType;
  hp: number;
  maxHp: number;
  atk: number;
  def: number;
  weapon: string;
  armor: string;
  status: CitizenStatus;
  destination: string;
  homeBuildingId: string | null;
  workBuildingId: string | null;
  slotIndex: number;
  x: number;
  y: number;
  z: number;
  rotY: number;
  baseX: number;
  baseZ: number;
  targetX: number;
  targetZ: number;
  waitTimer: number;
  phase: number;
  headYaw: number;
  headYawTarget: number;
  isSleepingInside: boolean;
  isSleepingOutside: boolean;
  morale: number;
  skillLv: number;
  carryingResource: ResourceKey | null;
  carryingAmount: number;
  carrySourceId: string | null;
  carryDestId: string | null;
  carrierPhase?: 'idle' | 'to_src' | 'loading' | 'to_dest' | 'unloading';
  carrierWorkTimerHours?: number;
  carrierWorkTotalHours?: number;
  carrierPendingAmount?: number;
  isDeployed: boolean;
  attackCooldownSec: number;
  workProgressHours: number;
  workPhase: 'idle' | 'to_site' | 'working' | 'returning';
  workTargetId: number | null;
  workTargetX: number;
  workTargetZ: number;
  workCarryResource: ResourceKey | null;
  workCarryAmount: number;
  rallyTimerHours: number;
  rallyBarrackId: string | null;
  rallySpotX: number;
  rallySpotZ: number;
  squadId?: string | null;
  plunderAmount?: number;
  plunderResource?: ResourceKey | null;
  fullness?: number;
  carriedFood?: number;
  buyMarketId?: string | null;
  buyStallIndex?: number;
  manualOrder?: 'move' | 'attack_target' | 'hold' | null;
  manualTargetX?: number;
  manualTargetZ?: number;
  manualTargetId?: string | null;
  stationedTowerId?: string | null;
  stationedTowerSlot?: number;
  xp?: number;
  veteranRank?: 0 | 1 | 2 | 3;
  kills?: number;
}

export interface SavedGameData {
  version: string;
  seed: string;
  savedAtMs: number;
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  totalGameHours: number;
  realSecondsPerGameHour: number;
  speedIndex: number;
  lastNonZeroSpeedIndex: number;
  resources: ResourceAmount;
  population: number;
  popGrowthTimer?: number;
  immigrantQueue?: ImmigrantQueueItem[];
  trainingQueue: TrainingItem[];
  weaponResearch?: {
    levels: Record<WeaponType, number>;
    queue: Array<{ id: string; weapon: WeaponType; targetLevel: number; remainingHours: number; totalHours: number }>;
  };
  pendingResearchReveal?: Array<{ weapon: WeaponType; level: number }>;
  lastMealSlotKey?: string;
  attackFormation?: FormationType;
  defenseFormation?: FormationType;
  attackMarchStyle?: MarchStyle;
  defenseMarchStyle?: MarchStyle;
  dailyResourceNetHistory?: DailyResourceNetEntry[];
  dayStartResources?: ResourceAmount;
  dayConstructionSpent?: ResourceAmount;
  lastCompletedDayIndex?: number;
  buildingSeq: number;
  trainingSeq: number;
  citizenSeq: number;
  nations: NationState[];
  buildings: SavedBuilding[];
  citizens: SavedCitizen[];
  mapGenVersion?: number; // 1: 旧地形生成(Ver.0.22以前), 2: 指示書17地形生成
  savedTerrain?: {
    size: number;
    heights: string; // base64 Uint8Array (height * 2)
    waterHeights: string; // base64 Uint16Array (round(waterHeight * 100))
    biomes: string; // base64 Uint8Array (biome index)
    flags: string; // base64 Uint8Array (bit0:isRiver, bit1:buildable, bit2-3:waterKind)
    slopes: string; // base64 Uint8Array (slope * 2)
  };
  tileStates: SavedTileDelta[]; // 地形変化・道・橋・所有・建物参照
  decorItems: SavedDecorState[]; // 木・岩の完全状態（除去＋再生時刻含む）
  invasionActive: boolean;
  invasionTargetIds: string[];
  invasionDeployCount: number;
  victory: boolean;
  defeat?: boolean;
  aiCallHistory?: AiCallHistoryEntry[];
  aiCallSeq?: number;
  lastAiPlanDay?: number;
  lastAiPlayerSoldiersSnapshot?: number;
  wars?: WarState[];
  truces?: TruceState[];
  peaceProposals?: PeaceProposal[];
  diplomaticRelations?: DiplomaticRelation[];
  squads?: SquadState[];
  chronicle?: WarChronicleEntry[];
  enemyActionLogs?: EnemyActionLogEntry[];
  enemyActionLogSeq?: number;
  eraPolicies?: Record<number, Record<number, string>>;
  pendingPolicyChoiceEra?: EraIndex | null;
  goldenAgeProgress?: number;
  goldenAgeRemainingHours?: number;
  goldenAgeCount?: number;
  boostCooldownHours?: number;
  claimedMissionIds?: string[];
  civStats?: {
    upgradesDone: number;
    buildingsBuilt: number;
    researchDone: number;
    enemiesDefeated: number;
    resourcesPlundered: number;
  };
  camera: {
    targetX: number;
    targetY: number;
    targetZ: number;
    azimuth: number;
    frustumSize: number;
  };
}

export interface SaveSlotSummary {
  slotId: number; // 0: オートセーブ, 1..3: 手動
  empty: boolean;
  isAuto?: boolean;
  savedAtMs?: number;
  seed?: string;
  version?: string;
  inGameDate?: string;
  population?: number;
  soldiers?: number;
}

function openSaveDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(SAVE_DB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(SAVE_STORE_NAME)) {
        db.createObjectStore(SAVE_STORE_NAME, { keyPath: 'slotId' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('IndexedDBを開けませんでした。'));
  });
}

export async function saveGameToSlot(slotId: number, data: SavedGameData): Promise<void> {
  const db = await openSaveDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(SAVE_STORE_NAME, 'readwrite');
    const store = tx.objectStore(SAVE_STORE_NAME);
    const req = store.put({ slotId, data });
    req.onsuccess = () => resolve();
    req.onerror = () => reject(req.error ?? new Error('保存に失敗しました。'));
    tx.oncomplete = () => db.close();
  });
}

export async function loadGameFromSlot(slotId: number): Promise<SavedGameData | null> {
  const db = await openSaveDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(SAVE_STORE_NAME, 'readonly');
    const store = tx.objectStore(SAVE_STORE_NAME);
    const req = store.get(slotId);
    req.onsuccess = () => {
      const row = req.result as { slotId: number; data: SavedGameData } | undefined;
      resolve(row?.data ?? null);
    };
    req.onerror = () => reject(req.error ?? new Error('読み込みに失敗しました。'));
    tx.oncomplete = () => db.close();
  });
}

export async function listSaveSlotSummaries(): Promise<SaveSlotSummary[]> {
  try {
    const db = await openSaveDb();
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(SAVE_STORE_NAME, 'readonly');
      const store = tx.objectStore(SAVE_STORE_NAME);
      const req = store.getAll();
      req.onsuccess = () => {
        const rows = (req.result as Array<{ slotId: number; data: SavedGameData }>) ?? [];
        const byId = new Map(rows.map((r) => [r.slotId, r.data]));
        const list: SaveSlotSummary[] = [];
        for (let slotId = 1; slotId <= SAVE_SLOT_COUNT; slotId++) {
          const d = byId.get(slotId);
          if (!d) {
            list.push({ slotId, empty: true });
          } else {
            list.push({
              slotId,
              empty: false,
              savedAtMs: d.savedAtMs,
              seed: d.seed,
              version: d.version ?? GAME_CONFIG.version,
              inGameDate: `${d.year}年${d.month}月${d.day}日 ${String(d.hour).padStart(2, '0')}:${String(d.minute).padStart(2, '0')}`,
              population: d.population,
              soldiers: d.citizens.filter((c) => c.nationId === 0 && c.job === 'soldier').length,
            });
          }
        }
        resolve(list);
      };
      req.onerror = () => reject(req.error ?? new Error('一覧の取得に失敗しました。'));
      tx.oncomplete = () => db.close();
    });
  } catch {
    return Array.from({ length: SAVE_SLOT_COUNT }, (_, i) => ({
      slotId: i + 1,
      empty: true,
    }));
  }
}

export async function deleteSaveSlot(slotId: number): Promise<void> {
  const db = await openSaveDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(SAVE_STORE_NAME, 'readwrite');
    const store = tx.objectStore(SAVE_STORE_NAME);
    const req = store.delete(slotId);
    req.onsuccess = () => resolve();
    req.onerror = () => reject(req.error ?? new Error('削除に失敗しました。'));
    tx.oncomplete = () => db.close();
  });
}

export async function saveAutoSave(data: SavedGameData): Promise<void> {
  await saveGameToSlot(AUTOSAVE_SLOT_ID, data);
}

export async function loadAutoSave(): Promise<SavedGameData | null> {
  return loadGameFromSlot(AUTOSAVE_SLOT_ID);
}

export async function getAutoSaveSummary(): Promise<SaveSlotSummary> {
  try {
    const d = await loadGameFromSlot(AUTOSAVE_SLOT_ID);
    if (!d) return { slotId: AUTOSAVE_SLOT_ID, empty: true, isAuto: true };
    return {
      slotId: AUTOSAVE_SLOT_ID,
      empty: false,
      isAuto: true,
      savedAtMs: d.savedAtMs,
      seed: d.seed,
      version: d.version ?? GAME_CONFIG.version,
      inGameDate: `${d.year}年${d.month}月${d.day}日 ${String(d.hour).padStart(2, '0')}:${String(d.minute).padStart(2, '0')}`,
      population: d.population,
      soldiers: d.citizens.filter((c) => c.nationId === 0 && c.job === 'soldier').length,
    };
  } catch {
    return { slotId: AUTOSAVE_SLOT_ID, empty: true, isAuto: true };
  }
}

export async function deleteAutoSave(): Promise<void> {
  await deleteSaveSlot(AUTOSAVE_SLOT_ID);
}

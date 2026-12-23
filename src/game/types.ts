import type {
  AssignableJob,
  BiomeType,
  BuildingType,
  CitizenStatus,
  HumanJob,
  ResourceAmount,
  ResourceKey,
  SurfaceType,
  WeaponType,
} from './config';

export interface TileData {
  x: number;
  z: number;
  height: number; // 0.5刻み（海は0.0、陸は0.5以上）
  waterHeight: number; // 水面標高
  riverFlow: number; // 河川流量
  slope: number; // 隣接マスとの最大標高差
  buildable: boolean;
  biome: BiomeType;
  surface: SurfaceType;
  isRiver: boolean;
  isFord: boolean; // 浅瀬（陸路で渡れる河川マス）
  moisture: number;
  buildingId: string | null;
  nationId: number; // -1: 無所属, 0: プレイヤー, 1..4: 敵
  hasDecor: boolean;
}

export interface MapData {
  size: number;
  seed: string;
  numericSeed: number;
  tiles: TileData[]; // index = z * size + x
  rivers: Array<Array<{ x: number; z: number }>>;
  biomeCounts: Record<BiomeType, number>;
  capitalSpots: Array<{ x: number; z: number }>;
}

export interface BuildingInstance {
  id: string;
  type: BuildingType;
  nationId: number;
  originX: number; // 左上タイル座標 (x)
  originZ: number; // 左上タイル座標 (z)
  size: number;
  baseHeight: number;
  hp: number;
  maxHp: number;
  progressHours: number; // 経過建設時間（ゲーム内時間）
  totalBuildHours: number;
  completed: boolean;
  productionTimerHours: number; // 次回生産までの累積時間
  storedResource: ResourceKey | null; // 建物の貯蔵資源種類
  storedAmount: number; // 建物の貯蔵量（最大60）
  activeTreeId: number | null; // 伐採所が現在伐採中の木ID
  activeTreeProgressHours: number; // 現在の木の伐採進行時間
  soldierSpots?: Array<{ x: number; y: number; z: number }>;
}

export interface NationState {
  id: number;
  name: string;
  capitalCenterX: number;
  capitalCenterZ: number;
  borderColor: string;
  isPlayer: boolean;
  defeated?: boolean;
}

export interface TrainingItem {
  id: string;
  weapon: WeaponType;
  buildingId: string;
  remainingHours: number;
  totalHours: number;
}

export interface PlacementValidation {
  valid: boolean;
  reason: string | null;
  originX: number;
  originZ: number;
  size: number;
  baseHeight: number;
}

export interface ResourceBreakdown {
  incomePerDay: number;
  expensePerDay: number;
  netPerDay: number;
  sources: Array<{ label: string; amountPerDay: number }>;
}

export interface FloatingLabel {
  id: string;
  x: number; // screen px
  y: number; // screen px
  text: string;
  progress: number; // 0..1
  kind: 'building' | 'nation' | 'training' | 'target' | 'hp';
  color?: string;
}

export interface CitizenSnapshot {
  id: string;
  name: string;
  hp: number;
  maxHp: number;
  atk: number;
  def: number;
  weapon: string;
  weaponType?: WeaponType;
  armor: string;
  job: HumanJob;
  jobLabel: string;
  destination: string;
  status: CitizenStatus;
  hasHome: boolean;
  homeName: string | null;
  jobDetails: Array<{ label: string; value: string }>;
}

export interface BuildingStatusLine {
  text: string;
  tone: 'positive' | 'negative' | 'neutral';
}

export interface SelectedBuildingSnapshot {
  id: string;
  type: BuildingType;
  name: string;
  nationId: number;
  nationName: string;
  isPlayer: boolean;
  completed: boolean;
  hp: number;
  maxHp: number;
  storedResource: ResourceKey | null;
  storedAmount: number;
  storedCap: number;
  workerCount: number;
  nearbyTreesCount: number;
  canTrainSoldiers: boolean;
  statusLines: BuildingStatusLine[];
}

export interface InvasionTargetItem {
  buildingId: string;
  name: string;
  nationId: number;
  nationName: string;
  nationColor: string;
  hp: number;
  maxHp: number;
}

export interface InvasionSnapshot {
  planningMode: boolean; // 敵建物クリック選択中
  active: boolean; // 出陣中
  targets: InvasionTargetItem[];
  deployCount: number;
  availableSoldiers: number;
  deployedSoldiers: number;
}

export interface GameSnapshot {
  version: string;
  screen: 'title' | 'playing';
  seed: string;
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  season: string;
  speedIndex: number; // index into GAME_CONFIG.time.speeds
  speedMultiplier: number;
  isPaused: boolean;
  realSecondsPerGameHour: number;
  resources: ResourceAmount;
  storage: ResourceAmount;
  dailyNet: Record<ResourceKey, number>;
  breakdown: Record<ResourceKey, ResourceBreakdown>;
  population: number;
  housingCap: number;
  jobCounts: Record<AssignableJob, number>;
  unemployedCount: number;
  soldiers: number;
  maxSoldiers: number;
  hasCapital: boolean;
  hasCompletedBarracks: boolean;
  completedBuildingsCount: Record<BuildingType, number>;
  constructing: Array<{
    id: string;
    type: BuildingType;
    name: string;
    remainingHours: number;
    totalHours: number;
    progress: number;
  }>;
  trainingQueue: TrainingItem[];
  activeBuildType: BuildingType | null;
  lockedPlacement: PlacementValidation | null;
  hoverPlacement: PlacementValidation | null;
  selectedCitizen: CitizenSnapshot | null;
  selectedBuilding: SelectedBuildingSnapshot | null;
  invasion: InvasionSnapshot;
  enemyCapitalsRemaining: number;
  victory: boolean;
  nations: NationState[];
  floatingLabels: FloatingLabel[];
  statusToast: { message: string; kind: 'info' | 'success' | 'error'; id: number } | null;
  muted: boolean;
}

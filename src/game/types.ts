import type {
  AssignableJob,
  BiomeType,
  BuildingType,
  CitizenStatus,
  EnemyActionKind,
  EraIndex,
  FormationType,
  HumanJob,
  MarchStyle,
  ResourceAmount,
  ResourceKey,
  RoadKind,
  RulePersonality,
  SurfaceType,
  WaterKind,
  WeaponType,
} from './config';
import type {
  CommanderActionItem,
  CommanderTrait,
  NationIntelEntry,
  PeaceProposal,
  SquadOrderType,
  SquadState,
  SquadUntilCondition,
  TokenUsageStats,
  TruceState,
  WarCondition,
  WarState,
} from './commanderAi';
import type {
  DiplomaticSnapshotRow,
  NationSpecialtyProfile,
  WorldEventDispatch,
} from './diplomacy';

export interface TileData {
  x: number;
  z: number;
  height: number; // 0.5刻み（海は0.0、陸は0.5以上）
  waterHeight: number;
  riverFlow: number;
  slope: number;
  buildable: boolean;
  biome: BiomeType;
  surface: SurfaceType;
  isRiver: boolean;
  waterKind?: WaterKind; // 仕様書11：海と川の判定を厳密に区別
  isFord: boolean; // 仕様書5：徒歩通行には使わない（互換保持のみ、常にfalse）
  moisture: number;
  buildingId: string | null;
  nationId: number; // -1: 無所属, 0: プレイヤー, 1..4: 敵
  hasDecor: boolean;
  road: RoadKind; // 仕様書5：道 / 橋
  roadNationId: number; // -1: なし, 0..4: 所有国
  development?: number; // 旧セーブ互換（ver.0.28で廃止）
  resourceAmount: number;
}

export interface MapData {
  size: number;
  seed: string;
  numericSeed: number;
  tiles: TileData[];
  rivers: Array<Array<{ x: number; z: number }>>;
  biomeCounts: Record<BiomeType, number>;
  capitalSpots: Array<{ x: number; z: number }>;
}

export interface FishingBoatState {
  id: string;
  buildingId: string;
  nationId: number;
  slotIndex: number;
  workerId?: string | null;
  phase: 'docked' | 'sailing' | 'returning';
  tripTimerHours: number;
  catchAmount: number;
  x: number;
  z: number;
  rotY: number;
  targetX: number;
  targetZ: number;
  retargetTimer: number;
}

export interface BuildingInstance {
  id: string;
  type: BuildingType;
  nationId: number;
  originX: number;
  originZ: number;
  size: number;
  sizeX?: number; // rotation=0時の横幅（省略時はsize）
  sizeZ?: number; // rotation=0時の奥行（省略時はsize）
  rotation: number; // 0, 1, 2, 3 (×90°、出入口の向き)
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
  regrowthTimerHours: number; // 伐採所の木の再生タイマー
  paidCost?: Partial<ResourceAmount>; // 取り消し時の全額返金用
  wasFreeBuild?: boolean; // 無料枠で建てたか（取り消し時に権利を戻す）
  gateOpen?: boolean; // 城門の現在の開閉状態
  soldierSpots?: Array<{ x: number; y: number; z: number }>;
  storedResources?: Partial<ResourceAmount>; // 仕様書12：宮廷・倉庫ごとの個別貯蔵量
  wallMask?: number; // 仕様書18：城壁の周囲8マス接続ビットマスク
  ballistaCooldownHours?: number; // 仕様書18：バリスタ発射クールタイム
  fishingBoats?: FishingBoatState[]; // 仕様書18：漁港の漁船一覧
  legacyHouse2x2?: boolean; // 旧セーブ互換の2×2民家保持用
  suppliedResources?: Partial<ResourceAmount>; // 旧セーブ互換（ver.0.28で供給待ち廃止）
  supplyExempt?: boolean; // 旧セーブ互換
  lastWoodYardSpeedupDay?: number; // ver.0.28：直近で木材置き場による工期短縮が適用された日
  woodYardSpeedupActive?: boolean; // ver.0.28：木材置き場が工期短縮に効いているか
  // ver.0.32：建物ごとの時代レベルと個別アップデート状態
  era?: EraIndex;
  upgradingToEra?: EraIndex;
  upgradeRemainingHours?: number;
  upgradeTotalHours?: number;
}

export interface NationState {
  id: number;
  name: string;
  capitalCenterX: number;
  capitalCenterZ: number;
  borderColor: string;
  isPlayer: boolean;
  defeated?: boolean;
  // 仕様書6〜7：他国の自動発展・資源・侵略・移住者募集状態
  resources?: ResourceAmount;
  immigrantQueue?: ImmigrantQueueItem[];
  trainingQueue?: TrainingItem[];
  lastActionText?: string;
  lastAiHour?: number;
  lastAttackCheckDay?: number;
  cooldownUntilDay?: number;
  invasionActive?: boolean;
  invasionTargetNationId?: number | null;
  invasionTargetIds?: string[];
  attackFormation?: FormationType;
  defenseFormation?: FormationType;
  attackMarchStyle?: MarchStyle;
  defenseMarchStyle?: MarchStyle;
  // 敵国AI（Gemini 3.5 Flash Lite 計画＆指揮官）
  personality?: AiPersonality;
  commanderName?: string;
  commanderTrait?: CommanderTrait;
  aiStrategySummary?: string;
  aiThought?: string;
  aiPlannedAction?: AiPlannedAction;
  aiActionQueue?: AiPlannedAction[];
  aiCommanderActions?: CommanderActionItem[];
  aiDeferredActions?: CommanderActionItem[];
  aiWarConditions?: WarCondition[];
  aiIntel?: Record<number, NationIntelEntry>;
  aiRecentEvents?: string[];
  aiPlannedTargetNationId?: number | null;
  aiReason?: string;
  lastRallyDay?: number;
  // 仕様書11：ルール方式の敵国・無料権利追跡
  rulePersonality?: RulePersonality;
  freeCapitalUsed?: boolean;
  freeLumberUsed?: boolean;
  lastDeployedDay?: number;
  retreatCooldownUntilDay?: number;
  lastBuildingDestroyedDay?: number;
  defendingActive?: boolean;
  seenEnemySoldiers?: Record<number, { count: number; day: number }>;
  // 仕様書13：町づくり計画・1日食糧統計・移住上限
  townPlan?: TownPlan;
  foodProdEvents?: Array<{ hour: number; amount: number }>;
  foodConsEvents?: Array<{ hour: number; amount: number }>;
  immigrantInvitedDay?: number;
  immigrantInvitedCount?: number;
  wallPlanReadyStone?: number;
  wallNoRockExpansionFailed?: boolean;
  stoneTargetNationId?: number | null;
  // ver.0.26：初回資材置き場例外・食糧詰まり監視・自動建設・転職/撤去間隔
  freeWoodYardUsed?: boolean;
  freeStoneYardUsed?: boolean;
  foodFullSinceHour?: number | null;
  foodBottleneckLastCheckHour?: number;
  foodCarrierBoostHours?: number[];
  autoBuildAccum?: number; // 旧セーブ互換（ver.0.28で廃止）
  pendingRoadLinks?: Array<{ tx: number; tz: number }>;
  demolishedSpots?: Array<{ tx: number; tz: number; untilHour: number }>;
  // ver.0.28：荷運び通行履歴から自然に道を整える仕組み
  lastRoadEvalDay?: number;
  carrierPassHistory?: Array<{ day: number; counts: Record<string, number> }>;
  plannedNaturalRoads?: Array<{ tx: number; tz: number; isBridge: boolean; buildAtHour: number }>;
  lastFoodConsumeDay?: number;
  // ver.0.29：鍛冶屋の武器研究状態＆1日3食消費キー
  weaponResearch?: WeaponResearchState;
  lastMealSlotKey?: string;
  // ver.0.32：国の時代（0=原始..5=中世）
  era?: EraIndex;
  // ver.0.33：文明方針・黄金時代・AI時代目標貯蓄
  eraPolicies?: Record<number, string>;
  aiSavingForEra?: EraIndex | null;
}

export interface WeaponResearchQueueItem {
  id: string;
  weapon: WeaponType;
  targetLevel: number;
  remainingHours: number;
  totalHours: number;
}

export interface WeaponResearchState {
  levels: Record<WeaponType, number>; // 0 = 未研究, 1..3 = 解放済＆強化Lv
  queue: WeaponResearchQueueItem[];
}

export type TownDistrictKind =
  | 'central'
  | 'residential'
  | 'agriculture'
  | 'resource'
  | 'military';

export interface TownPlanSlot {
  kind: TownDistrictKind;
  buildingType: BuildingType;
  originX: number;
  originZ: number;
  sizeX: number;
  sizeZ: number;
  rotation: number;
  builtBuildingId?: string | null;
}

export interface TownPlanRoadTile {
  tx: number;
  tz: number;
  isMain: boolean;
  isBridge?: boolean;
}

export interface TownPlanWallTile {
  tx: number;
  tz: number;
  kind: 'wall' | 'gate_small' | 'gate_large' | 'watchtower' | 'ballista';
  rotation: number;
  built?: boolean;
  distToEnemy?: number;
}

export interface TownDistrictRect {
  kind: TownDistrictKind;
  minX: number;
  minZ: number;
  maxX: number;
  maxZ: number;
}

export interface TownPlan {
  generatedAtHour: number;
  capitalCenterX: number;
  capitalCenterZ: number;
  mainRoadDirX: number;
  mainRoadDirZ: number;
  roads: TownPlanRoadTile[];
  districts: TownDistrictRect[];
  slots: TownPlanSlot[];
  walls: TownPlanWallTile[];
  wallStoneRequired: number;
  wallIncludeAgriculture: boolean;
  wallActive: boolean;
  expansionLevel: number;
  lastWallEnemyId: number | null;
}

export interface EnemyActionLogEntry {
  id: number;
  inGameDateText: string;
  dayIndex: number;
  nationId: number;
  nationName: string;
  nationColor: string;
  personality: RulePersonality;
  action: EnemyActionKind;
  goal?: string;
  subGoal?: string;
  detail?: string;
  reason: string;
  /** ver.0.31：過去10日間の重複集約用 */
  dedupKey?: string;
  repeatCount?: number;
  firstDayIndex?: number;
  lastDayIndex?: number;
}

export interface GroundTileInfoSnapshot {
  tx: number;
  tz: number;
  biome: BiomeType;
  biomeName: string;
  elevation: number;
  waterKind: WaterKind;
  ownerNationId: number;
  ownerName: string;
  ownerColor: string;
  buildable: boolean;
  road?: RoadKind;
  roadNationId?: number;
}

export interface ImmigrantQueueItem {
  id: string;
  remainingHours: number;
  totalHours: number;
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
  sizeX?: number;
  sizeZ?: number;
  baseHeight: number;
  rotation: number;
}

export interface RoadBatchSummary {
  type: 'road' | 'bridge';
  count: number;
  validCount: number;
  invalidReason: string | null;
  totalCostWood: number;
  canAfford: boolean;
}

export interface ResourceBreakdown {
  incomePerDay: number;
  expensePerDay: number;
  netPerDay: number;
  summary?: string;
  sources: Array<{ label: string; amountPerDay: number; detail?: string }>;
}

export interface DailyResourceNetEntry extends ResourceAmount {
  month?: number;
  day?: number;
}

export interface FloatingLabel {
  id: string;
  x: number;
  y: number;
  text: string;
  progress: number;
  kind:
    | 'building'
    | 'nation'
    | 'training'
    | 'target'
    | 'hp'
    | 'storageFull'
    | 'carrierWork'
    | 'marketStockout'
    | 'hunger'
    | 'marketSale'
    | 'constructionSupply'
    | 'immigrantGauge'
    | 'researchGauge'
    | 'researchComplete'
    | 'barracksTrainGauge'
    | 'buildingUpgradeGauge'
    | 'worldPopup';
  color?: string;
  eraNumeral?: string;
  fullResources?: ResourceKey[];
  supplyItems?: Array<{ resource: ResourceKey; supplied: number; required: number }>;
  worldPopupKind?: 'wood' | 'stone' | 'food' | 'gold' | 'xp' | 'block' | 'cleave' | 'loot' | 'star';
}

export interface CitizenSnapshot {
  id: string;
  name: string;
  nationId: number;
  nationName: string;
  nationColor: string;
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
  fullness?: number;
  carriedFood?: number;
  isHungry?: boolean;
  isBuyingFood?: boolean;
  spottedActive?: boolean;
  spotterActive?: boolean;
  manualOrder?: 'move' | 'attack_target' | 'hold' | null;
  manualTargetLabel?: string | null;
  stationedTowerName?: string | null;
  destinationCoords?: string | null;
  nextTile?: string | null;
  stopReason?: string | null;
  blockedBy?: string | null;
  isStopped?: boolean;
  xp?: number;
  veteranRank?: 0 | 1 | 2 | 3;
  kills?: number;
  traitSummary?: string;
  jobDetails: Array<{ label: string; value: string }>;
}

export interface BuildingStatusLine {
  text: string;
  tone: 'positive' | 'negative' | 'neutral';
}

export interface BuildingUpgradeDeltaSnapshot {
  label: string;
  before: string;
  after: string;
  delta: string;
}

export interface SelectedBuildingSnapshot {
  id: string;
  type: BuildingType;
  name: string;
  nationId: number;
  nationName: string;
  nationColor?: string;
  isPlayer: boolean;
  completed: boolean;
  hp: number;
  maxHp: number;
  storedResource: ResourceKey | null;
  storedAmount: number;
  storedCap: number;
  workerCount: number;
  maxWorkers: number;
  nearbyTreesCount: number;
  nearbyRocksCount: number;
  canTrainSoldiers: boolean;
  canResearchWeapons?: boolean;
  weaponResearch?: WeaponResearchState;
  canInviteImmigrant: boolean;
  isRallying: boolean;
  totalBuildHours: number;
  progressHours?: number;
  storedResources?: Partial<ResourceAmount>;
  storedResourceCaps?: Partial<ResourceAmount>;
  isFull?: boolean;
  isStockout?: boolean;
  suppliedResources?: Partial<ResourceAmount>;
  supplyExempt?: boolean;
  isSupplyComplete?: boolean;
  woodYardSpeedupActive?: boolean;
  woodYardSpeedupCount?: number;
  // ver.0.32〜0.33：時代アップデート情報＋比較デルタ＋道路接続＋即時短縮
  era?: EraIndex;
  eraName?: string;
  eraNumeral?: string;
  isAutoEraVisual?: boolean;
  nationEra?: EraIndex;
  maxResearchLevel?: number;
  canUpgrade?: boolean;
  canUpgradeEra?: boolean;
  upgradeBlockedReason?: string;
  upgradeTargetEraName?: string;
  nextEraName?: string;
  upgradeCost?: Partial<ResourceAmount>;
  upgradeHours?: number;
  upgradingToEra?: EraIndex;
  upgradeRemainingHours?: number;
  upgradeTotalHours?: number;
  upgradeDeltas?: BuildingUpgradeDeltaSnapshot[];
  roadConnected?: boolean;
  efficiencyNote?: string;
  boostGoldCost?: number;
  freeBoostReady?: boolean;
  boostCooldownRemainingHours?: number;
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
  planningMode: boolean;
  active: boolean;
  targets: InvasionTargetItem[];
  deployCount: number;
  availableSoldiers: number;
  deployedSoldiers: number;
  formation: FormationType;
  defenseFormation: FormationType;
  attackMarchStyle: MarchStyle;
  defenseMarchStyle: MarchStyle;
}

export interface BattleSnapshot {
  active: boolean;
  phase: 'forming' | 'engaging';
  attackerNationId: number;
  attackerName: string;
  attackerColor: string;
  defenderNationId: number;
  defenderName: string;
  defenderColor: string;
  attackerFormation: FormationType;
  defenderFormation: FormationType;
  attackerAlive: number;
  defenderAlive: number;
  playerRole: 'attacker' | 'defender' | 'observer';
  standoffRemainingMinutes: number;
  attackerReady: boolean;
  defenderReady: boolean;
  focusX: number;
  focusZ: number;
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
  speedIndex: number;
  speedMultiplier: number;
  isPaused: boolean;
  realSecondsPerGameHour: number;
  resources: ResourceAmount;
  storage: ResourceAmount;
  dailyNet: Record<ResourceKey, number>;
  dailyResourceNetHistory: DailyResourceNetEntry[];
  elapsedCompletedDays: number;
  breakdown: Record<ResourceKey, ResourceBreakdown>;
  population: number;
  housingCap: number;
  jobCounts: Record<AssignableJob, number>;
  unemployedCount: number;
  recruitCount: number;
  soldiers: number;
  soldierWeaponCounts: Record<WeaponType, number>;
  maxSoldiers: number;
  hasCapital: boolean;
  hasCompletedBarracks: boolean;
  completedBuildingsCount: Record<BuildingType, number>;
  buildingUsageCount: Record<BuildingType, number>;
  buildingLimits: Record<BuildingType, number | null>;
  housingDemandPct?: number; // 旧互換（ver.0.28で廃止）
  housingDemandRatePerDay?: number; // 旧互換（ver.0.28で廃止）
  swapQE: boolean;
  constructing: Array<{
    id: string;
    type: BuildingType;
    name: string;
    remainingHours: number;
    totalHours: number;
    progress: number;
    suppliedResources?: Partial<ResourceAmount>;
    supplyExempt?: boolean;
    isSupplyComplete?: boolean;
  }>;
  trainingQueue: TrainingItem[];
  weaponResearch: WeaponResearchState;
  pendingResearchReveal?: Array<{ weapon: WeaponType; level: number }>;
  researchRevealModal?: { weapon: WeaponType; level: number } | null;
  era?: EraIndex;
  eraName?: string;
  eraNumeral?: string;
  eraPolicies?: Record<number, string>;
  pendingPolicyChoiceEra?: EraIndex | null;
  boostCooldownRemainingHours?: number;
  nextActionHint?: string;
  diplomacy?: DiplomaticSnapshotRow[];
  playerSpecialty?: NationSpecialtyProfile;
  activeWorldEvent?: WorldEventDispatch | null;
  activeCaravanCount?: number;
  seasonEffectLabel?: string;
  borderTensionAlert?: {
    nationId: number;
    nationName: string;
    message: string;
    wx: number;
    wz: number;
  } | null;
  achievementBanner?: {
    id: number;
    title: string;
    subtitle: string;
    accent: string;
  } | null;
  relocatingBuildingId?: string | null;
  relocatingBuildingName?: string | null;
  immigrantQueue: ImmigrantQueueItem[];
  activeBuildType: BuildingType | null;
  buildRotation: number;
  lockedPlacement: PlacementValidation | null;
  hoverPlacement: PlacementValidation | null;
  roadBatch: RoadBatchSummary | null;
  selectedCitizen: CitizenSnapshot | null;
  selectedBuilding: SelectedBuildingSnapshot | null;
  selectedRock: SelectedRockSnapshot | null;
  selectedGround: GroundTileInfoSnapshot | null;
  freeCapitalAvailable: boolean;
  freeLumberAvailable: boolean;
  freeWoodYardAvailable: boolean;
  freeStoneYardAvailable: boolean;
  invasion: InvasionSnapshot;
  soldierMoveCommandMode: boolean;
  battle: BattleSnapshot | null;
  enemyCapitalsRemaining: number;
  victory: boolean;
  defeat: boolean;
  incomingAlert: {
    active: boolean;
    attackerName: string;
    targetX: number;
    targetZ: number;
    message: string;
  } | null;
  nationReports: Array<{
    id: number;
    name: string;
    borderColor: string;
    isPlayer: boolean;
    defeated: boolean;
    territoryTiles: number;
    population: number;
    soldiers: number;
    resources: ResourceAmount;
    lastActionText: string;
    personality?: AiPersonality;
    rulePersonality?: RulePersonality;
    commanderName?: string;
    commanderTrait?: CommanderTrait;
    aiStrategySummary?: string;
    aiThought?: string;
    aiPlannedActionLabel?: string;
    aiActionQueueLabels?: string[];
    aiWarConditionTexts?: string[];
    aiAtWarWithIds?: number[];
    aiTruceWithIds?: number[];
    aiSquadCount?: number;
    aiReason?: string;
    personalityWarStyle?: 'aggressive' | 'defensive';
    personalityFocus?: 'military' | 'economy';
    personalityEmphasis?: 'quantity' | 'quality';
    personalitySummary?: string;
    weaponLevels?: Record<WeaponType, number>;
    era?: EraIndex;
    eraName?: string;
    civScore?: number;
    militaryPower?: number;
    economyScore?: number;
    eraPolicyCount?: number;
  }>;
  nations: NationState[];
  wars: WarState[];
  truces: TruceState[];
  peaceProposals: PeaceProposal[];
  squads: SquadState[];
  chronicle: WarChronicleEntry[];
  enemyActionLogs: EnemyActionLogEntry[];
  floatingLabels: FloatingLabel[];
  statusToast: { message: string; kind: 'info' | 'success' | 'error'; id: number } | null;
  muted: boolean;
  inspectionOverlayVisible: boolean;
  rescueLogs: RescueLogEntry[];
  aiCallHistory: AiCallHistoryEntry[];
  lastAiCallStatus: LastAiCallStatus | null;
  aiCallInFlight: boolean;
  warUpdateInFlight: boolean;
  showOpeningGuide?: boolean;
  cameraAzimuth: number;
  cheatActive: boolean;
  autosaving: boolean;
  cheatTool: 'none' | 'spawn_citizen' | 'spawn_soldier' | 'delete';
  isPeaceful?: boolean;
  perf: GamePerfSnapshot;
}

export interface SelectedRockSnapshot {
  id: number;
  origin: 'water' | 'mountain';
  originLabel: '水源性の岩' | '山性の岩';
  rockType: 1 | 2 | 3;
  sizeLabel: '1×1' | '1×2' | '2×2';
  remainingAmount: number;
  maxAmount: number;
  mineHours: number;
  tx: number;
  tz: number;
  elevation: number;
}

export interface RenderDebugOptions {
  shadows: boolean;
  lowRes: boolean; // pixelRatio = 1
  waterFx: boolean;
  terrain: boolean;
}

export type PerfCategoryKey =
  | 'jobSelect'
  | 'treeReach'
  | 'carrierAssign'
  | 'marketHunger'
  | 'aiNations'
  | 'development'
  | 'inspection'
  | 'vision'
  | 'pathfinding'
  | 'enemySearch'
  | 'collision'
  | 'fx';

export interface PerfCategoryStat {
  key: PerfCategoryKey;
  label: string;
  ms: number;
  callsPerSec: number;
  maxMs: number;
}

export interface GamePerfSnapshot {
  fps: number;
  drawCalls: number;
  triangles: number;
  citizenCount: number;
  soldierCount: number;
  pathfindingCount: number;
  computeMs: number;
  maxComputeMs: number;
  renderMs: number;
  uiUpdateMs: number;
  renderWidth: number;
  renderHeight: number;
  pixelRatio: number;
  devicePixelRatio: number;
  speedMultiplier: number;
  substepsLastFrame: number;
  substepsPerSec: number;
  maxSubstepsPerFrame: number;
  pathfindingMs: number;
  enemySearchMs: number;
  collisionMs: number;
  visionMs: number;
  fxMs: number;
  breakdown: PerfCategoryStat[];
  debugToggles: RenderDebugOptions;
}

export type AiPersonality = '内政重視' | '好戦的' | '防備寄り' | '機会主義';

export type AiPlannedAction =
  | 'build_farm'
  | 'build_lumber'
  | 'build_quarry'
  | 'build_fishery'
  | 'build_warehouse'
  | 'build_wood_yard'
  | 'build_stone_yard'
  | 'build_barracks'
  | 'build_blacksmith'
  | 'build_watchtower'
  | 'build_ballista'
  | 'build_house'
  | 'build_bridge'
  | 'train_soldier'
  | 'rally'
  | 'launch_invasion'
  | 'idle';

export type AiCallReason =
  | '定期更新'
  | '戦争更新'
  | '開戦・侵攻'
  | '国滅亡'
  | '兵力急増'
  | '重要建物破壊';

export type AiCallResultStatus = 'success' | 'partial' | 'failed';

export interface AiNationPlan {
  nationId: number;
  nationName: string;
  personality: AiPersonality;
  commanderName?: string;
  commanderTrait?: CommanderTrait;
  thought?: string;
  strategySummary: string;
  plannedAction: AiPlannedAction;
  plannedActionLabel: string;
  actionQueue?: AiPlannedAction[];
  actionQueueLabels?: string[];
  estimatedTotalHours?: number;
  warConditions?: WarCondition[];
  squadOrders?: Array<{
    squadId: string;
    size: number;
    order: SquadOrderType;
    targetLabel: string;
    formation: string;
    retreatAt: number;
    until: SquadUntilCondition;
    thenOrder?: SquadOrderType;
  }>;
  peaceDecision?: string | null;
  invasionTargetNationId: number | null;
  reason: string;
  validationNote?: string;
}

export interface AiCallHistoryEntry {
  id: number;
  kind?: 'regular' | 'war';
  realTimestampMs: number;
  inGameDateText: string;
  dayIndex: number;
  reason: AiCallReason;
  detailText?: string;
  status: AiCallResultStatus;
  usedFallback: boolean;
  modelName: string;
  errorMessage?: string;
  invalidCount: number;
  tokenUsage?: TokenUsageStats;
  plans: AiNationPlan[];
}

export interface WarChronicleEntry {
  id: number;
  inGameDateText: string;
  kind: '開戦' | '決戦' | '略奪' | '講和' | '滅亡' | '偵察' | '時代' | '外交' | '内政';
  message: string;
  accentColor?: string;
}

export interface LastAiCallStatus {
  realTimestampMs: number;
  inGameDateText: string;
  reason: AiCallReason;
  status: AiCallResultStatus;
  usedFallback: boolean;
  modelName: string;
  errorMessage?: string;
  tokenUsage?: TokenUsageStats;
}

export interface RescueLogEntry {
  id: number;
  timeText: string;
  citizenName: string;
  nationName: string;
  reason: string;
  fromX: number;
  fromZ: number;
  toX: number;
  toZ: number;
}

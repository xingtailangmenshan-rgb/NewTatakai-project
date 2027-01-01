import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { gameAudio } from './audio';
import { computeFormationSlots } from './battleFormations';
import {
  CIV_POLICIES,
  ERAS,
  GAME_CONFIG,
  getBuildingDisplayName,
  getBuildingLimit,
  getBuildingUnlockEra,
  getBuildingUpgradeEffectsList,
  getBuildingUpgradeSpec,
  getEraBuildingStats,
  getEraCitizenGearLabels,
  getEraDef,
  getEraInitialBuildCost,
  getEraInitialBuildHours,
  getPoliciesForEra,
  isBuildingAutoEraVisual,
  isBuildingRelocatable,
  isBuildingUnlockedInEra,
  normalizeWeaponType,
  type AssignableJob,
  type BiomeType,
  type BuildingType,
  type CitizenStatus,
  type EnemyActionKind,
  type EraIndex,
  type FormationType,
  type HumanJob,
  type MarchStyle,
  type ResourceAmount,
  type ResourceKey,
  type RulePersonality,
  type SurfaceType,
  type WaterKind,
  type WeaponType,
} from './config';
import {
  buildingLocalToWorld,
  castVisionRayDistance,
  computeExteriorReachableMask,
  findNearestExteriorTile,
  getBarracksCourtyardLocalSpots,
  getBarracksOverflowWorldSpot,
  getBuildingCargoPointsLocal,
  getBuildingEntrancePointLocal,
  getBuildingEntranceWorld,
  getBuildingPointFloorHeight,
  getBuildingStaffPointsLocal,
  getBuildingSubcellSamples,
  getBuildingTileCode,
  getBuildingWorldSpan,
  getCapitalCarrierRoadTile,
  getCapitalGateExteriorSpots,
  getFarmFieldLocalSpots,
  getFisheryTileRoles,
  getGateDoorwayTiles,
  getMarketBuyerPointsLocal,
  getWatchtowerArcherSpotsLocal,
  hasLineOfSightSubcell,
  isBuildingTileWalkable,
} from './buildingFootprints';
import {
  clampRelationScore,
  computeDiplomaticStance,
  computeNationSpecialty,
  computeSpotTradeDeal,
  evaluateCasusBelli,
  makeDiplomaticPairKey,
  type DiplomaticRelation,
  type DiplomaticSnapshotRow,
  type NationSpecialtyProfile,
  type WarReasonEntry,
  type WorldEventDispatch,
} from './diplomacy';
import {
  BUILDING_JP_TO_TYPE,
  clampRetreatAt,
  clampTruceDays,
  COMMANDER_ACTION_HOURS,
  COMMANDER_NAMES,
  COMMANDER_TRAITS,
  describeWarCondition,
  estimateActionHours,
  findActiveWar,
  formatActionLabel,
  FORMATION_JP_TO_TYPE,
  FORMATION_TYPE_TO_JP,
  getWarEnemyId,
  hasTrucePair,
  isActionType,
  isOrderType,
  isUntilCondition,
  normalizeSquadId,
  RESOURCE_JP_MAP,
  RESOURCE_KEY_JP,
  SQUAD_ORDER_LABELS,
  TRAIT_MODIFIERS,
  computeUnemployedExpansionOrder,
  getStaggeredAiOffsetHours,
  type CommanderActionItem,
  type CommanderActionType,
  type CommanderTrait,
  type NationIntelEntry,
  type PeaceProposal,
  type PeaceTerms,
  type SquadOrderType,
  type SquadState,
  type SquadUntilCondition,
  type TokenUsageStats,
  type TruceState,
  type WarCondition,
  type WarState,
} from './commanderAi';
import { assignTerritories, findEnemyCapitalOrigins, generateMap, generateMapV1, getTileIndex, inBounds } from './mapGen';
import { computeWallRingForPlan, extendTownPlanFromOffice, generateTownPlan } from './townPlanner';
import { hashSeedString, randomSeedString } from './noise';
import {
  areBuildingsRoadConnected,
  canReturnFromDrop,
  canStepBetween,
  computeFallDamage,
  consumePathfindingStats,
  findPathWorld,
  isTilePassable,
  markLandIslandsDirty,
  resetPathfindingCaches,
  smoothPathWithSpline,
  type PathNode,
} from './pathfinding';
import {
  saveAutoSave,
  type SavedBuilding,
  type SavedCitizen,
  type SavedGameData,
  type SavedTileDelta,
} from './saveDb';
import {
  createEmptyCheatValues,
  DEFAULT_CHEAT_FLAGS,
  exportCheatConfigJson,
  parseCheatConfigJson,
  resolveCheatParam,
  type CheatFlags,
  type CheatNumericKey,
  type CheatScope,
  type CheatStateSnapshot,
  type CheatToolKind,
  type CheatValuesByScope,
} from './cheatConfig';
import {
  findAttackRouteToBuilding,
  findNearestForestSpot,
  isForestWorldPos,
  listCandidateBuildSites,
} from './spec9Helpers';
import { createTerrainVisuals, type TerrainVisuals } from './terrainMesh';
import { initTouchGestureManager, type TouchGestureManager } from './touchGestures';
import type {
  AiCallHistoryEntry,
  AiCallReason,
  AiCallResultStatus,
  AiNationPlan,
  AiPersonality,
  AiPlannedAction,
  BattleSnapshot,
  BuildingInstance,
  BuildingStatusLine,
  BuildingUpgradeDeltaSnapshot,
  CitizenSnapshot,
  DailyResourceNetEntry,
  EnemyActionLogEntry,
  FishingBoatState,
  FloatingLabel,
  GameSnapshot,
  GroundTileInfoSnapshot,
  ImmigrantQueueItem,
  InvasionTargetItem,
  MapData,
  NationState,
  PerfCategoryKey,
  PerfCategoryStat,
  PlacementValidation,
  RenderDebugOptions,
  RescueLogEntry,
  ResourceBreakdown,
  RoadBatchSummary,
  SelectedBuildingSnapshot,
  SelectedRockSnapshot,
  TileData,
  TrainingItem,
  WarChronicleEntry,
} from './types';
import {
  buildScaffolding,
  buildVoxelBuilding,
  createFishingBoatMesh,
  createSharedVoxelMaterials,
  disposeGroupGeometries,
  updateGateDoorVisual,
  type SharedVoxelMaterials,
} from './voxelModels';
import {
  createHumanRig,
  HEAD_MAX_YAW_RAD,
  setSharedHumanAtmosphereTint,
  setSkipRigMotionUpdate,
  type HumanMotion,
  type HumanRig,
} from './humanRig';

const _vec3A = new THREE.Vector3();
const _vec3B = new THREE.Vector3();

const TERRAIN_BIOME_LIST: BiomeType[] = [
  'water',
  'swamp',
  'plains',
  'sand',
  'forest',
  'mountain',
  'snow',
];
const TERRAIN_WATER_KIND_LIST: WaterKind[] = ['none', 'sea', 'river'];

function bytesToBase64(bytes: Uint8Array): string {
  let bin = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    bin += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(bin);
}

function base64ToBytes(b64: string): Uint8Array {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) {
    out[i] = bin.charCodeAt(i);
  }
  return out;
}

function biomeToSurface(biome: BiomeType): SurfaceType {
  if (biome === 'water') return 'water';
  if (biome === 'swamp') return 'swamp';
  if (biome === 'sand') return 'sand';
  if (biome === 'forest') return 'forest';
  if (biome === 'mountain') return 'rock';
  if (biome === 'snow') return 'snow';
  return 'plains';
}

function encodeTerrainForSave(map: MapData): NonNullable<SavedGameData['savedTerrain']> {
  const n = map.tiles.length;
  const heights = new Uint8Array(n);
  const waterHeights = new Uint16Array(n);
  const biomes = new Uint8Array(n);
  const flags = new Uint8Array(n);
  const slopes = new Uint8Array(n);
  for (let i = 0; i < n; i++) {
    const t = map.tiles[i];
    heights[i] = Math.min(255, Math.max(0, Math.round(t.height * 2)));
    waterHeights[i] = Math.min(65535, Math.max(0, Math.round(t.waterHeight * 100)));
    const bIdx = TERRAIN_BIOME_LIST.indexOf(t.biome);
    biomes[i] = bIdx >= 0 ? bIdx : 2;
    const wkIdx = TERRAIN_WATER_KIND_LIST.indexOf(t.waterKind ?? 'none');
    flags[i] = (t.isRiver ? 1 : 0) | (t.buildable ? 2 : 0) | ((wkIdx >= 0 ? wkIdx : 0) << 2);
    slopes[i] = Math.min(255, Math.max(0, Math.round(t.slope * 2)));
  }
  return {
    size: map.size,
    heights: bytesToBase64(heights),
    waterHeights: bytesToBase64(new Uint8Array(waterHeights.buffer)),
    biomes: bytesToBase64(biomes),
    flags: bytesToBase64(flags),
    slopes: bytesToBase64(slopes),
  };
}

function decodeTerrainFromSave(
  st: NonNullable<SavedGameData['savedTerrain']>,
  seedStr: string
): MapData {
  const size = st.size;
  const total = size * size;
  const heights = base64ToBytes(st.heights);
  const whBytes = base64ToBytes(st.waterHeights);
  const waterHeights = new Uint16Array(whBytes.buffer, whBytes.byteOffset, Math.floor(whBytes.byteLength / 2));
  const biomes = base64ToBytes(st.biomes);
  const flags = base64ToBytes(st.flags);
  const slopes = base64ToBytes(st.slopes);
  const biomeCounts: Record<BiomeType, number> = {
    water: 0,
    swamp: 0,
    plains: 0,
    sand: 0,
    forest: 0,
    mountain: 0,
    snow: 0,
  };
  const tiles: TileData[] = new Array(total);
  for (let i = 0; i < total; i++) {
    const x = i % size;
    const z = (i - x) / size;
    const biome = TERRAIN_BIOME_LIST[biomes[i]] ?? 'plains';
    biomeCounts[biome]++;
    const fl = flags[i] ?? 0;
    const isRiver = (fl & 1) !== 0;
    const buildable = (fl & 2) !== 0;
    const wkIdx = (fl >> 2) & 3;
    const waterKind = TERRAIN_WATER_KIND_LIST[wkIdx] ?? (isRiver ? 'river' : biome === 'water' ? 'sea' : 'none');
    tiles[i] = {
      x,
      z,
      height: (heights[i] ?? 0) * 0.5,
      waterHeight: (waterHeights[i] ?? 0) / 100,
      riverFlow: isRiver ? 1 : 0,
      slope: (slopes[i] ?? 0) * 0.5,
      buildable,
      biome,
      surface: biomeToSurface(biome),
      isRiver,
      waterKind,
      isFord: false,
      moisture: isRiver || biome === 'swamp' ? 1 : biome === 'forest' ? 0.7 : 0.4,
      buildingId: null,
      nationId: -1,
      hasDecor: false,
      road: 'none',
      roadNationId: -1,
      development: 0,
      resourceAmount: 0,
    };
  }
  return {
    size,
    seed: seedStr,
    numericSeed: hashSeedString(seedStr),
    tiles,
    rivers: [],
    biomeCounts,
    capitalSpots: [],
  };
}
const _raycaster = new THREE.Raycaster();
const _mouseNdc = new THREE.Vector2();
const _colorTmp = new THREE.Color();
const _skyTargetColor = new THREE.Color();
const _sunColorTmp = new THREE.Color();
const _groundColorTmp = new THREE.Color();

const CITIZEN_NAMES = [
  '太郎', 'お春', '次郎', 'お夏', '三郎', 'お秋', '源太', 'お冬', '松吉', '千代',
  '彦六', '菊', '助六', '梅', '文太', '竹', '平八', '亀吉', '甚五郎', '茂助',
  '清吉', '与一', '弥助', 'お幸', '勘太', '小雪', '佐助', 'お静', '藤吉', 'お凛',
];

const RESOURCE_LABELS: Record<ResourceKey, string> = {
  gold: 'ゴールド',
  food: '食糧',
  wood: '木',
  stone: '石',
};

function formatRemaining(hours: number): string {
  const totalMin = Math.max(0, Math.ceil(hours * 60));
  const h = Math.floor(totalMin / 60);
  const m = totalMin % 60;
  return `${h}:${String(m).padStart(2, '0')}`;
}

function normalizeAngle(rad: number): number {
  let a = rad;
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

type WorkPhase = 'idle' | 'to_site' | 'working' | 'returning';

interface TradeCaravanActor {
  id: string;
  fromNationId: number;
  toNationId: number;
  rig: HumanRig;
  x: number;
  y: number;
  z: number;
  rotY: number;
  phase: number;
  path: PathNode[];
  pathIndex: number;
  returning: boolean;
  destWx: number;
  destWz: number;
  homeWx: number;
  homeWz: number;
  goodsResource: ResourceKey;
  goodsAmount: number;
  goldValue: number;
  stalledHours: number;
}

interface CitizenActor {
  id: string;
  name: string;
  nationId: number;
  rig: HumanRig;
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
  // 経路探索（A* + 20分ごと再判定）
  routeGoalX: number;
  routeGoalZ: number;
  routeGoalValid: boolean;
  routePath: PathNode[];
  routeIndex: number;
  routeRecheckHours: number;
  routeUnreachable: boolean;
  routeUnreachableReason: string | null;
  routeAllowIdsKey: string;
  activeMoveGoalX: number;
  activeMoveGoalZ: number;
  activeMoveSimClock: number;
  routeBestRemainingDist: number;
  routeStallHours: number;
  movedLastStep: boolean;
  // ver.0.31：住民ごとの経路記憶（障害物出現・領土変更時のみ再計算）
  routeMemory: Map<
    string,
    { path: PathNode[]; roadVersion: number; territoryVersion: number }
  >;
  // 荷運び用（積み下ろし：1個につき1分）
  carryingResource: ResourceKey | null;
  carryingAmount: number;
  carrySourceId: string | null;
  carryDestId: string | null;
  carrierPhase: 'idle' | 'to_src' | 'loading' | 'to_dest' | 'unloading';
  carrierWorkTimerHours: number;
  carrierWorkTotalHours: number;
  carrierPendingAmount: number;
  // 現地作業（農場・伐採所・石切場）
  workPhase: WorkPhase;
  workProgressHours: number;
  workTargetId: number | null; // 予約した木・岩ID
  workTargetX: number;
  workTargetZ: number;
  workCarryResource: ResourceKey | null;
  workCarryAmount: number;
  // 戦闘・侵略・召集用
  isDeployed: boolean;
  attackCooldownSec: number;
  attackAnimTimer: number;
  rallyTimerHours: number;
  rallyBarrackId: string | null;
  rallySpotX: number;
  rallySpotZ: number;
  patrolTimer: number;
  stuckTimer: number;
  stuckAnchorX: number;
  stuckAnchorZ: number;
  stuckElapsedHours: number;
  stuckRetryCount: number;
  avoidSign: number;
  // 決戦・個別AI用（仕様書7）
  battleRole: 'none' | 'attacker' | 'defender';
  combatTargetId: string | null;
  // 仕様書9：部隊・略奪・偵察
  squadId: string | null;
  plunderAmount: number;
  plunderResource: ResourceKey | null;
  isScouting: boolean;
  scoutTargetNationId: number | null;
  scoutTimerHours: number;
  // 仕様書11：視界・発見（白い枠）・最後に見た敵位置
  spottedTimerHours: number;
  spotterTimerHours: number;
  lastSeenEnemyX: number;
  lastSeenEnemyZ: number;
  hasLastSeenEnemy: boolean;
  headSweepPhase: number;
  spotFrameMesh: THREE.LineSegments | null;
  // 仕様書12：満腹度・携行食糧・市場購入・商人屋台
  fullness: number; // 0..100
  carriedFood: number; // 0..10
  buyMarketId: string | null;
  buyStallIndex: number;
  buyTimerHours: number;
  merchantStallIndex: number;
  // Ver.0.20 個別兵士命令
  manualOrder: 'move' | 'hold' | null;
  manualTargetX: number;
  manualTargetZ: number;
  manualTargetId: string | null;
  // Ver.0.26 見張り台駐留・転職クールダウン・搬入区分
  stationedTowerId: string | null;
  stationedTowerSlot: number;
  lastJobChangeHour: number;
  carryFromProducer?: boolean;
  xp: number;
  veteranRank: 0 | 1 | 2 | 3;
  kills: number;
}

interface ActiveBattleState {
  attackerNationId: number;
  defenderNationId: number;
  phase: 'forming' | 'engaging';
  attackerFormation: FormationType;
  defenderFormation: FormationType;
  centerWx: number;
  centerWz: number;
  fwdX: number;
  fwdZ: number;
  standoffHours: number;
  attackerReady: boolean;
  defenderReady: boolean;
  attackerSlots: Map<string, { wx: number; wz: number; faceAngle: number }>;
  defenderSlots: Map<string, { wx: number; wz: number; faceAngle: number }>;
}

interface ProjectileFx {
  mesh: THREE.Mesh;
  startX: number;
  startY: number;
  startZ: number;
  endX: number;
  endY: number;
  endZ: number;
  t: number;
  duration: number;
}

interface SlashFx {
  mesh: THREE.Mesh;
  t: number;
  duration: number;
}

export class GameEngine {
  private container: HTMLElement;
  private onSnapshot: (snap: GameSnapshot) => void;
  private onLabelsFrame?: (labels: FloatingLabel[]) => void;

  private renderer: THREE.WebGLRenderer | null = null;
  private isSoftwareGl: boolean;
  private readonly isHeadless: boolean;
  private scene: THREE.Scene;
  private camera: THREE.OrthographicCamera;
  private pmrem: THREE.PMREMGenerator | null = null;

  private sunLight: THREE.DirectionalLight;
  private hemiLight: THREE.HemisphereLight;
  private rimLight: THREE.DirectionalLight;
  private sharedMats: SharedVoxelMaterials;

  private worldGroup = new THREE.Group();
  private buildingGroup = new THREE.Group();
  private actorGroup = new THREE.Group();
  private fxGroup = new THREE.Group();
  private previewGroup = new THREE.Group();
  private roadPreviewGroup = new THREE.Group();
  private inspectionGroup = new THREE.Group();
  private inspectionOverlayVisible = false;
  private inspectionRebuildTimer = 0;
  private isNewGameGuidePending = false;

  private terrainVisuals: TerrainVisuals | null = null;
  private buildingMeshes = new Map<string, THREE.Group>();
  private boatMeshes = new Map<string, THREE.Group>();
  private ballistaProjectiles: Array<{
    mesh: THREE.Mesh;
    targetId: string;
    targetNationId: number;
    wx: number;
    wy: number;
    wz: number;
    damage: number;
    speed: number;
    ageSec: number;
  }> = [];
  private fallReturnCache = new Map<number, boolean>();
  private fallReturnCacheFrame = 0;
  private buildingByIdMap = new Map<string, BuildingInstance>();
  private popAnimations = new Map<string, number>();
  private citizens: CitizenActor[] = [];
  private rescueLogs: RescueLogEntry[] = [];
  private rescueLogSeq = 1;
  private stuckRelocateCount = 0;
  private periodicRescueTimerHours = 0;
  private aiCallHistory: AiCallHistoryEntry[] = [];
  private aiCallSeq = 1;
  private lastAiPlanDay = -99;
  private aiCallInFlight = false;
  private lastAiPlayerSoldiersSnapshot = 0;
  private recentWorldEvents: string[] = [];
  // 仕様書9：戦争・停戦・講和・部隊・戦記・戦争更新
  private wars: WarState[] = [];
  private truces: TruceState[] = [];
  private peaceProposals: PeaceProposal[] = [];
  private diplomaticRelations = new Map<string, DiplomaticRelation>();
  private nationSpecialties = new Map<number, NationSpecialtyProfile>();
  private tradeCaravans: TradeCaravanActor[] = [];
  private caravanSeq = 1;
  private caravanSpawnAccumHours = 0;
  private activeWorldEvent: WorldEventDispatch | null = null;
  private worldEventSeq = 1;
  private nextWorldEventHour = 36;
  private lastDiplomaticDailyDay = -1;
  private domesticMarketGoldAccum = 0;
  private squads: SquadState[] = [];
  private chronicle: WarChronicleEntry[] = [];
  private warUpdateInFlight = false;
  private lastWarUpdateRealMs = 0;
  private pendingWarEvents: string[] = [];
  private fieldJudgmentAccumHours = 0;
  private intelUpdateAccumHours = 0;
  private squadSeq = 1;
  private warSeq = 1;
  private peaceSeq = 1;
  private chronicleSeq = 1;
  private lastWarFoodZeroNotified = new Set<number>();
  private projectiles: ProjectileFx[] = [];
  private slashes: SlashFx[] = [];
  private citizenSeq = 1;
  private selectedCitizenId: string | null = null;
  private selectedBuildingId: string | null = null;
  private selectedRockId: number | null = null;
  private selectedGroundTile: { tx: number; tz: number } | null = null;
  private enemyActionLogs: EnemyActionLogEntry[] = [];
  private enemyActionLogSeq = 1;
  private visionTimeMsAcc = 0;
  private renderTimeMsAcc = 0;
  private enemySearchMsAcc = 0;
  private collisionMsAcc = 0;
  private fxMsAcc = 0;
  private lastVisionMs = 0;
  private lastEnemySearchMs = 0;
  private lastCollisionMs = 0;
  private lastFxMs = 0;
  private lastPathMs = 0;
  private lastPathCount = 0;
  private lastComputeMs = 0;
  private maxComputeMs = 0;
  private lastUiUpdateMs = 0;
  private currentFps = 60;
  private lastSubstepsFrame = 0;
  private maxSubstepsFrame = 0;
  private substepsWindowCount = 0;
  private substepsPerSec = 0;
  private perfWindowStartMs = performance.now();
  private readonly perfLabels: Record<PerfCategoryKey, string> = {
    jobSelect: '仕事・行き先選択',
    treeReach: '到達できる木・岩',
    carrierAssign: '荷運び割当・搬入',
    marketHunger: '市場と食事',
    aiNations: '他国の判断',
    development: '資材短縮・食糧消費',
    inspection: '調査表示の更新',
    vision: '視界判定',
    pathfinding: '経路探索',
    enemySearch: '索敵',
    collision: '衝突回避',
    fx: '演出FX',
  };
  private readonly perfOrder: PerfCategoryKey[] = [
    'carrierAssign',
    'treeReach',
    'jobSelect',
    'marketHunger',
    'aiNations',
    'development',
    'inspection',
    'pathfinding',
    'vision',
    'enemySearch',
    'collision',
    'fx',
  ];
  private perfFrameMs: Record<PerfCategoryKey, number> = {
    jobSelect: 0,
    treeReach: 0,
    carrierAssign: 0,
    marketHunger: 0,
    aiNations: 0,
    development: 0,
    inspection: 0,
    vision: 0,
    pathfinding: 0,
    enemySearch: 0,
    collision: 0,
    fx: 0,
  };
  private perfLastMs: Record<PerfCategoryKey, number> = { ...this.perfFrameMs };
  private perfWindowCalls: Record<PerfCategoryKey, number> = { ...this.perfFrameMs };
  private perfCallsPerSec: Record<PerfCategoryKey, number> = { ...this.perfFrameMs };
  private perfMaxMs: Record<PerfCategoryKey, number> = { ...this.perfFrameMs };
  private renderDebugOptions: RenderDebugOptions = {
    shadows: true,
    lowRes: false,
    waterFx: true,
    terrain: true,
  };

  // 仕様書15：軍事軽量化（部隊共有経路・経路探索上限・兵士空間グリッド・エフェクトプール）
  private soldierGrid = new Map<number, CitizenActor[]>();
  private soldierGridPool: CitizenActor[][] = [];
  private squadPathCache = new Map<string, { goalKey: string; path: PathNode[]; createdAtHours: number }>();
  private roadNetworkVersion = 1;
  private territoryVersion = 1;
  private relocatingBuildingId: string | null = null;
  private roadConnCache = new Map<string, boolean>();
  private cachedExtMask: Uint8Array | null = null;
  private cachedExtMaskVer = -1;
  private cachedGateSpots = new Map<string, Array<{ wx: number; wz: number }>>();
  private cachedHubRectsVer = -1;
  private cachedHubRectsByNation = new Map<number, Array<{ minX: number; maxX: number; minZ: number; maxZ: number }>>();
  private stepStaffedMerchantsByMarket = new Map<string, CitizenActor[]>();
  private stepCarrierBldsByNation = new Map<
    number,
    {
      myCompleted: BuildingInstance[];
      storageBlds: BuildingInstance[];
      needMarketBlds: BuildingInstance[];
      needWoodYardBlds: BuildingInstance[];
      needStoneYardBlds: BuildingInstance[];
    }
  >();
  private pathCallsThisFrame = 0;
  private pathMsThisFrame = 0;
  private readonly MAX_PATHS_PER_FRAME = 6;
  private readonly MAX_PATH_MS_PER_FRAME = 2.2;
  // ver.0.34：Cities: Skylines風の施設間・通勤ルート共有キャッシュ＆荷運び集計マップ
  private sharedCommuteCache = new Map<
    string,
    {
      path: PathNode[];
      minTx: number;
      minTz: number;
      maxTx: number;
      maxTz: number;
      roadVersion: number;
      territoryVersion: number;
    }
  >();
  private stepCarrierAssignedBySrcId = new Map<string, number>();
  private stepCarrierResCountsByNation = new Map<number, Record<ResourceKey, number>>();
  private carrierIdleUntilHourMap = new Map<string, number>();
  private visionRealAccumSec = 0;
  private visionSweepDueThisFrame = false;
  private readonly SOLDIER_GRID_CELL = 8;
  private lodFrameCounter = 0;
  private achievementBanner: { id: number; title: string; subtitle: string; accent: string } | null = null;
  private achievementBannerTimerSec = 0;
  private achievementSeq = 1;
  private soldierSearchCooldownMap = new Map<string, { cooldownSec: number; targetId: string | null }>();
  private readonly MAX_ARROWS = 64;
  private readonly MAX_SLASHES = 48;
  private arrowPool: THREE.Mesh[] = [];
  private slashPool: THREE.Mesh[] = [];

  // 仕様書15：オートセーブ
  private autosaveIntervalHours = 24;
  private lastAutosaveGameHours = 0;
  private autosaving = false;

  // ver.0.33〜0.34：時代政策・即時ブースト・ワールド演出ポップアップ
  private eraPolicies: Record<number, Record<number, string>> = {};
  private pendingPolicyChoiceEra: EraIndex | null = null;
  private boostCooldownHours = 0;
  private civStats = {
    upgradesDone: 0,
    buildingsBuilt: 0,
    researchDone: 0,
    enemiesDefeated: 0,
    resourcesPlundered: 0,
  };
  private roadBuiltCount = 0;
  private nextActionCycleIdx = 0;
  private worldPopups: Array<{
    id: string;
    wx: number;
    wy: number;
    wz: number;
    text: string;
    color: string;
    kind: NonNullable<FloatingLabel['worldPopupKind']>;
    ageSec: number;
    ttlSec: number;
  }> = [];
  private worldPopupSeq = 1;

  // 仕様書15：製作者チート（きのこの山最高）
  private cheatActive = false;
  private cheatValues: CheatValuesByScope = createEmptyCheatValues();
  private cheatFlags: CheatFlags = { ...DEFAULT_CHEAT_FLAGS };
  private cheatTool: CheatToolKind = 'none';
  private cheatSpawnNationId = 0;
  private cheatSpawnWeapon: WeaponType = 'spear';

  private recordPerfSample(key: PerfCategoryKey, ms: number, calls = 1): void {
    this.perfFrameMs[key] += ms;
    this.perfWindowCalls[key] += calls;
    if (ms > this.perfMaxMs[key]) {
      this.perfMaxMs[key] = ms;
    }
  }

  private measurePerf<T>(key: PerfCategoryKey, fn: () => T): T {
    const t0 = performance.now();
    const res = fn();
    this.recordPerfSample(key, performance.now() - t0, 1);
    return res;
  }

  public resetPerfPeaks(): void {
    this.maxComputeMs = 0;
    this.maxSubstepsFrame = 0;
    for (const k of this.perfOrder) {
      this.perfMaxMs[k] = 0;
    }
    this.snapshotDirty = true;
    this.emitSnapshot(true);
  }

  private measureVision<T>(fn: () => T): T {
    const t0 = performance.now();
    const res = fn();
    const elapsed = performance.now() - t0;
    this.visionTimeMsAcc += elapsed;
    this.recordPerfSample('vision', elapsed, 1);
    return res;
  }

  private numCheat(key: CheatNumericKey, fallback: number, nationId = 0): number {
    if (!this.cheatActive) return fallback;
    return resolveCheatParam(this.cheatValues, key, fallback, nationId);
  }
  private overlayPauseDepth = 0;
  private preOverlaySpeedIndex = 1;
  private freeCapitalUsedPlayer = false;
  private freeLumberUsedPlayer = false;
  private freeWoodYardUsedPlayer = false;
  private freeStoneYardUsedPlayer = false;
  private swapQE = false;
  private playerAutoBuildAccum = 0;
  private visionCheckAccumSec = 0;
  private titleAnimTimeSec = 0;
  private prefersReducedMotion =
    typeof window !== 'undefined' &&
    Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);
  private visionConeMesh: THREE.Mesh | null = null;
  private spotFrameGeo = new THREE.EdgesGeometry(new THREE.BoxGeometry(0.68, 1.38, 0.68));
  private spotFrameMat = new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.95 });
  private selectionRing: THREE.Mesh;
  private buildingSelRing: THREE.LineLoop;
  private selectedRangeRing: THREE.LineLoop;

  private previewMesh: THREE.Group | null = null;
  private previewMat: THREE.MeshStandardMaterial | null = null;
  private previewType: BuildingType | null = null;
  private previewRing: THREE.LineLoop | null = null;
  private previewArrow: THREE.Group | null = null;
  private previewArrowMat: THREE.MeshBasicMaterial | null = null;
  private territoryPreviewRing: THREE.LineLoop | null = null;
  private radiusPreviewRing: THREE.LineLoop | null = null;

  // 仕様書8パフォーマンス最適化：作業用再利用バッファ＆描画キャッシュ
  private separationCells = new Map<number, number[]>();
  private separationPool: number[][] = [];
  private activeCitizenSet = new Set<CitizenActor>();
  private scratchCitizens: CitizenActor[] = [];
  private scratchSoldiers: CitizenActor[] = [];
  private scratchCapByNation = new Map<number, BuildingInstance>();
  private lastLitHour = -999;
  private lastLitSeason = '';
  private lastLitCamX = NaN;
  private lastLitCamZ = NaN;
  private labelsDirty = true;
  private lastLabelCamX = NaN;
  private lastLabelCamZ = NaN;
  private lastLabelAzimuth = NaN;
  private lastLabelFrustum = NaN;

  // 道・橋ドラッグ連続仮置き状態
  private isRoadDragging = false;
  private roadBatch = new Map<string, { tx: number; tz: number; valid: boolean; reason: string | null; y: number }>();

  // FX共有ジオメトリ・マテリアル
  private arrowGeo = new THREE.BoxGeometry(0.04, 0.04, 0.34);
  private arrowMat = new THREE.MeshBasicMaterial({ color: 0xfef3c7 });
  private slashGeo = new THREE.RingGeometry(0.28, 0.56, 12, 1, -Math.PI * 0.35, Math.PI * 0.7);
  private slashMat = new THREE.MeshBasicMaterial({
    color: 0xffd166,
    side: THREE.DoubleSide,
    transparent: true,
    opacity: 0.85,
    depthWrite: false,
  });
  private roadTilePreviewGeo = new THREE.BoxGeometry(0.94, 0.14, 0.94);

  // カメラ状態（初期角度は常に固定）
  private camTarget = new THREE.Vector3(0, 2, 0);
  private camTargetDesired = new THREE.Vector3(0, 2, 0);
  private azimuth: number = GAME_CONFIG.camera.initialAzimuth;
  private azimuthDesired: number = GAME_CONFIG.camera.initialAzimuth;
  private frustumSize: number = GAME_CONFIG.camera.initialFrustumSize;
  private frustumDesired: number = GAME_CONFIG.camera.initialFrustumSize;

  // 入力状態
  private keys = new Set<string>();
  private isRightDragging = false;
  private rightDownPos = { x: 0, y: 0 };
  private rightLastPos = { x: 0, y: 0 };
  private rightDragged = false;
  private lastPointerClient = { x: -1, y: -1 };
  private lastRaycastMs = 0;
  private touchManager: TouchGestureManager | null = null;

  // ゲーム状態
  private screen: 'title' | 'playing' = 'title';
  private victory = false;
  private defeat = false;
  private map: MapData | null = null;
  private nations: NationState[] = [];
  private buildings: BuildingInstance[] = [];
  private buildingSeq = 1;
  private trainingSeq = 1;

  private totalGameHours: number = GAME_CONFIG.time.initialHour;
  private realSecondsPerGameHour: number = GAME_CONFIG.time.realSecondsPerGameHourAt1x;
  private speedIndex = 0;
  private lastNonZeroSpeedIndex = 1;
  private simAccumulator = 0;

  private resources: ResourceAmount = { ...GAME_CONFIG.economy.initialResources };
  private immigrantQueue: ImmigrantQueueItem[] = [];
  private trainingQueue: TrainingItem[] = [];
  private weaponResearch: import('./types').WeaponResearchState = {
    levels: { sword: 0, spear: 0, bow: 0 },
    queue: [],
  };
  /** ver.0.30：研究完了アイコンを鍛冶屋頭上に残す未閲覧キュー */
  private pendingResearchReveal: Array<{ weapon: WeaponType; level: number }> = [];
  /** ver.0.30：鍛冶屋を開いたときに中央へ表示する研究完了モーダル */
  private researchRevealModal: { weapon: WeaponType; level: number } | null = null;
  private lastMealSlotKey = '';

  // 建設モード
  private activeBuildType: BuildingType | null = null;
  private buildRotation = 0; // 0, 1, 2, 3 (×90°)
  private hoverPlacement: PlacementValidation | null = null;
  private lockedPlacement: PlacementValidation | null = null;

  // 侵略・決戦モード（仕様書7 / Ver.0.20 行軍様式・個別命令）
  private invasionPlanningMode = false;
  private invasionActive = false;
  private invasionTargetIds: string[] = [];
  private invasionDeployCount = 1;
  private attackFormation: FormationType = 'line';
  private defenseFormation: FormationType = 'line';
  private attackMarchStyle: MarchStyle = 'vanguard_screen';
  private defenseMarchStyle: MarchStyle = 'defense_line';
  private soldierMoveCommandMode = false;
  private manualTargetRing: THREE.Mesh;
  private unreachableWorkTargets = new Map<string, Map<number, number>>();
  private dayStartResources: ResourceAmount = { ...GAME_CONFIG.economy.initialResources };
  private dayConstructionSpent: ResourceAmount = { gold: 0, food: 0, wood: 0, stone: 0 };
  private lastCompletedDayIndex = 0;
  private dailyResourceNetHistory: DailyResourceNetEntry[] = [];
  private lastTacticalLogHours = new Map<number, number>();
  private activeBattle: ActiveBattleState | null = null;

  private lastSeason = '春';
  private statusToast: { message: string; kind: 'info' | 'success' | 'error'; id: number } | null = null;
  private toastTimer = 0;
  private toastSeq = 1;

  // 仕様書12：1点同時1人予約管理 & 市場購入ポップアップ
  private pointOccupancy = new Map<string, { actorId: string; lastSeenSec: number }>();
  private pointQueueLists = new Map<string, string[]>();
  private simClockSec = 0;
  private marketSalePopups: Array<{
    id: string;
    wx: number;
    wy: number;
    wz: number;
    text: string;
    ageSec: number;
    durationSec: number;
    isProfit: boolean;
  }> = [];
  private marketSaleSeq = 1;

  private frameId = 0;
  private isDisposed = false;
  private lastTimeMs = performance.now();
  private elapsedSec = 0;
  private lastSnapshotEmit = 0;
  private snapshotDirty = true;
  private ambientSampleTimer = 0;
  private cachedAmbientSpatial = { birds: 0, river: 0, waves: 0 };
  private lastBuildProgressSoundMs = 0;
  private lastWorkerHarvestSoundMs = 0;

  // イベントハンドラ参照
  private boundResize: () => void;
  private boundKeyDown: (e: KeyboardEvent) => void;
  private boundKeyUp: (e: KeyboardEvent) => void;
  private boundPointerDown: (e: PointerEvent) => void;
  private boundPointerMove: (e: PointerEvent) => void;
  private boundPointerUp: (e: PointerEvent) => void;
  private boundWheel: (e: WheelEvent) => void;
  private boundContextMenu: (e: MouseEvent) => void;

  constructor(
    container: HTMLElement,
    onSnapshot: (snap: GameSnapshot) => void,
    onLabelsFrame?: (labels: FloatingLabel[]) => void,
    options?: { headless?: boolean }
  ) {
    this.container = container;
    this.onSnapshot = onSnapshot;
    this.onLabelsFrame = onLabelsFrame;
    this.isHeadless = Boolean(options?.headless);

    this.isSoftwareGl = this.isHeadless
      ? true
      : (() => {
          try {
            const gl = document.createElement('canvas').getContext('webgl2');
            if (!gl) return true;
            const ext = gl.getExtension('WEBGL_debug_renderer_info');
            const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
            const gpu = String(gl.getParameter(param));
            gl.getExtension('WEBGL_lose_context')?.loseContext();
            return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
          } catch {
            return true;
          }
        })();

    if (!this.isHeadless) {
      const renderer = new THREE.WebGLRenderer({
        antialias: !this.isSoftwareGl,
        powerPreference: 'high-performance',
      });
      renderer.outputColorSpace = THREE.SRGBColorSpace;
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 1.0;
      renderer.setPixelRatio(this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 1.5));
      renderer.shadowMap.enabled = !this.isSoftwareGl;
      renderer.shadowMap.type = THREE.PCFShadowMap;
      renderer.setSize(
        container.clientWidth || window.innerWidth,
        container.clientHeight || window.innerHeight
      );
      container.appendChild(renderer.domElement);
      renderer.domElement.addEventListener('webglcontextlost', (e) => e.preventDefault());
      this.renderer = renderer;
    }

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0xaecae0);
    this.scene.fog = new THREE.FogExp2(0xaecae0, 0.0036);

    if (this.renderer) {
      this.pmrem = new THREE.PMREMGenerator(this.renderer);
      this.scene.environment = this.pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    }

    const aspect = this.isHeadless
      ? 16 / 9
      : (container.clientWidth || window.innerWidth) /
        (container.clientHeight || window.innerHeight);
    this.camera = new THREE.OrthographicCamera(
      (-this.frustumSize * aspect) / 2,
      (this.frustumSize * aspect) / 2,
      this.frustumSize / 2,
      -this.frustumSize / 2,
      1,
      450
    );

    this.hemiLight = new THREE.HemisphereLight(0xcbe6ff, 0x4b4634, 0.50);
    this.scene.add(this.hemiLight);

    this.sunLight = new THREE.DirectionalLight(0xfff0cc, 2.25);
    this.sunLight.position.set(55, 85, 45);
    this.sunLight.castShadow = !this.isSoftwareGl;
    this.sunLight.shadow.mapSize.width = 1024;
    this.sunLight.shadow.mapSize.height = 1024;
    const sd = 44;
    this.sunLight.shadow.camera.left = -sd;
    this.sunLight.shadow.camera.right = sd;
    this.sunLight.shadow.camera.top = sd;
    this.sunLight.shadow.camera.bottom = -sd;
    this.sunLight.shadow.camera.near = 10;
    this.sunLight.shadow.camera.far = 220;
    this.sunLight.shadow.bias = -0.0005;
    this.sunLight.shadow.normalBias = 0.03;
    this.scene.add(this.sunLight);
    this.scene.add(this.sunLight.target);

    this.rimLight = new THREE.DirectionalLight(0x9bc4ee, 0.36);
    this.rimLight.position.set(-60, 45, -55);
    this.scene.add(this.rimLight);

    this.sharedMats = createSharedVoxelMaterials();

    const selRingGeo = new THREE.RingGeometry(0.32, 0.44, 24);
    selRingGeo.rotateX(-Math.PI / 2);
    const selRingMat = new THREE.MeshBasicMaterial({
      color: 0xfacc15,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.9,
      depthWrite: false,
    });
    this.selectionRing = new THREE.Mesh(selRingGeo, selRingMat);
    this.selectionRing.visible = false;
    this.selectionRing.renderOrder = 4;
    this.worldGroup.add(this.selectionRing);

    const manualGeo = new THREE.RingGeometry(0.26, 0.42, 20);
    manualGeo.rotateX(-Math.PI / 2);
    const manualMat = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.9,
      depthWrite: false,
    });
    this.manualTargetRing = new THREE.Mesh(manualGeo, manualMat);
    this.manualTargetRing.visible = false;
    this.manualTargetRing.renderOrder = 4;
    this.worldGroup.add(this.manualTargetRing);

    const bSelGeo = new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(-0.5, 0.16, -0.5),
      new THREE.Vector3(0.5, 0.16, -0.5),
      new THREE.Vector3(0.5, 0.16, 0.5),
      new THREE.Vector3(-0.5, 0.16, 0.5),
    ]);
    this.buildingSelRing = new THREE.LineLoop(
      bSelGeo,
      new THREE.LineBasicMaterial({ color: 0xfacc15 })
    );
    this.buildingSelRing.visible = false;
    this.buildingSelRing.renderOrder = 4;
    this.worldGroup.add(this.buildingSelRing);

    const rangePts: THREE.Vector3[] = [];
    for (let i = 0; i < 48; i++) {
      const a = (i / 48) * Math.PI * 2;
      rangePts.push(new THREE.Vector3(Math.cos(a), 0.2, Math.sin(a)));
    }
    this.selectedRangeRing = new THREE.LineLoop(
      new THREE.BufferGeometry().setFromPoints(rangePts),
      new THREE.LineBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.78 })
    );
    this.selectedRangeRing.visible = false;
    this.selectedRangeRing.renderOrder = 4;
    this.worldGroup.add(this.selectedRangeRing);

    // 仕様書11：選択中の人物の視界コーン表示（壁で遮られる部分が欠ける）
    const coneMat = new THREE.MeshBasicMaterial({
      color: 0xfff4b0,
      transparent: true,
      opacity: 0.24,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    this.visionConeMesh = new THREE.Mesh(new THREE.BufferGeometry(), coneMat);
    this.visionConeMesh.visible = false;
    this.visionConeMesh.renderOrder = 3;
    this.worldGroup.add(this.visionConeMesh);

    this.slashGeo.rotateX(-Math.PI / 2);

    this.scene.add(this.worldGroup);
    this.worldGroup.add(this.buildingGroup);
    this.worldGroup.add(this.actorGroup);
    this.worldGroup.add(this.fxGroup);
    this.worldGroup.add(this.previewGroup);
    this.worldGroup.add(this.roadPreviewGroup);
    this.inspectionGroup.visible = false;
    this.worldGroup.add(this.inspectionGroup);

    try {
      this.swapQE = typeof localStorage !== 'undefined' && localStorage.getItem('flame_spear_swap_qe') === 'true';
    } catch {
      this.swapQE = false;
    }

    this.loadWorld(randomSeedString(), 'title');
    this.azimuth = GAME_CONFIG.camera.initialAzimuth;
    this.azimuthDesired = GAME_CONFIG.camera.initialAzimuth;
    this.frustumSize = GAME_CONFIG.camera.titleFrustumSize;
    this.frustumDesired = GAME_CONFIG.camera.titleFrustumSize;

    if (this.renderer && !this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }

    this.boundResize = this.handleResize.bind(this);
    this.boundKeyDown = this.handleKeyDown.bind(this);
    this.boundKeyUp = this.handleKeyUp.bind(this);
    this.boundPointerDown = this.handlePointerDown.bind(this);
    this.boundPointerMove = this.handlePointerMove.bind(this);
    this.boundPointerUp = this.handlePointerUp.bind(this);
    this.boundWheel = this.handleWheel.bind(this);
    this.boundContextMenu = (e: MouseEvent) => e.preventDefault();

    if (!this.isHeadless && this.renderer) {
      window.addEventListener('resize', this.boundResize);
      window.addEventListener('keydown', this.boundKeyDown);
      window.addEventListener('keyup', this.boundKeyUp);
      const dom = this.renderer.domElement;
      dom.addEventListener('pointerdown', this.boundPointerDown);
      window.addEventListener('pointermove', this.boundPointerMove);
      window.addEventListener('pointerup', this.boundPointerUp);
      dom.addEventListener('wheel', this.boundWheel, { passive: false });
      dom.addEventListener('contextmenu', this.boundContextMenu);

      this.touchManager = initTouchGestureManager(dom, {
        onTap: (clientX, clientY) => {
          gameAudio.unlock();
          if (this.screen !== 'playing') return;
          this.handlePrimaryTap(clientX, clientY);
        },
        onPan: (dx, dy) => {
          gameAudio.unlock();
          const h = this.container.clientHeight || window.innerHeight;
          const worldPerPx = this.frustumSize / h;
          const rightX = Math.cos(this.azimuth);
          const rightZ = -Math.sin(this.azimuth);
          const fwdX = -Math.sin(this.azimuth);
          const fwdZ = -Math.cos(this.azimuth);
          const elevScale = 1 / Math.sin(GAME_CONFIG.camera.elevationAngle);

          this.camTargetDesired.x -= (dx * rightX - dy * fwdX * elevScale) * worldPerPx;
          this.camTargetDesired.z -= (dx * rightZ - dy * fwdZ * elevScale) * worldPerPx;
          if (this.map) {
            const half = this.map.size / 2;
            this.camTargetDesired.x = Math.max(-half, Math.min(half, this.camTargetDesired.x));
            this.camTargetDesired.z = Math.max(-half, Math.min(half, this.camTargetDesired.z));
          }
        },
        onZoom: (factor) => {
          gameAudio.unlock();
          gameAudio.notifyZoomActivity(Math.min(0.72, Math.max(0.28, Math.abs(factor - 1) * 18)));
          this.frustumDesired = THREE.MathUtils.clamp(
            this.frustumDesired * factor,
            GAME_CONFIG.camera.minFrustumSize,
            GAME_CONFIG.camera.maxFrustumSize
          );
        },
        onRotate: (dTheta) => {
          this.azimuthDesired += dTheta;
        },
        isBlocked: () => this.overlayPauseDepth > 0 || this.screen !== 'playing',
      });

      this.updateCameraTransform(1);
      this.emitSnapshot(true);

      this.lastTimeMs = performance.now();
      this.loop();
    }
  }

  // === 外部UI API ===

  public startNewGame(customSeed?: string): void {
    gameAudio.unlock();
    gameAudio.play('ui_confirm', 'GameEngine.startNewGame');
    const seed =
      customSeed && customSeed.trim().length > 0 ? customSeed.trim() : randomSeedString();
    this.isNewGameGuidePending = true;
    this.loadWorld(seed, 'playing');
    // 仕様書5：新しいゲームは常に同じ初期角度
    this.azimuth = GAME_CONFIG.camera.initialAzimuth;
    this.azimuthDesired = GAME_CONFIG.camera.initialAzimuth;
    this.frustumSize = GAME_CONFIG.camera.initialFrustumSize;
    this.frustumDesired = GAME_CONFIG.camera.initialFrustumSize;
    this.updateCameraTransform(1);
    this.showToast(`世界を生成しました（シード：${seed}）。`, 'info');
    this.emitSnapshot(true);
  }

  public dismissOpeningGuide(): void {
    if (!this.isNewGameGuidePending) return;
    this.isNewGameGuidePending = false;
    this.emitSnapshot(true);
  }

  public returnToTitle(): void {
    gameAudio.play('ui_cancel', 'GameEngine.returnToTitle');
    this.isNewGameGuidePending = false;
    this.activeBuildType = null;
    this.buildRotation = 0;
    this.lockedPlacement = null;
    this.hoverPlacement = null;
    this.clearRoadBatch();
    this.invasionPlanningMode = false;
    this.invasionActive = false;
    this.invasionTargetIds = [];
    this.victory = false;
    this.defeat = false;
    this.selectedBuildingId = null;
    this.selectedCitizenId = null;
    this.selectedRockId = null;
    this.selectedGroundTile = null;
    this.clearPreview();
    this.inspectionOverlayVisible = false;
    this.inspectionGroup.visible = false;
    this.clearInspectionOverlay();
    this.terrainVisuals?.setTreesVisible(true);
    this.terrainVisuals?.setGridVisible(false);
    this.screen = 'title';
    this.speedIndex = 0;
    this.overlayPauseDepth = 0;
    this.titleAnimTimeSec = 0;
    this.azimuth = GAME_CONFIG.camera.initialAzimuth;
    this.azimuthDesired = GAME_CONFIG.camera.initialAzimuth;
    this.frustumDesired = GAME_CONFIG.camera.titleFrustumSize;
    this.frustumSize = GAME_CONFIG.camera.titleFrustumSize;
    this.updateCameraTransform(1);
    this.emitSnapshot(true);
  }

  /** 仕様書11：設定やメニューなど画面いっぱいの表示を開いている間は時間を止め、閉じたら元の速さで再開 */
  public setOverlayPaused(active: boolean): void {
    if (this.screen !== 'playing') {
      this.overlayPauseDepth = 0;
      return;
    }
    const wasPaused = this.overlayPauseDepth > 0;
    if (active === wasPaused) return;
    this.touchManager?.reset();
    if (active) {
      this.preOverlaySpeedIndex = this.speedIndex;
      this.overlayPauseDepth = 1;
      if (this.speedIndex > 0) {
        this.speedIndex = 0;
        this.emitSnapshot(true);
      }
    } else {
      this.overlayPauseDepth = 0;
      if (
        this.preOverlaySpeedIndex > 0 &&
        this.hasPlayerCapital() &&
        !this.victory &&
        !this.defeat
      ) {
        this.speedIndex = this.preOverlaySpeedIndex;
        this.emitSnapshot(true);
      }
    }
  }

  public clearSelectedGround(): void {
    if (!this.selectedGroundTile) return;
    this.selectedGroundTile = null;
    this.emitSnapshot(true);
  }

  public clearSelectedRock(): void {
    if (this.selectedRockId === null) return;
    this.selectedRockId = null;
    this.emitSnapshot(true);
  }

  private isOwnerAtWar = (nationId: number): boolean => {
    return this.wars.some((w) => w.nationA === nationId || w.nationB === nationId);
  };

  private inferGoalAndSubGoal(
    action: EnemyActionKind,
    reason: string
  ): { goal: string; subGoal: string } {
    if (action === '侵攻') {
      return { goal: '覇権拡大と敵戦力の撃破', subGoal: '兵力優勢の確認と進軍展開' };
    }
    if (action === '防衛') {
      return { goal: '自国領土と中枢拠点の防衛', subGoal: reason.includes('行軍') || reason.includes('迎撃') ? '敵軍動向への即時陣形対応' : '領内接近敵への迎撃配備' };
    }
    if (action === '撤退') {
      return { goal: '戦力温存と戦線立て直し', subGoal: reason.includes('食糧') ? '補給確保のため撤収' : '損耗抑止・防衛回帰' };
    }
    if (action === '講和') {
      return { goal: '停戦による国力回復', subGoal: '戦後復興と領土安定化' };
    }
    if (reason.includes('農場') || reason.includes('農夫')) {
      return { goal: '食糧自給の確立と安定供給', subGoal: '農地生産力の増強' };
    }
    if (reason.includes('市場') || reason.includes('商人')) {
      return { goal: '住民満腹と税収循環の維持', subGoal: '市場流通網の拡充' };
    }
    if (reason.includes('荷運び')) {
      return { goal: '物流停滞の解消', subGoal: '輸送人手の補充' };
    }
    if (reason.includes('伐採') || reason.includes('木')) {
      return { goal: '建材（木材）の安定確保', subGoal: '林業拠点と木こりの確保' };
    }
    if (reason.includes('倉庫')) {
      return { goal: '貯蔵容量の拡張', subGoal: '倉庫新設による溢れ防止' };
    }
    if (reason.includes('民家') || reason.includes('移住')) {
      return { goal: '国力基盤（人口）の拡大', subGoal: '住居整備と新規移住の推進' };
    }
    if (reason.includes('石') || reason.includes('城壁') || reason.includes('役所')) {
      return { goal: '防衛インフラと領土の強化', subGoal: reason.includes('城壁') ? '城壁防衛線の構築' : '役所による領土・資源圏拡張' };
    }
    if (reason.includes('兵') || reason.includes('訓練') || reason.includes('兵舎')) {
      return { goal: '軍事力の増強と抑止力確保', subGoal: '兵舎整備と均衡ある兵種訓練' };
    }
    return { goal: '国力の安定発展', subGoal: '計画に沿った内政執行' };
  }

  private pushEnemyActionLog(
    nation: NationState,
    action: EnemyActionKind,
    reason: string,
    goal?: string,
    subGoal?: string,
    detail?: string
  ): void {
    const inferred = this.inferGoalAndSubGoal(action, reason);
    const cal = this.getCalendar();
    const dateText = `${cal.year}年${cal.month}月${cal.day}日 ${String(cal.hour).padStart(2, '0')}:00`;
    const dayIdx = Math.floor(this.totalGameHours / 24);
    const dedupKey = `${nation.id}|${action}|${reason}`;
    const existingIdx = this.enemyActionLogs.findIndex(
      (e) =>
        e.dedupKey === dedupKey &&
        dayIdx - (e.lastDayIndex ?? e.dayIndex) <= 10
    );
    if (existingIdx >= 0) {
      const prev = this.enemyActionLogs[existingIdx];
      prev.repeatCount = (prev.repeatCount ?? 1) + 1;
      prev.lastDayIndex = dayIdx;
      prev.dayIndex = dayIdx;
      prev.inGameDateText = dateText;
      if (existingIdx > 0) {
        this.enemyActionLogs.splice(existingIdx, 1);
        this.enemyActionLogs.unshift(prev);
      }
      nation.lastActionText = `${action}: ${reason}`;
      this.snapshotDirty = true;
      return;
    }
    const entry: EnemyActionLogEntry = {
      id: this.enemyActionLogSeq++,
      inGameDateText: dateText,
      dayIndex: dayIdx,
      nationId: nation.id,
      nationName: nation.name,
      nationColor: nation.borderColor,
      personality: nation.rulePersonality ?? '知将',
      action,
      goal: goal ?? inferred.goal,
      subGoal: subGoal ?? inferred.subGoal,
      detail: detail ?? reason,
      reason,
      dedupKey,
      repeatCount: 1,
      firstDayIndex: dayIdx,
      lastDayIndex: dayIdx,
    };
    this.enemyActionLogs.unshift(entry);
    if (this.enemyActionLogs.length > 100) {
      this.enemyActionLogs.length = 100;
    }
    nation.lastActionText = `${action}: ${reason}`;
    this.snapshotDirty = true;
  }

  private shouldNationAcceptPeace(
    nation: NationState,
    otherId: number,
    war: WarState
  ): boolean {
    const dayIndex = Math.floor(this.totalGameHours / 24);
    const warDays = (this.totalGameHours - war.startedAtHours) / 24;
    if (!nation.isPlayer && otherId !== 0 && warDays >= GAME_CONFIG.ai.peaceEnemyEnemyDays) {
      return true;
    }
    const mySoldiers = this.citizens.filter(
      (c) => c.nationId === nation.id && c.job === 'soldier'
    ).length;
    const food = nation.isPlayer ? this.resources.food : (nation.resources?.food ?? 0);
    if (food <= 0) return true;
    if (mySoldiers <= 2 && warDays >= 1) return true;
    const lastDestDay = Math.max(
      nation.lastBuildingDestroyedDay ?? -1,
      this.nations.find((n) => n.id === otherId)?.lastBuildingDestroyedDay ?? -1
    );
    const lastEventDay = lastDestDay >= 0 ? lastDestDay : Math.floor(war.startedAtHours / 24);
    if (dayIndex - lastEventDay >= GAME_CONFIG.ai.peaceNoDestroyDays) {
      return true;
    }
    return false;
  }

  private concludePeace(a: number, b: number, reason: string): void {
    this.wars = this.wars.filter(
      (w) => !((w.nationA === a && w.nationB === b) || (w.nationA === b && w.nationB === a))
    );
    this.peaceProposals = this.peaceProposals.filter(
      (p) => !((p.fromNationId === a && p.toNationId === b) || (p.fromNationId === b && p.toNationId === a))
    );
    const truceDays = GAME_CONFIG.ai.truceAfterPeaceDays;
    this.truces = this.truces.filter(
      (t) => !((t.nationA === a && t.nationB === b) || (t.nationA === b && t.nationB === a))
    );
    this.truces.push({
      nationA: a,
      nationB: b,
      untilHours: this.totalGameHours + truceDays * 24,
    });
    for (const nid of [a, b]) {
      if (nid === 0) {
        this.invasionActive = false;
        this.invasionTargetIds = [];
      } else {
        const nat = this.nations.find((n) => n.id === nid);
        if (nat) {
          nat.invasionActive = false;
          nat.invasionTargetNationId = null;
          nat.invasionTargetIds = [];
          nat.defendingActive = false;
          this.pushEnemyActionLog(nat, '講和', reason);
        }
      }
      if (
        this.activeBattle &&
        ((this.activeBattle.attackerNationId === a && this.activeBattle.defenderNationId === b) ||
          (this.activeBattle.attackerNationId === b && this.activeBattle.defenderNationId === a))
      ) {
        this.clearActiveBattle();
      }
      for (const s of this.squads.filter((sq) => sq.nationId === nid)) {
        s.order = 'retreat';
        const cap = this.buildings.find((bl) => bl.nationId === nid && bl.type === 'capital');
        if (cap) {
          const cc = this.getBuildingWorldCenter(cap);
          s.targetType = 'point';
          s.targetWx = cc.wx;
          s.targetWz = cc.wz;
          s.targetLabel = '帰還（講和）';
        }
      }
      for (const c of this.citizens) {
        if (c.nationId === nid && c.isDeployed) {
          c.isDeployed = false;
          c.status = '警戒中';
          c.destination = '講和帰還';
          this.clearCitizenRoute(c);
        }
      }
    }
    this.invalidateAllCitizenRoutes();
    this.addChronicle('講和', `${reason}（停戦${truceDays}日間）`, '#34d399');
    if (a === 0 || b === 0) {
      gameAudio.play('build_complete', 'GameEngine.concludePeace');
      this.showToast(`${reason}（停戦${truceDays}日間）`, 'success');
    }
    this.snapshotDirty = true;
  }

  /** 仕様書11：プレイヤーが敵国に講和を提案する */
  public proposePeaceToNation(enemyNationId: number): void {
    const enemy = this.nations.find((n) => n.id === enemyNationId && !n.defeated);
    if (!enemy) return;
    const war = findActiveWar(this.wars, 0, enemyNationId);
    if (!war) return;
    if (this.shouldNationAcceptPeace(enemy, 0, war)) {
      this.concludePeace(0, enemyNationId, `${enemy.name}が講和の条件を受け入れました。`);
    } else {
      this.showToast(`${enemy.name}は講和提案を拒否しました。`, 'info');
    }
    this.emitSnapshot(true);
  }

  public toggleInspectionOverlay(): void {
    if (this.screen !== 'playing') return;
    this.inspectionOverlayVisible = !this.inspectionOverlayVisible;
    this.inspectionGroup.visible = this.inspectionOverlayVisible;
    this.terrainVisuals?.setTreesVisible(!this.inspectionOverlayVisible);
    if (this.inspectionOverlayVisible) {
      this.inspectionRebuildTimer = 0;
      this.rebuildInspectionOverlay();
      this.showToast('調査表示をオンにしました（木を非表示化・赤=進入不可 / 水=荷運び道 / 緑=作業地点 / 黄=経路）。', 'info');
    } else {
      this.clearInspectionOverlay();
    }
    gameAudio.play('ui_confirm', 'GameEngine.toggleInspectionOverlay');
    this.emitSnapshot(true);
  }

  public setSpeedIndex(idx: number): void {
    if (this.screen !== 'playing' || this.victory) return;
    const clamped = Math.max(0, Math.min(GAME_CONFIG.time.speeds.length - 1, idx));
    if (clamped > 0 && !this.hasPlayerCapital()) {
      this.showToast('宮廷を置くまで時間は進められません。', 'info');
      gameAudio.play('ui_invalid', 'GameEngine.setSpeedIndex(宮廷未建)');
      return;
    }
    this.speedIndex = clamped;
    if (clamped > 0) this.lastNonZeroSpeedIndex = clamped;
    gameAudio.play('ui_confirm', 'GameEngine.setSpeedIndex');
    this.emitSnapshot(true);
  }

  public togglePause(): void {
    if (this.screen !== 'playing' || this.victory) return;
    if (!this.hasPlayerCapital()) {
      this.showToast('宮廷を置くまで時間は停止しています。', 'info');
      gameAudio.play('ui_invalid', 'GameEngine.togglePause(宮廷未建)');
      return;
    }
    if (this.speedIndex === 0) {
      this.speedIndex = this.lastNonZeroSpeedIndex || 1;
    } else {
      this.lastNonZeroSpeedIndex = this.speedIndex;
      this.speedIndex = 0;
    }
    gameAudio.play('ui_confirm', 'GameEngine.togglePause');
    this.emitSnapshot(true);
  }

  public selectBuildType(type: BuildingType | null, silent = false): void {
    if (this.screen !== 'playing' || this.victory) return;
    if (type === null) {
      const hadBuild = this.activeBuildType !== null || this.relocatingBuildingId !== null;
      this.activeBuildType = null;
      this.relocatingBuildingId = null;
      this.buildRotation = 0;
      this.lockedPlacement = null;
      this.hoverPlacement = null;
      this.isRoadDragging = false;
      this.clearRoadBatch();
      this.clearPreview();
      this.terrainVisuals?.setGridVisible(false);
      if (!silent && hadBuild) {
        gameAudio.play('ui_cancel', 'GameEngine.selectBuildType(null)');
      }
      this.emitSnapshot(true);
      return;
    }
    const cfg = GAME_CONFIG.buildings[type];
    const playerEra = this.getNationEra(0);
    if (!isBuildingUnlockedInEra(type, playerEra)) {
      const unlockEraDef = getEraDef(getBuildingUnlockEra(type));
      this.showToast(`${cfg.name}は${unlockEraDef.name}で解放されます。`, 'error');
      gameAudio.play('ui_invalid', 'GameEngine.selectBuildType(時代未解放)');
      return;
    }
    if (cfg.unique && this.hasPlayerCapital()) return;
    if (cfg.requiresCapital && !this.hasPlayerCapital()) {
      this.showToast('先に首都（宮廷）を建設してください。', 'error');
      gameAudio.play('ui_invalid', 'GameEngine.selectBuildType(宮廷未建)');
      return;
    }
    if (!this.isWithinBuildingLimit(0, type)) {
      const lim = getBuildingLimit(type, playerEra);
      this.showToast(`${getBuildingDisplayName(type, playerEra)}は建設上限（${lim}軒）に達しています。`, 'error');
      gameAudio.play('ui_invalid', 'GameEngine.selectBuildType(上限到達)');
      return;
    }
    gameAudio.play('ui_confirm', 'GameEngine.selectBuildType');
    this.invasionPlanningMode = false;
    this.relocatingBuildingId = null;
    this.selectedBuildingId = null;
    this.selectedCitizenId = null;
    this.activeBuildType = type;
    this.buildRotation = 0;
    this.lockedPlacement = null;
    this.hoverPlacement = null;
    this.isRoadDragging = false;
    this.clearRoadBatch();
    this.ensurePreviewMesh(type);
    this.terrainVisuals?.setGridVisible(true);
    if (this.lastPointerClient.x >= 0 && !cfg.isRoadLike) {
      this.updateHoverFromPointer(this.lastPointerClient.x, this.lastPointerClient.y);
    }
    this.emitSnapshot(true);
  }

  /** ver.0.31：既存建物の移転モード開始（道・橋・城壁・城門は不可） */
  public startRelocateBuilding(buildingId: string): void {
    if (this.screen !== 'playing' || this.victory) return;
    const b = this.buildingByIdMap.get(buildingId);
    if (!b || b.nationId !== 0) return;
    if (!isBuildingRelocatable(b.type)) {
      this.showToast('道・橋・城壁・城門は移転できません。', 'error');
      gameAudio.play('ui_invalid', 'GameEngine.startRelocateBuilding(不可)');
      return;
    }
    gameAudio.play('ui_confirm', 'GameEngine.startRelocateBuilding');
    this.invasionPlanningMode = false;
    this.relocatingBuildingId = b.id;
    this.selectedBuildingId = null;
    this.selectedCitizenId = null;
    this.activeBuildType = b.type;
    this.buildRotation = b.rotation;
    this.isRoadDragging = false;
    this.clearRoadBatch();
    this.ensurePreviewMesh(b.type);
    this.terrainVisuals?.setGridVisible(true);
    const check = this.validatePlacement(b.type, b.originX, b.originZ);
    this.lockedPlacement = check;
    this.hoverPlacement = null;
    this.updatePreviewVisual(check);
    const cfg = GAME_CONFIG.buildings[b.type];
    this.showToast(`${cfg.name}の移転先を選んで決定してください（矢印キー・R回転・Enter決定・Esc取消）。`, 'info');
    this.emitSnapshot(true);
  }

  private executeRelocateBuilding(originX: number, originZ: number, rotation: number): void {
    if (!this.map || !this.relocatingBuildingId) return;
    const b = this.buildingByIdMap.get(this.relocatingBuildingId);
    if (!b || b.nationId !== 0) {
      this.relocatingBuildingId = null;
      this.activeBuildType = null;
      this.clearPreview();
      this.terrainVisuals?.setGridVisible(false);
      this.emitSnapshot(true);
      return;
    }
    const check = this.validatePlacement(b.type, originX, originZ);
    if (!check.valid) {
      this.showToast(check.reason ?? 'ここには移転できません。', 'error');
      gameAudio.play('ui_invalid', 'GameEngine.executeRelocateBuilding');
      return;
    }
    const oldSpan = getBuildingWorldSpan(b.type, b.size, b.rotation, b.sizeX, b.sizeZ);
    const mapSize = this.map.size;
    for (let dz = 0; dz < oldSpan.spanZ; dz++) {
      for (let dx = 0; dx < oldSpan.spanX; dx++) {
        const tx = b.originX + dx;
        const tz = b.originZ + dz;
        if (inBounds(tx, tz, mapSize)) {
          const t = this.map.tiles[getTileIndex(tx, tz, mapSize)];
          if (t.buildingId === b.id) t.buildingId = null;
        }
      }
    }
    const newSpan = getBuildingWorldSpan(b.type, b.size, rotation, b.sizeX, b.sizeZ);
    this.terrainVisuals?.clearDecorInRect(originX, originZ, newSpan.spanX, newSpan.spanZ);
    for (let dz = 0; dz < newSpan.spanZ; dz++) {
      for (let dx = 0; dx < newSpan.spanX; dx++) {
        this.map.tiles[getTileIndex(originX + dx, originZ + dz, mapSize)].buildingId = b.id;
      }
    }
    b.originX = originX;
    b.originZ = originZ;
    b.rotation = rotation;
    b.baseHeight = check.baseHeight;
    const halfMap = mapSize / 2;
    const wx = originX + newSpan.spanX / 2 - halfMap;
    const wz = originZ + newSpan.spanZ / 2 - halfMap;
    const mesh = this.buildingMeshes.get(b.id);
    if (mesh) {
      mesh.position.set(wx, check.baseHeight, wz);
      mesh.rotation.y = (rotation * Math.PI) / 2;
    }
    if (b.type === 'capital') {
      const nat = this.nations.find((n) => n.id === 0);
      if (nat) {
        nat.capitalCenterX = originX + Math.floor(b.size / 2);
        nat.capitalCenterZ = originZ + Math.floor(b.size / 2);
      }
      assignTerritories(this.map, this.nations.filter((n) => !n.defeated));
      this.territoryVersion++;
      this.terrainVisuals?.rebuildBorders();
    } else if (b.type === 'office' && b.completed) {
      this.recomputeOfficeTerritories();
    }
    if (b.type === 'fishery' && b.completed) {
      b.fishingBoats = this.createInitialFishingBoats(
        b.id,
        b.nationId,
        b.baseHeight,
        b.originX,
        b.originZ,
        b.rotation
      );
      this.syncFisheryBoatMeshes(b);
    }
    this.recomputeTileDevelopment();
    this.rescueTrappedCitizens();
    const relSpan = getBuildingWorldSpan(b.type, b.size, b.rotation, b.sizeX, b.sizeZ);
    this.invalidateRoutesInRect(b.originX, b.originZ, b.originX + relSpan.spanX - 1, b.originZ + relSpan.spanZ - 1, 'obstacle');
    const cfg = GAME_CONFIG.buildings[b.type];
    this.relocatingBuildingId = null;
    this.activeBuildType = null;
    this.lockedPlacement = null;
    this.hoverPlacement = null;
    this.clearPreview();
    this.terrainVisuals?.setGridVisible(false);
    gameAudio.play('build_complete', 'GameEngine.executeRelocateBuilding');
    this.showToast(`${cfg.name}を移転しました。`, 'success');
    this.emitSnapshot(true);
  }

  /** 仮置き中の建物を90度回転（Rキー / 回転ボタン） */
  public rotateBuildPreview(): void {
    if (!this.activeBuildType) return;
    const cfg = GAME_CONFIG.buildings[this.activeBuildType];
    if (!cfg.rotatable) return;
    this.buildRotation = (this.buildRotation + 1) % 4;
    if (this.lockedPlacement) {
      this.lockedPlacement = { ...this.lockedPlacement, rotation: this.buildRotation };
      this.updatePreviewVisual(this.lockedPlacement);
    } else if (this.hoverPlacement) {
      this.hoverPlacement = { ...this.hoverPlacement, rotation: this.buildRotation };
      this.updatePreviewVisual(this.hoverPlacement);
    }
    gameAudio.play('ui_confirm', 'GameEngine.rotateBuildPreview');
    this.emitSnapshot(true);
  }

  public confirmLockedPlacement(): void {
    if (!this.activeBuildType) return;
    const cfg = GAME_CONFIG.buildings[this.activeBuildType];
    if (cfg.isRoadLike) {
      this.confirmRoadBatch(this.activeBuildType as 'road' | 'bridge');
      return;
    }
    if (!this.lockedPlacement) return;
    if (!this.lockedPlacement.valid) {
      this.showToast(this.lockedPlacement.reason ?? 'ここには建設できません。', 'error');
      if (!this.relocatingBuildingId && !this.canAfford(this.activeBuildType)) {
        gameAudio.play('econ_insufficient', 'GameEngine.confirmLockedPlacement(資源不足)');
      } else {
        gameAudio.play('ui_invalid', 'GameEngine.confirmLockedPlacement(建設不可)');
      }
      return;
    }
    if (this.relocatingBuildingId) {
      this.executeRelocateBuilding(
        this.lockedPlacement.originX,
        this.lockedPlacement.originZ,
        this.buildRotation
      );
      return;
    }
    this.placeBuilding(
      this.activeBuildType,
      this.lockedPlacement.originX,
      this.lockedPlacement.originZ,
      this.buildRotation
    );
  }

  public nudgeLockedPlacement(dir: 'up' | 'down' | 'left' | 'right'): void {
    if (!this.activeBuildType || !this.lockedPlacement || !this.map) return;
    const fwdX = -Math.sin(this.azimuth);
    const fwdZ = -Math.cos(this.azimuth);
    const rightX = Math.cos(this.azimuth);
    const rightZ = -Math.sin(this.azimuth);

    let vx = 0;
    let vz = 0;
    if (dir === 'up') { vx = fwdX; vz = fwdZ; }
    else if (dir === 'down') { vx = -fwdX; vz = -fwdZ; }
    else if (dir === 'right') { vx = rightX; vz = rightZ; }
    else { vx = -rightX; vz = -rightZ; }

    let stepX = 0;
    let stepZ = 0;
    if (Math.abs(vx) >= Math.abs(vz)) stepX = vx >= 0 ? 1 : -1;
    else stepZ = vz >= 0 ? 1 : -1;

    const cfg = GAME_CONFIG.buildings[this.activeBuildType];
    const span = getBuildingWorldSpan(this.activeBuildType, cfg.size, this.buildRotation, cfg.sizeX, cfg.sizeZ);
    const nx = THREE.MathUtils.clamp(this.lockedPlacement.originX + stepX, 0, this.map.size - span.spanX);
    const nz = THREE.MathUtils.clamp(this.lockedPlacement.originZ + stepZ, 0, this.map.size - span.spanZ);
    if (nx === this.lockedPlacement.originX && nz === this.lockedPlacement.originZ) return;

    const val = this.validatePlacement(this.activeBuildType, nx, nz);
    this.lockedPlacement = val;
    this.hoverPlacement = val;
    this.updatePreviewVisual(val);
    gameAudio.play('ui_confirm', 'GameEngine.nudgeLockedPlacement');
    this.emitSnapshot(true);
  }

  /** 職業人数の増減（仕様書7：兵士枠は無職⇄未訓練の「雑兵」に割り振る） */
  public adjustJobCount(job: AssignableJob, delta: number): void {
    if (this.screen !== 'playing' || delta === 0) return;
    const targetJob: HumanJob = job === 'soldier' ? 'recruit' : job;
    const playerCivs = this.citizens.filter((c) => c.nationId === 0 && c.job !== 'soldier');
    if (delta > 0) {
      let remaining = delta;
      for (const c of playerCivs) {
        if (remaining <= 0) break;
        if (c.job !== 'unemployed') continue;
        // ver.0.29：雑兵は兵舎がなくても追加できる（訓練には兵舎と鍛冶屋の武器研究が必要）
        void job;
        this.applyJobProfile(c, targetJob);
        c.lastJobChangeHour = this.totalGameHours;
        c.workBuildingId = null;
        c.workPhase = 'idle';
        c.workProgressHours = 0;
        c.workTargetId = null;
        c.workCarryResource = null;
        c.workCarryAmount = 0;
        c.carryingResource = null;
        c.carryingAmount = 0;
        c.carrySourceId = null;
        c.carryDestId = null;
        c.carrierPhase = 'idle';
        c.carrierWorkTimerHours = 0;
        c.carrierWorkTotalHours = 0;
        c.carrierPendingAmount = 0;
        c.rig.setCarrying(false);
        this.clearCitizenRoute(c);
        remaining--;
      }
      if (remaining === delta) {
        this.showToast('割り振れる住民（無職）がいません。', 'error');
        gameAudio.play('ui_invalid', 'GameEngine.adjustJobCount(無職不足)');
        return;
      }
    } else {
      let remaining = -delta;
      for (let i = playerCivs.length - 1; i >= 0 && remaining > 0; i--) {
        const c = playerCivs[i];
        if (c.job === targetJob) {
          if (c.job === 'fisherman') {
            for (const fb of this.buildings) {
              if (!fb.fishingBoats) continue;
              for (const bt of fb.fishingBoats) {
                if (bt.workerId === c.id) {
                  bt.workerId = null;
                  if (bt.phase === 'sailing') bt.phase = 'docked';
                }
              }
            }
          }
          if (c.stationedTowerId) {
            c.stationedTowerId = null;
            c.stationedTowerSlot = -1;
          }
          this.applyJobProfile(c, 'unemployed');
          c.lastJobChangeHour = this.totalGameHours;
          c.workBuildingId = null;
          c.workPhase = 'idle';
          c.workProgressHours = 0;
          c.workTargetId = null;
          c.workCarryResource = null;
          c.workCarryAmount = 0;
          c.carryingResource = null;
          c.carryingAmount = 0;
          c.carrySourceId = null;
          c.carryDestId = null;
          c.carrierPhase = 'idle';
          c.carrierWorkTimerHours = 0;
          c.carrierWorkTotalHours = 0;
          c.carrierPendingAmount = 0;
          c.rig.setCarrying(false);
          this.clearCitizenRoute(c);
          remaining--;
        }
      }
      if (remaining === -delta) return;
    }

    this.syncCitizenHomesAndJobs();
    gameAudio.play('ui_confirm', 'GameEngine.adjustJobCount');
    this.emitSnapshot(true);
  }

  /** 仕様書7：宮廷から「移住者を招く」（食糧30・1時間で1人・空き住居必須） */
  public inviteImmigrant(): void {
    if (this.screen !== 'playing' || this.victory || this.defeat) return;
    const capBld = this.buildings.find((b) => b.nationId === 0 && b.type === 'capital' && b.completed);
    if (!capBld) {
      this.showToast('完成した宮廷が必要です。', 'error');
      gameAudio.play('ui_invalid', 'GameEngine.inviteImmigrant(宮廷未建)');
      return;
    }
    const pop = this.getPlayerPopulationCount();
    const housingCap = this.getHousingCap();
    if (pop + this.immigrantQueue.length >= housingCap) {
      this.showToast('居住可能人口に空きがありません。民家を建ててください。', 'error');
      gameAudio.play('ui_invalid', 'GameEngine.inviteImmigrant(居住上限)');
      return;
    }
    const cost = GAME_CONFIG.economy.immigrantFoodCost;
    if (this.resources.food < cost) {
      this.showToast(`食糧が足りません（必要：${cost}）。`, 'error');
      gameAudio.play('econ_insufficient', 'GameEngine.inviteImmigrant(食糧不足)');
      return;
    }
    this.deductFromNationStorage(0, 'food', cost);
    this.immigrantQueue.push({
      id: `im_${this.trainingSeq++}`,
      remainingHours: GAME_CONFIG.economy.immigrantHours,
      totalHours: GAME_CONFIG.economy.immigrantHours,
    });
    gameAudio.play('build_start', 'GameEngine.inviteImmigrant');
    this.showToast('移住者を招きました（1時間後に到着）。', 'info');
    this.emitSnapshot(true);
  }

  /** 兵舎から武器を指定して「雑兵」を訓練し「兵士」にする（ver.0.30：剣・槍統合） */
  public queueSoldierTraining(weapon: WeaponType = 'sword', buildingId?: string): void {
    if (this.screen !== 'playing' || this.victory || this.defeat) return;
    const normWeapon = normalizeWeaponType(weapon);
    const barrack =
      (buildingId
        ? this.buildings.find(
            (b) => b.id === buildingId && b.nationId === 0 && b.type === 'barracks' && b.completed
          )
        : null) ??
      this.buildings.find((b) => b.nationId === 0 && b.type === 'barracks' && b.completed);

    if (!barrack) {
      this.showToast('完成した兵舎が必要です。', 'error');
      gameAudio.play('ui_invalid', 'GameEngine.queueSoldierTraining(兵舎未建)');
      return;
    }
    if (!this.cheatFlags.infiniteBuild && this.getWeaponLevel(0, normWeapon) < 1) {
      this.showToast(
        `${GAME_CONFIG.weapons[normWeapon].name}は未研究です。鍛冶屋で研究してください。`,
        'error'
      );
      gameAudio.play('ui_invalid', 'GameEngine.queueSoldierTraining(武器未研究)');
      return;
    }
    weapon = normWeapon;
    const foodCost = Math.max(0, Math.round(this.numCheat('trainFoodCost', GAME_CONFIG.military.foodCost, 0)));
    if (!this.cheatFlags.infiniteBuild && this.resources.food < foodCost) {
      this.showToast(`食糧が足りません（必要：${foodCost}）。`, 'error');
      gameAudio.play('econ_insufficient', 'GameEngine.queueSoldierTraining(食糧不足)');
      return;
    }
    const recruitCount = this.getPlayerRecruitCount();
    if (!this.cheatFlags.infiniteBuild && recruitCount <= this.trainingQueue.length) {
      this.showToast('訓練できる雑兵がいません。職業から「兵士」に割り振ってください。', 'error');
      gameAudio.play('ui_invalid', 'GameEngine.queueSoldierTraining(雑兵不足)');
      return;
    }

    if (!this.cheatFlags.infiniteBuild && foodCost > 0) {
      this.deductFromNationStorage(0, 'food', foodCost);
    }
    const barrackStats = getEraBuildingStats('barracks', (barrack.era ?? this.getNationEra(0)) as EraIndex);
    const eraBonus = this.getNationEraBonus(0);
    const trainSpeed = Math.max(0.25, barrackStats.trainSpeedMult * eraBonus.trainSpeedMult);
    const trainHours = Math.max(0.01, Number((this.numCheat('trainHours', GAME_CONFIG.military.trainHours, 0) / trainSpeed).toFixed(2)));
    if (this.cheatActive && this.cheatFlags.instantTrain && this.map) {
      const spots = getCapitalGateExteriorSpots(barrack, this.map.size);
      const sp = spots[0] ?? { wx: barrack.originX + 1.5 - this.map.size / 2, wz: barrack.originZ + 1.5 - this.map.size / 2 };
      this.spawnSoldierAt(0, sp.wx, barrack.baseHeight, sp.wz, barrack.id, weapon);
      gameAudio.play('build_complete', 'GameEngine.queueSoldierTraining(即時訓練)');
      this.showToast(`${GAME_CONFIG.weapons[weapon].name}兵1名を即時配備しました。`, 'success');
      this.emitSnapshot(true);
      return;
    }
    this.trainingQueue.push({
      id: `tr_${this.trainingSeq++}`,
      weapon,
      buildingId: barrack.id,
      remainingHours: trainHours,
      totalHours: trainHours,
    });
    gameAudio.play('build_start', 'GameEngine.queueSoldierTraining');
    this.showToast(`${GAME_CONFIG.weapons[weapon].name}兵1名の訓練を開始しました。`, 'info');
    this.emitSnapshot(true);
  }

  private getSeasonGameplayModifiers(): {
    label: string;
    shortBadge: string;
    buildSpeedMult: number;
    gatherMult: number;
    farmMult: number;
    marchSpeedMult: number;
    defenderBonus: number;
  } {
    const s = this.getSeasonName();
    if (s === '春') {
      return {
        label: '春・普請日和（建築速度+15%）',
        shortBadge: '普請+15%',
        buildSpeedMult: 1.15,
        gatherMult: 1.0,
        farmMult: 1.0,
        marchSpeedMult: 1.0,
        defenderBonus: 1.0,
      };
    }
    if (s === '夏') {
      return {
        label: '夏・豊漁活況（採集・漁獲+10%）',
        shortBadge: '採集+10%',
        buildSpeedMult: 1.0,
        gatherMult: 1.1,
        farmMult: 1.05,
        marchSpeedMult: 1.0,
        defenderBonus: 1.0,
      };
    }
    if (s === '秋') {
      return {
        label: '秋・実りの候（農場収穫+25%）',
        shortBadge: '収穫+25%',
        buildSpeedMult: 1.0,
        gatherMult: 1.05,
        farmMult: 1.25,
        marchSpeedMult: 1.0,
        defenderBonus: 1.0,
      };
    }
    return {
      label: '冬・厳寒行軍（進軍-15%・防衛+12%）',
      shortBadge: '行軍-15%・防+12%',
      buildSpeedMult: 0.96,
      gatherMult: 0.94,
      farmMult: 0.85,
      marchSpeedMult: 0.85,
      defenderBonus: 1.12,
    };
  }

  private getNationEraBonus(nationId: number) {
    const era = this.getNationEra(nationId);
    const base = getEraDef(era).bonuses;
    const seasonMod = this.getSeasonGameplayModifiers();
    let productionMult = seasonMod.farmMult;
    let gatherSpeedMult = base.gatherRateMult * seasonMod.gatherMult;
    let trainSpeedMult = 1.0;
    let researchSpeedMult = 1.0;
    let buildingHpMult = seasonMod.defenderBonus;
    let soldierAtkMult = 1.0;
    let soldierHpMult = 1.0;
    let storageCapMult = 1.0;
    let buildTimeMult = 1 / Math.max(0.5, base.buildSpeedMult * seasonMod.buildSpeedMult);
    const marchSpeedMult = base.marchSpeedMult * seasonMod.marchSpeedMult;
    const lootMult = base.lootMult;

    const picked = this.eraPolicies[nationId] ?? {};
    for (let e = 1; e <= era; e++) {
      const pid = picked[e];
      if (!pid) continue;
      const pol = CIV_POLICIES.find((p) => p.id === pid);
      if (!pol) continue;
      if (pol.gatherMult) gatherSpeedMult *= pol.gatherMult;
      if (pol.buildSpeedMult) buildTimeMult /= Math.max(0.5, pol.buildSpeedMult);
      if (pol.storageMult) storageCapMult *= pol.storageMult;
      if (pol.soldierAtkMult) soldierAtkMult *= pol.soldierAtkMult;
      if (pol.soldierHpMult) soldierHpMult *= pol.soldierHpMult;
      if (pol.trainSpeedMult) trainSpeedMult *= pol.trainSpeedMult;
    }

    return {
      productionMult,
      gatherSpeedMult,
      trainSpeedMult,
      researchSpeedMult,
      buildingHpMult,
      soldierAtkMult,
      soldierHpMult,
      storageCapMult,
      buildTimeMult,
      marchSpeedMult,
      lootMult,
    };
  }

  private spawnWorldPopup(
    wx: number,
    wy: number,
    wz: number,
    text: string,
    color: string,
    kind: NonNullable<FloatingLabel['worldPopupKind']>,
    ttlSec = 1.6
  ): void {
    if (this.isWorldPosOffscreen(wx, wz)) return;
    if (this.worldPopups.length >= 14) {
      this.worldPopups.shift();
    }
    this.worldPopups.push({
      id: `wp_${this.worldPopupSeq++}`,
      wx,
      wy,
      wz,
      text,
      color,
      kind,
      ageSec: 0,
      ttlSec,
    });
    this.labelsDirty = true;
  }

  private isBuildingRoadConnected(b: BuildingInstance): boolean {
    if (b.type === 'capital') return true;
    if (!this.map) return false;
    const size = this.map.size;
    const span = getBuildingWorldSpan(b.type, b.size, b.rotation, b.sizeX, b.sizeZ);
    for (let dx = -1; dx <= span.spanX; dx++) {
      for (let dz = -1; dz <= span.spanZ; dz++) {
        const isInside = dx >= 0 && dx < span.spanX && dz >= 0 && dz < span.spanZ;
        if (isInside) continue;
        // 4近傍のみ（角は除外）
        if ((dx < 0 || dx >= span.spanX) && (dz < 0 || dz >= span.spanZ)) continue;
        const tx = b.originX + dx;
        const tz = b.originZ + dz;
        if (!inBounds(tx, tz, size)) continue;
        const t = this.map.tiles[getTileIndex(tx, tz, size)];
        if (t.road === 'road' || t.road === 'bridge') return true;
      }
    }
    return false;
  }

  private getBuildingRoadEfficiencyMult(b: BuildingInstance): number {
    if (b.type === 'capital') return 1.0;
    return this.isBuildingRoadConnected(b) ? 1.15 : 1.0;
  }

  private awardCitizenXp(c: CitizenActor, deltaXp: number): void {
    if (c.job !== 'soldier' || deltaXp <= 0) return;
    c.xp += deltaXp;
    const nextRank: 0 | 1 | 2 | 3 =
      c.xp >= 160 ? 3 : c.xp >= 80 ? 2 : c.xp >= 30 ? 1 : 0;
    if (nextRank > c.veteranRank) {
      c.veteranRank = nextRank;
      const baseMax = this.getSoldierMaxHp(c.nationId, c.weaponType, 0);
      const baseAtk = this.getWeaponEffectiveDamage(c.nationId, c.weaponType, 0);
      const mult = 1 + nextRank * 0.12;
      const prevMax = c.maxHp;
      c.maxHp = Math.round(baseMax * mult);
      c.hp = Math.min(c.maxHp, c.hp + Math.max(8, c.maxHp - prevMax));
      c.atk = Math.round(baseAtk * mult);
      this.spawnWorldPopup(
        c.rig.root.position.x,
        c.rig.root.position.y + 1.85,
        c.rig.root.position.z,
        `★${nextRank}`,
        '#facc15',
        'star',
        1.8
      );
      if (c.nationId === 0) {
        this.showToast(`${c.name}が熟練★${nextRank}へ昇格しました！（能力+${nextRank * 12}%）`, 'success');
      }
      this.snapshotDirty = true;
    }
  }

  public chooseEraPolicy(era: EraIndex, policyId: string): boolean {
    if (this.screen !== 'playing' || this.victory || this.defeat) return false;
    const pol = CIV_POLICIES.find((p) => p.id === policyId && p.era === era);
    if (!pol) return false;
    if (!this.eraPolicies[0]) this.eraPolicies[0] = {};
    this.eraPolicies[0][era] = pol.id;
    if (this.pendingPolicyChoiceEra === era) {
      this.pendingPolicyChoiceEra = null;
    }
    this.refreshNationSoldierAttackStats(0, 'sword');
    this.refreshNationSoldierAttackStats(0, 'bow');
    gameAudio.play('mil_train_done', 'GameEngine.chooseEraPolicy');
    this.showToast(`時代方針「${pol.title}」を採用しました！`, 'success');
    this.emitSnapshot(true);
    return true;
  }

  public boostActiveTask(
    kind: 'build' | 'upgrade' | 'train' | 'research',
    targetId: string,
    useFree = false
  ): boolean {
    if (this.screen !== 'playing' || this.victory || this.defeat) return false;
    let remHours = 0;
    let label = '';
    const b = this.buildingByIdMap.get(targetId);

    if (kind === 'build') {
      if (!b || b.nationId !== 0 || b.completed) return false;
      remHours = Math.max(0.2, b.totalBuildHours - b.progressHours);
      label = getBuildingDisplayName(b.type, this.getNationEra(0));
    } else if (kind === 'upgrade') {
      if (!b || b.nationId !== 0 || b.upgradingToEra === undefined || b.upgradeRemainingHours === undefined) {
        return false;
      }
      remHours = Math.max(0.2, b.upgradeRemainingHours);
      label = `${getBuildingDisplayName(b.type, (b.era ?? 0) as EraIndex)}強化`;
    } else if (kind === 'train') {
      const q = this.trainingQueue[0];
      if (!q) return false;
      remHours = Math.max(0.2, q.remainingHours);
      label = `${GAME_CONFIG.weapons[q.weapon].name}兵訓練`;
    } else if (kind === 'research') {
      const q = this.weaponResearch.queue[0];
      if (!q) return false;
      remHours = Math.max(0.2, q.remainingHours);
      label = `${GAME_CONFIG.weapons[q.weapon].name}研究`;
    }

    const goldCost = Math.max(15, Math.ceil(remHours * 12));
    if (useFree) {
      if (this.boostCooldownHours > 0) {
        this.showToast(`無料加速はあと${Math.ceil(this.boostCooldownHours)}時間後に再使用できます。`, 'info');
        return false;
      }
      this.boostCooldownHours = 6;
    } else if (!(this.cheatActive && this.cheatFlags.infiniteBuild)) {
      if (this.resources.gold < goldCost) {
        this.showToast(`金が足りません（即時完了に金${goldCost}必要）。`, 'error');
        gameAudio.play('econ_insufficient', 'GameEngine.boostActiveTask(金不足)');
        return false;
      }
      this.deductFromNationStorage(0, 'gold', goldCost);
    }

    if (kind === 'build' && b) {
      b.progressHours = b.totalBuildHours;
      this.stepSimulation(0.01, 0.01);
    } else if (kind === 'upgrade' && b) {
      b.upgradeRemainingHours = 0;
      this.stepBuildingUpgrades(0.01);
    } else if (kind === 'train' && this.trainingQueue.length > 0) {
      this.trainingQueue[0].remainingHours = 0;
      this.stepSimulation(0.01, 0.01);
    } else if (kind === 'research' && this.weaponResearch.queue.length > 0) {
      this.weaponResearch.queue[0].remainingHours = 0;
      this.stepWeaponResearch(0.01);
    }

    gameAudio.play('mil_train_done', 'GameEngine.boostActiveTask');
    this.showToast(`${label}を即時完了させました！`, 'success');
    this.emitSnapshot(true);
    return true;
  }

  private computeBorderTensionAlert(): {
    nationId: number;
    nationName: string;
    message: string;
    wx: number;
    wz: number;
  } | null {
    if (!this.map) return null;
    const pCap = this.buildings.find((b) => b.nationId === 0 && b.type === 'capital' && b.completed);
    if (!pCap) return null;
    const pc = this.getBuildingWorldCenter(pCap);
    // 1. 他国（非同盟）が自国近郊に前線役所を築いている
    for (const b of this.buildings) {
      if (b.nationId === 0 || b.type !== 'office') continue;
      const rel = this.ensureDiplomaticRelation(0, b.nationId);
      if (rel.allianceActive || findActiveWar(this.wars, 0, b.nationId)) continue;
      const bc = this.getBuildingWorldCenter(b);
      if (Math.hypot(bc.wx - pc.wx, bc.wz - pc.wz) <= 42) {
        const nat = this.nations.find((n) => n.id === b.nationId);
        return {
          nationId: b.nationId,
          nationName: nat?.name ?? '隣国',
          message: `${nat?.name ?? '隣国'}が国境付近に前線役所を築き領土を圧迫中`,
          wx: bc.wx,
          wz: bc.wz,
        };
      }
    }
    // 2. 非同盟国の兵士4名以上が自国領の近くに集結している
    const nearSoldiersByNation = new Map<number, { count: number; sumX: number; sumZ: number }>();
    for (const s of this.scratchSoldiers) {
      if (s.nationId === 0) continue;
      const rel = this.ensureDiplomaticRelation(0, s.nationId);
      if (rel.allianceActive || findActiveWar(this.wars, 0, s.nationId)) continue;
      const sx = s.rig.root.position.x;
      const sz = s.rig.root.position.z;
      if (Math.hypot(sx - pc.wx, sz - pc.wz) <= 34) {
        const rec = nearSoldiersByNation.get(s.nationId) ?? { count: 0, sumX: 0, sumZ: 0 };
        rec.count++;
        rec.sumX += sx;
        rec.sumZ += sz;
        nearSoldiersByNation.set(s.nationId, rec);
      }
    }
    for (const [nid, rec] of nearSoldiersByNation.entries()) {
      if (rec.count >= 4) {
        const nat = this.nations.find((n) => n.id === nid);
        return {
          nationId: nid,
          nationName: nat?.name ?? '隣国',
          message: `${nat?.name ?? '隣国'}の軍勢（${rec.count}名）が国境付近へ集結中`,
          wx: rec.sumX / rec.count,
          wz: rec.sumZ / rec.count,
        };
      }
    }
    return null;
  }

  private getNextActionSuggestion(): { label: string; buildingId?: string; wx?: number; wz?: number } {
    const playerEra = this.getNationEra(0);
    const cap = this.buildings.find((b) => b.nationId === 0 && b.type === 'capital' && b.completed);
    if (this.activeWorldEvent) {
      return { label: `使者・出来事「${this.activeWorldEvent.title}」へ対応`, buildingId: cap?.id };
    }
    if (this.pendingPolicyChoiceEra !== null) {
      return { label: `${getEraDef(this.pendingPolicyChoiceEra).name}の時代方針を選択`, buildingId: cap?.id };
    }
    const pop = this.getPlayerPopulationCount();
    if (cap && pop >= 4 && this.resources.food < pop * 3.5) {
      const bc = this.getBuildingWorldCenter(cap);
      return {
        label: '食糧不足に注意！農場・漁港の増設か外交タブで即時取引を',
        buildingId: cap.id,
        wx: bc.wx,
        wz: bc.wz,
      };
    }
    const borderAlert = this.computeBorderTensionAlert();
    if (borderAlert) {
      return {
        label: `国境警戒：${borderAlert.nationName}の動向を確認`,
        wx: borderAlert.wx,
        wz: borderAlert.wz,
      };
    }
    const unstaffed = this.buildings.find(
      (b) =>
        b.nationId === 0 &&
        b.completed &&
        (b.type === 'farm' || b.type === 'lumber' || b.type === 'quarry' || b.type === 'fishery') &&
        this.getWorkersForBuilding(b.id).length === 0
    );
    if (unstaffed) {
      const bc = this.getBuildingWorldCenter(unstaffed);
      return {
        label: `${getBuildingDisplayName(unstaffed.type, (unstaffed.era ?? playerEra) as EraIndex)}に作業者を割当`,
        buildingId: unstaffed.id,
        wx: bc.wx,
        wz: bc.wz,
      };
    }
    // 友好的な未交易国がいれば交易締結を提案
    const tradeCand = this.nations.find((n) => {
      if (n.isPlayer || n.defeated) return false;
      if (findActiveWar(this.wars, 0, n.id)) return false;
      const rel = this.ensureDiplomaticRelation(0, n.id);
      return !rel.tradeActive && rel.score >= 0;
    });
    if (tradeCand && Math.floor(this.totalGameHours / 24) >= 1 && playerEra >= 1) {
      const sp = this.ensureNationSpecialty(tradeCand);
      return {
        label: `外交タブで${tradeCand.name}（${sp.title}）と交易協定を検討`,
        buildingId: cap?.id,
      };
    }
    const smith = this.buildings.find((b) => b.nationId === 0 && b.type === 'blacksmith' && b.completed);
    const maxEraLv = getEraDef(playerEra).maxResearchLevel;
    if (
      smith &&
      this.weaponResearch.queue.length === 0 &&
      (this.getWeaponLevel(0, 'sword') < maxEraLv || this.getWeaponLevel(0, 'bow') < maxEraLv)
    ) {
      const bc = this.getBuildingWorldCenter(smith);
      return {
        label: `${getBuildingDisplayName('blacksmith', (smith.era ?? 0) as EraIndex)}で兵科研究`,
        buildingId: smith.id,
        wx: bc.wx,
        wz: bc.wz,
      };
    }
    const upgradable = this.buildings.find(
      (b) =>
        b.nationId === 0 &&
        b.completed &&
        !isBuildingAutoEraVisual(b.type) &&
        b.upgradingToEra === undefined &&
        (b.era ?? 0) < playerEra
    );
    if (upgradable) {
      const bc = this.getBuildingWorldCenter(upgradable);
      return {
        label: `${getBuildingDisplayName(upgradable.type, (upgradable.era ?? 0) as EraIndex)}を時代強化`,
        buildingId: upgradable.id,
        wx: bc.wx,
        wz: bc.wz,
      };
    }
    if (cap) {
      const bc = this.getBuildingWorldCenter(cap);
      if (playerEra < 5) {
        return {
          label: `宮廷を${getEraDef((playerEra + 1) as EraIndex).name}へ進化準備`,
          buildingId: cap.id,
          wx: bc.wx,
          wz: bc.wz,
        };
      }
      return { label: '総力戦で敵国を制圧', buildingId: cap.id, wx: bc.wx, wz: bc.wz };
    }
    return { label: '建設メニューから宮廷を配置' };
  }

  public focusNextActionable(): void {
    if (this.screen !== 'playing' || !this.map) return;
    const candidates: Array<{ label: string; buildingId?: string; wx?: number; wz?: number }> = [];
    const primary = this.getNextActionSuggestion();
    candidates.push(primary);
    for (const b of this.buildings) {
      if (b.nationId === 0 && b.completed && (b.type === 'barracks' || b.type === 'blacksmith' || b.type === 'capital')) {
        const bc = this.getBuildingWorldCenter(b);
        candidates.push({
          label: getBuildingDisplayName(b.type, (b.era ?? this.getNationEra(0)) as EraIndex),
          buildingId: b.id,
          wx: bc.wx,
          wz: bc.wz,
        });
      }
    }
    const pick = candidates[this.nextActionCycleIdx % candidates.length];
    this.nextActionCycleIdx = (this.nextActionCycleIdx + 1) % candidates.length;
    if (pick.wx !== undefined && pick.wz !== undefined) {
      this.camTargetDesired.set(pick.wx, 2.5, pick.wz);
    }
    if (pick.buildingId) {
      this.selectedCitizenId = null;
      this.selectedRockId = null;
      this.selectedGroundTile = null;
      this.selectedBuildingId = pick.buildingId;
      this.selectionRing.visible = false;
    }
    gameAudio.play('ui_confirm', 'GameEngine.focusNextActionable');
    this.showToast(`次の行動: ${pick.label}`, 'info');
    this.emitSnapshot(true);
  }

  private getWeaponResearchState(nationId: number): import('./types').WeaponResearchState {
    if (nationId === 0) return this.weaponResearch;
    const nat = this.nations.find((n) => n.id === nationId);
    if (!nat) return { levels: { sword: 0, spear: 0, bow: 0 }, queue: [] };
    if (!nat.weaponResearch) {
      nat.weaponResearch = { levels: { sword: 0, spear: 0, bow: 0 }, queue: [] };
    }
    return nat.weaponResearch;
  }

  private getWeaponLevel(nationId: number, weapon: WeaponType): number {
    const state = this.getWeaponResearchState(nationId);
    const norm = normalizeWeaponType(weapon);
    if (norm === 'sword') {
      return Math.max(state.levels.sword ?? 0, state.levels.spear ?? 0);
    }
    return state.levels.bow ?? 0;
  }

  private getWeaponTierMeta(nationId: number, weapon: WeaponType) {
    const norm = normalizeWeaponType(weapon);
    const lv = this.getWeaponLevel(nationId, norm);
    if (lv <= 0) return null;
    return GAME_CONFIG.weaponResearch.tiers[norm].find((t) => t.level === lv) ?? null;
  }

  private getWeaponEffectiveDamage(nationId: number, weapon: WeaponType, vetRank = 0): number {
    const norm = normalizeWeaponType(weapon);
    const base = GAME_CONFIG.weapons[norm].damage;
    const tier = this.getWeaponTierMeta(nationId, norm);
    const bonus = this.getNationEraBonus(nationId);
    return Math.round((base + (tier?.atkBonus ?? 0)) * bonus.soldierAtkMult * (1 + vetRank * 0.12));
  }

  private getWeaponEffectiveRange(nationId: number, weapon: WeaponType): number {
    const norm = normalizeWeaponType(weapon);
    const base = GAME_CONFIG.weapons[norm].range;
    const tier = this.getWeaponTierMeta(nationId, norm);
    return base * (tier?.rangeMult ?? 1.0);
  }

  private getWeaponEffectiveCooldownSec(nationId: number, weapon: WeaponType): number {
    const norm = normalizeWeaponType(weapon);
    const base = GAME_CONFIG.weapons[norm].cooldownSecAt1x;
    const tier = this.getWeaponTierMeta(nationId, norm);
    return base * (tier?.cooldownMult ?? 1.0);
  }

  private getSoldierVisionRange(c: CitizenActor): number {
    const base = this.numCheat('visionRange', GAME_CONFIG.vision.range, 0);
    if (c.job !== 'soldier') return base;
    const tier = this.getWeaponTierMeta(c.nationId, c.weaponType);
    return base * (tier?.visionMult ?? 1.0);
  }

  private getSoldierAttackMotion(c: CitizenActor): HumanMotion {
    const lv = this.getWeaponLevel(c.nationId, c.weaponType);
    if (lv >= 3) return 'attack_gun';
    const norm = normalizeWeaponType(c.weaponType);
    if (norm === 'bow') return 'attack_bow';
    return lv >= 2 ? 'attack_spear' : 'attack_sword';
  }

  private getSoldierMaxHp(nationId: number, weapon: WeaponType, vetRank = 0): number {
    const tier = this.getWeaponTierMeta(nationId, weapon);
    const base = tier?.hp ?? GAME_CONFIG.military.soldierHp;
    const bonus = this.getNationEraBonus(nationId);
    return Math.round(base * bonus.soldierHpMult * (1 + vetRank * 0.12));
  }

  private refreshNationSoldierAttackStats(nationId: number, weapon: WeaponType): void {
    const norm = normalizeWeaponType(weapon);
    const lv = Math.max(1, this.getWeaponLevel(nationId, norm));
    const tier = this.getWeaponTierMeta(nationId, norm);
    const palette = GAME_CONFIG.nations[nationId] ?? GAME_CONFIG.nations[0];
    const era = this.getNationEra(nationId);
    for (const c of this.citizens) {
      if (c.nationId === nationId && c.job === 'soldier' && normalizeWeaponType(c.weaponType) === norm) {
        const effDmg = this.getWeaponEffectiveDamage(nationId, norm, c.veteranRank);
        const effMaxHp = this.getSoldierMaxHp(nationId, norm, c.veteranRank);
        const ratio = c.maxHp > 0 ? c.hp / c.maxHp : 1;
        c.weaponType = norm;
        c.maxHp = effMaxHp;
        c.hp = Math.max(1, Math.min(effMaxHp, Math.round(effMaxHp * ratio)));
        c.atk = effDmg;
        c.weapon = tier ? tier.unitName : GAME_CONFIG.weapons[norm].name;
        c.rig.setJob('soldier', palette.bannerHex, norm, lv, era);
      }
    }
  }

  /** ver.0.30：研究完了の黄色アイコン付き鍛冶屋を開いたときに祝福SE＋3D兵士モーダルを表示 */
  public openBlacksmithResearchRevealIfAny(): boolean {
    if (this.pendingResearchReveal.length === 0) return false;
    const next = this.pendingResearchReveal.shift()!;
    this.researchRevealModal = next;
    gameAudio.play('mil_train_done', 'GameEngine.openBlacksmithResearchRevealIfAny');
    this.emitSnapshot(true);
    return true;
  }

  public closeResearchRevealModal(): void {
    if (!this.researchRevealModal) return;
    this.researchRevealModal = null;
    if (this.pendingResearchReveal.length > 0) {
      // 複数完了していたら次の完了兵士も連続表示
      this.researchRevealModal = this.pendingResearchReveal.shift()!;
      gameAudio.play('mil_train_done', 'GameEngine.closeResearchRevealModal(次件表示)');
    }
    this.emitSnapshot(true);
  }

  public dismissAchievementBanner(): void {
    if (!this.achievementBanner) return;
    this.achievementBanner = null;
    this.achievementBannerTimerSec = 0;
    this.emitSnapshot(true);
  }

  private triggerAchievement(title: string, subtitle: string, accent = '#eab308'): void {
    this.achievementBanner = {
      id: this.achievementSeq++,
      title,
      subtitle,
      accent,
    };
    this.achievementBannerTimerSec = 5.5;
    gameAudio.play('mil_train_done', 'GameEngine.triggerAchievement');
    this.snapshotDirty = true;
  }

  private getNationEra(nationId: number): EraIndex {
    const nat = this.nations.find((n) => n.id === nationId);
    const e = nat?.era ?? 0;
    return Math.max(0, Math.min(5, e)) as EraIndex;
  }

  private getBuildingLocalStorageCap(b: BuildingInstance): number {
    const bEra = (b.era ?? this.getNationEra(b.nationId)) as EraIndex;
    const stats = getEraBuildingStats(b.type, bEra);
    if (stats.localStorageCap > 0) return stats.localStorageCap;
    if (b.type === 'market') return GAME_CONFIG.economy.marketStorageCap;
    return GAME_CONFIG.economy.buildingStorageCap;
  }

  private rebuildBuildingMeshWithEra(b: BuildingInstance): void {
    const oldMesh = this.buildingMeshes.get(b.id);
    if (!oldMesh || !this.map) return;
    const pos = oldMesh.position.clone();
    const rot = oldMesh.rotation.y;
    disposeGroupGeometries(oldMesh);
    this.buildingGroup.remove(oldMesh);
    const pal = GAME_CONFIG.nations[b.nationId] ?? GAME_CONFIG.nations[0];
    const era = (b.era ?? this.getNationEra(b.nationId)) as EraIndex;
    const built = buildVoxelBuilding(
      b.type,
      this.sharedMats,
      pal.bannerHex,
      pal.roofAccentHex,
      b.wallMask ?? 0,
      Boolean(b.legacyHouse2x2),
      era
    );
    built.group.position.copy(pos);
    built.group.rotation.y = rot;
    this.tagBuildingMeshes(built.group, b.id);
    b.soldierSpots = built.soldierSpots;
    this.buildingGroup.add(built.group);
    this.buildingMeshes.set(b.id, built.group);
    this.popAnimations.set(b.id, 0);
  }

  private refreshAutoEraBuildingsForNation(nationId: number, newEra: EraIndex): void {
    const pal = GAME_CONFIG.nations[nationId] ?? GAME_CONFIG.nations[0];
    const bonus = this.getNationEraBonus(nationId);
    for (const b of this.buildings) {
      if (b.nationId !== nationId || !b.completed) continue;
      if (!isBuildingAutoEraVisual(b.type)) continue;
      b.era = newEra;
      const eStats = getEraBuildingStats(b.type, newEra);
      const nextMaxHp = Math.round(eStats.maxHp * bonus.buildingHpMult);
      const ratio = b.maxHp > 0 ? b.hp / b.maxHp : 1;
      b.maxHp = nextMaxHp;
      b.hp = Math.max(1, Math.min(nextMaxHp, Math.round(nextMaxHp * ratio)));
      if (b.type === 'house' || b.type === 'wall') {
        this.rebuildBuildingMeshWithEra(b);
      }
    }
    this.terrainVisuals?.rebuildRoads();
    for (const c of this.citizens) {
      if (c.nationId !== nationId) continue;
      const lv = c.job === 'soldier' ? Math.max(1, this.getWeaponLevel(nationId, c.weaponType)) : 1;
      const gear = getEraCitizenGearLabels(c.job, newEra, c.weaponType, lv);
      c.weapon = gear.weapon;
      c.armor = gear.armor;
      c.rig.setJob(c.job, pal.bannerHex, c.weaponType, lv, newEra);
      c.rig.setCarrying(c.carryingAmount > 0 || (c.workCarryAmount ?? 0) > 0 || c.plunderAmount > 0);
    }
  }

  /** ver.0.33：時代年表画面から直接宮廷の時代進化状況を取得・開始するための補助 */
  public getPlayerCapitalUpgradeInfo(): {
    id: string;
    canUpgradeEra: boolean;
    upgradingToEra?: EraIndex;
    upgradeRemainingHours?: number;
    upgradeTotalHours?: number;
  } | null {
    const cap = this.buildings.find((b) => b.nationId === 0 && b.type === 'capital' && b.completed);
    if (!cap) return null;
    const curEra = (cap.era ?? this.getNationEra(0)) as EraIndex;
    return {
      id: cap.id,
      canUpgradeEra: curEra < 5 && cap.upgradingToEra === undefined,
      upgradingToEra: cap.upgradingToEra,
      upgradeRemainingHours: cap.upgradeRemainingHours,
      upgradeTotalHours: cap.upgradeTotalHours,
    };
  }

  public upgradePlayerCapital(): boolean {
    const cap = this.buildings.find((b) => b.nationId === 0 && b.type === 'capital' && b.completed);
    if (!cap) return false;
    return this.startBuildingUpgrade(cap.id, false);
  }

  /** ver.0.32〜0.33：建物ごとの個別強化・宮廷の時代進化を開始 */
  public startBuildingUpgrade(buildingId: string, silent = false): boolean {
    if (this.screen !== 'playing' || this.victory || this.defeat) return false;
    const b = this.buildingByIdMap.get(buildingId);
    if (!b || !b.completed) return false;
    if (b.upgradingToEra !== undefined) {
      if (!silent && b.nationId === 0) this.showToast('すでに強化中です。', 'info');
      return false;
    }
    const nationEra = this.getNationEra(b.nationId);
    const curEra = (b.era ?? (isBuildingAutoEraVisual(b.type) ? nationEra : 0)) as EraIndex;
    const isCapital = b.type === 'capital';
    if (isBuildingAutoEraVisual(b.type)) return false;
    if (curEra >= 5) {
      if (!silent && b.nationId === 0) this.showToast('すでに最高時代（中世）です。', 'info');
      return false;
    }
    const nextEra = (curEra + 1) as EraIndex;
    if (!isCapital && nextEra > nationEra) {
      if (!silent && b.nationId === 0) {
        this.showToast(`先に宮廷を${getEraDef(nextEra).name}へ進めてください。`, 'error');
        gameAudio.play('ui_invalid', 'GameEngine.startBuildingUpgrade(宮廷時代不足)');
      }
      return false;
    }
    const spec = getBuildingUpgradeSpec(b.type, nextEra);
    if (!spec) return false;
    const nat = this.nations.find((n) => n.id === b.nationId);
    const isFree = b.nationId === 0 && this.cheatFlags.infiniteBuild;
    if (!isFree) {
      const store = b.nationId === 0 ? this.resources : nat?.resources;
      if (!store) return false;
      for (const [k, v] of Object.entries(spec.cost) as Array<[ResourceKey, number]>) {
        if ((v ?? 0) > 0 && (store[k] ?? 0) < (v ?? 0)) {
          if (!silent && b.nationId === 0) {
            const jp: Record<ResourceKey, string> = { gold: '金', food: '食糧', wood: '木', stone: '石' };
            this.showToast(`${jp[k]}が足りません（必要：${v}）。`, 'error');
            gameAudio.play('econ_insufficient', 'GameEngine.startBuildingUpgrade(資源不足)');
          }
          return false;
        }
      }
      for (const [k, v] of Object.entries(spec.cost) as Array<[ResourceKey, number]>) {
        if ((v ?? 0) > 0) this.deductFromNationStorage(b.nationId, k, v);
      }
    }
    const bonus = this.getNationEraBonus(b.nationId);
    const effHours = Math.max(0.5, Number((spec.hours * bonus.buildTimeMult).toFixed(2)));
    b.upgradingToEra = nextEra;
    b.upgradeRemainingHours = effHours;
    b.upgradeTotalHours = effHours;
    if (b.nationId === 0) {
      const name = getBuildingDisplayName(b.type, curEra);
      const nextDef = getEraDef(nextEra);
      gameAudio.play('build_start', 'GameEngine.startBuildingUpgrade');
      this.showToast(
        isCapital
          ? `宮廷の${nextDef.name}への移行を開始しました。`
          : `${name}の${nextDef.name}強化を開始しました。`,
        'info'
      );
      this.emitSnapshot(true);
    }
    return true;
  }

  private stepBuildingUpgrades(dtHours: number): void {
    for (const b of this.buildings) {
      if (b.upgradingToEra === undefined || b.upgradeRemainingHours === undefined) continue;
      b.upgradeRemainingHours -= dtHours;
      if (b.upgradeRemainingHours <= 0) {
        const nextEra = b.upgradingToEra as EraIndex;
        b.upgradingToEra = undefined;
        b.upgradeRemainingHours = undefined;
        b.upgradeTotalHours = undefined;
        b.era = nextEra;
        const bonus = this.getNationEraBonus(b.nationId);
        const eraStats = getEraBuildingStats(b.type, nextEra);
        const newMaxHp = Math.round(eraStats.maxHp * bonus.buildingHpMult);
        const hpRatio = b.maxHp > 0 ? b.hp / b.maxHp : 1;
        const oldMax = b.maxHp;
        b.maxHp = newMaxHp;
        b.hp = Math.max(1, Math.min(newMaxHp, Math.round(newMaxHp * hpRatio) + Math.max(0, Math.round((newMaxHp - oldMax) * 0.35))));
        this.rebuildBuildingMeshWithEra(b);
        const nextDef = getEraDef(nextEra);
        const bc = this.getBuildingWorldCenter(b);
        this.spawnWorldPopup(bc.wx, b.baseHeight + (b.type === 'capital' ? 5.2 : 3.4), bc.wz, `${nextDef.numeral}`, '#fbbf24', 'star', 2.0);
        if (b.nationId === 0) {
          this.civStats.upgradesDone += 1;
        }
        if (b.type === 'capital') {
          const nat = this.nations.find((n) => n.id === b.nationId);
          if (nat) {
            nat.era = nextEra;
            nat.aiSavingForEra = undefined;
            this.refreshAutoEraBuildingsForNation(b.nationId, nextEra);
            if (b.nationId === 0) {
              if (nextEra >= 1 && !this.eraPolicies[0]?.[nextEra]) {
                this.pendingPolicyChoiceEra = nextEra;
              }
              this.triggerAchievement(
                `${nextDef.numeral} ${nextDef.name} 到達`,
                `民家・道・橋・市民が新たな様式へ進化し、${nextDef.name}の施設が解放されました。`,
                nextDef.accentHex
              );
              this.addChronicle('時代', `${nextDef.name}へ到達！`, nextDef.accentHex);
              this.showToast(`${nextDef.name}へ到達しました！`, 'success');
            } else {
              // AI国も時代到達時に政策を1つ自動採用
              const opts = getPoliciesForEra(nextEra);
              if (opts.length > 0) {
                if (!this.eraPolicies[nat.id]) this.eraPolicies[nat.id] = {};
                const rPers = nat.rulePersonality ?? '知将';
                const pick = rPers === '猛将' ? (opts[1] ?? opts[0]) : opts[0];
                this.eraPolicies[nat.id][nextEra] = pick.id;
                nat.eraPolicies = { ...this.eraPolicies[nat.id] };
              }
              this.pushEnemyActionLog(nat, '内政', `宮廷を強化し、${nextDef.name}へ到達。`);
            }
          }
        } else if (b.nationId === 0) {
          const dispName = getBuildingDisplayName(b.type, nextEra);
          this.triggerAchievement(
            `${dispName} 強化完了`,
            `${nextDef.numeral} ${nextDef.name}様式へ改修されました。`,
            nextDef.accentHex
          );
          this.showToast(`${dispName}が${nextDef.name}へ強化されました。`, 'success');
        }
        this.snapshotDirty = true;
      }
    }
  }

  /** ver.0.30〜0.33：鍛冶屋での武器研究・レベルアップ開始（プレイヤー・剣槍統合・時代上限対応） */
  public startWeaponResearch(weapon: WeaponType): void {
    if (this.screen !== 'playing' || this.victory || this.defeat) return;
    const normWeapon = normalizeWeaponType(weapon);
    const smith = this.buildings.find((b) => b.nationId === 0 && b.type === 'blacksmith' && b.completed);
    const playerEra = this.getNationEra(0);
    const smithName = getBuildingDisplayName('blacksmith', (smith?.era ?? playerEra) as EraIndex);
    if (!smith) {
      this.showToast(`完成した${smithName}が必要です。`, 'error');
      gameAudio.play('ui_invalid', 'GameEngine.startWeaponResearch(工房・鍛冶屋未建)');
      return;
    }
    const state = this.weaponResearch;
    if (state.queue.some((q) => normalizeWeaponType(q.weapon) === normWeapon)) {
      this.showToast(`${GAME_CONFIG.weapons[normWeapon].name}はすでに研究中です。`, 'info');
      gameAudio.play('ui_invalid', 'GameEngine.startWeaponResearch(研究中)');
      return;
    }
    const curLv = this.getWeaponLevel(0, normWeapon);
    const nextLv = curLv + 1;
    const maxEraLv = getEraDef(playerEra).maxResearchLevel;
    if (nextLv > maxEraLv) {
      const reqEra = Math.min(5, Math.max(0, nextLv - 1)) as EraIndex;
      this.showToast(`Lv${nextLv}の研究には宮廷を${getEraDef(reqEra).name}へ進める必要があります。`, 'error');
      gameAudio.play('ui_invalid', 'GameEngine.startWeaponResearch(時代不足)');
      return;
    }
    const tier = GAME_CONFIG.weaponResearch.tiers[normWeapon].find((t) => t.level === nextLv);
    if (!tier) {
      this.showToast(`${GAME_CONFIG.weapons[normWeapon].name}は最大レベルです。`, 'info');
      return;
    }
    if (!this.cheatFlags.infiniteBuild) {
      for (const [k, v] of Object.entries(tier.cost) as Array<[ResourceKey, number]>) {
        if ((v ?? 0) > 0 && this.resources[k] < (v ?? 0)) {
          const jp: Record<ResourceKey, string> = { gold: '金', food: '食糧', wood: '木', stone: '石' };
          this.showToast(`${jp[k]}が足りません（必要：${v}）。`, 'error');
          gameAudio.play('econ_insufficient', 'GameEngine.startWeaponResearch(資源不足)');
          return;
        }
      }
      for (const [k, v] of Object.entries(tier.cost) as Array<[ResourceKey, number]>) {
        if ((v ?? 0) > 0) this.deductFromNationStorage(0, k, v);
      }
    }
    state.queue.push({
      id: `wr_${this.trainingSeq++}`,
      weapon: normWeapon,
      targetLevel: nextLv,
      remainingHours: tier.hours,
      totalHours: tier.hours,
    });
    gameAudio.play('build_start', 'GameEngine.startWeaponResearch');
    this.showToast(`${tier.unitName}（${tier.era}・Lv${nextLv}）の研究を開始しました。`, 'info');
    this.emitSnapshot(true);
  }

  private stepWeaponResearch(dtHours: number): void {
    // プレイヤー国
    if (this.weaponResearch.queue.length > 0) {
      const smith = this.buildings.find((b) => b.nationId === 0 && b.type === 'blacksmith' && b.completed);
      const smithStats = getEraBuildingStats('blacksmith', (smith?.era ?? 0) as EraIndex);
      const bonus = this.getNationEraBonus(0);
      const speedMult = smithStats.researchSpeedMult * bonus.researchSpeedMult;
      const head = this.weaponResearch.queue[0];
      head.remainingHours -= dtHours * speedMult;
      if (head.remainingHours <= 0) {
        this.weaponResearch.queue.shift();
        const normW = normalizeWeaponType(head.weapon);
        const nextLv = Math.max(this.getWeaponLevel(0, normW), head.targetLevel);
        this.weaponResearch.levels[normW] = nextLv;
        if (normW === 'sword') this.weaponResearch.levels.spear = nextLv;
        this.refreshNationSoldierAttackStats(0, normW);
        this.civStats.researchDone += 1;
        // ver.0.30：工房・鍛冶屋を開くまで黄色い完了アイコンを表示するため未閲覧キューへ追加
        this.pendingResearchReveal.push({ weapon: normW, level: nextLv });
        const tier = GAME_CONFIG.weaponResearch.tiers[normW].find((t) => t.level === nextLv);
        const smithName = getBuildingDisplayName('blacksmith', (smith?.era ?? this.getNationEra(0)) as EraIndex);
        this.triggerAchievement(
          `研究完了：${tier?.unitName ?? GAME_CONFIG.weapons[normW].name}`,
          `${tier?.era ?? ''}・Lv${nextLv}（${tier?.traitLabel ?? '新装備'}）`,
          '#f59e0b'
        );
        this.showToast(
          `${tier?.unitName ?? GAME_CONFIG.weapons[normW].name}（Lv${nextLv}）の研究が完了しました。${smithName}を開いて確認してください。`,
          'success'
        );
        this.snapshotDirty = true;
      }
    }
    // 他国
    for (const nat of this.nations) {
      if (nat.isPlayer || nat.defeated || !nat.weaponResearch || nat.weaponResearch.queue.length === 0) {
        continue;
      }
      const smith = this.buildings.find((b) => b.nationId === nat.id && b.type === 'blacksmith' && b.completed);
      const smithStats = getEraBuildingStats('blacksmith', (smith?.era ?? 0) as EraIndex);
      const bonus = this.getNationEraBonus(nat.id);
      const head = nat.weaponResearch.queue[0];
      head.remainingHours -= dtHours * smithStats.researchSpeedMult * bonus.researchSpeedMult;
      if (head.remainingHours <= 0) {
        nat.weaponResearch.queue.shift();
        const normW = normalizeWeaponType(head.weapon);
        const nextLv = Math.max(this.getWeaponLevel(nat.id, normW), head.targetLevel);
        nat.weaponResearch.levels[normW] = nextLv;
        if (normW === 'sword') nat.weaponResearch.levels.spear = nextLv;
        this.refreshNationSoldierAttackStats(nat.id, normW);
        const tier = GAME_CONFIG.weaponResearch.tiers[normW].find((t) => t.level === nextLv);
        this.pushEnemyActionLog(
          nat,
          '内政',
          `${tier?.unitName ?? GAME_CONFIG.weapons[normW].name}の研究（Lv${nextLv}）を完了。`
        );
      }
    }
  }

  /** 訓練所（兵舎）の「召集」：出陣中を除く全兵士を兵舎の庭（10名重ならず）に整列させ、超過分は門外へ並べる */
  public rallySoldiersAtBarracks(buildingId: string): void {
    if (this.screen !== 'playing' || this.victory || this.defeat || !this.map) return;
    const barrack = this.buildings.find(
      (b) => b.id === buildingId && b.nationId === 0 && b.type === 'barracks' && b.completed
    );
    if (!barrack) return;
    const soldiers = this.citizens.filter(
      (c) => c.nationId === 0 && c.job === 'soldier' && !c.isDeployed
    );
    if (soldiers.length === 0) {
      this.showToast('召集できる待機中の兵士がいません。', 'info');
      gameAudio.play('ui_invalid', 'GameEngine.rallySoldiersAtBarracks(兵士なし)');
      return;
    }
    const door = this.getBuildingDoorWorld(barrack);
    const localSpots = getBarracksCourtyardLocalSpots();

    soldiers.forEach((s, idx) => {
      let rx: number;
      let rz: number;
      if (idx < localSpots.length) {
        // 兵舎の庭の中（最大10名、重ならず壁や塀の上には立たない）
        const sp = localSpots[idx];
        const wp = buildingLocalToWorld(barrack, sp.x, sp.z, this.map!.size);
        rx = wp.wx;
        rz = wp.wz;
      } else {
        // 庭に入りきらない11人目以降は門の外に整列
        const ov = getBarracksOverflowWorldSpot(barrack, idx - localSpots.length, this.map!.size);
        rx = ov.wx;
        rz = ov.wz;
      }
      s.rallyBarrackId = barrack.id;
      s.rallySpotX = rx;
      s.rallySpotZ = rz;
      s.rallyTimerHours = GAME_CONFIG.military.rallyDurationHours;
      s.isSleepingInside = false;
      s.isSleepingOutside = false;
      s.rig.root.visible = true;
      s.status = '召集整列';
      s.destination = idx < localSpots.length ? '兵舎の庭（整列）' : '兵舎門外（整列）';
      this.clearCitizenRoute(s);
      if (Math.hypot(s.rig.root.position.x - door.wx, s.rig.root.position.z - door.wz) < 0.2) {
        s.rig.root.position.set(door.wx, barrack.baseHeight, door.wz);
      }
    });
    gameAudio.play('build_complete', 'GameEngine.rallySoldiersAtBarracks');
    this.showToast(`兵士${soldiers.length}名を召集しました（30分間整列）。`, 'success');
    this.emitSnapshot(true);
  }

  // === 侵略コントロール API ===

  public setInvasionPlanningMode(enabled: boolean): void {
    if (this.screen !== 'playing' || this.victory) return;
    this.invasionPlanningMode = enabled;
    if (enabled) {
      if (this.activeBuildType) this.selectBuildType(null, true);
      this.selectedCitizenId = null;
      this.selectedBuildingId = null;
      this.showToast('敵の建物をクリックして侵略対象に追加してください。', 'info');
    }
    gameAudio.play(enabled ? 'ui_confirm' : 'ui_cancel', 'GameEngine.setInvasionPlanningMode');
    this.emitSnapshot(true);
  }

  public toggleInvasionTarget(buildingId: string): void {
    const b = this.buildings.find((x) => x.id === buildingId);
    if (!b || b.nationId === 0) return;
    const idx = this.invasionTargetIds.indexOf(buildingId);
    if (idx >= 0) this.invasionTargetIds.splice(idx, 1);
    else this.invasionTargetIds.push(buildingId);
    gameAudio.play('ui_confirm', 'GameEngine.toggleInvasionTarget');
    this.emitSnapshot(true);
  }

  public reorderInvasionTargets(fromIdx: number, toIdx: number): void {
    if (
      fromIdx < 0 ||
      toIdx < 0 ||
      fromIdx >= this.invasionTargetIds.length ||
      toIdx >= this.invasionTargetIds.length ||
      fromIdx === toIdx
    ) {
      return;
    }
    const [item] = this.invasionTargetIds.splice(fromIdx, 1);
    this.invasionTargetIds.splice(toIdx, 0, item);
    gameAudio.play('ui_confirm', 'GameEngine.reorderInvasionTargets');
    this.emitSnapshot(true);
  }

  public clearInvasionTargets(): void {
    this.invasionTargetIds = [];
    gameAudio.play('ui_cancel', 'GameEngine.clearInvasionTargets');
    this.emitSnapshot(true);
  }

  public setInvasionDeployCount(count: number): void {
    const avail = this.getAvailablePlayerSoldiersCount();
    this.invasionDeployCount = Math.max(1, Math.min(Math.max(1, avail), count));
    this.emitSnapshot(true);
  }

  public setAttackFormation(formation: FormationType): void {
    this.attackFormation = formation;
    gameAudio.play('ui_confirm', 'GameEngine.setAttackFormation');
    this.emitSnapshot(true);
  }

  public setDefenseFormation(formation: FormationType): void {
    this.defenseFormation = formation;
    if (this.activeBattle && this.activeBattle.defenderNationId === 0 && this.activeBattle.phase === 'forming') {
      this.activeBattle.defenderFormation = formation;
      this.recomputeBattleSlots(this.activeBattle);
    }
    gameAudio.play('ui_confirm', 'GameEngine.setDefenseFormation');
    this.emitSnapshot(true);
  }

  public setAttackMarchStyle(style: MarchStyle): void {
    this.attackMarchStyle = style;
    for (const s of this.squads) {
      if (s.nationId === 0 && s.order !== 'defend' && s.order !== 'intercept') {
        s.marchStyle = style;
      }
    }
    gameAudio.play('ui_confirm', 'GameEngine.setAttackMarchStyle');
    this.showToast(`侵攻行軍を「${GAME_CONFIG.marchStyles[style].name}」に変更しました。`, 'info');
    this.emitSnapshot(true);
  }

  public setDefenseMarchStyle(style: MarchStyle): void {
    this.defenseMarchStyle = style;
    for (const s of this.squads) {
      if (s.nationId === 0 && (s.order === 'defend' || s.order === 'intercept')) {
        s.marchStyle = style;
      }
    }
    gameAudio.play('ui_confirm', 'GameEngine.setDefenseMarchStyle');
    this.showToast(`防衛行軍を「${GAME_CONFIG.marchStyles[style].name}」に変更しました。`, 'info');
    this.emitSnapshot(true);
  }

  public setSoldierMoveCommandMode(enabled: boolean): void {
    if (this.screen !== 'playing' || this.victory) return;
    const sel = this.selectedCitizenId ? this.citizens.find((c) => c.id === this.selectedCitizenId) : null;
    if (enabled && (!sel || sel.nationId !== 0 || sel.job !== 'soldier')) return;
    this.soldierMoveCommandMode = enabled;
    if (enabled) {
      if (this.activeBuildType) this.selectBuildType(null, true);
      this.invasionPlanningMode = false;
      this.showToast(`${sel!.name}の移動先マップ地点をクリック／タップしてください。`, 'info');
    }
    gameAudio.play(enabled ? 'ui_confirm' : 'ui_cancel', 'GameEngine.setSoldierMoveCommandMode');
    this.emitSnapshot(true);
  }

  public commandCitizenMove(citizenId: string, wx: number, wz: number): void {
    const c = this.citizens.find((x) => x.id === citizenId);
    if (!c || c.nationId !== 0 || c.job !== 'soldier') return;
    const safe = this.snapWalkableWorld(wx, wz);
    c.manualOrder = 'move';
    c.manualTargetX = safe.wx;
    c.manualTargetZ = safe.wz;
    c.manualTargetId = null;
    c.rallyTimerHours = 0;
    c.rallyBarrackId = null;
    c.isSleepingInside = false;
    c.isSleepingOutside = false;
    c.rig.root.visible = true;
    c.status = '進軍中';
    c.destination = `指定地点へ移動(${Math.round(safe.wx)}, ${Math.round(safe.wz)})`;
    this.clearCitizenRoute(c);
    this.soldierMoveCommandMode = false;
    gameAudio.play('ui_confirm', 'GameEngine.commandCitizenMove');
    this.showToast(`${c.name}に単独移動を命令しました。`, 'info');
    this.emitSnapshot(true);
  }

  public commandCitizenHold(citizenId: string): void {
    const c = this.citizens.find((x) => x.id === citizenId);
    if (!c || c.nationId !== 0 || c.job !== 'soldier') return;
    c.manualOrder = 'hold';
    c.manualTargetX = c.rig.root.position.x;
    c.manualTargetZ = c.rig.root.position.z;
    c.manualTargetId = null;
    c.rallyTimerHours = 0;
    c.rallyBarrackId = null;
    c.isSleepingInside = false;
    c.isSleepingOutside = false;
    c.rig.root.visible = true;
    c.status = '警戒中';
    c.destination = '現在地待機（個別命令）';
    this.clearCitizenRoute(c);
    this.soldierMoveCommandMode = false;
    gameAudio.play('ui_confirm', 'GameEngine.commandCitizenHold');
    this.showToast(`${c.name}に現在地での迎撃・待機を命令しました。`, 'info');
    this.emitSnapshot(true);
  }

  public clearCitizenManualOrder(citizenId: string): void {
    const c = this.citizens.find((x) => x.id === citizenId);
    if (!c || c.nationId !== 0) return;
    c.manualOrder = null;
    c.manualTargetId = null;
    this.soldierMoveCommandMode = false;
    this.clearCitizenRoute(c);
    gameAudio.play('ui_confirm', 'GameEngine.clearCitizenManualOrder');
    this.showToast(`${c.name}を自動・部隊指揮に戻しました。`, 'info');
    this.emitSnapshot(true);
  }

  public chargeBattle(): void {
    if (!this.activeBattle || this.activeBattle.phase !== 'forming') return;
    if (this.activeBattle.attackerNationId !== 0 && this.activeBattle.defenderNationId !== 0) return;
    this.activeBattle.phase = 'engaging';
    gameAudio.play('mil_deploy', 'GameEngine.chargeBattle');
    this.showToast('全軍突撃！決戦が始まりました！', 'info');
    this.emitSnapshot(true);
  }

  public launchInvasion(): void {
    if (this.screen !== 'playing' || this.victory || this.defeat || !this.map) return;
    this.invasionTargetIds = this.invasionTargetIds.filter((id) =>
      this.buildings.some((b) => b.id === id && b.nationId !== 0)
    );
    if (this.invasionTargetIds.length === 0) {
      this.showToast('侵略対象の敵建物を1つ以上選んでください。', 'error');
      gameAudio.play('ui_invalid', 'GameEngine.launchInvasion(目標未選択)');
      return;
    }
    // 仕様書7：出陣できるのは訓練を終えた「兵士」だけ（雑兵は不可）
    const idleSoldiers = this.citizens.filter(
      (c) => c.nationId === 0 && c.job === 'soldier' && !c.isDeployed
    );
    if (idleSoldiers.length === 0) {
      this.showToast('出陣できる訓練済みの兵士がいません。', 'error');
      gameAudio.play('ui_invalid', 'GameEngine.launchInvasion(兵士不足)');
      return;
    }
    const firstTgt = this.buildings.find((b) => b.id === this.invasionTargetIds[0]);
    if (firstTgt && hasTrucePair(this.truces, 0, firstTgt.nationId, this.totalGameHours)) {
      const targetNation = this.nations.find((n) => n.id === firstTgt.nationId);
      this.showToast(`${targetNation?.name ?? '相手国'}とは停戦中のため攻撃できません。`, 'error');
      gameAudio.play('ui_invalid', 'GameEngine.launchInvasion(停戦中)');
      return;
    }
    if (firstTgt) {
      const routeCheck = findAttackRouteToBuilding(
        this.map,
        this.buildingByIdMap,
        0,
        idleSoldiers[0].rig.root.position.x,
        idleSoldiers[0].rig.root.position.z,
        firstTgt,
        this.canEnterBuildingTile,
        this.isBlockedFromCapitalCarrierRoad
      );
      if (!routeCheck.reachable) {
        this.showToast('目標地点へ到達できません。橋を架けてください。', 'error');
        gameAudio.play('ui_invalid', 'GameEngine.launchInvasion(到達不能)');
        return;
      }
    }

    const sendCount = Math.min(idleSoldiers.length, Math.max(1, this.invasionDeployCount));
    const chosenSoldiers = idleSoldiers.slice(0, sendCount);
    for (const s of chosenSoldiers) {
      s.isDeployed = true;
      s.rallyTimerHours = 0;
      s.rallyBarrackId = null;
      s.isSleepingInside = false;
      s.isSleepingOutside = false;
      s.rig.root.visible = true;
      s.status = '進軍中';
      this.clearCitizenRoute(s);
    }
    this.invasionActive = true;
    this.invasionPlanningMode = false;
    gameAudio.play('mil_deploy', 'GameEngine.launchInvasion');
    if (firstTgt) {
      const targetNation = this.nations.find((n) => n.id === firstTgt.nationId);
      // 仕様書9：開戦登録＋部隊Aへ侵攻命令（決戦は相手守備軍が経路に立っている時のみ自動発生）
      this.declareWar(0, firstTgt.nationId);
      const tc = this.getBuildingWorldCenter(firstTgt);
      this.upsertPlayerSquadFromSoldiers('A', chosenSoldiers, 'advance', {
        targetType: 'building',
        targetId: firstTgt.id,
        targetLabel: `${targetNation?.name ?? '敵国'}の${GAME_CONFIG.buildings[firstTgt.type].name}`,
        targetWx: tc.wx,
        targetWz: tc.wz,
        formation: this.attackFormation,
        marchStyle: this.attackMarchStyle,
      });
      this.showToast(`兵士${sendCount}名が出陣しました！（進軍中）`, 'success');
      this.notifyAiWorldEvent(
        '開戦・侵攻',
        `自国が${targetNation?.name ?? '敵国'}へ兵士${sendCount}名で侵攻を開始`
      );
      this.queueWarUpdateEvent(`自国が${targetNation?.name ?? '敵国'}へ${sendCount}名で侵攻を開始`);
    } else {
      this.showToast(`兵士${sendCount}名が出陣しました！`, 'success');
    }
    this.emitSnapshot(true);
  }

  public retreatInvasion(): void {
    if (!this.invasionActive) return;
    if (this.activeBattle && this.activeBattle.attackerNationId === 0) {
      this.clearActiveBattle();
    }
    for (const c of this.citizens) {
      if (c.nationId === 0 && c.isDeployed) {
        c.isDeployed = false;
        c.battleRole = 'none';
        c.combatTargetId = null;
        c.status = '警戒中';
        c.destination = '兵舎・帰還';
        this.clearCitizenRoute(c);
      }
    }
    this.invasionActive = false;
    gameAudio.play('ui_cancel', 'GameEngine.retreatInvasion');
    this.showToast('全軍に撤退を命じました。', 'info');
    this.emitSnapshot(true);
  }

  public toggleMute(): void {
    gameAudio.setMuted(!gameAudio.muted);
    this.emitSnapshot(true);
  }

  public clearSelectedCitizen(): void {
    this.soldierMoveCommandMode = false;
    if (this.selectedCitizenId !== null) {
      this.selectedCitizenId = null;
      this.selectionRing.visible = false;
      this.manualTargetRing.visible = false;
      this.emitSnapshot(true);
    }
  }

  public clearSelectedBuilding(): void {
    if (this.selectedBuildingId !== null) {
      this.selectedBuildingId = null;
      this.buildingSelRing.visible = false;
      this.emitSnapshot(true);
    }
  }

  public setRealSecondsPerGameHour(seconds: number): void {
    this.realSecondsPerGameHour = Math.max(5, Math.min(120, seconds));
    gameAudio.play('ui_confirm', 'GameEngine.setRealSecondsPerGameHour');
    this.emitSnapshot(true);
  }

  public resetCameraView(): void {
    this.azimuthDesired = GAME_CONFIG.camera.initialAzimuth;
    this.frustumDesired =
      this.screen === 'title' ? GAME_CONFIG.camera.titleFrustumSize : GAME_CONFIG.camera.initialFrustumSize;
    if (this.hasPlayerCapital()) this.focusPlayerCapital();
    else gameAudio.play('ui_confirm', 'GameEngine.resetCameraView');
  }

  public focusPlayerCapital(): void {
    const cap = this.buildings.find((b) => b.nationId === 0 && b.type === 'capital');
    if (!cap || !this.map) return;
    const half = this.map.size / 2;
    this.camTargetDesired.x = cap.originX + cap.size / 2 - half;
    this.camTargetDesired.z = cap.originZ + cap.size / 2 - half;
    gameAudio.play('ui_confirm', 'GameEngine.focusPlayerCapital');
  }

  public focusWorldPos(wx: number, wz: number): void {
    this.camTargetDesired.x = wx;
    this.camTargetDesired.z = wz;
    gameAudio.play('ui_confirm', 'GameEngine.focusWorldPos');
  }

  public setSwapQE(enabled: boolean): void {
    this.swapQE = enabled;
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem('flame_spear_swap_qe', enabled ? 'true' : 'false');
      }
    } catch {
      // ignore storage errors
    }
    this.emitSnapshot(true);
  }

  public getSwapQE(): boolean {
    return this.swapQE;
  }

  // === セーブ／ロード エクスポート・インポート（仕様書5：IndexedDB） ===

  public exportSaveData(): SavedGameData | null {
    if (!this.map || this.screen !== 'playing') return null;
    const cal = this.getCalendar();
    const tileStates: SavedTileDelta[] = [];
    for (let i = 0; i < this.map.tiles.length; i++) {
      const t = this.map.tiles[i];
      if (t.road !== 'none' || t.buildingId !== null || t.nationId !== -1 || t.isRiver) {
        tileStates.push({
          idx: i,
          height: t.height,
          waterHeight: t.waterHeight,
          biome: t.biome,
          surface: t.surface,
          isRiver: t.isRiver,
          slope: t.slope,
          buildable: t.buildable,
          buildingId: t.buildingId,
          nationId: t.nationId,
          road: t.road,
          roadNationId: t.roadNationId,
          waterKind: t.waterKind,
          development: t.development,
          resourceAmount: t.resourceAmount,
        });
      }
    }

    const buildings: SavedBuilding[] = this.buildings.map((b) => ({
      id: b.id,
      type: b.type,
      nationId: b.nationId,
      originX: b.originX,
      originZ: b.originZ,
      size: b.size,
      sizeX: b.sizeX,
      sizeZ: b.sizeZ,
      rotation: b.rotation,
      baseHeight: b.baseHeight,
      hp: b.hp,
      maxHp: b.maxHp,
      progressHours: b.progressHours,
      totalBuildHours: b.totalBuildHours,
      completed: b.completed,
      productionTimerHours: b.productionTimerHours,
      storedResource: b.storedResource,
      storedAmount: b.storedAmount,
      activeTreeId: b.activeTreeId,
      activeTreeProgressHours: b.activeTreeProgressHours,
      regrowthTimerHours: b.regrowthTimerHours,
      paidCost: b.paidCost ? { ...b.paidCost } : undefined,
      wasFreeBuild: b.wasFreeBuild,
      gateOpen: b.gateOpen,
      storedResources: b.storedResources ? { ...b.storedResources } : undefined,
      wallMask: b.wallMask,
      ballistaCooldownHours: b.ballistaCooldownHours,
      fishingBoats: b.fishingBoats ? b.fishingBoats.map((fb) => ({ ...fb })) : undefined,
      legacyHouse2x2: b.legacyHouse2x2,
      suppliedResources: b.suppliedResources ? { ...b.suppliedResources } : undefined,
      supplyExempt: b.supplyExempt,
      era: b.era,
      upgradingToEra: b.upgradingToEra,
      upgradeRemainingHours: b.upgradeRemainingHours,
      upgradeTotalHours: b.upgradeTotalHours,
    }));

    const citizens: SavedCitizen[] = this.citizens.map((c) => ({
      id: c.id,
      name: c.name,
      nationId: c.nationId,
      job: c.job,
      weaponType: c.weaponType,
      hp: c.hp,
      maxHp: c.maxHp,
      atk: c.atk,
      def: c.def,
      weapon: c.weapon,
      armor: c.armor,
      status: c.status,
      destination: c.destination,
      homeBuildingId: c.homeBuildingId,
      workBuildingId: c.workBuildingId,
      slotIndex: c.slotIndex,
      x: c.rig.root.position.x,
      y: c.rig.root.position.y,
      z: c.rig.root.position.z,
      rotY: c.rig.root.rotation.y,
      baseX: c.baseX,
      baseZ: c.baseZ,
      targetX: c.targetX,
      targetZ: c.targetZ,
      waitTimer: c.waitTimer,
      phase: c.phase,
      headYaw: c.headYaw,
      headYawTarget: c.headYawTarget,
      isSleepingInside: c.isSleepingInside,
      isSleepingOutside: c.isSleepingOutside,
      morale: c.morale,
      skillLv: c.skillLv,
      carryingResource: c.carryingResource,
      carryingAmount: c.carryingAmount,
      carrySourceId: c.carrySourceId,
      carryDestId: c.carryDestId,
      carrierPhase: c.carrierPhase,
      carrierWorkTimerHours: c.carrierWorkTimerHours,
      carrierWorkTotalHours: c.carrierWorkTotalHours,
      carrierPendingAmount: c.carrierPendingAmount,
      isDeployed: c.isDeployed,
      attackCooldownSec: c.attackCooldownSec,
      workProgressHours: c.workProgressHours,
      workPhase: c.workPhase,
      workTargetId: c.workTargetId,
      workTargetX: c.workTargetX,
      workTargetZ: c.workTargetZ,
      workCarryResource: c.workCarryResource,
      workCarryAmount: c.workCarryAmount,
      rallyTimerHours: c.rallyTimerHours,
      rallyBarrackId: c.rallyBarrackId,
      rallySpotX: c.rallySpotX,
      rallySpotZ: c.rallySpotZ,
      squadId: c.squadId,
      plunderAmount: c.plunderAmount,
      plunderResource: c.plunderResource,
      fullness: c.fullness,
      carriedFood: c.carriedFood,
      buyMarketId: c.buyMarketId,
      buyStallIndex: c.buyStallIndex,
      manualOrder: c.manualOrder,
      manualTargetX: c.manualTargetX,
      manualTargetZ: c.manualTargetZ,
      manualTargetId: c.manualTargetId,
      stationedTowerId: c.stationedTowerId,
      stationedTowerSlot: c.stationedTowerSlot,
      xp: c.xp,
      veteranRank: c.veteranRank,
      kills: c.kills,
    }));

    return {
      version: GAME_CONFIG.version,
      seed: this.map.seed,
      savedAtMs: Date.now(),
      year: cal.year,
      month: cal.month,
      day: cal.day,
      hour: cal.hour,
      minute: cal.minute,
      totalGameHours: this.totalGameHours,
      realSecondsPerGameHour: this.realSecondsPerGameHour,
      speedIndex: this.speedIndex,
      lastNonZeroSpeedIndex: this.lastNonZeroSpeedIndex,
      resources: { ...this.resources },
      population: this.getPlayerPopulationCount(),
      immigrantQueue: this.immigrantQueue.map((item) => ({ ...item })),
      trainingQueue: this.trainingQueue.map((t) => ({ ...t })),
      weaponResearch: {
        levels: { ...this.weaponResearch.levels },
        queue: this.weaponResearch.queue.map((q) => ({ ...q })),
      },
      pendingResearchReveal: this.pendingResearchReveal.map((r) => ({ ...r })),
      eraPolicies: Object.fromEntries(
        Object.entries(this.eraPolicies).map(([nid, map]) => [nid, { ...map }])
      ),
      pendingPolicyChoiceEra: this.pendingPolicyChoiceEra,
      boostCooldownHours: this.boostCooldownHours,
      civStats: { ...this.civStats },
      lastMealSlotKey: this.lastMealSlotKey,
      attackFormation: this.attackFormation,
      defenseFormation: this.defenseFormation,
      attackMarchStyle: this.attackMarchStyle,
      defenseMarchStyle: this.defenseMarchStyle,
      dailyResourceNetHistory: this.dailyResourceNetHistory.map((d) => ({ ...d })),
      dayStartResources: { ...this.dayStartResources },
      dayConstructionSpent: { ...this.dayConstructionSpent },
      lastCompletedDayIndex: this.lastCompletedDayIndex,
      buildingSeq: this.buildingSeq,
      trainingSeq: this.trainingSeq,
      citizenSeq: this.citizenSeq,
      nations: this.nations.map((n) => ({
        ...n,
        aiActionQueue: n.aiActionQueue ? [...n.aiActionQueue] : undefined,
      })),
      buildings,
      citizens,
      mapGenVersion: 2,
      savedTerrain: encodeTerrainForSave(this.map),
      tileStates,
      decorItems: this.terrainVisuals?.getDecorStateSnapshot() ?? [],
      invasionActive: this.invasionActive,
      invasionTargetIds: this.invasionTargetIds.slice(),
      invasionDeployCount: this.invasionDeployCount,
      victory: this.victory,
      defeat: this.defeat,
      aiCallHistory: this.aiCallHistory.slice(0, GAME_CONFIG.ai.historyMaxEntries),
      aiCallSeq: this.aiCallSeq,
      lastAiPlanDay: this.lastAiPlanDay,
      lastAiPlayerSoldiersSnapshot: this.lastAiPlayerSoldiersSnapshot,
      wars: this.wars.map((w) => ({ ...w })),
      truces: this.truces.map((t) => ({ ...t })),
      peaceProposals: this.peaceProposals.map((p) => ({ ...p, terms: { ...p.terms } })),
      diplomaticRelations: Array.from(this.diplomaticRelations.values()).map((r) => ({
        ...r,
        tributeRefusedBy: r.tributeRefusedBy ? { ...r.tributeRefusedBy } : undefined,
        caravanRaidedBy: r.caravanRaidedBy ? { ...r.caravanRaidedBy } : undefined,
      })),
      squads: this.squads.map((s) => ({ ...s, memberIds: [...s.memberIds] })),
      chronicle: this.chronicle.slice(0, 60),
      enemyActionLogs: this.enemyActionLogs.slice(0, 200),
      enemyActionLogSeq: this.enemyActionLogSeq,
      camera: {
        targetX: this.camTarget.x,
        targetY: this.camTarget.y,
        targetZ: this.camTarget.z,
        azimuth: this.azimuth,
        frustumSize: this.frustumSize,
      },
    };
  }

  public importSaveData(data: SavedGameData): void {
    this.clearWorldObjects();
    this.screen = 'playing';
    this.victory = Boolean(data.victory);
    this.defeat = Boolean(data.defeat);

    const map = data.savedTerrain
      ? decodeTerrainFromSave(data.savedTerrain, data.seed)
      : (data.mapGenVersion ?? 1) >= 2
        ? generateMap(data.seed)
        : generateMapV1(data.seed);
    // 保存済みの地形変化・道・橋・領土・buildingIdを完全復元
    for (const d of data.tileStates) {
      const t = map.tiles[d.idx];
      if (!t) continue;
      t.height = d.height;
      t.waterHeight = d.waterHeight;
      t.biome = d.biome;
      t.surface = d.surface;
      t.isRiver = d.isRiver;
      t.isFord = false;
      t.slope = d.slope;
      t.buildable = d.buildable;
      t.buildingId = d.buildingId;
      t.nationId = d.nationId;
      t.road = d.road;
      t.roadNationId = d.roadNationId;
      if (d.waterKind) t.waterKind = d.waterKind;
      t.development = d.development ?? 0;
      t.resourceAmount = d.resourceAmount ?? 0;
    }

    // 旧セーブに存在する廃止済み9施設を移行除外（guard_post / bonfire 他）
    const ABOLISHED_TYPES = new Set<string>([
      'well',
      'teahouse',
      'shrine',
      'plaza',
      'merchant_house',
      'inn',
      'palisade',
      'guard_post',
      'bonfire',
    ]);
    const removedBuildingIds = new Set<string>();
    const keptSavedBuildings: SavedBuilding[] = [];
    for (const sb of data.buildings) {
      if (ABOLISHED_TYPES.has(sb.type as string)) {
        removedBuildingIds.add(sb.id);
      } else {
        keptSavedBuildings.push(sb);
      }
    }
    if (removedBuildingIds.size > 0) {
      for (const t of map.tiles) {
        if (t.buildingId && removedBuildingIds.has(t.buildingId)) {
          t.buildingId = null;
        }
      }
    }

    this.map = map;
    this.nations = data.nations.map((n, idx) => ({
      ...n,
      commanderName: n.commanderName ?? COMMANDER_NAMES[n.id] ?? `指揮官${n.id}`,
      commanderTrait:
        n.commanderTrait ?? COMMANDER_TRAITS[(n.id + idx) % COMMANDER_TRAITS.length],
      aiIntel: n.aiIntel ?? {},
      aiRecentEvents: n.aiRecentEvents ?? [],
      aiCommanderActions: n.aiCommanderActions ?? [],
      aiDeferredActions: n.aiDeferredActions ?? [],
      aiWarConditions: n.aiWarConditions ?? [],
      aiActionQueue: Array.isArray(n.aiActionQueue)
        ? [...n.aiActionQueue]
        : n.aiPlannedAction
          ? [n.aiPlannedAction]
          : undefined,
      carrierPassHistory: Array.isArray(n.carrierPassHistory) ? n.carrierPassHistory : [],
      plannedNaturalRoads: Array.isArray(n.plannedNaturalRoads) ? n.plannedNaturalRoads : [],
      lastRoadEvalDay: n.lastRoadEvalDay ?? 0,
      lastFoodConsumeDay: n.lastFoodConsumeDay ?? 0,
    }));
    this.buildings = [];
    this.trainingQueue = data.trainingQueue.map((t) => ({ ...t }));
    this.weaponResearch = data.weaponResearch
      ? {
          levels: {
            sword: Math.max(data.weaponResearch.levels?.sword ?? 0, data.weaponResearch.levels?.spear ?? 0),
            spear: Math.max(data.weaponResearch.levels?.sword ?? 0, data.weaponResearch.levels?.spear ?? 0),
            bow: data.weaponResearch.levels?.bow ?? 0,
          },
          queue: Array.isArray(data.weaponResearch.queue)
            ? data.weaponResearch.queue.map((q) => ({ ...q, weapon: normalizeWeaponType(q.weapon) }))
            : [],
        }
      : { levels: { sword: 0, spear: 0, bow: 0 }, queue: [] };
    this.pendingResearchReveal = Array.isArray(data.pendingResearchReveal)
      ? data.pendingResearchReveal.map((r) => ({ weapon: normalizeWeaponType(r.weapon), level: r.level }))
      : [];
    this.eraPolicies = {};
    if (data.eraPolicies) {
      for (const [nid, polMap] of Object.entries(data.eraPolicies)) {
        this.eraPolicies[Number(nid)] = { ...polMap };
      }
    }
    this.pendingPolicyChoiceEra = data.pendingPolicyChoiceEra ?? null;
    this.boostCooldownHours = data.boostCooldownHours ?? 0;
    this.civStats = data.civStats
      ? { ...data.civStats }
      : { upgradesDone: 0, buildingsBuilt: 0, researchDone: 0, enemiesDefeated: 0, resourcesPlundered: 0 };
    this.worldPopups = [];
    this.researchRevealModal = null;
    this.lastMealSlotKey = data.lastMealSlotKey ?? '';
    this.buildingSeq = data.buildingSeq;
    this.trainingSeq = data.trainingSeq;
    this.citizenSeq = data.citizenSeq;
    this.totalGameHours = data.totalGameHours;
    this.realSecondsPerGameHour = data.realSecondsPerGameHour;
    this.speedIndex = data.speedIndex;
    this.lastNonZeroSpeedIndex = data.lastNonZeroSpeedIndex || 1;
    this.resources = { ...data.resources };
    this.immigrantQueue = (data.immigrantQueue ?? []).map((item) => ({ ...item }));
    this.attackFormation = data.attackFormation ?? 'line';
    this.defenseFormation = data.defenseFormation ?? 'line';
    this.attackMarchStyle = data.attackMarchStyle ?? 'vanguard_screen';
    this.defenseMarchStyle = data.defenseMarchStyle ?? 'defense_line';
    this.soldierMoveCommandMode = false;
    this.dailyResourceNetHistory = Array.isArray(data.dailyResourceNetHistory)
      ? data.dailyResourceNetHistory.map((d) => ({ ...d }))
      : [];
    this.dayStartResources = data.dayStartResources
      ? { ...data.dayStartResources }
      : { ...this.resources };
    this.dayConstructionSpent = data.dayConstructionSpent
      ? { ...data.dayConstructionSpent }
      : { gold: 0, food: 0, wood: 0, stone: 0 };
    this.lastCompletedDayIndex =
      data.lastCompletedDayIndex ?? Math.floor(this.totalGameHours / 24);
    this.activeBattle = null;
    this.activeBuildType = null;
    this.buildRotation = 0;
    this.lockedPlacement = null;
    this.hoverPlacement = null;
    this.clearRoadBatch();
    this.inspectionOverlayVisible = false;
    this.inspectionGroup.visible = false;
    this.invasionPlanningMode = false;
    this.invasionActive = data.invasionActive;
    this.invasionTargetIds = data.invasionTargetIds.slice();
    this.invasionDeployCount = data.invasionDeployCount;
    this.aiCallHistory = Array.isArray(data.aiCallHistory)
      ? data.aiCallHistory.slice(0, GAME_CONFIG.ai.historyMaxEntries)
      : [];
    this.aiCallSeq = data.aiCallSeq ?? (this.aiCallHistory.length > 0 ? Math.max(...this.aiCallHistory.map((h) => h.id)) + 1 : 1);
    this.lastAiPlanDay = data.lastAiPlanDay ?? Math.floor(this.totalGameHours / 24);
    this.lastAiPlayerSoldiersSnapshot = data.lastAiPlayerSoldiersSnapshot ?? 0;
    this.aiCallInFlight = false;
    this.recentWorldEvents = [];
    this.wars = Array.isArray(data.wars) ? data.wars.map((w) => ({ ...w })) : [];
    this.truces = Array.isArray(data.truces) ? data.truces.map((t) => ({ ...t })) : [];
    this.peaceProposals = Array.isArray(data.peaceProposals)
      ? data.peaceProposals.map((p) => ({ ...p, terms: { ...p.terms } }))
      : [];
    this.diplomaticRelations.clear();
    if (Array.isArray(data.diplomaticRelations)) {
      for (const r of data.diplomaticRelations) {
        this.diplomaticRelations.set(r.pairKey, {
          ...r,
          tributeRefusedBy: r.tributeRefusedBy ? { ...r.tributeRefusedBy } : undefined,
          caravanRaidedBy: r.caravanRaidedBy ? { ...r.caravanRaidedBy } : undefined,
        });
      }
    }
    this.nationSpecialties.clear();
    this.activeWorldEvent = null;
    this.lastDiplomaticDailyDay = Math.floor(this.totalGameHours / 24);
    this.nextWorldEventHour = this.totalGameHours + 28;
    this.squads = Array.isArray(data.squads)
      ? data.squads.map((s) => ({ ...s, memberIds: [...s.memberIds] }))
      : [];
    this.chronicle = Array.isArray(data.chronicle) ? data.chronicle.slice(0, 60) : [];
    this.chronicleSeq =
      this.chronicle.length > 0 ? Math.max(...this.chronicle.map((c) => c.id)) + 1 : 1;
    this.enemyActionLogs = Array.isArray(data.enemyActionLogs)
      ? data.enemyActionLogs.slice(0, 200)
      : [];
    this.enemyActionLogSeq =
      data.enemyActionLogSeq ??
      (this.enemyActionLogs.length > 0 ? Math.max(...this.enemyActionLogs.map((l) => l.id)) + 1 : 1);
    this.freeCapitalUsedPlayer = keptSavedBuildings.some((b) => b.nationId === 0 && b.type === 'capital');
    this.freeLumberUsedPlayer = keptSavedBuildings.some((b) => b.nationId === 0 && b.type === 'lumber');
    this.freeWoodYardUsedPlayer = keptSavedBuildings.some((b) => b.nationId === 0 && b.type === 'wood_yard');
    this.freeStoneYardUsedPlayer = keptSavedBuildings.some((b) => b.nationId === 0 && b.type === 'stone_yard');
    this.playerAutoBuildAccum = 0;
    this.warUpdateInFlight = false;
    this.pendingWarEvents = [];
    this.lastSeason = this.getSeasonName();

    const maxAniso = this.renderer ? this.renderer.capabilities.getMaxAnisotropy() : 1;
    this.terrainVisuals = createTerrainVisuals(map, maxAniso, this.lastSeason, (nid) => this.getNationEra(nid));
    this.terrainVisuals.setTreesVisible(true);
    this.worldGroup.add(this.terrainVisuals.root);
    if (data.decorItems.length > 0) {
      this.terrainVisuals.restoreDecorState(data.decorItems);
    }
    this.terrainVisuals.rebuildRoads();
    this.terrainVisuals.rebuildBorders();

    // 建物を回転込みで復元（旧セーブデータの2x2民家・旧農場は互換維持し定員のみ3人に揃える）
    const halfMap = map.size / 2;
    for (const sb of keptSavedBuildings) {
      const palette = GAME_CONFIG.nations[sb.nationId] ?? GAME_CONFIG.nations[0];
      const legacyHouse2x2 = sb.legacyHouse2x2 ?? (sb.type === 'house' && sb.size === 2);
      const span = getBuildingWorldSpan(sb.type, sb.size, sb.rotation ?? 0, sb.sizeX, sb.sizeZ);
      const wx = sb.originX + span.spanX / 2 - halfMap;
      const wz = sb.originZ + span.spanZ / 2 - halfMap;
      const normStoredRes: ResourceKey | null =
        sb.type === 'wood_yard' ? 'wood' : sb.type === 'stone_yard' ? 'stone' : sb.storedResource;
      const inst: BuildingInstance = {
        ...sb,
        sizeX: sb.sizeX ?? span.localX,
        sizeZ: sb.sizeZ ?? span.localZ,
        rotation: sb.rotation ?? 0,
        storedResource: normStoredRes,
        regrowthTimerHours: sb.regrowthTimerHours ?? 0,
        gateOpen: sb.gateOpen ?? true,
        storedResources: sb.storedResources ? { ...sb.storedResources } : undefined,
        wallMask: sb.wallMask ?? 0,
        ballistaCooldownHours: sb.ballistaCooldownHours ?? 0,
        fishingBoats: sb.fishingBoats ? sb.fishingBoats.map((fb) => ({ ...fb })) : undefined,
        legacyHouse2x2,
        suppliedResources: sb.suppliedResources ? { ...sb.suppliedResources } : undefined,
        supplyExempt: sb.supplyExempt ?? (sb.completed ? true : false),
      };
      if (inst.type === 'fishery' && inst.completed && !inst.fishingBoats) {
        inst.fishingBoats = this.createInitialFishingBoats(
          inst.id,
          inst.nationId,
          inst.baseHeight,
          inst.originX,
          inst.originZ,
          inst.rotation
        );
      }
      if (inst.completed) {
        const built = buildVoxelBuilding(
          inst.type,
          this.sharedMats,
          palette.bannerHex,
          palette.roofAccentHex,
          inst.wallMask ?? 0,
          Boolean(inst.legacyHouse2x2),
          (inst.era ?? this.getNationEra(inst.nationId)) as EraIndex
        );
        built.group.position.set(wx, inst.baseHeight, wz);
        built.group.rotation.y = (inst.rotation * Math.PI) / 2;
        this.tagBuildingMeshes(built.group, inst.id);
        inst.soldierSpots = built.soldierSpots;
        this.buildingGroup.add(built.group);
        this.buildingMeshes.set(inst.id, built.group);
      } else {
        const scaffold = buildScaffolding(
          span.localX,
          this.sharedMats,
          span.localZ,
          (inst.era ?? this.getNationEra(inst.nationId)) as EraIndex
        );
        scaffold.position.set(wx, inst.baseHeight, wz);
        scaffold.rotation.y = (inst.rotation * Math.PI) / 2;
        this.tagBuildingMeshes(scaffold, inst.id);
        this.buildingGroup.add(scaffold);
        this.buildingMeshes.set(inst.id, scaffold);
      }
      this.buildings.push(inst);
      this.buildingByIdMap.set(inst.id, inst);
    }

    // 城壁の接続bitmaskと漁船メッシュをロード後に再構築
    for (const b of this.buildings) {
      if (!b.completed) continue;
      if (b.type === 'wall') {
        const mask = this.computeWallMaskAt(b.originX, b.originZ, b.nationId);
        if (mask !== (b.wallMask ?? 0)) {
          b.wallMask = mask;
          const oldMesh = this.buildingMeshes.get(b.id);
          if (oldMesh) {
            const pos = oldMesh.position.clone();
            const rot = oldMesh.rotation.y;
            disposeGroupGeometries(oldMesh);
            this.buildingGroup.remove(oldMesh);
            const pal = GAME_CONFIG.nations[b.nationId] ?? GAME_CONFIG.nations[0];
            const rebuilt = buildVoxelBuilding(
              'wall',
              this.sharedMats,
              pal.bannerHex,
              pal.roofAccentHex,
              mask,
              false,
              (b.era ?? this.getNationEra(b.nationId)) as EraIndex
            );
            rebuilt.group.position.copy(pos);
            rebuilt.group.rotation.y = rot;
            this.tagBuildingMeshes(rebuilt.group, b.id);
            this.buildingGroup.add(rebuilt.group);
            this.buildingMeshes.set(b.id, rebuilt.group);
          }
        }
      } else if (b.type === 'fishery') {
        this.syncFisheryBoatMeshes(b);
      }
    }

    // 住民・兵士を重複排除して完全復元（仕様書7：表示される人数と人口を常に一致）
    const seenCitizenIds = new Set<string>();
    for (const sc of data.citizens) {
      if (seenCitizenIds.has(sc.id)) continue;
      seenCitizenIds.add(sc.id);
      const palette = GAME_CONFIG.nations[sc.nationId] ?? GAME_CONFIG.nations[0];
      const wLv = sc.job === 'soldier' ? Math.max(1, this.getWeaponLevel(sc.nationId, sc.weaponType)) : 1;
      const rig = createHumanRig(
        sc.job,
        palette.bannerHex,
        sc.weaponType,
        wLv,
        this.getNationEra(sc.nationId)
      );
      rig.hitbox.userData.citizenId = sc.id;
      rig.root.position.set(sc.x, sc.y, sc.z);
      rig.root.rotation.y = sc.rotY;
      rig.root.visible = !sc.isSleepingInside;
      rig.setCarrying(sc.carryingAmount > 0 || (sc.workCarryAmount ?? 0) > 0);
      this.actorGroup.add(rig.root);

      const actor: CitizenActor = {
        id: sc.id,
        name: sc.name,
        nationId: sc.nationId,
        rig,
        job: sc.job,
        weaponType: sc.weaponType,
        hp: sc.hp,
        maxHp: sc.maxHp,
        atk: sc.atk,
        def: sc.def,
        weapon: sc.weapon,
        armor: sc.armor,
        status: sc.status,
        destination: sc.destination,
        homeBuildingId: sc.homeBuildingId && removedBuildingIds.has(sc.homeBuildingId) ? null : sc.homeBuildingId,
        workBuildingId: sc.workBuildingId && removedBuildingIds.has(sc.workBuildingId) ? null : sc.workBuildingId,
        slotIndex: sc.slotIndex,
        baseX: sc.baseX,
        baseZ: sc.baseZ,
        targetX: sc.targetX,
        targetZ: sc.targetZ,
        waitTimer: sc.waitTimer,
        phase: sc.phase,
        headYaw: sc.headYaw,
        headYawTarget: sc.headYawTarget,
        isSleepingInside: sc.isSleepingInside,
        isSleepingOutside: sc.isSleepingOutside,
        morale: sc.morale,
        skillLv: sc.skillLv,
        routeGoalX: sc.x,
        routeGoalZ: sc.z,
        routeGoalValid: false,
        routePath: [],
        routeIndex: 0,
        routeRecheckHours: 0,
        routeUnreachable: false,
        routeUnreachableReason: null,
        routeAllowIdsKey: '',
        activeMoveGoalX: sc.x,
        activeMoveGoalZ: sc.z,
        activeMoveSimClock: -999,
        routeBestRemainingDist: Infinity,
        routeStallHours: 0,
        movedLastStep: false,
        carryingResource: sc.carryingResource,
        carryingAmount: sc.carryingAmount,
        carrySourceId: sc.carrySourceId,
        carryDestId: sc.carryDestId,
        carrierPhase: sc.carrierPhase ?? (sc.carryingAmount > 0 ? 'to_dest' : 'idle'),
        carrierWorkTimerHours: sc.carrierWorkTimerHours ?? 0,
        carrierWorkTotalHours: sc.carrierWorkTotalHours ?? 0,
        carrierPendingAmount: sc.carrierPendingAmount ?? 0,
        workPhase: sc.workPhase ?? 'idle',
        workProgressHours: sc.workProgressHours ?? 0,
        workTargetId: sc.workTargetId ?? null,
        workTargetX: sc.workTargetX ?? sc.x,
        workTargetZ: sc.workTargetZ ?? sc.z,
        workCarryResource: sc.workCarryResource ?? null,
        workCarryAmount: sc.workCarryAmount ?? 0,
        isDeployed: sc.isDeployed,
        attackCooldownSec: sc.attackCooldownSec,
        attackAnimTimer: 0,
        rallyTimerHours: sc.rallyTimerHours ?? 0,
        rallyBarrackId: sc.rallyBarrackId ?? null,
        rallySpotX: sc.rallySpotX ?? sc.x,
        rallySpotZ: sc.rallySpotZ ?? sc.z,
        patrolTimer: 1.5,
        stuckTimer: 0,
        stuckAnchorX: sc.x,
        stuckAnchorZ: sc.z,
        stuckElapsedHours: 0,
        stuckRetryCount: 0,
        avoidSign: sc.slotIndex % 2 === 0 ? 1 : -1,
        battleRole: 'none',
        combatTargetId: null,
        squadId: sc.squadId ?? null,
        plunderAmount: sc.plunderAmount ?? 0,
        plunderResource: sc.plunderResource ?? null,
        isScouting: false,
        scoutTargetNationId: null,
        scoutTimerHours: 0,
        spottedTimerHours: 0,
        spotterTimerHours: 0,
        lastSeenEnemyX: 0,
        lastSeenEnemyZ: 0,
        hasLastSeenEnemy: false,
        headSweepPhase: Math.random() * Math.PI * 2,
        spotFrameMesh: null,
        fullness: sc.fullness ?? (85 + Math.random() * 15),
        carriedFood: sc.carriedFood ?? 5,
        buyMarketId: sc.buyMarketId ?? null,
        buyStallIndex: sc.buyStallIndex ?? -1,
        buyTimerHours: 0,
        merchantStallIndex: -1,
        manualOrder: sc.manualOrder === 'move' || sc.manualOrder === 'hold' ? sc.manualOrder : null,
        manualTargetX: sc.manualTargetX ?? sc.x,
        manualTargetZ: sc.manualTargetZ ?? sc.z,
        manualTargetId: sc.manualTargetId ?? null,
        stationedTowerId: sc.stationedTowerId ?? null,
        stationedTowerSlot: sc.stationedTowerSlot ?? -1,
        lastJobChangeHour: 0,
        routeMemory: new Map(),
        xp: sc.xp ?? 0,
        veteranRank: sc.veteranRank ?? 0,
        kills: sc.kills ?? 0,
      };
      this.citizens.push(actor);
    }

    this.recomputeTileDevelopment();
    // ロード直後にも入れない場所・閉じ込められた人を外へ自動転送し、全建物の点の到達検証と経路再構築を実施
    this.rescueTrappedCitizens();
    this.validateAllBuildingsPointsReachable('ロード時');
    this.invalidateAllCitizenRoutes();

    // 視点（角度・拡大率・位置）を完全復元
    this.camTarget.set(data.camera.targetX, data.camera.targetY, data.camera.targetZ);
    this.camTargetDesired.copy(this.camTarget);
    this.azimuth = data.camera.azimuth;
    this.azimuthDesired = data.camera.azimuth;
    this.frustumSize = data.camera.frustumSize;
    this.frustumDesired = data.camera.frustumSize;
    // ロード時は新規案内チュートリアルを表示しない
    this.isNewGameGuidePending = false;
    this.updateCameraTransform(1);
    this.updateLighting();
    gameAudio.play('sys_save_load', 'GameEngine.importSaveData（ロード完了）');
    this.showToast(`セーブデータを読み込みました（${data.year}年${data.month}月${data.day}日）。`, 'success');
    this.emitSnapshot(true);
  }

  // === ワールド読み込み・リセット ===

  private loadWorld(seed: string, targetScreen: 'title' | 'playing'): void {
    this.screen = targetScreen;
    this.victory = false;
    this.clearWorldObjects();

    const map = generateMap(seed);
    this.map = map;
    this.nations = [];
    this.buildings = [];
    this.trainingQueue = [];
    this.weaponResearch = { levels: { sword: 0, spear: 0, bow: 0 }, queue: [] };
    this.pendingResearchReveal = [];
    this.researchRevealModal = null;
    this.lastMealSlotKey = '';
    this.buildingSeq = 1;
    this.trainingSeq = 1;
    this.citizenSeq = 1;
    this.selectedCitizenId = null;
    this.selectedBuildingId = null;
    this.selectedGroundTile = null;
    this.freeCapitalUsedPlayer = false;
    this.freeLumberUsedPlayer = false;
    this.freeWoodYardUsedPlayer = false;
    this.freeStoneYardUsedPlayer = false;
    this.playerAutoBuildAccum = 0;
    this.enemyActionLogs = [];
    this.enemyActionLogSeq = 1;
    this.overlayPauseDepth = 0;
    this.titleAnimTimeSec = 0;
    this.selectionRing.visible = false;
    this.buildingSelRing.visible = false;
    if (this.visionConeMesh) this.visionConeMesh.visible = false;
    this.totalGameHours = GAME_CONFIG.time.initialHour;
    this.speedIndex = 0;
    this.lastNonZeroSpeedIndex = 1;
    this.simAccumulator = 0;
    this.resources = { ...GAME_CONFIG.economy.initialResources };
    this.immigrantQueue = [];
    this.attackFormation = 'line';
    this.defenseFormation = 'line';
    this.attackMarchStyle = 'vanguard_screen';
    this.defenseMarchStyle = 'defense_line';
    this.soldierMoveCommandMode = false;
    this.dayStartResources = { ...this.resources };
    this.dayConstructionSpent = { gold: 0, food: 0, wood: 0, stone: 0 };
    this.lastCompletedDayIndex = Math.floor(this.totalGameHours / 24);
    this.dailyResourceNetHistory = [];
    this.inspectionOverlayVisible = false;
    this.inspectionGroup.visible = false;
    this.activeBattle = null;
    this.activeBuildType = null;
    this.buildRotation = 0;
    this.lockedPlacement = null;
    this.hoverPlacement = null;
    if (targetScreen === 'title') {
      this.azimuth = GAME_CONFIG.camera.initialAzimuth;
      this.azimuthDesired = GAME_CONFIG.camera.initialAzimuth;
      this.frustumSize = GAME_CONFIG.camera.titleFrustumSize;
      this.frustumDesired = GAME_CONFIG.camera.titleFrustumSize;
    }
    this.clearRoadBatch();
    this.invasionPlanningMode = false;
    this.invasionActive = false;
    this.invasionTargetIds = [];
    this.invasionDeployCount = 1;
    this.eraPolicies = {};
    this.pendingPolicyChoiceEra = null;
    this.boostCooldownHours = 0;
    this.civStats = {
      upgradesDone: 0,
      buildingsBuilt: 0,
      researchDone: 0,
      enemiesDefeated: 0,
      resourcesPlundered: 0,
    };
    this.roadBuiltCount = 0;
    this.nextActionCycleIdx = 0;
    this.worldPopups = [];
    this.lastSeason = this.getSeasonName();

    const maxAniso = this.renderer ? this.renderer.capabilities.getMaxAnisotropy() : 1;
    this.terrainVisuals = createTerrainVisuals(
      map,
      maxAniso,
      this.lastSeason,
      (nid) => this.getNationEra(nid)
    );
    this.worldGroup.add(this.terrainVisuals.root);
    this.terrainVisuals.setTreesVisible(true);

    const focus = map.capitalSpots[0] ?? { x: map.size / 2, z: map.size / 2 };
    const half = map.size / 2;
    const fx = focus.x + 2.5 - half;
    const fz = focus.z + 2.5 - half;
    this.camTarget.set(fx, 2.5, fz);
    this.camTargetDesired.set(fx, 2.5, fz);
    this.azimuthDesired = GAME_CONFIG.camera.initialAzimuth;
    this.azimuth = GAME_CONFIG.camera.initialAzimuth;
    this.frustumDesired =
      targetScreen === 'title' ? GAME_CONFIG.camera.titleFrustumSize : GAME_CONFIG.camera.initialFrustumSize;
    this.frustumSize = this.frustumDesired;

    if (targetScreen === 'title') {
      const sample = buildVoxelBuilding('capital', this.sharedMats, 0xeab308, 0xd4a438, 0, false, 0);
      const t = map.tiles[getTileIndex(focus.x + 2, focus.z + 2, map.size)];
      sample.group.position.set(fx, t.height, fz);
      this.buildingGroup.add(sample.group);

      this.spawnInitialPopulation(fx, t.height, fz, GAME_CONFIG.economy.initialPopulation);
      const demoWeapons: WeaponType[] = ['sword', 'spear', 'bow'];
      for (let i = 0; i < 3; i++) {
        this.spawnSoldierAt(0, fx + (i - 1) * 1.15, t.height, fz + 2.9, null, demoWeapons[i]);
      }
    }

    this.lastLitHour = -999;
    this.labelsDirty = true;
    this.snapshotDirty = true;
  }

  private clearWorldObjects(): void {
    if (this.terrainVisuals) {
      this.worldGroup.remove(this.terrainVisuals.root);
      this.terrainVisuals.dispose();
      this.terrainVisuals = null;
    }
    this.buildingMeshes.forEach((g) => {
      disposeGroupGeometries(g);
      this.buildingGroup.remove(g);
    });
    this.buildingMeshes.clear();
    this.boatMeshes.forEach((g) => {
      disposeGroupGeometries(g);
      this.worldGroup.remove(g);
    });
    this.boatMeshes.clear();
    for (const bp of this.ballistaProjectiles) {
      bp.mesh.geometry.dispose();
      (bp.mesh.material as THREE.Material).dispose();
      this.fxGroup.remove(bp.mesh);
    }
    this.ballistaProjectiles = [];
    this.fallReturnCache.clear();
    this.buildingByIdMap.clear();
    while (this.buildingGroup.children.length > 0) {
      const child = this.buildingGroup.children[0];
      disposeGroupGeometries(child);
      this.buildingGroup.remove(child);
    }
    for (const c of this.citizens) {
      if (c.spotFrameMesh) this.actorGroup.remove(c.spotFrameMesh);
      c.rig.dispose();
    }
    for (const car of this.tradeCaravans) {
      car.rig.dispose();
    }
    this.tradeCaravans = [];
    this.diplomaticRelations.clear();
    this.nationSpecialties.clear();
    this.activeWorldEvent = null;
    this.caravanSpawnAccumHours = 0;
    this.lastDiplomaticDailyDay = -1;
    this.nextWorldEventHour = 36;
    this.domesticMarketGoldAccum = 0;
    while (this.actorGroup.children.length > 0) {
      this.actorGroup.remove(this.actorGroup.children[0]);
    }
    while (this.fxGroup.children.length > 0) {
      this.fxGroup.remove(this.fxGroup.children[0]);
    }
    for (const s of this.slashes) {
      (s.mesh.material as THREE.Material).dispose();
    }
    this.projectiles = [];
    this.slashes = [];
    this.citizens = [];
    this.activeCitizenSet.clear();
    this.scratchCitizens.length = 0;
    this.scratchSoldiers.length = 0;
    this.scratchCapByNation.clear();
    this.selectedCitizenId = null;
    this.selectedBuildingId = null;
    this.selectedRockId = null;
    this.selectedGroundTile = null;
    this.soldierMoveCommandMode = false;
    this.selectionRing.visible = false;
    this.manualTargetRing.visible = false;
    this.buildingSelRing.visible = false;
    this.selectedRangeRing.visible = false;
    if (this.visionConeMesh) this.visionConeMesh.visible = false;
    this.popAnimations.clear();
    this.rescueLogs = [];
    this.stuckRelocateCount = 0;
    this.pointOccupancy.clear();
    this.pointQueueLists.clear();
    this.unreachableWorkTargets.clear();
    this.lastTacticalLogHours.clear();
    this.periodicRescueTimerHours = 0;
    this.aiCallHistory = [];
    this.aiCallSeq = 1;
    this.lastAiPlanDay = -99;
    this.aiCallInFlight = false;
    this.lastAiPlayerSoldiersSnapshot = 0;
    this.recentWorldEvents = [];
    this.wars = [];
    this.truces = [];
    this.peaceProposals = [];
    this.squads = [];
    this.chronicle = [];
    this.warUpdateInFlight = false;
    this.lastWarUpdateRealMs = 0;
    this.pendingWarEvents = [];
    this.fieldJudgmentAccumHours = 0;
    this.intelUpdateAccumHours = 0;
    this.squadSeq = 1;
    this.warSeq = 1;
    this.peaceSeq = 1;
    this.chronicleSeq = 1;
    this.lastWarFoodZeroNotified.clear();
    this.lastLitHour = -999;
    this.labelsDirty = true;
    this.clearInspectionOverlay();
    this.clearPreview();
    this.clearRoadBatch();
  }

  // === 集計ヘルパー（兵士は人口の一部） ===

  private tagBuildingMeshes(group: THREE.Group, buildingId: string): void {
    group.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        obj.userData.buildingId = buildingId;
      }
    });
  }

  private hasPlayerCapital(): boolean {
    return this.buildings.some((b) => b.nationId === 0 && b.type === 'capital' && b.completed);
  }

  private hasCompletedBarracks(): boolean {
    return this.buildings.some((b) => b.nationId === 0 && b.type === 'barracks' && b.completed);
  }

  private getPlayerPopulationCount(): number {
    return this.citizens.filter((c) => c.nationId === 0).length;
  }

  private getPlayerRecruitCount(): number {
    return this.citizens.filter((c) => c.nationId === 0 && c.job === 'recruit').length;
  }

  private getPlayerSoldiersCount(): number {
    return this.citizens.filter((c) => c.nationId === 0 && c.job === 'soldier').length;
  }

  private getStorageBuildingCaps(b: BuildingInstance): ResourceAmount {
    const era = (b.era ?? this.getNationEra(b.nationId)) as EraIndex;
    const stats = getEraBuildingStats(b.type, era);
    const mult = this.getNationEraBonus(b.nationId).storageCapMult;
    return {
      gold: Math.round((stats.maxStorageBonus.gold ?? 0) * mult),
      food: Math.round((stats.maxStorageBonus.food ?? 0) * mult),
      wood: Math.round((stats.maxStorageBonus.wood ?? 0) * mult),
      stone: Math.round((stats.maxStorageBonus.stone ?? 0) * mult),
    };
  }

  private ensureStorageBuildingInit(b: BuildingInstance): ResourceAmount {
    if (b.type !== 'capital' && b.type !== 'warehouse') {
      return { gold: 0, food: 0, wood: 0, stone: 0 };
    }
    if (!b.storedResources) {
      b.storedResources = { gold: 0, food: 0, wood: 0, stone: 0 };
    }
    return {
      gold: b.storedResources.gold ?? 0,
      food: b.storedResources.food ?? 0,
      wood: b.storedResources.wood ?? 0,
      stone: b.storedResources.stone ?? 0,
    };
  }

  private getStorageBuildingFree(b: BuildingInstance, res: ResourceKey): number {
    if (!b.completed || (b.type !== 'capital' && b.type !== 'warehouse')) return 0;
    const cap = this.getStorageBuildingCaps(b)[res];
    const cur = this.ensureStorageBuildingInit(b)[res];
    return Math.max(0, cap - cur);
  }

  private isStorageBuildingFull(b: BuildingInstance): boolean {
    if (!b.completed || (b.type !== 'capital' && b.type !== 'warehouse')) return false;
    const caps = this.getStorageBuildingCaps(b);
    const cur = this.ensureStorageBuildingInit(b);
    const keys: ResourceKey[] = ['gold', 'food', 'wood', 'stone'];
    return keys.some((k) => caps[k] > 0 && cur[k] >= caps[k] - 0.01);
  }

  private syncNationResourceAggregate(nationId: number): void {
    const storages = this.buildings.filter(
      (b) => b.nationId === nationId && b.completed && (b.type === 'capital' || b.type === 'warehouse')
    );
    if (storages.length === 0) return;
    const sum: ResourceAmount = { gold: 0, food: 0, wood: 0, stone: 0 };
    for (const s of storages) {
      const sr = this.ensureStorageBuildingInit(s);
      sum.gold += sr.gold;
      sum.food += sr.food;
      sum.wood += sr.wood;
      sum.stone += sr.stone;
    }
    if (nationId === 0) {
      this.resources = sum;
    } else {
      const nat = this.nations.find((n) => n.id === nationId);
      if (nat) nat.resources = sum;
    }
  }

  private depositToStorageBuilding(b: BuildingInstance, res: ResourceKey, amount: number): number {
    if (amount <= 0 || !b.completed || (b.type !== 'capital' && b.type !== 'warehouse')) return 0;
    const sr = this.ensureStorageBuildingInit(b);
    const cap = this.getStorageBuildingCaps(b)[res];
    const space = Math.max(0, cap - sr[res]);
    const added = Math.min(space, amount);
    if (added > 0) {
      sr[res] += added;
      b.storedResources = sr;
      this.syncNationResourceAggregate(b.nationId);
    }
    return added;
  }

  private depositToNationStorage(nationId: number, res: ResourceKey, amount: number, preferredBuildingId?: string): number {
    let rem = amount;
    if (preferredBuildingId) {
      const pb = this.buildingByIdMap.get(preferredBuildingId);
      if (pb && pb.nationId === nationId) {
        rem -= this.depositToStorageBuilding(pb, res, rem);
      }
    }
    if (rem > 0) {
      const storages = this.buildings.filter(
        (b) => b.nationId === nationId && b.completed && (b.type === 'capital' || b.type === 'warehouse')
      );
      for (const s of storages) {
        if (rem <= 0) break;
        rem -= this.depositToStorageBuilding(s, res, rem);
      }
    }
    return amount - rem;
  }

  private deductFromNationStorage(nationId: number, res: ResourceKey, amount: number): number {
    if (amount <= 0) return 0;
    let rem = amount;
    const storages = this.buildings
      .filter((b) => b.nationId === nationId && b.completed && (b.type === 'capital' || b.type === 'warehouse'))
      .sort((a, b) => (a.type === 'capital' ? -1 : b.type === 'capital' ? 1 : 0));
    if (storages.length === 0) {
      if (nationId === 0) {
        const take = Math.min(this.resources[res], rem);
        this.resources[res] -= take;
        return take;
      }
      return 0;
    }
    for (const s of storages) {
      if (rem <= 0) break;
      const sr = this.ensureStorageBuildingInit(s);
      const take = Math.min(sr[res], rem);
      if (take > 0) {
        sr[res] -= take;
        s.storedResources = sr;
        rem -= take;
      }
    }
    this.syncNationResourceAggregate(nationId);
    return amount - rem;
  }

  private deductFromSpecificStorageBuilding(b: BuildingInstance, res: ResourceKey, amount: number): number {
    if (amount <= 0 || (b.type !== 'capital' && b.type !== 'warehouse')) return 0;
    const sr = this.ensureStorageBuildingInit(b);
    const take = Math.min(sr[res], amount);
    if (take > 0) {
      sr[res] -= take;
      b.storedResources = sr;
      this.syncNationResourceAggregate(b.nationId);
    }
    return take;
  }

  private getStorageCaps(): ResourceAmount {
    const cap: ResourceAmount = { gold: 0, food: 0, wood: 0, stone: 0 };
    const mult = this.getNationEraBonus(0).storageCapMult;
    for (const b of this.buildings) {
      if (b.nationId !== 0 || !b.completed) continue;
      if (b.type !== 'capital' && b.type !== 'warehouse') continue;
      const stats = getEraBuildingStats(b.type, (b.era ?? this.getNationEra(0)) as EraIndex);
      if (stats.maxStorageBonus.gold) cap.gold += Math.round(stats.maxStorageBonus.gold * mult);
      if (stats.maxStorageBonus.food) cap.food += Math.round(stats.maxStorageBonus.food * mult);
      if (stats.maxStorageBonus.wood) cap.wood += Math.round(stats.maxStorageBonus.wood * mult);
      if (stats.maxStorageBonus.stone) cap.stone += Math.round(stats.maxStorageBonus.stone * mult);
    }
    return cap;
  }

  private getHousingCap(): number {
    let total = 0;
    const pEra = this.getNationEra(0);
    for (const b of this.buildings) {
      if (b.nationId !== 0 || !b.completed) continue;
      const bEra = (b.era ?? (isBuildingAutoEraVisual(b.type) ? pEra : 0)) as EraIndex;
      total += getEraBuildingStats(b.type, bEra).housingBonus;
    }
    return total;
  }

  private getMaxSoldiers(): number {
    let total = 0;
    const pEra = this.getNationEra(0);
    for (const b of this.buildings) {
      if (b.nationId !== 0 || !b.completed) continue;
      const bEra = (b.era ?? (isBuildingAutoEraVisual(b.type) ? pEra : 0)) as EraIndex;
      total += getEraBuildingStats(b.type, bEra).maxSoldierBonus;
    }
    return total;
  }

  private getAvailablePlayerSoldiersCount(): number {
    return this.citizens.filter((c) => c.nationId === 0 && c.job === 'soldier' && !c.isDeployed)
      .length;
  }

  private getDeployedPlayerSoldiersCount(): number {
    return this.citizens.filter((c) => c.nationId === 0 && c.job === 'soldier' && c.isDeployed)
      .length;
  }

  private getJobCounts(): { counts: Record<AssignableJob, number>; unemployed: number } {
    const counts: Record<AssignableJob, number> = {
      farmer: 0,
      lumberjack: 0,
      miner: 0,
      fisherman: 0,
      carrier: 0,
      merchant: 0,
      soldier: 0,
    };
    let unemployed = 0;
    for (const c of this.citizens) {
      if (c.nationId !== 0) continue;
      if (c.job === 'unemployed') unemployed++;
      else if (c.job === 'recruit') counts.soldier++;
      else if (c.job !== 'soldier') counts[c.job]++;
    }
    return { counts, unemployed };
  }

  private getNationBuildingUsageCount(nationId: number, type: BuildingType): number {
    let count = 0;
    for (const b of this.buildings) {
      if (b.nationId === nationId && b.type === type) count++;
    }
    return count;
  }

  private isWithinBuildingLimit(nationId: number, type: BuildingType): boolean {
    const lim = getBuildingLimit(type, this.getNationEra(nationId));
    return lim === null || this.getNationBuildingUsageCount(nationId, type) < lim;
  }

  private isWallConnectableBuilding(b: BuildingInstance | undefined | null): boolean {
    if (!b) return false;
    return (
      b.type === 'wall' ||
      b.type === 'gate_small' ||
      b.type === 'gate_large' ||
      b.type === 'watchtower'
    );
  }

  private computeWallMaskAt(tx: number, tz: number, nationId: number): number {
    if (!this.map) return 0;
    const size = this.map.size;
    const dirs: Array<[number, number, number]> = [
      [0, -1, 1],   // N
      [1, -1, 2],   // NE
      [1, 0, 4],    // E
      [1, 1, 8],    // SE
      [0, 1, 16],   // S
      [-1, 1, 32],  // SW
      [-1, 0, 64],  // W
      [-1, -1, 128] // NW
    ];
    let mask = 0;
    for (const [dx, dz, bit] of dirs) {
      const nx = tx + dx;
      const nz = tz + dz;
      if (!inBounds(nx, nz, size)) continue;
      const bid = this.map.tiles[getTileIndex(nx, nz, size)].buildingId;
      if (!bid) continue;
      const nb = this.buildingByIdMap.get(bid);
      if (nb && nb.nationId === nationId && this.isWallConnectableBuilding(nb)) {
        mask |= bit;
      }
    }
    return mask;
  }

  private refreshWallsAround(originX: number, originZ: number, spanX: number, spanZ: number): void {
    if (!this.map) return;
    const size = this.map.size;
    const visited = new Set<string>();
    for (let tz = originZ - 1; tz <= originZ + spanZ; tz++) {
      for (let tx = originX - 1; tx <= originX + spanX; tx++) {
        if (!inBounds(tx, tz, size)) continue;
        const bid = this.map.tiles[getTileIndex(tx, tz, size)].buildingId;
        if (!bid || visited.has(bid)) continue;
        visited.add(bid);
        const b = this.buildingByIdMap.get(bid);
        if (!b || b.type !== 'wall' || !b.completed) continue;
        const nextMask = this.computeWallMaskAt(b.originX, b.originZ, b.nationId);
        if (nextMask !== (b.wallMask ?? -1)) {
          b.wallMask = nextMask;
          const oldMesh = this.buildingMeshes.get(b.id);
          if (oldMesh) {
            const pos = oldMesh.position.clone();
            const rot = oldMesh.rotation.y;
            disposeGroupGeometries(oldMesh);
            this.buildingGroup.remove(oldMesh);
            const palette = GAME_CONFIG.nations[b.nationId] ?? GAME_CONFIG.nations[0];
            const built = buildVoxelBuilding(
              'wall',
              this.sharedMats,
              palette.bannerHex,
              palette.roofAccentHex,
              nextMask,
              false,
              (b.era ?? this.getNationEra(b.nationId)) as EraIndex
            );
            built.group.position.copy(pos);
            built.group.rotation.y = rot;
            this.tagBuildingMeshes(built.group, b.id);
            this.buildingGroup.add(built.group);
            this.buildingMeshes.set(b.id, built.group);
          }
        }
      }
    }
  }

  private getWorkersForBuilding(buildingId: string): CitizenActor[] {
    return this.citizens.filter(
      (c) => c.nationId === 0 && c.workBuildingId === buildingId && c.job !== 'soldier' && c.job !== 'recruit'
    );
  }

  private isPlayerFreeBuild(type: BuildingType): boolean {
    if (type === 'capital' && !this.freeCapitalUsedPlayer) return true;
    if (type === 'lumber' && !this.freeLumberUsedPlayer) return true;
    if (type === 'wood_yard' && !this.freeWoodYardUsedPlayer) return true;
    if (type === 'stone_yard' && !this.freeStoneYardUsedPlayer) return true;
    return false;
  }

  private isMountainOrSnowTile(t: TileData): boolean {
    return t.biome === 'mountain' || t.biome === 'snow' || t.surface === 'rock' || t.surface === 'snow';
  }

  private isFarmSwamp(b: BuildingInstance): boolean {
    if (!this.map || b.type !== 'farm') return false;
    const span = getBuildingWorldSpan(b.type, b.size, b.rotation, b.sizeX, b.sizeZ);
    let total = 0;
    let swamp = 0;
    for (let dz = 0; dz < span.spanZ; dz++) {
      for (let dx = 0; dx < span.spanX; dx++) {
        const tx = b.originX + dx;
        const tz = b.originZ + dz;
        if (!inBounds(tx, tz, this.map.size)) continue;
        total++;
        if (this.map.tiles[getTileIndex(tx, tz, this.map.size)].biome === 'swamp') swamp++;
      }
    }
    return total > 0 && swamp >= total * 0.5;
  }

  private isBuildingSupplyComplete(_b: BuildingInstance): boolean {
    // ver.0.28：資材供給待ちは廃止。建設決定時に保存量から直接引き、即着工する（旧セーブもそのまま進行）
    return true;
  }

  private getNationWorkSpeedMult(nationId: number): number {
    const food =
      nationId === 0
        ? this.resources.food
        : this.nations.find((n) => n.id === nationId)?.resources?.food ?? 0;
    return food <= 0 ? GAME_CONFIG.economy.starvationWorkSpeedMult : 1.0;
  }

  private getSupplyYardsInRange(
    nationId: number,
    wx: number,
    wz: number,
    resource?: 'wood' | 'stone'
  ): BuildingInstance[] {
    const r = GAME_CONFIG.economy.supplyYard.radius;
    return this.buildings.filter((b) => {
      if (b.nationId !== nationId || !b.completed) return false;
      if (resource === 'wood' && b.type !== 'wood_yard') return false;
      if (resource === 'stone' && b.type !== 'stone_yard') return false;
      if (!resource && b.type !== 'wood_yard' && b.type !== 'stone_yard') return false;
      const c = this.getBuildingWorldCenter(b);
      return Math.hypot(c.wx - wx, c.wz - wz) <= r;
    });
  }

  private recomputeTileDevelopment(): void {
    // ver.0.28：発展度の仕組みは廃止（旧呼び出し互換のため即リターン）
  }

  /** ver.0.29：毎日 8時・12時・21時に、各国の人口×1の食糧を保存量から消費（0未満にはしない） */
  private applyDailyFoodConsumption(_completedDays: number): void {
    // 互換スタブ（ver.0.29からは checkMealConsumption() が 8/12/21 時ちょうどに実行）
  }

  private checkMealConsumption(): void {
    const mealHours = GAME_CONFIG.economy.mealHours;
    const perPop = GAME_CONFIG.economy.foodPerMealPerPop;
    if (!mealHours || mealHours.length === 0 || perPop <= 0) return;

    const totalWholeHours = Math.floor(this.totalGameHours);
    const dayIdx = Math.floor(totalWholeHours / 24);
    const hourOfDay = totalWholeHours % 24;
    if (!mealHours.includes(hourOfDay)) return;

    const slotKey = `${dayIdx}_${hourOfDay}`;
    // プレイヤー国
    if (this.lastMealSlotKey !== slotKey && this.hasPlayerCapital()) {
      this.lastMealSlotKey = slotKey;
      const pop = this.getPlayerPopulationCount();
      const consume = Math.max(0, Math.round(pop * perPop));
      if (consume > 0 && this.resources.food > 0) {
        this.deductFromNationStorage(0, 'food', Math.min(this.resources.food, consume));
      }
      this.snapshotDirty = true;
    }

    // 他国
    for (const nat of this.nations) {
      if (nat.isPlayer || nat.defeated || !nat.resources) continue;
      if (nat.lastMealSlotKey === slotKey) continue;
      nat.lastMealSlotKey = slotKey;
      const pop = this.citizens.filter((c) => c.nationId === nat.id).length;
      const consume = Math.max(0, Math.round(pop * perPop));
      if (consume > 0 && nat.resources.food > 0) {
        const take = Math.min(nat.resources.food, consume);
        this.deductFromNationStorage(nat.id, 'food', take);
        nat.foodConsEvents = nat.foodConsEvents ?? [];
        nat.foodConsEvents.push({ hour: this.totalGameHours, amount: take });
      }
    }
  }

  /** ver.0.28：木材置き場に木材がある時、建設中の建物1件につき毎日木材10を消費して残り期間を0.5日分短縮 */
  private applyDailyWoodYardSpeedup(dayIndex: number, completedDays: number): void {
    const yCfg = GAME_CONFIG.economy.supplyYard;
    const costPerBld = yCfg.woodCostPerConstructingPerDay;
    const speedupHours = yCfg.speedupHoursPerDay;
    if (costPerBld <= 0 || speedupHours <= 0 || completedDays <= 0) return;

    // まず全置き場の短縮稼働フラグをリセット
    for (const b of this.buildings) {
      if (b.type === 'wood_yard') {
        b.woodYardSpeedupActive = false;
      }
    }

    const nationIds = new Set<number>();
    if (this.hasPlayerCapital()) nationIds.add(0);
    for (const n of this.nations) {
      if (!n.isPlayer && !n.defeated) nationIds.add(n.id);
    }

    for (const nId of nationIds) {
      const yards = this.buildings.filter(
        (b) => b.nationId === nId && b.completed && b.type === 'wood_yard'
      );
      if (yards.length === 0) continue;
      const constructing = this.buildings.filter(
        (b) => b.nationId === nId && !b.completed && b.totalBuildHours > 0
      );
      if (constructing.length === 0) continue;

      let spedUpAny = false;
      for (const target of constructing) {
        for (let d = 0; d < completedDays; d++) {
          if (target.progressHours >= target.totalBuildHours) break;
          const yardWithWood = yards.find((y) => y.storedAmount >= costPerBld);
          if (!yardWithWood) break;
          yardWithWood.storedAmount -= costPerBld;
          yardWithWood.woodYardSpeedupActive = true;
          yardWithWood.lastWoodYardSpeedupDay = dayIndex;
          target.progressHours = Math.min(target.totalBuildHours, target.progressHours + speedupHours);
          target.lastWoodYardSpeedupDay = dayIndex;
          spedUpAny = true;
        }
      }
      if (spedUpAny) this.snapshotDirty = true;
    }
  }

  /** ver.0.31：自然道路形成システムは廃止（建設時に直線接続へ変更） */
  private recordCarrierTilePass(_nationId: number, _tx: number, _tz: number): void {
    return;
  }

  /** ver.0.31：自然道路形成システムは廃止 */
  private evaluateNaturalRoadsForNation(_nation: NationState, _dayIndex: number): void {
    return;
  }

  private computeHousingDemandMetrics(_nationId = 0): { demandPct: number; ratePerDay: number } {
    // ver.0.28：住宅需要・自動建設は廃止
    return { demandPct: 0, ratePerDay: 0 };
  }

  private ensureHubRectsCache(): void {
    if (this.cachedHubRectsVer === this.roadNetworkVersion) return;
    this.cachedHubRectsVer = this.roadNetworkVersion;
    this.cachedHubRectsByNation.clear();
    for (const b of this.buildings) {
      if (!b.completed) continue;
      if (b.type !== 'capital' && b.type !== 'warehouse') continue;
      const span = getBuildingWorldSpan(b.type, b.size, b.rotation, b.sizeX, b.sizeZ);
      let list = this.cachedHubRectsByNation.get(b.nationId);
      if (!list) {
        list = [];
        this.cachedHubRectsByNation.set(b.nationId, list);
      }
      list.push({
        minX: b.originX - 2,
        maxX: b.originX + span.spanX + 1,
        minZ: b.originZ - 2,
        maxZ: b.originZ + span.spanZ + 1,
      });
    }
  }

  private isNearSameNationHub(tx: number, tz: number, nationId: number | undefined): boolean {
    if (nationId === undefined) return false;
    this.ensureHubRectsCache();
    const list = this.cachedHubRectsByNation.get(nationId);
    if (!list) return false;
    for (let i = 0; i < list.length; i++) {
      const r = list[i];
      if (tx >= r.minX && tx <= r.maxX && tz >= r.minZ && tz <= r.maxZ) {
        return true;
      }
    }
    return false;
  }

  private isNearCarrierHubOrAllowed(
    tx: number,
    tz: number,
    nationId: number | undefined,
    allowBuildingIds?: Set<string>
  ): boolean {
    if (allowBuildingIds && allowBuildingIds.size > 0) {
      for (const bId of allowBuildingIds) {
        const b = this.buildingByIdMap.get(bId);
        if (!b) continue;
        const span = getBuildingWorldSpan(b.type, b.size, b.rotation, b.sizeX, b.sizeZ);
        if (
          tx >= b.originX - 2 &&
          tx <= b.originX + span.spanX + 1 &&
          tz >= b.originZ - 2 &&
          tz <= b.originZ + span.spanZ + 1
        ) {
          return true;
        }
      }
    }
    return this.isNearSameNationHub(tx, tz, nationId);
  }

  private areBuildingsConnectedByRoad(src: BuildingInstance, dest: BuildingInstance): boolean {
    if (!this.map) return false;
    if (src.id === dest.id) return true;
    const canCache = src.completed && dest.completed && src.nationId === dest.nationId;
    const cacheKey = canCache
      ? src.id < dest.id
        ? `${src.nationId}:${src.id}|${dest.id}`
        : `${src.nationId}:${dest.id}|${src.id}`
      : '';
    if (canCache) {
      const hit = this.roadConnCache.get(cacheKey);
      if (hit !== undefined) return hit;
    }
    const sSpan = getBuildingWorldSpan(src.type, src.size, src.rotation, src.sizeX, src.sizeZ);
    const dSpan = getBuildingWorldSpan(dest.type, dest.size, dest.rotation, dest.sizeX, dest.sizeZ);
    const connected = areBuildingsRoadConnected(
      this.map,
      src.id,
      dest.id,
      (bid, tx, tz) => {
        const b = this.buildingByIdMap.get(bid);
        if (!b || !b.completed) return false;
        return this.canEnterBuildingTile(bid, tx, tz, b.nationId);
      },
      (bid, tx, tz) => {
        const b = this.buildingByIdMap.get(bid);
        if (!b || !b.completed) return false;
        if (b.type !== 'gate_small' && b.type !== 'gate_large') return false;
        return this.canEnterBuildingTile(bid, tx, tz, src.nationId);
      },
      { x: src.originX, z: src.originZ, spanX: sSpan.spanX, spanZ: sSpan.spanZ },
      { x: dest.originX, z: dest.originZ, spanX: dSpan.spanX, spanZ: dSpan.spanZ },
      (t) => t.buildingId === null && this.isNearSameNationHub(t.x, t.z, src.nationId)
    );
    if (canCache) {
      this.roadConnCache.set(cacheKey, connected);
    }
    return connected;
  }

  private stepStorageYards(): void {
    // ver.0.28：置き場からの着工用自動供給は廃止（日次の工期短縮 applyDailyWoodYardSpeedup へ統合）
  }

  private tryAutoBuildForNation(_nationId: number, _type: BuildingType): boolean {
    // ver.0.28：住宅需要による自動建設は廃止
    return false;
  }

  private stepHousingDemandAndAutoBuild(_dtHours: number): void {
    // ver.0.28：発展度・住宅需要・自動建設は廃止
  }

  private getEffectiveCost(type: BuildingType): Partial<ResourceAmount> {
    if (this.cheatActive && this.cheatFlags.infiniteBuild) return {};
    if (this.isPlayerFreeBuild(type)) return {};
    return getEraInitialBuildCost(type, this.getNationEra(0));
  }

  private canAfford(type: BuildingType): boolean {
    if (this.cheatActive && this.cheatFlags.infiniteBuild) return true;
    const cost = this.getEffectiveCost(type);
    if (cost.gold && this.resources.gold < cost.gold) return false;
    if (cost.food && this.resources.food < cost.food) return false;
    // ver.0.31：全建物で木材・石材の必要量を厳密に確認（不足時は建設不可）
    if (cost.wood && this.resources.wood < cost.wood) return false;
    if (cost.stone && this.resources.stone < cost.stone) return false;
    return true;
  }

  // === 道・橋の連結判定 & バッチ仮置き ===

  private isConnectedToPlayerNetwork(tx: number, tz: number, includeBatch = true): boolean {
    if (!this.map) return false;
    const size = this.map.size;
    // すでに自国領内なら無条件OK
    const t = this.map.tiles[getTileIndex(tx, tz, size)];
    if (t.nationId === 0) return true;

    const dirs = [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
      [1, 1],
      [-1, 1],
      [1, -1],
      [-1, -1],
    ];
    for (const [dx, dz] of dirs) {
      const nx = tx + dx;
      const nz = tz + dz;
      if (!inBounds(nx, nz, size)) continue;
      const nt = this.map.tiles[getTileIndex(nx, nz, size)];
      if (nt.nationId === 0) return true;
      if ((nt.road === 'road' || nt.road === 'bridge') && nt.roadNationId === 0) return true;
      if (includeBatch) {
        const key = `${nx},${nz}`;
        const bp = this.roadBatch.get(key);
        if (bp && bp.valid) return true;
      }
    }
    return false;
  }

  private validateRoadTile(type: 'road' | 'bridge', tx: number, tz: number): { valid: boolean; reason: string | null; y: number } {
    if (!this.map) return { valid: false, reason: 'マップ未読込', y: 0 };
    const size = this.map.size;
    if (!inBounds(tx, tz, size)) return { valid: false, reason: 'マップ範囲外です。', y: 0 };
    const t = this.map.tiles[getTileIndex(tx, tz, size)];
    const y = type === 'bridge'
      ? Math.max(GAME_CONFIG.map.seaLevel + 0.14, t.height + 0.12)
      : t.height + 0.08;

    if (t.buildingId !== null) return { valid: false, reason: '建物の上には敷けません。', y };
    if (t.road !== 'none') return { valid: false, reason: 'すでに道・橋があります。', y };

    const isWater = t.biome === 'water' || t.isRiver;
    if (type === 'road') {
      if (isWater) return { valid: false, reason: '道は陸地・沼地に敷きます（水上は「橋」）。', y };
      if (this.isMountainOrSnowTile(t)) return { valid: false, reason: '岩肌・雪山の上には道を敷けません。', y };
    } else {
      if (!isWater) return { valid: false, reason: '橋は水上に架けます（陸地は「道」）。', y };
    }

    if (!this.isConnectedToPlayerNetwork(tx, tz, true)) {
      return { valid: false, reason: '自国の道や領土につなげる必要があります。', y };
    }
    return { valid: true, reason: null, y };
  }

  private addTileToRoadBatch(type: 'road' | 'bridge', tx: number, tz: number): void {
    const lastValid = Array.from(this.roadBatch.values()).slice(-1)[0] ?? null;
    const addSingle = (x: number, z: number) => {
      const key = `${x},${z}`;
      if (this.roadBatch.has(key)) return;
      const res = this.validateRoadTile(type, x, z);
      this.roadBatch.set(key, { tx: x, tz: z, ...res });
    };

    if (lastValid && (lastValid.tx !== tx || lastValid.tz !== tz)) {
      // カギ括弧状（L字型）に道を建設：まずX軸方向に進み、次にZ軸方向に進む
      let cx = lastValid.tx;
      let cz = lastValid.tz;
      const stepX = tx > cx ? 1 : tx < cx ? -1 : 0;
      const stepZ = tz > cz ? 1 : tz < cz ? -1 : 0;
      while (cx !== tx) {
        cx += stepX;
        addSingle(cx, cz);
      }
      while (cz !== tz) {
        cz += stepZ;
        addSingle(cx, cz);
      }
    } else {
      addSingle(tx, tz);
    }
    this.rebuildRoadBatchPreview();
    this.snapshotDirty = true;
  }

  private clearRoadBatch(): void {
    this.roadBatch.clear();
    while (this.roadPreviewGroup.children.length > 0) {
      const m = this.roadPreviewGroup.children[0] as THREE.Mesh;
      if (m.material instanceof THREE.Material) m.material.dispose();
      this.roadPreviewGroup.remove(m);
    }
  }

  private rebuildRoadBatchPreview(): void {
    while (this.roadPreviewGroup.children.length > 0) {
      const m = this.roadPreviewGroup.children[0] as THREE.Mesh;
      if (m.material instanceof THREE.Material) m.material.dispose();
      this.roadPreviewGroup.remove(m);
    }
    if (!this.map) return;
    const half = this.map.size / 2;
    this.roadBatch.forEach((item) => {
      const mat = new THREE.MeshBasicMaterial({
        color: item.valid ? 0xfacc15 : 0xef4444,
        transparent: true,
        opacity: 0.56,
        depthWrite: false,
      });
      const mesh = new THREE.Mesh(this.roadTilePreviewGeo, mat);
      mesh.position.set(item.tx - half + 0.5, item.y, item.tz - half + 0.5);
      mesh.renderOrder = 4;
      this.roadPreviewGroup.add(mesh);
    });
  }

  private confirmRoadBatch(type: 'road' | 'bridge'): void {
    if (!this.map) return;
    const validItems = Array.from(this.roadBatch.values()).filter((x) => x.valid);
    if (validItems.length === 0) {
      this.showToast('置けるマスがありません。', 'error');
      gameAudio.play('ui_invalid', 'GameEngine.confirmRoadBatch(配置可能なし)');
      return;
    }
    const roadCostObj = getEraInitialBuildCost(type, this.getNationEra(0));
    const costPer = roadCostObj.wood ?? 1;
    const totalCost = validItems.length * costPer;
    if (this.resources.wood < totalCost) {
      this.showToast(`木が足りません（必要：${totalCost}）。`, 'error');
      gameAudio.play('econ_insufficient', 'GameEngine.confirmRoadBatch(木不足)');
      return;
    }
    this.deductFromNationStorage(0, 'wood', totalCost);
    this.dayConstructionSpent.wood += totalCost;
    for (const item of validItems) {
      const t = this.map.tiles[getTileIndex(item.tx, item.tz, this.map.size)];
      t.road = type;
      t.roadNationId = 0;
      this.terrainVisuals?.clearDecorInRect(item.tx, item.tz, 1);
    }
    this.roadBuiltCount += validItems.length;
    this.terrainVisuals?.rebuildRoads();
    this.recomputeTileDevelopment();
    this.clearRoadBatch();
    // ver.0.34：橋は水域連結を更新＆到達不能者のみ再評価、陸道は歩行中経路を壊さず次回移動から優先利用
    this.invalidateRoutesInRect(0, 0, 0, 0, type === 'bridge' ? 'bridge' : 'road');
    gameAudio.play('build_start', 'GameEngine.confirmRoadBatch');
    this.showToast(`${getBuildingDisplayName(type, this.getNationEra(0))}を${validItems.length}マス建設しました（木-${totalCost}）。`, 'success');
    this.emitSnapshot(true);
  }

  private getRoadBatchSummary(): RoadBatchSummary | null {
    if (this.activeBuildType !== 'road' && this.activeBuildType !== 'bridge') return null;
    const type = this.activeBuildType;
    const items = Array.from(this.roadBatch.values());
    const validCount = items.filter((i) => i.valid).length;
    const invalidItem = items.find((i) => !i.valid);
    const totalCostWood = validCount * (getEraInitialBuildCost(type, this.getNationEra(0)).wood ?? 1);
    return {
      type,
      count: items.length,
      validCount,
      invalidReason: invalidItem?.reason ?? null,
      totalCostWood,
      canAfford: this.resources.wood >= totalCostWood,
    };
  }

  // === 通常建物の配置検証 ===

  private validatePlacement(
    type: BuildingType,
    originX: number,
    originZ: number
  ): PlacementValidation {
    const cfg = GAME_CONFIG.buildings[type];
    const sz = cfg.size;
    const { spanX, spanZ, localX, localZ } = getBuildingWorldSpan(type, sz, this.buildRotation, cfg.sizeX, cfg.sizeZ);
    if (!this.map) {
      return {
        valid: false,
        reason: 'マップが読み込まれていません。',
        originX,
        originZ,
        size: sz,
        sizeX: localX,
        sizeZ: localZ,
        baseHeight: 0,
        rotation: this.buildRotation,
      };
    }
    const mapSize = this.map.size;
    if (originX < 0 || originZ < 0 || originX + spanX > mapSize || originZ + spanZ > mapSize) {
      return {
        valid: false,
        reason: 'マップ範囲外です。',
        originX,
        originZ,
        size: sz,
        sizeX: localX,
        sizeZ: localZ,
        baseHeight: 0,
        rotation: this.buildRotation,
      };
    }

    const mkFail = (reason: string): PlacementValidation => ({
      valid: false,
      reason,
      originX,
      originZ,
      size: sz,
      sizeX: localX,
      sizeZ: localZ,
      baseHeight: 0,
      rotation: this.buildRotation,
    });

    const relocId = this.relocatingBuildingId;
    if (!relocId) {
      const playerEra = this.getNationEra(0);
      if (!isBuildingUnlockedInEra(type, playerEra)) {
        return mkFail(`${cfg.name}は${getEraDef(getBuildingUnlockEra(type)).name}で解放されます。`);
      }
      if (!this.isWithinBuildingLimit(0, type)) {
        const lim = getBuildingLimit(type, playerEra);
        return mkFail(`${getBuildingDisplayName(type, playerEra)}の建設上限（${lim}軒）に達しています。`);
      }
      if (!this.canAfford(type)) return mkFail('木材または資源が不足しています。');
    }
    if (type !== 'capital' && !this.hasPlayerCapital()) return mkFail('先に宮廷を建設してください。');

    const existingGates = this.buildings.filter(
      (b) => (b.type === 'gate_small' || b.type === 'gate_large') && b.id !== relocId
    );

    if (type === 'fishery') {
      const { landTiles, pierTiles } = getFisheryTileRoles(originX, originZ, this.buildRotation);
      let minLandH = Infinity;
      let maxLandH = -Infinity;
      let sumLandH = 0;
      let landOutside = false;
      let landBadTerrain = false;
      let fisheryOverlap = false;
      let fisheryRoad = false;
      let pierBadWater = false;
      let fisheryBlocksGate = false;

      for (const lt of landTiles) {
        const t = this.map.tiles[getTileIndex(lt.tx, lt.tz, mapSize)];
        if (t.height < minLandH) minLandH = t.height;
        if (t.height > maxLandH) maxLandH = t.height;
        sumLandH += t.height;
        if (t.nationId !== 0) landOutside = true;
        if (t.buildingId !== null && t.buildingId !== relocId) fisheryOverlap = true;
        if (t.road !== 'none') fisheryRoad = true;
        if (t.biome === 'water' || t.isRiver || t.biome === 'swamp' || this.isMountainOrSnowTile(t)) {
          landBadTerrain = true;
        }
        for (const g of existingGates) {
          if (getGateDoorwayTiles(g, mapSize).some((d) => d.tx === lt.tx && d.tz === lt.tz)) {
            fisheryBlocksGate = true;
          }
        }
      }
      for (const pt of pierTiles) {
        const t = this.map.tiles[getTileIndex(pt.tx, pt.tz, mapSize)];
        if (t.buildingId !== null && t.buildingId !== relocId) fisheryOverlap = true;
        if (t.road !== 'none') fisheryRoad = true;
        if (t.nationId > 0) landOutside = true;
        if (t.biome !== 'water' || t.isRiver || t.waterKind === 'river') {
          pierBadWater = true;
        }
      }
      const baseHeight = Math.max(
        GAME_CONFIG.map.seaLevel,
        Math.round((sumLandH / Math.max(1, landTiles.length)) * 2) / 2
      );
      const failFish = (reason: string): PlacementValidation => ({
        ...mkFail(reason),
        baseHeight,
      });
      if (landOutside) return failFish('漁港の陸側（3×3）は自国の統治範囲内である必要があります。');
      if (fisheryOverlap) return failFish('他の建物と重なっています。');
      if (fisheryBlocksGate) return failFish('城門の出入り口を塞ぐ位置には建てられません。');
      if (fisheryRoad) return failFish('道や橋の上には建てられません。');
      if (landBadTerrain) return failFish('漁港の陸側（3×3）は平坦な陸地である必要があります。');
      if (pierBadWater) return failFish('漁港の船着場（3×2・矢印側）は海の上に重ねる必要があります（川は不可）。');
      if (maxLandH - minLandH > GAME_CONFIG.map.maxSlopeForBuilding + 1e-6) {
        return failFish('陸側の建設マス内に標高差があるため建設できません。');
      }
      return {
        valid: true,
        reason: null,
        originX,
        originZ,
        size: sz,
        sizeX: localX,
        sizeZ: localZ,
        baseHeight,
        rotation: this.buildRotation,
      };
    }

    let minH = Infinity;
    let maxH = -Infinity;
    let sumH = 0;
    let hasWater = false;
    let hasSwamp = false;
    let hasBadFarmTerrain = false;
    let hasRockOrSnow = false;
    let hasRiver = false;
    let hasOverlap = false;
    let hasRoad = false;
    let hasCarrierRoad = false;
    let outsideTerritory = false;
    let blocksGateDoor = false;

    for (let dz = 0; dz < spanZ; dz++) {
      for (let dx = 0; dx < spanX; dx++) {
        const tx = originX + dx;
        const tz = originZ + dz;
        const t = this.map.tiles[getTileIndex(tx, tz, mapSize)];
        if (t.height < minH) minH = t.height;
        if (t.height > maxH) maxH = t.height;
        sumH += t.height;
        if (t.biome === 'water') hasWater = true;
        if (t.biome === 'swamp') hasSwamp = true;
        if (this.isMountainOrSnowTile(t)) hasRockOrSnow = true;
        if (t.biome !== 'plains' && t.biome !== 'forest' && t.biome !== 'swamp') {
          hasBadFarmTerrain = true;
        }
        if (t.isRiver) hasRiver = true;
        if (t.buildingId !== null && t.buildingId !== relocId) hasOverlap = true;
        if (t.road !== 'none') hasRoad = true;
        if (type !== 'capital') {
          if (cfg.allowOutsideTerritory) {
            if (t.nationId > 0) outsideTerritory = true;
          } else if (t.nationId !== 0) {
            outsideTerritory = true;
          }
        }
        void hasCarrierRoad;
        if (type !== 'wall') {
          for (const g of existingGates) {
            const doors = getGateDoorwayTiles(g, mapSize);
            if (doors.some((d) => d.tx === tx && d.tz === tz)) {
              blocksGateDoor = true;
              break;
            }
          }
        }
      }
    }

    // 城門を置く場合、その出入り口マスに建物がないかも検証（仕様書11）
    let gateDoorBlocked = false;
    if (type === 'gate_small' || type === 'gate_large') {
      const doors = getGateDoorwayTiles(
        { type, originX, originZ, size: sz, sizeX: localX, sizeZ: localZ, rotation: this.buildRotation },
        mapSize
      );
      for (const d of doors) {
        const dt = this.map.tiles[getTileIndex(d.tx, d.tz, mapSize)];
        if (dt.buildingId !== null && dt.buildingId !== relocId) {
          gateDoorBlocked = true;
          break;
        }
      }
    }

    const baseHeight = Math.round((sumH / (spanX * spanZ)) * 2) / 2;
    const failWithH = (reason: string): PlacementValidation => ({
      ...mkFail(reason),
      baseHeight,
    });

    if (outsideTerritory) return failWithH('統治可能範囲の外には建てられません。');
    if (hasOverlap) return failWithH('他の建物と重なっています。');
    if (blocksGateDoor || gateDoorBlocked) return failWithH('城門の出入り口を塞ぐ位置には建てられません。');
    if (hasCarrierRoad) return failWithH('宮廷の扉前道（荷運び専用）の上には建てられません。');
    if (hasRoad) return failWithH('道や橋の上には建てられません。');
    if (hasWater || hasRiver) return failWithH('水域・河川の上には建てられません。');
    if (hasRockOrSnow) return failWithH('岩肌・雪山の上には建てられません。');
    if (type === 'farm') {
      if (hasBadFarmTerrain) return failWithH('農場は平原・森林・沼地の上に建設できます。');
    } else if (hasSwamp) {
      return failWithH('沼地の上には建てられません。');
    }
    if (maxH - minH > GAME_CONFIG.map.maxSlopeForBuilding + 1e-6) {
      return failWithH('建設マス内に標高差があるため建設できません。');
    }

    if (cfg.requiresNearbyTreeRadius) {
      const count =
        this.terrainVisuals?.countTreesInRadius(originX, originZ, sz, cfg.requiresNearbyTreeRadius) ?? 0;
      if (count <= 0) return failWithH(`半径${cfg.requiresNearbyTreeRadius}マス以内に木が必要です。`);
    }

    if (cfg.requiresNearbyRockRadius) {
      const count =
        this.terrainVisuals?.countRocksInRadius(originX, originZ, sz, cfg.requiresNearbyRockRadius) ?? 0;
      if (count <= 0) return failWithH(`半径${cfg.requiresNearbyRockRadius}マス以内に岩が必要です。`);
    }

    return {
      valid: true,
      reason: null,
      originX,
      originZ,
      size: sz,
      sizeX: localX,
      sizeZ: localZ,
      baseHeight,
      rotation: this.buildRotation,
    };
  }

  private placeBuilding(type: BuildingType, originX: number, originZ: number, rotation = 0): void {
    if (!this.map) return;
    const cfg = GAME_CONFIG.buildings[type];
    const check = this.validatePlacement(type, originX, originZ);
    if (!check.valid) return;

    const wasFree = this.isPlayerFreeBuild(type);
    const supplyExempt = true;
    const playerEra = this.getNationEra(0);
    const buildEra: EraIndex = isBuildingAutoEraVisual(type) ? playerEra : playerEra;
    const effCost = this.getEffectiveCost(type);
    // ver.0.28〜0.33：建設決定時に現在時代コストから全資源を差し引いて着工する
    const paidCost: Partial<ResourceAmount> = {};
    if (!wasFree && !(this.cheatActive && this.cheatFlags.infiniteBuild)) {
      for (const rk of ['gold', 'food', 'wood', 'stone'] as ResourceKey[]) {
        const amt = effCost[rk] ?? 0;
        if (amt > 0) {
          this.deductFromNationStorage(0, rk, amt);
          paidCost[rk] = amt;
          this.dayConstructionSpent[rk] += amt;
        }
      }
    }
    if (wasFree && type === 'capital') this.freeCapitalUsedPlayer = true;
    if (wasFree && type === 'lumber') this.freeLumberUsedPlayer = true;
    if (wasFree && type === 'wood_yard') this.freeWoodYardUsedPlayer = true;
    if (wasFree && type === 'stone_yard') this.freeStoneYardUsedPlayer = true;

    const id = `b_${this.buildingSeq++}`;
    const sz = cfg.size;
    const { spanX, spanZ, localX, localZ } = getBuildingWorldSpan(type, sz, rotation, cfg.sizeX, cfg.sizeZ);
    const eraBonus = this.getNationEraBonus(0);
    const baseHours = getEraInitialBuildHours(type, buildEra) * eraBonus.buildTimeMult;
    const effectiveBuildHours =
      this.cheatActive && this.cheatFlags.instantBuild ? 0 : Math.max(0, Number(baseHours.toFixed(2)));
    const instant = supplyExempt && effectiveBuildHours <= 0;
    const eraStats = getEraBuildingStats(type, buildEra);
    const effMaxHp = Math.round(eraStats.maxHp * eraBonus.buildingHpMult);

    this.terrainVisuals?.clearDecorInRect(originX, originZ, spanX, spanZ);

    for (let dz = 0; dz < spanZ; dz++) {
      for (let dx = 0; dx < spanX; dx++) {
        this.map.tiles[getTileIndex(originX + dx, originZ + dz, this.map.size)].buildingId = id;
      }
    }

    const halfMap = this.map.size / 2;
    const wx = originX + spanX / 2 - halfMap;
    const wz = originZ + spanZ / 2 - halfMap;

    const storedRes: ResourceKey | null =
      type === 'farm' || type === 'market' || type === 'fishery'
        ? 'food'
        : type === 'lumber' || type === 'wood_yard'
          ? 'wood'
          : type === 'quarry' || type === 'stone_yard'
            ? 'stone'
            : null;

    const initialStoredResources: Partial<ResourceAmount> | undefined =
      type === 'capital'
        ? { ...this.resources }
        : type === 'warehouse'
          ? { gold: 0, food: 0, wood: 0, stone: 0 }
          : undefined;

    const initialWallMask = instant && type === 'wall' ? this.computeWallMaskAt(originX, originZ, 0) : 0;

    const instance: BuildingInstance = {
      id,
      type,
      nationId: 0,
      originX,
      originZ,
      size: sz,
      sizeX: localX,
      sizeZ: localZ,
      rotation,
      baseHeight: check.baseHeight,
      hp: effMaxHp,
      maxHp: effMaxHp,
      progressHours: instant ? effectiveBuildHours : 0,
      totalBuildHours: effectiveBuildHours,
      completed: instant,
      productionTimerHours: 0,
      storedResource: storedRes,
      storedAmount: 0,
      activeTreeId: null,
      activeTreeProgressHours: 0,
      regrowthTimerHours: 0,
      paidCost,
      wasFreeBuild: wasFree,
      gateOpen: true,
      storedResources: initialStoredResources,
      wallMask: initialWallMask,
      era: buildEra,
      ballistaCooldownHours: type === 'ballista' ? 0 : undefined,
      fishingBoats:
        instant && type === 'fishery'
          ? this.createInitialFishingBoats(id, 0, check.baseHeight, originX, originZ, rotation)
          : undefined,
      suppliedResources: { wood: 0, stone: 0 },
      supplyExempt,
    };

    if (instant) {
      const built = buildVoxelBuilding(
        type,
        this.sharedMats,
        GAME_CONFIG.nations[0].bannerHex,
        GAME_CONFIG.nations[0].roofAccentHex,
        initialWallMask,
        false,
        this.getNationEra(0)
      );
      built.group.position.set(wx, check.baseHeight, wz);
      built.group.rotation.y = (rotation * Math.PI) / 2;
      this.tagBuildingMeshes(built.group, id);
      instance.soldierSpots = built.soldierSpots;
      this.buildingGroup.add(built.group);
      this.buildingMeshes.set(id, built.group);
      this.popAnimations.set(id, 0);
    } else {
      const scaffold = buildScaffolding(localX, this.sharedMats, localZ, buildEra);
      scaffold.position.set(wx, check.baseHeight, wz);
      scaffold.rotation.y = (rotation * Math.PI) / 2;
      this.tagBuildingMeshes(scaffold, id);
      this.buildingGroup.add(scaffold);
      this.buildingMeshes.set(id, scaffold);
    }

    this.buildings.push(instance);
    this.buildingByIdMap.set(instance.id, instance);

    if (instant) {
      if (this.isWallConnectableBuilding(instance)) {
        this.refreshWallsAround(originX, originZ, spanX, spanZ);
      }
      if (type === 'fishery') {
        this.syncFisheryBoatMeshes(instance);
      }
      this.recomputeTileDevelopment();
    }

    this.rescueTrappedCitizens();
    if (instance.completed && this.inspectionOverlayVisible) {
      this.validateBuildingPointsReachable(instance, '完成時');
    }
    this.invalidateRoutesInRect(originX, originZ, originX + spanX - 1, originZ + spanZ - 1, 'obstacle');

    if (type === 'capital') {
      const playerCenterX = originX + Math.floor(sz / 2);
      const playerCenterZ = originZ + Math.floor(sz / 2);
      this.nations = [
        {
          id: 0,
          name: GAME_CONFIG.nations[0].name,
          capitalCenterX: playerCenterX,
          capitalCenterZ: playerCenterZ,
          borderColor: GAME_CONFIG.nations[0].borderColor,
          isPlayer: true,
          defeated: false,
          freeCapitalUsed: true,
          commanderName: COMMANDER_NAMES[0],
          lastActionText: 'プレイヤー操作',
        },
      ];
      this.spawnEnemyNations(originX, originZ);
      assignTerritories(this.map, this.nations);
      this.territoryVersion++;
      this.terrainVisuals?.rebuildBorders();
      this.spawnInitialPopulation(wx, check.baseHeight, wz, GAME_CONFIG.economy.initialPopulation);
      this.rescueTrappedCitizens();

      this.activeBuildType = null;
      this.buildRotation = 0;
      this.lockedPlacement = null;
      this.hoverPlacement = null;
      this.clearPreview();
      this.terrainVisuals?.setGridVisible(false);
      this.speedIndex = 1;
      this.lastNonZeroSpeedIndex = 1;
      this.lastAiPlanDay = 0;
      this.lastAiPlayerSoldiersSnapshot = 0;
      this.recordWorldEvent('各国が宮廷を築き、初期配置が完了した');
      if (GAME_CONFIG.ai.apiEnabled) {
        void this.requestAiStrategicPlan('定期更新', 'ゲーム開始時の初期方針を策定', 0);
      }
      gameAudio.play('build_complete', 'GameEngine.placeBuilding(capital)');
      gameAudio.play('milestone_territory', 'GameEngine.placeBuilding(capital)');
      this.showToast('宮廷を築き、周辺4か国が同時に宮廷を築きました。時間が動き出します。', 'success');
    } else {
      gameAudio.play('build_start', 'GameEngine.placeBuilding');
      this.showToast(
        `${cfg.name}の建設予定を置きました。${wasFree ? '（無料枠を使用）' : ''}もう一度タッチで取り消せます。`,
        'info'
      );
      // 仕様書11：「決定」した後も建築画面は閉じず、続けて次の建物を置ける
      this.lockedPlacement = null;
    }

    this.emitSnapshot(true);
  }

  /** 仕様書11：建築画面を開いている間に建設予定をもう一度タッチすると取り消し＆全額返金＆無料権利復帰 */
  private cancelConstructingPlan(b: BuildingInstance): void {
    if (!this.map || b.completed || b.nationId !== 0 || b.type === 'capital') return;
    const { spanX, spanZ } = getBuildingWorldSpan(b.type, b.size, b.rotation, b.sizeX, b.sizeZ);
    for (let dz = 0; dz < spanZ; dz++) {
      for (let dx = 0; dx < spanX; dx++) {
        const t = this.map.tiles[getTileIndex(b.originX + dx, b.originZ + dz, this.map.size)];
        if (t.buildingId === b.id) t.buildingId = null;
      }
    }
    const mesh = this.buildingMeshes.get(b.id);
    if (mesh) {
      disposeGroupGeometries(mesh);
      this.buildingGroup.remove(mesh);
      this.buildingMeshes.delete(b.id);
    }
    this.buildingByIdMap.delete(b.id);
    this.buildings = this.buildings.filter((x) => x.id !== b.id);

    // 資材・無料権利を戻す（供給済みの木・石も返却）
    if (b.wasFreeBuild) {
      if (b.type === 'lumber') this.freeLumberUsedPlayer = false;
      if (b.type === 'wood_yard') this.freeWoodYardUsedPlayer = false;
      if (b.type === 'stone_yard') this.freeStoneYardUsedPlayer = false;
    }
    if (b.paidCost) {
      for (const rk of ['gold', 'food', 'wood', 'stone'] as ResourceKey[]) {
        const amt = b.paidCost[rk] ?? 0;
        if (amt > 0) {
          this.depositToNationStorage(0, rk, amt);
          this.dayConstructionSpent[rk] = Math.max(0, this.dayConstructionSpent[rk] - amt);
        }
      }
    }
    if (b.suppliedResources) {
      if (b.suppliedResources.wood) {
        this.depositToNationStorage(0, 'wood', b.suppliedResources.wood);
      }
      if (b.suppliedResources.stone) {
        this.depositToNationStorage(0, 'stone', b.suppliedResources.stone);
      }
    }
    this.recomputeTileDevelopment();
    this.invalidateRoutesInRect(b.originX, b.originZ, b.originX + spanX - 1, b.originZ + spanZ - 1, 'obstacle');
    gameAudio.play('ui_cancel', 'GameEngine.cancelConstructingPlan');
    this.showToast(
      `${GAME_CONFIG.buildings[b.type].name}の建設予定を取り消し、${b.wasFreeBuild ? '無料権利' : '資材全額'}を戻しました。`,
      'info'
    );
    this.emitSnapshot(true);
  }

  /** 仕様書12：建物の撤去（自国建物・宮廷不可・建設期間ありはUI側で確認画面を表示） */
  public demolishBuilding(buildingId: string): void {
    if (!this.map) return;
    const b = this.buildingByIdMap.get(buildingId);
    if (!b || b.nationId !== 0) return;
    if (b.type === 'capital') {
      this.showToast('宮廷は撤去できません。', 'error');
      return;
    }
    if (!b.completed) {
      this.cancelConstructingPlan(b);
      return;
    }
    const { spanX, spanZ } = getBuildingWorldSpan(b.type, b.size, b.rotation, b.sizeX, b.sizeZ);
    for (let dz = 0; dz < spanZ; dz++) {
      for (let dx = 0; dx < spanX; dx++) {
        const t = this.map.tiles[getTileIndex(b.originX + dx, b.originZ + dz, this.map.size)];
        if (t.buildingId === b.id) t.buildingId = null;
      }
    }
    const mesh = this.buildingMeshes.get(b.id);
    if (mesh) {
      disposeGroupGeometries(mesh);
      this.buildingGroup.remove(mesh);
      this.buildingMeshes.delete(b.id);
    }
    this.buildingByIdMap.delete(b.id);
    this.buildings = this.buildings.filter((x) => x.id !== b.id);
    if (this.selectedBuildingId === b.id) {
      this.selectedBuildingId = null;
      this.buildingSelRing.visible = false;
    }
    if (b.type === 'warehouse') {
      this.syncNationResourceAggregate(0);
    }
    if (b.type === 'office') {
      this.recomputeOfficeTerritories();
    }
    if (b.type === 'fishery') {
      this.removeFisheryBoatMeshes(b.id);
    }
    if (b.type === 'watchtower') {
      for (const c of this.citizens) {
        if (c.stationedTowerId === b.id) {
          c.stationedTowerId = null;
          c.stationedTowerSlot = -1;
          c.rig.root.position.y = this.getGroundHeightAtWorld(c.rig.root.position.x, c.rig.root.position.z, c.rig.root.position.y);
          this.clearCitizenRoute(c);
        }
      }
    }
    if (this.isWallConnectableBuilding(b)) {
      this.refreshWallsAround(b.originX, b.originZ, spanX, spanZ);
    }
    this.recomputeTileDevelopment();
    this.syncCitizenHomesAndJobs();
    this.releasePointsForBuilding(b.id);
    this.invalidateRoutesInRect(b.originX, b.originZ, b.originX + spanX - 1, b.originZ + spanZ - 1, 'obstacle');
    this.terrainVisuals?.rebuildBorders();
    this.labelsDirty = true;
    gameAudio.play('build_destroy', 'GameEngine.demolishBuilding');
    this.showToast(`${GAME_CONFIG.buildings[b.type].name}を撤去しました。`, 'info');
    this.emitSnapshot(true);
  }

  /** 仕様書12：道・橋タイルの即時撤去（確認画面なし） */
  public demolishRoadAt(tx: number, tz: number): boolean {
    if (!this.map) return false;
    if (!inBounds(tx, tz, this.map.size)) return false;
    const t = this.map.tiles[getTileIndex(tx, tz, this.map.size)];
    if (t.road === 'none' || (t.roadNationId !== 0 && t.roadNationId !== -1)) return false;
    const wasBridge = t.road === 'bridge';
    const label = wasBridge ? '橋' : '道';
    t.road = 'none';
    t.roadNationId = -1;
    this.terrainVisuals?.rebuildRoads();
    this.recomputeTileDevelopment();
    if (wasBridge) {
      markLandIslandsDirty();
      this.invalidateRoutesInRect(tx, tz, tx, tz, 'obstacle');
    } else {
      this.invalidateRoutesInRect(tx, tz, tx, tz, 'road');
    }
    gameAudio.play('ui_cancel', 'GameEngine.demolishRoadAt');
    this.showToast(`${label}を撤去しました。`, 'info');
    this.emitSnapshot(true);
    return true;
  }

  /** 仕様書12：役所完成時に半径15マスの無所属タイルを自国領土に追加（他国の既存領土は優先維持） */
  private claimOfficeTerritory(office: BuildingInstance): void {
    if (!this.map || office.type !== 'office' || !office.completed) return;
    const { spanX, spanZ } = getBuildingWorldSpan(office.type, office.size, office.rotation, office.sizeX, office.sizeZ);
    const cx = office.originX + spanX * 0.5;
    const cz = office.originZ + spanZ * 0.5;
    const r = GAME_CONFIG.map.officeTerritoryRadius;
    const rSq = r * r;
    const size = this.map.size;
    let claimed = 0;
    for (let z = Math.max(0, Math.floor(cz - r - 1)); z <= Math.min(size - 1, Math.ceil(cz + r + 1)); z++) {
      for (let x = Math.max(0, Math.floor(cx - r - 1)); x <= Math.min(size - 1, Math.ceil(cx + r + 1)); x++) {
        const dx = x + 0.5 - cx;
        const dz = z + 0.5 - cz;
        if (dx * dx + dz * dz > rSq) continue;
        const t = this.map.tiles[getTileIndex(x, z, size)];
        // 他国の既存統治可能範囲が優先される（無所属タイルのみ獲得）
        if (t.nationId === -1) {
          t.nationId = office.nationId;
          claimed++;
        }
      }
    }
    if (claimed > 0) {
      this.territoryVersion++;
      this.terrainVisuals?.rebuildBorders();
    }
  }

  /** 仕様書12：役所撤去時に全宮廷・残存役所から統治範囲を再構築 */
  private recomputeOfficeTerritories(): void {
    if (!this.map) return;
    const aliveNations = this.nations.filter((n) => !n.defeated);
    assignTerritories(this.map, aliveNations);
    this.territoryVersion++;
    const offices = this.buildings
      .filter((b) => b.type === 'office' && b.completed)
      .sort((a, b) => a.id.localeCompare(b.id));
    for (const off of offices) {
      this.claimOfficeTerritory(off);
    }
  }

  /** 仕様書12：戦争で役所を破壊された時、その役所の範囲・建物・居住住民を破壊側の国へ譲渡 */
  private transferOfficeTerritoryOnCapture(office: BuildingInstance, attackerNationId: number): void {
    if (!this.map) return;
    const oldOwnerId = office.nationId;
    const { spanX, spanZ } = getBuildingWorldSpan(office.type, office.size, office.rotation, office.sizeX, office.sizeZ);
    const cx = office.originX + spanX * 0.5;
    const cz = office.originZ + spanZ * 0.5;
    const r = GAME_CONFIG.map.officeTerritoryRadius;
    const rSq = r * r;
    const size = this.map.size;
    const winnerPalette = GAME_CONFIG.nations[attackerNationId] ?? GAME_CONFIG.nations[0];

    const capturedBuildingIds = new Set<string>();
    const capturedHouseIds = new Set<string>();

    for (let z = Math.max(0, Math.floor(cz - r - 1)); z <= Math.min(size - 1, Math.ceil(cz + r + 1)); z++) {
      for (let x = Math.max(0, Math.floor(cx - r - 1)); x <= Math.min(size - 1, Math.ceil(cx + r + 1)); x++) {
        const dx = x + 0.5 - cx;
        const dz = z + 0.5 - cz;
        if (dx * dx + dz * dz > rSq) continue;
        const t = this.map.tiles[getTileIndex(x, z, size)];
        if (t.nationId === oldOwnerId) {
          t.nationId = attackerNationId;
          if (t.buildingId) capturedBuildingIds.add(t.buildingId);
        }
      }
    }

    // 範囲内の建物を破壊側の所有に変更
    for (const bid of capturedBuildingIds) {
      const ob = this.buildingByIdMap.get(bid);
      if (!ob || ob.nationId !== oldOwnerId || ob.type === 'capital') continue;
      ob.nationId = attackerNationId;
      if (ob.type === 'house') capturedHouseIds.add(ob.id);
      if (ob.completed) {
        const oldM = this.buildingMeshes.get(ob.id);
        if (oldM) {
          const pos = oldM.position.clone();
          const rot = oldM.rotation.y;
          disposeGroupGeometries(oldM);
          this.buildingGroup.remove(oldM);
          const rebuilt = buildVoxelBuilding(
            ob.type,
            this.sharedMats,
            winnerPalette.bannerHex,
            winnerPalette.roofAccentHex,
            ob.wallMask ?? 0,
            Boolean(ob.legacyHouse2x2),
            (ob.era ?? this.getNationEra(attackerNationId)) as EraIndex
          );
          rebuilt.group.position.copy(pos);
          rebuilt.group.rotation.y = rot;
          this.tagBuildingMeshes(rebuilt.group, ob.id);
          ob.soldierSpots = rebuilt.soldierSpots;
          this.buildingGroup.add(rebuilt.group);
          this.buildingMeshes.set(ob.id, rebuilt.group);
        }
      }
      if (attackerNationId === 0) {
        this.invasionTargetIds = this.invasionTargetIds.filter((id) => id !== ob.id);
      }
    }

    // 獲得領土内の家に居住していた住民を破壊側の国の人にする
    for (const cit of this.citizens) {
      if (cit.nationId !== oldOwnerId || cit.job === 'soldier') continue;
      if (cit.homeBuildingId && capturedHouseIds.has(cit.homeBuildingId)) {
        cit.nationId = attackerNationId;
        cit.workBuildingId = null;
        cit.workPhase = 'idle';
        cit.carrierPhase = 'idle';
        cit.carrySourceId = null;
        cit.carryDestId = null;
        cit.buyMarketId = null;
        if (cit.job === 'recruit') {
          this.applyJobProfile(cit, 'recruit');
        }
        this.clearCitizenRoute(cit);
      }
    }

    this.syncNationResourceAggregate(oldOwnerId);
    this.syncNationResourceAggregate(attackerNationId);
    this.syncCitizenHomesAndJobs();
    this.terrainVisuals?.rebuildBorders();
    this.labelsDirty = true;
  }

  /** 敵国4か国に宮廷・農場・伐採所・兵舎・兵5人を初期配置 */
  private spawnEnemyNations(playerOriginX: number, playerOriginZ: number): void {
    if (!this.map) return;
    const enemyOrigins = findEnemyCapitalOrigins(this.map, playerOriginX, playerOriginZ);
    const szCap = GAME_CONFIG.buildings.capital.size;
    const halfMap = this.map.size / 2;

    const placeEnemyBuilding = (
      nationId: number,
      type: BuildingType,
      originX: number,
      originZ: number,
      forcedId?: string
    ): BuildingInstance => {
      const cfg = GAME_CONFIG.buildings[type];
      const sz = cfg.size;
      const map = this.map!;
      let sumH = 0;
      for (let dz = 0; dz < sz; dz++) {
        for (let dx = 0; dx < sz; dx++) {
          sumH += map.tiles[getTileIndex(originX + dx, originZ + dz, map.size)].height;
        }
      }
      const baseHeight = Math.max(GAME_CONFIG.map.seaLevel, Math.round((sumH / (sz * sz)) * 2) / 2);
      const id = forcedId ?? `enemy_${nationId}_${type}_${this.buildingSeq++}`;

      for (let dz = 0; dz < sz; dz++) {
        for (let dx = 0; dx < sz; dx++) {
          const t = map.tiles[getTileIndex(originX + dx, originZ + dz, map.size)];
          t.height = baseHeight;
          t.biome = t.biome === 'water' || t.biome === 'swamp' ? 'plains' : t.biome;
          t.isRiver = false;
          t.buildingId = id;
        }
      }
      this.terrainVisuals?.clearDecorInRect(originX, originZ, sz);

      const palette = GAME_CONFIG.nations[nationId];
      const built = buildVoxelBuilding(type, this.sharedMats, palette.bannerHex, palette.roofAccentHex, 0, false, 0);
      const wx = originX + sz / 2 - halfMap;
      const wz = originZ + sz / 2 - halfMap;
      built.group.position.set(wx, baseHeight, wz);
      this.tagBuildingMeshes(built.group, id);
      this.buildingGroup.add(built.group);
      this.buildingMeshes.set(id, built.group);

      const inst: BuildingInstance = {
        id,
        type,
        nationId,
        originX,
        originZ,
        size: sz,
        rotation: 0,
        baseHeight,
        hp: cfg.maxHp,
        maxHp: cfg.maxHp,
        progressHours: 0,
        totalBuildHours: 0,
        completed: true,
        productionTimerHours: 0,
        storedResource: null,
        storedAmount: 0,
        activeTreeId: null,
        activeTreeProgressHours: 0,
        regrowthTimerHours: 0,
        era: 0,
        soldierSpots: built.soldierSpots,
        storedResources:
          type === 'capital'
            ? { ...GAME_CONFIG.economy.initialResources }
            : type === 'warehouse'
              ? { gold: 0, food: 0, wood: 0, stone: 0 }
              : undefined,
      };
      this.buildings.push(inst);
      this.buildingByIdMap.set(inst.id, inst);
      return inst;
    };

    const findSpotNear = (cx: number, cz: number, sz: number): { x: number; z: number } => {
      const map = this.map!;
      for (let r = 5; r <= 14; r++) {
        for (let dz = -r; dz <= r; dz++) {
          for (let dx = -r; dx <= r; dx++) {
            if (Math.abs(dx) !== r && Math.abs(dz) !== r) continue;
            const ox = cx + dx;
            const oz = cz + dz;
            if (ox < 2 || oz < 2 || ox + sz > map.size - 2 || oz + sz > map.size - 2) continue;
            let ok = true;
            for (let bz = 0; bz < sz && ok; bz++) {
              for (let bx = 0; bx < sz && ok; bx++) {
                const t = map.tiles[getTileIndex(ox + bx, oz + bz, map.size)];
                if (t.buildingId !== null || t.biome === 'water' || t.isRiver || this.isMountainOrSnowTile(t)) {
                  ok = false;
                }
              }
            }
            if (ok) return { x: ox, z: oz };
          }
        }
      }
      return {
        x: Math.max(2, Math.min(map.size - sz - 2, cx + 6)),
        z: Math.max(2, Math.min(map.size - sz - 2, cz)),
      };
    };

    // 仕様書11：敵国の不変の性格（猛将・知将・謀将・守将）をランダム割り当て
    const shuffledRulePersonalities: RulePersonality[] = [...GAME_CONFIG.ai.rulePersonalities];
    for (let ri = shuffledRulePersonalities.length - 1; ri > 0; ri--) {
      const rj = Math.floor(Math.random() * (ri + 1));
      const tmp = shuffledRulePersonalities[ri];
      shuffledRulePersonalities[ri] = shuffledRulePersonalities[rj];
      shuffledRulePersonalities[rj] = tmp;
    }

    // 互換用の性格割り当て
    const shuffledPersonalities: AiPersonality[] = [...GAME_CONFIG.ai.personalities];
    const shuffledTraits: CommanderTrait[] = [...COMMANDER_TRAITS];

    enemyOrigins.forEach((origin, i) => {
      const palette = GAME_CONFIG.nations[i + 1];
      if (!palette) return;
      const rulePersonality = shuffledRulePersonalities[i % shuffledRulePersonalities.length];
      const personality = shuffledPersonalities[i % shuffledPersonalities.length];
      const commanderTrait = rulePersonality as CommanderTrait;
      const commanderName = COMMANDER_NAMES[palette.id] ?? `指揮官${palette.id}`;

      // 他国は必ずゲーム開始時に伐採場を建設し、カギ括弧状（L字型）の道で宮廷と繋ぐ
      const capPlaced = placeEnemyBuilding(palette.id, 'capital', origin.x, origin.z, `enemy_cap_${palette.id}`);
      const cx = origin.x + Math.floor(szCap / 2);
      const cz = origin.z + Math.floor(szCap / 2);

      const lumberSpot = findSpotNear(cx, cz, 3);
      const lumberBld = placeEnemyBuilding(
        palette.id,
        'lumber',
        lumberSpot.x,
        lumberSpot.z,
        `enemy_lumber_${palette.id}`
      );
      const lShapedOk = this.buildLShapedRoadBetween(
        cx,
        origin.z + szCap,
        lumberSpot.x + 1,
        lumberSpot.z + 3,
        palette.id,
        true
      );

      const newNat: NationState = {
        id: palette.id,
        name: palette.name,
        capitalCenterX: cx,
        capitalCenterZ: cz,
        borderColor: palette.borderColor,
        isPlayer: false,
        defeated: false,
        resources: { ...GAME_CONFIG.economy.initialResources },
        immigrantQueue: [],
        trainingQueue: [],
        weaponResearch: { levels: { sword: 0, spear: 0, bow: 0 }, queue: [] },
        lastMealSlotKey: '',
        lastActionText: '内政開始',
        lastAiHour: this.totalGameHours,
        lastAttackCheckDay: -1,
        cooldownUntilDay: 0,
        invasionActive: false,
        invasionTargetNationId: null,
        invasionTargetIds: [],
        attackFormation: TRAIT_MODIFIERS[commanderTrait]?.defaultFormation ?? 'line',
        defenseFormation: TRAIT_MODIFIERS[commanderTrait]?.defaultFormation ?? 'line',
        personality,
        rulePersonality,
        freeCapitalUsed: true,
        freeLumberUsed: true,
        lastDeployedDay: -1,
        retreatCooldownUntilDay: 0,
        lastBuildingDestroyedDay: -1,
        defendingActive: false,
        seenEnemySoldiers: {},
        commanderName,
        commanderTrait,
        aiStrategySummary: `${commanderName}（${rulePersonality}）が伐採所と道路を整備し内政を開始。`,
        aiThought: `${rulePersonality}として自国の木材生産基盤を整える。`,
        aiPlannedAction: 'idle',
        aiActionQueue: [],
        aiCommanderActions: [],
        aiDeferredActions: [],
        aiWarConditions: [],
        aiIntel: {},
        aiRecentEvents: [],
        aiPlannedTargetNationId: null,
        aiReason: 'ルール方式による敵国行動開始。',
        lastRallyDay: -1,
        era: 0,
        eraPolicies: {},
      };
      this.nations.push(newNat);
      if (!lShapedOk || !this.areBuildingsConnectedByRoad(capPlaced, lumberBld)) {
        this.tryAiConnectBuildingsByRoad(newNat, true);
      }

      const capBld = this.buildings.find((b) => b.nationId === palette.id && b.type === 'capital');
      if (capBld && this.map) {
        const extSpots = getCapitalGateExteriorSpots(capBld, this.map.size);
        for (let ci = 0; ci < GAME_CONFIG.enemies.initialPopulation; ci++) {
          const sp = extSpots[ci % extSpots.length];
          const civ = this.spawnCivilianActor(sp.wx, capBld.baseHeight, sp.wz, palette.id);
          if (ci < 2) {
            civ.job = 'lumberjack';
            civ.workBuildingId = lumberBld.id;
          } else if (ci < 4) {
            civ.job = 'carrier';
          }
        }
      }
    });

    // 仕様書13：全敵国の領土を確定させてから町づくり計画を生成（t.nationId 未設定でスロット0になる不具合を防止）
    if (this.map) {
      assignTerritories(this.map, this.nations);
      this.territoryVersion++;
      for (const nat of this.nations) {
        if (nat.isPlayer || nat.defeated) continue;
        const capBld = this.buildings.find((b) => b.nationId === nat.id && b.type === 'capital');
        if (!capBld) continue;
        const otherCenters = this.nations
          .filter((o) => o.id !== nat.id && !o.defeated)
          .map((o) => ({ id: o.id, cx: o.capitalCenterX, cz: o.capitalCenterZ }));
        nat.townPlan = generateTownPlan(
          this.map,
          nat.id,
          capBld,
          otherCenters,
          {
            countTreesInRadius: (ox, oz, sz, r) =>
              this.terrainVisuals?.countTreesInRadius(ox, oz, sz, r) ?? 0,
            countRocksInRadius: (ox, oz, sz, r) =>
              this.terrainVisuals?.countRocksInRadius(ox, oz, sz, r) ?? 0,
          },
          this.totalGameHours,
          this.buildings,
          nat.rulePersonality
        );
      }
    }
    void findSpotNear;
    void shuffledTraits;

    this.syncCitizenHomesAndJobs();
    this.rescueTrappedCitizens();
    this.initDiplomaticStateForCurrentNations();
    this.terrainVisuals?.rebuildTerrain(this.getSeasonName());
  }

  // === 地形・出入口・経路・移動・迂回 ===

  private getGroundHeightAtWorld(wx: number, wz: number, fallback: number): number {
    if (!this.map) return fallback;
    const size = this.map.size;
    const half = size / 2;
    const tx = Math.floor(wx + half);
    const tz = Math.floor(wz + half);
    if (!inBounds(tx, tz, size)) return fallback;
    const t = this.map.tiles[getTileIndex(tx, tz, size)];
    if (t.road === 'bridge') {
      return Math.max(GAME_CONFIG.map.seaLevel + 0.24, t.height + 0.22);
    }
    if (t.road === 'road') {
      const baseDeckY = t.height + 0.08;
      // 仕様書12：隣接する高い道への階段部分に当たり判定・段差補間を持たせる
      const cx = tx - half + 0.5;
      const cz = tz - half + 0.5;
      const lx = wx - cx; // -0.5..0.5
      const lz = wz - cz; // -0.5..0.5
      let stairY = baseDeckY;
      const dirs: Array<[number, number, number]> = [
        [1, 0, lx],
        [-1, 0, -lx],
        [0, 1, lz],
        [0, -1, -lz],
      ];
      for (const [dx, dz, proj] of dirs) {
        if (proj < 0.22) continue;
        const nx = tx + dx;
        const nz = tz + dz;
        if (!inBounds(nx, nz, size)) continue;
        const nt = this.map.tiles[getTileIndex(nx, nz, size)];
        if (nt.road !== 'road') continue;
        const diff = nt.height - t.height;
        if (diff > 0.08) {
          const frac = Math.min(1, Math.max(0, (proj - 0.22) / 0.28));
          const stepH = baseDeckY + diff * frac;
          if (stepH > stairY) stairY = stepH;
        }
      }
      return stairY;
    }
    if (t.biome === 'water' || t.isRiver) {
      return Math.max(GAME_CONFIG.map.seaLevel, t.height);
    }
    return t.height;
  }

  private isWaterBlocked(wx: number, wz: number): boolean {
    if (!this.map) return true;
    const half = this.map.size / 2;
    const tx = Math.floor(wx + half);
    const tz = Math.floor(wz + half);
    if (!inBounds(tx, tz, this.map.size)) return true;
    const t = this.map.tiles[getTileIndex(tx, tz, this.map.size)];
    if (t.road === 'bridge') return false;
    return t.biome === 'water' || t.isRiver;
  }

  private isOnRoadOrBridge(wx: number, wz: number): boolean {
    if (!this.map) return false;
    const half = this.map.size / 2;
    const tx = Math.floor(wx + half);
    const tz = Math.floor(wz + half);
    if (!inBounds(tx, tz, this.map.size)) return false;
    const t = this.map.tiles[getTileIndex(tx, tz, this.map.size)];
    return t.road === 'road' || t.road === 'bridge';
  }

  private getCompletedCapitals(): BuildingInstance[] {
    return this.buildings.filter((b) => b.type === 'capital' && b.completed);
  }

  private isBlockedFromCapitalCarrierRoad = (_tx: number, _tz: number): boolean => {
    // 仕様書12：青色の荷運び専用道は廃止
    return false;
  };

  private getCapitalCarrierRoadWorld(cap: BuildingInstance): { wx: number; wz: number; tx: number; tz: number } {
    if (!this.map) {
      return { wx: cap.originX, wz: cap.originZ, tx: cap.originX, tz: cap.originZ };
    }
    return getCapitalCarrierRoadTile(cap, this.map.size);
  }

  private clearInspectionOverlay(): void {
    while (this.inspectionGroup.children.length > 0) {
      const obj = this.inspectionGroup.children[0];
      obj.traverse((child) => {
        const mesh = child as THREE.Mesh | THREE.LineSegments;
        if (mesh.geometry) mesh.geometry.dispose();
        const mat = mesh.material;
        if (Array.isArray(mat)) mat.forEach((m) => m.dispose());
        else if (mat) mat.dispose();
      });
      this.inspectionGroup.remove(obj);
    }
  }

  /** 廃止：出入り口では順番待ちをせず、そのまま目的地へ向かう */

  private refreshPointOccupancy(pointKey: string, actorId: string): void {
    const cur = this.pointOccupancy.get(pointKey);
    if (!cur || cur.actorId === actorId) {
      this.pointOccupancy.set(pointKey, { actorId, lastSeenSec: this.simClockSec });
    }
  }

  private releaseActorPoints(actorId: string): void {
    this.pointOccupancy.forEach((v, k) => {
      if (v.actorId === actorId) this.pointOccupancy.delete(k);
    });
    this.pointQueueLists.forEach((q) => {
      const idx = q.indexOf(actorId);
      if (idx >= 0) q.splice(idx, 1);
    });
  }

  private releasePointsForBuilding(buildingId: string): void {
    const matchKey = (k: string) =>
      k === `cargo_${buildingId}` ||
      k === `ent_${buildingId}` ||
      k.startsWith(`staff_${buildingId}_`) ||
      k.startsWith(`stall_buy_${buildingId}_`);
    this.pointOccupancy.forEach((_v, k) => {
      if (matchKey(k)) this.pointOccupancy.delete(k);
    });
    this.pointQueueLists.forEach((_q, k) => {
      if (matchKey(k)) this.pointQueueLists.delete(k);
    });
  }

  private rebuildInspectionOverlay(): void {
    if (!this.inspectionOverlayVisible || !this.map) return;
    this.clearInspectionOverlay();

    const map = this.map;
    const size = map.size;
    const half = size / 2;
    const focusTx = Math.floor(this.camTarget.x + half);
    const focusTz = Math.floor(this.camTarget.z + half);
    const viewRad = 26;

    const blockedTileCoords: Array<{ wx: number; wy: number; wz: number }> = [];
    const subBlockedCoords: Array<{ wx: number; wy: number; wz: number }> = [];
    const staffSpotCoords: Array<{ wx: number; wy: number; wz: number }> = []; // 青色：職員・整列位置（兵舎・市場）
    const entranceSpotCoords: Array<{ wx: number; wy: number; wz: number }> = []; // ピンク色：出入り口（仕様書13）
    const greenSpotCoords: Array<{ wx: number; wy: number; wz: number }> = []; // 緑色：荷物位置・作業地点
    const planRoadCoords: Array<{ wx: number; wy: number; wz: number }> = [];
    const planWallCoords: Array<{ wx: number; wy: number; wz: number }> = [];
    const planDistrictCoords: Record<string, Array<{ wx: number; wy: number; wz: number }>> = {
      central: [],
      residential: [],
      agriculture: [],
      resource: [],
      military: [],
    };

    // 1. 通行不可タイル（水域・崖境界周辺）
    const minTx = Math.max(0, focusTx - viewRad);
    const maxTx = Math.min(size - 1, focusTx + viewRad);
    const minTz = Math.max(0, focusTz - viewRad);
    const maxTz = Math.min(size - 1, focusTz + viewRad);
    for (let tz = minTz; tz <= maxTz; tz++) {
      for (let tx = minTx; tx <= maxTx; tx++) {
        const t = map.tiles[getTileIndex(tx, tz, size)];
        if (t.buildingId === null && t.road !== 'bridge' && (t.isRiver || t.biome === 'water')) {
          blockedTileCoords.push({
            wx: tx - half + 0.5,
            wy: Math.max(GAME_CONFIG.map.seaLevel, t.height) + 0.08,
            wz: tz - half + 0.5,
          });
        }
      }
    }

    // 1.5 仕様書13：他国の町づくり計画（予定地区・予定道・予定城壁）
    for (const nat of this.nations) {
      if (nat.isPlayer || nat.defeated || !nat.townPlan) continue;
      const plan = nat.townPlan;
      for (const r of plan.roads) {
        if (r.tx < minTx - 20 || r.tx > maxTx + 20 || r.tz < minTz - 20 || r.tz > maxTz + 20) continue;
        const t = map.tiles[getTileIndex(r.tx, r.tz, size)];
        planRoadCoords.push({
          wx: r.tx - half + 0.5,
          wy: Math.max(GAME_CONFIG.map.seaLevel, t.height) + 0.07,
          wz: r.tz - half + 0.5,
        });
      }
      for (const w of plan.walls) {
        if (w.built) continue;
        if (w.tx < minTx - 20 || w.tx > maxTx + 20 || w.tz < minTz - 20 || w.tz > maxTz + 20) continue;
        const t = map.tiles[getTileIndex(w.tx, w.tz, size)];
        planWallCoords.push({
          wx: w.tx - half + 0.5,
          wy: Math.max(GAME_CONFIG.map.seaLevel, t.height) + 0.24,
          wz: w.tz - half + 0.5,
        });
      }
      for (const d of plan.districts) {
        const list = planDistrictCoords[d.kind];
        if (!list) continue;
        for (let tz = d.minZ; tz <= d.maxZ; tz += 2) {
          for (let tx = d.minX; tx <= d.maxX; tx += 2) {
            if (!inBounds(tx, tz, size)) continue;
            if (tx < minTx - 20 || tx > maxTx + 20 || tz < minTz - 20 || tz > maxTz + 20) continue;
            const t = map.tiles[getTileIndex(tx, tz, size)];
            list.push({
              wx: tx - half + 0.5,
              wy: Math.max(GAME_CONFIG.map.seaLevel, t.height) + 0.045,
              wz: tz - half + 0.5,
            });
          }
        }
      }
    }

    // 2. 建物の3×3サブセル通行不可(#)・青色（職員/整列）・ピンク（出入り口）・緑色（荷物/作業）
    const greenBoxH = 0.12;
    const staffBoxH = 0.14;
    const entranceBoxH = 0.15;
    for (const b of this.buildings) {
      const samples = getBuildingSubcellSamples(b, size);
      for (const s of samples) {
        if (!s.walkable) {
          subBlockedCoords.push({ wx: s.wx, wy: b.baseHeight + 0.14, wz: s.wz });
        }
      }
      if (!b.completed) continue;

      // ピンク色：出入り口（建物内部：床上面の高さに合わせる・仕様書13）
      const entLocal = getBuildingEntrancePointLocal(b);
      if (entLocal) {
        const entWp = buildingLocalToWorld(b, entLocal.mx, entLocal.mz, size);
        const floorH = getBuildingPointFloorHeight(b.type, entLocal.mx, entLocal.mz);
        const groundY = Math.max(b.baseHeight, this.getGroundHeightAtWorld(entWp.wx, entWp.wz, b.baseHeight));
        entranceSpotCoords.push({
          wx: entWp.wx,
          wy: groundY + floorH + entranceBoxH * 0.5 + 0.02,
          wz: entWp.wz,
        });
      }

      // 緑色：荷物位置（全資源取扱建物：床上面の高さに合わせる）
      for (const cp of getBuildingCargoPointsLocal(b)) {
        const wp = buildingLocalToWorld(b, cp.mx, cp.mz, size);
        const floorH = getBuildingPointFloorHeight(b.type, cp.mx, cp.mz);
        const groundY = Math.max(b.baseHeight, this.getGroundHeightAtWorld(wp.wx, wp.wz, b.baseHeight));
        greenSpotCoords.push({
          wx: wp.wx,
          wy: groundY + floorH + greenBoxH * 0.5 + 0.02,
          wz: wp.wz,
        });
      }

      // 緑色：農場の作業地点
      if (b.type === 'farm') {
        for (const sp of getFarmFieldLocalSpots()) {
          const wp = buildingLocalToWorld(b, sp.mx, sp.mz, size);
          const floorH = getBuildingPointFloorHeight('farm', sp.mx, sp.mz);
          const groundY = Math.max(b.baseHeight, this.getGroundHeightAtWorld(wp.wx, wp.wz, b.baseHeight));
          greenSpotCoords.push({
            wx: wp.wx,
            wy: groundY + floorH + greenBoxH * 0.5 + 0.02,
            wz: wp.wz,
          });
        }
      }

      // 青色：職員位置・整列位置（兵舎の整列位置・市場の商人の位置：床上面の高さに合わせる）
      for (const sp of getBuildingStaffPointsLocal(b)) {
        const wp = buildingLocalToWorld(b, sp.mx, sp.mz, size);
        const floorH = getBuildingPointFloorHeight(b.type, sp.mx, sp.mz);
        const groundY = Math.max(b.baseHeight, this.getGroundHeightAtWorld(wp.wx, wp.wz, b.baseHeight));
        staffSpotCoords.push({
          wx: wp.wx,
          wy: groundY + floorH + staffBoxH * 0.5 + 0.02,
          wz: wp.wz,
        });
      }
    }

    // 作業中の木・岩目標点（緑色）
    for (const c of this.citizens) {
      if (c.workPhase === 'to_site' || c.workPhase === 'working') {
        const h = this.getGroundHeightAtWorld(c.workTargetX, c.workTargetZ, c.rig.root.position.y);
        greenSpotCoords.push({ wx: c.workTargetX, wy: h + 0.14, wz: c.workTargetZ });
      }
    }

    const addInstancedBoxes = (
      pts: Array<{ wx: number; wy: number; wz: number }>,
      boxW: number,
      boxH: number,
      colorHex: number,
      opacity: number,
      alwaysOnTop = false,
      order = 6
    ) => {
      if (pts.length === 0) return;
      const geo = new THREE.BoxGeometry(boxW, boxH, boxW);
      const mat = new THREE.MeshBasicMaterial({
        color: colorHex,
        transparent: true,
        opacity,
        depthWrite: false,
        depthTest: !alwaysOnTop,
      });
      const im = new THREE.InstancedMesh(geo, mat, pts.length);
      const dummy = new THREE.Object3D();
      pts.forEach((p, idx) => {
        dummy.position.set(p.wx, p.wy, p.wz);
        dummy.updateMatrix();
        im.setMatrixAt(idx, dummy.matrix);
      });
      im.instanceMatrix.needsUpdate = true;
      im.renderOrder = order;
      this.inspectionGroup.add(im);
    };

    addInstancedBoxes(planDistrictCoords.central, 1.4, 0.03, 0xf59e0b, 0.24, false, 3);
    addInstancedBoxes(planDistrictCoords.residential, 1.4, 0.03, 0x38bdf8, 0.22, false, 3);
    addInstancedBoxes(planDistrictCoords.agriculture, 1.4, 0.03, 0x84cc16, 0.24, false, 3);
    addInstancedBoxes(planDistrictCoords.resource, 1.4, 0.03, 0xa16207, 0.24, false, 3);
    addInstancedBoxes(planDistrictCoords.military, 1.4, 0.03, 0xe11d48, 0.24, false, 3);
    addInstancedBoxes(planRoadCoords, 0.42, 0.05, 0xfde047, 0.65, false, 4);
    addInstancedBoxes(planWallCoords, 0.56, 0.36, 0xa855f7, 0.55, false, 5);
    addInstancedBoxes(blockedTileCoords, 0.86, 0.04, 0xef4444, 0.42, false, 5);
    addInstancedBoxes(subBlockedCoords, 0.82, 0.06, 0xdc2626, 0.56, false, 6);
    addInstancedBoxes(staffSpotCoords, 0.26, staffBoxH, 0x3b82f6, 0.94, true, 10);
    addInstancedBoxes(greenSpotCoords, 0.24, greenBoxH, 0x10b981, 0.92, true, 11);
    addInstancedBoxes(entranceSpotCoords, 0.28, entranceBoxH, 0xec4899, 0.96, true, 12);

    // 伐採所周辺のマス単位通行判定・木到達可能性解析（ユーザー指示要望対応）
    const lumberWalkableCoords: Array<{ wx: number; wy: number; wz: number }> = [];
    const lumberImpassableCoords: Array<{ wx: number; wy: number; wz: number }> = [];
    const lumberUnreachableCoords: Array<{ wx: number; wy: number; wz: number }> = [];
    const lumberReachableTreeCoords: Array<{ wx: number; wy: number; wz: number }> = [];
    const lumberUnreachableTreeCoords: Array<{ wx: number; wy: number; wz: number }> = [];

    const extMask = computeExteriorReachableMask(map, this.buildingByIdMap);
    const lumberMills = this.buildings.filter((b) => b.type === 'lumber' && b.nationId === 0 && b.completed);
    if (lumberMills.length > 0 && this.terrainVisuals) {
      const radius = GAME_CONFIG.economy.lumberChopRadius;
      const allDecor = this.terrainVisuals.getDecorStateSnapshot();
      const trees = allDecor.filter((d) => !d.removed && (d.kind === 'pine' || d.kind === 'bamboo'));

      for (const lb of lumberMills) {
        const lbCx = lb.originX + lb.size / 2;
        const lbCz = lb.originZ + lb.size / 2;
        const minX = Math.max(0, Math.floor(lbCx - radius));
        const maxX = Math.min(size - 1, Math.ceil(lbCx + radius));
        const minZ = Math.max(0, Math.floor(lbCz - radius));
        const maxZ = Math.min(size - 1, Math.ceil(lbCz + radius));

        for (let tz = minZ; tz <= maxZ; tz++) {
          for (let tx = minX; tx <= maxX; tx++) {
            const dx = tx + 0.5 - lbCx;
            const dz = tz + 0.5 - lbCz;
            if (dx * dx + dz * dz > radius * radius) continue;
            const idx = tz * size + tx;
            const t = map.tiles[idx];
            const wx = tx - half + 0.5;
            const wz = tz - half + 0.5;
            const wy = t.height + 0.05;

            const isBlocked = t.isRiver || t.biome === 'water' || t.biome === 'swamp' || t.buildingId !== null;
            if (isBlocked) {
              lumberImpassableCoords.push({ wx, wy, wz });
            } else if (extMask[idx] === 1) {
              lumberWalkableCoords.push({ wx, wy, wz });
            } else {
              lumberUnreachableCoords.push({ wx, wy, wz });
            }
          }
        }

        for (const tr of trees) {
          const dx = tr.tx + 0.5 - lbCx;
          const dz = tr.tz + 0.5 - lbCz;
          if (dx * dx + dz * dz > radius * radius) continue;
          const idx = tr.tz * size + tr.tx;
          const t = map.tiles[idx];
          const wx = tr.tx - half + 0.5 + tr.ox;
          const wz = tr.tz - half + 0.5 + tr.oz;
          const wy = t.height + 0.22;

          if (extMask[idx] === 1) {
            lumberReachableTreeCoords.push({ wx, wy, wz });
          } else {
            lumberUnreachableTreeCoords.push({ wx, wy, wz });
          }
        }
      }
    }

    addInstancedBoxes(lumberWalkableCoords, 0.72, 0.03, 0x10b981, 0.35, false, 5);
    addInstancedBoxes(lumberImpassableCoords, 0.78, 0.05, 0xef4444, 0.52, false, 5);
    addInstancedBoxes(lumberUnreachableCoords, 0.78, 0.05, 0xf59e0b, 0.72, false, 6);
    addInstancedBoxes(lumberReachableTreeCoords, 0.35, 0.35, 0x38bdf8, 0.94, true, 11);
    addInstancedBoxes(lumberUnreachableTreeCoords, 0.44, 0.44, 0xf97316, 0.98, true, 12);

    // 3. 住民のA*進行ルート線
    const routeVerts: number[] = [];
    for (const c of this.citizens) {
      if (!c.rig.root.visible || c.routePath.length === 0 || c.routeIndex >= c.routePath.length) continue;
      let px = c.rig.root.position.x;
      let py = c.rig.root.position.y + 0.25;
      let pz = c.rig.root.position.z;
      for (let i = c.routeIndex; i < c.routePath.length; i++) {
        const pn = c.routePath[i];
        const ny = this.getGroundHeightAtWorld(pn.wx, pn.wz, py) + 0.25;
        routeVerts.push(px, py, pz, pn.wx, ny, pn.wz);
        px = pn.wx;
        py = ny;
        pz = pn.wz;
      }
    }
    if (routeVerts.length >= 6) {
      const lineGeo = new THREE.BufferGeometry();
      lineGeo.setAttribute('position', new THREE.Float32BufferAttribute(routeVerts, 3));
      const lineMat = new THREE.LineBasicMaterial({
        color: 0xfacc15,
        transparent: true,
        opacity: 0.9,
        depthWrite: false,
        depthTest: false,
      });
      const lines = new THREE.LineSegments(lineGeo, lineMat);
      lines.renderOrder = 12;
      this.inspectionGroup.add(lines);
    }
  }

  private canEnterBuildingTile = (
    buildingId: string,
    tx: number,
    tz: number,
    actorNationId?: number
  ): boolean => {
    if (!this.map) return false;
    const b = this.buildingByIdMap.get(buildingId);
    if (!b) return false;
    return isBuildingTileWalkable(b, tx, tz, this.map.size, {
      actorNationId,
      isOwnerAtWar: this.isOwnerAtWar,
    });
  };

  private isPassThroughBuilding(b: BuildingInstance | null): boolean {
    if (!b) return true;
    return (
      b.type === 'road' ||
      b.type === 'bridge' ||
      b.type === 'gate_small' ||
      b.type === 'gate_large'
    );
  }

  /** 単一タイル通行判定（経路探索と移動の両方がこの関数のみを参照） */
  private isTilePassableForCitizen = (
    tx: number,
    tz: number,
    actorNationId: number | undefined,
    allowBuildingIds?: Set<string>,
    allowCarrierRoad = false,
    roadOnly = false
  ): boolean => {
    if (!this.map || !inBounds(tx, tz, this.map.size)) return false;
    const t = this.map.tiles[getTileIndex(tx, tz, this.map.size)];
    return isTilePassable(
      t,
      allowBuildingIds,
      (bid, btx, btz) => {
        const b = this.buildingByIdMap.get(bid);
        if (!b) return false;
        if (!this.isPassThroughBuilding(b) && !(allowBuildingIds && allowBuildingIds.has(bid))) {
          return false;
        }
        return this.canEnterBuildingTile(bid, btx, btz, actorNationId);
      },
      allowCarrierRoad ? undefined : this.isBlockedFromCapitalCarrierRoad,
      undefined,
      roadOnly,
      (bid) => {
        const b = this.buildingByIdMap.get(bid);
        return Boolean(b && (b.type === 'gate_small' || b.type === 'gate_large'));
      },
      (ntx, ntz) => this.isNearCarrierHubOrAllowed(ntx, ntz, actorNationId, allowBuildingIds)
    );
  };

  private canCitizenStepTiles(
    tx0: number,
    tz0: number,
    tx1: number,
    tz1: number,
    actorNationId: number | undefined,
    allowBuildingIds?: Set<string>,
    allowCarrierRoad = false,
    roadOnly = false
  ): boolean {
    if (!this.map) return false;
    const size = this.map.size;
    if (!inBounds(tx0, tz0, size) || !inBounds(tx1, tz1, size)) return false;
    if (tx0 === tx1 && tz0 === tz1) return true;
    const t0 = this.map.tiles[getTileIndex(tx0, tz0, size)];
    const t1 = this.map.tiles[getTileIndex(tx1, tz1, size)];
    if (!this.isTilePassableForCitizen(tx1, tz1, actorNationId, allowBuildingIds, allowCarrierRoad, roadOnly)) {
      return false;
    }
    const opts = {
      allowBuildingIds,
      roadOnly,
      isGateBuilding: (bid: string) => {
        const b = this.buildingByIdMap.get(bid);
        return Boolean(b && (b.type === 'gate_small' || b.type === 'gate_large'));
      },
      canEnterBuildingTile: (bid: string, btx: number, btz: number) => {
        const b = this.buildingByIdMap.get(bid);
        if (!b) return false;
        if (!this.isPassThroughBuilding(b) && !(allowBuildingIds && allowBuildingIds.has(bid))) {
          return false;
        }
        return this.canEnterBuildingTile(bid, btx, btz, actorNationId);
      },
      isTileBlocked: allowCarrierRoad ? undefined : this.isBlockedFromCapitalCarrierRoad,
    };
    if (!canStepBetween(this.map, t0, t1, opts, this.fallReturnCache)) {
      return false;
    }
    if (tx0 !== tx1 && tz0 !== tz1) {
      const bothRoadOrBridge =
        (t0.road === 'road' || t0.road === 'bridge') &&
        (t1.road === 'road' || t1.road === 'bridge');
      const roadStepToAllowed =
        roadOnly &&
        ((t0.road !== 'none' && t1.buildingId !== null && Boolean(allowBuildingIds?.has(t1.buildingId))) ||
          (t1.road !== 'none' && t0.buildingId !== null && Boolean(allowBuildingIds?.has(t0.buildingId))));
      if (!bothRoadOrBridge && !roadStepToAllowed) {
        const s1 = this.map.tiles[getTileIndex(tx1, tz0, size)];
        const s2 = this.map.tiles[getTileIndex(tx0, tz1, size)];
        if (
          !this.isTilePassableForCitizen(tx1, tz0, actorNationId, allowBuildingIds, allowCarrierRoad, roadOnly) ||
          !this.isTilePassableForCitizen(tx0, tz1, actorNationId, allowBuildingIds, allowCarrierRoad, roadOnly) ||
          !canStepBetween(this.map, t0, s1, opts, this.fallReturnCache) ||
          !canStepBetween(this.map, t0, s2, opts, this.fallReturnCache) ||
          !canStepBetween(this.map, s1, t1, opts, this.fallReturnCache) ||
          !canStepBetween(this.map, s2, t1, opts, this.fallReturnCache)
        ) {
          return false;
        }
      }
    }
    return true;
  }

  private isWalkableWorldPos(
    wx: number,
    wz: number,
    allowBuildingIds?: Set<string>,
    allowCarrierRoad = false,
    actorNationId?: number
  ): boolean {
    if (!this.map) return false;
    const half = this.map.size / 2;
    const tx = Math.floor(wx + half);
    const tz = Math.floor(wz + half);
    return this.isTilePassableForCitizen(tx, tz, actorNationId, allowBuildingIds, allowCarrierRoad);
  }

  private isOutsideBuildingWalkablePos(
    wx: number,
    wz: number,
    allowCarrierRoad = false,
    actorNationId?: number
  ): boolean {
    if (!this.map) return false;
    const half = this.map.size / 2;
    const tx = Math.floor(wx + half);
    const tz = Math.floor(wz + half);
    if (!this.isTilePassableForCitizen(tx, tz, actorNationId, undefined, allowCarrierRoad)) return false;
    const t = this.map.tiles[getTileIndex(tx, tz, this.map.size)];
    if (!t.buildingId) return true;
    const b = this.buildingByIdMap.get(t.buildingId) ?? null;
    return this.isPassThroughBuilding(b);
  }

  private findWalkableAdjacentSpot(
    wx: number,
    wz: number,
    allowCarrierRoad = false,
    actorX?: number,
    actorZ?: number,
    ignoreTargetId?: number | null
  ): { wx: number; wz: number } | null {
    const map = this.map;
    if (!map) return null;
    const half = map.size / 2;
    const centerTx = Math.floor(wx + half);
    const centerTz = Math.floor(wz + half);
    const centerTile = inBounds(centerTx, centerTz, map.size)
      ? map.tiles[getTileIndex(centerTx, centerTz, map.size)]
      : null;
    const baseAngle =
      actorX !== undefined && actorZ !== undefined ? Math.atan2(actorZ - wz, actorX - wx) : 0;
    const angles: number[] = [];
    for (let i = 0; i < 12; i++) {
      const sign = i % 2 === 0 ? 1 : -1;
      const step = Math.ceil(i / 2);
      angles.push(baseAngle + sign * step * ((Math.PI * 2) / 12));
    }
    const nearbyObs = this.terrainVisuals?.getTreeObstaclesNear(wx, wz, 1.55) ?? [];

    for (const radius of [0.62, 0.85, 1.15]) {
      for (const ang of angles) {
        const cx = wx + Math.cos(ang) * radius;
        const cz = wz + Math.sin(ang) * radius;
        const tx = Math.floor(cx + half);
        const tz = Math.floor(cz + half);
        if (!this.isTilePassableForCitizen(tx, tz, undefined, undefined, allowCarrierRoad)) continue;
        if (centerTile && (tx !== centerTx || tz !== centerTz)) {
          const tCand = map.tiles[getTileIndex(tx, tz, map.size)];
          if (Math.abs(tCand.height - centerTile.height) > 0.55) continue;
        }
        let blockedByOtherTree = false;
        for (const tr of nearbyObs) {
          if (ignoreTargetId != null && tr.id === ignoreTargetId) continue;
          if (Math.hypot(cx - tr.wx, cz - tr.wz) < 0.44) {
            blockedByOtherTree = true;
            break;
          }
        }
        if (!blockedByOtherTree) {
          return { wx: cx, wz: cz };
        }
      }
    }
    return null;
  }

  private validateBuildingPointsReachable(b: BuildingInstance, phaseLabel: string): boolean {
    if (!this.map || !b.completed) return true;
    if (
      b.type === 'road' ||
      b.type === 'bridge' ||
      b.type === 'wall' ||
      b.type === 'gate_small' ||
      b.type === 'gate_large'
    ) {
      return true;
    }
    const size = this.map.size;
    const half = size / 2;
    const entLocal = getBuildingEntrancePointLocal(b);
    const entW = getBuildingEntranceWorld(b, size);
    const pointsToCheck: Array<{ label: string; mx: number; mz: number }> = [];
    if (entLocal) pointsToCheck.push({ label: '出入り口', mx: entLocal.mx, mz: entLocal.mz });
    for (const cp of getBuildingCargoPointsLocal(b)) {
      pointsToCheck.push({ label: '荷物位置', mx: cp.mx, mz: cp.mz });
    }
    if (b.type === 'farm') {
      getFarmFieldLocalSpots().forEach((sp, i) =>
        pointsToCheck.push({ label: `農作業${i + 1}`, mx: sp.mx, mz: sp.mz })
      );
    }
    getBuildingStaffPointsLocal(b).forEach((sp, i) =>
      pointsToCheck.push({ label: `職員位置${i + 1}`, mx: sp.mx, mz: sp.mz })
    );
    if (b.type === 'market') {
      getMarketBuyerPointsLocal().forEach((bp, i) =>
        pointsToCheck.push({ label: `買物位置${i + 1}`, mx: bp.mx, mz: bp.mz })
      );
    }

    const allowIds = new Set([b.id]);
    const ctx = { actorNationId: b.nationId, isOwnerAtWar: this.isOwnerAtWar };
    const failedLabels: string[] = [];

    for (const pt of pointsToCheck) {
      const wp = buildingLocalToWorld(b, pt.mx, pt.mz, size);
      const wtx = Math.floor(wp.wx + half);
      const wtz = Math.floor(wp.wz + half);
      if (!isBuildingTileWalkable(b, wtx, wtz, size, ctx)) {
        failedLabels.push(`${pt.label}(通行不可)`);
        continue;
      }
      const res = findPathWorld(this.map, entW.outsideWx, entW.outsideWz, wp.wx, wp.wz, {
        allowBuildingIds: allowIds,
        canEnterBuildingTile: (bid, tx, tz) => {
          const targetB = this.buildingByIdMap.get(bid);
          if (!targetB) return false;
          if (!this.isPassThroughBuilding(targetB) && !allowIds.has(bid)) return false;
          return this.canEnterBuildingTile(bid, tx, tz, b.nationId);
        },
      });
      if (!res.reachable) {
        failedLabels.push(`${pt.label}(経路不通)`);
      }
    }

    if (failedLabels.length > 0) {
      const bName = GAME_CONFIG.buildings[b.type].name;
      const nat = this.nations.find((n) => n.id === b.nationId);
      const cal = this.getCalendar();
      const timeText = `${cal.year}年${cal.month}月${cal.day}日 ${String(cal.hour).padStart(2, '0')}:${String(cal.minute).padStart(2, '0')}`;
      this.rescueLogs.unshift({
        id: this.rescueLogSeq++,
        timeText,
        citizenName: bName,
        nationName: nat?.name ?? '無所属',
        reason: `${phaseLabel}に到達不能な点(${failedLabels.slice(0, 3).join('・')})`,
        fromX: Math.round(entW.outsideWx * 10) / 10,
        fromZ: Math.round(entW.outsideWz * 10) / 10,
        toX: Math.round(entW.wx * 10) / 10,
        toZ: Math.round(entW.wz * 10) / 10,
      });
      if (this.rescueLogs.length > 30) this.rescueLogs.length = 30;
      this.showToast(`警告(${phaseLabel}): ${bName}に届かない点があります（${failedLabels[0]}）`, 'error');
      this.snapshotDirty = true;
      return false;
    }
    return true;
  }

  private validateAllBuildingsPointsReachable(phaseLabel: string): string[] {
    const failedNames: string[] = [];
    for (const b of this.buildings) {
      if (!b.completed) continue;
      if (!this.validateBuildingPointsReachable(b, phaseLabel)) {
        failedNames.push(GAME_CONFIG.buildings[b.type].name);
      }
    }
    return failedNames;
  }

  /** 入れないはずの場所・閉じ込められた人を、外につながる最寄りの通行可能な場所へ自動転送し記録 */
  private rescueTrappedCitizens(): void {
    if (!this.map) return;
    if (!this.cachedExtMask || this.cachedExtMaskVer !== this.roadNetworkVersion) {
      this.cachedExtMask = computeExteriorReachableMask(this.map, this.buildingByIdMap);
      this.cachedExtMaskVer = this.roadNetworkVersion;
    }
    const extMask = this.cachedExtMask;
    const half = this.map.size / 2;
    const cal = this.getCalendar();
    const timeText = `${cal.year}年${cal.month}月${cal.day}日 ${String(cal.hour).padStart(2, '0')}:${String(cal.minute).padStart(2, '0')}`;

    for (const c of this.citizens) {
      if (c.isSleepingInside) continue;
      if (c.job === 'fisherman' && c.workPhase === 'working') continue;
      if (c.stationedTowerId) continue;
      const wx = c.rig.root.position.x;
      const wz = c.rig.root.position.z;
      const tx = Math.floor(wx + half);
      const tz = Math.floor(wz + half);
      let rescueReason: string | null = null;

      if (!inBounds(tx, tz, this.map.size)) {
        rescueReason = 'マップ範囲外に出たため';
      } else {
        const idx = getTileIndex(tx, tz, this.map.size);
        const t = this.map.tiles[idx];
        if (t.road !== 'bridge' && (t.isRiver || t.biome === 'water')) {
          rescueReason = '水域に入ったため';
        } else if (c.job !== 'carrier' && this.isBlockedFromCapitalCarrierRoad(tx, tz)) {
          rescueReason = '宮廷の荷運び専用道に入ったため';
        } else if (
          t.buildingId !== null &&
          !this.canEnterBuildingTile(t.buildingId, tx, tz, c.nationId)
        ) {
          rescueReason = '建物の壁・塀の中に入ったため';
        } else if (!extMask[idx]) {
          rescueReason = '外へ出られない閉鎖区画にいたため';
        }
      }

      if (rescueReason) {
        const isForbidden = c.job === 'carrier' ? undefined : this.isBlockedFromCapitalCarrierRoad;
        const capBld = this.buildings.find((b) => b.nationId === c.nationId && b.type === 'capital');
        const prefH = capBld ? capBld.baseHeight : c.rig.root.position.y;
        const safe = findNearestExteriorTile(this.map, this.buildingByIdMap, extMask, wx, wz, 16, isForbidden, true, prefH);
        if (safe) {
          const gy = this.getGroundHeightAtWorld(safe.wx, safe.wz, c.rig.root.position.y);
          c.rig.root.position.set(safe.wx, gy, safe.wz);
          c.baseX = safe.wx;
          c.baseZ = safe.wz;
          c.targetX = safe.wx;
          c.targetZ = safe.wz;
          c.stuckAnchorX = safe.wx;
          c.stuckAnchorZ = safe.wz;
          c.stuckElapsedHours = 0;
          c.stuckRetryCount = 0;
          this.releaseActorPoints(c.id);
          this.clearCitizenRoute(c);

          const nat = this.nations.find((n) => n.id === c.nationId);
          this.rescueLogs.unshift({
            id: this.rescueLogSeq++,
            timeText,
            citizenName: c.name,
            nationName: nat?.name ?? '無所属',
            reason: rescueReason,
            fromX: Math.round(wx * 10) / 10,
            fromZ: Math.round(wz * 10) / 10,
            toX: Math.round(safe.wx * 10) / 10,
            toZ: Math.round(safe.wz * 10) / 10,
          });
          if (this.rescueLogs.length > 30) {
            this.rescueLogs.length = 30;
          }
          this.snapshotDirty = true;
        }
      }
    }
  }

  private getBuildingWorldCenter(b: BuildingInstance): { wx: number; wz: number } {
    const halfMap = (this.map?.size ?? 100) / 2;
    const span = getBuildingWorldSpan(b.type, b.size, b.rotation, b.sizeX, b.sizeZ);
    return {
      wx: b.originX + span.spanX / 2 - halfMap,
      wz: b.originZ + span.spanZ / 2 - halfMap,
    };
  }

  private getBuildingApproachTarget(b: BuildingInstance): { wx: number; wz: number } {
    if (this.map) {
      const ent = getBuildingEntranceWorld(b, this.map.size);
      return { wx: ent.outsideWx, wz: ent.outsideWz };
    }
    return this.getBuildingWorldCenter(b);
  }

  /** 建物の回転（0..3 × 90°）に応じた明示的な出入口のワールド座標（仕様書9） */
  private getBuildingDoorWorld(b: BuildingInstance): { wx: number; wz: number; dirX: number; dirZ: number } {
    if (this.map) {
      const ent = getBuildingEntranceWorld(b, this.map.size);
      return {
        wx: ent.wx,
        wz: ent.wz,
        dirX: ent.dirX,
        dirZ: ent.dirZ,
      };
    }
    const c = this.getBuildingWorldCenter(b);
    const dist = b.size / 2 + 0.52;
    const ang = (b.rotation * Math.PI) / 2;
    const dirX = Math.sin(ang);
    const dirZ = Math.cos(ang);
    return {
      wx: c.wx + dirX * dist,
      wz: c.wz + dirZ * dist,
      dirX,
      dirZ,
    };
  }

  private getBuildingEdgeDistance(wx: number, wz: number, b: BuildingInstance): number {
    const halfMap = (this.map?.size ?? 100) / 2;
    const span = getBuildingWorldSpan(b.type, b.size, b.rotation, b.sizeX, b.sizeZ);
    const minX = b.originX - halfMap;
    const maxX = b.originX + span.spanX - halfMap;
    const minZ = b.originZ - halfMap;
    const maxZ = b.originZ + span.spanZ - halfMap;
    const cx = Math.max(minX, Math.min(maxX, wx));
    const cz = Math.max(minZ, Math.min(maxZ, wz));
    return Math.hypot(wx - cx, wz - cz);
  }

  private clearCitizenRoute(c: CitizenActor): void {
    c.routeGoalValid = false;
    c.routePath = [];
    c.routeIndex = 0;
    c.routeRecheckHours = 0;
    c.routeUnreachable = false;
    c.routeUnreachableReason = null;
    c.routeAllowIdsKey = '';
    c.routeBestRemainingDist = Infinity;
    c.routeStallHours = 0;
    c.movedLastStep = false;
  }

  /** 外交・領土・ロード等の全体変化時に全経路を作り直す */
  private invalidateAllCitizenRoutes(): void {
    this.roadNetworkVersion++;
    this.roadConnCache.clear();
    this.cachedGateSpots.clear();
    this.squadPathCache.clear();
    this.sharedCommuteCache.clear();
    this.fallReturnCache.clear();
    this.cachedExtMaskVer = -1;
    resetPathfindingCaches();
    for (const c of this.citizens) {
      this.clearCitizenRoute(c);
    }
  }

  /**
   * ver.0.34（Cities: Skylines風 局所ダーティ矩形ルート無効化）：
   * - 建物・城壁の着工/完成/破壊時は、その周辺矩形 [minTx-1..maxTx+1, minTz-1..maxTz+1] を通る住民の経路のみ再計算させる
   * - 陸上の道路追加は通行不能を生まないため、現在歩行中の経路を破棄せず次回移動から新道路を採用
   * - 架橋時は水域連結領域キャッシュのみ更新し、到達不能だった住民を再試行可能にする
   */
  private invalidateRoutesInRect(
    minTx: number,
    minTz: number,
    maxTx: number,
    maxTz: number,
    changeKind: 'obstacle' | 'road' | 'bridge'
  ): void {
    this.roadNetworkVersion++;
    this.roadConnCache.clear();

    if (changeKind === 'road') {
      return;
    }
    if (changeKind === 'bridge') {
      markLandIslandsDirty();
      this.cachedExtMaskVer = -1;
      for (let i = 0; i < this.citizens.length; i++) {
        const c = this.citizens[i];
        if (c.routeUnreachable) {
          c.routeUnreachable = false;
          c.routeGoalValid = false;
        }
      }
      return;
    }

    // obstacle（建物・城壁の設置／完成／撤去／破壊）
    const rx0 = minTx - 1;
    const rz0 = minTz - 1;
    const rx1 = maxTx + 1;
    const rz1 = maxTz + 1;
    this.cachedGateSpots.clear();
    this.cachedExtMaskVer = -1;

    // 共有通勤キャッシュは該当矩形と重なるエントリのみ削除
    this.sharedCommuteCache.forEach((entry, key) => {
      if (entry.maxTx >= rx0 && entry.minTx <= rx1 && entry.maxTz >= rz0 && entry.minTz <= rz1) {
        this.sharedCommuteCache.delete(key);
      }
    });
    this.squadPathCache.forEach((entry, key) => {
      for (let i = 0; i < entry.path.length; i++) {
        const p = entry.path[i];
        if (p.tx >= rx0 && p.tx <= rx1 && p.tz >= rz0 && p.tz <= rz1) {
          this.squadPathCache.delete(key);
          break;
        }
      }
    });

    const half = (this.map?.size ?? 200) / 2;
    for (let ci = 0; ci < this.citizens.length; ci++) {
      const c = this.citizens[ci];
      if (c.routeUnreachable) {
        this.clearCitizenRoute(c);
        continue;
      }
      const curTx = Math.floor(c.rig.root.position.x + half);
      const curTz = Math.floor(c.rig.root.position.z + half);
      if (curTx >= rx0 && curTx <= rx1 && curTz >= rz0 && curTz <= rz1) {
        this.clearCitizenRoute(c);
        continue;
      }
      if (c.routePath.length === 0) continue;
      const startIdx = Math.max(0, c.routeIndex - 1);
      for (let pi = startIdx; pi < c.routePath.length; pi++) {
        const pn = c.routePath[pi];
        if (pn.tx >= rx0 && pn.tx <= rx1 && pn.tz >= rz0 && pn.tz <= rz1) {
          this.clearCitizenRoute(c);
          break;
        }
      }
    }
  }

  private getRemainingRouteDistance(c: CitizenActor, goalX: number, goalZ: number): number {
    const x = c.rig.root.position.x;
    const z = c.rig.root.position.z;
    if (c.routePath.length === 0 || c.routeIndex >= c.routePath.length) {
      return Math.hypot(goalX - x, goalZ - z);
    }
    let total = 0;
    let px = x;
    let pz = z;
    for (let i = c.routeIndex; i < c.routePath.length; i++) {
      const node = c.routePath[i];
      total += Math.hypot(node.wx - px, node.wz - pz);
      px = node.wx;
      pz = node.wz;
    }
    total += Math.hypot(goalX - px, goalZ - pz);
    return total;
  }

  /**
   * 経路の計画・更新（単一タイル通行データのみ使用）
   * - 目的地変化・障害物検知・20分再判定・停滞でA*を再構築
   */
  private ensureCitizenRoute(
    c: CitizenActor,
    goalX: number,
    goalZ: number,
    dtHours: number,
    allowBuildingIds?: Set<string>,
    allowCarrierRoad = c.job === 'carrier',
    roadOnly = false
  ): boolean {
    if (!this.map) return false;
    const size = this.map.size;
    const half = size / 2;

    // 現在地・目的地にある通行可能建物IDを自動で許可（出入り口の強制迂回を不要化）
    let effectiveAllowIds = allowBuildingIds;
    const curTx = Math.max(0, Math.min(size - 1, Math.floor(c.rig.root.position.x + half)));
    const curTz = Math.max(0, Math.min(size - 1, Math.floor(c.rig.root.position.z + half)));
    const curBId = this.map.tiles[getTileIndex(curTx, curTz, size)].buildingId;
    if (curBId) {
      const curB = this.buildingByIdMap.get(curBId);
      if (
        curB &&
        !this.isPassThroughBuilding(curB) &&
        this.canEnterBuildingTile(curBId, curTx, curTz, c.nationId)
      ) {
        if (!effectiveAllowIds || !effectiveAllowIds.has(curBId)) {
          effectiveAllowIds = new Set([...(effectiveAllowIds ?? []), curBId]);
        }
      }
    }

    const allowKey =
      (effectiveAllowIds ? Array.from(effectiveAllowIds).sort().join(',') : '') +
      (allowCarrierRoad ? '|CR1' : '|CR0') +
      (roadOnly ? '|RO1' : '|RO0');
    const goalChanged =
      !c.routeGoalValid ||
      Math.hypot(goalX - c.routeGoalX, goalZ - c.routeGoalZ) > 0.15 ||
      allowKey !== c.routeAllowIdsKey;

    if (dtHours > 0) {
      c.routeRecheckHours += dtHours;
    }

    let needRepath = goalChanged;

    // 進行先の経路タイルが通行不能になっていれば即再計算
    if (!needRepath && c.routePath.length > 0) {
      for (let i = c.routeIndex; i < Math.min(c.routePath.length, c.routeIndex + 4); i++) {
        const pn = c.routePath[i];
        if (
          !this.isTilePassableForCitizen(
            pn.tx,
            pn.tz,
            c.nationId,
            effectiveAllowIds,
            allowCarrierRoad,
            roadOnly
          )
        ) {
          needRepath = true;
          break;
        }
      }
    }

    // 20分に1回、到達不能状態や経路を静かに見直す
    if (!needRepath && c.routeRecheckHours >= GAME_CONFIG.path.recheckIntervalHours) {
      c.routeRecheckHours = 0;
      if (c.routeUnreachable) {
        needRepath = true;
      }
    }

    if (needRepath) {
      // 目的地変更時は古い経路を必ず即破棄（スロット上限で古い経路を歩き続けないように）
      if (goalChanged) {
        c.routePath = [];
        c.routeIndex = 0;
        c.routeBestRemainingDist = Infinity;
        c.routeStallHours = 0;
      }

      const goalTx = Math.floor(goalX + half);
      const goalTz = Math.floor(goalZ + half);
      const memKey = `${goalTx},${goalTz}|${allowKey}`;
      const mem = !roadOnly && c.stuckElapsedHours < 1.0 ? c.routeMemory.get(memKey) : undefined;
      if (mem && mem.path.length > 0 && mem.territoryVersion === this.territoryVersion) {
        let memValid = mem.roadVersion === this.roadNetworkVersion;
        if (!memValid) {
          memValid = true;
          for (let i = 0; i < mem.path.length; i++) {
            const pn = mem.path[i];
            if (
              !this.isTilePassableForCitizen(
                pn.tx,
                pn.tz,
                c.nationId,
                effectiveAllowIds,
                allowCarrierRoad,
                roadOnly
              )
            ) {
              memValid = false;
              break;
            }
          }
          if (memValid) mem.roadVersion = this.roadNetworkVersion;
        }
        if (memValid) {
          c.routePath = mem.path;
          let bestIdx = 0;
          let bestD = Infinity;
          const cx = c.rig.root.position.x;
          const cz = c.rig.root.position.z;
          for (let i = 0; i < mem.path.length; i += 2) {
            const p = mem.path[i];
            const d = Math.hypot(p.wx - cx, p.wz - cz);
            if (d < bestD) {
              bestD = d;
              bestIdx = i;
            }
          }
          c.routeIndex = bestIdx;
          c.routeGoalX = goalX;
          c.routeGoalZ = goalZ;
          c.routeGoalValid = true;
          c.routeAllowIdsKey = allowKey;
          c.routeRecheckHours = 0;
          c.routeUnreachable = false;
          c.routeUnreachableReason = null;
          c.routeBestRemainingDist = this.getRemainingRouteDistance(c, goalX, goalZ);
          c.routeStallHours = 0;
          return true;
        }
      }

      // ver.0.34：国家内の施設間・タイル間共有通勤キャッシュ（荷運びや労働者が同じ往復ルートを共有）
      const sharedKey =
        c.job !== 'soldier' && c.stuckElapsedHours < 1.0
          ? `${c.nationId}|${curTx},${curTz}->${goalTx},${goalTz}|${allowKey}`
          : '';
      if (sharedKey) {
        const sh = this.sharedCommuteCache.get(sharedKey);
        if (sh && sh.path.length > 0 && sh.territoryVersion === this.territoryVersion) {
          let shValid = sh.roadVersion === this.roadNetworkVersion;
          if (!shValid) {
            shValid = true;
            for (let i = 0; i < sh.path.length; i++) {
              const pn = sh.path[i];
              if (
                !this.isTilePassableForCitizen(
                  pn.tx,
                  pn.tz,
                  c.nationId,
                  effectiveAllowIds,
                  allowCarrierRoad,
                  roadOnly
                )
              ) {
                shValid = false;
                break;
              }
            }
            if (shValid) sh.roadVersion = this.roadNetworkVersion;
            else this.sharedCommuteCache.delete(sharedKey);
          }
          if (shValid) {
            c.routePath = sh.path;
            c.routeIndex = 0;
            c.routeGoalX = goalX;
            c.routeGoalZ = goalZ;
            c.routeGoalValid = true;
            c.routeAllowIdsKey = allowKey;
            c.routeRecheckHours = 0;
            c.routeUnreachable = false;
            c.routeUnreachableReason = null;
            c.routeBestRemainingDist = this.getRemainingRouteDistance(c, goalX, goalZ);
            c.routeStallHours = 0;
            return true;
          }
        }
      }

      // ver.0.32：兵士は部隊IDまたは4x4の粗い目標コリドーで経路を共有し、開戦時のA*集中を大幅に抑制
      const isSquadSoldier = !roadOnly && c.job === 'soldier';
      const goalKey = `${goalTx >> 2},${goalTz >> 2}`;
      const squadCacheKey = isSquadSoldier
        ? c.squadId
          ? `${c.nationId}:${c.squadId}`
          : `${c.nationId}:corridor:${goalKey}`
        : '';

      if (isSquadSoldier) {
        const cached = this.squadPathCache.get(squadCacheKey);
        if (
          cached &&
          cached.goalKey === goalKey &&
          this.totalGameHours - cached.createdAtHours < 1.5 &&
          cached.path.length > 0
        ) {
          c.routePath = cached.path;
          let bestIdx = 0;
          let bestD = Infinity;
          const cx = c.rig.root.position.x;
          const cz = c.rig.root.position.z;
          for (let i = 0; i < cached.path.length; i += 2) {
            const p = cached.path[i];
            const d = Math.hypot(p.wx - cx, p.wz - cz);
            if (d < bestD) {
              bestD = d;
              bestIdx = i;
            }
          }
          c.routeIndex = bestIdx;
          c.routeGoalX = goalX;
          c.routeGoalZ = goalZ;
          c.routeGoalValid = true;
          c.routeAllowIdsKey = allowKey;
          c.routeRecheckHours = 0;
          c.routeUnreachable = false;
          c.routeUnreachableReason = null;
          c.routeBestRemainingDist = this.getRemainingRouteDistance(c, goalX, goalZ);
          c.routeStallHours = 0;
          return true;
        }
      }

      if (
        (this.pathCallsThisFrame >= this.MAX_PATHS_PER_FRAME ||
          this.pathMsThisFrame >= this.MAX_PATH_MS_PER_FRAME) &&
        !this.isHeadless
      ) {
        if (goalChanged) {
          c.routeGoalValid = false;
          return true;
        }
        return !c.routeUnreachable;
      }
      this.pathCallsThisFrame++;

      // ver.0.29：1時間以上同じ場所から進めていない場合は現行経路の先頭数マスを高コスト化して別ルート（2番目に短い経路）を探索
      let penalizedIndices: Set<number> | undefined;
      if (c.stuckElapsedHours >= 1.0 && c.routePath.length > 0 && this.map) {
        penalizedIndices = new Set<number>();
        for (
          let pi = c.routeIndex;
          pi < Math.min(c.routePath.length, c.routeIndex + 5);
          pi++
        ) {
          const pn = c.routePath[pi];
          if (pn.tx !== curTx || pn.tz !== curTz) {
            penalizedIndices.add(pn.tz * size + pn.tx);
          }
        }
        if (penalizedIndices.size === 0) penalizedIndices = undefined;
      }

      const pathOpts = {
        allowBuildingIds: effectiveAllowIds,
        roadOnly,
        isGateBuilding: (bid: string) => {
          const b = this.buildingByIdMap.get(bid);
          return Boolean(b && (b.type === 'gate_small' || b.type === 'gate_large'));
        },
        maxRange: c.job === 'soldier' ? 95 : 140,
        fallbackToClosest: c.job === 'soldier' && !roadOnly,
        canEnterBuildingTile: (bid: string, tx: number, tz: number) => {
          const b = this.buildingByIdMap.get(bid);
          if (!b) return false;
          if (
            !this.isPassThroughBuilding(b) &&
            !(effectiveAllowIds && effectiveAllowIds.has(bid))
          ) {
            return false;
          }
          return this.canEnterBuildingTile(bid, tx, tz, c.nationId);
        },
        isTileBlocked: allowCarrierRoad ? undefined : this.isBlockedFromCapitalCarrierRoad,
        isNearAllowedBuilding: (ntx: number, ntz: number) =>
          this.isNearCarrierHubOrAllowed(ntx, ntz, c.nationId, effectiveAllowIds),
        penalizedIndices,
        penalizedMultiplier: 10,
      };
      const tPathCall0 = performance.now();
      const res = findPathWorld(
        this.map,
        c.rig.root.position.x,
        c.rig.root.position.z,
        goalX,
        goalZ,
        pathOpts
      );
      this.pathMsThisFrame += performance.now() - tPathCall0;
      c.routeGoalX = goalX;
      c.routeGoalZ = goalZ;
      c.routeGoalValid = true;
      c.routeAllowIdsKey = allowKey;
      c.routeRecheckHours = 0;
      if (res.reachable) {
        // ver.0.29：出発時に1回だけ時間最短経路をスプライン曲線化（通行不可に入り込む区間は直線維持）
        const smoothed = smoothPathWithSpline(this.map, res.path, pathOpts, 2);
        c.routePath = smoothed;
        c.routeIndex = 0;
        c.routeUnreachable = false;
        c.routeUnreachableReason = null;
        c.routeBestRemainingDist = this.getRemainingRouteDistance(c, goalX, goalZ);
        c.routeStallHours = 0;
        c.stuckElapsedHours = 0;
        if (!roadOnly && smoothed.length > 0) {
          if (c.routeMemory.size >= 8) {
            const firstKey = c.routeMemory.keys().next().value;
            if (firstKey !== undefined) c.routeMemory.delete(firstKey);
          }
          c.routeMemory.set(memKey, {
            path: smoothed,
            roadVersion: this.roadNetworkVersion,
            territoryVersion: this.territoryVersion,
          });
        }
        if (sharedKey && smoothed.length > 0 && !penalizedIndices) {
          let minTx = curTx;
          let minTz = curTz;
          let maxTx = goalTx;
          let maxTz = goalTz;
          if (minTx > maxTx) {
            const tmp = minTx;
            minTx = maxTx;
            maxTx = tmp;
          }
          if (minTz > maxTz) {
            const tmp = minTz;
            minTz = maxTz;
            maxTz = tmp;
          }
          for (let i = 0; i < smoothed.length; i++) {
            const p = smoothed[i];
            if (p.tx < minTx) minTx = p.tx;
            if (p.tx > maxTx) maxTx = p.tx;
            if (p.tz < minTz) minTz = p.tz;
            if (p.tz > maxTz) maxTz = p.tz;
          }
          if (this.sharedCommuteCache.size >= 512) {
            const oldest = this.sharedCommuteCache.keys().next().value;
            if (oldest !== undefined) this.sharedCommuteCache.delete(oldest);
          }
          this.sharedCommuteCache.set(sharedKey, {
            path: smoothed,
            minTx,
            minTz,
            maxTx,
            maxTz,
            roadVersion: this.roadNetworkVersion,
            territoryVersion: this.territoryVersion,
          });
        }
        if (isSquadSoldier && smoothed.length > 0) {
          this.squadPathCache.set(squadCacheKey, {
            goalKey,
            path: smoothed,
            createdAtHours: this.totalGameHours,
          });
        }
      } else if (res.path.length > 0 && c.job === 'soldier') {
        const smoothed = smoothPathWithSpline(this.map, res.path, pathOpts, 2);
        c.routePath = smoothed;
        c.routeIndex = 0;
        c.routeUnreachable = false;
        c.routeUnreachableReason = res.reason ?? '付近まで接近';
        c.routeBestRemainingDist = this.getRemainingRouteDistance(c, goalX, goalZ);
        c.routeStallHours = 0;
        c.stuckElapsedHours = 0;
      } else {
        c.routePath = [];
        c.routeIndex = 0;
        c.routeUnreachable = true;
        c.routeUnreachableReason = res.reason ?? '到達できません。';
      }
    }

    return !c.routeUnreachable;
  }

  /**
   * Ver.0.25 移動処理：
   * - 経路のマスを順に進むだけ（人同士は通り抜け可・出入り口の強制迂回なし・別の当たり判定なし）
   * - 道・橋の上では1.3倍速
   */
  private moveActorAlongRoute(
    c: CitizenActor,
    goalX: number,
    goalZ: number,
    baseSpeed: number,
    dtSim: number,
    dtHours: number,
    allowBuildingIds?: Set<string>,
    allowCarrierRoad = c.job === 'carrier',
    roadOnly = false
  ): { distToGoal: number; reachable: boolean } {
    let x = c.rig.root.position.x;
    let z = c.rig.root.position.z;
    const distToGoal = Math.hypot(goalX - x, goalZ - z);
    c.activeMoveGoalX = goalX;
    c.activeMoveGoalZ = goalZ;
    c.activeMoveSimClock = this.simClockSec;

    if (distToGoal < 0.12) {
      c.stuckElapsedHours = 0;
      c.stuckRetryCount = 0;
      c.stuckAnchorX = x;
      c.stuckAnchorZ = z;
      c.routeBestRemainingDist = distToGoal;
      c.routeStallHours = 0;
      c.movedLastStep = false;
      return { distToGoal, reachable: true };
    }

    const reachable = this.ensureCitizenRoute(
      c,
      goalX,
      goalZ,
      dtHours,
      allowBuildingIds,
      allowCarrierRoad,
      roadOnly
    );
    if (!reachable) {
      c.movedLastStep = false;
      return { distToGoal, reachable: false };
    }

    if (c.routePath.length === 0) {
      // 経路計算スロット待ち
      c.movedLastStep = false;
      return { distToGoal, reachable: true };
    }

    // 速度計算（道・橋1.3倍、空腹0.6倍）
    const roadMul = this.isOnRoadOrBridge(x, z) ? GAME_CONFIG.path.roadSpeedMultiplier : 1.0;
    const hungerMul =
      c.fullness <= GAME_CONFIG.economy.hunger.hungrySpeedThresholdPct
        ? GAME_CONFIG.economy.hunger.hungrySpeedMult
        : 1.0;
    let remDist = baseSpeed * roadMul * hungerMul * dtSim;

    const startX = x;
    const startZ = z;
    let lastDx = 0;
    let lastDz = 0;
    const mapSize = this.map?.size ?? 100;
    const half = mapSize / 2;
    const goalTx = Math.floor(goalX + half);
    const goalTz = Math.floor(goalZ + half);
    const goalTilePassable = this.isTilePassableForCitizen(
      goalTx,
      goalTz,
      c.nationId,
      allowBuildingIds,
      allowCarrierRoad,
      roadOnly
    );
    let stoppedAtBlockedEdge = false;

    while (remDist > 1e-5) {
      let targetX: number;
      let targetZ: number;
      let onFinalGoal = false;

      if (c.routeIndex < c.routePath.length) {
        const node = c.routePath[c.routeIndex];
        targetX = node.wx;
        targetZ = node.wz;
      } else if (goalTilePassable) {
        targetX = goalX;
        targetZ = goalZ;
        onFinalGoal = true;
      } else {
        stoppedAtBlockedEdge = true;
        break;
      }

      const dx = targetX - x;
      const dz = targetZ - z;
      const d = Math.hypot(dx, dz);
      if (d <= 0.02) {
        if (onFinalGoal) break;
        c.routeIndex++;
        continue;
      }

      const step = Math.min(d, remDist);
      const nx = x + (dx / d) * step;
      const nz = z + (dz / d) * step;

      // 落差3以上の段差を降りた時の落下ダメージ判定（落差3で10・落差6で80）
      if (this.map) {
        const ptx = Math.floor(x + half);
        const ptz = Math.floor(z + half);
        const ntx = Math.floor(nx + half);
        const ntz = Math.floor(nz + half);
        if ((ptx !== ntx || ptz !== ntz) && inBounds(ptx, ptz, mapSize) && inBounds(ntx, ntz, mapSize)) {
          if (c.job === 'carrier') {
            this.recordCarrierTilePass(c.nationId, ntx, ntz);
          }
          const pt = this.map.tiles[getTileIndex(ptx, ptz, mapSize)];
          const nt = this.map.tiles[getTileIndex(ntx, ntz, mapSize)];
          if (pt.road !== 'bridge' && nt.road !== 'bridge') {
            const drop = pt.height - nt.height;
            if (drop >= 3.0) {
              const fallDmg = computeFallDamage(drop);
              const isInvincible =
                this.cheatActive &&
                ((c.nationId === 0 && this.cheatFlags.invincibleSelf) ||
                  (c.nationId !== 0 && this.cheatFlags.invincibleOther));
              if (fallDmg > 0 && !isInvincible) {
                c.hp -= fallDmg;
                if (c.nationId === 0) {
                  this.marketSalePopups.push({
                    id: `fd_${this.marketSaleSeq++}`,
                    wx: nx,
                    wy: nt.height + 1.6,
                    wz: nz,
                    text: `落下-${fallDmg}`,
                    ageSec: 0,
                    durationSec: 1.8,
                    isProfit: false,
                  });
                }
                if (c.hp <= 0) {
                  if (c.job === 'soldier') this.removeDeadSoldier(c);
                  else this.removeDeadCitizen(c);
                  return { distToGoal, reachable: false };
                }
              }
            }
          }
        }
      }

      x = nx;
      z = nz;
      lastDx = dx;
      lastDz = dz;
      remDist -= step;

      if (step >= d - 1e-4) {
        if (onFinalGoal) break;
        c.routeIndex++;
      } else {
        break;
      }
    }

    c.rig.root.position.x = x;
    c.rig.root.position.z = z;
    c.rig.root.position.y = this.getGroundHeightAtWorld(x, z, c.rig.root.position.y);

    const moved = Math.hypot(x - startX, z - startZ);
    c.movedLastStep = moved > 0.0005;
    if (moved > 0.0005 || Math.hypot(lastDx, lastDz) > 0.0005) {
      const targetFacing = moved > 0.0005 ? Math.atan2(x - startX, z - startZ) : Math.atan2(lastDx, lastDz);
      const diff = normalizeAngle(targetFacing - c.rig.root.rotation.y);
      c.rig.root.rotation.y += diff * Math.min(1, dtSim * 10);
    }

    // 残り道のりの縮小監視（10分間縮まらない場合のみ再経路探索）
    const remRouteDist = this.getRemainingRouteDistance(c, goalX, goalZ);
    if (remRouteDist < c.routeBestRemainingDist - 0.05) {
      c.routeBestRemainingDist = remRouteDist;
      c.routeStallHours = 0;
      c.stuckElapsedHours = 0;
      c.stuckAnchorX = x;
      c.stuckAnchorZ = z;
    } else if (dtHours > 0) {
      c.routeStallHours += dtHours;
      c.stuckElapsedHours += dtHours;
      // ver.0.29：同じ場所から1時間以上進まない時だけ別ルート（2番目に短い経路）へ再計算
      if (c.stuckElapsedHours >= 1.0) {
        c.routeStallHours = 0;
        c.routeGoalValid = false;
        c.routeRecheckHours = GAME_CONFIG.path.recheckIntervalHours;
        this.ensureCitizenRoute(c, goalX, goalZ, 0, allowBuildingIds, allowCarrierRoad, roadOnly);
        c.stuckElapsedHours = 0;
      }
    }

    const newDistToGoal = Math.hypot(goalX - x, goalZ - z);
    if (stoppedAtBlockedEdge) {
      return { distToGoal: newDistToGoal, reachable: false };
    }
    return { distToGoal: newDistToGoal, reachable: true };
  }

  private applyCitizenSeparation(dtSim: number): void {
    const tColl0 = performance.now();
    const r = GAME_CONFIG.citizens.separationRadius;
    const rSq = r * r;
    const n = this.citizens.length;
    if (n < 2) {
      this.collisionMsAcc += performance.now() - tColl0;
      return;
    }

    const cells = this.separationCells;
    const pool = this.separationPool;
    cells.forEach((arr) => {
      arr.length = 0;
      pool.push(arr);
    });
    cells.clear();

    for (let i = 0; i < n; i++) {
      const a = this.citizens[i];
      if (!a.rig.root.visible || a.isSleepingOutside) continue;
      const cx = Math.floor(a.rig.root.position.x);
      const cz = Math.floor(a.rig.root.position.z);
      const key = ((cx + 512) << 10) | (cz + 512);
      let bucket = cells.get(key);
      if (!bucket) {
        bucket = pool.pop() ?? [];
        cells.set(key, bucket);
      }
      bucket.push(i);
    }

    const pushMul = 0.5 * Math.min(1, dtSim * 6.5);
    const mapSize = this.map?.size ?? 200;
    const halfMap = mapSize / 2;
    const isInsideBuilding = (c: CitizenActor): boolean => {
      if (!this.map) return false;
      const tx = Math.max(0, Math.min(mapSize - 1, Math.floor(c.rig.root.position.x + halfMap)));
      const tz = Math.max(0, Math.min(mapSize - 1, Math.floor(c.rig.root.position.z + halfMap)));
      const bid = this.map.tiles[getTileIndex(tx, tz, mapSize)].buildingId;
      if (!bid) return false;
      const b = this.buildingByIdMap.get(bid);
      return Boolean(b && b.type !== 'road' && b.type !== 'bridge');
    };

    for (let i = 0; i < n; i++) {
      const a = this.citizens[i];
      if (!a.rig.root.visible || a.isSleepingOutside) continue;
      if (a.carrierPhase === 'loading' || a.carrierPhase === 'unloading') continue;
      const aInside = isInsideBuilding(a);
      const cx = Math.floor(a.rig.root.position.x);
      const cz = Math.floor(a.rig.root.position.z);
      for (let dz = -1; dz <= 1; dz++) {
        for (let dxCell = -1; dxCell <= 1; dxCell++) {
          const bucket = cells.get(((cx + dxCell + 512) << 10) | (cz + dz + 512));
          if (!bucket) continue;
          for (let k = 0; k < bucket.length; k++) {
            const j = bucket[k];
            if (j <= i) continue;
            const b = this.citizens[j];
            if (b.carrierPhase === 'loading' || b.carrierPhase === 'unloading') continue;
            const dx = b.rig.root.position.x - a.rig.root.position.x;
            const dz = b.rig.root.position.z - a.rig.root.position.z;
            const dSq = dx * dx + dz * dz;
            if (dSq > 0.0001 && dSq < rSq) {
              const d = Math.sqrt(dSq);
              const indoorScale = aInside || isInsideBuilding(b) ? 0.25 : 1.0;
              const overlap = (r - d) * pushMul * indoorScale;
              const ux = dx / d;
              const uz = dz / d;
              const ax = a.rig.root.position.x - ux * overlap;
              const az = a.rig.root.position.z - uz * overlap;
              const bx = b.rig.root.position.x + ux * overlap;
              const bz = b.rig.root.position.z + uz * overlap;
              if (this.isWalkableWorldPos(ax, az, undefined, a.job === 'carrier', a.nationId)) {
                a.rig.root.position.x = ax;
                a.rig.root.position.z = az;
              }
              if (this.isWalkableWorldPos(bx, bz, undefined, b.job === 'carrier', b.nationId)) {
                b.rig.root.position.x = bx;
                b.rig.root.position.z = bz;
              }
            }
          }
        }
      }
    }
    this.collisionMsAcc += performance.now() - tColl0;
  }

  // === 住民・兵士生成 & 職業管理 ===

  private makeCitizenName(seq: number): string {
    const base = CITIZEN_NAMES[(seq - 1) % CITIZEN_NAMES.length];
    const cycle = Math.floor((seq - 1) / CITIZEN_NAMES.length);
    return cycle === 0 ? base : `${base}${cycle + 1}`;
  }

  private applyJobProfile(c: CitizenActor, job: HumanJob, weaponType?: WeaponType): void {
    this.releaseActorPoints(c.id);
    const profile = GAME_CONFIG.citizens.jobs[job];
    const wt = normalizeWeaponType(weaponType ?? c.weaponType);
    const hpRatio = c.maxHp > 0 ? c.hp / c.maxHp : 1;
    c.job = job;
    c.weaponType = wt;
    const weaponLv = job === 'soldier' ? Math.max(1, this.getWeaponLevel(c.nationId, wt)) : 1;
    const natEra = this.getNationEra(c.nationId);
    const eraGear = getEraCitizenGearLabels(job, natEra, wt, weaponLv);
    if (job === 'soldier') {
      const tier = this.getWeaponTierMeta(c.nationId, wt);
      const effMaxHp = this.getSoldierMaxHp(c.nationId, wt, c.veteranRank ?? 0);
      c.maxHp = effMaxHp;
      c.hp = Math.max(1, Math.min(c.maxHp, Math.round(c.maxHp * hpRatio)));
      c.atk = this.getWeaponEffectiveDamage(c.nationId, wt, c.veteranRank ?? 0);
      c.def = profile.def;
      c.weapon = tier ? tier.unitName : eraGear.weapon;
      c.armor = eraGear.armor;
    } else {
      c.maxHp = profile.baseHp;
      c.hp = Math.max(1, Math.min(c.maxHp, Math.round(c.maxHp * hpRatio)));
      c.atk = profile.atk;
      c.def = profile.def;
      c.weapon = eraGear.weapon;
      c.armor = eraGear.armor;
    }
    // ver.0.29：転職時に古い作業状態（特に農夫のworking状態）を確実にリセット
    c.workPhase = 'idle';
    c.workProgressHours = 0;
    c.workTargetId = null;
    if (job !== 'soldier') {
      c.manualOrder = null;
      c.manualTargetId = null;
      c.stationedTowerId = null;
      c.stationedTowerSlot = -1;
    }
    const palette = GAME_CONFIG.nations[c.nationId] ?? GAME_CONFIG.nations[0];
    c.rig.setJob(job, palette.bannerHex, wt, weaponLv, this.getNationEra(c.nationId));
  }

  private spawnCivilianActor(cx: number, y: number, cz: number, nationId = 0): CitizenActor {
    const seq = this.citizenSeq++;
    const id = `cit_${seq}`;
    const angle = Math.random() * Math.PI * 2;
    const dist = 3.2 + Math.random() * 2.0;
    let ox = cx + Math.cos(angle) * dist;
    let oz = cz + Math.sin(angle) * dist;
    const maxSpawnStep = GAME_CONFIG.map.maxStepForLandRoute + 0.05;
    const isSpawnSpotOk = (wx: number, wz: number): boolean => {
      if (!this.isOutsideBuildingWalkablePos(wx, wz, false, nationId)) return false;
      const h = this.getGroundHeightAtWorld(wx, wz, y);
      return Math.abs(h - y) <= maxSpawnStep;
    };
    if (!isSpawnSpotOk(ox, oz)) {
      const cap = this.buildings.find((b) => b.nationId === nationId && b.type === 'capital');
      const spots = cap && this.map ? getCapitalGateExteriorSpots(cap, this.map.size) : [];
      const found = spots.find((s) => isSpawnSpotOk(s.wx, s.wz)) ?? spots.find((s) => this.isOutsideBuildingWalkablePos(s.wx, s.wz, false, nationId));
      if (found) {
        ox = found.wx;
        oz = found.wz;
      } else if (this.map) {
        const ext = computeExteriorReachableMask(this.map, this.buildingByIdMap);
        const safe = findNearestExteriorTile(this.map, this.buildingByIdMap, ext, cx, cz, 8, undefined, true);
        if (safe) {
          ox = safe.wx;
          oz = safe.wz;
        }
      }
    }
    const gy = this.getGroundHeightAtWorld(ox, oz, y);
    const palette = GAME_CONFIG.nations[nationId] ?? GAME_CONFIG.nations[0];
    const rig = createHumanRig('unemployed', palette.bannerHex, 'sword', 1, this.getNationEra(nationId));
    rig.hitbox.userData.citizenId = id;
    rig.root.position.set(ox, gy, oz);
    rig.root.rotation.y = Math.random() * Math.PI * 2;
    this.actorGroup.add(rig.root);

    const profile = GAME_CONFIG.citizens.jobs.unemployed;
    const actor: CitizenActor = {
      id,
      name: this.makeCitizenName(seq),
      nationId,
      rig,
      job: 'unemployed',
      weaponType: 'sword',
      hp: profile.baseHp,
      maxHp: profile.baseHp,
      atk: profile.atk,
      def: profile.def,
      weapon: profile.weapon,
      armor: profile.armor,
      status: '自由時間',
      destination: '城下広場',
      homeBuildingId: null,
      workBuildingId: null,
      slotIndex: seq,
      baseX: cx,
      baseZ: cz + 3.2,
      targetX: ox,
      targetZ: oz,
      waitTimer: Math.random() * 1.5,
      phase: Math.random() * Math.PI * 2,
      headYaw: 0,
      headYawTarget: 0,
      isSleepingInside: false,
      isSleepingOutside: false,
      morale: 84 + (seq % 14),
      skillLv: 1 + (seq % 3),
      routeGoalX: ox,
      routeGoalZ: oz,
      routeGoalValid: false,
      routePath: [],
      routeIndex: 0,
      routeRecheckHours: 0,
      routeUnreachable: false,
      routeUnreachableReason: null,
      routeAllowIdsKey: '',
      activeMoveGoalX: ox,
      activeMoveGoalZ: oz,
      activeMoveSimClock: -999,
      routeBestRemainingDist: Infinity,
      routeStallHours: 0,
      movedLastStep: false,
      carryingResource: null,
      carryingAmount: 0,
      carrySourceId: null,
      carryDestId: null,
      carrierPhase: 'idle',
      carrierWorkTimerHours: 0,
      carrierWorkTotalHours: 0,
      carrierPendingAmount: 0,
      workPhase: 'idle',
      workProgressHours: 0,
      workTargetId: null,
      workTargetX: ox,
      workTargetZ: oz,
      workCarryResource: null,
      workCarryAmount: 0,
      isDeployed: false,
      attackCooldownSec: 0,
      attackAnimTimer: 0,
      rallyTimerHours: 0,
      rallyBarrackId: null,
      rallySpotX: ox,
      rallySpotZ: oz,
      patrolTimer: 1.5,
      stuckTimer: 0,
      stuckAnchorX: ox,
      stuckAnchorZ: oz,
      stuckElapsedHours: 0,
      stuckRetryCount: 0,
      avoidSign: seq % 2 === 0 ? 1 : -1,
      battleRole: 'none',
      combatTargetId: null,
      squadId: null,
      plunderAmount: 0,
      plunderResource: null,
      isScouting: false,
      scoutTargetNationId: null,
      scoutTimerHours: 0,
      spottedTimerHours: 0,
      spotterTimerHours: 0,
      lastSeenEnemyX: 0,
      lastSeenEnemyZ: 0,
      hasLastSeenEnemy: false,
      headSweepPhase: Math.random() * Math.PI * 2,
      spotFrameMesh: null,
      fullness: 85 + Math.random() * 15,
      carriedFood: GAME_CONFIG.economy.hunger.maxCarriedFood,
      buyMarketId: null,
      buyStallIndex: -1,
      buyTimerHours: 0,
      merchantStallIndex: -1,
      manualOrder: null,
      manualTargetX: ox,
      manualTargetZ: oz,
      manualTargetId: null,
      stationedTowerId: null,
      stationedTowerSlot: -1,
      lastJobChangeHour: this.totalGameHours,
      routeMemory: new Map(),
      xp: 0,
      veteranRank: 0,
      kills: 0,
    };
    this.citizens.push(actor);
    return actor;
  }

  private spawnInitialPopulation(cx: number, y: number, cz: number, count: number): void {
    for (let i = 0; i < count; i++) {
      this.spawnCivilianActor(cx, y, cz);
    }
    this.syncCitizenHomesAndJobs();
  }

  private spawnSoldierAt(
    nationId: number,
    wx: number,
    wy: number,
    wz: number,
    barrackId: string | null,
    weaponType: WeaponType
  ): CitizenActor {
    const seq = this.citizenSeq++;
    const id = `cit_${seq}`;
    const palette = GAME_CONFIG.nations[nationId] ?? GAME_CONFIG.nations[0];
    const normWt = normalizeWeaponType(weaponType);
    const weaponLv = Math.max(1, this.getWeaponLevel(nationId, normWt));
    const tier = this.getWeaponTierMeta(nationId, normWt);
    const rig = createHumanRig('soldier', palette.bannerHex, normWt, weaponLv, this.getNationEra(nationId));
    rig.hitbox.userData.citizenId = id;
    rig.root.position.set(wx, wy, wz);
    rig.root.rotation.y = 0;
    this.actorGroup.add(rig.root);

    const wCfg = GAME_CONFIG.weapons[normWt];
    const effHp = this.getSoldierMaxHp(nationId, normWt);
    const effAtk = this.getWeaponEffectiveDamage(nationId, normWt);
    const actor: CitizenActor = {
      id,
      name: `${palette.isPlayer ? '' : palette.name + ' '}${this.makeCitizenName(seq)}`,
      nationId,
      rig,
      job: 'soldier',
      weaponType: normWt,
      hp: effHp,
      maxHp: effHp,
      atk: effAtk,
      def: GAME_CONFIG.citizens.jobs.soldier.def,
      weapon: tier ? tier.unitName : wCfg.name,
      armor: GAME_CONFIG.citizens.jobs.soldier.armor,
      status: '警戒中',
      destination: '兵舎の庭',
      homeBuildingId: barrackId,
      workBuildingId: barrackId,
      slotIndex: seq,
      baseX: wx,
      baseZ: wz,
      targetX: wx,
      targetZ: wz,
      waitTimer: 1.5,
      phase: Math.random() * Math.PI * 2,
      headYaw: 0,
      headYawTarget: 0,
      isSleepingInside: false,
      isSleepingOutside: false,
      morale: 92 + (seq % 8),
      skillLv: 2 + (seq % 3),
      routeGoalX: wx,
      routeGoalZ: wz,
      routeGoalValid: false,
      routePath: [],
      routeIndex: 0,
      routeRecheckHours: 0,
      routeUnreachable: false,
      routeUnreachableReason: null,
      routeAllowIdsKey: '',
      activeMoveGoalX: wx,
      activeMoveGoalZ: wz,
      activeMoveSimClock: -999,
      routeBestRemainingDist: Infinity,
      routeStallHours: 0,
      movedLastStep: false,
      carryingResource: null,
      carryingAmount: 0,
      carrySourceId: null,
      carryDestId: null,
      carrierPhase: 'idle',
      carrierWorkTimerHours: 0,
      carrierWorkTotalHours: 0,
      carrierPendingAmount: 0,
      workPhase: 'idle',
      workProgressHours: 0,
      workTargetId: null,
      workTargetX: wx,
      workTargetZ: wz,
      workCarryResource: null,
      workCarryAmount: 0,
      isDeployed: false,
      attackCooldownSec: 0,
      attackAnimTimer: 0,
      rallyTimerHours: 0,
      rallyBarrackId: null,
      rallySpotX: wx,
      rallySpotZ: wz,
      patrolTimer: 1.5 + Math.random() * 2.5,
      stuckTimer: 0,
      stuckAnchorX: wx,
      stuckAnchorZ: wz,
      stuckElapsedHours: 0,
      stuckRetryCount: 0,
      avoidSign: seq % 2 === 0 ? 1 : -1,
      battleRole: 'none',
      combatTargetId: null,
      squadId: null,
      plunderAmount: 0,
      plunderResource: null,
      isScouting: false,
      scoutTargetNationId: null,
      scoutTimerHours: 0,
      spottedTimerHours: 0,
      spotterTimerHours: 0,
      lastSeenEnemyX: 0,
      lastSeenEnemyZ: 0,
      hasLastSeenEnemy: false,
      headSweepPhase: Math.random() * Math.PI * 2,
      spotFrameMesh: null,
      fullness: 85 + Math.random() * 15,
      carriedFood: GAME_CONFIG.economy.hunger.maxCarriedFood,
      buyMarketId: null,
      buyStallIndex: -1,
      buyTimerHours: 0,
      merchantStallIndex: -1,
      manualOrder: null,
      manualTargetX: wx,
      manualTargetZ: wz,
      manualTargetId: null,
      stationedTowerId: null,
      stationedTowerSlot: -1,
      lastJobChangeHour: this.totalGameHours,
      routeMemory: new Map(),
      xp: 0,
      veteranRank: 0,
      kills: 0,
    };
    this.citizens.push(actor);
    return actor;
  }

  /** 仕様書7：訓練完了時は「雑兵」1人を「兵士」へ昇格させる（人口は追加消費しない） */
  private promoteOneCitizenToSoldier(weapon: WeaponType, preferredBarrackId: string): boolean {
    const barrack =
      this.buildings.find((b) => b.id === preferredBarrackId && b.nationId === 0 && b.completed) ??
      this.buildings.find((b) => b.nationId === 0 && b.type === 'barracks' && b.completed);

    const pick = this.citizens.find((c) => c.nationId === 0 && c.job === 'recruit');
    if (!pick) return false;

    this.applyJobProfile(pick, 'soldier', weapon);
    pick.workBuildingId = barrack?.id ?? null;
    pick.homeBuildingId = barrack?.id ?? null;
    pick.workPhase = 'idle';
    pick.workProgressHours = 0;
    pick.workTargetId = null;
    pick.carryingResource = null;
    pick.carryingAmount = 0;
    pick.workCarryResource = null;
    pick.workCarryAmount = 0;
    pick.rig.setCarrying(false);
    pick.isSleepingInside = false;
    pick.isSleepingOutside = false;
    pick.rig.root.visible = true;
    pick.status = '警戒中';
    pick.destination = '兵舎・訓練';
    this.clearCitizenRoute(pick);

    if (barrack && this.map) {
      const localSpots = getBarracksCourtyardLocalSpots();
      const idx = this.citizens.filter((c) => c.nationId === 0 && c.job === 'soldier').length;
      if (idx < localSpots.length) {
        const sp = localSpots[idx];
        const wp = buildingLocalToWorld(barrack, sp.x, sp.z, this.map.size);
        pick.baseX = wp.wx;
        pick.baseZ = wp.wz;
      } else {
        const ov = getBarracksOverflowWorldSpot(barrack, idx - localSpots.length, this.map.size);
        pick.baseX = ov.wx;
        pick.baseZ = ov.wz;
      }
      pick.targetX = pick.baseX;
      pick.targetZ = pick.baseZ;
    }

    this.syncCitizenHomesAndJobs();
    return true;
  }

  /** 全国の住居割り当て＋各建物最大2人までの働き手紐づけ */
  private syncCitizenHomesAndJobs(): void {
    for (const nat of this.nations) {
      if (nat.defeated) continue;
      const nid = nat.id;
      const validIds = new Set(
        this.buildings.filter((b) => b.nationId === nid && b.completed).map((b) => b.id)
      );
      const houses = this.buildings.filter(
        (b) => b.nationId === nid && b.completed && b.type === 'house'
      );
      const barracksList = this.buildings.filter(
        (b) => b.nationId === nid && b.completed && b.type === 'barracks'
      );
      const natCitizens = this.citizens.filter((c) => c.nationId === nid);

      for (const c of natCitizens) {
        if (c.homeBuildingId && !validIds.has(c.homeBuildingId)) c.homeBuildingId = null;
        if (c.workBuildingId && !validIds.has(c.workBuildingId)) {
          c.workBuildingId = null;
          c.workPhase = 'idle';
          c.workTargetId = null;
        }
      }

      // 仕様書12：職場に一番近い空きのある民家に優先して住む。より近い民家が完成したら移住する
      const houseOcc = new Map<string, number>();
      for (const h of houses) houseOcc.set(h.id, 0);
      for (const c of natCitizens) {
        if (c.job !== 'soldier' && c.homeBuildingId && houseOcc.has(c.homeBuildingId)) {
          houseOcc.set(c.homeBuildingId, (houseOcc.get(c.homeBuildingId) ?? 0) + 1);
        }
      }
      const getHomeAnchor = (c: CitizenActor): { wx: number; wz: number } => {
        if (c.workBuildingId) {
          const wb = this.buildingByIdMap.get(c.workBuildingId);
          if (wb) return this.getBuildingWorldCenter(wb);
        }
        return { wx: c.rig.root.position.x, wz: c.rig.root.position.z };
      };
      // まず未入居者を職場最寄りの空き民家へ割り当て
      for (const c of natCitizens) {
        if (c.job === 'soldier' || c.homeBuildingId !== null) continue;
        const anchor = getHomeAnchor(c);
        let bestH: BuildingInstance | null = null;
        let bestD = Infinity;
        for (const h of houses) {
          const occ = houseOcc.get(h.id) ?? 0;
          if (occ >= GAME_CONFIG.citizens.houseCapacity) continue;
          const hc = this.getBuildingWorldCenter(h);
          const d = Math.hypot(hc.wx - anchor.wx, hc.wz - anchor.wz);
          if (d < bestD) {
            bestD = d;
            bestH = h;
          }
        }
        if (bestH) {
          c.homeBuildingId = bestH.id;
          houseOcc.set(bestH.id, (houseOcc.get(bestH.id) ?? 0) + 1);
        }
      }
      // 既に入居中の住民も、より職場に近い空き民家があれば移住する
      for (const c of natCitizens) {
        if (c.job === 'soldier' || !c.homeBuildingId || !c.workBuildingId) continue;
        const curHome = this.buildingByIdMap.get(c.homeBuildingId);
        if (!curHome) continue;
        const anchor = getHomeAnchor(c);
        const curC = this.getBuildingWorldCenter(curHome);
        const curD = Math.hypot(curC.wx - anchor.wx, curC.wz - anchor.wz);
        let bestH: BuildingInstance | null = null;
        let bestD = curD - 0.5;
        for (const h of houses) {
          if (h.id === curHome.id) continue;
          const occ = houseOcc.get(h.id) ?? 0;
          if (occ >= GAME_CONFIG.citizens.houseCapacity) continue;
          const hc = this.getBuildingWorldCenter(h);
          const d = Math.hypot(hc.wx - anchor.wx, hc.wz - anchor.wz);
          if (d < bestD) {
            bestD = d;
            bestH = h;
          }
        }
        if (bestH) {
          houseOcc.set(curHome.id, Math.max(0, (houseOcc.get(curHome.id) ?? 1) - 1));
          c.homeBuildingId = bestH.id;
          houseOcc.set(bestH.id, (houseOcc.get(bestH.id) ?? 0) + 1);
          this.clearCitizenRoute(c);
        }
      }

      const barrackOcc = new Map<string, number>();
      for (const br of barracksList) barrackOcc.set(br.id, 0);
      for (const c of natCitizens) {
        if (c.job === 'soldier' && c.homeBuildingId && barrackOcc.has(c.homeBuildingId)) {
          barrackOcc.set(c.homeBuildingId, (barrackOcc.get(c.homeBuildingId) ?? 0) + 1);
        }
      }
      for (const c of natCitizens) {
        if (c.job !== 'soldier' || c.homeBuildingId !== null) continue;
        for (const br of barracksList) {
          const occ = barrackOcc.get(br.id) ?? 0;
          if (occ < GAME_CONFIG.citizens.barracksCapacity) {
            c.homeBuildingId = br.id;
            c.workBuildingId = br.id;
            barrackOcc.set(br.id, occ + 1);
            break;
          }
        }
      }

      const assignWorkForJob = (job: AssignableJob, bType: BuildingType) => {
        const blds = this.buildings.filter(
          (b) => b.nationId === nid && b.completed && b.type === bType
        );
        const maxPer = GAME_CONFIG.buildings[bType].maxWorkers ?? GAME_CONFIG.economy.maxWorkersPerBuilding;
        const workers = natCitizens.filter((c) => c.job === job);
        if (blds.length === 0) {
          for (const w of workers) {
            w.workBuildingId = null;
            w.workPhase = 'idle';
            w.workTargetId = null;
          }
          return;
        }
        const occ = new Map<string, number>();
        for (const b of blds) occ.set(b.id, 0);
        for (const w of workers) {
          if (w.workBuildingId && occ.has(w.workBuildingId) && (occ.get(w.workBuildingId) ?? 0) < maxPer) {
            occ.set(w.workBuildingId, (occ.get(w.workBuildingId) ?? 0) + 1);
          } else {
            w.workBuildingId = null;
            w.workPhase = 'idle';
            w.workTargetId = null;
          }
        }
        for (const w of workers) {
          if (w.workBuildingId !== null) continue;
          let best: BuildingInstance | null = null;
          let bestCount = Infinity;
          for (const b of blds) {
            const cnt = occ.get(b.id) ?? 0;
            if (cnt < maxPer && cnt < bestCount) {
              best = b;
              bestCount = cnt;
            }
          }
          if (best) {
            w.workBuildingId = best.id;
            occ.set(best.id, bestCount + 1);
          }
        }
      };

      assignWorkForJob('farmer', 'farm');
      assignWorkForJob('lumberjack', 'lumber');
      assignWorkForJob('miner', 'quarry');
      assignWorkForJob('merchant', 'market');
      assignWorkForJob('fisherman', 'fishery');
      // 市場の商人に屋台番号(0..4)を一意割り当て
      const marketStallUsed = new Map<string, Set<number>>();
      for (const m of natCitizens) {
        if (m.job !== 'merchant' || !m.workBuildingId) {
          m.merchantStallIndex = -1;
          continue;
        }
        let used = marketStallUsed.get(m.workBuildingId);
        if (!used) {
          used = new Set<number>();
          marketStallUsed.set(m.workBuildingId, used);
        }
        if (m.merchantStallIndex >= 0 && m.merchantStallIndex < 5 && !used.has(m.merchantStallIndex)) {
          used.add(m.merchantStallIndex);
        } else {
          m.merchantStallIndex = -1;
        }
      }
      for (const m of natCitizens) {
        if (m.job !== 'merchant' || !m.workBuildingId || m.merchantStallIndex >= 0) continue;
        const used = marketStallUsed.get(m.workBuildingId)!;
        for (let si = 0; si < 5; si++) {
          if (!used.has(si)) {
            m.merchantStallIndex = si;
            used.add(si);
            break;
          }
        }
      }
    }
  }

  // === プレビュー表示（出入口の矢印付き） ===

  private clearPreview(): void {
    if (this.previewMesh) {
      disposeGroupGeometries(this.previewMesh);
    }
    if (this.previewMat) {
      this.previewMat.dispose();
      this.previewMat = null;
    }
    if (this.previewArrow) {
      disposeGroupGeometries(this.previewArrow);
    }
    if (this.previewArrowMat) {
      this.previewArrowMat.dispose();
      this.previewArrowMat = null;
    }
    if (this.previewRing) {
      this.previewRing.geometry.dispose();
      (this.previewRing.material as THREE.Material).dispose();
    }
    if (this.territoryPreviewRing) {
      this.territoryPreviewRing.geometry.dispose();
      (this.territoryPreviewRing.material as THREE.Material).dispose();
    }
    if (this.radiusPreviewRing) {
      this.radiusPreviewRing.geometry.dispose();
      (this.radiusPreviewRing.material as THREE.Material).dispose();
    }
    while (this.previewGroup.children.length > 0) {
      this.previewGroup.remove(this.previewGroup.children[0]);
    }
    this.previewMesh = null;
    this.previewType = null;
    this.previewRing = null;
    this.previewArrow = null;
    this.territoryPreviewRing = null;
    this.radiusPreviewRing = null;
  }

  private ensurePreviewMesh(type: BuildingType): void {
    if (this.previewType === type && this.previewMesh) return;
    this.clearPreview();
    this.previewType = type;

    const built = buildVoxelBuilding(
      type,
      this.sharedMats,
      GAME_CONFIG.nations[0].bannerHex,
      GAME_CONFIG.nations[0].roofAccentHex,
      0,
      false,
      this.getNationEra(0)
    );
    this.previewMat = new THREE.MeshStandardMaterial({
      color: 0x22c55e,
      transparent: true,
      opacity: 0.54,
      roughness: 0.4,
      depthWrite: false,
    });
    built.group.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        const mesh = obj as THREE.Mesh;
        mesh.castShadow = false;
        mesh.receiveShadow = false;
        mesh.material = this.previewMat!;
      }
    });
    this.previewMesh = built.group;
    this.previewGroup.add(built.group);

    const cfg = GAME_CONFIG.buildings[type];
    const lx = cfg.sizeX ?? cfg.size;
    const lz = cfg.sizeZ ?? cfg.size;
    const hx = lx / 2;
    const hz = lz / 2;
    const ringGeo = new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(-hx, 0.14, -hz),
      new THREE.Vector3(hx, 0.14, -hz),
      new THREE.Vector3(hx, 0.14, hz),
      new THREE.Vector3(-hx, 0.14, hz),
    ]);
    this.previewRing = new THREE.LineLoop(
      ringGeo,
      new THREE.LineBasicMaterial({ color: 0x22c55e })
    );
    this.previewGroup.add(this.previewRing);

    // 回転可能な建物に出入口の向き矢印を追加（仕様書5）
    if (cfg.rotatable) {
      const arrow = new THREE.Group();
      const mat = new THREE.MeshBasicMaterial({
        color: 0xfef08a,
        transparent: true,
        opacity: 0.92,
        depthWrite: false,
      });
      this.previewArrowMat = mat;
      const shaft = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.08, 0.95), mat);
      shaft.position.set(0, 0.3, hz + 0.55);
      const head = new THREE.Mesh(new THREE.ConeGeometry(0.38, 0.65, 4), mat);
      head.rotation.x = Math.PI / 2;
      head.rotation.y = Math.PI / 4;
      head.position.set(0, 0.3, hz + 1.25);
      arrow.add(shaft, head);
      this.previewArrow = arrow;
      this.previewGroup.add(arrow);
    }

    if (type === 'capital') {
      const r = GAME_CONFIG.map.territoryRadius;
      const pts: THREE.Vector3[] = [];
      for (let i = 0; i < 64; i++) {
        const a = (i / 64) * Math.PI * 2;
        pts.push(new THREE.Vector3(Math.cos(a) * r, 0.25, Math.sin(a) * r));
      }
      this.territoryPreviewRing = new THREE.LineLoop(
        new THREE.BufferGeometry().setFromPoints(pts),
        new THREE.LineBasicMaterial({ color: 0xfacc15, transparent: true, opacity: 0.75 })
      );
      this.previewGroup.add(this.territoryPreviewRing);
    } else if (
      type === 'lumber' ||
      type === 'quarry' ||
      type === 'ballista' ||
      type === 'watchtower' ||
      type === 'wood_yard' ||
      type === 'stone_yard'
    ) {
      const r =
        type === 'lumber'
          ? GAME_CONFIG.economy.lumberChopRadius
          : type === 'quarry'
            ? GAME_CONFIG.economy.quarryRadius
            : type === 'ballista'
              ? getEraBuildingStats('ballista', this.getNationEra(0)).ballistaRange
              : type === 'watchtower'
                ? Math.max(
                    GAME_CONFIG.weapons.bow.range * GAME_CONFIG.economy.watchtowerRangeMultiplier,
                    getEraBuildingStats('watchtower', this.getNationEra(0)).watchtowerRange
                  )
                : GAME_CONFIG.economy.supplyYard.radius;
      const pts: THREE.Vector3[] = [];
      for (let i = 0; i < 48; i++) {
        const a = (i / 48) * Math.PI * 2;
        pts.push(new THREE.Vector3(Math.cos(a) * r, 0.22, Math.sin(a) * r));
      }
      this.radiusPreviewRing = new THREE.LineLoop(
        new THREE.BufferGeometry().setFromPoints(pts),
        new THREE.LineBasicMaterial({ color: 0x4ade80, transparent: true, opacity: 0.7 })
      );
      this.previewGroup.add(this.radiusPreviewRing);
    }

    this.previewGroup.visible = false;
  }

  private updatePreviewVisual(val: PlacementValidation | null): void {
    if (!this.map || !this.previewMesh || !this.previewRing || !val) {
      this.previewGroup.visible = false;
      return;
    }
    const halfMap = this.map.size / 2;
    const span = getBuildingWorldSpan(
      this.previewType ?? 'house',
      val.size,
      val.rotation,
      val.sizeX,
      val.sizeZ
    );
    const wx = val.originX + span.spanX / 2 - halfMap;
    const wz = val.originZ + span.spanZ / 2 - halfMap;
    const rotRad = (val.rotation * Math.PI) / 2;

    this.previewGroup.visible = true;
    this.previewMesh.position.set(wx, val.baseHeight, wz);
    this.previewMesh.rotation.y = rotRad;
    this.previewRing.position.set(wx, val.baseHeight, wz);
    this.previewRing.rotation.y = rotRad;
    if (this.previewArrow) {
      this.previewArrow.position.set(wx, val.baseHeight, wz);
      this.previewArrow.rotation.y = rotRad;
    }
    if (this.territoryPreviewRing) {
      this.territoryPreviewRing.position.set(wx, val.baseHeight, wz);
    }
    if (this.radiusPreviewRing) {
      this.radiusPreviewRing.position.set(wx, val.baseHeight, wz);
      (this.radiusPreviewRing.material as THREE.LineBasicMaterial).color.setHex(
        val.valid ? 0x4ade80 : 0xef4444
      );
    }

    const col = val.valid ? (this.lockedPlacement ? 0xfacc15 : 0x22c55e) : 0xef4444;
    if (this.previewMat) {
      this.previewMat.color.setHex(col);
      this.previewMat.opacity = this.lockedPlacement ? 0.68 : 0.48;
    }
    (this.previewRing.material as THREE.LineBasicMaterial).color.setHex(col);
  }

  // === 時間・季節・経済計算 ===

  private getCalendar() {
    const t = GAME_CONFIG.time;
    const totalDays = Math.floor(this.totalGameHours / t.hoursPerDay);
    const hourOfDay = this.totalGameHours - totalDays * t.hoursPerDay;
    const hour = Math.floor(hourOfDay);
    const minute = Math.floor((hourOfDay - hour) * 60);
    const day = (totalDays % t.daysPerMonth) + 1;
    const totalMonths = Math.floor(totalDays / t.daysPerMonth);
    const month = (totalMonths % t.monthsPerYear) + 1;
    const year = Math.floor(totalMonths / t.monthsPerYear) + 1;
    const season = t.seasons[month - 1] ?? '春';
    return { year, month, day, hour, minute, season };
  }

  private getSeasonName(): string {
    return this.getCalendar().season;
  }

  private computeResourceBreakdowns(): Record<ResourceKey, ResourceBreakdown> {
    const make = (summary: string): ResourceBreakdown => ({
      incomePerDay: 0,
      expensePerDay: 0,
      netPerDay: 0,
      sources: [],
      summary,
    });
    const b: Record<ResourceKey, ResourceBreakdown> = {
      gold: make('市場の商いと交易協定による商隊往来からの1日見込み収入です。'),
      food: make('農場の収穫（秋+25%）・漁港の漁獲（夏+10%）と、毎日3食の人口消費見込みです。'),
      wood: make('伐採所の勤務時間・木への往復時間・伐採・荷運びの積降ろし時間を踏まえた1日見込みです。'),
      stone: make('石切場の勤務時間・岩への往復時間・採掘・荷運びの積降ろし時間を踏まえた1日見込みです。'),
    };

    const pop = this.getPlayerPopulationCount();
    if (!this.hasPlayerCapital()) {
      return b;
    }

    const econ = GAME_CONFIG.economy;
    const roadMul = GAME_CONFIG.path.roadSpeedMultiplier;
    const moveMult = this.numCheat('moveSpeedMult', 1, 0);
    const prodMult = this.numCheat('productionMult', 1, 0);
    const gatherMult = this.numCheat('gatherTimeMult', 1, 0);
    const walkSpd = GAME_CONFIG.citizens.walkSpeed * moveMult;
    const carrierSpd = GAME_CONFIG.citizens.carrierSpeed * moveMult;
    const effWalkUnitsPerHour = Math.max(0.25, walkSpd * this.realSecondsPerGameHour * (1 + (roadMul - 1) * 0.35));
    const effCarrierUnitsPerHour = Math.max(0.25, carrierSpd * this.realSecondsPerGameHour * (1 + (roadMul - 1) * 0.5));
    const workHoursShift = Math.max(1, econ.workerReturnHour - GAME_CONFIG.citizens.workStartHour); // 6時〜17時 = 11時間
    const farmerShift = Math.max(1, GAME_CONFIG.citizens.workEndHour - GAME_CONFIG.citizens.workStartHour); // 6時〜18時 = 12時間

    const capBld = this.buildings.find((inst) => inst.nationId === 0 && inst.type === 'capital');
    const capPos = capBld ? this.getBuildingWorldCenter(capBld) : null;
    const carriers = this.citizens.filter((c) => c.nationId === 0 && c.job === 'carrier').length;
    const effCarrierMaxLoad = Math.max(1, this.numCheat('carrierMaxLoad', econ.carrierMaxLoad, 0));
    const effLoadHoursPerUnit = this.numCheat('carrierLoadMinPerUnit', econ.carrierLoadHoursPerUnit * 60, 0) / 60;

    const prodBuildings = this.buildings.filter(
      (inst) =>
        inst.nationId === 0 &&
        inst.completed &&
        (inst.type === 'lumber' || inst.type === 'quarry' || inst.type === 'farm' || inst.type === 'fishery')
    );

    // 荷運びの1日あたり平均搬送上限を算出（全生産建物への往復 + 積込・荷下ろし）
    let carrierTotalCapPerDay = 0;
    if (carriers > 0 && capPos && prodBuildings.length > 0) {
      let distSum = 0;
      for (const pb of prodBuildings) {
        const pc = this.getBuildingWorldCenter(pb);
        distSum += Math.hypot(pc.wx - capPos.wx, pc.wz - capPos.wz);
      }
      const avgDist = Math.max(4, distSum / prodBuildings.length);
      const roundTripHours = (avgDist * 2) / effCarrierUnitsPerHour;
      const loadUnloadHours = 2 * effCarrierMaxLoad * effLoadHoursPerUnit;
      const cycleHours = Math.max(0.35, roundTripHours + loadUnloadHours);
      const tripsPerDay = Math.max(0, farmerShift / cycleHours);
      carrierTotalCapPerDay = carriers * tripsPerDay * effCarrierMaxLoad;
    }

    const rawOutputs: Array<{ bld: BuildingInstance; res: ResourceKey; label: string; rawPerDay: number; detail: string }> = [];
    let totalRawForCarrier = 0;

    const eraBonus0 = this.getNationEraBonus(0);
    for (const inst of prodBuildings) {
      const cfg = GAME_CONFIG.buildings[inst.type];
      const instEra = (inst.era ?? this.getNationEra(0)) as EraIndex;
      const eraStats = getEraBuildingStats(inst.type, instEra);
      const roadEff = this.getBuildingRoadEfficiencyMult(inst);
      const bEffMult =
        eraStats.gatherMult * eraBonus0.productionMult * eraBonus0.gatherSpeedMult * roadEff;
      const workers = this.getWorkersForBuilding(inst.id).length;
      const halfPenalty = inst.hp <= inst.maxHp * 0.5 ? 0.5 : 1.0;
      const bc = this.getBuildingWorldCenter(inst);
      const storageCap = this.getBuildingLocalStorageCap(inst);

      if (workers === 0) {
        b[inst.type === 'farm' || inst.type === 'fishery' ? 'food' : inst.type === 'lumber' ? 'wood' : 'stone'].sources.push({
          label: `${cfg.name}（人員なし）`,
          amountPerDay: 0,
          detail: '作業者が割り振られていません',
        });
        continue;
      }

      if (inst.storedAmount >= storageCap) {
        b[inst.type === 'farm' || inst.type === 'fishery' ? 'food' : inst.type === 'lumber' ? 'wood' : 'stone'].sources.push({
          label: `${cfg.name}（貯蔵満杯）`,
          amountPerDay: 0,
          detail: `在庫${inst.storedAmount}/${storageCap}のため停止中`,
        });
        continue;
      }

      let res: ResourceKey = 'wood';
      let rawPerDay = 0;
      let detail = '';

      if (inst.type === 'lumber') {
        res = 'wood';
        const tree = this.terrainVisuals?.findNearestTree(inst.originX, inst.originZ, inst.size, econ.lumberChopRadius);
        const dist = tree ? Math.hypot(tree.wx - bc.wx, tree.wz - bc.wz) : 6.0;
        const roundTripHours = (Math.max(2, dist) * 2) / effWalkUnitsPerHour;
        const chopHours = Math.max(0.05, (econ.lumberChopHours * gatherMult) / Math.max(0.1, bEffMult));
        const woodPerTree = Math.max(econ.lumberWoodPerTree, Math.round(getEraDef(instEra).lumberPer30MinPair / 2)) * prodMult;
        const treesPerCarry = Math.max(1, Math.floor(econ.workerCarryMax / Math.max(1, woodPerTree)));
        const carryCycleHours = roundTripHours + treesPerCarry * chopHours + 0.08;
        const carryYield = Math.min(econ.workerCarryMax, treesPerCarry * woodPerTree);
        const perWorkerDay = (workHoursShift / carryCycleHours) * carryYield;
        rawPerDay = perWorkerDay * workers * halfPenalty;
        detail = `${workers}名・勤務${workHoursShift}h・往復${roundTripHours.toFixed(1)}h・伐採${chopHours.toFixed(1)}h/本`;
      } else if (inst.type === 'quarry') {
        res = 'stone';
        const rock = this.terrainVisuals?.findNearestRock(inst.originX, inst.originZ, inst.size, econ.quarryRadius);
        const dist = rock ? Math.hypot(rock.wx - bc.wx, rock.wz - bc.wz) : 6.5;
        const roundTripHours = (Math.max(2, dist) * 2) / effWalkUnitsPerHour;
        const mineHours = Math.max(
          0.1,
          ((rock && this.terrainVisuals
            ? this.terrainVisuals.getRockMineHours(rock.id)
            : econ.quarryMineHours) *
            gatherMult) /
            Math.max(0.1, bEffMult)
        );
        const stonePerTrip = econ.quarryStonePerTrip * prodMult;
        const cycleHours = roundTripHours + mineHours + 0.1;
        const perWorkerDay = (workHoursShift / cycleHours) * stonePerTrip;
        rawPerDay = perWorkerDay * workers * halfPenalty;
        detail = `${workers}名・勤務${workHoursShift}h・往復${roundTripHours.toFixed(1)}h・採掘${mineHours.toFixed(1)}h`;
      } else if (inst.type === 'farm') {
        res = 'food';
        const per2h = this.isFarmSwamp(inst)
          ? econ.farmSwampFoodPer2HoursPerFarmer
          : econ.farmPlainsFoodPer2HoursPerFarmer;
        const foodPerHour = (per2h / 2) * prodMult * bEffMult;
        rawPerDay = farmerShift * foodPerHour * workers * halfPenalty;
        detail = `${workers}名・勤務${farmerShift}h・${this.isFarmSwamp(inst) ? '沼地' : '平原/森林'}${(per2h * bEffMult).toFixed(1)}/2h`;
      } else if (inst.type === 'fishery') {
        res = 'food';
        const avgCatch = (econ.fisheryCatchMin + econ.fisheryCatchMax) * 0.5 * prodMult * bEffMult;
        const voyageCycle = econ.fisheryTripHours + 0.3;
        const tripsPerDay = Math.max(0.5, farmerShift / voyageCycle);
        rawPerDay = tripsPerDay * avgCatch * Math.min(2, workers) * halfPenalty;
        detail = `漁師${workers}名・${econ.fisheryTripHours}h航海で平均${avgCatch.toFixed(1)}個/隻`;
      }

      if (roadEff > 1.01) detail += '・道路+15%';
      if (halfPenalty < 1.0) detail += '・損傷減産50%';
      totalRawForCarrier += rawPerDay;
      rawOutputs.push({ bld: inst, res, label: `${getBuildingDisplayName(inst.type, instEra)}（${workers}名）`, rawPerDay, detail });
    }

    // 荷運びの搬入能力が足りない場合は按分して実搬入見込みを反映
    const carrierFactor =
      prodBuildings.length === 0
        ? 1
        : carriers === 0
          ? 0.25
          : totalRawForCarrier > 0
            ? Math.min(1, carrierTotalCapPerDay / totalRawForCarrier)
            : 1;

    for (const item of rawOutputs) {
      const effAmount = Math.round(item.rawPerDay * carrierFactor);
      b[item.res].incomePerDay += effAmount;
      const carrierNote =
        carriers === 0
          ? '／荷運び不在のため搬入停滞'
          : carrierFactor < 0.99
            ? `／荷運び律速×${Math.round(carrierFactor * 100)}%`
            : '';
      b[item.res].sources.push({
        label: item.label,
        amountPerDay: effAmount,
        detail: `${item.detail}${carrierNote}`,
      });
    }

    // ver.0.29：毎日3食（8時・12時・21時に1人1個）
    const estFoodDemand = Math.round(pop * econ.foodConsumedPerPopPerDay);
    if (estFoodDemand > 0) {
      b.food.expensePerDay += estFoodDemand;
      b.food.sources.push({
        label: `日々の食事（${pop}人 × 3食[8/12/21時]）`,
        amountPerDay: -estFoodDemand,
        detail: '8時・12時・21時に保存量から1人1個ずつ消費（0の間は作業速度0.5倍）',
      });
    }

    // ver.0.34：市場の国内商い＋他国との交易協定（商隊）収入
    const playerEra = this.getNationEra(0);
    const completedMarkets = this.buildings.filter(
      (bld) => bld.nationId === 0 && bld.completed && bld.type === 'market'
    );
    if (completedMarkets.length > 0) {
      const merchants = this.citizens.filter((c) => c.nationId === 0 && c.job === 'merchant').length;
      const effStalls = Math.max(completedMarkets.length, merchants);
      let connectedMarkets = 0;
      for (const mk of completedMarkets) {
        if (this.isBuildingRoadConnected(mk)) connectedMarkets++;
      }
      const roadAvgMult = 1 + (connectedMarkets / completedMarkets.length) * 0.15;
      const marketGoldDay = Math.round(effStalls * (12 + playerEra * 5) * roadAvgMult);
      b.gold.incomePerDay += marketGoldDay;
      b.gold.sources.push({
        label: `市場の商い（市場${completedMarkets.length}軒・商人${merchants}人）`,
        amountPerDay: marketGoldDay,
        detail: `1軒・1人ごとに金貨+${12 + playerEra * 5}/日（街道接続で+15%）`,
      });
    }
    let activeTradePartners = 0;
    for (const nat of this.nations) {
      if (nat.id === 0 || nat.defeated) continue;
      const rel = this.ensureDiplomaticRelation(0, nat.id);
      if (rel.tradeActive && !findActiveWar(this.wars, 0, nat.id)) {
        activeTradePartners++;
      }
    }
    if (activeTradePartners > 0) {
      const caravanGoldDay = activeTradePartners * (24 + playerEra * 8);
      b.gold.incomePerDay += caravanGoldDay;
      b.gold.sources.push({
        label: `交易協定・商隊往来（${activeTradePartners}か国）`,
        amountPerDay: caravanGoldDay,
        detail: '商隊が相手国と往来し、金貨と相手国の特産資源をもたらします',
      });
    }
    if (completedMarkets.length === 0 && activeTradePartners === 0) {
      b.gold.sources.push({
        label: '市場・交易（未開始）',
        amountPerDay: 0,
        detail: '市場を建てるか外交タブで交易協定を結ぶと金貨と特産品が得られます',
      });
    }

    (Object.keys(b) as ResourceKey[]).forEach((k) => {
      b[k].netPerDay = b[k].incomePerDay - b[k].expensePerDay;
    });
    return b;
  }

  // === 戦闘エフェクト（仕様書15：プール＆上限付き） ===

  private spawnArrowFx(fromX: number, fromY: number, fromZ: number, toX: number, toY: number, toZ: number): void {
    if (this.projectiles.length >= this.MAX_ARROWS) return;
    const mesh = this.arrowPool.pop() ?? new THREE.Mesh(this.arrowGeo, this.arrowMat);
    mesh.visible = true;
    mesh.position.set(fromX, fromY + 0.52, fromZ);
    mesh.lookAt(toX, toY + 0.45, toZ);
    if (mesh.parent !== this.fxGroup) this.fxGroup.add(mesh);
    this.projectiles.push({
      mesh,
      startX: fromX,
      startY: fromY + 0.52,
      startZ: fromZ,
      endX: toX,
      endY: toY + 0.45,
      endZ: toZ,
      t: 0,
      duration: 0.24,
    });
  }

  private spawnSlashFx(x: number, y: number, z: number, facingRad: number): void {
    if (this.slashes.length >= this.MAX_SLASHES) return;
    const mesh = this.slashPool.pop() ?? new THREE.Mesh(this.slashGeo, this.slashMat);
    mesh.visible = true;
    mesh.scale.setScalar(0.85);
    mesh.position.set(x + Math.sin(facingRad) * 0.55, y + 0.42, z + Math.cos(facingRad) * 0.55);
    mesh.rotation.z = -facingRad + Math.PI / 2;
    if (mesh.parent !== this.fxGroup) this.fxGroup.add(mesh);
    this.slashes.push({ mesh, t: 0, duration: 0.18 });
  }

  private updateFx(dtSim: number): void {
    if (dtSim <= 0) return;
    const tFx0 = performance.now();
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const p = this.projectiles[i];
      p.t += dtSim / p.duration;
      if (p.t >= 1) {
        p.mesh.visible = false;
        this.arrowPool.push(p.mesh);
        this.projectiles.splice(i, 1);
      } else {
        const arc = Math.sin(p.t * Math.PI) * 0.85;
        p.mesh.position.set(
          THREE.MathUtils.lerp(p.startX, p.endX, p.t),
          THREE.MathUtils.lerp(p.startY, p.endY, p.t) + arc,
          THREE.MathUtils.lerp(p.startZ, p.endZ, p.t)
        );
      }
    }
    for (let i = this.slashes.length - 1; i >= 0; i--) {
      const s = this.slashes[i];
      s.t += dtSim / s.duration;
      if (s.t >= 1) {
        s.mesh.visible = false;
        this.slashPool.push(s.mesh);
        this.slashes.splice(i, 1);
      } else {
        const sc = 0.8 + s.t * 0.7;
        s.mesh.scale.setScalar(sc);
      }
    }
    this.fxMsAcc += performance.now() - tFx0;
  }

  // === 建物破壊・制圧処理 ===

  private destroyBuilding(b: BuildingInstance, attackerNationId = 0): void {
    if (!this.map) return;
    const isCapital = b.type === 'capital';
    const defeatedNationId = b.nationId;

    const mesh = this.buildingMeshes.get(b.id);
    if (mesh) {
      disposeGroupGeometries(mesh);
      this.buildingGroup.remove(mesh);
      this.buildingMeshes.delete(b.id);
    }
    const bSpan = getBuildingWorldSpan(b.type, b.size, b.rotation, b.sizeX, b.sizeZ);
    for (let dz = 0; dz < bSpan.spanZ; dz++) {
      for (let dx = 0; dx < bSpan.spanX; dx++) {
        const t = this.map.tiles[getTileIndex(b.originX + dx, b.originZ + dz, this.map.size)];
        if (t.buildingId === b.id) t.buildingId = null;
      }
    }

    const idx = this.buildings.findIndex((x) => x.id === b.id);
    if (idx >= 0) this.buildings.splice(idx, 1);
    this.buildingByIdMap.delete(b.id);
    this.releasePointsForBuilding(b.id);
    this.labelsDirty = true;
    this.invasionTargetIds = this.invasionTargetIds.filter((id) => id !== b.id);
    if (this.selectedBuildingId === b.id) {
      this.selectedBuildingId = null;
      this.buildingSelRing.visible = false;
    }

    if (b.type === 'fishery') {
      this.removeFisheryBoatMeshes(b.id);
    }
    if (b.type === 'watchtower') {
      for (const c of this.citizens) {
        if (c.stationedTowerId === b.id) {
          c.stationedTowerId = null;
          c.stationedTowerSlot = -1;
          c.rig.root.position.y = this.getGroundHeightAtWorld(c.rig.root.position.x, c.rig.root.position.z, c.rig.root.position.y);
          this.clearCitizenRoute(c);
        }
      }
    }
    if (this.isWallConnectableBuilding(b)) {
      this.refreshWallsAround(b.originX, b.originZ, bSpan.spanX, bSpan.spanZ);
    }
    this.recomputeTileDevelopment();

    // 攻撃国側の目標リストからも削除
    for (const n of this.nations) {
      if (n.invasionTargetIds) {
        n.invasionTargetIds = n.invasionTargetIds.filter((id) => id !== b.id);
      }
    }

    // 建物破壊時は破壊された建物の範囲（宮廷陥落時は全体）の経路を再構築
    if (isCapital || b.type === 'office') {
      this.invalidateAllCitizenRoutes();
    } else {
      this.invalidateRoutesInRect(b.originX, b.originZ, b.originX + bSpan.spanX - 1, b.originZ + bSpan.spanZ - 1, 'obstacle');
    }

    // === 仕様書6：宮廷破壊による滅亡・譲渡・勝敗 ===
    if (isCapital) {
      const defNat = this.nations.find((n) => n.id === defeatedNationId);
      const atkNat = this.nations.find((n) => n.id === attackerNationId);
      if (defNat) {
        defNat.defeated = true;
        defNat.invasionActive = false;
        defNat.invasionTargetNationId = null;
        defNat.invasionTargetIds = [];
      }

      // 敗北判定：自国の宮廷が破壊された
      if (defeatedNationId === 0) {
        this.defeat = true;
        this.speedIndex = 0;
        this.invasionActive = false;
        this.invasionPlanningMode = false;
        this.clearActiveBattle();
        const bc = this.getBuildingWorldCenter(b);
        gameAudio.play('build_destroy', 'GameEngine.destroyBuilding(自国宮廷)', {
          isOffscreen: this.isWorldPosOffscreen(bc.wx, bc.wz),
        });
        gameAudio.play('milestone_defeat', 'GameEngine.destroyBuilding(敗北)');
        this.showToast(`自国の宮廷が${atkNat?.name ?? '敵国'}に破壊されました… 敗北です。`, 'error');
        this.emitSnapshot(true);
        return;
      }

      if (this.activeBattle && (this.activeBattle.attackerNationId === defeatedNationId || this.activeBattle.defenderNationId === defeatedNationId)) {
        this.clearActiveBattle();
      }

      // 領土・残った建物・住民を攻め落とした国へ譲渡（兵士は消滅）
      const winnerPalette = GAME_CONFIG.nations[attackerNationId] ?? GAME_CONFIG.nations[0];
      for (const t of this.map.tiles) {
        if (t.nationId === defeatedNationId) t.nationId = attackerNationId;
      }
      for (const ob of this.buildings) {
        if (ob.nationId === defeatedNationId) {
          ob.nationId = attackerNationId;
          ob.hp = Math.max(ob.hp, Math.round(ob.maxHp * 0.5));
          const oldM = this.buildingMeshes.get(ob.id);
          if (oldM) {
            const pos = oldM.position.clone();
            const rot = oldM.rotation.y;
            disposeGroupGeometries(oldM);
            this.buildingGroup.remove(oldM);
            const rebuilt = buildVoxelBuilding(
              ob.type,
              this.sharedMats,
              winnerPalette.bannerHex,
              winnerPalette.roofAccentHex,
              ob.wallMask ?? 0,
              Boolean(ob.legacyHouse2x2),
              (ob.era ?? this.getNationEra(attackerNationId)) as EraIndex
            );
            rebuilt.group.position.copy(pos);
            rebuilt.group.rotation.y = rot;
            this.tagBuildingMeshes(rebuilt.group, ob.id);
            ob.soldierSpots = rebuilt.soldierSpots;
            this.buildingGroup.add(rebuilt.group);
            this.buildingMeshes.set(ob.id, rebuilt.group);
          }
          if (attackerNationId === 0) {
            this.invasionTargetIds = this.invasionTargetIds.filter((id) => id !== ob.id);
          }
        }
      }

      for (let i = this.citizens.length - 1; i >= 0; i--) {
        const cit = this.citizens[i];
        if (cit.nationId !== defeatedNationId) continue;
        if (cit.job === 'soldier') {
          // 滅亡した国の兵士は消滅
          if (this.selectedCitizenId === cit.id) {
            this.selectedCitizenId = null;
            this.selectionRing.visible = false;
          }
          this.actorGroup.remove(cit.rig.root);
          cit.rig.dispose();
          this.releaseActorPoints(cit.id);
          this.citizens.splice(i, 1);
          this.activeCitizenSet.delete(cit);
        } else {
          // 仕様書7：住民の所属国を攻め落とした国に変える（雑兵の帯色も更新）
          cit.nationId = attackerNationId;
          cit.workBuildingId = null;
          cit.homeBuildingId = null;
          cit.workPhase = 'idle';
          cit.carrierPhase = 'idle';
          cit.carrySourceId = null;
          cit.carryDestId = null;
          cit.battleRole = 'none';
          cit.combatTargetId = null;
          if (cit.job === 'recruit') {
            this.applyJobProfile(cit, 'recruit');
          }
          this.clearCitizenRoute(cit);
        }
      }

      // 攻め落とした側の侵略を完了
      if (atkNat) {
        atkNat.invasionActive = false;
        atkNat.invasionTargetNationId = null;
        atkNat.invasionTargetIds = [];
        atkNat.lastActionText = `${defNat?.name ?? '他国'}を滅亡`;
      }
      for (const c of this.citizens) {
        if (c.nationId === attackerNationId && c.isDeployed) {
          c.isDeployed = false;
          c.status = '警戒中';
          this.clearCitizenRoute(c);
        }
      }

      this.terrainVisuals?.rebuildBorders();
      this.syncCitizenHomesAndJobs();
      const capCenter = this.getBuildingWorldCenter(b);
      gameAudio.play('build_destroy', 'GameEngine.destroyBuilding(敵宮廷)', {
        isOffscreen: this.isWorldPosOffscreen(capCenter.wx, capCenter.wz),
      });
      if (attackerNationId === 0) {
        gameAudio.play('milestone_territory', 'GameEngine.destroyBuilding(領土獲得)');
      }
      this.showToast(
        `${defNat?.name ?? '他国'}が滅亡しました！領土・建物・住民は${atkNat?.name ?? '勝者'}に帰属します。`,
        'success'
      );

      // 勝利条件：自国以外のすべての国が滅亡
      const aliveEnemies = this.nations.filter((n) => !n.isPlayer && !n.defeated).length;
      if (aliveEnemies === 0) {
        this.victory = true;
        this.speedIndex = 0;
        this.invasionActive = false;
        this.invasionPlanningMode = false;
        gameAudio.play('milestone_victory', 'GameEngine.destroyBuilding(勝利)');
        this.emitSnapshot(true);
        return;
      }

      this.notifyAiWorldEvent(
        '国滅亡',
        `${defNat?.name ?? '他国'}が${atkNat?.name ?? '勝者'}により滅亡した`
      );
      this.endWarsForDefeatedNation(defeatedNationId, atkNat?.name ?? '勝者', defNat?.name ?? '他国');
    } else {
      const bc = this.getBuildingWorldCenter(b);
      gameAudio.play('build_destroy', 'GameEngine.destroyBuilding', {
        isOffscreen: this.isWorldPosOffscreen(bc.wx, bc.wz),
      });
      const destroyedOwner = this.nations.find((n) => n.id === defeatedNationId);
      if (destroyedOwner) {
        destroyedOwner.lastBuildingDestroyedDay = Math.floor(this.totalGameHours / 24);
      }
      const bName = GAME_CONFIG.buildings[b.type].name;
      // 仕様書12：戦争時に役所を破壊するとその範囲の領土・建物・居住住民が破壊側の国へ移る
      if (b.type === 'office' && attackerNationId !== defeatedNationId) {
        this.transferOfficeTerritoryOnCapture(b, attackerNationId);
        const atkNat = this.nations.find((n) => n.id === attackerNationId);
        this.showToast(
          `${destroyedOwner?.name ?? '敵国'}の役所を破壊し、周囲の領土・建物・住民を${atkNat?.name ?? '勝者'}が獲得しました。`,
          'success'
        );
        if (attackerNationId === 0) {
          gameAudio.play('milestone_territory', 'GameEngine.destroyBuilding(役所制圧)');
        }
      } else {
        this.showToast(`${bName}が破壊されました。`, 'info');
      }
      const activeWar = findActiveWar(this.wars, attackerNationId, defeatedNationId);
      if (activeWar) {
        activeWar.buildingsDestroyed += 1;
        this.queueWarUpdateEvent(`${destroyedOwner?.name ?? 'ある国'}の${bName}が破壊された`);
      }
      if (
        b.type === 'barracks' ||
        b.type === 'warehouse' ||
        b.type === 'farm' ||
        b.type === 'lumber' ||
        b.type === 'quarry'
      ) {
        this.notifyAiWorldEvent(
          '重要建物破壊',
          `${destroyedOwner?.name ?? 'ある国'}の${bName}が破壊された`
        );
        if (destroyedOwner) {
          this.recordNationEvent(destroyedOwner, `自国の${bName}が破壊された`);
        }
      }
    }

    if (this.invasionActive && this.invasionTargetIds.length === 0) {
      this.invasionActive = false;
      for (const c of this.citizens) {
        if (c.nationId === 0 && c.isDeployed) {
          c.isDeployed = false;
          c.status = '警戒中';
          this.clearCitizenRoute(c);
        }
      }
      this.showToast('指定目標をすべて制圧し、軍が帰還します。', 'success');
    }
    this.snapshotDirty = true;
  }

  private removeDeadCitizen(c: CitizenActor): void {
    if (this.selectedCitizenId === c.id) {
      this.selectedCitizenId = null;
      this.selectionRing.visible = false;
    }
    if (c.spotFrameMesh) {
      this.actorGroup.remove(c.spotFrameMesh);
      c.spotFrameMesh = null;
    }
    this.actorGroup.remove(c.rig.root);
    c.rig.dispose();
    this.releaseActorPoints(c.id);
    const idx = this.citizens.findIndex((x) => x.id === c.id);
    if (idx >= 0) this.citizens.splice(idx, 1);
    this.activeCitizenSet.delete(c);
    this.snapshotDirty = true;
  }

  private createInitialFishingBoats(
    buildingId: string,
    nationId: number,
    _baseHeight: number,
    originX: number,
    originZ: number,
    rotation: number
  ): FishingBoatState[] {
    const mapSize = this.map?.size ?? 200;
    const dummy = { type: 'fishery' as BuildingType, originX, originZ, size: 5, sizeX: 3, sizeZ: 5, rotation };
    const d0 = buildingLocalToWorld(dummy, -0.7, 3.85, mapSize);
    const d1 = buildingLocalToWorld(dummy, 0.7, 3.85, mapSize);
    const rotY = (rotation * Math.PI) / 2;
    return [
      {
        id: `${buildingId}_boat_0`,
        buildingId,
        nationId,
        slotIndex: 0,
        workerId: null,
        phase: 'docked',
        tripTimerHours: 0,
        catchAmount: 0,
        x: d0.wx,
        z: d0.wz,
        rotY,
        targetX: d0.wx,
        targetZ: d0.wz,
        retargetTimer: 0,
      },
      {
        id: `${buildingId}_boat_1`,
        buildingId,
        nationId,
        slotIndex: 1,
        workerId: null,
        phase: 'docked',
        tripTimerHours: 0,
        catchAmount: 0,
        x: d1.wx,
        z: d1.wz,
        rotY,
        targetX: d1.wx,
        targetZ: d1.wz,
        retargetTimer: 0,
      },
    ];
  }

  private removeFisheryBoatMeshes(buildingId: string): void {
    for (const slot of [0, 1]) {
      const key = `${buildingId}_${slot}`;
      const m = this.boatMeshes.get(key);
      if (m) {
        disposeGroupGeometries(m);
        this.buildingGroup.remove(m);
        this.boatMeshes.delete(key);
      }
    }
  }

  private syncFisheryBoatMeshes(b: BuildingInstance): void {
    if (!b.fishingBoats) {
      b.fishingBoats = this.createInitialFishingBoats(
        b.id,
        b.nationId,
        b.baseHeight,
        b.originX,
        b.originZ,
        b.rotation
      );
    }
    const seaY = GAME_CONFIG.map.seaLevel + 0.04;
    for (const boat of b.fishingBoats) {
      const key = `${b.id}_${boat.slotIndex}`;
      let mesh = this.boatMeshes.get(key);
      if (!mesh) {
        mesh = createFishingBoatMesh(this.sharedMats);
        this.buildingGroup.add(mesh);
        this.boatMeshes.set(key, mesh);
      }
      mesh.position.set(boat.x, seaY, boat.z);
      mesh.rotation.y = boat.rotY;
      mesh.visible = true;
    }
  }

  private findSeaRoamTarget(b: BuildingInstance, slotIndex: number): { wx: number; wz: number } {
    const mapSize = this.map?.size ?? 200;
    const dock = buildingLocalToWorld(b, slotIndex === 0 ? -0.7 : 0.7, 3.85, mapSize);
    if (!this.map) return dock;
    const half = mapSize / 2;
    const { pierTiles } = getFisheryTileRoles(b.originX, b.originZ, b.rotation);
    const pier = pierTiles[0] ?? { tx: b.originX, tz: b.originZ };
    const candidates: Array<{ wx: number; wz: number }> = [];
    for (let dz = -16; dz <= 16; dz += 2) {
      for (let dx = -16; dx <= 16; dx += 2) {
        const d = Math.hypot(dx, dz);
        if (d < 4.5 || d > 16) continue;
        const tx = pier.tx + dx;
        const tz = pier.tz + dz;
        if (!inBounds(tx, tz, mapSize)) continue;
        const t = this.map.tiles[getTileIndex(tx, tz, mapSize)];
        if (t.biome === 'water' && !t.isRiver && t.waterKind !== 'river') {
          candidates.push({ wx: tx - half + 0.5, wz: tz - half + 0.5 });
        }
      }
    }
    if (candidates.length === 0) return dock;
    return candidates[Math.floor(Math.random() * candidates.length)];
  }

  private stepFisheryBoats(dtSim: number, dtHours: number, isWorkHours: boolean): void {
    if (!this.map) return;
    const mapSize = this.map.size;
    const seaY = GAME_CONFIG.map.seaLevel + 0.04;
    const econ = GAME_CONFIG.economy;

    for (const b of this.buildings) {
      if (!b.completed || b.type !== 'fishery') continue;
      const cap = this.getBuildingLocalStorageCap(b);
      const bEra = (b.era ?? this.getNationEra(b.nationId)) as EraIndex;
      const fStats = getEraBuildingStats('fishery', bEra);
      const eraBonus = this.getNationEraBonus(b.nationId);
      const roadEff = this.getBuildingRoadEfficiencyMult(b);
      this.syncFisheryBoatMeshes(b);
      if (!b.fishingBoats) continue;

      for (const boat of b.fishingBoats) {
        const dockW = buildingLocalToWorld(b, boat.slotIndex === 0 ? -0.7 : 0.7, 3.85, mapSize);
        const worker = boat.workerId ? this.citizens.find((c) => c.id === boat.workerId) ?? null : null;
        if (!worker || worker.job !== 'fisherman' || worker.workBuildingId !== b.id) {
          boat.workerId = null;
        }

        if (boat.phase === 'sailing') {
          boat.tripTimerHours += dtHours * this.getNationWorkSpeedMult(boat.nationId);
          const dx = boat.targetX - boat.x;
          const dz = boat.targetZ - boat.z;
          const dist = Math.hypot(dx, dz);
          if (dist < 0.65) {
            const nextPt = this.findSeaRoamTarget(b, boat.slotIndex);
            boat.targetX = nextPt.wx;
            boat.targetZ = nextPt.wz;
          } else {
            const spd = 2.6 * dtSim;
            const step = Math.min(dist, spd);
            boat.x += (dx / dist) * step;
            boat.z += (dz / dist) * step;
            boat.rotY = Math.atan2(dx, dz);
          }
          if (boat.tripTimerHours >= econ.fisheryTripHours) {
            const prodMult =
              this.numCheat('productionMult', 1, b.nationId) *
              fStats.gatherMult *
              eraBonus.productionMult *
              eraBonus.gatherSpeedMult *
              roadEff;
            const halfPenalty = b.hp <= b.maxHp * 0.5 ? 0.5 : 1.0;
            const rawCatch =
              econ.fisheryCatchMin +
              Math.floor(Math.random() * (econ.fisheryCatchMax - econ.fisheryCatchMin + 1));
            boat.catchAmount = Math.max(1, Math.round(rawCatch * prodMult * halfPenalty));
            boat.phase = 'returning';
            boat.targetX = dockW.wx;
            boat.targetZ = dockW.wz;
          }
        } else if (boat.phase === 'returning') {
          const dx = dockW.wx - boat.x;
          const dz = dockW.wz - boat.z;
          const dist = Math.hypot(dx, dz);
          if (dist < 0.45) {
            boat.x = dockW.wx;
            boat.z = dockW.wz;
            boat.rotY = (b.rotation * Math.PI) / 2;
            const space = Math.max(0, cap - b.storedAmount);
            if (space > 0 && boat.catchAmount > 0) {
              const dep = Math.min(space, boat.catchAmount);
              b.storedResource = 'food';
              b.storedAmount += dep;
              boat.catchAmount -= dep;
              if (b.nationId > 0 && dep > 0) {
                const nat = this.nations.find((n) => n.id === b.nationId);
                if (nat) {
                  nat.foodProdEvents = nat.foodProdEvents ?? [];
                  nat.foodProdEvents.push({ hour: this.totalGameHours, amount: dep });
                }
              }
              this.snapshotDirty = true;
            }
            if (boat.catchAmount <= 0) {
              boat.phase = 'docked';
              boat.tripTimerHours = 0;
              if (worker) {
                worker.workPhase = 'idle';
                worker.workCarryAmount = 0;
                const door = this.getBuildingDoorWorld(b);
                worker.rig.root.position.set(door.wx, b.baseHeight, door.wz);
                this.clearCitizenRoute(worker);
              }
              boat.workerId = null;
            }
          } else {
            const spd = 2.8 * dtSim;
            const step = Math.min(dist, spd);
            boat.x += (dx / dist) * step;
            boat.z += (dz / dist) * step;
            boat.rotY = Math.atan2(dx, dz);
          }
        } else if (!isWorkHours && worker) {
          // 終業時刻で停泊中に乗組員を下ろす
          worker.workPhase = 'idle';
          const door = this.getBuildingDoorWorld(b);
          worker.rig.root.position.set(door.wx, b.baseHeight, door.wz);
          boat.workerId = null;
        }

        if (worker && boat.phase !== 'docked') {
          worker.rig.root.visible = true;
          worker.rig.root.position.set(boat.x, seaY + 0.25, boat.z);
          worker.rig.root.rotation.y = boat.rotY;
          worker.phase += dtSim * 2.2;
          worker.rig.updateMotion(dtSim, 'idle', worker.phase);
          worker.status = '出漁中';
          worker.destination =
            boat.phase === 'sailing'
              ? `出漁中（${Math.max(0, econ.fisheryTripHours - boat.tripTimerHours).toFixed(1)}h後帰港）`
              : boat.catchAmount > 0 && Math.hypot(dockW.wx - boat.x, dockW.wz - boat.z) < 0.5
                ? `荷揚げ待ち（食糧${boat.catchAmount}）`
                : `帰港中（食糧${boat.catchAmount}）`;
        }

        const mesh = this.boatMeshes.get(`${b.id}_${boat.slotIndex}`);
        if (mesh) {
          mesh.position.set(boat.x, seaY, boat.z);
          mesh.rotation.y = boat.rotY;
        }
      }
    }
  }

  private stepBallistas(dtSim: number, dtHours: number): void {
    const boltSpeed = 24;
    for (let i = this.ballistaProjectiles.length - 1; i >= 0; i--) {
      const bp = this.ballistaProjectiles[i];
      bp.ageSec += dtSim;
      const tgt = this.citizens.find((c) => c.id === bp.targetId && this.activeCitizenSet.has(c));
      if (!tgt || bp.ageSec > 8) {
        bp.mesh.geometry.dispose();
        (bp.mesh.material as THREE.Material).dispose();
        this.fxGroup.remove(bp.mesh);
        this.ballistaProjectiles.splice(i, 1);
        continue;
      }
      const tx = tgt.rig.root.position.x;
      const ty = tgt.rig.root.position.y + 0.72;
      const tz = tgt.rig.root.position.z;
      const dx = tx - bp.wx;
      const dy = ty - bp.wy;
      const dz = tz - bp.wz;
      const d = Math.hypot(dx, dy, dz);
      const step = bp.speed * dtSim;
      if (d <= step + 0.35) {
        const isInvincible =
          this.cheatActive &&
          ((tgt.nationId === 0 && this.cheatFlags.invincibleSelf) ||
            (tgt.nationId !== 0 && this.cheatFlags.invincibleOther));
        if (!isInvincible) {
          tgt.hp -= bp.damage;
        }
        if (tgt.hp <= 0) {
          this.removeDeadSoldier(tgt);
        }
        bp.mesh.geometry.dispose();
        (bp.mesh.material as THREE.Material).dispose();
        this.fxGroup.remove(bp.mesh);
        this.ballistaProjectiles.splice(i, 1);
        this.snapshotDirty = true;
      } else {
        bp.wx += (dx / d) * step;
        bp.wy += (dy / d) * step;
        bp.wz += (dz / d) * step;
        bp.mesh.position.set(bp.wx, bp.wy, bp.wz);
        bp.mesh.lookAt(tx, ty, tz);
      }
    }

    for (const b of this.buildings) {
      if (!b.completed || b.type !== 'ballista') continue;
      const bStats = getEraBuildingStats('ballista', (b.era ?? this.getNationEra(b.nationId)) as EraIndex);
      const range = bStats.ballistaRange;
      const dmg = bStats.ballistaDamage;
      const cdHours = bStats.ballistaCooldownHours;
      b.ballistaCooldownHours = Math.max(0, (b.ballistaCooldownHours ?? 0) - dtHours);
      const bc = this.getBuildingWorldCenter(b);
      let nearest: CitizenActor | null = null;
      let nearestDist = Infinity;
      for (const s of this.scratchSoldiers) {
        if (s.nationId === b.nationId || !this.activeCitizenSet.has(s)) continue;
        if (hasTrucePair(this.truces, b.nationId, s.nationId, this.totalGameHours)) continue;
        const d = Math.hypot(s.rig.root.position.x - bc.wx, s.rig.root.position.z - bc.wz);
        if (d <= range && d < nearestDist) {
          nearestDist = d;
          nearest = s;
        }
      }
      const mesh = this.buildingMeshes.get(b.id);
      const turret = mesh?.userData.ballistaTurret as THREE.Object3D | undefined;
      if (nearest && turret) {
        const ang = Math.atan2(nearest.rig.root.position.x - bc.wx, nearest.rig.root.position.z - bc.wz);
        turret.rotation.y = ang - (b.rotation * Math.PI) / 2;
      }
      if (nearest && b.ballistaCooldownHours <= 0) {
        b.ballistaCooldownHours = cdHours;
        const boltMesh = new THREE.Mesh(
          new THREE.BoxGeometry(0.11, 0.11, 0.72),
          new THREE.MeshBasicMaterial({ color: 0xfef08a })
        );
        const startY = b.baseHeight + 3.15;
        boltMesh.position.set(bc.wx, startY, bc.wz);
        boltMesh.lookAt(
          nearest.rig.root.position.x,
          nearest.rig.root.position.y + 0.72,
          nearest.rig.root.position.z
        );
        this.fxGroup.add(boltMesh);
        this.ballistaProjectiles.push({
          mesh: boltMesh,
          targetId: nearest.id,
          targetNationId: nearest.nationId,
          wx: bc.wx,
          wy: startY,
          wz: bc.wz,
          damage: dmg,
          speed: boltSpeed,
          ageSec: 0,
        });
        gameAudio.play('mil_bow', 'GameEngine.stepBallistas', {
          isOffscreen: this.isWorldPosOffscreen(bc.wx, bc.wz),
        });
      }
    }
  }

  private stepWatchtowerGarrisons(alertNationIds: Set<number>): void {
    if (!this.map) return;
    const mapSize = this.map.size;
    const spotsLocal = getWatchtowerArcherSpotsLocal();
    const towers = this.buildings.filter((b) => b.completed && b.type === 'watchtower');
    const towerById = this.buildingByIdMap;

    // 敵兵が接近中の国（自国含む）を警備・防衛状態とする
    const defenseAlertNations = new Set<number>(alertNationIds);
    for (const tw of towers) {
      const tc = this.getBuildingWorldCenter(tw);
      const twRange = Math.max(13.5, getEraBuildingStats('watchtower', (tw.era ?? this.getNationEra(tw.nationId)) as EraIndex).watchtowerRange);
      for (const s of this.scratchSoldiers) {
        if (s.nationId === tw.nationId || !this.activeCitizenSet.has(s)) continue;
        if (hasTrucePair(this.truces, tw.nationId, s.nationId, this.totalGameHours)) continue;
        if (Math.hypot(s.rig.root.position.x - tc.wx, s.rig.root.position.z - tc.wz) <= twRange) {
          defenseAlertNations.add(tw.nationId);
          break;
        }
      }
    }

    // 既存配置の妥当性確認
    const usedSlots = new Map<string, Set<number>>();
    for (const tw of towers) usedSlots.set(tw.id, new Set<number>());

    for (const c of this.citizens) {
      if (!c.stationedTowerId) continue;
      const tw = towerById.get(c.stationedTowerId);
      const valid =
        c.job === 'soldier' &&
        c.weaponType === 'bow' &&
        !c.isDeployed &&
        !c.manualOrder &&
        c.battleRole === 'none' &&
        !c.isScouting &&
        tw &&
        tw.completed &&
        tw.type === 'watchtower' &&
        tw.nationId === c.nationId &&
        defenseAlertNations.has(c.nationId) &&
        c.stationedTowerSlot >= 0 &&
        c.stationedTowerSlot < spotsLocal.length;
      if (!valid) {
        c.stationedTowerId = null;
        c.stationedTowerSlot = -1;
        c.rig.root.position.y = this.getGroundHeightAtWorld(
          c.rig.root.position.x,
          c.rig.root.position.z,
          c.rig.root.position.y
        );
        this.clearCitizenRoute(c);
      } else {
        usedSlots.get(tw!.id)?.add(c.stationedTowerSlot);
      }
    }

    // 防衛時に弓兵を空いている見張り台へ自動配置
    for (const nid of defenseAlertNations) {
      const natTowers = towers.filter((t) => t.nationId === nid);
      if (natTowers.length === 0) continue;
      const availableBowmen = this.citizens.filter(
        (c) =>
          c.nationId === nid &&
          c.job === 'soldier' &&
          c.weaponType === 'bow' &&
          !c.isDeployed &&
          !c.manualOrder &&
          c.battleRole === 'none' &&
          !c.isScouting &&
          !c.stationedTowerId
      );
      let bi = 0;
      for (const tw of natTowers) {
        const used = usedSlots.get(tw.id)!;
        for (let slot = 0; slot < spotsLocal.length && bi < availableBowmen.length; slot++) {
          if (used.has(slot)) continue;
          const archer = availableBowmen[bi++];
          const sp = spotsLocal[slot];
          const wp = buildingLocalToWorld(tw, sp.mx, sp.mz, mapSize);
          archer.stationedTowerId = tw.id;
          archer.stationedTowerSlot = slot;
          archer.isSleepingInside = false;
          archer.isSleepingOutside = false;
          archer.rig.root.visible = true;
          archer.rig.root.position.set(wp.wx, tw.baseHeight + sp.my, wp.wz);
          used.add(slot);
        }
      }
    }
  }

  private removeDeadSoldier(c: CitizenActor): void {
    const deadNationId = c.nationId;
    const wasDeployed = c.isDeployed;
    if (this.selectedCitizenId === c.id) {
      this.selectedCitizenId = null;
      this.selectionRing.visible = false;
    }
    if (c.spotFrameMesh) {
      this.actorGroup.remove(c.spotFrameMesh);
      c.spotFrameMesh = null;
    }
    this.actorGroup.remove(c.rig.root);
    c.rig.dispose();
    this.releaseActorPoints(c.id);
    const idx = this.citizens.findIndex((x) => x.id === c.id);
    if (idx >= 0) this.citizens.splice(idx, 1);
    this.activeCitizenSet.delete(c);

    // 仕様書9：部隊メンバーから除外し、損害30%以上で戦争更新を予約
    if (c.squadId) {
      const sq = this.squads.find((s) => s.nationId === deadNationId && s.id === c.squadId);
      if (sq) {
        const before = sq.memberIds.length;
        sq.memberIds = sq.memberIds.filter((id) => id !== c.id);
        const lostRatio = sq.initialSize > 0 ? 1 - sq.memberIds.length / sq.initialSize : 0;
        if (
          before > 0 &&
          lostRatio >= GAME_CONFIG.ai.warCasualtyTriggerRatio &&
          sq.memberIds.length > 0 &&
          this.wars.some((w) => w.nationA === deadNationId || w.nationB === deadNationId)
        ) {
          const nat = this.nations.find((n) => n.id === deadNationId);
          this.queueWarUpdateEvent(
            `${nat?.name ?? 'ある国'}の部隊${sq.id}が損害${Math.round(lostRatio * 100)}%に到達`
          );
        }
        if (sq.memberIds.length === 0) {
          this.squads = this.squads.filter((s) => s !== sq);
        }
      }
    }

    // 仕様書6〜7：攻撃部隊が全滅したら目標の目印と順番一覧を消し、侵略を終了して通知
    if (deadNationId === 0 && wasDeployed && this.invasionActive) {
      const remaining = this.citizens.filter((x) => x.nationId === 0 && x.job === 'soldier' && x.isDeployed).length;
      if (remaining === 0) {
        if (this.activeBattle && this.activeBattle.attackerNationId === 0) this.clearActiveBattle();
        this.invasionActive = false;
        this.invasionPlanningMode = false;
        this.invasionTargetIds = [];
        gameAudio.play('ui_invalid', 'GameEngine.removeDeadSoldier(部隊全滅)');
        this.showToast('攻撃部隊が全滅し、侵略が終了しました。', 'error');
      }
    } else if (deadNationId !== 0 && wasDeployed) {
      const nat = this.nations.find((n) => n.id === deadNationId);
      const remaining = this.citizens.filter((x) => x.nationId === deadNationId && x.job === 'soldier' && x.isDeployed).length;
      if (nat && nat.invasionActive && remaining === 0) {
        if (this.activeBattle && this.activeBattle.attackerNationId === deadNationId) this.clearActiveBattle();
        nat.invasionActive = false;
        nat.invasionTargetNationId = null;
        nat.invasionTargetIds = [];
        nat.lastActionText = '攻撃部隊が全滅';
        this.showToast(`${nat.name}の攻撃部隊が全滅し、侵略が終了しました。`, 'success');
      }
    }
    this.snapshotDirty = true;
  }

  private isInsideAttackCone(
    attacker: CitizenActor,
    tx: number,
    tz: number,
    extraRadius = 0,
    customRange?: number
  ): boolean {
    const wCfg = GAME_CONFIG.weapons[attacker.weaponType];
    const range = customRange ?? this.getWeaponEffectiveRange(attacker.nationId, attacker.weaponType);
    const dx = tx - attacker.rig.root.position.x;
    const dz = tz - attacker.rig.root.position.z;
    const dist = Math.hypot(dx, dz);
    if (dist > range + extraRadius) return false;
    if (dist < 0.05) return true;
    const angleToTarget = Math.atan2(dx, dz);
    const diff = Math.abs(normalizeAngle(angleToTarget - attacker.rig.root.rotation.y));
    const halfArc = THREE.MathUtils.degToRad(wCfg.arcDeg * 0.5);
    return diff <= halfArc + 0.08;
  }

  private performSoldierAttack(
    attacker: CitizenActor,
    targetSoldier: CitizenActor | null,
    targetBuilding: BuildingInstance | null,
    bypassGroundLos = false
  ): void {
    if (targetSoldier && this.map && !bypassGroundLos) {
      if (
        !hasLineOfSightSubcell(
          this.map,
          this.buildingByIdMap,
          attacker.rig.root.position.x,
          attacker.rig.root.position.z,
          targetSoldier.rig.root.position.x,
          targetSoldier.rig.root.position.z,
          this.isOwnerAtWar
        )
      ) {
        return;
      }
    }
    const effectiveCooldown =
      this.getWeaponEffectiveCooldownSec(attacker.nationId, attacker.weaponType) *
      this.numCheat('attackCooldownMult', 1, attacker.nationId);
    const effectiveDamage =
      this.getWeaponEffectiveDamage(attacker.nationId, attacker.weaponType, attacker.veteranRank ?? 0) *
      this.numCheat('weaponDamageMult', 1, attacker.nationId);
    attacker.attackCooldownSec = Math.max(0.05, effectiveCooldown);
    attacker.attackAnimTimer = 0.36;

    if (targetSoldier) {
      gameAudio.play(
        attacker.weaponType === 'bow' ? 'mil_bow' : 'mil_melee',
        'GameEngine.performSoldierAttack',
        {
          isOffscreen: this.isWorldPosOffscreen(
            attacker.rig.root.position.x,
            attacker.rig.root.position.z
          ),
        }
      );
      if (attacker.weaponType === 'bow') {
        this.spawnArrowFx(
          attacker.rig.root.position.x,
          attacker.rig.root.position.y,
          attacker.rig.root.position.z,
          targetSoldier.rig.root.position.x,
          targetSoldier.rig.root.position.y,
          targetSoldier.rig.root.position.z
        );
      } else {
        this.spawnSlashFx(
          attacker.rig.root.position.x,
          attacker.rig.root.position.y,
          attacker.rig.root.position.z,
          attacker.rig.root.rotation.y
        );
      }
      const isInvincible =
        this.cheatActive &&
        ((targetSoldier.nationId === 0 && this.cheatFlags.invincibleSelf) ||
          (targetSoldier.nationId !== 0 && this.cheatFlags.invincibleOther));
      const attackerTier = this.getWeaponTierMeta(attacker.nationId, attacker.weaponType);
      const defenderTier = this.getWeaponTierMeta(targetSoldier.nationId, targetSoldier.weaponType);
      let finalDamage = effectiveDamage;
      // 盾守り（正面からのダメージ軽減）・隊列（味方が近くにいるほど防御上昇）
      const toAtkX = attacker.rig.root.position.x - targetSoldier.rig.root.position.x;
      const toAtkZ = attacker.rig.root.position.z - targetSoldier.rig.root.position.z;
      const defFwdX = Math.sin(targetSoldier.rig.root.rotation.y);
      const defFwdZ = Math.cos(targetSoldier.rig.root.rotation.y);
      const atkLen = Math.hypot(toAtkX, toAtkZ) || 1;
      const isFrontal = (toAtkX * defFwdX + toAtkZ * defFwdZ) / atkLen > 0.35;
      if (isFrontal && defenderTier?.frontalDamageMult && defenderTier.frontalDamageMult < 1) {
        finalDamage *= defenderTier.frontalDamageMult;
        this.spawnWorldPopup(
          targetSoldier.rig.root.position.x,
          targetSoldier.rig.root.position.y + 1.55,
          targetSoldier.rig.root.position.z,
          `-${Math.round((1 - defenderTier.frontalDamageMult) * 100)}%`,
          '#60a5fa',
          'block',
          0.9
        );
      }
      if (defenderTier?.formationDefBonus && defenderTier.formationDefBonus > 0) {
        let alliesNear = 0;
        for (const s of this.scratchSoldiers) {
          if (s === targetSoldier || s.nationId !== targetSoldier.nationId) continue;
          const dx = s.rig.root.position.x - targetSoldier.rig.root.position.x;
          const dz = s.rig.root.position.z - targetSoldier.rig.root.position.z;
          if (dx * dx + dz * dz <= 9) {
            alliesNear++;
            if (alliesNear >= 2) break;
          }
        }
        if (alliesNear > 0) {
          finalDamage *= Math.max(0.55, 1 - defenderTier.formationDefBonus * (alliesNear >= 2 ? 1 : 0.5));
        }
      }
      if (!isInvincible) {
        targetSoldier.hp -= finalDamage;
      }
      if (targetSoldier.hp <= 0) {
        this.removeDeadSoldier(targetSoldier);
        attacker.kills = (attacker.kills ?? 0) + 1;
        this.awardCitizenXp(attacker, 20);
        if (attacker.nationId === 0) {
          this.civStats.enemiesDefeated += 1;
          this.spawnWorldPopup(
            attacker.rig.root.position.x,
            attacker.rig.root.position.y + 1.75,
            attacker.rig.root.position.z,
            '+20',
            '#facc15',
            'xp',
            1.2
          );
        }
      } else {
        this.awardCitizenXp(attacker, 4);
      }
      // 薙ぎ払い（太刀と大鎧など）
      if (attackerTier?.cleaveCount && attackerTier.cleaveCount > 1 && attacker.weaponType !== 'bow') {
        let cleaved = 1;
        for (const s of this.scratchSoldiers) {
          if (cleaved >= attackerTier.cleaveCount) break;
          if (s === targetSoldier || s.nationId === attacker.nationId || s.hp <= 0) continue;
          if (!this.isOwnerAtWar(attacker.nationId) || !findActiveWar(this.wars, attacker.nationId, s.nationId)) continue;
          const dx = s.rig.root.position.x - targetSoldier.rig.root.position.x;
          const dz = s.rig.root.position.z - targetSoldier.rig.root.position.z;
          if (dx * dx + dz * dz <= 4.0) {
            const sInv =
              this.cheatActive &&
              ((s.nationId === 0 && this.cheatFlags.invincibleSelf) ||
                (s.nationId !== 0 && this.cheatFlags.invincibleOther));
            if (!sInv) s.hp -= finalDamage * 0.65;
            this.spawnWorldPopup(
              s.rig.root.position.x,
              s.rig.root.position.y + 1.5,
              s.rig.root.position.z,
              `${Math.round(finalDamage * 0.65)}`,
              '#fb923c',
              'cleave',
              0.85
            );
            if (s.hp <= 0) {
              this.removeDeadSoldier(s);
              attacker.kills = (attacker.kills ?? 0) + 1;
              this.awardCitizenXp(attacker, 15);
              if (attacker.nationId === 0) {
                this.civStats.enemiesDefeated += 1;
              }
            }
            cleaved++;
          }
        }
      }
      if (targetSoldier.hp > 0) {
        // 後ろから攻撃されたら攻撃者の方を向く（仕様書11）
        const backAng = Math.atan2(
          attacker.rig.root.position.x - targetSoldier.rig.root.position.x,
          attacker.rig.root.position.z - targetSoldier.rig.root.position.z
        );
        targetSoldier.rig.root.rotation.y = backAng;
        targetSoldier.lastSeenEnemyX = attacker.rig.root.position.x;
        targetSoldier.lastSeenEnemyZ = attacker.rig.root.position.z;
        targetSoldier.hasLastSeenEnemy = true;
      }
      this.snapshotDirty = true;
    } else if (targetBuilding) {
      gameAudio.play(
        attacker.weaponType === 'bow' ? 'mil_bow' : 'mil_melee',
        'GameEngine.performSoldierAttack(建物攻撃)',
        {
          isOffscreen: this.isWorldPosOffscreen(
            attacker.rig.root.position.x,
            attacker.rig.root.position.z
          ),
        }
      );
      const bc = this.getBuildingWorldCenter(targetBuilding);
      if (attacker.weaponType === 'bow') {
        this.spawnArrowFx(
          attacker.rig.root.position.x,
          attacker.rig.root.position.y,
          attacker.rig.root.position.z,
          bc.wx,
          targetBuilding.baseHeight + 0.5,
          bc.wz
        );
      } else {
        this.spawnSlashFx(
          attacker.rig.root.position.x,
          attacker.rig.root.position.y,
          attacker.rig.root.position.z,
          attacker.rig.root.rotation.y
        );
      }
      const isInvincibleB =
        this.cheatActive &&
        ((targetBuilding.nationId === 0 && this.cheatFlags.invincibleSelf) ||
          (targetBuilding.nationId !== 0 && this.cheatFlags.invincibleOther));
      if (!isInvincibleB) {
        const atkTierB = this.getWeaponTierMeta(attacker.nationId, attacker.weaponType);
        const bDmgMult = atkTierB?.buildingDamageMult ?? 1.0;
        targetBuilding.hp -= effectiveDamage * bDmgMult;
      }
      if (targetBuilding.hp <= 0) this.destroyBuilding(targetBuilding, attacker.nationId);
      this.snapshotDirty = true;
    }
  }

  /** 他ワーカーが予約済みの木・岩ID集合を取得 */
  private getReservedWorkTargetIds(excludeCitizenId: string): Set<number> {
    const s = new Set<number>();
    for (const c of this.citizens) {
      if (c.id !== excludeCitizenId && c.workTargetId !== null) {
        s.add(c.workTargetId);
      }
    }
    return s;
  }

  /** 他ワーカーの予約済み＋本人が到達不可だった木・岩ID集合 */
  private getBlockedWorkTargetIds(actorId: string): Set<number> {
    const s = this.getReservedWorkTargetIds(actorId);
    const map = this.unreachableWorkTargets.get(actorId);
    if (map) {
      for (const [id, untilH] of map.entries()) {
        if (untilH > this.totalGameHours) {
          s.add(id);
        } else {
          map.delete(id);
        }
      }
    }
    return s;
  }

  // === 仕様書6：他国の自動発展（1時間ごと）・他国同士／自国への侵略（3日目以降） ===

  private getNationStorageCaps(nationId: number): ResourceAmount {
    const caps: ResourceAmount = { ...GAME_CONFIG.economy.baseStorage };
    const mult = this.getNationEraBonus(nationId).storageCapMult;
    const natEra = this.getNationEra(nationId);
    for (const b of this.buildings) {
      if (b.nationId !== nationId || !b.completed) continue;
      const bEra = (b.era ?? natEra) as EraIndex;
      const bonus = getEraBuildingStats(b.type, bEra).maxStorageBonus;
      if (bonus.gold) caps.gold += Math.round(bonus.gold * mult);
      if (bonus.food) caps.food += Math.round(bonus.food * mult);
      if (bonus.wood) caps.wood += Math.round(bonus.wood * mult);
      if (bonus.stone) caps.stone += Math.round(bonus.stone * mult);
    }
    return caps;
  }

  private getNationHousingCap(nationId: number): number {
    let cap = 0;
    const natEra = this.getNationEra(nationId);
    for (const b of this.buildings) {
      if (b.nationId !== nationId) continue;
      const bEra = (b.era ?? natEra) as EraIndex;
      const hBonus = getEraBuildingStats(b.type, bEra).housingBonus;
      if (hBonus > 0) {
        cap += hBonus;
      }
    }
    return cap;
  }

  private getNationMaxSoldiers(nationId: number): number {
    let cap = 0;
    const natEra = this.getNationEra(nationId);
    for (const b of this.buildings) {
      if (b.nationId !== nationId || !b.completed) continue;
      const bEra = (b.era ?? natEra) as EraIndex;
      cap += getEraBuildingStats(b.type, bEra).maxSoldierBonus;
    }
    return cap;
  }

  private tryAiBuildStructure(
    nation: NationState,
    type: BuildingType,
    options?: { supplyExempt?: boolean; bypassYardRule?: boolean }
  ): boolean {
    if (!this.map || !nation.resources) return false;
    // ver.0.28：保留フラグがfalseの建物はAIが建設しない
    if (type === 'wood_yard' && !GAME_CONFIG.ai.aiBuildWoodYardEnabled) return false;
    if (type === 'stone_yard' && !GAME_CONFIG.ai.aiBuildStoneYardEnabled) return false;
    if (type === 'market' && !GAME_CONFIG.ai.aiBuildMarketEnabled) return false;
    const buildEra = this.getNationEra(nation.id);
    if (!isBuildingUnlockedInEra(type, buildEra)) return false;
    if (!this.isWithinBuildingLimit(nation.id, type)) return false;
    // 宮廷時代アップグレードのための資源温存中なら生産基盤以外は保留
    if (
      !options?.supplyExempt &&
      nation.aiSavingForEra !== undefined &&
      type !== 'quarry' &&
      type !== 'lumber' &&
      type !== 'farm' &&
      type !== 'house'
    ) {
      return false;
    }
    const cfg = GAME_CONFIG.buildings[type];
    const eraCost = getEraInitialBuildCost(type, buildEra);
    const eraStats = getEraBuildingStats(type, buildEra);
    const eraBonus = this.getNationEraBonus(nation.id);
    const supplyExempt = Boolean(options?.supplyExempt);
    const woodCost = eraCost.wood ?? 0;
    const stoneCost = eraCost.stone ?? 0;
    const goldCost = eraCost.gold ?? 0;
    const foodCost = eraCost.food ?? 0;
    if (!supplyExempt) {
      if (
        nation.resources.wood < woodCost ||
        nation.resources.stone < stoneCost ||
        nation.resources.gold < goldCost ||
        nation.resources.food < foodCost
      ) {
        return false;
      }
    }
    const sz = cfg.size;
    const sx = cfg.sizeX ?? sz;
    const szZ = cfg.sizeZ ?? sz;
    const cap = this.buildings.find((b) => b.nationId === nation.id && b.type === 'capital');
    if (!cap) return false;
    const capGateBlocked = new Set<number>();
    if (type !== 'wall' && type !== 'gate_small' && type !== 'gate_large') {
      const mSize = this.map.size;
      for (const sp of getCapitalGateExteriorSpots(cap, mSize)) {
        const gx = Math.floor(sp.wx + mSize / 2);
        const gz = Math.floor(sp.wz + mSize / 2);
        for (let oz = -1; oz <= 1; oz++) {
          for (let ox = -1; ox <= 1; ox++) {
            const rx = gx + ox;
            const rz = gz + oz;
            if (rx >= 0 && rz >= 0 && rx < mSize && rz < mSize) {
              capGateBlocked.add(rz * mSize + rx);
            }
          }
        }
      }
    }

    const isFisheryClear = (ox: number, oz: number, rot: number): number | null => {
      if (!this.map) return null;
      const roles = getFisheryTileRoles(ox, oz, rot);
      let baseH = -1;
      for (const lt of roles.landTiles) {
        if (lt.tx < 2 || lt.tz < 2 || lt.tx >= this.map.size - 2 || lt.tz >= this.map.size - 2) return null;
        const t = this.map.tiles[getTileIndex(lt.tx, lt.tz, this.map.size)];
        if (
          t.nationId !== nation.id ||
          t.buildingId !== null ||
          t.road !== 'none' ||
          t.isRiver ||
          t.biome === 'water' ||
          t.biome === 'swamp' ||
          this.isMountainOrSnowTile(t) ||
          this.isBlockedFromCapitalCarrierRoad(lt.tx, lt.tz)
        ) {
          return null;
        }
        if (baseH < 0) baseH = t.height;
        else if (Math.abs(t.height - baseH) > 0.01) return null;
      }
      for (const pt of roles.pierTiles) {
        if (pt.tx < 1 || pt.tz < 1 || pt.tx >= this.map.size - 1 || pt.tz >= this.map.size - 1) return null;
        const t = this.map.tiles[getTileIndex(pt.tx, pt.tz, this.map.size)];
        const wk = t.waterKind ?? (t.isRiver ? 'river' : t.biome === 'water' ? 'sea' : 'none');
        if (t.biome !== 'water' || t.isRiver || wk !== 'sea' || t.buildingId !== null || t.road !== 'none') {
          return null;
        }
      }
      return Math.max(GAME_CONFIG.map.seaLevel, baseH);
    };

    const isSlotClear = (ox: number, oz: number, w: number, d: number, rot = 0): number | null => {
      if (type === 'fishery') return isFisheryClear(ox, oz, rot);
      if (!this.map) return null;
      if (ox < 2 || oz < 2 || ox + w > this.map.size - 2 || oz + d > this.map.size - 2) return null;
      // 1日以内の撤去跡地クールダウン回避
      if (nation.demolishedSpots?.some((sp) => sp.untilHour > this.totalGameHours && Math.abs(sp.tx - ox) <= 2 && Math.abs(sp.tz - oz) <= 2)) {
        return null;
      }
      let baseH = -1;
      for (let bz = 0; bz < d; bz++) {
        for (let bx = 0; bx < w; bx++) {
          const tx = ox + bx;
          const tz = oz + bz;
          if (capGateBlocked.has(tz * this.map.size + tx)) return null;
          const t = this.map.tiles[getTileIndex(tx, tz, this.map.size)];
          if (
            (!cfg.allowOutsideTerritory && t.nationId !== nation.id) ||
            (cfg.allowOutsideTerritory && t.nationId > 0 && t.nationId !== nation.id) ||
            t.buildingId !== null ||
            t.road !== 'none' ||
            t.isRiver ||
            t.biome === 'water' ||
            this.isMountainOrSnowTile(t) ||
            (type === 'farm'
              ? t.biome !== 'plains' && t.biome !== 'forest' && t.biome !== 'swamp'
              : t.biome === 'swamp') ||
            this.isBlockedFromCapitalCarrierRoad(tx, tz)
          ) {
            return null;
          }
          if (baseH < 0) baseH = t.height;
          else if (Math.abs(t.height - baseH) > 0.01) return null;
        }
      }
      if (type === 'lumber' && this.terrainVisuals) {
        if (!this.terrainVisuals.hasTreesInRadius(ox, oz, Math.max(w, d), GAME_CONFIG.economy.lumberChopRadius)) {
          return null;
        }
      }
      if (type === 'quarry' && this.terrainVisuals) {
        if (!this.terrainVisuals.hasRocksInRadius(ox, oz, Math.max(w, d), GAME_CONFIG.economy.quarryRadius)) {
          return null;
        }
      }
      return Math.max(GAME_CONFIG.map.seaLevel, baseH);
    };

    const halfMap = this.map.size / 2;
    const checkYardRule = (_ox: number, _oz: number, _w: number, _d: number): boolean => true;

    let found: { x: number; z: number; h: number; rotation: number; slotRef?: typeof nation.townPlan extends undefined ? never : NonNullable<typeof nation.townPlan>['slots'][number] } | null = null;

    // 城下町計画スロットを優先して使用（道路に正対する向きで配置）
    if (nation.townPlan) {
      for (const sl of nation.townPlan.slots) {
        if (sl.builtBuildingId || sl.buildingType !== type) continue;
        const span = getBuildingWorldSpan(type, sz, sl.rotation, sx, szZ);
        const h = isSlotClear(sl.originX, sl.originZ, span.spanX, span.spanZ, sl.rotation);
        if (h !== null && checkYardRule(sl.originX, sl.originZ, span.spanX, span.spanZ)) {
          found = { x: sl.originX, z: sl.originZ, h, rotation: sl.rotation, slotRef: sl };
          break;
        }
      }
    }

    // 計画スロット外探索（軽量化：2マス間隔＋評価上限220件＋道路/中軸沿いを優先して丁寧に配置）
    if (!found) {
      const cx = cap.originX + Math.floor(cap.size / 2);
      const cz = cap.originZ + Math.floor(cap.size / 2);
      const maxR = cfg.allowOutsideTerritory ? 36 : type === 'farm' || type === 'fishery' ? 32 : 24;
      const allowPasses = type === 'farm' ? [true, false] : [false];
      const mapSize = this.map.size;
      const tiles = this.map.tiles;
      let evalCount = 0;
      const MAX_EVALS = 220;
      let bestScore = -Infinity;

      for (const preferSwamp of allowPasses) {
        if (found) break;
        for (let r = 4; r <= maxR && evalCount < MAX_EVALS; r += 2) {
          for (let dz = -r; dz <= r && evalCount < MAX_EVALS; dz += 2) {
            for (let dx = -r; dx <= r && evalCount < MAX_EVALS; dx += 2) {
              if (Math.abs(dx) !== r && Math.abs(dz) !== r) continue;
              evalCount++;
              const ox = cx + dx;
              const oz = cz + dz;
              if (type === 'fishery') {
                for (let rot = 0; rot < 4; rot++) {
                  const h = isFisheryClear(ox, oz, rot);
                  if (h !== null) {
                    const score = -r;
                    if (score > bestScore) {
                      bestScore = score;
                      found = { x: ox, z: oz, h, rotation: rot };
                    }
                    break;
                  }
                }
              } else {
                const h = isSlotClear(ox, oz, sx, szZ, 0);
                if (h !== null) {
                  if (preferSwamp) {
                    const centerTile = tiles[getTileIndex(ox + Math.floor(sx / 2), oz + Math.floor(szZ / 2), mapSize)];
                    if (centerTile.biome !== 'swamp') continue;
                  }
                  // 中軸揃え・道路隣接・石切場の山麓／川沿い優先を加点して丁寧に配置
                  let score = -r * 1.1;
                  if (ox === cx - Math.floor(sx / 2) || oz === cz - Math.floor(szZ / 2)) score += 3;
                  const adjNorth = oz > 0 && tiles[getTileIndex(ox, oz - 1, mapSize)].road !== 'none';
                  const adjSouth = oz + szZ < mapSize && tiles[getTileIndex(ox, oz + szZ, mapSize)].road !== 'none';
                  const adjWest = ox > 0 && tiles[getTileIndex(ox - 1, oz, mapSize)].road !== 'none';
                  const adjEast = ox + sx < mapSize && tiles[getTileIndex(ox + sx, oz, mapSize)].road !== 'none';
                  if (adjNorth || adjSouth || adjWest || adjEast) score += 6;
                  if (type === 'quarry') {
                    // ver.0.30：石切場は山の麓や川沿いを最優先
                    let nearMountain = false;
                    let nearRiver = false;
                    const qcx = ox + Math.floor(sx / 2);
                    const qcz = oz + Math.floor(szZ / 2);
                    for (let qdz = -6; qdz <= 6 && (!nearMountain || !nearRiver); qdz += 2) {
                      for (let qdx = -6; qdx <= 6; qdx += 2) {
                        const nx = qcx + qdx;
                        const nz = qcz + qdz;
                        if (nx < 0 || nz < 0 || nx >= mapSize || nz >= mapSize) continue;
                        const nt = tiles[nz * mapSize + nx];
                        if (nt.biome === 'mountain' || nt.biome === 'snow') nearMountain = true;
                        if (nt.isRiver || nt.waterKind === 'river') nearRiver = true;
                      }
                    }
                    if (nearMountain) score += 28;
                    if (nearRiver) score += 24;
                  }
                  if (score > bestScore) {
                    bestScore = score;
                    found = { x: ox, z: oz, h, rotation: adjNorth ? 2 : adjWest ? 1 : adjEast ? 3 : 0 };
                  }
                }
              }
            }
          }
          if (found && bestScore >= -8) break;
        }
      }
    }

    if (!found) return false;
    // ver.0.28：AIも建設決定時に資源を即時消費して着工する（ver.0.33時代別コスト対応）
    if (!supplyExempt) {
      if (woodCost > 0) this.deductFromNationStorage(nation.id, 'wood', woodCost);
      if (stoneCost > 0) this.deductFromNationStorage(nation.id, 'stone', stoneCost);
      if (goldCost > 0) this.deductFromNationStorage(nation.id, 'gold', goldCost);
      if (foodCost > 0) this.deductFromNationStorage(nation.id, 'food', foodCost);
    }
    const id = `ai_${nation.id}_${type}_${this.buildingSeq++}`;
    const span = getBuildingWorldSpan(type, sz, found.rotation, sx, szZ);
    this.terrainVisuals?.clearDecorInRect(found.x, found.z, span.spanX, span.spanZ);
    for (let dz = 0; dz < span.spanZ; dz++) {
      for (let dx = 0; dx < span.spanX; dx++) {
        this.map.tiles[getTileIndex(found.x + dx, found.z + dz, this.map.size)].buildingId = id;
      }
    }
    const storedRes: ResourceKey | null =
      type === 'farm' || type === 'fishery' || type === 'market'
        ? 'food'
        : type === 'lumber' || type === 'wood_yard'
          ? 'wood'
          : type === 'quarry' || type === 'stone_yard'
            ? 'stone'
            : null;
    const wallMask = type === 'wall' ? this.computeWallMaskAt(found.x, found.z, nation.id) : 0;
    const effMaxHp = Math.round(eraStats.maxHp * eraBonus.buildingHpMult);
    const effBuildHours = Number((getEraInitialBuildHours(type, buildEra) * eraBonus.buildTimeMult).toFixed(2));
    const inst: BuildingInstance = {
      id,
      type,
      nationId: nation.id,
      originX: found.x,
      originZ: found.z,
      size: sz,
      sizeX: sx,
      sizeZ: szZ,
      rotation: found.rotation,
      baseHeight: found.h,
      hp: effMaxHp,
      maxHp: effMaxHp,
      progressHours: 0,
      totalBuildHours: effBuildHours,
      completed: supplyExempt && effBuildHours <= 0,
      productionTimerHours: 0,
      storedResource: storedRes,
      storedAmount: 0,
      activeTreeId: null,
      activeTreeProgressHours: 0,
      regrowthTimerHours: 0,
      wallMask,
      era: buildEra,
      suppliedResources: { wood: 0, stone: 0 },
      supplyExempt: true,
    };
    const wx = found.x + span.spanX / 2 - halfMap;
    const wz = found.z + span.spanZ / 2 - halfMap;
    const rotY = found.rotation * (Math.PI / 2);
    if (inst.completed) {
      const palette = GAME_CONFIG.nations[nation.id] ?? GAME_CONFIG.nations[1];
      const built = buildVoxelBuilding(type, this.sharedMats, palette.bannerHex, palette.roofAccentHex, wallMask, false, buildEra);
      built.group.position.set(wx, found.h, wz);
      built.group.rotation.y = rotY;
      this.tagBuildingMeshes(built.group, id);
      inst.soldierSpots = built.soldierSpots;
      this.buildingGroup.add(built.group);
      this.buildingMeshes.set(id, built.group);
    } else {
      const scaffold = buildScaffolding(Math.max(span.spanX, span.spanZ), this.sharedMats, undefined, buildEra);
      scaffold.position.set(wx, found.h, wz);
      scaffold.rotation.y = rotY;
      this.tagBuildingMeshes(scaffold, id);
      this.buildingGroup.add(scaffold);
      this.buildingMeshes.set(id, scaffold);
    }
    this.buildings.push(inst);
    this.buildingByIdMap.set(inst.id, inst);
    if (inst.completed) {
      if (this.isWallConnectableBuilding(inst)) {
        this.refreshWallsAround(inst.originX, inst.originZ, span.spanX, span.spanZ);
      }
      if (inst.type === 'fishery') {
        inst.fishingBoats = this.createInitialFishingBoats(
          inst.id,
          inst.nationId,
          inst.baseHeight,
          inst.originX,
          inst.originZ,
          inst.rotation
        );
        this.syncFisheryBoatMeshes(inst);
      }
      this.recomputeTileDevelopment();
    }
    if (found.slotRef) {
      found.slotRef.builtBuildingId = inst.id;
    }
    // ver.0.31：自然道路形成を廃止し、建設時に宮廷または最寄りの完成済み役所へできる限り直線的に道を計画
    this.planStraightRoadToNearestHub(nation, inst);
    this.rescueTrappedCitizens();
    this.invalidateRoutesInRect(found.x, found.z, found.x + span.spanX - 1, found.z + span.spanZ - 1, 'obstacle');
    this.syncCitizenHomesAndJobs();
    nation.lastActionText = `${cfg.shortName}を建設`;
    return true;
  }

  /** Ver.0.34：都市計画の幹線・街区道路を優先敷設し、新設建物の入口から最寄りの道路/拠点へ端正な直角L字支線で接続 */
  private planStraightRoadToNearestHub(
    nation: NationState,
    building: BuildingInstance,
    freeCost = false
  ): boolean {
    if (!this.map || !nation.resources) return false;
    if (
      building.type === 'capital' ||
      building.type === 'road' ||
      building.type === 'bridge' ||
      building.type === 'wall' ||
      building.type === 'gate_small' ||
      building.type === 'gate_large'
    ) {
      return false;
    }
    const hubs = this.buildings.filter(
      (b) =>
        b.nationId === nation.id &&
        b.id !== building.id &&
        b.completed &&
        (b.type === 'capital' || b.type === 'office')
    );
    if (hubs.length === 0) return false;
    const bSpan = getBuildingWorldSpan(
      building.type,
      building.size,
      building.rotation,
      building.sizeX,
      building.sizeZ
    );
    const ent = getBuildingEntranceWorld(building, this.map.size);
    const tx0 = Math.max(2, Math.min(this.map.size - 3, Math.floor(ent.outsideWx + this.map.size / 2)));
    const tz0 = Math.max(2, Math.min(this.map.size - 3, Math.floor(ent.outsideWz + this.map.size / 2)));

    let bestHub = hubs[0];
    let bestDist = Infinity;
    let hxBest = tx0;
    let hzBest = tz0;
    for (const h of hubs) {
      const hSpan = getBuildingWorldSpan(h.type, h.size, h.rotation, h.sizeX, h.sizeZ);
      const hx = h.originX + Math.floor(hSpan.spanX / 2);
      const hz = h.originZ + Math.floor(hSpan.spanZ / 2);
      const d = Math.hypot(hx - tx0, hz - tz0);
      if (d < bestDist) {
        bestDist = d;
        bestHub = h;
        hxBest = hx;
        hzBest = hz;
      }
    }

    const size = this.map.size;
    const roadCost = GAME_CONFIG.buildings.road.cost.wood ?? 6;
    const bridgeCost = GAME_CONFIG.buildings.bridge.cost.wood ?? 12;
    let builtAny = false;
    let builtBridge = false;

    // 1. 都市計画の幹線・街区道路（townPlan.roads）から、本建物または首都に近い未舗装タイルを最大14マス計画通り整備
    if (nation.townPlan && nation.townPlan.roads.length > 0) {
      const planRoads = nation.townPlan.roads
        .filter((r) => {
          if (!inBounds(r.tx, r.tz, size)) return false;
          const t = this.map!.tiles[getTileIndex(r.tx, r.tz, size)];
          if (t.road !== 'none' || t.buildingId !== null || this.isMountainOrSnowTile(t)) return false;
          const dBld = Math.hypot(r.tx - tx0, r.tz - tz0);
          const dHub = Math.hypot(r.tx - hxBest, r.tz - hzBest);
          return dBld <= Math.max(12, bestDist + 4) && dHub <= Math.max(18, bestDist + 6);
        })
        .sort((a, b) => {
          const aMain = a.isMain ? -8 : 0;
          const bMain = b.isMain ? -8 : 0;
          const da = Math.hypot(a.tx - tx0, a.tz - tz0) + aMain;
          const db = Math.hypot(b.tx - tx0, b.tz - tz0) + bMain;
          return da - db;
        });

      let laid = 0;
      for (const pr of planRoads) {
        if (laid >= 14) break;
        const t = this.map.tiles[getTileIndex(pr.tx, pr.tz, size)];
        const isWater = t.biome === 'water' || t.isRiver;
        if (isWater && !t.isRiver) continue; // 海への無駄な橋は禁止
        const cost = isWater ? bridgeCost : roadCost;
        if (!freeCost && nation.resources.wood < cost) break;
        if (!freeCost) this.deductFromNationStorage(nation.id, 'wood', cost);
        t.road = isWater ? 'bridge' : 'road';
        if (isWater) builtBridge = true;
        t.roadNationId = nation.id;
        this.terrainVisuals?.clearDecorInRect(t.x, t.z, 1);
        builtAny = true;
        laid++;
      }
    }

    // 2. 新設建物の入口から最寄りの既存道路タイル（なければ最寄り拠点）へ端正な直角L字支線で接続
    if (!this.areBuildingsConnectedByRoad(bestHub, building)) {
      let targetX = hxBest;
      let targetZ = hzBest;
      let nearestRoadDist = bestDist;
      const searchR = Math.min(20, Math.ceil(bestDist));
      for (let dz = -searchR; dz <= searchR; dz++) {
        for (let dx = -searchR; dx <= searchR; dx++) {
          const rx = tx0 + dx;
          const rz = tz0 + dz;
          if (!inBounds(rx, rz, size)) continue;
          const rt = this.map.tiles[getTileIndex(rx, rz, size)];
          if (rt.road === 'none' || rt.roadNationId !== nation.id) continue;
          const d = Math.hypot(dx, dz);
          if (d < nearestRoadDist) {
            nearestRoadDist = d;
            targetX = rx;
            targetZ = rz;
          }
        }
      }
      const spurOk = this.buildLShapedRoadBetween(tx0, tz0, targetX, targetZ, nation.id, freeCost);
      if (spurOk) builtAny = true;
    }

    void bSpan;
    if (builtAny) {
      this.terrainVisuals?.rebuildRoads();
      this.recomputeTileDevelopment();
      this.invalidateRoutesInRect(0, 0, 0, 0, builtBridge ? 'bridge' : 'road');
      return true;
    }
    return false;
  }

  /** 他国のカギ括弧状（L字型）道路敷設ヘルパー（斜め接続時に直線ではなく直角L字で道を建設） */
  private buildLShapedRoadBetween(
    tx0: number,
    tz0: number,
    tx1: number,
    tz1: number,
    nationId: number,
    freeCost = false
  ): boolean {
    if (!this.map) return false;
    const size = this.map.size;
    const roadCost = GAME_CONFIG.buildings.road.cost.wood ?? 2;
    const bridgeCost = GAME_CONFIG.buildings.bridge.cost.wood ?? 10;
    const nat = this.nations.find((n) => n.id === nationId);

    // Option 1: X軸方向を先に進み、次にZ軸方向に進む（起点タイルも含めて隙間を防ぐ）
    const path1: Array<{ tx: number; tz: number }> = [{ tx: tx0, tz: tz0 }];
    let cx = tx0;
    let cz = tz0;
    const stepX = tx1 > cx ? 1 : tx1 < cx ? -1 : 0;
    const stepZ = tz1 > cz ? 1 : tz1 < cz ? -1 : 0;
    while (cx !== tx1) {
      cx += stepX;
      path1.push({ tx: cx, tz: cz });
    }
    while (cz !== tz1) {
      cz += stepZ;
      path1.push({ tx: cx, tz: cz });
    }

    // Option 2: Z軸方向を先に進み、次にX軸方向に進む（起点タイルも含めて隙間を防ぐ）
    const path2: Array<{ tx: number; tz: number }> = [{ tx: tx0, tz: tz0 }];
    cx = tx0;
    cz = tz0;
    while (cz !== tz1) {
      cz += stepZ;
      path2.push({ tx: cx, tz: cz });
    }
    while (cx !== tx1) {
      cx += stepX;
      path2.push({ tx: cx, tz: cz });
    }

    const endpointBuildings = new Set<string>();
    if (inBounds(tx0, tz0, size)) {
      const b0 = this.map.tiles[getTileIndex(tx0, tz0, size)].buildingId;
      if (b0) endpointBuildings.add(b0);
    }
    if (inBounds(tx1, tz1, size)) {
      const b1 = this.map.tiles[getTileIndex(tx1, tz1, size)].buildingId;
      if (b1) endpointBuildings.add(b1);
    }

    const evalPath = (path: Array<{ tx: number; tz: number }>): { ok: boolean; score: number } => {
      let score = 0;
      let prevH = inBounds(tx0, tz0, size)
        ? this.map!.tiles[getTileIndex(tx0, tz0, size)].height
        : 0;
      for (const p of path) {
        if (!inBounds(p.tx, p.tz, size)) return { ok: false, score: Infinity };
        const t = this.map!.tiles[getTileIndex(p.tx, p.tz, size)];
        if (t.buildingId !== null && !endpointBuildings.has(t.buildingId)) {
          const b = this.buildingByIdMap.get(t.buildingId);
          if (b && b.type !== 'road' && b.type !== 'bridge' && b.type !== 'gate_small' && b.type !== 'gate_large') {
            return { ok: false, score: Infinity };
          }
        }
        if (this.isMountainOrSnowTile(t)) return { ok: false, score: Infinity };
        const isWater = t.biome === 'water' || t.isRiver;
        const maxUp = isWater ? 1.25 : 0.6;
        if (Math.abs(t.height - prevH) > maxUp) return { ok: false, score: Infinity };
        prevH = t.height;
        score += isWater ? 3 : 1;
      }
      return { ok: true, score };
    };

    const e1 = evalPath(path1);
    const e2 = evalPath(path2);
    let chosen: Array<{ tx: number; tz: number }> | null = null;
    if (e1.ok && (!e2.ok || e1.score <= e2.score)) {
      chosen = path1;
    } else if (e2.ok) {
      chosen = path2;
    }

    if (!chosen || chosen.length === 0) return false;

    let builtAny = false;
    let builtBridge = false;
    for (const p of chosen) {
      const t = this.map.tiles[getTileIndex(p.tx, p.tz, size)];
      if (t.buildingId !== null || t.road !== 'none') continue;
      const isWater = t.biome === 'water' || t.isRiver;
      const cost = isWater ? bridgeCost : roadCost;
      if (!freeCost && nat?.resources && nat.resources.wood < cost) break;
      if (!freeCost && nat?.resources) {
        this.deductFromNationStorage(nationId, 'wood', cost);
      }
      t.road = isWater ? 'bridge' : 'road';
      if (isWater) builtBridge = true;
      t.roadNationId = nationId;
      this.terrainVisuals?.clearDecorInRect(t.x, t.z, 1);
      builtAny = true;
    }

    if (builtAny) {
      this.terrainVisuals?.rebuildRoads();
      this.recomputeTileDevelopment();
      this.invalidateRoutesInRect(0, 0, 0, 0, builtBridge ? 'bridge' : 'road');
    }
    return builtAny;
  }

  /** ver.0.26：AI国の建物を宮廷/既存道路網へカギ括弧状（L字型）の道・橋で自動接続 */
  private tryAiConnectBuildingsByRoad(nation: NationState, freeCost = false): boolean {
    if (!this.map || !nation.resources) return false;
    const size = this.map.size;
    const cap = this.buildings.find((b) => b.nationId === nation.id && b.type === 'capital' && b.completed);
    if (!cap) return false;

    const priorityTypes: BuildingType[] = ['lumber', 'wood_yard', 'stone_yard', 'market', 'farm', 'warehouse', 'quarry', 'fishery'];
    const targets = this.buildings
      .filter((b) => b.nationId === nation.id && b.completed && priorityTypes.includes(b.type))
      .sort((a, b) => priorityTypes.indexOf(a.type) - priorityTypes.indexOf(b.type));

    const unconnected = targets.find((b) => !this.areBuildingsConnectedByRoad(cap, b));
    if (!unconnected) return false;

    const cSpan = getBuildingWorldSpan(cap.type, cap.size, cap.rotation, cap.sizeX, cap.sizeZ);
    const tSpan = getBuildingWorldSpan(unconnected.type, unconnected.size, unconnected.rotation, unconnected.sizeX, unconnected.sizeZ);
    const sx = cap.originX + Math.floor(cSpan.spanX / 2);
    const sz = cap.originZ + Math.floor(cSpan.spanZ / 2);
    const gx = unconnected.originX + Math.floor(tSpan.spanX / 2);
    const gz = unconnected.originZ + Math.floor(tSpan.spanZ / 2);

    // 1. まずカギ括弧状（L字型）の道路敷設を試みる
    if (this.buildLShapedRoadBetween(sx, sz, gx, gz, nation.id, freeCost)) {
      return true;
    }

    // 2. 障害物等がある場合は斜め移動なしの4方向直角BFSで道・橋を敷設
    const maxVisited = 2600;
    const visited = new Uint8Array(size * size);
    const parent = new Int32Array(size * size).fill(-1);
    const queue: number[] = [];
    const startIdx = sz * size + sx;
    visited[startIdx] = 1;
    queue.push(startIdx);
    let head = 0;
    let foundIdx = -1;
    const isNearGoal = (tx: number, tz: number) =>
      tx >= unconnected.originX - 1 &&
      tx <= unconnected.originX + tSpan.spanX &&
      tz >= unconnected.originZ - 1 &&
      tz <= unconnected.originZ + tSpan.spanZ;

    while (head < queue.length && visited.length > 0 && head < maxVisited) {
      const cur = queue[head++];
      const cx = cur % size;
      const cz = (cur / size) | 0;
      if (isNearGoal(cx, cz) && this.map.tiles[cur].buildingId === null) {
        foundIdx = cur;
        break;
      }
      const curT = this.map.tiles[cur];
      // 斜め移動は行わず、直角（4方向）のみでカギ括弧状に接続する
      for (const [dx, dz] of [[1,0],[-1,0],[0,1],[0,-1]]) {
        const nx = cx + dx;
        const nz = cz + dz;
        if (!inBounds(nx, nz, size)) continue;
        const nIdx = nz * size + nx;
        if (visited[nIdx]) continue;
        const nt = this.map.tiles[nIdx];
        if (nt.buildingId !== null && nt.buildingId !== cap.id && nt.buildingId !== unconnected.id) continue;
        if (this.isMountainOrSnowTile(nt)) continue;
        const maxUp = curT.road === 'bridge' || nt.road === 'bridge' || nt.isRiver || nt.biome === 'water' ? 1.25 : 0.55;
        if (Math.abs(nt.height - curT.height) > maxUp) continue;
        visited[nIdx] = 1;
        parent[nIdx] = cur;
        queue.push(nIdx);
      }
    }
    if (foundIdx < 0) return false;

    const roadCost = GAME_CONFIG.buildings.road.cost.wood ?? 10;
    const bridgeCost = GAME_CONFIG.buildings.bridge.cost.wood ?? 50;
    const pathTiles: number[] = [];
    let p = foundIdx;
    while (p !== -1 && p !== startIdx) {
      pathTiles.push(p);
      p = parent[p];
    }
    pathTiles.reverse();

    let builtAny = false;
    let builtBridge = false;
    for (const idx of pathTiles) {
      const t = this.map.tiles[idx];
      if (t.buildingId !== null || t.road !== 'none') continue;
      const isWater = t.biome === 'water' || t.isRiver;
      const cost = isWater ? bridgeCost : roadCost;
      if (!freeCost && nation.resources.wood < cost) break;
      if (!freeCost) {
        this.deductFromNationStorage(nation.id, 'wood', cost);
      }
      t.road = isWater ? 'bridge' : 'road';
      if (isWater) builtBridge = true;
      t.roadNationId = nation.id;
      this.terrainVisuals?.clearDecorInRect(t.x, t.z, 1);
      builtAny = true;
    }
    if (builtAny) {
      this.terrainVisuals?.rebuildRoads();
      this.recomputeTileDevelopment();
      this.invalidateRoutesInRect(0, 0, 0, 0, builtBridge ? 'bridge' : 'road');
      return true;
    }
    return false;
  }

  private tryAiBuildBridgeToward(nation: NationState, targetCap: BuildingInstance): boolean {
    if (!this.map || !nation.resources) return false;
    const myCap = this.buildings.find((b) => b.nationId === nation.id && b.type === 'capital');
    if (!myCap) return false;
    const mc = this.getBuildingWorldCenter(myCap);
    const tc = this.getBuildingWorldCenter(targetCap);
    const half = this.map.size / 2;
    const steps = Math.ceil(Math.hypot(tc.wx - mc.wx, tc.wz - mc.wz));
    let builtCount = 0;
    const bridgeCost = GAME_CONFIG.buildings.bridge.cost.wood ?? 5;

    for (let i = 1; i < steps && builtCount < GAME_CONFIG.ai.bridgeMaxSpan; i++) {
      const t = i / steps;
      const wx = mc.wx + (tc.wx - mc.wx) * t;
      const wz = mc.wz + (tc.wz - mc.wz) * t;
      const tx = Math.floor(wx + half);
      const tz = Math.floor(wz + half);
      if (!inBounds(tx, tz, this.map.size)) continue;
      const tile = this.map.tiles[getTileIndex(tx, tz, this.map.size)];
      if ((tile.isRiver || tile.biome === 'water') && tile.road !== 'bridge') {
        if (nation.resources.wood < bridgeCost) return false;
        nation.resources.wood -= bridgeCost;
        tile.road = 'bridge';
        tile.roadNationId = nation.id;
        builtCount++;
      }
    }
    if (builtCount > 0) {
      this.terrainVisuals?.rebuildRoads();
      this.invalidateRoutesInRect(0, 0, 0, 0, 'bridge');
      nation.lastActionText = `橋を${builtCount}マス建設`;
    }
    return true;
  }

  private tryAiLaunchInvasion(
    nation: NationState,
    dayIndex: number,
    forceAttempt = false,
    preferredTargetId?: number | null
  ): boolean {
    if (!this.map || nation.defeated || nation.invasionActive) return false;
    // 仕様書11：ルール方式の性格別侵攻判定（3日目以降・1日1回70%）
    if (dayIndex < GAME_CONFIG.ai.peaceDays) return false;
    if ((nation.retreatCooldownUntilDay ?? 0) > dayIndex) return false;
    if ((nation.cooldownUntilDay ?? 0) > dayIndex) return false;
    if (this.wars.some((w) => w.startedByNationId === nation.id)) return false;
    if (!forceAttempt && nation.lastAttackCheckDay === dayIndex) return false;
    nation.lastAttackCheckDay = dayIndex;

    const rPers: RulePersonality = nation.rulePersonality ?? '知将';
    const rTable = GAME_CONFIG.ai.rulePersonalityTable[rPers];
    const mySoldiers = this.citizens.filter(
      (c) => c.nationId === nation.id && c.job === 'soldier' && !c.isDeployed
    );
    if (mySoldiers.length < rTable.minSoldiers) return false;
    if (!forceAttempt && Math.random() > GAME_CONFIG.ai.attackChancePerDay) return false;

    const myPop = this.citizens.filter((c) => c.nationId === nation.id).length;
    const foodUsePerDay = Math.max(4, myPop * 3.5);
    if ((nation.resources?.food ?? 0) < foodUsePerDay * rTable.foodReserveDays) return false;

    const myCap = this.buildings.find((b) => b.nationId === nation.id && b.type === 'capital');
    if (!myCap) return false;
    const mc = this.getBuildingWorldCenter(myCap);

    const surplus = mySoldiers.length - rTable.garrisonKeep;
    if (surplus <= 0) return false;

    const candidates: Array<{
      targetNation: NationState;
      targetCap: BuildingInstance;
      dist: number;
      seen: number;
      topReason: WarReasonEntry | null;
      cbScore: number;
    }> = [];
    for (const other of this.nations) {
      if (other.id === nation.id || other.defeated) continue;
      if (hasTrucePair(this.truces, nation.id, other.id, this.totalGameHours)) continue;
      const rel = this.ensureDiplomaticRelation(nation.id, other.id);
      if (rel.allianceActive || rel.nonAggressionUntilHours > this.totalGameHours) continue;
      const oCap = this.buildings.find((b) => b.nationId === other.id && b.type === 'capital');
      if (!oCap) continue;
      const oc = this.getBuildingWorldCenter(oCap);
      const dist = Math.hypot(oc.wx - mc.wx, oc.wz - mc.wz);
      const seenCount = nation.seenEnemySoldiers?.[other.id]?.count ?? 5;
      const targetDeployed =
        other.id === 0
          ? this.citizens.some((c) => c.nationId === 0 && c.job === 'soldier' && c.isDeployed)
          : Boolean(other.invasionActive);
      const ratio = targetDeployed ? rTable.ratioWhenTargetDeployed : rTable.ratio;
      if (surplus < Math.ceil(seenCount * ratio)) continue;
      const reasons = this.computeNationCasusBelli(nation.id, other.id, dayIndex);
      const topReason = reasons[0] ?? null;
      const cbScore = topReason?.score ?? 0;
      // 友好・交易中で大義が乏しい相手には無闇に攻め込まない
      if (!forceAttempt && rel.score >= 25 && cbScore < 72) continue;
      if (!forceAttempt && cbScore < 24 && rel.score > -20) continue;
      candidates.push({
        targetNation: other,
        targetCap: oCap,
        dist,
        seen: seenCount,
        topReason,
        cbScore,
      });
    }
    if (candidates.length === 0) return false;
    const targetPref = preferredTargetId ?? nation.stoneTargetNationId ?? null;
    candidates.sort((a, b) => {
      const aPref = targetPref !== null && a.targetNation.id === targetPref ? -10000 : 0;
      const bPref = targetPref !== null && b.targetNation.id === targetPref ? -10000 : 0;
      // 大義・開戦理由スコアが強い相手ほど優先的に狙う
      const aScore = aPref + a.dist + a.seen * 5 - a.cbScore * 1.4;
      const bScore = bPref + b.dist + b.seen * 5 - b.cbScore * 1.4;
      return aScore - bScore;
    });

    const spotFrom = getCapitalGateExteriorSpots(myCap, this.map.size)[0];
    let chosen: {
      targetNation: NationState;
      targetCap: BuildingInstance;
      dist: number;
      seen: number;
      topReason: WarReasonEntry | null;
      cbScore: number;
    } | null = null;
    for (const cand of candidates) {
      const route = findAttackRouteToBuilding(
        this.map,
        this.buildingByIdMap,
        nation.id,
        spotFrom.wx,
        spotFrom.wz,
        cand.targetCap,
        this.canEnterBuildingTile,
        this.isBlockedFromCapitalCarrierRoad
      );
      if (route.reachable) {
        chosen = cand;
        break;
      }
      this.tryAiBuildBridgeToward(nation, cand.targetCap);
      const retest = findAttackRouteToBuilding(
        this.map,
        this.buildingByIdMap,
        nation.id,
        spotFrom.wx,
        spotFrom.wz,
        cand.targetCap,
        this.canEnterBuildingTile,
        this.isBlockedFromCapitalCarrierRoad
      );
      if (retest.reachable) {
        chosen = cand;
        break;
      }
    }
    if (!chosen) return false;

    const sendCount = surplus;
    const targetBldsAll = this.buildings.filter((b) => b.nationId === chosen!.targetNation.id);
    // 仕様書11：狙う建物の優先順（農場・伐採所 → 兵舎 → 宮廷）
    const prio = (t: BuildingType) =>
      t === 'farm' || t === 'lumber' ? 0 : t === 'barracks' ? 1 : t === 'capital' ? 3 : 2;
    const targetBlds = targetBldsAll
      .slice()
      .sort((a, b) => prio(a.type) - prio(b.type))
      .map((b) => b.id);

    nation.invasionActive = true;
    nation.invasionTargetNationId = chosen.targetNation.id;
    nation.invasionTargetIds = targetBlds;
    nation.lastDeployedDay = dayIndex;
    nation.cooldownUntilDay = dayIndex + GAME_CONFIG.ai.invasionCooldownDays;

    const deployed = mySoldiers.slice(0, sendCount);
    for (const s of deployed) {
      s.isDeployed = true;
      s.isSleepingInside = false;
      s.isSleepingOutside = false;
      s.rig.root.visible = true;
      s.status = '進軍中';
      this.clearCitizenRoute(s);
    }

    const trait = (rPers as CommanderTrait) ?? '知将';
    const atkForm = TRAIT_MODIFIERS[trait]?.defaultFormation ?? 'line';
    const atkMarchStyle: MarchStyle =
      rPers === '猛将'
        ? 'forced'
        : rPers === '謀将'
          ? 'flank_envelop'
          : rPers === '守将'
            ? 'cautious'
            : 'vanguard_screen';
    nation.attackFormation = atkForm;
    nation.attackMarchStyle = atkMarchStyle;

    const casusLabel = chosen.topReason
      ? `【${chosen.topReason.severityLabel}】${chosen.topReason.label}`
      : undefined;
    this.declareWar(nation.id, chosen.targetNation.id, casusLabel);
    const activeW = findActiveWar(this.wars, nation.id, chosen.targetNation.id);
    if (activeW) {
      activeW.startedByNationId = nation.id;
    }
    const firstBld = this.buildingByIdMap.get(targetBlds[0]) ?? chosen.targetCap;
    const fc = this.getBuildingWorldCenter(firstBld);
    this.upsertAiSquad(nation.id, 'A', deployed, {
      order: 'advance',
      targetType: 'building',
      targetId: firstBld.id,
      targetLabel: `${chosen.targetNation.name}の${GAME_CONFIG.buildings[firstBld.type].name}`,
      targetWx: fc.wx,
      targetWz: fc.wz,
      formation: atkForm,
      marchStyle: atkMarchStyle,
      retreatAt: rTable.retreatRatio,
      until: 'なし',
      thenOrder: 'advance',
    });

    const styleName = GAME_CONFIG.marchStyles[atkMarchStyle].name;
    const cbPrefix = casusLabel ? `大義「${casusLabel}」を掲げ、` : '';
    const reasonText = `${cbPrefix}兵力${mySoldiers.length}名（余剰${sendCount}名）で「${styleName}」を編成し、${chosen.targetNation.name}の${GAME_CONFIG.buildings[firstBld.type].shortName}へ侵攻。`;
    this.pushEnemyActionLog(
      nation,
      '侵攻',
      reasonText,
      `${chosen.targetNation.name}の攻略と戦力優位の確立`,
      `${styleName}による侵攻部隊（${sendCount}名）の出陣`,
      reasonText
    );

    if (chosen.targetNation.id === 0) {
      gameAudio.play('mil_raid_horn', 'GameEngine.tryAiLaunchInvasion(敵襲来)');
      this.showToast(
        `警告：${nation.name}（${rPers}）が自国へ${sendCount}名で開戦・侵攻しました！`,
        'error'
      );
    } else {
      this.showToast(`${nation.name}が${chosen.targetNation.name}へ開戦・侵攻しました。`, 'info');
    }
    this.snapshotDirty = true;
    return true;
  }

  // === 仕様書7：決戦システム（陣形・対峙・突撃・個別AI） ===

  private snapWalkableWorld(wx: number, wz: number): { wx: number; wz: number } {
    if (!this.map) return { wx, wz };
    if (this.isWalkableWorldPos(wx, wz)) return { wx, wz };
    for (let r = 0.7; r <= 8.5; r += 0.7) {
      for (let i = 0; i < 12; i++) {
        const a = (i / 12) * Math.PI * 2;
        const nx = wx + Math.cos(a) * r;
        const nz = wz + Math.sin(a) * r;
        if (this.isWalkableWorldPos(nx, nz)) return { wx: nx, wz: nz };
      }
    }
    return { wx, wz };
  }

  private recomputeBattleSlots(battle: ActiveBattleState): void {
    const gap = GAME_CONFIG.military.battleInitialGap * 0.5;
    const atkMembers = this.citizens
      .filter((c) => c.nationId === battle.attackerNationId && c.job === 'soldier' && c.battleRole === 'attacker')
      .map((c) => ({ id: c.id, weaponType: c.weaponType }));
    const defMembers = this.citizens
      .filter((c) => c.nationId === battle.defenderNationId && c.job === 'soldier' && c.battleRole === 'defender')
      .map((c) => ({ id: c.id, weaponType: c.weaponType }));

    const atkCenterWx = battle.centerWx - battle.fwdX * gap;
    const atkCenterWz = battle.centerWz - battle.fwdZ * gap;
    const defCenterWx = battle.centerWx + battle.fwdX * gap;
    const defCenterWz = battle.centerWz + battle.fwdZ * gap;

    const atkList = computeFormationSlots(
      atkMembers,
      atkCenterWx,
      atkCenterWz,
      battle.fwdX,
      battle.fwdZ,
      battle.attackerFormation,
      (x, z) => this.snapWalkableWorld(x, z)
    );
    const defList = computeFormationSlots(
      defMembers,
      defCenterWx,
      defCenterWz,
      -battle.fwdX,
      -battle.fwdZ,
      battle.defenderFormation,
      (x, z) => this.snapWalkableWorld(x, z)
    );

    battle.attackerSlots.clear();
    for (const s of atkList) battle.attackerSlots.set(s.id, { wx: s.wx, wz: s.wz, faceAngle: s.faceAngle });
    battle.defenderSlots.clear();
    for (const s of defList) battle.defenderSlots.set(s.id, { wx: s.wx, wz: s.wz, faceAngle: s.faceAngle });
  }

  private clearActiveBattle(): void {
    if (!this.activeBattle) return;
    for (const c of this.citizens) {
      if (c.battleRole !== 'none') {
        c.battleRole = 'none';
        c.combatTargetId = null;
      }
    }
    this.activeBattle = null;
  }

  private tryStartPitchedBattle(
    attackerNationId: number,
    defenderNationId: number,
    targetBld: BuildingInstance,
    attackerFormation: FormationType
  ): boolean {
    if (!this.map || this.activeBattle) return false;
    const defenders = this.citizens.filter(
      (c) => c.nationId === defenderNationId && c.job === 'soldier' && !c.isDeployed
    );
    // 仕様書7：守備側に兵がいない場合は決戦なしで目標へ進む
    if (defenders.length === 0) return false;

    const attackers = this.citizens.filter(
      (c) => c.nationId === attackerNationId && c.job === 'soldier' && c.isDeployed
    );
    if (attackers.length === 0) return false;

    let ax = 0;
    let az = 0;
    for (const a of attackers) {
      ax += a.rig.root.position.x;
      az += a.rig.root.position.z;
    }
    ax /= attackers.length;
    az /= attackers.length;

    const defCap = this.buildings.find((b) => b.nationId === defenderNationId && b.type === 'capital') ?? targetBld;
    const dc = this.getBuildingWorldCenter(defCap);
    const rawCenterX = dc.wx + (ax - dc.wx) * 0.42;
    const rawCenterZ = dc.wz + (az - dc.wz) * 0.42;
    const open = this.snapWalkableWorld(rawCenterX, rawCenterZ);
    const dirLen = Math.hypot(dc.wx - ax, dc.wz - az) || 1;
    const fwdX = (dc.wx - ax) / dirLen;
    const fwdZ = (dc.wz - az) / dirLen;

    let defForm: FormationType;
    if (defenderNationId === 0) {
      defForm = this.defenseFormation;
    } else if (defenders.length < attackers.length) {
      defForm = 'line';
    } else if (defenders.length >= attackers.length + 2) {
      defForm = 'crane';
    } else {
      defForm = 'wedge';
    }

    for (const a of attackers) {
      a.battleRole = 'attacker';
      a.combatTargetId = null;
      a.status = '陣形整列';
      a.isSleepingInside = false;
      a.isSleepingOutside = false;
      a.rig.root.visible = true;
      this.clearCitizenRoute(a);
    }
    for (const d of defenders) {
      d.battleRole = 'defender';
      d.combatTargetId = null;
      d.rallyTimerHours = 0;
      d.rallyBarrackId = null;
      d.status = '陣形整列';
      d.isSleepingInside = false;
      d.isSleepingOutside = false;
      d.rig.root.visible = true;
      this.clearCitizenRoute(d);
    }

    this.activeBattle = {
      attackerNationId,
      defenderNationId,
      phase: 'forming',
      attackerFormation,
      defenderFormation: defForm,
      centerWx: open.wx,
      centerWz: open.wz,
      fwdX,
      fwdZ,
      standoffHours: 0,
      attackerReady: false,
      defenderReady: false,
      attackerSlots: new Map(),
      defenderSlots: new Map(),
    };
    this.recomputeBattleSlots(this.activeBattle);

    const atkName = this.nations.find((n) => n.id === attackerNationId)?.name ?? '攻撃軍';
    const defName = this.nations.find((n) => n.id === defenderNationId)?.name ?? '守備軍';
    const battleWar = findActiveWar(this.wars, attackerNationId, defenderNationId);
    if (battleWar) battleWar.battlesCount += 1;
    this.addChronicle('決戦', `${atkName}と${defName}が決戦に突入！`, '#f59e0b');
    this.queueWarUpdateEvent(`${atkName}と${defName}の決戦が開始`);
    this.showToast(`決戦発生！${atkName} vs ${defName} が陣形を整えています。`, 'info');
    return true;
  }

  private stepActiveBattle(dtHours: number): void {
    const b = this.activeBattle;
    if (!b) return;
    const attackers = this.citizens.filter(
      (c) => c.nationId === b.attackerNationId && c.job === 'soldier' && c.battleRole === 'attacker'
    );
    const defenders = this.citizens.filter(
      (c) => c.nationId === b.defenderNationId && c.job === 'soldier' && c.battleRole === 'defender'
    );

    if (defenders.length === 0) {
      const atkName = this.nations.find((n) => n.id === b.attackerNationId)?.name ?? '攻撃軍';
      const defName = this.nations.find((n) => n.id === b.defenderNationId)?.name ?? '守備軍';
      this.clearActiveBattle();
      this.addChronicle('決戦', `${atkName}が${defName}との決戦に勝利した。`, '#10b981');
      this.queueWarUpdateEvent(`${atkName}が${defName}との決戦に勝利（決戦終了）`);
      this.showToast(`${atkName}が決戦に勝利し、目標建物へ進軍します！`, 'success');
      this.snapshotDirty = true;
      return;
    }
    if (attackers.length === 0) {
      const atkNat = this.nations.find((n) => n.id === b.attackerNationId);
      const atkName = atkNat?.name ?? '攻撃軍';
      const defName = this.nations.find((n) => n.id === b.defenderNationId)?.name ?? '守備軍';
      if (b.attackerNationId === 0) {
        this.invasionActive = false;
        this.invasionTargetIds = [];
      } else if (atkNat) {
        atkNat.invasionActive = false;
        atkNat.invasionTargetNationId = null;
        atkNat.invasionTargetIds = [];
      }
      this.clearActiveBattle();
      this.addChronicle('決戦', `${defName}が${atkName}を退け、決戦に勝利した。`, '#38bdf8');
      this.queueWarUpdateEvent(`${defName}が${atkName}との決戦に勝利（決戦終了）`);
      this.showToast(`${defName}が防衛決戦に勝利し、侵略を退けました！`, 'success');
      this.snapshotDirty = true;
      return;
    }

    if (b.phase === 'forming') {
      let atkOk = 0;
      for (const a of attackers) {
        const slot = b.attackerSlots.get(a.id);
        if (!slot || Math.hypot(a.rig.root.position.x - slot.wx, a.rig.root.position.z - slot.wz) < 1.45) atkOk++;
      }
      let defOk = 0;
      for (const d of defenders) {
        const slot = b.defenderSlots.get(d.id);
        if (!slot || Math.hypot(d.rig.root.position.x - slot.wx, d.rig.root.position.z - slot.wz) < 1.45) defOk++;
      }
      b.attackerReady = atkOk >= Math.ceil(attackers.length * 0.75);
      b.defenderReady = defOk >= Math.ceil(defenders.length * 0.75);

      // 相手が射程に近づいた場合は開戦
      let anyInRange = false;
      for (const a of attackers) {
        const r = GAME_CONFIG.weapons[a.weaponType].range;
        for (const d of defenders) {
          if (Math.hypot(a.rig.root.position.x - d.rig.root.position.x, a.rig.root.position.z - d.rig.root.position.z) <= r + 0.3) {
            anyInRange = true;
            break;
          }
        }
        if (anyInRange) break;
      }

      const ratio = GAME_CONFIG.ai.battleAdvantageRatio;
      const aiAtkTrigger = b.attackerNationId !== 0 && b.attackerReady && attackers.length >= defenders.length * ratio;
      const aiDefTrigger = b.defenderNationId !== 0 && b.defenderReady && defenders.length >= attackers.length * ratio;

      if (b.attackerReady && b.defenderReady) {
        b.standoffHours += dtHours;
      }
      if (anyInRange || aiAtkTrigger || aiDefTrigger || b.standoffHours >= GAME_CONFIG.military.battleStandoffMaxHours) {
        b.phase = 'engaging';
        gameAudio.play('mil_deploy', 'GameEngine.stepActiveBattle(決戦開始)');
        this.showToast('両軍が開戦しました！', 'info');
        this.snapshotDirty = true;
      }
    }
  }

  private stepBattleSoldierAi(c: CitizenActor, battle: ActiveBattleState, dtSim: number, dtHours: number): void {
    const isAtk = c.battleRole === 'attacker';
    const slots = isAtk ? battle.attackerSlots : battle.defenderSlots;
    const slot = slots.get(c.id);
    const wCfg = { range: this.getWeaponEffectiveRange(c.nationId, c.weaponType) };
    const atkMotion: HumanMotion = this.getSoldierAttackMotion(c);

    if (battle.phase === 'forming') {
      c.status = '陣形整列';
      c.destination = `${GAME_CONFIG.formations[isAtk ? battle.attackerFormation : battle.defenderFormation].name}（整列）`;
      if (slot) {
        const mv = this.moveActorAlongRoute(c, slot.wx, slot.wz, GAME_CONFIG.citizens.soldierMoveSpeed, dtSim, dtHours);
        if (mv.distToGoal < 0.4) {
          c.rig.root.rotation.y += normalizeAngle(slot.faceAngle - c.rig.root.rotation.y) * Math.min(1, dtSim * 10);
          c.phase += dtSim * 2.1;
          c.rig.updateMotion(dtSim, 'attention', c.phase);
        } else {
          c.phase += dtSim * 9.5;
          c.rig.updateMotion(dtSim, 'walk', c.phase);
        }
      }
      return;
    }

    // === 決戦交戦フェーズ（仕様書7：個別標的・弓後衛・味方迂回・HP20未満後退） ===
    const enemies = this.citizens.filter(
      (o) =>
        o.job === 'soldier' &&
        (isAtk ? o.battleRole === 'defender' : o.battleRole === 'attacker') &&
        o.hp > 0
    );
    if (enemies.length === 0) return;

    // HP20未満で後ろに下がる
    if (c.hp < GAME_CONFIG.military.retreatHpThreshold) {
      c.status = '後退中';
      c.destination = '負傷後退';
      const backDirX = isAtk ? -battle.fwdX : battle.fwdX;
      const backDirZ = isAtk ? -battle.fwdZ : battle.fwdZ;
      const rx = c.rig.root.position.x + backDirX * 6;
      const rz = c.rig.root.position.z + backDirZ * 6;
      const safe = this.snapWalkableWorld(rx, rz);
      this.moveActorAlongRoute(c, safe.wx, safe.wz, GAME_CONFIG.citizens.soldierMoveSpeed * 0.95, dtSim, dtHours);
      c.phase += dtSim * 9.5;
      c.rig.updateMotion(dtSim, 'walk', c.phase);
      return;
    }

    // 個別の攻撃対象を選ぶ（倒れたら次の対象へ）
    let target = c.combatTargetId ? enemies.find((e) => e.id === c.combatTargetId) ?? null : null;
    if (!target) {
      let bestDist = Infinity;
      for (const e of enemies) {
        const d = Math.hypot(e.rig.root.position.x - c.rig.root.position.x, e.rig.root.position.z - c.rig.root.position.z);
        if (d < bestDist) {
          bestDist = d;
          target = e;
        }
      }
      c.combatTargetId = target?.id ?? null;
    }
    if (!target) return;

    const ex = target.rig.root.position.x;
    const ez = target.rig.root.position.z;
    const dist = Math.hypot(ex - c.rig.root.position.x, ez - c.rig.root.position.z);
    const facing = Math.atan2(ex - c.rig.root.position.x, ez - c.rig.root.position.z);
    c.status = '戦闘中';
    c.destination = target.name;
    c.rig.root.rotation.y += normalizeAngle(facing - c.rig.root.rotation.y) * Math.min(1, dtSim * 12);

    if (c.weaponType === 'bow') {
      // 弓：射程を保って後ろから攻撃
      if (dist < wCfg.range * 0.52) {
        const dx = (c.rig.root.position.x - ex) / Math.max(0.1, dist);
        const dz = (c.rig.root.position.z - ez) / Math.max(0.1, dist);
        const safe = this.snapWalkableWorld(c.rig.root.position.x + dx * 2.4, c.rig.root.position.z + dz * 2.4);
        this.moveActorAlongRoute(c, safe.wx, safe.wz, GAME_CONFIG.citizens.soldierMoveSpeed * 0.9, dtSim, dtHours);
        c.phase += dtSim * 8.5;
        c.rig.updateMotion(dtSim, 'walk', c.phase);
      } else if (dist <= wCfg.range * 0.98) {
        if (this.isInsideAttackCone(c, ex, ez, 0.35) && c.attackCooldownSec <= 0) {
          this.performSoldierAttack(c, target, null);
        }
        c.phase += dtSim * (c.attackAnimTimer > 0 ? 5.2 : 2.2);
        c.rig.updateMotion(dtSim, c.attackAnimTimer > 0 ? atkMotion : 'attention', c.phase);
      } else {
        this.moveActorAlongRoute(c, ex, ez, GAME_CONFIG.citizens.soldierMoveSpeed, dtSim, dtHours);
        c.phase += dtSim * 9.0;
        c.rig.updateMotion(dtSim, 'walk', c.phase);
      }
      return;
    }

    // 剣・槍：前に出て近い敵を狙い、味方と重なる場合は空いている側へ回り込む
    if (dist <= wCfg.range * 0.96) {
      if (this.isInsideAttackCone(c, ex, ez, 0.25) && c.attackCooldownSec <= 0) {
        this.performSoldierAttack(c, target, null);
      }
      c.phase += dtSim * (c.attackAnimTimer > 0 ? 5.2 : 2.2);
      c.rig.updateMotion(dtSim, c.attackAnimTimer > 0 ? atkMotion : 'attention', c.phase);
      return;
    }

    let goalX = ex;
    let goalZ = ez;
    const ux = (ex - c.rig.root.position.x) / Math.max(0.1, dist);
    const uz = (ez - c.rig.root.position.z) / Math.max(0.1, dist);
    let leftCount = 0;
    let rightCount = 0;
    let blockedAhead = false;
    for (const ally of this.citizens) {
      if (ally === c || ally.nationId !== c.nationId || ally.job !== 'soldier') continue;
      const dx = ally.rig.root.position.x - c.rig.root.position.x;
      const dz = ally.rig.root.position.z - c.rig.root.position.z;
      const ad = Math.hypot(dx, dz);
      if (ad > 1.8) continue;
      const fwdDot = dx * ux + dz * uz;
      const sideDot = dx * -uz + dz * ux;
      if (fwdDot > 0.15 && Math.abs(sideDot) < 0.72) blockedAhead = true;
      if (sideDot >= 0) leftCount++;
      else rightCount++;
    }
    if (blockedAhead) {
      const sideSign = leftCount <= rightCount ? 1 : -1;
      goalX = c.rig.root.position.x + ux * 1.1 + -uz * sideSign * 1.65;
      goalZ = c.rig.root.position.z + uz * 1.1 + ux * sideSign * 1.65;
    }
    this.moveActorAlongRoute(c, goalX, goalZ, GAME_CONFIG.citizens.soldierMoveSpeed, dtSim, dtHours);
    c.phase += dtSim * 9.5;
    c.rig.updateMotion(dtSim, 'walk', c.phase);
  }

  // === 敵国AI 計画更新（Gemini AI連携・厳密検証・予備ルール） ===

  private sanitizeClientText(raw: unknown, maxLen = 120): string {
    if (typeof raw !== 'string') return '';
    return raw
      .replace(/AIza[0-9A-Za-z_-]{8,}/g, '[REDACTED]')
      .replace(/Bearer\s+[0-9A-Za-z._-]+/gi, 'Bearer [REDACTED]')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, maxLen);
  }

  private getInGameDateText(): string {
    const cal = this.getCalendar();
    return `${cal.year}年${cal.month}月${cal.day}日 ${String(cal.hour).padStart(2, '0')}:${String(cal.minute).padStart(2, '0')}`;
  }

  private recordWorldEvent(text: string): void {
    const clean = this.sanitizeClientText(text, 100);
    if (!clean) return;
    this.recentWorldEvents.unshift(clean);
    if (this.recentWorldEvents.length > 8) {
      this.recentWorldEvents.length = 8;
    }
  }

  private notifyAiWorldEvent(reason: AiCallReason, detailText: string): void {
    // 呼び出しはゲーム内3日に1回に固定し、間の出来事は次回の3日計画に反映させる
    this.recordWorldEvent(`[${reason}] ${detailText}`);
  }

  private pushAiHistoryEntry(entry: Omit<AiCallHistoryEntry, 'id'>): void {
    this.aiCallHistory.unshift({
      ...entry,
      id: this.aiCallSeq++,
    });
    if (this.aiCallHistory.length > GAME_CONFIG.ai.historyMaxEntries) {
      this.aiCallHistory.length = GAME_CONFIG.ai.historyMaxEntries;
    }
    this.snapshotDirty = true;
  }

  private buildFallbackNationPlan(nation: NationState, dayIndex: number): AiNationPlan {
    const personality: AiPersonality = nation.personality ?? '内政重視';
    const res = nation.resources ?? GAME_CONFIG.economy.initialResources;
    const pop = this.citizens.filter((c) => c.nationId === nation.id).length;
    const soldiers = this.citizens.filter((c) => c.nationId === nation.id && c.job === 'soldier').length;
    const myBlds = this.buildings.filter((b) => b.nationId === nation.id);
    const countOf = (t: BuildingType) => myBlds.filter((b) => b.type === t).length;
    const foodUsePerDay = pop * 4.0;
    const hCap = this.getNationHousingCap(nation.id);
    const anyFull = myBlds.some((b) => b.completed && b.storedAmount >= this.getBuildingLocalStorageCap(b));

    const queue: AiPlannedAction[] = [];
    const pushUnique = (action: AiPlannedAction) => {
      if (action !== 'train_soldier' && queue.includes(action)) return;
      if (queue[queue.length - 1] === action && action !== 'train_soldier') return;
      if (queue.length < GAME_CONFIG.ai.planMaxSteps) {
        queue.push(action);
      }
    };

    let targetId: number | null = null;
    let strategySummary = `${personality}の方針で3日間の内政と軍備を計画的に進める。`;
    let reason = '現在の資源と戦況から予備ルールで今後3日間の行動順序を判定しました。';

    if (res.food < Math.max(24, foodUsePerDay * 1.4)) {
      pushUnique('build_farm');
      reason = '食糧不足を補ってから後続の内政・軍備へ進む順番にしました。';
    }
    if (res.wood < 40 && countOf('lumber') < 2) {
      pushUnique('build_lumber');
      reason = '木材供給を補いながら段階的に施設と兵力を整える順番にしました。';
    }
    if (pop >= hCap) {
      pushUnique('build_house');
    }
    if (anyFull) {
      pushUnique('build_warehouse');
    }

    if (personality === '好戦的') {
      strategySummary = '軍備拡張を最優先し、訓練と召集を経て侵攻を狙う。';
      if (countOf('barracks') === 0) pushUnique('build_barracks');
      pushUnique('train_soldier');
      pushUnique('rally');
      if (dayIndex >= GAME_CONFIG.ai.peaceDays && soldiers >= GAME_CONFIG.ai.minSoldiersToAttack - 1) {
        pushUnique('launch_invasion');
        if (queue.length < 3) pushUnique('train_soldier');
        reason = '好戦的方針のため兵力を整えた上で周辺国への侵攻へ進む順番にしました。';
      } else {
        pushUnique('train_soldier');
        reason = '好戦的方針のため兵舎整備・訓練・召集を順に前倒しします。';
      }
    } else if (personality === '防備寄り') {
      strategySummary = '倉庫と住居で基盤を固め、守備兵を補充して整列する。';
      if (countOf('warehouse') < 1) pushUnique('build_warehouse');
      if (countOf('barracks') === 0) pushUnique('build_barracks');
      if (countOf('house') < 3) pushUnique('build_house');
      pushUnique('train_soldier');
      pushUnique('rally');
      reason = '防備を固めるため補給・居住・兵員確保の順で安定成長を狙います。';
    } else if (personality === '機会主義') {
      strategySummary = '弱小国を見据えつつ架橋と増兵を進め、好機を見て攻勢に出る。';
      const weakest = this.nations
        .filter((o) => o.id !== nation.id && !o.defeated)
        .sort(
          (a, b) =>
            this.citizens.filter((c) => c.nationId === a.id && c.job === 'soldier').length -
            this.citizens.filter((c) => c.nationId === b.id && c.job === 'soldier').length
        )[0];
      targetId = weakest?.id ?? null;
      if (countOf('barracks') === 0) pushUnique('build_barracks');
      if (weakest && res.wood >= 15) pushUnique('build_bridge');
      pushUnique('train_soldier');
      if (dayIndex >= GAME_CONFIG.ai.peaceDays && soldiers >= GAME_CONFIG.ai.minSoldiersToAttack && weakest) {
        pushUnique('launch_invasion');
        reason = `${weakest.name}の隙を突くため架橋・増兵から侵攻へつなぐ順番にしました。`;
      } else {
        pushUnique('rally');
        reason = `${weakest ? weakest.name : '周辺国'}への好機に備えて進路と戦力を整えます。`;
      }
    } else {
      strategySummary = '生産設備と倉庫を段階的に拡充し、最後に兵力を整える。';
      if (countOf('farm') < 2) pushUnique('build_farm');
      if (countOf('quarry') < 1) pushUnique('build_quarry');
      if (countOf('warehouse') < 1) pushUnique('build_warehouse');
      if (countOf('barracks') === 0) pushUnique('build_barracks');
      pushUnique('train_soldier');
      reason = '内政基盤を順序立てて整えてから軍備へ移行する方針です。';
    }

    const fillers: AiPlannedAction[] = ['build_farm', 'train_soldier', 'rally', 'idle'];
    for (const f of fillers) {
      if (queue.length >= GAME_CONFIG.ai.planMinSteps) break;
      pushUnique(f);
    }
    while (queue.length < GAME_CONFIG.ai.planMinSteps) {
      queue.push('idle');
    }

    const actionQueue = queue.slice(0, GAME_CONFIG.ai.planMaxSteps);
    const actionQueueLabels = actionQueue.map((a) => GAME_CONFIG.ai.actionLabels[a] ?? a);
    const plannedAction = actionQueue[0] ?? 'idle';

    return {
      nationId: nation.id,
      nationName: nation.name,
      personality,
      strategySummary,
      plannedAction,
      plannedActionLabel: actionQueueLabels[0] ?? (GAME_CONFIG.ai.actionLabels[plannedAction] ?? plannedAction),
      actionQueue,
      actionQueueLabels,
      invasionTargetNationId: targetId,
      reason,
    };
  }

  private applyAiPlanToNation(nation: NationState, plan: AiNationPlan): void {
    const queue =
      plan.actionQueue && plan.actionQueue.length > 0
        ? plan.actionQueue.slice(0, GAME_CONFIG.ai.planMaxSteps)
        : [plan.plannedAction];
    nation.aiStrategySummary = plan.strategySummary;
    nation.aiActionQueue = queue;
    nation.aiPlannedAction = queue[0] ?? 'idle';
    nation.aiPlannedTargetNationId = plan.invasionTargetNationId;
    nation.aiReason = plan.reason;
  }

  // === 仕様書9：戦記・情報（視界10マス/偵察）・戦争・停戦・講和・部隊・指揮官AI ===

  private addChronicle(
    kind: WarChronicleEntry['kind'],
    message: string,
    accentColor?: string
  ): void {
    const clean = this.sanitizeClientText(message, 120);
    if (!clean) return;
    this.chronicle.unshift({
      id: this.chronicleSeq++,
      inGameDateText: this.getInGameDateText(),
      kind,
      message: clean,
      accentColor,
    });
    if (this.chronicle.length > 60) {
      this.chronicle.length = 60;
    }
    this.snapshotDirty = true;
  }

  private recordNationEvent(nation: NationState, text: string): void {
    const clean = this.sanitizeClientText(text, 90);
    if (!clean) return;
    if (!nation.aiRecentEvents) nation.aiRecentEvents = [];
    nation.aiRecentEvents.unshift(`${this.getInGameDateText()} ${clean}`);
    if (nation.aiRecentEvents.length > GAME_CONFIG.ai.recentEventsPerNation) {
      nation.aiRecentEvents.length = GAME_CONFIG.ai.recentEventsPerNation;
    }
  }

  private nationNameById = (id: number): string => {
    return this.nations.find((n) => n.id === id)?.name ?? (id === 0 ? '自国' : `国${id}`);
  };

  private queueWarUpdateEvent(eventText: string): void {
    const clean = this.sanitizeClientText(eventText, 100);
    if (!clean) return;
    if (!this.pendingWarEvents.includes(clean)) {
      this.pendingWarEvents.unshift(clean);
      if (this.pendingWarEvents.length > 10) {
        this.pendingWarEvents.length = 10;
      }
    }
  }

  private declareWar(a: number, b: number, reasonLabel?: string): WarState | null {
    if (a === b) return null;
    if (hasTrucePair(this.truces, a, b, this.totalGameHours)) return null;
    const existing = findActiveWar(this.wars, a, b);
    if (existing) return existing;
    const war: WarState = {
      id: `war_${this.warSeq++}`,
      nationA: a,
      nationB: b,
      startedAtHours: this.totalGameHours,
      initiatorNationId: a,
      lastUpdateHours: this.totalGameHours,
      battlesCount: 0,
      buildingsDestroyed: 0,
      plunderedTotal: 0,
    };
    this.wars.push(war);
    // 外交関係の破棄・悪化
    const rel = this.ensureDiplomaticRelation(a, b);
    rel.tradeActive = false;
    rel.allianceActive = false;
    rel.nonAggressionUntilHours = 0;
    rel.score = clampRelationScore(rel.score - 45);
    rel.lastDiplomacyHours = this.totalGameHours;
    // 両国間の商隊を即時撤収
    this.removeCaravansBetween(a, b);

    const natA = this.nations.find((n) => n.id === a);
    const natB = this.nations.find((n) => n.id === b);
    const reasonSuffix = reasonLabel ? `（理由：${reasonLabel}）` : '';
    const msg = `${natA?.name ?? '国'}が${natB?.name ?? '国'}に開戦を布告！${reasonSuffix}`;
    this.addChronicle('開戦', msg, '#ef4444');
    if (natA) this.recordNationEvent(natA, `${natB?.name ?? '相手国'}と開戦${reasonSuffix}`);
    if (natB) this.recordNationEvent(natB, `${natA?.name ?? '相手国'}から開戦された${reasonSuffix}`);
    // 開戦時は相手の宮廷情報だけ更新し、当事国の兵士のみ経路を再評価（全住民の経路破棄によるスパイクを解消）
    this.refreshIntelForPair(a, b, '開戦');
    this.refreshIntelForPair(b, a, '開戦');
    for (const c of this.citizens) {
      if (c.job === 'soldier' && (c.nationId === a || c.nationId === b)) {
        this.clearCitizenRoute(c);
      }
    }
    this.queueWarUpdateEvent(msg);

    // 同盟救援の発動（防衛側bに同盟国がいれば参戦またはプレイヤーへ救援要請使者）
    for (const ally of this.nations) {
      if (ally.defeated || ally.id === a || ally.id === b) continue;
      const allyRel = this.ensureDiplomaticRelation(ally.id, b);
      if (!allyRel.allianceActive) continue;
      if (findActiveWar(this.wars, ally.id, a) || hasTrucePair(this.truces, ally.id, a, this.totalGameHours)) {
        continue;
      }
      if (ally.id === 0) {
        if (!this.activeWorldEvent) {
          this.activeWorldEvent = {
            id: `ev_${this.worldEventSeq++}`,
            kind: 'envoy',
            title: `同盟国・${natB?.name ?? '同盟国'}からの救援要請`,
            senderName: natB?.name ?? '同盟国',
            senderColor: natB?.borderColor ?? '#38bdf8',
            fromNationId: b,
            reasonTag: '同盟義理・必然',
            body: `${natA?.name ?? '敵国'}が我が同盟国${natB?.name ?? ''}へ侵攻しました！同盟の誓いに従い参戦しますか？`,
            createdAtHours: this.totalGameHours,
            expiresAtHours: this.totalGameHours + 48,
            payload: { targetNationId: a, allyNationId: b },
            choices: [
              {
                id: 'honor_alliance',
                label: `${natA?.name ?? '敵国'}へ参戦する`,
                hint: '同盟を堅持し友好+20・義戦として開戦',
                tone: 'military',
              },
              {
                id: 'send_aid_only',
                label: '兵糧60のみ援軍送付（不参戦）',
                hint: '戦争を回避し友好維持（同盟は維持）',
                tone: 'economic',
              },
              {
                id: 'break_alliance',
                label: '参戦を断り同盟を破棄する',
                hint: '安全確保・相手との同盟解消・友好-35',
                tone: 'neutral',
              },
            ],
          };
        }
      } else {
        this.declareWar(ally.id, a, `同盟国${natB?.name ?? ''}への救援大義`);
      }
    }

    this.snapshotDirty = true;
    return war;
  }

  private endWarsForDefeatedNation(defeatedId: number, winnerName: string, loserName: string): void {
    this.wars = this.wars.filter((w) => w.nationA !== defeatedId && w.nationB !== defeatedId);
    this.truces = this.truces.filter((t) => t.nationA !== defeatedId && t.nationB !== defeatedId);
    this.peaceProposals = this.peaceProposals.filter(
      (p) => p.fromNationId !== defeatedId && p.toNationId !== defeatedId
    );
    this.squads = this.squads.filter((s) => s.nationId !== defeatedId);
    this.addChronicle('滅亡', `${loserName}が${winnerName}により滅亡した。`, '#f43f5e');
  }

  public proposePeace(
    fromNationId: number,
    toNationId: number,
    terms: PeaceTerms,
    message?: string
  ): boolean {
    const war = findActiveWar(this.wars, fromNationId, toNationId);
    if (!war) return false;
    const clampedDays = clampTruceDays(terms.truceDays);
    const cleanTerms: PeaceTerms = {
      truceDays: clampedDays,
      tributeResource: terms.tributeResource,
      tributeAmount: Math.max(0, Math.min(200, Math.floor(terms.tributeAmount || 0))),
    };
    const already = this.peaceProposals.find(
      (p) => p.fromNationId === fromNationId && p.toNationId === toNationId
    );
    const fromNat = this.nations.find((n) => n.id === fromNationId);
    const defaultMsg =
      message ||
      `${fromNat?.commanderName ?? fromNat?.name ?? '相手国'}より停戦${clampedDays}日の講和提案が届きました。`;
    if (already) {
      already.terms = cleanTerms;
      already.message = defaultMsg;
      already.createdAtHours = this.totalGameHours;
    } else {
      this.peaceProposals.push({
        id: `peace_${this.peaceSeq++}`,
        fromNationId,
        toNationId,
        terms: cleanTerms,
        createdAtHours: this.totalGameHours,
        message: defaultMsg,
      });
    }
    this.queueWarUpdateEvent(
      `${this.nationNameById(fromNationId)}が${this.nationNameById(toNationId)}へ講和を提案（停戦${clampedDays}日）`
    );
    if (toNationId === 0) {
      gameAudio.play('ui_confirm', 'GameEngine.proposePeace(講和受信)');
      this.showToast(
        `${this.nationNameById(fromNationId)}から講和提案が届きました！（停戦${clampedDays}日）`,
        'info'
      );
    } else if (fromNationId === 0) {
      gameAudio.play('ui_confirm', 'GameEngine.proposePeace(講和送信)');
      this.showToast(
        `${this.nationNameById(toNationId)}へ講和を提案しました（停戦${clampedDays}日）。`,
        'info'
      );
    }
    this.snapshotDirty = true;
    return true;
  }

  public acceptPeaceProposal(proposalId: string): boolean {
    const idx = this.peaceProposals.findIndex((p) => p.id === proposalId);
    if (idx < 0) return false;
    const prop = this.peaceProposals[idx];
    this.peaceProposals.splice(idx, 1);

    const a = prop.fromNationId;
    const b = prop.toNationId;
    // 賠償の受け渡し（提案側から相手側へ）
    const resKey = prop.terms.tributeResource;
    const amt = prop.terms.tributeAmount;
    if (resKey && amt > 0) {
      const fromRes = a === 0 ? this.resources : this.nations.find((n) => n.id === a)?.resources;
      const toRes = b === 0 ? this.resources : this.nations.find((n) => n.id === b)?.resources;
      if (fromRes && toRes) {
        const pay = Math.min(amt, Math.floor(fromRes[resKey]));
        fromRes[resKey] -= pay;
        toRes[resKey] += pay;
      }
    }

    // 戦争終了＋停戦登録
    this.wars = this.wars.filter(
      (w) => !((w.nationA === a && w.nationB === b) || (w.nationA === b && w.nationB === a))
    );
    this.peaceProposals = this.peaceProposals.filter(
      (p) => !((p.fromNationId === a && p.toNationId === b) || (p.fromNationId === b && p.toNationId === a))
    );
    const truceDays = clampTruceDays(prop.terms.truceDays);
    this.truces.push({
      nationA: a,
      nationB: b,
      untilHours: this.totalGameHours + truceDays * 24,
    });

    // 両国の出陣部隊・侵略状態を安全に帰還させる
    for (const nid of [a, b]) {
      if (nid === 0) {
        this.invasionActive = false;
        this.invasionTargetIds = [];
      } else {
        const nat = this.nations.find((n) => n.id === nid);
        if (nat && (nat.invasionTargetNationId === a || nat.invasionTargetNationId === b)) {
          nat.invasionActive = false;
          nat.invasionTargetNationId = null;
          nat.invasionTargetIds = [];
        }
      }
      if (
        this.activeBattle &&
        ((this.activeBattle.attackerNationId === a && this.activeBattle.defenderNationId === b) ||
          (this.activeBattle.attackerNationId === b && this.activeBattle.defenderNationId === a))
      ) {
        this.clearActiveBattle();
      }
      for (const s of this.squads.filter((sq) => sq.nationId === nid)) {
        s.order = 'retreat';
        const cap = this.buildings.find((bl) => bl.nationId === nid && bl.type === 'capital');
        if (cap) {
          const cc = this.getBuildingWorldCenter(cap);
          s.targetType = 'point';
          s.targetWx = cc.wx;
          s.targetWz = cc.wz;
          s.targetLabel = '帰還（講和）';
        }
      }
      for (const c of this.citizens) {
        if (c.nationId === nid && c.isDeployed) {
          c.isDeployed = false;
          c.status = '警戒中';
          c.destination = '講和帰還';
          this.clearCitizenRoute(c);
        }
      }
    }

    const tributeNote =
      resKey && amt > 0 ? `（賠償: ${RESOURCE_KEY_JP[resKey]}${amt}）` : '';
    const msg = `${this.nationNameById(a)}と${this.nationNameById(b)}が講和成立！停戦${truceDays}日間${tributeNote}`;
    this.addChronicle('講和', msg, '#34d399');
    const natA = this.nations.find((n) => n.id === a);
    const natB = this.nations.find((n) => n.id === b);
    if (natA) this.recordNationEvent(natA, `${this.nationNameById(b)}と講和（停戦${truceDays}日）`);
    if (natB) this.recordNationEvent(natB, `${this.nationNameById(a)}と講和（停戦${truceDays}日）`);
    gameAudio.play('build_complete', 'GameEngine.acceptPeaceProposal');
    this.showToast(msg, 'success');
    this.snapshotDirty = true;
    return true;
  }

  public rejectPeaceProposal(proposalId: string): boolean {
    const idx = this.peaceProposals.findIndex((p) => p.id === proposalId);
    if (idx < 0) return false;
    const prop = this.peaceProposals[idx];
    this.peaceProposals.splice(idx, 1);
    const msg = `${this.nationNameById(prop.toNationId)}が${this.nationNameById(prop.fromNationId)}の講和提案を拒絶しました。`;
    gameAudio.play('ui_cancel', 'GameEngine.rejectPeaceProposal');
    this.showToast(msg, 'info');
    this.queueWarUpdateEvent(msg);
    this.snapshotDirty = true;
    return true;
  }

  // === 仕様書9：プレイヤー用 部隊編成・命令・外交API ===

  private upsertPlayerSquadFromSoldiers(
    squadId: string,
    soldiers: CitizenActor[],
    order: SquadOrderType,
    opts?: {
      targetType?: SquadState['targetType'];
      targetId?: string | null;
      targetLabel?: string;
      targetWx?: number;
      targetWz?: number;
      formation?: FormationType;
      marchStyle?: MarchStyle;
      retreatAt?: number;
      until?: SquadUntilCondition;
      thenOrder?: SquadOrderType;
    }
  ): SquadState | null {
    if (soldiers.length === 0) return null;
    const existingIdx = this.squads.findIndex((s) => s.nationId === 0 && s.id === squadId);
    const cap = this.buildings.find((b) => b.nationId === 0 && b.type === 'capital');
    const cc = cap ? this.getBuildingWorldCenter(cap) : { wx: 0, wz: 0 };
    const memberIds = soldiers.map((s) => s.id);
    for (const s of this.citizens) {
      if (s.nationId === 0 && s.squadId === squadId && !memberIds.includes(s.id)) {
        s.squadId = null;
      }
    }
    for (const s of soldiers) {
      if (s.squadId && s.squadId !== squadId) {
        const prev = this.squads.find((sq) => sq.nationId === 0 && sq.id === s.squadId);
        if (prev) prev.memberIds = prev.memberIds.filter((id) => id !== s.id);
      }
      s.squadId = squadId;
    }
    const defaultMarch: MarchStyle =
      order === 'defend' || order === 'intercept' ? this.defenseMarchStyle : this.attackMarchStyle;
    const nextSquad: SquadState = {
      id: squadId,
      nationId: 0,
      order,
      targetType: opts?.targetType ?? 'point',
      targetId: opts?.targetId ?? null,
      targetLabel: opts?.targetLabel ?? '自国周辺',
      targetWx: opts?.targetWx ?? cc.wx,
      targetWz: opts?.targetWz ?? cc.wz,
      formation: opts?.formation ?? this.attackFormation,
      marchStyle: opts?.marchStyle ?? defaultMarch,
      retreatAt: clampRetreatAt(opts?.retreatAt, 0.4),
      until: opts?.until ?? 'なし',
      thenOrder: opts?.thenOrder ?? 'defend',
      initialSize: soldiers.length,
      memberIds,
      orderStartedAtHours: this.totalGameHours,
      concealed: false,
      lastFieldEvalHours: this.totalGameHours,
      plunderCarrying: 0,
    };
    if (existingIdx >= 0) this.squads[existingIdx] = nextSquad;
    else this.squads.push(nextSquad);
    this.squads = this.squads.filter((s) => s.memberIds.length > 0);
    return nextSquad;
  }

  public createPlayerSquad(
    squadId: string,
    size: number,
    order: SquadOrderType,
    targetNationId: number | null,
    formation: FormationType,
    retreatAt = 0.4
  ): boolean {
    const id = normalizeSquadId(squadId, this.squads.filter((s) => s.nationId === 0).length);
    const existingForPlayer = this.squads.filter((s) => s.nationId === 0);
    if (!existingForPlayer.some((s) => s.id === id) && existingForPlayer.length >= GAME_CONFIG.ai.squadMaxCount) {
      this.showToast(`部隊は最大${GAME_CONFIG.ai.squadMaxCount}部隊までです。`, 'error');
      gameAudio.play('ui_invalid', 'GameEngine.createPlayerSquad(部隊上限)');
      return false;
    }
    const freeSoldiers = this.citizens.filter(
      (c) => c.nationId === 0 && c.job === 'soldier' && (!c.squadId || c.squadId === id)
    );
    if (freeSoldiers.length === 0) {
      this.showToast('編成できる訓練済みの兵士がいません。', 'error');
      gameAudio.play('ui_invalid', 'GameEngine.createPlayerSquad(兵士なし)');
      return false;
    }
    const minReq = freeSoldiers.length < GAME_CONFIG.ai.squadMinSize ? freeSoldiers.length : GAME_CONFIG.ai.squadMinSize;
    const takeCount = Math.max(minReq, Math.min(freeSoldiers.length, Math.floor(size)));
    const picked = freeSoldiers.slice(0, takeCount);

    let targetType: SquadState['targetType'] = 'point';
    let targetId: string | null = null;
    let targetLabel = '自国周辺';
    let targetWx = 0;
    let targetWz = 0;
    const ownCap = this.buildings.find((b) => b.nationId === 0 && b.type === 'capital');
    if (ownCap) {
      const oc = this.getBuildingWorldCenter(ownCap);
      targetWx = oc.wx;
      targetWz = oc.wz;
    }
    let isAttackOrder = false;
    if (targetNationId !== null && targetNationId !== 0) {
      const tNat = this.nations.find((n) => n.id === targetNationId && !n.defeated);
      const tCap = this.buildings.find((b) => b.nationId === targetNationId && b.type === 'capital');
      if (tNat && tCap) {
        if (hasTrucePair(this.truces, 0, targetNationId, this.totalGameHours) && order !== 'wait' && order !== 'defend') {
          this.showToast(`${tNat.name}とは停戦中のため攻撃命令は出せません。`, 'error');
          gameAudio.play('ui_invalid', 'GameEngine.createPlayerSquad(停戦中)');
          return false;
        }
        if (['advance', 'plunder', 'raze', 'battle', 'siege', 'feint', 'pursue', 'counter'].includes(order)) {
          this.declareWar(0, targetNationId);
          this.invasionActive = true;
          isAttackOrder = true;
        }
        const preferred =
          order === 'raze' || order === 'plunder'
            ? this.buildings.find(
                (b) =>
                  b.nationId === targetNationId &&
                  (b.type === 'farm' || b.type === 'lumber' || b.type === 'quarry' || b.type === 'warehouse')
              ) ?? tCap
            : tCap;
        const pc = this.getBuildingApproachTarget(preferred);
        targetType = 'building';
        targetId = preferred.id;
        targetLabel = `${tNat.name}の${GAME_CONFIG.buildings[preferred.type].name}`;
        targetWx = pc.wx;
        targetWz = pc.wz;
      }
    }
    for (const s of picked) {
      s.isDeployed = !['defend', 'wait', 'retreat'].includes(order);
      s.isSleepingInside = false;
      s.isSleepingOutside = false;
      s.rig.root.visible = true;
      s.status = s.isDeployed ? '進軍中' : '警戒中';
      this.clearCitizenRoute(s);
    }
    this.upsertPlayerSquadFromSoldiers(id, picked, order, {
      targetType,
      targetId,
      targetLabel,
      targetWx,
      targetWz,
      formation,
      retreatAt,
    });
    gameAudio.play(isAttackOrder ? 'mil_deploy' : 'ui_confirm', 'GameEngine.createPlayerSquad');
    this.showToast(`部隊${id}（${picked.length}名）に「${SQUAD_ORDER_LABELS[order]}」を命じました。`, 'success');
    this.emitSnapshot(true);
    return true;
  }

  public updatePlayerSquadOrder(
    squadId: string,
    order: SquadOrderType,
    targetNationId: number | null,
    formation?: FormationType,
    retreatAt?: number
  ): boolean {
    const sq = this.squads.find((s) => s.nationId === 0 && s.id === squadId);
    if (!sq) return false;
    sq.order = order;
    sq.orderStartedAtHours = this.totalGameHours;
    sq.concealed = false;
    sq.feintTriggered = false;
    if (formation) sq.formation = formation;
    if (retreatAt !== undefined) sq.retreatAt = clampRetreatAt(retreatAt, sq.retreatAt);

    let isAttackOrder = false;
    if (targetNationId !== null && targetNationId !== 0) {
      const tNat = this.nations.find((n) => n.id === targetNationId && !n.defeated);
      const tCap = this.buildings.find((b) => b.nationId === targetNationId && b.type === 'capital');
      if (tNat && tCap) {
        if (['advance', 'plunder', 'raze', 'battle', 'siege', 'feint', 'pursue', 'counter'].includes(order)) {
          if (hasTrucePair(this.truces, 0, targetNationId, this.totalGameHours)) {
            this.showToast(`${tNat.name}とは停戦中です。`, 'error');
            gameAudio.play('ui_invalid', 'GameEngine.updatePlayerSquadOrder(停戦中)');
            return false;
          }
          this.declareWar(0, targetNationId);
          this.invasionActive = true;
          isAttackOrder = true;
        }
        const preferred =
          order === 'raze' || order === 'plunder'
            ? this.buildings.find(
                (b) =>
                  b.nationId === targetNationId &&
                  (b.type === 'farm' || b.type === 'lumber' || b.type === 'quarry' || b.type === 'warehouse')
              ) ?? tCap
            : tCap;
        const pc = this.getBuildingApproachTarget(preferred);
        sq.targetType = 'building';
        sq.targetId = preferred.id;
        sq.targetLabel = `${tNat.name}の${GAME_CONFIG.buildings[preferred.type].name}`;
        sq.targetWx = pc.wx;
        sq.targetWz = pc.wz;
      }
    } else if (order === 'retreat' || order === 'defend') {
      const cap = this.buildings.find((b) => b.nationId === 0 && b.type === 'capital');
      if (cap) {
        const cc = this.getBuildingWorldCenter(cap);
        sq.targetType = 'point';
        sq.targetId = null;
        sq.targetLabel = '自国宮廷';
        sq.targetWx = cc.wx;
        sq.targetWz = cc.wz;
      }
    }

    for (const id of sq.memberIds) {
      const c = this.citizens.find((x) => x.id === id);
      if (!c) continue;
      c.isDeployed = !['defend', 'wait', 'retreat'].includes(order);
      this.clearCitizenRoute(c);
    }
    gameAudio.play(isAttackOrder ? 'mil_deploy' : 'ui_confirm', 'GameEngine.updatePlayerSquadOrder');
    this.showToast(`部隊${sq.id}の命令を「${SQUAD_ORDER_LABELS[order]}」に更新しました。`, 'info');
    this.emitSnapshot(true);
    return true;
  }

  public disbandPlayerSquad(squadId: string): void {
    const idx = this.squads.findIndex((s) => s.nationId === 0 && s.id === squadId);
    if (idx < 0) return;
    const sq = this.squads[idx];
    for (const id of sq.memberIds) {
      const c = this.citizens.find((x) => x.id === id);
      if (c) {
        c.squadId = null;
        c.isDeployed = false;
        c.status = '警戒中';
        this.clearCitizenRoute(c);
      }
    }
    this.squads.splice(idx, 1);
    gameAudio.play('ui_cancel', 'GameEngine.disbandPlayerSquad');
    this.showToast(`部隊${squadId}を解散しました。`, 'info');
    this.emitSnapshot(true);
  }

  public declarePlayerWar(targetNationId: number, reasonLabel?: string): void {
    if (targetNationId === 0) return;
    if (hasTrucePair(this.truces, 0, targetNationId, this.totalGameHours)) {
      this.showToast('停戦期間中のため開戦できません。', 'error');
      gameAudio.play('ui_invalid', 'GameEngine.declarePlayerWar(停戦中)');
      return;
    }
    const reasons = this.computeNationCasusBelli(0, targetNationId, Math.floor(this.totalGameHours / 24));
    const chosenReason = reasonLabel || (reasons[0] ? `【${reasons[0].severityLabel}】${reasons[0].label}` : '覇権争い');
    const w = this.declareWar(0, targetNationId, chosenReason);
    if (w) {
      gameAudio.play('mil_deploy', 'GameEngine.declarePlayerWar');
      this.showToast(`${this.nationNameById(targetNationId)}へ開戦を布告しました！（${chosenReason}）`, 'info');
    }
    this.emitSnapshot(true);
  }

  public proposePlayerPeace(
    targetNationId: number,
    truceDays: number,
    tributeResource: ResourceKey | null,
    tributeAmount: number
  ): void {
    this.proposePeace(0, targetNationId, {
      truceDays: clampTruceDays(truceDays),
      tributeResource,
      tributeAmount,
    });
    this.emitSnapshot(true);
  }

  public respondToPeaceProposal(proposalId: string, accept: boolean): void {
    if (accept) this.acceptPeaceProposal(proposalId);
    else this.rejectPeaceProposal(proposalId);
    this.emitSnapshot(true);
  }

  // === Ver.0.34：外交・交易・商隊・開戦事由・天下出来事 ===

  private initDiplomaticStateForCurrentNations(): void {
    this.nationSpecialties.clear();
    for (const n of this.nations) {
      this.nationSpecialties.set(n.id, computeNationSpecialty(this.map, n));
    }
    for (let i = 0; i < this.nations.length; i++) {
      for (let j = i + 1; j < this.nations.length; j++) {
        this.ensureDiplomaticRelation(this.nations[i].id, this.nations[j].id);
      }
    }
  }

  private ensureNationSpecialty(nation: NationState): NationSpecialtyProfile {
    let sp = this.nationSpecialties.get(nation.id);
    if (!sp) {
      sp = computeNationSpecialty(this.map, nation);
      this.nationSpecialties.set(nation.id, sp);
    }
    return sp;
  }

  private ensureDiplomaticRelation(a: number, b: number): DiplomaticRelation {
    const key = makeDiplomaticPairKey(a, b);
    let rel = this.diplomaticRelations.get(key);
    if (!rel) {
      const natA = this.nations.find((n) => n.id === a);
      const natB = this.nations.find((n) => n.id === b);
      // 初期好感度：性格相性で少し個性を出す（猛将はやや強硬、守将・知将は穏健）
      let initScore = 0;
      const pA = natA?.rulePersonality;
      const pB = natB?.rulePersonality;
      if (pA === '猛将' || pB === '猛将') initScore -= 8;
      if (pA === '謀将' || pB === '謀将') initScore -= 5;
      if (pA === '守将' || pB === '守将') initScore += 8;
      if (pA === '知将' || pB === '知将') initScore += 5;
      rel = {
        pairKey: key,
        nationA: Math.min(a, b),
        nationB: Math.max(a, b),
        score: initScore,
        tradeActive: false,
        tradeStartedAtHours: 0,
        allianceActive: false,
        nonAggressionUntilHours: 0,
        lastDiplomacyHours: 0,
      };
      this.diplomaticRelations.set(key, rel);
    }
    return rel;
  }

  private getNationResourcesMap(nationId: number): Record<ResourceKey, number> {
    if (nationId === 0) return this.resources;
    const nat = this.nations.find((n) => n.id === nationId);
    return nat?.resources ?? { gold: 0, food: 0, wood: 0, stone: 0 };
  }

  private computeNationCivScoreQuick(nationId: number): number {
    const era = this.getNationEra(nationId);
    const pop = this.citizens.filter((c) => c.nationId === nationId).length;
    const sol = this.citizens.filter((c) => c.nationId === nationId && c.job === 'soldier').length;
    const bld = this.buildings.filter((b) => b.nationId === nationId && b.completed).length;
    return era * 120 + pop * 10 + sol * 18 + bld * 25;
  }

  private computeNationCasusBelli(
    actorId: number,
    targetId: number,
    dayIndex = Math.floor(this.totalGameHours / 24)
  ): WarReasonEntry[] {
    const actor = this.nations.find((n) => n.id === actorId);
    const target = this.nations.find((n) => n.id === targetId);
    if (!actor || !target || actor.defeated || target.defeated) return [];
    const rel = this.ensureDiplomaticRelation(actorId, targetId);
    const actorBlds = this.buildings.filter((b) => b.nationId === actorId && b.completed);
    const targetBlds = this.buildings.filter((b) => b.nationId === targetId && b.completed);
    const actorSoldiers = this.citizens.filter((c) => c.nationId === actorId && c.job === 'soldier').length;
    const targetSoldiers = this.citizens.filter((c) => c.nationId === targetId && c.job === 'soldier').length;
    const targetDeployed =
      targetId === 0
        ? this.citizens.some((c) => c.nationId === 0 && c.job === 'soldier' && c.isDeployed)
        : Boolean(target.invasionActive);
    let targetAttackingAlly = false;
    for (const other of this.nations) {
      if (other.id === actorId || other.id === targetId || other.defeated) continue;
      if (
        this.ensureDiplomaticRelation(actorId, other.id).allianceActive &&
        Boolean(findActiveWar(this.wars, targetId, other.id))
      ) {
        targetAttackingAlly = true;
        break;
      }
    }
    return evaluateCasusBelli({
      actor,
      target,
      actorEra: this.getNationEra(actorId),
      targetEra: this.getNationEra(targetId),
      actorResources: this.getNationResourcesMap(actorId),
      targetResources: this.getNationResourcesMap(targetId),
      actorSoldiers,
      targetSoldiers,
      targetDeployed,
      actorCivScore: this.computeNationCivScoreQuick(actorId),
      targetCivScore: this.computeNationCivScoreQuick(targetId),
      actorBuildings: actorBlds,
      targetBuildings: targetBlds,
      relation: rel,
      actorSpecialty: this.ensureNationSpecialty(actor),
      targetSpecialty: this.ensureNationSpecialty(target),
      nowHours: this.totalGameHours,
      dayIndex,
      targetAttackingAlly,
    });
  }

  public toggleTradePact(targetNationId: number): boolean {
    if (targetNationId === 0) return false;
    const target = this.nations.find((n) => n.id === targetNationId && !n.defeated);
    if (!target) return false;
    const rel = this.ensureDiplomaticRelation(0, targetNationId);
    if (rel.tradeActive) {
      rel.tradeActive = false;
      rel.score = clampRelationScore(rel.score - 6);
      this.removeCaravansBetween(0, targetNationId);
      gameAudio.play('ui_cancel', 'GameEngine.toggleTradePact(解約)');
      this.showToast(`${target.name}との交易協定を終了しました。`, 'info');
      this.snapshotDirty = true;
      this.emitSnapshot(true);
      return true;
    }
    if (findActiveWar(this.wars, 0, targetNationId)) {
      gameAudio.play('ui_invalid', 'GameEngine.toggleTradePact(交戦中)');
      this.showToast('交戦中の相手とは交易協定を結べません。', 'error');
      return false;
    }
    if (rel.score < -15) {
      gameAudio.play('ui_invalid', 'GameEngine.toggleTradePact(関係悪化)');
      this.showToast(`${target.name}との関係が悪く断られました（まず贈り物で関係を改善してください）。`, 'error');
      return false;
    }
    rel.tradeActive = true;
    rel.tradeStartedAtHours = this.totalGameHours;
    rel.score = clampRelationScore(rel.score + 8);
    rel.lastDiplomacyHours = this.totalGameHours;
    this.addChronicle('外交', `自国と${target.name}が交易協定を締結し、商隊の往来が始まった。`, '#eab308');
    gameAudio.play('ui_confirm', 'GameEngine.toggleTradePact(締結)');
    this.showToast(`${target.name}と交易協定を結びました！商隊が街道を往来します。`, 'success');
    this.trySpawnTradeCaravan(0, targetNationId);
    this.snapshotDirty = true;
    this.emitSnapshot(true);
    return true;
  }

  public executeSpotTrade(targetNationId: number): boolean {
    if (targetNationId === 0) return false;
    const target = this.nations.find((n) => n.id === targetNationId && !n.defeated);
    const player = this.nations.find((n) => n.id === 0);
    if (!target || !player) return false;
    if (findActiveWar(this.wars, 0, targetNationId)) {
      gameAudio.play('ui_invalid', 'GameEngine.executeSpotTrade(交戦中)');
      this.showToast('交戦中は交易できません。', 'error');
      return false;
    }
    const rel = this.ensureDiplomaticRelation(0, targetNationId);
    if (rel.score < -30) {
      gameAudio.play('ui_invalid', 'GameEngine.executeSpotTrade(敵対)');
      this.showToast(`${target.name}は敵対しており取引を拒みました。`, 'error');
      return false;
    }
    const deal = computeSpotTradeDeal(
      this.ensureNationSpecialty(player),
      this.ensureNationSpecialty(target),
      rel.score,
      this.getNationEra(targetNationId)
    );
    if ((this.resources[deal.offerResource] ?? 0) < deal.offerAmount) {
      gameAudio.play('ui_invalid', 'GameEngine.executeSpotTrade(資源不足)');
      this.showToast(
        `${RESOURCE_KEY_JP[deal.offerResource]}が不足しています（必要：${deal.offerAmount}）。`,
        'error'
      );
      return false;
    }
    this.deductFromNationStorage(0, deal.offerResource, deal.offerAmount);
    this.depositToNationStorage(targetNationId, deal.offerResource, deal.offerAmount);
    this.depositToNationStorage(0, deal.receiveResource, deal.receiveAmount);
    rel.score = clampRelationScore(rel.score + 5);
    rel.lastDiplomacyHours = this.totalGameHours;
    const pCap = this.buildings.find((b) => b.nationId === 0 && b.type === 'capital');
    if (pCap) {
      const c = this.getBuildingWorldCenter(pCap);
      this.spawnWorldPopup(
        c.wx,
        pCap.baseHeight + 2.4,
        c.wz,
        `交易 +${deal.receiveAmount}${RESOURCE_KEY_JP[deal.receiveResource]}`,
        '#fde047',
        deal.receiveResource === 'gold' ? 'gold' : deal.receiveResource === 'food' ? 'food' : deal.receiveResource === 'stone' ? 'stone' : 'wood'
      );
    }
    gameAudio.play('ui_confirm', 'GameEngine.executeSpotTrade');
    this.showToast(
      `${target.name}と即時交易：${RESOURCE_KEY_JP[deal.offerResource]}${deal.offerAmount} → ${RESOURCE_KEY_JP[deal.receiveResource]}${deal.receiveAmount}（友好+5）`,
      'success'
    );
    this.snapshotDirty = true;
    this.emitSnapshot(true);
    return true;
  }

  public sendDiplomaticGift(targetNationId: number, res: ResourceKey): boolean {
    if (targetNationId === 0) return false;
    const target = this.nations.find((n) => n.id === targetNationId && !n.defeated);
    if (!target) return false;
    const giftAmt = 40;
    if ((this.resources[res] ?? 0) < giftAmt) {
      gameAudio.play('ui_invalid', 'GameEngine.sendDiplomaticGift(資源不足)');
      this.showToast(`${RESOURCE_KEY_JP[res]}が${giftAmt}必要です。`, 'error');
      return false;
    }
    const rel = this.ensureDiplomaticRelation(0, targetNationId);
    const sp = this.ensureNationSpecialty(target);
    const bonus = sp.scarceResource === res ? 22 : 14;
    this.deductFromNationStorage(0, res, giftAmt);
    this.depositToNationStorage(targetNationId, res, giftAmt);
    rel.score = clampRelationScore(rel.score + bonus);
    rel.lastDiplomacyHours = this.totalGameHours;
    gameAudio.play('ui_confirm', 'GameEngine.sendDiplomaticGift');
    this.showToast(
      `${target.name}へ${RESOURCE_KEY_JP[res]}${giftAmt}を贈呈しました（友好+${bonus}${sp.scarceResource === res ? '・好物!' : ''}）。`,
      'success'
    );
    this.snapshotDirty = true;
    this.emitSnapshot(true);
    return true;
  }

  public proposeNonAggression(targetNationId: number): boolean {
    if (targetNationId === 0) return false;
    const target = this.nations.find((n) => n.id === targetNationId && !n.defeated);
    if (!target) return false;
    if (findActiveWar(this.wars, 0, targetNationId)) {
      this.showToast('交戦中は不可侵条約を結べません。', 'error');
      return false;
    }
    const rel = this.ensureDiplomaticRelation(0, targetNationId);
    if (rel.score < 5) {
      gameAudio.play('ui_invalid', 'GameEngine.proposeNonAggression');
      this.showToast(`不可侵条約には友好度+5以上が必要です（現在 ${rel.score}）。`, 'error');
      return false;
    }
    rel.nonAggressionUntilHours = Math.max(rel.nonAggressionUntilHours, this.totalGameHours + 12 * 24);
    rel.score = clampRelationScore(rel.score + 8);
    rel.lastDiplomacyHours = this.totalGameHours;
    this.addChronicle('外交', `自国と${target.name}が12日間の不可侵条約を締結した。`, '#38bdf8');
    gameAudio.play('ui_confirm', 'GameEngine.proposeNonAggression');
    this.showToast(`${target.name}と12日間の不可侵条約を締結しました！`, 'success');
    this.snapshotDirty = true;
    this.emitSnapshot(true);
    return true;
  }

  public proposeAlliance(targetNationId: number): boolean {
    if (targetNationId === 0) return false;
    const target = this.nations.find((n) => n.id === targetNationId && !n.defeated);
    if (!target) return false;
    if (findActiveWar(this.wars, 0, targetNationId)) {
      this.showToast('交戦中は同盟を結べません。', 'error');
      return false;
    }
    const rel = this.ensureDiplomaticRelation(0, targetNationId);
    if (rel.allianceActive) {
      rel.allianceActive = false;
      rel.score = clampRelationScore(rel.score - 25);
      this.addChronicle('外交', `自国が${target.name}との同盟を解消した。`, '#f59e0b');
      gameAudio.play('ui_cancel', 'GameEngine.proposeAlliance(解消)');
      this.showToast(`${target.name}との同盟を解消しました。`, 'info');
      this.snapshotDirty = true;
      this.emitSnapshot(true);
      return true;
    }
    if (rel.score < 35) {
      gameAudio.play('ui_invalid', 'GameEngine.proposeAlliance');
      this.showToast(`同盟締結には友好度+35以上が必要です（現在 ${rel.score}）。`, 'error');
      return false;
    }
    rel.allianceActive = true;
    rel.tradeActive = true;
    rel.score = clampRelationScore(rel.score + 12);
    rel.lastDiplomacyHours = this.totalGameHours;
    this.addChronicle('外交', `自国と${target.name}が軍事同盟を締結！相互防衛と交易を誓った。`, '#22c55e');
    gameAudio.play('ui_confirm', 'GameEngine.proposeAlliance');
    this.showToast(`${target.name}と同盟を締結しました！（相互防衛＆交易）`, 'success');
    this.snapshotDirty = true;
    this.emitSnapshot(true);
    return true;
  }

  public demandTribute(targetNationId: number): boolean {
    if (targetNationId === 0) return false;
    const target = this.nations.find((n) => n.id === targetNationId && !n.defeated);
    if (!target) return false;
    if (findActiveWar(this.wars, 0, targetNationId)) {
      this.showToast('すでに交戦中です。', 'error');
      return false;
    }
    const rel = this.ensureDiplomaticRelation(0, targetNationId);
    const mySol = this.getPlayerSoldiersCount();
    const targetSol = this.citizens.filter((c) => c.nationId === targetNationId && c.job === 'soldier').length;
    const sp = this.ensureNationSpecialty(target);
    const res = sp.surplusResource;
    // 軍事力で圧倒していれば朝貢を受け入れることがある
    if (mySol >= Math.max(6, Math.ceil(targetSol * 1.65)) && target.rulePersonality !== '猛将') {
      const amt = 60;
      const taken = this.deductFromNationStorage(targetNationId, res, amt);
      const gain = Math.max(35, taken);
      this.depositToNationStorage(0, res, gain);
      rel.score = clampRelationScore(rel.score - 14);
      rel.lastDiplomacyHours = this.totalGameHours;
      this.addChronicle('外交', `${target.name}が自国の武威に屈し、${RESOURCE_KEY_JP[res]}${gain}を朝貢した。`, '#f59e0b');
      gameAudio.play('ui_confirm', 'GameEngine.demandTribute(成功)');
      this.showToast(`${target.name}が威圧に屈し、${RESOURCE_KEY_JP[res]}${gain}を献上しました！`, 'success');
    } else {
      rel.score = clampRelationScore(rel.score - 22);
      rel.tributeRefusedBy = { ...(rel.tributeRefusedBy ?? {}), [targetNationId]: this.totalGameHours + 8 * 24 };
      rel.lastDiplomacyHours = this.totalGameHours;
      this.addChronicle('外交', `${target.name}が自国の朝貢要求を撥ねつけた！懲罰開戦の名分が成立。`, '#f97316');
      gameAudio.play('ui_invalid', 'GameEngine.demandTribute(拒絶)');
      this.showToast(`${target.name}が朝貢を拒絶！関係悪化（-22）＋開戦名分「朝貢拒絶の懲罰」を獲得。`, 'info');
    }
    this.snapshotDirty = true;
    this.emitSnapshot(true);
    return true;
  }

  public resolveWorldEvent(eventId: string, choiceId: string): void {
    const ev = this.activeWorldEvent;
    if (!ev || ev.id !== eventId) return;
    this.activeWorldEvent = null;
    const fromId = ev.fromNationId;
    const fromNat = fromId !== undefined ? this.nations.find((n) => n.id === fromId) : undefined;

    if (choiceId === 'honor_alliance' && ev.payload?.targetNationId !== undefined) {
      const targetId = ev.payload.targetNationId;
      if (fromId !== undefined) {
        const rel = this.ensureDiplomaticRelation(0, fromId);
        rel.score = clampRelationScore(rel.score + 20);
      }
      this.declareWar(0, targetId, `同盟国${fromNat?.name ?? ''}への救援大義`);
      this.showToast(`同盟の義を守り、${this.nationNameById(targetId)}へ参戦しました！`, 'info');
    } else if (choiceId === 'send_aid_only') {
      const take = Math.min(60, Math.floor(this.resources.food));
      if (take > 0) {
        this.deductFromNationStorage(0, 'food', take);
        if (fromId !== undefined) this.depositToNationStorage(fromId, 'food', take);
      }
      this.showToast(`同盟国へ兵糧${take}を援軍送付し、開戦を回避しました。`, 'info');
    } else if (choiceId === 'break_alliance' && fromId !== undefined) {
      const rel = this.ensureDiplomaticRelation(0, fromId);
      rel.allianceActive = false;
      rel.score = clampRelationScore(rel.score - 35);
      this.addChronicle('外交', `自国が${fromNat?.name ?? ''}の救援要請を断り同盟を破棄した。`, '#f97316');
      this.showToast(`${fromNat?.name ?? '同盟国'}との同盟を破棄しました。`, 'info');
    } else if (choiceId === 'accept_envoy_trade' && fromId !== undefined) {
      this.toggleTradePact(fromId);
    } else if (choiceId === 'accept_envoy_tribute' && fromId !== undefined && ev.payload?.resource && ev.payload.amount) {
      const res = ev.payload.resource;
      const amt = ev.payload.amount;
      if (this.resources[res] >= amt) {
        this.deductFromNationStorage(0, res, amt);
        this.depositToNationStorage(fromId, res, amt);
        const rel = this.ensureDiplomaticRelation(0, fromId);
        rel.score = clampRelationScore(rel.score + 16);
        rel.nonAggressionUntilHours = Math.max(rel.nonAggressionUntilHours, this.totalGameHours + 8 * 24);
        this.showToast(`${fromNat?.name ?? '相手国'}へ${RESOURCE_KEY_JP[res]}${amt}を贈り、8日間の不可侵を得ました。`, 'info');
      } else {
        this.showToast(`${RESOURCE_KEY_JP[res]}が足りず要求に応じられませんでした。`, 'error');
      }
    } else if (choiceId === 'refuse_envoy_tribute' && fromId !== undefined) {
      const rel = this.ensureDiplomaticRelation(0, fromId);
      rel.score = clampRelationScore(rel.score - 20);
      rel.tributeRefusedBy = { ...(rel.tributeRefusedBy ?? {}), [0]: this.totalGameHours + 8 * 24 };
      this.addChronicle('外交', `自国が${fromNat?.name ?? ''}からの貢物要求を撥ねつけた！緊張が高まっている。`, '#ef4444');
      this.showToast(`${fromNat?.name ?? '相手国'}の要求を拒絶しました（関係-20・侵攻警戒）。`, 'info');
    } else if (choiceId === 'accept_refugees') {
      const costFood = Math.min(35, Math.floor(this.resources.food));
      this.deductFromNationStorage(0, 'food', costFood);
      const cap = this.buildings.find((b) => b.nationId === 0 && b.type === 'capital');
      if (cap) {
        const c = this.getBuildingWorldCenter(cap);
        this.spawnCivilianActor(c.wx, cap.baseHeight, c.wz + 2.2, 0);
        this.spawnCivilianActor(c.wx + 0.6, cap.baseHeight, c.wz + 2.6, 0);
        this.syncCitizenHomesAndJobs();
      }
      this.addChronicle('内政', '流民を受け入れ、新たな領民2名が加わった。', '#22c55e');
      this.showToast('流民を受け入れました！（人口+2・食糧消費）', 'success');
    } else if (choiceId === 'turn_away_refugees') {
      this.depositToNationStorage(0, 'gold', 30);
      this.showToast('通行税のみ徴収し見送りました（金貨+30）。', 'info');
    } else if (choiceId === 'hire_craftsman') {
      if (this.resources.gold >= 50) {
        this.deductFromNationStorage(0, 'gold', 50);
        this.depositToNationStorage(0, 'wood', 65);
        this.depositToNationStorage(0, 'stone', 55);
        this.showToast('渡り棟梁の指導で資材備蓄が飛躍！（木材+65・石材+55）', 'success');
      } else {
        this.showToast('金貨50が不足していたため、見送りとなりました。', 'error');
      }
    } else if (choiceId === 'festival_feast') {
      if (this.resources.food >= 40) {
        this.deductFromNationStorage(0, 'food', 40);
        for (const c of this.citizens) {
          if (c.nationId === 0) {
            c.fullness = 100;
            if (c.job === 'soldier') this.awardCitizenXp(c, 20);
          }
        }
        this.showToast('豊年祝宴を開催！全領民の満腹度が回復し兵士の士気・経験値が向上！', 'success');
      } else {
        this.showToast('食糧40が不足していました。', 'error');
      }
    } else if (choiceId === 'sell_surplus_harvest') {
      this.depositToNationStorage(0, 'gold', 65);
      this.depositToNationStorage(0, 'food', 35);
      this.showToast('豊作の一部を換金しました（金貨+65・食糧+35）。', 'success');
    } else if (choiceId === 'border_protest' && fromId !== undefined) {
      const rel = this.ensureDiplomaticRelation(0, fromId);
      rel.score = clampRelationScore(rel.score - 12);
      rel.tributeRefusedBy = { ...(rel.tributeRefusedBy ?? {}), [fromId]: this.totalGameHours + 8 * 24 };
      this.showToast(`${fromNat?.name ?? '隣国'}へ厳重抗議し、開戦の名分を確保しました。`, 'info');
    } else if (choiceId === 'border_deescalate' && fromId !== undefined) {
      const rel = this.ensureDiplomaticRelation(0, fromId);
      rel.score = clampRelationScore(rel.score + 12);
      this.showToast(`${fromNat?.name ?? '隣国'}と国境線を調整し緊張を和らげました（友好+12）。`, 'success');
    } else {
      this.showToast('使者を見送りました。', 'info');
    }

    gameAudio.play('ui_confirm', 'GameEngine.resolveWorldEvent');
    this.snapshotDirty = true;
    this.emitSnapshot(true);
  }

  private removeCaravansBetween(a: number, b: number): void {
    for (let i = this.tradeCaravans.length - 1; i >= 0; i--) {
      const car = this.tradeCaravans[i];
      if (
        (car.fromNationId === a && car.toNationId === b) ||
        (car.fromNationId === b && car.toNationId === a)
      ) {
        this.actorGroup.remove(car.rig.root);
        car.rig.dispose();
        this.tradeCaravans.splice(i, 1);
      }
    }
  }

  private getNationTradeHubWorld(nationId: number): { wx: number; wz: number; y: number } | null {
    const market = this.buildings.find((b) => b.nationId === nationId && b.completed && b.type === 'market');
    const hub = market ?? this.buildings.find((b) => b.nationId === nationId && b.type === 'capital');
    if (!hub || !this.map) return null;
    const ent = getBuildingEntranceWorld(hub, this.map.size);
    return { wx: ent.outsideWx, wz: ent.outsideWz, y: hub.baseHeight };
  }

  private trySpawnTradeCaravan(fromNationId: number, toNationId: number): boolean {
    if (!this.map || this.tradeCaravans.length >= 10) return false;
    if (findActiveWar(this.wars, fromNationId, toNationId)) return false;
    const existing = this.tradeCaravans.filter(
      (c) =>
        (c.fromNationId === fromNationId && c.toNationId === toNationId) ||
        (c.fromNationId === toNationId && c.toNationId === fromNationId)
    );
    if (existing.length >= 1) return false;

    const fromHub = this.getNationTradeHubWorld(fromNationId);
    const toHub = this.getNationTradeHubWorld(toNationId);
    if (!fromHub || !toHub) return false;

    const pathRes = findPathWorld(this.map, fromHub.wx, fromHub.wz, toHub.wx, toHub.wz, {
      maxRange: 210,
      isGateBuilding: (bid) => {
        const b = this.buildingByIdMap.get(bid);
        return Boolean(b && (b.type === 'gate_small' || b.type === 'gate_large'));
      },
      canEnterBuildingTile: (bid, tx, tz) => {
        const b = this.buildingByIdMap.get(bid);
        if (!b || !this.map) return false;
        return this.canEnterBuildingTile(bid, tx, tz);
      },
    });
    if (!pathRes.reachable || pathRes.path.length < 2) return false;

    const fromNat = this.nations.find((n) => n.id === fromNationId);
    const toNat = this.nations.find((n) => n.id === toNationId);
    if (!fromNat || !toNat) return false;
    const palette = GAME_CONFIG.nations[fromNationId] ?? GAME_CONFIG.nations[0];
    const rig = createHumanRig('merchant', palette.bannerHex, 'sword', 1, this.getNationEra(fromNationId));
    rig.setCarrying(true);
    rig.root.position.set(fromHub.wx, fromHub.y, fromHub.wz);
    this.actorGroup.add(rig.root);

    const toSpec = this.ensureNationSpecialty(toNat);
    const eraBonus = Math.max(this.getNationEra(fromNationId), this.getNationEra(toNationId));
    this.tradeCaravans.push({
      id: `caravan_${this.caravanSeq++}`,
      fromNationId,
      toNationId,
      rig,
      x: fromHub.wx,
      y: fromHub.y,
      z: fromHub.wz,
      rotY: 0,
      phase: Math.random() * Math.PI * 2,
      path: pathRes.path,
      pathIndex: 0,
      returning: false,
      homeWx: fromHub.wx,
      homeWz: fromHub.wz,
      destWx: toHub.wx,
      destWz: toHub.wz,
      goodsResource: toSpec.surplusResource,
      goodsAmount: 18 + eraBonus * 6,
      goldValue: 22 + eraBonus * 8,
      stalledHours: 0,
    });
    return true;
  }

  private stepDomesticMarketCommerce(dtHours: number): void {
    this.domesticMarketGoldAccum += dtHours;
    if (this.domesticMarketGoldAccum < 1.0) return;
    const hours = this.domesticMarketGoldAccum;
    this.domesticMarketGoldAccum = 0;

    for (const nat of this.nations) {
      if (nat.defeated) continue;
      const markets = this.buildings.filter(
        (b) => b.nationId === nat.id && b.completed && b.type === 'market'
      );
      if (markets.length === 0) continue;
      const era = this.getNationEra(nat.id);
      const merchants = this.citizens.filter((c) => c.nationId === nat.id && c.job === 'merchant').length;
      const effStalls = Math.max(markets.length, merchants);
      let connected = 0;
      for (const mk of markets) {
        if (this.isBuildingRoadConnected(mk)) connected++;
      }
      const roadMult = 1 + (connected / markets.length) * 0.15;
      const goldEarned = (effStalls * (12 + era * 5) * roadMult * hours) / 24;
      if (goldEarned > 0.05) {
        this.depositToNationStorage(nat.id, 'gold', goldEarned, markets[0].id);
      }
    }
  }

  private stepTradeCaravans(dtSim: number, dtHours: number): void {
    if (!this.map) return;
    // 定期商隊出立（約8ゲーム時間ごと）
    this.caravanSpawnAccumHours += dtHours;
    if (this.caravanSpawnAccumHours >= 8) {
      this.caravanSpawnAccumHours = 0;
      for (const rel of this.diplomaticRelations.values()) {
        if (!rel.tradeActive) continue;
        const nA = this.nations.find((n) => n.id === rel.nationA && !n.defeated);
        const nB = this.nations.find((n) => n.id === rel.nationB && !n.defeated);
        if (!nA || !nB) continue;
        if (findActiveWar(this.wars, nA.id, nB.id)) continue;
        this.trySpawnTradeCaravan(nA.id, nB.id);
      }
    }

    const speedPerSec = 2.65;
    for (let i = this.tradeCaravans.length - 1; i >= 0; i--) {
      const car = this.tradeCaravans[i];
      // 戦争中の敵兵による商隊襲撃チェック
      let raidedBy: CitizenActor | null = null;
      for (const s of this.scratchSoldiers) {
        if (s.nationId === car.fromNationId || s.nationId === car.toNationId) continue;
        const warFrom = findActiveWar(this.wars, s.nationId, car.fromNationId);
        const warTo = findActiveWar(this.wars, s.nationId, car.toNationId);
        if (!warFrom && !warTo) continue;
        if (Math.hypot(s.rig.root.position.x - car.x, s.rig.root.position.z - car.z) <= 2.4) {
          raidedBy = s;
          break;
        }
      }
      if (raidedBy) {
        const raiderId = raidedBy.nationId;
        this.depositToNationStorage(raiderId, 'gold', car.goldValue);
        this.depositToNationStorage(raiderId, car.goodsResource, car.goodsAmount);
        this.awardCitizenXp(raidedBy, 15);
        this.spawnWorldPopup(
          car.x,
          car.y + 1.4,
          car.z,
          `商隊略奪 +${car.goldValue}金`,
          '#f97316',
          'loot'
        );
        // 被害国に報復開戦事由を付与
        for (const victimId of [car.fromNationId, car.toNationId]) {
          if (victimId === raiderId) continue;
          const rel = this.ensureDiplomaticRelation(victimId, raiderId);
          rel.score = clampRelationScore(rel.score - 20);
          rel.caravanRaidedBy = {
            ...(rel.caravanRaidedBy ?? {}),
            [raiderId]: this.totalGameHours + 10 * 24,
          };
        }
        this.addChronicle(
          '略奪',
          `${this.nationNameById(raiderId)}の軍勢が${this.nationNameById(car.fromNationId)}・${this.nationNameById(car.toNationId)}間の交易商隊を襲撃！`,
          '#f97316'
        );
        this.actorGroup.remove(car.rig.root);
        car.rig.dispose();
        this.tradeCaravans.splice(i, 1);
        this.snapshotDirty = true;
        continue;
      }

      const targetNode = car.path[car.pathIndex];
      if (!targetNode) {
        // 到着処理
        if (!car.returning) {
          // 相手国へ到着 → 双方に利益＆帰路へ
          this.depositToNationStorage(car.toNationId, 'gold', Math.round(car.goldValue * 0.8));
          const revPath = car.path.slice().reverse();
          car.path = revPath;
          car.pathIndex = 0;
          car.returning = true;
          if (car.toNationId === 0) {
            this.spawnWorldPopup(
              car.x,
              car.y + 1.6,
              car.z,
              `商隊到着 +${Math.round(car.goldValue * 0.8)}金`,
              '#fde047',
              'gold'
            );
          }
        } else {
          // 本国帰還 → 金貨＋相手特産品＋友好度+2
          this.depositToNationStorage(car.fromNationId, 'gold', car.goldValue);
          this.depositToNationStorage(car.fromNationId, car.goodsResource, car.goodsAmount);
          const rel = this.ensureDiplomaticRelation(car.fromNationId, car.toNationId);
          rel.score = clampRelationScore(rel.score + 2);
          if (car.fromNationId === 0) {
            this.spawnWorldPopup(
              car.x,
              car.y + 1.6,
              car.z,
              `交易帰還 +${car.goldValue}金 / +${car.goodsAmount}${RESOURCE_KEY_JP[car.goodsResource]}`,
              '#fde047',
              'gold'
            );
          }
          this.actorGroup.remove(car.rig.root);
          car.rig.dispose();
          this.tradeCaravans.splice(i, 1);
          this.snapshotDirty = true;
        }
        continue;
      }

      const dx = targetNode.wx - car.x;
      const dz = targetNode.wz - car.z;
      const dist = Math.hypot(dx, dz);
      // 道路・橋の上なら商隊は1.35倍速で滑らかに移動
      const tx = Math.floor(car.x + this.map.size / 2);
      const tz = Math.floor(car.z + this.map.size / 2);
      const onRoad =
        inBounds(tx, tz, this.map.size) &&
        (this.map.tiles[getTileIndex(tx, tz, this.map.size)].road === 'road' ||
          this.map.tiles[getTileIndex(tx, tz, this.map.size)].road === 'bridge');
      const step = speedPerSec * (onRoad ? 1.35 : 0.9) * dtSim;
      if (dist <= step + 0.08) {
        car.x = targetNode.wx;
        car.z = targetNode.wz;
        car.pathIndex++;
      } else {
        car.x += (dx / dist) * step;
        car.z += (dz / dist) * step;
        car.rotY = Math.atan2(dx, dz);
      }
      car.y = this.getGroundHeightAtWorld(car.x, car.z, car.y);
      car.phase += dtSim * 7.5;
      car.rig.root.position.set(car.x, car.y, car.z);
      car.rig.root.rotation.y = car.rotY;
      car.rig.updateMotion(dtSim, 'walk', car.phase);
    }
  }

  private stepAiDiplomacy(dayIndex: number): void {
    // 1. AI同士の交易協定・同盟形成（自然な合従連衡）
    const aliveAi = this.nations.filter((n) => !n.isPlayer && !n.defeated);
    for (let i = 0; i < aliveAi.length; i++) {
      for (let j = i + 1; j < aliveAi.length; j++) {
        const a = aliveAi[i];
        const b = aliveAi[j];
        if (findActiveWar(this.wars, a.id, b.id)) continue;
        const rel = this.ensureDiplomaticRelation(a.id, b.id);
        const spA = this.ensureNationSpecialty(a);
        const spB = this.ensureNationSpecialty(b);
        // 特産資源が補完関係にあるAI同士は交易しやすい
        const complementary =
          spA.surplusResource === spB.scarceResource || spB.surplusResource === spA.scarceResource;
        if (!rel.tradeActive && dayIndex >= 2 && rel.score >= -5 && (complementary || Math.random() < 0.14)) {
          rel.tradeActive = true;
          rel.tradeStartedAtHours = this.totalGameHours;
          rel.score = clampRelationScore(rel.score + 8);
          this.addChronicle('外交', `${a.name}と${b.name}が交易協定を結んだ。`, '#eab308');
        } else if (rel.tradeActive && !rel.allianceActive && rel.score >= 38 && Math.random() < 0.12) {
          rel.allianceActive = true;
          this.addChronicle('外交', `${a.name}と${b.name}が軍事同盟を締結！勢力図が動き始めた。`, '#22c55e');
        }
      }
    }

    // 2. AIからプレイヤーへの使者・天下出来事イベント（期限切れ自動消去＋定期発生）
    if (this.activeWorldEvent && this.totalGameHours >= this.activeWorldEvent.expiresAtHours) {
      this.activeWorldEvent = null;
      this.snapshotDirty = true;
    }
    if (!this.activeWorldEvent && this.totalGameHours >= this.nextWorldEventHour && dayIndex >= 2) {
      this.nextWorldEventHour = this.totalGameHours + 34 + Math.floor(Math.random() * 20);
      this.dispatchDynamicWorldEvent(dayIndex);
    }
  }

  private dispatchDynamicWorldEvent(dayIndex: number): void {
    const aliveAi = this.nations.filter((n) => !n.isPlayer && !n.defeated);
    const roll = Math.random();

    // 55%: 他国からの外交使者（交易打診・貢物要求・国境摩擦）
    if (aliveAi.length > 0 && roll < 0.58) {
      const sender = aliveAi[Math.floor(Math.random() * aliveAi.length)];
      const rel = this.ensureDiplomaticRelation(0, sender.id);
      const sp = this.ensureNationSpecialty(sender);
      const atWar = Boolean(findActiveWar(this.wars, 0, sender.id));
      if (!atWar) {
        if (!rel.tradeActive && rel.score >= -10 && (sender.rulePersonality === '知将' || sender.rulePersonality === '守将' || Math.random() < 0.55)) {
          this.activeWorldEvent = {
            id: `ev_${this.worldEventSeq++}`,
            kind: 'envoy',
            title: `${sender.name}より通商使節が来訪`,
            senderName: sender.name,
            senderColor: sender.borderColor,
            fromNationId: sender.id,
            reasonTag: `特産：${sp.title}`,
            body: `${sender.name}の使者が拝謁を求めています。「我が国は${RESOURCE_KEY_JP[sp.surplusResource]}に恵まれております。交易協定を結び、商隊を往来させませんか？」`,
            createdAtHours: this.totalGameHours,
            expiresAtHours: this.totalGameHours + 36,
            choices: [
              {
                id: 'accept_envoy_trade',
                label: '交易協定を結ぶ',
                hint: `商隊が往来し金貨と${RESOURCE_KEY_JP[sp.surplusResource]}を獲得・友好+8`,
                tone: 'economic',
              },
              {
                id: 'dismiss_envoy',
                label: '丁重に辞退する',
                hint: '現状維持',
                tone: 'neutral',
              },
            ],
          };
          this.snapshotDirty = true;
          return;
        }
        if ((sender.rulePersonality === '猛将' || sender.rulePersonality === '謀将' || rel.score <= -5) && dayIndex >= 3) {
          const reqRes: ResourceKey = sp.scarceResource;
          const reqAmt = 45 + this.getNationEra(0) * 10;
          this.activeWorldEvent = {
            id: `ev_${this.worldEventSeq++}`,
            kind: 'envoy',
            title: `${sender.name}からの強硬な貢物要求`,
            senderName: sender.name,
            senderColor: sender.borderColor,
            fromNationId: sender.id,
            reasonTag: '危機・朝貢要求',
            body: `${sender.name}の使者が傲慢な口調で迫っています。「${RESOURCE_KEY_JP[reqRes]}${reqAmt}を献上せよ。さすれば当面は兵を動かさぬ。」`,
            createdAtHours: this.totalGameHours,
            expiresAtHours: this.totalGameHours + 36,
            payload: { resource: reqRes, amount: reqAmt },
            choices: [
              {
                id: 'accept_envoy_tribute',
                label: `${RESOURCE_KEY_JP[reqRes]}${reqAmt}を贈り和を保つ`,
                hint: '8日間の不可侵を獲得・友好+16',
                tone: 'diplomatic',
              },
              {
                id: 'refuse_envoy_tribute',
                label: '要求を撥ねつける',
                hint: '資源を温存・関係-20（開戦リスク増）',
                tone: 'military',
              },
            ],
          };
          this.snapshotDirty = true;
          return;
        }
        this.activeWorldEvent = {
          id: `ev_${this.worldEventSeq++}`,
          kind: 'border',
          title: `${sender.name}との国境小競り合い`,
          senderName: sender.name,
          senderColor: sender.borderColor,
          fromNationId: sender.id,
          reasonTag: '国境摩擦',
          body: `${sender.name}との境界付近で猟師と樵が揉め事を起こしました。この一件をどう扱いますか？`,
          createdAtHours: this.totalGameHours,
          expiresAtHours: this.totalGameHours + 36,
          choices: [
            {
              id: 'border_protest',
              label: '厳重に抗議し名分を作る',
              hint: '友好-12・相手への開戦事由を獲得',
              tone: 'military',
            },
            {
              id: 'border_deescalate',
              label: '穏便に境界を調停する',
              hint: '友好+12・平和を維持',
              tone: 'diplomatic',
            },
          ],
        };
        this.snapshotDirty = true;
        return;
      }
    }

    // 42%: 内政・季節の天下出来事（間接的選択肢・5種バリエーション）
    const domesticPick = Math.floor(Math.random() * 5);
    if (domesticPick === 0) {
      this.activeWorldEvent = {
        id: `ev_${this.worldEventSeq++}`,
        kind: 'domestic',
        title: '戦乱を避けた流民の一団が来訪',
        senderName: '領内報告',
        senderColor: '#22c55e',
        reasonTag: '内政選択',
        body: '遠方から移住を望む流民が国境へ辿り着きました。食糧を分け与えて迎え入れれば労働力が増えます。',
        createdAtHours: this.totalGameHours,
        expiresAtHours: this.totalGameHours + 36,
        choices: [
          {
            id: 'accept_refugees',
            label: '食糧35を分け迎え入れる',
            hint: '人口+2（人手不足の解消に有効）',
            tone: 'economic',
          },
          {
            id: 'turn_away_refugees',
            label: '通行税のみ徴収し見送る',
            hint: '金貨+30・食糧消費なし',
            tone: 'neutral',
          },
        ],
      };
    } else if (domesticPick === 1) {
      this.activeWorldEvent = {
        id: `ev_${this.worldEventSeq++}`,
        kind: 'domestic',
        title: '渡りの名棟梁が技術指南を申し出',
        senderName: '工匠ギルド',
        senderColor: '#eab308',
        reasonTag: '普請好機',
        body: '諸国を巡る熟練の棟梁が、金貨50で伐採・採石の効率化と資材調達を請け負うと申し出ています。',
        createdAtHours: this.totalGameHours,
        expiresAtHours: this.totalGameHours + 36,
        choices: [
          {
            id: 'hire_craftsman',
            label: '金貨50で棟梁を雇う',
            hint: '木材+65・石材+55を即時確保',
            tone: 'economic',
          },
          {
            id: 'dismiss_envoy',
            label: '今回は見送る',
            hint: '金貨を温存',
            tone: 'neutral',
          },
        ],
      };
    } else if (domesticPick === 2) {
      this.activeWorldEvent = {
        id: `ev_${this.worldEventSeq++}`,
        kind: 'domestic',
        title: '露頭鉱脈の発見・山師の進言',
        senderName: '採石奉行',
        senderColor: '#94a3b8',
        reasonTag: '資源発見',
        body: '領内の山裾で良質な石脈と砂金が見つかりました。急ぎ人足を回して石材を掘り出すか、砂金を換金しますか？',
        createdAtHours: this.totalGameHours,
        expiresAtHours: this.totalGameHours + 36,
        choices: [
          {
            id: 'hire_craftsman',
            label: '金貨50を投じ大規模採掘',
            hint: '木材+65・石材+55を一挙確保',
            tone: 'economic',
          },
          {
            id: 'turn_away_refugees',
            label: '砂金のみ採取し国庫へ',
            hint: 'コストなしで金貨+30',
            tone: 'neutral',
          },
        ],
      };
    } else if (domesticPick === 3 && aliveAi.length >= 2) {
      const a = aliveAi[0];
      this.activeWorldEvent = {
        id: `ev_${this.worldEventSeq++}`,
        kind: 'envoy',
        title: `遠交近攻・${a.name}の密使`,
        senderName: a.name,
        senderColor: a.borderColor,
        fromNationId: a.id,
        reasonTag: '謀略・外交',
        body: `${a.name}の密使が夜陰に乗じて訪れました。「貴国と友好を深め、他勢力へ備えたい」とのこと。応じますか？`,
        createdAtHours: this.totalGameHours,
        expiresAtHours: this.totalGameHours + 36,
        choices: [
          {
            id: 'border_deescalate',
            label: '密約を交わし親善を深める',
            hint: `${a.name}との友好+12（同盟・交易の布石）`,
            tone: 'diplomatic',
          },
          {
            id: 'border_protest',
            label: '密使を追い返し警戒を強める',
            hint: '相手への開戦事由を獲得・友好-12',
            tone: 'military',
          },
        ],
      };
    } else {
      this.activeWorldEvent = {
        id: `ev_${this.worldEventSeq++}`,
        kind: 'season',
        title: '豊穣の兆し・収穫の使い道',
        senderName: '郡代報告',
        senderColor: '#f59e0b',
        reasonTag: '季節の恵み',
        body: '天候に恵まれ、田畑と里山に豊かな恵みがありました。民と祝宴を開くか、余剰を市場へ回しますか？',
        createdAtHours: this.totalGameHours,
        expiresAtHours: this.totalGameHours + 36,
        choices: [
          {
            id: 'festival_feast',
            label: '食糧40で祝宴を開く',
            hint: '全領民の満腹度100%＋兵士の熟練度UP',
            tone: 'military',
          },
          {
            id: 'sell_surplus_harvest',
            label: '余剰を換金・備蓄する',
            hint: '金貨+65・食糧+35',
            tone: 'economic',
          },
        ],
      };
    }
    this.snapshotDirty = true;
  }

  private buildDiplomaticSnapshotRows(): DiplomaticSnapshotRow[] {
    const player = this.nations.find((n) => n.id === 0);
    if (!player) return [];
    const playerSpec = this.ensureNationSpecialty(player);
    const dayIndex = Math.floor(this.totalGameHours / 24);
    const rows: DiplomaticSnapshotRow[] = [];

    for (const nat of this.nations) {
      if (nat.isPlayer) continue;
      const rel = this.ensureDiplomaticRelation(0, nat.id);
      const spec = this.ensureNationSpecialty(nat);
      const atWar = Boolean(findActiveWar(this.wars, 0, nat.id));
      const truce = this.truces.find(
        (t) =>
          ((t.nationA === 0 && t.nationB === nat.id) || (t.nationA === nat.id && t.nationB === 0)) &&
          t.untilHours > this.totalGameHours
      );
      const truceRemDays = truce ? Math.max(1, Math.ceil((truce.untilHours - this.totalGameHours) / 24)) : 0;
      const nonAggressionRemDays =
        rel.nonAggressionUntilHours > this.totalGameHours
          ? Math.max(1, Math.ceil((rel.nonAggressionUntilHours - this.totalGameHours) / 24))
          : 0;
      const deal = computeSpotTradeDeal(playerSpec, spec, rel.score, this.getNationEra(nat.id));
      const activeCaravans = this.tradeCaravans.filter(
        (c) => (c.fromNationId === 0 && c.toNationId === nat.id) || (c.fromNationId === nat.id && c.toNationId === 0)
      ).length;

      rows.push({
        nationId: nat.id,
        name: nat.name,
        borderColor: nat.borderColor,
        defeated: Boolean(nat.defeated),
        era: this.getNationEra(nat.id),
        personality: nat.rulePersonality ?? '知将',
        commanderName: nat.commanderName ?? nat.name,
        score: rel.score,
        stance: computeDiplomaticStance(rel, atWar),
        atWar,
        atTruce: Boolean(truce),
        truceRemDays,
        tradeActive: rel.tradeActive && !atWar,
        allianceActive: rel.allianceActive && !atWar,
        nonAggressionRemDays,
        specialty: spec,
        theirReasonsAgainstPlayer: nat.defeated ? [] : this.computeNationCasusBelli(nat.id, 0, dayIndex),
        playerReasonsAgainstThem: nat.defeated ? [] : this.computeNationCasusBelli(0, nat.id, dayIndex),
        spotTradeOfferResource: deal.offerResource,
        spotTradeOfferAmount: deal.offerAmount,
        spotTradeReceiveResource: deal.receiveResource,
        spotTradeReceiveAmount: deal.receiveAmount,
        activeCaravanCount: activeCaravans,
      });
    }
    return rows;
  }

  // === 仕様書9：情報（視界10マス＆偵察） ===

  private refreshIntelForPair(
    observerNationId: number,
    targetNationId: number,
    source: NationIntelEntry['source']
  ): void {
    if (observerNationId === targetNationId) return;
    const obs = this.nations.find((n) => n.id === observerNationId);
    if (!obs || obs.defeated) return;
    if (!obs.aiIntel) obs.aiIntel = {};
    const tCap = this.buildings.find((b) => b.nationId === targetNationId && b.type === 'capital');
    const tSoldiers = this.citizens.filter(
      (c) => c.nationId === targetNationId && c.job === 'soldier'
    ).length;
    const tBlds = this.buildings
      .filter((b) => b.nationId === targetNationId)
      .map((b) => GAME_CONFIG.buildings[b.type].shortName);
    obs.aiIntel[targetNationId] = {
      targetNationId,
      lastSeenHours: this.totalGameHours,
      lastSeenDateText: this.getInGameDateText(),
      soldiersSeen: source === '開戦' ? (obs.aiIntel[targetNationId]?.soldiersSeen ?? 0) : tSoldiers,
      buildingsSeen: source === '開戦' ? (obs.aiIntel[targetNationId]?.buildingsSeen ?? ['宮廷']) : Array.from(new Set(tBlds)),
      capitalPos: tCap ? this.getBuildingWorldCenter(tCap) : null,
      source,
    };
  }

  private updateNationIntel(): void {
    if (!this.map) return;
    const radius = GAME_CONFIG.ai.intelVisionRadius;
    const radiusSq = radius * radius;
    const revealRadius = GAME_CONFIG.ai.ambushRevealRadius;

    for (const obs of this.nations) {
      if (obs.isPlayer || obs.defeated) continue;
      if (!obs.aiIntel) obs.aiIntel = {};
      const obsPoints: Array<{ wx: number; wz: number }> = [];
      for (const b of this.buildings) {
        if (b.nationId === obs.id) obsPoints.push(this.getBuildingWorldCenter(b));
      }
      for (const c of this.citizens) {
        if (c.nationId === obs.id && !c.isSleepingInside) {
          obsPoints.push({ wx: c.rig.root.position.x, wz: c.rig.root.position.z });
        }
      }
      if (obsPoints.length === 0) continue;

      for (const tgt of this.nations) {
        if (tgt.id === obs.id || tgt.defeated) continue;
        let seenAny = false;
        let seenSoldiers = 0;
        const seenBlds = new Set<string>();
        let capPos: { wx: number; wz: number } | null = null;
        for (const b of this.buildings) {
          if (b.nationId !== tgt.id) continue;
          const bc = this.getBuildingWorldCenter(b);
          if (obsPoints.some((p) => (p.wx - bc.wx) ** 2 + (p.wz - bc.wz) ** 2 <= radiusSq)) {
            seenAny = true;
            seenBlds.add(GAME_CONFIG.buildings[b.type].shortName);
            if (b.type === 'capital') capPos = bc;
          }
        }
        for (const c of this.citizens) {
          if (c.nationId !== tgt.id || c.job !== 'soldier') continue;
          const sq = c.squadId
            ? this.squads.find((s) => s.nationId === tgt.id && s.id === c.squadId)
            : undefined;
          const cx = c.rig.root.position.x;
          const cz = c.rig.root.position.z;
          let minD = Infinity;
          for (const p of obsPoints) {
            const d = Math.hypot(p.wx - cx, p.wz - cz);
            if (d < minD) minD = d;
          }
          // 伏兵中の敵兵は5マス以内まで見えない
          const effR = sq?.concealed ? revealRadius : radius;
          if (minD <= effR) {
            seenAny = true;
            seenSoldiers++;
            if (sq?.concealed && minD <= revealRadius) {
              sq.concealed = false;
              gameAudio.play('mil_scout_ambush', 'GameEngine.updateNationIntel（伏兵発見）', {
                isOffscreen: this.isWorldPosOffscreen(cx, cz),
              });
              this.showToast(`${tgt.name}の伏兵が発見されました！`, 'info');
            }
          }
        }
        if (seenAny) {
          const prev = obs.aiIntel[tgt.id];
          obs.aiIntel[tgt.id] = {
            targetNationId: tgt.id,
            lastSeenHours: this.totalGameHours,
            lastSeenDateText: this.getInGameDateText(),
            soldiersSeen: seenSoldiers,
            buildingsSeen: seenBlds.size > 0 ? Array.from(seenBlds) : (prev?.buildingsSeen ?? []),
            capitalPos: capPos ?? prev?.capitalPos ?? null,
            source: '視界',
          };
        }
      }
    }
  }

  private checkWarConditionMet(nation: NationState, wc: WarCondition): boolean {
    const mySoldiers = this.citizens.filter(
      (c) => c.nationId === nation.id && c.job === 'soldier'
    ).length;
    const food = nation.resources?.food ?? 0;
    const intel = nation.aiIntel?.[wc.target];
    const knownEnemySoldiers = intel ? intel.soldiersSeen : 0;
    return mySoldiers >= wc.myTroopsMin && knownEnemySoldiers <= wc.enemyTroopsMax && food >= wc.foodMin;
  }

  private dispatchScoutForNation(nation: NationState, targetNationId: number): boolean {
    if (!this.map) return false;
    const scout = this.citizens.find(
      (c) =>
        c.nationId === nation.id &&
        (c.job === 'unemployed' || (c.job === 'soldier' && !c.isDeployed)) &&
        !c.isScouting
    );
    const tCap = this.buildings.find((b) => b.nationId === targetNationId && b.type === 'capital');
    if (!scout || !tCap) return false;
    scout.isScouting = true;
    scout.scoutTargetNationId = targetNationId;
    scout.scoutTimerHours = GAME_CONFIG.ai.scoutDurationHours;
    scout.status = '偵察中';
    scout.destination = `${this.nationNameById(targetNationId)}へ偵察`;
    scout.isSleepingInside = false;
    scout.isSleepingOutside = false;
    scout.rig.root.visible = true;
    this.clearCitizenRoute(scout);
    nation.lastActionText = `${this.nationNameById(targetNationId)}を偵察`;
    return true;
  }

  private stepScouts(dtSim: number, dtHours: number): void {
    for (const c of this.citizens) {
      if (!c.isScouting) continue;
      if (c.scoutTargetNationId === null) {
        c.isScouting = false;
        continue;
      }
      const tCap = this.buildings.find(
        (b) => b.nationId === c.scoutTargetNationId && b.type === 'capital'
      );
      if (!tCap) {
        c.isScouting = false;
        c.scoutTargetNationId = null;
        continue;
      }
      const tc = this.getBuildingWorldCenter(tCap);
      const dist = Math.hypot(tc.wx - c.rig.root.position.x, tc.wz - c.rig.root.position.z);
      c.scoutTimerHours -= dtHours;
      c.status = '偵察中';
      c.destination = `${this.nationNameById(c.scoutTargetNationId)}（偵察）`;
      if (dist <= GAME_CONFIG.ai.intelVisionRadius * 0.9 || c.scoutTimerHours <= 0) {
        this.refreshIntelForPair(c.nationId, c.scoutTargetNationId, '偵察');
        // 偵察時は周囲の伏兵を発見する
        let foundAmbush = false;
        for (const sq of this.squads) {
          if (sq.nationId === c.scoutTargetNationId && sq.concealed) {
            sq.concealed = false;
            foundAmbush = true;
            this.addChronicle(
              '偵察',
              `${this.nationNameById(c.nationId)}の斥候が${this.nationNameById(sq.nationId)}の伏兵を発見！`,
              '#38bdf8'
            );
          }
        }
        if (foundAmbush || c.nationId === 0) {
          gameAudio.play(
            'mil_scout_ambush',
            foundAmbush ? 'GameEngine.stepScouts（伏兵発見）' : 'GameEngine.stepScouts（偵察完了）',
            { isOffscreen: this.isWorldPosOffscreen(c.rig.root.position.x, c.rig.root.position.z) }
          );
        }
        const obs = this.nations.find((n) => n.id === c.nationId);
        if (obs) {
          this.recordNationEvent(obs, `${this.nationNameById(c.scoutTargetNationId)}の偵察が完了`);
        }
        c.isScouting = false;
        c.scoutTargetNationId = null;
        c.status = c.job === 'soldier' ? '警戒中' : '自由時間';
        this.clearCitizenRoute(c);
      } else {
        this.moveActorAlongRoute(
          c,
          tc.wx,
          tc.wz,
          GAME_CONFIG.citizens.soldierMoveSpeed * 1.1,
          dtSim,
          dtHours
        );
        c.phase += dtSim * 9.5;
        c.rig.updateMotion(dtSim, 'walk', c.phase);
      }
    }
  }

  // === 仕様書9：定期計画（3日ごと・5〜10行動・54〜66時間・思考欄・トークン記録） ===

  private normalizeCommanderPlanHours(
    nation: NationState,
    rawItems: CommanderActionItem[]
  ): { actions: CommanderActionItem[]; deferred: CommanderActionItem[]; totalHours: number } {
    const actions = rawItems.slice(0, GAME_CONFIG.ai.planMaxActions);
    const deferred: CommanderActionItem[] = [];
    const totalOf = (list: CommanderActionItem[]) =>
      list.reduce((acc, a) => acc + a.estimatedHours, 0);

    // 66時間を超えたら超過分を次回に回す
    while (actions.length > GAME_CONFIG.ai.planMinActions && totalOf(actions) > GAME_CONFIG.ai.planTargetHoursMax) {
      const pop = actions.pop();
      if (pop) deferred.unshift(pop);
    }

    // 54時間未満なら内政行動で補う
    const fillers: Array<{ type: CommanderActionType; params: CommanderActionItem['params'] }> = [
      { type: 'build', params: { building: '農場' } },
      { type: 'train_soldier', params: { weapon: '剣' } },
      { type: 'assign_job', params: { job: '農夫' } },
      { type: 'border_patrol', params: {} },
      { type: 'build_road', params: {} },
      { type: 'invite_immigrant', params: {} },
    ];
    let fi = 0;
    while (
      (actions.length < GAME_CONFIG.ai.planMinActions || totalOf(actions) < GAME_CONFIG.ai.planTargetHoursMin) &&
      actions.length < GAME_CONFIG.ai.planMaxActions &&
      fi < 12
    ) {
      const f = fillers[fi % fillers.length];
      fi++;
      const item: CommanderActionItem = {
        id: `pad_${nation.id}_${this.aiCallSeq}_${fi}`,
        type: f.type,
        params: { ...f.params },
        estimatedHours: estimateActionHours(f.type, f.params.building),
        stalledHours: 0,
      };
      item.label = formatActionLabel(item, this.nationNameById);
      actions.push(item);
    }

    return { actions, deferred, totalHours: totalOf(actions) };
  }

  private buildFallbackCommanderPlan(nation: NationState, dayIndex: number): AiNationPlan {
    const trait: CommanderTrait = nation.commanderTrait ?? '知将';
    const mod = TRAIT_MODIFIERS[trait];
    const res = nation.resources ?? GAME_CONFIG.economy.initialResources;
    const pop = this.citizens.filter((c) => c.nationId === nation.id).length;
    const soldiers = this.citizens.filter((c) => c.nationId === nation.id && c.job === 'soldier').length;
    const myBlds = this.buildings.filter((b) => b.nationId === nation.id);
    const countOf = (t: BuildingType) => myBlds.filter((b) => b.type === t).length;
    const otherAlive = this.nations.filter((o) => o.id !== nation.id && !o.defeated);
    const target = otherAlive[0];

    const list: CommanderActionItem[] = [];
    const push = (type: CommanderActionType, params: CommanderActionItem['params'] = {}) => {
      const item: CommanderActionItem = {
        id: `fb_${nation.id}_${list.length}_${this.aiCallSeq}`,
        type,
        params,
        estimatedHours: estimateActionHours(type, params.building),
        stalledHours: 0,
      };
      item.label = formatActionLabel(item, this.nationNameById);
      list.push(item);
    };

    if (res.food < 60) push('build', { building: '農場' });
    if (res.wood < 45 && countOf('lumber') < 2) push('build', { building: '伐採所' });
    if (pop >= this.getNationHousingCap(nation.id)) push('build', { building: '民家' });
    if (countOf('warehouse') < 1) push('build', { building: '倉庫' });
    if (countOf('barracks') < 1) push('build', { building: '兵舎' });
    if (trait === '猛将') {
      push('train_soldier', { weapon: '剣' });
      push('train_soldier', { weapon: '槍' });
      if (target) push('border_patrol', { target: target.id });
    } else if (trait === '謀将') {
      if (target) push('scout', { target: target.id });
      push('train_soldier', { weapon: '弓' });
      push('form_squad', { squadId: 'A', formation: 'crane' });
    } else if (trait === '守将') {
      push('build', { building: '農場' });
      push('assign_job', { job: '農夫' });
      push('train_soldier', { weapon: '槍' });
    } else {
      if (target) push('scout', { target: target.id });
      push('build_road', { target: target?.id });
      push('train_soldier', { weapon: '剣' });
    }
    push('invite_immigrant');
    if (dayIndex >= GAME_CONFIG.ai.peaceDays && target && soldiers >= 4 && !hasTrucePair(this.truces, nation.id, target.id, this.totalGameHours)) {
      push('build_bridge', { target: target.id });
    }

    const norm = this.normalizeCommanderPlanHours(nation, list);
    const warConditions: WarCondition[] = target
      ? [
          {
            target: target.id,
            myTroopsMin: trait === '猛将' ? 5 : trait === '守将' ? 9 : 7,
            enemyTroopsMax: trait === '猛将' ? 8 : 6,
            foodMin: 60,
          },
        ]
      : [];
    const thought = `${mod.quote}。現在は兵${soldiers}・食糧${Math.floor(res.food)}の態勢ゆえ、内政基盤と備えを整えて次の好機を待つ。`;

    nation.aiCommanderActions = norm.actions;
    nation.aiDeferredActions = norm.deferred;
    nation.aiWarConditions = warConditions.map((wc) => ({
      ...wc,
      met: this.checkWarConditionMet(nation, wc),
    }));
    nation.aiThought = thought;
    nation.aiStrategySummary = thought;
    nation.aiReason = '通信失敗時の予備計画（既存命令を維持しつつ内政補完）';

    const labels = norm.actions.map((a) => `${a.label ?? a.type}（約${a.estimatedHours}h）`);
    return {
      nationId: nation.id,
      nationName: nation.name,
      personality: nation.personality ?? '内政重視',
      commanderName: nation.commanderName,
      commanderTrait: trait,
      thought,
      strategySummary: thought,
      plannedAction: 'idle',
      plannedActionLabel: labels[0] ?? '待機',
      actionQueueLabels: labels,
      estimatedTotalHours: norm.totalHours,
      warConditions: nation.aiWarConditions,
      invasionTargetNationId: target?.id ?? null,
      reason: nation.aiReason,
    };
  }

  private async requestAiStrategicPlan(
    reason: AiCallReason,
    detailText: string,
    dayIndex: number
  ): Promise<void> {
    if (!GAME_CONFIG.ai.apiEnabled) return;
    if (this.aiCallInFlight) return;
    const livingEnemies = this.nations.filter((n) => !n.isPlayer && !n.defeated);
    if (livingEnemies.length === 0) return;

    this.aiCallInFlight = true;
    this.lastAiPlayerSoldiersSnapshot = this.getPlayerSoldiersCount();
    const inGameDateText = this.getInGameDateText();
    this.lastAiPlanDay = dayIndex;
    this.snapshotDirty = true;

    const cal = this.getCalendar();
    const payload = {
      currentTime: { year: cal.year, month: cal.month, day: cal.day, hour: cal.hour, dayIndex },
      peaceDaysRemaining: Math.max(0, GAME_CONFIG.ai.peaceDays - dayIndex),
      reason,
      detailText,
      actionEstimatedHours: COMMANDER_ACTION_HOURS,
      targetTotalHours: { min: GAME_CONFIG.ai.planTargetHoursMin, max: GAME_CONFIG.ai.planTargetHoursMax },
      nations: livingEnemies.map((n) => {
        const myBlds = this.buildings.filter((b) => b.nationId === n.id);
        const territory = this.map ? this.map.tiles.reduce((acc, t) => acc + (t.nationId === n.id ? 1 : 0), 0) : 0;
        const availableSites = this.map
          ? listCandidateBuildSites(this.map, n.capitalCenterX, n.capitalCenterZ)
          : [];
        const currentOrders = this.squads
          .filter((s) => s.nationId === n.id)
          .map((s) => ({
            id: s.id,
            size: s.memberIds.length,
            order: s.order,
            target: s.targetLabel,
            formation: FORMATION_TYPE_TO_JP[s.formation],
          }));
        const intelList = Object.values(n.aiIntel ?? {}).map((inf) => ({
          targetId: inf.targetNationId,
          targetName: this.nationNameById(inf.targetNationId),
          lastSeenDateText: inf.lastSeenDateText,
          hoursAgo: Math.max(0, Math.round(this.totalGameHours - inf.lastSeenHours)),
          soldiersSeen: inf.soldiersSeen,
          buildingsSeen: inf.buildingsSeen,
          source: inf.source,
        }));
        const warConds = (n.aiWarConditions ?? []).map((wc) => ({
          ...wc,
          met: this.checkWarConditionMet(n, wc),
        }));
        const activeWarsWith = this.wars
          .filter((w) => w.nationA === n.id || w.nationB === n.id)
          .map((w) => this.nationNameById(getWarEnemyId(w, n.id)));
        const trucesWith = this.truces
          .filter((t) => t.untilHours > this.totalGameHours && (t.nationA === n.id || t.nationB === n.id))
          .map((t) => ({
            target: this.nationNameById(t.nationA === n.id ? t.nationB : t.nationA),
            remainingDays: Math.ceil((t.untilHours - this.totalGameHours) / 24),
          }));

        return {
          id: n.id,
          name: n.name,
          commanderName: n.commanderName ?? COMMANDER_NAMES[n.id],
          commanderTrait: n.commanderTrait ?? '知将',
          resources: {
            gold: Math.floor(n.resources?.gold ?? 0),
            food: Math.floor(n.resources?.food ?? 0),
            wood: Math.floor(n.resources?.wood ?? 0),
            stone: Math.floor(n.resources?.stone ?? 0),
          },
          population: this.citizens.filter((c) => c.nationId === n.id).length,
          housingCap: this.getNationHousingCap(n.id),
          soldiers: this.citizens.filter((c) => c.nationId === n.id && c.job === 'soldier').length,
          territorySize: territory,
          buildings: myBlds.map((b) => GAME_CONFIG.buildings[b.type].shortName),
          availableSites,
          currentOrders,
          warConditions: warConds,
          activeWarsWith,
          trucesWith,
          intel: intelList,
          recentEvents: (n.aiRecentEvents ?? []).slice(0, GAME_CONFIG.ai.recentEventsPerNation),
          deferredActions: (n.aiDeferredActions ?? []).map((a) => a.label ?? a.type),
        };
      }),
    };

    try {
      const resp = await fetch('/api/ai/plan', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const json = (await resp.json().catch(() => null)) as {
        ok?: boolean;
        model?: string;
        nations?: unknown;
        rawPlans?: unknown;
        tokenUsage?: TokenUsageStats;
        error?: string;
      } | null;

      const list = Array.isArray(json?.nations)
        ? json!.nations
        : Array.isArray(json?.rawPlans)
          ? json!.rawPlans
          : null;

      if (!resp.ok || !json?.ok || !list) {
        const errMsg = this.sanitizeClientText(
          json?.error ?? `サーバー応答エラー（HTTP ${resp.status}）`,
          200
        );
        // 仕様書9：API失敗時は既存の計画・命令を維持（まだ計画がない国だけ予備ルール生成）
        const keptPlans: AiNationPlan[] = livingEnemies.map((n) => {
          if (n.aiCommanderActions && n.aiCommanderActions.length > 0) {
            return {
              nationId: n.id,
              nationName: n.name,
              personality: n.personality ?? '内政重視',
              commanderName: n.commanderName,
              commanderTrait: n.commanderTrait,
              thought: n.aiThought ?? '前回の計画を継続中。',
              strategySummary: n.aiStrategySummary ?? '前回の計画を継続中。',
              plannedAction: 'idle',
              plannedActionLabel: n.aiCommanderActions[0].label ?? n.aiCommanderActions[0].type,
              actionQueueLabels: n.aiCommanderActions.map((a) => `${a.label ?? a.type}（約${a.estimatedHours}h）`),
              estimatedTotalHours: n.aiCommanderActions.reduce((acc, a) => acc + a.estimatedHours, 0),
              warConditions: n.aiWarConditions,
              invasionTargetNationId: null,
              reason: 'API失敗のため既存の計画を継続しました。',
            };
          }
          return this.buildFallbackCommanderPlan(n, dayIndex);
        });
        this.pushAiHistoryEntry({
          kind: 'regular',
          realTimestampMs: Date.now(),
          inGameDateText,
          dayIndex,
          reason,
          detailText,
          status: 'failed',
          usedFallback: true,
          modelName: json?.model ?? GAME_CONFIG.ai.model,
          errorMessage: errMsg,
          invalidCount: 0,
          tokenUsage: json?.tokenUsage,
          plans: keptPlans,
        });
        return;
      }

      const aliveIds = new Set(this.nations.filter((n) => !n.defeated).map((n) => n.id));
      const rawByNation = new Map<number, Record<string, unknown>>();
      let invalidCount = 0;

      for (const item of list) {
        if (!item || typeof item !== 'object') {
          invalidCount++;
          continue;
        }
        const rec = item as Record<string, unknown>;
        const nid =
          typeof rec.id === 'number' && Number.isInteger(rec.id)
            ? rec.id
            : typeof rec.nationId === 'number' && Number.isInteger(rec.nationId)
              ? rec.nationId
              : -1;
        if (!livingEnemies.some((n) => n.id === nid) || rawByNation.has(nid)) {
          invalidCount++;
          continue;
        }
        rawByNation.set(nid, rec);
      }

      const finalPlans: AiNationPlan[] = [];
      for (const nation of livingEnemies) {
        const raw = rawByNation.get(nation.id);
        if (!raw) {
          invalidCount++;
          finalPlans.push(this.buildFallbackCommanderPlan(nation, dayIndex));
          continue;
        }
        const notes: string[] = [];
        const thought =
          this.sanitizeClientText(raw.thought, 260) ||
          nation.aiThought ||
          `${TRAIT_MODIFIERS[nation.commanderTrait ?? '知将'].quote}。`;

        // warConditions 検証（不正項目だけ破棄）
        const nextWarConds: WarCondition[] = [];
        if (Array.isArray(raw.warConditions)) {
          for (const wcRaw of raw.warConditions) {
            if (!wcRaw || typeof wcRaw !== 'object') {
              invalidCount++;
              continue;
            }
            const wr = wcRaw as Record<string, unknown>;
            const tgt = typeof wr.target === 'number' ? Math.floor(wr.target) : -1;
            if (!aliveIds.has(tgt) || tgt === nation.id) {
              invalidCount++;
              notes.push('不正な開戦条件を除外');
              continue;
            }
            const wc: WarCondition = {
              target: tgt,
              myTroopsMin: Math.max(3, Math.min(30, Math.floor(Number(wr.myTroopsMin) || 6))),
              enemyTroopsMax: Math.max(0, Math.min(40, Math.floor(Number(wr.enemyTroopsMax) || 8))),
              foodMin: Math.max(0, Math.min(300, Math.floor(Number(wr.foodMin) || 50))),
            };
            wc.met = this.checkWarConditionMet(nation, wc);
            nextWarConds.push(wc);
          }
        }

        // actions 検証（不正な1項目だけ無効化して残りを活かす）
        const parsedActions: CommanderActionItem[] = [];
        if (Array.isArray(raw.actions)) {
          for (let ai = 0; ai < raw.actions.length; ai++) {
            const actRaw = raw.actions[ai];
            if (!actRaw || typeof actRaw !== 'object') {
              invalidCount++;
              notes.push('不正な行動を除外');
              continue;
            }
            const ar = actRaw as Record<string, unknown>;
            if (!isActionType(ar.type)) {
              invalidCount++;
              notes.push(`未知の行動(${String(ar.type)})を除外`);
              continue;
            }
            const pRaw = (ar.params && typeof ar.params === 'object'
              ? ar.params
              : {}) as Record<string, unknown>;
            const tgtId =
              typeof pRaw.target === 'number' && Number.isInteger(pRaw.target) && aliveIds.has(pRaw.target) && pRaw.target !== nation.id
                ? pRaw.target
                : undefined;

            // 開始3日間の declare_war は無効化
            if (ar.type === 'declare_war' && dayIndex < GAME_CONFIG.ai.peaceDays) {
              invalidCount++;
              notes.push('平和期間中の開戦布告を除外');
              continue;
            }
            if (
              ar.type === 'declare_war' &&
              tgtId !== undefined &&
              hasTrucePair(this.truces, nation.id, tgtId, this.totalGameHours)
            ) {
              invalidCount++;
              notes.push('停戦中の開戦布告を除外');
              continue;
            }

            const tribRes =
              typeof pRaw.tributeResource === 'string' && RESOURCE_JP_MAP[pRaw.tributeResource]
                ? RESOURCE_JP_MAP[pRaw.tributeResource]
                : null;
            const formType =
              typeof pRaw.formation === 'string' && FORMATION_JP_TO_TYPE[pRaw.formation]
                ? FORMATION_JP_TO_TYPE[pRaw.formation]
                : undefined;
            const item: CommanderActionItem = {
              id: `ai_${nation.id}_${this.aiCallSeq}_${ai}`,
              type: ar.type,
              params: {
                building: typeof pRaw.building === 'string' ? pRaw.building : undefined,
                site: typeof pRaw.site === 'string' ? pRaw.site : undefined,
                job: typeof pRaw.job === 'string' ? pRaw.job : undefined,
                weapon: typeof pRaw.weapon === 'string' ? pRaw.weapon : undefined,
                target: tgtId,
                squadId: typeof pRaw.squadId === 'string' ? normalizeSquadId(pRaw.squadId, 0) : undefined,
                formation: formType,
                truceDays: pRaw.truceDays !== undefined ? clampTruceDays(pRaw.truceDays) : undefined,
                tributeResource: tribRes,
                tributeAmount: typeof pRaw.tributeAmount === 'number' ? Math.max(0, Math.min(200, Math.floor(pRaw.tributeAmount))) : undefined,
              },
              estimatedHours: estimateActionHours(
                ar.type,
                typeof pRaw.building === 'string' ? pRaw.building : undefined
              ),
              stalledHours: 0,
            };
            item.label = formatActionLabel(item, this.nationNameById);
            parsedActions.push(item);
          }
        }

        const norm = this.normalizeCommanderPlanHours(nation, parsedActions);
        nation.aiThought = thought;
        nation.aiStrategySummary = thought;
        nation.aiWarConditions = nextWarConds;
        nation.aiCommanderActions = norm.actions;
        nation.aiDeferredActions = norm.deferred;
        nation.aiReason = `予想合計時間 ${norm.totalHours}h（${norm.actions.length}行動）`;

        const labels = norm.actions.map((a) => `${a.label ?? a.type}（約${a.estimatedHours}h）`);
        finalPlans.push({
          nationId: nation.id,
          nationName: nation.name,
          personality: nation.personality ?? '内政重視',
          commanderName: nation.commanderName,
          commanderTrait: nation.commanderTrait,
          thought,
          strategySummary: thought,
          plannedAction: 'idle',
          plannedActionLabel: labels[0] ?? '待機',
          actionQueueLabels: labels,
          estimatedTotalHours: norm.totalHours,
          warConditions: nextWarConds,
          invasionTargetNationId: nextWarConds[0]?.target ?? null,
          reason: nation.aiReason,
          validationNote: notes.length > 0 ? notes.join('／') : undefined,
        });
      }

      const status: AiCallResultStatus = invalidCount > 0 ? 'partial' : 'success';
      this.pushAiHistoryEntry({
        kind: 'regular',
        realTimestampMs: Date.now(),
        inGameDateText,
        dayIndex,
        reason,
        detailText,
        status,
        usedFallback: false,
        modelName: json.model ?? GAME_CONFIG.ai.model,
        invalidCount,
        tokenUsage: json.tokenUsage,
        plans: finalPlans,
      });
    } catch (err) {
      const errMsg = this.sanitizeClientText(
        err instanceof Error ? err.message : '通信に失敗したため既存計画を維持しました。',
        200
      );
      const keptPlans: AiNationPlan[] = livingEnemies.map((n) => {
        if (n.aiCommanderActions && n.aiCommanderActions.length > 0) {
          return {
            nationId: n.id,
            nationName: n.name,
            personality: n.personality ?? '内政重視',
            commanderName: n.commanderName,
            commanderTrait: n.commanderTrait,
            thought: n.aiThought ?? '既存計画を維持中。',
            strategySummary: n.aiStrategySummary ?? '既存計画を維持中。',
            plannedAction: 'idle',
            plannedActionLabel: n.aiCommanderActions[0].label ?? n.aiCommanderActions[0].type,
            actionQueueLabels: n.aiCommanderActions.map((a) => `${a.label ?? a.type}（約${a.estimatedHours}h）`),
            estimatedTotalHours: n.aiCommanderActions.reduce((acc, a) => acc + a.estimatedHours, 0),
            warConditions: n.aiWarConditions,
            invasionTargetNationId: null,
            reason: '通信失敗のため既存の計画を継続しました。',
          };
        }
        return this.buildFallbackCommanderPlan(n, dayIndex);
      });
      this.pushAiHistoryEntry({
        kind: 'regular',
        realTimestampMs: Date.now(),
        inGameDateText,
        dayIndex,
        reason,
        detailText,
        status: 'failed',
        usedFallback: true,
        modelName: GAME_CONFIG.ai.model,
        errorMessage: errMsg,
        invalidCount: 0,
        plans: keptPlans,
      });
    } finally {
      this.aiCallInFlight = false;
      this.snapshotDirty = true;
    }
  }

  // === 仕様書9：戦争更新（全戦争バッチ・60秒制限・非停止） ===

  private async maybeRequestWarUpdate(): Promise<void> {
    if (!GAME_CONFIG.ai.apiEnabled) return;
    if (this.warUpdateInFlight || this.wars.length === 0) return;
    // 定期24時間経過チェック
    for (const w of this.wars) {
      if (this.totalGameHours - w.lastUpdateHours >= GAME_CONFIG.ai.warUpdatePeriodicHours) {
        w.lastUpdateHours = this.totalGameHours;
        this.queueWarUpdateEvent(
          `${this.nationNameById(w.nationA)} vs ${this.nationNameById(w.nationB)} 戦時24時間経過`
        );
      }
    }
    if (this.pendingWarEvents.length === 0) return;
    const nowMs = Date.now();
    if (nowMs - this.lastWarUpdateRealMs < GAME_CONFIG.ai.warUpdateCooldownMs) return;

    const activeEnemyIds = new Set<number>();
    for (const w of this.wars) {
      if (w.nationA !== 0) activeEnemyIds.add(w.nationA);
      if (w.nationB !== 0) activeEnemyIds.add(w.nationB);
    }
    const enemyNations = this.nations.filter((n) => activeEnemyIds.has(n.id) && !n.defeated);
    if (enemyNations.length === 0) {
      this.pendingWarEvents = [];
      return;
    }

    const triggers = this.pendingWarEvents.splice(0, 8);
    this.warUpdateInFlight = true;
    this.lastWarUpdateRealMs = nowMs;
    const inGameDateText = this.getInGameDateText();
    const dayIndex = Math.floor(this.totalGameHours / 24);
    this.snapshotDirty = true;

    const payload = {
      currentTime: inGameDateText,
      triggers,
      wars: this.wars.map((w) => ({
        nationA: this.nationNameById(w.nationA),
        nationB: this.nationNameById(w.nationB),
        durationHours: Math.round(this.totalGameHours - w.startedAtHours),
        battlesCount: w.battlesCount,
        buildingsDestroyed: w.buildingsDestroyed,
        plunderedTotal: w.plunderedTotal,
      })),
      nations: enemyNations.map((n) => {
        const myWars = this.wars.filter((w) => w.nationA === n.id || w.nationB === n.id);
        const enemyIds = myWars.map((w) => getWarEnemyId(w, n.id));
        const proposals = this.peaceProposals.filter((p) => p.toNationId === n.id);
        return {
          id: n.id,
          name: n.name,
          commanderName: n.commanderName,
          commanderTrait: n.commanderTrait,
          soldiers: this.citizens.filter((c) => c.nationId === n.id && c.job === 'soldier').length,
          food: Math.floor(n.resources?.food ?? 0),
          wood: Math.floor(n.resources?.wood ?? 0),
          gold: Math.floor(n.resources?.gold ?? 0),
          enemies: enemyIds.map((eid) => ({
            id: eid,
            name: this.nationNameById(eid),
            knownIntel: n.aiIntel?.[eid] ?? null,
            enemyBuildings: this.buildings
              .filter((b) => b.nationId === eid)
              .slice(0, 5)
              .map((b) => GAME_CONFIG.buildings[b.type].shortName),
          })),
          currentSquads: this.squads
            .filter((s) => s.nationId === n.id)
            .map((s) => ({
              id: s.id,
              size: s.memberIds.length,
              order: s.order,
              target: s.targetLabel,
              formation: FORMATION_TYPE_TO_JP[s.formation],
              retreatAt: s.retreatAt,
            })),
          incomingPeaceProposals: proposals.map((p) => ({
            from: this.nationNameById(p.fromNationId),
            terms: p.terms,
          })),
          recentEvents: (n.aiRecentEvents ?? []).slice(0, 5),
        };
      }),
    };

    try {
      const resp = await fetch('/api/ai/war', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const json = (await resp.json().catch(() => null)) as {
        ok?: boolean;
        model?: string;
        nations?: unknown;
        tokenUsage?: TokenUsageStats;
        error?: string;
      } | null;

      if (!resp.ok || !json?.ok || !Array.isArray(json.nations)) {
        const fbPlans = enemyNations.map((n) => this.applyWarFallbackOrders(n));
        this.pushAiHistoryEntry({
          kind: 'war',
          realTimestampMs: Date.now(),
          inGameDateText,
          dayIndex,
          reason: '戦争更新',
          detailText: triggers.join('／'),
          status: 'failed',
          usedFallback: true,
          modelName: json?.model ?? GAME_CONFIG.ai.model,
          errorMessage: this.sanitizeClientText(json?.error ?? `HTTP ${resp.status}`, 200),
          invalidCount: 0,
          tokenUsage: json?.tokenUsage,
          plans: fbPlans,
        });
        return;
      }

      let invalidCount = 0;
      const plans: AiNationPlan[] = [];
      for (const nation of enemyNations) {
        const raw = (json.nations as Array<Record<string, unknown>>).find(
          (r) => r && Number(r.id) === nation.id
        );
        if (!raw) {
          invalidCount++;
          plans.push(this.applyWarFallbackOrders(nation));
          continue;
        }
        const thought = this.sanitizeClientText(raw.thought, 260) || nation.aiThought || '戦況を注視する。';
        nation.aiThought = thought;
        const squadOrdersSummary: NonNullable<AiNationPlan['squadOrders']> = [];
        const myWars = this.wars.filter((w) => w.nationA === nation.id || w.nationB === nation.id);
        const defaultEnemyId = myWars[0] ? getWarEnemyId(myWars[0], nation.id) : 0;

        if (Array.isArray(raw.squads)) {
          const allSoldiers = this.citizens.filter((c) => c.nationId === nation.id && c.job === 'soldier');
          let poolIdx = 0;
          const cap = Math.min(GAME_CONFIG.ai.squadMaxCount, raw.squads.length);
          for (let si = 0; si < cap; si++) {
            const sr = raw.squads[si] as Record<string, unknown>;
            if (!sr || !isOrderType(sr.order)) {
              invalidCount++;
              continue;
            }
            const sqId = normalizeSquadId(sr.id, si);
            const remaining = allSoldiers.length - poolIdx;
            if (remaining <= 0) break;
            const reqSize = Math.floor(Number(sr.size) || GAME_CONFIG.ai.squadMinSize);
            const minSz = allSoldiers.length < GAME_CONFIG.ai.squadMinSize ? remaining : GAME_CONFIG.ai.squadMinSize;
            const actualSize = Math.max(minSz, Math.min(remaining, reqSize));
            const members = allSoldiers.slice(poolIdx, poolIdx + actualSize);
            poolIdx += actualSize;

            const tgtEnemyId =
              typeof sr.targetNationId === 'number' && !Number.isNaN(sr.targetNationId)
                ? sr.targetNationId
                : defaultEnemyId;
            const targetBld = this.pickTargetBuildingForOrder(tgtEnemyId, sr.order, typeof sr.target === 'string' ? sr.target : undefined);
            const targetPos = targetBld
              ? this.getBuildingApproachTarget(targetBld)
              : { wx: 0, wz: 0 };
            const formation =
              typeof sr.formation === 'string' && FORMATION_JP_TO_TYPE[sr.formation]
                ? FORMATION_JP_TO_TYPE[sr.formation]
                : TRAIT_MODIFIERS[nation.commanderTrait ?? '知将'].defaultFormation;
            const retreatAt = clampRetreatAt(sr.retreatAt, TRAIT_MODIFIERS[nation.commanderTrait ?? '知将'].defaultRetreatAt);
            const until: SquadUntilCondition = isUntilCondition(sr.until) ? sr.until : 'なし';
            const thenOrder: SquadOrderType = isOrderType(sr.then) ? sr.then : 'retreat';

            this.upsertAiSquad(nation.id, sqId, members, {
              order: sr.order,
              targetType: targetBld ? 'building' : 'point',
              targetId: targetBld?.id ?? null,
              targetLabel: targetBld
                ? `${this.nationNameById(targetBld.nationId)}の${GAME_CONFIG.buildings[targetBld.type].name}`
                : '戦線',
              targetWx: targetPos.wx,
              targetWz: targetPos.wz,
              formation,
              retreatAt,
              until,
              thenOrder,
            });
            for (const m of members) {
              m.isDeployed = !['defend', 'wait', 'retreat'].includes(sr.order);
            }
            squadOrdersSummary.push({
              squadId: sqId,
              size: members.length,
              order: sr.order,
              targetLabel: targetBld ? GAME_CONFIG.buildings[targetBld.type].name : '戦線',
              formation: FORMATION_TYPE_TO_JP[formation],
              retreatAt,
              until,
              thenOrder,
            });
          }
        }

        let peaceDecision: string | null = null;
        if (raw.peace && typeof raw.peace === 'object') {
          const pr = raw.peace as Record<string, unknown>;
          const action = String(pr.action ?? 'none');
          const tgtId = typeof pr.target === 'number' ? pr.target : defaultEnemyId;
          const incoming = this.peaceProposals.find(
            (p) => p.toNationId === nation.id && p.fromNationId === tgtId
          );
          if (action === 'accept' && incoming) {
            this.acceptPeaceProposal(incoming.id);
            peaceDecision = '講和を受諾';
          } else if (action === 'reject' && incoming) {
            this.rejectPeaceProposal(incoming.id);
            peaceDecision = '講和を拒絶';
          } else if (action === 'propose' && findActiveWar(this.wars, nation.id, tgtId)) {
            const tDays = clampTruceDays(pr.truceDays);
            const tRes =
              typeof pr.tributeResource === 'string' && RESOURCE_JP_MAP[pr.tributeResource]
                ? RESOURCE_JP_MAP[pr.tributeResource]
                : null;
            const tAmt = Math.max(0, Math.min(150, Math.floor(Number(pr.tributeAmount) || 0)));
            this.proposePeace(nation.id, tgtId, { truceDays: tDays, tributeResource: tRes, tributeAmount: tAmt }, this.sanitizeClientText(pr.message, 100));
            peaceDecision = `講和を提案（停戦${tDays}日）`;
          }
        }

        plans.push({
          nationId: nation.id,
          nationName: nation.name,
          personality: nation.personality ?? '内政重視',
          commanderName: nation.commanderName,
          commanderTrait: nation.commanderTrait,
          thought,
          strategySummary: thought,
          plannedAction: 'idle',
          plannedActionLabel: squadOrdersSummary[0]
            ? `部隊${squadOrdersSummary[0].squadId}: ${SQUAD_ORDER_LABELS[squadOrdersSummary[0].order]}`
            : '維持',
          squadOrders: squadOrdersSummary,
          peaceDecision,
          invasionTargetNationId: defaultEnemyId,
          reason: triggers.join('／'),
        });
      }

      this.pushAiHistoryEntry({
        kind: 'war',
        realTimestampMs: Date.now(),
        inGameDateText,
        dayIndex,
        reason: '戦争更新',
        detailText: triggers.join('／'),
        status: invalidCount > 0 ? 'partial' : 'success',
        usedFallback: false,
        modelName: json.model ?? GAME_CONFIG.ai.model,
        invalidCount,
        tokenUsage: json.tokenUsage,
        plans,
      });
    } catch (err) {
      const fbPlans = enemyNations.map((n) => this.applyWarFallbackOrders(n));
      this.pushAiHistoryEntry({
        kind: 'war',
        realTimestampMs: Date.now(),
        inGameDateText,
        dayIndex,
        reason: '戦争更新',
        detailText: triggers.join('／'),
        status: 'failed',
        usedFallback: true,
        modelName: GAME_CONFIG.ai.model,
        errorMessage: this.sanitizeClientText(err instanceof Error ? err.message : '通信エラー', 180),
        invalidCount: 0,
        plans: fbPlans,
      });
    } finally {
      this.warUpdateInFlight = false;
      this.snapshotDirty = true;
    }
  }

  private applyWarFallbackOrders(nation: NationState): AiNationPlan {
    const existing = this.squads.filter((s) => s.nationId === nation.id);
    if (existing.length > 0) {
      return {
        nationId: nation.id,
        nationName: nation.name,
        personality: nation.personality ?? '内政重視',
        commanderName: nation.commanderName,
        commanderTrait: nation.commanderTrait,
        thought: nation.aiThought ?? '既存の部隊命令を継続する。',
        strategySummary: '既存の部隊命令を継続する。',
        plannedAction: 'idle',
        plannedActionLabel: `部隊${existing[0].id}: ${SQUAD_ORDER_LABELS[existing[0].order]}`,
        squadOrders: existing.map((s) => ({
          squadId: s.id,
          size: s.memberIds.length,
          order: s.order,
          targetLabel: s.targetLabel,
          formation: FORMATION_TYPE_TO_JP[s.formation],
          retreatAt: s.retreatAt,
          until: s.until,
          thenOrder: s.thenOrder,
        })),
        invasionTargetNationId: null,
        reason: '戦争更新失敗のため既存命令を継続',
      };
    }
    // 仕様書9：命令がない場合は、守備側→防衛、攻撃側→兵半分以下なら撤退・それ以外は侵攻
    const soldiers = this.citizens.filter((c) => c.nationId === nation.id && c.job === 'soldier');
    const isAttacker = Boolean(nation.invasionActive);
    const order: SquadOrderType = !isAttacker ? 'defend' : soldiers.length <= 2 ? 'retreat' : 'advance';
    const war = this.wars.find((w) => w.nationA === nation.id || w.nationB === nation.id);
    const enemyId = war ? getWarEnemyId(war, nation.id) : 0;
    const tgtBld = isAttacker ? this.pickTargetBuildingForOrder(enemyId, order) : this.buildings.find((b) => b.nationId === nation.id && b.type === 'capital') ?? null;
    const pos = tgtBld ? this.getBuildingWorldCenter(tgtBld) : { wx: 0, wz: 0 };
    if (soldiers.length > 0) {
      this.upsertAiSquad(nation.id, 'A', soldiers, {
        order,
        targetType: tgtBld ? 'building' : 'point',
        targetId: tgtBld?.id ?? null,
        targetLabel: tgtBld ? GAME_CONFIG.buildings[tgtBld.type].name : '拠点',
        targetWx: pos.wx,
        targetWz: pos.wz,
        formation: TRAIT_MODIFIERS[nation.commanderTrait ?? '知将'].defaultFormation,
        retreatAt: 0.5,
        until: 'なし',
        thenOrder: 'defend',
      });
    }
    return {
      nationId: nation.id,
      nationName: nation.name,
      personality: nation.personality ?? '内政重視',
      commanderName: nation.commanderName,
      commanderTrait: nation.commanderTrait,
      thought: `命令更新に失敗したため「${SQUAD_ORDER_LABELS[order]}」の態勢を維持する。`,
      strategySummary: `${SQUAD_ORDER_LABELS[order]}を維持`,
      plannedAction: 'idle',
      plannedActionLabel: SQUAD_ORDER_LABELS[order],
      invasionTargetNationId: enemyId,
      reason: '戦争更新失敗時の安全規定',
    };
  }

  private pickTargetBuildingForOrder(
    enemyNationId: number,
    order: SquadOrderType,
    hint?: string
  ): BuildingInstance | null {
    const enemyBlds = this.buildings.filter((b) => b.nationId === enemyNationId);
    if (enemyBlds.length === 0) return null;
    if (hint) {
      const match = enemyBlds.find((b) => GAME_CONFIG.buildings[b.type].name.includes(hint) || GAME_CONFIG.buildings[b.type].shortName.includes(hint));
      if (match) return match;
    }
    if (order === 'raze') {
      return enemyBlds.find((b) => b.type === 'farm' || b.type === 'lumber' || b.type === 'quarry') ?? enemyBlds[0];
    }
    if (order === 'plunder') {
      return (
        enemyBlds
          .filter((b) => b.storedAmount > 0 || b.type === 'warehouse' || b.type === 'farm')
          .sort((a, b) => b.storedAmount - a.storedAmount)[0] ?? enemyBlds[0]
      );
    }
    return enemyBlds.find((b) => b.type === 'capital') ?? enemyBlds[0];
  }

  private upsertAiSquad(
    nationId: number,
    squadId: string,
    members: CitizenActor[],
    cfg: {
      order: SquadOrderType;
      targetType: SquadState['targetType'];
      targetId: string | null;
      targetLabel: string;
      targetWx: number;
      targetWz: number;
      formation: FormationType;
      marchStyle?: MarchStyle;
      retreatAt: number;
      until: SquadUntilCondition;
      thenOrder: SquadOrderType;
    }
  ): SquadState | null {
    if (members.length === 0) return null;
    const ids = members.map((m) => m.id);
    for (const c of this.citizens) {
      if (c.nationId === nationId && c.squadId === squadId && !ids.includes(c.id)) {
        c.squadId = null;
      }
    }
    for (const m of members) {
      if (m.squadId && m.squadId !== squadId) {
        const prev = this.squads.find((s) => s.nationId === nationId && s.id === m.squadId);
        if (prev) prev.memberIds = prev.memberIds.filter((id) => id !== m.id);
      }
      m.squadId = squadId;
    }
    const existingIdx = this.squads.findIndex((s) => s.nationId === nationId && s.id === squadId);
    const next: SquadState = {
      id: squadId,
      nationId,
      order: cfg.order,
      targetType: cfg.targetType,
      targetId: cfg.targetId,
      targetLabel: cfg.targetLabel,
      targetWx: cfg.targetWx,
      targetWz: cfg.targetWz,
      formation: cfg.formation,
      marchStyle: cfg.marchStyle ?? (cfg.order === 'defend' || cfg.order === 'intercept' ? 'defense_line' : 'vanguard_screen'),
      retreatAt: cfg.retreatAt,
      until: cfg.until,
      thenOrder: cfg.thenOrder,
      initialSize: members.length,
      memberIds: ids,
      orderStartedAtHours: this.totalGameHours,
      concealed: false,
      lastFieldEvalHours: this.totalGameHours,
      plunderCarrying: 0,
    };
    if (existingIdx >= 0) this.squads[existingIdx] = next;
    else this.squads.push(next);
    this.squads = this.squads.filter((s) => s.memberIds.length > 0);
    return next;
  }

  // === 仕様書9：ゲーム内1分ごとの現場判断（AI呼び出しなし・優先順位1→6） ===

  private stepFieldJudgment(): void {
    const capByNation = new Map<number, BuildingInstance>();
    for (const b of this.buildings) {
      if (b.type === 'capital') capByNation.set(b.nationId, b);
    }
    const dangerR = GAME_CONFIG.ai.warCapitalDangerRadius;

    for (const sq of [...this.squads]) {
      const members = sq.memberIds
        .map((id) => this.citizens.find((c) => c.id === id))
        .filter((c): c is CitizenActor => Boolean(c && c.hp > 0));
      sq.memberIds = members.map((m) => m.id);
      if (members.length === 0) {
        this.squads = this.squads.filter((x) => x !== sq);
        continue;
      }

      // 部隊の重心
      let cx = 0;
      let cz = 0;
      for (const m of members) {
        cx += m.rig.root.position.x;
        cz += m.rig.root.position.z;
      }
      cx /= members.length;
      cz /= members.length;

      const ownCap = capByNation.get(sq.nationId);
      const ownCapPos = ownCap ? this.getBuildingWorldCenter(ownCap) : null;

      // 周囲の敵・味方を数え、相手の動き（重心・弓比率・接近速度）をリアルタイム分析
      let nearbyEnemies = 0;
      let enemyInWeaponRange = false;
      let nearOwnCapEnemy = false;
      let visibleEnemies = 0;
      let bowEnemies = 0;
      let enemySumX = 0;
      let enemySumZ = 0;
      let closestThreatDist = Infinity;
      let closestThreatX = cx;
      let closestThreatZ = cz;
      for (const other of this.citizens) {
        if (other.job !== 'soldier' || other.nationId === sq.nationId || other.hp <= 0) continue;
        if (hasTrucePair(this.truces, sq.nationId, other.nationId, this.totalGameHours)) continue;
        const otherSq = other.squadId
          ? this.squads.find((s) => s.nationId === other.nationId && s.id === other.squadId)
          : undefined;
        const ox = other.rig.root.position.x;
        const oz = other.rig.root.position.z;
        const d = Math.hypot(ox - cx, oz - cz);
        // 伏兵中は5マス以内まで気づかない
        if (otherSq?.concealed && d > GAME_CONFIG.ai.ambushRevealRadius) continue;
        if (d <= 22) {
          visibleEnemies++;
          if (other.weaponType === 'bow') bowEnemies++;
          enemySumX += ox;
          enemySumZ += oz;
          if (d < closestThreatDist) {
            closestThreatDist = d;
            closestThreatX = ox;
            closestThreatZ = oz;
          }
        }
        if (d <= 8.5) nearbyEnemies++;
        if (d <= 2.6) enemyInWeaponRange = true;
        if (ownCapPos && Math.hypot(ox - ownCapPos.wx, oz - ownCapPos.wz) <= dangerR) {
          nearOwnCapEnemy = true;
          const myNat = this.nations.find((n) => n.id === sq.nationId);
          if (myNat && this.wars.some((w) => w.nationA === sq.nationId || w.nationB === sq.nationId)) {
            this.queueWarUpdateEvent(`敵兵が${myNat.name}の宮廷から${dangerR}マス以内に接近`);
          }
        }
      }

      // リアルタイム指揮官判断（敵兵の動き・武器構成に応じて行軍様式と迎撃点を動的更新）
      const sqNat = this.nations.find((n) => n.id === sq.nationId);
      if (sqNat && !sqNat.isPlayer && visibleEnemies > 0 && sq.order !== 'retreat' && sq.order !== 'ambush') {
        const enemyCx = enemySumX / visibleEnemies;
        const enemyCz = enemySumZ / visibleEnemies;
        const bowRatio = bowEnemies / visibleEnemies;
        const prevStyle = sq.marchStyle ?? 'standard';
        let nextStyle: MarchStyle = prevStyle;

        if (nearOwnCapEnemy && ownCapPos) {
          // 宮廷に迫る敵の進路手前に迎撃ラインを置く
          const vx = enemyCx - ownCapPos.wx;
          const vz = enemyCz - ownCapPos.wz;
          const vLen = Math.hypot(vx, vz) || 1;
          sq.targetType = 'point';
          sq.targetWx = ownCapPos.wx + (vx / vLen) * Math.min(vLen * 0.55, 10);
          sq.targetWz = ownCapPos.wz + (vz / vLen) * Math.min(vLen * 0.55, 10);
          sq.targetLabel = '敵進路上での迎撃戦';
          sq.order = 'intercept';
          nextStyle = 'defense_line';
        } else if (bowRatio >= 0.45 && closestThreatDist > 4.5 && members.length >= visibleEnemies * 0.85) {
          // 敵に弓兵が多い時は側面迂回包囲へ切り替え
          nextStyle = 'flank_envelop';
        } else if (closestThreatDist <= 12 && sq.order === 'advance') {
          // 前線接触圏では先鋒警戒で隊列を整える
          nextStyle = members.length > visibleEnemies * 1.25 ? 'forced' : 'vanguard_screen';
        } else if (sq.order === 'pursue') {
          nextStyle = 'forced';
          sq.targetType = 'point';
          sq.targetWx = closestThreatX;
          sq.targetWz = closestThreatZ;
        }

        if (nextStyle !== prevStyle) {
          sq.marchStyle = nextStyle;
          const lastLogH = this.lastTacticalLogHours.get(sq.nationId) ?? -99;
          if (this.totalGameHours - lastLogH >= 2.0) {
            this.lastTacticalLogHours.set(sq.nationId, this.totalGameHours);
            const styleName = GAME_CONFIG.marchStyles[nextStyle].name;
            const kind = nextStyle === 'defense_line' ? '防衛' : '侵攻';
            const reason =
              nextStyle === 'flank_envelop'
                ? `敵軍（弓兵${bowEnemies}/${visibleEnemies}名）に対し側面迂回（${styleName}）へ移行。`
                : nextStyle === 'defense_line'
                  ? `敵軍${visibleEnemies}名の接近を察知し、進路先読みの${styleName}へ展開。`
                  : `前線の敵情変化に応じ、行軍様式を「${styleName}」へリアルタイム切替。`;
            this.pushEnemyActionLog(
              sqNat,
              kind,
              reason,
              kind === '防衛' ? '領土と宮廷の防衛' : '戦況に応じた機動優位の確保',
              `敵部隊の動きに即応した陣形・行軍転換（${styleName}）`,
              reason
            );
          }
        }
      }

      // 1. 残り兵数が retreatAt 以下 → 撤退
      if (sq.order !== 'retreat' && members.length <= Math.max(1, Math.floor(sq.initialSize * sq.retreatAt))) {
        sq.order = 'retreat';
        if (ownCapPos) {
          sq.targetType = 'point';
          sq.targetWx = ownCapPos.wx;
          sq.targetWz = ownCapPos.wz;
          sq.targetLabel = '自国宮廷（撤退）';
        }
        sq.concealed = false;
        continue;
      }

      // until 条件評価
      let untilMet = false;
      const elapsed = this.totalGameHours - sq.orderStartedAtHours;
      if (sq.until === '敵が8マス以内' && nearbyEnemies > 0) untilMet = true;
      else if (sq.until === '2時間経過' && elapsed >= 2) untilMet = true;
      else if (sq.until === '6時間経過' && elapsed >= 6) untilMet = true;
      else if (sq.until === '兵が半分以下' && members.length <= sq.initialSize * 0.5) untilMet = true;
      else if (sq.until === '味方宮廷が攻撃' && nearOwnCapEnemy) untilMet = true;
      if (untilMet) {
        sq.order = sq.thenOrder;
        sq.until = 'なし';
        sq.orderStartedAtHours = this.totalGameHours;
        sq.concealed = false;
        continue;
      }

      // 2. 敵が武器の射程内にいれば戦う（伏兵は5マス以内で自動解除）
      if (enemyInWeaponRange && sq.order === 'ambush') {
        sq.concealed = false;
        sq.order = 'intercept';
        gameAudio.play('mil_scout_ambush', 'GameEngine.stepSquads（伏兵発動）', {
          isOffscreen: this.isWorldPosOffscreen(cx, cz),
        });
        continue;
      }

      // 3. 敵が味方の2倍以上 → 味方側へ下がる
      if (
        sq.order !== 'retreat' &&
        sq.order !== 'ambush' &&
        nearbyEnemies >= members.length * GAME_CONFIG.ai.outnumberedRetreatRatio &&
        ownCapPos
      ) {
        sq.targetType = 'point';
        sq.targetWx = ownCapPos.wx;
        sq.targetWz = ownCapPos.wz;
        sq.order = 'retreat';
        sq.targetLabel = '優勢な敵から退避';
        continue;
      }

      // 4. 自国宮廷が攻撃されて近くにいる → 戻る
      if (nearOwnCapEnemy && ownCapPos && Math.hypot(cx - ownCapPos.wx, cz - ownCapPos.wz) <= 28 && sq.order !== 'defend' && sq.order !== 'intercept') {
        sq.order = 'intercept';
        sq.marchStyle = 'defense_line';
        sq.targetType = 'point';
        sq.targetWx = ownCapPos.wx;
        sq.targetWz = ownCapPos.wz;
        sq.targetLabel = '宮廷迎撃防衛';
        continue;
      }

      // 5. 目標がなくなっていれば then の命令、なければ撤退
      if (sq.targetType === 'building' && sq.targetId && !this.buildingByIdMap.has(sq.targetId)) {
        const nextOrd = sq.thenOrder && sq.thenOrder !== sq.order ? sq.thenOrder : 'retreat';
        sq.order = nextOrd;
        sq.targetId = null;
        if (nextOrd === 'retreat' && ownCapPos) {
          sq.targetType = 'point';
          sq.targetWx = ownCapPos.wx;
          sq.targetWz = ownCapPos.wz;
          sq.targetLabel = '目標制圧後・帰還';
        }
      }

      // 合流（merge）：別の味方部隊へ吸収
      if (sq.order === 'merge') {
        const ally = this.squads.find((o) => o.nationId === sq.nationId && o.id !== sq.id);
        if (ally) {
          for (const m of members) {
            m.squadId = ally.id;
            if (!ally.memberIds.includes(m.id)) ally.memberIds.push(m.id);
          }
          ally.initialSize = Math.max(ally.initialSize, ally.memberIds.length);
          this.squads = this.squads.filter((x) => x !== sq);
        }
      }

      sq.lastFieldEvalHours = this.totalGameHours;
    }
  }

  // === 仕様書9：定期行動キュー実行（完了で次へ・6時間詰まりで後回し） ===

  private tryExecuteCommanderActionQueue(
    nation: NationState,
    dayIndex: number,
    dtHours: number,
    maxSol: number
  ): boolean {
    const queue = nation.aiCommanderActions;
    if (!queue || queue.length === 0 || !nation.resources) return false;
    const head = queue[0];
    const rotateBack = () => {
      const stalled = queue.shift();
      if (stalled) {
        stalled.stalledHours = 0;
        queue.push(stalled);
      }
      this.snapshotDirty = true;
    };
    const done = () => {
      queue.shift();
      this.snapshotDirty = true;
    };

    const p = head.params;
    let progressed = false;

    if (head.type === 'build') {
      const bType = (p.building && BUILDING_JP_TO_TYPE[p.building]) || 'farm';
      if (this.tryAiBuildStructure(nation, bType)) {
        this.recordNationEvent(nation, `${GAME_CONFIG.buildings[bType].name}の建設を開始`);
        done();
        return true;
      }
    } else if (head.type === 'assign_job') {
      const idle = this.citizens.find((c) => c.nationId === nation.id && c.job === 'unemployed');
      const jobMap: Record<string, HumanJob> = {
        農夫: 'farmer',
        木こり: 'lumberjack',
        石工: 'miner',
        荷運び: 'carrier',
        雑兵: 'recruit',
      };
      const jobKey: HumanJob = (p.job && jobMap[p.job]) || 'farmer';
      if (idle) {
        this.applyJobProfile(idle, jobKey);
        this.syncCitizenHomesAndJobs();
        nation.lastActionText = `${p.job ?? '農夫'}を割当`;
        done();
        return true;
      }
    } else if (head.type === 'invite_immigrant') {
      const hCap = this.getNationHousingCap(nation.id);
      const pop = this.citizens.filter((c) => c.nationId === nation.id).length;
      if (
        pop + (nation.immigrantQueue?.length ?? 0) < hCap &&
        nation.resources.food >= GAME_CONFIG.economy.immigrantFoodCost
      ) {
        this.deductFromNationStorage(nation.id, 'food', GAME_CONFIG.economy.immigrantFoodCost);
        nation.immigrantQueue!.push({
          id: `aiim_${this.trainingSeq++}`,
          remainingHours: GAME_CONFIG.economy.immigrantHours,
          totalHours: GAME_CONFIG.economy.immigrantHours,
        });
        nation.lastActionText = '移住者を招待';
        done();
        return true;
      }
    } else if (head.type === 'train_soldier') {
      const recruits = this.citizens.filter((c) => c.nationId === nation.id && c.job === 'recruit').length;
      const soldiers = this.citizens.filter((c) => c.nationId === nation.id && c.job === 'soldier').length;
      const prevLen = nation.trainingQueue?.length ?? 0;
      progressed = this.tryAiTrainOrRecruit(nation, recruits, soldiers, maxSol);
      if ((nation.trainingQueue?.length ?? 0) > prevLen) {
        done();
        return true;
      }
    } else if (head.type === 'scout') {
      const tgt = p.target ?? this.nations.find((o) => o.id !== nation.id && !o.defeated)?.id;
      if (tgt !== undefined && this.dispatchScoutForNation(nation, tgt)) {
        done();
        return true;
      }
    } else if (head.type === 'form_squad') {
      const soldiers = this.citizens.filter((c) => c.nationId === nation.id && c.job === 'soldier');
      if (soldiers.length >= Math.min(GAME_CONFIG.ai.squadMinSize, soldiers.length) && soldiers.length > 0) {
        const sqId = normalizeSquadId(p.squadId, 0);
        const trait = nation.commanderTrait ?? '知将';
        const form = p.formation ?? TRAIT_MODIFIERS[trait].defaultFormation;
        const ownCap = this.buildings.find((b) => b.nationId === nation.id && b.type === 'capital');
        const cc = ownCap ? this.getBuildingWorldCenter(ownCap) : { wx: 0, wz: 0 };
        this.upsertAiSquad(nation.id, sqId, soldiers.slice(0, Math.max(GAME_CONFIG.ai.squadMinSize, soldiers.length - 1)), {
          order: 'defend',
          targetType: 'point',
          targetId: null,
          targetLabel: '自国防衛待機',
          targetWx: cc.wx,
          targetWz: cc.wz,
          formation: form,
          retreatAt: TRAIT_MODIFIERS[trait].defaultRetreatAt,
          until: 'なし',
          thenOrder: 'defend',
        });
        nation.lastActionText = `部隊${sqId}を編成`;
        done();
        return true;
      }
    } else if (head.type === 'border_patrol') {
      const soldiers = this.citizens.filter((c) => c.nationId === nation.id && c.job === 'soldier' && !c.isDeployed);
      const tgt = p.target ?? this.nations.find((o) => o.id !== nation.id && !o.defeated)?.id;
      if (soldiers.length > 0 && tgt !== undefined) {
        const ownCap = this.buildings.find((b) => b.nationId === nation.id && b.type === 'capital');
        const tCap = this.buildings.find((b) => b.nationId === tgt && b.type === 'capital');
        if (ownCap && tCap) {
          const oc = this.getBuildingWorldCenter(ownCap);
          const tc = this.getBuildingWorldCenter(tCap);
          this.upsertAiSquad(nation.id, 'A', soldiers.slice(0, Math.min(soldiers.length, 4)), {
            order: 'ambush',
            targetType: 'point',
            targetId: null,
            targetLabel: `${this.nationNameById(tgt)}方面の国境`,
            targetWx: oc.wx + (tc.wx - oc.wx) * 0.25,
            targetWz: oc.wz + (tc.wz - oc.wz) * 0.25,
            formation: 'line',
            retreatAt: 0.5,
            until: '敵が8マス以内',
            thenOrder: 'intercept',
          });
          nation.lastActionText = '国境警備を開始';
          done();
          return true;
        }
      }
    } else if (head.type === 'build_bridge' || head.type === 'build_road') {
      const tgt = p.target ?? this.nations.find((o) => o.id !== nation.id && !o.defeated)?.id;
      const tCap = tgt !== undefined ? this.buildings.find((b) => b.nationId === tgt && b.type === 'capital') : undefined;
      if (tCap && this.tryAiBuildBridgeToward(nation, tCap)) {
        done();
        return true;
      }
    } else if (head.type === 'declare_war') {
      const tgt = p.target;
      if (
        tgt !== undefined &&
        dayIndex >= GAME_CONFIG.ai.peaceDays &&
        !hasTrucePair(this.truces, nation.id, tgt, this.totalGameHours)
      ) {
        const wc = (nation.aiWarConditions ?? []).find((w) => w.target === tgt);
        const condOk = !wc || this.checkWarConditionMet(nation, wc);
        if (condOk && this.tryAiLaunchInvasion(nation, dayIndex, true, tgt)) {
          done();
          return true;
        }
      }
      // 平和期間・停戦中・条件未達はスキップ
      done();
      return false;
    } else if (head.type === 'propose_peace') {
      const tgt = p.target;
      if (tgt !== undefined && findActiveWar(this.wars, nation.id, tgt)) {
        this.proposePeace(nation.id, tgt, {
          truceDays: clampTruceDays(p.truceDays),
          tributeResource: p.tributeResource ?? null,
          tributeAmount: p.tributeAmount ?? 0,
        });
        done();
        return true;
      }
      done();
      return false;
    }

    // 仕様書9：6時間進まない行動は後ろへ回して次の行動に進む
    if (!progressed) {
      head.stalledHours = (head.stalledHours ?? 0) + Math.max(dtHours, GAME_CONFIG.ai.actionIntervalHours);
      if (head.stalledHours >= GAME_CONFIG.ai.planActionStallHours) {
        rotateBack();
      }
    }
    return progressed;
  }

  private tryAiRallySoldiers(nation: NationState, dayIndex: number): boolean {
    if (!this.map) return false;
    if ((nation.lastRallyDay ?? -99) >= dayIndex) return false;
    const barrack = this.buildings.find((b) => b.nationId === nation.id && b.type === 'barracks' && b.completed);
    if (!barrack) return false;
    const idleSoldiers = this.citizens.filter(
      (c) => c.nationId === nation.id && c.job === 'soldier' && !c.isDeployed
    );
    if (idleSoldiers.length === 0) return false;
    const spots = getBarracksCourtyardLocalSpots();
    for (let i = 0; i < idleSoldiers.length; i++) {
      const s = idleSoldiers[i];
      const sp = spots[i % spots.length];
      const wp = buildingLocalToWorld(barrack, sp.x, sp.z, this.map.size);
      s.rallyBarrackId = barrack.id;
      s.rallyTimerHours = GAME_CONFIG.military.rallyDurationHours;
      s.rallySpotX = wp.wx;
      s.rallySpotZ = wp.wz;
      s.isSleepingInside = false;
      s.isSleepingOutside = false;
      s.rig.root.visible = true;
      s.status = '召集整列';
      this.clearCitizenRoute(s);
    }
    nation.lastRallyDay = dayIndex;
    nation.lastActionText = `兵士${idleSoldiers.length}名を召集整列`;
    return true;
  }

  private tryExecuteAiPlannedAction(
    nation: NationState,
    dayIndex: number,
    pop: number,
    recruits: number,
    soldiers: number,
    maxSol: number
  ): boolean {
    const queue =
      nation.aiActionQueue && nation.aiActionQueue.length > 0
        ? nation.aiActionQueue
        : nation.aiPlannedAction && nation.aiPlannedAction !== 'idle'
          ? [nation.aiPlannedAction]
          : [];
    if (queue.length === 0 || !nation.resources) return false;

    const advanceStep = () => {
      queue.shift();
      nation.aiActionQueue = queue;
      nation.aiPlannedAction = queue[0] ?? 'idle';
      this.snapshotDirty = true;
    };

    const mapActionToBuilding: Partial<Record<AiPlannedAction, BuildingType>> = {
      build_farm: 'farm',
      build_lumber: 'lumber',
      build_quarry: 'quarry',
      build_fishery: 'fishery',
      build_warehouse: 'warehouse',
      build_wood_yard: 'wood_yard',
      build_stone_yard: 'stone_yard',
      build_barracks: 'barracks',
      build_blacksmith: 'blacksmith',
      build_watchtower: 'watchtower',
      build_ballista: 'ballista',
      build_house: 'house',
    };

    while (queue.length > 0) {
      const plan = queue[0];
      if (!plan || plan === 'idle') {
        advanceStep();
        return false;
      }

      const buildType = mapActionToBuilding[plan];
      if (buildType) {
        if (!this.isWithinBuildingLimit(nation.id, buildType)) {
          advanceStep();
          continue;
        }
        const existing = this.buildings.filter((b) => b.nationId === nation.id && b.type === buildType).length;
        const lim = GAME_CONFIG.buildingLimits[buildType];
        const capLimit =
          lim === null
            ? buildType === 'house'
              ? 24
              : buildType === 'warehouse'
                ? 12
                : 10
            : lim ?? 4;
        if (existing >= capLimit) {
          advanceStep();
          continue;
        }
        if (this.tryAiBuildStructure(nation, buildType)) {
          advanceStep();
          return true;
        }
        const woodCost = GAME_CONFIG.buildings[buildType].cost.wood ?? 0;
        const stoneCost = GAME_CONFIG.buildings[buildType].cost.stone ?? 0;
        if (nation.resources.wood < woodCost) {
          nation.lastActionText = `${GAME_CONFIG.buildings[buildType].shortName}用の木を貯蓄`;
          return true;
        }
        if (nation.resources.stone < stoneCost) {
          nation.lastActionText = `${GAME_CONFIG.buildings[buildType].shortName}用の石を貯蓄`;
          return true;
        }
        advanceStep();
        continue;
      }

      if (plan === 'build_bridge') {
        const targetNation =
          this.nations.find((o) => o.id === nation.aiPlannedTargetNationId && !o.defeated) ??
          this.nations.find((o) => o.id !== nation.id && !o.defeated);
        const targetCap = targetNation
          ? this.buildings.find((b) => b.nationId === targetNation.id && b.type === 'capital')
          : undefined;
        if (targetCap && this.tryAiBuildBridgeToward(nation, targetCap)) {
          advanceStep();
          return true;
        }
        if (nation.resources.wood < (GAME_CONFIG.buildings.bridge.cost.wood ?? 5)) {
          nation.lastActionText = '架橋用の木を貯蓄';
          return true;
        }
        advanceStep();
        continue;
      }

      if (plan === 'rally') {
        const rallied = this.tryAiRallySoldiers(nation, dayIndex);
        advanceStep();
        if (rallied) return true;
        continue;
      }

      if (plan === 'launch_invasion') {
        if (dayIndex < GAME_CONFIG.ai.peaceDays || nation.invasionActive || soldiers < 3) {
          advanceStep();
          continue;
        }
        if (this.tryAiLaunchInvasion(nation, dayIndex, true)) {
          advanceStep();
          return true;
        }
        advanceStep();
        continue;
      }

      if (plan === 'train_soldier') {
        const hasCompletedBarracks = this.buildings.some(
          (b) => b.nationId === nation.id && b.type === 'barracks' && b.completed
        );
        if (hasCompletedBarracks && soldiers + (nation.trainingQueue?.length ?? 0) >= maxSol) {
          advanceStep();
          continue;
        }
        const prevQueueLen = nation.trainingQueue?.length ?? 0;
        const acted = this.tryAiTrainOrRecruit(nation, recruits, soldiers, maxSol);
        if ((nation.trainingQueue?.length ?? 0) > prevQueueLen) {
          advanceStep();
          return true;
        }
        if (acted) {
          // 兵舎の建設・完成待ちや雑兵の割当を行った場合は train_soldier を維持して次の行動で訓練開始する
          return true;
        }
        const hasAnyBarracks = this.buildings.some((b) => b.nationId === nation.id && b.type === 'barracks');
        if (!hasAnyBarracks) {
          if (nation.resources.wood < (GAME_CONFIG.buildings.barracks.cost.wood ?? 50)) {
            nation.lastActionText = '兵舎用の木を貯蓄';
            return true;
          }
          advanceStep();
          continue;
        }
        if (pop <= soldiers + recruits && recruits === 0) {
          // 無職がいない場合は先に通常ロジックへ譲る（人口不足時はスキップ）
          advanceStep();
          continue;
        }
        return false;
      }

      advanceStep();
    }

    return false;
  }

  private tryAiTrainOrRecruit(
    nation: NationState,
    recruits: number,
    soldiers: number,
    maxSol: number
  ): boolean {
    if (!nation.resources || !nation.trainingQueue) return false;
    const barrack = this.buildings.find((b) => b.nationId === nation.id && b.type === 'barracks' && b.completed);
    if (!barrack) {
      if (this.buildings.some((b) => b.nationId === nation.id && b.type === 'barracks')) {
        nation.lastActionText = '兵舎の完成待ち';
        return true;
      }
      return this.tryAiBuildStructure(nation, 'barracks');
    }
    if (recruits <= nation.trainingQueue.length && recruits + soldiers < maxSol) {
      const idle = this.citizens.find((c) => c.nationId === nation.id && c.job === 'unemployed');
      if (idle) {
        this.applyJobProfile(idle, 'recruit');
        this.syncCitizenHomesAndJobs();
        nation.lastActionText = '雑兵を割当';
        return true;
      }
    }
    // ver.0.30：鍛冶屋で研究済みの統合兵科のみ訓練可能
    const researchedWeapons = GAME_CONFIG.weaponOrder.filter(
      (w) => this.getWeaponLevel(nation.id, w) >= 1
    );
    if (researchedWeapons.length === 0) {
      return this.tryAiBuildOrResearchBlacksmith(nation);
    }
    if (
      recruits > nation.trainingQueue.length &&
      nation.resources.food >= GAME_CONFIG.military.foodCost
    ) {
      this.deductFromNationStorage(nation.id, 'food', GAME_CONFIG.military.foodCost);
      // 研究済み武器の中から兵種バランスを見て最も少ない兵種を選択
      const counts: Record<WeaponType, number> = { sword: 0, spear: 0, bow: 0 };
      for (const c of this.citizens) {
        if (c.nationId === nation.id && c.job === 'soldier') {
          const nw = normalizeWeaponType(c.weaponType);
          counts[nw] = (counts[nw] ?? 0) + 1;
        }
      }
      for (const q of nation.trainingQueue) {
        const nw = normalizeWeaponType(q.weapon);
        counts[nw] = (counts[nw] ?? 0) + 1;
      }
      const wt = researchedWeapons.reduce((best, cur) =>
        counts[cur] < counts[best] ? cur : best
      , researchedWeapons[0]);
      const barrackStats = getEraBuildingStats('barracks', (barrack.era ?? this.getNationEra(nation.id)) as EraIndex);
      const eraBonus = this.getNationEraBonus(nation.id);
      const trainSpeed = Math.max(0.25, barrackStats.trainSpeedMult * eraBonus.trainSpeedMult);
      const aiTrainHours = Math.max(0.05, Number((GAME_CONFIG.military.trainHours / trainSpeed).toFixed(2)));
      nation.trainingQueue.push({
        id: `aitr_${this.trainingSeq++}`,
        weapon: wt,
        buildingId: barrack.id,
        remainingHours: aiTrainHours,
        totalHours: aiTrainHours,
      });
      nation.lastActionText = `${GAME_CONFIG.weapons[wt].name}を訓練開始`;
      return true;
    }
    return false;
  }

  private tryAiAdvanceOrUpgradeEra(nation: NationState, myBlds: BuildingInstance[]): boolean {
    if (!nation.resources) return false;
    const natEra = this.getNationEra(nation.id);
    if (natEra < 5) {
      const cap = myBlds.find((b) => b.type === 'capital' && b.completed);
      if (cap && cap.upgradingToEra === undefined) {
        const nextEra = (natEra + 1) as EraIndex;
        if (this.startBuildingUpgrade(cap.id, true)) {
          nation.aiSavingForEra = undefined;
          this.pushEnemyActionLog(nation, '内政', `宮廷を${getEraDef(nextEra).name}へ進める改修を開始。`);
          return true;
        }
        // 宮廷進化に必要な資源不足なら石切場/伐採所を先回り確保しつつ資源を温存
        const spec = getBuildingUpgradeSpec('capital', nextEra);
        if (spec) {
          const hasCoreInfra =
            myBlds.some((b) => b.type === 'lumber' && b.completed) &&
            myBlds.some((b) => b.type === 'quarry') &&
            myBlds.some((b) => b.type === 'farm' || b.type === 'fishery');
          if (hasCoreInfra) {
            nation.aiSavingForEra = nextEra;
            const needStone = spec.cost.stone ?? 0;
            const needWood = spec.cost.wood ?? 0;
            if ((nation.resources.stone ?? 0) < needStone && myBlds.filter((b) => b.type === 'quarry').length < 2) {
              this.tryAiBuildStructure(nation, 'quarry');
            } else if ((nation.resources.wood ?? 0) < needWood && myBlds.filter((b) => b.type === 'lumber').length < 2) {
              this.tryAiBuildStructure(nation, 'lumber');
            }
          }
        }
      }
    } else {
      nation.aiSavingForEra = undefined;
    }
    // 主要施設を国の時代まで個別強化（軍事・生産・防衛・保管まで網羅）
    const prioTypes: BuildingType[] = [
      'lumber',
      'farm',
      'quarry',
      'blacksmith',
      'barracks',
      'warehouse',
      'fishery',
      'watchtower',
      'ballista',
      'office',
      'gate_small',
      'gate_large',
    ];
    for (const pt of prioTypes) {
      const candidate = myBlds.find(
        (b) =>
          b.type === pt &&
          b.completed &&
          b.upgradingToEra === undefined &&
          (b.era ?? 0) < natEra
      );
      if (candidate && this.startBuildingUpgrade(candidate.id, true)) {
        this.pushEnemyActionLog(
          nation,
          '内政',
          `${getBuildingDisplayName(pt, (candidate.era ?? 0) as EraIndex)}を${getEraDef(((candidate.era ?? 0) + 1) as EraIndex).name}様式へ強化。`
        );
        return true;
      }
    }
    return false;
  }

  private tryAiBuildOrResearchBlacksmith(nation: NationState): boolean {
    if (!nation.resources) return false;
    const natEra = this.getNationEra(nation.id);
    const smithName = getBuildingDisplayName('blacksmith', natEra);
    const smith = this.buildings.find((b) => b.nationId === nation.id && b.type === 'blacksmith');
    if (!smith) {
      const smithCost = getEraInitialBuildCost('blacksmith', natEra);
      if ((nation.resources.stone ?? 0) >= (smithCost.stone ?? 100)) {
        const ok = this.tryAiBuildStructure(nation, 'blacksmith');
        if (ok) {
          this.pushEnemyActionLog(nation, '内政', `武器研究のため${smithName}を着工。`);
        }
        return ok;
      }
      return false;
    }
    if (!smith.completed) {
      nation.lastActionText = `${smithName}の完成待ち`;
      return false;
    }
    const wr = this.getWeaponResearchState(nation.id);
    if (wr.queue.length > 0) return false;
    const maxEraLv = getEraDef(natEra).maxResearchLevel;
    const rPers: RulePersonality = nation.rulePersonality ?? '知将';
    const rTable = GAME_CONFIG.ai.rulePersonalityTable[rPers];
    const order: WeaponType[] = ['sword', 'bow'];
    const smithStats = getEraBuildingStats('blacksmith', (smith.era ?? natEra) as EraIndex);
    const eraBonus = this.getNationEraBonus(nation.id);
    const speedMult = Math.max(0.25, smithStats.researchSpeedMult * eraBonus.researchSpeedMult);
    const tryStart = (wt: WeaponType, targetLv: number): boolean => {
      if (targetLv > maxEraLv) return false;
      const tier = GAME_CONFIG.weaponResearch.tiers[wt].find((t) => t.level === targetLv);
      if (!tier) return false;
      for (const [k, v] of Object.entries(tier.cost) as Array<[ResourceKey, number]>) {
        if ((v ?? 0) > 0 && (nation.resources?.[k] ?? 0) < (v ?? 0)) return false;
      }
      for (const [k, v] of Object.entries(tier.cost) as Array<[ResourceKey, number]>) {
        if ((v ?? 0) > 0) this.deductFromNationStorage(nation.id, k, v);
      }
      const effHours = Math.max(0.25, Number((tier.hours / speedMult).toFixed(2)));
      wr.queue.push({
        id: `aiwr_${this.trainingSeq++}`,
        weapon: wt,
        targetLevel: targetLv,
        remainingHours: effHours,
        totalHours: effHours,
      });
      this.pushEnemyActionLog(
        nation,
        '内政',
        `${smithName}で${GAME_CONFIG.weapons[wt].name}（Lv${targetLv}・${tier.label}）の研究を開始。`
      );
      return true;
    };
    for (const wt of order) {
      if ((wr.levels[wt] ?? 0) === 0) {
        if (tryStart(wt, 1)) return true;
      }
    }
    const desiredMax = Math.min(maxEraLv, Math.max(rTable.targetWeaponLevel, natEra + 1));
    for (let lv = 2; lv <= desiredMax; lv++) {
      for (const wt of order) {
        if ((wr.levels[wt] ?? 0) === lv - 1) {
          if (tryStart(wt, lv)) return true;
        }
      }
    }
    return false;
  }

  private stepAiNations(dtHours: number, dayIndex: number): void {
    if (!this.map) return;
    // ver.0.30：1パスで全国分の住民集計・建物マップを構築（毎tickの10回以上のfilter走査を撤廃）
    const citizenCountsByNation = new Map<
      number,
      {
        pop: number;
        unemployed: number;
        recruits: number;
        soldiers: number;
        carrier: number;
        farmer: number;
        fisherman: number;
        lumberjack: number;
        miner: number;
        merchant: number;
      }
    >();
    const buildingsByNation = new Map<number, BuildingInstance[]>();
    const capByNation = new Map<number, BuildingInstance>();
    for (let i = 0; i < this.citizens.length; i++) {
      const c = this.citizens[i];
      let st = citizenCountsByNation.get(c.nationId);
      if (!st) {
        st = {
          pop: 0,
          unemployed: 0,
          recruits: 0,
          soldiers: 0,
          carrier: 0,
          farmer: 0,
          fisherman: 0,
          lumberjack: 0,
          miner: 0,
          merchant: 0,
        };
        citizenCountsByNation.set(c.nationId, st);
      }
      st.pop++;
      if (c.job === 'unemployed') st.unemployed++;
      else if (c.job === 'recruit') st.recruits++;
      else if (c.job === 'soldier') st.soldiers++;
      else if (c.job === 'carrier') st.carrier++;
      else if (c.job === 'farmer') st.farmer++;
      else if (c.job === 'fisherman') st.fisherman++;
      else if (c.job === 'lumberjack') st.lumberjack++;
      else if (c.job === 'miner') st.miner++;
      else if (c.job === 'merchant') st.merchant++;
    }
    for (let i = 0; i < this.buildings.length; i++) {
      const b = this.buildings[i];
      let list = buildingsByNation.get(b.nationId);
      if (!list) {
        list = [];
        buildingsByNation.set(b.nationId, list);
      }
      list.push(b);
      if (b.type === 'capital' && b.completed) {
        capByNation.set(b.nationId, b);
      }
    }

    const activeEnemies = this.nations.filter((n) => !n.isPlayer && !n.defeated);
    const totalEnemies = activeEnemies.length;
    let enemyOrderIdx = 0;

    for (const nation of activeEnemies) {
      const myOrder = enemyOrderIdx++;
      if (!nation.resources) nation.resources = { ...GAME_CONFIG.economy.initialResources };
      if (!nation.trainingQueue) nation.trainingQueue = [];
      if (!nation.immigrantQueue) nation.immigrantQueue = [];
      const caps = this.getNationStorageCaps(nation.id);
      const counts = citizenCountsByNation.get(nation.id) ?? {
        pop: 0,
        unemployed: 0,
        recruits: 0,
        soldiers: 0,
        carrier: 0,
        farmer: 0,
        fisherman: 0,
        lumberjack: 0,
        miner: 0,
        merchant: 0,
      };
      const pop = counts.pop;
      const recruits = counts.recruits;
      const soldiers = counts.soldiers;
      const capBld = capByNation.get(nation.id);
      const myBuildingsList = buildingsByNation.get(nation.id) ?? [];

      // 建設進行 & 宮廷直接木生産 & 木再生
      for (const b of myBuildingsList) {
        if (b.nationId !== nation.id) continue;
        if (!b.completed) {
          if (!this.isBuildingSupplyComplete(b)) continue;
          b.progressHours += dtHours;
          if (b.progressHours >= b.totalBuildHours) {
            b.completed = true;
            if (b.type === 'wall') {
              b.wallMask = this.computeWallMaskAt(b.originX, b.originZ, nation.id);
            }
            const oldM = this.buildingMeshes.get(b.id);
            if (oldM) {
              const pos = oldM.position.clone();
              const rot = oldM.rotation.y;
              disposeGroupGeometries(oldM);
              this.buildingGroup.remove(oldM);
              const palette = GAME_CONFIG.nations[nation.id] ?? GAME_CONFIG.nations[1];
              const built = buildVoxelBuilding(
                b.type,
                this.sharedMats,
                palette.bannerHex,
                palette.roofAccentHex,
                b.wallMask ?? 0,
                Boolean(b.legacyHouse2x2),
                (b.era ?? this.getNationEra(nation.id)) as EraIndex
              );
              built.group.position.copy(pos);
              built.group.rotation.y = rot;
              this.tagBuildingMeshes(built.group, b.id);
              b.soldierSpots = built.soldierSpots;
              this.buildingGroup.add(built.group);
              this.buildingMeshes.set(b.id, built.group);
            }
            if (this.isWallConnectableBuilding(b)) {
              const bSpan = getBuildingWorldSpan(b.type, b.size, b.rotation, b.sizeX, b.sizeZ);
              this.refreshWallsAround(b.originX, b.originZ, bSpan.spanX, bSpan.spanZ);
            }
            if (b.type === 'office') {
              this.claimOfficeTerritory(b);
              if (nation.townPlan && this.map) {
                extendTownPlanFromOffice(this.map, nation.id, nation.townPlan, b, {
                  countTreesInRadius: (ox, oz, sz, r) =>
                    this.terrainVisuals?.countTreesInRadius(ox, oz, sz, r) ?? 0,
                  countRocksInRadius: (ox, oz, sz, r) =>
                    this.terrainVisuals?.countRocksInRadius(ox, oz, sz, r) ?? 0,
                });
              }
            } else if (b.type === 'warehouse') {
              this.ensureStorageBuildingInit(b);
              this.syncNationResourceAggregate(nation.id);
            } else if (b.type === 'fishery') {
              b.fishingBoats = this.createInitialFishingBoats(
                b.id,
                b.nationId,
                b.baseHeight,
                b.originX,
                b.originZ,
                b.rotation
              );
              this.syncFisheryBoatMeshes(b);
            }
            const cSpan = getBuildingWorldSpan(b.type, b.size, b.rotation, b.sizeX, b.sizeZ);
            this.recomputeTileDevelopment();
            this.rescueTrappedCitizens();
            if (this.inspectionOverlayVisible) {
              this.validateBuildingPointsReachable(b, '完成時');
            }
            this.invalidateRoutesInRect(
              b.originX,
              b.originZ,
              b.originX + cSpan.spanX - 1,
              b.originZ + cSpan.spanZ - 1,
              'obstacle'
            );
            this.syncCitizenHomesAndJobs();
          }
          continue;
        }
        const cfg = GAME_CONFIG.buildings[b.type];
        void cfg;
      }

      // 仕様書12：自然金銭増加・自然食糧減少を廃止（市場購入でのみ増減）
      this.syncNationResourceAggregate(nation.id);
      void caps;

      const hCap = this.getNationHousingCap(nation.id);
      if (nation.immigrantQueue.length > 0) {
        nation.immigrantQueue[0].remainingHours -= dtHours;
        if (nation.immigrantQueue[0].remainingHours <= 0) {
          nation.immigrantQueue.shift();
          if (capBld && pop < hCap) {
            const gateSpots = getCapitalGateExteriorSpots(capBld, this.map.size);
            const sp = gateSpots[pop % gateSpots.length];
            this.spawnCivilianActor(sp.wx, capBld.baseHeight, sp.wz, nation.id);
            this.syncCitizenHomesAndJobs();
          }
        }
      }

      if (nation.trainingQueue.length > 0) {
        nation.trainingQueue[0].remainingHours -= dtHours;
        if (nation.trainingQueue[0].remainingHours <= 0) {
          const done = nation.trainingQueue.shift()!;
          const civ = this.citizens.find((c) => c.nationId === nation.id && c.job === 'recruit');
          const barrack = this.buildings.find((b) => b.nationId === nation.id && b.type === 'barracks' && b.completed);
          if (civ) {
            this.applyJobProfile(civ, 'soldier', done.weapon);
            civ.homeBuildingId = barrack?.id ?? null;
            civ.workBuildingId = barrack?.id ?? null;
            civ.status = '警戒中';
            if (barrack) {
              const spots = getBarracksCourtyardLocalSpots();
              const sp = spots[soldiers % spots.length];
              const wp = buildingLocalToWorld(barrack, sp.x, sp.z, this.map.size);
              civ.rig.root.position.set(wp.wx, barrack.baseHeight + sp.y, wp.wz);
            }
            this.syncCitizenHomesAndJobs();
          }
        }
      }

      // 仕様書11：防衛・撤退チェック
      if (capBld) {
        const capC = this.getBuildingWorldCenter(capBld);
        const enemyNearTerritory = this.citizens.some(
          (c) =>
            c.nationId !== nation.id &&
            c.job === 'soldier' &&
            !hasTrucePair(this.truces, nation.id, c.nationId, this.totalGameHours) &&
            Math.hypot(c.rig.root.position.x - capC.wx, c.rig.root.position.z - capC.wz) <=
              GAME_CONFIG.map.territoryRadius
        );
        if (enemyNearTerritory && !nation.defendingActive) {
          nation.defendingActive = true;
          this.pushEnemyActionLog(nation, '防衛', '領土内に敵兵を発見したため防衛に切り替え。');
          if (nation.invasionActive) {
            nation.invasionActive = false;
            nation.invasionTargetNationId = null;
            nation.invasionTargetIds = [];
            for (const c of this.citizens) {
              if (c.nationId === nation.id && c.isDeployed) {
                c.isDeployed = false;
                c.status = '警戒中';
                this.clearCitizenRoute(c);
              }
            }
            this.pushEnemyActionLog(nation, '撤退', '宮廷周辺が攻撃されたため出陣軍を帰還させた。');
          }
        } else if (!enemyNearTerritory && nation.defendingActive) {
          nation.defendingActive = false;
        }
      }

      if (nation.invasionActive) {
        const rPers: RulePersonality = nation.rulePersonality ?? '知将';
        const rTable = GAME_CONFIG.ai.rulePersonalityTable[rPers];
        const deployedNow = this.citizens.filter(
          (c) => c.nationId === nation.id && c.job === 'soldier' && c.isDeployed
        );
        const mySq = this.squads.find((s) => s.nationId === nation.id);
        const initialSize = mySq?.initialSize ?? Math.max(1, deployedNow.length);
        const shouldRetreat =
          deployedNow.length / Math.max(1, initialSize) <= rTable.retreatRatio ||
          nation.resources.food <= 0 ||
          (nation.invasionTargetIds ?? []).length === 0;
        if (shouldRetreat) {
          const reason =
            nation.resources.food <= 0
              ? '食糧が尽きたため侵攻部隊を撤退。'
              : (nation.invasionTargetIds ?? []).length === 0
                ? '攻撃対象がなくなったため侵攻部隊を撤退。'
                : `残兵力が撤退基準（${Math.round(rTable.retreatRatio * 100)}%）を下回ったため撤退。`;
          nation.invasionActive = false;
          nation.invasionTargetNationId = null;
          nation.invasionTargetIds = [];
          nation.retreatCooldownUntilDay = dayIndex + GAME_CONFIG.ai.invasionCooldownDays;
          for (const c of deployedNow) {
            c.isDeployed = false;
            c.status = '後退中';
            this.clearCitizenRoute(c);
          }
          this.pushEnemyActionLog(nation, '撤退', reason);
        }
      }

      // 敵国同士の講和チェック（7日以上経過など）
      for (const war of this.wars.slice()) {
        if (war.nationA !== nation.id && war.nationB !== nation.id) continue;
        const otherId = war.nationA === nation.id ? war.nationB : war.nationA;
        if (otherId === 0) continue;
        const otherNat = this.nations.find((n) => n.id === otherId && !n.defeated);
        if (!otherNat) continue;
        if (
          this.shouldNationAcceptPeace(nation, otherId, war) &&
          this.shouldNationAcceptPeace(otherNat, nation.id, war)
        ) {
          this.concludePeace(nation.id, otherId, `${nation.name}と${otherNat.name}が長期戦の末に講和。`);
        }
      }

      // 1日1回の侵略判定（防衛中は新規侵攻しない）
      if (!nation.defendingActive) {
        this.tryAiLaunchInvasion(nation, dayIndex);
      }

      // ver.0.30：他国の判断間隔を25分に変更し、全国で同一タイミングにならないよう均等分散
      const aiInterval = GAME_CONFIG.ai.actionIntervalHours;
      if (nation.lastAiHour === undefined) {
        nation.lastAiHour =
          this.totalGameHours - getStaggeredAiOffsetHours(myOrder, totalEnemies, aiInterval);
      }
      if (this.totalGameHours - nation.lastAiHour < aiInterval) continue;
      nation.lastAiHour = this.totalGameHours;
      if (nation.defendingActive) continue;
      // ver.0.31：自然道路形成システムは廃止（建設時に planStraightRoadToNearestHub を呼ぶ）

      // ver.0.32：計算間隔を増やさずに2倍速開発を実現（1tickで時代/強化＋通常判断の2行動）
      const myBlds = myBuildingsList;
      this.tryAiAdvanceOrUpgradeEra(nation, myBlds);
      const typeCountMap = new Map<BuildingType, number>();
      const completedByType = new Map<BuildingType, BuildingInstance[]>();
      for (let bi = 0; bi < myBlds.length; bi++) {
        const b = myBlds[bi];
        typeCountMap.set(b.type, (typeCountMap.get(b.type) ?? 0) + 1);
        if (b.completed) {
          let cl = completedByType.get(b.type);
          if (!cl) {
            cl = [];
            completedByType.set(b.type, cl);
          }
          cl.push(b);
        }
      }
      const countOf = (t: BuildingType) => typeCountMap.get(t) ?? 0;
      const completedOf = (t: BuildingType) => completedByType.get(t) ?? [];
      const maxSol = this.getNationMaxSoldiers(nation.id);
      const myCarriers = counts.carrier;
      const myFarmers = counts.farmer;
      const myFishermen = counts.fisherman;
      const myLumbers = counts.lumberjack;
      const myMiners = counts.miner;
      const myMerchants = counts.merchant;

      // 過去1日（24時間）の食糧生産・消費量を集計（ver.0.28：人口×5基準）
      const cutoff = this.totalGameHours - 24;
      nation.foodProdEvents = (nation.foodProdEvents ?? []).filter((e) => e.hour >= cutoff);
      nation.foodConsEvents = (nation.foodConsEvents ?? []).filter((e) => e.hour >= cutoff);
      const prod1d = nation.foodProdEvents.reduce((s, e) => s + e.amount, 0);
      const consRaw1d = nation.foodConsEvents.reduce((s, e) => s + e.amount, 0);
      const cons1d = Math.max(pop * GAME_CONFIG.economy.foodConsumedPerPopPerDay, consRaw1d);
      const totalFoodAvail = nation.resources.food;
      const hasFoodSurplus =
        totalFoodAvail >= cons1d * 2.5 &&
        (prod1d >= cons1d * 1.2 || (this.totalGameHours < 30 && nation.resources.food >= 80));

      // 職業切替ヘルパー（24時間クールダウン＆最後の荷運びは保護）
      const jobCooldown = GAME_CONFIG.ai.jobSwitchCooldownHours;
      const canSwitchJob = (c: CitizenActor): boolean =>
        this.totalGameHours - (c.lastJobChangeHour ?? -999) >= jobCooldown;
      const assignJobWithCooldown = (c: CitizenActor, job: AssignableJob): void => {
        this.applyJobProfile(c, job);
        c.lastJobChangeHour = this.totalGameHours;
        this.syncCitizenHomesAndJobs();
      };
      const findWorkerForAssign = (allowCooldownOverride = false): CitizenActor | undefined => {
        const idle = this.citizens.find(
          (c) => c.nationId === nation.id && c.job === 'unemployed' && (allowCooldownOverride || canSwitchJob(c))
        );
        if (idle) return idle;
        const rec = this.citizens.find(
          (c) => c.nationId === nation.id && c.job === 'recruit' && (allowCooldownOverride || canSwitchJob(c))
        );
        if (rec) return rec;
        if (myCarriers > 1) {
          return this.citizens.find(
            (c) => c.nationId === nation.id && c.job === 'carrier' && (allowCooldownOverride || canSwitchJob(c))
          );
        }
        return undefined;
      };

      const buildWithFreeLumber = (): boolean => {
        const hadFree = !nation.freeLumberUsed;
        const prevWood = nation.resources!.wood;
        if (hadFree) {
          const ok = this.tryAiBuildStructure(nation, 'lumber');
          if (ok) {
            nation.resources!.wood = prevWood;
            nation.freeLumberUsed = true;
            this.tryAiConnectBuildingsByRoad(nation);
            this.pushEnemyActionLog(nation, '内政', '最初の無料枠で伐採所を計画配置で建設。');
          }
          return ok;
        }
        const ok = this.tryAiBuildStructure(nation, 'lumber');
        if (ok) {
          this.tryAiConnectBuildingsByRoad(nation);
          this.pushEnemyActionLog(nation, '内政', '木が不足しているため伐採所を計画配置で建設。');
        }
        return ok;
      };

      // ver.0.31：(0) ゲーム開始時は伐採所・石切場・兵舎・農場または漁港を1軒ずつ確保（資源上限を遵守）
      if (countOf('lumber') === 0) {
        if (buildWithFreeLumber()) continue;
      }
      if (countOf('quarry') === 0) {
        if (this.tryAiBuildStructure(nation, 'quarry')) {
          this.pushEnemyActionLog(nation, '内政', '初期インフラとして石切場を着工。');
          continue;
        }
      }
      if (countOf('barracks') === 0) {
        if (this.tryAiBuildStructure(nation, 'barracks')) {
          this.pushEnemyActionLog(nation, '内政', '初期インフラとして兵舎を着工。');
          continue;
        }
      }
      if (countOf('farm') === 0 && countOf('fishery') === 0) {
        if (this.tryAiBuildStructure(nation, 'farm') || this.tryAiBuildStructure(nation, 'fishery')) {
          this.pushEnemyActionLog(nation, '内政', '初期インフラとして食糧生産施設を着工。');
          continue;
        }
      }

      // ver.0.31：無職を0へ近づけるため、1回の判断で必要職へまとめて一括割当
      // 荷運び目標人数 = 資源生産施設数（農場＋伐採所＋石切場＋漁港）
      const desiredCarriers = Math.max(
        1,
        countOf('farm') + countOf('lumber') + countOf('quarry') + countOf('fishery')
      );
      let batchAssigned = 0;
      let batchChanged = false;
      const tryBatchAssign = (job: AssignableJob, need: number): void => {
        for (let k = 0; k < need; k++) {
          const w = this.citizens.find(
            (c) => c.nationId === nation.id && c.job === 'unemployed'
          );
          if (!w) break;
          this.applyJobProfile(w, job);
          w.lastJobChangeHour = this.totalGameHours;
          batchAssigned++;
          batchChanged = true;
        }
      };
      if (counts.unemployed > 0) {
        const neededL = Math.max(0, countOf('lumber') * GAME_CONFIG.economy.maxWorkersPerBuilding - myLumbers);
        const neededF = Math.max(0, completedOf('farm').length * GAME_CONFIG.economy.maxWorkersPerBuilding - myFarmers);
        const neededM = Math.max(0, completedOf('quarry').length * GAME_CONFIG.economy.maxWorkersPerBuilding - myMiners);
        const neededFi = Math.max(0, completedOf('fishery').length * 2 - myFishermen);
        const neededC = Math.max(0, desiredCarriers - myCarriers);
        if (neededL > 0) tryBatchAssign('lumberjack', neededL);
        if (neededF > 0) tryBatchAssign('farmer', neededF);
        if (neededM > 0) tryBatchAssign('miner', neededM);
        if (neededFi > 0) tryBatchAssign('fisherman', neededFi);
        if (neededC > 0) tryBatchAssign('carrier', neededC);
        if (GAME_CONFIG.ai.aiBuildMarketEnabled) {
          const neededMerch = Math.max(0, completedOf('market').length - myMerchants);
          if (neededMerch > 0) tryBatchAssign('merchant', neededMerch);
        }
        if (batchChanged) {
          this.syncCitizenHomesAndJobs();
          this.pushEnemyActionLog(
            nation,
            '内政',
            `無職解消のため各施設へ${batchAssigned}名をまとめて割り当て。`
          );
          continue;
        }
      }

      // 無職が0名かつ人手不足の建物が残っている場合は、民家を建てて移民を招く（食糧不足時は待機）
      const remainingWorkerNeed =
        Math.max(0, countOf('lumber') * GAME_CONFIG.economy.maxWorkersPerBuilding - myLumbers) +
        Math.max(0, completedOf('farm').length * GAME_CONFIG.economy.maxWorkersPerBuilding - myFarmers) +
        Math.max(0, completedOf('quarry').length * GAME_CONFIG.economy.maxWorkersPerBuilding - myMiners) +
        Math.max(0, completedOf('fishery').length * 2 - myFishermen) +
        Math.max(0, desiredCarriers - myCarriers);
      if (counts.unemployed === 0 && remainingWorkerNeed > 0) {
        if (
          pop + nation.immigrantQueue.length >= hCap &&
          !myBlds.some((b) => b.type === 'house' && !b.completed)
        ) {
          if (this.tryAiBuildStructure(nation, 'house')) {
            this.pushEnemyActionLog(nation, '内政', '人手不足のため移民受け入れ用の民家を着工。');
            continue;
          }
        }
        if (
          pop + nation.immigrantQueue.length < hCap &&
          nation.resources.food >= GAME_CONFIG.economy.immigrantFoodCost + Math.min(20, cons1d)
        ) {
          this.deductFromNationStorage(nation.id, 'food', GAME_CONFIG.economy.immigrantFoodCost);
          nation.immigrantQueue.push({
            id: `aiim_${this.trainingSeq++}`,
            remainingHours: GAME_CONFIG.economy.immigrantHours,
            totalHours: GAME_CONFIG.economy.immigrantHours,
          });
          this.pushEnemyActionLog(nation, '内政', '人手不足解消のため移住者を招待。');
          continue;
        }
      }

      if (GAME_CONFIG.ai.aiBuildWoodYardEnabled && !nation.freeWoodYardUsed && countOf('wood_yard') === 0) {
        const ok = this.tryAiBuildStructure(nation, 'wood_yard', { supplyExempt: true });
        if (ok) {
          nation.freeWoodYardUsed = true;
          this.pushEnemyActionLog(nation, '内政', '最初の無料枠で木材置き場を建設。');
          continue;
        }
      }
      if (GAME_CONFIG.ai.aiBuildStoneYardEnabled && !nation.freeStoneYardUsed && countOf('stone_yard') === 0) {
        const ok = this.tryAiBuildStructure(nation, 'stone_yard', { supplyExempt: true });
        if (ok) {
          nation.freeStoneYardUsed = true;
          this.pushEnemyActionLog(nation, '内政', '最初の無料枠で石材置き場を建設。');
          continue;
        }
      }

      // === ver.0.31：無職が人口の20%を超えた場合、防衛／不足資源生産／兵舎・鍛冶屋／兵科研究の4項目から依存関係を守り動的実行 ===
      if (pop > 0 && counts.unemployed / pop > 0.2 && this.map) {
        const rPersU: RulePersonality = nation.rulePersonality ?? '知将';
        const hasBarracks = countOf('barracks') > 0;
        const hasBlacksmith = countOf('blacksmith') > 0;
        const wrState = this.getWeaponResearchState(nation.id);
        const maxEraLvU = getEraDef(this.getNationEra(nation.id)).maxResearchLevel;
        const canResearchNext =
          hasBlacksmith &&
          completedOf('blacksmith').length > 0 &&
          wrState.queue.length === 0 &&
          ((wrState.levels.sword ?? 0) < maxEraLvU || (wrState.levels.bow ?? 0) < maxEraLvU);
        const expansionOrder = computeUnemployedExpansionOrder(rPersU, {
          underThreat: Boolean(nation.defendingActive || nation.invasionActive),
          lowFood: totalFoodAvail < cons1d * 2.5,
          lowWood: nation.resources.wood < 60,
          lowStone: nation.resources.stone < 45,
          hasBarracks,
          hasBlacksmith,
          canResearchNext,
          needsBarracksOrSmith: !hasBarracks || !hasBlacksmith,
        });
        let didExpand = false;
        for (const action of expansionOrder) {
          if (action === 'defense') {
            if (!hasBarracks || !hasBlacksmith) continue;
            if (soldiers + nation.trainingQueue.length < maxSol && totalFoodAvail >= GAME_CONFIG.military.foodCost) {
              if (this.tryAiTrainOrRecruit(nation, recruits, soldiers, maxSol)) {
                this.pushEnemyActionLog(nation, '内政', '無職増加に対し防衛力強化のため兵の訓練・徴募を実施。');
                didExpand = true;
                break;
              }
            }
            if (countOf('watchtower') < (GAME_CONFIG.buildingLimits.watchtower ?? 3)) {
              if (this.tryAiBuildStructure(nation, 'watchtower')) {
                this.pushEnemyActionLog(nation, '内政', '無職増加に対し防衛強化のため見張り台を着工。');
                didExpand = true;
                break;
              }
            }
            if (countOf('ballista') < (GAME_CONFIG.buildingLimits.ballista ?? 2)) {
              if (this.tryAiBuildStructure(nation, 'ballista')) {
                this.pushEnemyActionLog(nation, '内政', '無職増加に対し防衛強化のため大弩砲を着工。');
                didExpand = true;
                break;
              }
            }
          } else if (action === 'missingResource') {
            if (nation.resources.stone < 80 && countOf('quarry') < 3) {
              if (this.tryAiBuildStructure(nation, 'quarry')) {
                this.pushEnemyActionLog(nation, '内政', '無職増加・石材確保のため山麓・川沿いを優先し石切場を着工。');
                didExpand = true;
                break;
              }
            }
            if (nation.resources.wood < 80 && countOf('lumber') < 3) {
              if (buildWithFreeLumber()) {
                didExpand = true;
                break;
              }
            }
            if (totalFoodAvail < cons1d * 3.0) {
              if (this.tryAiBuildStructure(nation, 'farm')) {
                this.pushEnemyActionLog(nation, '内政', '無職増加・食糧確保のため農場を着工。');
                didExpand = true;
                break;
              }
              if (this.tryAiBuildStructure(nation, 'fishery')) {
                this.pushEnemyActionLog(nation, '内政', '無職増加・食糧確保のため漁港を着工。');
                didExpand = true;
                break;
              }
            }
          } else if (action === 'militaryInfra') {
            if (countOf('barracks') < 3 && this.tryAiBuildStructure(nation, 'barracks')) {
              this.pushEnemyActionLog(nation, '内政', '無職増加に対し軍備拡大のため兵舎を着工。');
              didExpand = true;
              break;
            }
            if (!hasBlacksmith && this.tryAiBuildStructure(nation, 'blacksmith')) {
              this.pushEnemyActionLog(nation, '内政', '無職増加に対し武器研究のため鍛冶屋を着工。');
              didExpand = true;
              break;
            }
          } else if (action === 'research') {
            if (this.tryAiBuildOrResearchBlacksmith(nation)) {
              didExpand = true;
              break;
            }
          }
        }
        if (didExpand) continue;
      }

      // === 最優先1：人口増加の維持（住宅上限の余裕確保＋積極的な移住者招致） ===
      if (nation.immigrantInvitedDay !== dayIndex) {
        nation.immigrantInvitedDay = dayIndex;
        nation.immigrantInvitedCount = 0;
      }
      const hasAnyFoodForPop = totalFoodAvail >= cons1d * 1.4;
      if (
        hasAnyFoodForPop &&
        pop >= hCap - GAME_CONFIG.ai.housingBuildMargin &&
        !myBlds.some((b) => b.type === 'house' && !b.completed)
      ) {
        if (this.tryAiBuildStructure(nation, 'house')) {
          this.pushEnemyActionLog(nation, '内政', '人口が上限に近づいたため、計画配置で民家を着工。');
          continue;
        }
      }
      if (
        hasAnyFoodForPop &&
        pop + nation.immigrantQueue.length < hCap &&
        (nation.immigrantInvitedCount ?? 0) < 3 &&
        nation.resources.food >= GAME_CONFIG.economy.immigrantFoodCost + Math.min(20, cons1d)
      ) {
        this.deductFromNationStorage(nation.id, 'food', GAME_CONFIG.economy.immigrantFoodCost);
        nation.immigrantInvitedCount = (nation.immigrantInvitedCount ?? 0) + 1;
        nation.immigrantQueue.push({
          id: `aiim_${this.trainingSeq++}`,
          remainingHours: GAME_CONFIG.economy.immigrantHours,
          totalHours: GAME_CONFIG.economy.immigrantHours,
        });
        this.pushEnemyActionLog(nation, '内政', '人口増加のため移住者を招待。');
        continue;
      }

      // === 最優先2：軍拡と兵力確保（兵舎増設＋剣/槍/弓兵の継続訓練） ===
      const rPers: RulePersonality = nation.rulePersonality ?? '知将';
      const rTable = GAME_CONFIG.ai.rulePersonalityTable[rPers];
      const capBldPos = capBld ? this.getBuildingWorldCenter(capBld) : null;
      const nearbyEnemyRamping =
        capBldPos !== null &&
        this.nations.some((other) => {
          if (other.id === nation.id || other.defeated) return false;
          const oCap = this.buildings.find((b) => b.nationId === other.id && b.type === 'capital');
          if (!oCap) return false;
          const oc = this.getBuildingWorldCenter(oCap);
          if (Math.hypot(oc.wx - capBldPos.wx, oc.wz - capBldPos.wz) > 95) return false;
          const oSoldiers = this.citizens.filter((c) => c.nationId === other.id && c.job === 'soldier').length;
          return oSoldiers >= Math.max(3, Math.ceil(pop * 0.2));
        });
      const needStoneWar = Boolean(nation.wallNoRockExpansionFailed);
      const soldierRatio = nearbyEnemyRamping || needStoneWar
        ? Math.min(0.65, rTable.buildupTargetRatio + 0.16)
        : Math.max(0.32, rTable.buildupTargetRatio);
      const desiredSoldiersRaw = Math.max(rTable.minSoldiers + 1, Math.round(pop * soldierRatio));
      const barracksDesired = Math.max(1, Math.min(4, Math.ceil(Math.max(pop, desiredSoldiersRaw) / rTable.barracksPerPop)));
      const hasMilitaryFoodReady =
        totalFoodAvail >= Math.max(GAME_CONFIG.military.foodCost, cons1d * 1.6);
      if (
        hasMilitaryFoodReady &&
        countOf('barracks') < barracksDesired &&
        (countOf('barracks') === 0 || soldiers + recruits + nation.trainingQueue.length >= maxSol - 1) &&
        !myBlds.some((b) => b.type === 'barracks' && !b.completed)
      ) {
        if (this.tryAiBuildStructure(nation, 'barracks')) {
          this.pushEnemyActionLog(
            nation,
            '内政',
            `軍拡目標（${desiredSoldiersRaw}名）のため兵舎（${countOf('barracks') + 1}軒目）を着工。`,
            '軍事力の増強と抑止力確保',
            `目標兵力${desiredSoldiersRaw}名に向けた兵舎拡張`,
            `軍拡優先方針に基づき兵舎を新設。`
          );
          continue;
        }
      }
      // ver.0.29：謀将・知将（質/研究重視）は鍛冶屋研究を兵数増設より優先的に推進
      if (rTable.soldierEmphasis === 'quality') {
        if (this.tryAiBuildOrResearchBlacksmith(nation)) {
          continue;
        }
      }
      const targetSoldiers = Math.min(maxSol, desiredSoldiersRaw);
      if (hasMilitaryFoodReady && soldiers + nation.trainingQueue.length < targetSoldiers) {
        if (this.tryAiTrainOrRecruit(nation, recruits, soldiers, maxSol)) {
          this.pushEnemyActionLog(
            nation,
            '内政',
            `兵力確保（現在${soldiers}/${targetSoldiers}名）のため兵士を訓練・配属。`,
            '軍事力の増強と抑止力確保',
            `均衡兵種（剣/槍/弓）での軍拡推進（現在${soldiers}/${targetSoldiers}名）`,
            `人口増加と並ぶ最優先事項として兵力を確保。`
          );
          continue;
        }
      }

      // === (1) 食糧安定：市場・漁港・沼地農場の運用 ===
      const farms = myBlds.filter((b) => b.type === 'farm');
      const completedFarms = farms.filter((b) => b.completed);
      const farmsUnderConstruction = farms.filter((b) => !b.completed).length;
      const fisheries = myBlds.filter((b) => b.type === 'fishery');
      const completedFisheries = fisheries.filter((b) => b.completed);
      // ver.0.26：食糧生産所の詰まり監視（80%以上が6時間継続→12時間ごとに再診断）
      const fullRatio = GAME_CONFIG.ai.foodBottleneckFullThresholdRatio;
      const farmOrFishNearFull = myBlds.some(
        (b) =>
          (b.type === 'farm' || b.type === 'fishery') &&
          b.completed &&
          b.storedAmount >= this.getBuildingLocalStorageCap(b) * fullRatio
      );
      if (farmOrFishNearFull) {
        if (nation.foodFullSinceHour == null) {
          nation.foodFullSinceHour = this.totalGameHours;
        }
        const fullDur = this.totalGameHours - nation.foodFullSinceHour;
        const sinceLastCheck = this.totalGameHours - (nation.foodBottleneckLastCheckHour ?? -999);
        if (
          fullDur >= GAME_CONFIG.ai.foodBottleneckDurationHours &&
          sinceLastCheck >= GAME_CONFIG.ai.foodBottleneckRecheckHours
        ) {
          nation.foodBottleneckLastCheckHour = this.totalGameHours;
          const foodStorageRatio = caps.food > 0 ? nation.resources.food / caps.food : 0;
          if (foodStorageRatio >= fullRatio) {
            const reserveTarget =
              pop *
              GAME_CONFIG.ai.foodConsumptionPerPopPerDayEstimate *
              GAME_CONFIG.ai.foodStorageReserveDaysTarget;
            if (caps.food < reserveTarget) {
              if (this.tryAiBuildStructure(nation, 'warehouse')) {
                this.pushEnemyActionLog(nation, '内政', '食糧保管上限が不足しているため倉庫を増設。');
                continue;
              }
            } else if (
              pop + nation.immigrantQueue.length < hCap &&
              nation.resources.food >= GAME_CONFIG.economy.immigrantFoodCost
            ) {
              this.deductFromNationStorage(nation.id, 'food', GAME_CONFIG.economy.immigrantFoodCost);
              nation.immigrantQueue.push({
                id: `aiim_${this.trainingSeq++}`,
                remainingHours: GAME_CONFIG.economy.immigrantHours,
                totalHours: GAME_CONFIG.economy.immigrantHours,
              });
              this.pushEnemyActionLog(nation, '内政', '余剰食糧を消費して移住者を招待。');
              continue;
            } else if (this.tryAiTrainOrRecruit(nation, recruits, soldiers, maxSol)) {
              this.pushEnemyActionLog(nation, '内政', '余剰食糧を消費して兵士を訓練。');
              continue;
            }
          } else {
            const boostCutoff = this.totalGameHours - GAME_CONFIG.ai.foodBottleneckRecheckHours;
            nation.foodCarrierBoostHours = (nation.foodCarrierBoostHours ?? []).filter((h) => h >= boostCutoff);
            if (nation.foodCarrierBoostHours.length < GAME_CONFIG.ai.foodBottleneckMaxCarriersPer12h) {
              const w =
                this.citizens.find((c) => c.nationId === nation.id && c.job === 'unemployed' && canSwitchJob(c)) ??
                this.citizens.find((c) => c.nationId === nation.id && c.job === 'recruit' && canSwitchJob(c));
              if (w) {
                assignJobWithCooldown(w, 'carrier');
                nation.foodCarrierBoostHours.push(this.totalGameHours);
                this.pushEnemyActionLog(nation, '内政', '食糧生産所の詰まり解消のため荷運びを1名増員。');
                continue;
              }
            }
          }
        }
      } else {
        nation.foodFullSinceHour = null;
      }

      // ver.0.34：青銅器時代(Era 2)以降で市場・商人を積極運用（交易・金貨収入の基盤）
      if (GAME_CONFIG.ai.aiBuildMarketEnabled && isBuildingUnlockedInEra('market', this.getNationEra(nation.id))) {
        const markets = myBlds.filter((b) => b.type === 'market');
        const completedMarkets = markets.filter((b) => b.completed);
        if ((farms.length >= 1 || fisheries.length >= 1) && markets.length === 0) {
          if (this.tryAiBuildStructure(nation, 'market')) {
            this.pushEnemyActionLog(nation, '内政', '交易と商いのため市場を建設。');
            continue;
          }
        }
        if (completedMarkets.length > 0 && myMerchants === 0) {
          const w = findWorkerForAssign();
          if (w) {
            this.applyJobProfile(w, 'merchant');
            this.syncCitizenHomesAndJobs();
            continue;
          }
        }
      }
      void myMerchants;

      if (completedFisheries.length * 2 > myFishermen) {
        const w = findWorkerForAssign();
        if (w) {
          this.applyJobProfile(w, 'fisherman');
          this.syncCitizenHomesAndJobs();
          this.pushEnemyActionLog(nation, '内政', '漁港を稼働させるため漁師を割り当て。');
          continue;
        }
      }
      const foodLowByStats =
        nation.resources.food < cons1d * 2.5 || prod1d < cons1d * 1.2 || (farms.length === 0 && fisheries.length === 0);
      if (foodLowByStats) {
        const maxF = farms.length * GAME_CONFIG.economy.maxWorkersPerBuilding;
        const neededF = completedFarms.length * GAME_CONFIG.economy.maxWorkersPerBuilding - myFarmers;
        if (neededF > 0) {
          // ver.0.29：農夫は必要人数分をまとめて割り当て、開発速度を向上
          let assignedF = 0;
          for (let k = 0; k < neededF; k++) {
            const w = findWorkerForAssign(true);
            if (!w) break;
            this.applyJobProfile(w, 'farmer');
            w.lastJobChangeHour = this.totalGameHours;
            assignedF++;
          }
          if (assignedF > 0) {
            this.syncCitizenHomesAndJobs();
            this.pushEnemyActionLog(nation, '内政', `農場の必要人数に合わせて農夫を${assignedF}名まとめて割り当て。`);
            continue;
          }
        } else if (farmsUnderConstruction === 0 && myFarmers >= maxF) {
          if (this.tryAiBuildStructure(nation, 'farm')) {
            this.pushEnemyActionLog(nation, '内政', '沼地へ農場を建設。');
            continue;
          }
        }
        if (fisheries.length < (getBuildingLimit('fishery', this.getNationEra(nation.id)) ?? 2)) {
          if (this.tryAiBuildStructure(nation, 'fishery')) {
            this.pushEnemyActionLog(nation, '内政', '海岸へ漁港を建設。');
            continue;
          }
        }
      }

      // (2) 木材不足時の伐採所・木こり（まとめて割当）
      if (nation.resources.wood < 45) {
        const maxL = countOf('lumber') * GAME_CONFIG.economy.maxWorkersPerBuilding;
        const neededL = maxL - myLumbers;
        if (neededL > 0) {
          let assignedL = 0;
          for (let k = 0; k < neededL; k++) {
            const w = findWorkerForAssign(true);
            if (!w) break;
            this.applyJobProfile(w, 'lumberjack');
            w.lastJobChangeHour = this.totalGameHours;
            assignedL++;
          }
          if (assignedL > 0) {
            this.syncCitizenHomesAndJobs();
            this.pushEnemyActionLog(nation, '内政', `木材確保のため木こりを${assignedL}名まとめて割り当て。`);
            continue;
          }
        }
        if (countOf('lumber') < 3 && buildWithFreeLumber()) continue;
      }

      // (3) 仕様書12：必要な分だけ倉庫建設
      const warehouseCount = countOf('warehouse');
      const maxNeededWarehouses = Math.max(1, Math.floor(pop / 25) + 1);
      const hasConstructingWarehouse = myBlds.some((b) => b.type === 'warehouse' && !b.completed);
      const coreBuilt = (farms.length >= 1 || fisheries.length >= 1) && countOf('lumber') >= 1 && countOf('house') >= 1;
      const realResourceNearFull =
        (caps.food > 0 && nation.resources.food >= caps.food * 0.95) ||
        (caps.wood > 0 && nation.resources.wood >= caps.wood * 0.95) ||
        (caps.stone > 0 && nation.resources.stone >= caps.stone * 0.95);
      if (coreBuilt && !hasConstructingWarehouse && warehouseCount < maxNeededWarehouses && realResourceNearFull) {
        if (this.tryAiBuildStructure(nation, 'warehouse')) {
          this.pushEnemyActionLog(nation, '内政', '資材の保管場所が逼迫したため倉庫を建設。');
          continue;
        }
      }

      // === 最優先3：防衛施設の積極建設（石切場→城壁・城門・見張り台・バリスタ・木柵・辻番所） ===
      if (pop >= 12 && this.map) {
        const quarryCount = countOf('quarry');
        if (quarryCount === 0) {
          if (this.tryAiBuildStructure(nation, 'quarry')) {
            this.pushEnemyActionLog(nation, '内政', '防衛施設用の石材を確保するため石切場を建設。');
            continue;
          } else if (countOf('office') < 2) {
            if (this.tryAiBuildStructure(nation, 'office')) {
              this.pushEnemyActionLog(nation, '内政', '岩場や防衛区画へ領土を広げるため役所を建設。');
              continue;
            } else {
              nation.wallNoRockExpansionFailed = true;
            }
          } else {
            nation.wallNoRockExpansionFailed = true;
          }
        }
        if (quarryCount > 0 && myMiners === 0) {
          const w = findWorkerForAssign();
          if (w) {
            this.applyJobProfile(w, 'miner');
            this.syncCitizenHomesAndJobs();
            this.pushEnemyActionLog(nation, '内政', '防衛施設用の石材を掘るため石工を割り当て。');
            continue;
          }
        }

        // 見張り台（最大3）・バリスタ（最大2）を優先して防衛線に配置
        const natEraNow = this.getNationEra(nation.id);
        const wtStone = getEraInitialBuildCost('watchtower', natEraNow).stone ?? 50;
        const balStone = getEraInitialBuildCost('ballista', natEraNow).stone ?? 100;
        if (
          countOf('watchtower') < (getBuildingLimit('watchtower', natEraNow) ?? 3) &&
          nation.resources.stone >= wtStone
        ) {
          if (this.tryAiBuildStructure(nation, 'watchtower')) {
            this.pushEnemyActionLog(nation, '内政', '弓兵の高台迎撃のため見張り台を建設。');
            continue;
          }
        }
        if (
          countOf('ballista') < (getBuildingLimit('ballista', natEraNow) ?? 2) &&
          nation.resources.stone >= balStone
        ) {
          if (this.tryAiBuildStructure(nation, 'ballista')) {
            this.pushEnemyActionLog(nation, '内政', '拠点防衛のため大弩砲を建設。');
            continue;
          }
        }

        // 城壁・城門リングの建設（石器時代[Era 1]以降・地形要害に噛み合わせた合理的な築城）
        if (nation.townPlan && isBuildingUnlockedInEra('wall', natEraNow)) {
          const plan = nation.townPlan;
          const unbuiltWalls = plan.walls.filter((w) => !w.built);
          if (unbuiltWalls.length > 0) {
            if (!plan.wallActive && nation.resources.stone >= 40) {
              plan.wallActive = true;
              const enemies = this.nations
                .filter((n) => n.id !== nation.id && !n.defeated)
                .map((n) => {
                  const ec = this.buildings.find((b) => b.nationId === n.id && b.type === 'capital');
                  return ec ? { id: n.id, cx: ec.originX + 2, cz: ec.originZ + 2 } : null;
                })
                .filter((x): x is { id: number; cx: number; cz: number } => x !== null);
              const ring = computeWallRingForPlan(
                this.map,
                plan,
                enemies,
                false,
                this.buildings,
                nation.id,
                natEraNow
              );
              plan.walls = ring.walls;
              plan.wallStoneRequired = ring.totalStone;
              this.pushEnemyActionLog(nation, '内政', '天然の要害を活かしつつ敵正面から城壁・城門の防衛線を着工。');
            }
            if (plan.wallActive) {
              const nextW = plan.walls.find((w) => !w.built);
              if (nextW) {
                const effKind: BuildingType =
                  nextW.kind === 'gate_large' && !isBuildingUnlockedInEra('gate_large', natEraNow)
                    ? 'gate_small'
                    : nextW.kind;
                const wCfg = GAME_CONFIG.buildings[effKind];
                const wSizeX = wCfg.sizeX ?? wCfg.size;
                const wSizeZ = wCfg.sizeZ ?? wCfg.size;
                const wSpan = getBuildingWorldSpan(effKind, wCfg.size, nextW.rotation, wSizeX, wSizeZ);
                const wCost = getEraInitialBuildCost(effKind, natEraNow);
                const costS = wCost.stone ?? 10;
                const costW = wCost.wood ?? 0;

                let footprintClear = true;
                let baseH = -1;
                for (let dz = 0; dz < wSpan.spanZ && footprintClear; dz++) {
                  for (let dx = 0; dx < wSpan.spanX && footprintClear; dx++) {
                    const bx = nextW.tx + dx;
                    const bz = nextW.tz + dz;
                    if (!inBounds(bx, bz, this.map.size)) {
                      footprintClear = false;
                      break;
                    }
                    const t = this.map.tiles[getTileIndex(bx, bz, this.map.size)];
                    if (
                      t.buildingId !== null ||
                      t.biome === 'water' ||
                      t.isRiver ||
                      t.biome === 'swamp' ||
                      this.isMountainOrSnowTile(t)
                    ) {
                      footprintClear = false;
                      break;
                    }
                    if (baseH < 0) baseH = t.height;
                    else if (Math.abs(t.height - baseH) > 0.05) footprintClear = false;
                  }
                }

                if (
                  footprintClear &&
                  nation.resources.stone >= costS &&
                  nation.resources.wood >= costW
                ) {
                  if (costS > 0) this.deductFromNationStorage(nation.id, 'stone', costS);
                  if (costW > 0) this.deductFromNationStorage(nation.id, 'wood', costW);
                  const wid = `ai_${nation.id}_${effKind}_${this.buildingSeq++}`;
                  for (let dz = 0; dz < wSpan.spanZ; dz++) {
                    for (let dx = 0; dx < wSpan.spanX; dx++) {
                      const t = this.map.tiles[getTileIndex(nextW.tx + dx, nextW.tz + dz, this.map.size)];
                      t.buildingId = wid;
                    }
                  }
                  this.terrainVisuals?.clearDecorInRect(nextW.tx, nextW.tz, Math.max(wSpan.spanX, wSpan.spanZ));
                  const wStats = getEraBuildingStats(effKind, natEraNow);
                  const eraBonusW = this.getNationEraBonus(nation.id);
                  const effMaxHpW = Math.round(wStats.maxHp * eraBonusW.buildingHpMult);
                  const effBuildHoursW = Number((getEraInitialBuildHours(effKind, natEraNow) * eraBonusW.buildTimeMult).toFixed(2));
                  const halfMap = this.map.size / 2;
                  const wallMask =
                    effKind === 'wall' ? this.computeWallMaskAt(nextW.tx, nextW.tz, nation.id) : 0;
                  const inst: BuildingInstance = {
                    id: wid,
                    type: effKind,
                    nationId: nation.id,
                    originX: nextW.tx,
                    originZ: nextW.tz,
                    size: wCfg.size,
                    sizeX: wSizeX,
                    sizeZ: wSizeZ,
                    rotation: nextW.rotation,
                    baseHeight: Math.max(GAME_CONFIG.map.seaLevel, baseH),
                    hp: effMaxHpW,
                    maxHp: effMaxHpW,
                    progressHours: 0,
                    totalBuildHours: effBuildHoursW,
                    completed: false,
                    productionTimerHours: 0,
                    storedResource: null,
                    storedAmount: 0,
                    activeTreeId: null,
                    activeTreeProgressHours: 0,
                    regrowthTimerHours: 0,
                    wallMask,
                    era: natEraNow,
                    suppliedResources: { wood: 0, stone: 0 },
                    supplyExempt: true,
                  };
                  const scaffold = buildScaffolding(wSpan.spanX, this.sharedMats, wSpan.spanZ, natEraNow);
                  scaffold.position.set(
                    nextW.tx + wSpan.spanX / 2 - halfMap,
                    inst.baseHeight,
                    nextW.tz + wSpan.spanZ / 2 - halfMap
                  );
                  this.tagBuildingMeshes(scaffold, wid);
                  this.buildingGroup.add(scaffold);
                  this.buildingMeshes.set(wid, scaffold);
                  this.buildings.push(inst);
                  this.buildingByIdMap.set(wid, inst);
                  nextW.built = true;
                  continue;
                } else if (!footprintClear) {
                  nextW.built = true;
                }
              }
            }
          }
          if (nation.wallNoRockExpansionFailed) {
            const richNat = this.nations.find(
              (o) =>
                o.id !== nation.id &&
                !o.defeated &&
                ((o.resources?.stone ?? 0) >= 20 ||
                  this.buildings.some((b) => b.nationId === o.id && b.type === 'quarry'))
            );
            nation.stoneTargetNationId = richNat?.id ?? null;
          }
        }

      }

      // === 余剰建物の安全整理（宮廷・最後の伐採所・最後の市場を保護＆24h間隔） ===
      if (coreBuilt) {
        const spotCooldown = GAME_CONFIG.ai.demolishSpotCooldownHours;
        nation.demolishedSpots = (nation.demolishedSpots ?? []).filter((s) => s.untilHour > this.totalGameHours);
        if (countOf('quarry') > 1) {
          const emptyQuarry = completedOf('quarry').find(
            (q) =>
              q.storedAmount <= 0 &&
              this.terrainVisuals &&
              this.terrainVisuals.countRocksInRadius(q.originX, q.originZ, q.size, GAME_CONFIG.economy.quarryRadius) === 0
          );
          if (
            emptyQuarry &&
            !nation.demolishedSpots.some(
              (s) => Math.abs(s.tx - emptyQuarry.originX) <= 2 && Math.abs(s.tz - emptyQuarry.originZ) <= 2
            )
          ) {
            nation.demolishedSpots.push({
              tx: emptyQuarry.originX,
              tz: emptyQuarry.originZ,
              untilHour: this.totalGameHours + spotCooldown,
            });
            this.destroyBuilding(emptyQuarry, nation.id);
            this.pushEnemyActionLog(nation, '内政', '周囲に岩がない余剰石切場を整理。');
            continue;
          }
        }
      }

      // 計画スロットに空きがない場合は役所で拡張
      if (nation.townPlan && pop >= 14) {
        const freeHouses = nation.townPlan.slots.filter((s) => !s.builtBuildingId && s.buildingType === 'house').length;
        if (freeHouses === 0 && countOf('office') < 3 && nation.resources.wood >= (GAME_CONFIG.buildings.office.cost.wood ?? 120)) {
          if (this.tryAiBuildStructure(nation, 'office')) {
            this.pushEnemyActionLog(nation, '内政', '区画が埋まったため役所で領土と道を拡張。');
            continue;
          }
        }
      }

      // 防衛や余剰時にも無理なく民家を先回り増設
      if (hasFoodSurplus && countOf('house') < Math.ceil(pop / 3) + 1 && nation.resources.wood >= 90) {
        if (this.tryAiBuildStructure(nation, 'house')) {
          this.pushEnemyActionLog(nation, '内政', '将来の人口増加に備えて民家を建設。');
          continue;
        }
      }

      nation.lastActionText = '計画に沿って貯蓄・整備';
    }
  }

  // === 仕様書11：視界・発見（白い枠）・位置共有・城門開閉・視界コーン ===

  private updateVisionAndSpotting(dtSim: number, dtHours: number): void {
    if (!this.map) return;
    // 毎ステップの残り時間減算と白い枠同期
    for (const c of this.citizens) {
      if (c.spottedTimerHours > 0) c.spottedTimerHours = Math.max(0, c.spottedTimerHours - dtHours);
      if (c.spotterTimerHours > 0) c.spotterTimerHours = Math.max(0, c.spotterTimerHours - dtHours);
      const showFrame = c.rig.root.visible && (c.spottedTimerHours > 0 || c.spotterTimerHours > 0);
      if (showFrame) {
        if (!c.spotFrameMesh) {
          c.spotFrameMesh = new THREE.LineSegments(this.spotFrameGeo, this.spotFrameMat);
          c.spotFrameMesh.renderOrder = 8;
          this.actorGroup.add(c.spotFrameMesh);
        }
        c.spotFrameMesh.visible = true;
        c.spotFrameMesh.position.set(
          c.rig.root.position.x,
          c.rig.root.position.y + 0.69,
          c.rig.root.position.z
        );
      } else if (c.spotFrameMesh) {
        c.spotFrameMesh.visible = false;
      }

      // 兵士は首を左右±60度で自然に警戒スイープ
      if (c.job === 'soldier' && c.rig.root.visible && c.spottedTimerHours <= 0 && c.spotterTimerHours <= 0) {
        c.headSweepPhase += dtSim * GAME_CONFIG.vision.soldierHeadSweepSpeed;
        c.headYawTarget = Math.sin(c.headSweepPhase) * HEAD_MAX_YAW_RAD * 0.72;
        c.headYaw = THREE.MathUtils.damp(c.headYaw, c.headYawTarget, 3.0, dtSim);
        c.rig.setHeadYaw(c.headYaw);
      }
    }

    const map = this.map;
    if (!map) return;
    if (!this.visionSweepDueThisFrame) return;
    this.visionSweepDueThisFrame = false;

    const halfFov = THREE.MathUtils.degToRad(this.numCheat('visionAngleDeg', GAME_CONFIG.vision.angleDeg, 0) * 0.5);
    const baseRange = this.numCheat('visionRange', GAME_CONFIG.vision.range, 0);
    const maxVisionRange = baseRange * 2.0; // ver.0.30：弓Lv3の視界2倍に対応
    const spotDur = this.numCheat('spotDurationHours', GAME_CONFIG.vision.spotDurationHours, 0);
    const alertRadius = this.numCheat('spotAlertRadius', GAME_CONFIG.vision.spotAlertRadius, 0);
    const soldiers = this.citizens.filter((c) => c.job === 'soldier' && c.rig.root.visible);

    for (const nat of this.nations) {
      if (nat.isPlayer) continue;
      if (!nat.seenEnemySoldiers) nat.seenEnemySoldiers = {};
    }

    // 仕様書15：兵士空間グリッド（近傍セルのみ視界判定・75度＋subcell遮蔽は維持）
    this.rebuildSoldierGrid(soldiers);
    const cellSz = this.SOLDIER_GRID_CELL;
    const cellSpan = Math.max(1, Math.ceil(Math.max(maxVisionRange, alertRadius) / cellSz));

    this.measureVision(() => {
      for (let i = 0; i < soldiers.length; i++) {
        const a = soldiers[i];
        const range = this.getSoldierVisionRange(a);
        const aX = a.rig.root.position.x;
        const aZ = a.rig.root.position.z;
        const lookYaw = a.rig.root.rotation.y + a.headYaw;
        const gx = Math.floor(aX / cellSz);
        const gz = Math.floor(aZ / cellSz);

        for (let dz = -cellSpan; dz <= cellSpan; dz++) {
          for (let dxC = -cellSpan; dxC <= cellSpan; dxC++) {
            const bucket = this.soldierGrid.get(((gx + dxC + 256) << 10) | (gz + dz + 256));
            if (!bucket) continue;
            for (let bi = 0; bi < bucket.length; bi++) {
              const b = bucket[bi];
              if (b === a || a.nationId === b.nationId) continue;
              const dx = b.rig.root.position.x - aX;
              const dzB = b.rig.root.position.z - aZ;
              const dist = Math.hypot(dx, dzB);
              if (dist > range) continue;
              const ang = Math.atan2(dx, dzB);
              if (Math.abs(normalizeAngle(ang - lookYaw)) > halfFov) continue;
              if (
                !hasLineOfSightSubcell(
                  map,
                  this.buildingByIdMap,
                  aX,
                  aZ,
                  b.rig.root.position.x,
                  b.rig.root.position.z,
                  this.isOwnerAtWar
                )
              ) {
                continue;
              }
              a.spotterTimerHours = spotDur;
              b.spottedTimerHours = spotDur;
              a.lastSeenEnemyX = b.rig.root.position.x;
              a.lastSeenEnemyZ = b.rig.root.position.z;
              a.hasLastSeenEnemy = true;

              const aNat = this.nations.find((n) => n.id === a.nationId);
              if (aNat && !aNat.isPlayer) {
                if (!aNat.seenEnemySoldiers) aNat.seenEnemySoldiers = {};
                const dayIdx = Math.floor(this.totalGameHours / 24);
                const prevSeen = aNat.seenEnemySoldiers[b.nationId];
                aNat.seenEnemySoldiers[b.nationId] = {
                  count: prevSeen && prevSeen.day === dayIdx ? prevSeen.count + 1 : 1,
                  day: dayIdx,
                };
              }

              // 半径 alertRadius 以内の味方へ共有（空間グリッド参照）
              for (let adz = -cellSpan; adz <= cellSpan; adz++) {
                for (let adx = -cellSpan; adx <= cellSpan; adx++) {
                  const ab = this.soldierGrid.get(((gx + adx + 256) << 10) | (gz + adz + 256));
                  if (!ab) continue;
                  for (let ak = 0; ak < ab.length; ak++) {
                    const ally = ab[ak];
                    if (ally.nationId !== a.nationId || ally === a) continue;
                    if (Math.hypot(ally.rig.root.position.x - aX, ally.rig.root.position.z - aZ) <= alertRadius) {
                      ally.lastSeenEnemyX = b.rig.root.position.x;
                      ally.lastSeenEnemyZ = b.rig.root.position.z;
                      ally.hasLastSeenEnemy = true;
                    }
                  }
                }
              }
            }
          }
        }
      }
    });
  }

  private updateGateDoors(dtSim: number): void {
    for (const b of this.buildings) {
      if (!b.completed || (b.type !== 'gate_small' && b.type !== 'gate_large')) continue;
      const atWar = this.isOwnerAtWar(b.nationId);
      let open = !atWar;
      if (atWar) {
        const bc = this.getBuildingWorldCenter(b);
        for (const c of this.citizens) {
          if (c.nationId !== b.nationId || !c.rig.root.visible) continue;
          if (Math.hypot(c.rig.root.position.x - bc.wx, c.rig.root.position.z - bc.wz) <= 1.8) {
            open = true;
            break;
          }
        }
      }
      b.gateOpen = open;
      const mesh = this.buildingMeshes.get(b.id);
      if (mesh) updateGateDoorVisual(mesh, open, dtSim);
    }
  }

  private updateSelectedVisionCone(): void {
    if (!this.visionConeMesh || !this.map) return;
    if (!this.selectedCitizenId || this.screen !== 'playing') {
      this.visionConeMesh.visible = false;
      return;
    }
    const sel = this.citizens.find((c) => c.id === this.selectedCitizenId);
    if (!sel || !sel.rig.root.visible) {
      this.visionConeMesh.visible = false;
      return;
    }
    const ox = sel.rig.root.position.x;
    const oz = sel.rig.root.position.z;
    const oy = sel.rig.root.position.y + 0.14;
    const lookYaw = sel.rig.root.rotation.y + sel.headYaw;
    const halfFov = THREE.MathUtils.degToRad(GAME_CONFIG.vision.angleDeg * 0.5);
    const maxDist = GAME_CONFIG.vision.range;
    const segs = 20;
    const positions = new Float32Array(segs * 9);
    for (let i = 0; i < segs; i++) {
      const a0 = lookYaw - halfFov + (i / segs) * halfFov * 2;
      const a1 = lookYaw - halfFov + ((i + 1) / segs) * halfFov * 2;
      const d0 = castVisionRayDistance(this.map, this.buildingByIdMap, ox, oz, a0, maxDist, this.isOwnerAtWar);
      const d1 = castVisionRayDistance(this.map, this.buildingByIdMap, ox, oz, a1, maxDist, this.isOwnerAtWar);
      const base = i * 9;
      positions[base] = ox;
      positions[base + 1] = oy;
      positions[base + 2] = oz;
      positions[base + 3] = ox + Math.sin(a0) * d0;
      positions[base + 4] = oy;
      positions[base + 5] = oz + Math.cos(a0) * d0;
      positions[base + 6] = ox + Math.sin(a1) * d1;
      positions[base + 7] = oy;
      positions[base + 8] = oz + Math.cos(a1) * d1;
    }
    const geo = this.visionConeMesh.geometry;
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.computeBoundingSphere();
    this.visionConeMesh.visible = true;
  }

  // === 固定時間刻みシミュレーション（全速度統一・停止時は完全停止） ===

  private stepSimulation(dtSim: number, dtHours: number): void {
    this.updateFx(dtSim);

    this.popAnimations.forEach((t, id) => {
      const next = Math.min(1, t + dtSim * 3.8);
      const mesh = this.buildingMeshes.get(id);
      if (mesh) {
        const s =
          next < 0.7 ? 0.65 + (next / 0.7) * 0.43 : 1.08 - ((next - 0.7) / 0.3) * 0.08;
        mesh.scale.set(1, s, 1);
      }
      if (next >= 1) {
        this.popAnimations.delete(id);
        if (mesh) mesh.scale.set(1, 1, 1);
      } else {
        this.popAnimations.set(id, next);
      }
    });

    if (this.screen !== 'playing' || this.victory || this.defeat || !this.hasPlayerCapital()) return;

    this.totalGameHours += dtHours;
    this.simClockSec += dtSim;
    if (this.boostCooldownHours > 0) {
      this.boostCooldownHours = Math.max(0, this.boostCooldownHours - dtHours);
    }
    for (let i = this.worldPopups.length - 1; i >= 0; i--) {
      this.worldPopups[i].ageSec += dtSim;
      if (this.worldPopups[i].ageSec >= this.worldPopups[i].ttlSec) {
        this.worldPopups.splice(i, 1);
      } else {
        this.labelsDirty = true;
      }
    }
    for (let i = this.marketSalePopups.length - 1; i >= 0; i--) {
      this.marketSalePopups[i].ageSec += dtSim;
      if (this.marketSalePopups[i].ageSec >= this.marketSalePopups[i].durationSec) {
        this.marketSalePopups.splice(i, 1);
      }
    }
    this.periodicRescueTimerHours += dtHours;
    if (this.periodicRescueTimerHours >= 0.75) {
      this.periodicRescueTimerHours = 0;
      this.rescueTrappedCitizens();
    }
    // 仕様書9：情報更新（視界10マス）・現場判断（1分ごと）・戦争更新（60秒制限）
    this.intelUpdateAccumHours += dtHours;
    if (this.intelUpdateAccumHours >= 0.15) {
      this.intelUpdateAccumHours = 0;
      this.measurePerf('aiNations', () => {
        this.updateNationIntel();
      });
    }
    this.fieldJudgmentAccumHours += dtHours;
    if (this.fieldJudgmentAccumHours >= GAME_CONFIG.ai.fieldJudgmentIntervalHours) {
      this.fieldJudgmentAccumHours = 0;
      this.measurePerf('aiNations', () => {
        this.measureVision(() => {
          this.stepFieldJudgment();
        });
      });
    }
    void this.maybeRequestWarUpdate();
    this.stepScouts(dtSim, dtHours);

    const dayIndex = Math.floor(this.totalGameHours / 24);
    if (dayIndex > this.lastCompletedDayIndex) {
      const completedDays = dayIndex - this.lastCompletedDayIndex;
      const dGold = Math.round(
        this.resources.gold - this.dayStartResources.gold + this.dayConstructionSpent.gold
      );
      const dFood = Math.round(
        this.resources.food - this.dayStartResources.food + this.dayConstructionSpent.food
      );
      const dWood = Math.round(
        this.resources.wood - this.dayStartResources.wood + this.dayConstructionSpent.wood
      );
      const dStone = Math.round(
        this.resources.stone - this.dayStartResources.stone + this.dayConstructionSpent.stone
      );
      const tCfg = GAME_CONFIG.time;
      for (let d = 0; d < completedDays; d++) {
        const doneDayIdx = this.lastCompletedDayIndex + d;
        const doneDay = (doneDayIdx % tCfg.daysPerMonth) + 1;
        const doneMonth = (Math.floor(doneDayIdx / tCfg.daysPerMonth) % tCfg.monthsPerYear) + 1;
        this.dailyResourceNetHistory.push({
          gold: d === 0 ? dGold : 0,
          food: d === 0 ? dFood : 0,
          wood: d === 0 ? dWood : 0,
          stone: d === 0 ? dStone : 0,
          month: doneMonth,
          day: doneDay,
        });
      }
      if (this.dailyResourceNetHistory.length > 30) {
        this.dailyResourceNetHistory = this.dailyResourceNetHistory.slice(-30);
      }
      this.dayStartResources = {
        gold: this.resources.gold,
        food: this.resources.food,
        wood: this.resources.wood,
        stone: this.resources.stone,
      };
      this.dayConstructionSpent = { gold: 0, food: 0, wood: 0, stone: 0 };
      this.lastCompletedDayIndex = dayIndex;
      // ver.0.29：食糧消費は checkMealConsumption() で 8時・12時・21時に実行
      this.applyDailyWoodYardSpeedup(dayIndex, completedDays);
      // ver.0.31：自然道路形成の定期評価を廃止
      // ver.0.30：2日に1回、山性の岩50個・水源性の岩60個を上限（各300）まで新規生成
      if (this.terrainVisuals && this.map) {
        const waterSpawnPer2 = Math.max(0, Math.round(GAME_CONFIG.economy.rockWaterSpawnPer2Days ?? 60));
        const mountainSpawnPer2 = Math.max(0, Math.round(GAME_CONFIG.economy.rockMountainSpawnPer2Days ?? 50));
        const waterCap = Math.max(0, Math.round(this.numCheat('rockWaterCap', GAME_CONFIG.economy.rockWaterCap)));
        const mountainCap = Math.max(0, Math.round(this.numCheat('rockMountainCap', GAME_CONFIG.economy.rockMountainCap)));
        const startDay = dayIndex - completedDays + 1;
        let spawnTriggers = 0;
        for (let d = startDay; d <= dayIndex; d++) {
          if (d > 0 && d % 2 === 0) spawnTriggers++;
        }
        if (spawnTriggers > 0) {
          const blockedTiles = new Set<number>();
          const mSize = this.map.size;
          for (const b of this.buildings) {
            const doorTiles = getGateDoorwayTiles(b, mSize);
            for (const dt of doorTiles) {
              if (inBounds(dt.tx, dt.tz, mSize)) blockedTiles.add(dt.tz * mSize + dt.tx);
            }
            const span = getBuildingWorldSpan(b.type, b.size, b.rotation, b.sizeX, b.sizeZ);
            for (let dz = -1; dz <= span.spanZ; dz++) {
              for (let dx = -1; dx <= span.spanX; dx++) {
                const bx = b.originX + dx;
                const bz = b.originZ + dz;
                if (inBounds(bx, bz, mSize)) {
                  if (b.type === 'farm' || dx === -1 || dz === -1 || dx === span.spanX || dz === span.spanZ) {
                    if (b.type === 'farm' || dz === span.spanZ || dz === -1) {
                      blockedTiles.add(bz * mSize + bx);
                    }
                  }
                }
              }
            }
          }
          const isRockSpawnBlocked = (tx: number, tz: number) => blockedTiles.has(tz * mSize + tx);
          for (let s = 0; s < spawnTriggers; s++) {
            this.terrainVisuals.spawnDailyRocks(
              waterSpawnPer2,
              mountainSpawnPer2,
              waterCap,
              mountainCap,
              isRockSpawnBlocked
            );
          }
        }
      }
      this.snapshotDirty = true;
    }

    // 仕様書15：オートセーブ（指定間隔ごと・非同期・操作を妨げない）
    if (
      !this.autosaving &&
      this.autosaveIntervalHours > 0 &&
      this.totalGameHours - this.lastAutosaveGameHours >= this.autosaveIntervalHours
    ) {
      this.lastAutosaveGameHours = this.totalGameHours;
      this.triggerAutoSave();
    }

    const playerSoldiersNow = this.getPlayerSoldiersCount();
    if (
      playerSoldiersNow - this.lastAiPlayerSoldiersSnapshot >=
      GAME_CONFIG.ai.playerSoldierSpikeDelta
    ) {
      this.recordWorldEvent(
        `[兵力急増] プレイヤーの兵士数が${this.lastAiPlayerSoldiersSnapshot}人→${playerSoldiersNow}人に急増`
      );
      this.lastAiPlayerSoldiersSnapshot = playerSoldiersNow;
    }
    if (
      !(this.cheatActive && this.cheatFlags.freezeEnemies) &&
      !this.aiCallInFlight &&
      this.nations.some((n) => !n.isPlayer && !n.defeated) &&
      dayIndex - this.lastAiPlanDay >= GAME_CONFIG.ai.planIntervalDays
    ) {
      void this.requestAiStrategicPlan(
        '定期更新',
        `${GAME_CONFIG.ai.planIntervalDays}日ごとの定期計画更新（${dayIndex + 1}日目）`,
        dayIndex
      );
    }
    if (!(this.cheatActive && this.cheatFlags.freezeEnemies)) {
      this.measurePerf('aiNations', () => {
        this.stepAiNations(dtHours, dayIndex);
      });
      if (dayIndex > this.lastDiplomaticDailyDay) {
        this.lastDiplomaticDailyDay = dayIndex;
        this.stepAiDiplomacy(dayIndex);
      }
    }
    this.stepDomesticMarketCommerce(dtHours);
    this.stepTradeCaravans(dtSim, dtHours);
    this.stepActiveBattle(dtHours);
    this.stepBallistas(dtSim, dtHours);
    this.measurePerf('development', () => {
      this.stepStorageYards();
      this.stepHousingDemandAndAutoBuild(dtHours);
    });
    this.measureVision(() => {
      this.updateVisionAndSpotting(dtSim, dtHours);
    });
    this.updateGateDoors(dtSim);
    this.terrainVisuals?.regrowExpiredDecor(this.totalGameHours);

    const curSeason = this.getSeasonName();
    if (curSeason !== this.lastSeason) {
      this.lastSeason = curSeason;
      this.terrainVisuals?.rebuildTerrain(curSeason);
    }

    const calNow = this.getCalendar();
    const hourNow = calNow.hour + calNow.minute / 60;
    const isSleepHours =
      hourNow >= GAME_CONFIG.citizens.sleepStartHour || hourNow < GAME_CONFIG.citizens.sleepEndHour;
    const isWorkHours =
      hourNow >= GAME_CONFIG.citizens.workStartHour && hourNow < GAME_CONFIG.citizens.workEndHour;
    const isWorkerReturnHour = hourNow >= GAME_CONFIG.economy.workerReturnHour;
    const buildingById = this.buildingByIdMap;
    const capBld = this.buildings.find((b) => b.nationId === 0 && b.type === 'capital');
    const caps = this.getStorageCaps();

    // 1. 建設進行 & 宮廷直接生産 & 伐採所の木の再生（2時間に1本）
    let firstPlayerConstructing: BuildingInstance | null = null;
    for (const b of this.buildings) {
      if (b.nationId !== 0) continue;
      if (!b.completed) {
        if (!this.isBuildingSupplyComplete(b)) continue;
        b.progressHours += dtHours;
        if (b.progressHours >= b.totalBuildHours) {
          b.completed = true;
          b.progressHours = b.totalBuildHours;
          if (b.type === 'wall') {
            b.wallMask = this.computeWallMaskAt(b.originX, b.originZ, b.nationId);
          }
          const oldMesh = this.buildingMeshes.get(b.id);
          if (oldMesh && this.map) {
            const pos = oldMesh.position.clone();
            const rot = oldMesh.rotation.y;
            disposeGroupGeometries(oldMesh);
            this.buildingGroup.remove(oldMesh);
            const built = buildVoxelBuilding(
              b.type,
              this.sharedMats,
              GAME_CONFIG.nations[0].bannerHex,
              GAME_CONFIG.nations[0].roofAccentHex,
              b.wallMask ?? 0,
              Boolean(b.legacyHouse2x2),
              (b.era ?? this.getNationEra(0)) as EraIndex
            );
            built.group.position.copy(pos);
            built.group.rotation.y = rot;
            this.tagBuildingMeshes(built.group, b.id);
            b.soldierSpots = built.soldierSpots;
            this.buildingGroup.add(built.group);
            this.buildingMeshes.set(b.id, built.group);
            this.popAnimations.set(b.id, 0);
          }
          if (this.isWallConnectableBuilding(b)) {
            const bSpan = getBuildingWorldSpan(b.type, b.size, b.rotation, b.sizeX, b.sizeZ);
            this.refreshWallsAround(b.originX, b.originZ, bSpan.spanX, bSpan.spanZ);
          }
          if (b.type === 'office') {
            this.claimOfficeTerritory(b);
          } else if (b.type === 'warehouse') {
            this.ensureStorageBuildingInit(b);
            this.syncNationResourceAggregate(0);
          } else if (b.type === 'fishery') {
            b.fishingBoats = this.createInitialFishingBoats(
              b.id,
              b.nationId,
              b.baseHeight,
              b.originX,
              b.originZ,
              b.rotation
            );
            this.syncFisheryBoatMeshes(b);
          }
          const pSpan = getBuildingWorldSpan(b.type, b.size, b.rotation, b.sizeX, b.sizeZ);
          this.recomputeTileDevelopment();
          this.rescueTrappedCitizens();
          if (this.inspectionOverlayVisible) {
            this.validateBuildingPointsReachable(b, '完成時');
          }
          this.invalidateRoutesInRect(
            b.originX,
            b.originZ,
            b.originX + pSpan.spanX - 1,
            b.originZ + pSpan.spanZ - 1,
            'obstacle'
          );
          this.syncCitizenHomesAndJobs();
          this.civStats.buildingsBuilt += 1;
          const bcComp = this.getBuildingWorldCenter(b);
          this.spawnWorldPopup(
            bcComp.wx,
            b.baseHeight + 3.1,
            bcComp.wz,
            getEraDef((b.era ?? this.getNationEra(0)) as EraIndex).numeral,
            '#4ade80',
            'star',
            1.7
          );
          gameAudio.play('build_complete', 'GameEngine.stepSimulation(建物完成)');
          this.showToast(`${getBuildingDisplayName(b.type, (b.era ?? this.getNationEra(0)) as EraIndex)}が完成しました。`, 'success');
          this.snapshotDirty = true;
        } else if (!firstPlayerConstructing) {
          firstPlayerConstructing = b;
        }
        continue;
      }

      const cfg = GAME_CONFIG.buildings[b.type];
      void cfg;
    }

    if (firstPlayerConstructing) {
      const nowMs = performance.now();
      if (nowMs - this.lastBuildProgressSoundMs >= 1150) {
        this.lastBuildProgressSoundMs = nowMs;
        const bc = this.getBuildingWorldCenter(firstPlayerConstructing);
        gameAudio.play('build_progress', 'GameEngine.stepSimulation(建設中)', {
          isOffscreen: this.isWorldPosOffscreen(bc.wx, bc.wz),
        });
      }
    }

    // 2. 兵士・住民の行動更新（仕様書8：スクラッチ配列＋SetでO(N^2)削除）
    this.scratchCapByNation.clear();
    for (const b of this.buildings) {
      if (b.type === 'capital' && b.completed) {
        this.scratchCapByNation.set(b.nationId, b);
      }
    }

    const soldiersList = this.scratchSoldiers;
    soldiersList.length = 0;
    const scratchCitizens = this.scratchCitizens;
    scratchCitizens.length = 0;
    this.activeCitizenSet.clear();
    this.stepStaffedMerchantsByMarket.clear();
    this.stepCarrierAssignedBySrcId.clear();
    this.stepCarrierResCountsByNation.clear();
    for (let i = 0; i < this.citizens.length; i++) {
      const cit = this.citizens[i];
      scratchCitizens.push(cit);
      this.activeCitizenSet.add(cit);
      if (cit.job === 'soldier') soldiersList.push(cit);
      else if (cit.job === 'merchant' && cit.workBuildingId && cit.merchantStallIndex >= 0) {
        let mList = this.stepStaffedMerchantsByMarket.get(cit.workBuildingId);
        if (!mList) {
          mList = [];
          this.stepStaffedMerchantsByMarket.set(cit.workBuildingId, mList);
        }
        mList.push(cit);
      } else if (cit.job === 'carrier') {
        if (cit.carrySourceId) {
          this.stepCarrierAssignedBySrcId.set(
            cit.carrySourceId,
            (this.stepCarrierAssignedBySrcId.get(cit.carrySourceId) ?? 0) + 1
          );
        }
        if (cit.carryingResource) {
          let rc = this.stepCarrierResCountsByNation.get(cit.nationId);
          if (!rc) {
            rc = { gold: 0, food: 0, wood: 0, stone: 0 };
            this.stepCarrierResCountsByNation.set(cit.nationId, rc);
          }
          rc[cit.carryingResource]++;
        }
      }
    }
    this.stepCarrierBldsByNation.clear();
    for (let i = 0; i < this.buildings.length; i++) {
      const b = this.buildings[i];
      if (!b.completed) continue;
      let grp = this.stepCarrierBldsByNation.get(b.nationId);
      if (!grp) {
        grp = {
          myCompleted: [],
          storageBlds: [],
          needMarketBlds: [],
          needWoodYardBlds: [],
          needStoneYardBlds: [],
        };
        this.stepCarrierBldsByNation.set(b.nationId, grp);
      }
      grp.myCompleted.push(b);
      if (b.type === 'capital' || b.type === 'warehouse') {
        grp.storageBlds.push(b);
      } else if (b.type === 'market' && GAME_CONFIG.ai.aiBuildMarketEnabled && b.storedAmount < this.getBuildingLocalStorageCap(b)) {
        grp.needMarketBlds.push(b);
      } else if (b.type === 'wood_yard' && b.storedAmount < this.getBuildingLocalStorageCap(b)) {
        grp.needWoodYardBlds.push(b);
      } else if (b.type === 'stone_yard' && b.storedAmount < this.getBuildingLocalStorageCap(b)) {
        grp.needStoneYardBlds.push(b);
      }
    }
    this.rebuildSoldierGrid(soldiersList);

    const activeTargetBuilding =
      this.invasionActive && this.invasionTargetIds.length > 0
        ? buildingById.get(this.invasionTargetIds[0]) ?? null
        : null;

    const alertNationIds = new Set<number>();
    for (const s of soldiersList) {
      if (!s.isDeployed) continue;
      for (const eb of this.buildings) {
        if (eb.nationId === s.nationId) continue;
        const dist = this.getBuildingEdgeDistance(
          s.rig.root.position.x,
          s.rig.root.position.z,
          eb
        );
        if (dist <= GAME_CONFIG.enemies.aggroRadius) {
          alertNationIds.add(eb.nationId);
        }
      }
    }

    this.stepFisheryBoats(dtSim, dtHours, isWorkHours);
    this.stepWatchtowerGarrisons(alertNationIds);

    let firstPlayerWorkingOnscreen: CitizenActor | null = null;
    let firstPlayerWorkingAny: CitizenActor | null = null;

    for (let ci = 0; ci < scratchCitizens.length; ci++) {
      const c = scratchCitizens[ci];
      if (!this.activeCitizenSet.has(c)) continue;

      if (c.attackCooldownSec > 0) c.attackCooldownSec = Math.max(0, c.attackCooldownSec - dtSim);
      if (c.attackAnimTimer > 0) c.attackAnimTimer = Math.max(0, c.attackAnimTimer - dtSim);

      // === 兵士の行動（仕様書9：部隊・14行動様式・迂回優先攻撃・伏兵不可視・動的決戦＋個別指示＆行軍様式） ===
      if (c.job === 'soldier') {
        if (c.isScouting) continue;
        if (this.activeBattle && c.battleRole !== 'none') {
          this.stepBattleSoldierAi(c, this.activeBattle, dtSim, dtHours);
          continue;
        }
        const myNat = this.nations.find((n) => n.id === c.nationId);
        const mySquad = c.squadId
          ? this.squads.find((s) => s.nationId === c.nationId && s.id === c.squadId) ?? null
          : null;
        // 伏兵時の半透明演出（プレイヤー部隊のみ視認可／敵の伏兵は5マス以内まで非表示）
        if (mySquad?.concealed) {
          c.rig.root.visible = c.nationId === 0;
        } else if (!c.isSleepingInside) {
          c.rig.root.visible = true;
        }

        // 仕様書18：見張り台に自動配置された弓兵（2倍射程迎撃・高所射線）
        if (c.stationedTowerId && this.map) {
          const tower = buildingById.get(c.stationedTowerId);
          if (!tower || !tower.completed || tower.nationId !== c.nationId || tower.hp <= 0) {
            c.stationedTowerId = null;
            c.stationedTowerSlot = -1;
          } else {
            const spots = getWatchtowerArcherSpotsLocal();
            const spot = spots[Math.max(0, c.stationedTowerSlot) % spots.length];
            const worldPt = buildingLocalToWorld(tower, spot.mx, spot.mz, this.map.size);
            c.isSleepingInside = false;
            c.isSleepingOutside = false;
            c.rig.root.visible = true;
            c.rig.root.position.set(worldPt.wx, tower.baseHeight + spot.my, worldPt.wz);
            c.status = '見張り中';
            c.destination = '見張り台（2倍射程迎撃）';

            const wCfgBow = GAME_CONFIG.weapons.bow;
            const towerStats = getEraBuildingStats('watchtower', (tower.era ?? this.getNationEra(tower.nationId)) as EraIndex);
            const towerRange = Math.max(wCfgBow.range * GAME_CONFIG.economy.watchtowerRangeMultiplier, towerStats.watchtowerRange);
            let nearestEnemy: CitizenActor | null = null;
            let nearestDist = Infinity;
            const cellSz = this.SOLDIER_GRID_CELL;
            const span = Math.max(1, Math.ceil((towerRange + 1) / cellSz));
            const gx = Math.floor(c.rig.root.position.x / cellSz);
            const gz = Math.floor(c.rig.root.position.z / cellSz);
            for (let dz = -span; dz <= span; dz++) {
              for (let dxC = -span; dxC <= span; dxC++) {
                const bucket = this.soldierGrid.get(((gx + dxC + 256) << 10) | (gz + dz + 256));
                if (!bucket) continue;
                for (let bi = 0; bi < bucket.length; bi++) {
                  const other = bucket[bi];
                  if (other.nationId === c.nationId || !this.activeCitizenSet.has(other)) continue;
                  if (hasTrucePair(this.truces, c.nationId, other.nationId, this.totalGameHours)) continue;
                  const d = Math.hypot(
                    other.rig.root.position.x - c.rig.root.position.x,
                    other.rig.root.position.z - c.rig.root.position.z
                  );
                  if (d <= towerRange && d < nearestDist) {
                    nearestDist = d;
                    nearestEnemy = other;
                  }
                }
              }
            }
            if (nearestEnemy) {
              const ex = nearestEnemy.rig.root.position.x;
              const ez = nearestEnemy.rig.root.position.z;
              const facing = Math.atan2(ex - c.rig.root.position.x, ez - c.rig.root.position.z);
              c.rig.root.rotation.y += normalizeAngle(facing - c.rig.root.rotation.y) * Math.min(1, dtSim * 12);
              if (this.isInsideAttackCone(c, ex, ez, 0.35, towerRange) && c.attackCooldownSec <= 0) {
                this.performSoldierAttack(c, nearestEnemy, null, true);
              }
              c.phase += dtSim * (c.attackAnimTimer > 0 ? 5.2 : 2.2);
              c.rig.updateMotion(dtSim, c.attackAnimTimer > 0 ? 'attack_bow' : 'attention', c.phase);
            } else {
              c.phase += dtSim * 1.6;
              c.rig.updateMotion(dtSim, 'attention', c.phase);
            }
            continue;
          }
        }

        // === 個別兵士への直接指示（プレイヤー：指定移動／現在地待機） ===
        if (c.nationId === 0 && c.manualOrder) {
          c.isSleepingInside = false;
          c.isSleepingOutside = false;
          c.rig.root.visible = true;
          const wCfgManual = { range: this.getWeaponEffectiveRange(c.nationId, c.weaponType) };
          const manualAtkMotion: HumanMotion = this.getSoldierAttackMotion(c);

          const tSearchM0 = performance.now();
          let manualEnemy: CitizenActor | null = null;
          let manualEnemyDist = Infinity;
          {
            const cellSz = this.SOLDIER_GRID_CELL;
            const span = Math.max(1, Math.ceil((wCfgManual.range + 1) / cellSz));
            const gx = Math.floor(c.rig.root.position.x / cellSz);
            const gz = Math.floor(c.rig.root.position.z / cellSz);
            for (let dz = -span; dz <= span; dz++) {
              for (let dxC = -span; dxC <= span; dxC++) {
                const bucket = this.soldierGrid.get(((gx + dxC + 256) << 10) | (gz + dz + 256));
                if (!bucket) continue;
                for (let bi = 0; bi < bucket.length; bi++) {
                  const other = bucket[bi];
                  if (other.nationId === c.nationId || !this.activeCitizenSet.has(other)) continue;
                  if (hasTrucePair(this.truces, c.nationId, other.nationId, this.totalGameHours)) continue;
                  const d = Math.hypot(
                    other.rig.root.position.x - c.rig.root.position.x,
                    other.rig.root.position.z - c.rig.root.position.z
                  );
                  if (d > wCfgManual.range * 0.96 || d >= manualEnemyDist) continue;
                  const otherSq = other.squadId
                    ? this.squads.find((s) => s.nationId === other.nationId && s.id === other.squadId)
                    : undefined;
                  if (otherSq?.concealed && d > GAME_CONFIG.ai.ambushRevealRadius) continue;
                  manualEnemyDist = d;
                  manualEnemy = other;
                }
              }
            }
          }
          this.enemySearchMsAcc += performance.now() - tSearchM0;

          if (manualEnemy) {
            c.status = '戦闘中';
            c.destination = `${manualEnemy.name}（迎撃）`;
            const ex = manualEnemy.rig.root.position.x;
            const ez = manualEnemy.rig.root.position.z;
            const facing = Math.atan2(ex - c.rig.root.position.x, ez - c.rig.root.position.z);
            c.rig.root.rotation.y += normalizeAngle(facing - c.rig.root.rotation.y) * Math.min(1, dtSim * 12);
            if (this.isInsideAttackCone(c, ex, ez, 0.25) && c.attackCooldownSec <= 0) {
              this.performSoldierAttack(c, manualEnemy, null);
            }
            c.phase += dtSim * (c.attackAnimTimer > 0 ? 5.2 : 2.2);
            c.rig.updateMotion(dtSim, c.attackAnimTimer > 0 ? manualAtkMotion : 'attention', c.phase);
            continue;
          }

          if (c.manualOrder === 'move') {
            const mv = this.moveActorAlongRoute(
              c,
              c.manualTargetX,
              c.manualTargetZ,
              GAME_CONFIG.citizens.soldierMoveSpeed,
              dtSim,
              dtHours
            );
            if (!mv.reachable) {
              c.status = '警戒中';
              c.destination = '移動不可（経路なし）';
              c.phase += dtSim * 1.8;
              c.rig.updateMotion(dtSim, 'attention', c.phase);
            } else if (mv.distToGoal < 0.45) {
              c.manualOrder = 'hold';
              c.manualTargetX = c.rig.root.position.x;
              c.manualTargetZ = c.rig.root.position.z;
              c.status = '警戒中';
              c.destination = '現在地待機（到達）';
              c.phase += dtSim * 1.8;
              c.rig.updateMotion(dtSim, 'attention', c.phase);
              this.snapshotDirty = true;
            } else {
              c.status = '進軍中';
              c.destination = `指定地点へ移動(${Math.round(c.manualTargetX)}, ${Math.round(c.manualTargetZ)})`;
              c.phase += dtSim * 9.5;
              c.rig.updateMotion(dtSim, 'walk', c.phase);
            }
          } else {
            c.status = '警戒中';
            c.destination = '現在地待機（個別命令）';
            c.phase += dtSim * 1.8;
            c.rig.updateMotion(dtSim, 'attention', c.phase);
          }
          continue;
        }

        const sqOrder: SquadOrderType | null = mySquad?.order ?? null;
        const isDeployedForce = c.isDeployed || (sqOrder !== null && !['defend', 'wait', 'retreat', 'intercept'].includes(sqOrder));
        const isDefending = (c.nationId !== 0 && alertNationIds.has(c.nationId)) || sqOrder === 'defend' || sqOrder === 'intercept';
        const activeStyle: MarchStyle =
          mySquad?.marchStyle ??
          (c.nationId === 0
            ? (isDefending ? this.defenseMarchStyle : this.attackMarchStyle)
            : (isDefending ? (myNat?.defenseMarchStyle ?? 'defense_line') : (myNat?.attackMarchStyle ?? 'vanguard_screen')));
        const styleCfg = GAME_CONFIG.marchStyles[activeStyle] ?? GAME_CONFIG.marchStyles.standard;
        const styleMoveSpeed = GAME_CONFIG.citizens.soldierMoveSpeed * styleCfg.speedMult;
        const nationTargetBld =
          mySquad?.targetId
            ? buildingById.get(mySquad.targetId) ?? null
            : c.nationId === 0
              ? activeTargetBuilding
              : myNat?.invasionActive && myNat.invasionTargetIds && myNat.invasionTargetIds.length > 0
                ? buildingById.get(myNat.invasionTargetIds[0]) ?? null
                : null;

        // 略奪物を持ち帰る処理
        if (c.plunderAmount > 0 && c.plunderResource) {
          const ownCap = this.scratchCapByNation.get(c.nationId) ?? null;
          if (ownCap) {
            const cc = this.getBuildingApproachTarget(ownCap);
            const mv = this.moveActorAlongRoute(
              c,
              cc.wx,
              cc.wz,
              GAME_CONFIG.citizens.soldierMoveSpeed * 0.92,
              dtSim,
              dtHours
            );
            c.status = '輸送中';
            c.destination = `略奪品を運搬（${RESOURCE_KEY_JP[c.plunderResource]}${c.plunderAmount}）`;
            if (mv.distToGoal < 3.6) {
              if (c.nationId === 0) {
                this.resources[c.plunderResource] += c.plunderAmount;
                gameAudio.play('econ_deposit', 'GameEngine.stepSimulation(略奪品搬入)');
              } else if (myNat?.resources) {
                myNat.resources[c.plunderResource] += c.plunderAmount;
              }
              c.plunderAmount = 0;
              c.plunderResource = null;
              c.rig.setCarrying(false);
              this.snapshotDirty = true;
            }
            c.phase += dtSim * 8.5;
            c.rig.updateMotion(dtSim, 'carry', c.phase);
            continue;
          }
        }

        // 伏兵（ambush）：最寄りの森へ移動して隠れる
        if (sqOrder === 'ambush' && mySquad && this.map) {
          if (!isForestWorldPos(this.map, c.rig.root.position.x, c.rig.root.position.z)) {
            const spot = findNearestForestSpot(this.map, mySquad.targetWx, mySquad.targetWz, 18);
            if (spot) {
              const mv = this.moveActorAlongRoute(c, spot.wx, spot.wz, GAME_CONFIG.citizens.soldierMoveSpeed, dtSim, dtHours);
              c.status = '警戒中';
              c.destination = '森林へ潜伏中';
              c.phase += dtSim * 9.0;
              c.rig.updateMotion(dtSim, mv.distToGoal > 0.4 ? 'walk' : 'attention', c.phase);
              continue;
            }
          }
          mySquad.concealed = true;
          c.status = '警戒中';
          c.destination = '伏兵（潜伏中）';
          c.phase += dtSim * 1.4;
          c.rig.updateMotion(dtSim, 'attention', c.phase);
          continue;
        }

        // 待機（wait）
        if (sqOrder === 'wait' && mySquad) {
          const mv = this.moveActorAlongRoute(c, mySquad.targetWx, mySquad.targetWz, GAME_CONFIG.citizens.soldierMoveSpeed, dtSim, dtHours);
          c.status = '警戒中';
          c.destination = `待機（${mySquad.targetLabel}）`;
          c.phase += dtSim * (mv.distToGoal > 0.9 ? 9.0 : 1.8);
          c.rig.updateMotion(dtSim, mv.distToGoal > 0.9 ? 'walk' : 'attention', c.phase);
          continue;
        }

        // 撤退（retreat）
        if (sqOrder === 'retreat' && mySquad) {
          const mv = this.moveActorAlongRoute(c, mySquad.targetWx, mySquad.targetWz, GAME_CONFIG.citizens.soldierMoveSpeed * 1.05, dtSim, dtHours);
          c.status = '後退中';
          c.destination = '撤退中';
          if (mv.distToGoal < 4.0) {
            c.isDeployed = false;
            mySquad.order = 'defend';
          }
          c.phase += dtSim * 9.5;
          c.rig.updateMotion(dtSim, 'walk', c.phase);
          continue;
        }

        if (isDeployedForce || isDefending) {
          c.isSleepingInside = false;
          c.isSleepingOutside = false;
          if (!mySquad?.concealed) c.rig.root.visible = true;

          const tSearch0 = performance.now();
          let nearestEnemy: CitizenActor | null = null;
          let nearestEnemyDist = Infinity;
          const aggro =
            sqOrder === 'pursue'
              ? GAME_CONFIG.ai.pursueMaxDistance
              : isDeployedForce
                ? 9.5
                : GAME_CONFIG.enemies.aggroRadius + 4;
          let searchSlot = this.soldierSearchCooldownMap.get(c.id);
          if (!searchSlot) {
            searchSlot = { cooldownSec: Math.random() * 0.35, targetId: null };
            this.soldierSearchCooldownMap.set(c.id, searchSlot);
          }
          searchSlot.cooldownSec -= dtSim;
          if (searchSlot.cooldownSec > 0 && searchSlot.targetId) {
            const cachedTgt = soldiersList.find(
              (s) => s.id === searchSlot!.targetId && s.nationId !== c.nationId && this.activeCitizenSet.has(s)
            );
            if (cachedTgt) {
              const d = Math.hypot(
                cachedTgt.rig.root.position.x - c.rig.root.position.x,
                cachedTgt.rig.root.position.z - c.rig.root.position.z
              );
              if (d < aggro) {
                nearestEnemy = cachedTgt;
                nearestEnemyDist = d;
              }
            }
          }
          if (!nearestEnemy && searchSlot.cooldownSec <= 0) {
            // 0.2〜0.5秒のずらし間隔で再探索（全兵士が同じフレームに探索しない）
            searchSlot.cooldownSec = 0.2 + Math.random() * 0.3;
            const cellSz = this.SOLDIER_GRID_CELL;
            const span = Math.max(1, Math.ceil(aggro / cellSz));
            const gx = Math.floor(c.rig.root.position.x / cellSz);
            const gz = Math.floor(c.rig.root.position.z / cellSz);
            for (let dz = -span; dz <= span; dz++) {
              for (let dxC = -span; dxC <= span; dxC++) {
                const bucket = this.soldierGrid.get(((gx + dxC + 256) << 10) | (gz + dz + 256));
                if (!bucket) continue;
                for (let bi = 0; bi < bucket.length; bi++) {
                  const other = bucket[bi];
                  if (other.nationId === c.nationId || !this.activeCitizenSet.has(other)) continue;
                  if (hasTrucePair(this.truces, c.nationId, other.nationId, this.totalGameHours)) continue;
                  const d = Math.hypot(
                    other.rig.root.position.x - c.rig.root.position.x,
                    other.rig.root.position.z - c.rig.root.position.z
                  );
                  if (d >= aggro || d >= nearestEnemyDist) continue;
                  const otherSq = other.squadId
                    ? this.squads.find((s) => s.nationId === other.nationId && s.id === other.squadId)
                    : undefined;
                  if (otherSq?.concealed && d > GAME_CONFIG.ai.ambushRevealRadius) continue;
                  if (
                    this.map &&
                    !hasLineOfSightSubcell(
                      this.map,
                      this.buildingByIdMap,
                      c.rig.root.position.x,
                      c.rig.root.position.z,
                      other.rig.root.position.x,
                      other.rig.root.position.z,
                      this.isOwnerAtWar
                    )
                  ) {
                    continue;
                  }
                  nearestEnemyDist = d;
                  nearestEnemy = other;
                }
              }
            }
            searchSlot.targetId = nearestEnemy ? nearestEnemy.id : null;
          }
          this.enemySearchMsAcc += performance.now() - tSearch0;
          if (nearestEnemy) {
            c.hasLastSeenEnemy = true;
            c.lastSeenEnemyX = nearestEnemy.rig.root.position.x;
            c.lastSeenEnemyZ = nearestEnemy.rig.root.position.z;
          } else if (c.hasLastSeenEnemy) {
            const dLast = Math.hypot(
              c.lastSeenEnemyX - c.rig.root.position.x,
              c.lastSeenEnemyZ - c.rig.root.position.z
            );
            if (dLast < 1.1) {
              c.hasLastSeenEnemy = false;
            }
          }

          // 仕様書9：決戦は相手守備軍が実際に経路に立っている時だけ自動発生
          if (
            !this.activeBattle &&
            nearestEnemy &&
            nearestEnemyDist <= GAME_CONFIG.ai.battleInterceptRadius &&
            isDeployedForce &&
            (sqOrder === 'advance' || sqOrder === 'battle' || sqOrder === 'counter')
          ) {
            const defBld = nationTargetBld ?? this.buildings.find((b) => b.nationId === nearestEnemy!.nationId && b.type === 'capital');
            if (defBld) {
              this.tryStartPitchedBattle(
                c.nationId,
                nearestEnemy.nationId,
                defBld,
                mySquad?.formation ?? myNat?.attackFormation ?? this.attackFormation
              );
              continue;
            }
          }

          // 陽動（feint）：敵が近づいたら退避
          if (sqOrder === 'feint' && mySquad && nearestEnemy && nearestEnemyDist <= GAME_CONFIG.ai.feintDisengageRadius) {
            const ownCap = this.scratchCapByNation.get(c.nationId);
            if (ownCap) {
              const cc = this.getBuildingApproachTarget(ownCap);
              mySquad.order = 'retreat';
              mySquad.targetType = 'point';
              mySquad.targetWx = cc.wx;
              mySquad.targetWz = cc.wz;
              mySquad.targetLabel = '陽動後・後退';
              continue;
            }
          }

          const wCfg = { range: this.getWeaponEffectiveRange(c.nationId, c.weaponType) };
          const atkMotion: HumanMotion = this.getSoldierAttackMotion(c);

          if (nearestEnemy) {
            c.status = '戦闘中';
            c.destination = nearestEnemy.name;
            const ex = nearestEnemy.rig.root.position.x;
            const ez = nearestEnemy.rig.root.position.z;
            const facing = Math.atan2(ex - c.rig.root.position.x, ez - c.rig.root.position.z);
            c.rig.root.rotation.y += normalizeAngle(facing - c.rig.root.rotation.y) * Math.min(1, dtSim * 12);

            if (nearestEnemyDist <= wCfg.range * 0.96) {
              if (this.isInsideAttackCone(c, ex, ez, 0.25) && c.attackCooldownSec <= 0) {
                this.performSoldierAttack(c, nearestEnemy, null);
              }
              c.phase += dtSim * (c.attackAnimTimer > 0 ? 5.2 : 2.2);
              c.rig.updateMotion(dtSim, c.attackAnimTimer > 0 ? atkMotion : 'attention', c.phase);
            } else {
              this.moveActorAlongRoute(c, ex, ez, styleMoveSpeed, dtSim, dtHours);
              c.phase += dtSim * 9.5;
              c.rig.updateMotion(dtSim, 'walk', c.phase);
            }
            continue;
          }

          if (sqOrder === 'intercept' && mySquad) {
            const dxI = mySquad.targetWx - c.rig.root.position.x;
            const dzI = mySquad.targetWz - c.rig.root.position.z;
            const dI = Math.hypot(dxI, dzI) || 1;
            const rxI = -dzI / dI;
            const rzI = dxI / dI;
            const lane = ((c.slotIndex % 5) - 2) * 0.85;
            const lead = (c.weaponType === 'bow' ? -1.4 : 0.8) * (styleCfg.vanguardLead / 2.2);
            const wxI = mySquad.targetWx + rxI * lane + (dxI / dI) * (-lead);
            const wzI = mySquad.targetWz + rzI * lane + (dzI / dI) * (-lead);
            const safeI = this.snapWalkableWorld(wxI, wzI);
            const mv = this.moveActorAlongRoute(c, safeI.wx, safeI.wz, styleMoveSpeed, dtSim, dtHours);
            c.status = '警戒中';
            c.destination = `${mySquad.targetLabel}（${styleCfg.name}）`;
            c.phase += dtSim * (mv.distToGoal > 0.9 ? 9.2 : 2.0);
            c.rig.updateMotion(dtSim, mv.distToGoal > 0.9 ? 'walk' : 'attention', c.phase);
            continue;
          }

          if (isDeployedForce && nationTargetBld && this.map) {
            // 停戦チェック
            if (hasTrucePair(this.truces, c.nationId, nationTargetBld.nationId, this.totalGameHours)) {
              c.isDeployed = false;
              continue;
            }
            // 包囲（siege）：出入り口付近を押さえて留まる
            if (sqOrder === 'siege') {
              const ent = getBuildingEntranceWorld(nationTargetBld, this.map.size);
              const mv = this.moveActorAlongRoute(c, ent.outsideWx, ent.outsideWz, styleMoveSpeed, dtSim, dtHours);
              c.status = '警戒中';
              c.destination = `包囲（${GAME_CONFIG.buildings[nationTargetBld.type].shortName}）`;
              c.phase += dtSim * (mv.distToGoal > 1.0 ? 9.0 : 1.8);
              c.rig.updateMotion(dtSim, mv.distToGoal > 1.0 ? 'walk' : 'attention', c.phase);
              continue;
            }

            // 仕様書9：まず迂回で周囲1マスのどこかを探し、完全に敵建物に塞がれている時だけ遮る建物を先に壊す
            const route = findAttackRouteToBuilding(
              this.map,
              this.buildingByIdMap,
              c.nationId,
              c.rig.root.position.x,
              c.rig.root.position.z,
              nationTargetBld,
              this.canEnterBuildingTile,
              this.isBlockedFromCapitalCarrierRoad
            );
            const effectiveTarget =
              route.blockingBuildingId ? this.buildingByIdMap.get(route.blockingBuildingId) ?? nationTargetBld : nationTargetBld;

            const bc = this.getBuildingWorldCenter(effectiveTarget);
            const edgeDist = this.getBuildingEdgeDistance(
              c.rig.root.position.x,
              c.rig.root.position.z,
              effectiveTarget
            );
            c.destination = route.blockingBuildingId
              ? `${GAME_CONFIG.buildings[effectiveTarget.type].name}（突破破壊）`
              : sqOrder === 'plunder'
                ? `${GAME_CONFIG.buildings[effectiveTarget.type].name}（略奪）`
                : `${GAME_CONFIG.buildings[effectiveTarget.type].name}（${styleCfg.name}）`;
            const facing = Math.atan2(bc.wx - c.rig.root.position.x, bc.wz - c.rig.root.position.z);

            if (edgeDist <= wCfg.range + 0.55) {
              // 略奪（plunder）：貯蔵資源を最大20個/人まで奪って持ち帰る
              if (sqOrder === 'plunder' && effectiveTarget.storedResource && effectiveTarget.storedAmount > 0) {
                const steal = Math.min(GAME_CONFIG.ai.plunderMaxPerSoldier, Math.floor(effectiveTarget.storedAmount));
                if (steal > 0) {
                  effectiveTarget.storedAmount -= steal;
                  c.plunderResource = effectiveTarget.storedResource;
                  c.plunderAmount = steal;
                  c.rig.setCarrying(true);
                  const w = findActiveWar(this.wars, c.nationId, effectiveTarget.nationId);
                  if (w) w.plunderedTotal += steal;
                  if (c.nationId === 0) {
                    this.civStats.resourcesPlundered += steal;
                  }
                  this.spawnWorldPopup(bc.wx, effectiveTarget.baseHeight + 2.8, bc.wz, `+${steal}`, '#f59e0b', 'loot', 1.5);
                  this.addChronicle(
                    '略奪',
                    `${this.nationNameById(c.nationId)}が${this.nationNameById(effectiveTarget.nationId)}の${GAME_CONFIG.buildings[effectiveTarget.type].shortName}から${RESOURCE_KEY_JP[effectiveTarget.storedResource]}${steal}を略奪！`,
                    '#f59e0b'
                  );
                  this.snapshotDirty = true;
                  continue;
                }
              }
              c.status = '戦闘中';
              c.rig.root.rotation.y += normalizeAngle(facing - c.rig.root.rotation.y) * Math.min(1, dtSim * 12);
              if (c.attackCooldownSec <= 0) {
                this.performSoldierAttack(c, null, effectiveTarget);
              }
              c.phase += dtSim * (c.attackAnimTimer > 0 ? 5.2 : 2.2);
              c.rig.updateMotion(dtSim, c.attackAnimTimer > 0 ? atkMotion : 'attention', c.phase);
            } else {
              c.status = '進軍中';
              // 行軍様式に応じた前衛・後衛および迂回包囲ルート補正
              let marchGoalX = route.goalWx;
              let marchGoalZ = route.goalWz;
              const toGoalX = route.goalWx - c.rig.root.position.x;
              const toGoalZ = route.goalWz - c.rig.root.position.z;
              const toGoalD = Math.hypot(toGoalX, toGoalZ);
              if (toGoalD > 5.0) {
                const fwdX = toGoalX / toGoalD;
                const fwdZ = toGoalZ / toGoalD;
                const rightX = -fwdZ;
                const rightZ = fwdX;
                const latSpread = ((c.slotIndex % 5) - 2) * (activeStyle === 'cautious' ? 0.85 : 0.55);
                const roleAdvance =
                  c.weaponType === 'bow'
                    ? -styleCfg.vanguardLead * 0.65
                    : styleCfg.vanguardLead * 0.35;
                let candX = route.goalWx + rightX * latSpread - fwdX * roleAdvance;
                let candZ = route.goalWz + rightZ * latSpread - fwdZ * roleAdvance;
                if (styleCfg.flankAngleDeg > 0 && toGoalD > 8.5) {
                  const side = c.slotIndex % 2 === 0 ? 1 : -1;
                  const ang = ((styleCfg.flankAngleDeg * Math.PI) / 180) * side;
                  const sinA = Math.sin(ang);
                  const cosA = Math.cos(ang);
                  const flX = fwdX * cosA - fwdZ * sinA;
                  const flZ = fwdX * sinA + fwdZ * cosA;
                  const stepDist = Math.min(toGoalD * 0.55, 7.0);
                  candX = c.rig.root.position.x + flX * stepDist;
                  candZ = c.rig.root.position.z + flZ * stepDist;
                }
                if (this.isWalkableWorldPos(candX, candZ, new Set([effectiveTarget.id]), false)) {
                  marchGoalX = candX;
                  marchGoalZ = candZ;
                }
              }
              this.moveActorAlongRoute(
                c,
                marchGoalX,
                marchGoalZ,
                styleMoveSpeed,
                dtSim,
                dtHours,
                new Set([effectiveTarget.id]),
                false
              );
              c.phase += dtSim * 9.5;
              c.rig.updateMotion(dtSim, 'walk', c.phase);
            }
            continue;
          }
        }

        // === 召集整列（30分間） ===
        if (c.nationId === 0 && c.rallyTimerHours > 0) {
          c.rallyTimerHours = Math.max(0, c.rallyTimerHours - dtHours);
          c.status = '召集整列';
          c.destination = '訓練所（整列）';
          c.rig.root.visible = true;
          const allow = c.rallyBarrackId ? new Set([c.rallyBarrackId]) : undefined;
          const move = this.moveActorAlongRoute(
            c,
            c.rallySpotX,
            c.rallySpotZ,
            GAME_CONFIG.citizens.soldierMoveSpeed,
            dtSim,
            dtHours,
            allow
          );
          if (move.distToGoal < 0.35) {
            c.phase += dtSim * 2.1;
            c.rig.updateMotion(dtSim, 'attention', c.phase);
          } else {
            c.phase += dtSim * 9.2;
            c.rig.updateMotion(dtSim, 'walk', c.phase);
          }
          continue;
        }

        const homeBld = c.homeBuildingId ? buildingById.get(c.homeBuildingId) ?? null : null;
        const soldierCapBld = this.scratchCapByNation.get(c.nationId) ?? null;
        if (c.nationId === 0 && isSleepHours) {
          c.status = '就寝中';
          this.releaseActorPoints(c.id);
          if (homeBld) {
            c.isSleepingOutside = false;
            c.destination = '兵舎（宿舎）';
            if (c.isSleepingInside) {
              c.rig.root.visible = false;
              continue;
            }
            const door = this.getBuildingDoorWorld(homeBld);
            const move = this.moveActorAlongRoute(
              c,
              door.wx,
              door.wz,
              GAME_CONFIG.citizens.walkSpeed,
              dtSim,
              dtHours,
              new Set([homeBld.id]),
              false
            );
            if (move.distToGoal < 0.6) {
              c.isSleepingInside = true;
              c.rig.root.visible = false;
            } else {
              c.rig.root.visible = true;
              c.phase += dtSim * 9;
              c.rig.updateMotion(dtSim, 'walk', c.phase);
            }
          } else if (soldierCapBld && this.map) {
            const gateSpots = getCapitalGateExteriorSpots(soldierCapBld, this.map.size).filter((sp) =>
              this.isWalkableWorldPos(sp.wx, sp.wz, undefined, false)
            );
            const spot = gateSpots.length > 0 ? gateSpots[c.slotIndex % gateSpots.length] : null;
            if (spot) {
              const mv = this.moveActorAlongRoute(
                c,
                spot.wx,
                spot.wz,
                GAME_CONFIG.citizens.walkSpeed,
                dtSim,
                dtHours,
                undefined,
                false
              );
              if (mv.distToGoal < 0.7 || !mv.reachable) {
                c.isSleepingOutside = true;
                c.rig.root.visible = true;
                c.destination = mv.reachable ? '宮廷の門外（休息）' : '移動不可（野宿）';
                c.phase += dtSim * 2.0;
                c.rig.updateMotion(dtSim, 'sleep', c.phase);
              } else {
                c.isSleepingOutside = false;
                c.rig.root.visible = true;
                c.destination = '宮廷の門外へ移動';
                c.phase += dtSim * 9.0;
                c.rig.updateMotion(dtSim, 'walk', c.phase);
              }
            } else {
              c.isSleepingOutside = true;
              c.rig.root.visible = true;
              c.destination = 'その場（野宿）';
              c.phase += dtSim * 2.0;
              c.rig.updateMotion(dtSim, 'sleep', c.phase);
            }
          } else {
            c.isSleepingOutside = true;
            c.rig.root.visible = true;
            c.destination = 'その場（野宿）';
            c.phase += dtSim * 2.0;
            c.rig.updateMotion(dtSim, 'sleep', c.phase);
          }
          continue;
        }

        if (c.isSleepingInside) {
          c.isSleepingInside = false;
          c.rig.root.visible = true;
          if (homeBld) {
            const door = this.getBuildingDoorWorld(homeBld);
            c.rig.root.position.set(door.wx, homeBld.baseHeight, door.wz);
          }
        }
        c.isSleepingOutside = false;
        c.rig.root.visible = true;
        c.status = '警戒中';

        // 平時：領内を巡回または兵舎の庭で訓練
        if (c.nationId === 0 && homeBld) {
          c.patrolTimer -= dtSim;
          if (c.patrolTimer <= 0) {
            c.patrolTimer = 6 + Math.random() * 8;
            if (Math.random() < 0.5 && capBld) {
              const cc = this.getBuildingWorldCenter(capBld);
              const ang = Math.random() * Math.PI * 2;
              const rad = 4 + Math.random() * 10;
              const px = cc.wx + Math.cos(ang) * rad;
              const pz = cc.wz + Math.sin(ang) * rad;
              if (this.isOutsideBuildingWalkablePos(px, pz, false, c.nationId)) {
                c.targetX = px;
                c.targetZ = pz;
                c.destination = '領内巡回';
              }
            } else if (this.map) {
              const localSpots = getBarracksCourtyardLocalSpots();
              const sp = localSpots[c.slotIndex % localSpots.length];
              const wp = buildingLocalToWorld(homeBld, sp.x, sp.z, this.map.size);
              c.targetX = wp.wx;
              c.targetZ = wp.wz;
              c.destination = '兵舎（訓練）';
            }
          }
          const mv = this.moveActorAlongRoute(
            c,
            c.targetX,
            c.targetZ,
            1.15,
            dtSim,
            dtHours,
            new Set([homeBld.id]),
            false
          );
          if (mv.distToGoal > 0.35 && mv.reachable) {
            c.phase += dtSim * 8.5;
            c.rig.setHeadYaw(0);
            c.rig.updateMotion(dtSim, 'walk', c.phase);
          } else {
            c.phase += dtSim * 2.1;
            const trainMotion: HumanMotion = this.getSoldierAttackMotion(c);
            c.rig.updateMotion(
              dtSim,
              c.destination === '兵舎（訓練）' ? trainMotion : 'attention',
              c.phase
            );
            c.rig.setHeadYaw(
              Math.sin(this.elapsedSec * 0.65 + c.slotIndex * 1.4) * HEAD_MAX_YAW_RAD * 0.45
            );
          }
        } else {
          // 敵兵の平時待機
          c.destination = homeBld ? '兵舎・警備' : '拠点警護';
          c.phase += dtSim * 2.1;
          c.rig.updateMotion(dtSim, 'attention', c.phase);
          c.rig.setHeadYaw(
            Math.sin(this.elapsedSec * 0.65 + c.slotIndex * 1.4) * HEAD_MAX_YAW_RAD * 0.45
          );
        }
        continue;
      }

      // === 民間人の就寝（22時〜6時・民家か宮廷の門外で休む） ===
      // 作業時間内に終わらなかった荷の運搬・積み下ろしは継続して完了させてから休む
      const carrierBusyLoading =
        c.job === 'carrier' &&
        (c.carrierPhase === 'loading' ||
          c.carrierPhase === 'unloading' ||
          (c.carryingAmount > 0 && c.carryingResource !== null));
      const homeBld = c.homeBuildingId ? buildingById.get(c.homeBuildingId) ?? null : null;
      const workBld = c.workBuildingId ? buildingById.get(c.workBuildingId) ?? null : null;
      const ownCapBld = this.scratchCapByNation.get(c.nationId) ?? null;

      if (isSleepHours && !carrierBusyLoading) {
        this.releaseActorPoints(c.id);
        c.buyMarketId = null;
        c.buyStallIndex = -1;
        // ver.0.29：就寝時は作業状態を必ずidleへ戻し、翌朝民家の戸口で耕し始める不具合を解消
        c.workPhase = 'idle';
        c.workProgressHours = 0;
        c.workTargetId = null;
        if (c.job === 'carrier') {
          c.carrySourceId = null;
          c.carryDestId = null;
          c.carrierPhase = 'idle';
        }
        if (homeBld) {
          c.isSleepingOutside = false;
          c.status = '就寝中';
          c.destination = '自宅（民家）';
          if (c.isSleepingInside) {
            c.rig.root.visible = false;
            continue;
          }
          const door = this.getBuildingDoorWorld(homeBld);
          const mv = this.moveActorAlongRoute(
            c,
            door.wx,
            door.wz,
            GAME_CONFIG.citizens.walkSpeed,
            dtSim,
            dtHours,
            new Set([homeBld.id])
          );
          if (mv.distToGoal < 0.55) {
            c.isSleepingInside = true;
            c.rig.root.visible = false;
            this.snapshotDirty = true;
          } else {
            c.rig.root.visible = true;
            c.phase += dtSim * 9.5;
            c.rig.setHeadYaw(0);
            c.rig.updateMotion(dtSim, 'walk', c.phase);
          }
        } else if (ownCapBld && this.map) {
          c.isSleepingInside = false;
          c.status = '就寝中';
          const gateSpots = getCapitalGateExteriorSpots(ownCapBld, this.map.size).filter((sp) =>
            this.isWalkableWorldPos(sp.wx, sp.wz, undefined, false)
          );
          const spot = gateSpots.length > 0 ? gateSpots[c.slotIndex % gateSpots.length] : null;
          if (spot) {
            const mv = this.moveActorAlongRoute(
              c,
              spot.wx,
              spot.wz,
              GAME_CONFIG.citizens.walkSpeed,
              dtSim,
              dtHours,
              undefined,
              false
            );
            if (mv.distToGoal < 0.7 || !mv.reachable) {
              c.isSleepingOutside = true;
              c.rig.root.visible = true;
              c.destination = mv.reachable ? '宮廷の門外（休息）' : '移動不可（野宿）';
              if (mv.reachable) {
                c.routeGoalValid = false;
                c.routeStallHours = 0;
                c.activeMoveSimClock = -999;
              }
              c.rig.root.position.y = this.getGroundHeightAtWorld(
                c.rig.root.position.x,
                c.rig.root.position.z,
                c.rig.root.position.y
              );
              c.phase += dtSim * 2.0;
              c.rig.updateMotion(dtSim, 'sleep', c.phase);
            } else {
              c.isSleepingOutside = false;
              c.rig.root.visible = true;
              c.destination = '宮廷の門外へ移動';
              c.phase += dtSim * 9.5;
              c.rig.setHeadYaw(0);
              c.rig.updateMotion(dtSim, 'walk', c.phase);
            }
          } else {
            c.isSleepingOutside = true;
            c.rig.root.visible = true;
            c.destination = 'その場（野宿）';
            c.phase += dtSim * 2.0;
            c.rig.updateMotion(dtSim, 'sleep', c.phase);
          }
        } else {
          c.isSleepingInside = false;
          c.isSleepingOutside = true;
          c.rig.root.visible = true;
          c.status = '就寝中';
          c.destination = 'その場（野宿）';
          c.rig.root.position.y = this.getGroundHeightAtWorld(
            c.rig.root.position.x,
            c.rig.root.position.z,
            c.rig.root.position.y
          );
          c.phase += dtSim * 2.0;
          c.rig.updateMotion(dtSim, 'sleep', c.phase);
        }
        continue;
      }

      if (c.isSleepingInside) {
        c.isSleepingInside = false;
        c.rig.root.visible = true;
        c.workPhase = 'idle';
        c.workProgressHours = 0;
        c.workTargetId = null;
        if (homeBld) {
          const door = this.getBuildingDoorWorld(homeBld);
          c.rig.root.position.set(door.wx, homeBld.baseHeight, door.wz);
        }
        c.waitTimer = 0.2;
      }
      c.isSleepingOutside = false;
      c.rig.root.visible = true;

      // ver.0.28：市場でのパン販売・購入は廃止（食糧は保存量から毎日消費）。満腹度は食糧0時のみ空腹表示
      const tMkt0 = !isSleepHours ? performance.now() : 0;
      if (!isSleepHours) {
        const natFoodNow =
          c.nationId === 0
            ? this.resources.food
            : this.nations.find((n) => n.id === c.nationId)?.resources?.food ?? 0;
        c.fullness = natFoodNow > 0 ? 100 : 25;
        if (c.buyMarketId) {
          c.buyMarketId = null;
          c.buyStallIndex = -1;
        }
        this.recordPerfSample('marketHunger', performance.now() - tMkt0, 1);
      }

      // === 仕様書12：商人（市場の屋台位置の青点に立って商売する） ===
      if (c.job === 'merchant' && isWorkHours && workBld && workBld.completed && workBld.type === 'market' && this.map) {
        const staffPts = getBuildingStaffPointsLocal(workBld);
        const si = Math.max(0, Math.min(staffPts.length - 1, c.merchantStallIndex >= 0 ? c.merchantStallIndex : 0));
        const sp = staffPts[si];
        const sw = buildingLocalToWorld(workBld, sp.mx, sp.mz, this.map.size);
        const staffAllow = new Set([workBld.id]);
        const q = { granted: true, targetWx: sw.wx, targetWz: sw.wz };
        c.status = '勤務中';
        c.destination = '市場（機能保留中）';
        const mv = this.moveActorAlongRoute(
          c,
          sw.wx,
          sw.wz,
          GAME_CONFIG.citizens.walkSpeed,
          dtSim,
          dtHours,
          staffAllow,
          false
        );
        if (!mv.reachable) {
          this.releaseActorPoints(c.id);
          c.phase += dtSim * 2.0;
          c.rig.updateMotion(dtSim, 'idle', c.phase);
        } else if (q.granted && mv.distToGoal < 0.45) {
          c.phase += dtSim * 2.0;
          c.rig.updateMotion(dtSim, 'idle', c.phase);
          c.rig.setHeadYaw(Math.sin(this.elapsedSec * 0.8 + c.slotIndex) * HEAD_MAX_YAW_RAD * 0.3);
        } else {
          c.phase += dtSim * 8.5;
          c.rig.updateMotion(dtSim, 'walk', c.phase);
        }
        continue;
      } else if (c.job === 'merchant') {
        this.releaseActorPoints(c.id);
      }

      // === 荷運び（自国の建物間・荷物位置緑点で1人ずつ積荷/荷下・均等配分・最寄り空き倉庫） ===
      if (c.job === 'carrier' && (isWorkHours || carrierBusyLoading)) {
        const tCarry0 = performance.now();
        const carrySpeed = GAME_CONFIG.citizens.carrierSpeed;
        const unitHours = GAME_CONFIG.economy.carrierLoadHoursPerUnit;
        const ownerNat = c.nationId === 0 ? null : this.nations.find((n) => n.id === c.nationId) ?? null;
        const ownerRes = c.nationId === 0 ? this.resources : ownerNat?.resources;
        const ownerCaps = c.nationId === 0 ? caps : this.getNationStorageCaps(c.nationId);

        if (ownerRes) {
          // A. 作業場で積み込み中（1個1分・時間外も保持して継続）
          if (c.carrierPhase === 'loading') {
            const src = c.carrySourceId ? buildingById.get(c.carrySourceId) ?? null : null;
            if (!src || src.nationId !== c.nationId || !src.storedResource || src.storedAmount <= 0) {
              c.carrierPhase = 'idle';
              c.carrySourceId = null;
              c.carrierWorkTimerHours = 0;
              c.carrierWorkTotalHours = 0;
              c.carrierPendingAmount = 0;
              this.releaseActorPoints(c.id);
            } else {
              this.refreshPointOccupancy(`cargo_${src.id}`, c.id);
              c.status = '輸送中';
              c.destination = `積込中（${GAME_CONFIG.buildings[src.type].shortName}）`;
              c.carrierWorkTimerHours += dtHours;
              c.phase += dtSim * 2.5;
              c.rig.updateMotion(dtSim, 'idle', c.phase);
              if (c.carrierWorkTimerHours >= c.carrierWorkTotalHours) {
                const res = src.storedResource;
                const plannedDest = c.carryDestId ? buildingById.get(c.carryDestId) ?? null : null;
                const isYardDest =
                  plannedDest &&
                  ((plannedDest.type === 'wood_yard' && res === 'wood') ||
                    (plannedDest.type === 'stone_yard' && res === 'stone'));
                const space = isYardDest
                  ? Math.max(0, this.getBuildingLocalStorageCap(plannedDest) - plannedDest.storedAmount)
                  : Math.max(0, ownerCaps[res] - ownerRes[res]);
                const take = Math.min(c.carrierPendingAmount, Math.floor(src.storedAmount), space);
                if (take > 0) {
                  src.storedAmount -= take;
                  c.carryingResource = res;
                  c.carryingAmount = take;
                  c.carryFromProducer = true;
                  c.rig.setCarrying(true);
                  c.carrierPhase = 'to_dest';
                } else {
                  c.carrierPhase = 'idle';
                }
                c.carrySourceId = null;
                c.carrierWorkTimerHours = 0;
                c.carrierWorkTotalHours = 0;
                c.carrierPendingAmount = 0;
                this.releaseActorPoints(c.id);
                this.clearCitizenRoute(c);
                this.snapshotDirty = true;
              }
              this.recordPerfSample('carrierAssign', performance.now() - tCarry0, 1);
              continue;
            }
          }

          // B. 宮廷・倉庫・市場・資材置き場で荷下ろし中（1個1分・時間外も保持して継続）
          if (c.carrierPhase === 'unloading') {
            const dest = c.carryDestId ? buildingById.get(c.carryDestId) ?? null : null;
            if (!dest || dest.nationId !== c.nationId || !c.carryingResource || c.carryingAmount <= 0) {
              c.carrierPhase = 'idle';
              c.carryDestId = null;
              c.carrierWorkTimerHours = 0;
              c.carrierWorkTotalHours = 0;
              this.releaseActorPoints(c.id);
            } else {
              this.refreshPointOccupancy(`cargo_${dest.id}`, c.id);
              c.status = '輸送中';
              c.destination = `荷下ろし中（${GAME_CONFIG.buildings[dest.type].shortName}）`;
              c.carrierWorkTimerHours += dtHours;
              c.phase += dtSim * 2.5;
              c.rig.updateMotion(dtSim, 'carry', c.phase);
              if (c.carrierWorkTimerHours >= c.carrierWorkTotalHours) {
                const res = c.carryingResource;
                let deposit = 0;
                if (dest.type === 'market' && res === 'food') {
                  const space = Math.max(0, this.getBuildingLocalStorageCap(dest) - dest.storedAmount);
                  deposit = Math.min(space, c.carryingAmount);
                  dest.storedResource = 'food';
                  dest.storedAmount += deposit;
                } else if (
                  (dest.type === 'wood_yard' && res === 'wood') ||
                  (dest.type === 'stone_yard' && res === 'stone')
                ) {
                  const yCap = this.getBuildingLocalStorageCap(dest);
                  const space = Math.max(0, yCap - dest.storedAmount);
                  deposit = Math.min(space, c.carryingAmount);
                  dest.storedResource = res;
                  dest.storedAmount += deposit;
                } else {
                  deposit = this.depositToStorageBuilding(dest, res, c.carryingAmount);
                }
                if (c.nationId === 0 && deposit > 0) {
                  const bcDest = this.getBuildingWorldCenter(dest);
                  const pCol =
                    res === 'gold' ? '#facc15' : res === 'food' ? '#84cc16' : res === 'wood' ? '#d97706' : '#94a3b8';
                  this.spawnWorldPopup(bcDest.wx, dest.baseHeight + 2.4, bcDest.wz, `+${deposit}`, pCol, res, 1.35);
                  gameAudio.play('econ_deposit', 'GameEngine.stepSimulation(荷運び搬入)');
                }
                c.carryingAmount = 0;
                c.carryingResource = null;
                c.carryDestId = null;
                c.carryFromProducer = false;
                c.carrierPhase = 'idle';
                c.carrierWorkTimerHours = 0;
                c.carrierWorkTotalHours = 0;
                c.rig.setCarrying(false);
                this.releaseActorPoints(c.id);
                this.clearCitizenRoute(c);
                this.snapshotDirty = true;
              }
              this.recordPerfSample('carrierAssign', performance.now() - tCarry0, 1);
              continue;
            }
          }

          const isCarrierOnRoadNet = (): boolean => {
            if (!this.map) return false;
            const size = this.map.size;
            const halfMap = size / 2;
            const tx = Math.floor(c.rig.root.position.x + halfMap);
            const tz = Math.floor(c.rig.root.position.z + halfMap);
            if (!inBounds(tx, tz, size)) return false;
            const t = this.map.tiles[getTileIndex(tx, tz, size)];
            if (t.road === 'road' || t.road === 'bridge') return true;
            if (t.buildingId) {
              const b = this.buildingByIdMap.get(t.buildingId);
              if (
                b &&
                (b.type === 'gate_small' ||
                  b.type === 'gate_large' ||
                  b.type === 'capital' ||
                  b.type === 'warehouse' ||
                  b.type === 'market' ||
                  b.type === 'wood_yard' ||
                  b.type === 'stone_yard' ||
                  b.type === 'farm' ||
                  b.type === 'lumber' ||
                  b.type === 'quarry' ||
                  b.type === 'fishery')
              ) {
                return true;
              }
            }
            return false;
          };

          // C. 荷物を持って道路接続先へ搬入（生産所→宮廷/倉庫、保管庫→市場/資材置き場）
          if (c.carryingAmount > 0 && c.carryingResource) {
            c.carrierPhase = 'to_dest';
            const res = c.carryingResource;
            const fromProd = Boolean(c.carryFromProducer);
            const prevDestId = c.carryDestId;
            let dest = c.carryDestId ? buildingById.get(c.carryDestId) ?? null : null;
            const isValidDest = (b: BuildingInstance | null): b is BuildingInstance => {
              if (!b || b.nationId !== c.nationId || !b.completed) return false;
              if (fromProd) {
                if (res === 'wood' && b.type === 'wood_yard') {
                  return b.storedAmount < this.getBuildingLocalStorageCap(b);
                }
                if (res === 'stone' && b.type === 'stone_yard') {
                  return b.storedAmount < this.getBuildingLocalStorageCap(b);
                }
                return (b.type === 'capital' || b.type === 'warehouse') && this.getStorageBuildingFree(b, res) > 0;
              }
              if (b.type === 'market') {
                return res === 'food' && b.storedAmount < this.getBuildingLocalStorageCap(b);
              }
              if (b.type === 'wood_yard') {
                return res === 'wood' && b.storedAmount < this.getBuildingLocalStorageCap(b);
              }
              if (b.type === 'stone_yard') {
                return res === 'stone' && b.storedAmount < this.getBuildingLocalStorageCap(b);
              }
              return false;
            };
            if (!isValidDest(dest)) {
              dest = null;
              let bestDist = Infinity;
              for (const b of this.buildings) {
                if (!isValidDest(b)) continue;
                const cpLocal = getBuildingCargoPointsLocal(b)[0];
                const dd =
                  cpLocal && this.map
                    ? buildingLocalToWorld(b, cpLocal.mx, cpLocal.mz, this.map.size)
                    : this.getBuildingDoorWorld(b);
                const d = Math.hypot(dd.wx - c.rig.root.position.x, dd.wz - c.rig.root.position.z);
                if (d < bestDist) {
                  bestDist = d;
                  dest = b;
                }
              }
              c.carryDestId = dest?.id ?? null;
            }
            if (c.carryDestId !== prevDestId) {
              this.releaseActorPoints(c.id);
            }
            if (dest) {
              c.status = '輸送中';
              const cpLocal = getBuildingCargoPointsLocal(dest)[0];
              const dc =
                cpLocal && this.map
                  ? buildingLocalToWorld(dest, cpLocal.mx, cpLocal.mz, this.map.size)
                  : this.getBuildingDoorWorld(dest);
              const destAllow = new Set([dest.id]);
              const q = { granted: true, targetWx: dc.wx, targetWz: dc.wz };
              const mv = this.moveActorAlongRoute(
                c,
                dc.wx,
                dc.wz,
                carrySpeed,
                dtSim,
                dtHours,
                destAllow,
                true,
                false
              );
              if (!mv.reachable) {
                c.destination = `搬入不可：${c.routeUnreachableReason ?? '橋が必要'}`;
                c.carryDestId = null;
                this.releaseActorPoints(c.id);
              } else {
                c.destination = `${GAME_CONFIG.buildings[dest.type].shortName}へ搬入`;
                if (q.granted && mv.distToGoal < 0.72) {
                  c.carrierPhase = 'unloading';
                  c.carrierWorkTimerHours = 0;
                  c.carrierWorkTotalHours = Math.max(unitHours, c.carryingAmount * unitHours);
                  c.destination = `荷下ろし中（${GAME_CONFIG.buildings[dest.type].shortName}）`;
                  this.snapshotDirty = true;
                }
              }
              c.phase += dtSim * 9.2;
              c.rig.updateMotion(dtSim, mv.reachable ? 'carry' : 'idle', c.phase);
              this.recordPerfSample('carrierAssign', performance.now() - tCarry0, 1);
              continue;
            }
          } else {
            // D. 道路接続された集荷先と搬入先のペアを厳密選定
            //    ①生産所(farm/lumber/quarry/fishery) → 資材置き場/宮廷/倉庫
            //    ②宮廷/倉庫 → 市場(food)・木材置き場(wood)・石材置き場(stone)
            const prevSrcId = c.carrySourceId;
            let src = c.carrySourceId ? buildingById.get(c.carrySourceId) ?? null : null;
            const grp = this.stepCarrierBldsByNation.get(c.nationId);
            const myCompleted = grp?.myCompleted ?? [];
            const storageBlds = grp?.storageBlds ?? [];
            const needMarketBlds = grp?.needMarketBlds ?? [];
            const needWoodYardBlds = grp?.needWoodYardBlds ?? [];
            const needStoneYardBlds = grp?.needStoneYardBlds ?? [];

            const pickRoadConnectedDestForStorage = (
              sBld: BuildingInstance,
              res: ResourceKey
            ): BuildingInstance | null => {
              // ver.0.28：道路接続の必須条件を廃止（最寄りの搬入先を選定）
              const list =
                res === 'food'
                  ? needMarketBlds
                  : res === 'wood'
                    ? needWoodYardBlds
                    : res === 'stone'
                      ? needStoneYardBlds
                      : [];
              if (list.length === 0) return null;
              const sc = this.getBuildingWorldCenter(sBld);
              let best: BuildingInstance | null = null;
              let bestD = Infinity;
              for (const d of list) {
                const dc = this.getBuildingWorldCenter(d);
                const dist = Math.hypot(dc.wx - sc.wx, dc.wz - sc.wz);
                if (dist < bestD) {
                  bestD = dist;
                  best = d;
                }
              }
              return best;
            };
            const pickStorageDestForProducer = (pBld: BuildingInstance, res: ResourceKey): BuildingInstance | null => {
              // ver.0.28：道路接続がなくても集荷・搬入可能（道・橋は1.3倍の移動速度ボーナス）
              const pc = this.getBuildingWorldCenter(pBld);
              const pickNearest = (candidates: BuildingInstance[]): BuildingInstance | null => {
                let best: BuildingInstance | null = null;
                let bestD = Infinity;
                for (const d of candidates) {
                  const dc = this.getBuildingWorldCenter(d);
                  const dist = Math.hypot(dc.wx - pc.wx, dc.wz - pc.wz);
                  if (dist < bestD) {
                    bestD = dist;
                    best = d;
                  }
                }
                return best;
              };
              if (res === 'wood' && needWoodYardBlds.length > 0) {
                const y = pickNearest(needWoodYardBlds);
                if (y) return y;
              } else if (res === 'stone' && needStoneYardBlds.length > 0) {
                const y = pickNearest(needStoneYardBlds);
                if (y) return y;
              }
              const freeStores = storageBlds.filter((d) => this.getStorageBuildingFree(d, res) > 0);
              return pickNearest(freeStores);
            };
            void isCarrierOnRoadNet;

            const resolveSrcWork = (
              b: BuildingInstance | null
            ): { res: ResourceKey; fromProd: boolean; dest: BuildingInstance; avail: number; space: number } | null => {
              if (!b || b.nationId !== c.nationId || !b.completed) return null;
              if (b.type === 'farm' || b.type === 'lumber' || b.type === 'quarry' || b.type === 'fishery') {
                if (!b.storedResource || b.storedAmount < 1) return null;
                const d = pickStorageDestForProducer(b, b.storedResource);
                if (!d) return null;
                const space =
                  d.type === 'wood_yard' || d.type === 'stone_yard'
                    ? Math.max(0, this.getBuildingLocalStorageCap(d) - d.storedAmount)
                    : Math.max(0, ownerCaps[b.storedResource] - ownerRes[b.storedResource]);
                if (space <= 0) return null;
                return { res: b.storedResource, fromProd: true, dest: d, avail: Math.floor(b.storedAmount), space };
              }
              if (b.type === 'capital' || b.type === 'warehouse') {
                const st = this.ensureStorageBuildingInit(b);
                const totRes = this.stepCarrierResCountsByNation.get(c.nationId);
                const assignedResCounts: Record<ResourceKey, number> = {
                  gold: (totRes?.gold ?? 0) - (c.carryingResource === 'gold' ? 1 : 0),
                  food: (totRes?.food ?? 0) - (c.carryingResource === 'food' ? 1 : 0),
                  wood: (totRes?.wood ?? 0) - (c.carryingResource === 'wood' ? 1 : 0),
                  stone: (totRes?.stone ?? 0) - (c.carryingResource === 'stone' ? 1 : 0),
                };
                const constructingNeedingWood = this.buildings.some(
                  (tb) =>
                    tb.nationId === c.nationId &&
                    !tb.completed &&
                    !tb.supplyExempt &&
                    (tb.suppliedResources?.wood ?? 0) < (GAME_CONFIG.buildings[tb.type].cost.wood ?? 0)
                );
                const marketCapNow = needMarketBlds[0] ? this.getBuildingLocalStorageCap(needMarketBlds[0]) : GAME_CONFIG.economy.marketStorageCap;
                const woodYardCapNow = needWoodYardBlds[0] ? this.getBuildingLocalStorageCap(needWoodYardBlds[0]) : (GAME_CONFIG.buildings.wood_yard.localStorageCap ?? 300);
                const stoneYardCapNow = needStoneYardBlds[0] ? this.getBuildingLocalStorageCap(needStoneYardBlds[0]) : (GAME_CONFIG.buildings.stone_yard.localStorageCap ?? 300);
                const candidates: Array<{ res: ResourceKey; avail: number; cap: number; cur: number; urgency: number }> = [
                  {
                    res: 'food',
                    avail: Math.floor(st.food),
                    cap: marketCapNow,
                    cur: 0,
                    urgency:
                      (needMarketBlds[0]
                        ? (marketCapNow - needMarketBlds[0].storedAmount) / Math.max(1, marketCapNow)
                        : 0) - assignedResCounts.food * 0.5,
                  },
                  {
                    res: 'wood',
                    avail: Math.floor(st.wood),
                    cap: woodYardCapNow,
                    cur: 0,
                    urgency:
                      (needWoodYardBlds[0]
                        ? (woodYardCapNow - needWoodYardBlds[0].storedAmount) / Math.max(1, woodYardCapNow)
                        : 0) +
                      (constructingNeedingWood ? 2.0 : 0) +
                      (needWoodYardBlds[0] && needWoodYardBlds[0].storedAmount <= 0 ? 1.5 : 0) -
                      assignedResCounts.wood * 0.5,
                  },
                  {
                    res: 'stone',
                    avail: Math.floor(st.stone),
                    cap: stoneYardCapNow,
                    cur: 0,
                    urgency:
                      (needStoneYardBlds[0]
                        ? (stoneYardCapNow - needStoneYardBlds[0].storedAmount) / Math.max(1, stoneYardCapNow)
                        : 0) - assignedResCounts.stone * 0.5,
                  },
                ];
                candidates.sort((c1, c2) => c2.urgency - c1.urgency);
                for (const cand of candidates) {
                  if (cand.avail < 1) continue;
                  const d = pickRoadConnectedDestForStorage(b, cand.res);
                  if (!d) continue;
                  const dCap = this.getBuildingLocalStorageCap(d);
                  const space = Math.max(0, dCap - Math.floor(d.storedAmount));
                  if (space > 0) {
                    return { res: cand.res, fromProd: false, dest: d, avail: cand.avail, space };
                  }
                }
              }
              return null;
            };

            let srcWork = resolveSrcWork(src);
            if (!srcWork) {
              src = null;
              const idleUntil = this.carrierIdleUntilHourMap.get(c.id) ?? -1;
              if (this.totalGameHours >= idleUntil) {
                let bestAssigned = Infinity;
                let bestAmount = -1;
                for (const b of myCompleted) {
                  const w = resolveSrcWork(b);
                  if (!w) continue;
                  const rawAssigned = this.stepCarrierAssignedBySrcId.get(b.id) ?? 0;
                  const assigned = c.carrySourceId === b.id ? Math.max(0, rawAssigned - 1) : rawAssigned;
                  if (assigned < bestAssigned || (assigned === bestAssigned && w.avail > bestAmount)) {
                    bestAssigned = assigned;
                    bestAmount = w.avail;
                    src = b;
                    srcWork = w;
                  }
                }
                if (!srcWork) {
                  // 空振り時はゲーム内約5分間（0.08h）再走査を控え、10倍速時の24連打走査を防止
                  this.carrierIdleUntilHourMap.set(c.id, this.totalGameHours + 0.08);
                } else {
                  this.carrierIdleUntilHourMap.delete(c.id);
                  if (src) {
                    this.stepCarrierAssignedBySrcId.set(
                      src.id,
                      (this.stepCarrierAssignedBySrcId.get(src.id) ?? 0) + 1
                    );
                  }
                }
              }
              c.carrySourceId = src?.id ?? null;
            }
            if (c.carrySourceId !== prevSrcId) {
              this.releaseActorPoints(c.id);
            }
            if (src && srcWork) {
              const srcRes = srcWork.res;
              c.carrierPhase = 'to_src';
              c.status = '輸送中';
              const cpLocal = getBuildingCargoPointsLocal(src)[0];
              const sc =
                cpLocal && this.map
                  ? buildingLocalToWorld(src, cpLocal.mx, cpLocal.mz, this.map.size)
                  : this.getBuildingDoorWorld(src);
              const srcAllow = new Set([src.id]);
              const q = { granted: true, targetWx: sc.wx, targetWz: sc.wz };
              const mv = this.moveActorAlongRoute(
                c,
                sc.wx,
                sc.wz,
                carrySpeed,
                dtSim,
                dtHours,
                srcAllow,
                true,
                false
              );
              if (!mv.reachable) {
                c.destination = `集荷不可：${c.routeUnreachableReason ?? '橋が必要'}`;
                c.carrySourceId = null;
                this.releaseActorPoints(c.id);
              } else {
                c.destination = `${GAME_CONFIG.buildings[src.type].shortName}へ集荷`;
                if (q.granted && mv.distToGoal < 0.72) {
                  const take = Math.min(GAME_CONFIG.economy.carrierMaxLoad, srcWork.avail, srcWork.space);
                  if (take > 0) {
                    if (!srcWork.fromProd && (src.type === 'capital' || src.type === 'warehouse')) {
                      const taken = Math.floor(this.deductFromSpecificStorageBuilding(src, srcRes, take));
                      if (taken > 0) {
                        if (c.nationId === 0 && (srcRes === 'wood' || srcRes === 'stone')) {
                          this.dayConstructionSpent[srcRes] += taken;
                        }
                        c.carryingResource = srcRes;
                        c.carryingAmount = taken;
                        c.carryFromProducer = false;
                        c.carryDestId = srcWork.dest.id;
                        c.rig.setCarrying(true);
                        c.carrySourceId = null;
                        c.carrierPhase = 'to_dest';
                        this.releaseActorPoints(c.id);
                        this.clearCitizenRoute(c);
                        this.snapshotDirty = true;
                      } else {
                        c.carrySourceId = null;
                        c.carrierPhase = 'idle';
                        this.releaseActorPoints(c.id);
                      }
                    } else {
                      c.carrierPhase = 'loading';
                      c.carryFromProducer = true;
                      c.carryDestId = srcWork.dest.id;
                      c.carrierPendingAmount = take;
                      c.carrierWorkTimerHours = 0;
                      c.carrierWorkTotalHours = Math.max(unitHours, take * unitHours);
                      c.destination = `積込中（${GAME_CONFIG.buildings[src.type].shortName}）`;
                      this.snapshotDirty = true;
                    }
                  } else {
                    c.carrySourceId = null;
                    c.carrierPhase = 'idle';
                    this.releaseActorPoints(c.id);
                  }
                }
              }
              c.phase += dtSim * 9.0;
              c.rig.updateMotion(dtSim, mv.reachable ? 'walk' : 'idle', c.phase);
              this.recordPerfSample('carrierAssign', performance.now() - tCarry0, 1);
              continue;
            } else {
              c.carrierPhase = 'idle';
              this.releaseActorPoints(c.id);
            }
          }
        }
        this.recordPerfSample('carrierAssign', performance.now() - tCarry0, 1);
      } else if (c.job === 'carrier') {
        this.releaseActorPoints(c.id);
        c.carrySourceId = null;
        c.carryDestId = null;
        c.carrierPhase = 'idle';
      }

      // === 農夫・木こり・石工・漁師の現地作業（農夫は沼地固定速度、漁師は漁船乗船） ===
      const tJob0 = performance.now();
      try {
      if (workBld && (c.job === 'farmer' || c.job === 'lumberjack' || c.job === 'miner' || c.job === 'fisherman')) {
        if (c.job === 'fisherman' && workBld.type === 'fishery' && workBld.completed) {
          const activeBoat = workBld.fishingBoats?.find(
            (bt) => bt.workerId === c.id && bt.phase !== 'docked'
          );
          if (activeBoat) {
            // 出漁〜荷揚げ中は stepFisheryBoats が船位置・モーションを更新
            continue;
          }
          const fisheryCap = this.getBuildingLocalStorageCap(workBld);
          if (!isWorkHours || isWorkerReturnHour || workBld.storedAmount >= fisheryCap) {
            c.status = isWorkHours ? '勤務中' : '自由時間';
            c.destination =
              workBld.storedAmount >= fisheryCap ? '貯蔵満杯（待機）' : '停泊・終業待機';
            c.phase += dtSim * 2.0;
            c.rig.updateMotion(dtSim, 'idle', c.phase);
            if (isWorkHours) continue;
          } else {
            const availBoat = workBld.fishingBoats?.find(
              (bt) => bt.phase === 'docked' && !bt.workerId
            );
            if (availBoat) {
              const door = this.getBuildingDoorWorld(workBld);
              const mv = this.moveActorAlongRoute(
                c,
                door.wx,
                door.wz,
                GAME_CONFIG.citizens.walkSpeed,
                dtSim,
                dtHours,
                new Set([workBld.id])
              );
              c.status = '勤務中';
              c.destination = '漁港へ移動中';
              if (mv.distToGoal < 0.85) {
                availBoat.workerId = c.id;
                availBoat.phase = 'sailing';
                availBoat.tripTimerHours = 0;
                availBoat.catchAmount = 0;
                const tgt = this.findSeaRoamTarget(workBld, availBoat.slotIndex);
                availBoat.targetX = tgt.wx;
                availBoat.targetZ = tgt.wz;
                c.workPhase = 'working';
                this.clearCitizenRoute(c);
              } else {
                c.phase += dtSim * 8.8;
                c.rig.updateMotion(dtSim, mv.reachable ? 'walk' : 'idle', c.phase);
              }
              continue;
            }
          }
        }
      }

      if (workBld && isWorkHours && (c.job === 'farmer' || c.job === 'lumberjack' || c.job === 'miner')) {
        c.status = '勤務中';
        const door = this.getBuildingDoorWorld(workBld);
        const halfPenalty = workBld.hp <= workBld.maxHp * 0.5 ? 0.5 : 1.0;
        const maxCarry = GAME_CONFIG.economy.workerCarryMax;
        const mustReturnNow =
          c.job !== 'farmer' && (c.workCarryAmount >= maxCarry || (isWorkerReturnHour && c.workCarryAmount > 0));

        if (mustReturnNow && c.workPhase !== 'returning') {
          c.workPhase = 'returning';
          c.workTargetId = null;
          this.clearCitizenRoute(c);
        }

        // 1. 成果を持って建物出入口へ帰還・納品（満杯なら持ったまま作業場で待機）
        if (c.workPhase === 'returning' && c.workCarryResource && c.workCarryAmount > 0) {
          c.destination = `${GAME_CONFIG.buildings[workBld.type].shortName}へ納品（${c.workCarryAmount}/${maxCarry}）`;
          c.rig.setCarrying(true);
          const mv = this.moveActorAlongRoute(
            c,
            door.wx,
            door.wz,
            GAME_CONFIG.citizens.walkSpeed,
            dtSim,
            dtHours,
            new Set([workBld.id])
          );
          if (mv.distToGoal < 0.72) {
            const bCap = this.getBuildingLocalStorageCap(workBld);
            const space = Math.max(0, bCap - workBld.storedAmount);
            if (space <= 0) {
              // 貯蔵満杯：持ったまま作業場で待つ（捨てない）
              c.destination = `満杯待機（携行${c.workCarryAmount}）`;
              c.phase += dtSim * 2.0;
              c.rig.updateMotion(dtSim, 'carry', c.phase);
              continue;
            }
            const prevStored = workBld.storedAmount;
            const deposit = Math.min(space, c.workCarryAmount);
            workBld.storedResource = c.workCarryResource;
            workBld.storedAmount += deposit;
            if (c.workCarryResource === 'food' && deposit > 0 && c.nationId > 0) {
              const nat = this.nations.find((n) => n.id === c.nationId);
              if (nat) {
                nat.foodProdEvents = nat.foodProdEvents ?? [];
                nat.foodProdEvents.push({ hour: this.totalGameHours, amount: deposit });
              }
            }
            if (c.nationId === 0 && prevStored < bCap && workBld.storedAmount >= bCap) {
              gameAudio.play(
                'econ_storage_full',
                `GameEngine.stepSimulation(${GAME_CONFIG.buildings[workBld.type].shortName}満杯)`,
                { isOffscreen: this.isWorldPosOffscreen(door.wx, door.wz) }
              );
            }
            c.workCarryAmount -= deposit;
            if (c.workCarryAmount <= 0) {
              c.workCarryResource = null;
              c.workCarryAmount = 0;
              c.workPhase = 'idle';
              c.rig.setCarrying(false);
            }
            c.workTargetId = null;
            this.clearCitizenRoute(c);
            this.snapshotDirty = true;
          }
          c.phase += dtSim * 9.0;
          c.rig.updateMotion(dtSim, 'carry', c.phase);
          continue;
        }

        // 17時以降は新しい採取に出ず作業場で待機（農夫は時間内連続生産）
        if (isWorkerReturnHour && c.job !== 'farmer') {
          c.workPhase = 'idle';
          c.workTargetId = null;
          c.destination = '終業待機';
          c.phase += dtSim * 2.0;
          c.rig.updateMotion(dtSim, 'idle', c.phase);
          continue;
        }

        // 満杯なら建物前で待機
        if (workBld.storedAmount >= this.getBuildingLocalStorageCap(workBld) && c.workCarryAmount <= 0) {
          c.workPhase = 'idle';
          c.workTargetId = null;
          c.destination = '貯蔵満杯（待機）';
          c.phase += dtSim * 2.0;
          c.rig.updateMotion(dtSim, 'idle', c.phase);
          continue;
        }

        // 2. 作業対象の選定・予約（木こり＆石工は自分に近いマスを選び・他木回避）
        if (c.workPhase === 'idle') {
          if (c.job === 'lumberjack' && this.terrainVisuals) {
            const tTree0 = performance.now();
            const reserved = this.getBlockedWorkTargetIds(c.id);
            const tree = this.terrainVisuals.findNearestTree(
              workBld.originX,
              workBld.originZ,
              workBld.size,
              GAME_CONFIG.economy.lumberChopRadius,
              reserved
            );
            if (!tree) {
              this.recordPerfSample('treeReach', performance.now() - tTree0, 1);
              c.destination = '周囲に木なし（待機）';
              c.phase += dtSim * 2.0;
              c.rig.updateMotion(dtSim, 'idle', c.phase);
              continue;
            }
            c.workTargetId = tree.id;
            const adj = this.findWalkableAdjacentSpot(
              tree.wx,
              tree.wz,
              false,
              c.rig.root.position.x,
              c.rig.root.position.z,
              tree.id
            );
            this.recordPerfSample('treeReach', performance.now() - tTree0, 1);
            if (!adj) {
              let blockedMap = this.unreachableWorkTargets.get(c.id);
              if (!blockedMap) {
                blockedMap = new Map<number, number>();
                this.unreachableWorkTargets.set(c.id, blockedMap);
              }
              blockedMap.set(tree.id, this.totalGameHours + 6);
              c.workTargetId = null;
              c.workPhase = 'idle';
              c.destination = '近づける木を検索中';
              c.phase += dtSim * 2.0;
              c.rig.updateMotion(dtSim, 'idle', c.phase);
              continue;
            }
            c.workTargetX = adj.wx;
            c.workTargetZ = adj.wz;
            c.workPhase = 'to_site';
            c.workProgressHours = 0;
            this.clearCitizenRoute(c);
          } else if (c.job === 'miner' && this.terrainVisuals) {
            const tRock0 = performance.now();
            const reserved = this.getBlockedWorkTargetIds(c.id);
            const rock = this.terrainVisuals.findNearestRock(
              workBld.originX,
              workBld.originZ,
              workBld.size,
              GAME_CONFIG.economy.quarryRadius,
              reserved
            );
            if (!rock) {
              this.recordPerfSample('treeReach', performance.now() - tRock0, 1);
              c.destination = '周囲に岩なし（待機）';
              c.phase += dtSim * 2.0;
              c.rig.updateMotion(dtSim, 'idle', c.phase);
              continue;
            }
            c.workTargetId = rock.id;
            const adj = this.findWalkableAdjacentSpot(
              rock.wx,
              rock.wz,
              false,
              c.rig.root.position.x,
              c.rig.root.position.z,
              rock.id
            );
            this.recordPerfSample('treeReach', performance.now() - tRock0, 1);
            if (!adj) {
              let blockedMap = this.unreachableWorkTargets.get(c.id);
              if (!blockedMap) {
                blockedMap = new Map<number, number>();
                this.unreachableWorkTargets.set(c.id, blockedMap);
              }
              blockedMap.set(rock.id, this.totalGameHours + 6);
              c.workTargetId = null;
              c.workPhase = 'idle';
              c.destination = '近づける岩を検索中';
              c.phase += dtSim * 2.0;
              c.rig.updateMotion(dtSim, 'idle', c.phase);
              continue;
            }
            c.workTargetX = adj.wx;
            c.workTargetZ = adj.wz;
            c.workPhase = 'to_site';
            c.workProgressHours = 0;
            this.clearCitizenRoute(c);
          } else if (c.job === 'farmer' && this.map) {
            const spots = getFarmFieldLocalSpots();
            const sp = spots[c.slotIndex % spots.length];
            const wp = buildingLocalToWorld(workBld, sp.mx, sp.mz, this.map.size);
            c.workTargetId = null;
            c.workTargetX = wp.wx;
            c.workTargetZ = wp.wz;
            c.workPhase = 'to_site';
            c.workProgressHours = 0;
            this.clearCitizenRoute(c);
          }
        }

        // 3. 現地へ移動
        if (c.workPhase === 'to_site') {
          c.destination =
            c.job === 'lumberjack' ? '木へ移動中' : c.job === 'miner' ? '岩へ移動中' : '農場へ移動中';
          const mv = this.moveActorAlongRoute(
            c,
            c.workTargetX,
            c.workTargetZ,
            GAME_CONFIG.citizens.walkSpeed,
            dtSim,
            dtHours,
            new Set([workBld.id]),
            false
          );
          if (!mv.reachable) {
            if ((c.job === 'lumberjack' || c.job === 'miner') && c.workTargetId !== null) {
              let blockedMap = this.unreachableWorkTargets.get(c.id);
              if (!blockedMap) {
                blockedMap = new Map<number, number>();
                this.unreachableWorkTargets.set(c.id, blockedMap);
              }
              blockedMap.set(c.workTargetId, this.totalGameHours + 6);
              c.workTargetId = null;
              c.workPhase = 'idle';
              this.clearCitizenRoute(c);
              c.destination = '迂回先を再検索中';
              c.phase += dtSim * 2.0;
              c.rig.updateMotion(dtSim, 'idle', c.phase);
              continue;
            }
            c.destination = `移動不可：${c.routeUnreachableReason ?? '橋が必要'}`;
            c.phase += dtSim * 2.0;
            c.rig.updateMotion(dtSim, 'idle', c.phase);
            continue;
          }
          if (mv.distToGoal < 0.65) {
            c.workPhase = 'working';
            c.workProgressHours = 0;
          }
          c.phase += dtSim * 8.8;
          c.rig.updateMotion(dtSim, 'walk', c.phase);
          continue;
        }

        // 4. 現地で作業（農夫は沼地固定速度 2時間6個 を連続納品、木こり・石工は携行して帰還）
        if (c.workPhase === 'working') {
          // ver.0.29：農夫が農場の作業地点から離れている（戸口など）場合や未割当・未完成農場への誤加算を完全防止
          if (c.job === 'farmer') {
            const assignedValid =
              workBld &&
              workBld.completed &&
              workBld.type === 'farm' &&
              workBld.nationId === c.nationId &&
              c.workBuildingId === workBld.id;
            const distToSpot = Math.hypot(
              c.rig.root.position.x - c.workTargetX,
              c.rig.root.position.z - c.workTargetZ
            );
            if (!assignedValid || distToSpot > 1.35) {
              c.workPhase = assignedValid ? 'to_site' : 'idle';
              c.workProgressHours = 0;
              this.clearCitizenRoute(c);
              continue;
            }
          }
          if (c.nationId === 0) {
            if (!firstPlayerWorkingAny) firstPlayerWorkingAny = c;
            if (
              !firstPlayerWorkingOnscreen &&
              !this.isWorldPosOffscreen(c.rig.root.position.x, c.rig.root.position.z)
            ) {
              firstPlayerWorkingOnscreen = c;
            }
          }
          const motion: HumanMotion =
            c.job === 'lumberjack' ? 'chop' : c.job === 'miner' ? 'mine' : 'farm';
          const farmPer2h =
            c.job === 'farmer'
              ? this.isFarmSwamp(workBld)
                ? GAME_CONFIG.economy.farmSwampFoodPer2HoursPerFarmer
                : GAME_CONFIG.economy.farmPlainsFoodPer2HoursPerFarmer
              : 0;
          c.destination =
            c.job === 'lumberjack'
              ? `伐採中（携行${c.workCarryAmount}/${maxCarry}）`
              : c.job === 'miner'
              ? `採石中（携行${c.workCarryAmount}/${maxCarry}）`
              : `農作業中（2時間${farmPer2h}食糧）`;
          const wEra = (workBld.era ?? this.getNationEra(c.nationId)) as EraIndex;
          const eraStats = getEraBuildingStats(workBld.type, wEra);
          const eraBonus = this.getNationEraBonus(c.nationId);
          const roadEff = this.getBuildingRoadEfficiencyMult(workBld);
          const workSpeedMult =
            this.getNationWorkSpeedMult(c.nationId) *
            eraStats.gatherMult *
            eraBonus.productionMult *
            eraBonus.gatherSpeedMult *
            roadEff;
          c.workProgressHours += dtHours * halfPenalty * workSpeedMult;
          c.phase += dtSim * 3.0;
          c.rig.updateMotion(dtSim, motion, c.phase);

          if (c.job === 'farmer') {
            const bCap = this.getBuildingLocalStorageCap(workBld);
            const prodMult = this.numCheat('productionMult', 1, c.nationId);
            const ratePerHour = (farmPer2h / 2) * prodMult * halfPenalty * workSpeedMult;
            const space = Math.max(0, bCap - workBld.storedAmount);
            if (space <= 0) {
              c.destination = '貯蔵満杯（待機）';
              continue;
            }
            const produced = Math.min(space, ratePerHour * dtHours);
            if (produced > 0) {
              const prevStored = workBld.storedAmount;
              workBld.storedResource = 'food';
              workBld.storedAmount += produced;
              if (c.nationId > 0) {
                const nat = this.nations.find((n) => n.id === c.nationId);
                if (nat) {
                  nat.foodProdEvents = nat.foodProdEvents ?? [];
                  nat.foodProdEvents.push({ hour: this.totalGameHours, amount: produced });
                }
              }
              if (c.nationId === 0 && prevStored < bCap && workBld.storedAmount >= bCap) {
                gameAudio.play('econ_storage_full', 'GameEngine.stepSimulation(農場満杯)', {
                  isOffscreen: this.isWorldPosOffscreen(door.wx, door.wz),
                });
              }
              this.snapshotDirty = true;
            }
            continue;
          }

          const requiredHours =
            c.job === 'lumberjack'
              ? GAME_CONFIG.economy.lumberChopHours
              : c.workTargetId !== null && this.terrainVisuals
                ? this.terrainVisuals.getRockMineHours(c.workTargetId)
                : GAME_CONFIG.economy.rockTypes[1].mineHours;

          if (c.workProgressHours >= requiredHours) {
            c.workProgressHours = 0;
            if (c.job === 'lumberjack' && this.terrainVisuals && c.workTargetId !== null) {
              const removed = this.terrainVisuals.removeTreeById(
                c.workTargetId,
                workBld.id,
                this.totalGameHours
              );
              c.workTargetId = null;
              if (removed) {
                c.workCarryResource = 'wood';
                const lumEra = (workBld.era ?? this.getNationEra(c.nationId)) as EraIndex;
                const eraWood = Math.max(
                  GAME_CONFIG.economy.lumberWoodPerTree,
                  Math.round(getEraDef(lumEra).lumberPer30MinPair / 2)
                );
                c.workCarryAmount = Math.min(maxCarry, c.workCarryAmount + eraWood);
                c.workPhase = c.workCarryAmount >= maxCarry || isWorkerReturnHour ? 'returning' : 'idle';
              } else {
                c.workPhase = 'idle';
              }
            } else if (c.job === 'miner') {
              if (this.terrainVisuals && c.workTargetId !== null) {
                const want = Math.max(0, maxCarry - c.workCarryAmount);
                const res = this.terrainVisuals.mineRockById(
                  c.workTargetId,
                  want,
                  this.totalGameHours
                );
                if (res.taken > 0) {
                  c.workCarryResource = 'stone';
                  c.workCarryAmount = Math.min(maxCarry, c.workCarryAmount + res.taken);
                }
                if (res.depleted) {
                  c.workTargetId = null;
                }
                c.workPhase =
                  c.workCarryAmount >= maxCarry || isWorkerReturnHour
                    ? 'returning'
                    : res.depleted
                      ? 'idle'
                      : 'working';
              } else {
                c.workTargetId = null;
                c.workPhase = 'idle';
              }
            }
            this.clearCitizenRoute(c);
          }
          continue;
        }
      }

      // === 自由時間（所属国の民家・宮廷門外を基準に行動） ===
      c.status = '自由時間';
      let anchorX = c.baseX;
      let anchorZ = c.baseZ;
      if (homeBld && homeBld.nationId === c.nationId) {
        c.destination = '自宅周辺・城下';
        const hc = this.getBuildingApproachTarget(homeBld);
        anchorX = hc.wx;
        anchorZ = hc.wz;
      } else if (ownCapBld && this.map) {
        c.destination = '宮廷の門外';
        const gKey = `${ownCapBld.id}:${c.nationId}`;
        let gateSpots = this.cachedGateSpots.get(gKey);
        if (!gateSpots) {
          gateSpots = getCapitalGateExteriorSpots(ownCapBld, this.map.size).filter((sp) =>
            this.isOutsideBuildingWalkablePos(sp.wx, sp.wz, false, c.nationId)
          );
          this.cachedGateSpots.set(gKey, gateSpots);
        }
        if (gateSpots.length > 0) {
          const sp = gateSpots[c.slotIndex % gateSpots.length];
          anchorX = sp.wx;
          anchorZ = sp.wz;
        }
      } else {
        c.destination = '城下広場';
      }

      if (c.waitTimer > 0) {
        c.waitTimer -= dtSim;
        c.phase += dtSim * 2.2;
        c.headYaw = THREE.MathUtils.damp(c.headYaw, c.headYawTarget, 4.5, dtSim);
        c.rig.setHeadYaw(c.headYaw);
        c.rig.updateMotion(dtSim, 'idle', c.phase);
        if (c.waitTimer <= 0) {
          const curY = c.rig.root.position.y;
          const maxStep = GAME_CONFIG.map.maxStepForLandRoute + 0.05;
          const rx = anchorX + (Math.random() - 0.5) * 4.2;
          const rz = anchorZ + (Math.random() - 0.5) * 3.4;
          const targetH = this.getGroundHeightAtWorld(rx, rz, curY);
          const anchorH = this.getGroundHeightAtWorld(anchorX, anchorZ, curY);
          if (
            this.isOutsideBuildingWalkablePos(rx, rz, c.job === 'carrier', c.nationId) &&
            Math.abs(targetH - curY) <= maxStep
          ) {
            c.targetX = rx;
            c.targetZ = rz;
          } else if (
            this.isOutsideBuildingWalkablePos(anchorX, anchorZ, c.job === 'carrier', c.nationId) &&
            Math.abs(anchorH - curY) <= maxStep
          ) {
            c.targetX = anchorX;
            c.targetZ = anchorZ;
          } else {
            c.targetX = c.rig.root.position.x;
            c.targetZ = c.rig.root.position.z;
          }
          c.headYawTarget = 0;
        }
      } else {
        if (!this.isOutsideBuildingWalkablePos(c.targetX, c.targetZ, c.job === 'carrier', c.nationId)) {
          if (this.isOutsideBuildingWalkablePos(anchorX, anchorZ, c.job === 'carrier', c.nationId)) {
            c.targetX = anchorX;
            c.targetZ = anchorZ;
          } else {
            c.targetX = c.rig.root.position.x;
            c.targetZ = c.rig.root.position.z;
            c.waitTimer = 1.5;
            c.phase += dtSim * 2.2;
            c.rig.updateMotion(dtSim, 'idle', c.phase);
            continue;
          }
          this.clearCitizenRoute(c);
        }
        const mv = this.moveActorAlongRoute(
          c,
          c.targetX,
          c.targetZ,
          0.78,
          dtSim,
          dtHours,
          undefined,
          c.job === 'carrier'
        );
        if (mv.distToGoal < 0.25 || !mv.reachable) {
          if (!mv.reachable) {
            c.targetX = c.rig.root.position.x;
            c.targetZ = c.rig.root.position.z;
            this.clearCitizenRoute(c);
          }
          c.waitTimer = 1.4 + Math.random() * 2.2;
          c.headYawTarget = (Math.random() * 2 - 1) * HEAD_MAX_YAW_RAD * 0.85;
        } else {
          c.phase += dtSim * 8.5;
          c.headYaw = THREE.MathUtils.damp(c.headYaw, 0, 5.0, dtSim);
          c.rig.setHeadYaw(c.headYaw);
          c.rig.updateMotion(dtSim, 'walk', c.phase);
        }
      }
      } finally {
        this.recordPerfSample('jobSelect', performance.now() - tJob0, 1);
      }
    }

    const harvestSoundActor = firstPlayerWorkingOnscreen ?? firstPlayerWorkingAny;
    if (harvestSoundActor) {
      const nowMs = performance.now();
      if (nowMs - this.lastWorkerHarvestSoundMs >= 950) {
        this.lastWorkerHarvestSoundMs = nowMs;
        gameAudio.play(
          'dev_worker_harvest',
          `GameEngine.stepSimulation(${GAME_CONFIG.citizens.jobs[harvestSoundActor.job].label})`,
          { isOffscreen: !firstPlayerWorkingOnscreen }
        );
      }
    }

    // 廃止：人同士は通り抜けられるため押し出し分離を行わない

    // 3. 仕様書12：自然な金銭増加・自然な食糧減少を廃止（市場購入でのみ変動）
    const pop = this.getPlayerPopulationCount();
    this.syncNationResourceAggregate(0);
    void caps;

    // 4. 移住者の到着（宮廷門外へ登場）
    const housingCap = this.getHousingCap();
    if (this.immigrantQueue.length > 0) {
      this.immigrantQueue[0].remainingHours -= dtHours;
      if (this.immigrantQueue[0].remainingHours <= 0) {
        this.immigrantQueue.shift();
        if (this.getPlayerPopulationCount() < housingCap && capBld && this.map) {
          const gateSpots = getCapitalGateExteriorSpots(capBld, this.map.size);
          const sp = gateSpots[pop % gateSpots.length];
          this.spawnCivilianActor(sp.wx, capBld.baseHeight, sp.wz, 0);
          this.syncCitizenHomesAndJobs();
          gameAudio.play('build_complete', 'GameEngine.stepSimulation(移住者到着)');
          this.showToast('新しい移住者1名が到着しました。', 'success');
        }
        this.snapshotDirty = true;
      }
    }

    // 5. 兵の訓練完了 → 既存住民1人を兵士に転向
    if (this.trainingQueue.length > 0) {
      this.trainingQueue[0].remainingHours -= dtHours;
      if (this.trainingQueue[0].remainingHours <= 0) {
        const done = this.trainingQueue.shift()!;
        const ok = this.promoteOneCitizenToSoldier(done.weapon, done.buildingId);
        if (ok) {
          gameAudio.play('mil_train_done', 'GameEngine.stepSimulation(訓練完了)');
          this.showToast(
            `${GAME_CONFIG.weapons[done.weapon].name}兵1名の訓練が完了しました。`,
            'success'
          );
        }
        this.snapshotDirty = true;
      }
    }
    // 6. ver.0.32：建物強化/時代進化・武器研究進行・食事消費
    this.stepBuildingUpgrades(dtHours);
    this.stepWeaponResearch(dtHours);
    this.checkMealConsumption();
  }

  private simulate(dtReal: number): void {
    // タイトル画面のトーストや選択リングは毎フレーム更新
    if (this.toastTimer > 0) {
      this.toastTimer -= dtReal;
      if (this.toastTimer <= 0) {
        this.statusToast = null;
        this.snapshotDirty = true;
      }
    }

    if (this.achievementBannerTimerSec > 0) {
      this.achievementBannerTimerSec -= dtReal;
      if (this.achievementBannerTimerSec <= 0) {
        this.achievementBanner = null;
        this.snapshotDirty = true;
      }
    }
    this.lodFrameCounter++;

    this.titleAnimTimeSec += dtReal;
    this.terrainVisuals?.animateWater(this.titleAnimTimeSec);

    if (this.screen === 'title') {
      // タイトル画面の穏やかな待機アニメーション
      for (const c of this.citizens) {
        c.phase += dtReal * 2.0;
        c.rig.updateMotion(dtReal, c.job === 'soldier' ? 'attention' : 'idle', c.phase);
      }
      return;
    }

    // 速度倍率に応じて固定時間刻みで複数回更新（停止時は完全停止！）
    const speedCheatMul = this.numCheat('gameSpeedMult', 1, 0);
    const speedMul =
      this.screen === 'playing' && !this.victory && this.hasPlayerCapital()
        ? GAME_CONFIG.time.speeds[this.speedIndex] * speedCheatMul
        : 0;

    let steps = 0;
    if (speedMul > 0) {
      this.visionRealAccumSec += dtReal;
      if (this.visionRealAccumSec >= GAME_CONFIG.vision.checkIntervalSec) {
        this.visionRealAccumSec = 0;
        this.visionSweepDueThisFrame = true;
      }
      const fixedStep = GAME_CONFIG.simulation.fixedStepSec;
      this.simAccumulator += dtReal * speedMul;
      const maxSteps = GAME_CONFIG.simulation.maxSubstepsPerFrame;
      const plannedSteps = Math.min(maxSteps, Math.floor(this.simAccumulator / fixedStep));
      const zoomSkipAnim =
        this.frustumSize > 118 || (this.frustumSize > 78 && (this.lodFrameCounter & 1) === 1);
      try {
        while (this.simAccumulator >= fixedStep && steps < maxSteps) {
          setSkipRigMotionUpdate(zoomSkipAnim || steps < plannedSteps - 1);
          const dtHours = fixedStep / this.realSecondsPerGameHour;
          this.stepSimulation(fixedStep, dtHours);
          this.simAccumulator -= fixedStep;
          steps++;
        }
      } finally {
        setSkipRigMotionUpdate(false);
      }
      if (steps >= maxSteps && this.simAccumulator > fixedStep * 4) {
        this.simAccumulator = fixedStep * 2;
      }
    }
    this.lastSubstepsFrame = steps;
    this.substepsWindowCount += steps;
    if (steps > this.maxSubstepsFrame) {
      this.maxSubstepsFrame = steps;
    }

    // 選択リング位置同期
    if (this.selectedCitizenId) {
      const sel = this.citizens.find((c) => c.id === this.selectedCitizenId);
      if (sel && sel.rig.root.visible) {
        this.selectionRing.visible = true;
        this.selectionRing.position.set(
          sel.rig.root.position.x,
          sel.rig.root.position.y + 0.04,
          sel.rig.root.position.z
        );
        if (sel.nationId === 0 && sel.job === 'soldier' && sel.manualOrder === 'move' && this.map) {
          const halfMap = this.map.size / 2;
          const tx = Math.max(0, Math.min(this.map.size - 1, Math.floor(sel.manualTargetX + halfMap)));
          const tz = Math.max(0, Math.min(this.map.size - 1, Math.floor(sel.manualTargetZ + halfMap)));
          const h = this.map.tiles[getTileIndex(tx, tz, this.map.size)].height;
          this.manualTargetRing.visible = true;
          this.manualTargetRing.position.set(sel.manualTargetX, h + 0.08, sel.manualTargetZ);
          const pulse = 1 + Math.sin(this.elapsedSec * 5.0) * 0.1;
          this.manualTargetRing.scale.set(pulse, 1, pulse);
        } else {
          this.manualTargetRing.visible = false;
        }
      } else {
        this.selectionRing.visible = false;
        this.manualTargetRing.visible = false;
      }
    } else {
      this.selectionRing.visible = false;
      this.manualTargetRing.visible = false;
    }

    if (this.selectedBuildingId) {
      const sb = this.buildingByIdMap.get(this.selectedBuildingId);
      if (sb) {
        const bc = this.getBuildingWorldCenter(sb);
        const sbSpan = getBuildingWorldSpan(sb.type, sb.size, sb.rotation, sb.sizeX, sb.sizeZ);
        this.buildingSelRing.visible = true;
        this.buildingSelRing.position.set(bc.wx, sb.baseHeight + 0.06, bc.wz);
        this.buildingSelRing.scale.set(sbSpan.spanX + 0.14, 1, sbSpan.spanZ + 0.14);
        (this.buildingSelRing.material as THREE.LineBasicMaterial).color.setHex(
          sb.nationId === 0 ? 0xfacc15 : 0xef4444
        );

        // Ver.0.34：選択中建物の防衛射程・統治範囲・採集半径を3Dリングで常時可視化
        let ringRadius = 0;
        let ringColor = 0x38bdf8;
        const bEra = (sb.era ?? this.getNationEra(sb.nationId)) as EraIndex;
        if (sb.type === 'ballista') {
          ringRadius = getEraBuildingStats('ballista', bEra).ballistaRange;
          ringColor = sb.nationId === 0 ? 0xf97316 : 0xef4444;
        } else if (sb.type === 'watchtower') {
          ringRadius = Math.max(
            GAME_CONFIG.weapons.bow.range * GAME_CONFIG.economy.watchtowerRangeMultiplier,
            getEraBuildingStats('watchtower', bEra).watchtowerRange
          );
          ringColor = sb.nationId === 0 ? 0x38bdf8 : 0xef4444;
        } else if (sb.type === 'capital') {
          ringRadius = GAME_CONFIG.map.territoryRadius;
          ringColor = 0xfacc15;
        } else if (sb.type === 'office') {
          ringRadius = Math.round(GAME_CONFIG.map.territoryRadius * 0.65);
          ringColor = 0xfacc15;
        } else if (sb.type === 'lumber') {
          ringRadius = GAME_CONFIG.economy.lumberChopRadius;
          ringColor = 0x4ade80;
        } else if (sb.type === 'quarry') {
          ringRadius = GAME_CONFIG.economy.quarryRadius;
          ringColor = 0x94a3b8;
        } else if (sb.type === 'wood_yard' || sb.type === 'stone_yard') {
          ringRadius = GAME_CONFIG.economy.supplyYard.radius;
          ringColor = 0x4ade80;
        }
        if (ringRadius > 0) {
          this.selectedRangeRing.visible = true;
          this.selectedRangeRing.position.set(bc.wx, sb.baseHeight + 0.08, bc.wz);
          this.selectedRangeRing.scale.set(ringRadius, 1, ringRadius);
          (this.selectedRangeRing.material as THREE.LineBasicMaterial).color.setHex(ringColor);
        } else {
          this.selectedRangeRing.visible = false;
        }
      } else {
        this.buildingSelRing.visible = false;
        this.selectedRangeRing.visible = false;
      }
    } else {
      this.buildingSelRing.visible = false;
      this.selectedRangeRing.visible = false;
    }

    this.measureVision(() => {
      this.updateSelectedVisionCone();
    });
  }

  // === ライティング ===

  private updateLighting(): void {
    const cal = this.getCalendar();
    const h = this.screen === 'title' ? 9.5 : cal.hour + cal.minute / 60;
    const hourMoved = Math.abs(h - this.lastLitHour) >= 0.002;
    const seasonChanged = cal.season !== this.lastLitSeason;
    const camMoved =
      Math.abs(this.camTarget.x - this.lastLitCamX) >= 0.2 ||
      Math.abs(this.camTarget.z - this.lastLitCamZ) >= 0.2;

    if (!hourMoved && !seasonChanged && !camMoved) return;

    const sunArc = Math.sin(((h - 6) / 12) * Math.PI);
    const sunAngle = ((h - 6) / 24) * Math.PI * 2;
    this.sunLight.position.set(
      this.camTarget.x + Math.cos(sunAngle) * 70,
      Math.max(28, 30 + Math.max(0, sunArc) * 65),
      this.camTarget.z + Math.sin(sunAngle) * 55 + 22
    );
    this.sunLight.target.position.copy(this.camTarget);
    this.sunLight.target.updateMatrixWorld();
    this.lastLitCamX = this.camTarget.x;
    this.lastLitCamZ = this.camTarget.z;

    if (!hourMoved && !seasonChanged) return;
    this.lastLitHour = h;
    this.lastLitSeason = cal.season;

    const daySky =
      cal.season === '春'
        ? 0xb6d6ec
        : cal.season === '夏'
        ? 0x9ecbe9
        : cal.season === '秋'
        ? 0xd6c0a4
        : 0xbccad8;

    const keyframes = [
      { h: 0.0, sky: 0x10192b, sun: 0x6b8cd4, sunI: 0.65, hemiI: 0.28, envI: 0.22, tintW: 0.20 },
      { h: 4.5, sky: 0x1b2642, sun: 0x7e99d6, sunI: 0.78, hemiI: 0.32, envI: 0.26, tintW: 0.18 },
      { h: 6.0, sky: 0xd1714b, sun: 0xffa85e, sunI: 1.48, hemiI: 0.44, envI: 0.48, tintW: 0.16 },
      { h: 8.2, sky: daySky, sun: 0xfff0cc, sunI: 2.15, hemiI: 0.50, envI: 0.62, tintW: 0.06 },
      { h: 12.5, sky: daySky, sun: 0xfff6e0, sunI: 2.40, hemiI: 0.54, envI: 0.68, tintW: 0.04 },
      { h: 15.8, sky: daySky, sun: 0xffdeaa, sunI: 2.05, hemiI: 0.48, envI: 0.58, tintW: 0.08 },
      { h: 17.8, sky: 0xcf5d3b, sun: 0xff853d, sunI: 1.56, hemiI: 0.42, envI: 0.44, tintW: 0.18 },
      { h: 19.3, sky: 0x3b355e, sun: 0x997ec2, sunI: 0.92, hemiI: 0.34, envI: 0.30, tintW: 0.20 },
      { h: 21.0, sky: 0x141f36, sun: 0x6c8ed1, sunI: 0.70, hemiI: 0.30, envI: 0.24, tintW: 0.20 },
      { h: 24.0, sky: 0x10192b, sun: 0x6b8cd4, sunI: 0.65, hemiI: 0.28, envI: 0.22, tintW: 0.20 },
    ];

    let k0 = keyframes[0];
    let k1 = keyframes[keyframes.length - 1];
    for (let i = 0; i < keyframes.length - 1; i++) {
      if (h >= keyframes[i].h && h <= keyframes[i + 1].h) {
        k0 = keyframes[i];
        k1 = keyframes[i + 1];
        break;
      }
    }
    const rawT = k1.h > k0.h ? (h - k0.h) / (k1.h - k0.h) : 0;
    const t = rawT * rawT * (3 - 2 * rawT);

    _skyTargetColor.setHex(k0.sky).lerp(_colorTmp.setHex(k1.sky), t);
    _sunColorTmp.setHex(k0.sun).lerp(_colorTmp.setHex(k1.sun), t);

    (this.scene.background as THREE.Color).copy(_skyTargetColor);
    (this.scene.fog as THREE.FogExp2).color.copy(_skyTargetColor);

    this.sunLight.color.copy(_sunColorTmp);
    this.sunLight.intensity = THREE.MathUtils.lerp(k0.sunI, k1.sunI, t);

    this.hemiLight.color.copy(_skyTargetColor);
    _groundColorTmp.setHex(0x4b4634).lerp(_skyTargetColor, 0.28);
    this.hemiLight.groundColor.copy(_groundColorTmp);
    this.hemiLight.intensity = THREE.MathUtils.lerp(k0.hemiI, k1.hemiI, t);

    this.rimLight.color.copy(_skyTargetColor).lerp(_colorTmp.setHex(0xffffff), 0.22);
    this.scene.environmentIntensity = THREE.MathUtils.lerp(k0.envI, k1.envI, t);

    const tintW = THREE.MathUtils.lerp(k0.tintW, k1.tintW, t);
    this.terrainVisuals?.setAtmosphereTint(_skyTargetColor, tintW);

    const bldTint = tintW * 0.22;
    const mats = this.sharedMats;
    const tintable = mats.getTintableMaterials();
    for (let i = 0; i < tintable.length; i++) {
      tintable[i].emissive.copy(_skyTargetColor);
      tintable[i].emissiveIntensity = bldTint;
    }

    mats.lanternGlow.emissiveIntensity = h >= 18 || h <= 6 ? 1.55 : 0.7;
    setSharedHumanAtmosphereTint(_skyTargetColor, tintW * 0.24);
  }

  private updateCameraTransform(dtReal: number): void {
    // 仕様書11：タイトル画面でゆっくりとした視点移動（動きを減らす設定時は静止）
    if (this.screen === 'title' && !this.prefersReducedMotion) {
      this.azimuthDesired =
        GAME_CONFIG.camera.initialAzimuth + Math.sin(this.titleAnimTimeSec * 0.08) * 0.22;
      this.camTargetDesired.x = Math.cos(this.titleAnimTimeSec * 0.06) * 2.4;
      this.camTargetDesired.z = Math.sin(this.titleAnimTimeSec * 0.05) * 1.8;
    }
    if (this.screen === 'playing') {
      const panSpeed = GAME_CONFIG.camera.panSpeed * (this.frustumSize / 48);
      const fwdX = -Math.sin(this.azimuth);
      const fwdZ = -Math.cos(this.azimuth);
      const rightX = Math.cos(this.azimuth);
      const rightZ = -Math.sin(this.azimuth);

      const useArrowsForPan = !(this.activeBuildType && this.lockedPlacement);

      let mx = 0;
      let mz = 0;
      if (this.keys.has('KeyW') || (useArrowsForPan && this.keys.has('ArrowUp'))) {
        mx += fwdX;
        mz += fwdZ;
      }
      if (this.keys.has('KeyS') || (useArrowsForPan && this.keys.has('ArrowDown'))) {
        mx -= fwdX;
        mz -= fwdZ;
      }
      if (this.keys.has('KeyD') || (useArrowsForPan && this.keys.has('ArrowRight'))) {
        mx += rightX;
        mz += rightZ;
      }
      if (this.keys.has('KeyA') || (useArrowsForPan && this.keys.has('ArrowLeft'))) {
        mx -= rightX;
        mz -= rightZ;
      }
      if (mx !== 0 || mz !== 0) {
        const len = Math.hypot(mx, mz);
        this.camTargetDesired.x += (mx / len) * panSpeed * dtReal;
        this.camTargetDesired.z += (mz / len) * panSpeed * dtReal;
      }

      const qeSign = this.swapQE ? -1 : 1;
      if (this.keys.has('KeyQ')) this.azimuthDesired -= GAME_CONFIG.camera.rotateSpeed * dtReal * qeSign;
      if (this.keys.has('KeyE')) this.azimuthDesired += GAME_CONFIG.camera.rotateSpeed * dtReal * qeSign;
    }

    const lim = (this.map?.size ?? 100) / 2 - 4;
    this.camTargetDesired.x = THREE.MathUtils.clamp(this.camTargetDesired.x, -lim, lim);
    this.camTargetDesired.z = THREE.MathUtils.clamp(this.camTargetDesired.z, -lim, lim);

    const lambda = GAME_CONFIG.camera.dampingLambda;
    this.camTarget.x = THREE.MathUtils.damp(this.camTarget.x, this.camTargetDesired.x, lambda, dtReal);
    this.camTarget.z = THREE.MathUtils.damp(this.camTarget.z, this.camTargetDesired.z, lambda, dtReal);
    this.azimuth = THREE.MathUtils.damp(this.azimuth, this.azimuthDesired, lambda, dtReal);
    this.frustumSize = THREE.MathUtils.damp(this.frustumSize, this.frustumDesired, lambda, dtReal);

    const elev = GAME_CONFIG.camera.elevationAngle;
    const dist = GAME_CONFIG.camera.distance;
    const horiz = Math.cos(elev) * dist;
    this.camera.position.set(
      this.camTarget.x + Math.sin(this.azimuth) * horiz,
      this.camTarget.y + Math.sin(elev) * dist,
      this.camTarget.z + Math.cos(this.azimuth) * horiz
    );
    this.camera.lookAt(this.camTarget);
    this.camera.updateMatrixWorld();

    const w = this.container.clientWidth || (typeof window !== 'undefined' ? window.innerWidth : 1280);
    const h = this.container.clientHeight || (typeof window !== 'undefined' ? window.innerHeight : 720);
    const aspect = w / h;
    this.camera.left = (-this.frustumSize * aspect) / 2;
    this.camera.right = (this.frustumSize * aspect) / 2;
    this.camera.top = this.frustumSize / 2;
    this.camera.bottom = -this.frustumSize / 2;
    this.camera.updateProjectionMatrix();
  }

  // === レイキャスト・入力 ===

  private raycastTile(clientX: number, clientY: number): { x: number; z: number } | null {
    if (!this.map || !this.terrainVisuals || !this.renderer) return null;
    const rect = this.renderer.domElement.getBoundingClientRect();
    _mouseNdc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    _mouseNdc.y = -((clientY - rect.top) / rect.height) * 2 + 1;
    _raycaster.setFromCamera(_mouseNdc, this.camera);
    const hits = _raycaster.intersectObjects(this.terrainVisuals.terrainChunkGroup.children, false);
    if (hits.length === 0) return null;
    const hit = hits[0];
    _vec3B.copy(hit.point);
    if (hit.face) _vec3B.addScaledVector(hit.face.normal, -0.02);
    const half = this.map.size / 2;
    const tx = Math.floor(_vec3B.x + half);
    const tz = Math.floor(_vec3B.z + half);
    if (!inBounds(tx, tz, this.map.size)) return null;
    return { x: tx, z: tz };
  }

  private raycastCitizen(clientX: number, clientY: number): { actor: CitizenActor; dist: number } | null {
    if (!this.renderer) return null;
    const rect = this.renderer.domElement.getBoundingClientRect();
    _mouseNdc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    _mouseNdc.y = -((clientY - rect.top) / rect.height) * 2 + 1;
    _raycaster.setFromCamera(_mouseNdc, this.camera);
    const hitboxes: THREE.Mesh[] = [];
    for (const c of this.citizens) {
      if (c.rig.root.visible) hitboxes.push(c.rig.hitbox);
    }
    if (hitboxes.length === 0) return null;
    const hits = _raycaster.intersectObjects(hitboxes, false);
    if (hits.length === 0) return null;
    const cid = hits[0].object.userData.citizenId as string | undefined;
    if (!cid) return null;
    const actor = this.citizens.find((c) => c.id === cid);
    return actor ? { actor, dist: hits[0].distance } : null;
  }

  private raycastBuilding(clientX: number, clientY: number): { building: BuildingInstance; dist: number } | null {
    if (!this.renderer) return null;
    const rect = this.renderer.domElement.getBoundingClientRect();
    _mouseNdc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    _mouseNdc.y = -((clientY - rect.top) / rect.height) * 2 + 1;
    _raycaster.setFromCamera(_mouseNdc, this.camera);
    const hits = _raycaster.intersectObjects(this.buildingGroup.children, true);
    if (hits.length === 0) return null;
    const bid = hits[0].object.userData.buildingId as string | undefined;
    if (!bid) return null;
    const b = this.buildingByIdMap.get(bid);
    return b ? { building: b, dist: hits[0].distance } : null;
  }

  private updateHoverFromPointer(clientX: number, clientY: number): void {
    if (!this.activeBuildType || !this.map || this.lockedPlacement) return;
    if (GAME_CONFIG.buildings[this.activeBuildType].isRoadLike) return;
    const tile = this.raycastTile(clientX, clientY);
    if (!tile) {
      this.hoverPlacement = null;
      this.updatePreviewVisual(null);
      return;
    }
    const sz = GAME_CONFIG.buildings[this.activeBuildType].size;
    const half = Math.floor(sz / 2);
    const ox = Math.max(0, Math.min(this.map.size - sz, tile.x - half));
    const oz = Math.max(0, Math.min(this.map.size - sz, tile.z - half));
    this.hoverPlacement = this.validatePlacement(this.activeBuildType, ox, oz);
    this.updatePreviewVisual(this.hoverPlacement);
    this.snapshotDirty = true;
  }

  private handleResize(): void {
    if (!this.renderer) return;
    const w = this.container.clientWidth || (typeof window !== 'undefined' ? window.innerWidth : 1280);
    const h = this.container.clientHeight || (typeof window !== 'undefined' ? window.innerHeight : 720);
    this.renderer.setSize(w, h);
    this.updateCameraTransform(0.016);
    this.labelsDirty = true;
  }

  private handleKeyDown(e: KeyboardEvent): void {
    gameAudio.unlock();
    const tag = (e.target as HTMLElement | null)?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA') return;

    this.keys.add(e.code);
    if (this.screen !== 'playing') return;

    // 回転（Rキー）
    if (e.code === 'KeyR' && this.activeBuildType && GAME_CONFIG.buildings[this.activeBuildType].rotatable) {
      e.preventDefault();
      this.rotateBuildPreview();
      return;
    }

    if (this.activeBuildType && this.lockedPlacement) {
      if (e.code === 'ArrowUp') { e.preventDefault(); this.nudgeLockedPlacement('up'); return; }
      if (e.code === 'ArrowDown') { e.preventDefault(); this.nudgeLockedPlacement('down'); return; }
      if (e.code === 'ArrowLeft') { e.preventDefault(); this.nudgeLockedPlacement('left'); return; }
      if (e.code === 'ArrowRight') { e.preventDefault(); this.nudgeLockedPlacement('right'); return; }
    }

    if (e.code === 'Space') {
      e.preventDefault();
      this.togglePause();
    } else if (e.code === 'Digit1') this.setSpeedIndex(1);
    else if (e.code === 'Digit2') this.setSpeedIndex(2);
    else if (e.code === 'Digit3') this.setSpeedIndex(3);
    else if (e.code === 'Digit4') this.setSpeedIndex(4);
    else if (e.code === 'Digit5') this.setSpeedIndex(5);
    else if (e.code === 'Escape') {
      if (this.activeBuildType) this.selectBuildType(null);
      else if (this.invasionPlanningMode) this.setInvasionPlanningMode(false);
      else if (this.selectedBuildingId) {
        this.clearSelectedBuilding();
        gameAudio.play('ui_cancel', 'GameEngine.handleKeyDown(Escape)');
      } else if (this.selectedCitizenId) {
        this.clearSelectedCitizen();
        gameAudio.play('ui_cancel', 'GameEngine.handleKeyDown(Escape)');
      } else if (this.selectedRockId !== null) {
        this.clearSelectedRock();
        gameAudio.play('ui_cancel', 'GameEngine.handleKeyDown(Escape)');
      } else if (this.selectedGroundTile) {
        this.clearSelectedGround();
        gameAudio.play('ui_cancel', 'GameEngine.handleKeyDown(Escape)');
      }
    }
  }

  private handleKeyUp(e: KeyboardEvent): void {
    this.keys.delete(e.code);
  }

  private handlePrimaryTap(clientX: number, clientY: number): void {
    if (this.screen !== 'playing' || this.victory) return;

    // 仕様書15：製作者チート配置・削除ツール
    if (this.cheatActive && this.cheatTool !== 'none' && this.map) {
      if (this.cheatTool === 'delete') {
        const cHitD = this.raycastCitizen(clientX, clientY);
        if (cHitD) {
          this.removeDeadSoldier(cHitD.actor);
          this.showToast(`${cHitD.actor.name}を削除しました。`, 'info');
          this.emitSnapshot(true);
          return;
        }
        const bHitD = this.raycastBuilding(clientX, clientY);
        if (bHitD && bHitD.building.type !== 'capital') {
          this.destroyBuilding(bHitD.building, 0);
          this.showToast(`${GAME_CONFIG.buildings[bHitD.building.type].name}を削除しました。`, 'info');
          this.emitSnapshot(true);
          return;
        }
        const tileD = this.raycastTile(clientX, clientY);
        if (tileD && this.terrainVisuals?.removeDecorAtTile(tileD.x, tileD.z)) {
          this.showToast('木・岩を削除しました。', 'info');
          this.emitSnapshot(true);
          return;
        }
        return;
      }
      const tileS = this.raycastTile(clientX, clientY);
      if (tileS) {
        const halfMap = this.map.size / 2;
        const wx = tileS.x + 0.5 - halfMap;
        const wz = tileS.z + 0.5 - halfMap;
        const h = this.map.tiles[getTileIndex(tileS.x, tileS.z, this.map.size)].height;
        if (this.cheatTool === 'spawn_citizen') {
          this.spawnCivilianActor(wx, h, wz, this.cheatSpawnNationId);
          this.showToast('市民を配置しました。', 'success');
        } else if (this.cheatTool === 'spawn_soldier') {
          this.spawnSoldierAt(this.cheatSpawnNationId, wx, h, wz, null, this.cheatSpawnWeapon);
          this.showToast(`${GAME_CONFIG.weapons[this.cheatSpawnWeapon].name}兵を配置しました。`, 'success');
        }
        this.emitSnapshot(true);
      }
      return;
    }

    if (this.activeBuildType && this.map) {
      // 仕様書11：建築モード中に建設予定の自国建物をタップしたら中止して建築モードを維持
      const bPlanHit = this.raycastBuilding(clientX, clientY);
      if (
        bPlanHit &&
        !bPlanHit.building.completed &&
        bPlanHit.building.nationId === 0 &&
        bPlanHit.building.type !== 'capital'
      ) {
        this.cancelConstructingPlan(bPlanHit.building);
        this.emitSnapshot(true);
        return;
      }

      const cfg = GAME_CONFIG.buildings[this.activeBuildType];
      const tile = this.raycastTile(clientX, clientY);
      if (!tile) return;

      if (cfg.isRoadLike) {
        this.addTileToRoadBatch(this.activeBuildType as 'road' | 'bridge', tile.x, tile.z);
        gameAudio.play('ui_confirm', 'GameEngine.handlePrimaryTap(道・橋仮置き)');
        this.emitSnapshot(true);
        return;
      }

      const span = getBuildingWorldSpan(
        this.activeBuildType,
        cfg.size,
        this.buildRotation,
        cfg.sizeX,
        cfg.sizeZ
      );
      const halfX = Math.floor(span.spanX / 2);
      const halfZ = Math.floor(span.spanZ / 2);
      const ox = Math.max(0, Math.min(this.map.size - span.spanX, tile.x - halfX));
      const oz = Math.max(0, Math.min(this.map.size - span.spanZ, tile.z - halfZ));
      const validation = this.validatePlacement(this.activeBuildType, ox, oz);

      this.lockedPlacement = validation;
      this.hoverPlacement = validation;
      this.updatePreviewVisual(validation);
      if (!validation.valid) {
        if (!this.canAfford(this.activeBuildType)) {
          gameAudio.play('econ_insufficient', 'GameEngine.handlePrimaryTap(資源不足)');
        } else {
          gameAudio.play('ui_invalid', 'GameEngine.handlePrimaryTap(建設不可地点)');
        }
        if (validation.reason) this.showToast(validation.reason, 'error');
      } else {
        gameAudio.play('ui_confirm', 'GameEngine.handlePrimaryTap(仮置き確定)');
      }
      this.emitSnapshot(true);
      return;
    }

    if (this.invasionPlanningMode) {
      const bHit = this.raycastBuilding(clientX, clientY);
      if (bHit && bHit.building.nationId !== 0) {
        this.toggleInvasionTarget(bHit.building.id);
      }
      return;
    }

    if (this.soldierMoveCommandMode && this.map) {
      const sel = this.selectedCitizenId ? this.citizens.find((c) => c.id === this.selectedCitizenId) : null;
      if (sel && sel.nationId === 0 && sel.job === 'soldier') {
        const tile = this.raycastTile(clientX, clientY);
        if (tile) {
          const halfMap = this.map.size / 2;
          const wx = tile.x + 0.5 - halfMap;
          const wz = tile.z + 0.5 - halfMap;
          this.commandCitizenMove(sel.id, wx, wz);
        }
        return;
      }
      this.soldierMoveCommandMode = false;
    }

    const cHit = this.raycastCitizen(clientX, clientY);
    const bHit = this.raycastBuilding(clientX, clientY);

    if (cHit && (!bHit || cHit.dist <= bHit.dist + 1.2)) {
      this.selectedCitizenId = cHit.actor.id;
      this.selectedBuildingId = null;
      this.selectedRockId = null;
      this.selectedGroundTile = null;
      gameAudio.play('ui_confirm', 'GameEngine.handlePrimaryTap(人物選択)');
      this.emitSnapshot(true);
    } else if (bHit) {
      this.selectedBuildingId = bHit.building.id;
      this.selectedCitizenId = null;
      this.selectedRockId = null;
      this.selectedGroundTile = null;
      this.selectionRing.visible = false;
      // ver.0.30：黄色い完了アイコン付きの鍛冶屋を開いたときは祝福SE＋中央3D兵士モーダル表示
      if (
        bHit.building.nationId === 0 &&
        bHit.building.type === 'blacksmith' &&
        bHit.building.completed &&
        this.pendingResearchReveal.length > 0
      ) {
        this.openBlacksmithResearchRevealIfAny();
      } else {
        gameAudio.play('ui_confirm', 'GameEngine.handlePrimaryTap(建物選択)');
        this.emitSnapshot(true);
      }
    } else {
      const tile = this.raycastTile(clientX, clientY);
      this.selectedCitizenId = null;
      this.selectedBuildingId = null;
      this.selectionRing.visible = false;
      this.buildingSelRing.visible = false;
      const rockHit = tile && this.terrainVisuals ? this.terrainVisuals.findRockAtTile(tile.x, tile.z) : null;
      if (rockHit) {
        this.selectedRockId = rockHit.id;
        this.selectedGroundTile = null;
        gameAudio.play('ui_confirm', 'GameEngine.handlePrimaryTap(岩選択)');
      } else {
        this.selectedRockId = null;
        this.selectedGroundTile = tile ? { tx: tile.x, tz: tile.z } : null;
        if (tile) {
          gameAudio.play('ui_confirm', 'GameEngine.handlePrimaryTap(地面選択)');
        }
      }
      this.emitSnapshot(true);
    }
  }

  private handlePointerDown(e: PointerEvent): void {
    gameAudio.unlock();
    if (this.screen !== 'playing' || this.overlayPauseDepth > 0) return;
    if (e.pointerType === 'touch') return;
    if (e.button === 2) {
      this.isRightDragging = true;
      this.rightDragged = false;
      this.rightDownPos = { x: e.clientX, y: e.clientY };
      this.rightLastPos = { x: e.clientX, y: e.clientY };
    } else if (e.button === 0) {
      if (this.activeBuildType && GAME_CONFIG.buildings[this.activeBuildType].isRoadLike) {
        this.isRoadDragging = true;
      }
      this.handlePrimaryTap(e.clientX, e.clientY);
    }
  }

  private handlePointerMove(e: PointerEvent): void {
    this.lastPointerClient = { x: e.clientX, y: e.clientY };
    if (this.isRightDragging) {
      const dx = e.clientX - this.rightLastPos.x;
      const dy = e.clientY - this.rightLastPos.y;
      this.rightLastPos = { x: e.clientX, y: e.clientY };
      if (Math.hypot(e.clientX - this.rightDownPos.x, e.clientY - this.rightDownPos.y) > 5) {
        this.rightDragged = true;
      }
      const h = this.container.clientHeight || window.innerHeight;
      const worldPerPx = this.frustumSize / h;
      const rightX = Math.cos(this.azimuth);
      const rightZ = -Math.sin(this.azimuth);
      const fwdX = -Math.sin(this.azimuth);
      const fwdZ = -Math.cos(this.azimuth);
      const elevScale = 1 / Math.sin(GAME_CONFIG.camera.elevationAngle);

      this.camTargetDesired.x -= (dx * rightX - dy * fwdX * elevScale) * worldPerPx;
      this.camTargetDesired.z -= (dx * rightZ - dy * fwdZ * elevScale) * worldPerPx;
      return;
    }

    if (this.isRoadDragging && this.activeBuildType && GAME_CONFIG.buildings[this.activeBuildType].isRoadLike) {
      const tile = this.raycastTile(e.clientX, e.clientY);
      if (tile) {
        this.addTileToRoadBatch(this.activeBuildType as 'road' | 'bridge', tile.x, tile.z);
        this.snapshotDirty = true;
      }
      return;
    }

    if (this.screen === 'playing' && this.activeBuildType && !this.lockedPlacement) {
      const now = performance.now();
      if (now - this.lastRaycastMs >= 32) {
        this.lastRaycastMs = now;
        this.updateHoverFromPointer(e.clientX, e.clientY);
      }
    }
  }

  private handlePointerUp(e: PointerEvent): void {
    if (e.button === 0 && this.isRoadDragging) {
      this.isRoadDragging = false;
    }
    if (e.button === 2 && this.isRightDragging) {
      const wasClick = !this.rightDragged;
      this.isRightDragging = false;
      if (wasClick) {
        if (this.activeBuildType) {
          this.selectBuildType(null);
        } else if (this.invasionPlanningMode) {
          this.setInvasionPlanningMode(false);
        } else if (this.selectedCitizenId && this.map) {
          const sel = this.citizens.find((c) => c.id === this.selectedCitizenId);
          if (sel && sel.nationId === 0 && sel.job === 'soldier') {
            const tile = this.raycastTile(e.clientX, e.clientY);
            if (tile) {
              const halfMap = this.map.size / 2;
              this.commandCitizenMove(sel.id, tile.x + 0.5 - halfMap, tile.z + 0.5 - halfMap);
            }
          }
        }
      }
    }
  }

  private handleWheel(e: WheelEvent): void {
    if (this.screen !== 'playing' || this.overlayPauseDepth > 0) return;
    e.preventDefault();
    gameAudio.unlock();
    const factor = Math.exp(e.deltaY * GAME_CONFIG.camera.zoomSensitivity);
    this.frustumDesired = THREE.MathUtils.clamp(
      this.frustumDesired * factor,
      this.numCheat('cameraMinFrustum', GAME_CONFIG.camera.minFrustumSize, 0),
      this.numCheat('cameraMaxFrustum', GAME_CONFIG.camera.maxFrustumSize, 0)
    );
  }

  // === 投影ラベル（毎フレームカメラ更新後に滑らかに追従！） ===

  private projectFloatingLabels(): FloatingLabel[] {
    if (!this.map || this.screen !== 'playing') return [];
    const labels: FloatingLabel[] = [];
    const w = this.container.clientWidth || window.innerWidth;
    const h = this.container.clientHeight || window.innerHeight;
    const halfMap = this.map.size / 2;

    const project = (wx: number, wy: number, wz: number): { x: number; y: number } | null => {
      _vec3A.set(wx, wy, wz);
      _vec3A.project(this.camera);
      if (_vec3A.z < -1 || _vec3A.z > 1) return null;
      const sx = ((_vec3A.x + 1) / 2) * w;
      const sy = ((-_vec3A.y + 1) / 2) * h;
      if (sx < -60 || sx > w + 60 || sy < -40 || sy > h + 40) return null;
      return { x: sx, y: sy };
    };

    for (const b of this.buildings) {
      const wx = b.originX + b.size / 2 - halfMap;
      const wz = b.originZ + b.size / 2 - halfMap;

      if (!b.completed && b.nationId === 0) {
        const pos = project(wx, b.baseHeight + 2.4, wz);
        if (pos) {
          if (!this.isBuildingSupplyComplete(b)) {
            const cost = GAME_CONFIG.buildings[b.type].cost;
            const sup = b.suppliedResources ?? {};
            const supplyItems: Array<{ resource: ResourceKey; supplied: number; required: number }> = [];
            (['wood', 'stone'] as ResourceKey[]).forEach((rk) => {
              const req = cost[rk] ?? 0;
              if (req > 0) {
                supplyItems.push({
                  resource: rk,
                  supplied: Math.min(req, Math.floor(sup[rk] ?? 0)),
                  required: req,
                });
              }
            });
            const totalReq = supplyItems.reduce((s, it) => s + it.required, 0);
            const totalSup = supplyItems.reduce((s, it) => s + it.supplied, 0);
            labels.push({
              id: b.id,
              x: pos.x,
              y: pos.y,
              text: '',
              progress: totalReq > 0 ? Math.min(1, totalSup / totalReq) : 0,
              kind: 'constructionSupply',
              supplyItems,
            });
          } else {
            const rem = Math.max(0, b.totalBuildHours - b.progressHours);
            labels.push({
              id: b.id,
              x: pos.x,
              y: pos.y,
              text: `${Math.max(1, Math.ceil(rem))}`,
              progress: b.totalBuildHours > 0 ? Math.min(1, b.progressHours / b.totalBuildHours) : 1,
              kind: 'building',
            });
            void formatRemaining;
          }
        }
      }
      // ver.0.32：建物強化・時代進化の頭上ゲージ（アイコン＋ローマ数字＋進捗バー）
      if (b.completed && b.nationId === 0 && b.upgradingToEra !== undefined && b.upgradeTotalHours && b.upgradeRemainingHours !== undefined) {
        const posUp = project(wx, b.baseHeight + (b.type === 'capital' ? 5.65 : 3.45), wz);
        if (posUp) {
          const prog = b.upgradeTotalHours > 0 ? (b.upgradeTotalHours - b.upgradeRemainingHours) / b.upgradeTotalHours : 0;
          labels.push({
            id: `upg_${b.id}`,
            x: posUp.x,
            y: posUp.y,
            text: `${Math.max(1, Math.ceil(b.upgradeRemainingHours))}`,
            progress: Math.max(0, Math.min(1, prog)),
            kind: 'buildingUpgradeGauge',
            eraNumeral: getEraDef(b.upgradingToEra as EraIndex).numeral,
          });
        }
      }

      if (b.completed && b.hp < b.maxHp) {
        const pos = project(wx, b.baseHeight + (b.type === 'capital' ? 4.3 : 2.6), wz);
        if (pos) {
          labels.push({
            id: `hp_${b.id}`,
            x: pos.x,
            y: pos.y,
            text: `${Math.ceil(b.hp)}/${b.maxHp}`,
            progress: Math.max(0, b.hp / b.maxHp),
            kind: 'hp',
          });
        }
      }

      // 貯蔵満杯アイコンの吹き出し（仕様書12＋Ver.0.20：資源アイコン表示・複数資源対応）
      if (b.completed && b.nationId === 0) {
        const isProdFull =
          (b.type === 'farm' || b.type === 'lumber' || b.type === 'quarry' || b.type === 'fishery') &&
          b.storedAmount >= this.getBuildingLocalStorageCap(b);
        const isStoreFull = (b.type === 'capital' || b.type === 'warehouse') && this.isStorageBuildingFull(b);
        if (isProdFull || isStoreFull) {
          const fullResources: ResourceKey[] = [];
          if (b.type === 'farm' || b.type === 'fishery') fullResources.push('food');
          else if (b.type === 'lumber') fullResources.push('wood');
          else if (b.type === 'quarry') fullResources.push('stone');
          else {
            const bCaps = this.getStorageBuildingCaps(b);
            const bCur = this.ensureStorageBuildingInit(b);
            (['gold', 'food', 'wood', 'stone'] as ResourceKey[]).forEach((rk) => {
              if (bCaps[rk] > 0 && bCur[rk] >= bCaps[rk] - 0.01) {
                fullResources.push(rk);
              }
            });
          }
          const pos = project(wx, b.baseHeight + (b.type === 'capital' ? 4.4 : 2.95), wz);
          if (pos) {
            labels.push({
              id: `full_${b.id}`,
              x: pos.x,
              y: pos.y,
              text: '満杯',
              progress: 1,
              kind: 'storageFull',
              fullResources,
            });
          }
        } else if (b.type === 'market' && b.storedAmount <= 0) {
          const pos = project(wx, b.baseHeight + 3.1, wz);
          if (pos) {
            labels.push({
              id: `stockout_${b.id}`,
              x: pos.x,
              y: pos.y,
              text: '品薄',
              progress: 1,
              kind: 'marketStockout',
            });
          }
        }
      }

      // 宮廷の国名ラベルを宮廷建物の実座標に滑らか固定
      if (b.type === 'capital' && b.completed) {
        const nat = this.nations.find((n) => n.id === b.nationId);
        if (nat && !nat.defeated) {
          const pos = project(wx, b.baseHeight + 5.15, wz);
          if (pos) {
            labels.push({
              id: `nat_${nat.id}`,
              x: pos.x,
              y: pos.y,
              text: nat.name,
              progress: 1,
              kind: 'nation',
              color: nat.borderColor,
              eraNumeral: getEraDef(this.getNationEra(nat.id)).numeral,
            });
          }
        }
        // ver.0.30：宮廷頭上の移民残り時間ゲージ（文字なし・人アイコン＋ゲージのみ）
        if (b.nationId === 0 && this.immigrantQueue.length > 0) {
          const head = this.immigrantQueue[0];
          const prog = head.totalHours > 0 ? (head.totalHours - head.remainingHours) / head.totalHours : 0;
          const posIm = project(wx, b.baseHeight + 6.05, wz);
          if (posIm) {
            labels.push({
              id: `im_gauge_${b.id}`,
              x: posIm.x,
              y: posIm.y,
              text: '',
              progress: Math.max(0, Math.min(1, prog)),
              kind: 'immigrantGauge',
            });
          }
        }
      }

      // ver.0.30：鍛冶屋頭上の研究残り時間ゲージ（文字なし）／黄色い完了アイコン
      if (b.type === 'blacksmith' && b.completed && b.nationId === 0) {
        if (this.pendingResearchReveal.length > 0) {
          const posDone = project(wx, b.baseHeight + 3.45, wz);
          if (posDone) {
            labels.push({
              id: `wr_done_${b.id}`,
              x: posDone.x,
              y: posDone.y,
              text: '',
              progress: 1,
              kind: 'researchComplete',
            });
          }
        } else if (this.weaponResearch.queue.length > 0) {
          const head = this.weaponResearch.queue[0];
          const prog = head.totalHours > 0 ? (head.totalHours - head.remainingHours) / head.totalHours : 0;
          const posWr = project(wx, b.baseHeight + 3.2, wz);
          if (posWr) {
            labels.push({
              id: `wr_gauge_${b.id}`,
              x: posWr.x,
              y: posWr.y,
              text: '',
              progress: Math.max(0, Math.min(1, prog)),
              kind: 'researchGauge',
            });
          }
        }
      }

      // ver.0.30：兵舎頭上の兵士訓練残り時間ゲージ
      if (b.type === 'barracks' && b.completed && b.nationId === 0) {
        const headTrain = this.trainingQueue.find((q) => !q.buildingId || q.buildingId === b.id);
        if (headTrain) {
          const prog =
            headTrain.totalHours > 0
              ? (headTrain.totalHours - headTrain.remainingHours) / headTrain.totalHours
              : 0;
          const posTr = project(wx, b.baseHeight + 3.35, wz);
          if (posTr) {
            labels.push({
              id: `tr_gauge_${b.id}`,
              x: posTr.x,
              y: posTr.y,
              text: '',
              progress: Math.max(0, Math.min(1, prog)),
              kind: 'barracksTrainGauge',
            });
          }
        }
      }
    }

    this.invasionTargetIds.forEach((tid, idx) => {
      const b = this.buildingByIdMap.get(tid);
      if (!b) return;
      const wx = b.originX + b.size / 2 - halfMap;
      const wz = b.originZ + b.size / 2 - halfMap;
      const pos = project(wx, b.baseHeight + (b.type === 'capital' ? 5.9 : 3.2), wz);
      if (pos) {
        labels.push({
          id: `tgt_${tid}`,
          x: pos.x,
          y: pos.y,
          text: `目標 ${idx + 1}`,
          progress: 1,
          kind: 'target',
          color: '#ef4444',
        });
      }
    });

    // 仕様書7：荷運びの積込・荷下ろし中の頭上表示は「積込」「荷下」の文字とゲージのみ（残り時間の数字なし）
    for (const c of this.citizens) {
      if (c.nationId !== 0 || c.job !== 'carrier') continue;
      if (c.carrierPhase !== 'loading' && c.carrierPhase !== 'unloading') continue;
      if (c.carrierWorkTotalHours <= 0) continue;
      const progress = Math.max(
        0,
        Math.min(1, c.carrierWorkTimerHours / c.carrierWorkTotalHours)
      );
      const pos = project(
        c.rig.root.position.x,
        c.rig.root.position.y + 1.55,
        c.rig.root.position.z
      );
      if (pos) {
        labels.push({
          id: `cw_${c.id}`,
          x: pos.x,
          y: pos.y,
          text: c.carrierPhase === 'loading' ? '↑' : '↓',
          progress,
          kind: 'carrierWork',
          color: c.carrierPhase === 'loading' ? '#38bdf8' : '#facc15',
        });
      }
    }

    // ver.0.32：ズームアウト時は細かい頭上アイコンを省略
    if (this.frustumSize <= 92) {
      for (const c of this.citizens) {
        if (c.nationId !== 0 || !c.rig.root.visible || c.isSleepingInside) continue;
        if (c.fullness > GAME_CONFIG.economy.hunger.hungrySpeedThresholdPct) continue;
        const pos = project(
          c.rig.root.position.x,
          c.rig.root.position.y + 1.5,
          c.rig.root.position.z
        );
        if (pos) {
          labels.push({
            id: `hg_${c.id}`,
            x: pos.x,
            y: pos.y,
            text: `${Math.round(c.fullness)}`,
            progress: Math.max(0, c.fullness / 100),
            kind: 'hunger',
          });
        }
      }
    }

    // 仕様書12：市場購入ポップアップ（購入アイコン＋+〇〇銭）
    for (const mp of this.marketSalePopups) {
      const floatY = (mp.ageSec / mp.durationSec) * 0.9;
      const pos = project(mp.wx, mp.wy + floatY, mp.wz);
      if (pos) {
        labels.push({
          id: mp.id,
          x: pos.x,
          y: pos.y,
          text: mp.text,
          progress: Math.max(0, 1 - mp.ageSec / mp.durationSec),
          kind: 'marketSale',
          color: mp.isProfit ? '#facc15' : '#e2e8f0',
        });
      }
    }

    // ver.0.33：世界空間フローティングポップアップ（資源搬入・熟練昇格・戦闘特殊発動・略奪）
    for (const wp of this.worldPopups) {
      const floatY = (wp.ageSec / wp.ttlSec) * 1.15;
      const pos = project(wp.wx, wp.wy + floatY, wp.wz);
      if (pos) {
        labels.push({
          id: wp.id,
          x: pos.x,
          y: pos.y,
          text: wp.text,
          progress: Math.max(0, 1 - wp.ageSec / wp.ttlSec),
          kind: 'worldPopup',
          color: wp.color,
          worldPopupKind: wp.kind,
        });
      }
    }

    return labels;
  }

  private showToast(message: string, kind: 'info' | 'success' | 'error'): void {
    this.statusToast = { message, kind, id: this.toastSeq++ };
    this.toastTimer = 3.2;
    this.snapshotDirty = true;
  }

  private describeBlockingTile(
    fromTx: number,
    fromTz: number,
    toTx: number,
    toTz: number,
    actorNationId: number,
    allowCarrierRoad: boolean
  ): string | null {
    if (!this.map) return null;
    const size = this.map.size;
    if (!inBounds(toTx, toTz, size)) return 'マップ境界';
    const targetTile = this.map.tiles[getTileIndex(toTx, toTz, size)];
    if (!allowCarrierRoad && this.isBlockedFromCapitalCarrierRoad(toTx, toTz)) {
      return '宮廷の荷運び専用道';
    }
    if (targetTile.buildingId) {
      const b = this.buildingByIdMap.get(targetTile.buildingId);
      if (b) {
        if (!b.completed) return `建設中の${GAME_CONFIG.buildings[b.type].name}`;
        if (b.type === 'wall') return '城壁';
        if (b.type === 'gate_small' || b.type === 'gate_large') {
          if (!b.gateOpen || b.nationId !== actorNationId) return '閉じた城門';
        }
        const code = getBuildingTileCode(b, toTx, toTz, size);
        if (code === '#') {
          if (b.type === 'lumber') return '伐採所（小屋）';
          return `${GAME_CONFIG.buildings[b.type].name}（壁・建物）`;
        }
      }
    }
    if (targetTile.road !== 'bridge' && (targetTile.isRiver || targetTile.biome === 'water')) {
      return '川・海（橋が必要）';
    }
    if (inBounds(fromTx, fromTz, size) && (fromTx !== toTx || fromTz !== toTz)) {
      const fromTile = this.map.tiles[getTileIndex(fromTx, fromTz, size)];
      const maxClimb =
        fromTile.road === 'bridge' || targetTile.road === 'bridge'
          ? 1.25
          : GAME_CONFIG.map.maxStepForLandRoute + 0.05;
      const dh = targetTile.height - fromTile.height;
      if (dh > maxClimb) {
        return '急な段差（崖）';
      }
      if (-dh > maxClimb) {
        const fallKey = (toTz * size + toTx) * 32 + Math.round(fromTile.height * 2);
        if (this.fallReturnCache.get(fallKey) === false) {
          return '戻れない崖下';
        }
      }
    }
    return null;
  }

  private diagnoseCitizenMovement(c: CitizenActor): {
    destinationCoords: string | null;
    nextTile: string | null;
    stopReason: string | null;
    blockedBy: string | null;
    isStopped: boolean;
  } {
    if (!this.map) {
      return {
        destinationCoords: null,
        nextTile: null,
        stopReason: null,
        blockedBy: null,
        isStopped: false,
      };
    }
    const size = this.map.size;
    const half = size / 2;
    const curTx = Math.floor(c.rig.root.position.x + half);
    const curTz = Math.floor(c.rig.root.position.z + half);
    const hasActiveGoal = c.routeGoalValid && !c.isSleepingInside;
    const goalTx = hasActiveGoal ? Math.floor(c.routeGoalX + half) : null;
    const goalTz = hasActiveGoal ? Math.floor(c.routeGoalZ + half) : null;
    const destinationCoords =
      hasActiveGoal && goalTx !== null && goalTz !== null ? `(${goalTx}, ${goalTz})` : null;

    if (!hasActiveGoal) {
      return {
        destinationCoords: null,
        nextTile: null,
        stopReason: null,
        blockedBy: null,
        isStopped: false,
      };
    }

    const distGoal = Math.hypot(c.routeGoalX - c.rig.root.position.x, c.routeGoalZ - c.rig.root.position.z);
    const nextNode =
      c.routePath.length > 0 && c.routeIndex < c.routePath.length
        ? c.routePath[c.routeIndex]
        : null;
    const ntx = nextNode ? Math.floor(nextNode.wx + half) : null;
    const ntz = nextNode ? Math.floor(nextNode.wz + half) : null;
    const nextTile = ntx !== null && ntz !== null ? `(${ntx}, ${ntz})` : null;

    const allowCarrierRoad = c.job === 'carrier';
    const isMovingState = distGoal > 0.72;
    const isStopped = isMovingState && (c.routeUnreachable || c.routeStallHours >= 1 / 60 || (!c.movedLastStep && c.activeMoveSimClock === this.simClockSec));

    if (!isStopped) {
      return { destinationCoords, nextTile, stopReason: null, blockedBy: null, isStopped: false };
    }

    let stopReason = '移動停滞（経路再計算中）';
    let blockedBy: string | null = null;
    if (c.routeUnreachable) {
      stopReason = '経路なし（到達不能）';
      if (goalTx !== null && goalTz !== null) {
        blockedBy =
          this.describeBlockingTile(curTx, curTz, goalTx, goalTz, c.nationId, allowCarrierRoad) ??
          c.routeUnreachableReason ??
          '周囲に通行できる道なし';
      } else {
        blockedBy = c.routeUnreachableReason ?? '周囲に通行できる道なし';
      }
    } else if (ntx !== null && ntz !== null) {
      const desc = this.describeBlockingTile(curTx, curTz, ntx, ntz, c.nationId, allowCarrierRoad);
      if (desc) {
        stopReason = '次のマスが通行不可';
        blockedBy = desc;
      } else if (c.routeStallHours >= 10 / 60) {
        stopReason = '残りの道のりが縮まらず停止';
        blockedBy = '目的地周辺の通行不可または再探索中';
      }
    } else if (goalTx !== null && goalTz !== null) {
      const desc = this.describeBlockingTile(curTx, curTz, goalTx, goalTz, c.nationId, allowCarrierRoad);
      if (desc) {
        stopReason = '目的地に侵入不可';
        blockedBy = desc;
      } else {
        stopReason = '経路生成待ち';
        blockedBy = '経路未作成';
      }
    }

    return { destinationCoords, nextTile, stopReason, blockedBy, isStopped: true };
  }

  private buildCitizenSnapshot(c: CitizenActor): CitizenSnapshot {
    const profile = GAME_CONFIG.citizens.jobs[c.job];
    const cEra = this.getNationEra(c.nationId);
    const cLv = c.job === 'soldier' ? Math.max(1, this.getWeaponLevel(c.nationId, c.weaponType)) : 1;
    const cGear = getEraCitizenGearLabels(c.job, cEra, c.weaponType, cLv);
    let jobDetails: Array<{ label: string; value: string }>;

    switch (c.job) {
      case 'farmer':
        jobDetails = [
          { label: '右手の持ち物', value: cGear.toolLabel },
          { label: '作業内容', value: '平原・森林+3 / 沼地+6（2時間）' },
          { label: '農作業熟練', value: `Lv.${c.skillLv}` },
        ];
        break;
      case 'fisherman':
        jobDetails = [
          { label: '勤務先', value: `${getBuildingDisplayName('fishery', cEra)}（漁船）` },
          { label: '持ち物', value: cGear.toolLabel },
          { label: '作業内容', value: '沖へ出漁し食糧+5〜12 / 3時間' },
        ];
        break;
      case 'lumberjack':
        jobDetails = [
          { label: '右手の持ち物', value: cGear.toolLabel },
          { label: '作業内容', value: '伐採して納品' },
          { label: '伐採技術', value: `Lv.${c.skillLv}` },
        ];
        break;
      case 'miner':
        jobDetails = [
          { label: '右手の持ち物', value: cGear.toolLabel },
          { label: '作業内容', value: '採石して納品' },
          { label: '採掘技能', value: `Lv.${c.skillLv}` },
        ];
        break;
      case 'carrier':
        jobDetails = [
          { label: '運搬具', value: cGear.toolLabel },
          {
            label: '現在の荷物',
            value:
              c.carryingAmount > 0 && c.carryingResource
                ? `${RESOURCE_LABELS[c.carryingResource]} ${c.carryingAmount}`
                : 'なし（集荷待ち）',
          },
          { label: '最大積載', value: `${GAME_CONFIG.economy.carrierMaxLoad} / 回` },
        ];
        break;
      case 'soldier': {
        const wCfg = GAME_CONFIG.weapons[c.weaponType];
        const stTower = c.stationedTowerId ? this.buildingByIdMap.get(c.stationedTowerId) : null;
        const twStats = stTower
          ? getEraBuildingStats('watchtower', (stTower.era ?? this.getNationEra(stTower.nationId)) as EraIndex)
          : null;
        const towerRange = twStats
          ? Math.max(wCfg.range * GAME_CONFIG.economy.watchtowerRangeMultiplier, twStats.watchtowerRange)
          : wCfg.range * GAME_CONFIG.economy.watchtowerRangeMultiplier;
        jobDetails = [
          { label: '武器', value: wCfg.name },
          {
            label: '射程 / 扇角',
            value: c.stationedTowerId ? `${towerRange}マス（高台迎撃） / ${wCfg.arcDeg}°` : `${wCfg.range}マス / ${wCfg.arcDeg}°`,
          },
          { label: 'クールタイム', value: `${wCfg.cooldownSecAt1x}秒（等速）` },
          { label: '熟練ランク', value: `★${c.veteranRank}（経験値 ${Math.floor(c.xp)} / 撃破 ${c.kills}）` },
          {
            label: '状態',
            value: c.stationedTowerId
              ? '見張り台に配置中'
              : c.isDeployed
                ? '侵略出陣中'
                : c.rallyTimerHours > 0
                  ? '召集整列中'
                  : '待機・巡回',
          },
        ];
        break;
      }
      case 'recruit':
        jobDetails = [
          { label: '状態', value: '訓練待ち（未武装）' },
          { label: '昇格方法', value: `${getBuildingDisplayName('barracks', cEra)}で武器を選び訓練（食糧10）` },
        ];
        break;
      case 'merchant':
        jobDetails = [
          { label: '勤務先', value: getBuildingDisplayName('market', cEra) },
          { label: '持ち物', value: cGear.toolLabel },
          { label: '役割', value: '国内商業・他国との商隊交易' },
        ];
        break;
      default:
        jobDetails = [
          { label: '就業状況', value: '未配属（職業から割当可）' },
          { label: '食事', value: '毎日8時・12時・21時に1人1個消費' },
        ];
        break;
    }

    const ownerNat = this.nations.find((n) => n.id === c.nationId);
    const diag = this.diagnoseCitizenMovement(c);
    let traitSummary: string | undefined;
    if (c.job === 'soldier') {
      const lv = Math.max(1, this.getWeaponLevel(c.nationId, c.weaponType));
      const tier = GAME_CONFIG.weaponResearch.tiers[c.weaponType]?.find((t) => t.level === lv);
      const vetNote = c.veteranRank > 0 ? `熟練★${c.veteranRank}（+${c.veteranRank * 12}%）` : '';
      traitSummary = [tier?.flavorDesc, vetNote].filter(Boolean).join(' / ') || undefined;
    }
    return {
      id: c.id,
      name: c.name,
      nationId: c.nationId,
      nationName: ownerNat?.name ?? '無所属',
      nationColor: ownerNat?.borderColor ?? '#9ca3af',
      hp: Math.ceil(c.hp),
      maxHp: c.maxHp,
      atk: c.atk,
      def: c.def,
      weapon: cGear.weapon,
      weaponType: c.job === 'soldier' ? c.weaponType : undefined,
      armor: cGear.armor,
      job: c.job,
      jobLabel: profile.label,
      destination: c.destination,
      status: c.status,
      destinationCoords: diag.destinationCoords,
      nextTile: diag.nextTile,
      stopReason: diag.stopReason,
      blockedBy: diag.blockedBy,
      isStopped: diag.isStopped,
      hasHome: c.homeBuildingId !== null,
      homeName: c.homeBuildingId
        ? c.job === 'soldier'
          ? `${getBuildingDisplayName('barracks', cEra)}（宿舎）`
          : getBuildingDisplayName('house', cEra)
        : 'なし（野宿）',
      spottedActive: c.spottedTimerHours > 0,
      spotterActive: c.spotterTimerHours > 0,
      fullness: Math.round(c.fullness),
      carriedFood: c.carriedFood,
      isHungry: c.fullness <= GAME_CONFIG.economy.hunger.hungrySpeedThresholdPct,
      isBuyingFood: Boolean(c.buyMarketId),
      manualOrder: c.manualOrder,
      manualTargetLabel:
        c.manualOrder === 'move'
          ? `(${Math.round(c.manualTargetX)}, ${Math.round(c.manualTargetZ)})`
          : c.manualOrder === 'hold'
            ? '現在地待機'
            : undefined,
      stationedTowerName: c.stationedTowerId ? '見張り台' : null,
      xp: Math.floor(c.xp),
      veteranRank: c.veteranRank,
      kills: c.kills,
      traitSummary,
      jobDetails,
    };
  }

  private buildSelectedBuildingSnapshot(b: BuildingInstance): SelectedBuildingSnapshot {
    const cfg = GAME_CONFIG.buildings[b.type];
    const nat = this.nations.find((n) => n.id === b.nationId);
    const workers = b.nationId === 0 ? this.getWorkersForBuilding(b.id).length : 0;
    const nearbyTreesCount =
      b.type === 'lumber' && this.terrainVisuals
        ? this.terrainVisuals.countTreesInRadius(
            b.originX,
            b.originZ,
            b.size,
            GAME_CONFIG.economy.lumberChopRadius
          )
        : 0;
    const nearbyRocksCount =
      b.type === 'quarry' && this.terrainVisuals
        ? this.terrainVisuals.countRocksInRadius(
            b.originX,
            b.originZ,
            b.size,
            GAME_CONFIG.economy.quarryRadius
          )
        : 0;

    const statusLines: BuildingStatusLine[] = [];
    const bEra = (b.era ?? this.getNationEra(b.nationId)) as EraIndex;
    const natEra = this.getNationEra(b.nationId);
    const eraStats = getEraBuildingStats(b.type, bEra);
    const localCap = this.getBuildingLocalStorageCap(b);
    const roadConnected = this.isBuildingRoadConnected(b);

    const supplyComplete = true;
    if (!b.completed) {
      statusLines.push({ text: '建設中', tone: 'neutral' });
    } else if (b.nationId === 0) {
      const halfHp = b.hp <= b.maxHp * 0.5;
      if (halfHp) statusLines.push({ text: '耐久力が半分以下で生産半減', tone: 'negative' });
      if (eraStats.housingBonus > 0) statusLines.push({ text: `居住 +${eraStats.housingBonus}`, tone: 'positive' });
      if (eraStats.maxSoldierBonus > 0) statusLines.push({ text: `最大兵力 +${eraStats.maxSoldierBonus}`, tone: 'positive' });
      if (eraStats.maxStorageBonus.gold) statusLines.push({ text: `金保管 +${eraStats.maxStorageBonus.gold}`, tone: 'positive' });
      if (eraStats.maxStorageBonus.food) statusLines.push({ text: `食糧保管 +${eraStats.maxStorageBonus.food}`, tone: 'positive' });
      if (eraStats.maxStorageBonus.wood) statusLines.push({ text: `木保管 +${eraStats.maxStorageBonus.wood}`, tone: 'positive' });
      if (eraStats.maxStorageBonus.stone) statusLines.push({ text: `石保管 +${eraStats.maxStorageBonus.stone}`, tone: 'positive' });
      if (b.type === 'farm') {
        const isSwamp = this.isFarmSwamp(b);
        const per2h =
          (isSwamp ? GAME_CONFIG.economy.farmSwampFoodPer2HoursPerFarmer : GAME_CONFIG.economy.farmPlainsFoodPer2HoursPerFarmer) *
          eraStats.gatherMult;
        statusLines.push({
          text: isSwamp ? `沼地立地：食糧 +${per2h.toFixed(1)}/2時間（2倍×時代）` : `平原・森林立地：食糧 +${per2h.toFixed(1)}/2時間`,
          tone: isSwamp ? 'positive' : 'neutral',
        });
      }
      if (b.type === 'wood_yard') {
        const costPer = GAME_CONFIG.economy.supplyYard.woodCostPerConstructingPerDay;
        const constructingCount = this.buildings.filter((x) => x.nationId === b.nationId && !x.completed && x.totalBuildHours > 0).length;
        const speedupActive = Boolean(b.woodYardSpeedupActive || (b.storedAmount >= costPer && constructingCount > 0));
        statusLines.push({
          text: `木材在庫 ${Math.floor(b.storedAmount)}/${localCap}`,
          tone: b.storedAmount > 0 ? 'positive' : 'neutral',
        });
        statusLines.push({
          text: speedupActive
            ? `建設期間短縮：稼働中（1件/日 木${costPer}消費で0.5日短縮）`
            : `建設期間短縮：待機中（在庫${costPer}未満または建設中なし）`,
          tone: speedupActive ? 'positive' : 'neutral',
        });
      }
      if (b.type === 'stone_yard') {
        statusLines.push({
          text: `石材在庫 ${Math.floor(b.storedAmount)}/${localCap}（機能保留中）`,
          tone: 'neutral',
        });
      }
      if (b.type === 'farm' || b.type === 'lumber' || b.type === 'quarry' || b.type === 'fishery') {
        const maxW = cfg.maxWorkers ?? GAME_CONFIG.economy.maxWorkersPerBuilding;
        if (workers === 0) {
          statusLines.push({ text: '働き手がいない', tone: 'negative' });
        } else if (b.storedAmount >= localCap) {
          statusLines.push({ text: '貯蔵が満杯', tone: 'negative' });
        } else if (b.type === 'lumber' && nearbyTreesCount === 0) {
          statusLines.push({ text: '周りに木がない（再生待ち）', tone: 'negative' });
        } else if (b.type === 'quarry' && nearbyRocksCount === 0) {
          statusLines.push({ text: '周りに岩がない', tone: 'negative' });
        } else if (b.type === 'fishery') {
          const activeBoats = (b.fishingBoats ?? []).filter((bt) => bt.phase !== 'docked').length;
          statusLines.push({
            text: `漁師 ${workers}/${maxW}名・出漁中の船 ${activeBoats}隻（効率${Math.round(eraStats.gatherMult * 100)}%）`,
            tone: 'positive',
          });
        } else {
          const resName = b.storedResource ? RESOURCE_LABELS[b.storedResource] : '資源';
          statusLines.push({
            text: `${resName}を現地生産中（${workers}/${maxW}名・効率${Math.round(eraStats.gatherMult * 100)}%）`,
            tone: 'positive',
          });
        }
      }
      if (b.type === 'watchtower') {
        const stationed = this.citizens.filter((c) => c.stationedTowerId === b.id).length;
        statusLines.push({
          text: `配置弓兵 ${stationed}/4名（防衛時に自動登塔・射程${eraStats.watchtowerRange}マス）`,
          tone: stationed > 0 ? 'positive' : 'neutral',
        });
      }
      if (b.type === 'ballista') {
        const remMin = Math.max(0, Math.ceil((b.ballistaCooldownHours ?? 0) * 60));
        statusLines.push({
          text:
            remMin > 0
              ? `半径${eraStats.ballistaRange}マス追尾・${eraStats.ballistaDamage}ダメージ（次弾まで約${remMin}分）`
              : `半径${eraStats.ballistaRange}マス追尾・${eraStats.ballistaDamage}ダメージ（発射準備完了）`,
          tone: remMin === 0 ? 'positive' : 'neutral',
        });
      }
      if (b.type === 'barracks') {
        statusLines.push({
          text: `訓練速度 ${Math.round(eraStats.trainSpeedMult * 100)}%`,
          tone: 'positive',
        });
      }
      if (b.type === 'blacksmith') {
        statusLines.push({
          text: `研究速度 ${Math.round(eraStats.researchSpeedMult * 100)}%（研究上限 Lv.${getEraDef(natEra).maxResearchLevel}）`,
          tone: 'positive',
        });
      }
      if (b.type === 'office') {
        statusLines.push({
          text: `統治可能範囲 +${GAME_CONFIG.map.officeTerritoryRadius}マス`,
          tone: 'positive',
        });
      }
      if (b.type === 'market') {
        statusLines.push({
          text: '機能保留中（食糧販売・金銭収入停止）',
          tone: 'neutral',
        });
      }
      if (b.type === 'capital' || b.type === 'warehouse') {
        if (this.isStorageBuildingFull(b)) {
          statusLines.push({ text: '保管容量が満杯の資源あり', tone: 'negative' });
        }
      }
    } else {
      statusLines.push({
        text:
          b.type === 'capital'
            ? '破壊すると領土と残りの建物を奪える'
            : b.type === 'office'
              ? '破壊すると周囲15マスの領土・建物・住民を奪える'
              : '敵国の施設',
        tone: 'neutral',
      });
    }

    const isRallying =
      b.type === 'barracks' &&
      this.citizens.some((c) => c.nationId === 0 && c.rallyBarrackId === b.id && c.rallyTimerHours > 0);
    const isStoreType = b.type === 'capital' || b.type === 'warehouse';

    const upgNextEra = bEra < 5 ? ((bEra + 1) as EraIndex) : undefined;
    const upgSpec =
      upgNextEra !== undefined && !isBuildingAutoEraVisual(b.type)
        ? getBuildingUpgradeSpec(b.type, upgNextEra)
        : null;
    const isAutoEra = isBuildingAutoEraVisual(b.type);
    const canUpg = Boolean(
      b.completed &&
        b.nationId === 0 &&
        !isAutoEra &&
        b.upgradingToEra === undefined &&
        upgNextEra !== undefined &&
        (b.type === 'capital' || upgNextEra <= natEra)
    );
    const upgradeDeltas =
      upgNextEra !== undefined && !isAutoEra
        ? getBuildingUpgradeEffectsList(b.type, bEra, upgNextEra)
        : undefined;
    const remActiveHours = !b.completed
      ? Math.max(0.2, b.totalBuildHours - b.progressHours)
      : b.upgradingToEra !== undefined && b.upgradeRemainingHours !== undefined
        ? Math.max(0.2, b.upgradeRemainingHours)
        : 0;
    const boostGoldCost = remActiveHours > 0 ? Math.max(15, Math.ceil(remActiveHours * 12)) : undefined;
    const efficiencyNote =
      b.type === 'farm' || b.type === 'lumber' || b.type === 'quarry' || b.type === 'fishery'
        ? roadConnected
          ? '道路接続 +15%効率'
          : '道路未接続（道隣接で+15%）'
        : undefined;

    return {
      id: b.id,
      type: b.type,
      name: getBuildingDisplayName(b.type, bEra),
      nationId: b.nationId,
      nationName: nat?.name ?? '無所属',
      nationColor: nat?.borderColor ?? '#9ca3af',
      isPlayer: b.nationId === 0,
      completed: b.completed,
      era: bEra,
      eraName: getEraDef(bEra).name,
      eraNumeral: getEraDef(bEra).numeral,
      isAutoEraVisual: isAutoEra,
      nationEra: natEra,
      maxResearchLevel: getEraDef(natEra).maxResearchLevel,
      canUpgrade: canUpg,
      canUpgradeEra: canUpg,
      upgradeBlockedReason:
        !isAutoEra && b.type !== 'capital' && upgNextEra !== undefined && upgNextEra > natEra
          ? `宮廷の${getEraDef(upgNextEra).name}到達が必要`
          : undefined,
      upgradeTargetEraName: upgNextEra !== undefined ? getEraDef(upgNextEra).name : undefined,
      nextEraName: upgNextEra !== undefined ? getEraDef(upgNextEra).name : undefined,
      upgradeCost: upgSpec?.cost,
      upgradeHours: upgSpec?.hours,
      upgradingToEra: b.upgradingToEra,
      upgradeRemainingHours: b.upgradeRemainingHours,
      upgradeTotalHours: b.upgradeTotalHours,
      upgradeDeltas,
      roadConnected,
      efficiencyNote,
      boostGoldCost,
      freeBoostReady: this.boostCooldownHours <= 0,
      boostCooldownRemainingHours: Number(this.boostCooldownHours.toFixed(1)),
      hp: Math.ceil(b.hp),
      maxHp: b.maxHp,
      totalBuildHours: b.totalBuildHours,
      progressHours: b.progressHours,
      storedResource: b.storedResource,
      storedAmount: Math.floor(b.storedAmount),
      storedCap: localCap,
      storedResources: isStoreType ? this.ensureStorageBuildingInit(b) : undefined,
      storedResourceCaps: isStoreType ? this.getStorageBuildingCaps(b) : undefined,
      isFull: isStoreType
        ? this.isStorageBuildingFull(b)
        : (b.type === 'farm' || b.type === 'lumber' || b.type === 'quarry' || b.type === 'fishery') &&
          b.storedAmount >= localCap,
      isStockout: b.type === 'market' && b.completed && b.storedAmount <= 0,
      suppliedResources: b.suppliedResources ? { ...b.suppliedResources } : undefined,
      supplyExempt: Boolean(b.supplyExempt),
      isSupplyComplete: supplyComplete,
      workerCount: workers,
      maxWorkers: cfg.maxWorkers ?? 0,
      nearbyTreesCount,
      nearbyRocksCount,
      canTrainSoldiers: Boolean(cfg.canTrainSoldiers && b.nationId === 0 && b.completed),
      canResearchWeapons: Boolean(cfg.canResearchWeapons && b.nationId === 0 && b.completed),
      weaponResearch:
        b.nationId === 0
          ? {
              levels: { ...this.weaponResearch.levels },
              queue: this.weaponResearch.queue.map((q) => ({ ...q })),
            }
          : undefined,
      canInviteImmigrant: Boolean(b.type === 'capital' && b.nationId === 0 && b.completed),
      isRallying,
      statusLines,
      woodYardSpeedupActive:
        b.type === 'wood_yard' &&
        b.completed &&
        Boolean(
          b.woodYardSpeedupActive ||
            (b.storedAmount >= GAME_CONFIG.economy.supplyYard.woodCostPerConstructingPerDay &&
              this.buildings.some((x) => x.nationId === b.nationId && !x.completed && x.totalBuildHours > 0))
        ),
      woodYardSpeedupCount:
        b.type === 'wood_yard'
          ? this.buildings.filter((x) => x.nationId === b.nationId && !x.completed && x.totalBuildHours > 0).length
          : 0,
    };
  }

  private emitSnapshot(force = false): void {
    const now = performance.now();
    if (!force && !this.snapshotDirty && now - this.lastSnapshotEmit < 180) return;
    this.lastSnapshotEmit = now;
    this.snapshotDirty = false;
    if (force) this.labelsDirty = true;

    const cal = this.getCalendar();
    const caps = this.getStorageCaps();
    const breakdown = this.computeResourceBreakdowns();
    const completedBuildingsCount: Record<BuildingType, number> = {
      capital: 0,
      office: 0,
      market: 0,
      road: 0,
      bridge: 0,
      farm: 0,
      lumber: 0,
      quarry: 0,
      fishery: 0,
      barracks: 0,
      blacksmith: 0,
      house: 0,
      warehouse: 0,
      wood_yard: 0,
      stone_yard: 0,
      wall: 0,
      gate_small: 0,
      gate_large: 0,
      watchtower: 0,
      ballista: 0,
    };
    const buildingUsageCount: Record<BuildingType, number> = { ...completedBuildingsCount };
    const constructing: GameSnapshot['constructing'] = [];

    for (const b of this.buildings) {
      if (b.nationId !== 0) continue;
      buildingUsageCount[b.type] = (buildingUsageCount[b.type] ?? 0) + 1;
      if (b.completed) completedBuildingsCount[b.type]++;
      else {
        constructing.push({
          id: b.id,
          type: b.type,
          name: GAME_CONFIG.buildings[b.type].name,
          remainingHours: Math.max(0, b.totalBuildHours - b.progressHours),
          totalHours: b.totalBuildHours,
          progress: b.totalBuildHours > 0 ? Math.min(1, b.progressHours / b.totalBuildHours) : 1,
          suppliedResources: b.suppliedResources ? { ...b.suppliedResources } : undefined,
          supplyExempt: Boolean(b.supplyExempt),
          isSupplyComplete: this.isBuildingSupplyComplete(b),
        });
      }
    }

    // ver.0.28：住宅需要は廃止

    const selActor = this.selectedCitizenId
      ? this.citizens.find((c) => c.id === this.selectedCitizenId) ?? null
      : null;
    const selBld = this.selectedBuildingId
      ? this.buildingByIdMap.get(this.selectedBuildingId) ?? null
      : null;

    const jobInfo = this.getJobCounts();
    const availSoldiers = this.getAvailablePlayerSoldiersCount();
    const deployedSoldiers = this.getDeployedPlayerSoldiersCount();

    const targets: InvasionTargetItem[] = this.invasionTargetIds
      .map((id) => {
        const b = this.buildingByIdMap.get(id);
        return b && b.nationId !== 0 ? b : undefined;
      })
      .filter((b): b is BuildingInstance => Boolean(b))
      .map((b) => {
        const nat = this.nations.find((n) => n.id === b.nationId);
        return {
          buildingId: b.id,
          name: GAME_CONFIG.buildings[b.type].name,
          nationId: b.nationId,
          nationName: nat?.name ?? '敵国',
          nationColor: nat?.borderColor ?? '#ef4444',
          hp: Math.ceil(b.hp),
          maxHp: b.maxHp,
        };
      });

    const enemyCapitalsRemaining = this.buildings.filter(
      (b) => b.nationId !== 0 && b.type === 'capital'
    ).length;

    const pop = this.getPlayerPopulationCount();
    const soldiers = this.getPlayerSoldiersCount();

    const playerEraNow = this.getNationEra(0);
    const playerEraDef = getEraDef(playerEraNow);
    this.onSnapshot({
      version: GAME_CONFIG.version,
      screen: this.screen,
      seed: this.map?.seed ?? '',
      era: playerEraNow,
      eraName: playerEraDef.name,
      eraNumeral: playerEraDef.numeral,
      eraPolicies: this.eraPolicies[0] ? { ...this.eraPolicies[0] } : {},
      pendingPolicyChoiceEra: this.pendingPolicyChoiceEra,
      boostCooldownRemainingHours: Number(this.boostCooldownHours.toFixed(1)),
      nextActionHint: this.getNextActionSuggestion().label,
      diplomacy: this.buildDiplomaticSnapshotRows(),
      playerSpecialty: (() => {
        const p = this.nations.find((n) => n.id === 0);
        return p ? this.ensureNationSpecialty(p) : undefined;
      })(),
      activeWorldEvent: this.activeWorldEvent ? { ...this.activeWorldEvent } : null,
      activeCaravanCount: this.tradeCaravans.length,
      seasonEffectLabel: this.getSeasonGameplayModifiers().shortBadge,
      borderTensionAlert: this.computeBorderTensionAlert(),
      achievementBanner: this.achievementBanner ? { ...this.achievementBanner } : null,
      year: cal.year,
      month: cal.month,
      day: cal.day,
      hour: cal.hour,
      minute: cal.minute,
      season: cal.season,
      speedIndex: this.speedIndex,
      speedMultiplier: GAME_CONFIG.time.speeds[this.speedIndex],
      isPaused: this.speedIndex === 0,
      realSecondsPerGameHour: this.realSecondsPerGameHour,
      cameraAzimuth: this.azimuth,
      cheatActive: this.cheatActive,
      autosaving: this.autosaving,
      cheatTool: this.cheatTool,
      resources: {
        gold: Math.floor(this.resources.gold),
        food: Math.floor(this.resources.food),
        wood: Math.floor(this.resources.wood),
        stone: Math.floor(this.resources.stone),
      },
      storage: caps,
      dailyNet: {
        gold: Math.round(breakdown.gold.netPerDay),
        food: Math.round(breakdown.food.netPerDay),
        wood: Math.round(breakdown.wood.netPerDay),
        stone: Math.round(breakdown.stone.netPerDay),
      },
      dailyResourceNetHistory: this.dailyResourceNetHistory.map((d) => ({ ...d })),
      elapsedCompletedDays: this.lastCompletedDayIndex,
      breakdown,
      population: pop,
      housingCap: this.getHousingCap(),
      jobCounts: jobInfo.counts,
      unemployedCount: jobInfo.unemployed,
      recruitCount: this.getPlayerRecruitCount(),
      soldiers,
      soldierWeaponCounts: (() => {
        const counts = { sword: 0, spear: 0, bow: 0 };
        for (const c of this.citizens) {
          if (c.nationId === 0 && c.job === 'soldier') {
            counts[c.weaponType]++;
          }
        }
        return counts;
      })(),
      maxSoldiers: this.getMaxSoldiers(),
      soldierMoveCommandMode: this.soldierMoveCommandMode,
      hasCapital: this.hasPlayerCapital(),
      hasCompletedBarracks: this.hasCompletedBarracks(),
      completedBuildingsCount,
      buildingUsageCount,
      buildingLimits: GAME_CONFIG.buildingLimits,
      swapQE: this.swapQE,
      constructing,
      trainingQueue: this.trainingQueue.map((item) => ({ ...item })),
      weaponResearch: {
        levels: { ...this.weaponResearch.levels },
        queue: this.weaponResearch.queue.map((q) => ({ ...q })),
      },
      pendingResearchReveal: this.pendingResearchReveal.map((r) => ({ ...r })),
      researchRevealModal: this.researchRevealModal ? { ...this.researchRevealModal } : null,
      immigrantQueue: this.immigrantQueue.map((item) => ({ ...item })),
      activeBuildType: this.activeBuildType,
      relocatingBuildingId: this.relocatingBuildingId,
      relocatingBuildingName: this.relocatingBuildingId
        ? GAME_CONFIG.buildings[this.buildingByIdMap.get(this.relocatingBuildingId)?.type ?? 'house']?.name ?? null
        : null,
      buildRotation: this.buildRotation,
      lockedPlacement: this.lockedPlacement,
      hoverPlacement: this.hoverPlacement,
      roadBatch: this.getRoadBatchSummary(),
      selectedCitizen: selActor ? this.buildCitizenSnapshot(selActor) : null,
      selectedBuilding: selBld ? this.buildSelectedBuildingSnapshot(selBld) : null,
      selectedRock: ((): SelectedRockSnapshot | null => {
        if (this.selectedRockId === null || !this.terrainVisuals) return null;
        const info = this.terrainVisuals.getRockInfoById(this.selectedRockId);
        if (!info) {
          this.selectedRockId = null;
          return null;
        }
        return {
          id: info.id,
          origin: info.origin,
          originLabel: info.originLabel,
          rockType: info.rockType,
          sizeLabel: info.sizeLabel,
          remainingAmount: info.remainingAmount,
          maxAmount: info.maxAmount,
          mineHours: info.mineHours,
          tx: info.tx,
          tz: info.tz,
          elevation: info.elevation,
        };
      })(),
      selectedGround: ((): GroundTileInfoSnapshot | null => {
        if (!this.selectedGroundTile || !this.map) return null;
        const { tx, tz } = this.selectedGroundTile;
        if (!inBounds(tx, tz, this.map.size)) return null;
        const t = this.map.tiles[getTileIndex(tx, tz, this.map.size)];
        const ownerNat = this.nations.find((n) => n.id === t.nationId);
        return {
          tx,
          tz,
          biome: t.biome,
          biomeName: GAME_CONFIG.biomes[t.biome]?.name ?? t.biome,
          elevation: Number(t.height.toFixed(1)),
          waterKind: t.waterKind ?? (t.isRiver ? 'river' : t.biome === 'water' ? 'sea' : 'none'),
          ownerNationId: t.nationId,
          ownerName: ownerNat?.name ?? '無所属',
          ownerColor: ownerNat?.borderColor ?? '#9ca3af',
          buildable: t.buildable,
          road: t.road,
          roadNationId: t.roadNationId,
        };
      })(),
      freeCapitalAvailable: !this.freeCapitalUsedPlayer,
      freeLumberAvailable: !this.freeLumberUsedPlayer,
      freeWoodYardAvailable: !this.freeWoodYardUsedPlayer,
      freeStoneYardAvailable: !this.freeStoneYardUsedPlayer,
      invasion: {
        planningMode: this.invasionPlanningMode,
        active: this.invasionActive,
        targets,
        deployCount: Math.max(1, Math.min(Math.max(1, availSoldiers), this.invasionDeployCount)),
        availableSoldiers: availSoldiers,
        deployedSoldiers,
        formation: this.attackFormation,
        defenseFormation: this.defenseFormation,
        attackMarchStyle: this.attackMarchStyle,
        defenseMarchStyle: this.defenseMarchStyle,
      },
      battle: ((): BattleSnapshot | null => {
        const bt = this.activeBattle;
        if (!bt) return null;
        const atkNat = this.nations.find((n) => n.id === bt.attackerNationId);
        const defNat = this.nations.find((n) => n.id === bt.defenderNationId);
        const atkAlive = this.citizens.filter(
          (c) => c.nationId === bt.attackerNationId && c.job === 'soldier' && c.battleRole === 'attacker'
        ).length;
        const defAlive = this.citizens.filter(
          (c) => c.nationId === bt.defenderNationId && c.job === 'soldier' && c.battleRole === 'defender'
        ).length;
        return {
          active: true,
          phase: bt.phase,
          attackerNationId: bt.attackerNationId,
          attackerName: atkNat?.name ?? '攻撃軍',
          attackerColor: atkNat?.borderColor ?? '#ef4444',
          defenderNationId: bt.defenderNationId,
          defenderName: defNat?.name ?? '守備軍',
          defenderColor: defNat?.borderColor ?? '#facc15',
          attackerFormation: bt.attackerFormation,
          defenderFormation: bt.defenderFormation,
          attackerAlive: atkAlive,
          defenderAlive: defAlive,
          playerRole:
            bt.attackerNationId === 0
              ? 'attacker'
              : bt.defenderNationId === 0
              ? 'defender'
              : 'observer',
          standoffRemainingMinutes: Math.max(
            0,
            Math.ceil((GAME_CONFIG.military.battleStandoffMaxHours - bt.standoffHours) * 60)
          ),
          attackerReady: bt.attackerReady,
          defenderReady: bt.defenderReady,
          focusX: bt.centerWx,
          focusZ: bt.centerWz,
        };
      })(),
      enemyCapitalsRemaining,
      victory: this.victory,
      defeat: this.defeat,
      incomingAlert: (() => {
        const attacker = this.nations.find(
          (n) => !n.isPlayer && !n.defeated && n.invasionActive && n.invasionTargetNationId === 0
        );
        if (!attacker) return null;
        const cap = this.buildings.find((b) => b.nationId === 0 && b.type === 'capital');
        const pos = cap ? this.getBuildingWorldCenter(cap) : { wx: 0, wz: 0 };
        const atkSoldiers = this.citizens.filter(
          (c) => c.nationId === attacker.id && c.job === 'soldier' && c.isDeployed
        );
        const targetPos =
          atkSoldiers.length > 0
            ? { wx: atkSoldiers[0].rig.root.position.x, wz: atkSoldiers[0].rig.root.position.z }
            : pos;
        return {
          active: true,
          attackerName: attacker.name,
          targetX: targetPos.wx,
          targetZ: targetPos.wz,
          message: `警戒：${attacker.name}の部隊（${atkSoldiers.length}名）が自国へ侵略中！`,
        };
      })(),
      nationReports: (() => {
        const terrCounts = new Map<number, number>();
        if (this.map) {
          const tiles = this.map.tiles;
          for (let i = 0; i < tiles.length; i++) {
            const nid = tiles[i].nationId;
            if (nid !== null) {
              terrCounts.set(nid, (terrCounts.get(nid) ?? 0) + 1);
            }
          }
        }
        const popCounts = new Map<number, number>();
        const solCounts = new Map<number, number>();
        for (let i = 0; i < this.citizens.length; i++) {
          const c = this.citizens[i];
          popCounts.set(c.nationId, (popCounts.get(c.nationId) ?? 0) + 1);
          if (c.job === 'soldier') {
            solCounts.set(c.nationId, (solCounts.get(c.nationId) ?? 0) + 1);
          }
        }
        return this.nations.map((n) => {
          const territoryTiles = terrCounts.get(n.id) ?? 0;
          const nPop = popCounts.get(n.id) ?? 0;
          const nSol = solCounts.get(n.id) ?? 0;
          const res = n.isPlayer
            ? {
                gold: Math.floor(this.resources.gold),
                food: Math.floor(this.resources.food),
                wood: Math.floor(this.resources.wood),
                stone: Math.floor(this.resources.stone),
              }
            : {
                gold: Math.floor(n.resources?.gold ?? 0),
                food: Math.floor(n.resources?.food ?? 0),
                wood: Math.floor(n.resources?.wood ?? 0),
                stone: Math.floor(n.resources?.stone ?? 0),
              };
          return {
            id: n.id,
            name: n.name,
            borderColor: n.borderColor,
            isPlayer: n.isPlayer,
            defeated: Boolean(n.defeated),
            territoryTiles,
            population: nPop,
            soldiers: nSol,
            resources: res,
            lastActionText: n.lastActionText ?? (n.isPlayer ? 'プレイヤー操作' : '待機'),
            personality: n.personality,
            commanderName: n.commanderName,
            commanderTrait: n.commanderTrait,
            aiStrategySummary: n.aiStrategySummary,
            aiThought: n.aiThought,
            aiPlannedActionLabel:
              n.aiCommanderActions && n.aiCommanderActions.length > 0
                ? n.aiCommanderActions[0].label ?? n.aiCommanderActions[0].type
                : n.aiPlannedAction
                  ? GAME_CONFIG.ai.actionLabels[n.aiPlannedAction] ?? n.aiPlannedAction
                  : undefined,
            aiActionQueueLabels:
              n.aiCommanderActions && n.aiCommanderActions.length > 0
                ? n.aiCommanderActions.map((a) => `${a.label ?? a.type}（約${a.estimatedHours}h）`)
                : n.aiActionQueue && n.aiActionQueue.length > 0
                  ? n.aiActionQueue.map((a) => GAME_CONFIG.ai.actionLabels[a] ?? a)
                  : undefined,
            aiWarConditionTexts: (n.aiWarConditions ?? []).map((wc) =>
              describeWarCondition({ ...wc, met: this.checkWarConditionMet(n, wc) }, this.nationNameById)
            ),
            aiAtWarWithIds: this.wars
              .filter((w) => w.nationA === n.id || w.nationB === n.id)
              .map((w) => getWarEnemyId(w, n.id)),
            aiTruceWithIds: this.truces
              .filter((t) => t.untilHours > this.totalGameHours && (t.nationA === n.id || t.nationB === n.id))
              .map((t) => (t.nationA === n.id ? t.nationB : t.nationA)),
            aiSquadCount: this.squads.filter((s) => s.nationId === n.id).length,
            aiReason: n.aiReason,
            rulePersonality: n.rulePersonality,
            personalityWarStyle: n.rulePersonality
              ? GAME_CONFIG.ai.rulePersonalityTable[n.rulePersonality]?.warStyle
              : undefined,
            personalityFocus: n.rulePersonality
              ? GAME_CONFIG.ai.rulePersonalityTable[n.rulePersonality]?.focus
              : undefined,
            personalityEmphasis: n.rulePersonality
              ? GAME_CONFIG.ai.rulePersonalityTable[n.rulePersonality]?.soldierEmphasis
              : undefined,
            personalitySummary: n.rulePersonality
              ? GAME_CONFIG.ai.rulePersonalityTable[n.rulePersonality]?.summary
              : undefined,
            weaponLevels: n.weaponResearch ? { ...n.weaponResearch.levels } : { sword: 0, spear: 0, bow: 0 },
            era: this.getNationEra(n.id),
            eraName: getEraDef(this.getNationEra(n.id)).name,
            civScore: (() => {
              const eraPts = this.getNationEra(n.id) * 180;
              const bldCount = this.buildings.filter((b) => b.nationId === n.id && b.completed).length;
              const resSum = Math.floor(res.food + res.wood + res.stone + res.gold);
              return Math.round(eraPts + territoryTiles * 0.4 + nPop * 18 + nSol * 28 + bldCount * 22 + resSum * 0.08);
            })(),
            militaryPower: (() => {
              const wLv = n.weaponResearch ? (n.weaponResearch.levels.sword + n.weaponResearch.levels.bow) : 0;
              return Math.round(nSol * (24 + wLv * 8 + this.getNationEra(n.id) * 10));
            })(),
            economyScore: (() => {
              const prodBlds = this.buildings.filter(
                (b) => b.nationId === n.id && b.completed && (b.type === 'farm' || b.type === 'lumber' || b.type === 'quarry' || b.type === 'fishery')
              ).length;
              return Math.round(nPop * 14 + prodBlds * 35 + Math.floor(res.food + res.wood + res.stone + res.gold) * 0.12);
            })(),
            eraPolicyCount: Object.keys(this.eraPolicies[n.id] ?? n.eraPolicies ?? {}).length,
          };
        });
      })(),
      nations: this.nations.slice(),
      wars: this.wars.map((w) => ({ ...w })),
      truces: this.truces.filter((t) => t.untilHours > this.totalGameHours).map((t) => ({ ...t })),
      peaceProposals: this.peaceProposals.map((p) => ({ ...p, terms: { ...p.terms } })),
      squads: this.squads.map((s) => ({ ...s, memberIds: [...s.memberIds] })),
      chronicle: this.chronicle.slice(0, 60),
      floatingLabels: this.projectFloatingLabels(),
      statusToast: this.statusToast,
      muted: gameAudio.muted,
      inspectionOverlayVisible: this.inspectionOverlayVisible,
      showOpeningGuide: this.isNewGameGuidePending,
      rescueLogs: this.rescueLogs.slice(),
      aiCallHistory: this.aiCallHistory.slice(),
      enemyActionLogs: this.enemyActionLogs.slice(),
      lastAiCallStatus:
        this.aiCallHistory.length > 0
          ? {
              realTimestampMs: this.aiCallHistory[0].realTimestampMs,
              inGameDateText: this.aiCallHistory[0].inGameDateText,
              reason: this.aiCallHistory[0].reason,
              status: this.aiCallHistory[0].status,
              usedFallback: this.aiCallHistory[0].usedFallback,
              modelName: this.aiCallHistory[0].modelName,
              errorMessage: this.aiCallHistory[0].errorMessage,
              tokenUsage: this.aiCallHistory[0].tokenUsage,
            }
          : null,
      aiCallInFlight: this.aiCallInFlight,
      warUpdateInFlight: this.warUpdateInFlight,
      isPeaceful: this.computeIsPlayerPeaceful(),
      perf: {
        fps: this.currentFps,
        drawCalls: this.renderer?.info.render.calls ?? 0,
        triangles: this.renderer?.info.render.triangles ?? 0,
        citizenCount: this.citizens.length,
        soldierCount: this.scratchSoldiers.length,
        pathfindingCount: this.lastPathCount,
        computeMs: Number(this.lastComputeMs.toFixed(2)),
        maxComputeMs: Number(this.maxComputeMs.toFixed(2)),
        renderMs: Number(this.renderTimeMsAcc.toFixed(2)),
        uiUpdateMs: Number(this.lastUiUpdateMs.toFixed(2)),
        renderWidth: this.renderer?.domElement.width ?? 0,
        renderHeight: this.renderer?.domElement.height ?? 0,
        pixelRatio: Number((this.renderer?.getPixelRatio() ?? 1).toFixed(2)),
        devicePixelRatio: Number((typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1).toFixed(2)),
        speedMultiplier:
          this.screen === 'playing' && !this.victory && this.hasPlayerCapital()
            ? GAME_CONFIG.time.speeds[this.speedIndex] * this.numCheat('gameSpeedMult', 1, 0)
            : 0,
        substepsLastFrame: this.lastSubstepsFrame,
        substepsPerSec: Number(this.substepsPerSec.toFixed(1)),
        maxSubstepsPerFrame: this.maxSubstepsFrame,
        pathfindingMs: Number(this.lastPathMs.toFixed(2)),
        enemySearchMs: Number(this.lastEnemySearchMs.toFixed(2)),
        collisionMs: Number(this.lastCollisionMs.toFixed(2)),
        visionMs: Number(this.lastVisionMs.toFixed(2)),
        fxMs: Number(this.lastFxMs.toFixed(2)),
        breakdown: this.perfOrder.map((key): PerfCategoryStat => ({
          key,
          label: this.perfLabels[key],
          ms: Number(this.perfLastMs[key].toFixed(2)),
          callsPerSec: Number(this.perfCallsPerSec[key].toFixed(1)),
          maxMs: Number(this.perfMaxMs[key].toFixed(2)),
        })),
        debugToggles: { ...this.renderDebugOptions },
      },
    });
  }

  private afterDraw(cb: () => void): void {
    if (!this.renderer) return;
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    const sync = gl.fenceSync?.(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    if (!sync) {
      this.frameId = window.setTimeout(cb, 80);
      return;
    }
    gl.flush();
    const poll = () => {
      if (this.isDisposed) {
        gl.deleteSync(sync);
        return;
      }
      const state = gl.getSyncParameter(sync, gl.SYNC_STATUS);
      if (state === gl.UNSIGNALED) {
        this.frameId = window.setTimeout(poll, 6);
      } else {
        gl.deleteSync(sync);
        this.frameId = window.setTimeout(cb, 80);
      }
    };
    this.frameId = window.setTimeout(poll, 6);
  }

  private isWorldPosOffscreen(wx: number, wz: number): boolean {
    const maxHalfSpan = Math.max(14, this.frustumSize * 0.85);
    return Math.hypot(wx - this.camTarget.x, wz - this.camTarget.z) > maxHalfSpan;
  }

  private computeAmbientSpatialTargets(): { birds: number; river: number; waves: number } {
    if (!this.map) return { birds: 0, river: 0, waves: 0 };
    // 大きく縮小した時は消す（frustumSize >= 76 で0、20以下で最大明瞭度）
    const zoomClarity = THREE.MathUtils.clamp((76 - this.frustumSize) / (76 - 20), 0, 1);
    if (zoomClarity <= 0.01) return { birds: 0, river: 0, waves: 0 };

    const halfMap = this.map.size / 2;
    const cxTile = Math.floor(this.camTarget.x + halfMap);
    const czTile = Math.floor(this.camTarget.z + halfMap);
    const maxRadius = 15;

    let forestScore = 0;
    let riverScore = 0;
    let seaScore = 0;

    for (let dz = -maxRadius; dz <= maxRadius; dz++) {
      for (let dx = -maxRadius; dx <= maxRadius; dx++) {
        const dist = Math.hypot(dx, dz);
        if (dist > maxRadius) continue;
        const weight = Math.pow(1 - dist / maxRadius, 1.65);
        const tx = cxTile + dx;
        const tz = czTile + dz;

        if (!inBounds(tx, tz, this.map.size)) {
          seaScore += weight;
          continue;
        }
        const t = this.map.tiles[getTileIndex(tx, tz, this.map.size)];
        if (t.isRiver) {
          riverScore += weight;
        } else if (t.biome === 'water') {
          seaScore += weight;
        } else if (t.biome === 'forest') {
          forestScore += weight;
        }
      }
    }

    const normalize = (score: number, divisor: number, threshold: number): number => {
      if (score < threshold) return 0;
      return Math.min(1, ((score - threshold) / divisor) * zoomClarity);
    };

    return {
      birds: normalize(forestScore, 14, 1.2),
      river: normalize(riverScore, 7.5, 0.75),
      waves: normalize(seaScore, 18, 2.2),
    };
  }

  private computeIsPlayerPeaceful(): boolean {
    if (this.wars.some((w) => w.nationA === 0 || w.nationB === 0)) {
      return false;
    }
    const aggressiveOrders = new Set([
      'advance',
      'plunder',
      'raze',
      'battle',
      'intercept',
      'counter',
      'siege',
      'feint',
      'pursue',
    ]);
    for (const s of this.squads) {
      if (s.nationId === 0) {
        if (aggressiveOrders.has(s.order)) return false;
      } else {
        if (s.targetType === 'nation' && s.targetId === '0') return false;
        if (s.targetType === 'building' && s.targetId) {
          const b = this.buildings.find((item) => item.id === s.targetId);
          if (b && b.nationId === 0) return false;
        }
      }
    }
    for (const c of this.citizens) {
      if (!c.combatTargetId) continue;
      if (c.nationId === 0) return false;
      const target = this.citizens.find((other) => other.id === c.combatTargetId);
      if (target && target.nationId === 0) return false;
    }
    return true;
  }

  public getRenderDebugOptions(): RenderDebugOptions {
    return { ...this.renderDebugOptions };
  }

  public setRenderDebugOption<K extends keyof RenderDebugOptions>(
    key: K,
    value: RenderDebugOptions[K]
  ): void {
    this.renderDebugOptions[key] = value;
    if (key === 'shadows') {
      const enabled = !this.isSoftwareGl && Boolean(value);
      if (this.renderer) {
        this.renderer.shadowMap.enabled = enabled;
        this.renderer.shadowMap.needsUpdate = true;
      }
      this.sunLight.castShadow = enabled;
    } else if (key === 'lowRes') {
      const dpr = typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1;
      const nextRatio = value ? 1 : this.isSoftwareGl ? 1 : Math.min(dpr, 1.5);
      if (this.renderer) {
        this.renderer.setPixelRatio(nextRatio);
        const w = this.container.clientWidth || (typeof window !== 'undefined' ? window.innerWidth : 1280);
        const h = this.container.clientHeight || (typeof window !== 'undefined' ? window.innerHeight : 720);
        this.renderer.setSize(w, h);
      }
    } else if (key === 'waterFx') {
      this.terrainVisuals?.setWaterFxVisible(Boolean(value));
    } else if (key === 'terrain') {
      this.terrainVisuals?.setTerrainVisible(Boolean(value));
    }
    this.snapshotDirty = true;
    this.emitSnapshot(true);
  }

  private loop = (): void => {
    if (this.isDisposed) return;
    const now = performance.now();
    const dtReal = Math.min(GAME_CONFIG.simulation.maxFrameDtSec, Math.max(0.001, (now - this.lastTimeMs) / 1000));
    this.lastTimeMs = now;
    this.elapsedSec += dtReal;

    const tCompute0 = performance.now();
    this.pathCallsThisFrame = 0;
    this.pathMsThisFrame = 0;
    this.simulate(dtReal);
    this.updateCameraTransform(dtReal);
    this.updateLighting();
    this.lastComputeMs = performance.now() - tCompute0;

    this.ambientSampleTimer += dtReal;
    if (this.ambientSampleTimer >= 0.1) {
      this.ambientSampleTimer = 0;
      this.cachedAmbientSpatial = this.computeAmbientSpatialTargets();
    }
    const minF = GAME_CONFIG.camera.minFrustumSize;
    const maxF = GAME_CONFIG.camera.maxFrustumSize;
    const rawHeightT = THREE.MathUtils.clamp((this.frustumSize - minF) / Math.max(1, maxF - minF), 0, 1);
    // 限界まで拡大(rawHeightT<=0.025)で完全無音(0)、上空ほど強く風が鳴る
    const windHeightFactor = rawHeightT <= 0.025 ? 0 : Math.pow((rawHeightT - 0.025) / 0.975, 1.1);
    gameAudio.updateFrame(dtReal, {
      birds: this.cachedAmbientSpatial.birds,
      river: this.cachedAmbientSpatial.river,
      waves: this.cachedAmbientSpatial.waves,
      windHeightFactor,
      isPlaying: this.screen === 'playing',
    });

    if (this.inspectionOverlayVisible) {
      this.inspectionRebuildTimer += dtReal;
      if (this.inspectionRebuildTimer >= 0.25) {
        this.inspectionRebuildTimer = 0;
        this.measurePerf('inspection', () => {
          this.rebuildInspectionOverlay();
        });
      }
    }

    const tRender0 = performance.now();
    // ver.0.32：広域ズームアウト時は選択中・出陣兵以外の非戦闘住民を一時非表示にして描画負荷を半減（ロジックへ影響なし）
    let lodHidden: CitizenActor[] | null = null;
    if (this.frustumSize > 118) {
      lodHidden = [];
      for (let i = 0; i < this.citizens.length; i++) {
        const c = this.citizens[i];
        if (!c.rig.root.visible) continue;
        if (c.id === this.selectedCitizenId || c.job === 'soldier') continue;
        c.rig.root.visible = false;
        lodHidden.push(c);
      }
    }
    if (this.renderer) this.renderer.render(this.scene, this.camera);
    if (lodHidden) {
      for (let i = 0; i < lodHidden.length; i++) {
        lodHidden[i].rig.root.visible = true;
      }
    }
    this.renderTimeMsAcc = performance.now() - tRender0;

    const fps = Math.round(1 / dtReal);
    this.currentFps = Math.round(this.currentFps * 0.8 + fps * 0.2);

    // 毎フレームの計測値を退避してからリセット（emitSnapshot前に0にならないように）
    const pfStats = consumePathfindingStats();
    this.lastPathMs = pfStats.ms;
    this.lastPathCount = pfStats.count;
    this.recordPerfSample('pathfinding', pfStats.ms, pfStats.count);
    this.recordPerfSample('enemySearch', this.enemySearchMsAcc, this.enemySearchMsAcc > 0 ? 1 : 0);
    this.recordPerfSample('collision', this.collisionMsAcc, this.collisionMsAcc > 0 ? 1 : 0);
    this.recordPerfSample('fx', this.fxMsAcc, this.fxMsAcc > 0 ? 1 : 0);
    if (this.lastComputeMs > this.maxComputeMs) {
      this.maxComputeMs = this.lastComputeMs;
    }
    for (const k of this.perfOrder) {
      this.perfLastMs[k] = this.perfFrameMs[k];
      this.perfFrameMs[k] = 0;
    }
    const winElapsed = now - this.perfWindowStartMs;
    if (winElapsed >= 1000) {
      const sec = winElapsed / 1000;
      this.substepsPerSec = this.substepsWindowCount / sec;
      this.substepsWindowCount = 0;
      for (const k of this.perfOrder) {
        this.perfCallsPerSec[k] = this.perfWindowCalls[k] / sec;
        this.perfWindowCalls[k] = 0;
      }
      this.perfWindowStartMs = now;
    }
    this.lastVisionMs = this.visionTimeMsAcc;
    this.lastEnemySearchMs = this.enemySearchMsAcc;
    this.lastCollisionMs = this.collisionMsAcc;
    this.lastFxMs = this.fxMsAcc;
    this.visionTimeMsAcc = 0;
    this.enemySearchMsAcc = 0;
    this.collisionMsAcc = 0;
    this.fxMsAcc = 0;

    const tUi0 = performance.now();
    // カメラ更新・シミュレーション進行・状態変更時のみラベル位置を再投影
    if (this.onLabelsFrame && this.screen === 'playing') {
      const camChanged =
        Math.abs(this.camTarget.x - this.lastLabelCamX) > 1e-4 ||
        Math.abs(this.camTarget.z - this.lastLabelCamZ) > 1e-4 ||
        Math.abs(this.azimuth - this.lastLabelAzimuth) > 1e-4 ||
        Math.abs(this.frustumSize - this.lastLabelFrustum) > 1e-4;
      if (camChanged || this.speedIndex > 0 || this.labelsDirty) {
        this.lastLabelCamX = this.camTarget.x;
        this.lastLabelCamZ = this.camTarget.z;
        this.lastLabelAzimuth = this.azimuth;
        this.lastLabelFrustum = this.frustumSize;
        this.labelsDirty = false;
        this.onLabelsFrame(this.projectFloatingLabels());
      }
    }
    this.emitSnapshot(false);
    this.lastUiUpdateMs = performance.now() - tUi0;

    if (this.isSoftwareGl) {
      this.afterDraw(this.loop);
    } else {
      this.frameId = requestAnimationFrame(this.loop);
    }
  };

  private rebuildSoldierGrid(soldiers: CitizenActor[]): void {
    const grid = this.soldierGrid;
    const pool = this.soldierGridPool;
    grid.forEach((arr) => {
      arr.length = 0;
      pool.push(arr);
    });
    grid.clear();
    const cellSz = this.SOLDIER_GRID_CELL;
    for (let i = 0; i < soldiers.length; i++) {
      const s = soldiers[i];
      if (!s.rig.root.visible) continue;
      const gx = Math.floor(s.rig.root.position.x / cellSz);
      const gz = Math.floor(s.rig.root.position.z / cellSz);
      const key = ((gx + 256) << 10) | (gz + 256);
      let bucket = grid.get(key);
      if (!bucket) {
        bucket = pool.pop() ?? [];
        grid.set(key, bucket);
      }
      bucket.push(s);
    }
  }

  public setAutosaveIntervalHours(hours: number): void {
    this.autosaveIntervalHours = Math.max(1, hours);
    this.lastAutosaveGameHours = this.totalGameHours;
  }

  private triggerAutoSave(): void {
    if (this.screen !== 'playing' || !this.map) return;
    this.autosaving = true;
    this.emitSnapshot(true);
    let data: SavedGameData | null;
    try {
      data = this.exportSaveData();
    } catch {
      this.autosaving = false;
      this.showToast('自動保存に失敗しました。', 'error');
      this.emitSnapshot(true);
      return;
    }
    if (!data) {
      this.autosaving = false;
      this.showToast('自動保存に失敗しました。', 'error');
      this.emitSnapshot(true);
      return;
    }
    void saveAutoSave(data)
      .catch(() => {
        this.showToast('自動保存に失敗しました。前回の保存は保持されます。', 'error');
      })
      .finally(() => {
        this.autosaving = false;
        this.snapshotDirty = true;
      });
  }

  // === 仕様書15：製作者チート公開API ===

  public setCheatActive(active: boolean): void {
    this.cheatActive = active;
    if (!active) {
      this.cheatTool = 'none';
    }
    this.snapshotDirty = true;
    this.emitSnapshot(true);
  }

  public getCheatState(): CheatStateSnapshot {
    return {
      enabled: this.cheatActive,
      values: {
        all: { ...this.cheatValues.all },
        self: { ...this.cheatValues.self },
        other: { ...this.cheatValues.other },
      },
      flags: { ...this.cheatFlags },
      activeTool: this.cheatTool,
      spawnNationId: this.cheatSpawnNationId,
      spawnWeapon: this.cheatSpawnWeapon,
    };
  }

  public updateCheatValue(key: CheatNumericKey, value: number, scope: CheatScope): void {
    this.cheatValues[scope][key] = value;
    this.snapshotDirty = true;
    this.emitSnapshot(true);
  }

  public resetCheatValue(key: CheatNumericKey, scope: CheatScope): void {
    delete this.cheatValues[scope][key];
    this.snapshotDirty = true;
    this.emitSnapshot(true);
  }

  public resetAllCheats(): void {
    this.cheatValues = createEmptyCheatValues();
    this.cheatFlags = { ...DEFAULT_CHEAT_FLAGS };
    this.cheatTool = 'none';
    this.snapshotDirty = true;
    this.emitSnapshot(true);
  }

  public updateCheatFlag<K extends keyof CheatFlags>(key: K, value: CheatFlags[K]): void {
    this.cheatFlags[key] = value;
    this.snapshotDirty = true;
    this.emitSnapshot(true);
  }

  public setCheatTool(tool: CheatToolKind): void {
    this.cheatTool = tool;
    if (tool !== 'none') {
      this.activeBuildType = null;
      this.invasionPlanningMode = false;
    }
    this.snapshotDirty = true;
    this.emitSnapshot(true);
  }

  public setCheatSpawnConfig(nationId: number, weapon: WeaponType): void {
    this.cheatSpawnNationId = nationId;
    this.cheatSpawnWeapon = weapon;
  }

  public exportCheatJson(): string {
    return exportCheatConfigJson(this.getCheatState());
  }

  public importCheatJson(raw: string): boolean {
    const parsed = parseCheatConfigJson(raw);
    if (!parsed) return false;
    this.cheatValues = parsed.values;
    this.cheatFlags = parsed.flags;
    this.snapshotDirty = true;
    this.emitSnapshot(true);
    return true;
  }

  public stepGameTime(hours: number): void {
    if (this.screen !== 'playing' || !this.hasPlayerCapital()) return;
    const stepH = Math.max(0.05, Math.min(24, hours));
    const substeps = Math.max(1, Math.ceil(stepH * 4));
    const dtH = stepH / substeps;
    const dtS = dtH * this.realSecondsPerGameHour;
    for (let i = 0; i < substeps; i++) {
      this.stepSimulation(Math.min(0.1, dtS), dtH);
    }
    this.emitSnapshot(true);
  }

  public cheatSetResource(key: ResourceKey, amount: number, scope: CheatScope): void {
    const val = Math.max(0, Math.round(amount));
    if (scope === 'all' || scope === 'self') {
      this.resources[key] = val;
      this.syncNationResourceAggregate(0);
    }
    if (scope === 'all' || scope === 'other') {
      for (const n of this.nations) {
        if (n.isPlayer || n.defeated) continue;
        if (!n.resources) n.resources = { ...GAME_CONFIG.economy.initialResources };
        n.resources[key] = val;
      }
    }
    this.snapshotDirty = true;
    this.emitSnapshot(true);
  }

  public cheatDeclareWar(a: number, b: number): void {
    this.declareWar(a, b);
    this.emitSnapshot(true);
  }

  public cheatMakePeace(a: number, b: number): void {
    this.wars = this.wars.filter(
      (w) => !((w.nationA === a && w.nationB === b) || (w.nationA === b && w.nationB === a))
    );
    this.truces.push({
      nationA: a,
      nationB: b,
      untilHours: this.totalGameHours + 72,
    });
    this.invalidateAllCitizenRoutes();
    this.snapshotDirty = true;
    this.emitSnapshot(true);
  }

  // === ヘッドレス検証用ヘルパー（3日間移動検証・建物点検） ===

  public getMovementDiagnosticsSnapshot(): Array<{
    id: string;
    name: string;
    nationId: number;
    job: HumanJob;
    status: string;
    destination: string;
    x: number;
    z: number;
    tx: number;
    tz: number;
    moving: boolean;
    remainingDist: number;
    routeUnreachable: boolean;
    routeUnreachableReason: string | null;
    routeStallHours: number;
    movedLastStep: boolean;
    destinationCoords: string | null;
    nextTile: string | null;
    stopReason: string | null;
    blockedBy: string | null;
    carrierPhase: CitizenActor['carrierPhase'];
    workPhase: CitizenActor['workPhase'];
  }> {
    const half = (this.map?.size ?? 100) / 2;
    return this.citizens.map((c) => {
      const diag = this.diagnoseCitizenMovement(c);
      const x = c.rig.root.position.x;
      const z = c.rig.root.position.z;
      const activeMove =
        !c.isSleepingInside &&
        c.routeGoalValid &&
        this.simClockSec - c.activeMoveSimClock < 1e-4 &&
        Math.hypot(c.routeGoalX - x, c.routeGoalZ - z) > 0.72;
      return {
        id: c.id,
        name: c.name,
        nationId: c.nationId,
        job: c.job,
        status: c.status,
        destination: c.destination,
        x,
        z,
        tx: Math.floor(x + half),
        tz: Math.floor(z + half),
        moving: activeMove,
        remainingDist: activeMove ? this.getRemainingRouteDistance(c, c.routeGoalX, c.routeGoalZ) : 0,
        routeUnreachable: c.routeUnreachable,
        routeUnreachableReason: c.routeUnreachableReason,
        routeStallHours: c.routeStallHours,
        movedLastStep: c.movedLastStep,
        destinationCoords: diag.destinationCoords,
        nextTile: diag.nextTile,
        stopReason: diag.stopReason,
        blockedBy: diag.blockedBy,
        carrierPhase: c.carrierPhase,
        workPhase: c.workPhase,
      };
    });
  }

  public debugStartPlaying(seed: string): void {
    this.loadWorld(seed, 'playing');
  }

  public debugGetMap(): MapData | null {
    return this.map;
  }

  public debugGetBuildings(): BuildingInstance[] {
    return this.buildings;
  }

  public debugSetResources(res: Partial<Record<ResourceKey, number>>): void {
    Object.entries(res).forEach(([k, v]) => {
      if (typeof v === 'number') {
        this.resources[k as ResourceKey] = v;
      }
    });
    this.syncNationResourceAggregate(0);
  }

  public debugPlacePlayerBuilding(type: BuildingType, originX: number, originZ: number, rotation = 0): boolean {
    const prevRot = this.buildRotation;
    this.buildRotation = rotation % 4;
    const before = this.buildings.length;
    this.placeBuilding(type, originX, originZ, this.buildRotation);
    this.buildRotation = prevRot;
    return this.buildings.length > before;
  }

  public debugPlacePlayerRoad(tx: number, tz: number, type: 'road' | 'bridge'): boolean {
    if (!this.map || !inBounds(tx, tz, this.map.size)) return false;
    const t = this.map.tiles[getTileIndex(tx, tz, this.map.size)];
    if (t.buildingId !== null) return false;
    t.road = type;
    t.roadNationId = 0;
    this.terrainVisuals?.rebuildRoads();
    this.invalidateAllCitizenRoutes();
    return true;
  }

  public debugCompleteAllPlayerBuildings(): void {
    for (const b of this.buildings) {
      if (b.nationId === 0 && !b.completed) {
        b.progressHours = b.totalBuildHours;
        b.completed = true;
      }
    }
    this.syncCitizenHomesAndJobs();
    this.invalidateAllCitizenRoutes();
  }

  public debugSetPlayerJob(job: AssignableJob, count: number): void {
    const cur = this.getJobCounts().counts[job] ?? 0;
    const delta = count - cur;
    if (delta !== 0) this.adjustJobCount(job, delta);
  }

  public debugStepSimulation(dtHours: number): void {
    const dtSec = dtHours * this.realSecondsPerGameHour;
    this.stepSimulation(dtSec, dtHours);
  }

  public debugGetTotalGameHours(): number {
    return this.totalGameHours;
  }

  public dispose(): void {
    this.isDisposed = true;
    if (typeof cancelAnimationFrame !== 'undefined') cancelAnimationFrame(this.frameId);
    clearTimeout(this.frameId);

    if (this.touchManager) {
      this.touchManager.dispose();
      this.touchManager = null;
    }
    if (typeof window !== 'undefined') {
      window.removeEventListener('resize', this.boundResize);
      window.removeEventListener('keydown', this.boundKeyDown);
      window.removeEventListener('keyup', this.boundKeyUp);
      window.removeEventListener('pointermove', this.boundPointerMove);
      window.removeEventListener('pointerup', this.boundPointerUp);
    }
    const dom = this.renderer?.domElement;
    if (dom) {
      dom.removeEventListener('pointerdown', this.boundPointerDown);
      dom.removeEventListener('wheel', this.boundWheel);
      dom.removeEventListener('contextmenu', this.boundContextMenu);
    }

    this.clearWorldObjects();
    this.arrowPool.length = 0;
    this.slashPool.length = 0;
    this.soldierGrid.clear();
    this.soldierGridPool.length = 0;
    this.soldierSearchCooldownMap.clear();
    this.squadPathCache.clear();
    this.selectionRing.geometry.dispose();
    (this.selectionRing.material as THREE.Material).dispose();
    this.manualTargetRing.geometry.dispose();
    (this.manualTargetRing.material as THREE.Material).dispose();
    this.buildingSelRing.geometry.dispose();
    (this.buildingSelRing.material as THREE.Material).dispose();
    this.selectedRangeRing.geometry.dispose();
    (this.selectedRangeRing.material as THREE.Material).dispose();
    this.arrowGeo.dispose();
    this.arrowMat.dispose();
    this.slashGeo.dispose();
    this.slashMat.dispose();
    this.roadTilePreviewGeo.dispose();
    this.sharedMats.dispose();
    if (this.scene.environment) this.scene.environment.dispose();
    this.pmrem?.dispose();
    this.renderer?.dispose();
    if (dom && dom.parentElement === this.container) this.container.removeChild(dom);
  }
}

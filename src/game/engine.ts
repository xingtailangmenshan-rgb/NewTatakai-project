import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { gameAudio } from './audio';
import { computeFormationSlots } from './battleFormations';
import {
  GAME_CONFIG,
  type AssignableJob,
  type BuildingType,
  type CitizenStatus,
  type FormationType,
  type HumanJob,
  type ResourceAmount,
  type ResourceKey,
  type WeaponType,
} from './config';
import {
  buildingLocalToWorld,
  computeExteriorReachableMask,
  findNearestExteriorTile,
  getBarracksCourtyardLocalSpots,
  getBarracksOverflowWorldSpot,
  getBuildingSubcellSamples,
  getCapitalCarrierRoadTile,
  getCapitalGateExteriorSpots,
  getFarmFieldLocalSpots,
  isBuildingTileWalkable,
  isBuildingWorldPosWalkable,
  isCapitalCarrierRoadTile,
} from './buildingFootprints';
import { assignTerritories, findEnemyCapitalOrigins, generateMap, getTileIndex, inBounds } from './mapGen';
import { randomSeedString } from './noise';
import { findPathWorld, type PathNode } from './pathfinding';
import type { SavedBuilding, SavedCitizen, SavedGameData, SavedTileDelta } from './saveDb';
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
  CitizenSnapshot,
  FloatingLabel,
  GameSnapshot,
  ImmigrantQueueItem,
  InvasionTargetItem,
  MapData,
  NationState,
  PlacementValidation,
  RescueLogEntry,
  ResourceBreakdown,
  RoadBatchSummary,
  SelectedBuildingSnapshot,
  TrainingItem,
} from './types';
import {
  buildScaffolding,
  buildVoxelBuilding,
  createSharedVoxelMaterials,
  disposeGroupGeometries,
  type SharedVoxelMaterials,
} from './voxelModels';
import {
  createHumanRig,
  HEAD_MAX_YAW_RAD,
  setSharedHumanAtmosphereTint,
  type HumanMotion,
  type HumanRig,
} from './humanRig';

const _vec3A = new THREE.Vector3();
const _vec3B = new THREE.Vector3();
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
  avoidSign: number;
  // 決戦・個別AI用（仕様書7）
  battleRole: 'none' | 'attacker' | 'defender';
  combatTargetId: string | null;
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

  private renderer: THREE.WebGLRenderer;
  private isSoftwareGl: boolean;
  private scene: THREE.Scene;
  private camera: THREE.OrthographicCamera;
  private pmrem: THREE.PMREMGenerator;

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

  private terrainVisuals: TerrainVisuals | null = null;
  private buildingMeshes = new Map<string, THREE.Group>();
  private buildingByIdMap = new Map<string, BuildingInstance>();
  private popAnimations = new Map<string, number>();
  private citizens: CitizenActor[] = [];
  private rescueLogs: RescueLogEntry[] = [];
  private rescueLogSeq = 1;
  private periodicRescueTimerHours = 0;
  private aiCallHistory: AiCallHistoryEntry[] = [];
  private aiCallSeq = 1;
  private lastAiPlanDay = -99;
  private aiCallInFlight = false;
  private lastAiPlayerSoldiersSnapshot = 0;
  private recentWorldEvents: string[] = [];
  private projectiles: ProjectileFx[] = [];
  private slashes: SlashFx[] = [];
  private citizenSeq = 1;
  private selectedCitizenId: string | null = null;
  private selectedBuildingId: string | null = null;
  private selectionRing: THREE.Mesh;
  private buildingSelRing: THREE.LineLoop;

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

  // 建設モード
  private activeBuildType: BuildingType | null = null;
  private buildRotation = 0; // 0, 1, 2, 3 (×90°)
  private hoverPlacement: PlacementValidation | null = null;
  private lockedPlacement: PlacementValidation | null = null;

  // 侵略・決戦モード（仕様書7）
  private invasionPlanningMode = false;
  private invasionActive = false;
  private invasionTargetIds: string[] = [];
  private invasionDeployCount = 1;
  private attackFormation: FormationType = 'line';
  private defenseFormation: FormationType = 'line';
  private activeBattle: ActiveBattleState | null = null;

  private lastSeason = '春';
  private statusToast: { message: string; kind: 'info' | 'success' | 'error'; id: number } | null = null;
  private toastTimer = 0;
  private toastSeq = 1;

  private frameId = 0;
  private isDisposed = false;
  private lastTimeMs = performance.now();
  private elapsedSec = 0;
  private lastSnapshotEmit = 0;
  private snapshotDirty = true;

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
    onLabelsFrame?: (labels: FloatingLabel[]) => void
  ) {
    this.container = container;
    this.onSnapshot = onSnapshot;
    this.onLabelsFrame = onLabelsFrame;

    this.isSoftwareGl = (() => {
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

    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.06;
    this.renderer.setPixelRatio(this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 1.5));
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.setSize(
      container.clientWidth || window.innerWidth,
      container.clientHeight || window.innerHeight
    );
    container.appendChild(this.renderer.domElement);

    this.renderer.domElement.addEventListener('webglcontextlost', (e) => e.preventDefault());

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0xcbdce6);
    this.scene.fog = new THREE.FogExp2(0xcbdce6, 0.0052);

    this.pmrem = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = this.pmrem.fromScene(new RoomEnvironment(), 0.04).texture;

    const aspect =
      (container.clientWidth || window.innerWidth) /
      (container.clientHeight || window.innerHeight);
    this.camera = new THREE.OrthographicCamera(
      (-this.frustumSize * aspect) / 2,
      (this.frustumSize * aspect) / 2,
      this.frustumSize / 2,
      -this.frustumSize / 2,
      1,
      450
    );

    this.hemiLight = new THREE.HemisphereLight(0xd7ecff, 0x6f684e, 0.72);
    this.scene.add(this.hemiLight);

    this.sunLight = new THREE.DirectionalLight(0xfff1d4, 1.85);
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

    this.rimLight = new THREE.DirectionalLight(0xaecff2, 0.45);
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

    this.slashGeo.rotateX(-Math.PI / 2);

    this.scene.add(this.worldGroup);
    this.worldGroup.add(this.buildingGroup);
    this.worldGroup.add(this.actorGroup);
    this.worldGroup.add(this.fxGroup);
    this.worldGroup.add(this.previewGroup);
    this.worldGroup.add(this.roadPreviewGroup);
    this.inspectionGroup.visible = false;
    this.worldGroup.add(this.inspectionGroup);

    this.loadWorld(randomSeedString(), 'title');

    if (!this.isSoftwareGl) {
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
        if (this.screen !== 'playing') return;
        this.handlePrimaryTap(clientX, clientY);
      },
      onPan: (dx, dy) => {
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
        this.frustumDesired = THREE.MathUtils.clamp(
          this.frustumDesired * factor,
          GAME_CONFIG.camera.minFrustumSize,
          GAME_CONFIG.camera.maxFrustumSize
        );
      },
      onRotate: (dTheta) => {
        this.azimuthDesired += dTheta;
      },
    });

    this.updateCameraTransform(1);
    this.emitSnapshot(true);

    this.lastTimeMs = performance.now();
    this.loop();
  }

  // === 外部UI API ===

  public startNewGame(customSeed?: string): void {
    gameAudio.playClick();
    const seed =
      customSeed && customSeed.trim().length > 0 ? customSeed.trim() : randomSeedString();
    this.loadWorld(seed, 'playing');
    // 仕様書5：新しいゲームは常に同じ初期角度
    this.azimuth = GAME_CONFIG.camera.initialAzimuth;
    this.azimuthDesired = GAME_CONFIG.camera.initialAzimuth;
    this.frustumSize = GAME_CONFIG.camera.initialFrustumSize;
    this.frustumDesired = GAME_CONFIG.camera.initialFrustumSize;
    this.updateCameraTransform(1);
    this.showToast(`世界を生成しました（シード：${seed}）。まずは「建築」から宮廷を置いてください。`, 'info');
    this.emitSnapshot(true);
  }

  public returnToTitle(): void {
    gameAudio.playClick();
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
    this.clearPreview();
    this.inspectionOverlayVisible = false;
    this.inspectionGroup.visible = false;
    this.clearInspectionOverlay();
    this.terrainVisuals?.setGridVisible(false);
    this.screen = 'title';
    this.speedIndex = 0;
    this.azimuth = GAME_CONFIG.camera.initialAzimuth;
    this.azimuthDesired = GAME_CONFIG.camera.initialAzimuth;
    this.frustumDesired = GAME_CONFIG.camera.titleFrustumSize;
    this.frustumSize = GAME_CONFIG.camera.titleFrustumSize;
    this.emitSnapshot(true);
  }

  public toggleInspectionOverlay(): void {
    if (this.screen !== 'playing') return;
    this.inspectionOverlayVisible = !this.inspectionOverlayVisible;
    this.inspectionGroup.visible = this.inspectionOverlayVisible;
    if (this.inspectionOverlayVisible) {
      this.inspectionRebuildTimer = 0;
      this.rebuildInspectionOverlay();
      this.showToast('調査表示をオンにしました（赤=進入不可 / 水=荷運び道 / 緑=作業地点 / 黄=経路）。', 'info');
    } else {
      this.clearInspectionOverlay();
    }
    gameAudio.playClick();
    this.emitSnapshot(true);
  }

  public setSpeedIndex(idx: number): void {
    if (this.screen !== 'playing' || this.victory) return;
    const clamped = Math.max(0, Math.min(GAME_CONFIG.time.speeds.length - 1, idx));
    if (clamped > 0 && !this.hasPlayerCapital()) {
      this.showToast('宮廷を置くまで時間は進められません。', 'info');
      gameAudio.playError();
      return;
    }
    this.speedIndex = clamped;
    if (clamped > 0) this.lastNonZeroSpeedIndex = clamped;
    gameAudio.playClick();
    this.emitSnapshot(true);
  }

  public togglePause(): void {
    if (this.screen !== 'playing' || this.victory) return;
    if (!this.hasPlayerCapital()) {
      this.showToast('宮廷を置くまで時間は停止しています。', 'info');
      return;
    }
    if (this.speedIndex === 0) {
      this.speedIndex = this.lastNonZeroSpeedIndex || 1;
    } else {
      this.lastNonZeroSpeedIndex = this.speedIndex;
      this.speedIndex = 0;
    }
    gameAudio.playClick();
    this.emitSnapshot(true);
  }

  public selectBuildType(type: BuildingType | null): void {
    if (this.screen !== 'playing' || this.victory) return;
    if (type === null) {
      this.activeBuildType = null;
      this.buildRotation = 0;
      this.lockedPlacement = null;
      this.hoverPlacement = null;
      this.isRoadDragging = false;
      this.clearRoadBatch();
      this.clearPreview();
      this.terrainVisuals?.setGridVisible(false);
      this.emitSnapshot(true);
      return;
    }
    const cfg = GAME_CONFIG.buildings[type];
    if (cfg.unique && this.hasPlayerCapital()) return;
    if (cfg.requiresCapital && !this.hasPlayerCapital()) {
      this.showToast('先に首都（宮廷）を建設してください。', 'error');
      gameAudio.playError();
      return;
    }
    gameAudio.playClick();
    this.invasionPlanningMode = false;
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
    gameAudio.playClick();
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
      gameAudio.playError();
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

    const sz = GAME_CONFIG.buildings[this.activeBuildType].size;
    const nx = THREE.MathUtils.clamp(this.lockedPlacement.originX + stepX, 0, this.map.size - sz);
    const nz = THREE.MathUtils.clamp(this.lockedPlacement.originZ + stepZ, 0, this.map.size - sz);
    if (nx === this.lockedPlacement.originX && nz === this.lockedPlacement.originZ) return;

    const val = this.validatePlacement(this.activeBuildType, nx, nz);
    this.lockedPlacement = val;
    this.hoverPlacement = val;
    this.updatePreviewVisual(val);
    gameAudio.playClick();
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
        // 仕様書7：最大兵力は雑兵と兵士の合計に適用
        if (job === 'soldier') {
          const totalMil = this.getPlayerRecruitCount() + this.getPlayerSoldiersCount();
          if (totalMil >= this.getMaxSoldiers()) {
            this.showToast('最大兵力に達しています（雑兵＋兵士）。兵舎を増設してください。', 'error');
            gameAudio.playError();
            return;
          }
        }
        this.applyJobProfile(c, targetJob);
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
        gameAudio.playError();
        return;
      }
    } else {
      let remaining = -delta;
      for (let i = playerCivs.length - 1; i >= 0 && remaining > 0; i--) {
        const c = playerCivs[i];
        if (c.job === targetJob) {
          this.applyJobProfile(c, 'unemployed');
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
    gameAudio.playClick();
    this.emitSnapshot(true);
  }

  /** 仕様書7：宮廷から「移住者を招く」（食糧30・1時間で1人・空き住居必須） */
  public inviteImmigrant(): void {
    if (this.screen !== 'playing' || this.victory || this.defeat) return;
    const capBld = this.buildings.find((b) => b.nationId === 0 && b.type === 'capital' && b.completed);
    if (!capBld) {
      this.showToast('完成した宮廷が必要です。', 'error');
      gameAudio.playError();
      return;
    }
    const pop = this.getPlayerPopulationCount();
    const housingCap = this.getHousingCap();
    if (pop + this.immigrantQueue.length >= housingCap) {
      this.showToast('居住可能人口に空きがありません。民家を建ててください。', 'error');
      gameAudio.playError();
      return;
    }
    const cost = GAME_CONFIG.economy.immigrantFoodCost;
    if (this.resources.food < cost) {
      this.showToast(`食糧が足りません（必要：${cost}）。`, 'error');
      gameAudio.playError();
      return;
    }
    this.resources.food -= cost;
    this.immigrantQueue.push({
      id: `im_${this.trainingSeq++}`,
      remainingHours: GAME_CONFIG.economy.immigrantHours,
      totalHours: GAME_CONFIG.economy.immigrantHours,
    });
    gameAudio.playPlace();
    this.showToast('移住者を招きました（1時間後に到着）。', 'info');
    this.emitSnapshot(true);
  }

  /** 兵舎から武器を指定して「雑兵」を訓練し「兵士」にする（仕様書7：雑兵0人は訓練不可・人口追加消費なし） */
  public queueSoldierTraining(weapon: WeaponType = 'spear', buildingId?: string): void {
    if (this.screen !== 'playing' || this.victory || this.defeat) return;
    const barrack =
      (buildingId
        ? this.buildings.find(
            (b) => b.id === buildingId && b.nationId === 0 && b.type === 'barracks' && b.completed
          )
        : null) ??
      this.buildings.find((b) => b.nationId === 0 && b.type === 'barracks' && b.completed);

    if (!barrack) {
      this.showToast('完成した兵舎が必要です。', 'error');
      gameAudio.playError();
      return;
    }
    const foodCost = GAME_CONFIG.military.foodCost;
    if (this.resources.food < foodCost) {
      this.showToast(`食糧が足りません（必要：${foodCost}）。`, 'error');
      gameAudio.playError();
      return;
    }
    const recruitCount = this.getPlayerRecruitCount();
    if (recruitCount <= this.trainingQueue.length) {
      this.showToast('訓練できる雑兵がいません。職業から「兵士」に割り振ってください。', 'error');
      gameAudio.playError();
      return;
    }

    this.resources.food -= foodCost;
    this.trainingQueue.push({
      id: `tr_${this.trainingSeq++}`,
      weapon,
      buildingId: barrack.id,
      remainingHours: GAME_CONFIG.military.trainHours,
      totalHours: GAME_CONFIG.military.trainHours,
    });
    gameAudio.playPlace();
    this.showToast(`${GAME_CONFIG.weapons[weapon].name}兵1名の訓練を開始しました。`, 'info');
    this.emitSnapshot(true);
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
      gameAudio.playError();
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
    gameAudio.playComplete(false);
    this.showToast(`兵士${soldiers.length}名を召集しました（30分間整列）。`, 'success');
    this.emitSnapshot(true);
  }

  // === 侵略コントロール API ===

  public setInvasionPlanningMode(enabled: boolean): void {
    if (this.screen !== 'playing' || this.victory) return;
    this.invasionPlanningMode = enabled;
    if (enabled) {
      if (this.activeBuildType) this.selectBuildType(null);
      this.selectedCitizenId = null;
      this.selectedBuildingId = null;
      this.showToast('敵の建物をクリックして侵略対象に追加してください。', 'info');
    }
    gameAudio.playClick();
    this.emitSnapshot(true);
  }

  public toggleInvasionTarget(buildingId: string): void {
    const b = this.buildings.find((x) => x.id === buildingId);
    if (!b || b.nationId === 0) return;
    const idx = this.invasionTargetIds.indexOf(buildingId);
    if (idx >= 0) this.invasionTargetIds.splice(idx, 1);
    else this.invasionTargetIds.push(buildingId);
    gameAudio.playClick();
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
    gameAudio.playClick();
    this.emitSnapshot(true);
  }

  public clearInvasionTargets(): void {
    this.invasionTargetIds = [];
    gameAudio.playClick();
    this.emitSnapshot(true);
  }

  public setInvasionDeployCount(count: number): void {
    const avail = this.getAvailablePlayerSoldiersCount();
    this.invasionDeployCount = Math.max(1, Math.min(Math.max(1, avail), count));
    this.emitSnapshot(true);
  }

  public setAttackFormation(formation: FormationType): void {
    this.attackFormation = formation;
    gameAudio.playClick();
    this.emitSnapshot(true);
  }

  public setDefenseFormation(formation: FormationType): void {
    this.defenseFormation = formation;
    if (this.activeBattle && this.activeBattle.defenderNationId === 0 && this.activeBattle.phase === 'forming') {
      this.activeBattle.defenderFormation = formation;
      this.recomputeBattleSlots(this.activeBattle);
    }
    gameAudio.playClick();
    this.emitSnapshot(true);
  }

  public chargeBattle(): void {
    if (!this.activeBattle || this.activeBattle.phase !== 'forming') return;
    if (this.activeBattle.attackerNationId !== 0 && this.activeBattle.defenderNationId !== 0) return;
    this.activeBattle.phase = 'engaging';
    gameAudio.playComplete(true);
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
      gameAudio.playError();
      return;
    }
    // 仕様書7：出陣できるのは訓練を終えた「兵士」だけ（雑兵は不可）
    const idleSoldiers = this.citizens.filter(
      (c) => c.nationId === 0 && c.job === 'soldier' && !c.isDeployed
    );
    if (idleSoldiers.length === 0) {
      this.showToast('出陣できる訓練済みの兵士がいません。', 'error');
      gameAudio.playError();
      return;
    }
    const firstTgt = this.buildings.find((b) => b.id === this.invasionTargetIds[0]);
    if (firstTgt) {
      const targetSpot =
        firstTgt.type === 'capital'
          ? getCapitalGateExteriorSpots(firstTgt, this.map.size)[0]
          : this.getBuildingDoorWorld(firstTgt);
      const testPath = findPathWorld(
        this.map,
        idleSoldiers[0].rig.root.position.x,
        idleSoldiers[0].rig.root.position.z,
        targetSpot.wx,
        targetSpot.wz,
        {
          canEnterBuildingTile: this.canEnterBuildingTile,
          allowBuildingIds: new Set([firstTgt.id]),
          isTileBlocked: this.isBlockedFromCapitalCarrierRoad,
        }
      );
      if (!testPath.reachable) {
        this.showToast(testPath.reason ?? '目標地点へ到達できません。橋を架けてください。', 'error');
        gameAudio.playError();
        return;
      }
    }

    const sendCount = Math.min(idleSoldiers.length, Math.max(1, this.invasionDeployCount));
    for (let i = 0; i < sendCount; i++) {
      const s = idleSoldiers[i];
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
    gameAudio.playComplete(true);
    if (firstTgt) {
      const targetNation = this.nations.find((n) => n.id === firstTgt.nationId);
      const started = this.tryStartPitchedBattle(0, firstTgt.nationId, firstTgt, this.attackFormation);
      if (!started) {
        this.showToast(`兵士${sendCount}名が出陣しました！（守備兵なし・直接進軍）`, 'success');
      }
      this.notifyAiWorldEvent(
        '開戦・侵攻',
        `自国が${targetNation?.name ?? '敵国'}へ兵士${sendCount}名で侵攻を開始`
      );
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
    gameAudio.playClick();
    this.showToast('全軍に撤退を命じました。', 'info');
    this.emitSnapshot(true);
  }

  public toggleMute(): void {
    gameAudio.muted = !gameAudio.muted;
    this.emitSnapshot(true);
  }

  public clearSelectedCitizen(): void {
    if (this.selectedCitizenId !== null) {
      this.selectedCitizenId = null;
      this.selectionRing.visible = false;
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
    gameAudio.playClick();
    this.emitSnapshot(true);
  }

  public resetCameraView(): void {
    this.azimuthDesired = GAME_CONFIG.camera.initialAzimuth;
    this.frustumDesired =
      this.screen === 'title' ? GAME_CONFIG.camera.titleFrustumSize : GAME_CONFIG.camera.initialFrustumSize;
    if (this.hasPlayerCapital()) this.focusPlayerCapital();
    else gameAudio.playClick();
  }

  public focusPlayerCapital(): void {
    const cap = this.buildings.find((b) => b.nationId === 0 && b.type === 'capital');
    if (!cap || !this.map) return;
    const half = this.map.size / 2;
    this.camTargetDesired.x = cap.originX + cap.size / 2 - half;
    this.camTargetDesired.z = cap.originZ + cap.size / 2 - half;
    gameAudio.playClick();
  }

  public focusWorldPos(wx: number, wz: number): void {
    this.camTargetDesired.x = wx;
    this.camTargetDesired.z = wz;
    gameAudio.playClick();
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
      attackFormation: this.attackFormation,
      defenseFormation: this.defenseFormation,
      buildingSeq: this.buildingSeq,
      trainingSeq: this.trainingSeq,
      citizenSeq: this.citizenSeq,
      nations: this.nations.map((n) => ({
        ...n,
        aiActionQueue: n.aiActionQueue ? [...n.aiActionQueue] : undefined,
      })),
      buildings,
      citizens,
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

    const map = generateMap(data.seed);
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
    }

    this.map = map;
    this.nations = data.nations.map((n) => ({
      ...n,
      aiActionQueue: Array.isArray(n.aiActionQueue)
        ? [...n.aiActionQueue]
        : n.aiPlannedAction
          ? [n.aiPlannedAction]
          : undefined,
    }));
    this.buildings = [];
    this.trainingQueue = data.trainingQueue.map((t) => ({ ...t }));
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
    this.activeBattle = null;
    this.activeBuildType = null;
    this.buildRotation = 0;
    this.lockedPlacement = null;
    this.hoverPlacement = null;
    this.clearRoadBatch();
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
    this.lastSeason = this.getSeasonName();

    const maxAniso = this.renderer.capabilities.getMaxAnisotropy();
    this.terrainVisuals = createTerrainVisuals(map, maxAniso, this.lastSeason);
    this.worldGroup.add(this.terrainVisuals.root);
    if (data.decorItems.length > 0) {
      this.terrainVisuals.restoreDecorState(data.decorItems);
    }
    this.terrainVisuals.rebuildRoads();
    this.terrainVisuals.rebuildBorders();

    // 建物を回転込みで復元
    const halfMap = map.size / 2;
    for (const sb of data.buildings) {
      const palette = GAME_CONFIG.nations[sb.nationId] ?? GAME_CONFIG.nations[0];
      const wx = sb.originX + sb.size / 2 - halfMap;
      const wz = sb.originZ + sb.size / 2 - halfMap;
      const inst: BuildingInstance = {
        ...sb,
        rotation: sb.rotation ?? 0,
        regrowthTimerHours: sb.regrowthTimerHours ?? 0,
      };
      if (inst.completed) {
        const built = buildVoxelBuilding(
          inst.type,
          this.sharedMats,
          palette.bannerHex,
          palette.roofAccentHex
        );
        built.group.position.set(wx, inst.baseHeight, wz);
        built.group.rotation.y = (inst.rotation * Math.PI) / 2;
        this.tagBuildingMeshes(built.group, inst.id);
        inst.soldierSpots = built.soldierSpots;
        this.buildingGroup.add(built.group);
        this.buildingMeshes.set(inst.id, built.group);
      } else {
        const scaffold = buildScaffolding(inst.size, this.sharedMats);
        scaffold.position.set(wx, inst.baseHeight, wz);
        scaffold.rotation.y = (inst.rotation * Math.PI) / 2;
        this.tagBuildingMeshes(scaffold, inst.id);
        this.buildingGroup.add(scaffold);
        this.buildingMeshes.set(inst.id, scaffold);
      }
      this.buildings.push(inst);
      this.buildingByIdMap.set(inst.id, inst);
    }

    // 住民・兵士を重複排除して完全復元（仕様書7：表示される人数と人口を常に一致）
    const seenCitizenIds = new Set<string>();
    for (const sc of data.citizens) {
      if (seenCitizenIds.has(sc.id)) continue;
      seenCitizenIds.add(sc.id);
      const palette = GAME_CONFIG.nations[sc.nationId] ?? GAME_CONFIG.nations[0];
      const rig = createHumanRig(sc.job, palette.bannerHex, sc.weaponType);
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
        homeBuildingId: sc.homeBuildingId,
        workBuildingId: sc.workBuildingId,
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
        avoidSign: sc.slotIndex % 2 === 0 ? 1 : -1,
        battleRole: 'none',
        combatTargetId: null,
      };
      this.citizens.push(actor);
    }

    // ロード直後にも入れない場所・閉じ込められた人を外へ自動転送
    this.rescueTrappedCitizens();

    // 視点（角度・拡大率・位置）を完全復元
    this.camTarget.set(data.camera.targetX, data.camera.targetY, data.camera.targetZ);
    this.camTargetDesired.copy(this.camTarget);
    this.azimuth = data.camera.azimuth;
    this.azimuthDesired = data.camera.azimuth;
    this.frustumSize = data.camera.frustumSize;
    this.frustumDesired = data.camera.frustumSize;
    this.updateCameraTransform(1);
    this.updateLighting();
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
    this.buildingSeq = 1;
    this.trainingSeq = 1;
    this.citizenSeq = 1;
    this.selectedCitizenId = null;
    this.selectedBuildingId = null;
    this.selectionRing.visible = false;
    this.buildingSelRing.visible = false;
    this.totalGameHours = GAME_CONFIG.time.initialHour;
    this.speedIndex = 0;
    this.lastNonZeroSpeedIndex = 1;
    this.simAccumulator = 0;
    this.resources = { ...GAME_CONFIG.economy.initialResources };
    this.immigrantQueue = [];
    this.attackFormation = 'line';
    this.defenseFormation = 'line';
    this.activeBattle = null;
    this.activeBuildType = null;
    this.buildRotation = 0;
    this.lockedPlacement = null;
    this.hoverPlacement = null;
    this.clearRoadBatch();
    this.invasionPlanningMode = false;
    this.invasionActive = false;
    this.invasionTargetIds = [];
    this.invasionDeployCount = 1;
    this.lastSeason = this.getSeasonName();

    const maxAniso = this.renderer.capabilities.getMaxAnisotropy();
    this.terrainVisuals = createTerrainVisuals(map, maxAniso, this.lastSeason);
    this.worldGroup.add(this.terrainVisuals.root);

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
      const sample = buildVoxelBuilding('capital', this.sharedMats, 0xeab308, 0xd4a438);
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
    this.buildingByIdMap.clear();
    while (this.buildingGroup.children.length > 0) {
      const child = this.buildingGroup.children[0];
      disposeGroupGeometries(child);
      this.buildingGroup.remove(child);
    }
    for (const c of this.citizens) c.rig.dispose();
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
    this.selectionRing.visible = false;
    this.buildingSelRing.visible = false;
    this.popAnimations.clear();
    this.rescueLogs = [];
    this.periodicRescueTimerHours = 0;
    this.aiCallHistory = [];
    this.aiCallSeq = 1;
    this.lastAiPlanDay = -99;
    this.aiCallInFlight = false;
    this.lastAiPlayerSoldiersSnapshot = 0;
    this.recentWorldEvents = [];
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

  private getStorageCaps(): ResourceAmount {
    const cap: ResourceAmount = { ...GAME_CONFIG.economy.baseStorage };
    for (const b of this.buildings) {
      if (b.nationId !== 0 || !b.completed) continue;
      const bonus = GAME_CONFIG.buildings[b.type].maxStorageBonus;
      if (bonus.gold) cap.gold += bonus.gold;
      if (bonus.food) cap.food += bonus.food;
      if (bonus.wood) cap.wood += bonus.wood;
      if (bonus.stone) cap.stone += bonus.stone;
    }
    return cap;
  }

  private getHousingCap(): number {
    let total = 0;
    for (const b of this.buildings) {
      if (b.nationId !== 0 || !b.completed) continue;
      total += GAME_CONFIG.buildings[b.type].housingBonus;
    }
    return total;
  }

  private getMaxSoldiers(): number {
    let total = 0;
    for (const b of this.buildings) {
      if (b.nationId !== 0 || !b.completed) continue;
      total += GAME_CONFIG.buildings[b.type].maxSoldierBonus;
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
      carrier: 0,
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

  private getWorkersForBuilding(buildingId: string): CitizenActor[] {
    return this.citizens.filter(
      (c) => c.nationId === 0 && c.workBuildingId === buildingId && c.job !== 'soldier' && c.job !== 'recruit'
    );
  }

  private canAfford(type: BuildingType): boolean {
    const cost = GAME_CONFIG.buildings[type].cost;
    if (cost.gold && this.resources.gold < cost.gold) return false;
    if (cost.food && this.resources.food < cost.food) return false;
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
    if (this.isBlockedFromCapitalCarrierRoad(tx, tz)) {
      return { valid: false, reason: '宮廷の扉前道は荷運び専用のため敷けません。', y };
    }
    if (t.road !== 'none') return { valid: false, reason: 'すでに道・橋があります。', y };

    const isWater = t.biome === 'water' || t.isRiver;
    if (type === 'road') {
      if (isWater) return { valid: false, reason: '道は陸地に敷きます（水上は「橋」）。', y };
      if (t.biome === 'swamp') return { valid: false, reason: '沼地の上には道を敷けません。', y };
    } else {
      if (!isWater) return { valid: false, reason: '橋は水上に架けます（陸地は「道」）。', y };
    }

    if (!this.isConnectedToPlayerNetwork(tx, tz, true)) {
      return { valid: false, reason: '自国の道や領土につなげる必要があります。', y };
    }
    return { valid: true, reason: null, y };
  }

  private addTileToRoadBatch(type: 'road' | 'bridge', tx: number, tz: number): void {
    const key = `${tx},${tz}`;
    if (this.roadBatch.has(key)) return;
    const res = this.validateRoadTile(type, tx, tz);
    this.roadBatch.set(key, { tx, tz, ...res });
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
      gameAudio.playError();
      return;
    }
    const costPer = GAME_CONFIG.buildings[type].cost.wood ?? 1;
    const totalCost = validItems.length * costPer;
    if (this.resources.wood < totalCost) {
      this.showToast(`木が足りません（必要：${totalCost}）。`, 'error');
      gameAudio.playError();
      return;
    }
    this.resources.wood -= totalCost;
    for (const item of validItems) {
      const t = this.map.tiles[getTileIndex(item.tx, item.tz, this.map.size)];
      t.road = type;
      t.roadNationId = 0;
      this.terrainVisuals?.clearDecorInRect(item.tx, item.tz, 1);
    }
    this.terrainVisuals?.rebuildRoads();
    this.clearRoadBatch();
    // 経路を即時再構築させて新しい道・橋をすぐ利用可能に
    for (const c of this.citizens) {
      if (c.nationId === 0) {
        this.clearCitizenRoute(c);
      }
    }
    gameAudio.playPlace();
    this.showToast(`${GAME_CONFIG.buildings[type].name}を${validItems.length}マス建設しました（木-${totalCost}）。`, 'success');
    this.emitSnapshot(true);
  }

  private getRoadBatchSummary(): RoadBatchSummary | null {
    if (this.activeBuildType !== 'road' && this.activeBuildType !== 'bridge') return null;
    const type = this.activeBuildType;
    const items = Array.from(this.roadBatch.values());
    const validCount = items.filter((i) => i.valid).length;
    const invalidItem = items.find((i) => !i.valid);
    const totalCostWood = validCount * (GAME_CONFIG.buildings[type].cost.wood ?? 1);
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
    if (!this.map) {
      return {
        valid: false,
        reason: 'マップが読み込まれていません。',
        originX,
        originZ,
        size: sz,
        baseHeight: 0,
        rotation: this.buildRotation,
      };
    }
    const mapSize = this.map.size;
    if (originX < 0 || originZ < 0 || originX + sz > mapSize || originZ + sz > mapSize) {
      return {
        valid: false,
        reason: 'マップ範囲外です。',
        originX,
        originZ,
        size: sz,
        baseHeight: 0,
        rotation: this.buildRotation,
      };
    }

    let minH = Infinity;
    let maxH = -Infinity;
    let sumH = 0;
    let hasWater = false;
    let hasSwamp = false;
    let hasRiver = false;
    let hasOverlap = false;
    let hasRoad = false;
    let hasCarrierRoad = false;
    let outsideTerritory = false;

    for (let dz = 0; dz < sz; dz++) {
      for (let dx = 0; dx < sz; dx++) {
        const tx = originX + dx;
        const tz = originZ + dz;
        const t = this.map.tiles[getTileIndex(tx, tz, mapSize)];
        if (t.height < minH) minH = t.height;
        if (t.height > maxH) maxH = t.height;
        sumH += t.height;
        if (t.biome === 'water') hasWater = true;
        if (t.biome === 'swamp') hasSwamp = true;
        if (t.isRiver) hasRiver = true;
        if (t.buildingId !== null) hasOverlap = true;
        if (t.road !== 'none') hasRoad = true;
        if (this.isBlockedFromCapitalCarrierRoad(tx, tz)) hasCarrierRoad = true;
        if (type !== 'capital' && t.nationId !== 0) outsideTerritory = true;
      }
    }

    const baseHeight = Math.round((sumH / (sz * sz)) * 2) / 2;

    if (!this.canAfford(type)) {
      return {
        valid: false,
        reason: '木材または資源が不足しています。',
        originX,
        originZ,
        size: sz,
        baseHeight,
        rotation: this.buildRotation,
      };
    }
    if (type !== 'capital' && !this.hasPlayerCapital()) {
      return {
        valid: false,
        reason: '先に首都（宮廷）を建設してください。',
        originX,
        originZ,
        size: sz,
        baseHeight,
        rotation: this.buildRotation,
      };
    }
    if (outsideTerritory) {
      return {
        valid: false,
        reason: '統治可能範囲の外には建てられません。',
        originX,
        originZ,
        size: sz,
        baseHeight,
        rotation: this.buildRotation,
      };
    }
    if (hasOverlap) {
      return {
        valid: false,
        reason: '他の建物と重なっています。',
        originX,
        originZ,
        size: sz,
        baseHeight,
        rotation: this.buildRotation,
      };
    }
    if (hasCarrierRoad) {
      return {
        valid: false,
        reason: '宮廷の扉前道（荷運び専用）の上には建てられません。',
        originX,
        originZ,
        size: sz,
        baseHeight,
        rotation: this.buildRotation,
      };
    }
    if (hasRoad) {
      return {
        valid: false,
        reason: '道や橋の上には建てられません。',
        originX,
        originZ,
        size: sz,
        baseHeight,
        rotation: this.buildRotation,
      };
    }
    if (hasWater || hasRiver) {
      return {
        valid: false,
        reason: '水域・河川の上には建てられません。',
        originX,
        originZ,
        size: sz,
        baseHeight,
        rotation: this.buildRotation,
      };
    }
    if (hasSwamp) {
      return {
        valid: false,
        reason: '沼地の上には建てられません。',
        originX,
        originZ,
        size: sz,
        baseHeight,
        rotation: this.buildRotation,
      };
    }
    if (maxH - minH > GAME_CONFIG.map.maxSlopeForBuilding + 1e-6) {
      return {
        valid: false,
        reason: '建設マス内に標高差があるため建設できません。',
        originX,
        originZ,
        size: sz,
        baseHeight,
        rotation: this.buildRotation,
      };
    }

    if (cfg.requiresNearbyTreeRadius) {
      const count =
        this.terrainVisuals?.countTreesInRadius(
          originX,
          originZ,
          sz,
          cfg.requiresNearbyTreeRadius
        ) ?? 0;
      if (count <= 0) {
        return {
          valid: false,
          reason: `半径${cfg.requiresNearbyTreeRadius}マス以内に木が必要です。`,
          originX,
          originZ,
          size: sz,
          baseHeight,
          rotation: this.buildRotation,
        };
      }
    }

    if (cfg.requiresNearbyRockRadius) {
      const count =
        this.terrainVisuals?.countRocksInRadius(
          originX,
          originZ,
          sz,
          cfg.requiresNearbyRockRadius
        ) ?? 0;
      if (count <= 0) {
        return {
          valid: false,
          reason: `半径${cfg.requiresNearbyRockRadius}マス以内に岩が必要です。`,
          originX,
          originZ,
          size: sz,
          baseHeight,
          rotation: this.buildRotation,
        };
      }
    }

    return { valid: true, reason: null, originX, originZ, size: sz, baseHeight, rotation: this.buildRotation };
  }

  private placeBuilding(type: BuildingType, originX: number, originZ: number, rotation = 0): void {
    if (!this.map) return;
    const cfg = GAME_CONFIG.buildings[type];
    const check = this.validatePlacement(type, originX, originZ);
    if (!check.valid) return;

    if (cfg.cost.gold) this.resources.gold -= cfg.cost.gold;
    if (cfg.cost.food) this.resources.food -= cfg.cost.food;
    if (cfg.cost.wood) this.resources.wood -= cfg.cost.wood;
    if (cfg.cost.stone) this.resources.stone -= cfg.cost.stone;

    const id = `b_${this.buildingSeq++}`;
    const sz = cfg.size;
    const instant = cfg.buildHours <= 0;

    this.terrainVisuals?.clearDecorInRect(originX, originZ, sz);

    for (let dz = 0; dz < sz; dz++) {
      for (let dx = 0; dx < sz; dx++) {
        this.map.tiles[getTileIndex(originX + dx, originZ + dz, this.map.size)].buildingId = id;
      }
    }

    const halfMap = this.map.size / 2;
    const wx = originX + sz / 2 - halfMap;
    const wz = originZ + sz / 2 - halfMap;

    const storedRes: ResourceKey | null =
      type === 'farm' ? 'food' : type === 'lumber' ? 'wood' : type === 'quarry' ? 'stone' : null;

    const instance: BuildingInstance = {
      id,
      type,
      nationId: 0,
      originX,
      originZ,
      size: sz,
      rotation,
      baseHeight: check.baseHeight,
      hp: cfg.maxHp,
      maxHp: cfg.maxHp,
      progressHours: instant ? cfg.buildHours : 0,
      totalBuildHours: cfg.buildHours,
      completed: instant,
      productionTimerHours: 0,
      storedResource: storedRes,
      storedAmount: 0,
      activeTreeId: null,
      activeTreeProgressHours: 0,
      regrowthTimerHours: 0,
    };

    if (instant) {
      const built = buildVoxelBuilding(
        type,
        this.sharedMats,
        GAME_CONFIG.nations[0].bannerHex,
        GAME_CONFIG.nations[0].roofAccentHex
      );
      built.group.position.set(wx, check.baseHeight, wz);
      built.group.rotation.y = (rotation * Math.PI) / 2;
      this.tagBuildingMeshes(built.group, id);
      instance.soldierSpots = built.soldierSpots;
      this.buildingGroup.add(built.group);
      this.buildingMeshes.set(id, built.group);
      this.popAnimations.set(id, 0);
    } else {
      const scaffold = buildScaffolding(sz, this.sharedMats);
      scaffold.position.set(wx, check.baseHeight, wz);
      scaffold.rotation.y = (rotation * Math.PI) / 2;
      this.tagBuildingMeshes(scaffold, id);
      this.buildingGroup.add(scaffold);
      this.buildingMeshes.set(id, scaffold);
    }

    this.buildings.push(instance);
    this.buildingByIdMap.set(instance.id, instance);

    // 建物建設直後に壁の中・閉じ込められた人を外へ自動転送
    this.rescueTrappedCitizens();

    // 建物建設により全住民の経路を即座に作り直させる
    for (const c of this.citizens) {
      this.clearCitizenRoute(c);
    }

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
          lastActionText: 'プレイヤー操作',
        },
      ];
      this.spawnEnemyNations(originX, originZ);
      assignTerritories(this.map, this.nations);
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
      void this.requestAiStrategicPlan('定期更新', 'ゲーム開始時の初期方針を策定', 0);
      gameAudio.playComplete(true);
      this.showToast('宮廷を築き、周辺4か国が現れました。時間が動き出します。', 'success');
    } else {
      gameAudio.playPlace();
      this.showToast(`${cfg.name}の建設を開始しました。`, 'info');
      this.lockedPlacement = null;
      if (!this.canAfford(type)) {
        this.activeBuildType = null;
        this.buildRotation = 0;
        this.hoverPlacement = null;
        this.clearPreview();
        this.terrainVisuals?.setGridVisible(false);
      }
    }

    this.emitSnapshot(true);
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
      const built = buildVoxelBuilding(type, this.sharedMats, palette.bannerHex, palette.roofAccentHex);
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
        soldierSpots: built.soldierSpots,
      };
      this.buildings.push(inst);
      this.buildingByIdMap.set(inst.id, inst);
      return inst;
    };

    const findSpotNear = (cx: number, cz: number, sz: number): { x: number; z: number } => {
      const map = this.map!;
      for (let r = 4; r <= 14; r++) {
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
                if (t.buildingId !== null || t.biome === 'water' || t.isRiver) ok = false;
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

    // 新規ゲーム開始時に敵国4つの個性をランダムで割り振る
    const shuffledPersonalities: AiPersonality[] = [...GAME_CONFIG.ai.personalities];
    for (let pi = shuffledPersonalities.length - 1; pi > 0; pi--) {
      const pj = Math.floor(Math.random() * (pi + 1));
      const tmp = shuffledPersonalities[pi];
      shuffledPersonalities[pi] = shuffledPersonalities[pj];
      shuffledPersonalities[pj] = tmp;
    }

    enemyOrigins.forEach((origin, i) => {
      const palette = GAME_CONFIG.nations[i + 1];
      if (!palette) return;
      const personality = shuffledPersonalities[i % shuffledPersonalities.length];

      placeEnemyBuilding(palette.id, 'capital', origin.x, origin.z, `enemy_cap_${palette.id}`);
      const cx = origin.x + Math.floor(szCap / 2);
      const cz = origin.z + Math.floor(szCap / 2);

      this.nations.push({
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
        lastActionText: '内政開始',
        lastAiHour: this.totalGameHours,
        lastAttackCheckDay: -1,
        cooldownUntilDay: 0,
        invasionActive: false,
        invasionTargetNationId: null,
        invasionTargetIds: [],
        attackFormation: 'line',
        defenseFormation: 'line',
        personality,
        aiStrategySummary: `${personality}の方針で国づくりを開始。`,
        aiPlannedAction: 'idle',
        aiActionQueue: [],
        aiPlannedTargetNationId: null,
        aiReason: 'ゲーム開始直後の初期状態。',
        lastRallyDay: -1,
      });

      const farmSpot = findSpotNear(cx, cz, GAME_CONFIG.buildings.farm.size);
      placeEnemyBuilding(palette.id, 'farm', farmSpot.x, farmSpot.z);

      const lumberSpot = findSpotNear(cx, cz, GAME_CONFIG.buildings.lumber.size);
      placeEnemyBuilding(palette.id, 'lumber', lumberSpot.x, lumberSpot.z);

      const barrackSpot = findSpotNear(cx, cz, GAME_CONFIG.buildings.barracks.size);
      const barrack = placeEnemyBuilding(palette.id, 'barracks', barrackSpot.x, barrackSpot.z);

      // 初期兵士5人（兵舎の庭に整列）
      const loadout: WeaponType[] = ['sword', 'sword', 'spear', 'spear', 'bow'];
      for (let sIdx = 0; sIdx < GAME_CONFIG.enemies.initialSoldiers; sIdx++) {
        const localSpots = getBarracksCourtyardLocalSpots();
        const sp = localSpots[sIdx % localSpots.length];
        const wp = buildingLocalToWorld(barrack, sp.x, sp.z, this.map!.size);
        this.spawnSoldierAt(
          palette.id,
          wp.wx,
          barrack.baseHeight + sp.y,
          wp.wz,
          barrack.id,
          loadout[sIdx % loadout.length]
        );
      }

      // 初期民間人5人（合計人口10＝兵士5＋民間人5、同じルールで生活・発展）
      const extraCivs = Math.max(0, GAME_CONFIG.enemies.initialPopulation - GAME_CONFIG.enemies.initialSoldiers);
      const capBld = this.buildings.find((b) => b.nationId === palette.id && b.type === 'capital');
      if (capBld && this.map) {
        const extSpots = getCapitalGateExteriorSpots(capBld, this.map.size);
        for (let ci = 0; ci < extraCivs; ci++) {
          const sp = extSpots[ci % extSpots.length];
          this.spawnCivilianActor(sp.wx, capBld.baseHeight, sp.wz, palette.id);
        }
      }
    });

    this.syncCitizenHomesAndJobs();
    this.rescueTrappedCitizens();
    this.terrainVisuals?.rebuildTerrain(this.getSeasonName());
  }

  // === 地形・出入口・経路・移動・迂回 ===

  private getGroundHeightAtWorld(wx: number, wz: number, fallback: number): number {
    if (!this.map) return fallback;
    const half = this.map.size / 2;
    const tx = Math.floor(wx + half);
    const tz = Math.floor(wz + half);
    if (!inBounds(tx, tz, this.map.size)) return fallback;
    const t = this.map.tiles[getTileIndex(tx, tz, this.map.size)];
    if (t.road === 'bridge') {
      return Math.max(GAME_CONFIG.map.seaLevel + 0.24, t.height + 0.22);
    }
    if (t.road === 'road') {
      return t.height + 0.08;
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

  private isBlockedFromCapitalCarrierRoad = (tx: number, tz: number): boolean => {
    if (!this.map) return false;
    return isCapitalCarrierRoadTile(this.getCompletedCapitals(), tx, tz, this.map.size);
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
    const carrierRoadCoords: Array<{ wx: number; wy: number; wz: number }> = [];
    const workSpotCoords: Array<{ wx: number; wy: number; wz: number }> = [];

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

    // 2. 建物の3×3サブセル通行不可(#)・宮廷扉前道・作業地点
    for (const b of this.buildings) {
      const samples = getBuildingSubcellSamples(b, size);
      for (const s of samples) {
        if (!s.walkable) {
          subBlockedCoords.push({ wx: s.wx, wy: b.baseHeight + 0.14, wz: s.wz });
        }
      }
      if (!b.completed) continue;
      if (b.type === 'capital') {
        const cr = getCapitalCarrierRoadTile(b, size);
        const h = this.getGroundHeightAtWorld(cr.wx, cr.wz, b.baseHeight);
        carrierRoadCoords.push({ wx: cr.wx, wy: h + 0.09, wz: cr.wz });
      } else {
        const door = this.getBuildingDoorWorld(b);
        const h = this.getGroundHeightAtWorld(door.wx, door.wz, b.baseHeight);
        workSpotCoords.push({ wx: door.wx, wy: h + 0.12, wz: door.wz });
      }
      if (b.type === 'farm') {
        for (const sp of getFarmFieldLocalSpots()) {
          const wp = buildingLocalToWorld(b, sp.mx, sp.mz, size);
          workSpotCoords.push({ wx: wp.wx, wy: b.baseHeight + 0.12, wz: wp.wz });
        }
      } else if (b.type === 'barracks') {
        for (const sp of getBarracksCourtyardLocalSpots()) {
          const wp = buildingLocalToWorld(b, sp.x, sp.z, size);
          workSpotCoords.push({ wx: wp.wx, wy: b.baseHeight + sp.y + 0.05, wz: wp.wz });
        }
      }
    }

    // 作業中の木・岩目標点
    for (const c of this.citizens) {
      if (c.workPhase === 'to_site' || c.workPhase === 'working') {
        const h = this.getGroundHeightAtWorld(c.workTargetX, c.workTargetZ, c.rig.root.position.y);
        workSpotCoords.push({ wx: c.workTargetX, wy: h + 0.14, wz: c.workTargetZ });
      }
    }

    const addInstancedBoxes = (
      pts: Array<{ wx: number; wy: number; wz: number }>,
      boxW: number,
      boxH: number,
      colorHex: number,
      opacity: number
    ) => {
      if (pts.length === 0) return;
      const geo = new THREE.BoxGeometry(boxW, boxH, boxW);
      const mat = new THREE.MeshBasicMaterial({
        color: colorHex,
        transparent: true,
        opacity,
        depthWrite: false,
      });
      const im = new THREE.InstancedMesh(geo, mat, pts.length);
      const dummy = new THREE.Object3D();
      pts.forEach((p, idx) => {
        dummy.position.set(p.wx, p.wy, p.wz);
        dummy.updateMatrix();
        im.setMatrixAt(idx, dummy.matrix);
      });
      im.instanceMatrix.needsUpdate = true;
      im.renderOrder = 6;
      this.inspectionGroup.add(im);
    };

    addInstancedBoxes(blockedTileCoords, 0.86, 0.04, 0xef4444, 0.42);
    addInstancedBoxes(subBlockedCoords, 0.27, 0.06, 0xdc2626, 0.56);
    addInstancedBoxes(carrierRoadCoords, 0.88, 0.07, 0x22d3ee, 0.7);
    addInstancedBoxes(workSpotCoords, 0.24, 0.12, 0x10b981, 0.85);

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
      });
      const lines = new THREE.LineSegments(lineGeo, lineMat);
      lines.renderOrder = 7;
      this.inspectionGroup.add(lines);
    }
  }

  private canEnterBuildingTile = (buildingId: string, tx: number, tz: number): boolean => {
    if (!this.map) return false;
    const b = this.buildingByIdMap.get(buildingId);
    if (!b) return false;
    return isBuildingTileWalkable(b, tx, tz, this.map.size);
  };

  private isWalkableWorldPos(
    wx: number,
    wz: number,
    allowBuildingIds?: Set<string>,
    allowCarrierRoad = false
  ): boolean {
    if (!this.map) return false;
    if (this.isWaterBlocked(wx, wz)) return false;
    const half = this.map.size / 2;
    const tx = Math.floor(wx + half);
    const tz = Math.floor(wz + half);
    if (!allowCarrierRoad && this.isBlockedFromCapitalCarrierRoad(tx, tz)) {
      return false;
    }
    const t = this.map.tiles[getTileIndex(tx, tz, this.map.size)];
    if (t.buildingId) {
      const b = this.buildingByIdMap.get(t.buildingId);
      if (!b) return false;
      if (!isBuildingWorldPosWalkable(b, wx, wz, this.map.size)) {
        return false;
      }
      if (allowBuildingIds && allowBuildingIds.has(b.id)) return true;
      return true;
    }
    return true;
  }

  private findWalkableAdjacentSpot(
    wx: number,
    wz: number,
    allowCarrierRoad = false
  ): { wx: number; wz: number } {
    for (const radius of [0.64, 0.9, 1.18]) {
      for (let i = 0; i < 12; i++) {
        const ang = (i / 12) * Math.PI * 2;
        const cx = wx + Math.cos(ang) * radius;
        const cz = wz + Math.sin(ang) * radius;
        if (this.isWalkableWorldPos(cx, cz, undefined, allowCarrierRoad)) {
          return { wx: cx, wz: cz };
        }
      }
    }
    return { wx, wz: wz + 0.64 };
  }

  /** 入れないはずの場所・閉じ込められた人を、外につながる最寄りの通行可能な場所へ自動転送し記録 */
  private rescueTrappedCitizens(): void {
    if (!this.map) return;
    const extMask = computeExteriorReachableMask(this.map, this.buildingByIdMap);
    const half = this.map.size / 2;
    const cal = this.getCalendar();
    const timeText = `${cal.year}年${cal.month}月${cal.day}日 ${String(cal.hour).padStart(2, '0')}:${String(cal.minute).padStart(2, '0')}`;

    for (const c of this.citizens) {
      if (c.isSleepingInside) continue;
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
        } else if (t.buildingId !== null && !this.isWalkableWorldPos(wx, wz, undefined, c.job === 'carrier')) {
          rescueReason = '建物の壁・塀の中に入ったため';
        } else if (!extMask[idx]) {
          rescueReason = '外へ出られない閉鎖区画にいたため';
        }
      }

      if (rescueReason) {
        const isForbidden = c.job === 'carrier' ? undefined : this.isBlockedFromCapitalCarrierRoad;
        const safe = findNearestExteriorTile(this.map, this.buildingByIdMap, extMask, wx, wz, 14, isForbidden);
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
    return {
      wx: b.originX + b.size / 2 - halfMap,
      wz: b.originZ + b.size / 2 - halfMap,
    };
  }

  /** 建物の回転（0..3 × 90°）に応じた出入口のワールド座標 */
  private getBuildingDoorWorld(b: BuildingInstance): { wx: number; wz: number; dirX: number; dirZ: number } {
    const c = this.getBuildingWorldCenter(b);
    const dist = b.size / 2 + 0.52;
    // rotation 0: +Z(南), 1: +X(東), 2: -Z(北), 3: -X(西)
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
    const minX = b.originX - halfMap;
    const maxX = b.originX + b.size - halfMap;
    const minZ = b.originZ - halfMap;
    const maxZ = b.originZ + b.size - halfMap;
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
    c.stuckElapsedHours = 0;
  }

  /**
   * 経路の計画・更新（目的地変更・障害物検知・20分再判定・10分停滞でA*を再構築）
   */
  private ensureCitizenRoute(
    c: CitizenActor,
    goalX: number,
    goalZ: number,
    dtHours: number,
    allowBuildingIds?: Set<string>,
    allowCarrierRoad = c.job === 'carrier'
  ): boolean {
    if (!this.map) return false;
    const allowKey =
      (allowBuildingIds ? Array.from(allowBuildingIds).sort().join(',') : '') +
      (allowCarrierRoad ? '|CR1' : '|CR0');
    const goalChanged =
      !c.routeGoalValid ||
      Math.hypot(goalX - c.routeGoalX, goalZ - c.routeGoalZ) > 0.65 ||
      allowKey !== c.routeAllowIdsKey;

    if (dtHours > 0) {
      c.routeRecheckHours += dtHours;
    }

    let needRepath = goalChanged;

    // 20分に1回、現状維持か更新かを選択
    if (!needRepath && c.routeRecheckHours >= GAME_CONFIG.path.recheckIntervalHours) {
      c.routeRecheckHours = 0;
      let blockedAhead = false;
      for (let i = c.routeIndex; i < Math.min(c.routePath.length, c.routeIndex + 4); i++) {
        const pn = c.routePath[i];
        const t = this.map.tiles[getTileIndex(pn.tx, pn.tz, this.map.size)];
        if (t.road !== 'bridge' && (t.biome === 'water' || t.isRiver)) {
          blockedAhead = true;
          break;
        }
        if (!allowCarrierRoad && this.isBlockedFromCapitalCarrierRoad(pn.tx, pn.tz)) {
          blockedAhead = true;
          break;
        }
        if (t.buildingId && !this.canEnterBuildingTile(t.buildingId, pn.tx, pn.tz)) {
          blockedAhead = true;
          break;
        }
      }
      if (blockedAhead || c.routeUnreachable || Math.random() < 0.5) {
        needRepath = true;
      }
    }

    if (needRepath) {
      const res = findPathWorld(
        this.map,
        c.rig.root.position.x,
        c.rig.root.position.z,
        goalX,
        goalZ,
        {
          allowBuildingIds,
          canEnterBuildingTile: this.canEnterBuildingTile,
          isTileBlocked: allowCarrierRoad ? undefined : this.isBlockedFromCapitalCarrierRoad,
        }
      );
      c.routeGoalX = goalX;
      c.routeGoalZ = goalZ;
      c.routeGoalValid = true;
      c.routeAllowIdsKey = allowKey;
      c.routeRecheckHours = 0;
      if (res.reachable) {
        c.routePath = res.path;
        c.routeIndex = 0;
        c.routeUnreachable = false;
        c.routeUnreachableReason = null;
      } else {
        c.routePath = [];
        c.routeIndex = 0;
        c.routeUnreachable = true;
        c.routeUnreachableReason = res.reason ?? '到達できません。';
      }
    }

    return !c.routeUnreachable;
  }

  private canStepContinuous(
    fromX: number,
    fromZ: number,
    toX: number,
    toZ: number,
    allowBuildingIds?: Set<string>,
    allowCarrierRoad = false
  ): boolean {
    if (!this.isWalkableWorldPos(toX, toZ, allowBuildingIds, allowCarrierRoad)) return false;
    if (!this.map) return true;
    const half = this.map.size / 2;
    const tx0 = Math.floor(fromX + half);
    const tz0 = Math.floor(fromZ + half);
    const tx1 = Math.floor(toX + half);
    const tz1 = Math.floor(toZ + half);
    if (tx0 !== tx1 && tz0 !== tz1) {
      // 斜め方向へタイル境界を越える時、両隣の角タイルが通行不可なら角抜け禁止
      const c1x = tx1 - half + 0.5;
      const c1z = tz0 - half + 0.5;
      const c2x = tx0 - half + 0.5;
      const c2z = tz1 - half + 0.5;
      if (
        !this.isWalkableWorldPos(c1x, c1z, allowBuildingIds, allowCarrierRoad) ||
        !this.isWalkableWorldPos(c2x, c2z, allowBuildingIds, allowCarrierRoad)
      ) {
        return false;
      }
    }
    return true;
  }

  /**
   * 経路に沿った移動処理
   * - 道・橋の上では1.3倍速
   * - 進行方向の前方に人がいる場合は自動的に少し迂回する
   * - 水域・建物・木・岩・角抜けを防ぎ、10分停滞時は経路を作り直す
   */
  private moveActorAlongRoute(
    c: CitizenActor,
    goalX: number,
    goalZ: number,
    baseSpeed: number,
    dtSim: number,
    dtHours: number,
    allowBuildingIds?: Set<string>,
    allowCarrierRoad = c.job === 'carrier'
  ): { distToGoal: number; reachable: boolean } {
    const x = c.rig.root.position.x;
    const z = c.rig.root.position.z;
    const distToGoal = Math.hypot(goalX - x, goalZ - z);
    if (distToGoal < 0.12) {
      c.stuckElapsedHours = 0;
      c.stuckAnchorX = x;
      c.stuckAnchorZ = z;
      return { distToGoal, reachable: true };
    }

    // 10分間進まない時は経路を強制再生成
    if (dtHours > 0) {
      const progress = Math.hypot(x - c.stuckAnchorX, z - c.stuckAnchorZ);
      if (progress >= 0.28) {
        c.stuckAnchorX = x;
        c.stuckAnchorZ = z;
        c.stuckElapsedHours = 0;
      } else {
        c.stuckElapsedHours += dtHours;
        if (c.stuckElapsedHours >= GAME_CONFIG.path.stuckRepathHours) {
          c.stuckAnchorX = x;
          c.stuckAnchorZ = z;
          c.stuckElapsedHours = 0;
          this.clearCitizenRoute(c);
        }
      }
    }

    const reachable = this.ensureCitizenRoute(c, goalX, goalZ, dtHours, allowBuildingIds, allowCarrierRoad);
    if (!reachable) {
      return { distToGoal, reachable: false };
    }

    let targetX = goalX;
    let targetZ = goalZ;
    while (c.routeIndex < c.routePath.length) {
      const node = c.routePath[c.routeIndex];
      const nd = Math.hypot(node.wx - x, node.wz - z);
      if (nd < 0.28 && c.routeIndex < c.routePath.length - 1) {
        c.routeIndex++;
      } else {
        targetX = node.wx;
        targetZ = node.wz;
        break;
      }
    }

    const dx = targetX - x;
    const dz = targetZ - z;
    const dist = Math.hypot(dx, dz);
    if (dist < 0.01) return { distToGoal, reachable: true };

    const dirX = dx / dist;
    const dirZ = dz / dist;

    // 道・橋の上では速度1.3倍
    const roadMul = this.isOnRoadOrBridge(x, z) ? GAME_CONFIG.path.roadSpeedMultiplier : 1.0;
    const step = Math.min(dist, baseSpeed * roadMul * dtSim);

    let avoidX = 0;
    let avoidZ = 0;

    // 木・岩の幹を避けるソフト反発力
    const obs = this.terrainVisuals?.getTreeObstaclesNear(x, z, 0.9) ?? [];
    for (const tr of obs) {
      const rx = x - tr.wx;
      const rz = z - tr.wz;
      const d = Math.hypot(rx, rz);
      if (d > 0.001 && d < 0.5) {
        const push = (0.5 - d) / 0.5;
        avoidX += (rx / d) * push * 1.4;
        avoidZ += (rz / d) * push * 1.4;
      }
    }

    // 進行方向に人がいる場合は自動的に少し迂回する
    const aheadDist = GAME_CONFIG.path.aheadAvoidDistance;
    const aheadHalfW = GAME_CONFIG.path.aheadAvoidHalfWidth;
    const steerStrength = GAME_CONFIG.path.aheadAvoidStrength;
    const rightX = -dirZ;
    const rightZ = dirX;
    for (const other of this.citizens) {
      if (other === c || !other.rig.root.visible || other.isSleepingInside || other.isSleepingOutside) {
        continue;
      }
      const rx = other.rig.root.position.x - x;
      const rz = other.rig.root.position.z - z;
      const forwardProj = rx * dirX + rz * dirZ;
      if (forwardProj <= 0.05 || forwardProj > aheadDist) continue;
      const sideProj = rx * rightX + rz * rightZ;
      if (Math.abs(sideProj) < aheadHalfW) {
        const detourSide = sideProj >= 0 ? -1 : 1;
        const w = (1 - forwardProj / aheadDist) * (1 - Math.abs(sideProj) / aheadHalfW);
        avoidX += rightX * detourSide * w * steerStrength;
        avoidZ += rightZ * detourSide * w * steerStrength;
      }
    }

    let vx = dirX + avoidX;
    let vz = dirZ + avoidZ;
    const vLen = Math.hypot(vx, vz) || 1;
    vx /= vLen;
    vz /= vLen;

    let nx = x + vx * step;
    let nz = z + vz * step;

    if (!this.canStepContinuous(x, z, nx, nz, allowBuildingIds, allowCarrierRoad)) {
      const tryDirect = this.canStepContinuous(x, z, x + dirX * step, z + dirZ * step, allowBuildingIds, allowCarrierRoad);
      const tryX = this.canStepContinuous(x, z, x + dirX * step, z, allowBuildingIds, allowCarrierRoad);
      const tryZ = this.canStepContinuous(x, z, x, z + dirZ * step, allowBuildingIds, allowCarrierRoad);
      if (tryDirect) {
        nx = x + dirX * step;
        nz = z + dirZ * step;
      } else if (tryX && !tryZ) {
        nx = x + dirX * step;
        nz = z;
      } else if (tryZ && !tryX) {
        nx = x;
        nz = z + dirZ * step;
      } else {
        nx = x;
        nz = z;
        c.stuckTimer += dtSim;
        if (c.stuckTimer > 0.55) {
          c.stuckTimer = 0;
          this.clearCitizenRoute(c);
        }
      }
    } else {
      c.stuckTimer = 0;
    }

    c.rig.root.position.x = nx;
    c.rig.root.position.z = nz;
    c.rig.root.position.y = this.getGroundHeightAtWorld(nx, nz, c.rig.root.position.y);

    const moved = Math.hypot(nx - x, nz - z);
    const targetFacing = moved > 0.0005 ? Math.atan2(nx - x, nz - z) : Math.atan2(dx, dz);
    const diff = normalizeAngle(targetFacing - c.rig.root.rotation.y);
    c.rig.root.rotation.y += diff * Math.min(1, dtSim * 10);
    return { distToGoal, reachable: true };
  }

  private applyCitizenSeparation(dtSim: number): void {
    const r = GAME_CONFIG.citizens.separationRadius;
    const rSq = r * r;
    const n = this.citizens.length;
    if (n < 2) return;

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
    for (let i = 0; i < n; i++) {
      const a = this.citizens[i];
      if (!a.rig.root.visible || a.isSleepingOutside) continue;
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
            const dx = b.rig.root.position.x - a.rig.root.position.x;
            const dz = b.rig.root.position.z - a.rig.root.position.z;
            const dSq = dx * dx + dz * dz;
            if (dSq > 0.0001 && dSq < rSq) {
              const d = Math.sqrt(dSq);
              const overlap = (r - d) * pushMul;
              const ux = dx / d;
              const uz = dz / d;
              const ax = a.rig.root.position.x - ux * overlap;
              const az = a.rig.root.position.z - uz * overlap;
              const bx = b.rig.root.position.x + ux * overlap;
              const bz = b.rig.root.position.z + uz * overlap;
              if (this.isWalkableWorldPos(ax, az, undefined, a.job === 'carrier')) {
                a.rig.root.position.x = ax;
                a.rig.root.position.z = az;
              }
              if (this.isWalkableWorldPos(bx, bz, undefined, b.job === 'carrier')) {
                b.rig.root.position.x = bx;
                b.rig.root.position.z = bz;
              }
            }
          }
        }
      }
    }
  }

  // === 住民・兵士生成 & 職業管理 ===

  private makeCitizenName(seq: number): string {
    const base = CITIZEN_NAMES[(seq - 1) % CITIZEN_NAMES.length];
    const cycle = Math.floor((seq - 1) / CITIZEN_NAMES.length);
    return cycle === 0 ? base : `${base}${cycle + 1}`;
  }

  private applyJobProfile(c: CitizenActor, job: HumanJob, weaponType?: WeaponType): void {
    const profile = GAME_CONFIG.citizens.jobs[job];
    const wt = weaponType ?? c.weaponType;
    const hpRatio = c.maxHp > 0 ? c.hp / c.maxHp : 1;
    c.job = job;
    c.weaponType = wt;
    if (job === 'soldier') {
      const wCfg = GAME_CONFIG.weapons[wt];
      c.maxHp = GAME_CONFIG.military.soldierHp;
      c.hp = Math.max(1, Math.min(c.maxHp, Math.round(c.maxHp * hpRatio)));
      c.atk = wCfg.damage;
      c.def = profile.def;
      c.weapon = wCfg.name;
      c.armor = profile.armor;
    } else {
      c.maxHp = profile.baseHp;
      c.hp = Math.max(1, Math.min(c.maxHp, Math.round(c.maxHp * hpRatio)));
      c.atk = profile.atk;
      c.def = profile.def;
      c.weapon = profile.weapon;
      c.armor = profile.armor;
    }
    const palette = GAME_CONFIG.nations[c.nationId] ?? GAME_CONFIG.nations[0];
    c.rig.setJob(job, palette.bannerHex, wt);
  }

  private spawnCivilianActor(cx: number, y: number, cz: number, nationId = 0): CitizenActor {
    const seq = this.citizenSeq++;
    const id = `cit_${seq}`;
    const angle = Math.random() * Math.PI * 2;
    const dist = 3.0 + Math.random() * 2.2;
    let ox = cx + Math.cos(angle) * dist;
    let oz = cz + Math.sin(angle) * dist;
    if (!this.isWalkableWorldPos(ox, oz)) {
      ox = cx;
      oz = cz + 3.2;
    }
    const gy = this.getGroundHeightAtWorld(ox, oz, y);
    const palette = GAME_CONFIG.nations[nationId] ?? GAME_CONFIG.nations[0];
    const rig = createHumanRig('unemployed', palette.bannerHex);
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
      avoidSign: seq % 2 === 0 ? 1 : -1,
      battleRole: 'none',
      combatTargetId: null,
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
    const rig = createHumanRig('soldier', palette.bannerHex, weaponType);
    rig.hitbox.userData.citizenId = id;
    rig.root.position.set(wx, wy, wz);
    rig.root.rotation.y = 0;
    this.actorGroup.add(rig.root);

    const wCfg = GAME_CONFIG.weapons[weaponType];
    const actor: CitizenActor = {
      id,
      name: `${palette.isPlayer ? '' : palette.name + ' '}${this.makeCitizenName(seq)}`,
      nationId,
      rig,
      job: 'soldier',
      weaponType,
      hp: GAME_CONFIG.military.soldierHp,
      maxHp: GAME_CONFIG.military.soldierHp,
      atk: wCfg.damage,
      def: GAME_CONFIG.citizens.jobs.soldier.def,
      weapon: wCfg.name,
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
      avoidSign: seq % 2 === 0 ? 1 : -1,
      battleRole: 'none',
      combatTargetId: null,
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

      const houseOcc = new Map<string, number>();
      for (const h of houses) houseOcc.set(h.id, 0);
      for (const c of natCitizens) {
        if (c.job !== 'soldier' && c.homeBuildingId && houseOcc.has(c.homeBuildingId)) {
          houseOcc.set(c.homeBuildingId, (houseOcc.get(c.homeBuildingId) ?? 0) + 1);
        }
      }
      for (const c of natCitizens) {
        if (c.job === 'soldier' || c.homeBuildingId !== null) continue;
        for (const h of houses) {
          const occ = houseOcc.get(h.id) ?? 0;
          if (occ < GAME_CONFIG.citizens.houseCapacity) {
            c.homeBuildingId = h.id;
            houseOcc.set(h.id, occ + 1);
            break;
          }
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
      GAME_CONFIG.nations[0].roofAccentHex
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
    const sz = cfg.size;
    const h = sz / 2;
    const ringGeo = new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(-h, 0.14, -h),
      new THREE.Vector3(h, 0.14, -h),
      new THREE.Vector3(h, 0.14, h),
      new THREE.Vector3(-h, 0.14, h),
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
      shaft.position.set(0, 0.3, h + 0.55);
      const head = new THREE.Mesh(new THREE.ConeGeometry(0.38, 0.65, 4), mat);
      head.rotation.x = Math.PI / 2;
      head.rotation.y = Math.PI / 4;
      head.position.set(0, 0.3, h + 1.25);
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
    } else if (type === 'lumber' || type === 'quarry') {
      const r =
        type === 'lumber'
          ? GAME_CONFIG.economy.lumberChopRadius
          : GAME_CONFIG.economy.quarryRadius;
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
    const wx = val.originX + val.size / 2 - halfMap;
    const wz = val.originZ + val.size / 2 - halfMap;
    const rotRad = (val.rotation * Math.PI) / 2;

    this.previewGroup.visible = true;
    this.previewMesh.position.set(wx, val.baseHeight, wz);
    this.previewMesh.rotation.y = rotRad;
    this.previewRing.position.set(wx, val.baseHeight, wz);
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
    const make = (): ResourceBreakdown => ({
      incomePerDay: 0,
      expensePerDay: 0,
      netPerDay: 0,
      sources: [],
    });
    const b: Record<ResourceKey, ResourceBreakdown> = {
      gold: make(),
      food: make(),
      wood: make(),
      stone: make(),
    };

    const pop = this.getPlayerPopulationCount();
    const soldiers = this.getPlayerSoldiersCount();
    if (this.hasPlayerCapital()) {
      const popGold = pop * GAME_CONFIG.economy.goldProducedPerPopPerDay;
      if (popGold > 0) {
        b.gold.incomePerDay += popGold;
        b.gold.sources.push({ label: `人口（${pop}人）`, amountPerDay: popGold });
      }
      const popFood = pop * GAME_CONFIG.economy.foodConsumedPerPopPerDay;
      if (popFood > 0) {
        b.food.expensePerDay += popFood;
        b.food.sources.push({ label: `人口の食事（${pop}人）`, amountPerDay: -popFood });
      }
      const soldierFood = soldiers * GAME_CONFIG.economy.foodConsumedPerSoldierPerDay;
      if (soldierFood > 0) {
        b.food.expensePerDay += soldierFood;
        b.food.sources.push({ label: `兵士の食糧（${soldiers}人）`, amountPerDay: -soldierFood });
      }

      for (const inst of this.buildings) {
        if (inst.nationId !== 0 || !inst.completed) continue;
        const cfg = GAME_CONFIG.buildings[inst.type];
        const halfPenalty = inst.hp <= inst.maxHp * 0.5 ? 0.5 : 1.0;

        if (inst.type === 'capital' && cfg.production) {
          const perDay = cfg.production.amount * (24 / cfg.production.intervalHours) * halfPenalty;
          b.wood.incomePerDay += perDay;
          b.wood.sources.push({ label: '宮廷（直接加算）', amountPerDay: Math.round(perDay) });
          continue;
        }

        const workers = this.getWorkersForBuilding(inst.id).length;
        if (workers === 0 || inst.storedAmount >= GAME_CONFIG.economy.buildingStorageCap) continue;

        if (inst.type === 'lumber') {
          const perDay =
            workers * GAME_CONFIG.economy.lumberWoodPerTree * (24 / GAME_CONFIG.economy.lumberChopHours) * 0.7 * halfPenalty;
          b.wood.incomePerDay += perDay;
          b.wood.sources.push({ label: '伐採所（現地作業目安）', amountPerDay: Math.round(perDay) });
        } else if (inst.type === 'quarry') {
          const perDay =
            workers * GAME_CONFIG.economy.quarryStonePerTrip * (24 / GAME_CONFIG.economy.quarryMineHours) * 0.7 * halfPenalty;
          b.stone.incomePerDay += perDay;
          b.stone.sources.push({ label: '石切場（現地作業目安）', amountPerDay: Math.round(perDay) });
        } else if (inst.type === 'farm') {
          const perDay =
            workers * GAME_CONFIG.economy.farmFoodPerTrip * (24 / GAME_CONFIG.economy.farmWorkHours) * 0.85 * halfPenalty;
          b.food.incomePerDay += perDay;
          b.food.sources.push({ label: '農場（現地作業目安）', amountPerDay: Math.round(perDay) });
        }
      }
    }

    (Object.keys(b) as ResourceKey[]).forEach((k) => {
      b[k].netPerDay = b[k].incomePerDay - b[k].expensePerDay;
    });
    return b;
  }

  // === 戦闘エフェクト ===

  private spawnArrowFx(fromX: number, fromY: number, fromZ: number, toX: number, toY: number, toZ: number): void {
    const mesh = new THREE.Mesh(this.arrowGeo, this.arrowMat);
    mesh.position.set(fromX, fromY + 0.52, fromZ);
    mesh.lookAt(toX, toY + 0.45, toZ);
    this.fxGroup.add(mesh);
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
    const mesh = new THREE.Mesh(this.slashGeo, this.slashMat.clone());
    mesh.position.set(x + Math.sin(facingRad) * 0.55, y + 0.42, z + Math.cos(facingRad) * 0.55);
    mesh.rotation.z = -facingRad + Math.PI / 2;
    this.fxGroup.add(mesh);
    this.slashes.push({ mesh, t: 0, duration: 0.18 });
  }

  private updateFx(dtSim: number): void {
    if (dtSim <= 0) return;
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const p = this.projectiles[i];
      p.t += dtSim / p.duration;
      if (p.t >= 1) {
        this.fxGroup.remove(p.mesh);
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
        this.fxGroup.remove(s.mesh);
        (s.mesh.material as THREE.Material).dispose();
        this.slashes.splice(i, 1);
      } else {
        const sc = 0.8 + s.t * 0.7;
        s.mesh.scale.setScalar(sc);
        (s.mesh.material as THREE.MeshBasicMaterial).opacity = 0.85 * (1 - s.t);
      }
    }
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
    for (let dz = 0; dz < b.size; dz++) {
      for (let dx = 0; dx < b.size; dx++) {
        const t = this.map.tiles[getTileIndex(b.originX + dx, b.originZ + dz, this.map.size)];
        if (t.buildingId === b.id) t.buildingId = null;
      }
    }

    const idx = this.buildings.findIndex((x) => x.id === b.id);
    if (idx >= 0) this.buildings.splice(idx, 1);
    this.buildingByIdMap.delete(b.id);
    this.labelsDirty = true;
    this.invasionTargetIds = this.invasionTargetIds.filter((id) => id !== b.id);
    if (this.selectedBuildingId === b.id) {
      this.selectedBuildingId = null;
      this.buildingSelRing.visible = false;
    }

    // 攻撃国側の目標リストからも削除
    for (const n of this.nations) {
      if (n.invasionTargetIds) {
        n.invasionTargetIds = n.invasionTargetIds.filter((id) => id !== b.id);
      }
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
        gameAudio.playError();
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
              winnerPalette.roofAccentHex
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
      gameAudio.playComplete(true);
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
        this.emitSnapshot(true);
        return;
      }

      this.notifyAiWorldEvent(
        '国滅亡',
        `${defNat?.name ?? '他国'}が${atkNat?.name ?? '勝者'}により滅亡した`
      );
    } else {
      gameAudio.playError();
      const destroyedOwner = this.nations.find((n) => n.id === defeatedNationId);
      this.showToast(`${GAME_CONFIG.buildings[b.type].name}が破壊されました。`, 'info');
      if (
        b.type === 'barracks' ||
        b.type === 'warehouse' ||
        b.type === 'farm' ||
        b.type === 'lumber' ||
        b.type === 'quarry'
      ) {
        this.notifyAiWorldEvent(
          '重要建物破壊',
          `${destroyedOwner?.name ?? 'ある国'}の${GAME_CONFIG.buildings[b.type].name}が破壊された`
        );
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

  private removeDeadSoldier(c: CitizenActor): void {
    const deadNationId = c.nationId;
    const wasDeployed = c.isDeployed;
    if (this.selectedCitizenId === c.id) {
      this.selectedCitizenId = null;
      this.selectionRing.visible = false;
    }
    this.actorGroup.remove(c.rig.root);
    c.rig.dispose();
    const idx = this.citizens.findIndex((x) => x.id === c.id);
    if (idx >= 0) this.citizens.splice(idx, 1);
    this.activeCitizenSet.delete(c);

    // 仕様書6〜7：攻撃部隊が全滅したら目標の目印と順番一覧を消し、侵略を終了して通知
    if (deadNationId === 0 && wasDeployed && this.invasionActive) {
      const remaining = this.citizens.filter((x) => x.nationId === 0 && x.job === 'soldier' && x.isDeployed).length;
      if (remaining === 0) {
        if (this.activeBattle && this.activeBattle.attackerNationId === 0) this.clearActiveBattle();
        this.invasionActive = false;
        this.invasionPlanningMode = false;
        this.invasionTargetIds = [];
        gameAudio.playError();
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
    extraRadius = 0
  ): boolean {
    const wCfg = GAME_CONFIG.weapons[attacker.weaponType];
    const dx = tx - attacker.rig.root.position.x;
    const dz = tz - attacker.rig.root.position.z;
    const dist = Math.hypot(dx, dz);
    if (dist > wCfg.range + extraRadius) return false;
    if (dist < 0.05) return true;
    const angleToTarget = Math.atan2(dx, dz);
    const diff = Math.abs(normalizeAngle(angleToTarget - attacker.rig.root.rotation.y));
    const halfArc = THREE.MathUtils.degToRad(wCfg.arcDeg * 0.5);
    return diff <= halfArc + 0.08;
  }

  private performSoldierAttack(
    attacker: CitizenActor,
    targetSoldier: CitizenActor | null,
    targetBuilding: BuildingInstance | null
  ): void {
    const wCfg = GAME_CONFIG.weapons[attacker.weaponType];
    attacker.attackCooldownSec = wCfg.cooldownSecAt1x;
    attacker.attackAnimTimer = 0.36;

    if (targetSoldier) {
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
      targetSoldier.hp -= wCfg.damage;
      if (targetSoldier.hp <= 0) this.removeDeadSoldier(targetSoldier);
      this.snapshotDirty = true;
    } else if (targetBuilding) {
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
      targetBuilding.hp -= wCfg.damage;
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

  // === 仕様書6：他国の自動発展（1時間ごと）・他国同士／自国への侵略（3日目以降） ===

  private getNationStorageCaps(nationId: number): ResourceAmount {
    const caps: ResourceAmount = { ...GAME_CONFIG.economy.baseStorage };
    for (const b of this.buildings) {
      if (b.nationId !== nationId || !b.completed) continue;
      const bonus = GAME_CONFIG.buildings[b.type].maxStorageBonus;
      if (bonus.gold) caps.gold += bonus.gold;
      if (bonus.food) caps.food += bonus.food;
      if (bonus.wood) caps.wood += bonus.wood;
      if (bonus.stone) caps.stone += bonus.stone;
    }
    return caps;
  }

  private getNationHousingCap(nationId: number): number {
    let cap = 0;
    for (const b of this.buildings) {
      if (b.nationId !== nationId || !b.completed) continue;
      cap += GAME_CONFIG.buildings[b.type].housingBonus;
    }
    return cap;
  }

  private getNationMaxSoldiers(nationId: number): number {
    let cap = 0;
    for (const b of this.buildings) {
      if (b.nationId !== nationId || !b.completed) continue;
      cap += GAME_CONFIG.buildings[b.type].maxSoldierBonus;
    }
    return cap;
  }

  private tryAiBuildStructure(nation: NationState, type: BuildingType): boolean {
    if (!this.map || !nation.resources) return false;
    const cfg = GAME_CONFIG.buildings[type];
    const woodCost = cfg.cost.wood ?? 0;
    if (nation.resources.wood < woodCost) return false;
    const sz = cfg.size;
    const cap = this.buildings.find((b) => b.nationId === nation.id && b.type === 'capital');
    if (!cap) return false;

    const cx = cap.originX + Math.floor(cap.size / 2);
    const cz = cap.originZ + Math.floor(cap.size / 2);
    let found: { x: number; z: number; h: number } | null = null;

    for (let r = 4; r <= 17 && !found; r++) {
      for (let dz = -r; dz <= r && !found; dz++) {
        for (let dx = -r; dx <= r && !found; dx++) {
          if (Math.abs(dx) !== r && Math.abs(dz) !== r) continue;
          const ox = cx + dx;
          const oz = cz + dz;
          if (ox < 2 || oz < 2 || ox + sz > this.map.size - 2 || oz + sz > this.map.size - 2) continue;
          let ok = true;
          let baseH = -1;
          for (let bz = 0; bz < sz && ok; bz++) {
            for (let bx = 0; bx < sz && ok; bx++) {
              const tx = ox + bx;
              const tz = oz + bz;
              const t = this.map.tiles[getTileIndex(tx, tz, this.map.size)];
              if (
                t.nationId !== nation.id ||
                t.buildingId !== null ||
                t.road !== 'none' ||
                t.isRiver ||
                t.biome === 'water' ||
                t.biome === 'swamp' ||
                this.isBlockedFromCapitalCarrierRoad(tx, tz)
              ) {
                ok = false;
                break;
              }
              if (baseH < 0) baseH = t.height;
              else if (Math.abs(t.height - baseH) > 0.01) ok = false;
            }
          }
          if (!ok) continue;
          if (type === 'lumber' && this.terrainVisuals) {
            if (this.terrainVisuals.countTreesInRadius(ox, oz, sz, GAME_CONFIG.economy.lumberChopRadius) <= 0) {
              continue;
            }
          }
          if (type === 'quarry' && this.terrainVisuals) {
            if (this.terrainVisuals.countRocksInRadius(ox, oz, sz, GAME_CONFIG.economy.quarryRadius) <= 0) {
              continue;
            }
          }
          found = { x: ox, z: oz, h: Math.max(GAME_CONFIG.map.seaLevel, baseH) };
        }
      }
    }

    if (!found) return false;
    nation.resources.wood -= woodCost;
    const id = `ai_${nation.id}_${type}_${this.buildingSeq++}`;
    const halfMap = this.map.size / 2;
    this.terrainVisuals?.clearDecorInRect(found.x, found.z, sz);
    for (let dz = 0; dz < sz; dz++) {
      for (let dx = 0; dx < sz; dx++) {
        this.map.tiles[getTileIndex(found.x + dx, found.z + dz, this.map.size)].buildingId = id;
      }
    }
    const storedRes: ResourceKey | null =
      type === 'farm' ? 'food' : type === 'lumber' ? 'wood' : type === 'quarry' ? 'stone' : null;
    const inst: BuildingInstance = {
      id,
      type,
      nationId: nation.id,
      originX: found.x,
      originZ: found.z,
      size: sz,
      rotation: 0,
      baseHeight: found.h,
      hp: cfg.maxHp,
      maxHp: cfg.maxHp,
      progressHours: 0,
      totalBuildHours: cfg.buildHours,
      completed: cfg.buildHours <= 0,
      productionTimerHours: 0,
      storedResource: storedRes,
      storedAmount: 0,
      activeTreeId: null,
      activeTreeProgressHours: 0,
      regrowthTimerHours: 0,
    };
    const wx = found.x + sz / 2 - halfMap;
    const wz = found.z + sz / 2 - halfMap;
    if (inst.completed) {
      const palette = GAME_CONFIG.nations[nation.id] ?? GAME_CONFIG.nations[1];
      const built = buildVoxelBuilding(type, this.sharedMats, palette.bannerHex, palette.roofAccentHex);
      built.group.position.set(wx, found.h, wz);
      this.tagBuildingMeshes(built.group, id);
      inst.soldierSpots = built.soldierSpots;
      this.buildingGroup.add(built.group);
      this.buildingMeshes.set(id, built.group);
    } else {
      const scaffold = buildScaffolding(sz, this.sharedMats);
      scaffold.position.set(wx, found.h, wz);
      this.tagBuildingMeshes(scaffold, id);
      this.buildingGroup.add(scaffold);
      this.buildingMeshes.set(id, scaffold);
    }
    this.buildings.push(inst);
    this.buildingByIdMap.set(inst.id, inst);
    this.rescueTrappedCitizens();
    for (const c of this.citizens) {
      this.clearCitizenRoute(c);
    }
    this.syncCitizenHomesAndJobs();
    nation.lastActionText = `${cfg.shortName}を建設`;
    return true;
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
      for (const c of this.citizens) {
        this.clearCitizenRoute(c);
      }
      nation.lastActionText = `橋を${builtCount}マス建設`;
    }
    return true;
  }

  private tryAiLaunchInvasion(nation: NationState, dayIndex: number, forceAttempt = false): boolean {
    if (!this.map || nation.defeated || nation.invasionActive) return false;
    const personality: AiPersonality = nation.personality ?? '内政重視';
    const mod = GAME_CONFIG.ai.personalityModifiers[personality];
    if (dayIndex < GAME_CONFIG.ai.peaceDays + mod.peaceBonusDays) return false;
    if ((nation.cooldownUntilDay ?? 0) > dayIndex) return false;
    if (!forceAttempt && nation.lastAttackCheckDay === dayIndex) return false;
    nation.lastAttackCheckDay = dayIndex;

    const mySoldiers = this.citizens.filter(
      (c) => c.nationId === nation.id && c.job === 'soldier' && !c.isDeployed
    );
    const minReq = personality === '好戦的' ? GAME_CONFIG.ai.minSoldiersToAttack - 1 : GAME_CONFIG.ai.minSoldiersToAttack;
    if (mySoldiers.length < minReq) return false;
    const chance = forceAttempt ? Math.min(0.85, mod.attackChance + 0.35) : mod.attackChance;
    if (Math.random() > chance) return false;

    const myCap = this.buildings.find((b) => b.nationId === nation.id && b.type === 'capital');
    if (!myCap) return false;
    const mc = this.getBuildingWorldCenter(myCap);

    // 到達可能で、近く兵が少ない国を選びやすくする（AIの指名対象や機会主義を反映）
    const candidates: Array<{ targetNation: NationState; targetCap: BuildingInstance; score: number }> = [];
    for (const other of this.nations) {
      if (other.id === nation.id || other.defeated) continue;
      const oCap = this.buildings.find((b) => b.nationId === other.id && b.type === 'capital');
      if (!oCap) continue;
      const oc = this.getBuildingWorldCenter(oCap);
      const dist = Math.hypot(oc.wx - mc.wx, oc.wz - mc.wz);
      const oSoldiers = this.citizens.filter((c) => c.nationId === other.id && c.job === 'soldier').length;
      let score = 100 / Math.max(10, dist) + 12 / Math.max(1, oSoldiers + 1);
      if (personality === '機会主義') {
        score += 18 / Math.max(1, oSoldiers + 1);
        if (other.invasionActive) score += 8;
      }
      if (nation.aiPlannedTargetNationId === other.id) {
        score += 14;
      }
      candidates.push({ targetNation: other, targetCap: oCap, score });
    }
    if (candidates.length === 0) return false;
    candidates.sort((a, b) => b.score - a.score);

    const spotFrom = getCapitalGateExteriorSpots(myCap, this.map.size)[0];
    let chosen: { targetNation: NationState; targetCap: BuildingInstance; score: number } | null = null;
    for (const cand of candidates) {
      const spotTo = getCapitalGateExteriorSpots(cand.targetCap, this.map.size)[0];
      const opts = {
        canEnterBuildingTile: this.canEnterBuildingTile,
        allowBuildingIds: new Set([myCap.id, cand.targetCap.id]),
        isTileBlocked: this.isBlockedFromCapitalCarrierRoad,
      };
      const testPath = findPathWorld(this.map, spotFrom.wx, spotFrom.wz, spotTo.wx, spotTo.wz, opts);
      if (testPath.reachable) {
        chosen = cand;
        break;
      }
      this.tryAiBuildBridgeToward(nation, cand.targetCap);
      const retest = findPathWorld(this.map, spotFrom.wx, spotFrom.wz, spotTo.wx, spotTo.wz, opts);
      if (retest.reachable) {
        chosen = cand;
        break;
      }
    }
    if (!chosen) return false;

    // 性格に応じた守り人数を残して出陣
    const sendCount = mySoldiers.length - mod.garrisonKeep;
    if (sendCount <= 0) return false;

    const targetBlds = this.buildings
      .filter((b) => b.nationId === chosen.targetNation.id && b.type !== 'capital')
      .map((b) => b.id);
    targetBlds.push(chosen.targetCap.id);

    nation.invasionActive = true;
    nation.invasionTargetNationId = chosen.targetNation.id;
    nation.invasionTargetIds = targetBlds;
    nation.cooldownUntilDay = dayIndex + GAME_CONFIG.ai.invasionCooldownDays;
    nation.lastActionText = `${chosen.targetNation.name}へ${sendCount}名で侵略`;

    for (let i = 0; i < sendCount; i++) {
      mySoldiers[i].isDeployed = true;
      mySoldiers[i].isSleepingInside = false;
      mySoldiers[i].isSleepingOutside = false;
      mySoldiers[i].rig.root.visible = true;
      mySoldiers[i].status = '進軍中';
      this.clearCitizenRoute(mySoldiers[i]);
    }

    // 仕様書7：他国出陣時も陣形を選んで決戦へ
    const aiFormations: FormationType[] = ['line', 'wedge', 'crane'];
    const atkForm = aiFormations[Math.floor(Math.random() * aiFormations.length)];
    nation.attackFormation = atkForm;

    if (chosen.targetNation.id === 0) {
      gameAudio.playError();
      this.showToast(`警告：${nation.name}が自国へ${sendCount}名で侵略を開始しました！`, 'error');
    } else {
      this.showToast(`${nation.name}が${chosen.targetNation.name}へ侵略を開始しました。`, 'info');
    }
    this.notifyAiWorldEvent(
      '開戦・侵攻',
      `${nation.name}が${chosen.targetNation.name}へ${sendCount}名で侵攻を開始`
    );
    this.tryStartPitchedBattle(nation.id, chosen.targetNation.id, chosen.targetCap, atkForm);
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
      this.clearActiveBattle();
      this.showToast(`${atkName}が決戦に勝利し、目標建物へ進軍します！`, 'success');
      this.snapshotDirty = true;
      return;
    }
    if (attackers.length === 0) {
      const atkNat = this.nations.find((n) => n.id === b.attackerNationId);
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
        gameAudio.playComplete(true);
        this.showToast('両軍が開戦しました！', 'info');
        this.snapshotDirty = true;
      }
    }
  }

  private stepBattleSoldierAi(c: CitizenActor, battle: ActiveBattleState, dtSim: number, dtHours: number): void {
    const isAtk = c.battleRole === 'attacker';
    const slots = isAtk ? battle.attackerSlots : battle.defenderSlots;
    const slot = slots.get(c.id);
    const wCfg = GAME_CONFIG.weapons[c.weaponType];
    const atkMotion: HumanMotion =
      c.weaponType === 'sword' ? 'attack_sword' : c.weaponType === 'bow' ? 'attack_bow' : 'attack_spear';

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
    const foodUsePerDay =
      pop * GAME_CONFIG.economy.foodConsumedPerPopPerDay +
      soldiers * GAME_CONFIG.economy.foodConsumedPerSoldierPerDay;
    const hCap = this.getNationHousingCap(nation.id);
    const anyFull = myBlds.some((b) => b.completed && b.storedAmount >= GAME_CONFIG.economy.buildingStorageCap);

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

  private async requestAiStrategicPlan(
    reason: AiCallReason,
    detailText: string,
    dayIndex: number
  ): Promise<void> {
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
      reason,
      detailText,
      nations: livingEnemies.map((n) => {
        const myBlds = this.buildings.filter((b) => b.nationId === n.id);
        const territory = this.map ? this.map.tiles.reduce((acc, t) => acc + (t.nationId === n.id ? 1 : 0), 0) : 0;
        return {
          id: n.id,
          name: n.name,
          personality: n.personality ?? '内政重視',
          resources: {
            gold: Math.floor(n.resources?.gold ?? 0),
            food: Math.floor(n.resources?.food ?? 0),
            wood: Math.floor(n.resources?.wood ?? 0),
            stone: Math.floor(n.resources?.stone ?? 0),
          },
          population: this.citizens.filter((c) => c.nationId === n.id).length,
          soldiers: this.citizens.filter((c) => c.nationId === n.id && c.job === 'soldier').length,
          territorySize: territory,
          invasionActive: Boolean(n.invasionActive),
          buildings: myBlds.map((b) => b.type),
          lastAction: n.lastActionText ?? '待機',
        };
      }),
      playerSummary: {
        population: this.getPlayerPopulationCount(),
        soldiers: this.getPlayerSoldiersCount(),
        territorySize: this.map ? this.map.tiles.reduce((acc, t) => acc + (t.nationId === 0 ? 1 : 0), 0) : 0,
        invasionActive: this.invasionActive,
        resources: {
          gold: Math.floor(this.resources.gold),
          food: Math.floor(this.resources.food),
          wood: Math.floor(this.resources.wood),
          stone: Math.floor(this.resources.stone),
        },
        buildings: this.buildings.filter((b) => b.nationId === 0).map((b) => b.type),
      },
      recentEvents: this.recentWorldEvents.slice(0, 8),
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
        rawPlans?: unknown;
        error?: string;
      } | null;

      if (!resp.ok || !json?.ok || !Array.isArray(json.rawPlans)) {
        const errMsg = this.sanitizeClientText(
          json?.error ?? `サーバー応答エラー（HTTP ${resp.status}）`,
          200
        );
        const fallbackPlans = livingEnemies.map((n) => {
          const p = this.buildFallbackNationPlan(n, dayIndex);
          this.applyAiPlanToNation(n, p);
          return p;
        });
        this.pushAiHistoryEntry({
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
          plans: fallbackPlans,
        });
        return;
      }

      // 返事をゲーム側で厳密検証し、不正値は絶対に使わない
      const validActions = new Set<AiPlannedAction>([
        'build_farm',
        'build_lumber',
        'build_quarry',
        'build_warehouse',
        'build_barracks',
        'build_house',
        'build_bridge',
        'train_soldier',
        'rally',
        'launch_invasion',
        'idle',
      ]);
      const aliveNationIds = new Set(this.nations.filter((n) => !n.defeated).map((n) => n.id));
      const rawByNation = new Map<number, Record<string, unknown>>();
      let invalidCount = 0;

      for (const item of json.rawPlans) {
        if (!item || typeof item !== 'object') {
          invalidCount++;
          continue;
        }
        const rec = item as Record<string, unknown>;
        const nid = typeof rec.nationId === 'number' && Number.isInteger(rec.nationId) ? rec.nationId : -1;
        if (!livingEnemies.some((n) => n.id === nid) || rawByNation.has(nid)) {
          invalidCount++;
          continue;
        }
        rawByNation.set(nid, rec);
      }

      const finalPlans: AiNationPlan[] = [];
      for (const nation of livingEnemies) {
        const fb = this.buildFallbackNationPlan(nation, dayIndex);
        const raw = rawByNation.get(nation.id);
        if (!raw) {
          invalidCount++;
          const note = 'AIの返答にこの国の項目がなかったため予備ルールを適用しました。';
          const p: AiNationPlan = { ...fb, validationNote: note };
          this.applyAiPlanToNation(nation, p);
          finalPlans.push(p);
          continue;
        }

        const notes: string[] = [];
        let actionQueue: AiPlannedAction[] = [];
        if (Array.isArray(raw.actionQueue)) {
          for (const entry of raw.actionQueue) {
            if (typeof entry === 'string' && validActions.has(entry as AiPlannedAction)) {
              if (actionQueue.length < GAME_CONFIG.ai.planMaxSteps) {
                actionQueue.push(entry as AiPlannedAction);
              }
            } else {
              invalidCount++;
              notes.push('行動キュー内の不正項目を除外');
            }
          }
        } else if (typeof raw.nextAction === 'string' && validActions.has(raw.nextAction as AiPlannedAction)) {
          actionQueue = [raw.nextAction as AiPlannedAction];
        }

        if (actionQueue.length === 0) {
          invalidCount++;
          actionQueue = fb.actionQueue ? [...fb.actionQueue] : [fb.plannedAction];
          notes.push('行動リストが不足または不正のため予備ルールで補完');
        }

        let targetId: number | null = null;
        if (raw.invasionTargetNationId === null || raw.invasionTargetNationId === undefined) {
          targetId = null;
        } else if (
          typeof raw.invasionTargetNationId === 'number' &&
          Number.isInteger(raw.invasionTargetNationId) &&
          raw.invasionTargetNationId !== nation.id &&
          aliveNationIds.has(raw.invasionTargetNationId)
        ) {
          targetId = raw.invasionTargetNationId;
        } else {
          invalidCount++;
          notes.push('侵攻対象IDが不正のため無効化');
          targetId = null;
        }

        const strategySummary = this.sanitizeClientText(raw.strategySummary, 90);
        const reasonText = this.sanitizeClientText(raw.reason, 110);
        const safeStrategy = strategySummary || fb.strategySummary;
        const safeReason = reasonText || fb.reason;
        if (!strategySummary || !reasonText) {
          invalidCount++;
          notes.push('方針または理由の文が空のため補完');
        }

        const actionQueueLabels = actionQueue.map((a) => GAME_CONFIG.ai.actionLabels[a] ?? a);
        const plannedAction = actionQueue[0] ?? 'idle';

        const plan: AiNationPlan = {
          nationId: nation.id,
          nationName: nation.name,
          personality: nation.personality ?? '内政重視',
          strategySummary: safeStrategy,
          plannedAction,
          plannedActionLabel: actionQueueLabels[0] ?? (GAME_CONFIG.ai.actionLabels[plannedAction] ?? plannedAction),
          actionQueue,
          actionQueueLabels,
          invasionTargetNationId: targetId,
          reason: safeReason,
          validationNote: notes.length > 0 ? notes.join('／') : undefined,
        };
        this.applyAiPlanToNation(nation, plan);
        finalPlans.push(plan);
      }

      const status: AiCallResultStatus = invalidCount > 0 ? 'partial' : 'success';
      this.pushAiHistoryEntry({
        realTimestampMs: Date.now(),
        inGameDateText,
        dayIndex,
        reason,
        detailText,
        status,
        usedFallback: false,
        modelName: json.model ?? GAME_CONFIG.ai.model,
        invalidCount,
        plans: finalPlans,
      });
    } catch (err) {
      const errMsg = this.sanitizeClientText(
        err instanceof Error ? err.message : '通信に失敗したため予備ルールで動作しました。',
        200
      );
      const fallbackPlans = livingEnemies.map((n) => {
        const p = this.buildFallbackNationPlan(n, dayIndex);
        this.applyAiPlanToNation(n, p);
        return p;
      });
      this.pushAiHistoryEntry({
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
        plans: fallbackPlans,
      });
    } finally {
      this.aiCallInFlight = false;
      this.snapshotDirty = true;
    }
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
      build_warehouse: 'warehouse',
      build_barracks: 'barracks',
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
        const existing = this.buildings.filter((b) => b.nationId === nation.id && b.type === buildType).length;
        const capLimit = buildType === 'barracks' ? 2 : buildType === 'warehouse' ? 3 : 4;
        if (existing >= capLimit) {
          advanceStep();
          continue;
        }
        if (this.tryAiBuildStructure(nation, buildType)) {
          advanceStep();
          return true;
        }
        const woodCost = GAME_CONFIG.buildings[buildType].cost.wood ?? 0;
        if (nation.resources.wood < woodCost) {
          nation.lastActionText = `${GAME_CONFIG.buildings[buildType].shortName}用の木を貯蓄`;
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
    if (
      recruits > nation.trainingQueue.length &&
      nation.resources.food >= GAME_CONFIG.military.foodCost
    ) {
      nation.resources.food -= GAME_CONFIG.military.foodCost;
      const wt = GAME_CONFIG.weaponOrder[soldiers % GAME_CONFIG.weaponOrder.length];
      nation.trainingQueue.push({
        id: `aitr_${this.trainingSeq++}`,
        weapon: wt,
        buildingId: barrack.id,
        remainingHours: GAME_CONFIG.military.trainHours,
        totalHours: GAME_CONFIG.military.trainHours,
      });
      nation.lastActionText = `${GAME_CONFIG.weapons[wt].name}兵を訓練開始`;
      return true;
    }
    return false;
  }

  private stepAiNations(dtHours: number, dayIndex: number): void {
    if (!this.map) return;
    for (const nation of this.nations) {
      if (nation.isPlayer || nation.defeated) continue;
      if (!nation.resources) nation.resources = { ...GAME_CONFIG.economy.initialResources };
      if (!nation.trainingQueue) nation.trainingQueue = [];
      if (!nation.immigrantQueue) nation.immigrantQueue = [];
      const caps = this.getNationStorageCaps(nation.id);
      const pop = this.citizens.filter((c) => c.nationId === nation.id).length;
      const recruits = this.citizens.filter((c) => c.nationId === nation.id && c.job === 'recruit').length;
      const soldiers = this.citizens.filter((c) => c.nationId === nation.id && c.job === 'soldier').length;
      const capBld = this.buildings.find((b) => b.nationId === nation.id && b.type === 'capital' && b.completed);

      // 建設進行 & 宮廷直接木生産 & 木再生
      for (const b of this.buildings) {
        if (b.nationId !== nation.id) continue;
        if (!b.completed) {
          b.progressHours += dtHours;
          if (b.progressHours >= b.totalBuildHours) {
            b.completed = true;
            const oldM = this.buildingMeshes.get(b.id);
            if (oldM) {
              const pos = oldM.position.clone();
              const rot = oldM.rotation.y;
              disposeGroupGeometries(oldM);
              this.buildingGroup.remove(oldM);
              const palette = GAME_CONFIG.nations[nation.id] ?? GAME_CONFIG.nations[1];
              const built = buildVoxelBuilding(b.type, this.sharedMats, palette.bannerHex, palette.roofAccentHex);
              built.group.position.copy(pos);
              built.group.rotation.y = rot;
              this.tagBuildingMeshes(built.group, b.id);
              b.soldierSpots = built.soldierSpots;
              this.buildingGroup.add(built.group);
              this.buildingMeshes.set(b.id, built.group);
            }
            this.rescueTrappedCitizens();
            for (const c of this.citizens) {
              this.clearCitizenRoute(c);
            }
            this.syncCitizenHomesAndJobs();
          }
          continue;
        }
        const cfg = GAME_CONFIG.buildings[b.type];
        if (b.type === 'capital' && cfg.production) {
          b.productionTimerHours += dtHours;
          if (b.productionTimerHours >= cfg.production.intervalHours) {
            b.productionTimerHours -= cfg.production.intervalHours;
            nation.resources[cfg.production.resource] = Math.min(
              caps[cfg.production.resource],
              nation.resources[cfg.production.resource] + cfg.production.amount
            );
          }
        }
        if (b.type === 'lumber' && this.terrainVisuals) {
          b.regrowthTimerHours += dtHours;
          if (b.regrowthTimerHours >= GAME_CONFIG.economy.treeRegrowthHours) {
            b.regrowthTimerHours -= GAME_CONFIG.economy.treeRegrowthHours;
            this.terrainVisuals.regrowOneTreeForLumber(b.id);
          }
        }
      }

      // 収支（他国もプレイヤーと同じく働き手＋荷運びの搬入のみで資源を増やす）
      const dayFrac = dtHours / 24;
      nation.resources.gold = Math.min(caps.gold, nation.resources.gold + pop * GAME_CONFIG.economy.goldProducedPerPopPerDay * dayFrac);
      nation.resources.food = Math.max(
        0,
        nation.resources.food -
          (pop * GAME_CONFIG.economy.foodConsumedPerPopPerDay +
            soldiers * GAME_CONFIG.economy.foodConsumedPerSoldierPerDay) *
            dayFrac
      );

      const hCap = this.getNationHousingCap(nation.id);
      // 他国も「移住者を招く」キュー完了で+1人（宮廷門外から登場）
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

      // 兵の訓練完了 → 雑兵（recruit）を兵士（soldier）に昇格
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

      // 1日1回の侵略判定
      this.tryAiLaunchInvasion(nation, dayIndex);

      // 1時間ごとに安全チェック → Gemini計画 → 予備ルール（仕様書6）の順で1つだけ実行
      if (this.totalGameHours - (nation.lastAiHour ?? 0) < GAME_CONFIG.ai.actionIntervalHours) continue;
      nation.lastAiHour = this.totalGameHours;

      const myBlds = this.buildings.filter((b) => b.nationId === nation.id);
      const countOf = (t: BuildingType) => myBlds.filter((b) => b.type === t).length;
      const foodUsePerDay =
        pop * GAME_CONFIG.economy.foodConsumedPerPopPerDay +
        soldiers * GAME_CONFIG.economy.foodConsumedPerSoldierPerDay;
      const maxSol = this.getNationMaxSoldiers(nation.id);
      const personality: AiPersonality = nation.personality ?? '内政重視';
      const mod = GAME_CONFIG.ai.personalityModifiers[personality];
      const targetSoldiers = Math.min(
        maxSol,
        Math.max(
          1,
          Math.min(
            pop - 1,
            GAME_CONFIG.ai.initialSoldierTarget + dayIndex * GAME_CONFIG.ai.soldierTargetPerDay + mod.soldierBonus
          )
        )
      );
      const myCarriers = this.citizens.filter((c) => c.nationId === nation.id && c.job === 'carrier').length;
      const anyStoredReady = myBlds.some((b) => b.completed && b.storedAmount >= 12);

      // 1. 食糧収支不足 → 農場を建てるか農夫を割り当て（最優先安全弁）
      if (nation.resources.food < Math.max(24, foodUsePerDay * 1.4)) {
        const idle = this.citizens.find((c) => c.nationId === nation.id && c.job === 'unemployed');
        const farmers = this.citizens.filter((c) => c.nationId === nation.id && c.job === 'farmer').length;
        if (idle && farmers < countOf('farm') * GAME_CONFIG.economy.maxWorkersPerBuilding) {
          this.applyJobProfile(idle, 'farmer');
          this.syncCitizenHomesAndJobs();
          nation.lastActionText = '農夫を割当';
          continue;
        }
        if (this.tryAiBuildStructure(nation, 'farm')) continue;
      }
      // 2. 木が不足 → 伐採所を建てるか木こりを割り当て
      if (nation.resources.wood < 40) {
        const idle = this.citizens.find((c) => c.nationId === nation.id && c.job === 'unemployed');
        const lumbers = this.citizens.filter((c) => c.nationId === nation.id && c.job === 'lumberjack').length;
        if (idle && lumbers < countOf('lumber') * GAME_CONFIG.economy.maxWorkersPerBuilding) {
          this.applyJobProfile(idle, 'lumberjack');
          this.syncCitizenHomesAndJobs();
          nation.lastActionText = '木こりを割当';
          continue;
        }
        if (countOf('lumber') < 2 && this.tryAiBuildStructure(nation, 'lumber')) continue;
      }
      // 3（運搬・貯蔵安全弁）. 貯蔵があり荷運び不在または満杯 → 荷運び増員／倉庫建設
      const anyFull = myBlds.some(
        (b) => b.completed && b.storedAmount >= GAME_CONFIG.economy.buildingStorageCap
      );
      if ((anyStoredReady && myCarriers === 0) || anyFull || nation.resources.wood >= caps.wood - 5 || nation.resources.food >= caps.food - 5) {
        const idle = this.citizens.find((c) => c.nationId === nation.id && c.job === 'unemployed');
        if ((anyFull || myCarriers < 2) && idle) {
          this.applyJobProfile(idle, 'carrier');
          this.syncCitizenHomesAndJobs();
          nation.lastActionText = '荷運びを割当';
          continue;
        }
        if (this.tryAiBuildStructure(nation, 'warehouse')) continue;
      }

      // Gemini AI（または予備ルール）で策定された計画を優先実行
      if (this.tryExecuteAiPlannedAction(nation, dayIndex, pop, recruits, soldiers, maxSol)) {
        continue;
      }

      // 4. 人口が上限 → 民家を建てる。空きがあり食糧に余裕があれば移住者を招く
      if (pop >= hCap) {
        if (this.tryAiBuildStructure(nation, 'house')) continue;
        nation.lastActionText = '民家用の木を貯蓄';
        continue;
      } else if (
        pop + nation.immigrantQueue.length < hCap &&
        pop < targetSoldiers + 5 &&
        nation.resources.food >= GAME_CONFIG.economy.aiImmigrantFoodMargin
      ) {
        nation.resources.food -= GAME_CONFIG.economy.immigrantFoodCost;
        nation.immigrantQueue.push({
          id: `aiim_${this.trainingSeq++}`,
          remainingHours: GAME_CONFIG.economy.immigrantHours,
          totalHours: GAME_CONFIG.economy.immigrantHours,
        });
        nation.lastActionText = '移住者を招待';
        continue;
      }
      // 5. 兵が目標数より少ない → 兵舎建設・雑兵割当・訓練
      if (soldiers + nation.trainingQueue.length < targetSoldiers) {
        if (this.tryAiTrainOrRecruit(nation, recruits, soldiers, maxSol)) continue;
      }
      // 6. すべて満たした → 石切場などを増やす
      if (countOf('quarry') < 1 && this.tryAiBuildStructure(nation, 'quarry')) continue;
      nation.lastActionText = '資源を貯蓄';
    }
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
    this.periodicRescueTimerHours += dtHours;
    if (this.periodicRescueTimerHours >= 0.2) {
      this.periodicRescueTimerHours = 0;
      this.rescueTrappedCitizens();
    }
    const dayIndex = Math.floor(this.totalGameHours / 24);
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
    this.stepAiNations(dtHours, dayIndex);
    this.stepActiveBattle(dtHours);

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
    for (const b of this.buildings) {
      if (b.nationId !== 0) continue;
      if (!b.completed) {
        b.progressHours += dtHours;
        if (b.progressHours >= b.totalBuildHours) {
          b.completed = true;
          b.progressHours = b.totalBuildHours;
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
              GAME_CONFIG.nations[0].roofAccentHex
            );
            built.group.position.copy(pos);
            built.group.rotation.y = rot;
            this.tagBuildingMeshes(built.group, b.id);
            b.soldierSpots = built.soldierSpots;
            this.buildingGroup.add(built.group);
            this.buildingMeshes.set(b.id, built.group);
            this.popAnimations.set(b.id, 0);
          }
          this.rescueTrappedCitizens();
          for (const c of this.citizens) {
            this.clearCitizenRoute(c);
          }
          this.syncCitizenHomesAndJobs();
          gameAudio.playComplete(false);
          this.showToast(`${GAME_CONFIG.buildings[b.type].name}が完成しました。`, 'success');
          this.snapshotDirty = true;
        }
        continue;
      }

      const cfg = GAME_CONFIG.buildings[b.type];
      const halfPenalty = b.hp <= b.maxHp * 0.5 ? 0.5 : 1.0;

      if (b.type === 'capital' && cfg.production) {
        b.productionTimerHours += dtHours * halfPenalty;
        while (b.productionTimerHours >= cfg.production.intervalHours) {
          b.productionTimerHours -= cfg.production.intervalHours;
          this.resources[cfg.production.resource] = Math.min(
            caps[cfg.production.resource],
            this.resources[cfg.production.resource] + cfg.production.amount
          );
        }
      }

      // 伐採所ごとにゲーム内2時間で切った木が1本元の場所に再生（仕様書5）
      if (b.type === 'lumber' && this.terrainVisuals) {
        b.regrowthTimerHours += dtHours;
        if (b.regrowthTimerHours >= GAME_CONFIG.economy.treeRegrowthHours) {
          b.regrowthTimerHours -= GAME_CONFIG.economy.treeRegrowthHours;
          this.terrainVisuals.regrowOneTreeForLumber(b.id);
        }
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
    for (let i = 0; i < this.citizens.length; i++) {
      const cit = this.citizens[i];
      scratchCitizens.push(cit);
      this.activeCitizenSet.add(cit);
      if (cit.job === 'soldier') soldiersList.push(cit);
    }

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

    for (let ci = 0; ci < scratchCitizens.length; ci++) {
      const c = scratchCitizens[ci];
      if (!this.activeCitizenSet.has(c)) continue;

      if (c.attackCooldownSec > 0) c.attackCooldownSec = Math.max(0, c.attackCooldownSec - dtSim);
      if (c.attackAnimTimer > 0) c.attackAnimTimer = Math.max(0, c.attackAnimTimer - dtSim);

      // === 兵士の行動（決戦・出陣・迎撃すべて共通） ===
      if (c.job === 'soldier') {
        if (this.activeBattle && c.battleRole !== 'none') {
          this.stepBattleSoldierAi(c, this.activeBattle, dtSim, dtHours);
          continue;
        }
        const myNat = this.nations.find((n) => n.id === c.nationId);
        const isDeployedForce = c.isDeployed;
        const isDefending = c.nationId !== 0 && alertNationIds.has(c.nationId);
        const nationTargetBld =
          c.nationId === 0
            ? activeTargetBuilding
            : myNat?.invasionActive && myNat.invasionTargetIds && myNat.invasionTargetIds.length > 0
            ? buildingById.get(myNat.invasionTargetIds[0]) ?? null
            : null;

        if (isDeployedForce || isDefending) {
          c.isSleepingInside = false;
          c.isSleepingOutside = false;
          c.rig.root.visible = true;

          let nearestEnemy: CitizenActor | null = null;
          let nearestEnemyDist = Infinity;
          for (const other of soldiersList) {
            if (other.nationId === c.nationId || !this.activeCitizenSet.has(other)) continue;
            const d = Math.hypot(
              other.rig.root.position.x - c.rig.root.position.x,
              other.rig.root.position.z - c.rig.root.position.z
            );
            const aggro = isDeployedForce ? 9.5 : GAME_CONFIG.enemies.aggroRadius + 4;
            if (d < aggro && d < nearestEnemyDist) {
              nearestEnemyDist = d;
              nearestEnemy = other;
            }
          }

          const wCfg = GAME_CONFIG.weapons[c.weaponType];
          const atkMotion: HumanMotion =
            c.weaponType === 'sword'
              ? 'attack_sword'
              : c.weaponType === 'bow'
              ? 'attack_bow'
              : 'attack_spear';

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
              this.moveActorAlongRoute(c, ex, ez, GAME_CONFIG.citizens.soldierMoveSpeed, dtSim, dtHours);
              c.phase += dtSim * 9.5;
              c.rig.updateMotion(dtSim, 'walk', c.phase);
            }
            continue;
          }

          if (isDeployedForce && nationTargetBld) {
            const bc = this.getBuildingWorldCenter(nationTargetBld);
            const targetApproach =
              nationTargetBld.type === 'capital' && this.map
                ? getCapitalGateExteriorSpots(nationTargetBld, this.map.size)[0]
                : this.getBuildingDoorWorld(nationTargetBld);
            const edgeDist = this.getBuildingEdgeDistance(
              c.rig.root.position.x,
              c.rig.root.position.z,
              nationTargetBld
            );
            c.destination = GAME_CONFIG.buildings[nationTargetBld.type].name;
            const facing = Math.atan2(bc.wx - c.rig.root.position.x, bc.wz - c.rig.root.position.z);
            if (edgeDist <= wCfg.range) {
              c.status = '戦闘中';
              c.rig.root.rotation.y += normalizeAngle(facing - c.rig.root.rotation.y) * Math.min(1, dtSim * 12);
              if (c.attackCooldownSec <= 0) {
                this.performSoldierAttack(c, null, nationTargetBld);
              }
              c.phase += dtSim * (c.attackAnimTimer > 0 ? 5.2 : 2.2);
              c.rig.updateMotion(dtSim, c.attackAnimTimer > 0 ? atkMotion : 'attention', c.phase);
            } else {
              c.status = '進軍中';
              this.moveActorAlongRoute(
                c,
                targetApproach.wx,
                targetApproach.wz,
                GAME_CONFIG.citizens.soldierMoveSpeed,
                dtSim,
                dtHours,
                new Set([nationTargetBld.id]),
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
              if (this.isWalkableWorldPos(px, pz, undefined, false)) {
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
            const trainMotion: HumanMotion =
              c.weaponType === 'sword'
                ? 'attack_sword'
                : c.weaponType === 'bow'
                ? 'attack_bow'
                : 'attack_spear';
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
        if (homeBld) {
          const door = this.getBuildingDoorWorld(homeBld);
          c.rig.root.position.set(door.wx, homeBld.baseHeight, door.wz);
        }
        c.waitTimer = 0.2;
      }
      c.isSleepingOutside = false;
      c.rig.root.visible = true;

      // === 荷運び（自国の建物間・宮廷は扉前専用道で積み下ろし・持ち帰り完了まで継続） ===
      if (c.job === 'carrier' && (isWorkHours || carrierBusyLoading)) {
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
            } else {
              c.status = '輸送中';
              c.destination = `積込中（${GAME_CONFIG.buildings[src.type].shortName}）`;
              c.carrierWorkTimerHours += dtHours;
              c.phase += dtSim * 2.5;
              c.rig.updateMotion(dtSim, 'idle', c.phase);
              if (c.carrierWorkTimerHours >= c.carrierWorkTotalHours) {
                const res = src.storedResource;
                const space = Math.max(0, ownerCaps[res] - ownerRes[res]);
                const take = Math.min(c.carrierPendingAmount, Math.floor(src.storedAmount), space);
                if (take > 0) {
                  src.storedAmount -= take;
                  c.carryingResource = res;
                  c.carryingAmount = take;
                  c.rig.setCarrying(true);
                  c.carrierPhase = 'to_dest';
                } else {
                  c.carrierPhase = 'idle';
                }
                c.carrySourceId = null;
                c.carrierWorkTimerHours = 0;
                c.carrierWorkTotalHours = 0;
                c.carrierPendingAmount = 0;
                this.snapshotDirty = true;
              }
              continue;
            }
          }

          // B. 宮廷・倉庫で荷下ろし中（1個1分・時間外も保持して継続）
          if (c.carrierPhase === 'unloading') {
            const dest = c.carryDestId ? buildingById.get(c.carryDestId) ?? null : null;
            if (!dest || dest.nationId !== c.nationId || !c.carryingResource || c.carryingAmount <= 0) {
              c.carrierPhase = 'idle';
              c.carryDestId = null;
              c.carrierWorkTimerHours = 0;
              c.carrierWorkTotalHours = 0;
            } else {
              c.status = '輸送中';
              c.destination = `荷下ろし中（${GAME_CONFIG.buildings[dest.type].shortName}）`;
              c.carrierWorkTimerHours += dtHours;
              c.phase += dtSim * 2.5;
              c.rig.updateMotion(dtSim, 'carry', c.phase);
              if (c.carrierWorkTimerHours >= c.carrierWorkTotalHours) {
                const res = c.carryingResource;
                const space = Math.max(0, ownerCaps[res] - ownerRes[res]);
                const deposit = Math.min(space, c.carryingAmount);
                ownerRes[res] += deposit;
                c.carryingAmount = 0;
                c.carryingResource = null;
                c.carryDestId = null;
                c.carrierPhase = 'idle';
                c.carrierWorkTimerHours = 0;
                c.carrierWorkTotalHours = 0;
                c.rig.setCarrying(false);
                this.snapshotDirty = true;
              }
              continue;
            }
          }

          // C. 荷物を持って自国の宮廷・倉庫へ移動中
          if (c.carryingAmount > 0 && c.carryingResource) {
            c.carrierPhase = 'to_dest';
            let dest = c.carryDestId ? buildingById.get(c.carryDestId) ?? null : null;
            if (!dest || dest.nationId !== c.nationId || (dest.type !== 'capital' && dest.type !== 'warehouse')) {
              let bestDist = Infinity;
              for (const b of this.buildings) {
                if (b.nationId !== c.nationId || !b.completed) continue;
                if (b.type !== 'capital' && b.type !== 'warehouse') continue;
                const dd = b.type === 'capital' ? this.getCapitalCarrierRoadWorld(b) : this.getBuildingDoorWorld(b);
                const d = Math.hypot(dd.wx - c.rig.root.position.x, dd.wz - c.rig.root.position.z);
                if (d < bestDist) {
                  bestDist = d;
                  dest = b;
                }
              }
              c.carryDestId = dest?.id ?? null;
            }
            if (dest) {
              c.status = '輸送中';
              const dc = dest.type === 'capital' ? this.getCapitalCarrierRoadWorld(dest) : this.getBuildingDoorWorld(dest);
              const mv = this.moveActorAlongRoute(
                c,
                dc.wx,
                dc.wz,
                carrySpeed,
                dtSim,
                dtHours,
                new Set([dest.id]),
                true
              );
              if (!mv.reachable) {
                c.destination = `移動不可：${c.routeUnreachableReason ?? '到達不能'}`;
              } else {
                c.destination = `${GAME_CONFIG.buildings[dest.type].shortName}へ搬入`;
                if (mv.distToGoal < 0.78) {
                  c.carrierPhase = 'unloading';
                  c.carrierWorkTimerHours = 0;
                  c.carrierWorkTotalHours = Math.max(unitHours, c.carryingAmount * unitHours);
                  c.destination = `荷下ろし中（${GAME_CONFIG.buildings[dest.type].shortName}）`;
                  this.snapshotDirty = true;
                }
              }
              c.phase += dtSim * 9.2;
              c.rig.updateMotion(dtSim, mv.reachable ? 'carry' : 'idle', c.phase);
              continue;
            }
          } else {
            // D. 自国の作業場から集荷先を探す・向かう
            let src = c.carrySourceId ? buildingById.get(c.carrySourceId) ?? null : null;
            if (!src || src.nationId !== c.nationId || !src.storedResource || src.storedAmount <= 0) {
              let bestAmount = 0;
              src = null;
              for (const b of this.buildings) {
                if (b.nationId !== c.nationId || !b.completed || !b.storedResource || b.storedAmount <= 0) continue;
                if (ownerCaps[b.storedResource] - ownerRes[b.storedResource] <= 0) continue;
                if (b.storedAmount > bestAmount) {
                  bestAmount = b.storedAmount;
                  src = b;
                }
              }
              c.carrySourceId = src?.id ?? null;
            }
            if (src && src.storedResource) {
              c.carrierPhase = 'to_src';
              c.status = '輸送中';
              const sc = src.type === 'capital' ? this.getCapitalCarrierRoadWorld(src) : this.getBuildingDoorWorld(src);
              const mv = this.moveActorAlongRoute(
                c,
                sc.wx,
                sc.wz,
                carrySpeed,
                dtSim,
                dtHours,
                new Set([src.id]),
                true
              );
              if (!mv.reachable) {
                c.destination = `移動不可：${c.routeUnreachableReason ?? '到達不能'}`;
                c.carrySourceId = null;
              } else {
                c.destination = `${GAME_CONFIG.buildings[src.type].shortName}へ集荷`;
                if (mv.distToGoal < 0.78) {
                  const res = src.storedResource;
                  const space = Math.max(0, ownerCaps[res] - ownerRes[res]);
                  const take = Math.min(GAME_CONFIG.economy.carrierMaxLoad, Math.floor(src.storedAmount), space);
                  if (take > 0) {
                    c.carrierPhase = 'loading';
                    c.carrierPendingAmount = take;
                    c.carrierWorkTimerHours = 0;
                    c.carrierWorkTotalHours = Math.max(unitHours, take * unitHours);
                    c.destination = `積込中（${GAME_CONFIG.buildings[src.type].shortName}）`;
                    this.snapshotDirty = true;
                  } else {
                    c.carrySourceId = null;
                    c.carrierPhase = 'idle';
                  }
                }
              }
              c.phase += dtSim * 9.0;
              c.rig.updateMotion(dtSim, mv.reachable ? 'walk' : 'idle', c.phase);
              continue;
            } else {
              c.carrierPhase = 'idle';
            }
          }
        }
      }

      // === 農夫・木こり・石工の現地作業→持ち帰り納品（仕様書6：最大20個携行・17時帰還・満杯待機） ===
      if (workBld && isWorkHours && (c.job === 'farmer' || c.job === 'lumberjack' || c.job === 'miner')) {
        c.status = '勤務中';
        const door = this.getBuildingDoorWorld(workBld);
        const halfPenalty = workBld.hp <= workBld.maxHp * 0.5 ? 0.5 : 1.0;
        const maxCarry = GAME_CONFIG.economy.workerCarryMax;
        const mustReturnNow = c.workCarryAmount >= maxCarry || (isWorkerReturnHour && c.workCarryAmount > 0);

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
            const space = Math.max(0, GAME_CONFIG.economy.buildingStorageCap - workBld.storedAmount);
            if (space <= 0) {
              // 貯蔵満杯：持ったまま作業場で待つ（捨てない）
              c.destination = `満杯待機（携行${c.workCarryAmount}）`;
              c.phase += dtSim * 2.0;
              c.rig.updateMotion(dtSim, 'carry', c.phase);
              continue;
            }
            const deposit = Math.min(space, c.workCarryAmount);
            workBld.storedResource = c.workCarryResource;
            workBld.storedAmount += deposit;
            c.workCarryAmount -= deposit;
            if (c.workCarryAmount <= 0) {
              c.workCarryResource = null;
              c.workCarryAmount = 0;
              c.workPhase = 'idle';
              c.rig.setCarrying(false);
            }
            c.workTargetId = null;
            this.snapshotDirty = true;
          }
          c.phase += dtSim * 9.0;
          c.rig.updateMotion(dtSim, 'carry', c.phase);
          continue;
        }

        // 17時以降は新しい採取に出ず作業場で待機
        if (isWorkerReturnHour) {
          c.workPhase = 'idle';
          c.workTargetId = null;
          c.destination = '終業待機';
          c.phase += dtSim * 2.0;
          c.rig.updateMotion(dtSim, 'idle', c.phase);
          continue;
        }

        // 満杯なら建物前で待機
        if (workBld.storedAmount >= GAME_CONFIG.economy.buildingStorageCap && c.workCarryAmount <= 0) {
          c.workPhase = 'idle';
          c.workTargetId = null;
          c.destination = '貯蔵満杯（待機）';
          c.phase += dtSim * 2.0;
          c.rig.updateMotion(dtSim, 'idle', c.phase);
          continue;
        }

        // 2. 作業対象の選定・予約（木こり＆石工は他人と被らない）
        if (c.workPhase === 'idle') {
          if (c.job === 'lumberjack' && this.terrainVisuals) {
            const reserved = this.getReservedWorkTargetIds(c.id);
            const tree = this.terrainVisuals.findNearestTree(
              workBld.originX,
              workBld.originZ,
              workBld.size,
              GAME_CONFIG.economy.lumberChopRadius,
              reserved
            );
            if (!tree) {
              c.destination = '周囲に木なし（待機）';
              c.phase += dtSim * 2.0;
              c.rig.updateMotion(dtSim, 'idle', c.phase);
              continue;
            }
            c.workTargetId = tree.id;
            const adj = this.findWalkableAdjacentSpot(tree.wx, tree.wz, false);
            c.workTargetX = adj.wx;
            c.workTargetZ = adj.wz;
            c.workPhase = 'to_site';
            c.workProgressHours = 0;
            this.clearCitizenRoute(c);
          } else if (c.job === 'miner' && this.terrainVisuals) {
            const reserved = this.getReservedWorkTargetIds(c.id);
            const rock = this.terrainVisuals.findNearestRock(
              workBld.originX,
              workBld.originZ,
              workBld.size,
              GAME_CONFIG.economy.quarryRadius,
              reserved
            );
            if (!rock) {
              c.destination = '周囲に岩なし（待機）';
              c.phase += dtSim * 2.0;
              c.rig.updateMotion(dtSim, 'idle', c.phase);
              continue;
            }
            c.workTargetId = rock.id;
            const adj = this.findWalkableAdjacentSpot(rock.wx, rock.wz, false);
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

        // 4. 現地で30分間作業 → 最大20個まで携行し、20個または17時で帰還
        if (c.workPhase === 'working') {
          const motion: HumanMotion =
            c.job === 'lumberjack' ? 'chop' : c.job === 'miner' ? 'mine' : 'farm';
          c.destination =
            c.job === 'lumberjack'
              ? `伐採中（携行${c.workCarryAmount}/${maxCarry}）`
              : c.job === 'miner'
              ? `採石中（携行${c.workCarryAmount}/${maxCarry}）`
              : '農作業中';
          c.workProgressHours += dtHours * halfPenalty;
          c.phase += dtSim * 3.0;
          c.rig.updateMotion(dtSim, motion, c.phase);

          const requiredHours =
            c.job === 'lumberjack'
              ? GAME_CONFIG.economy.lumberChopHours
              : c.job === 'miner'
              ? GAME_CONFIG.economy.quarryMineHours
              : GAME_CONFIG.economy.farmWorkHours;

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
                c.workCarryAmount = Math.min(maxCarry, c.workCarryAmount + GAME_CONFIG.economy.lumberWoodPerTree);
                c.workPhase = c.workCarryAmount >= maxCarry || isWorkerReturnHour ? 'returning' : 'idle';
              } else {
                c.workPhase = 'idle';
              }
            } else if (c.job === 'miner') {
              c.workTargetId = null;
              c.workCarryResource = 'stone';
              c.workCarryAmount = Math.min(maxCarry, c.workCarryAmount + GAME_CONFIG.economy.quarryStonePerTrip);
              c.workPhase = c.workCarryAmount >= maxCarry || isWorkerReturnHour ? 'returning' : 'idle';
            } else {
              c.workCarryResource = 'food';
              c.workCarryAmount = GAME_CONFIG.economy.farmFoodPerTrip;
              c.workPhase = 'returning';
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
        const hc = this.getBuildingDoorWorld(homeBld);
        anchorX = hc.wx;
        anchorZ = hc.wz + 0.55;
      } else if (ownCapBld && this.map) {
        c.destination = '宮廷の門外';
        const gateSpots = getCapitalGateExteriorSpots(ownCapBld, this.map.size).filter((sp) =>
          this.isWalkableWorldPos(sp.wx, sp.wz, undefined, false)
        );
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
          const rx = anchorX + (Math.random() - 0.5) * 4.2;
          const rz = anchorZ + (Math.random() - 0.5) * 3.4;
          if (this.isWalkableWorldPos(rx, rz, undefined, c.job === 'carrier')) {
            c.targetX = rx;
            c.targetZ = rz;
          } else {
            c.targetX = anchorX;
            c.targetZ = anchorZ;
          }
          c.headYawTarget = 0;
        }
      } else {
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
          c.waitTimer = 1.4 + Math.random() * 2.2;
          c.headYawTarget = (Math.random() * 2 - 1) * HEAD_MAX_YAW_RAD * 0.85;
        } else {
          c.phase += dtSim * 8.5;
          c.headYaw = THREE.MathUtils.damp(c.headYaw, 0, 5.0, dtSim);
          c.rig.setHeadYaw(c.headYaw);
          c.rig.updateMotion(dtSim, 'walk', c.phase);
        }
      }
    }

    this.applyCitizenSeparation(dtSim);

    // 3. 人口・兵の連続収支
    const pop = this.getPlayerPopulationCount();
    const soldiers = this.getPlayerSoldiersCount();
    const dayFraction = dtHours / 24;
    const goldGain = pop * GAME_CONFIG.economy.goldProducedPerPopPerDay * dayFraction;
    const foodUse =
      (pop * GAME_CONFIG.economy.foodConsumedPerPopPerDay +
        soldiers * GAME_CONFIG.economy.foodConsumedPerSoldierPerDay) *
      dayFraction;

    this.resources.gold = Math.min(caps.gold, this.resources.gold + goldGain);
    this.resources.food = Math.max(0, this.resources.food - foodUse);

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
          gameAudio.playComplete(false);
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
          gameAudio.playTrainDone();
          this.showToast(
            `${GAME_CONFIG.weapons[done.weapon].name}兵1名の訓練が完了しました。`,
            'success'
          );
        }
        this.snapshotDirty = true;
      }
    }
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

    if (this.screen === 'title') {
      // タイトル画面の穏やかな待機アニメーション
      for (const c of this.citizens) {
        c.phase += dtReal * 2.0;
        c.rig.updateMotion(dtReal, c.job === 'soldier' ? 'attention' : 'idle', c.phase);
      }
      return;
    }

    // 速度倍率に応じて固定時間刻みで複数回更新（停止時は完全停止！）
    const speedMul =
      this.screen === 'playing' && !this.victory && this.hasPlayerCapital()
        ? GAME_CONFIG.time.speeds[this.speedIndex]
        : 0;

    if (speedMul > 0) {
      const fixedStep = GAME_CONFIG.simulation.fixedStepSec;
      this.simAccumulator += dtReal * speedMul;
      let steps = 0;
      const maxSteps = GAME_CONFIG.simulation.maxSubstepsPerFrame;
      while (this.simAccumulator >= fixedStep && steps < maxSteps) {
        const dtHours = fixedStep / this.realSecondsPerGameHour;
        this.stepSimulation(fixedStep, dtHours);
        this.simAccumulator -= fixedStep;
        steps++;
      }
      if (steps >= maxSteps && this.simAccumulator > fixedStep * 4) {
        this.simAccumulator = fixedStep * 2;
      }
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
      } else {
        this.selectionRing.visible = false;
      }
    } else {
      this.selectionRing.visible = false;
    }

    if (this.selectedBuildingId) {
      const sb = this.buildingByIdMap.get(this.selectedBuildingId);
      if (sb) {
        const bc = this.getBuildingWorldCenter(sb);
        this.buildingSelRing.visible = true;
        this.buildingSelRing.position.set(bc.wx, sb.baseHeight + 0.06, bc.wz);
        this.buildingSelRing.scale.set(sb.size + 0.14, 1, sb.size + 0.14);
        (this.buildingSelRing.material as THREE.LineBasicMaterial).color.setHex(
          sb.nationId === 0 ? 0xfacc15 : 0xef4444
        );
      } else {
        this.buildingSelRing.visible = false;
      }
    } else {
      this.buildingSelRing.visible = false;
    }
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
        ? 0xcfe2ec
        : cal.season === '夏'
        ? 0xbfdcf0
        : cal.season === '秋'
        ? 0xdfd3c3
        : 0xd0d9e3;

    const keyframes = [
      { h: 0.0, sky: 0x18233a, sun: 0x7392cb, sunI: 0.56, hemiI: 0.42, envI: 0.34, tintW: 0.28 },
      { h: 4.5, sky: 0x263252, sun: 0x869fd4, sunI: 0.64, hemiI: 0.46, envI: 0.38, tintW: 0.26 },
      { h: 6.0, sky: 0xd8886a, sun: 0xffb376, sunI: 1.18, hemiI: 0.62, envI: 0.68, tintW: 0.22 },
      { h: 8.2, sky: daySky, sun: 0xfff3d8, sunI: 1.74, hemiI: 0.74, envI: 0.92, tintW: 0.1 },
      { h: 12.5, sky: daySky, sun: 0xfff8ea, sunI: 1.92, hemiI: 0.8, envI: 1.0, tintW: 0.05 },
      { h: 15.8, sky: daySky, sun: 0xffe8c2, sunI: 1.65, hemiI: 0.72, envI: 0.88, tintW: 0.12 },
      { h: 17.8, sky: 0xd97554, sun: 0xff9352, sunI: 1.24, hemiI: 0.62, envI: 0.64, tintW: 0.24 },
      { h: 19.3, sky: 0x4b476e, sun: 0x9980b8, sunI: 0.8, hemiI: 0.5, envI: 0.46, tintW: 0.26 },
      { h: 21.0, sky: 0x1c2842, sun: 0x7694cc, sunI: 0.6, hemiI: 0.44, envI: 0.36, tintW: 0.28 },
      { h: 24.0, sky: 0x18233a, sun: 0x7392cb, sunI: 0.56, hemiI: 0.42, envI: 0.34, tintW: 0.28 },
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
    _groundColorTmp.setHex(0x6f684e).lerp(_skyTargetColor, 0.35);
    this.hemiLight.groundColor.copy(_groundColorTmp);
    this.hemiLight.intensity = THREE.MathUtils.lerp(k0.hemiI, k1.hemiI, t);

    this.rimLight.color.copy(_skyTargetColor).lerp(_colorTmp.setHex(0xffffff), 0.25);
    this.scene.environmentIntensity = THREE.MathUtils.lerp(k0.envI, k1.envI, t);

    const tintW = THREE.MathUtils.lerp(k0.tintW, k1.tintW, t);
    this.terrainVisuals?.setAtmosphereTint(_skyTargetColor, tintW);

    const bldTint = tintW * 0.72;
    const mats = this.sharedMats;
    const tintable = mats.getTintableMaterials();
    for (let i = 0; i < tintable.length; i++) {
      tintable[i].emissive.copy(_skyTargetColor);
      tintable[i].emissiveIntensity = bldTint;
    }

    mats.lanternGlow.emissiveIntensity = h >= 18 || h <= 6 ? 1.45 : 0.65;
    setSharedHumanAtmosphereTint(_skyTargetColor, tintW * 0.78);
  }

  private updateCameraTransform(dtReal: number): void {
    // 仕様書5：タイトルでも初期角度を固定（再起動時に角度がずれない）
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

      if (this.keys.has('KeyQ')) this.azimuthDesired -= GAME_CONFIG.camera.rotateSpeed * dtReal;
      if (this.keys.has('KeyE')) this.azimuthDesired += GAME_CONFIG.camera.rotateSpeed * dtReal;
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

    const w = this.container.clientWidth || window.innerWidth;
    const h = this.container.clientHeight || window.innerHeight;
    const aspect = w / h;
    this.camera.left = (-this.frustumSize * aspect) / 2;
    this.camera.right = (this.frustumSize * aspect) / 2;
    this.camera.top = this.frustumSize / 2;
    this.camera.bottom = -this.frustumSize / 2;
    this.camera.updateProjectionMatrix();
  }

  // === レイキャスト・入力 ===

  private raycastTile(clientX: number, clientY: number): { x: number; z: number } | null {
    if (!this.map || !this.terrainVisuals) return null;
    const rect = this.renderer.domElement.getBoundingClientRect();
    _mouseNdc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    _mouseNdc.y = -((clientY - rect.top) / rect.height) * 2 + 1;
    _raycaster.setFromCamera(_mouseNdc, this.camera);
    const hits = _raycaster.intersectObject(this.terrainVisuals.terrainMesh, false);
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
    const w = this.container.clientWidth || window.innerWidth;
    const h = this.container.clientHeight || window.innerHeight;
    this.renderer.setSize(w, h);
    this.updateCameraTransform(0.016);
    this.labelsDirty = true;
  }

  private handleKeyDown(e: KeyboardEvent): void {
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
      else if (this.selectedBuildingId) this.clearSelectedBuilding();
      else if (this.selectedCitizenId) this.clearSelectedCitizen();
    }
  }

  private handleKeyUp(e: KeyboardEvent): void {
    this.keys.delete(e.code);
  }

  private handlePrimaryTap(clientX: number, clientY: number): void {
    if (this.screen !== 'playing' || this.victory) return;

    if (this.activeBuildType && this.map) {
      const cfg = GAME_CONFIG.buildings[this.activeBuildType];
      const tile = this.raycastTile(clientX, clientY);
      if (!tile) return;

      if (cfg.isRoadLike) {
        this.addTileToRoadBatch(this.activeBuildType as 'road' | 'bridge', tile.x, tile.z);
        gameAudio.playClick();
        this.emitSnapshot(true);
        return;
      }

      const sz = cfg.size;
      const half = Math.floor(sz / 2);
      const ox = Math.max(0, Math.min(this.map.size - sz, tile.x - half));
      const oz = Math.max(0, Math.min(this.map.size - sz, tile.z - half));
      const validation = this.validatePlacement(this.activeBuildType, ox, oz);

      this.lockedPlacement = validation;
      this.hoverPlacement = validation;
      this.updatePreviewVisual(validation);
      gameAudio.playClick();
      if (!validation.valid && validation.reason) this.showToast(validation.reason, 'error');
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

    const cHit = this.raycastCitizen(clientX, clientY);
    const bHit = this.raycastBuilding(clientX, clientY);

    if (cHit && (!bHit || cHit.dist <= bHit.dist + 1.2)) {
      this.selectedCitizenId = cHit.actor.id;
      this.selectedBuildingId = null;
      gameAudio.playClick();
      this.emitSnapshot(true);
    } else if (bHit) {
      this.selectedBuildingId = bHit.building.id;
      this.selectedCitizenId = null;
      this.selectionRing.visible = false;
      gameAudio.playClick();
      this.emitSnapshot(true);
    } else if (this.selectedCitizenId || this.selectedBuildingId) {
      this.selectedCitizenId = null;
      this.selectedBuildingId = null;
      this.selectionRing.visible = false;
      this.buildingSelRing.visible = false;
      this.emitSnapshot(true);
    }
  }

  private handlePointerDown(e: PointerEvent): void {
    if (this.screen !== 'playing') return;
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
          gameAudio.playClick();
        } else if (this.invasionPlanningMode) {
          this.setInvasionPlanningMode(false);
        }
      }
    }
  }

  private handleWheel(e: WheelEvent): void {
    if (this.screen !== 'playing') return;
    e.preventDefault();
    const factor = Math.exp(e.deltaY * GAME_CONFIG.camera.zoomSensitivity);
    this.frustumDesired = THREE.MathUtils.clamp(
      this.frustumDesired * factor,
      GAME_CONFIG.camera.minFrustumSize,
      GAME_CONFIG.camera.maxFrustumSize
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
          const rem = Math.max(0, b.totalBuildHours - b.progressHours);
          labels.push({
            id: b.id,
            x: pos.x,
            y: pos.y,
            text: `${GAME_CONFIG.buildings[b.type].shortName} ${formatRemaining(rem)}`,
            progress: b.totalBuildHours > 0 ? Math.min(1, b.progressHours / b.totalBuildHours) : 1,
            kind: 'building',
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

      // 貯蔵満杯アイコンの吹き出し（仕様書5）
      if (
        b.completed &&
        b.nationId === 0 &&
        (b.type === 'farm' || b.type === 'lumber' || b.type === 'quarry') &&
        b.storedAmount >= GAME_CONFIG.economy.buildingStorageCap
      ) {
        const pos = project(wx, b.baseHeight + 2.95, wz);
        if (pos) {
          labels.push({
            id: `full_${b.id}`,
            x: pos.x,
            y: pos.y,
            text: '満杯',
            progress: 1,
            kind: 'storageFull',
          });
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
          text: c.carrierPhase === 'loading' ? '積込' : '荷下',
          progress,
          kind: 'carrierWork',
          color: c.carrierPhase === 'loading' ? '#38bdf8' : '#facc15',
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

  private buildCitizenSnapshot(c: CitizenActor): CitizenSnapshot {
    const profile = GAME_CONFIG.citizens.jobs[c.job];
    let jobDetails: Array<{ label: string; value: string }>;

    switch (c.job) {
      case 'farmer':
        jobDetails = [
          { label: '右手の持ち物', value: '鍬（くわ）' },
          { label: '作業内容', value: '耕して納品（食糧+5/30分）' },
          { label: '農作業熟練', value: `Lv.${c.skillLv}` },
        ];
        break;
      case 'lumberjack':
        jobDetails = [
          { label: '右手の持ち物', value: '斧' },
          { label: '作業内容', value: '伐採して納品（木+6/30分）' },
          { label: '伐採技術', value: `Lv.${c.skillLv}` },
        ];
        break;
      case 'miner':
        jobDetails = [
          { label: '右手の持ち物', value: 'つるはし' },
          { label: '作業内容', value: '採石して納品（石+6/30分）' },
          { label: '採掘技能', value: `Lv.${c.skillLv}` },
        ];
        break;
      case 'carrier':
        jobDetails = [
          { label: '右手の持ち物', value: '天秤棒' },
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
        jobDetails = [
          { label: '武器', value: wCfg.name },
          { label: '射程 / 扇角', value: `${wCfg.range}マス / ${wCfg.arcDeg}°` },
          { label: 'クールタイム', value: `${wCfg.cooldownSecAt1x}秒（等速）` },
          { label: '状態', value: c.isDeployed ? '侵略出陣中' : c.rallyTimerHours > 0 ? '召集整列中' : '待機・巡回' },
        ];
        break;
      }
      case 'recruit':
        jobDetails = [
          { label: '状態', value: '訓練待ち（未武装）' },
          { label: '昇格方法', value: '兵舎で武器を選び訓練（食糧10）' },
        ];
        break;
      default:
        jobDetails = [
          { label: '就業状況', value: '未配属（職業から割当可）' },
          { label: '経済貢献', value: '金 +2 / 日 · 食糧 -1 / 日' },
        ];
        break;
    }

    const ownerNat = this.nations.find((n) => n.id === c.nationId);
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
      weapon: c.weapon,
      weaponType: c.job === 'soldier' ? c.weaponType : undefined,
      armor: c.armor,
      job: c.job,
      jobLabel: profile.label,
      destination: c.destination,
      status: c.status,
      hasHome: c.homeBuildingId !== null,
      homeName: c.homeBuildingId
        ? c.job === 'soldier'
          ? '兵舎（宿舎）'
          : '民家'
        : 'なし（野宿）',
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

    if (!b.completed) {
      statusLines.push({ text: '建設中', tone: 'neutral' });
    } else if (b.nationId === 0) {
      const halfHp = b.hp <= b.maxHp * 0.5;
      if (halfHp) statusLines.push({ text: '耐久力が半分以下で生産半減', tone: 'negative' });
      if (cfg.housingBonus > 0) statusLines.push({ text: `居住 +${cfg.housingBonus}`, tone: 'positive' });
      if (cfg.maxSoldierBonus > 0) statusLines.push({ text: `最大兵力 +${cfg.maxSoldierBonus}`, tone: 'positive' });
      if (cfg.maxStorageBonus.gold) statusLines.push({ text: `金保管 +${cfg.maxStorageBonus.gold}`, tone: 'positive' });
      if (cfg.maxStorageBonus.food) statusLines.push({ text: `食糧保管 +${cfg.maxStorageBonus.food}`, tone: 'positive' });
      if (cfg.maxStorageBonus.wood) statusLines.push({ text: `木保管 +${cfg.maxStorageBonus.wood}`, tone: 'positive' });
      if (cfg.maxStorageBonus.stone) statusLines.push({ text: `石保管 +${cfg.maxStorageBonus.stone}`, tone: 'positive' });
      if (b.type === 'capital') statusLines.push({ text: '木を直接生産中（+2/時）', tone: 'positive' });
      if (b.type === 'farm' || b.type === 'lumber' || b.type === 'quarry') {
        const maxW = cfg.maxWorkers ?? GAME_CONFIG.economy.maxWorkersPerBuilding;
        if (workers === 0) {
          statusLines.push({ text: '働き手がいない', tone: 'negative' });
        } else if (b.storedAmount >= GAME_CONFIG.economy.buildingStorageCap) {
          statusLines.push({ text: '貯蔵が満杯', tone: 'negative' });
        } else if (b.type === 'lumber' && nearbyTreesCount === 0) {
          statusLines.push({ text: '周りに木がない（再生待ち）', tone: 'negative' });
        } else if (b.type === 'quarry' && nearbyRocksCount === 0) {
          statusLines.push({ text: '周りに岩がない', tone: 'negative' });
        } else {
          const resName = b.storedResource ? RESOURCE_LABELS[b.storedResource] : '資源';
          statusLines.push({
            text: `${resName}を現地生産中（${workers}/${maxW}名）`,
            tone: 'positive',
          });
        }
      }
    } else {
      statusLines.push({
        text: b.type === 'capital' ? '破壊すると領土と残りの建物を奪える' : '敵国の施設',
        tone: 'neutral',
      });
    }

    const isRallying =
      b.type === 'barracks' &&
      this.citizens.some((c) => c.nationId === 0 && c.rallyBarrackId === b.id && c.rallyTimerHours > 0);

    return {
      id: b.id,
      type: b.type,
      name: cfg.name,
      nationId: b.nationId,
      nationName: nat?.name ?? '無所属',
      isPlayer: b.nationId === 0,
      completed: b.completed,
      hp: Math.ceil(b.hp),
      maxHp: b.maxHp,
      storedResource: b.storedResource,
      storedAmount: Math.floor(b.storedAmount),
      storedCap: cfg.localStorageCap ?? 0,
      workerCount: workers,
      maxWorkers: cfg.maxWorkers ?? 0,
      nearbyTreesCount,
      nearbyRocksCount,
      canTrainSoldiers: Boolean(cfg.canTrainSoldiers && b.nationId === 0 && b.completed),
      canInviteImmigrant: Boolean(b.type === 'capital' && b.nationId === 0 && b.completed),
      isRallying,
      statusLines,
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
      road: 0,
      bridge: 0,
      farm: 0,
      lumber: 0,
      quarry: 0,
      barracks: 0,
      house: 0,
      warehouse: 0,
    };
    const constructing: GameSnapshot['constructing'] = [];

    for (const b of this.buildings) {
      if (b.nationId !== 0) continue;
      if (b.completed) completedBuildingsCount[b.type]++;
      else {
        constructing.push({
          id: b.id,
          type: b.type,
          name: GAME_CONFIG.buildings[b.type].name,
          remainingHours: Math.max(0, b.totalBuildHours - b.progressHours),
          totalHours: b.totalBuildHours,
          progress: b.totalBuildHours > 0 ? Math.min(1, b.progressHours / b.totalBuildHours) : 1,
        });
      }
    }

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

    this.onSnapshot({
      version: GAME_CONFIG.version,
      screen: this.screen,
      seed: this.map?.seed ?? '',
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
      breakdown,
      population: pop,
      housingCap: this.getHousingCap(),
      jobCounts: jobInfo.counts,
      unemployedCount: jobInfo.unemployed,
      recruitCount: this.getPlayerRecruitCount(),
      soldiers,
      maxSoldiers: this.getMaxSoldiers(),
      hasCapital: this.hasPlayerCapital(),
      hasCompletedBarracks: this.hasCompletedBarracks(),
      completedBuildingsCount,
      constructing,
      trainingQueue: this.trainingQueue.map((item) => ({ ...item })),
      immigrantQueue: this.immigrantQueue.map((item) => ({ ...item })),
      activeBuildType: this.activeBuildType,
      buildRotation: this.buildRotation,
      lockedPlacement: this.lockedPlacement,
      hoverPlacement: this.hoverPlacement,
      roadBatch: this.getRoadBatchSummary(),
      selectedCitizen: selActor ? this.buildCitizenSnapshot(selActor) : null,
      selectedBuilding: selBld ? this.buildSelectedBuildingSnapshot(selBld) : null,
      invasion: {
        planningMode: this.invasionPlanningMode,
        active: this.invasionActive,
        targets,
        deployCount: Math.max(1, Math.min(Math.max(1, availSoldiers), this.invasionDeployCount)),
        availableSoldiers: availSoldiers,
        deployedSoldiers,
        formation: this.attackFormation,
        defenseFormation: this.defenseFormation,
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
            aiStrategySummary: n.aiStrategySummary,
            aiPlannedActionLabel: n.aiPlannedAction
              ? GAME_CONFIG.ai.actionLabels[n.aiPlannedAction] ?? n.aiPlannedAction
              : undefined,
            aiActionQueueLabels:
              n.aiActionQueue && n.aiActionQueue.length > 0
                ? n.aiActionQueue.map((a) => GAME_CONFIG.ai.actionLabels[a] ?? a)
                : undefined,
            aiReason: n.aiReason,
          };
        });
      })(),
      nations: this.nations.slice(),
      floatingLabels: this.projectFloatingLabels(),
      statusToast: this.statusToast,
      muted: gameAudio.muted,
      inspectionOverlayVisible: this.inspectionOverlayVisible,
      rescueLogs: this.rescueLogs.slice(),
      aiCallHistory: this.aiCallHistory.slice(),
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
            }
          : null,
      aiCallInFlight: this.aiCallInFlight,
    });
  }

  private afterDraw(cb: () => void): void {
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

  private loop = (): void => {
    if (this.isDisposed) return;
    const now = performance.now();
    const dtReal = Math.min(GAME_CONFIG.simulation.maxFrameDtSec, Math.max(0.001, (now - this.lastTimeMs) / 1000));
    this.lastTimeMs = now;
    this.elapsedSec += dtReal;

    this.simulate(dtReal);
    this.updateCameraTransform(dtReal);
    this.updateLighting();

    if (this.inspectionOverlayVisible) {
      this.inspectionRebuildTimer += dtReal;
      if (this.inspectionRebuildTimer >= 0.25) {
        this.inspectionRebuildTimer = 0;
        this.rebuildInspectionOverlay();
      }
    }

    if (this.terrainVisuals && this.speedIndex > 0) {
      this.terrainVisuals.waterMesh.position.y = Math.sin(this.elapsedSec * 1.8) * 0.02;
    }

    this.renderer.render(this.scene, this.camera);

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

    if (this.isSoftwareGl) {
      this.afterDraw(this.loop);
    } else {
      this.frameId = requestAnimationFrame(this.loop);
    }
  };

  public dispose(): void {
    this.isDisposed = true;
    cancelAnimationFrame(this.frameId);
    clearTimeout(this.frameId);

    if (this.touchManager) {
      this.touchManager.dispose();
      this.touchManager = null;
    }
    window.removeEventListener('resize', this.boundResize);
    window.removeEventListener('keydown', this.boundKeyDown);
    window.removeEventListener('keyup', this.boundKeyUp);
    const dom = this.renderer.domElement;
    dom.removeEventListener('pointerdown', this.boundPointerDown);
    window.removeEventListener('pointermove', this.boundPointerMove);
    window.removeEventListener('pointerup', this.boundPointerUp);
    dom.removeEventListener('wheel', this.boundWheel);
    dom.removeEventListener('contextmenu', this.boundContextMenu);

    this.clearWorldObjects();
    this.selectionRing.geometry.dispose();
    (this.selectionRing.material as THREE.Material).dispose();
    this.buildingSelRing.geometry.dispose();
    (this.buildingSelRing.material as THREE.Material).dispose();
    this.arrowGeo.dispose();
    this.arrowMat.dispose();
    this.slashGeo.dispose();
    this.slashMat.dispose();
    this.roadTilePreviewGeo.dispose();
    this.sharedMats.dispose();
    if (this.scene.environment) this.scene.environment.dispose();
    this.pmrem.dispose();
    this.renderer.dispose();
    if (dom.parentElement === this.container) this.container.removeChild(dom);
  }
}

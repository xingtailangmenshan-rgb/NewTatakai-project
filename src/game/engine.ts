import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { gameAudio } from './audio';
import {
  GAME_CONFIG,
  type AssignableJob,
  type BuildingType,
  type CitizenStatus,
  type HumanJob,
  type ResourceAmount,
  type ResourceKey,
  type WeaponType,
} from './config';
import { assignTerritories, findEnemyCapitalOrigins, generateMap, getTileIndex, inBounds } from './mapGen';
import { randomSeedString } from './noise';
import { createTerrainVisuals, type TerrainVisuals } from './terrainMesh';
import { initTouchGestureManager, type TouchGestureManager } from './touchGestures';
import type {
  BuildingInstance,
  BuildingStatusLine,
  CitizenSnapshot,
  FloatingLabel,
  GameSnapshot,
  InvasionTargetItem,
  MapData,
  NationState,
  PlacementValidation,
  ResourceBreakdown,
  SelectedBuildingSnapshot,
  TrainingItem,
} from './types';
import {
  buildScaffolding,
  buildVoxelBuilding,
  createSharedVoxelMaterials,
  type SharedVoxelMaterials,
} from './voxelModels';
import { createHumanRig, HEAD_MAX_YAW_RAD, type HumanMotion, type HumanRig } from './humanRig';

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

interface CitizenActor {
  id: string;
  name: string;
  nationId: number; // 0: 自国, 1..4: 敵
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
  // 荷運び用
  carryingResource: ResourceKey | null;
  carryingAmount: number;
  carrySourceId: string | null;
  carryDestId: string | null;
  // 戦闘・侵略用
  isDeployed: boolean;
  attackCooldownSec: number;
  attackAnimTimer: number;
  workAnimActive: boolean;
  stuckTimer: number;
  avoidSign: number;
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

  private terrainVisuals: TerrainVisuals | null = null;
  private buildingMeshes = new Map<string, THREE.Group>();
  private popAnimations = new Map<string, number>();
  private citizens: CitizenActor[] = [];
  private projectiles: ProjectileFx[] = [];
  private slashes: SlashFx[] = [];
  private citizenSeq = 1;
  private selectedCitizenId: string | null = null;
  private selectedBuildingId: string | null = null;
  private selectionRing: THREE.Mesh;
  private buildingSelRing: THREE.LineLoop;

  private previewMesh: THREE.Group | null = null;
  private previewType: BuildingType | null = null;
  private previewRing: THREE.LineLoop | null = null;
  private territoryPreviewRing: THREE.LineLoop | null = null;
  private lumberRadiusRing: THREE.LineLoop | null = null;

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

  // カメラ状態（指数ダンピング）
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
  private map: MapData | null = null;
  private nations: NationState[] = [];
  private buildings: BuildingInstance[] = [];
  private buildingSeq = 1;
  private trainingSeq = 1;

  private totalGameHours = GAME_CONFIG.time.initialHour;
  private realSecondsPerGameHour: number = GAME_CONFIG.time.realSecondsPerGameHourAt1x;
  private speedIndex = 0;
  private lastNonZeroSpeedIndex = 1;

  private resources: ResourceAmount = { ...GAME_CONFIG.economy.initialResources };
  private population: number = GAME_CONFIG.economy.initialPopulation;
  private soldiers: number = GAME_CONFIG.economy.initialSoldiers;
  private popGrowthTimer = 0;
  private trainingQueue: TrainingItem[] = [];

  // 建設モード
  private activeBuildType: BuildingType | null = null;
  private hoverPlacement: PlacementValidation | null = null;
  private lockedPlacement: PlacementValidation | null = null;

  // 侵略モード
  private invasionPlanningMode = false;
  private invasionActive = false;
  private invasionTargetIds: string[] = [];
  private invasionDeployCount = 1;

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

  constructor(container: HTMLElement, onSnapshot: (snap: GameSnapshot) => void) {
    this.container = container;
    this.onSnapshot = onSnapshot;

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
    this.renderer.setPixelRatio(this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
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
    this.sunLight.shadow.mapSize.width = 2048;
    this.sunLight.shadow.mapSize.height = 2048;
    const sd = 48;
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
    this.showToast(`世界を生成しました（シード：${seed}）。まずは「建築」から宮廷を置いてください。`, 'info');
    this.emitSnapshot(true);
  }

  public returnToTitle(): void {
    gameAudio.playClick();
    this.activeBuildType = null;
    this.lockedPlacement = null;
    this.hoverPlacement = null;
    this.invasionPlanningMode = false;
    this.invasionActive = false;
    this.invasionTargetIds = [];
    this.victory = false;
    this.selectedBuildingId = null;
    this.selectedCitizenId = null;
    this.clearPreview();
    this.terrainVisuals?.setGridVisible(false);
    this.screen = 'title';
    this.speedIndex = 0;
    this.frustumDesired = 56;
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
      this.lockedPlacement = null;
      this.hoverPlacement = null;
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
    this.lockedPlacement = null;
    this.hoverPlacement = null;
    this.ensurePreviewMesh(type);
    this.terrainVisuals?.setGridVisible(true);
    if (this.lastPointerClient.x >= 0) {
      this.updateHoverFromPointer(this.lastPointerClient.x, this.lastPointerClient.y);
    }
    this.emitSnapshot(true);
  }

  public confirmLockedPlacement(): void {
    if (!this.activeBuildType || !this.lockedPlacement) return;
    if (!this.lockedPlacement.valid) {
      this.showToast(this.lockedPlacement.reason ?? 'ここには建設できません。', 'error');
      gameAudio.playError();
      return;
    }
    this.placeBuilding(
      this.activeBuildType,
      this.lockedPlacement.originX,
      this.lockedPlacement.originZ
    );
  }

  /** 矢印キーで仮置き位置を1マスずつ移動 */
  public nudgeLockedPlacement(dir: 'up' | 'down' | 'left' | 'right'): void {
    if (!this.activeBuildType || !this.lockedPlacement || !this.map) return;
    // カメラの方位角から最も近い画面上下左右をタイル座標(±1)へ変換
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
    if (Math.abs(vx) >= Math.abs(vz)) {
      stepX = vx >= 0 ? 1 : -1;
    } else {
      stepZ = vz >= 0 ? 1 : -1;
    }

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

  /** 職業人数の増減（仕様書4：住民を各職業に割り振る） */
  public adjustJobCount(job: AssignableJob, delta: number): void {
    if (this.screen !== 'playing' || delta === 0) return;
    const playerCivs = this.citizens.filter((c) => c.nationId === 0 && c.job !== 'soldier');
    if (delta > 0) {
      let remaining = delta;
      for (const c of playerCivs) {
        if (remaining <= 0) break;
        if (c.job === 'unemployed') {
          this.applyJobProfile(c, job);
          c.workBuildingId = null;
          c.carryingResource = null;
          c.carryingAmount = 0;
          c.carrySourceId = null;
          c.carryDestId = null;
          c.rig.setCarrying(false);
          remaining--;
        }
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
        if (c.job === job) {
          this.applyJobProfile(c, 'unemployed');
          c.workBuildingId = null;
          c.carryingResource = null;
          c.carryingAmount = 0;
          c.carrySourceId = null;
          c.carryDestId = null;
          c.rig.setCarrying(false);
          remaining--;
        }
      }
      if (remaining === -delta) return;
    }

    this.syncCitizenHomesAndJobs();
    gameAudio.playClick();
    this.emitSnapshot(true);
  }

  /** 兵舎から武器を指定して兵を訓練 */
  public queueSoldierTraining(weapon: WeaponType = 'spear', buildingId?: string): void {
    if (this.screen !== 'playing' || this.victory) return;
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
    const maxCap = this.getMaxSoldiers();
    if (this.soldiers + this.trainingQueue.length >= maxCap) {
      this.showToast('最大兵力に達しています。兵舎を増設してください。', 'error');
      gameAudio.playError();
      return;
    }
    const foodCost = GAME_CONFIG.military.foodCost;
    const popCost = GAME_CONFIG.military.populationCost;
    if (this.resources.food < foodCost) {
      this.showToast(`食糧が足りません（必要：${foodCost}）。`, 'error');
      gameAudio.playError();
      return;
    }
    if (this.population < popCost) {
      this.showToast(`人口が足りません（必要：${popCost}）。`, 'error');
      gameAudio.playError();
      return;
    }

    this.resources.food -= foodCost;
    this.population -= popCost;
    this.removeOneCivilianForMilitary();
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

  // === 侵略コントロール API ===

  public setInvasionPlanningMode(enabled: boolean): void {
    if (this.screen !== 'playing' || this.victory) return;
    this.invasionPlanningMode = enabled;
    if (enabled) {
      if (this.activeBuildType) {
        this.selectBuildType(null);
      }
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
    if (idx >= 0) {
      this.invasionTargetIds.splice(idx, 1);
    } else {
      this.invasionTargetIds.push(buildingId);
    }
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

  public launchInvasion(): void {
    if (this.screen !== 'playing' || this.victory) return;
    // 生存している敵建物をフィルタ
    this.invasionTargetIds = this.invasionTargetIds.filter((id) =>
      this.buildings.some((b) => b.id === id && b.nationId !== 0)
    );
    if (this.invasionTargetIds.length === 0) {
      this.showToast('侵略対象の敵建物を1つ以上選んでください。', 'error');
      gameAudio.playError();
      return;
    }
    const idleSoldiers = this.citizens.filter(
      (c) => c.nationId === 0 && c.job === 'soldier' && !c.isDeployed
    );
    if (idleSoldiers.length === 0) {
      this.showToast('出陣できる待機中の兵士がいません。', 'error');
      gameAudio.playError();
      return;
    }
    const sendCount = Math.min(idleSoldiers.length, Math.max(1, this.invasionDeployCount));
    for (let i = 0; i < sendCount; i++) {
      const s = idleSoldiers[i];
      s.isDeployed = true;
      s.isSleepingInside = false;
      s.isSleepingOutside = false;
      s.rig.root.visible = true;
      s.status = '進軍中';
    }
    this.invasionActive = true;
    this.invasionPlanningMode = false;
    gameAudio.playComplete(true);
    this.showToast(`兵士${sendCount}名が出陣しました！`, 'success');
    this.emitSnapshot(true);
  }

  public retreatInvasion(): void {
    if (!this.invasionActive) return;
    for (const c of this.citizens) {
      if (c.nationId === 0 && c.isDeployed) {
        c.isDeployed = false;
        c.status = '警戒中';
        c.destination = '兵舎・帰還';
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
      this.screen === 'title' ? 56 : GAME_CONFIG.camera.initialFrustumSize;
    if (this.hasPlayerCapital()) {
      this.focusPlayerCapital();
    } else {
      gameAudio.playClick();
    }
  }

  public focusPlayerCapital(): void {
    const cap = this.buildings.find((b) => b.nationId === 0 && b.type === 'capital');
    if (!cap || !this.map) return;
    const half = this.map.size / 2;
    this.camTargetDesired.x = cap.originX + cap.size / 2 - half;
    this.camTargetDesired.z = cap.originZ + cap.size / 2 - half;
    gameAudio.playClick();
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
    this.resources = { ...GAME_CONFIG.economy.initialResources };
    this.population = GAME_CONFIG.economy.initialPopulation;
    this.soldiers = GAME_CONFIG.economy.initialSoldiers;
    this.popGrowthTimer = 0;
    this.activeBuildType = null;
    this.lockedPlacement = null;
    this.hoverPlacement = null;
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
    this.frustumDesired = targetScreen === 'title' ? 56 : GAME_CONFIG.camera.initialFrustumSize;
    this.frustumSize = this.frustumDesired;

    if (targetScreen === 'title') {
      const sample = buildVoxelBuilding('capital', this.sharedMats, 0xeab308, 0xd4a438);
      const t = map.tiles[getTileIndex(focus.x + 2, focus.z + 2, map.size)];
      sample.group.position.set(fx, t.height, fz);
      this.buildingGroup.add(sample.group);

      this.spawnInitialPopulation(fx, t.height, fz, GAME_CONFIG.economy.initialPopulation);
      const demoWeapons: WeaponType[] = ['sword', 'spear', 'bow'];
      for (let i = 0; i < 3; i++) {
        this.spawnSoldierAt(
          0,
          fx + (i - 1) * 1.15,
          t.height,
          fz + 2.9,
          null,
          demoWeapons[i]
        );
      }
    }

    this.snapshotDirty = true;
  }

  private clearWorldObjects(): void {
    if (this.terrainVisuals) {
      this.worldGroup.remove(this.terrainVisuals.root);
      this.terrainVisuals.dispose();
      this.terrainVisuals = null;
    }
    this.buildingMeshes.forEach((g) => this.buildingGroup.remove(g));
    this.buildingMeshes.clear();
    while (this.buildingGroup.children.length > 0) {
      this.buildingGroup.remove(this.buildingGroup.children[0]);
    }
    for (const c of this.citizens) {
      c.rig.dispose();
    }
    while (this.actorGroup.children.length > 0) {
      this.actorGroup.remove(this.actorGroup.children[0]);
    }
    while (this.fxGroup.children.length > 0) {
      this.fxGroup.remove(this.fxGroup.children[0]);
    }
    this.projectiles = [];
    this.slashes = [];
    this.citizens = [];
    this.selectedCitizenId = null;
    this.selectedBuildingId = null;
    this.selectionRing.visible = false;
    this.buildingSelRing.visible = false;
    this.popAnimations.clear();
    this.clearPreview();
  }

  // === 建物・兵力集計 ===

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
    };
    let unemployed = 0;
    for (const c of this.citizens) {
      if (c.nationId !== 0) continue;
      if (c.job === 'unemployed') unemployed++;
      else if (c.job !== 'soldier') counts[c.job]++;
    }
    return { counts, unemployed };
  }

  private getWorkersForBuilding(buildingId: string): CitizenActor[] {
    return this.citizens.filter((c) => c.nationId === 0 && c.workBuildingId === buildingId);
  }

  private canAfford(type: BuildingType): boolean {
    const cost = GAME_CONFIG.buildings[type].cost;
    if (cost.gold && this.resources.gold < cost.gold) return false;
    if (cost.food && this.resources.food < cost.food) return false;
    if (cost.wood && this.resources.wood < cost.wood) return false;
    if (cost.stone && this.resources.stone < cost.stone) return false;
    return true;
  }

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
      };
    }

    let minH = Infinity;
    let maxH = -Infinity;
    let sumH = 0;
    let hasWater = false;
    let hasSwamp = false;
    let hasRiver = false;
    let hasOverlap = false;
    let outsideTerritory = false;

    for (let dz = 0; dz < sz; dz++) {
      for (let dx = 0; dx < sz; dx++) {
        const t = this.map.tiles[getTileIndex(originX + dx, originZ + dz, mapSize)];
        if (t.height < minH) minH = t.height;
        if (t.height > maxH) maxH = t.height;
        sumH += t.height;
        if (t.biome === 'water') hasWater = true;
        if (t.biome === 'swamp') hasSwamp = true;
        if (t.isRiver) hasRiver = true;
        if (t.buildingId !== null) hasOverlap = true;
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
      };
    }

    // 伐採所の条件：半径10マス以内に木があること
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
        };
      }
    }

    if (cfg.requiredNearbyBiome) {
      const { biomes, radius, label } = cfg.requiredNearbyBiome;
      let found = false;
      for (let z = originZ - radius; z < originZ + sz + radius && !found; z++) {
        for (let x = originX - radius; x < originX + sz + radius && !found; x++) {
          if (!inBounds(x, z, mapSize)) continue;
          const dx = x < originX ? originX - x : x >= originX + sz ? x - (originX + sz - 1) : 0;
          const dz = z < originZ ? originZ - z : z >= originZ + sz ? z - (originZ + sz - 1) : 0;
          if (Math.hypot(dx, dz) <= radius + 0.05) {
            const tile = this.map.tiles[getTileIndex(x, z, mapSize)];
            if (biomes.includes(tile.biome)) found = true;
          }
        }
      }
      if (!found) {
        return {
          valid: false,
          reason: `${radius}マス以内に${label}が必要です。`,
          originX,
          originZ,
          size: sz,
          baseHeight,
        };
      }
    }

    return { valid: true, reason: null, originX, originZ, size: sz, baseHeight };
  }

  private placeBuilding(type: BuildingType, originX: number, originZ: number): void {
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
    };

    if (instant) {
      const built = buildVoxelBuilding(
        type,
        this.sharedMats,
        GAME_CONFIG.nations[0].bannerHex,
        GAME_CONFIG.nations[0].roofAccentHex
      );
      built.group.position.set(wx, check.baseHeight, wz);
      this.tagBuildingMeshes(built.group, id);
      instance.soldierSpots = built.soldierSpots;
      this.buildingGroup.add(built.group);
      this.buildingMeshes.set(id, built.group);
      this.popAnimations.set(id, 0);
    } else {
      const scaffold = buildScaffolding(sz, this.sharedMats);
      scaffold.position.set(wx, check.baseHeight, wz);
      this.tagBuildingMeshes(scaffold, id);
      this.buildingGroup.add(scaffold);
      this.buildingMeshes.set(id, scaffold);
    }

    this.buildings.push(instance);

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
        },
      ];
      this.spawnEnemyNations(originX, originZ);
      assignTerritories(this.map, this.nations);
      this.terrainVisuals?.rebuildBorders();
      this.spawnInitialPopulation(wx, check.baseHeight, wz, this.population);

      this.activeBuildType = null;
      this.lockedPlacement = null;
      this.hoverPlacement = null;
      this.clearPreview();
      this.terrainVisuals?.setGridVisible(false);
      this.speedIndex = 1;
      this.lastNonZeroSpeedIndex = 1;
      gameAudio.playComplete(true);
      this.showToast('宮廷を築き、周辺4か国が現れました。時間が動き出します。', 'success');
    } else {
      gameAudio.playPlace();
      this.showToast(`${cfg.name}の建設を開始しました。`, 'info');
      this.lockedPlacement = null;
      if (!this.canAfford(type)) {
        this.activeBuildType = null;
        this.hoverPlacement = null;
        this.clearPreview();
        this.terrainVisuals?.setGridVisible(false);
      }
    }

    this.emitSnapshot(true);
  }

  /** 敵国4か国に宮廷・農場・伐採所・兵舎・兵5人を初期配置（仕様書4） */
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
        soldierSpots: built.soldierSpots,
      };
      this.buildings.push(inst);
      return inst;
    };

    const findSpotNear = (cx: number, cz: number, sz: number): { x: number; z: number } => {
      const map = this.map!;
      // まず既存建物と重ならない陸上マスを探索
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
                if (t.buildingId !== null || t.biome === 'water' || t.isRiver) {
                  ok = false;
                }
              }
            }
            if (ok) return { x: ox, z: oz };
          }
        }
      }
      // 保険：重ならない位置に強制配置
      for (let r = 4; r <= 16; r++) {
        for (let dz = -r; dz <= r; dz += 2) {
          for (let dx = -r; dx <= r; dx += 2) {
            const ox = Math.max(2, Math.min(map.size - sz - 2, cx + dx));
            const oz = Math.max(2, Math.min(map.size - sz - 2, cz + dz));
            let ok = true;
            for (let bz = 0; bz < sz && ok; bz++) {
              for (let bx = 0; bx < sz && ok; bx++) {
                if (map.tiles[getTileIndex(ox + bx, oz + bz, map.size)].buildingId !== null) {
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

    enemyOrigins.forEach((origin, i) => {
      const palette = GAME_CONFIG.nations[i + 1];
      if (!palette) return;

      const cap = placeEnemyBuilding(palette.id, 'capital', origin.x, origin.z, `enemy_cap_${palette.id}`);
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
      });

      const farmSpot = findSpotNear(cx, cz, GAME_CONFIG.buildings.farm.size);
      placeEnemyBuilding(palette.id, 'farm', farmSpot.x, farmSpot.z);

      const lumberSpot = findSpotNear(cx, cz, GAME_CONFIG.buildings.lumber.size);
      placeEnemyBuilding(palette.id, 'lumber', lumberSpot.x, lumberSpot.z);

      const barrackSpot = findSpotNear(cx, cz, GAME_CONFIG.buildings.barracks.size);
      const barrack = placeEnemyBuilding(palette.id, 'barracks', barrackSpot.x, barrackSpot.z);

      // 敵の兵士5人（剣2・槍2・弓1）
      const loadout: WeaponType[] = ['sword', 'sword', 'spear', 'spear', 'bow'];
      const bCenter = this.getBuildingWorldCenter(barrack);
      for (let sIdx = 0; sIdx < GAME_CONFIG.enemies.initialSoldiers; sIdx++) {
        const spot = barrack.soldierSpots?.[sIdx] ?? {
          x: (sIdx % 5) * 0.7 - 1.4,
          y: 0.24,
          z: 0.9,
        };
        const sx = bCenter.wx + spot.x;
        const sz = bCenter.wz + spot.z;
        const sy = barrack.baseHeight + spot.y;
        this.spawnSoldierAt(palette.id, sx, sy, sz, barrack.id, loadout[sIdx % loadout.length]);
      }
      // 念のため宮廷位置の基準を保持
      void cap;
    });

    this.terrainVisuals?.rebuildTerrain(this.getSeasonName());
  }

  // === 地形・障害物判定 ===

  private getGroundHeightAtWorld(wx: number, wz: number, fallback: number): number {
    if (!this.map) return fallback;
    const half = this.map.size / 2;
    const tx = Math.floor(wx + half);
    const tz = Math.floor(wz + half);
    if (!inBounds(tx, tz, this.map.size)) return fallback;
    const t = this.map.tiles[getTileIndex(tx, tz, this.map.size)];
    if (t.biome === 'water' && !t.isFord) return Math.max(GAME_CONFIG.map.seaLevel, t.height);
    return t.height;
  }

  private isWaterBlocked(wx: number, wz: number): boolean {
    if (!this.map) return true;
    const half = this.map.size / 2;
    const tx = Math.floor(wx + half);
    const tz = Math.floor(wz + half);
    if (!inBounds(tx, tz, this.map.size)) return true;
    const t = this.map.tiles[getTileIndex(tx, tz, this.map.size)];
    return t.biome === 'water' && !t.isFord;
  }

  private isWalkableWorldPos(wx: number, wz: number, ignoreBuildingId?: string | null): boolean {
    if (!this.map) return false;
    if (this.isWaterBlocked(wx, wz)) return false;
    const half = this.map.size / 2;
    const tx = Math.floor(wx + half);
    const tz = Math.floor(wz + half);
    const t = this.map.tiles[getTileIndex(tx, tz, this.map.size)];
    if (t.buildingId && t.buildingId !== ignoreBuildingId) {
      // 自分の兵舎の庭（前方）だけ例外的に許容
      const b = this.buildings.find((x) => x.id === t.buildingId);
      if (b && b.type === 'barracks') {
        const bc = this.getBuildingWorldCenter(b);
        if (wz > bc.wz - 0.1) return true;
      }
      return false;
    }
    return true;
  }

  private getBuildingWorldCenter(b: BuildingInstance): { wx: number; wz: number; doorZ: number } {
    const halfMap = (this.map?.size ?? 100) / 2;
    const wx = b.originX + b.size / 2 - halfMap;
    const wz = b.originZ + b.size / 2 - halfMap;
    return { wx, wz, doorZ: wz + b.size / 2 + 0.55 };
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

  /** 建物・木・水域をよけて歩く移動処理（狭い場所で詰まらないよう接線回避付き） */
  private moveActorToward(
    c: CitizenActor,
    tx: number,
    tz: number,
    speed: number,
    dtReal: number,
    ignoreBuildingId?: string | null
  ): number {
    const x = c.rig.root.position.x;
    const z = c.rig.root.position.z;
    const dx = tx - x;
    const dz = tz - z;
    const dist = Math.hypot(dx, dz);
    if (dist < 0.01) return 0;

    const dirX = dx / dist;
    const dirZ = dz / dist;
    const step = Math.min(dist, speed * dtReal);

    // 木の幹を避けるソフト反発力
    let avoidX = 0;
    let avoidZ = 0;
    const trees = this.terrainVisuals?.getTreeObstaclesNear(x, z, 0.95) ?? [];
    for (const tr of trees) {
      const rx = x - tr.wx;
      const rz = z - tr.wz;
      const d = Math.hypot(rx, rz);
      if (d > 0.001 && d < 0.52) {
        const push = (0.52 - d) / 0.52;
        avoidX += (rx / d) * push * 1.4;
        avoidZ += (rz / d) * push * 1.4;
      }
    }

    let vx = dirX + avoidX;
    let vz = dirZ + avoidZ;
    const vLen = Math.hypot(vx, vz) || 1;
    vx /= vLen;
    vz /= vLen;

    let nx = x + vx * step;
    let nz = z + vz * step;

    if (!this.isWalkableWorldPos(nx, nz, ignoreBuildingId)) {
      // 軸スライド試行
      const tryX = this.isWalkableWorldPos(x + dirX * step, z, ignoreBuildingId);
      const tryZ = this.isWalkableWorldPos(x, z + dirZ * step, ignoreBuildingId);
      if (tryX && !tryZ) {
        nx = x + dirX * step;
        nz = z;
      } else if (tryZ && !tryX) {
        nx = x;
        nz = z + dirZ * step;
      } else {
        // 接線方向に回り込む（スタック回避）
        const perpX = -dirZ * c.avoidSign;
        const perpZ = dirX * c.avoidSign;
        const px = x + perpX * step;
        const pz = z + perpZ * step;
        if (this.isWalkableWorldPos(px, pz, ignoreBuildingId)) {
          nx = px;
          nz = pz;
        } else {
          c.avoidSign *= -1;
          c.stuckTimer += dtReal;
          if (c.stuckTimer > 1.2) {
            // 詰まり解除：目的地方向に少しずつ安全移動
            c.stuckTimer = 0;
            if (!this.isWaterBlocked(x + dirX * step * 0.5, z + dirZ * step * 0.5)) {
              nx = x + dirX * step * 0.5;
              nz = z + dirZ * step * 0.5;
            } else {
              nx = x;
              nz = z;
            }
          } else {
            nx = x;
            nz = z;
          }
        }
      }
    } else {
      c.stuckTimer = 0;
    }

    c.rig.root.position.x = nx;
    c.rig.root.position.z = nz;
    c.rig.root.position.y = this.getGroundHeightAtWorld(nx, nz, c.rig.root.position.y);

    const moved = Math.hypot(nx - x, nz - z);
    const targetFacing = moved > 0.001 ? Math.atan2(nx - x, nz - z) : Math.atan2(dx, dz);
    const diff = normalizeAngle(targetFacing - c.rig.root.rotation.y);
    c.rig.root.rotation.y += diff * Math.min(1, dtReal * 10);
    return dist;
  }

  /** 人同士の重なり防止（狭い場所で詰まらないソフト分離） */
  private applyCitizenSeparation(dtReal: number): void {
    const r = GAME_CONFIG.citizens.separationRadius;
    const rSq = r * r;
    const n = this.citizens.length;
    for (let i = 0; i < n; i++) {
      const a = this.citizens[i];
      if (!a.rig.root.visible || a.isSleepingOutside) continue;
      for (let j = i + 1; j < n; j++) {
        const b = this.citizens[j];
        if (!b.rig.root.visible || b.isSleepingOutside) continue;
        const dx = b.rig.root.position.x - a.rig.root.position.x;
        const dz = b.rig.root.position.z - a.rig.root.position.z;
        const dSq = dx * dx + dz * dz;
        if (dSq > 0.0001 && dSq < rSq) {
          const d = Math.sqrt(dSq);
          const overlap = (r - d) * 0.5 * Math.min(1, dtReal * 6.5);
          const ux = dx / d;
          const uz = dz / d;
          const ax = a.rig.root.position.x - ux * overlap;
          const az = a.rig.root.position.z - uz * overlap;
          const bx = b.rig.root.position.x + ux * overlap;
          const bz = b.rig.root.position.z + uz * overlap;
          if (!this.isWaterBlocked(ax, az)) {
            a.rig.root.position.x = ax;
            a.rig.root.position.z = az;
          }
          if (!this.isWaterBlocked(bx, bz)) {
            b.rig.root.position.x = bx;
            b.rig.root.position.z = bz;
          }
        }
      }
    }
  }

  // === 住民生成・職業管理 ===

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

  private spawnCivilianActor(cx: number, y: number, cz: number): CitizenActor {
    const seq = this.citizenSeq++;
    const id = `cit_${seq}`;
    const angle = Math.random() * Math.PI * 2;
    const dist = 2.8 + Math.random() * 2.5;
    let ox = cx + Math.cos(angle) * dist;
    let oz = cz + Math.sin(angle) * dist;
    if (!this.isWalkableWorldPos(ox, oz)) {
      ox = cx;
      oz = cz + 3.2;
    }
    const gy = this.getGroundHeightAtWorld(ox, oz, y);
    const rig = createHumanRig('unemployed', GAME_CONFIG.nations[0].bannerHex);
    rig.hitbox.userData.citizenId = id;
    rig.root.position.set(ox, gy, oz);
    rig.root.rotation.y = Math.random() * Math.PI * 2;
    this.actorGroup.add(rig.root);

    const profile = GAME_CONFIG.citizens.jobs.unemployed;
    const actor: CitizenActor = {
      id,
      name: this.makeCitizenName(seq),
      nationId: 0,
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
      carryingResource: null,
      carryingAmount: 0,
      carrySourceId: null,
      carryDestId: null,
      isDeployed: false,
      attackCooldownSec: 0,
      attackAnimTimer: 0,
      workAnimActive: false,
      stuckTimer: 0,
      avoidSign: seq % 2 === 0 ? 1 : -1,
    };
    this.citizens.push(actor);
    return actor;
  }

  private spawnInitialPopulation(cx: number, y: number, cz: number, count: number): void {
    // 仕様書4：開始時の10人は全員「無職（住民）」
    for (let i = 0; i < count; i++) {
      this.spawnCivilianActor(cx, y, cz);
    }
    this.syncCitizenHomesAndJobs();
  }

  private removeOneCivilianForMilitary(): void {
    const isUnemp = (c: CitizenActor) =>
      c.nationId === 0 && c.job === 'unemployed' && c.id !== this.selectedCitizenId;
    const isCiv = (c: CitizenActor) =>
      c.nationId === 0 && c.job !== 'soldier' && c.id !== this.selectedCitizenId;
    let idx = this.citizens.findIndex(isUnemp);
    if (idx < 0) idx = this.citizens.findIndex(isCiv);
    if (idx < 0) idx = this.citizens.findIndex((c) => c.nationId === 0 && c.job !== 'soldier');
    if (idx >= 0) {
      const removed = this.citizens[idx];
      if (this.selectedCitizenId === removed.id) {
        this.selectedCitizenId = null;
        this.selectionRing.visible = false;
      }
      this.actorGroup.remove(removed.rig.root);
      removed.rig.dispose();
      this.citizens.splice(idx, 1);
      this.syncCitizenHomesAndJobs();
    }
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
      carryingResource: null,
      carryingAmount: 0,
      carrySourceId: null,
      carryDestId: null,
      isDeployed: false,
      attackCooldownSec: 0,
      attackAnimTimer: 0,
      workAnimActive: false,
      stuckTimer: 0,
      avoidSign: seq % 2 === 0 ? 1 : -1,
    };
    this.citizens.push(actor);
    return actor;
  }

  private addPlayerSoldierActor(weapon: WeaponType, preferredBarrackId?: string): void {
    if (!this.map) return;
    const completedBarracks = this.buildings.filter(
      (b) => b.nationId === 0 && b.type === 'barracks' && b.completed
    );
    if (completedBarracks.length === 0) return;

    const barrack =
      completedBarracks.find((b) => b.id === preferredBarrackId) ?? completedBarracks[0];
    const soldierCount = this.citizens.filter((c) => c.nationId === 0 && c.job === 'soldier').length;
    const slotIdx = soldierCount % 10;
    const spot = barrack.soldierSpots?.[slotIdx] ?? {
      x: (slotIdx % 5) * 0.65 - 1.3,
      y: 0.24,
      z: 0.8 + Math.floor(slotIdx / 5) * 0.75,
    };
    const bc = this.getBuildingWorldCenter(barrack);
    this.spawnSoldierAt(0, bc.wx + spot.x, barrack.baseHeight + spot.y, bc.wz + spot.z, barrack.id, weapon);
    this.syncCitizenHomesAndJobs();
  }

  /** 住居割り当て＋プレイヤーが手割り振りした職業の勤務先紐づけ（自動転職はしない！） */
  private syncCitizenHomesAndJobs(): void {
    const validPlayerIds = new Set(
      this.buildings.filter((b) => b.nationId === 0 && b.completed).map((b) => b.id)
    );
    const houses = this.buildings.filter(
      (b) => b.nationId === 0 && b.completed && b.type === 'house'
    );
    const barracksList = this.buildings.filter(
      (b) => b.nationId === 0 && b.completed && b.type === 'barracks'
    );

    const playerCitizens = this.citizens.filter((c) => c.nationId === 0);

    for (const c of playerCitizens) {
      if (c.homeBuildingId && !validPlayerIds.has(c.homeBuildingId)) {
        c.homeBuildingId = null;
      }
      if (c.workBuildingId && !validPlayerIds.has(c.workBuildingId)) {
        c.workBuildingId = null;
      }
    }

    // 民家割り当て（1棟につき5人まで）
    const houseOcc = new Map<string, number>();
    for (const h of houses) houseOcc.set(h.id, 0);
    for (const c of playerCitizens) {
      if (c.job !== 'soldier' && c.homeBuildingId && houseOcc.has(c.homeBuildingId)) {
        houseOcc.set(c.homeBuildingId, (houseOcc.get(c.homeBuildingId) ?? 0) + 1);
      }
    }
    for (const c of playerCitizens) {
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

    // 兵士宿舎（兵舎）割り当て
    const barrackOcc = new Map<string, number>();
    for (const br of barracksList) barrackOcc.set(br.id, 0);
    for (const c of playerCitizens) {
      if (c.job === 'soldier' && c.homeBuildingId && barrackOcc.has(c.homeBuildingId)) {
        barrackOcc.set(c.homeBuildingId, (barrackOcc.get(c.homeBuildingId) ?? 0) + 1);
      }
    }
    for (const c of playerCitizens) {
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

    // 手動割り振り済みの農夫・木こり・石工を、対応する完成済み建物に均等配分
    const assignWorkForJob = (job: AssignableJob, bType: BuildingType) => {
      const blds = this.buildings.filter(
        (b) => b.nationId === 0 && b.completed && b.type === bType
      );
      const workers = playerCitizens.filter((c) => c.job === job);
      if (blds.length === 0) {
        for (const w of workers) w.workBuildingId = null;
        return;
      }
      const occ = new Map<string, number>();
      for (const b of blds) occ.set(b.id, 0);
      for (const w of workers) {
        if (w.workBuildingId && occ.has(w.workBuildingId)) {
          occ.set(w.workBuildingId, (occ.get(w.workBuildingId) ?? 0) + 1);
        } else {
          w.workBuildingId = null;
        }
      }
      for (const w of workers) {
        if (w.workBuildingId !== null) continue;
        // 一番働き手が少ない建物に割り当て
        let best = blds[0];
        let bestCount = occ.get(best.id) ?? 0;
        for (const b of blds) {
          const cnt = occ.get(b.id) ?? 0;
          if (cnt < bestCount) {
            best = b;
            bestCount = cnt;
          }
        }
        w.workBuildingId = best.id;
        occ.set(best.id, bestCount + 1);
      }
    };

    assignWorkForJob('farmer', 'farm');
    assignWorkForJob('lumberjack', 'lumber');
    assignWorkForJob('miner', 'quarry');
  }

  // === プレビュー表示 ===

  private clearPreview(): void {
    while (this.previewGroup.children.length > 0) {
      this.previewGroup.remove(this.previewGroup.children[0]);
    }
    this.previewMesh = null;
    this.previewType = null;
    this.previewRing = null;
    this.territoryPreviewRing = null;
    this.lumberRadiusRing = null;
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
    built.group.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        const mesh = obj as THREE.Mesh;
        mesh.castShadow = false;
        mesh.receiveShadow = false;
        mesh.material = new THREE.MeshStandardMaterial({
          color: 0x22c55e,
          transparent: true,
          opacity: 0.54,
          roughness: 0.4,
          depthWrite: false,
        });
      }
    });
    this.previewMesh = built.group;
    this.previewGroup.add(built.group);

    const sz = GAME_CONFIG.buildings[type].size;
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
    } else if (type === 'lumber') {
      const r = GAME_CONFIG.economy.lumberChopRadius;
      const pts: THREE.Vector3[] = [];
      for (let i = 0; i < 48; i++) {
        const a = (i / 48) * Math.PI * 2;
        pts.push(new THREE.Vector3(Math.cos(a) * r, 0.22, Math.sin(a) * r));
      }
      this.lumberRadiusRing = new THREE.LineLoop(
        new THREE.BufferGeometry().setFromPoints(pts),
        new THREE.LineBasicMaterial({ color: 0x4ade80, transparent: true, opacity: 0.7 })
      );
      this.previewGroup.add(this.lumberRadiusRing);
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

    this.previewGroup.visible = true;
    this.previewMesh.position.set(wx, val.baseHeight, wz);
    this.previewRing.position.set(wx, val.baseHeight, wz);
    if (this.territoryPreviewRing) {
      this.territoryPreviewRing.position.set(wx, val.baseHeight, wz);
    }
    if (this.lumberRadiusRing) {
      this.lumberRadiusRing.position.set(wx, val.baseHeight, wz);
      (this.lumberRadiusRing.material as THREE.LineBasicMaterial).color.setHex(
        val.valid ? 0x4ade80 : 0xef4444
      );
    }

    const col = val.valid ? (this.lockedPlacement ? 0xfacc15 : 0x22c55e) : 0xef4444;
    this.previewMesh.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        const mat = (obj as THREE.Mesh).material as THREE.MeshStandardMaterial;
        mat.color.setHex(col);
        mat.opacity = this.lockedPlacement ? 0.68 : 0.48;
      }
    });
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

    const hasCap = this.hasPlayerCapital();
    if (hasCap) {
      const popGold = this.population * GAME_CONFIG.economy.goldProducedPerPopPerDay;
      if (popGold > 0) {
        b.gold.incomePerDay += popGold;
        b.gold.sources.push({ label: `人口（${this.population}人）`, amountPerDay: popGold });
      }
      const popFood = this.population * GAME_CONFIG.economy.foodConsumedPerPopPerDay;
      if (popFood > 0) {
        b.food.expensePerDay += popFood;
        b.food.sources.push({ label: `人口の食事（${this.population}人）`, amountPerDay: -popFood });
      }
      const soldierFood = this.soldiers * GAME_CONFIG.economy.foodConsumedPerSoldierPerDay;
      if (soldierFood > 0) {
        b.food.expensePerDay += soldierFood;
        b.food.sources.push({ label: `兵士の食糧（${this.soldiers}人）`, amountPerDay: -soldierFood });
      }

      // 建物による見込み生産（宮廷は直接加算、生産施設は働き手有・満杯未満の分のみ）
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
          const treeCount =
            this.terrainVisuals?.countTreesInRadius(
              inst.originX,
              inst.originZ,
              inst.size,
              GAME_CONFIG.economy.lumberChopRadius
            ) ?? 0;
          if (treeCount > 0) {
            const perDay =
              (GAME_CONFIG.economy.lumberWoodPerTree * (24 / GAME_CONFIG.economy.lumberChopHours)) *
              halfPenalty;
            b.wood.incomePerDay += perDay;
            b.wood.sources.push({ label: '伐採所（貯蔵）', amountPerDay: Math.round(perDay) });
          }
        } else if (cfg.production) {
          const perDay = cfg.production.amount * (24 / cfg.production.intervalHours) * halfPenalty;
          b[cfg.production.resource].incomePerDay += perDay;
          b[cfg.production.resource].sources.push({
            label: `${cfg.shortName}（貯蔵）`,
            amountPerDay: Math.round(perDay),
          });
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

  private updateFx(dtReal: number): void {
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const p = this.projectiles[i];
      p.t += dtReal / p.duration;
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
      s.t += dtReal / s.duration;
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

  private destroyBuilding(b: BuildingInstance): void {
    if (!this.map) return;
    const isCapital = b.type === 'capital';
    const defeatedNationId = b.nationId;

    // 建物メッシュ削除 & タイル解放
    const mesh = this.buildingMeshes.get(b.id);
    if (mesh) {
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
    this.invasionTargetIds = this.invasionTargetIds.filter((id) => id !== b.id);
    if (this.selectedBuildingId === b.id) {
      this.selectedBuildingId = null;
      this.buildingSelRing.visible = false;
    }

    // 敵の宮廷を破壊したらその国の領土と残った建物を自国化＆敵兵を消去
    if (isCapital && defeatedNationId !== 0) {
      const nat = this.nations.find((n) => n.id === defeatedNationId);
      if (nat) nat.defeated = true;

      for (const t of this.map.tiles) {
        if (t.nationId === defeatedNationId) t.nationId = 0;
      }

      const playerPalette = GAME_CONFIG.nations[0];
      for (const ob of this.buildings) {
        if (ob.nationId === defeatedNationId) {
          ob.nationId = 0;
          ob.hp = Math.max(ob.hp, Math.round(ob.maxHp * 0.5));
          const oldM = this.buildingMeshes.get(ob.id);
          if (oldM) {
            const pos = oldM.position.clone();
            this.buildingGroup.remove(oldM);
            const rebuilt = buildVoxelBuilding(
              ob.type,
              this.sharedMats,
              playerPalette.bannerHex,
              playerPalette.roofAccentHex
            );
            rebuilt.group.position.copy(pos);
            this.tagBuildingMeshes(rebuilt.group, ob.id);
            ob.soldierSpots = rebuilt.soldierSpots;
            this.buildingGroup.add(rebuilt.group);
            this.buildingMeshes.set(ob.id, rebuilt.group);
          }
          this.invasionTargetIds = this.invasionTargetIds.filter((id) => id !== ob.id);
        }
      }

      // 敵兵を消去
      for (let i = this.citizens.length - 1; i >= 0; i--) {
        if (this.citizens[i].nationId === defeatedNationId) {
          const dead = this.citizens[i];
          this.actorGroup.remove(dead.rig.root);
          dead.rig.dispose();
          this.citizens.splice(i, 1);
        }
      }

      this.terrainVisuals?.rebuildBorders();
      this.syncCitizenHomesAndJobs();
      gameAudio.playComplete(true);
      this.showToast(`${nat?.name ?? '敵国'}の宮廷を陥落させました！領土と建物が自国のものになりました。`, 'success');

      // 敵の宮廷がすべて破壊されたら勝利画面！
      const remainingCaps = this.buildings.filter((x) => x.nationId !== 0 && x.type === 'capital').length;
      if (remainingCaps === 0) {
        this.victory = true;
        this.speedIndex = 0;
        this.invasionActive = false;
        this.invasionPlanningMode = false;
        this.emitSnapshot(true);
        return;
      }
    } else {
      gameAudio.playError();
      this.showToast(`${GAME_CONFIG.buildings[b.type].name}を破壊しました！`, 'success');
    }

    // 侵略ターゲットがすべてなくなったら兵士を帰還させる
    if (this.invasionActive && this.invasionTargetIds.length === 0) {
      this.invasionActive = false;
      for (const c of this.citizens) {
        if (c.nationId === 0 && c.isDeployed) {
          c.isDeployed = false;
          c.status = '警戒中';
        }
      }
      this.showToast('指定目標をすべて制圧し、軍が帰還します。', 'success');
    }
    this.snapshotDirty = true;
  }

  private removeDeadSoldier(c: CitizenActor): void {
    if (this.selectedCitizenId === c.id) {
      this.selectedCitizenId = null;
      this.selectionRing.visible = false;
    }
    this.actorGroup.remove(c.rig.root);
    c.rig.dispose();
    const idx = this.citizens.findIndex((x) => x.id === c.id);
    if (idx >= 0) this.citizens.splice(idx, 1);
    if (c.nationId === 0) {
      this.soldiers = Math.max(0, this.soldiers - 1);
    }
    this.snapshotDirty = true;
  }

  /** 扇形の攻撃範囲判定（仕様書4：兵士の向きを中心とした扇形） */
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
      const tx = targetSoldier.rig.root.position.x;
      const tz = targetSoldier.rig.root.position.z;
      const ty = targetSoldier.rig.root.position.y;
      if (attacker.weaponType === 'bow') {
        this.spawnArrowFx(
          attacker.rig.root.position.x,
          attacker.rig.root.position.y,
          attacker.rig.root.position.z,
          tx,
          ty,
          tz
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
      if (targetSoldier.hp <= 0) {
        this.removeDeadSoldier(targetSoldier);
      }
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
      if (targetBuilding.hp <= 0) {
        this.destroyBuilding(targetBuilding);
      }
      this.snapshotDirty = true;
    }
  }

  // === メインシミュレーション ===

  private simulate(dtReal: number): void {
    this.updateFx(dtReal);

    // 建設完了ポップアニメ
    this.popAnimations.forEach((t, id) => {
      const next = Math.min(1, t + dtReal * 3.8);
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

    const speedMul =
      this.screen === 'playing' && !this.victory && this.hasPlayerCapital()
        ? GAME_CONFIG.time.speeds[this.speedIndex]
        : 0;
    const dtSim = dtReal * speedMul; // 戦闘クールタイム等（等速1xで現実秒）
    const dtHours = dtSim / this.realSecondsPerGameHour;

    // 住民・兵士の行動更新
    const calNow = this.getCalendar();
    const hourNow = this.screen === 'title' ? 9.5 : calNow.hour + calNow.minute / 60;
    const isSleepHours =
      hourNow >= GAME_CONFIG.citizens.sleepStartHour || hourNow < GAME_CONFIG.citizens.sleepEndHour;
    const isWorkHours =
      hourNow >= GAME_CONFIG.citizens.workStartHour && hourNow < GAME_CONFIG.citizens.workEndHour;
    const buildingById = new Map(this.buildings.map((b) => [b.id, b]));
    const capBld = this.buildings.find((b) => b.nationId === 0 && b.type === 'capital');
    const caps = this.getStorageCaps();

    const soldiersList = this.citizens.filter((c) => c.job === 'soldier');
    const activeTargetBuilding =
      this.invasionActive && this.invasionTargetIds.length > 0
        ? buildingById.get(this.invasionTargetIds[0]) ?? null
        : null;

    // 敵国が防衛発動すべきか判定
    const alertNationIds = new Set<number>();
    for (const s of soldiersList) {
      if (s.nationId !== 0 || !s.isDeployed) continue;
      for (const eb of this.buildings) {
        if (eb.nationId === 0) continue;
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

    // 配列のコピーを走査（戦闘中の死亡で配列変化するため）
    for (const c of this.citizens.slice()) {
      if (!this.citizens.includes(c)) continue;

      if (c.attackCooldownSec > 0 && dtSim > 0) {
        c.attackCooldownSec = Math.max(0, c.attackCooldownSec - dtSim);
      }
      if (c.attackAnimTimer > 0) {
        c.attackAnimTimer = Math.max(0, c.attackAnimTimer - dtReal);
      }

      // === 兵士の行動（侵略・防衛・警戒・就寝） ===
      if (c.job === 'soldier') {
        if (this.screen === 'title') {
          c.phase += dtReal * 2.1;
          c.rig.updateMotion(dtReal, 'attention', c.phase);
          c.rig.setHeadYaw(
            Math.sin(this.elapsedSec * 0.65 + c.slotIndex * 1.4) * HEAD_MAX_YAW_RAD * 0.45
          );
          continue;
        }

        const isDeployedPlayer = c.nationId === 0 && c.isDeployed;
        const isDefendingEnemy = c.nationId !== 0 && alertNationIds.has(c.nationId);

        if (isDeployedPlayer || isDefendingEnemy) {
          c.isSleepingInside = false;
          c.isSleepingOutside = false;
          c.rig.root.visible = true;

          // 最寄りの敵兵を探索
          let nearestEnemy: CitizenActor | null = null;
          let nearestEnemyDist = Infinity;
          for (const other of soldiersList) {
            if (other.nationId === c.nationId || !this.citizens.includes(other)) continue;
            if (c.nationId === 0 && other.nationId === 0) continue;
            const d = Math.hypot(
              other.rig.root.position.x - c.rig.root.position.x,
              other.rig.root.position.z - c.rig.root.position.z
            );
            const aggro = c.nationId === 0 ? 9.5 : GAME_CONFIG.enemies.aggroRadius + 4;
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
            c.rig.root.rotation.y += normalizeAngle(facing - c.rig.root.rotation.y) * Math.min(1, dtReal * 12);

            if (nearestEnemyDist <= wCfg.range * 0.96) {
              if (this.isInsideAttackCone(c, ex, ez, 0.25) && c.attackCooldownSec <= 0 && dtSim > 0) {
                this.performSoldierAttack(c, nearestEnemy, null);
              }
              c.phase += dtReal * (c.attackAnimTimer > 0 ? 5.2 : 2.2);
              c.rig.updateMotion(dtReal, c.attackAnimTimer > 0 ? atkMotion : 'attention', c.phase);
            } else if (dtSim > 0) {
              this.moveActorToward(
                c,
                ex,
                ez,
                GAME_CONFIG.citizens.soldierMoveSpeed * Math.min(3.5, speedMul),
                dtReal
              );
              c.phase += dtReal * 9.5;
              c.rig.updateMotion(dtReal, 'walk', c.phase);
            }
            continue;
          }

          // 自国の出陣兵で敵兵が近くにいなければ目標建物を攻撃
          if (isDeployedPlayer && activeTargetBuilding) {
            const bc = this.getBuildingWorldCenter(activeTargetBuilding);
            const edgeDist = this.getBuildingEdgeDistance(
              c.rig.root.position.x,
              c.rig.root.position.z,
              activeTargetBuilding
            );
            c.destination = GAME_CONFIG.buildings[activeTargetBuilding.type].name;
            const facing = Math.atan2(bc.wx - c.rig.root.position.x, bc.wz - c.rig.root.position.z);
            if (edgeDist <= wCfg.range) {
              c.status = '戦闘中';
              c.rig.root.rotation.y += normalizeAngle(facing - c.rig.root.rotation.y) * Math.min(1, dtReal * 12);
              if (c.attackCooldownSec <= 0 && dtSim > 0) {
                this.performSoldierAttack(c, null, activeTargetBuilding);
              }
              c.phase += dtReal * (c.attackAnimTimer > 0 ? 5.2 : 2.2);
              c.rig.updateMotion(dtReal, c.attackAnimTimer > 0 ? atkMotion : 'attention', c.phase);
            } else if (dtSim > 0) {
              c.status = '進軍中';
              this.moveActorToward(
                c,
                bc.wx,
                bc.wz,
                GAME_CONFIG.citizens.soldierMoveSpeed * Math.min(3.5, speedMul),
                dtReal
              );
              c.phase += dtReal * 9.5;
              c.rig.updateMotion(dtReal, 'walk', c.phase);
            }
            continue;
          }
        }

        // 平時の兵士（自国の22時〜6時は兵舎就寝、昼間は持ち場で警戒）
        const homeBld = c.homeBuildingId ? buildingById.get(c.homeBuildingId) ?? null : null;
        if (c.nationId === 0 && isSleepHours) {
          c.status = '就寝中';
          if (homeBld) {
            c.destination = '兵舎（宿舎）';
            if (c.isSleepingInside) {
              c.rig.root.visible = false;
              continue;
            }
            const door = this.getBuildingWorldCenter(homeBld);
            const dist = Math.hypot(door.wx - c.rig.root.position.x, door.doorZ - c.rig.root.position.z);
            if (dist < 0.55) {
              c.isSleepingInside = true;
              c.rig.root.visible = false;
            } else {
              c.rig.root.visible = true;
              this.moveActorToward(c, door.wx, door.doorZ, GAME_CONFIG.citizens.walkSpeed, dtReal, homeBld.id);
              c.phase += dtReal * 9;
              c.rig.updateMotion(dtReal, 'walk', c.phase);
            }
          } else {
            c.isSleepingOutside = true;
            c.rig.root.visible = true;
            c.destination = 'その場（野宿）';
            c.phase += dtReal * 2.0;
            c.rig.updateMotion(dtReal, 'sleep', c.phase);
          }
          continue;
        }

        if (c.isSleepingInside) {
          c.isSleepingInside = false;
          c.rig.root.visible = true;
          if (homeBld) {
            const door = this.getBuildingWorldCenter(homeBld);
            c.rig.root.position.set(door.wx, homeBld.baseHeight, door.doorZ);
          }
        }
        c.isSleepingOutside = false;
        c.rig.root.visible = true;
        c.status = '警戒中';
        c.destination = homeBld ? '兵舎・拠点周辺' : '城門警護';

        const distHome = Math.hypot(c.baseX - c.rig.root.position.x, c.baseZ - c.rig.root.position.z);
        if (distHome > 0.3) {
          this.moveActorToward(c, c.baseX, c.baseZ, 1.15, dtReal, homeBld?.id);
          c.phase += dtReal * 8.5;
          c.rig.setHeadYaw(0);
          c.rig.updateMotion(dtReal, 'walk', c.phase);
        } else {
          c.rig.root.rotation.y = THREE.MathUtils.damp(c.rig.root.rotation.y, 0, 5, dtReal);
          c.phase += dtReal * 2.1;
          c.rig.updateMotion(dtReal, 'attention', c.phase);
          c.rig.setHeadYaw(
            Math.sin(this.elapsedSec * 0.65 + c.slotIndex * 1.4) * HEAD_MAX_YAW_RAD * 0.5
          );
        }
        continue;
      }

      // === 民間人の行動（22時〜6時就寝） ===
      const homeBld = c.homeBuildingId ? buildingById.get(c.homeBuildingId) ?? null : null;
      const workBld = c.workBuildingId ? buildingById.get(c.workBuildingId) ?? null : null;

      if (isSleepHours) {
        c.workAnimActive = false;
        if (homeBld) {
          c.isSleepingOutside = false;
          c.status = '就寝中';
          c.destination = '自宅（民家）';
          if (c.isSleepingInside) {
            c.rig.root.visible = false;
            continue;
          }
          const door = this.getBuildingWorldCenter(homeBld);
          const dist = Math.hypot(door.wx - c.rig.root.position.x, door.doorZ - c.rig.root.position.z);
          if (dist < 0.5) {
            c.isSleepingInside = true;
            c.rig.root.visible = false;
            this.snapshotDirty = true;
          } else {
            c.rig.root.visible = true;
            this.moveActorToward(c, door.wx, door.doorZ, GAME_CONFIG.citizens.walkSpeed, dtReal, homeBld.id);
            c.phase += dtReal * 9.5;
            c.rig.setHeadYaw(0);
            c.rig.updateMotion(dtReal, 'walk', c.phase);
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
          c.phase += dtReal * 2.0;
          c.rig.updateMotion(dtReal, 'sleep', c.phase);
        }
        continue;
      }

      if (c.isSleepingInside) {
        c.isSleepingInside = false;
        c.rig.root.visible = true;
        if (homeBld) {
          const door = this.getBuildingWorldCenter(homeBld);
          c.rig.root.position.set(door.wx, homeBld.baseHeight, door.doorZ);
        }
        c.waitTimer = 0.2;
      }
      c.isSleepingOutside = false;
      c.rig.root.visible = true;

      // === 荷運び（輸送）AI ===
      if (c.job === 'carrier' && isWorkHours && this.screen === 'playing') {
        const carrySpeed = GAME_CONFIG.citizens.carrierSpeed * Math.min(3.0, Math.max(1, speedMul));
        if (c.carryingAmount > 0 && c.carryingResource) {
          // 最寄りの空きある宮廷か倉庫へ運ぶ
          let dest = c.carryDestId ? buildingById.get(c.carryDestId) ?? null : null;
          if (!dest || dest.nationId !== 0 || (dest.type !== 'capital' && dest.type !== 'warehouse')) {
            let bestDist = Infinity;
            for (const b of this.buildings) {
              if (b.nationId !== 0 || !b.completed) continue;
              if (b.type !== 'capital' && b.type !== 'warehouse') continue;
              const bc = this.getBuildingWorldCenter(b);
              const d = Math.hypot(bc.wx - c.rig.root.position.x, bc.doorZ - c.rig.root.position.z);
              if (d < bestDist) {
                bestDist = d;
                dest = b;
              }
            }
            c.carryDestId = dest?.id ?? null;
          }
          if (dest) {
            c.status = '輸送中';
            c.destination = `${GAME_CONFIG.buildings[dest.type].shortName}へ搬入`;
            const dc = this.getBuildingWorldCenter(dest);
            const dist = Math.hypot(dc.wx - c.rig.root.position.x, dc.doorZ - c.rig.root.position.z);
            if (dist < 0.72) {
              const res = c.carryingResource;
              const space = Math.max(0, caps[res] - this.resources[res]);
              const deposit = Math.min(space, c.carryingAmount);
              this.resources[res] += deposit;
              c.carryingAmount = 0;
              c.carryingResource = null;
              c.carryDestId = null;
              c.rig.setCarrying(false);
              this.snapshotDirty = true;
            } else if (dtSim > 0) {
              this.moveActorToward(c, dc.wx, dc.doorZ, carrySpeed, dtReal, dest.id);
            }
            c.phase += dtReal * (dtSim > 0 ? 9.2 : 2.0);
            c.rig.updateMotion(dtReal, 'carry', c.phase);
            continue;
          }
        } else {
          // 貯蔵の多い生産建物を探して取りに行く
          let src = c.carrySourceId ? buildingById.get(c.carrySourceId) ?? null : null;
          if (!src || src.nationId !== 0 || !src.storedResource || src.storedAmount <= 0) {
            let bestAmount = 0;
            src = null;
            for (const b of this.buildings) {
              if (b.nationId !== 0 || !b.completed || !b.storedResource || b.storedAmount <= 0) {
                continue;
              }
              const space = caps[b.storedResource] - this.resources[b.storedResource];
              if (space <= 0) continue;
              if (b.storedAmount > bestAmount) {
                bestAmount = b.storedAmount;
                src = b;
              }
            }
            c.carrySourceId = src?.id ?? null;
          }
          if (src && src.storedResource) {
            c.status = '輸送中';
            c.destination = `${GAME_CONFIG.buildings[src.type].shortName}へ集荷`;
            const sc = this.getBuildingWorldCenter(src);
            const dist = Math.hypot(sc.wx - c.rig.root.position.x, sc.doorZ - c.rig.root.position.z);
            if (dist < 0.72) {
              const res = src.storedResource;
              const space = Math.max(0, caps[res] - this.resources[res]);
              const take = Math.min(
                GAME_CONFIG.economy.carrierMaxLoad,
                Math.floor(src.storedAmount),
                space
              );
              if (take > 0) {
                src.storedAmount -= take;
                c.carryingResource = res;
                c.carryingAmount = take;
                c.carrySourceId = null;
                c.rig.setCarrying(true);
                this.snapshotDirty = true;
              } else {
                c.carrySourceId = null;
              }
            } else if (dtSim > 0) {
              this.moveActorToward(c, sc.wx, sc.doorZ, carrySpeed, dtReal, src.id);
            }
            c.phase += dtReal * (dtSim > 0 ? 9.0 : 2.0);
            c.rig.updateMotion(dtReal, 'walk', c.phase);
            continue;
          }
        }
      }

      // === 農夫・木こり・石工の勤務AI ===
      if (workBld && isWorkHours && c.job !== 'unemployed' && c.job !== 'carrier') {
        c.status = '勤務中';
        let tx = this.getBuildingWorldCenter(workBld).wx;
        let tz = this.getBuildingWorldCenter(workBld).doorZ + 0.35;
        let workMotion: HumanMotion = 'idle';
        let label = GAME_CONFIG.buildings[workBld.type].shortName;

        if (c.job === 'farmer') {
          workMotion = 'farm';
          tx += ((c.slotIndex % 3) - 1) * 0.55;
        } else if (c.job === 'miner') {
          workMotion = 'mine';
          tx += ((c.slotIndex % 2) === 0 ? -0.55 : 0.55);
        } else if (c.job === 'lumberjack') {
          workMotion = 'chop';
          if (workBld.activeTreeId !== null && this.terrainVisuals) {
            const tree = this.terrainVisuals.findNearestTree(
              workBld.originX,
              workBld.originZ,
              workBld.size,
              GAME_CONFIG.economy.lumberChopRadius
            );
            if (tree) {
              tx = tree.wx;
              tz = tree.wz + 0.48;
              label = '伐採作業（木）';
            }
          }
        }

        c.destination = label;
        const dist = Math.hypot(tx - c.rig.root.position.x, tz - c.rig.root.position.z);
        if (dist > 0.55) {
          this.moveActorToward(c, tx, tz, GAME_CONFIG.citizens.walkSpeed, dtReal, workBld.id);
          c.phase += dtReal * 8.5;
          c.rig.setHeadYaw(0);
          c.rig.updateMotion(dtReal, 'walk', c.phase);
        } else {
          c.rig.root.rotation.y = THREE.MathUtils.damp(c.rig.root.rotation.y, Math.PI, 4, dtReal);
          c.phase += dtReal * 2.8;
          c.rig.updateMotion(dtReal, workMotion, c.phase);
        }
        continue;
      }

      // === 自由時間（無職または勤務時間外） ===
      c.status = '自由時間';
      let anchorX = c.baseX;
      let anchorZ = c.baseZ;
      if (homeBld) {
        c.destination = '自宅周辺・城下';
        const hc = this.getBuildingWorldCenter(homeBld);
        anchorX = hc.wx;
        anchorZ = hc.doorZ + 0.55;
      } else if (capBld) {
        c.destination = '城下広場';
        const cc = this.getBuildingWorldCenter(capBld);
        anchorX = cc.wx;
        anchorZ = cc.doorZ + 0.85;
      } else {
        c.destination = '城下広場';
      }

      if (c.waitTimer > 0) {
        c.waitTimer -= dtReal;
        c.phase += dtReal * 2.2;
        c.headYaw = THREE.MathUtils.damp(c.headYaw, c.headYawTarget, 4.5, dtReal);
        c.rig.setHeadYaw(c.headYaw);
        c.rig.updateMotion(dtReal, 'idle', c.phase);
        if (c.waitTimer <= 0) {
          const rx = anchorX + (Math.random() - 0.5) * 4.2;
          const rz = anchorZ + (Math.random() - 0.5) * 3.4;
          if (this.isWalkableWorldPos(rx, rz)) {
            c.targetX = rx;
            c.targetZ = rz;
          } else {
            c.targetX = anchorX;
            c.targetZ = anchorZ;
          }
          c.headYawTarget = 0;
        }
      } else {
        const dist = this.moveActorToward(c, c.targetX, c.targetZ, 0.78, dtReal);
        if (dist < 0.22) {
          c.waitTimer = 1.4 + Math.random() * 2.2;
          c.headYawTarget = (Math.random() * 2 - 1) * HEAD_MAX_YAW_RAD * 0.85;
        } else {
          c.phase += dtReal * 8.5;
          c.headYaw = THREE.MathUtils.damp(c.headYaw, 0, 5.0, dtReal);
          c.rig.setHeadYaw(c.headYaw);
          c.rig.updateMotion(dtReal, 'walk', c.phase);
        }
      }
    }

    // 人同士のソフト分離（重なり防止）
    this.applyCitizenSeparation(dtReal);

    // 選択リング更新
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
      const sb = this.buildings.find((b) => b.id === this.selectedBuildingId);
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

    if (this.toastTimer > 0) {
      this.toastTimer -= dtReal;
      if (this.toastTimer <= 0) {
        this.statusToast = null;
        this.snapshotDirty = true;
      }
    }

    if (this.screen !== 'playing' || this.victory) return;
    if (speedMul <= 0 || !this.hasPlayerCapital()) return;

    this.totalGameHours += dtHours;

    const curSeason = this.getSeasonName();
    if (curSeason !== this.lastSeason) {
      this.lastSeason = curSeason;
      this.terrainVisuals?.rebuildTerrain(curSeason);
    }

    // 1. 建設進行
    for (const b of this.buildings) {
      if (b.nationId !== 0 || b.completed) continue;
      b.progressHours += dtHours;
      if (b.progressHours >= b.totalBuildHours) {
        b.completed = true;
        b.progressHours = b.totalBuildHours;
        const oldMesh = this.buildingMeshes.get(b.id);
        if (oldMesh && this.map) {
          const pos = oldMesh.position.clone();
          this.buildingGroup.remove(oldMesh);
          const built = buildVoxelBuilding(
            b.type,
            this.sharedMats,
            GAME_CONFIG.nations[0].bannerHex,
            GAME_CONFIG.nations[0].roofAccentHex
          );
          built.group.position.copy(pos);
          this.tagBuildingMeshes(built.group, b.id);
          b.soldierSpots = built.soldierSpots;
          this.buildingGroup.add(built.group);
          this.buildingMeshes.set(b.id, built.group);
          this.popAnimations.set(b.id, 0);
        }
        this.syncCitizenHomesAndJobs();
        gameAudio.playComplete(false);
        this.showToast(`${GAME_CONFIG.buildings[b.type].name}が完成しました。`, 'success');
        this.snapshotDirty = true;
      }
    }

    // 2. 建物生産（仕様書4：働き手がいなければ生産停止、宮廷の木+2/時は直接加算、他は建物貯蔵60まで）
    for (const b of this.buildings) {
      if (b.nationId !== 0 || !b.completed) continue;
      const cfg = GAME_CONFIG.buildings[b.type];
      const halfPenalty = b.hp <= b.maxHp * 0.5 ? 0.5 : 1.0;

      // 宮廷：直接資源に加える
      if (b.type === 'capital' && cfg.production) {
        b.productionTimerHours += dtHours * halfPenalty;
        while (b.productionTimerHours >= cfg.production.intervalHours) {
          b.productionTimerHours -= cfg.production.intervalHours;
          this.resources[cfg.production.resource] = Math.min(
            caps[cfg.production.resource],
            this.resources[cfg.production.resource] + cfg.production.amount
          );
        }
        continue;
      }

      const workers = this.getWorkersForBuilding(b.id).length;
      if (workers <= 0) continue;
      if (b.storedAmount >= GAME_CONFIG.economy.buildingStorageCap) continue;

      if (b.type === 'lumber' && this.terrainVisuals) {
        // 伐採：半径10マス以内の近い木から30分で1本切って木+6
        if (b.activeTreeId === null) {
          const nearest = this.terrainVisuals.findNearestTree(
            b.originX,
            b.originZ,
            b.size,
            GAME_CONFIG.economy.lumberChopRadius
          );
          if (nearest) {
            b.activeTreeId = nearest.id;
            b.activeTreeProgressHours = 0;
          }
        }
        if (b.activeTreeId !== null) {
          b.activeTreeProgressHours += dtHours * halfPenalty;
          if (b.activeTreeProgressHours >= GAME_CONFIG.economy.lumberChopHours) {
            const removed = this.terrainVisuals.removeTreeById(b.activeTreeId);
            b.activeTreeId = null;
            b.activeTreeProgressHours = 0;
            if (removed) {
              b.storedResource = 'wood';
              b.storedAmount = Math.min(
                GAME_CONFIG.economy.buildingStorageCap,
                b.storedAmount + GAME_CONFIG.economy.lumberWoodPerTree
              );
              this.snapshotDirty = true;
            }
          }
        }
      } else if (cfg.production) {
        b.productionTimerHours += dtHours * halfPenalty;
        while (
          b.productionTimerHours >= cfg.production.intervalHours &&
          b.storedAmount < GAME_CONFIG.economy.buildingStorageCap
        ) {
          b.productionTimerHours -= cfg.production.intervalHours;
          b.storedResource = cfg.production.resource;
          b.storedAmount = Math.min(
            GAME_CONFIG.economy.buildingStorageCap,
            b.storedAmount + cfg.production.amount
          );
          this.snapshotDirty = true;
        }
      }
    }

    // 3. 人口・兵の連続収支
    const dayFraction = dtHours / 24;
    const goldGain = this.population * GAME_CONFIG.economy.goldProducedPerPopPerDay * dayFraction;
    const foodUse =
      (this.population * GAME_CONFIG.economy.foodConsumedPerPopPerDay +
        this.soldiers * GAME_CONFIG.economy.foodConsumedPerSoldierPerDay) *
      dayFraction;

    this.resources.gold = Math.min(caps.gold, this.resources.gold + goldGain);
    this.resources.food = Math.max(0, this.resources.food - foodUse);

    // 4. 人口増加
    const housingCap = this.getHousingCap();
    if (this.population < housingCap && this.resources.food > 0) {
      this.popGrowthTimer += dtHours;
      if (this.popGrowthTimer >= GAME_CONFIG.economy.populationGrowthIntervalHours) {
        this.popGrowthTimer -= GAME_CONFIG.economy.populationGrowthIntervalHours;
        if (this.population < housingCap) {
          this.population += 1;
          const cap = this.buildings.find((b) => b.nationId === 0 && b.type === 'capital');
          if (cap) {
            const cc = this.getBuildingWorldCenter(cap);
            this.spawnCivilianActor(cc.wx, cap.baseHeight, cc.wz);
            this.syncCitizenHomesAndJobs();
          }
          this.snapshotDirty = true;
        }
      }
    } else {
      this.popGrowthTimer = 0;
    }

    // 5. 兵の訓練
    if (this.trainingQueue.length > 0) {
      this.trainingQueue[0].remainingHours -= dtHours;
      if (this.trainingQueue[0].remainingHours <= 0) {
        const done = this.trainingQueue.shift()!;
        this.soldiers += 1;
        this.addPlayerSoldierActor(done.weapon, done.buildingId);
        gameAudio.playTrainDone();
        this.showToast(
          `${GAME_CONFIG.weapons[done.weapon].name}兵1名の訓練が完了しました。`,
          'success'
        );
        this.snapshotDirty = true;
      }
    }
  }

  // === ライティング（24時間空色＆全体の色変化） ===

  private updateLighting(): void {
    const cal = this.getCalendar();
    const h = this.screen === 'title' ? 9.5 : cal.hour + cal.minute / 60;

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

    const sunArc = Math.sin(((h - 6) / 12) * Math.PI);
    const sunAngle = ((h - 6) / 24) * Math.PI * 2;
    this.sunLight.position.set(
      this.camTarget.x + Math.cos(sunAngle) * 70,
      Math.max(28, 30 + Math.max(0, sunArc) * 65),
      this.camTarget.z + Math.sin(sunAngle) * 55 + 22
    );
    this.sunLight.target.position.copy(this.camTarget);
    this.sunLight.target.updateMatrixWorld();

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
    const tintable = [
      mats.stone, mats.stoneDark, mats.plaster, mats.vermilion, mats.darkWood,
      mats.timber, mats.roofTile, mats.roofTrim, mats.straw, mats.paddyWater,
      mats.riceCrop, mats.dirt, mats.gravel, mats.bamboo, mats.pineLeaf,
      mats.skin, mats.armorDark,
    ];
    for (const m of tintable) {
      m.emissive.copy(_skyTargetColor);
      m.emissiveIntensity = bldTint;
    }

    mats.lanternGlow.emissiveIntensity = h >= 18 || h <= 6 ? 1.45 : 0.65;

    const humanTint = tintW * 0.78;
    for (const c of this.citizens) {
      c.rig.setAtmosphereTint(_skyTargetColor, humanTint);
    }
  }

  private updateCameraTransform(dtReal: number): void {
    if (this.screen === 'title') {
      this.azimuthDesired += dtReal * 0.08;
    } else {
      const panSpeed = GAME_CONFIG.camera.panSpeed * (this.frustumSize / 48);
      const fwdX = -Math.sin(this.azimuth);
      const fwdZ = -Math.cos(this.azimuth);
      const rightX = Math.cos(this.azimuth);
      const rightZ = -Math.sin(this.azimuth);

      // 建設仮置き中は矢印キーを1マス移動に使うため、パンはWASDのみにする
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
    // 高低差のある地形の側面ヒットでも境界ずれを起こさないよう法線方向へ微小に内側へ寄せる
    _vec3B.copy(hit.point);
    if (hit.face) {
      _vec3B.addScaledVector(hit.face.normal, -0.02);
    }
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
    const b = this.buildings.find((x) => x.id === bid);
    return b ? { building: b, dist: hits[0].distance } : null;
  }

  private updateHoverFromPointer(clientX: number, clientY: number): void {
    if (!this.activeBuildType || !this.map || this.lockedPlacement) return;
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
  }

  private handleKeyDown(e: KeyboardEvent): void {
    const tag = (e.target as HTMLElement | null)?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA') return;

    this.keys.add(e.code);
    if (this.screen !== 'playing') return;

    // 仮置き中の矢印キーは1マス移動
    if (this.activeBuildType && this.lockedPlacement) {
      if (e.code === 'ArrowUp') {
        e.preventDefault();
        this.nudgeLockedPlacement('up');
        return;
      }
      if (e.code === 'ArrowDown') {
        e.preventDefault();
        this.nudgeLockedPlacement('down');
        return;
      }
      if (e.code === 'ArrowLeft') {
        e.preventDefault();
        this.nudgeLockedPlacement('left');
        return;
      }
      if (e.code === 'ArrowRight') {
        e.preventDefault();
        this.nudgeLockedPlacement('right');
        return;
      }
    }

    if (e.code === 'Space') {
      e.preventDefault();
      this.togglePause();
    } else if (e.code === 'Digit1') {
      this.setSpeedIndex(1);
    } else if (e.code === 'Digit2') {
      this.setSpeedIndex(2);
    } else if (e.code === 'Digit3') {
      this.setSpeedIndex(3);
    } else if (e.code === 'Digit4') {
      this.setSpeedIndex(4);
    } else if (e.code === 'Digit5') {
      this.setSpeedIndex(5);
    } else if (e.code === 'Escape') {
      if (this.activeBuildType) {
        this.selectBuildType(null);
      } else if (this.invasionPlanningMode) {
        this.setInvasionPlanningMode(false);
      } else if (this.selectedBuildingId) {
        this.clearSelectedBuilding();
      } else if (this.selectedCitizenId) {
        this.clearSelectedCitizen();
      }
    }
  }

  private handleKeyUp(e: KeyboardEvent): void {
    this.keys.delete(e.code);
  }

  private handlePrimaryTap(clientX: number, clientY: number): void {
    if (this.screen !== 'playing' || this.victory) return;

    // 1. 建設モード（仕様書4：左クリックで仮置きのみ。決定ボタンで建設開始！）
    if (this.activeBuildType && this.map) {
      const tile = this.raycastTile(clientX, clientY);
      if (!tile) return;
      const sz = GAME_CONFIG.buildings[this.activeBuildType].size;
      const half = Math.floor(sz / 2);
      const ox = Math.max(0, Math.min(this.map.size - sz, tile.x - half));
      const oz = Math.max(0, Math.min(this.map.size - sz, tile.z - half));
      const validation = this.validatePlacement(this.activeBuildType, ox, oz);

      this.lockedPlacement = validation;
      this.hoverPlacement = validation;
      this.updatePreviewVisual(validation);
      gameAudio.playClick();
      if (!validation.valid && validation.reason) {
        this.showToast(validation.reason, 'error');
      }
      this.emitSnapshot(true);
      return;
    }

    // 2. 侵略計画モード（敵建物を複数クリックして対象追加・解除）
    if (this.invasionPlanningMode) {
      const bHit = this.raycastBuilding(clientX, clientY);
      if (bHit && bHit.building.nationId !== 0) {
        this.toggleInvasionTarget(bHit.building.id);
      }
      return;
    }

    // 3. 人物・建物の選択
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

    if (this.screen === 'playing' && this.activeBuildType && !this.lockedPlacement) {
      const now = performance.now();
      if (now - this.lastRaycastMs >= 32) {
        this.lastRaycastMs = now;
        this.updateHoverFromPointer(e.clientX, e.clientY);
      }
    }
  }

  private handlePointerUp(e: PointerEvent): void {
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

  // === 投影ラベル & スナップショット ===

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
      if (sx < -40 || sx > w + 40 || sy < -30 || sy > h + 30) return null;
      return { x: sx, y: sy };
    };

    for (const b of this.buildings) {
      if (b.completed || b.nationId !== 0) continue;
      const wx = b.originX + b.size / 2 - halfMap;
      const wz = b.originZ + b.size / 2 - halfMap;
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

    // ダメージを受けた建物のHPバー
    for (const b of this.buildings) {
      if (!b.completed || b.hp >= b.maxHp) continue;
      const wx = b.originX + b.size / 2 - halfMap;
      const wz = b.originZ + b.size / 2 - halfMap;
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

    // 侵略ターゲット順番バッジ
    this.invasionTargetIds.forEach((tid, idx) => {
      const b = this.buildings.find((x) => x.id === tid);
      if (!b) return;
      const wx = b.originX + b.size / 2 - halfMap;
      const wz = b.originZ + b.size / 2 - halfMap;
      const pos = project(wx, b.baseHeight + (b.type === 'capital' ? 5.6 : 3.2), wz);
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

    for (const n of this.nations) {
      if (n.defeated) continue;
      const t = this.map.tiles[getTileIndex(n.capitalCenterX, n.capitalCenterZ, this.map.size)];
      const wx = n.capitalCenterX + 0.5 - halfMap;
      const wz = n.capitalCenterZ + 0.5 - halfMap;
      const pos = project(wx, t.height + 5.1, wz);
      if (pos) {
        labels.push({
          id: `nat_${n.id}`,
          x: pos.x,
          y: pos.y,
          text: n.name,
          progress: 1,
          kind: 'nation',
          color: n.borderColor,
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
          { label: '作業内容', value: '耕す・収穫（食糧+5/30分）' },
          { label: '農作業熟練', value: `Lv.${c.skillLv}` },
        ];
        break;
      case 'lumberjack':
        jobDetails = [
          { label: '右手の持ち物', value: '斧' },
          { label: '作業内容', value: '木を切る（木+6/30分）' },
          { label: '伐採技術', value: `Lv.${c.skillLv}` },
        ];
        break;
      case 'miner':
        jobDetails = [
          { label: '右手の持ち物', value: 'つるはし' },
          { label: '作業内容', value: '石を打つ（石+3/30分）' },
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
          { label: '状態', value: c.isDeployed ? '侵略出陣中' : '待機・警戒' },
        ];
        break;
      }
      default:
        jobDetails = [
          { label: '就業状況', value: '未配属（職業から割当可）' },
          { label: '経済貢献', value: '金 +2 / 日 · 食糧 -1 / 日' },
        ];
        break;
    }

    return {
      id: c.id,
      name: c.name,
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

    const statusLines: BuildingStatusLine[] = [];

    if (!b.completed) {
      statusLines.push({ text: '建設中', tone: 'neutral' });
    } else if (b.nationId === 0) {
      const halfHp = b.hp <= b.maxHp * 0.5;
      if (halfHp) {
        statusLines.push({ text: '耐久力が半分以下で生産半減', tone: 'negative' });
      }
      if (cfg.housingBonus > 0) {
        statusLines.push({ text: `居住 +${cfg.housingBonus}`, tone: 'positive' });
      }
      if (cfg.maxSoldierBonus > 0) {
        statusLines.push({ text: `最大兵力 +${cfg.maxSoldierBonus}`, tone: 'positive' });
      }
      if (cfg.maxStorageBonus.gold) {
        statusLines.push({ text: `金保管 +${cfg.maxStorageBonus.gold}`, tone: 'positive' });
      }
      if (cfg.maxStorageBonus.food) {
        statusLines.push({ text: `食糧保管 +${cfg.maxStorageBonus.food}`, tone: 'positive' });
      }
      if (cfg.maxStorageBonus.wood) {
        statusLines.push({ text: `木保管 +${cfg.maxStorageBonus.wood}`, tone: 'positive' });
      }
      if (cfg.maxStorageBonus.stone) {
        statusLines.push({ text: `石保管 +${cfg.maxStorageBonus.stone}`, tone: 'positive' });
      }
      if (b.type === 'capital') {
        statusLines.push({ text: '木を直接生産中（+2/時）', tone: 'positive' });
      }
      if (b.type === 'farm' || b.type === 'lumber' || b.type === 'quarry') {
        if (workers === 0) {
          statusLines.push({ text: '働き手がいない', tone: 'negative' });
        } else if (b.storedAmount >= GAME_CONFIG.economy.buildingStorageCap) {
          statusLines.push({ text: '貯蔵が満杯', tone: 'negative' });
        } else if (b.type === 'lumber' && nearbyTreesCount === 0) {
          statusLines.push({ text: '周りに木がない', tone: 'negative' });
        } else {
          const resName = b.storedResource ? RESOURCE_LABELS[b.storedResource] : '資源';
          statusLines.push({
            text: `${resName}を生産中（${workers}名稼働）`,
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
      nearbyTreesCount,
      canTrainSoldiers: Boolean(cfg.canTrainSoldiers && b.nationId === 0 && b.completed),
      statusLines,
    };
  }

  private emitSnapshot(force = false): void {
    const now = performance.now();
    if (!force && !this.snapshotDirty && now - this.lastSnapshotEmit < 160) return;
    this.lastSnapshotEmit = now;
    this.snapshotDirty = false;

    const cal = this.getCalendar();
    const caps = this.getStorageCaps();
    const breakdown = this.computeResourceBreakdowns();
    const completedBuildingsCount: Record<BuildingType, number> = {
      capital: 0,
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
      ? this.buildings.find((b) => b.id === this.selectedBuildingId) ?? null
      : null;

    const jobInfo = this.getJobCounts();
    const availSoldiers = this.getAvailablePlayerSoldiersCount();
    const deployedSoldiers = this.getDeployedPlayerSoldiersCount();

    const targets: InvasionTargetItem[] = this.invasionTargetIds
      .map((id) => this.buildings.find((b) => b.id === id && b.nationId !== 0))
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
      population: this.population,
      housingCap: this.getHousingCap(),
      jobCounts: jobInfo.counts,
      unemployedCount: jobInfo.unemployed,
      soldiers: this.soldiers,
      maxSoldiers: this.getMaxSoldiers(),
      hasCapital: this.hasPlayerCapital(),
      hasCompletedBarracks: this.hasCompletedBarracks(),
      completedBuildingsCount,
      constructing,
      trainingQueue: this.trainingQueue.map((item) => ({ ...item })),
      activeBuildType: this.activeBuildType,
      lockedPlacement: this.lockedPlacement,
      hoverPlacement: this.hoverPlacement,
      selectedCitizen: selActor ? this.buildCitizenSnapshot(selActor) : null,
      selectedBuilding: selBld ? this.buildSelectedBuildingSnapshot(selBld) : null,
      invasion: {
        planningMode: this.invasionPlanningMode,
        active: this.invasionActive,
        targets,
        deployCount: Math.max(1, Math.min(Math.max(1, availSoldiers), this.invasionDeployCount)),
        availableSoldiers: availSoldiers,
        deployedSoldiers,
      },
      enemyCapitalsRemaining,
      victory: this.victory,
      nations: this.nations.slice(),
      floatingLabels: this.projectFloatingLabels(),
      statusToast: this.statusToast,
      muted: gameAudio.muted,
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
    const dtReal = Math.min(0.1, Math.max(0.001, (now - this.lastTimeMs) / 1000));
    this.lastTimeMs = now;
    this.elapsedSec += dtReal;

    this.simulate(dtReal);
    this.updateCameraTransform(dtReal);
    this.updateLighting();

    if (this.terrainVisuals) {
      this.terrainVisuals.waterMesh.position.y = Math.sin(this.elapsedSec * 1.8) * 0.02;
    }

    this.renderer.render(this.scene, this.camera);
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
    this.sharedMats.dispose();
    if (this.scene.environment) {
      this.scene.environment.dispose();
    }
    this.pmrem.dispose();
    this.renderer.dispose();
    if (dom.parentElement === this.container) {
      this.container.removeChild(dom);
    }
  }
}

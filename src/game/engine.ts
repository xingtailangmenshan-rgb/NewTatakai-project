import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { gameAudio } from './audio';
import {
  GAME_CONFIG,
  type BuildingType,
  type CitizenStatus,
  type HumanJob,
  type ResourceAmount,
  type ResourceKey,
} from './config';
import { assignTerritories, findEnemyCapitalOrigins, generateMap, getTileIndex, inBounds } from './mapGen';
import { randomSeedString } from './noise';
import { createTerrainVisuals, type TerrainVisuals } from './terrainMesh';
import { initTouchGestureManager, type TouchGestureManager } from './touchGestures';
import type {
  BuildingInstance,
  CitizenSnapshot,
  FloatingLabel,
  GameSnapshot,
  MapData,
  NationState,
  PlacementValidation,
  ResourceBreakdown,
  TrainingItem,
} from './types';
import {
  buildScaffolding,
  buildVoxelBuilding,
  createSharedVoxelMaterials,
  type SharedVoxelMaterials,
} from './voxelModels';
import { createHumanRig, HEAD_MAX_YAW_RAD, type HumanRig } from './humanRig';

// GC回避用の事前確保オブジェクト
const _vec3A = new THREE.Vector3();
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

function formatRemaining(hours: number): string {
  const totalMin = Math.max(0, Math.ceil(hours * 60));
  const h = Math.floor(totalMin / 60);
  const m = totalMin % 60;
  return `${h}:${String(m).padStart(2, '0')}`;
}

interface CitizenActor {
  id: string;
  name: string;
  rig: HumanRig;
  job: HumanJob;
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
  patrolRadius: number;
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
  private previewGroup = new THREE.Group();

  private terrainVisuals: TerrainVisuals | null = null;
  private buildingMeshes = new Map<string, THREE.Group>();
  private popAnimations = new Map<string, number>();
  private citizens: CitizenActor[] = [];
  private citizenSeq = 1;
  private selectedCitizenId: string | null = null;
  private selectionRing: THREE.Mesh;

  private previewMesh: THREE.Group | null = null;
  private previewType: BuildingType | null = null;
  private previewRing: THREE.LineLoop | null = null;
  private territoryPreviewRing: THREE.LineLoop | null = null;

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
  private map: MapData | null = null;
  private nations: NationState[] = [];
  private buildings: BuildingInstance[] = [];
  private buildingSeq = 1;
  private trainingSeq = 1;

  private totalGameHours = GAME_CONFIG.time.initialHour;
  private realSecondsPerGameHour: number = GAME_CONFIG.time.realSecondsPerGameHourAt1x;
  private speedIndex = 0; // 0 = 停止
  private lastNonZeroSpeedIndex = 1; // 等速(1x)

  private resources: ResourceAmount = { ...GAME_CONFIG.economy.initialResources };
  private population = GAME_CONFIG.economy.initialPopulation;
  private soldiers = GAME_CONFIG.economy.initialSoldiers;
  private popGrowthTimer = 0;
  private trainingQueue: TrainingItem[] = [];

  private activeBuildType: BuildingType | null = null;
  private hoverPlacement: PlacementValidation | null = null;
  private lockedPlacement: PlacementValidation | null = null;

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

    // Software WebGL 検出（レンダリングコストのみ調整）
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
    this.renderer.setSize(container.clientWidth || window.innerWidth, container.clientHeight || window.innerHeight);
    container.appendChild(this.renderer.domElement);

    this.renderer.domElement.addEventListener('webglcontextlost', (e) => {
      e.preventDefault();
    });

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0xcbdce6);
    this.scene.fog = new THREE.FogExp2(0xcbdce6, 0.0052);

    // RoomEnvironment でPBR反射を初期化
    this.pmrem = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = this.pmrem.fromScene(new RoomEnvironment(), 0.04).texture;

    // 平行投影（クォータービュー）カメラ
    const aspect = (container.clientWidth || window.innerWidth) / (container.clientHeight || window.innerHeight);
    this.camera = new THREE.OrthographicCamera(
      (-this.frustumSize * aspect) / 2,
      (this.frustumSize * aspect) / 2,
      this.frustumSize / 2,
      -this.frustumSize / 2,
      1,
      450
    );

    // 3点ライティング（暖色キー＋寒色ヘミスフィア＋リム）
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

    this.scene.add(this.worldGroup);
    this.worldGroup.add(this.buildingGroup);
    this.worldGroup.add(this.actorGroup);
    this.worldGroup.add(this.previewGroup);

    // タイトル画面の背景用ワールドをランダム生成
    this.loadWorld(randomSeedString(), 'title');

    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }

    // イベント購読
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

  // === 外部UIからの操作 ===

  public startNewGame(customSeed?: string): void {
    gameAudio.playClick();
    const seed = customSeed && customSeed.trim().length > 0 ? customSeed.trim() : randomSeedString();
    this.loadWorld(seed, 'playing');
    this.showToast(`世界を生成しました（シード：${seed}）。まずは「建築」から首都を置いてください。`, 'info');
    this.emitSnapshot(true);
  }

  public returnToTitle(): void {
    gameAudio.playClick();
    this.activeBuildType = null;
    this.lockedPlacement = null;
    this.hoverPlacement = null;
    this.clearPreview();
    this.screen = 'title';
    this.speedIndex = 0;
    this.frustumDesired = 56;
    this.emitSnapshot(true);
  }

  public setSpeedIndex(idx: number): void {
    if (this.screen !== 'playing') return;
    const clamped = Math.max(0, Math.min(GAME_CONFIG.time.speeds.length - 1, idx));
    if (clamped > 0 && !this.hasPlayerCapital()) {
      this.showToast('首都を置くまで時間は進められません。', 'info');
      gameAudio.playError();
      return;
    }
    this.speedIndex = clamped;
    if (clamped > 0) this.lastNonZeroSpeedIndex = clamped;
    gameAudio.playClick();
    this.emitSnapshot(true);
  }

  public togglePause(): void {
    if (this.screen !== 'playing') return;
    if (!this.hasPlayerCapital()) {
      this.showToast('首都を置くまで時間は停止しています。', 'info');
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
    if (this.screen !== 'playing') return;
    if (type === null) {
      this.activeBuildType = null;
      this.lockedPlacement = null;
      this.hoverPlacement = null;
      this.clearPreview();
      this.emitSnapshot(true);
      return;
    }
    const cfg = GAME_CONFIG.buildings[type];
    if (cfg.unique && this.hasPlayerCapital()) {
      return;
    }
    if (cfg.requiresCapital && !this.hasPlayerCapital()) {
      this.showToast('先に首都（宮廷）を建設してください。', 'error');
      gameAudio.playError();
      return;
    }
    gameAudio.playClick();
    this.activeBuildType = type;
    this.lockedPlacement = null;
    this.hoverPlacement = null;
    this.ensurePreviewMesh(type);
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
    this.placeBuilding(this.activeBuildType, this.lockedPlacement.originX, this.lockedPlacement.originZ);
  }

  public queueSoldierTraining(): void {
    if (this.screen !== 'playing') return;
    if (!this.hasCompletedBarracks()) {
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
      remainingHours: GAME_CONFIG.military.trainHours,
      totalHours: GAME_CONFIG.military.trainHours,
    });
    gameAudio.playPlace();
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

  // === ワールド読み込み・リセット ===

  private loadWorld(seed: string, targetScreen: 'title' | 'playing'): void {
    this.screen = targetScreen;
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
    this.selectionRing.visible = false;
    this.totalGameHours = GAME_CONFIG.time.initialHour;
    this.speedIndex = 0; // 首都を置くまで停止
    this.lastNonZeroSpeedIndex = 1;
    this.resources = { ...GAME_CONFIG.economy.initialResources };
    this.population = GAME_CONFIG.economy.initialPopulation;
    this.soldiers = GAME_CONFIG.economy.initialSoldiers;
    this.popGrowthTimer = 0;
    this.activeBuildType = null;
    this.lockedPlacement = null;
    this.hoverPlacement = null;
    this.lastSeason = this.getSeasonName();

    const maxAniso = this.renderer.capabilities.getMaxAnisotropy();
    this.terrainVisuals = createTerrainVisuals(map, maxAniso, this.lastSeason);
    this.worldGroup.add(this.terrainVisuals.root);

    // 初期カメラ位置を中央の首都候補平地に合わせる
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

    // タイトル画面では風景に映えるように見本の首都と、人口分の住民・足軽を見本配置
    if (targetScreen === 'title') {
      const sample = buildVoxelBuilding('capital', this.sharedMats, 0xeab308, 0xd4a438);
      const t = map.tiles[getTileIndex(focus.x + 2, focus.z + 2, map.size)];
      sample.group.position.set(fx, t.height, fz);
      this.buildingGroup.add(sample.group);

      this.spawnInitialPopulation(fx, t.height, fz, GAME_CONFIG.economy.initialPopulation);
      for (let i = 0; i < 2; i++) {
        this.spawnCitizenSoldierAt(fx + (i === 0 ? -1.15 : 1.15), t.height, fz + 2.85, null);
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
    this.citizens = [];
    this.selectedCitizenId = null;
    this.selectionRing.visible = false;
    this.popAnimations.clear();
    this.clearPreview();
  }

  // === 建物判定・配置・敵国生成 ===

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

  private canAfford(type: BuildingType): boolean {
    const cost = GAME_CONFIG.buildings[type].cost;
    if (cost.gold && this.resources.gold < cost.gold) return false;
    if (cost.food && this.resources.food < cost.food) return false;
    if (cost.wood && this.resources.wood < cost.wood) return false;
    if (cost.stone && this.resources.stone < cost.stone) return false;
    return true;
  }

  private validatePlacement(type: BuildingType, originX: number, originZ: number): PlacementValidation {
    const cfg = GAME_CONFIG.buildings[type];
    const sz = cfg.size;
    if (!this.map) {
      return { valid: false, reason: 'マップが読み込まれていません。', originX, originZ, size: sz, baseHeight: 0 };
    }
    const mapSize = this.map.size;
    if (originX < 0 || originZ < 0 || originX + sz > mapSize || originZ + sz > mapSize) {
      return { valid: false, reason: 'マップ範囲外です。', originX, originZ, size: sz, baseHeight: 0 };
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
      return { valid: false, reason: '木材または資源が不足しています。', originX, originZ, size: sz, baseHeight };
    }
    if (type !== 'capital' && !this.hasPlayerCapital()) {
      return { valid: false, reason: '先に首都（宮廷）を建設してください。', originX, originZ, size: sz, baseHeight };
    }
    if (outsideTerritory) {
      return { valid: false, reason: '統治可能範囲の外には建てられません。', originX, originZ, size: sz, baseHeight };
    }
    if (hasOverlap) {
      return { valid: false, reason: '他の建物と重なっています。', originX, originZ, size: sz, baseHeight };
    }
    if (hasWater || hasRiver) {
      return { valid: false, reason: '水域・河川の上には建てられません。', originX, originZ, size: sz, baseHeight };
    }
    if (hasSwamp) {
      return { valid: false, reason: '沼地の上には建てられません。', originX, originZ, size: sz, baseHeight };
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

    if (cfg.requiredNearbyBiome) {
      const { biomes, radius, label } = cfg.requiredNearbyBiome;
      let found = false;
      for (let z = originZ - radius; z < originZ + sz + radius && !found; z++) {
        for (let x = originX - radius; x < originX + sz + radius && !found; x++) {
          if (!inBounds(x, z, mapSize)) continue;
          // 建物外周からのチェビシェフ距離 <= radius
          const dx = x < originX ? originX - x : x >= originX + sz ? x - (originX + sz - 1) : 0;
          const dz = z < originZ ? originZ - z : z >= originZ + sz ? z - (originZ + sz - 1) : 0;
          if (Math.hypot(dx, dz) <= radius + 0.05) {
            const tile = this.map.tiles[getTileIndex(x, z, mapSize)];
            if (biomes.includes(tile.biome)) {
              found = true;
            }
          }
        }
      }
      if (!found) {
        return {
          valid: false,
          reason: `3マス以内に${label}が必要です。`,
          originX,
          originZ,
          size: sz,
          baseHeight,
        };
      }
    }

    return { valid: true, reason: null, originX, originZ, size: sz, baseHeight };
  }

  private clearFootprintDecor(originX: number, originZ: number, sz: number): void {
    this.terrainVisuals?.clearDecorInRect(originX, originZ, sz);
  }

  private placeBuilding(type: BuildingType, originX: number, originZ: number): void {
    if (!this.map) return;
    const cfg = GAME_CONFIG.buildings[type];
    const check = this.validatePlacement(type, originX, originZ);
    if (!check.valid) return;

    // コスト支払い
    if (cfg.cost.gold) this.resources.gold -= cfg.cost.gold;
    if (cfg.cost.food) this.resources.food -= cfg.cost.food;
    if (cfg.cost.wood) this.resources.wood -= cfg.cost.wood;
    if (cfg.cost.stone) this.resources.stone -= cfg.cost.stone;

    const id = `b_${this.buildingSeq++}`;
    const sz = cfg.size;
    const instant = cfg.buildHours <= 0;

    // 標高差0の敷地上の木・岩だけ撤去（地形の整地変更は行わない）
    this.clearFootprintDecor(originX, originZ, sz);

    for (let dz = 0; dz < sz; dz++) {
      for (let dx = 0; dx < sz; dx++) {
        this.map.tiles[getTileIndex(originX + dx, originZ + dz, this.map.size)].buildingId = id;
      }
    }

    const halfMap = this.map.size / 2;
    const wx = originX + sz / 2 - halfMap;
    const wz = originZ + sz / 2 - halfMap;

    const instance: BuildingInstance = {
      id,
      type,
      nationId: 0,
      originX,
      originZ,
      size: sz,
      baseHeight: check.baseHeight,
      progressHours: instant ? cfg.buildHours : 0,
      totalBuildHours: cfg.buildHours,
      completed: instant,
      productionTimerHours: 0,
    };

    if (instant) {
      const built = buildVoxelBuilding(
        type,
        this.sharedMats,
        GAME_CONFIG.nations[0].bannerHex,
        GAME_CONFIG.nations[0].roofAccentHex
      );
      built.group.position.set(wx, check.baseHeight, wz);
      instance.soldierSpots = built.soldierSpots;
      this.buildingGroup.add(built.group);
      this.buildingMeshes.set(id, built.group);
      this.popAnimations.set(id, 0);
    } else {
      const scaffold = buildScaffolding(sz, this.sharedMats);
      scaffold.position.set(wx, check.baseHeight, wz);
      this.buildingGroup.add(scaffold);
      this.buildingMeshes.set(id, scaffold);
    }

    this.buildings.push(instance);

    if (type === 'capital') {
      // 首都を置いた直後に敵の首都4つを自動配置 & 統治範囲計算 & 時間開始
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
      this.spawnEnemyCapitals(originX, originZ);
      assignTerritories(this.map, this.nations);
      this.terrainVisuals?.rebuildBorders();
      this.spawnInitialPopulation(wx, check.baseHeight, wz, this.population);

      // 建設モードを解除し、時間を等速で開始
      this.activeBuildType = null;
      this.lockedPlacement = null;
      this.hoverPlacement = null;
      this.clearPreview();
      this.speedIndex = 1;
      this.lastNonZeroSpeedIndex = 1;
      gameAudio.playComplete(true);
      this.showToast('首都を築き、周辺4か国が現れました。時間が動き出します。', 'success');
    } else {
      gameAudio.playPlace();
      this.showToast(`${cfg.name}の建設を開始しました。`, 'info');
      // 資源が足りるなら連続建設モードを継続できるようロックだけ解除
      this.lockedPlacement = null;
      if (!this.canAfford(type)) {
        this.activeBuildType = null;
        this.hoverPlacement = null;
        this.clearPreview();
      }
    }

    this.emitSnapshot(true);
  }

  private spawnEnemyCapitals(playerOriginX: number, playerOriginZ: number): void {
    if (!this.map) return;
    const enemyOrigins = findEnemyCapitalOrigins(this.map, playerOriginX, playerOriginZ);
    const sz = GAME_CONFIG.buildings.capital.size;
    const halfMap = this.map.size / 2;

    enemyOrigins.forEach((origin, i) => {
      if (!this.map) return;
      const palette = GAME_CONFIG.nations[i + 1];
      if (!palette) return;

      let sumH = 0;
      for (let dz = 0; dz < sz; dz++) {
        for (let dx = 0; dx < sz; dx++) {
          sumH += this.map.tiles[getTileIndex(origin.x + dx, origin.z + dz, this.map.size)].height;
        }
      }
      const baseHeight = Math.round((sumH / (sz * sz)) * 2) / 2;

      for (let dz = 0; dz < sz; dz++) {
        for (let dx = 0; dx < sz; dx++) {
          const t = this.map.tiles[getTileIndex(origin.x + dx, origin.z + dz, this.map.size)];
          t.height = baseHeight;
          t.buildingId = `enemy_cap_${palette.id}`;
        }
      }
      this.terrainVisuals?.clearDecorInRect(origin.x, origin.z, sz);

      const built = buildVoxelBuilding('capital', this.sharedMats, palette.bannerHex, palette.roofAccentHex);
      const wx = origin.x + sz / 2 - halfMap;
      const wz = origin.z + sz / 2 - halfMap;
      built.group.position.set(wx, baseHeight, wz);
      this.buildingGroup.add(built.group);
      this.buildingMeshes.set(`enemy_cap_${palette.id}`, built.group);

      this.nations.push({
        id: palette.id,
        name: palette.name,
        capitalCenterX: origin.x + Math.floor(sz / 2),
        capitalCenterZ: origin.z + Math.floor(sz / 2),
        borderColor: palette.borderColor,
        isPlayer: false,
      });

      this.buildings.push({
        id: `enemy_cap_${palette.id}`,
        type: 'capital',
        nationId: palette.id,
        originX: origin.x,
        originZ: origin.z,
        size: sz,
        baseHeight,
        progressHours: 0,
        totalBuildHours: 0,
        completed: true,
        productionTimerHours: 0,
      });
    });

    // 敵首都の整地を地形メッシュへ一括反映
    this.terrainVisuals?.rebuildTerrain(this.getSeasonName());
  }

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

  private isWalkableWorldPos(wx: number, wz: number): boolean {
    if (!this.map) return false;
    const half = this.map.size / 2;
    const tx = Math.floor(wx + half);
    const tz = Math.floor(wz + half);
    if (!inBounds(tx, tz, this.map.size)) return false;
    const t = this.map.tiles[getTileIndex(tx, tz, this.map.size)];
    return t.biome !== 'water' || t.isFord;
  }

  private getBuildingWorldCenter(b: BuildingInstance): { wx: number; wz: number; doorZ: number } {
    const halfMap = (this.map?.size ?? 100) / 2;
    const wx = b.originX + b.size / 2 - halfMap;
    const wz = b.originZ + b.size / 2 - halfMap;
    return { wx, wz, doorZ: wz + b.size / 2 + 0.42 };
  }

  private makeCitizenName(seq: number): string {
    const base = CITIZEN_NAMES[(seq - 1) % CITIZEN_NAMES.length];
    const cycle = Math.floor((seq - 1) / CITIZEN_NAMES.length);
    return cycle === 0 ? base : `${base}${cycle + 1}`;
  }

  private applyJobProfile(c: CitizenActor, job: HumanJob): void {
    const profile = GAME_CONFIG.citizens.jobs[job];
    const hpRatio = c.maxHp > 0 ? c.hp / c.maxHp : 1;
    const bonus = (c.slotIndex % 3) * 5;
    c.job = job;
    c.maxHp = profile.baseHp + bonus;
    c.hp = Math.max(1, Math.min(c.maxHp, Math.round(c.maxHp * hpRatio)));
    c.atk = profile.atk + (c.slotIndex % 2);
    c.def = profile.def + (c.slotIndex % 2);
    c.weapon = profile.weapon;
    c.armor = profile.armor;
    if (c.rig.getJob() !== job) {
      c.rig.setJob(job, GAME_CONFIG.nations[0].bannerHex);
    }
  }

  private spawnCivilianActor(cx: number, y: number, cz: number): CitizenActor {
    const seq = this.citizenSeq++;
    const id = `cit_${seq}`;
    const angle = Math.random() * Math.PI * 2;
    const dist = 2.6 + Math.random() * 2.8;
    let ox = cx + Math.cos(angle) * dist;
    let oz = cz + Math.sin(angle) * dist;
    if (!this.isWalkableWorldPos(ox, oz)) {
      ox = cx;
      oz = cz + 3.0;
    }
    const gy = this.getGroundHeightAtWorld(ox, oz, y);
    const rig = createHumanRig('unemployed', GAME_CONFIG.nations[0].bannerHex);
    rig.hitbox.userData.citizenId = id;
    rig.root.position.set(ox, gy, oz);
    rig.root.rotation.y = Math.random() * Math.PI * 2;
    this.actorGroup.add(rig.root);

    const profile = GAME_CONFIG.citizens.jobs.unemployed;
    const bonus = (seq % 3) * 5;
    const actor: CitizenActor = {
      id,
      name: this.makeCitizenName(seq),
      rig,
      job: 'unemployed',
      hp: profile.baseHp + bonus,
      maxHp: profile.baseHp + bonus,
      atk: profile.atk + (seq % 2),
      def: profile.def + (seq % 2),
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
      waitTimer: Math.random() * 1.8,
      phase: Math.random() * Math.PI * 2,
      headYaw: 0,
      headYawTarget: 0,
      isSleepingInside: false,
      isSleepingOutside: false,
      morale: 82 + (seq % 15),
      skillLv: 1 + (seq % 3),
      patrolRadius: 3.4,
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

  private removeOneCivilianForMilitary(): void {
    // 無職・選択されていない住民を優先して1名訓練へ送り出す
    let idx = this.citizens.findIndex(
      (c) => c.job === 'unemployed' && c.id !== this.selectedCitizenId
    );
    if (idx < 0) {
      idx = this.citizens.findIndex((c) => c.job !== 'soldier' && c.id !== this.selectedCitizenId);
    }
    if (idx < 0) {
      idx = this.citizens.findIndex((c) => c.job !== 'soldier');
    }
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

  private spawnCitizenSoldierAt(
    wx: number,
    wy: number,
    wz: number,
    barrackId: string | null
  ): CitizenActor {
    const seq = this.citizenSeq++;
    const id = `cit_${seq}`;
    const rig = createHumanRig('soldier', GAME_CONFIG.nations[0].bannerHex);
    rig.hitbox.userData.citizenId = id;
    rig.root.position.set(wx, wy, wz);
    rig.root.rotation.y = 0;
    this.actorGroup.add(rig.root);

    const profile = GAME_CONFIG.citizens.jobs.soldier;
    const bonus = (seq % 4) * 5;
    const actor: CitizenActor = {
      id,
      name: this.makeCitizenName(seq),
      rig,
      job: 'soldier',
      hp: profile.baseHp + bonus,
      maxHp: profile.baseHp + bonus,
      atk: profile.atk + (seq % 3),
      def: profile.def + (seq % 2),
      weapon: profile.weapon,
      armor: profile.armor,
      status: '警戒中',
      destination: '兵舎の庭',
      homeBuildingId: barrackId,
      workBuildingId: barrackId,
      slotIndex: seq,
      baseX: wx,
      baseZ: wz,
      targetX: wx,
      targetZ: wz,
      waitTimer: 2 + Math.random() * 2,
      phase: Math.random() * Math.PI * 2,
      headYaw: 0,
      headYawTarget: 0,
      isSleepingInside: false,
      isSleepingOutside: false,
      morale: 90 + (seq % 10),
      skillLv: 2 + (seq % 3),
      patrolRadius: 2.0,
    };
    this.citizens.push(actor);
    return actor;
  }

  private addSoldierActor(): void {
    if (!this.map) return;
    const completedBarracks = this.buildings.filter(
      (b) => b.nationId === 0 && b.type === 'barracks' && b.completed
    );
    if (completedBarracks.length === 0) return;

    const halfMap = this.map.size / 2;
    const soldierCount = this.citizens.filter((c) => c.job === 'soldier').length;
    const bIdx = Math.floor(soldierCount / 10) % completedBarracks.length;
    const slotIdx = soldierCount % 10;
    const barrack = completedBarracks[bIdx];
    const spot = barrack.soldierSpots?.[slotIdx] ?? {
      x: (slotIdx % 5) * 0.65 - 1.3,
      y: 0.24,
      z: 0.8 + Math.floor(slotIdx / 5) * 0.75,
    };

    const wx = barrack.originX + barrack.size / 2 - halfMap + spot.x;
    const wz = barrack.originZ + barrack.size / 2 - halfMap + spot.z;
    this.spawnCitizenSoldierAt(wx, barrack.baseHeight + spot.y, wz, barrack.id);
    this.syncCitizenHomesAndJobs();
  }

  private syncCitizenHomesAndJobs(): void {
    const validIds = new Set(
      this.buildings.filter((b) => b.nationId === 0 && b.completed).map((b) => b.id)
    );
    const houses = this.buildings.filter(
      (b) => b.nationId === 0 && b.completed && b.type === 'house'
    );
    const barracksList = this.buildings.filter(
      (b) => b.nationId === 0 && b.completed && b.type === 'barracks'
    );
    const workplaces = this.buildings.filter(
      (b) =>
        b.nationId === 0 &&
        b.completed &&
        (b.type === 'farm' || b.type === 'lumber' || b.type === 'quarry')
    );

    // 存在しない建物参照をクリア
    for (const c of this.citizens) {
      if (c.homeBuildingId && !validIds.has(c.homeBuildingId)) {
        c.homeBuildingId = null;
      }
      if (c.workBuildingId && !validIds.has(c.workBuildingId)) {
        c.workBuildingId = null;
        if (c.job !== 'soldier') {
          this.applyJobProfile(c, 'unemployed');
        }
      }
    }

    // 民家の居住割り当て（1棟につき5人まで）
    const houseOccupancy = new Map<string, number>();
    for (const h of houses) houseOccupancy.set(h.id, 0);
    for (const c of this.citizens) {
      if (c.job !== 'soldier' && c.homeBuildingId && houseOccupancy.has(c.homeBuildingId)) {
        houseOccupancy.set(c.homeBuildingId, (houseOccupancy.get(c.homeBuildingId) ?? 0) + 1);
      }
    }
    for (const c of this.citizens) {
      if (c.job === 'soldier' || c.homeBuildingId !== null) continue;
      for (const h of houses) {
        const occ = houseOccupancy.get(h.id) ?? 0;
        if (occ < GAME_CONFIG.citizens.houseCapacity) {
          c.homeBuildingId = h.id;
          houseOccupancy.set(h.id, occ + 1);
          break;
        }
      }
    }

    // 兵士の宿舎（兵舎）割り当て
    const barrackOccupancy = new Map<string, number>();
    for (const br of barracksList) barrackOccupancy.set(br.id, 0);
    for (const c of this.citizens) {
      if (c.job === 'soldier' && c.homeBuildingId && barrackOccupancy.has(c.homeBuildingId)) {
        barrackOccupancy.set(c.homeBuildingId, (barrackOccupancy.get(c.homeBuildingId) ?? 0) + 1);
      }
    }
    for (const c of this.citizens) {
      if (c.job !== 'soldier' || c.homeBuildingId !== null) continue;
      for (const br of barracksList) {
        const occ = barrackOccupancy.get(br.id) ?? 0;
        if (occ < GAME_CONFIG.citizens.barracksCapacity) {
          c.homeBuildingId = br.id;
          c.workBuildingId = br.id;
          barrackOccupancy.set(br.id, occ + 1);
          break;
        }
      }
    }

    // 民間人の職業割り当て（完成した農場・伐採所・石切屋に各2名）
    const workOccupancy = new Map<string, number>();
    for (const w of workplaces) workOccupancy.set(w.id, 0);
    for (const c of this.citizens) {
      if (c.job !== 'soldier' && c.workBuildingId && workOccupancy.has(c.workBuildingId)) {
        workOccupancy.set(c.workBuildingId, (workOccupancy.get(c.workBuildingId) ?? 0) + 1);
      }
    }
    for (const c of this.citizens) {
      if (c.job !== 'unemployed') continue;
      for (const w of workplaces) {
        const occ = workOccupancy.get(w.id) ?? 0;
        if (occ < 2) {
          c.workBuildingId = w.id;
          workOccupancy.set(w.id, occ + 1);
          const nextJob: HumanJob =
            w.type === 'farm' ? 'farmer' : w.type === 'lumber' ? 'lumberjack' : 'miner';
          this.applyJobProfile(c, nextJob);
          break;
        }
      }
    }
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
          opacity: 0.56,
          roughness: 0.4,
          depthWrite: false,
        });
      }
    });
    this.previewMesh = built.group;
    this.previewGroup.add(built.group);

    // 敷地外周リング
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
      new THREE.LineBasicMaterial({ color: 0x22c55e, linewidth: 2 })
    );
    this.previewGroup.add(this.previewRing);

    // 首都配置時のみ半径20マスの統治範囲予定円を薄く表示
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
      // 人口によるゴールド生産と食糧消費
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

      // 建物による生産
      const prodByType = new Map<BuildingType, number>();
      for (const inst of this.buildings) {
        if (inst.nationId !== 0 || !inst.completed) continue;
        const cfg = GAME_CONFIG.buildings[inst.type];
        if (cfg.production) {
          prodByType.set(inst.type, (prodByType.get(inst.type) ?? 0) + 1);
        }
      }
      prodByType.forEach((count, type) => {
        const cfg = GAME_CONFIG.buildings[type];
        const prod = cfg.production!;
        const perDay = (prod.amount * (24 / prod.intervalHours)) * count;
        b[prod.resource].incomePerDay += perDay;
        b[prod.resource].sources.push({
          label: `${cfg.shortName}（${count}棟）`,
          amountPerDay: Math.round(perDay),
        });
      });
    }

    (Object.keys(b) as ResourceKey[]).forEach((k) => {
      b[k].netPerDay = b[k].incomePerDay - b[k].expensePerDay;
    });
    return b;
  }

  private simulate(dtReal: number): void {
    // 建設完了ポップアニメ
    this.popAnimations.forEach((t, id) => {
      const next = Math.min(1, t + dtReal * 3.8);
      const mesh = this.buildingMeshes.get(id);
      if (mesh) {
        const s = next < 0.7 ? 0.65 + (next / 0.7) * 0.43 : 1.08 - ((next - 0.7) / 0.3) * 0.08;
        mesh.scale.set(1, s, 1);
      }
      if (next >= 1) {
        this.popAnimations.delete(id);
        if (mesh) mesh.scale.set(1, 1, 1);
      } else {
        this.popAnimations.set(id, next);
      }
    });

    // 住民（人口＋兵士）のAI・時間帯別行動（22時〜6時は就寝）
    const calNow = this.getCalendar();
    const hourNow = this.screen === 'title' ? 9.5 : calNow.hour + calNow.minute / 60;
    const isSleepHours =
      hourNow >= GAME_CONFIG.citizens.sleepStartHour || hourNow < GAME_CONFIG.citizens.sleepEndHour;
    const isWorkHours =
      hourNow >= GAME_CONFIG.citizens.workStartHour && hourNow < GAME_CONFIG.citizens.workEndHour;
    const buildingById = new Map(this.buildings.map((b) => [b.id, b]));
    const capBld = this.buildings.find((b) => b.nationId === 0 && b.type === 'capital');

    for (const c of this.citizens) {
      const homeBld = c.homeBuildingId ? buildingById.get(c.homeBuildingId) ?? null : null;
      const workBld = c.workBuildingId ? buildingById.get(c.workBuildingId) ?? null : null;

      if (isSleepHours) {
        if (homeBld) {
          // 家がある人は帰宅して就寝
          c.isSleepingOutside = false;
          c.status = '就寝中';
          c.destination = c.job === 'soldier' ? '兵舎（宿舎）' : '自宅（民家）';
          if (c.isSleepingInside) {
            c.rig.root.visible = false;
            continue;
          }
          const door = this.getBuildingWorldCenter(homeBld);
          const dx = door.wx - c.rig.root.position.x;
          const dz = door.doorZ - c.rig.root.position.z;
          const dist = Math.hypot(dx, dz);
          if (dist < 0.42) {
            c.isSleepingInside = true;
            c.rig.root.visible = false;
            this.snapshotDirty = true;
          } else {
            const speed = 1.05;
            c.rig.root.visible = true;
            c.rig.root.position.x += (dx / dist) * speed * dtReal;
            c.rig.root.position.z += (dz / dist) * speed * dtReal;
            c.rig.root.position.y = this.getGroundHeightAtWorld(
              c.rig.root.position.x,
              c.rig.root.position.z,
              homeBld.baseHeight
            );
            const targetFacing = Math.atan2(dx, dz);
            const diff = Math.atan2(
              Math.sin(targetFacing - c.rig.root.rotation.y),
              Math.cos(targetFacing - c.rig.root.rotation.y)
            );
            c.rig.root.rotation.y += diff * Math.min(1, dtReal * 10);
            c.phase += dtReal * 9.5;
            c.headYaw = THREE.MathUtils.damp(c.headYaw, 0, 5.0, dtReal);
            c.rig.setHeadYaw(c.headYaw);
            c.rig.updateMotion(dtReal, 'walk', c.phase);
          }
        } else {
          // 家がない人はその場で仰向けになり睡眠状態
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

      // 朝6時〜22時の起床状態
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

      if (c.job === 'soldier') {
        c.status = '警戒中';
        c.destination = workBld ? '兵舎・拠点周辺' : '城門警護';
        if (this.screen === 'title' || !workBld) {
          c.phase += dtReal * 2.1;
          c.rig.updateMotion(dtReal, 'attention', c.phase);
          const scanYaw = Math.sin(this.elapsedSec * 0.65 + c.slotIndex * 1.4) * (HEAD_MAX_YAW_RAD * 0.52);
          c.rig.setHeadYaw(scanYaw);
        } else {
          // 訓練場周辺の持ち場で警戒・見回り
          const dx = c.baseX - c.rig.root.position.x;
          const dz = c.baseZ - c.rig.root.position.z;
          const dist = Math.hypot(dx, dz);
          if (dist > 0.22) {
            const speed = 0.92;
            c.rig.root.position.x += (dx / dist) * speed * dtReal;
            c.rig.root.position.z += (dz / dist) * speed * dtReal;
            c.rig.root.position.y = workBld.baseHeight + 0.24;
            const targetFacing = Math.atan2(dx, dz);
            const diff = Math.atan2(
              Math.sin(targetFacing - c.rig.root.rotation.y),
              Math.cos(targetFacing - c.rig.root.rotation.y)
            );
            c.rig.root.rotation.y += diff * Math.min(1, dtReal * 10);
            c.phase += dtReal * 8.5;
            c.rig.setHeadYaw(0);
            c.rig.updateMotion(dtReal, 'walk', c.phase);
          } else {
            c.rig.root.position.y = workBld.baseHeight + 0.24;
            c.rig.root.rotation.y = THREE.MathUtils.damp(c.rig.root.rotation.y, 0, 5, dtReal);
            c.phase += dtReal * 2.1;
            c.rig.updateMotion(dtReal, 'attention', c.phase);
            const scanYaw = Math.sin(this.elapsedSec * 0.65 + c.slotIndex * 1.4) * (HEAD_MAX_YAW_RAD * 0.52);
            c.rig.setHeadYaw(scanYaw);
          }
        }
        continue;
      }

      // 民間人の昼間行動（勤務中 or 自由時間）
      let anchorX = c.baseX;
      let anchorZ = c.baseZ;
      if (workBld && isWorkHours) {
        c.status = '勤務中';
        c.destination = GAME_CONFIG.buildings[workBld.type].shortName;
        const wc = this.getBuildingWorldCenter(workBld);
        anchorX = wc.wx;
        anchorZ = wc.doorZ + 0.4;
      } else {
        c.status = '自由時間';
        if (homeBld) {
          c.destination = '自宅周辺・城下';
          const hc = this.getBuildingWorldCenter(homeBld);
          anchorX = hc.wx;
          anchorZ = hc.doorZ + 0.5;
        } else if (capBld) {
          c.destination = '城下広場';
          const cc = this.getBuildingWorldCenter(capBld);
          anchorX = cc.wx;
          anchorZ = cc.doorZ + 0.8;
        } else {
          c.destination = '城下広場';
        }
      }

      if (c.waitTimer > 0) {
        c.waitTimer -= dtReal;
        c.phase += dtReal * 2.2;
        c.headYaw = THREE.MathUtils.damp(c.headYaw, c.headYawTarget, 4.5, dtReal);
        c.rig.setHeadYaw(c.headYaw);
        c.rig.updateMotion(dtReal, 'idle', c.phase);
        if (c.waitTimer <= 0) {
          const rx = anchorX + (Math.random() - 0.5) * 4.4;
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
        const dx = c.targetX - c.rig.root.position.x;
        const dz = c.targetZ - c.rig.root.position.z;
        const dist = Math.hypot(dx, dz);
        if (dist < 0.14) {
          c.waitTimer = 1.4 + Math.random() * 2.4;
          c.headYawTarget = (Math.random() * 2 - 1) * HEAD_MAX_YAW_RAD * 0.85;
        } else {
          const speed = 0.78;
          const nx = c.rig.root.position.x + (dx / dist) * speed * dtReal;
          const nz = c.rig.root.position.z + (dz / dist) * speed * dtReal;
          c.rig.root.position.x = nx;
          c.rig.root.position.z = nz;
          c.rig.root.position.y = this.getGroundHeightAtWorld(nx, nz, c.rig.root.position.y);
          const targetFacing = Math.atan2(dx, dz);
          const diff = Math.atan2(
            Math.sin(targetFacing - c.rig.root.rotation.y),
            Math.cos(targetFacing - c.rig.root.rotation.y)
          );
          c.rig.root.rotation.y += diff * Math.min(1, dtReal * 10);
          c.phase += dtReal * 8.5;
          c.headYaw = THREE.MathUtils.damp(c.headYaw, 0, 5.0, dtReal);
          c.rig.setHeadYaw(c.headYaw);
          c.rig.updateMotion(dtReal, 'walk', c.phase);
        }
      }
    }

    // 選択リングの位置更新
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

    // トーストタイマー
    if (this.toastTimer > 0) {
      this.toastTimer -= dtReal;
      if (this.toastTimer <= 0) {
        this.statusToast = null;
        this.snapshotDirty = true;
      }
    }

    if (this.screen !== 'playing') return;

    const speedMul = GAME_CONFIG.time.speeds[this.speedIndex];
    if (speedMul <= 0 || !this.hasPlayerCapital()) return;

    const dtHours = (dtReal * speedMul) / this.realSecondsPerGameHour;
    this.totalGameHours += dtHours;

    // 季節が変わったら地形色味を更新
    const curSeason = this.getSeasonName();
    if (curSeason !== this.lastSeason) {
      this.lastSeason = curSeason;
      this.terrainVisuals?.rebuildTerrain(curSeason);
    }

    const caps = this.getStorageCaps();

    // 1. 建設進行
    for (const b of this.buildings) {
      if (b.nationId !== 0 || b.completed) continue;
      b.progressHours += dtHours;
      if (b.progressHours >= b.totalBuildHours) {
        b.completed = true;
        b.progressHours = b.totalBuildHours;
        // 足場を完成モデルへ差し替え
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

    // 2. 建物生産（一定間隔ごとにまとまって増加）
    for (const b of this.buildings) {
      if (b.nationId !== 0 || !b.completed) continue;
      const prod = GAME_CONFIG.buildings[b.type].production;
      if (!prod) continue;
      b.productionTimerHours += dtHours;
      while (b.productionTimerHours >= prod.intervalHours) {
        b.productionTimerHours -= prod.intervalHours;
        this.resources[prod.resource] = Math.min(
          caps[prod.resource],
          this.resources[prod.resource] + prod.amount
        );
      }
    }

    // 3. 人口・兵の連続収支（ゴールド生産・食糧消費）
    const dayFraction = dtHours / 24;
    const goldGain = this.population * GAME_CONFIG.economy.goldProducedPerPopPerDay * dayFraction;
    const foodUse =
      (this.population * GAME_CONFIG.economy.foodConsumedPerPopPerDay +
        this.soldiers * GAME_CONFIG.economy.foodConsumedPerSoldierPerDay) *
      dayFraction;

    this.resources.gold = Math.min(caps.gold, this.resources.gold + goldGain);
    this.resources.food = Math.max(0, this.resources.food - foodUse);

    // 4. 人口増加（居住空きがあり、食糧>0なら2時間ごとに+1）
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

    // 5. 兵の訓練（先頭から30分で1人ずつ完了）
    if (this.trainingQueue.length > 0) {
      this.trainingQueue[0].remainingHours -= dtHours;
      if (this.trainingQueue[0].remainingHours <= 0) {
        this.trainingQueue.shift();
        this.soldiers += 1;
        this.addSoldierActor();
        gameAudio.playTrainDone();
        this.showToast('兵士1名の訓練が完了しました。', 'success');
        this.snapshotDirty = true;
      }
    }
  }

  private updateLighting(): void {
    const cal = this.getCalendar();
    // タイトル画面は爽やかな朝の固定光
    const h = this.screen === 'title' ? 9.5 : cal.hour + cal.minute / 60;

    // 季節ごとの日中基準空色
    const daySky =
      cal.season === '春'
        ? 0xcfe2ec
        : cal.season === '夏'
        ? 0xbfdcf0
        : cal.season === '秋'
        ? 0xdfd3c3
        : 0xd0d9e3;

    // 24時間のなめらかな空色・太陽光・環境光キーフレーム
    const keyframes = [
      { h: 0.0, sky: 0x18233a, sun: 0x7392cb, sunI: 0.56, hemiI: 0.42, envI: 0.34, tintW: 0.28 },
      { h: 4.5, sky: 0x263252, sun: 0x869fd4, sunI: 0.64, hemiI: 0.46, envI: 0.38, tintW: 0.26 },
      { h: 6.0, sky: 0xd8886a, sun: 0xffb376, sunI: 1.18, hemiI: 0.62, envI: 0.68, tintW: 0.22 },
      { h: 8.2, sky: daySky,   sun: 0xfff3d8, sunI: 1.74, hemiI: 0.74, envI: 0.92, tintW: 0.10 },
      { h: 12.5, sky: daySky,  sun: 0xfff8ea, sunI: 1.92, hemiI: 0.80, envI: 1.00, tintW: 0.05 },
      { h: 15.8, sky: daySky,  sun: 0xffe8c2, sunI: 1.65, hemiI: 0.72, envI: 0.88, tintW: 0.12 },
      { h: 17.8, sky: 0xd97554, sun: 0xff9352, sunI: 1.24, hemiI: 0.62, envI: 0.64, tintW: 0.24 },
      { h: 19.3, sky: 0x4b476e, sun: 0x9980b8, sunI: 0.80, hemiI: 0.50, envI: 0.46, tintW: 0.26 },
      { h: 21.0, sky: 0x1c2842, sun: 0x7694cc, sunI: 0.60, hemiI: 0.44, envI: 0.36, tintW: 0.28 },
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
    const t = rawT * rawT * (3 - 2 * rawT); // smoothstep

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

    // 土地・水・自然・建物・人の色も空の色に合わせて少しずつ変化させる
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

    // 夜間は行灯を暖かく灯す
    const nightGlow = h >= 18 || h <= 6 ? 1.45 : 0.65;
    mats.lanternGlow.emissiveIntensity = nightGlow;

    const humanTint = tintW * 0.78;
    for (const c of this.citizens) {
      c.rig.setAtmosphereTint(_skyTargetColor, humanTint);
    }
  }

  private updateCameraTransform(dtReal: number): void {
    if (this.screen === 'title') {
      // タイトル画面では滑らかにワールドを見回す
      this.azimuthDesired += dtReal * 0.08;
    } else {
      // WASD移動（カメラの向きに沿ったXZ平面移動）
      const panSpeed = GAME_CONFIG.camera.panSpeed * (this.frustumSize / 48);
      const fwdX = -Math.sin(this.azimuth);
      const fwdZ = -Math.cos(this.azimuth);
      const rightX = Math.cos(this.azimuth);
      const rightZ = -Math.sin(this.azimuth);

      let mx = 0;
      let mz = 0;
      if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) { mx += fwdX; mz += fwdZ; }
      if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) { mx -= fwdX; mz -= fwdZ; }
      if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) { mx += rightX; mz += rightZ; }
      if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) { mx -= rightX; mz -= rightZ; }
      if (mx !== 0 || mz !== 0) {
        const len = Math.hypot(mx, mz);
        this.camTargetDesired.x += (mx / len) * panSpeed * dtReal;
        this.camTargetDesired.z += (mz / len) * panSpeed * dtReal;
      }

      // Q / E 滑らかな回転
      if (this.keys.has('KeyQ')) this.azimuthDesired -= GAME_CONFIG.camera.rotateSpeed * dtReal;
      if (this.keys.has('KeyE')) this.azimuthDesired += GAME_CONFIG.camera.rotateSpeed * dtReal;
    }

    // マップ範囲内にクランプ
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
    const p = hits[0].point;
    const half = this.map.size / 2;
    const tx = Math.floor(p.x + half);
    const tz = Math.floor(p.z + half);
    if (!inBounds(tx, tz, this.map.size)) return null;
    return { x: tx, z: tz };
  }

  private updateHoverFromPointer(clientX: number, clientY: number): void {
    if (!this.activeBuildType || !this.map) return;
    if (this.lockedPlacement) return;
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

    if (e.code === 'Space') {
      e.preventDefault();
      this.togglePause();
    } else if (e.code === 'Digit1') {
      this.setSpeedIndex(1); // 等速
    } else if (e.code === 'Digit2') {
      this.setSpeedIndex(2); // 2倍
    } else if (e.code === 'Digit3') {
      this.setSpeedIndex(3); // 3倍
    } else if (e.code === 'Digit4') {
      this.setSpeedIndex(4); // 5倍
    } else if (e.code === 'Digit5') {
      this.setSpeedIndex(5); // 10倍
    } else if (e.code === 'Escape') {
      if (this.activeBuildType) {
        if (this.lockedPlacement) {
          this.lockedPlacement = null;
          this.updatePreviewVisual(this.hoverPlacement);
        } else {
          this.selectBuildType(null);
        }
        this.emitSnapshot(true);
      }
    }
  }

  private handleKeyUp(e: KeyboardEvent): void {
    this.keys.delete(e.code);
  }

  private raycastCitizen(clientX: number, clientY: number): CitizenActor | null {
    const rect = this.renderer.domElement.getBoundingClientRect();
    _mouseNdc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    _mouseNdc.y = -((clientY - rect.top) / rect.height) * 2 + 1;
    _raycaster.setFromCamera(_mouseNdc, this.camera);

    const hitboxes: THREE.Mesh[] = [];
    for (const c of this.citizens) {
      if (c.rig.root.visible) {
        hitboxes.push(c.rig.hitbox);
      }
    }
    if (hitboxes.length === 0) return null;
    const hits = _raycaster.intersectObjects(hitboxes, false);
    if (hits.length === 0) return null;
    const cid = hits[0].object.userData.citizenId as string | undefined;
    if (!cid) return null;
    return this.citizens.find((c) => c.id === cid) ?? null;
  }

  private handlePrimaryTap(clientX: number, clientY: number): void {
    if (this.screen !== 'playing') return;
    if (this.activeBuildType && this.map) {
      const tile = this.raycastTile(clientX, clientY);
      if (!tile) return;
      const sz = GAME_CONFIG.buildings[this.activeBuildType].size;
      const half = Math.floor(sz / 2);
      const ox = Math.max(0, Math.min(this.map.size - sz, tile.x - half));
      const oz = Math.max(0, Math.min(this.map.size - sz, tile.z - half));
      const validation = this.validatePlacement(this.activeBuildType, ox, oz);

      if (
        this.lockedPlacement &&
        this.lockedPlacement.originX === ox &&
        this.lockedPlacement.originZ === oz
      ) {
        // 同じ場所をもう一度左クリック/タップで決定
        if (validation.valid) {
          this.placeBuilding(this.activeBuildType, ox, oz);
        } else {
          this.showToast(validation.reason ?? 'ここには建設できません。', 'error');
          gameAudio.playError();
        }
      } else {
        // 1回目：場所を指定（ロック）
        this.lockedPlacement = validation;
        this.hoverPlacement = validation;
        this.updatePreviewVisual(validation);
        gameAudio.playClick();
        if (!validation.valid && validation.reason) {
          this.showToast(validation.reason, 'error');
        }
        this.emitSnapshot(true);
      }
      return;
    }

    // 住民の選択
    const hitCitizen = this.raycastCitizen(clientX, clientY);
    if (hitCitizen) {
      this.selectedCitizenId = hitCitizen.id;
      gameAudio.playClick();
      this.emitSnapshot(true);
    } else if (this.selectedCitizenId !== null) {
      this.selectedCitizenId = null;
      this.selectionRing.visible = false;
      this.emitSnapshot(true);
    }
  }

  private handlePointerDown(e: PointerEvent): void {
    if (this.screen !== 'playing') return;
    if (e.pointerType === 'touch') return; // タッチ操作は touchGestures.ts に任せる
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
      // 画面ドラッグをXZ平面のパンに変換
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
      if (wasClick && this.activeBuildType) {
        // 短い右クリックで建設取り消し
        if (this.lockedPlacement) {
          this.lockedPlacement = null;
          this.updatePreviewVisual(this.hoverPlacement);
        } else {
          this.selectBuildType(null);
        }
        gameAudio.playClick();
        this.emitSnapshot(true);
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

    // 建設中の残り時間ラベル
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

    // 国名ラベル（5か国）
    for (const n of this.nations) {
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
          { label: '勤務地', value: '農場（水田・畑）' },
          { label: '役割', value: '稲作・収穫作業' },
          { label: '生産貢献', value: '食糧 +5 / 30分' },
          { label: '農作業熟練', value: `Lv.${c.skillLv}` },
        ];
        break;
      case 'lumberjack':
        jobDetails = [
          { label: '勤務地', value: '伐採所' },
          { label: '役割', value: '伐木・製材運搬' },
          { label: '生産貢献', value: '木 +4 / 20分' },
          { label: '伐採技術', value: `Lv.${c.skillLv}` },
        ];
        break;
      case 'miner':
        jobDetails = [
          { label: '勤務地', value: '石切屋' },
          { label: '役割', value: '岩石切り出し' },
          { label: '生産貢献', value: '石 +3 / 30分' },
          { label: '採掘技能', value: `Lv.${c.skillLv}` },
        ];
        break;
      case 'soldier':
        jobDetails = [
          { label: '所属隊', value: '常備足軽隊' },
          { label: '兵種', value: '長槍足軽' },
          { label: '士気 / 練度', value: `${c.morale}% / Lv.${c.skillLv}` },
          { label: '維持費', value: '食糧 -2 / 日' },
        ];
        break;
      default:
        jobDetails = [
          { label: '就業状況', value: '未配属（仕事探し）' },
          { label: '経済貢献', value: '金 +2 / 日 · 食糧 -1 / 日' },
          { label: '配属可能施設', value: '農場・伐採所・石切屋' },
        ];
        break;
    }

    return {
      id: c.id,
      name: c.name,
      hp: c.hp,
      maxHp: c.maxHp,
      atk: c.atk,
      def: c.def,
      weapon: c.weapon,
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
      if (b.completed) {
        completedBuildingsCount[b.type]++;
      } else {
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

    this.onSnapshot({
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
      nations: this.nations.slice(),
      floatingLabels: this.projectFloatingLabels(),
      statusToast: this.statusToast,
      muted: gameAudio.muted,
    });
  }

  // === メインループ（Software WebGLはafterDrawペーシング） ===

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

    // 緩やかな水面のきらめき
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

  public focusPlayerCapital(): void {
    const cap = this.buildings.find((b) => b.nationId === 0 && b.type === 'capital');
    if (!cap || !this.map) return;
    const half = this.map.size / 2;
    this.camTargetDesired.x = cap.originX + cap.size / 2 - half;
    this.camTargetDesired.z = cap.originZ + cap.size / 2 - half;
    gameAudio.playClick();
  }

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

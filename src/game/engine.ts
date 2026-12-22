import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { gameAudio } from './audio';
import {
  GAME_CONFIG,
  type BuildingType,
  type ResourceAmount,
  type ResourceKey,
} from './config';
import { assignTerritories, findEnemyCapitalOrigins, generateMap, getTileIndex, inBounds } from './mapGen';
import { randomSeedString } from './noise';
import { createTerrainVisuals, type TerrainVisuals } from './terrainMesh';
import { initTouchGestureManager, type TouchGestureManager } from './touchGestures';
import type {
  BuildingInstance,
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

function formatRemaining(hours: number): string {
  const totalMin = Math.max(0, Math.ceil(hours * 60));
  const h = Math.floor(totalMin / 60);
  const m = totalMin % 60;
  return `${h}:${String(m).padStart(2, '0')}`;
}

interface VillagerActor {
  rig: HumanRig;
  homeX: number;
  homeZ: number;
  baseY: number;
  targetX: number;
  targetZ: number;
  waitTimer: number;
  phase: number;
  headYaw: number;
  headYawTarget: number;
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
  private soldierRigs: HumanRig[] = [];
  private villagers: VillagerActor[] = [];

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
            if (validation.valid) {
              this.placeBuilding(this.activeBuildType, ox, oz);
            } else {
              this.showToast(validation.reason ?? 'ここには建設できません。', 'error');
              gameAudio.playError();
            }
          } else {
            this.lockedPlacement = validation;
            this.hoverPlacement = validation;
            this.updatePreviewVisual(validation);
            gameAudio.playClick();
            if (!validation.valid && validation.reason) {
              this.showToast(validation.reason, 'error');
            }
            this.emitSnapshot(true);
          }
        }
      },
      onPan: (dx, dy) => {
        const h = this.container.clientHeight || window.innerHeight;
        const worldPerPx = this.frustumSize / h;
        const rightX = Math.cos(this.azimuth);
        const rightZ = -Math.sin(this.azimuth);
        const fwdX = -Math.sin(this.azimuth);
        const fwdZ = -Math.cos(this.azimuth);
        const elevScale = 1 / Math.sin(GAME_CONFIG.camera.elevationAngle);

        this.camTargetDesired.x += (dx * rightX - dy * fwdX * elevScale) * worldPerPx;
        this.camTargetDesired.z += (dx * rightZ - dy * fwdZ * elevScale) * worldPerPx;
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
        this.azimuthDesired -= dTheta;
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

    // タイトル画面では風景に映えるように見本の首都と、無職・足軽のモデルを配置
    if (targetScreen === 'title') {
      const sample = buildVoxelBuilding('capital', this.sharedMats, 0xeab308, 0xd4a438);
      const t = map.tiles[getTileIndex(focus.x + 2, focus.z + 2, map.size)];
      sample.group.position.set(fx, t.height, fz);
      this.buildingGroup.add(sample.group);

      // 試作モデルの無職（6色）と足軽兵士（10色）を見本配置
      this.spawnInitialVillagers(fx, t.height, fz);
      for (let i = 0; i < 2; i++) {
        const guard = createHumanRig('soldier', GAME_CONFIG.nations[0].bannerHex);
        guard.root.position.set(fx + (i === 0 ? -1.15 : 1.15), t.height, fz + 2.85);
        guard.root.rotation.y = 0;
        this.actorGroup.add(guard.root);
        this.soldierRigs.push(guard);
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
    for (const v of this.villagers) {
      v.rig.dispose();
    }
    for (const s of this.soldierRigs) {
      s.dispose();
    }
    while (this.actorGroup.children.length > 0) {
      this.actorGroup.remove(this.actorGroup.children[0]);
    }
    this.soldierRigs = [];
    this.villagers = [];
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
      this.spawnInitialVillagers(wx, check.baseHeight, wz);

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

  private spawnInitialVillagers(cx: number, y: number, cz: number): void {
    for (let i = 0; i < 3; i++) {
      const rig = createHumanRig('unemployed', GAME_CONFIG.nations[0].bannerHex);
      const ox = cx + (Math.random() - 0.5) * 4;
      const oz = cz + 3.1 + Math.random() * 1.4;
      rig.root.position.set(ox, y, oz);
      rig.root.rotation.y = Math.random() * Math.PI * 2;
      this.actorGroup.add(rig.root);
      this.villagers.push({
        rig,
        homeX: cx,
        homeZ: cz + 3.5,
        baseY: y,
        targetX: ox,
        targetZ: oz,
        waitTimer: Math.random() * 2,
        phase: Math.random() * Math.PI * 2,
        headYaw: 0,
        headYawTarget: 0,
      });
    }
  }

  private addSoldierActor(): void {
    if (!this.map) return;
    const completedBarracks = this.buildings.filter(
      (b) => b.nationId === 0 && b.type === 'barracks' && b.completed
    );
    if (completedBarracks.length === 0) return;

    const halfMap = this.map.size / 2;
    const idx = this.soldierRigs.length;
    const bIdx = Math.floor(idx / 10) % completedBarracks.length;
    const slotIdx = idx % 10;
    const barrack = completedBarracks[bIdx];
    const spot = barrack.soldierSpots?.[slotIdx] ?? {
      x: (slotIdx % 5) * 0.65 - 1.3,
      y: 0.24,
      z: 0.8 + Math.floor(slotIdx / 5) * 0.75,
    };

    const wx = barrack.originX + barrack.size / 2 - halfMap + spot.x;
    const wz = barrack.originZ + barrack.size / 2 - halfMap + spot.z;

    const soldierRig = createHumanRig('soldier', GAME_CONFIG.nations[0].bannerHex);
    soldierRig.root.position.set(wx, barrack.baseHeight + spot.y, wz);
    soldierRig.root.rotation.y = 0; // 正面（+Z）を向いて整列
    this.actorGroup.add(soldierRig.root);
    this.soldierRigs.push(soldierRig);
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

    // 人の歩行・待機モーション（体は進行方向向き、首は左右±80°以内で見回す）
    for (const v of this.villagers) {
      if (v.waitTimer > 0) {
        v.waitTimer -= dtReal;
        v.phase += dtReal * 2.2;
        v.headYaw = THREE.MathUtils.damp(v.headYaw, v.headYawTarget, 4.5, dtReal);
        v.rig.setHeadYaw(v.headYaw);
        v.rig.updateMotion(dtReal, 'idle', v.phase);
        if (v.waitTimer <= 0) {
          v.targetX = v.homeX + (Math.random() - 0.5) * 4.2;
          v.targetZ = v.homeZ + (Math.random() - 0.5) * 2.6;
          v.headYawTarget = 0;
        }
      } else {
        const dx = v.targetX - v.rig.root.position.x;
        const dz = v.targetZ - v.rig.root.position.z;
        const dist = Math.hypot(dx, dz);
        if (dist < 0.12) {
          v.waitTimer = 1.6 + Math.random() * 2.4;
          // 立ち止まった際に左右最大80°の範囲で見回す
          v.headYawTarget = (Math.random() * 2 - 1) * HEAD_MAX_YAW_RAD * 0.85;
        } else {
          const speed = 0.72;
          v.rig.root.position.x += (dx / dist) * speed * dtReal;
          v.rig.root.position.z += (dz / dist) * speed * dtReal;
          v.rig.root.position.y = v.baseY;
          // 進行方向（+Z基準）を向く
          const targetFacing = Math.atan2(dx, dz);
          const diff = Math.atan2(
            Math.sin(targetFacing - v.rig.root.rotation.y),
            Math.cos(targetFacing - v.rig.root.rotation.y)
          );
          v.rig.root.rotation.y += diff * Math.min(1, dtReal * 10);
          v.phase += dtReal * 8.5;
          v.headYaw = THREE.MathUtils.damp(v.headYaw, 0, 5.0, dtReal);
          v.rig.setHeadYaw(v.headYaw);
          v.rig.updateMotion(dtReal, 'walk', v.phase);
        }
      }
    }

    // 足軽兵士の待機姿勢と左右見張り（首±80°以内）
    for (let i = 0; i < this.soldierRigs.length; i++) {
      const s = this.soldierRigs[i];
      s.updateMotion(dtReal, 'attention', this.elapsedSec * 2.1 + i * 0.7);
      const scanYaw = Math.sin(this.elapsedSec * 0.65 + i * 1.4) * (HEAD_MAX_YAW_RAD * 0.52);
      s.setHeadYaw(scanYaw);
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

    const dtHours = (dtReal * speedMul) / GAME_CONFIG.time.realSecondsPerGameHourAt1x;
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
    // 6〜18時が昼、夜は視認性の高い静かな藍色の月夜
    const sunArc = Math.sin(((h - 6) / 12) * Math.PI);
    const dayFactor = THREE.MathUtils.clamp((sunArc + 0.18) / 0.85, 0, 1);

    const sunAngle = ((h - 6) / 24) * Math.PI * 2;
    this.sunLight.position.set(
      this.camTarget.x + Math.cos(sunAngle) * 70,
      Math.max(28, 30 + Math.max(0, sunArc) * 65),
      this.camTarget.z + Math.sin(sunAngle) * 55 + 22
    );
    this.sunLight.target.position.copy(this.camTarget);
    this.sunLight.target.updateMatrixWorld();

    // 季節ごとの空・霧色
    const daySky =
      cal.season === '春'
        ? 0xcfe2ec
        : cal.season === '夏'
        ? 0xbfdcf0
        : cal.season === '秋'
        ? 0xdfd3c3
        : 0xd0d9e3;
    const nightSky = 0x263248;

    _colorTmp.setHex(nightSky).lerp(new THREE.Color(daySky), dayFactor);
    (this.scene.background as THREE.Color).copy(_colorTmp);
    (this.scene.fog as THREE.FogExp2).color.copy(_colorTmp);

    // 朝夕の暖かみ
    const duskFactor = Math.max(0, 1 - Math.abs(sunArc - 0.12) * 3.5);
    const sunColor = new THREE.Color(0xfff1d4).lerp(new THREE.Color(0xffb478), duskFactor * 0.6);
    const moonColor = new THREE.Color(0x88a8dc);
    this.sunLight.color.copy(moonColor).lerp(sunColor, dayFactor);
    this.sunLight.intensity = THREE.MathUtils.lerp(0.68, 1.85, dayFactor);
    this.hemiLight.intensity = THREE.MathUtils.lerp(0.45, 0.78, dayFactor);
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

  private handlePointerDown(e: PointerEvent): void {
    if (this.screen !== 'playing') return;
    if (e.button === 2) {
      this.isRightDragging = true;
      this.rightDragged = false;
      this.rightDownPos = { x: e.clientX, y: e.clientY };
      this.rightLastPos = { x: e.clientX, y: e.clientY };
    } else if (e.button === 0 && this.activeBuildType && this.map) {
      const tile = this.raycastTile(e.clientX, e.clientY);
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
        // 同じ場所をもう一度左クリックで決定
        if (validation.valid) {
          this.placeBuilding(this.activeBuildType, ox, oz);
        } else {
          this.showToast(validation.reason ?? 'ここには建設できません。', 'error');
          gameAudio.playError();
        }
      } else {
        // 1回目の左クリック：場所を指定（ロック）
        this.lockedPlacement = validation;
        this.hoverPlacement = validation;
        this.updatePreviewVisual(validation);
        gameAudio.playClick();
        if (!validation.valid && validation.reason) {
          this.showToast(validation.reason, 'error');
        }
        this.emitSnapshot(true);
      }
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

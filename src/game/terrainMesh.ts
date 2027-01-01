import * as THREE from 'three';
import { GAME_CONFIG, type BiomeType } from './config';
import { createRng } from './noise';
import type { SavedDecorState } from './saveDb';
import type { MapData } from './types';

/**
 * 100×100ボクセル地形・装飾・道／橋（4隅×8近傍オートタイル）・統治境界・グリッド描画（仕様書5）
 */

function createGroundPixelTexture(): THREE.Texture {
  if (typeof document === 'undefined') {
    const data = new Uint8Array([234, 234, 234, 255]);
    const tex = new THREE.DataTexture(data, 1, 1);
    tex.needsUpdate = true;
    return tex;
  }
  const size = 16;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  let s = 4201;
  const rand = () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const edge = x === 0 || y === 0 ? -18 : 0;
      const v = Math.min(255, Math.max(176, Math.round(234 + (rand() - 0.5) * 34 + edge)));
      ctx.fillStyle = `rgb(${v},${v},${v})`;
      ctx.fillRect(x, y, 1, 1);
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.magFilter = THREE.NearestFilter;
  tex.minFilter = THREE.NearestMipmapLinearFilter;
  return tex;
}

/**
 * 仕様書16 第6部：隣り合う沼地が有機的につながるドット調ワールド連続テクスチャ
 * - 暗い緑・湿った茶・泥・浅い水たまりを連続値ノイズで混ぜる
 * - 非沼地との境界を不規則に欠けさせて幾何学的な四角を避ける
 * - 1枚のテクスチャ＋1メッシュ（+1ドローコール）で描画負荷を最小化
 */
function createSeamlessSwampTexture(map: MapData): THREE.Texture {
  if (typeof document === 'undefined') {
    const data = new Uint8Array([0, 0, 0, 0]);
    const tex = new THREE.DataTexture(data, 1, 1);
    tex.needsUpdate = true;
    return tex;
  }
  const size = map.size;
  const pxPerTile = 8;
  const w = size * pxPerTile;
  const h = size * pxPerTile;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  const img = ctx.createImageData(w, h);
  const data = img.data;

  const seed = map.numericSeed ^ 0x5a7f319d;
  const hash2 = (ix: number, iy: number): number => {
    let n = Math.imul(ix, 374761393) + Math.imul(iy, 668265263) + Math.imul(seed, 1442695041);
    n = (n ^ (n >>> 13)) >>> 0;
    n = Math.imul(n, 1274126177) >>> 0;
    return ((n ^ (n >>> 16)) >>> 0) / 4294967295;
  };
  const smoothNoise = (x: number, y: number): number => {
    const ix = Math.floor(x);
    const iy = Math.floor(y);
    const fx = x - ix;
    const fy = y - iy;
    const ux = fx * fx * (3 - 2 * fx);
    const uy = fy * fy * (3 - 2 * fy);
    const a = hash2(ix, iy);
    const b = hash2(ix + 1, iy);
    const c = hash2(ix, iy + 1);
    const d = hash2(ix + 1, iy + 1);
    return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy;
  };
  const fbm = (x: number, y: number): number => {
    return (
      smoothNoise(x, y) * 0.56 +
      smoothNoise(x * 2.13 + 7.1, y * 2.13 - 3.4) * 0.28 +
      smoothNoise(x * 4.31 - 5.2, y * 4.31 + 11.7) * 0.16
    );
  };

  const isSwamp = (tx: number, tz: number): boolean => {
    if (tx < 0 || tz < 0 || tx >= size || tz >= size) return false;
    const t = map.tiles[tz * size + tx];
    return t.biome === 'swamp' && !t.isRiver;
  };

  // パレット（ドット調：暗い緑・湿った土・泥・浅い水たまり）
  const cMossDark: [number, number, number] = [34, 52, 31];
  const cMossMid: [number, number, number] = [48, 68, 38];
  const cMossLight: [number, number, number] = [66, 86, 44];
  const cMudDark: [number, number, number] = [48, 37, 25];
  const cMudMid: [number, number, number] = [69, 53, 35];
  const cSoilWet: [number, number, number] = [84, 67, 46];
  const cPuddleDeep: [number, number, number] = [31, 56, 56];
  const cPuddleShallow: [number, number, number] = [46, 79, 75];
  const cPuddleGlint: [number, number, number] = [74, 110, 102];

  for (let tz = 0; tz < size; tz++) {
    for (let tx = 0; tx < size; tx++) {
      if (!isSwamp(tx, tz)) continue;
      const nN = isSwamp(tx, tz - 1);
      const nS = isSwamp(tx, tz + 1);
      const nW = isSwamp(tx - 1, tz);
      const nE = isSwamp(tx + 1, tz);
      const nNW = isSwamp(tx - 1, tz - 1);
      const nNE = isSwamp(tx + 1, tz - 1);
      const nSW = isSwamp(tx - 1, tz + 1);
      const nSE = isSwamp(tx + 1, tz + 1);

      for (let py = 0; py < pxPerTile; py++) {
        const v = (py + 0.5) / pxPerTile; // 0..1 (N..S)
        const wy = tz * pxPerTile + py;
        for (let px = 0; px < pxPerTile; px++) {
          const u = (px + 0.5) / pxPerTile; // 0..1 (W..E)
          const wx = tx * pxPerTile + px;

          // 連続ワールド座標によるノイズ（タイル境界を完全にまたいで繋がる）
          const edgeNoise = fbm(wx * 0.19, wy * 0.19);
          const puddleNoise = fbm(wx * 0.11 + 31.4, wy * 0.11 - 19.2);
          const mudNoise = fbm(wx * 0.16 - 12.8, wy * 0.16 + 41.9);
          const speck = hash2(wx, wy);

          // 隣が沼地でない辺だけ不規則に後退させ、沼地同士は隙間なく接続
          let edgeDist = 1.0;
          if (!nN) edgeDist = Math.min(edgeDist, v);
          if (!nS) edgeDist = Math.min(edgeDist, 1 - v);
          if (!nW) edgeDist = Math.min(edgeDist, u);
          if (!nE) edgeDist = Math.min(edgeDist, 1 - u);
          // 隣接2辺は沼地だが斜めが非沼地（内角）の時は軽く削って有機的に丸める
          if (nN && nW && !nNW) edgeDist = Math.min(edgeDist, Math.hypot(u, v) * 0.92);
          if (nN && nE && !nNE) edgeDist = Math.min(edgeDist, Math.hypot(1 - u, v) * 0.92);
          if (nS && nW && !nSW) edgeDist = Math.min(edgeDist, Math.hypot(u, 1 - v) * 0.92);
          if (nS && nE && !nSE) edgeDist = Math.min(edgeDist, Math.hypot(1 - u, 1 - v) * 0.92);

          // 境界の欠け幅（不規則なピクセル輪郭）
          const indentThreshold = 0.08 + edgeNoise * 0.34;
          const idx = ((h - 1 - wy) * w + wx) * 4;
          if (edgeDist < indentThreshold) {
            data[idx + 3] = 0;
            continue;
          }

          // 浅い水たまり（境界から少し内側で不規則に広がる）
          const puddleMask = puddleNoise + Math.min(0.18, (edgeDist - indentThreshold) * 0.45);
          let col: [number, number, number];
          if (puddleMask > 0.78 && edgeDist > 0.18) {
            if (puddleMask > 0.87) {
              col = speck > 0.84 ? cPuddleGlint : cPuddleDeep;
            } else {
              col = speck > 0.68 ? cPuddleDeep : cPuddleShallow;
            }
          } else if (puddleMask > 0.71 && edgeDist > 0.15) {
            // 水たまりの泥縁
            col = speck > 0.45 ? cMudDark : cMudMid;
          } else if (mudNoise > 0.56 || edgeDist < indentThreshold + 0.12) {
            // 湿った土・泥パッチ
            if (speck > 0.72) col = cSoilWet;
            else if (speck > 0.28) col = cMudMid;
            else col = cMudDark;
          } else {
            // 暗い沼の苔・草地
            if (speck > 0.78) col = cMossLight;
            else if (speck > 0.32) col = cMossMid;
            else col = cMossDark;
          }

          data[idx] = col[0];
          data[idx + 1] = col[1];
          data[idx + 2] = col[2];
          data[idx + 3] = 255;
        }
      }
    }
  }

  ctx.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.magFilter = THREE.NearestFilter;
  tex.minFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  tex.needsUpdate = true;
  return tex;
}

const SEASON_TINTS: Record<string, Record<BiomeType, THREE.Color>> = {
  春: {
    water: new THREE.Color(0x216b87),
    swamp: new THREE.Color(0x465b36),
    plains: new THREE.Color(0x6e9a3d),
    sand: new THREE.Color(0xdcc07c),
    forest: new THREE.Color(0x366527),
    mountain: new THREE.Color(0x67655e),
    snow: new THREE.Color(0xf2f6fa),
  },
  夏: {
    water: new THREE.Color(0x185c7b),
    swamp: new THREE.Color(0x394d2a),
    plains: new THREE.Color(0x588a2e),
    sand: new THREE.Color(0xe2c374),
    forest: new THREE.Color(0x29561e),
    mountain: new THREE.Color(0x616059),
    snow: new THREE.Color(0xe8eff5),
  },
  秋: {
    water: new THREE.Color(0x22556f),
    swamp: new THREE.Color(0x52502c),
    plains: new THREE.Color(0x9b8936),
    sand: new THREE.Color(0xcfb173),
    forest: new THREE.Color(0x7c4b1e),
    mountain: new THREE.Color(0x665e56),
    snow: new THREE.Color(0xedf1f5),
  },
  冬: {
    water: new THREE.Color(0x234e67),
    swamp: new THREE.Color(0x424a3e),
    plains: new THREE.Color(0x88937f),
    sand: new THREE.Color(0xbda982),
    forest: new THREE.Color(0x2e4c3a),
    mountain: new THREE.Color(0x686f79),
    snow: new THREE.Color(0xf6f9fc),
  },
};

export interface DecorInfo {
  id: number;
  kind: 'pine' | 'bamboo' | 'rock' | 'reed';
  wx: number;
  wz: number;
  tx: number;
  tz: number;
  y: number;
}

export interface RockInfo {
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
  footprintW: number;
  footprintD: number;
  elevation: number;
  wx: number;
  wz: number;
}

export type TreeInfo = DecorInfo;

export interface TerrainVisuals {
  root: THREE.Group;
  terrainMesh: THREE.Mesh;
  terrainChunkGroup: THREE.Group;
  waterMesh: THREE.Mesh;
  waterChunkGroup: THREE.Group;
  decorGroup: THREE.Group;
  roadGroup: THREE.Group;
  borderGroup: THREE.Group;
  gridLines: THREE.LineSegments;
  rebuildTerrain: (season: string) => void;
  rebuildRoads: () => void;
  rebuildBorders: () => void;
  clearDecorInRect: (originX: number, originZ: number, spanX: number, spanZ?: number) => void;
  findNearestTree: (
    originX: number,
    originZ: number,
    rectSize: number,
    maxRadius: number,
    excludeIds?: Set<number>
  ) => TreeInfo | null;
  findNearestRock: (
    originX: number,
    originZ: number,
    rectSize: number,
    maxRadius: number,
    excludeIds?: Set<number>
  ) => DecorInfo | null;
  countTreesInRadius: (originX: number, originZ: number, rectSize: number, maxRadius: number) => number;
  countRocksInRadius: (originX: number, originZ: number, rectSize: number, maxRadius: number) => number;
  hasTreesInRadius: (originX: number, originZ: number, rectSize: number, maxRadius: number) => boolean;
  hasRocksInRadius: (originX: number, originZ: number, rectSize: number, maxRadius: number) => boolean;
  getDecorById: (id: number) => DecorInfo | null;
  getRockInfoById: (id: number) => RockInfo | null;
  findRockAtTile: (tx: number, tz: number) => RockInfo | null;
  getRockMineHours: (id: number) => number;
  getRockRemaining: (id: number) => number;
  spawnDailyRocks: (
    waterCount: number,
    mountainCount: number,
    waterCap: number,
    mountainCap: number,
    isTileBlocked?: (tx: number, tz: number) => boolean
  ) => { waterSpawned: number; mountainSpawned: number };
  mineRockById: (id: number, takeAmount: number, currentGameHours: number) => { taken: number; depleted: boolean };
  removeTreeById: (id: number, lumberId?: string | null, removedAtHours?: number) => boolean;
  regrowOneTreeForLumber: (lumberId: string) => boolean;
  regrowExpiredDecor: (currentGameHours: number) => boolean;
  getTreeObstaclesNear: (wx: number, wz: number, radius: number) => Array<{ id: number; wx: number; wz: number }>;
  getDecorStateSnapshot: () => SavedDecorState[];
  restoreDecorState: (saved: SavedDecorState[]) => void;
  setGridVisible: (visible: boolean) => void;
  setTreesVisible: (visible: boolean) => void;
  setTerrainVisible: (visible: boolean) => void;
  setWaterFxVisible: (visible: boolean) => void;
  removeDecorAtTile: (tx: number, tz: number) => boolean;
  animateWater: (timeSec: number) => void;
  setAtmosphereTint: (skyColor: THREE.Color, weight: number) => void;
  dispose: () => void;
}

const _color = new THREE.Color();
const _sideColor = new THREE.Color();
const _dummy = new THREE.Object3D();

export function createTerrainVisuals(
  map: MapData,
  maxAnisotropy: number,
  initialSeason = '春',
  getNationEra?: (nationId: number) => number
): TerrainVisuals {
  const root = new THREE.Group();
  const size = map.size;
  const half = size / 2;

  const groundTex = createGroundPixelTexture();
  groundTex.anisotropy = Math.min(8, maxAnisotropy);

  const terrainMat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    map: groundTex,
    roughness: 0.88,
    metalness: 0.0,
  });

  const terrainChunkGroup = new THREE.Group();
  terrainChunkGroup.name = 'voxel_terrain_chunks';
  root.add(terrainChunkGroup);
  const terrainMesh = new THREE.Mesh(new THREE.BufferGeometry(), terrainMat);
  terrainMesh.visible = false;
  terrainMesh.name = 'voxel_terrain';
  root.add(terrainMesh);

  const waterMat = new THREE.MeshStandardMaterial({
    color: 0x226888,
    roughness: 0.14,
    metalness: 0.18,
    transparent: true,
    opacity: 0.78,
    depthWrite: false,
  });
  const waterChunkGroup = new THREE.Group();
  waterChunkGroup.name = 'water_chunks';
  root.add(waterChunkGroup);
  const waterMesh = new THREE.Mesh(new THREE.BufferGeometry(), waterMat);
  waterMesh.visible = false;
  root.add(waterMesh);

  const horizonWaterGeo = new THREE.PlaneGeometry(760, 760);
  horizonWaterGeo.rotateX(-Math.PI / 2);
  const horizonWaterMat = new THREE.MeshStandardMaterial({
    color: 0x1b4c63,
    roughness: 0.3,
    metalness: 0.12,
  });
  const horizonWater = new THREE.Mesh(horizonWaterGeo, horizonWaterMat);
  horizonWater.position.set(0, GAME_CONFIG.map.seaLevel - 0.12, 0);
  horizonWater.receiveShadow = false;
  root.add(horizonWater);

  // 仕様書16 第6部：沼地の連続ドットテクスチャメッシュ（+1ドローコール）
  const swampTex = createSeamlessSwampTexture(map);
  const swampMat = new THREE.MeshStandardMaterial({
    map: swampTex,
    color: 0xffffff,
    alphaTest: 0.5,
    roughness: 0.72,
    metalness: 0.06,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  const swampMesh = new THREE.Mesh(new THREE.BufferGeometry(), swampMat);
  swampMesh.name = 'swamp_overlay';
  swampMesh.receiveShadow = true;
  swampMesh.castShadow = false;
  swampMesh.renderOrder = 1;
  root.add(swampMesh);
  let waterFxEnabled = true;

  const decorGroup = new THREE.Group();
  root.add(decorGroup);

  const treeGroup = new THREE.Group();
  root.add(treeGroup);

  const roadGroup = new THREE.Group();
  root.add(roadGroup);

  const borderGroup = new THREE.Group();
  root.add(borderGroup);

  const gridMat = new THREE.LineBasicMaterial({
    color: 0xffffff,
    transparent: true,
    opacity: 0.28,
    depthWrite: false,
  });
  const gridLines = new THREE.LineSegments(new THREE.BufferGeometry(), gridMat);
  gridLines.visible = false;
  gridLines.renderOrder = 2;
  root.add(gridLines);

  // 道・橋オートタイル用マテリアル
  const roadMat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    map: groundTex,
    roughness: 0.86,
    metalness: 0.02,
  });
  const roadMesh = new THREE.Mesh(new THREE.BufferGeometry(), roadMat);
  roadMesh.receiveShadow = true;
  roadMesh.castShadow = false;
  roadMesh.renderOrder = 1;
  roadGroup.add(roadMesh);

  // 装飾アイテム
  let nextDecorId = 1;
  let decorItems: SavedDecorState[] = [];
  const treeTileLookup = new Map<number, SavedDecorState[]>();
  const rockTileLookup = new Map<number, SavedDecorState[]>();
  const decorById = new Map<number, SavedDecorState>();

  const clearLookups = () => {
    treeTileLookup.clear();
    rockTileLookup.clear();
    decorById.clear();
  };

  const getRockFootprint = (item: SavedDecorState): { fw: number; fd: number } => {
    const fw = Math.max(1, item.footprintW ?? 1);
    const fd = Math.max(1, item.footprintD ?? 1);
    return { fw, fd };
  };

  const registerDecor = (item: SavedDecorState) => {
    decorItems.push(item);
    decorById.set(item.id, item);
    if (item.kind === 'pine' || item.kind === 'bamboo') {
      const key = item.tz * size + item.tx;
      let list = treeTileLookup.get(key);
      if (!list) {
        list = [];
        treeTileLookup.set(key, list);
      }
      list.push(item);
    } else if (item.kind === 'rock') {
      const { fw, fd } = getRockFootprint(item);
      for (let dz = 0; dz < fd; dz++) {
        for (let dx = 0; dx < fw; dx++) {
          const rx = item.tx + dx;
          const rz = item.tz + dz;
          if (rx < 0 || rz < 0 || rx >= size || rz >= size) continue;
          const key = rz * size + rx;
          let list = rockTileLookup.get(key);
          if (!list) {
            list = [];
            rockTileLookup.set(key, list);
          }
          list.push(item);
        }
      }
    }
  };

  // === 指示書17：水源性／山性の岩の候補地解析（川距離BFS＋山の麓マスク） ===
  const waterRadius = GAME_CONFIG.economy.rockWaterRiverRadius;
  const riverDist = new Int16Array(size * size);
  riverDist.fill(-1);
  const riverBankElev = new Float32Array(size * size);
  const bfsQueue = new Int32Array(size * size);
  let qHead = 0;
  let qTail = 0;
  for (let z = 0; z < size; z++) {
    for (let x = 0; x < size; x++) {
      const idx = z * size + x;
      const t = map.tiles[idx];
      if (t.isRiver || t.waterKind === 'river') {
        riverDist[idx] = 0;
        // 川の岸の高さは周辺陸地の高さを優先（なければ水面高）
        let bankH = t.waterHeight;
        let foundLand = false;
        for (let dz = -1; dz <= 1; dz++) {
          for (let dx = -1; dx <= 1; dx++) {
            const nx = x + dx;
            const nz = z + dz;
            if (nx < 0 || nz < 0 || nx >= size || nz >= size) continue;
            const nt = map.tiles[nz * size + nx];
            if (!nt.isRiver && nt.biome !== 'water') {
              if (!foundLand || nt.height < bankH) {
                bankH = nt.height;
                foundLand = true;
              }
            }
          }
        }
        riverBankElev[idx] = bankH;
        bfsQueue[qTail++] = idx;
      }
    }
  }
  while (qHead < qTail) {
    const idx = bfsQueue[qHead++];
    const d = riverDist[idx];
    if (d >= waterRadius) continue;
    const x = idx % size;
    const z = (idx - x) / size;
    const elev = riverBankElev[idx];
    const dirs = [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ];
    for (const [dx, dz] of dirs) {
      const nx = x + dx;
      const nz = z + dz;
      if (nx < 0 || nz < 0 || nx >= size || nz >= size) continue;
      const nIdx = nz * size + nx;
      if (riverDist[nIdx] !== -1) continue;
      riverDist[nIdx] = d + 1;
      riverBankElev[nIdx] = elev;
      bfsQueue[qTail++] = nIdx;
    }
  }

  // ver.0.30：山性の岩は山の麓から6マス以内（BFS距離）
  const mountainRadius = GAME_CONFIG.economy.rockMountainBaseRadius ?? 6;
  const mountainDist = new Int16Array(size * size);
  mountainDist.fill(-1);
  qHead = 0;
  qTail = 0;
  for (let z = 0; z < size; z++) {
    for (let x = 0; x < size; x++) {
      const idx = z * size + x;
      const t = map.tiles[idx];
      if (t.biome === 'mountain' || t.biome === 'snow') {
        mountainDist[idx] = 0;
        bfsQueue[qTail++] = idx;
      }
    }
  }
  while (qHead < qTail) {
    const idx = bfsQueue[qHead++];
    const d = mountainDist[idx];
    if (d >= mountainRadius) continue;
    const x = idx % size;
    const z = (idx - x) / size;
    const dirs = [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ];
    for (const [dx, dz] of dirs) {
      const nx = x + dx;
      const nz = z + dz;
      if (nx < 0 || nz < 0 || nx >= size || nz >= size) continue;
      const nIdx = nz * size + nx;
      if (mountainDist[nIdx] !== -1) continue;
      mountainDist[nIdx] = d + 1;
      bfsQueue[qTail++] = nIdx;
    }
  }

  const waterRockCandidates: Array<{ x: number; z: number; bankElev: number }> = [];
  const mountainRockCandidates: Array<{ x: number; z: number }> = [];
  for (let z = 1; z < size - 1; z++) {
    for (let x = 1; x < size - 1; x++) {
      const idx = z * size + x;
      const t = map.tiles[idx];
      if (t.isRiver || t.biome === 'water' || t.biome === 'swamp' || t.biome === 'mountain' || t.biome === 'snow') {
        continue;
      }
      if (riverDist[idx] >= 1 && riverDist[idx] <= waterRadius) {
        waterRockCandidates.push({ x, z, bankElev: riverBankElev[idx] });
      }
      if (mountainDist[idx] >= 1 && mountainDist[idx] <= mountainRadius) {
        mountainRockCandidates.push({ x, z });
      }
    }
  }

  const hasActiveRockAt = (tx: number, tz: number): boolean => {
    const list = rockTileLookup.get(tz * size + tx);
    if (!list) return false;
    return list.some((r) => !r.removed);
  };

  const canPlaceRockFootprint = (
    tx: number,
    tz: number,
    fw: number,
    fd: number,
    isTileBlocked?: (x: number, z: number) => boolean
  ): boolean => {
    if (tx < 0 || tz < 0 || tx + fw > size || tz + fd > size) return false;
    const baseH = map.tiles[tz * size + tx].height;
    for (let dz = 0; dz < fd; dz++) {
      for (let dx = 0; dx < fw; dx++) {
        const rx = tx + dx;
        const rz = tz + dz;
        const t = map.tiles[rz * size + rx];
        if (t.isRiver || t.biome === 'water' || t.biome === 'swamp' || t.biome === 'mountain' || t.biome === 'snow') {
          return false;
        }
        if (t.buildingId !== null || t.road !== 'none') return false;
        if (Math.abs(t.height - baseH) > 0.01) return false;
        if (hasActiveRockAt(rx, rz)) return false;
        if (isTileBlocked && isTileBlocked(rx, rz)) return false;
      }
    }
    return true;
  };

  const pickWaterRockType = (bankElev: number, rand: () => number): 1 | 2 | 3 => {
    const r = rand();
    if (bankElev >= 3) {
      // 標高3以上：種類3=75%, 種類2=20%, 種類1=5%
      return r < 0.75 ? 3 : r < 0.95 ? 2 : 1;
    }
    if (bankElev >= 2) {
      // 標高2〜3未満：種類2=75%, 種類3=20%, 種類1=5%
      return r < 0.75 ? 2 : r < 0.95 ? 3 : 1;
    }
    // 標高2未満：種類1=75%, 種類2=20%, 種類3=5%
    return r < 0.75 ? 1 : r < 0.95 ? 2 : 3;
  };

  const pickMountainRockType = (rand: () => number): 1 | 2 | 3 => {
    const r = rand();
    return r < 0.35 ? 1 : r < 0.7 ? 2 : 3;
  };

  const trySpawnOneRock = (
    origin: 'water' | 'mountain',
    tx: number,
    tz: number,
    preferredType: 1 | 2 | 3,
    rand: () => number,
    isTileBlocked?: (x: number, z: number) => boolean
  ): boolean => {
    const candidates: Array<1 | 2 | 3> =
      preferredType === 3 ? [3, 2, 1] : preferredType === 2 ? [2, 1] : [1];
    for (const rType of candidates) {
      const spec = GAME_CONFIG.economy.rockTypes[rType];
      let fw = spec.w;
      let fd = spec.d;
      let rot = 0;
      if (rType === 2) {
        // 1×2 または 2×1 を向きランダムで試す
        const orientFirst = rand() < 0.5;
        const orders: Array<{ w: number; d: number; rot: number }> = orientFirst
          ? [
              { w: 1, d: 2, rot: rand() < 0.5 ? 0 : Math.PI },
              { w: 2, d: 1, rot: rand() < 0.5 ? Math.PI / 2 : -Math.PI / 2 },
            ]
          : [
              { w: 2, d: 1, rot: rand() < 0.5 ? Math.PI / 2 : -Math.PI / 2 },
              { w: 1, d: 2, rot: rand() < 0.5 ? 0 : Math.PI },
            ];
        let chosen: { w: number; d: number; rot: number } | null = null;
        for (const o of orders) {
          if (canPlaceRockFootprint(tx, tz, o.w, o.d, isTileBlocked)) {
            chosen = o;
            break;
          }
        }
        if (!chosen) continue;
        fw = chosen.w;
        fd = chosen.d;
        rot = chosen.rot;
      } else {
        if (!canPlaceRockFootprint(tx, tz, fw, fd, isTileBlocked)) continue;
        rot = Math.floor(rand() * 4) * (Math.PI / 2);
      }

      registerDecor({
        id: nextDecorId++,
        tx,
        tz,
        kind: 'rock',
        ox: (fw - 1) * 0.5,
        oz: (fd - 1) * 0.5,
        scale: 1.0,
        rot,
        tint: 0.92 + rand() * 0.16,
        removed: false,
        removedAtHours: null,
        removedByLumberId: null,
        remainingAmount: spec.stone,
        maxAmount: spec.stone,
        mineHours: spec.mineHours,
        rockOrigin: origin,
        rockType: rType,
        footprintW: fw,
        footprintD: fd,
        regrowAtHours: null,
      });
      for (let dz = 0; dz < fd; dz++) {
        for (let dx = 0; dx < fw; dx++) {
          map.tiles[(tz + dz) * size + (tx + dx)].hasDecor = true;
        }
      }
      return true;
    }
    return false;
  };

  const countActiveRocksByOrigin = (origin: 'water' | 'mountain'): number => {
    let n = 0;
    for (const d of decorItems) {
      if (d.kind === 'rock' && !d.removed && (d.rockOrigin ?? 'mountain') === origin) n++;
    }
    return n;
  };

  const spawnRockBatch = (
    origin: 'water' | 'mountain',
    wantCount: number,
    cap: number,
    rand: () => number,
    isTileBlocked?: (x: number, z: number) => boolean
  ): number => {
    const pool = origin === 'water' ? waterRockCandidates : mountainRockCandidates;
    if (pool.length === 0 || wantCount <= 0 || cap <= 0) return 0;
    const current = countActiveRocksByOrigin(origin);
    const limit = Math.max(0, Math.min(wantCount, cap - current));
    if (limit <= 0) return 0;
    let spawned = 0;
    const maxAttempts = Math.max(120, limit * 32);
    for (let attempt = 0; attempt < maxAttempts && spawned < limit; attempt++) {
      const idx = Math.floor(rand() * pool.length);
      if (origin === 'water') {
        const cand = waterRockCandidates[idx];
        const rType = pickWaterRockType(cand.bankElev, rand);
        if (trySpawnOneRock('water', cand.x, cand.z, rType, rand, isTileBlocked)) spawned++;
      } else {
        const cand = mountainRockCandidates[idx];
        const rType = pickMountainRockType(rand);
        if (trySpawnOneRock('mountain', cand.x, cand.z, rType, rand, isTileBlocked)) spawned++;
      }
    }
    return spawned;
  };

  const rng = createRng(map.numericSeed ^ 0x77112233);
  for (let z = 0; z < size; z++) {
    for (let x = 0; x < size; x++) {
      const t = map.tiles[z * size + x];
      if (t.isRiver || t.biome === 'water') continue;
      if (t.biome === 'forest') {
        const count = rng() < 0.65 ? 1 : 2;
        for (let k = 0; k < count; k++) {
          const kind = rng() < 0.62 ? 'pine' : 'bamboo';
          registerDecor({
            id: nextDecorId++,
            tx: x,
            tz: z,
            kind,
            ox: (rng() - 0.5) * 0.52,
            oz: (rng() - 0.5) * 0.52,
            scale: 0.85 + rng() * 0.32,
            rot: rng() * Math.PI * 2,
            tint: 0.9 + rng() * 0.2,
            removed: false,
            removedAtHours: null,
            removedByLumberId: null,
            // 仕様書11：木の種類（桜・緑）を生成時に固定して保存
            variant: kind === 'pine' && rng() < 1 / 13 ? 'sakura' : 'green',
          });
        }
        t.hasDecor = true;
      } else if (t.biome === 'plains' && rng() < 0.032) {
        const kind = rng() < 0.6 ? 'pine' : 'bamboo';
        registerDecor({
          id: nextDecorId++,
          tx: x,
          tz: z,
          kind,
          ox: (rng() - 0.5) * 0.4,
          oz: (rng() - 0.5) * 0.4,
          scale: 0.8 + rng() * 0.25,
          rot: rng() * Math.PI * 2,
          tint: 0.92 + rng() * 0.16,
          removed: false,
          removedAtHours: null,
          removedByLumberId: null,
          variant: kind === 'pine' && rng() < 1 / 13 ? 'sakura' : 'green',
        });
        t.hasDecor = true;
      } else if (t.biome === 'swamp' && rng() < 0.28) {
        registerDecor({
          id: nextDecorId++,
          tx: x,
          tz: z,
          kind: 'reed',
          ox: (rng() - 0.5) * 0.45,
          oz: (rng() - 0.5) * 0.45,
          scale: 0.8 + rng() * 0.35,
          rot: rng() * Math.PI * 2,
          tint: 0.9 + rng() * 0.18,
          removed: false,
          removedAtHours: null,
          removedByLumberId: null,
        });
        t.hasDecor = true;
      }
    }
  }

  // 指示書17：初期岩配置（水源性66 / 山性33、上限の1/3）
  const rockRng = createRng(map.numericSeed ^ 0x3399aacc);
  let rockSpawnTick = 1;
  spawnRockBatch('water', GAME_CONFIG.economy.rockWaterInitial, GAME_CONFIG.economy.rockWaterCap, rockRng);
  spawnRockBatch('mountain', GAME_CONFIG.economy.rockMountainInitial, GAME_CONFIG.economy.rockMountainCap, rockRng);

  // 3色ドット調ボクセル岩クラスターのジオメトリ生成
  type VoxelBox = { cx: number; cy: number; cz: number; sx: number; sy: number; sz: number; hex: number };
  const buildVoxelClusterGeo = (boxes: VoxelBox[]): THREE.BufferGeometry => {
    const positions: number[] = [];
    const normals: number[] = [];
    const colors: number[] = [];
    const indices: number[] = [];
    let vertexOffset = 0;
    const tmpCol = new THREE.Color();
    for (const b of boxes) {
      const g = new THREE.BoxGeometry(b.sx, b.sy, b.sz);
      g.translate(b.cx, b.cy, b.cz);
      const posAttr = g.getAttribute('position');
      const normAttr = g.getAttribute('normal');
      tmpCol.setHex(b.hex);
      for (let i = 0; i < posAttr.count; i++) {
        positions.push(posAttr.getX(i), posAttr.getY(i), posAttr.getZ(i));
        normals.push(normAttr.getX(i), normAttr.getY(i), normAttr.getZ(i));
        const shade = normAttr.getY(i) > 0.5 ? 1.08 : normAttr.getY(i) < -0.5 ? 0.72 : 0.94;
        colors.push(
          Math.min(1, tmpCol.r * shade),
          Math.min(1, tmpCol.g * shade),
          Math.min(1, tmpCol.b * shade)
        );
      }
      const idxAttr = g.getIndex();
      if (idxAttr) {
        for (let i = 0; i < idxAttr.count; i++) {
          indices.push(idxAttr.getX(i) + vertexOffset);
        }
      }
      vertexOffset += posAttr.count;
      g.dispose();
    }
    const merged = new THREE.BufferGeometry();
    merged.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    merged.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
    merged.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    merged.setIndex(indices);
    merged.computeBoundingSphere();
    return merged;
  };

  // InstancedMesh ジオメトリ & マテリアル
  const pineTrunkGeo = new THREE.BoxGeometry(0.18, 0.55, 0.18);
  pineTrunkGeo.translate(0, 0.275, 0);
  const pineLeaf1Geo = new THREE.BoxGeometry(0.76, 0.26, 0.72);
  pineLeaf1Geo.translate(0, 0.62, 0);
  const pineLeaf2Geo = new THREE.BoxGeometry(0.48, 0.24, 0.46);
  pineLeaf2Geo.translate(0, 0.86, 0);

  const bambooGeo = new THREE.BoxGeometry(0.1, 1.15, 0.1);
  bambooGeo.translate(0, 0.575, 0);
  const bambooTopGeo = new THREE.BoxGeometry(0.36, 0.26, 0.34);
  bambooTopGeo.translate(0, 1.15, 0);

  // 3色（暗・中・明）のドット調岩：1×1 / 1×2 / 2×2 のマスよりひと回り小さいサイズ
  const C_ROCK_DARK = 0x56544f;
  const C_ROCK_MID = 0x7c7a72;
  const C_ROCK_LIGHT = 0xa8a59b;

  const rock1Geo = buildVoxelClusterGeo([
    { cx: -0.02, cy: 0.13, cz: 0.02, sx: 0.56, sy: 0.26, sz: 0.50, hex: C_ROCK_DARK },
    { cx: 0.04, cy: 0.25, cz: -0.03, sx: 0.42, sy: 0.22, sz: 0.36, hex: C_ROCK_MID },
    { cx: -0.08, cy: 0.34, cz: 0.04, sx: 0.22, sy: 0.14, sz: 0.22, hex: C_ROCK_LIGHT },
  ]);
  const rock2Geo = buildVoxelClusterGeo([
    { cx: -0.02, cy: 0.16, cz: -0.32, sx: 0.62, sy: 0.32, sz: 0.72, hex: C_ROCK_DARK },
    { cx: 0.04, cy: 0.14, cz: 0.36, sx: 0.58, sy: 0.28, sz: 0.68, hex: C_ROCK_DARK },
    { cx: -0.04, cy: 0.32, cz: -0.22, sx: 0.48, sy: 0.26, sz: 0.58, hex: C_ROCK_MID },
    { cx: 0.08, cy: 0.28, cz: 0.34, sx: 0.40, sy: 0.22, sz: 0.44, hex: C_ROCK_MID },
    { cx: -0.02, cy: 0.46, cz: -0.24, sx: 0.28, sy: 0.16, sz: 0.32, hex: C_ROCK_LIGHT },
    { cx: 0.06, cy: 0.38, cz: 0.28, sx: 0.22, sy: 0.12, sz: 0.22, hex: C_ROCK_LIGHT },
  ]);
  const rock3Geo = buildVoxelClusterGeo([
    { cx: 0.0, cy: 0.20, cz: 0.0, sx: 1.48, sy: 0.40, sz: 1.40, hex: C_ROCK_DARK },
    { cx: -0.28, cy: 0.36, cz: -0.22, sx: 0.86, sy: 0.34, sz: 0.82, hex: C_ROCK_MID },
    { cx: 0.30, cy: 0.30, cz: 0.26, sx: 0.76, sy: 0.28, sz: 0.72, hex: C_ROCK_MID },
    { cx: -0.34, cy: 0.56, cz: -0.26, sx: 0.52, sy: 0.24, sz: 0.48, hex: C_ROCK_LIGHT },
    { cx: 0.22, cy: 0.48, cz: 0.18, sx: 0.42, sy: 0.18, sz: 0.38, hex: C_ROCK_LIGHT },
    { cx: 0.32, cy: 0.18, cz: -0.38, sx: 0.44, sy: 0.24, sz: 0.40, hex: C_ROCK_MID },
  ]);

  const reedGeo = new THREE.BoxGeometry(0.08, 0.42, 0.08);
  reedGeo.translate(0, 0.21, 0);

  const trunkMat = new THREE.MeshStandardMaterial({ color: 0x452b17, roughness: 0.9 });
  const pineLeafMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.84 });
  const bambooMat = new THREE.MeshStandardMaterial({ color: 0x447b2d, roughness: 0.6 });
  const rockMat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.92,
    metalness: 0.02,
  });
  const reedMat = new THREE.MeshStandardMaterial({ color: 0x6c7a38, roughness: 0.86 });

  let lastSeason = initialSeason;

  const rebuildDecor = (season: string) => {
    while (decorGroup.children.length > 0) {
      decorGroup.remove(decorGroup.children[0]);
    }
    while (treeGroup.children.length > 0) {
      treeGroup.remove(treeGroup.children[0]);
    }
    const pines = decorItems.filter((d) => !d.removed && d.kind === 'pine');
    const bamboos = decorItems.filter((d) => !d.removed && d.kind === 'bamboo');
    const rocks = decorItems.filter((d) => !d.removed && d.kind === 'rock');
    const reeds = decorItems.filter((d) => !d.removed && d.kind === 'reed');

    const leafBase =
      season === '秋'
        ? new THREE.Color(0x8e421d)
        : season === '冬'
        ? new THREE.Color(0x284a39)
        : new THREE.Color(0x1f4f22);

    // 仕様書15 第1部：木を4×4空間区画に分けてThree.jsの画面外カリングを有効化
    const CHUNK_DIV = 4;
    const chunkSize = Math.ceil(size / CHUNK_DIV);
    const pineBuckets: SavedDecorState[][] = Array.from({ length: CHUNK_DIV * CHUNK_DIV }, () => []);
    for (const it of pines) {
      const cx = Math.min(CHUNK_DIV - 1, Math.floor(it.tx / chunkSize));
      const cz = Math.min(CHUNK_DIV - 1, Math.floor(it.tz / chunkSize));
      pineBuckets[cz * CHUNK_DIV + cx].push(it);
    }
    for (const bucket of pineBuckets) {
      if (bucket.length === 0) continue;
      const mTrunk = new THREE.InstancedMesh(pineTrunkGeo, trunkMat, bucket.length);
      const mLeaf1 = new THREE.InstancedMesh(pineLeaf1Geo, pineLeafMat, bucket.length);
      const mLeaf2 = new THREE.InstancedMesh(pineLeaf2Geo, pineLeafMat, bucket.length);
      mTrunk.castShadow = false;
      mLeaf1.castShadow = true;
      mLeaf1.receiveShadow = true;
      mLeaf2.castShadow = false;
      mTrunk.frustumCulled = true;
      mLeaf1.frustumCulled = true;
      mLeaf2.frustumCulled = true;
      for (let i = 0; i < bucket.length; i++) {
        const it = bucket[i];
        const t = map.tiles[it.tz * size + it.tx];
        const wx = it.tx - half + 0.5 + it.ox;
        const wz = it.tz - half + 0.5 + it.oz;
        _dummy.position.set(wx, t.height, wz);
        _dummy.rotation.set(0, it.rot, 0);
        _dummy.scale.setScalar(it.scale);
        _dummy.updateMatrix();
        mTrunk.setMatrixAt(i, _dummy.matrix);
        mLeaf1.setMatrixAt(i, _dummy.matrix);
        mLeaf2.setMatrixAt(i, _dummy.matrix);
        const isSakura = it.variant ? it.variant === 'sakura' : it.id % 13 === 0;
        if (season === '春' && isSakura) {
          _color.setHex(0xe88ea6).multiplyScalar(it.tint);
        } else if (season === '秋' && it.id % 4 === 0) {
          _color.setHex(0xb8351c).multiplyScalar(it.tint);
        } else {
          _color.copy(leafBase).multiplyScalar(it.tint);
        }
        mLeaf1.setColorAt(i, _color);
        _color.multiplyScalar(1.14);
        mLeaf2.setColorAt(i, _color);
      }
      mTrunk.instanceMatrix.needsUpdate = true;
      mLeaf1.instanceMatrix.needsUpdate = true;
      mLeaf2.instanceMatrix.needsUpdate = true;
      if (mLeaf1.instanceColor) mLeaf1.instanceColor.needsUpdate = true;
      if (mLeaf2.instanceColor) mLeaf2.instanceColor.needsUpdate = true;
      mTrunk.computeBoundingSphere();
      mLeaf1.computeBoundingSphere();
      mLeaf2.computeBoundingSphere();
      treeGroup.add(mTrunk, mLeaf1, mLeaf2);
    }

    const bambooBuckets: SavedDecorState[][] = Array.from({ length: CHUNK_DIV * CHUNK_DIV }, () => []);
    for (const it of bamboos) {
      const cx = Math.min(CHUNK_DIV - 1, Math.floor(it.tx / chunkSize));
      const cz = Math.min(CHUNK_DIV - 1, Math.floor(it.tz / chunkSize));
      bambooBuckets[cz * CHUNK_DIV + cx].push(it);
    }
    for (const bucket of bambooBuckets) {
      if (bucket.length === 0) continue;
      const mStem = new THREE.InstancedMesh(bambooGeo, bambooMat, bucket.length);
      const mTop = new THREE.InstancedMesh(bambooTopGeo, bambooMat, bucket.length);
      mStem.castShadow = false;
      mTop.castShadow = true;
      mStem.frustumCulled = true;
      mTop.frustumCulled = true;
      for (let i = 0; i < bucket.length; i++) {
        const it = bucket[i];
        const t = map.tiles[it.tz * size + it.tx];
        const wx = it.tx - half + 0.5 + it.ox;
        const wz = it.tz - half + 0.5 + it.oz;
        _dummy.position.set(wx, t.height, wz);
        _dummy.rotation.set(0, it.rot, 0);
        _dummy.scale.set(it.scale, it.scale * 1.15, it.scale);
        _dummy.updateMatrix();
        mStem.setMatrixAt(i, _dummy.matrix);
        mTop.setMatrixAt(i, _dummy.matrix);
        _color.setHex(0x528d30).multiplyScalar(it.tint);
        mTop.setColorAt(i, _color);
      }
      mStem.instanceMatrix.needsUpdate = true;
      mTop.instanceMatrix.needsUpdate = true;
      if (mTop.instanceColor) mTop.instanceColor.needsUpdate = true;
      mStem.computeBoundingSphere();
      mTop.computeBoundingSphere();
      treeGroup.add(mStem, mTop);
    }

    if (rocks.length > 0) {
      const buckets: Array<{ geo: THREE.BufferGeometry; items: SavedDecorState[] }> = [
        { geo: rock1Geo, items: rocks.filter((r) => (r.rockType ?? 1) === 1) },
        { geo: rock2Geo, items: rocks.filter((r) => r.rockType === 2) },
        { geo: rock3Geo, items: rocks.filter((r) => r.rockType === 3) },
      ];
      for (const b of buckets) {
        if (b.items.length === 0) continue;
        const mRock = new THREE.InstancedMesh(b.geo, rockMat, b.items.length);
        mRock.castShadow = true;
        mRock.receiveShadow = true;
        for (let i = 0; i < b.items.length; i++) {
          const it = b.items[i];
          const t = map.tiles[it.tz * size + it.tx];
          const wx = it.tx - half + 0.5 + it.ox;
          const wz = it.tz - half + 0.5 + it.oz;
          _dummy.position.set(wx, t.height, wz);
          _dummy.rotation.set(0, it.rot, 0);
          _dummy.scale.setScalar(it.scale || 1.0);
          _dummy.updateMatrix();
          mRock.setMatrixAt(i, _dummy.matrix);
          // 水源性はやや青み・苔みの冷石色、山性はやや暖かみのある花崗岩色
          const baseHex = it.rockOrigin === 'water' ? 0xd0e2e8 : 0xefe9dd;
          _color.setHex(baseHex).multiplyScalar(it.tint || 1.0);
          mRock.setColorAt(i, _color);
        }
        mRock.instanceMatrix.needsUpdate = true;
        if (mRock.instanceColor) mRock.instanceColor.needsUpdate = true;
        mRock.computeBoundingSphere();
        decorGroup.add(mRock);
      }
    }

    if (reeds.length > 0) {
      const mReed = new THREE.InstancedMesh(reedGeo, reedMat, reeds.length);
      for (let i = 0; i < reeds.length; i++) {
        const it = reeds[i];
        const t = map.tiles[it.tz * size + it.tx];
        const wx = it.tx - half + 0.5 + it.ox;
        const wz = it.tz - half + 0.5 + it.oz;
        _dummy.position.set(wx, t.height, wz);
        _dummy.rotation.set(0, it.rot, 0);
        _dummy.scale.setScalar(it.scale);
        _dummy.updateMatrix();
        mReed.setMatrixAt(i, _dummy.matrix);
      }
      mReed.instanceMatrix.needsUpdate = true;
      mReed.computeBoundingSphere();
      decorGroup.add(mReed);
    }
  };

  /**
   * 仕様書5：道・橋オートタイル描画
   * - 1マスを4つの角（NW / NE / SW / SE）に分割
   * - 角ごとに「隣の2辺」と「斜め1マス」の道・橋の有無で縁（石縁／橋欄干）や角丸めを自動描画
   */
  const rebuildRoads = () => {
    const pos: number[] = [];
    const norm: number[] = [];
    const col: number[] = [];
    const uv: number[] = [];

    const hasLink = (x: number, z: number): boolean => {
      if (x < 0 || z < 0 || x >= size || z >= size) return false;
      const t = map.tiles[z * size + x];
      return t.road === 'road' || t.road === 'bridge';
    };

    const pushBox = (
      cx: number,
      by: number,
      cz: number,
      w: number,
      h: number,
      d: number,
      hex: number
    ) => {
      _color.setHex(hex);
      const x0 = cx - w / 2;
      const x1 = cx + w / 2;
      const y0 = by;
      const y1 = by + h;
      const z0 = cz - d / 2;
      const z1 = cz + d / 2;

      const quad = (
        ax: number, ay: number, az: number,
        bx: number, bby: number, bz: number,
        qx: number, qy: number, qz: number,
        rx: number, ry: number, rz: number,
        nx: number, ny: number, nz: number,
        shade: number
      ) => {
        pos.push(
          ax, ay, az, bx, bby, bz, qx, qy, qz,
          ax, ay, az, qx, qy, qz, rx, ry, rz
        );
        for (let i = 0; i < 6; i++) {
          norm.push(nx, ny, nz);
          col.push(_color.r * shade, _color.g * shade, _color.b * shade);
        }
        uv.push(0, 0, 1, 0, 1, 1, 0, 0, 1, 1, 0, 1);
      };

      // Top
      quad(x0, y1, z1, x1, y1, z1, x1, y1, z0, x0, y1, z0, 0, 1, 0, 1.0);
      // South (+Z)
      quad(x0, y0, z1, x1, y0, z1, x1, y1, z1, x0, y1, z1, 0, 0, 1, 0.88);
      // North (-Z)
      quad(x1, y0, z0, x0, y0, z0, x0, y1, z0, x1, y1, z0, 0, 0, -1, 0.78);
      // East (+X)
      quad(x1, y0, z1, x1, y0, z0, x1, y1, z0, x1, y1, z1, 1, 0, 0, 0.84);
      // West (-X)
      quad(x0, y0, z0, x0, y0, z1, x0, y1, z1, x0, y1, z0, -1, 0, 0, 0.74);
    };

    const corners: Array<{
      sx: -1 | 1;
      sz: -1 | 1;
    }> = [
      { sx: -1, sz: -1 }, // NW
      { sx: 1, sz: -1 },  // NE
      { sx: -1, sz: 1 },  // SW
      { sx: 1, sz: 1 },   // SE
    ];

    for (let z = 0; z < size; z++) {
      for (let x = 0; x < size; x++) {
        const t = map.tiles[z * size + x];
        if (t.road === 'none') continue;
        const wx = x - half + 0.5;
        const wz = z - half + 0.5;
        const isBridge = t.road === 'bridge';

        const tileEra =
          t.nationId >= 0 && getNationEra ? Math.max(0, Math.min(5, Math.floor(getNationEra(t.nationId)))) : 0;
        const even = ((x + z) & 1) === 0;

        // 路面高さ（橋は水面より少し高め）
        const deckY = isBridge
          ? Math.max(GAME_CONFIG.map.seaLevel + 0.14, t.height + 0.12)
          : t.height + 0.025;
        let baseHex: number;
        let edgeHex: number;
        let railHex: number;
        if (isBridge) {
          if (tileEra === 0) {
            baseHex = even ? 0x6f4a27 : 0x613f20;
            edgeHex = 0x3e2612;
            railHex = 0x2c1b0c;
          } else if (tileEra === 1) {
            baseHex = even ? 0x7d532b : 0x6d4723;
            edgeHex = 0x565047;
            railHex = 0x3c352d;
          } else if (tileEra === 2) {
            baseHex = even ? 0x8c6034 : 0x7c532a;
            edgeHex = 0x7d6536;
            railHex = 0x5a4620;
          } else if (tileEra === 3) {
            baseHex = even ? 0x664930 : 0x583f2a;
            edgeHex = 0x353c45;
            railHex = 0x232830;
          } else if (tileEra === 4) {
            baseHex = even ? 0x8b2f24 : 0x78261c;
            edgeHex = 0xab2216;
            railHex = 0xd9a838;
          } else {
            baseHex = even ? 0x333842 : 0x292d36;
            edgeHex = 0xc99c38;
            railHex = 0xeab838;
          }
        } else {
          if (tileEra === 0) {
            baseHex = even ? 0x785c3d : 0x6b5034;
            edgeHex = 0x4b3621;
            railHex = 0x36200f;
          } else if (tileEra === 1) {
            baseHex = even ? 0x857b6c : 0x756c5f;
            edgeHex = 0x4a443b;
            railHex = 0x36200f;
          } else if (tileEra === 2) {
            baseHex = even ? 0x9b8d72 : 0x8c7f65;
            edgeHex = 0x6f5b35;
            railHex = 0x4a3b1f;
          } else if (tileEra === 3) {
            baseHex = even ? 0x6b727c : 0x5f6670;
            edgeHex = 0x333942;
            railHex = 0x22262d;
          } else if (tileEra === 4) {
            baseHex = even ? 0xb5ae9f : 0xa59e8f;
            edgeHex = 0x9a2a1e;
            railHex = 0x6e1d15;
          } else {
            baseHex = even ? 0x4d535e : 0x414752;
            edgeHex = 0xc99c38;
            railHex = 0x9a7523;
          }
        }

        // 橋脚（水域・河川底まで伸びる支柱）& 陸地との段差を階段状に連結
        if (isBridge) {
          const pierBottom = Math.min(0, t.height - 0.5);
          const pierH = Math.max(0.2, deckY - pierBottom);
          if (tileEra === 0) {
            // 原始時代（丸太渡し）：太い丸太杭を中央寄りに2本打ち込む素朴な構造
            pushBox(wx - 0.24, pierBottom, wz, 0.16, pierH, 0.16, railHex);
            pushBox(wx + 0.24, pierBottom, wz, 0.16, pierH, 0.16, railHex);
          } else {
            pushBox(wx - 0.34, pierBottom, wz - 0.34, 0.14, pierH, 0.14, railHex);
            pushBox(wx + 0.34, pierBottom, wz - 0.34, 0.14, pierH, 0.14, railHex);
            pushBox(wx - 0.34, pierBottom, wz + 0.34, 0.14, pierH, 0.14, railHex);
            pushBox(wx + 0.34, pierBottom, wz + 0.34, 0.14, pierH, 0.14, railHex);
          }

          // 仕様書11：橋と地面・道の接続部分に高さ差があれば階段状に繋ぐ
          const cardinalDirs: Array<[number, number]> = [
            [1, 0],
            [-1, 0],
            [0, 1],
            [0, -1],
          ];
          for (const [dx, dz] of cardinalDirs) {
            const nx = x + dx;
            const nz = z + dz;
            if (nx < 0 || nz < 0 || nx >= size || nz >= size) continue;
            const nt = map.tiles[nz * size + nx];
            if (nt.road === 'bridge' || nt.biome === 'water' || nt.isRiver) continue;
            const landY = nt.road === 'road' ? nt.height + 0.04 : nt.height;
            const diff = landY - deckY;
            if (Math.abs(diff) > 0.08) {
              const stepCount = Math.max(2, Math.min(5, Math.ceil(Math.abs(diff) / 0.16)));
              for (let s = 0; s < stepCount; s++) {
                const frac = (s + 0.5) / stepCount;
                const sy = deckY + diff * frac;
                const sx = wx + dx * (0.42 + frac * 0.22);
                const sz = wz + dz * (0.42 + frac * 0.22);
                const sw = dx !== 0 ? 0.2 : 0.78;
                const sd = dz !== 0 ? 0.2 : 0.78;
                const sh = Math.max(0.09, Math.abs(diff) / stepCount + 0.06);
                pushBox(sx, Math.min(deckY, sy) - 0.04, sz, sw, sh + Math.max(0, sy - deckY) * 0.3, sd, 0x8d7250);
              }
            }
          }
        }

        // 仕様書12：道の途中で標高差がある場合は階段を生成して自然に接続
        if (!isBridge) {
          const cardinalDirs: Array<[number, number]> = [
            [1, 0],
            [-1, 0],
            [0, 1],
            [0, -1],
          ];
          for (const [dx, dz] of cardinalDirs) {
            const nx = x + dx;
            const nz = z + dz;
            if (nx < 0 || nz < 0 || nx >= size || nz >= size) continue;
            const nt = map.tiles[nz * size + nx];
            if (nt.road !== 'road') continue;
            const nDeckY = nt.height + 0.025;
            const diff = nDeckY - deckY;
            // 低い側のタイルから高い側へ向けて階段を生成（二重生成防止）
            if (diff > 0.08) {
              const stepCount = Math.max(2, Math.min(4, Math.ceil(diff / 0.16)));
              const riserDepth = 0.52 / stepCount;
              for (let s = 0; s < stepCount; s++) {
                const frac = (s + 0.5) / stepCount;
                const topY = deckY + diff * ((s + 1) / stepCount) + 0.04;
                const stepCenterOffset = 0.24 + frac * 0.52;
                const sx = wx + dx * stepCenterOffset;
                const sz = wz + dz * stepCenterOffset;
                const sw = dx !== 0 ? riserDepth + 0.04 : 0.84;
                const sd = dz !== 0 ? riserDepth + 0.04 : 0.84;
                const bottomY = deckY - 0.02;
                const sh = Math.max(0.08, topY - bottomY);
                pushBox(sx, bottomY, sz, sw, sh, sd, (s & 1) === 0 ? 0x8f8574 : 0x807666);
              }
            }
          }
        }

        // 4つの角（各0.5×0.5）ごとに「隣の2辺」と「斜め1マス」を見て絵を決定
        for (const { sx, sz } of corners) {
          const qx = wx + sx * 0.25;
          const qz = wz + sz * 0.25;
          const linkX = hasLink(x + sx, z); // 東西の隣
          const linkZ = hasLink(x, z + sz); // 南北の隣
          const linkDiag = hasLink(x + sx, z + sz); // 斜め1マス

          const trim = isBridge ? (tileEra === 0 ? 0.06 : 0.08) : tileEra === 0 ? 0.04 : 0.09;
          const deckH = isBridge ? (tileEra === 0 ? 0.08 : 0.1) : tileEra === 0 ? 0.024 : tileEra === 1 ? 0.04 : 0.055;
          const curbH = isBridge
            ? tileEra === 0
              ? 0.09
              : tileEra === 1
                ? 0.16
                : 0.26
            : tileEra === 0
              ? 0
              : tileEra === 1
                ? 0.045
                : 0.075;

          // 外角（原始時代の踏み分け道はやや細めで自然な土道にする）
          const rawTrimEdge = tileEra === 0 && !isBridge ? 0.09 : 0.04;
          const diagOnlyLink = linkDiag && !linkX && !linkZ;
          const outerTrimX = !linkX && !diagOnlyLink ? rawTrimEdge : 0;
          const outerTrimZ = !linkZ && !diagOnlyLink ? rawTrimEdge : 0;
          const qw = 0.5 - outerTrimX;
          const qd = 0.5 - outerTrimZ;
          const centerX = qx - sx * (outerTrimX * 0.5);
          const centerZ = qz - sz * (outerTrimZ * 0.5);

          // 舗装コア
          pushBox(centerX, deckY, centerZ, qw, deckH, qd, baseHex);

          // 斜め接続ブリッジ（対角の道・橋と途切れなく結合し、高低差があれば段も補間）
          if (linkDiag && (!linkX || !linkZ)) {
            const dt = map.tiles[(z + sz) * size + (x + sx)];
            const dIsBridge = dt.road === 'bridge';
            const dDeckY = dIsBridge
              ? Math.max(GAME_CONFIG.map.seaLevel + 0.14, dt.height + 0.12)
              : dt.height + 0.025;
            const bridgeY = Math.min(deckY, dDeckY);
            const bridgeH = Math.max(deckH, Math.abs(dDeckY - deckY) + deckH);
            pushBox(wx + sx * 0.5, bridgeY, wz + sz * 0.5, 0.36, bridgeH, 0.36, baseHex);
            pushBox(wx + sx * 0.36, deckY, wz + sz * 0.5, 0.32, deckH, 0.24, baseHex);
            pushBox(wx + sx * 0.5, deckY, wz + sz * 0.36, 0.24, deckH, 0.32, baseHex);
          }

          // 隣X側が空なら東西縁（側面）を描画（原始時代の踏み分け道は石縁なし）
          if (!linkX && curbH > 0) {
            const curbLenZ = diagOnlyLink ? qd * 0.58 : qd;
            const curbCz = diagOnlyLink ? qz - sz * 0.1 : centerZ;
            pushBox(
              wx + sx * (0.5 - outerTrimX - trim * 0.5),
              deckY,
              curbCz,
              trim,
              curbH,
              curbLenZ,
              edgeHex
            );
            if (isBridge && tileEra >= 2) {
              // 青銅器時代以降：欄干の親柱（古代・中世は金擬宝珠付き）
              const postX = wx + sx * (0.5 - outerTrimX - trim * 0.5);
              const postZ = wz + sz * (diagOnlyLink ? 0.2 : 0.34);
              pushBox(postX, deckY + curbH, postZ, 0.08, 0.14, 0.08, railHex);
              if (tileEra >= 4) {
                pushBox(postX, deckY + curbH + 0.14, postZ, 0.1, 0.06, 0.1, 0xeab838);
              }
            }
          }

          // 隣Z側が空なら南北縁を描画（原始時代の踏み分け道は石縁なし）
          if (!linkZ && curbH > 0) {
            const curbLenX = diagOnlyLink ? qw * 0.58 : qw;
            const curbCx = diagOnlyLink ? qx - sx * 0.1 : centerX;
            pushBox(
              curbCx,
              deckY,
              wz + sz * (0.5 - outerTrimZ - trim * 0.5),
              curbLenX,
              curbH,
              trim,
              edgeHex
            );
            if (isBridge && tileEra >= 2) {
              const postX = wx + sx * (diagOnlyLink ? 0.2 : 0.34);
              const postZ = wz + sz * (0.5 - outerTrimZ - trim * 0.5);
              pushBox(postX, deckY + curbH, postZ, 0.08, 0.14, 0.08, railHex);
              if (tileEra >= 4) {
                pushBox(postX, deckY + curbH + 0.14, postZ, 0.1, 0.06, 0.1, 0xeab838);
              }
            }
          }

          // 内角（両隣は繋がっているが斜めが繋がっていない → 角に縁キャップを描画）
          if (linkX && linkZ && !linkDiag) {
            pushBox(
              wx + sx * (0.5 - trim * 0.65),
              deckY,
              wz + sz * (0.5 - trim * 0.65),
              trim * 1.3,
              curbH,
              trim * 1.3,
              edgeHex
            );
            if (isBridge) {
              pushBox(
                wx + sx * (0.5 - trim * 0.65),
                deckY + curbH,
                wz + sz * (0.5 - trim * 0.65),
                0.09,
                0.14,
                0.09,
                railHex
              );
            }
          }
        }
      }
    }

    const rGeo = new THREE.BufferGeometry();
    rGeo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    rGeo.setAttribute('normal', new THREE.Float32BufferAttribute(norm, 3));
    rGeo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    rGeo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    roadMesh.geometry.dispose();
    roadMesh.geometry = rGeo;
  };

  const rebuildTerrain = (season: string) => {
    lastSeason = season;
    const palette = SEASON_TINTS[season] ?? SEASON_TINTS['春'];

    while (terrainChunkGroup.children.length > 0) {
      const ch = terrainChunkGroup.children[0] as THREE.Mesh;
      ch.geometry.dispose();
      terrainChunkGroup.remove(ch);
    }
    while (waterChunkGroup.children.length > 0) {
      const ch = waterChunkGroup.children[0] as THREE.Mesh;
      ch.geometry.dispose();
      waterChunkGroup.remove(ch);
    }

    const CHUNK_DIV = 4;
    const chunkTiles = Math.ceil(size / CHUNK_DIV);
    const baseFloor = -1.5;

    // 季節ごとの沼地色味（テクスチャ自体は再生成せず軽く色調整）
    if (season === '秋') swampMat.color.setHex(0xe8d9b8);
    else if (season === '冬') swampMat.color.setHex(0xd4dfe6);
    else if (season === '夏') swampMat.color.setHex(0xeef5e4);
    else swampMat.color.setHex(0xffffff);

    const sPos: number[] = [];
    const sNorm: number[] = [];
    const sUv: number[] = [];

    for (let ccz = 0; ccz < CHUNK_DIV; ccz++) {
      for (let ccx = 0; ccx < CHUNK_DIV; ccx++) {
        const xStart = ccx * chunkTiles;
        const xEnd = Math.min(size, xStart + chunkTiles);
        const zStart = ccz * chunkTiles;
        const zEnd = Math.min(size, zStart + chunkTiles);

        const pos: number[] = [];
        const norm: number[] = [];
        const col: number[] = [];
        const uv: number[] = [];

        const wPos: number[] = [];
        const wNorm: number[] = [];
        const wUv: number[] = [];

        const pushQuad = (
          ax: number, ay: number, az: number,
          bx: number, by: number, bz: number,
          cx: number, cy: number, cz: number,
          dx: number, dy: number, dz: number,
          nx: number, ny: number, nz: number,
          r: number, g: number, b: number
        ) => {
          pos.push(
            ax, ay, az, bx, by, bz, cx, cy, cz,
            ax, ay, az, cx, cy, cz, dx, dy, dz
          );
          for (let i = 0; i < 6; i++) {
            norm.push(nx, ny, nz);
            col.push(r, g, b);
          }
          uv.push(0, 0, 1, 0, 1, 1, 0, 0, 1, 1, 0, 1);
        };

        const getNeighborTop = (nx: number, nz: number): number => {
          if (nx < 0 || nz < 0 || nx >= size || nz >= size) return baseFloor;
          const nt = map.tiles[nz * size + nx];
          return nt.isRiver ? Math.max(GAME_CONFIG.map.seaLevel - 0.18, nt.height - 0.2) : nt.height;
        };

        for (let z = zStart; z < zEnd; z++) {
          for (let x = xStart; x < xEnd; x++) {
            const t = map.tiles[z * size + x];
            const wx0 = x - half;
            const wx1 = wx0 + 1;
            const wz0 = z - half;
            const wz1 = wz0 + 1;
            const topY = t.isRiver ? Math.max(GAME_CONFIG.map.seaLevel - 0.18, t.height - 0.2) : t.height;

            const checker = ((x + z) & 1) === 0 ? 1.0 : 0.91;
            if (t.isRiver) {
              _color.setHex(0x2d586b).multiplyScalar(checker);
            } else if (t.surface === 'sand') {
              _color.setHex(season === '冬' ? 0xb8ad92 : 0xdcc07c).multiplyScalar(checker);
            } else {
              _color.copy(palette[t.biome]).multiplyScalar(checker);
            }

            pushQuad(
              wx0, topY, wz1,
              wx1, topY, wz1,
              wx1, topY, wz0,
              wx0, topY, wz0,
              0, 1, 0,
              _color.r, _color.g, _color.b
            );

            // 沼地オーバーレイクワッド（連続ドットテクスチャを1ドローコールで重ねる）
            if (t.biome === 'swamp' && !t.isRiver) {
              const sy = topY + 0.014;
              const u0 = x / size;
              const u1 = (x + 1) / size;
              const v0 = 1 - (z + 1) / size; // South (+Z)
              const v1 = 1 - z / size;       // North (-Z)
              sPos.push(
                wx0, sy, wz1, wx1, sy, wz1, wx1, sy, wz0,
                wx0, sy, wz1, wx1, sy, wz0, wx0, sy, wz0
              );
              for (let i = 0; i < 6; i++) sNorm.push(0, 1, 0);
              sUv.push(u0, v0, u1, v0, u1, v1, u0, v0, u1, v1, u0, v1);
            }

            if (t.isRiver) {
              const wy = topY + 0.14;
              wPos.push(
                wx0, wy, wz1, wx1, wy, wz1, wx1, wy, wz0,
                wx0, wy, wz1, wx1, wy, wz0, wx0, wy, wz0
              );
              for (let i = 0; i < 6; i++) wNorm.push(0, 1, 0);
              wUv.push(0, 0, 1, 0, 1, 1, 0, 0, 1, 1, 0, 1);
            } else if (t.biome === 'water') {
              const wy = GAME_CONFIG.map.seaLevel - 0.04;
              wPos.push(
                wx0, wy, wz1, wx1, wy, wz1, wx1, wy, wz0,
                wx0, wy, wz1, wx1, wy, wz0, wx0, wy, wz0
              );
              for (let i = 0; i < 6; i++) wNorm.push(0, 1, 0);
              wUv.push(0, 0, 1, 0, 1, 1, 0, 0, 1, 1, 0, 1);
            }

            const sideHex = t.surface === 'sand' ? 0x9a7e48 : GAME_CONFIG.biomes[t.biome].sideHex;
            _sideColor.setHex(sideHex);

            const nhS = getNeighborTop(x, z + 1);
            if (topY > nhS) {
              pushQuad(
                wx0, nhS, wz1, wx1, nhS, wz1, wx1, topY, wz1, wx0, topY, wz1,
                0, 0, 1,
                _sideColor.r * 0.92, _sideColor.g * 0.92, _sideColor.b * 0.92
              );
            }
            const nhN = getNeighborTop(x, z - 1);
            if (topY > nhN) {
              pushQuad(
                wx1, nhN, wz0, wx0, nhN, wz0, wx0, topY, wz0, wx1, topY, wz0,
                0, 0, -1,
                _sideColor.r * 0.68, _sideColor.g * 0.68, _sideColor.b * 0.68
              );
            }
            const nhE = getNeighborTop(x + 1, z);
            if (topY > nhE) {
              pushQuad(
                wx1, nhE, wz1, wx1, nhE, wz0, wx1, topY, wz0, wx1, topY, wz1,
                1, 0, 0,
                _sideColor.r * 0.80, _sideColor.g * 0.80, _sideColor.b * 0.80
              );
            }
            const nhW = getNeighborTop(x - 1, z);
            if (topY > nhW) {
              pushQuad(
                wx0, nhW, wz0, wx0, nhW, wz1, wx0, topY, wz1, wx0, topY, wz0,
                -1, 0, 0,
                _sideColor.r * 0.62, _sideColor.g * 0.62, _sideColor.b * 0.62
              );
            }
          }
        }

        if (pos.length > 0) {
          const cGeo = new THREE.BufferGeometry();
          cGeo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
          cGeo.setAttribute('normal', new THREE.Float32BufferAttribute(norm, 3));
          cGeo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
          cGeo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
          cGeo.computeBoundingSphere();
          const cMesh = new THREE.Mesh(cGeo, terrainMat);
          cMesh.receiveShadow = true;
          cMesh.castShadow = true;
          cMesh.frustumCulled = true;
          terrainChunkGroup.add(cMesh);
        }

        if (wPos.length > 0) {
          const cwGeo = new THREE.BufferGeometry();
          cwGeo.setAttribute('position', new THREE.Float32BufferAttribute(wPos, 3));
          cwGeo.setAttribute('normal', new THREE.Float32BufferAttribute(wNorm, 3));
          cwGeo.setAttribute('uv', new THREE.Float32BufferAttribute(wUv, 2));
          cwGeo.computeBoundingSphere();
          const cwMesh = new THREE.Mesh(cwGeo, waterMat);
          cwMesh.receiveShadow = true;
          cwMesh.renderOrder = 1;
          cwMesh.frustumCulled = true;
          waterChunkGroup.add(cwMesh);
        }
      }
    }

    // 沼地オーバーレイジオメトリ更新（1メッシュのみ）
    const sGeo = new THREE.BufferGeometry();
    if (sPos.length > 0) {
      sGeo.setAttribute('position', new THREE.Float32BufferAttribute(sPos, 3));
      sGeo.setAttribute('normal', new THREE.Float32BufferAttribute(sNorm, 3));
      sGeo.setAttribute('uv', new THREE.Float32BufferAttribute(sUv, 2));
      sGeo.computeBoundingSphere();
    }
    swampMesh.geometry.dispose();
    swampMesh.geometry = sGeo;
    swampMesh.visible = sPos.length > 0;

    // グリッド線（水域・橋建設時にも見えるよう全マス描画）
    const gPos: number[] = [];
    for (let z = 0; z < size; z++) {
      for (let x = 0; x < size; x++) {
        const t = map.tiles[z * size + x];
        const wx0 = x - half;
        const wx1 = wx0 + 1;
        const wz0 = z - half;
        const wz1 = wz0 + 1;
        const baseY = t.isRiver
          ? Math.max(GAME_CONFIG.map.seaLevel - 0.02, t.height - 0.04)
          : t.biome === 'water'
          ? GAME_CONFIG.map.seaLevel - 0.01
          : t.height;
        const gy = baseY + 0.035;
        gPos.push(wx0, gy, wz0, wx1, gy, wz0);
        gPos.push(wx0, gy, wz0, wx0, gy, wz1);
        if (z === size - 1) gPos.push(wx0, gy, wz1, wx1, gy, wz1);
        if (x === size - 1) gPos.push(wx1, gy, wz0, wx1, gy, wz1);
      }
    }
    const gGeo = new THREE.BufferGeometry();
    gGeo.setAttribute('position', new THREE.Float32BufferAttribute(gPos, 3));
    gridLines.geometry.dispose();
    gridLines.geometry = gGeo;

    rebuildDecor(season);
    rebuildRoads();
  };

  const borderBoxGeo = new THREE.BoxGeometry(1, 0.14, 0.24);

  const rebuildBorders = () => {
    while (borderGroup.children.length > 0) {
      const child = borderGroup.children[0] as THREE.Mesh;
      if (child.material instanceof THREE.Material) child.material.dispose();
      borderGroup.remove(child);
    }

    const segsByNation = new Map<number, Array<{ x0: number; z0: number; x1: number; z1: number; y: number }>>();

    const pushSeg = (nId: number, x0: number, z0: number, x1: number, z1: number, y: number) => {
      let arr = segsByNation.get(nId);
      if (!arr) {
        arr = [];
        segsByNation.set(nId, arr);
      }
      arr.push({ x0, z0, x1, z1, y });
    };

    for (let z = 0; z < size; z++) {
      for (let x = 0; x < size; x++) {
        const t = map.tiles[z * size + x];
        if (t.nationId < 0) continue;
        const nId = t.nationId;
        const wx = x - half;
        const wz = z - half;
        const seaY = GAME_CONFIG.map.seaLevel;
        const waterTop = t.isRiver ? Math.max(seaY, t.waterHeight || t.height + 0.12) : seaY;
        const y = (t.biome === 'water' || t.isRiver ? Math.max(t.height, waterTop) : t.height) + 0.08;

        if (z === 0 || map.tiles[(z - 1) * size + x].nationId !== nId) {
          pushSeg(nId, wx, wz, wx + 1, wz, y);
        }
        if (z === size - 1 || map.tiles[(z + 1) * size + x].nationId !== nId) {
          pushSeg(nId, wx, wz + 1, wx + 1, wz + 1, y);
        }
        if (x === 0 || map.tiles[z * size + (x - 1)].nationId !== nId) {
          pushSeg(nId, wx, wz, wx, wz + 1, y);
        }
        if (x === size - 1 || map.tiles[z * size + (x + 1)].nationId !== nId) {
          pushSeg(nId, wx + 1, wz, wx + 1, wz + 1, y);
        }
      }
    }

    segsByNation.forEach((segs, nId) => {
      const palette = GAME_CONFIG.nations.find((p) => p.id === nId) ?? GAME_CONFIG.nations[0];
      const mat = new THREE.MeshStandardMaterial({
        color: palette.borderHex,
        emissive: palette.borderHex,
        emissiveIntensity: palette.isPlayer ? 0.42 : 0.25,
        roughness: 0.4,
        polygonOffset: true,
        polygonOffsetFactor: -1,
        polygonOffsetUnits: -1,
      });
      const inst = new THREE.InstancedMesh(borderBoxGeo, mat, segs.length);
      for (let i = 0; i < segs.length; i++) {
        const s = segs[i];
        const mx = (s.x0 + s.x1) * 0.5;
        const mz = (s.z0 + s.z1) * 0.5;
        const isHoriz = Math.abs(s.z1 - s.z0) < 0.01;
        _dummy.position.set(mx, s.y, mz);
        _dummy.rotation.set(0, isHoriz ? 0 : Math.PI / 2, 0);
        _dummy.scale.set(1.06, 1, palette.isPlayer ? 1.25 : 1.0);
        _dummy.updateMatrix();
        inst.setMatrixAt(i, _dummy.matrix);
      }
      inst.instanceMatrix.needsUpdate = true;
      inst.computeBoundingSphere();
      inst.renderOrder = 3;
      borderGroup.add(inst);
    });
  };

  const clearDecorInRect = (originX: number, originZ: number, spanX: number, spanZ?: number) => {
    const sZ = spanZ ?? spanX;
    let changed = false;
    // ver.0.34：全decorItems線形走査を廃止し、タイル索引(treeTileLookup / rockTileLookup)の局所矩形のみ参照（最大2×2岩の余白込み）
    const minX = Math.max(0, originX - 2);
    const maxX = Math.min(size - 1, originX + spanX);
    const minZ = Math.max(0, originZ - 2);
    const maxZ = Math.min(size - 1, originZ + sZ);
    for (let z = minZ; z <= maxZ; z++) {
      const rowBase = z * size;
      for (let x = minX; x <= maxX; x++) {
        const key = rowBase + x;
        const trees = treeTileLookup.get(key);
        if (trees) {
          for (let i = 0; i < trees.length; i++) {
            const d = trees[i];
            if (d.removed) continue;
            if (d.tx < originX + spanX && d.tx + 1 > originX && d.tz < originZ + sZ && d.tz + 1 > originZ) {
              d.removed = true;
              d.removedAtHours = null;
              d.removedByLumberId = null;
              d.regrowAtHours = null;
              changed = true;
            }
          }
        }
        const rocks = rockTileLookup.get(key);
        if (rocks) {
          for (let i = 0; i < rocks.length; i++) {
            const d = rocks[i];
            if (d.removed) continue;
            const { fw, fd } = getRockFootprint(d);
            if (d.tx < originX + spanX && d.tx + fw > originX && d.tz < originZ + sZ && d.tz + fd > originZ) {
              d.removed = true;
              d.removedAtHours = null;
              d.removedByLumberId = null;
              d.regrowAtHours = null;
              changed = true;
            }
          }
        }
      }
    }
    if (changed) {
      rebuildDecor(lastSeason);
    }
  };

  const findNearestInLookup = (
    lookup: Map<number, SavedDecorState[]>,
    originX: number,
    originZ: number,
    rectSize: number,
    maxRadius: number,
    excludeIds?: Set<number>
  ): DecorInfo | null => {
    const cx = originX + rectSize * 0.5;
    const cz = originZ + rectSize * 0.5;
    const minX = Math.max(0, Math.floor(cx - maxRadius));
    const maxX = Math.min(size - 1, Math.ceil(cx + maxRadius));
    const minZ = Math.max(0, Math.floor(cz - maxRadius));
    const maxZ = Math.min(size - 1, Math.ceil(cz + maxRadius));
    const maxDistSq = maxRadius * maxRadius;

    let best: DecorInfo | null = null;
    let bestDistSq = Infinity;
    for (let z = minZ; z <= maxZ; z++) {
      for (let x = minX; x <= maxX; x++) {
        const list = lookup.get(z * size + x);
        if (!list) continue;
        for (const d of list) {
          if (d.removed) continue;
          if (excludeIds && excludeIds.has(d.id)) continue;
          const dx = d.tx + 0.5 + d.ox - cx;
          const dz = d.tz + 0.5 + d.oz - cz;
          const dSq = dx * dx + dz * dz;
          if (dSq <= maxDistSq && dSq < bestDistSq) {
            bestDistSq = dSq;
            const t = map.tiles[d.tz * size + d.tx];
            best = {
              id: d.id,
              kind: d.kind,
              wx: d.tx - half + 0.5 + d.ox,
              wz: d.tz - half + 0.5 + d.oz,
              tx: d.tx,
              tz: d.tz,
              y: t.height,
            };
          }
        }
      }
    }
    return best;
  };

  const countInLookup = (
    lookup: Map<number, SavedDecorState[]>,
    originX: number,
    originZ: number,
    rectSize: number,
    maxRadius: number
  ): number => {
    const cx = originX + rectSize * 0.5;
    const cz = originZ + rectSize * 0.5;
    const minX = Math.max(0, Math.floor(cx - maxRadius));
    const maxX = Math.min(size - 1, Math.ceil(cx + maxRadius));
    const minZ = Math.max(0, Math.floor(cz - maxRadius));
    const maxZ = Math.min(size - 1, Math.ceil(cz + maxRadius));
    const maxDistSq = maxRadius * maxRadius;
    const seen = new Set<number>();
    let count = 0;
    for (let z = minZ; z <= maxZ; z++) {
      for (let x = minX; x <= maxX; x++) {
        const list = lookup.get(z * size + x);
        if (!list) continue;
        for (const d of list) {
          if (d.removed || seen.has(d.id)) continue;
          const dx = d.tx + 0.5 + d.ox - cx;
          const dz = d.tz + 0.5 + d.oz - cz;
          if (dx * dx + dz * dz <= maxDistSq) {
            seen.add(d.id);
            count++;
          }
        }
      }
    }
    return count;
  };

  const findNearestTree = (
    originX: number,
    originZ: number,
    rectSize: number,
    maxRadius: number,
    excludeIds?: Set<number>
  ) => findNearestInLookup(treeTileLookup, originX, originZ, rectSize, maxRadius, excludeIds);

  const findNearestRock = (
    originX: number,
    originZ: number,
    rectSize: number,
    maxRadius: number,
    excludeIds?: Set<number>
  ) => findNearestInLookup(rockTileLookup, originX, originZ, rectSize, maxRadius, excludeIds);

  const hasInLookup = (
    lookup: Map<number, SavedDecorState[]>,
    originX: number,
    originZ: number,
    rectSize: number,
    maxRadius: number
  ): boolean => {
    const cx = originX + rectSize * 0.5;
    const cz = originZ + rectSize * 0.5;
    const minX = Math.max(0, Math.floor(cx - maxRadius));
    const maxX = Math.min(size - 1, Math.ceil(cx + maxRadius));
    const minZ = Math.max(0, Math.floor(cz - maxRadius));
    const maxZ = Math.min(size - 1, Math.ceil(cz + maxRadius));
    const maxDistSq = maxRadius * maxRadius;
    for (let z = minZ; z <= maxZ; z++) {
      for (let x = minX; x <= maxX; x++) {
        const list = lookup.get(z * size + x);
        if (!list) continue;
        for (const d of list) {
          if (d.removed) continue;
          const dx = d.tx + 0.5 + d.ox - cx;
          const dz = d.tz + 0.5 + d.oz - cz;
          if (dx * dx + dz * dz <= maxDistSq) return true;
        }
      }
    }
    return false;
  };

  const countTreesInRadius = (originX: number, originZ: number, rectSize: number, maxRadius: number) =>
    countInLookup(treeTileLookup, originX, originZ, rectSize, maxRadius);

  const countRocksInRadius = (originX: number, originZ: number, rectSize: number, maxRadius: number) =>
    countInLookup(rockTileLookup, originX, originZ, rectSize, maxRadius);

  const hasTreesInRadius = (originX: number, originZ: number, rectSize: number, maxRadius: number) =>
    hasInLookup(treeTileLookup, originX, originZ, rectSize, maxRadius);

  const hasRocksInRadius = (originX: number, originZ: number, rectSize: number, maxRadius: number) =>
    hasInLookup(rockTileLookup, originX, originZ, rectSize, maxRadius);

  const getDecorById = (id: number): DecorInfo | null => {
    const d = decorById.get(id);
    if (!d || d.removed) return null;
    const t = map.tiles[d.tz * size + d.tx];
    return {
      id: d.id,
      kind: d.kind,
      wx: d.tx - half + 0.5 + d.ox,
      wz: d.tz - half + 0.5 + d.oz,
      tx: d.tx,
      tz: d.tz,
      y: t.height,
    };
  };

  const toRockInfo = (d: SavedDecorState): RockInfo => {
    const origin: 'water' | 'mountain' = d.rockOrigin === 'water' ? 'water' : 'mountain';
    const rockType: 1 | 2 | 3 = d.rockType === 2 ? 2 : d.rockType === 3 ? 3 : 1;
    const spec = GAME_CONFIG.economy.rockTypes[rockType];
    const { fw, fd } = getRockFootprint(d);
    const maxAmount = d.maxAmount ?? Math.max(d.remainingAmount ?? spec.stone, spec.stone);
    const remainingAmount = Math.max(0, d.remainingAmount ?? maxAmount);
    const mineHours = d.mineHours ?? spec.mineHours;
    const t = map.tiles[d.tz * size + d.tx];
    return {
      id: d.id,
      origin,
      originLabel: origin === 'water' ? '水源性の岩' : '山性の岩',
      rockType,
      sizeLabel: rockType === 3 ? '2×2' : rockType === 2 ? '1×2' : '1×1',
      remainingAmount,
      maxAmount,
      mineHours,
      tx: d.tx,
      tz: d.tz,
      footprintW: fw,
      footprintD: fd,
      elevation: Number(t.height.toFixed(1)),
      wx: d.tx - half + 0.5 + d.ox,
      wz: d.tz - half + 0.5 + d.oz,
    };
  };

  const getRockInfoById = (id: number): RockInfo | null => {
    const d = decorById.get(id);
    if (!d || d.removed || d.kind !== 'rock') return null;
    return toRockInfo(d);
  };

  const findRockAtTile = (tx: number, tz: number): RockInfo | null => {
    if (tx < 0 || tz < 0 || tx >= size || tz >= size) return null;
    const list = rockTileLookup.get(tz * size + tx);
    if (!list) return null;
    const hit = list.find((d) => !d.removed && d.kind === 'rock');
    return hit ? toRockInfo(hit) : null;
  };

  const getRockMineHours = (id: number): number => {
    const d = decorById.get(id);
    if (!d || d.removed || d.kind !== 'rock') return GAME_CONFIG.economy.rockTypes[1].mineHours;
    const rType: 1 | 2 | 3 = d.rockType === 2 ? 2 : d.rockType === 3 ? 3 : 1;
    return d.mineHours ?? GAME_CONFIG.economy.rockTypes[rType].mineHours;
  };

  const getRockRemaining = (id: number): number => {
    const d = decorById.get(id);
    if (!d || d.removed || d.kind !== 'rock') return 0;
    const rType: 1 | 2 | 3 = d.rockType === 2 ? 2 : d.rockType === 3 ? 3 : 1;
    return d.remainingAmount ?? GAME_CONFIG.economy.rockTypes[rType].stone;
  };

  const spawnDailyRocks = (
    waterCount: number,
    mountainCount: number,
    waterCap: number,
    mountainCap: number,
    isTileBlocked?: (tx: number, tz: number) => boolean
  ): { waterSpawned: number; mountainSpawned: number } => {
    const dayRng = createRng((map.numericSeed ^ (rockSpawnTick++ * 2654435761)) >>> 0);
    const waterSpawned = spawnRockBatch('water', waterCount, waterCap, dayRng, isTileBlocked);
    const mountainSpawned = spawnRockBatch('mountain', mountainCount, mountainCap, dayRng, isTileBlocked);
    if (waterSpawned > 0 || mountainSpawned > 0) {
      rebuildDecor(lastSeason);
    }
    return { waterSpawned, mountainSpawned };
  };

  const mineRockById = (
    id: number,
    takeAmount: number,
    currentGameHours: number
  ): { taken: number; depleted: boolean } => {
    const d = decorById.get(id);
    if (!d || d.removed || d.kind !== 'rock') return { taken: 0, depleted: true };
    const rType: 1 | 2 | 3 = d.rockType === 2 ? 2 : d.rockType === 3 ? 3 : 1;
    const rem = d.remainingAmount ?? GAME_CONFIG.economy.rockTypes[rType].stone;
    const taken = Math.max(0, Math.min(rem, takeAmount));
    const nextRem = rem - taken;
    d.remainingAmount = nextRem;
    if (nextRem <= 0) {
      d.removed = true;
      d.removedAtHours = currentGameHours;
      // 指示書17：掘り終えた岩は消滅し、再生しない
      d.regrowAtHours = null;
      rebuildDecor(lastSeason);
      return { taken, depleted: true };
    }
    return { taken, depleted: false };
  };

  let nextRegrowAtHours = Infinity;

  const removeTreeById = (id: number, lumberId: string | null = null, removedAtHours = 0): boolean => {
    const d = decorById.get(id);
    if (!d || d.removed || (d.kind !== 'pine' && d.kind !== 'bamboo')) return false;
    d.removed = true;
    d.removedByLumberId = lumberId;
    d.removedAtHours = removedAtHours;
    // 仕様書11：切った木は14日後に再生
    d.regrowAtHours = removedAtHours + GAME_CONFIG.economy.treeRegrowthHours;
    if (d.regrowAtHours < nextRegrowAtHours) {
      nextRegrowAtHours = d.regrowAtHours;
    }
    rebuildDecor(lastSeason);
    return true;
  };

  const regrowOneTreeForLumber = (lumberId: string): boolean => {
    let oldest: SavedDecorState | null = null;
    for (const d of decorItems) {
      if (d.removed && d.removedByLumberId === lumberId && (d.kind === 'pine' || d.kind === 'bamboo')) {
        const t = map.tiles[d.tz * size + d.tx];
        if (t.buildingId !== null) continue;
        if (!oldest || (d.removedAtHours ?? 0) < (oldest.removedAtHours ?? 0)) {
          oldest = d;
        }
      }
    }
    if (!oldest) return false;
    oldest.removed = false;
    oldest.removedAtHours = null;
    oldest.removedByLumberId = null;
    oldest.regrowAtHours = null;
    rebuildDecor(lastSeason);
    return true;
  };

  const regrowExpiredDecor = (currentGameHours: number): boolean => {
    if (currentGameHours < nextRegrowAtHours) return false;
    let changed = false;
    let nextDue = Infinity;
    for (const d of decorItems) {
      if (d.kind === 'rock') continue; // 指示書17：岩の再生は廃止
      if (!d.removed || d.regrowAtHours === null || d.regrowAtHours === undefined) continue;
      if (currentGameHours < d.regrowAtHours) {
        if (d.regrowAtHours < nextDue) nextDue = d.regrowAtHours;
        continue;
      }
      const t = map.tiles[d.tz * size + d.tx];
      if (t.buildingId !== null) {
        d.regrowAtHours = currentGameHours + 24;
        if (d.regrowAtHours < nextDue) nextDue = d.regrowAtHours;
        continue;
      }
      d.removed = false;
      d.removedAtHours = null;
      d.removedByLumberId = null;
      d.regrowAtHours = null;
      changed = true;
    }
    nextRegrowAtHours = nextDue;
    if (changed) {
      rebuildDecor(lastSeason);
    }
    return changed;
  };

  const getTreeObstaclesNear = (
    wx: number,
    wz: number,
    radius: number
  ): Array<{ id: number; wx: number; wz: number }> => {
    const cx = Math.floor(wx + half);
    const cz = Math.floor(wz + half);
    const r = Math.ceil(radius);
    const out: Array<{ id: number; wx: number; wz: number }> = [];
    for (let z = cz - r; z <= cz + r; z++) {
      for (let x = cx - r; x <= cx + r; x++) {
        if (x < 0 || z < 0 || x >= size || z >= size) continue;
        const key = z * size + x;
        const lists = [treeTileLookup.get(key), rockTileLookup.get(key)];
        for (const list of lists) {
          if (!list) continue;
          for (const d of list) {
            if (d.removed) continue;
            const twx = d.tx - half + 0.5 + d.ox;
            const twz = d.tz - half + 0.5 + d.oz;
            if (Math.hypot(twx - wx, twz - wz) <= radius) {
              out.push({ id: d.id, wx: twx, wz: twz });
            }
          }
        }
      }
    }
    return out;
  };

  const getDecorStateSnapshot = (): SavedDecorState[] =>
    decorItems.map((d) => ({ ...d }));

  const restoreDecorState = (saved: SavedDecorState[]) => {
    decorItems = [];
    clearLookups();
    let maxId = 0;
    for (const d of saved) {
      if (d.id > maxId) maxId = d.id;
      registerDecor({ ...d });
    }
    nextDecorId = maxId + 1;
    let nextDue = Infinity;
    for (const d of decorItems) {
      if (d.removed && d.kind !== 'rock' && d.regrowAtHours !== null && d.regrowAtHours !== undefined) {
        if (d.regrowAtHours < nextDue) nextDue = d.regrowAtHours;
      }
    }
    nextRegrowAtHours = nextDue;
    rebuildDecor(lastSeason);
  };

  const setGridVisible = (visible: boolean) => {
    gridLines.visible = visible;
  };

  const setTreesVisible = (visible: boolean) => {
    treeGroup.visible = visible;
  };

  const setTerrainVisible = (visible: boolean) => {
    terrainChunkGroup.visible = visible;
    swampMesh.visible = visible && (swampMesh.geometry.getAttribute('position')?.count ?? 0) > 0;
    roadGroup.visible = visible;
  };

  const setWaterFxVisible = (visible: boolean) => {
    waterFxEnabled = visible;
    waterChunkGroup.visible = visible;
    horizonWater.visible = visible;
  };

  const removeDecorAtTile = (tx: number, tz: number): boolean => {
    let changed = false;
    for (const d of decorItems) {
      if (d.removed) continue;
      const { fw, fd } = d.kind === 'rock' ? getRockFootprint(d) : { fw: 1, fd: 1 };
      if (tx >= d.tx && tx < d.tx + fw && tz >= d.tz && tz < d.tz + fd) {
        d.removed = true;
        d.removedAtHours = null;
        d.removedByLumberId = null;
        d.regrowAtHours = null;
        changed = true;
      }
    }
    if (changed) rebuildDecor(lastSeason);
    return changed;
  };

  const setAtmosphereTint = (skyColor: THREE.Color, weight: number) => {
    terrainMat.emissive.copy(skyColor);
    terrainMat.emissiveIntensity = weight * 0.28;
    swampMat.emissive.copy(skyColor);
    swampMat.emissiveIntensity = weight * 0.24;
    roadMat.emissive.copy(skyColor);
    roadMat.emissiveIntensity = weight * 0.22;
    waterMat.emissive.copy(skyColor);
    waterMat.emissiveIntensity = weight * 0.36;
    horizonWaterMat.emissive.copy(skyColor);
    horizonWaterMat.emissiveIntensity = weight * 0.34;

    trunkMat.emissive.copy(skyColor);
    trunkMat.emissiveIntensity = weight * 0.28;
    pineLeafMat.emissive.copy(skyColor);
    pineLeafMat.emissiveIntensity = weight * 0.28;
    bambooMat.emissive.copy(skyColor);
    bambooMat.emissiveIntensity = weight * 0.28;
    rockMat.emissive.copy(skyColor);
    rockMat.emissiveIntensity = weight * 0.28;
    reedMat.emissive.copy(skyColor);
    reedMat.emissiveIntensity = weight * 0.28;
  };

  const animateWater = (timeSec: number) => {
    if (!waterFxEnabled) return;
    // 仕様書11：タイトル画面等で生きている水面に見えるよう微細な波の揺らぎを加える
    waterChunkGroup.position.y = Math.sin(timeSec * 1.15) * 0.025;
    horizonWater.position.y = GAME_CONFIG.map.seaLevel - 0.12 + Math.sin(timeSec * 0.9 + 0.7) * 0.02;
    waterMat.opacity = 0.76 + Math.sin(timeSec * 1.4) * 0.04;
  };

  rebuildTerrain(initialSeason);

  return {
    root,
    terrainMesh,
    waterMesh,
    decorGroup,
    roadGroup,
    borderGroup,
    gridLines,
    rebuildTerrain,
    terrainChunkGroup,
    waterChunkGroup,
    rebuildRoads,
    rebuildBorders,
    clearDecorInRect,
    findNearestTree,
    findNearestRock,
    countTreesInRadius,
    countRocksInRadius,
    hasTreesInRadius,
    hasRocksInRadius,
    getDecorById,
    getRockInfoById,
    findRockAtTile,
    getRockMineHours,
    getRockRemaining,
    spawnDailyRocks,
    mineRockById,
    removeTreeById,
    regrowOneTreeForLumber,
    regrowExpiredDecor,
    getTreeObstaclesNear,
    getDecorStateSnapshot,
    restoreDecorState,
    setGridVisible,
    setTreesVisible,
    setTerrainVisible,
    setWaterFxVisible,
    removeDecorAtTile,
    animateWater,
    setAtmosphereTint,
    dispose: () => {
      terrainChunkGroup.children.forEach((c) => {
        (c as THREE.Mesh).geometry.dispose();
      });
      waterChunkGroup.children.forEach((c) => {
        (c as THREE.Mesh).geometry.dispose();
      });
      terrainMesh.geometry.dispose();
      terrainMat.dispose();
      swampMesh.geometry.dispose();
      swampMat.dispose();
      swampTex.dispose();
      roadMesh.geometry.dispose();
      roadMat.dispose();
      waterMesh.geometry.dispose();
      waterMat.dispose();
      horizonWaterGeo.dispose();
      horizonWaterMat.dispose();
      gridLines.geometry.dispose();
      gridMat.dispose();
      groundTex.dispose();
      pineTrunkGeo.dispose();
      pineLeaf1Geo.dispose();
      pineLeaf2Geo.dispose();
      bambooGeo.dispose();
      bambooTopGeo.dispose();
      rock1Geo.dispose();
      rock2Geo.dispose();
      rock3Geo.dispose();
      reedGeo.dispose();
      trunkMat.dispose();
      pineLeafMat.dispose();
      bambooMat.dispose();
      rockMat.dispose();
      reedMat.dispose();
      borderBoxGeo.dispose();
      borderGroup.children.forEach((c) => {
        const mesh = c as THREE.Mesh;
        if (mesh.material instanceof THREE.Material) mesh.material.dispose();
      });
    },
  };
}

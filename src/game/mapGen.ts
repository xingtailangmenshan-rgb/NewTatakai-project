import { GAME_CONFIG, type BiomeType, type SurfaceType } from './config';
import { createRng, hashSeedString } from './noise';
import type { MapData, NationState, TileData } from './types';

function snapHalf(v: number): number {
  return Math.round(v * 2) / 2;
}

export function getTileIndex(x: number, z: number, size: number = GAME_CONFIG.map.size): number {
  return z * size + x;
}

export function inBounds(x: number, z: number, size: number = GAME_CONFIG.map.size): boolean {
  return x >= 0 && z >= 0 && x < size && z < size;
}

// =====================================================================
// 提供アルゴリズム互換のハッシュ・パーリンノイズ群 (0..1)
// =====================================================================
function hash2D(x: number, z: number, seed: number): number {
  let n = Math.imul(x | 0, 374761393) + Math.imul(z | 0, 668265263) + Math.imul(seed | 0, 1442695041);
  n = (n ^ (n >>> 13)) >>> 0;
  n = Math.imul(n, 1274126177) >>> 0;
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
}

function fade(t: number): number {
  return t * t * t * (t * (t * 6 - 15) + 10);
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function grad2D(ix: number, iz: number, dx: number, dz: number, seed: number): number {
  const angle = hash2D(ix, iz, seed) * Math.PI * 2;
  return Math.cos(angle) * dx + Math.sin(angle) * dz;
}

/** 0..1 を返すスケール付き 2D Perlin ノイズ */
function perlin2D(x: number, z: number, scale: number, seed: number): number {
  const sx = x / scale;
  const sz = z / scale;
  const x0 = Math.floor(sx);
  const z0 = Math.floor(sz);
  const fx = sx - x0;
  const fz = sz - z0;
  const u = fade(fx);
  const v = fade(fz);

  const n00 = grad2D(x0, z0, fx, fz, seed);
  const n10 = grad2D(x0 + 1, z0, fx - 1, fz, seed);
  const n01 = grad2D(x0, z0 + 1, fx, fz - 1, seed);
  const n11 = grad2D(x0 + 1, z0 + 1, fx - 1, fz - 1, seed);

  const nx0 = lerp(n00, n10, u);
  const nx1 = lerp(n01, n11, u);
  const val = lerp(nx0, nx1, v) * 0.5 + 0.5;
  return Math.min(1, Math.max(0, val));
}

/** 穏やかな起伏を生む多オクターブ fBM */
function perlinFbm(x: number, z: number, seed: number, coordScale: number): number {
  const sx = x * coordScale;
  const sz = z * coordScale;
  const n1 = perlin2D(sx, sz, 118, seed + 17) * 0.64;
  const n2 = perlin2D(sx, sz, 56, seed + 43) * 0.24;
  const n3 = perlin2D(sx, sz, 26, seed + 79) * 0.09;
  const n4 = perlin2D(sx, sz, 12, seed + 109) * 0.03;
  return n1 + n2 + n3 + n4;
}

/** 特定の5×5敷地が首都を置ける完全平地（標高差0）か判定 */
export function isValidCapitalOrigin(
  tiles: TileData[],
  size: number,
  originX: number,
  originZ: number,
  capitalSize = GAME_CONFIG.buildings.capital.size
): boolean {
  if (originX < 2 || originZ < 2 || originX + capitalSize > size - 2 || originZ + capitalSize > size - 2) {
    return false;
  }
  let minH = Infinity;
  let maxH = -Infinity;
  for (let dz = 0; dz < capitalSize; dz++) {
    for (let dx = 0; dx < capitalSize; dx++) {
      const t = tiles[getTileIndex(originX + dx, originZ + dz, size)];
      if (t.biome === 'water' || t.biome === 'swamp' || t.isRiver) {
        return false;
      }
      if (t.height < minH) minH = t.height;
      if (t.height > maxH) maxH = t.height;
    }
  }
  return maxH - minH <= GAME_CONFIG.map.maxSlopeForCapital + 1e-6;
}

/** 隣との高低差0.5以内で陸または橋で到達可能か判定（川は橋で渡れるためマップ生成時は連結扱い） */
export function isTileWalkableForRoute(t: TileData): boolean {
  if (t.isRiver) return true;
  return t.biome !== 'water';
}

/** 2点間が陸路でつながるか（BFSで到達可能領域IDを割り当て） */
export function computeLandComponents(tiles: TileData[], size: number): Int32Array {
  const comp = new Int32Array(size * size).fill(-1);
  const queue = new Int32Array(size * size);
  let currentComp = 0;
  const maxStep = GAME_CONFIG.map.maxStepForLandRoute + 1e-6;

  const dirs = [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
  ];

  for (let z = 0; z < size; z++) {
    for (let x = 0; x < size; x++) {
      const startIdx = z * size + x;
      if (comp[startIdx] !== -1) continue;
      if (!isTileWalkableForRoute(tiles[startIdx])) continue;

      comp[startIdx] = currentComp;
      let head = 0;
      let tail = 0;
      queue[tail++] = startIdx;

      while (head < tail) {
        const idx = queue[head++];
        const cx = idx % size;
        const cz = (idx / size) | 0;
        const ch = tiles[idx].height;

        for (let d = 0; d < 4; d++) {
          const nx = cx + dirs[d][0];
          const nz = cz + dirs[d][1];
          if (!inBounds(nx, nz, size)) continue;
          const nIdx = nz * size + nx;
          if (comp[nIdx] !== -1) continue;
          const nt = tiles[nIdx];
          if (!isTileWalkableForRoute(nt)) continue;
          const allowedStep = tiles[idx].isRiver || nt.isRiver ? 1.0 + 1e-6 : maxStep;
          if (Math.abs(nt.height - ch) <= allowedStep) {
            comp[nIdx] = currentComp;
            queue[tail++] = nIdx;
          }
        }
      }
      currentComp++;
    }
  }
  return comp;
}

function collectCapitalCandidatesInComponent(
  tiles: TileData[],
  size: number,
  comp: Int32Array,
  targetComp: number
): Array<{ x: number; z: number; cx: number; cz: number }> {
  const result: Array<{ x: number; z: number; cx: number; cz: number }> = [];
  const capSize = GAME_CONFIG.buildings.capital.size;
  const half = Math.floor(capSize / 2);
  for (let z = 3; z <= size - capSize - 3; z += 2) {
    for (let x = 3; x <= size - capSize - 3; x += 2) {
      const centerIdx = (z + half) * size + (x + half);
      if (comp[centerIdx] !== targetComp) continue;
      if (isValidCapitalOrigin(tiles, size, x, z, capSize)) {
        result.push({ x, z, cx: x + half, cz: z + half });
      }
    }
  }
  return result;
}

function greedySelectSpaced(
  candidates: Array<{ x: number; z: number; cx: number; cz: number }>,
  fixedCenters: Array<{ cx: number; cz: number }>,
  needed: number,
  minDist: number,
  rng: () => number
): Array<{ x: number; z: number; cx: number; cz: number }> | null {
  const picked: Array<{ x: number; z: number; cx: number; cz: number }> = [];
  const minDistSq = minDist * minDist;

  const pool = candidates.slice();
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = pool[i];
    pool[i] = pool[j];
    pool[j] = tmp;
  }

  const okDist = (c: { cx: number; cz: number }) => {
    for (const f of fixedCenters) {
      const dx = c.cx - f.cx;
      const dz = c.cz - f.cz;
      if (dx * dx + dz * dz < minDistSq) return false;
    }
    for (const p of picked) {
      const dx = c.cx - p.cx;
      const dz = c.cz - p.cz;
      if (dx * dx + dz * dz < minDistSq) return false;
    }
    return true;
  };

  for (const c of pool) {
    if (okDist(c)) {
      picked.push(c);
      if (picked.length === needed) return picked;
    }
  }
  return null;
}

function findMainConnectedComponent(comp: Int32Array): number {
  const counts = new Map<number, number>();
  let best = -1;
  let bestCount = 0;
  for (let i = 0; i < comp.length; i++) {
    const c = comp[i];
    if (c < 0) continue;
    const n = (counts.get(c) ?? 0) + 1;
    counts.set(c, n);
    if (n > bestCount) {
      bestCount = n;
      best = c;
    }
  }
  return best;
}

/**
 * 提供された地形生成アルゴリズムを100×100・0.5刻み・和中華国づくりゲーム仕様へ適応移植
 */
function generateSingleAttempt(seedStr: string, seed: number): MapData | null {
  const cfg = GAME_CONFIG.map;
  const MAP_SIZE = cfg.size;
  const total = MAP_SIZE * MAP_SIZE;
  const coordScale = cfg.sourceSize / MAP_SIZE; // 500 / 100 = 5.0
  // 丘陵感を抑えて緩やかな地形・広い平地をつくるための地形用スケール
  const terrainScale = coordScale * 0.46;
  const MAX_ELEVATION = cfg.maxHeight;
  const SEA_LEVEL = cfg.seaLevel;

  const height = new Float32Array(total);
  const waterHeight = new Float32Array(total);
  const riverFlow = new Float32Array(total);
  const slope = new Float32Array(total);
  const rawField = new Float32Array(total);
  const moistField = new Float32Array(total);
  const plainsField = new Float32Array(total);

  // =====================================================================
  // STEP 1: ベース地形生成（仕様書15 第4部：6つの配置パターン＋山脈/盆地/高原＋峠）
  // =====================================================================
  const ang1 = hash2D(3, 7, seed) * Math.PI;
  const ang2 = ang1 + 0.85 + hash2D(11, 17, seed) * 0.65;
  const c1 = Math.cos(ang1);
  const s1 = Math.sin(ang1);
  const c2 = Math.cos(ang2);
  const s2 = Math.sin(ang2);

  // シードから6種類の大陸配置型を決定
  const archetypeIndex = Math.floor(hash2D(29, 43, seed) * 6) % 6;
  // 0: 中央大陸・周囲海 / 1: 中央内海・周囲陸 / 2: 2大陸＋地峡 / 3: 半島・湾多め / 4: ほぼ陸＋大きな湖 / 5: 複数方向に海
  const orientAngle = hash2D(53, 67, seed) * Math.PI * 2;
  const oCos = Math.cos(orientAngle);
  const oSin = Math.sin(orientAngle);
  const scaleVar = 0.86 + hash2D(83, 97, seed) * 0.28;

  // 湖パターン用の大きな湖座標
  const lakeCount = 2 + Math.floor(hash2D(101, 107, seed) * 3);
  const lakes: Array<{ x: number; z: number; rx: number; rz: number }> = [];
  for (let li = 0; li < lakeCount; li++) {
    lakes.push({
      x: (hash2D(113 + li * 7, 127, seed) - 0.5) * 1.15,
      z: (hash2D(131 + li * 7, 139, seed) - 0.5) * 1.15,
      rx: 0.16 + hash2D(149 + li * 5, 151, seed) * 0.14,
      rz: 0.14 + hash2D(157 + li * 5, 163, seed) * 0.14,
    });
  }

  // 複数方向の海用の角度（2〜3方向）
  const multiSeaAngles: number[] = [];
  const multiSeaCount = 2 + (hash2D(173, 179, seed) > 0.5 ? 1 : 0);
  for (let si = 0; si < multiSeaCount; si++) {
    multiSeaAngles.push(orientAngle + (si * Math.PI * 2) / multiSeaCount + (hash2D(181 + si, 191, seed) - 0.5) * 0.55);
  }

  // 盆地・高原の中心座標
  const basinX = (hash2D(211, 223, seed) - 0.5) * 0.7;
  const basinZ = (hash2D(227, 229, seed) - 0.5) * 0.7;
  const plateauX = (hash2D(233, 239, seed) - 0.5) * 0.85;
  const plateauZ = (hash2D(241, 251, seed) - 0.5) * 0.85;

  // 山脈を通る峠（必ず人が通れる谷筋）を2本定義
  const passAng1 = hash2D(263, 269, seed) * Math.PI;
  const passAng2 = passAng1 + Math.PI * 0.42 + (hash2D(271, 277, seed) - 0.5) * 0.35;
  const passCos1 = Math.cos(passAng1);
  const passSin1 = Math.sin(passAng1);
  const passCos2 = Math.cos(passAng2);
  const passSin2 = Math.sin(passAng2);
  const passOff1 = (hash2D(281, 283, seed) - 0.5) * 0.4;
  const passOff2 = (hash2D(293, 307, seed) - 0.5) * 0.4;

  // 盆地・内海などの高さを保持する配列
  const mountainBoostField = new Float32Array(total);
  const passCarveField = new Float32Array(total);

  let maxRaw = -Infinity;
  let minRaw = Infinity;

  for (let z = 0; z < MAP_SIZE; z++) {
    for (let x = 0; x < MAP_SIZE; x++) {
      const idx = z * MAP_SIZE + x;
      const sx = x * coordScale;
      const sz = z * coordScale;
      const tsx = x * terrainScale;
      const tsz = z * terrainScale;

      const e = perlinFbm(x, z, seed, terrainScale);
      const warpX = tsx + (perlin2D(tsx + 40, tsz + 15, 96, seed + 131) - 0.5) * 34;
      const warpZ = tsz + (perlin2D(tsx + 190, tsz + 75, 96, seed + 173) - 0.5) * 34;

      const u1 = warpX * c1 - warpZ * s1;
      const v1 = warpX * s1 + warpZ * c1;
      const ridge1 = 1.0 - Math.abs(perlin2D(u1 * 0.8 + 120, v1 * 1.48 + 120, 76, seed + 201) * 2.0 - 1.0);

      const u2 = warpX * c2 - warpZ * s2;
      const v2 = warpX * s2 + warpZ * c2;
      const ridge2 = 1.0 - Math.abs(perlin2D(u2 * 1.0 + 40, v2 * 1.45 + 200, 46, seed + 257) * 2.0 - 1.0);

      const detailRidge =
        1.0 - Math.abs(perlin2D(warpX * 1.35 + 80, warpZ * 1.35 + 160, 26, seed + 293) * 2.0 - 1.0);

      // 正規化座標 & 回転座標（海岸線ゆらぎつき）
      const nx = (x - MAP_SIZE * 0.5) / (MAP_SIZE * 0.5);
      const nz = (z - MAP_SIZE * 0.5) / (MAP_SIZE * 0.5);
      const coastWarp = (perlin2D(tsx + 90, tsz + 240, 66, seed + 443) - 0.5) * 0.34;
      const rnx = (nx * oCos - nz * oSin) * scaleVar + coastWarp * 0.45;
      const rnz = (nx * oSin + nz * oCos) * scaleVar + coastWarp * 0.35;
      const edgeDist = Math.hypot(nx, nz);

      // 6種の大陸型シェイピング（低いほど海、高いほど陸）
      let shapeBias = 0;
      if (archetypeIndex === 0) {
        // 中央に大陸があり、周りが海
        shapeBias = 0.24 - Math.pow(Math.max(0, edgeDist + coastWarp * 0.35 - 0.52), 1.4) * 1.05;
      } else if (archetypeIndex === 1) {
        // 中央に内海があり、周りが陸
        const centerDist = Math.hypot(rnx * 1.08, rnz * 0.94);
        const outerLand = 0.22 - Math.max(0, edgeDist - 0.92) * 0.42;
        const innerSea = Math.max(0, 0.46 - centerDist) * 1.15;
        shapeBias = outerLand - innerSea;
      } else if (archetypeIndex === 2) {
        // 2つの大陸が、陸の細い道（地峡）でつながる
        const cLeft = Math.hypot(rnx + 0.55, rnz * 0.9);
        const cRight = Math.hypot(rnx - 0.55, rnz * 0.9);
        const isthmusDist = Math.abs(rnz + Math.sin(rnx * 3.1) * 0.14);
        const isthmus = Math.abs(rnx) < 0.62 ? Math.max(0, 0.24 - isthmusDist) * 1.45 : 0;
        const twin = Math.max(0.28 - Math.max(0, cLeft - 0.34) * 0.95, 0.28 - Math.max(0, cRight - 0.34) * 0.95);
        shapeBias = Math.max(twin, isthmus - 0.04) - Math.max(0, edgeDist - 0.94) * 0.45;
      } else if (archetypeIndex === 3) {
        // 半島や湾が多い
        const theta = Math.atan2(rnz, rnx);
        const lobes = Math.sin(theta * 3 + seed * 0.01) * 0.15 + Math.cos(theta * 5 - coastWarp * 4) * 0.11;
        const bayNoise = (perlin2D(tsx + 310, tsz + 55, 42, seed + 521) - 0.5) * 0.34;
        shapeBias = 0.18 + lobes + bayNoise - Math.max(0, edgeDist - 0.68) * 0.85;
      } else if (archetypeIndex === 4) {
        // ほぼ陸で、大きな湖が点在する
        shapeBias = 0.24 - Math.max(0, edgeDist - 0.98) * 0.55;
        for (const lk of lakes) {
          const ld = Math.hypot((nx - lk.x + coastWarp * 0.2) / lk.rx, (nz - lk.z + coastWarp * 0.15) / lk.rz);
          if (ld < 1.15) {
            shapeBias -= (1.15 - ld) * 0.62;
          }
        }
      } else {
        // 複数の方向に海がある
        let drop = 0;
        for (const sa of multiSeaAngles) {
          const proj = nx * Math.cos(sa) + nz * Math.sin(sa) + coastWarp * 0.25;
          drop += Math.max(0, proj - 0.30) * 0.52;
        }
        shapeBias = 0.22 - drop - Math.max(0, edgeDist - 0.88) * 0.35;
      }

      // 仕様書15 第4部：山の面積を約3倍にし、山脈・盆地・高原を生成
      const peakCluster = Math.max(
        0,
        perlin2D(tsx * 1.25 + 150, tsz * 1.25 + 80, 56, seed + 613) - 0.36
      );
      const ridgeChain = Math.pow(ridge1, 1.55) * 0.42 + Math.pow(ridge2, 1.75) * 0.26;
      // 盆地（周囲を山が囲み、中央が低い）
      const basinDist = Math.hypot(nx - basinX, nz - basinZ);
      const basinRim = Math.max(0, 1 - Math.abs(basinDist - 0.30) / 0.15) * 0.26;
      const basinBowl = basinDist < 0.21 ? (0.21 - basinDist) * 0.72 : 0;
      // 高原（平らな台地状に持ち上げる）
      const plateauDist = Math.hypot((nx - plateauX) * 1.15, (nz - plateauZ) * 0.9);
      const plateauLift = plateauDist < 0.26 ? 0.20 * Math.min(1, (0.26 - plateauDist) / 0.08) : 0;

      const mBoost =
        Math.pow(peakCluster / 0.64, 1.2) * 0.38 +
        ridgeChain * 0.42 +
        basinRim +
        plateauLift -
        basinBowl;
      mountainBoostField[idx] = mBoost;

      // 人が通れる峠・谷の切り通し（山脈を必ず横断できる）
      const dPass1 = Math.abs((nx - passOff1) * passSin1 - nz * passCos1 + Math.sin((nx * passCos1 + nz * passSin1) * 4.5) * 0.08);
      const dPass2 = Math.abs((nx - passOff2) * passSin2 - nz * passCos2 + Math.cos((nx * passCos2 + nz * passSin2) * 4.2) * 0.08);
      const p1 = dPass1 < 0.095 ? (0.095 - dPass1) / 0.095 : 0;
      const p2 = dPass2 < 0.09 ? (0.09 - dPass2) / 0.09 : 0;
      const passNoise = perlin2D(tsx + 260, tsz + 170, 72, seed + 307);
      const passCut = Math.max(p1, p2) * 0.38 + Math.max(0, 0.42 - passNoise) * 0.10;
      passCarveField[idx] = Math.max(p1, p2);

      const rVal =
        e * 0.46 +
        shapeBias +
        Math.pow(detailRidge, 2.2) * 0.05 +
        mBoost * 0.36 -
        passCut * 0.35;

      rawField[idx] = rVal;
      if (rVal > maxRaw) maxRaw = rVal;
      if (rVal < minRaw) minRaw = rVal;

      moistField[idx] =
        perlin2D(sx + 310, sz + 90, 108, seed + 311) * 0.60 +
        perlin2D(sx + 60, sz + 140, 44, seed + 359) * 0.28 +
        perlin2D(sx + 180, sz + 220, 18, seed + 409) * 0.12;

      plainsField[idx] =
        perlin2D(sx + 90, sz + 280, 104, seed + 503) * 0.70 +
        perlin2D(sx + 210, sz + 60, 34, seed + 547) * 0.30;
    }
  }

  // 海水面クォンタイル閾値調整（パターンごとに海の割合を自然に変化）
  const rawSpan = Math.max(0.001, maxRaw - minRaw);
  const hist = new Uint32Array(256);
  for (let i = 0; i < total; i++) {
    const bin = Math.min(255, Math.max(0, Math.floor(((rawField[i] - minRaw) / rawSpan) * 255)));
    hist[bin]++;
  }
  const archetypeSeaRatio =
    archetypeIndex === 4
      ? 0.12
      : archetypeIndex === 0
        ? 0.28
        : archetypeIndex === 2
          ? 0.29
          : archetypeIndex === 3
            ? 0.26
            : cfg.seaRatioBase;
  const targetSeaRatio = archetypeSeaRatio + hash2D(71, 103, seed) * 0.05;
  const targetSeaCount = Math.floor(total * targetSeaRatio);
  let acc = 0;
  let seaBin = 72;
  for (let b = 0; b < 256; b++) {
    acc += hist[b];
    if (acc >= targetSeaCount) {
      seaBin = b;
      break;
    }
  }
  const seaNorm = Math.max(0.10, Math.min(0.62, (seaBin + 0.5) / 256));

  // 山の面積を約3倍に拡充（中腹は建築・通行しやすい緩やかな高さ、山頂は急峻な雪山、峠は低い谷）
  for (let z = 0; z < MAP_SIZE; z++) {
    for (let x = 0; x < MAP_SIZE; x++) {
      const i = z * MAP_SIZE + x;
      const tsx = x * terrainScale;
      const tsz = z * terrainScale;
      const n = Math.min(1, Math.max(0, (rawField[i] - minRaw) / rawSpan));
      if (n <= seaNorm) {
        height[i] = 0.0;
        waterHeight[i] = SEA_LEVEL;
      } else {
        const lt = (n - seaNorm) / Math.max(0.001, 1.0 - seaNorm);
        const passFactor = passCarveField[i];
        const boostedLt = Math.min(1, Math.max(0, lt + mountainBoostField[i] * 0.28 - passFactor * 0.42));
        if (boostedLt < 0.20) {
          height[i] = 0.5;
        } else if (boostedLt < 0.34) {
          height[i] = 1.0;
        } else if (boostedLt < 0.44) {
          height[i] = 1.5;
        } else if (boostedLt < 0.52) {
          height[i] = 2.0;
        } else if (boostedLt < 0.60) {
          height[i] = 3.0;
        } else if (boostedLt < 0.67) {
          height[i] = 4.5; // 山岳の裾・高原
        } else {
          const mt = (boostedLt - 0.67) / 0.33;
          const curve = mt < 0.55 ? Math.pow(mt / 0.55, 1.15) * 0.48 : 0.48 + Math.pow((mt - 0.55) / 0.45, 1.65) * 0.52;
          let h = 4.5 + curve * (MAX_ELEVATION - 4.5);
          if (h > 5.0) {
            const altT = Math.min(1.0, (h - 5.0) / Math.max(1.0, MAX_ELEVATION - 5.0));
            const gentleCrag = perlin2D(tsx, tsz, 24, seed + 701) * 2.0 - 1.0;
            h = Math.max(4.5, Math.min(MAX_ELEVATION, h + gentleCrag * 0.55 * altT));
          }
          height[i] = snapHalf(h);
        }
        waterHeight[i] = 0.0;
      }
    }
  }

  // =====================================================================
  // STEP 2: 河川ネットワークの自動掘削（源流探索・谷筋追跡・浅瀬形成）
  // =====================================================================
  const riverNoiseSeedA = seed + 4153;
  const riverNoiseSeedB = seed + 7919;
  const sampleRiverRidge = (px: number, pz: number) => {
    const spx = px * coordScale;
    const spz = pz * coordScale;
    const low = perlin2D(spx, spz, 92, riverNoiseSeedA);
    const mid = perlin2D(spx, spz, 36, riverNoiseSeedB);
    const hi = perlin2D(spx, spz, 15, riverNoiseSeedA + 97);
    const combined = low * 0.60 + mid * 0.28 + hi * 0.12;
    const dev = Math.abs(combined - 0.5);
    return dev <= 0.085 ? 1.0 : Math.max(0.0, 1.0 - (dev - 0.085) / 0.30);
  };

  // 源流候補の選定
  const headwaters: Array<{ x: number; z: number; h: number; rank: number }> = [];
  const candSources: Array<{ x: number; z: number; h: number; rank: number }> = [];
  for (let z = 8; z < MAP_SIZE - 8; z += 5) {
    for (let x = 8; x < MAP_SIZE - 8; x += 5) {
      const jx = Math.max(4, Math.min(MAP_SIZE - 5, x + Math.floor((hash2D(x, z, seed + 613) - 0.5) * 4)));
      const jz = Math.max(4, Math.min(MAP_SIZE - 5, z + Math.floor((hash2D(x, z, seed + 619) - 0.5) * 4)));
      const h = height[jz * MAP_SIZE + jx];
      if (h >= cfg.riverMinHeadwaterHeight && h <= cfg.riverMaxHeadwaterHeight) {
        const ridgeBoost = sampleRiverRidge(jx, jz) * 2.2;
        candSources.push({ x: jx, z: jz, h, rank: h + ridgeBoost });
      }
    }
  }
  candSources.sort((a, b) => b.rank - a.rank);
  for (const s of candSources) {
    if (headwaters.length >= cfg.riverMaxCount) break;
    if (headwaters.every((hw) => Math.hypot(hw.x - s.x, hw.z - s.z) >= cfg.riverMinHeadwaterSpacing)) {
      headwaters.push(s);
    }
  }

  const isRiverMask = new Uint8Array(total);
  const rivers: Array<Array<{ x: number; z: number }>> = [];
  const rng = createRng(seed ^ 0x51a7c3);

  const carveChannel = (x: number, z: number, flowStrength: number, waterLevelHere: number) => {
    const idx = z * MAP_SIZE + x;
    isRiverMask[idx] = 1;
    riverFlow[idx] = Math.max(riverFlow[idx], flowStrength);
    height[idx] = Math.min(height[idx], Math.max(SEA_LEVEL, snapHalf(waterLevelHere)));
    waterHeight[idx] = Math.max(waterHeight[idx], height[idx] + 0.12);
  };

  for (const hw of headwaters) {
    const path: Array<{ x: number; z: number }> = [];
    const visited = new Uint8Array(total);
    let cx = hw.x;
    let cz = hw.z;
    let curH = height[cz * MAP_SIZE + cx];
    let lastDx = 0;
    let lastDz = 0;
    const meanderPhase = rng() * Math.PI * 2;
    const meanderFreq = 0.22 + rng() * 0.14;

    for (let step = 0; step < Math.max(160, Math.round(MAP_SIZE * 1.6)); step++) {
      const cIdx = cz * MAP_SIZE + cx;
      path.push({ x: cx, z: cz });
      visited[cIdx] = 1;
      if (height[cIdx] <= 0.0) break;
      if (cx <= 1 || cz <= 1 || cx >= MAP_SIZE - 2 || cz >= MAP_SIZE - 2) break;
      if (step > 4 && isRiverMask[cIdx] === 1) break; // 合流

      let bestX = -1;
      let bestZ = -1;
      let bestScore = Infinity;

      const meanderBias = Math.sin(step * meanderFreq + meanderPhase);
      const perpX = -lastDz;
      const perpZ = lastDx;

      const dirs = [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
      ];
      for (const [dx, dz] of dirs) {
        const nx = cx + dx;
        const nz = cz + dz;
        if (!inBounds(nx, nz, MAP_SIZE)) continue;
        const nIdx = nz * MAP_SIZE + nx;
        if (visited[nIdx]) continue;
        const nh = height[nIdx];
        const ridgeBonus = sampleRiverRidge(nx, nz) * 0.42;
        const momentum = dx === lastDx && dz === lastDz ? -0.08 : 0;
        // 蛇行バイアス：周期的に左右へ揺らして自然な曲流にする
        const swing = (dx * perpX + dz * perpZ) * meanderBias * -0.58;
        const jitter = (rng() - 0.5) * 0.34;
        const score = nh - ridgeBonus + momentum + swing + jitter;
        if (score < bestScore) {
          bestScore = score;
          bestX = nx;
          bestZ = nz;
        }
      }

      if (bestX === -1) break;
      const nh = height[bestZ * MAP_SIZE + bestX];
      curH = nh > curH ? Math.max(SEA_LEVEL, curH - 0.5) : Math.max(SEA_LEVEL, nh);
      lastDx = bestX - cx;
      lastDz = bestZ - cz;
      cx = bestX;
      cz = bestZ;
    }

    // 仕様書11：すべての川は高い所から低い所へ流れ、必ず海につながる
    const lastPt = path[path.length - 1];
    let reachesSea = Boolean(lastPt && (height[lastPt.z * MAP_SIZE + lastPt.x] <= 0.0 || isRiverMask[lastPt.z * MAP_SIZE + lastPt.x] === 1));
    if (!reachesSea && lastPt && path.length >= 6) {
      // 最寄りの海または既存川へ向かって下りながら接続
      let sx = lastPt.x;
      let sz = lastPt.z;
      for (let ext = 0; ext < 90; ext++) {
        let targetX = -1;
        let targetZ = -1;
        let bestDist = Infinity;
        for (let z = 0; z < MAP_SIZE; z++) {
          for (let x = 0; x < MAP_SIZE; x++) {
            const idx = z * MAP_SIZE + x;
            if (height[idx] <= 0.0 || isRiverMask[idx] === 1) {
              const d = Math.abs(x - sx) + Math.abs(z - sz);
              if (d < bestDist) {
                bestDist = d;
                targetX = x;
                targetZ = z;
              }
            }
          }
        }
        if (targetX < 0 || bestDist <= 1) {
          reachesSea = targetX >= 0;
          break;
        }
        if (Math.abs(targetX - sx) >= Math.abs(targetZ - sz)) {
          sx += Math.sign(targetX - sx);
        } else {
          sz += Math.sign(targetZ - sz);
        }
        if (!inBounds(sx, sz, MAP_SIZE)) break;
        path.push({ x: sx, z: sz });
        const sIdx = sz * MAP_SIZE + sx;
        if (height[sIdx] <= 0.0 || isRiverMask[sIdx] === 1) {
          reachesSea = true;
          break;
        }
      }
    }

    if (reachesSea && path.length >= cfg.riverMinLength) {
      rivers.push(path);
      const startH = Math.max(SEA_LEVEL + 0.5, height[path[0].z * MAP_SIZE + path[0].x]);
      let prevLevel = height[path[0].z * MAP_SIZE + path[0].x];
      for (let i = 0; i < path.length; i++) {
        const pt = path[i];
        const pIdx = pt.z * MAP_SIZE + pt.x;
        const level = Math.min(prevLevel, Math.max(SEA_LEVEL, height[pIdx]));
        const progress = i / Math.max(1, path.length - 1);
        // 標高が低いほど川幅を広く（上流1マス、中流2マス、下流最大3マス）
        const elevFactor = 1 - Math.min(1, Math.max(0, (level - SEA_LEVEL) / Math.max(0.5, startH - SEA_LEVEL)));
        const widthScore = progress * 0.55 + elevFactor * 0.55;
        const width = widthScore >= 0.72 ? 3 : widthScore >= 0.38 ? 2 : 1;
        const strength = 0.4 + progress * 0.6;
        carveChannel(pt.x, pt.z, strength, level);

        if (width >= 2) {
          const prevPt = path[Math.max(0, i - 1)];
          const nextPt = path[Math.min(path.length - 1, i + 1)];
          const tx = nextPt.x - prevPt.x;
          const tz = nextPt.z - prevPt.z;
          // 進行方向に直交する軸で拡幅
          const ox = Math.abs(tx) >= Math.abs(tz) ? 0 : 1;
          const oz = Math.abs(tx) >= Math.abs(tz) ? 1 : 0;
          const side1x = pt.x + ox;
          const side1z = pt.z + oz;
          if (inBounds(side1x, side1z, MAP_SIZE)) {
            carveChannel(side1x, side1z, strength * 0.9, level);
          }
          if (width >= 3) {
            const side2x = pt.x - ox;
            const side2z = pt.z - oz;
            if (inBounds(side2x, side2z, MAP_SIZE)) {
              carveChannel(side2x, side2z, strength * 0.85, level);
            }
          }
        }
        prevLevel = level;
      }
    }
  }

  if (rivers.length === 0) {
    return null;
  }

  // =====================================================================
  // STEP 2.5: 縁辺海洋BFS探索（孤立した内陸水たまりを「沼地」へ補正）
  // =====================================================================
  const isOceanMask = new Uint8Array(total);
  const oceanQueue = new Int32Array(total);
  let qHead = 0;
  let qTail = 0;
  for (let x = 0; x < MAP_SIZE; x++) {
    const topIdx = x;
    const botIdx = (MAP_SIZE - 1) * MAP_SIZE + x;
    if (height[topIdx] <= 0.0 && !isOceanMask[topIdx]) {
      isOceanMask[topIdx] = 1;
      oceanQueue[qTail++] = topIdx;
    }
    if (height[botIdx] <= 0.0 && !isOceanMask[botIdx]) {
      isOceanMask[botIdx] = 1;
      oceanQueue[qTail++] = botIdx;
    }
  }
  for (let z = 1; z < MAP_SIZE - 1; z++) {
    const lIdx = z * MAP_SIZE;
    const rIdx = z * MAP_SIZE + (MAP_SIZE - 1);
    if (height[lIdx] <= 0.0 && !isOceanMask[lIdx]) {
      isOceanMask[lIdx] = 1;
      oceanQueue[qTail++] = lIdx;
    }
    if (height[rIdx] <= 0.0 && !isOceanMask[rIdx]) {
      isOceanMask[rIdx] = 1;
      oceanQueue[qTail++] = rIdx;
    }
  }
  while (qHead < qTail) {
    const idx = oceanQueue[qHead++];
    const cx = idx % MAP_SIZE;
    const cz = (idx / MAP_SIZE) | 0;
    const nbs = [
      [cx + 1, cz],
      [cx - 1, cz],
      [cx, cz + 1],
      [cx, cz - 1],
    ];
    for (const [nx, nz] of nbs) {
      if (!inBounds(nx, nz, MAP_SIZE)) continue;
      const nIdx = nz * MAP_SIZE + nx;
      if (!isOceanMask[nIdx] && height[nIdx] <= 0.0) {
        isOceanMask[nIdx] = 1;
        oceanQueue[qTail++] = nIdx;
      }
    }
  }

  const forcedSwamp = new Uint8Array(total);
  for (let i = 0; i < total; i++) {
    if (height[i] <= 0.0 && !isOceanMask[i] && isRiverMask[i] === 0) {
      // 孤立した内陸水たまりは沼地へ変換
      height[i] = SEA_LEVEL;
      waterHeight[i] = 0.0;
      forcedSwamp[i] = 1;
    }
  }

  // 勾配（slope）算出：4近傍との最大標高差
  for (let z = 0; z < MAP_SIZE; z++) {
    for (let x = 0; x < MAP_SIZE; x++) {
      const idx = z * MAP_SIZE + x;
      const h = height[idx];
      let maxDiff = 0;
      if (x > 0) maxDiff = Math.max(maxDiff, Math.abs(h - height[idx - 1]));
      if (x < MAP_SIZE - 1) maxDiff = Math.max(maxDiff, Math.abs(h - height[idx + 1]));
      if (z > 0) maxDiff = Math.max(maxDiff, Math.abs(h - height[idx - MAP_SIZE]));
      if (z < MAP_SIZE - 1) maxDiff = Math.max(maxDiff, Math.abs(h - height[idx + MAP_SIZE]));
      slope[idx] = maxDiff;
    }
  }

  // 水辺距離（waterDist）をBFSで算出
  const waterDist = new Uint16Array(total).fill(65535);
  const wdQueue = new Int32Array(total);
  let wdHead = 0;
  let wdTail = 0;
  for (let i = 0; i < total; i++) {
    if (height[i] <= 0.0 || isRiverMask[i] === 1) {
      waterDist[i] = 0;
      wdQueue[wdTail++] = i;
    }
  }
  while (wdHead < wdTail) {
    const idx = wdQueue[wdHead++];
    const cx = idx % MAP_SIZE;
    const cz = (idx / MAP_SIZE) | 0;
    const nd = waterDist[idx] + 1;
    const nbs = [
      [cx + 1, cz],
      [cx - 1, cz],
      [cx, cz + 1],
      [cx, cz - 1],
    ];
    for (const [nx, nz] of nbs) {
      if (!inBounds(nx, nz, MAP_SIZE)) continue;
      const nIdx = nz * MAP_SIZE + nx;
      if (waterDist[nIdx] > nd) {
        waterDist[nIdx] = nd;
        wdQueue[wdTail++] = nIdx;
      }
    }
  }

  // 海だけの距離（oceanDist）をBFSで算出（砂浜バイオーム用：4〜8マス）
  const oceanDist = new Uint16Array(total).fill(65535);
  const odQueue = new Int32Array(total);
  let odHead = 0;
  let odTail = 0;
  for (let i = 0; i < total; i++) {
    if (isOceanMask[i] === 1) {
      oceanDist[i] = 0;
      odQueue[odTail++] = i;
    }
  }
  while (odHead < odTail) {
    const idx = odQueue[odHead++];
    const cx = idx % MAP_SIZE;
    const cz = (idx / MAP_SIZE) | 0;
    const nd = oceanDist[idx] + 1;
    const nbs = [
      [cx + 1, cz],
      [cx - 1, cz],
      [cx, cz + 1],
      [cx, cz - 1],
    ];
    for (const [nx, nz] of nbs) {
      if (!inBounds(nx, nz, MAP_SIZE)) continue;
      const nIdx = nz * MAP_SIZE + nx;
      if (oceanDist[nIdx] > nd) {
        oceanDist[nIdx] = nd;
        odQueue[odTail++] = nIdx;
      }
    }
  }

  // =====================================================================
  // STEP 3: バイオーム（地質・植生）の厳格な標高帯割り当て
  // =====================================================================
  const tiles: TileData[] = new Array(total);
  const biomeCounts: Record<BiomeType, number> = {
    water: 0,
    swamp: 0,
    plains: 0,
    sand: 0,
    forest: 0,
    mountain: 0,
    snow: 0,
  };

  for (let z = 0; z < MAP_SIZE; z++) {
    for (let x = 0; x < MAP_SIZE; x++) {
      const idx = z * MAP_SIZE + x;
      const h = height[idx];
      const sl = slope[idx];
      const wd = waterDist[idx];
      const od = oceanDist[idx];
      const m = moistField[idx];
      const p = plainsField[idx];
      const isRiver = isRiverMask[idx] === 1;
      const isSea = isOceanMask[idx] === 1 && !isRiver;

      let biome: BiomeType;
      let surface: SurfaceType;
      let buildable = false;

      if (isSea || isRiver || h <= 0.0) {
        biome = 'water';
        surface = 'water';
        buildable = false;
      } else if (h >= cfg.snowMinHeight) {
        biome = 'snow';
        surface = 'snow';
        buildable = false; // 頂上付近は急峻で建設不可
      } else if (h >= cfg.mountainMinHeight) {
        biome = 'mountain';
        surface = 'rock';
        // 仕様書11：中腹はぎりぎり置ける緩やかさ、頂上は急で置けない
        buildable = h <= cfg.mountainMinHeight + 1.5 && sl <= 0.5;
      } else if (forcedSwamp[idx] === 1 || (h >= SEA_LEVEL && h <= cfg.swampMaxHeight && wd <= 4 && sl <= 0.5 && m > 0.56)) {
        biome = 'swamp';
        surface = 'swamp';
        buildable = false;
      } else if (h >= 0.5 && h <= 6.0 && m > 0.48 && p < 0.62) {
        biome = 'forest';
        surface = 'forest';
        buildable = sl === 0;
      } else {
        // 仕様書11：海から4〜8マス以内の平地は砂のバイオーム
        const sandRadius =
          cfg.sandDistanceMin +
          Math.floor(perlin2D(x * 1.4, z * 1.4, 18, seed + 887) * (cfg.sandDistanceMax - cfg.sandDistanceMin + 1));
        if (od <= sandRadius && h <= 1.5) {
          biome = 'sand';
          surface = 'sand';
        } else {
          biome = 'plains';
          surface = 'plains';
        }
        buildable = sl === 0;
      }

      biomeCounts[biome]++;
      tiles[idx] = {
        x,
        z,
        height: h,
        waterHeight: waterHeight[idx],
        riverFlow: riverFlow[idx],
        slope: sl,
        buildable,
        biome,
        surface,
        isRiver,
        waterKind: isRiver ? 'river' : isSea || h <= 0.0 ? 'sea' : 'none',
        isFord: false, // 仕様書5：浅瀬の徒歩渡河を廃止
        moisture: m,
        buildingId: null,
        nationId: -1,
        hasDecor: false,
        road: 'none',
        roadNationId: -1,
        development: 0,
        resourceAmount: 0,
      };
    }
  }

  // 河川周辺の森林（FOREST）適用
  for (let z = 0; z < MAP_SIZE; z++) {
    for (let x = 0; x < MAP_SIZE; x++) {
      const idx = z * MAP_SIZE + x;
      const t = tiles[idx];
      if (t.biome === 'water' || t.isRiver) continue;

      let adjRiver = false;
      for (const [dx, dz] of [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
      ]) {
        const nx = x + dx;
        const nz = z + dz;
        if (!inBounds(nx, nz, MAP_SIZE)) continue;
        const nIdx = nz * MAP_SIZE + nx;
        if (isRiverMask[nIdx]) adjRiver = true;
      }

      if (adjRiver && t.biome === 'plains') {
        biomeCounts.plains--;
        t.biome = 'forest';
        t.surface = 'forest';
        biomeCounts.forest++;
      }
    }
  }

  // 全バイオーム確認
  const minRequired: Record<BiomeType, number> = {
    water: 100,
    swamp: 15,
    plains: 400,
    sand: 15,
    forest: 250,
    mountain: 80,
    snow: 10,
  };
  for (const key of Object.keys(minRequired) as BiomeType[]) {
    if (biomeCounts[key] < minRequired[key]) {
      return null;
    }
  }

  // 陸路接続された最大領域内で、標高差0の5×5首都候補地が5か所以上取れるか確認
  const comp = computeLandComponents(tiles, MAP_SIZE);
  const mainComp = findMainConnectedComponent(comp);
  if (mainComp < 0) return null;

  const candidates = collectCapitalCandidatesInComponent(tiles, MAP_SIZE, comp, mainComp);
  if (candidates.length < cfg.requiredCapitalSpots) {
    return null;
  }

  let picked = greedySelectSpaced(
    candidates,
    [],
    cfg.requiredCapitalSpots,
    GAME_CONFIG.enemies.preferredMinDistance,
    rng
  );
  if (!picked) {
    picked = greedySelectSpaced(
      candidates,
      [],
      cfg.requiredCapitalSpots,
      GAME_CONFIG.enemies.fallbackMinDistance,
      rng
    );
  }
  if (!picked) {
    return null;
  }

  smoothAdjacentPlainsElevation(tiles, MAP_SIZE);

  return {
    size: MAP_SIZE,
    seed: seedStr,
    numericSeed: seed,
    tiles,
    rivers,
    biomeCounts,
    capitalSpots: picked.map((p) => ({ x: p.x, z: p.z })),
  };
}

/**
 * 100×100 / 200×200 マップ生成 v1（Ver.0.22以前のセーブ互換用）
 */
export function generateMapV1(seedStr: string): MapData {
  const baseSeed = hashSeedString(seedStr || 'TATKAI');
  for (let attempt = 0; attempt < GAME_CONFIG.map.maxMapGenRetries; attempt++) {
    const derived = (baseSeed + Math.imul(attempt, 2654435761)) >>> 0;
    const map = generateSingleAttempt(seedStr, derived);
    if (map) {
      return map;
    }
  }
  return generateRelaxedFallback(seedStr, (baseSeed ^ 0xa5a5a5a5) >>> 0);
}

/**
 * 指示書17：新アルゴリズムによる川・沼地・砂浜の生成 v2
 * - 1. 水源候補を選び、最寄りの海接続点と大まかな方角を決定
 * - 2. 高い場所へは絶対に登らず、大まかな方角と急な下り優先で進む（行き詰まったら迂回し、不可なら水源を再選定）
 * - 3. 直角の連続を丸めて自然に蛇行させ、傾斜が緩い下流ほど川幅を広げる
 * - 4. 沼地は川・海から5〜10マス以内のみに生成（川岸は塊で30%以下、海辺は砂と沼地を別塊で分離）
 */
function generateSingleAttemptV2(seedStr: string, seed: number): MapData | null {
  const base = generateSingleAttemptBaseTerrainV2(seedStr, seed);
  if (!base) return null;
  return base;
}

function generateSingleAttemptBaseTerrainV2(seedStr: string, seed: number): MapData | null {
  const cfg = GAME_CONFIG.map;
  const MAP_SIZE = cfg.size;
  const total = MAP_SIZE * MAP_SIZE;
  const coordScale = cfg.sourceSize / MAP_SIZE;
  const terrainScale = coordScale * 0.46;
  const MAX_ELEVATION = cfg.maxHeight;
  const SEA_LEVEL = cfg.seaLevel;

  const height = new Float32Array(total);
  const waterHeight = new Float32Array(total);
  const riverFlow = new Float32Array(total);
  const slope = new Float32Array(total);
  const rawField = new Float32Array(total);
  const moistField = new Float32Array(total);
  const plainsField = new Float32Array(total);

  // STEP 1: ベース地形生成（6大陸型＋山脈/盆地/高原＋峠）
  const ang1 = hash2D(3, 7, seed) * Math.PI;
  const ang2 = ang1 + 0.85 + hash2D(11, 17, seed) * 0.65;
  const c1 = Math.cos(ang1);
  const s1 = Math.sin(ang1);
  const c2 = Math.cos(ang2);
  const s2 = Math.sin(ang2);

  const archetypeIndex = Math.floor(hash2D(29, 43, seed) * 6) % 6;
  const orientAngle = hash2D(53, 67, seed) * Math.PI * 2;
  const oCos = Math.cos(orientAngle);
  const oSin = Math.sin(orientAngle);
  const scaleVar = 0.86 + hash2D(83, 97, seed) * 0.28;

  const lakeCount = 2 + Math.floor(hash2D(101, 107, seed) * 3);
  const lakes: Array<{ x: number; z: number; rx: number; rz: number }> = [];
  for (let li = 0; li < lakeCount; li++) {
    lakes.push({
      x: (hash2D(113 + li * 7, 127, seed) - 0.5) * 1.15,
      z: (hash2D(131 + li * 7, 139, seed) - 0.5) * 1.15,
      rx: 0.16 + hash2D(149 + li * 5, 151, seed) * 0.14,
      rz: 0.14 + hash2D(157 + li * 5, 163, seed) * 0.14,
    });
  }

  const multiSeaAngles: number[] = [];
  const multiSeaCount = 2 + (hash2D(173, 179, seed) > 0.5 ? 1 : 0);
  for (let si = 0; si < multiSeaCount; si++) {
    multiSeaAngles.push(orientAngle + (si * Math.PI * 2) / multiSeaCount + (hash2D(181 + si, 191, seed) - 0.5) * 0.55);
  }

  const basinX = (hash2D(211, 223, seed) - 0.5) * 0.7;
  const basinZ = (hash2D(227, 229, seed) - 0.5) * 0.7;
  const plateauX = (hash2D(233, 239, seed) - 0.5) * 0.85;
  const plateauZ = (hash2D(241, 251, seed) - 0.5) * 0.85;

  const passAng1 = hash2D(263, 269, seed) * Math.PI;
  const passAng2 = passAng1 + Math.PI * 0.42 + (hash2D(271, 277, seed) - 0.5) * 0.35;
  const passCos1 = Math.cos(passAng1);
  const passSin1 = Math.sin(passAng1);
  const passCos2 = Math.cos(passAng2);
  const passSin2 = Math.sin(passAng2);
  const passOff1 = (hash2D(281, 283, seed) - 0.5) * 0.4;
  const passOff2 = (hash2D(293, 307, seed) - 0.5) * 0.4;

  const mountainBoostField = new Float32Array(total);
  const passCarveField = new Float32Array(total);

  let maxRaw = -Infinity;
  let minRaw = Infinity;

  for (let z = 0; z < MAP_SIZE; z++) {
    for (let x = 0; x < MAP_SIZE; x++) {
      const idx = z * MAP_SIZE + x;
      const sx = x * coordScale;
      const sz = z * coordScale;
      const tsx = x * terrainScale;
      const tsz = z * terrainScale;

      const e = perlinFbm(x, z, seed, terrainScale);
      const warpX = tsx + (perlin2D(tsx + 40, tsz + 15, 96, seed + 131) - 0.5) * 34;
      const warpZ = tsz + (perlin2D(tsx + 190, tsz + 75, 96, seed + 173) - 0.5) * 34;

      const u1 = warpX * c1 - warpZ * s1;
      const v1 = warpX * s1 + warpZ * c1;
      const ridge1 = 1.0 - Math.abs(perlin2D(u1 * 0.8 + 120, v1 * 1.48 + 120, 76, seed + 201) * 2.0 - 1.0);

      const u2 = warpX * c2 - warpZ * s2;
      const v2 = warpX * s2 + warpZ * c2;
      const ridge2 = 1.0 - Math.abs(perlin2D(u2 * 1.0 + 40, v2 * 1.45 + 200, 46, seed + 257) * 2.0 - 1.0);

      const detailRidge =
        1.0 - Math.abs(perlin2D(warpX * 1.35 + 80, warpZ * 1.35 + 160, 26, seed + 293) * 2.0 - 1.0);

      const nx = (x - MAP_SIZE * 0.5) / (MAP_SIZE * 0.5);
      const nz = (z - MAP_SIZE * 0.5) / (MAP_SIZE * 0.5);
      const coastWarp = (perlin2D(tsx + 90, tsz + 240, 66, seed + 443) - 0.5) * 0.34;
      const rnx = (nx * oCos - nz * oSin) * scaleVar + coastWarp * 0.45;
      const rnz = (nx * oSin + nz * oCos) * scaleVar + coastWarp * 0.35;
      const edgeDist = Math.hypot(nx, nz);

      let shapeBias = 0;
      if (archetypeIndex === 0) {
        shapeBias = 0.24 - Math.pow(Math.max(0, edgeDist + coastWarp * 0.35 - 0.52), 1.4) * 1.05;
      } else if (archetypeIndex === 1) {
        const centerDist = Math.hypot(rnx * 1.08, rnz * 0.94);
        const outerLand = 0.22 - Math.max(0, edgeDist - 0.92) * 0.42;
        const innerSea = Math.max(0, 0.46 - centerDist) * 1.15;
        shapeBias = outerLand - innerSea;
      } else if (archetypeIndex === 2) {
        const cLeft = Math.hypot(rnx + 0.55, rnz * 0.9);
        const cRight = Math.hypot(rnx - 0.55, rnz * 0.9);
        const isthmusDist = Math.abs(rnz + Math.sin(rnx * 3.1) * 0.14);
        const isthmus = Math.abs(rnx) < 0.62 ? Math.max(0, 0.24 - isthmusDist) * 1.45 : 0;
        const twin = Math.max(0.28 - Math.max(0, cLeft - 0.34) * 0.95, 0.28 - Math.max(0, cRight - 0.34) * 0.95);
        shapeBias = Math.max(twin, isthmus - 0.04) - Math.max(0, edgeDist - 0.94) * 0.45;
      } else if (archetypeIndex === 3) {
        const theta = Math.atan2(rnz, rnx);
        const lobes = Math.sin(theta * 3 + seed * 0.01) * 0.15 + Math.cos(theta * 5 - coastWarp * 4) * 0.11;
        const bayNoise = (perlin2D(tsx + 310, tsz + 55, 42, seed + 521) - 0.5) * 0.34;
        shapeBias = 0.18 + lobes + bayNoise - Math.max(0, edgeDist - 0.68) * 0.85;
      } else if (archetypeIndex === 4) {
        shapeBias = 0.24 - Math.max(0, edgeDist - 0.98) * 0.55;
        for (const lk of lakes) {
          const ld = Math.hypot((nx - lk.x + coastWarp * 0.2) / lk.rx, (nz - lk.z + coastWarp * 0.15) / lk.rz);
          if (ld < 1.15) shapeBias -= (1.15 - ld) * 0.62;
        }
      } else {
        let drop = 0;
        for (const sa of multiSeaAngles) {
          const proj = nx * Math.cos(sa) + nz * Math.sin(sa) + coastWarp * 0.25;
          drop += Math.max(0, proj - 0.30) * 0.52;
        }
        shapeBias = 0.22 - drop - Math.max(0, edgeDist - 0.88) * 0.35;
      }

      const peakCluster = Math.max(0, perlin2D(tsx * 1.25 + 150, tsz * 1.25 + 80, 56, seed + 613) - 0.36);
      const ridgeChain = Math.pow(ridge1, 1.55) * 0.42 + Math.pow(ridge2, 1.75) * 0.26;
      const basinDist = Math.hypot(nx - basinX, nz - basinZ);
      const basinRim = Math.max(0, 1 - Math.abs(basinDist - 0.30) / 0.15) * 0.26;
      const basinBowl = basinDist < 0.21 ? (0.21 - basinDist) * 0.72 : 0;
      const plateauDist = Math.hypot((nx - plateauX) * 1.15, (nz - plateauZ) * 0.9);
      const plateauLift = plateauDist < 0.26 ? 0.20 * Math.min(1, (0.26 - plateauDist) / 0.08) : 0;

      const mBoost =
        Math.pow(peakCluster / 0.64, 1.2) * 0.38 +
        ridgeChain * 0.42 +
        basinRim +
        plateauLift -
        basinBowl;
      mountainBoostField[idx] = mBoost;

      const dPass1 = Math.abs((nx - passOff1) * passSin1 - nz * passCos1 + Math.sin((nx * passCos1 + nz * passSin1) * 4.5) * 0.08);
      const dPass2 = Math.abs((nx - passOff2) * passSin2 - nz * passCos2 + Math.cos((nx * passCos2 + nz * passSin2) * 4.2) * 0.08);
      const p1 = dPass1 < 0.095 ? (0.095 - dPass1) / 0.095 : 0;
      const p2 = dPass2 < 0.09 ? (0.09 - dPass2) / 0.09 : 0;
      const passNoise = perlin2D(tsx + 260, tsz + 170, 72, seed + 307);
      const passCut = Math.max(p1, p2) * 0.38 + Math.max(0, 0.42 - passNoise) * 0.10;
      passCarveField[idx] = Math.max(p1, p2);

      const rVal =
        e * 0.46 +
        shapeBias +
        Math.pow(detailRidge, 2.2) * 0.05 +
        mBoost * 0.36 -
        passCut * 0.35;

      rawField[idx] = rVal;
      if (rVal > maxRaw) maxRaw = rVal;
      if (rVal < minRaw) minRaw = rVal;

      moistField[idx] =
        perlin2D(sx + 310, sz + 90, 108, seed + 311) * 0.60 +
        perlin2D(sx + 60, sz + 140, 44, seed + 359) * 0.28 +
        perlin2D(sx + 180, sz + 220, 18, seed + 409) * 0.12;

      plainsField[idx] =
        perlin2D(sx + 90, sz + 280, 104, seed + 503) * 0.70 +
        perlin2D(sx + 210, sz + 60, 34, seed + 547) * 0.30;
    }
  }

  const rawSpan = Math.max(0.001, maxRaw - minRaw);
  const hist = new Uint32Array(256);
  for (let i = 0; i < total; i++) {
    const bin = Math.min(255, Math.max(0, Math.floor(((rawField[i] - minRaw) / rawSpan) * 255)));
    hist[bin]++;
  }
  const archetypeSeaRatio =
    archetypeIndex === 4
      ? 0.12
      : archetypeIndex === 0
        ? 0.28
        : archetypeIndex === 2
          ? 0.29
          : archetypeIndex === 3
            ? 0.26
            : cfg.seaRatioBase;
  const targetSeaRatio = archetypeSeaRatio + hash2D(71, 103, seed) * 0.05;
  const targetSeaCount = Math.floor(total * targetSeaRatio);
  let acc = 0;
  let seaBin = 72;
  for (let b = 0; b < 256; b++) {
    acc += hist[b];
    if (acc >= targetSeaCount) {
      seaBin = b;
      break;
    }
  }
  const seaNorm = Math.max(0.10, Math.min(0.62, (seaBin + 0.5) / 256));

  for (let z = 0; z < MAP_SIZE; z++) {
    for (let x = 0; x < MAP_SIZE; x++) {
      const i = z * MAP_SIZE + x;
      const tsx = x * terrainScale;
      const tsz = z * terrainScale;
      const n = Math.min(1, Math.max(0, (rawField[i] - minRaw) / rawSpan));
      if (n <= seaNorm) {
        height[i] = 0.0;
        waterHeight[i] = SEA_LEVEL;
      } else {
        const lt = (n - seaNorm) / Math.max(0.001, 1.0 - seaNorm);
        const passFactor = passCarveField[i];
        const boostedLt = Math.min(1, Math.max(0, lt + mountainBoostField[i] * 0.28 - passFactor * 0.42));
        if (boostedLt < 0.20) height[i] = 0.5;
        else if (boostedLt < 0.34) height[i] = 1.0;
        else if (boostedLt < 0.44) height[i] = 1.5;
        else if (boostedLt < 0.52) height[i] = 2.0;
        else if (boostedLt < 0.60) height[i] = 3.0;
        else if (boostedLt < 0.67) height[i] = 4.5;
        else {
          const mt = (boostedLt - 0.67) / 0.33;
          const curve = mt < 0.55 ? Math.pow(mt / 0.55, 1.15) * 0.48 : 0.48 + Math.pow((mt - 0.55) / 0.45, 1.65) * 0.52;
          let h = 4.5 + curve * (MAX_ELEVATION - 4.5);
          if (h > 5.0) {
            const altT = Math.min(1.0, (h - 5.0) / Math.max(1.0, MAX_ELEVATION - 5.0));
            const gentleCrag = perlin2D(tsx, tsz, 24, seed + 701) * 2.0 - 1.0;
            h = Math.max(4.5, Math.min(MAX_ELEVATION, h + gentleCrag * 0.55 * altT));
          }
          height[i] = snapHalf(h);
        }
        waterHeight[i] = 0.0;
      }
    }
  }

  // STEP 1.5: 外縁につながる本物の海（isOceanMask）を先に確定
  // 孤立した内陸水たまりは沼地にせず、川・海付近以外は陸地(0.5)へ補正
  const isOceanMask = new Uint8Array(total);
  const oceanQueue = new Int32Array(total);
  let qHead = 0;
  let qTail = 0;
  for (let x = 0; x < MAP_SIZE; x++) {
    const topIdx = x;
    const botIdx = (MAP_SIZE - 1) * MAP_SIZE + x;
    if (height[topIdx] <= 0.0 && !isOceanMask[topIdx]) {
      isOceanMask[topIdx] = 1;
      oceanQueue[qTail++] = topIdx;
    }
    if (height[botIdx] <= 0.0 && !isOceanMask[botIdx]) {
      isOceanMask[botIdx] = 1;
      oceanQueue[qTail++] = botIdx;
    }
  }
  for (let z = 1; z < MAP_SIZE - 1; z++) {
    const lIdx = z * MAP_SIZE;
    const rIdx = z * MAP_SIZE + (MAP_SIZE - 1);
    if (height[lIdx] <= 0.0 && !isOceanMask[lIdx]) {
      isOceanMask[lIdx] = 1;
      oceanQueue[qTail++] = lIdx;
    }
    if (height[rIdx] <= 0.0 && !isOceanMask[rIdx]) {
      isOceanMask[rIdx] = 1;
      oceanQueue[qTail++] = rIdx;
    }
  }
  while (qHead < qTail) {
    const idx = oceanQueue[qHead++];
    const cx = idx % MAP_SIZE;
    const cz = (idx / MAP_SIZE) | 0;
    const nbs = [[cx + 1, cz], [cx - 1, cz], [cx, cz + 1], [cx, cz - 1]];
    for (const [nx, nz] of nbs) {
      if (!inBounds(nx, nz, MAP_SIZE)) continue;
      const nIdx = nz * MAP_SIZE + nx;
      if (!isOceanMask[nIdx] && height[nIdx] <= 0.0) {
        isOceanMask[nIdx] = 1;
        oceanQueue[qTail++] = nIdx;
      }
    }
  }
  // 孤立水たまりを海扱いしない（陸地へ整地）
  const oceanCoords: Array<{ x: number; z: number }> = [];
  for (let z = 0; z < MAP_SIZE; z++) {
    for (let x = 0; x < MAP_SIZE; x++) {
      const idx = z * MAP_SIZE + x;
      if (height[idx] <= 0.0 && !isOceanMask[idx]) {
        height[idx] = SEA_LEVEL;
        waterHeight[idx] = 0.0;
      } else if (isOceanMask[idx]) {
        // 沿岸のみリスト化（高速な最寄り海探索用）
        const adjLand =
          (x > 0 && height[idx - 1] > 0) ||
          (x < MAP_SIZE - 1 && height[idx + 1] > 0) ||
          (z > 0 && height[idx - MAP_SIZE] > 0) ||
          (z < MAP_SIZE - 1 && height[idx + MAP_SIZE] > 0);
        if (adjLand) oceanCoords.push({ x, z });
      }
    }
  }
  if (oceanCoords.length === 0) return null;

  // STEP 2: 指示書17準拠の河川生成
  // (1) 水源選定 → (2) 最寄り海接続点＆方角 → (3) 高い所へ登らず急な下り・方角優先で進行（迂回あり）
  // → (4) 直角を滑らかに蛇行＆緩傾斜で拡幅 → 不可なら別の水源を選び直す
  const isRiverMask = new Uint8Array(total);
  const riverLevelField = new Float32Array(total).fill(-1);
  const rivers: Array<Array<{ x: number; z: number }>> = [];
  const headwatersChosen: Array<{ x: number; z: number }> = [];
  const rng = createRng(seed ^ 0x51a7c3);

  const candSources: Array<{ x: number; z: number; h: number; rank: number }> = [];
  for (let z = 8; z < MAP_SIZE - 8; z += 4) {
    for (let x = 8; x < MAP_SIZE - 8; x += 4) {
      const jx = Math.max(4, Math.min(MAP_SIZE - 5, x + Math.floor((hash2D(x, z, seed + 613) - 0.5) * 3)));
      const jz = Math.max(4, Math.min(MAP_SIZE - 5, z + Math.floor((hash2D(x, z, seed + 619) - 0.5) * 3)));
      const h = height[jz * MAP_SIZE + jx];
      if (h >= cfg.riverMinHeadwaterHeight && h <= cfg.riverMaxHeadwaterHeight) {
        const noiseBonus = perlin2D(jx * coordScale, jz * coordScale, 52, seed + 4153) * 1.6;
        candSources.push({ x: jx, z: jz, h, rank: h + noiseBonus });
      }
    }
  }
  candSources.sort((a, b) => b.rank - a.rank);

  const findNearestSeaPt = (sx: number, sz: number) => {
    let best = oceanCoords[0];
    let bestD = Infinity;
    for (let i = 0; i < oceanCoords.length; i += Math.max(1, Math.floor(oceanCoords.length / 600))) {
      const c = oceanCoords[i];
      const d = (c.x - sx) * (c.x - sx) + (c.z - sz) * (c.z - sz);
      if (d < bestD) {
        bestD = d;
        best = c;
      }
    }
    return best;
  };

  /**
   * 厳密に現在の水位以下だけを通り、海または既存川（水位<=currentWater）へ到達できる迂回経路を探す
   */
  const findDownhillDetour = (
    startX: number,
    startZ: number,
    maxWaterH: number,
    goalX: number,
    goalZ: number,
    visitedGlobal: Uint8Array
  ): Array<{ x: number; z: number }> | null => {
    const startIdx = startZ * MAP_SIZE + startX;
    const seen = new Uint8Array(total);
    const parent = new Int32Array(total).fill(-1);
    const q = new Int32Array(total);
    let qh = 0;
    let qt = 0;
    seen[startIdx] = 1;
    q[qt++] = startIdx;
    const maxExpand = 1400;
    let expanded = 0;
    let foundIdx = -1;
    let bestFallbackIdx = -1;
    let bestFallbackScore = Infinity;

    while (qh < qt && expanded < maxExpand) {
      const idx = q[qh++];
      expanded++;
      const cx = idx % MAP_SIZE;
      const cz = (idx / MAP_SIZE) | 0;
      const ch = height[idx];

      if (idx !== startIdx) {
        if (isOceanMask[idx] || (isRiverMask[idx] && riverLevelField[idx] <= maxWaterH + 1e-4)) {
          foundIdx = idx;
          break;
        }
        const distToGoal = Math.hypot(cx - goalX, cz - goalZ);
        if (ch < maxWaterH - 1e-4 && distToGoal < bestFallbackScore) {
          bestFallbackScore = distToGoal;
          bestFallbackIdx = idx;
        }
      }

      const dirs = [[1, 0], [-1, 0], [0, 1], [0, -1]];
      for (const [dx, dz] of dirs) {
        const nx = cx + dx;
        const nz = cz + dz;
        if (!inBounds(nx, nz, MAP_SIZE)) continue;
        const nIdx = nz * MAP_SIZE + nx;
        if (seen[nIdx]) continue;
        if (nIdx !== startIdx && visitedGlobal[nIdx]) continue;
        const nh = height[nIdx];
        // 高い場所へは絶対に登らない
        if (nh > maxWaterH + 1e-4) continue;
        seen[nIdx] = 1;
        parent[nIdx] = idx;
        q[qt++] = nIdx;
      }
    }

    const endIdx = foundIdx >= 0 ? foundIdx : bestFallbackIdx;
    if (endIdx < 0 || endIdx === startIdx) return null;
    const out: Array<{ x: number; z: number }> = [];
    let cur = endIdx;
    while (cur >= 0 && cur !== startIdx) {
      out.push({ x: cur % MAP_SIZE, z: (cur / MAP_SIZE) | 0 });
      cur = parent[cur];
    }
    out.reverse();
    return out;
  };

  /**
   * 連続する直角（L字）コーナーを滑らかに丸めつつ、高所を避ける
   */
  const smoothRightAngles = (raw: Array<{ x: number; z: number }>): Array<{ x: number; z: number }> => {
    if (raw.length < 4) return raw;
    const out = raw.slice();
    for (let i = 1; i < out.length - 1; i++) {
      const a = out[i - 1];
      const b = out[i];
      const c = out[i + 1];
      const d1x = b.x - a.x;
      const d1z = b.z - a.z;
      const d2x = c.x - b.x;
      const d2z = c.z - b.z;
      // 90度折れ曲がりの場合、対角側の高さが低ければ自然なカーブへ
      if (Math.abs(d1x) + Math.abs(d1z) === 1 && Math.abs(d2x) + Math.abs(d2z) === 1 && d1x * d2x + d1z * d2z === 0) {
        const altX = a.x + d2x;
        const altZ = a.z + d2z;
        if (inBounds(altX, altZ, MAP_SIZE)) {
          const altIdx = altZ * MAP_SIZE + altX;
          const bIdx = b.z * MAP_SIZE + b.x;
          if (height[altIdx] <= height[bIdx] && rng() < 0.38) {
            out[i] = { x: altX, z: altZ };
          }
        }
      }
    }
    return out;
  };

  const carveRiverTile = (x: number, z: number, flowStrength: number, waterLevelHere: number) => {
    const idx = z * MAP_SIZE + x;
    const clampedLevel = Math.max(SEA_LEVEL, snapHalf(waterLevelHere));
    isRiverMask[idx] = 1;
    riverFlow[idx] = Math.max(riverFlow[idx], flowStrength);
    riverLevelField[idx] = riverLevelField[idx] < 0 ? clampedLevel : Math.min(riverLevelField[idx], clampedLevel);
    height[idx] = Math.min(height[idx], clampedLevel);
    waterHeight[idx] = Math.max(waterHeight[idx], height[idx] + 0.12);
  };

  for (const hw of candSources) {
    if (rivers.length >= cfg.riverMaxCount) break;
    if (headwatersChosen.some((p) => Math.hypot(p.x - hw.x, p.z - hw.z) < cfg.riverMinHeadwaterSpacing)) {
      continue;
    }

    const seaPt = findNearestSeaPt(hw.x, hw.z);
    const totalDist = Math.hypot(seaPt.x - hw.x, seaPt.z - hw.z);
    if (totalDist < cfg.riverMinLength * 0.65) continue;

    const genDirX = (seaPt.x - hw.x) / Math.max(1, totalDist);
    const genDirZ = (seaPt.z - hw.z) / Math.max(1, totalDist);
    const perpGenX = -genDirZ;
    const perpGenZ = genDirX;
    const meanderPhase = rng() * Math.PI * 2;
    const meanderFreq = 0.11 + rng() * 0.08;

    const path: Array<{ x: number; z: number }> = [{ x: hw.x, z: hw.z }];
    const visited = new Uint8Array(total);
    visited[hw.z * MAP_SIZE + hw.x] = 1;

    let cx = hw.x;
    let cz = hw.z;
    let curLevel = height[cz * MAP_SIZE + cx];
    let lastDx = 0;
    let lastDz = 0;
    let reachedSea = false;
    let failed = false;

    for (let step = 0; step < Math.max(220, Math.round(MAP_SIZE * 1.9)); step++) {
      const cIdx = cz * MAP_SIZE + cx;
      if (isOceanMask[cIdx]) {
        reachedSea = true;
        break;
      }
      if (step > 4 && isRiverMask[cIdx] && riverLevelField[cIdx] <= curLevel + 1e-4) {
        reachedSea = true;
        break;
      }

      const toSeaDist = Math.hypot(seaPt.x - cx, seaPt.z - cz);
      const tDirX = (seaPt.x - cx) / Math.max(1, toSeaDist);
      const tDirZ = (seaPt.z - cz) / Math.max(1, toSeaDist);
      const meanderSwing = Math.sin(step * meanderFreq + meanderPhase) * 0.55;

      let bestX = -1;
      let bestZ = -1;
      let bestScore = -Infinity;

      const dirs = [[1, 0], [-1, 0], [0, 1], [0, -1]];
      for (const [dx, dz] of dirs) {
        const nx = cx + dx;
        const nz = cz + dz;
        if (!inBounds(nx, nz, MAP_SIZE)) continue;
        const nIdx = nz * MAP_SIZE + nx;
        if (visited[nIdx]) continue;
        const nh = height[nIdx];
        // 絶対に上り坂へは進まない（水源より高い場所や直前の川面より高い場所を回避）
        if (nh > curLevel + 1e-4) continue;

        const drop = Math.max(0, curLevel - nh); // 急な下りほど高評価
        const seaAlign = dx * tDirX + dz * tDirZ;
        const baseAlign = dx * genDirX + dz * genDirZ;
        const meanderAlign = (dx * perpGenX + dz * perpGenZ) * meanderSwing;
        // 直角の連続を抑え、適度に直進慣性を与える
        const straightBonus = dx === lastDx && dz === lastDz ? 0.34 : 0;
        const seaHitBonus = isOceanMask[nIdx] ? 100 : isRiverMask[nIdx] && riverLevelField[nIdx] <= curLevel + 1e-4 ? 60 : 0;

        const score =
          seaHitBonus +
          drop * 2.25 +
          seaAlign * 1.15 +
          baseAlign * 0.55 +
          meanderAlign +
          straightBonus +
          (rng() - 0.5) * 0.22;

        if (score > bestScore) {
          bestScore = score;
          bestX = nx;
          bestZ = nz;
        }
      }

      if (bestX < 0) {
        // 周囲が高い土地で塞がれている場合、現在水位以下で迂回ルートを探す
        const detour = findDownhillDetour(cx, cz, curLevel, seaPt.x, seaPt.z, visited);
        if (!detour || detour.length === 0) {
          failed = true;
          break;
        }
        for (const dp of detour) {
          const dIdx = dp.z * MAP_SIZE + dp.x;
          if (!visited[dIdx]) {
            visited[dIdx] = 1;
            path.push(dp);
          }
          curLevel = Math.min(curLevel, height[dIdx]);
        }
        const tail = path[path.length - 1];
        const prev = path[Math.max(0, path.length - 2)];
        lastDx = tail.x - prev.x;
        lastDz = tail.z - prev.z;
        cx = tail.x;
        cz = tail.z;
        continue;
      }

      const nIdx = bestZ * MAP_SIZE + bestX;
      visited[nIdx] = 1;
      path.push({ x: bestX, z: bestZ });
      curLevel = Math.min(curLevel, height[nIdx]);
      lastDx = bestX - cx;
      lastDz = bestZ - cz;
      cx = bestX;
      cz = bestZ;
    }

    if (failed || !reachedSea || path.length < cfg.riverMinLength) {
      // この水源からは下りで海へ届かないため、別の水源候補を試す
      continue;
    }

    const smoothed = smoothRightAngles(path);
    rivers.push(smoothed);
    headwatersChosen.push({ x: hw.x, z: hw.z });

    // 川幅：傾斜が緩くなるにつれて拡幅（単調非増加の水位を厳密維持）
    let prevWater = Math.max(SEA_LEVEL, height[smoothed[0].z * MAP_SIZE + smoothed[0].x]);
    const pathLevels = new Float32Array(smoothed.length);
    for (let i = 0; i < smoothed.length; i++) {
      const pIdx = smoothed[i].z * MAP_SIZE + smoothed[i].x;
      const lvl = Math.min(prevWater, Math.max(SEA_LEVEL, height[pIdx]));
      pathLevels[i] = lvl;
      prevWater = lvl;
    }

    for (let i = 0; i < smoothed.length; i++) {
      const pt = smoothed[i];
      if (isOceanMask[pt.z * MAP_SIZE + pt.x]) continue;
      const level = pathLevels[i];
      const progress = i / Math.max(1, smoothed.length - 1);

      // 局所傾斜（前後3マスの落差）
      const backLvl = pathLevels[Math.max(0, i - 3)];
      const fwdLvl = pathLevels[Math.min(smoothed.length - 1, i + 3)];
      const localDrop = Math.max(0, backLvl - fwdLvl);
      const flatness = Math.max(0, 1 - localDrop / 1.5);

      // 急な上流は1マス、傾斜が緩くなったら2マス、平地の下流は最大3マス
      const widthScore = flatness * 0.52 + progress * 0.58;
      const width = widthScore >= 0.78 && progress > 0.35 ? 3 : widthScore >= 0.45 && progress > 0.16 ? 2 : 1;
      const strength = 0.4 + progress * 0.6;
      carveRiverTile(pt.x, pt.z, strength, level);

      if (width >= 2) {
        const prevPt = smoothed[Math.max(0, i - 1)];
        const nextPt = smoothed[Math.min(smoothed.length - 1, i + 1)];
        const tx = nextPt.x - prevPt.x;
        const tz = nextPt.z - prevPt.z;
        const ox = Math.abs(tx) >= Math.abs(tz) ? 0 : 1;
        const oz = Math.abs(tx) >= Math.abs(tz) ? 1 : 0;
        const side1x = pt.x + ox;
        const side1z = pt.z + oz;
        if (inBounds(side1x, side1z, MAP_SIZE) && !isOceanMask[side1z * MAP_SIZE + side1x]) {
          if (height[side1z * MAP_SIZE + side1x] <= level + 1.0) {
            carveRiverTile(side1x, side1z, strength * 0.9, level);
          }
        }
        if (width >= 3) {
          const side2x = pt.x - ox;
          const side2z = pt.z - oz;
          if (inBounds(side2x, side2z, MAP_SIZE) && !isOceanMask[side2z * MAP_SIZE + side2x]) {
            if (height[side2z * MAP_SIZE + side2x] <= level + 1.0) {
              carveRiverTile(side2x, side2z, strength * 0.85, level);
            }
          }
        }
      }
    }
  }

  if (rivers.length === 0) return null;

  // 勾配（slope）再算出
  for (let z = 0; z < MAP_SIZE; z++) {
    for (let x = 0; x < MAP_SIZE; x++) {
      const idx = z * MAP_SIZE + x;
      const h = height[idx];
      let maxDiff = 0;
      if (x > 0) maxDiff = Math.max(maxDiff, Math.abs(h - height[idx - 1]));
      if (x < MAP_SIZE - 1) maxDiff = Math.max(maxDiff, Math.abs(h - height[idx + 1]));
      if (z > 0) maxDiff = Math.max(maxDiff, Math.abs(h - height[idx - MAP_SIZE]));
      if (z < MAP_SIZE - 1) maxDiff = Math.max(maxDiff, Math.abs(h - height[idx + MAP_SIZE]));
      slope[idx] = maxDiff;
    }
  }

  // 川からの距離（riverDist）BFS
  const riverDist = new Uint16Array(total).fill(65535);
  const rdQueue = new Int32Array(total);
  let rdH = 0;
  let rdT = 0;
  for (let i = 0; i < total; i++) {
    if (isRiverMask[i] === 1) {
      riverDist[i] = 0;
      rdQueue[rdT++] = i;
    }
  }
  while (rdH < rdT) {
    const idx = rdQueue[rdH++];
    const cx = idx % MAP_SIZE;
    const cz = (idx / MAP_SIZE) | 0;
    const nd = riverDist[idx] + 1;
    if (nd > 14) continue;
    const nbs = [[cx + 1, cz], [cx - 1, cz], [cx, cz + 1], [cx, cz - 1]];
    for (const [nx, nz] of nbs) {
      if (!inBounds(nx, nz, MAP_SIZE)) continue;
      const nIdx = nz * MAP_SIZE + nx;
      if (riverDist[nIdx] > nd) {
        riverDist[nIdx] = nd;
        rdQueue[rdT++] = nIdx;
      }
    }
  }

  // 海からの距離（oceanDist）BFS
  const oceanDist = new Uint16Array(total).fill(65535);
  const odQueue = new Int32Array(total);
  let odH = 0;
  let odT = 0;
  for (let i = 0; i < total; i++) {
    if (isOceanMask[i] === 1) {
      oceanDist[i] = 0;
      odQueue[odT++] = i;
    }
  }
  while (odH < odT) {
    const idx = odQueue[odH++];
    const cx = idx % MAP_SIZE;
    const cz = (idx / MAP_SIZE) | 0;
    const nd = oceanDist[idx] + 1;
    if (nd > 14) continue;
    const nbs = [[cx + 1, cz], [cx - 1, cz], [cx, cz + 1], [cx, cz - 1]];
    for (const [nx, nz] of nbs) {
      if (!inBounds(nx, nz, MAP_SIZE)) continue;
      const nIdx = nz * MAP_SIZE + nx;
      if (oceanDist[nIdx] > nd) {
        oceanDist[nIdx] = nd;
        odQueue[odT++] = nIdx;
      }
    }
  }

  // STEP 3: 指示書17のバイオーム割当
  // - 沼地は川・海から5〜10マス以内のみ（他には絶対に出ない）
  // - 川岸の沼地は塊状で最大30%以下（残りは建築可能な陸地・水源性の岩の配置候補）
  // - 海辺は砂と沼地が混ざらず、それぞれ別の塊として存在
  const tiles: TileData[] = new Array(total);
  const biomeCounts: Record<BiomeType, number> = {
    water: 0,
    swamp: 0,
    plains: 0,
    sand: 0,
    forest: 0,
    mountain: 0,
    snow: 0,
  };

  // 川岸候補を集め、クラスタースコア上位26%〜28%（<=30%厳守）を沼地候補に限定
  const riverBankBand: Array<{ idx: number; score: number }> = [];
  for (let z = 0; z < MAP_SIZE; z++) {
    for (let x = 0; x < MAP_SIZE; x++) {
      const idx = z * MAP_SIZE + x;
      if (isOceanMask[idx] || isRiverMask[idx]) continue;
      const rd = riverDist[idx];
      const h = height[idx];
      const sl = slope[idx];
      if (rd >= 1 && rd <= 8 && h >= SEA_LEVEL && h <= cfg.swampMaxHeight + 0.5 && sl <= 0.5) {
        const localRadius = 5 + Math.floor(perlin2D(x * 1.1, z * 1.1, 20, seed + 1237) * 5); // 5〜9マス
        if (rd <= localRadius) {
          const cluster =
            perlin2D(x * 1.0, z * 1.0, 14, seed + 1423) * 0.72 +
            perlin2D(x * 2.0, z * 2.0, 8, seed + 1571) * 0.28;
          riverBankBand.push({ idx, score: cluster });
        }
      }
    }
  }
  riverBankBand.sort((a, b) => b.score - a.score);
  const riverSwampAllowed = new Uint8Array(total);
  const maxRiverSwampCount = Math.floor(riverBankBand.length * 0.28); // 30%以下を厳守
  for (let i = 0; i < maxRiverSwampCount; i++) {
    if (riverBankBand[i].score >= 0.53) {
      riverSwampAllowed[riverBankBand[i].idx] = 1;
    }
  }

  for (let z = 0; z < MAP_SIZE; z++) {
    for (let x = 0; x < MAP_SIZE; x++) {
      const idx = z * MAP_SIZE + x;
      const h = height[idx];
      const sl = slope[idx];
      const rd = riverDist[idx];
      const od = oceanDist[idx];
      const m = moistField[idx];
      const p = plainsField[idx];
      const isRiver = isRiverMask[idx] === 1;
      const isSea = isOceanMask[idx] === 1 && !isRiver;

      let biome: BiomeType;
      let surface: SurfaceType;
      let buildable = false;

      if (isSea || isRiver || h <= 0.0) {
        biome = 'water';
        surface = 'water';
        buildable = false;
      } else if (h >= cfg.snowMinHeight) {
        biome = 'snow';
        surface = 'snow';
        buildable = false;
      } else if (h >= cfg.mountainMinHeight) {
        biome = 'mountain';
        surface = 'rock';
        buildable = h <= cfg.mountainMinHeight + 1.5 && sl <= 0.5;
      } else {
        const coastBandMax = 5 + Math.floor(perlin2D(x * 0.8, z * 0.8, 22, seed + 887) * 5); // 5〜9マス
        const inSeaBand = od >= 1 && od <= coastBandMax && h <= 1.5;
        // 海辺のゾーン分け（砂と沼地が混ざらず別々の塊になるよう排他的な領域ノイズで分離）
        const coastZone = perlin2D(x * 1.0, z * 1.0, 26, seed + 1789);

        if (inSeaBand && coastZone >= 0.60 && sl <= 0.5) {
          // 海辺の沼地クラスタ
          biome = 'swamp';
          surface = 'swamp';
          buildable = false;
        } else if (inSeaBand && coastZone <= 0.44) {
          // 海辺の砂浜クラスタ（沼地とは別塊）
          biome = 'sand';
          surface = 'sand';
          buildable = sl === 0;
        } else if (!inSeaBand && rd >= 1 && rd <= 10 && riverSwampAllowed[idx] === 1) {
          // 川岸の沼地クラスタ（全体30%以下）
          biome = 'swamp';
          surface = 'swamp';
          buildable = false;
        } else if (h >= 0.5 && h <= 6.0 && m > 0.48 && p < 0.62) {
          biome = 'forest';
          surface = 'forest';
          buildable = sl === 0;
        } else {
          biome = 'plains';
          surface = 'plains';
          buildable = sl === 0;
        }
      }

      biomeCounts[biome]++;
      tiles[idx] = {
        x,
        z,
        height: h,
        waterHeight: waterHeight[idx],
        riverFlow: riverFlow[idx],
        slope: sl,
        buildable,
        biome,
        surface,
        isRiver,
        waterKind: isRiver ? 'river' : isSea || h <= 0.0 ? 'sea' : 'none',
        isFord: false,
        moisture: m,
        buildingId: null,
        nationId: -1,
        hasDecor: false,
        road: 'none',
        roadNationId: -1,
        development: 0,
        resourceAmount: 0,
      };
    }
  }

  // 全バイオーム最小件数確認
  const minRequired: Record<BiomeType, number> = {
    water: 100,
    swamp: 15,
    plains: 400,
    sand: 15,
    forest: 250,
    mountain: 80,
    snow: 10,
  };
  for (const key of Object.keys(minRequired) as BiomeType[]) {
    if (biomeCounts[key] < minRequired[key]) {
      return null;
    }
  }

  const comp = computeLandComponents(tiles, MAP_SIZE);
  const mainComp = findMainConnectedComponent(comp);
  if (mainComp < 0) return null;

  const candidates = collectCapitalCandidatesInComponent(tiles, MAP_SIZE, comp, mainComp);
  if (candidates.length < cfg.requiredCapitalSpots) return null;

  let picked = greedySelectSpaced(
    candidates,
    [],
    cfg.requiredCapitalSpots,
    GAME_CONFIG.enemies.preferredMinDistance,
    rng
  );
  if (!picked) {
    picked = greedySelectSpaced(
      candidates,
      [],
      cfg.requiredCapitalSpots,
      GAME_CONFIG.enemies.fallbackMinDistance,
      rng
    );
  }
  if (!picked) return null;

  ensureSwampFarmsNearCapitals(
    tiles,
    MAP_SIZE,
    picked.map((p) => ({ x: p.x, z: p.z })),
    biomeCounts
  );

  // ver.0.30：隣接する平原同士で標高差1.0以上を作らない（最大0.5に平滑化）
  smoothAdjacentPlainsElevation(tiles, MAP_SIZE);

  return {
    size: MAP_SIZE,
    seed: seedStr,
    numericSeed: seed,
    tiles,
    rivers,
    biomeCounts,
    capitalSpots: picked.map((p) => ({ x: p.x, z: p.z })),
  };
}

/**
 * 仕様書18：どの国も領土内（宮廷中心から半径30マス）に農場(3×3)を2軒建てられる平らな沼地が存在するよう保証
 */
function ensureSwampFarmsNearCapitals(
  tiles: TileData[],
  size: number,
  capitalOrigins: Array<{ x: number; z: number }>,
  biomeCounts: Record<BiomeType, number>
): void {
  const capRadius = Math.max(8, (GAME_CONFIG.map.territoryRadius ?? 30) - 4);
  const usedOrigins: Array<{ ox: number; oz: number }> = [];

  for (const cap of capitalOrigins) {
    const cx = cap.x + 2;
    const cz = cap.z + 2;
    let foundCount = 0;

    // 1) 既存の平らな3×3沼地を確認
    const existingCenters: Array<{ x: number; z: number }> = [];
    for (let dz = -capRadius; dz <= capRadius - 2 && foundCount < 2; dz++) {
      for (let dx = -capRadius; dx <= capRadius - 2 && foundCount < 2; dx++) {
        const ox = cx + dx;
        const oz = cz + dz;
        if (ox < 3 || oz < 3 || ox + 3 > size - 3 || oz + 3 > size - 3) continue;
        if (Math.hypot(ox + 1.5 - cx, oz + 1.5 - cz) > capRadius) continue;
        if (existingCenters.some((e) => Math.abs(e.x - ox) < 4 && Math.abs(e.z - oz) < 4)) continue;
        let ok = true;
        let h0 = -1;
        for (let tz = oz; tz < oz + 3 && ok; tz++) {
          for (let tx = ox; tx < ox + 3 && ok; tx++) {
            const t = tiles[tz * size + tx];
            if (t.biome !== 'swamp' || t.isRiver || t.height < GAME_CONFIG.map.seaLevel) {
              ok = false;
              break;
            }
            if (h0 < 0) h0 = t.height;
            else if (Math.abs(t.height - h0) > 0.01) ok = false;
          }
        }
        if (ok) {
          foundCount++;
          existingCenters.push({ x: ox, z: oz });
          usedOrigins.push({ ox, oz });
        }
      }
    }

    // 2) 足りない分は領土内の平坦寄り非水域（宮廷5×5や他パッチと重複しない位置）を平らな沼地へ調整
    for (let need = foundCount; need < 2; need++) {
      let bestCandidate = null as { ox: number; oz: number; h: number; score: number } | null;
      for (let r = 7; r <= capRadius; r++) {
        for (let dz = -r; dz <= r; dz++) {
          for (let dx = -r; dx <= r; dx++) {
            if (Math.abs(dx) !== r && Math.abs(dz) !== r) continue;
            const ox = cx + dx - 1;
            const oz = cz + dz - 1;
            if (ox < 4 || oz < 4 || ox + 3 > size - 4 || oz + 3 > size - 4) continue;
            if (Math.hypot(ox + 1.5 - cx, oz + 1.5 - cz) > capRadius) continue;
            if (Math.hypot(ox + 1.5 - cx, oz + 1.5 - cz) < 6.0) continue;
            if (usedOrigins.some((u) => Math.abs(u.ox - ox) < 4 && Math.abs(u.oz - oz) < 4)) continue;
            // 他国の首都近辺も避ける
            if (capitalOrigins.some((oc) => Math.hypot(ox + 1.5 - (oc.x + 2), oz + 1.5 - (oc.z + 2)) < 6.5)) continue;

            let minH = Infinity;
            let maxH = -Infinity;
            let blocked = false;
            let waterNearbyBonus = 0;
            for (let tz = oz; tz < oz + 3 && !blocked; tz++) {
              for (let tx = ox; tx < ox + 3 && !blocked; tx++) {
                const t = tiles[tz * size + tx];
                if (t.biome === 'water' || t.isRiver || t.biome === 'snow' || t.height >= GAME_CONFIG.map.mountainMinHeight) {
                  blocked = true;
                  break;
                }
                if (t.height < minH) minH = t.height;
                if (t.height > maxH) maxH = t.height;
              }
            }
            if (blocked) continue;
            if (maxH - minH > 0.5) continue;

            // 川・海の近くかつ標高が低いほど沼地として自然
            for (const [nx, nz] of [[ox - 2, oz + 1], [ox + 4, oz + 1], [ox + 1, oz - 2], [ox + 1, oz + 4]]) {
              if (inBounds(nx, nz, size)) {
                const nt = tiles[nz * size + nx];
                if (nt.biome === 'water' || nt.isRiver || nt.biome === 'swamp') waterNearbyBonus += 2;
              }
            }
            const score = (maxH - minH) * 10 + minH * 2 + Math.abs(r - 13) * 0.25 - waterNearbyBonus;
            if (!bestCandidate || score < bestCandidate.score) {
              bestCandidate = { ox, oz, h: Math.max(GAME_CONFIG.map.seaLevel, minH), score };
            }
          }
        }
        if (bestCandidate && bestCandidate.score < 3.5) break;
      }

      if (bestCandidate) {
        const { ox, oz, h } = bestCandidate;
        usedOrigins.push({ ox, oz });
        for (let tz = oz; tz < oz + 3; tz++) {
          for (let tx = ox; tx < ox + 3; tx++) {
            const t = tiles[tz * size + tx];
            if (t.biome !== 'swamp') {
              biomeCounts[t.biome] = Math.max(0, biomeCounts[t.biome] - 1);
              biomeCounts.swamp++;
            }
            t.height = h;
            t.biome = 'swamp';
            t.surface = 'swamp';
            t.buildable = false;
            t.slope = 0;
          }
        }
        // 周囲の傾斜を再計算して急崖にならないよう緩やかに整える
        for (let tz = Math.max(1, oz - 1); tz <= Math.min(size - 2, oz + 3); tz++) {
          for (let tx = Math.max(1, ox - 1); tx <= Math.min(size - 2, ox + 3); tx++) {
            const t = tiles[tz * size + tx];
            const nH = tiles[(tz - 1) * size + tx].height;
            const sH = tiles[(tz + 1) * size + tx].height;
            const wH = tiles[tz * size + (tx - 1)].height;
            const eH = tiles[tz * size + (tx + 1)].height;
            t.slope = Math.max(
              Math.abs(t.height - nH),
              Math.abs(t.height - sH),
              Math.abs(t.height - wH),
              Math.abs(t.height - eH)
            );
          }
        }
      }
    }
  }
}

/**
 * 200×200マップ生成 v2（指示書17：川単調降下・迂回・緩傾斜拡幅・自然蛇行／沼地は川海5〜10マス以内・川岸30%以下・海辺の砂と沼地は別塊）
 */
export function generateMap(seedStr: string): MapData {
  const baseSeed = hashSeedString(seedStr || 'FLAME_AND_SPEAR');
  for (let attempt = 0; attempt < GAME_CONFIG.map.maxMapGenRetries; attempt++) {
    const derived = (baseSeed + Math.imul(attempt, 2654435761)) >>> 0;
    const map = generateSingleAttemptV2(seedStr, derived);
    if (map) {
      return map;
    }
  }
  // フォールバック：必ず5つの完全平地・全バイオーム・川・適切な沼地＆砂浜配置を返す
  return generateRelaxedFallbackV2(seedStr, (baseSeed ^ 0xc5c5c5c5) >>> 0);
}

function generateRelaxedFallbackV2(seedStr: string, seed: number): MapData {
  const base = generateRelaxedFallback(seedStr, seed);
  // フォールバックでも「沼地は川・海から5〜10マス以内のみ」を厳守
  const size = base.size;
  const total = size * size;
  const nearWater = new Uint16Array(total).fill(65535);
  const q = new Int32Array(total);
  let qh = 0;
  let qt = 0;
  for (let i = 0; i < total; i++) {
    const t = base.tiles[i];
    if (t.biome === 'water' || t.isRiver) {
      nearWater[i] = 0;
      q[qt++] = i;
    }
  }
  while (qh < qt) {
    const idx = q[qh++];
    const cx = idx % size;
    const cz = (idx / size) | 0;
    const nd = nearWater[idx] + 1;
    if (nd > 10) continue;
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = cx + dx;
      const nz = cz + dz;
      if (!inBounds(nx, nz, size)) continue;
      const nIdx = nz * size + nx;
      if (nearWater[nIdx] > nd) {
        nearWater[nIdx] = nd;
        q[qt++] = nIdx;
      }
    }
  }
  const counts: Record<BiomeType, number> = {
    water: 0, swamp: 0, plains: 0, sand: 0, forest: 0, mountain: 0, snow: 0,
  };
  for (let i = 0; i < total; i++) {
    const t = base.tiles[i];
    if (t.biome === 'swamp' && nearWater[i] > 10) {
      t.biome = 'plains';
      t.surface = 'plains';
      t.buildable = t.slope === 0;
    }
    counts[t.biome]++;
  }
  base.biomeCounts = counts;
  ensureSwampFarmsNearCapitals(base.tiles, size, base.capitalSpots, base.biomeCounts);
  smoothAdjacentPlainsElevation(base.tiles, size);
  return base;
}

function generateRelaxedFallback(seedStr: string, seed: number): MapData {
  const cfg = GAME_CONFIG.map;
  const MAP_SIZE = cfg.size;
  const coordScale = cfg.sourceSize / MAP_SIZE;
  const tiles: TileData[] = new Array(MAP_SIZE * MAP_SIZE);
  const rivers: Array<Array<{ x: number; z: number }>> = [];
  const biomeCounts: Record<BiomeType, number> = {
    water: 0,
    swamp: 0,
    plains: 0,
    sand: 0,
    forest: 0,
    mountain: 0,
    snow: 0,
  };

  const sc = MAP_SIZE / 100;
  for (let z = 0; z < MAP_SIZE; z++) {
    for (let x = 0; x < MAP_SIZE; x++) {
      const idx = z * MAP_SIZE + x;
      const sx = x * coordScale;
      const sz = z * coordScale;
      const dx = (x - 20 * sc) / (16 * sc);
      const dz = (z - 22 * sc) / (16 * sc);
      const peak = Math.max(0, 1 - (dx * dx + dz * dz)) * 9.5;
      const lx = (x - 86 * sc) / (16 * sc);
      const lz = (z - 84 * sc) / (16 * sc);
      const lake = Math.max(0, 1 - (lx * lx + lz * lz)) * 2.5;
      const m = perlin2D(sx + 310, sz + 90, 96, seed + 311);

      let h = snapHalf(Math.max(0.0, Math.min(cfg.maxHeight, 1.5 + peak - lake)));
      let biome: BiomeType = 'plains';
      let surface: SurfaceType = 'plains';
      if (h <= 0.0) {
        biome = 'water';
        surface = 'water';
      } else if (h >= cfg.snowMinHeight) {
        biome = 'snow';
        surface = 'snow';
      } else if (h >= cfg.mountainMinHeight) {
        biome = 'mountain';
        surface = 'rock';
      } else if (h <= 1.0 && x > 68 * sc && z > 66 * sc) {
        biome = 'swamp';
        surface = 'swamp';
      } else if (h <= 1.5 && Math.hypot(x - 86 * sc, z - 84 * sc) < 22 * sc) {
        biome = 'sand';
        surface = 'sand';
      } else if (m > 0.56) {
        biome = 'forest';
        surface = 'forest';
      }

      biomeCounts[biome]++;
      tiles[idx] = {
        x,
        z,
        height: h,
        waterHeight: h <= 0 ? cfg.seaLevel : 0,
        riverFlow: 0,
        slope: 0,
        buildable: biome !== 'water' && biome !== 'swamp' && biome !== 'snow',
        biome,
        surface,
        isRiver: false,
        waterKind: h <= 0 ? 'sea' : 'none',
        isFord: false,
        moisture: m,
        buildingId: null,
        nationId: -1,
        hasDecor: false,
        road: 'none',
        roadNationId: -1,
        development: 0,
        resourceAmount: 0,
      };
    }
  }

  // 蛇行し、下流に向かって幅が広がる河川（1〜3マス）を掘削
  const river: Array<{ x: number; z: number }> = [];
  const rStart = Math.round(24 * sc);
  const rEnd = Math.round(84 * sc);
  for (let i = rStart; i <= rEnd; i++) {
    const progress = (i - rStart) / Math.max(1, rEnd - rStart);
    const rx = i;
    const rz = Math.round(i + Math.sin(i * 0.2 / sc) * 6.5 * sc);
    const width = progress > 0.68 ? 3 : progress > 0.34 ? 2 : 1;
    for (let w = 0; w < width; w++) {
      const wz = rz + (w === 0 ? 0 : w === 1 ? 1 : -1);
      if (inBounds(rx, wz, MAP_SIZE)) {
        const t = tiles[wz * MAP_SIZE + rx];
        t.isRiver = true;
        t.waterKind = 'river';
        t.isFord = false;
        t.biome = 'water';
        t.surface = 'water';
        t.buildable = false;
        t.height = Math.max(cfg.seaLevel, Math.min(t.height, 1.5));
        t.waterHeight = t.height + 0.12;
      }
    }
    if (inBounds(rx, rz, MAP_SIZE)) {
      river.push({ x: rx, z: rz });
    }
  }
  rivers.push(river);

  // 5か所の完全平地を確保
  const spots = [
    { x: Math.round(46 * sc), z: Math.round(24 * sc) },
    { x: Math.round(18 * sc), z: Math.round(58 * sc) },
    { x: Math.round(64 * sc), z: Math.round(50 * sc) },
    { x: Math.round(44 * sc), z: Math.round(76 * sc) },
    { x: Math.round(74 * sc), z: Math.round(22 * sc) },
  ];
  for (const s of spots) {
    for (let dz = 0; dz < 5; dz++) {
      for (let dx = 0; dx < 5; dx++) {
        const tx = Math.min(MAP_SIZE - 1, s.x + dx);
        const tz = Math.min(MAP_SIZE - 1, s.z + dz);
        const t = tiles[tz * MAP_SIZE + tx];
        t.height = 1.5;
        t.biome = 'plains';
        t.surface = 'plains';
        t.isRiver = false;
        t.waterKind = 'none';
        t.buildable = true;
        t.slope = 0;
      }
    }
  }

  smoothAdjacentPlainsElevation(tiles, MAP_SIZE);

  return {
    size: MAP_SIZE,
    seed: seedStr,
    numericSeed: seed,
    tiles,
    rivers,
    biomeCounts,
    capitalSpots: spots,
  };
}

/**
 * プレイヤーの首都位置から、同じ陸路でつながり、41マス以上（無理なら35マス以上）離れた
 * 敵国の首都候補4か所を自動算出（すべて標高差0の完全平地）
 */
export function findEnemyCapitalOrigins(
  map: MapData,
  playerOriginX: number,
  playerOriginZ: number
): Array<{ x: number; z: number }> {
  const size = map.size;
  const capSize = GAME_CONFIG.buildings.capital.size;
  const half = Math.floor(capSize / 2);
  const playerCenter = { cx: playerOriginX + half, cz: playerOriginZ + half };

  const comp = computeLandComponents(map.tiles, size);
  let targetComp = comp[playerCenter.cz * size + playerCenter.cx];
  if (targetComp < 0) {
    targetComp = findMainConnectedComponent(comp);
  }

  const candidates = collectCapitalCandidatesInComponent(map.tiles, size, comp, targetComp);
  const rng = createRng(map.numericSeed ^ (playerOriginX * 73856093) ^ (playerOriginZ * 19349663));

  const count = GAME_CONFIG.enemies.count;
  let picked = greedySelectSpaced(
    candidates,
    [playerCenter],
    count,
    GAME_CONFIG.enemies.preferredMinDistance,
    rng
  );
  if (!picked) {
    picked = greedySelectSpaced(
      candidates,
      [playerCenter],
      count,
      GAME_CONFIG.enemies.fallbackMinDistance,
      rng
    );
  }
  if (!picked) {
    for (let dist = GAME_CONFIG.enemies.fallbackMinDistance - 2; dist >= 16; dist -= 3) {
      picked = greedySelectSpaced(candidates, [playerCenter], count, dist, rng);
      if (picked) break;
    }
  }

  if (picked) {
    return picked.map((p) => ({ x: p.x, z: p.z }));
  }

  return map.capitalSpots
    .filter((s) => Math.hypot(s.x - playerOriginX, s.z - playerOriginZ) > 10)
    .slice(0, count);
}

/**
 * 首都中心座標リストから統治範囲（半径20マス、重複時は近いほうの首都に所属）を全タイルへ割り当てる
 */
export function assignTerritories(map: MapData, nations: NationState[]): void {
  const r = GAME_CONFIG.map.territoryRadius;
  const rSq = r * r;

  for (let i = 0; i < map.tiles.length; i++) {
    const t = map.tiles[i];
    let bestNation = -1;
    let bestDistSq = rSq + 1e-6;
    for (let n = 0; n < nations.length; n++) {
      const nat = nations[n];
      const dx = t.x - nat.capitalCenterX;
      const dz = t.z - nat.capitalCenterZ;
      const dSq = dx * dx + dz * dz;
      if (dSq <= rSq && dSq < bestDistSq) {
        bestDistSq = dSq;
        bestNation = nat.id;
      }
    }
    t.nationId = bestNation;
  }
}

/**
 * ver.0.30：隣接する平原（plains）同士の標高差を 0.5 以下に保つ（1.0以上の段差を解消）
 * 0.5刻みのグリッド値を保ちつつ収束するまで反復平滑化する
 */
export function smoothAdjacentPlainsElevation(tiles: TileData[], size: number): void {
  const SEA_LEVEL = GAME_CONFIG.map.seaLevel;
  const MAX_DIFF = 0.5;
  const maxPasses = 48;
  for (let pass = 0; pass < maxPasses; pass++) {
    let changed = false;
    for (let z = 0; z < size; z++) {
      for (let x = 0; x < size; x++) {
        const idx = z * size + x;
        const a = tiles[idx];
        if (a.biome !== 'plains') continue;
        // 4近傍の平原同士を確認し、差が1.0以上なら高い方を0.5下げ、低い方を0.5上げず整合的に寄せる
        if (x + 1 < size) {
          const b = tiles[idx + 1];
          if (b.biome === 'plains') {
            const diff = a.height - b.height;
            if (Math.abs(diff) > MAX_DIFF + 1e-4) {
              const targetMid = snapHalf((a.height + b.height) * 0.5);
              if (diff > 0) {
                a.height = Math.max(SEA_LEVEL, Math.min(a.height - 0.5, targetMid + 0.5));
                if (a.height - b.height > MAX_DIFF + 1e-4) {
                  b.height = Math.max(SEA_LEVEL, a.height - 0.5);
                }
              } else {
                b.height = Math.max(SEA_LEVEL, Math.min(b.height - 0.5, targetMid + 0.5));
                if (b.height - a.height > MAX_DIFF + 1e-4) {
                  a.height = Math.max(SEA_LEVEL, b.height - 0.5);
                }
              }
              changed = true;
            }
          }
        }
        if (z + 1 < size) {
          const b = tiles[idx + size];
          if (b.biome === 'plains') {
            const diff = a.height - b.height;
            if (Math.abs(diff) > MAX_DIFF + 1e-4) {
              const targetMid = snapHalf((a.height + b.height) * 0.5);
              if (diff > 0) {
                a.height = Math.max(SEA_LEVEL, Math.min(a.height - 0.5, targetMid + 0.5));
                if (a.height - b.height > MAX_DIFF + 1e-4) {
                  b.height = Math.max(SEA_LEVEL, a.height - 0.5);
                }
              } else {
                b.height = Math.max(SEA_LEVEL, Math.min(b.height - 0.5, targetMid + 0.5));
                if (b.height - a.height > MAX_DIFF + 1e-4) {
                  a.height = Math.max(SEA_LEVEL, b.height - 0.5);
                }
              }
              changed = true;
            }
          }
        }
      }
    }
    if (!changed) break;
  }

  // 平滑化した平原タイルの slope / buildable を再計算
  for (let z = 0; z < size; z++) {
    for (let x = 0; x < size; x++) {
      const idx = z * size + x;
      const t = tiles[idx];
      let maxDiff = 0;
      if (x > 0) maxDiff = Math.max(maxDiff, Math.abs(t.height - tiles[idx - 1].height));
      if (x < size - 1) maxDiff = Math.max(maxDiff, Math.abs(t.height - tiles[idx + 1].height));
      if (z > 0) maxDiff = Math.max(maxDiff, Math.abs(t.height - tiles[idx - size].height));
      if (z < size - 1) maxDiff = Math.max(maxDiff, Math.abs(t.height - tiles[idx + size].height));
      t.slope = maxDiff;
      if (t.biome === 'plains' || t.biome === 'forest' || t.biome === 'sand') {
        t.buildable = maxDiff === 0;
      }
    }
  }
}


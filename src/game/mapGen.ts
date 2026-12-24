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
  // STEP 1: ベース地形生成（緩やかなパーリンノイズ＋控えめなリッジ変形）
  // =====================================================================
  const ang1 = hash2D(3, 7, seed) * Math.PI;
  const ang2 = ang1 + 0.85 + hash2D(11, 17, seed) * 0.65;
  const c1 = Math.cos(ang1);
  const s1 = Math.sin(ang1);
  const c2 = Math.cos(ang2);
  const s2 = Math.sin(ang2);

  const seaAngle = hash2D(29, 43, seed) * Math.PI * 2;
  const seaDx = Math.cos(seaAngle);
  const seaDz = Math.sin(seaAngle);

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
      const warpX = tsx + (perlin2D(tsx + 40, tsz + 15, 96, seed + 131) - 0.5) * 32;
      const warpZ = tsz + (perlin2D(tsx + 190, tsz + 75, 96, seed + 173) - 0.5) * 32;

      const u1 = warpX * c1 - warpZ * s1;
      const v1 = warpX * s1 + warpZ * c1;
      const ridge1 = 1.0 - Math.abs(perlin2D(u1 * 0.82 + 120, v1 * 1.45 + 120, 74, seed + 201) * 2.0 - 1.0);

      const u2 = warpX * c2 - warpZ * s2;
      const v2 = warpX * s2 + warpZ * c2;
      const ridge2 = 1.0 - Math.abs(perlin2D(u2 * 1.05 + 40, v2 * 1.45 + 200, 42, seed + 257) * 2.0 - 1.0);

      const detailRidge =
        1.0 - Math.abs(perlin2D(warpX * 1.35 + 80, warpZ * 1.35 + 160, 26, seed + 293) * 2.0 - 1.0);

      // 仕様書13：山の数と規模をおよそ2倍にするための追加峰ノイズ
      const peakCluster = Math.max(
        0,
        perlin2D(tsx * 1.45 + 150, tsz * 1.45 + 80, 48, seed + 613) * 1.0 - 0.44
      );
      const peakBoost = Math.pow(peakCluster / 0.56, 1.45) * 0.24;

      const nx = (x - MAP_SIZE * 0.5) / (MAP_SIZE * 0.5);
      const nz = (z - MAP_SIZE * 0.5) / (MAP_SIZE * 0.5);
      const seaProj = nx * seaDx + nz * seaDz;
      const edgeDist = Math.hypot(nx, nz);
      const seaDrop = Math.max(0, seaProj - 0.22) * 0.36 + Math.max(0, edgeDist - 0.84) * 0.28;
      const basinGuard = Math.max(0, 0.48 - Math.hypot(nx * 1.02, nz * 1.02)) * 0.12;

      const passVal = perlin2D(tsx + 260, tsz + 170, 80, seed + 307);
      const passCut = Math.max(0, 0.40 - passVal) * 0.08;

      const rVal =
        e * 0.56 +
        Math.pow(ridge1, 1.9) * 0.28 +
        Math.pow(ridge2, 2.1) * 0.14 +
        Math.pow(detailRidge, 2.4) * 0.04 +
        peakBoost +
        basinGuard -
        seaDrop -
        passCut;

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

  // 海水面クォンタイル閾値調整
  const rawSpan = Math.max(0.001, maxRaw - minRaw);
  const hist = new Uint32Array(256);
  for (let i = 0; i < total; i++) {
    const bin = Math.min(255, Math.max(0, Math.floor(((rawField[i] - minRaw) / rawSpan) * 255)));
    hist[bin]++;
  }
  const targetSeaRatio = cfg.seaRatioBase + hash2D(71, 103, seed) * cfg.seaRatioJitter;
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
  const seaNorm = Math.max(0.12, Math.min(0.62, (seaBin + 0.5) / 256));

  // 仕様書13：山を約2倍の規模・数にしつつ、中腹は緩やかで建築可能・頂上のみ急峻（雪山）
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
        if (lt < 0.24) {
          height[i] = 0.5;
        } else if (lt < 0.39) {
          height[i] = 1.0;
        } else if (lt < 0.50) {
          height[i] = 1.5;
        } else if (lt < 0.58) {
          height[i] = 2.0;
        } else {
          const mt = (lt - 0.58) / 0.42;
          // 中腹（mt < 0.6）は緩やかに上がり、山頂（mt >= 0.6）で急峻に雪山へ到達
          const curve = mt < 0.6 ? Math.pow(mt / 0.6, 1.25) * 0.52 : 0.52 + Math.pow((mt - 0.6) / 0.4, 1.75) * 0.48;
          let h = 2.0 + curve * (MAX_ELEVATION - 2.0);
          if (h > 4.5) {
            const altT = Math.min(1.0, (h - 4.5) / Math.max(1.0, MAX_ELEVATION - 4.5));
            const gentleCrag = perlin2D(tsx, tsz, 24, seed + 701) * 2.0 - 1.0;
            h = Math.max(4.0, Math.min(MAX_ELEVATION, h + gentleCrag * 0.55 * altT));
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
 * 100×100マップ生成（6バイオーム＋砂浜＋河川＋完全平地な首都候補5か所＋陸路接続を保証）
 */
export function generateMap(seedStr: string): MapData {
  const baseSeed = hashSeedString(seedStr || 'TATKAI');
  for (let attempt = 0; attempt < GAME_CONFIG.map.maxMapGenRetries; attempt++) {
    const derived = (baseSeed + Math.imul(attempt, 2654435761)) >>> 0;
    const map = generateSingleAttempt(seedStr, derived);
    if (map) {
      return map;
    }
  }
  // フォールバック：必ず5つの完全平地・6バイオーム・河川を含むマップを返す
  return generateRelaxedFallback(seedStr, (baseSeed ^ 0xa5a5a5a5) >>> 0);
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

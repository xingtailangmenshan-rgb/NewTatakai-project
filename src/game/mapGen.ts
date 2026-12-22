import { GAME_CONFIG, type BiomeType } from './config';
import { createRng, hashSeedString, PerlinNoise2D } from './noise';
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

/** 特定の5×5敷地が首都を置ける平地か判定 */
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

/** 隣との高低差0.5以内で陸路移動可能か判定（河川は浅瀬で渡れる） */
export function isTileWalkableForRoute(t: TileData): boolean {
  if (t.isFord) return true;
  if (t.isRiver) return true; // 河川は浅瀬で渡れる仕様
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
          // 河川マスの浅瀬渡りは高さ差を緩やかに許容（川岸と接続しやすくする）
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
  // 2マス刻みで高速にスキャン（100×100なら十分緻密）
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

  // シャッフルして多様性を出す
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

function generateSingleAttempt(seedStr: string, attemptSeed: number): MapData | null {
  const { size, waterLevel, swampMaxHeight, mountainMinHeight, snowMinHeight, maxHeight } =
    GAME_CONFIG.map;
  const rng = createRng(attemptSeed);
  const elevNoise = new PerlinNoise2D(attemptSeed ^ 0x13579bdf);
  const ridgeNoise = new PerlinNoise2D(attemptSeed ^ 0x2468ace1);
  const moistureNoise = new PerlinNoise2D(attemptSeed ^ 0x55aa33cc);
  const forestNoise = new PerlinNoise2D(attemptSeed ^ 0x9966aa55);

  const tiles: TileData[] = new Array(size * size);
  const rawHeights = new Float32Array(size * size);
  const moistureArr = new Float32Array(size * size);

  // 2つの山岳峰を配置して雪山と河川の源流が確実に出るようにする
  const peakAngle = rng() * Math.PI * 2;
  const peak1X = size * (0.5 + Math.cos(peakAngle) * 0.24);
  const peak1Z = size * (0.5 + Math.sin(peakAngle) * 0.24);
  const peak2X = size * (0.5 + Math.cos(peakAngle + Math.PI * 0.85) * 0.26);
  const peak2Z = size * (0.5 + Math.sin(peakAngle + Math.PI * 0.85) * 0.26);

  // 水域（湖・入り江）を片側に寄せて6バイオームのバランスを美しくする
  const lakeAngle = peakAngle + Math.PI * (0.42 + rng() * 0.16);
  const lakeX = size * (0.5 + Math.cos(lakeAngle) * 0.34);
  const lakeZ = size * (0.5 + Math.sin(lakeAngle) * 0.34);

  const offsetX = rng() * 1000;
  const offsetZ = rng() * 1000;

  for (let z = 0; z < size; z++) {
    for (let x = 0; x < size; x++) {
      const idx = z * size + x;
      const nx = x / size;
      const nz = z / size;

      // パーリンノイズ + リッジ変形
      const base = elevNoise.fbm(nx * 3.8 + offsetX, nz * 3.8 + offsetZ, 4);
      const ridge = ridgeNoise.ridged(nx * 4.4 + offsetX * 0.5, nz * 4.4 + offsetZ * 0.5, 4);
      const detail = elevNoise.fbm(nx * 10 + offsetX * 0.2, nz * 10 + offsetZ * 0.2, 2);

      // 2峰と谷・湖の誘導
      const dPeak1 = Math.hypot(x - peak1X, z - peak1Z) / (size * 0.26);
      const dPeak2 = Math.hypot(x - peak2X, z - peak2Z) / (size * 0.22);
      const peakLift =
        Math.max(0, 1 - dPeak1 * dPeak1) * 5.2 + Math.max(0, 1 - dPeak2 * dPeak2) * 4.0;

      const dLake = Math.hypot(x - lakeX, z - lakeZ) / (size * 0.24);
      const lakeDip = Math.max(0, 1 - dLake * dLake) * 2.8;

      // 外周を緩やかに海・低地にして自然な島感と水辺を確保
      const edgeDist = Math.min(x, z, size - 1 - x, size - 1 - z) / (size * 0.14);
      const edgeDrop = edgeDist < 1 ? (1 - edgeDist) * (1 - edgeDist) * 2.4 : 0;

      let h = 1.6 + base * 3.1 + ridge * 2.3 + (detail - 0.5) * 0.8 + peakLift - lakeDip - edgeDrop;
      h = Math.max(0.5, Math.min(maxHeight, h));
      rawHeights[idx] = h;

      const m = moistureNoise.fbm(nx * 4.2 + offsetZ * 0.7, nz * 4.2 + offsetX * 0.7, 3);
      moistureArr[idx] = m;
    }
  }

  // 軽いスムージングで広めの平地（首都候補地）が生まれやすくする
  const smoothHeights = new Float32Array(size * size);
  for (let z = 0; z < size; z++) {
    for (let x = 0; x < size; x++) {
      let sum = rawHeights[z * size + x] * 4;
      let w = 4;
      if (x > 0) { sum += rawHeights[z * size + (x - 1)]; w++; }
      if (x < size - 1) { sum += rawHeights[z * size + (x + 1)]; w++; }
      if (z > 0) { sum += rawHeights[(z - 1) * size + x]; w++; }
      if (z < size - 1) { sum += rawHeights[(z + 1) * size + x]; w++; }
      smoothHeights[z * size + x] = snapHalf(sum / w);
    }
  }

  // 河川の源流を自動検出して下流へ経路計算
  const headwaters: Array<{ x: number; z: number; h: number }> = [];
  for (let z = 6; z < size - 6; z += 4) {
    for (let x = 6; x < size - 6; x += 4) {
      const h = smoothHeights[z * size + x];
      if (h >= GAME_CONFIG.map.riverHeadwaterMinHeight) {
        headwaters.push({ x, z, h: h + rng() * 0.4 });
      }
    }
  }
  headwaters.sort((a, b) => b.h - a.h);

  const targetRiverCount =
    GAME_CONFIG.map.riverCountMin +
    Math.floor(rng() * (GAME_CONFIG.map.riverCountMax - GAME_CONFIG.map.riverCountMin + 1));
  const rivers: Array<Array<{ x: number; z: number }>> = [];
  const riverMask = new Uint8Array(size * size);
  const fordMask = new Uint8Array(size * size);
  const chosenSources: Array<{ x: number; z: number }> = [];

  for (const cand of headwaters) {
    if (rivers.length >= targetRiverCount) break;
    let tooClose = false;
    for (const s of chosenSources) {
      if (Math.hypot(cand.x - s.x, cand.z - s.z) < 18) {
        tooClose = true;
        break;
      }
    }
    if (tooClose) continue;

    // 下り坂を辿りながら水域またはマップ端へ
    const path: Array<{ x: number; z: number }> = [];
    const visited = new Uint8Array(size * size);
    let cx = cand.x;
    let cz = cand.z;
    let curH = smoothHeights[cz * size + cx];
    let lastDx = 0;
    let lastDz = 0;

    for (let step = 0; step < 180; step++) {
      path.push({ x: cx, z: cz });
      visited[cz * size + cx] = 1;
      if (smoothHeights[cz * size + cx] <= waterLevel) break;
      if (cx <= 1 || cz <= 1 || cx >= size - 2 || cz >= size - 2) break;
      if (step > 4 && riverMask[cz * size + cx] === 1) break; // 他河川に合流

      let bestX = -1;
      let bestZ = -1;
      let bestScore = Infinity;

      for (let dz = -1; dz <= 1; dz++) {
        for (let dx = -1; dx <= 1; dx++) {
          if (dx === 0 && dz === 0) continue;
          if (Math.abs(dx) + Math.abs(dz) === 2) continue; // 4近傍で自然な連続河川にする
          const nx = cx + dx;
          const nz = cz + dz;
          if (!inBounds(nx, nz, size)) continue;
          const nIdx = nz * size + nx;
          if (visited[nIdx]) continue;
          const nh = smoothHeights[nIdx];
          // 方向維持ボーナス + 湖・端へのわずかな引力 + ノイズで蛇行
          const momentum = dx === lastDx && dz === lastDz ? -0.18 : 0;
          const toLake =
            (Math.hypot(nx - lakeX, nz - lakeZ) - Math.hypot(cx - lakeX, cz - lakeZ)) * 0.14;
          const jitter = (rng() - 0.5) * 0.35;
          const score = nh + momentum + toLake + jitter;
          if (score < bestScore) {
            bestScore = score;
            bestX = nx;
            bestZ = nz;
          }
        }
      }

      if (bestX === -1) break;
      const nh = smoothHeights[bestZ * size + bestX];
      if (nh > curH + 0.5) {
        // 行き止まり盆地は浅く削って進む
        curH = Math.max(waterLevel, curH - 0.5);
      } else {
        curH = nh;
      }
      lastDx = bestX - cx;
      lastDz = bestZ - cz;
      cx = bestX;
      cz = bestZ;
    }

    if (path.length >= GAME_CONFIG.map.riverMinLength) {
      chosenSources.push({ x: cand.x, z: cand.z });
      rivers.push(path);
      let prevH = smoothHeights[path[0].z * size + path[0].x];
      for (let i = 0; i < path.length; i++) {
        const pt = path[i];
        const pIdx = pt.z * size + pt.x;
        riverMask[pIdx] = 1;
        // 河川が下り坂になるよう高さを整える（0.5刻み）
        const nextH = Math.min(prevH, Math.max(waterLevel, smoothHeights[pIdx]));
        smoothHeights[pIdx] = snapHalf(nextH);
        prevH = nextH;
        // 一定間隔で浅瀬（フォード）を設けて陸路が渡れることを明示
        if (i > 4 && i < path.length - 2 && i % 7 === 0) {
          fordMask[pIdx] = 1;
        }
      }
    }
  }

  // 河川が1本もできない地形は作り直し
  if (rivers.length === 0) {
    return null;
  }

  // 河川周囲の湿度を上げて森林や沼地を自然に発生させる
  for (const r of rivers) {
    for (const pt of r) {
      for (let dz = -4; dz <= 4; dz++) {
        for (let dx = -4; dx <= 4; dx++) {
          const nx = pt.x + dx;
          const nz = pt.z + dz;
          if (!inBounds(nx, nz, size)) continue;
          const dist = Math.hypot(dx, dz);
          if (dist <= 4) {
            const idx = nz * size + nx;
            moistureArr[idx] = Math.min(1, moistureArr[idx] + (1 - dist / 4) * 0.28);
          }
        }
      }
    }
  }

  // バイオーム割り当て
  const biomeCounts: Record<BiomeType, number> = {
    water: 0,
    swamp: 0,
    plains: 0,
    forest: 0,
    mountain: 0,
    snow: 0,
  };

  for (let z = 0; z < size; z++) {
    for (let x = 0; x < size; x++) {
      const idx = z * size + x;
      const h = smoothHeights[idx];
      const m = moistureArr[idx];
      const f = forestNoise.fbm((x / size) * 7 + offsetX * 0.3, (z / size) * 7 + offsetZ * 0.3, 3);
      const isRiver = riverMask[idx] === 1;
      const isFord = fordMask[idx] === 1;

      let biome: BiomeType;
      if (h <= waterLevel) {
        biome = 'water';
      } else if (h >= snowMinHeight) {
        biome = 'snow';
      } else if (h >= mountainMinHeight) {
        biome = 'mountain';
      } else if (h <= swampMaxHeight && m > 0.54 && !isRiver) {
        biome = 'swamp';
      } else if (m > 0.47 && f > 0.49 && !isRiver) {
        biome = 'forest';
      } else {
        biome = 'plains';
      }

      biomeCounts[biome]++;
      tiles[idx] = {
        x,
        z,
        height: h,
        biome,
        isRiver,
        isFord,
        moisture: m,
        buildingId: null,
        nationId: -1,
        hasDecor: false,
      };
    }
  }

  // 6種類すべてのバイオームが現れているか確認
  const minRequired: Record<BiomeType, number> = {
    water: 60,
    swamp: 25,
    plains: 400,
    forest: 250,
    mountain: 120,
    snow: 20,
  };
  for (const key of Object.keys(minRequired) as BiomeType[]) {
    if (biomeCounts[key] < minRequired[key]) {
      return null;
    }
  }

  // 陸路で接続された最大領域を求め、首都を置ける平地が5か所以上取れるか確認
  const comp = computeLandComponents(tiles, size);
  const mainComp = findMainConnectedComponent(comp);
  if (mainComp < 0) return null;

  const candidates = collectCapitalCandidatesInComponent(tiles, size, comp, mainComp);
  if (candidates.length < GAME_CONFIG.map.requiredCapitalSpots) {
    return null;
  }

  // 41マス以上（ダメなら35マス以上）離して5か所取れるかも事前検証
  let picked = greedySelectSpaced(
    candidates,
    [],
    GAME_CONFIG.map.requiredCapitalSpots,
    GAME_CONFIG.enemies.preferredMinDistance,
    rng
  );
  if (!picked) {
    picked = greedySelectSpaced(
      candidates,
      [],
      GAME_CONFIG.map.requiredCapitalSpots,
      GAME_CONFIG.enemies.fallbackMinDistance,
      rng
    );
  }
  if (!picked) {
    return null;
  }

  return {
    size,
    seed: seedStr,
    numericSeed: attemptSeed,
    tiles,
    rivers,
    biomeCounts,
    capitalSpots: picked.map((p) => ({ x: p.x, z: p.z })),
  };
}

/**
 * 100×100マップ生成（6バイオーム＋河川＋首都候補5か所＋陸路接続を保証）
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

  // 万一のフォールバック：条件を緩めて必ず返す
  const fallbackSeed = (baseSeed ^ 0xa5a5a5a5) >>> 0;
  const fallback = generateRelaxedFallback(seedStr, fallbackSeed);
  return fallback;
}

function generateRelaxedFallback(seedStr: string, seed: number): MapData {
  const { size, waterLevel, swampMaxHeight, mountainMinHeight, snowMinHeight } = GAME_CONFIG.map;
  const noise = new PerlinNoise2D(seed);
  const ridgeNoise = new PerlinNoise2D(seed ^ 0x12345678);
  const tiles: TileData[] = new Array(size * size);
  const rivers: Array<Array<{ x: number; z: number }>> = [];
  const biomeCounts: Record<BiomeType, number> = {
    water: 0,
    swamp: 0,
    plains: 0,
    forest: 0,
    mountain: 0,
    snow: 0,
  };

  for (let z = 0; z < size; z++) {
    for (let x = 0; x < size; x++) {
      const idx = z * size + x;
      const dx = (x - 22) / 18;
      const dz = (z - 22) / 18;
      const peak = Math.max(0, 1 - (dx * dx + dz * dz)) * 6.5;
      const lx = (x - 86) / 16;
      const lz = (z - 84) / 16;
      const lake = Math.max(0, 1 - (lx * lx + lz * lz)) * 3.0;
      const n = noise.fbm(x * 0.04, z * 0.04, 3);
      const r = ridgeNoise.ridged(x * 0.035, z * 0.035, 3);
      let h = snapHalf(Math.max(0.5, Math.min(9.0, 2.2 + n * 1.4 + r * 1.2 + peak - lake)));
      let biome: BiomeType = 'plains';
      if (h <= waterLevel) biome = 'water';
      else if (h >= snowMinHeight) biome = 'snow';
      else if (h >= mountainMinHeight) biome = 'mountain';
      else if (h <= swampMaxHeight && x > 66 && z > 66) biome = 'swamp';
      else if (n > 0.56) biome = 'forest';

      biomeCounts[biome]++;
      tiles[idx] = {
        x,
        z,
        height: h,
        biome,
        isRiver: false,
        isFord: false,
        moisture: n,
        buildingId: null,
        nationId: -1,
        hasDecor: false,
      };
    }
  }

  // 斜めに流れる河川を1本掘る
  const river: Array<{ x: number; z: number }> = [];
  for (let i = 24; i <= 84; i++) {
    const rx = i;
    const rz = Math.round(i + Math.sin(i * 0.14) * 5);
    if (inBounds(rx, rz, size)) {
      const t = tiles[rz * size + rx];
      t.isRiver = true;
      t.isFord = i % 7 === 0;
      t.height = Math.max(waterLevel, Math.min(t.height, 2.5));
      river.push({ x: rx, z: rz });
    }
  }
  rivers.push(river);

  return {
    size,
    seed: seedStr,
    numericSeed: seed,
    tiles,
    rivers,
    biomeCounts,
    capitalSpots: [
      { x: 45, z: 25 },
      { x: 18, z: 58 },
      { x: 65, z: 52 },
      { x: 44, z: 76 },
      { x: 74, z: 24 },
    ],
  };
}

/**
 * プレイヤーの首都位置から、同じ陸路でつながり、41マス以上（無理なら35マス以上）離れた
 * 敵国の首都候補4か所を自動算出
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
  // まずは41マス以上を試す
  let picked = greedySelectSpaced(
    candidates,
    [playerCenter],
    count,
    GAME_CONFIG.enemies.preferredMinDistance,
    rng
  );
  // 無理な地形なら35マスまで段階的に縮める
  if (!picked) {
    picked = greedySelectSpaced(
      candidates,
      [playerCenter],
      count,
      GAME_CONFIG.enemies.fallbackMinDistance,
      rng
    );
  }
  // それでも足りない極端な場合の最善探索（段階緩和）
  if (!picked) {
    for (let dist = GAME_CONFIG.enemies.fallbackMinDistance - 2; dist >= 16; dist -= 3) {
      picked = greedySelectSpaced(candidates, [playerCenter], count, dist, rng);
      if (picked) break;
    }
  }

  if (picked) {
    return picked.map((p) => ({ x: p.x, z: p.z }));
  }

  // 最終安全策：事前計算したcapitalSpotsから選ぶ
  return map.capitalSpots
    .filter((s) => Math.hypot(s.x - playerOriginX, s.z - playerOriginZ) > 10)
    .slice(0, count);
}

/**
 * 首都中心座標リストから統治範囲（半径20マス、重複時は近いほうの首都に所属）を全タイルへ割り当てる
 */
export function assignTerritories(map: MapData, nations: NationState[]): void {
  const size = map.size;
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
  void size;
}

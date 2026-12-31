import { GAME_CONFIG } from './config';
import type { MapData, TileData } from './types';

/**
 * 仕様書5：A*経路探索
 * - 水の上は徒歩不可（橋の上のみ通行可能）
 * - 道と橋を優先的に選択（コスト割引）
 * - 建物は回避（目的地または出発地が建物マス・兵舎庭の場合は許可）
 * - 高低差0.5以下のみ移動可（橋の上は隣接段差1.0まで許容）
 */

export interface PathNode {
  tx: number;
  tz: number;
  wx: number;
  wz: number;
}

export interface FindPathOptions {
  allowBuildingIds?: Set<string>;
  canEnterBuildingTile?: (buildingId: string, tx: number, tz: number) => boolean;
  canCrossTileEdge?: (fromTx: number, fromTz: number, toTx: number, toTz: number) => boolean;
  isTileBlocked?: (tx: number, tz: number) => boolean;
  /** 迂回不能時の突破探索用：通って壊す敵国建物に高いコストを返す */
  getBreachCost?: (buildingId: string, tx: number, tz: number) => number | null;
  /** 一部のみ通行可能な建物タイルなどで、タイル中心ではなく実際の通行可能サブセル座標を返す */
  getNodeWorldPos?: (tx: number, tz: number) => { wx: number; wz: number } | null;
  maxExpanded?: number;
  maxRange?: number;
  fallbackToClosest?: boolean;
  /** trueの場合、道・橋・門および許可された目的地・出発地建物のみ通行可（荷運び輸送用） */
  roadOnly?: boolean;
  /** 建物IDが城門か判定（roadOnly時の通過許可に使用） */
  isGateBuilding?: (buildingId: string) => boolean;
  /** roadOnly時でも許可された建物から2マス以内の移行用タイルは通行可能とする */
  isNearAllowedBuilding?: (tx: number, tz: number) => boolean;
  /** ver.0.29：1時間停滞時の2番目に短い別ルート探索用に高コスト化するタイルindex集合 */
  penalizedIndices?: Set<number>;
  penalizedMultiplier?: number;
}

export interface PathResult {
  reachable: boolean;
  path: PathNode[];
  reason?: string;
}

export function isTileWalkableBase(t: TileData): boolean {
  if (t.road === 'bridge') return true;
  if (t.isRiver || t.biome === 'water') return false;
  return true;
}

export function isRoadNetworkTile(
  t: TileData,
  options?: Pick<FindPathOptions, 'allowBuildingIds' | 'canEnterBuildingTile' | 'isGateBuilding'>
): boolean {
  if (t.road === 'road' || t.road === 'bridge') return true;
  if (t.buildingId !== null) {
    if (options?.isGateBuilding && options.isGateBuilding(t.buildingId)) {
      return !options.canEnterBuildingTile || options.canEnterBuildingTile(t.buildingId, t.x, t.z);
    }
    if (options?.allowBuildingIds?.has(t.buildingId)) {
      return !options.canEnterBuildingTile || options.canEnterBuildingTile(t.buildingId, t.x, t.z);
    }
  }
  return false;
}

/** タイルが経路通行可能か判定（建物の3×3サブセル定義・専用道規制と共通） */
export function isTilePassable(
  t: TileData,
  allowBuildingIds?: Set<string>,
  canEnterBuildingTile?: (buildingId: string, tx: number, tz: number) => boolean,
  isTileBlocked?: (tx: number, tz: number) => boolean,
  getBreachCost?: (buildingId: string, tx: number, tz: number) => number | null,
  roadOnly?: boolean,
  isGateBuilding?: (buildingId: string) => boolean,
  isNearAllowedBuilding?: (tx: number, tz: number) => boolean
): boolean {
  if (!isTileWalkableBase(t)) return false;
  if (isTileBlocked && isTileBlocked(t.x, t.z)) return false;
  if (roadOnly) {
    if (t.road === 'road' || t.road === 'bridge') {
      if (t.buildingId === null) return true;
    } else if (t.buildingId === null) {
      if (isNearAllowedBuilding && isNearAllowedBuilding(t.x, t.z)) {
        return true;
      }
      return false;
    }
    // 建物タイルは許可された積荷元/荷下ろし先・城門のみ通行可
    if (t.buildingId !== null) {
      const allowed =
        (allowBuildingIds && allowBuildingIds.has(t.buildingId)) ||
        (isGateBuilding ? isGateBuilding(t.buildingId) : false);
      if (!allowed) {
        return false;
      }
      return canEnterBuildingTile ? canEnterBuildingTile(t.buildingId, t.x, t.z) : true;
    }
    return true;
  }
  if (t.buildingId !== null) {
    if (allowBuildingIds && allowBuildingIds.has(t.buildingId)) {
      if (canEnterBuildingTile) {
        if (canEnterBuildingTile(t.buildingId, t.x, t.z)) return true;
        return getBreachCost ? getBreachCost(t.buildingId, t.x, t.z) !== null : false;
      }
      return true;
    }
    if (canEnterBuildingTile && canEnterBuildingTile(t.buildingId, t.x, t.z)) {
      return true;
    }
    if (getBreachCost && getBreachCost(t.buildingId, t.x, t.z) !== null) {
      return true;
    }
    return false;
  }
  return true;
}

export function computeFallDamage(dropHeight: number): number {
  const minDrop = GAME_CONFIG.economy.fallDamageMinDrop ?? 3.0;
  if (dropHeight < minDrop - 1e-4) return 0;
  const d3 = GAME_CONFIG.economy.fallDamageAt3 ?? 10;
  const d6 = GAME_CONFIG.economy.fallDamageAt6 ?? 80;
  const raw = d3 + (dropHeight - 3.0) * ((d6 - d3) / 3.0);
  return Math.max(1, Math.round(raw));
}

function getMaxClimbStep(from: TileData, to: TileData): number {
  if (from.road === 'bridge' || to.road === 'bridge') {
    return 1.25;
  }
  return GAME_CONFIG.map.maxStepForLandRoute + 0.05;
}

/**
 * 崖下への降下時に「落ちた先から元の大地/高さへ自力で戻れるか」を限定BFSで検証する（孤立穴への落下防止）
 */
// ver.0.32：崖降下後の帰還可能判定をゼロGCのスタンプBFS＋キャッシュで高速化
let _retBufSize = 0;
let _retVisited = new Uint32Array(0);
let _retQueue = new Int32Array(256);
let _retStamp = 1;
const _globalReturnCache = new Map<number, boolean>();

// ver.0.34：水域・橋の連結領域（Land Island Component）グリッドによる O(1) 到達不能判定
let _islandBufSize = 0;
let _islandGrid = new Uint16Array(0);
let _islandQueue = new Int32Array(0);
let _islandDirty = true;
let _islandMapRef: MapData | null = null;

export function markLandIslandsDirty(): void {
  _islandDirty = true;
}

function ensureLandIslandGrid(map: MapData): Uint16Array {
  const size = map.size;
  const total = size * size;
  if (!_islandDirty && _islandMapRef === map && _islandBufSize === total) {
    return _islandGrid;
  }
  if (_islandBufSize < total) {
    _islandBufSize = total;
    _islandGrid = new Uint16Array(total);
    _islandQueue = new Int32Array(total);
  } else {
    _islandGrid.fill(0);
  }
  let nextRegionId = 1;
  for (let i = 0; i < total; i++) {
    if (_islandGrid[i] !== 0) continue;
    const t0 = map.tiles[i];
    if (!isTileWalkableBase(t0)) continue;
    const rid = nextRegionId < 65534 ? nextRegionId++ : 65534;
    let head = 0;
    let tail = 0;
    _islandGrid[i] = rid;
    _islandQueue[tail++] = i;
    while (head < tail) {
      const cur = _islandQueue[head++];
      const cx = cur % size;
      const cz = (cur / size) | 0;
      for (let dz = -1; dz <= 1; dz++) {
        const nz = cz + dz;
        if (nz < 0 || nz >= size) continue;
        for (let dx = -1; dx <= 1; dx++) {
          if (dx === 0 && dz === 0) continue;
          const nx = cx + dx;
          if (nx < 0 || nx >= size) continue;
          const nIdx = nz * size + nx;
          if (_islandGrid[nIdx] !== 0) continue;
          const nt = map.tiles[nIdx];
          if (!isTileWalkableBase(nt)) continue;
          // 斜め隣接は橋同士または片方が陸で通れる場合のみ連結とみなす
          if (dx !== 0 && dz !== 0) {
            const s1 = map.tiles[cz * size + nx];
            const s2 = map.tiles[nz * size + cx];
            const curT = map.tiles[cur];
            const bothRoad =
              (curT.road === 'road' || curT.road === 'bridge') &&
              (nt.road === 'road' || nt.road === 'bridge');
            if (!bothRoad && (!isTileWalkableBase(s1) || !isTileWalkableBase(s2))) {
              continue;
            }
          }
          _islandGrid[nIdx] = rid;
          _islandQueue[tail++] = nIdx;
        }
      }
    }
  }
  _islandDirty = false;
  _islandMapRef = map;
  return _islandGrid;
}

export function areTilesSameLandIsland(
  map: MapData,
  ax: number,
  az: number,
  bx: number,
  bz: number
): boolean {
  const size = map.size;
  if (ax < 0 || az < 0 || ax >= size || az >= size || bx < 0 || bz < 0 || bx >= size || bz >= size) {
    return false;
  }
  const grid = ensureLandIslandGrid(map);
  const ra = grid[az * size + ax];
  const rb = grid[bz * size + bx];
  return ra !== 0 && ra === rb;
}

export function resetPathfindingCaches(): void {
  _globalReturnCache.clear();
  _islandDirty = true;
}

export function canReturnFromDrop(
  map: MapData,
  landTile: TileData,
  sourceHeight: number,
  options?: Pick<FindPathOptions, 'allowBuildingIds' | 'canEnterBuildingTile' | 'isTileBlocked' | 'getBreachCost'>,
  maxVisited = 128
): boolean {
  const size = map.size;
  const total = size * size;
  if (_retBufSize < total) {
    _retBufSize = total;
    _retVisited = new Uint32Array(total);
  }
  if (_retQueue.length < maxVisited) {
    _retQueue = new Int32Array(maxVisited);
  }
  _retStamp++;
  if (_retStamp >= 0xfffffff0) {
    _retVisited.fill(0);
    _retStamp = 1;
  }
  const stamp = _retStamp;
  const startIdx = landTile.z * size + landTile.x;
  let head = 0;
  let tail = 0;
  _retQueue[tail++] = startIdx;
  _retVisited[startIdx] = stamp;

  while (head < tail) {
    const cur = _retQueue[head++];
    const curT = map.tiles[cur];
    if (curT.height >= sourceHeight - 0.05) {
      return true;
    }
    const cx = cur % size;
    const cz = (cur / size) | 0;
    for (let d = 0; d < 4; d++) {
      const dx = d === 0 ? 1 : d === 1 ? -1 : 0;
      const dz = d === 2 ? 1 : d === 3 ? -1 : 0;
      const nx = cx + dx;
      const nz = cz + dz;
      if (nx < 0 || nz < 0 || nx >= size || nz >= size) continue;
      const nIdx = nz * size + nx;
      if (_retVisited[nIdx] === stamp) continue;
      const nt = map.tiles[nIdx];
      if (
        !isTilePassable(
          nt,
          options?.allowBuildingIds,
          options?.canEnterBuildingTile,
          options?.isTileBlocked,
          options?.getBreachCost
        )
      ) {
        continue;
      }
      const maxUp = getMaxClimbStep(curT, nt);
      if (nt.height - curT.height > maxUp) continue;
      if (curT.height - nt.height > maxUp) continue;
      _retVisited[nIdx] = stamp;
      if (tail < maxVisited) {
        _retQueue[tail++] = nIdx;
      } else {
        return false;
      }
    }
  }
  return false;
}

/** 2つの隣接タイルが段差的に渡れるか（登りは0.5まで、下りは戻れる先なら段差制限なし） */
export function canStepBetween(
  map: MapData,
  from: TileData,
  to: TileData,
  options: FindPathOptions,
  returnCache?: Map<number, boolean>
): boolean {
  const dh = to.height - from.height;
  const maxUp = getMaxClimbStep(from, to);
  if (dh > 0) {
    return dh <= maxUp;
  }
  const drop = -dh;
  if (drop <= maxUp) {
    return true;
  }
  const key = (to.z * map.size + to.x) * 32 + Math.round(from.height * 2);
  const useGlobal = !options.allowBuildingIds && !options.getBreachCost;
  if (useGlobal) {
    const gHit = _globalReturnCache.get(key);
    if (gHit !== undefined) return gHit;
  }
  if (returnCache) {
    const hit = returnCache.get(key);
    if (hit !== undefined) return hit;
  }
  const ok = canReturnFromDrop(map, to, from.height, options);
  if (useGlobal && _globalReturnCache.size < 20000) {
    _globalReturnCache.set(key, ok);
  }
  if (returnCache) returnCache.set(key, ok);
  return ok;
}

export function findNearestPassableTile(
  map: MapData,
  tx: number,
  tz: number,
  allowBuildingIds?: Set<string>,
  maxRadius = 4,
  canEnterBuildingTile?: (buildingId: string, tx: number, tz: number) => boolean,
  isTileBlocked?: (tx: number, tz: number) => boolean,
  getBreachCost?: (buildingId: string, tx: number, tz: number) => number | null,
  roadOnly?: boolean,
  isGateBuilding?: (buildingId: string) => boolean,
  isNearAllowedBuilding?: (tx: number, tz: number) => boolean
): { x: number; z: number } | null {
  const size = map.size;
  const cx = Math.max(0, Math.min(size - 1, tx));
  const cz = Math.max(0, Math.min(size - 1, tz));
  if (
    isTilePassable(
      map.tiles[cz * size + cx],
      allowBuildingIds,
      canEnterBuildingTile,
      isTileBlocked,
      getBreachCost,
      roadOnly,
      isGateBuilding,
      isNearAllowedBuilding
    )
  ) {
    return { x: cx, z: cz };
  }
  for (let r = 1; r <= maxRadius; r++) {
    let best: { x: number; z: number } | null = null;
    let bestD = Infinity;
    for (let dz = -r; dz <= r; dz++) {
      for (let dx = -r; dx <= r; dx++) {
        if (Math.abs(dx) !== r && Math.abs(dz) !== r) continue;
        const nx = cx + dx;
        const nz = cz + dz;
        if (nx < 0 || nz < 0 || nx >= size || nz >= size) continue;
        if (
          !isTilePassable(
            map.tiles[nz * size + nx],
            allowBuildingIds,
            canEnterBuildingTile,
            isTileBlocked,
            getBreachCost,
            roadOnly,
            isGateBuilding,
            isNearAllowedBuilding
          )
        ) {
          continue;
        }
        const d = dx * dx + dz * dz;
        if (d < bestD) {
          bestD = d;
          best = { x: nx, z: nz };
        }
      }
    }
    if (best) return best;
  }
  return null;
}

// 事前確保バッファ（GC削減のため高速A*で再利用）
let _bufSize = 0;
let _gScore = new Float32Array(0);
let _fScore = new Float32Array(0);
let _parent = new Int32Array(0);
let _stamp = new Uint32Array(0);
let _closed = new Uint32Array(0);
let _curStamp = 1;

function ensureBuffers(total: number): void {
  if (_bufSize < total) {
    _bufSize = total;
    _gScore = new Float32Array(total);
    _fScore = new Float32Array(total);
    _parent = new Int32Array(total);
    _stamp = new Uint32Array(total);
    _closed = new Uint32Array(total);
  }
  _curStamp++;
  if (_curStamp >= 0xfffffff0) {
    _stamp.fill(0);
    _closed.fill(0);
    _curStamp = 1;
  }
}

/** ver.0.32：ゼロGCの事前確保TypedArray最小ヒープ */
let _heapCap = 4096;
let _heapNodes = new Int32Array(_heapCap);
let _heapScores = new Float32Array(_heapCap);
let _heapLen = 0;

function heapReset(): void {
  _heapLen = 0;
}

function heapPush(node: number, score: number): void {
  if (_heapLen >= _heapCap) {
    _heapCap *= 2;
    const nn = new Int32Array(_heapCap);
    const ns = new Float32Array(_heapCap);
    nn.set(_heapNodes);
    ns.set(_heapScores);
    _heapNodes = nn;
    _heapScores = ns;
  }
  let i = _heapLen++;
  _heapNodes[i] = node;
  _heapScores[i] = score;
  while (i > 0) {
    const p = (i - 1) >> 1;
    if (_heapScores[p] <= _heapScores[i]) break;
    const tn = _heapNodes[i];
    _heapNodes[i] = _heapNodes[p];
    _heapNodes[p] = tn;
    const ts = _heapScores[i];
    _heapScores[i] = _heapScores[p];
    _heapScores[p] = ts;
    i = p;
  }
}

function heapPop(): number {
  const top = _heapNodes[0];
  _heapLen--;
  if (_heapLen > 0) {
    _heapNodes[0] = _heapNodes[_heapLen];
    _heapScores[0] = _heapScores[_heapLen];
    let i = 0;
    while (true) {
      const l = i * 2 + 1;
      const r = l + 1;
      let s = i;
      if (l < _heapLen && _heapScores[l] < _heapScores[s]) s = l;
      if (r < _heapLen && _heapScores[r] < _heapScores[s]) s = r;
      if (s === i) break;
      const tn = _heapNodes[i];
      _heapNodes[i] = _heapNodes[s];
      _heapNodes[s] = tn;
      const ts = _heapScores[i];
      _heapScores[i] = _heapScores[s];
      _heapScores[s] = ts;
      i = s;
    }
  }
  return top;
}

const OCTILE_D2 = 1.41421356 - 2;
function octileDist(ax: number, az: number, bx: number, bz: number): number {
  const dx = ax > bx ? ax - bx : bx - ax;
  const dz = az > bz ? az - bz : bz - az;
  return dx + dz + OCTILE_D2 * (dx < dz ? dx : dz);
}

const DIRS = [
  [1, 0, 1.0],
  [-1, 0, 1.0],
  [0, 1, 1.0],
  [0, -1, 1.0],
  [1, 1, 1.4142],
  [-1, 1, 1.4142],
  [1, -1, 1.4142],
  [-1, -1, 1.4142],
] as const;

let globalPathfindingTimeMs = 0;
let globalPathfindingCount = 0;
export function consumePathfindingTime(): number {
  const t = globalPathfindingTimeMs;
  globalPathfindingTimeMs = 0;
  return t;
}
export function consumePathfindingStats(): { ms: number; count: number } {
  const out = { ms: globalPathfindingTimeMs, count: globalPathfindingCount };
  globalPathfindingTimeMs = 0;
  globalPathfindingCount = 0;
  return out;
}

export function findPathWorld(
  map: MapData,
  startWx: number,
  startWz: number,
  goalWx: number,
  goalWz: number,
  options: FindPathOptions = {}
): PathResult {
  const t0 = performance.now();
  globalPathfindingCount++;
  const res = findPathWorldInternal(map, startWx, startWz, goalWx, goalWz, options);
  globalPathfindingTimeMs += performance.now() - t0;
  return res;
}

function findPathWorldInternal(
  map: MapData,
  startWx: number,
  startWz: number,
  goalWx: number,
  goalWz: number,
  options: FindPathOptions = {}
): PathResult {
  const size = map.size;
  const half = size / 2;
  const rawSx = Math.max(0, Math.min(size - 1, Math.floor(startWx + half)));
  const rawSz = Math.max(0, Math.min(size - 1, Math.floor(startWz + half)));
  const rawGx = Math.max(0, Math.min(size - 1, Math.floor(goalWx + half)));
  const rawGz = Math.max(0, Math.min(size - 1, Math.floor(goalWz + half)));

  const startTile = findNearestPassableTile(
    map,
    rawSx,
    rawSz,
    options.allowBuildingIds,
    4,
    options.canEnterBuildingTile,
    options.isTileBlocked,
    options.getBreachCost,
    options.roadOnly,
    options.isGateBuilding,
    options.isNearAllowedBuilding
  );
  if (!startTile) {
    return { reachable: false, path: [], reason: '出発地点が通行不能です。' };
  }
  const goalTile = findNearestPassableTile(
    map,
    rawGx,
    rawGz,
    options.allowBuildingIds,
    4,
    options.canEnterBuildingTile,
    options.isTileBlocked,
    options.getBreachCost,
    options.roadOnly,
    options.isGateBuilding,
    options.isNearAllowedBuilding
  );
  if (!goalTile) {
    return { reachable: false, path: [], reason: '目的地が水域または建物に塞がれています。' };
  }

  const startIdx = startTile.z * size + startTile.x;
  const goalIdx = goalTile.z * size + goalTile.x;
  if (startIdx === goalIdx) {
    const useExact = goalTile.x === rawGx && goalTile.z === rawGz;
    return {
      reachable: true,
      path: [
        {
          tx: goalTile.x,
          tz: goalTile.z,
          wx: useExact ? goalWx : goalTile.x - half + 0.5,
          wz: useExact ? goalWz : goalTile.z - half + 0.5,
        },
      ],
    };
  }

  // ver.0.34：水域・橋で分断された別領域なら 20,000 ノードの A* を回さず O(1) で即時終了
  if (!options.fallbackToClosest) {
    const islandGrid = ensureLandIslandGrid(map);
    const rStart = islandGrid[startIdx];
    const rGoal = islandGrid[goalIdx];
    if (rStart === 0 || rGoal === 0 || rStart !== rGoal) {
      return {
        reachable: false,
        path: [],
        reason: '川や水域に遮られており、橋がないため到達できません。',
      };
    }
  }

  const total = size * size;
  ensureBuffers(total);
  const stamp = _curStamp;
  heapReset();
  const roadCostMul = GAME_CONFIG.path.roadCostMultiplier;
  const bridgeCostMul = GAME_CONFIG.path.bridgeCostMultiplier;
  const maxExpanded = options.maxExpanded ?? GAME_CONFIG.path.maxExpandedNodes;

  _stamp[startIdx] = stamp;
  _gScore[startIdx] = 0;
  _parent[startIdx] = -1;
  const h0 = octileDist(startTile.x, startTile.z, goalTile.x, goalTile.z) * roadCostMul;
  _fScore[startIdx] = h0;
  heapPush(startIdx, h0);

  let expanded = 0;
  let found = false;
  let bestNode = startIdx;
  let bestDistSq =
    (goalTile.x - startTile.x) * (goalTile.x - startTile.x) +
    (goalTile.z - startTile.z) * (goalTile.z - startTile.z);
  const maxRangeSq = options.maxRange ? options.maxRange * options.maxRange : Infinity;

  const returnCache = options.allowBuildingIds || options.getBreachCost ? new Map<number, boolean>() : undefined;

  while (_heapLen > 0 && expanded < maxExpanded) {
    const cur = heapPop();
    if (_closed[cur] === stamp) continue;
    _closed[cur] = stamp;
    expanded++;

    if (cur === goalIdx) {
      found = true;
      break;
    }

    const cx = cur % size;
    const cz = (cur / size) | 0;
    const curDistSq = (goalTile.x - cx) * (goalTile.x - cx) + (goalTile.z - cz) * (goalTile.z - cz);
    if (curDistSq < bestDistSq) {
      bestDistSq = curDistSq;
      bestNode = cur;
    }
    const curTile = map.tiles[cur];
    const curG = _gScore[cur];

    for (let d = 0; d < 8; d++) {
      const dx = DIRS[d][0];
      const dz = DIRS[d][1];
      const baseStep = DIRS[d][2];
      const nx = cx + dx;
      const nz = cz + dz;
      if (nx < 0 || nz < 0 || nx >= size || nz >= size) continue;
      const nIdx = nz * size + nx;
      if (_closed[nIdx] === stamp) continue;
      if (maxRangeSq < Infinity) {
        const sdx = nx - startTile.x;
        const sdz = nz - startTile.z;
        if (sdx * sdx + sdz * sdz > maxRangeSq) continue;
      }
      const nt = map.tiles[nIdx];
      if (
        !isTilePassable(
          nt,
          options.allowBuildingIds,
          options.canEnterBuildingTile,
          options.isTileBlocked,
          options.getBreachCost,
          options.roadOnly,
          options.isGateBuilding,
          options.isNearAllowedBuilding
        )
      )
        continue;
      if (!canStepBetween(map, curTile, nt, options, returnCache)) continue;
      if (dx === 0 || dz === 0) {
        if (options.canCrossTileEdge && !options.canCrossTileEdge(cx, cz, nx, nz)) {
          continue;
        }
      }

      // 斜め移動：両方とも道・橋なら途切れず斜め接続する（一般地は従来通り角抜け防止）
      if (dx !== 0 && dz !== 0) {
        const bothRoadOrBridge =
          (curTile.road === 'road' || curTile.road === 'bridge') &&
          (nt.road === 'road' || nt.road === 'bridge');
        const roadStepToAllowed =
          options.roadOnly &&
          ((curTile.road !== 'none' && nt.buildingId !== null && Boolean(options.allowBuildingIds?.has(nt.buildingId))) ||
            (nt.road !== 'none' && curTile.buildingId !== null && Boolean(options.allowBuildingIds?.has(curTile.buildingId))));
        if (!bothRoadOrBridge && !roadStepToAllowed) {
          const s1 = map.tiles[cz * size + nx];
          const s2 = map.tiles[nz * size + cx];
          if (
            !isTilePassable(
              s1,
              options.allowBuildingIds,
              options.canEnterBuildingTile,
              options.isTileBlocked,
              options.getBreachCost,
              options.roadOnly,
              options.isGateBuilding,
              options.isNearAllowedBuilding
            ) ||
            !isTilePassable(
              s2,
              options.allowBuildingIds,
              options.canEnterBuildingTile,
              options.isTileBlocked,
              options.getBreachCost,
              options.roadOnly,
              options.isGateBuilding,
              options.isNearAllowedBuilding
            ) ||
            !canStepBetween(map, curTile, s1, options, returnCache) ||
            !canStepBetween(map, curTile, s2, options, returnCache) ||
            !canStepBetween(map, s1, nt, options, returnCache) ||
            !canStepBetween(map, s2, nt, options, returnCache)
          ) {
            continue;
          }
          if (
            options.canCrossTileEdge &&
            (!options.canCrossTileEdge(cx, cz, nx, cz) ||
              !options.canCrossTileEdge(nx, cz, nx, nz) ||
              !options.canCrossTileEdge(cx, cz, cx, nz) ||
              !options.canCrossTileEdge(cx, nz, nx, nz))
          ) {
            continue;
          }
        }
      }

      const costMul =
        nt.road === 'road' ? roadCostMul : nt.road === 'bridge' ? bridgeCostMul : 1.0;
      const dh = nt.height - curTile.height;
      let slopePenalty = 0;
      if (dh < 0) {
        const drop = -dh;
        const dmg = computeFallDamage(drop);
        // 落下ダメージが発生する段差(>=3)には重いコストを与え、無傷の遠回りルートを優先させる
        slopePenalty = dmg > 0 ? 28 + dmg * 0.9 : drop * 0.25;
      } else {
        slopePenalty = dh * 0.3;
      }
      let breachPenalty = 0;
      if (
        nt.buildingId !== null &&
        options.getBreachCost &&
        !(options.canEnterBuildingTile && options.canEnterBuildingTile(nt.buildingId, nt.x, nt.z))
      ) {
        breachPenalty = options.getBreachCost(nt.buildingId, nt.x, nt.z) ?? 0;
      }
      let routePenalty = 0;
      if (options.penalizedIndices && options.penalizedIndices.has(nIdx)) {
        const mul = options.penalizedMultiplier ?? 8;
        routePenalty = baseStep * mul;
      }
      const tentativeG = curG + baseStep * costMul + slopePenalty + breachPenalty + routePenalty;

      if (_stamp[nIdx] !== stamp || tentativeG < _gScore[nIdx]) {
        _stamp[nIdx] = stamp;
        _parent[nIdx] = cur;
        _gScore[nIdx] = tentativeG;
        const h = octileDist(nx, nz, goalTile.x, goalTile.z) * roadCostMul;
        const f = tentativeG + h;
        _fScore[nIdx] = f;
        heapPush(nIdx, f);
      }
    }
  }

  if (!found) {
    if (options.fallbackToClosest && bestNode !== startIdx) {
      const revFallback: PathNode[] = [];
      let fp = bestNode;
      while (fp !== -1 && fp !== startIdx) {
        const px = fp % size;
        const pz = (fp / size) | 0;
        const overridePos = options.getNodeWorldPos ? options.getNodeWorldPos(px, pz) : null;
        revFallback.push({
          tx: px,
          tz: pz,
          wx: overridePos ? overridePos.wx : px - half + 0.5,
          wz: overridePos ? overridePos.wz : pz - half + 0.5,
        });
        fp = _parent[fp];
      }
      revFallback.reverse();
      return {
        reachable: false,
        path: revFallback,
        reason: '最寄りの到達可能地点までしか進めません。',
      };
    }
    return {
      reachable: false,
      path: [],
      reason: '川や障害物に遮られており、橋がないため到達できません。',
    };
  }

  const rev: PathNode[] = [];
  let p = goalIdx;
  while (p !== -1 && p !== startIdx) {
    const px = p % size;
    const pz = (p / size) | 0;
    const overridePos = options.getNodeWorldPos ? options.getNodeWorldPos(px, pz) : null;
    rev.push({
      tx: px,
      tz: pz,
      wx: overridePos ? overridePos.wx : px - half + 0.5,
      wz: overridePos ? overridePos.wz : pz - half + 0.5,
    });
    p = _parent[p];
  }
  rev.reverse();
  if (rev.length > 0) {
    const last = rev[rev.length - 1];
    // 目的地タイル中心に近い実座標へ寄せる
    if (last.tx === rawGx && last.tz === rawGz) {
      last.wx = goalWx;
      last.wz = goalWz;
    }
  }
  return { reachable: true, path: rev };
}

/**
 * ver.0.29：固定長TypedArrayによる軽量通行・標高キャッシュ
 */
export interface CompactPassabilityGrid {
  size: number;
  flags: Uint8Array; // 0=通行不可, 1=陸地通行可, 2=道・橋
  heightHalf: Int16Array; // height * 2
}

export function buildCompactPassabilityGrid(
  map: MapData,
  options: FindPathOptions = {}
): CompactPassabilityGrid {
  const size = map.size;
  const total = size * size;
  const flags = new Uint8Array(total);
  const heightHalf = new Int16Array(total);
  for (let i = 0; i < total; i++) {
    const t = map.tiles[i];
    heightHalf[i] = Math.round(t.height * 2);
    if (
      !isTilePassable(
        t,
        options.allowBuildingIds,
        options.canEnterBuildingTile,
        options.isTileBlocked,
        options.getBreachCost,
        options.roadOnly,
        options.isGateBuilding,
        options.isNearAllowedBuilding
      )
    ) {
      flags[i] = 0;
    } else if (t.road === 'road' || t.road === 'bridge') {
      flags[i] = 2;
    } else {
      flags[i] = 1;
    }
  }
  return { size, flags, heightHalf };
}

/**
 * ver.0.29：出発時に1回だけ計算した時間最短経路をスプライン曲線化し、
 * 通行不可タイルに入り込む区間は直線にフォールバックする
 */
export function smoothPathWithSpline(
  map: MapData,
  path: PathNode[],
  options: FindPathOptions = {},
  subdivisionsPerSegment = 2
): PathNode[] {
  if (path.length <= 2) return path;
  const size = map.size;
  const half = size / 2;
  const out: PathNode[] = [path[0]];

  const isWorldPointPassable = (wx: number, wz: number, refTile: TileData): boolean => {
    const tx = Math.floor(wx + half);
    const tz = Math.floor(wz + half);
    if (tx < 0 || tz < 0 || tx >= size || tz >= size) return false;
    const t = map.tiles[tz * size + tx];
    if (
      !isTilePassable(
        t,
        options.allowBuildingIds,
        options.canEnterBuildingTile,
        options.isTileBlocked,
        options.getBreachCost,
        options.roadOnly,
        options.isGateBuilding,
        options.isNearAllowedBuilding
      )
    ) {
      return false;
    }
    // 同じタイルまたは段差許容範囲なら安全
    if (tx === refTile.x && tz === refTile.z) return true;
    return canStepBetween(map, refTile, t, options);
  };

  for (let i = 0; i < path.length - 1; i++) {
    const p0 = path[Math.max(0, i - 1)];
    const p1 = path[i];
    const p2 = path[i + 1];
    const p3 = path[Math.min(path.length - 1, i + 2)];

    const dx = p2.wx - p1.wx;
    const dz = p2.wz - p1.wz;
    const segDistSq = dx * dx + dz * dz;
    // 極端に長い飛び区間は直線のまま保持
    if (segDistSq > 4.5 || subdivisionsPerSegment <= 1) {
      out.push(p2);
      continue;
    }

    const refTile = map.tiles[p1.tz * size + p1.tx];
    const candidates: PathNode[] = [];
    let curveSafe = true;

    for (let s = 1; s < subdivisionsPerSegment; s++) {
      const t = s / subdivisionsPerSegment;
      const t2 = t * t;
      const t3 = t2 * t;
      // Catmull-Rom スプライン補間
      const wx =
        0.5 *
        (2 * p1.wx +
          (-p0.wx + p2.wx) * t +
          (2 * p0.wx - 5 * p1.wx + 4 * p2.wx - p3.wx) * t2 +
          (-p0.wx + 3 * p1.wx - 3 * p2.wx + p3.wx) * t3);
      const wz =
        0.5 *
        (2 * p1.wz +
          (-p0.wz + p2.wz) * t +
          (2 * p0.wz - 5 * p1.wz + 4 * p2.wz - p3.wz) * t2 +
          (-p0.wz + 3 * p1.wz - 3 * p2.wz + p3.wz) * t3);

      // 元の直線から大きく外れないよう軽くガードし、通行不可マスは即フォールバック
      const midX = p1.wx + dx * t;
      const midZ = p1.wz + dz * t;
      if ((wx - midX) * (wx - midX) + (wz - midZ) * (wz - midZ) > 0.36) {
        curveSafe = false;
        break;
      }
      if (!isWorldPointPassable(wx, wz, refTile)) {
        curveSafe = false;
        break;
      }
      const tx = Math.max(0, Math.min(size - 1, Math.floor(wx + half)));
      const tz = Math.max(0, Math.min(size - 1, Math.floor(wz + half)));
      candidates.push({ tx, tz, wx, wz });
    }

    if (curveSafe) {
      for (let k = 0; k < candidates.length; k++) {
        out.push(candidates[k]);
      }
    }
    out.push(p2);
  }

  return out;
}

/**
 * 積荷元から荷下ろし先まで道・橋・門のみで接続されているかBFSで判定する（ver.0.26運搬ルール）
 */
let _connBufSize = 0;
let _connVisited = new Uint32Array(0);
let _connStamp = 1;
let _connQueue = new Int32Array(0);

function ensureConnBuffers(total: number): void {
  if (_connBufSize < total) {
    _connBufSize = total;
    _connVisited = new Uint32Array(total);
    _connQueue = new Int32Array(total);
  }
  _connStamp++;
  if (_connStamp >= 0xfffffff0) {
    _connVisited.fill(0);
    _connStamp = 1;
  }
}

export function areBuildingsRoadConnected(
  map: MapData,
  srcId: string,
  destId: string,
  isWalkableSrcDestTile: (buildingId: string, tx: number, tz: number) => boolean,
  isPassableGateTile: (buildingId: string, tx: number, tz: number) => boolean,
  srcOrigin: { x: number; z: number; spanX: number; spanZ: number },
  destOrigin: { x: number; z: number; spanX: number; spanZ: number },
  isHubPerimeterTile?: (t: TileData) => boolean
): boolean {
  if (srcId === destId) return true;
  const size = map.size;

  // 建物同士が2マス以内で直接近接している場合は道なしでも作業可能
  const minXDiff = Math.max(
    0,
    Math.max(srcOrigin.x - (destOrigin.x + destOrigin.spanX - 1), destOrigin.x - (srcOrigin.x + srcOrigin.spanX - 1))
  );
  const minZDiff = Math.max(
    0,
    Math.max(srcOrigin.z - (destOrigin.z + destOrigin.spanZ - 1), destOrigin.z - (srcOrigin.z + srcOrigin.spanZ - 1))
  );
  if (Math.max(minXDiff, minZDiff) <= 2) {
    return true;
  }

  const isNetworkTile = (t: TileData): boolean => {
    if (t.road === 'road' || t.road === 'bridge') return t.buildingId === null;
    if (t.buildingId !== null) return isPassableGateTile(t.buildingId, t.x, t.z);
    if (isHubPerimeterTile && isTileWalkableBase(t) && isHubPerimeterTile(t)) return true;
    return false;
  };
  const stepOk = (a: TileData, b: TileData): boolean => {
    const maxUp = a.road === 'bridge' || b.road === 'bridge' ? 1.25 : GAME_CONFIG.map.maxStepForLandRoute + 0.05;
    return Math.abs(b.height - a.height) <= maxUp;
  };

  // dest敷地から2マス以内の道・橋・門をゴール候補集合にする
  const destAdj = new Set<number>();
  for (let dz = 0; dz < destOrigin.spanZ; dz++) {
    for (let dx = 0; dx < destOrigin.spanX; dx++) {
      const bx = destOrigin.x + dx;
      const bz = destOrigin.z + dz;
      if (bx < 0 || bz < 0 || bx >= size || bz >= size) continue;
      const bt = map.tiles[bz * size + bx];
      if (bt.buildingId !== destId) continue;
      for (let oz = -2; oz <= 2; oz++) {
        for (let ox = -2; ox <= 2; ox++) {
          if (ox === 0 && oz === 0) continue;
          const nx = bx + ox;
          const nz = bz + oz;
          if (nx < 0 || nz < 0 || nx >= size || nz >= size) continue;
          const nIdx = nz * size + nx;
          const nt = map.tiles[nIdx];
          if (isNetworkTile(nt) && stepOk(bt, nt)) {
            destAdj.add(nIdx);
          }
        }
      }
    }
  }
  if (destAdj.size === 0) return false;

  // src敷地から2マス以内の道・橋・門を起点としてスタンプ再利用BFS
  ensureConnBuffers(size * size);
  const stamp = _connStamp;
  const visited = _connVisited;
  const queue = _connQueue;
  let head = 0;
  let tail = 0;
  for (let dz = 0; dz < srcOrigin.spanZ; dz++) {
    for (let dx = 0; dx < srcOrigin.spanX; dx++) {
      const bx = srcOrigin.x + dx;
      const bz = srcOrigin.z + dz;
      if (bx < 0 || bz < 0 || bx >= size || bz >= size) continue;
      const bt = map.tiles[bz * size + bx];
      if (bt.buildingId !== srcId) continue;
      for (let oz = -2; oz <= 2; oz++) {
        for (let ox = -2; ox <= 2; ox++) {
          if (ox === 0 && oz === 0) continue;
          const nx = bx + ox;
          const nz = bz + oz;
          if (nx < 0 || nz < 0 || nx >= size || nz >= size) continue;
          const nIdx = nz * size + nx;
          if (visited[nIdx] === stamp) continue;
          const nt = map.tiles[nIdx];
          if (!isNetworkTile(nt) || !stepOk(bt, nt)) continue;
          if (destAdj.has(nIdx)) return true;
          visited[nIdx] = stamp;
          queue[tail++] = nIdx;
        }
      }
    }
  }

  while (head < tail) {
    const cur = queue[head++];
    const cx = cur % size;
    const cz = (cur / size) | 0;
    const curT = map.tiles[cur];
    for (let d = 0; d < 8; d++) {
      const nx = cx + DIRS[d][0];
      const nz = cz + DIRS[d][1];
      if (nx < 0 || nz < 0 || nx >= size || nz >= size) continue;
      const nIdx = nz * size + nx;
      if (visited[nIdx] === stamp) continue;
      const nt = map.tiles[nIdx];
      if (!isNetworkTile(nt) || !stepOk(curT, nt)) continue;
      if (destAdj.has(nIdx)) return true;
      visited[nIdx] = stamp;
      queue[tail++] = nIdx;
    }
  }
  return false;
}

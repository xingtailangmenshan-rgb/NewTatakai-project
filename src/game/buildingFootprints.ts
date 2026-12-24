import type { BuildingType } from './config';
import type { BuildingInstance, MapData } from './types';

/**
 * 総合指示書①：建物通行定義の単一データ（1マス＝3×3サブセル細分化）
 * - ローカル座標 (mx, mz) は rotation=0 時、前面（門・出入口）が +Z
 * - '.' = 通行可能（門、出入口、農場の畑、兵舎の庭、荷下し場）
 * - '#' = 通行不可（壁、塀、屋根のある建物本体）
 * - 宮廷（capital）は建物・庭ともに全面 '#'（立ち入り禁止）。扉の前の道（+Z側 1×1マス）は荷運び専用。
 * - 建物を回転すると、同じ回転でサブセル定義・作業地点・宮廷扉前道も一緒に回転する。
 */
export const SUBCELLS_PER_TILE = 3;

const SUBCELL_FOOTPRINT_STRINGS: Record<BuildingType, string[]> = {
  // 5×5 宮廷 (15×15)：建物・塀は '#'、正門から中庭の石畳道(sx=6..8, sz=10..14)は '.'（荷運びが内部の道で積込・荷下）
  capital: [
    '###############',
    '###############',
    '###############',
    '###############',
    '###############',
    '###############',
    '###############',
    '###############',
    '###############',
    '###############',
    '######...######',
    '######...######',
    '######...######',
    '######...######',
    '######...######',
  ],
  // 5×5 兵舎 (15×15)：奥の武館・周囲塀は '#'、訓練用の庭・正門(中央 sx=5..9, sz=13..14)は '.'
  barracks: [
    '###############',
    '###############',
    '###############',
    '###############',
    '###############',
    '###############',
    '###############',
    '###############',
    '#.##.......##.#',
    '#.............#',
    '#.............#',
    '#.............#',
    '#.............#',
    '#####.....#####',
    '#####.....#####',
  ],
  // 3×3 農場 (9×9)：右奥の納屋(sx=5..8, sz=1..5)は '#'、左側の水田・前面は '.'
  farm: [
    '.........',
    '.....####',
    '.....####',
    '.....####',
    '.....####',
    '.....####',
    '.........',
    '.........',
    '.........',
  ],
  // 3×3 伐採所 (9×9)：左奥の小屋(sx=0..4, sz=0..4)・右側の丸太積(sx=5..8, sz=5..7)は '#'
  lumber: [
    '#####....',
    '#####....',
    '#####....',
    '#####....',
    '#####....',
    '.....####',
    '.....####',
    '.....####',
    '.........',
  ],
  // 3×3 石切場 (9×9)：左奥段丘(sx=0..3, sz=0..3)・右奥石工小屋(sx=5..8, sz=0..3)は '#'
  quarry: [
    '####.####',
    '####.####',
    '####.####',
    '####.####',
    '.........',
    '.........',
    '.........',
    '.........',
    '.........',
  ],
  // 2×2 民家 (6×6)：建物本体(sz=0..4)は '#'、前面軒先(sz=5)は '.'
  house: [
    '######',
    '######',
    '######',
    '######',
    '######',
    '......',
  ],
  // 3×3 倉庫 (9×9)：中央土蔵本体(sx=1..7, sz=0..6)は '#'、外周と前面荷捌き場は '.'
  warehouse: [
    '.#######.',
    '.#######.',
    '.#######.',
    '.#######.',
    '.#######.',
    '.#######.',
    '.#######.',
    '.........',
    '.........',
  ],
  // 1×1 道・橋 (3×3)：全面通行可
  road: ['...', '...', '...'],
  bridge: ['...', '...', '...'],
};

const SUBCELL_PASSABLE: Record<BuildingType, boolean[][]> = Object.fromEntries(
  (Object.keys(SUBCELL_FOOTPRINT_STRINGS) as BuildingType[]).map((type) => [
    type,
    SUBCELL_FOOTPRINT_STRINGS[type].map((row) => Array.from(row).map((ch) => ch === '.')),
  ])
) as Record<BuildingType, boolean[][]>;

/** ワールド座標 (wx, wz) を建物の rotation=0 ローカル座標 (mx, mz) へ逆回転変換 */
export function worldToBuildingLocal(
  b: Pick<BuildingInstance, 'originX' | 'originZ' | 'size' | 'rotation'>,
  wx: number,
  wz: number,
  mapSize: number
): { mx: number; mz: number } {
  const halfMap = mapSize / 2;
  const cx = b.originX + b.size / 2 - halfMap;
  const cz = b.originZ + b.size / 2 - halfMap;
  const dx = wx - cx;
  const dz = wz - cz;
  const r = ((b.rotation % 4) + 4) % 4;
  // mesh.rotation.y = r * PI/2 の逆回転
  switch (r) {
    case 0:
      return { mx: dx, mz: dz };
    case 1:
      return { mx: -dz, mz: dx };
    case 2:
      return { mx: -dx, mz: -dz };
    default:
      return { mx: dz, mz: -dx };
  }
}

/** 建物の rotation=0 ローカル座標 (mx, mz) をワールド座標 (wx, wz) へ回転変換 */
export function buildingLocalToWorld(
  b: Pick<BuildingInstance, 'originX' | 'originZ' | 'size' | 'rotation'>,
  mx: number,
  mz: number,
  mapSize: number
): { wx: number; wz: number } {
  const halfMap = mapSize / 2;
  const cx = b.originX + b.size / 2 - halfMap;
  const cz = b.originZ + b.size / 2 - halfMap;
  const r = ((b.rotation % 4) + 4) % 4;
  switch (r) {
    case 0:
      return { wx: cx + mx, wz: cz + mz };
    case 1:
      return { wx: cx + mz, wz: cz - mx };
    case 2:
      return { wx: cx - mx, wz: cz - mz };
    default:
      return { wx: cx - mz, wz: cz + mx };
  }
}

/** 敷地内の特定タイル (tx, tz) が歩行可能か判定（単一3×3サブセル定義の中央サブセルを参照しA*と共通利用） */
export function isBuildingTileWalkable(
  b: Pick<BuildingInstance, 'type' | 'originX' | 'originZ' | 'size' | 'rotation' | 'completed'>,
  tx: number,
  tz: number,
  mapSize: number
): boolean {
  if (!b.completed) return false;
  const grid = SUBCELL_PASSABLE[b.type];
  if (!grid) return false;
  const halfMap = mapSize / 2;
  const wx = tx - halfMap + 0.5;
  const wz = tz - halfMap + 0.5;
  const { mx, mz } = worldToBuildingLocal(b, wx, wz, mapSize);
  const subSize = b.size * SUBCELLS_PER_TILE;
  const sx = Math.floor((mx + b.size / 2) * SUBCELLS_PER_TILE);
  const sz = Math.floor((mz + b.size / 2) * SUBCELLS_PER_TILE);
  if (sx < 0 || sz < 0 || sx >= subSize || sz >= subSize) return false;
  return grid[sz][sx];
}

/**
 * ワールド座標 (wx, wz) が建物敷地内で通行可能か判定（3×3サブセル定義に直接照合）
 */
export function isBuildingWorldPosWalkable(
  b: Pick<BuildingInstance, 'type' | 'originX' | 'originZ' | 'size' | 'rotation' | 'completed'>,
  wx: number,
  wz: number,
  mapSize: number
): boolean {
  if (!b.completed) return false;
  const grid = SUBCELL_PASSABLE[b.type];
  if (!grid) return false;
  const { mx, mz } = worldToBuildingLocal(b, wx, wz, mapSize);
  const subSize = b.size * SUBCELLS_PER_TILE;
  const sx = Math.floor((mx + b.size / 2) * SUBCELLS_PER_TILE);
  const sz = Math.floor((mz + b.size / 2) * SUBCELLS_PER_TILE);
  if (sx < 0 || sz < 0 || sx >= subSize || sz >= subSize) return false;
  return grid[sz][sx];
}

/** 調査オーバーレイ用：建物内の全3×3サブセルのワールド位置と通行可否を列挙 */
export function getBuildingSubcellSamples(
  b: Pick<BuildingInstance, 'type' | 'originX' | 'originZ' | 'size' | 'rotation' | 'completed'>,
  mapSize: number
): Array<{ wx: number; wz: number; walkable: boolean }> {
  const grid = SUBCELL_PASSABLE[b.type];
  const subSize = b.size * SUBCELLS_PER_TILE;
  const step = 1 / SUBCELLS_PER_TILE;
  const out: Array<{ wx: number; wz: number; walkable: boolean }> = [];
  for (let sz = 0; sz < subSize; sz++) {
    for (let sx = 0; sx < subSize; sx++) {
      const mx = -b.size / 2 + (sx + 0.5) * step;
      const mz = -b.size / 2 + (sz + 0.5) * step;
      const wp = buildingLocalToWorld(b, mx, mz, mapSize);
      const walkable = b.completed && Boolean(grid?.[sz]?.[sx]);
      out.push({ wx: wp.wx, wz: wp.wz, walkable });
    }
  }
  return out;
}

/** 宮廷（capital）の「宮廷内の道」（正門内側：荷運び専用の積込・荷下場） */
export function getCapitalCarrierRoadTile(
  b: Pick<BuildingInstance, 'type' | 'originX' | 'originZ' | 'size' | 'rotation'>,
  mapSize: number
): { tx: number; tz: number; wx: number; wz: number } {
  const wp = buildingLocalToWorld(b, 0, b.size / 2 - 0.85, mapSize);
  const halfMap = mapSize / 2;
  const tx = Math.max(0, Math.min(mapSize - 1, Math.floor(wp.wx + halfMap)));
  const tz = Math.max(0, Math.min(mapSize - 1, Math.floor(wp.wz + halfMap)));
  return {
    tx,
    tz,
    wx: wp.wx,
    wz: wp.wz,
  };
}

/** 座標(tx, tz)がいずれかの宮廷の「扉の前の道」に該当するか判定 */
export function isCapitalCarrierRoadTile(
  capitals: Array<Pick<BuildingInstance, 'id' | 'type' | 'originX' | 'originZ' | 'size' | 'rotation'>>,
  tx: number,
  tz: number,
  mapSize: number
): boolean {
  for (const cap of capitals) {
    if (cap.type !== 'capital') continue;
    const tile = getCapitalCarrierRoadTile(cap, mapSize);
    if (tile.tx === tx && tile.tz === tz) return true;
  }
  return false;
}

/** 宮廷の門の外（扉の前の道を除く）の休息・待機ワールド座標候補一覧 */
export function getCapitalGateExteriorSpots(
  b: Pick<BuildingInstance, 'originX' | 'originZ' | 'size' | 'rotation'>,
  mapSize: number
): Array<{ wx: number; wz: number }> {
  const localOffsets: Array<[number, number]> = [
    [-1.65, 3.05],
    [1.65, 3.05],
    [-1.25, 4.1],
    [1.25, 4.1],
    [0.0, 4.25],
    [-2.25, 3.85],
    [2.25, 3.85],
    [-2.5, 2.95],
    [2.5, 2.95],
  ];
  return localOffsets.map(([mx, mz]) => buildingLocalToWorld(b, mx, mz, mapSize));
}

/** 建物の門・出入口のローカル位置（回転前） */
export function getBuildingGateLocal(type: BuildingType, size: number): { mx: number; mz: number } {
  if (type === 'capital') {
    return { mx: 0, mz: size / 2 - 0.85 };
  }
  if (type === 'barracks') {
    return { mx: 0, mz: size / 2 - 0.5 };
  }
  if (type === 'house') {
    return { mx: -0.22, mz: size / 2 - 0.25 };
  }
  if (type === 'quarry') {
    return { mx: 0, mz: size / 2 - 0.45 };
  }
  if (type === 'lumber') {
    return { mx: -0.15, mz: size / 2 - 0.45 };
  }
  return { mx: 0, mz: size / 2 - 0.45 };
}

/** 人が建物の中へ入ったり出たりする際、優先して通る出入り口のワールド座標 */
export function getBuildingEntranceWorld(
  b: Pick<BuildingInstance, 'type' | 'originX' | 'originZ' | 'size' | 'rotation'>,
  mapSize: number
): { wx: number; wz: number; dirX: number; dirZ: number; outsideWx: number; outsideWz: number } {
  const gate = getBuildingGateLocal(b.type, b.size);
  const inside = buildingLocalToWorld(b, gate.mx, gate.mz, mapSize);
  const outside = buildingLocalToWorld(b, gate.mx, b.size / 2 + 0.52, mapSize);
  const ang = (b.rotation * Math.PI) / 2;
  return {
    wx: inside.wx,
    wz: inside.wz,
    outsideWx: outside.wx,
    outsideWz: outside.wz,
    dirX: Math.sin(ang),
    dirZ: Math.cos(ang),
  };
}

/** 建物の周囲1マス以内にある攻撃可能タイル候補一覧 */
export function getBuildingPerimeterTiles(
  b: Pick<BuildingInstance, 'originX' | 'originZ' | 'size'>,
  mapSize: number
): Array<{ tx: number; tz: number; wx: number; wz: number }> {
  const half = mapSize / 2;
  const out: Array<{ tx: number; tz: number; wx: number; wz: number }> = [];
  for (let dz = -1; dz <= b.size; dz++) {
    for (let dx = -1; dx <= b.size; dx++) {
      if (dx >= 0 && dx < b.size && dz >= 0 && dz < b.size) continue;
      const tx = b.originX + dx;
      const tz = b.originZ + dz;
      if (tx < 0 || tz < 0 || tx >= mapSize || tz >= mapSize) continue;
      out.push({ tx, tz, wx: tx - half + 0.5, wz: tz - half + 0.5 });
    }
  }
  return out;
}

/** 農場の畑内の作業地点ローカル座標（水田サブセル内の歩行可能な地点） */
export function getFarmFieldLocalSpots(): Array<{ mx: number; mz: number }> {
  return [
    { mx: -0.78, mz: -0.68 },
    { mx: -0.78, mz: 0.65 },
    { mx: -0.45, mz: -0.05 },
    { mx: -1.02, mz: 0.08 },
  ];
}

/** 兵舎の庭に兵士10人が重ならず整列するローカル座標（2列×5人、塀・建物・ラックから完全離隔） */
export function getBarracksCourtyardLocalSpots(): Array<{ x: number; y: number; z: number }> {
  const spots: Array<{ x: number; y: number; z: number }> = [];
  for (let r = 0; r < 2; r++) {
    for (let c = 0; c < 5; c++) {
      spots.push({
        x: -1.24 + c * 0.62,
        y: 0.24,
        z: 0.78 + r * 0.68,
      });
    }
  }
  return spots;
}

/** 兵舎の庭に入りきらない（11人目以降）兵士の門外整列ワールド座標 */
export function getBarracksOverflowWorldSpot(
  b: Pick<BuildingInstance, 'originX' | 'originZ' | 'size' | 'rotation'>,
  overflowIndex: number,
  mapSize: number
): { wx: number; wz: number } {
  const col = overflowIndex % 5;
  const row = Math.floor(overflowIndex / 5);
  const mx = (col - 2) * 0.68;
  const mz = b.size / 2 + 0.78 + row * 0.74;
  return buildingLocalToWorld(b, mx, mz, mapSize);
}

/**
 * 建物の外側の世界と繋がっている全通行可能タイルのBFSマスクを計算（閉じ込め救出用）
 */
export function computeExteriorReachableMask(
  map: MapData,
  buildingMap: Map<string, BuildingInstance>
): Uint8Array {
  const size = map.size;
  const total = size * size;
  const reachable = new Uint8Array(total);
  const queue = new Int32Array(total);
  let head = 0;
  let tail = 0;

  const canWalk = (idx: number): boolean => {
    const t = map.tiles[idx];
    if (t.road !== 'bridge' && (t.isRiver || t.biome === 'water')) return false;
    if (t.buildingId !== null) {
      const b = buildingMap.get(t.buildingId);
      if (!b || !isBuildingTileWalkable(b, t.x, t.z, size)) return false;
    }
    return true;
  };

  for (let z = 0; z < size; z++) {
    for (let x = 0; x < size; x++) {
      const isEdge = x === 0 || z === 0 || x === size - 1 || z === size - 1;
      const idx = z * size + x;
      if (!canWalk(idx)) continue;
      if (isEdge || (map.tiles[idx].buildingId === null && map.tiles[idx].nationId === -1 && (x + z) % 7 === 0)) {
        reachable[idx] = 1;
        queue[tail++] = idx;
      }
    }
  }

  if (tail === 0) {
    for (let idx = 0; idx < total; idx++) {
      if (map.tiles[idx].buildingId === null && canWalk(idx)) {
        reachable[idx] = 1;
        queue[tail++] = idx;
        break;
      }
    }
  }

  const dirs = [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
  ];
  while (head < tail) {
    const cur = queue[head++];
    const cx = cur % size;
    const cz = (cur / size) | 0;
    const ch = map.tiles[cur].height;
    for (let d = 0; d < 4; d++) {
      const nx = cx + dirs[d][0];
      const nz = cz + dirs[d][1];
      if (nx < 0 || nz < 0 || nx >= size || nz >= size) continue;
      const nIdx = nz * size + nx;
      if (reachable[nIdx]) continue;
      if (!canWalk(nIdx)) continue;
      const nt = map.tiles[nIdx];
      const maxDiff =
        map.tiles[cur].road === 'bridge' || nt.road === 'bridge' ? 1.25 : 0.55;
      if (Math.abs(nt.height - ch) > maxDiff) continue;
      reachable[nIdx] = 1;
      queue[tail++] = nIdx;
    }
  }

  return reachable;
}

/** 閉じ込められた/通行不可地点の座標から、外につながる最寄りの通行可能ワールド座標を返す */
export function findNearestExteriorTile(
  map: MapData,
  buildingMap: Map<string, BuildingInstance>,
  exteriorMask: Uint8Array,
  wx: number,
  wz: number,
  maxRadius = 12,
  isForbiddenTile?: (tx: number, tz: number) => boolean
): { wx: number; wz: number; tx: number; tz: number } | null {
  const size = map.size;
  const half = size / 2;
  const cx = Math.max(0, Math.min(size - 1, Math.floor(wx + half)));
  const cz = Math.max(0, Math.min(size - 1, Math.floor(wz + half)));

  const isGood = (tx: number, tz: number): boolean => {
    const idx = tz * size + tx;
    if (!exteriorMask[idx]) return false;
    if (isForbiddenTile && isForbiddenTile(tx, tz)) return false;
    const t = map.tiles[idx];
    if (t.buildingId !== null) {
      const b = buildingMap.get(t.buildingId);
      if (!b || !isBuildingTileWalkable(b, tx, tz, size)) return false;
    }
    return true;
  };

  if (isGood(cx, cz)) {
    const t = map.tiles[cz * size + cx];
    if (t.buildingId === null) {
      return { wx: cx - half + 0.5, wz: cz - half + 0.5, tx: cx, tz: cz };
    }
  }

  for (let r = 1; r <= maxRadius; r++) {
    let best: { wx: number; wz: number; tx: number; tz: number; d: number } | null = null;
    for (let dz = -r; dz <= r; dz++) {
      for (let dx = -r; dx <= r; dx++) {
        if (Math.abs(dx) !== r && Math.abs(dz) !== r) continue;
        const nx = cx + dx;
        const nz = cz + dz;
        if (nx < 0 || nz < 0 || nx >= size || nz >= size) continue;
        if (!isGood(nx, nz)) continue;
        const t = map.tiles[nz * size + nx];
        const penalty = t.buildingId !== null ? 9 : 0;
        const d = dx * dx + dz * dz + penalty;
        if (!best || d < best.d) {
          best = {
            wx: nx - half + 0.5,
            wz: nz - half + 0.5,
            tx: nx,
            tz: nz,
            d,
          };
        }
      }
    }
    if (best) return { wx: best.wx, wz: best.wz, tx: best.tx, tz: best.tz };
  }
  return null;
}

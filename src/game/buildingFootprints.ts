import type { BuildingType } from './config';
import type { BuildingInstance, MapData } from './types';

/**
 * 仕様書6：すべての建物の1×1マスごとの通行定義（単一情報源）
 * - ローカル座標 (lx, lz) は rotation=0 時、前面（門・出入口）が +Z（lz = size - 1）
 * - '.' = 通行可能（庭、門、出入口、農場の畑）
 * - '#' = 通行不可（壁、屋根のある部分、塀）
 * - 建物を回転すると同じ回転で通行定義も回転する
 */
const FOOTPRINT_STRINGS: Record<BuildingType, string[]> = {
  // 5×5 宮廷：周囲を塀で囲い、前面中央(2,4)の門からのみ出入り。中庭(1..3,3)は通行可
  capital: [
    '#####',
    '#####',
    '#####',
    '#...#',
    '##.##',
  ],
  // 5×5 兵舎（訓練所）：奥の武館(0..1)は不可、庭(1..3,2..3)と正面門(2,4)は可
  barracks: [
    '#####',
    '#####',
    '#...#',
    '#...#',
    '##.##',
  ],
  // 3×3 農場：畑と前面は可、右奥の納屋は不可
  farm: [
    '..#',
    '..#',
    '...',
  ],
  // 3×3 伐採所：左奥の作業小屋は不可、丸太庭・前面は可
  lumber: [
    '##.',
    '#..',
    '...',
  ],
  // 3×3 石切場：左奥の段丘・右奥の石工小屋は不可、中央と前面は可
  quarry: [
    '#.#',
    '...',
    '...',
  ],
  // 2×2 民家：奥の建物本体は不可、前面の出入口は可
  house: [
    '##',
    '..',
  ],
  // 3×3 倉庫：奥〜中央の土蔵本体は不可、前面の積み下ろし場は可
  warehouse: [
    '###',
    '###',
    '...',
  ],
  // 1×1 道・橋：全面通行可
  road: ['.'],
  bridge: ['.'],
};

const PASSABLE_GRID: Record<BuildingType, boolean[][]> = Object.fromEntries(
  (Object.keys(FOOTPRINT_STRINGS) as BuildingType[]).map((type) => [
    type,
    FOOTPRINT_STRINGS[type].map((row) => Array.from(row).map((ch) => ch === '.')),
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

/** 敷地内の特定タイル (tx, tz) が歩行可能か判定（A*経路探索・移動で共通利用） */
export function isBuildingTileWalkable(
  b: Pick<BuildingInstance, 'type' | 'originX' | 'originZ' | 'size' | 'rotation' | 'completed'>,
  tx: number,
  tz: number,
  mapSize: number
): boolean {
  // 建設中の足場も全面不可ではなく出入口外周のみ可（完了後は定義通り）
  if (!b.completed) return false;
  const grid = PASSABLE_GRID[b.type];
  if (!grid) return false;
  const halfMap = mapSize / 2;
  const wx = tx - halfMap + 0.5;
  const wz = tz - halfMap + 0.5;
  const { mx, mz } = worldToBuildingLocal(b, wx, wz, mapSize);
  const lx = Math.floor(mx + b.size / 2);
  const lz = Math.floor(mz + b.size / 2);
  if (lx < 0 || lz < 0 || lx >= b.size || lz >= b.size) return false;
  return grid[lz][lx];
}

/**
 * ワールド座標 (wx, wz) が建物敷地内で通行可能か判定
 * - 1×1タイル定義をベースに、宮廷・兵舎は3Dの塀・本殿と一致する精細チェックも行う
 */
export function isBuildingWorldPosWalkable(
  b: Pick<BuildingInstance, 'type' | 'originX' | 'originZ' | 'size' | 'rotation' | 'completed'>,
  wx: number,
  wz: number,
  mapSize: number
): boolean {
  if (!b.completed) return false;
  const halfMap = mapSize / 2;
  const tx = Math.floor(wx + halfMap);
  const tz = Math.floor(wz + halfMap);
  if (!isBuildingTileWalkable(b, tx, tz, mapSize)) return false;

  // 塀・本殿にめり込まない精細チェック（1×1グリッドと整合）
  const { mx, mz } = worldToBuildingLocal(b, wx, wz, mapSize);
  if (b.type === 'capital') {
    // 塀（左右 |mx|>2.05, 奥 mz<-2.05, 前 mz>2.05 かつ門幅 |mx|>0.58）
    if (Math.abs(mx) > 1.98) return false;
    if (mz < -1.98) return false;
    if (mz > 1.98 && Math.abs(mx) > 0.55) return false;
    // 宮廷本殿
    if (Math.abs(mx) < 1.48 && mz < 1.02) return false;
  } else if (b.type === 'barracks') {
    if (Math.abs(mx) > 1.98) return false;
    if (mz < 0.05) return false;
    if (mz > 1.98 && Math.abs(mx) > 0.65) return false;
  }
  return true;
}

/** 建物の門・出入口のローカル位置（回転前） */
export function getBuildingGateLocal(type: BuildingType, size: number): { mx: number; mz: number } {
  if (type === 'capital' || type === 'barracks') {
    return { mx: 0, mz: size / 2 - 0.5 };
  }
  return { mx: 0, mz: size / 2 - 0.45 };
}

/** 兵舎の庭に兵士10人が重ならず整列するローカル座標（2列×5人、塀・建物から完全離隔） */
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

  // 外周または水域隣接の平坦な空き陸地からフラッドフィル開始
  for (let z = 0; z < size; z++) {
    for (let x = 0; x < size; x++) {
      const isEdge = x === 0 || z === 0 || x === size - 1 || z === size - 1;
      const idx = z * size + x;
      if (!canWalk(idx)) continue;
      if (isEdge || (map.tiles[idx].buildingId === null && map.tiles[idx].nationId === -1 && (x + z) % 7 === 0)) {
        // 建物外の無所属平地をシードにして、閉じ込められた小空間以外を網羅
        reachable[idx] = 1;
        queue[tail++] = idx;
      }
    }
  }

  // 念のためシード0個なら最初の非建物空きタイルを追加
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
  maxRadius = 12
): { wx: number; wz: number; tx: number; tz: number } | null {
  const size = map.size;
  const half = size / 2;
  const cx = Math.max(0, Math.min(size - 1, Math.floor(wx + half)));
  const cz = Math.max(0, Math.min(size - 1, Math.floor(wz + half)));

  const isGood = (tx: number, tz: number): boolean => {
    const idx = tz * size + tx;
    if (!exteriorMask[idx]) return false;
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
        // できれば建物外の平地を優先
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

import type { BuildingType } from './config';
import type { BuildingInstance, MapData } from './types';

/**
 * 仕様書11：建物通行・視線・攻撃の単一データ（1マス＝3×3サブセル細分化）
 * - ローカル座標 (mx, mz) は rotation=0 時、前面（門・出入口）が +Z
 * - '.' = 通行可能（門、出入口、農場の畑、兵舎の庭、荷下し場）
 * - '#' = 通行不可（壁、塀、屋根のある建物本体、城壁）
 * - 'G' = 城門扉（平時は通行可、戦時は味方のみ通行可・敵は通行不可＆視線遮断）
 * - 長方形建物（大城門 2×1 等）に対応
 */
export const SUBCELLS_PER_TILE = 3;

const SUBCELL_FOOTPRINT_STRINGS: Record<BuildingType, string[]> = {
  // 5×5 宮廷 (15×15)：建物・塀は '#'、正門から中庭の石畳道(sx=6..8, sz=10..14)は '.'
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
  // 4×4 役所 (12×12)：奥の庁舎・両脇の塀は '#'、前庭と正門(sx=4..7, sz=8..11)は '.'
  office: [
    '############',
    '############',
    '############',
    '############',
    '############',
    '############',
    '#..........#',
    '#..........#',
    '#..........#',
    '#..........#',
    '####....####',
    '####....####',
  ],
  // 7×7 市場 (21×21)：塀を撤去し四方すべて通行可・5屋台カウンター(sz=5)のみ障害物
  market: [
    '.....................',
    '.....................',
    '.....................',
    '.....................',
    '.....................',
    '..##..##.###.##..##..',
    '.....................',
    '.....................',
    '.....................',
    '.....................',
    '.....................',
    '.....................',
    '.....................',
    '.....................',
    '.....................',
    '.....................',
    '.....................',
    '.....................',
    '.....................',
    '.....................',
    '.....................',
  ],
  // 5×5 兵舎 (15×15)：奥の武館・周囲塀は '#'、訓練用の庭・正門は '.'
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
  // 3×3 農場 (9×9)：右奥の納屋は '#'、左側の水田・前面は '.'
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
  // 3×3 伐採所 (9×9)：仕様書18 — 小屋部分（左奥4×4サブセル）のみ '#'、丸太積みを含む他の通行不可を全解除
  lumber: [
    '.........',
    '.####....',
    '.####....',
    '.####....',
    '.####....',
    '.........',
    '.........',
    '.........',
    '.........',
  ],
  // 3×3 石切場 (9×9)：左奥段丘・右奥石工小屋は '#'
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
  // 3×5 漁港 (9×15)：上9行(sz=0..8)が陸3×3（小屋と荷捌場）、下6行(sz=9..14)が海上の桟橋3×2（中央通路のみ'.'）
  fishery: [
    '.........',
    '.####....',
    '.####....',
    '.####....',
    '.####....',
    '.........',
    '.........',
    '.........',
    '.........',
    '###...###',
    '###...###',
    '###...###',
    '###...###',
    '###...###',
    '###...###',
  ],
  // 3×3 民家 (9×9)：仕様書18 — 3×3（定員3人）へ変更、中央母屋が '#'、軒先・外周は '.'
  house: [
    '.........',
    '.#######.',
    '.#######.',
    '.#######.',
    '.#######.',
    '.#######.',
    '.#######.',
    '.........',
    '.........',
  ],
  // 3×3 倉庫 (9×9)：中央土蔵本体は '#'、外周と前面荷捌き場は '.'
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
  // 3×3 見張り台 (9×9)：中央の石垣台座は '#'、外周と入口前面は '.'
  watchtower: [
    '.........',
    '.#######.',
    '.#######.',
    '.#######.',
    '.#######.',
    '.#######.',
    '.#######.',
    '.........',
    '.........',
  ],
  // 3×3 バリスタ (9×9)：中央の石造台座は '#'、外周と前面は '.'
  ballista: [
    '.........',
    '.#######.',
    '.#######.',
    '.#######.',
    '.#######.',
    '.#######.',
    '.#######.',
    '.........',
    '.........',
  ],
  // 1×1 城壁 (3×3)：全面 '#'
  wall: [
    '###',
    '###',
    '###',
  ],
  // 1×1 小城門 (3×3)：左右の石柱は '#'、中央が門扉 'G'
  gate_small: [
    '#G#',
    '#G#',
    '#G#',
  ],
  // 2×1 大城門 (6×3)：両端の石柱は '#'、中央4サブセルが門扉 'G'
  gate_large: [
    '#GGGG#',
    '#GGGG#',
    '#GGGG#',
  ],
  // 3×3 木材置き場 (9×9)：左奥に木小屋 '#'、右手前・全面は荷捌き '.'
  wood_yard: [
    '.........',
    '.####....',
    '.####....',
    '.####....',
    '.####....',
    '.........',
    '.........',
    '.........',
    '.........',
  ],
  // 3×3 石材置き場 (9×9)：左奥に資材小屋 '#'、右手前・全面は荷捌き '.'
  stone_yard: [
    '.........',
    '.####....',
    '.####....',
    '.####....',
    '.####....',
    '.........',
    '.........',
    '.........',
    '.........',
  ],
  // 4×4 鍛冶屋 (12×12)：奥の炉・作業小屋は '#'、手前の金床作業庭は '.'
  blacksmith: [
    '############',
    '############',
    '############',
    '############',
    '############',
    '############',
    '############',
    '##........##',
    '............',
    '............',
    '............',
    '............',
  ],
  // 1×1 道・橋 (3×3)：全面通行可
  road: ['...', '...', '...'],
  bridge: ['...', '...', '...'],
};

const LEGACY_HOUSE_2X2_STRINGS: string[] = [
  '######',
  '######',
  '######',
  '######',
  '######',
  '......',
];

export type SubcellCode = '.' | '#' | 'G';

const SUBCELL_CODES: Record<BuildingType, SubcellCode[][]> = Object.fromEntries(
  (Object.keys(SUBCELL_FOOTPRINT_STRINGS) as BuildingType[]).map((type) => [
    type,
    SUBCELL_FOOTPRINT_STRINGS[type].map((row) => Array.from(row) as SubcellCode[]),
  ])
) as Record<BuildingType, SubcellCode[][]>;

const LEGACY_HOUSE_2X2_CODES: SubcellCode[][] = LEGACY_HOUSE_2X2_STRINGS.map(
  (row) => Array.from(row) as SubcellCode[]
);

/**
 * Ver.0.25：移動・経路探索の単一タイル通行データ（1マス単位）
 * - '.' = マス全体が通行可能
 * - '#' = マス全体が通行不可
 * - 'G' = 城門（味方は通行可・敵は通行不可）
 * - 経路探索・移動の両方がこの表のみを使用する（別判定なし）
 */
const TILE_FOOTPRINT_STRINGS: Record<BuildingType, string[]> = {
  capital: ['#####', '#####', '#####', '##.##', '##.##'],
  office: ['####', '####', '#..#', '#..#'],
  market: ['.......', '.......', '.......', '.......', '.......', '.......', '.......'],
  barracks: ['#####', '#####', '#####', '#...#', '#...#'],
  blacksmith: ['####', '####', '####', '....'],
  farm: ['..#', '..#', '...'],
  lumber: ['##.', '##.', '...'],
  quarry: ['###', '#..', '...'],
  fishery: ['##.', '##.', '...', '###', '###'],
  house: ['###', '###', '...'],
  warehouse: ['###', '###', '...'],
  watchtower: ['###', '###', '...'],
  ballista: ['###', '###', '...'],
  wall: ['#'],
  gate_small: ['G'],
  gate_large: ['GG'],
  wood_yard: ['##.', '#..', '...'],
  stone_yard: ['##.', '#..', '...'],
  road: ['.'],
  bridge: ['.'],
};

const LEGACY_HOUSE_2X2_TILE_STRINGS: string[] = ['##', '..'];

const TILE_CODES: Record<BuildingType, SubcellCode[][]> = Object.fromEntries(
  (Object.keys(TILE_FOOTPRINT_STRINGS) as BuildingType[]).map((type) => [
    type,
    TILE_FOOTPRINT_STRINGS[type].map((row) => Array.from(row) as SubcellCode[]),
  ])
) as Record<BuildingType, SubcellCode[][]>;

const LEGACY_HOUSE_2X2_TILE_CODES: SubcellCode[][] = LEGACY_HOUSE_2X2_TILE_STRINGS.map(
  (row) => Array.from(row) as SubcellCode[]
);

function getTileGridForBuilding(
  b: Pick<BuildingInstance, 'type' | 'size' | 'sizeX' | 'sizeZ'>
): SubcellCode[][] | undefined {
  if (b.type === 'house' && b.size === 2) {
    return LEGACY_HOUSE_2X2_TILE_CODES;
  }
  return TILE_CODES[b.type];
}

function getSubcellGridForBuilding(
  b: Pick<BuildingInstance, 'type' | 'size' | 'sizeX' | 'sizeZ'>
): SubcellCode[][] | undefined {
  if (b.type === 'house' && b.size === 2) {
    return LEGACY_HOUSE_2X2_CODES;
  }
  return SUBCELL_CODES[b.type];
}

/** rotation=0 時の横幅・奥行 */
export function getBuildingLocalDims(
  b: Pick<BuildingInstance, 'type' | 'size' | 'sizeX' | 'sizeZ'>
): { lx: number; lz: number } {
  if (b.sizeX && b.sizeZ) return { lx: b.sizeX, lz: b.sizeZ };
  if (b.type === 'gate_large') return { lx: 2, lz: 1 };
  return { lx: b.size, lz: b.size };
}

/** 回転後のワールド上のタイル占有サイズ (wx, wz) */
export function getBuildingWorldSpan(
  type: BuildingType,
  size: number,
  rotation: number,
  sizeX?: number,
  sizeZ?: number
): { spanX: number; spanZ: number; localX: number; localZ: number } {
  const lx = sizeX ?? (type === 'gate_large' ? 2 : size);
  const lz = sizeZ ?? (type === 'gate_large' ? 1 : size);
  const r = ((rotation % 4) + 4) % 4;
  if (r % 2 === 1) {
    return { spanX: lz, spanZ: lx, localX: lx, localZ: lz };
  }
  return { spanX: lx, spanZ: lz, localX: lx, localZ: lz };
}

/** ワールド座標 (wx, wz) を建物の rotation=0 ローカル座標 (mx, mz) へ逆回転変換 */
export function worldToBuildingLocal(
  b: Pick<BuildingInstance, 'type' | 'originX' | 'originZ' | 'size' | 'sizeX' | 'sizeZ' | 'rotation'>,
  wx: number,
  wz: number,
  mapSize: number
): { mx: number; mz: number } {
  const halfMap = mapSize / 2;
  const { spanX, spanZ } = getBuildingWorldSpan(b.type, b.size, b.rotation, b.sizeX, b.sizeZ);
  const cx = b.originX + spanX / 2 - halfMap;
  const cz = b.originZ + spanZ / 2 - halfMap;
  const dx = wx - cx;
  const dz = wz - cz;
  const r = ((b.rotation % 4) + 4) % 4;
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
  b: Pick<BuildingInstance, 'type' | 'originX' | 'originZ' | 'size' | 'sizeX' | 'sizeZ' | 'rotation'>,
  mx: number,
  mz: number,
  mapSize: number
): { wx: number; wz: number } {
  const halfMap = mapSize / 2;
  const { spanX, spanZ } = getBuildingWorldSpan(b.type, b.size, b.rotation, b.sizeX, b.sizeZ);
  const cx = b.originX + spanX / 2 - halfMap;
  const cz = b.originZ + spanZ / 2 - halfMap;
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

export interface GatePassContext {
  actorNationId?: number;
  isOwnerAtWar?: (nationId: number) => boolean;
}

/** 建物ローカル座標のサブセルコードを返す */
export function getBuildingSubcellCodeAtWorld(
  b: Pick<BuildingInstance, 'type' | 'originX' | 'originZ' | 'size' | 'sizeX' | 'sizeZ' | 'rotation' | 'completed'>,
  wx: number,
  wz: number,
  mapSize: number
): SubcellCode | null {
  const grid = getSubcellGridForBuilding(b);
  if (!grid) return null;
  const { lx, lz } = getBuildingLocalDims(b);
  const { mx, mz } = worldToBuildingLocal(b, wx, wz, mapSize);
  const subX = lx * SUBCELLS_PER_TILE;
  const subZ = lz * SUBCELLS_PER_TILE;
  const sx = Math.floor((mx + lx / 2) * SUBCELLS_PER_TILE);
  const sz = Math.floor((mz + lz / 2) * SUBCELLS_PER_TILE);
  if (sx < 0 || sz < 0 || sx >= subX || sz >= subZ) return null;
  return grid[sz]?.[sx] ?? '#';
}

/** 建物敷地内の特定タイル (tx, tz) の単一通行コードを返す */
export function getBuildingTileCode(
  b: Pick<BuildingInstance, 'type' | 'originX' | 'originZ' | 'size' | 'sizeX' | 'sizeZ' | 'rotation' | 'completed'>,
  tx: number,
  tz: number,
  mapSize: number
): SubcellCode | null {
  const grid = getTileGridForBuilding(b);
  if (!grid) return null;
  const { lx, lz } = getBuildingLocalDims(b);
  const halfMap = mapSize / 2;
  const wx = tx - halfMap + 0.5;
  const wz = tz - halfMap + 0.5;
  const { mx, mz } = worldToBuildingLocal(b, wx, wz, mapSize);
  const gx = Math.floor(mx + lx / 2);
  const gz = Math.floor(mz + lz / 2);
  if (gx < 0 || gz < 0 || gx >= lx || gz >= lz) return null;
  return grid[gz]?.[gx] ?? '#';
}

/** 敷地内の特定タイル (tx, tz) が歩行可能か判定（単一タイル通行データのみを参照） */
export function isBuildingTileWalkable(
  b: Pick<BuildingInstance, 'type' | 'nationId' | 'originX' | 'originZ' | 'size' | 'sizeX' | 'sizeZ' | 'rotation' | 'completed' | 'gateOpen'>,
  tx: number,
  tz: number,
  mapSize: number,
  ctx?: GatePassContext
): boolean {
  if (!b.completed) return false;
  const code = getBuildingTileCode(b, tx, tz, mapSize);
  if (code === '.') return true;
  if (code === 'G') {
    const actorNation = ctx?.actorNationId;
    if (actorNation !== undefined && actorNation !== b.nationId) {
      // 敵は平時でも戦時でも城門が閉じていようが開いていようが通れない
      return false;
    }
    return true;
  }
  return false;
}

/**
 * 建物敷地内のタイル (tx, tz) を経路ノードに使う際、タイル中心が通行不可サブセル('#')なら
 * 同一タイル内の最も広く開けた通行可能サブセル座標を返す（引っかかり防止）
 */
export function getWalkableBuildingTilePointWorld(
  b: Pick<BuildingInstance, 'type' | 'nationId' | 'originX' | 'originZ' | 'size' | 'sizeX' | 'sizeZ' | 'rotation' | 'completed' | 'gateOpen'>,
  tx: number,
  tz: number,
  mapSize: number,
  ctx?: GatePassContext
): { wx: number; wz: number } | null {
  if (!b.completed) return null;
  const halfMap = mapSize / 2;
  const cx = tx - halfMap + 0.5;
  const cz = tz - halfMap + 0.5;
  if (isBuildingWorldPosWalkable(b, cx, cz, mapSize, ctx)) {
    return null;
  }
  const step = 1 / SUBCELLS_PER_TILE;
  let best: { wx: number; wz: number; score: number } | null = null;
  for (let oz = -1; oz <= 1; oz++) {
    for (let ox = -1; ox <= 1; ox++) {
      if (ox === 0 && oz === 0) continue;
      const sx = cx + ox * step;
      const sz = cz + oz * step;
      if (!isBuildingWorldPosWalkable(b, sx, sz, mapSize, ctx)) continue;
      let openNeighbors = 0;
      if (isBuildingWorldPosWalkable(b, sx + step, sz, mapSize, ctx)) openNeighbors++;
      if (isBuildingWorldPosWalkable(b, sx - step, sz, mapSize, ctx)) openNeighbors++;
      if (isBuildingWorldPosWalkable(b, sx, sz + step, mapSize, ctx)) openNeighbors++;
      if (isBuildingWorldPosWalkable(b, sx, sz - step, mapSize, ctx)) openNeighbors++;
      const distPenalty = Math.abs(ox) + Math.abs(oz);
      const score = openNeighbors * 4 - distPenalty;
      if (!best || score > best.score) {
        best = { wx: sx, wz: sz, score };
      }
    }
  }
  return best ? { wx: best.wx, wz: best.wz } : null;
}

/** 隣接2タイル (tx0,tz0) -> (tx1,tz1) の共有辺をサブセル単位で通過できるか判定（外壁・屋台・塀のすり抜け防止） */
export function canCrossBuildingTileEdge(
  bFrom: Pick<BuildingInstance, 'type' | 'nationId' | 'originX' | 'originZ' | 'size' | 'sizeX' | 'sizeZ' | 'rotation' | 'completed' | 'gateOpen'> | null,
  bTo: Pick<BuildingInstance, 'type' | 'nationId' | 'originX' | 'originZ' | 'size' | 'sizeX' | 'sizeZ' | 'rotation' | 'completed' | 'gateOpen'> | null,
  tx0: number,
  tz0: number,
  tx1: number,
  tz1: number,
  mapSize: number,
  ctx?: GatePassContext
): boolean {
  if (!bFrom && !bTo) return true;
  const dx = tx1 - tx0;
  const dz = tz1 - tz0;
  if (Math.abs(dx) + Math.abs(dz) !== 1) return true;
  const halfMap = mapSize / 2;
  const edgeX = (tx0 + tx1) * 0.5 + 0.5 - halfMap;
  const edgeZ = (tz0 + tz1) * 0.5 + 0.5 - halfMap;
  const perpX = dz !== 0 ? 1 : 0;
  const perpZ = dx !== 0 ? 1 : 0;
  const eps = 0.16;
  const step = 1 / SUBCELLS_PER_TILE;

  const passSlice = (s: number) => {
    const sx = edgeX + perpX * s;
    const sz = edgeZ + perpZ * s;
    const fromOk =
      !bFrom ||
      isBuildingWorldPosWalkable(bFrom, sx - dx * eps, sz - dz * eps, mapSize, ctx);
    if (!fromOk) return false;
    return (
      !bTo ||
      isBuildingWorldPosWalkable(bTo, sx + dx * eps, sz + dz * eps, mapSize, ctx)
    );
  };

  if (!passSlice(0)) return false;
  return passSlice(-step) || passSlice(step);
}

/** ワールド座標 (wx, wz) が建物敷地内で通行可能か判定（3×3サブセル定義に直接照合） */
export function isBuildingWorldPosWalkable(
  b: Pick<BuildingInstance, 'type' | 'nationId' | 'originX' | 'originZ' | 'size' | 'sizeX' | 'sizeZ' | 'rotation' | 'completed' | 'gateOpen'>,
  wx: number,
  wz: number,
  mapSize: number,
  ctx?: GatePassContext
): boolean {
  if (!b.completed) return false;
  const code = getBuildingSubcellCodeAtWorld(b, wx, wz, mapSize);
  if (code === null) return false;
  if (code === '.') return true;
  if (code === 'G') {
    const actorNation = ctx?.actorNationId;
    if (actorNation !== undefined && actorNation !== b.nationId) {
      return false;
    }
    return true;
  }
  return false;
}

/** 視線・攻撃が建物内の特定ワールド座標を通過できるか（壁・塀・閉じた城門・未完成除く） */
export function isBuildingWorldPosTransparent(
  b: Pick<BuildingInstance, 'type' | 'nationId' | 'originX' | 'originZ' | 'size' | 'sizeX' | 'sizeZ' | 'rotation' | 'completed' | 'gateOpen'>,
  wx: number,
  wz: number,
  mapSize: number,
  isOwnerAtWar?: (nationId: number) => boolean
): boolean {
  if (!b.completed) return true; // 建設予定は視線を遮らない
  const code = getBuildingSubcellCodeAtWorld(b, wx, wz, mapSize);
  if (code === null) return true;
  if (code === '.') return true;
  if (code === 'G') {
    const atWar = isOwnerAtWar ? isOwnerAtWar(b.nationId) : false;
    if (!atWar || b.gateOpen) return true;
    return false;
  }
  return false;
}

/**
 * 単一3×3サブセル判定データを使った視線・攻撃レイキャスト（DDAサンプリング）
 * - 壁・塀・城壁・閉じた城門を厳密に遮断する
 */
export function hasLineOfSightSubcell(
  map: MapData,
  buildingMap: Map<string, BuildingInstance>,
  x0: number,
  z0: number,
  x1: number,
  z1: number,
  isOwnerAtWar?: (nationId: number) => boolean
): boolean {
  const dx = x1 - x0;
  const dz = z1 - z0;
  const dist = Math.hypot(dx, dz);
  if (dist < 0.05) return true;
  const step = 1 / (SUBCELLS_PER_TILE * 1.8); // サブセルより細かい刻みですり抜け防止
  const steps = Math.ceil(dist / step);
  const size = map.size;
  const half = size / 2;

  for (let i = 1; i < steps; i++) {
    const t = i / steps;
    const wx = x0 + dx * t;
    const wz = z0 + dz * t;
    const tx = Math.floor(wx + half);
    const tz = Math.floor(wz + half);
    if (tx < 0 || tz < 0 || tx >= size || tz >= size) return false;
    const tile = map.tiles[tz * size + tx];
    if (!tile.buildingId) continue;
    const b = buildingMap.get(tile.buildingId);
    if (!b) continue;
    if (!isBuildingWorldPosTransparent(b, wx, wz, size, isOwnerAtWar)) {
      return false;
    }
  }
  return true;
}

/** 視界コーン描画用：特定方向へ壁で遮られるまでの最大距離を返す */
export function castVisionRayDistance(
  map: MapData,
  buildingMap: Map<string, BuildingInstance>,
  x0: number,
  z0: number,
  angleRad: number,
  maxDist: number,
  isOwnerAtWar?: (nationId: number) => boolean
): number {
  const dirX = Math.sin(angleRad);
  const dirZ = Math.cos(angleRad);
  const step = 0.22;
  const size = map.size;
  const half = size / 2;

  for (let d = step; d <= maxDist; d += step) {
    const wx = x0 + dirX * d;
    const wz = z0 + dirZ * d;
    const tx = Math.floor(wx + half);
    const tz = Math.floor(wz + half);
    if (tx < 0 || tz < 0 || tx >= size || tz >= size) return d;
    const tile = map.tiles[tz * size + tx];
    if (!tile.buildingId) continue;
    const b = buildingMap.get(tile.buildingId);
    if (!b) continue;
    if (!isBuildingWorldPosTransparent(b, wx, wz, size, isOwnerAtWar)) {
      return Math.max(0.2, d - step * 0.5);
    }
  }
  return maxDist;
}

/** 城門の出入り口マス（前後1マス）を返す */
export function getGateDoorwayTiles(
  b: Pick<BuildingInstance, 'type' | 'originX' | 'originZ' | 'size' | 'sizeX' | 'sizeZ' | 'rotation'>,
  mapSize: number
): Array<{ tx: number; tz: number }> {
  if (b.type !== 'gate_small' && b.type !== 'gate_large') return [];
  const half = mapSize / 2;
  const { spanX, spanZ } = getBuildingWorldSpan(b.type, b.size, b.rotation, b.sizeX, b.sizeZ);
  const out: Array<{ tx: number; tz: number }> = [];
  const seen = new Set<number>();
  const r = ((b.rotation % 4) + 4) % 4;
  // rotation=0/2 は前後(+Z/-Z)、rotation=1/3 は左右(+X/-X)
  const dirX = r === 1 ? 1 : r === 3 ? -1 : 0;
  const dirZ = r === 0 ? 1 : r === 2 ? -1 : 0;
  for (let z = 0; z < spanZ; z++) {
    for (let x = 0; x < spanX; x++) {
      const bx = b.originX + x;
      const bz = b.originZ + z;
      for (const s of [-1, 1]) {
        const tx = bx + dirX * s;
        const tz = bz + dirZ * s;
        if (tx < 0 || tz < 0 || tx >= mapSize || tz >= mapSize) continue;
        // 自身以外の前後マス
        if (tx >= b.originX && tx < b.originX + spanX && tz >= b.originZ && tz < b.originZ + spanZ) {
          continue;
        }
        const key = tz * mapSize + tx;
        if (seen.has(key)) continue;
        seen.add(key);
        out.push({ tx, tz });
      }
    }
  }
  void half;
  return out;
}

/** 調査オーバーレイ用：建物内の各マスの単一通行可否を列挙 */
export function getBuildingSubcellSamples(
  b: Pick<BuildingInstance, 'type' | 'nationId' | 'originX' | 'originZ' | 'size' | 'sizeX' | 'sizeZ' | 'rotation' | 'completed' | 'gateOpen'>,
  mapSize: number
): Array<{ wx: number; wz: number; walkable: boolean }> {
  const { spanX, spanZ } = getBuildingWorldSpan(b.type, b.size, b.rotation, b.sizeX, b.sizeZ);
  const halfMap = mapSize / 2;
  const out: Array<{ wx: number; wz: number; walkable: boolean }> = [];
  for (let dz = 0; dz < spanZ; dz++) {
    for (let dx = 0; dx < spanX; dx++) {
      const tx = b.originX + dx;
      const tz = b.originZ + dz;
      const walkable = b.completed && isBuildingTileWalkable(b, tx, tz, mapSize);
      out.push({ wx: tx - halfMap + 0.5, wz: tz - halfMap + 0.5, walkable });
    }
  }
  return out;
}

/** 宮廷（capital）の「宮廷内の道」（正門内側石畳道：荷運び専用の積込・荷下場） */
export function getCapitalCarrierRoadTile(
  b: Pick<BuildingInstance, 'type' | 'originX' | 'originZ' | 'size' | 'sizeX' | 'sizeZ' | 'rotation'>,
  mapSize: number
): { tx: number; tz: number; wx: number; wz: number } {
  const wp = buildingLocalToWorld(b, 0, 1.4, mapSize);
  const halfMap = mapSize / 2;
  const tx = Math.max(0, Math.min(mapSize - 1, Math.floor(wp.wx + halfMap)));
  const tz = Math.max(0, Math.min(mapSize - 1, Math.floor(wp.wz + halfMap)));
  return { tx, tz, wx: wp.wx, wz: wp.wz };
}

/** 座標(tx, tz)がいずれかの宮廷の「扉の前の道」に該当するか判定 */
export function isCapitalCarrierRoadTile(
  capitals: Array<Pick<BuildingInstance, 'id' | 'type' | 'originX' | 'originZ' | 'size' | 'sizeX' | 'sizeZ' | 'rotation'>>,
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

/** 宮廷の門の外（正面通路をふさがない左右・外周）の休息・待機ワールド座標候補一覧 */
export function getCapitalGateExteriorSpots(
  b: Pick<BuildingInstance, 'type' | 'originX' | 'originZ' | 'size' | 'sizeX' | 'sizeZ' | 'rotation'>,
  mapSize: number
): Array<{ wx: number; wz: number }> {
  const localOffsets: Array<[number, number]> = [
    [-1.65, 3.05],
    [1.65, 3.05],
    [-1.55, 3.95],
    [1.55, 3.95],
    [-2.35, 3.65],
    [2.35, 3.65],
    [-2.5, 2.95],
    [2.5, 2.95],
    [0.0, 4.35],
  ];
  return localOffsets.map(([mx, mz]) => buildingLocalToWorld(b, mx, mz, mapSize));
}

/** 建物の門・出入口のローカル位置（回転前・建物内部側） */
export function getBuildingGateLocal(type: BuildingType, size: number, sizeZ?: number): { mx: number; mz: number } {
  const lz = sizeZ ?? (type === 'gate_large' ? 1 : type === 'fishery' ? 5 : size);
  if (type === 'capital') return { mx: 0, mz: 2.15 };
  if (type === 'office') return { mx: 0, mz: lz / 2 - 0.55 };
  if (type === 'market') return { mx: 0, mz: lz / 2 - 0.55 };
  if (type === 'barracks') return { mx: 0, mz: lz / 2 - 0.5 };
  if (type === 'house') return size === 2 ? { mx: -0.22, mz: lz / 2 - 0.22 } : { mx: 0, mz: lz / 2 - 0.3 };
  if (type === 'farm') return { mx: 0.25, mz: lz / 2 - 0.3 };
  if (type === 'lumber') return { mx: -0.45, mz: lz / 2 - 0.32 };
  if (type === 'quarry') return { mx: -0.05, mz: lz / 2 - 0.32 };
  if (type === 'fishery') return { mx: 0.55, mz: 0.15 }; // 陸上波止場側（mz=0.15, 北寄り小屋から海桟橋手前）
  if (type === 'warehouse') return { mx: 0, mz: lz / 2 - 0.48 };
  if (type === 'wood_yard' || type === 'stone_yard') return { mx: 0.45, mz: lz / 2 - 0.35 };
  if (type === 'watchtower' || type === 'ballista') return { mx: 0, mz: lz / 2 - 0.32 };
  if (type === 'blacksmith') return { mx: 0, mz: lz / 2 - 0.38 };
  if (type === 'gate_small' || type === 'gate_large') return { mx: 0, mz: 0 };
  return { mx: 0, mz: lz / 2 - 0.45 };
}

/** 市場の5屋台の横方向ローカル座標（rotation=0時） */
export const MARKET_STALL_OFFSETS_X: readonly number[] = [-2.4, -1.2, 0.0, 1.2, 2.4];

/**
 * 仕様書12：出入り口（緑色の点）— 1×1通行不可建物・道・橋以外の全建物で必ず建物内部に1つ持つ
 */
export function getBuildingEntrancePointLocal(
  b: Pick<BuildingInstance, 'type' | 'size' | 'sizeX' | 'sizeZ'>
): { mx: number; mz: number } | null {
  if (
    b.type === 'road' ||
    b.type === 'bridge' ||
    b.type === 'wall' ||
    b.type === 'gate_small' ||
    b.type === 'gate_large'
  ) {
    return null;
  }
  const { lz } = getBuildingLocalDims(b);
  return getBuildingGateLocal(b.type, b.size, lz);
}

/**
 * 仕様書12：荷物位置（緑色の点）— 全資源取扱建物（宮廷・倉庫・資材置き場・農場・伐採所・石切場・市場・漁港）で積荷/荷下に使用
 */
export function getBuildingCargoPointsLocal(
  b: Pick<BuildingInstance, 'type' | 'size' | 'sizeX' | 'sizeZ'>
): Array<{ mx: number; mz: number }> {
  switch (b.type) {
    case 'capital':
      return [{ mx: 0, mz: 1.4 }];
    case 'warehouse':
      return [{ mx: 0.45, mz: 1.22 }];
    case 'wood_yard':
    case 'stone_yard':
      return [{ mx: 0.65, mz: 1.05 }];
    case 'farm':
      return [{ mx: 0.75, mz: 1.22 }];
    case 'lumber':
      return [{ mx: 0.65, mz: 1.05 }];
    case 'quarry':
      return [{ mx: 0.55, mz: 1.22 }];
    case 'fishery':
      return [{ mx: 0.85, mz: -0.25 }]; // 陸3×3側の波止場積荷場
    case 'market':
      return [{ mx: 2.15, mz: 1.88 }];
    default:
      return [];
  }
}

/**
 * 仕様書12：職員位置・整列位置（青色の点）— 兵舎の整列位置（10）・市場の商人の位置（5）
 */
export function getBuildingStaffPointsLocal(
  b: Pick<BuildingInstance, 'type' | 'size' | 'sizeX' | 'sizeZ'>
): Array<{ mx: number; mz: number }> {
  if (b.type === 'barracks') {
    return getBarracksCourtyardLocalSpots().map((s) => ({ mx: s.x, mz: s.z }));
  }
  if (b.type === 'market') {
    return MARKET_STALL_OFFSETS_X.map((mx) => ({ mx, mz: -2.45 }));
  }
  return [];
}

/** 見張り台上の弓兵配置ローカル座標（最大4名） */
export function getWatchtowerArcherSpotsLocal(): Array<{ mx: number; my: number; mz: number }> {
  return [
    { mx: -0.52, my: 2.24, mz: -0.52 },
    { mx: 0.52, my: 2.24, mz: -0.52 },
    { mx: -0.52, my: 2.24, mz: 0.52 },
    { mx: 0.52, my: 2.24, mz: 0.52 },
  ];
}

/** 漁港の回転に応じた陸側3×3タイルと海側桟橋3×2タイルの絶対座標一覧 */
export function getFisheryTileRoles(
  originX: number,
  originZ: number,
  rotation: number
): {
  landTiles: Array<{ tx: number; tz: number }>;
  pierTiles: Array<{ tx: number; tz: number }>;
} {
  const r = ((rotation % 4) + 4) % 4;
  const landTiles: Array<{ tx: number; tz: number }> = [];
  const pierTiles: Array<{ tx: number; tz: number }> = [];
  const spanX = r % 2 === 1 ? 5 : 3;
  const spanZ = r % 2 === 1 ? 3 : 5;
  for (let dz = 0; dz < spanZ; dz++) {
    for (let dx = 0; dx < spanX; dx++) {
      const tx = originX + dx;
      const tz = originZ + dz;
      // rotation=0: mz<0.5 が dz=0..2 (陸), mz>=0.5 が dz=3..4 (桟橋)
      // rotation=1: wx=cx+mz -> dx=0..2 (陸), dx=3..4 (桟橋)
      // rotation=2: wz=cz-mz -> dz=2..4 (陸), dz=0..1 (桟橋)
      // rotation=3: wx=cx-mz -> dx=2..4 (陸), dx=0..1 (桟橋)
      const isPier =
        r === 0
          ? dz >= 3
          : r === 1
          ? dx >= 3
          : r === 2
          ? dz <= 1
          : dx <= 1;
      if (isPier) {
        pierTiles.push({ tx, tz });
      } else {
        landTiles.push({ tx, tz });
      }
    }
  }
  return { landTiles, pierTiles };
}

/** 市場の買い手が屋台前で並ぶローカル座標（5屋台それぞれに対応） */
export function getMarketBuyerPointsLocal(): Array<{ mx: number; mz: number }> {
  return MARKET_STALL_OFFSETS_X.map((mx) => ({ mx, mz: -0.78 }));
}

/** 建物のローカル座標 (mx, mz) におけるボクセル床上面の高さオフセット（baseHeight からの相対高さ） */
export function getBuildingPointFloorHeight(type: BuildingType, mx: number, mz: number): number {
  switch (type) {
    case 'capital':
      if (Math.abs(mx) <= 0.55 && mz >= 0.3 && mz <= 2.42) return 0.36; // 中庭の石畳道
      if (Math.abs(mx) <= 2.2 && Math.abs(mz) <= 2.2) return 0.32; // 砂利中庭
      return 0.24;
    case 'office':
      if (Math.abs(mx) <= 0.5 && mz >= 0.25 && mz <= 1.85) return 0.3; // 石畳参道
      if (Math.abs(mx) <= 1.75 && Math.abs(mz) <= 1.75) return 0.26; // 砂利
      return 0.2;
    case 'market':
      if (mx >= 1.32 && mx <= 2.98 && mz >= 0.87 && mz <= 2.23) return 0.3; // 荷積場の木製デッキ
      if (
        (Math.abs(mx) <= 0.68 && mz >= -0.76 && mz <= 3.16) ||
        (Math.abs(mx) <= 2.82 && mz >= -1.05 && mz <= -0.25)
      ) {
        return 0.26; // 石畳通路
      }
      if (Math.abs(mx) <= 3.23 && Math.abs(mz) <= 3.23) return 0.22; // 砂利広場
      return 0.16;
    case 'barracks':
      if (Math.abs(mx) <= 2.2 && mz >= -0.23 && mz <= 2.23) return 0.24; // 訓練用の土庭
      return 0.18;
    case 'warehouse':
      return 0.28; // 土蔵の石基礎上面
    case 'farm':
      if (mx >= -1.37 && mx <= 0.13 && ((mz >= -1.28 && mz <= -0.08) || (mz >= 0.05 && mz <= 1.25))) {
        return 0.24; // 水田水面
      }
      return 0.14; // 土面
    case 'lumber':
      return 0.12;
    case 'quarry':
      return 0.16;
    case 'fishery':
      return mz >= 0.5 ? 0.32 : 0.18;
    case 'house':
      return 0.16;
    case 'watchtower':
    case 'ballista':
      return 0.18;
    case 'wood_yard':
    case 'stone_yard':
      return 0.14;
    case 'blacksmith':
      return 0.18;
    default:
      return 0.16;
  }
}

/**
 * 出入り口と通り道をふさがない順番待ち待機座標候補をワールド座標で返す
 * - 建物の回転を反映し、出入り口や中央通路から外れた脇スペースを優先
 */
export function getBuildingQueueCandidatesWorld(
  b: Pick<BuildingInstance, 'type' | 'originX' | 'originZ' | 'size' | 'sizeX' | 'sizeZ' | 'rotation'>,
  kind: 'cargo' | 'buyer' | 'staff',
  mapSize: number,
  spotIndex = 0
): Array<{ wx: number; wz: number }> {
  const locals: Array<[number, number]> = [];
  if (kind === 'cargo') {
    switch (b.type) {
      case 'capital':
        // 宮廷内の道は幅1マスで狭いため、正門外の左右脇に整列して出入りを妨げない
        locals.push(
          [-1.55, 3.05],
          [1.55, 3.05],
          [-1.55, 3.85],
          [1.55, 3.85],
          [-2.3, 3.45],
          [2.3, 3.45]
        );
        break;
      case 'warehouse':
        locals.push([1.05, 1.25], [1.15, 2.05], [-1.05, 2.05], [-1.15, 1.25]);
        break;
      case 'wood_yard':
      case 'stone_yard':
        locals.push([0.95, 1.05], [0.65, 1.35], [-0.95, 1.05]);
        break;
      case 'farm':
        locals.push([1.18, 1.25], [1.18, 2.0], [-0.45, 2.0], [1.95, 1.25]);
        break;
      case 'lumber':
        locals.push([1.12, 1.22], [1.15, 2.0], [-1.15, 2.0], [-1.12, 1.22]);
        break;
      case 'quarry':
        locals.push([1.15, 1.22], [1.15, 2.0], [-1.15, 2.0], [-1.15, 1.22]);
        break;
      case 'fishery':
        locals.push([1.1, 0.2], [-1.05, 0.2], [1.1, -0.8], [0.0, 0.35]);
        break;
      case 'market':
        locals.push([1.45, 2.3], [2.6, 2.3], [1.45, 1.45], [2.6, 0.75], [2.05, 2.7]);
        break;
      default:
        locals.push([1.2, 2.0], [-1.2, 2.0]);
        break;
    }
  } else if (kind === 'buyer') {
    const sx = MARKET_STALL_OFFSETS_X[Math.max(0, Math.min(4, spotIndex))] ?? 0;
    if (Math.abs(sx) < 0.2) {
      // 中央屋台は中央石畳通路(mx=0)をふさがないよう左右へずらして整列
      locals.push([-0.85, -0.15], [0.85, -0.15], [-0.85, 0.55], [0.85, 0.55], [-1.45, 0.2], [1.45, 0.2]);
    } else {
      locals.push([sx, -0.12], [sx, 0.55], [sx, 1.22], [sx + (sx < 0 ? -0.55 : 0.55), 0.2]);
    }
  } else {
    const sx = MARKET_STALL_OFFSETS_X[Math.max(0, Math.min(4, spotIndex))] ?? 0;
    locals.push([sx - 0.55, -2.5], [sx + 0.55, -2.5], [sx, -2.95]);
  }
  return locals.map(([mx, mz]) => buildingLocalToWorld(b, mx, mz, mapSize));
}

/** 人が建物の中へ入ったり出たりする際、優先して通る出入り口のワールド座標 */
export function getBuildingEntranceWorld(
  b: Pick<BuildingInstance, 'type' | 'originX' | 'originZ' | 'size' | 'sizeX' | 'sizeZ' | 'rotation'>,
  mapSize: number
): { wx: number; wz: number; dirX: number; dirZ: number; outsideWx: number; outsideWz: number } {
  const { lz } = getBuildingLocalDims(b);
  const gate = getBuildingGateLocal(b.type, b.size, lz);
  const inside = buildingLocalToWorld(b, gate.mx, gate.mz, mapSize);
  // 漁港は陸上(-Z側)から出入りするため、outside座標も陸側（-Z方向へずらした位置）にする
  const outsideLocalZ = b.type === 'fishery' ? gate.mz - 0.85 : lz / 2 + 0.52;
  const outside = buildingLocalToWorld(b, gate.mx, outsideLocalZ, mapSize);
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

/** 建物の周囲1マス以内にある攻撃可能タイル候補一覧（長方形対応） */
export function getBuildingPerimeterTiles(
  b: Pick<BuildingInstance, 'type' | 'originX' | 'originZ' | 'size' | 'sizeX' | 'sizeZ' | 'rotation'>,
  mapSize: number
): Array<{ tx: number; tz: number; wx: number; wz: number }> {
  const half = mapSize / 2;
  const { spanX, spanZ } = getBuildingWorldSpan(b.type, b.size, b.rotation, b.sizeX, b.sizeZ);
  const out: Array<{ tx: number; tz: number; wx: number; wz: number }> = [];
  for (let dz = -1; dz <= spanZ; dz++) {
    for (let dx = -1; dx <= spanX; dx++) {
      if (dx >= 0 && dx < spanX && dz >= 0 && dz < spanZ) continue;
      const tx = b.originX + dx;
      const tz = b.originZ + dz;
      if (tx < 0 || tz < 0 || tx >= mapSize || tz >= mapSize) continue;
      out.push({ tx, tz, wx: tx - half + 0.5, wz: tz - half + 0.5 });
    }
  }
  return out;
}

/** 農場の畑内の作業地点ローカル座標 */
export function getFarmFieldLocalSpots(): Array<{ mx: number; mz: number }> {
  return [
    { mx: -0.78, mz: -0.68 },
    { mx: -0.78, mz: 0.65 },
    { mx: -0.45, mz: -0.05 },
    { mx: -1.02, mz: 0.08 },
  ];
}

/** 兵舎の庭に兵士10人が重ならず整列するローカル座標 */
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
  b: Pick<BuildingInstance, 'type' | 'originX' | 'originZ' | 'size' | 'sizeX' | 'sizeZ' | 'rotation'>,
  overflowIndex: number,
  mapSize: number
): { wx: number; wz: number } {
  const col = overflowIndex % 5;
  const row = Math.floor(overflowIndex / 5);
  const mx = (col - 2) * 0.68;
  const mz = b.size / 2 + 0.78 + row * 0.74;
  return buildingLocalToWorld(b, mx, mz, mapSize);
}

/** 建物の外側の世界と繋がっている全通行可能タイルのBFSマスクを計算（閉じ込め救出用） */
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
    const curTile = map.tiles[cur];
    const ch = curTile.height;
    for (let d = 0; d < 4; d++) {
      const nx = cx + dirs[d][0];
      const nz = cz + dirs[d][1];
      if (nx < 0 || nz < 0 || nx >= size || nz >= size) continue;
      const nIdx = nz * size + nx;
      if (reachable[nIdx]) continue;
      if (!canWalk(nIdx)) continue;
      const nt = map.tiles[nIdx];
      const maxDiff =
        curTile.road === 'bridge' || nt.road === 'bridge' ? 1.25 : 0.55;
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
  isForbiddenTile?: (tx: number, tz: number) => boolean,
  requireOutsideBuilding = false,
  preferredHeight?: number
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
      if (requireOutsideBuilding) return false;
      const b = buildingMap.get(t.buildingId);
      if (!b || !isBuildingTileWalkable(b, tx, tz, size)) return false;
    }
    return true;
  };

  if (isGood(cx, cz)) {
    const t = map.tiles[cz * size + cx];
    if (t.buildingId === null && (preferredHeight === undefined || Math.abs(t.height - preferredHeight) <= 0.55)) {
      return { wx: cx - half + 0.5, wz: cz - half + 0.5, tx: cx, tz: cz };
    }
  }

  type Candidate = { wx: number; wz: number; tx: number; tz: number; d: number };
  let best: Candidate | null = null;
  const consider = (c: Candidate): void => {
    if (!best || c.d < best.d) best = c;
  };
  for (let r = 1; r <= maxRadius; r++) {
    for (let dz = -r; dz <= r; dz++) {
      for (let dx = -r; dx <= r; dx++) {
        if (Math.abs(dx) !== r && Math.abs(dz) !== r) continue;
        const nx = cx + dx;
        const nz = cz + dz;
        if (nx < 0 || nz < 0 || nx >= size || nz >= size) continue;
        if (!isGood(nx, nz)) continue;
        const t = map.tiles[nz * size + nx];
        const bldPenalty = t.buildingId !== null ? 9 : 0;
        const heightPenalty =
          preferredHeight !== undefined && Math.abs(t.height - preferredHeight) > 0.55 ? 400 : 0;
        const d = dx * dx + dz * dz + bldPenalty + heightPenalty;
        consider({
          wx: nx - half + 0.5,
          wz: nz - half + 0.5,
          tx: nx,
          tz: nz,
          d,
        });
      }
    }
    if (best !== null) {
      const picked = best as Candidate;
      if (picked.d < 400 && r >= 4) {
        return { wx: picked.wx, wz: picked.wz, tx: picked.tx, tz: picked.tz };
      }
    }
  }
  if (best !== null) {
    const picked = best as Candidate;
    return { wx: picked.wx, wz: picked.wz, tx: picked.tx, tz: picked.tz };
  }
  return null;
}

import { getBuildingWorldSpan, getFisheryTileRoles } from './buildingFootprints';
import { GAME_CONFIG, type BuildingType, type EraIndex, type RulePersonality } from './config';
import type {
  BuildingInstance,
  MapData,
  TownDistrictKind,
  TownDistrictRect,
  TownPlan,
  TownPlanRoadTile,
  TownPlanSlot,
  TownPlanWallTile,
} from './types';

/**
 * Ver.0.34：地形適応型・非テンプレート都市計画エンジン
 * - 周囲の地形（海・川・山・崖・湿地・森・岩脈）と敵国の方位・武将性格・シードを総合診断
 * - 4つの都市形態（山城背水型 / 水郷湊町型 / 多郭要塞型 / 街道軍道型）を動的に選択・変形
 * - 目的を持った階層道路網（幹線街道 → 街区通り → 資源搬出支線）を等高線に沿って敷設
 * - 川・海・山・崖を天然の要害として接続し、城門・物見櫓・大弩砲が合理的射界を持つ城郭を設計
 */

export type TownMorphology =
  | 'mountain_citadel'
  | 'port_waterfront'
  | 'bastion_ring'
  | 'highway_hub';

interface CardinalSurvey {
  dx: number;
  dz: number;
  sea: number;
  river: number;
  mountain: number;
  swamp: number;
  forest: number;
  flat: number;
  openRun: number;
}

interface CapitalTerrainProfile {
  sectors: CardinalSurvey[];
  bestOpenSector: CardinalSurvey;
  seaSector: CardinalSurvey | null;
  riverSector: CardinalSurvey | null;
  mountainSector: CardinalSurvey | null;
  threatDx: number;
  threatDz: number;
  morphology: TownMorphology;
  seedHash: number;
}

function idx(x: number, z: number, size: number): number {
  return z * size + x;
}

function inMap(x: number, z: number, size: number): boolean {
  return x >= 2 && z >= 2 && x < size - 2 && z < size - 2;
}

function seededRand(seed: number): () => number {
  let s = (seed >>> 0) || 1;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 0xffffffff;
  };
}

function isNaturalBarrierTile(map: MapData, tx: number, tz: number): boolean {
  if (!inMap(tx, tz, map.size)) return true;
  const t = map.tiles[idx(tx, tz, map.size)];
  return (
    t.biome === 'water' ||
    t.isRiver ||
    t.biome === 'snow' ||
    t.surface === 'snow' ||
    t.biome === 'mountain' ||
    t.surface === 'rock' ||
    t.slope > 0.52
  );
}

function canBuildOnTile(
  map: MapData,
  tx: number,
  tz: number,
  nationId: number,
  buildingType: BuildingType
): boolean {
  if (!inMap(tx, tz, map.size)) return false;
  const t = map.tiles[idx(tx, tz, map.size)];
  if (
    t.biome === 'water' ||
    t.isRiver ||
    t.biome === 'snow' ||
    t.surface === 'snow' ||
    t.biome === 'mountain' ||
    t.surface === 'rock'
  ) {
    return false;
  }
  if (buildingType === 'farm') {
    if (t.biome !== 'plains' && t.biome !== 'forest' && t.biome !== 'swamp') return false;
  } else if (t.biome === 'swamp') {
    return false;
  }
  const cfg = GAME_CONFIG.buildings[buildingType];
  if (!cfg.allowOutsideTerritory && t.nationId !== nationId) return false;
  if (cfg.allowOutsideTerritory && t.nationId > 0 && t.nationId !== nationId) return false;
  if (t.buildingId !== null) return false;
  if (t.road !== 'none') return false;
  return true;
}

function findFisheryRotationForSlot(
  map: MapData,
  ox: number,
  oz: number,
  nationId: number,
  occupiedKeys: Set<string>,
  roadKeys: Set<string>
): number | null {
  for (let rot = 0; rot < 4; rot++) {
    const roles = getFisheryTileRoles(ox, oz, rot);
    let ok = true;
    let refH = -1;
    for (const lt of roles.landTiles) {
      if (!inMap(lt.tx, lt.tz, map.size)) {
        ok = false;
        break;
      }
      const key = `${lt.tx},${lt.tz}`;
      if (occupiedKeys.has(key) || roadKeys.has(key)) {
        ok = false;
        break;
      }
      const t = map.tiles[idx(lt.tx, lt.tz, map.size)];
      if (
        t.nationId !== nationId ||
        t.buildingId !== null ||
        t.road !== 'none' ||
        t.biome === 'water' ||
        t.isRiver ||
        t.biome === 'swamp' ||
        t.biome === 'snow' ||
        t.surface === 'snow' ||
        t.biome === 'mountain' ||
        t.surface === 'rock'
      ) {
        ok = false;
        break;
      }
      if (refH < 0) refH = t.height;
      else if (Math.abs(t.height - refH) > 0.01) {
        ok = false;
        break;
      }
    }
    if (!ok) continue;
    for (const pt of roles.pierTiles) {
      if (pt.tx < 1 || pt.tz < 1 || pt.tx >= map.size - 1 || pt.tz >= map.size - 1) {
        ok = false;
        break;
      }
      const key = `${pt.tx},${pt.tz}`;
      if (occupiedKeys.has(key) || roadKeys.has(key)) {
        ok = false;
        break;
      }
      const t = map.tiles[idx(pt.tx, pt.tz, map.size)];
      const wk = t.waterKind ?? (t.isRiver ? 'river' : t.biome === 'water' ? 'sea' : 'none');
      if (t.biome !== 'water' || t.isRiver || wk !== 'sea' || t.buildingId !== null || t.road !== 'none') {
        ok = false;
        break;
      }
    }
    if (ok) return rot;
  }
  return null;
}

function canPlaceSlotFootprint(
  map: MapData,
  ox: number,
  oz: number,
  sx: number,
  sz: number,
  nationId: number,
  buildingType: BuildingType,
  occupiedKeys: Set<string>,
  roadKeys: Set<string>,
  gap = 1
): boolean {
  if (ox < 2 || oz < 2 || ox + sx > map.size - 2 || oz + sz > map.size - 2) return false;
  let refH = -1;
  for (let dz = 0; dz < sz; dz++) {
    for (let dx = 0; dx < sx; dx++) {
      const tx = ox + dx;
      const tz = oz + dz;
      const t = map.tiles[idx(tx, tz, map.size)];
      if (!canBuildOnTile(map, tx, tz, nationId, buildingType)) return false;
      if (roadKeys.has(`${tx},${tz}`)) return false;
      if (refH < 0) refH = t.height;
      else if (Math.abs(t.height - refH) > 0.01) return false;
    }
  }
  for (let dz = -gap; dz < sz + gap; dz++) {
    for (let dx = -gap; dx < sx + gap; dx++) {
      if (occupiedKeys.has(`${ox + dx},${oz + dz}`)) return false;
    }
  }
  return true;
}

function markSlotOccupied(ox: number, oz: number, sx: number, sz: number, occupiedKeys: Set<string>): void {
  for (let dz = 0; dz < sz; dz++) {
    for (let dx = 0; dx < sx; dx++) {
      occupiedKeys.add(`${ox + dx},${oz + dz}`);
    }
  }
}

function rotationFacingRoad(
  ox: number,
  oz: number,
  sx: number,
  sz: number,
  roadTiles: TownPlanRoadTile[],
  fallbackDx = 0,
  fallbackDz = 1
): number {
  const cx = ox + sx / 2;
  const cz = oz + sz / 2;
  let bestDist = Infinity;
  let bestDx = fallbackDx;
  let bestDz = fallbackDz;
  for (const r of roadTiles) {
    const d = Math.hypot(r.tx + 0.5 - cx, r.tz + 0.5 - cz);
    if (d < bestDist) {
      bestDist = d;
      bestDx = r.tx + 0.5 - cx;
      bestDz = r.tz + 0.5 - cz;
    }
  }
  // rotation: 0=+Z(south), 1=+X(east), 2=-Z(north), 3=-X(west)
  if (Math.abs(bestDz) >= Math.abs(bestDx)) {
    return bestDz >= 0 ? 0 : 2;
  }
  return bestDx >= 0 ? 1 : 3;
}

/**
 * 首都周囲4方位の地形を徹底調査し、その国ならではの都市形態を決定する
 */
function analyzeCapitalTerrain(
  map: MapData,
  nationId: number,
  cx: number,
  cz: number,
  enemyCenters: Array<{ id: number; cx: number; cz: number }>,
  personality?: RulePersonality
): CapitalTerrainProfile {
  const dirs: Array<[number, number]> = [
    [0, 1],
    [1, 0],
    [0, -1],
    [-1, 0],
  ];
  const sectors: CardinalSurvey[] = dirs.map(([dx, dz]) => {
    let sea = 0;
    let river = 0;
    let mountain = 0;
    let swamp = 0;
    let forest = 0;
    let flat = 0;
    const crossX = dz !== 0 ? 1 : 0;
    const crossZ = dx !== 0 ? 1 : 0;
    for (let dist = 4; dist <= 26; dist += 2) {
      for (let side = -10; side <= 10; side += 2) {
        const tx = cx + dx * dist + crossX * side;
        const tz = cz + dz * dist + crossZ * side;
        if (!inMap(tx, tz, map.size)) continue;
        const t = map.tiles[idx(tx, tz, map.size)];
        if (t.isRiver) river++;
        else if (t.biome === 'water') sea++;
        else if (t.biome === 'mountain' || t.biome === 'snow' || t.surface === 'rock') mountain++;
        else if (t.biome === 'swamp') swamp++;
        else if (t.biome === 'forest') {
          forest++;
          if (t.slope <= 0.5) flat++;
        } else if (t.slope <= 0.5) {
          flat++;
        }
      }
    }
    let openRun = 0;
    let prevH = map.tiles[idx(cx, cz, map.size)].height;
    for (let step = 3; step <= 26; step++) {
      const tx = cx + dx * step;
      const tz = cz + dz * step;
      if (!inMap(tx, tz, map.size)) break;
      const t = map.tiles[idx(tx, tz, map.size)];
      if (t.biome === 'water' || t.isRiver || t.biome === 'mountain' || t.biome === 'snow') break;
      if (Math.abs(t.height - prevH) > 0.55) break;
      prevH = t.height;
      openRun++;
    }
    return { dx, dz, sea, river, mountain, swamp, forest, flat, openRun };
  });

  const bestOpenSector = sectors.slice().sort((a, b) => b.openRun + b.flat * 0.25 - (a.openRun + a.flat * 0.25))[0];
  const seaSorted = sectors.slice().sort((a, b) => b.sea - a.sea);
  const riverSorted = sectors.slice().sort((a, b) => b.river - a.river);
  const mtnSorted = sectors.slice().sort((a, b) => b.mountain - a.mountain);
  const seaSector = seaSorted[0].sea >= 10 ? seaSorted[0] : null;
  const riverSector = riverSorted[0].river >= 6 ? riverSorted[0] : null;
  const mountainSector = mtnSorted[0].mountain >= 10 ? mtnSorted[0] : null;

  let threatDx = bestOpenSector.dx;
  let threatDz = bestOpenSector.dz;
  if (enemyCenters.length > 0) {
    let bestE = enemyCenters[0];
    let bestD = Infinity;
    for (const e of enemyCenters) {
      const d = Math.hypot(e.cx - cx, e.cz - cz);
      if (d < bestD) {
        bestD = d;
        bestE = e;
      }
    }
    const ddx = bestE.cx - cx;
    const ddz = bestE.cz - cz;
    if (Math.abs(ddx) >= Math.abs(ddz)) {
      threatDx = ddx >= 0 ? 1 : -1;
      threatDz = 0;
    } else {
      threatDx = 0;
      threatDz = ddz >= 0 ? 1 : -1;
    }
  }

  const seedHash = ((map.numericSeed ^ Math.imul(nationId + 17, 2654435761)) >>> 0);
  // 地形特徴＋武将性格＋国固有シードで4形態を自然に振り分け（同じ見た目にならない）
  let morphology: TownMorphology;
  if (seaSector && (seaSector.sea >= 18 || personality === '知将' || (seedHash % 3 === 0))) {
    morphology = 'port_waterfront';
  } else if (mountainSector && (mountainSector.mountain >= 16 || personality === '守将')) {
    morphology = 'mountain_citadel';
  } else if (personality === '守将') {
    morphology = 'bastion_ring';
  } else if (personality === '猛将' || personality === '謀将') {
    morphology = seedHash % 2 === 0 ? 'highway_hub' : 'bastion_ring';
  } else if (riverSector && riverSector.river >= 10) {
    morphology = 'port_waterfront';
  } else {
    const pool: TownMorphology[] = ['highway_hub', 'bastion_ring', 'mountain_citadel', 'port_waterfront'];
    morphology = pool[(nationId + (seedHash % 4)) % pool.length];
  }

  return {
    sectors,
    bestOpenSector,
    seaSector,
    riverSector,
    mountainSector,
    threatDx,
    threatDz,
    morphology,
    seedHash,
  };
}

/**
 * 等高線・障害物を賢く避けて自然かつ直線美を保つ幹線街道・街区通りを引く
 * - 急崖・岩山・既存建物にぶつかったら左右へ1マスずつ迂回して伸びる（無意味な行き止まりを防ぐ）
 * - 幅の広い海へ無駄な橋は架けず、狭い川（幅3マス以下）のみ橋を架ける
 */
function traceContourRoad(
  map: MapData,
  startX: number,
  startZ: number,
  dirX: number,
  dirZ: number,
  length: number,
  isMain: boolean,
  roadKeys: Set<string>,
  out: TownPlanRoadTile[],
  allowGentleShift = true
): { endX: number; endZ: number } {
  let x = startX;
  let z = startZ;
  if (!inMap(x, z, map.size)) return { endX: x, endZ: z };
  let prevH = map.tiles[idx(x, z, map.size)].height;
  const sideDx = dirZ !== 0 ? 1 : 0;
  const sideDz = dirX !== 0 ? 1 : 0;
  let waterStreak = 0;

  const isTileAcceptableForRoad = (tx: number, tz: number, fromH: number, curWaterStreak: number): boolean => {
    if (!inMap(tx, tz, map.size)) return false;
    const t = map.tiles[idx(tx, tz, map.size)];
    if (t.biome === 'snow' || t.surface === 'snow' || t.biome === 'mountain' || t.surface === 'rock') return false;
    if (t.buildingId !== null) return false;
    const isWater = t.biome === 'water' || t.isRiver;
    if (isWater) {
      // 海への無意味な長大橋は作らない（幅3マス以下の川・水路のみ渡河）
      if (!t.isRiver && t.biome === 'water') return false;
      if (curWaterStreak >= 3) return false;
      return Math.abs(t.height - fromH) <= 1.05;
    }
    return Math.abs(t.height - fromH) <= 0.55;
  };

  for (let step = 0; step < length; step++) {
    if (!inMap(x, z, map.size)) break;
    if (!isTileAcceptableForRoad(x, z, prevH, waterStreak)) {
      if (!allowGentleShift) break;
      // 1マス左右に緩やかに迂回して等高線を辿る
      const leftX = x + sideDx;
      const leftZ = z + sideDz;
      const rightX = x - sideDx;
      const rightZ = z - sideDz;
      const prevStepX = x - dirX;
      const prevStepZ = z - dirZ;
      let shifted = false;
      for (const [sx, sz] of [
        [leftX, leftZ],
        [rightX, rightZ],
      ]) {
        const cornerX = prevStepX + (sx - x);
        const cornerZ = prevStepZ + (sz - z);
        if (
          isTileAcceptableForRoad(cornerX, cornerZ, prevH, waterStreak) &&
          isTileAcceptableForRoad(sx, sz, map.tiles[idx(cornerX, cornerZ, map.size)].height, waterStreak)
        ) {
          const cKey = `${cornerX},${cornerZ}`;
          if (!roadKeys.has(cKey)) {
            const ct = map.tiles[idx(cornerX, cornerZ, map.size)];
            roadKeys.add(cKey);
            out.push({ tx: cornerX, tz: cornerZ, isMain, isBridge: ct.biome === 'water' || ct.isRiver });
          }
          x = sx;
          z = sz;
          prevH = map.tiles[idx(cornerX, cornerZ, map.size)].height;
          shifted = true;
          break;
        }
      }
      if (!shifted) break;
    }

    const t = map.tiles[idx(x, z, map.size)];
    const isWater = t.biome === 'water' || t.isRiver;
    waterStreak = isWater ? waterStreak + 1 : 0;

    const key = `${x},${z}`;
    if (!roadKeys.has(key)) {
      roadKeys.add(key);
      out.push({
        tx: x,
        tz: z,
        isMain,
        isBridge: isWater,
      });
    }
    prevH = t.height;
    x += dirX;
    z += dirZ;
  }
  return { endX: x - dirX, endZ: z - dirZ };
}

/**
 * 既存建物や計画スロットの出入口から最寄りの道路タイルへ、無駄のない直角（L字）支線を引く
 */
function addPurposefulSpurToRoad(
  map: MapData,
  sx: number,
  sz: number,
  gx: number,
  gz: number,
  roadKeys: Set<string>,
  out: TownPlanRoadTile[],
  xFirst = true
): void {
  const traceLeg = (x0: number, z0: number, x1: number, z1: number): boolean => {
    let x = x0;
    let z = z0;
    const dx = Math.sign(x1 - x0);
    const dz = Math.sign(z1 - z0);
    let waterCount = 0;
    let guard = 0;
    while ((x !== x1 || z !== z1) && guard++ < 48) {
      if (!inMap(x, z, map.size)) return false;
      const t = map.tiles[idx(x, z, map.size)];
      if (t.biome === 'snow' || t.biome === 'mountain' || t.surface === 'rock') return false;
      const isWater = t.biome === 'water' || t.isRiver;
      if (isWater && (!t.isRiver || waterCount >= 3)) return false;
      if (isWater) waterCount++;
      const key = `${x},${z}`;
      if (!roadKeys.has(key) && t.buildingId === null) {
        roadKeys.add(key);
        out.push({ tx: x, tz: z, isMain: false, isBridge: isWater });
      }
      if (x !== x1) x += dx;
      else z += dz;
    }
    return true;
  };
  if (xFirst) {
    traceLeg(sx, sz, gx, sz);
    traceLeg(gx, sz, gx, gz);
  } else {
    traceLeg(sx, sz, sx, gz);
    traceLeg(sx, gz, gx, gz);
  }
}

export interface TownPlanHelpers {
  countTreesInRadius: (ox: number, oz: number, sz: number, radius: number) => number;
  countRocksInRadius: (ox: number, oz: number, sz: number, radius: number) => number;
  hasTreesInRadius?: (ox: number, oz: number, sz: number, radius: number) => boolean;
  hasRocksInRadius?: (ox: number, oz: number, sz: number, radius: number) => boolean;
}

/**
 * Ver.0.34：地形要害（川・海・山・崖）に端部を接続する合理的な城郭・城門・櫓・大弩砲配置
 * - 無意味な四角い浮き城壁ではなく、自然障害物にぶつかったら要害として活用して閉じる
 * - 城門（大城門/小城門）は必ず幹線街道・街区通りの交点にのみ配置
 * - 城門の左右・敵方面に物見櫓・大弩砲を配置し、十字砲火（キルゾーン）を形成
 */
export function computeWallRingForPlan(
  map: MapData,
  plan: TownPlan,
  enemyCenters: Array<{ id: number; cx: number; cz: number }>,
  includeAgriculture = false,
  existingBuildings?: BuildingInstance[],
  nationId?: number,
  nationEra: EraIndex = 1
): { walls: TownPlanWallTile[]; totalStone: number } {
  const coreKinds = new Set<TownDistrictKind>(
    includeAgriculture
      ? ['central', 'residential', 'military', 'agriculture']
      : ['central', 'residential', 'military']
  );
  let minX = plan.capitalCenterX - 5;
  let maxX = plan.capitalCenterX + 5;
  let minZ = plan.capitalCenterZ - 5;
  let maxZ = plan.capitalCenterZ + 5;

  for (const s of plan.slots) {
    if (!coreKinds.has(s.kind)) continue;
    minX = Math.min(minX, s.originX);
    minZ = Math.min(minZ, s.originZ);
    maxX = Math.max(maxX, s.originX + s.sizeX - 1);
    maxZ = Math.max(maxZ, s.originZ + s.sizeZ - 1);
  }
  for (const d of plan.districts) {
    if (!coreKinds.has(d.kind)) continue;
    minX = Math.min(minX, d.minX);
    minZ = Math.min(minZ, d.minZ);
    maxX = Math.max(maxX, d.maxX);
    maxZ = Math.max(maxZ, d.maxZ);
  }
  if (existingBuildings && nationId !== undefined) {
    const wallInnerTypes = new Set<BuildingType>([
      'capital',
      'warehouse',
      'barracks',
      'house',
      'market',
      'blacksmith',
      'watchtower',
      'ballista',
    ]);
    for (const b of existingBuildings) {
      if (b.nationId !== nationId || !wallInnerTypes.has(b.type)) continue;
      // 遠方の前線役所や飛び地は本城城壁に含めない（城壁の過剰肥大を防ぐ）
      if (Math.hypot(b.originX - plan.capitalCenterX, b.originZ - plan.capitalCenterZ) > 22) continue;
      const span = getBuildingWorldSpan(b.type, b.size, b.rotation, b.sizeX, b.sizeZ);
      minX = Math.min(minX, b.originX);
      minZ = Math.min(minZ, b.originZ);
      maxX = Math.max(maxX, b.originX + span.spanX - 1);
      maxZ = Math.max(maxZ, b.originZ + span.spanZ - 1);
    }
  }

  // 外郭に2マスの武者走り余白（コンパクトで威厳ある城郭に）
  const margin = 2;
  minX = Math.max(2, Math.max(plan.capitalCenterX - 21, minX - margin));
  minZ = Math.max(2, Math.max(plan.capitalCenterZ - 21, minZ - margin));
  maxX = Math.min(map.size - 3, Math.min(plan.capitalCenterX + 21, maxX + margin));
  maxZ = Math.min(map.size - 3, Math.min(plan.capitalCenterZ + 21, maxZ + margin));

  const roadSet = new Set(plan.roads.map((r) => `${r.tx},${r.tz}`));
  const mainRoadSet = new Set(plan.roads.filter((r) => r.isMain).map((r) => `${r.tx},${r.tz}`));

  const nearestEnemy = (tx: number, tz: number) => {
    let best = Infinity;
    for (const e of enemyCenters) {
      const d = Math.hypot(e.cx - tx, e.cz - tz);
      if (d < best) best = d;
    }
    return best;
  };

  // 自然要害の近く（1マス隣に海・川・岩山・急崖がある面）は壁を削って地形に噛み合わせる
  const hasAdjacentNaturalCover = (tx: number, tz: number, outDx: number, outDz: number): boolean => {
    const nx1 = tx + outDx;
    const nz1 = tz + outDz;
    const nx2 = tx + outDx * 2;
    const nz2 = tz + outDz * 2;
    return isNaturalBarrierTile(map, nx1, nz1) || isNaturalBarrierTile(map, nx2, nz2);
  };

  const walls: TownPlanWallTile[] = [];
  const added = new Set<string>();
  const gateTiles: Array<{ tx: number; tz: number; rot: number; isMain: boolean }> = [];
  let totalStone = 0;

  const tryAddWall = (tx: number, tz: number, rot: number, outDx: number, outDz: number) => {
    const key = `${tx},${tz}`;
    if (added.has(key) || !inMap(tx, tz, map.size)) return;
    added.add(key);
    const t = map.tiles[idx(tx, tz, map.size)];
    if (isNaturalBarrierTile(map, tx, tz) || t.biome === 'swamp' || t.buildingId !== null) {
      return;
    }

    const isMainRoad = mainRoadSet.has(key);
    const isOnRoad = isMainRoad || roadSet.has(key) || t.road === 'road';

    // 道路の交点でない＆すぐ外側が完全な自然要害（崖・海・川）なら壁を省略して天然の堀として活かす
    if (!isOnRoad && hasAdjacentNaturalCover(tx, tz, outDx, outDz)) {
      return;
    }

    if (isOnRoad) {
      // 既にすぐ隣に門を置いていれば連続門は避けて城壁にする
      const nearExistingGate = gateTiles.some((g) => Math.abs(g.tx - tx) + Math.abs(g.tz - tz) <= 2);
      if (!nearExistingGate) {
        // 時代4以上かつ幹線街道で2マス取れるなら大城門（gate_large）、それ以外は小城門
        const canLargeGate = nationEra >= 4 && isMainRoad;
        if (canLargeGate) {
          const sideDx = rot === 0 || rot === 2 ? 1 : 0;
          const sideDz = rot === 1 || rot === 3 ? 1 : 0;
          const nx = tx + sideDx;
          const nz = tz + sideDz;
          const nKey = `${nx},${nz}`;
          if (
            inMap(nx, nz, map.size) &&
            !added.has(nKey) &&
            !isNaturalBarrierTile(map, nx, nz) &&
            map.tiles[idx(nx, nz, map.size)].buildingId === null &&
            Math.abs(map.tiles[idx(nx, nz, map.size)].height - t.height) <= 0.01
          ) {
            added.add(nKey);
            walls.push({
              tx,
              tz,
              kind: 'gate_large',
              rotation: rot,
              built: false,
              distToEnemy: nearestEnemy(tx, tz),
            });
            gateTiles.push({ tx, tz, rot, isMain: true });
            totalStone += GAME_CONFIG.buildings.gate_large.cost.stone ?? 80;
            return;
          }
        }
        walls.push({
          tx,
          tz,
          kind: 'gate_small',
          rotation: rot,
          built: false,
          distToEnemy: nearestEnemy(tx, tz),
        });
        gateTiles.push({ tx, tz, rot, isMain: isMainRoad });
        totalStone += GAME_CONFIG.buildings.gate_small.cost.stone ?? 40;
        return;
      }
    }

    walls.push({
      tx,
      tz,
      kind: 'wall',
      rotation: rot,
      built: false,
      distToEnemy: nearestEnemy(tx, tz),
    });
    totalStone += GAME_CONFIG.buildings.wall.cost.stone ?? 10;
  };

  // 北・南・西・東の4辺（角は1マス面取りして無骨な真四角を避ける＝八角形風の優雅な城郭！）
  for (let x = minX + 1; x <= maxX - 1; x++) {
    tryAddWall(x, minZ, 2, 0, -1);
    tryAddWall(x, maxZ, 0, 0, 1);
  }
  for (let z = minZ + 1; z <= maxZ - 1; z++) {
    tryAddWall(minX, z, 3, -1, 0);
    tryAddWall(maxX, z, 1, 1, 0);
  }
  // 面取り隅（斜め角を1段繋いで城壁が途切れないようにする）
  tryAddWall(minX + 1, minZ + 1, 2, -1, -1);
  tryAddWall(maxX - 1, minZ + 1, 2, 1, -1);
  tryAddWall(minX + 1, maxZ - 1, 0, -1, 1);
  tryAddWall(maxX - 1, maxZ - 1, 0, 1, 1);

  // 門が1つも無ければ、最も敵または主軸に近い壁1マスを城門へ昇格（孤立・封鎖防止）
  if (gateTiles.length === 0 && walls.length > 0) {
    walls.sort((a, b) => (a.distToEnemy ?? 999) - (b.distToEnemy ?? 999));
    walls[0].kind = 'gate_small';
    gateTiles.push({ tx: walls[0].tx, tz: walls[0].tz, rot: walls[0].rotation, isMain: true });
    totalStone += 30;
  }

  // 敵に近い正面大手門方面から優先して築城（門→隣接壁→外周）
  walls.sort((a, b) => {
    const aGateBonus = a.kind === 'gate_large' || a.kind === 'gate_small' ? -6 : 0;
    const bGateBonus = b.kind === 'gate_large' || b.kind === 'gate_small' ? -6 : 0;
    return (a.distToEnemy ?? 999) + aGateBonus - ((b.distToEnemy ?? 999) + bGateBonus);
  });

  return { walls, totalStone };
}

/**
 * Ver.0.34：地形と国家個性を活かした非テンプレート都市計画を生成
 */
export function generateTownPlan(
  map: MapData,
  nationId: number,
  capital: BuildingInstance,
  enemyCenters: Array<{ id: number; cx: number; cz: number }>,
  helpers: TownPlanHelpers,
  currentHour: number,
  existingBuildings: BuildingInstance[] = [],
  personality?: RulePersonality
): TownPlan {
  const cx = capital.originX + Math.floor(capital.size / 2);
  const cz = capital.originZ + Math.floor(capital.size / 2);

  const profile = analyzeCapitalTerrain(map, nationId, cx, cz, enemyCenters, personality);
  const rand = seededRand(profile.seedHash);

  // 主軸（大手筋）の方位決定：形態ごとに理にかなった軸を選ぶ
  let mainDx = profile.threatDx;
  let mainDz = profile.threatDz;
  if (profile.morphology === 'mountain_citadel' && profile.mountainSector) {
    // 背山臨平：山の反対側（平地側）を大手正面にする
    mainDx = -profile.mountainSector.dx;
    mainDz = -profile.mountainSector.dz;
  } else if (profile.morphology === 'port_waterfront' && (profile.seaSector || profile.riverSector)) {
    const waterSec = profile.seaSector ?? profile.riverSector!;
    // 湊町は海・川を正面または側面に活かした大通りを展開
    mainDx = waterSec.dx;
    mainDz = waterSec.dz;
  } else if (profile.bestOpenSector.openRun >= 12) {
    // 敵方面が崖・海で塞がれているなら平地が開けた方位へ振る
    const threatSec = profile.sectors.find((s) => s.dx === mainDx && s.dz === mainDz);
    if (!threatSec || threatSec.openRun < 6) {
      mainDx = profile.bestOpenSector.dx;
      mainDz = profile.bestOpenSector.dz;
    }
  }

  const crossDx = mainDz !== 0 ? 1 : 0;
  const crossDz = mainDx !== 0 ? 1 : 0;
  // 非対称の左右偏り（国ごとに左寄り・右寄りの個性を作る）
  const handedness = rand() < 0.5 ? 1 : -1;

  const roads: TownPlanRoadTile[] = [];
  const roadKeys = new Set<string>();

  // 既存の道タイルを先に登録
  for (let z = Math.max(2, cz - 30); z <= Math.min(map.size - 3, cz + 30); z++) {
    for (let x = Math.max(2, cx - 30); x <= Math.min(map.size - 3, cx + 30); x++) {
      const t = map.tiles[idx(x, z, map.size)];
      if (t.road !== 'none' && t.roadNationId === nationId) {
        roadKeys.add(`${x},${z}`);
      }
    }
  }

  // === 形態別の「目的ある階層道路網」を敷設 ===
  if (profile.morphology === 'port_waterfront') {
    // 1) 宮廷から湊（水辺）へ抜ける湊大通り
    const portEnd = traceContourRoad(map, cx + mainDx * 3, cz + mainDz * 3, mainDx, mainDz, 16, true, roadKeys, roads);
    // 2) 水辺に沿う横長の「湊浜通り」（商業・市場・漁港を結ぶ）
    const dockMidX = Math.round((cx + portEnd.endX) / 2);
    const dockMidZ = Math.round((cz + portEnd.endZ) / 2);
    traceContourRoad(map, dockMidX + crossDx, dockMidZ + crossDz, crossDx, crossDz, 16, true, roadKeys, roads);
    traceContourRoad(map, dockMidX - crossDx, dockMidZ - crossDz, -crossDx, -crossDz, 14, true, roadKeys, roads);
    // 3) 内陸・敵方面へ向かう軍道
    traceContourRoad(map, cx - mainDx * 3, cz - mainDz * 3, -mainDx, -mainDz, 20, true, roadKeys, roads);
    // 4) 内陸町屋の片側通り（非対称）
    traceContourRoad(
      map,
      cx - mainDx * 8 + crossDx * handedness,
      cz - mainDz * 8 + crossDz * handedness,
      crossDx * handedness,
      crossDz * handedness,
      14,
      false,
      roadKeys,
      roads
    );
  } else if (profile.morphology === 'mountain_citadel') {
    // 1) 山を背にして麓へ下る大手登城道（正面へ長く伸ばす）
    traceContourRoad(map, cx + mainDx * 3, cz + mainDz * 3, mainDx, mainDz, 24, true, roadKeys, roads);
    // 2) 山裾の等高線に沿う帯状の「曲輪横道」（2段の段丘構造）
    traceContourRoad(map, cx + mainDx * 7 + crossDx, cz + mainDz * 7 + crossDz, crossDx, crossDz, 15, false, roadKeys, roads);
    traceContourRoad(map, cx + mainDx * 7 - crossDx, cz + mainDz * 7 - crossDz, -crossDx, -crossDz, 11, false, roadKeys, roads);
    traceContourRoad(map, cx + mainDx * 14 + crossDx * handedness, cz + mainDz * 14 + crossDz * handedness, crossDx * handedness, crossDz * handedness, 14, false, roadKeys, roads);
    // 3) 本丸脇の隠し裏道（短く山側へ）
    traceContourRoad(map, cx + crossDx * handedness * 3, cz + crossDz * handedness * 3, crossDx * handedness, crossDz * handedness, 11, false, roadKeys, roads);
  } else if (profile.morphology === 'bastion_ring') {
    // 多郭要塞型：虎口（食い違い屈折大手道）で敵の直進を防ぐ！
    const firstLeg = traceContourRoad(map, cx + mainDx * 3, cz + mainDz * 3, mainDx, mainDz, 7, true, roadKeys, roads);
    const jogLeg = traceContourRoad(
      map,
      firstLeg.endX + crossDx * handedness,
      firstLeg.endZ + crossDz * handedness,
      crossDx * handedness,
      crossDz * handedness,
      5,
      true,
      roadKeys,
      roads
    );
    traceContourRoad(map, jogLeg.endX + mainDx, jogLeg.endZ + mainDz, mainDx, mainDz, 14, true, roadKeys, roads);
    // 内郭の環状連絡路（兵士と荷運びの高速移動用）
    traceContourRoad(map, cx - mainDx * 3, cz - mainDz * 3, -mainDx, -mainDz, 12, false, roadKeys, roads);
    traceContourRoad(map, cx + crossDx * 3, cz + crossDz * 3, crossDx, crossDz, 13, false, roadKeys, roads);
    traceContourRoad(map, cx - crossDx * 3, cz - crossDz * 3, -crossDx, -crossDz, 13, false, roadKeys, roads);
    traceContourRoad(
      map,
      cx - mainDx * 8 + crossDx * -handedness,
      cz - mainDz * 8 + crossDz * -handedness,
      crossDx * -handedness,
      crossDz * -handedness,
      12,
      false,
      roadKeys,
      roads
    );
  } else {
    // 街道軍道型：敵方面へ貫く大街道＋片側に広がる城下町区画＋逆側の農地・兵站支線
    traceContourRoad(map, cx + mainDx * 3, cz + mainDz * 3, mainDx, mainDz, 26, true, roadKeys, roads);
    traceContourRoad(map, cx - mainDx * 3, cz - mainDz * 3, -mainDx, -mainDz, 16, true, roadKeys, roads);
    // 街道中腹から商業・町屋街へ伸びるL字通り
    const plazaDist = 8 + Math.floor(rand() * 3);
    const branchEnd = traceContourRoad(
      map,
      cx + mainDx * plazaDist + crossDx * handedness,
      cz + mainDz * plazaDist + crossDz * handedness,
      crossDx * handedness,
      crossDz * handedness,
      15,
      false,
      roadKeys,
      roads
    );
    traceContourRoad(map, branchEnd.endX - mainDx, branchEnd.endZ - mainDz, -mainDx, -mainDz, 11, false, roadKeys, roads);
    // 反対側には兵舎・鍛冶場への短い軍用支線
    traceContourRoad(
      map,
      cx + mainDx * 5 - crossDx * handedness,
      cz + mainDz * 5 - crossDz * handedness,
      -crossDx * handedness,
      -crossDz * handedness,
      11,
      false,
      roadKeys,
      roads
    );
    // 背後居住区への横丁
    traceContourRoad(
      map,
      cx - mainDx * 8 - crossDx * handedness,
      cz - mainDz * 8 - crossDz * handedness,
      -crossDx * handedness,
      -crossDz * handedness,
      12,
      false,
      roadKeys,
      roads
    );
  }

  // 既存建物を登録＆最寄りの計画道路へ直角支線でつなぐ
  const occupiedKeys = new Set<string>();
  markSlotOccupied(capital.originX, capital.originZ, capital.size, capital.size, occupiedKeys);
  for (const b of existingBuildings) {
    if (b.nationId !== nationId || b.id === capital.id) continue;
    const span = getBuildingWorldSpan(b.type, b.size, b.rotation, b.sizeX, b.sizeZ);
    markSlotOccupied(b.originX, b.originZ, span.spanX, span.spanZ, occupiedKeys);
    if (
      b.type === 'lumber' ||
      b.type === 'farm' ||
      b.type === 'quarry' ||
      b.type === 'warehouse' ||
      b.type === 'barracks'
    ) {
      const bx = b.originX + Math.floor(span.spanX / 2);
      const bz = b.originZ + Math.floor(span.spanZ / 2);
      let nearestRoad = roads[0] ?? { tx: cx, tz: cz, isMain: true };
      let bestD = Infinity;
      for (const r of roads) {
        const d = Math.hypot(r.tx - bx, r.tz - bz);
        if (d < bestD) {
          bestD = d;
          nearestRoad = r;
        }
      }
      addPurposefulSpurToRoad(map, bx, bz, nearestRoad.tx, nearestRoad.tz, roadKeys, roads, handedness > 0);
    }
  }

  const slots: TownPlanSlot[] = [];

  /**
   * 道路隣接・地形適合・自然なゆらぎを考慮して区画スロットを選定
   */
  const placeDistrictSlot = (
    kind: TownDistrictKind,
    buildingType: BuildingType,
    targetX: number,
    targetZ: number,
    maxR: number,
    maxCount: number,
    preferRoadAdj = true,
    extraCheck?: (ox: number, oz: number, sz: number) => boolean
  ): number => {
    const cfg = GAME_CONFIG.buildings[buildingType];
    const sx = cfg.sizeX ?? cfg.size;
    const sz = cfg.sizeZ ?? cfg.size;
    let placed = 0;

    for (let k = 0; k < maxCount; k++) {
      let best: { ox: number; oz: number; rot: number; score: number } | null = null;
      for (let r = 0; r <= maxR; r++) {
        if (best && r > 7 && best.score >= 11) break;
        for (let dz = -r; dz <= r; dz++) {
          for (let dx = -r; dx <= r; dx++) {
            if (Math.abs(dx) !== r && Math.abs(dz) !== r) continue;
            const ox = targetX + dx - Math.floor(sx / 2);
            const oz = targetZ + dz - Math.floor(sz / 2);
            if (!canPlaceSlotFootprint(map, ox, oz, sx, sz, nationId, buildingType, occupiedKeys, roadKeys, 1)) {
              continue;
            }
            if (extraCheck && !extraCheck(ox, oz, Math.max(sx, sz))) continue;

            let roadAdj = false;
            if (preferRoadAdj) {
              outerAdj: for (let bz = oz - 1; bz <= oz + sz; bz++) {
                for (let bx = ox - 1; bx <= ox + sx; bx++) {
                  if (bx >= ox && bx < ox + sx && bz >= oz && bz < oz + sz) continue;
                  if (roadKeys.has(`${bx},${bz}`)) {
                    roadAdj = true;
                    break outerAdj;
                  }
                }
              }
            }
            const centerX = ox + sx / 2;
            const centerZ = oz + sz / 2;
            const distTarget = Math.hypot(centerX - (targetX + 0.5), centerZ - (targetZ + 0.5));
            const jitter = ((ox * 31 + oz * 17 + profile.seedHash) % 7) * 0.18;
            const score = (roadAdj ? 9.5 : 0) - distTarget * 0.85 + jitter;
            if (!best || score > best.score) {
              best = {
                ox,
                oz,
                rot: rotationFacingRoad(ox, oz, sx, sz, roads, mainDx, mainDz),
                score,
              };
            }
          }
        }
      }
      if (!best) break;
      markSlotOccupied(best.ox, best.oz, sx, sz, occupiedKeys);
      slots.push({
        kind,
        buildingType,
        originX: best.ox,
        originZ: best.oz,
        sizeX: sx,
        sizeZ: sz,
        rotation: best.rot,
        builtBuildingId: null,
      });
      placed++;
    }
    return placed;
  };

  // === 形態ごとの区画配置（4か国すべてが違う街並み・軍事配置になる） ===
  const h = handedness;
  const jitterA = Math.round((rand() - 0.5) * 4);
  const jitterB = Math.round((rand() - 0.5) * 4);

  if (profile.morphology === 'port_waterfront') {
    // 湊町：水辺大通りに市場・倉庫を集中、内陸側に兵舎・町屋
    if (GAME_CONFIG.ai.aiBuildMarketEnabled) {
      placeDistrictSlot('central', 'market', cx + mainDx * 7 + crossDx * 4 * h, cz + mainDz * 7 + crossDz * 4 * h, 12, 1, true);
    }
    placeDistrictSlot('central', 'warehouse', cx + mainDx * 6 - crossDx * 4 * h, cz + mainDz * 6 - crossDz * 4 * h, 12, 2, true);
    if (GAME_CONFIG.ai.aiBuildWoodYardEnabled) {
      placeDistrictSlot('central', 'wood_yard', cx + crossDx * 6 * h, cz + crossDz * 6 * h, 11, 1, true);
    }
    if (GAME_CONFIG.ai.aiBuildStoneYardEnabled) {
      placeDistrictSlot('central', 'stone_yard', cx - crossDx * 6 * h, cz - crossDz * 6 * h, 11, 1, true);
    }
    // 軍事は内陸口（敵側）を防衛
    placeDistrictSlot('military', 'barracks', cx - mainDx * 10 + crossDx * 4 * h, cz - mainDz * 10 + crossDz * 4 * h, 13, 2, true);
    placeDistrictSlot('military', 'blacksmith', cx - mainDx * 6 - crossDx * 5 * h, cz - mainDz * 6 - crossDz * 5 * h, 13, 1, true);
    placeDistrictSlot('military', 'watchtower', cx - mainDx * 12 + crossDx * 3 * h, cz - mainDz * 12 + crossDz * 3 * h, 12, 2, true);
    placeDistrictSlot('military', 'ballista', cx - mainDx * 9 - crossDx * 3 * h, cz - mainDz * 9 - crossDz * 3 * h, 12, 2, true);
    // 湊沿いと内陸に段状の町屋
    placeDistrictSlot('residential', 'house', cx + mainDx * 5 + crossDx * 9 * h, cz + mainDz * 5 + crossDz * 9 * h, 12, 4, true);
    placeDistrictSlot('residential', 'house', cx - mainDx * 7 + crossDx * 8 * h, cz - mainDz * 7 + crossDz * 8 * h, 12, 4, true);
  } else if (profile.morphology === 'mountain_citadel') {
    // 山城背水型：山裾に倉庫・本丸機能、中腹に居住区、麓の大手前面に強固な軍事帯
    placeDistrictSlot('central', 'warehouse', cx + crossDx * 5 * h, cz + crossDz * 5 * h, 10, 2, true);
    if (GAME_CONFIG.ai.aiBuildWoodYardEnabled) {
      placeDistrictSlot('central', 'wood_yard', cx + mainDx * 5 + crossDx * 7 * h, cz + mainDz * 5 + crossDz * 7 * h, 11, 1, true);
    }
    if (GAME_CONFIG.ai.aiBuildStoneYardEnabled) {
      placeDistrictSlot('central', 'stone_yard', cx + mainDx * 4 - crossDx * 6 * h, cz + mainDz * 4 - crossDz * 6 * h, 11, 1, true);
    }
    if (GAME_CONFIG.ai.aiBuildMarketEnabled) {
      placeDistrictSlot('central', 'market', cx + mainDx * 9 + crossDx * 6 * h, cz + mainDz * 9 + crossDz * 6 * h, 12, 1, true);
    }
    // 麓の大手帯に兵舎・鍛冶屋・物見櫓・大弩砲を密集させて要塞化
    placeDistrictSlot('military', 'barracks', cx + mainDx * 14 + crossDx * 4 * h, cz + mainDz * 14 + crossDz * 4 * h, 13, 1, true);
    placeDistrictSlot('military', 'barracks', cx + mainDx * 13 - crossDx * 5 * h, cz + mainDz * 13 - crossDz * 5 * h, 13, 1, true);
    placeDistrictSlot('military', 'blacksmith', cx + mainDx * 10 - crossDx * 7 * h, cz + mainDz * 10 - crossDz * 7 * h, 13, 1, true);
    placeDistrictSlot('military', 'watchtower', cx + mainDx * 15 + crossDx * 3 * h, cz + mainDz * 15 + crossDz * 3 * h, 12, 2, true);
    placeDistrictSlot('military', 'watchtower', cx + mainDx * 8 - crossDx * 8 * h, cz + mainDz * 8 - crossDz * 8 * h, 12, 1, true);
    placeDistrictSlot('military', 'ballista', cx + mainDx * 12 + crossDx * 2 * h, cz + mainDz * 12 + crossDz * 2 * h, 11, 2, true);
    // 中腹曲輪の居住区
    placeDistrictSlot('residential', 'house', cx + mainDx * 6 + crossDx * 10 * h, cz + mainDz * 6 + crossDz * 10 * h, 12, 4, true);
    placeDistrictSlot('residential', 'house', cx + mainDx * 6 - crossDx * 9 * h, cz + mainDz * 6 - crossDz * 9 * h, 12, 4, true);
  } else if (profile.morphology === 'bastion_ring') {
    // 多郭要塞型：虎口（屈折大手）を挟む十字砲火とコンパクトな内郭
    placeDistrictSlot('central', 'warehouse', cx - mainDx * 4 + crossDx * 5 * h, cz - mainDz * 4 + crossDz * 5 * h, 10, 2, true);
    if (GAME_CONFIG.ai.aiBuildWoodYardEnabled) {
      placeDistrictSlot('central', 'wood_yard', cx - crossDx * 6 * h, cz - crossDz * 6 * h, 10, 1, true);
    }
    if (GAME_CONFIG.ai.aiBuildStoneYardEnabled) {
      placeDistrictSlot('central', 'stone_yard', cx + crossDx * 6 * h, cz + crossDz * 6 * h, 10, 1, true);
    }
    if (GAME_CONFIG.ai.aiBuildMarketEnabled) {
      placeDistrictSlot('central', 'market', cx - mainDx * 6 - crossDx * 5 * h, cz - mainDz * 6 - crossDz * 5 * h, 12, 1, true);
    }
    // 虎口の屈折点を取り囲む防衛施設
    placeDistrictSlot('military', 'barracks', cx + mainDx * 9 + crossDx * 7 * h, cz + mainDz * 9 + crossDz * 7 * h, 12, 1, true);
    placeDistrictSlot('military', 'barracks', cx + mainDx * 11 - crossDx * 4 * h, cz + mainDz * 11 - crossDz * 4 * h, 12, 1, true);
    placeDistrictSlot('military', 'blacksmith', cx + mainDx * 5 + crossDx * 8 * h, cz + mainDz * 5 + crossDz * 8 * h, 12, 1, true);
    placeDistrictSlot('military', 'watchtower', cx + mainDx * 8 + crossDx * 3 * h, cz + mainDz * 8 + crossDz * 3 * h, 10, 1, true);
    placeDistrictSlot('military', 'watchtower', cx + mainDx * 10 - crossDx * 2 * h, cz + mainDz * 10 - crossDz * 2 * h, 10, 1, true);
    placeDistrictSlot('military', 'watchtower', cx - mainDx * 9 + crossDx * 3 * h, cz - mainDz * 9 + crossDz * 3 * h, 12, 1, true);
    placeDistrictSlot('military', 'ballista', cx + mainDx * 6 + crossDx * 4 * h, cz + mainDz * 6 + crossDz * 4 * h, 10, 2, true);
    // 背後・側面に詰めた町屋
    placeDistrictSlot('residential', 'house', cx - mainDx * 7 + crossDx * 4 * h, cz - mainDz * 7 + crossDz * 4 * h, 11, 4, true);
    placeDistrictSlot('residential', 'house', cx - mainDx * 9 - crossDx * 5 * h, cz - mainDz * 9 - crossDz * 5 * h, 12, 4, true);
  } else {
    // 街道軍道型：大街道沿いに市場・兵舎・鍛冶屋が並ぶ賑やかな宿場城下町
    if (GAME_CONFIG.ai.aiBuildMarketEnabled) {
      placeDistrictSlot('central', 'market', cx + mainDx * (8 + jitterA) + crossDx * 4 * h, cz + mainDz * (8 + jitterA) + crossDz * 4 * h, 12, 1, true);
    }
    placeDistrictSlot('central', 'warehouse', cx + mainDx * 3 + crossDx * 6 * h, cz + mainDz * 3 + crossDz * 6 * h, 10, 1, true);
    placeDistrictSlot('central', 'warehouse', cx - mainDx * 4 - crossDx * 5 * h, cz - mainDz * 4 - crossDz * 5 * h, 11, 1, true);
    if (GAME_CONFIG.ai.aiBuildWoodYardEnabled) {
      placeDistrictSlot('central', 'wood_yard', cx - mainDx * 3 + crossDx * 6 * h, cz - mainDz * 3 + crossDz * 6 * h, 11, 1, true);
    }
    if (GAME_CONFIG.ai.aiBuildStoneYardEnabled) {
      placeDistrictSlot('central', 'stone_yard', cx + mainDx * 4 - crossDx * 6 * h, cz + mainDz * 4 - crossDz * 6 * h, 11, 1, true);
    }
    placeDistrictSlot('military', 'barracks', cx + mainDx * (12 + jitterB) - crossDx * 4 * h, cz + mainDz * (12 + jitterB) - crossDz * 4 * h, 13, 2, true);
    placeDistrictSlot('military', 'blacksmith', cx + mainDx * 6 - crossDx * 7 * h, cz + mainDz * 6 - crossDz * 7 * h, 12, 1, true);
    placeDistrictSlot('military', 'watchtower', cx + mainDx * 14 + crossDx * 3 * h, cz + mainDz * 14 + crossDz * 3 * h, 12, 2, true);
    placeDistrictSlot('military', 'watchtower', cx - mainDx * 10 - crossDx * 2 * h, cz - mainDz * 10 - crossDz * 2 * h, 12, 1, true);
    placeDistrictSlot('military', 'ballista', cx + mainDx * 10 + crossDx * 3 * h, cz + mainDz * 10 + crossDz * 3 * h, 11, 2, true);
    // 片側に広がるL字の町屋街
    placeDistrictSlot('residential', 'house', cx + mainDx * 6 + crossDx * 10 * h, cz + mainDz * 6 + crossDz * 10 * h, 12, 4, true);
    placeDistrictSlot('residential', 'house', cx - mainDx * 7 - crossDx * 7 * h, cz - mainDz * 7 - crossDz * 7 * h, 12, 4, true);
  }

  // === 外郭・資源区（森林・岩脈・海岸の実地形に吸着配置） ===
  const hasTrees = helpers.hasTreesInRadius
    ? helpers.hasTreesInRadius
    : (ox: number, oz: number, sz: number, r: number) => helpers.countTreesInRadius(ox, oz, sz, r) > 0;
  const hasRocks = helpers.hasRocksInRadius
    ? helpers.hasRocksInRadius
    : (ox: number, oz: number, sz: number, r: number) => helpers.countRocksInRadius(ox, oz, sz, r) > 0;

  placeDistrictSlot('resource', 'lumber', cx, cz, 24, 2, false, (ox, oz, sz) =>
    hasTrees(ox, oz, sz, GAME_CONFIG.economy.lumberChopRadius)
  );
  placeDistrictSlot('resource', 'quarry', cx, cz, 26, 2, false, (ox, oz, sz) =>
    hasRocks(ox, oz, sz, GAME_CONFIG.economy.quarryRadius)
  );
  {
    let fisheriesPlaced = 0;
    const fCfg = GAME_CONFIG.buildings.fishery;
    const fLim = GAME_CONFIG.buildingLimits.fishery ?? 2;
    for (let r = 6; r <= 34 && fisheriesPlaced < fLim; r += 2) {
      for (let dz = -r; dz <= r && fisheriesPlaced < fLim; dz += 2) {
        for (let dx = -r; dx <= r && fisheriesPlaced < fLim; dx += 2) {
          if (Math.abs(dx) !== r && Math.abs(dz) !== r) continue;
          const ox = cx + dx;
          const oz = cz + dz;
          const rot = findFisheryRotationForSlot(map, ox, oz, nationId, occupiedKeys, roadKeys);
          if (rot === null) continue;
          const span = getBuildingWorldSpan('fishery', fCfg.size, rot, fCfg.sizeX, fCfg.sizeZ);
          markSlotOccupied(ox, oz, span.spanX, span.spanZ, occupiedKeys);
          slots.push({
            kind: 'resource',
            buildingType: 'fishery',
            originX: ox,
            originZ: oz,
            sizeX: fCfg.sizeX ?? 3,
            sizeZ: fCfg.sizeZ ?? 5,
            rotation: rot,
            builtBuildingId: null,
          });
          fisheriesPlaced++;
        }
      }
    }
  }

  // === 外郭・農村区（湿地・水田適地を優先、なければ開けた平地へ） ===
  const farmBaseX = cx - crossDx * 14 * h - mainDx * 4;
  const farmBaseZ = cz - crossDz * 14 * h - mainDz * 4;
  let farmsPlaced = placeDistrictSlot(
    'agriculture',
    'farm',
    farmBaseX,
    farmBaseZ,
    24,
    3,
    false,
    (ox, oz) => map.tiles[idx(ox + 1, oz + 1, map.size)].biome === 'swamp'
  );
  if (farmsPlaced < 3) {
    farmsPlaced += placeDistrictSlot('agriculture', 'farm', farmBaseX, farmBaseZ, 22, 3 - farmsPlaced, false);
  }

  // 街区矩形を算出（調査表示用）
  const districts: TownDistrictRect[] = [];
  const kinds: TownDistrictKind[] = ['central', 'residential', 'agriculture', 'resource', 'military'];
  for (const k of kinds) {
    const ks = slots.filter((s) => s.kind === k);
    if (ks.length === 0) continue;
    let dMinX = Infinity;
    let dMinZ = Infinity;
    let dMaxX = -Infinity;
    let dMaxZ = -Infinity;
    for (const s of ks) {
      dMinX = Math.min(dMinX, s.originX);
      dMinZ = Math.min(dMinZ, s.originZ);
      dMaxX = Math.max(dMaxX, s.originX + s.sizeX - 1);
      dMaxZ = Math.max(dMaxZ, s.originZ + s.sizeZ - 1);
    }
    districts.push({
      kind: k,
      minX: Math.max(1, dMinX - 1),
      minZ: Math.max(1, dMinZ - 1),
      maxX: Math.min(map.size - 2, dMaxX + 1),
      maxZ: Math.min(map.size - 2, dMaxZ + 1),
    });
  }

  const plan: TownPlan = {
    generatedAtHour: currentHour,
    capitalCenterX: cx,
    capitalCenterZ: cz,
    mainRoadDirX: mainDx,
    mainRoadDirZ: mainDz,
    roads,
    districts,
    slots,
    walls: [],
    wallStoneRequired: 0,
    wallIncludeAgriculture: false,
    wallActive: false,
    expansionLevel: 0,
    lastWallEnemyId: enemyCenters[0]?.id ?? null,
  };

  const ring = computeWallRingForPlan(map, plan, enemyCenters, false, existingBuildings, nationId, 1);
  plan.walls = ring.walls;
  plan.wallStoneRequired = ring.totalStone;

  return plan;
}

export function extendTownPlanFromOffice(
  map: MapData,
  nationId: number,
  plan: TownPlan,
  office: BuildingInstance,
  helpers: TownPlanHelpers
): void {
  const ox = office.originX + Math.floor(office.size / 2);
  const oz = office.originZ + Math.floor(office.size / 2);
  const roadKeys = new Set(plan.roads.map((r) => `${r.tx},${r.tz}`));
  const occupiedKeys = new Set<string>();
  for (const s of plan.slots) {
    markSlotOccupied(s.originX, s.originZ, s.sizeX, s.sizeZ, occupiedKeys);
  }
  markSlotOccupied(office.originX, office.originZ, office.size, office.size, occupiedKeys);

  // 役所と最寄りの幹線道路（なければ宮廷）を直角の連絡街道で結ぶ
  let nearestRoad = plan.roads[0] ?? { tx: plan.capitalCenterX, tz: plan.capitalCenterZ, isMain: true };
  let bestD = Infinity;
  for (const r of plan.roads) {
    const d = Math.hypot(r.tx - ox, r.tz - oz);
    if (d < bestD) {
      bestD = d;
      nearestRoad = r;
    }
  }
  addPurposefulSpurToRoad(map, ox, oz, nearestRoad.tx, nearestRoad.tz, roadKeys, plan.roads);

  const hasTrees = helpers.hasTreesInRadius
    ? helpers.hasTreesInRadius
    : (x: number, z: number, sz: number, r: number) => helpers.countTreesInRadius(x, z, sz, r) > 0;
  const hasRocks = helpers.hasRocksInRadius
    ? helpers.hasRocksInRadius
    : (x: number, z: number, sz: number, r: number) => helpers.countRocksInRadius(x, z, sz, r) > 0;

  const addNear = (
    kind: TownDistrictKind,
    bType: BuildingType,
    count: number,
    extra?: (x: number, z: number, sz: number) => boolean
  ) => {
    const cfg = GAME_CONFIG.buildings[bType];
    const sx = cfg.sizeX ?? cfg.size;
    const sz = cfg.sizeZ ?? cfg.size;
    let placed = 0;
    for (let r = 3; r <= 14 && placed < count; r++) {
      for (let dz = -r; dz <= r && placed < count; dz++) {
        for (let dx = -r; dx <= r && placed < count; dx++) {
          if (Math.abs(dx) !== r && Math.abs(dz) !== r) continue;
          const tx = ox + dx - Math.floor(sx / 2);
          const tz = oz + dz - Math.floor(sz / 2);
          if (!canPlaceSlotFootprint(map, tx, tz, sx, sz, nationId, bType, occupiedKeys, roadKeys, 1)) continue;
          if (extra && !extra(tx, tz, Math.max(sx, sz))) continue;
          markSlotOccupied(tx, tz, sx, sz, occupiedKeys);
          plan.slots.push({
            kind,
            buildingType: bType,
            originX: tx,
            originZ: tz,
            sizeX: sx,
            sizeZ: sz,
            rotation: rotationFacingRoad(tx, tz, sx, sz, plan.roads),
            builtBuildingId: null,
          });
          placed++;
        }
      }
    }
  };

  addNear('resource', 'quarry', 2, (x, z, sz) => hasRocks(x, z, sz, GAME_CONFIG.economy.quarryRadius));
  addNear('resource', 'lumber', 1, (x, z, sz) => hasTrees(x, z, sz, GAME_CONFIG.economy.lumberChopRadius));
  addNear('residential', 'house', 3);
  if (GAME_CONFIG.ai.aiBuildWoodYardEnabled) addNear('central', 'wood_yard', 1);
  addNear('military', 'watchtower', 1);
  addNear('military', 'blacksmith', 1);
  addNear('agriculture', 'farm', 2);
  addNear('central', 'warehouse', 1);
  plan.expansionLevel += 1;
}

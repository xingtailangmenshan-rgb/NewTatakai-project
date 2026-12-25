import { getBuildingWorldSpan, getFisheryTileRoles } from './buildingFootprints';
import { GAME_CONFIG, type BuildingType } from './config';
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

function idx(x: number, z: number, size: number): number {
  return z * size + x;
}

function inMap(x: number, z: number, size: number): boolean {
  return x >= 2 && z >= 2 && x < size - 2 && z < size - 2;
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
  if (t.biome === 'water' || t.isRiver || t.biome === 'snow') return false;
  if (buildingType === 'farm') {
    if (t.biome !== 'swamp') return false;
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
        t.biome === 'snow'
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
  // Ensure >= gap tiles between buildings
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
  roadTiles: TownPlanRoadTile[]
): number {
  const cx = ox + sx / 2;
  const cz = oz + sz / 2;
  let bestDist = Infinity;
  let bestDx = 0;
  let bestDz = 1;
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

function traceRoadLine(
  map: MapData,
  startX: number,
  startZ: number,
  dirX: number,
  dirZ: number,
  length: number,
  isMain: boolean,
  roadKeys: Set<string>,
  out: TownPlanRoadTile[]
): void {
  let x = startX;
  let z = startZ;
  let prevH = inMap(x, z, map.size) ? map.tiles[idx(x, z, map.size)].height : 1.0;

  for (let step = 0; step < length; step++) {
    if (!inMap(x, z, map.size)) break;
    const t = map.tiles[idx(x, z, map.size)];
    if (t.biome === 'snow') break;

    const key = `${x},${z}`;
    if (!roadKeys.has(key) && t.buildingId === null) {
      roadKeys.add(key);
      out.push({
        tx: x,
        tz: z,
        isMain,
        isBridge: t.biome === 'water' || t.isRiver,
      });
    }

    prevH = t.height;
    // Step forward preferring gentler slope
    const candidates: Array<{ nx: number; nz: number; pen: number }> = [
      { nx: x + dirX, nz: z + dirZ, pen: 0 },
      { nx: x + dirX + (dirZ !== 0 ? 1 : 0), nz: z + dirZ + (dirX !== 0 ? 1 : 0), pen: 0.45 },
      { nx: x + dirX - (dirZ !== 0 ? 1 : 0), nz: z + dirZ - (dirX !== 0 ? 1 : 0), pen: 0.45 },
    ];
    let best = candidates[0];
    let bestCost = Infinity;
    for (const c of candidates) {
      if (!inMap(c.nx, c.nz, map.size)) continue;
      const nt = map.tiles[idx(c.nx, c.nz, map.size)];
      if (nt.biome === 'snow') continue;
      const dh = Math.abs(nt.height - prevH);
      const waterPen = nt.biome === 'water' || nt.isRiver ? 1.8 : 0;
      const swampPen = nt.biome === 'swamp' ? 1.2 : 0;
      const buildingPen = nt.buildingId !== null ? 5.0 : 0;
      const cost = dh * 2.4 + waterPen + swampPen + buildingPen + c.pen;
      if (cost < bestCost) {
        bestCost = cost;
        best = c;
      }
    }
    if (bestCost >= 5.0) break;
    x = best.nx;
    z = best.nz;
  }
}

export interface TownPlanHelpers {
  countTreesInRadius: (ox: number, oz: number, sz: number, radius: number) => number;
  countRocksInRadius: (ox: number, oz: number, sz: number, radius: number) => number;
}

export function computeWallRingForPlan(
  map: MapData,
  plan: TownPlan,
  enemyCenters: Array<{ id: number; cx: number; cz: number }>,
  includeAgriculture = false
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

  // +2 margin around core districts
  const margin = 2;
  minX = Math.max(2, minX - margin);
  minZ = Math.max(2, minZ - margin);
  maxX = Math.min(map.size - 3, maxX + margin);
  maxZ = Math.min(map.size - 3, maxZ + margin);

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

  const walls: TownPlanWallTile[] = [];
  const added = new Set<string>();
  let totalStone = 0;

  const tryAddWall = (tx: number, tz: number, rot: number) => {
    const key = `${tx},${tz}`;
    if (added.has(key) || !inMap(tx, tz, map.size)) return;
    added.add(key);
    const t = map.tiles[idx(tx, tz, map.size)];
    // Natural walls: water, river, swamp, steep snow/mountain cliff
    if (t.biome === 'water' || t.isRiver || t.biome === 'swamp' || t.biome === 'snow' || t.slope > 0.5) return;
    if (t.buildingId !== null) return;

    const isGate = mainRoadSet.has(key) || roadSet.has(key);
    const kind: 'wall' | 'gate_small' = isGate ? 'gate_small' : 'wall';
    walls.push({
      tx,
      tz,
      kind,
      rotation: rot,
      built: false,
      distToEnemy: nearestEnemy(tx, tz),
    });
    totalStone +=
      kind === 'gate_small'
        ? GAME_CONFIG.buildings.gate_small.cost.stone ?? 40
        : GAME_CONFIG.buildings.wall.cost.stone ?? 10;
  };

  for (let x = minX; x <= maxX; x++) {
    tryAddWall(x, minZ, 2);
    tryAddWall(x, maxZ, 0);
  }
  for (let z = minZ + 1; z < maxZ; z++) {
    tryAddWall(minX, z, 3);
    tryAddWall(maxX, z, 1);
  }

  // Sort walls from closest to enemy to farthest
  walls.sort((a, b) => (a.distToEnemy ?? 999) - (b.distToEnemy ?? 999));

  return { walls, totalStone };
}

export function generateTownPlan(
  map: MapData,
  nationId: number,
  capital: BuildingInstance,
  enemyCenters: Array<{ id: number; cx: number; cz: number }>,
  helpers: TownPlanHelpers,
  currentHour: number
): TownPlan {
  const cx = capital.originX + Math.floor(capital.size / 2);
  const cz = capital.originZ + Math.floor(capital.size / 2);

  // Pick main boulevard direction pointing toward nearest enemy (or flattest direction)
  let mainDx = 0;
  let mainDz = 1;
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
    if (Math.abs(ddx) > Math.abs(ddz)) {
      mainDx = ddx >= 0 ? 1 : -1;
      mainDz = 0;
    } else {
      mainDx = 0;
      mainDz = ddz >= 0 ? 1 : -1;
    }
  }

  const crossDx = mainDz !== 0 ? 1 : 0;
  const crossDz = mainDx !== 0 ? 1 : 0;

  const roads: TownPlanRoadTile[] = [];
  const roadKeys = new Set<string>();

  // Main boulevard starting outside the capital footprint
  traceRoadLine(map, cx + mainDx * 3, cz + mainDz * 3, mainDx, mainDz, 26, true, roadKeys, roads);
  // Reverse boulevard
  traceRoadLine(map, cx - mainDx * 3, cz - mainDz * 3, -mainDx, -mainDz, 20, true, roadKeys, roads);
  // Cross road left & right near capital
  traceRoadLine(map, cx + crossDx * 3, cz + crossDz * 3, crossDx, crossDz, 20, false, roadKeys, roads);
  traceRoadLine(map, cx - crossDx * 3, cz - crossDz * 3, -crossDx, -crossDz, 20, false, roadKeys, roads);
  // Outer cross road along main boulevard (for residential/military ring)
  traceRoadLine(
    map,
    cx + mainDx * 10 + crossDx * 2,
    cz + mainDz * 10 + crossDz * 2,
    crossDx,
    crossDz,
    14,
    false,
    roadKeys,
    roads
  );
  traceRoadLine(
    map,
    cx + mainDx * 10 - crossDx * 2,
    cz + mainDz * 10 - crossDz * 2,
    -crossDx,
    -crossDz,
    14,
    false,
    roadKeys,
    roads
  );

  const occupiedKeys = new Set<string>();
  markSlotOccupied(capital.originX, capital.originZ, capital.size, capital.size, occupiedKeys);

  const slots: TownPlanSlot[] = [];

  const placeInRing = (
    kind: TownDistrictKind,
    buildingType: BuildingType,
    centerX: number,
    centerZ: number,
    minR: number,
    maxR: number,
    maxCount: number,
    extraCheck?: (ox: number, oz: number, sz: number) => boolean
  ): number => {
    const cfg = GAME_CONFIG.buildings[buildingType];
    const sx = cfg.sizeX ?? cfg.size;
    const sz = cfg.sizeZ ?? cfg.size;
    let placed = 0;

    for (let r = minR; r <= maxR && placed < maxCount; r++) {
      for (let dz = -r; dz <= r && placed < maxCount; dz++) {
        for (let dx = -r; dx <= r && placed < maxCount; dx++) {
          if (Math.abs(dx) !== r && Math.abs(dz) !== r) continue;
          const ox = centerX + dx - Math.floor(sx / 2);
          const oz = centerZ + dz - Math.floor(sz / 2);
          if (!canPlaceSlotFootprint(map, ox, oz, sx, sz, nationId, buildingType, occupiedKeys, roadKeys, 1)) {
            continue;
          }
          if (extraCheck && !extraCheck(ox, oz, Math.max(sx, sz))) continue;
          const rot = rotationFacingRoad(ox, oz, sx, sz, roads);
          markSlotOccupied(ox, oz, sx, sz, occupiedKeys);
          slots.push({
            kind,
            buildingType,
            originX: ox,
            originZ: oz,
            sizeX: sx,
            sizeZ: sz,
            rotation: rot,
            builtBuildingId: null,
          });
          placed++;
        }
      }
    }
    return placed;
  };

  // 1. Central district: Market (7x7) + Warehouses (3x3) + Commerce/Culture near capital
  placeInRing('central', 'market', cx + crossDx * 6, cz + crossDz * 6, 0, 14, 1);
  placeInRing('central', 'warehouse', cx - crossDx * 6, cz - crossDz * 6, 0, 12, 2);
  placeInRing('central', 'merchant_house', cx + crossDx * 5, cz + crossDz * 5, 2, 15, 2);
  placeInRing('central', 'inn', cx + crossDx * 5 - mainDx * 3, cz + crossDz * 5 - mainDz * 3, 2, 16, 1);
  placeInRing('central', 'plaza', cx, cz, 3, 12, 1);

  // 2. Military district: Barracks (5x5), Watchtower (3x3), Ballista (3x3), Guard Post & Palisade toward enemy
  placeInRing(
    'military',
    'barracks',
    cx + mainDx * 12 + crossDx * 4,
    cz + mainDz * 12 + crossDz * 4,
    0,
    14,
    2
  );
  placeInRing('military', 'watchtower', cx + mainDx * 9, cz + mainDz * 9, 0, 14, 2);
  placeInRing('military', 'watchtower', cx - mainDx * 8, cz - mainDz * 8, 0, 14, 1);
  placeInRing('military', 'ballista', cx + mainDx * 8, cz + mainDz * 8, 0, 14, 2);
  placeInRing('military', 'guard_post', cx + mainDx * 7, cz + mainDz * 7, 1, 14, 2);
  placeInRing('military', 'palisade', cx + mainDx * 11, cz + mainDz * 11, 1, 15, 3);

  // 3. Residential district: 3x3 Houses + living need facilities (well, teahouse, shrine, bonfire)
  placeInRing('residential', 'house', cx - mainDx * 9, cz - mainDz * 9, 0, 16, 6);
  placeInRing('residential', 'well', cx - mainDx * 7, cz - mainDz * 7, 1, 15, 2);
  placeInRing('residential', 'teahouse', cx - mainDx * 8 + crossDx * 4, cz - mainDz * 8 + crossDz * 4, 1, 15, 2);
  placeInRing('residential', 'shrine', cx - mainDx * 10 - crossDx * 5, cz - mainDz * 10 - crossDz * 5, 1, 16, 1);
  placeInRing('residential', 'bonfire', cx, cz, 3, 15, 2);
  // 2nd market near residential district
  placeInRing('central', 'market', cx - mainDx * 12 + crossDx * 6, cz - mainDz * 12 + crossDz * 6, 0, 12, 1);

  // 4. Resource district: Lumber (3x3) near trees, Quarry (3x3) near rocks, Fishery (3x5) on coast
  placeInRing('resource', 'lumber', cx, cz, 4, 24, 3, (ox, oz, sz) =>
    helpers.countTreesInRadius(ox, oz, sz, GAME_CONFIG.economy.lumberChopRadius) > 0
  );
  placeInRing('resource', 'quarry', cx, cz, 5, 26, 3, (ox, oz, sz) =>
    helpers.countRocksInRadius(ox, oz, sz, GAME_CONFIG.economy.quarryRadius) > 0
  );
  {
    let fisheriesPlaced = 0;
    const fCfg = GAME_CONFIG.buildings.fishery;
    for (let r = 4; r <= 34 && fisheriesPlaced < (GAME_CONFIG.buildingLimits.fishery ?? 2); r++) {
      for (let dz = -r; dz <= r && fisheriesPlaced < (GAME_CONFIG.buildingLimits.fishery ?? 2); dz++) {
        for (let dx = -r; dx <= r && fisheriesPlaced < (GAME_CONFIG.buildingLimits.fishery ?? 2); dx++) {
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

  // 5. Agriculture district: Swamp-only Farms (3x3)
  let farmsPlaced = placeInRing('agriculture', 'farm', cx - crossDx * 10, cz - crossDz * 10, 0, 26, 5);
  if (farmsPlaced < 4) {
    farmsPlaced += placeInRing('agriculture', 'farm', cx, cz, 4, 34, 5 - farmsPlaced);
  }

  // Compute bounding district rects for inspection overlay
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

  const ring = computeWallRingForPlan(map, plan, enemyCenters, false);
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

  // Connect road from office toward capital direction
  const dx = Math.sign(plan.capitalCenterX - ox);
  const dz = Math.sign(plan.capitalCenterZ - oz);
  if (Math.abs(plan.capitalCenterX - ox) >= Math.abs(plan.capitalCenterZ - oz)) {
    traceRoadLine(map, ox + dx * 2, oz, dx, 0, Math.abs(plan.capitalCenterX - ox), true, roadKeys, plan.roads);
  } else {
    traceRoadLine(map, ox, oz + dz * 2, 0, dz, Math.abs(plan.capitalCenterZ - oz), true, roadKeys, plan.roads);
  }

  const addNear = (kind: TownDistrictKind, bType: BuildingType, count: number, extra?: (x: number, z: number, sz: number) => boolean) => {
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

  addNear('resource', 'quarry', 2, (x, z, sz) =>
    helpers.countRocksInRadius(x, z, sz, GAME_CONFIG.economy.quarryRadius) > 0
  );
  addNear('resource', 'lumber', 1, (x, z, sz) =>
    helpers.countTreesInRadius(x, z, sz, GAME_CONFIG.economy.lumberChopRadius) > 0
  );
  addNear('residential', 'house', 3);
  addNear('residential', 'well', 1);
  addNear('central', 'merchant_house', 1);
  addNear('military', 'guard_post', 1);
  addNear('military', 'watchtower', 1);
  addNear('agriculture', 'farm', 2);
  addNear('central', 'warehouse', 1);
  plan.expansionLevel += 1;
}

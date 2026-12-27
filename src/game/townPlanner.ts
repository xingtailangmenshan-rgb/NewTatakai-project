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
 * 朱雀大路・大手筋・横大路の直交軸を敷く（斜めを使わず厳密に直角で美しい城下町グリッドを形成）
 */
function traceOrthogonalAxis(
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
  if (!inMap(x, z, map.size)) return;
  let prevH = map.tiles[idx(x, z, map.size)].height;

  for (let step = 0; step < length; step++) {
    if (!inMap(x, z, map.size)) break;
    const t = map.tiles[idx(x, z, map.size)];
    if (t.biome === 'snow' || t.surface === 'snow' || t.biome === 'mountain' || t.surface === 'rock') break;
    const isWater = t.biome === 'water' || t.isRiver;
    const maxDiff = isWater ? 1.0 : 0.55;
    if (Math.abs(t.height - prevH) > maxDiff) break;
    if (t.buildingId !== null) break;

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
}

/**
 * 既存建物・道路の周囲から直角（カギ括弧/L字型）で主軸へ接続する
 */
function addOrthogonalBranchToAxis(
  map: MapData,
  sx: number,
  sz: number,
  gx: number,
  gz: number,
  roadKeys: Set<string>,
  out: TownPlanRoadTile[]
): void {
  const stepTo = (x0: number, z0: number, x1: number, z1: number) => {
    let x = x0;
    let z = z0;
    const dx = Math.sign(x1 - x0);
    const dz = Math.sign(z1 - z0);
    while (x !== x1 || z !== z1) {
      if (!inMap(x, z, map.size)) break;
      const t = map.tiles[idx(x, z, map.size)];
      if (t.biome === 'snow' || t.biome === 'mountain' || t.surface === 'rock') break;
      const key = `${x},${z}`;
      if (!roadKeys.has(key) && t.buildingId === null) {
        roadKeys.add(key);
        out.push({ tx: x, tz: z, isMain: false, isBridge: t.biome === 'water' || t.isRiver });
      }
      if (x !== x1) x += dx;
      else z += dz;
    }
  };
  stepTo(sx, sz, gx, sz);
  stepTo(gx, sz, gx, gz);
}

export interface TownPlanHelpers {
  countTreesInRadius: (ox: number, oz: number, sz: number, radius: number) => number;
  countRocksInRadius: (ox: number, oz: number, sz: number, radius: number) => number;
  hasTreesInRadius?: (ox: number, oz: number, sz: number, radius: number) => boolean;
  hasRocksInRadius?: (ox: number, oz: number, sz: number, radius: number) => boolean;
}

/**
 * 本丸・二の丸・城下町の中枢建物群（および既存建物）を美しく囲む矩形城郭を算出
 * 河川・水域・岩山・雪山は自然の堀・要害として活用する
 */
export function computeWallRingForPlan(
  map: MapData,
  plan: TownPlan,
  enemyCenters: Array<{ id: number; cx: number; cz: number }>,
  includeAgriculture = false,
  existingBuildings?: BuildingInstance[],
  nationId?: number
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
  // 既存の重要建物（宮廷・倉庫・兵舎・民家・見張り台）を城壁内にフル活用して組み込む
  if (existingBuildings && nationId !== undefined) {
    const wallInnerTypes = new Set<BuildingType>(['capital', 'warehouse', 'barracks', 'house', 'office', 'watchtower', 'ballista']);
    for (const b of existingBuildings) {
      if (b.nationId !== nationId || !wallInnerTypes.has(b.type)) continue;
      const span = getBuildingWorldSpan(b.type, b.size, b.rotation, b.sizeX, b.sizeZ);
      minX = Math.min(minX, b.originX);
      minZ = Math.min(minZ, b.originZ);
      maxX = Math.max(maxX, b.originX + span.spanX - 1);
      maxZ = Math.max(maxZ, b.originZ + span.spanZ - 1);
    }
  }

  // 外郭に2マスの武者走り余白（過度な肥大は抑えて端正な郭に）
  const margin = 2;
  minX = Math.max(2, Math.max(plan.capitalCenterX - 24, minX - margin));
  minZ = Math.max(2, Math.max(plan.capitalCenterZ - 24, minZ - margin));
  maxX = Math.min(map.size - 3, Math.min(plan.capitalCenterX + 24, maxX + margin));
  maxZ = Math.min(map.size - 3, Math.min(plan.capitalCenterZ + 24, maxZ + margin));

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
    // 自然の堀・崖・山を天然の防壁として活用
    if (
      t.biome === 'water' ||
      t.isRiver ||
      t.biome === 'swamp' ||
      t.biome === 'snow' ||
      t.surface === 'snow' ||
      t.biome === 'mountain' ||
      t.surface === 'rock' ||
      t.slope > 0.5
    ) {
      return;
    }
    if (t.buildingId !== null) return;

    const isOnRoad = mainRoadSet.has(key) || roadSet.has(key) || t.road === 'road';
    const kind: 'wall' | 'gate_small' = isOnRoad ? 'gate_small' : 'wall';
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

  // 敵に近い正面大手門方面から優先して築城
  walls.sort((a, b) => (a.distToEnemy ?? 999) - (b.distToEnemy ?? 999));

  return { walls, totalStone };
}

/**
 * 日本・中国の城下町（朱雀大路・本丸・二の丸・町人碁盤目・外郭資源区）にならった端正な都市計画を生成
 * - 既存建物をすべて尊重し、空地を丁寧に評価して軸線に揃えて配置
 * - 保留中の建物（市場・木材置き場・石材置き場）はフラグがtrueの時のみ予約
 */
export function generateTownPlan(
  map: MapData,
  nationId: number,
  capital: BuildingInstance,
  enemyCenters: Array<{ id: number; cx: number; cz: number }>,
  helpers: TownPlanHelpers,
  currentHour: number,
  existingBuildings: BuildingInstance[] = []
): TownPlan {
  const cx = capital.originX + Math.floor(capital.size / 2);
  const cz = capital.originZ + Math.floor(capital.size / 2);

  // 朱雀大路（中軸）の向き：敵宮廷の方向または平地の広い方向を厳密に4方位から選択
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
  } else {
    // 敵がいない場合は最も平坦で伸びる方位を選択
    let bestLen = -1;
    for (const [dx, dz] of [[0, 1], [1, 0], [0, -1], [-1, 0]]) {
      let len = 0;
      let prevH = map.tiles[idx(cx, cz, map.size)].height;
      for (let step = 3; step <= 26; step++) {
        const tx = cx + dx * step;
        const tz = cz + dz * step;
        if (!inMap(tx, tz, map.size)) break;
        const t = map.tiles[idx(tx, tz, map.size)];
        if (t.biome === 'water' || t.isRiver || t.biome === 'mountain' || t.biome === 'snow') break;
        if (Math.abs(t.height - prevH) > 0.55) break;
        prevH = t.height;
        len++;
      }
      if (len > bestLen) {
        bestLen = len;
        mainDx = dx;
        mainDz = dz;
      }
    }
  }

  const crossDx = mainDz !== 0 ? 1 : 0;
  const crossDz = mainDx !== 0 ? 1 : 0;

  const roads: TownPlanRoadTile[] = [];
  const roadKeys = new Set<string>();

  // 既存の道タイルを先に登録して重複させない
  for (let z = Math.max(2, cz - 30); z <= Math.min(map.size - 3, cz + 30); z++) {
    for (let x = Math.max(2, cx - 30); x <= Math.min(map.size - 3, cx + 30); x++) {
      const t = map.tiles[idx(x, z, map.size)];
      if (t.road !== 'none' && t.roadNationId === nationId) {
        roadKeys.add(`${x},${z}`);
      }
    }
  }

  // 1. 中軸大道（朱雀大路 / 大手筋）と背後の中軸線
  traceOrthogonalAxis(map, cx + mainDx * 3, cz + mainDz * 3, mainDx, mainDz, 24, true, roadKeys, roads);
  traceOrthogonalAxis(map, cx - mainDx * 3, cz - mainDz * 3, -mainDx, -mainDz, 18, true, roadKeys, roads);

  // 2. 本丸横大路（宮廷前・左右対称の直交軸）
  traceOrthogonalAxis(map, cx + crossDx * 3, cz + crossDz * 3, crossDx, crossDz, 18, false, roadKeys, roads);
  traceOrthogonalAxis(map, cx - crossDx * 3, cz - crossDz * 3, -crossDx, -crossDz, 18, false, roadKeys, roads);

  // 3. 二の丸・大手前横丁（主軸+10マス地点から左右へ対称に展開）
  traceOrthogonalAxis(map, cx + mainDx * 10 + crossDx * 1, cz + mainDz * 10 + crossDz * 1, crossDx, crossDz, 14, false, roadKeys, roads);
  traceOrthogonalAxis(map, cx + mainDx * 10 - crossDx * 1, cz + mainDz * 10 - crossDz * 1, -crossDx, -crossDz, 14, false, roadKeys, roads);

  // 4. 城下町・町人区横丁（背後-9マス地点から左右へ対称に展開）
  traceOrthogonalAxis(map, cx - mainDx * 9 + crossDx * 1, cz - mainDz * 9 + crossDz * 1, crossDx, crossDz, 14, false, roadKeys, roads);
  traceOrthogonalAxis(map, cx - mainDx * 9 - crossDx * 1, cz - mainDz * 9 - crossDz * 1, -crossDx, -crossDz, 14, false, roadKeys, roads);

  // 既存建物を occupiedKeys にフル登録＆中軸へ直角支線でつなぐ
  const occupiedKeys = new Set<string>();
  markSlotOccupied(capital.originX, capital.originZ, capital.size, capital.size, occupiedKeys);
  for (const b of existingBuildings) {
    if (b.nationId !== nationId || b.id === capital.id) continue;
    const span = getBuildingWorldSpan(b.type, b.size, b.rotation, b.sizeX, b.sizeZ);
    markSlotOccupied(b.originX, b.originZ, span.spanX, span.spanZ, occupiedKeys);
    if (b.type === 'lumber' || b.type === 'farm' || b.type === 'quarry' || b.type === 'warehouse' || b.type === 'barracks') {
      const bx = b.originX + Math.floor(span.spanX / 2);
      const bz = b.originZ + Math.floor(span.spanZ / 2);
      // 最も近い主軸点へ直角支線
      const projMain = (bx - cx) * mainDx + (bz - cz) * mainDz;
      const ax = cx + mainDx * Math.max(-16, Math.min(20, projMain));
      const az = cz + mainDz * Math.max(-16, Math.min(20, projMain));
      addOrthogonalBranchToAxis(map, bx, bz, ax, az, roadKeys, roads);
    }
  }

  const slots: TownPlanSlot[] = [];

  /**
   * 軸線への近さ・左右対称性・土地の平坦さ・道路との隣接を評価して慎重に区画スロットを決定
   */
  const placeBestAligned = (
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
        if (best && r > 6 && best.score >= 12) break; // 十分に整った位置が見つかれば早期確定
        for (let dz = -r; dz <= r; dz++) {
          for (let dx = -r; dx <= r; dx++) {
            if (Math.abs(dx) !== r && Math.abs(dz) !== r) continue;
            const ox = targetX + dx - Math.floor(sx / 2);
            const oz = targetZ + dz - Math.floor(sz / 2);
            if (!canPlaceSlotFootprint(map, ox, oz, sx, sz, nationId, buildingType, occupiedKeys, roadKeys, 1)) {
              continue;
            }
            if (extraCheck && !extraCheck(ox, oz, Math.max(sx, sz))) continue;

            // 道沿い隣接チェック（中軸や横丁に面した美しい軒並みを高く評価）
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
            // 主軸・横大路との直交軸整列ボーナス
            const centerX = ox + sx / 2;
            const centerZ = oz + sz / 2;
            const distTarget = Math.hypot(centerX - (targetX + 0.5), centerZ - (targetZ + 0.5));
            const offMain = Math.abs((centerX - cx) * crossDx + (centerZ - cz) * crossDz);
            const symmetryBonus = Math.abs(offMain - 4) <= 2 || Math.abs(offMain - 8) <= 2 ? 3.5 : 0;
            const score = (roadAdj ? 8 : 0) + symmetryBonus - distTarget * 0.9;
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

  // === 1. 本丸・内郭（倉庫は本丸横大路沿いに左右対称配置。市場・置き場は有効時のみ） ===
  if (GAME_CONFIG.ai.aiBuildWoodYardEnabled) {
    placeBestAligned('central', 'wood_yard', cx + crossDx * 5, cz + crossDz * 5, 10, 1, true);
  }
  if (GAME_CONFIG.ai.aiBuildStoneYardEnabled) {
    placeBestAligned('central', 'stone_yard', cx - crossDx * 5, cz - crossDz * 5, 10, 1, true);
  }
  if (GAME_CONFIG.ai.aiBuildMarketEnabled) {
    placeBestAligned('central', 'market', cx + crossDx * 8, cz + crossDz * 8, 12, 1, true);
  }
  placeBestAligned('central', 'warehouse', cx + crossDx * 6 - mainDx * 2, cz + crossDz * 6 - mainDz * 2, 10, 1, true);
  placeBestAligned('central', 'warehouse', cx - crossDx * 6 - mainDx * 2, cz - crossDz * 6 - mainDz * 2, 10, 1, true);

  // === 2. 二の丸・武家屋敷/兵舎区画（大手筋正面・左右対称の防衛陣容） ===
  placeBestAligned(
    'military',
    'barracks',
    cx + mainDx * 12 + crossDx * 5,
    cz + mainDz * 12 + crossDz * 5,
    12,
    1,
    true
  );
  placeBestAligned(
    'military',
    'barracks',
    cx + mainDx * 12 - crossDx * 5,
    cz + mainDz * 12 - crossDz * 5,
    12,
    1,
    true
  );
  // 鍛冶屋（兵舎の脇・二の丸内）
  placeBestAligned(
    'military',
    'blacksmith',
    cx + mainDx * 8 + crossDx * 8,
    cz + mainDz * 8 + crossDz * 8,
    14,
    1,
    true
  );
  // 大手門左右の対称物見櫓・バリスタ
  placeBestAligned('military', 'watchtower', cx + mainDx * 10 + crossDx * 4, cz + mainDz * 10 + crossDz * 4, 12, 1, true);
  placeBestAligned('military', 'watchtower', cx + mainDx * 10 - crossDx * 4, cz + mainDz * 10 - crossDz * 4, 12, 1, true);
  placeBestAligned('military', 'watchtower', cx - mainDx * 10, cz - mainDz * 10, 12, 1, true);
  placeBestAligned('military', 'ballista', cx + mainDx * 7 + crossDx * 4, cz + mainDz * 7 + crossDz * 4, 10, 1, true);
  placeBestAligned('military', 'ballista', cx + mainDx * 7 - crossDx * 4, cz + mainDz * 7 - crossDz * 4, 10, 1, true);

  // === 3. 城下町・町人居住区（背後・左右の碁盤目街区に整然と民家を配置） ===
  placeBestAligned('residential', 'house', cx - mainDx * 7 + crossDx * 5, cz - mainDz * 7 + crossDz * 5, 10, 2, true);
  placeBestAligned('residential', 'house', cx - mainDx * 7 - crossDx * 5, cz - mainDz * 7 - crossDz * 5, 10, 2, true);
  placeBestAligned('residential', 'house', cx - mainDx * 12 + crossDx * 5, cz - mainDz * 12 + crossDz * 5, 12, 2, true);
  placeBestAligned('residential', 'house', cx - mainDx * 12 - crossDx * 5, cz - mainDz * 12 - crossDz * 5, 12, 2, true);

  // === 4. 外郭・資源区（木・岩・海岸の地形を活かす） ===
  const hasTrees = helpers.hasTreesInRadius
    ? helpers.hasTreesInRadius
    : (ox: number, oz: number, sz: number, r: number) => helpers.countTreesInRadius(ox, oz, sz, r) > 0;
  const hasRocks = helpers.hasRocksInRadius
    ? helpers.hasRocksInRadius
    : (ox: number, oz: number, sz: number, r: number) => helpers.countRocksInRadius(ox, oz, sz, r) > 0;

  placeBestAligned('resource', 'lumber', cx, cz, 24, 2, false, (ox, oz, sz) =>
    hasTrees(ox, oz, sz, GAME_CONFIG.economy.lumberChopRadius)
  );
  placeBestAligned('resource', 'quarry', cx, cz, 26, 2, false, (ox, oz, sz) =>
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

  // === 5. 外郭・農村区（水田沼地を優先して整然と配置） ===
  let farmsPlaced = placeBestAligned(
    'agriculture',
    'farm',
    cx - crossDx * 14,
    cz - crossDz * 14,
    24,
    3,
    false,
    (ox, oz) => map.tiles[idx(ox + 1, oz + 1, map.size)].biome === 'swamp'
  );
  if (farmsPlaced < 3) {
    farmsPlaced += placeBestAligned('agriculture', 'farm', cx - crossDx * 14, cz - crossDz * 14, 22, 3 - farmsPlaced, false);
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

  const ring = computeWallRingForPlan(map, plan, enemyCenters, false, existingBuildings, nationId);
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

  // 役所と宮廷を直角（L字）の街道で端正に結ぶ
  addOrthogonalBranchToAxis(map, ox, oz, plan.capitalCenterX, plan.capitalCenterZ, roadKeys, plan.roads);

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

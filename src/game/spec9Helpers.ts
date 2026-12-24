import { getBuildingPerimeterTiles, isBuildingTileWalkable } from './buildingFootprints';
import { getTileIndex, inBounds } from './mapGen';
import { findPathWorld, type PathNode } from './pathfinding';
import type { BuildingInstance, MapData } from './types';

/**
 * 仕様書9：建物攻撃ルーティング（迂回優先→封鎖時のみ遮る敵建物を破壊）と
 * 建設候補地（A〜F）・森林伏兵判定・視界計算などの純粋ヘルパー
 */

export interface AttackRouteResult {
  reachable: boolean;
  goalWx: number;
  goalWz: number;
  path: PathNode[];
  /** 迂回しても敵建物に完全に塞がれている場合に、先に壊すべき敵建物ID */
  blockingBuildingId: string | null;
}

/**
 * 目標建物の周囲1マス（いずれか1マスでも到達できれば攻撃可）へ
 * 1) まず迂回を含む全ルートを探索
 * 2) 全ルートが敵国の建物に塞がれて届かない時だけ、突破コスト付きA*で遮る敵建物を特定
 */
export function findAttackRouteToBuilding(
  map: MapData,
  buildingMap: Map<string, BuildingInstance>,
  attackerNationId: number,
  startWx: number,
  startWz: number,
  targetBuilding: BuildingInstance,
  canEnterBuildingTile: (buildingId: string, tx: number, tz: number) => boolean,
  isBlockedFromCarrierRoad?: (tx: number, tz: number) => boolean
): AttackRouteResult {
  const size = map.size;
  const perimeter = getBuildingPerimeterTiles(targetBuilding, size);
  const walkablePerimeter = perimeter.filter((pt) => {
    const t = map.tiles[getTileIndex(pt.tx, pt.tz, size)];
    if (t.road !== 'bridge' && (t.isRiver || t.biome === 'water')) return false;
    if (t.buildingId !== null && !canEnterBuildingTile(t.buildingId, pt.tx, pt.tz)) return false;
    if (isBlockedFromCarrierRoad && isBlockedFromCarrierRoad(pt.tx, pt.tz)) return false;
    return true;
  });

  // 近い順に最大8マスだけ迂回探索して計算量を抑えつつ全方向カバー
  walkablePerimeter.sort(
    (a, b) => Math.hypot(a.wx - startWx, a.wz - startWz) - Math.hypot(b.wx - startWx, b.wz - startWz)
  );
  const sampled = walkablePerimeter.length <= 8
    ? walkablePerimeter
    : [
        ...walkablePerimeter.slice(0, 4),
        walkablePerimeter[Math.floor(walkablePerimeter.length * 0.25)],
        walkablePerimeter[Math.floor(walkablePerimeter.length * 0.5)],
        walkablePerimeter[Math.floor(walkablePerimeter.length * 0.75)],
        walkablePerimeter[walkablePerimeter.length - 1],
      ];

  for (const pt of sampled) {
    const res = findPathWorld(map, startWx, startWz, pt.wx, pt.wz, {
      canEnterBuildingTile,
      isTileBlocked: isBlockedFromCarrierRoad,
      maxExpanded: 9000,
    });
    if (res.reachable) {
      return {
        reachable: true,
        goalWx: pt.wx,
        goalWz: pt.wz,
        path: res.path,
        blockingBuildingId: null,
      };
    }
  }

  // どのルートでも敵国の建物に遮られている → 敵建物を高コストで通る突破探索
  const targetHalf = targetBuilding.size / 2;
  const fallbackGoalWx = targetBuilding.originX + targetHalf - size / 2;
  const fallbackGoalWz = targetBuilding.originZ + targetHalf - size / 2;

  const breachRes = findPathWorld(map, startWx, startWz, fallbackGoalWx, fallbackGoalWz, {
    allowBuildingIds: new Set([targetBuilding.id]),
    canEnterBuildingTile,
    isTileBlocked: isBlockedFromCarrierRoad,
    getBreachCost: (buildingId) => {
      const b = buildingMap.get(buildingId);
      if (!b) return null;
      if (b.id === targetBuilding.id) return 2;
      // 敵国の建物なら高いコストを付けて最小限の破壊で突破するルートを選ぶ
      if (b.nationId !== attackerNationId) return 45;
      return null;
    },
    maxExpanded: 11000,
  });

  if (breachRes.reachable) {
    for (const node of breachRes.path) {
      const t = map.tiles[getTileIndex(node.tx, node.tz, size)];
      if (t.buildingId && t.buildingId !== targetBuilding.id) {
        const b = buildingMap.get(t.buildingId);
        if (b && b.nationId !== attackerNationId && !isBuildingTileWalkable(b, node.tx, node.tz, size)) {
          return {
            reachable: true,
            goalWx: node.wx,
            goalWz: node.wz,
            path: breachRes.path,
            blockingBuildingId: b.id,
          };
        }
      }
    }
  }

  // 最終フォールバック：目標建物自体へ直線的に近づける最も近い周辺点
  const closest = perimeter[0];
  return {
    reachable: false,
    goalWx: closest ? closest.wx : fallbackGoalWx,
    goalWz: closest ? closest.wz : fallbackGoalWz,
    path: [],
    blockingBuildingId: null,
  };
}

/** ワールド座標が森林タイルかどうか */
export function isForestWorldPos(map: MapData, wx: number, wz: number): boolean {
  const half = map.size / 2;
  const tx = Math.floor(wx + half);
  const tz = Math.floor(wz + half);
  if (!inBounds(tx, tz, map.size)) return false;
  return map.tiles[getTileIndex(tx, tz, map.size)].biome === 'forest';
}

/** 指定座標付近で最も近い森林タイルを探す（伏兵用） */
export function findNearestForestSpot(
  map: MapData,
  centerWx: number,
  centerWz: number,
  maxRadius = 18
): { wx: number; wz: number } | null {
  const size = map.size;
  const half = size / 2;
  const cx = Math.max(0, Math.min(size - 1, Math.floor(centerWx + half)));
  const cz = Math.max(0, Math.min(size - 1, Math.floor(centerWz + half)));
  for (let r = 1; r <= maxRadius; r++) {
    for (let dz = -r; dz <= r; dz++) {
      for (let dx = -r; dx <= r; dx++) {
        if (Math.abs(dx) !== r && Math.abs(dz) !== r) continue;
        const tx = cx + dx;
        const tz = cz + dz;
        if (!inBounds(tx, tz, size)) continue;
        const t = map.tiles[getTileIndex(tx, tz, size)];
        if (t.biome === 'forest' && t.buildingId === null && !t.isRiver) {
          return { wx: tx - half + 0.5, wz: tz - half + 0.5 };
        }
      }
    }
  }
  return null;
}

/** AIに提示する建設候補地点ラベル（A〜F）を自国宮廷周辺の平坦空き地から生成 */
export function listCandidateBuildSites(
  map: MapData,
  capitalCenterX: number,
  capitalCenterZ: number
): Array<{ site: string; x: number; z: number; desc: string }> {
  const labels = ['A', 'B', 'C', 'D', 'E', 'F'];
  const dirs: Array<[number, number, string]> = [
    [0, 6, '南'],
    [6, 0, '東'],
    [-6, 0, '西'],
    [0, -6, '北'],
    [7, 7, '南東'],
    [-7, 7, '南西'],
  ];
  const out: Array<{ site: string; x: number; z: number; desc: string }> = [];
  const size = map.size;
  for (let i = 0; i < labels.length; i++) {
    const [ox, oz, dirLabel] = dirs[i];
    const tx = Math.max(3, Math.min(size - 4, capitalCenterX + ox));
    const tz = Math.max(3, Math.min(size - 4, capitalCenterZ + oz));
    const t = map.tiles[getTileIndex(tx, tz, size)];
    out.push({
      site: labels[i],
      x: tx,
      z: tz,
      desc: `${dirLabel}（${t.biome === 'forest' ? '森の近く' : t.biome === 'mountain' ? '山際' : '平地'}）`,
    });
  }
  return out;
}

import { GAME_CONFIG, type FormationType, type WeaponType } from './config';

/**
 * 仕様書7：決戦の3陣形（横陣・魚鱗・鶴翼）の並び方計算
 * 能力補正はなく、純粋な配置と動きの違いで戦術差を作る。
 */

export interface FormationMember {
  id: string;
  weaponType: WeaponType;
}

export interface FormationSlot {
  id: string;
  wx: number;
  wz: number;
  faceAngle: number;
}

/**
 * 味方軍の中心点・前進方向（単位ベクトル fwdX, fwdZ）から各兵士の目標スロットを算出。
 * 地形で通れない場合は近くの通れる位置へスナップするコールバックを使う。
 */
export function computeFormationSlots(
  members: FormationMember[],
  centerWx: number,
  centerWz: number,
  fwdX: number,
  fwdZ: number,
  formation: FormationType,
  snapWalkable: (wx: number, wz: number) => { wx: number; wz: number }
): FormationSlot[] {
  if (members.length === 0) return [];
  const len = Math.hypot(fwdX, fwdZ) || 1;
  const fx = fwdX / len;
  const fz = fwdZ / len;
  // 右方向ベクトル（fwd を時計回り90度）
  const rx = fz;
  const rz = -fx;
  const faceAngle = Math.atan2(fx, fz);
  const sp = GAME_CONFIG.military.battleSpacing;

  const melee = members.filter((m) => m.weaponType !== 'bow');
  const ranged = members.filter((m) => m.weaponType === 'bow');
  const offsets: Array<{ id: string; forward: number; right: number }> = [];

  if (formation === 'line') {
    // 横陣：横に広い列。前＝剣と槍、後＝弓
    const placeRow = (list: FormationMember[], fwdOffset: number, maxCols = 8) => {
      list.forEach((m, i) => {
        const row = Math.floor(i / maxCols);
        const col = i % maxCols;
        const countInRow = Math.min(maxCols, list.length - row * maxCols);
        const right = (col - (countInRow - 1) / 2) * sp * 1.15;
        offsets.push({ id: m.id, forward: fwdOffset - row * sp * 1.05, right });
      });
    };
    placeRow(melee, 0.9, Math.max(5, Math.min(10, melee.length)));
    const backRowStart = melee.length > 0 ? -0.95 - Math.floor((melee.length - 1) / 10) * sp : 0.2;
    placeRow(ranged, backRowStart, Math.max(5, Math.min(10, ranged.length)));
  } else if (formation === 'wedge') {
    // 魚鱗：先頭を尖らせた三角形（近接が先端から、弓は後方中央）
    const ordered = [...melee, ...ranged];
    let placed = 0;
    let rank = 0;
    while (placed < ordered.length) {
      const cap = rank + 1;
      const take = Math.min(cap, ordered.length - placed);
      const fwdOffset = 2.0 - rank * sp * 1.05;
      for (let c = 0; c < take; c++) {
        const right = (c - (take - 1) / 2) * sp * 1.08;
        offsets.push({ id: ordered[placed + c].id, forward: fwdOffset, right });
      }
      placed += take;
      rank++;
    }
  } else {
    // 鶴翼：両翼を前に出したV字（近接が両翼、弓は窪んだ中央後方）
    melee.forEach((m, i) => {
      const side = i % 2 === 0 ? 1 : -1;
      const step = Math.floor(i / 2) + 1;
      const right = side * step * sp * 0.95;
      const forward = -1.2 + step * sp * 0.85;
      offsets.push({ id: m.id, forward, right });
    });
    ranged.forEach((m, i) => {
      const cols = Math.max(3, Math.min(6, ranged.length));
      const row = Math.floor(i / cols);
      const col = i % cols;
      const countInRow = Math.min(cols, ranged.length - row * cols);
      const right = (col - (countInRow - 1) / 2) * sp;
      const forward = -1.8 - row * sp * 1.0;
      offsets.push({ id: m.id, forward, right });
    });
  }

  return offsets.map((o) => {
    const rawX = centerWx + fx * o.forward + rx * o.right;
    const rawZ = centerWz + fz * o.forward + rz * o.right;
    const snapped = snapWalkable(rawX, rawZ);
    return {
      id: o.id,
      wx: snapped.wx,
      wz: snapped.wz,
      faceAngle,
    };
  });
}

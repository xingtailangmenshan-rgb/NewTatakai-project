import * as THREE from 'three';
import type { BuildingType } from './config';

/**
 * 和風・中華風を足して2で割ったドット調立体（ボクセル・ブロック組み合わせ）の建築物・人物モデル群
 * - 反り屋根（ upturned eaves ）、瓦（ slate tiles ）、朱色の柱（ vermilion pillars ）、
 *   白壁（ white plaster ）、石垣（ stone foundation ）、松・竹のアクセント
 */

// 共通ピクセル風CanvasTexture生成（外部画像ゼロ）
function createVoxelNoiseTexture(baseHex: string, variance: number, tileSize = 16): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = tileSize;
  canvas.height = tileSize;
  const ctx = canvas.getContext('2d')!;
  const base = new THREE.Color(baseHex);
  const br = Math.round(base.r * 255);
  const bg = Math.round(base.g * 255);
  const bb = Math.round(base.b * 255);

  let s = 1337;
  const rand = () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };

  for (let y = 0; y < tileSize; y++) {
    for (let x = 0; x < tileSize; x++) {
      const n = (rand() - 0.5) * variance;
      const border = x === 0 || y === 0 ? -10 : 0;
      const r = Math.min(255, Math.max(0, Math.round(br + n + border)));
      const g = Math.min(255, Math.max(0, Math.round(bg + n + border)));
      const b = Math.min(255, Math.max(0, Math.round(bb + n + border)));
      ctx.fillStyle = `rgb(${r},${g},${b})`;
      ctx.fillRect(x, y, 1, 1);
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.magFilter = THREE.NearestFilter;
  tex.minFilter = THREE.NearestMipmapLinearFilter;
  return tex;
}

export interface SharedVoxelMaterials {
  stone: THREE.MeshStandardMaterial;
  stoneDark: THREE.MeshStandardMaterial;
  plaster: THREE.MeshStandardMaterial;
  vermilion: THREE.MeshStandardMaterial;
  darkWood: THREE.MeshStandardMaterial;
  timber: THREE.MeshStandardMaterial;
  roofTile: THREE.MeshStandardMaterial;
  roofTrim: THREE.MeshStandardMaterial;
  gold: THREE.MeshStandardMaterial;
  straw: THREE.MeshStandardMaterial;
  paddyWater: THREE.MeshStandardMaterial;
  riceCrop: THREE.MeshStandardMaterial;
  dirt: THREE.MeshStandardMaterial;
  gravel: THREE.MeshStandardMaterial;
  bamboo: THREE.MeshStandardMaterial;
  pineLeaf: THREE.MeshStandardMaterial;
  lanternGlow: THREE.MeshStandardMaterial;
  skin: THREE.MeshStandardMaterial;
  armorDark: THREE.MeshStandardMaterial;
  dispose: () => void;
}

export function createSharedVoxelMaterials(): SharedVoxelMaterials {
  const textures: THREE.Texture[] = [];
  const makeMat = (
    hex: string,
    opts: { roughness: number; metalness?: number; variance?: number; emissive?: number; emissiveIntensity?: number }
  ) => {
    const tex = createVoxelNoiseTexture(hex, opts.variance ?? 18, 16);
    textures.push(tex);
    return new THREE.MeshStandardMaterial({
      map: tex,
      roughness: opts.roughness,
      metalness: opts.metalness ?? 0.0,
      emissive: opts.emissive !== undefined ? new THREE.Color(opts.emissive) : new THREE.Color(0x000000),
      emissiveIntensity: opts.emissiveIntensity ?? 0,
    });
  };

  const mats: Omit<SharedVoxelMaterials, 'dispose'> = {
    stone: makeMat('#8d8b84', { roughness: 0.9, variance: 26 }),
    stoneDark: makeMat('#66645e', { roughness: 0.92, variance: 22 }),
    plaster: makeMat('#f0ece0', { roughness: 0.85, variance: 12 }),
    vermilion: makeMat('#b83324', { roughness: 0.45, variance: 16 }),
    darkWood: makeMat('#4d3524', { roughness: 0.78, variance: 16 }),
    timber: makeMat('#9c6e3f', { roughness: 0.82, variance: 20 }),
    roofTile: makeMat('#3a4552', { roughness: 0.55, metalness: 0.12, variance: 18 }),
    roofTrim: makeMat('#5a6778', { roughness: 0.5, metalness: 0.18, variance: 14 }),
    gold: makeMat('#e4b448', { roughness: 0.25, metalness: 0.88, variance: 14 }),
    straw: makeMat('#c7a455', { roughness: 0.94, variance: 24 }),
    paddyWater: makeMat('#4c857d', { roughness: 0.22, metalness: 0.15, variance: 14 }),
    riceCrop: makeMat('#76a442', { roughness: 0.88, variance: 22 }),
    dirt: makeMat('#8c6d4a', { roughness: 0.95, variance: 22 }),
    gravel: makeMat('#b5afa2', { roughness: 0.92, variance: 20 }),
    bamboo: makeMat('#5e8f44', { roughness: 0.65, variance: 18 }),
    pineLeaf: makeMat('#2e5932', { roughness: 0.86, variance: 22 }),
    lanternGlow: makeMat('#ffd27d', {
      roughness: 0.4,
      variance: 8,
      emissive: 0xffa833,
      emissiveIntensity: 0.85,
    }),
    skin: makeMat('#e8c49e', { roughness: 0.78, variance: 8 }),
    armorDark: makeMat('#2c3038', { roughness: 0.42, metalness: 0.45, variance: 12 }),
  };

  return {
    ...mats,
    dispose: () => {
      textures.forEach((t) => t.dispose());
      Object.values(mats).forEach((m) => m.dispose());
    },
  };
}

function addBox(
  parent: THREE.Group,
  w: number,
  h: number,
  d: number,
  x: number,
  y: number,
  z: number,
  mat: THREE.Material,
  castShadow = true,
  receiveShadow = true
): THREE.Mesh {
  const geo = new THREE.BoxGeometry(w, h, d);
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.set(x, y + h / 2, z);
  mesh.castShadow = castShadow;
  mesh.receiveShadow = receiveShadow;
  parent.add(mesh);
  return mesh;
}

/** 和中華風の反り瓦屋根をブロックの積層で組む */
function addCurvedRoof(
  parent: THREE.Group,
  width: number,
  depth: number,
  baseY: number,
  tiers: number,
  roofMat: THREE.Material,
  trimMat: THREE.Material,
  accentMat?: THREE.Material
): number {
  let y = baseY;
  for (let i = 0; i < tiers; i++) {
    const shrink = i * 0.48;
    const w = Math.max(0.45, width - shrink);
    const d = Math.max(0.45, depth - shrink);
    const th = i === 0 ? 0.16 : 0.22;
    addBox(parent, w, th, d, 0, y, 0, i === 0 ? trimMat : roofMat);
    // 反り上がった四隅の軒先アクセント
    if (i === 0) {
      const cw = 0.28;
      const sx = w / 2 - 0.04;
      const sz = d / 2 - 0.04;
      addBox(parent, cw, 0.14, cw, sx, y + 0.1, sz, roofMat);
      addBox(parent, cw, 0.14, cw, -sx, y + 0.1, sz, roofMat);
      addBox(parent, cw, 0.14, cw, sx, y + 0.1, -sz, roofMat);
      addBox(parent, cw, 0.14, cw, -sx, y + 0.1, -sz, roofMat);
      if (accentMat) {
        addBox(parent, 0.16, 0.18, 0.16, sx + 0.06, y + 0.2, sz + 0.06, accentMat);
        addBox(parent, 0.16, 0.18, 0.16, -sx - 0.06, y + 0.2, sz + 0.06, accentMat);
        addBox(parent, 0.16, 0.18, 0.16, sx + 0.06, y + 0.2, -sz - 0.06, accentMat);
        addBox(parent, 0.16, 0.18, 0.16, -sx - 0.06, y + 0.2, -sz - 0.06, accentMat);
      }
    }
    y += th;
  }
  // 棟瓦と飾り
  const ridgeW = Math.max(0.6, width - tiers * 0.42);
  addBox(parent, ridgeW, 0.16, 0.24, 0, y, 0, trimMat);
  if (accentMat) {
    addBox(parent, 0.18, 0.26, 0.18, ridgeW / 2, y + 0.08, 0, accentMat);
    addBox(parent, 0.18, 0.26, 0.18, -ridgeW / 2, y + 0.08, 0, accentMat);
  }
  return y + 0.16;
}

/** 庭用の小型ブロック松 */
function addMiniPine(parent: THREE.Group, x: number, y: number, z: number, m: SharedVoxelMaterials): void {
  addBox(parent, 0.18, 0.55, 0.18, x, y, z, m.darkWood);
  addBox(parent, 0.72, 0.22, 0.64, x, y + 0.45, z, m.pineLeaf);
  addBox(parent, 0.52, 0.2, 0.48, x + 0.06, y + 0.64, z - 0.04, m.pineLeaf);
  addBox(parent, 0.28, 0.18, 0.28, x, y + 0.82, z, m.pineLeaf);
}

/** 石灯籠 */
function addStoneLantern(parent: THREE.Group, x: number, y: number, z: number, m: SharedVoxelMaterials): void {
  addBox(parent, 0.24, 0.12, 0.24, x, y, z, m.stoneDark);
  addBox(parent, 0.12, 0.28, 0.12, x, y + 0.12, z, m.stone);
  addBox(parent, 0.22, 0.18, 0.22, x, y + 0.4, z, m.lanternGlow, false, false);
  addBox(parent, 0.34, 0.1, 0.34, x, y + 0.58, z, m.stoneDark);
}

/** 国旗バナー */
function addNationBanner(
  parent: THREE.Group,
  x: number,
  y: number,
  z: number,
  bannerHex: number,
  m: SharedVoxelMaterials
): void {
  addBox(parent, 0.09, 2.2, 0.09, x, y, z, m.darkWood);
  addBox(parent, 0.14, 0.14, 0.14, x, y + 2.2, z, m.gold);
  const flagMat = new THREE.MeshStandardMaterial({
    color: bannerHex,
    roughness: 0.72,
    metalness: 0.05,
  });
  addBox(parent, 0.62, 0.85, 0.07, x + 0.34, y + 1.25, z, flagMat);
  addBox(parent, 0.68, 0.06, 0.09, x + 0.34, y + 2.08, z, m.gold);
}

/**
 * 建物モデルを組み立てる（ローカル原点は建物敷地の底面中央）
 */
export function buildVoxelBuilding(
  type: BuildingType,
  m: SharedVoxelMaterials,
  bannerHex = 0xeab308,
  roofAccentHex = 0xd4a438
): { group: THREE.Group; soldierSpots?: Array<{ x: number; y: number; z: number }> } {
  const group = new THREE.Group();
  const accentMat = new THREE.MeshStandardMaterial({
    color: roofAccentHex,
    roughness: 0.35,
    metalness: 0.45,
  });

  if (type === 'capital') {
    // === 首都（宮廷）5×5 : 庭に囲まれた壮麗な和中華宮殿 ===
    // 石垣の土台（庭含む）
    addBox(group, 4.9, 0.24, 4.9, 0, 0, 0, m.stone);
    addBox(group, 4.4, 0.08, 4.4, 0, 0.24, 0, m.gravel);

    // 周囲の低い白壁と朱色の笠木（中庭の囲い）
    const wallH = 0.42;
    addBox(group, 4.6, wallH, 0.2, 0, 0.24, -2.2, m.plaster);
    addBox(group, 4.6, 0.1, 0.28, 0, 0.24 + wallH, -2.2, m.roofTile);
    addBox(group, 0.2, wallH, 4.6, -2.2, 0.24, 0, m.plaster);
    addBox(group, 0.28, 0.1, 4.6, -2.2, 0.24 + wallH, 0, m.roofTile);
    addBox(group, 0.2, wallH, 4.6, 2.2, 0.24, 0, m.plaster);
    addBox(group, 0.28, 0.1, 4.6, 2.2, 0.24 + wallH, 0, m.roofTile);
    // 前面は門を開ける
    addBox(group, 1.5, wallH, 0.2, -1.55, 0.24, 2.2, m.plaster);
    addBox(group, 1.56, 0.1, 0.28, -1.55, 0.24 + wallH, 2.2, m.roofTile);
    addBox(group, 1.5, wallH, 0.2, 1.55, 0.24, 2.2, m.plaster);
    addBox(group, 1.56, 0.1, 0.28, 1.55, 0.24 + wallH, 2.2, m.roofTile);
    // 朱色の正門（鳥居・牌楼風）
    addBox(group, 0.18, 1.15, 0.18, -0.72, 0.24, 2.2, m.vermilion);
    addBox(group, 0.18, 1.15, 0.18, 0.72, 0.24, 2.2, m.vermilion);
    addBox(group, 1.95, 0.16, 0.28, 0, 1.24, 2.2, m.vermilion);
    addBox(group, 2.15, 0.14, 0.42, 0, 1.4, 2.2, m.roofTile);

    // 参道（石畳）
    addBox(group, 1.0, 0.04, 1.9, 0, 0.32, 1.25, m.stoneDark, false, true);

    // 宮廷本殿の石垣基壇
    addBox(group, 2.9, 0.38, 2.5, 0, 0.32, -0.25, m.stoneDark);

    // 1層目：白壁 + 朱色の柱
    const palace = new THREE.Group();
    palace.position.set(0, 0, -0.25);
    group.add(palace);

    addBox(palace, 2.4, 1.05, 1.95, 0, 0.7, 0, m.plaster);
    for (const px of [-1.22, -0.45, 0.45, 1.22]) {
      addBox(palace, 0.16, 1.05, 0.16, px, 0.7, 0.96, m.vermilion);
      addBox(palace, 0.16, 1.05, 0.16, px, 0.7, -0.96, m.vermilion);
    }
    addBox(palace, 0.65, 0.72, 0.1, 0, 0.7, 0.98, m.darkWood); // 扉

    // 1層目の反り屋根
    addCurvedRoof(palace, 3.6, 3.1, 1.72, 3, m.roofTile, m.roofTrim, accentMat);

    // 2層目（天守・重層楼閣）
    addBox(palace, 1.6, 0.85, 1.35, 0, 2.2, 0, m.plaster);
    for (const px of [-0.82, 0.82]) {
      for (const pz of [-0.68, 0.68]) {
        addBox(palace, 0.14, 0.85, 0.14, px, 2.2, pz, m.vermilion);
      }
    }
    addBox(palace, 0.55, 0.35, 0.08, 0, 2.45, 0.68, m.lanternGlow, false, false);
    const topY = addCurvedRoof(palace, 2.75, 2.4, 3.0, 3, m.roofTile, m.roofTrim, accentMat);
    // 黄金の宝珠
    addBox(palace, 0.24, 0.28, 0.24, 0, topY, 0, m.gold);
    addBox(palace, 0.12, 0.34, 0.12, 0, topY + 0.26, 0, m.gold);

    // 庭の松・灯籠・国旗バナー
    addMiniPine(group, -1.65, 0.32, 1.45, m);
    addMiniPine(group, 1.65, 0.32, -1.55, m);
    addStoneLantern(group, -0.82, 0.32, 1.45, m);
    addStoneLantern(group, 0.82, 0.32, 1.45, m);
    addNationBanner(group, -1.8, 0.32, -1.45, bannerHex, m);
  } else if (type === 'farm') {
    // === 農場 3×3 : 水田・畦道・小さな藁葺き納屋 ===
    addBox(group, 2.9, 0.14, 2.9, 0, 0, 0, m.dirt);
    // 田畑区画（3区画）
    addBox(group, 1.5, 0.1, 1.2, -0.62, 0.14, 0.65, m.paddyWater);
    addBox(group, 1.4, 0.18, 0.22, -0.62, 0.18, 0.3, m.riceCrop);
    addBox(group, 1.4, 0.18, 0.22, -0.62, 0.18, 0.68, m.riceCrop);
    addBox(group, 1.4, 0.18, 0.22, -0.62, 0.18, 1.04, m.riceCrop);

    addBox(group, 1.5, 0.1, 1.2, -0.62, 0.14, -0.68, m.paddyWater);
    addBox(group, 1.4, 0.18, 0.22, -0.62, 0.18, -0.35, m.riceCrop);
    addBox(group, 1.4, 0.18, 0.22, -0.62, 0.18, -0.72, m.riceCrop);
    addBox(group, 1.4, 0.18, 0.22, -0.62, 0.18, -1.06, m.riceCrop);

    // 藁葺きの小さな納屋
    const shed = new THREE.Group();
    shed.position.set(0.76, 0.14, -0.35);
    group.add(shed);
    addBox(shed, 1.1, 0.72, 1.25, 0, 0, 0, m.plaster);
    addBox(shed, 0.1, 0.72, 0.1, -0.54, 0, 0.62, m.darkWood);
    addBox(shed, 0.1, 0.72, 0.1, 0.54, 0, 0.62, m.darkWood);
    addBox(shed, 0.1, 0.72, 0.1, -0.54, 0, -0.62, m.darkWood);
    addBox(shed, 0.1, 0.72, 0.1, 0.54, 0, -0.62, m.darkWood);
    addBox(shed, 0.38, 0.48, 0.08, 0, 0, 0.64, m.darkWood);
    addCurvedRoof(shed, 1.5, 1.65, 0.7, 2, m.straw, m.darkWood);

    // 米俵スタック
    addBox(group, 0.24, 0.22, 0.42, 0.56, 0.14, 0.78, m.straw);
    addBox(group, 0.24, 0.22, 0.42, 0.86, 0.14, 0.78, m.straw);
    addBox(group, 0.24, 0.22, 0.42, 0.71, 0.36, 0.78, m.straw);
  } else if (type === 'lumber') {
    // === 伐採所 3×3 : 丸太置き場・作業小屋・切り株 ===
    addBox(group, 2.9, 0.12, 2.9, 0, 0, 0, m.dirt);
    const cabin = new THREE.Group();
    cabin.position.set(-0.55, 0.12, -0.55);
    group.add(cabin);
    addBox(cabin, 1.4, 0.8, 1.25, 0, 0, 0, m.timber);
    addBox(cabin, 0.12, 0.8, 0.12, -0.68, 0, 0.6, m.darkWood);
    addBox(cabin, 0.12, 0.8, 0.12, 0.68, 0, 0.6, m.darkWood);
    addCurvedRoof(cabin, 1.85, 1.65, 0.78, 2, m.roofTile, m.darkWood);

    // 積まれた丸太
    for (let i = 0; i < 3; i++) {
      addBox(group, 1.35, 0.24, 0.24, 0.58, 0.12, 0.4 + i * 0.26, m.timber);
    }
    for (let i = 0; i < 2; i++) {
      addBox(group, 1.35, 0.24, 0.24, 0.58, 0.36, 0.53 + i * 0.26, m.darkWood);
    }
    // 切り株と薪割り台
    addBox(group, 0.36, 0.28, 0.36, -0.82, 0.12, 0.72, m.darkWood);
    addBox(group, 0.26, 0.2, 0.26, -0.25, 0.12, 0.85, m.timber);
    // 竹の柵
    addBox(group, 0.1, 0.75, 0.1, 1.15, 0.12, -1.15, m.bamboo);
    addBox(group, 0.1, 0.75, 0.1, 1.15, 0.12, -0.25, m.bamboo);
    addBox(group, 0.08, 0.08, 1.0, 1.15, 0.55, -0.7, m.bamboo);
  } else if (type === 'quarry') {
    // === 石切屋 3×3 : 階段状の石切り場・滑車やぐら・作業小屋 ===
    addBox(group, 2.9, 0.16, 2.9, 0, 0, 0, m.stoneDark);
    // 切り出し段丘
    addBox(group, 1.3, 0.7, 1.2, -0.72, 0.16, -0.72, m.stone);
    addBox(group, 1.0, 0.45, 0.9, -0.86, 0.86, -0.86, m.stone);
    // 切り出された石材ブロック
    addBox(group, 0.55, 0.42, 0.55, 0.55, 0.16, 0.68, m.stone);
    addBox(group, 0.48, 0.36, 0.48, -0.42, 0.16, 0.78, m.gravel);
    addBox(group, 0.42, 0.32, 0.42, 0.55, 0.58, 0.68, m.stoneDark);
    // 木製クレーン（やぐら）
    addBox(group, 0.14, 1.75, 0.14, 0.25, 0.16, -0.35, m.darkWood);
    addBox(group, 1.25, 0.14, 0.14, -0.2, 1.78, -0.35, m.darkWood);
    addBox(group, 0.05, 0.7, 0.05, -0.68, 1.08, -0.35, m.straw);
    // 小さな石工小屋
    const hut = new THREE.Group();
    hut.position.set(0.85, 0.16, -0.75);
    group.add(hut);
    addBox(hut, 0.95, 0.65, 1.0, 0, 0, 0, m.plaster);
    addCurvedRoof(hut, 1.35, 1.4, 0.63, 2, m.roofTile, m.roofTrim);
  } else if (type === 'barracks') {
    // === 兵舎（訓練場）5×5 : 屋根のある武館＋屋根のない訓練用の庭 ===
    addBox(group, 4.9, 0.18, 4.9, 0, 0, 0, m.stoneDark);
    // 訓練用の砂利の庭（手前側 Z > 0）
    addBox(group, 4.4, 0.06, 2.45, 0, 0.18, 1.0, m.dirt, false, true);
    // 周囲の塀
    addBox(group, 4.7, 0.55, 0.2, 0, 0.18, -2.25, m.plaster);
    addBox(group, 4.76, 0.12, 0.28, 0, 0.73, -2.25, m.roofTile);
    addBox(group, 0.2, 0.55, 4.7, -2.25, 0.18, 0, m.plaster);
    addBox(group, 0.28, 0.12, 4.76, -2.25, 0.73, 0, m.roofTile);
    addBox(group, 0.2, 0.55, 4.7, 2.25, 0.18, 0, m.plaster);
    addBox(group, 0.28, 0.12, 4.76, 2.25, 0.73, 0, m.roofTile);
    // 正面の門柱
    addBox(group, 0.24, 1.05, 0.24, -0.9, 0.18, 2.25, m.vermilion);
    addBox(group, 0.24, 1.05, 0.24, 0.9, 0.18, 2.25, m.vermilion);
    addBox(group, 1.35, 0.45, 0.18, -1.65, 0.18, 2.25, m.plaster);
    addBox(group, 1.35, 0.45, 0.18, 1.65, 0.18, 2.25, m.plaster);

    // 屋根のある建物（奥側 Z < -0.5）
    const hall = new THREE.Group();
    hall.position.set(0, 0.18, -1.15);
    group.add(hall);
    addBox(hall, 3.6, 1.05, 1.6, 0, 0, 0, m.plaster);
    for (const px of [-1.8, -0.9, 0, 0.9, 1.8]) {
      addBox(hall, 0.15, 1.05, 0.15, px, 0, 0.8, m.vermilion);
    }
    addBox(hall, 0.8, 0.72, 0.08, 0, 0, 0.82, m.darkWood);
    addCurvedRoof(hall, 4.35, 2.35, 1.02, 3, m.roofTile, m.roofTrim, accentMat);

    // 訓練用の的・武器ラック（庭の隅）
    addBox(group, 0.28, 0.85, 0.28, 1.7, 0.24, 0.45, m.darkWood);
    addBox(group, 0.36, 0.36, 0.14, 1.7, 0.58, 0.55, m.straw);
    addBox(group, 0.85, 0.58, 0.16, -1.55, 0.24, 0.32, m.darkWood);
    addNationBanner(group, -1.85, 0.18, -1.85, bannerHex, m);

    // 完成兵が整列する庭の座標（最大10体）
    const soldierSpots: Array<{ x: number; y: number; z: number }> = [];
    for (let r = 0; r < 2; r++) {
      for (let c = 0; c < 5; c++) {
        soldierSpots.push({
          x: -1.4 + c * 0.7,
          y: 0.24,
          z: 0.75 + r * 0.82,
        });
      }
    }
    return { group, soldierSpots };
  } else if (type === 'house') {
    // === 民家 2×2 : 白壁・格子戸・反り瓦屋根 ===
    addBox(group, 1.88, 0.16, 1.88, 0, 0, 0, m.stone);
    addBox(group, 1.38, 0.78, 1.25, 0, 0.16, -0.08, m.plaster);
    // 木の柱・格子
    addBox(group, 0.12, 0.78, 0.12, -0.68, 0.16, 0.54, m.darkWood);
    addBox(group, 0.12, 0.78, 0.12, 0.68, 0.16, 0.54, m.darkWood);
    addBox(group, 0.12, 0.78, 0.12, -0.68, 0.16, -0.68, m.darkWood);
    addBox(group, 0.12, 0.78, 0.12, 0.68, 0.16, -0.68, m.darkWood);
    addBox(group, 0.44, 0.55, 0.08, -0.22, 0.16, 0.56, m.vermilion);
    addBox(group, 0.34, 0.28, 0.08, 0.32, 0.42, 0.56, m.lanternGlow, false, false);
    addCurvedRoof(group, 1.98, 1.82, 0.92, 2, m.roofTile, m.roofTrim);
    // 庭の竹accent
    addBox(group, 0.09, 0.7, 0.09, 0.78, 0.16, 0.74, m.bamboo);
  } else if (type === 'warehouse') {
    // === 倉庫 3×3 : 重厚な土蔵・白壁・黒扉・石基礎 ===
    addBox(group, 2.86, 0.28, 2.86, 0, 0, 0, m.stone);
    addBox(group, 2.1, 1.32, 1.95, 0, 0.28, -0.1, m.plaster);
    // 下部の腰壁（石造風）
    addBox(group, 2.16, 0.45, 2.02, 0, 0.28, -0.1, m.stoneDark);
    // 朱色と黒の重厚な両開き扉
    addBox(group, 0.78, 0.85, 0.12, 0, 0.28, 0.9, m.armorDark);
    addBox(group, 0.08, 0.85, 0.15, 0, 0.28, 0.9, m.gold);
    addBox(group, 0.14, 1.32, 0.14, -1.04, 0.28, 0.86, m.darkWood);
    addBox(group, 0.14, 1.32, 0.14, 1.04, 0.28, 0.86, m.darkWood);
    addCurvedRoof(group, 2.75, 2.6, 1.56, 3, m.roofTile, m.roofTrim, accentMat);
    // 荷車・米俵
    addBox(group, 0.34, 0.26, 0.46, -0.95, 0.28, 1.12, m.straw);
    addBox(group, 0.42, 0.28, 0.42, 0.95, 0.28, 1.12, m.timber);
  }

  return { group };
}

/** 建設中の足場モデル（サイズ連動） */
export function buildScaffolding(size: number, m: SharedVoxelMaterials): THREE.Group {
  const g = new THREE.Group();
  const half = size * 0.5 - 0.18;
  const h = size >= 5 ? 2.1 : size >= 3 ? 1.45 : 1.1;

  // 基礎の整地マット
  addBox(g, size - 0.12, 0.1, size - 0.12, 0, 0, 0, m.dirt, false, true);

  // 四隅と中間の竹・木足場柱
  const step = size >= 5 ? half : half;
  const pts = [
    [-step, -step],
    [step, -step],
    [step, step],
    [-step, step],
    [0, -step],
    [0, step],
    [-step, 0],
    [step, 0],
  ];
  for (const [px, pz] of pts) {
    addBox(g, 0.1, h, 0.1, px, 0.1, pz, m.bamboo);
  }
  // 横木・足場板
  for (const ly of [0.55, h * 0.82]) {
    addBox(g, size - 0.24, 0.08, 0.14, 0, ly, -half, m.timber);
    addBox(g, size - 0.24, 0.08, 0.14, 0, ly, half, m.timber);
    addBox(g, 0.14, 0.08, size - 0.24, -half, ly, 0, m.timber);
    addBox(g, 0.14, 0.08, size - 0.24, half, ly, 0, m.timber);
  }
  // 中央に積み上げ途中の建材
  addBox(g, size * 0.45, 0.35, size * 0.45, 0, 0.1, 0, m.stone, true, true);
  addBox(g, size * 0.32, 0.28, size * 0.32, -0.15, 0.45, 0.1, m.timber, true, true);
  return g;
}

/** 訓練済みのドット立体兵士（編笠・兜、甲冑、槍、黄色の差し色） */
export function buildVoxelSoldier(m: SharedVoxelMaterials, factionHex = 0xeab308): THREE.Group {
  const g = new THREE.Group();
  const sashMat = new THREE.MeshStandardMaterial({ color: factionHex, roughness: 0.6 });
  // 脚
  addBox(g, 0.11, 0.18, 0.11, -0.07, 0, 0, m.armorDark);
  addBox(g, 0.11, 0.18, 0.11, 0.07, 0, 0, m.armorDark);
  // 胴体（甲冑＋陣羽織）
  addBox(g, 0.26, 0.26, 0.18, 0, 0.18, 0, m.armorDark);
  addBox(g, 0.28, 0.09, 0.2, 0, 0.24, 0, sashMat);
  // 頭
  addBox(g, 0.2, 0.2, 0.2, 0, 0.44, 0, m.skin);
  // 陣笠・兜
  addBox(g, 0.36, 0.07, 0.36, 0, 0.62, 0, m.armorDark);
  addBox(g, 0.22, 0.08, 0.22, 0, 0.69, 0, sashMat);
  // 槍
  addBox(g, 0.04, 0.92, 0.04, 0.2, 0.05, 0.06, m.darkWood);
  addBox(g, 0.06, 0.18, 0.04, 0.2, 0.97, 0.06, m.gravel);
  return g;
}

/** 村人ボクセルモデル */
export function buildVoxelVillager(m: SharedVoxelMaterials): THREE.Group {
  const g = new THREE.Group();
  const robeMat = new THREE.MeshStandardMaterial({ color: 0x5c7285, roughness: 0.85 });
  addBox(g, 0.18, 0.24, 0.15, 0, 0.08, 0, robeMat);
  addBox(g, 0.1, 0.1, 0.1, -0.04, 0, 0, m.darkWood);
  addBox(g, 0.1, 0.1, 0.1, 0.04, 0, 0, m.darkWood);
  addBox(g, 0.16, 0.16, 0.16, 0, 0.32, 0, m.skin);
  addBox(g, 0.26, 0.06, 0.26, 0, 0.48, 0, m.straw);
  return g;
}

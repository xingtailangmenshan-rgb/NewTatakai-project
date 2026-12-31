import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { getBarracksCourtyardLocalSpots, MARKET_STALL_OFFSETS_X } from './buildingFootprints';
import type { BuildingType, EraIndex } from './config';

/**
 * 和風・中華風（縄文/仰韶 → 弥生/殷周 → 古墳/秦漢 → 飛鳥奈良平安/隋唐 → 鎌倉室町戦国/宋明）の
 * 6時代別・構造進化ボクセル建築モデル群（Ver.0.34 ドミネーションズ式構造進化）
 * - 原始時代は竪穴住居・焚火・骨角トーテム・丸太杭（柱梁や瓦屋根は存在しない）
 * - 石器時代は高床・太丸太・千木付き厚茅葺き・河原石積み
 * - 青銅器時代は版築基壇・青銅鐸/鼎飾り・土塁壁
 * - 鉄器時代は切石基壇・白漆喰と黒木枠・粘土瓦屋根
 * - 古代は朱塗り列柱・多層反り瓦・金鴟尾・石灯籠
 * - 中世は石垣基壇・黒漆白亜の天守/櫓・金鯱・幟旗・東洋式大弩砲（床弩）
 */

function createVoxelNoiseTexture(baseHex: string, variance: number, tileSize = 16): THREE.Texture {
  if (typeof document === 'undefined') {
    const data = new Uint8Array([255, 255, 255, 255]);
    const tex = new THREE.DataTexture(data, 1, 1);
    tex.needsUpdate = true;
    return tex;
  }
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
  thatchDark: THREE.MeshStandardMaterial;
  hide: THREE.MeshStandardMaterial;
  bone: THREE.MeshStandardMaterial;
  charcoal: THREE.MeshStandardMaterial;
  bronze: THREE.MeshStandardMaterial;
  bronzeBright: THREE.MeshStandardMaterial;
  paddyWater: THREE.MeshStandardMaterial;
  riceCrop: THREE.MeshStandardMaterial;
  dirt: THREE.MeshStandardMaterial;
  gravel: THREE.MeshStandardMaterial;
  bamboo: THREE.MeshStandardMaterial;
  pineLeaf: THREE.MeshStandardMaterial;
  lanternGlow: THREE.MeshStandardMaterial;
  skin: THREE.MeshStandardMaterial;
  armorDark: THREE.MeshStandardMaterial;
  getBannerMaterial: (hex: number) => THREE.MeshStandardMaterial;
  getRoofAccentMaterial: (hex: number) => THREE.MeshStandardMaterial;
  getTintableMaterials: () => THREE.MeshStandardMaterial[];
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

  const baseMats = {
    stone: makeMat('#7e7b73', { roughness: 0.88, variance: 32 }),
    stoneDark: makeMat('#4c4a45', { roughness: 0.9, variance: 28 }),
    plaster: makeMat('#f5f1e4', { roughness: 0.8, variance: 14 }),
    vermilion: makeMat('#ab2216', { roughness: 0.4, variance: 20 }),
    darkWood: makeMat('#382315', { roughness: 0.78, variance: 22 }),
    timber: makeMat('#875628', { roughness: 0.82, variance: 26 }),
    roofTile: makeMat('#242f3c', { roughness: 0.5, metalness: 0.16, variance: 22 }),
    roofTrim: makeMat('#49586b', { roughness: 0.44, metalness: 0.22, variance: 18 }),
    gold: makeMat('#eab838', { roughness: 0.22, metalness: 0.9, variance: 16 }),
    straw: makeMat('#bd933c', { roughness: 0.94, variance: 30 }),
    thatchDark: makeMat('#87652b', { roughness: 0.95, variance: 32 }),
    hide: makeMat('#7a4b2c', { roughness: 0.9, variance: 26 }),
    bone: makeMat('#e5dec9', { roughness: 0.72, variance: 14 }),
    charcoal: makeMat('#261f1b', { roughness: 0.95, variance: 20 }),
    bronze: makeMat('#377a68', { roughness: 0.42, metalness: 0.52, variance: 20 }),
    bronzeBright: makeMat('#b8843b', { roughness: 0.32, metalness: 0.72, variance: 18 }),
    paddyWater: makeMat('#2b6f6d', { roughness: 0.18, metalness: 0.16, variance: 18 }),
    riceCrop: makeMat('#5a8f28', { roughness: 0.86, variance: 28 }),
    dirt: makeMat('#6e4e2d', { roughness: 0.94, variance: 28 }),
    gravel: makeMat('#9c9586', { roughness: 0.9, variance: 26 }),
    bamboo: makeMat('#41752b', { roughness: 0.6, variance: 22 }),
    pineLeaf: makeMat('#1d4421', { roughness: 0.84, variance: 26 }),
    lanternGlow: makeMat('#ffd27d', {
      roughness: 0.36,
      variance: 8,
      emissive: 0xff9d2e,
      emissiveIntensity: 0.98,
    }),
    skin: makeMat('#ecc196', { roughness: 0.76, variance: 10 }),
    armorDark: makeMat('#1d2027', { roughness: 0.38, metalness: 0.48, variance: 14 }),
  };

  const bannerCache = new Map<number, THREE.MeshStandardMaterial>();
  const roofAccentCache = new Map<number, THREE.MeshStandardMaterial>();
  const tintableList: THREE.MeshStandardMaterial[] = [
    baseMats.stone,
    baseMats.stoneDark,
    baseMats.plaster,
    baseMats.vermilion,
    baseMats.darkWood,
    baseMats.timber,
    baseMats.roofTile,
    baseMats.roofTrim,
    baseMats.straw,
    baseMats.thatchDark,
    baseMats.hide,
    baseMats.bone,
    baseMats.charcoal,
    baseMats.bronze,
    baseMats.bronzeBright,
    baseMats.paddyWater,
    baseMats.riceCrop,
    baseMats.dirt,
    baseMats.gravel,
    baseMats.bamboo,
    baseMats.pineLeaf,
    baseMats.skin,
    baseMats.armorDark,
  ];

  const getBannerMaterial = (hex: number): THREE.MeshStandardMaterial => {
    let mat = bannerCache.get(hex);
    if (!mat) {
      mat = new THREE.MeshStandardMaterial({
        color: hex,
        roughness: 0.72,
        metalness: 0.05,
      });
      bannerCache.set(hex, mat);
      tintableList.push(mat);
    }
    return mat;
  };

  const getRoofAccentMaterial = (hex: number): THREE.MeshStandardMaterial => {
    let mat = roofAccentCache.get(hex);
    if (!mat) {
      mat = new THREE.MeshStandardMaterial({
        color: hex,
        roughness: 0.35,
        metalness: 0.45,
      });
      roofAccentCache.set(hex, mat);
      tintableList.push(mat);
    }
    return mat;
  };

  return {
    ...baseMats,
    getBannerMaterial,
    getRoofAccentMaterial,
    getTintableMaterials: () => tintableList,
    dispose: () => {
      textures.forEach((t) => t.dispose());
      Object.values(baseMats).forEach((m) => m.dispose());
      bannerCache.forEach((m) => m.dispose());
      roofAccentCache.forEach((m) => m.dispose());
      bannerCache.clear();
      roofAccentCache.clear();
    },
  };
}

/** 建物グループのジオメトリを安全に破棄（マテリアルは共有のため破棄しない） */
export function disposeGroupGeometries(group: THREE.Object3D): void {
  group.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (mesh.isMesh && mesh.geometry) {
      mesh.geometry.dispose();
    }
  });
}

interface MergeBucket {
  mat: THREE.Material;
  castShadow: boolean;
  receiveShadow: boolean;
  geos: THREE.BufferGeometry[];
}

class VoxelBoxCollector {
  private matIds = new Map<THREE.Material, number>();
  private nextMatId = 1;
  private buckets = new Map<string, MergeBucket>();

  public addBox(
    w: number,
    h: number,
    d: number,
    x: number,
    y: number,
    z: number,
    mat: THREE.Material,
    castShadow = true,
    receiveShadow = true,
    ox = 0,
    oy = 0,
    oz = 0
  ): void {
    let mid = this.matIds.get(mat);
    if (!mid) {
      mid = this.nextMatId++;
      this.matIds.set(mat, mid);
    }
    const key = `${mid}_${castShadow ? 1 : 0}_${receiveShadow ? 1 : 0}`;
    let bucket = this.buckets.get(key);
    if (!bucket) {
      bucket = { mat, castShadow, receiveShadow, geos: [] };
      this.buckets.set(key, bucket);
    }
    const geo = new THREE.BoxGeometry(w, h, d);
    geo.translate(x + ox, y + h * 0.5 + oy, z + oz);
    bucket.geos.push(geo);
  }

  public buildInto(group: THREE.Group): void {
    this.buckets.forEach((bucket) => {
      if (bucket.geos.length === 0) return;
      const merged =
        bucket.geos.length === 1 ? bucket.geos[0] : mergeGeometries(bucket.geos, false);
      if (bucket.geos.length > 1) {
        for (const g of bucket.geos) g.dispose();
      }
      if (!merged) return;
      const mesh = new THREE.Mesh(merged, bucket.mat);
      mesh.castShadow = bucket.castShadow;
      mesh.receiveShadow = bucket.receiveShadow;
      group.add(mesh);
    });
    this.buckets.clear();
  }
}

/**
 * 【原始時代 (Era 0)】竪穴住居・円錐茅葺き幕舎
 * 垂直な柱梁や瓦屋根を持たず、地面の土盛り輪から直接茅・獣皮が円錐八角状に立ち上がり、頂部の煙出し穴から丸太垂木が突き出す
 */
function addPrimitivePitHut(
  c: VoxelBoxCollector,
  width: number,
  depth: number,
  baseY: number,
  layers: number,
  m: SharedVoxelMaterials,
  useHidePatch = true,
  hasFrontCrawlway = true,
  ox = 0,
  oy = 0,
  oz = 0
): number {
  // 竪穴周囲の土盛り輪
  c.addBox(width + 0.16, 0.14, depth + 0.16, 0, baseY, 0, m.dirt, false, true, ox, oy, oz);
  let y = baseY + 0.1;
  const stepH = 0.24;
  for (let i = 0; i < layers; i++) {
    const ratio = 1 - (i / Math.max(1, layers)) * 0.76;
    const w = Math.max(0.42, width * ratio);
    const d = Math.max(0.42, depth * ratio);
    const mat = i % 2 === 0 ? m.straw : useHidePatch && i === 1 ? m.hide : m.thatchDark;
    // 十字重ねで丸みのある八角円錐シルエットを作る
    c.addBox(w, stepH, d * 0.82, 0, y, 0, mat, true, true, ox, oy, oz);
    c.addBox(w * 0.82, stepH, d, 0, y, 0, i % 2 === 0 ? m.thatchDark : m.straw, true, true, ox, oy, oz);
    y += stepH * 0.88;
  }
  // 頂部の煙出し口と突き出た交差丸太垂木
  c.addBox(0.36, 0.1, 0.36, 0, y, 0, m.charcoal, true, false, ox, oy, oz);
  c.addBox(0.08, 0.34, 0.08, -0.14, y + 0.04, -0.12, m.darkWood, true, false, ox, oy, oz);
  c.addBox(0.08, 0.36, 0.08, 0.14, y + 0.04, 0.12, m.darkWood, true, false, ox, oy, oz);
  c.addBox(0.08, 0.3, 0.08, 0.13, y + 0.04, -0.13, m.darkWood, true, false, ox, oy, oz);
  c.addBox(0.08, 0.32, 0.08, -0.13, y + 0.04, 0.13, m.darkWood, true, false, ox, oy, oz);

  // 正面(+Z)の潜り戸（低い茅ひさし＋暗い入口穴）
  if (hasFrontCrawlway) {
    const ez = depth * 0.44;
    c.addBox(0.68, 0.48, 0.38, 0, baseY + 0.1, ez, m.thatchDark, true, true, ox, oy, oz);
    c.addBox(0.8, 0.14, 0.46, 0, baseY + 0.54, ez - 0.02, m.straw, true, true, ox, oy, oz);
    c.addBox(0.42, 0.42, 0.12, 0, baseY + 0.1, ez + 0.16, m.charcoal, false, false, ox, oy, oz);
  }
  return y + 0.28;
}

/**
 * 【石器時代 (Era 1)】縄文・仰韶風の急勾配・厚茅葺き切妻屋根（千木・鰹木付き、反り瓦なし）
 */
function addJomonThatchRoof(
  c: VoxelBoxCollector,
  width: number,
  depth: number,
  baseY: number,
  tiers: number,
  m: SharedVoxelMaterials,
  withChigi = true,
  ox = 0,
  oy = 0,
  oz = 0
): number {
  let y = baseY;
  for (let i = 0; i < tiers; i++) {
    const frac = i / Math.max(1, tiers);
    const w = Math.max(0.5, width - i * 0.22);
    const d = Math.max(0.36, depth * (1 - frac * 0.72));
    const th = i === 0 ? 0.22 : 0.24;
    c.addBox(w, th, d, 0, y, 0, i % 2 === 0 ? m.straw : m.thatchDark, true, true, ox, oy, oz);
    y += th * 0.92;
  }
  // 棟木と鰹木（丸太押さえ）・千木（交差棟飾り）
  const ridgeW = Math.max(0.55, width - tiers * 0.2);
  c.addBox(ridgeW + 0.16, 0.14, 0.22, 0, y, 0, m.darkWood, true, true, ox, oy, oz);
  const katsuogiCount = Math.max(2, Math.min(5, Math.floor(ridgeW / 0.65)));
  for (let k = 0; k < katsuogiCount; k++) {
    const kx = -ridgeW * 0.36 + (katsuogiCount > 1 ? (k / (katsuogiCount - 1)) * ridgeW * 0.72 : 0);
    c.addBox(0.12, 0.12, 0.38, kx, y + 0.12, 0, m.timber, true, false, ox, oy, oz);
  }
  if (withChigi) {
    const endX = ridgeW * 0.5 - 0.06;
    for (const sx of [-endX, endX]) {
      c.addBox(0.1, 0.36, 0.1, sx, y + 0.1, -0.1, m.timber, true, false, ox, oy, oz);
      c.addBox(0.1, 0.36, 0.1, sx, y + 0.1, 0.1, m.timber, true, false, ox, oy, oz);
      c.addBox(0.1, 0.16, 0.1, sx, y + 0.44, -0.18, m.bone, true, false, ox, oy, oz);
      c.addBox(0.1, 0.16, 0.1, sx, y + 0.44, 0.18, m.bone, true, false, ox, oy, oz);
    }
  }
  return y + 0.3;
}

/**
 * 【青銅器時代 (Era 2)】弥生・殷周風の版築（はんちく）段積み土壇＋直線勾配屋根＋青銅棟飾り
 */
function addBronzeStraightRoof(
  c: VoxelBoxCollector,
  width: number,
  depth: number,
  baseY: number,
  tiers: number,
  m: SharedVoxelMaterials,
  ox = 0,
  oy = 0,
  oz = 0
): number {
  let y = baseY;
  for (let i = 0; i < tiers; i++) {
    const shrink = i * 0.46;
    const w = Math.max(0.48, width - shrink);
    const d = Math.max(0.48, depth - shrink);
    const th = 0.21;
    c.addBox(w, th, d, 0, y, 0, i === 0 ? m.darkWood : m.thatchDark, true, true, ox, oy, oz);
    y += th;
  }
  const ridgeW = Math.max(0.6, width - tiers * 0.42);
  c.addBox(ridgeW, 0.16, 0.24, 0, y, 0, m.bronze, true, true, ox, oy, oz);
  // 両端の青銅棟飾り（緑青と金銅）
  c.addBox(0.16, 0.28, 0.18, ridgeW * 0.5, y + 0.1, 0, m.bronzeBright, true, false, ox, oy, oz);
  c.addBox(0.16, 0.28, 0.18, -ridgeW * 0.5, y + 0.1, 0, m.bronzeBright, true, false, ox, oy, oz);
  return y + 0.18;
}

/** 【鉄器〜中世 (Era 3〜5)】和中華風の瓦葺き反り屋根（古代は鴟尾、中世は金鯱付き） */
function addCurvedRoof(
  collector: VoxelBoxCollector,
  width: number,
  depth: number,
  baseY: number,
  tiers: number,
  roofMat: THREE.Material,
  trimMat: THREE.Material,
  accentMat?: THREE.Material,
  ox = 0,
  oy = 0,
  oz = 0,
  curvedCorners = true
): number {
  let y = baseY;
  for (let i = 0; i < tiers; i++) {
    const shrink = i * 0.48;
    const w = Math.max(0.45, width - shrink);
    const d = Math.max(0.45, depth - shrink);
    const th = i === 0 ? 0.16 : 0.22;
    collector.addBox(w, th, d, 0, y, 0, i === 0 ? trimMat : roofMat, true, true, ox, oy, oz);
    if (i === 0 && curvedCorners) {
      const cw = 0.28;
      const sx = w / 2 - 0.04;
      const sz = d / 2 - 0.04;
      collector.addBox(cw, 0.14, cw, sx, y + 0.1, sz, roofMat, true, true, ox, oy, oz);
      collector.addBox(cw, 0.14, cw, -sx, y + 0.1, sz, roofMat, true, true, ox, oy, oz);
      collector.addBox(cw, 0.14, cw, sx, y + 0.1, -sz, roofMat, true, true, ox, oy, oz);
      collector.addBox(cw, 0.14, cw, -sx, y + 0.1, -sz, roofMat, true, true, ox, oy, oz);
      if (accentMat) {
        collector.addBox(0.16, 0.18, 0.16, sx + 0.06, y + 0.2, sz + 0.06, accentMat, true, true, ox, oy, oz);
        collector.addBox(0.16, 0.18, 0.16, -sx - 0.06, y + 0.2, sz + 0.06, accentMat, true, true, ox, oy, oz);
        collector.addBox(0.16, 0.18, 0.16, sx + 0.06, y + 0.2, -sz - 0.06, accentMat, true, true, ox, oy, oz);
        collector.addBox(0.16, 0.18, 0.16, -sx - 0.06, y + 0.2, -sz - 0.06, accentMat, true, true, ox, oy, oz);
      }
    }
    y += th;
  }
  const ridgeW = Math.max(0.6, width - tiers * 0.42);
  collector.addBox(ridgeW, 0.16, 0.24, 0, y, 0, trimMat, true, true, ox, oy, oz);
  if (accentMat) {
    collector.addBox(0.18, 0.3, 0.18, ridgeW / 2, y + 0.08, 0, accentMat, true, true, ox, oy, oz);
    collector.addBox(0.18, 0.3, 0.18, -ridgeW / 2, y + 0.08, 0, accentMat, true, true, ox, oy, oz);
  }
  return y + 0.16;
}

/** 焚火炉（原始・石器時代の集落象徴） */
function addBonfirePit(c: VoxelBoxCollector, x: number, y: number, z: number, m: SharedVoxelMaterials, withStones = false): void {
  c.addBox(0.62, 0.08, 0.62, x, y, z, m.charcoal, false, true);
  if (withStones) {
    for (const [dx, dz] of [[-0.28, 0], [0.28, 0], [0, -0.28], [0, 0.28]]) {
      c.addBox(0.16, 0.14, 0.16, x + dx, y + 0.04, z + dz, m.stone, true, false);
    }
  }
  c.addBox(0.46, 0.1, 0.12, x, y + 0.08, z, m.darkWood, true, false);
  c.addBox(0.12, 0.1, 0.46, x, y + 0.08, z, m.timber, true, false);
  c.addBox(0.24, 0.26, 0.24, x, y + 0.14, z, m.lanternGlow, false, false);
  c.addBox(0.12, 0.18, 0.12, x, y + 0.38, z, m.lanternGlow, false, false);
}

/** 原始・石器の骨角／巨木トーテム柱 */
function addTribalTotem(c: VoxelBoxCollector, x: number, y: number, z: number, bannerHex: number, m: SharedVoxelMaterials, stoneAge = false): void {
  c.addBox(0.16, 1.55, 0.16, x, y, z, stoneAge ? m.stone : m.darkWood, true, true);
  // 獣骨・角飾り
  c.addBox(0.56, 0.1, 0.12, x, y + 1.32, z, m.bone, true, false);
  c.addBox(0.1, 0.24, 0.1, x - 0.26, y + 1.38, z, m.bone, true, false);
  c.addBox(0.1, 0.24, 0.1, x + 0.26, y + 1.38, z, m.bone, true, false);
  // 派閥色の獣皮・麻布垂れ幕
  const flagMat = m.getBannerMaterial(bannerHex);
  c.addBox(0.38, 0.56, 0.06, x, y + 0.72, z + 0.1, flagMat, true, false);
}

/** 庭用の小型ブロック松 */
function addMiniPine(collector: VoxelBoxCollector, x: number, y: number, z: number, m: SharedVoxelMaterials): void {
  collector.addBox(0.18, 0.55, 0.18, x, y, z, m.darkWood, true, true);
  collector.addBox(0.72, 0.22, 0.64, x, y + 0.45, z, m.pineLeaf, true, true);
  collector.addBox(0.52, 0.2, 0.48, x + 0.06, y + 0.64, z - 0.04, m.pineLeaf, false, true);
  collector.addBox(0.28, 0.18, 0.28, x, y + 0.82, z, m.pineLeaf, false, true);
}

/** 石灯籠 */
function addStoneLantern(collector: VoxelBoxCollector, x: number, y: number, z: number, m: SharedVoxelMaterials): void {
  collector.addBox(0.24, 0.12, 0.24, x, y, z, m.stoneDark, true, true);
  collector.addBox(0.12, 0.28, 0.12, x, y + 0.12, z, m.stone, true, true);
  collector.addBox(0.22, 0.18, 0.22, x, y + 0.4, z, m.lanternGlow, false, false);
  collector.addBox(0.34, 0.1, 0.34, x, y + 0.58, z, m.stoneDark, true, true);
}

/** 国旗バナー（時代に応じてトーテム→青銅竿旗→戦国幟旗へ進化） */
function addNationBanner(
  collector: VoxelBoxCollector,
  x: number,
  y: number,
  z: number,
  bannerHex: number,
  m: SharedVoxelMaterials,
  era: EraIndex = 3
): void {
  if (era <= 1) {
    addTribalTotem(collector, x, y, z, bannerHex, m, era === 1);
    return;
  }
  const poleMat = era === 2 ? m.bronze : era === 4 ? m.vermilion : m.darkWood;
  const capMat = era === 2 ? m.bronzeBright : m.gold;
  collector.addBox(0.09, 2.2, 0.09, x, y, z, poleMat, true, true);
  collector.addBox(0.14, 0.14, 0.14, x, y + 2.2, z, capMat, true, true);
  const flagMat = m.getBannerMaterial(bannerHex);
  collector.addBox(0.62, 0.85, 0.07, x + 0.34, y + 1.25, z, flagMat, true, true);
  collector.addBox(0.68, 0.06, 0.09, x + 0.34, y + 2.08, z, capMat, true, true);
}

/** 原始・石器用の丸太杭列（不揃いの先端尖り杭で囲む） */
function addStakeRow(
  c: VoxelBoxCollector,
  x0: number,
  z0: number,
  x1: number,
  z1: number,
  baseY: number,
  baseH: number,
  mat: THREE.Material,
  step = 0.42
): void {
  const dist = Math.hypot(x1 - x0, z1 - z0);
  const count = Math.max(2, Math.round(dist / step));
  for (let i = 0; i <= count; i++) {
    const t = i / count;
    const px = x0 + (x1 - x0) * t;
    const pz = z0 + (z1 - z0) * t;
    const h = baseH + ((i % 3) - 1) * 0.08;
    c.addBox(0.16, h, 0.16, px, baseY, pz, mat, true, true);
  }
}

/**
 * 建物モデルを組み立てる（ローカル原点は建物敷地の底面中央）
 */
export function buildVoxelBuilding(
  type: BuildingType,
  m: SharedVoxelMaterials,
  bannerHex = 0xeab308,
  roofAccentHex = 0xd4a438,
  wallMask = 0,
  legacyHouse2x2 = false,
  era: EraIndex = 0
): { group: THREE.Group; soldierSpots?: Array<{ x: number; y: number; z: number }> } {
  const group = new THREE.Group();
  const c = new VoxelBoxCollector();
  const accentMat = m.getRoofAccentMaterial(roofAccentHex);
  let soldierSpots: Array<{ x: number; y: number; z: number }> | undefined;

  const ePad = era === 0 ? m.dirt : era === 1 ? m.gravel : era === 2 ? m.dirt : era >= 4 ? m.stoneDark : m.stone;
  const eYard = era <= 1 ? m.dirt : era === 2 ? m.gravel : m.stoneDark;
  const eWall = era === 2 ? m.timber : m.plaster;
  const ePillar = era === 2 ? m.darkWood : era === 3 ? m.darkWood : era === 4 ? m.vermilion : m.armorDark;
  const eRoof = era === 3 ? m.roofTrim : m.roofTile;
  const eTrim = era === 3 ? m.stoneDark : era === 4 ? m.vermilion : m.gold;
  const eAccent: THREE.Material | undefined = era === 3 ? undefined : era === 4 ? m.gold : m.gold;

  // =========================================================================
  // 1. CAPITAL（族長の大幕舎 → 集落の本殿 → 首長の館 → 王宮 → 宮廷 → 本丸御殿）
  // =========================================================================
  if (type === 'capital') {
    if (era === 0) {
      // 【原始時代】踏み固めた赤土の広場＋不揃いの木杭と骨角門＋中央の大焚火＋巨大な竪穴大幕舎
      c.addBox(4.85, 0.12, 4.85, 0, 0, 0, m.dirt, false, true);
      addStakeRow(c, -2.15, -2.15, 2.15, -2.15, 0.12, 0.62, m.darkWood);
      addStakeRow(c, -2.15, -2.15, -2.15, 2.15, 0.12, 0.58, m.darkWood);
      addStakeRow(c, 2.15, -2.15, 2.15, 2.15, 0.12, 0.58, m.darkWood);
      addStakeRow(c, -2.15, 2.15, -0.88, 2.15, 0.12, 0.55, m.darkWood);
      addStakeRow(c, 0.88, 2.15, 2.15, 2.15, 0.12, 0.55, m.darkWood);
      // 獣骨アーチ門
      c.addBox(0.22, 1.38, 0.22, -0.76, 0.12, 2.15, m.darkWood);
      c.addBox(0.22, 1.38, 0.22, 0.76, 0.12, 2.15, m.darkWood);
      c.addBox(1.88, 0.16, 0.18, 0, 1.38, 2.15, m.bone);
      c.addBox(0.14, 0.36, 0.14, -0.84, 1.5, 2.15, m.bone);
      c.addBox(0.14, 0.36, 0.14, 0.84, 1.5, 2.15, m.bone);
      // 大竪穴幕舎（奥）＋聖なる焚火（前庭）
      addPrimitivePitHut(c, 3.35, 2.85, 0.12, 6, m, true, true, 0, 0, -0.45);
      addBonfirePit(c, 0, 0.12, 1.35, m, false);
      addTribalTotem(c, -1.65, 0.12, 1.45, bannerHex, m, false);
      addTribalTotem(c, 1.65, 0.12, 1.45, bannerHex, m, false);
    } else if (era === 1) {
      // 【石器時代】河原石積みの環状石垣＋巨石鳥居門＋8本太丸太の高床大本殿（千木・鰹木）
      c.addBox(4.88, 0.16, 4.88, 0, 0, 0, m.gravel, false, true);
      c.addBox(4.36, 0.06, 4.36, 0, 0.16, 0, m.dirt, false, true);
      // 自然石積みの囲い
      addStakeRow(c, -2.18, -2.18, 2.18, -2.18, 0.16, 0.44, m.stone, 0.36);
      addStakeRow(c, -2.18, -2.18, -2.18, 2.18, 0.16, 0.44, m.stoneDark, 0.36);
      addStakeRow(c, 2.18, -2.18, 2.18, 2.18, 0.16, 0.44, m.stoneDark, 0.36);
      addStakeRow(c, -2.18, 2.18, -0.85, 2.18, 0.16, 0.42, m.stone, 0.36);
      addStakeRow(c, 0.85, 2.18, 2.18, 2.18, 0.16, 0.42, m.stone, 0.36);
      // 巨石門
      c.addBox(0.3, 1.32, 0.3, -0.74, 0.16, 2.18, m.stone);
      c.addBox(0.3, 1.32, 0.3, 0.74, 0.16, 2.18, m.stone);
      c.addBox(2.05, 0.24, 0.36, 0, 1.42, 2.18, m.stoneDark);
      // 高床本殿（丸太支柱＋木階＋千木大屋根）
      const pz = -0.35;
      for (const px of [-1.25, -0.42, 0.42, 1.25]) {
        for (const qz of [-0.88, 0.88]) {
          c.addBox(0.22, 0.75, 0.22, px, 0.22, qz, m.darkWood, true, true, 0, 0, pz);
        }
      }
      c.addBox(2.95, 0.14, 2.18, 0, 0.92, 0, m.timber, true, true, 0, 0, pz);
      // 丸太梯子
      c.addBox(0.62, 0.72, 0.45, 0, 0.22, 1.18, m.timber, true, true, 0, 0, pz);
      c.addBox(2.35, 0.82, 1.65, 0, 1.06, 0, m.timber, true, true, 0, 0, pz);
      c.addBox(0.55, 0.62, 0.1, 0, 1.06, 0.84, m.darkWood, true, true, 0, 0, pz);
      addJomonThatchRoof(c, 3.45, 2.65, 1.84, 5, m, true, 0, 0, pz);
      addBonfirePit(c, -1.25, 0.22, 1.38, m, true);
      addBonfirePit(c, 1.25, 0.22, 1.38, m, true);
      addTribalTotem(c, -1.75, 0.22, -1.55, bannerHex, m, true);
    } else if (era === 2) {
      // 【青銅器時代】二段の版築（土壇）＋環濠風の土塁塀＋青銅鐸・青銅鼎を据えた首長の館
      c.addBox(4.9, 0.22, 4.9, 0, 0, 0, m.dirt);
      c.addBox(4.48, 0.08, 4.48, 0, 0.22, 0, m.gravel);
      // 版築土塁囲い
      c.addBox(4.6, 0.46, 0.26, 0, 0.22, -2.18, m.dirt);
      c.addBox(0.26, 0.46, 4.6, -2.18, 0.22, 0, m.dirt);
      c.addBox(0.26, 0.46, 4.6, 2.18, 0.22, 0, m.dirt);
      c.addBox(1.48, 0.46, 0.26, -1.52, 0.22, 2.18, m.dirt);
      c.addBox(1.48, 0.46, 0.26, 1.52, 0.22, 2.18, m.dirt);
      // 青銅飾りの木門
      c.addBox(0.2, 1.25, 0.2, -0.74, 0.22, 2.18, m.darkWood);
      c.addBox(0.2, 1.25, 0.2, 0.74, 0.22, 2.18, m.darkWood);
      c.addBox(1.92, 0.18, 0.28, 0, 1.32, 2.18, m.bronze);
      // 二段の版築大基壇
      const pz = -0.28;
      c.addBox(3.35, 0.32, 2.75, 0, 0.3, pz, m.dirt);
      c.addBox(2.9, 0.26, 2.35, 0, 0.62, pz, m.stone);
      c.addBox(0.95, 0.56, 0.55, 0, 0.3, pz + 1.42, m.stone);
      // 本殿と2層望楼
      c.addBox(2.45, 1.0, 1.9, 0, 0.88, 0, m.timber, true, true, 0, 0, pz);
      for (const px of [-1.2, -0.42, 0.42, 1.2]) {
        c.addBox(0.16, 1.0, 0.16, px, 0.88, 0.94, m.darkWood, true, true, 0, 0, pz);
        c.addBox(0.16, 1.0, 0.16, px, 0.88, -0.94, m.darkWood, true, true, 0, 0, pz);
      }
      const r1 = addBronzeStraightRoof(c, 3.45, 2.85, 1.86, 3, m, 0, 0, pz);
      c.addBox(1.5, 0.72, 1.2, 0, r1 - 0.1, 0, m.timber, true, true, 0, 0, pz);
      addBronzeStraightRoof(c, 2.35, 1.95, r1 + 0.6, 2, m, 0, 0, pz);
      // 前庭の青銅鼎（かなえ）
      c.addBox(0.32, 0.32, 0.32, -0.88, 0.3, 1.45, m.bronze);
      c.addBox(0.32, 0.32, 0.32, 0.88, 0.3, 1.45, m.bronze);
      addNationBanner(c, -1.78, 0.3, -1.48, bannerHex, m, era);
    } else {
      // 【鉄器 (王宮) / 古代 (朱塗大内裏・宮廷) / 中世 (石垣天守・本丸御殿)】
      c.addBox(4.9, era === 5 ? 0.42 : 0.26, 4.9, 0, 0, 0, era === 5 ? m.stoneDark : ePad);
      if (era === 5) {
        c.addBox(4.62, 0.22, 4.62, 0, 0.42, 0, m.stone);
      }
      const yBase = era === 5 ? 0.64 : 0.26;
      c.addBox(4.4, 0.08, 4.4, 0, yBase, 0, eYard);

      const wallH = era >= 4 ? 0.52 : 0.44;
      const copingMat = era === 5 ? m.roofTile : eRoof;
      c.addBox(4.56, wallH, 0.2, 0, yBase, -2.18, m.plaster);
      c.addBox(4.62, 0.1, 0.28, 0, yBase + wallH, -2.18, copingMat);
      c.addBox(0.2, wallH, 4.56, -2.18, yBase, 0, m.plaster);
      c.addBox(0.28, 0.1, 4.62, -2.18, yBase + wallH, 0, copingMat);
      c.addBox(0.2, wallH, 4.56, 2.18, yBase, 0, m.plaster);
      c.addBox(0.28, 0.1, 4.62, 2.18, yBase + wallH, 0, copingMat);
      c.addBox(1.48, wallH, 0.2, -1.52, yBase, 2.18, m.plaster);
      c.addBox(1.54, 0.1, 0.28, -1.52, yBase + wallH, 2.18, copingMat);
      c.addBox(1.48, wallH, 0.2, 1.52, yBase, 2.18, m.plaster);
      c.addBox(1.54, 0.1, 0.28, 1.52, yBase + wallH, 2.18, copingMat);

      // 正門（鉄器＝鉄鋲門、古代＝朱雀楼門、中世＝黒漆櫓門）
      c.addBox(0.2, 1.18, 0.2, -0.74, yBase, 2.18, ePillar);
      c.addBox(0.2, 1.18, 0.2, 0.74, yBase, 2.18, ePillar);
      c.addBox(1.98, 0.18, 0.3, 0, yBase + 1.18, 2.18, eTrim);
      addCurvedRoof(c, 2.28, 0.78, yBase + 1.36, 2, eRoof, eTrim, eAccent, 0, 0, 2.18, era >= 4);

      const pz = -0.26;
      c.addBox(1.0, 0.04, 2.0, 0, yBase + 0.08, 1.32, m.stoneDark, false, true);
      c.addBox(3.0, 0.44, 2.55, 0, yBase + 0.08, pz, era === 5 ? m.stoneDark : m.stone);
      const baseDeck = yBase + 0.52;
      const mainWallMat = era === 5 ? m.armorDark : m.plaster;
      c.addBox(2.5, 1.08, 2.0, 0, baseDeck, 0, mainWallMat, true, true, 0, 0, pz);
      for (const px of [-1.24, -0.45, 0.45, 1.24]) {
        c.addBox(0.16, 1.08, 0.16, px, baseDeck, 0.98, ePillar, true, true, 0, 0, pz);
        c.addBox(0.16, 1.08, 0.16, px, baseDeck, -0.98, ePillar, true, true, 0, 0, pz);
      }
      c.addBox(0.68, 0.74, 0.1, 0, baseDeck, 1.0, era === 4 ? m.vermilion : m.darkWood, true, true, 0, 0, pz);
      let topY = addCurvedRoof(c, 3.65, 3.15, baseDeck + 1.05, 3, eRoof, eTrim, eAccent, 0, 0, pz, era >= 4);

      // 第2層
      c.addBox(1.75, 0.88, 1.45, 0, topY - 0.1, 0, m.plaster, true, true, 0, 0, pz);
      for (const px of [-0.86, 0.86]) {
        for (const qz of [-0.72, 0.72]) {
          c.addBox(0.14, 0.88, 0.14, px, topY - 0.1, qz, ePillar, true, true, 0, 0, pz);
        }
      }
      c.addBox(0.56, 0.36, 0.08, 0, topY + 0.16, 0.74, m.lanternGlow, false, false, 0, 0, pz);
      topY = addCurvedRoof(c, 2.8, 2.42, topY + 0.76, era >= 4 ? 3 : 2, eRoof, eTrim, eAccent, 0, 0, pz, era >= 4);

      if (era === 5) {
        // 中世：第3層・黒漆天守閣＋黄金の鯱（しゃちほこ）
        c.addBox(1.18, 0.74, 1.02, 0, topY - 0.08, 0, m.armorDark, true, true, 0, 0, pz);
        c.addBox(0.44, 0.26, 0.08, 0, topY + 0.16, 0.52, m.lanternGlow, false, false, 0, 0, pz);
        topY = addCurvedRoof(c, 1.98, 1.76, topY + 0.64, 2, m.roofTile, m.gold, m.gold, 0, 0, pz, true);
        c.addBox(0.18, 0.38, 0.16, -0.52, topY, 0, m.gold, true, false, 0, 0, pz);
        c.addBox(0.18, 0.38, 0.16, 0.52, topY, 0, m.gold, true, false, 0, 0, pz);
      }

      addMiniPine(c, -1.62, yBase + 0.08, 1.42, m);
      addMiniPine(c, 1.62, yBase + 0.08, -1.52, m);
      addStoneLantern(c, -0.86, yBase + 0.08, 1.45, m);
      addStoneLantern(c, 0.86, yBase + 0.08, 1.45, m);
      addNationBanner(c, -1.78, yBase + 0.08, -1.48, bannerHex, m, era);
    }
  }
  // =========================================================================
  // 2. HOUSE（竪穴住居 → 茅葺住居 → 民家 → 町家 → 町屋敷）
  // =========================================================================
  else if (type === 'house') {
    const scale = legacyHouse2x2 ? 0.66 : 1.0;
    if (era === 0) {
      // 【原始時代】完全な竪穴住居（松や石灯籠・白壁は一切置かず、地面から円錐茅屋根＋屋外炉＋獣皮干し枠）
      c.addBox(2.84 * scale, 0.08, 2.84 * scale, 0, 0, 0, m.dirt, false, true);
      addPrimitivePitHut(c, 2.25 * scale, 2.15 * scale, 0.06, 5, m, true, true, -0.1 * scale, 0, -0.12 * scale);
      if (!legacyHouse2x2) {
        // 屋外の小さな焚火と獣皮干し掛け
        addBonfirePit(c, 0.88, 0.08, 0.88, m, false);
        c.addBox(0.08, 0.68, 0.08, -1.05, 0.08, 0.72, m.darkWood);
        c.addBox(0.08, 0.68, 0.08, -1.05, 0.08, 1.18, m.darkWood);
        c.addBox(0.08, 0.42, 0.44, -1.05, 0.32, 0.95, m.hide);
      }
    } else if (era === 1) {
      // 【石器時代】河原石土台と丸太組・千木付きの急勾配茅葺き住居＋縄文土器・薪束
      c.addBox(2.86 * scale, 0.12, 2.86 * scale, 0, 0, 0, m.gravel, false, true);
      const hz = -0.14 * scale;
      c.addBox(1.86 * scale, 0.24, 1.52 * scale, 0, 0.12, hz, m.stone);
      c.addBox(1.72 * scale, 0.62, 1.38 * scale, 0, 0.36, hz, m.timber);
      c.addBox(0.46 * scale, 0.54, 0.1, 0, 0.36, hz + 0.7 * scale, m.charcoal);
      addJomonThatchRoof(c, 2.38 * scale, 2.02 * scale, 0.94, 4, m, true, 0, 0, hz);
      if (!legacyHouse2x2) {
        c.addBox(0.24, 0.3, 0.24, -0.92, 0.12, 0.88, m.hide); // 縄文土器甕
        c.addBox(0.2, 0.24, 0.2, -0.64, 0.12, 0.96, m.hide);
        c.addBox(0.56, 0.22, 0.26, 0.84, 0.12, 0.88, m.darkWood); // 薪積み
      }
    } else if (era === 2) {
      // 【青銅器時代】土間と低床木造・厚茅切妻屋根・竹垣の弥生民家
      c.addBox(2.86 * scale, 0.14, 2.86 * scale, 0, 0, 0, m.dirt, false, true);
      const hz = -0.16 * scale;
      c.addBox(1.92 * scale, 0.84, 1.52 * scale, 0, 0.14, hz, m.timber);
      for (const px of [-0.92 * scale, 0, 0.92 * scale]) {
        c.addBox(0.12, 0.84, 0.12, px, 0.14, hz + 0.76 * scale, m.darkWood);
      }
      c.addBox(0.5 * scale, 0.58, 0.08, 0, 0.14, hz + 0.78 * scale, m.darkWood);
      addJomonThatchRoof(c, 2.45 * scale, 2.06 * scale, 0.96, 3, m, false, 0, 0, hz);
      if (!legacyHouse2x2) {
        c.addBox(0.08, 0.48, 0.9, -1.24, 0.14, 0.55, m.bamboo);
        c.addBox(0.08, 0.48, 0.9, 1.24, 0.14, 0.55, m.bamboo);
      }
    } else {
      // 【鉄器 (瓦葺民家) / 古代 (朱格子町家) / 中世 (二階建て白壁黒漆町屋敷)】
      c.addBox(2.88 * scale, 0.16, 2.88 * scale, 0, 0, 0, ePad, false, true);
      c.addBox(2.5 * scale, 0.05, 2.5 * scale, 0, 0.16, 0, eYard, false, true);
      const hz = -0.18 * scale;
      const bodyH = era >= 4 ? 1.04 : 0.92;
      c.addBox(1.96 * scale, bodyH, 1.56 * scale, 0, 0.21, hz, m.plaster);
      for (const px of [-0.96 * scale, 0, 0.96 * scale]) {
        c.addBox(0.12, bodyH, 0.12, px, 0.21, hz + 0.77 * scale, ePillar);
        c.addBox(0.12, bodyH, 0.12, px, 0.21, hz - 0.77 * scale, ePillar);
      }
      c.addBox(0.54 * scale, 0.62, 0.08, 0, 0.21, hz + 0.79 * scale, m.darkWood);
      c.addBox(0.36 * scale, 0.32, 0.08, -0.58 * scale, 0.48, hz + 0.79 * scale, m.lanternGlow, false, false);
      c.addBox(0.36 * scale, 0.32, 0.08, 0.58 * scale, 0.48, hz + 0.79 * scale, m.lanternGlow, false, false);
      const roofTop = addCurvedRoof(c, 2.52 * scale, 2.18 * scale, 0.2 + bodyH, 3, eRoof, eTrim, eAccent, 0, 0, hz, era >= 4);
      if (era === 5 && !legacyHouse2x2) {
        c.addBox(1.24, 0.52, 1.0, 0, roofTop - 0.08, 0, m.armorDark, true, true, 0, 0, hz);
        c.addBox(0.36, 0.22, 0.08, 0, roofTop + 0.08, 0.51, m.lanternGlow, false, false, 0, 0, hz);
        addCurvedRoof(c, 1.72, 1.44, roofTop + 0.42, 2, m.roofTile, m.gold, m.gold, 0, 0, hz, true);
      }
      if (!legacyHouse2x2) {
        if (era >= 4) addStoneLantern(c, -1.04, 0.21, 1.02, m);
        addMiniPine(c, 1.04, 0.21, 1.0, m);
      }
    }
  }
  // =========================================================================
  // 3. BARRACKS（戦士の集会場 → 兵舎 → 軍営）
  // =========================================================================
  else if (type === 'barracks') {
    soldierSpots = getBarracksCourtyardLocalSpots();
    if (era <= 1) {
      // 【原始・石器】丸太杭／自然石の訓練囲い場＋奥の竪穴／高床戦士長屋＋こん棒・石槍掛けと稽古杭
      c.addBox(4.88, 0.14, 4.88, 0, 0, 0, era === 0 ? m.dirt : m.gravel, false, true);
      const stakeMat = era === 0 ? m.darkWood : m.stone;
      addStakeRow(c, -2.24, -2.24, 2.24, -2.24, 0.14, 0.68, stakeMat);
      addStakeRow(c, -2.24, -2.24, -2.24, 2.24, 0.14, 0.64, stakeMat);
      addStakeRow(c, 2.24, -2.24, 2.24, 2.24, 0.14, 0.64, stakeMat);
      addStakeRow(c, -2.24, 2.24, -0.95, 2.24, 0.14, 0.58, stakeMat);
      addStakeRow(c, 0.95, 2.24, 2.24, 2.24, 0.14, 0.58, stakeMat);
      if (era === 0) {
        addPrimitivePitHut(c, 3.4, 1.75, 0.14, 4, m, true, true, 0, 0, -1.18);
      } else {
        c.addBox(3.45, 0.85, 1.55, 0, 0.14, -1.18, m.timber);
        addJomonThatchRoof(c, 4.05, 2.15, 0.98, 4, m, true, 0, 0, -1.18);
      }
      // 稽古丸太と武器掛け・焚火
      c.addBox(0.28, 0.92, 0.28, 1.7, 0.14, 0.45, m.darkWood);
      c.addBox(0.36, 0.36, 0.16, 1.7, 0.52, 0.55, m.straw);
      c.addBox(0.92, 0.58, 0.16, -1.55, 0.14, 0.32, m.timber);
      addBonfirePit(c, 0, 0.14, 0.4, m, era === 1);
      addTribalTotem(c, -1.85, 0.14, -1.85, bannerHex, m, era === 1);
    } else if (era === 2) {
      // 【青銅器】版築土塁＋青銅屋根飾りの兵舎＋陣太鼓台
      c.addBox(4.9, 0.18, 4.9, 0, 0, 0, m.dirt, false, true);
      c.addBox(4.7, 0.54, 0.24, 0, 0.18, -2.25, m.dirt);
      c.addBox(0.24, 0.54, 4.7, -2.25, 0.18, 0, m.dirt);
      c.addBox(0.24, 0.54, 4.7, 2.25, 0.18, 0, m.dirt);
      c.addBox(1.35, 0.46, 0.22, -1.65, 0.18, 2.25, m.dirt);
      c.addBox(1.35, 0.46, 0.22, 1.65, 0.18, 2.25, m.dirt);
      c.addBox(3.55, 1.0, 1.6, 0, 0.18, -1.15, m.timber);
      addBronzeStraightRoof(c, 4.25, 2.25, 1.16, 3, m, 0, 0, -1.15);
      c.addBox(0.38, 0.62, 0.38, 1.68, 0.18, 0.48, m.bronzeBright); // 陣太鼓
      c.addBox(0.9, 0.58, 0.16, -1.55, 0.18, 0.32, m.bronze);
      addNationBanner(c, -1.85, 0.18, -1.85, bannerHex, m, era);
    } else {
      // 【鉄器〜中世】石垣・白壁塀と瓦葺き大軍営（古代・中世は2層楼閣軍営）
      c.addBox(4.9, 0.2, 4.9, 0, 0, 0, ePad, false, true);
      c.addBox(4.4, 0.06, 2.45, 0, 0.2, 1.0, m.gravel, false, true);
      c.addBox(4.7, 0.56, 0.2, 0, 0.2, -2.25, m.plaster);
      c.addBox(4.76, 0.12, 0.28, 0, 0.76, -2.25, eRoof);
      c.addBox(0.2, 0.56, 4.7, -2.25, 0.2, 0, m.plaster);
      c.addBox(0.28, 0.12, 4.76, -2.25, 0.76, 0, eRoof);
      c.addBox(0.2, 0.56, 4.7, 2.25, 0.2, 0, m.plaster);
      c.addBox(0.28, 0.12, 4.76, 2.25, 0.76, 0, eRoof);
      c.addBox(0.24, 1.08, 0.24, -0.9, 0.2, 2.25, ePillar);
      c.addBox(0.24, 1.08, 0.24, 0.9, 0.2, 2.25, ePillar);
      c.addBox(2.22, 0.14, 0.34, 0, 1.28, 2.25, eTrim);
      c.addBox(2.42, 0.12, 0.44, 0, 1.42, 2.25, eRoof);
      c.addBox(1.35, 0.46, 0.18, -1.65, 0.2, 2.25, m.plaster);
      c.addBox(1.35, 0.46, 0.18, 1.65, 0.2, 2.25, m.plaster);

      const hy = 0.2;
      const hz = -1.15;
      c.addBox(3.6, 1.08, 1.6, 0, 0, 0, era === 5 ? m.armorDark : m.plaster, true, true, 0, hy, hz);
      for (const px of [-1.8, -0.9, 0, 0.9, 1.8]) {
        c.addBox(0.15, 1.08, 0.15, px, 0, 0.8, ePillar, true, true, 0, hy, hz);
      }
      c.addBox(0.8, 0.72, 0.08, 0, 0, 0.82, m.darkWood, true, true, 0, hy, hz);
      const roofTop = addCurvedRoof(c, 4.35, 2.35, 1.05, 3, eRoof, eTrim, eAccent, 0, hy, hz, era >= 4);
      if (era >= 4) {
        c.addBox(2.1, 0.56, 0.98, 0, roofTop - 0.1, 0, m.plaster, true, true, 0, hy, hz);
        addCurvedRoof(c, 2.68, 1.5, roofTop + 0.44, 2, eRoof, eTrim, eAccent, 0, hy, hz, true);
      }
      c.addBox(0.28, 0.86, 0.28, 1.7, 0.26, 0.45, m.darkWood);
      c.addBox(0.38, 0.38, 0.14, 1.7, 0.6, 0.55, m.vermilion);
      c.addBox(0.9, 0.6, 0.16, -1.55, 0.26, 0.32, m.armorDark);
      addNationBanner(c, -1.85, 0.2, -1.85, bannerHex, m, era);
      if (era === 5) addNationBanner(c, 1.85, 0.2, -1.85, bannerHex, m, era);
    }
  }
  // =========================================================================
  // 4. BLACKSMITH（石器工房 → 鋳造工房 → 鍛冶屋）
  // =========================================================================
  else if (type === 'blacksmith') {
    if (era === 0) {
      // 【原始・石器工房】煙突や瓦屋根なし！獣皮の片流れ日除け幕＋石割り台座岩＋黒曜石/原石塊＋野焼き火床
      c.addBox(3.84, 0.12, 3.84, 0, 0, 0, m.dirt, false, true);
      // 獣皮の片流れ日除け小屋
      for (const px of [-1.25, 1.25]) {
        c.addBox(0.14, 1.45, 0.14, px, 0.12, -1.35, m.darkWood);
        c.addBox(0.14, 0.95, 0.14, px, 0.12, -0.15, m.darkWood);
      }
      c.addBox(2.85, 0.14, 0.72, 0, 1.38, -1.05, m.hide);
      c.addBox(2.85, 0.14, 0.72, 0, 1.12, -0.45, m.straw);
      // 石割り作業岩・原石・骨角工具・焚火
      c.addBox(0.75, 0.52, 0.65, -0.75, 0.12, 0.72, m.stoneDark);
      c.addBox(0.45, 0.34, 0.42, -1.32, 0.12, 1.15, m.stone);
      c.addBox(0.48, 0.12, 0.18, -0.72, 0.64, 0.72, m.bone);
      addBonfirePit(c, 0.85, 0.12, 0.85, m, true);
      addTribalTotem(c, 1.55, 0.12, -1.45, bannerHex, m, false);
    } else if (era === 1) {
      // 【石器時代・石器工房】茅葺き作業小屋＋屋外の土器・石器焼き粘土窯（ドーム炉）＋砥石水場
      c.addBox(3.86, 0.14, 3.86, 0, 0, 0, m.gravel, false, true);
      c.addBox(2.45, 0.88, 1.55, -0.45, 0.14, -0.82, m.timber);
      addJomonThatchRoof(c, 2.95, 2.05, 1.0, 3, m, true, -0.45, 0, -0.82);
      // 土器・黒曜石加熱の粘土ドーム窯
      c.addBox(1.12, 0.58, 1.12, 1.12, 0.14, -0.65, m.dirt);
      c.addBox(0.82, 0.42, 0.82, 1.12, 0.72, -0.65, m.hide);
      c.addBox(0.32, 0.28, 0.16, 1.12, 0.18, -0.06, m.lanternGlow, false, false);
      c.addBox(0.62, 0.38, 0.52, -0.85, 0.14, 0.95, m.stone);
      c.addBox(0.54, 0.28, 0.54, 0.85, 0.14, 1.02, m.stoneDark);
      c.addBox(0.4, 0.08, 0.4, 0.85, 0.38, 1.02, m.paddyWater);
      addTribalTotem(c, 1.58, 0.14, 1.42, bannerHex, m, true);
    } else if (era === 2) {
      // 【青銅器・鋳造工房】版築作業床＋青銅溶解炉＋鋳型台
      c.addBox(3.88, 0.18, 3.88, 0, 0, 0, m.dirt, false, true);
      c.addBox(2.85, 1.15, 1.78, -0.25, 0.18, -0.78, m.timber);
      addBronzeStraightRoof(c, 3.35, 2.22, 1.32, 3, m, -0.25, 0, -0.78);
      // 青銅鋳造炉
      c.addBox(0.82, 1.85, 0.82, 1.15, 0.18, -1.05, m.stone);
      c.addBox(0.42, 0.36, 0.16, 1.15, 0.28, -0.6, m.lanternGlow, false, false);
      c.addBox(0.62, 0.36, 0.48, -0.88, 0.18, 0.95, m.stoneDark);
      c.addBox(0.46, 0.16, 0.32, -0.88, 0.54, 0.95, m.bronzeBright);
      addNationBanner(c, 1.58, 0.18, 1.42, bannerHex, m, era);
    } else {
      // 【鉄器〜中世・鍛冶屋】重厚な石積み炉と高煙突・たたら火口・金床・焼入れ水槽
      c.addBox(3.88, 0.18, 3.88, 0, 0, 0, ePad, false, true);
      c.addBox(3.64, 0.08, 3.64, 0, 0.18, 0, eYard, false, true);
      c.addBox(3.16, 1.42, 1.92, 0, 0.26, -0.78, era === 5 ? m.armorDark : m.plaster, true, true);
      c.addBox(3.26, 0.22, 2.0, 0, 0.26, -0.78, m.stoneDark, true, true);
      for (const px of [-1.52, -0.52, 0.52, 1.52]) {
        c.addBox(0.14, 1.44, 0.14, px, 0.26, 0.16, ePillar);
      }
      c.addBox(0.92, 0.88, 0.14, 0, 0.26, 0.18, m.darkWood);
      c.addBox(0.68, 0.56, 0.18, 0, 0.36, 0.2, m.lanternGlow, false, false);
      const chimH = era >= 4 ? 3.1 : 2.65;
      c.addBox(0.66, chimH, 0.66, 1.05, 0.26, -1.2, era === 5 ? m.armorDark : m.stone);
      c.addBox(0.76, 0.18, 0.76, 1.05, 0.26 + chimH, -1.2, eTrim);
      addCurvedRoof(c, 3.72, 2.48, 1.66, 3, eRoof, eTrim, eAccent, 0, 0, -0.78, era >= 4);
      c.addBox(0.48, 0.34, 0.48, -0.92, 0.26, 0.96, m.darkWood);
      c.addBox(0.56, 0.24, 0.34, -0.92, 0.6, 0.96, era === 5 ? m.gold : m.roofTrim);
      c.addBox(0.46, 0.36, 0.46, 0.96, 0.26, 1.02, m.timber);
      c.addBox(0.36, 0.08, 0.36, 0.96, 0.58, 1.02, m.paddyWater);
      addNationBanner(c, 1.62, 0.26, 1.45, bannerHex, m, era);
    }
  }
  // =========================================================================
  // 5. FARM（原始焼畑・雑穀畑 → 縄文畑 → 灌漑水田・農家）
  // =========================================================================
  else if (type === 'farm') {
    c.addBox(2.9, 0.12, 2.9, 0, 0, 0, era >= 3 ? m.stone : m.dirt, false, true);
    if (era === 0) {
      // 原始：不揃いな土畝の雑穀畑＋小さな三又茅掛け日除け（瓦屋根の農家は存在しない）
      for (const rz of [-0.95, -0.45, 0.35, 0.88]) {
        c.addBox(1.48, 0.08, 0.26, -0.58, 0.12, rz, m.charcoal, false, true);
        c.addBox(1.36, 0.16, 0.18, -0.58, 0.18, rz, m.riceCrop, false, true);
      }
      addPrimitivePitHut(c, 1.18, 1.25, 0.12, 3, m, false, false, 0.76, 0, -0.38);
    } else {
      c.addBox(1.5, 0.1, 1.2, -0.62, 0.12, 0.65, era === 1 ? m.dirt : m.paddyWater, false, true);
      for (const rz of [0.3, 0.68, 1.04]) {
        c.addBox(1.4, 0.18, 0.22, -0.62, 0.18, rz, m.riceCrop, false, true);
      }
      c.addBox(1.5, 0.1, 1.2, -0.62, 0.12, -0.68, era === 1 ? m.dirt : m.paddyWater, false, true);
      for (const rz of [-0.35, -0.72, -1.06]) {
        c.addBox(1.4, 0.18, 0.22, -0.62, 0.18, rz, m.riceCrop, false, true);
      }
      if (era >= 2) {
        c.addBox(0.18, 0.16, 2.55, 0.16, 0.12, -0.02, m.stoneDark, false, true);
        c.addBox(0.08, 0.18, 2.48, 0.16, 0.12, -0.02, m.paddyWater, false, true);
      }
      const sx = 0.76;
      const sz = -0.35;
      if (era <= 2) {
        c.addBox(1.06, 0.68, 1.2, 0, 0.12, 0, m.timber, true, true, sx, 0, sz);
        addJomonThatchRoof(c, 1.46, 1.58, 0.78, 3, m, era === 1, sx, 0, sz);
      } else {
        c.addBox(1.1, 0.84, 1.25, 0, 0.12, 0, m.plaster, true, true, sx, 0, sz);
        addCurvedRoof(c, 1.52, 1.65, 0.94, 2, eRoof, eTrim, eAccent, sx, 0, sz, era >= 4);
      }
      c.addBox(0.24, 0.22, 0.42, 0.56, 0.12, 0.78, m.straw);
      c.addBox(0.24, 0.22, 0.42, 0.86, 0.12, 0.78, m.straw);
    }
  }
  // =========================================================================
  // 6. LUMBER / WOOD_YARD / STONE_YARD / QUARRY
  // =========================================================================
  else if (type === 'lumber' || type === 'wood_yard') {
    c.addBox(2.9, 0.12, 2.9, 0, 0, 0, era >= 3 ? m.gravel : m.dirt, false, true);
    const hx = -0.56;
    const hz = -0.56;
    if (era === 0) {
      // 原始：丸太と獣皮の簡易掛け小屋＋乱雑な丸太山
      addPrimitivePitHut(c, 1.38, 1.26, 0.12, 3, m, true, false, hx, 0, hz);
    } else if (era <= 2) {
      c.addBox(1.36, 0.76, 1.22, 0, 0.12, 0, m.timber, true, true, hx, 0, hz);
      addJomonThatchRoof(c, 1.78, 1.58, 0.86, 3, m, era === 1, hx, 0, hz);
    } else {
      c.addBox(1.38, 0.84, 1.24, 0, 0.12, 0, m.plaster, true, true, hx, 0, hz);
      addCurvedRoof(c, 1.82, 1.62, 0.94, 2, eRoof, eTrim, eAccent, hx, 0, hz, era >= 4);
    }
    for (let i = 0; i < 3; i++) {
      c.addBox(1.34, 0.24, 0.24, 0.6, 0.12, 0.22 + i * 0.26, m.timber);
    }
    for (let i = 0; i < 2; i++) {
      c.addBox(1.22, 0.22, 0.24, 0.6, 0.36, 0.34 + i * 0.26, m.darkWood);
    }
    c.addBox(0.36, 0.28, 0.36, -0.8, 0.12, 0.72, m.darkWood);
    if (type === 'wood_yard') {
      addNationBanner(c, 1.16, 0.12, -1.14, bannerHex, m, era);
    }
  } else if (type === 'quarry' || type === 'stone_yard') {
    c.addBox(2.9, 0.14, 2.9, 0, 0, 0, era <= 1 ? m.gravel : ePad, false, true);
    c.addBox(1.25, 0.65, 1.15, -0.72, 0.14, -0.72, m.stone);
    c.addBox(0.92, 0.42, 0.85, -0.84, 0.78, -0.84, m.stoneDark);
    c.addBox(0.56, 0.4, 0.56, 0.56, 0.14, 0.66, m.stone);
    c.addBox(0.46, 0.34, 0.46, -0.44, 0.14, 0.78, m.gravel);
    // 石器時代は木組み三脚てこ、青銅以降は吊り上げ滑車櫓
    if (era <= 1) {
      c.addBox(0.12, 1.45, 0.12, 0.18, 0.14, -0.35, m.darkWood);
      c.addBox(1.05, 0.1, 0.1, -0.15, 1.48, -0.35, m.timber);
    } else {
      const craneMat = era >= 3 ? m.armorDark : m.bronze;
      c.addBox(0.14, 2.0, 0.14, 0.25, 0.14, -0.35, craneMat);
      c.addBox(1.4, 0.14, 0.14, -0.2, 2.02, -0.35, craneMat);
      c.addBox(0.05, 0.68, 0.05, -0.68, 1.34, -0.35, m.straw, false, true);
    }
    const hx = 0.84;
    const hz = -0.74;
    if (era <= 2) {
      c.addBox(0.95, 0.64, 0.98, 0, 0.14, 0, m.timber, true, true, hx, 0, hz);
      addJomonThatchRoof(c, 1.32, 1.36, 0.76, 2, m, false, hx, 0, hz);
    } else {
      c.addBox(0.96, 0.68, 1.0, 0, 0.14, 0, m.plaster, true, true, hx, 0, hz);
      addCurvedRoof(c, 1.36, 1.4, 0.8, 2, eRoof, eTrim, eAccent, hx, 0, hz, era >= 4);
    }
    if (type === 'stone_yard') {
      addNationBanner(c, 1.16, 0.14, 1.12, bannerHex, m, era);
    }
  }
  // =========================================================================
  // 7. WAREHOUSE（弥生高床倉（ねずみ返し付き） → 白壁土蔵）
  // =========================================================================
  else if (type === 'warehouse') {
    c.addBox(2.86, 0.18, 2.86, 0, 0, 0, ePad, false, true);
    if (era <= 2) {
      // 【青銅器（および石器以前）：本格的な弥生式高床倉庫＋ねずみ返し板＋丸太梯子】
      for (const px of [-0.82, 0.82]) {
        for (const pz of [-0.72, 0.72]) {
          c.addBox(0.18, 0.78, 0.18, px, 0.18, pz, m.darkWood);
          c.addBox(0.36, 0.06, 0.36, px, 0.74, pz, m.bronzeBright); // ねずみ返し
        }
      }
      c.addBox(2.12, 0.12, 1.92, 0, 0.92, 0, m.timber);
      c.addBox(1.96, 0.86, 1.76, 0, 1.04, 0, m.timber);
      c.addBox(0.42, 0.76, 0.38, 0, 0.18, 1.08, m.darkWood); // 梯子
      addJomonThatchRoof(c, 2.68, 2.42, 1.88, 4, m, true, 0, 0, 0);
    } else {
      // 【鉄器〜中世：重厚な防火白漆喰の土蔵（なまこ壁・黒漆観音扉・金紋）】
      const bodyH = era >= 4 ? 1.56 : 1.34;
      c.addBox(2.18, 0.42, 2.04, 0, 0.18, -0.08, m.stoneDark); // なまこ壁風腰石
      c.addBox(2.1, bodyH, 1.96, 0, 0.32, -0.08, m.plaster);
      c.addBox(0.78, 0.88, 0.14, 0, 0.32, 0.84, m.armorDark);
      c.addBox(0.1, 0.88, 0.16, 0, 0.32, 0.85, era === 5 ? m.gold : eTrim);
      addCurvedRoof(c, 2.76, 2.6, 0.3 + bodyH, 3, eRoof, eTrim, eAccent, 0, 0, -0.08, era >= 4);
      c.addBox(0.36, 0.28, 0.46, -0.92, 0.18, 1.12, m.straw);
      c.addBox(0.42, 0.3, 0.42, 0.92, 0.18, 1.12, m.timber);
    }
  }
  // =========================================================================
  // 8. FISHERY（石器漁場 → 朱塗・白壁漁港）
  // =========================================================================
  else if (type === 'fishery') {
    c.addBox(2.92, 0.16, 2.92, 0, 0, -1.0, era <= 1 ? m.dirt : ePad, false, true);
    const fx = -0.58;
    const fz = -1.52;
    if (era <= 2) {
      c.addBox(1.16, 0.72, 1.1, 0, 0.16, 0, m.timber, true, true, fx, 0, fz);
      addJomonThatchRoof(c, 1.56, 1.48, 0.86, 3, m, era === 1, fx, 0, fz);
      // 魚干し掛け架
      c.addBox(0.08, 0.68, 0.08, 0.65, 0.16, -1.65, m.darkWood);
      c.addBox(0.08, 0.68, 0.08, 1.22, 0.16, -1.65, m.darkWood);
      c.addBox(0.68, 0.08, 0.08, 0.94, 0.78, -1.65, m.timber);
      c.addBox(0.48, 0.22, 0.06, 0.94, 0.52, -1.65, m.straw);
    } else {
      c.addBox(1.18, 0.8, 1.12, 0, 0.16, 0, m.plaster, true, true, fx, 0, fz);
      addCurvedRoof(c, 1.58, 1.5, 0.94, 2, eRoof, eTrim, eAccent, fx, 0, fz, era >= 4);
    }
    const pierWood = era >= 4 ? m.vermilion : era <= 1 ? m.darkWood : m.timber;
    for (const px of [-0.52, 0.52]) {
      for (const pz of [0.82, 1.58, 2.34]) {
        c.addBox(0.16, 0.92, 0.16, px, -0.6, pz, era >= 3 ? m.stoneDark : m.darkWood, true, true);
      }
    }
    c.addBox(1.18, 0.12, 2.15, 0, 0.2, 1.46, pierWood, true, true);
    if (era >= 2) {
      c.addBox(0.1, 0.55, 0.1, -0.48, 0.32, 0.85, m.darkWood);
      c.addBox(0.2, 0.2, 0.2, -0.48, 0.87, 0.85, m.lanternGlow, false, false);
    }
  }
  // =========================================================================
  // 9. MARKET（交易市 → 市場 → 楽市） & OFFICE（郡衙 → 代官役所）
  // =========================================================================
  else if (type === 'market') {
    c.addBox(6.9, 0.14, 6.9, 0, 0, 0, era <= 2 ? m.dirt : ePad, false, true);
    c.addBox(6.45, 0.06, 6.45, 0, 0.14, 0, era <= 2 ? m.gravel : eYard, false, true);
    c.addBox(1.3, 0.04, 3.9, 0, 0.2, 1.2, era <= 2 ? m.dirt : m.stoneDark, false, true);
    c.addBox(5.6, 0.04, 0.78, 0, 0.2, -0.65, era <= 2 ? m.dirt : m.stoneDark, false, true);

    const awningMats = [
      era <= 2 ? m.straw : era >= 4 ? m.vermilion : m.timber,
      m.getBannerMaterial(era >= 5 ? 0xd4a438 : 0x3b6088),
      era <= 2 ? m.hide : m.roofTile,
      m.riceCrop,
      m.getBannerMaterial(0x9b5a34),
    ];
    MARKET_STALL_OFFSETS_X.forEach((sx, idx) => {
      const sz = -1.72;
      const aw = awningMats[idx % awningMats.length];
      const postMat = era >= 4 ? m.vermilion : m.darkWood;
      c.addBox(0.08, 1.02, 0.08, -0.44, 0.2, -0.28, postMat, true, true, sx, 0, sz);
      c.addBox(0.08, 1.02, 0.08, 0.44, 0.2, -0.28, postMat, true, true, sx, 0, sz);
      c.addBox(0.08, 0.9, 0.08, -0.44, 0.2, 0.28, postMat, true, true, sx, 0, sz);
      c.addBox(0.08, 0.9, 0.08, 0.44, 0.2, 0.28, postMat, true, true, sx, 0, sz);
      c.addBox(0.92, 0.42, 0.46, 0, 0.2, 0.1, m.timber, true, true, sx, 0, sz);
      c.addBox(0.24, 0.16, 0.22, -0.22, 0.62, 0.1, m.straw, true, true, sx, 0, sz);
      c.addBox(0.2, 0.14, 0.2, 0.04, 0.62, 0.12, m.riceCrop, true, true, sx, 0, sz);
      c.addBox(0.22, 0.16, 0.2, 0.26, 0.62, 0.08, era >= 3 ? m.plaster : m.bronzeBright, true, true, sx, 0, sz);
      c.addBox(1.04, 0.12, 0.78, 0, 1.1, 0.04, aw, true, true, sx, 0, sz);
      if (era >= 3) {
        c.addBox(0.12, 0.16, 0.12, 0.42, 0.8, 0.34, m.lanternGlow, false, false, sx, 0, sz);
      }
    });

    if (era >= 4) {
      c.addBox(0.16, 1.65, 0.16, -0.82, 0.2, 1.25, ePillar);
      c.addBox(0.16, 1.65, 0.16, 0.82, 0.2, 1.25, ePillar);
      c.addBox(2.08, 0.18, 0.34, 0, 1.85, 1.25, eTrim);
      addCurvedRoof(c, 2.42, 0.68, 2.02, 2, eRoof, eTrim, eAccent, 0, 0, 1.25, true);
    }
    c.addBox(1.65, 0.08, 1.35, 2.15, 0.2, 1.55, era >= 3 ? m.stone : m.timber, false, true);
    c.addBox(0.36, 0.26, 0.44, 1.72, 0.28, 1.25, m.straw);
    c.addBox(0.36, 0.26, 0.44, 2.12, 0.28, 1.25, m.straw);
    c.addBox(0.38, 0.3, 0.38, 2.58, 0.28, 1.32, era >= 5 ? m.gold : m.bronzeBright);
    addNationBanner(c, -2.55, 0.2, 0.65, bannerHex, m, era);
  } else if (type === 'office') {
    c.addBox(3.9, 0.2, 3.9, 0, 0, 0, ePad);
    c.addBox(3.5, 0.06, 3.5, 0, 0.2, 0, eYard);
    const wh = 0.42;
    c.addBox(3.7, wh, 0.18, 0, 0.2, -1.78, m.plaster);
    c.addBox(3.76, 0.09, 0.24, 0, 0.2 + wh, -1.78, eRoof);
    c.addBox(0.18, wh, 3.7, -1.78, 0.2, 0, m.plaster);
    c.addBox(0.24, 0.09, 3.76, -1.78, 0.2 + wh, 0, eRoof);
    c.addBox(0.18, wh, 3.7, 1.78, 0.2, 0, m.plaster);
    c.addBox(0.24, 0.09, 3.76, 1.78, 0.2 + wh, 0, eRoof);
    c.addBox(1.15, wh, 0.18, -1.25, 0.2, 1.78, m.plaster);
    c.addBox(1.15, wh, 0.18, 1.25, 0.2, 1.78, m.plaster);
    c.addBox(0.18, 1.0, 0.18, -0.66, 0.2, 1.78, ePillar);
    c.addBox(0.18, 1.0, 0.18, 0.66, 0.2, 1.78, ePillar);
    c.addBox(1.75, 0.12, 0.24, 0, 1.12, 1.78, eTrim);
    c.addBox(1.9, 0.12, 0.34, 0, 1.24, 1.78, eRoof);

    const oz = -0.58;
    c.addBox(2.85, 0.22, 1.85, 0, 0.26, oz, m.stoneDark);
    c.addBox(2.6, 0.96, 1.55, 0, 0.48, oz, era === 5 ? m.armorDark : m.plaster);
    for (const px of [-1.3, -0.45, 0.45, 1.3]) {
      c.addBox(0.14, 0.96, 0.14, px, 0.48, 0.78, ePillar, true, true, 0, 0, oz);
    }
    c.addBox(0.68, 0.66, 0.1, 0, 0.48, 0.8, m.darkWood, true, true, 0, 0, oz);
    addCurvedRoof(c, 3.25, 2.25, 1.42, 3, eRoof, eTrim, eAccent, 0, 0, oz, era >= 4);
    if (era >= 4) {
      addStoneLantern(c, -0.95, 0.26, 1.0, m);
      addStoneLantern(c, 0.95, 0.26, 1.0, m);
    }
    addNationBanner(c, -1.42, 0.26, 1.15, bannerHex, m, era);
  }
  // =========================================================================
  // 10. WATCHTOWER & BALLISTA（大弩砲・床弩）
  // =========================================================================
  else if (type === 'watchtower') {
    if (era <= 2) {
      // 【青銅器以前】4本太丸太脚の吹き抜け高床物見櫓（弥生・吉野ヶ里遺跡風）
      c.addBox(2.86, 0.18, 2.86, 0, 0, 0, m.dirt, false, true);
      for (const px of [-0.95, 0.95]) {
        for (const pz of [-0.95, 0.95]) {
          c.addBox(0.24, 2.18, 0.24, px, 0.18, pz, m.darkWood);
        }
      }
      // 横貫（貫木）
      c.addBox(2.1, 0.12, 0.12, 0, 1.12, -0.95, m.timber);
      c.addBox(2.1, 0.12, 0.12, 0, 1.12, 0.95, m.timber);
      c.addBox(0.12, 0.12, 2.1, -0.95, 1.12, 0, m.timber);
      c.addBox(0.12, 0.12, 2.1, 0.95, 1.12, 0, m.timber);
      // 望楼床と木柵・茅屋根
      c.addBox(2.46, 0.16, 2.46, 0, 2.2, 0, m.timber);
      c.addBox(2.34, 0.3, 0.12, 0, 2.36, -1.08, m.darkWood);
      c.addBox(2.34, 0.3, 0.12, 0, 2.36, 1.08, m.darkWood);
      c.addBox(0.12, 0.3, 2.34, -1.08, 2.36, 0, m.darkWood);
      c.addBox(0.12, 0.3, 2.34, 1.08, 2.36, 0, m.darkWood);
      for (const px of [-0.96, 0.96]) {
        for (const pz of [-0.96, 0.96]) {
          c.addBox(0.15, 1.15, 0.15, px, 2.36, pz, m.darkWood);
        }
      }
      addJomonThatchRoof(c, 2.75, 2.75, 3.48, 3, m, era <= 1);
      c.addBox(0.42, 2.08, 0.1, 0, 0.18, 1.16, m.timber);
      addNationBanner(c, 1.02, 2.36, -0.95, bannerHex, m, era);
    } else {
      // 【鉄器〜中世】石垣台座＋白壁／黒漆の城郭隅櫓
      c.addBox(2.88, 0.28, 2.88, 0, 0, 0, m.stoneDark);
      c.addBox(2.38, 1.34, 2.38, 0, 0.28, 0, era === 5 ? m.stoneDark : m.stone);
      c.addBox(2.58, 0.2, 2.58, 0, 1.62, 0, ePillar);
      c.addBox(2.26, 0.42, 2.26, 0, 1.82, 0, era === 5 ? m.armorDark : m.plaster);
      const railMat = era === 4 ? m.vermilion : m.armorDark;
      c.addBox(2.34, 0.28, 0.14, 0, 2.24, -1.08, railMat);
      c.addBox(2.34, 0.28, 0.14, 0, 2.24, 1.08, railMat);
      c.addBox(0.14, 0.28, 2.34, -1.08, 2.24, 0, railMat);
      c.addBox(0.14, 0.28, 2.34, 1.08, 2.24, 0, railMat);
      for (const px of [-0.98, 0.98]) {
        for (const pz of [-0.98, 0.98]) {
          c.addBox(0.16, 1.25, 0.16, px, 2.24, pz, ePillar);
        }
      }
      addCurvedRoof(c, 2.75, 2.75, 3.45, 2, eRoof, eTrim, eAccent, 0, 0, 0, era >= 4);
      addNationBanner(c, 1.02, 2.24, -0.95, bannerHex, m, era);
    }
  } else if (type === 'ballista') {
    // 【東洋式 大弩砲（宋・唐風の三弓床弩）】石垣砲台＋回転式の連装大弓架・巻き上げ轆轤（ろくろ）
    c.addBox(2.88, 0.28, 2.88, 0, 0, 0, m.stoneDark);
    c.addBox(2.36, 1.34, 2.36, 0, 0.28, 0, era === 5 ? m.stoneDark : m.stone);
    c.addBox(2.6, 0.22, 2.6, 0, 1.62, 0, ePillar);
    for (const px of [-1.05, 1.05]) {
      for (const pz of [-1.05, 1.05]) {
        c.addBox(0.44, 0.36, 0.44, px, 1.84, pz, era === 4 ? m.vermilion : m.armorDark);
      }
    }
    c.addBox(1.3, 0.22, 1.3, 0, 1.84, 0, m.darkWood);

    const turret = new THREE.Group();
    turret.position.set(0, 2.1, 0);
    const tc = new VoxelBoxCollector();
    const frameMat = era === 4 ? m.vermilion : m.armorDark;
    const fittingsMat = era >= 4 ? m.gold : m.bronzeBright;
    // 旋回支柱と床弩の長大木枠・後部巻き上げドラム
    tc.addBox(0.48, 0.36, 0.48, 0, 0, 0, frameMat);
    tc.addBox(0.32, 0.22, 1.62, 0, 0.34, 0.1, m.darkWood);
    tc.addBox(0.56, 0.26, 0.24, 0, 0.34, -0.58, fittingsMat); // 巻き上げ轆轤
    // 前後に重なる東洋式二連合成弓（三弓床弩モチーフ）
    tc.addBox(2.12, 0.14, 0.18, 0, 0.38, 0.56, frameMat);
    tc.addBox(1.72, 0.12, 0.16, 0, 0.4, 0.28, m.timber);
    tc.addBox(0.18, 0.28, 0.18, -0.98, 0.32, 0.56, fittingsMat);
    tc.addBox(0.18, 0.28, 0.18, 0.98, 0.32, 0.56, fittingsMat);
    tc.addBox(1.88, 0.04, 0.04, 0, 0.45, -0.05, m.plaster); // 弦
    // 鉄槍のような大型弩箭
    tc.addBox(0.09, 0.09, 1.52, 0, 0.52, 0.25, m.darkWood);
    tc.addBox(0.2, 0.08, 0.32, 0, 0.52, 1.02, fittingsMat);
    tc.buildInto(turret);
    group.add(turret);
    group.userData.ballistaTurret = turret;
  }
  // =========================================================================
  // 11. WALL / GATES / ROAD / BRIDGE
  // =========================================================================
  else if (type === 'road') {
    c.addBox(era === 0 ? 0.8 : 0.96, era === 0 ? 0.04 : 0.08, era === 0 ? 0.8 : 0.96, 0, 0, 0, era === 0 ? m.dirt : era >= 4 ? m.stoneDark : m.gravel, false, true);
  } else if (type === 'bridge') {
    if (era === 0) {
      // 丸太3本を並べた丸太渡し
      c.addBox(0.26, 0.12, 0.96, -0.3, 0.06, 0, m.darkWood, false, true);
      c.addBox(0.26, 0.12, 0.96, 0, 0.06, 0, m.timber, false, true);
      c.addBox(0.26, 0.12, 0.96, 0.3, 0.06, 0, m.darkWood, false, true);
    } else {
      c.addBox(0.96, 0.12, 0.96, 0, 0.08, 0, era === 4 ? m.vermilion : m.timber, false, true);
      c.addBox(0.96, 0.24, 0.1, 0, 0.12, -0.44, ePillar, false, true);
      c.addBox(0.96, 0.24, 0.1, 0, 0.12, 0.44, ePillar, false, true);
    }
  } else if (type === 'wall') {
    const hasN = (wallMask & 1) !== 0;
    const hasNE = (wallMask & 2) !== 0;
    const hasE = (wallMask & 4) !== 0;
    const hasSE = (wallMask & 8) !== 0;
    const hasS = (wallMask & 16) !== 0;
    const hasSW = (wallMask & 32) !== 0;
    const hasW = (wallMask & 64) !== 0;
    const hasNW = (wallMask & 128) !== 0;

    if (era <= 1) {
      // 【原始・石器】尖り丸太柵（木柵）：石垣壁ではなく丸太杭の集合体
      c.addBox(0.56, 0.18, 0.56, 0, 0, 0, m.dirt);
      c.addBox(0.24, 1.18, 0.24, -0.13, 0.14, -0.13, m.darkWood);
      c.addBox(0.24, 1.08, 0.24, 0.13, 0.14, 0.13, m.timber);
      c.addBox(0.22, 1.14, 0.22, 0.13, 0.14, -0.13, m.darkWood);
      c.addBox(0.22, 1.04, 0.22, -0.13, 0.14, 0.13, m.timber);
      if (hasN) c.addBox(0.42, 1.08, 0.36, 0, 0.14, -0.32, m.darkWood);
      if (hasS) c.addBox(0.42, 1.08, 0.36, 0, 0.14, 0.32, m.darkWood);
      if (hasE) c.addBox(0.36, 1.08, 0.42, 0.32, 0.14, 0, m.darkWood);
      if (hasW) c.addBox(0.36, 1.08, 0.42, -0.32, 0.14, 0, m.darkWood);
    } else {
      // 【青銅器＝版築土塁 / 鉄器・古代＝石塁と白漆喰狭間塀 / 中世＝戦国石垣と黒漆瓦塀】
      const wBase = era === 2 ? m.dirt : m.stoneDark;
      const wBody = era === 2 ? m.dirt : era === 3 ? m.stone : m.plaster;
      const wCap = era === 2 ? m.timber : era === 4 ? m.vermilion : era === 5 ? m.roofTile : m.stoneDark;
      const wallBodyH = era === 2 ? 0.96 : era >= 4 ? 1.24 : 1.1;

      c.addBox(0.7, 0.42, 0.7, 0, 0, 0, wBase);
      c.addBox(0.6, wallBodyH, 0.6, 0, 0.42, 0, wBody);
      c.addBox(0.68, 0.16, 0.68, 0, 0.42 + wallBodyH, 0, wCap);

      if (hasN) {
        c.addBox(0.7, 0.42, 0.44, 0, 0, -0.28, wBase);
        c.addBox(0.6, wallBodyH, 0.44, 0, 0.42, -0.28, wBody);
        c.addBox(0.68, 0.16, 0.44, 0, 0.42 + wallBodyH, -0.28, wCap);
      }
      if (hasS) {
        c.addBox(0.7, 0.42, 0.44, 0, 0, 0.28, wBase);
        c.addBox(0.6, wallBodyH, 0.44, 0, 0.42, 0.28, wBody);
        c.addBox(0.68, 0.16, 0.44, 0, 0.42 + wallBodyH, 0.28, wCap);
      }
      if (hasE) {
        c.addBox(0.44, 0.42, 0.7, 0.28, 0, 0, wBase);
        c.addBox(0.44, wallBodyH, 0.6, 0.28, 0.42, 0, wBody);
        c.addBox(0.44, 0.16, 0.68, 0.28, 0.42 + wallBodyH, 0, wCap);
      }
      if (hasW) {
        c.addBox(0.44, 0.42, 0.7, -0.28, 0, 0, wBase);
        c.addBox(0.44, wallBodyH, 0.6, -0.28, 0.42, 0, wBody);
        c.addBox(0.44, 0.16, 0.68, -0.28, 0.42 + wallBodyH, 0, wCap);
      }
      const totalH = 0.54 + wallBodyH;
      if (hasNE || (hasN && hasE)) c.addBox(0.36, totalH, 0.36, 0.32, 0, -0.32, wBody);
      if (hasSE || (hasS && hasE)) c.addBox(0.36, totalH, 0.36, 0.32, 0, 0.32, wBody);
      if (hasSW || (hasS && hasW)) c.addBox(0.36, totalH, 0.36, -0.32, 0, 0.32, wBody);
      if (hasNW || (hasN && hasW)) c.addBox(0.36, totalH, 0.36, -0.32, 0, -0.32, wBody);
    }
  } else if (type === 'gate_small') {
    const postMat = era <= 2 ? m.darkWood : ePad;
    c.addBox(0.26, 1.65, 0.94, -0.37, 0, 0, postMat);
    c.addBox(0.26, 1.65, 0.94, 0.37, 0, 0, postMat);
    c.addBox(0.98, 0.34, 0.98, 0, 1.65, 0, era <= 2 ? m.timber : m.stone);
    c.addBox(1.14, 0.16, 1.14, 0, 1.99, 0, era <= 2 ? m.straw : eRoof);
    const doorPivot = new THREE.Group();
    doorPivot.position.set(-0.24, 0, 0);
    const doorMesh = new THREE.Mesh(new THREE.BoxGeometry(0.48, 1.38, 0.12), era >= 4 ? m.armorDark : m.darkWood);
    doorMesh.position.set(0.24, 0.69, 0);
    doorMesh.castShadow = true;
    doorMesh.receiveShadow = true;
    doorPivot.add(doorMesh);
    group.add(doorPivot);
    group.userData.gateLeftPivot = doorPivot;
  } else if (type === 'gate_large') {
    c.addBox(0.42, 2.05, 0.98, -0.79, 0, 0, era === 4 ? m.vermilion : m.stoneDark);
    c.addBox(0.42, 2.05, 0.98, 0.79, 0, 0, era === 4 ? m.vermilion : m.stoneDark);
    c.addBox(2.0, 0.48, 1.0, 0, 2.05, 0, m.stone);
    c.addBox(1.86, 0.58, 0.88, 0, 2.53, 0, era === 5 ? m.armorDark : m.plaster);
    c.addBox(0.14, 0.58, 0.9, -0.55, 2.53, 0, ePillar);
    c.addBox(0.14, 0.58, 0.9, 0.55, 2.53, 0, ePillar);
    addCurvedRoof(c, 2.34, 1.42, 3.1, 2, eRoof, eTrim, eAccent, 0, 0, 0, true);

    const leftPivot = new THREE.Group();
    leftPivot.position.set(-0.58, 0, 0);
    const leftLeaf = new THREE.Mesh(new THREE.BoxGeometry(0.58, 1.82, 0.14), era === 4 ? m.vermilion : m.armorDark);
    leftLeaf.position.set(0.29, 0.91, 0);
    leftLeaf.castShadow = true;
    leftLeaf.receiveShadow = true;
    const leftBar = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.1, 0.18), m.gold);
    leftBar.position.set(0.29, 0.92, 0);
    leftPivot.add(leftLeaf, leftBar);

    const rightPivot = new THREE.Group();
    rightPivot.position.set(0.58, 0, 0);
    const rightLeaf = new THREE.Mesh(new THREE.BoxGeometry(0.58, 1.82, 0.14), era === 4 ? m.vermilion : m.armorDark);
    rightLeaf.position.set(-0.29, 0.91, 0);
    rightLeaf.castShadow = true;
    rightLeaf.receiveShadow = true;
    const rightBar = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.1, 0.18), m.gold);
    rightBar.position.set(-0.29, 0.92, 0);
    rightPivot.add(rightLeaf, rightBar);

    group.add(leftPivot, rightPivot);
    group.userData.gateLeftPivot = leftPivot;
    group.userData.gateRightPivot = rightPivot;
  }

  // 古代・中世のみ四隅の擬宝珠・金灯籠柱を添える（原始・石器に不自然な角柱を出さない）
  if (era >= 4 && type !== 'wall' && type !== 'road' && type !== 'bridge' && type !== 'gate_small') {
    const isBig = type === 'capital' || type === 'barracks' || type === 'market';
    const r = type === 'capital' ? 2.15 : type === 'market' ? 3.1 : isBig ? 2.1 : 1.25;
    const hBase = type === 'capital' && era === 5 ? 0.64 : 0.18;
    const trimMat = era === 4 ? m.vermilion : m.armorDark;
    const ch = isBig ? 0.72 : 0.48;
    for (const [cx, cz] of [
      [-r, -r],
      [r, -r],
      [-r, r],
      [r, r],
    ]) {
      c.addBox(0.14, ch, 0.14, cx, hBase, cz, trimMat, true, false);
      c.addBox(0.2, 0.14, 0.2, cx, hBase + ch, cz, era === 5 ? m.gold : m.lanternGlow, false, false);
    }
  }

  c.buildInto(group);
  return soldierSpots ? { group, soldierSpots } : { group };
}

/** 仕様書18：漁港の小舟モデル */
export function createFishingBoatMesh(m: SharedVoxelMaterials): THREE.Group {
  const g = new THREE.Group();
  const c = new VoxelBoxCollector();
  c.addBox(0.54, 0.14, 1.24, 0, 0.0, 0, m.darkWood, true, true);
  c.addBox(0.68, 0.16, 1.02, 0, 0.12, 0, m.timber, true, true);
  c.addBox(0.46, 0.16, 0.24, 0, 0.14, 0.62, m.timber, true, true);
  c.addBox(0.12, 0.12, 0.34, 0, 0.22, -0.58, m.vermilion, true, true);
  c.addBox(0.08, 0.85, 0.08, 0, 0.2, 0.06, m.darkWood, true, true);
  c.addBox(0.56, 0.56, 0.06, 0, 0.42, 0.12, m.plaster, true, true);
  c.addBox(0.32, 0.18, 0.32, 0, 0.24, -0.26, m.straw, true, true);
  c.buildInto(g);
  return g;
}

/** 建設中の足場モデル（時代適応：原始・石器は丸太杭と盛り土、青銅器以降は竹木組足場） */
export function buildScaffolding(
  size: number,
  m: SharedVoxelMaterials,
  sizeZOverride?: number,
  era: EraIndex = 2
): THREE.Group {
  const sx = size;
  const sz = sizeZOverride ?? size;
  const g = new THREE.Group();
  const c = new VoxelBoxCollector();
  const hx = sx * 0.5 - 0.18;
  const hz = sz * 0.5 - 0.18;
  const maxS = Math.max(sx, sz);

  c.addBox(Math.max(0.4, sx - 0.12), 0.1, Math.max(0.4, sz - 0.12), 0, 0, 0, m.dirt, false, true);

  if (era <= 1) {
    // 原始・石器：整然とした四角竹足場ではなく、盛り土と斜めに組んだ粗丸太・茅束
    c.addBox(sx * 0.54, 0.26, sz * 0.54, 0, 0.1, 0, era === 0 ? m.dirt : m.stone, true, true);
    c.addBox(sx * 0.34, 0.24, sz * 0.34, 0.06, 0.36, -0.04, m.straw, true, true);
    for (const [px, pz] of [[-hx * 0.72, -hz * 0.72], [hx * 0.72, -hz * 0.72], [0, hz * 0.72]]) {
      c.addBox(0.12, 0.92, 0.12, px, 0.1, pz, m.darkWood);
    }
  } else {
    const h = maxS >= 5 ? 2.1 : maxS >= 3 ? 1.45 : 1.1;
    const pts = [
      [-hx, -hz],
      [hx, -hz],
      [hx, hz],
      [-hx, hz],
    ];
    if (sx >= 2) pts.push([0, -hz], [0, hz]);
    if (sz >= 2) pts.push([-hx, 0], [hx, 0]);
    for (const [px, pz] of pts) {
      c.addBox(0.1, h, 0.1, px, 0.1, pz, m.bamboo);
    }
    for (const ly of [0.55, h * 0.82]) {
      c.addBox(Math.max(0.4, sx - 0.24), 0.08, 0.14, 0, ly, -hz, m.timber);
      c.addBox(Math.max(0.4, sx - 0.24), 0.08, 0.14, 0, ly, hz, m.timber);
      c.addBox(0.14, 0.08, Math.max(0.4, sz - 0.24), -hx, ly, 0, m.timber);
      c.addBox(0.14, 0.08, Math.max(0.4, sz - 0.24), hx, ly, 0, m.timber);
    }
    c.addBox(sx * 0.45, 0.35, sz * 0.45, 0, 0.1, 0, m.stone, true, true);
    c.addBox(sx * 0.32, 0.28, sz * 0.32, -0.1, 0.45, 0.08, m.timber, true, true);
  }

  c.buildInto(g);
  return g;
}

/** 城門の開閉状態をアニメーション（フレーム呼び出し可） */
export function updateGateDoorVisual(group: THREE.Group, isOpen: boolean, dt: number): void {
  const left = group.userData.gateLeftPivot as THREE.Group | undefined;
  const right = group.userData.gateRightPivot as THREE.Group | undefined;
  const lerpK = Math.min(1, dt * 8);
  if (left) {
    const targetRot = isOpen ? Math.PI * 0.46 : 0;
    left.rotation.y += (targetRot - left.rotation.y) * lerpK;
  }
  if (right) {
    const targetRot = isOpen ? -Math.PI * 0.46 : 0;
    right.rotation.y += (targetRot - right.rotation.y) * lerpK;
  }
}

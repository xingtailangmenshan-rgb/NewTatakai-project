import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { getBarracksCourtyardLocalSpots, MARKET_STALL_OFFSETS_X } from './buildingFootprints';
import type { BuildingType } from './config';

/**
 * 和風・中華風を足して2で割ったドット調立体（ボクセル・ブロック組み合わせ）の建築物・人物モデル群
 * - 仕様書8最適化：建物ごとの静的ボクセルをマテリアル別に結合（mergeGeometries）し、国旗/屋根アクセントマテリアルも共有キャッシュ化
 */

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

/** 和中華風の反り瓦屋根をブロックの積層で組む */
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
  oz = 0
): number {
  let y = baseY;
  for (let i = 0; i < tiers; i++) {
    const shrink = i * 0.48;
    const w = Math.max(0.45, width - shrink);
    const d = Math.max(0.45, depth - shrink);
    const th = i === 0 ? 0.16 : 0.22;
    collector.addBox(w, th, d, 0, y, 0, i === 0 ? trimMat : roofMat, true, true, ox, oy, oz);
    if (i === 0) {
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
    collector.addBox(0.18, 0.26, 0.18, ridgeW / 2, y + 0.08, 0, accentMat, true, true, ox, oy, oz);
    collector.addBox(0.18, 0.26, 0.18, -ridgeW / 2, y + 0.08, 0, accentMat, true, true, ox, oy, oz);
  }
  return y + 0.16;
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

/** 国旗バナー */
function addNationBanner(
  collector: VoxelBoxCollector,
  x: number,
  y: number,
  z: number,
  bannerHex: number,
  m: SharedVoxelMaterials
): void {
  collector.addBox(0.09, 2.2, 0.09, x, y, z, m.darkWood, true, true);
  collector.addBox(0.14, 0.14, 0.14, x, y + 2.2, z, m.gold, true, true);
  const flagMat = m.getBannerMaterial(bannerHex);
  collector.addBox(0.62, 0.85, 0.07, x + 0.34, y + 1.25, z, flagMat, true, true);
  collector.addBox(0.68, 0.06, 0.09, x + 0.34, y + 2.08, z, m.gold, true, true);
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
  const c = new VoxelBoxCollector();
  const accentMat = m.getRoofAccentMaterial(roofAccentHex);
  let soldierSpots: Array<{ x: number; y: number; z: number }> | undefined;

  if (type === 'capital') {
    c.addBox(4.9, 0.24, 4.9, 0, 0, 0, m.stone);
    c.addBox(4.4, 0.08, 4.4, 0, 0.24, 0, m.gravel);

    const wallH = 0.42;
    c.addBox(4.6, wallH, 0.2, 0, 0.24, -2.2, m.plaster);
    c.addBox(4.6, 0.1, 0.28, 0, 0.24 + wallH, -2.2, m.roofTile);
    c.addBox(0.2, wallH, 4.6, -2.2, 0.24, 0, m.plaster);
    c.addBox(0.28, 0.1, 4.6, -2.2, 0.24 + wallH, 0, m.roofTile);
    c.addBox(0.2, wallH, 4.6, 2.2, 0.24, 0, m.plaster);
    c.addBox(0.28, 0.1, 4.6, 2.2, 0.24 + wallH, 0, m.roofTile);
    c.addBox(1.5, wallH, 0.2, -1.55, 0.24, 2.2, m.plaster);
    c.addBox(1.56, 0.1, 0.28, -1.55, 0.24 + wallH, 2.2, m.roofTile);
    c.addBox(1.5, wallH, 0.2, 1.55, 0.24, 2.2, m.plaster);
    c.addBox(1.56, 0.1, 0.28, 1.55, 0.24 + wallH, 2.2, m.roofTile);
    c.addBox(0.18, 1.15, 0.18, -0.72, 0.24, 2.2, m.vermilion);
    c.addBox(0.18, 1.15, 0.18, 0.72, 0.24, 2.2, m.vermilion);
    c.addBox(1.95, 0.16, 0.28, 0, 1.24, 2.2, m.vermilion);
    c.addBox(2.15, 0.14, 0.42, 0, 1.4, 2.2, m.roofTile);

    // 宮廷内の道（荷下ろし・積込は宮廷内の道で行う／外にはみ出す道は削除）
    c.addBox(1.0, 0.04, 2.1, 0, 0.32, 1.35, m.stoneDark, false, true);

    c.addBox(2.9, 0.38, 2.5, 0, 0.32, -0.25, m.stoneDark);

    // 本殿（offset z = -0.25）
    const pz = -0.25;
    c.addBox(2.4, 1.05, 1.95, 0, 0.7, 0, m.plaster, true, true, 0, 0, pz);
    for (const px of [-1.22, -0.45, 0.45, 1.22]) {
      c.addBox(0.16, 1.05, 0.16, px, 0.7, 0.96, m.vermilion, true, true, 0, 0, pz);
      c.addBox(0.16, 1.05, 0.16, px, 0.7, -0.96, m.vermilion, true, true, 0, 0, pz);
    }
    c.addBox(0.65, 0.72, 0.1, 0, 0.7, 0.98, m.darkWood, true, true, 0, 0, pz);
    addCurvedRoof(c, 3.6, 3.1, 1.72, 3, m.roofTile, m.roofTrim, accentMat, 0, 0, pz);

    c.addBox(1.6, 0.85, 1.35, 0, 2.2, 0, m.plaster, true, true, 0, 0, pz);
    for (const px of [-0.82, 0.82]) {
      for (const qz of [-0.68, 0.68]) {
        c.addBox(0.14, 0.85, 0.14, px, 2.2, qz, m.vermilion, true, true, 0, 0, pz);
      }
    }
    c.addBox(0.55, 0.35, 0.08, 0, 2.45, 0.68, m.lanternGlow, false, false, 0, 0, pz);
    const topY = addCurvedRoof(c, 2.75, 2.4, 3.0, 3, m.roofTile, m.roofTrim, accentMat, 0, 0, pz);
    c.addBox(0.24, 0.28, 0.24, 0, topY, 0, m.gold, true, true, 0, 0, pz);
    c.addBox(0.12, 0.34, 0.12, 0, topY + 0.26, 0, m.gold, true, true, 0, 0, pz);

    addMiniPine(c, -1.65, 0.32, 1.45, m);
    addMiniPine(c, 1.65, 0.32, -1.55, m);
    addStoneLantern(c, -0.82, 0.32, 1.45, m);
    addStoneLantern(c, 0.82, 0.32, 1.45, m);
    addNationBanner(c, -1.8, 0.32, -1.45, bannerHex, m);
  } else if (type === 'office') {
    // 4×4 役所（地方庁舎）
    c.addBox(3.9, 0.2, 3.9, 0, 0, 0, m.stone);
    c.addBox(3.5, 0.06, 3.5, 0, 0.2, 0, m.gravel);

    // 周囲塀と正門
    const wh = 0.42;
    c.addBox(3.7, wh, 0.18, 0, 0.2, -1.78, m.plaster);
    c.addBox(3.76, 0.09, 0.24, 0, 0.2 + wh, -1.78, m.roofTile);
    c.addBox(0.18, wh, 3.7, -1.78, 0.2, 0, m.plaster);
    c.addBox(0.24, 0.09, 3.76, -1.78, 0.2 + wh, 0, m.roofTile);
    c.addBox(0.18, wh, 3.7, 1.78, 0.2, 0, m.plaster);
    c.addBox(0.24, 0.09, 3.76, 1.78, 0.2 + wh, 0, m.roofTile);
    c.addBox(1.15, wh, 0.18, -1.25, 0.2, 1.78, m.plaster);
    c.addBox(1.2, 0.09, 0.24, -1.25, 0.2 + wh, 1.78, m.roofTile);
    c.addBox(1.15, wh, 0.18, 1.25, 0.2, 1.78, m.plaster);
    c.addBox(1.2, 0.09, 0.24, 1.25, 0.2 + wh, 1.78, m.roofTile);
    // 朱塗りの門柱と冠木
    c.addBox(0.18, 1.0, 0.18, -0.66, 0.2, 1.78, m.vermilion);
    c.addBox(0.18, 1.0, 0.18, 0.66, 0.2, 1.78, m.vermilion);
    c.addBox(1.75, 0.12, 0.24, 0, 1.12, 1.78, m.vermilion);
    c.addBox(1.9, 0.12, 0.34, 0, 1.24, 1.78, m.roofTile);

    // 庁舎本体
    const oz = -0.58;
    c.addBox(2.85, 0.22, 1.85, 0, 0.26, oz, m.stoneDark);
    c.addBox(2.6, 0.96, 1.55, 0, 0.48, oz, m.plaster);
    for (const px of [-1.3, -0.45, 0.45, 1.3]) {
      c.addBox(0.14, 0.96, 0.14, px, 0.48, 0.78, m.vermilion, true, true, 0, 0, oz);
    }
    c.addBox(0.68, 0.66, 0.1, 0, 0.48, 0.8, m.darkWood, true, true, 0, 0, oz);
    c.addBox(0.42, 0.3, 0.08, -0.88, 0.82, 0.8, m.lanternGlow, false, false, 0, 0, oz);
    c.addBox(0.42, 0.3, 0.08, 0.88, 0.82, 0.8, m.lanternGlow, false, false, 0, 0, oz);
    const roofTop = addCurvedRoof(c, 3.25, 2.25, 1.42, 3, m.roofTile, m.roofTrim, accentMat, 0, 0, oz);
    c.addBox(0.22, 0.2, 0.22, 0, roofTop, 0, m.gold, true, true, 0, 0, oz);

    // 石畳の参道と灯籠・国旗
    c.addBox(0.95, 0.04, 1.55, 0, 0.26, 1.05, m.stoneDark, false, true);
    addStoneLantern(c, -0.95, 0.26, 1.0, m);
    addStoneLantern(c, 0.95, 0.26, 1.0, m);
    addNationBanner(c, -1.42, 0.26, 1.15, bannerHex, m);
  } else if (type === 'market') {
    // 7×7 市場（屋台5・荷積場・広場）
    c.addBox(6.9, 0.16, 6.9, 0, 0, 0, m.stone, false, true);
    c.addBox(6.45, 0.06, 6.45, 0, 0.16, 0, m.gravel, false, true);

    // 周囲の低い白壁と正門
    const wh = 0.38;
    c.addBox(6.7, wh, 0.2, 0, 0.16, -3.32, m.plaster);
    c.addBox(6.78, 0.09, 0.26, 0, 0.16 + wh, -3.32, m.roofTile);
    c.addBox(0.2, wh, 6.7, -3.32, 0.16, 0, m.plaster);
    c.addBox(0.26, 0.09, 6.78, -3.32, 0.16 + wh, 0, m.roofTile);
    c.addBox(0.2, wh, 6.7, 3.32, 0.16, 0, m.plaster);
    c.addBox(0.26, 0.09, 6.78, 3.32, 0.16 + wh, 0, m.roofTile);
    c.addBox(2.45, wh, 0.2, -2.15, 0.16, 3.32, m.plaster);
    c.addBox(2.5, 0.09, 0.26, -2.15, 0.16 + wh, 3.32, m.roofTile);
    c.addBox(2.45, wh, 0.2, 2.15, 0.16, 3.32, m.plaster);
    c.addBox(2.5, 0.09, 0.26, 2.15, 0.16 + wh, 3.32, m.roofTile);
    // 正門の鳥居風看板ゲート
    c.addBox(0.2, 1.25, 0.2, -0.92, 0.16, 3.32, m.vermilion);
    c.addBox(0.2, 1.25, 0.2, 0.92, 0.16, 3.32, m.vermilion);
    c.addBox(2.35, 0.18, 0.3, 0, 1.32, 3.32, m.darkWood);
    c.addBox(2.55, 0.12, 0.42, 0, 1.5, 3.32, m.roofTile);
    c.addBox(0.95, 0.36, 0.1, 0, 1.0, 3.35, m.gold);
    // 門前提灯
    c.addBox(0.18, 0.28, 0.18, -0.92, 0.95, 3.1, m.lanternGlow, false, false);
    c.addBox(0.18, 0.28, 0.18, 0.92, 0.95, 3.1, m.lanternGlow, false, false);

    // 中央の石畳通路
    c.addBox(1.3, 0.04, 3.9, 0, 0.22, 1.2, m.stoneDark, false, true);
    c.addBox(5.6, 0.04, 0.78, 0, 0.22, -0.65, m.stoneDark, false, true);

    // 5つの屋台（背面の商売位置に商人が立つ）
    const awningMats = [m.vermilion, m.getBannerMaterial(0x3b6088), m.straw, m.riceCrop, m.getBannerMaterial(0x9b5a34)];
    MARKET_STALL_OFFSETS_X.forEach((sx, idx) => {
      const sz = -1.72;
      const aw = awningMats[idx % awningMats.length];
      // 木の柱4本
      c.addBox(0.08, 1.02, 0.08, -0.44, 0.22, -0.28, m.darkWood, true, true, sx, 0, sz);
      c.addBox(0.08, 1.02, 0.08, 0.44, 0.22, -0.28, m.darkWood, true, true, sx, 0, sz);
      c.addBox(0.08, 0.9, 0.08, -0.44, 0.22, 0.28, m.darkWood, true, true, sx, 0, sz);
      c.addBox(0.08, 0.9, 0.08, 0.44, 0.22, 0.28, m.darkWood, true, true, sx, 0, sz);
      // カウンター台
      c.addBox(0.92, 0.42, 0.46, 0, 0.22, 0.1, m.timber, true, true, sx, 0, sz);
      // 売られている食糧（米俵・籠）
      c.addBox(0.24, 0.16, 0.22, -0.22, 0.64, 0.1, m.straw, true, true, sx, 0, sz);
      c.addBox(0.2, 0.14, 0.2, 0.04, 0.64, 0.12, m.riceCrop, true, true, sx, 0, sz);
      c.addBox(0.22, 0.16, 0.2, 0.26, 0.64, 0.08, m.plaster, true, true, sx, 0, sz);
      // 軒先の布日除け（のれん）
      c.addBox(1.04, 0.12, 0.78, 0, 1.12, 0.04, aw, true, true, sx, 0, sz);
      c.addBox(1.02, 0.16, 0.05, 0, 0.98, 0.4, aw, true, true, sx, 0, sz);
      // 小さな提灯
      c.addBox(0.12, 0.16, 0.12, 0.42, 0.82, 0.34, m.lanternGlow, false, false, sx, 0, sz);
    });

    // 右前の荷積場（緑色の荷物位置に対応）
    c.addBox(1.65, 0.08, 1.35, 2.15, 0.22, 1.55, m.timber, false, true);
    c.addBox(0.36, 0.26, 0.44, 1.72, 0.3, 1.25, m.straw);
    c.addBox(0.36, 0.26, 0.44, 2.12, 0.3, 1.25, m.straw);
    c.addBox(0.34, 0.22, 0.36, 1.92, 0.56, 1.25, m.straw);
    c.addBox(0.38, 0.3, 0.38, 2.58, 0.3, 1.32, m.darkWood);

    // 左前の飾り木と灯籠・国旗
    addMiniPine(c, -2.25, 0.22, 1.75, m);
    addStoneLantern(c, -1.25, 0.22, 2.05, m);
    addNationBanner(c, -2.55, 0.22, 0.65, bannerHex, m);
  } else if (type === 'farm') {
    c.addBox(2.9, 0.14, 2.9, 0, 0, 0, m.dirt, false, true);
    c.addBox(1.5, 0.1, 1.2, -0.62, 0.14, 0.65, m.paddyWater, false, true);
    c.addBox(1.4, 0.18, 0.22, -0.62, 0.18, 0.3, m.riceCrop, false, true);
    c.addBox(1.4, 0.18, 0.22, -0.62, 0.18, 0.68, m.riceCrop, false, true);
    c.addBox(1.4, 0.18, 0.22, -0.62, 0.18, 1.04, m.riceCrop, false, true);

    c.addBox(1.5, 0.1, 1.2, -0.62, 0.14, -0.68, m.paddyWater, false, true);
    c.addBox(1.4, 0.18, 0.22, -0.62, 0.18, -0.35, m.riceCrop, false, true);
    c.addBox(1.4, 0.18, 0.22, -0.62, 0.18, -0.72, m.riceCrop, false, true);
    c.addBox(1.4, 0.18, 0.22, -0.62, 0.18, -1.06, m.riceCrop, false, true);

    // 納屋（offset 0.76, 0.14, -0.35）
    const sx = 0.76;
    const sy = 0.14;
    const sz = -0.35;
    c.addBox(1.1, 0.72, 1.25, 0, 0, 0, m.plaster, true, true, sx, sy, sz);
    c.addBox(0.1, 0.72, 0.1, -0.54, 0, 0.62, m.darkWood, true, true, sx, sy, sz);
    c.addBox(0.1, 0.72, 0.1, 0.54, 0, 0.62, m.darkWood, true, true, sx, sy, sz);
    c.addBox(0.1, 0.72, 0.1, -0.54, 0, -0.62, m.darkWood, true, true, sx, sy, sz);
    c.addBox(0.1, 0.72, 0.1, 0.54, 0, -0.62, m.darkWood, true, true, sx, sy, sz);
    c.addBox(0.38, 0.48, 0.08, 0, 0, 0.64, m.darkWood, true, true, sx, sy, sz);
    addCurvedRoof(c, 1.5, 1.65, 0.7, 2, m.straw, m.darkWood, undefined, sx, sy, sz);

    c.addBox(0.24, 0.22, 0.42, 0.56, 0.14, 0.78, m.straw);
    c.addBox(0.24, 0.22, 0.42, 0.86, 0.14, 0.78, m.straw);
    c.addBox(0.24, 0.22, 0.42, 0.71, 0.36, 0.78, m.straw);
  } else if (type === 'lumber') {
    c.addBox(2.9, 0.12, 2.9, 0, 0, 0, m.dirt, false, true);
    const cx = -0.55;
    const cy = 0.12;
    const cz = -0.55;
    c.addBox(1.4, 0.8, 1.25, 0, 0, 0, m.timber, true, true, cx, cy, cz);
    c.addBox(0.12, 0.8, 0.12, -0.68, 0, 0.6, m.darkWood, true, true, cx, cy, cz);
    c.addBox(0.12, 0.8, 0.12, 0.68, 0, 0.6, m.darkWood, true, true, cx, cy, cz);
    addCurvedRoof(c, 1.85, 1.65, 0.78, 2, m.roofTile, m.darkWood, undefined, cx, cy, cz);

    for (let i = 0; i < 3; i++) {
      c.addBox(1.35, 0.24, 0.24, 0.58, 0.12, 0.26 + i * 0.24, m.timber);
    }
    for (let i = 0; i < 2; i++) {
      c.addBox(1.35, 0.24, 0.24, 0.58, 0.36, 0.38 + i * 0.24, m.darkWood);
    }
    c.addBox(0.36, 0.28, 0.36, -0.82, 0.12, 0.72, m.darkWood);
    c.addBox(0.26, 0.2, 0.26, -0.25, 0.12, 0.85, m.timber);
    c.addBox(0.1, 0.75, 0.1, 1.15, 0.12, -1.15, m.bamboo);
    c.addBox(0.1, 0.75, 0.1, 1.15, 0.12, -0.25, m.bamboo);
    c.addBox(0.08, 0.08, 1.0, 1.15, 0.55, -0.7, m.bamboo);
  } else if (type === 'quarry') {
    c.addBox(2.9, 0.16, 2.9, 0, 0, 0, m.stoneDark, false, true);
    c.addBox(1.3, 0.7, 1.2, -0.72, 0.16, -0.72, m.stone);
    c.addBox(1.0, 0.45, 0.9, -0.86, 0.86, -0.86, m.stone);
    c.addBox(0.55, 0.42, 0.55, 0.55, 0.16, 0.68, m.stone);
    c.addBox(0.48, 0.36, 0.48, -0.42, 0.16, 0.78, m.gravel);
    c.addBox(0.42, 0.32, 0.42, 0.55, 0.58, 0.68, m.stoneDark);
    c.addBox(0.14, 1.75, 0.14, 0.25, 0.16, -0.35, m.darkWood);
    c.addBox(1.25, 0.14, 0.14, -0.2, 1.78, -0.35, m.darkWood);
    c.addBox(0.05, 0.7, 0.05, -0.68, 1.08, -0.35, m.straw, false, true);

    const hx = 0.85;
    const hy = 0.16;
    const hz = -0.75;
    c.addBox(0.95, 0.65, 1.0, 0, 0, 0, m.plaster, true, true, hx, hy, hz);
    addCurvedRoof(c, 1.35, 1.4, 0.63, 2, m.roofTile, m.roofTrim, undefined, hx, hy, hz);
  } else if (type === 'barracks') {
    c.addBox(4.9, 0.18, 4.9, 0, 0, 0, m.stoneDark, false, true);
    c.addBox(4.4, 0.06, 2.45, 0, 0.18, 1.0, m.dirt, false, true);
    c.addBox(4.7, 0.55, 0.2, 0, 0.18, -2.25, m.plaster);
    c.addBox(4.76, 0.12, 0.28, 0, 0.73, -2.25, m.roofTile);
    c.addBox(0.2, 0.55, 4.7, -2.25, 0.18, 0, m.plaster);
    c.addBox(0.28, 0.12, 4.76, -2.25, 0.73, 0, m.roofTile);
    c.addBox(0.2, 0.55, 4.7, 2.25, 0.18, 0, m.plaster);
    c.addBox(0.28, 0.12, 4.76, 2.25, 0.73, 0, m.roofTile);
    c.addBox(0.24, 1.05, 0.24, -0.9, 0.18, 2.25, m.vermilion);
    c.addBox(0.24, 1.05, 0.24, 0.9, 0.18, 2.25, m.vermilion);
    c.addBox(1.35, 0.45, 0.18, -1.65, 0.18, 2.25, m.plaster);
    c.addBox(1.35, 0.45, 0.18, 1.65, 0.18, 2.25, m.plaster);

    const hy = 0.18;
    const hz = -1.15;
    c.addBox(3.6, 1.05, 1.6, 0, 0, 0, m.plaster, true, true, 0, hy, hz);
    for (const px of [-1.8, -0.9, 0, 0.9, 1.8]) {
      c.addBox(0.15, 1.05, 0.15, px, 0, 0.8, m.vermilion, true, true, 0, hy, hz);
    }
    c.addBox(0.8, 0.72, 0.08, 0, 0, 0.82, m.darkWood, true, true, 0, hy, hz);
    addCurvedRoof(c, 4.35, 2.35, 1.02, 3, m.roofTile, m.roofTrim, accentMat, 0, hy, hz);

    c.addBox(0.28, 0.85, 0.28, 1.7, 0.24, 0.45, m.darkWood);
    c.addBox(0.36, 0.36, 0.14, 1.7, 0.58, 0.55, m.straw);
    c.addBox(0.85, 0.58, 0.16, -1.55, 0.24, 0.32, m.darkWood);
    addNationBanner(c, -1.85, 0.18, -1.85, bannerHex, m);

    soldierSpots = getBarracksCourtyardLocalSpots();
  } else if (type === 'house') {
    c.addBox(1.88, 0.16, 1.88, 0, 0, 0, m.stone, false, true);
    c.addBox(1.38, 0.78, 1.25, 0, 0.16, -0.08, m.plaster);
    c.addBox(0.12, 0.78, 0.12, -0.68, 0.16, 0.54, m.darkWood);
    c.addBox(0.12, 0.78, 0.12, 0.68, 0.16, 0.54, m.darkWood);
    c.addBox(0.12, 0.78, 0.12, -0.68, 0.16, -0.68, m.darkWood);
    c.addBox(0.12, 0.78, 0.12, 0.68, 0.16, -0.68, m.darkWood);
    c.addBox(0.44, 0.55, 0.08, -0.22, 0.16, 0.56, m.vermilion);
    c.addBox(0.34, 0.28, 0.08, 0.32, 0.42, 0.56, m.lanternGlow, false, false);
    addCurvedRoof(c, 1.98, 1.82, 0.92, 2, m.roofTile, m.roofTrim);
    c.addBox(0.09, 0.7, 0.09, 0.78, 0.16, 0.74, m.bamboo);
  } else if (type === 'warehouse') {
    c.addBox(2.86, 0.28, 2.86, 0, 0, 0, m.stone, false, true);
    c.addBox(2.1, 1.32, 1.95, 0, 0.28, -0.1, m.plaster);
    c.addBox(2.16, 0.45, 2.02, 0, 0.28, -0.1, m.stoneDark);
    c.addBox(0.78, 0.85, 0.12, 0, 0.28, 0.9, m.armorDark);
    c.addBox(0.08, 0.85, 0.15, 0, 0.28, 0.9, m.gold);
    c.addBox(0.14, 1.32, 0.14, -1.04, 0.28, 0.86, m.darkWood);
    c.addBox(0.14, 1.32, 0.14, 1.04, 0.28, 0.86, m.darkWood);
    addCurvedRoof(c, 2.75, 2.6, 1.56, 3, m.roofTile, m.roofTrim, accentMat);
    c.addBox(0.34, 0.26, 0.46, -0.95, 0.28, 1.12, m.straw);
    c.addBox(0.42, 0.28, 0.42, 0.95, 0.28, 1.12, m.timber);
  } else if (type === 'road') {
    c.addBox(0.96, 0.08, 0.96, 0, 0, 0, m.gravel, false, true);
  } else if (type === 'bridge') {
    c.addBox(0.96, 0.12, 0.96, 0, 0.08, 0, m.timber, false, true);
    c.addBox(0.96, 0.24, 0.1, 0, 0.12, -0.44, m.darkWood, false, true);
    c.addBox(0.96, 0.24, 0.1, 0, 0.12, 0.44, m.darkWood, false, true);
  } else if (type === 'wall') {
    // 1×1 城壁（ベース形状。隣接接続は terrainMesh / engine 側のオートタイルで連結描画）
    c.addBox(0.98, 0.38, 0.98, 0, 0, 0, m.stoneDark);
    c.addBox(0.9, 1.05, 0.9, 0, 0.38, 0, m.stone);
    c.addBox(0.96, 0.18, 0.96, 0, 1.43, 0, m.stoneDark);
    c.addBox(0.28, 0.22, 0.28, -0.32, 1.61, -0.32, m.stone);
    c.addBox(0.28, 0.22, 0.28, 0.32, 1.61, -0.32, m.stone);
    c.addBox(0.28, 0.22, 0.28, -0.32, 1.61, 0.32, m.stone);
    c.addBox(0.28, 0.22, 0.28, 0.32, 1.61, 0.32, m.stone);
  } else if (type === 'gate_small') {
    // 1×1 小城門（左右の石柱＋上部の梁＋開閉可能な門扉）
    c.addBox(0.26, 1.65, 0.94, -0.37, 0, 0, m.stoneDark);
    c.addBox(0.26, 1.65, 0.94, 0.37, 0, 0, m.stoneDark);
    c.addBox(0.98, 0.36, 0.98, 0, 1.65, 0, m.stone);
    c.addBox(1.12, 0.16, 1.12, 0, 2.01, 0, m.roofTile);
    c.addBox(0.56, 0.12, 0.12, 0, 2.17, 0, accentMat);
    // 開閉する門扉をグループに保持
    const doorPivot = new THREE.Group();
    doorPivot.position.set(-0.24, 0, 0);
    const doorMesh = new THREE.Mesh(new THREE.BoxGeometry(0.48, 1.38, 0.12), m.darkWood);
    doorMesh.position.set(0.24, 0.69, 0);
    doorMesh.castShadow = true;
    doorMesh.receiveShadow = true;
    doorPivot.add(doorMesh);
    group.add(doorPivot);
    group.userData.gateLeftPivot = doorPivot;
  } else if (type === 'gate_large') {
    // 2×1 大城門（両端の石塔＋渡り櫓屋根＋観音開き門扉）
    c.addBox(0.42, 2.05, 0.98, -0.79, 0, 0, m.stoneDark);
    c.addBox(0.42, 2.05, 0.98, 0.79, 0, 0, m.stoneDark);
    c.addBox(2.0, 0.48, 1.0, 0, 2.05, 0, m.stone);
    c.addBox(1.86, 0.56, 0.86, 0, 2.53, 0, m.plaster);
    c.addBox(0.14, 0.56, 0.9, -0.55, 2.53, 0, m.vermilion);
    c.addBox(0.14, 0.56, 0.9, 0.55, 2.53, 0, m.vermilion);
    addCurvedRoof(c, 2.28, 1.38, 3.09, 2, m.roofTile, m.roofTrim, accentMat);

    // 観音開き門扉
    const leftPivot = new THREE.Group();
    leftPivot.position.set(-0.58, 0, 0);
    const leftLeaf = new THREE.Mesh(new THREE.BoxGeometry(0.58, 1.82, 0.14), m.darkWood);
    leftLeaf.position.set(0.29, 0.91, 0);
    leftLeaf.castShadow = true;
    leftLeaf.receiveShadow = true;
    const leftBar = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.1, 0.18), m.gold);
    leftBar.position.set(0.29, 0.92, 0);
    leftPivot.add(leftLeaf, leftBar);

    const rightPivot = new THREE.Group();
    rightPivot.position.set(0.58, 0, 0);
    const rightLeaf = new THREE.Mesh(new THREE.BoxGeometry(0.58, 1.82, 0.14), m.darkWood);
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

  c.buildInto(group);
  return soldierSpots ? { group, soldierSpots } : { group };
}

/** 建設中の足場モデル（サイズ・長方形連動・結合最適化） */
export function buildScaffolding(size: number, m: SharedVoxelMaterials, sizeZOverride?: number): THREE.Group {
  const sx = size;
  const sz = sizeZOverride ?? size;
  const g = new THREE.Group();
  const c = new VoxelBoxCollector();
  const hx = sx * 0.5 - 0.16;
  const hz = sz * 0.5 - 0.16;
  const maxS = Math.max(sx, sz);
  const h = maxS >= 5 ? 2.1 : maxS >= 3 ? 1.45 : 1.1;

  c.addBox(Math.max(0.4, sx - 0.12), 0.1, Math.max(0.4, sz - 0.12), 0, 0, 0, m.dirt, false, true);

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

import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { getBarracksCourtyardLocalSpots, MARKET_STALL_OFFSETS_X } from './buildingFootprints';
import type { BuildingType, EraIndex } from './config';

/**
 * 和風・中華風を足して2で割ったドット調立体（ボクセル・ブロック組み合わせ）の建築物・人物モデル群
 * - 仕様書8最適化：建物ごとの静的ボクセルをマテリアル別に結合（mergeGeometries）し、国旗/屋根アクセントマテリアルも共有キャッシュ化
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
    darkWood: makeMat('#382315', { roughness: 0.76, variance: 20 }),
    timber: makeMat('#875628', { roughness: 0.8, variance: 26 }),
    roofTile: makeMat('#242f3c', { roughness: 0.5, metalness: 0.16, variance: 22 }),
    roofTrim: makeMat('#49586b', { roughness: 0.44, metalness: 0.22, variance: 18 }),
    gold: makeMat('#eab838', { roughness: 0.22, metalness: 0.9, variance: 16 }),
    straw: makeMat('#bd933c', { roughness: 0.92, variance: 28 }),
    paddyWater: makeMat('#2b6f6d', { roughness: 0.18, metalness: 0.16, variance: 18 }),
    riceCrop: makeMat('#5a8f28', { roughness: 0.86, variance: 28 }),
    dirt: makeMat('#6e4e2d', { roughness: 0.94, variance: 28 }),
    gravel: makeMat('#9c9586', { roughness: 0.9, variance: 26 }),
    bamboo: makeMat('#41752b', { roughness: 0.6, variance: 22 }),
    pineLeaf: makeMat('#1d4421', { roughness: 0.84, variance: 26 }),
    lanternGlow: makeMat('#ffd27d', {
      roughness: 0.36,
      variance: 8,
      emissive: 0xffa833,
      emissiveIntensity: 0.95,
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
  roofAccentHex = 0xd4a438,
  wallMask = 0,
  legacyHouse2x2 = false,
  era: EraIndex = 0
): { group: THREE.Group; soldierSpots?: Array<{ x: number; y: number; z: number }> } {
  const group = new THREE.Group();
  const c = new VoxelBoxCollector();
  const accentMat = m.getRoofAccentMaterial(roofAccentHex);
  let soldierSpots: Array<{ x: number; y: number; z: number }> | undefined;

  // 時代別マテリアル解決（0:原始 1:石器 2:青銅器 3:鉄器 4:古代 5:中世）
  const ePad = era === 0 ? m.dirt : era === 1 ? m.stoneDark : era === 2 ? m.stone : era >= 4 ? m.stoneDark : m.stone;
  const eYard = era === 0 ? m.dirt : era <= 2 ? m.gravel : m.stoneDark;
  const eWall = era === 0 ? m.timber : era === 1 ? m.stone : m.plaster;
  const ePillar =
    era === 0 ? m.darkWood : era === 1 ? m.timber : era === 2 ? m.stoneDark : era === 3 ? m.armorDark : era === 4 ? m.vermilion : m.gold;
  const eRoof = era <= 1 ? m.straw : era === 2 ? m.roofTrim : m.roofTile;
  const eTrim =
    era === 0 ? m.darkWood : era === 1 ? m.stone : era === 2 ? accentMat : era === 3 ? m.roofTrim : era === 4 ? m.vermilion : m.gold;
  const eAccent: THREE.Material | undefined =
    era === 0 ? undefined : era === 1 ? m.stone : era === 2 ? accentMat : era === 3 ? m.roofTrim : era === 4 ? m.vermilion : m.gold;
  const eGateBeam = era <= 1 ? m.darkWood : era === 2 ? accentMat : era === 3 ? m.armorDark : era === 4 ? m.vermilion : m.gold;
  const eTiers = (base: number) => (era === 0 ? Math.max(1, base - 1) : era >= 4 ? base + 1 : base);

  if (type === 'capital') {
    c.addBox(4.9, 0.24, 4.9, 0, 0, 0, ePad);
    c.addBox(4.4, 0.08, 4.4, 0, 0.24, 0, eYard);

    const wallH = era === 0 ? 0.34 : era >= 4 ? 0.5 : 0.42;
    const fenceMat = era === 0 ? m.darkWood : era === 1 ? m.stone : m.plaster;
    const copingMat = era === 0 ? m.timber : era === 1 ? m.stoneDark : era >= 5 ? m.gold : m.roofTile;
    c.addBox(4.6, wallH, 0.2, 0, 0.24, -2.2, fenceMat);
    c.addBox(4.6, 0.1, 0.28, 0, 0.24 + wallH, -2.2, copingMat);
    c.addBox(0.2, wallH, 4.6, -2.2, 0.24, 0, fenceMat);
    c.addBox(0.28, 0.1, 4.6, -2.2, 0.24 + wallH, 0, copingMat);
    c.addBox(0.2, wallH, 4.6, 2.2, 0.24, 0, fenceMat);
    c.addBox(0.28, 0.1, 4.6, 2.2, 0.24 + wallH, 0, copingMat);
    c.addBox(1.5, wallH, 0.2, -1.55, 0.24, 2.2, fenceMat);
    c.addBox(1.56, 0.1, 0.28, -1.55, 0.24 + wallH, 2.2, copingMat);
    c.addBox(1.5, wallH, 0.2, 1.55, 0.24, 2.2, fenceMat);
    c.addBox(1.56, 0.1, 0.28, 1.55, 0.24 + wallH, 2.2, copingMat);

    // 正門（時代に応じて木門→石門→青銅→鉄→朱塗→黒金大門）
    c.addBox(0.18, 1.15, 0.18, -0.72, 0.24, 2.2, ePillar);
    c.addBox(0.18, 1.15, 0.18, 0.72, 0.24, 2.2, ePillar);
    c.addBox(1.95, 0.16, 0.28, 0, 1.24, 2.2, eGateBeam);
    c.addBox(2.15, 0.14, 0.42, 0, 1.4, 2.2, eRoof);

    // 宮廷内の道
    c.addBox(1.0, 0.04, 2.1, 0, 0.32, 1.35, era === 0 ? m.dirt : m.stoneDark, false, true);
    c.addBox(2.9, era >= 3 ? 0.44 : 0.38, 2.5, 0, 0.32, -0.25, era === 0 ? m.timber : m.stoneDark);

    // 本殿（offset z = -0.25）
    const pz = -0.25;
    const baseDeck = era >= 3 ? 0.76 : 0.7;
    c.addBox(2.4, 1.05, 1.95, 0, baseDeck, 0, eWall, true, true, 0, 0, pz);
    for (const px of [-1.22, -0.45, 0.45, 1.22]) {
      c.addBox(0.16, 1.05, 0.16, px, baseDeck, 0.96, ePillar, true, true, 0, 0, pz);
      c.addBox(0.16, 1.05, 0.16, px, baseDeck, -0.96, ePillar, true, true, 0, 0, pz);
    }
    c.addBox(0.65, 0.72, 0.1, 0, baseDeck, 0.98, era >= 5 ? m.armorDark : m.darkWood, true, true, 0, 0, pz);
    const r1Top = addCurvedRoof(c, 3.6, 3.1, baseDeck + 1.02, era === 0 ? 2 : 3, eRoof, eTrim, eAccent, 0, 0, pz);

    if (era >= 2) {
      // 青銅器以降：2層天守・楼閣が増築される
      c.addBox(1.6, 0.85, 1.35, 0, r1Top - 0.12, 0, eWall, true, true, 0, 0, pz);
      for (const px of [-0.82, 0.82]) {
        for (const qz of [-0.68, 0.68]) {
          c.addBox(0.14, 0.85, 0.14, px, r1Top - 0.12, qz, ePillar, true, true, 0, 0, pz);
        }
      }
      c.addBox(0.55, 0.35, 0.08, 0, r1Top + 0.15, 0.68, m.lanternGlow, false, false, 0, 0, pz);
      let topY = addCurvedRoof(c, 2.75, 2.4, r1Top + 0.7, era >= 4 ? 3 : 2, eRoof, eTrim, eAccent, 0, 0, pz);
      if (era >= 5) {
        // 中世：第3層黄金天守
        c.addBox(1.05, 0.65, 0.92, 0, topY - 0.08, 0, m.armorDark, true, true, 0, 0, pz);
        c.addBox(0.4, 0.24, 0.08, 0, topY + 0.14, 0.47, m.lanternGlow, false, false, 0, 0, pz);
        topY = addCurvedRoof(c, 1.85, 1.65, topY + 0.56, 2, m.roofTile, m.gold, m.gold, 0, 0, pz);
      }
      const spireMat = era >= 4 ? m.gold : era === 3 ? m.roofTrim : accentMat;
      c.addBox(0.24, 0.28, 0.24, 0, topY, 0, spireMat, true, true, 0, 0, pz);
      c.addBox(0.12, 0.34, 0.12, 0, topY + 0.26, 0, spireMat, true, true, 0, 0, pz);
    } else {
      // 原始・石器：単層長屋＋部族トーテム柱
      c.addBox(0.2, 0.45, 0.2, 0, r1Top, 0, era === 1 ? m.stone : m.darkWood, true, true, 0, 0, pz);
    }

    addMiniPine(c, -1.65, 0.32, 1.45, m);
    addMiniPine(c, 1.65, 0.32, -1.55, m);
    if (era >= 1) {
      addStoneLantern(c, -0.82, 0.32, 1.45, m);
      addStoneLantern(c, 0.82, 0.32, 1.45, m);
    }
    addNationBanner(c, -1.8, 0.32, -1.45, bannerHex, m);
  } else if (type === 'office') {
    c.addBox(3.9, 0.2, 3.9, 0, 0, 0, ePad);
    c.addBox(3.5, 0.06, 3.5, 0, 0.2, 0, eYard);

    const wh = 0.42;
    const fWall = era === 0 ? m.darkWood : era === 1 ? m.stone : m.plaster;
    const fCap = era === 0 ? m.timber : eRoof;
    c.addBox(3.7, wh, 0.18, 0, 0.2, -1.78, fWall);
    c.addBox(3.76, 0.09, 0.24, 0, 0.2 + wh, -1.78, fCap);
    c.addBox(0.18, wh, 3.7, -1.78, 0.2, 0, fWall);
    c.addBox(0.24, 0.09, 3.76, -1.78, 0.2 + wh, 0, fCap);
    c.addBox(0.18, wh, 3.7, 1.78, 0.2, 0, fWall);
    c.addBox(0.24, 0.09, 3.76, 1.78, 0.2 + wh, 0, fCap);
    c.addBox(1.15, wh, 0.18, -1.25, 0.2, 1.78, fWall);
    c.addBox(1.2, 0.09, 0.24, -1.25, 0.2 + wh, 1.78, fCap);
    c.addBox(1.15, wh, 0.18, 1.25, 0.2, 1.78, fWall);
    c.addBox(1.2, 0.09, 0.24, 1.25, 0.2 + wh, 1.78, fCap);
    c.addBox(0.18, 1.0, 0.18, -0.66, 0.2, 1.78, ePillar);
    c.addBox(0.18, 1.0, 0.18, 0.66, 0.2, 1.78, ePillar);
    c.addBox(1.75, 0.12, 0.24, 0, 1.12, 1.78, eGateBeam);
    c.addBox(1.9, 0.12, 0.34, 0, 1.24, 1.78, eRoof);

    const oz = -0.58;
    c.addBox(2.85, 0.22, 1.85, 0, 0.26, oz, era === 0 ? m.timber : m.stoneDark);
    c.addBox(2.6, 0.96, 1.55, 0, 0.48, oz, eWall);
    for (const px of [-1.3, -0.45, 0.45, 1.3]) {
      c.addBox(0.14, 0.96, 0.14, px, 0.48, 0.78, ePillar, true, true, 0, 0, oz);
    }
    c.addBox(0.68, 0.66, 0.1, 0, 0.48, 0.8, m.darkWood, true, true, 0, 0, oz);
    if (era >= 2) {
      c.addBox(0.42, 0.3, 0.08, -0.88, 0.82, 0.8, m.lanternGlow, false, false, 0, 0, oz);
      c.addBox(0.42, 0.3, 0.08, 0.88, 0.82, 0.8, m.lanternGlow, false, false, 0, 0, oz);
    }
    const roofTop = addCurvedRoof(c, 3.25, 2.25, 1.42, eTiers(3), eRoof, eTrim, eAccent, 0, 0, oz);
    if (era >= 2) {
      c.addBox(0.22, 0.2, 0.22, 0, roofTop, 0, era >= 5 ? m.gold : eTrim, true, true, 0, 0, oz);
    }
    c.addBox(0.95, 0.04, 1.55, 0, 0.26, 1.05, era === 0 ? m.dirt : m.stoneDark, false, true);
    if (era >= 2) {
      addStoneLantern(c, -0.95, 0.26, 1.0, m);
      addStoneLantern(c, 0.95, 0.26, 1.0, m);
    }
    addNationBanner(c, -1.42, 0.26, 1.15, bannerHex, m);
  } else if (type === 'market') {
    c.addBox(6.9, 0.16, 6.9, 0, 0, 0, ePad, false, true);
    c.addBox(6.45, 0.06, 6.45, 0, 0.16, 0, eYard, false, true);
    c.addBox(1.3, 0.04, 3.9, 0, 0.22, 1.2, era === 0 ? m.dirt : m.stoneDark, false, true);
    c.addBox(5.6, 0.04, 0.78, 0, 0.22, -0.65, era === 0 ? m.dirt : m.stoneDark, false, true);

    const awningMats = [
      era === 0 ? m.straw : era >= 4 ? m.vermilion : m.timber,
      m.getBannerMaterial(era >= 5 ? 0xd4a438 : 0x3b6088),
      era >= 3 ? m.roofTile : m.straw,
      m.riceCrop,
      m.getBannerMaterial(0x9b5a34),
    ];
    MARKET_STALL_OFFSETS_X.forEach((sx, idx) => {
      const sz = -1.72;
      const aw = awningMats[idx % awningMats.length];
      const postMat = era >= 4 ? m.vermilion : era >= 3 ? m.armorDark : m.darkWood;
      c.addBox(0.08, 1.02, 0.08, -0.44, 0.22, -0.28, postMat, true, true, sx, 0, sz);
      c.addBox(0.08, 1.02, 0.08, 0.44, 0.22, -0.28, postMat, true, true, sx, 0, sz);
      c.addBox(0.08, 0.9, 0.08, -0.44, 0.22, 0.28, postMat, true, true, sx, 0, sz);
      c.addBox(0.08, 0.9, 0.08, 0.44, 0.22, 0.28, postMat, true, true, sx, 0, sz);
      c.addBox(0.92, 0.42, 0.46, 0, 0.22, 0.1, m.timber, true, true, sx, 0, sz);
      c.addBox(0.24, 0.16, 0.22, -0.22, 0.64, 0.1, m.straw, true, true, sx, 0, sz);
      c.addBox(0.2, 0.14, 0.2, 0.04, 0.64, 0.12, m.riceCrop, true, true, sx, 0, sz);
      c.addBox(0.22, 0.16, 0.2, 0.26, 0.64, 0.08, era >= 2 ? m.plaster : m.timber, true, true, sx, 0, sz);
      c.addBox(1.04, 0.12, 0.78, 0, 1.12, 0.04, era >= 3 ? eRoof : aw, true, true, sx, 0, sz);
      c.addBox(1.02, 0.16, 0.05, 0, 0.98, 0.4, aw, true, true, sx, 0, sz);
      if (era >= 2) {
        c.addBox(0.12, 0.16, 0.12, 0.42, 0.82, 0.34, m.lanternGlow, false, false, sx, 0, sz);
      }
    });

    if (era >= 4) {
      // 古代・中世：市場中央に象徴的な鐘楼・商業アーチ
      c.addBox(0.16, 1.6, 0.16, -0.82, 0.22, 1.25, ePillar);
      c.addBox(0.16, 1.6, 0.16, 0.82, 0.22, 1.25, ePillar);
      c.addBox(2.05, 0.18, 0.34, 0, 1.82, 1.25, eTrim);
      c.addBox(2.35, 0.14, 0.46, 0, 2.0, 1.25, eRoof);
    }

    c.addBox(1.65, 0.08, 1.35, 2.15, 0.22, 1.55, era >= 3 ? m.stone : m.timber, false, true);
    c.addBox(0.36, 0.26, 0.44, 1.72, 0.3, 1.25, m.straw);
    c.addBox(0.36, 0.26, 0.44, 2.12, 0.3, 1.25, m.straw);
    c.addBox(0.34, 0.22, 0.36, 1.92, 0.56, 1.25, m.straw);
    c.addBox(0.38, 0.3, 0.38, 2.58, 0.3, 1.32, era >= 5 ? m.gold : m.darkWood);

    addMiniPine(c, -2.25, 0.22, 1.75, m);
    if (era >= 1) addStoneLantern(c, -1.25, 0.22, 2.05, m);
    addNationBanner(c, -2.55, 0.22, 0.65, bannerHex, m);
  } else if (type === 'farm') {
    c.addBox(2.9, 0.14, 2.9, 0, 0, 0, era >= 2 ? m.stone : m.dirt, false, true);
    c.addBox(1.5, 0.1, 1.2, -0.62, 0.14, 0.65, m.paddyWater, false, true);
    c.addBox(1.4, 0.18, 0.22, -0.62, 0.18, 0.3, m.riceCrop, false, true);
    c.addBox(1.4, 0.18, 0.22, -0.62, 0.18, 0.68, m.riceCrop, false, true);
    c.addBox(1.4, 0.18, 0.22, -0.62, 0.18, 1.04, m.riceCrop, false, true);

    c.addBox(1.5, 0.1, 1.2, -0.62, 0.14, -0.68, m.paddyWater, false, true);
    c.addBox(1.4, 0.18, 0.22, -0.62, 0.18, -0.35, m.riceCrop, false, true);
    c.addBox(1.4, 0.18, 0.22, -0.62, 0.18, -0.72, m.riceCrop, false, true);
    c.addBox(1.4, 0.18, 0.22, -0.62, 0.18, -1.06, m.riceCrop, false, true);

    // 灌漑水路（青銅器以降）
    if (era >= 2) {
      c.addBox(0.18, 0.16, 2.55, 0.16, 0.14, -0.02, m.stoneDark, false, true);
      c.addBox(0.08, 0.18, 2.48, 0.16, 0.14, -0.02, m.paddyWater, false, true);
    }

    const sx = 0.76;
    const sy = 0.14;
    const sz = -0.35;
    c.addBox(1.1, era >= 3 ? 0.86 : 0.72, 1.25, 0, 0, 0, eWall, true, true, sx, sy, sz);
    c.addBox(0.1, era >= 3 ? 0.86 : 0.72, 0.1, -0.54, 0, 0.62, ePillar, true, true, sx, sy, sz);
    c.addBox(0.1, era >= 3 ? 0.86 : 0.72, 0.1, 0.54, 0, 0.62, ePillar, true, true, sx, sy, sz);
    c.addBox(0.1, era >= 3 ? 0.86 : 0.72, 0.1, -0.54, 0, -0.62, ePillar, true, true, sx, sy, sz);
    c.addBox(0.1, era >= 3 ? 0.86 : 0.72, 0.1, 0.54, 0, -0.62, ePillar, true, true, sx, sy, sz);
    c.addBox(0.38, 0.48, 0.08, 0, 0, 0.64, m.darkWood, true, true, sx, sy, sz);
    addCurvedRoof(c, 1.5, 1.65, era >= 3 ? 0.84 : 0.7, era >= 4 ? 3 : 2, era <= 1 ? m.straw : eRoof, eTrim, eAccent, sx, sy, sz);

    c.addBox(0.24, 0.22, 0.42, 0.56, 0.14, 0.78, m.straw);
    c.addBox(0.24, 0.22, 0.42, 0.86, 0.14, 0.78, m.straw);
    c.addBox(0.24, 0.22, 0.42, 0.71, 0.36, 0.78, m.straw);
  } else if (type === 'lumber') {
    c.addBox(2.9, 0.12, 2.9, 0, 0, 0, era >= 2 ? m.gravel : m.dirt, false, true);
    const cx = -0.55;
    const cy = 0.12;
    const cz = -0.55;
    c.addBox(1.4, 0.8, 1.25, 0, 0, 0, era >= 2 ? eWall : m.timber, true, true, cx, cy, cz);
    c.addBox(0.12, 0.8, 0.12, -0.68, 0, 0.6, ePillar, true, true, cx, cy, cz);
    c.addBox(0.12, 0.8, 0.12, 0.68, 0, 0.6, ePillar, true, true, cx, cy, cz);
    addCurvedRoof(c, 1.85, 1.65, 0.78, era >= 4 ? 3 : 2, eRoof, eTrim, eAccent, cx, cy, cz);

    for (let i = 0; i < 3; i++) {
      c.addBox(1.35, 0.24, 0.24, 0.58, 0.12, 0.26 + i * 0.24, m.timber);
    }
    for (let i = 0; i < 2; i++) {
      c.addBox(1.35, 0.24, 0.24, 0.58, 0.36, 0.38 + i * 0.24, m.darkWood);
    }
    c.addBox(0.36, 0.28, 0.36, -0.82, 0.12, 0.72, m.darkWood);
    c.addBox(0.26, 0.2, 0.26, -0.25, 0.12, 0.85, m.timber);
    c.addBox(0.1, 0.75, 0.1, 1.15, 0.12, -1.15, era >= 3 ? ePillar : m.bamboo);
    c.addBox(0.1, 0.75, 0.1, 1.15, 0.12, -0.25, era >= 3 ? ePillar : m.bamboo);
    c.addBox(0.08, 0.08, 1.0, 1.15, 0.55, -0.7, era >= 3 ? m.roofTrim : m.bamboo);
  } else if (type === 'quarry') {
    c.addBox(2.9, 0.16, 2.9, 0, 0, 0, ePad, false, true);
    c.addBox(1.3, 0.7, 1.2, -0.72, 0.16, -0.72, m.stone);
    c.addBox(1.0, 0.45, 0.9, -0.86, 0.86, -0.86, m.stone);
    c.addBox(0.55, 0.42, 0.55, 0.55, 0.16, 0.68, m.stone);
    c.addBox(0.48, 0.36, 0.48, -0.42, 0.16, 0.78, m.gravel);
    c.addBox(0.42, 0.32, 0.42, 0.55, 0.58, 0.68, m.stoneDark);
    const craneMat = era >= 3 ? m.armorDark : era === 2 ? accentMat : m.darkWood;
    c.addBox(0.14, era >= 3 ? 2.1 : 1.75, 0.14, 0.25, 0.16, -0.35, craneMat);
    c.addBox(era >= 3 ? 1.45 : 1.25, 0.14, 0.14, -0.2, era >= 3 ? 2.12 : 1.78, -0.35, craneMat);
    c.addBox(0.05, 0.7, 0.05, -0.68, era >= 3 ? 1.42 : 1.08, -0.35, era >= 3 ? m.roofTrim : m.straw, false, true);

    const hx = 0.85;
    const hy = 0.16;
    const hz = -0.75;
    c.addBox(0.95, 0.65, 1.0, 0, 0, 0, eWall, true, true, hx, hy, hz);
    addCurvedRoof(c, 1.35, 1.4, 0.63, era >= 4 ? 3 : 2, eRoof, eTrim, eAccent, hx, hy, hz);
  } else if (type === 'barracks') {
    c.addBox(4.9, 0.18, 4.9, 0, 0, 0, ePad, false, true);
    c.addBox(4.4, 0.06, 2.45, 0, 0.18, 1.0, era >= 3 ? m.gravel : m.dirt, false, true);
    const bWall = era === 0 ? m.darkWood : era === 1 ? m.stone : m.plaster;
    const bCoping = era === 0 ? m.timber : eRoof;
    c.addBox(4.7, 0.55, 0.2, 0, 0.18, -2.25, bWall);
    c.addBox(4.76, 0.12, 0.28, 0, 0.73, -2.25, bCoping);
    c.addBox(0.2, 0.55, 4.7, -2.25, 0.18, 0, bWall);
    c.addBox(0.28, 0.12, 4.76, -2.25, 0.73, 0, bCoping);
    c.addBox(0.2, 0.55, 4.7, 2.25, 0.18, 0, bWall);
    c.addBox(0.28, 0.12, 4.76, 2.25, 0.73, 0, bCoping);
    c.addBox(0.24, 1.05, 0.24, -0.9, 0.18, 2.25, ePillar);
    c.addBox(0.24, 1.05, 0.24, 0.9, 0.18, 2.25, ePillar);
    if (era >= 3) {
      c.addBox(2.2, 0.14, 0.34, 0, 1.24, 2.25, eGateBeam);
      c.addBox(2.4, 0.12, 0.44, 0, 1.38, 2.25, eRoof);
    }
    c.addBox(1.35, 0.45, 0.18, -1.65, 0.18, 2.25, bWall);
    c.addBox(1.35, 0.45, 0.18, 1.65, 0.18, 2.25, bWall);

    const hy = 0.18;
    const hz = -1.15;
    c.addBox(3.6, 1.05, 1.6, 0, 0, 0, eWall, true, true, 0, hy, hz);
    for (const px of [-1.8, -0.9, 0, 0.9, 1.8]) {
      c.addBox(0.15, 1.05, 0.15, px, 0, 0.8, ePillar, true, true, 0, hy, hz);
    }
    c.addBox(0.8, 0.72, 0.08, 0, 0, 0.82, m.darkWood, true, true, 0, hy, hz);
    const roofTop = addCurvedRoof(c, 4.35, 2.35, 1.02, eTiers(3), eRoof, eTrim, eAccent, 0, hy, hz);
    if (era >= 4) {
      c.addBox(2.0, 0.52, 0.95, 0, roofTop - 0.12, 0, eWall, true, true, 0, hy, hz);
      addCurvedRoof(c, 2.6, 1.45, roofTop + 0.38, 2, eRoof, eTrim, eAccent, 0, hy, hz);
    }

    c.addBox(0.28, 0.85, 0.28, 1.7, 0.24, 0.45, m.darkWood);
    c.addBox(0.36, 0.36, 0.14, 1.7, 0.58, 0.55, era >= 3 ? m.vermilion : m.straw);
    c.addBox(0.85, 0.58, 0.16, -1.55, 0.24, 0.32, era >= 3 ? m.armorDark : m.darkWood);
    addNationBanner(c, -1.85, 0.18, -1.85, bannerHex, m);

    soldierSpots = getBarracksCourtyardLocalSpots();
  } else if (type === 'fishery') {
    c.addBox(2.92, 0.18, 2.92, 0, 0, -1.0, ePad, false, true);
    const fx = -0.58;
    const fy = 0.18;
    const fz = -1.52;
    c.addBox(1.18, 0.78, 1.12, 0, 0, 0, eWall, true, true, fx, fy, fz);
    c.addBox(0.11, 0.78, 0.11, -0.56, 0, 0.54, ePillar, true, true, fx, fy, fz);
    c.addBox(0.11, 0.78, 0.11, 0.56, 0, 0.54, ePillar, true, true, fx, fy, fz);
    c.addBox(0.42, 0.52, 0.08, 0, 0, 0.56, era >= 2 ? m.vermilion : m.darkWood, true, true, fx, fy, fz);
    addCurvedRoof(c, 1.56, 1.48, 0.76, era >= 4 ? 3 : 2, eRoof, eTrim, eAccent, fx, fy, fz);

    c.addBox(0.75, 0.06, 0.85, 0.85, 0.18, -0.25, m.timber, false, true);
    c.addBox(0.32, 0.24, 0.32, 0.68, 0.24, -0.35, m.straw);
    c.addBox(0.32, 0.24, 0.32, 1.02, 0.24, -0.2, m.straw);
    c.addBox(0.28, 0.22, 0.34, 0.85, 0.48, -0.28, m.darkWood);
    c.addBox(0.1, 0.72, 0.1, 1.18, 0.18, -1.75, m.darkWood);
    c.addBox(0.46, 0.22, 0.08, 1.18, 0.68, -1.75, m.vermilion);

    const pierWood = era >= 4 ? m.vermilion : era >= 3 ? m.darkWood : m.timber;
    for (const px of [-0.52, 0.52]) {
      for (const pz of [0.82, 1.58, 2.34]) {
        c.addBox(0.16, 0.92, 0.16, px, -0.6, pz, era >= 2 ? m.stoneDark : m.darkWood, true, true);
      }
    }
    c.addBox(1.18, 0.12, 2.15, 0, 0.2, 1.46, pierWood, true, true);
    c.addBox(0.14, 0.24, 0.14, -0.48, 0.32, 2.32, ePillar);
    c.addBox(0.14, 0.24, 0.14, 0.48, 0.32, 2.32, ePillar);
    c.addBox(0.1, 0.55, 0.1, -0.48, 0.32, 0.85, m.darkWood);
    c.addBox(0.2, 0.2, 0.2, -0.48, 0.87, 0.85, m.lanternGlow, false, false);
  } else if (type === 'house') {
    if (legacyHouse2x2) {
      c.addBox(1.88, 0.16, 1.88, 0, 0, 0, ePad, false, true);
      c.addBox(1.38, 0.78, 1.25, 0, 0.16, -0.08, eWall);
      c.addBox(0.12, 0.78, 0.12, -0.68, 0.16, 0.54, ePillar);
      c.addBox(0.12, 0.78, 0.12, 0.68, 0.16, 0.54, ePillar);
      c.addBox(0.12, 0.78, 0.12, -0.68, 0.16, -0.68, ePillar);
      c.addBox(0.12, 0.78, 0.12, 0.68, 0.16, -0.68, ePillar);
      c.addBox(0.44, 0.55, 0.08, -0.22, 0.16, 0.56, era >= 2 ? m.vermilion : m.darkWood);
      if (era >= 2) c.addBox(0.34, 0.28, 0.08, 0.32, 0.42, 0.56, m.lanternGlow, false, false);
      addCurvedRoof(c, 1.98, 1.82, 0.92, eTiers(2), eRoof, eTrim, eAccent);
      c.addBox(0.09, 0.7, 0.09, 0.78, 0.16, 0.74, m.bamboo);
    } else {
      c.addBox(2.88, 0.16, 2.88, 0, 0, 0, ePad, false, true);
      c.addBox(2.5, 0.05, 2.5, 0, 0.16, 0, eYard, false, true);
      c.addBox(2.02, 0.1, 0.46, 0, 0.18, 0.78, era >= 4 ? m.stoneDark : m.timber, false, true);
      const hz = -0.18;
      const bodyH = era >= 4 ? 1.06 : 0.92;
      c.addBox(1.94, bodyH, 1.56, 0, 0.21, hz, eWall);
      for (const px of [-0.96, 0.0, 0.96]) {
        c.addBox(0.12, bodyH, 0.12, px, 0.21, hz + 0.77, ePillar);
        c.addBox(0.12, bodyH, 0.12, px, 0.21, hz - 0.77, ePillar);
      }
      c.addBox(0.54, 0.62, 0.08, 0, 0.21, hz + 0.79, m.darkWood);
      if (era >= 2) {
        c.addBox(0.58, 0.2, 0.1, 0, 0.72, hz + 0.81, era >= 5 ? m.gold : m.vermilion);
        c.addBox(0.38, 0.34, 0.08, -0.58, 0.5, hz + 0.79, m.lanternGlow, false, false);
        c.addBox(0.38, 0.34, 0.08, 0.58, 0.5, hz + 0.79, m.lanternGlow, false, false);
      }
      const roofTop = addCurvedRoof(c, 2.52, 2.18, 0.2 + bodyH, eTiers(3), eRoof, eTrim, eAccent, 0, 0, hz);
      if (era >= 5) {
        // 中世：2階小屋根付き武家屋敷
        c.addBox(1.18, 0.48, 0.96, 0, roofTop - 0.08, 0, eWall, true, true, 0, 0, hz);
        addCurvedRoof(c, 1.62, 1.38, roofTop + 0.38, 2, m.roofTile, m.gold, m.gold, 0, 0, hz);
      }
      if (era >= 1) addStoneLantern(c, -1.04, 0.21, 1.05, m);
      addMiniPine(c, 1.04, 0.21, 1.02, m);
      c.addBox(0.08, 0.58, 0.08, -1.16, 0.21, -1.05, era >= 3 ? m.stoneDark : m.bamboo);
      c.addBox(0.08, 0.58, 0.08, 1.16, 0.21, -1.05, era >= 3 ? m.stoneDark : m.bamboo);
    }
  } else if (type === 'warehouse') {
    c.addBox(2.86, 0.28, 2.86, 0, 0, 0, ePad, false, true);
    const bodyH = era >= 4 ? 1.56 : 1.32;
    c.addBox(2.1, bodyH, 1.95, 0, 0.28, -0.1, eWall);
    c.addBox(2.16, 0.45, 2.02, 0, 0.28, -0.1, era === 0 ? m.darkWood : m.stoneDark);
    c.addBox(0.78, 0.85, 0.12, 0, 0.28, 0.9, era >= 3 ? m.armorDark : m.darkWood);
    c.addBox(0.08, 0.85, 0.15, 0, 0.28, 0.9, era >= 2 ? m.gold : m.timber);
    c.addBox(0.14, bodyH, 0.14, -1.04, 0.28, 0.86, ePillar);
    c.addBox(0.14, bodyH, 0.14, 1.04, 0.28, 0.86, ePillar);
    addCurvedRoof(c, 2.75, 2.6, 0.26 + bodyH, eTiers(3), eRoof, eTrim, eAccent);
    c.addBox(0.34, 0.26, 0.46, -0.95, 0.28, 1.12, m.straw);
    c.addBox(0.42, 0.28, 0.42, 0.95, 0.28, 1.12, m.timber);
  } else if (type === 'watchtower') {
    c.addBox(2.88, 0.28, 2.88, 0, 0, 0, era === 0 ? m.dirt : m.stoneDark);
    c.addBox(2.38, 1.34, 2.38, 0, 0.28, 0, era === 0 ? m.darkWood : era >= 5 ? m.armorDark : m.stone);
    c.addBox(2.58, 0.2, 2.58, 0, 1.62, 0, era === 0 ? m.timber : ePillar);
    c.addBox(2.26, 0.42, 2.26, 0, 1.82, 0, era >= 4 ? m.stoneDark : m.timber);
    const railMat = era >= 4 ? m.vermilion : era === 3 ? m.armorDark : m.darkWood;
    c.addBox(2.34, 0.28, 0.14, 0, 2.24, -1.08, railMat);
    c.addBox(2.34, 0.28, 0.14, 0, 2.24, 1.08, railMat);
    c.addBox(0.14, 0.28, 2.34, -1.08, 2.24, 0, railMat);
    c.addBox(0.14, 0.28, 2.34, 1.08, 2.24, 0, railMat);
    for (const px of [-0.98, 0.98]) {
      for (const pz of [-0.98, 0.98]) {
        c.addBox(0.16, 1.25, 0.16, px, 2.24, pz, ePillar);
      }
    }
    addCurvedRoof(c, 2.75, 2.75, 3.45, eTiers(2), eRoof, eTrim, eAccent);
    c.addBox(0.55, 0.28, 0.42, 0, 0.28, 1.26, m.stoneDark);
    c.addBox(0.42, 1.85, 0.1, 0, 0.28, 1.22, m.darkWood);
    addNationBanner(c, 1.02, 2.24, -0.95, bannerHex, m);
  } else if (type === 'ballista') {
    c.addBox(2.88, 0.28, 2.88, 0, 0, 0, era === 0 ? m.dirt : m.stoneDark);
    c.addBox(2.36, 1.34, 2.36, 0, 0.28, 0, era === 0 ? m.darkWood : era >= 5 ? m.armorDark : m.stone);
    c.addBox(2.6, 0.22, 2.6, 0, 1.62, 0, ePillar);
    for (const px of [-1.05, 1.05]) {
      for (const pz of [-1.05, 1.05]) {
        c.addBox(0.42, 0.34, 0.42, px, 1.84, pz, era >= 4 ? m.vermilion : m.stone);
      }
    }
    c.addBox(1.25, 0.22, 1.25, 0, 1.84, 0, era >= 3 ? m.armorDark : m.timber);
    c.addBox(0.56, 0.28, 0.4, 0, 0.28, 1.24, m.stoneDark);

    const turret = new THREE.Group();
    turret.position.set(0, 2.1, 0);
    const tc = new VoxelBoxCollector();
    const frameMat = era >= 4 ? m.vermilion : era === 3 ? m.armorDark : m.darkWood;
    const springMat = era >= 4 ? m.gold : era >= 2 ? accentMat : m.timber;
    tc.addBox(0.42, 0.36, 0.42, 0, 0, 0, frameMat);
    tc.addBox(0.28, 0.2, 1.48, 0, 0.34, 0.14, era >= 3 ? m.stoneDark : m.timber);
    tc.addBox(era >= 4 ? 2.06 : 1.86, 0.16, 0.22, 0, 0.36, 0.52, frameMat);
    tc.addBox(0.2, 0.32, 0.2, -0.78, 0.28, 0.52, springMat);
    tc.addBox(0.2, 0.32, 0.2, 0.78, 0.28, 0.52, springMat);
    tc.addBox(1.66, 0.04, 0.04, 0, 0.44, 0.02, m.plaster);
    tc.addBox(0.08, 0.08, 1.38, 0, 0.52, 0.24, m.roofTrim);
    tc.addBox(0.18, 0.06, 0.28, 0, 0.52, 0.92, springMat);
    tc.buildInto(turret);
    group.add(turret);
    group.userData.ballistaTurret = turret;
  } else if (type === 'wood_yard') {
    c.addBox(2.9, 0.14, 2.9, 0, 0, 0, ePad, false, true);
    const sx = -0.58;
    const sy = 0.14;
    const sz = -0.58;
    c.addBox(1.36, 0.84, 1.2, 0, 0, 0, era >= 2 ? eWall : m.timber, true, true, sx, sy, sz);
    c.addBox(0.12, 0.84, 0.12, -0.64, 0, 0.56, ePillar, true, true, sx, sy, sz);
    c.addBox(0.12, 0.84, 0.12, 0.64, 0, 0.56, ePillar, true, true, sx, sy, sz);
    c.addBox(0.42, 0.54, 0.08, 0, 0, 0.58, m.darkWood, true, true, sx, sy, sz);
    addCurvedRoof(c, 1.78, 1.56, 0.84, era >= 4 ? 3 : 2, era <= 1 ? m.straw : eRoof, eTrim, eAccent, sx, sy, sz);
    for (let i = 0; i < 3; i++) {
      c.addBox(1.32, 0.24, 0.26, 0.62, 0.14, -0.82 + i * 0.34, m.timber);
      c.addBox(1.16, 0.22, 0.24, 0.62, 0.38, -0.78 + i * 0.32, m.darkWood);
    }
    c.addBox(0.95, 0.24, 0.24, -0.65, 0.14, 0.68, m.timber);
    c.addBox(0.8, 0.22, 0.24, -0.65, 0.38, 0.68, m.timber);
    addNationBanner(c, 1.18, 0.14, -1.16, bannerHex, m);
  } else if (type === 'stone_yard') {
    c.addBox(2.9, 0.14, 2.9, 0, 0, 0, eYard, false, true);
    const sx = -0.58;
    const sy = 0.14;
    const sz = -0.58;
    c.addBox(1.34, 0.82, 1.18, 0, 0, 0, eWall, true, true, sx, sy, sz);
    c.addBox(0.12, 0.82, 0.12, -0.62, 0, 0.56, ePillar, true, true, sx, sy, sz);
    c.addBox(0.12, 0.82, 0.12, 0.62, 0, 0.56, ePillar, true, true, sx, sy, sz);
    addCurvedRoof(c, 1.74, 1.54, 0.82, era >= 4 ? 3 : 2, eRoof, eTrim, eAccent, sx, sy, sz);
    c.addBox(0.56, 0.34, 0.56, 0.72, 0.14, -0.72, m.stone);
    c.addBox(0.46, 0.28, 0.46, 0.72, 0.48, -0.72, m.stoneDark);
    c.addBox(0.58, 0.34, 0.56, 0.68, 0.14, 0.05, m.stoneDark);
    c.addBox(0.48, 0.28, 0.48, -0.68, 0.14, 0.68, m.stone);
    c.addBox(0.14, 1.48, 0.14, 1.08, 0.14, 0.72, era >= 3 ? m.armorDark : m.darkWood);
    c.addBox(0.85, 0.12, 0.12, 0.72, 1.54, 0.72, era >= 4 ? m.gold : m.timber);
    addNationBanner(c, 1.18, 0.14, -1.16, bannerHex, m);
  } else if (type === 'blacksmith') {
    c.addBox(3.88, 0.18, 3.88, 0, 0, 0, ePad, false, true);
    c.addBox(3.64, 0.08, 3.64, 0, 0.18, 0, eYard, false, true);
    c.addBox(3.16, 1.42, 1.92, 0, 0.26, -0.78, eWall, true, true);
    c.addBox(3.26, 0.22, 2.0, 0, 0.26, -0.78, m.stoneDark, true, true);
    for (const px of [-1.52, -0.52, 0.52, 1.52]) {
      c.addBox(0.14, 1.44, 0.14, px, 0.26, 0.16, ePillar);
    }
    c.addBox(0.92, 0.88, 0.14, 0, 0.26, 0.18, m.darkWood);
    c.addBox(0.68, 0.56, 0.18, 0, 0.36, 0.2, era >= 4 ? m.lanternGlow : m.vermilion);
    const chimH = era >= 4 ? 3.1 : 2.65;
    c.addBox(0.66, chimH, 0.66, 1.05, 0.26, -1.2, era >= 5 ? m.armorDark : m.stone);
    c.addBox(0.76, 0.18, 0.76, 1.05, 0.26 + chimH, -1.2, eTrim);
    c.addBox(0.42, 0.16, 0.42, 1.05, 0.44 + chimH, -1.2, m.roofTrim);
    addCurvedRoof(c, 3.72, 2.48, 1.66, eTiers(3), eRoof, eTrim, eAccent, 0, 0, -0.78);
    c.addBox(0.48, 0.34, 0.48, -0.92, 0.26, 0.96, m.darkWood);
    c.addBox(0.56, 0.24, 0.34, -0.92, 0.6, 0.96, era >= 5 ? m.gold : m.roofTrim);
    c.addBox(0.32, 0.12, 0.28, -1.16, 0.68, 0.96, m.stone);
    c.addBox(0.46, 0.36, 0.46, 0.96, 0.26, 1.02, m.timber);
    c.addBox(0.36, 0.08, 0.36, 0.96, 0.58, 1.02, m.paddyWater);
    c.addBox(0.68, 0.26, 0.52, -1.15, 0.26, 1.48, m.stoneDark);
    addNationBanner(c, 1.62, 0.26, 1.45, bannerHex, m);
  } else if (type === 'road') {
    c.addBox(0.96, 0.08, 0.96, 0, 0, 0, era === 0 ? m.dirt : era >= 4 ? m.stoneDark : m.gravel, false, true);
  } else if (type === 'bridge') {
    c.addBox(0.96, 0.12, 0.96, 0, 0.08, 0, era >= 4 ? m.vermilion : m.timber, false, true);
    c.addBox(0.96, 0.24, 0.1, 0, 0.12, -0.44, ePillar, false, true);
    c.addBox(0.96, 0.24, 0.1, 0, 0.12, 0.44, ePillar, false, true);
  } else if (type === 'wall') {
    const hasN = (wallMask & 1) !== 0;
    const hasNE = (wallMask & 2) !== 0;
    const hasE = (wallMask & 4) !== 0;
    const hasSE = (wallMask & 8) !== 0;
    const hasS = (wallMask & 16) !== 0;
    const hasSW = (wallMask & 32) !== 0;
    const hasW = (wallMask & 64) !== 0;
    const hasNW = (wallMask & 128) !== 0;

    const wBase = era === 0 ? m.dirt : era >= 5 ? m.armorDark : m.stoneDark;
    const wBody = era === 0 ? m.darkWood : era === 1 ? m.stone : era === 2 ? m.plaster : era === 3 ? m.stone : era === 4 ? m.plaster : m.stoneDark;
    const wCap = era === 0 ? m.timber : era === 2 ? accentMat : era === 4 ? m.vermilion : era >= 5 ? m.gold : m.stoneDark;
    const wallBodyH = era === 0 ? 0.92 : era >= 4 ? 1.24 : 1.08;

    c.addBox(0.68, 0.36, 0.68, 0, 0, 0, wBase);
    c.addBox(0.6, wallBodyH, 0.6, 0, 0.36, 0, wBody);
    c.addBox(0.68, 0.16, 0.68, 0, 0.36 + wallBodyH, 0, wCap);

    if (hasN) {
      c.addBox(0.68, 0.36, 0.44, 0, 0, -0.28, wBase);
      c.addBox(0.6, wallBodyH, 0.44, 0, 0.36, -0.28, wBody);
      c.addBox(0.68, 0.16, 0.44, 0, 0.36 + wallBodyH, -0.28, wCap);
    }
    if (hasS) {
      c.addBox(0.68, 0.36, 0.44, 0, 0, 0.28, wBase);
      c.addBox(0.6, wallBodyH, 0.44, 0, 0.36, 0.28, wBody);
      c.addBox(0.68, 0.16, 0.44, 0, 0.36 + wallBodyH, 0.28, wCap);
    }
    if (hasE) {
      c.addBox(0.44, 0.36, 0.68, 0.28, 0, 0, wBase);
      c.addBox(0.44, wallBodyH, 0.6, 0.28, 0.36, 0, wBody);
      c.addBox(0.44, 0.16, 0.68, 0.28, 0.36 + wallBodyH, 0, wCap);
    }
    if (hasW) {
      c.addBox(0.44, 0.36, 0.68, -0.28, 0, 0, wBase);
      c.addBox(0.44, wallBodyH, 0.6, -0.28, 0.36, 0, wBody);
      c.addBox(0.44, 0.16, 0.68, -0.28, 0.36 + wallBodyH, 0, wCap);
    }

    const totalH = 0.48 + wallBodyH;
    if (hasNE || (hasN && hasE)) c.addBox(0.36, totalH, 0.36, 0.32, 0, -0.32, wBody);
    if (hasSE || (hasS && hasE)) c.addBox(0.36, totalH, 0.36, 0.32, 0, 0.32, wBody);
    if (hasSW || (hasS && hasW)) c.addBox(0.36, totalH, 0.36, -0.32, 0, 0.32, wBody);
    if (hasNW || (hasN && hasW)) c.addBox(0.36, totalH, 0.36, -0.32, 0, -0.32, wBody);

    const merlonY = 0.52 + wallBodyH;
    if (!hasN && !hasW) c.addBox(0.24, 0.22, 0.24, -0.22, merlonY, -0.22, wCap);
    if (!hasN && !hasE) c.addBox(0.24, 0.22, 0.24, 0.22, merlonY, -0.22, wCap);
    if (!hasS && !hasW) c.addBox(0.24, 0.22, 0.24, -0.22, merlonY, 0.22, wCap);
    if (!hasS && !hasE) c.addBox(0.24, 0.22, 0.24, 0.22, merlonY, 0.22, wCap);
  } else if (type === 'gate_small') {
    c.addBox(0.26, 1.65, 0.94, -0.37, 0, 0, ePad);
    c.addBox(0.26, 1.65, 0.94, 0.37, 0, 0, ePad);
    c.addBox(0.98, 0.36, 0.98, 0, 1.65, 0, era === 0 ? m.timber : m.stone);
    c.addBox(1.12, 0.16, 1.12, 0, 2.01, 0, eRoof);
    c.addBox(0.56, 0.12, 0.12, 0, 2.17, 0, eTrim);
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
    c.addBox(0.42, 2.05, 0.98, -0.79, 0, 0, ePad);
    c.addBox(0.42, 2.05, 0.98, 0.79, 0, 0, ePad);
    c.addBox(2.0, 0.48, 1.0, 0, 2.05, 0, era === 0 ? m.timber : m.stone);
    c.addBox(1.86, 0.56, 0.86, 0, 2.53, 0, eWall);
    c.addBox(0.14, 0.56, 0.9, -0.55, 2.53, 0, ePillar);
    c.addBox(0.14, 0.56, 0.9, 0.55, 2.53, 0, ePillar);
    addCurvedRoof(c, 2.28, 1.38, 3.09, eTiers(2), eRoof, eTrim, eAccent);

    const leftPivot = new THREE.Group();
    leftPivot.position.set(-0.58, 0, 0);
    const leftLeaf = new THREE.Mesh(new THREE.BoxGeometry(0.58, 1.82, 0.14), era >= 3 ? m.armorDark : m.darkWood);
    leftLeaf.position.set(0.29, 0.91, 0);
    leftLeaf.castShadow = true;
    leftLeaf.receiveShadow = true;
    const leftBar = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.1, 0.18), era >= 2 ? m.gold : m.timber);
    leftBar.position.set(0.29, 0.92, 0);
    leftPivot.add(leftLeaf, leftBar);

    const rightPivot = new THREE.Group();
    rightPivot.position.set(0.58, 0, 0);
    const rightLeaf = new THREE.Mesh(new THREE.BoxGeometry(0.58, 1.82, 0.14), era >= 3 ? m.armorDark : m.darkWood);
    rightLeaf.position.set(-0.29, 0.91, 0);
    rightLeaf.castShadow = true;
    rightLeaf.receiveShadow = true;
    const rightBar = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.1, 0.18), era >= 2 ? m.gold : m.timber);
    rightBar.position.set(-0.29, 0.92, 0);
    rightPivot.add(rightLeaf, rightBar);

    group.add(leftPivot, rightPivot);
    group.userData.gateLeftPivot = leftPivot;
    group.userData.gateRightPivot = rightPivot;
  }

  // ver.0.33：四隅の時代装飾柱・栄誉飾り
  if (era > 0 && type !== 'wall' && type !== 'road' && type !== 'bridge') {
    const isBig = type === 'capital' || type === 'barracks' || type === 'warehouse';
    const r = type === 'capital' ? 2.15 : isBig ? 1.35 : 0.92;
    const hBase = type === 'capital' ? 0.34 : 0.08;
    const trimMat =
      era === 1
        ? m.stone
        : era === 2
          ? accentMat
          : era === 3
            ? m.stoneDark
            : era === 4
              ? m.vermilion
              : m.gold;
    const ch = era >= 4 ? (isBig ? 0.85 : 0.55) : era >= 2 ? 0.42 : 0.24;
    for (const [cx, cz] of [
      [-r, -r],
      [r, -r],
      [-r, r],
      [r, r],
    ]) {
      c.addBox(era >= 4 ? 0.16 : 0.12, ch, era >= 4 ? 0.16 : 0.12, cx, hBase, cz, trimMat, true, false);
      if (era >= 5) {
        c.addBox(0.22, 0.16, 0.22, cx, hBase + ch, cz, m.gold, true, false);
      } else if (era === 4) {
        c.addBox(0.18, 0.12, 0.18, cx, hBase + ch, cz, m.lanternGlow, false, false);
      }
    }
    if (era >= 3 && type === 'capital') {
      c.addBox(2.35, 0.12, 0.34, 0, 1.54, 2.2, era >= 5 ? m.gold : era === 4 ? m.vermilion : m.stoneDark);
    }
  }

  c.buildInto(group);
  return soldierSpots ? { group, soldierSpots } : { group };
}

/** 仕様書18：漁港の小舟モデル（8色以内：darkWood, timber, plaster, straw, vermilion の5色構成） */
export function createFishingBoatMesh(m: SharedVoxelMaterials): THREE.Group {
  const g = new THREE.Group();
  const c = new VoxelBoxCollector();
  // 船底・船体
  c.addBox(0.54, 0.14, 1.24, 0, 0.0, 0, m.darkWood, true, true);
  c.addBox(0.68, 0.16, 1.02, 0, 0.12, 0, m.timber, true, true);
  c.addBox(0.46, 0.16, 0.24, 0, 0.14, 0.62, m.timber, true, true); // 舳先
  c.addBox(0.12, 0.12, 0.34, 0, 0.22, -0.58, m.vermilion, true, true); // 船尾飾り
  // マストと白帆・漁籠
  c.addBox(0.08, 0.85, 0.08, 0, 0.2, 0.06, m.darkWood, true, true);
  c.addBox(0.56, 0.56, 0.06, 0, 0.42, 0.12, m.plaster, true, true);
  c.addBox(0.32, 0.18, 0.32, 0, 0.24, -0.26, m.straw, true, true);
  c.buildInto(g);
  return g;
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

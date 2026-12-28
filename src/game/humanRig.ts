import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { HumanJob, WeaponType } from './config';

/**
 * 共通素体・関節付きドット調3D人間リグ（仕様書4準拠 / 仕様書8パフォーマンス最適化）
 * - 各職業1人あたり8色を使用（素体2色：肌・髪 ＋ 衣装側6色 = 計8色）
 * - 頂点カラー＋共有マテリアル（3種）＋関節単位ジオメトリ結合＋テンプレートキャッシュにより
 *   ドローコールとマテリアル生成数を約80%以上削減しつつ、全関節モーション・外観を完全維持
 */

export const HEAD_MAX_YAW_RAD = THREE.MathUtils.degToRad(60);

let skipRigMotionFlag = false;
export function setSkipRigMotionUpdate(skip: boolean): void {
  skipRigMotionFlag = skip;
}

export interface HumanJoints {
  body: THREE.Group;
  torso: THREE.Group;
  neck: THREE.Group;
  head: THREE.Group;
  leftShoulder: THREE.Group;
  leftElbow: THREE.Group;
  leftHandSocket: THREE.Group;
  rightShoulder: THREE.Group;
  rightElbow: THREE.Group;
  rightHandSocket: THREE.Group;
  leftHip: THREE.Group;
  leftKnee: THREE.Group;
  rightHip: THREE.Group;
  rightKnee: THREE.Group;
}

export type HumanMotion =
  | 'idle'
  | 'walk'
  | 'attention'
  | 'sleep'
  | 'farm'
  | 'chop'
  | 'mine'
  | 'carry'
  | 'attack_sword'
  | 'attack_spear'
  | 'attack_bow'
  | 'attack_gun';

export interface HumanRig {
  root: THREE.Group;
  hitbox: THREE.Mesh;
  joints: HumanJoints;
  getJob: () => HumanJob;
  getWeaponType: () => WeaponType;
  getWeaponLevel: () => number;
  setJob: (job: HumanJob, factionHex?: number, weaponType?: WeaponType, weaponLevel?: number) => void;
  setCarrying: (carrying: boolean) => void;
  setHeadYaw: (radians: number) => void;
  getHeadYaw: () => number;
  equipRight: (object: THREE.Object3D | null) => void;
  equipLeft: (object: THREE.Object3D | null) => void;
  resetPose: () => void;
  updateMotion: (dt: number, motion: HumanMotion, timePhase: number) => void;
  setAtmosphereTint: (skyColor: THREE.Color, weight: number) => void;
  dispose: () => void;
}

// 共通素体色（全職業8色のうち 1.肌 2.髪）
const BASE_SKIN = 0xe5be96;
const BASE_HAIR = 0x36281d;

type FinishKind = 'matte' | 'lacquer' | 'metal';

const HUMAN_FINISH_MATS: Record<FinishKind, THREE.MeshStandardMaterial> = {
  matte: new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.86,
    metalness: 0.0,
  }),
  lacquer: new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.44,
    metalness: 0.28,
  }),
  metal: new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.28,
    metalness: 0.72,
  }),
};

const SHARED_HITBOX_GEO = new THREE.BoxGeometry(0.7, 0.96, 0.7);
const SHARED_HITBOX_MAT = new THREE.MeshBasicMaterial({
  transparent: true,
  opacity: 0,
  depthWrite: false,
  colorWrite: false,
});

/** 全人物共有の環境色ティントを一括更新（毎フレーム全住民ループ不要） */
export function setSharedHumanAtmosphereTint(skyColor: THREE.Color, weight: number): void {
  HUMAN_FINISH_MATS.matte.emissive.copy(skyColor);
  HUMAN_FINISH_MATS.matte.emissiveIntensity = weight;
  HUMAN_FINISH_MATS.lacquer.emissive.copy(skyColor);
  HUMAN_FINISH_MATS.lacquer.emissiveIntensity = weight;
  HUMAN_FINISH_MATS.metal.emissive.copy(skyColor);
  HUMAN_FINISH_MATS.metal.emissiveIntensity = weight;
}

const _tmpCol = new THREE.Color();

interface MergedPartSpec {
  finish: FinishKind;
  geometry: THREE.BufferGeometry;
}

class SlotPartCollector {
  private buckets: Record<FinishKind, THREE.BufferGeometry[]> = {
    matte: [],
    lacquer: [],
    metal: [],
  };

  public add(
    w: number,
    h: number,
    d: number,
    x: number,
    y: number,
    z: number,
    colorHex: number,
    finish: FinishKind = 'matte',
    rotX = 0,
    offsetX = 0,
    offsetY = 0,
    offsetZ = 0
  ): void {
    const geo = new THREE.BoxGeometry(w, h, d);
    if (x !== 0 || y !== 0 || z !== 0) {
      geo.translate(x, y, z);
    }
    if (rotX !== 0) {
      geo.rotateX(rotX);
    }
    if (offsetX !== 0 || offsetY !== 0 || offsetZ !== 0) {
      geo.translate(offsetX, offsetY, offsetZ);
    }

    _tmpCol.setHex(colorHex);
    const vCount = geo.attributes.position.count;
    const colors = new Float32Array(vCount * 3);
    for (let i = 0; i < vCount; i++) {
      const idx = i * 3;
      colors[idx] = _tmpCol.r;
      colors[idx + 1] = _tmpCol.g;
      colors[idx + 2] = _tmpCol.b;
    }
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    this.buckets[finish].push(geo);
  }

  public finalize(): MergedPartSpec[] {
    const out: MergedPartSpec[] = [];
    (['matte', 'lacquer', 'metal'] as FinishKind[]).forEach((finish) => {
      const list = this.buckets[finish];
      if (list.length === 0) return;
      const merged = list.length === 1 ? list[0] : mergeGeometries(list, false);
      if (list.length > 1) {
        for (const g of list) g.dispose();
      }
      if (merged) {
        out.push({ finish, geometry: merged });
      }
    });
    return out;
  }
}

function attachPartSpecs(
  parent: THREE.Group,
  specs: MergedPartSpec[],
  castShadow: boolean,
  receiveShadow: boolean
): void {
  for (let i = 0; i < specs.length; i++) {
    const s = specs[i];
    const mesh = new THREE.Mesh(s.geometry, HUMAN_FINISH_MATS[s.finish]);
    mesh.castShadow = castShadow;
    mesh.receiveShadow = receiveShadow;
    mesh.userData.isSharedHumanTemplate = true;
    parent.add(mesh);
  }
}

function clearGroupDeep(g: THREE.Group): void {
  while (g.children.length > 0) {
    const child = g.children[0];
    child.traverse((obj) => {
      const m = obj as THREE.Mesh;
      if (m.isMesh && m.geometry && !m.userData.isSharedHumanTemplate) {
        m.geometry.dispose();
      }
    });
    g.remove(child);
  }
}

// === 全人間共通の素体ジオメトリ（初回1度だけ生成し全リグで共有） ===
interface BaseSkeletonGeos {
  torso: MergedPartSpec[];
  head: MergedPartSpec[];
  armUpper: MergedPartSpec[];
  armLower: MergedPartSpec[];
  legThigh: MergedPartSpec[];
  legShin: MergedPartSpec[];
}

let cachedBaseSkeletonGeos: BaseSkeletonGeos | null = null;

function getBaseSkeletonGeos(): BaseSkeletonGeos {
  if (cachedBaseSkeletonGeos) return cachedBaseSkeletonGeos;

  const torso = new SlotPartCollector();
  torso.add(0.22, 0.26, 0.13, 0, 0.13, 0, BASE_SKIN);

  const head = new SlotPartCollector();
  head.add(0.08, 0.04, 0.08, 0, 0.01, 0, BASE_SKIN);
  head.add(0.18, 0.18, 0.18, 0, 0.12, 0, BASE_SKIN);
  head.add(0.028, 0.028, 0.016, -0.044, 0.115, 0.09, BASE_HAIR);
  head.add(0.028, 0.028, 0.016, 0.044, 0.115, 0.09, BASE_HAIR);

  const armUpper = new SlotPartCollector();
  armUpper.add(0.075, 0.12, 0.075, 0, -0.06, 0, BASE_SKIN);

  const armLower = new SlotPartCollector();
  armLower.add(0.068, 0.11, 0.068, 0, -0.055, 0, BASE_SKIN);

  const legThigh = new SlotPartCollector();
  legThigh.add(0.088, 0.16, 0.088, 0, -0.08, 0, BASE_SKIN);

  const legShin = new SlotPartCollector();
  legShin.add(0.082, 0.15, 0.082, 0, -0.075, 0, BASE_SKIN);
  legShin.add(0.086, 0.04, 0.125, 0, -0.16, 0.02, BASE_SKIN);

  cachedBaseSkeletonGeos = {
    torso: torso.finalize(),
    head: head.finalize(),
    armUpper: armUpper.finalize(),
    armLower: armLower.finalize(),
    legThigh: legThigh.finalize(),
    legShin: legShin.finalize(),
  };
  return cachedBaseSkeletonGeos;
}

// === 職業・派閥・武器別 衣装テンプレートキャッシュ ===
interface OutfitTemplate {
  head: MergedPartSpec[];
  torso: MergedPartSpec[];
  rUpper: MergedPartSpec[];
  rLower: MergedPartSpec[];
  lUpper: MergedPartSpec[];
  lLower: MergedPartSpec[];
  rThigh: MergedPartSpec[];
  rShin: MergedPartSpec[];
  lThigh: MergedPartSpec[];
  lShin: MergedPartSpec[];
  rightWeapon: MergedPartSpec[];
  cargo: MergedPartSpec[];
}

const outfitTemplateCache = new Map<string, OutfitTemplate>();

function addHairAndKnot(c: SlotPartCollector, hairColor: number, bandColor: number): void {
  c.add(0.2, 0.06, 0.2, 0, 0.195, -0.005, hairColor);
  c.add(0.195, 0.09, 0.06, 0, 0.14, -0.075, hairColor);
  c.add(0.055, 0.11, 0.04, -0.088, 0.135, -0.015, hairColor);
  c.add(0.055, 0.11, 0.04, 0.088, 0.135, -0.015, hairColor);
  c.add(0.06, 0.055, 0.07, 0, 0.22, -0.055, hairColor);
  c.add(0.066, 0.02, 0.024, 0, 0.225, -0.025, bandColor);
}

function addWaraji(
  rShin: SlotPartCollector,
  lShin: SlotPartCollector,
  strawColor: number,
  finish: FinishKind = 'matte'
): void {
  rShin.add(0.092, 0.032, 0.136, 0, -0.164, 0.02, strawColor, finish);
  lShin.add(0.092, 0.032, 0.136, 0, -0.164, 0.02, strawColor, finish);
}

function buildOutfitTemplate(
  job: HumanJob,
  factionHex: number,
  weaponType: WeaponType,
  weaponLevel = 1
): OutfitTemplate {
  const head = new SlotPartCollector();
  const torso = new SlotPartCollector();
  const rUpper = new SlotPartCollector();
  const rLower = new SlotPartCollector();
  const lUpper = new SlotPartCollector();
  const lLower = new SlotPartCollector();
  const rThigh = new SlotPartCollector();
  const rShin = new SlotPartCollector();
  const lThigh = new SlotPartCollector();
  const lShin = new SlotPartCollector();
  const rightWeapon = new SlotPartCollector();
  const cargo = new SlotPartCollector();

  if (job === 'farmer') {
    const strawHat = 0xf2d062;
    const hatShade = 0xb88d2c;
    const indigo = 0x26544d;
    const trouser = 0x3b352c;
    const wood = 0x6b411f;
    const iron = 0x87929e;

    head.add(0.38, 0.03, 0.38, 0, 0.21, 0, strawHat);
    head.add(0.26, 0.04, 0.26, 0, 0.24, 0, strawHat);
    head.add(0.15, 0.04, 0.15, 0, 0.275, 0, hatShade);
    head.add(0.21, 0.025, 0.21, 0, 0.222, 0, hatShade);
    head.add(0.018, 0.09, 0.018, -0.088, 0.115, 0.055, hatShade);
    head.add(0.018, 0.09, 0.018, 0.088, 0.115, 0.055, hatShade);

    torso.add(0.246, 0.24, 0.156, 0, 0.135, 0, indigo);
    torso.add(0.256, 0.042, 0.168, 0, 0.055, 0, strawHat);
    rUpper.add(0.096, 0.115, 0.096, 0, -0.055, 0, indigo);
    lUpper.add(0.096, 0.115, 0.096, 0, -0.055, 0, indigo);
    rThigh.add(0.106, 0.145, 0.106, 0, -0.072, 0, trouser);
    lThigh.add(0.106, 0.145, 0.106, 0, -0.072, 0, trouser);
    addWaraji(rShin, lShin, hatShade);

    // 鍬
    rightWeapon.add(0.036, 0.68, 0.036, 0, 0.14, 0, wood, 'matte', 0.32);
    rightWeapon.add(0.14, 0.04, 0.19, 0, 0.46, 0.09, iron, 'metal', 0.32);
    rightWeapon.add(0.14, 0.09, 0.032, 0, 0.42, 0.175, iron, 'metal', 0.32);
  } else if (job === 'lumberjack') {
    const coat = 0x8a381d;
    const vest = 0x283825;
    const band = 0xf5efe0;
    const pant = 0x2a2722;
    const wood = 0x8c592a;
    const iron = 0xa0abb8;

    addHairAndKnot(head, BASE_HAIR, band);
    head.add(0.205, 0.036, 0.205, 0, 0.17, 0, band);
    head.add(0.05, 0.08, 0.025, 0.03, 0.145, -0.108, band);

    torso.add(0.252, 0.245, 0.16, 0, 0.132, 0, coat);
    torso.add(0.264, 0.16, 0.172, 0, 0.17, 0, vest);
    torso.add(0.266, 0.044, 0.176, 0, 0.058, 0, band);
    rUpper.add(0.098, 0.118, 0.098, 0, -0.056, 0, coat);
    lUpper.add(0.098, 0.118, 0.098, 0, -0.056, 0, coat);
    rThigh.add(0.108, 0.15, 0.108, 0, -0.075, 0, pant);
    lThigh.add(0.108, 0.15, 0.108, 0, -0.075, 0, pant);
    addWaraji(rShin, lShin, wood);

    // 斧
    rightWeapon.add(0.038, 0.62, 0.038, 0, 0.14, 0, wood, 'matte', 0.24);
    rightWeapon.add(0.055, 0.16, 0.16, 0, 0.4, 0.06, iron, 'metal', 0.24);
    rightWeapon.add(0.032, 0.2, 0.075, 0, 0.4, 0.145, iron, 'metal', 0.24);
  } else if (job === 'miner') {
    const towel = 0xebe6da;
    const shirt = 0x4b5563;
    const leather = 0x8a5229;
    const strap = 0x523118;
    const wood = 0x9a7346;
    const iron = 0x9aa4b0;

    head.add(0.205, 0.072, 0.205, 0, 0.195, -0.004, towel);
    head.add(0.208, 0.042, 0.06, 0, 0.15, -0.088, towel);
    head.add(0.042, 0.085, 0.04, 0, 0.115, -0.105, towel);
    head.add(0.21, 0.022, 0.21, 0, 0.168, 0, strap);

    torso.add(0.246, 0.25, 0.155, 0, 0.135, 0, shirt);
    torso.add(0.2, 0.22, 0.032, 0, 0.085, 0.086, leather);
    torso.add(0.258, 0.038, 0.172, 0, 0.062, 0, strap);
    torso.add(0.04, 0.14, 0.022, -0.065, 0.21, 0.082, strap);
    torso.add(0.04, 0.14, 0.022, 0.065, 0.21, 0.082, strap);

    rUpper.add(0.095, 0.115, 0.095, 0, -0.055, 0, shirt);
    lUpper.add(0.095, 0.115, 0.095, 0, -0.055, 0, shirt);
    rThigh.add(0.106, 0.148, 0.106, 0, -0.072, 0, shirt);
    lThigh.add(0.106, 0.148, 0.106, 0, -0.072, 0, shirt);
    addWaraji(rShin, lShin, strap);

    // つるはし
    rightWeapon.add(0.036, 0.6, 0.036, 0, 0.14, 0, wood, 'matte', 0.26);
    rightWeapon.add(0.055, 0.065, 0.34, 0, 0.42, 0, iron, 'metal', 0.26);
    rightWeapon.add(0.038, 0.05, 0.1, 0, 0.39, 0.19, iron, 'metal', 0.26);
    rightWeapon.add(0.038, 0.05, 0.1, 0, 0.39, -0.19, iron, 'metal', 0.26);
  } else if (job === 'fisherman') {
    // 漁師：素体2色(肌・髪)＋衣装6色＝計8色
    const sedgeHat = 0xe8cc76;
    const hatShade = 0xb5913b;
    const seaCoat = 0x1d4f6e;
    const pant = 0x2a3441;
    const poleWood = 0x8f6233;
    const hookMetal = 0x9aa6b5;

    head.add(0.36, 0.03, 0.36, 0, 0.21, 0, sedgeHat);
    head.add(0.24, 0.04, 0.24, 0, 0.24, 0, sedgeHat);
    head.add(0.14, 0.035, 0.14, 0, 0.27, 0, hatShade);
    head.add(0.018, 0.09, 0.018, -0.086, 0.115, 0.055, hatShade);
    head.add(0.018, 0.09, 0.018, 0.086, 0.115, 0.055, hatShade);

    torso.add(0.248, 0.245, 0.158, 0, 0.135, 0, seaCoat);
    torso.add(0.258, 0.042, 0.17, 0, 0.058, 0, sedgeHat);
    rUpper.add(0.096, 0.115, 0.096, 0, -0.055, 0, seaCoat);
    lUpper.add(0.096, 0.115, 0.096, 0, -0.055, 0, seaCoat);
    rThigh.add(0.106, 0.145, 0.106, 0, -0.072, 0, pant);
    lThigh.add(0.106, 0.145, 0.106, 0, -0.072, 0, pant);
    addWaraji(rShin, lShin, hatShade);

    // 釣り竿・銛
    rightWeapon.add(0.028, 0.78, 0.028, 0, 0.18, 0, poleWood, 'matte', 0.25);
    rightWeapon.add(0.016, 0.14, 0.016, 0, 0.62, 0.04, hookMetal, 'metal', 0.25);
  } else if (job === 'carrier') {
    const hanten = 0x1d4675;
    const sash = 0xe89c28;
    const headBand = 0xf5efe0;
    const pant = 0x2e3138;
    const pole = 0x7d5024;
    const basket = 0xd6ae4e;

    addHairAndKnot(head, BASE_HAIR, headBand);
    head.add(0.205, 0.036, 0.205, 0, 0.172, 0, headBand);

    torso.add(0.25, 0.245, 0.158, 0, 0.135, 0, hanten);
    torso.add(0.26, 0.044, 0.172, 0, 0.06, 0, sash);
    torso.add(0.055, 0.2, 0.025, 0, 0.145, 0.084, headBand);
    rUpper.add(0.095, 0.11, 0.095, 0, -0.052, 0, hanten);
    lUpper.add(0.095, 0.11, 0.095, 0, -0.052, 0, hanten);
    rThigh.add(0.105, 0.145, 0.105, 0, -0.072, 0, pant);
    lThigh.add(0.105, 0.145, 0.105, 0, -0.072, 0, pant);
    addWaraji(rShin, lShin, basket);

    // 天秤棒（offset 0.11, 0, 0）
    torso.add(0.042, 0.042, 0.96, 0, 0.275, 0, pole, 'matte', 0, 0.11, 0, 0);

    // 荷籠グループ（積載時に表示切替）
    cargo.add(0.018, 0.22, 0.018, 0, 0.15, 0.4, headBand, 'matte', 0, 0.11, 0, 0);
    cargo.add(0.018, 0.22, 0.018, 0, 0.15, -0.4, headBand, 'matte', 0, 0.11, 0, 0);
    cargo.add(0.22, 0.16, 0.22, 0, 0.02, 0.4, basket, 'matte', 0, 0.11, 0, 0);
    cargo.add(0.22, 0.16, 0.22, 0, 0.02, -0.4, basket, 'matte', 0, 0.11, 0, 0);
    cargo.add(0.18, 0.06, 0.18, 0, 0.11, 0.4, headBand, 'matte', 0, 0.11, 0, 0);
    cargo.add(0.18, 0.06, 0.18, 0, 0.11, -0.4, headBand, 'matte', 0, 0.11, 0, 0);
  } else if (job === 'merchant') {
    // 商人：世界の和中華調に合わせた10色構成
    const indigoApron = 0x2b3e5c; // 1. 紺藍の前掛け
    const ochreKimono = 0xc7923e; // 2. 琥珀黄土の小袖
    const darkSash = 0x4a2f1d; // 3. 焦茶の帯・縁
    const creamWrap = 0xebe3cf; // 4. 生成り白の頭巾・襟
    const abacusWood = 0x8c5a32; // 5. 檜茶の算盤枠
    const coinGold = 0xd9b04a; // 6. 金貨色の巾着・金具
    const hairDark = 0x231d19; // 7. 黒髪
    const strawSandal = 0xb89658; // 8. 藁色の草鞋
    const russetVest = 0x7d3a2c; // 9. 弁柄の羽織ベスト
    const sageHakama = 0x5d7a5e; // 10. 柳緑の袴

    addHairAndKnot(head, hairDark, creamWrap);
    head.add(0.21, 0.048, 0.21, 0, 0.18, 0, creamWrap);
    head.add(0.214, 0.018, 0.214, 0, 0.158, 0, indigoApron);
    head.add(0.052, 0.065, 0.025, 0.032, 0.145, -0.108, creamWrap);

    torso.add(0.248, 0.245, 0.156, 0, 0.135, 0, ochreKimono);
    torso.add(0.258, 0.17, 0.168, 0, 0.165, 0, russetVest);
    torso.add(0.11, 0.09, 0.026, 0, 0.215, 0.08, creamWrap); // 内襟
    torso.add(0.262, 0.044, 0.174, 0, 0.058, 0, darkSash); // 帯
    torso.add(0.205, 0.145, 0.028, 0, -0.01, 0.086, indigoApron); // 前掛け
    torso.add(0.055, 0.058, 0.042, 0.105, 0.04, 0.082, coinGold, 'metal'); // 金貨巾着

    rUpper.add(0.098, 0.118, 0.098, 0, -0.056, 0, ochreKimono);
    lUpper.add(0.098, 0.118, 0.098, 0, -0.056, 0, ochreKimono);
    rLower.add(0.088, 0.055, 0.088, 0, -0.02, 0, creamWrap);
    lLower.add(0.088, 0.055, 0.088, 0, -0.02, 0, creamWrap);

    rThigh.add(0.108, 0.15, 0.108, 0, -0.075, 0, sageHakama);
    lThigh.add(0.108, 0.15, 0.108, 0, -0.075, 0, sageHakama);
    addWaraji(rShin, lShin, strawSandal);

    // 算盤（そろばん）
    rightWeapon.add(0.17, 0.11, 0.028, 0, 0.08, 0.04, abacusWood, 'matte', 0.1);
    rightWeapon.add(0.138, 0.02, 0.034, 0, 0.098, 0.04, darkSash, 'matte', 0.1);
    rightWeapon.add(0.125, 0.018, 0.036, 0, 0.068, 0.04, coinGold, 'metal', 0.1);
    rightWeapon.add(0.125, 0.016, 0.036, 0, 0.118, 0.04, creamWrap, 'matte', 0.1);
  } else if (job === 'recruit') {
    const tunic = 0x6b7280;
    const hakama = 0x374151;
    const straw = 0xc4a65a;

    addHairAndKnot(head, BASE_HAIR, factionHex);
    head.add(0.206, 0.036, 0.206, 0, 0.17, 0, factionHex);
    head.add(0.044, 0.075, 0.022, 0.028, 0.142, -0.108, factionHex);

    torso.add(0.246, 0.245, 0.156, 0, 0.135, 0, tunic);
    torso.add(0.258, 0.044, 0.17, 0, 0.058, 0, factionHex);
    torso.add(0.045, 0.2, 0.022, -0.04, 0.16, 0.084, factionHex);
    torso.add(0.045, 0.2, 0.022, 0.04, 0.16, -0.084, factionHex);

    rUpper.add(0.095, 0.115, 0.095, 0, -0.055, 0, tunic);
    lUpper.add(0.095, 0.115, 0.095, 0, -0.055, 0, tunic);
    rThigh.add(0.108, 0.15, 0.108, 0, -0.075, 0, hakama);
    lThigh.add(0.108, 0.15, 0.108, 0, -0.075, 0, hakama);
    addWaraji(rShin, lShin, straw);
  } else if (job === 'soldier') {
    const lv = Math.max(1, Math.min(3, Math.floor(weaponLevel || 1)));
    const isBowClass = weaponType === 'bow';
    const lacquer = lv === 2 ? 0x1e293b : 0x22252b;
    const steel = 0x9ea7b2;
    const brass = 0xd9b04a;
    const indigo = 0x283b54;
    const redOdoshi = lv === 2 ? 0xc2412d : 0xaa3228;
    const oakWhite = 0x7c5432;

    if (lv >= 3) {
      // === Lv.3 明治時代初期：ケピ軍帽・濃紺軍服・真鍮ボタン・肩章＋銃 ===
      const navy = 0x1d273b;
      const navyDark = 0x121926;
      const leather = 0x4b2e19;
      const woodStock = 0x784824;
      const gunMetal = 0x47505e;
      const bayonetSteel = 0xcbd5e1;

      // ケピ帽（明治初期軍帽）
      head.add(0.205, 0.055, 0.205, 0, 0.19, -0.005, navy, 'matte');
      head.add(0.192, 0.045, 0.192, 0, 0.232, -0.008, navyDark, 'matte');
      head.add(0.21, 0.018, 0.21, 0, 0.175, 0, brass, 'metal'); // 金鉢巻
      head.add(0.175, 0.018, 0.09, 0, 0.168, 0.115, navyDark, 'lacquer'); // つば
      head.add(0.055, 0.036, 0.018, 0, 0.212, 0.105, factionHex, 'lacquer'); // 国色徽章

      // 濃紺軍服（肋骨服・肩章・たすき革帯）
      torso.add(0.248, 0.26, 0.158, 0, 0.132, 0, navy, 'matte');
      torso.add(0.256, 0.038, 0.172, 0, 0.06, 0, leather, 'lacquer'); // 革帯
      torso.add(0.05, 0.036, 0.02, 0, 0.06, 0.09, brass, 'metal'); // バックル
      torso.add(0.028, 0.028, 0.016, 0, 0.205, 0.084, brass, 'metal');
      torso.add(0.028, 0.028, 0.016, 0, 0.15, 0.084, brass, 'metal');
      torso.add(0.028, 0.028, 0.016, 0, 0.102, 0.084, brass, 'metal');
      // 国色サッシュ（肩掛け）
      torso.add(0.046, 0.21, 0.02, -0.055, 0.155, 0.084, factionHex, 'lacquer');
      // 背嚢（ランドセル型バックパック）
      torso.add(0.21, 0.21, 0.085, 0, 0.155, -0.118, leather, 'matte');
      torso.add(0.18, 0.03, 0.092, 0, 0.25, -0.118, brass, 'metal');

      for (const [up, lo] of [
        [rUpper, rLower],
        [lUpper, lLower],
      ]) {
        up.add(0.096, 0.122, 0.096, 0, -0.056, 0, navy, 'matte');
        up.add(0.11, 0.032, 0.11, 0, 0.002, 0, brass, 'metal'); // 肩章
        lo.add(0.086, 0.095, 0.086, 0, -0.045, 0, navy, 'matte');
        lo.add(0.09, 0.022, 0.09, 0, -0.075, 0, factionHex, 'lacquer'); // 袖章
      }

      for (const [th, sh] of [
        [rThigh, rShin],
        [lThigh, lShin],
      ]) {
        th.add(0.108, 0.155, 0.108, 0, -0.075, 0, navyDark, 'matte');
        sh.add(0.094, 0.095, 0.094, 0, -0.068, 0, navy, 'matte'); // ゲートル
        sh.add(0.094, 0.04, 0.142, 0, -0.162, 0.02, leather, 'lacquer'); // 革靴
      }

      if (isBowClass) {
        // 弓兵科 Lv.3：長身狙撃銃（スコープ付き）
        rightWeapon.add(0.046, 0.28, 0.068, 0, 0.06, -0.01, woodStock, 'matte', 1.48); // 銃床
        rightWeapon.add(0.036, 0.34, 0.048, 0, 0.28, 0.015, woodStock, 'matte', 1.48);
        rightWeapon.add(0.028, 0.56, 0.032, 0, 0.58, 0.03, gunMetal, 'metal', 1.48); // 長銃身
        rightWeapon.add(0.034, 0.025, 0.042, 0, 0.48, 0.025, brass, 'metal', 1.48); // 金具
        rightWeapon.add(0.026, 0.16, 0.028, 0, 0.34, 0.072, brass, 'metal', 1.48); // 照準眼鏡
      } else {
        // 剣・槍兵科 Lv.3：歩兵銃（銃剣付き）
        rightWeapon.add(0.048, 0.26, 0.068, 0, 0.05, -0.01, woodStock, 'matte', 1.42);
        rightWeapon.add(0.038, 0.26, 0.046, 0, 0.26, 0.015, woodStock, 'matte', 1.42);
        rightWeapon.add(0.03, 0.42, 0.032, 0, 0.48, 0.028, gunMetal, 'metal', 1.42);
        rightWeapon.add(0.038, 0.026, 0.042, 0, 0.38, 0.022, brass, 'metal', 1.42);
        rightWeapon.add(0.018, 0.2, 0.024, 0, 0.72, 0.046, bayonetSteel, 'metal', 1.42); // 銃剣
      }
    } else {
      // === Lv.1 平安時代 / Lv.2 江戸時代 ===
      head.add(0.195, 0.075, 0.195, 0, 0.165, -0.015, BASE_HAIR, 'matte');
      head.add(0.35, 0.032, 0.35, 0, 0.205, 0, lacquer, 'lacquer');
      head.add(0.27, 0.036, 0.27, 0, 0.236, 0, lacquer, 'lacquer');
      head.add(0.17, 0.032, 0.17, 0, 0.268, 0, lacquer, 'lacquer');
      head.add(0.09, 0.024, 0.09, 0, 0.292, 0, lacquer, 'lacquer');
      head.add(0.068, 0.055, 0.016, 0, 0.228, 0.135, lv === 2 ? brass : factionHex, lv === 2 ? 'metal' : 'lacquer');
      if (lv === 2) {
        // 江戸時代：陣笠の金縁・鉢前立て
        head.add(0.36, 0.016, 0.36, 0, 0.198, 0, brass, 'metal');
      }
      head.add(0.02, 0.085, 0.02, -0.085, 0.11, 0.055, redOdoshi, 'matte');
      head.add(0.02, 0.085, 0.02, 0.085, 0.11, 0.055, redOdoshi, 'matte');

      torso.add(0.24, 0.26, 0.15, 0, 0.13, 0, indigo, 'matte');
      torso.add(0.26, 0.18, 0.175, 0, 0.15, 0, lacquer, 'lacquer');
      torso.add(0.266, 0.024, 0.182, 0, 0.21, 0, lv === 2 ? brass : redOdoshi, lv === 2 ? 'metal' : 'matte');
      torso.add(0.266, 0.024, 0.182, 0, 0.16, 0, redOdoshi, 'matte');
      torso.add(0.266, 0.024, 0.182, 0, 0.11, 0, redOdoshi, 'matte');
      torso.add(0.06, 0.03, 0.016, 0, 0.23, 0.092, steel, 'metal');
      torso.add(0.268, 0.04, 0.186, 0, 0.06, 0, factionHex, 'lacquer');

      torso.add(0.11, 0.09, 0.03, -0.065, 0.0, 0.086, lacquer, 'lacquer');
      torso.add(0.11, 0.09, 0.03, 0.065, 0.0, 0.086, lacquer, 'lacquer');
      torso.add(0.112, 0.024, 0.032, -0.065, -0.035, 0.086, redOdoshi, 'matte');
      torso.add(0.112, 0.024, 0.032, 0.065, -0.035, 0.086, redOdoshi, 'matte');
      torso.add(0.11, 0.09, 0.03, -0.065, 0.0, -0.086, lacquer, 'lacquer');
      torso.add(0.11, 0.09, 0.03, 0.065, 0.0, -0.086, lacquer, 'lacquer');

      // 背指物
      torso.add(0.03, 0.62, 0.03, 0, 0.36, -0.125, oakWhite, 'matte');
      torso.add(0.18, 0.028, 0.028, 0.09, 0.65, -0.125, oakWhite, 'matte');
      torso.add(0.18, 0.28, 0.022, 0.09, 0.5, -0.125, factionHex, 'lacquer');
      torso.add(0.185, 0.028, 0.026, 0.09, 0.36, -0.125, lv === 2 ? brass : redOdoshi, lv === 2 ? 'metal' : 'matte');

      for (const [up, lo] of [
        [rUpper, rLower],
        [lUpper, lLower],
      ]) {
        up.add(0.092, 0.12, 0.092, 0, -0.055, 0, indigo, 'matte');
        up.add(0.112, 0.04, 0.112, 0, -0.005, 0, lacquer, 'lacquer');
        up.add(0.114, 0.018, 0.114, 0, -0.025, 0, redOdoshi, 'matte');
        lo.add(0.086, 0.095, 0.086, 0, -0.045, 0, lacquer, 'lacquer');
        lo.add(0.09, 0.02, 0.09, 0, -0.025, 0, steel, 'metal');
      }

      for (const [th, sh] of [
        [rThigh, rShin],
        [lThigh, lShin],
      ]) {
        th.add(0.108, 0.155, 0.108, 0, -0.075, 0, indigo, 'matte');
        sh.add(0.098, 0.095, 0.046, 0, -0.068, 0.038, lacquer, 'lacquer');
        sh.add(0.092, 0.036, 0.138, 0, -0.162, 0.02, oakWhite, 'matte');
      }

      if (isBowClass) {
        // 弓兵科：Lv.1 和弓 / Lv.2 重藤弓（籐巻・金装飾）
        const bowWood = lv === 2 ? 0x5c1f1a : oakWhite;
        rightWeapon.add(0.034, 0.56, 0.04, 0, 0.22, 0.04, bowWood, lv === 2 ? 'lacquer' : 'matte', 0.05);
        rightWeapon.add(0.03, 0.22, 0.036, 0, 0.58, 0.0, bowWood, lv === 2 ? 'lacquer' : 'matte', 0.05);
        rightWeapon.add(0.03, 0.22, 0.036, 0, -0.12, 0.0, bowWood, lv === 2 ? 'lacquer' : 'matte', 0.05);
        if (lv === 2) {
          rightWeapon.add(0.042, 0.04, 0.048, 0, 0.42, 0.04, brass, 'metal', 0.05);
          rightWeapon.add(0.042, 0.04, 0.048, 0, 0.04, 0.04, brass, 'metal', 0.05);
        }
        rightWeapon.add(0.012, 0.86, 0.012, 0, 0.24, -0.055, steel, 'metal', 0.05);
      } else if (lv === 2) {
        // 剣・槍兵科 Lv.2（江戸時代）：長槍
        rightWeapon.add(0.032, 1.04, 0.032, 0, 0.26, 0, oakWhite, 'matte', 0.24);
        rightWeapon.add(0.038, 0.06, 0.038, 0, -0.26, 0, steel, 'metal', 0.24);
        rightWeapon.add(0.046, 0.08, 0.046, 0, 0.78, 0, brass, 'metal', 0.24);
        rightWeapon.add(0.05, 0.2, 0.022, 0, 0.92, 0, steel, 'metal', 0.24);
        rightWeapon.add(0.028, 0.07, 0.018, 0, 1.04, 0, steel, 'metal', 0.24);
      } else {
        // 剣・槍兵科 Lv.1（平安時代）：剣（直刀）
        rightWeapon.add(0.032, 0.18, 0.032, 0, 0.02, 0, oakWhite, 'matte', 0.32);
        rightWeapon.add(0.088, 0.026, 0.088, 0, 0.12, 0, factionHex, 'lacquer', 0.32);
        rightWeapon.add(0.028, 0.56, 0.056, 0, 0.41, 0.01, steel, 'metal', 0.32);
        rightWeapon.add(0.022, 0.09, 0.038, 0, 0.72, 0.015, steel, 'metal', 0.32);
      }
    }
  } else {
    // 無職
    const cloth = 0xb8ad94;
    const patch = 0x856e52;
    const dirt = 0x594d3d;
    const straw = 0xc4a65a;
    const darkCloth = 0x9a8f7a;
    const tie = 0x6e5c45;

    addHairAndKnot(head, BASE_HAIR, tie);
    torso.add(0.245, 0.22, 0.155, 0, 0.145, 0, cloth);
    torso.add(0.105, 0.09, 0.165, 0.075, 0.21, 0, patch);
    torso.add(0.1, 0.07, 0.02, -0.06, 0.095, 0.072, dirt);
    torso.add(0.256, 0.045, 0.166, 0, 0.055, 0, straw);
    torso.add(0.04, 0.08, 0.025, 0.06, 0.015, 0.085, straw);
    torso.add(0.11, 0.08, 0.158, -0.065, 0.0, 0, darkCloth);
    torso.add(0.09, 0.06, 0.156, 0.07, 0.012, 0, patch);
    torso.add(0.07, 0.04, 0.158, 0.005, -0.015, 0, dirt);

    rUpper.add(0.095, 0.115, 0.095, 0, -0.055, 0, cloth);
    rUpper.add(0.098, 0.032, 0.098, 0, -0.105, 0, dirt);
    lUpper.add(0.095, 0.11, 0.095, 0, -0.052, 0, darkCloth);
    lUpper.add(0.099, 0.045, 0.055, 0, -0.035, 0.025, patch);

    rThigh.add(0.105, 0.11, 0.105, 0, -0.05, 0, cloth);
    lThigh.add(0.105, 0.095, 0.105, 0, -0.044, 0, patch);
    rThigh.add(0.108, 0.03, 0.108, 0, -0.095, 0, dirt);
    addWaraji(rShin, lShin, straw);
  }

  return {
    head: head.finalize(),
    torso: torso.finalize(),
    rUpper: rUpper.finalize(),
    rLower: rLower.finalize(),
    lUpper: lUpper.finalize(),
    lLower: lLower.finalize(),
    rThigh: rThigh.finalize(),
    rShin: rShin.finalize(),
    lThigh: lThigh.finalize(),
    lShin: lShin.finalize(),
    rightWeapon: rightWeapon.finalize(),
    cargo: cargo.finalize(),
  };
}

function getOutfitTemplate(
  job: HumanJob,
  factionHex: number,
  weaponType: WeaponType,
  weaponLevel = 1
): OutfitTemplate {
  const needsFaction = job === 'recruit' || job === 'soldier';
  const needsWeapon = job === 'soldier';
  const normWeapon = weaponType === 'bow' ? 'bow' : 'sword';
  const clampedLv = Math.max(1, Math.min(3, Math.floor(weaponLevel || 1)));
  const key = `${job}_${needsFaction ? factionHex : 0}_${needsWeapon ? `${normWeapon}_lv${clampedLv}` : 'none'}`;
  let tpl = outfitTemplateCache.get(key);
  if (!tpl) {
    tpl = buildOutfitTemplate(job, factionHex, normWeapon, clampedLv);
    outfitTemplateCache.set(key, tpl);
  }
  return tpl;
}

export function createHumanRig(
  initialJob: HumanJob = 'unemployed',
  initialFactionHex = 0xeab308,
  initialWeapon: WeaponType = 'sword',
  initialWeaponLevel = 1
): HumanRig {
  const root = new THREE.Group();
  root.name = 'human_rig';

  const baseGeos = getBaseSkeletonGeos();

  // === 固定の骨格階層（全職業共通） ===
  const body = new THREE.Group();
  body.position.set(0, 0.34, 0);
  root.add(body);

  const hitbox = new THREE.Mesh(SHARED_HITBOX_GEO, SHARED_HITBOX_MAT);
  hitbox.position.set(0, 0.14, 0);
  hitbox.name = 'human_hitbox';
  hitbox.userData.isSharedHumanTemplate = true;
  body.add(hitbox);

  const torso = new THREE.Group();
  body.add(torso);
  attachPartSpecs(torso, baseGeos.torso, true, true);

  const neck = new THREE.Group();
  neck.position.set(0, 0.26, 0);
  torso.add(neck);

  const head = new THREE.Group();
  head.position.set(0, 0.02, 0);
  neck.add(head);
  attachPartSpecs(head, baseGeos.head, true, true);

  const makeArm = (side: -1 | 1) => {
    const shoulder = new THREE.Group();
    shoulder.position.set(side * 0.155, 0.23, 0);
    torso.add(shoulder);
    attachPartSpecs(shoulder, baseGeos.armUpper, true, false);

    const elbow = new THREE.Group();
    elbow.position.set(0, -0.12, 0);
    shoulder.add(elbow);
    attachPartSpecs(elbow, baseGeos.armLower, false, false);

    const handSocket = new THREE.Group();
    handSocket.position.set(0, -0.115, 0.025);
    handSocket.name = side === 1 ? 'left_hand_socket' : 'right_hand_socket';
    elbow.add(handSocket);

    const outfitUpper = new THREE.Group();
    shoulder.add(outfitUpper);
    const outfitLower = new THREE.Group();
    elbow.add(outfitLower);
    return { shoulder, elbow, handSocket, outfitUpper, outfitLower };
  };

  const rightArm = makeArm(-1);
  const leftArm = makeArm(1);

  const makeLeg = (side: -1 | 1) => {
    const hip = new THREE.Group();
    hip.position.set(side * 0.06, 0, 0);
    body.add(hip);
    attachPartSpecs(hip, baseGeos.legThigh, true, true);

    const knee = new THREE.Group();
    knee.position.set(0, -0.16, 0);
    hip.add(knee);
    attachPartSpecs(knee, baseGeos.legShin, true, true);

    const outfitThigh = new THREE.Group();
    hip.add(outfitThigh);
    const outfitShin = new THREE.Group();
    knee.add(outfitShin);
    return { hip, knee, outfitThigh, outfitShin };
  };

  const rightLeg = makeLeg(-1);
  const leftLeg = makeLeg(1);

  const outfitHead = new THREE.Group();
  head.add(outfitHead);
  const outfitTorso = new THREE.Group();
  torso.add(outfitTorso);

  let currentJob: HumanJob = initialJob;
  let currentWeaponType: WeaponType = initialWeapon;
  let currentWeaponLevel = Math.max(1, Math.min(3, Math.floor(initialWeaponLevel || 1)));
  let currentHeadYaw = 0;
  let cargoGroupRef: THREE.Group | null = null;
  let isCarrying = false;

  const clearOutfit = () => {
    clearGroupDeep(outfitHead);
    clearGroupDeep(outfitTorso);
    clearGroupDeep(rightArm.outfitUpper);
    clearGroupDeep(rightArm.outfitLower);
    clearGroupDeep(leftArm.outfitUpper);
    clearGroupDeep(leftArm.outfitLower);
    clearGroupDeep(rightLeg.outfitThigh);
    clearGroupDeep(rightLeg.outfitShin);
    clearGroupDeep(leftLeg.outfitThigh);
    clearGroupDeep(leftLeg.outfitShin);
    clearGroupDeep(rightArm.handSocket);
    clearGroupDeep(leftArm.handSocket);
    cargoGroupRef = null;
  };

  const setJob = (
    job: HumanJob,
    factionHex = 0xeab308,
    weaponType: WeaponType = 'sword',
    weaponLevel = 1
  ) => {
    currentJob = job;
    currentWeaponType = weaponType;
    currentWeaponLevel = Math.max(1, Math.min(3, Math.floor(weaponLevel || 1)));
    clearOutfit();

    const tpl = getOutfitTemplate(job, factionHex, weaponType, currentWeaponLevel);
    attachPartSpecs(outfitHead, tpl.head, true, true);
    attachPartSpecs(outfitTorso, tpl.torso, true, true);
    attachPartSpecs(rightArm.outfitUpper, tpl.rUpper, true, false);
    attachPartSpecs(rightArm.outfitLower, tpl.rLower, false, false);
    attachPartSpecs(leftArm.outfitUpper, tpl.lUpper, true, false);
    attachPartSpecs(leftArm.outfitLower, tpl.lLower, false, false);
    attachPartSpecs(rightLeg.outfitThigh, tpl.rThigh, true, true);
    attachPartSpecs(rightLeg.outfitShin, tpl.rShin, true, true);
    attachPartSpecs(leftLeg.outfitThigh, tpl.lThigh, true, true);
    attachPartSpecs(leftLeg.outfitShin, tpl.lShin, true, true);
    if (tpl.rightWeapon.length > 0) {
      attachPartSpecs(rightArm.handSocket, tpl.rightWeapon, false, false);
    }
    if (tpl.cargo.length > 0) {
      const cg = new THREE.Group();
      attachPartSpecs(cg, tpl.cargo, false, false);
      cg.visible = isCarrying;
      outfitTorso.add(cg);
      cargoGroupRef = cg;
    }
  };

  const setCarrying = (carrying: boolean) => {
    isCarrying = carrying;
    if (cargoGroupRef) {
      cargoGroupRef.visible = carrying;
    }
  };

  const setHeadYaw = (radians: number) => {
    currentHeadYaw = THREE.MathUtils.clamp(radians, -HEAD_MAX_YAW_RAD, HEAD_MAX_YAW_RAD);
    neck.rotation.y = currentHeadYaw;
  };

  const equipRight = (object: THREE.Object3D | null) => {
    clearGroupDeep(rightArm.handSocket);
    if (object) rightArm.handSocket.add(object);
  };

  const equipLeft = (object: THREE.Object3D | null) => {
    clearGroupDeep(leftArm.handSocket);
    if (object) leftArm.handSocket.add(object);
  };

  const resetPose = () => {
    body.position.set(0, 0.34, 0);
    body.rotation.set(0, 0, 0);
    torso.rotation.set(0, 0, 0);
    rightArm.shoulder.rotation.set(0, 0, 0);
    rightArm.elbow.rotation.set(0, 0, 0);
    leftArm.shoulder.rotation.set(0, 0, 0);
    leftArm.elbow.rotation.set(0, 0, 0);
    rightLeg.hip.rotation.set(0, 0, 0);
    rightLeg.knee.rotation.set(0, 0, 0);
    leftLeg.hip.rotation.set(0, 0, 0);
    leftLeg.knee.rotation.set(0, 0, 0);
  };

  const updateMotion = (_dt: number, motion: HumanMotion, timePhase: number) => {
    if (skipRigMotionFlag) return;
    if (motion === 'sleep') {
      const breath = Math.sin(timePhase * 0.65);
      body.position.set(0, 0.11, 0);
      body.rotation.set(-Math.PI / 2, 0, 0);
      torso.rotation.set(0, 0, 0);
      neck.rotation.set(0, breath * 0.04, 0);
      leftLeg.hip.rotation.set(0.04, 0, 0.08);
      leftLeg.knee.rotation.set(0.08, 0, 0);
      rightLeg.hip.rotation.set(0.04, 0, -0.08);
      rightLeg.knee.rotation.set(0.08, 0, 0);
      leftArm.shoulder.rotation.set(0, 0, 0.18 + breath * 0.02);
      leftArm.elbow.rotation.set(-0.08, 0, 0);
      rightArm.shoulder.rotation.set(0, 0, -0.18 - breath * 0.02);
      rightArm.elbow.rotation.set(-0.08, 0, 0);
      return;
    }

    body.rotation.set(0, 0, 0);

    if (motion === 'walk' || motion === 'carry') {
      const swing = Math.sin(timePhase);
      const bounce = Math.abs(Math.cos(timePhase)) * 0.025;
      body.position.y = 0.34 + bounce;
      torso.rotation.set(motion === 'carry' ? 0.12 : 0.06, swing * 0.05, 0);

      leftLeg.hip.rotation.x = swing * 0.52;
      leftLeg.knee.rotation.x = Math.max(0, -swing) * 0.55;
      rightLeg.hip.rotation.x = -swing * 0.52;
      rightLeg.knee.rotation.x = Math.max(0, swing) * 0.55;

      if (motion === 'carry') {
        leftArm.shoulder.rotation.set(-0.22, 0, 0.18);
        leftArm.elbow.rotation.set(-0.52, 0, 0);
        rightArm.shoulder.rotation.set(-0.85, 0, -0.1);
        rightArm.elbow.rotation.set(-0.68, 0, 0);
      } else if (currentJob === 'soldier') {
        leftArm.shoulder.rotation.x = -swing * 0.38;
        leftArm.elbow.rotation.x = -0.22;
        rightArm.shoulder.rotation.x = -0.35 - swing * 0.14;
        rightArm.elbow.rotation.x = -0.32;
      } else {
        leftArm.shoulder.rotation.x = -swing * 0.44;
        leftArm.elbow.rotation.x = -0.22 - Math.max(0, swing) * 0.25;
        rightArm.shoulder.rotation.x = swing * 0.44;
        rightArm.elbow.rotation.x = -0.22 - Math.max(0, -swing) * 0.25;
      }
    } else if (motion === 'chop') {
      const swing = Math.sin(timePhase * 1.65);
      body.position.y = 0.34 - Math.abs(swing) * 0.025;
      torso.rotation.set(0.14, swing * 0.42, 0);
      leftLeg.hip.rotation.x = -0.18;
      leftLeg.knee.rotation.x = 0.14;
      rightLeg.hip.rotation.x = 0.16;
      rightLeg.knee.rotation.x = 0.1;
      rightArm.shoulder.rotation.set(-1.05, -0.55 + swing * 1.05, -0.35);
      rightArm.elbow.rotation.set(-0.28, 0, -0.15);
      leftArm.shoulder.rotation.set(-0.92, -0.25 + swing * 0.85, 0.28);
      leftArm.elbow.rotation.set(-0.45, 0, 0);
    } else if (motion === 'farm' || motion === 'mine') {
      const s = Math.sin(timePhase * 1.45);
      const strike = Math.max(0, s);
      body.position.y = 0.34 - strike * 0.045;
      const lean = motion === 'farm' ? 0.32 : 0.24;
      torso.rotation.set(lean + strike * 0.22, 0, 0);
      leftLeg.hip.rotation.x = -0.16;
      leftLeg.knee.rotation.x = 0.16;
      rightLeg.hip.rotation.x = 0.14;
      rightLeg.knee.rotation.x = 0.1;
      rightArm.shoulder.rotation.set(-1.35 + strike * 1.55, 0, -0.1);
      rightArm.elbow.rotation.set(-0.45 + strike * 0.25, 0, 0);
      leftArm.shoulder.rotation.set(-0.95 + strike * 1.05, 0, 0.25);
      leftArm.elbow.rotation.set(-0.55, 0, 0);
    } else if (motion === 'attack_sword') {
      const p = Math.sin(timePhase * 3.0);
      body.position.y = 0.34;
      torso.rotation.set(0.14, p * 0.42, 0);
      leftLeg.hip.rotation.x = -0.22;
      rightLeg.hip.rotation.x = 0.22;
      leftLeg.knee.rotation.x = 0.15;
      rightLeg.knee.rotation.x = 0.12;
      rightArm.shoulder.rotation.set(-1.1 + p * 0.65, -0.3 + p * 0.6, -0.25);
      rightArm.elbow.rotation.set(-0.2, 0, 0);
      leftArm.shoulder.rotation.set(-0.35, 0, 0.25);
      leftArm.elbow.rotation.set(-0.4, 0, 0);
    } else if (motion === 'attack_spear') {
      const thrust = Math.max(0, Math.sin(timePhase * 2.6));
      body.position.y = 0.34;
      torso.rotation.set(0.12 + thrust * 0.12, -0.18 + thrust * 0.16, 0);
      leftLeg.hip.rotation.x = -0.28;
      rightLeg.hip.rotation.x = 0.26;
      leftLeg.knee.rotation.x = 0.2;
      rightLeg.knee.rotation.x = 0.1;
      rightArm.shoulder.rotation.set(-1.35 + thrust * 0.18, 0, -0.05);
      rightArm.elbow.rotation.set(-0.18, 0, 0);
      leftArm.shoulder.rotation.set(-0.85, 0, 0.32);
      leftArm.elbow.rotation.set(-0.5, 0, 0);
    } else if (motion === 'attack_bow') {
      const pull = Math.max(0, Math.sin(timePhase * 1.8));
      body.position.y = 0.34;
      torso.rotation.set(0.02, -0.35, 0);
      leftLeg.hip.rotation.x = -0.12;
      rightLeg.hip.rotation.x = 0.12;
      rightArm.shoulder.rotation.set(-1.42, 0.15, 0);
      rightArm.elbow.rotation.set(-0.08, 0, 0);
      leftArm.shoulder.rotation.set(-1.15, -0.25, 0.15);
      leftArm.elbow.rotation.set(-0.55 - pull * 0.65, 0, 0);
    } else if (motion === 'attack_gun') {
      const kick = Math.max(0, Math.sin(timePhase * 4.5)) * 0.14;
      body.position.y = 0.34;
      torso.rotation.set(-kick * 0.4, -0.22, 0);
      leftLeg.hip.rotation.x = -0.18;
      rightLeg.hip.rotation.x = 0.18;
      rightArm.shoulder.rotation.set(-1.38 - kick, 0.08, -0.04);
      rightArm.elbow.rotation.set(-0.22, 0, 0);
      leftArm.shoulder.rotation.set(-1.28 - kick * 0.6, -0.22, 0.18);
      leftArm.elbow.rotation.set(-0.35, 0, 0);
    } else if (motion === 'attention') {
      const breath = Math.sin(timePhase);
      body.position.y = 0.34 + breath * 0.008;
      torso.rotation.set(0, 0, 0);
      leftLeg.hip.rotation.x = 0;
      leftLeg.knee.rotation.x = 0;
      rightLeg.hip.rotation.x = 0;
      rightLeg.knee.rotation.x = 0;
      leftArm.shoulder.rotation.set(0, 0, 0.06);
      leftArm.elbow.rotation.set(-0.14, 0, 0);
      rightArm.shoulder.rotation.set(-0.32, 0, -0.05);
      rightArm.elbow.rotation.set(-0.28 + breath * 0.03, 0, 0);
    } else {
      const breath = Math.sin(timePhase);
      body.position.y = 0.34 + breath * 0.008;
      torso.rotation.set(0, 0, 0);
      leftLeg.hip.rotation.x = 0;
      leftLeg.knee.rotation.x = 0;
      rightLeg.hip.rotation.x = 0;
      rightLeg.knee.rotation.x = 0;
      leftArm.shoulder.rotation.set(breath * 0.04, 0, 0.06);
      leftArm.elbow.rotation.set(-0.12, 0, 0);
      rightArm.shoulder.rotation.set(-breath * 0.04, 0, -0.06);
      rightArm.elbow.rotation.set(-0.12, 0, 0);
    }
  };

  setJob(initialJob, initialFactionHex, initialWeapon, initialWeaponLevel);
  updateMotion(0, initialJob === 'soldier' ? 'attention' : 'idle', 0);

  return {
    root,
    hitbox,
    joints: {
      body,
      torso,
      neck,
      head,
      leftShoulder: leftArm.shoulder,
      leftElbow: leftArm.elbow,
      leftHandSocket: leftArm.handSocket,
      rightShoulder: rightArm.shoulder,
      rightElbow: rightArm.elbow,
      rightHandSocket: rightArm.handSocket,
      leftHip: leftLeg.hip,
      leftKnee: leftLeg.knee,
      rightHip: rightLeg.hip,
      rightKnee: rightLeg.knee,
    },
    getJob: () => currentJob,
    getWeaponType: () => currentWeaponType,
    getWeaponLevel: () => currentWeaponLevel,
    setJob,
    setCarrying,
    setHeadYaw,
    getHeadYaw: () => currentHeadYaw,
    equipRight,
    equipLeft,
    resetPose,
    updateMotion,
    setAtmosphereTint: (skyColor: THREE.Color, weight: number) => {
      setSharedHumanAtmosphereTint(skyColor, weight);
    },
    dispose: () => {
      clearOutfit();
      clearGroupDeep(root);
    },
  };
}

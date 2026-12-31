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
  getEra: () => number;
  setJob: (job: HumanJob, factionHex?: number, weaponType?: WeaponType, weaponLevel?: number, era?: number) => void;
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

/** 原始時代用のざんばら長髪＋縄鉢巻・骨角髪飾り（江戸風の髷を結わない） */
function addPrimitiveWildHair(c: SlotPartCollector, hairColor: number, cordColor: number, withBonePin = false): void {
  c.add(0.212, 0.07, 0.212, 0, 0.196, -0.008, hairColor);
  c.add(0.218, 0.145, 0.078, 0, 0.11, -0.082, hairColor);
  c.add(0.065, 0.13, 0.055, -0.094, 0.125, -0.02, hairColor);
  c.add(0.065, 0.13, 0.055, 0.094, 0.125, -0.02, hairColor);
  c.add(0.216, 0.024, 0.216, 0, 0.17, 0, cordColor);
  if (withBonePin) {
    c.add(0.26, 0.022, 0.022, 0, 0.215, -0.05, 0xe7dfd0);
  }
}

/** 原始時代用の素肌＋片肩掛け獣皮＆獣皮腰巻き（袖やズボン・草履はなく裸足） */
function addPrimitivePeltBody(
  torso: SlotPartCollector,
  rThigh: SlotPartCollector,
  lThigh: SlotPartCollector,
  peltHex: number,
  darkHideHex: number,
  cordHex: number
): void {
  // 腰巻き（獣皮）と縄帯（素肌の上半身を露出）
  torso.add(0.244, 0.095, 0.156, 0, 0.045, 0, peltHex);
  torso.add(0.252, 0.03, 0.164, 0, 0.082, 0, cordHex);
  // 片肩から斜めに掛けた毛皮タスキ＋骨牙の首飾り
  torso.add(0.095, 0.19, 0.156, -0.055, 0.165, 0, darkHideHex);
  torso.add(0.075, 0.026, 0.024, 0, 0.228, 0.074, 0xe7dfd0);
  rThigh.add(0.102, 0.075, 0.102, 0, -0.038, 0, peltHex);
  lThigh.add(0.102, 0.065, 0.102, 0, -0.032, 0, darkHideHex);
}

/** 石器時代（縄文・仰韶風）の袖なし麻貫頭衣＋勾玉首飾り */
function addStoneAgeHempTunic(
  head: SlotPartCollector,
  torso: SlotPartCollector,
  rThigh: SlotPartCollector,
  lThigh: SlotPartCollector,
  rShin: SlotPartCollector,
  lShin: SlotPartCollector,
  tunicHex: number,
  cordHex: number,
  jadeAccent = true
): void {
  addPrimitiveWildHair(head, BASE_HAIR, cordHex, true);
  torso.add(0.246, 0.238, 0.154, 0, 0.132, 0, tunicHex);
  torso.add(0.254, 0.036, 0.164, 0, 0.062, 0, cordHex);
  if (jadeAccent) {
    // 翡翠・骨玉の胸飾り
    torso.add(0.038, 0.044, 0.026, 0, 0.21, 0.08, 0x4ade80);
  }
  rThigh.add(0.102, 0.088, 0.102, 0, -0.044, 0, tunicHex);
  lThigh.add(0.102, 0.088, 0.102, 0, -0.044, 0, tunicHex);
  addWaraji(rShin, lShin, cordHex);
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
  weaponLevel = 1,
  era = 0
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

  // 時代に応じた民間人カラー・道具金属グレード（2:青銅 3:鍛鉄 4:古代鋼 5:中世鋼）
  const eCivToolMat: FinishKind = era >= 2 ? 'metal' : 'matte';
  const eCivToolHead = era === 0 ? 0x5c4028 : era === 1 ? 0x8b95a1 : era === 2 ? 0x438a76 : era === 3 ? 0x94a3b8 : era === 4 ? 0xcbd5e1 : 0xe2e8f0;
  const eCivTrim = era === 0 ? 0x5c3d24 : era === 1 ? 0xa38452 : era === 2 ? 0x3b7d6b : era === 3 ? 0x475569 : era === 4 ? 0xb91c1c : 0xd9b04a;

  if (job === 'farmer') {
    const wood = 0x6b411f;
    if (era === 0) {
      // 原始農夫：素肌に獣皮腰巻き＋先端を焼いた木の掘り棒（鍬の鉄刃は存在しない）
      addPrimitiveWildHair(head, BASE_HAIR, 0x8c6438);
      addPrimitivePeltBody(torso, rThigh, lThigh, 0x7c5432, 0x4e331d, 0xa88454);
      rightWeapon.add(0.038, 0.76, 0.038, 0, 0.16, 0, wood, 'matte', 0.25);
      rightWeapon.add(0.026, 0.14, 0.026, 0, 0.58, 0.09, 0x291d14, 'matte', 0.25);
    } else if (era === 1) {
      // 石器農夫：袖なし麻貫頭衣＋藤蔓で括った磨製石鍬
      addStoneAgeHempTunic(head, torso, rThigh, lThigh, rShin, lShin, 0x8f7e63, 0x5c4934);
      rightWeapon.add(0.036, 0.66, 0.036, 0, 0.14, 0, wood, 'matte', 0.32);
      rightWeapon.add(0.11, 0.05, 0.16, 0, 0.45, 0.08, eCivToolHead, 'matte', 0.32);
    } else {
      const strawHat = era === 2 ? 0xd9b86c : era >= 4 ? 0xeab308 : 0xf2d062;
      const hatShade = 0xb88d2c;
      const indigo = era === 2 ? 0x2f6b5f : era === 3 ? 0x26544d : era === 4 ? 0x1e3a5f : 0x1d3549;
      const trouser = era >= 3 ? 0x1f2937 : 0x3b352c;

      if (era === 4) {
        // 古代：庶民の折烏帽子
        head.add(0.17, 0.12, 0.19, 0, 0.23, -0.01, 0x1e2028);
        head.add(0.206, 0.026, 0.206, 0, 0.175, 0, 0x1e2028);
      } else {
        head.add(0.38, 0.03, 0.38, 0, 0.21, 0, strawHat);
        head.add(0.26, 0.04, 0.26, 0, 0.24, 0, strawHat);
        head.add(0.15, 0.04, 0.15, 0, 0.275, 0, hatShade);
      }
      torso.add(0.246, 0.24, 0.156, 0, 0.135, 0, indigo);
      torso.add(0.256, 0.042, 0.168, 0, 0.055, 0, eCivTrim, era >= 4 ? 'lacquer' : 'matte');
      rUpper.add(0.096, 0.115, 0.096, 0, -0.055, 0, indigo);
      lUpper.add(0.096, 0.115, 0.096, 0, -0.055, 0, indigo);
      rThigh.add(0.106, 0.145, 0.106, 0, -0.072, 0, trouser);
      lThigh.add(0.106, 0.145, 0.106, 0, -0.072, 0, trouser);
      addWaraji(rShin, lShin, hatShade);

      rightWeapon.add(0.036, 0.68, 0.036, 0, 0.14, 0, wood, 'matte', 0.32);
      rightWeapon.add(0.14, 0.04, 0.19, 0, 0.46, 0.09, eCivToolHead, eCivToolMat, 0.32);
      rightWeapon.add(0.14, 0.09, 0.032, 0, 0.42, 0.175, eCivToolHead, eCivToolMat, 0.32);
    }
  } else if (job === 'lumberjack') {
    const wood = 0x8c592a;
    if (era === 0) {
      // 原始木こり：獣皮の肩衣＋握り打製石斧（荒く割った石塊を木の枝に縛り付けた斧）
      addPrimitiveWildHair(head, BASE_HAIR, 0x6e4726, true);
      addPrimitivePeltBody(torso, rThigh, lThigh, 0x6b4423, 0x3f2714, 0x9c7444);
      rightWeapon.add(0.044, 0.48, 0.044, 0, 0.14, 0, wood, 'matte', 0.22);
      rightWeapon.add(0.072, 0.13, 0.15, 0, 0.36, 0.05, 0x6b7280, 'matte', 0.22);
    } else if (era === 1) {
      // 石器木こり：樹皮編みの貫頭衣＋磨製石斧
      addStoneAgeHempTunic(head, torso, rThigh, lThigh, rShin, lShin, 0x785a3c, 0xc9a978, false);
      rightWeapon.add(0.04, 0.56, 0.04, 0, 0.14, 0, wood, 'matte', 0.24);
      rightWeapon.add(0.06, 0.14, 0.15, 0, 0.39, 0.06, eCivToolHead, 'matte', 0.24);
    } else {
      const coat = era === 2 ? 0x7a4326 : era >= 4 ? 0x991b1b : 0x8a381d;
      const vest = era >= 3 ? 0x1e293b : 0x283825;
      const band = era >= 4 ? 0xeab308 : 0xf5efe0;
      const pant = 0x2a2722;

      addHairAndKnot(head, BASE_HAIR, band);
      head.add(0.205, 0.036, 0.205, 0, 0.17, 0, band);
      torso.add(0.252, 0.245, 0.16, 0, 0.132, 0, coat);
      torso.add(0.264, 0.16, 0.172, 0, 0.17, 0, vest);
      torso.add(0.266, 0.044, 0.176, 0, 0.058, 0, eCivTrim, era >= 4 ? 'lacquer' : 'matte');
      rUpper.add(0.098, 0.118, 0.098, 0, -0.056, 0, coat);
      lUpper.add(0.098, 0.118, 0.098, 0, -0.056, 0, coat);
      rThigh.add(0.108, 0.15, 0.108, 0, -0.075, 0, pant);
      lThigh.add(0.108, 0.15, 0.108, 0, -0.075, 0, pant);
      addWaraji(rShin, lShin, wood);

      rightWeapon.add(0.038, 0.62, 0.038, 0, 0.14, 0, wood, 'matte', 0.24);
      rightWeapon.add(0.055, 0.16, 0.16, 0, 0.4, 0.06, eCivToolHead, eCivToolMat, 0.24);
      rightWeapon.add(0.032, 0.2, 0.075, 0, 0.4, 0.145, eCivToolHead, eCivToolMat, 0.24);
    }
  } else if (job === 'miner') {
    const wood = 0x9a7346;
    if (era === 0) {
      // 原始採掘者：獣皮前掛け＋鹿角の掘り具（白い枝角のピック）
      addPrimitiveWildHair(head, BASE_HAIR, 0x785634, true);
      addPrimitivePeltBody(torso, rThigh, lThigh, 0x5c4736, 0x3b2b1e, 0x8a6a43);
      rightWeapon.add(0.036, 0.54, 0.036, 0, 0.14, 0, wood, 'matte', 0.26);
      rightWeapon.add(0.048, 0.055, 0.26, 0, 0.39, 0.04, 0xe7dfd0, 'matte', 0.26);
      rightWeapon.add(0.036, 0.08, 0.06, 0, 0.35, 0.16, 0xe7dfd0, 'matte', 0.26);
    } else if (era === 1) {
      // 石器石工：麻貫頭衣＋革前掛け＋丸石の石槌
      addStoneAgeHempTunic(head, torso, rThigh, lThigh, rShin, lShin, 0x6b6356, 0x4b3826, false);
      torso.add(0.19, 0.19, 0.028, 0, 0.085, 0.084, 0x6e4223);
      rightWeapon.add(0.038, 0.56, 0.038, 0, 0.14, 0, wood, 'matte', 0.26);
      rightWeapon.add(0.095, 0.095, 0.22, 0, 0.4, 0, 0x7c858e, 'matte', 0.26);
    } else {
      const towel = era >= 4 ? 0xd97706 : 0xebe6da;
      const shirt = era >= 3 ? 0x334155 : 0x4b5563;
      const leather = era >= 4 ? 0x7c2d12 : 0x8a5229;
      const strap = 0x523118;

      head.add(0.205, 0.072, 0.205, 0, 0.195, -0.004, towel);
      head.add(0.208, 0.042, 0.06, 0, 0.15, -0.088, towel);
      head.add(0.21, 0.022, 0.21, 0, 0.168, 0, eCivTrim);

      torso.add(0.246, 0.25, 0.155, 0, 0.135, 0, shirt);
      torso.add(0.2, 0.22, 0.032, 0, 0.085, 0.086, leather);
      torso.add(0.258, 0.038, 0.172, 0, 0.062, 0, eCivTrim);
      torso.add(0.04, 0.14, 0.022, -0.065, 0.21, 0.082, strap);
      torso.add(0.04, 0.14, 0.022, 0.065, 0.21, 0.082, strap);

      rUpper.add(0.095, 0.115, 0.095, 0, -0.055, 0, shirt);
      lUpper.add(0.095, 0.115, 0.095, 0, -0.055, 0, shirt);
      rThigh.add(0.106, 0.148, 0.106, 0, -0.072, 0, shirt);
      lThigh.add(0.106, 0.148, 0.106, 0, -0.072, 0, shirt);
      addWaraji(rShin, lShin, strap);

      rightWeapon.add(0.036, 0.6, 0.036, 0, 0.14, 0, wood, 'matte', 0.26);
      rightWeapon.add(0.055, 0.065, 0.34, 0, 0.42, 0, eCivToolHead, eCivToolMat, 0.26);
      rightWeapon.add(0.038, 0.05, 0.1, 0, 0.39, 0.19, eCivToolHead, eCivToolMat, 0.26);
      rightWeapon.add(0.038, 0.05, 0.1, 0, 0.39, -0.19, eCivToolHead, eCivToolMat, 0.26);
    }
  } else if (job === 'fisherman') {
    const poleWood = 0x8f6233;
    if (era === 0) {
      // 原始漁師：獣皮腰衣＋骨角の返し付き銛（もり）
      addPrimitiveWildHair(head, BASE_HAIR, 0x6e8b9e);
      addPrimitivePeltBody(torso, rThigh, lThigh, 0x6e4e34, 0x453020, 0x99805c);
      rightWeapon.add(0.028, 0.82, 0.028, 0, 0.2, 0, poleWood, 'matte', 0.2);
      rightWeapon.add(0.044, 0.14, 0.03, 0, 0.64, 0, 0xe7dfd0, 'matte', 0.2);
    } else if (era === 1) {
      // 石器海人：編麻の海人衣＋骨釣針の竿
      addStoneAgeHempTunic(head, torso, rThigh, lThigh, rShin, lShin, 0x566973, 0xb5913b, true);
      rightWeapon.add(0.028, 0.78, 0.028, 0, 0.18, 0, poleWood, 'matte', 0.25);
      rightWeapon.add(0.022, 0.14, 0.022, 0, 0.62, 0.04, 0xe7dfd0, 'matte', 0.25);
    } else {
      const sedgeHat = 0xe8cc76;
      const hatShade = 0xb5913b;
      const seaCoat = era >= 4 ? 0x1e3a8a : 0x1d4f6e;
      const pant = 0x2a3441;

      head.add(0.36, 0.03, 0.36, 0, 0.21, 0, sedgeHat);
      head.add(0.24, 0.04, 0.24, 0, 0.24, 0, sedgeHat);
      head.add(0.14, 0.035, 0.14, 0, 0.27, 0, hatShade);

      torso.add(0.248, 0.245, 0.158, 0, 0.135, 0, seaCoat);
      torso.add(0.258, 0.042, 0.17, 0, 0.058, 0, eCivTrim);
      rUpper.add(0.096, 0.115, 0.096, 0, -0.055, 0, seaCoat);
      lUpper.add(0.096, 0.115, 0.096, 0, -0.055, 0, seaCoat);
      rThigh.add(0.106, 0.145, 0.106, 0, -0.072, 0, pant);
      lThigh.add(0.106, 0.145, 0.106, 0, -0.072, 0, pant);
      addWaraji(rShin, lShin, hatShade);

      rightWeapon.add(0.028, 0.78, 0.028, 0, 0.18, 0, poleWood, 'matte', 0.25);
      rightWeapon.add(0.016, 0.14, 0.016, 0, 0.62, 0.04, eCivToolHead, eCivToolMat, 0.25);
    }
  } else if (job === 'carrier') {
    if (era === 0) {
      // 原始荷運び：天秤棒ではなく背負い獣皮袋を背中に担ぐ！
      addPrimitiveWildHair(head, BASE_HAIR, 0xa87e48);
      addPrimitivePeltBody(torso, rThigh, lThigh, 0x735032, 0x47301d, 0xb08954);
      torso.add(0.032, 0.18, 0.17, -0.065, 0.17, 0, 0x47301d);
      torso.add(0.032, 0.18, 0.17, 0.065, 0.17, 0, 0x47301d);
      cargo.add(0.24, 0.26, 0.2, 0, 0.15, -0.17, 0x875c36);
      cargo.add(0.16, 0.06, 0.14, 0, 0.29, -0.17, 0xc29b61);
    } else if (era === 1) {
      // 石器荷運び：麻貫頭衣＋藤蔓で編んだ大きな背負い籠（しょいかご）
      addStoneAgeHempTunic(head, torso, rThigh, lThigh, rShin, lShin, 0x7d6e57, 0xb5913b, false);
      torso.add(0.034, 0.19, 0.17, -0.068, 0.17, 0, 0x8c6432);
      torso.add(0.034, 0.19, 0.17, 0.068, 0.17, 0, 0x8c6432);
      cargo.add(0.24, 0.28, 0.22, 0, 0.16, -0.18, 0xc79e4e);
      cargo.add(0.26, 0.04, 0.24, 0, 0.29, -0.18, 0x8c6432);
    } else {
      // 青銅器以降：天秤棒と前後一対の荷籠（時代で木→漆塗り→朱塗金金具へ進化）
      const hanten = era === 2 ? 0x3b6e63 : era === 3 ? 0x334155 : era === 4 ? 0x7c2d12 : 0x1d4675;
      const sash = era >= 4 ? 0xeab308 : 0xe89c28;
      const headBand = era >= 5 ? 0xd9b04a : 0xf5efe0;
      const pant = 0x2e3138;
      const pole = era >= 4 ? 0x991b1b : 0x7d5024;
      const basket = era >= 4 ? 0xb45309 : 0xd6ae4e;

      addHairAndKnot(head, BASE_HAIR, headBand);
      head.add(0.205, 0.036, 0.205, 0, 0.172, 0, headBand);

      torso.add(0.25, 0.245, 0.158, 0, 0.135, 0, hanten);
      torso.add(0.26, 0.044, 0.172, 0, 0.06, 0, sash);
      rUpper.add(0.095, 0.11, 0.095, 0, -0.052, 0, hanten);
      lUpper.add(0.095, 0.11, 0.095, 0, -0.052, 0, hanten);
      rThigh.add(0.105, 0.145, 0.105, 0, -0.072, 0, pant);
      lThigh.add(0.105, 0.145, 0.105, 0, -0.072, 0, pant);
      addWaraji(rShin, lShin, basket);

      torso.add(0.042, 0.042, 0.96, 0, 0.275, 0, pole, era >= 4 ? 'lacquer' : 'matte', 0, 0.11, 0, 0);
      cargo.add(0.018, 0.22, 0.018, 0, 0.15, 0.4, headBand, 'matte', 0, 0.11, 0, 0);
      cargo.add(0.018, 0.22, 0.018, 0, 0.15, -0.4, headBand, 'matte', 0, 0.11, 0, 0);
      cargo.add(0.22, 0.16, 0.22, 0, 0.02, 0.4, basket, 'matte', 0, 0.11, 0, 0);
      cargo.add(0.22, 0.16, 0.22, 0, 0.02, -0.4, basket, 'matte', 0, 0.11, 0, 0);
      cargo.add(0.18, 0.06, 0.18, 0, 0.11, 0.4, headBand, 'matte', 0, 0.11, 0, 0);
      cargo.add(0.18, 0.06, 0.18, 0, 0.11, -0.4, headBand, 'matte', 0, 0.11, 0, 0);
    }
  } else if (job === 'merchant') {
    if (era <= 1) {
      // 原始・石器の交易人：算盤ではなく物々交換の革袋と貝貨の束
      addStoneAgeHempTunic(head, torso, rThigh, lThigh, rShin, lShin, 0x9a784c, 0xd4a438, true);
      cargo.add(0.26, 0.26, 0.2, 0, 0.15, -0.17, 0x7c4e29);
      rightWeapon.add(0.12, 0.14, 0.1, 0, 0.06, 0.04, 0xd9b878, 'matte', 0.1);
    } else {
      const indigoApron = era >= 5 ? 0x1e293b : 0x2b3e5c;
      const ochreKimono = era === 2 ? 0x9e6b3b : era >= 4 ? 0xd99b26 : 0xc7923e;
      const darkSash = 0x4a2f1d;
      const creamWrap = 0xebe3cf;
      const abacusWood = 0x8c5a32;
      const coinGold = 0xd9b04a;
      const strawSandal = 0xb89658;
      const russetVest = era >= 4 ? 0x991b1b : 0x3b7d6b;
      const sageHakama = era >= 4 ? 0x274c43 : 0x5d7a5e;

      addHairAndKnot(head, 0x231d19, creamWrap);
      head.add(0.21, 0.048, 0.21, 0, 0.18, 0, era === 4 ? 0x1e2028 : creamWrap);
      head.add(0.214, 0.018, 0.214, 0, 0.158, 0, era >= 4 ? coinGold : indigoApron);

      torso.add(0.248, 0.245, 0.156, 0, 0.135, 0, ochreKimono);
      torso.add(0.258, 0.17, 0.168, 0, 0.165, 0, russetVest);
      torso.add(0.262, 0.044, 0.174, 0, 0.058, 0, darkSash);
      torso.add(0.205, 0.145, 0.028, 0, -0.01, 0.086, indigoApron);
      torso.add(0.055, 0.058, 0.042, 0.105, 0.04, 0.082, coinGold, 'metal');
      // 商隊用の背負い反物・交易箱（carrying時に表示）
      cargo.add(0.26, 0.3, 0.22, 0, 0.17, -0.18, abacusWood);
      cargo.add(0.28, 0.04, 0.24, 0, 0.26, -0.18, coinGold, 'metal');

      rUpper.add(0.098, 0.118, 0.098, 0, -0.056, 0, ochreKimono);
      lUpper.add(0.098, 0.118, 0.098, 0, -0.056, 0, ochreKimono);
      rThigh.add(0.108, 0.15, 0.108, 0, -0.075, 0, sageHakama);
      lThigh.add(0.108, 0.15, 0.108, 0, -0.075, 0, sageHakama);
      addWaraji(rShin, lShin, strawSandal);

      // 木簡帳／算盤
      rightWeapon.add(0.17, 0.11, 0.028, 0, 0.08, 0.04, abacusWood, 'matte', 0.1);
      rightWeapon.add(0.125, 0.018, 0.036, 0, 0.068, 0.04, coinGold, 'metal', 0.1);
    }
  } else if (job === 'recruit') {
    if (era === 0) {
      addPrimitiveWildHair(head, BASE_HAIR, factionHex);
      addPrimitivePeltBody(torso, rThigh, lThigh, 0x735236, 0x452d1a, factionHex);
    } else if (era === 1) {
      addStoneAgeHempTunic(head, torso, rThigh, lThigh, rShin, lShin, 0x756c5e, factionHex, false);
    } else {
      const tunic = 0x6b7280;
      const hakama = 0x374151;
      const straw = 0xc4a65a;

      addHairAndKnot(head, BASE_HAIR, factionHex);
      head.add(0.206, 0.036, 0.206, 0, 0.17, 0, factionHex);
      torso.add(0.246, 0.245, 0.156, 0, 0.135, 0, tunic);
      torso.add(0.258, 0.044, 0.17, 0, 0.058, 0, factionHex);
      torso.add(0.045, 0.2, 0.022, -0.04, 0.16, 0.084, factionHex);
      torso.add(0.045, 0.2, 0.022, 0.04, 0.16, -0.084, factionHex);

      rUpper.add(0.095, 0.115, 0.095, 0, -0.055, 0, tunic);
      lUpper.add(0.095, 0.115, 0.095, 0, -0.055, 0, tunic);
      rThigh.add(0.108, 0.15, 0.108, 0, -0.075, 0, hakama);
      lThigh.add(0.108, 0.15, 0.108, 0, -0.075, 0, hakama);
      addWaraji(rShin, lShin, straw);
    }
  } else if (job === 'soldier') {
    const lv = Math.max(1, Math.min(6, Math.floor(weaponLevel || 1)));
    const isBowClass = weaponType === 'bow';
    const steel = 0x9ea7b2;
    const brass = 0xd9b04a;
    const hideBrown = 0x7c5432;
    const hideDark = 0x4b2e19;
    const bronze = 0x2f7d6d;
    const bronzeMetal = 0xb5833e;
    const ironDark = 0x2b3340;
    const ancientCrimson = 0x9e2a2b;
    const lacquer = lv >= 6 ? 0x1a1c22 : lv >= 5 ? 0x241d1f : lv >= 4 ? 0x252d38 : 0x22252b;
    const indigo = lv >= 6 ? 0x1f2937 : lv >= 5 ? 0x3b1f2b : 0x283b54;
    const redOdoshi = lv >= 6 ? 0xd4a438 : lv >= 5 ? 0xb91c1c : lv === 3 ? 0x2a7b6f : 0xaa3228;
    const oakWhite = 0x7c5432;

    if (lv === 1) {
      // === Lv.1 原始（素肌と片肩獣皮・獣牙飾り・羽根鉢巻 ＋ 石鋲こん棒／投げ槍） ===
      addPrimitiveWildHair(head, BASE_HAIR, factionHex, true);
      if (isBowClass) {
        // 狩人の羽根飾り2枚
        head.add(0.036, 0.12, 0.022, 0.082, 0.24, -0.02, 0xf8fafc, 'matte');
        head.add(0.032, 0.1, 0.02, -0.082, 0.23, -0.02, factionHex, 'matte');
      }
      addPrimitivePeltBody(torso, rThigh, lThigh, hideBrown, hideDark, factionHex);
      lLower.add(0.078, 0.07, 0.078, 0, -0.04, 0, hideDark, 'matte');
      if (isBowClass) {
        // 打製石器穂先の投げ槍
        rightWeapon.add(0.028, 0.94, 0.028, 0, 0.34, 0, oakWhite, 'matte', 0.2);
        rightWeapon.add(0.052, 0.15, 0.032, 0, 0.84, 0, 0x94a3b8, 'matte', 0.2);
      } else {
        // 骨牙・黒曜石を埋め込んだ太い木のこん棒
        rightWeapon.add(0.04, 0.26, 0.04, 0, 0.1, 0.02, hideDark, 'matte', 0.16);
        rightWeapon.add(0.105, 0.3, 0.105, 0, 0.38, 0.02, oakWhite, 'matte', 0.16);
        rightWeapon.add(0.145, 0.034, 0.034, 0, 0.44, 0.02, 0xe7dfd0, 'matte', 0.16);
        rightWeapon.add(0.034, 0.034, 0.145, 0, 0.36, 0.02, 0xe7dfd0, 'matte', 0.16);
      }
    } else if (lv === 2) {
      // === Lv.2 石器（編麻と樹皮胸当て・骨飾り鉢巻 ＋ 黒曜石長槍と樹皮木盾／短弓） ===
      const strapCol = 0x4b3f33;
      const flintCol = 0x334155; // 黒曜石の黒艶
      addPrimitiveWildHair(head, BASE_HAIR, factionHex, true);
      head.add(0.05, 0.1, 0.024, 0.085, 0.24, 0, 0xe7dfd0, 'matte');
      torso.add(0.244, 0.25, 0.156, 0, 0.13, 0, 0x786852, 'matte');
      torso.add(0.21, 0.14, 0.168, 0, 0.155, 0, hideDark, 'matte'); // 樹皮胸当て
      torso.add(0.252, 0.04, 0.166, 0, 0.058, 0, factionHex, 'matte');
      rThigh.add(0.1, 0.12, 0.1, 0, -0.06, 0, strapCol, 'matte');
      lThigh.add(0.1, 0.12, 0.1, 0, -0.06, 0, strapCol, 'matte');
      addWaraji(rShin, lShin, oakWhite);
      if (isBowClass) {
        rightWeapon.add(0.034, 0.52, 0.04, 0, 0.24, 0.045, oakWhite, 'matte', 0.05);
        rightWeapon.add(0.03, 0.18, 0.034, 0, 0.54, 0.0, oakWhite, 'matte', 0.05);
        rightWeapon.add(0.03, 0.18, 0.034, 0, -0.06, 0.0, oakWhite, 'matte', 0.05);
        rightWeapon.add(0.012, 0.74, 0.012, 0, 0.24, -0.048, 0xe2e8f0, 'matte', 0.05);
        torso.add(0.09, 0.24, 0.075, 0.04, 0.17, -0.098, 0xc29b56, 'matte'); // 編み矢筒
      } else {
        rightWeapon.add(0.032, 1.08, 0.032, 0, 0.4, 0, oakWhite, 'matte', 0.1);
        rightWeapon.add(0.064, 0.22, 0.032, 0, 0.98, 0, flintCol, 'lacquer', 0.1);
        lLower.add(0.042, 0.36, 0.25, -0.068, 0.02, 0.05, oakWhite, 'matte');
        lLower.add(0.05, 0.06, 0.26, -0.068, 0.1, 0.05, factionHex, 'matte');
      }
    } else if (lv === 3 || lv === 4) {
      // === Lv.3 青銅器（銅剣と大きな木盾／銅矢弓） / Lv.4 鉄器（鉄剣と短甲／長弓） ===
      const armorMain = lv === 3 ? bronze : ironDark;
      const armorTrim = lv === 3 ? bronzeMetal : steel;
      head.add(0.195, 0.075, 0.195, 0, 0.165, -0.015, BASE_HAIR, 'matte');
      head.add(0.24, 0.085, 0.24, 0, 0.215, 0, armorMain, 'metal');
      head.add(0.258, 0.028, 0.258, 0, 0.182, 0, armorTrim, 'metal');
      if (lv === 4) {
        head.add(0.065, 0.12, 0.022, 0, 0.275, 0.12, factionHex, 'lacquer');
      }
      torso.add(0.258, 0.26, 0.17, 0, 0.13, 0, armorMain, lv === 4 ? 'metal' : 'matte');
      torso.add(0.266, 0.04, 0.178, 0, 0.06, 0, factionHex, 'lacquer');
      torso.add(0.268, 0.028, 0.18, 0, 0.185, 0, armorTrim, 'metal');
      for (const [up, lo] of [
        [rUpper, rLower],
        [lUpper, lLower],
      ]) {
        up.add(0.096, 0.12, 0.096, 0, -0.055, 0, armorMain, 'matte');
        lo.add(0.088, 0.095, 0.088, 0, -0.045, 0, armorTrim, 'metal');
      }
      for (const [th, sh] of [
        [rThigh, rShin],
        [lThigh, lShin],
      ]) {
        th.add(0.106, 0.15, 0.106, 0, -0.075, 0, ironDark, 'matte');
        sh.add(0.092, 0.09, 0.092, 0, -0.068, 0, armorTrim, 'metal');
        sh.add(0.092, 0.036, 0.138, 0, -0.162, 0.02, hideDark, 'matte');
      }
      if (isBowClass) {
        const bowLen = lv === 4 ? 0.8 : 0.62;
        const bowCol = lv === 4 ? 0x5c3a21 : bronzeMetal;
        rightWeapon.add(0.036, bowLen, 0.044, 0, 0.24, 0.05, bowCol, 'lacquer', 0.05);
        rightWeapon.add(0.032, 0.22, 0.038, 0, 0.24 + bowLen * 0.55, 0.0, bowCol, 'lacquer', 0.05);
        rightWeapon.add(0.032, 0.22, 0.038, 0, 0.24 - bowLen * 0.55, 0.0, bowCol, 'lacquer', 0.05);
        rightWeapon.add(0.012, bowLen + 0.26, 0.012, 0, 0.24, -0.055, steel, 'metal', 0.05);
        torso.add(0.1, 0.26, 0.08, 0.04, 0.17, -0.1, hideDark, 'matte');
      } else {
        // 銅剣 / 鉄剣
        rightWeapon.add(0.038, 0.14, 0.038, 0, 0.04, 0, hideDark, 'matte', 0.08);
        rightWeapon.add(0.11, 0.028, 0.05, 0, 0.12, 0, armorTrim, 'metal', 0.08);
        rightWeapon.add(0.048, lv === 4 ? 0.68 : 0.56, 0.02, 0, lv === 4 ? 0.46 : 0.4, 0, lv === 4 ? 0xe2e8f0 : bronzeMetal, 'metal', 0.08);
        // 大きな木盾 / 鉄縁盾
        lLower.add(0.046, lv === 3 ? 0.48 : 0.38, lv === 3 ? 0.3 : 0.26, -0.075, 0.02, 0.05, lv === 3 ? oakWhite : ironDark, lv === 3 ? 'matte' : 'metal');
        lLower.add(0.056, 0.08, 0.12, -0.075, 0.04, 0.05, factionHex, 'lacquer');
      }
    } else if (lv === 5 && !isBowClass) {
      // === Lv.5 古代 近接：紅漆の挂甲（けいこう）＋兜＋直刀＋円盾 ===
      head.add(0.195, 0.075, 0.195, 0, 0.165, -0.015, BASE_HAIR, 'matte');
      head.add(0.25, 0.095, 0.25, 0, 0.215, 0, ancientCrimson, 'lacquer');
      head.add(0.265, 0.028, 0.265, 0, 0.185, 0, brass, 'metal');
      head.add(0.18, 0.07, 0.02, 0, 0.28, 0.125, brass, 'metal'); // 冠飾り
      torso.add(0.262, 0.262, 0.175, 0, 0.13, 0, ancientCrimson, 'lacquer');
      torso.add(0.27, 0.04, 0.182, 0, 0.06, 0, factionHex, 'lacquer');
      torso.add(0.272, 0.03, 0.184, 0, 0.19, 0, brass, 'metal');
      for (const [up, lo] of [
        [rUpper, rLower],
        [lUpper, lLower],
      ]) {
        up.add(0.105, 0.122, 0.105, 0, -0.055, 0, ancientCrimson, 'lacquer');
        up.add(0.12, 0.038, 0.12, 0, -0.006, 0, brass, 'metal');
        lo.add(0.09, 0.095, 0.09, 0, -0.045, 0, brass, 'metal');
      }
      for (const [th, sh] of [
        [rThigh, rShin],
        [lThigh, lShin],
      ]) {
        th.add(0.11, 0.155, 0.11, 0, -0.075, 0, ironDark, 'matte');
        sh.add(0.096, 0.095, 0.096, 0, -0.068, 0, lacquer, 'lacquer');
        sh.add(0.094, 0.038, 0.14, 0, -0.162, 0.02, hideDark, 'lacquer');
      }
      // 古代・紅漆直刀＋金縁小盾
      rightWeapon.add(0.04, 0.16, 0.04, 0, 0.03, 0, brass, 'metal', 0.18);
      rightWeapon.add(0.12, 0.032, 0.08, 0, 0.12, 0, brass, 'metal', 0.18);
      rightWeapon.add(0.04, 0.72, 0.024, 0, 0.49, 0, 0xf1f5f9, 'metal', 0.18);
      lLower.add(0.048, 0.42, 0.34, -0.078, 0.02, 0.05, ancientCrimson, 'lacquer');
      lLower.add(0.056, 0.12, 0.14, -0.078, 0.02, 0.05, brass, 'metal');
    } else if (lv === 5 && isBowClass) {
      // === Lv.5 古代 弩（クロスボウ）：漆塗り冠＋弩砲 ===
      head.add(0.195, 0.075, 0.195, 0, 0.165, -0.015, BASE_HAIR, 'matte');
      head.add(0.24, 0.09, 0.24, 0, 0.21, 0, ancientCrimson, 'lacquer');
      head.add(0.255, 0.024, 0.255, 0, 0.185, 0, brass, 'metal');
      torso.add(0.245, 0.262, 0.155, 0, 0.13, 0, ancientCrimson, 'lacquer');
      torso.add(0.254, 0.036, 0.166, 0, 0.06, 0, brass, 'metal');
      torso.add(0.1, 0.26, 0.08, 0.04, 0.17, -0.1, lacquer, 'lacquer');
      for (const [up, lo] of [
        [rUpper, rLower],
        [lUpper, lLower],
      ]) {
        up.add(0.092, 0.118, 0.092, 0, -0.055, 0, lacquer, 'matte');
        lo.add(0.084, 0.095, 0.084, 0, -0.045, 0, brass, 'metal');
      }
      for (const [th, sh] of [
        [rThigh, rShin],
        [lThigh, lShin],
      ]) {
        th.add(0.104, 0.152, 0.104, 0, -0.075, 0, ironDark, 'matte');
        sh.add(0.092, 0.09, 0.092, 0, -0.068, 0, lacquer, 'lacquer');
        sh.add(0.094, 0.038, 0.14, 0, -0.162, 0.02, hideDark, 'lacquer');
      }
      // 弩（クロスボウ）
      rightWeapon.add(0.046, 0.56, 0.055, 0, 0.26, 0.04, hideBrown, 'lacquer', 1.35);
      rightWeapon.add(0.42, 0.038, 0.042, 0, 0.46, 0.06, brass, 'metal', 1.35);
      rightWeapon.add(0.024, 0.3, 0.026, 0, 0.5, 0.06, steel, 'metal', 1.35);
    } else if (isBowClass) {
      // === Lv.6 中世 弓兵（重藤長弓・黒金大鎧＋矢筒・頭巾兜） ===
      const archerCloth = 0x1e4e4a;
      const archerTrim = 0xd9b04a;
      const hoodColor = 0x1b2029;
      const quiverWood = 0x5c1f1a;
      const featherWhite = 0xf8fafc;

      head.add(0.195, 0.07, 0.195, 0, 0.165, -0.012, BASE_HAIR, 'matte');
      head.add(0.24, 0.075, 0.24, 0, 0.205, -0.005, hoodColor, 'lacquer');
      head.add(0.29, 0.024, 0.29, 0, 0.188, 0.01, archerTrim, 'metal');
      head.add(0.042, 0.14, 0.03, 0.105, 0.255, -0.01, factionHex, 'lacquer');

      torso.add(0.236, 0.255, 0.148, 0, 0.13, 0, archerCloth, 'matte');
      torso.add(0.244, 0.12, 0.156, 0, 0.15, 0, hoodColor, 'lacquer');
      torso.add(0.246, 0.036, 0.16, 0, 0.058, 0, factionHex, 'lacquer');
      torso.add(0.034, 0.21, 0.02, 0.052, 0.145, 0.082, archerTrim, 'metal');
      torso.add(0.11, 0.28, 0.085, 0.04, 0.18, -0.105, quiverWood, 'lacquer');
      torso.add(0.022, 0.16, 0.022, 0.01, 0.36, -0.1, featherWhite, 'matte');
      torso.add(0.022, 0.18, 0.022, 0.045, 0.38, -0.105, featherWhite, 'matte');
      torso.add(0.022, 0.15, 0.022, 0.08, 0.35, -0.1, featherWhite, 'matte');
      torso.add(0.118, 0.024, 0.092, 0.04, 0.29, -0.105, brass, 'metal');

      for (const [up, lo] of [
        [rUpper, rLower],
        [lUpper, lLower],
      ]) {
        up.add(0.086, 0.118, 0.086, 0, -0.055, 0, archerCloth, 'matte');
        lo.add(0.078, 0.095, 0.078, 0, -0.045, 0, quiverWood, 'lacquer');
        lo.add(0.084, 0.022, 0.084, 0, -0.03, 0, archerTrim, 'metal');
      }
      for (const [th, sh] of [
        [rThigh, rShin],
        [lThigh, lShin],
      ]) {
        th.add(0.1, 0.152, 0.1, 0, -0.075, 0, hoodColor, 'matte');
        sh.add(0.088, 0.092, 0.044, 0, -0.068, 0.032, archerTrim, 'metal');
        sh.add(0.09, 0.034, 0.134, 0, -0.162, 0.02, oakWhite, 'matte');
      }

      // 重藤弓（朱漆・金籐巻）
      const bowWood = 0x7f1d1d;
      rightWeapon.add(0.036, 0.66, 0.044, 0, 0.24, 0.05, bowWood, 'lacquer', 0.05);
      rightWeapon.add(0.032, 0.26, 0.038, 0, 0.64, 0.0, bowWood, 'lacquer', 0.05);
      rightWeapon.add(0.032, 0.26, 0.038, 0, -0.16, 0.0, bowWood, 'lacquer', 0.05);
      rightWeapon.add(0.044, 0.042, 0.05, 0, 0.46, 0.05, brass, 'metal', 0.05);
      rightWeapon.add(0.044, 0.042, 0.05, 0, 0.02, 0.05, brass, 'metal', 0.05);
      rightWeapon.add(0.012, 0.98, 0.012, 0, 0.24, -0.058, steel, 'metal', 0.05);
    } else {
      // === Lv.6 中世 近接（大鎧＋鍬形兜＋太刀＋背指物） ===
      head.add(0.195, 0.075, 0.195, 0, 0.165, -0.015, BASE_HAIR, 'matte');
      head.add(0.26, 0.1, 0.26, 0, 0.215, 0, lacquer, 'lacquer');
      head.add(0.32, 0.03, 0.3, 0, 0.175, -0.02, lacquer, 'lacquer'); // 吹き返し・しころ
      // 黄金鍬形前立
      head.add(0.035, 0.16, 0.022, -0.065, 0.29, 0.13, brass, 'metal');
      head.add(0.035, 0.16, 0.022, 0.065, 0.29, 0.13, brass, 'metal');
      head.add(0.09, 0.05, 0.024, 0, 0.24, 0.135, brass, 'metal');

      torso.add(0.252, 0.262, 0.162, 0, 0.13, 0, indigo, 'matte');
      torso.add(0.278, 0.195, 0.192, 0, 0.15, 0, lacquer, 'lacquer');
      torso.add(0.284, 0.028, 0.198, 0, 0.21, 0, brass, 'metal');
      torso.add(0.284, 0.026, 0.198, 0, 0.16, 0, redOdoshi, 'metal');
      torso.add(0.284, 0.026, 0.198, 0, 0.11, 0, brass, 'metal');
      torso.add(0.284, 0.044, 0.2, 0, 0.06, 0, factionHex, 'lacquer');

      torso.add(0.118, 0.095, 0.034, -0.068, 0.0, 0.094, lacquer, 'lacquer');
      torso.add(0.118, 0.095, 0.034, 0.068, 0.0, 0.094, lacquer, 'lacquer');
      torso.add(0.12, 0.026, 0.036, -0.068, -0.036, 0.094, brass, 'metal');
      torso.add(0.12, 0.026, 0.036, 0.068, -0.036, 0.094, brass, 'metal');

      // 背指物（旗差し物）
      torso.add(0.03, 0.66, 0.03, 0, 0.38, -0.128, oakWhite, 'matte');
      torso.add(0.2, 0.028, 0.028, 0.1, 0.69, -0.128, oakWhite, 'matte');
      torso.add(0.2, 0.32, 0.022, 0.1, 0.52, -0.128, factionHex, 'lacquer');
      torso.add(0.205, 0.028, 0.026, 0.1, 0.36, -0.128, brass, 'metal');

      for (const [up, lo] of [
        [rUpper, rLower],
        [lUpper, lLower],
      ]) {
        up.add(0.098, 0.122, 0.098, 0, -0.055, 0, indigo, 'matte');
        up.add(0.128, 0.048, 0.128, 0, -0.005, 0, lacquer, 'lacquer');
        up.add(0.13, 0.022, 0.13, 0, -0.028, 0, brass, 'metal');
        lo.add(0.09, 0.098, 0.09, 0, -0.045, 0, lacquer, 'lacquer');
        lo.add(0.096, 0.024, 0.096, 0, -0.025, 0, brass, 'metal');
      }
      for (const [th, sh] of [
        [rThigh, rShin],
        [lThigh, lShin],
      ]) {
        th.add(0.114, 0.155, 0.114, 0, -0.075, 0, indigo, 'matte');
        sh.add(0.102, 0.098, 0.05, 0, -0.068, 0.04, lacquer, 'lacquer');
        sh.add(0.094, 0.038, 0.14, 0, -0.162, 0.02, oakWhite, 'matte');
      }

      // 大太刀（黄金鍔・長身白刃）
      rightWeapon.add(0.036, 0.2, 0.036, 0, 0.02, 0, hideDark, 'lacquer', 0.28);
      rightWeapon.add(0.11, 0.03, 0.11, 0, 0.13, 0, brass, 'metal', 0.28);
      rightWeapon.add(0.032, 0.68, 0.064, 0, 0.48, 0.01, 0xf8fafc, 'metal', 0.28);
      rightWeapon.add(0.024, 0.12, 0.044, 0, 0.85, 0.02, 0xf8fafc, 'metal', 0.28);
    }
  } else {
    // 無職（時代ごとに獣皮→縄文貫頭衣→庶民小袖へと変化）
    if (era === 0) {
      addPrimitiveWildHair(head, BASE_HAIR, 0x6e5c45);
      addPrimitivePeltBody(torso, rThigh, lThigh, 0x7c5a3a, 0x4f3620, 0x9c825e);
    } else if (era === 1) {
      addStoneAgeHempTunic(head, torso, rThigh, lThigh, rShin, lShin, 0x968973, 0x6e5c45, false);
    } else {
      const cloth = era >= 4 ? 0xc4b99f : 0xb8ad94;
      const patch = 0x856e52;
      const straw = 0xc4a65a;
      const darkCloth = era >= 4 ? 0x3b4d63 : 0x9a8f7a;
      const tie = era >= 5 ? 0xd9b04a : 0x6e5c45;

      addHairAndKnot(head, BASE_HAIR, tie);
      torso.add(0.245, 0.235, 0.155, 0, 0.135, 0, cloth);
      torso.add(0.256, 0.045, 0.166, 0, 0.055, 0, straw);
      rUpper.add(0.095, 0.115, 0.095, 0, -0.055, 0, cloth);
      lUpper.add(0.095, 0.11, 0.095, 0, -0.052, 0, darkCloth);
      rThigh.add(0.105, 0.125, 0.105, 0, -0.06, 0, darkCloth);
      lThigh.add(0.105, 0.125, 0.105, 0, -0.06, 0, patch);
      addWaraji(rShin, lShin, straw);
    }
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
  weaponLevel = 1,
  era = 0
): OutfitTemplate {
  const needsFaction = job === 'recruit' || job === 'soldier';
  const needsWeapon = job === 'soldier';
  const normWeapon = weaponType === 'bow' ? 'bow' : 'sword';
  const clampedLv = Math.max(1, Math.min(6, Math.floor(weaponLevel || 1)));
  const clampedEra = Math.max(0, Math.min(5, Math.floor(era || 0)));
  const key = `${job}_${needsFaction ? factionHex : 0}_${needsWeapon ? `${normWeapon}_lv${clampedLv}` : `era${clampedEra}`}`;
  let tpl = outfitTemplateCache.get(key);
  if (!tpl) {
    tpl = buildOutfitTemplate(job, factionHex, normWeapon, clampedLv, clampedEra);
    outfitTemplateCache.set(key, tpl);
  }
  return tpl;
}

export function createHumanRig(
  initialJob: HumanJob = 'unemployed',
  initialFactionHex = 0xeab308,
  initialWeapon: WeaponType = 'sword',
  initialWeaponLevel = 1,
  initialEra = 0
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
  let currentWeaponLevel = Math.max(1, Math.min(6, Math.floor(initialWeaponLevel || 1)));
  let currentEra = Math.max(0, Math.min(5, Math.floor(initialEra || 0)));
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
    weaponLevel = 1,
    era = currentEra
  ) => {
    currentJob = job;
    currentWeaponType = weaponType;
    currentWeaponLevel = Math.max(1, Math.min(6, Math.floor(weaponLevel || 1)));
    currentEra = Math.max(0, Math.min(5, Math.floor(era || 0)));
    clearOutfit();

    const tpl = getOutfitTemplate(job, factionHex, weaponType, currentWeaponLevel, currentEra);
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

  setJob(initialJob, initialFactionHex, initialWeapon, initialWeaponLevel, initialEra);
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
    getEra: () => currentEra,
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

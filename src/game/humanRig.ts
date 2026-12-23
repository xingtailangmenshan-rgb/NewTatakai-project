import * as THREE from 'three';
import type { HumanJob, WeaponType } from './config';

/**
 * 共通素体・関節付きドット調3D人間リグ（仕様書4準拠）
 * - 各職業1人あたり8色を使用（素体2色：肌・髪 ＋ 衣装側6色 = 計8色）
 * - 農夫：麦わら帽子・鍬 / 木こり：鉢巻・斧 / 石工：手ぬぐい・革の前掛け・つるはし
 * - 荷運び：半纏・天秤棒（積載時に荷籠を表示） / 兵士：陣笠・鎧・背指物・剣/槍/弓
 * - 首は左右 ±80°、正面はローカル +Z
 * - 各種作業モーション・武器ごとの攻撃モーション・仰向け睡眠モーション対応
 */

export const HEAD_MAX_YAW_RAD = THREE.MathUtils.degToRad(80);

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
  | 'attack_bow';

export interface HumanRig {
  root: THREE.Group;
  hitbox: THREE.Mesh;
  joints: HumanJoints;
  getJob: () => HumanJob;
  getWeaponType: () => WeaponType;
  setJob: (job: HumanJob, factionHex?: number, weaponType?: WeaponType) => void;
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

function makeMat(color: number, roughness = 0.82, metalness = 0.0): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({ color, roughness, metalness });
}

function addPart(
  parent: THREE.Group,
  w: number,
  h: number,
  d: number,
  x: number,
  y: number,
  z: number,
  mat: THREE.Material
): THREE.Mesh {
  const geo = new THREE.BoxGeometry(w, h, d);
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.set(x, y, z);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  parent.add(mesh);
  return mesh;
}

function clearGroupDeep(g: THREE.Group): void {
  while (g.children.length > 0) {
    const child = g.children[0];
    child.traverse((obj) => {
      const m = obj as THREE.Mesh;
      if (m.isMesh && m.geometry) {
        m.geometry.dispose();
      }
    });
    g.remove(child);
  }
}

/** 右手道具：鍬（農夫） */
function createHoe(woodMat: THREE.Material, ironMat: THREE.Material): THREE.Group {
  const g = new THREE.Group();
  addPart(g, 0.036, 0.68, 0.036, 0, 0.14, 0, woodMat);
  addPart(g, 0.14, 0.04, 0.19, 0, 0.46, 0.09, ironMat);
  addPart(g, 0.14, 0.09, 0.032, 0, 0.42, 0.175, ironMat);
  g.rotation.set(0.32, 0, 0);
  return g;
}

/** 右手道具：斧（木こり） */
function createAxe(woodMat: THREE.Material, ironMat: THREE.Material): THREE.Group {
  const g = new THREE.Group();
  addPart(g, 0.038, 0.62, 0.038, 0, 0.14, 0, woodMat);
  addPart(g, 0.055, 0.16, 0.16, 0, 0.4, 0.06, ironMat);
  addPart(g, 0.032, 0.2, 0.075, 0, 0.4, 0.145, ironMat);
  g.rotation.set(0.24, 0, 0);
  return g;
}

/** 右手道具：つるはし（石工） */
function createPickaxe(woodMat: THREE.Material, ironMat: THREE.Material): THREE.Group {
  const g = new THREE.Group();
  addPart(g, 0.036, 0.6, 0.036, 0, 0.14, 0, woodMat);
  addPart(g, 0.055, 0.065, 0.34, 0, 0.42, 0, ironMat);
  addPart(g, 0.038, 0.05, 0.1, 0, 0.39, 0.19, ironMat);
  addPart(g, 0.038, 0.05, 0.1, 0, 0.39, -0.19, ironMat);
  g.rotation.set(0.26, 0, 0);
  return g;
}

/** 荷運び：天秤棒（肩掛け用）＋荷籠 */
function createCarryingPole(
  woodMat: THREE.Material,
  ropeMat: THREE.Material,
  basketMat: THREE.Material
): { group: THREE.Group; cargoGroup: THREE.Group } {
  const g = new THREE.Group();
  // 肩を横切る長い棒（X方向またはZ方向 → 前後担ぎで見やすいZ方向）
  addPart(g, 0.042, 0.042, 0.96, 0, 0.275, 0, woodMat);

  const cargoGroup = new THREE.Group();
  g.add(cargoGroup);
  // 前後の吊り紐
  addPart(cargoGroup, 0.018, 0.22, 0.018, 0, 0.15, 0.4, ropeMat);
  addPart(cargoGroup, 0.018, 0.22, 0.018, 0, 0.15, -0.4, ropeMat);
  // 前後の荷籠
  addPart(cargoGroup, 0.22, 0.16, 0.22, 0, 0.02, 0.4, basketMat);
  addPart(cargoGroup, 0.22, 0.16, 0.22, 0, 0.02, -0.4, basketMat);
  addPart(cargoGroup, 0.18, 0.06, 0.18, 0, 0.11, 0.4, ropeMat);
  addPart(cargoGroup, 0.18, 0.06, 0.18, 0, 0.11, -0.4, ropeMat);
  cargoGroup.visible = false;
  return { group: g, cargoGroup };
}

/** 兵士武器：剣（刀） */
function createSoldierSword(
  woodMat: THREE.Material,
  steelMat: THREE.Material,
  accentMat: THREE.Material
): THREE.Group {
  const g = new THREE.Group();
  // 柄
  addPart(g, 0.032, 0.18, 0.032, 0, 0.02, 0, woodMat);
  // 鍔
  addPart(g, 0.088, 0.026, 0.088, 0, 0.12, 0, accentMat);
  // 刀身（やや太めのドット刃）
  addPart(g, 0.028, 0.56, 0.056, 0, 0.41, 0.01, steelMat);
  addPart(g, 0.022, 0.09, 0.038, 0, 0.72, 0.015, steelMat);
  g.rotation.set(0.32, 0, 0);
  return g;
}

/** 兵士武器：槍 */
function createSoldierSpear(
  woodMat: THREE.Material,
  steelMat: THREE.Material,
  accentMat: THREE.Material
): THREE.Group {
  const g = new THREE.Group();
  addPart(g, 0.032, 0.96, 0.032, 0, 0.24, 0, woodMat);
  addPart(g, 0.038, 0.06, 0.038, 0, -0.24, 0, steelMat);
  addPart(g, 0.044, 0.08, 0.044, 0, 0.72, 0, accentMat);
  addPart(g, 0.048, 0.18, 0.022, 0, 0.85, 0, steelMat);
  addPart(g, 0.028, 0.06, 0.018, 0, 0.96, 0, steelMat);
  g.rotation.set(0.24, 0, 0);
  return g;
}

/** 兵士武器：弓 */
function createSoldierBow(woodMat: THREE.Material, whiteMat: THREE.Material): THREE.Group {
  const g = new THREE.Group();
  // 和弓（少し長め）
  addPart(g, 0.034, 0.52, 0.038, 0, 0.22, 0.04, woodMat);
  addPart(g, 0.03, 0.2, 0.034, 0, 0.56, 0.0, woodMat);
  addPart(g, 0.03, 0.2, 0.034, 0, -0.1, 0.0, woodMat);
  // 弦
  addPart(g, 0.012, 0.82, 0.012, 0, 0.24, -0.055, whiteMat);
  g.rotation.set(0.05, 0, 0);
  return g;
}

export function createHumanRig(
  initialJob: HumanJob = 'unemployed',
  initialFactionHex = 0xeab308,
  initialWeapon: WeaponType = 'spear'
): HumanRig {
  const root = new THREE.Group();
  root.name = 'human_rig';

  const baseSkinMat = makeMat(BASE_SKIN, 0.78);
  const baseHairMat = makeMat(BASE_HAIR, 0.88);
  const ownedMaterials: THREE.Material[] = [baseSkinMat, baseHairMat];

  // === 固定の骨格階層（全職業共通） ===
  const body = new THREE.Group();
  body.position.set(0, 0.34, 0);
  root.add(body);

  const hitboxGeo = new THREE.BoxGeometry(0.7, 0.96, 0.7);
  const hitboxMat = new THREE.MeshBasicMaterial({
    transparent: true,
    opacity: 0,
    depthWrite: false,
    colorWrite: false,
  });
  const hitbox = new THREE.Mesh(hitboxGeo, hitboxMat);
  hitbox.position.set(0, 0.14, 0);
  hitbox.name = 'human_hitbox';
  body.add(hitbox);

  const torso = new THREE.Group();
  body.add(torso);
  addPart(torso, 0.22, 0.26, 0.13, 0, 0.13, 0, baseSkinMat);

  const neck = new THREE.Group();
  neck.position.set(0, 0.26, 0);
  torso.add(neck);

  const head = new THREE.Group();
  head.position.set(0, 0.02, 0);
  neck.add(head);
  addPart(head, 0.08, 0.04, 0.08, 0, 0.01, 0, baseSkinMat);
  addPart(head, 0.18, 0.18, 0.18, 0, 0.12, 0, baseSkinMat);
  addPart(head, 0.028, 0.028, 0.016, -0.044, 0.115, 0.09, baseHairMat);
  addPart(head, 0.028, 0.028, 0.016, 0.044, 0.115, 0.09, baseHairMat);

  const makeArm = (side: -1 | 1) => {
    const shoulder = new THREE.Group();
    shoulder.position.set(side * 0.155, 0.23, 0);
    torso.add(shoulder);
    addPart(shoulder, 0.075, 0.12, 0.075, 0, -0.06, 0, baseSkinMat);

    const elbow = new THREE.Group();
    elbow.position.set(0, -0.12, 0);
    shoulder.add(elbow);
    addPart(elbow, 0.068, 0.11, 0.068, 0, -0.055, 0, baseSkinMat);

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
    addPart(hip, 0.088, 0.16, 0.088, 0, -0.08, 0, baseSkinMat);

    const knee = new THREE.Group();
    knee.position.set(0, -0.16, 0);
    hip.add(knee);
    addPart(knee, 0.082, 0.15, 0.082, 0, -0.075, 0, baseSkinMat);
    addPart(knee, 0.086, 0.04, 0.125, 0, -0.16, 0.02, baseSkinMat);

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
  let currentHeadYaw = 0;
  let jobMaterials: THREE.Material[] = [];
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
    jobMaterials.forEach((m) => m.dispose());
    jobMaterials = [];
  };

  /** 共通の素足・草鞋・髪（下地用） */
  const addHairAndKnot = (hairMat: THREE.Material, bandMat: THREE.Material) => {
    addPart(outfitHead, 0.2, 0.06, 0.2, 0, 0.195, -0.005, hairMat);
    addPart(outfitHead, 0.195, 0.09, 0.06, 0, 0.14, -0.075, hairMat);
    addPart(outfitHead, 0.055, 0.11, 0.04, -0.088, 0.135, -0.015, hairMat);
    addPart(outfitHead, 0.055, 0.11, 0.04, 0.088, 0.135, -0.015, hairMat);
    addPart(outfitHead, 0.06, 0.055, 0.07, 0, 0.22, -0.055, hairMat);
    addPart(outfitHead, 0.066, 0.02, 0.024, 0, 0.225, -0.025, bandMat);
  };

  const addWaraji = (strawMat: THREE.Material) => {
    addPart(rightLeg.outfitShin, 0.092, 0.032, 0.136, 0, -0.164, 0.02, strawMat);
    addPart(leftLeg.outfitShin, 0.092, 0.032, 0.136, 0, -0.164, 0.02, strawMat);
  };

  /** 無職：8色（素体2 + 衣装6）ボロボロの麻布 */
  const applyUnemployedOutfit = () => {
    const clothMat = makeMat(0xb8ad94, 0.94);     // 3. 褪せた麻布
    const patchMat = makeMat(0x856e52, 0.95);     // 4. 継ぎ当て
    const dirtMat = makeMat(0x594d3d, 0.96);      // 5. 汚れ
    const strawMat = makeMat(0xc4a65a, 0.92);     // 6. 縄帯・草鞋
    const darkClothMat = makeMat(0x9a8f7a, 0.94); // 7. 擦れ布
    const tieMat = makeMat(0x6e5c45, 0.95);       // 8. 紐
    jobMaterials.push(clothMat, patchMat, dirtMat, strawMat, darkClothMat, tieMat);

    addHairAndKnot(baseHairMat, tieMat);
    addPart(outfitTorso, 0.245, 0.22, 0.155, 0, 0.145, 0, clothMat);
    addPart(outfitTorso, 0.105, 0.09, 0.165, 0.075, 0.21, 0, patchMat);
    addPart(outfitTorso, 0.1, 0.07, 0.02, -0.06, 0.095, 0.072, dirtMat);
    addPart(outfitTorso, 0.256, 0.045, 0.166, 0, 0.055, 0, strawMat);
    addPart(outfitTorso, 0.04, 0.08, 0.025, 0.06, 0.015, 0.085, strawMat);
    addPart(outfitTorso, 0.11, 0.08, 0.158, -0.065, 0.0, 0, darkClothMat);
    addPart(outfitTorso, 0.09, 0.06, 0.156, 0.07, 0.012, 0, patchMat);
    addPart(outfitTorso, 0.07, 0.04, 0.158, 0.005, -0.015, 0, dirtMat);

    addPart(rightArm.outfitUpper, 0.095, 0.115, 0.095, 0, -0.055, 0, clothMat);
    addPart(rightArm.outfitUpper, 0.098, 0.032, 0.098, 0, -0.105, 0, dirtMat);
    addPart(leftArm.outfitUpper, 0.095, 0.11, 0.095, 0, -0.052, 0, darkClothMat);
    addPart(leftArm.outfitUpper, 0.099, 0.045, 0.055, 0, -0.035, 0.025, patchMat);

    addPart(rightLeg.outfitThigh, 0.105, 0.11, 0.105, 0, -0.05, 0, clothMat);
    addPart(leftLeg.outfitThigh, 0.105, 0.095, 0.105, 0, -0.044, 0, patchMat);
    addPart(rightLeg.outfitThigh, 0.108, 0.03, 0.108, 0, -0.095, 0, dirtMat);
    addWaraji(strawMat);
  };

  /** 農夫：8色（素体2 + 衣装6）麦わら帽子・野良着・鍬 */
  const applyFarmerOutfit = () => {
    const strawHatMat = makeMat(0xe6c86e, 0.88);  // 3. 麦わら帽子
    const hatShadeMat = makeMat(0xc49f47, 0.9);   // 4. 帽子の陰・帯
    const indigoMat = makeMat(0x456b5e, 0.88);    // 5. 若草・藍染の野良着
    const trouserMat = makeMat(0x524b3f, 0.92);   // 6. 泥付き股引
    const woodMat = makeMat(0x7c5330, 0.84);      // 7. 鍬の柄
    const ironMat = makeMat(0x7e8790, 0.36, 0.65);// 8. 鍬の刃
    jobMaterials.push(strawHatMat, hatShadeMat, indigoMat, trouserMat, woodMat, ironMat);

    // 大きな麦わら帽子
    addPart(outfitHead, 0.38, 0.03, 0.38, 0, 0.21, 0, strawHatMat);
    addPart(outfitHead, 0.26, 0.04, 0.26, 0, 0.24, 0, strawHatMat);
    addPart(outfitHead, 0.15, 0.04, 0.15, 0, 0.275, 0, hatShadeMat);
    addPart(outfitHead, 0.21, 0.025, 0.21, 0, 0.222, 0, hatShadeMat);
    // 顎紐
    addPart(outfitHead, 0.018, 0.09, 0.018, -0.088, 0.115, 0.055, hatShadeMat);
    addPart(outfitHead, 0.018, 0.09, 0.018, 0.088, 0.115, 0.055, hatShadeMat);

    // 野良着
    addPart(outfitTorso, 0.246, 0.24, 0.156, 0, 0.135, 0, indigoMat);
    addPart(outfitTorso, 0.256, 0.042, 0.168, 0, 0.055, 0, strawHatMat);
    addPart(rightArm.outfitUpper, 0.096, 0.115, 0.096, 0, -0.055, 0, indigoMat);
    addPart(leftArm.outfitUpper, 0.096, 0.115, 0.096, 0, -0.055, 0, indigoMat);
    addPart(rightLeg.outfitThigh, 0.106, 0.145, 0.106, 0, -0.072, 0, trouserMat);
    addPart(leftLeg.outfitThigh, 0.106, 0.145, 0.106, 0, -0.072, 0, trouserMat);
    addWaraji(hatShadeMat);

    // 右手：鍬
    rightArm.handSocket.add(createHoe(woodMat, ironMat));
  };

  /** 木こり：8色（素体2 + 衣装6）鉢巻・厚手の上着・斧 */
  const applyLumberjackOutfit = () => {
    const coatMat = makeMat(0x7c462b, 0.88);      // 3. 柿渋の厚手上着
    const vestMat = makeMat(0x3f4e3c, 0.9);       // 4. 苔色の袖無し羽織
    const bandMat = makeMat(0xe8e0d0, 0.86);      // 5. 白鉢巻
    const pantMat = makeMat(0x3a3630, 0.92);      // 6. 濃い股引
    const woodMat = makeMat(0x9a6b3e, 0.82);      // 7. 斧の柄
    const ironMat = makeMat(0x929ba6, 0.3, 0.72); // 8. 斧の刃
    jobMaterials.push(coatMat, vestMat, bandMat, pantMat, woodMat, ironMat);

    addHairAndKnot(baseHairMat, bandMat);
    // 鉢巻
    addPart(outfitHead, 0.205, 0.036, 0.205, 0, 0.17, 0, bandMat);
    addPart(outfitHead, 0.05, 0.08, 0.025, 0.03, 0.145, -0.108, bandMat);

    addPart(outfitTorso, 0.252, 0.245, 0.16, 0, 0.132, 0, coatMat);
    addPart(outfitTorso, 0.264, 0.16, 0.172, 0, 0.17, 0, vestMat);
    addPart(outfitTorso, 0.266, 0.044, 0.176, 0, 0.058, 0, bandMat);
    addPart(rightArm.outfitUpper, 0.098, 0.118, 0.098, 0, -0.056, 0, coatMat);
    addPart(leftArm.outfitUpper, 0.098, 0.118, 0.098, 0, -0.056, 0, coatMat);
    addPart(rightLeg.outfitThigh, 0.108, 0.15, 0.108, 0, -0.075, 0, pantMat);
    addPart(leftLeg.outfitThigh, 0.108, 0.15, 0.108, 0, -0.075, 0, pantMat);
    addWaraji(woodMat);

    // 右手：斧
    rightArm.handSocket.add(createAxe(woodMat, ironMat));
  };

  /** 石工：8色（素体2 + 衣装6）頭に手ぬぐい・革の前掛け・つるはし */
  const applyMinerOutfit = () => {
    const towelMat = makeMat(0xebe6da, 0.88);     // 3. 頭の手ぬぐい
    const shirtMat = makeMat(0x4b5563, 0.9);      // 4. 鉄灰の作業着
    const leatherMat = makeMat(0x8a5229, 0.78);   // 5. 革の前掛け
    const strapMat = makeMat(0x523118, 0.85);     // 6. 革紐・帯
    const woodMat = makeMat(0x9a7346, 0.84);      // 7. つるはしの柄
    const ironMat = makeMat(0x9aa4b0, 0.28, 0.76);// 8. つるはし鉄部
    jobMaterials.push(towelMat, shirtMat, leatherMat, strapMat, woodMat, ironMat);

    // 頭を覆う手ぬぐい（ほっかむり・鉢巻き風）
    addPart(outfitHead, 0.205, 0.072, 0.205, 0, 0.195, -0.004, towelMat);
    addPart(outfitHead, 0.208, 0.042, 0.06, 0, 0.15, -0.088, towelMat);
    addPart(outfitHead, 0.042, 0.085, 0.04, 0, 0.115, -0.105, towelMat);
    addPart(outfitHead, 0.21, 0.022, 0.21, 0, 0.168, 0, strapMat);

    // 灰色の仕事着＋正面の革前掛け
    addPart(outfitTorso, 0.246, 0.25, 0.155, 0, 0.135, 0, shirtMat);
    addPart(outfitTorso, 0.2, 0.22, 0.032, 0, 0.085, 0.086, leatherMat); // 前掛け胸〜膝
    addPart(outfitTorso, 0.258, 0.038, 0.172, 0, 0.062, 0, strapMat); // 腰ベルト
    addPart(outfitTorso, 0.04, 0.14, 0.022, -0.065, 0.21, 0.082, strapMat);
    addPart(outfitTorso, 0.04, 0.14, 0.022, 0.065, 0.21, 0.082, strapMat);

    addPart(rightArm.outfitUpper, 0.095, 0.115, 0.095, 0, -0.055, 0, shirtMat);
    addPart(leftArm.outfitUpper, 0.095, 0.115, 0.095, 0, -0.055, 0, shirtMat);
    addPart(rightLeg.outfitThigh, 0.106, 0.148, 0.106, 0, -0.072, 0, shirtMat);
    addPart(leftLeg.outfitThigh, 0.106, 0.148, 0.106, 0, -0.072, 0, shirtMat);
    addWaraji(strapMat);

    // 右手：つるはし
    rightArm.handSocket.add(createPickaxe(woodMat, ironMat));
  };

  /** 荷運び：8色（素体2 + 衣装6）半纏・鉢巻・天秤棒（積載時荷籠） */
  const applyCarrierOutfit = () => {
    const hantenMat = makeMat(0x2d537a, 0.86);    // 3. 紺の半纏
    const sashMat = makeMat(0xd99638, 0.84);      // 4. 橙の前帯・目印
    const headBandMat = makeMat(0xebe4d4, 0.88);  // 5. 白鉢巻
    const pantMat = makeMat(0x41444c, 0.9);       // 6. 股引
    const poleMat = makeMat(0x8e6234, 0.8);       // 7. 天秤棒
    const basketMat = makeMat(0xc5a258, 0.92);    // 8. 荷籠
    jobMaterials.push(hantenMat, sashMat, headBandMat, pantMat, poleMat, basketMat);

    addHairAndKnot(baseHairMat, headBandMat);
    addPart(outfitHead, 0.205, 0.036, 0.205, 0, 0.172, 0, headBandMat);

    addPart(outfitTorso, 0.25, 0.245, 0.158, 0, 0.135, 0, hantenMat);
    addPart(outfitTorso, 0.26, 0.044, 0.172, 0, 0.06, 0, sashMat);
    addPart(outfitTorso, 0.055, 0.2, 0.025, 0, 0.145, 0.084, headBandMat); // 半纏の襟元
    addPart(rightArm.outfitUpper, 0.095, 0.11, 0.095, 0, -0.052, 0, hantenMat);
    addPart(leftArm.outfitUpper, 0.095, 0.11, 0.095, 0, -0.052, 0, hantenMat);
    addPart(rightLeg.outfitThigh, 0.105, 0.145, 0.105, 0, -0.072, 0, pantMat);
    addPart(leftLeg.outfitThigh, 0.105, 0.145, 0.105, 0, -0.072, 0, pantMat);
    addWaraji(basketMat);

    // 肩に担ぐ天秤棒＋荷籠（運搬中は荷籠表示）
    const pole = createCarryingPole(poleMat, headBandMat, basketMat);
    pole.group.position.set(0.11, 0, 0);
    outfitTorso.add(pole.group);
    cargoGroupRef = pole.cargoGroup;
    cargoGroupRef.visible = isCarrying;
  };

  /** 雑兵（未訓練）：6色（素体2 + 衣装4）武器なし・国色の帯と鉢巻 */
  const applyRecruitOutfit = (factionHex: number) => {
    const tunicMat = makeMat(0x6b7280, 0.9);          // 3. 灰布の筒袖
    const hakamaMat = makeMat(0x374151, 0.92);        // 4. 濃灰の袴
    const factionMat = makeMat(factionHex, 0.65);     // 5. 国色（鉢巻・帯・たすき）
    const strawMat = makeMat(0xc4a65a, 0.92);         // 6. 草鞋・縄
    jobMaterials.push(tunicMat, hakamaMat, factionMat, strawMat);

    // 髪＋国色の鉢巻
    addHairAndKnot(baseHairMat, factionMat);
    addPart(outfitHead, 0.206, 0.036, 0.206, 0, 0.17, 0, factionMat);
    addPart(outfitHead, 0.044, 0.075, 0.022, 0.028, 0.142, -0.108, factionMat);

    // 筒袖・たすき・国色帯（武器なし）
    addPart(outfitTorso, 0.246, 0.245, 0.156, 0, 0.135, 0, tunicMat);
    addPart(outfitTorso, 0.258, 0.044, 0.17, 0, 0.058, 0, factionMat);
    addPart(outfitTorso, 0.045, 0.2, 0.022, -0.04, 0.16, 0.084, factionMat);
    addPart(outfitTorso, 0.045, 0.2, 0.022, 0.04, 0.16, -0.084, factionMat);

    addPart(rightArm.outfitUpper, 0.095, 0.115, 0.095, 0, -0.055, 0, tunicMat);
    addPart(leftArm.outfitUpper, 0.095, 0.115, 0.095, 0, -0.055, 0, tunicMat);
    addPart(rightLeg.outfitThigh, 0.108, 0.15, 0.108, 0, -0.075, 0, hakamaMat);
    addPart(leftLeg.outfitThigh, 0.108, 0.15, 0.108, 0, -0.075, 0, hakamaMat);
    addWaraji(strawMat);
  };

  /** 兵士（室町足軽）：8色（素体2 + 衣装6）黒漆鎧・陣笠・背指物・選択武器 */
  const applySoldierOutfit = (factionHex: number, weaponType: WeaponType) => {
    const lacquerMat = makeMat(0x22252b, 0.36, 0.38);  // 3. 黒漆（陣笠・胴丸・草摺）
    const steelMat = makeMat(0x9ea7b2, 0.26, 0.76);    // 4. 鋼（武器刃・金具）
    const indigoMat = makeMat(0x283b54, 0.85);         // 5. 濃藍（小袖・袴）
    const redOdoshiMat = makeMat(0xaa3228, 0.68);      // 6. 朱縅・紐
    const factionMat = makeMat(factionHex, 0.56, 0.18);// 7. 国色（家紋・背指物・帯）
    const oakWhiteMat = makeMat(0x7c5432, 0.82);       // 8. 樫木（柄・竿・弦アクセント）
    jobMaterials.push(lacquerMat, steelMat, indigoMat, redOdoshiMat, factionMat, oakWhiteMat);

    // 髪と陣笠
    addPart(outfitHead, 0.195, 0.075, 0.195, 0, 0.165, -0.015, baseHairMat);
    addPart(outfitHead, 0.35, 0.032, 0.35, 0, 0.205, 0, lacquerMat);
    addPart(outfitHead, 0.27, 0.036, 0.27, 0, 0.236, 0, lacquerMat);
    addPart(outfitHead, 0.17, 0.032, 0.17, 0, 0.268, 0, lacquerMat);
    addPart(outfitHead, 0.09, 0.024, 0.09, 0, 0.292, 0, lacquerMat);
    addPart(outfitHead, 0.068, 0.055, 0.016, 0, 0.228, 0.135, factionMat);
    addPart(outfitHead, 0.02, 0.085, 0.02, -0.085, 0.11, 0.055, redOdoshiMat);
    addPart(outfitHead, 0.02, 0.085, 0.02, 0.085, 0.11, 0.055, redOdoshiMat);

    // 胴丸＋朱縅＋国色帯＋草摺
    addPart(outfitTorso, 0.24, 0.26, 0.15, 0, 0.13, 0, indigoMat);
    addPart(outfitTorso, 0.26, 0.18, 0.175, 0, 0.15, 0, lacquerMat);
    addPart(outfitTorso, 0.266, 0.024, 0.182, 0, 0.21, 0, redOdoshiMat);
    addPart(outfitTorso, 0.266, 0.024, 0.182, 0, 0.16, 0, redOdoshiMat);
    addPart(outfitTorso, 0.266, 0.024, 0.182, 0, 0.11, 0, redOdoshiMat);
    addPart(outfitTorso, 0.06, 0.03, 0.016, 0, 0.23, 0.092, steelMat);
    addPart(outfitTorso, 0.268, 0.04, 0.186, 0, 0.06, 0, factionMat);

    addPart(outfitTorso, 0.11, 0.09, 0.03, -0.065, 0.0, 0.086, lacquerMat);
    addPart(outfitTorso, 0.11, 0.09, 0.03, 0.065, 0.0, 0.086, lacquerMat);
    addPart(outfitTorso, 0.112, 0.024, 0.032, -0.065, -0.035, 0.086, redOdoshiMat);
    addPart(outfitTorso, 0.112, 0.024, 0.032, 0.065, -0.035, 0.086, redOdoshiMat);
    addPart(outfitTorso, 0.11, 0.09, 0.03, -0.065, 0.0, -0.086, lacquerMat);
    addPart(outfitTorso, 0.11, 0.09, 0.03, 0.065, 0.0, -0.086, lacquerMat);

    // 背指物
    addPart(outfitTorso, 0.03, 0.62, 0.03, 0, 0.36, -0.125, oakWhiteMat);
    addPart(outfitTorso, 0.18, 0.028, 0.028, 0.09, 0.65, -0.125, oakWhiteMat);
    addPart(outfitTorso, 0.18, 0.28, 0.022, 0.09, 0.5, -0.125, factionMat);
    addPart(outfitTorso, 0.185, 0.028, 0.026, 0.09, 0.36, -0.125, redOdoshiMat);

    for (const arm of [rightArm, leftArm]) {
      addPart(arm.outfitUpper, 0.092, 0.12, 0.092, 0, -0.055, 0, indigoMat);
      addPart(arm.outfitUpper, 0.112, 0.04, 0.112, 0, -0.005, 0, lacquerMat);
      addPart(arm.outfitUpper, 0.114, 0.018, 0.114, 0, -0.025, 0, redOdoshiMat);
      addPart(arm.outfitLower, 0.086, 0.095, 0.086, 0, -0.045, 0, lacquerMat);
      addPart(arm.outfitLower, 0.09, 0.02, 0.09, 0, -0.025, 0, steelMat);
    }

    for (const leg of [rightLeg, leftLeg]) {
      addPart(leg.outfitThigh, 0.108, 0.155, 0.108, 0, -0.075, 0, indigoMat);
      addPart(leg.outfitShin, 0.098, 0.095, 0.046, 0, -0.068, 0.038, lacquerMat);
      addPart(leg.outfitShin, 0.092, 0.036, 0.138, 0, -0.162, 0.02, oakWhiteMat);
    }

    // 武器装備
    if (weaponType === 'sword') {
      rightArm.handSocket.add(createSoldierSword(oakWhiteMat, steelMat, factionMat));
    } else if (weaponType === 'bow') {
      rightArm.handSocket.add(createSoldierBow(oakWhiteMat, steelMat));
    } else {
      rightArm.handSocket.add(createSoldierSpear(oakWhiteMat, steelMat, redOdoshiMat));
    }
  };

  const setJob = (job: HumanJob, factionHex = 0xeab308, weaponType: WeaponType = 'spear') => {
    currentJob = job;
    currentWeaponType = weaponType;
    clearOutfit();
    switch (job) {
      case 'farmer':
        applyFarmerOutfit();
        break;
      case 'lumberjack':
        applyLumberjackOutfit();
        break;
      case 'miner':
        applyMinerOutfit();
        break;
      case 'carrier':
        applyCarrierOutfit();
        break;
      case 'recruit':
        applyRecruitOutfit(factionHex);
        break;
      case 'soldier':
        applySoldierOutfit(factionHex, weaponType);
        break;
      default:
        applyUnemployedOutfit();
        break;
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
      // 斧を横に振って切るモーション（仕様書5）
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
      // 耕す・石を掘る（振り下ろしモーション）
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
      rightArm.shoulder.setRotationFromEuler(new THREE.Euler(-1.1 + p * 0.65, -0.3 + p * 0.6, -0.25));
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

  const setAtmosphereTint = (skyColor: THREE.Color, weight: number) => {
    const apply = (mat: THREE.Material) => {
      if (mat instanceof THREE.MeshStandardMaterial) {
        mat.emissive.copy(skyColor);
        mat.emissiveIntensity = weight;
      }
    };
    ownedMaterials.forEach(apply);
    jobMaterials.forEach(apply);
  };

  setJob(initialJob, initialFactionHex, initialWeapon);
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
    setJob,
    setCarrying,
    setHeadYaw,
    getHeadYaw: () => currentHeadYaw,
    equipRight,
    equipLeft,
    resetPose,
    updateMotion,
    setAtmosphereTint,
    dispose: () => {
      clearOutfit();
      hitboxGeo.dispose();
      hitboxMat.dispose();
      clearGroupDeep(root);
      ownedMaterials.forEach((m) => m.dispose());
    },
  };
}

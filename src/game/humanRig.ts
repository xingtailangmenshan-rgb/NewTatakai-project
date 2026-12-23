import * as THREE from 'three';
import type { HumanJob } from './config';

/**
 * 共通素体・関節付きドット調3D人間リグ
 * - どの職業でも根本的な身体構造（頭・胴・上腕/前腕/手ソケット・太もも/すね・足）は固定
 * - 職業変更時は各関節に紐づく outfit グループの中身だけを差し替える
 * - 首は左右に ±80° の範囲で曲がる（setHeadYaw）
 * - 正面はローカル +Z 方向（移動時は進行方向 Math.atan2(dx, dz) へ回転）
 * - 左手・右手に持ち物ソケット（leftHandSocket / rightHandSocket）を備える
 * - 将来のモーション追加を前提に全関節の参照とモーション更新APIを公開
 */

export const HEAD_MAX_YAW_RAD = THREE.MathUtils.degToRad(80);

export interface HumanJoints {
  body: THREE.Group; // 腰〜胴体ルート
  torso: THREE.Group;
  neck: THREE.Group; // 首の左右回転（±80°）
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

export type HumanMotion = 'idle' | 'walk' | 'attention' | 'sleep';

export interface HumanRig {
  root: THREE.Group; // 足元中央ピボット（y=0が接地）
  hitbox: THREE.Mesh; // タッチ・クリック選択用ヒットボックス
  joints: HumanJoints;
  getJob: () => HumanJob;
  setJob: (job: HumanJob, factionHex?: number) => void;
  setHeadYaw: (radians: number) => void;
  getHeadYaw: () => number;
  equipRight: (object: THREE.Object3D | null) => void;
  equipLeft: (object: THREE.Object3D | null) => void;
  resetPose: () => void;
  updateMotion: (dt: number, motion: HumanMotion, timePhase: number) => void;
  setAtmosphereTint: (skyColor: THREE.Color, weight: number) => void;
  dispose: () => void;
}

// === 無職の配色（厳密に6色） ===
const UNEMPLOYED_PALETTE = {
  skin: 0xe5be96, // 1. 肌
  hair: 0x3b2b20, // 2. 黒茶（髪・眉）
  cloth: 0xb8ad94, // 3. 褪せた麻布（ボロボロの着物）
  patch: 0x856e52, // 4. 継ぎ当て・擦れ布
  dirt: 0x594d3d, // 5. 汚れ・破れた裾・陰り
  straw: 0xc4a65a, // 6. 縄帯・ボロ草鞋
} as const;

// === 兵士（室町時代の足軽）の配色（厳密に10色） ===
const SOLDIER_BASE_PALETTE = {
  skin: 0xe5be96, // 1. 肌
  hair: 0x33261d, // 2. 黒茶（髪・眉）
  lacquer: 0x22252b, // 3. 黒漆（陣笠・胴丸・草摺・籠手・脛当）
  steel: 0x9aa2ab, // 4. 鋼灰（槍穂先・鋲・金具）
  indigo: 0x283b54, // 5. 濃藍（小袖・袴）
  redOdoshi: 0xaa3228, // 6. 朱縅（胴の縅糸・草摺縁）
  // 7. 国色/金陣（陣笠の紋・背指物・胴帯：factionHex、既定は自国の黄 #eab308）
  whiteWrap: 0xe6dfd0, // 8. 晒白（手甲・脚絆）
  straw: 0xbfa058, // 9. 藁（草鞋・紐）
  oak: 0x6b472b, // 10. 樫木（長槍の柄・背指物竿）
} as const;

function makeMat(color: number, roughness = 0.8, metalness = 0.0): THREE.MeshStandardMaterial {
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

/** 室町足軽の槍（右手ソケット用） */
function createAshigaruYari(
  oakMat: THREE.Material,
  steelMat: THREE.Material,
  redMat: THREE.Material
): THREE.Group {
  const g = new THREE.Group();
  // 柄を握り中心から上下に伸ばす（少し前傾した構えになりやすい位置）
  addPart(g, 0.032, 0.96, 0.032, 0, 0.24, 0, oakMat);
  // 石突（下端金具）
  addPart(g, 0.038, 0.06, 0.038, 0, -0.24, 0, steelMat);
  // 千段巻（穂先下の朱巻き）
  addPart(g, 0.044, 0.08, 0.044, 0, 0.72, 0, redMat);
  // 穂先（細身ドット刃）
  addPart(g, 0.048, 0.16, 0.022, 0, 0.84, 0, steelMat);
  addPart(g, 0.028, 0.06, 0.018, 0, 0.94, 0, steelMat);
  return g;
}

export function createHumanRig(
  initialJob: HumanJob = 'unemployed',
  initialFactionHex = 0xeab308
): HumanRig {
  const root = new THREE.Group();
  root.name = 'human_rig';

  // 共通素体の基礎マテリアル
  const baseSkinMat = makeMat(UNEMPLOYED_PALETTE.skin, 0.78);
  const baseHairMat = makeMat(UNEMPLOYED_PALETTE.hair, 0.88);
  const ownedMaterials: THREE.Material[] = [baseSkinMat, baseHairMat];

  // === 固定の骨格階層（寸法は全職業共通） ===
  // 身長 約0.78 ワールド単位（1マス幅=1.0に対して見やすく和風建物と調和する比率）
  const body = new THREE.Group();
  body.position.set(0, 0.34, 0); // 腰（股関節高さ）
  root.add(body);

  // タップ/クリック判定用の透明ヒットボックス（寝ている時も体に追従）
  const hitboxGeo = new THREE.BoxGeometry(0.68, 0.92, 0.68);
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
  torso.position.set(0, 0, 0);
  body.add(torso);

  // 素体胴（固定形状）
  addPart(torso, 0.22, 0.26, 0.13, 0, 0.13, 0, baseSkinMat);

  // 首（左右±80°回転）＋頭
  const neck = new THREE.Group();
  neck.position.set(0, 0.26, 0);
  torso.add(neck);

  const head = new THREE.Group();
  head.position.set(0, 0.02, 0);
  neck.add(head);

  // 素体の首・頭部
  addPart(head, 0.08, 0.04, 0.08, 0, 0.01, 0, baseSkinMat);
  addPart(head, 0.18, 0.18, 0.18, 0, 0.12, 0, baseSkinMat);
  // 素体の目（正面 +Z がひと目で分かる）
  addPart(head, 0.028, 0.028, 0.016, -0.044, 0.115, 0.09, baseHairMat);
  addPart(head, 0.028, 0.028, 0.016, 0.044, 0.115, 0.09, baseHairMat);

  // 腕（肩関節 → 上腕 → 肘関節 → 前腕 → 手ソケット）
  const makeArm = (side: -1 | 1) => {
    const shoulder = new THREE.Group();
    shoulder.position.set(side * 0.155, 0.23, 0);
    torso.add(shoulder);
    // 上腕素体
    addPart(shoulder, 0.075, 0.12, 0.075, 0, -0.06, 0, baseSkinMat);

    const elbow = new THREE.Group();
    elbow.position.set(0, -0.12, 0);
    shoulder.add(elbow);
    // 前腕素体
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

  // 左右（キャラクターが +Z を向いたとき、-X が右手、+X が左手）
  const rightArm = makeArm(-1);
  const leftArm = makeArm(1);

  // 脚（股関節 → 太もも → 膝関節 → すね・足）
  const makeLeg = (side: -1 | 1) => {
    const hip = new THREE.Group();
    hip.position.set(side * 0.06, 0, 0);
    body.add(hip);
    addPart(hip, 0.088, 0.16, 0.088, 0, -0.08, 0, baseSkinMat);

    const knee = new THREE.Group();
    knee.position.set(0, -0.16, 0);
    hip.add(knee);
    addPart(knee, 0.082, 0.15, 0.082, 0, -0.075, 0, baseSkinMat);
    // 足先（+Z 方向へ伸びる）
    addPart(knee, 0.086, 0.04, 0.125, 0, -0.16, 0.02, baseSkinMat);

    const outfitThigh = new THREE.Group();
    hip.add(outfitThigh);
    const outfitShin = new THREE.Group();
    knee.add(outfitShin);
    return { hip, knee, outfitThigh, outfitShin };
  };

  const rightLeg = makeLeg(-1);
  const leftLeg = makeLeg(1);

  // 衣装専用スロット（素体と完全分離）
  const outfitHead = new THREE.Group();
  head.add(outfitHead);
  const outfitTorso = new THREE.Group();
  torso.add(outfitTorso);

  let currentJob: HumanJob = initialJob;
  let currentHeadYaw = 0;
  let jobMaterials: THREE.Material[] = [];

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
    jobMaterials.forEach((m) => m.dispose());
    jobMaterials = [];
  };

  const applyUnemployedOutfit = () => {
    // 6色のみ使用（肌・髪は素体と共有し、衣装側4色を追加）
    const hairMat = baseHairMat;
    const clothMat = makeMat(UNEMPLOYED_PALETTE.cloth, 0.94);
    const patchMat = makeMat(UNEMPLOYED_PALETTE.patch, 0.95);
    const dirtMat = makeMat(UNEMPLOYED_PALETTE.dirt, 0.96);
    const strawMat = makeMat(UNEMPLOYED_PALETTE.straw, 0.92);
    jobMaterials.push(clothMat, patchMat, dirtMat, strawMat);

    // ボサボサの髪と小さな髷
    addPart(outfitHead, 0.2, 0.06, 0.2, 0, 0.195, -0.005, hairMat);
    addPart(outfitHead, 0.195, 0.09, 0.06, 0, 0.14, -0.075, hairMat);
    addPart(outfitHead, 0.055, 0.11, 0.04, -0.088, 0.135, -0.015, hairMat);
    addPart(outfitHead, 0.055, 0.11, 0.04, 0.088, 0.135, -0.015, hairMat);
    addPart(outfitHead, 0.06, 0.055, 0.07, 0, 0.22, -0.055, hairMat);
    addPart(outfitHead, 0.066, 0.02, 0.024, 0, 0.225, -0.025, strawMat); // 髪紐

    // ボロボロの麻の着物（段差・破れ・継ぎ当て表現）
    addPart(outfitTorso, 0.245, 0.22, 0.155, 0, 0.145, 0, clothMat);
    // 左肩の継ぎ当て
    addPart(outfitTorso, 0.105, 0.09, 0.165, 0.075, 0.21, 0, patchMat);
    // 右腹の泥汚れと破れ跡
    addPart(outfitTorso, 0.1, 0.07, 0.02, -0.06, 0.095, 0.072, dirtMat);
    // 縄帯（少し傾きのある擦り切れ帯）
    addPart(outfitTorso, 0.256, 0.045, 0.166, 0, 0.055, 0, strawMat);
    addPart(outfitTorso, 0.04, 0.08, 0.025, 0.06, 0.015, 0.085, strawMat);
    // 不揃いに擦り切れた腰裾
    addPart(outfitTorso, 0.11, 0.08, 0.158, -0.065, 0.0, 0, clothMat);
    addPart(outfitTorso, 0.09, 0.06, 0.156, 0.07, 0.012, 0, patchMat);
    addPart(outfitTorso, 0.07, 0.04, 0.158, 0.005, -0.015, 0, dirtMat);

    // 擦り切れた袖（肩〜上腕、片袖に継ぎ当て）
    addPart(rightArm.outfitUpper, 0.095, 0.115, 0.095, 0, -0.055, 0, clothMat);
    addPart(rightArm.outfitUpper, 0.098, 0.032, 0.098, 0, -0.105, 0, dirtMat);
    addPart(leftArm.outfitUpper, 0.095, 0.11, 0.095, 0, -0.052, 0, clothMat);
    addPart(leftArm.outfitUpper, 0.099, 0.045, 0.055, 0, -0.035, 0.025, patchMat);

    // ボロ裾のかかった腿（少し膝が露出）
    addPart(rightLeg.outfitThigh, 0.105, 0.11, 0.105, 0, -0.05, 0, clothMat);
    addPart(leftLeg.outfitThigh, 0.105, 0.095, 0.105, 0, -0.044, 0, patchMat);
    addPart(rightLeg.outfitThigh, 0.108, 0.03, 0.108, 0, -0.095, 0, dirtMat);

    // すねの汚れとボロ草鞋
    addPart(rightLeg.outfitShin, 0.092, 0.03, 0.135, 0, -0.165, 0.02, strawMat);
    addPart(leftLeg.outfitShin, 0.092, 0.03, 0.135, 0, -0.165, 0.02, strawMat);
    addPart(rightLeg.outfitShin, 0.088, 0.04, 0.088, 0, -0.12, 0, dirtMat);
  };

  const applySoldierOutfit = (factionHex: number) => {
    // 10色のみ使用（1.肌 2.髪 は素体と共有し、8色を追加 → 合計10色ちょうど）
    const hairMat = baseHairMat;
    const lacquerMat = makeMat(SOLDIER_BASE_PALETTE.lacquer, 0.36, 0.35);
    const steelMat = makeMat(SOLDIER_BASE_PALETTE.steel, 0.28, 0.72);
    const indigoMat = makeMat(SOLDIER_BASE_PALETTE.indigo, 0.85);
    const redMat = makeMat(SOLDIER_BASE_PALETTE.redOdoshi, 0.68);
    const factionMat = makeMat(factionHex, 0.58, 0.15);
    const whiteMat = makeMat(SOLDIER_BASE_PALETTE.whiteWrap, 0.86);
    const strawMat = makeMat(SOLDIER_BASE_PALETTE.straw, 0.9);
    const oakMat = makeMat(SOLDIER_BASE_PALETTE.oak, 0.82);
    jobMaterials.push(lacquerMat, steelMat, indigoMat, redMat, factionMat, whiteMat, strawMat, oakMat);

    // 髪と鉢巻（黒漆の陣笠の下から覗く）
    addPart(outfitHead, 0.195, 0.08, 0.195, 0, 0.165, -0.015, hairMat);
    addPart(outfitHead, 0.198, 0.025, 0.198, 0, 0.165, 0, whiteMat); // 鉢巻
    // 室町足軽の陣笠（段差のある円錐状ドット笠＋家紋）
    addPart(outfitHead, 0.35, 0.032, 0.35, 0, 0.205, 0, lacquerMat);
    addPart(outfitHead, 0.27, 0.036, 0.27, 0, 0.236, 0, lacquerMat);
    addPart(outfitHead, 0.17, 0.032, 0.17, 0, 0.268, 0, lacquerMat);
    addPart(outfitHead, 0.09, 0.024, 0.09, 0, 0.292, 0, lacquerMat);
    addPart(outfitHead, 0.068, 0.055, 0.016, 0, 0.228, 0.135, factionMat); // 正面家紋
    // 顎紐
    addPart(outfitHead, 0.02, 0.085, 0.02, -0.085, 0.11, 0.055, redMat);
    addPart(outfitHead, 0.02, 0.085, 0.02, 0.085, 0.11, 0.055, redMat);

    // 小袖（濃藍の下衣）＋黒漆の胴丸（具足）
    addPart(outfitTorso, 0.24, 0.26, 0.15, 0, 0.13, 0, indigoMat);
    addPart(outfitTorso, 0.26, 0.18, 0.175, 0, 0.15, 0, lacquerMat);
    // 朱縅の段（胸・腹の威糸表現）
    addPart(outfitTorso, 0.266, 0.024, 0.182, 0, 0.21, 0, redMat);
    addPart(outfitTorso, 0.266, 0.024, 0.182, 0, 0.16, 0, redMat);
    addPart(outfitTorso, 0.266, 0.024, 0.182, 0, 0.11, 0, redMat);
    // 胸の金具・国色の腰帯
    addPart(outfitTorso, 0.06, 0.03, 0.016, 0, 0.23, 0.092, steelMat);
    addPart(outfitTorso, 0.268, 0.04, 0.186, 0, 0.06, 0, factionMat);
    // 草摺（腰を囲む黒漆＋朱縁の垂れ板）
    addPart(outfitTorso, 0.11, 0.09, 0.03, -0.065, 0.0, 0.086, lacquerMat);
    addPart(outfitTorso, 0.11, 0.09, 0.03, 0.065, 0.0, 0.086, lacquerMat);
    addPart(outfitTorso, 0.112, 0.024, 0.032, -0.065, -0.035, 0.086, redMat);
    addPart(outfitTorso, 0.112, 0.024, 0.032, 0.065, -0.035, 0.086, redMat);
    addPart(outfitTorso, 0.11, 0.09, 0.03, -0.065, 0.0, -0.086, lacquerMat);
    addPart(outfitTorso, 0.11, 0.09, 0.03, 0.065, 0.0, -0.086, lacquerMat);
    addPart(outfitTorso, 0.03, 0.09, 0.16, -0.132, 0.0, 0, lacquerMat);
    addPart(outfitTorso, 0.03, 0.09, 0.16, 0.132, 0.0, 0, lacquerMat);

    // 背指物（足軽の背旗）
    addPart(outfitTorso, 0.03, 0.62, 0.03, 0, 0.36, -0.125, oakMat);
    addPart(outfitTorso, 0.18, 0.028, 0.028, 0.09, 0.65, -0.125, oakMat);
    addPart(outfitTorso, 0.18, 0.28, 0.022, 0.09, 0.5, -0.125, factionMat);
    addPart(outfitTorso, 0.185, 0.028, 0.026, 0.09, 0.36, -0.125, redMat);
    addPart(outfitTorso, 0.06, 0.05, 0.06, 0, 0.17, -0.105, strawMat); // 指物受け縄

    // 両腕：小袖＋肩当て（小袖型の黒漆）＋籠手＋白手甲
    for (const arm of [rightArm, leftArm]) {
      addPart(arm.outfitUpper, 0.092, 0.12, 0.092, 0, -0.055, 0, indigoMat);
      addPart(arm.outfitUpper, 0.112, 0.04, 0.112, 0, -0.005, 0, lacquerMat);
      addPart(arm.outfitUpper, 0.114, 0.018, 0.114, 0, -0.025, 0, redMat);
      addPart(arm.outfitLower, 0.086, 0.095, 0.086, 0, -0.045, 0, lacquerMat);
      addPart(arm.outfitLower, 0.09, 0.02, 0.09, 0, -0.025, 0, steelMat);
      addPart(arm.outfitLower, 0.082, 0.032, 0.082, 0, -0.095, 0, whiteMat);
    }

    // 両脚：濃藍の袴＋白脚絆＋黒漆の脛当＋草鞋
    for (const leg of [rightLeg, leftLeg]) {
      addPart(leg.outfitThigh, 0.108, 0.155, 0.108, 0, -0.075, 0, indigoMat);
      addPart(leg.outfitShin, 0.094, 0.095, 0.094, 0, -0.048, 0, whiteMat);
      addPart(leg.outfitShin, 0.098, 0.095, 0.046, 0, -0.068, 0.038, lacquerMat);
      addPart(leg.outfitShin, 0.1, 0.018, 0.098, 0, -0.035, 0, strawMat);
      addPart(leg.outfitShin, 0.092, 0.036, 0.138, 0, -0.162, 0.02, strawMat);
      addPart(leg.outfitShin, 0.088, 0.028, 0.088, 0, -0.132, 0, indigoMat);
    }

    // 右手ソケットに室町足軽の槍を装備
    const yari = createAshigaruYari(oakMat, steelMat, redMat);
    yari.rotation.set(0.18, 0, 0);
    rightArm.handSocket.add(yari);
  };

  const setJob = (job: HumanJob, factionHex = 0xeab308) => {
    currentJob = job;
    clearOutfit();
    if (job === 'soldier') {
      applySoldierOutfit(factionHex);
    } else {
      applyUnemployedOutfit();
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
      // 仰向け（背中を地面につけ、顔と胴体を真上 +Y に向ける）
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

    if (motion === 'walk') {
      const swing = Math.sin(timePhase);
      const bounce = Math.abs(Math.cos(timePhase)) * 0.025;
      body.position.y = 0.34 + bounce;
      torso.rotation.set(0.06, Math.sin(timePhase) * 0.06, 0);

      // 脚の歩行関節（膝曲げ付き）
      leftLeg.hip.rotation.x = swing * 0.52;
      leftLeg.knee.rotation.x = Math.max(0, -swing) * 0.55;
      rightLeg.hip.rotation.x = -swing * 0.52;
      rightLeg.knee.rotation.x = Math.max(0, swing) * 0.55;

      // 腕の振り（肘曲げ付き）
      leftArm.shoulder.rotation.x = -swing * 0.44;
      leftArm.elbow.rotation.x = -0.22 - Math.max(0, swing) * 0.25;
      if (currentJob === 'soldier') {
        // 兵士は槍を軽く構えたまま歩く
        rightArm.shoulder.rotation.x = -0.35 - swing * 0.14;
        rightArm.elbow.rotation.x = -0.32;
      } else {
        rightArm.shoulder.rotation.x = swing * 0.44;
        rightArm.elbow.rotation.x = -0.22 - Math.max(0, -swing) * 0.25;
      }
    } else if (motion === 'attention') {
      // 兵士の待機姿勢（槍を真っ直ぐ支えて呼吸）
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
      // 通常の立ち待機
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

  setJob(initialJob, initialFactionHex);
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
    setJob,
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

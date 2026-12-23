import * as THREE from 'three';
import { GAME_CONFIG, type BiomeType } from './config';
import { createRng } from './noise';
import type { MapData } from './types';

/**
 * 100×100ボクセル地形を最適化された単一BufferGeometryで構築する
 * - 頂点カラー＋ピクセル調ノイズテクスチャで高フレームレートかつ美しいドット立体感
 * - 季節（春・夏・秋・冬）の色味調整をサポート
 * - 建設で地形を平らにした際も高速に再構築可能
 * - 松・竹・岩・葦をInstancedMeshで大量配置
 * - 統治範囲の外周線を国別カラーで地形に沿って太く描画
 */

function createGroundPixelTexture(): THREE.CanvasTexture {
  const size = 16;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  let s = 4201;
  const rand = () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const edge = x === 0 || y === 0 ? -10 : 0;
      const v = Math.min(255, Math.max(195, Math.round(240 + (rand() - 0.5) * 26 + edge)));
      ctx.fillStyle = `rgb(${v},${v},${v})`;
      ctx.fillRect(x, y, 1, 1);
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.magFilter = THREE.NearestFilter;
  tex.minFilter = THREE.NearestMipmapLinearFilter;
  return tex;
}

const SEASON_TINTS: Record<string, Record<BiomeType, THREE.Color>> = {
  春: {
    water: new THREE.Color(0x3f849d),
    swamp: new THREE.Color(0x62774f),
    plains: new THREE.Color(0x90b35e),
    forest: new THREE.Color(0x5b8a48),
    mountain: new THREE.Color(0x807f79),
    snow: new THREE.Color(0xeaf0f5),
  },
  夏: {
    water: new THREE.Color(0x337694),
    swamp: new THREE.Color(0x556b43),
    plains: new THREE.Color(0x7ca34b),
    forest: new THREE.Color(0x4a7b3b),
    mountain: new THREE.Color(0x7c7b75),
    snow: new THREE.Color(0xdfe6ed),
  },
  秋: {
    water: new THREE.Color(0x3b6e87),
    swamp: new THREE.Color(0x6d6c45),
    plains: new THREE.Color(0xafa056),
    forest: new THREE.Color(0x8b6a3a),
    mountain: new THREE.Color(0x7f7972),
    snow: new THREE.Color(0xe6eaee),
  },
  冬: {
    water: new THREE.Color(0x3d677e),
    swamp: new THREE.Color(0x5b6457),
    plains: new THREE.Color(0x9da696),
    forest: new THREE.Color(0x4c6855),
    mountain: new THREE.Color(0x8b9098),
    snow: new THREE.Color(0xf2f6fa),
  },
};

export interface TreeInfo {
  id: number;
  wx: number;
  wz: number;
  tx: number;
  tz: number;
  y: number;
}

export interface TerrainVisuals {
  root: THREE.Group;
  terrainMesh: THREE.Mesh;
  waterMesh: THREE.Mesh;
  decorGroup: THREE.Group;
  borderGroup: THREE.Group;
  gridLines: THREE.LineSegments;
  rebuildTerrain: (season: string) => void;
  rebuildBorders: () => void;
  clearDecorInRect: (originX: number, originZ: number, size: number) => void;
  findNearestTree: (originX: number, originZ: number, rectSize: number, maxRadius: number) => TreeInfo | null;
  countTreesInRadius: (originX: number, originZ: number, rectSize: number, maxRadius: number) => number;
  removeTreeById: (id: number) => boolean;
  getTreeObstaclesNear: (wx: number, wz: number, radius: number) => Array<{ wx: number; wz: number }>;
  setGridVisible: (visible: boolean) => void;
  setAtmosphereTint: (skyColor: THREE.Color, weight: number) => void;
  dispose: () => void;
}

const _color = new THREE.Color();
const _sideColor = new THREE.Color();
const _dummy = new THREE.Object3D();

export function createTerrainVisuals(
  map: MapData,
  maxAnisotropy: number,
  initialSeason = '春'
): TerrainVisuals {
  const root = new THREE.Group();
  const size = map.size;
  const half = size / 2;

  const groundTex = createGroundPixelTexture();
  groundTex.anisotropy = Math.min(8, maxAnisotropy);

  const terrainMat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    map: groundTex,
    roughness: 0.88,
    metalness: 0.0,
  });

  const terrainMesh = new THREE.Mesh(new THREE.BufferGeometry(), terrainMat);
  terrainMesh.receiveShadow = true;
  terrainMesh.castShadow = true;
  terrainMesh.name = 'voxel_terrain';
  root.add(terrainMesh);

  // 水面オーバーレイ（川や湖の上を少し透過した光沢水で覆う）
  const waterMat = new THREE.MeshStandardMaterial({
    color: 0x3a87a6,
    roughness: 0.16,
    metalness: 0.12,
    transparent: true,
    opacity: 0.72,
    depthWrite: false,
  });
  const waterMesh = new THREE.Mesh(new THREE.BufferGeometry(), waterMat);
  waterMesh.receiveShadow = true;
  waterMesh.renderOrder = 1;
  root.add(waterMesh);

  // 周囲に広がる遠景の水面スカート（空虚な切れ目を防ぎ、霧に溶かす）
  const horizonWaterGeo = new THREE.PlaneGeometry(520, 520);
  horizonWaterGeo.rotateX(-Math.PI / 2);
  const horizonWaterMat = new THREE.MeshStandardMaterial({
    color: 0x2f6880,
    roughness: 0.35,
    metalness: 0.08,
  });
  const horizonWater = new THREE.Mesh(horizonWaterGeo, horizonWaterMat);
  horizonWater.position.set(0, GAME_CONFIG.map.seaLevel - 0.12, 0);
  horizonWater.receiveShadow = true;
  root.add(horizonWater);

  // 装飾（松・竹・岩・葦）用グループ
  const decorGroup = new THREE.Group();
  root.add(decorGroup);

  // 統治範囲の外周線グループ
  const borderGroup = new THREE.Group();
  root.add(borderGroup);

  // 建設モード用マス目グリッド線（地形の高さに沿って描画）
  const gridMat = new THREE.LineBasicMaterial({
    color: 0xffffff,
    transparent: true,
    opacity: 0.28,
    depthWrite: false,
  });
  const gridLines = new THREE.LineSegments(new THREE.BufferGeometry(), gridMat);
  gridLines.visible = false;
  gridLines.renderOrder = 2;
  root.add(gridLines);

  // 各タイルの装飾位置を事前に確定
  interface DecorItem {
    id: number;
    tx: number;
    tz: number;
    kind: 'pine' | 'bamboo' | 'rock' | 'reed';
    ox: number;
    oz: number;
    scale: number;
    rot: number;
    tint: number;
    removed: boolean;
  }

  let nextDecorId = 1;
  const decorItems: DecorItem[] = [];
  const treeTileLookup = new Map<number, DecorItem[]>();
  const registerDecor = (item: DecorItem) => {
    decorItems.push(item);
    if (item.kind === 'pine' || item.kind === 'bamboo') {
      const key = item.tz * size + item.tx;
      let list = treeTileLookup.get(key);
      if (!list) {
        list = [];
        treeTileLookup.set(key, list);
      }
      list.push(item);
    }
  };

  const rng = createRng(map.numericSeed ^ 0x77112233);
  for (let z = 0; z < size; z++) {
    for (let x = 0; x < size; x++) {
      const t = map.tiles[z * size + x];
      if (t.isRiver || t.biome === 'water') continue;
      if (t.biome === 'forest') {
        const count = rng() < 0.65 ? 1 : 2;
        for (let k = 0; k < count; k++) {
          registerDecor({
            id: nextDecorId++,
            tx: x,
            tz: z,
            kind: rng() < 0.62 ? 'pine' : 'bamboo',
            ox: (rng() - 0.5) * 0.52,
            oz: (rng() - 0.5) * 0.52,
            scale: 0.85 + rng() * 0.32,
            rot: rng() * Math.PI * 2,
            tint: 0.9 + rng() * 0.2,
            removed: false,
          });
        }
        t.hasDecor = true;
      } else if (t.biome === 'mountain' && rng() < 0.24) {
        registerDecor({
          id: nextDecorId++,
          tx: x,
          tz: z,
          kind: 'rock',
          ox: (rng() - 0.5) * 0.4,
          oz: (rng() - 0.5) * 0.4,
          scale: 0.75 + rng() * 0.5,
          rot: rng() * Math.PI * 2,
          tint: 0.88 + rng() * 0.22,
          removed: false,
        });
        t.hasDecor = true;
      } else if (t.biome === 'plains' && rng() < 0.032) {
        registerDecor({
          id: nextDecorId++,
          tx: x,
          tz: z,
          kind: rng() < 0.6 ? 'pine' : 'bamboo',
          ox: (rng() - 0.5) * 0.4,
          oz: (rng() - 0.5) * 0.4,
          scale: 0.8 + rng() * 0.25,
          rot: rng() * Math.PI * 2,
          tint: 0.92 + rng() * 0.16,
          removed: false,
        });
        t.hasDecor = true;
      } else if (t.biome === 'swamp' && rng() < 0.28) {
        registerDecor({
          id: nextDecorId++,
          tx: x,
          tz: z,
          kind: 'reed',
          ox: (rng() - 0.5) * 0.45,
          oz: (rng() - 0.5) * 0.45,
          scale: 0.8 + rng() * 0.35,
          rot: rng() * Math.PI * 2,
          tint: 0.9 + rng() * 0.18,
          removed: false,
        });
        t.hasDecor = true;
      }
    }
  }

  // InstancedMesh ジオメトリ & マテリアル
  const pineTrunkGeo = new THREE.BoxGeometry(0.18, 0.55, 0.18);
  pineTrunkGeo.translate(0, 0.275, 0);
  const pineLeaf1Geo = new THREE.BoxGeometry(0.76, 0.26, 0.72);
  pineLeaf1Geo.translate(0, 0.62, 0);
  const pineLeaf2Geo = new THREE.BoxGeometry(0.48, 0.24, 0.46);
  pineLeaf2Geo.translate(0, 0.86, 0);

  const bambooGeo = new THREE.BoxGeometry(0.1, 1.15, 0.1);
  bambooGeo.translate(0, 0.575, 0);
  const bambooTopGeo = new THREE.BoxGeometry(0.36, 0.26, 0.34);
  bambooTopGeo.translate(0, 1.15, 0);

  const rockGeo = new THREE.BoxGeometry(0.48, 0.34, 0.44);
  rockGeo.translate(0, 0.17, 0);

  const reedGeo = new THREE.BoxGeometry(0.08, 0.42, 0.08);
  reedGeo.translate(0, 0.21, 0);

  const trunkMat = new THREE.MeshStandardMaterial({ color: 0x5c3e26, roughness: 0.9 });
  const pineLeafMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.85 });
  const bambooMat = new THREE.MeshStandardMaterial({ color: 0x629648, roughness: 0.65 });
  const rockMat = new THREE.MeshStandardMaterial({ color: 0x7a7973, roughness: 0.92 });
  const reedMat = new THREE.MeshStandardMaterial({ color: 0x7e8a4a, roughness: 0.88 });

  let lastSeason = initialSeason;

  const rebuildDecor = (season: string) => {
    while (decorGroup.children.length > 0) {
      decorGroup.remove(decorGroup.children[0]);
    }
    const pines = decorItems.filter((d) => !d.removed && d.kind === 'pine');
    const bamboos = decorItems.filter((d) => !d.removed && d.kind === 'bamboo');
    const rocks = decorItems.filter((d) => !d.removed && d.kind === 'rock');
    const reeds = decorItems.filter((d) => !d.removed && d.kind === 'reed');

    const leafBase =
      season === '秋'
        ? new THREE.Color(0x9b5a34)
        : season === '冬'
        ? new THREE.Color(0x3f614f)
        : new THREE.Color(0x356436);

    if (pines.length > 0) {
      const mTrunk = new THREE.InstancedMesh(pineTrunkGeo, trunkMat, pines.length);
      const mLeaf1 = new THREE.InstancedMesh(pineLeaf1Geo, pineLeafMat, pines.length);
      const mLeaf2 = new THREE.InstancedMesh(pineLeaf2Geo, pineLeafMat, pines.length);
      mTrunk.castShadow = true;
      mLeaf1.castShadow = true;
      mLeaf1.receiveShadow = true;
      mLeaf2.castShadow = true;
      for (let i = 0; i < pines.length; i++) {
        const it = pines[i];
        const t = map.tiles[it.tz * size + it.tx];
        const wx = it.tx - half + 0.5 + it.ox;
        const wz = it.tz - half + 0.5 + it.oz;
        _dummy.position.set(wx, t.height, wz);
        _dummy.rotation.set(0, it.rot, 0);
        _dummy.scale.setScalar(it.scale);
        _dummy.updateMatrix();
        mTrunk.setMatrixAt(i, _dummy.matrix);
        mLeaf1.setMatrixAt(i, _dummy.matrix);
        mLeaf2.setMatrixAt(i, _dummy.matrix);

        // 春はときどき薄紅の桜、秋は紅葉混ぜで季節感を演出
        if (season === '春' && (i % 13 === 0)) {
          _color.setHex(0xeba6b8).multiplyScalar(it.tint);
        } else if (season === '秋' && (i % 4 === 0)) {
          _color.setHex(0xc44c2e).multiplyScalar(it.tint);
        } else {
          _color.copy(leafBase).multiplyScalar(it.tint);
        }
        mLeaf1.setColorAt(i, _color);
        _color.multiplyScalar(1.08);
        mLeaf2.setColorAt(i, _color);
      }
      mTrunk.instanceMatrix.needsUpdate = true;
      mLeaf1.instanceMatrix.needsUpdate = true;
      mLeaf2.instanceMatrix.needsUpdate = true;
      if (mLeaf1.instanceColor) mLeaf1.instanceColor.needsUpdate = true;
      if (mLeaf2.instanceColor) mLeaf2.instanceColor.needsUpdate = true;
      mTrunk.computeBoundingSphere();
      mLeaf1.computeBoundingSphere();
      mLeaf2.computeBoundingSphere();
      decorGroup.add(mTrunk, mLeaf1, mLeaf2);
    }

    if (bamboos.length > 0) {
      const mStem = new THREE.InstancedMesh(bambooGeo, bambooMat, bamboos.length);
      const mTop = new THREE.InstancedMesh(bambooTopGeo, bambooMat, bamboos.length);
      mStem.castShadow = true;
      mTop.castShadow = true;
      for (let i = 0; i < bamboos.length; i++) {
        const it = bamboos[i];
        const t = map.tiles[it.tz * size + it.tx];
        const wx = it.tx - half + 0.5 + it.ox;
        const wz = it.tz - half + 0.5 + it.oz;
        _dummy.position.set(wx, t.height, wz);
        _dummy.rotation.set(0, it.rot, 0);
        _dummy.scale.set(it.scale, it.scale * 1.15, it.scale);
        _dummy.updateMatrix();
        mStem.setMatrixAt(i, _dummy.matrix);
        mTop.setMatrixAt(i, _dummy.matrix);
        _color.setHex(0x6fa14a).multiplyScalar(it.tint);
        mTop.setColorAt(i, _color);
      }
      mStem.instanceMatrix.needsUpdate = true;
      mTop.instanceMatrix.needsUpdate = true;
      if (mTop.instanceColor) mTop.instanceColor.needsUpdate = true;
      mStem.computeBoundingSphere();
      mTop.computeBoundingSphere();
      decorGroup.add(mStem, mTop);
    }

    if (rocks.length > 0) {
      const mRock = new THREE.InstancedMesh(rockGeo, rockMat, rocks.length);
      mRock.castShadow = true;
      mRock.receiveShadow = true;
      for (let i = 0; i < rocks.length; i++) {
        const it = rocks[i];
        const t = map.tiles[it.tz * size + it.tx];
        const wx = it.tx - half + 0.5 + it.ox;
        const wz = it.tz - half + 0.5 + it.oz;
        _dummy.position.set(wx, t.height, wz);
        _dummy.rotation.set(0, it.rot, 0);
        _dummy.scale.set(it.scale, it.scale * 0.85, it.scale);
        _dummy.updateMatrix();
        mRock.setMatrixAt(i, _dummy.matrix);
        _color.setHex(0x88867f).multiplyScalar(it.tint);
        mRock.setColorAt(i, _color);
      }
      mRock.instanceMatrix.needsUpdate = true;
      if (mRock.instanceColor) mRock.instanceColor.needsUpdate = true;
      mRock.computeBoundingSphere();
      decorGroup.add(mRock);
    }

    if (reeds.length > 0) {
      const mReed = new THREE.InstancedMesh(reedGeo, reedMat, reeds.length);
      for (let i = 0; i < reeds.length; i++) {
        const it = reeds[i];
        const t = map.tiles[it.tz * size + it.tx];
        const wx = it.tx - half + 0.5 + it.ox;
        const wz = it.tz - half + 0.5 + it.oz;
        _dummy.position.set(wx, t.height, wz);
        _dummy.rotation.set(0, it.rot, 0);
        _dummy.scale.setScalar(it.scale);
        _dummy.updateMatrix();
        mReed.setMatrixAt(i, _dummy.matrix);
      }
      mReed.instanceMatrix.needsUpdate = true;
      mReed.computeBoundingSphere();
      decorGroup.add(mReed);
    }
  };

  const rebuildTerrain = (season: string) => {
    lastSeason = season;
    const palette = SEASON_TINTS[season] ?? SEASON_TINTS['春'];

    const pos: number[] = [];
    const norm: number[] = [];
    const col: number[] = [];
    const uv: number[] = [];

    const wPos: number[] = [];
    const wNorm: number[] = [];
    const wUv: number[] = [];

    const pushQuad = (
      ax: number, ay: number, az: number,
      bx: number, by: number, bz: number,
      cx: number, cy: number, cz: number,
      dx: number, dy: number, dz: number,
      nx: number, ny: number, nz: number,
      r: number, g: number, b: number
    ) => {
      pos.push(
        ax, ay, az, bx, by, bz, cx, cy, cz,
        ax, ay, az, cx, cy, cz, dx, dy, dz
      );
      for (let i = 0; i < 6; i++) {
        norm.push(nx, ny, nz);
        col.push(r, g, b);
      }
      uv.push(0, 0, 1, 0, 1, 1, 0, 0, 1, 1, 0, 1);
    };

    const baseFloor = -1.5;

    for (let z = 0; z < size; z++) {
      for (let x = 0; x < size; x++) {
        const t = map.tiles[z * size + x];
        const wx0 = x - half;
        const wx1 = wx0 + 1;
        const wz0 = z - half;
        const wz1 = wz0 + 1;
        const topY = t.isRiver ? Math.max(GAME_CONFIG.map.seaLevel - 0.18, t.height - 0.2) : t.height;

        const checker = ((x + z) & 1) === 0 ? 1.0 : 0.955;
        if (t.isRiver) {
          if (t.isFord) {
            // 浅瀬（飛び石風の明るい色）
            _color.setHex(0xb8ab90).multiplyScalar(checker);
          } else {
            _color.setHex(0x4b7485).multiplyScalar(checker);
          }
        } else if (t.surface === 'sand') {
          _color.setHex(season === '冬' ? 0xc8c0aa : 0xd2be8d).multiplyScalar(checker);
        } else {
          _color.copy(palette[t.biome]).multiplyScalar(checker);
        }

        // 上面
        pushQuad(
          wx0, topY, wz1,
          wx1, topY, wz1,
          wx1, topY, wz0,
          wx0, topY, wz0,
          0, 1, 0,
          _color.r, _color.g, _color.b
        );

        // 河川・水域の透過水面
        if (t.isRiver && !t.isFord) {
          const wy = topY + 0.14;
          wPos.push(
            wx0, wy, wz1, wx1, wy, wz1, wx1, wy, wz0,
            wx0, wy, wz1, wx1, wy, wz0, wx0, wy, wz0
          );
          for (let i = 0; i < 6; i++) wNorm.push(0, 1, 0);
          wUv.push(0, 0, 1, 0, 1, 1, 0, 0, 1, 1, 0, 1);
        } else if (t.biome === 'water') {
          const wy = GAME_CONFIG.map.seaLevel - 0.04;
          wPos.push(
            wx0, wy, wz1, wx1, wy, wz1, wx1, wy, wz0,
            wx0, wy, wz1, wx1, wy, wz0, wx0, wy, wz0
          );
          for (let i = 0; i < 6; i++) wNorm.push(0, 1, 0);
          wUv.push(0, 0, 1, 0, 1, 1, 0, 0, 1, 1, 0, 1);
        }

        // 側面（隣より高い場合だけ生成して高速化）
        const sideHex = t.surface === 'sand' ? 0xb49f73 : GAME_CONFIG.biomes[t.biome].sideHex;
        _sideColor.setHex(sideHex);

        // +Z (South)
        const nhS = z < size - 1
          ? (map.tiles[(z + 1) * size + x].isRiver
              ? Math.max(GAME_CONFIG.map.seaLevel - 0.18, map.tiles[(z + 1) * size + x].height - 0.2)
              : map.tiles[(z + 1) * size + x].height)
          : baseFloor;
        if (topY > nhS) {
          pushQuad(
            wx0, nhS, wz1, wx1, nhS, wz1, wx1, topY, wz1, wx0, topY, wz1,
            0, 0, 1,
            _sideColor.r * 0.94, _sideColor.g * 0.94, _sideColor.b * 0.94
          );
        }
        // -Z (North)
        const nhN = z > 0
          ? (map.tiles[(z - 1) * size + x].isRiver
              ? Math.max(GAME_CONFIG.map.seaLevel - 0.18, map.tiles[(z - 1) * size + x].height - 0.2)
              : map.tiles[(z - 1) * size + x].height)
          : baseFloor;
        if (topY > nhN) {
          pushQuad(
            wx1, nhN, wz0, wx0, nhN, wz0, wx0, topY, wz0, wx1, topY, wz0,
            0, 0, -1,
            _sideColor.r * 0.82, _sideColor.g * 0.82, _sideColor.b * 0.82
          );
        }
        // +X (East)
        const nhE = x < size - 1
          ? (map.tiles[z * size + (x + 1)].isRiver
              ? Math.max(GAME_CONFIG.map.seaLevel - 0.18, map.tiles[z * size + (x + 1)].height - 0.2)
              : map.tiles[z * size + (x + 1)].height)
          : baseFloor;
        if (topY > nhE) {
          pushQuad(
            wx1, nhE, wz1, wx1, nhE, wz0, wx1, topY, wz0, wx1, topY, wz1,
            1, 0, 0,
            _sideColor.r * 0.88, _sideColor.g * 0.88, _sideColor.b * 0.88
          );
        }
        // -X (West)
        const nhW = x > 0
          ? (map.tiles[z * size + (x - 1)].isRiver
              ? Math.max(GAME_CONFIG.map.seaLevel - 0.18, map.tiles[z * size + (x - 1)].height - 0.2)
              : map.tiles[z * size + (x - 1)].height)
          : baseFloor;
        if (topY > nhW) {
          pushQuad(
            wx0, nhW, wz0, wx0, nhW, wz1, wx0, topY, wz1, wx0, topY, wz0,
            -1, 0, 0,
            _sideColor.r * 0.78, _sideColor.g * 0.78, _sideColor.b * 0.78
          );
        }
      }
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(norm, 3));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    terrainMesh.geometry.dispose();
    terrainMesh.geometry = geo;

    const wGeo = new THREE.BufferGeometry();
    wGeo.setAttribute('position', new THREE.Float32BufferAttribute(wPos, 3));
    wGeo.setAttribute('normal', new THREE.Float32BufferAttribute(wNorm, 3));
    wGeo.setAttribute('uv', new THREE.Float32BufferAttribute(wUv, 2));
    waterMesh.geometry.dispose();
    waterMesh.geometry = wGeo;

    // 建設モード用グリッド線を地形上面に密着させて構築
    const gPos: number[] = [];
    for (let z = 0; z < size; z++) {
      for (let x = 0; x < size; x++) {
        const t = map.tiles[z * size + x];
        if (t.biome === 'water') continue;
        const wx0 = x - half;
        const wx1 = wx0 + 1;
        const wz0 = z - half;
        const wz1 = wz0 + 1;
        const gy = (t.isRiver ? Math.max(GAME_CONFIG.map.seaLevel - 0.18, t.height - 0.2) : t.height) + 0.035;
        // North & West edges + South/East boundary edges
        gPos.push(wx0, gy, wz0, wx1, gy, wz0);
        gPos.push(wx0, gy, wz0, wx0, gy, wz1);
        if (z === size - 1) gPos.push(wx0, gy, wz1, wx1, gy, wz1);
        if (x === size - 1) gPos.push(wx1, gy, wz0, wx1, gy, wz1);
      }
    }
    const gGeo = new THREE.BufferGeometry();
    gGeo.setAttribute('position', new THREE.Float32BufferAttribute(gPos, 3));
    gridLines.geometry.dispose();
    gridLines.geometry = gGeo;

    rebuildDecor(season);
  };

  /** 国別の統治範囲外周を太めの立体リボン線で描画 */
  const rebuildBorders = () => {
    while (borderGroup.children.length > 0) {
      const child = borderGroup.children[0] as THREE.Mesh;
      if (child.geometry) child.geometry.dispose();
      if (child.material instanceof THREE.Material) child.material.dispose();
      borderGroup.remove(child);
    }

    const thickness = 0.24;
    const stripHeight = 0.14;
    const segsByNation = new Map<number, Array<{ x0: number; z0: number; x1: number; z1: number; y: number }>>();

    const pushSeg = (nId: number, x0: number, z0: number, x1: number, z1: number, y: number) => {
      let arr = segsByNation.get(nId);
      if (!arr) {
        arr = [];
        segsByNation.set(nId, arr);
      }
      arr.push({ x0, z0, x1, z1, y });
    };

    for (let z = 0; z < size; z++) {
      for (let x = 0; x < size; x++) {
        const t = map.tiles[z * size + x];
        if (t.nationId < 0) continue;
        const nId = t.nationId;
        const wx = x - half;
        const wz = z - half;
        const y = t.height + 0.08;

        // North edge
        if (z === 0 || map.tiles[(z - 1) * size + x].nationId !== nId) {
          pushSeg(nId, wx, wz, wx + 1, wz, y);
        }
        // South edge
        if (z === size - 1 || map.tiles[(z + 1) * size + x].nationId !== nId) {
          pushSeg(nId, wx, wz + 1, wx + 1, wz + 1, y);
        }
        // West edge
        if (x === 0 || map.tiles[z * size + (x - 1)].nationId !== nId) {
          pushSeg(nId, wx, wz, wx, wz + 1, y);
        }
        // East edge
        if (x === size - 1 || map.tiles[z * size + (x + 1)].nationId !== nId) {
          pushSeg(nId, wx + 1, wz, wx + 1, wz + 1, y);
        }
      }
    }

    const boxGeo = new THREE.BoxGeometry(1, stripHeight, thickness);
    segsByNation.forEach((segs, nId) => {
      const palette = GAME_CONFIG.nations.find((p) => p.id === nId) ?? GAME_CONFIG.nations[0];
      const mat = new THREE.MeshStandardMaterial({
        color: palette.borderHex,
        emissive: palette.borderHex,
        emissiveIntensity: palette.isPlayer ? 0.42 : 0.25,
        roughness: 0.4,
        polygonOffset: true,
        polygonOffsetFactor: -1,
        polygonOffsetUnits: -1,
      });
      const inst = new THREE.InstancedMesh(boxGeo, mat, segs.length);
      for (let i = 0; i < segs.length; i++) {
        const s = segs[i];
        const mx = (s.x0 + s.x1) * 0.5;
        const mz = (s.z0 + s.z1) * 0.5;
        const isHoriz = Math.abs(s.z1 - s.z0) < 0.01;
        _dummy.position.set(mx, s.y, mz);
        _dummy.rotation.set(0, isHoriz ? 0 : Math.PI / 2, 0);
        _dummy.scale.set(1.06, 1, palette.isPlayer ? 1.25 : 1.0);
        _dummy.updateMatrix();
        inst.setMatrixAt(i, _dummy.matrix);
      }
      inst.instanceMatrix.needsUpdate = true;
      inst.computeBoundingSphere();
      inst.renderOrder = 3;
      borderGroup.add(inst);
    });
  };

  const clearDecorInRect = (originX: number, originZ: number, rectSize: number) => {
    let changed = false;
    for (const d of decorItems) {
      if (
        !d.removed &&
        d.tx >= originX &&
        d.tx < originX + rectSize &&
        d.tz >= originZ &&
        d.tz < originZ + rectSize
      ) {
        d.removed = true;
        changed = true;
      }
    }
    if (changed) {
      rebuildDecor(lastSeason);
    }
  };

  const findNearestTree = (
    originX: number,
    originZ: number,
    rectSize: number,
    maxRadius: number
  ): TreeInfo | null => {
    const cx = originX + rectSize * 0.5;
    const cz = originZ + rectSize * 0.5;
    const minX = Math.max(0, Math.floor(cx - maxRadius));
    const maxX = Math.min(size - 1, Math.ceil(cx + maxRadius));
    const minZ = Math.max(0, Math.floor(cz - maxRadius));
    const maxZ = Math.min(size - 1, Math.ceil(cz + maxRadius));
    const maxDistSq = maxRadius * maxRadius;

    let best: TreeInfo | null = null;
    let bestDistSq = Infinity;
    for (let z = minZ; z <= maxZ; z++) {
      for (let x = minX; x <= maxX; x++) {
        const list = treeTileLookup.get(z * size + x);
        if (!list) continue;
        for (const d of list) {
          if (d.removed) continue;
          const dx = d.tx + 0.5 + d.ox - cx;
          const dz = d.tz + 0.5 + d.oz - cz;
          const dSq = dx * dx + dz * dz;
          if (dSq <= maxDistSq && dSq < bestDistSq) {
            bestDistSq = dSq;
            const t = map.tiles[d.tz * size + d.tx];
            best = {
              id: d.id,
              wx: d.tx - half + 0.5 + d.ox,
              wz: d.tz - half + 0.5 + d.oz,
              tx: d.tx,
              tz: d.tz,
              y: t.height,
            };
          }
        }
      }
    }
    return best;
  };

  const countTreesInRadius = (
    originX: number,
    originZ: number,
    rectSize: number,
    maxRadius: number
  ): number => {
    const cx = originX + rectSize * 0.5;
    const cz = originZ + rectSize * 0.5;
    const minX = Math.max(0, Math.floor(cx - maxRadius));
    const maxX = Math.min(size - 1, Math.ceil(cx + maxRadius));
    const minZ = Math.max(0, Math.floor(cz - maxRadius));
    const maxZ = Math.min(size - 1, Math.ceil(cz + maxRadius));
    const maxDistSq = maxRadius * maxRadius;
    let count = 0;
    for (let z = minZ; z <= maxZ; z++) {
      for (let x = minX; x <= maxX; x++) {
        const list = treeTileLookup.get(z * size + x);
        if (!list) continue;
        for (const d of list) {
          if (d.removed) continue;
          const dx = d.tx + 0.5 + d.ox - cx;
          const dz = d.tz + 0.5 + d.oz - cz;
          if (dx * dx + dz * dz <= maxDistSq) {
            count++;
          }
        }
      }
    }
    return count;
  };

  const removeTreeById = (id: number): boolean => {
    for (const d of decorItems) {
      if (d.id === id && !d.removed) {
        d.removed = true;
        rebuildDecor(lastSeason);
        return true;
      }
    }
    return false;
  };

  const getTreeObstaclesNear = (
    wx: number,
    wz: number,
    radius: number
  ): Array<{ wx: number; wz: number }> => {
    const cx = Math.floor(wx + half);
    const cz = Math.floor(wz + half);
    const r = Math.ceil(radius);
    const out: Array<{ wx: number; wz: number }> = [];
    for (let z = cz - r; z <= cz + r; z++) {
      for (let x = cx - r; x <= cx + r; x++) {
        if (x < 0 || z < 0 || x >= size || z >= size) continue;
        const list = treeTileLookup.get(z * size + x);
        if (!list) continue;
        for (const d of list) {
          if (d.removed) continue;
          const twx = d.tx - half + 0.5 + d.ox;
          const twz = d.tz - half + 0.5 + d.oz;
          if (Math.hypot(twx - wx, twz - wz) <= radius) {
            out.push({ wx: twx, wz: twz });
          }
        }
      }
    }
    return out;
  };

  const setGridVisible = (visible: boolean) => {
    gridLines.visible = visible;
  };

  const setAtmosphereTint = (skyColor: THREE.Color, weight: number) => {
    terrainMat.emissive.copy(skyColor);
    terrainMat.emissiveIntensity = weight * 0.85;
    waterMat.emissive.copy(skyColor);
    waterMat.emissiveIntensity = weight * 1.15;
    horizonWaterMat.emissive.copy(skyColor);
    horizonWaterMat.emissiveIntensity = weight * 1.1;

    trunkMat.emissive.copy(skyColor);
    trunkMat.emissiveIntensity = weight * 0.85;
    pineLeafMat.emissive.copy(skyColor);
    pineLeafMat.emissiveIntensity = weight * 0.85;
    bambooMat.emissive.copy(skyColor);
    bambooMat.emissiveIntensity = weight * 0.85;
    rockMat.emissive.copy(skyColor);
    rockMat.emissiveIntensity = weight * 0.85;
    reedMat.emissive.copy(skyColor);
    reedMat.emissiveIntensity = weight * 0.85;
  };

  // 初回ビルド
  rebuildTerrain(initialSeason);

  return {
    root,
    terrainMesh,
    waterMesh,
    decorGroup,
    borderGroup,
    gridLines,
    rebuildTerrain,
    rebuildBorders,
    clearDecorInRect,
    findNearestTree,
    countTreesInRadius,
    removeTreeById,
    getTreeObstaclesNear,
    setGridVisible,
    setAtmosphereTint,
    dispose: () => {
      terrainMesh.geometry.dispose();
      terrainMat.dispose();
      waterMesh.geometry.dispose();
      waterMat.dispose();
      horizonWaterGeo.dispose();
      horizonWaterMat.dispose();
      gridLines.geometry.dispose();
      gridMat.dispose();
      groundTex.dispose();
      pineTrunkGeo.dispose();
      pineLeaf1Geo.dispose();
      pineLeaf2Geo.dispose();
      bambooGeo.dispose();
      bambooTopGeo.dispose();
      rockGeo.dispose();
      reedGeo.dispose();
      trunkMat.dispose();
      pineLeafMat.dispose();
      bambooMat.dispose();
      rockMat.dispose();
      reedMat.dispose();
      borderGroup.children.forEach((c) => {
        const mesh = c as THREE.Mesh;
        if (mesh.geometry) mesh.geometry.dispose();
        if (mesh.material instanceof THREE.Material) mesh.material.dispose();
      });
    },
  };
}

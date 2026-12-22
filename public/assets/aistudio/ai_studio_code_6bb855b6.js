    const MAP_SIZE = 500;
    const MAX_ELEVATION = 20.0;
    const SEA_LEVEL = 0.5;
    const MAX_BUILD_SLOPE = 1.35;

    const BIOME = {
      WATER: 0,
      SWAMP: 1,
      PLAINS: 2,
      FOREST: 3,
      MOUNTAIN: 4
    };

    const SURFACE = {
      WATER: 0,
      SWAMP: 1,
      PLAINS: 2,
      FOREST: 3,
      ROCK: 4,
      SNOW: 5,
      SAND: 6
    };

    function generateTerrainFromSeed(seed) {
      const total = MAP_SIZE * MAP_SIZE;
      const biome = new Uint8Array(total);
      const surface = new Uint8Array(total);
      const height = new Float32Array(total);
      const waterHeight = new Float32Array(total);
      const riverFlow = new Float32Array(total);
      const slope = new Float32Array(total);
      const buildable = new Uint8Array(total);
      const waterAptitude = new Uint8Array(total);
      const biomeCounts = [0, 0, 0, 0, 0];

      const rawField = new Float32Array(total);
      const moistField = new Float32Array(total);
      const plainsField = new Float32Array(total);

      // =====================================================================
      // STEP 1: ベース地形生成（パーリンノイズ＋リッジ変形＋非線形標高スケーリング）
      // =====================================================================
      const ang1 = hash2D(3, 7, seed) * Math.PI;
      const ang2 = ang1 + 0.85 + hash2D(11, 17, seed) * 0.65;
      const c1 = Math.cos(ang1), s1 = Math.sin(ang1);
      const c2 = Math.cos(ang2), s2 = Math.sin(ang2);

      const seaAngle = hash2D(29, 43, seed) * Math.PI * 2;
      const seaDx = Math.cos(seaAngle), seaDz = Math.sin(seaAngle);

      let maxRaw = -Infinity;
      let minRaw = Infinity;

      for (let z = 0; z < MAP_SIZE; z++) {
        for (let x = 0; x < MAP_SIZE; x++) {
          const idx = z * MAP_SIZE + x;
          const e = perlinFbm(x, z, seed);
          const warpX = x + (perlin2D(x + 40, z + 15, 96, seed + 131) - 0.5) * 44;
          const warpZ = z + (perlin2D(x + 190, z + 75, 96, seed + 173) - 0.5) * 44;

          const u1 = warpX * c1 - warpZ * s1;
          const v1 = warpX * s1 + warpZ * c1;
          const ridge1 = 1.0 - Math.abs(perlin2D(u1 * 0.56 + 120, v1 * 1.28 + 120, 88, seed + 201) * 2.0 - 1.0);

          const u2 = warpX * c2 - warpZ * s2;
          const v2 = warpX * s2 + warpZ * c2;
          const ridge2 = 1.0 - Math.abs(perlin2D(u2 * 0.72 + 40, v2 * 1.22 + 200, 44, seed + 257) * 2.0 - 1.0);

          const detailRidge = 1.0 - Math.abs(perlin2D(warpX * 1.25 + 80, warpZ * 1.25 + 160, 24, seed + 293) * 2.0 - 1.0);

          const nx = (x - MAP_SIZE * 0.5) / (MAP_SIZE * 0.5);
          const nz = (z - MAP_SIZE * 0.5) / (MAP_SIZE * 0.5);
          const seaProj = nx * seaDx + nz * seaDz;
          const edgeDist = Math.hypot(nx, nz);
          const seaDrop = Math.max(0, seaProj - 0.12) * 0.46 + Math.max(0, edgeDist - 0.76) * 0.36;
          const basinGuard = Math.max(0, 0.42 - Math.hypot(nx * 1.05, nz * 1.05)) * 0.14;

          const passVal = perlin2D(x + 260, z + 170, 74, seed + 307);
          const passCut = Math.max(0, 0.42 - passVal) * 0.16;

          const rVal =
            e * 0.38 +
            Math.pow(ridge1, 1.8) * 0.40 +
            Math.pow(ridge2, 1.7) * 0.22 +
            Math.pow(detailRidge, 2.0) * 0.08 +
            basinGuard -
            seaDrop -
            passCut;

          rawField[idx] = rVal;
          if (rVal > maxRaw) maxRaw = rVal;
          if (rVal < minRaw) minRaw = rVal;

          moistField[idx] =
            perlin2D(x + 310, z + 90, 96, seed + 311) * 0.58 +
            perlin2D(x + 60, z + 140, 38, seed + 359) * 0.28 +
            perlin2D(x + 180, z + 220, 14, seed + 409) * 0.14;

          plainsField[idx] =
            perlin2D(x + 90, z + 280, 92, seed + 503) * 0.68 +
            perlin2D(x + 210, z + 60, 28, seed + 547) * 0.32;
        }
      }

      // 海水面クォンタイル閾値調整（全体の約42%〜45%を海域に）
      const rawSpan = Math.max(0.001, maxRaw - minRaw);
      const hist = new Uint32Array(256);
      for (let i = 0; i < total; i++) {
        const bin = Math.min(255, Math.max(0, Math.floor(((rawField[i] - minRaw) / rawSpan) * 255)));
        hist[bin]++;
      }
      const targetSeaRatio = 0.42 + hash2D(71, 103, seed) * 0.03;
      const targetSeaCount = Math.floor(total * targetSeaRatio);
      let acc = 0, seaBin = 104;
      for (let b = 0; b < 256; b++) {
        acc += hist[b];
        if (acc >= targetSeaCount) { seaBin = b; break; }
      }
      const seaNorm = Math.max(0.18, Math.min(0.72, (seaBin + 0.5) / 256));

      // 非線形標高スケーリング（頂上付近の鋭い峰の増幅）
      for (let z = 0; z < MAP_SIZE; z++) {
        for (let x = 0; x < MAP_SIZE; x++) {
          const i = z * MAP_SIZE + x;
          const n = Math.min(1, Math.max(0, (rawField[i] - minRaw) / rawSpan));
          if (n <= seaNorm) {
            height[i] = 0.0;
          } else {
            const lt = (n - seaNorm) / Math.max(0.001, 1.0 - seaNorm);
            let h = 0.5 + Math.pow(lt, 2.35) * (MAX_ELEVATION - 0.5);
            if (h > 7.5) {
              const altT = Math.min(1.0, (h - 7.5) / (MAX_ELEVATION - 7.5));
              const crag = perlin2D(x, z, 6.8, seed + 701) * 2.0 - 1.0;
              const sharpSpike = (hash2D(x, z, seed + 743) - 0.5) * 2.0;
              const delta = (crag * 2.7 + sharpSpike * 1.4) * Math.pow(altT, 1.75);
              h = Math.max(7.0, Math.min(MAX_ELEVATION, h + delta));
            }
            height[i] = h;
          }
        }
      }

      // =====================================================================
      // STEP 2: 河川ネットワークの自動掘削（源流探索・谷筋追跡・海面デルタ形成）
      // =====================================================================
      const riverNoiseSeedA = seed + 4153;
      const riverNoiseSeedB = seed + 7919;
      const sampleRiverRidge = (px, pz) => {
        const low = perlin2D(px, pz, 92, riverNoiseSeedA);
        const mid = perlin2D(px, pz, 36, riverNoiseSeedB);
        const hi = perlin2D(px, pz, 15, riverNoiseSeedA + 97);
        const combined = low * 0.60 + mid * 0.28 + hi * 0.12;
        const dev = Math.abs(combined - 0.5);
        return dev <= 0.085 ? 1.0 : Math.max(0.0, 1.0 - (dev - 0.085) / 0.30);
      };

      // 源流の自動選定（標高が適した高所からスタート）
      const headwaters = [];
      const candSources = [];
      for (let z = 30; z < MAP_SIZE - 30; z += 16) {
        for (let x = 30; x < MAP_SIZE - 30; x += 16) {
          const jx = x + Math.floor((hash2D(x, z, seed + 613) - 0.5) * 10);
          const jz = z + Math.floor((hash2D(x, z, seed + 619) - 0.5) * 10);
          const h = height[jz * MAP_SIZE + jx];
          if (h >= 6.0 && h <= 18.5) {
            const ridgeBoost = sampleRiverRidge(jx, jz) * 2.6;
            candSources.push({ x: jx, z: jz, h, rank: h + ridgeBoost });
          }
        }
      }
      candSources.sort((a, b) => b.rank - a.rank);
      for (const s of candSources) {
        if (headwaters.length >= 10) break;
        if (headwaters.every((hw) => Math.hypot(hw.x - s.x, hw.z - s.z) >= 56)) {
          headwaters.push(s);
        }
      }

      // 海洋連結チェック（孤立した水たまりを「沼地」へ補正するステップ2.5を含む）
      // ... (中略: carveChannel, 縁辺海洋BFS探索, 勾配スコアによる河川ルーティング) ...

      // =====================================================================
      // STEP 3: バイオーム（地質・植生）の厳格な標高帯割り当て
      // =====================================================================
      for (let z = 0; z < MAP_SIZE; z++) {
        for (let x = 0; x < MAP_SIZE; x++) {
          const idx = z * MAP_SIZE + x;
          const h = height[idx];
          const sl = slope[idx];
          const wd = waterDist[idx];
          const m = moistField[idx];

          if (h <= 0.0 || isRiverMask[idx] === 1) {
            surface[idx] = SURFACE.WATER;
            biome[idx] = BIOME.WATER;
            buildable[idx] = 0;
          } else if (lockedRock[idx] === 1 || h >= 17.0) {
            surface[idx] = h >= 17.0 ? SURFACE.SNOW : SURFACE.ROCK;
            biome[idx] = BIOME.MOUNTAIN;
            buildable[idx] = h >= 17.0 && sl <= MAX_BUILD_SLOPE ? 1 : 0;
          } else if (h >= 9.0) {
            surface[idx] = SURFACE.ROCK;
            biome[idx] = BIOME.MOUNTAIN;
            buildable[idx] = sl <= MAX_BUILD_SLOPE ? 1 : 0;
          } else if (forcedSwamp[idx] === 1 || (h >= 0.5 && h <= 1.5 && wd <= 12 && sl <= 0.5 && m > 0.60)) {
            surface[idx] = SURFACE.SWAMP;
            biome[idx] = BIOME.SWAMP;
            buildable[idx] = sl <= MAX_BUILD_SLOPE ? 1 : 0;
          } else if (h >= 1.0 && h <= 10.0 && m > 0.38) {
            surface[idx] = SURFACE.FOREST;
            biome[idx] = BIOME.FOREST;
            buildable[idx] = sl <= MAX_BUILD_SLOPE ? 1 : 0;
          } else {
            surface[idx] = SURFACE.PLAINS;
            biome[idx] = BIOME.PLAINS;
            buildable[idx] = sl <= MAX_BUILD_SLOPE ? 1 : 0;
          }
        }
      }

      // 海岸線の砂地（SAND）化および河川周辺の森林（FOREST）強制適用処理
      // ...

      return { biome, surface, height, waterHeight, riverFlow, slope, buildable, biomeCounts };
    }
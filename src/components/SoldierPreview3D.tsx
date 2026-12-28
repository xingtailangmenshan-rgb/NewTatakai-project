import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import type { WeaponType } from '../game/config';
import { createHumanRig } from '../game/humanRig';

const snapshotCache = new Map<string, string>();
let sharedRenderer: THREE.WebGLRenderer | null = null;
let sharedScene: THREE.Scene | null = null;
let sharedCamera: THREE.PerspectiveCamera | null = null;
let webglUnavailable = false;

function ensureSharedRenderer(width = 240, height = 280): boolean {
  if (webglUnavailable) return false;
  if (sharedRenderer && sharedScene && sharedCamera) {
    sharedRenderer.setSize(width, height, false);
    sharedCamera.aspect = width / height;
    sharedCamera.updateProjectionMatrix();
    return true;
  }
  try {
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      alpha: true,
      preserveDrawingBuffer: true,
    });
    renderer.setPixelRatio(1);
    renderer.setSize(width, height, false);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.setClearColor(0x000000, 0);

    const scene = new THREE.Scene();
    const hemi = new THREE.HemisphereLight(0xfff6e0, 0x3b3328, 1.35);
    scene.add(hemi);
    const key = new THREE.DirectionalLight(0xfff0cc, 1.8);
    key.position.set(2.4, 3.6, 2.8);
    scene.add(key);
    const rim = new THREE.DirectionalLight(0xaad4ff, 0.85);
    rim.position.set(-2.5, 1.8, -2.0);
    scene.add(rim);

    // 簡易台座
    const baseGeo = new THREE.CylinderGeometry(0.46, 0.52, 0.08, 20);
    const baseMat = new THREE.MeshStandardMaterial({
      color: 0x3b3224,
      roughness: 0.78,
      metalness: 0.15,
    });
    const base = new THREE.Mesh(baseGeo, baseMat);
    base.position.set(0, -0.04, 0);
    scene.add(base);

    const camera = new THREE.PerspectiveCamera(32, width / height, 0.1, 20);
    camera.position.set(0.75, 1.02, 2.38);
    camera.lookAt(0, 0.52, 0);

    sharedRenderer = renderer;
    sharedScene = scene;
    sharedCamera = camera;
    return true;
  } catch {
    webglUnavailable = true;
    return false;
  }
}

function renderSoldierSnapshot(
  weapon: WeaponType,
  level: number,
  bannerHex: number
): string | null {
  const normWeapon = weapon === 'bow' ? 'bow' : 'sword';
  const lv = Math.max(1, Math.min(3, Math.floor(level || 1)));
  const key = `${normWeapon}_lv${lv}_${bannerHex}`;
  const hit = snapshotCache.get(key);
  if (hit) return hit;

  if (!ensureSharedRenderer(240, 280) || !sharedRenderer || !sharedScene || !sharedCamera) {
    return null;
  }
  const rig = createHumanRig('soldier', bannerHex, normWeapon, lv);
  rig.root.rotation.y = 0.36;
  rig.updateMotion(0, 'attention', 0.25);
  sharedScene.add(rig.root);
  sharedRenderer.render(sharedScene, sharedCamera);
  const url = sharedRenderer.domElement.toDataURL('image/png');
  sharedScene.remove(rig.root);
  rig.dispose();
  snapshotCache.set(key, url);
  return url;
}

interface SoldierPreview3DProps {
  weapon: WeaponType;
  level: number;
  bannerHex?: number;
  mode?: 'snapshot' | 'live';
  className?: string;
}

export const SoldierPreview3D: React.FC<SoldierPreview3DProps> = ({
  weapon,
  level,
  bannerHex = 0xd9a426,
  mode = 'snapshot',
  className = '',
}) => {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const [snapUrl, setSnapUrl] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);

  const normWeapon = weapon === 'bow' ? 'bow' : 'sword';
  const lv = Math.max(1, Math.min(3, Math.floor(level || 1)));

  useEffect(() => {
    if (mode !== 'snapshot') return;
    const url = renderSoldierSnapshot(normWeapon, lv, bannerHex);
    if (url) {
      setSnapUrl(url);
      setFailed(false);
    } else {
      setFailed(true);
    }
  }, [mode, normWeapon, lv, bannerHex]);

  useEffect(() => {
    if (mode !== 'live') return;
    const host = mountRef.current;
    if (!host) return;
    let disposed = false;
    let rafId = 0;
    let renderer: THREE.WebGLRenderer | null = null;
    let rig: ReturnType<typeof createHumanRig> | null = null;
    let baseGeo: THREE.CylinderGeometry | null = null;
    let baseMat: THREE.MeshStandardMaterial | null = null;
    let ringGeo: THREE.TorusGeometry | null = null;
    let ringMat: THREE.MeshStandardMaterial | null = null;

    try {
      const width = Math.max(180, host.clientWidth || 260);
      const height = Math.max(200, host.clientHeight || 280);
      renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
      renderer.setSize(width, height);
      renderer.outputColorSpace = THREE.SRGBColorSpace;
      renderer.setClearColor(0x000000, 0);
      host.innerHTML = '';
      host.appendChild(renderer.domElement);

      const scene = new THREE.Scene();
      scene.add(new THREE.HemisphereLight(0xfff6e0, 0x3b3328, 1.45));
      const key = new THREE.DirectionalLight(0xfff0cc, 2.0);
      key.position.set(2.4, 3.6, 2.8);
      scene.add(key);
      const rim = new THREE.DirectionalLight(0xaad4ff, 0.95);
      rim.position.set(-2.5, 1.8, -2.0);
      scene.add(rim);

      baseGeo = new THREE.CylinderGeometry(0.54, 0.62, 0.09, 28);
      baseMat = new THREE.MeshStandardMaterial({
        color: 0x4b3f2b,
        roughness: 0.72,
        metalness: 0.25,
      });
      const base = new THREE.Mesh(baseGeo, baseMat);
      base.position.set(0, -0.045, 0);
      scene.add(base);

      // 金の装飾リング
      ringGeo = new THREE.TorusGeometry(0.54, 0.018, 8, 32);
      ringMat = new THREE.MeshStandardMaterial({
        color: 0xeab308,
        roughness: 0.35,
        metalness: 0.75,
      });
      const ring = new THREE.Mesh(ringGeo, ringMat);
      ring.rotation.x = Math.PI / 2;
      ring.position.set(0, 0.004, 0);
      scene.add(ring);

      rig = createHumanRig('soldier', bannerHex, normWeapon, lv);
      scene.add(rig.root);

      const camera = new THREE.PerspectiveCamera(32, width / height, 0.1, 20);
      camera.position.set(0.35, 0.96, 2.32);
      camera.lookAt(0, 0.54, 0);

      const t0 = performance.now();
      const tick = (now: number) => {
        if (disposed || !renderer || !rig) return;
        const elapsed = (now - t0) / 1000;
        rig.root.rotation.y = elapsed * 0.58 + 0.32;
        rig.updateMotion(0.016, 'attention', elapsed * 1.2);
        renderer.render(scene, camera);
        rafId = requestAnimationFrame(tick);
      };
      rafId = requestAnimationFrame(tick);
      setFailed(false);
    } catch {
      setFailed(true);
    }

    return () => {
      disposed = true;
      cancelAnimationFrame(rafId);
      if (rig) rig.dispose();
      if (baseGeo) baseGeo.dispose();
      if (baseMat) baseMat.dispose();
      if (ringGeo) ringGeo.dispose();
      if (ringMat) ringMat.dispose();
      if (renderer) {
        renderer.dispose();
      }
    };
  }, [mode, normWeapon, lv, bannerHex]);

  if (mode === 'live' && !failed) {
    return (
      <div
        ref={mountRef}
        className={`relative flex items-center justify-center overflow-hidden ${className}`}
      />
    );
  }

  if (snapUrl && !failed) {
    return (
      <div className={`relative flex items-center justify-center overflow-hidden ${className}`}>
        <img
          src={snapUrl}
          alt={`Lv.${lv} 兵士`}
          className="h-full w-full object-contain drop-shadow-[0_6px_12px_rgba(0,0,0,0.55)]"
          draggable={false}
        />
      </div>
    );
  }

  return (
    <div
      className={`flex items-center justify-center text-[#d4af6a] ${className}`}
      aria-label={`Lv.${lv} 兵士`}
    >
      <svg viewBox="0 0 64 64" className="h-20 w-20 opacity-85" fill="none" stroke="currentColor" strokeWidth="2.5">
        <circle cx="32" cy="18" r="8" fill="#3a3226" />
        <path d="M18 52c0-10 6-18 14-18s14 8 14 18" fill="#2c261c" />
        <path d={normWeapon === 'bow' ? 'M46 12c6 12 6 24 0 36M46 12v36' : 'M44 10l4 42M41 18h10'} stroke="#f5cb5c" />
      </svg>
    </div>
  );
};

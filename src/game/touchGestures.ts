/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

/**
 * 高精度マルチタッチジェスチャーマネージャー (1本指：タップ/パン、2本指：ピンチズーム・回転・パン)
 */
export interface TouchGestureManager {
  dispose: () => void;
}

export function initTouchGestureManager(
  domElement: HTMLElement,
  callbacks: {
    onTap: (x: number, y: number) => void;
    onPan: (dx: number, dy: number) => void;
    onZoom: (factor: number) => void;
    onRotate: (dTheta: number) => void;
    isBlocked?: () => boolean;
  }
): TouchGestureManager {
  const touches = new Map<number, { x: number; y: number }>();
  let startX = 0;
  let startY = 0;
  let lastDist = 0;
  let lastAngle = 0;
  let isDragging = false;
  let isTapCandidate = false;
  let startTime = 0;

  const isUiTarget = (target: EventTarget | null): boolean => {
    if (callbacks.isBlocked?.()) return true;
    if (!(target instanceof HTMLElement)) return false;
    return Boolean(
      target.closest('button') ||
        target.closest('input') ||
        target.closest('textarea') ||
        target.closest('select') ||
        target.closest('label') ||
        target.closest('[role="dialog"]') ||
        target.closest('[data-ui-block="true"]') ||
        target.closest('.ui-panel')
    );
  };

  const getCenter = () => {
    let sx = 0, sy = 0;
    const n = touches.size;
    if (n === 0) return { x: 0, y: 0 };
    touches.forEach(t => {
      sx += t.x;
      sy += t.y;
    });
    return { x: sx / n, y: sy / n };
  };

  const getDistanceAndAngle = () => {
    const pts = Array.from(touches.values());
    if (pts.length < 2) return { dist: 0, angle: 0 };
    const dx = pts[1].x - pts[0].x;
    const dy = pts[1].y - pts[0].y;
    return {
      dist: Math.hypot(dx, dy),
      angle: Math.atan2(dy, dx),
    };
  };

  const onTouchStart = (e: TouchEvent) => {
    if (isUiTarget(e.target)) {
      touches.clear();
      isDragging = false;
      isTapCandidate = false;
      return;
    }

    e.preventDefault();

    for (let i = 0; i < e.changedTouches.length; i++) {
      const t = e.changedTouches[i];
      touches.set(t.identifier, { x: t.clientX, y: t.clientY });
    }

    if (touches.size === 1) {
      const center = getCenter();
      startX = center.x;
      startY = center.y;
      isDragging = false;
      isTapCandidate = true;
      startTime = performance.now();
    } else if (touches.size === 2) {
      isTapCandidate = false;
      isDragging = true;
      const da = getDistanceAndAngle();
      lastDist = da.dist;
      lastAngle = da.angle;
      const center = getCenter();
      startX = center.x;
      startY = center.y;
    }
  };

  const onTouchMove = (e: TouchEvent) => {
    if (touches.size === 0) return;
    if (isUiTarget(e.target)) {
      touches.clear();
      isDragging = false;
      isTapCandidate = false;
      return;
    }

    e.preventDefault();

    for (let i = 0; i < e.changedTouches.length; i++) {
      const t = e.changedTouches[i];
      if (touches.has(t.identifier)) {
        touches.set(t.identifier, { x: t.clientX, y: t.clientY });
      }
    }

    if (touches.size === 1) {
      const center = getCenter();
      const dx = center.x - startX;
      const dy = center.y - startY;

      if (isTapCandidate && Math.hypot(dx, dy) > 10) {
        isTapCandidate = false;
        isDragging = true;
      }

      if (isDragging) {
        startX = center.x;
        startY = center.y;
        callbacks.onPan(dx, dy);
      }
    } else if (touches.size >= 2) {
      const center = getCenter();
      const dx = center.x - startX;
      const dy = center.y - startY;
      startX = center.x;
      startY = center.y;

      if (Math.abs(dx) > 0.1 || Math.abs(dy) > 0.1) {
        callbacks.onPan(dx, dy);
      }

      const da = getDistanceAndAngle();
      if (lastDist > 10 && da.dist > 10) {
        const scale = lastDist / da.dist;
        callbacks.onZoom(scale);

        const dAngle = da.angle - lastAngle;
        if (Math.abs(dAngle) < 0.5) {
          callbacks.onRotate(dAngle * 1.2);
        }
      }
      lastDist = da.dist;
      lastAngle = da.angle;
    }
  };

  const onTouchEnd = (e: TouchEvent) => {
    if (isUiTarget(e.target)) {
      touches.clear();
      isDragging = false;
      isTapCandidate = false;
      return;
    }

    const hadTouches = touches.size > 0;
    for (let i = 0; i < e.changedTouches.length; i++) {
      const t = e.changedTouches[i];
      touches.delete(t.identifier);
    }

    if (hadTouches && touches.size === 0) {
      const duration = performance.now() - startTime;
      if (isTapCandidate && duration < 300) {
        callbacks.onTap(startX, startY);
      }
      isDragging = false;
      isTapCandidate = false;
    } else if (touches.size === 1) {
      const center = getCenter();
      startX = center.x;
      startY = center.y;
      isTapCandidate = false;
      isDragging = true;
    }
  };

  domElement.addEventListener('touchstart', onTouchStart, { passive: false });
  domElement.addEventListener('touchmove', onTouchMove, { passive: false });
  domElement.addEventListener('touchend', onTouchEnd, { passive: false });
  domElement.addEventListener('touchcancel', onTouchEnd, { passive: false });

  return {
    dispose: () => {
      domElement.removeEventListener('touchstart', onTouchStart);
      domElement.removeEventListener('touchmove', onTouchMove);
      domElement.removeEventListener('touchend', onTouchEnd);
      domElement.removeEventListener('touchcancel', onTouchEnd);
    },
  };
}

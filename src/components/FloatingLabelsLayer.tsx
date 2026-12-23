import React, { useEffect, useImperativeHandle, useRef } from 'react';
import type { FloatingLabel } from '../game/types';

export interface FloatingLabelsLayerHandle {
  update: (labels: FloatingLabel[]) => void;
}

/**
 * 3D空間追従ラベル（60fps直接DOM更新）
 * - 宮廷上の国名・建設進捗・ダメージHP・侵略目標・満杯吹き出しをカクつきなく毎フレーム追従させる
 */
export const FloatingLabelsLayer = React.forwardRef<FloatingLabelsLayerHandle>((_props, ref) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const nodesRef = useRef<Map<string, HTMLDivElement>>(new Map());

  useEffect(() => {
    const nodes = nodesRef.current;
    return () => {
      nodes.clear();
    };
  }, []);

  useImperativeHandle(
    ref,
    () => ({
      update(labels: FloatingLabel[]) {
        const container = containerRef.current;
        if (!container) return;

        const seen = new Set<string>();
        const nodes = nodesRef.current;

        for (let i = 0; i < labels.length; i++) {
          const lb = labels[i];
          seen.add(lb.id);

          let el = nodes.get(lb.id);
          const signature = `${lb.kind}|${lb.color ?? ''}`;

          if (!el || el.dataset.sig !== signature) {
            if (el) el.remove();
            el = document.createElement('div');
            el.dataset.sig = signature;
            el.style.position = 'absolute';
            el.style.left = '0px';
            el.style.top = '0px';
            el.style.willChange = 'transform';
            el.style.pointerEvents = 'none';

            if (lb.kind === 'building') {
              el.className =
                'border border-[#d4af6a]/70 bg-[#1a1815]/92 px-2 py-0.5 text-[11px] font-bold text-[#f7f1e3] shadow-md';
              const textEl = document.createElement('div');
              textEl.className = 'whitespace-nowrap tabular-nums';
              textEl.dataset.role = 'text';
              const barWrap = document.createElement('div');
              barWrap.className = 'mt-0.5 h-1 w-full bg-[#38332c]';
              const barFill = document.createElement('div');
              barFill.className = 'h-full bg-[#eab308]';
              barFill.dataset.role = 'fill';
              barWrap.appendChild(barFill);
              el.appendChild(textEl);
              el.appendChild(barWrap);
            } else if (lb.kind === 'hp') {
              el.className = 'bg-[#1a1815]/88 px-1.5 py-0.5';
              const barWrap = document.createElement('div');
              barWrap.className = 'h-1.5 w-14 bg-[#2e2922]';
              const barFill = document.createElement('div');
              barFill.className = 'h-full bg-[#eab308]';
              barFill.dataset.role = 'fill';
              barWrap.appendChild(barFill);
              el.appendChild(barWrap);
            } else if (lb.kind === 'target') {
              el.className =
                'whitespace-nowrap border border-[#fca5a5] bg-[#991b1b]/95 px-2 py-0.5 text-[11px] font-bold text-white shadow-md';
            } else if (lb.kind === 'carrierWork') {
              el.className =
                'border border-[#38bdf8]/80 bg-[#12161c]/92 px-2 py-0.5 text-[10px] font-bold text-[#e0f2fe] shadow-md';
              el.style.borderColor = lb.color ?? '#38bdf8';
              const textEl = document.createElement('div');
              textEl.className = 'whitespace-nowrap tabular-nums';
              textEl.dataset.role = 'text';
              const barWrap = document.createElement('div');
              barWrap.className = 'mt-0.5 h-1 w-full bg-[#24303c]';
              const barFill = document.createElement('div');
              barFill.className = 'h-full';
              barFill.style.backgroundColor = lb.color ?? '#38bdf8';
              barFill.dataset.role = 'fill';
              barWrap.appendChild(barFill);
              el.appendChild(textEl);
              el.appendChild(barWrap);
            } else if (lb.kind === 'storageFull') {
              el.className =
                'flex items-center gap-1 whitespace-nowrap rounded-sm border border-[#f59e0b] bg-[#3b1d0c]/95 px-1.5 py-0.5 text-[10px] font-bold text-[#fde68a] shadow-md';
              const badge = document.createElement('span');
              badge.className =
                'inline-flex h-3.5 w-3.5 items-center justify-center rounded-full bg-[#ef4444] text-[9px] font-black text-white';
              badge.textContent = '!';
              const textEl = document.createElement('span');
              textEl.dataset.role = 'text';
              el.appendChild(badge);
              el.appendChild(textEl);
            } else {
              el.className =
                'whitespace-nowrap px-2 py-0.5 text-xs font-bold tracking-wider text-white shadow-sm';
              el.style.backgroundColor = 'rgba(20, 18, 16, 0.84)';
              el.style.borderBottom = `2px solid ${lb.color ?? '#facc15'}`;
            }

            nodes.set(lb.id, el);
            container.appendChild(el);
          }

          // サブピクセル丸めなしの滑らかなGPU合成移動
          el.style.transform = `translate3d(${lb.x.toFixed(2)}px, ${lb.y.toFixed(2)}px, 0) translate(-50%, -100%)`;

          if (lb.kind === 'building' || lb.kind === 'carrierWork') {
            const textEl = el.querySelector('[data-role="text"]') as HTMLDivElement | null;
            if (textEl && textEl.textContent !== lb.text) textEl.textContent = lb.text;
            const fillEl = el.querySelector('[data-role="fill"]') as HTMLDivElement | null;
            if (fillEl) fillEl.style.width = `${Math.round(lb.progress * 100)}%`;
          } else if (lb.kind === 'hp') {
            const fillEl = el.querySelector('[data-role="fill"]') as HTMLDivElement | null;
            if (fillEl) fillEl.style.width = `${Math.round(lb.progress * 100)}%`;
          } else if (lb.kind === 'storageFull') {
            const textEl = el.querySelector('[data-role="text"]') as HTMLSpanElement | null;
            if (textEl && textEl.textContent !== lb.text) textEl.textContent = lb.text;
          } else {
            if (el.textContent !== lb.text) el.textContent = lb.text;
          }
        }

        // 不要になったノードを削除
        for (const [id, el] of nodes) {
          if (!seen.has(id)) {
            el.remove();
            nodes.delete(id);
          }
        }
      },
    }),
    []
  );

  return (
    <div
      ref={containerRef}
      className="pointer-events-none fixed inset-0 z-[5] overflow-hidden"
      aria-hidden="true"
    />
  );
});

FloatingLabelsLayer.displayName = 'FloatingLabelsLayer';

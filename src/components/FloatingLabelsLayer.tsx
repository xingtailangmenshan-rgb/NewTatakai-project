import React, { useEffect, useImperativeHandle, useRef } from 'react';
import type { FloatingLabel } from '../game/types';

export interface FloatingLabelsLayerHandle {
  update: (labels: FloatingLabel[]) => void;
}

interface CachedLabelNode {
  el: HTMLDivElement;
  sig: string;
  textEl: HTMLElement | null;
  fillEl: HTMLDivElement | null;
  lastTransform: string;
  lastText: string;
  lastWidth: string;
}

/**
 * 3D空間追従ラベル（60fps直接DOM更新・DOM参照キャッシュ最適化）
 * - 宮廷上の国名・建設進捗・ダメージHP・侵略目標・満杯吹き出しをカクつきなく毎フレーム追従させる
 */
export const FloatingLabelsLayer = React.forwardRef<FloatingLabelsLayerHandle>((_props, ref) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const nodesRef = useRef<Map<string, CachedLabelNode>>(new Map());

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

          let node = nodes.get(lb.id);
          const signature = `${lb.kind}|${lb.color ?? ''}`;

          if (!node || node.sig !== signature) {
            if (node) node.el.remove();
            const el = document.createElement('div');
            el.style.position = 'absolute';
            el.style.left = '0px';
            el.style.top = '0px';
            el.style.willChange = 'transform';
            el.style.pointerEvents = 'none';

            let textEl: HTMLElement | null = null;
            let fillEl: HTMLDivElement | null = null;

            if (lb.kind === 'building') {
              el.className =
                'border border-[#d4af6a]/70 bg-[#1a1815]/92 px-2 py-0.5 text-[11px] font-bold text-[#f7f1e3] shadow-md';
              textEl = document.createElement('div');
              textEl.className = 'whitespace-nowrap tabular-nums';
              const barWrap = document.createElement('div');
              barWrap.className = 'mt-0.5 h-1 w-full bg-[#38332c]';
              fillEl = document.createElement('div');
              fillEl.className = 'h-full bg-[#eab308]';
              barWrap.appendChild(fillEl);
              el.appendChild(textEl);
              el.appendChild(barWrap);
            } else if (lb.kind === 'hp') {
              el.className = 'bg-[#1a1815]/88 px-1.5 py-0.5';
              const barWrap = document.createElement('div');
              barWrap.className = 'h-1.5 w-14 bg-[#2e2922]';
              fillEl = document.createElement('div');
              fillEl.className = 'h-full bg-[#eab308]';
              barWrap.appendChild(fillEl);
              el.appendChild(barWrap);
            } else if (lb.kind === 'target') {
              el.className =
                'whitespace-nowrap border border-[#fca5a5] bg-[#991b1b]/95 px-2 py-0.5 text-[11px] font-bold text-white shadow-md';
            } else if (lb.kind === 'carrierWork') {
              el.className =
                'border border-[#38bdf8]/80 bg-[#12161c]/92 px-2 py-0.5 text-[10px] font-bold text-[#e0f2fe] shadow-md';
              el.style.borderColor = lb.color ?? '#38bdf8';
              textEl = document.createElement('div');
              textEl.className = 'whitespace-nowrap tabular-nums';
              const barWrap = document.createElement('div');
              barWrap.className = 'mt-0.5 h-1 w-full bg-[#24303c]';
              fillEl = document.createElement('div');
              fillEl.className = 'h-full';
              fillEl.style.backgroundColor = lb.color ?? '#38bdf8';
              barWrap.appendChild(fillEl);
              el.appendChild(textEl);
              el.appendChild(barWrap);
            } else if (lb.kind === 'storageFull') {
              el.className =
                'flex items-center gap-1 whitespace-nowrap rounded-sm border border-[#f59e0b] bg-[#3b1d0c]/95 px-1.5 py-0.5 text-[10px] font-bold text-[#fde68a] shadow-md';
              const badge = document.createElement('span');
              badge.className =
                'inline-flex h-3.5 w-3.5 items-center justify-center rounded-full bg-[#ef4444] text-[9px] font-black text-white';
              badge.textContent = '!';
              textEl = document.createElement('span');
              el.appendChild(badge);
              el.appendChild(textEl);
            } else if (lb.kind === 'marketStockout') {
              el.className =
                'flex items-center gap-1 whitespace-nowrap rounded-sm border border-[#94a3b8] bg-[#1e293b]/95 px-1.5 py-0.5 text-[10px] font-bold text-[#e2e8f0] shadow-md';
              const badge = document.createElement('span');
              badge.className =
                'inline-flex h-3.5 w-3.5 items-center justify-center rounded-full bg-[#64748b] text-[9px] font-black text-white';
              badge.textContent = '空';
              textEl = document.createElement('span');
              el.appendChild(badge);
              el.appendChild(textEl);
            } else if (lb.kind === 'hunger') {
              el.className =
                'flex items-center gap-1 whitespace-nowrap rounded-sm border border-[#fb7185] bg-[#4c0519]/92 px-1.5 py-0.5 text-[10px] font-bold text-[#ffe4e6] shadow-md';
              const icon = document.createElement('span');
              icon.className =
                'inline-flex h-3.5 w-3.5 items-center justify-center rounded-full bg-[#e11d48] text-[9px] font-black text-white';
              icon.textContent = '餓';
              textEl = document.createElement('span');
              el.appendChild(icon);
              el.appendChild(textEl);
            } else if (lb.kind === 'marketSale') {
              el.className =
                'flex items-center gap-1 whitespace-nowrap rounded-sm border border-[#facc15]/80 bg-[#1a1815]/90 px-1.5 py-0.5 text-[11px] font-bold shadow-md';
              el.style.color = lb.color ?? '#facc15';
              const icon = document.createElement('span');
              icon.className =
                'inline-block h-2.5 w-3 rounded-[2px] border border-[#594218] bg-[#d6b468]';
              textEl = document.createElement('span');
              el.appendChild(icon);
              el.appendChild(textEl);
            } else {
              el.className =
                'whitespace-nowrap px-2 py-0.5 text-xs font-bold tracking-wider text-white shadow-sm';
              el.style.backgroundColor = 'rgba(20, 18, 16, 0.84)';
              el.style.borderBottom = `2px solid ${lb.color ?? '#facc15'}`;
            }

            node = {
              el,
              sig: signature,
              textEl,
              fillEl,
              lastTransform: '',
              lastText: '',
              lastWidth: '',
            };
            nodes.set(lb.id, node);
            container.appendChild(el);
          }

          const nextTransform = `translate3d(${lb.x.toFixed(1)}px, ${lb.y.toFixed(1)}px, 0) translate(-50%, -100%)`;
          if (node.lastTransform !== nextTransform) {
            node.el.style.transform = nextTransform;
            node.lastTransform = nextTransform;
          }

          if (lb.kind === 'building' || lb.kind === 'carrierWork') {
            if (node.textEl && node.lastText !== lb.text) {
              node.textEl.textContent = lb.text;
              node.lastText = lb.text;
            }
            const nextWidth = `${Math.round(lb.progress * 100)}%`;
            if (node.fillEl && node.lastWidth !== nextWidth) {
              node.fillEl.style.width = nextWidth;
              node.lastWidth = nextWidth;
            }
          } else if (lb.kind === 'hp') {
            const nextWidth = `${Math.round(lb.progress * 100)}%`;
            if (node.fillEl && node.lastWidth !== nextWidth) {
              node.fillEl.style.width = nextWidth;
              node.lastWidth = nextWidth;
            }
          } else if (
            lb.kind === 'storageFull' ||
            lb.kind === 'marketStockout' ||
            lb.kind === 'hunger' ||
            lb.kind === 'marketSale'
          ) {
            if (lb.kind === 'marketSale') {
              node.el.style.opacity = String(Math.max(0.15, Math.min(1, lb.progress * 1.4)));
            }
            if (node.textEl && node.lastText !== lb.text) {
              node.textEl.textContent = lb.text;
              node.lastText = lb.text;
            }
          } else if (node.lastText !== lb.text) {
            node.el.textContent = lb.text;
            node.lastText = lb.text;
          }
        }

        for (const [id, node] of nodes) {
          if (!seen.has(id)) {
            node.el.remove();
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

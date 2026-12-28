import React, { useEffect, useImperativeHandle, useRef } from 'react';
import type { ResourceKey } from '../game/config';
import type { FloatingLabel } from '../game/types';

export interface FloatingLabelsLayerHandle {
  update: (labels: FloatingLabel[]) => void;
}

interface CachedLabelNode {
  el: HTMLDivElement;
  sig: string;
  textEl: HTMLElement | null;
  fillEl: HTMLDivElement | null;
  supplyValueEls?: Partial<Record<ResourceKey, HTMLSpanElement>>;
  lastSupplyTexts?: Partial<Record<ResourceKey, string>>;
  lastTransform: string;
  lastText: string;
  lastWidth: string;
}

function createResourceMiniSvg(res: ResourceKey): SVGSVGElement {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('width', '14');
  svg.setAttribute('height', '14');
  svg.setAttribute('fill', 'none');
  svg.style.display = 'inline-block';
  svg.style.flexShrink = '0';

  const add = (tag: string, attrs: Record<string, string>) => {
    const el = document.createElementNS(ns, tag);
    for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
    svg.appendChild(el);
  };

  if (res === 'gold') {
    add('ellipse', { cx: '12', cy: '12', rx: '7.5', ry: '9.5', fill: '#d99f26', stroke: '#5c3d08', 'stroke-width': '1.6' });
    add('ellipse', { cx: '12', cy: '12', rx: '5.2', ry: '7', fill: '#f5cb5c' });
    add('rect', { x: '9.6', y: '9.6', width: '4.8', height: '4.8', rx: '0.6', fill: '#9c6a0e' });
  } else if (res === 'food') {
    add('rect', { x: '3.5', y: '6.5', width: '17', height: '11', rx: '4.5', fill: '#d6b468', stroke: '#594218', 'stroke-width': '1.6' });
    add('path', { d: 'M10 6.8v10.4M14 6.8v10.4', stroke: '#8c5f23', 'stroke-width': '2' });
  } else if (res === 'wood') {
    add('rect', { x: '4', y: '11', width: '16', height: '5.5', rx: '2', fill: '#8b5a2b', stroke: '#3c230e', 'stroke-width': '1.5' });
    add('rect', { x: '6', y: '6.5', width: '13', height: '5.5', rx: '2', fill: '#a8703b', stroke: '#3c230e', 'stroke-width': '1.5' });
    add('circle', { cx: '6.2', cy: '13.75', r: '2', fill: '#d7ad7a', stroke: '#3c230e', 'stroke-width': '1.1' });
    add('circle', { cx: '8', cy: '9.25', r: '2', fill: '#e0ba8a', stroke: '#3c230e', 'stroke-width': '1.1' });
  } else {
    add('polygon', { points: '4,16 6.5,8.5 14,7 19.5,11 18,17.5 8,18.5', fill: '#9a9ca0', stroke: '#34363a', 'stroke-width': '1.5' });
    add('polygon', { points: '6.5,8.5 14,7 13,12.5 5.5,13', fill: '#c2c5ca' });
    add('polygon', { points: '13,12.5 19.5,11 18,17.5 12,16.5', fill: '#77797d' });
  }
  return svg;
}

/**
 * 3D空間追従ラベル（60fps直接DOM更新・DOM参照キャッシュ最適化）
 * - 宮廷上の国名・建設進捗・ダメージHP・侵略目標・満杯資源アイコン吹き出しを追従させる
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
          const fullKey = lb.fullResources ? lb.fullResources.join(',') : '';
          const supplyKey = lb.supplyItems ? lb.supplyItems.map((s) => s.resource).join(',') : '';
          const signature = `${lb.kind}|${lb.color ?? ''}|${fullKey}|${supplyKey}`;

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
            let supplyValueEls: Partial<Record<ResourceKey, HTMLSpanElement>> | undefined;

            if (lb.kind === 'constructionSupply') {
              el.className =
                'border border-[#d4af6a]/80 bg-[#1a1815]/94 px-1.5 py-1 text-[10px] font-bold text-[#f7f1e3] shadow-md';
              const row = document.createElement('div');
              row.className = 'flex items-center gap-2 whitespace-nowrap tabular-nums';
              supplyValueEls = {};
              const items = lb.supplyItems ?? [];
              for (const item of items) {
                const cell = document.createElement('span');
                cell.className = 'inline-flex items-center gap-0.5';
                cell.appendChild(createResourceMiniSvg(item.resource));
                const valSpan = document.createElement('span');
                valSpan.textContent = `${item.supplied}/${item.required}`;
                cell.appendChild(valSpan);
                row.appendChild(cell);
                supplyValueEls[item.resource] = valSpan;
              }
              const barWrap = document.createElement('div');
              barWrap.className = 'mt-0.5 h-1 w-full bg-[#38332c]';
              fillEl = document.createElement('div');
              fillEl.className = 'h-full bg-[#eab308]';
              barWrap.appendChild(fillEl);
              el.appendChild(row);
              el.appendChild(barWrap);
            } else if (lb.kind === 'building') {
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
              const iconWrap = document.createElement('span');
              iconWrap.className = 'inline-flex items-center gap-0.5';
              const resList =
                lb.fullResources && lb.fullResources.length > 0 ? lb.fullResources : (['food'] as ResourceKey[]);
              for (const rk of resList) {
                iconWrap.appendChild(createResourceMiniSvg(rk));
              }
              textEl = document.createElement('span');
              el.appendChild(iconWrap);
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
            } else if (lb.kind === 'immigrantGauge') {
              // ver.0.30：宮廷頭上の移民ゲージ（文字なし・人アイコン＋ゲージのみ）
              el.className =
                'flex items-center gap-1.5 rounded-sm border border-[#7fd17c]/85 bg-[#151814]/92 px-1.5 py-1 shadow-md';
              const ns = 'http://www.w3.org/2000/svg';
              const svg = document.createElementNS(ns, 'svg');
              svg.setAttribute('viewBox', '0 0 24 24');
              svg.setAttribute('width', '13');
              svg.setAttribute('height', '13');
              svg.setAttribute('fill', '#88df84');
              const head = document.createElementNS(ns, 'circle');
              head.setAttribute('cx', '12');
              head.setAttribute('cy', '7.5');
              head.setAttribute('r', '4');
              const body = document.createElementNS(ns, 'path');
              body.setAttribute('d', 'M5 20c0-3.6 3.1-6.2 7-6.2s7 2.6 7 6.2z');
              svg.appendChild(head);
              svg.appendChild(body);
              const barWrap = document.createElement('div');
              barWrap.className = 'h-1.5 w-14 bg-[#2e352c]';
              fillEl = document.createElement('div');
              fillEl.className = 'h-full bg-[#4ade80]';
              barWrap.appendChild(fillEl);
              el.appendChild(svg);
              el.appendChild(barWrap);
            } else if (lb.kind === 'researchGauge') {
              // ver.0.30：鍛冶屋頭上の研究残り時間ゲージ（文字なし）
              el.className =
                'flex items-center gap-1.5 rounded-sm border border-[#eab308]/90 bg-[#1a1712]/94 px-1.5 py-1 shadow-md';
              const barWrap = document.createElement('div');
              barWrap.className = 'h-1.5 w-16 bg-[#332c20]';
              fillEl = document.createElement('div');
              fillEl.className = 'h-full bg-[#facc15]';
              barWrap.appendChild(fillEl);
              el.appendChild(barWrap);
            } else if (lb.kind === 'barracksTrainGauge') {
              // ver.0.30：兵舎頭上の兵士訓練残り時間ゲージ（文字なし・剣アイコン＋ゲージ）
              el.className =
                'flex items-center gap-1.5 rounded-sm border border-[#60a5fa]/90 bg-[#141923]/94 px-1.5 py-1 shadow-md';
              const ns = 'http://www.w3.org/2000/svg';
              const svg = document.createElementNS(ns, 'svg');
              svg.setAttribute('viewBox', '0 0 24 24');
              svg.setAttribute('width', '13');
              svg.setAttribute('height', '13');
              svg.setAttribute('fill', 'none');
              svg.setAttribute('stroke', '#93c5fd');
              svg.setAttribute('stroke-width', '2.2');
              svg.setAttribute('stroke-linecap', 'round');
              const p1 = document.createElementNS(ns, 'path');
              p1.setAttribute('d', 'M14.5 17.5L3 6V3h3l11.5 11.5M13 19l6-6M16 16l4 4M19 21l2-2');
              svg.appendChild(p1);
              const barWrap = document.createElement('div');
              barWrap.className = 'h-1.5 w-14 bg-[#222a38]';
              fillEl = document.createElement('div');
              fillEl.className = 'h-full bg-[#60a5fa]';
              barWrap.appendChild(fillEl);
              el.appendChild(svg);
              el.appendChild(barWrap);
            } else if (lb.kind === 'researchComplete') {
              // ver.0.30：鍛冶屋頭上の黄色い完了アイコン（鍛冶屋を開くまで継続表示）
              el.className =
                'flex h-7 w-7 items-center justify-center rounded-full border-2 border-[#fff7cc] bg-[#eab308] text-[#1f1806] shadow-[0_0_12px_rgba(250,204,21,0.85)] animate-bounce';
              const ns = 'http://www.w3.org/2000/svg';
              const svg = document.createElementNS(ns, 'svg');
              svg.setAttribute('viewBox', '0 0 24 24');
              svg.setAttribute('width', '16');
              svg.setAttribute('height', '16');
              svg.setAttribute('fill', 'none');
              svg.setAttribute('stroke', '#1f1806');
              svg.setAttribute('stroke-width', '3');
              svg.setAttribute('stroke-linecap', 'round');
              svg.setAttribute('stroke-linejoin', 'round');
              const check = document.createElementNS(ns, 'path');
              check.setAttribute('d', 'M20 6L9 17l-5-5');
              svg.appendChild(check);
              el.appendChild(svg);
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
              supplyValueEls,
              lastSupplyTexts: supplyValueEls ? {} : undefined,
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

          if (lb.kind === 'constructionSupply') {
            if (node.supplyValueEls && node.lastSupplyTexts && lb.supplyItems) {
              for (const item of lb.supplyItems) {
                const txt = `${item.supplied}/${item.required}`;
                const el = node.supplyValueEls[item.resource];
                if (el && node.lastSupplyTexts[item.resource] !== txt) {
                  el.textContent = txt;
                  node.lastSupplyTexts[item.resource] = txt;
                }
              }
            }
            const nextWidth = `${Math.round(lb.progress * 100)}%`;
            if (node.fillEl && node.lastWidth !== nextWidth) {
              node.fillEl.style.width = nextWidth;
              node.lastWidth = nextWidth;
            }
          } else if (lb.kind === 'building' || lb.kind === 'carrierWork') {
            if (node.textEl && node.lastText !== lb.text) {
              node.textEl.textContent = lb.text;
              node.lastText = lb.text;
            }
            const nextWidth = `${Math.round(lb.progress * 100)}%`;
            if (node.fillEl && node.lastWidth !== nextWidth) {
              node.fillEl.style.width = nextWidth;
              node.lastWidth = nextWidth;
            }
          } else if (
            lb.kind === 'hp' ||
            lb.kind === 'immigrantGauge' ||
            lb.kind === 'researchGauge' ||
            lb.kind === 'barracksTrainGauge'
          ) {
            const nextWidth = `${Math.round(Math.max(0, Math.min(1, lb.progress)) * 100)}%`;
            if (node.fillEl && node.lastWidth !== nextWidth) {
              node.fillEl.style.width = nextWidth;
              node.lastWidth = nextWidth;
            }
          } else if (lb.kind === 'researchComplete') {
            // 完了アイコンは固定表示のため更新不要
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

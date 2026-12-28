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
  svg.setAttribute('width', '13');
  svg.setAttribute('height', '13');
  svg.setAttribute('fill', 'none');
  svg.style.display = 'inline-block';
  svg.style.flexShrink = '0';

  const add = (tag: string, attrs: Record<string, string>) => {
    const el = document.createElementNS(ns, tag);
    for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
    svg.appendChild(el);
  };

  if (res === 'gold') {
    add('circle', { cx: '12', cy: '12', r: '9', fill: '#facc15', stroke: '#854d0e', 'stroke-width': '1.8' });
    add('circle', { cx: '12', cy: '12', r: '5', stroke: '#a16207', 'stroke-width': '1.3' });
  } else if (res === 'food') {
    add('rect', { x: '4', y: '7', width: '16', height: '10', rx: '4', fill: '#e5b96e', stroke: '#6b4719', 'stroke-width': '1.6' });
    add('path', { d: 'M9 7v10M15 7v10', stroke: '#8a5d24', 'stroke-width': '1.5' });
  } else if (res === 'wood') {
    add('rect', { x: '3', y: '9', width: '18', height: '7', rx: '2.5', fill: '#9c6230', stroke: '#3d220d', 'stroke-width': '1.5' });
    add('circle', { cx: '18', cy: '12.5', r: '2.5', fill: '#d6a570', stroke: '#3d220d', 'stroke-width': '1.2' });
  } else {
    add('polygon', { points: '5,19 8,8 15,6 20,12 18,19', fill: '#9ca3af', stroke: '#374151', 'stroke-width': '1.6' });
    add('path', { d: 'M9 11l5 1 2 4', stroke: '#d1d5db', 'stroke-width': '1.2' });
  }
  return svg;
}

function createDomainMiniSvg(
  kind:
    | 'crown'
    | 'load'
    | 'unload'
    | 'fullCrate'
    | 'marketEmpty'
    | 'hungerBowl'
    | 'star'
    | 'block'
    | 'cleave'
    | 'loot'
    | 'xp',
  size = 14
): SVGSVGElement {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('width', String(size));
  svg.setAttribute('height', String(size));
  svg.setAttribute('fill', 'none');
  svg.style.display = 'inline-block';
  svg.style.flexShrink = '0';

  const add = (tag: string, attrs: Record<string, string>) => {
    const el = document.createElementNS(ns, tag);
    for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
    svg.appendChild(el);
  };

  if (kind === 'crown') {
    add('path', {
      d: 'M3.5 17L2.5 7.5l5.2 4.2L12 5.2l4.3 6.5 5.2-4.2-1 9.5H3.5z',
      fill: '#eab308',
      stroke: '#5c3d08',
      'stroke-width': '1.6',
      'stroke-linejoin': 'round',
    });
    add('rect', { x: '3.5', y: '17', width: '17', height: '2.8', rx: '0.6', fill: '#ca8a04', stroke: '#5c3d08', 'stroke-width': '1.3' });
  } else if (kind === 'load') {
    add('rect', { x: '4', y: '12', width: '16', height: '8.5', rx: '1.2', fill: '#9c6c3b', stroke: '#3c230e', 'stroke-width': '1.5' });
    add('path', { d: 'M12 15.5V4M8.5 7.5L12 4l3.5 3.5', stroke: '#7dd3fc', 'stroke-width': '2.4', 'stroke-linecap': 'round', 'stroke-linejoin': 'round' });
  } else if (kind === 'unload') {
    add('rect', { x: '4', y: '12', width: '16', height: '8.5', rx: '1.2', fill: '#9c6c3b', stroke: '#3c230e', 'stroke-width': '1.5' });
    add('path', { d: 'M12 4v11.5M8.5 12l3.5 3.5L15.5 12', stroke: '#fde047', 'stroke-width': '2.4', 'stroke-linecap': 'round', 'stroke-linejoin': 'round' });
  } else if (kind === 'fullCrate') {
    add('rect', { x: '4', y: '7', width: '16', height: '13', rx: '1.4', fill: '#b47a38', stroke: '#42290e', 'stroke-width': '1.5' });
    add('path', { d: 'M4 11h16M8 7l8 13', stroke: '#694318', 'stroke-width': '1.2' });
    add('path', { d: 'M8.5 13.5l2.5 2.5 4.8-5', stroke: '#fde047', 'stroke-width': '2.4', 'stroke-linecap': 'round', 'stroke-linejoin': 'round' });
  } else if (kind === 'marketEmpty') {
    add('path', { d: 'M3 10l2-5h14l2 5H3z', fill: '#b83324', stroke: '#45140e', 'stroke-width': '1.4' });
    add('rect', { x: '5', y: '10', width: '14', height: '9.5', fill: '#334155', stroke: '#94a3b8', 'stroke-width': '1.4' });
    add('path', { d: 'M9 12.5l6 5M15 12.5l-6 5', stroke: '#f87171', 'stroke-width': '2', 'stroke-linecap': 'round' });
  } else if (kind === 'hungerBowl') {
    add('path', { d: 'M4 11.5h16c0 5-3.4 8-8 8s-8-3-8-8z', fill: '#9f6a3b', stroke: '#3c230e', 'stroke-width': '1.5' });
    add('ellipse', { cx: '12', cy: '11.5', rx: '8', ry: '2.2', fill: '#472814', stroke: '#3c230e', 'stroke-width': '1.2' });
    add('path', { d: 'M9 5.5c-.8 1.2.8 2.2 0 3.3M15 5.5c-.8 1.2.8 2.2 0 3.3', stroke: '#fb7185', 'stroke-width': '1.6', 'stroke-linecap': 'round' });
  } else if (kind === 'block') {
    add('path', { d: 'M12 3l7.5 3v6c0 4.8-3.2 8.2-7.5 9.5C7.7 20.2 4.5 16.8 4.5 12V6L12 3z', fill: '#2563eb', stroke: '#dbeafe', 'stroke-width': '1.6' });
  } else if (kind === 'cleave') {
    add('path', { d: 'M5 19L19 5M15 4h5v5', stroke: '#fb923c', 'stroke-width': '2.3', 'stroke-linecap': 'round', 'stroke-linejoin': 'round' });
    add('path', { d: 'M6 12c3.5-4.5 9.5-5.5 14-3', stroke: '#fde047', 'stroke-width': '1.8', 'stroke-linecap': 'round' });
  } else if (kind === 'loot') {
    add('path', { d: 'M8 7h8l2 4.5c1 2.2.8 6.5-1.5 8H7.5c-2.3-1.5-2.5-5.8-1.5-8L8 7z', fill: '#d97706', stroke: '#451a03', 'stroke-width': '1.5' });
    add('path', { d: 'M9.5 4.5h5l-1 2.5h-3l-1-2.5z', fill: '#f59e0b', stroke: '#451a03', 'stroke-width': '1.2' });
    add('circle', { cx: '12', cy: '13.5', r: '2.5', fill: '#fef08a' });
  } else {
    // star / xp
    add('polygon', {
      points: '12,2.8 14.9,8.7 21.4,9.6 16.7,14.2 17.8,20.7 12,17.6 6.2,20.7 7.3,14.2 2.6,9.6 9.1,8.7',
      fill: '#facc15',
      stroke: '#78350f',
      'stroke-width': '1.4',
      'stroke-linejoin': 'round',
    });
  }
  return svg;
}

/**
 * 3D空間追従ラベル（60fps直接DOM更新・DOM参照キャッシュ最適化）
 * - 宮廷上の国名・時代バッジ・建設進捗・ダメージHP・侵略目標・資源搬入ポップアップを追従させる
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
          const dirKey = lb.kind === 'carrierWork' ? lb.text : '';
          const signature = `${lb.kind}|${lb.color ?? ''}|${lb.eraNumeral ?? ''}|${lb.worldPopupKind ?? ''}|${dirKey}|${fullKey}|${supplyKey}`;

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
              // アイコン＋進捗バー＋残り時間（数字のみ）
              el.className =
                'flex items-center gap-1.5 rounded-sm border border-[#d4af6a]/85 bg-[#1a1815]/92 px-1.5 py-1 shadow-md';
              const ns = 'http://www.w3.org/2000/svg';
              const svg = document.createElementNS(ns, 'svg');
              svg.setAttribute('viewBox', '0 0 24 24');
              svg.setAttribute('width', '12');
              svg.setAttribute('height', '12');
              svg.setAttribute('fill', 'none');
              svg.setAttribute('stroke', '#f5cb5c');
              svg.setAttribute('stroke-width', '2.2');
              const p = document.createElementNS(ns, 'path');
              p.setAttribute('d', 'M3 21h18M5 21V9l7-5 7 5v12');
              svg.appendChild(p);
              const barWrap = document.createElement('div');
              barWrap.className = 'h-1.5 w-12 bg-[#38332c]';
              fillEl = document.createElement('div');
              fillEl.className = 'h-full bg-[#eab308]';
              barWrap.appendChild(fillEl);
              textEl = document.createElement('span');
              textEl.className = 'text-[10px] font-bold tabular-nums text-[#fde68a]';
              el.appendChild(svg);
              el.appendChild(barWrap);
              el.appendChild(textEl);
            } else if (lb.kind === 'buildingUpgradeGauge') {
              // 時代進化・建物強化ゲージ（王冠アイコン＋ローマ数字＋進捗バー＋残り時間数値）
              el.className =
                'flex items-center gap-1.5 rounded-sm border border-[#f5cb5c] bg-[#2a1610]/95 px-1.5 py-1 shadow-[0_0_10px_rgba(245,203,92,0.4)]';
              el.appendChild(createDomainMiniSvg('crown', 12));
              if (lb.eraNumeral) {
                const badge = document.createElement('span');
                badge.className = 'text-[10px] font-black text-[#fde047]';
                badge.textContent = lb.eraNumeral;
                el.appendChild(badge);
              }
              const barWrap = document.createElement('div');
              barWrap.className = 'h-1.5 w-12 bg-[#3d2518]';
              fillEl = document.createElement('div');
              fillEl.className = 'h-full bg-gradient-to-r from-[#f59e0b] to-[#fde047]';
              barWrap.appendChild(fillEl);
              textEl = document.createElement('span');
              textEl.className = 'text-[10px] font-bold tabular-nums text-[#fff3b0]';
              el.appendChild(barWrap);
              el.appendChild(textEl);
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
              // 荷箱＋昇降アイコン＋進捗バーのみ（文字・裸矢印なし）
              el.className =
                'flex items-center gap-1 rounded-sm border border-[#38bdf8]/80 bg-[#12161c]/92 px-1.5 py-0.5 shadow-md';
              el.style.borderColor = lb.color ?? '#38bdf8';
              el.appendChild(createDomainMiniSvg(lb.text === '↓' ? 'unload' : 'load', 13));
              const barWrap = document.createElement('div');
              barWrap.className = 'h-1.5 w-10 bg-[#24303c]';
              fillEl = document.createElement('div');
              fillEl.className = 'h-full';
              fillEl.style.backgroundColor = lb.color ?? '#38bdf8';
              barWrap.appendChild(fillEl);
              el.appendChild(barWrap);
            } else if (lb.kind === 'storageFull') {
              // 資源アイコン＋満杯木箱アイコン（ドット・文字なし）
              el.className =
                'flex items-center gap-1 rounded-sm border border-[#f59e0b] bg-[#3b1d0c]/95 px-1.5 py-0.5 shadow-md';
              const iconWrap = document.createElement('span');
              iconWrap.className = 'inline-flex items-center gap-0.5';
              const resList =
                lb.fullResources && lb.fullResources.length > 0 ? lb.fullResources : (['food'] as ResourceKey[]);
              for (const rk of resList) {
                iconWrap.appendChild(createResourceMiniSvg(rk));
              }
              el.appendChild(iconWrap);
              el.appendChild(createDomainMiniSvg('fullCrate', 13));
            } else if (lb.kind === 'marketStockout') {
              // 空屋台アイコンのみ（!・文字なし）
              el.className =
                'flex items-center justify-center rounded-sm border border-[#94a3b8] bg-[#1e293b]/95 px-1.5 py-0.5 shadow-md';
              el.appendChild(createDomainMiniSvg('marketEmpty', 14));
            } else if (lb.kind === 'hunger') {
              // 空椀アイコン＋数値のみ（!・文字なし）
              el.className =
                'flex items-center gap-1 whitespace-nowrap rounded-sm border border-[#fb7185] bg-[#4c0519]/92 px-1.5 py-0.5 text-[10px] font-bold tabular-nums text-[#ffe4e6] shadow-md';
              el.appendChild(createDomainMiniSvg('hungerBowl', 13));
              textEl = document.createElement('span');
              el.appendChild(textEl);
            } else if (lb.kind === 'marketSale') {
              el.className =
                'flex items-center gap-1 whitespace-nowrap rounded-sm border border-[#facc15]/80 bg-[#1a1815]/90 px-1.5 py-0.5 text-[11px] font-bold tabular-nums shadow-md';
              el.style.color = lb.color ?? '#facc15';
              el.appendChild(createResourceMiniSvg('gold'));
              textEl = document.createElement('span');
              el.appendChild(textEl);
            } else if (lb.kind === 'worldPopup') {
              // 3D空間ポップアップ（資源・戦闘・経験・昇格：アイコン＋数値/ローマ数字のみ）
              el.className =
                'flex items-center gap-1 whitespace-nowrap rounded-sm border bg-[#16130f]/94 px-1.5 py-0.5 text-[11px] font-black tabular-nums shadow-lg';
              el.style.borderColor = lb.color ?? '#facc15';
              el.style.color = lb.color ?? '#fef08a';
              const wKind = lb.worldPopupKind ?? 'star';
              if (wKind === 'gold' || wKind === 'food' || wKind === 'wood' || wKind === 'stone') {
                el.appendChild(createResourceMiniSvg(wKind));
              } else {
                el.appendChild(createDomainMiniSvg(wKind, 13));
              }
              textEl = document.createElement('span');
              el.appendChild(textEl);
            } else if (lb.kind === 'immigrantGauge') {
              // 宮廷頭上の移民ゲージ（文字なし・人アイコン＋ゲージのみ）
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
              // 鍛冶屋頭上の研究残り時間ゲージ（ハンマーアイコン＋ゲージ）
              el.className =
                'flex items-center gap-1.5 rounded-sm border border-[#eab308]/90 bg-[#1a1712]/94 px-1.5 py-1 shadow-md';
              const ns = 'http://www.w3.org/2000/svg';
              const svg = document.createElementNS(ns, 'svg');
              svg.setAttribute('viewBox', '0 0 24 24');
              svg.setAttribute('width', '12');
              svg.setAttribute('height', '12');
              svg.setAttribute('fill', 'none');
              svg.setAttribute('stroke', '#facc15');
              svg.setAttribute('stroke-width', '2');
              const p1 = document.createElementNS(ns, 'path');
              p1.setAttribute('d', 'M14 4l6 6-3 3-6-6 3-3zM4 20l7-7');
              svg.appendChild(p1);
              const barWrap = document.createElement('div');
              barWrap.className = 'h-1.5 w-16 bg-[#332c20]';
              fillEl = document.createElement('div');
              fillEl.className = 'h-full bg-[#facc15]';
              barWrap.appendChild(fillEl);
              el.appendChild(svg);
              el.appendChild(barWrap);
            } else if (lb.kind === 'barracksTrainGauge') {
              // 兵舎頭上の兵士訓練残り時間ゲージ（文字なし・剣アイコン＋ゲージ）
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
              // 鍛冶屋頭上の黄色い完了アイコン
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
              // 国名ラベル＋王冠アイコン＆時代ローマ数字バッジ（時代進化ごとに即座に更新）
              el.className =
                'flex items-center gap-1.5 whitespace-nowrap px-2 py-0.5 text-xs font-bold tracking-wider text-white shadow-md';
              el.style.backgroundColor = 'rgba(20, 16, 12, 0.88)';
              el.style.borderBottom = `2px solid ${lb.color ?? '#facc15'}`;
              textEl = document.createElement('span');
              el.appendChild(textEl);
              if (lb.eraNumeral) {
                const eraWrap = document.createElement('span');
                eraWrap.className =
                  'inline-flex items-center gap-1 border border-[#d4af6a]/75 bg-[#2d1e0e] px-1.5 py-[1px] text-[10px] font-black text-[#fde047]';
                eraWrap.appendChild(createDomainMiniSvg('crown', 11));
                const eraTxt = document.createElement('span');
                eraTxt.textContent = lb.eraNumeral;
                eraWrap.appendChild(eraTxt);
                el.appendChild(eraWrap);
              }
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
          } else if (
            lb.kind === 'building' ||
            lb.kind === 'buildingUpgradeGauge'
          ) {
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
            lb.kind === 'carrierWork' ||
            lb.kind === 'immigrantGauge' ||
            lb.kind === 'researchGauge' ||
            lb.kind === 'barracksTrainGauge'
          ) {
            const nextWidth = `${Math.round(Math.max(0, Math.min(1, lb.progress)) * 100)}%`;
            if (node.fillEl && node.lastWidth !== nextWidth) {
              node.fillEl.style.width = nextWidth;
              node.lastWidth = nextWidth;
            }
          } else if (
            lb.kind === 'researchComplete' ||
            lb.kind === 'storageFull' ||
            lb.kind === 'marketStockout'
          ) {
            // アイコンのみのためテキスト更新不要
          } else if (lb.kind === 'hunger' || lb.kind === 'marketSale' || lb.kind === 'worldPopup') {
            if (lb.kind === 'marketSale' || lb.kind === 'worldPopup') {
              node.el.style.opacity = String(Math.max(0.15, Math.min(1, lb.progress * 1.45)));
            }
            if (node.textEl && node.lastText !== lb.text) {
              node.textEl.textContent = lb.text;
              node.lastText = lb.text;
            }
          } else if (node.textEl) {
            if (node.lastText !== lb.text) {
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

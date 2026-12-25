import React from 'react';
import { Pause, Play } from 'lucide-react';
import { GAME_CONFIG } from '../game/config';

export type ClockEra = 'muromachi' | 'edo' | 'modern';

interface MuromachiClockProps {
  hour: number;
  minute: number;
  speedIndex: number;
  isPaused: boolean;
  azimuth: number; // radians; 0 means camera looks toward -Z (North = screen up)
  era?: ClockEra;
  onTogglePause: () => void;
  onSelectSpeed: (idx: number) => void;
}

/**
 * 室町時代・十二色十二支の和時計
 * 伝統十二色（華やかかつ主張しすぎない落ち着いた鉱物・染織色）
 */
const MUROMACHI_12_COLORS = [
  '#4f628e', // 子: 群青（深夜・北）
  '#3e5c76', // 丑: 紺碧
  '#4a7c82', // 寅: 浅葱
  '#5a8f6e', // 卯: 若竹（東）
  '#7e9b5c', // 辰: 柳
  '#9ab057', // 巳: 萌黄
  '#c99738', // 午: 山吹（正午・南）
  '#d28b7c', // 未: 鴇色
  '#b86d7f', // 申: 紅梅
  '#8c4755', // 酉: 蘇芳（夕・西）
  '#745385', // 戌: 紫
  '#7c76a3', // 亥: 藤
] as const;

const TWELVE_BRANCHES = ['子', '丑', '寅', '卯', '辰', '巳', '午', '未', '申', '酉', '戌', '亥'] as const;

function polar(cx: number, cy: number, r: number, angleDeg: number) {
  const rad = ((angleDeg - 90) * Math.PI) / 180;
  return {
    x: cx + Math.cos(rad) * r,
    y: cy + Math.sin(rad) * r,
  };
}

function sectorPath(cx: number, cy: number, rInner: number, rOuter: number, startDeg: number, endDeg: number): string {
  const p1 = polar(cx, cy, rOuter, startDeg);
  const p2 = polar(cx, cy, rOuter, endDeg);
  const p3 = polar(cx, cy, rInner, endDeg);
  const p4 = polar(cx, cy, rInner, startDeg);
  return [
    `M ${p1.x.toFixed(2)} ${p1.y.toFixed(2)}`,
    `A ${rOuter} ${rOuter} 0 0 1 ${p2.x.toFixed(2)} ${p2.y.toFixed(2)}`,
    `L ${p3.x.toFixed(2)} ${p3.y.toFixed(2)}`,
    `A ${rInner} ${rInner} 0 0 0 ${p4.x.toFixed(2)} ${p4.y.toFixed(2)}`,
    'Z',
  ].join(' ');
}

export const MuromachiClock: React.FC<MuromachiClockProps> = ({
  hour,
  minute,
  speedIndex,
  isPaused,
  azimuth,
  era = 'muromachi',
  onTogglePause,
  onSelectSpeed,
}) => {
  // 画面上方向が北(-Z)になるaz=0に対し、方位盤の外縁は +azimuth（度）で回転
  const compassDeg = (azimuth * 180) / Math.PI;
  // 十二支時計: 0時=子(上, 0°), 12時=午(下, 180°)
  const branchHandDeg = ((hour + minute / 60) / 24) * 360;
  const minuteHandDeg = (minute / 60) * 360;
  const pad = (n: number) => String(n).padStart(2, '0');
  const cx = 64;
  const cy = 64;

  const cardinals: Array<{ label: string; deg: number; color: string }> = [
    { label: '北', deg: 0, color: '#fca5a5' },
    { label: '東', deg: 90, color: '#f3dfb6' },
    { label: '南', deg: 180, color: '#f3dfb6' },
    { label: '西', deg: 270, color: '#f3dfb6' },
  ];

  // 将来の時代追加に備えた時代ラベル
  const eraTitle = era === 'muromachi' ? '室町刻盤' : era === 'edo' ? '和時計' : '時計盤';

  return (
    <div
      className="flex flex-col items-center gap-1.5 select-none pointer-events-auto"
      aria-label={`${eraTitle} ${pad(hour)}:${pad(minute)}`}
    >
      <button
        type="button"
        onClick={onTogglePause}
        aria-label={isPaused ? '時間を再開（タップまたはSpace/Enter）' : '時間を停止（タップまたはSpace/Enter）'}
        aria-pressed={isPaused}
        className="group relative flex h-[112px] w-[112px] sm:h-[124px] sm:w-[124px] items-center justify-center rounded-full shadow-[0_8px_24px_rgba(0,0,0,0.52)] transition-transform active:scale-95 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#f0c766]"
        style={{ background: 'radial-gradient(circle, #2a2019 52%, #19130f 100%)' }}
      >
        <svg viewBox="0 0 128 128" className="h-full w-full overflow-visible">
          <defs>
            <radialGradient id="muromachi-core" cx="50%" cy="45%" r="55%">
              <stop offset="0%" stopColor="#35281f" />
              <stop offset="100%" stopColor="#1b1410" />
            </radialGradient>
            <linearGradient id="muromachi-gold" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#f3d68b" />
              <stop offset="50%" stopColor="#c99b44" />
              <stop offset="100%" stopColor="#8c6726" />
            </linearGradient>
          </defs>

          {/* 回転する外縁の方位盤（カメラの方角に追従して東西南北を回転表示） */}
          <g transform={`rotate(${compassDeg.toFixed(2)} ${cx} ${cy})`}>
            <circle
              cx={cx}
              cy={cy}
              r={60}
              fill="#221914"
              stroke="url(#muromachi-gold)"
              strokeWidth="1.8"
            />
            <circle cx={cx} cy={cy} r={47} fill="none" stroke="#9e7f47" strokeWidth="0.9" strokeOpacity="0.65" />

            {/* 方位の細かい目盛り（16方位） */}
            {Array.from({ length: 16 }).map((_, i) => {
              const deg = i * 22.5;
              const isCard = i % 4 === 0;
              const isInter = i % 2 === 0;
              const p1 = polar(cx, cy, isCard ? 47.5 : isInter ? 48.2 : 49.0, deg);
              const p2 = polar(cx, cy, isCard ? 47.5 : 51.0, deg);
              if (isCard) return null;
              return (
                <line
                  key={deg}
                  x1={p1.x}
                  y1={p1.y}
                  x2={p2.x}
                  y2={p2.y}
                  stroke="#d4b473"
                  strokeWidth={isInter ? 1.1 : 0.7}
                  strokeOpacity={isInter ? 0.7 : 0.4}
                />
              );
            })}

            {/* 東西南北（文字は常に正立するよう逆回転） */}
            {cardinals.map((c) => {
              const pos = polar(cx, cy, 53.6, c.deg);
              return (
                <g
                  key={c.label}
                  transform={`translate(${pos.x.toFixed(2)} ${pos.y.toFixed(2)}) rotate(${(-compassDeg).toFixed(2)})`}
                >
                  <text
                    x={0}
                    y={0.6}
                    textAnchor="middle"
                    dominantBaseline="central"
                    fill={c.color}
                    fontSize="9.5"
                    fontWeight="700"
                    style={{ fontFamily: 'serif' }}
                  >
                    {c.label}
                  </text>
                </g>
              );
            })}

            {/* 北の赤い菱飾り */}
            <polygon points={`${cx},3 ${cx - 2.6},6.5 ${cx + 2.6},6.5`} fill="#dc4c4c" opacity="0.9" />
          </g>

          {/* 内側：室町伝統12色の扇形リング（2時間ごと12支） */}
          <g>
            {MUROMACHI_12_COLORS.map((col, idx) => {
              const startDeg = idx * 30 - 15;
              const endDeg = idx * 30 + 15;
              const activeIdx = Math.floor(((hour + 1) % 24) / 2);
              const isCurrent = idx === activeIdx;
              const textPos = polar(cx, cy, 38.2, idx * 30);
              return (
                <g key={TWELVE_BRANCHES[idx]}>
                  <path
                    d={sectorPath(cx, cy, 31.5, 45.2, startDeg, endDeg)}
                    fill={col}
                    fillOpacity={isCurrent ? 0.94 : 0.68}
                    stroke="#1e1712"
                    strokeWidth="0.9"
                  />
                  <path
                    d={sectorPath(cx, cy, 43.2, 45.2, startDeg, endDeg)}
                    fill="#e7c677"
                    fillOpacity={isCurrent ? 0.72 : 0.22}
                  />
                  <text
                    x={textPos.x}
                    y={textPos.y + 0.5}
                    textAnchor="middle"
                    dominantBaseline="central"
                    fill={isCurrent ? '#fff9e6' : '#f1ead8'}
                    fontSize={isCurrent ? '8.6' : '7.4'}
                    fontWeight={isCurrent ? '800' : '600'}
                    style={{ fontFamily: 'serif' }}
                  >
                    {TWELVE_BRANCHES[idx]}
                  </text>
                </g>
              );
            })}
          </g>

          {/* 中央の漆盤 */}
          <circle cx={cx} cy={cy} r={31.2} fill="url(#muromachi-core)" stroke="url(#muromachi-gold)" strokeWidth="1.2" />
          <circle cx={cx} cy={cy} r={27.5} fill="none" stroke="#c9a55c" strokeWidth="0.5" strokeDasharray="1.8 2.2" opacity="0.55" />

          {/* 分針（細い金針） */}
          <g transform={`rotate(${minuteHandDeg.toFixed(1)} ${cx} ${cy})`}>
            <line x1={cx} y1={cy + 3} x2={cx} y2={cy - 24} stroke="#ebd398" strokeWidth="1.2" strokeLinecap="round" opacity="0.65" />
          </g>

          {/* 時刻針（十二支の現在刻を指す） */}
          <g transform={`rotate(${branchHandDeg.toFixed(1)} ${cx} ${cy})`}>
            <polygon points={`${cx},${cy - 29.5} ${cx - 2.6},${cy - 18} ${cx + 2.6},${cy - 18}`} fill="#f6d887" />
            <line x1={cx} y1={cy + 4} x2={cx} y2={cy - 21} stroke="#d4aa4f" strokeWidth="2.1" strokeLinecap="round" />
          </g>

          {/* 中心金具 */}
          <circle cx={cx} cy={cy} r={3.2} fill="url(#muromachi-gold)" stroke="#241913" strokeWidth="0.8" />
        </svg>

        {/* 中央デジタル時刻 & 停止/再生アイコンオーバーレイ */}
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center pt-5">
          <span
            className="rounded px-1.5 py-[1px] font-mono text-[11px] font-bold tracking-tight tabular-nums shadow-sm"
            style={{
              backgroundColor: isPaused ? 'rgba(130, 32, 32, 0.88)' : 'rgba(22, 17, 13, 0.84)',
              color: isPaused ? '#ffe4e6' : '#f7e5b7',
              border: '1px solid rgba(212, 170, 79, 0.45)',
            }}
          >
            {pad(hour)}:{pad(minute)}
          </span>
        </div>

        {/* ホバー／停止中アイコン（左上の小徽章） */}
        <div
          className={`pointer-events-none absolute bottom-1 right-1 flex h-6 w-6 items-center justify-center rounded-full border shadow-md transition-colors ${
            isPaused
              ? 'border-rose-300/70 bg-rose-900/95 text-rose-100'
              : 'border-[#d6b267]/60 bg-[#231a14]/90 text-[#f3d68b] group-hover:bg-[#36281f]'
          }`}
        >
          {isPaused ? <Play className="h-3 w-3 ml-0.5" /> : <Pause className="h-3 w-3" />}
        </div>
      </button>

      {/* コンパクト速度切替（キーボード＆タッチ対応） */}
      <div className="flex flex-wrap items-center justify-center gap-0.5 rounded-lg border border-[#b6944b]/35 bg-[#1b1511]/90 p-0.5 shadow-md">
        {GAME_CONFIG.time.speeds.map((spd, idx) => {
          const active = idx === speedIndex;
          return (
            <button
              key={spd}
              type="button"
              onClick={() => onSelectSpeed(idx)}
              className={`min-w-[24px] rounded px-1 py-0.5 text-[10px] font-bold tabular-nums transition focus:outline-none focus-visible:ring-1 focus-visible:ring-[#f0c766] ${
                active
                  ? idx === 0
                    ? 'bg-rose-700 text-white'
                    : 'bg-[#c99b44] text-[#1a130e]'
                  : 'text-[#dfd3bc] hover:bg-white/10'
              }`}
            >
              {spd === 0 ? '止' : `${spd}×`}
            </button>
          );
        })}
      </div>
    </div>
  );
};

import React from 'react';
import { Pause, Play } from 'lucide-react';

export type ClockEra = 'muromachi' | 'edo' | 'modern';

interface MuromachiClockProps {
  hour: number;
  minute: number;
  isPaused: boolean;
  azimuth: number; // radians; 0 means camera looks toward -Z (North = screen up)
  era?: ClockEra;
  onTogglePause: () => void;
}

/**
 * 仕様書16：室町時代・指定十二色の和時計盤
 * 指定パレット：
 * #1F1A17 #3C3530 #C9A227 #B5813A #C8452D #8E2F3A
 * #23466E #4A9DA6 #3F6B45 #9BB36A #E8A9A6 #EFE6CF
 */
const PALETTE = {
  sumi: '#1F1A17',      // 墨黒
  kurogane: '#3C3530',  // 焦茶
  gold: '#C9A227',      // 黄金
  brass: '#B5813A',     // 真鍮・赤銅
  shu: '#C8452D',       // 朱色
  enji: '#8E2F3A',      // 臙脂
  ai: '#23466E',        // 藍色
  seiji: '#4A9DA6',     // 青磁
  tokiwa: '#3F6B45',    // 常盤緑
  moegi: '#9BB36A',     // 萌黄
  sakura: '#E8A9A6',    // 鴇桜
  washi: '#EFE6CF',     // 生成り和紙
} as const;

/**
 * 十二支の扇形リング（指定12色すべてを落ち着いた調和で配分）
 */
const MUROMACHI_12_COLORS = [
  PALETTE.ai,       // 子 (深夜・北)
  PALETTE.kurogane, // 丑
  PALETTE.seiji,    // 寅 (明け方)
  PALETTE.tokiwa,   // 卯 (朝・東)
  PALETTE.moegi,    // 辰
  PALETTE.gold,     // 巳
  PALETTE.shu,      // 午 (正午・南)
  PALETTE.sakura,   // 未
  PALETTE.brass,    // 申
  PALETTE.enji,     // 酉 (夕・西)
  PALETTE.sumi,     // 戌
  PALETTE.washi,    // 亥 (控えめな不透明度で使用)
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
  isPaused,
  azimuth,
  era = 'muromachi',
  onTogglePause,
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
    { label: '北', deg: 0, color: PALETTE.shu },
    { label: '東', deg: 90, color: PALETTE.washi },
    { label: '南', deg: 180, color: PALETTE.gold },
    { label: '西', deg: 270, color: PALETTE.washi },
  ];

  // 将来の時代追加に備えた時代ラベル
  const eraTitle = era === 'muromachi' ? '室町刻盤' : era === 'edo' ? '和時計' : '時計盤';

  const stopMapEvent = (e: React.SyntheticEvent) => {
    e.stopPropagation();
  };

  return (
    <div
      className="ui-panel flex flex-col items-center select-none pointer-events-auto"
      data-ui-block="true"
      aria-label={`${eraTitle} ${pad(hour)}:${pad(minute)}`}
      onPointerDown={stopMapEvent}
      onTouchStart={stopMapEvent}
      onWheel={stopMapEvent}
    >
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          onTogglePause();
        }}
        aria-label={isPaused ? '時間を再開（タップまたはSpace/Enter）' : '時間を停止（タップまたはSpace/Enter）'}
        aria-pressed={isPaused}
        title={isPaused ? 'タップして停止前の速度で再開' : 'タップして時間を停止'}
        className="group relative flex h-[110px] w-[110px] sm:h-[134px] sm:w-[134px] items-center justify-center rounded-full shadow-[0_8px_22px_rgba(0,0,0,0.5)] transition-transform active:scale-95 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#f0c766]"
        style={{
          background: `radial-gradient(circle, ${PALETTE.kurogane} 50%, ${PALETTE.sumi} 100%)`,
          boxShadow: isPaused
            ? `0 0 0 2px ${PALETTE.shu}, 0 8px 22px rgba(0,0,0,0.55)`
            : `0 0 0 1px ${PALETTE.brass}, 0 8px 22px rgba(0,0,0,0.5)`,
        }}
      >
        <svg viewBox="0 0 128 128" className="h-full w-full overflow-visible">
          <defs>
            <radialGradient id="muromachi-core-v22" cx="50%" cy="45%" r="58%">
              <stop offset="0%" stopColor={PALETTE.kurogane} />
              <stop offset="100%" stopColor={PALETTE.sumi} />
            </radialGradient>
            <linearGradient id="muromachi-gold-v22" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor={PALETTE.washi} />
              <stop offset="45%" stopColor={PALETTE.gold} />
              <stop offset="100%" stopColor={PALETTE.brass} />
            </linearGradient>
          </defs>

          {/* 回転する外縁の方位盤（カメラの方角に追従して東西南北を回転表示） */}
          <g transform={`rotate(${compassDeg.toFixed(2)} ${cx} ${cy})`}>
            <circle
              cx={cx}
              cy={cy}
              r={60}
              fill={PALETTE.sumi}
              stroke="url(#muromachi-gold-v22)"
              strokeWidth="2"
            />
            <circle cx={cx} cy={cy} r={47} fill="none" stroke={PALETTE.brass} strokeWidth="0.9" strokeOpacity="0.8" />

            {/* 方位の細かい目盛り（16方位） */}
            {Array.from({ length: 16 }).map((_, i) => {
              const deg = i * 22.5;
              const isCard = i % 4 === 0;
              const isInter = i % 2 === 0;
              if (isCard) return null;
              const p1 = polar(cx, cy, isInter ? 47.8 : 49.0, deg);
              const p2 = polar(cx, cy, 51.4, deg);
              return (
                <line
                  key={deg}
                  x1={p1.x}
                  y1={p1.y}
                  x2={p2.x}
                  y2={p2.y}
                  stroke={isInter ? PALETTE.gold : PALETTE.brass}
                  strokeWidth={isInter ? 1.1 : 0.7}
                  strokeOpacity={isInter ? 0.78 : 0.5}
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
                    fontSize="9.6"
                    fontWeight="700"
                    style={{ fontFamily: 'serif' }}
                  >
                    {c.label}
                  </text>
                </g>
              );
            })}

            {/* 北の朱の菱飾り */}
            <polygon points={`${cx},2.6 ${cx - 2.8},6.4 ${cx + 2.8},6.4`} fill={PALETTE.shu} />
          </g>

          {/* 内側：室町・指定12色の扇形リング（2時間ごと12支） */}
          <g>
            {MUROMACHI_12_COLORS.map((col, idx) => {
              const startDeg = idx * 30 - 15;
              const endDeg = idx * 30 + 15;
              const activeIdx = Math.floor(((hour + 1) % 24) / 2);
              const isCurrent = idx === activeIdx;
              const isLightWedge = col === PALETTE.washi || col === PALETTE.sakura || col === PALETTE.moegi;
              const textPos = polar(cx, cy, 38.2, idx * 30);
              return (
                <g key={TWELVE_BRANCHES[idx]}>
                  <path
                    d={sectorPath(cx, cy, 31.3, 45.3, startDeg, endDeg)}
                    fill={col}
                    fillOpacity={isCurrent ? (col === PALETTE.washi ? 0.88 : 0.96) : col === PALETTE.washi ? 0.42 : 0.72}
                    stroke={PALETTE.sumi}
                    strokeWidth="0.95"
                  />
                  <path
                    d={sectorPath(cx, cy, 43.3, 45.3, startDeg, endDeg)}
                    fill={isCurrent ? PALETTE.gold : PALETTE.brass}
                    fillOpacity={isCurrent ? 0.9 : 0.35}
                  />
                  <text
                    x={textPos.x}
                    y={textPos.y + 0.5}
                    textAnchor="middle"
                    dominantBaseline="central"
                    fill={isLightWedge && isCurrent ? PALETTE.sumi : isLightWedge ? PALETTE.sumi : PALETTE.washi}
                    fontSize={isCurrent ? '8.5' : '7.4'}
                    fontWeight={isCurrent ? '800' : '600'}
                    style={{ fontFamily: 'serif' }}
                  >
                    {TWELVE_BRANCHES[idx]}
                  </text>
                </g>
              );
            })}
          </g>

          {/* 中央の漆盤と装飾罫線 */}
          <circle cx={cx} cy={cy} r={31.2} fill="url(#muromachi-core-v22)" stroke="url(#muromachi-gold-v22)" strokeWidth="1.25" />
          <circle cx={cx} cy={cy} r={27.3} fill="none" stroke={PALETTE.brass} strokeWidth="0.6" strokeDasharray="2 2.2" opacity="0.65" />

          {/* 分針（真鍮の細針） */}
          <g transform={`rotate(${minuteHandDeg.toFixed(1)} ${cx} ${cy})`}>
            <line x1={cx} y1={cy + 3} x2={cx} y2={cy - 23.5} stroke={PALETTE.washi} strokeWidth="1.15" strokeLinecap="round" opacity="0.68" />
          </g>

          {/* 時刻針（黄金の十二支針） */}
          <g transform={`rotate(${branchHandDeg.toFixed(1)} ${cx} ${cy})`}>
            <polygon points={`${cx},${cy - 29.4} ${cx - 2.7},${cy - 18} ${cx + 2.7},${cy - 18}`} fill={PALETTE.gold} />
            <line x1={cx} y1={cy + 4} x2={cx} y2={cy - 21} stroke={PALETTE.brass} strokeWidth="2.1" strokeLinecap="round" />
          </g>

          {/* 中心金具（朱の芯を囲む金座金） */}
          <circle cx={cx} cy={cy} r={3.5} fill="url(#muromachi-gold-v22)" stroke={PALETTE.sumi} strokeWidth="0.8" />
          <circle cx={cx} cy={cy} r={1.2} fill={isPaused ? PALETTE.shu : PALETTE.ai} />
        </svg>

        {/* 中央デジタル時刻 */}
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center pt-6">
          <span
            className="rounded px-1.5 py-[1px] font-mono text-[11px] sm:text-[12px] font-bold tracking-tight tabular-nums shadow-sm"
            style={{
              backgroundColor: isPaused ? PALETTE.enji : PALETTE.sumi,
              color: PALETTE.washi,
              border: `1px solid ${isPaused ? PALETTE.shu : PALETTE.brass}`,
            }}
          >
            {pad(hour)}:{pad(minute)}
          </span>
        </div>

        {/* 停止/再生インジケーター（右下） */}
        <div
          className="pointer-events-none absolute bottom-0.5 right-0.5 flex h-6 w-6 sm:h-7 sm:w-7 items-center justify-center rounded-full border shadow-md transition-colors"
          style={{
            borderColor: isPaused ? PALETTE.sakura : PALETTE.gold,
            backgroundColor: isPaused ? PALETTE.enji : PALETTE.kurogane,
            color: PALETTE.washi,
          }}
        >
          {isPaused ? <Play className="h-3 w-3 sm:h-3.5 sm:w-3.5 ml-0.5" /> : <Pause className="h-3 w-3 sm:h-3.5 sm:w-3.5" />}
        </div>
      </button>
    </div>
  );
};

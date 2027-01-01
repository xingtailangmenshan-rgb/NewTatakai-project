import React from 'react';
import { Pause, Play } from 'lucide-react';
import type { EraIndex } from '../game/config';
import { getEraUiTheme } from '../game/eraTheme';

export type ClockEra = 'muromachi' | 'edo' | 'modern';

interface MuromachiClockProps {
  hour: number;
  minute: number;
  isPaused: boolean;
  azimuth: number; // radians; 0 means camera looks toward -Z (North = screen up)
  era?: ClockEra;
  nationEra?: EraIndex;
  onTogglePause: () => void;
}

/**
 * Ver.0.34：時代進化型 6時代和時計・刻盤
 * - Era 0 (原始): 日影・焚火刻盤（樹皮・紐縛り・太陽と月の弧・焚火の芯）
 * - Era 1 (石器): 環状列石の日時計（黒曜石と翡翠の石板環・石鏃の針）
 * - Era 2 (青銅): 青銅漏刻盤（緑青青銅・雷文鋳造縁・漏刻指針）
 * - Era 3 (鉄器): 鍛鉄日晷儀（鋲打ち鍛鉄枠・赤銅十二支盤・鍛刀針）
 * - Era 4 (古代): 陰陽寮・朱漆十二辰盤（朱漆金縁・雅な唐様十二辰）
 * - Era 5 (中世): 戦国・金蒔絵和時計（黒漆金蒔絵・室町十二色扇形リング・荘厳な金針）
 */
const PALETTE = {
  sumi: '#1F1A17',
  kurogane: '#3C3530',
  gold: '#C9A227',
  brass: '#B5813A',
  shu: '#C8452D',
  enji: '#8E2F3A',
  ai: '#23466E',
  seiji: '#4A9DA6',
  tokiwa: '#3F6B45',
  moegi: '#9BB36A',
  sakura: '#E8A9A6',
  washi: '#EFE6CF',
} as const;

const MUROMACHI_12_COLORS = [
  PALETTE.ai,
  PALETTE.kurogane,
  PALETTE.seiji,
  PALETTE.tokiwa,
  PALETTE.moegi,
  PALETTE.gold,
  PALETTE.shu,
  PALETTE.sakura,
  PALETTE.brass,
  PALETTE.enji,
  PALETTE.sumi,
  PALETTE.washi,
] as const;

const ERA_RING_PALETTES: Record<EraIndex, readonly string[]> = {
  0: ['#2c221b', '#3a2b20', '#4f3825', '#6e4c2b', '#8d5d2d', '#b87633', '#d48d3b', '#9e5d2a', '#704324', '#4b3120', '#33241b', '#271e18'],
  1: ['#1d2528', '#253234', '#2e4542', '#3d6359', '#528070', '#699982', '#7cb396', '#5c8a76', '#42645a', '#314744', '#243133', '#1d2629'],
  2: ['#162626', '#1e3635', '#274c49', '#32665e', '#408074', '#6d8b6b', '#a89452', '#7d7f55', '#4c7368', '#315450', '#213c3a', '#172b2b'],
  3: ['#1b1f27', '#242934', '#2e3543', '#424652', '#645448', '#8d6443', '#b87b48', '#8e5a3b', '#5d4741', '#3d3c47', '#292e3a', '#1e222b'],
  4: ['#24172b', '#341e32', '#4c2635', '#6c2f32', '#9c3b2c', '#c9532b', '#d97e30', '#b84b2d', '#8e2d33', '#5f2232', '#3e1a2e', '#2b162a'],
  5: MUROMACHI_12_COLORS,
};

const TWELVE_BRANCHES = ['子', '丑', '寅', '卯', '辰', '巳', '午', '未', '申', '酉', '戌', '亥'] as const;
const PRIMITIVE_PHASES = ['夜', '', '', '朝', '', '', '昼', '', '', '夕', '', ''] as const;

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
  nationEra = 0,
  onTogglePause,
}) => {
  const eIdx = Math.max(0, Math.min(5, Math.floor(nationEra))) as EraIndex;
  const theme = getEraUiTheme(eIdx);
  const ringColors = ERA_RING_PALETTES[eIdx];

  const compassDeg = (azimuth * 180) / Math.PI;
  const branchHandDeg = ((hour + minute / 60) / 24) * 360;
  const minuteHandDeg = (minute / 60) * 360;
  const pad = (n: number) => String(n).padStart(2, '0');
  const cx = 64;
  const cy = 64;

  const isDaytime = hour >= 6 && hour < 18;
  const cardinals: Array<{ label: string; deg: number; color: string }> = [
    { label: '北', deg: 0, color: eIdx >= 4 ? PALETTE.shu : theme.accent },
    { label: '東', deg: 90, color: theme.textPrimary },
    { label: '南', deg: 180, color: theme.gold },
    { label: '西', deg: 270, color: theme.textPrimary },
  ];

  // 時代ごとの盤面素材色
  const outerFill =
    eIdx === 0
      ? '#2b1e15'
      : eIdx === 1
        ? '#1e2526'
        : eIdx === 2
          ? '#152524'
          : eIdx === 3
            ? '#1b1f27'
            : eIdx === 4
              ? '#361614'
              : '#181411';
  const coreLight =
    eIdx === 0
      ? '#493323'
      : eIdx === 1
        ? '#313d3c'
        : eIdx === 2
          ? '#24413e'
          : eIdx === 3
            ? '#2d333f'
            : eIdx === 4
              ? '#481d1c'
              : '#362c24';
  const coreDark =
    eIdx === 0
      ? '#211610'
      : eIdx === 1
        ? '#171d1e'
        : eIdx === 2
          ? '#111e1d'
          : eIdx === 3
            ? '#161920'
            : eIdx === 4
              ? '#210f12'
              : '#16120f';

  const stopMapEvent = (e: React.SyntheticEvent) => {
    e.stopPropagation();
  };

  return (
    <div
      className="ui-panel flex flex-col items-center select-none pointer-events-auto"
      data-ui-block="true"
      aria-label={`${theme.clockName} ${pad(hour)}:${pad(minute)}`}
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
        title={`${theme.clockName} — ${isPaused ? 'タップして停止前の速度で再開' : 'タップして時間を停止'}`}
        className="group relative flex h-[112px] w-[112px] sm:h-[136px] sm:w-[136px] items-center justify-center rounded-full shadow-[0_8px_24px_rgba(0,0,0,0.58)] transition-transform active:scale-95 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#f0c766]"
        style={{
          background: `radial-gradient(circle, ${coreLight} 45%, ${coreDark} 100%)`,
          boxShadow: isPaused
            ? `0 0 0 2px ${PALETTE.shu}, 0 0 16px rgba(200,69,45,0.45), 0 8px 22px rgba(0,0,0,0.6)`
            : `0 0 0 1.5px ${theme.border}, 0 0 18px ${theme.glow}, 0 8px 24px rgba(0,0,0,0.58)`,
        }}
      >
        <svg viewBox="0 0 128 128" className="h-full w-full overflow-visible">
          <defs>
            <radialGradient id={`clock-core-e${eIdx}`} cx="50%" cy="44%" r="58%">
              <stop offset="0%" stopColor={coreLight} />
              <stop offset="100%" stopColor={coreDark} />
            </radialGradient>
            <linearGradient id={`clock-rim-e${eIdx}`} x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor={theme.gold} />
              <stop offset="50%" stopColor={theme.cornerMetal} />
              <stop offset="100%" stopColor={theme.border} />
            </linearGradient>
          </defs>

          {/* 回転する外縁の方位盤 */}
          <g transform={`rotate(${compassDeg.toFixed(2)} ${cx} ${cy})`}>
            <circle
              cx={cx}
              cy={cy}
              r={60.5}
              fill={outerFill}
              stroke={`url(#clock-rim-e${eIdx})`}
              strokeWidth={eIdx >= 4 ? '2.4' : '2.0'}
            />
            {/* 時代ごとの外縁意匠 */}
            {eIdx === 0 && (
              /* 原始：紐縛りノッチ */
              <circle
                cx={cx}
                cy={cy}
                r={57.8}
                fill="none"
                stroke="#b07d4b"
                strokeWidth="1.2"
                strokeDasharray="3 4.5"
                strokeOpacity="0.65"
              />
            )}
            {eIdx === 1 && (
              /* 石器：環状列石の切石溝 */
              <circle
                cx={cx}
                cy={cy}
                r={58.2}
                fill="none"
                stroke="#8ad0b0"
                strokeWidth="1.0"
                strokeDasharray="7 3"
                strokeOpacity="0.55"
              />
            )}
            {eIdx === 2 && (
              /* 青銅：雷文の二重鋳造線 */
              <>
                <circle cx={cx} cy={cy} r={58.2} fill="none" stroke="#e6c273" strokeWidth="0.8" strokeOpacity="0.7" />
                <circle cx={cx} cy={cy} r={47.2} fill="none" stroke="#56b5a5" strokeWidth="1.1" strokeDasharray="4 2" />
              </>
            )}
            {eIdx === 3 &&
              /* 鉄器：12個の鍛鉄リベット（鋲打ち） */
              Array.from({ length: 12 }).map((_, i) => {
                const p = polar(cx, cy, 58.2, i * 30 + 15);
                return (
                  <circle
                    key={`rv-${i}`}
                    cx={p.x}
                    cy={p.y}
                    r={1.4}
                    fill="#d88b4e"
                    stroke="#14171d"
                    strokeWidth="0.5"
                  />
                );
              })}
            {eIdx >= 4 && (
              /* 古代・中世：蒔絵の二重金線＋四方飾り金具 */
              <>
                <circle
                  cx={cx}
                  cy={cy}
                  r={58.0}
                  fill="none"
                  stroke={theme.gold}
                  strokeWidth="0.8"
                  strokeOpacity="0.72"
                />
                {[45, 135, 225, 315].map((deg) => {
                  const p = polar(cx, cy, 58.0, deg);
                  return <circle key={`orn-${deg}`} cx={p.x} cy={p.y} r={1.8} fill={theme.gold} />;
                })}
              </>
            )}

            <circle
              cx={cx}
              cy={cy}
              r={46.8}
              fill="none"
              stroke={theme.cornerMetal}
              strokeWidth="0.9"
              strokeOpacity="0.8"
            />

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
                  stroke={isInter ? theme.gold : theme.cornerMetal}
                  strokeWidth={isInter ? 1.15 : 0.7}
                  strokeOpacity={isInter ? 0.8 : 0.48}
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
                    fontSize="9.4"
                    fontWeight="700"
                    style={{ fontFamily: 'serif' }}
                  >
                    {c.label}
                  </text>
                </g>
              );
            })}

            {/* 北の矢印飾り */}
            <polygon points={`${cx},2.2 ${cx - 2.9},6.4 ${cx + 2.9},6.4`} fill={eIdx >= 4 ? PALETTE.shu : theme.accent} />
          </g>

          {/* 内側：時代別 12刻リング */}
          <g>
            {ringColors.map((col, idx) => {
              const startDeg = idx * 30 - 15;
              const endDeg = idx * 30 + 15;
              const activeIdx = Math.floor(((hour + 1) % 24) / 2);
              const isCurrent = idx === activeIdx;
              const isLightWedge =
                eIdx === 5 && (col === PALETTE.washi || col === PALETTE.sakura || col === PALETTE.moegi);
              const textPos = polar(cx, cy, 38.2, idx * 30);
              const label = eIdx <= 1 ? PRIMITIVE_PHASES[idx] : TWELVE_BRANCHES[idx];
              return (
                <g key={`seg-${idx}`}>
                  <path
                    d={sectorPath(cx, cy, 31.3, 45.3, startDeg, endDeg)}
                    fill={col}
                    fillOpacity={isCurrent ? 0.96 : col === PALETTE.washi ? 0.42 : 0.78}
                    stroke={coreDark}
                    strokeWidth={eIdx === 1 ? '1.35' : '0.95'}
                  />
                  <path
                    d={sectorPath(cx, cy, 43.3, 45.3, startDeg, endDeg)}
                    fill={isCurrent ? theme.gold : theme.cornerMetal}
                    fillOpacity={isCurrent ? 0.95 : 0.35}
                  />
                  {label ? (
                    <text
                      x={textPos.x}
                      y={textPos.y + 0.5}
                      textAnchor="middle"
                      dominantBaseline="central"
                      fill={isLightWedge ? PALETTE.sumi : isCurrent ? '#fffdf5' : theme.textPrimary}
                      fontSize={isCurrent ? '8.6' : '7.4'}
                      fontWeight={isCurrent ? '800' : '600'}
                      style={{ fontFamily: 'serif' }}
                    >
                      {label}
                    </text>
                  ) : (
                    /* 原始・石器時代は刻み点（石/骨の目盛り） */
                    <circle
                      cx={textPos.x}
                      cy={textPos.y}
                      r={isCurrent ? 2.1 : 1.25}
                      fill={isCurrent ? theme.gold : theme.cornerMetal}
                      fillOpacity={isCurrent ? 1 : 0.65}
                    />
                  )}
                </g>
              );
            })}
          </g>

          {/* 中央盤と時代装飾 */}
          <circle
            cx={cx}
            cy={cy}
            r={31.2}
            fill={`url(#clock-core-e${eIdx})`}
            stroke={`url(#clock-rim-e${eIdx})`}
            strokeWidth={eIdx >= 4 ? '1.5' : '1.25'}
          />
          <circle
            cx={cx}
            cy={cy}
            r={27.2}
            fill="none"
            stroke={theme.cornerMetal}
            strokeWidth="0.65"
            strokeDasharray={eIdx === 2 ? '4 1.5' : '2 2.2'}
            opacity="0.68"
          />

          {/* 原始・石器時代：上部に太陽／月の簡易天体アイコン */}
          {eIdx <= 1 && (
            <circle
              cx={cx}
              cy={cy - 14.5}
              r={4.2}
              fill={isDaytime ? '#f6b85c' : '#a8c6e8'}
              fillOpacity={0.85}
            />
          )}

          {/* 分針（時代2以降に精密針を表示） */}
          {eIdx >= 2 && (
            <g transform={`rotate(${minuteHandDeg.toFixed(1)} ${cx} ${cy})`}>
              <line
                x1={cx}
                y1={cy + 3}
                x2={cx}
                y2={cy - 23.5}
                stroke={theme.textPrimary}
                strokeWidth="1.15"
                strokeLinecap="round"
                opacity="0.7"
              />
            </g>
          )}

          {/* 時刻針（時代ごとに造形変化：骨棒 → 石鏃 → 青銅針 → 鍛刀 → 金日輪 → 戦国金蒔絵針） */}
          <g transform={`rotate(${branchHandDeg.toFixed(1)} ${cx} ${cy})`}>
            {eIdx === 0 ? (
              <polygon
                points={`${cx},${cy - 28.5} ${cx - 2.3},${cy - 4} ${cx + 2.3},${cy - 4}`}
                fill="#e9cfa7"
                stroke="#5e3e22"
                strokeWidth="0.6"
              />
            ) : eIdx === 1 ? (
              <>
                <polygon points={`${cx},${cy - 29.2} ${cx - 3.6},${cy - 18} ${cx + 3.6},${cy - 18}`} fill="#8ad8b7" />
                <line x1={cx} y1={cy + 4} x2={cx} y2={cy - 19} stroke="#9fb3ad" strokeWidth="2.0" strokeLinecap="round" />
              </>
            ) : eIdx === 2 ? (
              <>
                <polygon points={`${cx},${cy - 29.5} ${cx - 2.4},${cy - 17} ${cx + 2.4},${cy - 17}`} fill="#e6c273" />
                <line x1={cx} y1={cy + 4} x2={cx} y2={cy - 20} stroke="#56b5a5" strokeWidth="2.2" strokeLinecap="round" />
              </>
            ) : eIdx === 3 ? (
              <>
                <polygon points={`${cx},${cy - 29.8} ${cx - 2.5},${cy - 18} ${cx + 2.5},${cy - 18}`} fill="#dce3ed" />
                <line x1={cx} y1={cy + 4} x2={cx} y2={cy - 20} stroke="#d88b4e" strokeWidth="2.1" strokeLinecap="round" />
              </>
            ) : (
              <>
                <polygon points={`${cx},${cy - 29.8} ${cx - 2.9},${cy - 17.5} ${cx + 2.9},${cy - 17.5}`} fill={theme.gold} />
                <line x1={cx} y1={cy + 4.5} x2={cx} y2={cy - 21} stroke={theme.cornerMetal} strokeWidth="2.2" strokeLinecap="round" />
              </>
            )}
          </g>

          {/* 中心金具 */}
          <circle
            cx={cx}
            cy={cy}
            r={eIdx >= 4 ? 3.9 : 3.4}
            fill={`url(#clock-rim-e${eIdx})`}
            stroke={coreDark}
            strokeWidth="0.8"
          />
          <circle
            cx={cx}
            cy={cy}
            r={1.35}
            fill={isPaused ? PALETTE.shu : eIdx === 0 ? '#f97316' : eIdx === 1 ? '#6ee7b7' : PALETTE.ai}
          />
        </svg>

        {/* 中央デジタル時刻 */}
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center pt-6">
          <span
            className="rounded px-1.5 py-[1px] font-mono text-[11px] sm:text-[12px] font-bold tracking-tight tabular-nums shadow-sm"
            style={{
              backgroundColor: isPaused ? PALETTE.enji : coreDark,
              color: theme.textPrimary,
              border: `1px solid ${isPaused ? PALETTE.shu : theme.border}`,
            }}
          >
            {pad(hour)}:{pad(minute)}
          </span>
        </div>

        {/* 停止/再生インジケーター（右下） */}
        <div
          className="pointer-events-none absolute bottom-0.5 right-0.5 flex h-6 w-6 sm:h-7 sm:w-7 items-center justify-center rounded-full border shadow-md transition-colors"
          style={{
            borderColor: isPaused ? PALETTE.sakura : theme.gold,
            backgroundColor: isPaused ? PALETTE.enji : coreLight,
            color: theme.textPrimary,
          }}
        >
          {isPaused ? <Play className="h-3 w-3 sm:h-3.5 sm:w-3.5 ml-0.5" /> : <Pause className="h-3 w-3 sm:h-3.5 sm:w-3.5" />}
        </div>
      </button>
    </div>
  );
};

import type React from 'react';
import type { EraIndex } from './config';

/**
 * Ver.0.34：時代別UIテーマ（原始〜中世・信長の野望風の華やかで荘厳な変遷）
 * 視認性・操作性を損なわずに、時代進化の手応えをHUD全体と時計盤で体感させる
 */

export interface EraUiTheme {
  era: EraIndex;
  title: string;
  clockName: string;
  surface: string;
  surfaceElevated: string;
  surfaceHeader: string;
  border: string;
  borderInner: string;
  accent: string;
  gold: string;
  textPrimary: string;
  textMuted: string;
  activeTabBg: string;
  activeTabBorder: string;
  badgeBg: string;
  glow: string;
  cornerMetal: string;
}

export const ERA_UI_THEMES: Record<EraIndex, EraUiTheme> = {
  0: {
    era: 0,
    title: '縄文・焚火木皮',
    clockName: '日影・焚火刻盤',
    surface: 'rgba(34, 25, 19, 0.94)',
    surfaceElevated: 'rgba(46, 34, 25, 0.96)',
    surfaceHeader: 'linear-gradient(180deg, rgba(46,33,24,0.96) 0%, rgba(28,20,15,0.96) 100%)',
    border: '#7d5c3b',
    borderInner: 'rgba(214, 152, 92, 0.22)',
    accent: '#d98a4a',
    gold: '#f2bd74',
    textPrimary: '#f6ede0',
    textMuted: '#bfb09c',
    activeTabBg: 'linear-gradient(180deg, #a64d29 0%, #7c3519 100%)',
    activeTabBorder: '#e29e62',
    badgeBg: '#3e2415',
    glow: 'rgba(217, 138, 74, 0.22)',
    cornerMetal: '#c78a52',
  },
  1: {
    era: 1,
    title: '黒曜・翡翠列石',
    clockName: '環状列石の日時計',
    surface: 'rgba(25, 30, 31, 0.94)',
    surfaceElevated: 'rgba(35, 42, 43, 0.96)',
    surfaceHeader: 'linear-gradient(180deg, rgba(38,46,47,0.96) 0%, rgba(22,27,28,0.96) 100%)',
    border: '#668276',
    borderInner: 'rgba(136, 206, 174, 0.22)',
    accent: '#7ec8a7',
    gold: '#b8e3cc',
    textPrimary: '#eff4f1',
    textMuted: '#a8b8b0',
    activeTabBg: 'linear-gradient(180deg, #2f735d 0%, #1f4f40 100%)',
    activeTabBorder: '#8ad8b7',
    badgeBg: '#1c362e',
    glow: 'rgba(126, 200, 167, 0.22)',
    cornerMetal: '#8ec9ae',
  },
  2: {
    era: 2,
    title: '青銅・緑青雷文',
    clockName: '青銅漏刻盤',
    surface: 'rgba(19, 31, 30, 0.95)',
    surfaceElevated: 'rgba(27, 44, 42, 0.96)',
    surfaceHeader: 'linear-gradient(180deg, rgba(28,48,46,0.96) 0%, rgba(16,28,27,0.96) 100%)',
    border: '#4f998c',
    borderInner: 'rgba(218, 176, 94, 0.28)',
    accent: '#56b5a5',
    gold: '#e6c273',
    textPrimary: '#f1f5f0',
    textMuted: '#a6beb8',
    activeTabBg: 'linear-gradient(180deg, #29766d 0%, #1b514b 100%)',
    activeTabBorder: '#e6c273',
    badgeBg: '#183735',
    glow: 'rgba(86, 181, 165, 0.24)',
    cornerMetal: '#d9b366',
  },
  3: {
    era: 3,
    title: '鍛鉄・赤銅鋲打',
    clockName: '鍛鉄日晷儀',
    surface: 'rgba(23, 26, 32, 0.95)',
    surfaceElevated: 'rgba(33, 37, 46, 0.96)',
    surfaceHeader: 'linear-gradient(180deg, rgba(36,41,50,0.96) 0%, rgba(20,23,29,0.96) 100%)',
    border: '#7b8799',
    borderInner: 'rgba(224, 152, 88, 0.28)',
    accent: '#d88b4e',
    gold: '#f0c482',
    textPrimary: '#f2f3f6',
    textMuted: '#adb4c0',
    activeTabBg: 'linear-gradient(180deg, #9c382c 0%, #6d231b 100%)',
    activeTabBorder: '#e59f63',
    badgeBg: '#321c1c',
    glow: 'rgba(216, 139, 78, 0.25)',
    cornerMetal: '#c88d58',
  },
  4: {
    era: 4,
    title: '飛鳥奈良・朱漆金唐草',
    clockName: '陰陽寮・朱漆十二辰盤',
    surface: 'rgba(28, 18, 22, 0.95)',
    surfaceElevated: 'rgba(42, 25, 31, 0.96)',
    surfaceHeader: 'linear-gradient(180deg, rgba(52,24,26,0.96) 0%, rgba(26,15,18,0.96) 100%)',
    border: '#c24730',
    borderInner: 'rgba(238, 196, 98, 0.34)',
    accent: '#e35c42',
    gold: '#f7d87c',
    textPrimary: '#fbf3e4',
    textMuted: '#cbb8aa',
    activeTabBg: 'linear-gradient(180deg, #c23926 0%, #8c2317 100%)',
    activeTabBorder: '#f7d87c',
    badgeBg: '#4a1814',
    glow: 'rgba(232, 188, 89, 0.28)',
    cornerMetal: '#ecc668',
  },
  5: {
    era: 5,
    title: '戦国・黒漆金蒔絵',
    clockName: '戦国・金蒔絵和時計',
    surface: 'rgba(20, 16, 13, 0.96)',
    surfaceElevated: 'rgba(32, 25, 19, 0.97)',
    surfaceHeader: 'linear-gradient(180deg, rgba(38,28,19,0.97) 0%, rgba(18,14,11,0.97) 100%)',
    border: '#c9a227',
    borderInner: 'rgba(245, 212, 114, 0.4)',
    accent: '#e8bf48',
    gold: '#ffe184',
    textPrimary: '#fdf6e4',
    textMuted: '#c8bc9f',
    activeTabBg: 'linear-gradient(180deg, #b82920 0%, #7d1812 100%)',
    activeTabBorder: '#ffe184',
    badgeBg: '#3d1511',
    glow: 'rgba(232, 191, 72, 0.32)',
    cornerMetal: '#f5cf62',
  },
};

export function getEraUiTheme(era?: EraIndex | number): EraUiTheme {
  const idx = Math.max(0, Math.min(5, Math.floor(era ?? 0))) as EraIndex;
  return ERA_UI_THEMES[idx];
}

export function getEraThemeStyleVars(era?: EraIndex | number): React.CSSProperties {
  const t = getEraUiTheme(era);
  return {
    ['--era-surface' as string]: t.surface,
    ['--era-surface-elev' as string]: t.surfaceElevated,
    ['--era-header-bg' as string]: t.surfaceHeader,
    ['--era-border' as string]: t.border,
    ['--era-border-inner' as string]: t.borderInner,
    ['--era-accent' as string]: t.accent,
    ['--era-gold' as string]: t.gold,
    ['--era-text' as string]: t.textPrimary,
    ['--era-muted' as string]: t.textMuted,
    ['--era-active-bg' as string]: t.activeTabBg,
    ['--era-active-border' as string]: t.activeTabBorder,
    ['--era-badge-bg' as string]: t.badgeBg,
    ['--era-glow' as string]: t.glow,
    ['--era-metal' as string]: t.cornerMetal,
  };
}

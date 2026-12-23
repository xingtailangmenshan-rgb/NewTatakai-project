import React, { useState } from 'react';
import { GAME_CONFIG } from '../game/config';
import { TopUtilityControls } from './TopUtilityModals';

interface TitleScreenProps {
  muted: boolean;
  realSecondsPerGameHour: number;
  onStartRandom: () => void;
  onStartWithSeed: (seed: string) => void;
  onToggleMute: () => void;
  onSetRealSecondsPerGameHour: (seconds: number) => void;
  onResetCamera: () => void;
}

export const TitleScreen: React.FC<TitleScreenProps> = ({
  muted,
  realSecondsPerGameHour,
  onStartRandom,
  onStartWithSeed,
  onToggleMute,
  onSetRealSecondsPerGameHour,
  onResetCamera,
}) => {
  const [mode, setMode] = useState<'main' | 'seed'>('main');
  const [seedInput, setSeedInput] = useState('');

  const handleSeedSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = seedInput.trim();
    if (!trimmed) return;
    onStartWithSeed(trimmed);
  };

  return (
    <div className="pointer-events-none fixed inset-0 z-20 flex flex-col items-center justify-center px-4">
      {/* 薄いグラデーションスクリムで文字の視認性を確保（背景の3D世界はそのまま見える） */}
      <div
        className="pointer-events-none absolute inset-0"
        style={{
          background:
            'radial-gradient(circle at 50% 44%, rgba(20, 22, 26, 0.22) 0%, rgba(16, 18, 22, 0.52) 100%)',
        }}
      />

      {/* 上部右側の設定・メニューアイコン */}
      <div className="pointer-events-auto fixed top-3 right-3 z-30">
        <TopUtilityControls
          muted={muted}
          realSecondsPerGameHour={realSecondsPerGameHour}
          isPlaying={false}
          onToggleMute={onToggleMute}
          onSetRealSecondsPerGameHour={onSetRealSecondsPerGameHour}
          onResetCamera={onResetCamera}
        />
      </div>

      <div className="ui-panel pointer-events-auto relative z-10 flex w-full max-w-md flex-col items-center">
        {/* Minecraft風の大きな題字 */}
        <div className="mb-10 flex flex-col items-center text-center">
          <h1
            className="font-display title-voxel-shadow select-none text-7xl font-black tracking-[0.22em] text-[#f7f1e3] sm:text-8xl"
            style={{ paddingLeft: '0.22em' }}
          >
            戦い
          </h1>
          <div className="mt-3 h-1 w-36 bg-[#d4af6a] shadow-[0_2px_0_#3a250b]" />
        </div>

        {mode === 'main' ? (
          <div className="flex w-full flex-col gap-3.5">
            <button
              type="button"
              onClick={onStartRandom}
              className="mc-btn mc-btn-primary h-14 w-full cursor-pointer text-lg font-bold tracking-[0.14em] text-[#fffaf0]"
            >
              新規作成
            </button>
            <button
              type="button"
              onClick={() => setMode('seed')}
              className="mc-btn h-14 w-full cursor-pointer text-lg font-bold tracking-[0.14em] text-[#f3efe6]"
            >
              シード値
            </button>
          </div>
        ) : (
          <form
            onSubmit={handleSeedSubmit}
            className="flex w-full flex-col gap-3.5 border-2 border-[#1c1a16] bg-[#26231e]/92 p-5 shadow-[0_12px_32px_rgba(0,0,0,0.55)]"
          >
            <label htmlFor="seed-input" className="text-sm font-bold tracking-wider text-[#e5dcc9]">
              シード値
            </label>
            <input
              id="seed-input"
              type="text"
              value={seedInput}
              onChange={(e) => setSeedInput(e.target.value)}
              placeholder="例：YAMATO2026"
              autoFocus
              maxLength={32}
              className="h-12 w-full border-2 border-[#151310] bg-[#14120f] px-3.5 text-base font-medium tracking-wider text-[#f7f1e3] placeholder-[#7c7468] focus:border-[#d4af6a] focus:outline-none"
            />
            <button
              type="submit"
              disabled={!seedInput.trim()}
              className="mc-btn mc-btn-primary h-12 w-full cursor-pointer text-base font-bold tracking-[0.12em] text-[#fffaf0] disabled:cursor-not-allowed disabled:opacity-45"
            >
              この値で作成
            </button>
            <button
              type="button"
              onClick={() => setMode('main')}
              className="mc-btn h-11 w-full cursor-pointer text-sm font-bold tracking-[0.12em] text-[#e6dfd1]"
            >
              戻る
            </button>
          </form>
        )}
      </div>
      {/* 右下バージョン表記 */}
      <div className="pointer-events-none fixed right-3.5 bottom-3 z-30 select-none text-xs font-bold tracking-wider text-[#f3efe6]/85 tabular-nums drop-shadow-[0_2px_4px_rgba(0,0,0,0.85)]">
        Ver. {GAME_CONFIG.version}
      </div>
    </div>
  );
};

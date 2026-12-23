import React, { useState } from 'react';
import { Compass, HelpCircle, History, Menu, Settings, Volume2, VolumeX, X } from 'lucide-react';
import { GAME_CONFIG } from '../game/config';
import type { SavedGameData } from '../game/saveDb';
import { ChangelogModal } from './ChangelogModal';
import { HelpModal } from './HelpModal';
import { SaveLoadModal } from './SaveLoadModal';

interface TitleScreenProps {
  muted: boolean;
  realSecondsPerGameHour: number;
  onStartRandom: () => void;
  onStartWithSeed: (seed: string) => void;
  onImportSave: (data: SavedGameData) => void;
  onToggleMute: () => void;
  onSetRealSecondsPerGameHour: (seconds: number) => void;
  onResetCamera: () => void;
}

const SPEED_OPTIONS = [
  { seconds: 15, label: '速い（15秒 / 時）' },
  { seconds: 30, label: '標準（30秒 / 時）' },
  { seconds: 60, label: 'ゆっくり（60秒 / 時）' },
];

export const TitleScreen: React.FC<TitleScreenProps> = ({
  muted,
  realSecondsPerGameHour,
  onStartRandom,
  onStartWithSeed,
  onImportSave,
  onToggleMute,
  onSetRealSecondsPerGameHour,
  onResetCamera,
}) => {
  const [mode, setMode] = useState<'main' | 'seed'>('main');
  const [seedInput, setSeedInput] = useState('');
  const [openModal, setOpenModal] = useState<'load' | 'menu' | 'settings' | 'help' | 'changelog' | null>(null);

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

      {/* 右上：更新履歴アイコンのみ配置（メニュー・設定アイコンはタイトル右上には置かない） */}
      <div className="ui-panel pointer-events-auto fixed top-3 right-3 z-30">
        <button
          type="button"
          onClick={() => setOpenModal('changelog')}
          title="更新履歴"
          aria-label="更新履歴"
          className="flex h-9 w-9 cursor-pointer items-center justify-center border border-[#4a4134] bg-[#26231e]/95 text-[#f5cb5c] shadow-md transition-colors hover:border-[#d4af6a] hover:bg-[#362f1f] hover:text-[#fffaf0]"
        >
          <History className="h-4.5 w-4.5" />
        </button>
      </div>

      <div className="ui-panel pointer-events-auto relative z-10 flex w-full max-w-sm flex-col items-center">
        {/* 題字 */}
        <div className="mb-8 flex flex-col items-center text-center">
          <h1
            className="font-display title-voxel-shadow select-none text-7xl font-black tracking-[0.22em] text-[#f7f1e3] sm:text-8xl"
            style={{ paddingLeft: '0.22em' }}
          >
            戦い
          </h1>
          <div className="mt-3 h-1 w-36 bg-[#d4af6a] shadow-[0_2px_0_#3a250b]" />
        </div>

        {mode === 'main' ? (
          <div className="flex w-full flex-col gap-2.5">
            <button
              type="button"
              onClick={onStartRandom}
              className="mc-btn mc-btn-primary h-12 w-full cursor-pointer text-base font-bold tracking-[0.14em] text-[#fffaf0]"
            >
              新規作成
            </button>
            <button
              type="button"
              onClick={() => setOpenModal('load')}
              className="mc-btn h-12 w-full cursor-pointer text-base font-bold tracking-[0.14em] text-[#f3efe6]"
            >
              ロード
            </button>
            <button
              type="button"
              onClick={() => setMode('seed')}
              className="mc-btn h-12 w-full cursor-pointer text-base font-bold tracking-[0.14em] text-[#f3efe6]"
            >
              シード値
            </button>
            <button
              type="button"
              onClick={() => setOpenModal('menu')}
              className="mc-btn h-12 w-full cursor-pointer text-base font-bold tracking-[0.14em] text-[#f3efe6]"
            >
              メニュー
            </button>
            <button
              type="button"
              onClick={() => setOpenModal('settings')}
              className="mc-btn h-12 w-full cursor-pointer text-base font-bold tracking-[0.14em] text-[#f3efe6]"
            >
              設定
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

      {/* 各種モーダル */}
      {openModal === 'load' && (
        <SaveLoadModal
          mode="load"
          onClose={() => setOpenModal(null)}
          onImportSave={onImportSave}
        />
      )}

      {openModal === 'changelog' && (
        <ChangelogModal onClose={() => setOpenModal(null)} />
      )}

      {openModal === 'help' && (
        <HelpModal onClose={() => setOpenModal(null)} />
      )}

      {openModal === 'menu' && (
        <div
          className="ui-panel pointer-events-auto fixed inset-0 z-50 flex items-center justify-center bg-black/58 px-4"
          onClick={() => setOpenModal(null)}
        >
          <div
            className="ui-panel w-full max-w-sm border border-[#594f40] bg-[#1c1a17]/98 text-[#f3efe6] shadow-[0_18px_42px_rgba(0,0,0,0.72)]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-[#342f26] px-4 py-2.5">
              <div className="flex items-center gap-2">
                <Menu className="h-4 w-4 text-[#d4af6a]" />
                <h2 className="text-sm font-bold tracking-wider text-[#f5e7c4]">メニュー</h2>
              </div>
              <button
                type="button"
                onClick={() => setOpenModal(null)}
                aria-label="閉じる"
                className="flex h-7 w-7 cursor-pointer items-center justify-center text-[#bdb3a1] hover:bg-[#312d26] hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="flex flex-col gap-2.5 p-4">
              <button
                type="button"
                onClick={() => setOpenModal('help')}
                className="mc-btn flex h-10 w-full cursor-pointer items-center justify-center gap-2 text-xs font-bold text-[#f3efe6]"
              >
                <HelpCircle className="h-4 w-4 text-[#d4af6a]" />
                <span>ヘルプ（tips・用語解説）</span>
              </button>
              <button
                type="button"
                onClick={() => setOpenModal('changelog')}
                className="mc-btn flex h-10 w-full cursor-pointer items-center justify-center gap-2 text-xs font-bold text-[#f3efe6]"
              >
                <History className="h-4 w-4 text-[#d4af6a]" />
                <span>更新履歴</span>
              </button>
              <div className="border border-[#353027] bg-[#24211c] p-3">
                <div className="text-xs font-bold text-[#d4af6a]">操作ガイド</div>
                <dl className="mt-2 flex flex-col gap-1.5 text-[11px]">
                  <div className="flex justify-between gap-2">
                    <dt className="text-[#a89f8e]">選択・建築指定</dt>
                    <dd className="text-right font-medium text-[#f3efe6]">左クリック / 1本指タップ</dd>
                  </div>
                  <div className="flex justify-between gap-2">
                    <dt className="text-[#a89f8e]">画面移動</dt>
                    <dd className="text-right font-medium text-[#f3efe6]">WASD・右ドラッグ / 2本指移動</dd>
                  </div>
                  <div className="flex justify-between gap-2">
                    <dt className="text-[#a89f8e]">拡大・縮小</dt>
                    <dd className="text-right font-medium text-[#f3efe6]">ホイール / 2本指ピンチ</dd>
                  </div>
                  <div className="flex justify-between gap-2">
                    <dt className="text-[#a89f8e]">視点回転</dt>
                    <dd className="text-right font-medium text-[#f3efe6]">Q・Eキー / 2本指ひねり</dd>
                  </div>
                </dl>
              </div>
              <button
                type="button"
                onClick={() => setOpenModal(null)}
                className="mc-btn mc-btn-primary h-10 w-full cursor-pointer text-xs font-bold text-[#fffaf0]"
              >
                閉じる
              </button>
            </div>
          </div>
        </div>
      )}

      {openModal === 'settings' && (
        <div
          className="ui-panel pointer-events-auto fixed inset-0 z-50 flex items-center justify-center bg-black/58 px-4"
          onClick={() => setOpenModal(null)}
        >
          <div
            className="ui-panel w-full max-w-sm border border-[#594f40] bg-[#1c1a17]/98 text-[#f3efe6] shadow-[0_18px_42px_rgba(0,0,0,0.72)]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-[#342f26] px-4 py-2.5">
              <div className="flex items-center gap-2">
                <Settings className="h-4 w-4 text-[#d4af6a]" />
                <h2 className="text-sm font-bold tracking-wider text-[#f5e7c4]">設定</h2>
              </div>
              <button
                type="button"
                onClick={() => setOpenModal(null)}
                aria-label="閉じる"
                className="flex h-7 w-7 cursor-pointer items-center justify-center text-[#bdb3a1] hover:bg-[#312d26] hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="flex flex-col gap-4 p-4">
              <div className="flex items-center justify-between gap-3 border border-[#353027] bg-[#24211c] px-3 py-2.5">
                <div>
                  <div className="text-xs font-bold text-[#f7f1e3]">効果音</div>
                  <div className="text-[11px] text-[#a79e8d]">操作音・完成音のオン／オフ</div>
                </div>
                <button
                  type="button"
                  onClick={onToggleMute}
                  className={`flex h-9 min-w-[92px] cursor-pointer items-center justify-center gap-1.5 border px-3 text-xs font-bold transition-colors ${
                    muted
                      ? 'border-[#4a4236] bg-[#1a1815] text-[#a9a08f] hover:border-[#8f7a53]'
                      : 'border-[#d4af6a] bg-[#362f1f] text-[#fffaf0]'
                  }`}
                >
                  {muted ? (
                    <>
                      <VolumeX className="h-3.5 w-3.5" />
                      <span>オフ</span>
                    </>
                  ) : (
                    <>
                      <Volume2 className="h-3.5 w-3.5" />
                      <span>オン</span>
                    </>
                  )}
                </button>
              </div>

              <div className="border border-[#353027] bg-[#24211c] p-3">
                <div className="text-xs font-bold text-[#f7f1e3]">時間の進み方</div>
                <div className="mt-0.5 text-[11px] text-[#a79e8d]">
                  等速（1×）時のゲーム内1時間あたりの実時間
                </div>
                <div className="mt-2.5 flex flex-col gap-1.5">
                  {SPEED_OPTIONS.map((opt) => {
                    const active = Math.abs(realSecondsPerGameHour - opt.seconds) < 1;
                    return (
                      <button
                        key={opt.seconds}
                        type="button"
                        onClick={() => onSetRealSecondsPerGameHour(opt.seconds)}
                        className={`flex h-9 w-full cursor-pointer items-center justify-between border px-3 text-xs font-bold transition-colors ${
                          active
                            ? 'border-[#eab308] bg-[#362f1f] text-[#fffaf0]'
                            : 'border-[#3b352c] bg-[#1c1915] text-[#cec5b4] hover:border-[#8f7a53]'
                        }`}
                      >
                        <span>{opt.label}</span>
                        {active && <span className="text-[11px] text-[#f5cb5c]">適用中</span>}
                      </button>
                    );
                  })}
                </div>
              </div>

              <button
                type="button"
                onClick={() => {
                  onResetCamera();
                  setOpenModal(null);
                }}
                className="mc-btn flex h-10 w-full cursor-pointer items-center justify-center gap-2 text-xs font-bold text-[#f3efe6]"
              >
                <Compass className="h-4 w-4 text-[#d4af6a]" />
                <span>視点を初期位置に戻す</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

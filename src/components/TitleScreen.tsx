import React, { useEffect, useRef, useState } from 'react';
import { Compass, HelpCircle, History, Menu, Settings, X } from 'lucide-react';
import { gameAudio } from '../game/audio';
import { CHEAT_SECRET_SEED } from '../game/cheatConfig';
import { GAME_CONFIG } from '../game/config';
import type { SavedGameData } from '../game/saveDb';
import { ChangelogModal } from './ChangelogModal';
import { HelpModal } from './HelpModal';
import { SaveLoadModal } from './SaveLoadModal';
import { AudioSettingsSection, SoundStudioModal } from './SoundStudioModal';

interface TitleScreenProps {
  muted: boolean;
  realSecondsPerGameHour: number;
  showPerfOverlay?: boolean;
  onSetShowPerfOverlay?: (val: boolean) => void;
  autosaveIntervalHours?: number;
  onSetAutosaveIntervalHours?: (hours: number) => void;
  cheatActive?: boolean;
  onEnableCheat?: () => void;
  onDisableCheat?: () => void;
  onResetAllCheats?: () => void;
  onStartRandom: () => void;
  onStartWithSeed: (seed: string) => void;
  onImportSave: (data: SavedGameData) => void;
  onToggleMute: () => void;
  onSetRealSecondsPerGameHour: (seconds: number) => void;
  onResetCamera: () => void;
}

const CHANGELOG_SEEN_KEY = 'tatakai_seen_changelog_version';

const SPEED_OPTIONS = [
  { seconds: 15, label: '速い（15秒 / 時）' },
  { seconds: 30, label: '標準（30秒 / 時）' },
  { seconds: 60, label: 'ゆっくり（60秒 / 時）' },
];

const AUTOSAVE_OPTIONS: Array<{ hours: number; label: string }> = [
  { hours: 12, label: '12時間ごと' },
  { hours: 24, label: '1日ごと（初期設定）' },
  { hours: 48, label: '2日ごと' },
  { hours: 72, label: '3日ごと' },
];

export const TitleScreen: React.FC<TitleScreenProps> = ({
  muted,
  realSecondsPerGameHour,
  showPerfOverlay = false,
  onSetShowPerfOverlay,
  autosaveIntervalHours = 24,
  onSetAutosaveIntervalHours,
  cheatActive = false,
  onEnableCheat,
  onDisableCheat,
  onResetAllCheats,
  onStartRandom,
  onStartWithSeed,
  onImportSave,
  onToggleMute,
  onSetRealSecondsPerGameHour,
  onResetCamera,
}) => {
  const [mode, setMode] = useState<'main' | 'seed'>('main');
  const [seedInput, setSeedInput] = useState('');
  const [openModal, setOpenModal] = useState<
    'load' | 'menu' | 'settings' | 'help' | 'changelog' | 'soundStudio' | null
  >(null);
  const [hasUnreadChangelog, setHasUnreadChangelog] = useState<boolean>(() => {
    try {
      return window.localStorage.getItem(CHANGELOG_SEEN_KEY) !== GAME_CONFIG.version;
    } catch {
      return true;
    }
  });

  const openChangelog = () => {
    setOpenModal('changelog');
    setHasUnreadChangelog(false);
    try {
      window.localStorage.setItem(CHANGELOG_SEEN_KEY, GAME_CONFIG.version);
    } catch {
      // 保存できない環境ではメモリ上の既読状態のみ更新
    }
  };

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [hasInteracted, setHasInteracted] = useState(false);

  // タイトルBGM音量（BGM設定＋角笛ダッキング＋ミュート）を同期
  useEffect(() => {
    const syncVolume = () => {
      const audio = audioRef.current;
      if (!audio) return;
      audio.volume = gameAudio.getEffectiveBgmVolume();
    };
    syncVolume();
    return gameAudio.subscribe(syncVolume);
  }, []);

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;
    audio.muted = muted;
    audio.volume = gameAudio.getEffectiveBgmVolume();
    if (muted) {
      audio.pause();
    } else if (hasInteracted) {
      audio.play().catch(() => {});
    }
  }, [muted, hasInteracted]);

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;

    const handleInteraction = () => {
      gameAudio.unlock();
      if (!hasInteracted) {
        setHasInteracted(true);
      }
      if (!muted && audio.paused) {
        audio.volume = gameAudio.getEffectiveBgmVolume();
        audio.play().catch(() => {});
      }
    };

    window.addEventListener('pointerdown', handleInteraction, { once: true });
    window.addEventListener('keydown', handleInteraction, { once: true });

    return () => {
      window.removeEventListener('pointerdown', handleInteraction);
      window.removeEventListener('keydown', handleInteraction);
      audio.pause();
    };
  }, [hasInteracted, muted]);

  useEffect(() => {
    if (!openModal && mode === 'main') return;
    if (openModal === 'load' || openModal === 'help' || openModal === 'changelog' || openModal === 'soundStudio') {
      return;
    }
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (openModal) {
          gameAudio.play('ui_cancel', 'TitleScreen(Escape)');
          setOpenModal(null);
        } else if (mode === 'seed') {
          gameAudio.play('ui_cancel', 'TitleScreen(Escape)');
          setMode('main');
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [openModal, mode]);

  const isCheatSeed = seedInput.trim() === CHEAT_SECRET_SEED;

  const handleSeedSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = seedInput.trim();
    if (!trimmed) {
      gameAudio.play('ui_invalid', 'TitleScreen.handleSeedSubmit(空欄)');
      return;
    }
    if (trimmed === CHEAT_SECRET_SEED) {
      onEnableCheat?.();
      setSeedInput('');
      setMode('main');
      gameAudio.play('ui_confirm', 'TitleScreen(製作者チート有効化)');
      return;
    }
    onStartWithSeed(trimmed);
  };

  return (
    <div
      className="pointer-events-none fixed inset-0 z-20 flex flex-col items-center justify-center px-4"
      onPointerDown={() => {
        gameAudio.unlock();
        if (!hasInteracted) setHasInteracted(true);
      }}
      onKeyDown={() => {
        gameAudio.unlock();
        if (!hasInteracted) setHasInteracted(true);
      }}
    >
      <audio
        ref={audioRef}
        src="/assets/aistudio/bgm_title_536e5292.mp3"
        loop
        preload="auto"
      />
      {/* 薄いグラデーションスクリムで文字の視認性を確保（背景の3D世界はそのまま見える） */}
      <div
        className="pointer-events-none absolute inset-0"
        style={{
          background:
            'radial-gradient(circle at 50% 44%, rgba(20, 22, 26, 0.22) 0%, rgba(16, 18, 22, 0.52) 100%)',
        }}
      />

      {/* 左上：チート使用中表示（製作者チート有効時） */}
      {cheatActive && (
        <div className="pointer-events-none fixed top-3 left-3 z-30 select-none rounded border border-emerald-400/70 bg-emerald-950/90 px-2.5 py-1 text-xs font-bold tracking-wider text-emerald-200 shadow-lg">
          チート使用中
        </div>
      )}

      {/* 右上：更新履歴アイコンのみ配置（メニュー・設定アイコンはタイトル右上には置かない） */}
      <div className="ui-panel pointer-events-auto fixed top-3 right-3 z-30">
        <button
          type="button"
          onClick={() => {
            gameAudio.unlock();
            gameAudio.play('ui_confirm', 'TitleScreen(更新履歴)');
            openChangelog();
          }}
          title={hasUnreadChangelog ? '更新履歴（新しい更新あり）' : '更新履歴'}
          aria-label={hasUnreadChangelog ? '更新履歴（新しい更新あり）' : '更新履歴'}
          className="relative flex h-9 w-9 cursor-pointer items-center justify-center border border-[#4a4134] bg-[#26231e]/95 text-[#f5cb5c] shadow-md transition-colors hover:border-[#d4af6a] hover:bg-[#362f1f] hover:text-[#fffaf0]"
        >
          <History className="h-4.5 w-4.5" />
          {hasUnreadChangelog && (
            <span
              aria-hidden="true"
              className="pointer-events-none absolute -top-1 -right-1 h-2.5 w-2.5 rounded-full bg-[#22c55e] ring-2 ring-[#1c1a17]"
            />
          )}
        </button>
      </div>

      <div className="ui-panel pointer-events-auto relative z-10 flex w-full max-w-sm flex-col items-center">
        {/* 題字（中央上のicon.pngは仕様書11により削除） */}
        <div className="mb-6 flex flex-col items-center text-center">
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
              onClick={() => {
                gameAudio.unlock();
                gameAudio.play('ui_confirm', 'TitleScreen(ロード)');
                setOpenModal('load');
              }}
              className="mc-btn h-12 w-full cursor-pointer text-base font-bold tracking-[0.14em] text-[#f3efe6]"
            >
              ロード
            </button>
            <button
              type="button"
              onClick={() => {
                gameAudio.unlock();
                gameAudio.play('ui_confirm', 'TitleScreen(シード値)');
                setMode('seed');
              }}
              className="mc-btn h-12 w-full cursor-pointer text-base font-bold tracking-[0.14em] text-[#f3efe6]"
            >
              シード値
            </button>
            <button
              type="button"
              onClick={() => {
                gameAudio.unlock();
                gameAudio.play('ui_confirm', 'TitleScreen(メニュー)');
                setOpenModal('menu');
              }}
              className="mc-btn h-12 w-full cursor-pointer text-base font-bold tracking-[0.14em] text-[#f3efe6]"
            >
              メニュー
            </button>
            <button
              type="button"
              onClick={() => {
                gameAudio.unlock();
                gameAudio.play('ui_confirm', 'TitleScreen(設定)');
                setOpenModal('settings');
              }}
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
              className={`h-12 w-full cursor-pointer text-base font-bold tracking-[0.12em] disabled:cursor-not-allowed disabled:opacity-45 ${
                isCheatSeed
                  ? 'border-2 border-emerald-300 bg-emerald-600 text-white shadow-[0_4px_14px_rgba(16,185,129,0.45)] hover:bg-emerald-500'
                  : 'mc-btn mc-btn-primary text-[#fffaf0]'
              }`}
            >
              {isCheatSeed ? '製作者チート' : 'この値で作成'}
            </button>
            <button
              type="button"
              onClick={() => {
                gameAudio.play('ui_cancel', 'TitleScreen(シード値戻る)');
                setMode('main');
              }}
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
          onClose={() => {
            gameAudio.play('ui_cancel', 'TitleScreen(ロード閉じる)');
            setOpenModal(null);
          }}
          onImportSave={onImportSave}
        />
      )}

      {openModal === 'changelog' && (
        <ChangelogModal
          onClose={() => {
            gameAudio.play('ui_cancel', 'TitleScreen(更新履歴閉じる)');
            setOpenModal(null);
          }}
        />
      )}

      {openModal === 'help' && (
        <HelpModal
          onClose={() => {
            gameAudio.play('ui_cancel', 'TitleScreen(ヘルプ閉じる)');
            setOpenModal(null);
          }}
        />
      )}

      {openModal === 'soundStudio' && (
        <SoundStudioModal onClose={() => setOpenModal('settings')} />
      )}

      {openModal === 'menu' && (
        <div
          className="ui-panel pointer-events-auto fixed inset-0 z-50 flex items-center justify-center bg-black/58 px-4"
          onClick={() => {
            gameAudio.play('ui_cancel', 'TitleScreen(メニュー閉じる)');
            setOpenModal(null);
          }}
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
                onClick={() => {
                  gameAudio.play('ui_cancel', 'TitleScreen(メニュー閉じる)');
                  setOpenModal(null);
                }}
                aria-label="閉じる"
                className="flex h-7 w-7 cursor-pointer items-center justify-center text-[#bdb3a1] hover:bg-[#312d26] hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="flex flex-col gap-2.5 p-4">
              <button
                type="button"
                onClick={() => {
                  gameAudio.play('ui_confirm', 'TitleScreen(ヘルプ)');
                  setOpenModal('help');
                }}
                className="mc-btn flex h-10 w-full cursor-pointer items-center justify-center gap-2 text-xs font-bold text-[#f3efe6]"
              >
                <HelpCircle className="h-4 w-4 text-[#d4af6a]" />
                <span>ヘルプ（tips・用語解説）</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  gameAudio.play('ui_confirm', 'TitleScreen(更新履歴)');
                  openChangelog();
                }}
                className="mc-btn relative flex h-10 w-full cursor-pointer items-center justify-center gap-2 text-xs font-bold text-[#f3efe6]"
              >
                <History className="h-4 w-4 text-[#d4af6a]" />
                <span>更新履歴</span>
                {hasUnreadChangelog && (
                  <span
                    aria-label="新しい更新あり"
                    className="h-2.5 w-2.5 rounded-full bg-[#22c55e] ring-2 ring-[#1c1a17]"
                  />
                )}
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
                onClick={() => {
                  gameAudio.play('ui_cancel', 'TitleScreen(メニュー閉じる)');
                  setOpenModal(null);
                }}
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
          onClick={() => {
            gameAudio.play('ui_cancel', 'TitleScreen(設定閉じる)');
            setOpenModal(null);
          }}
        >
          <div
            className="ui-panel max-h-[90vh] w-full max-w-sm overflow-y-auto border border-[#594f40] bg-[#1c1a17]/98 text-[#f3efe6] shadow-[0_18px_42px_rgba(0,0,0,0.72)]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-[#342f26] px-4 py-2.5">
              <div className="flex items-center gap-2">
                <Settings className="h-4 w-4 text-[#d4af6a]" />
                <h2 className="text-sm font-bold tracking-wider text-[#f5e7c4]">設定</h2>
              </div>
              <button
                type="button"
                onClick={() => {
                  gameAudio.play('ui_cancel', 'TitleScreen(設定閉じる)');
                  setOpenModal(null);
                }}
                aria-label="閉じる"
                className="flex h-7 w-7 cursor-pointer items-center justify-center text-[#bdb3a1] hover:bg-[#312d26] hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="flex flex-col gap-4 p-4">
              <AudioSettingsSection
                muted={muted}
                onToggleMute={onToggleMute}
                onOpenStudio={() => setOpenModal('soundStudio')}
              />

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

              {onSetAutosaveIntervalHours && (
                <div className="border border-[#353027] bg-[#24211c] p-3">
                  <div className="text-xs font-bold text-[#f7f1e3]">オートセーブ間隔</div>
                  <div className="mt-0.5 text-[11px] text-[#a79e8d]">
                    ゲーム内時間で自動保存する間隔（手動スロットとは別の専用枠）
                  </div>
                  <div className="mt-2.5 grid grid-cols-2 gap-1.5">
                    {AUTOSAVE_OPTIONS.map((opt) => {
                      const active = autosaveIntervalHours === opt.hours;
                      return (
                        <button
                          key={opt.hours}
                          type="button"
                          onClick={() => {
                            gameAudio.play('ui_confirm', `TitleScreen(オートセーブ:${opt.hours}h)`);
                            onSetAutosaveIntervalHours(opt.hours);
                          }}
                          className={`flex h-9 w-full cursor-pointer items-center justify-center border px-2 text-xs font-bold transition-colors ${
                            active
                              ? 'border-[#eab308] bg-[#362f1f] text-[#fffaf0]'
                              : 'border-[#3b352c] bg-[#1c1915] text-[#cec5b4] hover:border-[#8f7a53]'
                          }`}
                        >
                          {opt.label}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {cheatActive && (
                <div className="border border-emerald-600/45 bg-emerald-950/35 p-3">
                  <div className="text-xs font-bold text-emerald-200">製作者チート設定</div>
                  <div className="mt-0.5 text-[11px] text-emerald-300/75">
                    停止すると表示・メニュー項目を隠します（変更済みの値は維持）
                  </div>
                  <div className="mt-2.5 flex flex-wrap gap-2">
                    {onDisableCheat && (
                      <button
                        type="button"
                        onClick={() => {
                          gameAudio.play('ui_cancel', 'TitleScreen(チート仕様を停止)');
                          onDisableCheat();
                        }}
                        className="h-9 flex-1 cursor-pointer border border-emerald-500/60 bg-[#182921] px-2 text-xs font-bold text-emerald-100 hover:bg-emerald-900/60"
                      >
                        チート仕様を停止
                      </button>
                    )}
                    {onResetAllCheats && (
                      <button
                        type="button"
                        onClick={() => {
                          gameAudio.play('ui_cancel', 'TitleScreen(チート初期値戻し)');
                          onResetAllCheats();
                        }}
                        className="h-9 flex-1 cursor-pointer border border-amber-500/60 bg-[#2b2316] px-2 text-xs font-bold text-amber-100 hover:bg-amber-900/60"
                      >
                        すべて初期値に戻す
                      </button>
                    )}
                  </div>
                </div>
              )}

              {onSetShowPerfOverlay && (
                <div className="border border-[#353027] bg-[#24211c] p-3">
                  <div className="text-xs font-bold text-[#f7f1e3]">パフォーマンス表示</div>
                  <div className="mt-0.5 text-[11px] text-[#a79e8d]">
                    画面上にFPS・描画回数・処理時間を常時表示するか設定します
                  </div>
                  <div className="mt-2.5 flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        gameAudio.play('ui_confirm', 'TitleScreen(パフォーマンス表示:on)');
                        onSetShowPerfOverlay(true);
                      }}
                      className={`flex h-9 flex-1 cursor-pointer items-center justify-center border text-xs font-bold transition-colors ${
                        showPerfOverlay
                          ? 'border-[#eab308] bg-[#362f1f] text-[#fffaf0]'
                          : 'border-[#3b352c] bg-[#1c1915] text-[#cec5b4] hover:border-[#8f7a53]'
                      }`}
                    >
                      表示する
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        gameAudio.play('ui_confirm', 'TitleScreen(パフォーマンス表示:off)');
                        onSetShowPerfOverlay(false);
                      }}
                      className={`flex h-9 flex-1 cursor-pointer items-center justify-center border text-xs font-bold transition-colors ${
                        !showPerfOverlay
                          ? 'border-[#eab308] bg-[#362f1f] text-[#fffaf0]'
                          : 'border-[#3b352c] bg-[#1c1915] text-[#cec5b4] hover:border-[#8f7a53]'
                      }`}
                    >
                      非表示
                    </button>
                  </div>
                </div>
              )}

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

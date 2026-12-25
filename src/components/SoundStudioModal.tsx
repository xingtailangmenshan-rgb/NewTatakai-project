import React, { useEffect, useRef, useState } from 'react';
import {
  Activity,
  AlertCircle,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Headphones,
  ListMusic,
  Music,
  Play,
  Sliders,
  Square,
  Trash2,
  Volume2,
  VolumeX,
  Wind,
  X,
} from 'lucide-react';
import {
  BGM_PLAYLIST,
  SOUND_CATALOG,
  gameAudio,
  type AmbientId,
  type AudioDebugSnapshot,
  type SoundCatalogEntry,
} from '../game/audio';

function useAudioSnapshot(): AudioDebugSnapshot {
  const [snapshot, setSnapshot] = useState<AudioDebugSnapshot>(() => gameAudio.getDebugSnapshot());

  useEffect(() => {
    setSnapshot(gameAudio.getDebugSnapshot());
    return gameAudio.subscribe(() => {
      setSnapshot(gameAudio.getDebugSnapshot());
    });
  }, []);

  return snapshot;
}

interface AudioSettingsSectionProps {
  muted: boolean;
  onToggleMute: () => void;
  onOpenStudio: () => void;
}

export const AudioSettingsSection: React.FC<AudioSettingsSectionProps> = ({
  muted,
  onToggleMute,
  onOpenStudio,
}) => {
  const snap = useAudioSnapshot();

  return (
    <div className="flex flex-col gap-3 border border-[#353027] bg-[#24211c] p-3">
      <div className="flex items-center justify-between gap-3">
        <div>
          <div className="text-xs font-bold text-[#f7f1e3]">サウンド設定</div>
          <div className="text-[11px] text-[#a79e8d]">効果音・環境音・BGMを個別に調整</div>
        </div>
        <button
          type="button"
          onClick={() => {
            gameAudio.unlock();
            onToggleMute();
          }}
          className={`flex h-9 min-w-[92px] cursor-pointer items-center justify-center gap-1.5 border px-3 text-xs font-bold transition-colors ${
            muted
              ? 'border-[#4a4236] bg-[#1a1815] text-[#a9a08f] hover:border-[#8f7a53]'
              : 'border-[#d4af6a] bg-[#362f1f] text-[#fffaf0]'
          }`}
        >
          {muted ? (
            <>
              <VolumeX className="h-3.5 w-3.5" />
              <span>消音中</span>
            </>
          ) : (
            <>
              <Volume2 className="h-3.5 w-3.5" />
              <span>音声オン</span>
            </>
          )}
        </button>
      </div>

      {/* 音量スライダー 3種（効果音 / 環境音 / BGM） */}
      <div className="flex flex-col gap-2.5 border-t border-[#342f26] pt-2.5">
        <label className="flex flex-col gap-1 text-[11px]">
          <div className="flex items-center justify-between font-bold text-[#e5dcc9]">
            <span>効果音</span>
            <span className="tabular-nums text-[#f5cb5c]">{Math.round(snap.sfxVolume * 100)}%</span>
          </div>
          <input
            type="range"
            min={0}
            max={100}
            value={Math.round(snap.sfxVolume * 100)}
            onChange={(e) => {
              gameAudio.unlock();
              gameAudio.setSfxVolume(Number(e.target.value) / 100);
            }}
            className="h-2 w-full cursor-pointer accent-[#d4af6a]"
          />
        </label>

        <label className="flex flex-col gap-1 text-[11px]">
          <div className="flex items-center justify-between font-bold text-[#e5dcc9]">
            <span>環境音（風・小鳥・川・波）</span>
            <span className="tabular-nums text-[#7fd17c]">{Math.round(snap.ambientVolume * 100)}%</span>
          </div>
          <input
            type="range"
            min={0}
            max={100}
            value={Math.round(snap.ambientVolume * 100)}
            onChange={(e) => {
              gameAudio.unlock();
              gameAudio.setAmbientVolume(Number(e.target.value) / 100);
            }}
            className="h-2 w-full cursor-pointer accent-[#7fd17c]"
          />
        </label>

        <label className="flex flex-col gap-1 text-[11px]">
          <div className="flex items-center justify-between font-bold text-[#e5dcc9]">
            <span className="flex items-center gap-1.5">
              <span>BGM</span>
              {snap.bgmDuckFactor < 0.95 && (
                <span className="border border-[#9e3a32] bg-[#451412] px-1 py-0.2 text-[9px] text-[#fca5a5]">
                  角笛優先で減衰中
                </span>
              )}
            </span>
            <span className="tabular-nums text-[#9fc5e8]">{Math.round(snap.bgmVolume * 100)}%</span>
          </div>
          <input
            type="range"
            min={0}
            max={100}
            value={Math.round(snap.bgmVolume * 100)}
            onChange={(e) => {
              gameAudio.unlock();
              gameAudio.setBgmVolume(Number(e.target.value) / 100);
            }}
            className="h-2 w-full cursor-pointer accent-[#9fc5e8]"
          />
        </label>
      </div>

      <button
        type="button"
        onClick={() => {
          gameAudio.unlock();
          gameAudio.play('ui_confirm', 'SoundSettings(試聴画面を開く)');
          onOpenStudio();
        }}
        className="mc-btn flex h-9 w-full cursor-pointer items-center justify-center gap-2 text-xs font-bold text-[#f5e7c4]"
      >
        <Headphones className="h-4 w-4 text-[#d4af6a]" />
        <span>試聴画面・サウンド一覧・履歴</span>
      </button>
    </div>
  );
};

interface SoundStudioModalProps {
  onClose: () => void;
}

type StudioTab = 'bgm' | 'catalog' | 'ambient' | 'history';

const AMBIENT_ITEMS: Array<{ id: AmbientId; name: string; key: 'wind' | 'birds' | 'river' | 'waves'; desc: string }> = [
  {
    id: 'amb_wind',
    name: '風',
    key: 'wind',
    desc: '視点の高さだけで音量が決まり、上空ほど大きく・限界まで拡大すると完全に無音（0）になります',
  },
  {
    id: 'amb_birds',
    name: '小鳥',
    key: 'birds',
    desc: '森の近くで鳴り、画面中央に近いほど大きく・拡大するほどはっきり聞こえます',
  },
  {
    id: 'amb_river',
    name: '川のせせらぎ',
    key: 'river',
    desc: '川の近くで鳴り、画面中央に近いほど大きく・拡大するほどはっきり聞こえます',
  },
  {
    id: 'amb_waves',
    name: '波',
    key: 'waves',
    desc: '海などの広い水辺で鳴り、遠い時や大きく縮小した時は自動で消えます',
  },
];

export const SoundStudioModal: React.FC<SoundStudioModalProps> = ({ onClose }) => {
  const snap = useAudioSnapshot();
  const [tab, setTab] = useState<StudioTab>('bgm');
  const [categoryFilter, setCategoryFilter] = useState<string>('すべて');
  const [openCatGroups, setOpenCatGroups] = useState<Record<string, boolean>>({
    操作: true,
    開発: false,
    経済: false,
    軍事: false,
    節目: false,
    環境音: false,
    その他: false,
  });

  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        gameAudio.stopBgmPreview();
        gameAudio.play('ui_cancel', 'SoundStudioModal(Escape)');
        onCloseRef.current();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
    };
  }, []);

  // モーダルが本当に閉じた時（アンマウント時）だけ試聴を止めて元のBGMへ戻す
  useEffect(() => {
    return () => {
      gameAudio.stopBgmPreview();
    };
  }, []);

  const categories = ['すべて', '操作', '開発', '経済', '軍事', '節目', '環境音', 'その他'];
  const groupedCategories =
    categoryFilter === 'すべて'
      ? categories.slice(1)
      : [categoryFilter];

  const handleClose = () => {
    gameAudio.stopBgmPreview();
    gameAudio.play('ui_cancel', 'SoundStudioModal(閉じる)');
    onClose();
  };

  const stopMapEvent = (e: React.SyntheticEvent) => {
    e.stopPropagation();
  };

  const toggleCatGroup = (cat: string) => {
    setOpenCatGroups((prev) => ({ ...prev, [cat]: !prev[cat] }));
  };

  const peaceTracks = BGM_PLAYLIST.filter((t) => t.kind === 'peace');
  const enabledPeaceCount = peaceTracks.filter((t) => snap.bgmEnabledMap[t.id] !== false).length;

  return (
    <div
      className="ui-panel pointer-events-auto fixed inset-0 z-[60] flex items-center justify-center bg-black/72 p-2 sm:p-4"
      data-ui-block="true"
      role="dialog"
      aria-modal="true"
      aria-label="効果音・環境音・BGM 試聴画面"
      onPointerDown={stopMapEvent}
      onTouchStart={stopMapEvent}
      onTouchMove={stopMapEvent}
      onWheel={stopMapEvent}
      onClick={handleClose}
    >
      <div
        className="ui-panel flex max-h-[88dvh] w-full max-w-5xl flex-col overflow-hidden rounded-xl border border-[#6a5d47] bg-[#1a1815]/98 text-[#f3efe6] shadow-[0_22px_56px_rgba(0,0,0,0.82)]"
        data-ui-block="true"
        onClick={stopMapEvent}
        onPointerDown={stopMapEvent}
        onTouchStart={stopMapEvent}
        onWheel={stopMapEvent}
      >
        {/* ヘッダー（右上の閉じるボタン位置固定） */}
        <div className="flex shrink-0 items-center justify-between gap-2 border-b border-[#3a342a] bg-[#24201b] px-4 py-3">
          <div className="flex flex-wrap items-center gap-2">
            <Sliders className="h-4 w-4 text-[#d4af6a]" />
            <h2 className="text-sm sm:text-base font-bold tracking-wider text-[#f5e7c4]">
              効果音・環境音・BGM 試聴画面
            </h2>
            <span className="border border-[#3d362b] bg-[#1a1815] px-2 py-0.5 text-[10px] text-[#b9b09f]">
              Web Audio / MP3
            </span>
          </div>
          <button
            type="button"
            onClick={handleClose}
            aria-label="閉じる"
            className="flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded border border-[#4a4134] bg-[#26221c] text-[#dfd7c8] transition-colors hover:border-[#C9A227] hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* 上部クイック音量＆ステータス */}
        <div className="grid grid-cols-1 gap-2 border-b border-[#342f26] bg-[#211e19] px-4 py-2.5 sm:grid-cols-4">
          <label className="flex flex-col gap-1 text-[11px]">
            <div className="flex justify-between font-bold">
              <span>効果音</span>
              <span className="tabular-nums text-[#f5cb5c]">{Math.round(snap.sfxVolume * 100)}%</span>
            </div>
            <input
              type="range"
              min={0}
              max={100}
              value={Math.round(snap.sfxVolume * 100)}
              onChange={(e) => {
                gameAudio.unlock();
                gameAudio.setSfxVolume(Number(e.target.value) / 100);
              }}
              className="h-2 w-full cursor-pointer accent-[#d4af6a]"
            />
          </label>

          <label className="flex flex-col gap-1 text-[11px]">
            <div className="flex justify-between font-bold">
              <span>環境音</span>
              <span className="tabular-nums text-[#7fd17c]">{Math.round(snap.ambientVolume * 100)}%</span>
            </div>
            <input
              type="range"
              min={0}
              max={100}
              value={Math.round(snap.ambientVolume * 100)}
              onChange={(e) => {
                gameAudio.unlock();
                gameAudio.setAmbientVolume(Number(e.target.value) / 100);
              }}
              className="h-2 w-full cursor-pointer accent-[#7fd17c]"
            />
          </label>

          <label className="flex flex-col gap-1 text-[11px]">
            <div className="flex justify-between font-bold">
              <span>BGM</span>
              <span className="tabular-nums text-[#9fc5e8]">
                {Math.round(snap.bgmVolume * 100)}%
                {snap.bgmDuckFactor < 0.95 ? ` → ${Math.round(snap.effectiveBgmVolume * 100)}%` : ''}
              </span>
            </div>
            <input
              type="range"
              min={0}
              max={100}
              value={Math.round(snap.bgmVolume * 100)}
              onChange={(e) => {
                gameAudio.unlock();
                gameAudio.setBgmVolume(Number(e.target.value) / 100);
              }}
              className="h-2 w-full cursor-pointer accent-[#9fc5e8]"
            />
          </label>

          <div className="flex items-center justify-between gap-2 sm:justify-end">
            <span className="text-[10px] text-[#a79e8d]">
              状態:{' '}
              <strong className={snap.contextState === 'running' ? 'text-[#7fd17c]' : 'text-[#f5cb5c]'}>
                {snap.contextState === 'running'
                  ? '稼働中'
                  : snap.contextState === 'suspended'
                    ? '待機中'
                    : '未起動'}
              </strong>
            </span>
            <button
              type="button"
              onClick={() => {
                gameAudio.unlock();
                gameAudio.setMuted(!snap.muted);
              }}
              className={`flex h-8 cursor-pointer items-center gap-1 border px-2.5 text-[11px] font-bold ${
                snap.muted
                  ? 'border-[#594f40] bg-[#181613] text-[#a9a08f]'
                  : 'border-[#d4af6a] bg-[#362f1f] text-[#fffaf0]'
              }`}
            >
              {snap.muted ? <VolumeX className="h-3.5 w-3.5" /> : <Volume2 className="h-3.5 w-3.5" />}
              <span>{snap.muted ? '消音' : '有効'}</span>
            </button>
          </div>
        </div>

        {/* タブ切替 */}
        <div className="flex shrink-0 overflow-x-auto border-b border-[#342f26] bg-[#181613] px-3 pt-2">
          <button
            type="button"
            onClick={() => {
              gameAudio.play('ui_confirm', 'SoundStudioModal(BGMタブ)');
              setTab('bgm');
            }}
            className={`flex shrink-0 cursor-pointer items-center gap-1.5 border-b-2 px-3 py-2 text-xs font-bold transition-colors ${
              tab === 'bgm'
                ? 'border-[#9fc5e8] text-[#bfe0ff]'
                : 'border-transparent text-[#a89f8e] hover:text-white'
            }`}
          >
            <Music className="h-3.5 w-3.5" />
            <span>BGM試聴・設定 ({BGM_PLAYLIST.length}曲)</span>
          </button>

          <button
            type="button"
            onClick={() => {
              gameAudio.play('ui_confirm', 'SoundStudioModal(一覧タブ)');
              setTab('catalog');
            }}
            className={`flex shrink-0 cursor-pointer items-center gap-1.5 border-b-2 px-3 py-2 text-xs font-bold transition-colors ${
              tab === 'catalog'
                ? 'border-[#d4af6a] text-[#f5cb5c]'
                : 'border-transparent text-[#a89f8e] hover:text-white'
            }`}
          >
            <ListMusic className="h-3.5 w-3.5" />
            <span>効果音一覧 ({SOUND_CATALOG.length})</span>
          </button>

          <button
            type="button"
            onClick={() => {
              gameAudio.play('ui_confirm', 'SoundStudioModal(環境音タブ)');
              setTab('ambient');
            }}
            className={`flex shrink-0 cursor-pointer items-center gap-1.5 border-b-2 px-3 py-2 text-xs font-bold transition-colors ${
              tab === 'ambient'
                ? 'border-[#7fd17c] text-[#8be388]'
                : 'border-transparent text-[#a89f8e] hover:text-white'
            }`}
          >
            <Wind className="h-3.5 w-3.5" />
            <span>環境音モニター</span>
          </button>

          <button
            type="button"
            onClick={() => {
              gameAudio.play('ui_confirm', 'SoundStudioModal(履歴タブ)');
              setTab('history');
            }}
            className={`flex shrink-0 cursor-pointer items-center gap-1.5 border-b-2 px-3 py-2 text-xs font-bold transition-colors ${
              tab === 'history'
                ? 'border-[#9fc5e8] text-[#9fc5e8]'
                : 'border-transparent text-[#a89f8e] hover:text-white'
            }`}
          >
            <Activity className="h-3.5 w-3.5" />
            <span>
              再生履歴・未再生 ({snap.playbackHistory.length}/{snap.missedHistory.length})
            </span>
          </button>
        </div>

        {/* コンテンツ領域 */}
        <div className="game-scroll flex-1 min-h-0 overflow-y-auto overscroll-contain touch-pan-y p-3 sm:p-4">
          {tab === 'bgm' && (
            <div className="flex flex-col gap-3">
              <div className="rounded-lg border border-[#3a4a5a] bg-[#19212a] p-3 text-xs leading-relaxed text-[#cfe2f5]">
                全5曲（タイトル・平穏3曲・戦争）を試聴できます。「試聴」を押すと再生中のBGMを一時停止して試聴し、もう一度押すかこの画面を閉じると元のBGMを続きから再開します。
                平穏BGMはオンの楽曲を<strong>同じ曲が連続しないランダム順</strong>で再生します。
              </div>

              <div className="flex flex-col gap-2.5">
                {BGM_PLAYLIST.map((track, idx) => {
                  const isPeace = track.kind === 'peace';
                  const isEnabled = !isPeace || snap.bgmEnabledMap[track.id] !== false;
                  const isPreviewing = snap.bgmPreviewTrackId === track.id;
                  const isNowPlaying = !snap.bgmPreviewTrackId && snap.bgmCurrentTrackId === track.id && snap.bgmMode !== 'none';
                  const kindLabel = track.kind === 'title' ? 'タイトル' : track.kind === 'war' ? '戦争' : '平穏';
                  const kindBadgeClass =
                    track.kind === 'title'
                      ? 'border-amber-500/60 bg-amber-950/60 text-amber-200'
                      : track.kind === 'war'
                        ? 'border-rose-500/60 bg-rose-950/60 text-rose-200'
                        : 'border-emerald-500/60 bg-emerald-950/60 text-emerald-200';
                  return (
                    <div
                      key={track.id}
                      className={`flex flex-col gap-3 rounded-lg border p-3.5 sm:flex-row sm:items-center sm:justify-between ${
                        isEnabled
                          ? 'border-[#4a5f75] bg-[#1f242a]'
                          : 'border-[#3a342b] bg-[#1f1d19] opacity-75'
                      }`}
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="rounded border border-[#4a5f75] bg-[#14191f] px-1.5 py-0.5 text-[10px] font-bold text-[#9fc5e8] tabular-nums">
                            #{idx + 1}
                          </span>
                          <span className={`rounded border px-1.5 py-0.5 text-[10px] font-bold ${kindBadgeClass}`}>
                            {kindLabel}
                          </span>
                          <span className="text-sm font-bold text-[#f7f1e3]">{track.name}</span>
                          {isPreviewing && (
                            <span className="rounded border border-[#6ca8e0] bg-[#183047] px-1.5 py-0.5 text-[10px] font-bold text-[#bfe0ff]">
                              試聴中
                            </span>
                          )}
                          {isNowPlaying && (
                            <span className="rounded border border-emerald-500/50 bg-emerald-950/50 px-1.5 py-0.5 text-[10px] font-bold text-emerald-200">
                              再生中
                            </span>
                          )}
                        </div>
                        <p className="mt-1 text-[11px] text-[#b8c4d0]">{track.description}</p>
                      </div>

                      <div className="flex shrink-0 items-center gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            gameAudio.unlock();
                            if (isPreviewing) {
                              gameAudio.stopBgmPreview();
                            } else {
                              gameAudio.previewBgmTrack(track.id);
                            }
                          }}
                          className={`flex h-9 cursor-pointer items-center justify-center gap-1.5 rounded border px-3 text-xs font-bold transition-colors ${
                            isPreviewing
                              ? 'border-[#e06c6c] bg-[#3f1c1c] text-[#ffe1e1] hover:bg-[#522424]'
                              : 'border-[#6ca8e0] bg-[#1a334a] text-[#e6f3ff] hover:bg-[#234563]'
                          }`}
                        >
                          {isPreviewing ? (
                            <>
                              <Square className="h-3 w-3" />
                              <span>停止</span>
                            </>
                          ) : (
                            <>
                              <Play className="h-3.5 w-3.5" />
                              <span>試聴</span>
                            </>
                          )}
                        </button>

                        {isPeace && (
                          <button
                            type="button"
                            aria-pressed={isEnabled}
                            onClick={() => {
                              gameAudio.unlock();
                              gameAudio.setBgmTrackEnabled(track.id, !isEnabled);
                            }}
                            className={`flex h-9 min-w-[78px] cursor-pointer items-center justify-center rounded border px-3 text-xs font-bold transition-colors ${
                              isEnabled
                                ? 'border-[#4c9655] bg-[#1b3620] text-[#d9ffe0] hover:bg-[#24482a]'
                                : 'border-[#594f40] bg-[#26221c] text-[#a9a08f] hover:border-[#8f7a53]'
                            }`}
                          >
                            {isEnabled ? '再生 ON' : '再生 OFF'}
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>

              {enabledPeaceCount === 0 && (
                <div className="rounded border border-amber-500/50 bg-amber-950/35 px-3 py-2 text-xs text-amber-200">
                  平穏BGMがすべてオフになっています。平穏時のBGMは再生されません。
                </div>
              )}
            </div>
          )}

          {tab === 'catalog' && (
            <div className="flex flex-col gap-3">
              {/* カテゴリフィルタ */}
              <div className="flex flex-wrap items-center gap-1.5">
                {categories.map((cat) => {
                  const active = categoryFilter === cat;
                  return (
                    <button
                      key={cat}
                      type="button"
                      onClick={() => {
                        setCategoryFilter(cat);
                        if (cat !== 'すべて') {
                          setOpenCatGroups((prev) => ({ ...prev, [cat]: true }));
                        }
                      }}
                      className={`cursor-pointer rounded border px-2.5 py-1 text-[11px] font-bold transition-colors ${
                        active
                          ? 'border-[#d4af6a] bg-[#362f1f] text-[#fffaf0]'
                          : 'border-[#3a342b] bg-[#24211c] text-[#bcb3a2] hover:border-[#8f7a53]'
                      }`}
                    >
                      {cat}
                    </button>
                  );
                })}
              </div>

              {/* カテゴリ別アコーディオン一覧 */}
              <div className="flex flex-col gap-2">
                {groupedCategories.map((cat) => {
                  const items: readonly SoundCatalogEntry[] = SOUND_CATALOG.filter(
                    (entry) => entry.category === cat
                  );
                  if (items.length === 0) return null;
                  const isOpen = categoryFilter !== 'すべて' || Boolean(openCatGroups[cat]);
                  return (
                    <section
                      key={cat}
                      className="overflow-hidden rounded-lg border border-[#3d362c] bg-[#221f1a]"
                    >
                      <button
                        type="button"
                        onClick={() => toggleCatGroup(cat)}
                        aria-expanded={isOpen}
                        className="flex w-full cursor-pointer items-center justify-between px-4 py-2.5 text-left text-xs sm:text-sm font-bold text-[#f5e7c4] hover:bg-[#2a261f]"
                      >
                        <span>
                          {cat} <span className="text-[11px] font-normal text-[#a89f8e]">（{items.length}件）</span>
                        </span>
                        {isOpen ? (
                          <ChevronDown className="h-4 w-4 text-[#d4af6a]" />
                        ) : (
                          <ChevronRight className="h-4 w-4 text-[#a89f8e]" />
                        )}
                      </button>
                      {isOpen && (
                        <div className="flex flex-col gap-2 border-t border-[#342f26] bg-[#1a1815] p-3">
                          {items.map((entry) => (
                            <div
                              key={entry.id}
                              className={`flex flex-col gap-2 border p-2.5 sm:flex-row sm:items-center sm:justify-between ${
                                entry.supported
                                  ? 'border-[#3a342b] bg-[#23201b]'
                                  : 'border-[#5a3531] bg-[#261a19]'
                              }`}
                            >
                              <div className="min-w-0 flex-1">
                                <div className="flex flex-wrap items-center gap-1.5">
                                  <span className="text-xs font-bold text-[#f7f1e3]">{entry.name}</span>
                                  {entry.supported ? (
                                    <span className="inline-flex items-center gap-0.5 border border-[#3d7a46] bg-[#18301c] px-1.5 py-0.5 text-[10px] font-bold text-[#8be388]">
                                      <CheckCircle2 className="h-2.5 w-2.5" />
                                      対応済
                                    </span>
                                  ) : (
                                    <span className="inline-flex items-center gap-0.5 border border-[#9e3a32] bg-[#3d1714] px-1.5 py-0.5 text-[10px] font-bold text-[#fca5a5]">
                                      <AlertCircle className="h-2.5 w-2.5" />
                                      未対応
                                    </span>
                                  )}
                                  {entry.bypassCulling && (
                                    <span className="border border-[#8c7852] bg-[#332a18] px-1.5 py-0.5 text-[10px] text-[#f5cb5c]">
                                      画面外でも鳴らす
                                    </span>
                                  )}
                                  {entry.ducksBgm && (
                                    <span className="border border-[#4a6b8c] bg-[#172636] px-1.5 py-0.5 text-[10px] text-[#9fc5e8]">
                                      BGMを少し下げる
                                    </span>
                                  )}
                                  {!entry.isAmbient && entry.cooldownMs > 0 && (
                                    <span className="text-[10px] text-[#9e9585] tabular-nums">
                                      間隔 {entry.cooldownMs}ms / 同時 {entry.maxConcurrent}音
                                    </span>
                                  )}
                                </div>

                                <div className="mt-1 text-[11px] text-[#d6cdbc]">{entry.condition}</div>
                                <div className="mt-1 flex flex-wrap gap-1 text-[10px] text-[#a79e8d]">
                                  <span className="font-bold text-[#bfb5a3]">呼出:</span>
                                  {entry.callSites.map((cs, i) => (
                                    <span
                                      key={i}
                                      className="border border-[#332e25] bg-[#191714] px-1.5 py-0.2 font-mono text-[10px]"
                                    >
                                      {cs}
                                    </span>
                                  ))}
                                </div>
                              </div>

                              <button
                                type="button"
                                onClick={() => gameAudio.play(entry.id, '試聴画面', { isPreview: true })}
                                className={`flex h-9 shrink-0 cursor-pointer items-center justify-center gap-1.5 rounded border px-3 text-xs font-bold transition-colors ${
                                  entry.supported
                                    ? 'border-[#d4af6a] bg-[#362f1f] text-[#fffaf0] hover:bg-[#4b402a]'
                                    : 'border-[#7a443e] bg-[#331b19] text-[#fca5a5] hover:bg-[#462320]'
                                }`}
                              >
                                <Play className="h-3.5 w-3.5" />
                                <span>
                                  {entry.supported
                                    ? entry.isAmbient || entry.isBgm
                                      ? '3秒試聴'
                                      : '試聴'
                                    : '未対応確認'}
                                </span>
                              </button>
                            </div>
                          ))}
                        </div>
                      )}
                    </section>
                  );
                })}
              </div>
            </div>
          )}

          {tab === 'ambient' && (
            <div className="flex flex-col gap-3">
              <div className="border border-[#353027] bg-[#24211c] p-3 text-[11px] leading-relaxed text-[#cfc6b4]">
                環境音はBGMと操作音より小さくバランス調整され、急激な切り替えなしになめらかに変化します。
                小鳥・川のせせらぎ・波は画面中央（森・川・海）に近いほど大きく、拡大するほどはっきり聞こえ、遠い時や大きく縮小した時は消音されます。
              </div>

              {AMBIENT_ITEMS.map((item) => {
                const level = snap.ambientLevels[item.key];
                const pct = Math.round(level * 100);
                const isPreviewing = snap.ambientPreviewId === item.id;
                return (
                  <div
                    key={item.id}
                    className="flex flex-col gap-2 border border-[#3a342b] bg-[#23201b] p-3"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="text-xs font-bold text-[#f7f1e3]">{item.name}</span>
                          {isPreviewing && (
                            <span className="border border-[#4c9655] bg-[#1a381e] px-1.5 py-0.5 text-[10px] font-bold text-[#8be388]">
                              3秒試聴中
                            </span>
                          )}
                        </div>
                        <div className="mt-0.5 text-[11px] text-[#a79e8d]">{item.desc}</div>
                      </div>
                      <div className="flex items-center gap-3">
                        <span className="min-w-[44px] text-right font-mono text-sm font-bold text-[#8be388] tabular-nums">
                          {pct}%
                        </span>
                        <button
                          type="button"
                          onClick={() => gameAudio.previewAmbient(item.id)}
                          className="flex h-8 shrink-0 cursor-pointer items-center gap-1 border border-[#4c9655] bg-[#1b3620] px-2.5 text-[11px] font-bold text-[#e6ffe8] hover:bg-[#24482a]"
                        >
                          <Play className="h-3 w-3" />
                          <span>3秒試聴</span>
                        </button>
                      </div>
                    </div>

                    <div className="h-2.5 w-full overflow-hidden border border-[#363026] bg-[#13110e]">
                      <div
                        className="h-full bg-[#4f9f5a] transition-[width] duration-100"
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {tab === 'history' && (
            <div className="flex flex-col gap-3">
              <div className="flex items-center justify-between">
                <span className="text-xs text-[#bcb3a2]">
                  直近40件の再生結果と、条件発生時に鳴らせなかった理由を記録します
                </span>
                <button
                  type="button"
                  onClick={() => gameAudio.clearLogs()}
                  className="flex h-8 cursor-pointer items-center gap-1 border border-[#524a3d] bg-[#26231e] px-2.5 text-[11px] font-bold text-[#e6dfd1] hover:border-[#d4af6a]"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  <span>履歴クリア</span>
                </button>
              </div>

              <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                {/* 直近の再生履歴 */}
                <div className="flex flex-col border border-[#3a342b] bg-[#211e19]">
                  <div className="border-b border-[#342f26] px-3 py-2 text-xs font-bold text-[#8be388]">
                    直近の再生履歴（{snap.playbackHistory.length}件）
                  </div>
                  <div className="game-scroll max-h-[42vh] divide-y divide-[#2d2922] overflow-y-auto">
                    {snap.playbackHistory.length === 0 ? (
                      <div className="px-3 py-6 text-center text-[11px] text-[#8f8678]">
                        まだ再生履歴がありません
                      </div>
                    ) : (
                      snap.playbackHistory.map((log) => (
                        <div key={log.id} className="px-3 py-2 text-[11px]">
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-bold text-[#f7f1e3]">
                              [{log.category}] {log.soundName}
                            </span>
                            <span className="font-mono text-[10px] text-[#9e9585] tabular-nums">
                              {log.timeText}
                            </span>
                          </div>
                          <div className="mt-0.5 flex items-center justify-between gap-2 text-[10px] text-[#b8af9e]">
                            <span className="truncate">{log.source}</span>
                            {log.isPreview && (
                              <span className="shrink-0 border border-[#4a4134] bg-[#2c271f] px-1 text-[#f5cb5c]">
                                試聴
                              </span>
                            )}
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                </div>

                {/* 条件は起きたのに鳴らせなかった音 */}
                <div className="flex flex-col border border-[#5a3531] bg-[#241918]">
                  <div className="border-b border-[#4a2b28] px-3 py-2 text-xs font-bold text-[#fca5a5]">
                    条件は起きたのに鳴らせなかった音（{snap.missedHistory.length}件）
                  </div>
                  <div className="game-scroll max-h-[42vh] divide-y divide-[#3a2422] overflow-y-auto">
                    {snap.missedHistory.length === 0 ? (
                      <div className="px-3 py-6 text-center text-[11px] text-[#9e8582]">
                        鳴らせなかった音はまだありません
                      </div>
                    ) : (
                      snap.missedHistory.map((miss) => (
                        <div key={miss.id} className="px-3 py-2 text-[11px]">
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-bold text-[#ffe4e1]">
                              [{miss.category}] {miss.soundName}
                            </span>
                            <span className="font-mono text-[10px] text-[#c79e9a] tabular-nums">
                              {miss.timeText}
                            </span>
                          </div>
                          <div className="mt-0.5 text-[10px] font-bold text-[#f87171]">
                            理由：{miss.reason}
                          </div>
                          <div className="mt-0.5 truncate text-[10px] text-[#bda6a3]">
                            呼出：{miss.source}
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

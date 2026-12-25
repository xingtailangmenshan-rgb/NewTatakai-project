import React, { useEffect, useState } from 'react';
import {
  Bot,
  Check,
  Compass,
  Copy,
  Eye,
  FolderOpen,
  HelpCircle,
  Home,
  Menu,
  RotateCcw,
  Save,
  Settings,
  Wrench,
  X,
} from 'lucide-react';
import { gameAudio } from '../game/audio';
import type { SavedGameData } from '../game/saveDb';
import type { AiCallHistoryEntry, EnemyActionLogEntry, LastAiCallStatus } from '../game/types';
import { AiHistoryModal } from './AiHistoryModal';
import { HelpModal } from './HelpModal';
import { SaveLoadModal } from './SaveLoadModal';
import { AudioSettingsSection, SoundStudioModal } from './SoundStudioModal';

export type UtilityModalKind =
  | 'settings'
  | 'menu'
  | 'save'
  | 'load'
  | 'help'
  | 'aiHistory'
  | 'soundStudio'
  | null;

interface TopUtilityControlsProps {
  seed?: string;
  muted: boolean;
  realSecondsPerGameHour: number;
  isPlaying: boolean;
  hasCapital?: boolean;
  inspectionOverlayVisible?: boolean;
  onToggleInspectionOverlay?: () => void;
  onToggleMute: () => void;
  onSetRealSecondsPerGameHour: (seconds: number) => void;
  onResetCamera: () => void;
  onFocusCapital?: () => void;
  onReturnTitle?: () => void;
  onExportSave?: () => SavedGameData | null;
  onImportSave?: (data: SavedGameData) => void;
  aiCallHistory?: AiCallHistoryEntry[];
  enemyActionLogs?: EnemyActionLogEntry[];
  lastAiCallStatus?: LastAiCallStatus | null;
  aiCallInFlight?: boolean;
  nationColorMap?: Record<number, string>;
  onOverlayOpenChange?: (open: boolean) => void;
  showPerfOverlay?: boolean;
  onSetShowPerfOverlay?: (val: boolean) => void;
  autosaveIntervalHours?: number;
  onSetAutosaveIntervalHours?: (hours: number) => void;
  cheatActive?: boolean;
  onOpenCheatModal?: () => void;
  onDisableCheat?: () => void;
  onResetAllCheats?: () => void;
}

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

export const TopUtilityControls: React.FC<TopUtilityControlsProps> = ({
  seed = '',
  muted,
  realSecondsPerGameHour,
  isPlaying,
  hasCapital = false,
  inspectionOverlayVisible = false,
  onToggleInspectionOverlay,
  onToggleMute,
  onSetRealSecondsPerGameHour,
  onResetCamera,
  onFocusCapital,
  onReturnTitle,
  onExportSave,
  onImportSave,
  aiCallHistory = [],
  enemyActionLogs = [],
  lastAiCallStatus = null,
  aiCallInFlight = false,
  nationColorMap = {},
  onOverlayOpenChange,
  showPerfOverlay = false,
  onSetShowPerfOverlay,
  autosaveIntervalHours = 24,
  onSetAutosaveIntervalHours,
  cheatActive = false,
  onOpenCheatModal,
  onDisableCheat,
  onResetAllCheats,
}) => {
  const [openModal, setOpenModal] = useState<UtilityModalKind>(null);
  const [copiedSeed, setCopiedSeed] = useState(false);

  useEffect(() => {
    onOverlayOpenChange?.(openModal !== null);
  }, [openModal, onOverlayOpenChange]);

  useEffect(() => {
    if (
      !openModal ||
      openModal === 'save' ||
      openModal === 'load' ||
      openModal === 'help' ||
      openModal === 'aiHistory' ||
      openModal === 'soundStudio'
    ) {
      return;
    }
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        gameAudio.play('ui_cancel', 'TopUtilityModals(Escape)');
        setOpenModal(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [openModal]);

  const handleCopySeed = async () => {
    if (!seed) return;
    try {
      await navigator.clipboard.writeText(seed);
      setCopiedSeed(true);
      window.setTimeout(() => setCopiedSeed(false), 1600);
    } catch {
      // クリップボードが使えない環境では無視
    }
  };

  return (
    <>
      <div data-guide-id="guide-right-utils" className="ui-panel flex shrink-0 items-center gap-1.5">
        {isPlaying && hasCapital && onFocusCapital && (
          <button
            type="button"
            onClick={onFocusCapital}
            title="首都へ移動"
            aria-label="首都へ移動"
            className="flex h-8 w-8 cursor-pointer items-center justify-center border border-[#3a342b] bg-[#26231e] text-[#e5dcc9] transition-colors hover:border-[#d4af6a] hover:text-white"
          >
            <Home className="h-4 w-4" />
          </button>
        )}
        {isPlaying && onToggleInspectionOverlay && (
          <button
            type="button"
            onClick={onToggleInspectionOverlay}
            title="調査表示（通行不可・荷運び道・作業地点・移動経路）"
            aria-label="調査表示"
            className={`flex h-8 cursor-pointer items-center gap-1 border px-2 text-[11px] font-bold transition-colors ${
              inspectionOverlayVisible
                ? 'border-[#22d3ee] bg-[#14333a] text-[#67e8f9]'
                : 'border-[#3a342b] bg-[#26231e]/95 text-[#e5dcc9] hover:border-[#d4af6a] hover:text-white'
            }`}
          >
            <Eye className="h-3.5 w-3.5" />
            <span>調査</span>
          </button>
        )}
        {/* 歯車アイコンのすぐ左：セーブ画面を直接開くアイコン */}
        {isPlaying && onExportSave && (
          <button
            type="button"
            onClick={() => {
              gameAudio.play('ui_confirm', 'TopUtilityModals(セーブアイコン)');
              setOpenModal((prev) => (prev === 'save' ? null : 'save'));
            }}
            title="セーブ"
            aria-label="セーブ"
            className={`flex h-8 w-8 cursor-pointer items-center justify-center border transition-colors ${
              openModal === 'save'
                ? 'border-[#d4af6a] bg-[#362f1f] text-[#fffaf0]'
                : 'border-[#3a342b] bg-[#26231e]/95 text-[#e5dcc9] hover:border-[#d4af6a] hover:text-white'
            }`}
          >
            <Save className="h-4 w-4" />
          </button>
        )}
        <button
          type="button"
          onClick={() => {
            gameAudio.play('ui_confirm', 'TopUtilityModals(設定アイコン)');
            setOpenModal((prev) => (prev === 'settings' ? null : 'settings'));
          }}
          title="設定"
          aria-label="設定"
          className={`flex h-8 w-8 cursor-pointer items-center justify-center border transition-colors ${
            openModal === 'settings'
              ? 'border-[#d4af6a] bg-[#362f1f] text-[#fffaf0]'
              : 'border-[#3a342b] bg-[#26231e]/95 text-[#e5dcc9] hover:border-[#d4af6a] hover:text-white'
          }`}
        >
          <Settings className="h-4 w-4" />
        </button>
        <button
          type="button"
          onClick={() => {
            gameAudio.play('ui_confirm', 'TopUtilityModals(メニューアイコン)');
            setOpenModal((prev) => (prev === 'menu' ? null : 'menu'));
          }}
          title="メニュー"
          aria-label="メニュー"
          className={`flex h-8 w-8 cursor-pointer items-center justify-center border transition-colors ${
            openModal === 'menu'
              ? 'border-[#d4af6a] bg-[#362f1f] text-[#fffaf0]'
              : 'border-[#3a342b] bg-[#26231e]/95 text-[#e5dcc9] hover:border-[#d4af6a] hover:text-white'
          }`}
        >
          <Menu className="h-4 w-4" />
        </button>
      </div>

      {openModal === 'save' && onExportSave && onImportSave && (
        <SaveLoadModal
          mode="save"
          onClose={() => setOpenModal(null)}
          onExportSave={onExportSave}
          onImportSave={onImportSave}
        />
      )}

      {openModal === 'load' && onImportSave && (
        <SaveLoadModal
          mode="load"
          onClose={() => setOpenModal(null)}
          onImportSave={onImportSave}
        />
      )}

      {openModal === 'help' && (
        <HelpModal onClose={() => setOpenModal(null)} />
      )}

      {openModal === 'aiHistory' && (
        <AiHistoryModal
          history={aiCallHistory}
          enemyActionLogs={enemyActionLogs}
          lastStatus={lastAiCallStatus}
          inFlight={aiCallInFlight}
          nationColorMap={nationColorMap}
          onClose={() => setOpenModal(null)}
        />
      )}

      {openModal === 'soundStudio' && (
        <SoundStudioModal onClose={() => setOpenModal('settings')} />
      )}

      {(openModal === 'settings' || openModal === 'menu') && (
        <div
          className="ui-panel pointer-events-auto fixed inset-0 z-50 flex items-center justify-center bg-black/55 px-4"
          onClick={() => {
            gameAudio.play('ui_cancel', 'TopUtilityModals(閉じる)');
            setOpenModal(null);
          }}
        >
          <div
            className="ui-panel max-h-[90vh] w-full max-w-sm overflow-y-auto border border-[#594f40] bg-[#1c1a17]/98 text-[#f3efe6] shadow-[0_18px_42px_rgba(0,0,0,0.68)]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-[#342f26] px-4 py-2.5">
              <div className="flex items-center gap-2">
                {openModal === 'settings' ? (
                  <Settings className="h-4 w-4 text-[#d4af6a]" />
                ) : (
                  <Menu className="h-4 w-4 text-[#d4af6a]" />
                )}
                <h2 className="text-sm font-bold tracking-wider text-[#f5e7c4]">
                  {openModal === 'settings' ? '設定' : 'メニュー'}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => {
                  gameAudio.play('ui_cancel', 'TopUtilityModals(閉じる)');
                  setOpenModal(null);
                }}
                aria-label="閉じる"
                className="flex h-7 w-7 cursor-pointer items-center justify-center text-[#bdb3a1] hover:bg-[#312d26] hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {openModal === 'settings' ? (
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
                      ゲーム内時間で自動保存する間隔（専用枠に保存）
                    </div>
                    <div className="mt-2.5 grid grid-cols-2 gap-1.5">
                      {AUTOSAVE_OPTIONS.map((opt) => {
                        const active = autosaveIntervalHours === opt.hours;
                        return (
                          <button
                            key={opt.hours}
                            type="button"
                            onClick={() => {
                              gameAudio.play('ui_confirm', `TopUtilityModals(オートセーブ:${opt.hours}h)`);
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
                            gameAudio.play('ui_cancel', 'TopUtilityModals(チート仕様を停止)');
                            onDisableCheat();
                            setOpenModal(null);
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
                            gameAudio.play('ui_cancel', 'TopUtilityModals(チート初期値戻し)');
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
                          gameAudio.play('ui_confirm', 'TopUtilityModals(パフォーマンス表示:on)');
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
                          gameAudio.play('ui_confirm', 'TopUtilityModals(パフォーマンス表示:off)');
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
            ) : (
              <div className="flex flex-col gap-2.5 p-4">
                {/* 現在のシード値確認 */}
                {isPlaying && seed && (
                  <div className="flex items-center justify-between gap-2 border border-[#353027] bg-[#24211c] px-3 py-2">
                    <div className="min-w-0">
                      <div className="text-[10px] font-bold text-[#a89f8e]">現在のシード値</div>
                      <div className="truncate font-mono text-xs font-bold tracking-wider text-[#f5cb5c]">
                        {seed}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => void handleCopySeed()}
                      title="シード値をコピー"
                      className="flex h-8 shrink-0 cursor-pointer items-center gap-1 border border-[#4a4134] bg-[#1a1815] px-2 text-[10px] font-bold text-[#e5dcc9] hover:border-[#d4af6a]"
                    >
                      {copiedSeed ? (
                        <>
                          <Check className="h-3.5 w-3.5 text-[#7fd17c]" />
                          <span>済</span>
                        </>
                      ) : (
                        <>
                          <Copy className="h-3.5 w-3.5" />
                          <span>コピー</span>
                        </>
                      )}
                    </button>
                  </div>
                )}

                {isPlaying && onExportSave && (
                  <button
                    type="button"
                    onClick={() => setOpenModal('save')}
                    className="mc-btn flex h-10 w-full cursor-pointer items-center justify-center gap-2 text-xs font-bold text-[#f3efe6]"
                  >
                    <Save className="h-4 w-4 text-[#d4af6a]" />
                    <span>セーブ</span>
                  </button>
                )}

                {isPlaying && onImportSave && (
                  <button
                    type="button"
                    onClick={() => setOpenModal('load')}
                    className="mc-btn flex h-10 w-full cursor-pointer items-center justify-center gap-2 text-xs font-bold text-[#f3efe6]"
                  >
                    <FolderOpen className="h-4 w-4 text-[#d4af6a]" />
                    <span>ロード</span>
                  </button>
                )}

                {isPlaying && cheatActive && onOpenCheatModal && (
                  <button
                    type="button"
                    onClick={() => {
                      gameAudio.play('ui_confirm', 'TopUtilityModals(チート)');
                      setOpenModal(null);
                      onOpenCheatModal();
                    }}
                    className="flex h-10 w-full cursor-pointer items-center justify-center gap-2 border border-emerald-500/70 bg-emerald-900/80 text-xs font-bold text-emerald-100 hover:bg-emerald-800"
                  >
                    <Wrench className="h-4 w-4 text-emerald-300" />
                    <span>チート</span>
                  </button>
                )}

                {isPlaying && (
                  <button
                    type="button"
                    onClick={() => setOpenModal('aiHistory')}
                    className="mc-btn flex h-10 w-full cursor-pointer items-center justify-between gap-2 px-3 text-xs font-bold text-[#f3efe6]"
                  >
                    <span className="flex items-center gap-2">
                      <Bot className="h-4 w-4 text-[#d4af6a]" />
                      <span>敵の行動記録（調査用）</span>
                    </span>
                    <span className="text-[10px] text-[#a89f8e] tabular-nums">
                      {enemyActionLogs.length}件
                    </span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => setOpenModal('help')}
                  className="mc-btn flex h-10 w-full cursor-pointer items-center justify-center gap-2 text-xs font-bold text-[#f3efe6]"
                >
                  <HelpCircle className="h-4 w-4 text-[#d4af6a]" />
                  <span>ヘルプ</span>
                </button>

                {isPlaying && hasCapital && onFocusCapital && (
                  <button
                    type="button"
                    onClick={() => {
                      onFocusCapital();
                      setOpenModal(null);
                    }}
                    className="mc-btn flex h-10 w-full cursor-pointer items-center justify-center gap-2 text-xs font-bold text-[#f3efe6]"
                  >
                    <Home className="h-4 w-4 text-[#d4af6a]" />
                    <span>首都へ視点を移動</span>
                  </button>
                )}

                {isPlaying && onReturnTitle && (
                  <button
                    type="button"
                    onClick={() => {
                      setOpenModal(null);
                      onReturnTitle();
                    }}
                    className="mc-btn flex h-10 w-full cursor-pointer items-center justify-center gap-2 text-xs font-bold text-[#ffd4cf]"
                  >
                    <RotateCcw className="h-4 w-4 text-[#f07c70]" />
                    <span>タイトル画面へ戻る</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => setOpenModal(null)}
                  className="mc-btn mc-btn-primary h-10 w-full cursor-pointer text-xs font-bold text-[#fffaf0]"
                >
                  閉じる
                </button>
              </div>
            )}
          </div>
        </div>
      )}
    </>
  );
};

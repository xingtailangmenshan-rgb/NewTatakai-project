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
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import type { SavedGameData } from '../game/saveDb';
import type { AiCallHistoryEntry, LastAiCallStatus } from '../game/types';
import { AiHistoryModal } from './AiHistoryModal';
import { HelpModal } from './HelpModal';
import { SaveLoadModal } from './SaveLoadModal';

export type UtilityModalKind = 'settings' | 'menu' | 'save' | 'load' | 'help' | 'aiHistory' | null;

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
  lastAiCallStatus?: LastAiCallStatus | null;
  aiCallInFlight?: boolean;
  nationColorMap?: Record<number, string>;
}

const SPEED_OPTIONS = [
  { seconds: 15, label: '速い（15秒 / 時）' },
  { seconds: 30, label: '標準（30秒 / 時）' },
  { seconds: 60, label: 'ゆっくり（60秒 / 時）' },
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
  lastAiCallStatus = null,
  aiCallInFlight = false,
  nationColorMap = {},
}) => {
  const [openModal, setOpenModal] = useState<UtilityModalKind>(null);
  const [copiedSeed, setCopiedSeed] = useState(false);

  useEffect(() => {
    if (!openModal || openModal === 'save' || openModal === 'load' || openModal === 'help' || openModal === 'aiHistory') return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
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
      <div className="ui-panel flex shrink-0 items-center gap-1.5">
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
            onClick={() => setOpenModal((prev) => (prev === 'save' ? null : 'save'))}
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
          onClick={() => setOpenModal((prev) => (prev === 'settings' ? null : 'settings'))}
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
          onClick={() => setOpenModal((prev) => (prev === 'menu' ? null : 'menu'))}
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
          lastStatus={lastAiCallStatus}
          inFlight={aiCallInFlight}
          nationColorMap={nationColorMap}
          onClose={() => setOpenModal(null)}
        />
      )}

      {(openModal === 'settings' || openModal === 'menu') && (
        <div
          className="ui-panel pointer-events-auto fixed inset-0 z-50 flex items-center justify-center bg-black/55 px-4"
          onClick={() => setOpenModal(null)}
        >
          <div
            className="ui-panel w-full max-w-sm border border-[#594f40] bg-[#1c1a17]/98 text-[#f3efe6] shadow-[0_18px_42px_rgba(0,0,0,0.68)]"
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
                onClick={() => setOpenModal(null)}
                aria-label="閉じる"
                className="flex h-7 w-7 cursor-pointer items-center justify-center text-[#bdb3a1] hover:bg-[#312d26] hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {openModal === 'settings' ? (
              <div className="flex flex-col gap-4 p-4">
                <div className="flex items-center justify-between gap-3 border border-[#353027] bg-[#24211c] px-3 py-2.5">
                  <div>
                    <div className="text-xs font-bold text-[#f7f1e3]">効果音</div>
                    <div className="text-[11px] text-[#a79e8d]">
                      操作音・完成音のオン／オフ
                    </div>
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

                {isPlaying && (
                  <button
                    type="button"
                    onClick={() => setOpenModal('aiHistory')}
                    className="mc-btn flex h-10 w-full cursor-pointer items-center justify-between gap-2 px-3 text-xs font-bold text-[#f3efe6]"
                  >
                    <span className="flex items-center gap-2">
                      <Bot className="h-4 w-4 text-[#d4af6a]" />
                      <span>呼び出し履歴</span>
                    </span>
                    <span
                      className={`text-[10px] ${
                        aiCallInFlight
                          ? 'text-[#f5cb5c]'
                          : lastAiCallStatus?.status === 'success'
                            ? 'text-[#8be388]'
                            : lastAiCallStatus?.status === 'partial'
                              ? 'text-[#f7cc6f]'
                              : lastAiCallStatus?.status === 'failed'
                                ? 'text-[#f5978e]'
                                : 'text-[#a89f8e]'
                      }`}
                    >
                      {aiCallInFlight
                        ? '更新中…'
                        : lastAiCallStatus?.status === 'success'
                          ? `成功 (${aiCallHistory.length})`
                          : lastAiCallStatus?.status === 'partial'
                            ? `一部無効 (${aiCallHistory.length})`
                            : lastAiCallStatus?.status === 'failed'
                              ? `失敗 (${aiCallHistory.length})`
                              : `${aiCallHistory.length}件`}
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

import React, { useEffect, useState } from 'react';
import { Compass, Home, Menu, RotateCcw, Settings, Volume2, VolumeX, X } from 'lucide-react';

export type UtilityModalKind = 'settings' | 'menu' | null;

interface TopUtilityControlsProps {
  muted: boolean;
  realSecondsPerGameHour: number;
  isPlaying: boolean;
  hasCapital?: boolean;
  onToggleMute: () => void;
  onSetRealSecondsPerGameHour: (seconds: number) => void;
  onResetCamera: () => void;
  onFocusCapital?: () => void;
  onReturnTitle?: () => void;
}

const SPEED_OPTIONS = [
  { seconds: 15, label: '速い（15秒 / 時）' },
  { seconds: 30, label: '標準（30秒 / 時）' },
  { seconds: 60, label: 'ゆっくり（60秒 / 時）' },
];

export const TopUtilityControls: React.FC<TopUtilityControlsProps> = ({
  muted,
  realSecondsPerGameHour,
  isPlaying,
  hasCapital = false,
  onToggleMute,
  onSetRealSecondsPerGameHour,
  onResetCamera,
  onFocusCapital,
  onReturnTitle,
}) => {
  const [openModal, setOpenModal] = useState<UtilityModalKind>(null);

  useEffect(() => {
    if (!openModal) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpenModal(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [openModal]);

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

      {openModal !== null && (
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
              <div className="flex flex-col gap-3 p-4">
                <div className="border border-[#353027] bg-[#24211c] p-3">
                  <div className="text-xs font-bold text-[#d4af6a]">操作ガイド</div>
                  <dl className="mt-2 flex flex-col gap-1.5 text-[11px]">
                    <div className="flex justify-between gap-2">
                      <dt className="text-[#a89f8e]">選択・建築指定</dt>
                      <dd className="text-right font-medium text-[#f3efe6]">左クリック / 1本指タップ</dd>
                    </div>
                    <div className="flex justify-between gap-2">
                      <dt className="text-[#a89f8e]">画面移動</dt>
                      <dd className="text-right font-medium text-[#f3efe6]">WASD・右ドラッグ / 1〜2本指移動</dd>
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

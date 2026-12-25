import React, { useCallback, useEffect, useState } from 'react';
import { FolderOpen, Save, Trash2, X } from 'lucide-react';
import { gameAudio } from '../game/audio';
import {
  deleteAutoSave,
  deleteSaveSlot,
  getAutoSaveSummary,
  listSaveSlotSummaries,
  loadAutoSave,
  loadGameFromSlot,
  saveGameToSlot,
  type SaveSlotSummary,
  type SavedGameData,
} from '../game/saveDb';

interface SaveLoadModalProps {
  mode: 'save' | 'load';
  onClose: () => void;
  onExportSave?: () => SavedGameData | null;
  onImportSave: (data: SavedGameData) => void;
  onNotify?: (message: string, kind: 'info' | 'success' | 'error') => void;
}

function formatRealTimestamp(ms?: number): string {
  if (!ms) return '';
  const d = new Date(ms);
  const y = d.getFullYear();
  const mo = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  const h = String(d.getHours()).padStart(2, '0');
  const m = String(d.getMinutes()).padStart(2, '0');
  return `${y}/${mo}/${day} ${h}:${m}`;
}

export const SaveLoadModal: React.FC<SaveLoadModalProps> = ({
  mode,
  onClose,
  onExportSave,
  onImportSave,
  onNotify,
}) => {
  const [slots, setSlots] = useState<SaveSlotSummary[]>([]);
  const [autoSlot, setAutoSlot] = useState<SaveSlotSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [busySlot, setBusySlot] = useState<number | null>(null);
  const [confirmOverwriteSlot, setConfirmOverwriteSlot] = useState<number | null>(null);
  const [feedback, setFeedback] = useState<{ text: string; isError: boolean } | null>(null);

  const refresh = useCallback(async () => {
    setLoading(true);
    try {
      const [list, auto] = await Promise.all([listSaveSlotSummaries(), getAutoSaveSummary()]);
      setSlots(list);
      setAutoSlot(auto);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (confirmOverwriteSlot !== null) {
          gameAudio.play('ui_cancel', 'SaveLoadModal(上書き確認Escape)');
          setConfirmOverwriteSlot(null);
        } else {
          gameAudio.play('ui_cancel', 'SaveLoadModal(Escape)');
          onClose();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [confirmOverwriteSlot, onClose]);

  const executeSave = async (slotId: number) => {
    if (!onExportSave) return;
    const data = onExportSave();
    if (!data) {
      gameAudio.play('ui_invalid', 'SaveLoadModal(保存不可)');
      setFeedback({ text: '現在のゲーム状態を保存できません。', isError: true });
      return;
    }
    setBusySlot(slotId);
    setConfirmOverwriteSlot(null);
    setFeedback(null);
    try {
      await saveGameToSlot(slotId, data);
      await refresh();
      gameAudio.play('sys_save_load', `SaveLoadModal(セーブ完了:枠${slotId})`);
      setFeedback({ text: `スロット${slotId}に保存しました。`, isError: false });
      onNotify?.(`スロット${slotId}にセーブしました`, 'success');
    } catch {
      gameAudio.play('ui_invalid', 'SaveLoadModal(セーブ失敗)');
      setFeedback({ text: '保存に失敗しました。ブラウザの保存領域を確認してください。', isError: true });
    } finally {
      setBusySlot(null);
    }
  };

  const handleSaveClick = (slot: SaveSlotSummary) => {
    if (busySlot !== null) return;
    if (!slot.empty) {
      gameAudio.play('ui_confirm', `SaveLoadModal(上書き確認:枠${slot.slotId})`);
      setConfirmOverwriteSlot(slot.slotId);
    } else {
      void executeSave(slot.slotId);
    }
  };

  const handleLoadClick = async (slot: SaveSlotSummary) => {
    if (slot.empty || busySlot !== null) return;
    setBusySlot(slot.slotId);
    setFeedback(null);
    try {
      const data = slot.isAuto ? await loadAutoSave() : await loadGameFromSlot(slot.slotId);
      if (!data) {
        gameAudio.play('ui_invalid', 'SaveLoadModal(データ未検出)');
        setFeedback({ text: 'セーブデータが見つかりませんでした。', isError: true });
        return;
      }
      onImportSave(data);
      onClose();
    } catch {
      gameAudio.play('ui_invalid', 'SaveLoadModal(ロード失敗)');
      setFeedback({ text: 'データの読み込みに失敗しました。', isError: true });
    } finally {
      setBusySlot(null);
    }
  };

  const handleDeleteClick = async (slotId: number, isAuto = false) => {
    if (busySlot !== null) return;
    setBusySlot(slotId);
    setFeedback(null);
    try {
      if (isAuto) {
        await deleteAutoSave();
      } else {
        await deleteSaveSlot(slotId);
      }
      await refresh();
      gameAudio.play('sys_save_load', `SaveLoadModal(削除完了:${isAuto ? '自動' : `枠${slotId}`})`);
      setFeedback({
        text: isAuto ? 'オートセーブを削除しました。' : `スロット${slotId}を削除しました。`,
        isError: false,
      });
    } catch {
      gameAudio.play('ui_invalid', 'SaveLoadModal(削除失敗)');
      setFeedback({ text: '削除に失敗しました。', isError: true });
    } finally {
      setBusySlot(null);
    }
  };

  return (
    <div
      className="ui-panel pointer-events-auto fixed inset-0 z-50 flex items-center justify-center bg-black/62 px-4"
      onClick={onClose}
    >
      <div
        className="ui-panel w-full max-w-md border border-[#594f40] bg-[#1c1a17]/98 text-[#f3efe6] shadow-[0_18px_42px_rgba(0,0,0,0.72)]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-[#342f26] px-4 py-2.5">
          <div className="flex items-center gap-2">
            {mode === 'save' ? (
              <Save className="h-4 w-4 text-[#d4af6a]" />
            ) : (
              <FolderOpen className="h-4 w-4 text-[#d4af6a]" />
            )}
            <h2 className="text-sm font-bold tracking-wider text-[#f5e7c4]">
              {mode === 'save' ? 'セーブ（手動3枠）' : 'ロード（自動1枠＋手動3枠）'}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="閉じる"
            className="flex h-7 w-7 cursor-pointer items-center justify-center text-[#bdb3a1] hover:bg-[#312d26] hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex flex-col gap-2.5 p-4">
          {feedback && (
            <div
              className={`border px-3 py-1.5 text-xs font-bold ${
                feedback.isError
                  ? 'border-[#b84438] bg-[#2f1614] text-[#ffd4cf]'
                  : 'border-[#4c9655] bg-[#162719] text-[#d5f5d8]'
              }`}
            >
              {feedback.text}
            </div>
          )}

          {loading ? (
            <div className="py-8 text-center text-xs text-[#b4aa98]">読み込み中…</div>
          ) : (
            <>
              {mode === 'load' && (
                <div className="border border-[#4f7a68] bg-[#1a2420] p-3">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <span className="bg-[#234d3d] px-1.5 py-0.5 text-[10px] font-bold text-[#9de6c4]">
                          オートセーブ
                        </span>
                        {!autoSlot || autoSlot.empty ? (
                          <span className="text-xs text-[#8da89b]">まだ自動セーブはありません</span>
                        ) : (
                          <span className="truncate text-xs font-bold text-[#eefbf4] tabular-nums">
                            {autoSlot.inGameDate}
                          </span>
                        )}
                      </div>
                      {autoSlot && !autoSlot.empty ? (
                        <div className="mt-1.5 flex flex-wrap gap-x-3 gap-y-0.5 text-[10px] text-[#a5bfb3] tabular-nums">
                          <span>保存：{formatRealTimestamp(autoSlot.savedAtMs)}</span>
                          <span>人口：{autoSlot.population ?? 0}</span>
                          <span>兵：{autoSlot.soldiers ?? 0}</span>
                          <span className="truncate">シード：{autoSlot.seed}</span>
                          {autoSlot.version && <span>Ver.{autoSlot.version}</span>}
                        </div>
                      ) : (
                        <div className="mt-1 text-[10px] text-[#8da89b]/80">
                          設定した間隔ごとに手動枠とは別の専用枠へ自動保存されます
                        </div>
                      )}
                    </div>
                    <div className="flex shrink-0 items-center gap-1.5">
                      {autoSlot && !autoSlot.empty && (
                        <button
                          type="button"
                          onClick={() => void handleDeleteClick(autoSlot.slotId, true)}
                          disabled={busySlot !== null}
                          title="オートセーブを削除"
                          aria-label="オートセーブを削除"
                          className="flex h-8 w-8 cursor-pointer items-center justify-center border border-[#3a5248] bg-[#141c19] text-[#d68c84] hover:border-[#b84438] hover:text-[#ffd4cf] disabled:opacity-40"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => autoSlot && void handleLoadClick(autoSlot)}
                        disabled={!autoSlot || autoSlot.empty || busySlot !== null}
                        className="mc-btn mc-btn-primary h-8 cursor-pointer px-3 text-xs font-bold text-[#fffaf0] disabled:cursor-not-allowed disabled:opacity-35"
                      >
                        読込
                      </button>
                    </div>
                  </div>
                </div>
              )}
              {slots.map((slot) => {
              const isBusy = busySlot === slot.slotId;
              const isConfirming = confirmOverwriteSlot === slot.slotId;
              return (
                <div
                  key={slot.slotId}
                  className="border border-[#3d362c] bg-[#24211c] p-3 transition-colors hover:border-[#6e6048]"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <span className="bg-[#362f1f] px-1.5 py-0.5 text-[10px] font-bold text-[#f5cb5c]">
                          枠 {slot.slotId}
                        </span>
                        {slot.empty ? (
                          <span className="text-xs text-[#8f8677]">空きスロット</span>
                        ) : (
                          <span className="truncate text-xs font-bold text-[#f7f1e3] tabular-nums">
                            {slot.inGameDate}
                          </span>
                        )}
                      </div>

                      {!slot.empty && (
                        <div className="mt-1.5 flex flex-wrap gap-x-3 gap-y-0.5 text-[10px] text-[#b9b09f] tabular-nums">
                          <span>保存：{formatRealTimestamp(slot.savedAtMs)}</span>
                          <span>人口：{slot.population ?? 0}</span>
                          <span>兵：{slot.soldiers ?? 0}</span>
                          <span className="truncate">シード：{slot.seed}</span>
                          {slot.version && <span>Ver.{slot.version}</span>}
                        </div>
                      )}
                    </div>

                    <div className="flex shrink-0 items-center gap-1.5">
                      {!slot.empty && (
                        <button
                          type="button"
                          onClick={() => void handleDeleteClick(slot.slotId)}
                          disabled={busySlot !== null}
                          title={`枠${slot.slotId}を削除`}
                          aria-label={`枠${slot.slotId}を削除`}
                          className="flex h-8 w-8 cursor-pointer items-center justify-center border border-[#443d31] bg-[#1a1815] text-[#d68c84] hover:border-[#b84438] hover:text-[#ffd4cf] disabled:opacity-40"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                      {mode === 'save' ? (
                        <button
                          type="button"
                          onClick={() => handleSaveClick(slot)}
                          disabled={isBusy}
                          className="mc-btn mc-btn-primary h-8 cursor-pointer px-3 text-xs font-bold text-[#fffaf0] disabled:opacity-40"
                        >
                          {slot.empty ? '保存' : '上書き'}
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => void handleLoadClick(slot)}
                          disabled={slot.empty || isBusy}
                          className="mc-btn mc-btn-primary h-8 cursor-pointer px-3 text-xs font-bold text-[#fffaf0] disabled:cursor-not-allowed disabled:opacity-35"
                        >
                          読込
                        </button>
                      )}
                    </div>
                  </div>

                  {isConfirming && (
                    <div className="mt-2.5 flex items-center justify-between gap-2 border-t border-[#4b382e] pt-2 text-[11px]">
                      <span className="font-bold text-[#ffb4aa]">
                        この枠のデータを上書きしますか？
                      </span>
                      <div className="flex shrink-0 items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => void executeSave(slot.slotId)}
                          className="cursor-pointer bg-[#b83324] px-2.5 py-1 text-[11px] font-bold text-white hover:bg-[#cf3c2b]"
                        >
                          はい
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmOverwriteSlot(null)}
                          className="cursor-pointer border border-[#4c4437] bg-[#1c1a16] px-2.5 py-1 text-[11px] text-[#d6cebf] hover:border-[#8f7a53]"
                        >
                          いいえ
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
            </>
          )}

          <p className="mt-1 text-[10px] leading-relaxed text-[#9b9282]">
            ※ データはこのブラウザ内（IndexedDB）に保存され、アプリを閉じても保持されます。
          </p>
        </div>
      </div>
    </div>
  );
};

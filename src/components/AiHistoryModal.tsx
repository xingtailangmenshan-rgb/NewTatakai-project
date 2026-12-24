import React, { useEffect, useState } from 'react';
import { AlertTriangle, Bot, CheckCircle2, Clock, Loader2, ShieldAlert, X, XCircle } from 'lucide-react';
import { GAME_CONFIG } from '../game/config';
import type { AiCallHistoryEntry, AiCallResultStatus, LastAiCallStatus } from '../game/types';

interface AiHistoryModalProps {
  history: AiCallHistoryEntry[];
  lastStatus: LastAiCallStatus | null;
  inFlight: boolean;
  nationColorMap: Record<number, string>;
  onClose: () => void;
}

function formatRealDateTime(ms: number): string {
  const d = new Date(ms);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${pad(d.getMonth() + 1)}/${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
}

function statusBadgeMeta(status: AiCallResultStatus): {
  label: string;
  className: string;
  icon: React.ReactNode;
} {
  if (status === 'success') {
    return {
      label: '成功',
      className: 'border-[#4d7d4b] bg-[#1e311d] text-[#8be388]',
      icon: <CheckCircle2 className="h-3 w-3 shrink-0" />,
    };
  }
  if (status === 'partial') {
    return {
      label: '一部無効',
      className: 'border-[#a37d35] bg-[#362a16] text-[#f7cc6f]',
      icon: <AlertTriangle className="h-3 w-3 shrink-0" />,
    };
  }
  return {
    label: '失敗',
    className: 'border-[#8f423b] bg-[#361c1a] text-[#f5978e]',
    icon: <XCircle className="h-3 w-3 shrink-0" />,
  };
}

export const AiHistoryModal: React.FC<AiHistoryModalProps> = ({
  history,
  lastStatus,
  inFlight,
  nationColorMap,
  onClose,
}) => {
  const [selectedId, setSelectedId] = useState<number | null>(history[0]?.id ?? null);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  useEffect(() => {
    if (selectedId === null && history.length > 0) {
      setSelectedId(history[0].id);
    } else if (selectedId !== null && !history.some((h) => h.id === selectedId)) {
      setSelectedId(history[0]?.id ?? null);
    }
  }, [history, selectedId]);

  const selected = history.find((h) => h.id === selectedId) ?? history[0] ?? null;

  return (
    <div
      className="ui-panel pointer-events-auto fixed inset-0 z-50 flex items-center justify-center bg-black/65 px-4 py-6"
      onClick={onClose}
    >
      <div
        className="ui-panel flex max-h-[88vh] w-full max-w-4xl flex-col border border-[#594f40] bg-[#1c1a17]/98 text-[#f3efe6] shadow-[0_18px_48px_rgba(0,0,0,0.75)]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* ヘッダー */}
        <div className="flex items-center justify-between border-b border-[#342f26] px-4 py-2.5">
          <div className="flex items-center gap-2">
            <Bot className="h-4 w-4 text-[#d4af6a]" />
            <h2 className="text-sm font-bold tracking-wider text-[#f5e7c4]">
              呼び出し履歴（直近 {history.length} / {GAME_CONFIG.ai.historyMaxEntries}件）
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

        {/* 最新ステータス概要バー */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#342f26] bg-[#24211c] px-4 py-2 text-[11px]">
          <div className="flex flex-wrap items-center gap-3">
            <div className="flex items-center gap-1.5 text-[#cfc7b8]">
              <Clock className="h-3.5 w-3.5 text-[#d4af6a]" />
              <span>
                最終呼出:{' '}
                <strong className="font-mono text-[#f7f1e3]">
                  {lastStatus ? formatRealDateTime(lastStatus.realTimestampMs) : 'まだなし'}
                </strong>
              </span>
            </div>
            {lastStatus && (
              <>
                {(() => {
                  const meta = statusBadgeMeta(lastStatus.status);
                  return (
                    <span
                      className={`inline-flex items-center gap-1 border px-1.5 py-0.5 text-[10px] font-bold ${meta.className}`}
                    >
                      {meta.icon}
                      <span>{meta.label}</span>
                      {lastStatus.usedFallback && <span>（予備ルール）</span>}
                    </span>
                  );
                })()}
                <span className="text-[#a89f8e]">理由: {lastStatus.reason}</span>
              </>
            )}
          </div>
          <div className="flex items-center gap-2 text-[10px] text-[#a89f8e]">
            {inFlight && (
              <span className="inline-flex items-center gap-1 text-[#f5cb5c]">
                <Loader2 className="h-3 w-3 animate-spin" />
                <span>計画更新中…</span>
              </span>
            )}
            <span className="font-mono">{lastStatus?.modelName ?? GAME_CONFIG.ai.model}</span>
          </div>
        </div>

        {/* 本文（左：一覧50件 / 右：詳細） */}
        {history.length === 0 ? (
          <div className="flex flex-1 flex-col items-center justify-center gap-2 p-10 text-center text-xs text-[#a89f8e]">
            <Bot className="h-7 w-7 text-[#6b604e]" />
            <p>まだ敵国AIの計画更新は呼び出されていません。</p>
            <p className="text-[11px] text-[#8d8372]">
              宮廷建設後、およびゲーム内3日に1回の定期更新時に記録されます（その間の戦況変化は次の更新に反映）。
            </p>
          </div>
        ) : (
          <div className="grid min-h-0 flex-1 grid-cols-1 md:grid-cols-[290px_1fr]">
            {/* 左カラム：一覧 */}
            <div className="game-scroll max-h-[220px] overflow-y-auto border-b border-[#342f26] md:max-h-none md:border-r md:border-b-0">
              {history.map((entry) => {
                const isSelected = selected?.id === entry.id;
                const meta = statusBadgeMeta(entry.status);
                return (
                  <button
                    key={entry.id}
                    type="button"
                    onClick={() => setSelectedId(entry.id)}
                    className={`flex w-full cursor-pointer flex-col gap-1 border-b border-[#2e2921] px-3 py-2 text-left transition-colors ${
                      isSelected ? 'bg-[#352e21]' : 'bg-transparent hover:bg-[#26221c]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-[10px] text-[#cfc7b8]">
                        {formatRealDateTime(entry.realTimestampMs)}
                      </span>
                      <span
                        className={`inline-flex items-center gap-0.5 border px-1 py-0.5 text-[9px] font-bold ${meta.className}`}
                      >
                        {meta.icon}
                        <span>{meta.label}</span>
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-2 text-[11px]">
                      <span className="font-bold text-[#f5e7c4]">{entry.reason}</span>
                      <span className="truncate text-[10px] text-[#a89f8e]">
                        {entry.inGameDateText}
                      </span>
                    </div>
                    {entry.usedFallback && (
                      <span className="text-[10px] text-[#f5978e]">
                        予備ルールで動作
                      </span>
                    )}
                  </button>
                );
              })}
            </div>

            {/* 右カラム：詳細 */}
            <div className="game-scroll min-h-0 overflow-y-auto p-4">
              {selected && (
                <div className="flex flex-col gap-3">
                  <div className="flex flex-wrap items-start justify-between gap-2 border-b border-[#342f26] pb-2.5">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-bold text-[#f5e7c4]">
                          {selected.reason}
                        </span>
                        {(() => {
                          const meta = statusBadgeMeta(selected.status);
                          return (
                            <span
                              className={`inline-flex items-center gap-1 border px-1.5 py-0.5 text-[10px] font-bold ${meta.className}`}
                            >
                              {meta.icon}
                              <span>{meta.label}</span>
                            </span>
                          );
                        })()}
                        {selected.usedFallback && (
                          <span className="border border-[#8f423b] bg-[#361c1a] px-1.5 py-0.5 text-[10px] font-bold text-[#f5978e]">
                            予備ルールで動作
                          </span>
                        )}
                      </div>
                      <div className="mt-1 flex flex-wrap gap-x-3 gap-y-0.5 text-[11px] text-[#a89f8e]">
                        <span>現実: {formatRealDateTime(selected.realTimestampMs)}</span>
                        <span>ゲーム内: {selected.inGameDateText}</span>
                        <span className="font-mono">{selected.modelName}</span>
                      </div>
                      {selected.detailText && (
                        <p className="mt-1 text-[11px] text-[#d6cebf]">{selected.detailText}</p>
                      )}
                    </div>
                  </div>

                  {selected.status === 'failed' && (
                    <div className="flex items-start gap-2 border border-[#8f423b] bg-[#2f1a18] px-3 py-2 text-[11px] text-[#ffd4cf]">
                      <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-[#f07c70]" />
                      <div>
                        <div className="font-bold">失敗の原因（ゲームは停止せず予備ルールで継続）</div>
                        <div className="mt-0.5 text-[#f5b4ad]">
                          {selected.errorMessage || 'AI呼び出しに失敗しました。'}
                        </div>
                      </div>
                    </div>
                  )}

                  {selected.status === 'partial' && (
                    <div className="flex items-start gap-2 border border-[#a37d35] bg-[#2e2414] px-3 py-2 text-[11px] text-[#f9dfb0]">
                      <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[#f5cb5c]" />
                      <div>
                        返答の一部（{selected.invalidCount}箇所）が不正だったため「一部無効」として安全な値または予備ルールで補完しました。
                      </div>
                    </div>
                  )}

                  <div className="grid grid-cols-1 gap-2.5 lg:grid-cols-2">
                    {selected.plans.map((p) => {
                      const color = nationColorMap[p.nationId] ?? '#d4af6a';
                      return (
                        <div
                          key={p.nationId}
                          className="flex flex-col gap-1.5 border border-[#3a342a] bg-[#24211c] p-3"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <div className="flex items-center gap-1.5">
                              <span
                                className="inline-block h-2.5 w-2.5 shrink-0"
                                style={{ backgroundColor: color }}
                              />
                              <span className="text-xs font-bold text-[#f7f1e3]">
                                {p.nationName}
                              </span>
                            </div>
                            <span className="border border-[#4a4134] bg-[#1a1815] px-1.5 py-0.5 text-[10px] font-bold text-[#d4af6a]">
                              {p.personality}
                            </span>
                          </div>

                          <div className="text-[11px] text-[#e8e0cf]">
                            <span className="font-bold text-[#b8ae9b]">方針: </span>
                            {p.strategySummary}
                          </div>

                          {(() => {
                            const steps =
                              p.actionQueueLabels && p.actionQueueLabels.length > 0
                                ? p.actionQueueLabels
                                : [p.plannedActionLabel];
                            return (
                              <div className="text-[11px] text-[#a9c7e8]">
                                <div className="font-bold text-[#b8ae9b]">
                                  行動計画（順番に実行）:
                                </div>
                                <ol className="mt-0.5 list-decimal space-y-0.5 pl-4">
                                  {steps.map((label, idx) => (
                                    <li
                                      key={idx}
                                      className={
                                        idx === 0
                                          ? 'font-bold text-[#cde3fa]'
                                          : 'text-[#95b4d6]'
                                      }
                                    >
                                      {label}
                                    </li>
                                  ))}
                                </ol>
                              </div>
                            );
                          })()}

                          <div className="text-[11px] text-[#d6cebf]">
                            <span className="font-bold text-[#b8ae9b]">理由: </span>
                            {p.reason}
                          </div>

                          {p.validationNote && (
                            <div className="border-t border-[#3a342a] pt-1 text-[10px] text-[#f7cc6f]">
                              ※ 一部無効: {p.validationNote}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

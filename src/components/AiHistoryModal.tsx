import React, { useEffect, useState } from 'react';
import { AlertTriangle, Bot, CheckCircle2, Clock, Loader2, ShieldAlert, Swords, X, XCircle } from 'lucide-react';
import {
  describeWarCondition,
  SQUAD_ORDER_LABELS,
} from '../game/commanderAi';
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

function kindBadgeMeta(entry: AiCallHistoryEntry): {
  label: string;
  className: string;
  isWar: boolean;
} {
  const isWar = entry.kind === 'war' || entry.reason === '戦争更新';
  if (isWar) {
    return {
      label: '戦争更新',
      className: 'border-[#9e3a32] bg-[#3a1916] text-[#fca5a5]',
      isWar: true,
    };
  }
  return {
    label: '定期更新',
    className: 'border-[#4a6280] bg-[#1a2533] text-[#a9cef5]',
    isWar: false,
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

  const nationNameLookup = (id: number): string => {
    const found = selected?.plans.find((p) => p.nationId === id);
    if (found) return found.nationName;
    if (id === 0) return '自国';
    return `国${id}`;
  };

  const totalTokensAccum = history.reduce(
    (acc, h) => {
      if (!h.tokenUsage) return acc;
      return {
        inputTokens: acc.inputTokens + h.tokenUsage.inputTokens,
        outputTokens: acc.outputTokens + h.tokenUsage.outputTokens,
        totalTokens: acc.totalTokens + h.tokenUsage.totalTokens,
      };
    },
    { inputTokens: 0, outputTokens: 0, totalTokens: 0 }
  );

  return (
    <div
      className="ui-panel pointer-events-auto fixed inset-0 z-50 flex items-center justify-center bg-black/65 px-4 py-6"
      onClick={onClose}
    >
      <div
        className="ui-panel flex max-h-[88vh] w-full max-w-5xl flex-col border border-[#594f40] bg-[#1c1a17]/98 text-[#f3efe6] shadow-[0_18px_48px_rgba(0,0,0,0.75)]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* ヘッダー */}
        <div className="flex items-center justify-between border-b border-[#342f26] px-4 py-2.5">
          <div className="flex items-center gap-2">
            <Bot className="h-4 w-4 text-[#d4af6a]" />
            <h2 className="text-sm font-bold tracking-wider text-[#f5e7c4]">
              指揮官AI 呼び出し履歴（直近 {history.length} / {GAME_CONFIG.ai.historyMaxEntries}件）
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
            <span className="border border-[#3f382d] bg-[#1a1815] px-1.5 py-0.5 font-mono text-[10px] text-[#d6cebf] tabular-nums">
              累計トークン: 入{totalTokensAccum.inputTokens} / 出{totalTokensAccum.outputTokens} / 計{totalTokensAccum.totalTokens}
            </span>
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
            <p>まだ指揮官AIの計画更新は呼び出されていません。</p>
            <p className="text-[11px] text-[#8d8372]">
              宮廷建設後、ゲーム内3日に1回の「定期更新」および開戦・接敵時の「戦争更新」で記録されます。
            </p>
          </div>
        ) : (
          <div className="grid min-h-0 flex-1 grid-cols-1 md:grid-cols-[290px_1fr]">
            {/* 左カラム：一覧 */}
            <div className="game-scroll max-h-[220px] overflow-y-auto border-b border-[#342f26] md:max-h-none md:border-r md:border-b-0">
              {history.map((entry) => {
                const isSelected = selected?.id === entry.id;
                const meta = statusBadgeMeta(entry.status);
                const kMeta = kindBadgeMeta(entry);
                return (
                  <button
                    key={entry.id}
                    type="button"
                    onClick={() => setSelectedId(entry.id)}
                    className={`flex w-full cursor-pointer flex-col gap-1 border-b border-[#2e2921] px-3 py-2 text-left transition-colors ${
                      isSelected ? 'bg-[#352e21]' : 'bg-transparent hover:bg-[#26221c]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1.5">
                      <span className="font-mono text-[10px] text-[#cfc7b8]">
                        {formatRealDateTime(entry.realTimestampMs)}
                      </span>
                      <div className="flex items-center gap-1">
                        <span
                          className={`inline-flex items-center gap-0.5 border px-1 py-0.5 text-[9px] font-bold ${kMeta.className}`}
                        >
                          {kMeta.isWar && <Swords className="h-2.5 w-2.5 shrink-0" />}
                          <span>{kMeta.label}</span>
                        </span>
                        <span
                          className={`inline-flex items-center gap-0.5 border px-1 py-0.5 text-[9px] font-bold ${meta.className}`}
                        >
                          {meta.icon}
                          <span>{meta.label}</span>
                        </span>
                      </div>
                    </div>
                    <div className="flex items-center justify-between gap-2 text-[11px]">
                      <span className="truncate font-bold text-[#f5e7c4]">{entry.reason}</span>
                      <span className="shrink-0 text-[10px] text-[#a89f8e]">
                        {entry.inGameDateText}
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-2 text-[10px]">
                      {entry.usedFallback ? (
                        <span className="text-[#f5978e]">予備ルール／前回計画で継続</span>
                      ) : (
                        <span className="text-[#8d8372]">AI反映済</span>
                      )}
                      {entry.tokenUsage && (
                        <span className="font-mono text-[#9e9585] tabular-nums">
                          {entry.tokenUsage.totalTokens} tok
                        </span>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>

            {/* 右カラム：詳細 */}
            <div className="game-scroll min-h-0 overflow-y-auto p-4">
              {selected && (
                <div className="flex flex-col gap-3">
                  <div className="flex flex-wrap items-start justify-between gap-2 border-b border-[#342f26] pb-2.5">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        {(() => {
                          const kMeta = kindBadgeMeta(selected);
                          return (
                            <span
                              className={`inline-flex items-center gap-1 border px-1.5 py-0.5 text-[10px] font-bold ${kMeta.className}`}
                            >
                              {kMeta.isWar && <Swords className="h-3 w-3 shrink-0" />}
                              <span>{kMeta.label}</span>
                            </span>
                          );
                        })()}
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
                            予備ルール／維持
                          </span>
                        )}
                      </div>
                      <div className="mt-1 flex flex-wrap gap-x-3 gap-y-0.5 text-[11px] text-[#a89f8e]">
                        <span>現実: {formatRealDateTime(selected.realTimestampMs)}</span>
                        <span>ゲーム内: {selected.inGameDateText}</span>
                        <span className="font-mono">{selected.modelName}</span>
                        {selected.tokenUsage && (
                          <span className="font-mono text-[#d4af6a] tabular-nums">
                            トークン 入力:{selected.tokenUsage.inputTokens} / 出力:{selected.tokenUsage.outputTokens} / 合計:{selected.tokenUsage.totalTokens}
                          </span>
                        )}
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
                        <div className="font-bold">失敗の原因（ゲームは停止せず安全に継続）</div>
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
                      const isWarEntry = selected.kind === 'war' || selected.reason === '戦争更新';
                      return (
                        <div
                          key={p.nationId}
                          className="flex flex-col gap-1.5 border border-[#3a342a] bg-[#24211c] p-3"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="flex items-center gap-1.5">
                              <span
                                className="inline-block h-2.5 w-2.5 shrink-0"
                                style={{ backgroundColor: color }}
                              />
                              <span className="text-xs font-bold text-[#f7f1e3]">
                                {p.nationName}
                              </span>
                              {(p.commanderName || p.commanderTrait) && (
                                <span className="text-[10px] text-[#c9bfa9]">
                                  （{p.commanderName ?? '指揮官'}
                                  {p.commanderTrait ? `・${p.commanderTrait}` : ''}）
                                </span>
                              )}
                            </div>
                            <span className="shrink-0 border border-[#4a4134] bg-[#1a1815] px-1.5 py-0.5 text-[10px] font-bold text-[#d4af6a]">
                              {p.personality}
                            </span>
                          </div>

                          {p.thought && (
                            <div className="border border-[#3a342a] bg-[#1a1815] px-2.5 py-1.5 text-[11px] text-[#e8dfcb]">
                              <span className="font-bold text-[#d4af6a]">思考: </span>
                              {p.thought}
                            </div>
                          )}

                          <div className="text-[11px] text-[#e8e0cf]">
                            <span className="font-bold text-[#b8ae9b]">方針: </span>
                            {p.strategySummary}
                          </div>

                          {/* 戦争更新：部隊命令一覧 */}
                          {isWarEntry && p.squadOrders && p.squadOrders.length > 0 && (
                            <div className="border border-[#47342f] bg-[#1f1816] p-2 text-[10px]">
                              <div className="mb-1 font-bold text-[#fca5a5]">部隊命令</div>
                              <div className="flex flex-col gap-1">
                                {p.squadOrders.map((so, idx) => (
                                  <div
                                    key={`${so.squadId}-${idx}`}
                                    className="flex flex-wrap items-center gap-x-2 gap-y-0.5 border-b border-[#332623] pb-1 last:border-b-0 last:pb-0 text-[#edd9d5]"
                                  >
                                    <span className="font-bold text-[#fde68a]">部隊{so.squadId}</span>
                                    <span className="tabular-nums">{so.size}名</span>
                                    <span className="border border-[#6b443e] bg-[#2e1e1b] px-1 py-0.5 font-bold text-[#fca5a5]">
                                      {SQUAD_ORDER_LABELS[so.order] ?? so.order}
                                    </span>
                                    <span>目標:{so.targetLabel}</span>
                                    <span>陣形:{so.formation}</span>
                                    <span className="tabular-nums">撤退:{Math.round(so.retreatAt * 100)}%</span>
                                    <span>条件:{so.until}</span>
                                    {so.thenOrder && (
                                      <span>次:{SQUAD_ORDER_LABELS[so.thenOrder] ?? so.thenOrder}</span>
                                    )}
                                  </div>
                                ))}
                              </div>
                            </div>
                          )}

                          {/* 定期更新：行動計画キュー */}
                          {(!isWarEntry || !p.squadOrders || p.squadOrders.length === 0) &&
                            (() => {
                              const steps =
                                p.actionQueueLabels && p.actionQueueLabels.length > 0
                                  ? p.actionQueueLabels
                                  : [p.plannedActionLabel];
                              return (
                                <div className="text-[11px] text-[#a9c7e8]">
                                  <div className="flex items-center justify-between gap-2 font-bold text-[#b8ae9b]">
                                    <span>行動計画（順番に実行）</span>
                                    {typeof p.estimatedTotalHours === 'number' && (
                                      <span className="font-mono text-[10px] text-[#d4af6a] tabular-nums">
                                        見積 {p.estimatedTotalHours}h
                                      </span>
                                    )}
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

                          {/* 開戦条件 */}
                          {p.warConditions && p.warConditions.length > 0 && (
                            <div className="border border-[#3f382d] bg-[#1e1b16] px-2 py-1.5 text-[10px]">
                              <div className="mb-0.5 font-bold text-[#d4af6a]">開戦条件</div>
                              <ul className="space-y-0.5 text-[#dfd6c4]">
                                {p.warConditions.map((wc, idx) => (
                                  <li key={idx}>
                                    {describeWarCondition(wc, nationNameLookup)}
                                  </li>
                                ))}
                              </ul>
                            </div>
                          )}

                          {/* 講和判断 */}
                          {p.peaceDecision && (
                            <div className="border border-[#35544a] bg-[#162420] px-2 py-1 text-[10px] text-[#9de3c7]">
                              <span className="font-bold">講和判断: </span>
                              {p.peaceDecision}
                            </div>
                          )}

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

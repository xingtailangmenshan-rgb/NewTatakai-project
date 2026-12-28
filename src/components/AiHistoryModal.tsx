import React, { useEffect, useMemo, useState } from 'react';
import { ChevronDown, ChevronRight, GitBranch, History, ScrollText, ShieldAlert, Swords, Target, X } from 'lucide-react';
import type { EnemyActionKind } from '../game/config';
import type { AiCallHistoryEntry, EnemyActionLogEntry, LastAiCallStatus } from '../game/types';

interface AiHistoryModalProps {
  history: AiCallHistoryEntry[];
  enemyActionLogs?: EnemyActionLogEntry[];
  lastStatus: LastAiCallStatus | null;
  inFlight: boolean;
  nationColorMap: Record<number, string>;
  onClose: () => void;
}

function actionBadgeMeta(action: EnemyActionKind): {
  label: string;
  className: string;
} {
  switch (action) {
    case '侵攻':
      return { label: '侵攻', className: 'border-[#9e3a32] bg-[#3a1916] text-[#fca5a5]' };
    case '防衛':
      return { label: '防衛', className: 'border-[#a37d35] bg-[#362a16] text-[#f7cc6f]' };
    case '撤退':
      return { label: '撤退', className: 'border-[#7c5a9e] bg-[#2a1f36] text-[#d8b4fe]' };
    case '講和':
      return { label: '講和', className: 'border-[#35544a] bg-[#162420] text-[#9de3c7]' };
    default:
      return { label: '内政', className: 'border-[#4a6280] bg-[#1a2533] text-[#a9cef5]' };
  }
}

function inferFallbackGoal(action: EnemyActionKind): string {
  switch (action) {
    case '侵攻':
      return '他国への侵攻・勢力拡大';
    case '防衛':
      return '自国領土と城下の防衛';
    case '撤退':
      return '戦力温存・戦線の立て直し';
    case '講和':
      return '外交安定・休戦確保';
    default:
      return '国力増強・内政基盤の整備';
  }
}

interface SubGoalBranch {
  subGoal: string;
  items: EnemyActionLogEntry[];
}

interface GoalBranch {
  goal: string;
  latestOrder: number;
  subGoals: SubGoalBranch[];
}

interface NationLogTree {
  nationId: number;
  nationName: string;
  personality: string;
  totalCount: number;
  goals: GoalBranch[];
}

export const AiHistoryModal: React.FC<AiHistoryModalProps> = ({
  enemyActionLogs = [],
  nationColorMap,
  onClose,
}) => {
  const [filterAction, setFilterAction] = useState<EnemyActionKind | 'all'>('all');
  const [filterNationId, setFilterNationId] = useState<number | 'all'>('all');
  const [collapsedNations, setCollapsedNations] = useState<Record<number, boolean>>({});
  const [collapsedGoals, setCollapsedGoals] = useState<Record<string, boolean>>({});

  const toggleNation = (id: number) => {
    setCollapsedNations((prev) => ({ ...prev, [id]: !prev[id] }));
  };
  const toggleGoal = (key: string) => {
    setCollapsedGoals((prev) => ({ ...prev, [key]: !prev[key] }));
  };
  const stopMapEvent = (e: React.SyntheticEvent) => {
    e.stopPropagation();
  };

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const nationList = useMemo(() => {
    const map = new Map<number, string>();
    for (const e of enemyActionLogs) {
      if (!map.has(e.nationId)) {
        map.set(e.nationId, e.nationName);
      }
    }
    return Array.from(map.entries())
      .map(([id, name]) => ({ id, name }))
      .sort((a, b) => a.id - b.id);
  }, [enemyActionLogs]);

  const filtered = useMemo(() => {
    return enemyActionLogs.filter((entry) => {
      if (filterAction !== 'all' && entry.action !== filterAction) return false;
      if (filterNationId !== 'all' && entry.nationId !== filterNationId) return false;
      return true;
    });
  }, [enemyActionLogs, filterAction, filterNationId]);

  const nationTrees = useMemo<NationLogTree[]>(() => {
    const byNation = new Map<number, EnemyActionLogEntry[]>();
    for (const entry of filtered) {
      const arr = byNation.get(entry.nationId);
      if (arr) arr.push(entry);
      else byNation.set(entry.nationId, [entry]);
    }

    const result: NationLogTree[] = [];
    const sortedNations = Array.from(byNation.entries()).sort((a, b) => a[0] - b[0]);

    for (const [nationId, entries] of sortedNations) {
      const goalMap = new Map<string, { latestOrder: number; subMap: Map<string, EnemyActionLogEntry[]> }>();

      for (const entry of entries) {
        const goal = entry.goal?.trim() || inferFallbackGoal(entry.action);
        const subGoal = entry.subGoal?.trim() || `${entry.action}の実行`;
        let gNode = goalMap.get(goal);
        if (!gNode) {
          gNode = { latestOrder: entry.id, subMap: new Map() };
          goalMap.set(goal, gNode);
        } else {
          gNode.latestOrder = Math.max(gNode.latestOrder, entry.id);
        }
        const subArr = gNode.subMap.get(subGoal);
        if (subArr) subArr.push(entry);
        else gNode.subMap.set(subGoal, [entry]);
      }

      const goals: GoalBranch[] = Array.from(goalMap.entries())
        .map(([goal, gNode]) => ({
          goal,
          latestOrder: gNode.latestOrder,
          subGoals: Array.from(gNode.subMap.entries()).map(([subGoal, items]) => ({
            subGoal,
            items,
          })),
        }))
        .sort((a, b) => b.latestOrder - a.latestOrder);

      const head = entries[0];
      result.push({
        nationId,
        nationName: head.nationName,
        personality: head.personality,
        totalCount: entries.length,
        goals,
      });
    }

    return result;
  }, [filtered]);

  const filterOptions: Array<{ value: EnemyActionKind | 'all'; label: string }> = [
    { value: 'all', label: 'すべて' },
    { value: '内政', label: '内政' },
    { value: '侵攻', label: '侵攻' },
    { value: '防衛', label: '防衛' },
    { value: '撤退', label: '撤退' },
    { value: '講和', label: '講和' },
  ];

  return (
    <div
      className="ui-panel pointer-events-auto fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-2 sm:p-4"
      data-ui-block="true"
      role="dialog"
      aria-modal="true"
      aria-label="敵の行動記録"
      onPointerDown={stopMapEvent}
      onTouchStart={stopMapEvent}
      onTouchMove={stopMapEvent}
      onWheel={stopMapEvent}
      onClick={onClose}
    >
      <div
        className="ui-panel flex max-h-[88dvh] w-full max-w-5xl flex-col overflow-hidden rounded-xl border border-[#6a5d47] bg-[#1c1a17]/98 text-[#f3efe6] shadow-[0_20px_52px_rgba(0,0,0,0.78)]"
        data-ui-block="true"
        onClick={stopMapEvent}
        onPointerDown={stopMapEvent}
        onTouchStart={stopMapEvent}
        onWheel={stopMapEvent}
      >
        {/* ヘッダー */}
        <div className="flex shrink-0 items-center justify-between gap-2 border-b border-[#3a342a] bg-[#24201b] px-4 py-3">
          <div className="flex items-center gap-2">
            <ScrollText className="h-4 w-4 text-[#d4af6a]" />
            <h2 className="text-sm sm:text-base font-bold tracking-wider text-[#f5e7c4]">
              敵の行動記録（国別・目標ツリー）
            </h2>
            <span className="border border-[#4a4134] bg-[#1c1915] px-1.5 py-0.5 text-[10px] font-bold text-[#d4af6a] tabular-nums">
              {filtered.length} / 100件
            </span>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="閉じる"
            className="flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded border border-[#4a4134] bg-[#26221c] text-[#dfd7c8] transition-colors hover:border-[#C9A227] hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* 国別 & 種別フィルタバー */}
        <div className="flex flex-col gap-2 border-b border-[#342f26] bg-[#24211c] px-4 py-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => setFilterNationId('all')}
                className={`cursor-pointer border px-2.5 py-1 text-[11px] font-bold transition-colors ${
                  filterNationId === 'all'
                    ? 'border-[#eab308] bg-[#362f1f] text-[#fffaf0]'
                    : 'border-[#3b352c] bg-[#1a1815] text-[#c7beae] hover:border-[#8f7a53]'
                }`}
              >
                全4か国
              </button>
              {nationList.map((n) => {
                const active = filterNationId === n.id;
                const color = nationColorMap[n.id] ?? '#d4af6a';
                return (
                  <button
                    key={n.id}
                    type="button"
                    onClick={() => setFilterNationId(n.id)}
                    className={`inline-flex cursor-pointer items-center gap-1.5 border px-2.5 py-1 text-[11px] font-bold transition-colors ${
                      active
                        ? 'border-[#eab308] bg-[#362f1f] text-[#fffaf0]'
                        : 'border-[#3b352c] bg-[#1a1815] text-[#c7beae] hover:border-[#8f7a53]'
                    }`}
                  >
                    <span className="h-2 w-2 shrink-0" style={{ backgroundColor: color }} />
                    <span>{n.name}</span>
                  </button>
                );
              })}
            </div>
            <span className="inline-flex items-center gap-1 text-[10px] text-[#a89f8e]">
              <ShieldAlert className="h-3 w-3 text-[#d4af6a]" />
              目標 → 施策 → 実行手順
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {filterOptions.map((opt) => {
              const active = filterAction === opt.value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => setFilterAction(opt.value)}
                  className={`cursor-pointer border px-2 py-0.5 text-[10px] font-bold transition-colors ${
                    active
                      ? 'border-[#d4af6a] bg-[#332c20] text-[#fffaf0]'
                      : 'border-[#342f26] bg-[#181613] text-[#afa695] hover:border-[#786a52]'
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* 国ごとの目標分岐ツリー */}
        {nationTrees.length === 0 ? (
          <div className="flex flex-1 flex-col items-center justify-center gap-2 p-10 text-center text-xs text-[#a89f8e]">
            <History className="h-7 w-7 text-[#6b604e]" />
            <p>該当する敵の行動記録はまだありません。</p>
            <p className="text-[11px] text-[#8d8372]">
              宮廷建設後にゲームが進むと、各国の目標・施策・具体的行動が枝分かれ形式で記録されます。
            </p>
          </div>
        ) : (
          <div className="game-scroll min-h-0 flex-1 space-y-3 overflow-y-auto overscroll-contain touch-pan-y p-3 sm:p-4">
            {nationTrees.map((nation) => {
              const color = nationColorMap[nation.nationId] ?? '#d4af6a';
              const isNationOpen = !collapsedNations[nation.nationId];
              return (
                <section
                  key={nation.nationId}
                  className="overflow-hidden rounded-lg border border-[#463e32] bg-[#221f1a]"
                >
                  {/* 国ヘッダー（折りたたみ対応） */}
                  <button
                    type="button"
                    onClick={() => toggleNation(nation.nationId)}
                    aria-expanded={isNationOpen}
                    className="flex w-full cursor-pointer flex-wrap items-center justify-between gap-2 bg-[#29251f] px-3.5 py-2.5 text-left hover:bg-[#322c24]"
                  >
                    <div className="flex items-center gap-2">
                      {isNationOpen ? (
                        <ChevronDown className="h-4 w-4 shrink-0 text-[#d4af6a]" />
                      ) : (
                        <ChevronRight className="h-4 w-4 shrink-0 text-[#a89f8e]" />
                      )}
                      <span
                        className="inline-block h-3 w-3 shrink-0"
                        style={{ backgroundColor: color }}
                      />
                      <h3 className="text-xs sm:text-sm font-bold tracking-wider text-[#f7f1e3]">
                        {nation.nationName}
                      </h3>
                      <span className="border border-[#4a4134] bg-[#1a1815] px-1.5 py-0.5 text-[10px] font-bold text-[#d4af6a]">
                        {nation.personality}
                      </span>
                    </div>
                    <span className="text-[10px] font-bold text-[#afa695] tabular-nums">
                      目標 {nation.goals.length}件 ／ 行動 {nation.totalCount}件
                    </span>
                  </button>

                  {/* 目標ノード一覧 */}
                  {isNationOpen && (
                    <div className="space-y-2.5 border-t border-[#342f26] p-3.5">
                      {nation.goals.map((g) => {
                        const gKey = `${nation.nationId}:${g.goal}`;
                        const isGoalOpen = !collapsedGoals[gKey];
                        return (
                          <div key={g.goal} className="overflow-hidden rounded border border-[#3a3329] bg-[#1a1815]">
                            <button
                              type="button"
                              onClick={() => toggleGoal(gKey)}
                              aria-expanded={isGoalOpen}
                              className="flex w-full cursor-pointer items-center justify-between gap-2 px-3 py-2 text-left hover:bg-[#221f19]"
                            >
                              <div className="flex items-center gap-2">
                                <Target className="h-3.5 w-3.5 shrink-0 text-[#f5cb5c]" />
                                <span className="text-[10px] font-bold text-[#d4af6a]">目標</span>
                                <span className="text-xs font-bold text-[#fffaf0]">{g.goal}</span>
                              </div>
                              {isGoalOpen ? (
                                <ChevronDown className="h-3.5 w-3.5 shrink-0 text-[#d4af6a]" />
                              ) : (
                                <ChevronRight className="h-3.5 w-3.5 shrink-0 text-[#a89f8e]" />
                              )}
                            </button>

                            {/* 第2階層：そのためにすること（施策） */}
                            {isGoalOpen && (
                              <div className="ml-3 mr-2 mb-3 mt-1 space-y-2.5 border-l-2 border-[#6e5c3e] pl-3">
                                {g.subGoals.map((sg) => (
                                  <div key={sg.subGoal}>
                                    <div className="flex items-center gap-1.5 text-[11px] font-bold text-[#e6d5a9]">
                                      <GitBranch className="h-3 w-3 shrink-0 text-[#c9a86a]" />
                                      <span className="text-[10px] text-[#9e937f]">施策：</span>
                                      <span>{sg.subGoal}</span>
                                    </div>

                                    {/* 第3階層：それのためにすること（実行行動） */}
                                    <div className="mt-1.5 ml-2 space-y-1 border-l border-[#423b30] pl-3">
                                      {sg.items.map((entry) => {
                                        const meta = actionBadgeMeta(entry.action);
                                        return (
                                          <div
                                            key={entry.id}
                                            className="flex flex-wrap items-start justify-between gap-2 bg-[#23201b] px-2.5 py-1.5"
                                          >
                                            <div className="flex min-w-0 flex-1 items-start gap-2">
                                              <span
                                                className={`mt-0.5 inline-flex shrink-0 items-center gap-1 border px-1.5 py-0.5 text-[9px] font-bold ${meta.className}`}
                                              >
                                                {entry.action === '侵攻' && (
                                                  <Swords className="h-2.5 w-2.5 shrink-0" />
                                                )}
                                                <span>{meta.label}</span>
                                              </span>
                                              <div className="min-w-0 flex-1 text-[11px] leading-relaxed text-[#e6dfd1]">
                                                {(entry.repeatCount ?? 1) > 1 && (
                                                  <span className="mr-1.5 inline-block border border-[#d4af6a]/70 bg-[#362c18] px-1.5 py-0.5 text-[9px] font-bold text-[#facc15] tabular-nums">
                                                    過去10日間で{entry.repeatCount}回
                                                  </span>
                                                )}
                                                <span>{entry.detail?.trim() || entry.reason}</span>
                                              </div>
                                            </div>
                                            <span className="shrink-0 font-mono text-[10px] text-[#9e9585] tabular-nums">
                                              {entry.inGameDateText}
                                            </span>
                                          </div>
                                        );
                                      })}
                                    </div>
                                  </div>
                                ))}
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </section>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};

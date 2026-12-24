import React, { useEffect, useState } from 'react';
import { History, ScrollText, ShieldAlert, Swords, X } from 'lucide-react';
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

export const AiHistoryModal: React.FC<AiHistoryModalProps> = ({
  enemyActionLogs = [],
  nationColorMap,
  onClose,
}) => {
  const [filterAction, setFilterAction] = useState<EnemyActionKind | 'all'>('all');

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const filtered =
    filterAction === 'all'
      ? enemyActionLogs
      : enemyActionLogs.filter((entry) => entry.action === filterAction);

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
            <ScrollText className="h-4 w-4 text-[#d4af6a]" />
            <h2 className="text-sm font-bold tracking-wider text-[#f5e7c4]">
              敵の行動記録（調査用）
            </h2>
            <span className="border border-[#4a4134] bg-[#26221c] px-1.5 py-0.5 text-[10px] font-bold text-[#d4af6a] tabular-nums">
              {filtered.length} 件
            </span>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="閉じる"
            className="flex h-8 w-8 cursor-pointer items-center justify-center text-[#bdb3a1] hover:bg-[#312d26] hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* フィルタバー */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#342f26] bg-[#24211c] px-4 py-2">
          <div className="flex flex-wrap items-center gap-1.5">
            {filterOptions.map((opt) => {
              const active = filterAction === opt.value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => setFilterAction(opt.value)}
                  className={`cursor-pointer border px-2.5 py-1 text-[11px] font-bold transition-colors ${
                    active
                      ? 'border-[#eab308] bg-[#362f1f] text-[#fffaf0]'
                      : 'border-[#3b352c] bg-[#1a1815] text-[#c7beae] hover:border-[#8f7a53]'
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
          <span className="inline-flex items-center gap-1 text-[10px] text-[#a89f8e]">
            <ShieldAlert className="h-3 w-3 text-[#d4af6a]" />
            ルール方式（外部AI通信は停止中）
          </span>
        </div>

        {/* 一覧 */}
        {filtered.length === 0 ? (
          <div className="flex flex-1 flex-col items-center justify-center gap-2 p-10 text-center text-xs text-[#a89f8e]">
            <History className="h-7 w-7 text-[#6b604e]" />
            <p>該当する敵の行動記録はまだありません。</p>
            <p className="text-[11px] text-[#8d8372]">
              宮廷建設後にゲームが進むと、敵4か国の内政・侵攻・防衛・撤退・講和の理由が1文ずつ記録されます。
            </p>
          </div>
        ) : (
          <div className="game-scroll min-h-0 flex-1 overflow-y-auto divide-y divide-[#2e2921]">
            {filtered.map((entry) => {
              const meta = actionBadgeMeta(entry.action);
              const color = nationColorMap[entry.nationId] ?? '#d4af6a';
              return (
                <div
                  key={entry.id}
                  className="flex flex-col gap-1 px-4 py-2.5 hover:bg-[#24211c]/80 sm:flex-row sm:items-center sm:justify-between sm:gap-4"
                >
                  <div className="flex min-w-0 flex-1 flex-col gap-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={`inline-flex items-center gap-1 border px-1.5 py-0.5 text-[10px] font-bold ${meta.className}`}
                      >
                        {entry.action === '侵攻' && <Swords className="h-2.5 w-2.5 shrink-0" />}
                        <span>{meta.label}</span>
                      </span>
                      <span className="inline-flex items-center gap-1.5 text-xs font-bold text-[#f7f1e3]">
                        <span
                          className="inline-block h-2.5 w-2.5 shrink-0"
                          style={{ backgroundColor: color }}
                        />
                        {entry.nationName}
                      </span>
                      <span className="border border-[#4a4134] bg-[#1a1815] px-1.5 py-0.5 text-[10px] font-bold text-[#d4af6a]">
                        {entry.personality}
                      </span>
                    </div>
                    <p className="text-xs leading-relaxed text-[#e6dfd1]">{entry.reason}</p>
                  </div>
                  <div className="shrink-0 font-mono text-[10px] text-[#a89f8e] tabular-nums">
                    {entry.inGameDateText}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};

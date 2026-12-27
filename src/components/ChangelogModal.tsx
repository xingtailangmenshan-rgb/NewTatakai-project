import React, { useEffect } from 'react';
import { History, X } from 'lucide-react';
import { CHANGELOG_ENTRIES } from '../game/changelog';

interface ChangelogModalProps {
  onClose: () => void;
}

export const ChangelogModal: React.FC<ChangelogModalProps> = ({ onClose }) => {
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  return (
    <div
      className="ui-panel pointer-events-auto fixed inset-0 z-50 flex items-center justify-center bg-black/62 px-4"
      onClick={onClose}
    >
      <div
        className="ui-panel flex max-h-[82vh] w-full max-w-lg flex-col border border-[#594f40] bg-[#1c1a17]/98 text-[#f3efe6] shadow-[0_18px_42px_rgba(0,0,0,0.72)]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-[#342f26] px-4 py-2.5">
          <div className="flex items-center gap-2">
            <History className="h-4 w-4 text-[#d4af6a]" />
            <h2 className="text-sm font-bold tracking-wider text-[#f5e7c4]">更新履歴</h2>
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

        <div className="game-scroll flex-1 overflow-y-auto p-4">
          <div className="flex flex-col gap-3">
            {CHANGELOG_ENTRIES.map((entry, idx) => (
              <article
                key={entry.version}
                className={`border p-3 ${
                  idx === 0
                    ? 'border-[#d4af6a]/75 bg-[#2a241a]'
                    : 'border-[#383228] bg-[#24211c]'
                }`}
              >
                <div className="flex items-baseline justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="bg-[#362f1f] px-1.5 py-0.5 text-[11px] font-bold text-[#f5cb5c] tabular-nums">
                      Ver. {entry.version}
                    </span>
                    <span className="text-[10px] font-medium text-[#a9a08f]">{entry.date}</span>
                    <span className="text-[10px] text-[#8f8778] tabular-nums">
                      {entry.timestamp ?? '日時記録なし'}
                    </span>
                  </div>
                  {idx === 0 && (
                    <span className="text-[10px] font-bold text-[#88df84]">最新</span>
                  )}
                </div>
                <h3 className="mt-1.5 text-xs font-bold text-[#f7f1e3]">{entry.title}</h3>
                <ul className="mt-1.5 flex list-disc flex-col gap-1 pl-4 text-[11px] leading-snug text-[#d8d0c0]">
                  {entry.items.map((item, i) => (
                    <li key={i}>{item}</li>
                  ))}
                </ul>
              </article>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};

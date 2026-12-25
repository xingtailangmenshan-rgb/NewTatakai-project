import React, { useEffect, useState } from 'react';
import { ChevronDown, ChevronRight, HelpCircle, X } from 'lucide-react';
import { HELP_GLOSSARY, HELP_TIPS } from '../game/changelog';

interface HelpModalProps {
  onClose: () => void;
}

export const HelpModal: React.FC<HelpModalProps> = ({ onClose }) => {
  const [tab, setTab] = useState<'tips' | 'glossary'>('tips');
  const [openKeys, setOpenKeys] = useState<Record<string, boolean>>({});

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const toggleItem = (key: string) => {
    setOpenKeys((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const stopMapEvent = (e: React.SyntheticEvent) => {
    e.stopPropagation();
  };

  return (
    <div
      className="ui-panel pointer-events-auto fixed inset-0 z-50 flex items-center justify-center bg-black/62 p-2 sm:p-4"
      data-ui-block="true"
      role="dialog"
      aria-modal="true"
      aria-label="ヘルプ"
      onPointerDown={stopMapEvent}
      onTouchStart={stopMapEvent}
      onTouchMove={stopMapEvent}
      onWheel={stopMapEvent}
      onClick={onClose}
    >
      <div
        className="ui-panel flex max-h-[88dvh] w-full max-w-4xl flex-col overflow-hidden rounded-xl border border-[#6a5d47] bg-[#1c1a17]/98 text-[#f3efe6] shadow-[0_20px_52px_rgba(0,0,0,0.78)]"
        data-ui-block="true"
        onClick={stopMapEvent}
        onPointerDown={stopMapEvent}
        onTouchStart={stopMapEvent}
        onWheel={stopMapEvent}
      >
        {/* 共通ヘッダー（右上の閉じるボタン位置固定） */}
        <div className="flex shrink-0 items-center justify-between gap-2 border-b border-[#3a342a] bg-[#24201b] px-4 py-3">
          <div className="flex items-center gap-2">
            <HelpCircle className="h-4 w-4 text-[#d4af6a]" />
            <h2 className="text-sm sm:text-base font-bold tracking-wider text-[#f5e7c4]">
              ヘルプ（tips・用語解説）
            </h2>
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

        {/* 2タブ：tips / 用語解説 */}
        <div className="grid shrink-0 grid-cols-2 border-b border-[#342f26] bg-[#161411]">
          <button
            type="button"
            onClick={() => setTab('tips')}
            className={`cursor-pointer py-2.5 text-xs sm:text-sm font-bold tracking-wider transition-colors ${
              tab === 'tips'
                ? 'border-b-2 border-[#eab308] bg-[#26221b] text-[#fffaf0]'
                : 'text-[#a9a08f] hover:text-[#e9e1d0]'
            }`}
          >
            tips（{HELP_TIPS.length}）
          </button>
          <button
            type="button"
            onClick={() => setTab('glossary')}
            className={`cursor-pointer py-2.5 text-xs sm:text-sm font-bold tracking-wider transition-colors ${
              tab === 'glossary'
                ? 'border-b-2 border-[#eab308] bg-[#26221b] text-[#fffaf0]'
                : 'text-[#a9a08f] hover:text-[#e9e1d0]'
            }`}
          >
            用語解説（{HELP_GLOSSARY.length}）
          </button>
        </div>

        <div className="game-scroll flex-1 min-h-0 overflow-y-auto overscroll-contain touch-pan-y p-3 sm:p-4">
          {tab === 'tips' ? (
            <div className="flex flex-col gap-2">
              {HELP_TIPS.map((tip, idx) => {
                const key = `tip-${idx}`;
                const isOpen = openKeys[key] ?? idx < 2;
                return (
                  <article
                    key={tip.title}
                    className="overflow-hidden rounded-lg border border-[#3d362c] bg-[#221f1a]"
                  >
                    <button
                      type="button"
                      onClick={() => toggleItem(key)}
                      aria-expanded={isOpen}
                      className="flex w-full cursor-pointer items-center justify-between gap-2 px-4 py-3 text-left text-xs sm:text-sm font-bold text-[#f5cb5c] hover:bg-[#2a261f]"
                    >
                      <span>{tip.title}</span>
                      {isOpen ? (
                        <ChevronDown className="h-4 w-4 shrink-0 text-[#d4af6a]" />
                      ) : (
                        <ChevronRight className="h-4 w-4 shrink-0 text-[#a89f8e]" />
                      )}
                    </button>
                    {isOpen && (
                      <p className="border-t border-[#342f26] bg-[#1a1815] px-4 py-3 text-xs leading-relaxed text-[#dfd7c8]">
                        {tip.body}
                      </p>
                    )}
                  </article>
                );
              })}
            </div>
          ) : (
            <dl className="flex flex-col gap-2">
              {HELP_GLOSSARY.map((entry, idx) => {
                const key = `gl-${idx}`;
                const isOpen = openKeys[key] ?? idx < 3;
                return (
                  <div
                    key={entry.term}
                    className="overflow-hidden rounded-lg border border-[#3d362c] bg-[#221f1a]"
                  >
                    <button
                      type="button"
                      onClick={() => toggleItem(key)}
                      aria-expanded={isOpen}
                      className="flex w-full cursor-pointer items-center justify-between gap-2 px-4 py-3 text-left text-xs sm:text-sm font-bold text-[#d4af6a] hover:bg-[#2a261f]"
                    >
                      <dt>{entry.term}</dt>
                      {isOpen ? (
                        <ChevronDown className="h-4 w-4 shrink-0 text-[#d4af6a]" />
                      ) : (
                        <ChevronRight className="h-4 w-4 shrink-0 text-[#a89f8e]" />
                      )}
                    </button>
                    {isOpen && (
                      <dd className="border-t border-[#342f26] bg-[#1a1815] px-4 py-3 text-xs leading-relaxed text-[#dfd7c8]">
                        {entry.desc}
                      </dd>
                    )}
                  </div>
                );
              })}
            </dl>
          )}
        </div>
      </div>
    </div>
  );
};

import React, { useEffect, useState } from 'react';
import { HelpCircle, X } from 'lucide-react';
import { HELP_GLOSSARY, HELP_TIPS } from '../game/changelog';

interface HelpModalProps {
  onClose: () => void;
}

export const HelpModal: React.FC<HelpModalProps> = ({ onClose }) => {
  const [tab, setTab] = useState<'tips' | 'glossary'>('tips');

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
            <HelpCircle className="h-4 w-4 text-[#d4af6a]" />
            <h2 className="text-sm font-bold tracking-wider text-[#f5e7c4]">ヘルプ</h2>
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

        {/* 2タブ：tips / 用語解説 */}
        <div className="grid grid-cols-2 border-b border-[#342f26] bg-[#161411]">
          <button
            type="button"
            onClick={() => setTab('tips')}
            className={`cursor-pointer py-2.5 text-xs font-bold tracking-wider transition-colors ${
              tab === 'tips'
                ? 'border-b-2 border-[#eab308] bg-[#26221b] text-[#fffaf0]'
                : 'text-[#a9a08f] hover:text-[#e9e1d0]'
            }`}
          >
            tips
          </button>
          <button
            type="button"
            onClick={() => setTab('glossary')}
            className={`cursor-pointer py-2.5 text-xs font-bold tracking-wider transition-colors ${
              tab === 'glossary'
                ? 'border-b-2 border-[#eab308] bg-[#26221b] text-[#fffaf0]'
                : 'text-[#a9a08f] hover:text-[#e9e1d0]'
            }`}
          >
            用語解説
          </button>
        </div>

        <div className="game-scroll flex-1 overflow-y-auto p-4">
          {tab === 'tips' ? (
            <div className="flex flex-col gap-2.5">
              {HELP_TIPS.map((tip) => (
                <article
                  key={tip.title}
                  className="border border-[#383228] bg-[#24211c] p-3"
                >
                  <h3 className="text-xs font-bold text-[#f5cb5c]">{tip.title}</h3>
                  <p className="mt-1 text-[11px] leading-relaxed text-[#dfd7c8]">
                    {tip.body}
                  </p>
                </article>
              ))}
            </div>
          ) : (
            <dl className="flex flex-col gap-2">
              {HELP_GLOSSARY.map((entry) => (
                <div
                  key={entry.term}
                  className="border border-[#383228] bg-[#24211c] p-3"
                >
                  <dt className="text-xs font-bold text-[#d4af6a]">{entry.term}</dt>
                  <dd className="mt-1 text-[11px] leading-relaxed text-[#dfd7c8]">
                    {entry.desc}
                  </dd>
                </div>
              ))}
            </dl>
          )}
        </div>
      </div>
    </div>
  );
};

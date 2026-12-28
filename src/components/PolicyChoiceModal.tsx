import React, { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import { gameAudio } from '../game/audio';
import { getEraDef, getPoliciesForEra, type CivPolicyDef, type EraIndex } from '../game/config';
import { EraCrownIcon, GoldIcon, SwordSlashIcon } from './Icons';

interface PolicyChoiceModalProps {
  open: boolean;
  era: EraIndex | null;
  onChoosePolicy: (era: EraIndex, policyId: string) => void;
  onDefer: () => void;
}

export const PolicyChoiceModal: React.FC<PolicyChoiceModalProps> = ({
  open,
  era,
  onChoosePolicy,
  onDefer,
}) => {
  const policies: CivPolicyDef[] = era !== null && era >= 1 ? getPoliciesForEra(era) : [];
  const [focusIdx, setFocusIdx] = useState(0);

  useEffect(() => {
    if (open) setFocusIdx(0);
  }, [open, era]);

  useEffect(() => {
    if (!open || era === null || policies.length === 0) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement | null)?.tagName === 'INPUT') return;
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        gameAudio.play('ui_cancel', 'PolicyChoiceModal.defer');
        onDefer();
      } else if (e.key === 'ArrowLeft' || e.key === 'a' || e.key === 'A') {
        e.preventDefault();
        e.stopPropagation();
        setFocusIdx(0);
      } else if (e.key === 'ArrowRight' || e.key === 'd' || e.key === 'D') {
        e.preventDefault();
        e.stopPropagation();
        setFocusIdx(Math.min(policies.length - 1, 1));
      } else if (e.key === '1' && policies[0]) {
        e.preventDefault();
        e.stopPropagation();
        onChoosePolicy(era, policies[0].id);
      } else if (e.key === '2' && policies[1]) {
        e.preventDefault();
        e.stopPropagation();
        onChoosePolicy(era, policies[1].id);
      } else if (e.key === 'Enter' && policies[focusIdx]) {
        e.preventDefault();
        e.stopPropagation();
        onChoosePolicy(era, policies[focusIdx].id);
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [open, era, policies, focusIdx, onChoosePolicy, onDefer]);

  if (!open || era === null || policies.length === 0) return null;

  const eraDef = getEraDef(era);

  return (
    <div
      className="pointer-events-auto fixed inset-0 z-[92] flex items-center justify-center bg-black/75 p-3 sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-label="文明方針の選択"
      data-ui-block="true"
      onPointerDown={(e) => e.stopPropagation()}
      onTouchStart={(e) => e.stopPropagation()}
      onWheel={(e) => e.stopPropagation()}
    >
      <div className="ui-panel relative flex max-h-[90vh] w-full max-w-[720px] flex-col border-2 border-[#fde047] bg-gradient-to-b from-[#2b1a14]/98 via-[#1b1511]/98 to-[#130f0c]/98 text-[#f3efe6] shadow-[0_0_52px_rgba(250,204,21,0.28)]">
        <div className="flex items-center justify-between border-b-2 border-[#8c3227]/75 bg-gradient-to-r from-[#3a1612] via-[#2b1811] to-[#3a1612] px-4 py-3 sm:px-6">
          <div className="flex items-center gap-2.5">
            <EraCrownIcon className="h-6 w-6 shrink-0" />
            <div>
              <h2 className="text-base font-bold tracking-wider text-[#fde047] sm:text-lg">
                {eraDef.numeral} {eraDef.name} — 国家方針の選択
              </h2>
              <p className="text-[11px] text-[#e6d5a7]/85">
                いずれか1つを恒久採用（キー 1 / 2 またはタップで決定）
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              gameAudio.play('ui_cancel', 'PolicyChoiceModal.deferBtn');
              onDefer();
            }}
            aria-label="後で決める"
            className="flex h-11 w-11 cursor-pointer items-center justify-center border border-[#5a4e3d] bg-[#2a251d] text-[#d6cbb7] hover:border-[#f5cb5c] hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="game-scroll grid grid-cols-1 gap-4 overflow-y-auto p-4 sm:grid-cols-2 sm:p-6">
          {policies.map((pol, idx) => {
            const isEcon = pol.branch === 'economy';
            const focused = idx === focusIdx;
            return (
              <div
                key={pol.id}
                onMouseEnter={() => setFocusIdx(idx)}
                className={`flex flex-col justify-between border-2 p-4 transition-colors ${
                  focused
                    ? 'border-[#fde047] bg-[#282015]'
                    : 'border-[#4a4134] bg-[#1e1a15] hover:border-[#d4af6a]'
                }`}
              >
                <div>
                  <div className="flex items-center justify-between gap-2 border-b border-[#3a3327] pb-2.5">
                    <div className="flex items-center gap-2">
                      {isEcon ? (
                        <GoldIcon className="h-6 w-6 shrink-0" />
                      ) : (
                        <SwordSlashIcon className="h-6 w-6 shrink-0" />
                      )}
                      <div>
                        <div className="text-[10px] font-bold tracking-wider text-[#d4af6a]">
                          {pol.subtitle}
                        </div>
                        <h3 className="text-base font-bold text-[#fff7e2]">{pol.title}</h3>
                      </div>
                    </div>
                    <span className="border border-[#5a4e3d] bg-[#16130e] px-2 py-0.5 text-xs font-bold text-[#f5cb5c] tabular-nums">
                      [{idx + 1}]
                    </span>
                  </div>

                  <div className="mt-3 border border-[#383124] bg-[#16130f] p-3 text-xs leading-relaxed font-bold text-[#88df84]">
                    {pol.effectText}
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => onChoosePolicy(era, pol.id)}
                  className="mc-btn mc-btn-primary mt-4 flex min-h-[44px] w-full cursor-pointer items-center justify-center text-sm font-bold tracking-wider text-[#fffaf0]"
                >
                  この方針を採用する（{idx + 1}）
                </button>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};

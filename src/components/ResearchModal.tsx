import React, { useEffect, useMemo, useRef, useState } from 'react';
import { X, Check, Lock, Sparkles, ChevronLeft, ChevronRight } from 'lucide-react';
import {
  GAME_CONFIG,
  normalizeWeaponType,
  type ResourceAmount,
  type ResourceKey,
  type WeaponType,
} from '../game/config';
import type { WeaponResearchState } from '../game/types';
import { gameAudio } from '../game/audio';
import { SoldierPreview3D } from './SoldierPreview3D';

const RESOURCE_LABEL: Record<ResourceKey, string> = {
  gold: '金',
  food: '食糧',
  wood: '木',
  stone: '石',
};

function formatHours(hours: number): string {
  if (hours >= 24) {
    const d = Math.floor(hours / 24);
    const h = Math.round(hours % 24);
    return h > 0 ? `${d}日${h}時間` : `${d}日`;
  }
  return `${Math.round(hours)}時間`;
}

interface ResearchCardItem {
  key: string;
  weapon: 'sword' | 'bow';
  level: number;
  era: string;
  unitName: string;
  className: string;
  flavorDesc: string;
  cost: Partial<ResourceAmount>;
  hours: number;
  status: 'done' | 'researching' | 'available' | 'locked';
  progressPct: number;
  remainingHours: number;
  canAfford: boolean;
}

interface ResearchModalProps {
  open: boolean;
  weaponResearch: WeaponResearchState;
  resources: ResourceAmount;
  onStartResearch: (weapon: WeaponType) => void;
  onClose: () => void;
}

/**
 * ver.0.30：鍛冶屋「研究」画面（縦長カード一覧・タッチ＆キーボード両対応）
 * - カード上半分：次に研究する兵士の3D姿
 * - カード下半分（上）：名前と兵科名
 * - カード下半分（下）：世界観説明のみ（性能数値は一切書かない）
 */
export const ResearchModal: React.FC<ResearchModalProps> = ({
  open,
  weaponResearch,
  resources,
  onStartResearch,
  onClose,
}) => {
  const cards = useMemo<ResearchCardItem[]>(() => {
    const classes: Array<'sword' | 'bow'> = ['sword', 'bow'];
    const out: ResearchCardItem[] = [];
    for (const wt of classes) {
      const curLv = Math.max(
        weaponResearch.levels[wt] ?? 0,
        wt === 'sword' ? weaponResearch.levels.spear ?? 0 : 0
      );
      const tiers = GAME_CONFIG.weaponResearch.tiers[wt];
      for (const tier of tiers) {
        const active = weaponResearch.queue.find(
          (q) => normalizeWeaponType(q.weapon) === wt && q.targetLevel === tier.level
        );
        const canAfford = (Object.entries(tier.cost) as Array<[ResourceKey, number]>).every(
          ([k, v]) => (resources[k] ?? 0) >= (v ?? 0)
        );
        const status: ResearchCardItem['status'] =
          tier.level <= curLv
            ? 'done'
            : active
              ? 'researching'
              : tier.level === curLv + 1
                ? 'available'
                : 'locked';
        const progressPct = active
          ? Math.max(
              0,
              Math.min(100, ((active.totalHours - active.remainingHours) / active.totalHours) * 100)
            )
          : 0;
        out.push({
          key: `${wt}_${tier.level}`,
          weapon: wt,
          level: tier.level,
          era: tier.era,
          unitName: tier.unitName,
          className: tier.className,
          flavorDesc: tier.flavorDesc,
          cost: tier.cost,
          hours: tier.hours,
          status,
          progressPct,
          remainingHours: active?.remainingHours ?? 0,
          canAfford,
        });
      }
    }
    return out;
  }, [weaponResearch, resources]);

  const [selectedIdx, setSelectedIdx] = useState(0);
  const cardRefs = useRef<Array<HTMLDivElement | null>>([]);
  const hasAnyQueue = weaponResearch.queue.length > 0;

  useEffect(() => {
    if (!open) return;
    const firstAvail = cards.findIndex((c) => c.status === 'available' || c.status === 'researching');
    setSelectedIdx(firstAvail >= 0 ? firstAvail : 0);
  }, [open, cards.length]);

  useEffect(() => {
    if (!open) return;
    const el = cardRefs.current[selectedIdx];
    if (el && typeof el.scrollIntoView === 'function') {
      el.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' });
    }
  }, [open, selectedIdx]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        gameAudio.play('ui_cancel', 'ResearchModal.onKeyDown(Escape)');
        onClose();
      } else if (e.key === 'ArrowRight' || e.key === 'd' || e.key === 'D') {
        e.preventDefault();
        setSelectedIdx((prev) => Math.min(cards.length - 1, prev + 1));
      } else if (e.key === 'ArrowLeft' || e.key === 'a' || e.key === 'A') {
        e.preventDefault();
        setSelectedIdx((prev) => Math.max(0, prev - 1));
      } else if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        const card = cards[selectedIdx];
        if (card && card.status === 'available' && card.canAfford && !hasAnyQueue) {
          onStartResearch(card.weapon);
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, cards, selectedIdx, hasAnyQueue, onStartResearch, onClose]);

  if (!open) return null;

  return (
    <div
      className="pointer-events-auto fixed inset-0 z-[90] flex items-center justify-center bg-black/72 p-3 sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-label="兵科研究画面"
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          gameAudio.play('ui_cancel', 'ResearchModal.backdrop');
          onClose();
        }
      }}
    >
      <div className="ui-panel relative flex max-h-[92vh] w-full max-w-[1080px] flex-col border-2 border-[#d4af6a]/80 bg-[#1a1712]/98 text-[#f3efe6] shadow-2xl">
        {/* ヘッダー */}
        <div className="flex items-center justify-between border-b border-[#3f3728] px-4 py-3 sm:px-6">
          <div>
            <h2 className="text-base font-bold tracking-wider text-[#f5cb5c] sm:text-lg">
              鍛冶屋 — 兵科研究
            </h2>
            <p className="text-[10px] text-[#a89f8e] sm:text-xs">
              左右キー・スワイプで選択 ／ Enter・タップで研究開始 ／ Escで閉じる
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setSelectedIdx((prev) => Math.max(0, prev - 1))}
              disabled={selectedIdx <= 0}
              className="flex h-9 w-9 cursor-pointer items-center justify-center border border-[#4a4132] bg-[#25211a] text-[#e6d5a7] hover:border-[#d4af6a] disabled:opacity-35"
              aria-label="前のカード"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => setSelectedIdx((prev) => Math.min(cards.length - 1, prev + 1))}
              disabled={selectedIdx >= cards.length - 1}
              className="flex h-9 w-9 cursor-pointer items-center justify-center border border-[#4a4132] bg-[#25211a] text-[#e6d5a7] hover:border-[#d4af6a] disabled:opacity-35"
              aria-label="次のカード"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => {
                gameAudio.play('ui_cancel', 'ResearchModal.close');
                onClose();
              }}
              className="flex h-9 w-9 cursor-pointer items-center justify-center border border-[#5a4e3d] bg-[#2a251d] text-[#d6cbb7] hover:border-[#f5cb5c] hover:text-white"
              aria-label="閉じる"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* 縦長カード一覧（横スクロール＋タッチスワイプ対応） */}
        <div className="flex-1 overflow-x-auto overflow-y-auto px-4 py-5 sm:px-6">
          <div className="flex snap-x snap-mandatory gap-4 pb-2">
            {cards.map((card, idx) => {
              const isSelected = idx === selectedIdx;
              const costText = (Object.entries(card.cost) as Array<[ResourceKey, number]>)
                .map(([k, v]) => `${RESOURCE_LABEL[k]}${v}`)
                .join(' · ');

              return (
                <div
                  key={card.key}
                  ref={(el) => {
                    cardRefs.current[idx] = el;
                  }}
                  onClick={() => setSelectedIdx(idx)}
                  className={`flex h-[430px] w-[228px] shrink-0 snap-center cursor-pointer flex-col overflow-hidden border-2 transition-all sm:w-[244px] ${
                    isSelected
                      ? 'border-[#facc15] bg-[#241f16] shadow-[0_0_20px_rgba(250,204,21,0.28)]'
                      : 'border-[#3f3728] bg-[#1e1b15] hover:border-[#8f7a53]'
                  } ${card.status === 'locked' ? 'opacity-72' : ''}`}
                >
                  {/* 上半分：3D兵士プレビュー */}
                  <div className="relative flex h-[52%] w-full flex-col items-center justify-center border-b border-[#3a3326] bg-gradient-to-b from-[#2f281c] via-[#1f1b14] to-[#16130e]">
                    <span className="absolute left-2.5 top-2 border border-[#6e5d3d] bg-[#16130e]/90 px-2 py-0.5 text-[10px] font-bold tracking-wider text-[#e6c77b]">
                      {card.era}
                    </span>
                    <span className="absolute right-2.5 top-2 text-[10px] font-bold text-[#a89f8e] tabular-nums">
                      Lv.{card.level}
                    </span>
                    <SoldierPreview3D
                      weapon={card.weapon}
                      level={card.level}
                      mode="snapshot"
                      className="h-44 w-44"
                    />
                    {card.status === 'done' && (
                      <div className="absolute bottom-2 right-2 flex items-center gap-1 border border-[#4ade80]/70 bg-[#142a1c]/92 px-2 py-0.5 text-[10px] font-bold text-[#86efac]">
                        <Check className="h-3 w-3" />
                        <span>完了</span>
                      </div>
                    )}
                    {card.status === 'locked' && (
                      <div className="absolute bottom-2 right-2 flex items-center gap-1 border border-[#64748b]/70 bg-[#1a1f28]/92 px-2 py-0.5 text-[10px] font-bold text-[#cbd5e1]">
                        <Lock className="h-3 w-3" />
                        <span>未解放</span>
                      </div>
                    )}
                  </div>

                  {/* 下半分（上）：名前と兵科名 */}
                  <div className="border-b border-[#332c20] px-3.5 pt-3 pb-2">
                    <div className="text-base font-bold tracking-wide text-[#fff7e2]">
                      {card.unitName}
                    </div>
                    <div className="mt-0.5 text-[11px] font-semibold text-[#d4af6a]">
                      {card.className}
                    </div>
                  </div>

                  {/* 下半分（下）：世界観説明のみ（性能数値は記載しない） */}
                  <div className="flex flex-1 flex-col justify-between px-3.5 py-2.5">
                    <p className="text-[11px] leading-relaxed text-[#cfc6b4]">
                      {card.flavorDesc}
                    </p>

                    <div className="mt-2">
                      {card.status === 'researching' ? (
                        <div>
                          <div className="mb-1 flex items-center justify-between text-[10px] font-bold text-[#facc15] tabular-nums">
                            <span>研究進行中</span>
                            <span>{Math.round(card.progressPct)}%</span>
                          </div>
                          <div className="h-2 w-full overflow-hidden bg-[#12100c]">
                            <div
                              className="h-full bg-[#eab308] transition-all"
                              style={{ width: `${card.progressPct}%` }}
                            />
                          </div>
                        </div>
                      ) : card.status === 'done' ? (
                        <div className="flex h-9 items-center justify-center border border-[#3d6b47] bg-[#1e3123] text-xs font-bold text-[#88df84]">
                          研究済み
                        </div>
                      ) : card.status === 'available' ? (
                        <>
                          <div className="mb-1.5 text-center text-[10px] text-[#b8ae9c] tabular-nums">
                            {costText} ／ {formatHours(card.hours)}
                          </div>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onStartResearch(card.weapon);
                            }}
                            disabled={!card.canAfford || hasAnyQueue}
                            className="mc-btn mc-btn-primary h-9 w-full cursor-pointer text-xs font-bold text-[#fffaf0] disabled:cursor-not-allowed disabled:opacity-40"
                          >
                            {hasAnyQueue
                              ? '他の研究が進行中'
                              : !card.canAfford
                                ? '資源不足'
                                : '研究する'}
                          </button>
                        </>
                      ) : (
                        <>
                          <div className="mb-1.5 text-center text-[10px] text-[#9e9585] tabular-nums">
                            {costText} ／ {formatHours(card.hours)}
                          </div>
                          <div className="flex h-9 items-center justify-center border border-[#3a3326] bg-[#16130e] text-[11px] font-bold text-[#7d7567]">
                            前段階の研究が必要
                          </div>
                        </>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
};

interface ResearchRevealModalProps {
  reveal: { weapon: WeaponType; level: number } | null;
  onClose: () => void;
}

/**
 * ver.0.30：黄色い完了アイコンが付いた鍛冶屋を開いた時の祝福・解説画面
 * 中央に3D兵士を表示する
 */
export const ResearchRevealModal: React.FC<ResearchRevealModalProps> = ({ reveal, onClose }) => {
  useEffect(() => {
    if (!reveal) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' || e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        gameAudio.play('ui_confirm', 'ResearchRevealModal.closeKey');
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [reveal, onClose]);

  if (!reveal) return null;

  const normWeapon = normalizeWeaponType(reveal.weapon);
  const tier = GAME_CONFIG.weaponResearch.tiers[normWeapon].find((t) => t.level === reveal.level);
  if (!tier) return null;

  return (
    <div
      className="pointer-events-auto fixed inset-0 z-[95] flex items-center justify-center bg-black/78 p-4"
      role="dialog"
      aria-modal="true"
      aria-label="研究完了"
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          gameAudio.play('ui_confirm', 'ResearchRevealModal.backdrop');
          onClose();
        }
      }}
    >
      <div className="ui-panel relative flex w-full max-w-[440px] flex-col items-center border-2 border-[#facc15] bg-gradient-to-b from-[#2b2314] via-[#1c1811] to-[#13100b] px-6 py-6 text-center text-[#f7f1e3] shadow-[0_0_40px_rgba(250,204,21,0.35)]">
        <div className="mb-1 flex items-center gap-1.5 text-xs font-bold tracking-[0.2em] text-[#facc15]">
          <Sparkles className="h-4 w-4" />
          <span>研究完了</span>
          <Sparkles className="h-4 w-4" />
        </div>
        <div className="text-[11px] font-bold text-[#d4af6a]">
          {tier.era} ・ Lv.{tier.level}
        </div>
        <h2 className="mt-1 text-2xl font-bold tracking-wider text-[#fff9e6]">
          {tier.unitName}
        </h2>
        <div className="mt-0.5 text-xs font-semibold text-[#e6c77b]">{tier.className}</div>

        {/* 中央：回転する3D兵士 */}
        <div className="my-4 flex h-[250px] w-full items-center justify-center border border-[#5a4a2a]/60 bg-[radial-gradient(circle_at_center,rgba(250,204,21,0.18),rgba(16,14,10,0.85))]">
          <SoldierPreview3D weapon={normWeapon} level={tier.level} mode="live" className="h-full w-full" />
        </div>

        <p className="mb-5 text-sm leading-relaxed text-[#d9d0be]">{tier.flavorDesc}</p>

        <button
          type="button"
          onClick={() => {
            gameAudio.play('ui_confirm', 'ResearchRevealModal.confirm');
            onClose();
          }}
          className="mc-btn mc-btn-primary h-11 w-full max-w-[240px] cursor-pointer text-sm font-bold tracking-wider text-[#fffaf0]"
        >
          確認（Enter）
        </button>
      </div>
    </div>
  );
};

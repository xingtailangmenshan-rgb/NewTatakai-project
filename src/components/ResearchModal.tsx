import React, { useEffect, useMemo, useRef, useState } from 'react';
import { X, Check, Sparkles, ChevronLeft, ChevronRight } from 'lucide-react';
import {
  GAME_CONFIG,
  getBuildingDisplayName,
  getEraDef,
  normalizeWeaponType,
  type EraIndex,
  type ResourceAmount,
  type ResourceKey,
  type WeaponType,
} from '../game/config';
import type { WeaponResearchState } from '../game/types';
import { gameAudio } from '../game/audio';
import { BoostLightningIcon } from './Icons';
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

function formatMmSs(hours: number): string {
  const totalMin = Math.max(0, Math.ceil(hours * 60));
  const h = Math.floor(totalMin / 60);
  const m = totalMin % 60;
  return `${h}:${String(m).padStart(2, '0')}`;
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
  status: 'done' | 'researching' | 'available' | 'eraLocked';
  requiredEraName?: string;
  progressPct: number;
  remainingHours: number;
  canAfford: boolean;
}

interface ResearchModalProps {
  open: boolean;
  nationEra?: EraIndex;
  weaponResearch: WeaponResearchState;
  resources: ResourceAmount;
  boostCooldownRemainingHours?: number;
  onStartResearch: (weapon: WeaponType) => void;
  onBoostResearch?: (useFree?: boolean) => void;
  onClose: () => void;
}

/**
 * ver.0.33：工房／鍛冶屋「研究」画面（6時代・時代上限ロック・即時完了加速対応）
 */
export const ResearchModal: React.FC<ResearchModalProps> = ({
  open,
  nationEra = 0,
  weaponResearch,
  resources,
  boostCooldownRemainingHours = 0,
  onStartResearch,
  onBoostResearch,
  onClose,
}) => {
  const facilityName = getBuildingDisplayName('blacksmith', nationEra);
  const maxEraLevel = getEraDef(nationEra).maxResearchLevel;
  const freeBoostReady = boostCooldownRemainingHours <= 0;
  const cards = useMemo<ResearchCardItem[]>(() => {
    const classes: Array<'sword' | 'bow'> = ['sword', 'bow'];
    const out: ResearchCardItem[] = [];
    for (const wt of classes) {
      const curLv = Math.max(
        weaponResearch.levels[wt] ?? 0,
        wt === 'sword' ? weaponResearch.levels.spear ?? 0 : 0
      );
      const tiers = GAME_CONFIG.weaponResearch.tiers[wt];
      const maxLv = tiers.length;
      const active = weaponResearch.queue.find((q) => normalizeWeaponType(q.weapon) === wt);

      // 次に研究できる段階（研究進行中はその段階、すべて完了済なら最終段階を表示）
      const targetLv = active ? active.targetLevel : Math.min(maxLv, curLv + 1);
      const tier = tiers.find((t) => t.level === targetLv) ?? tiers[tiers.length - 1];
      if (!tier) continue;

      const isMaxDone = !active && curLv >= maxLv;
      const isEraLocked = !active && !isMaxDone && targetLv > maxEraLevel;
      const reqEraIdx = Math.min(5, Math.max(0, targetLv - 1)) as EraIndex;
      const canAfford = (Object.entries(tier.cost) as Array<[ResourceKey, number]>).every(
        ([k, v]) => (resources[k] ?? 0) >= (v ?? 0)
      );
      const status: ResearchCardItem['status'] = active
        ? 'researching'
        : isMaxDone
          ? 'done'
          : isEraLocked
            ? 'eraLocked'
            : 'available';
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
        className: wt === 'bow' ? '遠距離兵科' : '近接兵科',
        flavorDesc: tier.flavorDesc,
        cost: tier.cost,
        hours: tier.hours,
        status,
        requiredEraName: isEraLocked ? getEraDef(reqEraIdx).name : undefined,
        progressPct,
        remainingHours: active?.remainingHours ?? 0,
        canAfford,
      });
    }
    return out;
  }, [weaponResearch, resources, maxEraLevel]);

  const [selectedIdx, setSelectedIdx] = useState(0);
  const cardRefs = useRef<Array<HTMLDivElement | null>>([]);
  const hasAnyQueue = weaponResearch.queue.length > 0;

  useEffect(() => {
    if (!open) return;
    const firstAvail = cards.findIndex((c) => c.status === 'researching' || c.status === 'available');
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
        e.stopPropagation();
        gameAudio.play('ui_cancel', 'ResearchModal.onKeyDown(Escape)');
        onClose();
      } else if (e.key === 'ArrowRight' || e.key === 'd' || e.key === 'D') {
        e.preventDefault();
        e.stopPropagation();
        setSelectedIdx((prev) => Math.min(cards.length - 1, prev + 1));
      } else if (e.key === 'ArrowLeft' || e.key === 'a' || e.key === 'A') {
        e.preventDefault();
        e.stopPropagation();
        setSelectedIdx((prev) => Math.max(0, prev - 1));
      } else if ((e.key === 'b' || e.key === 'B') && hasAnyQueue && onBoostResearch) {
        e.preventDefault();
        e.stopPropagation();
        onBoostResearch(freeBoostReady);
      } else if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        e.stopPropagation();
        const card = cards[selectedIdx];
        if (card && card.status === 'available' && card.canAfford && !hasAnyQueue) {
          onStartResearch(card.weapon);
        }
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [open, cards, selectedIdx, hasAnyQueue, freeBoostReady, onBoostResearch, onStartResearch, onClose]);

  if (!open) return null;

  return (
    <div
      className="pointer-events-auto fixed inset-0 z-[90] flex items-center justify-center bg-black/74 p-3 sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-label="兵科研究画面"
      data-ui-block="true"
      onPointerDown={(e) => e.stopPropagation()}
      onTouchStart={(e) => e.stopPropagation()}
      onWheel={(e) => e.stopPropagation()}
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          gameAudio.play('ui_cancel', 'ResearchModal.backdrop');
          onClose();
        }
      }}
    >
      <div className="ui-panel relative flex max-h-[92vh] w-full max-w-[760px] flex-col border-2 border-[#d4af6a] bg-gradient-to-b from-[#231914]/98 via-[#1a1511]/98 to-[#14100d]/98 text-[#f3efe6] shadow-[0_0_48px_rgba(212,175,106,0.22)]">
        {/* ヘッダー（朱漆・金箔調） */}
        <div className="flex items-center justify-between border-b-2 border-[#8c3227]/70 bg-gradient-to-r from-[#3a1612]/90 via-[#2a1912]/90 to-[#3a1612]/90 px-4 py-3 sm:px-6">
          <div>
            <h2 className="text-base font-bold tracking-wider text-[#fde047] sm:text-lg">
              {facilityName} — 兵科研究（{getEraDef(nationEra).numeral} {getEraDef(nationEra).name}）
            </h2>
            <p className="text-[10px] text-[#e6d5a7]/80 sm:text-xs">
              選択した兵科は3Dがゆっくり回転 ／ 左右キー・タップで切替 ／ Enterで研究開始
            </p>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setSelectedIdx((prev) => Math.max(0, prev - 1))}
              disabled={selectedIdx <= 0}
              className="flex h-11 w-11 cursor-pointer items-center justify-center border border-[#4a4132] bg-[#25211a] text-[#e6d5a7] hover:border-[#d4af6a] disabled:opacity-35"
              aria-label="前の兵科"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => setSelectedIdx((prev) => Math.min(cards.length - 1, prev + 1))}
              disabled={selectedIdx >= cards.length - 1}
              className="flex h-11 w-11 cursor-pointer items-center justify-center border border-[#4a4132] bg-[#25211a] text-[#e6d5a7] hover:border-[#d4af6a] disabled:opacity-35"
              aria-label="次の兵科"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => {
                gameAudio.play('ui_cancel', 'ResearchModal.close');
                onClose();
              }}
              className="flex h-11 w-11 cursor-pointer items-center justify-center border border-[#5a4e3d] bg-[#2a251d] text-[#d6cbb7] hover:border-[#f5cb5c] hover:text-white"
              aria-label="閉じる"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* 次に研究できる兵科（近接兵科・遠距離兵科の各1枠） */}
        <div className="flex-1 overflow-y-auto px-4 py-5 sm:px-6">
          <div className="grid grid-cols-1 justify-items-center gap-5 sm:grid-cols-2">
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
                  className={`flex h-[460px] w-full max-w-[300px] cursor-pointer flex-col overflow-hidden border-2 transition-all ${
                    isSelected
                      ? 'border-[#facc15] bg-[#241f16] shadow-[0_0_24px_rgba(250,204,21,0.3)]'
                      : 'border-[#3f3728] bg-[#1e1b15] hover:border-[#8f7a53]'
                  }`}
                >
                  {/* 上半分：選択中はゆっくり回転する3Dプレビュー */}
                  <div className="relative flex h-[54%] w-full flex-col items-center justify-center border-b border-[#3a3326] bg-[radial-gradient(circle_at_center,rgba(234,179,8,0.14),rgba(20,17,12,0.95))]">
                    <span className="absolute left-2.5 top-2 border border-[#6e5d3d] bg-[#16130e]/90 px-2 py-0.5 text-[10px] font-bold tracking-wider text-[#e6c77b]">
                      {card.era}
                    </span>
                    <span className="absolute right-2.5 top-2 border border-[#4f4634] bg-[#16130e]/90 px-2 py-0.5 text-[10px] font-bold text-[#f5e7c4] tabular-nums">
                      Lv.{card.level}
                    </span>
                    <SoldierPreview3D
                      weapon={card.weapon}
                      level={card.level}
                      mode={isSelected ? 'live' : 'snapshot'}
                      className="h-52 w-52"
                    />
                    {card.status === 'done' && (
                      <div className="absolute bottom-2 right-2 flex items-center gap-1 border border-[#4ade80]/70 bg-[#142a1c]/92 px-2 py-0.5 text-[10px] font-bold text-[#86efac]">
                        <Check className="h-3 w-3" />
                        <span>最大レベル到達</span>
                      </div>
                    )}
                    {isSelected && (
                      <div className="absolute bottom-2 left-2.5 text-[10px] font-semibold text-[#facc15]/90">
                        選択中
                      </div>
                    )}
                  </div>

                  {/* 下半分（上）：名前と兵科名（「近接兵科」「遠距離兵科」） */}
                  <div className="border-b border-[#332c20] px-4 pt-3 pb-2">
                    <div className="text-lg font-bold tracking-wide text-[#fff7e2]">
                      {card.unitName}
                    </div>
                    <div className="mt-0.5 text-xs font-bold text-[#d4af6a]">
                      {card.className}
                    </div>
                  </div>

                  {/* 下半分（下）：世界観説明のみ（性能数値は一切非掲載） */}
                  <div className="flex flex-1 flex-col justify-between px-4 py-3">
                    <p className="text-xs leading-relaxed text-[#cfc6b4]">{card.flavorDesc}</p>

                    <div className="mt-2">
                      {card.status === 'researching' ? (
                        <div>
                          <div className="mb-1 flex items-center justify-between text-[11px] font-bold text-[#facc15] tabular-nums">
                            <span>研究進行中 · 残{formatMmSs(card.remainingHours)}</span>
                            <span>{Math.round(card.progressPct)}%</span>
                          </div>
                          <div className="h-2.5 w-full overflow-hidden bg-[#12100c]">
                            <div
                              className="h-full bg-[#eab308] transition-all"
                              style={{ width: `${card.progressPct}%` }}
                            />
                          </div>
                          {onBoostResearch && (() => {
                            const goldCost = Math.max(15, Math.ceil(Math.max(0.2, card.remainingHours) * 12));
                            const canGold = resources.gold >= goldCost;
                            return (
                              <div className="mt-2 grid grid-cols-2 gap-1.5">
                                <button
                                  type="button"
                                  disabled={!freeBoostReady}
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    onBoostResearch(true);
                                  }}
                                  className="flex min-h-[44px] cursor-pointer items-center justify-center gap-1 border border-[#4c9655] bg-[#1a331e] px-2 text-[10px] font-bold text-[#c7f5cc] hover:bg-[#244729] disabled:cursor-not-allowed disabled:opacity-45"
                                >
                                  <BoostLightningIcon className="h-3.5 w-3.5 shrink-0" />
                                  <span>{freeBoostReady ? '無料加速 (B)' : `回復待`}</span>
                                </button>
                                <button
                                  type="button"
                                  disabled={!canGold}
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    onBoostResearch(false);
                                  }}
                                  className="flex min-h-[44px] cursor-pointer items-center justify-center border border-[#ca8a04] bg-[#362912] px-2 text-[10px] font-bold text-[#fde68a] hover:bg-[#4a3717] disabled:cursor-not-allowed disabled:opacity-45"
                                >
                                  金{goldCost}即完了
                                </button>
                              </div>
                            );
                          })()}
                        </div>
                      ) : card.status === 'done' ? (
                        <div className="flex min-h-[44px] items-center justify-center border border-[#3d6b47] bg-[#1e3123] text-xs font-bold text-[#88df84]">
                          全段階の研究を完了
                        </div>
                      ) : card.status === 'eraLocked' ? (
                        <div className="flex min-h-[44px] items-center justify-center border border-[#8c3227]/70 bg-[#2a1512] text-xs font-bold text-[#fca5a5]">
                          宮廷の{card.requiredEraName}到達で解放
                        </div>
                      ) : (
                        <>
                          <div className="mb-1.5 text-center text-[11px] text-[#b8ae9c] tabular-nums">
                            {costText} ／ {formatHours(card.hours)}
                          </div>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setSelectedIdx(idx);
                              onStartResearch(card.weapon);
                            }}
                            disabled={!card.canAfford || hasAnyQueue}
                            className="mc-btn mc-btn-primary min-h-[44px] w-full cursor-pointer text-xs font-bold text-[#fffaf0] disabled:cursor-not-allowed disabled:opacity-40"
                          >
                            {hasAnyQueue
                              ? '他の研究が進行中'
                              : !card.canAfford
                                ? '資源不足'
                                : `Lv.${card.level} を研究する`}
                          </button>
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
 * 黄色い完了アイコンが付いた鍛冶屋を開いた時の祝福・解説画面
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
        <div className="mt-0.5 text-xs font-semibold text-[#e6c77b]">
          {normWeapon === 'bow' ? '遠距離兵科' : '近接兵科'}
        </div>

        {/* 中央：ゆっくり回転する3D兵士 */}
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

import React, { useEffect, useState } from 'react';
import { ArrowUpCircle, Check, Lock, Sparkles, X } from 'lucide-react';
import { gameAudio } from '../game/audio';
import {
  ERAS,
  GAME_CONFIG,
  getBuildingDisplayName,
  getBuildingUnlockEra,
  getBuildingUpgradeEffectsList,
  getEraDef,
  getPoliciesForEra,
  type BuildingType,
  type EraIndex,
  type ResourceKey,
} from '../game/config';
import {
  BuildingGlyph,
  DirectionArrowIcon,
  EraCrownIcon,
  GoldIcon,
  RiceBaleIcon,
  StarRankIcon,
  StoneIcon,
  SwordSlashIcon,
  WoodIcon,
} from './Icons';

interface EraRoadmapModalProps {
  open: boolean;
  currentEra: EraIndex;
  eraPolicies: Partial<Record<EraIndex, string>>;
  resources: Record<ResourceKey, number>;
  capitalBuildingId?: string;
  upgradingToEra?: EraIndex;
  upgradeRemainingHours?: number;
  upgradeTotalHours?: number;
  canUpgradeEra: boolean;
  onUpgradeCapital: (capitalId: string) => void;
  onClose: () => void;
}

const RES_META: Record<ResourceKey, { label: string; Icon: React.FC<{ className?: string }> }> = {
  wood: { label: '木', Icon: WoodIcon },
  stone: { label: '石', Icon: StoneIcon },
  food: { label: '食', Icon: RiceBaleIcon },
  gold: { label: '金', Icon: GoldIcon },
};

function formatMmSs(hours: number): string {
  const totalMin = Math.max(0, Math.ceil(hours * 60));
  const h = Math.floor(totalMin / 60);
  const m = totalMin % 60;
  return `${h}:${String(m).padStart(2, '0')}`;
}

export const EraRoadmapModal: React.FC<EraRoadmapModalProps> = ({
  open,
  currentEra,
  eraPolicies,
  resources,
  capitalBuildingId,
  upgradingToEra,
  upgradeRemainingHours,
  upgradeTotalHours,
  canUpgradeEra,
  onUpgradeCapital,
  onClose,
}) => {
  const [inspectEra, setInspectEra] = useState<EraIndex>(currentEra);

  useEffect(() => {
    if (open) {
      const next = Math.min(5, currentEra + 1) as EraIndex;
      setInspectEra(currentEra < 5 ? next : currentEra);
    }
  }, [open, currentEra]);

  const eraDef = getEraDef(inspectEra);
  const nextEra = currentEra < 5 ? ((currentEra + 1) as EraIndex) : null;
  const nextEraDef = nextEra !== null ? getEraDef(nextEra) : null;
  const canAffordNext =
    nextEraDef !== null &&
    (Object.entries(nextEraDef.upgradeCost) as Array<[ResourceKey, number]>).every(
      ([k, v]) => (resources[k] ?? 0) >= (v ?? 0)
    );

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement | null)?.tagName === 'INPUT') return;
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        gameAudio.play('ui_cancel', 'EraRoadmapModal.close');
        onClose();
      } else if (e.key === 'ArrowLeft' || e.key === 'a' || e.key === 'A') {
        e.preventDefault();
        e.stopPropagation();
        setInspectEra((prev) => Math.max(0, prev - 1) as EraIndex);
      } else if (e.key === 'ArrowRight' || e.key === 'd' || e.key === 'D') {
        e.preventDefault();
        e.stopPropagation();
        setInspectEra((prev) => Math.min(5, prev + 1) as EraIndex);
      } else if (e.key === 'Enter') {
        if (
          capitalBuildingId &&
          nextEra !== null &&
          inspectEra === nextEra &&
          canUpgradeEra &&
          canAffordNext &&
          upgradingToEra === undefined
        ) {
          e.preventDefault();
          e.stopPropagation();
          onUpgradeCapital(capitalBuildingId);
        }
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [
    open,
    capitalBuildingId,
    nextEra,
    inspectEra,
    canUpgradeEra,
    canAffordNext,
    upgradingToEra,
    onUpgradeCapital,
    onClose,
  ]);

  if (!open) return null;

  const unlockedHere: BuildingType[] = GAME_CONFIG.buildingOrder.filter(
    (bType) => getBuildingUnlockEra(bType) === eraDef.index
  );
  const eraPoliciesList = eraDef.index >= 1 ? getPoliciesForEra(eraDef.index) : [];
  const chosenPolicyId = eraPolicies[eraDef.index];
  const upgradeCostEntries = (Object.entries(eraDef.upgradeCost) as Array<[ResourceKey, number]>).filter(
    ([, v]) => (v ?? 0) > 0
  );
  const capitalDeltas =
    eraDef.index >= 1
      ? getBuildingUpgradeEffectsList('capital', ((eraDef.index - 1) as EraIndex), eraDef.index)
      : [];

  return (
    <div
      className="pointer-events-auto fixed inset-0 z-[88] flex items-center justify-center bg-black/72 p-3 sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-label="時代進歩と文明年表"
      data-ui-block="true"
      onPointerDown={(e) => e.stopPropagation()}
      onTouchStart={(e) => e.stopPropagation()}
      onWheel={(e) => e.stopPropagation()}
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          gameAudio.play('ui_cancel', 'EraRoadmapModal.backdrop');
          onClose();
        }
      }}
    >
      <div className="ui-panel relative flex max-h-[90vh] w-full max-w-[840px] flex-col border-2 border-[#d4af6a] bg-gradient-to-b from-[#231914]/98 via-[#1a1511]/98 to-[#14100d]/98 text-[#f3efe6] shadow-[0_24px_64px_rgba(0,0,0,0.8)]">
        {/* ヘッダー */}
        <div className="flex items-center justify-between border-b-2 border-[#8c3227]/75 bg-gradient-to-r from-[#3a1612]/92 via-[#281811]/92 to-[#3a1612]/92 px-4 py-3 sm:px-6">
          <div className="flex items-center gap-2.5">
            <EraCrownIcon className="h-6 w-6 shrink-0" />
            <div>
              <h2 className="text-base font-bold tracking-wider text-[#fde047] sm:text-lg">
                文明の歩みと時代進化
              </h2>
              <p className="text-[11px] text-[#e6d5a7]/85">
                現在の時代：{getEraDef(currentEra).numeral} {getEraDef(currentEra).name} ／ 左右キー・タップで各時代を確認
              </p>
            </div>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setInspectEra((prev) => Math.max(0, prev - 1) as EraIndex)}
              disabled={inspectEra <= 0}
              aria-label="前の時代"
              className="flex h-11 w-11 cursor-pointer items-center justify-center border border-[#4a4134] bg-[#24211c] hover:border-[#d4af6a] disabled:opacity-35"
            >
              <DirectionArrowIcon dir="left" className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => setInspectEra((prev) => Math.min(5, prev + 1) as EraIndex)}
              disabled={inspectEra >= 5}
              aria-label="次の時代"
              className="flex h-11 w-11 cursor-pointer items-center justify-center border border-[#4a4134] bg-[#24211c] hover:border-[#d4af6a] disabled:opacity-35"
            >
              <DirectionArrowIcon dir="right" className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => {
                gameAudio.play('ui_cancel', 'EraRoadmapModal.closeBtn');
                onClose();
              }}
              aria-label="閉じる"
              className="flex h-11 w-11 cursor-pointer items-center justify-center border border-[#5a4e3d] bg-[#2a251d] text-[#d6cbb7] hover:border-[#f5cb5c] hover:text-white"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* 6時代タイムラインタブ */}
        <div className="grid grid-cols-3 gap-1.5 border-b border-[#3a342a] bg-[#1b1713] p-2.5 sm:grid-cols-6 sm:px-4">
          {ERAS.map((eItem) => {
            const isCurrent = eItem.index === currentEra;
            const isDone = eItem.index < currentEra;
            const isNext = eItem.index === currentEra + 1;
            const isSelected = eItem.index === inspectEra;
            return (
              <button
                key={eItem.id}
                type="button"
                onClick={() => {
                  gameAudio.play('ui_confirm', `EraRoadmapModal.select(${eItem.name})`);
                  setInspectEra(eItem.index);
                }}
                className={`flex min-h-[56px] cursor-pointer flex-col items-center justify-center gap-0.5 border px-2 py-1.5 text-center transition-colors ${
                  isSelected
                    ? 'border-2 border-[#facc15] bg-[#362b19] text-[#fff9e6]'
                    : isCurrent
                      ? 'border-[#d4af6a] bg-[#292116] text-[#f5e7c4]'
                      : isDone
                        ? 'border-[#4c9655]/70 bg-[#18261b] text-[#b4e8ba]'
                        : 'border-[#3a342a] bg-[#221e19] text-[#a89f8e] hover:border-[#7c6b4d]'
                }`}
              >
                <div className="flex items-center gap-1 text-[10px] font-bold">
                  <span style={{ color: eItem.accentHex }}>{eItem.numeral}</span>
                  {isDone && <Check className="h-3 w-3 text-[#7fd17c]" />}
                  {isCurrent && <Sparkles className="h-3 w-3 text-[#fde047]" />}
                  {!isDone && !isCurrent && !isNext && <Lock className="h-3 w-3 text-[#7d7567]" />}
                </div>
                <div className="text-xs font-bold">{eItem.name}</div>
                <div className="text-[9px] text-[#c7beae]">
                  {isCurrent
                    ? '現在'
                    : isDone
                      ? '達成済'
                      : isNext
                        ? '次の時代'
                        : '未解放'}
                </div>
              </button>
            );
          })}
        </div>

        {/* 選択時代詳細 */}
        <div className="game-scroll flex-1 overflow-y-auto p-4 sm:p-6">
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            {/* 左カラム：時代恩恵 & 解放施設 */}
            <div className="flex flex-col gap-3">
              <div className="border border-[#4a4134] bg-[#221e19] p-3.5">
                <div className="flex items-center justify-between border-b border-[#3a342a] pb-2">
                  <div className="flex items-center gap-2">
                    <span
                      className="inline-flex h-7 w-7 items-center justify-center border border-[#d4af6a]/70 bg-[#171410] text-sm font-black"
                      style={{ color: eraDef.accentHex }}
                    >
                      {eraDef.numeral}
                    </span>
                    <div>
                      <div className="text-sm font-bold text-[#fef08a]">{eraDef.name}</div>
                      <div className="text-[10px] text-[#b4aa98]">
                        到達で兵科研究上限 Lv.{eraDef.maxResearchLevel} まで開放
                      </div>
                    </div>
                  </div>
                  <div className="flex items-center gap-0.5">
                    {Array.from({ length: 6 }, (_, i) => (
                      <StarRankIcon key={i} className="h-3.5 w-3.5" filled={i <= eraDef.index} />
                    ))}
                  </div>
                </div>

                <div className="mt-2.5 grid grid-cols-2 gap-2 text-[11px] tabular-nums">
                  <div className="flex items-center justify-between border border-[#342f26] bg-[#1a1713] px-2.5 py-1.5">
                    <span className="text-[#a89f8e]">採集・生産</span>
                    <span className="font-bold text-[#7fd17c]">
                      {Math.round(eraDef.bonuses.gatherRateMult * 100)}%
                    </span>
                  </div>
                  <div className="flex items-center justify-between border border-[#342f26] bg-[#1a1713] px-2.5 py-1.5">
                    <span className="text-[#a89f8e]">建設・改修</span>
                    <span className="font-bold text-[#f5cb5c]">
                      {Math.round(eraDef.bonuses.buildSpeedMult * 100)}%
                    </span>
                  </div>
                  <div className="flex items-center justify-between border border-[#342f26] bg-[#1a1713] px-2.5 py-1.5">
                    <span className="text-[#a89f8e]">行軍速度</span>
                    <span className="font-bold text-[#93c5fd]">
                      {Math.round(eraDef.bonuses.marchSpeedMult * 100)}%
                    </span>
                  </div>
                  <div className="flex items-center justify-between border border-[#342f26] bg-[#1a1713] px-2.5 py-1.5">
                    <span className="text-[#a89f8e]">略奪収穫</span>
                    <span className="font-bold text-[#fca5a5]">
                      {Math.round(eraDef.bonuses.lootMult * 100)}%
                    </span>
                  </div>
                </div>

                <div className="mt-2 text-[10px] text-[#cfc7b8]">
                  伐採所基準生産（木こり2名・30分毎）：
                  <span className="ml-1 font-bold text-[#f5cb5c] tabular-nums">
                    木材 {eraDef.lumberPer30MinPair}
                  </span>
                </div>
              </div>

              {/* 新規解放施設 */}
              <div className="border border-[#4a4134] bg-[#221e19] p-3.5">
                <div className="mb-2 text-xs font-bold text-[#d4af6a]">
                  この時代で解禁される施設・要素
                </div>
                {unlockedHere.length === 0 ? (
                  <p className="text-[11px] text-[#b4aa98]">{eraDef.unlockSummary}</p>
                ) : (
                  <div className="grid grid-cols-2 gap-1.5">
                    {unlockedHere.map((bt) => (
                      <div
                        key={bt}
                        className="flex items-center gap-2 border border-[#342f26] bg-[#191612] px-2 py-1.5"
                      >
                        <BuildingGlyph type={bt} className="h-6 w-6 shrink-0" />
                        <div className="min-w-0">
                          <div className="truncate text-[11px] font-bold text-[#f7f1e3]">
                            {getBuildingDisplayName(bt, eraDef.index)}
                          </div>
                          <div className="truncate text-[9px] text-[#9e9585]">
                            {GAME_CONFIG.buildings[bt].category}
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>

            {/* 右カラム：文明方針・進化費用と効果比較 */}
            <div className="flex flex-col gap-3">
              {/* 文明方針 */}
              <div className="border border-[#4a4134] bg-[#221e19] p-3.5">
                <div className="mb-2 text-xs font-bold text-[#d4af6a]">
                  時代到達時の文明方針（択一）
                </div>
                {eraPoliciesList.length === 0 ? (
                  <div className="text-[11px] text-[#a89f8e]">
                    原始時代では基本統治から開始します。石器時代以降、時代進化のたびに内政・軍事いずれかの方針を選択できます。
                  </div>
                ) : (
                  <div className="flex flex-col gap-2">
                    {eraPoliciesList.map((pol) => {
                      const isChosen = chosenPolicyId === pol.id;
                      const isEcon = pol.branch === 'economy';
                      return (
                        <div
                          key={pol.id}
                          className={`border px-3 py-2 ${
                            isChosen
                              ? 'border-[#facc15] bg-[#332917]'
                              : 'border-[#342f26] bg-[#191612]'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <div className="flex items-center gap-1.5 text-xs font-bold text-[#f7f1e3]">
                              {isEcon ? (
                                <GoldIcon className="h-4 w-4 shrink-0" />
                              ) : (
                                <SwordSlashIcon className="h-4 w-4 shrink-0" />
                              )}
                              <span>{pol.title}</span>
                            </div>
                            {isChosen && (
                              <span className="border border-[#facc15]/70 bg-[#241b0c] px-1.5 py-0.5 text-[9px] font-bold text-[#fde047]">
                                採用中
                              </span>
                            )}
                          </div>
                          <div className="mt-1 text-[10px] text-[#7fd17c]">{pol.effectText}</div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* 宮廷進化コスト & 性能変化 */}
              {eraDef.index >= 1 && (
                <div className="border border-[#8c3227]/75 bg-[#261611]/92 p-3.5">
                  <div className="mb-2 flex items-center justify-between">
                    <span className="text-xs font-bold text-[#fef08a]">
                      {eraDef.name}への進化条件・宮廷の変化
                    </span>
                    {eraDef.upgradeHours > 0 && (
                      <span className="text-[11px] font-bold text-[#f5cb5c] tabular-nums">
                        所要 {eraDef.upgradeHours}時間
                      </span>
                    )}
                  </div>

                  {upgradeCostEntries.length > 0 && (
                    <div className="mb-2.5 flex flex-wrap gap-2 text-[11px] tabular-nums">
                      {upgradeCostEntries.map(([rk, amt]) => {
                        const Meta = RES_META[rk];
                        const ok = (resources[rk] ?? 0) >= amt;
                        return (
                          <div
                            key={rk}
                            className={`flex items-center gap-1 border px-2 py-1 ${
                              ok
                                ? 'border-[#4a4134] bg-[#1a1612] text-[#f3efe6]'
                                : 'border-[#b91c1c] bg-[#331312] text-[#fca5a5]'
                            }`}
                          >
                            <Meta.Icon className="h-3.5 w-3.5" />
                            <span>
                              {Meta.label} {amt}
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  )}

                  {capitalDeltas.length > 0 && (
                    <div className="mb-3 border border-[#3a2a20] bg-[#19130f] px-2.5 py-2 text-[10px] tabular-nums">
                      {capitalDeltas.map((d) => (
                        <div key={d.label} className="flex items-center justify-between py-0.5">
                          <span className="text-[#b4aa98]">{d.label}</span>
                          <span>
                            <span className="text-[#cfc7b8]">{d.before}</span>
                            <span className="mx-1 text-[#9e9585]">→</span>
                            <span className="font-bold text-[#7fd17c]">{d.after}</span>
                            <span className="ml-1 text-[#fde047]">({d.delta})</span>
                          </span>
                        </div>
                      ))}
                    </div>
                  )}

                  {upgradingToEra === eraDef.index && upgradeTotalHours ? (
                    <div className="border border-[#d4af6a]/70 bg-[#291a12] px-3 py-2">
                      <div className="flex items-center justify-between text-[11px] font-bold text-[#fde047] tabular-nums">
                        <span>{eraDef.name}へ進化中</span>
                        <span>残 {formatMmSs(upgradeRemainingHours ?? 0)}</span>
                      </div>
                      <div className="mt-1.5 h-2 w-full bg-[#15110d]">
                        <div
                          className="h-full bg-gradient-to-r from-[#f59e0b] to-[#fde047]"
                          style={{
                            width: `${Math.max(
                              0,
                              Math.min(
                                100,
                                ((upgradeTotalHours - (upgradeRemainingHours ?? 0)) /
                                  upgradeTotalHours) *
                                  100
                              )
                            )}%`,
                          }}
                        />
                      </div>
                    </div>
                  ) : nextEra === eraDef.index && capitalBuildingId ? (
                    <button
                      type="button"
                      disabled={!canUpgradeEra || !canAffordNext || upgradingToEra !== undefined}
                      onClick={() => {
                        onUpgradeCapital(capitalBuildingId);
                        onClose();
                      }}
                      className="mc-btn mc-btn-primary flex min-h-[44px] w-full cursor-pointer items-center justify-center gap-2 text-xs font-bold text-[#fffaf0] disabled:cursor-not-allowed disabled:opacity-45"
                    >
                      <ArrowUpCircle className="h-4 w-4" />
                      <span>
                        {upgradingToEra !== undefined
                          ? '別の進化が進行中'
                          : !canAffordNext
                            ? '資源が不足しています'
                            : `宮廷を${eraDef.name}へ進化させる（Enter）`}
                      </span>
                    </button>
                  ) : eraDef.index <= currentEra ? (
                    <div className="flex min-h-[44px] items-center justify-center border border-[#3d6b47] bg-[#1a2b1e] text-xs font-bold text-[#88df84]">
                      到達済み
                    </div>
                  ) : (
                    <div className="flex min-h-[44px] items-center justify-center border border-[#4a4134] bg-[#1b1713] text-xs text-[#a89f8e]">
                      前の時代を完了すると進化可能になります
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

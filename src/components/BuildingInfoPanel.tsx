import React, { useEffect, useState } from 'react';
import { ArrowUpCircle, BookOpen, Megaphone, Move, Trash2, X } from 'lucide-react';
import { gameAudio } from '../game/audio';
import {
  GAME_CONFIG,
  isBuildingRelocatable,
  normalizeWeaponType,
  type ResourceKey,
  type WeaponType,
} from '../game/config';
import type {
  ImmigrantQueueItem,
  SelectedBuildingSnapshot,
  TrainingItem,
  WeaponResearchState,
} from '../game/types';
import {
  BoostLightningIcon,
  BuildingGlyph,
  EraCrownIcon,
  GoldIcon,
  PopulationIcon,
  RiceBaleIcon,
  RoadLinkIcon,
  SoldierIcon,
  StarRankIcon,
  StoneIcon,
  WoodIcon,
} from './Icons';

interface BuildingInfoPanelProps {
  building: SelectedBuildingSnapshot;
  population: number;
  housingCap: number;
  soldiers: number;
  recruitCount: number;
  maxSoldiers: number;
  food: number;
  resources: Record<ResourceKey, number>;
  trainingQueue: TrainingItem[];
  weaponResearch: WeaponResearchState;
  immigrantQueue: ImmigrantQueueItem[];
  isModalObscured?: boolean;
  onTrainSoldier: (weapon: WeaponType, buildingId: string) => void;
  onOpenResearchModal: () => void;
  onOpenEraRoadmap?: () => void;
  onRallyBarracks: (buildingId: string) => void;
  onInviteImmigrant: () => void;
  onUpgradeBuilding?: (buildingId: string) => void;
  onBoostTask?: (
    kind: 'build' | 'upgrade' | 'train' | 'research',
    targetId: string,
    useFree?: boolean
  ) => void;
  onRelocate?: (buildingId: string) => void;
  onDemolish: (buildingId: string) => void;
  onClose: () => void;
}

const RESOURCE_LABEL: Record<ResourceKey, string> = {
  gold: '金',
  food: '食料',
  wood: '木材',
  stone: '石材',
};

const RESOURCE_ICON: Record<ResourceKey, React.FC<{ className?: string }>> = {
  gold: GoldIcon,
  food: RiceBaleIcon,
  wood: WoodIcon,
  stone: StoneIcon,
};

function formatMmSs(hours: number): string {
  const totalMin = Math.max(0, Math.ceil(hours * 60));
  const h = Math.floor(totalMin / 60);
  const m = totalMin % 60;
  return `${h}:${String(m).padStart(2, '0')}`;
}

export const BuildingInfoPanel: React.FC<BuildingInfoPanelProps> = ({
  building,
  population,
  housingCap,
  soldiers,
  recruitCount,
  maxSoldiers,
  food,
  resources,
  trainingQueue,
  weaponResearch,
  immigrantQueue,
  isModalObscured = false,
  onTrainSoldier,
  onOpenResearchModal,
  onOpenEraRoadmap,
  onRallyBarracks,
  onInviteImmigrant,
  onUpgradeBuilding,
  onBoostTask,
  onRelocate,
  onDemolish,
  onClose,
}) => {
  const [selectedWeapon, setSelectedWeapon] = useState<WeaponType>('sword');
  const [confirmDemolish, setConfirmDemolish] = useState(false);

  const hpPct = Math.max(0, Math.min(100, (building.hp / Math.max(1, building.maxHp)) * 100));
  const canDemolish = building.isPlayer && building.type !== 'capital';
  const canRelocate = building.isPlayer && isBuildingRelocatable(building.type) && Boolean(onRelocate);
  const needsDemolishConfirm = building.completed && building.totalBuildHours > 0;

  const buildingEra = Math.max(0, Math.min(5, building.era ?? 0));
  const freeBoostReady = Boolean(building.freeBoostReady);
  const boostCooldownHours = building.boostCooldownRemainingHours ?? 0;

  const normSelectedWeapon = normalizeWeaponType(selectedWeapon);
  const availableRecruits = Math.max(0, recruitCount - trainingQueue.length);
  const selectedWeaponLv = Math.max(
    weaponResearch.levels[normSelectedWeapon] ?? 0,
    normSelectedWeapon === 'sword' ? weaponResearch.levels.spear ?? 0 : 0
  );
  const selectedTierMeta =
    selectedWeaponLv > 0
      ? GAME_CONFIG.weaponResearch.tiers[normSelectedWeapon].find((t) => t.level === selectedWeaponLv)
      : undefined;
  const isSelectedWeaponResearched = selectedWeaponLv >= 1;
  const canTrain =
    building.canTrainSoldiers &&
    isSelectedWeaponResearched &&
    availableRecruits > 0 &&
    food >= GAME_CONFIG.military.foodCost;

  const canInvite =
    building.canInviteImmigrant &&
    population + immigrantQueue.length < housingCap &&
    food >= GAME_CONFIG.economy.immigrantFoodCost;

  const wCfg = GAME_CONFIG.weapons[selectedWeapon];

  // この建物で即時完了対象となるタスクを判定
  const activeResearch = building.canResearchWeapons ? weaponResearch.queue[0] : undefined;
  const activeTrain = building.canTrainSoldiers ? trainingQueue[0] : undefined;
  const primaryBoostTask: { kind: 'build' | 'upgrade' | 'train' | 'research'; remHours: number } | null =
    !building.isPlayer
      ? null
      : !building.completed
        ? {
            kind: 'build',
            remHours: Math.max(0.2, building.totalBuildHours - (building.progressHours ?? 0)),
          }
        : building.upgradingToEra !== undefined && building.upgradeTotalHours
          ? {
              kind: 'upgrade',
              remHours: Math.max(0.2, building.upgradeRemainingHours ?? 0),
            }
          : activeResearch
            ? { kind: 'research', remHours: Math.max(0.2, activeResearch.remainingHours) }
            : activeTrain
              ? { kind: 'train', remHours: Math.max(0.2, activeTrain.remainingHours) }
              : null;

  useEffect(() => {
    setConfirmDemolish(false);
  }, [building.id]);

  useEffect(() => {
    if (isModalObscured) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (document.activeElement?.tagName === 'INPUT') return;

      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        if (confirmDemolish) {
          gameAudio.play('ui_cancel', 'BuildingInfoPanel.cancelDemolish(Esc)');
          setConfirmDemolish(false);
        } else {
          gameAudio.play('ui_cancel', 'BuildingInfoPanel.close(Esc)');
          onClose();
        }
        return;
      }

      if (confirmDemolish) {
        if (e.key === 'Enter' && canDemolish) {
          e.preventDefault();
          e.stopPropagation();
          setConfirmDemolish(false);
          onDemolish(building.id);
        }
        return;
      }

      if ((e.key === 'Delete' || e.key === 'Backspace') && canDemolish) {
        e.preventDefault();
        e.stopPropagation();
        if (needsDemolishConfirm) {
          setConfirmDemolish(true);
        } else {
          onDemolish(building.id);
        }
        return;
      }

      if ((e.key === 'u' || e.key === 'U') && building.canUpgrade && onUpgradeBuilding) {
        e.preventDefault();
        e.stopPropagation();
        onUpgradeBuilding(building.id);
        return;
      }

      if ((e.key === 'b' || e.key === 'B') && primaryBoostTask && onBoostTask) {
        e.preventDefault();
        e.stopPropagation();
        onBoostTask(primaryBoostTask.kind, building.id, freeBoostReady);
        return;
      }

      if ((e.key === 'm' || e.key === 'M') && canRelocate && onRelocate) {
        e.preventDefault();
        e.stopPropagation();
        gameAudio.play('ui_confirm', 'BuildingInfoPanel.relocate(M)');
        onRelocate(building.id);
        return;
      }

      if ((e.key === 'r' || e.key === 'R') && building.canResearchWeapons) {
        e.preventDefault();
        e.stopPropagation();
        gameAudio.play('ui_confirm', 'BuildingInfoPanel.openResearchModal(R)');
        onOpenResearchModal();
        return;
      }

      if (building.canTrainSoldiers) {
        if (e.key === '1') {
          e.preventDefault();
          e.stopPropagation();
          gameAudio.play('ui_confirm', 'BuildingInfoPanel.weapon(1)');
          setSelectedWeapon('sword');
          return;
        }
        if (e.key === '2') {
          e.preventDefault();
          e.stopPropagation();
          gameAudio.play('ui_confirm', 'BuildingInfoPanel.weapon(2)');
          setSelectedWeapon('bow');
          return;
        }
      }

      if (e.key === 'Enter') {
        if (building.canResearchWeapons) {
          e.preventDefault();
          e.stopPropagation();
          gameAudio.play('ui_confirm', 'BuildingInfoPanel.openResearchModal(Enter)');
          onOpenResearchModal();
        } else if (building.canTrainSoldiers && canTrain) {
          e.preventDefault();
          e.stopPropagation();
          onTrainSoldier(normSelectedWeapon, building.id);
        } else if (building.canInviteImmigrant && canInvite) {
          e.preventDefault();
          e.stopPropagation();
          onInviteImmigrant();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [
    isModalObscured,
    confirmDemolish,
    canDemolish,
    needsDemolishConfirm,
    building.id,
    building.canUpgrade,
    building.canResearchWeapons,
    building.canTrainSoldiers,
    building.canInviteImmigrant,
    primaryBoostTask,
    freeBoostReady,
    canRelocate,
    canTrain,
    canInvite,
    normSelectedWeapon,
    onClose,
    onDemolish,
    onUpgradeBuilding,
    onBoostTask,
    onRelocate,
    onOpenResearchModal,
    onTrainSoldier,
    onInviteImmigrant,
  ]);

  const renderBoostButtons = (
    kind: 'build' | 'upgrade' | 'train' | 'research',
    remHours: number
  ) => {
    if (!onBoostTask || !building.isPlayer) return null;
    const goldCost = Math.max(15, Math.ceil(Math.max(0.2, remHours) * 12));
    const canGold = resources.gold >= goldCost;
    return (
      <div className="mt-2 grid grid-cols-1 gap-1.5 sm:grid-cols-2">
        <button
          type="button"
          onClick={() => onBoostTask(kind, building.id, true)}
          disabled={!freeBoostReady}
          className="flex min-h-[44px] cursor-pointer items-center justify-center gap-1.5 border border-[#4c9655] bg-[#1a331e] px-2.5 text-[11px] font-bold text-[#c7f5cc] hover:bg-[#244729] disabled:cursor-not-allowed disabled:opacity-45"
        >
          <BoostLightningIcon className="h-4 w-4 shrink-0" />
          <span>
            {freeBoostReady ? '無料即完了（B）' : `無料回復 ${Math.ceil(boostCooldownHours)}h後`}
          </span>
        </button>
        <button
          type="button"
          onClick={() => onBoostTask(kind, building.id, false)}
          disabled={!canGold}
          className="flex min-h-[44px] cursor-pointer items-center justify-center gap-1.5 border border-[#ca8a04] bg-[#362912] px-2.5 text-[11px] font-bold text-[#fde68a] hover:bg-[#4a3717] disabled:cursor-not-allowed disabled:opacity-45"
        >
          <GoldIcon className="h-4 w-4 shrink-0" />
          <span>金{goldCost}で即完了</span>
        </button>
      </div>
    );
  };

  return (
    <div
      className="pointer-events-auto fixed inset-0 z-40 flex items-center justify-center bg-black/55 p-3 sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-label="建物指揮画面"
      data-ui-block="true"
      onPointerDown={(e) => e.stopPropagation()}
      onTouchStart={(e) => e.stopPropagation()}
      onWheel={(e) => e.stopPropagation()}
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          gameAudio.play('ui_cancel', 'BuildingInfoPanel.backdrop');
          onClose();
        }
      }}
    >
      <section className="ui-panel relative flex max-h-[88vh] w-full max-w-[780px] flex-col border-2 border-[#d4af6a]/90 bg-gradient-to-b from-[#231914]/98 via-[#1a1511]/98 to-[#14100d]/98 text-[#f3efe6] shadow-[0_24px_64px_rgba(0,0,0,0.82)]">
        {/* ヘッダー（朱漆・金箔調） */}
        <div className="flex items-center justify-between gap-3 border-b-2 border-[#8c3227]/75 bg-gradient-to-r from-[#3a1612]/94 via-[#281811]/94 to-[#3a1612]/94 px-4 py-3 sm:px-5">
          <div className="flex min-w-0 items-center gap-3">
            <div className="flex h-12 w-12 shrink-0 items-center justify-center border border-[#7c6943] bg-[#191510]">
              <BuildingGlyph type={building.type} className="h-9 w-9" />
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="truncate text-base font-bold tracking-wide text-[#fef08a] sm:text-lg">
                  {building.name}
                </h2>
                {building.eraNumeral && (
                  <span className="shrink-0 border border-[#d4af6a]/80 bg-[#2d1e0e] px-1.5 py-0.5 text-[10px] font-black text-[#fde047]">
                    {building.eraNumeral} {building.eraName}
                  </span>
                )}
                <div className="flex items-center gap-0.5" aria-label={`施設格付け ${buildingEra + 1}`}>
                  {Array.from({ length: 6 }, (_, i) => (
                    <StarRankIcon key={i} className="h-3.5 w-3.5" filled={i <= buildingEra} />
                  ))}
                </div>
              </div>
              <div className="mt-1 flex flex-wrap items-center gap-2 text-[11px] text-[#d6cbb7]">
                <span className="flex items-center gap-1.5">
                  <span
                    className="inline-block h-2.5 w-2.5 shrink-0"
                    style={{ backgroundColor: building.nationColor }}
                  />
                  <span>所属：{building.nationName}</span>
                </span>
                {(building.roadConnected || building.efficiencyNote) && (
                  <span className="flex items-center gap-1 border border-[#4c9655]/80 bg-[#17281a] px-1.5 py-0.5 text-[10px] font-bold text-[#88df84]">
                    <RoadLinkIcon className="h-3.5 w-3.5 shrink-0" />
                    <span>{building.efficiencyNote ?? '道路接続 +15%'}</span>
                  </span>
                )}
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={() => {
              gameAudio.play('ui_cancel', 'BuildingInfoPanel.tsx（建物パネル閉じる）');
              onClose();
            }}
            aria-label="建物情報を閉じる"
            className="flex h-11 w-11 shrink-0 cursor-pointer items-center justify-center border border-[#5a4e3d] bg-[#2a251d] text-[#d6cbb7] hover:border-[#f5cb5c] hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* 2カラム広域本文 */}
        <div className="game-scroll grid flex-1 grid-cols-1 gap-4 overflow-y-auto p-4 text-xs md:grid-cols-2 sm:p-5">
          {/* 左カラム：耐久・進化比較・貯蔵・状態効果 */}
          <div className="flex flex-col gap-3">
            {/* 耐久ゲージ */}
            <div className="border border-[#3a342a] bg-[#221e19] p-3">
              <div className="flex items-center justify-between text-[11px]">
                <span className="font-bold text-[#e6d59a]">耐久力</span>
                <span className="font-bold text-[#f7f1e3] tabular-nums">
                  {building.hp} / {building.maxHp}
                </span>
              </div>
              <div className="mt-1.5 h-2.5 w-full border border-[#4b4331] bg-[#13110e]">
                <div
                  className="h-full bg-[#eab308] transition-all"
                  style={{ width: `${hpPct}%` }}
                />
              </div>
            </div>

            {/* 建設中プログレス + 即時完了 */}
            {building.isPlayer && !building.completed && building.totalBuildHours > 0 && (
              <div className="border border-[#d4af6a]/75 bg-[#291d12] p-3">
                <div className="flex items-center justify-between text-[11px] font-bold text-[#fde047] tabular-nums">
                  <span>建設中</span>
                  <span>
                    残り{' '}
                    {formatMmSs(
                      Math.max(0, building.totalBuildHours - (building.progressHours ?? 0))
                    )}
                  </span>
                </div>
                <div className="mt-1.5 h-2 w-full bg-[#15110d]">
                  <div
                    className="h-full bg-gradient-to-r from-[#f59e0b] to-[#fde047] transition-all"
                    style={{
                      width: `${Math.max(
                        0,
                        Math.min(
                          100,
                          ((building.progressHours ?? 0) / Math.max(0.1, building.totalBuildHours)) *
                            100
                        )
                      )}%`,
                    }}
                  />
                </div>
                {renderBoostButtons(
                  'build',
                  Math.max(0.2, building.totalBuildHours - (building.progressHours ?? 0))
                )}
              </div>
            )}

            {/* 時代進化・様式強化 */}
            {building.isPlayer && building.completed && !building.isAutoEraVisual && (
              building.upgradingToEra !== undefined && building.upgradeTotalHours ? (
                <div className="border border-[#d4af6a]/70 bg-[#291a12] p-3">
                  <div className="flex items-center justify-between text-[11px] font-bold text-[#fde047] tabular-nums">
                    <span>{building.type === 'capital' ? '時代進化中' : '様式強化中'}</span>
                    <span>{formatMmSs(building.upgradeRemainingHours ?? 0)}</span>
                  </div>
                  <div className="mt-1.5 h-2 w-full bg-[#15110d]">
                    <div
                      className="h-full bg-gradient-to-r from-[#f59e0b] to-[#fde047] transition-all"
                      style={{
                        width: `${Math.max(
                          0,
                          Math.min(
                            100,
                            ((building.upgradeTotalHours - (building.upgradeRemainingHours ?? 0)) /
                              building.upgradeTotalHours) *
                              100
                          )
                        )}%`,
                      }}
                    />
                  </div>
                  {renderBoostButtons('upgrade', building.upgradeRemainingHours ?? 1)}
                </div>
              ) : building.canUpgrade && building.upgradeTargetEraName && onUpgradeBuilding ? (
                (() => {
                  const costEntries = Object.entries(building.upgradeCost ?? {}) as Array<
                    [ResourceKey, number]
                  >;
                  const canAfford = costEntries.every(([k, v]) => (resources[k] ?? 0) >= v);
                  return (
                    <div className="border border-[#8c3227]/75 bg-[#261611]/92 p-3">
                      <div className="mb-1.5 flex items-center justify-between text-xs font-bold text-[#f5e1b5] tabular-nums">
                        <span>次段階：{building.upgradeTargetEraName}</span>
                        <span>所要 {building.upgradeHours ?? 0}時間</span>
                      </div>

                      <div className="mb-2 flex flex-wrap gap-1.5 text-[11px] tabular-nums">
                        {costEntries.map(([rk, amt]) => {
                          const Icon = RESOURCE_ICON[rk];
                          const ok = (resources[rk] ?? 0) >= amt;
                          return (
                            <span
                              key={rk}
                              className={`inline-flex items-center gap-1 border px-2 py-0.5 ${
                                ok
                                  ? 'border-[#4a4134] bg-[#1a1612] text-[#f3efe6]'
                                  : 'border-[#b91c1c] bg-[#331312] text-[#fca5a5]'
                              }`}
                            >
                              <Icon className="h-3.5 w-3.5" />
                              {RESOURCE_LABEL[rk]}
                              {amt}
                            </span>
                          );
                        })}
                      </div>

                      {/* Before -> After 変化一覧 */}
                      {building.upgradeDeltas && building.upgradeDeltas.length > 0 && (
                        <div className="mb-2.5 border border-[#3a2a20] bg-[#19130f] px-2.5 py-2 text-[10px] tabular-nums">
                          <div className="mb-1 font-bold text-[#d4af6a]">強化による性能変化</div>
                          {building.upgradeDeltas.map((d) => (
                            <div key={d.label} className="flex items-center justify-between py-0.5">
                              <span className="text-[#b4aa98]">{d.label}</span>
                              <span>
                                <span className="text-[#cfc7b8]">{d.before}</span>
                                <span className="mx-1 text-[#8c7f6c]">→</span>
                                <span className="font-bold text-[#7fd17c]">{d.after}</span>
                                <span className="ml-1 text-[#fde047]">({d.delta})</span>
                              </span>
                            </div>
                          ))}
                        </div>
                      )}

                      <div className="flex flex-col gap-1.5 sm:flex-row">
                        <button
                          type="button"
                          onClick={() => onUpgradeBuilding(building.id)}
                          disabled={!canAfford}
                          className="mc-btn mc-btn-primary flex min-h-[44px] flex-1 cursor-pointer items-center justify-center gap-1.5 px-3 text-xs font-bold text-[#fffaf0] disabled:cursor-not-allowed disabled:opacity-45"
                        >
                          <ArrowUpCircle className="h-4 w-4" />
                          <span>
                            {building.type === 'capital'
                              ? `${building.upgradeTargetEraName}へ進める（U）`
                              : '強化する（U）'}
                          </span>
                        </button>
                        {building.type === 'capital' && onOpenEraRoadmap && (
                          <button
                            type="button"
                            onClick={() => {
                              gameAudio.play('ui_confirm', 'BuildingInfoPanel.openEraRoadmap');
                              onOpenEraRoadmap();
                            }}
                            className="flex min-h-[44px] cursor-pointer items-center justify-center gap-1.5 border border-[#d4af6a]/70 bg-[#2d2214] px-3 text-[11px] font-bold text-[#fde68a] hover:bg-[#3d2e1b]"
                          >
                            <EraCrownIcon className="h-4 w-4" />
                            <span>年表 (T)</span>
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })()
              ) : building.upgradeBlockedReason ? (
                <div className="border border-[#4a3728] bg-[#1b1511] p-2.5 text-[11px] text-[#fca5a5]">
                  <div>{building.upgradeBlockedReason}</div>
                  {building.type === 'capital' && onOpenEraRoadmap && (
                    <button
                      type="button"
                      onClick={() => {
                        gameAudio.play('ui_confirm', 'BuildingInfoPanel.openEraRoadmap2');
                        onOpenEraRoadmap();
                      }}
                      className="mt-2 flex min-h-[44px] w-full cursor-pointer items-center justify-center gap-1.5 border border-[#d4af6a]/70 bg-[#2d2214] px-3 text-[11px] font-bold text-[#fde68a] hover:bg-[#3d2e1b]"
                    >
                      <EraCrownIcon className="h-4 w-4" />
                      <span>時代進化の年表を見る（T）</span>
                    </button>
                  )}
                </div>
              ) : building.type === 'capital' && onOpenEraRoadmap ? (
                <button
                  type="button"
                  onClick={() => {
                    gameAudio.play('ui_confirm', 'BuildingInfoPanel.openEraRoadmap3');
                    onOpenEraRoadmap();
                  }}
                  className="flex min-h-[44px] w-full cursor-pointer items-center justify-center gap-1.5 border border-[#d4af6a]/70 bg-[#2d2214] px-3 text-xs font-bold text-[#fde68a] hover:bg-[#3d2e1b]"
                >
                  <EraCrownIcon className="h-4 w-4" />
                  <span>文明の歩みと時代年表を見る（T）</span>
                </button>
              ) : null
            )}

            {/* 木材置き場の工期短縮ステータス表示 */}
            {building.completed && building.type === 'wood_yard' && (
              <div
                className={`border px-3 py-2 text-[11px] font-bold ${
                  building.woodYardSpeedupActive
                    ? 'border-[#4f9f5a] bg-[#1a2b1d] text-[#9be8a4]'
                    : 'border-[#594f40] bg-[#24211c] text-[#b8afa0]'
                }`}
              >
                {building.woodYardSpeedupActive
                  ? '建設期間短縮：稼働中（1件/日 木10消費で0.5日短縮）'
                  : '建設期間短縮：待機中（木材10以上＆建設中ありで稼働）'}
              </div>
            )}

            {/* 貯蔵量・働き手人数 */}
            {building.storedCap > 0 && (
              <div className="border border-[#332e25] bg-[#24211c] p-3 text-[11px]">
                <div className="flex items-center justify-between">
                  <span className="text-[#a89f8e]">貯蔵量</span>
                  <span
                    className={`font-bold tabular-nums ${
                      building.storedAmount >= building.storedCap ? 'text-[#f07c70]' : 'text-[#f7f1e3]'
                    }`}
                  >
                    {building.storedResource ? `${RESOURCE_LABEL[building.storedResource]} ` : ''}
                    {building.storedAmount} / {building.storedCap}
                  </span>
                </div>
                <div className="mt-1.5 h-2 w-full bg-[#13110e]">
                  <div
                    className={`h-full ${
                      building.storedAmount >= building.storedCap ? 'bg-[#ef4444]' : 'bg-[#d4af6a]'
                    }`}
                    style={{
                      width: `${Math.min(100, (building.storedAmount / building.storedCap) * 100)}%`,
                    }}
                  />
                </div>

                {building.maxWorkers > 0 && (
                  <div className="mt-2 flex items-center justify-between text-[11px]">
                    <span className="text-[#9e9585]">所属する働き手</span>
                    <span
                      className={
                        building.workerCount > 0 ? 'font-bold text-[#f7f1e3]' : 'font-bold text-[#f07c70]'
                      }
                    >
                      {building.workerCount} / {building.maxWorkers} 人
                    </span>
                  </div>
                )}

                {building.type === 'lumber' && (
                  <div className="mt-1 flex items-center justify-between text-[11px]">
                    <span className="text-[#9e9585]">周囲の木（半径10マス）</span>
                    <span
                      className={
                        building.nearbyTreesCount > 0 ? 'font-bold text-[#7fd17c]' : 'font-bold text-[#f07c70]'
                      }
                    >
                      {building.nearbyTreesCount}本
                    </span>
                  </div>
                )}

                {building.type === 'quarry' && (
                  <div className="mt-1 flex items-center justify-between text-[11px]">
                    <span className="text-[#9e9585]">周囲の岩（半径10マス）</span>
                    <span
                      className={
                        building.nearbyRocksCount > 0 ? 'font-bold text-[#7fd17c]' : 'font-bold text-[#f07c70]'
                      }
                    >
                      {building.nearbyRocksCount}個
                    </span>
                  </div>
                )}
              </div>
            )}

            {/* 宮廷・倉庫ごとの個別貯蔵量 */}
            {building.storedResources && building.storedResourceCaps && (
              <div className="border border-[#332e25] bg-[#24211c] p-3 text-[11px]">
                <div className="mb-1.5 flex items-center justify-between text-[11px] font-bold tracking-wider text-[#d4af6a]">
                  <span>この建物の保管量</span>
                  {building.isFull && <span className="text-[#f07c70]">満杯あり</span>}
                </div>
                <div className="grid grid-cols-2 gap-1.5 tabular-nums">
                  {(['gold', 'food', 'wood', 'stone'] as ResourceKey[]).map((rk) => {
                    const cur = Math.floor(building.storedResources?.[rk] ?? 0);
                    const cap = building.storedResourceCaps?.[rk] ?? 0;
                    if (cap <= 0) return null;
                    const full = cur >= cap;
                    return (
                      <div
                        key={rk}
                        className="flex items-center justify-between border border-[#322d24] bg-[#1a1815] px-2 py-1"
                      >
                        <span className="text-[#a89f8e]">{RESOURCE_LABEL[rk]}</span>
                        <span className={full ? 'font-bold text-[#f07c70]' : 'font-bold text-[#f3efe6]'}>
                          {cur}/{cap}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* 状態・効果一覧 */}
            <div className="border border-[#332e25] bg-[#24211c] p-3 text-[11px]">
              <div className="mb-1.5 text-[11px] font-bold tracking-wider text-[#d4af6a]">状態・効果</div>
              <ul className="flex flex-col gap-1">
                {building.statusLines.map((line, i) => (
                  <li
                    key={i}
                    className={`font-bold ${
                      line.tone === 'positive'
                        ? 'text-[#7fd17c]'
                        : line.tone === 'negative'
                          ? 'text-[#f07c70]'
                          : 'text-[#d8d0c0]'
                    }`}
                  >
                    {line.tone === 'positive' ? '＋ ' : line.tone === 'negative' ? '− ' : ''}
                    {line.text}
                  </li>
                ))}
              </ul>
            </div>
          </div>

          {/* 右カラム：宮廷招致・研究・兵舎訓練・移転・撤去 */}
          <div className="flex flex-col gap-3">
            {/* 宮廷：移住者を招く */}
            {building.canInviteImmigrant && (
              <div className="border border-[#3a342a] bg-[#221e19] p-3">
                <div className="mb-1.5 flex items-center gap-1.5 text-xs font-bold text-[#7fd17c]">
                  <PopulationIcon className="h-4 w-4" />
                  <span>移住者を招く</span>
                </div>
                <div className="text-[11px] text-[#c7beae] tabular-nums">
                  費用：食糧{GAME_CONFIG.economy.immigrantFoodCost} · 所要：ゲーム内1時間 · +1人
                  <br />
                  人口：{population}/{housingCap}（招致中：{immigrantQueue.length}）
                </div>
                <button
                  type="button"
                  onClick={onInviteImmigrant}
                  disabled={!canInvite}
                  className="mc-btn mt-2.5 min-h-[44px] w-full cursor-pointer border border-[#4c9655] bg-[#1e4624] text-xs font-bold text-[#e6ffe8] hover:bg-[#275c2f] disabled:cursor-not-allowed disabled:opacity-40"
                >
                  {population + immigrantQueue.length >= housingCap
                    ? '空き住居なし（民家が必要）'
                    : '移住者を1人招く'}
                </button>
                {immigrantQueue.length > 0 && (
                  <div className="mt-2.5 flex flex-col gap-1">
                    {immigrantQueue.map((item, idx) => {
                      const pct = Math.max(
                        0,
                        Math.min(100, ((item.totalHours - item.remainingHours) / item.totalHours) * 100)
                      );
                      return (
                        <div key={item.id} className="border border-[#383228] bg-[#1a1713] px-2.5 py-1.5">
                          <div className="flex items-center justify-between text-[10px] tabular-nums">
                            <span>移住者（{idx === 0 ? '到着待ち' : '待機'}）</span>
                            <span className="text-[#7fd17c]">{formatMmSs(item.remainingHours)}</span>
                          </div>
                          <div className="mt-1 h-1.5 w-full bg-[#151310]">
                            <div className="h-full bg-[#4c9655]" style={{ width: `${pct}%` }} />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            {/* 工房／鍛冶屋：研究 */}
            {building.canResearchWeapons && (
              <div className="border border-[#3a342a] bg-[#221e19] p-3">
                <div className="mb-2 flex items-center justify-between text-xs font-bold text-[#f5cb5c]">
                  <span>兵科研究</span>
                  {building.maxResearchLevel !== undefined && (
                    <span className="text-[10px] text-[#cfc7b8] tabular-nums">
                      時代上限 Lv.{building.maxResearchLevel}
                    </span>
                  )}
                </div>
                {activeResearch && (() => {
                  const nw = normalizeWeaponType(activeResearch.weapon);
                  const tMeta = GAME_CONFIG.weaponResearch.tiers[nw].find(
                    (t) => t.level === activeResearch.targetLevel
                  );
                  const pct =
                    activeResearch.totalHours > 0
                      ? Math.max(
                          0,
                          Math.min(
                            100,
                            ((activeResearch.totalHours - activeResearch.remainingHours) /
                              activeResearch.totalHours) *
                              100
                          )
                        )
                      : 0;
                  return (
                    <div className="mb-2.5 border border-[#5a4a2a] bg-[#1b170f] p-2.5">
                      <div className="flex items-center justify-between text-[11px] font-bold text-[#f5cb5c] tabular-nums">
                        <span>
                          {tMeta?.unitName ?? '研究'}（Lv.{activeResearch.targetLevel}）
                        </span>
                        <span>{formatMmSs(activeResearch.remainingHours)}</span>
                      </div>
                      <div className="mt-1.5 h-2 w-full bg-[#15110d]">
                        <div className="h-full bg-[#eab308]" style={{ width: `${pct}%` }} />
                      </div>
                      {renderBoostButtons('research', activeResearch.remainingHours)}
                    </div>
                  );
                })()}
                <button
                  type="button"
                  onClick={() => {
                    gameAudio.play('ui_confirm', 'BuildingInfoPanel.openResearchModal(click)');
                    onOpenResearchModal();
                  }}
                  className="mc-btn mc-btn-primary flex min-h-[44px] w-full cursor-pointer items-center justify-center gap-2 text-sm font-bold tracking-wider text-[#fffaf0]"
                >
                  <BookOpen className="h-4 w-4" />
                  <span>研究画面を開く（R）</span>
                </button>
              </div>
            )}

            {/* 兵舎：訓練・召集 */}
            {building.canTrainSoldiers && (
              <div className="border border-[#3a342a] bg-[#221e19] p-3">
                <div className="mb-2 flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 text-xs font-bold text-[#f5cb5c]">
                    <SoldierIcon className="h-4 w-4" />
                    <span>兵の訓練</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => onRallyBarracks(building.id)}
                    disabled={soldiers <= 0}
                    className={`flex min-h-[44px] cursor-pointer items-center gap-1.5 border px-3 text-[11px] font-bold transition-colors ${
                      building.isRallying
                        ? 'border-[#eab308] bg-[#4a3b18] text-[#fffaf0]'
                        : 'border-[#5a4e3d] bg-[#2a2722] text-[#f5cb5c] hover:border-[#d4af6a]'
                    } disabled:cursor-not-allowed disabled:opacity-40`}
                    title="出陣中を除く全兵士を30分間整列させます"
                  >
                    <Megaphone className="h-3.5 w-3.5" />
                    <span>{building.isRallying ? '整列中' : '召集'}</span>
                  </button>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  {GAME_CONFIG.weaponOrder.map((wt, idx) => {
                    const wc = GAME_CONFIG.weapons[wt];
                    const lv = Math.max(
                      weaponResearch.levels[wt] ?? 0,
                      wt === 'sword' ? weaponResearch.levels.spear ?? 0 : 0
                    );
                    const tMeta =
                      lv > 0
                        ? GAME_CONFIG.weaponResearch.tiers[wt].find((t) => t.level === lv)
                        : undefined;
                    const active = normSelectedWeapon === wt;
                    return (
                      <button
                        key={wt}
                        type="button"
                        onClick={() => {
                          gameAudio.play('ui_confirm', `BuildingInfoPanel.tsx（兵科選択:${wt}）`);
                          setSelectedWeapon(wt);
                        }}
                        className={`min-h-[52px] cursor-pointer border px-2 py-2 text-center text-xs font-bold transition-colors ${
                          active
                            ? 'border-[#eab308] bg-[#362f1f] text-[#fffaf0]'
                            : 'border-[#3a342b] bg-[#1a1713] text-[#c7beae] hover:border-[#8f7a53]'
                        }`}
                      >
                        <div>
                          [{idx + 1}] {tMeta?.unitName ?? wc.name}
                        </div>
                        <div className={`mt-0.5 text-[10px] ${lv > 0 ? 'text-[#88df84]' : 'text-[#fca5a5]'}`}>
                          {lv > 0 ? `${tMeta?.era ?? ''} Lv.${lv}` : '要研究'}
                        </div>
                      </button>
                    );
                  })}
                </div>

                <dl className="mt-2 grid grid-cols-2 gap-x-3 gap-y-1 border border-[#332e25] bg-[#191612] px-2.5 py-2 text-[11px] tabular-nums">
                  <div className="flex justify-between">
                    <dt className="text-[#9e9585]">射程</dt>
                    <dd className="text-[#f3efe6]">
                      {(wCfg.range * (selectedTierMeta?.rangeMult ?? 1)).toFixed(1)}マス
                    </dd>
                  </div>
                  <div className="flex justify-between">
                    <dt className="text-[#9e9585]">視界</dt>
                    <dd className="text-[#f3efe6]">
                      {(GAME_CONFIG.vision.range * (selectedTierMeta?.visionMult ?? 1)).toFixed(0)}マス
                    </dd>
                  </div>
                  <div className="flex justify-between">
                    <dt className="text-[#9e9585]">攻撃力</dt>
                    <dd className="text-[#f5cb5c]">
                      {wCfg.damage + (selectedTierMeta?.atkBonus ?? 0)}
                    </dd>
                  </div>
                  <div className="flex justify-between">
                    <dt className="text-[#9e9585]">間隔</dt>
                    <dd className="text-[#f3efe6]">
                      {(wCfg.cooldownSecAt1x * (selectedTierMeta?.cooldownMult ?? 1)).toFixed(1)}秒
                    </dd>
                  </div>
                </dl>

                <div className="mt-2 text-[11px] text-[#c7beae] tabular-nums">
                  費用：食糧{GAME_CONFIG.military.foodCost} · 雑兵1人 · 所要30分 · HP
                  {selectedTierMeta?.hp ?? GAME_CONFIG.military.soldierHp}
                  <br />
                  兵力：{soldiers + recruitCount}/{maxSoldiers}（兵士{soldiers} · 雑兵{recruitCount} · 訓練中{trainingQueue.length}）
                </div>

                <button
                  type="button"
                  onClick={() => onTrainSoldier(normSelectedWeapon, building.id)}
                  disabled={!canTrain}
                  className="mc-btn mc-btn-primary mt-2.5 min-h-[44px] w-full cursor-pointer text-xs font-bold text-[#fffaf0] disabled:cursor-not-allowed disabled:opacity-40"
                >
                  {!isSelectedWeaponResearched
                    ? `${wCfg.name}は鍛冶屋で要研究`
                    : availableRecruits <= 0
                      ? '雑兵がいません（職業で割当）'
                      : `${selectedTierMeta?.unitName ?? wCfg.name}を1人訓練する`}
                </button>

                {trainingQueue.length > 0 && (
                  <div className="mt-2.5 flex flex-col gap-1.5">
                    {trainingQueue.map((item, idx) => {
                      const pct = Math.max(
                        0,
                        Math.min(100, ((item.totalHours - item.remainingHours) / item.totalHours) * 100)
                      );
                      return (
                        <div key={item.id} className="border border-[#383228] bg-[#1a1713] p-2">
                          <div className="flex items-center justify-between text-[11px] tabular-nums">
                            <span>
                              {GAME_CONFIG.weapons[normalizeWeaponType(item.weapon)].name}（
                              {idx === 0 ? '訓練中' : '待機'}）
                            </span>
                            <span className="text-[#f5cb5c]">{formatMmSs(item.remainingHours)}</span>
                          </div>
                          <div className="mt-1 h-1.5 w-full bg-[#151310]">
                            <div className="h-full bg-[#d4af6a]" style={{ width: `${pct}%` }} />
                          </div>
                          {idx === 0 && renderBoostButtons('train', item.remainingHours)}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            {/* 移転・撤去 */}
            {(canRelocate || canDemolish) && (
              <div className="mt-auto flex flex-col gap-2 border border-[#3a342a] bg-[#1d1915] p-3">
                {canRelocate && onRelocate && (
                  <button
                    type="button"
                    onClick={() => {
                      gameAudio.play('ui_confirm', 'BuildingInfoPanel.relocate');
                      onRelocate(building.id);
                    }}
                    className="flex min-h-[44px] w-full cursor-pointer items-center justify-center gap-1.5 border border-[#8f7a53] bg-[#2c2519] text-xs font-bold text-[#f7e7b8] hover:border-[#facc15] hover:bg-[#3a301e]"
                  >
                    <Move className="h-4 w-4 text-[#f5cb5c]" />
                    <span>この建物を移転（M）</span>
                  </button>
                )}

                {canDemolish && (
                  !confirmDemolish ? (
                    <button
                      type="button"
                      onClick={() => {
                        if (needsDemolishConfirm) {
                          gameAudio.play('ui_confirm', 'BuildingInfoPanel.tsx（撤去確認開く）');
                          setConfirmDemolish(true);
                        } else {
                          onDemolish(building.id);
                        }
                      }}
                      className="flex min-h-[44px] w-full cursor-pointer items-center justify-center gap-1.5 border border-[#8f3b32] bg-[#3a1a17] text-xs font-bold text-[#ffd6d2] hover:bg-[#52231f]"
                    >
                      <Trash2 className="h-4 w-4" />
                      <span>{building.completed ? 'この建物を撤去（Delete）' : '建設予定を取り消す'}</span>
                    </button>
                  ) : (
                    <div className="border border-[#c44235] bg-[#2e1513] p-2.5">
                      <div className="mb-2 text-xs font-bold text-[#ffe4e6]">
                        「{building.name}」を撤去しますか？
                      </div>
                      <div className="grid grid-cols-2 gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            gameAudio.play('ui_cancel', 'BuildingInfoPanel.tsx（撤去キャンセル）');
                            setConfirmDemolish(false);
                          }}
                          className="min-h-[44px] cursor-pointer border border-[#5a4e3d] bg-[#24211c] text-xs font-bold text-[#e5dcc9] hover:bg-[#332e26]"
                        >
                          やめる（Esc）
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setConfirmDemolish(false);
                            onDemolish(building.id);
                          }}
                          className="min-h-[44px] cursor-pointer border border-[#fca5a5] bg-[#b91c1c] text-xs font-bold text-white hover:bg-[#dc2626]"
                        >
                          撤去する（Enter）
                        </button>
                      </div>
                    </div>
                  )
                )}
              </div>
            )}
          </div>
        </div>
      </section>
    </div>
  );
};

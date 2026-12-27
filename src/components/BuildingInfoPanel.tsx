import React, { useEffect, useState } from 'react';
import { Megaphone, Trash2, X } from 'lucide-react';
import { gameAudio } from '../game/audio';
import { GAME_CONFIG, type ResourceKey, type WeaponType } from '../game/config';
import type {
  ImmigrantQueueItem,
  SelectedBuildingSnapshot,
  TrainingItem,
  WeaponResearchState,
} from '../game/types';
import { PopulationIcon, SoldierIcon } from './Icons';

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
  onTrainSoldier: (weapon: WeaponType, buildingId: string) => void;
  onStartWeaponResearch: (weapon: WeaponType) => void;
  onRallyBarracks: (buildingId: string) => void;
  onInviteImmigrant: () => void;
  onDemolish: (buildingId: string) => void;
  onClose: () => void;
}

const RESOURCE_LABEL: Record<ResourceKey, string> = {
  gold: 'ゴールド',
  food: '食糧',
  wood: '木',
  stone: '石',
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
  onTrainSoldier,
  onStartWeaponResearch,
  onRallyBarracks,
  onInviteImmigrant,
  onDemolish,
  onClose,
}) => {
  const [selectedWeapon, setSelectedWeapon] = useState<WeaponType>('spear');
  const [confirmDemolish, setConfirmDemolish] = useState(false);
  const hpPct = Math.max(0, Math.min(100, (building.hp / Math.max(1, building.maxHp)) * 100));
  const canDemolish = building.isPlayer && building.type !== 'capital';
  const needsDemolishConfirm = building.completed && building.totalBuildHours > 0;

  useEffect(() => {
    setConfirmDemolish(false);
  }, [building.id]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!canDemolish) return;
      if (confirmDemolish) {
        if (e.key === 'Escape') {
          e.preventDefault();
          setConfirmDemolish(false);
        } else if (e.key === 'Enter') {
          e.preventDefault();
          setConfirmDemolish(false);
          onDemolish(building.id);
        }
        return;
      }
      if ((e.key === 'Delete' || e.key === 'Backspace') && document.activeElement?.tagName !== 'INPUT') {
        e.preventDefault();
        if (needsDemolishConfirm) {
          setConfirmDemolish(true);
        } else {
          onDemolish(building.id);
        }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [canDemolish, confirmDemolish, needsDemolishConfirm, building.id, onDemolish]);

  useEffect(() => {
    if (!building.canResearchWeapons) return;
    const onResearchKey = (e: KeyboardEvent) => {
      if (document.activeElement?.tagName === 'INPUT') return;
      const map: Record<string, WeaponType> = { '1': 'spear', '2': 'sword', '3': 'bow' };
      const wt = map[e.key];
      if (!wt) return;
      e.preventDefault();
      onStartWeaponResearch(wt);
    };
    window.addEventListener('keydown', onResearchKey);
    return () => window.removeEventListener('keydown', onResearchKey);
  }, [building.canResearchWeapons, onStartWeaponResearch]);

  const availableRecruits = Math.max(0, recruitCount - trainingQueue.length);
  const selectedWeaponLv = weaponResearch.levels[selectedWeapon] ?? 0;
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

  return (
    <aside
      aria-label="建物情報"
      className="ui-panel pointer-events-auto fixed top-14 right-3 z-20 flex max-h-[calc(100vh-11.5rem)] w-[258px] flex-col border border-[#4f4739] bg-[#1c1a17]/95 text-[#f3efe6] shadow-[0_12px_32px_rgba(0,0,0,0.55)] sm:w-[278px]"
    >
      {/* ヘッダー */}
      <div className="flex items-center justify-between border-b border-[#342f26] px-3 py-2">
        <div className="min-w-0">
          <div className="truncate text-xs font-bold tracking-wide text-[#f7f1e3]">
            {building.name}
          </div>
          <div className="truncate text-[10px] text-[#afa695]">
            所属：{building.nationName}
          </div>
        </div>
        <button
          type="button"
          onClick={() => {
            gameAudio.play('ui_cancel', 'BuildingInfoPanel.tsx（建物パネル閉じる）');
            onClose();
          }}
          aria-label="建物情報を閉じる"
          className="flex h-6 w-6 shrink-0 cursor-pointer items-center justify-center text-[#bdb3a1] hover:bg-[#312d26] hover:text-white"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>

      <div className="game-scroll flex flex-col gap-2.5 overflow-y-auto px-3 py-2.5 text-[11px]">
        {/* 耐久力の黄色いゲージ */}
        <div>
          <div className="flex items-center justify-between">
            <span className="font-bold text-[#e6d59a]">耐久力</span>
            <span className="font-bold text-[#f7f1e3] tabular-nums">
              {building.hp} / {building.maxHp}
            </span>
          </div>
          <div className="mt-1 h-2.5 w-full border border-[#4b4331] bg-[#13110e]">
            <div
              className="h-full bg-[#eab308] transition-all"
              style={{ width: `${hpPct}%` }}
            />
          </div>
        </div>

        {/* ver.0.28：木材置き場の工期短縮ステータス表示 */}
        {building.completed && building.type === 'wood_yard' && (
          <div
            className={`border px-2.5 py-1.5 text-[11px] font-bold ${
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

        {/* 貯蔵量・働き手人数（生産建物・資材置き場のみ） */}
        {building.storedCap > 0 && (
          <div className="border border-[#332e25] bg-[#24211c] px-2.5 py-2">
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
            <div className="mt-1 h-1.5 w-full bg-[#13110e]">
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
              <div className="mt-1.5 flex items-center justify-between text-[10px]">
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
              <div className="mt-1 flex items-center justify-between text-[10px]">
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
              <div className="mt-1 flex items-center justify-between text-[10px]">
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

        {/* 宮廷・倉庫ごとの個別貯蔵量（仕様書12） */}
        {building.storedResources && building.storedResourceCaps && (
          <div className="border border-[#332e25] bg-[#24211c] px-2.5 py-2">
            <div className="mb-1 flex items-center justify-between text-[10px] font-bold tracking-wider text-[#d4af6a]">
              <span>この建物の保管量</span>
              {building.isFull && <span className="text-[#f07c70]">満杯あり</span>}
            </div>
            <div className="grid grid-cols-2 gap-1.5 text-[10px] tabular-nums">
              {(['gold', 'food', 'wood', 'stone'] as ResourceKey[]).map((rk) => {
                const cur = Math.floor(building.storedResources?.[rk] ?? 0);
                const cap = building.storedResourceCaps?.[rk] ?? 0;
                if (cap <= 0) return null;
                const full = cur >= cap;
                return (
                  <div key={rk} className="flex items-center justify-between border border-[#322d24] bg-[#1a1815] px-1.5 py-1">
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

        {/* 効果・状態（プラス=緑、マイナス=赤） */}
        <div className="border border-[#332e25] bg-[#24211c] px-2.5 py-2">
          <div className="mb-1 text-[10px] font-bold tracking-wider text-[#d4af6a]">状態・効果</div>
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

        {/* 宮廷：移住者を招く（仕様書7：人口を増やす唯一の方法） */}
        {building.canInviteImmigrant && (
          <div className="border-t border-[#342f26] pt-2">
            <div className="mb-1.5 flex items-center gap-1.5 text-[11px] font-bold text-[#7fd17c]">
              <PopulationIcon className="h-4 w-4" />
              <span>移住者を招く</span>
            </div>
            <div className="text-[10px] text-[#c7beae] tabular-nums">
              費用：食糧{GAME_CONFIG.economy.immigrantFoodCost} · 所要：ゲーム内1時間 · +1人
              <br />
              人口：{population}/{housingCap}（招致中：{immigrantQueue.length}）
            </div>
            <button
              type="button"
              onClick={onInviteImmigrant}
              disabled={!canInvite}
              className="mc-btn mt-2 h-9 w-full cursor-pointer border border-[#4c9655] bg-[#1e4624] text-xs font-bold text-[#e6ffe8] hover:bg-[#275c2f] disabled:cursor-not-allowed disabled:opacity-40"
            >
              {population + immigrantQueue.length >= housingCap
                ? '空き住居なし（民家が必要）'
                : '移住者を1人招く'}
            </button>
            {immigrantQueue.length > 0 && (
              <div className="mt-2 flex flex-col gap-1">
                {immigrantQueue.map((item, idx) => {
                  const pct = Math.max(
                    0,
                    Math.min(100, ((item.totalHours - item.remainingHours) / item.totalHours) * 100)
                  );
                  return (
                    <div key={item.id} className="border border-[#383228] bg-[#24211c] px-2 py-1">
                      <div className="flex items-center justify-between text-[10px] tabular-nums">
                        <span>移住者（{idx === 0 ? '到着待ち' : '待機'}）</span>
                        <span className="text-[#7fd17c]">{formatMmSs(item.remainingHours)}</span>
                      </div>
                      <div className="mt-0.5 h-1 w-full bg-[#151310]">
                        <div className="h-full bg-[#4c9655]" style={{ width: `${pct}%` }} />
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* 鍛冶屋：武器研究・レベルアップ（キーボード 1/2/3・タッチ対応） */}
        {building.canResearchWeapons && (
          <div className="border-t border-[#342f26] pt-2">
            <div className="mb-1.5 flex items-center justify-between text-[11px] font-bold text-[#f5cb5c]">
              <span>武器研究・強化（キー 1/2/3）</span>
              <span className="text-[9px] font-normal text-[#a89f8e]">研究枠 {weaponResearch.queue.length}</span>
            </div>
            <div className="flex flex-col gap-1.5">
              {(['spear', 'sword', 'bow'] as WeaponType[]).map((wt, idx) => {
                const wc = GAME_CONFIG.weapons[wt];
                const curLv = weaponResearch.levels[wt] ?? 0;
                const nextLv = curLv + 1;
                const tier = GAME_CONFIG.weaponResearch.tiers[wt].find((t) => t.level === nextLv);
                const activeItem = weaponResearch.queue.find((q) => q.weapon === wt);
                const canAfford = tier
                  ? (Object.entries(tier.cost) as Array<[ResourceKey, number]>).every(
                      ([k, v]) => (resources[k] ?? 0) >= (v ?? 0)
                    )
                  : false;
                const costText = tier
                  ? (Object.entries(tier.cost) as Array<[ResourceKey, number]>)
                      .map(([k, v]) => `${RESOURCE_LABEL[k]}${v}`)
                      .join(' · ')
                  : '';
                const pct = activeItem
                  ? Math.max(
                      0,
                      Math.min(100, ((activeItem.totalHours - activeItem.remainingHours) / activeItem.totalHours) * 100)
                    )
                  : 0;
                return (
                  <div key={wt} className="border border-[#383228] bg-[#24211c] p-2">
                    <div className="flex items-center justify-between gap-1 text-[11px]">
                      <span className="font-bold text-[#f7f1e3]">
                        [{idx + 1}] {wc.name}
                      </span>
                      <span
                        className={`px-1 py-0.5 text-[9px] font-bold ${
                          curLv > 0 ? 'bg-[#2a3f28] text-[#88df84]' : 'bg-[#3a2824] text-[#fca5a5]'
                        }`}
                      >
                        {curLv > 0 ? `Lv.${curLv}` : '未研究'}
                      </span>
                    </div>
                    {activeItem ? (
                      <div className="mt-1">
                        <div className="flex items-center justify-between text-[10px] text-[#f5cb5c] tabular-nums">
                          <span>Lv.{activeItem.targetLevel} 研究中</span>
                          <span>{formatMmSs(activeItem.remainingHours)}</span>
                        </div>
                        <div className="mt-0.5 h-1.5 w-full bg-[#151310]">
                          <div className="h-full bg-[#eab308]" style={{ width: `${pct}%` }} />
                        </div>
                      </div>
                    ) : tier ? (
                      <>
                        <div className="mt-1 text-[10px] text-[#c7beae] tabular-nums">
                          次: Lv.{tier.level}（{tier.label}）
                          {tier.atkBonus > 0 ? ` · 攻撃+${tier.atkBonus}` : ''}
                          <br />
                          費用：{costText} · 所要{tier.hours}時間
                        </div>
                        <button
                          type="button"
                          onClick={() => onStartWeaponResearch(wt)}
                          disabled={!canAfford || weaponResearch.queue.length > 0}
                          className="mc-btn mc-btn-primary mt-1.5 h-8 w-full cursor-pointer text-[11px] font-bold text-[#fffaf0] disabled:cursor-not-allowed disabled:opacity-40"
                        >
                          {weaponResearch.queue.length > 0
                            ? '他の研究が進行中'
                            : !canAfford
                              ? '資源不足'
                              : curLv === 0
                                ? `${wc.name}を研究する`
                                : `Lv.${tier.level}へ強化する`}
                        </button>
                      </>
                    ) : (
                      <div className="mt-1 text-[10px] font-bold text-[#88df84]">最大レベル到達</div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* 兵舎：武器を選んで雑兵を兵士へ訓練 ＋ 召集 */}
        {building.canTrainSoldiers && (
          <div className="border-t border-[#342f26] pt-2">
            <div className="mb-1.5 flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 text-[11px] font-bold text-[#f5cb5c]">
                <SoldierIcon className="h-4 w-4" />
                <span>兵の訓練</span>
              </div>
              <button
                type="button"
                onClick={() => onRallyBarracks(building.id)}
                disabled={soldiers <= 0}
                className={`flex cursor-pointer items-center gap-1 border px-2 py-1 text-[10px] font-bold transition-colors ${
                  building.isRallying
                    ? 'border-[#eab308] bg-[#4a3b18] text-[#fffaf0]'
                    : 'border-[#5a4e3d] bg-[#2a2722] text-[#f5cb5c] hover:border-[#d4af6a]'
                } disabled:cursor-not-allowed disabled:opacity-40`}
                title="出陣中を除く全兵士を30分間整列させます"
              >
                <Megaphone className="h-3 w-3" />
                <span>{building.isRallying ? '整列中' : '召集'}</span>
              </button>
            </div>

            <div className="grid grid-cols-3 gap-1">
              {GAME_CONFIG.weaponOrder.map((wt) => {
                const wc = GAME_CONFIG.weapons[wt];
                const lv = weaponResearch.levels[wt] ?? 0;
                const active = selectedWeapon === wt;
                return (
                  <button
                    key={wt}
                    type="button"
                    onClick={() => {
                      gameAudio.play('ui_confirm', `BuildingInfoPanel.tsx（武器選択:${wt}）`);
                      setSelectedWeapon(wt);
                    }}
                    className={`cursor-pointer border py-1.5 text-center text-xs font-bold transition-colors ${
                      active
                        ? 'border-[#eab308] bg-[#362f1f] text-[#fffaf0]'
                        : 'border-[#3a342b] bg-[#24211c] text-[#c7beae] hover:border-[#8f7a53]'
                    }`}
                  >
                    <div>{wc.name}</div>
                    <div className={`text-[9px] ${lv > 0 ? 'text-[#88df84]' : 'text-[#fca5a5]'}`}>
                      {lv > 0 ? `Lv.${lv}` : '要研究'}
                    </div>
                  </button>
                );
              })}
            </div>

            <dl className="mt-1.5 grid grid-cols-2 gap-x-2 gap-y-0.5 border border-[#332e25] bg-[#24211c] px-2 py-1.5 text-[10px] tabular-nums">
              <div className="flex justify-between">
                <dt className="text-[#9e9585]">射程</dt>
                <dd className="text-[#f3efe6]">{wCfg.range}マス</dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-[#9e9585]">扇角</dt>
                <dd className="text-[#f3efe6]">{wCfg.arcDeg}°</dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-[#9e9585]">攻撃力</dt>
                <dd className="text-[#f5cb5c]">
                  {wCfg.damage +
                    (GAME_CONFIG.weaponResearch.tiers[selectedWeapon].find((t) => t.level === selectedWeaponLv)
                      ?.atkBonus ?? 0)}
                </dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-[#9e9585]">間隔</dt>
                <dd className="text-[#f3efe6]">{wCfg.cooldownSecAt1x}秒</dd>
              </div>
            </dl>

            <div className="mt-1.5 text-[10px] text-[#c7beae] tabular-nums">
              費用：食糧{GAME_CONFIG.military.foodCost} · 雑兵1人 · 所要30分 · HP{GAME_CONFIG.military.soldierHp}
              <br />
              兵力：{soldiers + recruitCount}/{maxSoldiers}（兵士{soldiers} · 雑兵{recruitCount} · 訓練中{trainingQueue.length}）
            </div>

            <button
              type="button"
              onClick={() => onTrainSoldier(selectedWeapon, building.id)}
              disabled={!canTrain}
              className="mc-btn mc-btn-primary mt-2 h-9 w-full cursor-pointer text-xs font-bold text-[#fffaf0] disabled:cursor-not-allowed disabled:opacity-40"
            >
              {!isSelectedWeaponResearched
                ? `${wCfg.name}は鍛冶屋で要研究`
                : availableRecruits <= 0
                  ? '雑兵がいません（職業で割当）'
                  : `${wCfg.name}兵を1人訓練する`}
            </button>

            {trainingQueue.length > 0 && (
              <div className="mt-2 flex flex-col gap-1">
                {trainingQueue.map((item, idx) => {
                  const pct = Math.max(
                    0,
                    Math.min(100, ((item.totalHours - item.remainingHours) / item.totalHours) * 100)
                  );
                  return (
                    <div key={item.id} className="border border-[#383228] bg-[#24211c] px-2 py-1">
                      <div className="flex items-center justify-between text-[10px] tabular-nums">
                        <span>
                          {GAME_CONFIG.weapons[item.weapon].name}兵（{idx === 0 ? '訓練中' : '待機'}）
                        </span>
                        <span className="text-[#f5cb5c]">{formatMmSs(item.remainingHours)}</span>
                      </div>
                      <div className="mt-0.5 h-1 w-full bg-[#151310]">
                        <div className="h-full bg-[#d4af6a]" style={{ width: `${pct}%` }} />
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* 建物の撤去（仕様書12：建築期間がある完成建物は確認画面を表示） */}
        {canDemolish && (
          <div className="border-t border-[#342f26] pt-2">
            {!confirmDemolish ? (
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
                className="flex h-8 w-full cursor-pointer items-center justify-center gap-1.5 border border-[#8f3b32] bg-[#3a1a17] text-[11px] font-bold text-[#ffd6d2] hover:bg-[#52231f]"
              >
                <Trash2 className="h-3.5 w-3.5" />
                <span>{building.completed ? 'この建物を撤去' : '建設予定を取り消す'}</span>
              </button>
            ) : (
              <div className="border border-[#c44235] bg-[#2e1513] p-2">
                <div className="mb-2 text-[11px] font-bold text-[#ffe4e6]">
                  「{building.name}」を撤去しますか？
                </div>
                <div className="grid grid-cols-2 gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      gameAudio.play('ui_cancel', 'BuildingInfoPanel.tsx（撤去キャンセル）');
                      setConfirmDemolish(false);
                    }}
                    className="h-8 cursor-pointer border border-[#5a4e3d] bg-[#24211c] text-[11px] font-bold text-[#e5dcc9] hover:bg-[#332e26]"
                  >
                    やめる
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setConfirmDemolish(false);
                      onDemolish(building.id);
                    }}
                    className="h-8 cursor-pointer border border-[#fca5a5] bg-[#b91c1c] text-[11px] font-bold text-white hover:bg-[#dc2626]"
                  >
                    撤去する
                  </button>
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </aside>
  );
};

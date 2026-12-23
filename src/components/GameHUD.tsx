import React, { useEffect, useState } from 'react';
import {
  BarChart3,
  BookOpen,
  Hammer,
  Pause,
  Play,
  Swords,
  X,
} from 'lucide-react';
import { GAME_CONFIG, type BuildingType, type CitizenStatus, type ResourceKey } from '../game/config';
import type { CitizenSnapshot, GameSnapshot } from '../game/types';
import {
  BuildingGlyph,
  GoldIcon,
  PopulationIcon,
  RiceBaleIcon,
  SoldierIcon,
  StoneIcon,
  WoodIcon,
} from './Icons';
import { TopUtilityControls } from './TopUtilityModals';

type DockTab = 'build' | 'military' | 'research' | 'report' | null;

interface GameHUDProps {
  snap: GameSnapshot;
  onSetSpeed: (idx: number) => void;
  onTogglePause: () => void;
  onSelectBuild: (type: BuildingType | null) => void;
  onConfirmPlacement: () => void;
  onTrainSoldier: () => void;
  onFocusCapital: () => void;
  onToggleMute: () => void;
  onSetRealSecondsPerGameHour: (seconds: number) => void;
  onResetCamera: () => void;
  onCloseCitizen: () => void;
  onReturnTitle: () => void;
}

function formatBuildTime(hours: number): string {
  if (hours <= 0) return '即時';
  const totalMin = Math.round(hours * 60);
  const h = Math.floor(totalMin / 60);
  const m = totalMin % 60;
  if (h > 0 && m > 0) return `${h}時間${m}分`;
  if (h > 0) return `${h}時間`;
  return `${m}分`;
}

function formatClock(hour: number, minute: number): string {
  return `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;
}

function formatMmSs(hours: number): string {
  const totalMin = Math.max(0, Math.ceil(hours * 60));
  const h = Math.floor(totalMin / 60);
  const m = totalMin % 60;
  return `${h}:${String(m).padStart(2, '0')}`;
}

function formatNet(n: number): string {
  if (n > 0) return `+${n}`;
  if (n < 0) return `${n}`;
  return '±0';
}

const RESOURCE_META: Array<{ key: ResourceKey; label: string; Icon: React.FC<{ className?: string }> }> = [
  { key: 'gold', label: 'ゴールド', Icon: GoldIcon },
  { key: 'food', label: '食糧', Icon: RiceBaleIcon },
  { key: 'wood', label: '木', Icon: WoodIcon },
  { key: 'stone', label: '石', Icon: StoneIcon },
];

function getStatusTextClass(status: CitizenStatus): string {
  switch (status) {
    case '勤務中':
      return 'text-[#f5cb5c]';
    case '戦闘中':
      return 'text-[#f07c70]';
    case '警戒中':
      return 'text-[#f59e0b]';
    case '自由時間':
      return 'text-[#7fd17c]';
    case '就寝中':
      return 'text-[#9cb4e8]';
  }
}

const CitizenStatusPanel: React.FC<{
  citizen: CitizenSnapshot;
  onClose: () => void;
}> = ({ citizen, onClose }) => {
  const hpPct = Math.max(0, Math.min(100, (citizen.hp / Math.max(1, citizen.maxHp)) * 100));
  const hpBarColor =
    hpPct > 60 ? 'bg-[#4f9f5a]' : hpPct > 30 ? 'bg-[#d4a02c]' : 'bg-[#c44235]';

  return (
    <aside
      aria-label="人物ステータス"
      className="ui-panel pointer-events-auto fixed top-14 right-3 z-20 flex max-h-[calc(100vh-11.5rem)] w-[248px] flex-col border border-[#4f4739] bg-[#1c1a17]/95 text-[#f3efe6] shadow-[0_12px_32px_rgba(0,0,0,0.55)] sm:w-[266px]"
    >
      {/* 見出し・閉じる */}
      <div className="flex items-center justify-between border-b border-[#342f26] px-3 py-2">
        <div className="min-w-0">
          <div className="truncate text-xs font-bold tracking-wide text-[#f7f1e3]">
            {citizen.name}
          </div>
          <div className="truncate text-[10px] text-[#afa695]">
            住居：{citizen.homeName ?? 'なし（野宿）'}
          </div>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="ステータスを閉じる"
          className="flex h-6 w-6 shrink-0 cursor-pointer items-center justify-center text-[#bdb3a1] hover:bg-[#312d26] hover:text-white"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>

      {/* 本体（コンパクト縦積・スクロール対応） */}
      <div className="game-scroll flex flex-col gap-2 overflow-y-auto px-3 py-2.5 text-[11px]">
        {/* 1. HPゲージ */}
        <div>
          <div className="flex items-center justify-between">
            <span className="font-bold text-[#c9bfae]">HP</span>
            <span className="font-bold text-[#f7f1e3] tabular-nums">
              {citizen.hp} / {citizen.maxHp}
            </span>
          </div>
          <div className="mt-1 h-2 w-full border border-[#363026] bg-[#13110e]">
            <div className={`h-full transition-all ${hpBarColor}`} style={{ width: `${hpPct}%` }} />
          </div>
        </div>

        {/* 2. 攻撃力・防御力 */}
        <div className="grid grid-cols-2 gap-1.5 border border-[#332e25] bg-[#24211c] px-2.5 py-1.5">
          <div className="flex items-center justify-between">
            <span className="text-[#a89f8e]">攻撃力</span>
            <span className="font-bold text-[#f5cb5c] tabular-nums">{citizen.atk}</span>
          </div>
          <div className="flex items-center justify-between border-l border-[#363027] pl-2">
            <span className="text-[#a89f8e]">防御力</span>
            <span className="font-bold text-[#9fc5e8] tabular-nums">{citizen.def}</span>
          </div>
        </div>

        {/* 3. 装備武器・装備防具・職業 */}
        <dl className="flex flex-col gap-1 border border-[#332e25] bg-[#24211c] px-2.5 py-1.5">
          <div className="flex items-center justify-between gap-2">
            <dt className="shrink-0 text-[#a89f8e]">装備武器</dt>
            <dd className="truncate text-right font-medium text-[#f3efe6]">{citizen.weapon}</dd>
          </div>
          <div className="flex items-center justify-between gap-2">
            <dt className="shrink-0 text-[#a89f8e]">装備防具</dt>
            <dd className="truncate text-right font-medium text-[#f3efe6]">{citizen.armor}</dd>
          </div>
          <div className="flex items-center justify-between gap-2">
            <dt className="shrink-0 text-[#a89f8e]">職業</dt>
            <dd className="truncate text-right font-bold text-[#d4af6a]">{citizen.jobLabel}</dd>
          </div>
        </dl>

        {/* 4. 行動（目的地・状況） */}
        <div className="border-t border-[#342f26] pt-2">
          <div className="mb-1 text-[10px] font-bold tracking-wider text-[#d4af6a]">行動</div>
          <dl className="flex flex-col gap-1 border border-[#332e25] bg-[#24211c] px-2.5 py-1.5">
            <div className="flex items-center justify-between gap-2">
              <dt className="shrink-0 text-[#a89f8e]">目的地</dt>
              <dd className="truncate text-right font-medium text-[#f3efe6]">
                {citizen.destination}
              </dd>
            </div>
            <div className="flex items-center justify-between gap-2">
              <dt className="shrink-0 text-[#a89f8e]">状況</dt>
              <dd className={`font-bold ${getStatusTextClass(citizen.status)}`}>
                {citizen.status}
              </dd>
            </div>
          </dl>
        </div>

        {/* 5. 職業項目（職業により内容が変化） */}
        <div className="border-t border-[#342f26] pt-2">
          <div className="mb-1 text-[10px] font-bold tracking-wider text-[#d4af6a]">職業項目</div>
          <dl className="flex flex-col gap-1 border border-[#332e25] bg-[#24211c] px-2.5 py-1.5">
            {citizen.jobDetails.map((item) => (
              <div key={item.label} className="flex items-center justify-between gap-2">
                <dt className="shrink-0 text-[#a89f8e]">{item.label}</dt>
                <dd className="truncate text-right font-medium text-[#e9e1d0] tabular-nums">
                  {item.value}
                </dd>
              </div>
            ))}
          </dl>
        </div>
      </div>
    </aside>
  );
};

export const GameHUD: React.FC<GameHUDProps> = ({
  snap,
  onSetSpeed,
  onTogglePause,
  onSelectBuild,
  onConfirmPlacement,
  onTrainSoldier,
  onFocusCapital,
  onToggleMute,
  onSetRealSecondsPerGameHour,
  onResetCamera,
  onCloseCitizen,
  onReturnTitle,
}) => {
  const [activeTab, setActiveTab] = useState<DockTab>(null);

  // Escで下部パネルを閉じる（建設モード中はengine側が先にキャンセル）
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !snap.activeBuildType && activeTab !== null) {
        setActiveTab(null);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [activeTab, snap.activeBuildType]);

  const toggleTab = (tab: Exclude<DockTab, null>) => {
    setActiveTab((prev) => (prev === tab ? null : tab));
  };

  const activePlacement = snap.lockedPlacement ?? snap.hoverPlacement;
  const speedText = snap.isPaused ? '停止' : `${snap.speedMultiplier}×`;

  // 24時間時計の針角度（0時が上、時計回り）
  const dayRatio = (snap.hour + snap.minute / 60) / 24;
  const clockDeg = dayRatio * 360;

  const canTrain =
    snap.hasCompletedBarracks &&
    snap.soldiers + snap.trainingQueue.length < snap.maxSoldiers &&
    snap.resources.food >= GAME_CONFIG.military.foodCost &&
    snap.population >= GAME_CONFIG.military.populationCost;

  return (
    <div className="pointer-events-none fixed inset-0 z-10 flex flex-col justify-between">
      {/* === 3D空間に追従するラベル（建設中の残り時間・5か国名） === */}
      <div className="pointer-events-none fixed inset-0 overflow-hidden">
        {snap.floatingLabels.map((lb) =>
          lb.kind === 'building' ? (
            <div
              key={lb.id}
              className="absolute -translate-x-1/2 -translate-y-full border border-[#d4af6a]/70 bg-[#1a1815]/90 px-2 py-0.5 text-[11px] font-bold text-[#f7f1e3] shadow-md"
              style={{ left: `${lb.x}px`, top: `${lb.y}px` }}
            >
              <div className="whitespace-nowrap tabular-nums">{lb.text}</div>
              <div className="mt-0.5 h-1 w-full bg-[#38332c]">
                <div
                  className="h-full bg-[#eab308]"
                  style={{ width: `${Math.round(lb.progress * 100)}%` }}
                />
              </div>
            </div>
          ) : (
            <div
              key={lb.id}
              className="absolute -translate-x-1/2 -translate-y-full whitespace-nowrap px-2 py-0.5 text-xs font-bold tracking-wider text-white"
              style={{
                left: `${lb.x}px`,
                top: `${lb.y}px`,
                backgroundColor: 'rgba(20, 18, 16, 0.82)',
                borderBottom: `2px solid ${lb.color ?? '#facc15'}`,
              }}
            >
              {lb.text}
            </div>
          )
        )}
      </div>

      {/* === 上部バー（Cities: Skylines 風の横一列HUD） === */}
      <header className="pointer-events-auto flex w-full items-center justify-between gap-2 border-b border-[#3a342b] bg-[#1c1a17]/94 px-3 py-1.5 text-[#f3efe6] shadow-[0_4px_16px_rgba(0,0,0,0.4)]">
        <div className="flex min-w-0 items-center gap-3 overflow-x-auto">
          {/* 1. 年月日と季節 */}
          <div className="flex shrink-0 flex-col leading-tight">
            <span className="whitespace-nowrap text-xs font-bold tracking-wide text-[#f7f1e3] tabular-nums">
              {snap.year}年 {snap.month}月 {snap.day}日
            </span>
            <span className="text-[11px] font-medium text-[#d4af6a]">
              {snap.season}
            </span>
          </div>

          <div className="h-7 w-px shrink-0 bg-[#3a342b]" />

          {/* 2. 24時間時計（中央に現在速度を表示）＋速度ボタン */}
          <div className="flex shrink-0 items-center gap-2">
            <button
              type="button"
              onClick={onTogglePause}
              title="スペースキーで停止・再開"
              className="relative flex h-10 w-10 shrink-0 cursor-pointer items-center justify-center rounded-full border border-[#594f40] bg-[#131210] hover:border-[#d4af6a]"
            >
              <svg viewBox="0 0 40 40" className="absolute inset-0 h-full w-full">
                <circle
                  cx="20"
                  cy="20"
                  r="17"
                  fill="none"
                  stroke="#363129"
                  strokeWidth="2.5"
                />
                <circle
                  cx="20"
                  cy="20"
                  r="17"
                  fill="none"
                  stroke={snap.isPaused ? '#9a8f7e' : '#eab308'}
                  strokeWidth="2.5"
                  strokeDasharray={`${Math.max(2, dayRatio * 106.8)} 106.8`}
                  transform="rotate(-90 20 20)"
                />
                <line
                  x1="20"
                  y1="20"
                  x2={20 + Math.sin((clockDeg * Math.PI) / 180) * 14}
                  y2={20 - Math.cos((clockDeg * Math.PI) / 180) * 14}
                  stroke="#f5cb5c"
                  strokeWidth="1.5"
                  strokeOpacity="0.6"
                />
              </svg>
              <span className="relative z-10 text-[10px] font-bold text-[#fffaf0] tabular-nums">
                {speedText}
              </span>
            </button>

            <div className="flex flex-col leading-tight">
              <span className="text-xs font-bold text-[#f7f1e3] tabular-nums">
                {formatClock(snap.hour, snap.minute)}
              </span>
              <div className="mt-0.5 flex items-center gap-0.5">
                {GAME_CONFIG.time.speeds.map((sp, idx) => {
                  const active = snap.speedIndex === idx;
                  return (
                    <button
                      key={sp}
                      type="button"
                      onClick={() => onSetSpeed(idx)}
                      disabled={idx > 0 && !snap.hasCapital}
                      className={`h-5 min-w-[22px] cursor-pointer px-1 text-[10px] font-bold tabular-nums transition-colors ${
                        active
                          ? 'bg-[#b83324] text-[#fffaf0]'
                          : 'bg-[#2a2722] text-[#b9b09f] hover:bg-[#3a352e] hover:text-white'
                      } disabled:cursor-not-allowed disabled:opacity-35`}
                      title={idx === 0 ? '停止 (Space)' : `${sp}倍 (${idx})`}
                    >
                      {idx === 0 ? (
                        <Pause className="mx-auto h-2.5 w-2.5" />
                      ) : sp === 1 ? (
                        <Play className="mx-auto h-2.5 w-2.5" />
                      ) : (
                        `${sp}`
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          <div className="h-7 w-px shrink-0 bg-[#3a342b]" />

          {/* 3. ゴールド / 食糧（米俵） / 木 / 石（文字名なし、アイコンのみ） */}
          <div className="flex shrink-0 items-center gap-3.5">
            {RESOURCE_META.map(({ key, label, Icon }) => {
              const cur = snap.resources[key];
              const max = snap.storage[key];
              const net = snap.dailyNet[key];
              return (
                <div
                  key={key}
                  className="flex shrink-0 items-center gap-1.5"
                  title={`${label}（1日収支 ${formatNet(net)}）`}
                >
                  <Icon className="h-5 w-5 shrink-0" />
                  <div className="flex flex-col leading-none">
                    <span className="whitespace-nowrap text-xs font-bold text-[#f7f1e3] tabular-nums">
                      {cur}/{max}
                    </span>
                    <span
                      className={`mt-0.5 text-[10px] font-medium tabular-nums ${
                        net > 0
                          ? 'text-[#7fd17c]'
                          : net < 0
                          ? 'text-[#f07c70]'
                          : 'text-[#9e9585]'
                      }`}
                    >
                      {formatNet(net)}/日
                    </span>
                  </div>
                </div>
              );
            })}
          </div>

          <div className="h-7 w-px shrink-0 bg-[#3a342b]" />

          {/* 4. 人口 */}
          <div className="flex shrink-0 items-center gap-1.5" title="人口 / 居住可能人口">
            <PopulationIcon className="h-5 w-5 shrink-0" />
            <span className="whitespace-nowrap text-xs font-bold text-[#f7f1e3] tabular-nums">
              {snap.population}/{snap.housingCap}
            </span>
          </div>

          {/* 5. 兵力 */}
          <div className="flex shrink-0 items-center gap-1.5" title="兵力 / 最大兵力">
            <SoldierIcon className="h-5 w-5 shrink-0" />
            <span className="whitespace-nowrap text-xs font-bold text-[#f7f1e3] tabular-nums">
              {snap.soldiers}/{snap.maxSoldiers}
            </span>
          </div>
        </div>

        {/* 右端ユーティリティ（首都へ移動・設定アイコン・メニューアイコン） */}
        <TopUtilityControls
          muted={snap.muted}
          realSecondsPerGameHour={snap.realSecondsPerGameHour}
          isPlaying
          hasCapital={snap.hasCapital}
          onToggleMute={onToggleMute}
          onSetRealSecondsPerGameHour={onSetRealSecondsPerGameHour}
          onResetCamera={onResetCamera}
          onFocusCapital={onFocusCapital}
          onReturnTitle={onReturnTitle}
        />
      </header>

      {/* === 選択中の人物ステータス欄（画面右側） === */}
      {snap.selectedCitizen && (
        <CitizenStatusPanel citizen={snap.selectedCitizen} onClose={onCloseCitizen} />
      )}

      {/* === 通知トースト / 建設中の案内（上部直下・視界を塞がない位置） === */}
      <div className="pointer-events-none mt-2 flex flex-col items-center gap-2 px-4">
        {!snap.hasCapital && !snap.activeBuildType && (
          <div className="border border-[#d4af6a] bg-[#201d19]/92 px-4 py-1.5 text-xs font-bold tracking-wide text-[#f7e9c4] shadow-md">
            下部の「建築」から「首都（宮廷）」を選んで配置してください
          </div>
        )}

        {snap.activeBuildType && (
          <div className="pointer-events-auto flex flex-wrap items-center justify-center gap-3 border border-[#4d4538] bg-[#1b1916]/94 px-4 py-2 text-xs text-[#f3efe6] shadow-lg">
            <span className="font-bold text-[#f5cb5c]">
              {GAME_CONFIG.buildings[snap.activeBuildType].name}を配置中
            </span>
            {activePlacement && !activePlacement.valid && activePlacement.reason ? (
              <span className="font-bold text-[#ff8b80]">
                不可：{activePlacement.reason}
              </span>
            ) : activePlacement && activePlacement.valid ? (
              <span className="font-bold text-[#88df84]">
                {snap.lockedPlacement
                  ? 'この位置でもう一度左クリックすると決定'
                  : '建設可能（左クリックで場所を指定）'}
              </span>
            ) : (
              <span className="text-[#c5bcab]">地形にカーソルを合わせて左クリック</span>
            )}
            {snap.lockedPlacement && snap.lockedPlacement.valid && (
              <button
                type="button"
                onClick={onConfirmPlacement}
                className="cursor-pointer bg-[#2d7a46] px-2.5 py-1 text-xs font-bold text-white hover:bg-[#358f52]"
              >
                ここに建設
              </button>
            )}
            <button
              type="button"
              onClick={() => onSelectBuild(null)}
              className="cursor-pointer border border-[#524a3d] bg-[#2c2822] px-2 py-1 text-xs text-[#e2dac8] hover:border-[#d4af6a]"
            >
              取消 (Esc)
            </button>
          </div>
        )}

        {snap.statusToast && (
          <div
            key={snap.statusToast.id}
            className={`px-4 py-1.5 text-xs font-bold shadow-md ${
              snap.statusToast.kind === 'error'
                ? 'border border-[#b84438] bg-[#2f1614]/94 text-[#ffd4cf]'
                : snap.statusToast.kind === 'success'
                ? 'border border-[#4c9655] bg-[#162719]/94 text-[#d5f5d8]'
                : 'border border-[#8c7852] bg-[#1f1c18]/94 text-[#f5ecd9]'
            }`}
          >
            {snap.statusToast.message}
          </div>
        )}
      </div>

      {/* === 下部エリア（操作パネル＋4つのアイコンドック） === */}
      <div className="mt-auto flex flex-col items-center">
        {/* 展開パネル（下部バーの直上に開く） */}
        {activeTab !== null && (
          <section className="ui-panel pointer-events-auto mb-2 w-[min(920px,95vw)] border border-[#494135] bg-[#1d1b17]/95 text-[#f3efe6] shadow-[0_-8px_28px_rgba(0,0,0,0.45)]">
            <div className="flex items-center justify-between border-b border-[#342f26] px-4 py-2">
              <h2 className="text-sm font-bold tracking-wider text-[#f5e7c4]">
                {activeTab === 'build'
                  ? '建築'
                  : activeTab === 'military'
                  ? '軍事行動'
                  : activeTab === 'research'
                  ? '研究'
                  : 'レポート'}
              </h2>
              <button
                type="button"
                onClick={() => setActiveTab(null)}
                aria-label="閉じる"
                className="flex h-7 w-7 cursor-pointer items-center justify-center text-[#bdb3a1] hover:bg-[#312d26] hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* 1. 建築パネル */}
            {activeTab === 'build' && (
              <div className="game-scroll grid max-h-[260px] grid-cols-1 gap-2 overflow-y-auto p-3 sm:grid-cols-2 lg:grid-cols-3">
                {GAME_CONFIG.buildingOrder.map((bType) => {
                  const cfg = GAME_CONFIG.buildings[bType];
                  // 首都は建設後に一覧から消える
                  if (cfg.unique && snap.hasCapital) return null;

                  const locked = Boolean(cfg.requiresCapital && !snap.hasCapital);
                  const woodCost = cfg.cost.wood ?? 0;
                  const canAfford = snap.resources.wood >= woodCost;
                  const selected = snap.activeBuildType === bType;

                  return (
                    <button
                      key={bType}
                      type="button"
                      disabled={locked}
                      onClick={() => {
                        onSelectBuild(selected ? null : bType);
                      }}
                      className={`flex cursor-pointer items-start gap-3 border p-2.5 text-left transition-colors ${
                        selected
                          ? 'border-[#eab308] bg-[#362f1f]'
                          : 'border-[#383228] bg-[#26231e] hover:border-[#8f7a53] hover:bg-[#2f2b24]'
                      } disabled:cursor-not-allowed disabled:opacity-40`}
                    >
                      <div className="flex h-11 w-11 shrink-0 items-center justify-center border border-[#3d372c] bg-[#191714]">
                        <BuildingGlyph type={bType} className="h-8 w-8" />
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-baseline justify-between gap-2">
                          <span className="truncate text-xs font-bold text-[#f7f1e3]">
                            {cfg.name}
                          </span>
                          <span className="shrink-0 text-[10px] text-[#b4aa98] tabular-nums">
                            {cfg.size}×{cfg.size}
                          </span>
                        </div>
                        <div className="mt-1 flex items-center gap-2 text-[11px] tabular-nums">
                          <span className={canAfford ? 'text-[#e3c898]' : 'text-[#f07c70]'}>
                            {woodCost > 0 ? `木${woodCost}` : '無料'}
                          </span>
                          <span className="text-[#696052]">·</span>
                          <span className="text-[#c7beae]">{formatBuildTime(cfg.buildHours)}</span>
                        </div>
                        <p className="mt-1 text-[10px] leading-snug text-[#a9a08f]">
                          {cfg.effectText}
                        </p>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}

            {/* 2. 軍事行動パネル */}
            {activeTab === 'military' && (
              <div className="p-4">
                {!snap.hasCompletedBarracks ? (
                  <p className="py-5 text-center text-sm text-[#c4baaa]">
                    兵を訓練するには、先に「兵舎（訓練場）」を建設して完成させてください。
                  </p>
                ) : (
                  <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                    <div className="flex items-center gap-3">
                      <div className="flex h-12 w-12 items-center justify-center border border-[#4a4133] bg-[#161411]">
                        <SoldierIcon className="h-8 w-8" />
                      </div>
                      <div>
                        <div className="text-sm font-bold text-[#f7f1e3]">
                          兵士の訓練
                        </div>
                        <div className="mt-0.5 text-xs text-[#c7beae] tabular-nums">
                          費用：食糧{GAME_CONFIG.military.foodCost} · 人口{GAME_CONFIG.military.populationCost} · 所要：{formatBuildTime(GAME_CONFIG.military.trainHours)}
                        </div>
                        <div className="mt-0.5 text-xs text-[#d4af6a] tabular-nums">
                          現在の兵力：{snap.soldiers}/{snap.maxSoldiers}（訓練中：{snap.trainingQueue.length}人）
                        </div>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={onTrainSoldier}
                      disabled={!canTrain}
                      className="mc-btn mc-btn-primary h-11 shrink-0 cursor-pointer px-6 text-sm font-bold text-[#fffaf0] disabled:cursor-not-allowed disabled:opacity-40"
                    >
                      1人訓練する
                    </button>
                  </div>
                )}

                {snap.trainingQueue.length > 0 && (
                  <div className="mt-4 border-t border-[#342f26] pt-3">
                    <div className="mb-2 text-xs font-bold text-[#e2d8c5]">
                      訓練中の兵士（{snap.trainingQueue.length}人）
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {snap.trainingQueue.map((item, idx) => {
                        const pct = Math.max(
                          0,
                          Math.min(100, ((item.totalHours - item.remainingHours) / item.totalHours) * 100)
                        );
                        return (
                          <div
                            key={item.id}
                            className="w-36 border border-[#3d362b] bg-[#25221d] px-2.5 py-1.5"
                          >
                            <div className="flex items-center justify-between text-[11px] tabular-nums">
                              <span className="text-[#f3efe6]">{idx === 0 ? '訓練中' : '待機'}</span>
                              <span className="text-[#f5cb5c]">{formatMmSs(item.remainingHours)}</span>
                            </div>
                            <div className="mt-1 h-1.5 w-full bg-[#151310]">
                              <div className="h-full bg-[#d4af6a]" style={{ width: `${pct}%` }} />
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* 3. 研究パネル */}
            {activeTab === 'research' && (
              <div className="py-10 text-center">
                <p className="text-base font-bold tracking-widest text-[#d4af6a]">準備中</p>
              </div>
            )}

            {/* 4. レポートパネル */}
            {activeTab === 'report' && (
              <div className="game-scroll grid max-h-[290px] grid-cols-1 gap-4 overflow-y-auto p-4 md:grid-cols-2">
                <div>
                  <h3 className="mb-2 text-xs font-bold text-[#d4af6a]">
                    資源ごとの1日あたり収支内訳
                  </h3>
                  <div className="flex flex-col divide-y divide-[#332e26] border border-[#3a342a] bg-[#24211c]">
                    {RESOURCE_META.map(({ key, label, Icon }) => {
                      const br = snap.breakdown[key];
                      return (
                        <div key={key} className="p-2.5">
                          <div className="flex items-center justify-between">
                            <div className="flex items-center gap-2">
                              <Icon className="h-4 w-4" />
                              <span className="text-xs font-bold text-[#f3efe6]">{label}</span>
                            </div>
                            <span
                              className={`text-xs font-bold tabular-nums ${
                                br.netPerDay > 0
                                  ? 'text-[#7fd17c]'
                                  : br.netPerDay < 0
                                  ? 'text-[#f07c70]'
                                  : 'text-[#a59c8d]'
                              }`}
                            >
                              合計 {formatNet(Math.round(br.netPerDay))}/日
                            </span>
                          </div>
                          {br.sources.length === 0 ? (
                            <p className="mt-1 pl-6 text-[11px] text-[#8d8476]">変動なし</p>
                          ) : (
                            <div className="mt-1.5 flex flex-col gap-0.5 pl-6">
                              {br.sources.map((s, idx) => (
                                <div
                                  key={idx}
                                  className="flex items-center justify-between text-[11px] tabular-nums"
                                >
                                  <span className="text-[#c5bcac]">{s.label}</span>
                                  <span
                                    className={
                                      s.amountPerDay >= 0 ? 'text-[#89d686]' : 'text-[#f08b80]'
                                    }
                                  >
                                    {formatNet(Math.round(s.amountPerDay))}
                                  </span>
                                </div>
                              ))}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>

                <div>
                  <h3 className="mb-2 text-xs font-bold text-[#d4af6a]">
                    建設中の建物（{snap.constructing.length}棟）
                  </h3>
                  {snap.constructing.length === 0 ? (
                    <div className="border border-[#3a342a] bg-[#24211c] p-4 text-center text-xs text-[#9c9384]">
                      現在建設中の建物はありません
                    </div>
                  ) : (
                    <div className="flex flex-col gap-2">
                      {snap.constructing.map((c) => (
                        <div
                          key={c.id}
                          className="border border-[#3a342a] bg-[#24211c] p-2.5"
                        >
                          <div className="flex items-center justify-between text-xs tabular-nums">
                            <span className="font-bold text-[#f3efe6]">{c.name}</span>
                            <span className="text-[#f5cb5c]">残り {formatMmSs(c.remainingHours)}</span>
                          </div>
                          <div className="mt-1.5 h-1.5 w-full bg-[#151310]">
                            <div
                              className="h-full bg-[#eab308]"
                              style={{ width: `${Math.round(c.progress * 100)}%` }}
                            />
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}
          </section>
        )}

        {/* 下部アイコンバー（4つ：建築・軍事行動・研究・レポート） */}
        <footer className="pointer-events-auto mb-2.5 flex items-center gap-1.5 border border-[#4a4134] bg-[#1c1a17]/95 p-1.5 shadow-[0_6px_22px_rgba(0,0,0,0.45)]">
          {(
            [
              { id: 'build', label: '建築', Icon: Hammer },
              { id: 'military', label: '軍事行動', Icon: Swords },
              { id: 'research', label: '研究', Icon: BookOpen },
              { id: 'report', label: 'レポート', Icon: BarChart3 },
            ] as const
          ).map(({ id, label, Icon }) => {
            const active = activeTab === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => toggleTab(id)}
                className={`flex h-12 min-w-[78px] cursor-pointer flex-col items-center justify-center gap-0.5 px-3 text-[11px] font-bold transition-colors ${
                  active
                    ? 'bg-[#b83324] text-[#fffaf0]'
                    : 'bg-[#2a2722] text-[#dfd7c8] hover:bg-[#38332c] hover:text-white'
                }`}
              >
                <Icon className="h-4 w-4" />
                <span className="whitespace-nowrap">{label}</span>
              </button>
            );
          })}
        </footer>

        {/* 控えめな操作ガイド（右下に小さく） */}
        <div className="pointer-events-none fixed right-3 bottom-3 hidden text-[10px] font-medium text-[#f3efe6]/80 drop-shadow-[0_1px_2px_rgba(0,0,0,0.9)] lg:block">
          移動 WASD・右ドラッグ ／ 回転 Q・E ／ 拡縮 ホイール ／ 速度 Space・1-5
        </div>
      </div>
    </div>
  );
};

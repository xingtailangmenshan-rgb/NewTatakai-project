import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  BarChart3,
  BookOpen,
  Bug,
  Coins,
  Crosshair,
  GripVertical,
  Hammer,
  Hand,
  MapPin,
  Minus,
  Plus,
  RotateCw,
  Scale,
  ScrollText,
  Shield,
  Swords,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import {
  GAME_CONFIG,
  getBuildingDisplayName,
  getBuildingLimit,
  getBuildingUnlockEra,
  getEraCitizenGearLabels,
  getEraDef,
  getEraInitialBuildCost,
  getEraInitialBuildHours,
  isBuildingUnlockedInEra,
  type AssignableJob,
  type BuildingCategory,
  type BuildingType,
  type CitizenStatus,
  type EraIndex,
  type FormationType,
  type MarchStyle,
  type ResourceKey,
  type WeaponType,
} from '../game/config';
import {
  findActiveWar,
  FORMATION_TYPE_TO_JP,
  hasTrucePair,
  RESOURCE_KEY_JP,
  SQUAD_ORDER_DESCS,
  SQUAD_ORDER_LABELS,
  SQUAD_ORDER_TYPES,
  type SquadOrderType,
} from '../game/commanderAi';
import { gameAudio } from '../game/audio';
import { getEraThemeStyleVars, getEraUiTheme } from '../game/eraTheme';
import type { SavedGameData } from '../game/saveDb';
import type {
  CitizenSnapshot,
  GameSnapshot,
  GroundTileInfoSnapshot,
  SelectedRockSnapshot,
} from '../game/types';
import { BuildingInfoPanel } from './BuildingInfoPanel';
import { EraRoadmapModal } from './EraRoadmapModal';
import {
  BuildingGlyph,
  DirectionArrowIcon,
  EraCrownIcon,
  GoldIcon,
  NextActionCompassIcon,
  PopulationIcon,
  RiceBaleIcon,
  SoldierIcon,
  StarRankIcon,
  StoneIcon,
  WoodIcon,
} from './Icons';
import { CheatModal } from './CheatModal';
import { MuromachiClock } from './MuromachiClock';
import { PolicyChoiceModal } from './PolicyChoiceModal';
import { SaveLoadModal } from './SaveLoadModal';
import { TopUtilityControls } from './TopUtilityModals';
import { OpeningGuide, type GuideUiHighlight } from './OpeningGuide';
import { ResearchModal, ResearchRevealModal } from './ResearchModal';
import type { GameEngine } from '../game/engine';

type DockTab = 'build' | 'jobs' | 'military' | 'diplomacy' | 'report' | null;

interface GameHUDProps {
  snap: GameSnapshot;
  engineRef: React.RefObject<GameEngine | null>;
  autosaveIntervalHours: number;
  onSetAutosaveIntervalHours: (hours: number) => void;
  onSetSpeed: (idx: number) => void;
  onTogglePause: () => void;
  onSelectBuild: (type: BuildingType | null) => void;
  onRotateBuild: () => void;
  onConfirmPlacement: () => void;
  onNudgePlacement: (dir: 'up' | 'down' | 'left' | 'right') => void;
  onAdjustJob: (job: AssignableJob, delta: number) => void;
  onTrainSoldier: (weapon: WeaponType, buildingId: string) => void;
  onStartWeaponResearch: (weapon: WeaponType) => void;
  onUpgradeBuilding?: (buildingId: string) => void;
  onBoostTask?: (
    kind: 'build' | 'upgrade' | 'train' | 'research',
    targetId: string,
    useFree?: boolean
  ) => boolean;
  onChooseEraPolicy?: (era: EraIndex, policyId: string) => boolean;
  onFocusNextAction?: () => void;
  onDismissAchievementBanner?: () => void;
  onRallyBarracks: (buildingId: string) => void;
  onInviteImmigrant: () => void;
  onSetAttackFormation: (formation: FormationType) => void;
  onSetDefenseFormation: (formation: FormationType) => void;
  onSetAttackMarchStyle: (style: MarchStyle) => void;
  onSetDefenseMarchStyle: (style: MarchStyle) => void;
  onSetSoldierMoveCommandMode: (enabled: boolean) => void;
  onCommandCitizenHold: (citizenId: string) => void;
  onClearCitizenManualOrder: (citizenId: string) => void;
  onChargeBattle: () => void;
  onSetInvasionPlanning: (enabled: boolean) => void;
  onToggleInvasionTarget: (buildingId: string) => void;
  onReorderInvasionTargets: (fromIdx: number, toIdx: number) => void;
  onClearInvasionTargets: () => void;
  onSetInvasionDeployCount: (count: number) => void;
  onLaunchInvasion: () => void;
  onRetreatInvasion: () => void;
  onCreateSquad: (
    squadId: string,
    size: number,
    order: SquadOrderType,
    targetNationId: number | null,
    formation: FormationType,
    retreatAt?: number
  ) => boolean;
  onUpdateSquadOrder: (
    squadId: string,
    order: SquadOrderType,
    targetNationId: number | null,
    formation?: FormationType,
    retreatAt?: number
  ) => boolean;
  onDisbandSquad: (squadId: string) => void;
  onDeclareWar: (targetNationId: number, reasonLabel?: string) => void;
  onProposePeace: (
    targetNationId: number,
    truceDays: number,
    tributeResource: ResourceKey | null,
    tributeAmount: number
  ) => void;
  onRespondPeace: (proposalId: string, accept: boolean) => void;
  onToggleTradePact?: (targetNationId: number) => void;
  onExecuteSpotTrade?: (targetNationId: number) => void;
  onSendDiplomaticGift?: (targetNationId: number, res: ResourceKey) => void;
  onProposeNonAggression?: (targetNationId: number) => void;
  onProposeAlliance?: (targetNationId: number) => void;
  onDemandTribute?: (targetNationId: number) => void;
  onResolveWorldEvent?: (eventId: string, choiceId: string) => void;
  onFocusCapital: () => void;
  onFocusWorldPos: (wx: number, wz: number) => void;
  onToggleInspectionOverlay: () => void;
  onToggleMute: () => void;
  onSetRealSecondsPerGameHour: (seconds: number) => void;
  onResetCamera: () => void;
  onCloseCitizen: () => void;
  onCloseBuilding: () => void;
  onCloseRock: () => void;
  onCloseGround: () => void;
  onRelocateBuilding?: (buildingId: string) => void;
  onDemolishBuilding: (buildingId: string) => void;
  onDemolishRoadAt: (tx: number, tz: number) => void;
  onSetOverlayPaused: (paused: boolean) => void;
  onRuleProposePeace: (enemyNationId: number) => void;
  onReturnTitle: () => void;
  onExportSave: () => SavedGameData | null;
  onImportSave: (data: SavedGameData) => void;
  onDismissOpeningGuide: () => void;
  showPerfOverlay?: boolean;
  onSetShowPerfOverlay?: (val: boolean) => void;
  swapQE?: boolean;
  onSetSwapQE?: (val: boolean) => void;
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
  { key: 'food', label: '食糧（パン）', Icon: RiceBaleIcon },
  { key: 'wood', label: '木', Icon: WoodIcon },
  { key: 'stone', label: '石', Icon: StoneIcon },
];

const ROTATION_LABELS = ['南向き', '東向き', '北向き', '西向き'];

function getStatusTextClass(status: CitizenStatus): string {
  switch (status) {
    case '勤務中':
      return 'text-[#f5cb5c]';
    case '戦闘中':
      return 'text-[#f07c70]';
    case '警戒中':
      return 'text-[#f59e0b]';
    case '見張り中':
      return 'text-[#38bdf8]';
    case '出漁中':
      return 'text-[#67e8f9]';
    case '自由時間':
      return 'text-[#7fd17c]';
    case '就寝中':
      return 'text-[#9cb4e8]';
    case '輸送中':
      return 'text-[#67e8f9]';
    case '進軍中':
      return 'text-[#fb7185]';
    case '召集整列':
      return 'text-[#fcd34d]';
    case '陣形整列':
      return 'text-[#fbbf24]';
    case '後退中':
      return 'text-[#fca5a5]';
    case '偵察中':
      return 'text-[#93c5fd]';
  }
}

const CitizenStatusPanel: React.FC<{
  citizen: CitizenSnapshot;
  soldierMoveCommandMode: boolean;
  onToggleSoldierMoveMode: (enabled: boolean) => void;
  onHoldSoldier: (id: string) => void;
  onResetSoldierOrder: (id: string) => void;
  onClose: () => void;
}> = ({
  citizen,
  soldierMoveCommandMode,
  onToggleSoldierMoveMode,
  onHoldSoldier,
  onResetSoldierOrder,
  onClose,
}) => {
  const hpPct = Math.max(0, Math.min(100, (citizen.hp / Math.max(1, citizen.maxHp)) * 100));
  const hpBarColor =
    hpPct > 60 ? 'bg-[#4f9f5a]' : hpPct > 30 ? 'bg-[#d4a02c]' : 'bg-[#c44235]';

  return (
    <aside
      aria-label="人物ステータス"
      className="ui-panel pointer-events-auto fixed top-14 right-3 z-20 flex max-h-[calc(100vh-11.5rem)] w-[248px] flex-col border border-[#4f4739] bg-[#1c1a17]/95 text-[#f3efe6] shadow-[0_12px_32px_rgba(0,0,0,0.55)] sm:w-[266px]"
    >
      <div className="flex items-center justify-between border-b border-[#342f26] px-3 py-2">
        <div className="min-w-0">
          <div className="truncate text-xs font-bold tracking-wide text-[#f7f1e3]">
            {citizen.name}
          </div>
          <div className="flex items-center gap-1.5 truncate text-[10px] text-[#afa695]">
            <span
              className="inline-block h-2 w-2 shrink-0"
              style={{ backgroundColor: citizen.nationColor }}
            />
            <span className="truncate">所属国：{citizen.nationName}</span>
            <span>·</span>
            <span className="truncate">{citizen.homeName ?? '野宿'}</span>
          </div>
        </div>
        <button
          type="button"
          onClick={() => {
            gameAudio.play('ui_cancel', 'GameHUD.tsx（人物パネル閉じる）');
            onClose();
          }}
          aria-label="ステータスを閉じる"
          className="flex h-6 w-6 shrink-0 cursor-pointer items-center justify-center text-[#bdb3a1] hover:bg-[#312d26] hover:text-white"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>

      <div className="game-scroll flex flex-col gap-2 overflow-y-auto px-3 py-2.5 text-[11px]">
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

        {/* 仕様書12：満腹度・携行食糧 */}
        {typeof citizen.fullness === 'number' && (
          <div className="border border-[#332e25] bg-[#24211c] px-2.5 py-1.5">
            <div className="flex items-center justify-between">
              <span className={citizen.isHungry ? 'font-bold text-[#fb7185]' : 'text-[#c9bfae]'}>
                満腹度{citizen.isHungry ? '（空腹・減速）' : ''}
              </span>
              <span className="font-bold text-[#f7f1e3] tabular-nums">{citizen.fullness}%</span>
            </div>
            <div className="mt-1 h-1.5 w-full bg-[#13110e]">
              <div
                className={`h-full ${
                  citizen.isHungry
                    ? 'bg-[#e11d48]'
                    : citizen.fullness <= 50
                      ? 'bg-[#d4a02c]'
                      : 'bg-[#4f9f5a]'
                }`}
                style={{ width: `${Math.max(0, Math.min(100, citizen.fullness))}%` }}
              />
            </div>
            <div className="mt-1 text-[10px] text-[#a89f8e]">
              毎日 8時・12時・21時 に保存量から1個消費
            </div>
          </div>
        )}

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

        {/* 兵士の熟練度（★0〜3）＆兵科特性 */}
        {citizen.job === 'soldier' && (
          <div className="border border-[#473c28] bg-[#231d14] px-2.5 py-1.5">
            <div className="flex items-center justify-between">
              <span className="font-bold text-[#d4af6a]">熟練度</span>
              <div className="flex items-center gap-1 tabular-nums">
                <div className="flex items-center gap-0.5">
                  {[0, 1, 2].map((i) => (
                    <StarRankIcon
                      key={i}
                      className="h-3.5 w-3.5"
                      filled={i < (citizen.veteranRank ?? 0)}
                    />
                  ))}
                </div>
                <span className="font-bold text-[#fde68a]">
                  {(citizen.veteranRank ?? 0) === 0
                    ? '新兵'
                    : (citizen.veteranRank ?? 0) === 1
                      ? '熟練'
                      : (citizen.veteranRank ?? 0) === 2
                        ? '精鋭'
                        : '歴戦'}
                </span>
              </div>
            </div>
            {(() => {
              const xp = citizen.xp ?? 0;
              const rank = citizen.veteranRank ?? 0;
              const prevReq = rank === 0 ? 0 : rank === 1 ? 30 : rank === 2 ? 80 : 160;
              const nextReq = rank === 0 ? 30 : rank === 1 ? 80 : rank === 2 ? 160 : 160;
              const pct =
                rank >= 3
                  ? 100
                  : Math.max(0, Math.min(100, ((xp - prevReq) / Math.max(1, nextReq - prevReq)) * 100));
              return (
                <>
                  <div className="mt-1 flex items-center justify-between text-[10px] text-[#cfc7b8] tabular-nums">
                    <span>経験値 {xp}{rank < 3 ? ` / ${nextReq}` : ' (最大)'}</span>
                    <span>撃破 {citizen.kills ?? 0}名</span>
                  </div>
                  <div className="mt-1 h-1.5 w-full bg-[#13110e]">
                    <div className="h-full bg-[#eab308]" style={{ width: `${pct}%` }} />
                  </div>
                </>
              );
            })()}
            {citizen.traitSummary && (
              <div className="mt-1 text-[10px] font-bold text-[#88df84]">
                兵科特性：{citizen.traitSummary}
              </div>
            )}
          </div>
        )}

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

        <div className="border-t border-[#342f26] pt-2">
          <div className="mb-1 text-[10px] font-bold tracking-wider text-[#d4af6a]">行動</div>
          <dl className="flex flex-col gap-1 border border-[#332e25] bg-[#24211c] px-2.5 py-1.5">
            <div className="flex items-center justify-between gap-2">
              <dt className="shrink-0 text-[#a89f8e]">目的地</dt>
              <dd className="truncate text-right font-medium text-[#f3efe6] tabular-nums">
                {citizen.destination}
                {citizen.destinationCoords ? ` ${citizen.destinationCoords}` : ''}
              </dd>
            </div>
            {(citizen.isStopped || citizen.nextTile || citizen.stopReason || citizen.blockedBy) && (
              <>
                {citizen.nextTile && (
                  <div className="flex items-center justify-between gap-2">
                    <dt className="shrink-0 text-[#a89f8e]">次のマス</dt>
                    <dd className="truncate text-right font-medium text-[#f3efe6] tabular-nums">
                      {citizen.nextTile}
                    </dd>
                  </div>
                )}
                {citizen.stopReason && (
                  <div className="flex items-center justify-between gap-2">
                    <dt className="shrink-0 text-[#a89f8e]">止まっている理由</dt>
                    <dd className="truncate text-right font-medium text-[#fbbf24]">
                      {citizen.stopReason}
                    </dd>
                  </div>
                )}
                {citizen.blockedBy && (
                  <div className="flex items-center justify-between gap-2">
                    <dt className="shrink-0 text-[#a89f8e]">何に阻まれているか</dt>
                    <dd className="truncate text-right font-medium text-[#f87171]">
                      {citizen.blockedBy}
                    </dd>
                  </div>
                )}
              </>
            )}
            <div className="flex items-center justify-between gap-2">
              <dt className="shrink-0 text-[#a89f8e]">状況</dt>
              <dd className={`font-bold ${getStatusTextClass(citizen.status)}`}>
                {citizen.status}
              </dd>
            </div>
            {(citizen.spottedActive || citizen.spotterActive) && (
              <div className="flex items-center justify-between gap-2">
                <dt className="shrink-0 text-[#a89f8e]">視認</dt>
                <dd className="font-bold text-white">
                  {citizen.spottedActive ? '発見されている' : '敵を発見中'}
                </dd>
              </div>
            )}
            {citizen.stationedTowerName && (
              <div className="flex items-center justify-between gap-2">
                <dt className="shrink-0 text-[#a89f8e]">配置場所</dt>
                <dd className="truncate text-right font-bold text-[#38bdf8]">
                  {citizen.stationedTowerName}（射程2倍）
                </dd>
              </div>
            )}
          </dl>
        </div>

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

        {citizen.nationId === 0 && citizen.job === 'soldier' && (
          <div className="border-t border-[#342f26] pt-2">
            <div className="mb-1 flex items-center justify-between">
              <span className="text-[10px] font-bold tracking-wider text-[#d4af6a]">
                個別指揮（単独移動）
              </span>
              {citizen.manualOrder && (
                <span className="border border-[#eab308]/70 bg-[#362f1f] px-1.5 py-0.5 text-[9px] font-bold text-[#fde68a]">
                  {citizen.manualOrder === 'move' ? '指定移動' : '待機命令'}
                </span>
              )}
            </div>
            <div className="flex flex-col gap-1.5 border border-[#332e25] bg-[#24211c] p-2">
              {citizen.manualTargetLabel && (
                <div className="text-[10px] text-[#cfe8ff] tabular-nums">
                  命令先：{citizen.manualTargetLabel}
                </div>
              )}
              <button
                type="button"
                onClick={() => onToggleSoldierMoveMode(!soldierMoveCommandMode)}
                className={`flex min-h-[44px] w-full cursor-pointer items-center justify-center gap-1.5 border text-[11px] font-bold transition-colors ${
                  soldierMoveCommandMode
                    ? 'border-[#38bdf8] bg-[#163d4f] text-[#e0f2fe]'
                    : 'border-[#5a4e3d] bg-[#2a2722] text-[#f3efe6] hover:border-[#d4af6a]'
                }`}
              >
                <MapPin className="h-3.5 w-3.5" />
                <span>{soldierMoveCommandMode ? '移動先指定中…（解除）' : '移動先を指定'}</span>
              </button>
              <button
                type="button"
                onClick={() => onHoldSoldier(citizen.id)}
                className="flex min-h-[44px] w-full cursor-pointer items-center justify-center gap-1.5 border border-[#5a4e3d] bg-[#2a2722] text-[11px] font-bold text-[#f3efe6] hover:border-[#d4af6a]"
              >
                <Hand className="h-3.5 w-3.5" />
                <span>現在地で待機・迎撃</span>
              </button>
              {citizen.manualOrder && (
                <button
                  type="button"
                  onClick={() => onResetSoldierOrder(citizen.id)}
                  className="flex min-h-[44px] w-full cursor-pointer items-center justify-center border border-[#4a4134] bg-[#1a1815] text-[10px] font-bold text-[#d4af6a] hover:border-[#eab308]"
                >
                  自動・部隊指揮に戻す
                </button>
              )}
              <div className="text-[9px] text-[#9e9585]">
                ※ 兵士選択中に地面を右クリックしても移動指示可
              </div>
            </div>
          </div>
        )}
      </div>
    </aside>
  );
};

const GroundInfoPanel: React.FC<{
  ground: GroundTileInfoSnapshot;
  onDemolishRoad: (tx: number, tz: number) => void;
  onClose: () => void;
}> = ({ ground, onDemolishRoad, onClose }) => {
  const waterText =
    ground.waterKind === 'sea' ? '海' : ground.waterKind === 'river' ? '川' : null;
  const hasOwnRoad =
    ground.road &&
    ground.road !== 'none' &&
    (ground.roadNationId === 0 || ground.roadNationId === -1);
  return (
    <aside className="ui-panel pointer-events-auto fixed top-16 right-3 z-20 w-[236px] border border-[#594f40] bg-[#1c1a17]/95 text-[#f3efe6] shadow-[0_12px_28px_rgba(0,0,0,0.52)]">
      <div className="flex items-center justify-between border-b border-[#342f26] px-3 py-2">
        <div className="flex items-center gap-1.5">
          <span
            className="inline-block h-2.5 w-2.5 shrink-0"
            style={{ backgroundColor: ground.ownerColor }}
          />
          <h3 className="text-xs font-bold tracking-wider text-[#f5e7c4]">地面情報</h3>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="閉じる"
          className="flex h-6 w-6 cursor-pointer items-center justify-center text-[#bdb3a1] hover:bg-[#312d26] hover:text-white"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>
      <dl className="flex flex-col gap-1.5 p-3 text-[11px]">
        <div className="flex items-center justify-between gap-2">
          <dt className="text-[#a89f8e]">バイオーム</dt>
          <dd className="font-bold text-[#f7f1e3]">
            {ground.biomeName}
            {waterText ? `（${waterText}）` : ''}
          </dd>
        </div>
        <div className="flex items-center justify-between gap-2">
          <dt className="text-[#a89f8e]">標高</dt>
          <dd className="font-bold text-[#f7f1e3] tabular-nums">{ground.elevation.toFixed(1)}</dd>
        </div>
        <div className="flex items-center justify-between gap-2">
          <dt className="text-[#a89f8e]">所有国</dt>
          <dd className="flex items-center gap-1.5 font-bold text-[#f7f1e3]">
            <span
              className="inline-block h-2 w-2 shrink-0"
              style={{ backgroundColor: ground.ownerColor }}
            />
            <span>{ground.ownerName}</span>
          </dd>
        </div>
        <div className="flex items-center justify-between gap-2">
          <dt className="text-[#a89f8e]">建築</dt>
          <dd className={`font-bold ${ground.buildable ? 'text-[#8be388]' : 'text-[#f5978e]'}`}>
            {ground.buildable ? '建築可能' : '建築不可'}
          </dd>
        </div>
        {ground.road && ground.road !== 'none' && (
          <div className="flex items-center justify-between gap-2">
            <dt className="text-[#a89f8e]">舗装</dt>
            <dd className="font-bold text-[#f5cb5c]">{ground.road === 'bridge' ? '橋' : '道'}</dd>
          </div>
        )}
        {hasOwnRoad && (
          <button
            type="button"
            onClick={() => {
              onDemolishRoad(ground.tx, ground.tz);
              onClose();
            }}
            className="mt-1 h-8 w-full cursor-pointer border border-[#8f3b32] bg-[#3a1a17] text-[11px] font-bold text-[#ffd6d2] hover:bg-[#52231f]"
          >
            {ground.road === 'bridge' ? '橋を撤去（即時）' : '道を撤去（即時）'}
          </button>
        )}
      </dl>
    </aside>
  );
};

const RockInfoPanel: React.FC<{
  rock: SelectedRockSnapshot;
  onClose: () => void;
}> = ({ rock, onClose }) => {
  const accentColor = rock.origin === 'water' ? '#67e8f9' : '#d6c8a8';
  const ratio = rock.maxAmount > 0 ? Math.max(0, Math.min(100, (rock.remainingAmount / rock.maxAmount) * 100)) : 0;
  return (
    <aside className="ui-panel pointer-events-auto fixed top-16 right-3 z-20 w-[236px] border border-[#594f40] bg-[#1c1a17]/95 text-[#f3efe6] shadow-[0_12px_28px_rgba(0,0,0,0.52)]">
      <div className="flex items-center justify-between border-b border-[#342f26] px-3 py-2">
        <div className="flex items-center gap-1.5">
          <span
            className="inline-block h-2.5 w-2.5 shrink-0"
            style={{ backgroundColor: accentColor }}
          />
          <h3 className="text-xs font-bold tracking-wider text-[#f5e7c4]">{rock.originLabel}</h3>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="閉じる"
          className="flex h-6 w-6 cursor-pointer items-center justify-center text-[#bdb3a1] hover:bg-[#312d26] hover:text-white"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>
      <dl className="flex flex-col gap-1.5 p-3 text-[11px]">
        <div className="flex items-center justify-between gap-2">
          <dt className="text-[#a89f8e]">種類 / サイズ</dt>
          <dd className="font-bold text-[#f7f1e3]">
            種類{rock.rockType}（{rock.sizeLabel}）
          </dd>
        </div>
        <div className="flex flex-col gap-1">
          <div className="flex items-center justify-between gap-2">
            <dt className="text-[#a89f8e]">残り石量</dt>
            <dd className="font-bold text-[#f7f1e3] tabular-nums">
              {rock.remainingAmount} / {rock.maxAmount}
            </dd>
          </div>
          <div className="h-1.5 w-full bg-[#302b24]">
            <div
              className="h-full transition-all"
              style={{ width: `${ratio}%`, backgroundColor: accentColor }}
            />
          </div>
        </div>
        <div className="flex items-center justify-between gap-2">
          <dt className="text-[#a89f8e]">採掘時間</dt>
          <dd className="font-bold text-[#f7f1e3] tabular-nums">{rock.mineHours.toFixed(1)} 時間</dd>
        </div>
        <div className="flex items-center justify-between gap-2">
          <dt className="text-[#a89f8e]">標高 / 座標</dt>
          <dd className="font-bold text-[#f7f1e3] tabular-nums">
            {rock.elevation.toFixed(1)} ({rock.tx}, {rock.tz})
          </dd>
        </div>
        <p className="mt-0.5 text-[10px] leading-snug text-[#a89f8e]">
          ※ 掘り終えた岩は消滅し、再生しません。
        </p>
      </dl>
    </aside>
  );
};

function GameBgmPlayer({ snap }: { snap: GameSnapshot }) {
  // 統合Web Audioエンジン経由で平穏/戦争BGMを切替（環境音が途切れない）
  const isPeaceful = snap.isPeaceful !== false;

  useEffect(() => {
    gameAudio.setBgmMode(isPeaceful ? 'peace' : 'war');
  }, [isPeaceful]);

  useEffect(() => {
    const handleInteraction = () => {
      gameAudio.unlock();
    };
    window.addEventListener('pointerdown', handleInteraction, { once: true });
    window.addEventListener('keydown', handleInteraction, { once: true });
    return () => {
      window.removeEventListener('pointerdown', handleInteraction);
      window.removeEventListener('keydown', handleInteraction);
    };
  }, []);

  return null;
}

export const GameHUD: React.FC<GameHUDProps> = ({
  snap,
  engineRef,
  autosaveIntervalHours,
  onSetAutosaveIntervalHours,
  onSetSpeed,
  onTogglePause,
  onSelectBuild,
  onRotateBuild,
  onConfirmPlacement,
  onNudgePlacement,
  onAdjustJob,
  onTrainSoldier,
  onStartWeaponResearch,
  onUpgradeBuilding,
  onBoostTask,
  onChooseEraPolicy,
  onFocusNextAction,
  onDismissAchievementBanner,
  onRallyBarracks,
  onInviteImmigrant,
  onSetAttackFormation,
  onSetDefenseFormation,
  onSetAttackMarchStyle,
  onSetDefenseMarchStyle,
  onSetSoldierMoveCommandMode,
  onCommandCitizenHold,
  onClearCitizenManualOrder,
  onChargeBattle,
  onSetInvasionPlanning,
  onToggleInvasionTarget,
  onReorderInvasionTargets,
  onClearInvasionTargets,
  onSetInvasionDeployCount,
  onLaunchInvasion,
  onRetreatInvasion,
  onCreateSquad,
  onUpdateSquadOrder,
  onDisbandSquad,
  onDeclareWar,
  onProposePeace,
  onRespondPeace,
  onToggleTradePact,
  onExecuteSpotTrade,
  onSendDiplomaticGift,
  onProposeNonAggression,
  onProposeAlliance,
  onDemandTribute,
  onResolveWorldEvent,
  onFocusCapital,
  onFocusWorldPos,
  onToggleInspectionOverlay,
  onToggleMute,
  onSetRealSecondsPerGameHour,
  onResetCamera,
  onCloseCitizen,
  onCloseBuilding,
  onCloseRock,
  onCloseGround,
  onRelocateBuilding,
  onDemolishBuilding,
  onDemolishRoadAt,
  onSetOverlayPaused,
  onRuleProposePeace,
  onReturnTitle,
  onExportSave,
  onImportSave,
  onDismissOpeningGuide,
  showPerfOverlay = false,
  onSetShowPerfOverlay,
  swapQE = false,
  onSetSwapQE,
}) => {
  const [activeTab, setActiveTab] = useState<DockTab>(null);
  const [buildCategory, setBuildCategory] = useState<BuildingCategory>('civil');
  const [dragIdx, setDragIdx] = useState<number | null>(null);
  const [showNationDebug, setShowNationDebug] = useState(false);
  const [defeatLoadOpen, setDefeatLoadOpen] = useState(false);
  const [guideHidesBottom, setGuideHidesBottom] = useState(false);
  const [guidePausesTime, setGuidePausesTime] = useState(false);
  const [guideHighlight, setGuideHighlight] = useState<GuideUiHighlight | null>(null);
  const [topModalPaused, setTopModalPaused] = useState(false);
  const [cheatModalOpen, setCheatModalOpen] = useState(false);
  const [researchModalOpen, setResearchModalOpen] = useState(false);
  const [eraModalOpen, setEraModalOpen] = useState(false);
  const [policyDismissedEra, setPolicyDismissedEra] = useState<EraIndex | null>(null);
  const [perfCollapsed, setPerfCollapsed] = useState<boolean>(() => {
    try {
      return window.localStorage.getItem('fs_perf_collapsed') === '1';
    } catch {
      return false;
    }
  });
  const [perfPos, setPerfPos] = useState<{ x: number; y: number } | null>(() => {
    try {
      const raw = window.localStorage.getItem('fs_perf_pos');
      if (!raw) return null;
      const parsed = JSON.parse(raw) as { x?: unknown; y?: unknown };
      if (typeof parsed.x === 'number' && typeof parsed.y === 'number' && Number.isFinite(parsed.x) && Number.isFinite(parsed.y)) {
        return { x: parsed.x, y: parsed.y };
      }
    } catch {
      // ignore storage errors
    }
    return null;
  });
  const perfPanelRef = useRef<HTMLDivElement | null>(null);
  const perfDragRef = useRef<{ offsetX: number; offsetY: number; pointerId: number } | null>(null);

  const clampPerfPos = useCallback((x: number, y: number) => {
    const el = perfPanelRef.current;
    const w = el?.offsetWidth ?? 280;
    const h = el?.offsetHeight ?? 60;
    const maxX = Math.max(8, window.innerWidth - Math.min(w, window.innerWidth - 16) - 8);
    const maxY = Math.max(8, window.innerHeight - Math.min(h, window.innerHeight - 16) - 8);
    return {
      x: Math.round(Math.max(8, Math.min(maxX, x))),
      y: Math.round(Math.max(8, Math.min(maxY, y))),
    };
  }, []);

  const togglePerfCollapsed = useCallback(() => {
    setPerfCollapsed((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem('fs_perf_collapsed', next ? '1' : '0');
      } catch {
        // ignore storage errors
      }
      return next;
    });
  }, []);

  useEffect(() => {
    const onPointerMove = (e: PointerEvent) => {
      const drag = perfDragRef.current;
      if (!drag || e.pointerId !== drag.pointerId) return;
      const next = clampPerfPos(e.clientX - drag.offsetX, e.clientY - drag.offsetY);
      setPerfPos(next);
    };
    const onPointerUp = (e: PointerEvent) => {
      const drag = perfDragRef.current;
      if (!drag || e.pointerId !== drag.pointerId) return;
      perfDragRef.current = null;
      setPerfPos((curr) => {
        if (curr) {
          try {
            window.localStorage.setItem('fs_perf_pos', JSON.stringify(curr));
          } catch {
            // ignore storage errors
          }
        }
        return curr;
      });
    };
    const onResize = () => {
      setPerfPos((curr) => (curr ? clampPerfPos(curr.x, curr.y) : null));
    };
    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
    window.addEventListener('pointercancel', onPointerUp);
    window.addEventListener('resize', onResize);
    return () => {
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      window.removeEventListener('pointercancel', onPointerUp);
      window.removeEventListener('resize', onResize);
    };
  }, [clampPerfPos]);

  const handlePerfDragStart = (e: React.PointerEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement).closest('button')) return;
    e.stopPropagation();
    const el = perfPanelRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    perfDragRef.current = {
      offsetX: e.clientX - rect.left,
      offsetY: e.clientY - rect.top,
      pointerId: e.pointerId,
    };
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // ignore if capture unsupported
    }
  };

  const handlePerfHeaderKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement).closest('button')) return;
    const step = e.shiftKey ? 32 : 12;
    let dx = 0;
    let dy = 0;
    if (e.key === 'ArrowLeft') dx = -step;
    else if (e.key === 'ArrowRight') dx = step;
    else if (e.key === 'ArrowUp') dy = -step;
    else if (e.key === 'ArrowDown') dy = step;
    else return;
    e.preventDefault();
    e.stopPropagation();
    const el = perfPanelRef.current;
    const base = perfPos ?? (el ? { x: el.getBoundingClientRect().left, y: el.getBoundingClientRect().top } : { x: 16, y: 80 });
    const next = clampPerfPos(base.x + dx, base.y + dy);
    setPerfPos(next);
    try {
      window.localStorage.setItem('fs_perf_pos', JSON.stringify(next));
    } catch {
      // ignore storage errors
    }
  };

  const [activeTopPopover, setActiveTopPopover] = useState<{
    kind: ResourceKey | 'pop' | 'soldiers';
    left: number;
  } | null>(null);

  const overlayPaused = defeatLoadOpen || guidePausesTime || topModalPaused || cheatModalOpen;
  const lastOverlayPausedRef = useRef(false);
  useEffect(() => {
    if (lastOverlayPausedRef.current === overlayPaused) return;
    lastOverlayPausedRef.current = overlayPaused;
    onSetOverlayPaused(overlayPaused);
  }, [overlayPaused, onSetOverlayPaused]);
  useEffect(() => {
    return () => {
      if (lastOverlayPausedRef.current) {
        lastOverlayPausedRef.current = false;
        onSetOverlayPaused(false);
      }
    };
  }, [onSetOverlayPaused]);

  // 仕様書9：部隊編成・外交フォーム状態
  const [newSquadSize, setNewSquadSize] = useState(3);
  const [newSquadOrder, setNewSquadOrder] = useState<SquadOrderType>('advance');
  const [newSquadTarget, setNewSquadTarget] = useState<number>(1);
  const [newSquadFormation, setNewSquadFormation] = useState<FormationType>('line');
  const [newSquadRetreat, setNewSquadRetreat] = useState<number>(0.4);
  const [peaceTargetId, setPeaceTargetId] = useState<number | null>(null);
  const [peaceTruceDays, setPeaceTruceDays] = useState(5);
  const [peaceTributeRes, setPeaceTributeRes] = useState<ResourceKey | ''>('');
  const [peaceTributeAmt, setPeaceTributeAmt] = useState(0);

  // 建築アイコン 0.5秒長押し説明ポップアップ
  const [inspectedBuildType, setInspectedBuildType] = useState<BuildingType | null>(null);
  const longPressTimerRef = useRef<number | null>(null);
  const longPressTriggeredRef = useRef(false);

  const clearLongPress = () => {
    if (longPressTimerRef.current !== null) {
      window.clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = null;
    }
  };

  useEffect(() => {
    return () => clearLongPress();
  }, []);

  useEffect(() => {
    if (activeTab !== 'build') {
      clearLongPress();
      setInspectedBuildType(null);
    }
  }, [activeTab]);

  const pendingPolicyEra =
    snap.pendingPolicyChoiceEra !== undefined &&
    snap.pendingPolicyChoiceEra !== null &&
    snap.pendingPolicyChoiceEra >= 1
      ? snap.pendingPolicyChoiceEra
      : null;

  useEffect(() => {
    if (pendingPolicyEra === null) {
      setPolicyDismissedEra(null);
    } else if (policyDismissedEra !== null && policyDismissedEra !== pendingPolicyEra) {
      setPolicyDismissedEra(null);
    }
  }, [pendingPolicyEra, policyDismissedEra]);

  const policyModalOpen =
    pendingPolicyEra !== null &&
    policyDismissedEra !== pendingPolicyEra &&
    !snap.defeat &&
    !snap.victory &&
    !snap.showOpeningGuide;

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !snap.activeBuildType && !snap.invasion.planningMode) {
        if (snap.achievementBanner && onDismissAchievementBanner) {
          onDismissAchievementBanner();
          return;
        }
        if (activeTopPopover) {
          gameAudio.play('ui_cancel', 'GameHUD.tsx（Escape上部詳細閉じる）');
          setActiveTopPopover(null);
          return;
        }
        if (activeTab !== null) {
          gameAudio.play('ui_cancel', 'GameHUD.tsx（Escapeタブ閉じる）');
          setActiveTab(null);
        } else if (snap.selectedGround) {
          gameAudio.play('ui_cancel', 'GameHUD.tsx（Escape地面情報閉じる）');
          onCloseGround();
        }
      } else if (
        (e.key === 't' || e.key === 'T') &&
        document.activeElement?.tagName !== 'INPUT' &&
        !snap.showOpeningGuide &&
        !cheatModalOpen &&
        !researchModalOpen &&
        !policyModalOpen
      ) {
        e.preventDefault();
        gameAudio.play(eraModalOpen ? 'ui_cancel' : 'ui_confirm', 'GameHUD.tsx（Tキー時代年表）');
        setEraModalOpen((prev) => !prev);
      } else if (
        (e.key === 'n' || e.key === 'N') &&
        document.activeElement?.tagName !== 'INPUT' &&
        !snap.showOpeningGuide &&
        !cheatModalOpen &&
        !researchModalOpen &&
        !eraModalOpen &&
        !policyModalOpen
      ) {
        e.preventDefault();
        onFocusNextAction?.();
      } else if (
        (e.key === 'Delete' || e.key === 'Backspace') &&
        document.activeElement?.tagName !== 'INPUT' &&
        !snap.selectedBuilding &&
        snap.selectedGround &&
        snap.selectedGround.road &&
        snap.selectedGround.road !== 'none' &&
        (snap.selectedGround.roadNationId === 0 || snap.selectedGround.roadNationId === -1)
      ) {
        e.preventDefault();
        onDemolishRoadAt(snap.selectedGround.tx, snap.selectedGround.tz);
        onCloseGround();
      } else if (
        e.key === 'Enter' &&
        snap.activeBuildType &&
        document.activeElement?.tagName !== 'INPUT' &&
        document.activeElement?.tagName !== 'BUTTON' &&
        !snap.showOpeningGuide
      ) {
        const roadValid =
          (snap.activeBuildType === 'road' || snap.activeBuildType === 'bridge') &&
          Boolean(snap.roadBatch && snap.roadBatch.validCount > 0 && snap.roadBatch.canAfford);
        const buildingValid = Boolean(snap.lockedPlacement && snap.lockedPlacement.valid);
        if (roadValid || buildingValid) {
          e.preventDefault();
          onConfirmPlacement();
        }
      } else if (
        showPerfOverlay &&
        e.shiftKey &&
        e.code === 'KeyP' &&
        document.activeElement?.tagName !== 'INPUT'
      ) {
        e.preventDefault();
        engineRef.current?.resetPerfPeaks();
      } else if (
        showPerfOverlay &&
        e.shiftKey &&
        e.code === 'KeyO' &&
        document.activeElement?.tagName !== 'INPUT'
      ) {
        e.preventDefault();
        togglePerfCollapsed();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [
    activeTab,
    activeTopPopover,
    eraModalOpen,
    policyModalOpen,
    researchModalOpen,
    cheatModalOpen,
    snap.activeBuildType,
    snap.lockedPlacement,
    snap.roadBatch,
    snap.showOpeningGuide,
    snap.invasion.planningMode,
    snap.selectedBuilding,
    snap.selectedGround,
    snap.achievementBanner,
    onCloseGround,
    onDemolishRoadAt,
    onConfirmPlacement,
    onFocusNextAction,
    onDismissAchievementBanner,
    showPerfOverlay,
    togglePerfCollapsed,
  ]);

  const toggleTab = (tab: Exclude<DockTab, null>) => {
    setActiveTab((prev) => {
      const closing = prev === tab;
      gameAudio.play(closing ? 'ui_cancel' : 'ui_confirm', `GameHUD.tsx（タブ:${tab}）`);
      return closing ? null : tab;
    });
  };

  const handleBuildPointerDown = (bType: BuildingType) => {
    clearLongPress();
    longPressTriggeredRef.current = false;
    longPressTimerRef.current = window.setTimeout(() => {
      longPressTriggeredRef.current = true;
      setInspectedBuildType(bType);
    }, 500);
  };

  const handleBuildPointerUpOrLeave = () => {
    clearLongPress();
  };

  const handleBuildClick = (bType: BuildingType, locked: boolean) => {
    if (locked) return;
    if (longPressTriggeredRef.current) {
      // 長押し直後のクリックで一覧が閉じてしまわないようにする
      longPressTriggeredRef.current = false;
      return;
    }
    const next = snap.activeBuildType === bType ? null : bType;
    onSelectBuild(next);
    // 仕様書5：建物を選ぶと建築一覧は自動で閉じる
    if (next !== null) {
      setInspectedBuildType(null);
      setActiveTab(null);
    }
  };

  const activePlacement = snap.lockedPlacement ?? snap.hoverPlacement;
  const isRoadMode = snap.activeBuildType === 'road' || snap.activeBuildType === 'bridge';
  const activeBuildCfg = snap.activeBuildType ? GAME_CONFIG.buildings[snap.activeBuildType] : null;
  const canConfirmPlacement = isRoadMode
    ? Boolean(snap.roadBatch && snap.roadBatch.validCount > 0 && snap.roadBatch.canAfford)
    : Boolean(snap.lockedPlacement && snap.lockedPlacement.valid);

  const inspectedCfg = inspectedBuildType ? GAME_CONFIG.buildings[inspectedBuildType] : null;
  const eraTheme = getEraUiTheme(snap.era ?? 0);

  return (
    <div
      className="era-ui-shell pointer-events-none fixed inset-0 z-10 flex flex-col justify-between"
      style={getEraThemeStyleVars(snap.era ?? 0)}
      onPointerDown={() => gameAudio.unlock()}
      onKeyDown={() => gameAudio.unlock()}
    >
      <GameBgmPlayer snap={snap} />
      {/* === 上部バー（時代別荘厳フレーム・左上の時計盤と非重複） === */}
      <header
        className="ui-panel era-header pointer-events-auto flex w-full items-center justify-between gap-2 pl-[126px] pr-2 sm:pl-[152px] sm:pr-3 py-1.5 text-[#f3efe6]"
        data-ui-block="true"
        onPointerDown={(e) => e.stopPropagation()}
        onTouchStart={(e) => e.stopPropagation()}
        onWheel={(e) => e.stopPropagation()}
      >
        <div className="no-scrollbar flex min-w-0 flex-1 items-center gap-2 sm:gap-3 overflow-x-auto">
          <div data-guide-id="guide-date" className="flex shrink-0 flex-col leading-tight">
            <span className="whitespace-nowrap text-xs font-bold tracking-wide text-[#f7f1e3] tabular-nums">
              {snap.year}年 {snap.month}月 {snap.day}日
            </span>
            <div className="flex items-center gap-1.5">
              <span className="text-[11px] font-medium text-[#d4af6a]">{snap.season}</span>
              {snap.seasonEffectLabel && (
                <span
                  className="hidden sm:inline-block border border-[#6e5c3b]/70 bg-[#2b2316]/90 px-1 py-0 text-[9px] font-bold leading-tight text-[#f5d78e]"
                  title="季節の戦略効果"
                >
                  {snap.seasonEffectLabel}
                </span>
              )}
              {snap.cheatActive && (
                <span className="border border-emerald-400/70 bg-emerald-950/90 px-1 py-0 text-[9px] font-bold leading-tight text-emerald-200">
                  チート使用中
                </span>
              )}
            </div>
          </div>

          {/* 時代年表ボタン（クリック／Tキーで開放・時代別意匠） */}
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              gameAudio.play('ui_confirm', 'GameHUD.tsx（時代年表開く）');
              setEraModalOpen(true);
            }}
            title={`文明の歩みと時代進化年表を開く（Tキー）— 様式：${eraTheme.title}`}
            style={{
              backgroundColor: eraTheme.badgeBg,
              borderColor: eraTheme.border,
            }}
            className="flex min-h-[40px] shrink-0 cursor-pointer items-center gap-1.5 border px-2.5 py-1 text-left transition-all hover:brightness-115"
          >
            <EraCrownIcon className="h-4 w-4 shrink-0" />
            <div className="flex flex-col leading-none">
              <span
                className="font-display whitespace-nowrap text-[11px] font-black tracking-wide"
                style={{ color: eraTheme.gold }}
              >
                {snap.eraNumeral ?? 'Ⅰ'} {snap.eraName ?? '原始時代'}
              </span>
              <span className="mt-0.5 text-[9px] text-[#e6d5a7]/80">年表 [T]</span>
            </div>
          </button>

          {pendingPolicyEra !== null && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                gameAudio.play('ui_confirm', 'GameHUD.tsx（文明方針再表示）');
                setPolicyDismissedEra(null);
              }}
              className="flex min-h-[40px] shrink-0 cursor-pointer items-center gap-1 border-2 border-[#fde047] bg-[#4a2b10] px-2 text-[11px] font-black text-[#fef08a] hover:bg-[#613915]"
            >
              <EraCrownIcon className="h-4 w-4 shrink-0" />
              <span className="whitespace-nowrap">方針選択</span>
            </button>
          )}

          <div className="h-7 w-px shrink-0 bg-[#3a342b]" />

          <div className="flex shrink-0 items-center gap-2.5">
            {RESOURCE_META.map(({ key, label, Icon }) => {
              const cur = snap.resources[key];
              const max = snap.storage[key];
              const prospect = Math.round(snap.breakdown[key].netPerDay);
              const isOpen = activeTopPopover?.kind === key;
              return (
                <button
                  key={key}
                  type="button"
                  data-guide-id={`guide-res-${key}`}
                  onClick={(e) => {
                    e.stopPropagation();
                    const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
                    gameAudio.play(
                      isOpen ? 'ui_cancel' : 'ui_confirm',
                      `GameHUD.tsx(資源収支:${key})`
                    );
                    setActiveTopPopover((prev) =>
                      prev?.kind === key ? null : { kind: key, left: rect.left }
                    );
                  }}
                  className={`flex shrink-0 cursor-pointer items-center gap-1.5 border px-1.5 py-0.5 text-left transition-colors ${
                    isOpen
                      ? 'border-[#d4af6a] bg-[#2f291f]'
                      : 'border-transparent hover:border-[#4f4638] hover:bg-[#26231d]'
                  }`}
                  title={`${label}（タップで見込みの内訳と3日分の実績を表示）`}
                >
                  <Icon className="h-5 w-5 shrink-0" />
                  <div className="flex flex-col leading-none">
                    <span className="whitespace-nowrap text-xs font-bold text-[#f7f1e3] tabular-nums">
                      {cur}/{max}
                    </span>
                    <span
                      className={`mt-0.5 whitespace-nowrap text-[10px] font-bold tabular-nums ${
                        prospect > 0
                          ? 'text-[#7fd17c]'
                          : prospect < 0
                            ? 'text-[#f07c70]'
                            : 'text-[#9e9585]'
                      }`}
                    >
                      {formatNet(prospect)}
                    </span>
                  </div>
                </button>
              );
            })}
          </div>

          <div className="h-7 w-px shrink-0 bg-[#3a342b]" />

          <button
            type="button"
            data-guide-id="guide-pop"
            onClick={(e) => {
              e.stopPropagation();
              const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
              const isOpen = activeTopPopover?.kind === 'pop';
              gameAudio.play(isOpen ? 'ui_cancel' : 'ui_confirm', 'GameHUD.tsx(人口内訳)');
              setActiveTopPopover((prev) =>
                prev?.kind === 'pop' ? null : { kind: 'pop', left: rect.left }
              );
            }}
            className={`flex shrink-0 cursor-pointer items-center gap-1.5 border px-1.5 py-1 transition-colors ${
              activeTopPopover?.kind === 'pop'
                ? 'border-[#d4af6a] bg-[#2f291f]'
                : 'border-transparent hover:border-[#4f4638] hover:bg-[#26231d]'
            }`}
            title="人口 / 居住可能人口（タップで職業内訳・増やし方を表示）"
          >
            <PopulationIcon className="h-5 w-5 shrink-0" />
            <span className="whitespace-nowrap text-xs font-bold text-[#f7f1e3] tabular-nums">
              {snap.population}/{snap.housingCap}
            </span>
          </button>

          <button
            type="button"
            data-guide-id="guide-soldiers"
            onClick={(e) => {
              e.stopPropagation();
              const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
              const isOpen = activeTopPopover?.kind === 'soldiers';
              gameAudio.play(isOpen ? 'ui_cancel' : 'ui_confirm', 'GameHUD.tsx(兵種内訳)');
              setActiveTopPopover((prev) =>
                prev?.kind === 'soldiers' ? null : { kind: 'soldiers', left: rect.left }
              );
            }}
            className={`flex shrink-0 cursor-pointer items-center gap-1.5 border px-1.5 py-1 transition-colors ${
              activeTopPopover?.kind === 'soldiers'
                ? 'border-[#d4af6a] bg-[#2f291f]'
                : 'border-transparent hover:border-[#4f4638] hover:bg-[#26231d]'
            }`}
            title="兵力（兵士＋雑兵） / 最大兵力（タップで兵種内訳を表示）"
          >
            <SoldierIcon className="h-5 w-5 shrink-0" />
            <span className="whitespace-nowrap text-xs font-bold text-[#f7f1e3] tabular-nums">
              {snap.soldiers + snap.recruitCount}/{snap.maxSoldiers}
            </span>
          </button>

          {/* 次の一手ボタン [N] */}
          {snap.nextActionHint && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onFocusNextAction?.();
              }}
              title="次に取り組むべき場所へ視点を移動（Nキー）"
              className="hidden min-h-[40px] max-w-[190px] shrink-0 cursor-pointer items-center gap-1.5 border border-[#5a4e3d] bg-[#262119] px-2 py-1 text-[10px] font-bold text-[#f5cb5c] transition-colors hover:border-[#d4af6a] hover:bg-[#332b1f] xl:flex"
            >
              <NextActionCompassIcon className="h-4 w-4 shrink-0" />
              <span className="truncate">{snap.nextActionHint} [N]</span>
            </button>
          )}

          {(() => {
            const activeWarsCount = snap.wars.filter(
              (w) => w.nationA === 0 || w.nationB === 0
            ).length;
            return (
              <>
                {activeWarsCount > 0 && (
                  <div className="flex shrink-0 items-center gap-1 border border-[#9e3a32] bg-[#3a1916] px-2 py-0.5 text-[10px] font-bold text-[#fca5a5] tabular-nums">
                    <Swords className="h-3 w-3 shrink-0" />
                    <span className="whitespace-nowrap">開戦中 {activeWarsCount}</span>
                  </div>
                )}
                {snap.warUpdateInFlight && (
                  <div className="shrink-0 border border-[#a37d35] bg-[#362a16] px-2 py-0.5 text-[10px] font-bold text-[#f7cc6f]">
                    <span className="whitespace-nowrap">戦況更新中…</span>
                  </div>
                )}
              </>
            );
          })()}
        </div>

        {/* 仕様書16：速度切替（止〜10×）は時計から分離して上部バーに戻す */}
        <div
          className="flex shrink-0 items-center gap-0.5 rounded border border-[#594f40]/70 bg-[#14120f]/90 p-0.5"
          role="group"
          aria-label="ゲーム速度"
        >
          {GAME_CONFIG.time.speeds.map((spd, idx) => {
            const active = idx === snap.speedIndex;
            return (
              <button
                key={spd}
                type="button"
                aria-pressed={active}
                onClick={(e) => {
                  e.stopPropagation();
                  gameAudio.play('ui_confirm', `GameHUD.tsx(速度:${spd})`);
                  onSetSpeed(idx);
                }}
                className={`min-w-[24px] sm:min-w-[26px] cursor-pointer rounded px-1 py-0.5 text-[10px] font-bold tabular-nums transition-colors focus:outline-none focus-visible:ring-1 focus-visible:ring-[#f0c766] ${
                  active
                    ? idx === 0
                      ? 'bg-[#b83324] text-[#fffaf0]'
                      : 'bg-[#C9A227] text-[#1F1A17]'
                    : 'text-[#dfd3bc] hover:bg-white/10'
                }`}
              >
                {spd === 0 ? '止' : `${spd}×`}
              </button>
            );
          })}
        </div>

        <TopUtilityControls
          seed={snap.seed}
          muted={snap.muted}
          realSecondsPerGameHour={snap.realSecondsPerGameHour}
          isPlaying
          hasCapital={snap.hasCapital}
          inspectionOverlayVisible={snap.inspectionOverlayVisible}
          onToggleInspectionOverlay={onToggleInspectionOverlay}
          onToggleMute={onToggleMute}
          onSetRealSecondsPerGameHour={onSetRealSecondsPerGameHour}
          onResetCamera={onResetCamera}
          onFocusCapital={onFocusCapital}
          onReturnTitle={onReturnTitle}
          onExportSave={onExportSave}
          onImportSave={onImportSave}
          aiCallHistory={snap.aiCallHistory}
          enemyActionLogs={snap.enemyActionLogs}
          lastAiCallStatus={snap.lastAiCallStatus}
          aiCallInFlight={snap.aiCallInFlight}
          nationColorMap={Object.fromEntries(snap.nationReports.map((nr) => [nr.id, nr.borderColor]))}
          onOverlayOpenChange={setTopModalPaused}
          showPerfOverlay={showPerfOverlay}
          onSetShowPerfOverlay={onSetShowPerfOverlay}
          autosaveIntervalHours={autosaveIntervalHours}
          onSetAutosaveIntervalHours={onSetAutosaveIntervalHours}
          cheatActive={snap.cheatActive}
          onOpenCheatModal={() => setCheatModalOpen(true)}
          onDisableCheat={() => engineRef.current?.setCheatActive(false)}
          onResetAllCheats={() => engineRef.current?.resetAllCheats()}
          swapQE={swapQE}
          onSetSwapQE={onSetSwapQE}
        />
      </header>

      {/* === 画面左上：時代進化型 6時代時計盤 & 回転方位盤 === */}
      <div
        data-guide-id="guide-clock"
        className="fixed left-2 top-1.5 z-30"
      >
        <MuromachiClock
          hour={snap.hour}
          minute={snap.minute}
          isPaused={snap.isPaused}
          azimuth={snap.cameraAzimuth ?? 0}
          nationEra={snap.era ?? 0}
          onTogglePause={onTogglePause}
        />
      </div>

      {/* === 自動保存中バッジ（操作を遮らない） === */}
      {snap.autosaving && (
        <div className="pointer-events-none fixed right-3 top-14 z-30 rounded border border-emerald-400/50 bg-[#14201b]/90 px-2.5 py-1 text-[11px] font-bold text-emerald-200 shadow-md">
          自動保存中…
        </div>
      )}

      {/* === チート配置／削除ツール実行中バナー === */}
      {snap.cheatActive && snap.cheatTool !== 'none' && (
        <div className="pointer-events-auto fixed left-[calc(50%+58px)] sm:left-1/2 top-14 z-30 flex max-w-[calc(100vw-134px)] -translate-x-1/2 items-center gap-2 rounded-lg border border-emerald-400/70 bg-emerald-950/95 px-3 py-1.5 text-xs font-bold text-emerald-100 shadow-lg">
          <span>
            {snap.cheatTool === 'spawn_citizen'
              ? '市民配置ツール（地面をタップ）'
              : snap.cheatTool === 'spawn_soldier'
                ? '兵士配置ツール（地面をタップ）'
                : '削除ツール（対象をタップ）'}
          </span>
          <button
            type="button"
            onClick={() => engineRef.current?.setCheatTool('none')}
            className="rounded bg-emerald-700 px-2 py-0.5 text-[10px] hover:bg-emerald-600"
          >
            終了
          </button>
        </div>
      )}

      {/* パフォーマンス指標オーバーレイ（ドラッグ移動・折りたたみ対応、タッチ＋キーボード） */}
      {showPerfOverlay && snap.perf && (
        <div
          ref={perfPanelRef}
          style={perfPos ? { left: `${perfPos.x}px`, top: `${perfPos.y}px`, right: 'auto', bottom: 'auto' } : undefined}
          className={`ui-panel pointer-events-auto fixed ${
            perfPos ? '' : 'right-2 bottom-[68px] md:right-3 md:bottom-3'
          } z-40 ${perfCollapsed ? 'w-auto min-w-[164px]' : 'w-[268px] sm:w-[308px]'} max-h-[75vh] overflow-y-auto rounded border border-[#594f40]/85 bg-[#1c1a17]/95 px-2.5 py-2 text-[10px] sm:text-[11px] font-mono text-[#f3efe6] shadow-[0_8px_24px_rgba(0,0,0,0.65)]`}
          data-ui-block="true"
          onPointerDown={(e) => e.stopPropagation()}
          onTouchStart={(e) => e.stopPropagation()}
          onWheel={(e) => e.stopPropagation()}
        >
          <div
            role="button"
            tabIndex={0}
            aria-label="負荷表示をドラッグまたは矢印キーで移動"
            onPointerDown={handlePerfDragStart}
            onKeyDown={handlePerfHeaderKeyDown}
            className={`flex cursor-grab select-none touch-none items-center justify-between gap-2 active:cursor-grabbing focus:outline-none focus-visible:ring-1 focus-visible:ring-[#f0c766] ${
              perfCollapsed ? '' : 'mb-1 border-b border-[#3b352c] pb-1'
            }`}
            title="ドラッグ（タッチ可）または矢印キーで移動 / Shift+O で開閉"
          >
            <span className="text-[10px] font-bold tracking-wider text-[#d4af6a]">
              {perfCollapsed ? `負荷 FPS:${snap.perf.fps} (${snap.perf.computeMs ?? 0}ms)` : '⋮⋮ 負荷計測・原因調査'}
            </span>
            <div className="flex items-center gap-1">
              {!perfCollapsed && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    engineRef.current?.resetPerfPeaks();
                  }}
                  className="cursor-pointer rounded border border-[#594f40] bg-[#2a251d] px-1.5 py-0.5 text-[9px] text-[#e5dccb] hover:bg-[#3a3226]"
                  title="最大値をリセット (Shift+P)"
                >
                  最大リセット
                </button>
              )}
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  togglePerfCollapsed();
                }}
                aria-expanded={!perfCollapsed}
                aria-label={perfCollapsed ? '負荷表示を開く (Shift+O)' : '負荷表示を折りたたむ (Shift+O)'}
                title={perfCollapsed ? '開く (Shift+O)' : '閉じる (Shift+O)'}
                className="cursor-pointer rounded border border-[#594f40] bg-[#2a251d] px-1.5 py-0.5 text-[9px] font-bold text-[#e5dccb] hover:bg-[#3a3226]"
              >
                {perfCollapsed ? '開く' : '畳む'}
              </button>
            </div>
          </div>
          {!perfCollapsed && (
            <>
              <div className="grid grid-cols-2 gap-x-2.5 gap-y-0.5 tabular-nums">
                <div>FPS: <span className="font-bold text-[#eab308]">{snap.perf.fps}</span></div>
                <div>速度: <span className="font-bold text-[#eab308]">×{snap.perf.speedMultiplier ?? 0}</span></div>
                <div>描画回数: <span className="font-bold text-[#eab308]">{snap.perf.drawCalls}</span></div>
                <div>三角形数: <span className="font-bold text-[#eab308]">{(snap.perf.triangles ?? 0).toLocaleString()}</span></div>
                <div>総人数: <span className="font-bold text-[#eab308]">{snap.perf.citizenCount}名</span></div>
                <div>兵士数: <span className="font-bold text-[#eab308]">{snap.perf.soldierCount ?? 0}名</span></div>
                <div>計算: <span className="font-bold text-[#eab308]">{snap.perf.computeMs ?? 0}ms</span> <span className="text-[9px] text-[#a89f8e]">(最大{snap.perf.maxComputeMs ?? 0})</span></div>
                <div>描画: <span className="font-bold text-[#eab308]">{snap.perf.renderMs}ms</span></div>
                <div>UI更新: <span className="font-bold text-[#eab308]">{snap.perf.uiUpdateMs ?? 0}ms</span></div>
                <div>探索回数: <span className="font-bold text-[#eab308]">{snap.perf.pathfindingCount ?? 0}</span></div>
                <div className="col-span-2">
                  反復: <span className="font-bold text-[#eab308]">{snap.perf.substepsLastFrame ?? 0}回/コマ</span>
                  <span className="text-[9px] text-[#a89f8e]"> ({snap.perf.substepsPerSec ?? 0}回/秒・最大{snap.perf.maxSubstepsPerFrame ?? 0}回)</span>
                </div>
                <div className="col-span-2">
                  解像度: <span className="font-bold text-[#eab308]">{snap.perf.renderWidth ?? 0}×{snap.perf.renderHeight ?? 0}</span>
                  {' '} / PR <span className="font-bold text-[#eab308]">{snap.perf.pixelRatio ?? 1}</span>
                  <span className="text-[#a89f8e]"> (端末{snap.perf.devicePixelRatio ?? 1})</span>
                </div>
              </div>
              {snap.perf.breakdown && snap.perf.breakdown.length > 0 && (
                <div className="mt-1.5 border-t border-[#3b352c] pt-1">
                  <div className="mb-0.5 grid grid-cols-[1fr_44px_46px_46px] gap-1 text-[9px] text-[#a89f8e] tabular-nums">
                    <div>処理内訳</div>
                    <div className="text-right">現在ms</div>
                    <div className="text-right">回/秒</div>
                    <div className="text-right">最大ms</div>
                  </div>
                  <div className="space-y-0.5 tabular-nums">
                    {snap.perf.breakdown.map((row) => (
                      <div
                        key={row.key}
                        className={`grid grid-cols-[1fr_44px_46px_46px] gap-1 text-[9px] ${
                          row.ms >= 10 || row.maxMs >= 25
                            ? 'text-red-300'
                            : row.ms >= 2 || row.maxMs >= 8
                              ? 'text-amber-200'
                              : 'text-[#dfd7c8]'
                        }`}
                      >
                        <div className="truncate">{row.label}</div>
                        <div className="text-right font-bold">{row.ms.toFixed(2)}</div>
                        <div className="text-right text-[#b8afa0]">{row.callsPerSec.toFixed(0)}</div>
                        <div className="text-right">{row.maxMs.toFixed(2)}</div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
              {snap.perf.debugToggles && (
                <div className="mt-1.5 border-t border-[#3b352c] pt-1.5">
                  <div className="mb-1 text-[9px] text-[#a89f8e]">個別切替（調査用）</div>
                  <div className="grid grid-cols-2 gap-1">
                    {(
                      [
                        { key: 'shadows', label: '影' },
                        { key: 'lowRes', label: '低解像度(PR1)' },
                        { key: 'waterFx', label: '水演出' },
                        { key: 'terrain', label: '地形表示' },
                      ] as const
                    ).map((item) => {
                      const isOn = snap.perf!.debugToggles![item.key];
                      return (
                        <button
                          key={item.key}
                          type="button"
                          aria-pressed={isOn}
                          onClick={(e) => {
                            e.stopPropagation();
                            engineRef.current?.setRenderDebugOption(item.key, !isOn);
                          }}
                          className={`cursor-pointer rounded border px-1.5 py-0.5 text-[9px] font-bold transition-colors ${
                            isOn
                              ? 'border-[#C9A227]/80 bg-[#3a3019] text-[#EFE6CF]'
                              : 'border-[#4a4134] bg-[#24211c] text-[#9c9384] hover:text-[#dfd7c8]'
                          }`}
                        >
                          {item.label}: {isOn ? 'ON' : 'OFF'}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      )}

      {/* === 上部UI拡張ポップオーバー（資源収支／人口職業内訳／兵士兵種内訳） === */}
      {activeTopPopover && (() => {
        const isSmallViewport = typeof window !== 'undefined' && window.innerWidth < 430;
        const clockRightGuard = typeof window !== 'undefined' && window.innerWidth >= 640 ? 150 : 124;
        const maxLeft = typeof window !== 'undefined' ? window.innerWidth - 286 : 400;
        const popoverLeft = isSmallViewport
          ? Math.max(8, Math.min(maxLeft, activeTopPopover.left))
          : Math.max(clockRightGuard, Math.min(maxLeft, activeTopPopover.left));
        return (
        <div
          className="ui-panel pointer-events-auto fixed z-30 w-[min(278px,92vw)] border border-[#d4af6a] bg-[#1c1a17]/98 p-3 text-xs text-[#f3efe6] shadow-[0_12px_32px_rgba(0,0,0,0.72)]"
          style={{
            top: isSmallViewport ? 124 : 56,
            left: popoverLeft,
          }}
        >
          {(() => {
            if (activeTopPopover.kind === 'pop') {
              return (
                <>
                  <div className="flex items-center justify-between border-b border-[#342f26] pb-1.5">
                    <div className="flex items-center gap-1.5 font-bold text-[#f5cb5c]">
                      <PopulationIcon className="h-4 w-4" />
                      <span>人口・職業内訳（{snap.population}/{snap.housingCap}）</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => setActiveTopPopover(null)}
                      aria-label="閉じる"
                      className="flex h-6 w-6 cursor-pointer items-center justify-center text-[#bdb3a1] hover:text-white"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>
                  <div className="mt-2 grid grid-cols-2 gap-x-3 gap-y-1 text-[11px] tabular-nums">
                    <div className="flex justify-between">
                      <span className="text-[#b4aa98]">無職</span>
                      <span className="font-bold text-[#f7f1e3]">{snap.unemployedCount}人</span>
                    </div>
                    {GAME_CONFIG.assignableJobOrder
                      .filter((jk) => jk !== 'soldier')
                      .map((jk) => (
                        <div key={jk} className="flex justify-between">
                          <span className="text-[#b4aa98]">{GAME_CONFIG.citizens.jobs[jk].label}</span>
                          <span className="font-bold text-[#f7f1e3]">{snap.jobCounts[jk]}人</span>
                        </div>
                      ))}
                    <div className="flex justify-between">
                      <span className="text-[#b4aa98]">兵士（訓練済）</span>
                      <span className="font-bold text-[#f5cb5c]">{snap.soldiers}人</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-[#b4aa98]">雑兵（訓練前）</span>
                      <span className="font-bold text-[#d8d0c0]">{snap.recruitCount}人</span>
                    </div>
                  </div>
                  <div className="mt-2 border-t border-[#342f26] pt-2 text-[10px] leading-relaxed text-[#cfc7b8]">
                    <span className="font-bold text-[#d4af6a]">人口の増やし方：</span>
                    「宮廷」をクリックして「移住者を招く」を実行すると増えます。上限を増やすには「民家」（1棟で+3人）を建ててください。
                  </div>
                </>
              );
            }

            if (activeTopPopover.kind === 'soldiers') {
              return (
                <>
                  <div className="flex items-center justify-between border-b border-[#342f26] pb-1.5">
                    <div className="flex items-center gap-1.5 font-bold text-[#f5cb5c]">
                      <SoldierIcon className="h-4 w-4" />
                      <span>兵士・武器内訳（{snap.soldiers + snap.recruitCount}/{snap.maxSoldiers}）</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => setActiveTopPopover(null)}
                      aria-label="閉じる"
                      className="flex h-6 w-6 cursor-pointer items-center justify-center text-[#bdb3a1] hover:text-white"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>
                  <div className="mt-2 flex flex-col gap-1.5 text-[11px] tabular-nums">
                    <div className="flex items-center justify-between border border-[#332e25] bg-[#24211c] px-2.5 py-1">
                      <span className="text-[#e5dcc9]">剣兵（刀）</span>
                      <span className="font-bold text-[#f7f1e3]">{snap.soldierWeaponCounts.sword} 人</span>
                    </div>
                    <div className="flex items-center justify-between border border-[#332e25] bg-[#24211c] px-2.5 py-1">
                      <span className="text-[#e5dcc9]">槍兵</span>
                      <span className="font-bold text-[#f7f1e3]">{snap.soldierWeaponCounts.spear} 人</span>
                    </div>
                    <div className="flex items-center justify-between border border-[#332e25] bg-[#24211c] px-2.5 py-1">
                      <span className="text-[#e5dcc9]">弓兵</span>
                      <span className="font-bold text-[#f7f1e3]">{snap.soldierWeaponCounts.bow} 人</span>
                    </div>
                    <div className="flex items-center justify-between border border-[#332e25] bg-[#24211c] px-2.5 py-1">
                      <span className="text-[#a89f8e]">雑兵（未訓練）</span>
                      <span className="font-bold text-[#d8d0c0]">{snap.recruitCount} 人</span>
                    </div>
                  </div>
                </>
              );
            }

            const meta = RESOURCE_META.find((r) => r.key === activeTopPopover.kind)!;
            const bd = snap.breakdown[meta.key];
            const ResIcon = meta.Icon;
            const recentActuals = snap.dailyResourceNetHistory.slice(-3).reverse();
            const renderSigned = (val: number) => (
              <span
                className={`font-bold tabular-nums ${
                  val > 0 ? 'text-[#7fd17c]' : val < 0 ? 'text-[#f07c70]' : 'text-[#e5dcc9]'
                }`}
              >
                {formatNet(Math.round(val))}
              </span>
            );

            return (
              <>
                <div className="flex items-center justify-between border-b border-[#342f26] pb-1.5">
                  <div className="flex items-center gap-1.5 font-bold text-[#f5cb5c]">
                    <ResIcon className="h-4 w-4" />
                    <span>{meta.label}の見込みと実績</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setActiveTopPopover(null)}
                    aria-label="閉じる"
                    className="flex h-6 w-6 cursor-pointer items-center justify-center text-[#bdb3a1] hover:text-white"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>

                {bd.summary && (
                  <p className="mt-2 text-[10px] leading-relaxed text-[#cfc7b8]">
                    {bd.summary}
                  </p>
                )}

                <div className="mt-2 flex items-center justify-between border border-[#4a402f] bg-[#29241b] px-2.5 py-1 text-[11px]">
                  <span className="font-bold text-[#e5dcc9]">1日あたりの見込み</span>
                  <span>{renderSigned(bd.netPerDay)} / 日</span>
                </div>

                {bd.sources.length > 0 && (
                  <div className="mt-2 max-h-36 space-y-1 overflow-y-auto pr-0.5 text-[10px]">
                    {bd.sources.map((src, idx) => (
                      <div key={idx} className="border border-[#332e25] bg-[#221f1a] px-2 py-1">
                        <div className="flex items-center justify-between gap-2">
                          <span className="truncate text-[#e5dcc9]">{src.label}</span>
                          {renderSigned(src.amountPerDay)}
                        </div>
                        {src.detail && (
                          <div className="mt-0.5 text-[9px] text-[#a09686]">{src.detail}</div>
                        )}
                      </div>
                    ))}
                  </div>
                )}

                <div className="mt-2.5 border-t border-[#342f26] pt-2">
                  <div className="mb-1 text-[10px] font-bold text-[#d4af6a]">実績（直近3日）</div>
                  {recentActuals.length === 0 ? (
                    <div className="text-[10px] text-[#8e8677]">まだ実績がありません</div>
                  ) : (
                    <div className="space-y-1 text-[11px]">
                      {recentActuals.map((entry, idx) => {
                        const dateLabel =
                          entry.month && entry.day
                            ? `${entry.month}月${entry.day}日`
                            : `${idx + 1}日前`;
                        return (
                          <div
                            key={idx}
                            className="flex items-center justify-between border border-[#332e25] bg-[#24211c] px-2.5 py-1"
                          >
                            <span className="text-[#c9bfae] tabular-nums">{dateLabel}</span>
                            {renderSigned(entry[meta.key])}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              </>
            );
          })()}
        </div>
        );
      })()}

      {/* === 製作者チートモーダル === */}
      {snap.cheatActive && engineRef.current && (
        <CheatModal
          open={cheatModalOpen}
          snap={snap}
          showPerfOverlay={showPerfOverlay}
          getCheatState={() => engineRef.current!.getCheatState()}
          onUpdateValue={(k, v, s) => engineRef.current?.updateCheatValue(k, v, s)}
          onResetValue={(k, s) => engineRef.current?.resetCheatValue(k, s)}
          onResetAll={() => engineRef.current?.resetAllCheats()}
          onUpdateFlag={(k, v) => engineRef.current?.updateCheatFlag(k, v)}
          onSetTool={(t) => engineRef.current?.setCheatTool(t)}
          onSetSpawnConfig={(nid, w) => engineRef.current?.setCheatSpawnConfig(nid, w)}
          onSetResource={(k, a, s) => engineRef.current?.cheatSetResource(k, a, s)}
          onDeclareWar={(a, b) => engineRef.current?.cheatDeclareWar(a, b)}
          onMakePeace={(a, b) => engineRef.current?.cheatMakePeace(a, b)}
          onStepTime={(h) => engineRef.current?.stepGameTime(h)}
          onTogglePerf={(show) => onSetShowPerfOverlay?.(show)}
          onExportJson={() => engineRef.current?.exportCheatJson() ?? ''}
          onImportJson={(raw) => engineRef.current?.importCheatJson(raw) ?? false}
          onDisableCheatUi={() => engineRef.current?.setCheatActive(false)}
          onClose={() => setCheatModalOpen(false)}
        />
      )}

      {/* === 右側パネル（人物ステータス または 中央建物コマンド画面） === */}
      {snap.selectedCitizen && (
        <CitizenStatusPanel
          citizen={snap.selectedCitizen}
          soldierMoveCommandMode={snap.soldierMoveCommandMode}
          onToggleSoldierMoveMode={onSetSoldierMoveCommandMode}
          onHoldSoldier={onCommandCitizenHold}
          onResetSoldierOrder={onClearCitizenManualOrder}
          onClose={onCloseCitizen}
        />
      )}
      {!snap.selectedCitizen && snap.selectedBuilding && (
        <BuildingInfoPanel
          building={snap.selectedBuilding}
          population={snap.population}
          housingCap={snap.housingCap}
          soldiers={snap.soldiers}
          recruitCount={snap.recruitCount}
          maxSoldiers={snap.maxSoldiers}
          food={snap.resources.food}
          resources={snap.resources}
          trainingQueue={snap.trainingQueue}
          weaponResearch={snap.weaponResearch}
          immigrantQueue={snap.immigrantQueue}
          isModalObscured={researchModalOpen || eraModalOpen || policyModalOpen}
          onTrainSoldier={onTrainSoldier}
          onOpenResearchModal={() => setResearchModalOpen(true)}
          onOpenEraRoadmap={() => setEraModalOpen(true)}
          onRallyBarracks={onRallyBarracks}
          onInviteImmigrant={onInviteImmigrant}
          onUpgradeBuilding={onUpgradeBuilding}
          onBoostTask={onBoostTask}
          onRelocate={onRelocateBuilding}
          onDemolish={onDemolishBuilding}
          onClose={onCloseBuilding}
        />
      )}
      {!snap.selectedCitizen && !snap.selectedBuilding && snap.selectedRock && (
        <RockInfoPanel rock={snap.selectedRock} onClose={onCloseRock} />
      )}
      {!snap.selectedCitizen && !snap.selectedBuilding && !snap.selectedRock && snap.selectedGround && (
        <GroundInfoPanel
          ground={snap.selectedGround}
          onDemolishRoad={onDemolishRoadAt}
          onClose={onCloseGround}
        />
      )}

      {/* === 上部中央通知（調査凡例・決戦バナー・侵略警告・建設バー・侵略選択バー・トースト） === */}
      <div className="pointer-events-none mt-2 flex flex-col items-center gap-2 pl-[122px] pr-3 sm:pl-[148px] md:px-4">
        {snap.inspectionOverlayVisible && (
          <div className="ui-panel pointer-events-auto flex flex-col items-center gap-1.5 border border-[#22d3ee]/70 bg-[#141a1e]/94 px-3 py-2 text-[11px] font-bold text-[#e6f6f9] shadow-md">
            <div className="text-[10px] tracking-wider text-[#67e8f9]">【調査モード：伐採所・木こり経路判定】</div>
            <div className="flex flex-wrap items-center justify-center gap-3">
              <span className="flex items-center gap-1.5">
                <span className="inline-block h-2.5 w-2.5 bg-[#ef4444]" />
                <span>立ち入り不可（水・沼・建物）</span>
              </span>
              <span className="flex items-center gap-1.5">
                <span className="inline-block h-2.5 w-2.5 bg-[#f59e0b]" />
                <span>孤立マス（到達不可）</span>
              </span>
              <span className="flex items-center gap-1.5">
                <span className="inline-block h-2.5 w-2.5 bg-[#10b981]/70" />
                <span>通行可能マス</span>
              </span>
              <span className="flex items-center gap-1.5">
                <span className="inline-block h-2.5 w-2.5 bg-[#38bdf8]" />
                <span>到達可能な木</span>
              </span>
              <span className="flex items-center gap-1.5">
                <span className="inline-block h-2.5 w-2.5 bg-[#f97316]" />
                <span>到達不可の木（川で孤立）</span>
              </span>
            </div>
            <div className="flex flex-wrap items-center justify-center gap-3 border-t border-[#26353d] pt-1 text-[10px] text-[#bce3eb]">
              <span className="flex items-center gap-1.5">
                <span className="inline-block h-2.5 w-2.5 bg-[#ec4899]" />
                <span>出入口</span>
              </span>
              <span className="flex items-center gap-1.5">
                <span className="inline-block h-2.5 w-2.5 bg-[#3b82f6]" />
                <span>職員位置</span>
              </span>
              <span className="flex items-center gap-1.5">
                <span className="inline-block h-0.5 w-3 bg-[#facc15]" />
                <span>移動経路</span>
              </span>
            </div>
          </div>
        )}
        {snap.battle && snap.battle.active && !snap.defeat && !snap.victory && (
          <div className="ui-panel pointer-events-auto flex flex-wrap items-center justify-center gap-2.5 border-2 border-[#eab308] bg-[#241c12]/96 px-4 py-2 text-xs text-[#fffaf0] shadow-[0_8px_28px_rgba(0,0,0,0.6)]">
            <div className="flex items-center gap-2 font-bold">
              <span
                className="inline-block h-2.5 w-2.5"
                style={{ backgroundColor: snap.battle.attackerColor }}
              />
              <span>
                {snap.battle.attackerName} {snap.battle.attackerAlive}人（
                {GAME_CONFIG.formations[snap.battle.attackerFormation].name}）
              </span>
              <span className="text-[#f5cb5c]">vs</span>
              <span
                className="inline-block h-2.5 w-2.5"
                style={{ backgroundColor: snap.battle.defenderColor }}
              />
              <span>
                {snap.battle.defenderName} {snap.battle.defenderAlive}人（
                {GAME_CONFIG.formations[snap.battle.defenderFormation].name}）
              </span>
            </div>

            {snap.battle.phase === 'forming' && (
              <span className="text-[11px] font-bold text-[#fde68a] tabular-nums">
                {snap.battle.attackerReady && snap.battle.defenderReady
                  ? `対峙中（あと${snap.battle.standoffRemainingMinutes}分で開戦）`
                  : '陣形整列中…'}
              </span>
            )}
            {snap.battle.phase === 'engaging' && (
              <span className="text-[11px] font-bold text-[#f87171]">決戦交戦中</span>
            )}

            {snap.battle.phase === 'forming' && snap.battle.playerRole === 'defender' && (
              <div className="flex items-center gap-1">
                {GAME_CONFIG.formationOrder.map((ft) => (
                  <button
                    key={ft}
                    type="button"
                    onClick={() => onSetDefenseFormation(ft)}
                    className={`cursor-pointer border px-2 py-0.5 text-[10px] font-bold ${
                      snap.battle!.defenderFormation === ft
                        ? 'border-[#eab308] bg-[#4a3b18] text-white'
                        : 'border-[#5a4e3d] bg-[#1e1b16] text-[#d6cbb7] hover:border-[#d4af6a]'
                    }`}
                  >
                    {GAME_CONFIG.formations[ft].name}
                  </button>
                ))}
              </div>
            )}

            {snap.battle.phase === 'forming' && snap.battle.playerRole !== 'observer' && (
              <button
                type="button"
                onClick={onChargeBattle}
                className="cursor-pointer border border-[#fca5a5] bg-[#b91c1c] px-3 py-1 text-[11px] font-bold text-white hover:bg-[#dc2626]"
              >
                突撃
              </button>
            )}

            <button
              type="button"
              onClick={() => onFocusWorldPos(snap.battle!.focusX, snap.battle!.focusZ)}
              className="flex cursor-pointer items-center gap-1 border border-[#8f7a53] bg-[#2e281f] px-2.5 py-1 text-[11px] font-bold text-[#f7e9c4] hover:border-[#d4af6a]"
            >
              <Crosshair className="h-3.5 w-3.5" />
              <span>視点移動</span>
            </button>
          </div>
        )}

        {/* Ver.0.34：国境摩擦・要衝監視アラート */}
        {snap.borderTensionAlert &&
          !(snap.incomingAlert && snap.incomingAlert.active) &&
          !snap.battle &&
          !snap.defeat &&
          !snap.victory && (
            <div className="ui-panel pointer-events-auto flex flex-wrap items-center justify-center gap-2.5 border border-[#d97706] bg-[#361f08]/95 px-3.5 py-1.5 text-[11px] font-bold text-[#fef3c7] shadow-[0_6px_20px_rgba(217,119,6,0.35)]">
              <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-[#fbbf24]" />
              <span>{snap.borderTensionAlert.message}</span>
              <button
                type="button"
                onClick={() =>
                  onFocusWorldPos(snap.borderTensionAlert!.wx, snap.borderTensionAlert!.wz)
                }
                className="flex cursor-pointer items-center gap-1 border border-[#fbbf24]/80 bg-[#78350f] px-2 py-0.5 text-[10px] font-bold text-white hover:bg-[#92400e]"
              >
                <Crosshair className="h-3 w-3" />
                <span>現地確認</span>
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('diplomacy')}
                className="cursor-pointer border border-[#d4af6a]/70 bg-[#2d2416] px-2 py-0.5 text-[10px] font-bold text-[#fde68a] hover:bg-[#3f321e]"
              >
                外交を開く
              </button>
            </div>
          )}

        {snap.incomingAlert && snap.incomingAlert.active && !snap.battle && !snap.defeat && !snap.victory && (
          <div className="ui-panel pointer-events-auto flex flex-wrap items-center justify-center gap-3 border-2 border-[#ef4444] bg-[#450a0a]/95 px-4 py-2 text-xs font-bold text-[#fee2e2] shadow-[0_6px_24px_rgba(239,68,68,0.45)]">
            <AlertTriangle className="h-4 w-4 shrink-0 text-[#fca5a5]" />
            <span>{snap.incomingAlert.message}</span>
            <button
              type="button"
              onClick={() =>
                onFocusWorldPos(snap.incomingAlert!.targetX, snap.incomingAlert!.targetZ)
              }
              className="flex cursor-pointer items-center gap-1 border border-[#fca5a5] bg-[#991b1b] px-2.5 py-1 text-[11px] font-bold text-white hover:bg-[#b91c1c]"
            >
              <Crosshair className="h-3.5 w-3.5" />
              <span>視点移動</span>
            </button>
          </div>
        )}

        {/* Ver.0.34：使者・天下出来事絵巻（間接的な戦略選択肢） */}
        {!snap.defeat && !snap.victory && snap.activeWorldEvent && (
          <div className="ui-panel era-ornate-panel pointer-events-auto w-[min(640px,94vw)] px-4 py-3 text-xs text-[#f5efe3]">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#463a28] pb-1.5">
              <div className="flex items-center gap-2">
                <span
                  className="inline-block h-2.5 w-2.5 shrink-0"
                  style={{ backgroundColor: snap.activeWorldEvent.senderColor }}
                />
                <ScrollText className="h-4 w-4 text-[#f5cb5c]" />
                <span className="font-display font-bold tracking-wider text-[#f7e7be]">
                  {snap.activeWorldEvent.title}
                </span>
              </div>
              <div className="flex items-center gap-2">
                {snap.activeWorldEvent.reasonTag && (
                  <span className="border border-[#7b653c] bg-[#2c2317] px-2 py-0.5 text-[10px] font-bold text-[#f5cb5c]">
                    {snap.activeWorldEvent.reasonTag}
                  </span>
                )}
                <span className="text-[10px] text-[#b4aa98]">
                  発元：{snap.activeWorldEvent.senderName}
                </span>
              </div>
            </div>
            <p className="mt-2 text-[11px] leading-relaxed text-[#e6decb]">
              {snap.activeWorldEvent.body}
            </p>
            <div className="mt-2.5 flex flex-wrap gap-2">
              {snap.activeWorldEvent.choices.map((ch) => {
                const toneCls =
                  ch.tone === 'military'
                    ? 'border-[#b94436] bg-[#3f1612] hover:bg-[#571d18] text-[#ffe1dc]'
                    : ch.tone === 'economic'
                      ? 'border-[#b79443] bg-[#332712] hover:bg-[#493818] text-[#fef2c7]'
                      : ch.tone === 'diplomatic'
                        ? 'border-[#3d9970] bg-[#143326] hover:bg-[#1c4835] text-[#dcfce7]'
                        : 'border-[#5a5143] bg-[#26221c] hover:bg-[#353028] text-[#e5dcc9]';
                return (
                  <button
                    key={ch.id}
                    type="button"
                    onClick={() => onResolveWorldEvent?.(snap.activeWorldEvent!.id, ch.id)}
                    className={`flex min-w-[160px] flex-1 cursor-pointer flex-col items-start border px-3 py-1.5 text-left transition-colors ${toneCls}`}
                  >
                    <span className="text-[11px] font-bold">{ch.label}</span>
                    <span className="mt-0.5 text-[10px] opacity-85">{ch.hint}</span>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* 講和提案受信バナー（仕様書9） */}
        {!snap.defeat &&
          !snap.victory &&
          snap.peaceProposals
            .filter((p) => p.toNationId === 0)
            .map((prop) => {
              const sender = snap.nationReports.find((n) => n.id === prop.fromNationId);
              const tributeText =
                prop.terms.tributeResource && prop.terms.tributeAmount > 0
                  ? `${RESOURCE_KEY_JP[prop.terms.tributeResource]} ${prop.terms.tributeAmount}`
                  : 'なし';
              return (
                <div
                  key={prop.id}
                  className="ui-panel pointer-events-auto flex flex-wrap items-center justify-center gap-3 border-2 border-[#4f9f7b] bg-[#142620]/96 px-4 py-2 text-xs text-[#e6faf1] shadow-[0_8px_24px_rgba(0,0,0,0.6)]"
                >
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className="inline-block h-2.5 w-2.5 shrink-0"
                      style={{ backgroundColor: sender?.borderColor ?? '#4f9f7b' }}
                    />
                    <span className="font-bold text-[#9de3c7]">
                      {sender?.name ?? `国${prop.fromNationId}`}から講和提案
                    </span>
                    <span className="text-[11px] text-[#d3efe2]">
                      停戦 {prop.terms.truceDays}日 ／ 賠償・貢物: {tributeText}
                    </span>
                    {prop.message && (
                      <span className="text-[11px] italic text-[#b6dbca]">「{prop.message}」</span>
                    )}
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => onRespondPeace(prop.id, true)}
                      className="cursor-pointer border border-[#5cc997] bg-[#1f5940] px-3 py-1 text-[11px] font-bold text-white hover:bg-[#287050]"
                    >
                      受諾
                    </button>
                    <button
                      type="button"
                      onClick={() => onRespondPeace(prop.id, false)}
                      className="cursor-pointer border border-[#9e3a32] bg-[#4a1c19] px-3 py-1 text-[11px] font-bold text-[#ffd6d2] hover:bg-[#632420]"
                    >
                      拒絶
                    </button>
                  </div>
                </div>
              );
            })}

        {!snap.hasCapital && !snap.activeBuildType && !snap.defeat && (
          <div className="border border-[#d4af6a] bg-[#201d19]/92 px-4 py-1.5 text-xs font-bold tracking-wide text-[#f7e9c4] shadow-md">
            下部の「建築」から「首都（宮廷）」を選んで配置してください
          </div>
        )}

        {snap.activeBuildType && activeBuildCfg && (
          <div className="ui-panel pointer-events-auto flex flex-wrap items-center justify-center gap-2 border border-[#594f40] bg-[#1b1916]/96 px-3.5 py-2 text-xs text-[#f3efe6] shadow-lg">
            <span className="font-bold text-[#f5cb5c]">
              {snap.relocatingBuildingId ? `移転：${snap.relocatingBuildingName ?? activeBuildCfg.name}` : activeBuildCfg.name}
            </span>

            {isRoadMode ? (
              snap.roadBatch && snap.roadBatch.count > 0 ? (
                <span className="font-bold tabular-nums">
                  <span className="text-[#88df84]">仮置き {snap.roadBatch.validCount}マス</span>
                  <span className="mx-1.5 text-[#7a7162]">·</span>
                  <span className={snap.roadBatch.canAfford ? 'text-[#f5cb5c]' : 'text-[#ff8b80]'}>
                    木{snap.roadBatch.totalCostWood}
                  </span>
                  {snap.roadBatch.invalidReason && (
                    <span className="ml-2 text-[#ff8b80]">（{snap.roadBatch.invalidReason}）</span>
                  )}
                </span>
              ) : activePlacement && !activePlacement.valid && activePlacement.reason ? (
                <span className="font-bold text-[#ff8b80]">
                  不可：{activePlacement.reason}
                </span>
              ) : (
                <span className="text-[#c5bcab]">
                  {snap.activeBuildType === 'bridge'
                    ? '水上をドラッグ／タップして連続仮置き'
                    : '陸上をドラッグ／タップして連続仮置き'}
                </span>
              )
            ) : activePlacement && !activePlacement.valid && activePlacement.reason ? (
              <span className="font-bold text-[#ff8b80]">
                不可：{activePlacement.reason}
              </span>
            ) : activePlacement && activePlacement.valid ? (
              <span className="font-bold text-[#88df84]">
                {snap.lockedPlacement
                  ? snap.relocatingBuildingId
                    ? '移転先を仮置き中（矢印で移動・Rで回転・「決定」で移転）'
                    : '仮置き中（矢印で移動・Rで回転・「決定」で建設）'
                  : snap.relocatingBuildingId
                    ? '移転先をタップ／クリックで仮置き（Escで取消）'
                    : snap.activeBuildType === 'farm'
                      ? '沼地に建設可能（タップ／クリックで仮置き）'
                      : snap.activeBuildType === 'fishery'
                        ? '海岸＋海に建設可能（Rで桟橋回転）'
                      : '建設可能（タップ／クリックで仮置き）'}
              </span>
            ) : (
              <span className="text-[#c5bcab]">
                {snap.activeBuildType === 'farm'
                  ? '沼地マスを選択して仮置き'
                  : snap.activeBuildType === 'fishery'
                    ? '陸3×3＋海桟橋3×2が重なる海岸を選択（Rで回転）'
                    : 'マスを選択して仮置き'}
              </span>
            )}

            {/* 回転ボタン（出入口90度回転対応建物） */}
            {activeBuildCfg.rotatable && (
              <button
                type="button"
                onClick={onRotateBuild}
                title="Rキーで90度回転"
                className="flex h-7 cursor-pointer items-center gap-1 border border-[#5a4e3d] bg-[#2a2722] px-2 text-xs font-bold text-[#f5cb5c] hover:border-[#d4af6a]"
              >
                <RotateCw className="h-3.5 w-3.5" />
                <span>回転 ({ROTATION_LABELS[snap.buildRotation % 4]})</span>
              </button>
            )}

            {!isRoadMode && snap.lockedPlacement && (
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => onNudgePlacement('left')}
                  title="左へ1マス"
                  aria-label="左へ1マス"
                  className="flex h-11 w-11 cursor-pointer items-center justify-center border border-[#4a4134] bg-[#2a2722] hover:border-[#d4af6a]"
                >
                  <DirectionArrowIcon dir="left" className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={() => onNudgePlacement('up')}
                  title="上へ1マス"
                  aria-label="上へ1マス"
                  className="flex h-11 w-11 cursor-pointer items-center justify-center border border-[#4a4134] bg-[#2a2722] hover:border-[#d4af6a]"
                >
                  <DirectionArrowIcon dir="up" className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={() => onNudgePlacement('down')}
                  title="下へ1マス"
                  aria-label="下へ1マス"
                  className="flex h-11 w-11 cursor-pointer items-center justify-center border border-[#4a4134] bg-[#2a2722] hover:border-[#d4af6a]"
                >
                  <DirectionArrowIcon dir="down" className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={() => onNudgePlacement('right')}
                  title="右へ1マス"
                  aria-label="右へ1マス"
                  className="flex h-11 w-11 cursor-pointer items-center justify-center border border-[#4a4134] bg-[#2a2722] hover:border-[#d4af6a]"
                >
                  <DirectionArrowIcon dir="right" className="h-4 w-4" />
                </button>
              </div>
            )}

            <button
              type="button"
              onClick={onConfirmPlacement}
              disabled={!canConfirmPlacement}
              className="cursor-pointer bg-[#2d7a46] px-3 py-1 text-xs font-bold text-white hover:bg-[#358f52] disabled:cursor-not-allowed disabled:opacity-40"
            >
              決定
            </button>
            <button
              type="button"
              onClick={() => onSelectBuild(null)}
              className="cursor-pointer border border-[#524a3d] bg-[#2c2822] px-2.5 py-1 text-xs font-bold text-[#e2dac8] hover:border-[#d4af6a]"
            >
              取消 (Esc)
            </button>
          </div>
        )}

        {snap.invasion.planningMode && (
          <div className="ui-panel pointer-events-auto flex items-center gap-3 border border-[#b84438] bg-[#2b1715]/95 px-4 py-1.5 text-xs font-bold text-[#ffd4cf] shadow-lg">
            <span>敵の建物をクリックして破壊対象に追加してください（選択中：{snap.invasion.targets.length}棟）</span>
            <button
              type="button"
              onClick={() => onSetInvasionPlanning(false)}
              className="cursor-pointer border border-[#d4af6a] bg-[#362f1f] px-2.5 py-0.5 text-xs text-[#fffaf0]"
            >
              選択完了
            </button>
          </div>
        )}

        {snap.soldierMoveCommandMode && (
          <div className="ui-panel pointer-events-auto flex items-center gap-3 border border-[#38bdf8] bg-[#102633]/95 px-4 py-1.5 text-xs font-bold text-[#e0f2fe] shadow-lg">
            <span>兵士の移動先となる地面をクリック／タップしてください（右クリックも可）</span>
            <button
              type="button"
              onClick={() => onSetSoldierMoveCommandMode(false)}
              className="cursor-pointer border border-[#7dd3fc] bg-[#1b3a4b] px-2.5 py-0.5 text-xs text-[#fffaf0]"
            >
              解除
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

      {/* === 下部エリア（展開パネル＋5アイコンドック） === */}
      {!guideHidesBottom && (
      <div className="mt-auto flex flex-col items-center">
        {/* 建築アイコン 0.5秒長押しで上側に表示される説明・効果カード */}
        {activeTab === 'build' && inspectedCfg && (
          <div className="ui-panel pointer-events-auto mb-1.5 w-[min(440px,92vw)] border border-[#d4af6a] bg-[#1a1713]/97 px-3.5 py-2.5 text-[#f3efe6] shadow-xl">
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-2">
                <BuildingGlyph type={inspectedCfg.type} className="h-7 w-7 shrink-0" />
                <div>
                  <div className="text-xs font-bold text-[#f5cb5c]">{inspectedCfg.name}</div>
                  <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[10px] text-[#c7beae] tabular-nums">
                    <span>
                      {inspectedCfg.sizeX ?? inspectedCfg.size}×{inspectedCfg.sizeZ ?? inspectedCfg.size}マス
                    </span>
                    <span>·</span>
                    <span>
                      {(() => {
                        const c = getEraInitialBuildCost(inspectedCfg.type, (snap.era ?? 0) as EraIndex);
                        const parts: string[] = [];
                        if ((c.wood ?? 0) > 0) parts.push(`木${c.wood}`);
                        if ((c.stone ?? 0) > 0) parts.push(`石${c.stone}`);
                        if ((c.gold ?? 0) > 0) parts.push(`金${c.gold}`);
                        if ((c.food ?? 0) > 0) parts.push(`食${c.food}`);
                        return parts.length > 0 ? parts.join(' ') : '無料';
                      })()}
                    </span>
                    <span>·</span>
                    <span>{formatBuildTime(getEraInitialBuildHours(inspectedCfg.type, (snap.era ?? 0) as EraIndex))}</span>
                    {inspectedCfg.maxHp > 0 && (
                      <>
                        <span>·</span>
                        <span>HP{inspectedCfg.maxHp}</span>
                      </>
                    )}
                    <span>·</span>
                    <span className="text-[#f5cb5c]">
                      {snap.buildingLimits[inspectedCfg.type] !== null
                        ? `上限${snap.buildingLimits[inspectedCfg.type]}棟`
                        : '制限なし'}
                    </span>
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  gameAudio.play('ui_cancel', 'GameHUD.tsx（建物説明閉じる）');
                  setInspectedBuildType(null);
                }}
                aria-label="説明を閉じる"
                className="flex h-6 w-6 cursor-pointer items-center justify-center text-[#b4aa98] hover:text-white"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
            <p className="mt-1.5 text-[11px] leading-relaxed text-[#e8e0cf]">
              {inspectedCfg.description}
            </p>
            <p className="mt-1 text-[10px] font-bold text-[#88df84]">
              効果：{inspectedCfg.effectText}
            </p>
          </div>
        )}

        {activeTab !== null && (
          <section className="ui-panel era-ornate-panel pointer-events-auto mb-2 w-[min(920px,95vw)] text-[#f3efe6]">
            <div className="flex items-center justify-between border-b border-[#342f26] px-4 py-2">
              <div className="flex items-baseline gap-2.5">
                <h2
                  className="font-display text-sm font-bold tracking-widest"
                  style={{ color: eraTheme.gold }}
                >
                  {activeTab === 'build'
                    ? '建築'
                    : activeTab === 'jobs'
                    ? '職業の割り振り'
                    : activeTab === 'military'
                    ? '軍事行動（侵略）'
                    : activeTab === 'diplomacy'
                    ? '外交・交易・開戦事由'
                    : 'レポート'}
                </h2>
                {activeTab === 'build' && (
                  <span className="text-[10px] text-[#a9a08f]">
                    アイコンを0.5秒長押しで説明・効果を表示
                  </span>
                )}
              </div>
              <button
                type="button"
                onClick={() => {
                  gameAudio.play('ui_cancel', 'GameHUD.tsx（パネル閉じる）');
                  setActiveTab(null);
                }}
                aria-label="閉じる"
                className="flex h-7 w-7 cursor-pointer items-center justify-center text-[#bdb3a1] hover:bg-[#312d26] hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* 1. 建築パネル（仕様書11：5分類切替＋大きめカード横スクロール・無料／赤字資源の赤枠強調） */}
            {activeTab === 'build' && (
              <div className="flex flex-col">
                <div className="flex flex-nowrap items-center gap-1 overflow-x-auto border-b border-[#342f26] bg-[#24211c] px-3 py-1.5">
                  {GAME_CONFIG.buildingCategories.map((cat) => {
                    const active = buildCategory === cat.id;
                    const guideCat = guideHighlight?.buildCategory === cat.id;
                    return (
                      <button
                        key={cat.id}
                        type="button"
                        onClick={() => {
                          gameAudio.play('ui_confirm', `GameHUD.tsx（建築分類:${cat.label}）`);
                          setBuildCategory(cat.id);
                        }}
                        className={`shrink-0 cursor-pointer border px-3 py-1 text-xs font-bold transition-colors ${
                          guideCat
                            ? 'border-2 border-[#ef4444] ring-2 ring-[#ef4444]/80 bg-[#3a1f1c] text-[#fffaf0]'
                            : active
                              ? 'border-[#eab308] bg-[#362f1f] text-[#fffaf0]'
                              : 'border-[#3a342b] bg-[#1a1815] text-[#c7beae] hover:border-[#8f7a53] hover:text-white'
                        }`}
                      >
                        {cat.label}
                      </button>
                    );
                  })}
                </div>
                <div className="game-scroll flex flex-nowrap items-stretch gap-3 overflow-x-auto px-3 py-3">
                  {(
                    GAME_CONFIG.buildingCategories.find((c) => c.id === buildCategory)?.types ?? []
                  ).map((bType) => {
                    const cfg = GAME_CONFIG.buildings[bType];
                    if (cfg.unique && snap.hasCapital) return null;

                    const playerEra = (snap.era ?? 0) as EraIndex;
                    const unlockEra = getBuildingUnlockEra(bType);
                    const eraLocked = !isBuildingUnlockedInEra(bType, playerEra);
                    const limit = getBuildingLimit(bType, playerEra);
                    const used = snap.buildingUsageCount[bType] ?? 0;
                    const remaining = limit !== null ? Math.max(0, limit - used) : null;
                    const limitReached = remaining !== null && remaining <= 0;
                    const locked = Boolean(cfg.requiresCapital && !snap.hasCapital) || limitReached || eraLocked;
                    const eraCost = getEraInitialBuildCost(bType, playerEra);
                    const isFree =
                      (bType === 'capital' && Boolean(snap.freeCapitalAvailable)) ||
                      (bType === 'lumber' && Boolean(snap.freeLumberAvailable)) ||
                      (bType === 'wood_yard' && Boolean(snap.freeWoodYardAvailable)) ||
                      (bType === 'stone_yard' && Boolean(snap.freeStoneYardAvailable)) ||
                      ((eraCost.wood ?? 0) === 0 && (eraCost.stone ?? 0) === 0 && (eraCost.gold ?? 0) === 0 && (eraCost.food ?? 0) === 0);

                    const costWood = isFree ? 0 : (eraCost.wood ?? 0);
                    const costStone = isFree ? 0 : (eraCost.stone ?? 0);
                    const costGold = isFree ? 0 : (eraCost.gold ?? 0);
                    const costFood = isFree ? 0 : (eraCost.food ?? 0);

                    const isRoadLike = bType === 'road' || bType === 'bridge';
                    const canAfford =
                      isFree ||
                      (isRoadLike
                        ? snap.resources.wood >= costWood &&
                          snap.resources.stone >= costStone &&
                          snap.resources.gold >= costGold &&
                          snap.resources.food >= costFood
                        : snap.resources.gold >= costGold && snap.resources.food >= costFood);

                    const producesDeficit =
                      (bType === 'farm' && snap.dailyNet.food < 0) ||
                      (bType === 'fishery' && snap.dailyNet.food < 0) ||
                      (bType === 'lumber' && snap.dailyNet.wood < 0) ||
                      (bType === 'quarry' && snap.dailyNet.stone < 0);

                    const guideTargetBuild = guideHighlight?.buildType === bType;
                    const highlightRed = !locked && (isFree || producesDeficit || guideTargetBuild);
                    const selected = snap.activeBuildType === bType;
                    const inspected = inspectedBuildType === bType;

                    return (
                      <button
                        key={bType}
                        type="button"
                        disabled={locked}
                        onPointerDown={() => handleBuildPointerDown(bType)}
                        onPointerUp={handleBuildPointerUpOrLeave}
                        onPointerLeave={handleBuildPointerUpOrLeave}
                        onPointerCancel={handleBuildPointerUpOrLeave}
                        onContextMenu={(e) => {
                          e.preventDefault();
                          setInspectedBuildType(bType);
                        }}
                        onClick={() => handleBuildClick(bType, locked)}
                        className={`flex min-w-[144px] w-[148px] shrink-0 cursor-pointer select-none flex-col items-center justify-between gap-2 border-2 px-3 py-3 text-center transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[#f0c766] ${
                          guideTargetBuild
                            ? 'border-[#ef4444] ring-2 ring-[#ef4444] bg-[#361d1b] shadow-[0_0_16px_rgba(239,68,68,0.85)]'
                            : selected || inspected
                              ? 'border-[#eab308] bg-[#362f1f]'
                              : highlightRed
                                ? 'border-[#ef4444] bg-[#2e1f1e] hover:bg-[#3b2523]'
                                : 'border-[#383228] bg-[#26231e] hover:border-[#8f7a53] hover:bg-[#2f2b24]'
                        } disabled:cursor-not-allowed disabled:opacity-45`}
                      >
                        <div className="relative flex h-14 w-14 items-center justify-center border border-[#3d372c] bg-[#191714]">
                          <BuildingGlyph type={bType} className="h-10 w-10" />
                          <span
                            className={`absolute -right-2 -top-1.5 rounded border px-1 py-0 text-[9px] font-bold tabular-nums ${
                              limitReached
                                ? 'border-[#b91c1c] bg-[#450a0a] text-[#fca5a5]'
                                : limit !== null
                                  ? 'border-[#7c6943] bg-[#262015] text-[#f5cb5c]'
                                  : 'border-[#3e5745] bg-[#142319] text-[#8be388]'
                            }`}
                          >
                            {limit !== null
                              ? limitReached
                                ? `上限 ${used}/${limit}`
                                : `残${remaining}/${limit}`
                              : '無制限'}
                          </span>
                        </div>
                        <div className="w-full">
                          <div className="truncate text-sm font-bold text-[#f7f1e3]">
                            {getBuildingDisplayName(bType, playerEra)}
                          </div>
                          {eraLocked ? (
                            <div className="mt-1 text-[10px] font-bold text-[#fca5a5]">
                              {getEraDef(unlockEra).name}で解放
                            </div>
                          ) : isFree ? (
                            <div className="mt-1 text-xs font-bold text-[#fca5a5]">無料</div>
                          ) : (
                            <div
                              className={`mt-1 flex flex-wrap items-center justify-center gap-2 text-[11px] font-bold tabular-nums ${
                                canAfford ? 'text-[#e8d2a6]' : 'text-[#f07c70]'
                              }`}
                            >
                              {costWood > 0 && (
                                <span className="inline-flex items-center gap-0.5">
                                  <WoodIcon className="h-3.5 w-3.5" />
                                  {costWood}
                                </span>
                              )}
                              {costStone > 0 && (
                                <span className="inline-flex items-center gap-0.5">
                                  <StoneIcon className="h-3.5 w-3.5" />
                                  {costStone}
                                </span>
                              )}
                              {costGold > 0 && (
                                <span className="inline-flex items-center gap-0.5">
                                  <GoldIcon className="h-3.5 w-3.5" />
                                  {costGold}
                                </span>
                              )}
                              {costFood > 0 && (
                                <span className="inline-flex items-center gap-0.5">
                                  <RiceBaleIcon className="h-3.5 w-3.5" />
                                  {costFood}
                                </span>
                              )}
                            </div>
                          )}
                          {producesDeficit && !limitReached && (
                            <div className="mt-1 text-[10px] font-bold text-[#fca5a5]">
                              収支赤字を補う
                            </div>
                          )}
                          {limitReached && (
                            <div className="mt-1 text-[10px] font-bold text-[#f07c70]">
                              上限到達
                            </div>
                          )}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* 2. 職業パネル */}
            {activeTab === 'jobs' && (
              <div className="p-3.5">
                <div className="mb-3 flex items-center justify-between border border-[#363129] bg-[#24211c] px-3 py-2 text-xs">
                  <span className="font-bold text-[#e5dcc9]">割り当て可能な住民（無職）</span>
                  <span className="font-bold text-[#f5cb5c] tabular-nums">
                    {snap.unemployedCount} 人
                  </span>
                </div>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  {GAME_CONFIG.assignableJobOrder.map((jobKey) => {
                    const prof = GAME_CONFIG.citizens.jobs[jobKey];
                    const eraGear = getEraCitizenGearLabels(jobKey, snap.era ?? 0, 'sword', Math.max(1, snap.weaponResearch?.levels?.sword ?? 1));
                    const count = snap.jobCounts[jobKey];
                    const guideJobRow = guideHighlight?.jobKey === jobKey;
                    const guideJobAdd = guideJobRow && guideHighlight?.jobAction === 'add';
                    return (
                      <div
                        key={jobKey}
                        className={`flex items-center justify-between gap-3 border px-3 py-2.5 ${
                          guideJobRow
                            ? 'border-2 border-[#ef4444] bg-[#321e1c]'
                            : 'border-[#383228] bg-[#26231e]'
                        }`}
                      >
                        <div className="min-w-0">
                          <div className="text-xs font-bold text-[#f7f1e3]">{prof.label}</div>
                          <div className="mt-0.5 text-[10px] text-[#a9a08f]">
                            持ち物：{jobKey === 'soldier' ? '兵舎で訓練装備' : eraGear.toolLabel} · 動作：{prof.actionLabel}
                          </div>
                        </div>
                        <div className="flex shrink-0 items-center gap-2">
                          <button
                            type="button"
                            onClick={() => onAdjustJob(jobKey, -1)}
                            disabled={count <= 0}
                            aria-label={`${prof.label}を1人減らす`}
                            className="flex h-8 w-8 cursor-pointer items-center justify-center border border-[#4a4134] bg-[#1a1815] text-[#e5dcc9] hover:border-[#d4af6a] disabled:cursor-not-allowed disabled:opacity-35"
                          >
                            <Minus className="h-3.5 w-3.5" />
                          </button>
                          <span className="w-7 text-center text-sm font-bold text-[#f7f1e3] tabular-nums">
                            {count}
                          </span>
                          <button
                            type="button"
                            onClick={() => onAdjustJob(jobKey, 1)}
                            disabled={snap.unemployedCount <= 0}
                            aria-label={`${prof.label}を1人増やす`}
                            className={`flex h-8 w-8 cursor-pointer items-center justify-center border transition-colors disabled:cursor-not-allowed disabled:opacity-35 ${
                              guideJobAdd
                                ? 'border-2 border-[#ef4444] ring-2 ring-[#ef4444] bg-[#4a1c19] text-white shadow-[0_0_12px_rgba(239,68,68,0.85)]'
                                : 'border-[#4a4134] bg-[#1a1815] text-[#e5dcc9] hover:border-[#d4af6a]'
                            }`}
                          >
                            <Plus className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
                <p className="mt-2.5 text-[11px] text-[#a9a08f]">
                  ※ 「兵士」に割り当てた直後は未訓練の「雑兵」（最大兵力は雑兵＋兵士の合計）になります。兵舎で武器を選び訓練すると兵士になり出陣できます。
                </p>
              </div>
            )}

            {/* 3. 軍事行動パネル */}
            {activeTab === 'military' && (
              <div className="game-scroll max-h-[360px] overflow-y-auto p-3.5">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#342f26] pb-3">
                  <div>
                    <div className="text-xs font-bold text-[#f7f1e3]">
                      敵の宮廷 残り {snap.enemyCapitalsRemaining} / 4
                    </div>
                    <div className="mt-0.5 text-[11px] text-[#b4aa98]">
                      待機兵：{snap.invasion.availableSoldiers}人 · 出陣中：{snap.invasion.deployedSoldiers}人（訓練・召集は「兵舎」をクリック）
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => onSetInvasionPlanning(!snap.invasion.planningMode)}
                      className={`cursor-pointer border px-3 py-1.5 text-xs font-bold transition-colors ${
                        snap.invasion.planningMode
                          ? 'border-[#ef4444] bg-[#7f1d1d] text-white'
                          : 'border-[#5a4e3d] bg-[#2a2722] text-[#f3efe6] hover:border-[#d4af6a]'
                      }`}
                    >
                      {snap.invasion.planningMode ? '対象選択中…（終了）' : '侵略対象を選ぶ'}
                    </button>
                    {snap.invasion.targets.length > 0 && !snap.invasion.active && (
                      <button
                        type="button"
                        onClick={onClearInvasionTargets}
                        className="cursor-pointer border border-[#4a4134] bg-[#221f1a] px-2.5 py-1.5 text-xs text-[#c7beae] hover:text-white"
                      >
                        全解除
                      </button>
                    )}
                  </div>
                </div>

                <div className="mt-3">
                  <div className="mb-1.5 text-xs font-bold text-[#d4af6a]">
                    破壊する順番（ドラッグして並べ替え可能）
                  </div>
                  {snap.invasion.targets.length === 0 ? (
                    <div className="border border-[#383228] bg-[#24211c] p-3 text-center text-xs text-[#9e9585]">
                      「侵略対象を選ぶ」を押してから、マップ上の敵建物を複数クリックしてください。
                    </div>
                  ) : (
                    <ul className="flex flex-col gap-1.5">
                      {snap.invasion.targets.map((tgt, idx) => (
                        <li
                          key={tgt.buildingId}
                          draggable
                          onDragStart={() => setDragIdx(idx)}
                          onDragOver={(e) => e.preventDefault()}
                          onDrop={() => {
                            if (dragIdx !== null && dragIdx !== idx) {
                              onReorderInvasionTargets(dragIdx, idx);
                            }
                            setDragIdx(null);
                          }}
                          className="flex items-center justify-between gap-2 border border-[#3e372c] bg-[#26231e] px-2.5 py-1.5 text-xs"
                        >
                          <div className="flex min-w-0 items-center gap-2">
                            <GripVertical className="h-4 w-4 shrink-0 cursor-grab text-[#8f8574]" />
                            <span className="flex h-5 w-5 shrink-0 items-center justify-center bg-[#b83324] text-[10px] font-bold text-white tabular-nums">
                              {idx + 1}
                            </span>
                            <span
                              className="h-2.5 w-2.5 shrink-0"
                              style={{ backgroundColor: tgt.nationColor }}
                            />
                            <span className="truncate font-bold text-[#f7f1e3]">
                              {tgt.nationName} · {tgt.name}
                            </span>
                            <span className="shrink-0 text-[10px] text-[#e6d59a] tabular-nums">
                              HP {tgt.hp}/{tgt.maxHp}
                            </span>
                          </div>
                          <div className="flex shrink-0 items-center gap-1">
                            <button
                              type="button"
                              onClick={() => onReorderInvasionTargets(idx, idx - 1)}
                              disabled={idx === 0}
                              aria-label="上へ"
                              className="flex h-6 w-6 cursor-pointer items-center justify-center border border-[#443d31] bg-[#1c1a16] text-[#c7beae] disabled:opacity-30"
                            >
                              <ArrowUp className="h-3 w-3" />
                            </button>
                            <button
                              type="button"
                              onClick={() => onReorderInvasionTargets(idx, idx + 1)}
                              disabled={idx === snap.invasion.targets.length - 1}
                              aria-label="下へ"
                              className="flex h-6 w-6 cursor-pointer items-center justify-center border border-[#443d31] bg-[#1c1a16] text-[#c7beae] disabled:opacity-30"
                            >
                              <ArrowDown className="h-3 w-3" />
                            </button>
                            <button
                              type="button"
                              onClick={() => onToggleInvasionTarget(tgt.buildingId)}
                              aria-label="削除"
                              className="flex h-6 w-6 cursor-pointer items-center justify-center border border-[#443d31] bg-[#1c1a16] text-[#f07c70] hover:border-[#ef4444]"
                            >
                              <Trash2 className="h-3 w-3" />
                            </button>
                          </div>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>

                <div className="mt-3 flex flex-wrap items-center justify-between gap-3 border-t border-[#342f26] pt-3">
                  <div className="flex items-center gap-2 text-xs">
                    <span className="font-bold text-[#e5dcc9]">出す兵の数</span>
                    <button
                      type="button"
                      onClick={() => onSetInvasionDeployCount(snap.invasion.deployCount - 1)}
                      disabled={snap.invasion.deployCount <= 1 || snap.invasion.active}
                      className="flex h-8 w-8 cursor-pointer items-center justify-center border border-[#4a4134] bg-[#2a2722] disabled:opacity-35"
                    >
                      <Minus className="h-3.5 w-3.5" />
                    </button>
                    <span className="w-8 text-center font-bold text-[#f5cb5c] tabular-nums">
                      {snap.invasion.deployCount}
                    </span>
                    <button
                      type="button"
                      onClick={() => onSetInvasionDeployCount(snap.invasion.deployCount + 1)}
                      disabled={
                        snap.invasion.deployCount >= Math.max(1, snap.invasion.availableSoldiers) ||
                        snap.invasion.active
                      }
                      className="flex h-8 w-8 cursor-pointer items-center justify-center border border-[#4a4134] bg-[#2a2722] disabled:opacity-35"
                    >
                      <Plus className="h-3.5 w-3.5" />
                    </button>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-[11px] font-bold text-[#d4af6a]">陣形</span>
                    {GAME_CONFIG.formationOrder.map((ft) => {
                      const active = snap.invasion.formation === ft;
                      return (
                        <button
                          key={ft}
                          type="button"
                          onClick={() => onSetAttackFormation(ft)}
                          title={GAME_CONFIG.formations[ft].desc}
                          className={`cursor-pointer border px-2.5 py-1 text-[11px] font-bold transition-colors ${
                            active
                              ? 'border-[#eab308] bg-[#4a3b18] text-[#fffaf0]'
                              : 'border-[#4a4134] bg-[#24211c] text-[#cfc7b8] hover:border-[#8f7a53]'
                          }`}
                        >
                          {GAME_CONFIG.formations[ft].name}
                        </button>
                      );
                    })}
                  </div>

                  <div className="flex items-center gap-2">
                    {snap.invasion.active ? (
                      <button
                        type="button"
                        onClick={onRetreatInvasion}
                        className="mc-btn h-10 cursor-pointer border-[#ef4444] bg-[#7f1d1d] px-6 text-xs font-bold text-white"
                      >
                        撤退
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={onLaunchInvasion}
                        disabled={
                          snap.invasion.targets.length === 0 ||
                          snap.invasion.availableSoldiers <= 0
                        }
                        className="mc-btn mc-btn-primary h-10 cursor-pointer px-6 text-xs font-bold text-[#fffaf0] disabled:cursor-not-allowed disabled:opacity-40"
                      >
                        出陣
                      </button>
                    )}
                  </div>
                </div>

                {/* === Ver.0.20 指揮官式 行軍様式（侵攻・防衛） === */}
                <div className="mt-3 flex flex-col gap-2 border-t border-[#342f26] pt-3">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="min-w-[78px] text-[11px] font-bold text-[#d4af6a]">侵攻行軍様式</span>
                    {GAME_CONFIG.marchStyleOrder.map((ms) => {
                      const active = snap.invasion.attackMarchStyle === ms;
                      return (
                        <button
                          key={ms}
                          type="button"
                          onClick={() => onSetAttackMarchStyle(ms)}
                          title={GAME_CONFIG.marchStyles[ms].desc}
                          className={`cursor-pointer border px-2 py-1 text-[10px] font-bold transition-colors ${
                            active
                              ? 'border-[#eab308] bg-[#4a3b18] text-[#fffaf0]'
                              : 'border-[#4a4134] bg-[#24211c] text-[#cfc7b8] hover:border-[#8f7a53]'
                          }`}
                        >
                          {GAME_CONFIG.marchStyles[ms].name}
                        </button>
                      );
                    })}
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="min-w-[78px] text-[11px] font-bold text-[#9de3c7]">防衛行軍様式</span>
                    {GAME_CONFIG.marchStyleOrder.map((ms) => {
                      const active = snap.invasion.defenseMarchStyle === ms;
                      return (
                        <button
                          key={ms}
                          type="button"
                          onClick={() => onSetDefenseMarchStyle(ms)}
                          title={GAME_CONFIG.marchStyles[ms].desc}
                          className={`cursor-pointer border px-2 py-1 text-[10px] font-bold transition-colors ${
                            active
                              ? 'border-[#5cc997] bg-[#1f4d3a] text-[#fffaf0]'
                              : 'border-[#4a4134] bg-[#24211c] text-[#cfc7b8] hover:border-[#8f7a53]'
                          }`}
                        >
                          {GAME_CONFIG.marchStyles[ms].name}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* === 仕様書9：部隊編成・命令（最大4部隊・各3人以上） === */}
                {(() => {
                  const playerSquads = snap.squads.filter((s) => s.nationId === 0);
                  const livingEnemies = snap.nationReports.filter((n) => !n.isPlayer && !n.defeated);
                  const defaultTargetId = livingEnemies.some((n) => n.id === newSquadTarget)
                    ? newSquadTarget
                    : (livingEnemies[0]?.id ?? 1);
                  const usedIds = new Set(playerSquads.map((s) => s.id));
                  const nextSquadSlot = (['A', 'B', 'C', 'D'] as const).find((id) => !usedIds.has(id)) ?? null;
                  const nowHours = ((snap.year - 1) * 365 + (snap.month - 1) * 30 + (snap.day - 1)) * 24 + snap.hour + snap.minute / 60;

                  return (
                    <>
                      <div className="mt-4 border-t border-[#342f26] pt-3">
                        <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                          <h3 className="text-xs font-bold text-[#d4af6a]">
                            部隊編成・命令（{playerSquads.length} / {GAME_CONFIG.ai.squadMaxCount}部隊・各{GAME_CONFIG.ai.squadMinSize}人以上推奨）
                          </h3>
                        </div>

                        {playerSquads.length > 0 && (
                          <div className="mb-2.5 flex flex-col gap-1.5">
                            {playerSquads.map((sq) => {
                              const currentTargetNationId =
                                livingEnemies.find((e) => sq.targetLabel.startsWith(e.name))?.id ??
                                defaultTargetId;
                              return (
                                <div
                                  key={sq.id}
                                  className="flex flex-wrap items-center gap-2 border border-[#3e372c] bg-[#24211c] px-2.5 py-2 text-[11px]"
                                >
                                  <span className="font-bold text-[#f5cb5c]">部隊{sq.id}</span>
                                  <span className="text-[#e8e0cf] tabular-nums">{sq.memberIds.length}名</span>
                                  <span className="text-[#a89f8e]">{sq.targetLabel}</span>
                                  {sq.concealed && (
                                    <span className="border border-[#4d7d4b] bg-[#1e311d] px-1 py-0.5 text-[9px] font-bold text-[#8be388]">
                                      潜伏中
                                    </span>
                                  )}
                                  {sq.plunderCarrying > 0 && (
                                    <span className="border border-[#a37d35] bg-[#362a16] px-1 py-0.5 text-[9px] font-bold text-[#f7cc6f] tabular-nums">
                                      略奪品 {sq.plunderCarrying}
                                    </span>
                                  )}
                                  <select
                                    value={sq.order}
                                    title={SQUAD_ORDER_DESCS[sq.order]}
                                    onChange={(e) =>
                                      onUpdateSquadOrder(
                                        sq.id,
                                        e.target.value as SquadOrderType,
                                        currentTargetNationId,
                                        sq.formation,
                                        sq.retreatAt
                                      )
                                    }
                                    className="border border-[#4a4134] bg-[#1a1815] px-1.5 py-1 text-[11px] font-bold text-[#f3efe6]"
                                  >
                                    {SQUAD_ORDER_TYPES.map((ord) => (
                                      <option key={ord} value={ord}>
                                        {SQUAD_ORDER_LABELS[ord]}
                                      </option>
                                    ))}
                                  </select>
                                  <select
                                    value={currentTargetNationId}
                                    onChange={(e) =>
                                      onUpdateSquadOrder(
                                        sq.id,
                                        sq.order,
                                        Number(e.target.value),
                                        sq.formation,
                                        sq.retreatAt
                                      )
                                    }
                                    className="border border-[#4a4134] bg-[#1a1815] px-1.5 py-1 text-[11px] text-[#e8e0cf]"
                                  >
                                    {livingEnemies.map((e) => (
                                      <option key={e.id} value={e.id}>
                                        対象: {e.name}
                                      </option>
                                    ))}
                                  </select>
                                  <select
                                    value={sq.formation}
                                    onChange={(e) =>
                                      onUpdateSquadOrder(
                                        sq.id,
                                        sq.order,
                                        currentTargetNationId,
                                        e.target.value as FormationType,
                                        sq.retreatAt
                                      )
                                    }
                                    className="border border-[#4a4134] bg-[#1a1815] px-1.5 py-1 text-[11px] text-[#e8e0cf]"
                                  >
                                    {GAME_CONFIG.formationOrder.map((ft) => (
                                      <option key={ft} value={ft}>
                                        {FORMATION_TYPE_TO_JP[ft]}
                                      </option>
                                    ))}
                                  </select>
                                  <select
                                    value={Math.round(sq.retreatAt * 100)}
                                    onChange={(e) =>
                                      onUpdateSquadOrder(
                                        sq.id,
                                        sq.order,
                                        currentTargetNationId,
                                        sq.formation,
                                        Number(e.target.value) / 100
                                      )
                                    }
                                    className="border border-[#4a4134] bg-[#1a1815] px-1.5 py-1 text-[11px] text-[#e8e0cf]"
                                  >
                                    {[20, 30, 40, 50, 60, 70].map((pct) => (
                                      <option key={pct} value={pct}>
                                        撤退{pct}%
                                      </option>
                                    ))}
                                  </select>
                                  <button
                                    type="button"
                                    onClick={() => onDisbandSquad(sq.id)}
                                    className="ml-auto cursor-pointer border border-[#6e3a34] bg-[#2e1c1a] px-2 py-1 text-[10px] font-bold text-[#f5978e] hover:border-[#ef4444]"
                                  >
                                    解散
                                  </button>
                                </div>
                              );
                            })}
                          </div>
                        )}

                        {nextSquadSlot && livingEnemies.length > 0 && (
                          <div className="flex flex-wrap items-center gap-2 border border-[#3a342a] bg-[#1f1c18] px-2.5 py-2 text-[11px]">
                            <span className="font-bold text-[#d4af6a]">新規部隊{nextSquadSlot}</span>
                            <label className="flex items-center gap-1 text-[#cfc7b8]">
                              <span>兵数</span>
                              <input
                                type="number"
                                min={1}
                                max={Math.max(1, snap.soldiers)}
                                value={newSquadSize}
                                onChange={(e) =>
                                  setNewSquadSize(Math.max(1, Number(e.target.value) || 1))
                                }
                                className="w-12 border border-[#4a4134] bg-[#151310] px-1.5 py-0.5 text-center text-[#f7f1e3] tabular-nums"
                              />
                            </label>
                            <select
                              value={newSquadOrder}
                              title={SQUAD_ORDER_DESCS[newSquadOrder]}
                              onChange={(e) => setNewSquadOrder(e.target.value as SquadOrderType)}
                              className="border border-[#4a4134] bg-[#151310] px-1.5 py-1 text-[#f3efe6]"
                            >
                              {SQUAD_ORDER_TYPES.map((ord) => (
                                <option key={ord} value={ord}>
                                  {SQUAD_ORDER_LABELS[ord]}
                                </option>
                              ))}
                            </select>
                            <select
                              value={defaultTargetId}
                              onChange={(e) => setNewSquadTarget(Number(e.target.value))}
                              className="border border-[#4a4134] bg-[#151310] px-1.5 py-1 text-[#e8e0cf]"
                            >
                              {livingEnemies.map((e) => (
                                <option key={e.id} value={e.id}>
                                  {e.name}
                                </option>
                              ))}
                            </select>
                            <select
                              value={newSquadFormation}
                              onChange={(e) => setNewSquadFormation(e.target.value as FormationType)}
                              className="border border-[#4a4134] bg-[#151310] px-1.5 py-1 text-[#e8e0cf]"
                            >
                              {GAME_CONFIG.formationOrder.map((ft) => (
                                <option key={ft} value={ft}>
                                  {FORMATION_TYPE_TO_JP[ft]}
                                </option>
                              ))}
                            </select>
                            <select
                              value={Math.round(newSquadRetreat * 100)}
                              onChange={(e) => setNewSquadRetreat(Number(e.target.value) / 100)}
                              className="border border-[#4a4134] bg-[#151310] px-1.5 py-1 text-[#e8e0cf]"
                            >
                              {[20, 30, 40, 50, 60, 70].map((pct) => (
                                <option key={pct} value={pct}>
                                  撤退{pct}%
                                </option>
                              ))}
                            </select>
                            <button
                              type="button"
                              disabled={snap.soldiers <= 0}
                              onClick={() =>
                                onCreateSquad(
                                  nextSquadSlot,
                                  newSquadSize,
                                  newSquadOrder,
                                  defaultTargetId,
                                  newSquadFormation,
                                  newSquadRetreat
                                )
                              }
                              className="cursor-pointer border border-[#d4af6a] bg-[#362f1f] px-3 py-1 font-bold text-[#fffaf0] hover:bg-[#4a3f28] disabled:opacity-40"
                            >
                              編成・出命
                            </button>
                          </div>
                        )}
                      </div>

                      {/* === 仕様書9：外交・開戦・講和 === */}
                      <div className="mt-4 border-t border-[#342f26] pt-3">
                        <h3 className="mb-2 text-xs font-bold text-[#d4af6a]">外交・開戦・講和</h3>
                        <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                          {livingEnemies.map((enemy) => {
                            const activeWar = findActiveWar(snap.wars, 0, enemy.id);
                            const atTruce = hasTrucePair(snap.truces, 0, enemy.id, nowHours);
                            const truceEntry = snap.truces.find(
                              (t) =>
                                (t.nationA === 0 && t.nationB === enemy.id) ||
                                (t.nationA === enemy.id && t.nationB === 0)
                            );
                            const truceRemDays = truceEntry
                              ? Math.max(1, Math.ceil((truceEntry.untilHours - nowHours) / 24))
                              : 0;
                            const isProposingHere = peaceTargetId === enemy.id;
                            return (
                              <div
                                key={enemy.id}
                                className="flex flex-col gap-1.5 border border-[#3a342a] bg-[#24211c] px-2.5 py-2 text-[11px]"
                              >
                                <div className="flex items-center justify-between gap-2">
                                  <div className="flex min-w-0 items-center gap-1.5">
                                    <span
                                      className="inline-block h-2.5 w-2.5 shrink-0"
                                      style={{ backgroundColor: enemy.borderColor }}
                                    />
                                    <span className="truncate font-bold text-[#f7f1e3]">
                                      {enemy.name}
                                    </span>
                                    {enemy.commanderTrait && (
                                      <span className="text-[10px] text-[#c9bfa9]">
                                        （{enemy.commanderTrait}）
                                      </span>
                                    )}
                                  </div>
                                  <div className="flex shrink-0 items-center gap-1.5">
                                    {activeWar ? (
                                      <>
                                        <span className="border border-[#9e3a32] bg-[#3a1916] px-1.5 py-0.5 text-[10px] font-bold text-[#fca5a5]">
                                          交戦中
                                        </span>
                                        <button
                                          type="button"
                                          onClick={() => {
                                            gameAudio.play(
                                              isProposingHere ? 'ui_cancel' : 'ui_confirm',
                                              'GameHUD.tsx（講和提案）'
                                            );
                                            setPeaceTargetId(isProposingHere ? null : enemy.id);
                                          }}
                                          className="cursor-pointer border border-[#4f9f7b] bg-[#193329] px-2 py-0.5 text-[10px] font-bold text-[#9de3c7] hover:bg-[#234739]"
                                        >
                                          講和提案
                                        </button>
                                      </>
                                    ) : atTruce ? (
                                      <span className="border border-[#4a6280] bg-[#1a2533] px-1.5 py-0.5 text-[10px] font-bold text-[#a9cef5] tabular-nums">
                                        停戦（残{truceRemDays}日）
                                      </span>
                                    ) : (
                                      <>
                                        <span className="border border-[#4a4134] bg-[#1b1915] px-1.5 py-0.5 text-[10px] text-[#cfc7b8]">
                                          和平
                                        </span>
                                        <button
                                          type="button"
                                          onClick={() => onDeclareWar(enemy.id)}
                                          className="cursor-pointer border border-[#b91c1c] bg-[#4a1c19] px-2 py-0.5 text-[10px] font-bold text-[#fca5a5] hover:bg-[#6b2621]"
                                        >
                                          開戦布告
                                        </button>
                                      </>
                                    )}
                                  </div>
                                </div>
                                {isProposingHere && activeWar && (
                                  <div className="flex flex-wrap items-center gap-1.5 border-t border-[#342f26] pt-1.5 text-[10px]">
                                    <label className="flex items-center gap-1 text-[#cfc7b8]">
                                      <span>停戦日数</span>
                                      <input
                                        type="number"
                                        min={3}
                                        max={10}
                                        value={peaceTruceDays}
                                        onChange={(e) =>
                                          setPeaceTruceDays(
                                            Math.max(3, Math.min(10, Number(e.target.value) || 5))
                                          )
                                        }
                                        className="w-10 border border-[#4a4134] bg-[#151310] px-1 py-0.5 text-center text-[#f7f1e3] tabular-nums"
                                      />
                                    </label>
                                    <select
                                      value={peaceTributeRes}
                                      onChange={(e) =>
                                        setPeaceTributeRes(e.target.value as ResourceKey | '')
                                      }
                                      className="border border-[#4a4134] bg-[#151310] px-1 py-0.5 text-[#e8e0cf]"
                                    >
                                      <option value="">貢物なし</option>
                                      <option value="gold">金</option>
                                      <option value="food">食糧</option>
                                      <option value="wood">木</option>
                                      <option value="stone">石</option>
                                    </select>
                                    {peaceTributeRes && (
                                      <input
                                        type="number"
                                        min={10}
                                        max={500}
                                        step={10}
                                        value={peaceTributeAmt || 50}
                                        onChange={(e) =>
                                          setPeaceTributeAmt(Math.max(0, Number(e.target.value) || 0))
                                        }
                                        className="w-14 border border-[#4a4134] bg-[#151310] px-1 py-0.5 text-center text-[#f7f1e3] tabular-nums"
                                      />
                                    )}
                                    <button
                                      type="button"
                                      onClick={() => {
                                        onProposePeace(
                                          enemy.id,
                                          peaceTruceDays,
                                          peaceTributeRes ? (peaceTributeRes as ResourceKey) : null,
                                          peaceTributeRes ? peaceTributeAmt || 50 : 0
                                        );
                                        setPeaceTargetId(null);
                                      }}
                                      className="cursor-pointer border border-[#5cc997] bg-[#1f5940] px-2 py-0.5 font-bold text-white"
                                    >
                                      送信
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => {
                                        onRuleProposePeace(enemy.id);
                                        setPeaceTargetId(null);
                                      }}
                                      className="cursor-pointer border border-[#d4af6a] bg-[#362f1f] px-2 py-0.5 font-bold text-[#f5e7c4]"
                                    >
                                      条件講和
                                    </button>
                                  </div>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    </>
                  );
                })()}
              </div>
            )}

            {/* 4. 外交・交易パネル（Ver.0.34） */}
            {activeTab === 'diplomacy' && (
              <div className="game-scroll flex max-h-[340px] flex-col gap-3 overflow-y-auto p-3.5">
                {/* 自国特産＆交易概況 */}
                <div className="flex flex-wrap items-center justify-between gap-2 border border-[#4a3e2b] bg-[#241f18] px-3 py-2 text-[11px]">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="border border-[#9b7e46] bg-[#362b1a] px-2 py-0.5 font-bold text-[#f5cb5c]">
                      自国特産：{snap.playerSpecialty?.title ?? '水郷の穀倉'}
                    </span>
                    <span className="text-[#d6cbb6]">
                      余剰：{RESOURCE_KEY_JP[snap.playerSpecialty?.surplusResource ?? 'food']} ／ 不足：
                      {RESOURCE_KEY_JP[snap.playerSpecialty?.scarceResource ?? 'stone']}
                    </span>
                  </div>
                  <div className="flex items-center gap-3 text-[11px] text-[#e5dcc9]">
                    <span className="flex items-center gap-1">
                      <Coins className="h-3.5 w-3.5 text-[#f5cb5c]" />
                      往来中の商隊：<strong className="text-[#f5cb5c]">{snap.activeCaravanCount ?? 0}</strong>隊
                    </span>
                    <span className="text-[10px] text-[#a9a08f]">
                      ※相手国の不足資源を贈ると好感度が大きく上昇
                    </span>
                  </div>
                </div>

                {/* 各国カード一覧 */}
                {(snap.diplomacy ?? []).length === 0 ? (
                  <div className="border border-[#433b2e] bg-[#1b1814]/80 px-4 py-5 text-center text-[11px] text-[#cfc7b8]">
                    首都（宮廷）を配置すると周辺諸国が出現し、交易協定・即時取引・贈物・不可侵・同盟・朝貢要求および開戦事由の確認ができるようになります。
                  </div>
                ) : (
                <div className="grid grid-cols-1 gap-2.5 md:grid-cols-2">
                  {(snap.diplomacy ?? []).map((row) => {
                    const stanceColor =
                      row.stance === '同盟'
                        ? 'border-[#22c55e] bg-[#143322] text-[#86efac]'
                        : row.stance === '友好'
                          ? 'border-[#38bdf8] bg-[#102938] text-[#7dd3fc]'
                          : row.stance === '宿敵'
                            ? 'border-[#ef4444] bg-[#3f1212] text-[#fca5a5]'
                            : row.stance === '警戒'
                              ? 'border-[#f59e0b] bg-[#362410] text-[#fcd34d]'
                              : 'border-[#6b6152] bg-[#2a2620] text-[#dfd7c8]';
                    const topPlayerCb = row.playerReasonsAgainstThem[0];
                    const topTheirCb = row.theirReasonsAgainstPlayer[0];
                    const severityBadge = (sev: string) =>
                      sev === 'inevitable'
                        ? 'bg-[#7f1d1d] text-[#fecaca]'
                        : sev === 'strategic'
                          ? 'bg-[#78350f] text-[#fde68a]'
                          : sev === 'opportunistic'
                            ? 'bg-[#4c1d95] text-[#ddd6fe]'
                            : 'bg-[#374151] text-[#d1d5db]';
                    return (
                      <div
                        key={row.nationId}
                        className={`flex flex-col gap-2 border p-2.5 text-[11px] ${
                          row.defeated
                            ? 'border-[#332e26] bg-[#191714] opacity-55'
                            : row.atWar
                              ? 'border-[#9e3028] bg-[#281614]'
                              : 'border-[#433b2e] bg-[#221f1a]'
                        }`}
                      >
                        {/* 国名・関係・時代 */}
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex min-w-0 items-center gap-2">
                            <span
                              className="inline-block h-3 w-3 shrink-0"
                              style={{ backgroundColor: row.borderColor }}
                            />
                            <span className="truncate font-bold text-[#f7f1e3]">{row.name}</span>
                            <span className="text-[10px] text-[#b4aa98]">
                              {getEraDef(row.era).name}・{row.personality}
                            </span>
                          </div>
                          <div className="flex shrink-0 items-center gap-1.5">
                            {row.defeated ? (
                              <span className="border border-[#5c5346] bg-[#26221c] px-1.5 py-0.5 text-[10px] text-[#9b9282]">
                                滅亡
                              </span>
                            ) : (
                              <>
                                <span className={`border px-1.5 py-0.5 text-[10px] font-bold ${stanceColor}`}>
                                  {row.atWar ? '交戦中' : row.stance}
                                </span>
                                <span className="font-bold tabular-nums text-[#e5dcc9]">
                                  {row.score >= 0 ? `+${row.score}` : row.score}
                                </span>
                              </>
                            )}
                          </div>
                        </div>

                        {!row.defeated && (
                          <>
                            {/* 特産・条約状態 */}
                            <div className="flex flex-wrap items-center gap-1.5 text-[10px] text-[#cfc7b8]">
                              <span className="border border-[#473f31] bg-[#1b1814] px-1.5 py-0.5">
                                {row.specialty.title}（余:{RESOURCE_KEY_JP[row.specialty.surplusResource]} / 要:{RESOURCE_KEY_JP[row.specialty.scarceResource]}）
                              </span>
                              {row.tradeActive && (
                                <span className="border border-[#8a6d2b] bg-[#332812] px-1.5 py-0.5 font-bold text-[#fde047]">
                                  交易中（商隊{row.activeCaravanCount}）
                                </span>
                              )}
                              {row.allianceActive && (
                                <span className="border border-[#2e7d52] bg-[#143022] px-1.5 py-0.5 font-bold text-[#86efac]">
                                  同盟
                                </span>
                              )}
                              {row.nonAggressionRemDays > 0 && (
                                <span className="border border-[#2d6d8e] bg-[#112735] px-1.5 py-0.5 text-[#7dd3fc]">
                                  不可侵 残{row.nonAggressionRemDays}日
                                </span>
                              )}
                              {row.atTruce && (
                                <span className="border border-[#6b6152] bg-[#2a2620] px-1.5 py-0.5 text-[#e5dcc9]">
                                  停戦 残{row.truceRemDays}日
                                </span>
                              )}
                            </div>

                            {/* 開戦事由（相手からの危機＋自国の大義） */}
                            <div className="flex flex-col gap-1 border border-[#342e24] bg-[#181612] px-2 py-1.5 text-[10px]">
                              <div className="flex items-center gap-1.5">
                                <span className="shrink-0 font-bold text-[#fca5a5]">相手の思惑：</span>
                                {topTheirCb ? (
                                  <span className="truncate text-[#e6d5d3]" title={topTheirCb.detail}>
                                    <span className={`mr-1 px-1 py-0.2 font-bold ${severityBadge(topTheirCb.severity)}`}>
                                      {topTheirCb.severityLabel}
                                    </span>
                                    {topTheirCb.label}
                                  </span>
                                ) : (
                                  <span className="text-[#8e8575]">目立った敵意なし</span>
                                )}
                              </div>
                              <div className="flex items-center gap-1.5">
                                <span className="shrink-0 font-bold text-[#fcd34d]">自国の大義：</span>
                                {topPlayerCb ? (
                                  <span className="truncate text-[#efe5cf]" title={topPlayerCb.detail}>
                                    <span className={`mr-1 px-1 py-0.2 font-bold ${severityBadge(topPlayerCb.severity)}`}>
                                      {topPlayerCb.severityLabel}
                                    </span>
                                    {topPlayerCb.label}
                                  </span>
                                ) : (
                                  <span className="text-[#8e8575]">大義なし（朝貢要求等で名分作成可）</span>
                                )}
                              </div>
                            </div>

                            {/* 外交・交易アクションボタン */}
                            <div className="flex flex-wrap gap-1.5">
                              {!row.atWar ? (
                                <>
                                  <button
                                    type="button"
                                    onClick={() => onToggleTradePact?.(row.nationId)}
                                    className={`cursor-pointer border px-2 py-1 text-[10px] font-bold transition-colors ${
                                      row.tradeActive
                                        ? 'border-[#b79443] bg-[#3f3114] text-[#fde047] hover:bg-[#52401a]'
                                        : 'border-[#5a4e3a] bg-[#2a251d] text-[#efe5cf] hover:border-[#d4af6a]'
                                    }`}
                                  >
                                    {row.tradeActive ? '交易解約' : '交易協定'}
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => onExecuteSpotTrade?.(row.nationId)}
                                    title={`${RESOURCE_KEY_JP[row.spotTradeOfferResource]}${row.spotTradeOfferAmount}を渡し、${RESOURCE_KEY_JP[row.spotTradeReceiveResource]}${row.spotTradeReceiveAmount}を受取`}
                                    className="cursor-pointer border border-[#5a4e3a] bg-[#2a251d] px-2 py-1 text-[10px] font-bold text-[#f5cb5c] hover:border-[#d4af6a]"
                                  >
                                    即時取引({RESOURCE_KEY_JP[row.spotTradeOfferResource]}{row.spotTradeOfferAmount}→{RESOURCE_KEY_JP[row.spotTradeReceiveResource]}{row.spotTradeReceiveAmount})
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      onSendDiplomaticGift?.(row.nationId, row.specialty.scarceResource)
                                    }
                                    className="cursor-pointer border border-[#3d7a5e] bg-[#173025] px-2 py-1 text-[10px] font-bold text-[#a7f3d0] hover:bg-[#1f4233]"
                                  >
                                    贈物({RESOURCE_KEY_JP[row.specialty.scarceResource]}40)
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => onProposeNonAggression?.(row.nationId)}
                                    className="cursor-pointer border border-[#356c8a] bg-[#132936] px-2 py-1 text-[10px] font-bold text-[#bae6fd] hover:bg-[#1a394b]"
                                  >
                                    不可侵
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => onProposeAlliance?.(row.nationId)}
                                    className="cursor-pointer border border-[#3b8252] bg-[#163622] px-2 py-1 text-[10px] font-bold text-[#bbf7d0] hover:bg-[#1e4a2f]"
                                  >
                                    {row.allianceActive ? '同盟解消' : '同盟締結'}
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => onDemandTribute?.(row.nationId)}
                                    className="cursor-pointer border border-[#8f5c2a] bg-[#362211] px-2 py-1 text-[10px] font-bold text-[#fed7aa] hover:bg-[#4a2e17]"
                                  >
                                    朝貢要求
                                  </button>
                                  <button
                                    type="button"
                                    disabled={row.atTruce}
                                    onClick={() =>
                                      onDeclareWar(
                                        row.nationId,
                                        topPlayerCb
                                          ? `【${topPlayerCb.severityLabel}】${topPlayerCb.label}`
                                          : undefined
                                      )
                                    }
                                    className="cursor-pointer border border-[#9e3028] bg-[#451411] px-2 py-1 text-[10px] font-bold text-[#fecaca] hover:bg-[#5e1b17] disabled:cursor-not-allowed disabled:opacity-40"
                                  >
                                    開戦布告
                                  </button>
                                </>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => onRuleProposePeace(row.nationId)}
                                  className="cursor-pointer border border-[#4f9f7b] bg-[#183d2e] px-3 py-1 text-[10px] font-bold text-[#bbf7d0] hover:bg-[#225440]"
                                >
                                  講和を申し入れる
                                </button>
                              )}
                            </div>
                          </>
                        )}
                      </div>
                    );
                  })}
                </div>
                )}
              </div>
            )}

            {/* 5. レポートパネル */}
            {activeTab === 'report' && (
              <div className="game-scroll flex max-h-[300px] flex-col gap-4 overflow-y-auto p-4">
                {/* 残存国の一覧（仕様書6） */}
                <div>
                  <div className="mb-2 flex items-center justify-between gap-2">
                    <h3 className="text-xs font-bold text-[#d4af6a]">
                      各国状況（生存 {snap.nationReports.filter((n) => !n.defeated).length} /{' '}
                      {snap.nationReports.length}）
                    </h3>
                    <button
                      type="button"
                      onClick={() => {
                        gameAudio.play('ui_confirm', 'GameHUD.tsx（デバッグ表示切替）');
                        setShowNationDebug((v) => !v);
                      }}
                      className={`flex cursor-pointer items-center gap-1 border px-2 py-0.5 text-[10px] font-bold transition-colors ${
                        showNationDebug
                          ? 'border-[#d4af6a] bg-[#362f1f] text-[#f5cb5c]'
                          : 'border-[#4a4134] bg-[#24211c] text-[#b4aa98] hover:border-[#8f7a53] hover:text-white'
                      }`}
                    >
                      <Bug className="h-3 w-3" />
                      <span>デバッグ表示</span>
                    </button>
                  </div>
                  <div className="overflow-x-auto border border-[#3a342a] bg-[#24211c]">
                    <table className="w-full min-w-[520px] border-collapse text-left text-[11px]">
                      <thead>
                        <tr className="border-b border-[#3a342a] bg-[#1b1915] text-[#b4aa98]">
                          <th className="px-2 py-1.5 font-bold">順位</th>
                          <th className="px-2.5 py-1.5 font-bold">国名</th>
                          <th className="px-2 py-1.5 font-bold">時代</th>
                          <th className="px-2.5 py-1.5 text-right font-bold">覇権</th>
                          <th className="px-2.5 py-1.5 text-right font-bold">領土</th>
                          <th className="px-2.5 py-1.5 text-right font-bold">人口</th>
                          <th className="px-2.5 py-1.5 text-right font-bold">兵力</th>
                          <th className="px-2.5 py-1.5 font-bold">外交・指揮官</th>
                          {showNationDebug && (
                            <>
                              <th className="px-2.5 py-1.5 font-bold">個性</th>
                              <th className="px-2.5 py-1.5 text-right font-bold">資源（金/食/木/石）</th>
                              <th className="px-2.5 py-1.5 font-bold">直近の行動</th>
                              <th className="px-2.5 py-1.5 font-bold">AI計画順（残り）</th>
                              <th className="px-2.5 py-1.5 font-bold">思考・開戦条件</th>
                              <th className="px-2.5 py-1.5 font-bold">AI理由</th>
                            </>
                          )}
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#332e26]">
                        {[...snap.nationReports]
                          .sort((a, b) => {
                            if (a.defeated !== b.defeated) return a.defeated ? 1 : -1;
                            return (b.civScore ?? 0) - (a.civScore ?? 0);
                          })
                          .map((nr, rankIdx) => {
                            const nEra = getEraDef(nr.era ?? 0);
                            return (
                          <tr
                            key={nr.id}
                            className={nr.defeated ? 'opacity-45' : ''}
                          >
                            <td className="px-2 py-1.5 font-bold text-[#d4af6a] tabular-nums">
                              #{rankIdx + 1}
                            </td>
                            <td className="px-2.5 py-1.5">
                              <div className="flex items-center gap-1.5">
                                <span
                                  className="inline-block h-2.5 w-2.5 shrink-0"
                                  style={{ backgroundColor: nr.borderColor }}
                                />
                                <span className="font-bold text-[#f3efe6]">{nr.name}</span>
                                {nr.isPlayer && (
                                  <span className="text-[10px] text-[#7fd17c]">（自国）</span>
                                )}
                                {nr.defeated && (
                                  <span className="text-[10px] font-bold text-[#f07c70]">滅亡</span>
                                )}
                              </div>
                            </td>
                            <td className="whitespace-nowrap px-2 py-1.5 font-bold" style={{ color: nEra.accentHex }}>
                              {nEra.numeral} {nEra.shortName}
                            </td>
                            <td
                              className="px-2.5 py-1.5 text-right font-bold tabular-nums text-[#fde047]"
                              title={`軍事:${nr.militaryPower ?? 0} / 内政:${nr.economyScore ?? 0} / 方針:${nr.eraPolicyCount ?? 0}`}
                            >
                              {nr.civScore ?? 0}
                            </td>
                            <td className="px-2.5 py-1.5 text-right tabular-nums text-[#e8e0cf]">
                              {nr.territoryTiles}マス
                            </td>
                            <td className="px-2.5 py-1.5 text-right tabular-nums text-[#e8e0cf]">
                              {nr.population}人
                            </td>
                            <td className="px-2.5 py-1.5 text-right tabular-nums text-[#f5cb5c]">
                              {nr.soldiers}人
                            </td>
                            <td className="whitespace-nowrap px-2.5 py-1.5 text-[10px]">
                              <div className="flex flex-wrap items-center gap-1">
                                {(nr.commanderName || nr.commanderTrait) && (
                                  <span
                                    className="text-[#d4af6a]"
                                    title={nr.personalitySummary ?? ''}
                                  >
                                    {nr.commanderName ?? '指揮官'}
                                    {nr.commanderTrait ? `・${nr.commanderTrait}` : ''}
                                  </span>
                                )}
                                {!nr.isPlayer && nr.personalityWarStyle && (
                                  <span className="border border-[#524634] bg-[#2a241b] px-1 py-0.5 text-[9px] text-[#f5e7c4]">
                                    {nr.personalityWarStyle === 'aggressive' ? '好戦' : '防衛'}/
                                    {nr.personalityFocus === 'military' ? '軍備' : '経済'}/
                                    {nr.personalityEmphasis === 'quantity' ? '兵数' : '質'}
                                  </span>
                                )}
                                {!nr.isPlayer && nr.weaponLevels && (
                                  <span className="text-[9px] text-[#b8b0a0] tabular-nums">
                                    槍{nr.weaponLevels.spear}/刀{nr.weaponLevels.sword}/弓{nr.weaponLevels.bow}
                                  </span>
                                )}
                                {nr.aiAtWarWithIds && nr.aiAtWarWithIds.length > 0 && (
                                  <span className="border border-[#9e3a32] bg-[#3a1916] px-1 py-0.5 font-bold text-[#fca5a5]">
                                    交戦{nr.aiAtWarWithIds.length}
                                  </span>
                                )}
                                {nr.aiTruceWithIds && nr.aiTruceWithIds.length > 0 && (
                                  <span className="border border-[#4a6280] bg-[#1a2533] px-1 py-0.5 font-bold text-[#a9cef5]">
                                    停戦{nr.aiTruceWithIds.length}
                                  </span>
                                )}
                              </div>
                            </td>
                            {showNationDebug && (
                              <>
                                <td className="whitespace-nowrap px-2.5 py-1.5 text-[#d4af6a]">
                                  {nr.isPlayer ? '—' : nr.personality ?? '—'}
                                </td>
                                <td className="whitespace-nowrap px-2.5 py-1.5 text-right tabular-nums text-[#cfc7b8]">
                                  {nr.resources.gold}/{nr.resources.food}/{nr.resources.wood}/
                                  {nr.resources.stone}
                                </td>
                                <td className="max-w-[140px] truncate px-2.5 py-1.5 text-[#a9c7e8]">
                                  {nr.lastActionText || '—'}
                                </td>
                                <td
                                  className="max-w-[220px] truncate px-2.5 py-1.5 text-[#9bc3ee]"
                                  title={nr.aiActionQueueLabels?.join(' → ') ?? ''}
                                >
                                  {nr.isPlayer
                                    ? '—'
                                    : nr.aiActionQueueLabels && nr.aiActionQueueLabels.length > 0
                                      ? nr.aiActionQueueLabels.join(' → ')
                                      : nr.aiPlannedActionLabel || '—'}
                                </td>
                                <td
                                  className="max-w-[240px] truncate px-2.5 py-1.5 text-[#e8dfcb]"
                                  title={[
                                    nr.aiThought ?? '',
                                    ...(nr.aiWarConditionTexts ?? []),
                                  ]
                                    .filter(Boolean)
                                    .join(' / ')}
                                >
                                  {nr.isPlayer
                                    ? '—'
                                    : [
                                        nr.aiThought,
                                        nr.aiWarConditionTexts?.join(' / '),
                                      ]
                                        .filter(Boolean)
                                        .join(' ｜ ') || '—'}
                                </td>
                                <td
                                  className="max-w-[200px] truncate px-2.5 py-1.5 text-[#d6cebf]"
                                  title={nr.aiReason ?? ''}
                                >
                                  {nr.isPlayer ? '—' : nr.aiReason || '—'}
                                </td>
                              </>
                            )}
                          </tr>
                            );
                          })}
                      </tbody>
                    </table>
                  </div>

                  {/* === 仕様書9：戦記（年代記） === */}
                  <div className="mt-3">
                    <h4 className="mb-1.5 text-xs font-bold text-[#d4af6a]">
                      戦記（年代記 {snap.chronicle.length}件）
                    </h4>
                    {snap.chronicle.length === 0 ? (
                      <div className="border border-[#3a342a] bg-[#24211c] px-3 py-2 text-[11px] text-[#9e9585]">
                        まだ開戦・決戦・略奪・講和の記録はありません。
                      </div>
                    ) : (
                      <div className="game-scroll max-h-36 overflow-y-auto border border-[#3a342a] bg-[#24211c]">
                        <ul className="divide-y divide-[#332e26] text-[11px]">
                          {snap.chronicle.map((item) => (
                            <li key={item.id} className="flex flex-wrap items-center gap-2 px-2.5 py-1.5">
                              <span className="shrink-0 font-mono text-[10px] text-[#a89f8e] tabular-nums">
                                {item.inGameDateText}
                              </span>
                              <span
                                className="shrink-0 border border-[#4a4134] bg-[#1a1815] px-1.5 py-0.5 text-[9px] font-bold"
                                style={{ color: item.accentColor ?? '#f5cb5c' }}
                              >
                                {item.kind}
                              </span>
                              <span className="text-[#ece4d3]">{item.message}</span>
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}
                  </div>
                  {showNationDebug && (
                    <div className="mt-3">
                      <h4 className="mb-1.5 text-[11px] font-bold text-[#d4af6a]">
                        閉じ込め・進入不可の自動転送記録（最新 {snap.rescueLogs.length}件）
                      </h4>
                      {snap.rescueLogs.length === 0 ? (
                        <div className="border border-[#3a342a] bg-[#24211c] px-3 py-2 text-[11px] text-[#9e9585]">
                          まだ転送は発生していません
                        </div>
                      ) : (
                        <div className="max-h-36 overflow-y-auto border border-[#3a342a] bg-[#24211c]">
                          <table className="w-full border-collapse text-left text-[10px]">
                            <thead>
                              <tr className="border-b border-[#3a342a] bg-[#1b1915] text-[#b4aa98]">
                                <th className="px-2 py-1 font-bold">時刻</th>
                                <th className="px-2 py-1 font-bold">国・人物</th>
                                <th className="px-2 py-1 font-bold">理由</th>
                                <th className="px-2 py-1 text-right font-bold">転送座標</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-[#332e26]">
                              {snap.rescueLogs.map((log) => (
                                <tr key={log.id}>
                                  <td className="whitespace-nowrap px-2 py-1 text-[#cfc7b8] tabular-nums">
                                    {log.timeText}
                                  </td>
                                  <td className="px-2 py-1 font-bold text-[#f3efe6]">
                                    {log.nationName} · {log.citizenName}
                                  </td>
                                  <td className="px-2 py-1 text-[#f07c70]">{log.reason}</td>
                                  <td className="whitespace-nowrap px-2 py-1 text-right text-[#a9c7e8] tabular-nums">
                                    ({log.fromX},{log.fromZ}) → ({log.toX},{log.toZ})
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      )}
                    </div>
                  )}
                </div>

                <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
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
                                  <div key={idx} className="flex items-center justify-between text-[11px] tabular-nums">
                                    <span className="text-[#c5bcac]">{s.label}</span>
                                    <span className={s.amountPerDay >= 0 ? 'text-[#89d686]' : 'text-[#f08b80]'}>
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
                          <div key={c.id} className="border border-[#3a342a] bg-[#24211c] p-2.5">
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
              </div>
            )}
          </section>
        )}

        {/* 下部アイコンバー（5つ：建築・職業・軍事行動・外交・交易・レポート） */}
        <footer
          className="ui-panel era-ornate-panel pointer-events-auto mb-2.5 flex items-center gap-1.5 p-1.5"
          data-ui-block="true"
          onPointerDown={(e) => e.stopPropagation()}
          onTouchStart={(e) => e.stopPropagation()}
          onWheel={(e) => e.stopPropagation()}
        >
          {(
            [
              { id: 'build', label: '建築', Icon: Hammer },
              { id: 'jobs', label: '職業', Icon: Users },
              { id: 'military', label: '軍事行動', Icon: Swords },
              { id: 'diplomacy', label: '外交・交易', Icon: Scale },
              { id: 'report', label: 'レポート', Icon: BarChart3 },
            ] as const
          ).map(({ id, label, Icon }) => {
            const active = activeTab === id;
            const guideBottomHighlight = guideHighlight?.bottomTab === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => toggleTab(id)}
                className={`flex h-12 min-w-[60px] cursor-pointer flex-col items-center justify-center gap-0.5 px-2 text-[11px] font-bold transition-all sm:min-w-[80px] sm:px-3 ${
                  guideBottomHighlight
                    ? 'border-2 border-[#ef4444] ring-2 ring-[#ef4444] bg-[#3b1f1c] text-[#fffaf0] shadow-[0_0_14px_rgba(239,68,68,0.85)]'
                    : active
                      ? 'era-dock-active text-[#fffaf0]'
                      : 'border border-transparent bg-black/30 text-[#dfd7c8] hover:border-white/20 hover:bg-white/10 hover:text-white'
                }`}
              >
                <Icon className="h-4 w-4" />
                <span className="whitespace-nowrap">{label}</span>
              </button>
            );
          })}
        </footer>

        {!showPerfOverlay && (
          <div className="pointer-events-none fixed right-3 bottom-3 hidden text-[10px] font-medium text-[#f3efe6]/80 drop-shadow-[0_1px_2px_rgba(0,0,0,0.9)] xl:block">
            移動 WASD・右ドラッグ ／ 回転 Q・E ／ 建物回転 R ／ 拡縮 ホイール ／ 速度 Space・1-5
          </div>
        )}
      </div>
      )}

      {/* === 新規ゲーム開始時の案内（市民の会話・UI強調・建設＆職業誘導） === */}
      {snap.showOpeningGuide && !snap.defeat && !snap.victory && (
        <OpeningGuide
          snap={snap}
          onDismiss={onDismissOpeningGuide}
          onSetOverlayPaused={setGuidePausesTime}
          onGuideHideBottomChange={setGuideHidesBottom}
          onGuideHighlightChange={setGuideHighlight}
          onSetSpeed={onSetSpeed}
        />
      )}

      {/* === 勝利画面 === */}
      {snap.victory && (
        <div className="ui-panel pointer-events-auto fixed inset-0 z-50 flex items-center justify-center bg-black/68 px-4">
          <div className="flex w-full max-w-md flex-col items-center border-2 border-[#d4af6a] bg-[#1e1b16]/98 px-8 py-9 text-center shadow-[0_24px_60px_rgba(0,0,0,0.8)]">
            <h2 className="font-display text-4xl font-black tracking-[0.18em] text-[#f5cb5c]">
              天下統一
            </h2>
            <p className="mt-3 text-sm leading-relaxed text-[#e9e1d0]">
              自国以外のすべての国が滅亡しました！
              <br />
              （達成：{snap.year}年 {snap.month}月 {snap.day}日）
            </p>
            <button
              type="button"
              onClick={onReturnTitle}
              className="mc-btn mc-btn-primary mt-7 h-12 w-full cursor-pointer text-base font-bold tracking-[0.12em] text-[#fffaf0]"
            >
              タイトルへ戻る
            </button>
          </div>
        </div>
      )}

      {/* === 敗北画面 === */}
      {snap.defeat && (
        <div className="ui-panel pointer-events-auto fixed inset-0 z-50 flex items-center justify-center bg-black/74 px-4">
          <div className="flex w-full max-w-md flex-col items-center border-2 border-[#b91c1c] bg-[#1e1413]/98 px-8 py-9 text-center shadow-[0_24px_60px_rgba(0,0,0,0.85)]">
            <h2 className="font-display text-4xl font-black tracking-[0.18em] text-[#f87171]">
              敗北
            </h2>
            <p className="mt-3 text-sm leading-relaxed text-[#f1dedb]">
              自国の宮廷が陥落し、国は滅亡しました。
              <br />
              （{snap.year}年 {snap.month}月 {snap.day}日）
            </p>
            <div className="mt-7 flex w-full flex-col gap-2.5">
              <button
                type="button"
                onClick={() => {
                  gameAudio.play('ui_confirm', 'GameHUD.tsx（敗北画面ロード開く）');
                  setDefeatLoadOpen(true);
                }}
                className="mc-btn h-11 w-full cursor-pointer border border-[#d4af6a] bg-[#362f1f] text-sm font-bold tracking-[0.1em] text-[#fffaf0] hover:bg-[#463d28]"
              >
                ロード
              </button>
              <button
                type="button"
                onClick={onReturnTitle}
                className="mc-btn mc-btn-primary h-11 w-full cursor-pointer text-sm font-bold tracking-[0.1em] text-[#fffaf0]"
              >
                タイトルへ戻る
              </button>
            </div>
          </div>
        </div>
      )}

      {defeatLoadOpen && (
        <SaveLoadModal
          mode="load"
          onClose={() => {
            gameAudio.play('ui_cancel', 'GameHUD.tsx（敗北画面ロード閉じる）');
            setDefeatLoadOpen(false);
          }}
          onImportSave={(data) => {
            setDefeatLoadOpen(false);
            onImportSave(data);
          }}
        />
      )}

      {/* ver.0.33：工房／鍛冶屋「研究」画面（6時代・時代上限ロック・即時完了対応） */}
      <ResearchModal
        open={researchModalOpen}
        nationEra={(snap.era ?? 0) as EraIndex}
        weaponResearch={snap.weaponResearch}
        resources={snap.resources}
        boostCooldownRemainingHours={snap.boostCooldownRemainingHours ?? 0}
        onStartResearch={onStartWeaponResearch}
        onBoostResearch={(useFree) => {
          onBoostTask?.('research', '', useFree);
        }}
        onClose={() => setResearchModalOpen(false)}
      />

      {/* ver.0.33：時代進化年表＆文明恩恵モーダル [T] */}
      {(() => {
        const capInfo = eraModalOpen ? engineRef.current?.getPlayerCapitalUpgradeInfo() : null;
        return (
          <EraRoadmapModal
            open={eraModalOpen}
            currentEra={(snap.era ?? 0) as EraIndex}
            eraPolicies={(snap.eraPolicies ?? {}) as Partial<Record<EraIndex, string>>}
            resources={snap.resources}
            capitalBuildingId={capInfo?.id}
            upgradingToEra={capInfo?.upgradingToEra}
            upgradeRemainingHours={capInfo?.upgradeRemainingHours}
            upgradeTotalHours={capInfo?.upgradeTotalHours}
            canUpgradeEra={Boolean(capInfo?.canUpgradeEra)}
            onUpgradeCapital={(capId) => {
              if (onUpgradeBuilding) {
                onUpgradeBuilding(capId);
              } else {
                engineRef.current?.upgradePlayerCapital();
              }
            }}
            onClose={() => setEraModalOpen(false)}
          />
        );
      })()}

      {/* ver.0.33：時代進化時の国家方針選択モーダル */}
      <PolicyChoiceModal
        open={policyModalOpen}
        era={pendingPolicyEra}
        onChoosePolicy={(era, polId) => {
          onChooseEraPolicy?.(era, polId);
        }}
        onDefer={() => {
          if (pendingPolicyEra !== null) {
            setPolicyDismissedEra(pendingPolicyEra);
          }
        }}
      />

      {/* ver.0.30：研究完了の黄色アイコン付き鍛冶屋を開いたときの祝福モーダル */}
      <ResearchRevealModal
        reveal={snap.researchRevealModal ?? null}
        onClose={() => engineRef.current?.closeResearchRevealModal()}
      />

      {/* ver.0.32：達成祝福バナー（時代進化・建物強化・研究完了） */}
      {snap.achievementBanner && (
        <div
          key={snap.achievementBanner.id}
          role="status"
          aria-live="polite"
          onClick={() => onDismissAchievementBanner?.()}
          className="pointer-events-auto fixed left-1/2 top-20 z-[85] -translate-x-1/2 cursor-pointer border-2 border-[#fde047] bg-gradient-to-r from-[#3a1612]/96 via-[#2a1a0e]/96 to-[#3a1612]/96 px-6 py-3 text-center shadow-[0_0_32px_rgba(250,204,21,0.45)] transition-transform"
        >
          <div className="text-[10px] font-bold tracking-[0.28em] text-[#fde047]">達成</div>
          <div className="mt-0.5 text-lg font-black tracking-wider text-[#fff9db] sm:text-xl">
            {snap.achievementBanner.title}
          </div>
          <div className="mt-0.5 text-xs text-[#f3e5c3]">{snap.achievementBanner.subtitle}</div>
        </div>
      )}
    </div>
  );
};

import React, { useEffect, useState } from 'react';
import {
  ChevronDown,
  ChevronRight,
  Crosshair,
  Download,
  FastForward,
  RotateCcw,
  Shield,
  Trash2,
  Upload,
  UserPlus,
  Wrench,
  X,
} from 'lucide-react';
import {
  CHEAT_CATEGORIES,
  CHEAT_PARAM_DEFS,
  type CheatCategoryId,
  type CheatFlags,
  type CheatNumericKey,
  type CheatScope,
  type CheatStateSnapshot,
  type CheatToolKind,
} from '../game/cheatConfig';
import { GAME_CONFIG, type ResourceKey, type WeaponType } from '../game/config';
import type { GameSnapshot } from '../game/types';

interface CheatModalProps {
  open: boolean;
  snap: GameSnapshot;
  showPerfOverlay: boolean;
  getCheatState: () => CheatStateSnapshot;
  onUpdateValue: (key: CheatNumericKey, value: number, scope: CheatScope) => void;
  onResetValue: (key: CheatNumericKey, scope: CheatScope) => void;
  onResetAll: () => void;
  onUpdateFlag: <K extends keyof CheatFlags>(key: K, value: CheatFlags[K]) => void;
  onSetTool: (tool: CheatToolKind) => void;
  onSetSpawnConfig: (nationId: number, weapon: WeaponType) => void;
  onSetResource: (key: ResourceKey, amount: number, scope: CheatScope) => void;
  onDeclareWar: (a: number, b: number) => void;
  onMakePeace: (a: number, b: number) => void;
  onStepTime: (hours: number) => void;
  onTogglePerf: (show: boolean) => void;
  onExportJson: () => string;
  onImportJson: (raw: string) => boolean;
  onDisableCheatUi: () => void;
  onClose: () => void;
}

const SCOPE_LABELS: Record<CheatScope, string> = {
  all: '全体',
  self: '自国',
  other: '他国',
};

const RESOURCE_LABELS: Record<ResourceKey, string> = {
  gold: '金銭',
  food: '食糧',
  wood: '木材',
  stone: '石材',
};

export const CheatModal: React.FC<CheatModalProps> = ({
  open,
  snap,
  showPerfOverlay,
  getCheatState,
  onUpdateValue,
  onResetValue,
  onResetAll,
  onUpdateFlag,
  onSetTool,
  onSetSpawnConfig,
  onSetResource,
  onDeclareWar,
  onMakePeace,
  onStepTime,
  onTogglePerf,
  onExportJson,
  onImportJson,
  onDisableCheatUi,
  onClose,
}) => {
  const [scope, setScope] = useState<CheatScope>('all');
  const [expanded, setExpanded] = useState<Record<CheatCategoryId, boolean>>({
    time: true,
    resource: false,
    human: false,
    building: false,
    military: false,
    market: false,
    enemy: false,
    display: false,
    special: true,
  });
  const [cheatState, setCheatState] = useState<CheatStateSnapshot>(() => getCheatState());
  const [resKey, setResKey] = useState<ResourceKey>('wood');
  const [resAmount, setResAmount] = useState<number>(500);
  const [spawnNation, setSpawnNation] = useState<number>(0);
  const [spawnWeapon, setSpawnWeapon] = useState<WeaponType>('sword');
  const [unitPreviewLevel, setUnitPreviewLevel] = useState<1 | 2 | 3 | 4 | 5 | 6>(1);
  const [jsonText, setJsonText] = useState('');
  const [jsonMsg, setJsonMsg] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setCheatState(getCheatState());
      setJsonMsg(null);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  const toggleCat = (id: CheatCategoryId) => {
    setExpanded((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const handleParamChange = (key: CheatNumericKey, val: number) => {
    if (!Number.isFinite(val)) return;
    onUpdateValue(key, val, scope);
    setCheatState(getCheatState());
  };

  const handleParamReset = (key: CheatNumericKey) => {
    onResetValue(key, scope);
    setCheatState(getCheatState());
  };

  const handleFlagToggle = <K extends keyof CheatFlags>(key: K, next: CheatFlags[K]) => {
    onUpdateFlag(key, next);
    setCheatState(getCheatState());
  };

  const handleToolSelect = (tool: CheatToolKind) => {
    onSetSpawnConfig(spawnNation, spawnWeapon);
    onSetTool(tool);
    setCheatState(getCheatState());
    if (tool !== 'none') onClose();
  };

  const handleExport = () => {
    setJsonText(onExportJson());
    setJsonMsg('JSONを書き出しました。コピーして保存できます。');
  };

  const handleImport = () => {
    const ok = onImportJson(jsonText);
    setCheatState(getCheatState());
    setJsonMsg(ok ? 'JSONを読み込みました。' : 'JSON形式が正しくありません。');
  };

  const flagItems: Array<{ key: keyof CheatFlags; label: string; desc: string }> = [
    { key: 'infiniteBuild', label: '資源無限・無料建築', desc: '資源や雑兵を消費せず建築・訓練できます' },
    { key: 'instantBuild', label: '建築の即時完成', desc: '配置した建物が即座に完成します' },
    { key: 'instantTrain', label: '訓練の即時完了', desc: '訓練開始と同時に兵士が配備されます' },
    { key: 'invincibleSelf', label: '自国の無敵化', desc: '自国の兵士・建物がダメージを受けません' },
    { key: 'invincibleOther', label: '他国の無敵化', desc: '他国の兵士・建物がダメージを受けません' },
    { key: 'freezeEnemies', label: '他国AIの停止', desc: '他国の内政・侵攻判断を停止します' },
    { key: 'revealAllMap', label: '全マップ・他国情報の開示', desc: '他国の資源と判断理由を常時確認します' },
  ];

  const enemyNations = snap.nations.filter((n) => !n.isPlayer);

  const stopMapEvent = (e: React.SyntheticEvent) => {
    e.stopPropagation();
  };

  return (
    <div
      className="ui-panel pointer-events-auto fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-2 sm:p-4 select-none"
      data-ui-block="true"
      role="dialog"
      aria-modal="true"
      aria-label="製作者チート"
      onPointerDown={stopMapEvent}
      onPointerMove={stopMapEvent}
      onPointerUp={stopMapEvent}
      onTouchStart={stopMapEvent}
      onTouchMove={stopMapEvent}
      onTouchEnd={stopMapEvent}
      onWheel={stopMapEvent}
      onClick={(e) => {
        e.stopPropagation();
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className="ui-panel flex max-h-[90dvh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl border border-emerald-500/45 bg-[#121a16] text-stone-100 shadow-2xl"
        data-ui-block="true"
        onPointerDown={stopMapEvent}
        onTouchStart={stopMapEvent}
        onWheel={stopMapEvent}
      >
        {/* ヘッダー */}
        <div className="flex shrink-0 items-center justify-between gap-2 border-b border-emerald-500/30 bg-emerald-950/60 px-4 py-3">
          <div className="flex items-center gap-2">
            <Wrench className="h-5 w-5 text-emerald-400" />
            <div>
              <h2 className="text-sm font-bold text-emerald-200 sm:text-base">製作者チート</h2>
              <p className="text-[10px] text-emerald-300/75">数値・機能はリアルタイムに反映されます</p>
            </div>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => {
                onResetAll();
                setCheatState(getCheatState());
              }}
              className="inline-flex items-center gap-1 rounded-lg border border-amber-400/40 bg-amber-950/60 px-2.5 py-1.5 text-[11px] font-semibold text-amber-200 hover:bg-amber-900/60"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              全リセット
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="閉じる"
              className="rounded-lg p-1.5 text-stone-300 hover:bg-white/10 hover:text-white"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        {/* スコープ切替 */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-stone-700/70 bg-stone-900/80 px-4 py-2">
          <div className="flex items-center gap-1">
            <span className="mr-1 text-[11px] text-stone-400">適用対象:</span>
            {(['all', 'self', 'other'] as CheatScope[]).map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => setScope(s)}
                className={`rounded-md px-3 py-1 text-xs font-bold transition ${
                  scope === s
                    ? 'bg-emerald-600 text-white'
                    : 'bg-stone-800 text-stone-300 hover:bg-stone-700'
                }`}
              >
                {SCOPE_LABELS[s]}
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={() => {
              onDisableCheatUi();
              onClose();
            }}
            className="rounded-md border border-stone-600 bg-stone-800 px-2.5 py-1 text-[11px] font-medium text-stone-300 hover:bg-stone-700"
          >
            チート表示を停止
          </button>
        </div>

        {/* 本体スクロール領域 */}
        <div
          className="flex-1 min-h-0 space-y-2 overflow-y-auto overscroll-contain touch-pan-y p-3 sm:p-4 select-text"
          onTouchMove={stopMapEvent}
          onWheel={stopMapEvent}
        >
          {/* ver.0.31：各兵科の性能一覧（レベル切替ボタン対応） */}
          <section className="overflow-hidden rounded-xl border border-amber-500/40 bg-stone-900/80">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-stone-800 bg-amber-950/35 px-3 py-2.5">
              <div className="flex items-center gap-2">
                <Shield className="h-4 w-4 text-amber-400" />
                <span className="text-xs font-bold text-amber-200">兵科別 性能一覧</span>
              </div>
              <div className="flex flex-wrap items-center gap-1" role="group" aria-label="表示レベル切替">
                {([1, 2, 3, 4, 5, 6] as const).map((lv) => (
                  <button
                    key={lv}
                    type="button"
                    onClick={() => setUnitPreviewLevel(lv)}
                    className={`cursor-pointer rounded-md px-2 py-1 text-[11px] font-bold transition ${
                      unitPreviewLevel === lv
                        ? 'bg-amber-500 text-stone-950'
                        : 'border border-stone-600 bg-stone-800 text-stone-200 hover:bg-stone-700'
                    }`}
                  >
                    Lv.{lv}
                  </button>
                ))}
              </div>
            </div>
            <div className="grid grid-cols-1 gap-2.5 p-3 sm:grid-cols-2">
              {(['sword', 'bow'] as const).map((wt) => {
                const base = GAME_CONFIG.weapons[wt];
                const tier = GAME_CONFIG.weaponResearch.tiers[wt].find(
                  (t) => t.level === unitPreviewLevel
                );
                if (!tier) return null;
                const hp = tier.hp;
                const dmg = base.damage + tier.atkBonus;
                const range = base.range * tier.rangeMult;
                const vision = GAME_CONFIG.vision.range * tier.visionMult;
                const cd = base.cooldownSecAt1x * tier.cooldownMult;
                const costText = (Object.entries(tier.cost) as Array<[ResourceKey, number]>)
                  .map(([rk, v]) => `${RESOURCE_LABELS[rk]}${v}`)
                  .join(' / ');
                return (
                  <div
                    key={wt}
                    className="rounded-lg border border-stone-700/80 bg-stone-950/70 p-3 text-xs"
                  >
                    <div className="flex items-center justify-between gap-2 border-b border-stone-800 pb-1.5">
                      <div>
                        <span className="font-bold text-amber-100">{tier.unitName}</span>
                        <span className="ml-2 rounded bg-amber-900/60 px-1.5 py-0.5 text-[10px] font-bold text-amber-200">
                          {wt === 'bow' ? '遠距離兵科' : '近接兵科'}
                        </span>
                      </div>
                      <span className="text-[10px] font-semibold text-stone-400">
                        {tier.era}・Lv.{tier.level}
                      </span>
                    </div>
                    <dl className="mt-2 grid grid-cols-2 gap-x-3 gap-y-1 text-[11px] tabular-nums">
                      <div className="flex justify-between">
                        <dt className="text-stone-400">体力</dt>
                        <dd className="font-bold text-emerald-300">{hp}</dd>
                      </div>
                      <div className="flex justify-between">
                        <dt className="text-stone-400">攻撃力</dt>
                        <dd className="font-bold text-amber-300">{dmg}</dd>
                      </div>
                      <div className="flex justify-between">
                        <dt className="text-stone-400">射程</dt>
                        <dd className="font-bold text-sky-300">{range.toFixed(1)}マス</dd>
                      </div>
                      <div className="flex justify-between">
                        <dt className="text-stone-400">視界</dt>
                        <dd className="font-bold text-indigo-300">{vision.toFixed(1)}マス</dd>
                      </div>
                      <div className="flex justify-between">
                        <dt className="text-stone-400">攻撃間隔</dt>
                        <dd className="font-bold text-stone-200">{cd.toFixed(2)}秒</dd>
                      </div>
                      <div className="flex justify-between">
                        <dt className="text-stone-400">攻撃角度</dt>
                        <dd className="font-bold text-stone-200">{base.arcDeg}°</dd>
                      </div>
                    </dl>
                    <div className="mt-2 border-t border-stone-800 pt-1.5 text-[10px] text-stone-400 tabular-nums">
                      {tier.traitLabel ? <span className="mr-2 font-bold text-amber-300">特性：{tier.traitLabel}</span> : null}
                      研究費用：{costText} ／ 研究時間：{tier.hours}時間
                    </div>
                  </div>
                );
              })}
            </div>
          </section>

          {CHEAT_CATEGORIES.map((cat) => {
            const isOpen = expanded[cat.id];
            if (cat.id === 'special') {
              return (
                <section
                  key={cat.id}
                  className="overflow-hidden rounded-xl border border-emerald-500/30 bg-stone-900/70"
                >
                  <button
                    type="button"
                    onClick={() => toggleCat(cat.id)}
                    className="flex w-full items-center justify-between px-3 py-2.5 text-left text-xs font-bold text-emerald-200 hover:bg-emerald-950/40"
                  >
                    <span>{cat.label}（無敵・配置・外交・時間送り・JSON）</span>
                    {isOpen ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
                  </button>
                  {isOpen && (
                    <div className="space-y-4 border-t border-stone-800 p-3">
                      {/* トグル群 */}
                      <div className="grid gap-2 sm:grid-cols-2">
                        {flagItems.map((fi) => {
                          const on = cheatState.flags[fi.key];
                          return (
                            <button
                              key={fi.key}
                              type="button"
                              onClick={() => handleFlagToggle(fi.key, !on)}
                              aria-pressed={on}
                              className={`flex items-start justify-between gap-2 rounded-lg border px-2.5 py-2 text-left transition ${
                                on
                                  ? 'border-emerald-400/70 bg-emerald-950/70 text-emerald-100'
                                  : 'border-stone-700 bg-stone-800/70 text-stone-300 hover:border-stone-500'
                              }`}
                            >
                              <div>
                                <div className="text-xs font-bold">{fi.label}</div>
                                <div className="text-[10px] opacity-75">{fi.desc}</div>
                              </div>
                              <span
                                className={`shrink-0 rounded px-1.5 py-0.5 text-[10px] font-bold ${
                                  on ? 'bg-emerald-500 text-stone-950' : 'bg-stone-700 text-stone-300'
                                }`}
                              >
                                {on ? 'ON' : 'OFF'}
                              </span>
                            </button>
                          );
                        })}
                        <button
                          type="button"
                          onClick={() => onTogglePerf(!showPerfOverlay)}
                          aria-pressed={showPerfOverlay}
                          className={`flex items-start justify-between gap-2 rounded-lg border px-2.5 py-2 text-left transition ${
                            showPerfOverlay
                              ? 'border-sky-400/70 bg-sky-950/60 text-sky-100'
                              : 'border-stone-700 bg-stone-800/70 text-stone-300 hover:border-stone-500'
                          }`}
                        >
                          <div>
                            <div className="text-xs font-bold">負荷計測表示</div>
                            <div className="text-[10px] opacity-75">FPS・描画回数・各処理時間を表示</div>
                          </div>
                          <span
                            className={`shrink-0 rounded px-1.5 py-0.5 text-[10px] font-bold ${
                              showPerfOverlay ? 'bg-sky-400 text-stone-950' : 'bg-stone-700 text-stone-300'
                            }`}
                          >
                            {showPerfOverlay ? 'ON' : 'OFF'}
                          </span>
                        </button>
                      </div>

                      {/* 資源直接変更 */}
                      <div className="rounded-lg border border-stone-700/80 bg-stone-950/60 p-2.5">
                        <div className="mb-1.5 text-[11px] font-bold text-stone-200">
                          資源を直接変更（適用対象：{SCOPE_LABELS[scope]}）
                        </div>
                        <div className="flex flex-wrap items-center gap-2">
                          <select
                            value={resKey}
                            onChange={(e) => setResKey(e.target.value as ResourceKey)}
                            className="rounded border border-stone-600 bg-stone-800 px-2 py-1 text-xs"
                          >
                            {(Object.keys(RESOURCE_LABELS) as ResourceKey[]).map((rk) => (
                              <option key={rk} value={rk}>{RESOURCE_LABELS[rk]}</option>
                            ))}
                          </select>
                          <input
                            type="number"
                            min={0}
                            step={50}
                            value={resAmount}
                            onChange={(e) => setResAmount(Number(e.target.value))}
                            className="w-24 rounded border border-stone-600 bg-stone-800 px-2 py-1 text-xs tabular-nums"
                          />
                          <button
                            type="button"
                            onClick={() => onSetResource(resKey, resAmount, scope)}
                            className="rounded bg-emerald-600 px-3 py-1 text-xs font-bold text-white hover:bg-emerald-500"
                          >
                            設定する
                          </button>
                        </div>
                      </div>

                      {/* 配置・削除ツール */}
                      <div className="rounded-lg border border-stone-700/80 bg-stone-950/60 p-2.5">
                        <div className="mb-1.5 text-[11px] font-bold text-stone-200">
                          画面タップで配置・削除（選択すると自動で閉じます）
                        </div>
                        <div className="mb-2 flex flex-wrap items-center gap-2 text-xs">
                          <label className="flex items-center gap-1">
                            <span className="text-stone-400">所属:</span>
                            <select
                              value={spawnNation}
                              onChange={(e) => setSpawnNation(Number(e.target.value))}
                              className="rounded border border-stone-600 bg-stone-800 px-2 py-1 text-xs"
                            >
                              {snap.nations.map((n) => (
                                <option key={n.id} value={n.id}>{n.name}</option>
                              ))}
                            </select>
                          </label>
                          <label className="flex items-center gap-1">
                            <span className="text-stone-400">兵種:</span>
                            <select
                              value={spawnWeapon}
                              onChange={(e) => setSpawnWeapon(e.target.value as WeaponType)}
                              className="rounded border border-stone-600 bg-stone-800 px-2 py-1 text-xs"
                            >
                              {GAME_CONFIG.weaponOrder.map((w) => (
                                <option key={w} value={w}>
                                  {w === 'bow' ? '遠距離兵科' : '近接兵科'}
                                </option>
                              ))}
                            </select>
                          </label>
                        </div>
                        <div className="flex flex-wrap gap-2">
                          <button
                            type="button"
                            onClick={() => handleToolSelect('spawn_citizen')}
                            className="inline-flex items-center gap-1 rounded bg-sky-700 px-2.5 py-1.5 text-xs font-bold text-white hover:bg-sky-600"
                          >
                            <UserPlus className="h-3.5 w-3.5" />
                            市民を配置
                          </button>
                          <button
                            type="button"
                            onClick={() => handleToolSelect('spawn_soldier')}
                            className="inline-flex items-center gap-1 rounded bg-indigo-700 px-2.5 py-1.5 text-xs font-bold text-white hover:bg-indigo-600"
                          >
                            <Shield className="h-3.5 w-3.5" />
                            兵士を配置
                          </button>
                          <button
                            type="button"
                            onClick={() => handleToolSelect('delete')}
                            className="inline-flex items-center gap-1 rounded bg-rose-700 px-2.5 py-1.5 text-xs font-bold text-white hover:bg-rose-600"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                            削除ツール
                          </button>
                          {cheatState.activeTool !== 'none' && (
                            <button
                              type="button"
                              onClick={() => handleToolSelect('none')}
                              className="inline-flex items-center gap-1 rounded bg-stone-700 px-2.5 py-1.5 text-xs font-bold text-stone-200 hover:bg-stone-600"
                            >
                              <Crosshair className="h-3.5 w-3.5" />
                              ツール解除
                            </button>
                          )}
                        </div>
                      </div>

                      {/* 時間送り */}
                      <div className="flex flex-wrap items-center gap-2 rounded-lg border border-stone-700/80 bg-stone-950/60 p-2.5">
                        <span className="inline-flex items-center gap-1 text-[11px] font-bold text-stone-200">
                          <FastForward className="h-3.5 w-3.5 text-emerald-400" />
                          時間送り:
                        </span>
                        {[0.25, 1, 6, 24].map((h) => (
                          <button
                            key={h}
                            type="button"
                            onClick={() => onStepTime(h)}
                            className="rounded border border-stone-600 bg-stone-800 px-2.5 py-1 text-xs font-semibold tabular-nums hover:bg-stone-700"
                          >
                            +{h === 0.25 ? '15分' : `${h}時間`}
                          </button>
                        ))}
                      </div>

                      {/* 他国の状況・開戦/講和 */}
                      <div className="rounded-lg border border-stone-700/80 bg-stone-950/60 p-2.5">
                        <div className="mb-2 text-[11px] font-bold text-stone-200">他国の操作・内部確認</div>
                        <div className="space-y-1.5">
                          {enemyNations.map((n) => {
                            const enemyInfo = snap.nationReports.find((e) => e.id === n.id);
                            return (
                              <div
                                key={n.id}
                                className="flex flex-wrap items-center justify-between gap-2 rounded border border-stone-800 bg-stone-900/80 px-2.5 py-1.5 text-[11px]"
                              >
                                <div className="min-w-0 flex-1">
                                  <div className="flex items-center gap-1.5 font-bold">
                                    <span
                                      className="inline-block h-2.5 w-2.5 rounded-full"
                                      style={{ backgroundColor: n.borderColor }}
                                    />
                                    <span>{n.name}</span>
                                    {n.defeated && <span className="text-rose-400">(滅亡)</span>}
                                  </div>
                                  {cheatState.flags.revealAllMap && (
                                    <div className="mt-0.5 text-[10px] text-stone-400">
                                      金{Math.floor(n.resources?.gold ?? 0)} / 食{Math.floor(n.resources?.food ?? 0)} / 木{Math.floor(n.resources?.wood ?? 0)} / 石{Math.floor(n.resources?.stone ?? 0)}
                                      {enemyInfo?.aiReason ? ` ・ ${enemyInfo.aiReason}` : ''}
                                    </div>
                                  )}
                                </div>
                                {!n.defeated && (
                                  <div className="flex gap-1">
                                    <button
                                      type="button"
                                      onClick={() => onDeclareWar(0, n.id)}
                                      className="rounded bg-rose-700/90 px-2 py-0.5 text-[10px] font-bold text-white hover:bg-rose-600"
                                    >
                                      開戦
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => onMakePeace(0, n.id)}
                                      className="rounded bg-emerald-700/90 px-2 py-0.5 text-[10px] font-bold text-white hover:bg-emerald-600"
                                    >
                                      講和
                                    </button>
                                  </div>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      </div>

                      {/* JSON書き出し・読み込み */}
                      <div className="rounded-lg border border-stone-700/80 bg-stone-950/60 p-2.5">
                        <div className="mb-1.5 flex items-center justify-between gap-2">
                          <span className="text-[11px] font-bold text-stone-200">設定の保存・読込（JSON）</span>
                          <div className="flex gap-1.5">
                            <button
                              type="button"
                              onClick={handleExport}
                              className="inline-flex items-center gap-1 rounded bg-stone-700 px-2 py-1 text-[10px] font-semibold hover:bg-stone-600"
                            >
                              <Download className="h-3 w-3" />
                              書き出し
                            </button>
                            <button
                              type="button"
                              onClick={handleImport}
                              className="inline-flex items-center gap-1 rounded bg-emerald-700 px-2 py-1 text-[10px] font-semibold text-white hover:bg-emerald-600"
                            >
                              <Upload className="h-3 w-3" />
                              読み込み
                            </button>
                          </div>
                        </div>
                        <textarea
                          value={jsonText}
                          onChange={(e) => setJsonText(e.target.value)}
                          rows={3}
                          placeholder="ここにJSONを書き出し、または貼り付けて読み込みます"
                          className="w-full rounded border border-stone-700 bg-stone-900 p-2 font-mono text-[10px] text-stone-200 focus:border-emerald-500 focus:outline-none"
                        />
                        {jsonMsg && <p className="mt-1 text-[10px] text-emerald-300">{jsonMsg}</p>}
                      </div>
                    </div>
                  )}
                </section>
              );
            }

            const params = CHEAT_PARAM_DEFS.filter((p) => p.category === cat.id);
            return (
              <section
                key={cat.id}
                className="overflow-hidden rounded-xl border border-stone-700/80 bg-stone-900/70"
              >
                <button
                  type="button"
                  onClick={() => toggleCat(cat.id)}
                  className="flex w-full items-center justify-between px-3 py-2.5 text-left text-xs font-bold text-stone-100 hover:bg-stone-800/80"
                >
                  <span>{cat.label}</span>
                  {isOpen ? <ChevronDown className="h-4 w-4 text-stone-400" /> : <ChevronRight className="h-4 w-4 text-stone-400" />}
                </button>
                {isOpen && (
                  <div className="divide-y divide-stone-800/80 border-t border-stone-800 px-3 py-1">
                    {params.map((p) => {
                      const overrideVal = cheatState.values[scope][p.key];
                      const currentVal = overrideVal ?? cheatState.values.all[p.key] ?? p.defaultValue;
                      const isModified = overrideVal !== undefined;
                      return (
                        <div key={p.key} className="py-2.5">
                          <div className="mb-1 flex flex-wrap items-center justify-between gap-2">
                            <div className="flex items-center gap-1.5">
                              <span className="text-xs font-semibold text-stone-100">{p.label}</span>
                              {!p.scoped && (
                                <span className="rounded bg-stone-800 px-1.5 py-0.5 text-[9px] text-stone-400">全体</span>
                              )}
                              {isModified && (
                                <span className="rounded bg-emerald-900/80 px-1.5 py-0.5 text-[9px] font-bold text-emerald-300">変更中</span>
                              )}
                            </div>
                            <div className="flex items-center gap-1.5">
                              <span className="text-[10px] text-stone-400 tabular-nums">
                                初期:{p.defaultValue}{p.unit}
                              </span>
                              <button
                                type="button"
                                onClick={() => handleParamReset(p.key)}
                                disabled={!isModified}
                                className="rounded border border-stone-700 bg-stone-800 px-1.5 py-0.5 text-[10px] text-stone-300 hover:bg-stone-700 disabled:opacity-40"
                              >
                                戻す
                              </button>
                            </div>
                          </div>
                          <div className="flex items-center gap-3">
                            <input
                              type="range"
                              min={p.min}
                              max={p.max}
                              step={p.step}
                              value={Math.max(p.min, Math.min(p.max, currentVal))}
                              onChange={(e) => handleParamChange(p.key, Number(e.target.value))}
                              onPointerDown={stopMapEvent}
                              onTouchStart={stopMapEvent}
                              onTouchMove={stopMapEvent}
                              className="h-2.5 flex-1 cursor-pointer touch-pan-x accent-emerald-500"
                            />
                            <input
                              type="number"
                              min={p.min}
                              max={p.max}
                              step={p.step}
                              value={currentVal}
                              onChange={(e) => handleParamChange(p.key, Number(e.target.value))}
                              className="w-20 rounded border border-stone-600 bg-stone-800 px-2 py-1 text-right text-xs tabular-nums"
                            />
                            <span className="w-10 text-[10px] text-stone-400">{p.unit}</span>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </section>
            );
          })}
        </div>
      </div>
    </div>
  );
};

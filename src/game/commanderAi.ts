import type { BuildingType, FormationType, MarchStyle, ResourceKey } from './config';

/**
 * 「戦い」仕様書9：指揮官AI・部隊命令・開戦条件・講和・トークン統計の共通定義
 */

export type CommanderTrait = '猛将' | '知将' | '守将' | '謀将';

export const COMMANDER_TRAITS: readonly CommanderTrait[] = ['猛将', '知将', '守将', '謀将'] as const;

export const COMMANDER_NAMES: Record<number, string> = {
  0: '総大将',
  1: '赤松 猛虎',
  2: '蒼井 静海',
  3: '翠川 堅磐',
  4: '紫堂 幻庵',
};

export type SquadOrderType =
  | 'advance'
  | 'plunder'
  | 'raze'
  | 'battle'
  | 'wait'
  | 'ambush'
  | 'defend'
  | 'intercept'
  | 'counter'
  | 'siege'
  | 'feint'
  | 'pursue'
  | 'retreat'
  | 'merge';

export const SQUAD_ORDER_TYPES: readonly SquadOrderType[] = [
  'advance',
  'plunder',
  'raze',
  'battle',
  'wait',
  'ambush',
  'defend',
  'intercept',
  'counter',
  'siege',
  'feint',
  'pursue',
  'retreat',
  'merge',
] as const;

export const SQUAD_ORDER_LABELS: Record<SquadOrderType, string> = {
  advance: '侵攻',
  plunder: '略奪',
  raze: '打ち壊し',
  battle: '決戦',
  wait: '待機',
  ambush: '伏兵',
  defend: '防衛',
  intercept: '応戦',
  counter: '逆襲',
  siege: '包囲',
  feint: '陽動',
  pursue: '追撃',
  retreat: '撤退',
  merge: '合流',
};

export const SQUAD_ORDER_DESCS: Record<SquadOrderType, string> = {
  advance: '目標の建物へ進んで破壊する',
  plunder: '建物の貯蔵を奪い（1人20個まで）自国へ運ぶ',
  raze: '農場・伐採所などを優先して破壊する',
  battle: '敵軍の前に陣形を整えて決戦を挑む',
  wait: '指定地点で条件を満たすまで待機する',
  ambush: '森林に隠れ、敵が近づいたら襲う（5マス以内まで不可視）',
  defend: '宮廷や自国の建物の周りを守る',
  intercept: '進んでくる敵軍の前に出て迎え撃つ',
  counter: '敵が退いた時や手薄な隙に敵地へ攻め込む',
  siege: '敵の出入り口や道を押さえて輸送を止める',
  feint: '少数で近づき敵を引き付けてから下がる',
  pursue: '退く敵を一定距離まで追撃する',
  retreat: '自国の安全な地点へ撤退する',
  merge: '別の味方部隊と合流する',
};

export type SquadUntilCondition =
  | 'なし'
  | '敵が8マス以内'
  | '敵が15マス以内'
  | '敵が撤退開始'
  | '兵が半分以下'
  | '建物破壊'
  | '2時間経過'
  | '6時間経過'
  | '味方宮廷が攻撃';

export const SQUAD_UNTIL_CONDITIONS: readonly SquadUntilCondition[] = [
  'なし',
  '敵が8マス以内',
  '敵が15マス以内',
  '敵が撤退開始',
  '兵が半分以下',
  '建物破壊',
  '2時間経過',
  '6時間経過',
  '味方宮廷が攻撃',
] as const;

export type CommanderActionType =
  | 'build'
  | 'assign_job'
  | 'invite_immigrant'
  | 'train_soldier'
  | 'scout'
  | 'form_squad'
  | 'border_patrol'
  | 'build_road'
  | 'build_bridge'
  | 'declare_war'
  | 'propose_peace';

export const COMMANDER_ACTION_TYPES: readonly CommanderActionType[] = [
  'build',
  'assign_job',
  'invite_immigrant',
  'train_soldier',
  'scout',
  'form_squad',
  'border_patrol',
  'build_road',
  'build_bridge',
  'declare_war',
  'propose_peace',
] as const;

export const COMMANDER_ACTION_LABELS: Record<CommanderActionType, string> = {
  build: '建設',
  assign_job: '職業割当',
  invite_immigrant: '移住者招待',
  train_soldier: '兵士訓練',
  scout: '偵察派遣',
  form_squad: '部隊編成',
  border_patrol: '国境警備',
  build_road: '道建設',
  build_bridge: '橋架設',
  declare_war: '開戦布告',
  propose_peace: '講和提案',
};

export const COMMANDER_ACTION_HOURS: Record<CommanderActionType, number> = {
  build: 10,
  assign_job: 2,
  invite_immigrant: 5,
  train_soldier: 7,
  scout: 12,
  form_squad: 4,
  border_patrol: 8,
  build_road: 5,
  build_bridge: 7,
  declare_war: 6,
  propose_peace: 4,
};

export interface WarCondition {
  target: number;
  myTroopsMin: number;
  enemyTroopsMax: number;
  foodMin: number;
  met?: boolean;
}

export interface CommanderActionItem {
  id: string;
  type: CommanderActionType;
  params: {
    building?: string;
    site?: string;
    job?: string;
    weapon?: string;
    target?: number;
    squadId?: string;
    order?: SquadOrderType;
    formation?: FormationType;
    truceDays?: number;
    tributeResource?: ResourceKey | null;
    tributeAmount?: number;
  };
  estimatedHours: number;
  stalledHours?: number;
  label?: string;
}

export interface PeaceTerms {
  truceDays: number; // 3..10
  tributeResource: ResourceKey | null;
  tributeAmount: number;
}

export interface PeaceProposal {
  id: string;
  fromNationId: number;
  toNationId: number;
  terms: PeaceTerms;
  createdAtHours: number;
  message: string;
}

export interface WarState {
  id: string;
  nationA: number;
  nationB: number;
  startedAtHours: number;
  initiatorNationId: number;
  startedByNationId?: number;
  lastUpdateHours: number;
  battlesCount: number;
  buildingsDestroyed: number;
  plunderedTotal: number;
}

export interface TruceState {
  nationA: number;
  nationB: number;
  untilHours: number;
}

export interface NationIntelEntry {
  targetNationId: number;
  lastSeenHours: number;
  lastSeenDateText: string;
  soldiersSeen: number;
  buildingsSeen: string[];
  capitalPos: { wx: number; wz: number } | null;
  source: '視界' | '偵察' | '開戦';
}

export interface SquadState {
  id: string; // 'A'..'D'
  nationId: number;
  order: SquadOrderType;
  targetType: 'building' | 'point' | 'nation' | 'squad' | 'none';
  targetId: string | null;
  targetLabel: string;
  targetWx: number;
  targetWz: number;
  formation: FormationType;
  retreatAt: number; // 0.1..0.9
  until: SquadUntilCondition;
  thenOrder: SquadOrderType;
  initialSize: number;
  memberIds: string[];
  orderStartedAtHours: number;
  concealed: boolean;
  lastFieldEvalHours: number;
  plunderCarrying: number;
  marchStyle?: MarchStyle;
  feintTriggered?: boolean;
  pursueStartWx?: number;
  pursueStartWz?: number;
}

export interface TokenUsageStats {
  inputTokens: number;
  outputTokens: number;
  totalTokens: number;
}

export const BUILDING_JP_TO_TYPE: Record<string, BuildingType> = {
  農場: 'farm',
  伐採所: 'lumber',
  石切場: 'quarry',
  漁港: 'fishery',
  倉庫: 'warehouse',
  木材置き場: 'wood_yard',
  石材置き場: 'stone_yard',
  兵舎: 'barracks',
  民家: 'house',
  見張り台: 'watchtower',
  バリスタ: 'ballista',
  大弩砲: 'ballista',
  床弩: 'ballista',
  市場: 'market',
  交易市: 'market',
  楽市: 'market',
  鍛冶屋: 'blacksmith',
  工房: 'blacksmith',
  石器工房: 'blacksmith',
  鋳造工房: 'blacksmith',
  道: 'road',
  橋: 'bridge',
  farm: 'farm',
  lumber: 'lumber',
  quarry: 'quarry',
  fishery: 'fishery',
  warehouse: 'warehouse',
  wood_yard: 'wood_yard',
  stone_yard: 'stone_yard',
  barracks: 'barracks',
  house: 'house',
  watchtower: 'watchtower',
  ballista: 'ballista',
  road: 'road',
  bridge: 'bridge',
};

export const FORMATION_JP_TO_TYPE: Record<string, FormationType> = {
  横陣: 'line',
  魚鱗: 'wedge',
  鶴翼: 'crane',
  line: 'line',
  wedge: 'wedge',
  crane: 'crane',
};

export const FORMATION_TYPE_TO_JP: Record<FormationType, string> = {
  line: '横陣',
  wedge: '魚鱗',
  crane: '鶴翼',
};

export const RESOURCE_JP_MAP: Record<string, ResourceKey> = {
  金: 'gold',
  食糧: 'food',
  食料: 'food',
  木: 'wood',
  石: 'stone',
  gold: 'gold',
  food: 'food',
  wood: 'wood',
  stone: 'stone',
};

export const RESOURCE_KEY_JP: Record<ResourceKey, string> = {
  gold: '金',
  food: '食糧',
  wood: '木',
  stone: '石',
};

export const TRAIT_MODIFIERS: Record<
  CommanderTrait,
  {
    attackBias: number;
    defenseBias: number;
    ambushBias: number;
    economyBias: number;
    defaultFormation: FormationType;
    defaultRetreatAt: number;
    quote: string;
  }
> = {
  猛将: {
    attackBias: 1.4,
    defenseBias: 0.7,
    ambushBias: 0.4,
    economyBias: 0.7,
    defaultFormation: 'wedge',
    defaultRetreatAt: 0.35,
    quote: '正面から打ち破り、敵の胆を奪う',
  },
  知将: {
    attackBias: 1.0,
    defenseBias: 1.1,
    ambushBias: 1.0,
    economyBias: 1.25,
    defaultFormation: 'line',
    defaultRetreatAt: 0.5,
    quote: '兵站と機先を制した者が勝つ',
  },
  守将: {
    attackBias: 0.6,
    defenseBias: 1.5,
    ambushBias: 0.8,
    economyBias: 1.3,
    defaultFormation: 'crane',
    defaultRetreatAt: 0.6,
    quote: '城と民を守り抜き、敵の疲弊を待つ',
  },
  謀将: {
    attackBias: 1.0,
    defenseBias: 0.9,
    ambushBias: 1.6,
    economyBias: 1.0,
    defaultFormation: 'crane',
    defaultRetreatAt: 0.55,
    quote: '伏兵と陽動で敵の備えを崩す',
  },
};

export function estimateActionHours(type: CommanderActionType, buildingName?: string): number {
  if (type === 'build') {
    const bType = buildingName ? BUILDING_JP_TO_TYPE[buildingName] : undefined;
    if (bType === 'barracks') return 14;
    if (bType === 'warehouse') return 11;
    if (bType === 'quarry') return 11;
    if (bType === 'house') return 7;
    if (bType === 'farm' || bType === 'lumber') return 9;
    return 10;
  }
  return COMMANDER_ACTION_HOURS[type] ?? 6;
}

export function formatActionLabel(item: CommanderActionItem, nationNameById: (id: number) => string): string {
  const base = COMMANDER_ACTION_LABELS[item.type] ?? item.type;
  const p = item.params;
  if (item.type === 'build') {
    return `${p.building ?? '農場'}を建設${p.site ? `（地点${p.site}）` : ''}`;
  }
  if (item.type === 'assign_job') {
    return `${p.job ?? '農夫'}を割当`;
  }
  if (item.type === 'train_soldier') {
    return `兵士を訓練（${p.weapon ?? '剣'}）`;
  }
  if (item.type === 'scout') {
    return p.target !== undefined ? `${nationNameById(p.target)}を偵察` : '周辺を偵察';
  }
  if (item.type === 'border_patrol') {
    return p.target !== undefined ? `${nationNameById(p.target)}方面の国境警備` : '国境警備';
  }
  if (item.type === 'build_bridge') {
    return p.target !== undefined ? `${nationNameById(p.target)}方面へ架橋` : '橋を架設';
  }
  if (item.type === 'build_road') {
    return p.target !== undefined ? `${nationNameById(p.target)}方面へ舗装` : '道を整備';
  }
  if (item.type === 'declare_war') {
    return p.target !== undefined ? `${nationNameById(p.target)}へ開戦布告` : '開戦布告';
  }
  if (item.type === 'propose_peace') {
    return p.target !== undefined
      ? `${nationNameById(p.target)}へ講和提案（停戦${p.truceDays ?? 5}日）`
      : '講和提案';
  }
  if (item.type === 'form_squad') {
    return `部隊${p.squadId ?? 'A'}を編成（${FORMATION_TYPE_TO_JP[p.formation ?? 'line']}）`;
  }
  return base;
}

export function isOrderType(v: unknown): v is SquadOrderType {
  return typeof v === 'string' && (SQUAD_ORDER_TYPES as readonly string[]).includes(v);
}

export function isUntilCondition(v: unknown): v is SquadUntilCondition {
  return typeof v === 'string' && (SQUAD_UNTIL_CONDITIONS as readonly string[]).includes(v);
}

export function isActionType(v: unknown): v is CommanderActionType {
  return typeof v === 'string' && (COMMANDER_ACTION_TYPES as readonly string[]).includes(v);
}

export function hasTrucePair(truces: TruceState[], a: number, b: number, nowHours: number): boolean {
  return truces.some(
    (t) =>
      t.untilHours > nowHours &&
      ((t.nationA === a && t.nationB === b) || (t.nationA === b && t.nationB === a))
  );
}

export function findActiveWar(wars: WarState[], a: number, b: number): WarState | undefined {
  return wars.find((w) => (w.nationA === a && w.nationB === b) || (w.nationA === b && w.nationB === a));
}

export function getWarEnemyId(war: WarState, nationId: number): number {
  return war.nationA === nationId ? war.nationB : war.nationA;
}

export function normalizeSquadId(raw: unknown, fallbackIdx: number): string {
  if (typeof raw === 'string' && raw.trim().length > 0) {
    const ch = raw.trim().toUpperCase().slice(0, 1);
    if (ch === 'A' || ch === 'B' || ch === 'C' || ch === 'D') return ch;
  }
  return ['A', 'B', 'C', 'D'][fallbackIdx % 4];
}

export function clampTruceDays(v: unknown): number {
  const n = typeof v === 'number' && Number.isFinite(v) ? Math.round(v) : 5;
  return Math.max(3, Math.min(10, n));
}

export function clampRetreatAt(v: unknown, fallback = 0.5): number {
  const n = typeof v === 'number' && Number.isFinite(v) ? v : fallback;
  return Math.max(0.15, Math.min(0.85, Math.round(n * 100) / 100));
}

export function describeWarCondition(wc: WarCondition, nationNameById: (id: number) => string): string {
  const tName = nationNameById(wc.target);
  return `${tName}: 自兵≥${wc.myTroopsMin} / 敵兵≤${wc.enemyTroopsMax} / 食糧≥${wc.foodMin}${wc.met ? '（成立）' : ''}`;
}

export type UnemployedExpansionAction =
  | 'defense'
  | 'missingResource'
  | 'militaryInfra'
  | 'research';

/**
 * ver.0.30：他国の思考タイミングを国ごとに均等分散させ、同一フレームでの同時実行を防止
 */
export function getStaggeredAiOffsetHours(
  nationOrderIndex: number,
  totalEnemyNations: number,
  intervalHours: number
): number {
  const count = Math.max(1, totalEnemyNations);
  const idx = ((nationOrderIndex % count) + count) % count;
  return (idx / count) * intervalHours;
}

/**
 * ver.0.31：無職が人口の20%を超えたときの4行動優先順を
 * 指揮官性格（猛将・守将・謀将・知将）と現在状況・依存関係から動的に決定
 * - 選択肢：防衛 / 不足資源の生産 / 兵舎・鍛冶屋 / 兵科の研究（道路整備は削除）
 * - 依存基準：防衛には兵舎・鍛冶屋が必要で、兵舎・鍛冶屋の建設には資源が必要
 */
export function computeUnemployedExpansionOrder(
  personality: '猛将' | '知将' | '謀将' | '守将',
  ctx: {
    underThreat: boolean;
    lowFood: boolean;
    lowWood: boolean;
    lowStone: boolean;
    hasBarracks?: boolean;
    hasBlacksmith?: boolean;
    canResearchNext?: boolean;
    needsBarracksOrSmith: boolean;
  }
): UnemployedExpansionAction[] {
  const hasBarracks = ctx.hasBarracks ?? !ctx.needsBarracksOrSmith;
  const hasBlacksmith = ctx.hasBlacksmith ?? !ctx.needsBarracksOrSmith;
  const lowAnyResource = ctx.lowFood || ctx.lowWood || ctx.lowStone;

  const scores: Record<UnemployedExpansionAction, number> = {
    defense: 50,
    missingResource: 50,
    militaryInfra: 50,
    research: 44,
  };

  // 性格ごとの基本傾向
  if (personality === '猛将') {
    scores.militaryInfra += 32;
    scores.defense += 22;
    scores.research += 12;
    scores.missingResource += 10;
  } else if (personality === '守将') {
    scores.defense += 36;
    scores.missingResource += 18;
    scores.militaryInfra += 16;
    scores.research += 10;
  } else if (personality === '謀将') {
    scores.research += 30;
    scores.missingResource += 26;
    scores.militaryInfra += 20;
    scores.defense += 8;
  } else {
    // 知将
    scores.research += 28;
    scores.missingResource += 24;
    scores.militaryInfra += 18;
    scores.defense += 14;
  }

  // 状況による動的補正
  if (ctx.underThreat) {
    scores.defense += 45;
    scores.militaryInfra += 22;
  }
  if (ctx.lowFood) scores.missingResource += 40;
  if (ctx.lowWood) scores.missingResource += 34;
  if (ctx.lowStone) scores.missingResource += 26;
  if (ctx.needsBarracksOrSmith) scores.militaryInfra += 22;
  if (ctx.canResearchNext && hasBlacksmith) scores.research += 20;

  // ver.0.31 依存基準：
  // 1. 防衛するには兵舎・鍛冶屋が必要 → 未建設なら兵舎・鍛冶屋を防衛より上位へ
  if (!hasBarracks || !hasBlacksmith) {
    scores.militaryInfra = Math.max(scores.militaryInfra, scores.defense + 12);
    scores.research = Math.min(scores.research, scores.militaryInfra - 5);
  }
  // 2. 兵舎・鍛冶屋を建設するには資源が必要 → 資源不足なら不足資源生産を兵舎・鍛冶屋より上位へ
  if ((!hasBarracks || !hasBlacksmith) && lowAnyResource) {
    scores.missingResource = Math.max(scores.missingResource, scores.militaryInfra + 12);
  }

  const list: UnemployedExpansionAction[] = [
    'defense',
    'missingResource',
    'militaryInfra',
    'research',
  ];
  list.sort((a, b) => scores[b] - scores[a]);
  return list;
}



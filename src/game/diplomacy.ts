import type { EraIndex, ResourceKey, RulePersonality } from './config';
import type { BuildingInstance, MapData, NationState } from './types';

/**
 * Ver.0.34：外交・交易・開戦事由（こじつけ〜必然）システムの中央ロジック
 */

export type DiplomaticStance = '宿敵' | '警戒' | '中立' | '友好' | '同盟';

export type WarReasonSeverity = 'pretext' | 'opportunistic' | 'strategic' | 'inevitable';

export interface WarReasonEntry {
  id: string;
  label: string;
  detail: string;
  severity: WarReasonSeverity;
  severityLabel: string;
  score: number; // AIが開戦を決断する際の重み
}

export interface NationSpecialtyProfile {
  kind: 'timber_rich' | 'stone_rich' | 'grain_rich' | 'maritime_rich';
  title: string;
  surplusResource: ResourceKey;
  scarceResource: ResourceKey;
  desc: string;
}

export interface DiplomaticRelation {
  pairKey: string;
  nationA: number;
  nationB: number;
  score: number; // -100 .. +100
  tradeActive: boolean;
  tradeStartedAtHours: number;
  allianceActive: boolean;
  nonAggressionUntilHours: number;
  tributeRefusedBy?: Record<number, number>; // nationId -> untilHours
  caravanRaidedBy?: Record<number, number>; // nationId -> untilHours
  lastDiplomacyHours: number;
}

export interface DiplomaticSnapshotRow {
  nationId: number;
  name: string;
  borderColor: string;
  defeated: boolean;
  era: EraIndex;
  personality: RulePersonality;
  commanderName: string;
  score: number;
  stance: DiplomaticStance;
  atWar: boolean;
  atTruce: boolean;
  truceRemDays: number;
  tradeActive: boolean;
  allianceActive: boolean;
  nonAggressionRemDays: number;
  specialty: NationSpecialtyProfile;
  /** 相手国がプレイヤーに対して抱いている開戦事由（危機感の可視化） */
  theirReasonsAgainstPlayer: WarReasonEntry[];
  /** プレイヤーが相手国に対して掲げられる開戦事由 */
  playerReasonsAgainstThem: WarReasonEntry[];
  /** 取引レート（自国が渡す資源 → 相手特産資源の受取量） */
  spotTradeOfferResource: ResourceKey;
  spotTradeOfferAmount: number;
  spotTradeReceiveResource: ResourceKey;
  spotTradeReceiveAmount: number;
  activeCaravanCount: number;
}

export interface WorldEventChoice {
  id: string;
  label: string;
  hint: string;
  tone: 'diplomatic' | 'economic' | 'military' | 'neutral';
}

export interface WorldEventDispatch {
  id: string;
  kind: 'envoy' | 'domestic' | 'border' | 'trade' | 'season';
  title: string;
  senderName: string;
  senderColor: string;
  fromNationId?: number;
  body: string;
  reasonTag?: string;
  createdAtHours: number;
  expiresAtHours: number;
  choices: WorldEventChoice[];
  payload?: {
    resource?: ResourceKey;
    amount?: number;
    targetNationId?: number;
    allyNationId?: number;
    casusBelliLabel?: string;
  };
}

export function makeDiplomaticPairKey(a: number, b: number): string {
  return a < b ? `${a}-${b}` : `${b}-${a}`;
}

export function clampRelationScore(v: number): number {
  return Math.max(-100, Math.min(100, Math.round(v)));
}

export function computeDiplomaticStance(
  rel: DiplomaticRelation,
  atWar: boolean
): DiplomaticStance {
  if (atWar || rel.score <= -45) return '宿敵';
  if (rel.allianceActive) return '同盟';
  if (rel.score >= 30) return '友好';
  if (rel.score <= -15) return '警戒';
  return '中立';
}

/**
 * 領土周囲のバイオーム分布から各国の特産（余剰）と不足資源を算出
 * これにより「交易する必然」と「資源を奪う必然」の両方が地形から自然に生まれる
 */
export function computeNationSpecialty(
  map: MapData | null,
  nation: NationState
): NationSpecialtyProfile {
  if (!map) {
    return {
      kind: 'grain_rich',
      title: '水郷の穀倉',
      surplusResource: 'food',
      scarceResource: 'stone',
      desc: '肥沃な水田が多く食糧に恵まれるが、石材を他国に頼りやすい。',
    };
  }
  const cx = nation.capitalCenterX;
  const cz = nation.capitalCenterZ;
  const size = map.size;
  let forest = 0;
  let mountain = 0;
  let swamp = 0;
  let sea = 0;
  const r = 28;
  for (let dz = -r; dz <= r; dz += 2) {
    const tz = cz + dz;
    if (tz < 0 || tz >= size) continue;
    for (let dx = -r; dx <= r; dx += 2) {
      const tx = cx + dx;
      if (tx < 0 || tx >= size) continue;
      if (dx * dx + dz * dz > r * r) continue;
      const t = map.tiles[tz * size + tx];
      if (t.biome === 'forest') forest++;
      else if (t.biome === 'mountain' || t.biome === 'snow') mountain++;
      else if (t.biome === 'swamp') swamp++;
      else if (t.biome === 'water' && !t.isRiver) sea++;
    }
  }

  // 国IDでわずかに多様性を持たせ、全5か国が似通わないように調整
  const scores: Array<{ kind: NationSpecialtyProfile['kind']; val: number }> = [
    { kind: 'timber_rich', val: forest * 1.0 + (nation.id === 3 ? 18 : 0) },
    { kind: 'stone_rich', val: mountain * 1.55 + (nation.id === 1 ? 18 : 0) },
    { kind: 'grain_rich', val: swamp * 1.7 + (nation.id === 0 ? 14 : 0) },
    { kind: 'maritime_rich', val: sea * 0.9 + (nation.id === 2 ? 18 : 0) },
  ];
  scores.sort((a, b) => b.val - a.val);
  const top = scores[0].kind;

  if (top === 'timber_rich') {
    return {
      kind: 'timber_rich',
      title: '銘木の森国',
      surplusResource: 'wood',
      scarceResource: 'stone',
      desc: '深い森林と良材に恵まれる一方、城壁・鍛冶用の石材を渇望している。',
    };
  }
  if (top === 'stone_rich') {
    return {
      kind: 'stone_rich',
      title: '石鉄の山国',
      surplusResource: 'stone',
      scarceResource: 'food',
      desc: '険しい岩脈から石材を豊富に産出するが、人口増を支える食糧を欲している。',
    };
  }
  if (top === 'maritime_rich') {
    return {
      kind: 'maritime_rich',
      title: '潮風の湊国',
      surplusResource: 'gold',
      scarceResource: 'wood',
      desc: '海運と塩・水産取引で金貨が集まりやすいが、造船・築城の木材を求めている。',
    };
  }
  return {
    kind: 'grain_rich',
    title: '水郷の穀倉',
    surplusResource: 'food',
    scarceResource: 'stone',
    desc: '豊かな水田・湿地で食糧生産に優れる一方、築城用の石材が不足しやすい。',
  };
}

/**
 * 2か国間の「開戦事由（Casus Belli）」をこじつけ〜必然まで多層的に算出
 */
export function evaluateCasusBelli(ctx: {
  actor: NationState;
  target: NationState;
  actorEra: EraIndex;
  targetEra: EraIndex;
  actorResources: Record<ResourceKey, number>;
  targetResources: Record<ResourceKey, number>;
  actorSoldiers: number;
  targetSoldiers: number;
  targetDeployed: boolean;
  actorCivScore: number;
  targetCivScore: number;
  actorBuildings: BuildingInstance[];
  targetBuildings: BuildingInstance[];
  relation: DiplomaticRelation;
  actorSpecialty: NationSpecialtyProfile;
  targetSpecialty: NationSpecialtyProfile;
  nowHours: number;
  dayIndex: number;
  targetAttackingAlly: boolean;
}): WarReasonEntry[] {
  const out: WarReasonEntry[] = [];
  const {
    actor,
    target,
    actorEra,
    targetEra,
    actorResources,
    targetResources,
    actorSoldiers,
    targetSoldiers,
    targetDeployed,
    actorCivScore,
    targetCivScore,
    actorBuildings,
    targetBuildings,
    relation,
    actorSpecialty,
    targetSpecialty,
    nowHours,
    dayIndex,
    targetAttackingAlly,
  } = ctx;

  // 1. 必然（同盟救援）
  if (targetAttackingAlly) {
    out.push({
      id: 'ally_defense',
      label: '同盟国への救援大義',
      detail: `${target.name}が同盟国を侵攻しているため、義理と均衡を守るための参戦。`,
      severity: 'inevitable',
      severityLabel: '必然',
      score: 95,
    });
  }

  // 2. 必然（商隊襲撃報復）
  if ((relation.caravanRaidedBy?.[target.id] ?? 0) > nowHours) {
    out.push({
      id: 'caravan_revenge',
      label: '商隊襲撃への報復',
      detail: `${target.name}に交易商隊を襲われた報復として、街道の安全を奪還する。`,
      severity: 'inevitable',
      severityLabel: '必然',
      score: 90,
    });
  }

  // 3. 必然（資源渇望：石材・食糧危機）
  const needRes = actorSpecialty.scarceResource;
  if (
    (actorResources[needRes] ?? 0) < 45 &&
    ((targetResources[needRes] ?? 0) >= 85 || targetSpecialty.surplusResource === needRes)
  ) {
    const jp = needRes === 'stone' ? '石材' : needRes === 'food' ? '食糧' : needRes === 'wood' ? '木材' : '金貨';
    out.push({
      id: `resource_crisis_${needRes}`,
      label: `${jp}確保の生存戦`,
      detail: `自国の${jp}備蓄が枯渇寸前である一方、${target.name}は豊かな${jp}産地を抱えている。`,
      severity: 'inevitable',
      severityLabel: '必然',
      score: 76,
    });
  }

  // 4. 必然（国境圧迫・前線役所接触）
  const capDist = Math.hypot(
    actor.capitalCenterX - target.capitalCenterX,
    actor.capitalCenterZ - target.capitalCenterZ
  );
  const targetForwardOffice = targetBuildings.some(
    (b) =>
      b.type === 'office' &&
      Math.hypot(b.originX - actor.capitalCenterX, b.originZ - actor.capitalCenterZ) <= 38
  );
  if (targetForwardOffice || capDist <= 56) {
    out.push({
      id: 'border_friction',
      label: targetForwardOffice ? '前線役所の領土圧迫' : '国境地帯の覇権衝突',
      detail: targetForwardOffice
        ? `${target.name}が自国近くに役所を築き、領土と資源脈を圧迫している。`
        : `${target.name}と国境が近接しており、緩衝地帯の主導権をめぐり緊張が高まっている。`,
      severity: targetForwardOffice ? 'inevitable' : 'strategic',
      severityLabel: targetForwardOffice ? '必然' : '戦略',
      score: targetForwardOffice ? 78 : 52,
    });
  }

  // 5. 必然（覇権独走への包囲警戒）
  if (targetEra > actorEra || (actorCivScore > 0 && targetCivScore > actorCivScore * 1.4 && dayIndex >= 6)) {
    out.push({
      id: 'contain_hegemon',
      label: '覇権国への警戒包囲',
      detail: `${target.name}の国力・時代進歩が突出しており、今のうちに勢いを削ぐ必要がある。`,
      severity: 'strategic',
      severityLabel: '戦略',
      score: 68,
    });
  }

  // 6. 実利・好機（無防備な富の略奪／遠征中の背後奇襲）
  const targetWealth =
    (targetResources.gold ?? 0) +
    (targetResources.food ?? 0) +
    (targetResources.wood ?? 0) +
    (targetResources.stone ?? 0);
  if (targetWealth >= 650 && targetSoldiers <= Math.max(3, Math.floor(actorSoldiers * 0.55))) {
    out.push({
      id: 'rich_plunder',
      label: '手薄な富への略奪好機',
      detail: `${target.name}は膨大な資材を溜め込みながら守備兵が少なく、実利が大きい。`,
      severity: 'opportunistic',
      severityLabel: '実利',
      score: 62,
    });
  }
  if (targetDeployed && actorSoldiers >= 4) {
    out.push({
      id: 'backstab_window',
      label: '主力出陣中の背後奇襲',
      detail: `${target.name}の主力が他方面へ出陣しており、本国が手薄になっている。`,
      severity: 'opportunistic',
      severityLabel: '好機',
      score: 70,
    });
  }

  // 7. 朝貢拒絶の報復
  if ((relation.tributeRefusedBy?.[target.id] ?? 0) > nowHours) {
    out.push({
      id: 'tribute_refused',
      label: '朝貢要求拒絶の懲罰',
      detail: `${target.name}が貢物の要求を撥ねつけたため、武威を示す名分が立った。`,
      severity: 'pretext',
      severityLabel: '口実',
      score: 74,
    });
  }

  // 8. こじつけ（猛将・謀将や悪化関係時に現れる歴史風イチャモン）
  const pers: RulePersonality = actor.rulePersonality ?? '知将';
  if (
    dayIndex >= 3 &&
    !relation.allianceActive &&
    !relation.tradeActive &&
    (pers === '猛将' || pers === '謀将' || relation.score <= -10 || actor.isPlayer)
  ) {
    const hash = (actor.id * 17 + target.id * 31 + Math.floor(dayIndex / 4)) % 3;
    if (hash === 0) {
      out.push({
        id: 'pretext_etiquette',
        label: '使節無礼の言いがかり',
        detail: `${target.name}から礼を尽くした挨拶がなく、国威を軽んじたという口実。`,
        severity: 'pretext',
        severityLabel: 'こじつけ',
        score: pers === '猛将' ? 48 : 28,
      });
    } else if (hash === 1) {
      out.push({
        id: 'pretext_border_trees',
        label: '境界の林・水流の難癖',
        detail: `${target.name}の民が国境付近の木や水を汚したと言い立てる口実。`,
        severity: 'pretext',
        severityLabel: 'こじつけ',
        score: pers === '謀将' ? 46 : 26,
      });
    } else {
      out.push({
        id: 'pretext_ancient_claim',
        label: '古文書の旧領主張',
        detail: `先祖の代に${target.name}の地を治めていたという半ばこじつけの領有権主張。`,
        severity: 'pretext',
        severityLabel: 'こじつけ',
        score: pers === '猛将' || pers === '謀将' ? 44 : 24,
      });
    }
  }

  // 自国建物数が相手より大幅に少なくても、すでに敵対なら遺恨が成立
  if (relation.score <= -35 && out.length === 0 && actorBuildings.length > 0) {
    out.push({
      id: 'bitter_rivalry',
      label: '積年の遺恨と不信',
      detail: `度重なる対立により関係が冷え切り、一触即発の状態にある。`,
      severity: 'strategic',
      severityLabel: '戦略',
      score: 58,
    });
  }

  out.sort((a, b) => b.score - a.score);
  return out.slice(0, 3);
}

/**
 * 動的資源取引レートを算出（友好度・相手の不足度合いに応じて有利不利が変わる）
 */
export function computeSpotTradeDeal(
  playerSpecialty: NationSpecialtyProfile,
  targetSpecialty: NationSpecialtyProfile,
  relationScore: number,
  targetEra: EraIndex
): {
  offerResource: ResourceKey;
  offerAmount: number;
  receiveResource: ResourceKey;
  receiveAmount: number;
} {
  let offerResource: ResourceKey = targetSpecialty.scarceResource;
  const receiveResource: ResourceKey = targetSpecialty.surplusResource;
  if (offerResource === receiveResource) {
    offerResource = playerSpecialty.surplusResource !== receiveResource ? playerSpecialty.surplusResource : 'gold';
  }
  const baseAmt = 60 + targetEra * 20;
  // 友好度が高いほど交換レートが良くなる（0.75倍〜1.25倍）
  const rateMult = Math.max(0.72, Math.min(1.25, 0.92 + relationScore * 0.0033));
  const receiveAmount = Math.max(25, Math.round((baseAmt * rateMult) / 5) * 5);
  return {
    offerResource,
    offerAmount: baseAmt,
    receiveResource,
    receiveAmount,
  };
}

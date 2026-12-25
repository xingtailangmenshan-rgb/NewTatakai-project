/**
 * 「戦い」統合オーディオシステム（Web Audio API 合成）
 * - すべての効果音・環境音を1つの一覧表（SOUND_CATALOG）で管理
 * - 同時再生数・再生間隔制限、再生履歴、鳴らせなかった音の記録
 * - 敵襲来（角笛）時のBGMダッキング通知
 * - 距離＆拡大率連動の合成環境音（風・小鳥・川のせせらぎ・波）
 */

export type SoundCategory = '操作' | '開発' | '経済' | '軍事' | '節目' | '環境音' | 'その他';

export type SoundId =
  // 操作
  | 'ui_confirm'
  | 'ui_cancel'
  | 'ui_invalid'
  // 開発
  | 'build_start'
  | 'build_progress'
  | 'build_complete'
  | 'build_destroy'
  // 経済
  | 'econ_deposit'
  | 'econ_insufficient'
  // 軍事
  | 'mil_train_done'
  | 'mil_deploy'
  | 'mil_melee'
  | 'mil_bow'
  | 'mil_raid_horn'
  // 節目
  | 'milestone_territory'
  | 'milestone_victory'
  | 'milestone_defeat'
  // 環境音
  | 'amb_wind'
  | 'amb_birds'
  | 'amb_river'
  | 'amb_waves'
  // 未対応（洗い出した既存出来事のうち専用効果音未実装のもの）
  | 'econ_storage_full'
  | 'dev_worker_harvest'
  | 'mil_scout_ambush'
  | 'sys_save_load'
  | 'bgm_game';

export type AmbientId = 'amb_wind' | 'amb_birds' | 'amb_river' | 'amb_waves';

export type BgmTrackKind = 'title' | 'peace' | 'war';
export type BgmPlaybackMode = 'none' | 'title' | 'peace' | 'war';

export interface BgmTrackEntry {
  id: string;
  name: string;
  kind: BgmTrackKind;
  src: string;
  description: string;
}

export const BGM_PLAYLIST: readonly BgmTrackEntry[] = [
  {
    id: 'title',
    name: 'タイトル（Title Theme）',
    kind: 'title',
    src: '/assets/aistudio/bgm_title_536e5292.mp3',
    description: 'タイトル画面でループ再生される楽曲',
  },
  {
    id: 'peace_classic',
    name: '平穏の調べ（初期平穏BGM）',
    kind: 'peace',
    src: '/assets/aistudio/bgm_peace_a5bbff1e.mp3',
    description: '仕様書16以前から収録されていた平穏時の楽曲',
  },
  {
    id: 'peace_town',
    name: '平穏の町（Town Peace）',
    kind: 'peace',
    src: '/assets/aistudio/Town_Peace_630c48c0.mp3',
    description: '仕様書16で追加された、明るく落ち着いた平穏時の楽曲',
  },
  {
    id: 'peace_theme_2',
    name: '小国の夜明け（平穏BGM）',
    kind: 'peace',
    src: '/assets/aistudio/_______22b157eb.mp3',
    description: '仕様書16で追加された、広がりのある平穏時の楽曲',
  },
  {
    id: 'war',
    name: '戦火の鼓動（戦争BGM）',
    kind: 'war',
    src: '/assets/aistudio/bgm_war_283414c6.mp3',
    description: '開戦・侵攻・戦闘時に再生される楽曲',
  },
] as const;

export interface SoundCatalogEntry {
  id: SoundId;
  category: SoundCategory;
  name: string;
  condition: string;
  callSites: string[];
  supported: boolean;
  isAmbient?: boolean;
  isBgm?: boolean;
  cooldownMs: number;
  maxConcurrent: number;
  bypassCulling?: boolean;
  ducksBgm?: boolean;
  note?: string;
}

export const SOUND_CATALOG: readonly SoundCatalogEntry[] = [
  // === 操作 ===
  {
    id: 'ui_confirm',
    category: '操作',
    name: '決定',
    condition: 'ボタン決定・項目選択・建設仮置き確定・速度変更・視点移動など操作を確定した時',
    callSites: [
      'TitleScreen.tsx（開始・画面遷移・設定変更）',
      'TopUtilityModals.tsx / GameHUD.tsx（UI切替・設定）',
      'GameEngine.startNewGame / setSpeedIndex / togglePause',
      'GameEngine.selectBuildType / rotateBuildPreview / nudgeLockedPlacement',
      'GameEngine.adjustJobCount / createPlayerSquad / updatePlayerSquadOrder',
      'GameEngine.handlePrimaryTap（人物/建物/仮置き選択）',
    ],
    supported: true,
    cooldownMs: 45,
    maxConcurrent: 2,
  },
  {
    id: 'ui_cancel',
    category: '操作',
    name: '取消',
    condition: '建築モード終了・侵略選択解除・撤退・部隊解散・講和拒絶・モーダルを閉じた時',
    callSites: [
      'GameEngine.selectBuildType(null) / clearInvasionTargets',
      'GameEngine.retreatInvasion / disbandPlayerSquad / rejectPeaceProposal',
      'GameEngine.handleKeyDown(Escape) / handlePointerUp(右クリック取消)',
      'TitleScreen.tsx / TopUtilityModals.tsx / GameHUD.tsx（閉じる・戻る）',
    ],
    supported: true,
    cooldownMs: 50,
    maxConcurrent: 2,
  },
  {
    id: 'ui_invalid',
    category: '操作',
    name: 'できない操作',
    condition: '建設不可地点・宮廷未建・停戦中・兵/雑兵不足・到達不能・上限到達など操作が拒否された時',
    callSites: [
      'GameEngine.setSpeedIndex / selectBuildType / confirmLockedPlacement',
      'GameEngine.adjustJobCount / inviteImmigrant / queueSoldierTraining',
      'GameEngine.rallySoldiersAtBarracks / launchInvasion / confirmRoadBatch',
      'GameEngine.createPlayerSquad / updatePlayerSquadOrder / declarePlayerWar',
      'GameEngine.handlePrimaryTap（建設不可地点タップ）',
    ],
    supported: true,
    cooldownMs: 140,
    maxConcurrent: 2,
  },

  // === 開発 ===
  {
    id: 'build_start',
    category: '開発',
    name: '建設開始',
    condition: '建物・道・橋の建設開始、移住者招致または兵訓練を開始した時',
    callSites: [
      'GameEngine.placeBuilding（宮廷以外の建設開始）',
      'GameEngine.confirmRoadBatch（道・橋の一括敷設）',
      'GameEngine.inviteImmigrant（移住者招致開始）',
      'GameEngine.queueSoldierTraining（訓練開始）',
    ],
    supported: true,
    cooldownMs: 90,
    maxConcurrent: 2,
  },
  {
    id: 'build_progress',
    category: '開発',
    name: '建設中',
    condition: '自国の未完成建物が建設進行中で、画面付近に表示されている間（一定間隔）',
    callSites: ['GameEngine.stepSimulation（自国の建設進行ループ）'],
    supported: true,
    cooldownMs: 950,
    maxConcurrent: 2,
  },
  {
    id: 'build_complete',
    category: '開発',
    name: '建設完了',
    condition: '宮廷・各種建物の建設完了、移住者到着、兵舎の召集、講和成立時',
    callSites: [
      'GameEngine.stepSimulation（建物完成 / 移住者到着）',
      'GameEngine.placeBuilding("capital")（宮廷即時建設）',
      'GameEngine.rallySoldiersAtBarracks / acceptPeaceProposal / proposePeace',
    ],
    supported: true,
    cooldownMs: 160,
    maxConcurrent: 2,
  },
  {
    id: 'build_destroy',
    category: '開発',
    name: '建物の破壊',
    condition: '攻撃により建物のHPが0になり破壊された時（宮廷以外も含む）',
    callSites: ['GameEngine.destroyBuilding'],
    supported: true,
    cooldownMs: 160,
    maxConcurrent: 2,
  },

  // === 経済 ===
  {
    id: 'econ_deposit',
    category: '経済',
    name: '資源の搬入',
    condition: '自国の荷運びが宮廷・倉庫へ資源を搬入した時（自国兵の略奪品持ち帰り含む）',
    callSites: [
      'GameEngine.stepSimulation（荷運び unloading 完了時）',
      'GameEngine.stepSimulation（自国兵の略奪品持ち帰り時）',
    ],
    supported: true,
    cooldownMs: 200,
    maxConcurrent: 2,
  },
  {
    id: 'econ_insufficient',
    category: '経済',
    name: '資源不足',
    condition: '木材・食糧などの資源が不足して建設・道/橋・移住者招致・訓練が行えない時',
    callSites: [
      'GameEngine.confirmLockedPlacement（資源不足時）',
      'GameEngine.confirmRoadBatch（木材不足時）',
      'GameEngine.inviteImmigrant（食糧不足時）',
      'GameEngine.queueSoldierTraining（食糧不足時）',
      'GameEngine.handlePrimaryTap（資源不足の仮置き時）',
    ],
    supported: true,
    cooldownMs: 180,
    maxConcurrent: 2,
  },

  // === 軍事 ===
  {
    id: 'mil_train_done',
    category: '軍事',
    name: '訓練完了',
    condition: '自国の兵舎で雑兵から兵士（剣/槍/弓）への訓練が完了した時',
    callSites: ['GameEngine.stepSimulation（訓練キュー完了時）'],
    supported: true,
    cooldownMs: 160,
    maxConcurrent: 2,
  },
  {
    id: 'mil_deploy',
    category: '軍事',
    name: '出陣',
    condition: '侵略出陣・部隊への攻撃命令・決戦突撃・開戦布告を行った時',
    callSites: [
      'GameEngine.launchInvasion / chargeBattle / stepActiveBattle',
      'GameEngine.declarePlayerWar / createPlayerSquad / updatePlayerSquadOrder',
    ],
    supported: true,
    cooldownMs: 280,
    maxConcurrent: 2,
  },
  {
    id: 'mil_melee',
    category: '軍事',
    name: '近接攻撃',
    condition: '画面付近で剣兵・槍兵が近接攻撃を行った時',
    callSites: ['GameEngine.performSoldierAttack（weaponType !== "bow"）'],
    supported: true,
    cooldownMs: 95,
    maxConcurrent: 3,
  },
  {
    id: 'mil_bow',
    category: '軍事',
    name: '弓',
    condition: '画面付近で弓兵が矢を放った時',
    callSites: ['GameEngine.performSoldierAttack（weaponType === "bow"）'],
    supported: true,
    cooldownMs: 110,
    maxConcurrent: 3,
  },
  {
    id: 'mil_raid_horn',
    category: '軍事',
    name: '敵の襲来（角笛）',
    condition: '敵国が自国へ開戦・侵攻した時（画面外でも必ず鳴らし、再生中はBGMを少し下げる）',
    callSites: ['GameEngine.tryAiLaunchInvasion（targetNationId === 0）'],
    supported: true,
    cooldownMs: 2500,
    maxConcurrent: 1,
    bypassCulling: true,
    ducksBgm: true,
  },

  // === 節目 ===
  {
    id: 'milestone_territory',
    category: '節目',
    name: '領土化',
    condition: '宮廷の建設または敵国滅亡時の領土譲渡により自国領土が増えた時',
    callSites: [
      'GameEngine.placeBuilding("capital")',
      'GameEngine.destroyBuilding（自国が敵宮廷を破壊して領土譲渡時）',
    ],
    supported: true,
    cooldownMs: 400,
    maxConcurrent: 1,
    bypassCulling: true,
  },
  {
    id: 'milestone_victory',
    category: '節目',
    name: '勝利',
    condition: 'すべての敵国が滅亡し、勝利が確定した時',
    callSites: ['GameEngine.destroyBuilding（victory = true 時）'],
    supported: true,
    cooldownMs: 1000,
    maxConcurrent: 1,
    bypassCulling: true,
  },
  {
    id: 'milestone_defeat',
    category: '節目',
    name: '敗北',
    condition: '自国の宮廷が破壊され、敗北が確定した時',
    callSites: ['GameEngine.destroyBuilding（defeat = true 時）'],
    supported: true,
    cooldownMs: 1000,
    maxConcurrent: 1,
    bypassCulling: true,
  },

  // === 環境音 ===
  {
    id: 'amb_wind',
    category: '環境音',
    name: '風（環境音）',
    condition: '視点の高さに連動して音量が変化（上空ほど大きく、限界まで拡大すると無音）',
    callSites: ['GameEngine.loop / updateAmbientAudio'],
    supported: true,
    isAmbient: true,
    cooldownMs: 0,
    maxConcurrent: 1,
  },
  {
    id: 'amb_birds',
    category: '環境音',
    name: '小鳥（環境音）',
    condition: '森が画面中央に近く、拡大しているほどはっきり聞こえる（遠い/縮小時は消音）',
    callSites: ['GameEngine.updateAmbientAudio'],
    supported: true,
    isAmbient: true,
    cooldownMs: 0,
    maxConcurrent: 1,
  },
  {
    id: 'amb_river',
    category: '環境音',
    name: '川のせせらぎ（環境音）',
    condition: '川が画面中央に近く、拡大しているほどはっきり聞こえる（遠い/縮小時は消音）',
    callSites: ['GameEngine.updateAmbientAudio'],
    supported: true,
    isAmbient: true,
    cooldownMs: 0,
    maxConcurrent: 1,
  },
  {
    id: 'amb_waves',
    category: '環境音',
    name: '波（環境音）',
    condition: '海など広い水辺が画面中央に近く、拡大しているほどはっきり聞こえる（遠い/縮小時は消音）',
    callSites: ['GameEngine.updateAmbientAudio'],
    supported: true,
    isAmbient: true,
    cooldownMs: 0,
    maxConcurrent: 1,
  },

  // === 以前未対応だった効果音・BGM（すべて対応済） ===
  {
    id: 'econ_storage_full',
    category: '経済',
    name: '作業場の貯蔵満杯',
    condition: '自国の農場・伐採所・石切場の貯蔵が上限60に達した時',
    callSites: ['GameEngine.stepSimulation（作業場の納品で上限60到達時）'],
    supported: true,
    cooldownMs: 2000,
    maxConcurrent: 1,
  },
  {
    id: 'dev_worker_harvest',
    category: '開発',
    name: '現地作業（伐採・採石・農作業）',
    condition: '自国の木こり・石工・農夫が画面付近の現地で作業している時（一定間隔）',
    callSites: ['GameEngine.stepSimulation（現地作業モーション中）'],
    supported: true,
    cooldownMs: 850,
    maxConcurrent: 2,
  },
  {
    id: 'mil_scout_ambush',
    category: '軍事',
    name: '伏兵発見・偵察完了',
    condition: '森林の伏兵を発見・発動した時、または斥候の偵察が完了した時',
    callSites: [
      'GameEngine.updateNationIntel（伏兵発見時）',
      'GameEngine.stepScouts（偵察完了・伏兵発見時）',
      'GameEngine.stepSquads（伏兵解除・迎撃開始時）',
    ],
    supported: true,
    cooldownMs: 600,
    maxConcurrent: 1,
    bypassCulling: true,
  },
  {
    id: 'sys_save_load',
    category: 'その他',
    name: 'セーブ／ロード専用音',
    condition: 'IndexedDBへの手動セーブ・ロード・削除が完了した時',
    callSites: [
      'SaveLoadModal.tsx（手動セーブ・削除完了時）',
      'GameEngine.importSaveData（ロード完了時）',
    ],
    supported: true,
    cooldownMs: 300,
    maxConcurrent: 1,
    bypassCulling: true,
  },
  {
    id: 'bgm_game',
    category: 'その他',
    name: 'ゲーム中BGM（平穏時プレイリスト）',
    condition: '平穏時（攻撃を受けておらず軍事行動もしていない状態）に添付BGMを順次ループ再生',
    callSites: ['GameHUD.tsx（GameBgmPlayer：平穏状態に応じてフェード切替）'],
    supported: true,
    isBgm: true,
    cooldownMs: 0,
    maxConcurrent: 1,
    bypassCulling: true,
  },
] as const;

const CATALOG_MAP = new Map<SoundId, SoundCatalogEntry>(SOUND_CATALOG.map((e) => [e.id, e]));

export interface SoundPlaybackLog {
  id: number;
  timestampMs: number;
  timeText: string;
  soundId: SoundId;
  soundName: string;
  category: SoundCategory;
  source: string;
  isPreview?: boolean;
}

export interface SoundMissedLog {
  id: number;
  timestampMs: number;
  timeText: string;
  soundId: SoundId;
  soundName: string;
  category: SoundCategory;
  reason: string;
  source: string;
}

export interface AmbientLevels {
  wind: number; // 0..1 (normalized display level)
  birds: number;
  river: number;
  waves: number;
}

export interface AudioDebugSnapshot {
  muted: boolean;
  sfxVolume: number;
  ambientVolume: number;
  bgmVolume: number;
  bgmDuckFactor: number;
  effectiveBgmVolume: number;
  bgmEnabledMap: Record<string, boolean>;
  bgmPreviewTrackId: string | null;
  bgmCurrentTrackId: string | null;
  bgmMode: BgmPlaybackMode;
  contextState: AudioContextState | 'uninitialized';
  ambientLevels: AmbientLevels;
  ambientPreviewId: AmbientId | null;
  playbackHistory: SoundPlaybackLog[];
  missedHistory: SoundMissedLog[];
}

function formatNowTime(): string {
  const d = new Date();
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}:${String(d.getSeconds()).padStart(2, '0')}`;
}

class GameAudioEngine {
  private ctx: AudioContext | null = null;
  private sfxMasterGain: GainNode | null = null;
  private ambientMasterGain: GainNode | null = null;
  private bgmMasterGain: GainNode | null = null;
  private bgmPreviewGain: GainNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;

  // 環境音ジェネレータ用ノード
  private ambientInitialized = false;
  private windGain: GainNode | null = null;
  private birdsGain: GainNode | null = null;
  private riverGain: GainNode | null = null;
  private wavesGain: GainNode | null = null;
  private birdNextChirpAt = 0;

  // 音量・ミュート設定
  public muted = false;
  private sfxVolume = 0.8;
  private ambientVolume = 0.65;
  private bgmVolume = 0.6;
  private bgmDuckUntilMs = 0;
  private bgmDuckFactor = 1.0;

  // 環境音レベル（シミュレーション値 & 試聴オーバーライド）
  private targetAmbient: AmbientLevels = { wind: 0, birds: 0, river: 0, waves: 0 };
  private smoothedAmbient: AmbientLevels = { wind: 0, birds: 0, river: 0, waves: 0 };
  private ambientPreviewId: AmbientId | null = null;
  private ambientPreviewUntilMs = 0;

  // Web Audio 統合BGM・試聴（環境音と同一AudioContextで再生し、切替時の途切れを防止）
  private bgmBufferCache = new Map<string, Promise<AudioBuffer | null>>();
  private bgmMode: BgmPlaybackMode = 'none';
  private bgmDesiredTrackId: string | null = null;
  private bgmSource: AudioBufferSourceNode | null = null;
  private bgmCurrentTrackId: string | null = null;
  private bgmStartCtxTime = 0;
  private bgmPausedOffsetSec = 0;
  private bgmIsPlaying = false;
  private bgmPausedForPreview = false;
  private bgmPlayGen = 0;
  private lastPeaceTrackId: string | null = null;
  private bgmFallbackAudio: HTMLAudioElement | null = null;

  private bgmPreviewSource: AudioBufferSourceNode | null = null;
  private bgmPreviewAudio: HTMLAudioElement | null = null;
  private bgmPreviewTrackId: string | null = null;
  private bgmPreviewGen = 0;

  private bgmEnabledMap: Record<string, boolean> = Object.fromEntries(
    BGM_PLAYLIST.map((t) => [t.id, true])
  );

  // 同時再生制限・間隔制限
  private lastPlayedAt = new Map<SoundId, number>();
  private activeVoiceCount = new Map<SoundId, number>();
  private totalActiveVoices = 0;
  private readonly maxTotalVoices = 16;

  // ログ
  private logSeq = 1;
  private playbackHistory: SoundPlaybackLog[] = [];
  private missedHistory: SoundMissedLog[] = [];
  private listeners = new Set<() => void>();
  private lastNotifyMs = 0;

  constructor() {
    if (typeof window !== 'undefined') {
      try {
        const savedSfx = window.localStorage.getItem('tatakai_sfx_vol');
        const savedAmb = window.localStorage.getItem('tatakai_amb_vol');
        const savedBgm = window.localStorage.getItem('tatakai_bgm_vol');
        const savedBgmMap = window.localStorage.getItem('tatakai_bgm_enabled_map');
        if (savedSfx !== null) this.sfxVolume = Math.max(0, Math.min(1, Number(savedSfx)));
        if (savedAmb !== null) this.ambientVolume = Math.max(0, Math.min(1, Number(savedAmb)));
        if (savedBgm !== null) this.bgmVolume = Math.max(0, Math.min(1, Number(savedBgm)));
        if (savedBgmMap) {
          const parsed = JSON.parse(savedBgmMap) as Record<string, unknown>;
          for (const tr of BGM_PLAYLIST) {
            if (typeof parsed[tr.id] === 'boolean') {
              this.bgmEnabledMap[tr.id] = parsed[tr.id] as boolean;
            }
          }
        }
      } catch {
        // ignore storage errors
      }
    }
  }

  public subscribe(fn: () => void): () => void {
    this.listeners.add(fn);
    return () => {
      this.listeners.delete(fn);
    };
  }

  private notifyListeners(force = false): void {
    const now = performance.now();
    if (!force && now - this.lastNotifyMs < 90) return;
    this.lastNotifyMs = now;
    this.listeners.forEach((fn) => fn());
  }

  public getSfxVolume(): number {
    return this.sfxVolume;
  }

  public getAmbientVolume(): number {
    return this.ambientVolume;
  }

  public getBgmVolume(): number {
    return this.bgmVolume;
  }

  public getEffectiveBgmVolume(): number {
    if (this.muted) return 0;
    return Math.max(0, Math.min(1, this.bgmVolume * this.bgmDuckFactor));
  }

  public setMuted(m: boolean): void {
    this.muted = m;
    this.syncMasterGains();
    this.notifyListeners(true);
  }

  public setSfxVolume(v: number): void {
    this.sfxVolume = Math.max(0, Math.min(1, v));
    try {
      window.localStorage.setItem('tatakai_sfx_vol', String(this.sfxVolume));
    } catch {
      // ignore
    }
    this.syncMasterGains();
    this.notifyListeners(true);
  }

  public setAmbientVolume(v: number): void {
    this.ambientVolume = Math.max(0, Math.min(1, v));
    try {
      window.localStorage.setItem('tatakai_amb_vol', String(this.ambientVolume));
    } catch {
      // ignore
    }
    this.syncMasterGains();
    this.notifyListeners(true);
  }

  public setBgmVolume(v: number): void {
    this.bgmVolume = Math.max(0, Math.min(1, v));
    try {
      window.localStorage.setItem('tatakai_bgm_vol', String(this.bgmVolume));
    } catch {
      // ignore
    }
    this.syncMasterGains();
    if (this.bgmPreviewAudio) {
      this.bgmPreviewAudio.volume = Math.max(0.08, this.bgmVolume);
    }
    if (this.bgmFallbackAudio) {
      this.bgmFallbackAudio.volume = this.getEffectiveBgmVolume();
    }
    this.notifyListeners(true);
  }

  public getBgmEnabledMap(): Record<string, boolean> {
    return { ...this.bgmEnabledMap };
  }

  public setBgmTrackEnabled(trackId: string, enabled: boolean): void {
    const tr = BGM_PLAYLIST.find((t) => t.id === trackId);
    if (!tr) return;
    this.bgmEnabledMap[trackId] = enabled;
    try {
      window.localStorage.setItem('tatakai_bgm_enabled_map', JSON.stringify(this.bgmEnabledMap));
    } catch {
      // ignore
    }
    if (this.bgmMode === 'peace' && tr.kind === 'peace') {
      if (!enabled && this.bgmCurrentTrackId === trackId) {
        this.bgmPausedOffsetSec = 0;
        this.stopMainBgmNode(true);
        const next = this.pickNextPeaceTrack(trackId);
        if (next) {
          this.bgmDesiredTrackId = next.id;
          if (!this.bgmPreviewTrackId && !this.muted) {
            void this.startMainBgmTrack(next.id, 0);
          }
        }
      } else if (enabled && !this.bgmIsPlaying && !this.bgmPreviewTrackId && !this.muted) {
        const next = this.pickNextPeaceTrack(this.lastPeaceTrackId);
        if (next) {
          this.bgmDesiredTrackId = next.id;
          void this.startMainBgmTrack(next.id, 0);
        }
      }
    }
    this.notifyListeners(true);
  }

  public getEnabledBgmTracks(): BgmTrackEntry[] {
    return BGM_PLAYLIST.filter((t) => this.bgmEnabledMap[t.id] !== false);
  }

  public getEnabledPeaceTracks(): BgmTrackEntry[] {
    return BGM_PLAYLIST.filter((t) => t.kind === 'peace' && this.bgmEnabledMap[t.id] !== false);
  }

  private pickNextPeaceTrack(excludeId: string | null): BgmTrackEntry | null {
    const enabled = this.getEnabledPeaceTracks();
    if (enabled.length === 0) return null;
    if (enabled.length === 1) return enabled[0];
    const pool = excludeId ? enabled.filter((t) => t.id !== excludeId) : enabled;
    const candidates = pool.length > 0 ? pool : enabled;
    return candidates[Math.floor(Math.random() * candidates.length)];
  }

  private syncMasterGains(): void {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    if (this.sfxMasterGain) {
      const targetSfx = this.muted ? 0 : this.sfxVolume;
      this.sfxMasterGain.gain.setTargetAtTime(targetSfx, now, 0.03);
    }
    if (this.ambientMasterGain) {
      // 環境音はBGMや効果音より小さめにバランス調整（最大 0.20）
      const targetAmb = this.muted ? 0 : this.ambientVolume * 0.2;
      this.ambientMasterGain.gain.setTargetAtTime(targetAmb, now, 0.14);
    }
    if (this.bgmMasterGain) {
      const shouldSound =
        !this.muted && this.bgmMode !== 'none' && !this.bgmPreviewTrackId && this.bgmIsPlaying;
      const targetBgm = shouldSound ? this.getEffectiveBgmVolume() : 0;
      this.bgmMasterGain.gain.setTargetAtTime(targetBgm, now, 0.12);
    }
    if (this.bgmPreviewGain) {
      const targetPreview = this.bgmPreviewTrackId ? Math.max(0.18, this.bgmVolume) : 0;
      this.bgmPreviewGain.gain.setTargetAtTime(targetPreview, now, 0.05);
    }
    if (this.bgmFallbackAudio) {
      this.bgmFallbackAudio.muted = this.muted || Boolean(this.bgmPreviewTrackId);
      this.bgmFallbackAudio.volume = this.getEffectiveBgmVolume();
    }
  }

  /** ユーザー操作時にAudioContextを解除・初期化 */
  public unlock(): void {
    const ctx = this.ensureContext(true);
    if (ctx && (ctx.state === 'suspended' || (ctx.state as string) === 'interrupted')) {
      ctx.resume().then(() => {
        this.syncMasterGains();
        if (this.bgmMode !== 'none' && !this.bgmPreviewTrackId && !this.bgmIsPlaying && !this.muted) {
          this.ensureMainBgmStarted();
        }
        this.notifyListeners(true);
      }).catch(() => {});
    } else if (ctx && ctx.state === 'running') {
      if (this.bgmMode !== 'none' && !this.bgmPreviewTrackId && !this.bgmIsPlaying && !this.muted) {
        this.ensureMainBgmStarted();
      }
    }
  }

  private ensureContext(allowCreate: boolean): AudioContext | null {
    if (typeof window === 'undefined') return null;
    if (!this.ctx && allowCreate) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (AudioCtx) {
        this.ctx = new AudioCtx();
        this.sfxMasterGain = this.ctx.createGain();
        this.sfxMasterGain.gain.value = this.muted ? 0 : this.sfxVolume;
        this.sfxMasterGain.connect(this.ctx.destination);

        this.ambientMasterGain = this.ctx.createGain();
        this.ambientMasterGain.gain.value = this.muted ? 0 : this.ambientVolume * 0.2;
        this.ambientMasterGain.connect(this.ctx.destination);

        this.bgmMasterGain = this.ctx.createGain();
        this.bgmMasterGain.gain.value = 0;
        this.bgmMasterGain.connect(this.ctx.destination);

        this.bgmPreviewGain = this.ctx.createGain();
        this.bgmPreviewGain.gain.value = 0;
        this.bgmPreviewGain.connect(this.ctx.destination);

        this.noiseBuffer = this.createNoiseBuffer(this.ctx, 3.0);
        this.initAmbientGraph(this.ctx);
      }
    }
    return this.ctx;
  }

  private createNoiseBuffer(ctx: AudioContext, seconds: number): AudioBuffer {
    const length = Math.floor(ctx.sampleRate * seconds);
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    let b0 = 0, b1 = 0, b2 = 0;
    for (let i = 0; i < length; i++) {
      const white = Math.random() * 2 - 1;
      // 柔らかいピンク風ノイズにして耳障りな高域を抑える
      b0 = 0.997 * b0 + white * 0.029;
      b1 = 0.985 * b1 + white * 0.032;
      b2 = 0.950 * b2 + white * 0.048;
      data[i] = Math.max(-1, Math.min(1, (b0 + b1 + b2 + white * 0.14) * 1.3));
    }
    return buffer;
  }

  private initAmbientGraph(ctx: AudioContext): void {
    if (this.ambientInitialized || !this.ambientMasterGain || !this.noiseBuffer) return;
    this.ambientInitialized = true;

    // 1. 風（柔らかい帯域通過フィルタ＋緩やかなLFO揺らぎ）
    const windSrc = ctx.createBufferSource();
    windSrc.buffer = this.noiseBuffer;
    windSrc.loop = true;
    const windFilter = ctx.createBiquadFilter();
    windFilter.type = 'bandpass';
    windFilter.frequency.value = 340;
    windFilter.Q.value = 1.4;
    const windLfo = ctx.createOscillator();
    windLfo.frequency.value = 0.16;
    const windLfoGain = ctx.createGain();
    windLfoGain.gain.value = 110;
    windLfo.connect(windLfoGain);
    windLfoGain.connect(windFilter.frequency);
    this.windGain = ctx.createGain();
    this.windGain.gain.value = 0.0;
    windSrc.connect(windFilter);
    windFilter.connect(this.windGain);
    this.windGain.connect(this.ambientMasterGain);
    windSrc.start();
    windLfo.start();

    // 2. 小鳥（個別のさえずりパルスを受けるバス）
    this.birdsGain = ctx.createGain();
    this.birdsGain.gain.value = 0.0;
    this.birdsGain.connect(this.ambientMasterGain);

    // 3. 川のせせらぎ（2帯域の流水ノイズ＋細かな揺らぎ）
    const riverSrc = ctx.createBufferSource();
    riverSrc.buffer = this.noiseBuffer;
    riverSrc.loop = true;
    const riverBp1 = ctx.createBiquadFilter();
    riverBp1.type = 'bandpass';
    riverBp1.frequency.value = 720;
    riverBp1.Q.value = 1.1;
    const riverBp2 = ctx.createBiquadFilter();
    riverBp2.type = 'bandpass';
    riverBp2.frequency.value = 1480;
    riverBp2.Q.value = 1.8;
    const riverLfo = ctx.createOscillator();
    riverLfo.frequency.value = 3.8;
    const riverLfoGain = ctx.createGain();
    riverLfoGain.gain.value = 180;
    riverLfo.connect(riverLfoGain);
    riverLfoGain.connect(riverBp1.frequency);
    this.riverGain = ctx.createGain();
    this.riverGain.gain.value = 0.0;
    riverSrc.connect(riverBp1);
    riverSrc.connect(riverBp2);
    riverBp1.connect(this.riverGain);
    riverBp2.connect(this.riverGain);
    this.riverGain.connect(this.ambientMasterGain);
    riverSrc.start();
    riverLfo.start();

    // 4. 波（海などの広い水辺：ゆっくり寄せ引くローパスノイズ）
    const wavesSrc = ctx.createBufferSource();
    wavesSrc.buffer = this.noiseBuffer;
    wavesSrc.loop = true;
    const wavesLp = ctx.createBiquadFilter();
    wavesLp.type = 'lowpass';
    wavesLp.frequency.value = 320;
    wavesLp.Q.value = 0.8;
    const waveSwellGain = ctx.createGain();
    waveSwellGain.gain.value = 0.55;
    const waveLfo = ctx.createOscillator();
    waveLfo.frequency.value = 0.17; // 約5.8秒周期の波
    const waveFreqLfoGain = ctx.createGain();
    waveFreqLfoGain.gain.value = 210;
    waveLfo.connect(waveFreqLfoGain);
    waveFreqLfoGain.connect(wavesLp.frequency);
    const waveAmpLfoGain = ctx.createGain();
    waveAmpLfoGain.gain.value = 0.42;
    waveLfo.connect(waveAmpLfoGain);
    waveAmpLfoGain.connect(waveSwellGain.gain);
    this.wavesGain = ctx.createGain();
    this.wavesGain.gain.value = 0.0;
    wavesSrc.connect(wavesLp);
    wavesLp.connect(waveSwellGain);
    waveSwellGain.connect(this.wavesGain);
    this.wavesGain.connect(this.ambientMasterGain);
    wavesSrc.start();
    waveLfo.start();
  }

  /** 互換保持（仕様書16：風の音量は視点の高さ連動に変更） */
  public notifyZoomActivity(_intensity = 0): void {
    // no-op
  }

  /** 試聴画面で特定環境音を3秒間プレビュー再生 */
  public previewAmbient(id: AmbientId): void {
    this.unlock();
    this.ambientPreviewId = id;
    this.ambientPreviewUntilMs = performance.now() + 3200;
    const entry = CATALOG_MAP.get(id);
    if (entry) {
      this.recordPlayback(entry, '試聴画面プレビュー', true);
    }
    this.notifyListeners(true);
  }

  private loadBgmBuffer(trackId: string): Promise<AudioBuffer | null> {
    const existing = this.bgmBufferCache.get(trackId);
    if (existing) return existing;
    const track = BGM_PLAYLIST.find((t) => t.id === trackId);
    if (!track) return Promise.resolve(null);
    const ctx = this.ensureContext(true);
    if (!ctx) return Promise.resolve(null);
    const promise = fetch(track.src)
      .then((res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return res.arrayBuffer();
      })
      .then((buf) => ctx.decodeAudioData(buf))
      .catch(() => null);
    this.bgmBufferCache.set(trackId, promise);
    return promise;
  }

  private stopMainBgmNode(resetOffset: boolean): void {
    this.bgmPlayGen++;
    if (this.bgmSource) {
      const src = this.bgmSource;
      this.bgmSource = null;
      src.onended = null;
      if (!resetOffset && this.ctx) {
        const elapsed = Math.max(0, this.ctx.currentTime - this.bgmStartCtxTime);
        const dur = src.buffer?.duration ?? 0;
        const rawOffset = this.bgmPausedOffsetSec + elapsed;
        this.bgmPausedOffsetSec = dur > 0 ? (src.loop ? rawOffset % dur : Math.min(rawOffset, Math.max(0, dur - 0.05))) : 0;
      }
      try {
        src.stop();
      } catch {
        // already stopped
      }
      try {
        src.disconnect();
      } catch {
        // ignore
      }
    }
    if (this.bgmFallbackAudio) {
      if (!resetOffset) {
        this.bgmPausedOffsetSec = this.bgmFallbackAudio.currentTime || 0;
      }
      this.bgmFallbackAudio.pause();
      if (resetOffset) {
        this.bgmFallbackAudio.currentTime = 0;
      }
    }
    if (resetOffset) {
      this.bgmPausedOffsetSec = 0;
    }
    this.bgmIsPlaying = false;
  }

  private async startMainBgmTrack(trackId: string, offsetSec: number): Promise<void> {
    const track = BGM_PLAYLIST.find((t) => t.id === trackId);
    if (!track) return;
    if (this.muted || this.bgmMode === 'none' || this.bgmPreviewTrackId) {
      this.bgmDesiredTrackId = trackId;
      return;
    }
    const gen = ++this.bgmPlayGen;
    const ctx = this.ensureContext(true);
    if (!ctx || !this.bgmMasterGain) return;

    if (track.kind === 'peace') {
      this.lastPeaceTrackId = track.id;
    }
    this.bgmCurrentTrackId = track.id;
    this.bgmDesiredTrackId = track.id;

    const buffer = await this.loadBgmBuffer(track.id);
    if (
      gen !== this.bgmPlayGen ||
      this.muted ||
      String(this.bgmMode) === 'none' ||
      this.bgmPreviewTrackId
    ) {
      return;
    }

    if (buffer) {
      if (this.bgmFallbackAudio) {
        this.bgmFallbackAudio.pause();
      }
      if (this.bgmSource) {
        this.bgmSource.onended = null;
        try {
          this.bgmSource.stop();
        } catch {
          // ignore
        }
        try {
          this.bgmSource.disconnect();
        } catch {
          // ignore
        }
        this.bgmSource = null;
      }
      const safeOffset = buffer.duration > 0 ? Math.max(0, Math.min(offsetSec, Math.max(0, buffer.duration - 0.05))) : 0;
      const src = ctx.createBufferSource();
      src.buffer = buffer;
      src.loop = track.kind !== 'peace';
      src.connect(this.bgmMasterGain);
      this.bgmSource = src;
      this.bgmStartCtxTime = ctx.currentTime;
      this.bgmPausedOffsetSec = safeOffset;
      this.bgmIsPlaying = true;
      src.onended = () => {
        if (gen !== this.bgmPlayGen || this.bgmSource !== src) return;
        this.bgmSource = null;
        this.bgmIsPlaying = false;
        this.bgmPausedOffsetSec = 0;
        if (this.bgmMode === 'peace' && !this.bgmPreviewTrackId && !this.muted) {
          const next = this.pickNextPeaceTrack(track.id);
          if (next) {
            void this.startMainBgmTrack(next.id, 0);
          }
        }
        this.notifyListeners(true);
      };
      this.bgmMasterGain.gain.setTargetAtTime(this.getEffectiveBgmVolume(), ctx.currentTime, 0.25);
      src.start(0, safeOffset);
      this.notifyListeners(true);
      return;
    }

    // Fallback: HTMLAudioElement（デコード不可環境のみ）
    if (typeof window === 'undefined') return;
    if (!this.bgmFallbackAudio) {
      this.bgmFallbackAudio = new Audio();
      this.bgmFallbackAudio.preload = 'auto';
    }
    const audio = this.bgmFallbackAudio;
    if (!audio.src.endsWith(track.src)) {
      audio.src = track.src;
      audio.load();
    }
    audio.loop = track.kind !== 'peace';
    audio.muted = this.muted;
    audio.volume = this.getEffectiveBgmVolume();
    audio.onended = () => {
      if (this.bgmMode === 'peace' && !this.bgmPreviewTrackId && !this.muted) {
        const next = this.pickNextPeaceTrack(track.id);
        if (next) {
          void this.startMainBgmTrack(next.id, 0);
        }
      }
    };
    try {
      if (offsetSec > 0) audio.currentTime = offsetSec;
    } catch {
      // ignore seek errors before metadata ready
    }
    this.bgmIsPlaying = true;
    audio.play().catch(() => {
      this.bgmIsPlaying = false;
    });
    this.notifyListeners(true);
  }

  private ensureMainBgmStarted(): void {
    if (this.bgmMode === 'none' || this.bgmPreviewTrackId || this.muted) return;
    if (this.bgmIsPlaying && this.bgmSource) return;

    let targetId = this.bgmDesiredTrackId;
    if (this.bgmMode === 'title') {
      targetId = 'title';
    } else if (this.bgmMode === 'war') {
      targetId = 'war';
    } else if (this.bgmMode === 'peace') {
      const currentOk =
        targetId &&
        BGM_PLAYLIST.some((t) => t.id === targetId && t.kind === 'peace' && this.bgmEnabledMap[t.id] !== false);
      if (!currentOk) {
        targetId = this.pickNextPeaceTrack(this.lastPeaceTrackId)?.id ?? null;
      }
    }
    if (!targetId) return;
    void this.startMainBgmTrack(targetId, this.bgmPausedOffsetSec);
  }

  /** タイトル・平穏・戦争・無音のBGMモード切替（AudioContext内で環境音を途切れさせずに切替） */
  public setBgmMode(mode: BgmPlaybackMode): void {
    const prevMode = this.bgmMode;
    this.bgmMode = mode;

    if (mode === 'none') {
      this.bgmDesiredTrackId = null;
      this.bgmPausedForPreview = false;
      this.stopMainBgmNode(true);
      this.syncMasterGains();
      this.notifyListeners(true);
      return;
    }

    if (prevMode !== mode) {
      this.bgmPausedOffsetSec = 0;
      if (mode === 'title') {
        this.bgmDesiredTrackId = 'title';
      } else if (mode === 'war') {
        this.bgmDesiredTrackId = 'war';
      } else {
        const next = this.pickNextPeaceTrack(this.lastPeaceTrackId);
        this.bgmDesiredTrackId = next?.id ?? null;
      }
      if (!this.bgmPreviewTrackId) {
        this.stopMainBgmNode(true);
        if (!this.muted && this.ctx && this.ctx.state === 'running') {
          this.ensureMainBgmStarted();
        }
      }
    } else if (!this.bgmPreviewTrackId && !this.bgmIsPlaying && !this.muted && this.ctx && this.ctx.state === 'running') {
      this.ensureMainBgmStarted();
    }
    this.syncMasterGains();
    this.notifyListeners(true);
  }

  private stopPreviewNodesOnly(): void {
    this.bgmPreviewGen++;
    if (this.bgmPreviewSource) {
      const src = this.bgmPreviewSource;
      this.bgmPreviewSource = null;
      src.onended = null;
      try {
        src.stop();
      } catch {
        // ignore
      }
      try {
        src.disconnect();
      } catch {
        // ignore
      }
    }
    if (this.bgmPreviewAudio) {
      this.bgmPreviewAudio.pause();
      this.bgmPreviewAudio.currentTime = 0;
      this.bgmPreviewAudio = null;
    }
  }

  /** 試聴画面でBGMプレビューを停止し、一時停止していた元のBGMを続きから再開 */
  public stopBgmPreview(): void {
    const hadPreview = Boolean(this.bgmPreviewTrackId || this.bgmPreviewSource || this.bgmPreviewAudio);
    const shouldResume = this.bgmPausedForPreview;
    this.stopPreviewNodesOnly();
    this.bgmPreviewTrackId = null;
    this.bgmPausedForPreview = false;
    this.syncMasterGains();

    if (shouldResume && this.bgmMode !== 'none' && !this.muted) {
      const resumeId = this.bgmDesiredTrackId ?? this.bgmCurrentTrackId;
      const resumeOffset = this.bgmPausedOffsetSec;
      if (resumeId) {
        void this.startMainBgmTrack(resumeId, resumeOffset);
      } else {
        this.ensureMainBgmStarted();
      }
    }
    if (hadPreview || shouldResume) {
      this.notifyListeners(true);
    }
  }

  /** 試聴画面で指定BGMトラックを試聴（現在のBGMを一時停止し、停止/終了時に続きから再開） */
  public previewBgmTrack(trackId: string): void {
    this.unlock();
    if (typeof window === 'undefined') return;
    if (this.bgmPreviewTrackId === trackId) {
      this.stopBgmPreview();
      return;
    }
    const track = BGM_PLAYLIST.find((t) => t.id === trackId) ?? BGM_PLAYLIST[0];
    if (!track) return;

    // すでに別トラック試聴中ならプレビューだけ止め、元のBGM再開フラグは維持
    const wasPausedForPreview = this.bgmPausedForPreview;
    this.stopPreviewNodesOnly();

    // 通常BGMが再生中なら再生位置を保存して一時停止
    if (!wasPausedForPreview && this.bgmIsPlaying) {
      this.bgmPausedForPreview = true;
      this.stopMainBgmNode(false);
    } else if (!wasPausedForPreview && this.bgmMode !== 'none') {
      this.bgmPausedForPreview = true;
    }

    this.bgmPreviewTrackId = track.id;
    const gen = ++this.bgmPreviewGen;
    this.syncMasterGains();

    const entry = CATALOG_MAP.get('bgm_game');
    if (entry) {
      this.recordPlayback(entry, `BGM試聴（${track.name}）`, true);
    }
    this.notifyListeners(true);

    const ctx = this.ensureContext(true);
    if (ctx && this.bgmPreviewGain) {
      void this.loadBgmBuffer(track.id).then((buffer) => {
        if (gen !== this.bgmPreviewGen || this.bgmPreviewTrackId !== track.id) return;
        if (buffer && this.ctx && this.bgmPreviewGain) {
          const src = this.ctx.createBufferSource();
          src.buffer = buffer;
          src.loop = false;
          src.connect(this.bgmPreviewGain);
          this.bgmPreviewSource = src;
          src.onended = () => {
            if (gen !== this.bgmPreviewGen || this.bgmPreviewSource !== src) return;
            this.stopBgmPreview();
          };
          this.bgmPreviewGain.gain.setTargetAtTime(Math.max(0.18, this.bgmVolume), this.ctx.currentTime, 0.04);
          src.start(0, 0);
          return;
        }
        // Fallback: HTMLAudioElement
        const fallback = new Audio(track.src);
        fallback.volume = Math.max(0.15, this.bgmVolume);
        fallback.onended = () => {
          if (this.bgmPreviewTrackId === track.id) this.stopBgmPreview();
        };
        this.bgmPreviewAudio = fallback;
        fallback.play().catch(() => {
          if (this.bgmPreviewTrackId === track.id) this.stopBgmPreview();
        });
      });
    }
  }

  /** 試聴画面でゲーム中BGMをプレビュー再生 */
  public previewBgm(): void {
    const first = BGM_PLAYLIST.find((t) => t.kind === 'peace') ?? BGM_PLAYLIST[0];
    if (first) this.previewBgmTrack(first.id);
  }

  /** 毎フレーム呼ばれる環境音＆BGMダッキング更新 */
  public updateFrame(
    dtReal: number,
    spatialTargets: { birds: number; river: number; waves: number; windHeightFactor?: number; isPlaying: boolean }
  ): void {
    const nowMs = performance.now();

    // iPadOS Safari等で interrupted / suspended になったAudioContextを自動復帰試行
    if (this.ctx && (this.ctx.state === 'suspended' || (this.ctx.state as string) === 'interrupted')) {
      this.ctx.resume().catch(() => {});
    }

    // BGMダッキングのなめらかな復帰
    const targetDuck = nowMs < this.bgmDuckUntilMs ? 0.32 : 1.0;
    const prevDuck = this.bgmDuckFactor;
    const duckAlpha = 1 - Math.exp(-dtReal * (targetDuck < this.bgmDuckFactor ? 14 : 2.8));
    this.bgmDuckFactor += (targetDuck - this.bgmDuckFactor) * duckAlpha;
    if (Math.abs(prevDuck - this.bgmDuckFactor) > 0.004) {
      if (this.ctx && this.bgmMasterGain && !this.muted && !this.bgmPreviewTrackId && this.bgmIsPlaying) {
        this.bgmMasterGain.gain.setTargetAtTime(this.getEffectiveBgmVolume(), this.ctx.currentTime, 0.06);
      }
      if (this.bgmFallbackAudio && !this.muted && !this.bgmPreviewTrackId) {
        this.bgmFallbackAudio.volume = this.getEffectiveBgmVolume();
      }
      this.notifyListeners(false);
    }

    // 仕様書16：風の音量は視点の高さだけで決める（上空ほど大、限界まで拡大=0で無音）
    const isPlaying = spatialTargets.isPlaying;
    const hFactor = Math.max(0, Math.min(1, spatialTargets.windHeightFactor ?? 0));
    this.targetAmbient.wind = isPlaying ? hFactor : 0;
    this.targetAmbient.birds = isPlaying ? spatialTargets.birds : 0;
    this.targetAmbient.river = isPlaying ? spatialTargets.river : 0;
    this.targetAmbient.waves = isPlaying ? spatialTargets.waves : 0;

    // プレビュー中なら該当環境音を一時的に85%へ
    const previewActive = this.ambientPreviewId && nowMs < this.ambientPreviewUntilMs ? this.ambientPreviewId : null;
    if (!previewActive && this.ambientPreviewId) {
      this.ambientPreviewId = null;
    }

    const effWind = previewActive === 'amb_wind' ? 0.85 : this.targetAmbient.wind;
    const effBirds = previewActive === 'amb_birds' ? 0.85 : this.targetAmbient.birds;
    const effRiver = previewActive === 'amb_river' ? 0.85 : this.targetAmbient.river;
    const effWaves = previewActive === 'amb_waves' ? 0.85 : this.targetAmbient.waves;

    // 急激な切り替えを防ぐなめらか補間
    const smoothAlpha = 1 - Math.exp(-dtReal * 3.2);
    this.smoothedAmbient.wind += (effWind - this.smoothedAmbient.wind) * smoothAlpha;
    this.smoothedAmbient.birds += (effBirds - this.smoothedAmbient.birds) * smoothAlpha;
    this.smoothedAmbient.river += (effRiver - this.smoothedAmbient.river) * smoothAlpha;
    this.smoothedAmbient.waves += (effWaves - this.smoothedAmbient.waves) * smoothAlpha;

    if (this.ctx && this.ctx.state === 'running' && this.ambientInitialized) {
      const now = this.ctx.currentTime;
      this.windGain?.gain.setTargetAtTime(this.smoothedAmbient.wind * 0.72, now, 0.18);
      this.birdsGain?.gain.setTargetAtTime(this.smoothedAmbient.birds * 0.85, now, 0.22);
      this.riverGain?.gain.setTargetAtTime(this.smoothedAmbient.river * 0.8, now, 0.22);
      this.wavesGain?.gain.setTargetAtTime(this.smoothedAmbient.waves * 0.95, now, 0.25);

      // 小鳥のさえずり合成（音量が十分ある時のみ定期生成）
      if (!this.muted && this.ambientVolume > 0.01 && this.smoothedAmbient.birds > 0.035) {
        if (nowMs >= this.birdNextChirpAt) {
          this.triggerBirdChirp(this.ctx);
          this.birdNextChirpAt = nowMs + 750 + Math.random() * 1900;
        }
      }
    }

    this.notifyListeners(false);
  }

  private triggerBirdChirp(ctx: AudioContext): void {
    if (!this.birdsGain) return;
    const now = ctx.currentTime;
    const notes = 2 + Math.floor(Math.random() * 3);
    const baseFreq = 2400 + Math.random() * 1300;
    for (let i = 0; i < notes; i++) {
      const t = now + i * (0.09 + Math.random() * 0.05);
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'sine';
      const f0 = baseFreq * (0.9 + Math.random() * 0.28);
      const f1 = f0 * (1.18 + Math.random() * 0.24);
      osc.frequency.setValueAtTime(f0, t);
      osc.frequency.exponentialRampToValueAtTime(f1, t + 0.05);
      osc.frequency.exponentialRampToValueAtTime(f0 * 0.95, t + 0.085);
      g.gain.setValueAtTime(0.001, t);
      g.gain.linearRampToValueAtTime(0.24, t + 0.015);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.09);
      osc.connect(g);
      g.connect(this.birdsGain);
      osc.start(t);
      osc.stop(t + 0.1);
    }
  }

  /**
   * 統一効果音再生エントリーポイント
   * @param id 一覧表の音ID
   * @param source 呼び出し元の説明
   * @param opts isPreview: 試聴ボタンからの再生, isOffscreen: 画面外発生か
   */
  public play(
    id: SoundId,
    source = 'ゲーム内イベント',
    opts?: { isPreview?: boolean; isOffscreen?: boolean }
  ): boolean {
    const entry = CATALOG_MAP.get(id);
    if (!entry) return false;

    if (entry.isAmbient) {
      this.previewAmbient(id as AmbientId);
      return true;
    }

    if (entry.isBgm) {
      this.previewBgm();
      return true;
    }

    if (!entry.supported) {
      this.recordMissed(entry, '未対応（専用効果音未実装）', source);
      return false;
    }

    const isPreview = Boolean(opts?.isPreview);

    if (isPreview) {
      this.unlock();
    }

    // 画面外カリング（敵襲来角笛や節目は bypassCulling により必ず鳴らす）
    if (!isPreview && opts?.isOffscreen && !entry.bypassCulling) {
      this.recordMissed(entry, '画面外・遠方のため省略', source);
      return false;
    }

    if (this.muted && !isPreview) {
      this.recordMissed(entry, 'ミュート中', source);
      return false;
    }

    if (this.sfxVolume <= 0.005) {
      this.recordMissed(entry, '効果音量が0%', source);
      return false;
    }

    const nowMs = performance.now();

    // 同じ音の間隔制限
    if (!isPreview && entry.cooldownMs > 0) {
      const last = this.lastPlayedAt.get(id) ?? -Infinity;
      if (nowMs - last < entry.cooldownMs) {
        this.recordMissed(entry, `連続間隔制限（${entry.cooldownMs}ms以内）`, source);
        return false;
      }
    }

    // 同じ音の同時再生数制限
    const currentVoices = this.activeVoiceCount.get(id) ?? 0;
    if (!isPreview && currentVoices >= entry.maxConcurrent) {
      this.recordMissed(entry, `同時再生数上限（最大${entry.maxConcurrent}音）`, source);
      return false;
    }

    if (!isPreview && this.totalActiveVoices >= this.maxTotalVoices && !entry.bypassCulling) {
      this.recordMissed(entry, `全体同時発音上限（${this.maxTotalVoices}音）`, source);
      return false;
    }

    const ctx = this.ensureContext(true);
    if (!ctx || !this.sfxMasterGain) {
      this.recordMissed(entry, 'Web Audio非対応環境', source);
      return false;
    }

    if (ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
      if (!isPreview) {
        this.recordMissed(entry, '音声再生待機中（初回操作前）', source);
        return false;
      }
    }

    // 試聴時はミュート状態でも聞こえるよう一時接続先を調整
    const destNode: AudioNode =
      isPreview && this.muted ? ctx.destination : this.sfxMasterGain;

    this.lastPlayedAt.set(id, nowMs);
    this.activeVoiceCount.set(id, currentVoices + 1);
    this.totalActiveVoices += 1;

    const durationMs = this.synthesizeSfx(ctx, destNode, id, isPreview);

    if (entry.ducksBgm) {
      this.bgmDuckUntilMs = Math.max(this.bgmDuckUntilMs, nowMs + Math.max(2200, durationMs));
      this.notifyListeners(true);
    }

    window.setTimeout(() => {
      const c = this.activeVoiceCount.get(id) ?? 1;
      this.activeVoiceCount.set(id, Math.max(0, c - 1));
      this.totalActiveVoices = Math.max(0, this.totalActiveVoices - 1);
    }, durationMs);

    this.recordPlayback(entry, source, isPreview);
    return true;
  }

  private recordPlayback(entry: SoundCatalogEntry, source: string, isPreview: boolean): void {
    this.playbackHistory.unshift({
      id: this.logSeq++,
      timestampMs: Date.now(),
      timeText: formatNowTime(),
      soundId: entry.id,
      soundName: entry.name,
      category: entry.category,
      source,
      isPreview,
    });
    if (this.playbackHistory.length > 40) {
      this.playbackHistory.length = 40;
    }
    this.notifyListeners(true);
  }

  private recordMissed(entry: SoundCatalogEntry, reason: string, source: string): void {
    // 直近と同じ音・同じ理由が0.8秒以内に連続した場合はスパム防止で先頭だけ残す
    const head = this.missedHistory[0];
    const now = Date.now();
    if (head && head.soundId === entry.id && head.reason === reason && now - head.timestampMs < 800) {
      return;
    }
    this.missedHistory.unshift({
      id: this.logSeq++,
      timestampMs: now,
      timeText: formatNowTime(),
      soundId: entry.id,
      soundName: entry.name,
      category: entry.category,
      reason,
      source,
    });
    if (this.missedHistory.length > 40) {
      this.missedHistory.length = 40;
    }
    this.notifyListeners(true);
  }

  public clearLogs(): void {
    this.playbackHistory = [];
    this.missedHistory = [];
    this.notifyListeners(true);
  }

  public getDebugSnapshot(): AudioDebugSnapshot {
    const scale = this.muted ? 0 : this.ambientVolume;
    return {
      muted: this.muted,
      sfxVolume: this.sfxVolume,
      ambientVolume: this.ambientVolume,
      bgmVolume: this.bgmVolume,
      bgmDuckFactor: this.bgmDuckFactor,
      effectiveBgmVolume: this.getEffectiveBgmVolume(),
      bgmEnabledMap: { ...this.bgmEnabledMap },
      bgmPreviewTrackId: this.bgmPreviewTrackId,
      bgmCurrentTrackId: this.bgmCurrentTrackId,
      bgmMode: this.bgmMode,
      contextState: this.ctx ? this.ctx.state : 'uninitialized',
      ambientLevels: {
        wind: Math.min(1, this.smoothedAmbient.wind * scale),
        birds: Math.min(1, this.smoothedAmbient.birds * scale),
        river: Math.min(1, this.smoothedAmbient.river * scale),
        waves: Math.min(1, this.smoothedAmbient.waves * scale),
      },
      ambientPreviewId: this.ambientPreviewId,
      playbackHistory: this.playbackHistory.slice(),
      missedHistory: this.missedHistory.slice(),
    };
  }

  // === Web Audio API 効果音シンセサイザー ===

  private synthesizeSfx(
    ctx: AudioContext,
    dest: AudioNode,
    id: SoundId,
    isPreview: boolean
  ): number {
    const now = ctx.currentTime;
    const previewTrim = isPreview && this.muted ? Math.max(0.2, this.sfxVolume) : 1.0;

    const addTone = (
      type: OscillatorType,
      freqStart: number,
      freqEnd: number,
      startOffset: number,
      dur: number,
      peakGain: number
    ) => {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      const t = now + startOffset;
      osc.type = type;
      osc.frequency.setValueAtTime(Math.max(20, freqStart), t);
      if (Math.abs(freqEnd - freqStart) > 0.5) {
        osc.frequency.exponentialRampToValueAtTime(Math.max(20, freqEnd), t + dur);
      }
      g.gain.setValueAtTime(0.0008, t);
      g.gain.linearRampToValueAtTime(peakGain * previewTrim, t + Math.min(0.018, dur * 0.25));
      g.gain.exponentialRampToValueAtTime(0.0008, t + dur);
      osc.connect(g);
      g.connect(dest);
      osc.start(t);
      osc.stop(t + dur + 0.02);
    };

    const addNoise = (
      filterType: BiquadFilterType,
      freqStart: number,
      freqEnd: number,
      q: number,
      startOffset: number,
      dur: number,
      peakGain: number
    ) => {
      if (!this.noiseBuffer) return;
      const src = ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      const filter = ctx.createBiquadFilter();
      filter.type = filterType;
      const t = now + startOffset;
      filter.frequency.setValueAtTime(Math.max(40, freqStart), t);
      if (Math.abs(freqEnd - freqStart) > 1) {
        filter.frequency.exponentialRampToValueAtTime(Math.max(40, freqEnd), t + dur);
      }
      filter.Q.value = q;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.001, t);
      g.gain.linearRampToValueAtTime(peakGain * previewTrim, t + Math.min(0.015, dur * 0.2));
      g.gain.exponentialRampToValueAtTime(0.001, t + dur);
      src.connect(filter);
      filter.connect(g);
      g.connect(dest);
      src.start(t);
      src.stop(t + dur + 0.02);
    };

    switch (id) {
      case 'ui_confirm': {
        addTone('triangle', 600, 320, 0, 0.065, 0.11);
        return 90;
      }
      case 'ui_cancel': {
        addTone('triangle', 360, 185, 0, 0.085, 0.1);
        return 110;
      }
      case 'ui_invalid': {
        addTone('sawtooth', 165, 130, 0, 0.08, 0.06);
        addTone('sawtooth', 145, 110, 0.09, 0.11, 0.06);
        return 220;
      }
      case 'build_start': {
        addTone('sine', 210, 82, 0, 0.15, 0.22);
        addNoise('bandpass', 720, 420, 2.0, 0, 0.09, 0.12);
        return 180;
      }
      case 'build_progress': {
        // トントンと軽やかな大工の木槌音
        addTone('triangle', 480, 260, 0, 0.055, 0.075);
        addNoise('bandpass', 1200, 850, 2.5, 0, 0.045, 0.06);
        addTone('triangle', 520, 280, 0.16, 0.055, 0.065);
        return 240;
      }
      case 'build_complete': {
        [523.25, 659.25, 783.99].forEach((f, idx) => {
          addTone('sine', f, f, idx * 0.075, 0.42, 0.12);
        });
        return 580;
      }
      case 'build_destroy': {
        addTone('sine', 125, 36, 0, 0.52, 0.28);
        addNoise('lowpass', 950, 160, 0.8, 0, 0.58, 0.26);
        addNoise('bandpass', 1900, 750, 2.0, 0.08, 0.25, 0.11);
        return 620;
      }
      case 'econ_deposit': {
        addTone('sine', 240, 130, 0, 0.11, 0.12);
        addTone('sine', 784, 784, 0.05, 0.22, 0.09);
        addTone('sine', 1046.5, 1046.5, 0.11, 0.26, 0.09);
        return 380;
      }
      case 'econ_insufficient': {
        addTone('triangle', 290, 240, 0, 0.09, 0.1);
        addTone('triangle', 210, 160, 0.1, 0.15, 0.1);
        return 280;
      }
      case 'mil_train_done': {
        addTone('sine', 160, 62, 0, 0.2, 0.24);
        addNoise('highpass', 1800, 3200, 1.4, 0.04, 0.16, 0.08);
        addTone('triangle', 660, 880, 0.06, 0.22, 0.1);
        return 300;
      }
      case 'mil_deploy': {
        // 陣太鼓＋出陣の号令ブラス
        addTone('sine', 135, 52, 0, 0.22, 0.28);
        addTone('sine', 142, 54, 0.18, 0.28, 0.3);
        const freqs = [196, 293.66, 392];
        freqs.forEach((f) => {
          const osc = ctx.createOscillator();
          const filter = ctx.createBiquadFilter();
          const g = ctx.createGain();
          osc.type = 'sawtooth';
          osc.frequency.setValueAtTime(f * 0.96, now + 0.16);
          osc.frequency.linearRampToValueAtTime(f, now + 0.28);
          filter.type = 'lowpass';
          filter.frequency.setValueAtTime(420, now + 0.16);
          filter.frequency.exponentialRampToValueAtTime(1100, now + 0.55);
          g.gain.setValueAtTime(0.001, now + 0.16);
          g.gain.linearRampToValueAtTime(0.075 * previewTrim, now + 0.28);
          g.gain.exponentialRampToValueAtTime(0.001, now + 0.72);
          osc.connect(filter);
          filter.connect(g);
          g.connect(dest);
          osc.start(now + 0.16);
          osc.stop(now + 0.76);
        });
        return 760;
      }
      case 'mil_melee': {
        addNoise('bandpass', 2400, 620, 2.2, 0, 0.11, 0.14);
        addTone('triangle', 980, 380, 0.015, 0.08, 0.09);
        return 140;
      }
      case 'mil_bow': {
        addTone('triangle', 250, 115, 0, 0.09, 0.12);
        addNoise('bandpass', 3000, 1400, 3.0, 0.015, 0.13, 0.11);
        return 170;
      }
      case 'mil_raid_horn': {
        // 敵襲来の重厚な角笛（2段の唸り）
        const playHornBlast = (startOff: number, dur: number, f0: number, f1: number) => {
          [1, 1.498].forEach((ratio, idx) => {
            const osc = ctx.createOscillator();
            const lfo = ctx.createOscillator();
            const lfoGain = ctx.createGain();
            const filter = ctx.createBiquadFilter();
            const g = ctx.createGain();
            const t = now + startOff;

            osc.type = idx === 0 ? 'sawtooth' : 'triangle';
            osc.frequency.setValueAtTime(f0 * ratio, t);
            osc.frequency.linearRampToValueAtTime(f1 * ratio, t + dur * 0.35);

            lfo.frequency.value = 5.5;
            lfoGain.gain.value = 3.2;
            lfo.connect(lfoGain);
            lfoGain.connect(osc.frequency);

            filter.type = 'lowpass';
            filter.frequency.setValueAtTime(340, t);
            filter.frequency.exponentialRampToValueAtTime(1050, t + dur * 0.35);
            filter.frequency.exponentialRampToValueAtTime(480, t + dur);

            g.gain.setValueAtTime(0.001, t);
            g.gain.linearRampToValueAtTime((idx === 0 ? 0.19 : 0.11) * previewTrim, t + 0.14);
            g.gain.setValueAtTime((idx === 0 ? 0.17 : 0.1) * previewTrim, t + dur * 0.72);
            g.gain.exponentialRampToValueAtTime(0.001, t + dur);

            osc.connect(filter);
            filter.connect(g);
            g.connect(dest);
            osc.start(t);
            lfo.start(t);
            osc.stop(t + dur + 0.04);
            lfo.stop(t + dur + 0.04);
          });
        };
        playHornBlast(0, 0.9, 138, 155);
        playHornBlast(0.95, 1.25, 146, 185);
        return 2250;
      }
      case 'milestone_territory': {
        [293.66, 440, 587.33, 739.99].forEach((f, idx) => {
          addTone('triangle', f, f, idx * 0.09, 0.45, 0.12);
          addTone('sine', f * 2, f * 2, idx * 0.09, 0.32, 0.05);
        });
        return 750;
      }
      case 'milestone_victory': {
        const notes = [
          { f: 293.66, t: 0, d: 0.28 },
          { f: 440.0, t: 0.14, d: 0.28 },
          { f: 587.33, t: 0.28, d: 0.34 },
          { f: 739.99, t: 0.45, d: 0.45 },
          { f: 880.0, t: 0.64, d: 0.95 },
        ];
        notes.forEach((n) => {
          addTone('triangle', n.f, n.f, n.t, n.d, 0.15);
          addTone('sine', n.f * 0.5, n.f * 0.5, n.t, n.d, 0.11);
        });
        addTone('sine', 1174.66, 1174.66, 0.66, 1.0, 0.1);
        return 1750;
      }
      case 'milestone_defeat': {
        addTone('sine', 85, 38, 0, 0.8, 0.3);
        addTone('triangle', 220, 196, 0.1, 0.65, 0.14);
        addTone('triangle', 174.61, 146.83, 0.55, 0.95, 0.14);
        return 1550;
      }
      case 'econ_storage_full': {
        // 倉が満杯になった合図の木鈴＋蓋の閉まる音
        addTone('triangle', 587.33, 523.25, 0, 0.11, 0.12);
        addTone('triangle', 440, 392, 0.1, 0.16, 0.11);
        addTone('sine', 190, 110, 0.18, 0.16, 0.14);
        return 380;
      }
      case 'dev_worker_harvest': {
        // 現地作業（斧・つるはし・鍬）の軽い手応え音
        addNoise('bandpass', 1750, 780, 2.4, 0, 0.075, 0.075);
        addTone('triangle', 390, 200, 0.01, 0.065, 0.075);
        addNoise('bandpass', 1450, 680, 2.2, 0.17, 0.07, 0.055);
        return 270;
      }
      case 'mil_scout_ambush': {
        // 伏兵発見・偵察完了の鋭い合図音
        addTone('sine', 659.25, 987.77, 0, 0.14, 0.12);
        addTone('triangle', 1318.5, 1318.5, 0.09, 0.28, 0.1);
        addNoise('highpass', 2400, 4200, 1.8, 0.02, 0.14, 0.06);
        return 420;
      }
      case 'sys_save_load': {
        // セーブ／ロード完了の澄んだ記録音
        addTone('sine', 523.25, 523.25, 0, 0.18, 0.11);
        addTone('sine', 659.25, 659.25, 0.07, 0.22, 0.11);
        addTone('triangle', 1046.5, 1046.5, 0.14, 0.36, 0.12);
        return 540;
      }
      default:
        return 100;
    }
  }
}

export const gameAudio = new GameAudioEngine();

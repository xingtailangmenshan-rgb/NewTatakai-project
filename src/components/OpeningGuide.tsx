import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { gameAudio } from '../game/audio';
import type { AssignableJob, BuildingCategory, BuildingType } from '../game/config';
import { createHumanRig, HEAD_MAX_YAW_RAD } from '../game/humanRig';
import type { GameSnapshot } from '../game/types';

export interface GuideUiHighlight {
  bottomTab?: 'build' | 'jobs' | null;
  buildCategory?: BuildingCategory | null;
  buildType?: BuildingType | null;
  jobKey?: AssignableJob | null;
  jobAction?: 'add' | null;
}

type GuideStepKind =
  | 'talk'
  | 'highlight'
  | 'build_capital'
  | 'build_lumber'
  | 'assign_job'
  | 'build_farm'
  | 'final';

interface GuideStep {
  id: string;
  kind: GuideStepKind;
  speaker: string;
  text: string;
  highlightId?: string;
  highlightLabel?: string;
  uiHighlight?: GuideUiHighlight;
  allowBottomUi?: boolean;
  pauseTime?: boolean;
}

const GUIDE_STEPS: GuideStep[] = [
  {
    id: 'welcome',
    kind: 'talk',
    speaker: '案内人の民',
    text: 'ようこそ、我らが主よ。今日からこの地に、我らの新たな国を興すのです。',
    allowBottomUi: false,
    pauseTime: true,
  },
  {
    id: 'story',
    kind: 'talk',
    speaker: '案内人の民',
    text: '長い旅路の末、ようやく水と緑に恵まれた大地へたどり着きました。ここから共に町を開き、民が安心して暮らせる国を築いてまいりましょう。',
    allowBottomUi: false,
    pauseTime: true,
  },
  {
    id: 'story2',
    kind: 'talk',
    speaker: '案内人の民',
    text: 'まずは、画面上部にある国の大切なしるしを、左から順にご案内いたします。',
    allowBottomUi: false,
    pauseTime: true,
  },
  {
    id: 'ui-date',
    kind: 'highlight',
    speaker: '案内人の民',
    highlightId: 'guide-date',
    highlightLabel: '日付と季節',
    text: 'こちらは日付と季節です。季節によって田畑の景色や収穫の様子も移ろってまいります。',
    allowBottomUi: false,
    pauseTime: true,
  },
  {
    id: 'ui-clock',
    kind: 'highlight',
    speaker: '案内人の民',
    highlightId: 'guide-clock',
    highlightLabel: '刻盤と方位',
    text: '左下のこちらは室町風の時計盤です。外縁の方位盤はカメラの向きに合わせて回転します。盤面をタップ（またはスペースキー）すると停止・再開でき、速度は画面右上のボタンで切り替えられますよ。',
    allowBottomUi: false,
    pauseTime: true,
  },
  {
    id: 'ui-gold',
    kind: 'highlight',
    speaker: '案内人の民',
    highlightId: 'guide-res-gold',
    highlightLabel: 'ゴールド・見込みと実績',
    text: 'こちらはゴールド（銭）です。下段には1日あたりの収支見込みが表示されます。タップすると見込みの内訳と直近3日分の実績を確認できますよ。',
    allowBottomUi: false,
    pauseTime: true,
  },
  {
    id: 'ui-food',
    kind: 'highlight',
    speaker: '案内人の民',
    highlightId: 'guide-res-food',
    highlightLabel: '食糧（パン）',
    text: 'ここは食糧のパンです。民は携えたパンを食べて働きます。タップすると建物ごとの見込みと直近3日分の実績が開きます。',
    allowBottomUi: false,
    pauseTime: true,
  },
  {
    id: 'ui-wood',
    kind: 'highlight',
    speaker: '案内人の民',
    highlightId: 'guide-res-wood',
    highlightLabel: '木',
    text: 'こちらは木です。宮廷や民家、伐採所などあらゆる建物の資材になります。タップで見込みの根拠（作業・移動・荷運び）と実績を確認できますよ。',
    allowBottomUi: false,
    pauseTime: true,
  },
  {
    id: 'ui-stone',
    kind: 'highlight',
    speaker: '案内人の民',
    highlightId: 'guide-res-stone',
    highlightLabel: '石',
    text: 'こちらは石です。石切場で川沿いや山の麓の岩を掘って集め、城壁や頑丈な建物に使います。',
    allowBottomUi: false,
    pauseTime: true,
  },
  {
    id: 'ui-pop',
    kind: 'highlight',
    speaker: '案内人の民',
    highlightId: 'guide-pop',
    highlightLabel: '人口（タップで職業内訳）',
    text: 'ここは人口と住まいの空きです。アイコンをタップすると各職業の人数内訳が出ます。人口を増やすには「宮廷」を選んで「移住者を招く」を使い、「民家」で住める上限を増やしましょう。',
    allowBottomUi: false,
    pauseTime: true,
  },
  {
    id: 'ui-soldiers',
    kind: 'highlight',
    speaker: '案内人の民',
    highlightId: 'guide-soldiers',
    highlightLabel: '兵力（タップで兵種内訳）',
    text: 'こちらは兵力です。タップすると剣兵・槍兵・弓兵・雑兵の内訳が見られます。国が豊かになったら兵舎で兵を育てて他国から民を守りましょう。',
    allowBottomUi: false,
    pauseTime: true,
  },
  {
    id: 'ui-utils',
    kind: 'highlight',
    speaker: '案内人の民',
    highlightId: 'guide-right-utils',
    highlightLabel: '右側のボタン',
    text: '右上のボタン群では、速度切替、首都への移動、調査表示、セーブ、設定（音や保存間隔・負荷計測など）、メニューを開けます。それでは開国を始めましょう。',
    allowBottomUi: false,
    pauseTime: true,
  },
  {
    id: 'build-capital',
    kind: 'build_capital',
    speaker: '案内人の民',
    text: 'まずは赤枠で示した下の「建築」→「民事」→「宮廷」を選び、平らな大地に建てましょう。ここが国の中心になります。',
    uiHighlight: {
      bottomTab: 'build',
      buildCategory: 'civil',
      buildType: 'capital',
    },
    allowBottomUi: true,
    pauseTime: false,
  },
  {
    id: 'build-lumber',
    kind: 'build_lumber',
    speaker: '案内人の民',
    text: '立派な宮廷が建ちましたね！次は赤枠の「建築」→「産業」→「伐採所」を選び、森の近くに建てましょう。',
    uiHighlight: {
      bottomTab: 'build',
      buildCategory: 'industry',
      buildType: 'lumber',
    },
    allowBottomUi: true,
    pauseTime: false,
  },
  {
    id: 'assign-job',
    kind: 'assign_job',
    speaker: '案内人の民',
    text: '伐採所が整いました！建物があっても働き手が必要です。赤枠の「職業」を開き、「木こり」の＋ボタンで民を1人以上割り当てましょう。',
    uiHighlight: {
      bottomTab: 'jobs',
      jobKey: 'lumberjack',
      jobAction: 'add',
    },
    allowBottomUi: true,
    pauseTime: false,
  },
  {
    id: 'build-farm',
    kind: 'build_farm',
    speaker: '案内人の民',
    text: '木こりが動き始めましたね！今度は赤枠の「建築」→「産業」→「農場」を選びましょう。農場は平原・森林・沼地に建てられ、沼地なら収穫が2倍になります。「木材置き場」に木材を貯めると建設期間を短縮できます。',
    uiHighlight: {
      bottomTab: 'build',
      buildCategory: 'industry',
      buildType: 'farm',
    },
    allowBottomUi: true,
    pauseTime: false,
  },
  {
    id: 'final',
    kind: 'final',
    speaker: '案内人の民',
    text: '素晴らしい滑り出しです！食糧は毎日人口に応じて保存量から消費されます。不足すると作業速度が落ちるので、農場や漁港を整えて民を支え、どうかこの国をお導きください！',
    allowBottomUi: false,
    pauseTime: true,
  },
];

const CHAR_INTERVAL_MS = 30;

/**
 * ゲーム内3D人間モデル（createHumanRig）をそのまま拡大し、約5頭身バランスで
 * 正面（+Z）に向けて時折滑らかに首を振るガイド用ポートレート
 */
const CitizenGuide3DPortrait: React.FC<{ compact?: boolean }> = ({ compact = false }) => {
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const width = compact ? 132 : 230;
    const height = compact ? 176 : 310;

    const renderer = new THREE.WebGLRenderer({
      alpha: true,
      antialias: true,
      powerPreference: 'default',
    });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(width, height, false);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.12;
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    renderer.domElement.style.display = 'block';
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();

    const camera = new THREE.PerspectiveCamera(26, width / height, 0.1, 20);
    // 足元〜頭頂まで全身が画面中央に収まり、ほぼ正面を向く位置
    camera.position.set(0.06, 0.49, 2.35);
    camera.lookAt(0, 0.43, 0);

    const hemi = new THREE.HemisphereLight(0xfff5e0, 0x3b3328, 1.35);
    scene.add(hemi);

    const keyLight = new THREE.DirectionalLight(0xfff1d6, 1.55);
    keyLight.position.set(1.6, 2.4, 3.0);
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0x9ec5ff, 0.55);
    rimLight.position.set(-2.0, 1.5, -1.8);
    scene.add(rimLight);

    // ゲーム内と同じ3Dキャラクター生成（案内役の商人／町民スタイル）
    const rig = createHumanRig('merchant', 0xeab308, 'spear');
    rig.root.rotation.y = 0.04; // 正面（+Z）向き
    // 約5頭身プロポーションへ調整（頭部・胴体・脚部スケール）
    rig.joints.head.scale.setScalar(0.86);
    rig.joints.torso.scale.set(0.96, 1.06, 0.96);
    rig.joints.leftHip.scale.set(0.96, 1.16, 0.96);
    rig.joints.rightHip.scale.set(0.96, 1.16, 0.96);
    rig.root.position.set(0, 0.06, 0);
    scene.add(rig.root);

    // 接地影円盤
    const shadowGeo = new THREE.CircleGeometry(0.32, 24);
    const shadowMat = new THREE.MeshBasicMaterial({
      color: 0x000000,
      transparent: true,
      opacity: 0.36,
      depthWrite: false,
    });
    const shadowMesh = new THREE.Mesh(shadowGeo, shadowMat);
    shadowMesh.rotation.x = -Math.PI / 2;
    shadowMesh.position.set(0, 0.01, 0);
    scene.add(shadowMesh);

    let rafId = 0;
    let lastMs = performance.now();
    let phase = 0;
    let headYaw = 0;
    let targetYaw = 0;
    let nextTurnInSec = 1.6;
    let holdingTurnSec = 0;

    const tick = () => {
      const now = performance.now();
      const dt = Math.min(0.05, Math.max(0.001, (now - lastMs) / 1000));
      lastMs = now;

      phase += dt * 1.9;
      rig.updateMotion(dt, 'idle', phase);

      // たまに左右へ滑らかに首を振る
      if (holdingTurnSec > 0) {
        holdingTurnSec -= dt;
        if (holdingTurnSec <= 0) {
          targetYaw = 0;
          nextTurnInSec = 2.6 + Math.random() * 2.8;
        }
      } else {
        nextTurnInSec -= dt;
        if (nextTurnInSec <= 0) {
          const dir = Math.random() < 0.5 ? -1 : 1;
          targetYaw = dir * HEAD_MAX_YAW_RAD * 0.42;
          holdingTurnSec = 1.35 + Math.random() * 0.8;
        }
      }
      headYaw = THREE.MathUtils.damp(headYaw, targetYaw, 3.6, dt);
      rig.setHeadYaw(headYaw);

      renderer.render(scene, camera);
      rafId = window.requestAnimationFrame(tick);
    };
    rafId = window.requestAnimationFrame(tick);

    return () => {
      window.cancelAnimationFrame(rafId);
      rig.dispose();
      shadowGeo.dispose();
      shadowMat.dispose();
      renderer.dispose();
      if (renderer.domElement.parentElement === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, [compact]);

  return (
    <div
      ref={containerRef}
      className={compact ? 'h-44 w-32 shrink-0 sm:h-48 sm:w-36' : 'h-72 w-52 shrink-0 sm:h-80 sm:w-60'}
      aria-hidden="true"
    />
  );
};

interface OpeningGuideProps {
  snap: GameSnapshot;
  onDismiss: () => void;
  onSetOverlayPaused: (paused: boolean) => void;
  onGuideHideBottomChange: (hidden: boolean) => void;
  onGuideHighlightChange: (highlight: GuideUiHighlight | null) => void;
  onSetSpeed: (idx: number) => void;
}

export const OpeningGuide: React.FC<OpeningGuideProps> = ({
  snap,
  onDismiss,
  onSetOverlayPaused,
  onGuideHideBottomChange,
  onGuideHighlightChange,
  onSetSpeed,
}) => {
  const [stepIdx, setStepIdx] = useState(0);
  const [visibleChars, setVisibleChars] = useState(0);
  const [highlightRect, setHighlightRect] = useState<DOMRect | null>(null);
  const reducedMotionRef = useRef<boolean>(false);
  const typingTimerRef = useRef<number | null>(null);

  const step = GUIDE_STEPS[Math.min(stepIdx, GUIDE_STEPS.length - 1)];

  const stopTypingTimer = useCallback(() => {
    if (typingTimerRef.current !== null) {
      window.clearInterval(typingTimerRef.current);
      typingTimerRef.current = null;
    }
  }, []);

  const revealFullText = useCallback(() => {
    stopTypingTimer();
    setVisibleChars(step.text.length);
  }, [stopTypingTimer, step.text.length]);

  useEffect(() => {
    try {
      reducedMotionRef.current = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    } catch {
      reducedMotionRef.current = false;
    }
  }, []);

  // 話している間は下部UIを隠し時間を止める。建設・職業誘導中は下部UIを表示し赤枠強調を伝える。
  useEffect(() => {
    const hideBottom = !step.allowBottomUi;
    const pauseTime = Boolean(step.pauseTime);
    onGuideHideBottomChange(hideBottom);
    onSetOverlayPaused(pauseTime);
    onGuideHighlightChange(step.uiHighlight ?? null);
    return () => {
      onGuideHideBottomChange(false);
      onSetOverlayPaused(false);
      onGuideHighlightChange(null);
    };
  }, [
    step.allowBottomUi,
    step.pauseTime,
    step.uiHighlight,
    onGuideHideBottomChange,
    onSetOverlayPaused,
    onGuideHighlightChange,
  ]);

  // 建設／職業ステップに入ったら（宮廷建設済の場合）自動で1倍速に
  useEffect(() => {
    if (
      (step.kind === 'build_lumber' || step.kind === 'assign_job' || step.kind === 'build_farm') &&
      snap.hasCapital &&
      snap.isPaused
    ) {
      onSetSpeed(1);
    }
  }, [step.kind, snap.hasCapital, snap.isPaused, onSetSpeed]);

  // 文字送り（1文字ずつ一定速度・タップ時は即座にタイマー停止）
  useEffect(() => {
    stopTypingTimer();
    if (reducedMotionRef.current) {
      setVisibleChars(step.text.length);
      return;
    }
    setVisibleChars(0);
    let idx = 0;
    const timer = window.setInterval(() => {
      idx += 1;
      setVisibleChars(idx);
      if (idx >= step.text.length) {
        window.clearInterval(timer);
        if (typingTimerRef.current === timer) {
          typingTimerRef.current = null;
        }
      }
    }, CHAR_INTERVAL_MS);
    typingTimerRef.current = timer;
    return () => {
      window.clearInterval(timer);
      if (typingTimerRef.current === timer) {
        typingTimerRef.current = null;
      }
    };
  }, [step.id, step.text, stopTypingTimer]);

  // 建設・職業の完了検知で自動進行
  const lumberCount = snap.completedBuildingsCount.lumber ?? 0;
  const farmCount = snap.completedBuildingsCount.farm ?? 0;
  const lumberConstructing = snap.constructing.some((c) => c.type === 'lumber');
  const farmConstructing = snap.constructing.some((c) => c.type === 'farm');
  const lumberjackCount = snap.jobCounts.lumberjack ?? 0;

  useEffect(() => {
    if (step.kind === 'build_capital' && snap.hasCapital) {
      gameAudio.play('ui_confirm', 'OpeningGuide(宮廷建設完了)');
      setStepIdx((i) => Math.min(i + 1, GUIDE_STEPS.length - 1));
    } else if (step.kind === 'build_lumber' && lumberCount > 0) {
      gameAudio.play('ui_confirm', 'OpeningGuide(伐採所建設完了)');
      setStepIdx((i) => Math.min(i + 1, GUIDE_STEPS.length - 1));
    } else if (step.kind === 'assign_job' && lumberjackCount > 0) {
      gameAudio.play('ui_confirm', 'OpeningGuide(木こり配属完了)');
      setStepIdx((i) => Math.min(i + 1, GUIDE_STEPS.length - 1));
    } else if (step.kind === 'build_farm' && farmCount > 0) {
      gameAudio.play('ui_confirm', 'OpeningGuide(農場建設完了)');
      setStepIdx((i) => Math.min(i + 1, GUIDE_STEPS.length - 1));
    }
  }, [step.kind, snap.hasCapital, lumberCount, lumberjackCount, farmCount]);

  // 強調対象の上部UIの位置計測
  const measureHighlight = useCallback(() => {
    if (!step.highlightId) {
      setHighlightRect(null);
      return;
    }
    const el = document.querySelector(`[data-guide-id="${step.highlightId}"]`) as HTMLElement | null;
    if (!el) {
      setHighlightRect(null);
      return;
    }
    try {
      el.scrollIntoView({ behavior: 'auto', block: 'nearest', inline: 'center' });
    } catch {
      // 古い環境では無視
    }
    setHighlightRect(el.getBoundingClientRect());
  }, [step.highlightId]);

  useEffect(() => {
    measureHighlight();
    const raf = window.requestAnimationFrame(measureHighlight);
    window.addEventListener('resize', measureHighlight);
    window.addEventListener('scroll', measureHighlight, true);
    return () => {
      window.cancelAnimationFrame(raf);
      window.removeEventListener('resize', measureHighlight);
      window.removeEventListener('scroll', measureHighlight, true);
    };
  }, [measureHighlight]);

  const isTyping = visibleChars < step.text.length;
  const shownText = useMemo(() => step.text.slice(0, visibleChars), [step.text, visibleChars]);
  const isInteractiveTaskStep =
    step.kind === 'build_capital' ||
    step.kind === 'build_lumber' ||
    step.kind === 'assign_job' ||
    step.kind === 'build_farm';

  const handleFinish = useCallback(() => {
    stopTypingTimer();
    gameAudio.play('ui_confirm', 'OpeningGuide(終了)');
    onGuideHideBottomChange(false);
    onSetOverlayPaused(false);
    onGuideHighlightChange(null);
    onDismiss();
  }, [onDismiss, onGuideHideBottomChange, onGuideHighlightChange, onSetOverlayPaused, stopTypingTimer]);

  const handleSkip = useCallback(() => {
    stopTypingTimer();
    gameAudio.play('ui_cancel', 'OpeningGuide(飛ばす)');
    onGuideHideBottomChange(false);
    onSetOverlayPaused(false);
    onGuideHighlightChange(null);
    onDismiss();
  }, [onDismiss, onGuideHideBottomChange, onGuideHighlightChange, onSetOverlayPaused, stopTypingTimer]);

  const handleAdvance = useCallback(() => {
    if (isTyping) {
      revealFullText();
      return;
    }
    if (isInteractiveTaskStep) return;
    if (step.kind === 'final') {
      handleFinish();
      return;
    }
    gameAudio.play('ui_confirm', 'OpeningGuide(次へ)');
    setStepIdx((i) => Math.min(i + 1, GUIDE_STEPS.length - 1));
  }, [handleFinish, isInteractiveTaskStep, isTyping, revealFullText, step.kind]);

  const handleForceNextFromTask = useCallback(() => {
    stopTypingTimer();
    gameAudio.play('ui_confirm', 'OpeningGuide(誘導中スキップ次へ)');
    setStepIdx((i) => Math.min(i + 1, GUIDE_STEPS.length - 1));
  }, [stopTypingTimer]);

  // キーボード操作（Space / Enterで進行、Escapeでスキップ）
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        handleSkip();
        return;
      }
      if (!isInteractiveTaskStep && (e.key === ' ' || e.key === 'Enter')) {
        e.preventDefault();
        e.stopPropagation();
        handleAdvance();
      } else if (isInteractiveTaskStep && isTyping && (e.key === ' ' || e.key === 'Enter')) {
        e.preventDefault();
        e.stopPropagation();
        revealFullText();
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [handleAdvance, handleSkip, isInteractiveTaskStep, isTyping, revealFullText]);

  const taskHint = useMemo(() => {
    if (step.kind === 'build_capital') return '目標：赤枠「建築」→「民事」→「宮廷」を建てる';
    if (step.kind === 'build_lumber') {
      return lumberConstructing
        ? '伐採所を建設中です…完了すると次へ進みます'
        : '目標：赤枠「建築」→「産業」→「伐採所」を建てる';
    }
    if (step.kind === 'assign_job') {
      return '目標：赤枠「職業」→「木こり」の＋で1人以上配属する';
    }
    if (step.kind === 'build_farm') {
      return farmConstructing
        ? '農場を建設中です…完了すると次へ進みます'
        : '目標：赤枠「建築」→「産業」→「農場」を建てる（沼地なら収穫2倍）';
    }
    return null;
  }, [step.kind, lumberConstructing, farmConstructing]);

  const canAdvanceEarly =
    (step.kind === 'build_lumber' && lumberConstructing) ||
    (step.kind === 'build_farm' && farmConstructing) ||
    (step.kind === 'assign_job' && snap.unemployedCount <= 0);

  const arrowLeft = highlightRect
    ? Math.max(24, Math.min(window.innerWidth - 24, highlightRect.left + highlightRect.width / 2))
    : 0;
  const arrowTop = highlightRect ? highlightRect.bottom + 8 : 0;

  return (
    <div
      className={`fixed inset-0 z-40 ${isInteractiveTaskStep ? 'pointer-events-none' : 'pointer-events-auto cursor-pointer'}`}
      onClick={!isInteractiveTaskStep ? handleAdvance : undefined}
      role="dialog"
      aria-label="開国の案内"
    >
      {/* 会話中のうすい暗幕（blurなし・WebGL負荷ゼロ） */}
      {!isInteractiveTaskStep && (
        <div className="pointer-events-none absolute inset-0 bg-black/32" />
      )}

      {/* 上部UIの黄色の強調枠＋矢印 */}
      {highlightRect && (
        <div className="pointer-events-none fixed inset-0 z-50">
          <div
            style={{
              left: Math.max(2, highlightRect.left - 4),
              top: Math.max(2, highlightRect.top - 4),
              width: highlightRect.width + 8,
              height: highlightRect.height + 8,
            }}
            className="fixed border-[3px] border-[#facc15] shadow-[0_0_0_2px_rgba(28,26,23,0.9),0_0_18px_rgba(250,204,21,0.75)]"
          />
          <div
            style={{ left: arrowLeft, top: arrowTop }}
            className="fixed flex -translate-x-1/2 flex-col items-center animate-bounce"
          >
            <div className="h-0 w-0 border-r-[9px] border-b-[13px] border-l-[9px] border-r-transparent border-b-[#facc15] border-l-transparent" />
            {step.highlightLabel && (
              <span className="mt-1 whitespace-nowrap border border-[#facc15] bg-[#1c1a17]/96 px-2.5 py-0.5 text-xs font-bold text-[#fef08a] shadow-md">
                {step.highlightLabel}
              </span>
            )}
          </div>
        </div>
      )}

      {/* 案内を飛ばすボタン（常に操作可能） */}
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          handleSkip();
        }}
        className="pointer-events-auto fixed top-16 right-3 z-50 cursor-pointer border border-[#6e604a] bg-[#1c1a17]/95 px-3 py-1.5 text-xs font-bold text-[#f3efe6] shadow-md transition-colors hover:border-[#facc15] hover:bg-[#332c20] hover:text-[#fffaf0]"
      >
        案内を飛ばす
      </button>

      {/* 右側の3D市民と横の会話ウィンドウ */}
      <div
        className={`fixed z-40 flex items-end justify-end gap-2 sm:gap-3 ${
          isInteractiveTaskStep
            ? 'pointer-events-none right-2 bottom-20 max-w-[min(94vw,660px)] sm:right-4 sm:bottom-24'
            : 'pointer-events-auto right-2 bottom-6 max-w-[min(96vw,880px)] sm:right-6 sm:bottom-8'
        }`}
      >
        {/* 会話枠（市民の横） */}
        <div
          onClick={(e) => {
            if (isInteractiveTaskStep) {
              e.stopPropagation();
              if (isTyping) revealFullText();
            }
          }}
          className={`pointer-events-auto relative border-2 border-[#d4af6a] bg-[#1c1a17]/96 text-[#f7f1e3] shadow-[0_14px_38px_rgba(0,0,0,0.65)] ${
            isInteractiveTaskStep
              ? 'mb-4 w-[min(64vw,380px)] px-3.5 py-2.5 sm:px-4 sm:py-3'
              : 'mb-8 w-[min(62vw,470px)] px-4 py-3.5 sm:mb-12 sm:px-6 sm:py-5'
          }`}
          style={{ fontFamily: '"Hiragino Mincho ProN", "Yu Mincho", "Noto Serif JP", serif' }}
        >
          {/* 右向き吹き出し三角 */}
          <div className="pointer-events-none absolute -right-[10px] bottom-6 h-0 w-0 border-t-[9px] border-b-[9px] border-l-[10px] border-t-transparent border-b-transparent border-l-[#d4af6a]" />

          <div className="flex items-center justify-between gap-2">
            <span className="border-b border-[#d4af6a]/60 pb-0.5 text-xs font-bold tracking-wider text-[#f5cb5c]">
              {step.speaker}
            </span>
            <span className="font-sans text-[10px] font-bold text-[#a89f8e] tabular-nums">
              {stepIdx + 1} / {GUIDE_STEPS.length}
            </span>
          </div>

          <p
            className={`mt-2 leading-relaxed tracking-wide text-[#f9f4e8] ${
              isInteractiveTaskStep ? 'min-h-[3.1em] text-xs sm:text-sm' : 'min-h-[4.2em] text-sm sm:text-base'
            }`}
          >
            {shownText}
            {isTyping && <span className="ml-0.5 inline-block h-4 w-1.5 bg-[#f5cb5c] align-middle animate-pulse" />}
          </p>

          {taskHint && (
            <div className="mt-2 flex flex-wrap items-center justify-between gap-2 border-t border-[#3a342b] pt-2 font-sans text-[11px] font-bold text-[#fde047]">
              <span>{taskHint}</span>
              {canAdvanceEarly && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    handleForceNextFromTask();
                  }}
                  className="cursor-pointer border border-[#d4af6a] bg-[#362f1f] px-2.5 py-0.5 text-[11px] font-bold text-[#fffaf0] hover:bg-[#493f28]"
                >
                  次へ進む
                </button>
              )}
            </div>
          )}

          {!isInteractiveTaskStep && (
            <div className="mt-2.5 flex items-center justify-end gap-2 font-sans text-[11px] font-bold text-[#d4af6a]">
              <span>
                {isTyping
                  ? 'タップ / Space で全文表示'
                  : step.kind === 'final'
                    ? 'タップ / Space で国づくりを始める ▶'
                    : 'タップ / Space で次へ ▶'}
              </span>
            </div>
          )}
        </div>

        {/* 右側の大きな3D市民の立ち絵（約5頭身・正面・首振り） */}
        <div className="pointer-events-none shrink-0 drop-shadow-[0_12px_20px_rgba(0,0,0,0.65)]">
          <CitizenGuide3DPortrait compact={isInteractiveTaskStep} />
        </div>
      </div>
    </div>
  );
};

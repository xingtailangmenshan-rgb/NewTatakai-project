import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { gameAudio } from '../game/audio';
import type { GameSnapshot } from '../game/types';

type GuideStepKind =
  | 'talk'
  | 'highlight'
  | 'build_capital'
  | 'build_lumber'
  | 'build_farm'
  | 'final';

interface GuideStep {
  id: string;
  kind: GuideStepKind;
  speaker: string;
  text: string;
  highlightId?: string;
  highlightLabel?: string;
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
    highlightLabel: '時計と速度',
    text: 'ここは時計と時間の進み具合です。停止や倍速を切り替えられます。スペースキーや数字キーでも操作できますよ。',
    allowBottomUi: false,
    pauseTime: true,
  },
  {
    id: 'ui-gold',
    kind: 'highlight',
    speaker: '案内人の民',
    highlightId: 'guide-res-gold',
    highlightLabel: 'ゴールド',
    text: 'こちらはゴールド（銭）です。市場でパンが売れるたびに国の金庫へ積み上がっていきます。',
    allowBottomUi: false,
    pauseTime: true,
  },
  {
    id: 'ui-food',
    kind: 'highlight',
    speaker: '案内人の民',
    highlightId: 'guide-res-food',
    highlightLabel: '食糧（パン）',
    text: 'ここは食糧のパンです。民は携えたパンを食べて働きます。市場ではパン2個で1銭として売られます。',
    allowBottomUi: false,
    pauseTime: true,
  },
  {
    id: 'ui-wood',
    kind: 'highlight',
    speaker: '案内人の民',
    highlightId: 'guide-res-wood',
    highlightLabel: '木',
    text: 'こちらは木です。宮廷や民家、伐採所など、あらゆる建物を作る大切な資材になります。最初は200ありますよ。',
    allowBottomUi: false,
    pauseTime: true,
  },
  {
    id: 'ui-stone',
    kind: 'highlight',
    speaker: '案内人の民',
    highlightId: 'guide-res-stone',
    highlightLabel: '石',
    text: 'こちらは石です。石切場で山の岩を掘って集め、城壁や頑丈な建物に使います。',
    allowBottomUi: false,
    pauseTime: true,
  },
  {
    id: 'ui-pop',
    kind: 'highlight',
    speaker: '案内人の民',
    highlightId: 'guide-pop',
    highlightLabel: '人口',
    text: 'ここは人口と住まいの空きです。民家を建てれば、さらに多くの民を国に迎えられます。',
    allowBottomUi: false,
    pauseTime: true,
  },
  {
    id: 'ui-soldiers',
    kind: 'highlight',
    speaker: '案内人の民',
    highlightId: 'guide-soldiers',
    highlightLabel: '兵力',
    text: 'こちらは兵力です。国が豊かになったら、兵舎で兵を育てて他国から民を守りましょう。',
    allowBottomUi: false,
    pauseTime: true,
  },
  {
    id: 'ui-utils',
    kind: 'highlight',
    speaker: '案内人の民',
    highlightId: 'guide-right-utils',
    highlightLabel: '右側のボタン',
    text: '右上のボタン群では、首都への移動、調査表示、セーブ、設定、メニューを開けます。それでは開国を始めましょう。',
    allowBottomUi: false,
    pauseTime: true,
  },
  {
    id: 'build-capital',
    kind: 'build_capital',
    speaker: '案内人の民',
    text: 'まずは下の「建築」から「宮廷」を選び、平らな大地に建てましょう。ここが国の中心になります。',
    allowBottomUi: true,
    pauseTime: false,
  },
  {
    id: 'build-lumber',
    kind: 'build_lumber',
    speaker: '案内人の民',
    text: '立派な宮廷が建ちましたね！次は木を集めるため、森の近くに「伐採所」を建てましょう。',
    allowBottomUi: true,
    pauseTime: false,
  },
  {
    id: 'build-farm',
    kind: 'build_farm',
    speaker: '案内人の民',
    text: '伐採所が整いました！今度は民のパンを作る「農場」を建てましょう。砂浜には建てられないので草原を選んでくださいね。',
    allowBottomUi: true,
    pauseTime: false,
  },
  {
    id: 'final',
    kind: 'final',
    speaker: '案内人の民',
    text: '素晴らしい滑り出しです！この後は「市場」を建てて商人を置けば、パンが売れて銭が貯まるようになります。どうかこの国をお導きください！',
    allowBottomUi: false,
    pauseTime: true,
  },
];

const CHAR_INTERVAL_MS = 32;

const VoxelCitizenPortrait: React.FC<{ compact?: boolean }> = ({ compact = false }) => {
  return (
    <svg
      viewBox="0 0 120 156"
      className={compact ? 'h-32 w-24 shrink-0 sm:h-40 sm:w-30' : 'h-60 w-44 shrink-0 sm:h-80 sm:w-60'}
      style={{ imageRendering: 'pixelated' }}
      aria-hidden="true"
    >
      {/* やわらかな接地影 */}
      <ellipse cx="60" cy="148" rx="34" ry="6" fill="rgba(0,0,0,0.45)" />

      {/* 菅笠（すげがさ）上層 */}
      <rect x="44" y="6" width="32" height="8" fill="#c9a55b" />
      <rect x="28" y="14" width="64" height="8" fill="#b89247" />
      <rect x="16" y="22" width="88" height="10" fill="#a27d37" />
      <rect x="10" y="32" width="100" height="8" fill="#7c5d25" />
      {/* 笠のハイライト */}
      <rect x="44" y="6" width="16" height="6" fill="#e0bf72" />
      <rect x="30" y="14" width="24" height="6" fill="#d3b060" />

      {/* 頭部（ボクセル立体） */}
      <rect x="36" y="40" width="48" height="38" fill="#e7be95" />
      <rect x="74" y="40" width="10" height="38" fill="#c79b72" />
      <rect x="36" y="40" width="8" height="38" fill="#f1cfb0" />
      {/* 髪・もみあげ */}
      <rect x="34" y="40" width="8" height="16" fill="#2c231e" />
      <rect x="78" y="40" width="8" height="16" fill="#1e1815" />
      {/* 笠のひも */}
      <rect x="38" y="54" width="4" height="26" fill="#6b5128" />
      <rect x="78" y="54" width="4" height="26" fill="#6b5128" />
      <rect x="44" y="76" width="32" height="3" fill="#6b5128" />
      {/* 眉 */}
      <rect x="44" y="50" width="10" height="3" fill="#3a2b22" />
      <rect x="64" y="50" width="10" height="3" fill="#3a2b22" />
      {/* 目（にこやかで親しみのある表情） */}
      <rect x="46" y="56" width="6" height="6" fill="#1b1613" />
      <rect x="47" y="56" width="2" height="2" fill="#ffffff" />
      <rect x="66" y="56" width="6" height="6" fill="#1b1613" />
      <rect x="67" y="56" width="2" height="2" fill="#ffffff" />
      {/* 頬 */}
      <rect x="41" y="63" width="6" height="4" fill="#db8c7a" opacity="0.7" />
      <rect x="71" y="63" width="6" height="4" fill="#db8c7a" opacity="0.7" />
      {/* 笑顔 */}
      <rect x="52" y="68" width="14" height="3" fill="#7c4738" />
      <rect x="50" y="66" width="3" height="2" fill="#7c4738" />
      <rect x="65" y="66" width="3" height="2" fill="#7c4738" />

      {/* 首 */}
      <rect x="48" y="78" width="24" height="6" fill="#c79b72" />

      {/* 胴体・着物（深藍×生成りの襟） */}
      <rect x="28" y="84" width="64" height="42" fill="#2d4c73" />
      <rect x="78" y="84" width="14" height="42" fill="#1f3552" />
      <rect x="28" y="84" width="10" height="42" fill="#3f6493" />
      {/* 襟合わせ */}
      <rect x="48" y="84" width="24" height="14" fill="#dfd4be" />
      <rect x="46" y="84" width="6" height="20" fill="#f0e7d5" />
      <rect x="68" y="84" width="6" height="16" fill="#c9bca4" />
      <rect x="52" y="96" width="16" height="10" fill="#2d4c73" />
      {/* 帯 */}
      <rect x="28" y="110" width="64" height="9" fill="#b86b35" />
      <rect x="28" y="110" width="14" height="9" fill="#d0834a" />
      <rect x="74" y="110" width="18" height="9" fill="#8f4f23" />
      <rect x="52" y="109" width="16" height="11" fill="#e0b868" />

      {/* 左腕（軽く手を挙げるポーズ） */}
      <rect x="14" y="84" width="14" height="30" fill="#3f6493" />
      <rect x="14" y="112" width="12" height="10" fill="#e7be95" />
      {/* 右腕（胸元に巻物を持つ） */}
      <rect x="92" y="84" width="14" height="28" fill="#1f3552" />
      <rect x="86" y="104" width="12" height="10" fill="#e7be95" />
      <rect x="78" y="98" width="18" height="10" fill="#efe2c4" />
      <rect x="76" y="98" width="3" height="10" fill="#8b5d2b" />
      <rect x="95" y="98" width="3" height="10" fill="#8b5d2b" />

      {/* 袴・脚 */}
      <rect x="34" y="126" width="22" height="18" fill="#3e3932" />
      <rect x="64" y="126" width="22" height="18" fill="#2b2722" />
      {/* 草履 */}
      <rect x="32" y="142" width="24" height="7" fill="#7c5d25" />
      <rect x="64" y="142" width="24" height="7" fill="#5a4218" />
    </svg>
  );
};

interface OpeningGuideProps {
  snap: GameSnapshot;
  onDismiss: () => void;
  onSetOverlayPaused: (paused: boolean) => void;
  onGuideHideBottomChange: (hidden: boolean) => void;
  onSetSpeed: (idx: number) => void;
}

export const OpeningGuide: React.FC<OpeningGuideProps> = ({
  snap,
  onDismiss,
  onSetOverlayPaused,
  onGuideHideBottomChange,
  onSetSpeed,
}) => {
  const [stepIdx, setStepIdx] = useState(0);
  const [visibleChars, setVisibleChars] = useState(0);
  const [highlightRect, setHighlightRect] = useState<DOMRect | null>(null);
  const reducedMotionRef = useRef<boolean>(false);

  const step = GUIDE_STEPS[Math.min(stepIdx, GUIDE_STEPS.length - 1)];

  useEffect(() => {
    try {
      reducedMotionRef.current = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    } catch {
      reducedMotionRef.current = false;
    }
  }, []);

  // 話している間は下部UIを隠し時間を止める。建設誘導中は下部UIを表示し時間を動かす。
  useEffect(() => {
    const hideBottom = !step.allowBottomUi;
    const pauseTime = Boolean(step.pauseTime);
    onGuideHideBottomChange(hideBottom);
    onSetOverlayPaused(pauseTime);
    return () => {
      onGuideHideBottomChange(false);
      onSetOverlayPaused(false);
    };
  }, [step.allowBottomUi, step.pauseTime, onGuideHideBottomChange, onSetOverlayPaused]);

  // 建設ステップに入ったら（宮廷建設済の場合）自動で1倍速に
  useEffect(() => {
    if ((step.kind === 'build_lumber' || step.kind === 'build_farm') && snap.hasCapital && snap.isPaused) {
      onSetSpeed(1);
    }
  }, [step.kind, snap.hasCapital, snap.isPaused, onSetSpeed]);

  // 文字送り（1文字ずつ一定速度）
  useEffect(() => {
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
      }
    }, CHAR_INTERVAL_MS);
    return () => window.clearInterval(timer);
  }, [step.id, step.text]);

  // 建設の完了検知で自動進行
  const lumberCount = snap.completedBuildingsCount.lumber ?? 0;
  const farmCount = snap.completedBuildingsCount.farm ?? 0;
  const lumberConstructing = snap.constructing.some((c) => c.type === 'lumber');
  const farmConstructing = snap.constructing.some((c) => c.type === 'farm');

  useEffect(() => {
    if (step.kind === 'build_capital' && snap.hasCapital) {
      gameAudio.play('ui_confirm', 'OpeningGuide(宮廷建設完了)');
      setStepIdx((i) => Math.min(i + 1, GUIDE_STEPS.length - 1));
    } else if (step.kind === 'build_lumber' && lumberCount > 0) {
      gameAudio.play('ui_confirm', 'OpeningGuide(伐採所建設完了)');
      setStepIdx((i) => Math.min(i + 1, GUIDE_STEPS.length - 1));
    } else if (step.kind === 'build_farm' && farmCount > 0) {
      gameAudio.play('ui_confirm', 'OpeningGuide(農場建設完了)');
      setStepIdx((i) => Math.min(i + 1, GUIDE_STEPS.length - 1));
    }
  }, [step.kind, snap.hasCapital, lumberCount, farmCount]);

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
  const isBuildStep =
    step.kind === 'build_capital' || step.kind === 'build_lumber' || step.kind === 'build_farm';

  const handleFinish = useCallback(() => {
    gameAudio.play('ui_confirm', 'OpeningGuide(終了)');
    onGuideHideBottomChange(false);
    onSetOverlayPaused(false);
    onDismiss();
  }, [onDismiss, onGuideHideBottomChange, onSetOverlayPaused]);

  const handleSkip = useCallback(() => {
    gameAudio.play('ui_cancel', 'OpeningGuide(飛ばす)');
    onGuideHideBottomChange(false);
    onSetOverlayPaused(false);
    onDismiss();
  }, [onDismiss, onGuideHideBottomChange, onSetOverlayPaused]);

  const handleAdvance = useCallback(() => {
    if (isTyping) {
      setVisibleChars(step.text.length);
      return;
    }
    if (isBuildStep) return;
    if (step.kind === 'final') {
      handleFinish();
      return;
    }
    gameAudio.play('ui_confirm', 'OpeningGuide(次へ)');
    setStepIdx((i) => Math.min(i + 1, GUIDE_STEPS.length - 1));
  }, [handleFinish, isBuildStep, isTyping, step.kind, step.text.length]);

  const handleForceNextFromBuild = useCallback(() => {
    gameAudio.play('ui_confirm', 'OpeningGuide(建設中スキップ次へ)');
    setStepIdx((i) => Math.min(i + 1, GUIDE_STEPS.length - 1));
  }, []);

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
      if (!isBuildStep && (e.key === ' ' || e.key === 'Enter')) {
        e.preventDefault();
        e.stopPropagation();
        handleAdvance();
      } else if (isBuildStep && isTyping && (e.key === ' ' || e.key === 'Enter')) {
        e.preventDefault();
        e.stopPropagation();
        setVisibleChars(step.text.length);
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [handleAdvance, handleSkip, isBuildStep, isTyping, step.text.length]);

  const buildHint = useMemo(() => {
    if (step.kind === 'build_capital') return '目標：宮廷を1棟建てる';
    if (step.kind === 'build_lumber') {
      return lumberConstructing ? '伐採所を建設中です…完了すると次へ進みます' : '目標：伐採所を1棟建てる';
    }
    if (step.kind === 'build_farm') {
      return farmConstructing
        ? '農場を建設中です…完了すると次へ進みます'
        : '目標：農場を1棟建てる（砂浜不可）';
    }
    return null;
  }, [step.kind, lumberConstructing, farmConstructing]);

  const canAdvanceWhileConstructing =
    (step.kind === 'build_lumber' && lumberConstructing) ||
    (step.kind === 'build_farm' && farmConstructing);

  const arrowLeft = highlightRect
    ? Math.max(24, Math.min(window.innerWidth - 24, highlightRect.left + highlightRect.width / 2))
    : 0;
  const arrowTop = highlightRect ? highlightRect.bottom + 8 : 0;

  return (
    <div
      className={`fixed inset-0 z-40 ${isBuildStep ? 'pointer-events-none' : 'pointer-events-auto cursor-pointer'}`}
      onClick={!isBuildStep ? handleAdvance : undefined}
      role="dialog"
      aria-label="開国の案内"
    >
      {/* 会話中のうすい暗幕（blurなし・WebGL負荷ゼロ） */}
      {!isBuildStep && (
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

      {/* 右側の市民と横の会話ウィンドウ */}
      <div
        className={`fixed z-40 flex items-end justify-end gap-2 sm:gap-4 ${
          isBuildStep
            ? 'pointer-events-none right-2 bottom-20 max-w-[min(94vw,640px)] sm:right-4 sm:bottom-24'
            : 'pointer-events-auto right-2 bottom-6 max-w-[min(96vw,860px)] sm:right-6 sm:bottom-10'
        }`}
      >
        {/* 会話枠（市民の横） */}
        <div
          onClick={(e) => {
            if (isBuildStep) {
              e.stopPropagation();
              if (isTyping) setVisibleChars(step.text.length);
            }
          }}
          className={`pointer-events-auto relative border-2 border-[#d4af6a] bg-[#1c1a17]/96 text-[#f7f1e3] shadow-[0_14px_38px_rgba(0,0,0,0.65)] ${
            isBuildStep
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
              isBuildStep ? 'min-h-[3.1em] text-xs sm:text-sm' : 'min-h-[4.2em] text-sm sm:text-base'
            }`}
          >
            {shownText}
            {isTyping && <span className="ml-0.5 inline-block h-4 w-1.5 bg-[#f5cb5c] align-middle animate-pulse" />}
          </p>

          {buildHint && (
            <div className="mt-2 flex flex-wrap items-center justify-between gap-2 border-t border-[#3a342b] pt-2 font-sans text-[11px] font-bold text-[#fde047]">
              <span>{buildHint}</span>
              {canAdvanceWhileConstructing && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    handleForceNextFromBuild();
                  }}
                  className="cursor-pointer border border-[#d4af6a] bg-[#362f1f] px-2.5 py-0.5 text-[11px] font-bold text-[#fffaf0] hover:bg-[#493f28]"
                >
                  次へ進む
                </button>
              )}
            </div>
          )}

          {!isBuildStep && (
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

        {/* 右側の大きな市民の立ち絵 */}
        <div className="pointer-events-none shrink-0 drop-shadow-[0_12px_20px_rgba(0,0,0,0.65)]">
          <VoxelCitizenPortrait compact={isBuildStep} />
        </div>
      </div>
    </div>
  );
};

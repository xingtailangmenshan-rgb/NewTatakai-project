import React, { useEffect } from 'react';
import { ArrowDown, ArrowRight, GitFork, Route, Shield, Swords, Users, Wrench, X } from 'lucide-react';
import { gameAudio } from '../game/audio';

interface AiBehaviorDiagramModalProps {
  onClose: () => void;
}

/**
 * ver.0.31：現在の他国AI行動基準をコード仕様のまま図示した解説パネル
 * （ゲーム内の「敵の行動記録」とは完全に別の画面）
 */
export const AiBehaviorDiagramModal: React.FC<AiBehaviorDiagramModalProps> = ({ onClose }) => {
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        gameAudio.play('ui_cancel', 'AiBehaviorDiagramModal.esc');
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const stopMapEvent = (e: React.SyntheticEvent) => e.stopPropagation();

  return (
    <div
      className="ui-panel pointer-events-auto fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-2 sm:p-4"
      data-ui-block="true"
      role="dialog"
      aria-modal="true"
      aria-label="他国の行動基準（仕組み図）"
      onPointerDown={stopMapEvent}
      onTouchStart={stopMapEvent}
      onTouchMove={stopMapEvent}
      onWheel={stopMapEvent}
      onClick={onClose}
    >
      <div
        className="ui-panel flex max-h-[88dvh] w-full max-w-4xl flex-col overflow-hidden rounded-xl border border-[#6a5d47] bg-[#1b1915]/98 text-[#f3efe6] shadow-2xl"
        data-ui-block="true"
        onClick={stopMapEvent}
        onPointerDown={stopMapEvent}
        onTouchStart={stopMapEvent}
        onWheel={stopMapEvent}
      >
        <div className="flex shrink-0 items-center justify-between gap-2 border-b border-[#3a342a] bg-[#24201b] px-4 py-3">
          <div className="flex items-center gap-2">
            <GitFork className="h-4 w-4 text-[#f5cb5c]" />
            <div>
              <h2 className="text-sm font-bold tracking-wider text-[#f5e7c4] sm:text-base">
                他国の行動基準（仕組み図）
              </h2>
              <p className="text-[10px] text-[#a89f8e]">
                コード内の実際の判定手順を図解（敵国の行動記録ログとは別）
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              gameAudio.play('ui_cancel', 'AiBehaviorDiagramModal.close');
              onClose();
            }}
            aria-label="閉じる"
            className="flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded border border-[#4a4134] bg-[#26221c] text-[#dfd7c8] hover:border-[#f5cb5c] hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="game-scroll flex-1 space-y-3 overflow-y-auto overscroll-contain touch-pan-y p-4 text-xs">
          {/* STEP 0: 実行タイミング */}
          <div className="rounded-lg border border-[#5a4e37] bg-[#25211b] p-3">
            <div className="flex items-center justify-between gap-2">
              <span className="font-bold text-[#f5cb5c]">0. 思考サイクル（負担軽減＋2倍速開発）</span>
              <span className="border border-[#4a4134] bg-[#1a1815] px-2 py-0.5 text-[10px] text-[#d4af6a]">
                25分間隔・1回2行動・均等分散
              </span>
            </div>
            <p className="mt-1 text-[11px] leading-relaxed text-[#cfc6b4]">
              4か国が同じフレームで一斉に考えないよう開始時刻をずらし、計算頻度はそのままに「時代進化・施設強化」と「内政/軍備」の2行動を1回で行うことで負荷を抑えつつ2倍速で発展します。開戦時は当事国の兵士のみ4×4マス共有コリドー経路を再評価し、スパイクを防ぎます。
            </p>
          </div>

          <div className="flex justify-center text-[#c9a86a]">
            <ArrowDown className="h-4 w-4" />
          </div>

          {/* STEP 1: ゲーム開始時の必須施設 */}
          <div className="rounded-lg border border-[#4a6280] bg-[#18212b] p-3">
            <div className="flex items-center gap-2 font-bold text-[#93c5fd]">
              <Wrench className="h-4 w-4" />
              <span>1. ゲーム開始時の初期設置</span>
            </div>
            <div className="mt-2 grid grid-cols-2 gap-1.5 text-[11px] sm:grid-cols-4">
              {['① 伐採所', '② 石切場', '③ 兵舎', '④ 農場 または 漁港'].map((lbl) => (
                <div
                  key={lbl}
                  className="rounded border border-[#3a4f66] bg-[#121922] px-2.5 py-1.5 text-center font-bold text-[#dbeafe]"
                >
                  {lbl}
                </div>
              ))}
            </div>
            <p className="mt-1.5 text-[10px] text-[#a5b9d1]">
              ※ 必要資源（木・石・金・食糧）が足りない場合は着工せず、資材が貯まってから実行します。
            </p>
          </div>

          <div className="flex justify-center text-[#c9a86a]">
            <ArrowDown className="h-4 w-4" />
          </div>

          {/* STEP 2: 無職を0にする */}
          <div className="rounded-lg border border-[#3f7a4e] bg-[#16241a] p-3">
            <div className="flex items-center gap-2 font-bold text-[#86efac]">
              <Users className="h-4 w-4" />
              <span>2. 無職を0にする（複数人まとめて割当）</span>
            </div>
            <div className="mt-2 flex flex-col gap-2 text-[11px] sm:flex-row sm:items-center">
              <div className="flex-1 rounded border border-[#2f5b3a] bg-[#111c14] p-2">
                <div className="font-bold text-[#bbf7d0]">無職あり（＞0人）</div>
                <p className="mt-0.5 text-[10px] text-[#a7d7b2]">
                  不足職（木こり・石工・農夫・漁師・荷運び・商人・兵士）へ同時に複数人割り当て。荷運び人数の目安＝資源生産施設数。
                </p>
              </div>
              <ArrowRight className="hidden h-4 w-4 shrink-0 text-[#86efac] sm:block" />
              <div className="flex-1 rounded border border-[#2f5b3a] bg-[#111c14] p-2">
                <div className="font-bold text-[#bbf7d0]">無職0 ＆ 建物の人手不足</div>
                <p className="mt-0.5 text-[10px] text-[#a7d7b2]">
                  住宅上限が足りなければ民家を建設 → 食糧が足りるまで待機 → 移住民を獲得 → 到着後に即職業割当。
                </p>
              </div>
            </div>
          </div>

          <div className="flex justify-center text-[#c9a86a]">
            <ArrowDown className="h-4 w-4" />
          </div>

          {/* STEP 3: 無職が人口の20%を超えた時 */}
          <div className="rounded-lg border border-[#a37d35] bg-[#2a2214] p-3">
            <div className="flex items-center justify-between gap-2">
              <span className="flex items-center gap-2 font-bold text-[#fcd34d]">
                <Swords className="h-4 w-4" />
                <span>3. 無職が人口の20%を超えた時の4択</span>
              </span>
              <span className="text-[10px] text-[#e6c77b]">※道路整備は廃止</span>
            </div>
            <div className="mt-2 grid grid-cols-2 gap-2 text-[11px] sm:grid-cols-4">
              <div className="rounded border border-[#785c29] bg-[#1d170d] p-2 text-center">
                <div className="font-bold text-[#fde68a]">防衛</div>
                <div className="mt-0.5 text-[10px] text-[#cbb894]">訓練・見張り台・バリスタ</div>
              </div>
              <div className="rounded border border-[#785c29] bg-[#1d170d] p-2 text-center">
                <div className="font-bold text-[#fde68a]">不足資源の生産</div>
                <div className="mt-0.5 text-[10px] text-[#cbb894]">伐採所・石切場・農場/漁港</div>
              </div>
              <div className="rounded border border-[#785c29] bg-[#1d170d] p-2 text-center">
                <div className="font-bold text-[#fde68a]">兵舎・鍛冶屋</div>
                <div className="mt-0.5 text-[10px] text-[#cbb894]">軍事インフラ建設</div>
              </div>
              <div className="rounded border border-[#785c29] bg-[#1d170d] p-2 text-center">
                <div className="font-bold text-[#fde68a]">兵科の研究</div>
                <div className="mt-0.5 text-[10px] text-[#cbb894]">次レベルの解放</div>
              </div>
            </div>
            <div className="mt-2 rounded border border-[#b45309]/60 bg-[#1a140a] px-3 py-2 text-[11px] text-[#fde68a]">
              <strong>依存ルール：</strong>
              防衛をするには「兵舎・鍛冶屋」が必要 → 兵舎・鍛冶屋を建てるには「資源」が必要（未達なら前提項目を自動的に最優先へ繰り上げ）
            </div>
          </div>

          <div className="flex justify-center text-[#c9a86a]">
            <ArrowDown className="h-4 w-4" />
          </div>

          {/* STEP 4: 性格と道路・経路記憶 */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="rounded-lg border border-[#5f476e] bg-[#211a26] p-3">
              <div className="flex items-center gap-2 font-bold text-[#d8b4fe]">
                <Shield className="h-4 w-4" />
                <span>4. 指揮官の性格別傾向</span>
              </div>
              <ul className="mt-1.5 space-y-1 text-[11px] text-[#dfd1e8]">
                <li><strong>猛将：</strong>兵舎・防衛を重視し積極的に軍拡</li>
                <li><strong>守将：</strong>防衛設備・資源備蓄を重視</li>
                <li><strong>謀将：</strong>兵科研究・不足資源の確保を重視</li>
                <li><strong>知将：</strong>研究と資源の均衡をとりつつ拡張</li>
              </ul>
            </div>

            <div className="rounded-lg border border-[#4f5841] bg-[#1c2017] p-3">
              <div className="flex items-center gap-2 font-bold text-[#bef264]">
                <Route className="h-4 w-4" />
                <span>5. 道路接続＆全住民の経路記憶</span>
              </div>
              <ul className="mt-1.5 space-y-1 text-[11px] text-[#d9e5c3]">
                <li><strong>建設時接続：</strong>宮廷（役所があれば近い方）と新設建物をなるべく直線的に接続</li>
                <li><strong>経路記憶：</strong>一度通った道を全員が記憶して再利用し、計算負荷を削減</li>
                <li><strong>再計算条件：</strong>ルート上に新たな障害物・建物、または領土変更が起きた時のみ更新</li>
              </ul>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useEffect, useRef, useState } from 'react';
import { GameHUD } from './components/GameHUD';
import { TitleScreen } from './components/TitleScreen';
import { GameEngine } from './game/engine';
import type { GameSnapshot } from './game/types';

export default function App() {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<GameEngine | null>(null);
  const [snap, setSnap] = useState<GameSnapshot | null>(null);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const engine = new GameEngine(container, (nextSnap) => {
      setSnap(nextSnap);
    });
    engineRef.current = engine;

    return () => {
      engine.dispose();
      engineRef.current = null;
    };
  }, []);

  return (
    <main className="relative h-screen w-screen overflow-hidden bg-[#1b1f26]">
      {/* Three.js WebGL キャンバス（独立したrefコンテナ） */}
      <div ref={mountRef} className="fixed inset-0 h-full w-full" />

      {/* タイトル画面 */}
      {snap?.screen === 'title' && (
        <TitleScreen
          muted={snap.muted}
          realSecondsPerGameHour={snap.realSecondsPerGameHour}
          onStartRandom={() => engineRef.current?.startNewGame()}
          onStartWithSeed={(seed) => engineRef.current?.startNewGame(seed)}
          onToggleMute={() => engineRef.current?.toggleMute()}
          onSetRealSecondsPerGameHour={(sec) => engineRef.current?.setRealSecondsPerGameHour(sec)}
          onResetCamera={() => engineRef.current?.resetCameraView()}
        />
      )}

      {/* ゲームプレイHUD */}
      {snap?.screen === 'playing' && (
        <GameHUD
          snap={snap}
          onSetSpeed={(idx) => engineRef.current?.setSpeedIndex(idx)}
          onTogglePause={() => engineRef.current?.togglePause()}
          onSelectBuild={(type) => engineRef.current?.selectBuildType(type)}
          onConfirmPlacement={() => engineRef.current?.confirmLockedPlacement()}
          onNudgePlacement={(dir) => engineRef.current?.nudgeLockedPlacement(dir)}
          onAdjustJob={(job, delta) => engineRef.current?.adjustJobCount(job, delta)}
          onTrainSoldier={(weapon, bId) => engineRef.current?.queueSoldierTraining(weapon, bId)}
          onSetInvasionPlanning={(enabled) => engineRef.current?.setInvasionPlanningMode(enabled)}
          onToggleInvasionTarget={(bId) => engineRef.current?.toggleInvasionTarget(bId)}
          onReorderInvasionTargets={(from, to) => engineRef.current?.reorderInvasionTargets(from, to)}
          onClearInvasionTargets={() => engineRef.current?.clearInvasionTargets()}
          onSetInvasionDeployCount={(count) => engineRef.current?.setInvasionDeployCount(count)}
          onLaunchInvasion={() => engineRef.current?.launchInvasion()}
          onRetreatInvasion={() => engineRef.current?.retreatInvasion()}
          onFocusCapital={() => engineRef.current?.focusPlayerCapital()}
          onToggleMute={() => engineRef.current?.toggleMute()}
          onSetRealSecondsPerGameHour={(sec) => engineRef.current?.setRealSecondsPerGameHour(sec)}
          onResetCamera={() => engineRef.current?.resetCameraView()}
          onCloseCitizen={() => engineRef.current?.clearSelectedCitizen()}
          onCloseBuilding={() => engineRef.current?.clearSelectedBuilding()}
          onReturnTitle={() => engineRef.current?.returnToTitle()}
        />
      )}
    </main>
  );
}

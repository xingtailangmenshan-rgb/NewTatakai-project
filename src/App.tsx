/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useEffect, useRef, useState } from 'react';
import {
  FloatingLabelsLayer,
  type FloatingLabelsLayerHandle,
} from './components/FloatingLabelsLayer';
import { GameHUD } from './components/GameHUD';
import { TitleScreen } from './components/TitleScreen';
import type { ResourceDisplayMode } from './game/config';
import { GameEngine } from './game/engine';
import type { GameSnapshot } from './game/types';

const RESOURCE_DISPLAY_MODE_KEY = 'tatakai_resource_display_mode';

function loadInitialResourceDisplayMode(): ResourceDisplayMode {
  try {
    const saved = window.localStorage.getItem(RESOURCE_DISPLAY_MODE_KEY);
    if (saved === 'prevDay' || saved === 'avg3' || saved === 'avg7') return saved;
  } catch {
    // ignore storage read errors
  }
  return 'avg3';
}

export default function App() {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<GameEngine | null>(null);
  const labelsLayerRef = useRef<FloatingLabelsLayerHandle | null>(null);
  const [snap, setSnap] = useState<GameSnapshot | null>(null);
  const [resourceDisplayMode, setResourceDisplayMode] = useState<ResourceDisplayMode>(
    loadInitialResourceDisplayMode
  );

  const handleSetResourceDisplayMode = (mode: ResourceDisplayMode) => {
    setResourceDisplayMode(mode);
    try {
      window.localStorage.setItem(RESOURCE_DISPLAY_MODE_KEY, mode);
    } catch {
      // ignore storage write errors
    }
  };

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const engine = new GameEngine(
      container,
      (nextSnap) => {
        setSnap(nextSnap);
      },
      (labels) => {
        labelsLayerRef.current?.update(labels);
      }
    );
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

      {/* 毎フレーム滑らかに追従する3D空間ラベル（国名・進捗・HP・目標・満杯） */}
      {snap?.screen === 'playing' && <FloatingLabelsLayer ref={labelsLayerRef} />}

      {/* タイトル画面 */}
      {snap?.screen === 'title' && (
        <TitleScreen
          muted={snap.muted}
          realSecondsPerGameHour={snap.realSecondsPerGameHour}
          resourceDisplayMode={resourceDisplayMode}
          onSetResourceDisplayMode={handleSetResourceDisplayMode}
          onStartRandom={() => engineRef.current?.startNewGame()}
          onStartWithSeed={(seed) => engineRef.current?.startNewGame(seed)}
          onImportSave={(data) => engineRef.current?.importSaveData(data)}
          onToggleMute={() => engineRef.current?.toggleMute()}
          onSetRealSecondsPerGameHour={(sec) => engineRef.current?.setRealSecondsPerGameHour(sec)}
          onResetCamera={() => engineRef.current?.resetCameraView()}
        />
      )}

      {/* ゲームプレイHUD */}
      {snap?.screen === 'playing' && (
        <GameHUD
          snap={snap}
          resourceDisplayMode={resourceDisplayMode}
          onSetResourceDisplayMode={handleSetResourceDisplayMode}
          onSetSpeed={(idx) => engineRef.current?.setSpeedIndex(idx)}
          onTogglePause={() => engineRef.current?.togglePause()}
          onSelectBuild={(type) => engineRef.current?.selectBuildType(type)}
          onRotateBuild={() => engineRef.current?.rotateBuildPreview()}
          onConfirmPlacement={() => engineRef.current?.confirmLockedPlacement()}
          onNudgePlacement={(dir) => engineRef.current?.nudgeLockedPlacement(dir)}
          onAdjustJob={(job, delta) => engineRef.current?.adjustJobCount(job, delta)}
          onTrainSoldier={(weapon, bId) => engineRef.current?.queueSoldierTraining(weapon, bId)}
          onRallyBarracks={(bId) => engineRef.current?.rallySoldiersAtBarracks(bId)}
          onInviteImmigrant={() => engineRef.current?.inviteImmigrant()}
          onSetAttackFormation={(f) => engineRef.current?.setAttackFormation(f)}
          onSetDefenseFormation={(f) => engineRef.current?.setDefenseFormation(f)}
          onSetAttackMarchStyle={(s) => engineRef.current?.setAttackMarchStyle(s)}
          onSetDefenseMarchStyle={(s) => engineRef.current?.setDefenseMarchStyle(s)}
          onSetSoldierMoveCommandMode={(en) => engineRef.current?.setSoldierMoveCommandMode(en)}
          onCommandCitizenHold={(id) => engineRef.current?.commandCitizenHold(id)}
          onClearCitizenManualOrder={(id) => engineRef.current?.clearCitizenManualOrder(id)}
          onChargeBattle={() => engineRef.current?.chargeBattle()}
          onSetInvasionPlanning={(enabled) => engineRef.current?.setInvasionPlanningMode(enabled)}
          onToggleInvasionTarget={(bId) => engineRef.current?.toggleInvasionTarget(bId)}
          onReorderInvasionTargets={(from, to) => engineRef.current?.reorderInvasionTargets(from, to)}
          onClearInvasionTargets={() => engineRef.current?.clearInvasionTargets()}
          onSetInvasionDeployCount={(count) => engineRef.current?.setInvasionDeployCount(count)}
          onLaunchInvasion={() => engineRef.current?.launchInvasion()}
          onRetreatInvasion={() => engineRef.current?.retreatInvasion()}
          onCreateSquad={(squadId, size, order, targetNationId, formation, retreatAt) =>
            engineRef.current?.createPlayerSquad(squadId, size, order, targetNationId, formation, retreatAt) ?? false
          }
          onUpdateSquadOrder={(squadId, order, targetNationId, formation, retreatAt) =>
            engineRef.current?.updatePlayerSquadOrder(squadId, order, targetNationId, formation, retreatAt) ?? false
          }
          onDisbandSquad={(squadId) => engineRef.current?.disbandPlayerSquad(squadId)}
          onDeclareWar={(targetNationId) => engineRef.current?.declarePlayerWar(targetNationId)}
          onProposePeace={(targetNationId, truceDays, tributeResource, tributeAmount) =>
            engineRef.current?.proposePlayerPeace(targetNationId, truceDays, tributeResource, tributeAmount)
          }
          onRespondPeace={(proposalId, accept) => engineRef.current?.respondToPeaceProposal(proposalId, accept)}
          onFocusCapital={() => engineRef.current?.focusPlayerCapital()}
          onFocusWorldPos={(wx, wz) => engineRef.current?.focusWorldPos(wx, wz)}
          onToggleInspectionOverlay={() => engineRef.current?.toggleInspectionOverlay()}
          onToggleMute={() => engineRef.current?.toggleMute()}
          onSetRealSecondsPerGameHour={(sec) => engineRef.current?.setRealSecondsPerGameHour(sec)}
          onResetCamera={() => engineRef.current?.resetCameraView()}
          onCloseCitizen={() => engineRef.current?.clearSelectedCitizen()}
          onCloseBuilding={() => engineRef.current?.clearSelectedBuilding()}
          onCloseGround={() => engineRef.current?.clearSelectedGround()}
          onDemolishBuilding={(bId) => engineRef.current?.demolishBuilding(bId)}
          onDemolishRoadAt={(tx, tz) => engineRef.current?.demolishRoadAt(tx, tz)}
          onSetOverlayPaused={(paused) => engineRef.current?.setOverlayPaused(paused)}
          onRuleProposePeace={(enemyNationId) => engineRef.current?.proposePeaceToNation(enemyNationId)}
          onReturnTitle={() => engineRef.current?.returnToTitle()}
          onExportSave={() => engineRef.current?.exportSaveData() ?? null}
          onImportSave={(data) => engineRef.current?.importSaveData(data)}
          onDismissOpeningGuide={() => engineRef.current?.dismissOpeningGuide()}
        />
      )}
    </main>
  );
}

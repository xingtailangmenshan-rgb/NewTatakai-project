/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useCallback, useEffect, useRef, useState } from 'react';
import {
  FloatingLabelsLayer,
  type FloatingLabelsLayerHandle,
} from './components/FloatingLabelsLayer';
import { GameHUD } from './components/GameHUD';
import { TitleScreen } from './components/TitleScreen';
import { GameEngine } from './game/engine';
import type { GameSnapshot } from './game/types';

const SHOW_PERF_OVERLAY_KEY = 'tatakai_show_perf_overlay';
const AUTOSAVE_INTERVAL_KEY = 'tatakai_autosave_interval_hours';

function loadInitialShowPerfOverlay(): boolean {
  try {
    return window.localStorage.getItem(SHOW_PERF_OVERLAY_KEY) === 'true';
  } catch {
    // ignore
  }
  return false;
}

function loadInitialAutosaveIntervalHours(): number {
  try {
    const raw = Number(window.localStorage.getItem(AUTOSAVE_INTERVAL_KEY));
    if (raw === 12 || raw === 24 || raw === 48 || raw === 72) return raw;
  } catch {
    // ignore
  }
  return 24;
}

export default function App() {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<GameEngine | null>(null);
  const labelsLayerRef = useRef<FloatingLabelsLayerHandle | null>(null);
  const [snap, setSnap] = useState<GameSnapshot | null>(null);
  const [showPerfOverlay, setShowPerfOverlay] = useState<boolean>(loadInitialShowPerfOverlay);
  const [autosaveIntervalHours, setAutosaveIntervalHours] = useState<number>(
    loadInitialAutosaveIntervalHours
  );

  const handleSetShowPerfOverlay = (val: boolean) => {
    setShowPerfOverlay(val);
    try {
      window.localStorage.setItem(SHOW_PERF_OVERLAY_KEY, String(val));
    } catch {
      // ignore
    }
  };

  const handleSetAutosaveIntervalHours = (hours: number) => {
    setAutosaveIntervalHours(hours);
    engineRef.current?.setAutosaveIntervalHours(hours);
    try {
      window.localStorage.setItem(AUTOSAVE_INTERVAL_KEY, String(hours));
    } catch {
      // ignore
    }
  };

  const handleSetOverlayPaused = useCallback((paused: boolean) => {
    engineRef.current?.setOverlayPaused(paused);
  }, []);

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
    engine.setAutosaveIntervalHours(loadInitialAutosaveIntervalHours());
    engineRef.current = engine;

    return () => {
      engine.dispose();
      engineRef.current = null;
    };
  }, []);

  return (
    <main className="relative h-screen w-screen overflow-hidden bg-[#1b1f26]">
      {/* Three.js WebGL キャンバス（独立したrefコンテナ） */}
      <div ref={mountRef} className="fixed inset-0 h-full w-full touch-none" />

      {/* 毎フレーム滑らかに追従する3D空間ラベル（国名・進捗・HP・目標・満杯） */}
      {snap?.screen === 'playing' && <FloatingLabelsLayer ref={labelsLayerRef} />}

      {/* タイトル画面 */}
      {snap?.screen === 'title' && (
        <TitleScreen
          muted={snap.muted}
          realSecondsPerGameHour={snap.realSecondsPerGameHour}
          showPerfOverlay={showPerfOverlay}
          onSetShowPerfOverlay={handleSetShowPerfOverlay}
          autosaveIntervalHours={autosaveIntervalHours}
          onSetAutosaveIntervalHours={handleSetAutosaveIntervalHours}
          cheatActive={snap.cheatActive}
          onEnableCheat={() => engineRef.current?.setCheatActive(true)}
          onDisableCheat={() => engineRef.current?.setCheatActive(false)}
          onResetAllCheats={() => engineRef.current?.resetAllCheats()}
          onStartRandom={() => engineRef.current?.startNewGame()}
          onStartWithSeed={(seed) => engineRef.current?.startNewGame(seed)}
          onImportSave={(data) => engineRef.current?.importSaveData(data)}
          onToggleMute={() => engineRef.current?.toggleMute()}
          onSetRealSecondsPerGameHour={(sec) => engineRef.current?.setRealSecondsPerGameHour(sec)}
          onResetCamera={() => engineRef.current?.resetCameraView()}
          swapQE={snap.swapQE}
          onSetSwapQE={(val) => engineRef.current?.setSwapQE(val)}
        />
      )}

      {/* ゲームプレイHUD */}
      {snap?.screen === 'playing' && (
        <GameHUD
          snap={snap}
          showPerfOverlay={showPerfOverlay}
          onSetShowPerfOverlay={handleSetShowPerfOverlay}
          autosaveIntervalHours={autosaveIntervalHours}
          onSetAutosaveIntervalHours={handleSetAutosaveIntervalHours}
          engineRef={engineRef}
          onSetSpeed={(idx) => engineRef.current?.setSpeedIndex(idx)}
          onTogglePause={() => engineRef.current?.togglePause()}
          onSelectBuild={(type) => engineRef.current?.selectBuildType(type)}
          onRotateBuild={() => engineRef.current?.rotateBuildPreview()}
          onConfirmPlacement={() => engineRef.current?.confirmLockedPlacement()}
          onNudgePlacement={(dir) => engineRef.current?.nudgeLockedPlacement(dir)}
          onAdjustJob={(job, delta) => engineRef.current?.adjustJobCount(job, delta)}
          onTrainSoldier={(weapon, bId) => engineRef.current?.queueSoldierTraining(weapon, bId)}
          onStartWeaponResearch={(weapon) => engineRef.current?.startWeaponResearch(weapon)}
          onUpgradeBuilding={(bId) => engineRef.current?.startBuildingUpgrade(bId)}
          onBoostTask={(kind, targetId, useFree) =>
            engineRef.current?.boostActiveTask(kind, targetId, useFree) ?? false
          }
          onChooseEraPolicy={(era, policyId) =>
            engineRef.current?.chooseEraPolicy(era, policyId) ?? false
          }
          onFocusNextAction={() => engineRef.current?.focusNextActionable()}
          onDismissAchievementBanner={() => engineRef.current?.dismissAchievementBanner()}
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
          onDeclareWar={(targetNationId, reasonLabel) =>
            engineRef.current?.declarePlayerWar(targetNationId, reasonLabel)
          }
          onProposePeace={(targetNationId, truceDays, tributeResource, tributeAmount) =>
            engineRef.current?.proposePlayerPeace(targetNationId, truceDays, tributeResource, tributeAmount)
          }
          onRespondPeace={(proposalId, accept) => engineRef.current?.respondToPeaceProposal(proposalId, accept)}
          onToggleTradePact={(targetNationId) => engineRef.current?.toggleTradePact(targetNationId)}
          onExecuteSpotTrade={(targetNationId) => engineRef.current?.executeSpotTrade(targetNationId)}
          onSendDiplomaticGift={(targetNationId, res) =>
            engineRef.current?.sendDiplomaticGift(targetNationId, res)
          }
          onProposeNonAggression={(targetNationId) =>
            engineRef.current?.proposeNonAggression(targetNationId)
          }
          onProposeAlliance={(targetNationId) => engineRef.current?.proposeAlliance(targetNationId)}
          onDemandTribute={(targetNationId) => engineRef.current?.demandTribute(targetNationId)}
          onResolveWorldEvent={(eventId, choiceId) =>
            engineRef.current?.resolveWorldEvent(eventId, choiceId)
          }
          onFocusCapital={() => engineRef.current?.focusPlayerCapital()}
          onFocusWorldPos={(wx, wz) => engineRef.current?.focusWorldPos(wx, wz)}
          onToggleInspectionOverlay={() => engineRef.current?.toggleInspectionOverlay()}
          onToggleMute={() => engineRef.current?.toggleMute()}
          onSetRealSecondsPerGameHour={(sec) => engineRef.current?.setRealSecondsPerGameHour(sec)}
          onResetCamera={() => engineRef.current?.resetCameraView()}
          swapQE={snap.swapQE}
          onSetSwapQE={(val) => engineRef.current?.setSwapQE(val)}
          onCloseCitizen={() => engineRef.current?.clearSelectedCitizen()}
          onCloseBuilding={() => engineRef.current?.clearSelectedBuilding()}
          onCloseRock={() => engineRef.current?.clearSelectedRock()}
          onCloseGround={() => engineRef.current?.clearSelectedGround()}
          onRelocateBuilding={(bId) => engineRef.current?.startRelocateBuilding(bId)}
          onDemolishBuilding={(bId) => engineRef.current?.demolishBuilding(bId)}
          onDemolishRoadAt={(tx, tz) => engineRef.current?.demolishRoadAt(tx, tz)}
          onSetOverlayPaused={handleSetOverlayPaused}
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

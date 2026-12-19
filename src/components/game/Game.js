import * as React from "react";
import { ActiveWebHelper as WebHelper, ActiveTransportManager as WebSocketManagerInstance } from "../../helpers/transport";
import * as Dockable from "@hlorenzi/react-dockable";
import MainToolbar from "./ToolBar/MainToolbar";
import Subscribable from "../uiComponents/base/Subscribable";
import { Flex, Box, Text, Button } from "@chakra-ui/react";
import { CloseButton } from "../ui/close-button";
import PanelList, { getPanelKeyForComponent } from "../../helpers/PanelsList";
import LayoutHelper from "../../helpers/LayoutCloneHelper";
import QuickCommandDialog from "../QuickCommandDialog";
import { LoadingScreen } from "../uiComponents/LoadingScreen";
import WebSocketStatus from "../uiComponents/WebSocketStatus";
import { useGameEventHandlers } from "./hooks/useGameEventHandlers";
import { useGameInitialization } from "./hooks/useGameInitialization";
import { useReconnectNotice } from "./hooks/useReconnectNotice";
import { useResync } from "../../helpers/resync";
import { useGameApi } from "./hooks/useGameApi";
import { useGameState } from "./hooks/useGameState";
import { useStableDockState } from "./hooks/useStableDockState";
import DockableHelper from "../../helpers/DockableHelper";
import { DragOptimizationProvider } from "../uiComponents/base/DragOptimizationContext";
import { PermissionsProvider } from "../../contexts/PermissionsContext";
import PlaybackManager from "./PlaybackManager";
import MusicStatus from "./MusicStatus";
import BlockedNoticesManager from "./BlockedNoticesManager";
import TurnOrderManager from "./turnOrder/TurnOrderManager";
import RequestInputManager from "./RequestInputManager";
import TargetPickingManager from "./TargetPickingManager";
import PointRequestManager from "./PointRequestManager";
import { ActionEndedNotice } from "./actionNotices";
import { WebRTCBlockedNotice } from "./WebRTCBlockedNotice";
import PlayerTour from "./tutorial/PlayerTour";
import LayoutAutoSaveManager from "./LayoutAutoSaveManager";
import MinimizedWindowsBar from "./MinimizedWindowsBar";
import GameDock from "./GameDock";
import { useDockModifier } from "../../helpers/dockSettings";
import GameStylesheets from "./theme/GameStylesheets";
import themeColors from "../../helpers/themeColors";
import { getUiMode, setActiveUiMode } from "../../helpers/uiMode";
// Loaded only in the mobile UI: its "+" dialog imports every panel up front.
const MobileShell = React.lazy(() => import("./mobile/MobileShell"));
import { resetTabs } from "./mobile/mobileTabs";
import "../../stylesheets/dock.css";
import { useDockFollowsItsBox } from "./hooks/useDockFollowsItsBox";
import { clearMapUndo } from "../BattleMap/Helpers/mapUndo";

export const Game = ({ gameID, onExit, centralSessionId, onAuthFailure }) => {
  // A player who joined via an invite link only ever learns the Central Server's
  // session id (GameListItem.js's "?game=" link embeds centralSessionId, and
  // Central's gamelist/join never returns this backend's own Games.Id) — a
  // different ID space from this backend's own game entity id. Everything below
  // uses `resolvedGameId`, corrected in place (no remount) once the WebRTC
  // channel confirms the real value — see the effect further down.
  const [resolvedGameId, setResolvedGameId] = React.useState(gameID);

  // Desktop (the dock) or mobile (tabs) — picked once when the game opens and kept for the
  // session: switching would unmount every panel. Set before any effect runs, since
  // DockableHelper and the layout loading read it.
  const [uiMode] = React.useState(() => {
    const mode = getUiMode();
    setActiveUiMode(mode);
    return mode;
  });
  const mobile = uiMode === "mobile";
  React.useEffect(() => {
    setActiveUiMode(uiMode); // again, should the game be remounted (StrictMode)
    return () => {
      setActiveUiMode("desktop");
      resetTabs();
    };
  }, [uiMode]);

  const gameState = useGameState(resolvedGameId, onExit);
  const {
    battleMapContexts,
    portaledPanels,
    gameContainerRef,
    quickCommandDialogOpenRef,
    gameDataManagerRef,
    keyboardEventsManagerRef,
    forceUpdate,
    isOwner,
    isLocalAdmin,
    gamePermission,
  } = gameState;

  WebHelper.GameId = resolvedGameId;
  // Setting up dockable. when dockable is loading we start websocketManagerInstance
  const state = Dockable.useDockable();
  // Same object for the whole session — see useStableDockState. Everything below gets
  // this, except Dockable.Container and LayoutAutoSaveManager, which need the live
  // state (updateToken) to follow each commit.
  const dockState = useStableDockState(state);
  const dockModifier = useDockModifier();

  // Set the global dockable state for other components to access drag state
  React.useEffect(() => {
    DockableHelper.setGlobalState(dockState);
  }, [dockState]);

  // Serialize saved layouts by stable PanelsList key, not the (minified) function name.
  React.useEffect(() => {
    LayoutHelper.SetPanelKeyResolver(getPanelKeyForComponent);
  }, []);

  // Layout and element creation - memoized to prevent unnecessary re-renders
  const CreateLayoutElement = React.useCallback((content) => {
    const props = {
      ...content.props,
      gameDataManagerRef,
      state: dockState,
      keyboardEventsManagerRef,
      syncId: content.syncId || content.props?.syncId || undefined,
      withID: content.syncId,
    };

    // Tolerant lookup: try exact match, then case-insensitive, then substring match to handle memo/wrapper names
    let resolvedType = undefined;
    if (content && content.type) {
      if (PanelList[content.type]) {
        resolvedType = content.type;
      } else {
        // Try case-insensitive exact match
        const ciMatch = Object.keys(PanelList).find((k) => k.toLowerCase() === String(content.type).toLowerCase());
        if (ciMatch) {
          resolvedType = ciMatch;
        } else {
          // Try substring match (e.g., 'Memo(Battlemap)')
          const subMatch = Object.keys(PanelList).find((k) => String(content.type).toLowerCase().includes(k.toLowerCase()));
          if (subMatch) {
            resolvedType = subMatch;
            console.warn(`CreateLayoutElement: mapped saved panel type '${content.type}' to '${resolvedType}'`);
          }
        }
      }
    }

    if (!resolvedType) {
      console.error(`Panel type ${content.type} is not defined`);
      return React.createElement('div', { className: 'unknown-panel', 'data-panel-type': content.type }, `Unknown panel: ${content.type}`);
    }

    return React.createElement(PanelList[resolvedType], props);
  }, [gameDataManagerRef, dockState, keyboardEventsManagerRef]);
  // Register the Game ClientMediator API — re-runs when its inputs change
  useGameApi({ state: dockState, gameState, CreateLayoutElement });

  // The dock's box: the dock is re-measured when it changes size (useDockFollowsItsBox).
  const [dockBox, setDockBox] = React.useState(null);
  useDockFollowsItsBox(dockBox);
  const [connectionError, setConnectionError] = React.useState(null);
  // GM backend speaks a protocol no deployed player client supports — retrying can't help.
  const [versionMismatch, setVersionMismatch] = React.useState(false);
  // The browser (a VPN or privacy extension) has WebRTC turned off: WebRTCBlockedNotice says what to do.
  const [webRTCBlocked, setWebRTCBlocked] = React.useState(false);
  // The connection drops and comes back by itself: once it's open again, an error shown
  // meanwhile is out of date (a version mismatch never gets this far).
  useReconnectNotice({ onChannelReady: () => { setConnectionError(null); setWebRTCBlocked(false); } });

  // Initialize custom hooks
  const eventHandlers = useGameEventHandlers({ state: dockState, gameState, CreateLayoutElement });
  const { loadGame, refreshGame, initError, clearInitError, resetInitialization, isInitialized, ready } = useGameInitialization({ state: dockState, gameState, CreateLayoutElement });
  // Back after a dropped connection: players, permissions and maps may have changed meanwhile.
  useResync(() => { if (isInitialized()) return refreshGame(); });

  // Reset the module-level initialization flag on unmount so that re-entering the same
  // game (e.g. after being kicked and rejoining) triggers a fresh loadGame call. The map's
  // undo history goes too: Ctrl+Z after rejoining must not bring back the last visit's changes.
  React.useEffect(() => {
    return () => { resetInitialization(); clearMapUndo(); };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // Game initialization effect - only run once when WebSocket is ready
  React.useEffect(() => {
    if (!WebSocketManagerInstance.WebSocketStarted || isInitialized()) {
      return;
    }

    const initializeGame = async () => {
      try {
        await loadGame();
      } catch (error) {
        console.error('Failed to initialize game:', error);
      }
    };

    initializeGame();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [WebSocketManagerInstance.WebSocketStarted]); // Only depend on WebSocket status

  // Confirm the real backend game id once connected (see the comment on
  // `resolvedGameId` above). No-op for the GM, whose gameID prop is already
  // correct; corrects it for a player who joined via invite link.
  React.useEffect(() => {
    if (!WebSocketManagerInstance.WebSocketStarted) return;
    let cancelled = false;

    WebHelper.getAsync("session/whoami")
      .then((resp) => {
        if (cancelled || !resp?.gameId || resp.gameId === resolvedGameId) return;
        console.warn(
          `Game: correcting game id from ${resolvedGameId} (likely a Central Server session id) to the real backend id ${resp.gameId}`
        );
        setResolvedGameId(resp.gameId);
      })
      .catch((error) => console.warn("Game: failed to confirm the real game id", error));

    return () => { cancelled = true; };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [WebSocketManagerInstance.WebSocketStarted]);

  const retryConnection = () => {
    resetInitialization();
    setConnectionError(null);
    setWebRTCBlocked(false);
    // No catch-up notice: this reloads the game itself, below.
    WebSocketManagerInstance.forceReconnect({ resync: false });
    // forceReconnect() flips WebSocketStarted false→true synchronously
    // (Close() then Start() in the same tick), so React never observes
    // an intermediate value and the init effect below (which depends on
    // that mutable field) never re-fires on its own. Call loadGame()
    // directly instead of relying on the effect — requests it makes
    // queue safely until the new data channel opens.
    loadGame().catch((error) => console.error('Retry: failed to reload game:', error));
  };

  if (!WebSocketManagerInstance.WebSocketStarted) {
    WebSocketManagerInstance.Start(
      centralSessionId,
      (err) => {
        if (err?.isAuthError) {
          onAuthFailure?.();
        } else {
          setVersionMismatch(!!err?.isVersionMismatch);
          setWebRTCBlocked(!!err?.isWebRTCBlocked);
          setConnectionError(err?.message || 'Connection error');
        }
      },
    );
    return <LoadingScreen />;
  }  //To refactor toolbar. it will be in Toolbar directory probably. but i need to make map system and write tools panel properly.
  return (
    <PermissionsProvider gameId={resolvedGameId} isOwner={isOwner} isLocalAdmin={isLocalAdmin} gamePermission={gamePermission}>
    <DragOptimizationProvider>
      <div
        ref={gameContainerRef}
        className={mobile ? "nm_game nm_game--mobile" : "nm_game"}
        style={{
          display: "grid",
          // On a phone, 100dvh keeps the tab bar above the browser's address bar.
          gridTemplateRows: mobile ? "1fr auto" : "35px 1fr auto",
          height: mobile ? "100dvh" : "100vh",
          overflow: "hidden"
        }}
        onKeyDown={(e) =>
          keyboardEventsManagerRef.current.HandleKeyboardEventDown(e)
        }
        onKeyUp={(e) => keyboardEventsManagerRef.current.HandleKeyboardEventUp(e)}
      ><Subscribable
        onMessage={eventHandlers.HandleShowLayout}
        commandPrefix={"layout_forcechange"}
      />
      <Subscribable
        onMessage={eventHandlers.HandleSettingsChange}
        commandPrefix={"settings"}
      />
      <Subscribable onMessage={eventHandlers.HandlePlayers} commandPrefix={"player"} />
      <Subscribable onMessage={eventHandlers.HandlePlayers} commandPrefix={"agent_player"} />
      <Subscribable onMessage={eventHandlers.HandleError} commandPrefix={"error"} />
      <Subscribable onMessage={eventHandlers.HandleShowPanel} commandPrefix={"show_panel"} />
      <Subscribable onMessage={eventHandlers.HandleShowCard} commandPrefix={"show_card"} />
      <Subscribable onMessage={eventHandlers.HandleShowView} commandPrefix={"show_view"} />
      <Subscribable onMessage={eventHandlers.HandleViewShow} commandPrefix={"view_show"} />
      <Subscribable onMessage={eventHandlers.HandleAddMenuItem} commandPrefix={"menu_item_add"} />
      <Subscribable onMessage={eventHandlers.HandleAddToolbarButton} commandPrefix={"toolbar_button_add"} />
      <Subscribable onMessage={eventHandlers.HandleAddMapTool} commandPrefix={"map_tool_add"} />
      <Subscribable onMessage={eventHandlers.HandleFireClientMediator} commandPrefix={"client_mediator_fire"} />
      <Subscribable onMessage={eventHandlers.HandleRunClientCommand} commandPrefix={"run_client_command"} />
      <Subscribable onMessage={eventHandlers.HandleOperationProgress} commandPrefix={"operation_"} />
      <GameStylesheets gameId={resolvedGameId} />
      <PlaybackManager />
      <BlockedNoticesManager gameId={resolvedGameId} />
      <TurnOrderManager isGM={isOwner} />
      <RequestInputManager />
      <TargetPickingManager />
      <PointRequestManager />
      <ActionEndedNotice />
      {mobile ? (
        // No toolbar, dock, layouts or tour on a phone: its tabs never save a layout.
        <React.Suspense fallback={<LoadingScreen />}>
          <MobileShell state={dockState} gameDataManagerRef={gameDataManagerRef} />
        </React.Suspense>
      ) : (
        <>
          <PlayerTour ready={ready} isGM={isOwner} />
          <LayoutAutoSaveManager state={state} battlemapsRef={battleMapContexts} />
          <MainToolbar
            key={resolvedGameId}
            state={dockState}
            gameDataManagerRef={gameDataManagerRef}
            battlemapsRef={battleMapContexts}
            forceRefreshGame={forceUpdate}
          />
          <Flex ref={setDockBox} className="nm_dock" data-tour="dock" style={{ height: "100%", overflow: "hidden" }}>
            <GameDock state={state} dockModifier={dockModifier} battleMaps={battleMapContexts} />
          </Flex>
        </>
      )}
      <QuickCommandDialog state={dockState} openRef={quickCommandDialogOpenRef} />
      
      {portaledPanels}
      {webRTCBlocked && <WebRTCBlockedNotice onRetry={retryConnection} />}
      
      {/* WebSocket Status Bar */}
      <Box
        className="nm_statusBar"
        bg={connectionError || initError ? "red.950" : themeColors.statusBar}
        backdropFilter="blur(12px)"
        borderTop="1px solid"
        borderColor={connectionError || initError ? "red.700" : themeColors.statusBarBorder}
        px={mobile ? 2 : 4}
        py={mobile ? 1 : 2}
        zIndex={9999}
        boxShadow="0 -2px 20px rgba(0, 0, 0, 0.3)"
      >
        <Flex justify="space-between" align="center" gap={2}>
          <WebSocketStatus showDetails={true} compact={true} />
          <MusicStatus />
          {!(connectionError || initError) && !mobile && <MinimizedWindowsBar state={state} />}
          {(connectionError || initError) && (
            <Flex align="center" gap={2} flex={1} justify="center">
              <Text fontSize="xs" color="red.200">
                {connectionError || initError}
              </Text>
              {!versionMismatch && <Button
                size="xs"
                colorPalette="blue"
                variant="outline"
                onClick={retryConnection}
              >
                Retry
              </Button>}
            </Flex>
          )}
          {!mobile && <Text fontSize="xs" color="gray.500">
            Session ID: {centralSessionId}
          </Text>}
        </Flex>
      </Box>
    </div>
    </DragOptimizationProvider>
    </PermissionsProvider>
  );
};

export default Game;

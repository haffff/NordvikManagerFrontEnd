import React, { useCallback } from 'react';
import UtilityHelper from '../../../helpers/UtilityHelper';
import DockableHelper from '../../../helpers/DockableHelper';
import * as Dockable from '@hlorenzi/react-dockable';
import { getPanelKeyForComponent } from '../../../helpers/PanelsList';
import { findOpenPanel } from '../../../helpers/showToPlayers';
import { isMobileUi } from '../../../helpers/uiMode';
import addonOpLog from '../../../helpers/addonOpLog';
import ClientMediator from '../../../ClientMediator';
import { runActionClientCommand } from '../../../CardAPI';
import { toaster } from '../../ui/toaster';
import { DropDownItem } from '../../uiComponents/base/DDItems/DropDownItem';
import { addMenuItem, addSubMenu, getMenuContext } from "../../uiComponents/base/DDItems/menuItemsStore";
import { addToolbarButton } from "../../uiComponents/base/DDItems/toolbarButtonsStore";
import { addMapTool } from "../../BattleMap/mapToolsStore";

/**
 * Custom hook for managing game-specific WebSocket event handlers
 */
export const useGameEventHandlers = ({ state, gameState, CreateLayoutElement }) => {
  const {
    playersRef,
    connectedPlayersRef,
    currentPlayerId,
    onExit,
    setPlayers,
    setConnectedPlayers,
    battleMapsContextsRef,
  } = gameState;

  const HandleShowLayout = useCallback((resp) => {
    // Route through the Game API so the single registered handler runs
    ClientMediator.sendCommand('Game', 'SetLayout', resp.data);
  }, []);

  const HandleSettingsChange = useCallback((resp) => {
    if (resp.command === "settings_player") {
      const newPlayers = playersRef.current;
      const playerIndex = newPlayers.findIndex((x) => x.id === resp.data.id);
      if (playerIndex > -1) {
        newPlayers[playerIndex] = { ...newPlayers[playerIndex], ...resp.data };
        setPlayers([...newPlayers]);
      }

      const newConnectedPlayers = connectedPlayersRef.current;
      const connectedPlayerIndex = newConnectedPlayers.findIndex(
        (x) => x.id === resp.data.id
      );
      if (connectedPlayerIndex > -1) {
        newConnectedPlayers[connectedPlayerIndex] = {
          ...newConnectedPlayers[connectedPlayerIndex],
          ...resp.data,
        };
        setConnectedPlayers([...newConnectedPlayers]);
      }

      ClientMediator.fireEvent("PlayersChanged", {
        connected: newConnectedPlayers,
        all: newPlayers
      });
    }
  }, [playersRef, connectedPlayersRef, setPlayers, setConnectedPlayers]);

  const HandleError = useCallback((resp) => {
    let toast;
    
    switch (resp.command) {
      case "error_permission":
        toast = UtilityHelper.GenerateErrorToast("No Permissions!", resp.data);
        break;
      case "error_arguments":
        toast = UtilityHelper.GenerateErrorToast("Wrong arguments usage", resp.data);
        break;
      case "error_resource":
        toast = UtilityHelper.GenerateErrorToast("No resource found", resp.data);
        break;
      default:
        ClientMediator.sendCommand("Game", "CreateNewPanel", {
          type: "LookupPanel",
          props: { title: "Error", content: resp.data },
        });
        toast = UtilityHelper.GenerateErrorToast("Error!", resp.data);
        break;
    }
    
    toaster.create(toast);
  }, []);

  const HandlePlayers = useCallback((resp) => {
    let connectedPlayers = connectedPlayersRef.current;
    let players = playersRef.current;

    switch (resp.command) {
      case "player_list":
        setConnectedPlayers(resp.data);
        break;
      case "player_join":
        if (!connectedPlayers.find((x) => x.id === resp.data.id)) {
          connectedPlayers = [...connectedPlayers, resp.data];
          setConnectedPlayers(connectedPlayers);
        }
        if (!players.find((x) => x.id === resp.data.id)) {
          players = [...players, resp.data];
          setPlayers(players);
        }
        break;
      // A GM added an AI player: in the game's list, never connected (it has no browser).
      case "agent_player_add":
        if (resp.data?.id && !players.find((x) => x.id === resp.data.id)) {
          players = [...players, resp.data];
          setPlayers(players);
        }
        break;
      case "player_leave":
        connectedPlayers = connectedPlayers.filter((x) => x.id !== resp.data.id);
        setConnectedPlayers(connectedPlayers);
        break;
      case "player_kick":
        connectedPlayers = connectedPlayers.filter((x) => x.id !== resp.data);
        players = playersRef.current.filter((x) => x.id !== resp.data);
        setConnectedPlayers(connectedPlayers);
        setPlayers(players);

        if (currentPlayerId === resp.data) {
          onExit();
        }
        break;
      default:
        break;
    }

    ClientMediator.fireEvent("PlayersChanged", {
      connected: connectedPlayers,
      all: players
    });
  }, [connectedPlayersRef, playersRef, setConnectedPlayers, setPlayers, currentPlayerId, onExit]);

  // Shown by the server: a floating panel near the top-left, or in the mobile UI a tab
  // (NewFloating returns no dock panel there).
  const openShown = useCallback((element) => {
    const panel = DockableHelper.NewFloating(state, element);
    if (!panel) return;
    panel.rect = panel.rect.withX(50).withY(50);
    state.commit();
  }, [state]);

  const HandleShowPanel = useCallback((resp) => {
    // Battlemap panels deduplicate — don't re-open if already registered. (In the mobile UI
    // a registered map may be a background tab: opening it below switches to that tab.)
    if (resp.data?.type === 'Battlemap' && !isMobileUi()) {
      const syncId = resp.data.syncId;
      if (syncId && battleMapsContextsRef.current[syncId]) return;
    }
    // Already open (e.g. the GM's "Show to players" reaches everyone, not only the player who
    // closed it): bring that one forward instead of opening a second copy.
    // (The mobile UI has no dock: its tabs do the same when the panel is opened.)
    const open = !isMobileUi() && findOpenPanel(state.ref.current, resp.data, battleMapsContextsRef.current, getPanelKeyForComponent);
    if (open) {
      open.panel.currentTabIndex = open.tabIndex;
      Dockable.restorePanel(state.ref.current, open.panel);
      state.commit();
      return;
    }
    openShown(CreateLayoutElement(resp.data));
  }, [battleMapsContextsRef, state, CreateLayoutElement, openShown]);

  /** GM → player: show a specific card as a floating panel. */
  const HandleShowCard = useCallback((resp) => {
    openShown(CreateLayoutElement({ type: "CardPanel", props: resp.data }));
  }, [openShown, CreateLayoutElement]);

  /**
   * GM → player: show a view (also backed by CardPanel / same API as a card,
   * but intentionally excluded from the CardsPanel listing).
   */
  const HandleShowView = useCallback((resp) => {
    openShown(CreateLayoutElement({ type: "CardPanel", props: resp.data }));
  }, [openShown, CreateLayoutElement]);

  /**
   * Backend → client: show a view (card) by viewId.
   * Payload: { viewId: string, data?: string }
   */
  const HandleViewShow = useCallback((resp) => {
    openShown(CreateLayoutElement({ type: "CardPanel", props: { id: resp.data.viewId, data: resp.data.data } }));
  }, [openShown, CreateLayoutElement]);

  /**
   * Backend → client: add a dynamic menu item to a named dropdown menu.
   * Payload: { name, uiName, icon, action, location, onlyTriggeringPlayer, gmOnly }
   */
  // Straight into the menu item store: the target menu (e.g. the map's "Add"
  // submenu) may not be mounted yet, or may be re-mounted later, and shows the
  // store's items whenever it is.
  const HandleAddMenuItem = useCallback((resp) => {
    const item = resp.data;
    const menuItem = React.createElement(DropDownItem, {
      key: item.name,
      name: item.uiName || item.name,
      onClick: async () => {
        // What the menu was opened on (a token, a card, where on the map, ...), set by that
        // menu when it opened.
        const menuContext = getMenuContext(item.location || "game");
        ClientMediator.sendCommand("Action", "Run", { name: item.action, args: { ...item.actionArgs, ...menuContext } });
      },
    });

    if (item.subMenuId) {
      addMenuItem(item.subMenuId, menuItem);
      addSubMenu(item.location || "game", item.subMenuId, item.subMenuName || item.subMenuId);
    } else {
      addMenuItem(item.location || "game", menuItem);
    }
  }, []);

  /**
   * Backend → client: add a dynamic button to the toolbar.
   * Payload: { name, uiName, icon, action, location, onlyTriggeringPlayer, gmOnly, menuId, menuName }
   */
  const HandleAddToolbarButton = useCallback((resp) => {
    const item = resp.data;
    // Into the store: the desktop toolbar and the phone's "+" sheet both show it.
    addToolbarButton({
      name: item.uiName || item.name,
      menuId: item.menuId,
      menuName: item.menuName,
      onClick: () => ClientMediator.sendCommand("Action", "Run", { name: item.action, args: item.actionArgs ?? undefined }),
    });
  }, []);

  /**
   * Backend → client: add an addon map tool to the Tools panel.
   * Payload: { name, uiName, action, hint, target, stayActive, actionArgs, onlyTriggeringPlayer, gmOnly }
   */
  const HandleAddMapTool = useCallback((resp) => {
    const tool = resp.data;
    addMapTool({
      name: tool.name,
      uiName: tool.uiName,
      action: tool.action,
      hint: tool.hint,
      target: tool.target,
      stayActive: tool.stayActive,
      actionArgs: tool.actionArgs ?? undefined,
    });
  }, []);

  /**
   * Backend → client: fire a ClientMediator event.
   * Payload: { eventName: string, payload?: any }
   */
  const HandleFireClientMediator = useCallback((resp) => {
    ClientMediator.fireEvent(resp.data.eventName, resp.data.payload);
  }, []);

  /**
   * Backend → client: run a targeted ClientMediator command on this client only
   * (unlike HandleFireClientMediator, which is a broadcast pub/sub event — this
   * is a real panel+command RPC dispatch, e.g. BattleMap_token/CreateToken after
   * an addon's item/monster creation action finishes).
   * Payload: { panel: string, command: string, data?: string (JSON) }
   */
  const HandleRunClientCommand = useCallback((resp) => {
    runActionClientCommand(resp.data);
  }, []);

  /**
   * Backend → client: progress push for a long-running operation (addon install,
   * directory linking, ...). Just relays onto the same generic ClientMediator events
   * ProgressToastManager listens for, so backend-pushed and purely-client-driven
   * progress toasts go through one code path.
   * Payload: { id, current?, total?, message?, title?, description? }
   */
  const HandleOperationProgress = useCallback((resp) => {
    addonOpLog(`received ${resp.command} op=${resp.data?.id}`, resp.data);
    switch (resp.command) {
      case "operation_progress":
        ClientMediator.fireEvent("Progress:Update", resp.data);
        break;
      case "operation_complete":
        ClientMediator.fireEvent("Progress:Complete", resp.data);
        break;
      case "operation_failed":
        ClientMediator.fireEvent("Progress:Failed", resp.data);
        break;
      default:
        break;
    }
  }, []);

  return {
    HandleShowLayout,
    HandleSettingsChange,
    HandleError,
    HandlePlayers,
    HandleShowPanel,
    HandleShowCard,
    HandleShowView,
    HandleViewShow,
    HandleAddMenuItem,
    HandleAddToolbarButton,
    HandleAddMapTool,
    HandleFireClientMediator,
    HandleRunClientCommand,
    HandleOperationProgress,
  };
};

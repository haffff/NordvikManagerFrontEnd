/* eslint-disable react-hooks/exhaustive-deps, no-unused-vars */
import * as React from "react";
import CommandFactory from "./Factories/CommandFactory";
import { useFabricJSEditor } from "fabricjs-react";
import { FabricJSCanvas } from "fabricjs-react";
import * as Dockable from "@hlorenzi/react-dockable";
import { ActiveWebHelper as WebHelper } from "../../helpers/transport";
import { ActiveTransportManager as WebSocketManagerInstance } from "../../helpers/transport";
import ClientMediator from "../../ClientMediator";
import { Flex } from "@chakra-ui/react";
import BattleMapContextMenu from "../game/ToolBar/ContextMenus/BattleMapContextMenu";
import { PopupBMOverlay } from "./Overlays/PopupBMOverlay";
import { InfoBMOverlay } from "./Overlays/InfoBMOverlay";
import { TokenQuickEditOverlay } from "./Overlays/TokenQuickEditOverlay";
import { CurrentTurnOverlay } from "./Overlays/CurrentTurnOverlay";
import { TokenIconPickerOverlay } from "./Overlays/TokenIconPickerOverlay";
import "../../stylesheets/battlemap.css";
import { LoadingScreen } from "../uiComponents/LoadingScreen";
import { PerformanceMonitor } from "../../helpers/PerformanceMonitor";
import createLoadCanvas from './Handlers/LoadCanvas';
import createHandleDrop from './Handlers/HandleDrop';
import { useCanvasFitsPanel } from './Hooks/useCanvasFitsPanel';
import { useLayerView } from './Hooks/useLayerView';
import { fitMapView, isView } from './Helpers/fitMapView';
import { installTouchGestures, openContextMenuAt } from './Helpers/touchGestures';
import BasePanel from "../uiComponents/base/BasePanel";
import { _entityPermissionSetter } from "../../contexts/PermissionsContext";
import { ENTITY_TYPES, PERM } from "./Helpers/permissionBits";
import UtilityHelper from "../../helpers/UtilityHelper";
import { fitFloatingSize } from "../../helpers/floatingSize";
import { useResync } from "../../helpers/resync";

const BattlemapComponent = ({ withID, keyboardEventsManagerRef }) => {
  // Performance monitor: track renders for this component
  PerformanceMonitor.trackRender('Battlemap', { withID });

  const [uuid] = React.useState(withID);
  const [error, setError] = React.useState(false);
  const { editor, onReady } = useFabricJSEditor();

  const [battleMapModel, setBattleMapModel] = React.useState(undefined);
  const [, setLoading] = React.useState(false);
  const [loaded, setLoaded] = React.useState(false);

  // map reference for loading elements into the battlemap
  const mapRef = React.useRef(undefined);
  const battleMapContainerRef = React.useRef(null);

  // battlemap object is used for contexts, in short you can have many contexts and open separate panel with it. albo keyboard have to process it
  const battleMapObjectRef = React.useRef({});

  // A map that opens shows whole (Helpers/fitMapView.js), and keeps doing so as the panel
  // gets its size, until the user moves the view.
  const needsFitRef = React.useRef(true);
  const fittedViewRef = React.useRef(null);

  //this map is for loading data
  let map = mapRef.current;

  const ctx = Dockable.useContentContext();

  // Make canvas existence a simple boolean so dependency array is stable
  const hasCanvas = !!(editor && editor.canvas);

  // Hidden and GM-only custom layers: left out of / faded on this canvas.
  useLayerView(editor?.canvas);

  // Reload handler so services can request a top-level reload that matches component behavior
  const ReloadBattleMap = React.useCallback(async () => {
    setLoading(true);
    try {
      const battleMapResponse = await WebHelper.getAsync(`battlemap/GetBattlemap?id=${uuid}`);
      // Re-fetch fresh map data from the server so LoadCanvas uses updated settings,
      // not the stale local cache in mapRef.current.
      if (battleMapResponse?.mapId) {
        const freshMap = await WebHelper.getAsync(`map/get?mapId=${battleMapResponse.mapId}`);
        if (freshMap) {
          mapRef.current = freshMap;
        }
      }
      setBattleMapModel(battleMapResponse);
    } catch (err) {
      console.error('ReloadBattleMap failed', err);
    } finally {
      setLoading(false);
    }
  }, [uuid]);

  // Hoisted delegate to the extracted LoadCanvas handler. Using a function declaration
  // ensures callers defined earlier (ApplyMapChange, effects) can call it safely.
  async function LoadCanvas() {
    const loadFn = createLoadCanvas({
      editor,
      mapRef,
      battleMapModel,
      keyboardEventsManagerRef,
      battleMapObjectRef,
      battleMapContainerRef,
      ctx,
      uuid,
      setLoading,
      reloadBattleMap: ReloadBattleMap,
      changeMap: ApplyMapChange,
    });
    await loadFn();
  }

  // Load canvas when the editor canvas becomes available or model changes.
  // This effect must run before any early returns in the component so hooks order is stable.
  React.useEffect(() => {
    if (!editor || !editor.canvas) return;
    let mounted = true;
    const load = async () => {
      const loadFn = createLoadCanvas({
        editor,
        mapRef,
        battleMapModel,
        keyboardEventsManagerRef,
        battleMapObjectRef,
        battleMapContainerRef,
        ctx,
        uuid,
        setLoading,
        reloadBattleMap: ReloadBattleMap,
        changeMap: ApplyMapChange,
      });
      await loadFn();
      if (mounted) {
        setLoaded(true);
        console.log("Canvas: Loaded");
      }
    };
    load();
    return () => {
      mounted = false;
    };
  }, [battleMapModel, hasCanvas]);

  //apply map change (local canvas reload — called from OnMapChange server handler)
  const ApplyMapChange = async (mapId) => {
    const respMap = await WebHelper.getAsync(`map/get?mapId=${mapId}`);
    if (!respMap) {
      console.error(`ApplyMapChange: map/get returned nothing for mapId="${mapId}"`);
      return `Map not found: ${mapId}`;
    }
    // Another map than the one shown: not a reload of the same one (a reconnect).
    if (mapRef.current?.id !== respMap.id) needsFitRef.current = true;
    mapRef.current = respMap;

    // Load map entity permissions for the current player
    try {
      const isGM = ClientMediator.sendCommand("Game", "GetIsGM");
      if (isGM) {
        _entityPermissionSetter.current?.(ENTITY_TYPES.MAP, mapId, PERM.ALL);
      } else {
        const currentPlayer = await ClientMediator.sendCommandWaitForRegisterAsync("Game", "GetCurrentPlayer", {}, true);
        if (currentPlayer) {
          const mapPerms = await WebHelper.getAsync(
            `security/permissions?entityId=${mapId}&entityType=${ENTITY_TYPES.MAP}`
          );
          // Fall back to the "everyone" (Guid.Empty) row when this player has no
          // explicit grant of their own — a map shared with all players otherwise
          // never actually resolves for anyone but its owner.
          const bits = mapPerms?.[currentPlayer.id] ?? mapPerms?.[UtilityHelper.EmptyGuid] ?? PERM.NONE;
          _entityPermissionSetter.current?.(ENTITY_TYPES.MAP, mapId, bits);
        }
      }
    } catch (e) {
      console.warn('ApplyMapChange: failed to load map entity permissions', e);
    }
    const allProps = [];
    allProps.push(...mapRef.current.properties);
    await Promise.all(
      mapRef.current.elements.map(async (element) => {
        allProps.push(...element.properties);
        return true;
      })
    );

    await ClientMediator.sendCommandAsync("Properties", "AddToCache", {
      properties: allProps,
    });

    //todo find name of battlemap
    if (editor && editor.canvas) {
      await LoadCanvas();
      if (needsFitRef.current) {
        fittedViewRef.current = fitMapView(editor.canvas, respMap);
        needsFitRef.current = !fittedViewRef.current;
      }
    }
  };

  //Handle file drop on battlemap.
  const HandleDrop = React.useMemo(
    () => createHandleDrop({ editor, mapRef, battleMapObjectRef, battleMapModel }),
    // Re-create when editor or map changes so refs/instances are current.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [editor, battleMapModel]
  );

  // Back after a dropped connection: elements moved, added or removed meanwhile (or the
  // panel switched to another map) never arrived. Load what the panel shows now, as on open.
  useResync(async () => {
    const resp = await WebHelper.getAsync(`battlemap/getbattlemap?id=${withID}`);
    if (!resp?.mapId) return;
    await ApplyMapChange(resp.mapId);
    setBattleMapModel(resp);
  });

  // Legacy one-shot initialization effect moved below after ApplyMapChange definition
  React.useEffect(() => {
    WebHelper.get(
      `battlemap/getbattlemap?id=${withID}`,
      async (resp) => {
        await ApplyMapChange(resp.mapId);
        setBattleMapModel(resp);
      },
      (error) => {
        setError(true);
      }
    );
    return () => {
      WebSocketManagerInstance.Unsubscribe("BattleMap" + uuid);
      ClientMediator.unregister("BMQueryService" + uuid);
      ClientMediator.unregister("BMService" + uuid);
      ClientMediator.sendCommand("Game", "DeleteBattleMapContext", {
        id: uuid,
      });
    };
  }, []);

  // Panel-related syncing runs in effects keyed on this panel's own values — it used
  // to run during render, which made it depend on the battlemap being re-rendered
  // on every dock commit (every click anywhere in the app). The dock now only
  // re-renders this panel when something about the panel itself changes.
  const panel = ctx.layoutContent.panel;
  const panelWidth = ctx.layoutContent.layoutPanel.rect.w;
  const panelHeight = ctx.layoutContent.layoutPanel.rect.h;

  React.useEffect(() => {
    if (!map || !panel.floating) return;
    // The map's size, but never more than 4/5 of the screen: a big map (e.g. one shown
    // to a player) would otherwise open with its window edges out of reach.
    const { width, height } = fitFloatingSize(map.width, map.height);
    ctx.setPreferredSize(width, height);
  }, [map?.width, map?.height, panel, panel.floating]);

  React.useEffect(() => {
    if (battleMapObjectRef.current) battleMapObjectRef.current.Panel = panel;
  }, [panel]);

  useCanvasFitsPanel(editor?.canvas, panelWidth, panelHeight, !!battleMapModel, battleMapContainerRef);

  // After the canvas took the panel's size.
  React.useEffect(() => {
    const canvas = editor?.canvas;
    if (!canvas || !battleMapModel || !mapRef.current) return;
    if (!needsFitRef.current && !isView(canvas, fittedViewRef.current)) return;
    fittedViewRef.current = fitMapView(canvas, mapRef.current);
    needsFitRef.current = !fittedViewRef.current;
  }, [editor?.canvas, battleMapModel, panelWidth, panelHeight]);

  // Touch: two fingers zoom and pan, and a finger held still opens the map's menu, as a
  // right click does.
  React.useEffect(() => installTouchGestures(editor?.canvas, {
    onLongPress: (point) =>
      openContextMenuAt(battleMapContainerRef.current?.querySelector(".nm_bm_contextTrigger"), point),
  }), [editor?.canvas]);

  React.useEffect(() => {
    if (battleMapModel) ctx.setTitle("BM - " + battleMapModel.name);
  }, [battleMapModel?.name]);

  //Put in loadable
  if (!battleMapModel) {
    return <>{"Loading..."}</>;
  }

  return (
    <Flex
      ref={battleMapContainerRef}
      className="nm_battleMap"
      tabIndex={-1}
      onDrop={(e) => {
        e.preventDefault();
        HandleDrop(e);
      }}
      grow={1}
      onContextMenu={(e) => {
        e.preventDefault();
      }}
    >
      {!loaded && <LoadingScreen />}
      <BattleMapContextMenu
        loaded={loaded}
        battleMapId={uuid}
        canvas={editor?.canvas}
      >
        <FabricJSCanvas onReady={onReady} />
      </BattleMapContextMenu>
      <PopupBMOverlay key={uuid + "popup"} battleMapId={uuid} />
      <InfoBMOverlay battleMapId={uuid} />
      <TokenQuickEditOverlay battleMapId={uuid} canvas={editor?.canvas} />
      <CurrentTurnOverlay canvas={editor?.canvas} />
      <TokenIconPickerOverlay battleMapId={uuid} canvas={editor?.canvas} />
    </Flex>
  );
};

export const Battlemap = (props) => {
  return <BasePanel><BattlemapComponent {...props} /></BasePanel>;
};

export default Battlemap;

import * as React from "react";
import { DropDownMenu } from "../../../uiComponents/base/DDItems/DropDownMenu";
import { DropDownItem } from "../../../uiComponents/base/DDItems/DropDownItem";
import { FaArrowAltCircleDown } from "@react-icons/all-files/fa/FaArrowAltCircleDown";
import { FaArrowAltCircleUp } from "@react-icons/all-files/fa/FaArrowAltCircleUp";
import { FaChess } from "@react-icons/all-files/fa/FaChess";
import { FaCheckCircle } from "@react-icons/all-files/fa/FaCheckCircle";
import { FaCog } from "@react-icons/all-files/fa/FaCog";
import { FaCopy } from "@react-icons/all-files/fa/FaCopy";
import { FaEye } from "@react-icons/all-files/fa/FaEye";
import { FaLayerGroup } from "@react-icons/all-files/fa/FaLayerGroup";
import { FaLock } from "@react-icons/all-files/fa/FaLock";
import { FaLockOpen } from "@react-icons/all-files/fa/FaLockOpen";
import { FaMap } from "@react-icons/all-files/fa/FaMap";
import { FaObjectUngroup } from "@react-icons/all-files/fa/FaObjectUngroup";
import { FaPaste } from "@react-icons/all-files/fa/FaPaste";
import { FaPlus } from "@react-icons/all-files/fa/FaPlus";
import { FaShieldAlt } from "@react-icons/all-files/fa/FaShieldAlt";
import { FaTags } from "@react-icons/all-files/fa/FaTags";
import { FaTrash } from "@react-icons/all-files/fa/FaTrash";
import { FaWrench } from "@react-icons/all-files/fa/FaWrench";
import { FaRegCheckCircle } from "@react-icons/all-files/fa/FaRegCheckCircle";
import { FaListOl } from "@react-icons/all-files/fa/FaListOl";
import Loadable from "../../../uiComponents/base/Loadable";
import Subscribable from "../../../uiComponents/base/Subscribable";
import CollectionSyncer from "../../../uiComponents/base/CollectionSyncer";
import MapsSyncer from "./MapsSyncer";
import DTOConverter from "../../../BattleMap/DTOConverter";
import { ActiveTransportManager as WebSocketManagerInstance, ActiveWebHelper as WebHelper } from "../../../../helpers/transport";
import ClientMediator from "../../../../ClientMediator";
import { Heading, useMenuContext } from "@chakra-ui/react";
import SwitchMapSubmenu from "./SwitchMapSubmenu";
import { TurnOrderService } from "../../turnOrder/TurnOrderService";
import { MenuContent, MenuContextTrigger, MenuRoot } from "../../../ui/menu";
import { PERM, PERM_LEVEL, ENTITY_TYPES } from "../../../BattleMap/Helpers/permissionBits";
import CommandFactory from "../../../BattleMap/Factories/CommandFactory";
import UtilityHelper from "../../../../helpers/UtilityHelper";
import { usePermissions } from "../../../../contexts/PermissionsContext";
import { Tooltip } from "../../../ui/tooltip";
import { RESERVED_LAYERS } from "../../../BattleMap/Constants/layers";
import { useCustomLayers } from "../../../uiComponents/hooks/useCustomLayers";
import { syncControlsVisibility } from "../../../BattleMap/Helpers/TokenControlsHelper";
import { SearchInput } from "../../../uiComponents/SearchInput";
import { LAYER_STATES, layerFlagUpdate, layerLabel, layerState } from "../../../BattleMap/Helpers/layerVisibility";
import AddonMenuItems from "../../../uiComponents/base/DDItems/AddonMenuItems";
import { setMenuContext } from "../../../uiComponents/base/DDItems/menuItemsStore";
import { inspectedToken } from "./inspectedToken";
import { battleMapMenuContexts } from "./battleMapMenuContexts";
import { asOneStep, recordUpdate } from "../../../BattleMap/Helpers/mapUndo";

// Touch on the map, between the canvas and the menu's trigger. The map has its own
// long-press (touchGestures), which opens this menu at the finger; the menu's built-in
// one would race it and open without placing itself there (in the top-left corner). And
// the menu closes on a touch outside only after the click that follows, which the canvas
// never lets happen, so a finger landing on the map closes it here.
function MapTouchGuard({ children }) {
  const menu = useMenuContext();
  const onTouch = (e) => {
    if (e.pointerType !== "touch") return;
    e.stopPropagation();
    if (e.type === "pointerdown" && menu.open) menu.setOpen(false);
  };
  return (
    <div
      style={{ display: "contents" }}
      onPointerDown={onTouch}
      onPointerMove={onTouch}
      onPointerUp={onTouch}
      onPointerCancel={onTouch}
    >
      {children}
    </div>
  );
}

export const BattleMapContextMenu = ({ width, battleMapId, canvas, children }) => {
  // Read when the menu opens: selecting on the canvas doesn't re-render this component,
  // so a value read at render time would still be the selection from before.
  const [selectedObjects, setSelectedObjects] = React.useState(() => canvas?.getActiveObjects() || []);
  // A token right-clicked that the player sees but can't select: a read-only menu for it.
  const [inspected, setInspected] = React.useState(null);
  const { hasEntityPermission } = usePermissions();

  // Resolve the current map id for entity-level permission checks
  const currentMap = ClientMediator.sendCommand("BattleMap", "GetSelectedMap", { contextId: battleMapId });
  const canEditMap = hasEntityPermission(ENTITY_TYPES.MAP, currentMap?.id, PERM.EDIT);
  // Placing tokens only needs Control on the map (the server allows a token with either).
  const canPlaceTokens = canEditMap || hasEntityPermission(ENTITY_TYPES.MAP, currentMap?.id, PERM.CONTROL);

  const gameId = React.useMemo(() => ClientMediator.sendCommand("Game", "GetGameId"), []);
  const { layers, propertyId: layersPropertyId } = useCustomLayers(gameId);
  const customLayers = layers.filter((l) => l.kind === "custom");

  // { [playerId]: bits } for the currently selected element
  const [elementPermissions, setElementPermissions] = React.useState({});
  const selectedId = selectedObjects.length === 1 ? selectedObjects[0]?.id : null;

  React.useEffect(() => {
    if (!selectedId) { setElementPermissions({}); return; }
    WebHelper.getAsync(`security/permissions?entityId=${selectedId}&entityType=ElementModel`)
      .then(perms => setElementPermissions(perms ?? {}))
      .catch(() => setElementPermissions({}));
  }, [selectedId]);

  const [maps, setMaps] = React.useState([]);
  React.useEffect(() => {
    WebHelper.getAsync('map/GetAllFlat').then(m => setMaps(m || [])).catch(() => {});
  }, []);

  // Base-platform "Token" shortcut (Add submenu) — spawns a token from an
  // EXISTING card, no card creation involved. Generic/game-system-agnostic
  // (any card with a "token" property qualifies, addon or not), unlike the
  // "Item"/"Monster" entries next to it which are addon-contributed and
  // create a new card first. See BattleMapContextMenu's own PasteElements
  // for the same canvas.lastAbsolutePointer usage this reuses for position.
  const [allCards, setAllCards] = React.useState([]);
  const [tokenCardIds, setTokenCardIds] = React.useState(() => new Set());

  React.useEffect(() => {
    let cancelled = false;
    (async () => {
      const cards = await WebHelper.getAsync('materials/getcards').catch(() => null);
      if (!cards?.length) { if (!cancelled) { setAllCards([]); setTokenCardIds(new Set()); } return; }
      const ids = cards.map(c => c.id).join(',');
      const props = await WebHelper
        .getAsync(`properties/QueryProperties?parentIds=${ids}&names=token`)
        .catch(() => null);
      const withToken = new Set((props ?? []).filter(p => p.value).map(p => p.parentId));
      if (!cancelled) { setAllCards(cards); setTokenCardIds(withToken); }
    })();
    return () => { cancelled = true; };
  }, []);

  // Bug fix: the batch load above only ever ran once on mount, so a card
  // created while this context menu was already open never got its "token"
  // property checked and could never appear in the picker until a reload.
  // CardsPanel.js's own CollectionSyncer usage is the established pattern for
  // keeping a card list live — extended here to also check each newly added
  // card's token property individually as it arrives.
  const handleCardAdded = (card) => {
    WebHelper.getAsync(`properties/QueryProperties?parentIds=${card.id}&names=token`)
      .then((props) => {
        if ((props ?? []).some(p => p.value)) {
          setTokenCardIds(prev => new Set(prev).add(card.id));
        }
      })
      .catch(() => {});
  };

  const handleCardDeleted = (cardId) => {
    setTokenCardIds(prev => {
      if (!prev.has(cardId)) return prev;
      const next = new Set(prev);
      next.delete(cardId);
      return next;
    });
  };

  const tokenizableCards = React.useMemo(
    () => allCards.filter(c => tokenCardIds.has(c.id)),
    [allCards, tokenCardIds]
  );

  // A GM/player can easily have 50+ cards — filter client-side rather than
  // rendering every tokenizable card as a flat menu row.
  const [tokenSearch, setTokenSearch] = React.useState("");
  const filteredTokenizableCards = React.useMemo(() => {
    const q = tokenSearch.trim().toLowerCase();
    if (!q) return tokenizableCards;
    return tokenizableCards.filter(c => c.name?.toLowerCase().includes(q));
  }, [tokenizableCards, tokenSearch]);

  const SpawnTokenFromCard = (cardId) => {
    ClientMediator.sendCommand('BattleMap_token', 'CreateToken', {
      contextId: battleMapId,
      cardId,
      position: canvas.lastAbsolutePointer,
    });
  };

  const HandleDelete = () => {
    ClientMediator.sendCommand("BattleMap", "RemoveSelected", {
      contextId: battleMapId,
    });
  };

  const HandleSpawnProperties = () => {
    ClientMediator.sendCommand("Game", "CreateNewPanel", {
      type: "PropertiesPanel",
      battleMapId,
      props: {
        map: ClientMediator.sendCommand("BattleMap", "GetSelectedMap", {
          contextId: battleMapId,
        }),
      },
    });
  };

  const ShowBattleMap = (playerId) => {
    WebSocketManagerInstance.Send(
      CommandFactory.CreateShowBattleMapCommand(battleMapId, playerId)
    );
  };

  const HandleSpawnMapSettings = () => {
    ClientMediator.sendCommand("Game", "CreateNewPanel", {
      type: "MapSettingsPanel",
      battleMapId,
      props: {
        map: ClientMediator.sendCommand("BattleMap", "GetSelectedMap", {
          contextId: battleMapId,
        }),
      },
    });
  };

  const HandleSpawnTools = () => {
    ClientMediator.sendCommand("Game", "CreateNewPanel", {
      type: "ToolsPanel",
      battleMapId,
      props: {
        map: ClientMediator.sendCommand("BattleMap", "GetSelectedMap", {
          contextId: battleMapId,
        }),
      },
    });
  };

  const PasteElements = () => {
    return ClientMediator.sendCommand("BattleMap", "PasteElements", {
      contextId: battleMapId,
      coords: canvas.lastAbsolutePointer,
    });
  };

  const CopyElements = () => {
    return ClientMediator.sendCommand("BattleMap", "CopyElements", {
      contextId: battleMapId,
    });
  };

  // Tokens can opt out of scaling/rotating via their own corner/rotate handles —
  // fabric.js respects these flags natively, so this is just a toggle + a
  // minified sync, no server-side changes needed.
  const isTokenControlsLocked = (obj) =>
    !!(obj?.lockScalingX || obj?.lockScalingY || obj?.lockRotation);

  const selectedTokens = selectedObjects.filter((o) => o?.isToken);
  // With several tokens: lock them all unless they all are, then unlock them all.
  const allTokensLocked = selectedTokens.length > 0 && selectedTokens.every(isTokenControlsLocked);

  const ToggleTokenControlsLock = () => {
    const locked = !allTokensLocked;
    selectedTokens.forEach((obj) => setTokenControlsLock(obj, locked));
  };

  const setTokenControlsLock = (obj, locked) => {
    const lockFields = (o) => ({ fields: { lockScalingX: !!o.lockScalingX, lockScalingY: !!o.lockScalingY, lockRotation: !!o.lockRotation } });
    const before = lockFields(obj);
    obj.set({
      lockScalingX: locked,
      lockScalingY: locked,
      lockRotation: locked,
    });
    syncControlsVisibility(obj);
    canvas.requestRenderAll();
    const dto = DTOConverter.ConvertToDTOMinified(obj, [
      "lockScalingX",
      "lockScalingY",
      "lockRotation",
    ]);
    WebSocketManagerInstance.Send({
      command: "element_update",
      data: dto,
    });
    recordUpdate(currentMap?.id, obj, before, lockFields(obj));
  };

  const SwitchLayer = (layer) => asOneStep(() => {
    selectedObjects.forEach((obj) => {
      // Only id and layer: no position, which inside a multi-selection is relative to it.
      var dto = DTOConverter.ConvertToDTOMinified(obj, []);
      dto.layer = layer;
      dto.insideLayerIndex = 0;
      WebSocketManagerInstance.Send({
        command: "element_update",
        data: dto,
        action: "layer",
      });
      recordUpdate(currentMap?.id, obj,
        { layer: obj.layer, insideLayerIndex: obj.insideLayerIndex ?? 0 },
        { layer, insideLayerIndex: 0 });
    });
    // The elements may not be selectable on the layer shown any more.
    if (selectedObjects.length > 1) {
      canvas.discardActiveObject?.();
      canvas.requestRenderAll?.();
    }
  });

  // Bring forward / send backward, undoable.
  const recordPlace = (obj, before) => recordUpdate(currentMap?.id, obj,
    { layer: obj.layer, insideLayerIndex: before ?? 0 },
    { layer: obj.layer, insideLayerIndex: obj.insideLayerIndex ?? 0 });

  const AddToTurnOrder = () =>
    TurnOrderService.Add({ mapId: currentMap?.id, elementIds: selectedTokens.map((t) => t.id) });

  const MoveUp = () => {
    const before = selectedObjects[0].insideLayerIndex;
    if (!selectedObjects[0].insideLayerIndex) {
      selectedObjects[0].insideLayerIndex = 1;
    } else {
      selectedObjects[0].insideLayerIndex++;
    }

    WebSocketManagerInstance.Send({
      command: "element_update",
      data: DTOConverter.ConvertToDTO(selectedObjects[0]),
      action: "layer",
    });
    recordPlace(selectedObjects[0], before);
  };

  const MoveDown = () => {
    const before = selectedObjects[0].insideLayerIndex;
    if (!selectedObjects[0].insideLayerIndex) {
      selectedObjects[0].insideLayerIndex = -1;
    } else {
      selectedObjects[0].insideLayerIndex--;
    }

    WebSocketManagerInstance.Send({
      command: "element_update",
      data: DTOConverter.ConvertToDTO(selectedObjects[0]),
      action: "layer",
    });
    recordPlace(selectedObjects[0], before);
  };

  const SetPermission = (playerId, bits) => {
    const permissions = { [playerId]: bits };
    selectedObjects.forEach((obj) => {
      if (!obj?.id) return;
      // Everyone's None is "GM only": the GMs' map shows it faded (gmOnly). Sent before the
      // permission, so players who now may see it load it without the mark.
      if (playerId === UtilityHelper.EmptyGuid && Boolean(obj.gmOnly) !== (bits === PERM_LEVEL.NONE)) {
        obj.gmOnly = bits === PERM_LEVEL.NONE;
        WebSocketManagerInstance.Send(CommandFactory.CreateUpdateCommand(DTOConverter.ConvertToDTOMinified(obj, ["gmOnly"])));
      }
      WebSocketManagerInstance.Send(CommandFactory.CreateUpdatePermissionsCommand(obj.id, 'ElementModel', permissions));
    });
    // Optimistic update so checkmark reflects the change immediately.
    setElementPermissions(prev => ({ ...prev, [playerId]: bits }));
  };

  const GetPlayersForPermissions = () => {
    return ClientMediator.sendCommand('Game', 'GetPlayers') || [];
  };

        const check = (playerId, level) =>
        {

            let userPermission = elementPermissions[playerId] === level
                ? <FaCheckCircle style={{ color: 'var(--chakra-colors-green-400)' }} />
                : null;
            let defaultPermission = elementPermissions[playerId] === undefined && elementPermissions[UtilityHelper.EmptyGuid] === level
                ? (<Tooltip content={"Everyone has this permission level"}><FaRegCheckCircle style={{ color: 'var(--chakra-colors-green-400)' }} /></Tooltip>)
                : null;

            return (
                <>
                    {userPermission}
                    {defaultPermission}
                </>
            );
        }

  // Returns a shield icon when the player has above-Edit (admin-level) permissions.
  const adminIcon = (playerId) => {
    const bits = elementPermissions[playerId];
    return bits > PERM_LEVEL.EDIT
      ? <FaShieldAlt style={{ color: 'orange' }} title="Admin-level permission" />
      : undefined;
  };

  width = width || 150;

  // The permission checkmarks are fetched for a single selected element only.
  const showChecks = selectedObjects.length === 1;

  const layerMenu = (
    <DropDownMenu submenu={true} width={width} name={"Move to layer"} icon={FaLayerGroup}>
      {layers.filter((l) => l.kind !== "reserved-grid").map((l) => (
        <DropDownItem
          key={l.key}
          width={width}
          name={layerLabel(l)}
          onClick={() => SwitchLayer(l.layerId)}
          icon={l.kind === "reserved-token" ? FaChess : l.kind === "reserved-map" ? FaMap : FaLayerGroup}
        />
      ))}
    </DropDownMenu>
  );

  // Visible / GM only / Hidden for each custom layer (see layerVisibility.js).
  const layerVisibilityMenu = customLayers.length > 0 && (
    <DropDownMenu requiresEdit submenu={true} width={width} name={"Layers"} icon={<FaEye />}>
      {customLayers.map((layer) => (
        <DropDownMenu key={layer.key} submenu={true} width={width} name={layerLabel(layer)} icon={<FaLayerGroup />}>
          {LAYER_STATES.map(({ state, label }) => (
            <DropDownItem
              key={state}
              width={width}
              name={label}
              icon={layerState(layer) === state ? <FaCheckCircle style={{ color: 'var(--chakra-colors-green-400)' }} /> : undefined}
              onClick={() => WebSocketManagerInstance.Send(layerFlagUpdate(layersPropertyId, layer, state))}
            />
          ))}
        </DropDownMenu>
      ))}
    </DropDownMenu>
  );

  const permissionsMenu = (
    <DropDownMenu
      submenu={true}
      width={width}
      name={"Permissions"}
      icon={<FaLock />}
      requiresEdit
    >
      {GetPlayersForPermissions().map((player) => (
        <DropDownMenu
          key={player.id}
          submenu={true}
          width={width}
          name={player.name || player.id}
          icon={showChecks ? adminIcon(player.id) : undefined}
        >
          <DropDownItem width={width} name={"See"}     icon={showChecks ? check(player.id, PERM_LEVEL.SEE) : undefined}     onClick={() => SetPermission(player.id, PERM_LEVEL.SEE)} />
          <DropDownItem width={width} name={"Control"} icon={showChecks ? check(player.id, PERM_LEVEL.CONTROL) : undefined} onClick={() => SetPermission(player.id, PERM_LEVEL.CONTROL)} />
          <DropDownItem width={width} name={"Edit"}    icon={showChecks ? check(player.id, PERM_LEVEL.EDIT) : undefined}    onClick={() => SetPermission(player.id, PERM_LEVEL.EDIT)} />
          <DropDownItem width={width} name={"None"}    icon={showChecks ? check(player.id, PERM_LEVEL.NONE) : undefined}    onClick={() => SetPermission(player.id, PERM_LEVEL.NONE)} />
        </DropDownMenu>
      ))}
      <DropDownMenu
        submenu={true}
        width={width}
        name={"Everyone"}
        icon={showChecks ? adminIcon(UtilityHelper.EmptyGuid) : undefined}
      >
        <DropDownItem width={width} name={"See"}     icon={showChecks ? check(UtilityHelper.EmptyGuid, PERM_LEVEL.SEE) : undefined}     onClick={() => SetPermission(UtilityHelper.EmptyGuid, PERM_LEVEL.SEE)} />
        <DropDownItem width={width} name={"Control"} icon={showChecks ? check(UtilityHelper.EmptyGuid, PERM_LEVEL.CONTROL) : undefined} onClick={() => SetPermission(UtilityHelper.EmptyGuid, PERM_LEVEL.CONTROL)} />
        <DropDownItem width={width} name={"Edit"}    icon={showChecks ? check(UtilityHelper.EmptyGuid, PERM_LEVEL.EDIT) : undefined}    onClick={() => SetPermission(UtilityHelper.EmptyGuid, PERM_LEVEL.EDIT)} />
        <DropDownItem width={width} name={"None"}    icon={showChecks ? check(UtilityHelper.EmptyGuid, PERM_LEVEL.NONE) : undefined}    onClick={() => SetPermission(UtilityHelper.EmptyGuid, PERM_LEVEL.NONE)} />
      </DropDownMenu>
    </DropDownMenu>
  );

  return (
    <MenuRoot onOpenChange={(d) => {
        if(canvas.contextMenuLock){
            d.open = false;
        }
        if (d.open) {
          const opened = canvas?.getActiveObjects() || [];
          setSelectedObjects(opened);
          const token = inspectedToken(canvas);
          setInspected(token);
          // What addon items in these menus get as variables when clicked.
          const position = ClientMediator.sendCommand("BattleMap", "GetLastClickPos", { contextId: battleMapId });
          const mapId = ClientMediator.sendCommand("BattleMap", "GetSelectedMapID", { contextId: battleMapId });
          const contexts = battleMapMenuContexts({ battleMapId, mapId, position, selected: token ? [token] : opened });
          Object.entries(contexts).forEach(([viewId, context]) => setMenuContext(viewId, context));
        }
    }}>
      <Subscribable commandPrefix="permission_update" onMessage={(msg) => {
        if (msg.data?.entityType !== 'ElementModel' || msg.data?.id !== selectedId) return;
        setElementPermissions(msg.data.permissions ?? {});
      }} />
      <MapsSyncer maps={maps} setMaps={setMaps} />
      <CollectionSyncer
        collection={allCards}
        setCollection={setAllCards}
        commandPrefix="card"
        onAdd={handleCardAdded}
        onDelete={handleCardDeleted}
      />
      {/* asChild: a div, not Chakra's default button, so the map isn't one big button
          (it would take every button style and be announced as a button). */}
      <MenuContextTrigger asChild>
        <div className="nm_bm_contextTrigger"><MapTouchGuard>{children}</MapTouchGuard></div>
      </MenuContextTrigger>
      <MenuContent>
        {selectedObjects && selectedObjects.length === 1 ? (
          <>
            <Heading
              size={"xs"}
              style={{
                textAlign: "center",
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              {selectedObjects[0].name}
            </Heading>
            <DropDownItem
              width={width}
              name={"Delete"}
              icon={FaTrash}
              onClick={HandleDelete}
            />
            {selectedObjects[0]?.isToken && canEditMap && (
              <DropDownItem
                width={width}
                name={"Add to turn order"}
                icon={FaListOl}
                onClick={AddToTurnOrder}
              />
            )}
            <DropDownItem
              width={width}
              name={"Copy"}
              icon={FaCopy}
              onClick={CopyElements}
            />
            <DropDownItem
              width={width}
              name={"Paste"}
              icon={FaPaste}
              onClick={PasteElements}
            />
            {canEditMap && (
              <DropDownMenu submenu={true} width={width} name={"More Actions"}>
                <DropDownItem
                  width={width}
                  name={"Ungroup"}
                  onClick={() => SwitchLayer(RESERVED_LAYERS.MAP)}
                  icon={FaObjectUngroup}
                />
                <DropDownItem
                  width={width}
                  name={"Move Up"}
                  onClick={() => MoveUp()}
                  icon={FaArrowAltCircleUp}
                />
                <DropDownItem
                  width={width}
                  name={"Move Down"}
                  onClick={() => MoveDown()}
                  icon={FaArrowAltCircleDown}
                />
              </DropDownMenu>
            )}
            {canEditMap && layerMenu}
            <DropDownItem
              width={width}
              name={"Properties"}
              onClick={HandleSpawnProperties}
              icon={FaWrench}
            />
            {selectedObjects[0]?.isToken && selectedObjects[0]?.tokenData?.assignableIcons?.length > 0 && (
              <DropDownItem
                width={width}
                name={"Manage Icons"}
                onClick={() => ClientMediator.sendCommand("BattleMap", "ShowIconPicker", {
                  contextId: battleMapId,
                  tokenId: selectedObjects[0].id,
                })}
                icon={FaTags}
              />
            )}
            {selectedObjects[0]?.isToken && (
              <DropDownItem
                width={width}
                name={allTokensLocked ? "Unlock Scale/Rotate" : "Lock Scale/Rotate"}
                onClick={ToggleTokenControlsLock}
                icon={allTokensLocked ? FaLock : FaLockOpen}
              />
            )}
            {permissionsMenu}
            <AddonMenuItems viewId="battlemap_element" />
          </>
        ) : inspected ? (
          <>
            {/* Seen, not controlled: only its name and what addons offer for tokens
                (their actions check permissions on the server). */}
            <Heading size={"xs"} style={{ textAlign: "center" }}>
              {inspected.name}
            </Heading>
            <AddonMenuItems viewId="battlemap_element" />
          </>
        ) : selectedObjects.length > 1 ? (
          <>
            <Heading size={"xs"} style={{ textAlign: "center" }}>
              {selectedObjects.length} selected
            </Heading>
            <DropDownItem width={width} name={"Delete"} icon={FaTrash} onClick={HandleDelete} />
            {selectedTokens.length > 0 && canEditMap && (
              <DropDownItem width={width} name={"Add to turn order"} icon={FaListOl} onClick={AddToTurnOrder} />
            )}
            <DropDownItem width={width} name={"Copy"} icon={FaCopy} onClick={CopyElements} />
            <DropDownItem width={width} name={"Paste"} icon={FaPaste} onClick={PasteElements} />
            {canEditMap && layerMenu}
            {selectedTokens.length > 0 && (
              <DropDownItem
                width={width}
                name={allTokensLocked ? "Unlock Scale/Rotate" : "Lock Scale/Rotate"}
                onClick={ToggleTokenControlsLock}
                icon={allTokensLocked ? FaLock : FaLockOpen}
              />
            )}
            {permissionsMenu}
          </>
        ) : (
          <>
            {canPlaceTokens && (
              <DropDownMenu
                viewId={"battlemap_add"}
                submenu={true}
                width={width}
                name={"Add"}
                icon={<FaPlus/>}
              >
                {tokenizableCards.length > 0 && (
                  <DropDownMenu submenu={true} width={width} name={"Token"} icon={<FaChess/>}>
                    {/* A GM/player can easily have 50+ tokenizable cards — stopPropagation
                        keeps typing/clicking from being swallowed as menu item navigation
                        (arrow-key/typeahead selection) or triggering the menu's closeOnSelect. */}
                    <div
                      style={{ padding: "4px 6px" }}
                      onClick={(e) => e.stopPropagation()}
                      onKeyDown={(e) => e.stopPropagation()}
                    >
                      <SearchInput value={tokenSearch} onChange={setTokenSearch} />
                    </div>
                    {filteredTokenizableCards.map((card) => (
                      <DropDownItem
                        key={card.id}
                        width={width}
                        name={card.name}
                        onClick={() => SpawnTokenFromCard(card.id)}
                      />
                    ))}
                  </DropDownMenu>
                )}
              </DropDownMenu>
            )}
            {canEditMap && (
              <DropDownItem
                width={width}
                name={"Paste"}
                icon={<FaPaste/>}
                onClick={() => PasteElements()}
              />
            )}
            <DropDownMenu
              submenu={true}
              width={width}
              name={"Battle Map"}
              icon={<FaMap/>}
            >
              <DropDownMenu requiresEdit submenu={true} width={width} name={"Show"} icon={<FaEye />}>
                <DropDownItem width={width} name={"All players"} onClick={() => ShowBattleMap()} />
                {GetPlayersForPermissions().map(player => (
                  <DropDownItem key={player.id} width={width} name={player.name || player.id}
                    onClick={() => ShowBattleMap(player.id)} />
                ))}
              </DropDownMenu>
              <DropDownItem
                width={width}
                name={"Tools"}
                onClick={HandleSpawnTools}
                icon={<FaWrench/>}
              />
            </DropDownMenu>
            {canEditMap && layerVisibilityMenu}
            {maps.length > 0 && canEditMap && (
              <SwitchMapSubmenu maps={maps} battleMapId={battleMapId} currentMapId={currentMap?.id} width={width} />
            )}
            {canEditMap && (
              <DropDownItem
                width={width}
                name={"Map Settings"}
                onClick={HandleSpawnMapSettings}
                icon={<FaCog/>}
              />
            )}
            {canEditMap && (
              <DropDownItem
                width={width}
                name={"Edit Grid"}
                onClick={() => {
                  ClientMediator.sendCommand("BattleMap", "EditGrid", {contextId: battleMapId})
                }}
                icon={<FaWrench/>}
              />
            )}
            <AddonMenuItems viewId="battlemap" />
          </>
        )}
      </MenuContent>
    </MenuRoot>
  );
};
export default BattleMapContextMenu;

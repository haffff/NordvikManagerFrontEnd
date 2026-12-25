import ClientMediator from "../../../ClientMediator";

export const CommandFactory = {
    CreateBattleMapUpdateCommand: (element, battleMapId, action) => {
        return { command: "element_update", battleMapId: battleMapId, data: element, action: action };
    },
    CreateUpdateCommand: (element,action) => {
        return { command: "element_update", data: element, action:action };
    },
    CreateAddCommand: (element, withSelection) => {
        return { command: "element_add", data: element, withSelection: withSelection };
    },
    CreateDeleteCommand: (element) => {
        return { command: "element_remove", data: element };
    },
    CreateGroupCommand: (groupElement, elementIds) => {
        return { command: "element_group", elementIds: elementIds, data: groupElement };
    },
    CreateUngroupCommand: (id, elements) => {
        return { command: "element_ungroup", data: elements, elementIds: [id] } ;
    },
    // An action behind a "/command" works on the map the player is looking at, so that goes along.
    CreateChatSendCommand: (message) => {
        const command = { command: "chat_push", data: message };
        if (typeof message !== "string" || !message.trim().startsWith("/")) return command;
        const battleMapId = ClientMediator.sendCommand("Game", "GetCurrentBattleMap")?.battleMapId;
        return battleMapId ? { ...command, battleMapId } : command;
    },
    CreateMapSettingsCommand: (dto) => {
        return { command: "settings_map", data: dto };
    },
    CreateGameSettingsCommand: (dto) => {
        return { command: "settings_game", data: dto };
    },
    CreatePlayerSettingsCommand: (dto) => {
        return { command: "settings_player", data: dto };
    },
    CreateChangeMapCommand: (mapId, battleMapId) => {
        return { command: "map_change", data: { mapId, id: battleMapId } };
    },
    CreateMapRemoveCommand: (mapId) => {
        return { command: "map_remove", data: mapId };
    },
    // treeParentId: the folder of the Map Selector it goes into.
    CreateMapAddCommand: (treeParentId) => {
        return treeParentId ? { command: "map_add", data: { treeParentId } } : { command: "map_add" };
    },
    CreateLayoutAddCommand: (layout) => {
        return { command: "layout_add", data: layout };
    },
    CreateLayoutUpdateCommand: (layout) => {
        return { command: "layout_update", data: layout };
    },
    CreateLayoutRemoveCommand: (id) => {
        return { command: "layout_remove", data: id };
    },
    CreateLayoutForceCommand: (id) => {
        return { command: "layout_forcechange", data: id };
    },
    // The layout a player gets on joining, in place of the game's default (layoutId null = the default).
    CreateLayoutAssignCommand: (playerId, layoutId) => {
        return { command: "layout_assign", data: { playerId, layoutId: layoutId ?? null } };
    },
    CreateUpdatePermissionsCommand: (id, dtoType, permissions) => {
        return { command: "permission_update", data: { id, entityType: dtoType, permissions } }
    },
    CreateDeleteBattleMap: (id) => {
        return { command: "battlemap_remove", data: id }
    },
    RenameBattleMap: (id, name) => {
        return { command: "battlemap_rename", data: { id, name } }
    },
    CreatePreviewStartCommand: (obj, battleMapId) => {
        return { command: "preview_start", data: obj, battleMapId }
    },
    CreatePreviewUpdateCommand: (obj, battleMapId) => {
        return { command: "preview_update", data: obj, battleMapId }
    },
    CreatePreviewEndCommand: (id) => {
        return { command: "preview_end", data: { id } }
    },
    CreateKickPlayerCommand: (id) => {
        return { command: "player_kick", data: id }
    },
    // GM only. Without playerId it opens for every other player. The target goes in data:
    // the server overwrites the command's own playerId with the sender's.
    CreateShowBattleMapCommand: (battleMapId, playerId) => {
        const data = { type: "Battlemap", syncId: battleMapId };
        if (playerId) data.targetPlayerId = playerId;
        return { command: "show_panel", data };
    },
    CreatePropertyRemoveCommand: (id) => {
        return { command: "property_remove", data: id }
    },
    CreatePropertyUpdateCommand: (dto) => {
        return { command: "property_update", data:  dto  }
    },
    CreatePropertyAddCommand: (dto) => {
        return { command: "property_add", data:  dto  }
    },
    CreatePropertyListItemAddCommand: (propertyId, fields) => {
        return { command: "property_list_item_add", data: { propertyId, fields } }
    },
    CreatePropertyListItemRemoveCommand: (propertyId, itemId) => {
        return { command: "property_list_item_remove", data: { propertyId, itemId } }
    },
    CreatePropertyListItemUpdateCommand: (propertyId, itemId, fields) => {
        return { command: "property_list_item_update", data: { propertyId, itemId, fields } }
    },
    CreatePropertyListReorderCommand: (propertyId, orderedItemIds) => {
        return { command: "property_list_reorder", data: { propertyId, orderedItemIds } }
    },
    CreateCustomLayerAddCommand: (name, afterLayerId) => {
        return { command: "custom_layer_add", data: { name, afterLayerId } }
    },
    CreateCustomLayerRemoveCommand: (itemId) => {
        return { command: "custom_layer_remove", data: { itemId } }
    },
    CreateCustomLayerMoveCommand: (itemId, direction) => {
        return { command: "custom_layer_move", data: { itemId, direction } }
    },
}

export default CommandFactory;
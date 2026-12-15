import * as React from "react";
import { Badge, Box, Circle, Flex, Text } from "@chakra-ui/react";
import { Tooltip } from "../../ui/tooltip";
import * as Dockable from "@hlorenzi/react-dockable";
import { FaCog } from "@react-icons/all-files/fa/FaCog";
import { FaUserSlash } from "@react-icons/all-files/fa/FaUserSlash";
import DList from "../../uiComponents/base/List/DList";
import DListItem from "../../uiComponents/base/List/DListItem";
import DListItemsButtonContainer from "../../uiComponents/base/List/DListItemsButtonContainer";
import DListItemButton from "../../uiComponents/base/List/ListItemDetails/DListItemButton";
import PlayerAvatar from "../../uiComponents/PlayerAvatar";
import AddonContextMenu from "../../uiComponents/base/DDItems/AddonContextMenu";
import ClientMediator from "../../../ClientMediator";
import useClientMediator from "../../uiComponents/hooks/useClientMediator";
import { ActiveTransportManager as WebSocketManagerInstance } from "../../../helpers/transport";
import CommandFactory from "../../BattleMap/Factories/CommandFactory";
import { BasePanel } from "../../uiComponents/base/BasePanel";
import { useDimensions } from "../../uiComponents/hooks/useDimensions";
import { usePermissions } from "../../../contexts/PermissionsContext";
import { AddAiPlayerForm } from "./AddAiPlayerForm";
import { useAiSwitches } from "../settings/useAiSwitches";

// ─── Online indicator dot ─────────────────────────────────────────────────────

const OnlineDot = ({ isConnected }) => (
  <Tooltip content={isConnected ? "Online" : "Offline"}>
    <Circle
      width="10px"
      height="10px"
      flexShrink={0}
      bg={isConnected ? "green.400" : "red.400"}
      boxShadow={isConnected ? "0 0 6px var(--chakra-colors-green-400)" : undefined}
    />
  </Tooltip>
);

// ─── Single player row ────────────────────────────────────────────────────────

const PlayerRow = React.memo(({ entry, isAdmin, isCurrentPlayer, isOwner, horizontal, compact, driverName }) => {
  const { player, isConnected } = entry;
  const isAgent = Boolean(player.isAgent);
  const name = player.name ?? player.Name ?? "Unknown";
  const isSystem = player.system ?? player.System ?? false;

  const handleKick = () => {
    WebSocketManagerInstance.Send(CommandFactory.CreateKickPlayerCommand(player.id ?? player.Id));
  };

  const handleSettings = () => {
    ClientMediator.sendCommand("Game", "CreateNewPanel", {
      type: "PlayerSettingsPanel",
      props: { player },
    });
  };

  // Right-click: addon items in "players_item" get this player as %targetPlayerId% /
  // %targetPlayerName% (%playerId% is whoever clicked, as in every action).
  return (
    <AddonContextMenu
      viewId="players_item"
      context={() => ({ targetPlayerId: player.id ?? player.Id, targetPlayerName: name })}
    >
    <DListItem
      withHover
      isSelected={isCurrentPlayer}
      flexProps={{ direction: horizontal ? "row" : "column", align: "center", gap: 2 }}
    >
      {/* Avatar with online indicator overlay (an AI player has no browser to be online in) */}
      <Box position="relative" flexShrink={0}>
        <PlayerAvatar player={player} size={compact ? 28 : 40} />
        {!isAgent && (
          <Box position="absolute" bottom="1px" right="1px">
            <OnlineDot isConnected={isConnected} />
          </Box>
        )}
      </Box>

      {/* Name + badges */}
      {!compact && (
        <Flex direction="column" flex="1" minW={0} gap="1px">
          <Text fontSize="xs" fontWeight="medium" noOfLines={1}>
            {name}
            {isCurrentPlayer && (
              <Text as="span" fontSize="2xs" color="gray.400" ml={1}>(you)</Text>
            )}
          </Text>
          {isOwner && (
            <Badge colorPalette="yellow" variant="subtle" fontSize="2xs" width="fit-content">
              GM
            </Badge>
          )}
          {isAgent && (
            <Tooltip content={driverName ? `AI player: GMs and ${driverName} can connect an AI as it` : "AI player: GMs can connect an AI as it"}>
              <Badge className="nm_aiPlayerBadge" colorPalette="purple" variant="subtle" fontSize="2xs" width="fit-content">
                AI
              </Badge>
            </Tooltip>
          )}
        </Flex>
      )}

      {/* Admin action buttons */}
      {isAdmin && (
        <DListItemsButtonContainer>
          <DListItemButton
            label="Settings"
            icon={FaCog}
            onClick={handleSettings}
          />
          {!isCurrentPlayer && !isSystem && !isOwner && (
            <DListItemButton
              label="Kick"
              icon={FaUserSlash}
              color="red"
              onClick={handleKick}
            />
          )}
        </DListItemsButtonContainer>
      )}
    </DListItem>
    </AddonContextMenu>
  );
});

// ─── Build sorted entry list ──────────────────────────────────────────────────

const buildEntries = (allPlayers, connectedPlayers) => {
  const connectedIds = new Set((connectedPlayers ?? []).map((p) => p.id ?? p.Id));
  return (allPlayers ?? [])
    .map((p) => ({ player: p, isConnected: connectedIds.has(p.id ?? p.Id) }))
    .sort((a, b) => {
      // connected first, AI players last, then by name
      if (a.isConnected !== b.isConnected) return a.isConnected ? -1 : 1;
      if (Boolean(a.player.isAgent) !== Boolean(b.player.isAgent)) return a.player.isAgent ? 1 : -1;
      const na = a.player.name ?? a.player.Name ?? "";
      const nb = b.player.name ?? b.player.Name ?? "";
      return na.localeCompare(nb);
    });
};

// ─── Main panel ───────────────────────────────────────────────────────────────

export const PlayersPanel = () => {
  const [entries, setEntries]           = React.useState([]);
  const [currentPlayerId, setCurrentPlayerId] = React.useState(null);
  const [ownerId, setOwnerId]           = React.useState(null);
  // Managing players (settings, kick) follows Edit on the game.
  const { canEditGame } = usePermissions();
  const isAdmin = canEditGame;
  // AI players only while the game allows them (Settings → Game → AI).
  const aiSwitches = useAiSwitches();

  const panelRef = React.useRef(null);
  const { width, height } = useDimensions(panelRef);

  const ctx = Dockable.useContentContext();
  ctx.setTitle(isAdmin ? "Manage Players" : "Players");

  // ── initial load ───────────────────────────────────────────────────────────

  React.useEffect(() => {
    const load = async () => {
      const [allPlayers, connected, currentPlayer, owner] = await Promise.all([
        ClientMediator.sendCommandWaitForRegisterAsync("Game", "GetPlayers",         { uniqueKey: "pp_all" },     true),
        ClientMediator.sendCommandWaitForRegisterAsync("Game", "GetConnectedPlayers", { uniqueKey: "pp_conn" },    true),
        ClientMediator.sendCommandWaitForRegisterAsync("Game", "GetCurrentPlayer",   { uniqueKey: "pp_current" }, true),
        ClientMediator.sendCommandWaitForRegisterAsync("Game", "GetOwner",           { uniqueKey: "pp_owner" },   true),
      ]);

      const currentId = currentPlayer?.id ?? currentPlayer?.Id ?? null;
      setCurrentPlayerId(currentId);
      setOwnerId(owner ?? null);

      setEntries(buildEntries(allPlayers, connected));
    };

    load().catch(console.error);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // ── live updates via ClientMediator ───────────────────────────────────────

  const handleEvent = React.useCallback((eventName, data) => {
    if (eventName !== "PlayersChanged") return;
    const { all, connected } = data;
    setEntries(buildEntries(all, connected));
  }, []);

  useClientMediator("PlayersPanel", { onEvent: handleEvent });

  // ── layout ─────────────────────────────────────────────────────────────────

  const horizontal = height >= 200;   // tall panel → vertical list (row items)
  const compact    = width  <  160;   // very narrow → avatars only

  return (
    <BasePanel 
      title={isAdmin ? "Admin players management panel" : undefined}
      helpText={isAdmin ? "You can manage players here, change settings of them or kick them out of your game" : undefined}
      docUrl={isAdmin ? "/user-guide/players-and-settings#managing-players-gm" : undefined}
      direction={horizontal ? "column" : "row"} 
      baseRef={panelRef}>
      <DList>
        {entries.map((entry) => {
          const pid = entry.player.id ?? entry.player.Id;
          const driver = entry.player.agentOwnerPlayerId
            ? entries.find((e) => (e.player.id ?? e.player.Id) === entry.player.agentOwnerPlayerId)
            : null;
          return (
            <PlayerRow
              key={pid}
              entry={entry}
              driverName={driver?.player.name}
              isAdmin={isAdmin}
              isCurrentPlayer={pid === currentPlayerId}
              isOwner={(pid === ownerId)}
              horizontal={horizontal}
              compact={compact}
            />
          );
        })}
      </DList>
      {isAdmin && !compact && aiSwitches.llms && aiSwitches.aiPlayers && (
        <AddAiPlayerForm
          humans={entries.map((e) => e.player).filter((p) => !p.isAgent && !(p.system ?? p.System))}
        />
      )}
    </BasePanel>
  );
};

export default PlayersPanel;

import * as React from "react";
import { Box, Button, Flex, HStack, Icon, Text } from "@chakra-ui/react";
import * as Dockable from "@hlorenzi/react-dockable";
import { FaChevronLeft } from "@react-icons/all-files/fa/FaChevronLeft";
import { FaChevronRight } from "@react-icons/all-files/fa/FaChevronRight";
import { FaMinus } from "@react-icons/all-files/fa/FaMinus";
import { FaMusic } from "@react-icons/all-files/fa/FaMusic";
import { FaPause } from "@react-icons/all-files/fa/FaPause";
import { FaPlay } from "@react-icons/all-files/fa/FaPlay";
import { FaStop } from "@react-icons/all-files/fa/FaStop";
import { toaster } from "../../ui/toaster";
import { BasePanel } from "../../uiComponents/base/BasePanel";
import Subscribable from "../../uiComponents/base/Subscribable";
import DTreeList from "../../uiComponents/treeList/DTreeList";
import DListItem from "../../uiComponents/base/List/DListItem";
import DLabel from "../../uiComponents/base/Text/DLabel";
import DListItemButton from "../../uiComponents/base/List/ListItemDetails/DListItemButton";
import VolumeSlider from "../../uiComponents/VolumeSlider";
import DListItemsButtonContainer from "../../uiComponents/base/List/DListItemsButtonContainer";
import NowPlaying from "./NowPlaying";
import SettingsPanel from "../settings/SettingsPanel";
import ClientMediator from "../../../ClientMediator";
import { usePermissions } from "../../../contexts/PermissionsContext";
import { SplitPane, useSplitView } from "../../uiComponents/base/SplitPane";
import themeColors from "../../../helpers/themeColors";
import { useResync, useResyncKey } from "../../../helpers/resync";

// ── Module-level constants ────────────────────────────────────────────────────

// Right-click on a playlist: addon items in "playlists_item" get %playlistId%; on a folder,
// those in "playlists_folder" get %folderId%, %folderName% and %itemIds%.
const PLAYLIST_ADDON_MENU = {
  viewId: "playlists_item",
  context: (p) => ({ playlistId: p?.id, playlistName: p?.name ?? "" }),
  folderViewId: "playlists_folder",
};

// PlaybackMode is a numeric enum on the backend (System.Text.Json default, no
// JsonStringEnumConverter configured) — 0 = Sequential, 1 = Concurrent.
const EDITABLE_DICT = [
  { key: "name", label: "Name", type: "string", required: true },
  { key: "description", label: "Description", type: "textarea" },
  {
    key: "mode",
    label: "Playback Mode",
    type: "select",
    options: [
      { value: 0, label: "Sequential" },
      { value: 1, label: "Concurrent" },
    ],
  },
  { key: "shuffle", label: "Shuffle (Sequential only)", type: "boolean" },
  { key: "repeat", label: "Repeat", type: "boolean" },
  { key: "hideTrackNames", label: "Hide track names from players", type: "boolean" },
  {
    key: "resourceIds",
    label: "Tracks",
    type: "materialSelect",
    multiple: true,
    additionalFilter: (item) => item.mimeType?.startsWith("audio"),
  },
];

// What the server says of a playlist that plays (playlist_play, GetCurrentPlayback).
const toPlayback = (data, status) => ({
  status,
  mode: data.mode,
  shuffle: data.shuffle,
  repeat: data.repeat,
  trackOrder: data.trackOrder ?? [],
  index: data.currentTrackIndex ?? 0,
});

// ── Sub-components ────────────────────────────────────────────────────────────

const PlaylistCard = React.memo(({ playlist, isSelected, playbackStatus, onSelect, onPlay, onPause, onStop, onDelete, onVolume }) => (
  <DListItem isSelected={isSelected} onClick={() => onSelect(playlist)}>
    <DLabel>{playlist.name}</DLabel>
    {playbackStatus && (
      <Text fontSize="10px" color={playbackStatus === "playing" ? "green.400" : "yellow.400"} ml="6px">
        {playbackStatus === "playing" ? "▶ playing" : "⏸ paused"}
      </Text>
    )}
    <VolumeSlider label={`Volume of ${playlist.name}`} value={playlist.volume ?? 1} onCommit={(volume) => onVolume?.(playlist, volume)} />
    <DListItemsButtonContainer>
      <DListItemButton
        icon={FaPlay}
        color={playbackStatus === "playing" ? "green.400" : undefined}
        label="Play / Resume"
        onClick={(e) => {
          e.stopPropagation();
          onPlay(playlist);
        }}
      />
      <DListItemButton
        icon={FaPause}
        color={playbackStatus === "paused" ? "yellow.400" : undefined}
        label="Pause"
        hidden={!playbackStatus}
        onClick={(e) => {
          e.stopPropagation();
          onPause(playlist);
        }}
      />
      <DListItemButton
        icon={FaStop}
        label="Stop"
        hidden={!playbackStatus}
        onClick={(e) => {
          e.stopPropagation();
          onStop(playlist);
        }}
      />
    </DListItemsButtonContainer>
  </DListItem>
));

const EmptyState = ({ message = "Select a playlist to edit it" }) => (
  <Flex
    direction="column"
    align="center"
    justify="center"
    gap="12px"
    height="100%"
    color="gray.500"
    userSelect="none"
  >
    <Icon as={FaMusic} boxSize={10} opacity={0.35} />
    <Text fontSize="sm">{message}</Text>
  </Flex>
);

// A resize divider with a collapse/expand toggle riding on it — mirrors
// SoundboardPanel's CollapsibleDivider but collapses the pane on the opposite side
// (details, to the right, instead of the list, to the left), so the chevron
// direction is reversed: pointing right means "collapse rightward", left means
// "expand back out to the left".
const CollapsibleDivider = ({ isCollapsed, onToggle, onMouseDown }) => (
  <Box position="relative" flexShrink={0} width={isCollapsed ? "14px" : "4px"} height="100%">
    {!isCollapsed && (
      <Box
        position="absolute"
        inset={0}
        cursor="col-resize"
        bg={themeColors.controlStrong}
        _hover={{ bg: themeColors.accent }}
        onMouseDown={onMouseDown}
      />
    )}
    <Button
      size="2xs"
      position="absolute"
      top="50%"
      left="50%"
      transform="translate(-50%, -50%)"
      minW="16px"
      width="16px"
      height="32px"
      px={0}
      borderRadius="sm"
      bg={themeColors.control}
      borderWidth="1px"
      borderColor={themeColors.controlBorder}
      _hover={{ bg: themeColors.controlHover }}
      onClick={onToggle}
      zIndex={1}
    >
      <Icon as={isCollapsed ? FaChevronLeft : FaChevronRight} boxSize="10px" />
    </Button>
  </Box>
);

const RightPaneHeader = ({ playlist, confirmDelete, onDelete, onConfirmDelete, onCancelDelete }) => (
  <Flex
    align="center"
    px="12px"
    py="8px"
    borderBottomWidth="1px"
    borderColor={themeColors.divider}
    gap="10px"
    flexShrink={0}
  >
    <DLabel>{playlist.name}</DLabel>
    <Flex grow={1} />
    {confirmDelete ? (
      <HStack gap="6px">
        <Text fontSize="xs" color="red.400">Delete?</Text>
        <Button size="xs" colorScheme="red" variant="solid" onClick={onConfirmDelete}>
          Yes
        </Button>
        <Button size="xs" variant="outline" onClick={onCancelDelete}>
          No
        </Button>
      </HStack>
    ) : (
      <DListItemButton icon={FaMinus} color="red" label="Delete playlist" onClick={onDelete} />
    )}
  </Flex>
);

// ── Main component ────────────────────────────────────────────────────────────

export const PlaylistsPanel = () => {
  const { canEditGame } = usePermissions();
  const [playlists, setPlaylists] = React.useState([]);
  const [selectedId, setSelectedId] = React.useState(null);
  const treeRefreshRef = React.useRef(null);
  const [confirmDelete, setConfirmDelete] = React.useState(false);
  // { [playlistId]: { status: "playing" | "paused", mode, shuffle, repeat, trackOrder, index } }
  // — display-only, fed by playback broadcasts.
  // PlaybackManager (Game.js) owns the actual audio; this panel only reflects status.
  const [playback, setPlayback] = React.useState({});
  const [isDetailsCollapsed, setIsDetailsCollapsed] = React.useState(false);

  // List and detail side by side, or one at a time when narrow.
  const split = useSplitView();
  const openPlaylist = (id) => { setSelectedId(id); split.showDetail(); };

  const ctx = Dockable.useContentContext();
  ctx.setTitle("Playlists");

  const loadPlaylists = React.useCallback(async () => {
    const data = await ClientMediator.sendCommandAsync("Playlist", "GetPlaylists", { kind: 0 });
    if (data) setPlaylists(data);
  }, []);

  // After something changed: reload playlists and the folder tree (the server files a new
  // playlist in the tree on its next load).
  const reloadAll = React.useCallback(async () => {
    await loadPlaylists();
    treeRefreshRef.current?.();
  }, [loadPlaylists]);

  React.useEffect(() => {
    loadPlaylists();
  }, [loadPlaylists]);
  // Back after a dropped connection: changes made meanwhile never arrived.
  const resyncKey = useResyncKey();
  useResync(reloadAll);

  // Initial playback status, for button/badge state — actual audio playback is owned by
  // PlaybackManager (Game.js), this is display-only.
  React.useEffect(() => {
    ClientMediator.sendCommandAsync("Playlist", "GetCurrentPlayback").then((data) => {
      if (!Array.isArray(data)) return;
      const next = {};
      data.forEach((s) => { next[s.playlistId] = toPlayback(s, s.isPaused ? "paused" : "playing"); });
      setPlayback(next);
    });
  }, [resyncKey]);

  // Reset two-step confirm when selection changes
  React.useEffect(() => {
    setConfirmDelete(false);
  }, [selectedId]);

  const handlePlaybackEvent = React.useCallback((event) => {
    const data = event?.data ?? {};
    switch (event?.command) {
      case "playlist_play":
        setPlayback((prev) => ({ ...prev, [data.playlistId]: toPlayback(data, "playing") }));
        break;
      case "playlist_pause":
        setPlayback((prev) => ({ ...prev, [data.playlistId]: { ...prev[data.playlistId], status: "paused" } }));
        break;
      case "playlist_stop":
        setPlayback((prev) => {
          const next = { ...prev };
          delete next[data.playlistId];
          return next;
        });
        break;
      case "playlist_track_change":
        setPlayback((prev) => ({
          ...prev,
          [data.playlistId]: {
            ...prev[data.playlistId],
            status: "playing",
            trackOrder: data.trackOrder ?? prev[data.playlistId]?.trackOrder,
            index: data.trackIndex ?? 0,
          },
        }));
        break;
      default:
        break;
    }
  }, []);

  const selectedPlaylist = playlists.find((p) => p.id === selectedId) ?? null;

  const editorDto = React.useMemo(() => {
    if (!selectedPlaylist) return null;
    return {
      id: selectedPlaylist.id,
      name: selectedPlaylist.name,
      description: selectedPlaylist.description,
      mode: selectedPlaylist.mode,
      shuffle: selectedPlaylist.shuffle,
      repeat: selectedPlaylist.repeat,
      hideTrackNames: selectedPlaylist.hideTrackNames ?? false,
      resourceIds: (selectedPlaylist.resources ?? []).map((r) => r.id),
    };
  }, [selectedPlaylist]);

  // ── Actions ─────────────────────────────────────────────────────────────────

  // From the toolbar's + or a folder's "+ New playlist here" row.
  const handleAdd = async (_selected, { parentId = null } = {}) => {
    const { status, body } = await ClientMediator.sendCommandAsync("Playlist", "AddPlaylist", {
      Name: "New Playlist",
      TreeParentId: parentId,
      Description: "",
      Mode: 0,
      Shuffle: false,
      Repeat: true,
      Kind: 0,
      ResourceIds: [],
    });
    if (status < 200 || status >= 300) {
      toaster.create({ title: "Failed to create playlist", description: body?.error, type: "error", duration: 5000 });
      return;
    }
    await reloadAll();
    if (body?.id) openPlaylist(body.id);
  };

  const handlePlay = async (playlist) => {
    const { status, body } = await ClientMediator.sendCommandAsync("Playlist", "Play", { playlistId: playlist.id });
    if (status < 200 || status >= 300) {
      toaster.create({ title: "Failed to play playlist", description: body?.error, type: "error", duration: 5000 });
    }
  };

  const handlePause = async (playlist) => {
    const { status, body } = await ClientMediator.sendCommandAsync("Playlist", "Pause", { playlistId: playlist.id });
    if (status < 200 || status >= 300) {
      toaster.create({ title: "Failed to pause playlist", description: body?.error, type: "error", duration: 5000 });
    }
  };

  const handleStopPlayback = async (playlist) => {
    const { status, body } = await ClientMediator.sendCommandAsync("Playlist", "Stop", { playlistId: playlist.id });
    if (status < 200 || status >= 300) {
      toaster.create({ title: "Failed to stop playlist", description: body?.error, type: "error", duration: 5000 });
    }
  };

  // "Next" or "Previous". The track skipped from goes along, so a double click (or a second
  // GM's click, or the track just ending) doesn't skip twice.
  const handleSkip = async (playlist, command) => {
    const { status, body } = await ClientMediator.sendCommandAsync("Playlist", command, {
      playlistId: playlist.id,
      fromTrackIndex: playback[playlist.id]?.index,
    }) ?? {};
    if (!(status >= 200 && status < 300)) {
      toaster.create({ title: "Failed to change the track", description: body?.error, type: "error", duration: 5000 });
    }
  };

  // RemovePlaylist's success path always returns the CommandResponse enum as a bare
  // number (0 Ok / 5 NoChange). Anything else — including `undefined`, which is what
  // the plain-400 "not a player in this game" case yields — is treated as a failure.
  const handleDelete = async (playlist) => {
    const body = await ClientMediator.sendCommandAsync("Playlist", "RemovePlaylist", playlist.id);
    if (typeof body !== "number") {
      toaster.create({ title: "Failed to delete playlist", description: body?.error, type: "error", duration: 5000 });
      return;
    }
    if (selectedId === playlist.id) { setSelectedId(null); split.showList(); }
    setPlayback((prev) => {
      const next = { ...prev };
      delete next[playlist.id];
      return next;
    });
    await reloadAll();
  };

  // Saved for everyone; heard at once while the playlist plays.
  const handleVolume = async (playlist, volume) => {
    const { status, body } = await ClientMediator.sendCommandAsync("Playlist", "SetVolume", { playlist, volume }) ?? {};
    if (status < 200 || status >= 300) {
      toaster.create({ title: "Failed to change the volume", description: body?.error, type: "error", duration: 5000 });
      return;
    }
    await reloadAll();
  };

  const handleSave = async (changes) => {
    if (!editorDto) return;
    const merged = { ...editorDto, ...changes };
    const { status, body } = await ClientMediator.sendCommandAsync("Playlist", "UpdatePlaylist", {
      Id: merged.id,
      Name: merged.name,
      Description: merged.description ?? "",
      // Chakra's SelectRoot emits string values (e.g. "1") via onValueChange — the backend
      // enum requires a JSON number, so coerce regardless of what shape it arrives in.
      Mode: Number(merged.mode ?? 0),
      Shuffle: merged.shuffle ?? false,
      Repeat: merged.repeat ?? true,
      HideTrackNames: merged.hideTrackNames ?? false,
      Kind: 0,
      ResourceIds: merged.resourceIds ?? [],
    }) ?? {};
    if (status < 200 || status >= 300) {
      toaster.create({ title: "Failed to save playlist", description: body?.error, type: "error", duration: 5000 });
      return;
    }
    await reloadAll();
  };

  // ── Derived state ────────────────────────────────────────────────────────────

  if (!canEditGame) {
    return (
      <BasePanel>
        <EmptyState message="Only players who can edit the game can manage playlists." />
      </BasePanel>
    );
  }

  // ── Render ───────────────────────────────────────────────────────────────────

  return (
    <BasePanel>
      {/* Only playlist_notify (add/update/delete) should trigger a refetch — playback
          broadcasts (play/pause/stop/track_change) are frequent and already tracked
          locally via handlePlaybackEvent below, so refetching on those would be wasteful. */}
      <Subscribable commandPrefix="playlist_notify" onMessage={() => reloadAll()} />
      <Subscribable commandPrefix="playlist" onMessage={handlePlaybackEvent} />
      <SplitPane
        split={split}
        backLabel="playlists"
        detailHidden={isDetailsCollapsed}
        renderDivider={(onMouseDown) => (
          <CollapsibleDivider
            isCollapsed={isDetailsCollapsed}
            onToggle={() => setIsDetailsCollapsed((c) => !c)}
            onMouseDown={onMouseDown}
          />
        )}
        list={
          <Flex flex={1} minH={0} direction="column" px="4px" pt="4px">
            <DTreeList
              entityType="Playlist"
              transferKind="playlist"
              items={playlists}
              canEditFolders={canEditGame}
              withAddItem={canEditGame}
              onAddItem={handleAdd}
              addRowLabel="New playlist"
              addonMenu={PLAYLIST_ADDON_MENU}
              refreshRef={treeRefreshRef}
              estimatedRowHeight={44}
              onSelect={(sel) => { if (sel?.itemRef) openPlaylist(sel.itemRef.id); }}
              generateItem={(p) => (
                <PlaylistCard
                  playlist={p}
                  isSelected={selectedId === p.id}
                  playbackStatus={playback[p.id]?.status}
                  onSelect={(playlist) => openPlaylist(playlist.id)}
                  onPlay={handlePlay}
                  onPause={handlePause}
                  onStop={handleStopPlayback}
                  onDelete={handleDelete}
                  onVolume={handleVolume}
                />
              )}
            />
            <NowPlaying
              playlists={playlists}
              playback={playback}
              onPlay={handlePlay}
              onPause={handlePause}
              onStop={handleStopPlayback}
              onNext={(playlist) => handleSkip(playlist, "Next")}
              onPrevious={(playlist) => handleSkip(playlist, "Previous")}
            />
          </Flex>
        }
        detail={selectedPlaylist && editorDto ? (
          <>
            <RightPaneHeader
              playlist={selectedPlaylist}
              confirmDelete={confirmDelete}
              onDelete={() => setConfirmDelete(true)}
              onConfirmDelete={() => {
                handleDelete(selectedPlaylist);
                setConfirmDelete(false);
              }}
              onCancelDelete={() => setConfirmDelete(false)}
            />
            <Box flex={1} overflowY="auto" px="4px" py="4px">
              <SettingsPanel
                key={selectedPlaylist.id}
                dto={editorDto}
                editableKeyLabelDict={EDITABLE_DICT}
                onSave={handleSave}
              />
            </Box>
          </>
        ) : (
          <EmptyState />
        )}
      />
    </BasePanel>
  );
};

export default PlaylistsPanel;

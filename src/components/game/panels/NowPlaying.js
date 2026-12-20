import * as React from "react";
import { Box, Flex, HStack, Text } from "@chakra-ui/react";
import { FaPause } from "@react-icons/all-files/fa/FaPause";
import { FaPlay } from "@react-icons/all-files/fa/FaPlay";
import { FaStepBackward } from "@react-icons/all-files/fa/FaStepBackward";
import { FaStepForward } from "@react-icons/all-files/fa/FaStepForward";
import { FaStop } from "@react-icons/all-files/fa/FaStop";
import DListItemButton from "../../uiComponents/base/List/ListItemDetails/DListItemButton";
import AddonContextMenu from "../../uiComponents/base/DDItems/AddonContextMenu";
import themeColors from "../../../helpers/themeColors";

const CONCURRENT = 1;

// What a playing playlist plays now and next, as texts.
// playback: { mode, shuffle, repeat, trackOrder, index }, as the server sends it.
export function describePlayback(playlist, playback) {
  const name = (id) => playlist.resources?.find((r) => r.id === id)?.name ?? "Unknown track";
  const order = playback.trackOrder ?? [];
  if (Number(playback.mode) === CONCURRENT) {
    return { current: order.map(name).join(", "), next: null, canSkip: false };
  }
  const index = playback.index ?? 0;
  const current = order[index] ? name(order[index]) : "Unknown track";
  // How it was started counts, not what the playlist's settings say now.
  const repeat = playback.repeat ?? playlist.repeat;
  const shuffle = playback.shuffle ?? playlist.shuffle;
  let next;
  if (index + 1 < order.length) next = name(order[index + 1]);
  else if (!repeat) next = "end of playlist";
  // The server starts a new round from the playlist as it is then, shuffled anew.
  else if (shuffle && (playlist.resources?.length ?? 0) > 1) next = "random track (reshuffles)";
  else next = playlist.resources?.[0]?.name ?? "end of playlist";
  return { current, next, canSkip: true };
}

// The playlists playing (or paused) right now, wherever they are in the folders.
export const NowPlaying = ({ playlists, playback, onPlay, onPause, onStop, onNext, onPrevious }) => {
  const active = playlists.filter((p) => playback[p.id]);
  if (active.length === 0) return null;

  return (
    <Box role="region" aria-label="Now playing" flexShrink={0} maxH="40%" overflowY="auto" borderTopWidth="1px" borderColor={themeColors.divider}>
      {active.map((playlist) => {
        const state = playback[playlist.id];
        const { current, next, canSkip } = describePlayback(playlist, state);
        const playing = state.status === "playing";
        // Right-click: addon items in "playlists_playing" get the playlist and the track it
        // plays (resourceId is empty while it plays all its tracks at once).
        const sequential = Number(state.mode) !== CONCURRENT;
        const index = state.index ?? 0;
        return (
          <AddonContextMenu
            key={playlist.id}
            viewId="playlists_playing"
            asChild
            context={() => ({
              playlistId: playlist.id, playlistName: playlist.name ?? "",
              resourceId: sequential ? (state.trackOrder?.[index] ?? "") : "",
              trackIndex: sequential ? index : "", status: state.status ?? "",
            })}
          >
          <Flex align="center" gap="8px" px="8px" py="6px">
            <Box flex={1} minW={0}>
              <Text fontSize="10px" color="gray.500" truncate>{playlist.name}{playing ? "" : " (paused)"}</Text>
              <Text fontSize="sm" truncate title={current}>{current}</Text>
              {next && <Text fontSize="xs" color="gray.500" truncate title={next}>Next: {next}</Text>}
            </Box>
            <HStack gap="2px" flexShrink={0}>
              {canSkip && <DListItemButton icon={FaStepBackward} label="Previous track" onClick={() => onPrevious(playlist)} />}
              {playing
                ? <DListItemButton icon={FaPause} label="Pause" onClick={() => onPause(playlist)} />
                : <DListItemButton icon={FaPlay} label="Resume" onClick={() => onPlay(playlist)} />}
              {canSkip && <DListItemButton icon={FaStepForward} label="Next track" onClick={() => onNext(playlist)} />}
              <DListItemButton icon={FaStop} label="Stop" onClick={() => onStop(playlist)} />
            </HStack>
          </Flex>
          </AddonContextMenu>
        );
      })}
    </Box>
  );
};

export default NowPlaying;

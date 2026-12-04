import * as React from "react";
import { Flex, IconButton, Text } from "@chakra-ui/react";
import { FaMusic } from "@react-icons/all-files/fa/FaMusic";
import { FaVolumeMute } from "@react-icons/all-files/fa/FaVolumeMute";
import { FaVolumeUp } from "@react-icons/all-files/fa/FaVolumeUp";
import VolumeSlider from "../uiComponents/VolumeSlider";
import { getVolume, onVolumeChange, setVolume } from "../../helpers/audioVolume";
import { useNowPlaying } from "../../helpers/nowPlaying";

const musicVolume = () => getVolume("music");

// In the status bar, while music plays: what it is, and how loud it plays for you alone
// (the same volume as Music in Player Settings).
const MusicStatus = () => {
  const names = useNowPlaying();
  const volume = React.useSyncExternalStore(onVolumeChange, musicVolume);
  const beforeMute = React.useRef(1);
  if (!names) return null;

  const muted = volume === 0;
  const toggleMute = () => {
    if (!muted) beforeMute.current = volume;
    setVolume("music", muted ? beforeMute.current : 0);
  };
  const title = names.join(", ") || "Music";

  return (
    <Flex className="nm_musicStatus" role="group" aria-label="Music" align="center" gap={2} minW={0}>
      <FaMusic size={11} style={{ flexShrink: 0 }} />
      <Text fontSize="xs" truncate maxW="220px" minW={0} title={title}>{title}</Text>
      <IconButton size="2xs" variant="ghost" flexShrink={0} aria-label={muted ? "Unmute music" : "Mute music"} title={muted ? "Unmute music (only for you)" : "Mute music (only for you)"} onClick={toggleMute}>
        {muted ? <FaVolumeMute /> : <FaVolumeUp />}
      </IconButton>
      <VolumeSlider label="Your music volume" value={volume} width="60px" onCommit={(value) => setVolume("music", value)} />
    </Flex>
  );
};

export default MusicStatus;

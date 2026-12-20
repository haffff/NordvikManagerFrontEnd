import * as React from "react";
import { Box, Button, HStack, Text } from "@chakra-ui/react";

// Shown over the game when the browser offers no network address at all for the connection
// (WebRTCManager's isWebRTCBlocked error): a VPN extension or a privacy setting has turned
// WebRTC off. The status bar's one line doesn't say what to do about it.
export const WebRTCBlockedNotice = ({ onRetry }) => {
  const [hidden, setHidden] = React.useState(false);
  if (hidden) return null;
  return (
    <Box
      role="alert"
      position="fixed"
      top="50%"
      left="50%"
      transform="translate(-50%, -50%)"
      width="min(460px, calc(100vw - 32px))"
      maxH="calc(100dvh - 32px)"
      overflowY="auto"
      zIndex={10000}
      bg="gray.900"
      color="white"
      borderWidth="1px"
      borderColor="orange.500"
      borderRadius="md"
      boxShadow="dark-lg"
      p={5}
    >
      <Text fontSize="lg" fontWeight="semibold" mb={2}>Your browser is blocking the connection</Text>
      <Text fontSize="sm" mb={3}>
        The game connects with WebRTC, and something in this browser has it turned off. Usually
        that is a VPN extension, a VPN built into the browser, or a privacy extension.
      </Text>
      <Box as="ol" fontSize="sm" pl={5} mb={4} listStyleType="decimal">
        <li>In the VPN or privacy extension, turn off WebRTC blocking (often called &quot;WebRTC leak protection&quot;), or turn the extension off for now.</li>
        <li>Press Try again. If that doesn&apos;t help, restart the browser.</li>
        <li>Still blocked? Use another browser, or a private window without extensions.</li>
      </Box>
      <Text fontSize="xs" color="gray.400" mb={4}>
        Without that blocking, the game&apos;s host may be able to see your real IP address.
      </Text>
      <HStack justify="flex-end">
        <Button size="sm" variant="ghost" onClick={() => setHidden(true)}>Close</Button>
        <Button size="sm" colorPalette="blue" onClick={onRetry}>Try again</Button>
      </HStack>
    </Box>
  );
};

export default WebRTCBlockedNotice;

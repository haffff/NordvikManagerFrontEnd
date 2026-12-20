import * as React from "react";
import {
  Accordion,
  Badge,
  Box,
  Button,
  Flex,
  HStack,
  Icon,
  Separator,
  Spinner,
  Stack,
  Text,
} from "@chakra-ui/react";
import { FaBan } from "@react-icons/all-files/fa/FaBan";
import { FaChevronDown } from "@react-icons/all-files/fa/FaChevronDown";
import { FaExternalLinkAlt } from "@react-icons/all-files/fa/FaExternalLinkAlt";
import { FaLockOpen } from "@react-icons/all-files/fa/FaLockOpen";
import { FaTrash } from "@react-icons/all-files/fa/FaTrash";
import { FaUser } from "@react-icons/all-files/fa/FaUser";
import { FaUserSlash } from "@react-icons/all-files/fa/FaUserSlash";
import WebHelper from "../../helpers/WebHelper";
import CentralWebHelper from "../../helpers/CentralWebHelper";
import { toaster } from "../ui/toaster";
import {
  DialogBackdrop,
  DialogBody,
  DialogCloseTrigger,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogRoot,
} from "../ui/dialog";
import {
  PaginationItems,
  PaginationNextTrigger,
  PaginationPageText,
  PaginationPrevTrigger,
  PaginationRoot,
} from "../ui/pagination";

// ─── Central profiles ─────────────────────────────────────────────────────────
// The rows' names come from Central, asked through the GM server in one request for all the
// rows shown together (GET user/central-profiles?ids=): Central refuses requests from pages
// that aren't on its own addresses, as a GM server's page never is. A GM server that can't
// answer (older, or Central away) leaves each row to ask Central itself, which works where the
// page is Central's (the host build). Module-level, so it survives reopening the dialog.

const _profileCache = new Map(); // centralUserId → Promise<profile | null>
let _batch = null;               // ids waiting for the next request
const MAX_IDS_PER_REQUEST = 100; // the GM server's (and Central's) limit

const askCentralDirectly = async (id) =>
  (await CentralWebHelper.getAsync(`user/profile?userId=${encodeURIComponent(id)}`)) ?? null;

async function askThroughServer(ids) {
  const found = new Map();
  for (let i = 0; i < ids.length; i += MAX_IDS_PER_REQUEST) {
    const part = ids.slice(i, i + MAX_IDS_PER_REQUEST);
    const result = await WebHelper.getAsync(`user/central-profiles?ids=${part.map(encodeURIComponent).join(",")}`);
    if (!Array.isArray(result?.profiles)) return null;
    for (const profile of result.profiles) found.set(profile.id, profile);
  }
  return found;
}

function fetchCentralProfile(centralUserId) {
  if (_profileCache.has(centralUserId)) return _profileCache.get(centralUserId);
  if (!_batch) {
    // Rows mount together: collect their ids until this task ends, then ask once.
    const batch = (_batch = new Map());
    setTimeout(async () => {
      _batch = null;
      const ids = [...batch.keys()];
      const found = await askThroughServer(ids);
      for (const id of ids) {
        const resolve = batch.get(id);
        // Answered: an id Central left out isn't an account (any more).
        if (found) resolve(found.get(id) ?? null);
        else askCentralDirectly(id).then(resolve, () => resolve(null));
      }
    }, 0);
  }
  const promise = new Promise((resolve) => _batch.set(centralUserId, resolve));
  _profileCache.set(centralUserId, promise);
  // Not cached when it failed, so reopening the dialog asks again.
  promise.then((profile) => { if (!profile) _profileCache.delete(centralUserId); });
  return promise;
}

/** Only for tests: forget the names asked so far. */
export function clearCentralProfileCache() {
  _profileCache.clear();
}

// Why a moderation request failed: the server's own message if it sent one
// ({ error } or { message }), else its status.
async function failureReason(resp) {
  try {
    const body = await resp.json();
    const message = body?.error ?? body?.message;
    if (typeof message === "string" && message.trim()) return message.trim();
  } catch {
    // not JSON
  }
  // The backend refuses non-admins with a bare 401.
  if (resp.status === 401 || resp.status === 403) return "you are not allowed to do this";
  if (resp.status === 404) return "the server does not know this action or user";
  return `the server answered ${resp.status}`;
}

const sentence = (text) => (/[.!?…]$/.test(text) ? text : `${text}.`);

// The account's Central profile: undefined while loading, null when it can't be loaded.
function useCentralProfile(centralUserId) {
  const [profile, setProfile] = React.useState(undefined); // undefined = loading, null = failed

  React.useEffect(() => {
    let alive = true;
    fetchCentralProfile(centralUserId).then((p) => { if (alive) setProfile(p); });
    return () => { alive = false; };
  }, [centralUserId]);

  return profile;
}

const profileName = (profile) => profile?.userName ?? profile?.username ?? profile?.name ?? null;

// The account's name on the central server: null while loading, a shortened id if the
// profile can't be loaded.
function centralUsername(profile, centralUserId) {
  if (profile === undefined) return null;
  return profileName(profile) ?? centralUserId.slice(0, 8) + "…";
}

// A row's name: the Central user name, the nickname after it when it has one, the whole
// id on hover.
const CentralName = ({ profile, centralUserId, ...textProps }) => {
  if (profile === undefined) return <Spinner size="xs" />;
  const nickname = profileName(profile) && profile.nickname && profile.nickname !== profileName(profile) ? profile.nickname : null;
  return (
    <Text as="span" title={`Central account ${centralUserId}`} {...textProps}>
      {centralUsername(profile, centralUserId)}
      {nickname && <Text as="span" color="gray.400" fontWeight="normal"> ({nickname})</Text>}
    </Text>
  );
};

function centralProfileUrl(centralUserId) {
  const centralRoot = CentralWebHelper.BaseUrl.replace(/\/api$/, "");
  return centralRoot ? `${centralRoot}/profile?userId=${encodeURIComponent(centralUserId)}` : null;
}

const ProfileLinkButton = ({ centralUserId }) => {
  const url = centralProfileUrl(centralUserId);
  if (!url) return null;
  return (
    <Button
      size="xs"
      variant="ghost"
      colorPalette="blue"
      title="View profile on central server"
      onClick={(e) => {
        e.stopPropagation();
        window.open(url, "_blank", "noopener,noreferrer");
      }}
    >
      <Icon as={FaExternalLinkAlt} />
    </Button>
  );
};

// ─── PlayerRow ────────────────────────────────────────────────────────────────

const PlayerRow = React.memo(({ player, onKick }) => (
  <HStack
    justify="space-between"
    py="4px"
    px="8px"
    borderRadius="sm"
    _hover={{ bg: "whiteAlpha.50" }}
  >
    <HStack gap={2}>
      <Box
        w="10px"
        h="10px"
        borderRadius="full"
        flexShrink={0}
        style={{ backgroundColor: player.color }}
      />
      <Text fontSize="sm">{player.name}</Text>
    </HStack>
    <Button
      size="xs"
      variant="ghost"
      colorPalette="yellow"
      title="Kick this character from the game"
      onClick={() => onKick(player)}
    >
      <Icon as={FaUserSlash} />
    </Button>
  </HStack>
));

// ─── UserAccordionItem ────────────────────────────────────────────────────────

const UserAccordionItem = React.memo(({ centralUserId, players, onKick, onRemove, onBan }) => {
  const profile = useCentralProfile(centralUserId);
  const username = centralUsername(profile, centralUserId);

  const charLabel = `${players.length} character${players.length !== 1 ? "s" : ""}`;

  return (
    <Accordion.Item value={centralUserId}>
      <Accordion.ItemTrigger>
        <Flex flex={1} align="center" gap={2} minW={0}>
          <Icon as={FaUser} color="gray.500" flexShrink={0} boxSize="12px" />
          <Text
            fontWeight="medium"
            flex={1}
            overflow="hidden"
            textOverflow="ellipsis"
            whiteSpace="nowrap"
            fontSize="sm"
          >
            <CentralName profile={profile} centralUserId={centralUserId} />
          </Text>
          <HStack gap={1} mr={1} flexShrink={0}>
            <Badge size="sm" colorPalette="gray">{charLabel}</Badge>
          </HStack>
        </Flex>

        {/* Action buttons — stop propagation so they don't toggle the accordion */}
        <HStack gap={1} onClick={(e) => e.stopPropagation()} flexShrink={0}>
          <ProfileLinkButton centralUserId={centralUserId} />
          <Button
            size="xs"
            variant="ghost"
            colorPalette="red"
            title="Remove user and all their characters from this server"
            onClick={(e) => {
              e.stopPropagation();
              onRemove(centralUserId, username);
            }}
          >
            <Icon as={FaTrash} />
          </Button>
          <Button
            size="xs"
            variant="ghost"
            colorPalette="red"
            title="Ban user from this server"
            onClick={(e) => {
              e.stopPropagation();
              onBan(centralUserId, username);
            }}
          >
            <Icon as={FaBan} />
          </Button>
        </HStack>

        <Accordion.ItemIndicator>
          <Icon as={FaChevronDown} boxSize="10px" />
        </Accordion.ItemIndicator>
      </Accordion.ItemTrigger>

      <Accordion.ItemContent>
        <Box pb={2} pt={1}>
          {players.map((p) => (
            <PlayerRow key={p.id} player={p} onKick={onKick} />
          ))}
        </Box>
      </Accordion.ItemContent>
    </Accordion.Item>
  );
});

// ─── BannedUserRow ────────────────────────────────────────────────────────────

const BannedUserRow = React.memo(({ ban, onUnban }) => {
  const profile = useCentralProfile(ban.centralServerUserId);
  const username = centralUsername(profile, ban.centralServerUserId);
  const since = ban.bannedAt ? new Date(ban.bannedAt) : null;

  return (
    <HStack justify="space-between" py="4px" px="8px" borderRadius="sm" _hover={{ bg: "whiteAlpha.50" }}>
      <HStack gap={2} minW={0}>
        <Icon as={FaBan} color="red.400" flexShrink={0} boxSize="12px" />
        <Text fontSize="sm" fontWeight="medium">
          <CentralName profile={profile} centralUserId={ban.centralServerUserId} />
        </Text>
        {since && !Number.isNaN(since.getTime()) && (
          <Text fontSize="xs" color="gray.500">banned {since.toLocaleDateString()}</Text>
        )}
      </HStack>
      <HStack gap={1} flexShrink={0}>
        <ProfileLinkButton centralUserId={ban.centralServerUserId} />
        <Button
          size="xs"
          variant="ghost"
          colorPalette="green"
          title="Unban user"
          onClick={() => onUnban(ban.centralServerUserId, username)}
        >
          <Icon as={FaLockOpen} />
        </Button>
      </HStack>
    </HStack>
  );
});

// ─── PlayersTab ───────────────────────────────────────────────────────────────

const PlayersTab = React.memo(() => {
  const [pageData, setPageData] = React.useState(null);
  const [loading,  setLoading]  = React.useState(false);

  const [banned,   setBanned]   = React.useState([]);

  const load = React.useCallback(async (page = 1) => {
    setLoading(true);
    try {
      let result = await WebHelper.getAsync(`user/getplayers?page=${page}`);
      // The page emptied (its last players were kicked or banned): show the last one left.
      if (result && !result.data?.length && page > 1 && result.total > 0 && result.count > 0) {
        const lastPage = Math.ceil(result.total / result.count);
        if (lastPage < page) result = await WebHelper.getAsync(`user/getplayers?page=${lastPage}`);
      }
      setPageData(result ?? { page: 1, count: 10, total: 0, data: [] });
    } finally {
      setLoading(false);
    }
  }, []);

  // A ban deletes the user's players, so banned users are listed apart (a backend without
  // the endpoint answers undefined: no list).
  const loadBanned = React.useCallback(async () => {
    const result = await WebHelper.getAsync("user/getbannedusers");
    setBanned(Array.isArray(result) ? result : []);
  }, []);

  React.useEffect(() => { load(1); loadBanned(); }, [load, loadBanned]);

  // Group players by centralServerUserId (preserving first-seen order).
  const groups = React.useMemo(() => {
    if (!pageData?.data?.length) return [];
    const map = new Map();
    for (const player of pageData.data) {
      const uid = player.centralServerUserId;
      if (!map.has(uid)) map.set(uid, []);
      map.get(uid).push(player);
    }
    return [...map.entries()].map(([id, players]) => ({ id, players }));
  }, [pageData]);

  // Sends one moderation action. postAsync never throws: it resolves the Response, or
  // undefined when the server can't be reached, so success is resp.ok. (Checking only for
  // a throw made every action report success, e.g. unban while it posted to a route the
  // backend doesn't have.)
  // The lists reload either way: a failed request may still have changed something (the
  // backend saves a ban before closing the user's connections, which can fail).
  const runAction = async (path, body, { done, failed, page }) => {
    const resp = await WebHelper.postAsync(path, body);
    if (resp?.ok) {
      toaster.create({ description: done, type: "success", duration: 4000 });
    } else {
      const reason = resp ? await failureReason(resp) : "the server could not be reached";
      toaster.create({ description: sentence(`${failed}: ${reason}`), type: "error", duration: 6000 });
    }
    load((resp?.ok ? page : undefined) ?? pageData?.page ?? 1);
    loadBanned();
  };

  const handleKick = async (player) => {
    if (!window.confirm(`Kick "${player.name}" from the game?`)) return;
    await runAction("user/kickplayer", { playerId: player.id }, {
      done: `"${player.name}" kicked.`,
      failed: "Failed to kick player",
    });
  };

  const handleRemove = async (centralUserId, username) => {
    const label = username ?? "this user";
    if (!window.confirm(`Remove "${label}" entirely from this server? All their characters will be deleted.`)) return;
    await runAction("user/removeuser", { centralUserId }, {
      done: `"${label}" removed from server.`,
      failed: "Failed to remove user",
      page: 1,
    });
  };

  const handleBan = async (centralUserId, username) => {
    const label = username ?? "this user";
    if (!window.confirm(`Ban "${label}" from this server?`)) return;
    await runAction("user/banuser", { centralUserId }, {
      done: `"${label}" banned.`,
      failed: "Failed to ban user",
    });
  };

  const handleUnban = async (centralUserId, username) => {
    const label = username ?? "this user";
    if (!window.confirm(`Unban "${label}"?`)) return;
    // The backend's route is api/User/unbanuser (UserEndpoints.UnbanUser), next to banuser.
    // Banned users come from user/getbannedusers: a ban deletes their players.
    await runAction("user/unbanuser", { centralUserId }, {
      done: `"${label}" unbanned.`,
      failed: "Failed to unban user",
    });
  };

  if (loading && !pageData) {
    return (
      <Flex align="center" justify="center" py={12} gap={3} color="gray.500">
        <Spinner size="sm" />
        <Text fontSize="sm">Loading players…</Text>
      </Flex>
    );
  }

  return (
    <Stack gap={4}>
      <Box p={3} borderRadius="md" bg="blue.950" border="1px solid" borderColor="blue.800">
        <Text fontSize="sm" color="blue.300">
          Players are grouped by their central server account. Expand a row to see all characters
          for that user and kick individual ones, or use the action buttons to remove/ban the
          account entirely.
        </Text>
      </Box>

      {groups.length === 0 ? (
        <Text textAlign="center" color="gray.400" py={8} fontSize="sm">
          {loading ? "Loading…" : "No players found."}
        </Text>
      ) : (
        <Accordion.Root collapsible multiple variant="enclosed">
          {groups.map((g) => (
            <UserAccordionItem
              key={g.id}
              centralUserId={g.id}
              players={g.players}
              onKick={handleKick}
              onRemove={handleRemove}
              onBan={handleBan}
            />
          ))}
        </Accordion.Root>
      )}

      {pageData && pageData.total > pageData.count && (
        <PaginationRoot
          key={pageData.page}
          count={pageData.total}
          pageSize={pageData.count}
          page={pageData.page}
          onPageChange={(e) => load(e.page)}
          defaultPage={1}
        >
          <HStack>
            <PaginationPrevTrigger />
            <PaginationItems />
            <PaginationNextTrigger />
          </HStack>
          <PaginationPageText margin="10px" format="long" />
        </PaginationRoot>
      )}

      {banned.length > 0 && (
        <Stack gap={1}>
          <Text fontSize="sm" fontWeight="semibold" color="gray.300">
            Banned users ({banned.length})
          </Text>
          <Box border="1px solid" borderColor="whiteAlpha.200" borderRadius="md" py={1}>
            {banned.map((b) => (
              <BannedUserRow key={b.centralServerUserId} ban={b} onUnban={handleUnban} />
            ))}
          </Box>
        </Stack>
      )}
    </Stack>
  );
});

// ─── Dialog shell ─────────────────────────────────────────────────────────────

export const UserManagementDialog = ({ openRef }) => {
  const [open, setOpen] = React.useState(false);

  openRef.current = () => setOpen(true);

  return (
    <DialogRoot size="cover" open={open} onOpenChange={(e) => setOpen(e.open)}>
      <DialogBackdrop />
      <DialogContent>
        <DialogCloseTrigger />
        <DialogHeader>
          <HStack gap={2}>
            <Icon as={FaUser} />
            <Text>Player Management</Text>
          </HStack>
        </DialogHeader>
        <DialogBody>
          <Separator mb={4} />
          <PlayersTab />
        </DialogBody>
        <DialogFooter>
          <Button variant="outline" onClick={() => setOpen(false)}>
            Close
          </Button>
        </DialogFooter>
      </DialogContent>
    </DialogRoot>
  );
};

export default UserManagementDialog;

import * as React from 'react';
import { Box, Button, Flex, Icon, Image, Spinner, Tabs, Text } from '@chakra-ui/react';
import * as Dockable from "@hlorenzi/react-dockable";
import DList from '../../uiComponents/base/List/DList';
import DLabel from '../../uiComponents/base/Text/DLabel';
import { ActiveWebHelper as WebHelper } from '../../../helpers/transport';
import { BasePanel } from '../../uiComponents/base/BasePanel';
import DContainer from '../../uiComponents/base/Containers/DContainer';
import DListItemButton from '../../uiComponents/base/List/ListItemDetails/DListItemButton';
import { FaArrowLeft } from '@react-icons/all-files/fa/FaArrowLeft';
import { FaChessPawn } from '@react-icons/all-files/fa/FaChessPawn';
import { FaCode } from '@react-icons/all-files/fa/FaCode';
import { FaDatabase } from '@react-icons/all-files/fa/FaDatabase';
import { FaExchangeAlt } from '@react-icons/all-files/fa/FaExchangeAlt';
import { FaExternalLinkAlt } from '@react-icons/all-files/fa/FaExternalLinkAlt';
import { FaFile } from '@react-icons/all-files/fa/FaFile';
import { FaFolder } from '@react-icons/all-files/fa/FaFolder';
import { FaImages } from '@react-icons/all-files/fa/FaImages';
import { FaHashtag } from '@react-icons/all-files/fa/FaHashtag';
import { FaHdd } from '@react-icons/all-files/fa/FaHdd';
import { FaUpload } from '@react-icons/all-files/fa/FaUpload';
import { FaLink } from '@react-icons/all-files/fa/FaLink';
import { FaMinusCircle } from '@react-icons/all-files/fa/FaMinusCircle';
import { FaMusic } from '@react-icons/all-files/fa/FaMusic';
import { FaPen } from '@react-icons/all-files/fa/FaPen';
import { FaEye } from '@react-icons/all-files/fa/FaEye';
import { useHasThumbnails } from '../../../host/hostInfo';
import UtilityHelper from '../../../helpers/UtilityHelper';
import DTreeList from '../../uiComponents/treeList/DTreeList';
import CollectionSyncer from '../../uiComponents/base/CollectionSyncer';
import InputModal from '../../uiComponents/base/Modals/InputModal';
import { resourceEditFields, resourceEditDto, resourceUpdateData } from './resourceEdit';
import { editTokenResource, isTokenResource } from '../tokenEditing';
import { ActiveTransportManager as WebSocketManagerInstance } from '../../../helpers/transport';
import RefreshInfo from '../../uiComponents/treeList/RefreshInfoCard';
import DockableHelper from '../../../helpers/DockableHelper';
import ClientMediator from '../../../ClientMediator';
import { usePermissions } from '../../../contexts/PermissionsContext';
import { ENTITY_TYPES, PERM } from '../../BattleMap/Helpers/permissionBits';
import LookupPanel from './Addons/LookupPanel';
import SharedContentPanel from './SharedContentPanel';
import { creditLine, sharedContentAvailable } from '../../../helpers/sharedContent';
import DTreeListItem from '../../uiComponents/base/List/DTreeListItem';
import { toaster } from '../../ui/toaster';
import { Checkbox } from '../../ui/checkbox';
import ResourceImage from '../../uiComponents/ResourceImage';
import { Tooltip } from '../../ui/tooltip';
import {
    DialogRoot, DialogContent, DialogBody, DialogCloseTrigger, DialogHeader, DialogFooter, DialogTitle,
} from '../../ui/dialog';
import ProgressToastManager from '../../../helpers/ProgressToastManager';
import uploadMaterials from '../../../helpers/uploadMaterials';
import { takeDroppedExports } from '../../../helpers/droppedExports';
import { askImportDropped, reportImportFailed } from '../../uiComponents/ImportDropPrompt';
import { askImportCode } from '../../uiComponents/ImportCodePrompt';
import themeColors from "../../../helpers/themeColors";
import { useResync } from "../../../helpers/resync";

// ─── Constants ────────────────────────────────────────────────────────────────
// Right-click on a material: addon items in "materials_item" get %resourceId%, its name and
// mimeType (e.g. to offer "Make a map" only for images); on a folder, those in
// "materials_folder" get %folderId%, %folderName% and %itemIds%.
const MATERIAL_ADDON_MENU = {
    viewId: "materials_item",
    context: (item) => ({ resourceId: item?.id, resourceName: item?.name ?? "", mimeType: item?.mimeType ?? "" }),
    folderViewId: "materials_folder",
};


// ─── Storage badge ──────────────────────────────────────────────────────────
// ResourceModel.Storage: 0 = Blob (in the DB), 1 = ManagedFile (on disk, app-owned),
// 2 = Linked (on disk, GM-owned, never touched by delete — only "unlink" removes the row).
const STORAGE_META = {
    0: { icon: FaDatabase, color: "blue.300", label: "Stored in database" },
    1: { icon: FaHdd, color: "green.300", label: "Stored as a file on disk" },
    2: { icon: FaExternalLinkAlt, color: "orange.300", label: "Linked to a file on disk (not copied)" },
};

const StorageBadge = React.memo(({ storage }) => {
    const meta = STORAGE_META[storage ?? 0] ?? STORAGE_META[0];
    return <Icon as={meta.icon} boxSize={3} color={meta.color} title={meta.label} flexShrink={0} />;
});

// ─── LinkBrowserModal ───────────────────────────────────────────────────────
// GM-only local filesystem browser (backed by Materials/BrowseLocalDirectory) — lets the GM
// pick an existing file or folder on the machine running this backend to link in without
// copying its bytes. A browser can't hand JS a real OS path (File System Access API only
// exposes sandboxed handles), so this has to be a small server-driven browser instead of a
// native picker.
const LinkBrowserModal = ({ open, onClose, onLinked, parentFolder }) => {
    const [currentPath, setCurrentPath] = React.useState(null); // null = drive roots
    const [entries, setEntries] = React.useState([]);
    const [loading, setLoading] = React.useState(false);
    const [busy, setBusy] = React.useState(false);
    const [linking, setLinking] = React.useState(false);
    const linkingOperationIdRef = React.useRef(null);
    // Ticked files, path → entry. Kept while browsing other folders, dropped on reopening.
    const [selected, setSelected] = React.useState(() => new Map());
    // Goes up whenever the dialog opens or closes: a run of links started before that stops.
    const sessionRef = React.useRef(0);

    const load = React.useCallback((path) => {
        setLoading(true);
        const query = path ? `?path=${encodeURIComponent(path)}` : "";
        WebHelper.getAsync(`Materials/BrowseLocalDirectory${query}`)
            .then((data) => setEntries(Array.isArray(data) ? data : []))
            .catch((e) => {
                console.error("LinkBrowserModal: browse failed", e);
                setEntries([]);
            })
            .finally(() => setLoading(false));
    }, []);

    React.useEffect(() => {
        sessionRef.current += 1;
        if (open) { setCurrentPath(null); setSelected(new Map()); load(null); }
    }, [open, load]);

    const navigateInto = (entry) => { setCurrentPath(entry.fullPath); load(entry.fullPath); };

    // Best-effort parent path — good enough for browsing, doesn't need to be OS-perfect.
    const navigateUp = () => {
        if (!currentPath) return;
        const trimmed = currentPath.replace(/[\\/]+$/, "");
        const idx = Math.max(trimmed.lastIndexOf("/"), trimmed.lastIndexOf("\\"));
        const parent = idx > 0 ? trimmed.slice(0, idx) : null;
        setCurrentPath(parent);
        load(parent);
    };

    // One after another, so they land in the folder in this order. Files that fail stay
    // ticked, to try again.
    const linkFiles = async (files) => {
        const session = sessionRef.current;
        const failed = [];
        let linked = 0;
        let reason;
        setBusy(true);
        for (const entry of files) {
            if (sessionRef.current !== session) break;
            try {
                const { status, body } = await WebHelper.postAsync("Materials/LinkResource", {
                    Name: entry.name,
                    LocalPath: entry.fullPath,
                    ParentFolder: parentFolder ?? null,
                });
                if (status >= 200 && status < 300) { linked += 1; continue; }
                reason ??= body?.error;
            } catch (e) {
                console.error("LinkBrowserModal: link failed", e);
                reason ??= e?.message;
            }
            failed.push(entry);
        }
        setBusy(false);

        const current = sessionRef.current === session;
        if (failed.length) {
            toaster.create({
                title: files.length === 1 ? "Failed to link file" : `Failed to link ${failed.length} of ${files.length} files`,
                description: [failed.map((x) => x.name).join(", "), reason].filter(Boolean).join(": "),
                type: "error",
                duration: 5000,
            });
            if (current) setSelected(new Map(failed.map((x) => [x.fullPath, x])));
        }
        if (linked) onLinked({ keepOpen: !current || failed.length > 0 });
    };

    const files = entries.filter((x) => !x.isDirectory);
    const tickedHere = files.filter((x) => selected.has(x.fullPath)).length;
    const setTicked = (list, ticked) => setSelected((prev) => {
        const next = new Map(prev);
        for (const x of list) {
            if (ticked) next.set(x.fullPath, x); else next.delete(x.fullPath);
        }
        return next;
    });

    const linkCurrentFolder = async () => {
        if (!currentPath) return;
        setBusy(true);
        setLinking(true);
        // Big folders can take a while on the backend, so this just kicks the walk off — the
        // actual progress/completion arrives as a toast, driven by operation_progress/
        // complete/failed via ProgressToastManager.
        const { status, body } = await WebHelper.postAsync("Materials/LinkDirectory", {
            LocalDirectoryPath: currentPath,
            ParentFolder: parentFolder ?? null,
        });
        setBusy(false);
        if (status < 200 || status >= 300 || !body?.started) {
            setLinking(false);
            toaster.create({ title: "Failed to link folder", description: body?.error, type: "error", duration: 5000 });
            return;
        }
        linkingOperationIdRef.current = body.operationId;
        ProgressToastManager.start(body.operationId, { title: "Linking folder…" });
    };

    // Local UI concerns only (re-enable the button, refresh the file list) — the toast
    // itself is driven independently by ProgressToastManager's own Progress:* subscriptions.
    React.useEffect(() => {
        const onComplete = (data) => {
            if (data?.id !== linkingOperationIdRef.current) return;
            setLinking(false);
            onLinked();
        };
        const onFailed = (data) => {
            if (data?.id !== linkingOperationIdRef.current) return;
            setLinking(false);
        };
        const completeHandle = ClientMediator.on("Progress:Complete", onComplete);
        const failedHandle = ClientMediator.on("Progress:Failed", onFailed);
        return () => {
            ClientMediator.off(completeHandle);
            ClientMediator.off(failedHandle);
        };
    }, [onLinked]);

    return (
        <DialogRoot lazyMount size="lg" open={open} onOpenChange={(e) => { if (!e.open) onClose(); }}>
            <DialogContent>
                <DialogCloseTrigger />
                <DialogHeader><DialogTitle>Link local files or folders</DialogTitle></DialogHeader>
                <DialogBody>
                    <Flex align="center" gap={2} mb={2}>
                        <DListItemButton icon={FaArrowLeft} label="Up one level" hidden={!currentPath || linking} onClick={navigateUp} />
                        <Text fontSize="xs" color="gray.400" overflow="hidden" textOverflow="ellipsis" whiteSpace="nowrap" flex="1">
                            {currentPath ?? "This computer"}
                        </Text>
                        <Button size="xs" variant="outline" onClick={linkCurrentFolder} disabled={!currentPath || busy || linking}>
                            Link this folder
                        </Button>
                    </Flex>

                    {loading ? (
                        <Flex justify="center" py={4}><Spinner size="sm" /></Flex>
                    ) : (
                        <Box maxH="360px" overflowY="auto">
                            {files.length > 0 && (
                                <Checkbox
                                    size="sm" px={2} py={1}
                                    checked={tickedHere === files.length ? true : tickedHere > 0 ? "indeterminate" : false}
                                    onCheckedChange={() => setTicked(files, tickedHere !== files.length)}
                                    disabled={busy || linking}
                                >
                                    Select all files here
                                </Checkbox>
                            )}
                            {entries.map((entry) => (
                                <Flex key={entry.fullPath} align="center" gap={2} py={1} px={2} borderRadius="sm" _hover={{ bg: "whiteAlpha.100" }}>
                                    {!entry.isDirectory && (
                                        <Checkbox
                                            size="sm"
                                            inputProps={{ "aria-label": `Select ${entry.name}` }}
                                            checked={selected.has(entry.fullPath)}
                                            onCheckedChange={(e) => setTicked([entry], e.checked === true)}
                                            disabled={busy || linking}
                                        />
                                    )}
                                    <Icon as={entry.isDirectory ? FaFolder : FaFile} color={entry.isDirectory ? "yellow.400" : "gray.400"} flexShrink={0} />
                                    <Text
                                        fontSize="sm"
                                        flex="1"
                                        overflow="hidden"
                                        textOverflow="ellipsis"
                                        whiteSpace="nowrap"
                                        cursor={entry.isDirectory ? "pointer" : "default"}
                                        onClick={entry.isDirectory ? () => navigateInto(entry) : undefined}
                                    >
                                        {entry.name}
                                    </Text>
                                    {!entry.isDirectory && selected.size === 0 && (
                                        <Button size="2xs" variant="outline" onClick={() => linkFiles([entry])} disabled={busy || linking}>
                                            Link
                                        </Button>
                                    )}
                                </Flex>
                            ))}
                            {entries.length === 0 && <Text fontSize="xs" color="gray.500" px={2}>Empty</Text>}
                        </Box>
                    )}
                </DialogBody>
                <DialogFooter>
                    {selected.size > 0 && <>
                        <Button variant="ghost" onClick={() => setSelected(new Map())} disabled={busy || linking}>Clear selection</Button>
                        <Button colorPalette="blue" variant="outline" onClick={() => linkFiles([...selected.values()])} disabled={busy || linking}>
                            {`Link selected (${selected.size})`}
                        </Button>
                    </>}
                    <Button variant="outline" onClick={onClose}>Close</Button>
                </DialogFooter>
            </DialogContent>
        </DialogRoot>
    );
};

// ─── Panel ────────────────────────────────────────────────────────────────────

export const MaterialsPanel = ({ state }) => {
    const [resources, setResources]     = React.useState([]);
    const [ignoreRefresh, setIgnoreRefresh] = React.useState(false);
    const [linkModalOpen, setLinkModalOpen] = React.useState(false);
    const onFolderRenameOpenRef         = React.useRef(null);
    const editingAudioRef               = React.useRef(false);
    // One for each tab's tree: both are mounted, and each loads its own folders.
    const mineRefreshRef                = React.useRef(null);
    const allRefreshRef                 = React.useRef(null);
    const refreshTrees                  = React.useCallback(() => {
        mineRefreshRef.current?.();
        allRefreshRef.current?.();
    }, []);

    // Editors see everyone's materials and may move them between database and the server's
    // own folder; linking files from the host's disk is for the server's local admin only.
    const { hasEntityPermission, canEditGame, isLocalAdmin } = usePermissions();
    const gameId = React.useMemo(() => ClientMediator.sendCommand("Game", "GetGameId"), []);
    const canEditFolders = hasEntityPermission(ENTITY_TYPES.GAME, gameId, PERM.EDIT);

    const currentPlayer = React.useMemo(() => ClientMediator.sendCommand("Game", "GetCurrentPlayer"), []);

    // For the "All Resources" GM tab: prefix each resource's path with the owner's name
    // so DTreeList groups them into per-player folders automatically.
    const allResources = React.useMemo(() =>
        resources.map(r => ({
            ...r,
            path: r.playerName
                ? (r.path ? `${r.playerName}/${r.path}` : r.playerName)
                : (r.path ?? null),
        })),
    [resources]);

    const myResources = React.useMemo(() =>
        currentPlayer
            ? resources.filter(r => r.playerId === currentPlayer.id)
            : resources,
    [resources, currentPlayer]);

    const loadData = React.useCallback(() => {
        WebHelper.get("materials/getresources",
            (response) => setResources(response),
            (error)    => console.error(error)
        );
    }, []);

    React.useEffect(() => { loadData(); }, [loadData]);
    // Back after a dropped connection: resources added or removed meanwhile never arrived.
    useResync(loadData);

    const ctx = Dockable.useContentContext();
    ctx.setTitle("Materials");

    // ── upload ──────────────────────────────────────────────────────────────

    // An Export JSON file among them is offered for import instead.
    const handleFiles = React.useCallback(async (dropped, parentFolder = null) => {
        if (!dropped.length) return;
        const files = await takeDroppedExports(dropped, { ask: askImportDropped, onError: reportImportFailed, confirmCode: askImportCode });
        if (!files.length) return;
        setIgnoreRefresh(true);

        uploadMaterials(files, { parentFolder }).then(() => {
            setIgnoreRefresh(false);
            loadData();
            refreshTrees();
        });
    }, [loadData, refreshTrees]);

    // ── "+ Upload files here" / "Link local file or folder…" rows ─────────────
    // Each open folder (and the top level) ends with them; they add into that folder.
    const fileInputRef = React.useRef(null);
    const uploadFolderRef = React.useRef(null);
    const [linkFolder, setLinkFolder] = React.useState(null);

    const pickFiles = (parentId) => {
        uploadFolderRef.current = parentId;
        fileInputRef.current?.click();
    };

    // Two small buttons, not greyed text: it should be clear what each one does.
    const renderAddRow = (parentId) => {
        const where = parentId ? "into this folder" : "to the top of the list";
        return (
            <Flex gap="6px" py="3px" wrap="wrap">
                <Button size="2xs" variant="outline" onClick={() => pickFiles(parentId)} title={`Upload files from your computer ${where}`}>
                    <Icon as={FaUpload} boxSize="10px" />
                    Upload files
                </Button>
                {isLocalAdmin && (
                    <Button size="2xs" variant="outline" onClick={() => { setLinkFolder(parentId); setLinkModalOpen(true); }}
                        title={`Link files or folders on the server's disk ${where}, without copying them`}>
                        <Icon as={FaHdd} boxSize="10px" />
                        Link local file or folder…
                    </Button>
                )}
                {/* What's added there goes to the top of the list, so only that row offers it. */}
                {!parentId && canEditGame && sharedContentAvailable() && (
                    <Button size="2xs" variant="outline" onClick={() => DockableHelper.NewFloating(state, <SharedContentPanel />)}
                        title="Find maps, portraits and tokens other people shared">
                        <Icon as={FaImages} boxSize="10px" />
                        Shared content…
                    </Button>
                )}
            </Flex>
        );
    };

    // ── external drag-onto-panel ────────────────────────────────────────────

    const handlePanelDrop = (e) => {
        e.preventDefault();
        const files = [...e.dataTransfer.items]
            .filter((i) => i.kind === "file")
            .map((i) => i.getAsFile())
            .filter(Boolean);
        if (files.length) handleFiles(files);
    };

    // ── storage transfer ────────────────────────────────────────────────────
    // Moves an existing resource's bytes between storage modes (GM-only, enforced
    // server-side too). TargetStorage: 0 = Blob, 1 = ManagedFile — you can never transfer
    // *to* Linked, only create a Linked resource via the link browser above.
    const handleTransfer = React.useCallback(async (item, targetStorage) => {
        const { status, body } = await WebHelper.postAsync("Materials/TransferResourceStorage", {
            ResourceId: item.id,
            TargetStorage: targetStorage,
        });
        if (status < 200 || status >= 300) {
            toaster.create({ title: "Failed to change storage", description: body?.error, type: "error", duration: 5000 });
            return;
        }
        loadData();
    }, [loadData]);

    const handleLinked = React.useCallback(({ keepOpen = false } = {}) => {
        if (!keepOpen) setLinkModalOpen(false);
        loadData();
        refreshTrees();
    }, [loadData, refreshTrees]);

    // ── clipboard ───────────────────────────────────────────────────────────

    const copyText = React.useCallback((text) => {
        if (navigator.clipboard) {
            navigator.clipboard.writeText(text);
            toaster.create(UtilityHelper.GenerateCopiedToast());
        } else {
            window.prompt("Copy to clipboard: Ctrl+C, Enter", text);
        }
    }, []);

    const copyId = React.useCallback((id) => copyText(id), [copyText]);
    const copyLink = React.useCallback((id) => copyText(WebHelper.getResourceString(id)), [copyText]);

    // ── item body ───────────────────────────────────────────────────────────

    // A backend without thumbnails (a game hosted in a browser) would send every image whole to
    // fill the 36 px previews: an eye instead, and the image only in the hover popup.
    const hasThumbnails = useHasThumbnails();

    const getItemBody = React.useCallback((item) => {
        const link = WebHelper.getResourceString(item.id);

        const openPreview = () => DockableHelper.NewFloating(state, <LookupPanel
            name={item.name}
            content={link}
            contentType={item.mimeType}
            isUrl={true}
        />);

        const openText = () => WebHelper.getMaterial(item.id, item.mimeType, (result) =>
            DockableHelper.NewFloating(state, <LookupPanel
                name={item.name}
                content={result}
                contentType={item.mimeType}
            />),
            (err) => console.error(err)
        );

        if (item.mimeType?.startsWith("image")) {
            return (
                <>
                    <Tooltip
                        openDelay={hasThumbnails ? 1000 : 300}
                        closeDelay={0}
                        lazyMount
                        unmountOnExit
                        contentProps={{
                            bg: "var(--nordvik-secondary-color)",
                            color: "var(--nordvik-text-color)",
                        }}
                        content={
                            <Flex direction="column" alignItems="center" gap="4px" p="2px">
                                <ResourceImage id={item.id} height="200px" fallbackSrc={undefined} thumbnail />
                                <Text fontSize="12px" fontWeight="medium">{item.name}</Text>
                                {creditLine(item) && <Text fontSize="11px" opacity={0.8}>{creditLine(item)}</Text>}
                            </Flex>
                        }
                    >
                        <Box flexShrink={0}>
                            {hasThumbnails ? (
                                <ResourceImage
                                    id={item.id}
                                    objectFit="contain"
                                    boxSize="36px"
                                    borderRadius="sm"
                                    cursor="pointer"
                                    onClick={openPreview}
                                    fallbackSrc={undefined}
                                    thumbnail
                                />
                            ) : (
                                <Flex boxSize="36px" alignItems="center" justifyContent="center" cursor="pointer" onClick={openPreview}
                                    aria-label={`Preview ${item.name}`} data-testid="material-preview-eye">
                                    <Icon as={FaEye} boxSize={5} color="fg.muted" />
                                </Flex>
                            )}
                        </Box>
                    </Tooltip>
                    <DLabel>{item.name}</DLabel>
                </>
            );
        }
        if (item.mimeType?.startsWith("audio")) {
            return (
                <>
                    <Icon as={FaMusic} boxSize={5} color="purple.300" cursor="pointer" onClick={openPreview} />
                    <DLabel>{item.name}</DLabel>
                </>
            );
        }
        if (item.mimeType?.startsWith("text") || item.mimeType?.startsWith("application")) {
            return (
                <>
                    <Icon as={FaCode} boxSize={5} color="green.300" cursor="pointer" onClick={openText} />
                    <DLabel>{item.name}</DLabel>
                </>
            );
        }
        return (
            <>
                <Icon as={FaFile} boxSize={5} color="gray.400" />
                <DLabel>{item.name}</DLabel>
            </>
        );
    }, [state, hasThumbnails]);

    // ── shared resource list renderer ───────────────────────────────────────

    const renderResourceList = (items, { readOnly = false, refreshRef = mineRefreshRef } = {}) => (
        // The tree scrolls itself (virtualized), so this only passes the height down.
        <Flex flex="1" minH={0} direction="column">
            <DList flex="1" minH={0}>
                <DTreeList
                    items={items}
                    canEditFolders={canEditFolders && !readOnly}
                    onDeleteItem={(item) => WebSocketManagerInstance.Send({ command: "resource_delete", data: item.id })}
                    onGenerateEditButtons={readOnly ? undefined : (item) => {
                        const isLinked = item.storage === 2;
                        return (
                            <>
                                <DListItemButton icon={FaHashtag} label="Copy ID" onClick={() => copyId(item.id)} />
                                <DListItemButton icon={FaLink} label="Copy link" onClick={() => copyLink(item.id)} />
                                <DListItemButton icon={FaPen}  label="Edit"    onClick={() => { editingAudioRef.current = item.mimeType?.startsWith("audio"); onFolderRenameOpenRef.current(resourceEditDto(item)); }} />
                                {canEditGame && isTokenResource(item) && (
                                    <DListItemButton icon={FaChessPawn} label="Edit in token editor" onClick={() => editTokenResource({ id: item.id, name: item.name })} />
                                )}
                                {canEditGame && item.storage !== 1 && (
                                    <DListItemButton
                                        icon={FaExchangeAlt}
                                        label={isLinked ? "Adopt as file on disk" : "Store as file on disk"}
                                        onClick={() => handleTransfer(item, 1)}
                                    />
                                )}
                                {canEditGame && item.storage !== 0 && (
                                    <DListItemButton
                                        icon={FaDatabase}
                                        label={isLinked ? "Adopt as database entry" : "Store in database"}
                                        onClick={() => handleTransfer(item, 0)}
                                    />
                                )}
                                <DListItemButton
                                    icon={isLinked ? FaExternalLinkAlt : FaMinusCircle}
                                    color="red"
                                    label={isLinked ? "Unlink (file on disk is kept)" : "Delete"}
                                    onClick={() => WebSocketManagerInstance.Send({ command: "resource_delete", data: item.id })}
                                />
                            </>
                        );
                    }}
                    generateItem={(item) => (
                        <DTreeListItem entityId={item.id} entityType="ResourceModel" drag>
                            {getItemBody(item) ?? <DLabel>{item.name}</DLabel>}
                            <StorageBadge storage={item.storage} />
                        </DTreeListItem>
                    )}
                    entityType="ResourceModel"
                    addonMenu={MATERIAL_ADDON_MENU}
                    refreshRef={readOnly ? undefined : refreshRef}
                    onRefresh={loadData}
                    renderAddRow={readOnly ? undefined : renderAddRow}
                />
            </DList>
        </Flex>
    );

    // ── render ──────────────────────────────────────────────────────────────

    return (
        <BasePanel onDragOver={(e) => e.preventDefault()} onDrop={handlePanelDrop}>
            <InputModal
                title="Edit Resource"
                getConfigDict={() => resourceEditFields(editingAudioRef.current)}
                openRef={onFolderRenameOpenRef}
                onCloseModal={(dto, success) => {
                    if (success) WebSocketManagerInstance.Send({ command: "resource_update", data: resourceUpdateData(dto) });
                }}
            />

            {isLocalAdmin && (
                <LinkBrowserModal
                    open={linkModalOpen}
                    parentFolder={linkFolder}
                    onClose={() => setLinkModalOpen(false)}
                    onLinked={handleLinked}
                />
            )}

            <input
                ref={fileInputRef}
                type="file"
                multiple
                aria-label="Upload files"
                style={{ display: "none" }}
                onChange={(e) => { handleFiles([...e.target.files], uploadFolderRef.current); e.target.value = ""; }}
            />

            <DContainer height="100%" display="flex" flexDirection="column">
                <CollectionSyncer
                    incrementalUpdate
                    collection={resources}
                    setCollection={setResources}
                    commandPrefix="resource"
                    paused={ignoreRefresh}
                    onAdd={() => refreshTrees()}
                />

                {canEditGame ? (
                    <Tabs.Root defaultValue="mine" display="flex" flexDirection="column" flex="1" minH={0}>
                        <Tabs.List flexShrink={0}>
                            <Tabs.Trigger value="mine">My Materials</Tabs.Trigger>
                            <Tabs.Trigger value="all">All Resources</Tabs.Trigger>
                        </Tabs.List>

                        <Tabs.Content value="mine" display="flex" flexDirection="column" flex="1" minH={0} p={0}>
                            {renderResourceList(myResources)}
                        </Tabs.Content>

                        <Tabs.Content value="all" display="flex" flexDirection="column" flex="1" minH={0} p={0}>
                            {renderResourceList(allResources, { refreshRef: allRefreshRef })}
                        </Tabs.Content>
                    </Tabs.Root>
                ) : (
                    renderResourceList(resources)
                )}
            </DContainer>
        </BasePanel>
    );
};

export default MaterialsPanel;
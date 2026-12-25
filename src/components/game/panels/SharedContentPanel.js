import * as React from 'react';
import { Badge, Box, Button, Flex, Grid, Heading, Icon, Image, Input, Link, NativeSelect, Spinner, Text } from '@chakra-ui/react';
import * as Dockable from '@hlorenzi/react-dockable';
import { FaArrowLeft } from '@react-icons/all-files/fa/FaArrowLeft';
import { FaCheck } from '@react-icons/all-files/fa/FaCheck';
import { FaDownload } from '@react-icons/all-files/fa/FaDownload';
import { FaClone } from '@react-icons/all-files/fa/FaClone';
import { FaImage } from '@react-icons/all-files/fa/FaImage';
import { BasePanel } from '../../uiComponents/base/BasePanel';
import Subscribable from '../../uiComponents/base/Subscribable';
import { toaster } from '../../ui/toaster';
import { centralPageUrl } from '../../../helpers/centralPage';
import { useResync } from '../../../helpers/resync';
import { safeExternalUrl } from '../../../helpers/safeUrl';
import {
  CONTENT_TYPES, SharedContentError, addContent, cardsText, contentPreview, contentTypeName, isPack, licenceOf, listContent, packContents,
  sharedContentAvailable,
} from '../../../helpers/sharedContent';

const SEARCH_DELAY_MS = 350;

const sizeText = (bytes) => (bytes >= 1048576 ? `${(bytes / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`);

// An item's preview; a picture icon while it loads or when it can't be had.
const Preview = ({ item, ...props }) => {
  const [src, setSrc] = React.useState(null);
  React.useEffect(() => {
    let current = true;
    setSrc(null);
    contentPreview(item.id).then((url) => { if (current) setSrc(url); }, () => {});
    return () => { current = false; };
  }, [item.id]);
  return (
    <Flex align="center" justify="center" bg="blackAlpha.400" overflow="hidden" {...props}>
      {src
        ? <Image src={src} alt="" draggable={false} maxW="100%" maxH="100%" objectFit="contain" />
        : <Icon as={FaImage} boxSize={6} opacity={0.3} />}
    </Flex>
  );
};

const ItemCard = ({ item, onOpen }) => (
  <Box
    as="button" type="button" onClick={onOpen} data-testid="content-item" aria-label={item.title}
    textAlign="left" minWidth={0} borderWidth="1px" borderRadius="md" overflow="hidden" cursor="pointer"
    _hover={{ bg: 'whiteAlpha.100' }} _focusVisible={{ outline: '2px solid', outlineColor: 'blue.400' }}
  >
    {isPack(item) ? (
      <Flex direction="column" align="center" justify="center" gap="6px" height="110px" bg="blackAlpha.400">
        <Icon as={FaClone} boxSize={6} opacity={0.5} />
        <Text fontSize="sm">{cardsText(item.entries)}</Text>
      </Flex>
    ) : <Preview item={item} height="110px" />}
    <Box padding="6px 8px">
      <Text fontSize="sm" truncate title={item.title}>{item.title}</Text>
      <Flex gap="6px" align="center" minHeight="20px">
        <Text fontSize="xs" color="fg.muted">{contentTypeName(item.type)}</Text>
        {item.materialId && <Badge size="xs" colorPalette="green">In this game</Badge>}
      </Flex>
    </Box>
  </Box>
);

const Field = ({ label, children }) => (
  <Flex gap="8px" fontSize="sm">
    <Text color="fg.muted" minWidth="64px" flexShrink={0}>{label}</Text>
    <Box minWidth={0} overflowWrap="anywhere">{children}</Box>
  </Flex>
);

// A pack's cards, each opening to its values.
const PackEntries = ({ entries }) => (
  <Box borderWidth="1px" borderRadius="md" maxHeight="260px" overflowY="auto" flexShrink={0} data-testid="pack-entries">
    {entries.map((entry, i) => (
      <Box as="details" key={i} fontSize="sm" borderTopWidth={i ? '1px' : 0}>
        <Box as="summary" padding="4px 8px" cursor="pointer" overflowWrap="anywhere">{entry.name}</Box>
        <Box padding="0 8px 6px 20px">
          {entry.properties.map((p) => (
            <Text key={p.name} fontSize="xs" overflowWrap="anywhere" whiteSpace="pre-wrap"><Text as="span" color="fg.muted">{p.name}: </Text>{p.value}</Text>
          ))}
        </Box>
      </Box>
    ))}
  </Box>
);

/** { pack, error } of a property pack; both null while it loads, and for an image. */
const usePack = (item) => {
  const [state, setState] = React.useState({ pack: null, error: null });
  const id = isPack(item) ? item.id : null;
  React.useEffect(() => {
    let current = true;
    setState({ pack: null, error: null });
    if (id) packContents(id).then((pack) => { if (current) setState({ pack, error: null }); }, (error) => { if (current) setState({ pack: null, error }); });
    return () => { current = false; };
  }, [id]);
  return state;
};

const hostOf = (link) => { try { return new URL(link.url).hostname; } catch { return ''; } };

const ItemDetails = ({ item, adding, onAdd, onBack, onTag }) => {
  const source = safeExternalUrl(item.sourceUrl);
  const licence = licenceOf(item.licence);
  const { pack, error } = usePack(item);
  const noTemplate = pack && !pack.templateName;
  return (
    <Flex direction="column" gap="10px" padding="10px" overflowY="auto" flex="1" minH={0} data-testid="content-details">
      <Button size="xs" variant="ghost" alignSelf="flex-start" onClick={onBack}><Icon as={FaArrowLeft} /> Back to the list</Button>
      <Heading size="md" overflowWrap="anywhere">{item.title}</Heading>
      <Flex gap="8px" align="center" flexWrap="wrap">
        {item.materialId ? (
          <Badge size="lg" colorPalette="green"><Icon as={FaCheck} /> In this game's Materials</Badge>
        ) : (
          <Button size="sm" colorPalette="blue" onClick={onAdd} loading={adding} loadingText="Adding…" disabled={isPack(item) && !pack?.templateName}>
            <Icon as={FaDownload} /> Add to my game
          </Button>
        )}
      </Flex>
      {noTemplate && (
        <Text fontSize="sm" color="orange.300" role="alert">
          These cards need the template "{pack.template}", which this game doesn't have. Install the addon it belongs to first.
        </Text>
      )}
      {item.link?.state === 'unreachable' && (
        <Text fontSize="sm" color="orange.300">This file is kept elsewhere and couldn't be reached lately, so adding it may not work.</Text>
      )}
      {!isPack(item) ? <Preview item={item} height="260px" flexShrink={0} borderRadius="md" />
        : pack ? <PackEntries entries={pack.entries} />
          : error ? <Text fontSize="sm" role="alert">{error.message}</Text>
            : <Spinner size="sm" aria-label="Loading" />}
      {item.description && <Text fontSize="sm" whiteSpace="pre-wrap" overflowWrap="anywhere">{item.description}</Text>}
      <Flex direction="column" gap="4px">
        {item.author && <Field label="Author">{item.author}</Field>}
        <Field label="Licence">
          {licence.url ? <Link href={licence.url} target="_blank" rel="noopener noreferrer" variant="underline">{licence.name}</Link> : licence.name}
        </Field>
        {source && <Field label="Source"><Link href={source} target="_blank" rel="noopener noreferrer" variant="underline">{source}</Link></Field>}
        {isPack(item) && <Field label="Template">{pack?.templateName ?? item.template}</Field>}
        <Field label="Size">{isPack(item) ? cardsText(item.entries) : `${item.width} × ${item.height} px, ${sizeText(item.size)}`}</Field>
        {item.link && <Field label="Kept on">{hostOf(item.link)}</Field>}
        {item.owner?.name && <Field label="Shared by">{item.owner.name}</Field>}
        {item.tags?.length > 0 && (
          <Field label="Tags">
            <Flex gap="4px" flexWrap="wrap">
              {item.tags.map((tag) => <Button key={tag} size="2xs" variant="outline" onClick={() => onTag(tag)}>{tag}</Button>)}
            </Flex>
          </Field>
        )}
      </Flex>
    </Flex>
  );
};

// Images and property packs people shared on Central, for whoever runs the game to add to it as
// materials and cards.
export const SharedContentPanel = () => {
  const ctx = Dockable.useContentContext();
  ctx.setTitle('Shared content');

  const available = sharedContentAvailable();
  const [text, setText] = React.useState('');
  const [filter, setFilter] = React.useState({ search: '', type: '', tag: '' });
  const [result, setResult] = React.useState({ items: [], total: 0, page: 0 });
  const [loading, setLoading] = React.useState(available);
  const [error, setError] = React.useState(null);
  const [openId, setOpenId] = React.useState(null);
  const [adding, setAdding] = React.useState(() => new Set());
  // Only the latest request's answer counts: typing on asks again before the last one is back.
  const asked = React.useRef(0);

  const load = React.useCallback(async (page) => {
    if (!available) return;
    const request = ++asked.current;
    setLoading(true);
    setError(null);
    try {
      const answer = await listContent({ ...filter, page });
      if (request !== asked.current) return;
      setResult((previous) => {
        // Something shared meanwhile pushes items onto the next page: not twice.
        const before = page > 1 ? previous.items : [];
        const known = new Set(before.map((item) => item.id));
        return { items: [...before, ...answer.data.filter((item) => !known.has(item.id))], total: answer.total, page, more: page * answer.pageSize < answer.total };
      });
    } catch (e) {
      if (request !== asked.current) return;
      setError(e);
      if (page === 1) setResult({ items: [], total: 0, page: 0 });
    } finally {
      if (request === asked.current) setLoading(false);
    }
  }, [available, filter]);

  React.useEffect(() => { load(1); }, [load]);
  React.useEffect(() => () => { asked.current += 1; }, []);
  // Materials added or removed while the connection was down.
  useResync(() => load(1));

  React.useEffect(() => {
    const timer = setTimeout(() => setFilter((f) => (f.search === text.trim() ? f : { ...f, search: text.trim() })), SEARCH_DELAY_MS);
    return () => clearTimeout(timer);
  }, [text]);

  const setMaterial = (matches, materialId) => setResult((r) => ({ ...r, items: r.items.map((item) => (matches(item) ? { ...item, materialId } : item)) }));

  // Another GM (or this one, in Materials) added or deleted one.
  const onResource = (message) => {
    if (message.result && message.result !== 'Ok') return;
    const { command, data } = message;
    if (command === 'resource_add' && data?.centralContentId) setMaterial((item) => item.id === data.centralContentId, data.id);
    if (command === 'resource_delete' && data) setMaterial((item) => item.materialId === data, null);
  };

  const add = async (item) => {
    setAdding((ids) => new Set(ids).add(item.id));
    try {
      const { id, alreadyAdded, cards, folder } = await addContent(item.id);
      if (isPack(item)) {
        toaster.create({ title: `${cardsText(cards)} added`, description: `They are in the Cards window, in the folder "${folder}".`, type: 'success', duration: 5000 });
        return;
      }
      setMaterial((x) => x.id === item.id, id);
      toaster.create({
        title: alreadyAdded ? `"${item.title}" is in this game already` : `"${item.title}" added to Materials`,
        description: alreadyAdded ? undefined : 'Drag it from the Materials window onto the battle map.',
        type: 'success', duration: 5000,
      });
    } catch (e) {
      toaster.create({ title: `"${item.title}" wasn't added`, description: e.message, type: 'error', duration: 8000 });
    } finally {
      setAdding((ids) => { const next = new Set(ids); next.delete(item.id); return next; });
    }
  };

  const open = result.items.find((item) => item.id === openId);
  const page = centralPageUrl('/content');
  const filtered = filter.search || filter.type || filter.tag;

  if (!available) {
    return (
      <BasePanel>
        <Text padding="20px" fontSize="sm" color="fg.muted">Shared content is available only in the GM's app, on the GM server itself.</Text>
      </BasePanel>
    );
  }

  return (
    <BasePanel>
      <Subscribable commandPrefix="resource" onMessage={onResource} />
      {open ? (
        <ItemDetails
          item={open} adding={adding.has(open.id)} onAdd={() => add(open)} onBack={() => setOpenId(null)}
          onTag={(tag) => { setOpenId(null); setFilter((f) => ({ ...f, tag })); }}
        />
      ) : (
        <Flex direction="column" flex="1" minH={0}>
          {/* The right padding leaves room for the panel's help icon. */}
          <Flex padding="8px 28px 8px 8px" gap="6px" flexShrink={0} flexWrap="wrap" align="center">
            <Input size="sm" flex="1 1 160px" placeholder="Search titles, authors and tags…" aria-label="Search shared content" maxLength={100}
              value={text} onChange={(e) => setText(e.target.value)} />
            <NativeSelect.Root size="sm" width="auto" flex="0 1 130px">
              <NativeSelect.Field aria-label="Type" value={filter.type} onChange={(e) => { const type = e.target.value; setFilter((f) => ({ ...f, type })); }}>
                <option value="">All types</option>
                {CONTENT_TYPES.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}
              </NativeSelect.Field>
              <NativeSelect.Indicator />
            </NativeSelect.Root>
            {filter.tag && (
              <Button size="xs" variant="subtle" onClick={() => setFilter((f) => ({ ...f, tag: '' }))} aria-label={`Stop filtering by ${filter.tag}`}>
                {filter.tag} ✕
              </Button>
            )}
          </Flex>

          <Box flex="1" minH={0} overflowY="auto" padding="0 8px 8px" aria-busy={loading}>
            <Grid templateColumns="repeat(auto-fill, minmax(130px, 1fr))" gap="8px" opacity={loading && result.page ? 0.6 : 1}>
              {result.items.map((item) => <ItemCard key={item.id} item={item} onOpen={() => setOpenId(item.id)} />)}
            </Grid>
            {error && (
              <Flex direction="column" align="center" gap="10px" padding="20px" role="alert">
                <Text fontSize="sm" textAlign="center">{error instanceof SharedContentError ? error.message : 'Something went wrong. Please try again.'}</Text>
                {/* A Central without the feature won't have it a moment later. */}
                {error.code !== 'unsupported' && <Button size="sm" variant="outline" onClick={() => load(result.page + 1)}>Try again</Button>}
              </Flex>
            )}
            {loading && <Flex justify="center" padding="16px"><Spinner size="sm" aria-label="Loading" /></Flex>}
            {!loading && !error && result.items.length === 0 && (
              <Text padding="20px" textAlign="center" fontSize="sm" color="fg.muted">{filtered ? 'Nothing matches.' : 'Nothing has been shared yet.'}</Text>
            )}
            {!loading && !error && result.more && (
              <Flex justify="center" padding="12px"><Button size="sm" variant="outline" onClick={() => load(result.page + 1)}>Show more</Button></Flex>
            )}
          </Box>

          {page && (
            <Text flexShrink={0} padding="6px 8px" fontSize="xs" color="fg.muted" borderTopWidth="1px">
              <Link href={page} target="_blank" rel="noopener noreferrer" variant="underline">Share your own, or report something</Link>
            </Text>
          )}
        </Flex>
      )}
    </BasePanel>
  );
};

export default SharedContentPanel;

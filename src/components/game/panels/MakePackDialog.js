import * as React from 'react';
import { Button, Link, Spinner, Text, VStack } from '@chakra-ui/react';
import {
  DialogBody, DialogCloseTrigger, DialogContent, DialogFooter, DialogHeader, DialogRoot, DialogTitle,
} from '../../ui/dialog';
import { centralPageUrl } from '../../../helpers/centralPage';
import { saveTextFile } from '../../../helpers/entityTransfer';
import { cardsText, makePack } from '../../../helpers/sharedContent';

/**
 * Makes a property pack (names and property values, for sharing on Central) of cards.
 * `source`: { name, cardIds }, or null while closed.
 */
export const MakePackDialog = ({ source, onClose }) => {
  const [state, setState] = React.useState({ made: null, error: null });

  React.useEffect(() => {
    let current = true;
    setState({ made: null, error: null });
    if (source) makePack(source.cardIds).then((made) => { if (current) setState({ made, error: null }); }, (error) => { if (current) setState({ made: null, error }); });
    return () => { current = false; };
  }, [source]);

  const { made, error } = state;
  const page = centralPageUrl('/content#upload');
  const download = () => {
    saveTextFile(`${(source.name || 'cards').replace(/[\\/:*?"<>|]+/g, '_')}.pack.json`, made.json);
    onClose();
  };

  return (
    <DialogRoot open={Boolean(source)} onOpenChange={(e) => { if (!e.open) onClose(); }}>
      <DialogContent maxW="sm">
        <DialogHeader><DialogTitle>Property pack of "{source?.name}"</DialogTitle></DialogHeader>
        <DialogBody>
          <VStack align="stretch" gap={2} fontSize="sm">
            {error && <Text color="red.400" role="alert">{error.message}</Text>}
            {!made && !error && <Spinner size="sm" aria-label="Loading" />}
            {made && (
              <>
                <Text>{cardsText(made.cards)} made from the template "{made.template}". Other games with that template can add them as new cards.</Text>
                <Text>Everything written on {made.cards === 1 ? 'the card' : 'the cards'} goes into the file, notes and secrets too. Look through it before you share it.</Text>
                {made.leftOut.length > 0 && <Text color="fg.muted">Left out, because it only means something in this game: {made.leftOut.join(', ')}.</Text>}
                {page && <Text color="fg.muted">Save the file, then upload it on the <Link href={page} target="_blank" rel="noopener noreferrer" variant="underline">shared content page</Link>.</Text>}
              </>
            )}
          </VStack>
        </DialogBody>
        <DialogFooter gap={2}>
          <Button size="sm" variant="outline" onClick={onClose}>{error ? 'Close' : 'Cancel'}</Button>
          {!error && <Button size="sm" colorPalette="blue" disabled={!made} onClick={download}>Save the file</Button>}
        </DialogFooter>
        <DialogCloseTrigger />
      </DialogContent>
    </DialogRoot>
  );
};

export default MakePackDialog;

import React, { useState, useEffect } from 'react';
import { Image } from '@chakra-ui/react';
import { ActiveWebHelper } from '../../helpers/transport';

/**
 * Renders a resource image by fetching it via WebRTC (ActiveWebHelper.getResourceBlobAsync)
 * and mounting it as a blob URL. Falls back to nothing if the fetch fails.
 * Use this instead of <Image src={WebHelper.getResourceString(id)}> anywhere players
 * need to see resource images (players have no HTTP session cookie for the GM backend).
 */
// `thumbnail`: fetch the small server-generated/cached resize instead of the
// original file. Use this for any preview/icon-sized rendering (tree rows,
// pickers) — pulling the full original just to shrink it with CSS is what lets
// a folder of 4K images spike memory and WebRTC bandwidth.
const ResourceImage = ({ id, resourceKey, fallbackSrc, thumbnail = false, ...props }) => {
  const [blobSrc, setBlobSrc] = useState(null);

  useEffect(() => {
    if (!id && !resourceKey) return;

    let mounted = true;
    let objectUrl = null;

    ActiveWebHelper.getResourceBlobAsync(id, resourceKey, thumbnail)
      .then((blob) => {
        if (!mounted || !(blob instanceof Blob)) return;
        objectUrl = URL.createObjectURL(blob);
        setBlobSrc(objectUrl);
      })
      .catch((e) => {
        if (mounted) console.warn('[ResourceImage] fetch error for id=' + id, e);
      });

    return () => {
      mounted = false;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [id, resourceKey, thumbnail]);

  const src = blobSrc || fallbackSrc;
  if (!src) return null;
  // Not draggable: the browser would drag the picture itself (a blob URL, or the image as a
  // file), and the battle map takes a dropped file or link as something to add, so a
  // Materials thumbnail dragged onto the map uploaded the picture again. Things are dragged
  // by their own handles (a tree row's grip). A caller may still pass draggable.
  return <Image src={src} draggable={false} {...props} />;
};

export default ResourceImage;

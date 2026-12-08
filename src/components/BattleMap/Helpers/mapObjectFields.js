// The map's own fields, added to fabric's saved copy of every element (toObject, which
// JSON.stringify and the DTOs use): ids, token data, the picture's resource, GM only...
// Installed once, by the first map loaded.
//
// Each fabric type asks its parent's toObject for its own extra fields (a text its font,
// bold, alignment and styles; a picture its crop): they're passed on. They weren't, so a
// text lost its font when saved (only fontSize and text survived, being listed here).

const mapFields = (object) => ({
  id: object.id,
  name: object.name === undefined ? object.type : object.name,
  text: object.text,
  radius: object.radius,
  tokenUiElements: object.tokenUiElements,
  tokenData: object.tokenData,
  isTokenUI: object.isTokenUI,
  // Not in fabric's own default whitelist — without these, isToken/cardId
  // survive only in-memory for the client that created the token. After a
  // send-to-server round trip or a page reload, the reconstructed object
  // loses them, so anything checking the live object (rather than going
  // through the separate Properties system, e.g. TokenManager.IsToken)
  // silently stops recognising it as a token.
  isToken: object.isToken,
  cardId: object.cardId,
  parentId: object.parentId,
  originalLeft: object.originalLeft,
  originalTop: object.originalTop,
  fontSize: object.fontSize,
  previewId: object.previewId,
  playerId: object.playerId,
  resourceId: object.resourceId,
  resourceKey: object.resourceKey,
  // Drawn for the GMs only (the server gives players no Read on it); faded on their map.
  gmOnly: object.gmOnly,
});

export function installMapObjectFields(fabric) {
  const proto = fabric.Object.prototype;
  if (proto.toObject.__mapFields) return;
  const toObject = proto.toObject;
  proto.toObject = function (propertiesToInclude) {
    return fabric.util.object.extend(toObject.call(this, propertiesToInclude), mapFields(this));
  };
  proto.toObject.__mapFields = true;
}

export default installMapObjectFields;

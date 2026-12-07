// The react-icons packs token files and icon pickers may use ("iconPack": "gi"...).
//
// They aren't bundled: together they're ~35 MB of JS, which made the build parse and minify
// them all (the build needed over 2 GB of memory for it). The build copies each pack's icon
// data as a plain file instead (vite/reactIconPacks.js: icon-packs/<react-icons version>/<pack>.json),
// fetched when an icon from it is first shown and drawn with react-icons' own GenIcon.
// Shared by that plugin (which files to write) and the app (ReactIconPackLoaders.js).
export const ICON_PACKS = [
  "ai", "bi", "bs", "cg", "ci", "di", "fa", "fa6", "fc", "fi", "gi", "go", "gr", "hi", "hi2", "im",
  "io", "io5", "lia", "lu", "md", "pi", "ri", "rx", "si", "sl", "tb", "tfi", "ti", "vsc", "wi",
];

/** Where the build puts the packs (with the react-icons version, so an upgrade isn't served from cache). */
export const iconPacksDir = (version) => `icon-packs/${version}`;

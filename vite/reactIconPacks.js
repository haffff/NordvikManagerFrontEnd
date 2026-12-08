import fs from 'node:fs'
import path from 'node:path'
import { createRequire } from 'node:module'
import { ICON_PACKS, iconPacksDir } from '../src/helpers/iconPacks.js'

// The react-icons packs as plain data files, not bundled code (see src/helpers/iconPacks.js):
// every icon in a pack's generated module is
//   export function GiSkull (props) {
//     return GenIcon({...the svg as JSON...})(props);
//   };
// and its JSON is copied into <outDir>/icon-packs/<react-icons version>/<pack>.json as
// { "GiSkull": {...}, ... }. The dev server answers the same paths, and tests read them too.

const require = createRequire(import.meta.url)
const reactIconsRoot = path.dirname(require.resolve('react-icons/package.json'))

export const reactIconsVersion = JSON.parse(fs.readFileSync(path.join(reactIconsRoot, 'package.json'), 'utf8')).version

const ICON = /^export function (\w+) \(props\) \{\n {2}return GenIcon\((.*)\)\(props\);\n\};$/gm

/** A pack's icons from its generated module's text: { name: svg tree }. */
export function extractIcons(source) {
  const icons = {}
  for (const [, name, tree] of source.replace(/\r\n/g, '\n').matchAll(ICON)) icons[name] = JSON.parse(tree)
  return icons
}

const cache = new Map()

/** A pack's data file, as text. Throws for a pack that isn't one of ICON_PACKS. */
export function packJson(pack) {
  if (!ICON_PACKS.includes(pack)) throw new Error(`Unknown react-icons pack "${pack}"`)
  if (!cache.has(pack)) {
    const source = fs.readFileSync(path.join(reactIconsRoot, pack, 'index.esm.js'), 'utf8')
    const icons = extractIcons(source)
    // Each export is an icon: a pack whose file changed shape would lose icons quietly.
    const exported = (source.match(/^export function /gm) || []).length
    if (Object.keys(icons).length !== exported)
      throw new Error(`react-icons/${pack}: read ${Object.keys(icons).length} of its ${exported} icons; its file format changed`)
    cache.set(pack, JSON.stringify(icons))
  }
  return cache.get(pack)
}

export const iconPacksPath = iconPacksDir(reactIconsVersion)

export function reactIconPacks() {
  return {
    name: 'nordvik-react-icon-packs',
    // Written as they are: no parsing, no minifying.
    generateBundle() {
      for (const pack of ICON_PACKS)
        this.emitFile({ type: 'asset', fileName: `${iconPacksPath}/${pack}.json`, source: packJson(pack) })
    },
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const match = /\/icon-packs\/[^/]+\/(\w+)\.json$/.exec((req.url || '').split('?')[0])
        if (!match || !ICON_PACKS.includes(match[1])) return next()
        res.setHeader('Content-Type', 'application/json')
        res.end(packJson(match[1]))
      })
    },
  }
}

# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Commands

```bash
pnpm install
pnpm start                        # Dev server (Vite)
pnpm start_player                 # Dev server with player role (REACT_APP_MODE=player, port 3001)
pnpm start_gm                     # Dev server with GM role (REACT_APP_MODE=gm, port 3002)
pnpm build                        # Production build (Vite)
pnpm run buildci_gm               # Production build with GM env
pnpm run buildci_player           # Production build with player env
pnpm start_host / buildci_host    # Host build (REACT_APP_MODE=host, port 3005); needs NORDVIK_WASM_BUNDLE, see below
pnpm preview                      # Preview production build (vite preview)
pnpm test                         # Run tests (Vitest)
pnpm test -- <test-path-or-pattern>  # Run a specific test file or pattern
```

The react-icons packs (icons token files and pickers name by `iconPack`/`iconName`) aren't bundled: `vite/reactIconPacks.js` copies each pack's icon data to `icon-packs/<react-icons version>/<pack>.json` (the dev server answers the same paths, tests read them through `setupTests`' fetch), and `helpers/ReactIconPackLoaders.js` fetches one when an icon from it is first shown and draws it with react-icons' `GenIcon`. Bundled, the ~35 MB of packs made the build need over 2 GB of memory. Import single icons from `@react-icons/all-files` (or `uiComponents/icons/extraIcons.js`), never a whole `react-icons/<pack>`, or the pack is bundled again.

## Architecture

NordvikManager is a collaborative online tabletop RPG platform. The frontend is a React SPA built around a **dockable panel layout** — there is no React Router. Navigation is purely state-driven:

```
App.js
 ├── LoginPanel          (not logged in)
 ├── RegisterForm        (?code= invite param)
 └── MainApp
      ├── GameList       (no game selected)
      └── Game           (game selected → dockable panel layout)
```

New panels are opened with `Dockable.spawnFloating(...)` from `@hlorenzi/react-dockable` (haffff's fork).

### Communication Channels

All communication flows through these mechanisms:

1. **`ActiveWebHelper` / `ActiveTransportManager`** (`src/helpers/transport.js`) — **the canonical imports for in-game communication**. Both are thin re-exports that point to the WebRTC implementations. Always import from `transport.js` in components, never import `WebRTCWebHelper` or `WebRTCManager` directly.

2. **`WebRTCWebHelper`** (`src/helpers/WebRTCWebHelper.js`) — REST-over-WebRTC. Mirrors `WebHelper`'s public API (`get`, `post`, `getAsync`, `postAsync`, `deleteAsync`, `getMaterialAsync`, etc.) but tunnels all requests through the WebRTC data channel as `api-request` messages. The GM backend proxies them to the actual HTTP API and sends back `api-response` messages. Requests are queued until the data channel opens.

3. **`WebRTCManager`** (`src/components/game/WebRTCManager.js`) — WebRTC transport. Mirrors the old `WebSocketManager` API (`Subscribe`/`Unsubscribe`/`Send`, `WebSocketReady` flag). Manages the full connection lifecycle: Socket.IO signaling → `RTCPeerConnection` + data channel → offer/answer/ICE → channel open. Injects itself into `WebRTCWebHelper` via `setTransport()`. Large messages are chunked at 15 KB to stay under browser data channel limits.

4. **`CentralWebHelper`** (`src/helpers/CentralWebHelper.js`) — plain fetch-based HTTP client for the **central server** (auth, signaling coordination). Used for login, token refresh, and session management — not for game data. Base URL: `REACT_APP_CENTRAL_URL + "/api"`.

5. **`WebHelper`** (`src/helpers/WebHelper.js`) — original fetch-based REST client. Still used for static resource URL construction (`getResourceString`) and direct HTTP access where WebRTC is not applicable (e.g. material image URLs in `<img src>`). Base URL: `REACT_APP_PROTOCOL + REACT_APP_BASE_URL + "/api"`.

6. **`ClientMediator`** (`src/ClientMediator.js`) — singleton pub/sub command dispatcher for client-side module-to-module communication. Components register a panel name and handle commands via `sendCommand(panel, command, data)`. Use the `useClientMediator` hook (`src/components/uiComponents/hooks/useClientMediator.js`) to register/unregister on mount/unmount.

### WebRTC Connection Flow

```
WebRTCManager.Start(sessionId)
  → SignalingClient (Socket.IO) connects to REACT_APP_CENTRAL_URL
  → authenticate({ token, sessionId, role })
  → SESSION_INFO → gmPeerId known
  → RTCPeerConnection + createDataChannel('game')
  → createOffer → sendOffer via signaling
  → WEBRTC_ANSWER → setRemoteDescription
  → ICE exchange → data channel opens
  → WebSocketReady = true
  → flushes Send() queue + WebRTCWebHelper request queue
```

ICE servers (STUN, TURN with credentials): the GM app asks its own GM server first (`GET api/User/ice-servers`, `iceServersViaBackend`), because Central refuses requests from pages that aren't on its own addresses (`CORS_ORIGIN`), as a GM server's page (localhost, a LAN address, its own domain) never is; then Central's `/api/ice-servers` (players and the host build are served from Central); then STUN.

A browser that offers no ICE candidate at all has WebRTC blocked (a VPN or privacy extension's "leak protection"): `WebRTCManager` reports an `isWebRTCBlocked` error right away and `WebRTCBlockedNotice` tells the user what to turn off, while reconnecting goes on. A TURN server over TCP/TLS still gets such browsers through.

Staying connected (`WebRTCManager`):
- A lost connection (data channel closed, peer connection `failed` for 5 s, or an unanswered heartbeat, `GET /heartbeat` api-request every 5 s) is torn down and re-established by itself with backoff; only after the last attempt does the error (with Retry) show. Requests made meanwhile queue.
- The GM backend's signaling socket leaving (PEER_LEFT) doesn't close an open channel — the channel runs peer to peer; the GM's new peer id is picked up on PEER_JOINED.
- The access token is refreshed when it's missing *or* about to expire, on every (re)authentication.
- The open after a drop broadcasts `__channel_ready__` with `reconnected: true`. Pushes in the gap are lost, so views that load server data re-run their load then via `helpers/resync.js` (`useResync(load)`, `onResync(load)` outside React, or `useResyncKey()` in an effect's deps when the load lives with its subscriptions). **A new view that loads server data and follows pushes should register its load there.** Editors and forms (card definition, action editor, settings panels) deliberately don't, so unsaved edits are never overwritten. `useReconnectNotice` only shows a short "Reconnected" toast.

### Protocol version (player builds per backend protocol)

`src/protocol.json` holds the player↔backend protocol number (`PROTOCOL_VERSION` via `src/helpers/protocol.js`). The GM backend's number arrives as `gmProtocol` in `SESSION_INFO`; if it differs, `WebRTCManager._switchToProtocolClient` reloads into the frozen build at `/client/p<N>/?game=<centralSessionId>` before any peer connection (or reports `isVersionMismatch` if that build isn't deployed). Player builds use a relative Vite `base` so one build works at `/client/` and `/client/p<N>/`.

- Bump `protocol.json` only for changes an older backend can't handle, together with the backend's `ProtocolVersion.Current` (CI checks they match).
- Frozen older builds share the origin with the latest one, so they share **localStorage and IndexedDB** (e.g. `ResourceCache`, saved layouts). Stored formats must stay readable by older clients — when a format changes incompatibly, use a new key / DB name instead of rewriting the old one.

### Host build (`REACT_APP_MODE=host`, served at Central's `/client/host/`)

The GM app with its GM backend running in the same tab: the browser host (`NordvikManager-Backend`'s `NordvikManager.Wasm.Host` AppBundle: .NET in a worker, games on OPFS). `NORDVIK_WASM_BUNDLE` names that AppBundle folder; Vite serves it at `./wasm/` in dev and copies it into the build's `wasm/` (a worker must be the page's own origin). `App.js` → `src/host/HostApp.js`, which starts it through the bundle's `host.js` and then renders the ordinary `GMApp`:

- **Backend calls.** `WebHelper.ApiAddress` is `/__nordvik-host__/api`; `hostFetch` (installed as `window.fetch`) answers those requests from the host (`host.Call`, with `user/login`/`logout` going to `host.Login`/`Logout`, `meta` to Central itself, and `Materials/Resource` turned back into bytes). Nothing else changes: in game the GM app connects to the host over WebRTC through Central, as it does to a GM server. `<img src>` can't reach the host: use `useResourceUrl` (blob URL in the host build) for a backend resource URL shown as an image outside the game.
- **What's hidden.** `GET api/Host/Info` (`src/host/hostInfo.js`: `useHostInfo`, `isAvailable(info, "api/Backup")`) lists what the backend doesn't have. Gate server-only UI on it, not on the mode (a GM server lists nothing).
- **Host button and notices.** `HostButton` ("Host", rectangular) sits at the right end of the game's toolbar (`MainToolbar`) and the lobby's (`GameList`); on screens with neither (login) `HostApp` shows a floating one. Shared state is `hostUi.js` (`useHostUi`, `setHostUi`). The button has an orange "!" while the browser hasn't granted persistent storage, and a red count of errors logged since the Logs tab was last open. `StorageBanner` has "Install as app" (Chrome's `beforeinstallprompt`, kept by `installPrompt.js`), "Ask again" (`navigator.storage.persist()`) and Dismiss (for the session). A refused `persist()` is asked again on the GM's first click (`askOnFirstClick`), because Firefox prompts only during a click. The host build's `manifest.json` is renamed in the build ("NordvikManager game host", standalone).
- **Startup dialog.** `HostIntroDialog` opens once the host info is in (after login), on every page load until "Don't remind me again" (localStorage). It shows a warning, six limitation cards (`CARD_IDS`, icons by limitation id), then the remaining limitations and the server-only list, with three buttons: the local server's download (`<central>/#download`), Continue, and Don't remind me again. The drawer reopens it.
- **Drawer.** `HostDrawer` (opened by the button) has two tabs. Host shows games running, version, storage used and allowed (`navigator.storage.estimate()`), and the persistence warning. Logs (`HostLogs`) shows `host.js`'s log, which lives in the page and so outlives the worker; the "host stopped" screen shows it too.
- **No thumbnails.** A backend that lists the `no-thumbnails` limitation (`useHasThumbnails`, asked over the game connection, so players see it too) gets an eye icon in the Materials panel instead of a full-size image per row; the image loads only in the hover popup.
- **The tab is the server.** The host drawer (`HostDrawer`, top right) shows the host info and how many games run; leaving the page while one runs asks first; `WebRTCManager` never switches to another build in host mode (the two are built together).
- `isPlayerMode()` is false: it's the GM's app, with the GM's token refresh through the backend (the host holds the Central login).

### Shared content (Central's content browser)

`SharedContentPanel` (opened from the Addons menu, the Materials panel's top row and the phone's "+") lists images and property packs shared on Central and adds one to the game's materials or cards, through the GM server's `api/Content` (`helpers/sharedContent.js`). These calls use `WebHelper` on purpose, not `ActiveWebHelper`: the server asks Central with the login in the caller's cookies, which the data channel doesn't carry. So the player client and the demo don't offer it (`sharedContentAvailable()`), co-GMs included. A material's `author`, `licence`, `sourceUrl` and `centralContentId` are its credits (`creditLine`, shown in the Materials preview). Making a pack (`MakePackDialog`, from a folder's or card's right-click menu in the Cards panel) needs no Central login, so it does use `ActiveWebHelper`; the file is then uploaded on Central's `/content` page. A pack's cards arrive as one `card_add` each, so `DTreeList` loads its tree one request at a time.

### State Management

No Redux. State lives in local component state (`useState`), singleton managers (`ClientMediator`, `WebRTCManager`), refs (`useRef` heavily used in `Game.js`), and `DragOptimizationContext` (drag performance only).

### Addons / CardAPI

`src/CardAPI.js` provides a sandboxed API for card addons. It enforces an allowlist of permitted commands. Do not add new commands to card addons without updating the allowlist.

## Key Conventions

### File & Component Naming
- **PascalCase** for component files and feature folders: `LoginPanel.js`, `BattleMap/`
- **camelCase** for utilities and hooks: `WebHelper.js`, `useClientMediator.js`
- Both named and default exports are common in the same file — match the existing pattern in the file you're editing

### In-Game API Calls
Always import `ActiveWebHelper` from `src/helpers/transport.js` for in-game REST calls — never use `WebHelper` directly for game data. `ActiveWebHelper` has the same API surface as `WebHelper`.

### WebRTC Subscriptions (replaces WebSocket)
Always pair `Subscribe` with `Unsubscribe` via `ActiveTransportManager` in a `useEffect` cleanup — same pattern as the old `WebSocketManager`. See `useGameEventHandlers.js` for the canonical pattern.

### CSS
- Plain CSS files in `src/stylesheets/` for global/shared styles
- Chakra UI (`@chakra-ui/react`) for component-level styling — version **3.5.1**, dark mode default (`initialColorMode: "dark"`). The Chakra `<Provider>` wraps the whole app with `cssVarsRoot="#NordvikManagerMain"`.
- BEM-like class naming prefixed with `.nm_` (e.g., `.nm_basePanel`, `.nm_adminIconButton`)
- `styled-components` is installed but **not used** — do not introduce it

### Environment Variables
Defined in `.env` (committed with dev defaults):
```
REACT_APP_BASE_URL = "localhost:8214"
REACT_APP_PROTOCOL = "https://"
REACT_APP_CENTRAL_URL = ""        # central signaling/auth server
REACT_APP_STUN_SERVER = ""        # fallback if Central /api/ice-servers fails; defaults to stun:stun.l.google.com:19302
REACT_APP_FORCE_TURN = ""         # "true" = relay-only ICE (TURN testing)
REACT_APP_TOKEN_EDITOR_URL = ""  # token editor opened by "Edit in token editor"; empty = <Central>/client/tokens/
```
All custom env vars must be prefixed `REACT_APP_`.

### Permissions (UI follows what the server allows)
`usePermissions()` (`src/contexts/PermissionsContext.js`) gives three flags. Gate UI on the one that matches what the server checks:
- `canEditGame` — Edit permission on the game (always true for the owner). Use it for anything that changes the game: settings, addons, maps, playlists, layouts, player management. Menu items take `requiresEdit`.
- `isOwner` — the game's GM. Only for owner things: the game's own permissions, the single playback driver, GM whisper/roll routing.
- `isLocalAdmin` — the user runs this server. Only for the host's disk (linking files and folders).
The app build (`isPlayerMode()`) never grants anything. Co-GMs are GMs: the server gives them the owner's rights on the game's content, and `hasEntityPermission` returns everything for them. Non-React code asks `ClientMediator` for `Game.GetIsGM` / `Game.GetCanEditGame` (both: owner or co-GM); the owner alone is `Game.GetOwner`.

## Key Files

| File | Purpose |
|------|---------|
| `src/App.js` | Entry: auth check, top-level state routing |
| `src/ClientMediator.js` | Singleton command dispatcher |
| `src/helpers/transport.js` | **Canonical import** — exports `ActiveWebHelper` and `ActiveTransportManager` |
| `src/helpers/WebRTCWebHelper.js` | REST-over-WebRTC (mirrors WebHelper API) |
| `src/helpers/WebHelper.js` | HTTP REST client (resource URLs, non-game calls) |
| `src/helpers/CentralWebHelper.js` | Central server HTTP client (auth, token refresh) |
| `src/helpers/SignalingClient.js` | Socket.IO signaling wrapper |
| `src/helpers/TokenStore.js` | JWT access/refresh token storage |
| `src/components/game/WebRTCManager.js` | WebRTC transport (mirrors old WebSocketManager API) |
| `src/components/game/Game.js` | Main game view, initializes all managers |
| `src/components/game/hooks/` | Game lifecycle hooks |
| `src/components/uiComponents/hooks/` | Shared UI hooks |
| `src/CardAPI.js` | Sandboxed addon API |
| `src/stylesheets/` | Global CSS |

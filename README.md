# Overview

This is frontend part of NordvikManager application. if you are looking for release check [Nordvik Manager Repository](https://github.com/haffff/NordvikManager).

Nordvik Manager frontend is SPA application written in React. Whole idea of application is wrapped around modified [ReactDockable made by Hlorenzi](https://github.com/hlorenzi/react-dockable). Forked version by me you can find [here](https://github.com/haffff/react-dockable-expanded).

## Setting up enviroment for development

In the project directory, you can run standard Vite commands via pnpm. You need a few env variables — see `.env.example` (a working dev default is already committed as `.env`).

### Env variables

All custom env vars must be prefixed `REACT_APP_` (a holdover from the app's Create React App days — Vite is configured to still honor this prefix).

- `REACT_APP_BASE_URL` — host of the backend you want to use, without protocol (mind the CORS!). Leave empty if running from a backend-served build.
- `REACT_APP_PROTOCOL` — `"http://"` or `"https://"`. Leave empty for a backend-served build.
- `REACT_APP_CENTRAL_URL` — URL of the [Central server](https://github.com/haffff/NordvikManager-Central) used for login and WebRTC signaling. Point at a local instance for dev, or `nordvikmanager.xyz` for production auth.
- `REACT_APP_MODE` — `"gm"` or `"player"`. Usually left unset in favor of the `start_gm`/`start_player` scripts below.
- `REACT_APP_STUN_SERVER` — optional; fallback STUN server used when the Central server's ICE config (`/api/ice-servers`, incl. TURN) can't be fetched. Defaults to `stun:stun.l.google.com:19302`.
- `REACT_APP_FORCE_TURN` — optional; `"true"` makes the player connect through the TURN relay only (`iceTransportPolicy: 'relay'`), for testing a TURN setup.

### Start of development server

`pnpm install` then one of:

- `pnpm start` — dev server, mode taken from `REACT_APP_MODE` if set
- `pnpm start_gm` — dev server pinned to GM mode, port 3002
- `pnpm start_player` — dev server pinned to Player mode, port 3001
- `pnpm build` — production build (`pnpm run buildci_gm` / `buildci_player` for role-specific CI builds)
- `pnpm test` — Vitest

To run this alongside Central and the Backend in one command instead of juggling three terminals, use `pnpm run dev` from the [main repo](https://github.com/haffff/NordvikManager#development-setup) — it starts Central, both frontend roles, and the Backend together.

## Architecture

Frontend is a single React SPA that serves **both** the GM and the Player role (`REACT_APP_MODE`), built around React Dockable. One tab in dockable contains a "Panel" — there are several panel types like "Players Panel", "Materials Panel" or "BattleMap". Panels have 3 options to communicate with other places in the application: commands via [ClientMediator](src/ClientMediator.js), REST calls via [ActiveWebHelper](src/helpers/transport.js), and real-time game events via [ActiveTransportManager](src/helpers/transport.js) (wrapped with [Subscribable](src/components/uiComponents/base/Subscribable.js) or [CollectionSyncer](src/components/uiComponents/base/CollectionSyncer.js)). ClientMediator is used purely for in-browser communication between modules; it doesn't leave the client.

There is no direct HTTP connection from the browser to the game backend. Instead, the browser and the GM's [Backend](https://github.com/haffff/NordvikManager-Backend) each connect out to the [Central server](https://github.com/haffff/NordvikManager-Central) to exchange WebRTC signaling (via Socket.IO), then establish a direct peer-to-peer `RTCPeerConnection` data channel. All in-game REST calls and broadcast commands (token updates, map switching, chat, etc.) are tunneled over that one data channel. See the [system-level diagram and handshake sequence](https://github.com/haffff/NordvikManager#architecture) in the main repo for the full picture across all three components.

`src/helpers/transport.js` is the canonical import for in-game communication — it re-exports `ActiveWebHelper` and `ActiveTransportManager`, both backed by the WebRTC implementations described below. Always import from `transport.js` in components; never import `WebRTCWebHelper` / `WebRTCManager` directly.

### ClientMediator

ClientMediator has 3 types of methods. 
- First type contains of Send, SendAsync, SendAndWaitForRegister, and SendAndWaitForRegisterAsync.
- Second type are Register and Unregister methods. In additon there are hooks related to that is [useClientMediator](src/components/uiComponents/hooks/useClientMediator.js) hook.
Register method registers provided object with commands to commands index. Requirement for that object is to contain 2 fields: Panel and Id. In addition optional method onEvent that triggers on any event broadcasted.

### WebRTC transport and wrappers

- [WebRTCWebHelper](src/helpers/WebRTCWebHelper.js) — REST-over-WebRTC. Mirrors the old `WebHelper`'s API (`get`, `post`, `getAsync`, `postAsync`, `deleteAsync`, ...) but tunnels every request through the data channel as an `api-request` message; the GM's Backend proxies it to its own HTTP pipeline and sends back `api-response`. Requests are queued until the channel opens.
- [WebRTCManager](src/components/game/WebRTCManager.js) — the actual WebRTC transport (Socket.IO signaling → `RTCPeerConnection` + data channel → offer/answer/ICE → channel open). Mirrors the API of the old raw-WebSocket manager it replaced (`Subscribe`/`Unsubscribe`/`Send`, `WebSocketReady` flag), which is why it's still exposed under the `WebSocketManagerInstance` alias in a couple of hooks (e.g. `useWebSocketConnection`) — there is no raw WebSocket connection anymore, only this WebRTC one.
- [Subscribable](src/components/uiComponents/base/Subscribable.js) and [CollectionSyncer](src/components/uiComponents/base/CollectionSyncer.js) — wrapper components heavily used in panels to watch over real-time game commands arriving over the transport above.
- [CentralWebHelper](src/helpers/CentralWebHelper.js) — plain fetch-based client for the Central server (login, token refresh, session listing) — not used for game data.
- [WebHelper](src/helpers/WebHelper.js) — the original fetch-based REST client. Now used only for direct-HTTP cases that don't go through the game session, e.g. resource/image URLs (`getResourceString`) and serving the app itself from the Backend's `wwwroot` build.

### Where does my code go? ClientMediator vs. WebRTC transport

The two channels solve different problems and are not interchangeable:

- **ClientMediator** — same-browser-tab only. Use it when one panel needs to call into or hear from another panel/module without going anywhere near the network (e.g. the toolbar telling BattleMap to switch tools). Nothing here ever reaches the Backend.
- **`ActiveTransportManager` / `ActiveWebHelper`** — leaves the browser. Use `ActiveWebHelper` for a one-off REST call (fetch/save data); use `ActiveTransportManager` (usually via `Subscribable`/`CollectionSyncer`) when you need to react to real-time events broadcast by the Backend or other players (token moves, chat, map switches).

```mermaid
flowchart TB
    subgraph UI["Dockable Panels (React components)"]
        P1["Panel A\ne.g. PlayersPanel"]
        P2["Panel B\ne.g. BattleMap"]
    end

    CM["ClientMediator\n(in-browser pub/sub,\nsame tab only)"]
    Sub["Subscribable / CollectionSyncer\n(base wrappers used by panels)"]
    ATM["ActiveTransportManager\n= WebRTCManager"]
    AWH["ActiveWebHelper\n= WebRTCWebHelper"]

    P1 -- "register({panel, id, onEvent})" --> CM
    P2 -- "register({panel, id, onEvent})" --> CM
    P1 -- "sendCommand/sendCommandAsync\n(direct call to another panel)" --> CM
    CM -- "invokes matching client's method" --> P2

    P1 -- "getAsync / postAsync\n(REST-style call)" --> AWH
    P2 -- "wraps subscriptions via" --> Sub
    Sub -- "Subscribe(key, callback) /\nUnsubscribe(key)" --> ATM

    AWH == "api-request / api-response" ==> DC(("RTCPeerConnection\ndata channel"))
    ATM == "Send(command) /\nbroadcast events" ==> DC
    DC ==> Backend["Backend\n(GM's machine)"]

    Backend -- "broadcast: token move,\nchat, map switch, ..." --> DC
    DC -- "delivers to" --> ATM
    ATM -- "notifies" --> Sub
    Sub -- "updates panel state" --> P2
```

`ActiveWebHelper` and `ActiveTransportManager` are two different API surfaces (REST-style vs. pub/sub) but share the *same* underlying `RTCPeerConnection` data channel — `WebRTCManager` owns the connection and `WebRTCWebHelper` is injected into it via `setTransport()`.

### Addon communication

Addon-authored code runs inside a sandboxed iframe — the app's own `public/sandbox.html` (`sandbox="allow-scripts"`, null origin) — and can *only* talk to the rest of the app through **[CardAPI](src/CardAPI.js)**: call `CardAPI.Properties.*`, `CardAPI.Resources.*`, `CardAPI.ClientMediator.*`, `CardAPI.FireAction(...)`, etc. from inside the sandbox and it takes care of getting the request to the right place (with an allowlist enforced on the host side). The full reference for addon authors is in the [Addon guide → Cards](https://nordvikmanager.xyz/addon-guide/cards/card-api); this README just covers where things fit.

Two trusted host panels create a sandbox like this:
- **`CardPanel`** — a card *instance* created from a Template (see `TemplatesPanel`, where card Templates are authored/managed).
- **`CustomViewsPanel`** — a standalone sandboxed view with no Template behind it, for addon UI that isn't a "card" (just a custom panel).

Sandboxed JS cannot reach the Backend on its own — for addon logic that needs Frontend↔Backend communication beyond what CardAPI exposes, define an **Action** (authored/edited in `ActionsPanel`) and trigger it from the sandbox via `CardAPI.FireAction(action, args)`; Action steps can run server-side.

`LookupPanel` and `EventLogPanel` are developer-facing debug/log tooling, not an addon extension point.

```mermaid
flowchart TB
    subgraph Sandbox["Sandboxed addon code\n(sandbox.html iframe — a CardPanel instance\nor a CustomViewsPanel view)"]
        AddonJS["Addon JS/HTML"]
    end

    CAPI["CardAPI\n(src/CardAPI.js)"]
    CM["ClientMediator"]
    ATM["ActiveTransportManager"]
    AWH["ActiveWebHelper"]
    Actions["Actions system\n(authored in ActionsPanel,\nsteps can run server-side)"]
    Backend["Backend\n(GM's machine)"]

    AddonJS -- "CardAPI.Properties.* / .Resources.* /\n.ClientMediator.* / .FireAction(...)" --> CAPI

    CAPI --> CM
    CAPI --> ATM
    CAPI --> AWH
    CAPI -- "FireAction(action, args)" --> Actions

    ATM == "WebRTC data channel" ==> Backend
    AWH == "WebRTC data channel" ==> Backend
    Actions == "steps that need\nBackend logic" ==> Backend
```

### Battle map canvas

The map is a [Fabric.js](http://fabricjs.com/) canvas, set up in [LoadCanvas](src/components/BattleMap/Handlers/LoadCanvas.js); [BMService](src/components/BattleMap/Managers/BMService.js) and [TokenManager](src/components/BattleMap/Managers/TokenManager.js) are its ClientMediator panels (`BattleMap`, `BattleMap_token`).

- **Layers** — every element has a `layer` (reserved Background, Grid, Token and token UI, plus the game's custom layers from the `customLayers` game property, see [useCustomLayers](src/components/uiComponents/hooks/useCustomLayers.js)). [LayerTargeting](src/components/BattleMap/Helpers/LayerTargeting.js) hooks Fabric's hit test and drawing per canvas: clicks only reach the layer being worked on, custom layers marked **hidden** aren't drawn, and **GM-only** layers are left out for players and drawn faded for the GM ([layerVisibility](src/components/BattleMap/Helpers/layerVisibility.js)). This happens on the canvas only — elements of those layers still reach every browser.
- **Tokens** — a token's look comes from its addon's token JSON: additional objects (bars, labels, status icons) whose `propDeps` bind object properties to card/element properties, live. Parts with a `maskGroup` can be shown, hidden or made GM-only per map (Map settings → Token Elements) or per token.
- **Grid** — a single object ([GridFactory](src/components/BattleMap/Factories/GridFactory.js)) that draws only the lines in view, as one path, so big maps stay fast.

### Audio

[PlaybackManager](src/components/game/PlaybackManager.js) (always mounted) plays playlists and soundboard sounds from `playlist_*` / `sound_*` events, and registers the `Playlist` ClientMediator commands ([PlaylistService](src/components/game/PlaylistService.js)). What a player hears is the GM's volume (playlist or soundboard × the file's own) times the player's own volume for music, sound effects or notifications, kept in their browser — see [audioVolume](src/helpers/audioVolume.js), which also fades music in and out and ramps volume changes.

### Theming

All UI colours are CSS variables a game stylesheet (or a theme addon) can override — the list is in [themeColors](src/helpers/themeColors.js) and [index.css](src/index.css), and documented in the user guide's "Custom styling" page. Highlights (selection, current tab, current turn, focus, drop targets) all use one variable, `--nordvik-accent`; status colours (green / orange / red) keep their own meaning.


## Demo

`pnpm run buildci_demo` builds the public demo (served at `/client/demo/`): the real game screen with no server behind it, in the GM's or a player's view (`?role=player`). `pnpm start_demo` runs it locally.

- In demo builds, `vite.config.js` resolves `src/helpers/transport.js` to [DemoTransport](src/demo/DemoTransport.js), which answers every request and command in the browser through [DemoServer](src/demo/DemoServer.js). Other builds don't include any of it. `src/helpers/appMode.js` tells the code which view is showing.
- `DemoServer` answers REST requests from a fixture (`src/demo/fixtures/gm.json`, `player.json`) and imitates the server for the common commands: moving and adding things, property and list changes, chat and `/r` rolls, card rolls. Actions and other chat commands replay what the server sent when the fixture was recorded. Anything else shows "not available in the demo". Nothing is saved; Reset or a reload starts over.
- Until there is a recording (the fixture files have no requests), the demo serves the hand-made game in [mockGame.js](src/demo/mockGame.js): the default layout a new game gets plus the panels the player tour points at, one map with a room and two tokens, a short chat, a turn order, and Note cards from the built-in Basics addon (its files are copied in `src/demo/mock/basics`; keep them in step with the Backend's `BuiltInAddons/basics`). A recording replaces it entirely.

**Recording the fixtures.** Use a dedicated demo game (nothing private: everything the client receives goes into the demo).
1. In the browser console of the GM client: `localStorage.nm_record_demo = "1"`, then reload.
2. Click through everything a visitor should see: maps, tokens, sheets and their roll buttons, chat, turn order, the addon and action panels.
3. `nmDemoRecorder.download()` saves the recording; `localStorage.removeItem("nm_record_demo")` turns recording off.
4. `node scripts/demo/build-fixtures.mjs <recording.json> gm` writes `src/demo/fixtures/gm.json`. It refuses recordings with credentials or email addresses in them.
5. Do the same in a player client for `player`.

## License

Copyright (C) 2025-2026 haffff. The client is licensed under the [GNU Affero General Public License v3](LICENSE) (`AGPL-3.0-only`), with an additional attribution term: see [NOTICE](NOTICE).

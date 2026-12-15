import { useCallback, useState } from 'react';
import LayoutHelper from '../../../helpers/LayoutCloneHelper';
import LayoutPersistence from '../../../helpers/LayoutPersistence';
import { isMobileUi } from '../../../helpers/uiMode';
import { openLayoutAsTabs } from '../mobile/mobileLayout';
import { openTab } from '../mobile/mobileTabs';
import { toaster } from '../../ui/toaster';
import ClientMediator from '../../../ClientMediator';
import { PropertiesManagerInstance } from '../../../CardAPI';
import ActionService from '../ActionService';
import { ActiveWebHelper as WebHelper, ActiveTransportManager as WebSocketManagerInstance } from '../../../helpers/transport';
import DockableHelper from '../../../helpers/DockableHelper';
import { PERM } from '../../BattleMap/Helpers/permissionBits';
import { resetSandboxOrigins } from '../../../helpers/sandboxOrigins';

// Global flags to prevent duplicate game initialization
let gameInitializationInProgress = false;
let gameInitialized = false;
// Bumped by resetInitialization() (on unmount, and on manual Retry). A loadGame()
// call captures the generation it started with and checks it before committing
// any state — otherwise a loadGame() abandoned by a fast exit/rejoin can resolve
// late and either write into a dead mount's refs, or worse, clear the *new*
// mount's in-progress flag out from under it via a stale `finally`.
let gameInitGeneration = 0;

/**
 * Handles one-time game initialization: fetching player/game data, loading
 * the default layout, and wiring up global APIs.
 *
 * GetGame / GetOwner / GetCurrentPlayer / GetCurrentPlayerColor all live in
 * useGameApi and read from gameRef / currentPlayerRef, which are populated
 * here once the fetch completes — no timing issue, no patchClient needed.
 */
export const useGameInitialization = ({ state, gameState, CreateLayoutElement }) => {
  const [initError, setInitError] = useState(null);
  // True once the game and its layout are loaded (e.g. to start the player tour).
  const [ready, setReady] = useState(false);
  const {
    setCurrentPlayerId,
    setPlayers,
    setLayout,
    setIsOwner,
    setIsLocalAdmin,
    setGamePermission,
    currentPlayerRef,
    gameRef,
    keyboardEventsManagerRef,
    connectedPlayersRef,
  } = gameState;

  // Panels already open (chat, players) keep their own copy of the player list and follow
  // "PlayersChanged": a list loaded here is announced, or they'd keep the empty one they
  // started with (on a phone the layout's tabs can mount before React has set the players,
  // and every chat sender showed "[Unknown]" until someone joined or left).
  const announcePlayers = useCallback((players) => {
    ClientMediator.fireEvent('PlayersChanged', { all: players ?? [], connected: connectedPlayersRef?.current ?? [] });
  }, [connectedPlayersRef]);

  const loadGame = useCallback(async () => {
    if (gameInitializationInProgress || gameInitialized) {
      console.log('Game initialization already in progress or completed');
      return;
    }

    const myGeneration = gameInitGeneration;
    gameInitializationInProgress = true;

    try {
      console.log('Starting game initialization...');

      // ── Fetch core data ────────────────────────────────────────────────────
      const player = await WebHelper.getAsync('battlemap/getplayer');
      if (myGeneration !== gameInitGeneration) {
        console.log('useGameInitialization: abandoned after getplayer (component unmounted or reset)');
        return;
      }
      if (!player) {
        // No answer at all, or an error status: getAsync gives undefined for both.
        throw new Error('Failed to load player: the game server refused or did not answer battlemap/getplayer (see console)');
      }
      currentPlayerRef.current = player;
      setCurrentPlayerId(player.id);

      // Exposes ClientMediator.sendCommandAsync("Keyboard", "Fire", { actionName })
      // so shortcuts can be triggered programmatically, not just by real keypresses.
      ClientMediator.register(keyboardEventsManagerRef.current);

      // User-scoped, independent of game data — fire-and-forget so a slow/failed
      // fetch doesn't block the rest of init; shortcuts just fall back to defaults.
      keyboardEventsManagerRef.current
        .GetKeyboardConfigFromCentralServer()
        .catch((e) => console.warn('useGameInitialization: failed to load keyboard bindings', e));

      const game = await WebHelper.getAsync('battlemap/getfullgame');
      if (myGeneration !== gameInitGeneration) {
        console.log('useGameInitialization: abandoned after getfullgame (component unmounted or reset)');
        return;
      }
      if (!game) {
        throw new Error('Failed to load the game: the game server refused or did not answer battlemap/getfullgame (see console)');
      }
      // Populate refs so useGameApi's GetGame/GetOwner/GetCurrentPlayer resolve
      gameRef.current = game;

      // The game carries this player's permission on it ("everyone" row included) and
      // whether the user runs this server; the UI follows those, not the app build.
      setIsOwner(game.master.id === player.id);
      setGamePermission(game.permission ?? PERM.NONE);
      setIsLocalAdmin(!!game.isLocalAdmin);
      setPlayers(game.players);

      // ── Load layout: this player's remembered arrangement (if the GM enabled
      //    "saveLayoutOnExit" and one is stored) else the game's default. ──────
      const persisted = game.saveLayoutOnExit ? LayoutPersistence.load(game.id, player.id) : null;
      const layoutToApply = persisted ?? game.defaultLayout?.value;
      setLayout(persisted ? { id: null, name: '(your saved layout)', value: persisted } : game.defaultLayout);

      const countContents = (panel) => {
        if (!panel) return 0;
        let n = (panel.contentList || []).length;
        for (const sp of (panel.splitPanels || [])) n += countContents(sp);
        return n;
      };

      if (isMobileUi()) {
        // No dock on a phone: the layout's panels become the starting tabs (the layout is
        // often how a player gets the battle map), else the chat.
        try {
          if (openLayoutAsTabs(layoutToApply, CreateLayoutElement) === 0) {
            openTab(CreateLayoutElement({ type: 'ChatPanel', props: {} }));
          }
        } catch (e) {
          console.error('useGameInitialization: failed to open the layout as tabs', e);
        }
      } else if (layoutToApply) {
        try {
          LayoutHelper.LoadLayoutState(state, layoutToApply, CreateLayoutElement);
          // LoadLayoutState swallows its own errors, so a parseable-but-broken blob
          // yields an empty workspace silently. If a persisted layout produced nothing
          // usable, drop it and fall back to the game default.
          if (persisted && countContents(state?.ref?.current?.rootPanel) === 0) {
            throw new Error('persisted layout restored no panels');
          }
        } catch (e) {
          console.error('useGameInitialization: failed to apply layout', e, { hadPersisted: !!persisted });
          if (persisted) {
            LayoutPersistence.clear(game.id, player.id);
            setLayout(game.defaultLayout);
            try {
              LayoutHelper.LoadLayoutState(state, game.defaultLayout?.value, CreateLayoutElement);
            } catch (_) { /* default is best-effort */ }
            toaster.create({
              description: "Your saved layout couldn't be restored — reset to the game default.",
              type: 'warning',
              duration: 6000,
            });
          }
        }
      } else {
        console.warn('useGameInitialization: no layout value to load');
      }

      WebSocketManagerInstance.Send({ command: 'client_layout_ready' });

      // ── Bootstrap ─────────────────────────────────────────────────────────
      ClientMediator.fireEvent('BattleMapsChanged', game.battleMaps);
      ClientMediator.register(PropertiesManagerInstance);
      ClientMediator.register(ActionService);
      WebSocketManagerInstance.Send({ command: 'player_list' });

      DockableHelper.State = state;
      WebSocketManagerInstance.Send({ command: 'client_loaded' });

      if (myGeneration === gameInitGeneration) {
        gameInitialized = true;
        // The layout's panels are open now: they get the loaded players.
        announcePlayers(game.players);
        setReady(true);
        console.log('Game initialization completed successfully');
      } else {
        console.log('useGameInitialization: completed after being superseded — discarding result');
      }

    } catch (error) {
      console.error('Game initialization failed:', error);
      if (myGeneration === gameInitGeneration) {
        gameInitializationInProgress = false;
        gameInitialized = false;
        setInitError(error?.message || 'Game initialization failed');
      }
    } finally {
      // Only clear the in-progress flag if we're still the current generation —
      // otherwise a late-resolving abandoned call could clear it out from under
      // a newer loadGame() that's already legitimately in progress.
      if (myGeneration === gameInitGeneration) {
        gameInitializationInProgress = false;
      }
    }
  }, [state, CreateLayoutElement, setCurrentPlayerId, setPlayers, setLayout, setIsOwner, setIsLocalAdmin, setGamePermission, currentPlayerRef, gameRef, keyboardEventsManagerRef, announcePlayers]);

  // After a dropped connection: what the game told this client may have changed meanwhile
  // (players, ownership, permissions, maps), so it is fetched again. The layout stays as the
  // player has it, and client_layout_ready isn't sent again (it runs addons' Load hooks).
  const refreshGame = useCallback(async () => {
    const game = await WebHelper.getAsync('battlemap/getfullgame');
    if (!game) return;
    gameRef.current = game;
    const playerId = currentPlayerRef.current?.id;
    if (playerId) setIsOwner(game.master?.id === playerId);
    setGamePermission(game.permission ?? PERM.NONE);
    setIsLocalAdmin(!!game.isLocalAdmin);
    setPlayers(game.players);
    announcePlayers(game.players);
    ClientMediator.fireEvent('BattleMapsChanged', game.battleMaps);
    WebSocketManagerInstance.Send({ command: 'player_list' });
  }, [gameRef, currentPlayerRef, setIsOwner, setGamePermission, setIsLocalAdmin, setPlayers, announcePlayers]);

  return {
    loadGame,
    refreshGame,
    initError,
    clearInitError: () => setInitError(null),
    resetInitialization: () => {
      gameInitGeneration++;
      gameInitializationInProgress = false;
      gameInitialized = false;
      setReady(false);
      // The next game may be another GM's backend, with its own allowed hosts.
      resetSandboxOrigins();
      setInitError(null);
      console.log('Game initialization state reset');
    },
    isInitialized: () => gameInitialized,
    ready,
  };
};

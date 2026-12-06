import ClientMediator from "../../../ClientMediator";
import UtilityHelper from "../../../helpers/UtilityHelper";

// The distances a map measures in ({ units, realisticMeasure, distancePerSquare }, for
// measureLabel): the map's own settings, else the game's (Settings → Grid), else 5 ft squares.
export async function loadMapUnits(contextId) {
  const [map, gameId] = await Promise.all([
    ClientMediator.sendCommandAsync("BattleMap", "GetSelectedMap", { contextId }),
    ClientMediator.sendCommandAsync("Game", "GetGameId", {}),
  ]);

  const names = ["baseDistanceUnit", "useSquaredSystem", "baseDistancePerSquare"];
  const [mapSettings, gameSettings] = await Promise.all([
    ClientMediator.sendCommandAsync("Properties", "GetByNames", { parentId: map?.id ?? map?.Id, names }),
    ClientMediator.sendCommandAsync("Properties", "GetByNames", { parentId: gameId, names }),
  ]);

  const toMap = (arr) => Object.fromEntries((arr ?? []).map((s) => [s.name, s.value]));
  const ms = toMap(mapSettings);
  const gms = toMap(gameSettings);
  return {
    units: ms.baseDistanceUnit ?? gms.baseDistanceUnit ?? "ft",
    realisticMeasure: UtilityHelper.ParseBool(ms.useSquaredSystem) ?? UtilityHelper.ParseBool(gms.useSquaredSystem) ?? false,
    distancePerSquare: ms.baseDistancePerSquare
      ? parseInt(ms.baseDistancePerSquare)
      : gms.baseDistancePerSquare
        ? parseInt(gms.baseDistancePerSquare)
        : 5,
  };
}

import * as React from "react";
import { pickableTemplates } from "../../../helpers/pickableTemplates";
import { Tabs } from "@chakra-ui/react";
import { SettingsTabContent, SettingsTabsList, SettingsTabsRoot } from "./SettingsLayout";
import * as Dockable from "@hlorenzi/react-dockable";
import { ActiveTransportManager as WebSocketManagerInstance } from "../../../helpers/transport";
import CommandFactory from "../../BattleMap/Factories/CommandFactory";
import Subscribable from "../../uiComponents/base/Subscribable";
import SecuritySettingsPanel from "./SecuritySettingsPanel";
import PropertiesSettingsPanel from "./PropertiesSettingsPanel";
import AppearanceSettings from "./AppearanceSettings";
import { BasePanel } from "../../uiComponents/base/BasePanel";
import { SettingsPanelWithPropertySettings } from "./SettingsPanelWithPropertySettings";
import { ActiveWebHelper as WebHelper } from "../../../helpers/transport";
import useGame from "../../uiComponents/hooks/useGameHook";
import ClientMediator from "../../../ClientMediator";
import { toaster } from "../../ui/toaster";
import LayerListEditor from "./LayerListEditor";
import AiSettingsTab from "./AiSettingsTab";
import { usePermissions } from "../../../contexts/PermissionsContext";

export const GameSettingsPanel = () => {
  // Who may edit the game is the owner's call (the server refuses it from anyone else).
  const { isOwner } = usePermissions();
  const [templates, setTemplates] = React.useState([]);

  const editables = [
    {
      key: "name",
      label: "Name of game",
      toolTip: "Name of game shown in game list menu for other players.",
      type: "string",
      category: "General",
      required: true,
    },
    {
      key: "color",
      property: true,
      label: "Color of game",
      toolTip: "Color of game shown in game list menu for other players.",
      type: "color",
      category: "General",
    },
    {
      key: "image",
      property: true,
      label: "Image of game",
      toolTip: "Image of game shown in game list menu for other players.",
      type: "image",
      category: "General",
    },
    {
      key: "longDescription",
      property: true,
      label: "Description of game",
      toolTip: "Description of game details for other players.",
      type: "textarea",
      category: "General",
    },
    {
      key: "shortDescription",
      property: true,
      label: "Summary of game",
      toolTip: "Summary of game shown in game list menu for other players.",
      type: "textarea",
      category: "General",
    },
    //{key: "password", label:"Password:", toolTip:"Password that other players need to know to join the game.", type:"string"}
  ];

  const battleMapEditables = [
    {
      key: "customLayers",
      label: "Custom Layers",
      toolTip: "Named layers players and GM can select and place elements on, in addition to the built-in Map and Token layers.",
      type: "custom",
      category: "Layers",
      customComponent: () => <LayerListEditor gameId={gameData.id} />,
    },

    {
      key: "useSquaredSystem",
      property: true,
      label: "Use realistic distance system",
      toolTip: "Image of game shown in game list menu for other players.",
      type: "boolean",
      category: "Units",
    },
    {
      key: "baseDistancePerSquare",
      property: true,
      min: 1,
      label: "Default distance per square",
      toolTip: "Image of game shown in game list menu for other players.",
      type: "number",
      category: "Units",
    },
    {
      key: "baseDistanceUnit",
      property: true,
      label: "Default distance unit",
      toolTip: "Image of game shown in game list menu for other players.",
      type: "string",
      category: "Units",
    },
  ];

  const characterSheetEditables = [
    {
      key: "useDefaultCharacterSheets",
      property: true,
      label: "Add default Character sheet to player",
      toolTip: ".",
      type: "boolean",
      category: "Character Sheets",
    },
    {
      key: "characterSheetTemplate",
      property: true,
      label: "Character sheet template",
      toolTip: "Use default character sheet with this template.",
      type: "select",
      options: [
        { label: "None" },
        ...pickableTemplates(templates).map((x) => {
          return { value: x.id, label: x.name };
        }),
      ],
      category: "Character Sheets",
      validate: (value, dto) => {
        var isSuccess = !(
          dto.useDefaultCharacterSheets === true && value === undefined
        );
        return { success: isSuccess, message: "You need to select a template" };
      },
      disableOn: (dto) => dto.useDefaultCharacterSheets === false,
    }
  ];

  const advancedEditables = [
    {
      key: "untrustedClientScripts",
      property: true,
      label:
        "Use client scripts from not trusted source (Game will be marked as unsafe)",
      toolTip: "",
      type: "boolean",
    },
    {
      key: "disallowPlayerLayouts",
      property: true,
      label: "Prevent players from saving their own layouts",
      toolTip:
        "When on, only the GM can create or overwrite layouts. Players can still apply layouts you've shared with them.",
      type: "boolean",
    },
    {
      key: "saveLayoutOnExit",
      property: true,
      label: "Remember each player's layout between sessions",
      toolTip:
        "Each player's panel arrangement is saved in their browser and restored the next time they join this game.",
      type: "boolean",
    },
  ];

  let gameData = useGame();
  // useGame() exposes no setter (it's a shared read of the "Game" ClientMediator
  // client's state), so a live settings_game broadcast can't be applied directly
  // onto gameData — mutating it in place (the old approach) doesn't trigger a
  // re-render. Track confirmed updates locally instead and merge them on render.
  const [gameOverrides, setGameOverrides] = React.useState({});

  const ctx = Dockable.useContentContext();
  ctx.setTitle(`Game Settings`);
  ctx.setPreferredSize(600, 800);

  React.useEffect(() => {
    if (gameData?.id === undefined) {
      return;
    }
    WebHelper.get(
      "materials/gettemplatesfull",
      setTemplates,
      (error) => {
        console.error("GameSettingsPanel: failed to load card templates", error);
        toaster.create({
          title: "Failed to load card templates",
          description: "The character sheet template list may be empty because of this — try refreshing.",
          type: "error",
          duration: 6000,
        });
      }
    );
  }, [gameData]);
  let dto = gameData ? { ...gameData, ...gameOverrides } : undefined;

  if (dto === undefined) {
    return <></>;
  }

  const sendSettingsUpdate = (dtoToSend) => {
    let dtoToSave = { id: gameData.id };
    Object.keys(dtoToSend).forEach((key) => {
      dtoToSave[key] = dtoToSend[key];
    });

    let command = CommandFactory.CreateGameSettingsCommand(dtoToSave);
    WebSocketManagerInstance.Send(command);
  };

  const updateSettings = (event) => {
    // Merge the full broadcast payload, not just .name — a color/image/description
    // change used to be silently dropped from the visible form too.
    setGameOverrides((prev) => ({ ...prev, ...event.data }));
    let player = ClientMediator.sendCommand("Game", "GetCurrentPlayer");
    if (event.playerId === player.id) {
      toaster.create({
        description: "Game settings updated",
        type: "success",
        duration: 5000,
      });
    }
  };

  return (
    <Subscribable commandPrefix={"settings_game"} onMessage={updateSettings}>
      <BasePanel>
        <SettingsTabsRoot
          defaultValue={"general"}
          lazyMount
          size="sm"
          variant="enclosed"
        >
          <SettingsTabsList>
            <Tabs.Trigger value="general">General</Tabs.Trigger>
            <Tabs.Trigger value="grid">Grid</Tabs.Trigger>
            <Tabs.Trigger value="character">Sheets</Tabs.Trigger>
            {isOwner && <Tabs.Trigger value="permissions">Permissions</Tabs.Trigger>}
            <Tabs.Trigger value="props">Properties</Tabs.Trigger>
            <Tabs.Trigger value="appearance">Appearance</Tabs.Trigger>
            <Tabs.Trigger value="ai">AI</Tabs.Trigger>
            <Tabs.Trigger value="adv">Advanced</Tabs.Trigger>
          </SettingsTabsList>
          <SettingsTabContent value="general">
            <SettingsPanelWithPropertySettings
              dto={dto}
              entityName={"GameModel"}
              editableKeyLabelDict={editables}
              onSave={sendSettingsUpdate}
            />
          </SettingsTabContent>
          <SettingsTabContent value="grid">
            <SettingsPanelWithPropertySettings
              dto={dto}
              entityName={"GameModel"}
              editableKeyLabelDict={battleMapEditables}
            />
          </SettingsTabContent>
          <SettingsTabContent value="character">
            <SettingsPanelWithPropertySettings
              dto={dto}
              entityName={"GameModel"}
              editableKeyLabelDict={characterSheetEditables}
            />
          </SettingsTabContent>
          {isOwner && (
            <SettingsTabContent value="permissions">
              <SecuritySettingsPanel dto={dto} type="GameModel" />
            </SettingsTabContent>
          )}
          <SettingsTabContent value="props">
            <PropertiesSettingsPanel
              gameId={gameData.id}
              dto={dto}
              type="GameModel"
            />
          </SettingsTabContent>
          <SettingsTabContent value="appearance">
            <AppearanceSettings gameId={gameData.id} />
          </SettingsTabContent>
          <SettingsTabContent value="ai">
            <AiSettingsTab forGm />
          </SettingsTabContent>
          <SettingsTabContent value="adv">
            <SettingsPanelWithPropertySettings
              dto={dto}
              entityName={"GameModel"}
              editableKeyLabelDict={advancedEditables}
            />
          </SettingsTabContent>
        </SettingsTabsRoot>
      </BasePanel>
    </Subscribable>
  );
};

export default GameSettingsPanel;

import * as React from "react";
import { Tabs, Box, Button, HStack, Icon, NativeSelect, Text } from "@chakra-ui/react";
import { SettingsTabContent, SettingsTabsList, SettingsTabsRoot } from "./SettingsLayout";
import * as Dockable from "@hlorenzi/react-dockable";
import { ActiveTransportManager as WebSocketManagerInstance } from "../../../helpers/transport";
import Subscribable from "../../uiComponents/base/Subscribable";
import SecuritySettingsPanel from "./SecuritySettingsPanel";
import PropertiesSettingsPanel from "./PropertiesSettingsPanel";
import { BasePanel } from "../../uiComponents/base/BasePanel";
import { SettingsPanelWithPropertySettings } from "./SettingsPanelWithPropertySettings";
import { ActiveWebHelper as WebHelper } from "../../../helpers/transport";
import { toaster } from "../../ui/toaster";
import { FaArrowUp } from "@react-icons/all-files/fa/FaArrowUp";
import ClientMediator from "../../../ClientMediator";
import { tokenEditAction } from "../tokenEditing";
import { usePermissions } from "../../../contexts/PermissionsContext";

// Which template this card is made from (its "template_id"), and a way to pick another:
// e.g. a card imported from another game whose template wasn't found, or one made from
// an addon's internal template.
const TemplatePicker = ({ cardId, loadTemplates, onChange }) => {
  const [templates, setTemplates] = React.useState(null);
  const [current, setCurrent] = React.useState("");
  const [chosen, setChosen] = React.useState("");
  const [saving, setSaving] = React.useState(false);

  React.useEffect(() => {
    let live = true;
    (async () => {
      try {
        const [all, props] = await Promise.all([
          loadTemplates(),
          WebHelper.getAsync(`properties/QueryProperties?parentIds=${cardId}&names=template_id`),
        ]);
        if (!live) return;
        const id = props?.find((p) => p.name === "template_id")?.value ?? "";
        setTemplates(all);
        setCurrent(id);
        setChosen(id);
      } catch (err) {
        console.error("TemplatePicker load error:", err);
        if (live) setTemplates([]);
      }
    })();
    return () => { live = false; };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cardId]);

  if (templates === null) return null;

  const known = templates.some((t) => t.id === current);
  // Hidden templates (an addon's internals) are left out, unless it's this card's.
  const shown = templates
    .filter((t) => !t.isHidden || t.id === current)
    .sort((a, b) => (a.name ?? "").localeCompare(b.name ?? ""));
  const picked = templates.find((t) => t.id === chosen);

  const change = async () => {
    if (!picked || saving) return;
    setSaving(true);
    try {
      await onChange(picked);
      setCurrent(picked.id);
      toaster.create({ description: `This card now uses the template "${picked.name}".`, type: "success", duration: 4000 });
    } catch (err) {
      console.error("change template error:", err);
      toaster.create({ description: "Failed to change the template.", type: "error", duration: 4000 });
    } finally {
      setSaving(false);
    }
  };

  return (
    <Box mx="4px" mt="4px" mb="8px" p="12px" borderWidth="1px" borderColor="rgb(70,70,70)" borderRadius="md">
      <Text fontSize="sm" fontWeight="medium" color="gray.200" mb="6px">Template</Text>
      <Text fontSize="xs" color="gray.400" mb="8px">
        {current && !known
          ? "This card's template isn't in this game. Pick the one it should use."
          : "The template this card is made from. Another one gives the card its page and default token; the card's values stay."}
      </Text>
      <HStack gap="8px">
        <NativeSelect.Root size="sm" flex="1">
          <NativeSelect.Field aria-label="Template" value={chosen} onChange={(e) => setChosen(e.target.value)}>
            {(!current || !known) && <option value={current}>{current ? "(not found)" : "(none)"}</option>}
            {shown.map((t) => (
              <option key={t.id} value={t.id}>{t.name}{t.key ? ` (${t.key})` : ""}</option>
            ))}
          </NativeSelect.Field>
          <NativeSelect.Indicator />
        </NativeSelect.Root>
        <Button size="sm" variant="outline" disabled={!picked || chosen === current} loading={saving} onClick={change}>
          Use this template
        </Button>
      </HStack>
    </Box>
  );
};

export const CardSettingsPanel = ({ cardId }) => {
  const [dto, setDto] = React.useState(undefined);
  const { canEditGame } = usePermissions();
  const [updatingFromTemplate, setUpdatingFromTemplate] = React.useState(false);

  const generalSettings = [
    {
      key: "name",
      label: "Card name",
      toolTip: "Card name.",
      type: "string",
      required: true,
    },
    {
      key: "character_name",
      label: "Character name",
      toolTip: "Name of character",
      type: "string",
      required: false,
      property: true,
    },
    {
      key: "player_owner",
      label: "Player owner",
      toolTip: "Player owner",
      type: "playerSelect",
      required: false,
      property: true,
    },
  ];

  const tokenEditables = [
    {
      key: "tokenImage",
      label: "Token Image",
      type: "image",
      required: false,
      property: true,
    },
    {
      key: "token",
      label: "Token",
      toolTip: ".",
      type: "materialSelect",
      additionalFilter: (foundItem) =>
        foundItem.mimeType === "application/json",
      // It overwrites the game's token file: for editors of the game.
      ...(canEditGame ? { editAction: tokenEditAction } : {}),
      property: true,
    },
    {
      key: "drop_token_size",
      label: "Token Size",
      type: "number",
      min: 1,
      max: 20,
      property: true,
    },
  ];
  const ctx = Dockable.useContentContext();
  React.useEffect(() => {
    if (cardId === undefined) {
      return;
    }
    WebHelper.get(
      "materials/getcard?id=" + cardId,
      (response) => {
        setDto(response);
        ctx.setTitle(`Card Settings - ${response.name}`);
      },
      (error) => console.log(error)
    );
  // ctx is a stable panel-context reference — safe to omit from deps
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cardId]);

  if (dto === undefined) {
    return <></>;
  }

  const sendSettingsUpdate = (dtoToSend) => {
    let dtoToSave = structuredClone(dto);
    Object.keys(dtoToSend).forEach((key) => {
      dtoToSave[key] = dtoToSend[key];
    });

    // A card update (never "settings_game": that renames the game).
    WebSocketManagerInstance.Send({ command: "card_update", data: dtoToSave });
  };
  const updateSettings = (event) => {
    if (!event.data?.id || event.data.id !== dto?.id) return;

    setDto((prev) => ({ ...prev, ...event.data }));
    if (event.data.name) ctx.setTitle(`Card Settings - ${event.data.name}`);

    // Card updates also come from others (and token value changes); only confirm our own save.
    if (event.playerId !== ClientMediator.sendCommand("Game", "GetCurrentPlayer")?.id) return;
    toaster.create({
      description: "Card settings saved.",
      type: "success",
      duration: 4000,
    });
  };

  const loadTemplates = async () => {
    const gameId = await ClientMediator.sendCommandAsync("Game", "GetGameId");
    return (await WebHelper.getAsync(`materials/GetTemplatesFull?gameid=${gameId}`)) ?? [];
  };

  // Sets these of the card's properties (made where missing; "" only empties one the
  // card has). Done before the card
  // update, which reloads the card's page, so the page reads the new values.
  const setCardProperties = async (values) => {
    const names = Object.keys(values);
    const existing = (await WebHelper.getAsync(
      `properties/QueryProperties?parentIds=${dto.id}&names=${names.join(",")}`
    )) ?? [];
    const toUpdate = [];
    for (const name of names) {
      const property = existing.find((p) => p.name === name);
      if (property) {
        if (property.value !== values[name]) toUpdate.push({ ...property, value: values[name] });
      } else if (values[name] !== "") {
        WebSocketManagerInstance.Send({
          command: "property_add",
          data: { name, value: values[name], parentId: dto.id, EntityName: "CardModel" },
        });
      }
    }
    if (toUpdate.length) await WebHelper.postAsync("properties/UpdateBulk", toUpdate);
  };

  // The template's page, scripts and default token onto this card.
  const applyTemplate = async (template) => {
    const templateProps = await WebHelper.getAsync(
      `properties/QueryProperties?parentIds=${template.id}&names=token`
    );
    const tokenValue = templateProps?.find((p) => p.name === "token")?.value ?? null;
    if (tokenValue) await setCardProperties({ token: tokenValue });

    WebSocketManagerInstance.Send({
      command: "card_update",
      data: {
        ...dto,
        mainResource: template.mainResource ?? null,
        additionalResources: template.additionalResources ?? [],
      },
    });
  };

  // Another template for this card: the link (its id, and its key, by which the card
  // finds it again in another game), then its page. The card's values stay.
  const handleChangeTemplate = async (template) => {
    await setCardProperties({ template_id: template.id, template_key: template.key ?? "" });
    await applyTemplate(template);
  };

  const handleUpdateFromTemplate = async () => {
    if (!dto || updatingFromTemplate) return;
    setUpdatingFromTemplate(true);
    try {
      // Find this card's template_id property
      const cardProps = await WebHelper.getAsync(
        `properties/QueryProperties?parentIds=${dto.id}&names=template_id`
      );
      const templateId = cardProps?.find((p) => p.name === "template_id")?.value;
      if (!templateId) {
        toaster.create({ description: "This card has no template assigned.", type: "warning", duration: 4000 });
        return;
      }

      const template = (await loadTemplates()).find((t) => t.id === templateId);
      if (!template) {
        toaster.create({ description: "Template not found.", type: "error", duration: 4000 });
        return;
      }

      await applyTemplate(template);

      toaster.create({ description: "Card updated from template.", type: "success", duration: 4000 });
    } catch (err) {
      console.error("handleUpdateFromTemplate error:", err);
      toaster.create({ description: "Failed to update from template.", type: "error", duration: 4000 });
    } finally {
      setUpdatingFromTemplate(false);
    }
  };

  return (
    <BasePanel>
      <SettingsTabsRoot defaultValue={"settings"} marginTop={3} size="sm" variant="enclosed">
        <SettingsTabsList>
          <Tabs.Trigger value="settings">General</Tabs.Trigger>
          <Tabs.Trigger value="token">Token</Tabs.Trigger>
          <Tabs.Trigger value="perms">Permissions</Tabs.Trigger>
          <Tabs.Trigger value="props">Properties</Tabs.Trigger>
        </SettingsTabsList>
        <SettingsTabContent value="settings">
          <SettingsPanelWithPropertySettings
            dto={dto}
            entityName={"CardModel"}
            editableKeyLabelDict={generalSettings}
            onSave={sendSettingsUpdate}
          />
          <TemplatePicker
            key={dto.id}
            cardId={dto.id}
            loadTemplates={loadTemplates}
            onChange={handleChangeTemplate}
          />
        </SettingsTabContent>
        <SettingsTabContent value="token">
          <SettingsPanelWithPropertySettings
            key={dto.id}
            dto={dto}
            entityName={"CardModel"}
            editableKeyLabelDict={tokenEditables}
          />
          <Box mx="4px" mt="4px" mb="8px" p="12px" borderWidth="1px" borderColor="rgb(70,70,70)" borderRadius="md">
            <Text fontSize="sm" fontWeight="medium" color="gray.200" mb="6px">Update from template</Text>
            <Text fontSize="xs" color="gray.400" mb="8px">
              Pulls main resource, additional resources, and default token from this card's assigned template.
            </Text>
            <Button size="sm" variant="outline" loading={updatingFromTemplate} onClick={handleUpdateFromTemplate}>
              <HStack gap="6px">
                <Icon as={FaArrowUp} />
                <span>Update from template</span>
              </HStack>
            </Button>
          </Box>
        </SettingsTabContent>
        <SettingsTabContent value="perms">
          <SecuritySettingsPanel dto={dto} type="CardModel" />
        </SettingsTabContent>
        <SettingsTabContent value="props">
          <PropertiesSettingsPanel dto={dto} type="CardModel" />
        </SettingsTabContent>
      </SettingsTabsRoot>

      <Subscribable
        commandPrefix={"card_update"}
        onMessage={updateSettings}
      />
    </BasePanel>
  );
};

export default CardSettingsPanel;

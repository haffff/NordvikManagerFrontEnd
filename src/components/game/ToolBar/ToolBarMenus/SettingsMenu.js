import * as React from 'react';
import GameSettingsPanel from '../../settings/GameSettingsPanel';
import PlayerSettingsPanel from '../../settings/PlayerSettingsPanel';
import KeyboardShortcutsPanel from '../../settings/KeyboardShortcutsPanel';
import ConnectAiPanel from '../../settings/ConnectAiPanel';
import AiAssistantPanel from '../../settings/AiAssistantPanel';
import { isAvailable, useGameHostInfo } from '../../../../host/hostInfo';
import { FaRobot } from '@react-icons/all-files/fa/FaRobot';
import CreateDropDownButton from '../../../uiComponents/base/DDItems/SpecialButtons/CreateDropDownButton';
import DropDownMenu from '../../../uiComponents/base/DDItems/DropDownMenu';
import { FaUser } from '@react-icons/all-files/fa/FaUser';
import { FaWrench } from '@react-icons/all-files/fa/FaWrench';
import { FaKeyboard } from '@react-icons/all-files/fa/FaKeyboard';

export const SettingsMenu = ({ Dockable,
    state,
})  => {
    const hostInfo = useGameHostInfo();
    // Player settings without a player are your own (resolved when the panel opens).
    return (
        <DropDownMenu viewId={"settings"} name={"Settings"} width={100} expandableLocationName={"settings"} expandableWithAction={true} state={state}>
            <CreateDropDownButton requiresEdit width={150} name={"Game"} icon={<FaWrench />} state={state} element={<GameSettingsPanel />} />
            <CreateDropDownButton width={150} name={"Player"} icon={<FaUser />} state={state} element={<PlayerSettingsPanel />} />
            <CreateDropDownButton width={150} name={"Keyboard Shortcuts"} icon={<FaKeyboard />} state={state} element={<KeyboardShortcutsPanel />} />
            <CreateDropDownButton width={150} name={"AI assistant"} icon={<FaRobot />} state={state} element={<AiAssistantPanel />} />
            {/* Your own AI app over the GM server's MCP endpoint: not on a game hosted in a browser. */}
            {isAvailable(hostInfo, "api/Agent/tokens") && (
                <CreateDropDownButton width={150} name={"Connect an AI"} icon={<FaRobot />} state={state} element={<ConnectAiPanel />} />
            )}
        </DropDownMenu>
    );
}
export default SettingsMenu;
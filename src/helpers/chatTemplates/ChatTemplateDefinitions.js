import { RollChatTemplate } from "./RollChatTemplate";
import { GenericChatTemplate } from "./GenericChatTemplate";
import { HtmlChatTemplate } from "./HtmlChatTemplate";
import { BigNumberChatTemplate } from "./BigNumberChatTemplate";

export const ChatTemplateDefintions = {
    "Roll": (props) => <RollChatTemplate {...props} />,
    "BigNumber": (props) => <BigNumberChatTemplate {...props} />,
    "Generic": (props) => <GenericChatTemplate {...props} />,
    "Html": (props) => <HtmlChatTemplate {...props} />
}
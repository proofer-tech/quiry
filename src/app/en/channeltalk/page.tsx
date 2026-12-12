import { CHAT_ORIGIN } from "@/lib/base-url";
import { ChannelTalkPage, meta } from "../../channeltalk/ChannelTalkPage";

export const metadata = meta("en", `${CHAT_ORIGIN}/en/channeltalk`);
export default function Page() { return <ChannelTalkPage L="en" />; }

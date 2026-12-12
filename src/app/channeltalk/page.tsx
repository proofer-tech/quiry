import { CHAT_ORIGIN } from "@/lib/base-url";
import { ChannelTalkPage, meta } from "./ChannelTalkPage";

export const metadata = meta("ko", `${CHAT_ORIGIN}/channeltalk`);
export default function Page() { return <ChannelTalkPage L="ko" />; }

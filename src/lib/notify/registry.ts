import "server-only";
import type { Adapter } from "./types";
import { emailAdapter } from "./adapters/email";
import { webPushAdapter } from "./adapters/web_push";
import { webhookAdapter } from "./adapters/webhook";
import { smsAdapter } from "./adapters/sms";

// 어댑터 등록부. 전달 방법을 붙이거나 떼려면 이 배열 한 줄만 고친다.
const adapters: Adapter[] = [emailAdapter, webPushAdapter, webhookAdapter, smsAdapter];

export const adapterRegistry = new Map(adapters.map((a) => [a.kind, a]));
export const getAdapter = (kind: string) => adapterRegistry.get(kind as Adapter["kind"]);

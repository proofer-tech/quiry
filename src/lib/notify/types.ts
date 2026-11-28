import type { ZodType } from "zod";

// 알림 한 건(notifications 행). 어댑터는 이걸 받아 대상(target)에게 전달만 한다.
export type NotificationRow = {
  id: string;
  workspace_id: string;
  type: string; // conversation.opened | message.from_contact | message.from_operator | test
  audience: "operator" | "contact";
  conversation_id: string | null;
  recipient_account_id: string | null;
  recipient_contact_id: string | null;
  payload: NotificationPayload;
};

export type NotificationPayload = {
  batch_key?: string;
  workspace_name: string;
  title: string; // 짧은 제목(푸시 제목, 메일 제목)
  lines: string[]; // 본문 줄(메시지 미리보기 묶음)
  url: string; // 눌렀을 때 갈 주소
  contact_label?: string | null;
  [k: string]: unknown;
};

export type DeliveryResult = { status: "sent" | "skipped" | "failed"; error?: string; response_status?: number | null; duration_ms?: number };

export type AdapterRow = {
  id: string;
  workspace_id: string;
  kind: string;
  name: string;
  audience: "operator" | "contact";
  config: Record<string, unknown>;
  enabled: boolean;
};

// 대상: 메일 { email }, 웹 푸시 { subscription }, 웹훅 { url? }, 문자 { phone }
export type Target = Record<string, unknown>;

export interface Adapter {
  kind: "email" | "web_push" | "webhook" | "sms";
  label: string;
  configSchema: ZodType<Record<string, unknown>>;
  targetSchema: ZodType<Target>;
  send(n: NotificationRow, target: Target, config: Record<string, unknown>): Promise<DeliveryResult>;
}

// 파기 시험의 가짜 PostgREST 서버가 쓰는 실제 스키마의 열 목록. 없는 표나 열을 쓰면 PostgREST 처럼 오류를 돌려준다.
// 운영 REST 의 스키마 설명(GET /rest/v1/ 의 definitions)에서 2027-01-01 에 옮겼다.
// ponytail: 손으로 옮긴 사본이다. 마이그레이션이 열을 더해 시험이 "does not exist" 로 실패하면 여기에 더한다
const COLS: Record<string, string> = {
  access_logs: "id at kind method path ip user_agent status account_id workspace_id visitor_id",
  accounts: "id email name avatar_url created_at avatar_animal avatar_color locale deleted_at seen_intros",
  claimables: "id workspace_id widget_id origin modules ref token_hash code_hash expires_at wrong_count locked_at claimed_at claimed_workspace_id claimed_account_id claimed_ip_hash ip_hash retired_at created_at claimed_created undone_at purged_at",
  consent_events: "id workspace_id contact_id item_id text_id kind source meta occurred_at deduct_state locked_at import_id undone_at history_only",
  consents: "workspace_id contact_id item_id status text_id event_id updated_at",
  contact_identities: "id workspace_id contact_id kind value verified_at notify created_at notify_off_at notify_off_via bounced_at",
  contacts: "id workspace_id name memo external_id merged_into last_seen_at source source_id raw created_at locale avatar_animal avatar_color locked_at import_id send_mail_off_at send_mail_off_via send_sms_off_at send_sms_off_via draft deleted_at",
  conversations: "id workspace_id widget_id contact_id status snoozed_until assignee_account_id spot page_url last_message_at last_message_preview last_message_sender contact_last_read_at contact_unread_count operator_unread_count has_full_history source source_id raw created_at import_id notify_declined_at form_id started_at deduct_state locked_at ip_key spam_state spam_flagged_at import_key",
  customer_contacts: "account_id contact_id created_at",
  deletion_log: "id at kind workspace_id actor_account_id counts",
  deliveries: "id notification_id adapter_id subscription_id target status attempts last_error sent_at created_at response_status duration_ms test",
  devices: "id workspace_id contact_id auth_user_id user_agent last_active_at created_at active_conversation_id panel_open",
  events: "id workspace_id type aggregate_type aggregate_id actor payload created_at",
  form_responses: "id form_id workspace_id widget_id answers draft submitted_at conversation_id contact_id contact_verified created_at ip_hash device_id import_id deduct_state locked_at import_no_time",
  import_changes: "import_id contact_id before after added_identities",
  import_contacts: "import_id contact_id outcome",
  imports: "id workspace_id kind file_name account_id via status counts created_at applied_at undone_at form_id plan_token plan_expires_at file_sha256 file_rows setup",
  invitations: "id workspace_id email group_ids invited_by accepted_at expires_at created_at",
  messages: "id workspace_id conversation_id sender_type sender_contact_id sender_account_id kind body attachments source source_id created_at client_key import_id ai via sender_view sender_token_id sender_token_name",
  notifications: "id workspace_id event_id type audience recipient_account_id recipient_contact_id conversation_id payload created_at",
  processing_log: "id workspace_id account_id actor_email action target_type target_id meta kind created_at expires_at",
  send_recipients: "id send_id workspace_id contact_id email name status provider_id error sent_at opened_at open_count clicked_at click_count replied_at conversation_id unsub_at bounced_at complained_at attempts retry_at subject blocks",
  subscriptions: "id workspace_id adapter_id account_id target notification_types enabled created_at disabled_at widget_id",
  verification_codes: "id workspace_id device_id kind value code_hash attempts expires_at consumed_at created_at",
  workspaces: "id slug name owner_account_id theme settings created_at deleted_at privacy_url agent_source agent_display agent_avatar widget_locale business_hours intro_title intro_body faq notify_operator notify_contact mail_from_name mail_reply_to defaults_seeded_at plan contact_limit_notified_at contact_limit_mailed_at locked_at keep_required_at contact_required hide_brand send_sender contact_locked_at send_provider ses_tenant_name ses_tenant_id ses_tenant_arn send_paused send_pause_reason send_pause_at send_domain_id send_from_local send_review_at send_month_limit plan_override credit_balance billing_state plan_grace_until plan_renews_at auto_charge_pack auto_charge_pct auto_charge_paused_at plan_cancel_at billing_anchor_day pack_renews_at pack_grace_until",
};
const has = (table: string, col: string) => COLS[table].split(" ").includes(col);

// 괄호 밖의 쉼표로 나눈다
export const split = (s: string) => { const o: string[] = []; let d = 0, b = ""; for (const ch of s) { if (ch === "(") d++; if (ch === ")") d--; if (ch === "," && !d) { o.push(b); b = ""; } else b += ch; } return o.concat(b); };
const orCols = (s: string): string[] => split(s).flatMap((x) => (/^(and|or)\(/.test(x) ? orCols(x.slice(x.indexOf("(") + 1, -1)) : [x.split(".")[0]]));

// 요청이 쓰는 표와 열이 스키마에 없으면 PostgREST 의 오류를, 다 있으면 null 을 준다
export function schemaError(u: URL, body: unknown): { status: number; body: { code: string; message: string } } | null {
  const table = u.pathname.split("/").pop()!;
  if (!COLS[table]) return { status: 404, body: { code: "PGRST205", message: `Could not find the table 'public.${table}' in the schema cache` } };
  const cols = [...u.searchParams].flatMap(([k, v]) => {
    if (k === "limit" || k === "offset") return [];
    if (k === "select" || k === "columns") return split(v.replace(/"/g, ""));
    if (k === "order") return v.split(",").map((x) => x.split(".")[0]);
    if (k === "or" || k === "and") return orCols(v.slice(1, -1));
    return [k];
  }).concat([body ?? {}].flat().flatMap((r) => Object.keys(r as object)));
  const bad = cols.map((c) => c.split("->")[0]).find((c) => c !== "*" && !has(table, c));
  return bad === undefined ? null : { status: 400, body: { code: "42703", message: `column ${table}.${bad} does not exist` } };
}

// 시드에 실제로 없는 표나 열이 있으면 시험을 멈춘다
export function checkSeed(seed: Record<string, Record<string, unknown>[]>) {
  for (const [t, rows] of Object.entries(seed)) for (const c of new Set(rows.flatMap((r) => Object.keys(r)))) if (!COLS[t] || !has(t, c)) throw new Error(`시드의 ${t}.${c} 는 실제 스키마에 없다`);
}

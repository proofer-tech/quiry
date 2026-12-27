import { customerView } from "@/lib/agent-display";
import { signedView } from "@/lib/reply";
import { faqPair } from "@/lib/widget-faq";
import { signAvatar } from "@/lib/avatar-sign";
import type { AvatarFields } from "@/lib/avatar";
import { after } from "next/server";
import { db, must, rpc, readAll } from "@/lib/db";
import { originAllowed, refreshFavicon } from "@/lib/favicon";
import { isLocale, pickLocale, t as tr } from "@/lib/i18n";
import { claimBand } from "@/lib/claimable";
import { widgetLocale } from "@/lib/locale";
import { attachmentSummary, messageUpdatedArgs, type Attachment } from "@/lib/attachments";
import { linkAttachments } from "@/lib/og";
import { clientAttachments } from "@/lib/attachment-storage";
import { UploadError } from "@/lib/attachment-rules";
import { draftAttachments, readBody, signForConversation, storeAttachments } from "@/lib/attachment-storage";
import { issueHandoff } from "@/lib/customer";
import { autoReplyIfClaimable, conversationLimitReached } from "@/lib/claimable-limits";
import { reportInstall, reportSeen } from "@/lib/install-status";
import { ipKeyOf } from "@/lib/link-click";
import { broadcastTyping, keyOf, savedByKey, tagKey } from "@/lib/chat/server";
import { normIdentity } from "@/lib/identity";
import { submitForm, getDraft, saveDraft, getFormState } from "@/lib/form-submit";
import { checkFields, contactFields } from "@/lib/contact-fields";
import * as lead from "@/lib/lead";
import { bindCoreKey, consentItemByKey, dbDeps, runCollect } from "@/lib/collect";
import { widgetAdText, grantWidgetAd } from "@/lib/widget-ad";
import { attributeClicks } from "@/lib/link-attrib";
import { offList, muteConversation, unmuteConversation, setChannel } from "@/lib/notify/off";
import {
  type Visitor, HttpError, authVisitor, loadWidget, openByLinkKey, checkVerification, fail, listMyConversations, myConversation, myIdentities,
  startVerification, verifyIdentityHash, widgetTheme, siteOf, subjectOf, widgetCacheTags,
} from "@/lib/widget";
import { logged } from "@/lib/access-log";

export const dynamic = "force-dynamic";

type Body = Record<string, unknown>;
// contact.identified 의 via 로 남길 수 있는 값(화면 이름만. 그 밖의 값은 widget 으로 남는다)
const VIA = new Set(["notify_card", "home_email"]);
const str = (v: unknown, max = 500) => (typeof v === "string" ? v.slice(0, max) : null);

// 위젯 목록용: 대화마다 고객의 첫 메시지(제목으로 씀)와 마지막으로 답한 운영자 이름을 붙인다
async function withTitles(v: Visitor, convs: Record<string, unknown>[]) {
  const ids = convs.map((c) => c.id as string);
  if (!ids.length) return convs;
  const rows = await readAll<{ conversation_id: string; sender_type: string; sender_account_id: string | null; body: string | null; sender_view: unknown }>(() => db().from("messages").select("conversation_id,sender_type,sender_account_id,body,created_at,sender_view")
    .in("conversation_id", ids).eq("kind", "message").in("sender_type", ["contact", "operator"]), ["created_at", "id"]);
  const first = new Map<string, string>(), lastOp = new Map<string, string>(), lastView = new Map<string, unknown>();
  for (const m of rows) {
    if (m.sender_type === "contact" && !first.has(m.conversation_id)) first.set(m.conversation_id, String(m.body ?? "").slice(0, 120));
    if (m.sender_type === "operator" && m.sender_account_id) { lastOp.set(m.conversation_id, m.sender_account_id); lastView.set(m.conversation_id, m.sender_view); }
  }
  const accIds = [...new Set(lastOp.values())];
  const { data: accs } = accIds.length ? await db().from("accounts").select("id,name,avatar_url,avatar_animal,avatar_color").in("id", accIds) : { data: [] as ({ id: string; name: string | null } & AvatarFields)[] };
  const accOf = new Map(await Promise.all((accs ?? []).map(async (a) => [a.id, await signAvatar(a)] as const)));
  const stored = new Map(await Promise.all([...lastView].map(async ([k, sv]) => [k, await signedView(sv)] as const)));
  return convs.map((c) => {
    const a = accOf.get(lastOp.get(c.id as string) ?? "");
    const x = stored.get(c.id as string) ?? (a ? customerView(subjectOf(v), a) : null); // 보낸 때 이름이 있으면 그 값
    return { ...c, first_message: first.get(c.id as string) ?? null, last_operator_name: x?.name ?? null, last_operator_avatar: x?.avatar ?? null, last_operator_bg: x?.bg ?? null, last_operator_letter: x?.letter ?? null };
  });
}

async function GET_(req: Request, { params }: { params: Promise<{ op: string }> }) {
  try {
    const { op } = await params;
    const u = new URL(req.url);
    // 로더가 첫 방문에 런처 모양을 알기 위한 공개 응답(로그인 없음). 색, 로고 주소, 위치만 내보낸다
    if (op === "config") {
      const wc = await loadWidget(u.searchParams.get("ws") ?? "", u.searchParams.get("w") ?? "");
      // 첫 설치 화면이 "붙었어요"로 바뀌는 신호: 처음 닿은 config 요청 시각만 남긴다(이미 있으면 0행이라 값은 그대로)
      // ponytail: 누구의 요청이든 표시한다. 사이트가 맞는지(Origin)까지는 보지 않는다. 필요하면 허용 도메인과 대조
      after(() => { void db().from("widgets").update({ first_seen_at: new Date().toISOString() }).eq("id", wc.widget.id).is("first_seen_at", null).then(() => null, () => null); });
      // 코어가 modules 를 같이 보내면(JSON, 없어도 된다) 코어와 모듈을 마지막으로 본 때를 갱신한다
      after(() => { void reportInstall(wc.widget.id, u.searchParams.get("modules")).catch(() => null); });
      const t = widgetTheme(wc);
      const g = t.logo?.light;
      // 런처 이름은 위젯 언어대로(auto 는 요청한 브라우저의 Accept-Language). 캐시도 언어별로 나눈다
      const L = widgetLocale(siteOf(wc), req.headers.get("accept-language"));
      return Response.json(
        { color: t.color?.primary ?? null, logo: g && /^https?:\/\//.test(g) ? g : null, launcher: t.launcher, label: tr(L, "widget.launcher.label"), close: tr(L, "common.close"), faq: wc.widget.faq ?? [], privacyUrl: wc.widget.privacy_url ?? null, introTitle: wc.widget.intro_title ?? null, introBody: wc.widget.intro_body ?? null },
        { headers: { "Access-Control-Allow-Origin": "*", "Vary": "Accept-Language", "Vercel-Cache-Tag": widgetCacheTags(wc.workspace.slug, wc.widget.key), "Cache-Control": "public, max-age=30, s-maxage=60, stale-while-revalidate=300" } },
      );
    }
    // 임시 워크스페이스(tmp-) 계정 연결 띠: 미리보기 주소에서 온 요청에만 코드를 준다(claimBand). 캐시하지 않는다
    if (op === "claim") {
      const L = pickLocale(req.headers.get("accept-language"));
      return Response.json(await claimBand(u.searchParams.get("ws") ?? "", u.searchParams.get("w") ?? "", req.headers.get("origin"), L),
        { headers: { "Access-Control-Allow-Origin": "*", "Vary": "Origin, Accept-Language", "Cache-Control": "no-store" } });
    }
    // 동의 체크 그리기용 항목 이름(공개, 로그인 없음). 요청한 키의 이름만 내보낸다
    if (op === "consent-items") {
      const wc = await loadWidget(u.searchParams.get("ws") ?? "", u.searchParams.get("w") ?? "");
      const keys = (u.searchParams.get("keys") ?? "").split(",").slice(0, 10).map((x) => x.trim()).filter(Boolean);
      const items = (await Promise.all(keys.map(async (k) => { const it = await consentItemByKey(wc.workspace.id, k, wc.widget.id); return it && { key: k, name: it.name }; }))).filter(Boolean);
      return Response.json({ items }, { headers: { "Access-Control-Allow-Origin": "*", "Cache-Control": "public, max-age=30, s-maxage=60" } });
    }
    // 로그인 전 위젯이 읽는 사이트 값(공개, 로그인 없음). 소개, FAQ, 운영 시간, 테마는 페이지가 이미 내려 준다
    if (op === "site") {
      const wc = await loadWidget(u.searchParams.get("ws") ?? "", u.searchParams.get("w") ?? "");
      return Response.json({ contactFields: contactFields(wc.widget.contact_required, (siteOf(wc) as { contactNotify?: { channels?: string[] } }).contactNotify?.channels), adConsent: await widgetAdText(wc.workspace, wc.widget.id) },
        { headers: { "Cache-Control": "public, max-age=30, s-maxage=60" } });
    }
    const v = await authVisitor(req);
    if (op === "conversations") return Response.json({ conversations: await withTitles(v, await listMyConversations(v)) });
    if (op === "conversation") return Response.json(await myConversation(v, u.searchParams.get("id") ?? ""));
    throw new HttpError(404, "not_found");
  } catch (e) {
    return fail(e);
  }
}

async function POST_(req: Request, { params }: { params: Promise<{ op: string }> }) {
  try {
    const { op } = await params;
    // 설치 보고(sendBeacon, text/plain JSON): 방문자 인증 없이 받고 항상 204. 맞지 않는 Origin 은 기록하지 않는다
    if (op === "seen") {
      const text = await req.text();
      if (text.length <= 2048) {
        try {
          const j = JSON.parse(text) as Body;
          const wc = await loadWidget(String(j.ws ?? ""), String(j.w ?? ""));
          await reportSeen(wc.widget, wc.workspace.id, req, j.modules, j.ref);
        } catch { /* 보고는 조용히 버린다 */ }
      }
      return new Response(null, { status: 204 });
    }
    // 코어 수집(sendBeacon JSON, 항상 204). 모양과 규칙은 lib/collect.ts 머리 주석
    if (op === "collect") {
      const text = await req.text();
      if (text.length <= 32768) { // 방문 50건을 실은 batch 까지
        try {
          const j = JSON.parse(text) as Body;
          let wk = typeof j.w === "string" ? j.w : "";
          if (!wk) { // w 가 없으면 이 워크스페이스의 첫 사이트
            const ws0 = must(await db().from("workspaces").select("id").eq("slug", String(j.ws ?? "")).maybeSingle()) as { id: string } | null;
            const first = ws0 ? must(await db().from("widgets").select("key").eq("workspace_id", ws0.id).order("created_at").limit(1)) as { key: string }[] : [];
            wk = first[0]?.key ?? "";
          }
          const wc = await loadWidget(String(j.ws ?? ""), wk);
          let origin: string | null = null;
          try { const h = req.headers.get("origin") ?? req.headers.get("referer"); origin = h ? new URL(h).origin : null; } catch { origin = null; }
          const allowed = [...(wc.widget.allowed_origins ?? []), ...(wc.widget.favicon_origin ? [wc.widget.favicon_origin] : [])];
          await runCollect(dbDeps(wc.workspace.id, req.headers.get("user-agent") ?? "", wc.widget.id), { wsId: wc.workspace.id, secret: wc.widget.identity_secret, allowed }, origin, j);
        } catch (e) { console.error("collect", (e as Error).message); }
      }
      return new Response(null, { status: 204 });
    }
    const v = await authVisitor(req);
    const { b, files: upFiles } = await readBody(req);

    switch (op) {
      // 설문 제출: 응답 저장, 받은 문의 대화 생성(시작점 = 설문 id), 새 문의 알림
      case "form-submit":
        return Response.json(await submitForm(v, req, b));
      case "form-state":
        return Response.json(await getFormState(v, b));
      case "form-draft":
        return Response.json(await getDraft(v, b));
      case "form-draft-save":
        return Response.json(await saveDraft(v, b));
      // 입력 중 신호: 내 대화에서만, 운영자 채널로 상태만 보낸다
      case "typing": {
        const cv = str(b.conversation_id, 40);
        if (!cv || !/^[0-9a-f-]{36}$/.test(cv)) throw new HttpError(404, "conversation_not_found");
        const own = must(await db().from("conversations").select("contact_id").eq("id", cv).maybeSingle()) as { contact_id: string } | null;
        if (!own || own.contact_id !== v.contactId) throw new HttpError(404, "conversation_not_found");
        await broadcastTyping([`op:${v.workspace.id}`], { conversation_id: cv, who: "contact", on: b.on === true });
        return Response.json({ ok: true });
      }
      // 첨부 올리기와 읽기 주소: 로그인한 고객 본인의 대화에서만(남의 대화는 없는 대화와 같게 404)
      case "upload":
      case "attachment-url": {
        const conv = str(b.conversation_id, 40) ?? "";
        // 메시지 전체를 읽는 myConversation 대신 소유만 확인한다
        const own = /^[0-9a-f-]{36}$/i.test(conv) ? must(await db().from("conversations").select("contact_id").eq("id", conv).maybeSingle()) as { contact_id: string } | null : null;
        if (!own || own.contact_id !== v.contactId) throw new HttpError(404, "conversation_not_found");
        if (op === "upload") return Response.json({ attachments: await storeAttachments(v.workspace.id, conv, upFiles) });
        return Response.json({ url: await signForConversation(v.workspace.id, conv, b.path, b.thumb === true || b.thumb === "1") });
      }
      case "boot": {
        // 첫 메시지 때 로그인한 위젯: 코어 키를 이 사용자에 묶어 같은 고객으로 모은다
        await bindCoreKey(v.workspace.id, b.a, v.authUserId);
        // 설치된 사이트의 파비콘: 허용 도메인에서 뜬 위젯일 때만 응답 뒤에 받아 둔다
        const host = str(b.host, 500);
        let origin: string | null = null;
        try { origin = host ? new URL(host).origin : null; } catch { origin = null; }
        if (origin && originAllowed(origin, v.widget.allowed_origins ?? [])) {
          const w = v.widget, o = origin;
          after(() => refreshFavicon(w, o));
        }
        const user = b.user as { id?: string; email?: string; name?: string; hash?: string } | undefined;
        if (user?.id && user.hash && verifyIdentityHash(v.widget.identity_secret, String(user.id), String(user.hash))) {
          const email = user.email ? normIdentity("email", String(user.email))?.value ?? null : null;
          const r = await rpc<{ contact_id: string }>("cmd_contact_identify_external", {
            p_device: v.deviceId, p_external_id: String(user.id).slice(0, 200), p_email: email, p_name: str(user.name, 100),
          });
          v.contactId = r.contact_id;
          // quiry link: 사이트 로그인(identify)한 고객에 이 기기가 들고 온 링크 클릭을 붙인다
          const ws0 = v.workspace.id, c0 = r.contact_id, k0 = b.qlk;
          if (k0) after(() => attributeClicks(ws0, c0, k0, "identify"));
        }
        const [conversations, identities, contact, notifyOff] = await Promise.all([
          listMyConversations(v).then((c) => withTitles(v, c)),
          myIdentities(v),
          db().from("contacts").select("name").eq("id", v.contactId).single(),
          offList(v.contactId),
        ]);
        return Response.json({
          contactId: v.contactId,
          notifyOff,
          name: contact.data?.name ?? null,
          identities,
          conversations,
          workspace: { name: v.workspace.name, settings: { businessHours: (siteOf(v) as Body).businessHours ?? null } },
          site: { contactFields: contactFields(v.widget.contact_required, (siteOf(v) as { contactNotify?: { channels?: string[] } }).contactNotify?.channels), privacyUrl: v.widget.privacy_url ?? null, introTitle: v.widget.intro_title ?? null, introBody: v.widget.intro_body ?? null, adConsent: await widgetAdText(v.workspace, v.widget.id) },
          theme: widgetTheme(v),
        });
      }
      case "send": {
        // 위젯은 파일을 multipart 로 함께 보낸다(대화가 아직 없어도 보낼 수 있게). JSON 의 attachments 는 이미 올린 파일을 가리킬 때 쓴다
        let files = clientAttachments(b.attachments, v.workspace.id);
        if (!files) throw new HttpError(400, "bad_attachments");
        const text = str(b.body, 4000)?.trim() ?? "";
        const body = text || attachmentSummary([...files, ...(upFiles.length ? await draftAttachments(upFiles) : [])], isLocale(b.locale) ? b.locale : "ko");
        if (!body) throw new HttpError(400, "empty_body");
        const withLinks = async () => [...(await linkAttachments(text)), ...files!];
        // 같은 client key 로 이미 저장됐으면 다시 저장하지 않는다(다시 보내기 중복 방지)
        const ckey = keyOf(b.client_key);
        const dup = ckey ? await savedByKey(ckey, { contact: v.contactId }) : null;
        if (dup) return Response.json({ conversation_id: dup.conversation_id, message_id: dup.id, created: false });
        const since = new Date(Date.now() - 60_000).toISOString();
        const recent = await db().from("messages").select("id", { count: "exact", head: true })
          .eq("sender_contact_id", v.contactId).gte("created_at", since);
        if ((recent.count ?? 0) >= 10) throw new HttpError(429, "too_fast");
        if (!str(b.conversation_id, 40) && await conversationLimitReached(v.workspace)) throw new HttpError(403, "claimable_limit"); // 연결 전 임시 워크스페이스의 새 문의 한도
        const send = (conv: string | null, text: string, attachments: Attachment[] = []) => rpc<{ conversation_id: string; message_id: string; created: boolean }>("cmd_contact_send", {
          p_device: v.deviceId, p_widget: v.widget.id, p_conversation: conv,
          p_body: text, p_attachments: attachments, p_spot: str(b.spot, 60), p_page_url: str(b.page_url, 500), p_ip_key: ipKeyOf(req.headers),
        });
        // FAQ 를 누른 새 대화: 서버가 가진 질문과 답변(클라이언트 값은 안 믿는다)을 고객 질문과 자동응답 두 건으로 남겨 멤버가 맥락을 본다
        // faq 는 번호 하나나 번호 배열(고른 순서). 같은 FAQ 가 겹치면 한 번만 남긴다
        const faqIdx = Array.isArray(b.faq) ? b.faq.slice(0, 5) : [b.faq];
        const fqs = str(b.conversation_id, 40) ? [] : [...new Set(faqIdx.filter((x: unknown) => x !== null && x !== undefined && x !== "" && Number.isInteger(Number(x))).map(Number))].map((i) => v.widget.faq?.[i]).filter((x): x is NonNullable<typeof x> => !!x);
        const conv0 = str(b.conversation_id, 40);
        if (upFiles.length && conv0) { // 올리기 전에 대화 소유를 확인한다(남의 대화는 없는 대화와 같게 404)
          const own = must(await db().from("conversations").select("contact_id").eq("id", conv0).maybeSingle()) as { contact_id: string } | null;
          if (!own || own.contact_id !== v.contactId) throw new HttpError(404, "conversation_not_found");
          files = [...files, ...await storeAttachments(v.workspace.id, conv0, upFiles)];
        }
        let r;
        if (fqs.length) {
          // 질문마다 고객 질문(contact, a 없음) 다음 자동응답(bot, q 와 a)을 한 쌍으로 남긴다. bot 은 알림과 안 읽음 수를 바꾸지 않는다
          const pair = async (conv: string | null, f: { q: string; a: string }) => {
            const fp = faqPair(f);
            const r0 = await send(conv, fp.contact.body, fp.contact.attachments);
            await rpc("cmd_bot_reply", { p_device: v.deviceId, p_conversation: r0.conversation_id, p_body: fp.bot.body, p_attachments: fp.bot.attachments });
            return r0;
          };
          const first = await pair(null, fqs[0]);
          for (const f of fqs.slice(1)) await pair(first.conversation_id, f);
          if (upFiles.length) files = [...files, ...await storeAttachments(v.workspace.id, first.conversation_id, upFiles)];
          r = { ...(await send(first.conversation_id, body, await withLinks())), created: first.created };
        } else if (upFiles.length && !conv0) {
          // ponytail: 새 대화는 대화 번호가 있어야 올릴 수 있어, 먼저 평문 body 로 보내고 올린 뒤 첨부를 붙인다. 올리기가 실패하면 첨부 없는 메시지가 남는다(서명 업로드로 바꾸면 해소)
          r = await send(null, body, await linkAttachments(text));
          const stored = await storeAttachments(v.workspace.id, r.conversation_id, upFiles);
          const all = [...await linkAttachments(text), ...stored];
          must(await db().from("messages").update({ attachments: all }).eq("id", r.message_id));
          await rpc("emit_event", messageUpdatedArgs(v.workspace.id, v.contactId, r.conversation_id, r.message_id, all)); // message.created 는 첨부 없이 나갔으니 붙인 직후 알린다
        } else r = await send(conv0, body, await withLinks());
        if (ckey) await tagKey(r.message_id, ckey);
        if (r.created) await autoReplyIfClaimable(v.workspace, v.deviceId, r.conversation_id, (k) => tr(isLocale(b.locale) ? b.locale : "ko", k), (a) => rpc("cmd_bot_reply", a)).catch((e) => console.error("claimable auto reply", (e as Error).message));
        if (r.created && isLocale(b.locale)) await lead.setLocale(v.contactId, b.locale);
        // quiry link: 새 대화를 시작한 고객에 이 기기가 들고 온 링크 클릭을 붙인다
        if (r.created && b.qlk) { const ws0 = v.workspace.id, c0 = v.contactId, k0 = b.qlk, cv0 = r.conversation_id; after(() => attributeClicks(ws0, c0, k0, "conversation_start", { conversation_id: cv0 })); }
        return Response.json(r);
      }
      // /c/ 로 이어 주는 일회용 코드(10분, 한 번). 교환은 POST /api/c/handoff
      case "handoff":
        return Response.json({ code: await issueHandoff(v.workspace.id, v.contactId) });
      case "read":
        await rpc("cmd_contact_read", { p_device: v.deviceId, p_conversation: str(b.conversation_id, 40) });
        return Response.json({ ok: true });
      // 알림 연락처 카드의 "다음에 할게요". 값이 이미 있으면 서버가 아무것도 하지 않는다
      case "decline-notify":
        await rpc("cmd_contact_decline_notify", { p_device: v.deviceId, p_conversation: str(b.conversation_id, 40) });
        return Response.json({ ok: true });
      case "heartbeat":
        await rpc("device_heartbeat", { p_device: v.deviceId, p_conversation: str(b.conversation_id, 40), p_open: !!b.open });
        return Response.json({ ok: true });
      case "identity": {
        const id = normIdentity(String(b.kind), String(b.value ?? ""));
        if (!id) throw new HttpError(400, "invalid_identity");
        const r = await rpc<{ needs_verification: boolean; already_verified: boolean }>("cmd_contact_add_identity", {
          p_device: v.deviceId, p_kind: id.kind, p_value: id.value, p_name: str(b.name, 100), p_via: VIA.has(String(b.via)) ? String(b.via) : null,
        });
        if (isLocale(b.locale)) await lead.setLocale(v.contactId, b.locale);
        return Response.json({ ...r, kind: id.kind, value: id.value, identities: await myIdentities(v) });
      }
      // 연락처 카드: 이름, 이메일, 휴대폰을 한 번에. 필수 규칙(저장 값 OR 알림 채널 켜짐)은 서버가 다시 계산해 막는다
      case "contact-info": {
        const f = contactFields(v.widget.contact_required, (siteOf(v) as { contactNotify?: { channels?: string[] } }).contactNotify?.channels);
        const own = must(await db().from("contacts").select("name").eq("id", v.contactId).single()) as { name: string | null };
        const val = { name: str(b.name, 100)?.trim() ?? "", email: str(b.email, 200) ?? "", phone: str(b.phone, 40) ?? "" };
        const errs = checkFields(f, val, (k, x) => !!normIdentity(k, x), own.name && b.replace_name !== true ? ["name"] : []);
        if (Object.keys(errs).length) return Response.json({ error: "invalid_contact", fields: errs }, { status: 400 });
        const via = VIA.has(String(b.via)) ? String(b.via) : null;
        const replace = b.replace_name === true && !!val.name; // 연락처 수정 화면: 이미 있는 이름도 바꾼다
        if (replace) await lead.setName(v.contactId, val.name);
        let name: string | null = val.name && !own.name && !replace ? val.name : null;
        let r: { needs_verification: boolean; already_verified: boolean } | null = null;
        for (const k of ["email", "phone"] as const) {
          const id = val[k] ? normIdentity(k, val[k]) : null;
          if (!id) continue;
          r = await rpc<{ needs_verification: boolean; already_verified: boolean }>("cmd_contact_add_identity", { p_device: v.deviceId, p_kind: id.kind, p_value: id.value, p_name: name, p_via: via });
          name = null; // 이름은 첫 호출에서만 넣는다
        }
        if (name) await lead.setName(v.contactId, name, true);
        if (isLocale(b.locale)) await lead.setLocale(v.contactId, b.locale);
        // 광고 동의는 체크했고 이메일을 남긴 경우에만 기록한다(체크하지 않으면 기록이 생기지 않는다)
        if (val.email && normIdentity("email", val.email)) await grantWidgetAd(v.workspace, v.widget.id, v.contactId, b.ad === true, req.headers.get("user-agent") ?? "");
        return Response.json({ ...(r ?? { needs_verification: false, already_verified: false }), identities: await myIdentities(v) });
      }
      case "verify-start": {
        const id = normIdentity(String(b.kind), String(b.value ?? ""));
        if (!id) throw new HttpError(400, "invalid_identity");
        await startVerification(v, id.kind, id.value, req.headers.get("accept-language"));
        return Response.json({ ok: true, kind: id.kind, value: id.value });
      }
      case "verify": {
        const id = normIdentity(String(b.kind), String(b.value ?? ""));
        if (!id) throw new HttpError(400, "invalid_identity");
        await checkVerification(v, id.kind, id.value, String(b.code ?? ""));
        const r = await rpc<{ contact_id: string; merged: number }>("cmd_contact_verified", { p_device: v.deviceId, p_kind: id.kind, p_value: id.value, p_via: "recover" });
        v.contactId = r.contact_id;
        return Response.json({ contactId: r.contact_id, merged: r.merged, conversations: await withTitles(v, await listMyConversations(v)), identities: await myIdentities(v) });
      }
      case "open-link": {
        const r = await openByLinkKey(v, str(b.conversation_id, 40) ?? "", str(b.key, 1000) ?? "");
        if (r.status !== "opened") return Response.json(r);
        return Response.json({ ...r, contactId: v.contactId, conversations: await withTitles(v, await listMyConversations(v)), identities: await myIdentities(v), notifyOff: await offList(v.contactId) });
      }
      // 내 정보: 메일 또는 문자 채널 전체 켜고 끄기. 끈 때와 경로는 서버가 남긴다(콘솔 고객 상세, 활동)
      case "notify-pref": {
        const kind = String(b.kind);
        if (kind !== "email" && kind !== "phone") throw new HttpError(400, "invalid_identity");
        await setChannel(v.contactId, kind, !!b.notify, "widget");
        return Response.json({ identities: await myIdentities(v), notifyOff: await offList(v.contactId) });
      }
      // 내 정보: 문의 하나의 답변 알림 다시 받기와 끄기(내 문의만)
      case "notify-conv": {
        const cv = str(b.conversation_id, 40) ?? "";
        const own = /^[0-9a-f-]{36}$/i.test(cv) ? must(await db().from("conversations").select("contact_id").eq("id", cv).maybeSingle()) as { contact_id: string } | null : null;
        if (!own || own.contact_id !== v.contactId) throw new HttpError(404, "conversation_not_found");
        await (b.notify === false ? muteConversation(cv, "widget") : unmuteConversation(cv, "widget"));
        return Response.json({ notifyOff: await offList(v.contactId) });
      }
    }
    throw new HttpError(404, "not_found");
  } catch (e) {
    return fail(e instanceof UploadError ? new HttpError(e.status, e.code) : e);
  }
}

export const GET = logged("widget", GET_, (req) => /\/(conversations|conversation|config|site|consent-items|claim)$/.test(new URL(req.url).pathname));
export const POST = logged("widget", POST_, (req) => /\/(heartbeat|typing|read|collect|seen)$/.test(new URL(req.url).pathname));
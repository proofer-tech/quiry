import { HttpError, fail } from "@/lib/widget";
import { addEmail, authCustomer, dropPush, logout, myEmails, myPrefs, redeemHandoff, savePush, setEmailNotify, sendCode, verifyLogin, type DeviceRef } from "@/lib/customer";
import { drawer, getLastSeen, inbox, setLastSeen } from "@/lib/customer-inbox";
import { clearCookies, sessionCookies } from "@/lib/customer-core";
import { logged } from "@/lib/access-log";

export const dynamic = "force-dynamic";

type Body = Record<string, unknown>;
const str = (v: unknown, max = 200) => (typeof v === "string" ? v.slice(0, max) : "");
// 이 기기에서 쓴 위젯 방문자 토큰들. 로그인 때 연락처 이메일이 같은 문의만 계정에 합친다
const devicesOf = (v: unknown): DeviceRef[] => (Array.isArray(v) ? v : []).slice(0, 20).map((d) => ({ ws: str(d?.ws), w: str(d?.w), token: str(d?.token, 4000) })).filter((d) => d.ws && d.w && d.token);
const withCookies = (res: Response, cookies: string[]) => { for (const c of cookies) res.headers.append("Set-Cookie", c); return res; };
const secure = (req: Request) => new URL(req.url).protocol === "https:";

// 고객 계정 API(/c/ 앱용). 문의함: GET inbox?site=&view=unread, GET drawer, GET last, POST last-seen. 로그인 코드: POST login-code, login-verify. 세션: GET me, POST logout. 알림: POST email-notify, push-sub, push-unsub. 이메일 추가: POST email-code, email-verify
async function GET_(req: Request, { params }: { params: Promise<{ op: string }> }) {
  try {
    const { op } = await params;
    const s = await authCustomer(req);
    const u = new URL(req.url).searchParams;
    switch (op) {
      case "me": return Response.json({ emails: await myEmails(s), ...(await myPrefs(s)) });
      case "inbox": return Response.json({ conversations: await inbox(s, { site: u.get("site"), view: u.get("view") }) });
      case "drawer": return Response.json({ sites: await drawer(s) });
      case "last": return Response.json({ conversation_id: await getLastSeen(s) });
      default: throw new HttpError(404, "not_found");
    }
  } catch (e) { return fail(e); }
}

async function POST_(req: Request, { params }: { params: Promise<{ op: string }> }) {
  try {
    const { op } = await params;
    const b = ((await req.json().catch(() => ({}))) ?? {}) as Body;
    const lang = req.headers.get("accept-language");
    switch (op) {
      case "login-code":
        await sendCode(str(b.email), "login", null, lang);
        return Response.json({ ok: true });
      case "login-verify": {
        const r = await verifyLogin(str(b.email), str(b.code, 20), devicesOf(b.devices));
        return withCookies(Response.json({ ok: true, merged: r.merged }), sessionCookies(r.token, secure(req)));
      }
      case "handoff": {
        // 위젯에서 받은 일회용 코드로 세션을 연다. 실패하면 /c/ 는 첫 방문 화면으로 간다
        const r = await redeemHandoff(str(b.code, 20), str(b.ws, 40) || null);
        return withCookies(Response.json({ ok: true }), sessionCookies(r.token, secure(req)));
      }
      case "email-code":
        await sendCode(str(b.email), "add", (await authCustomer(req)).accountId, lang);
        return Response.json({ ok: true });
      case "email-verify": {
        const r = await addEmail(await authCustomer(req), str(b.email), str(b.code, 20), devicesOf(b.devices));
        return Response.json({ ok: true, ...r });
      }
      case "email-notify":
        await setEmailNotify(await authCustomer(req), b.on === true);
        return Response.json({ ok: true });
      case "push-sub":
        await savePush(await authCustomer(req), (b.subscription ?? {}) as object);
        return Response.json({ ok: true });
      case "push-unsub":
        await dropPush(await authCustomer(req));
        return Response.json({ ok: true });
      case "last-seen":
        await setLastSeen(await authCustomer(req), str(b.conversation_id, 40));
        return Response.json({ ok: true });
      case "logout": {
        // 쿠키가 없거나 이미 끝난 세션이어도 쿠키는 지운다
        const s = await authCustomer(req).catch(() => null);
        if (s) await logout(s);
        return withCookies(Response.json({ ok: true }), clearCookies(secure(req)));
      }
      default: throw new HttpError(404, "not_found");
    }
  } catch (e) { return fail(e); }
}

export const GET = logged("widget", GET_, (req) => /\/(inbox|drawer|last|me)$/.test(new URL(req.url).pathname));
export const POST = logged("widget", POST_);
// 로그인 뒤 화면의 제목 이름이 화면 언어를 따르는지: 계정 언어(ko, en) x Accept-Language(ko, en), 쿠키 없음. DB 불필요.
// 실행: npx -y tsx scripts/test-console-title-locale.cts
const assert = require("node:assert/strict");
type Row = Record<string, any>;
const stub = (path: string, over: Row) => { const p = require.resolve(path); require.cache[p] = { id: p, filename: p, loaded: true, exports: over } as never; };
require.extensions[".css"] = () => {};
const S = { host: "", al: "", acc: "ko", cookie: "", ws: [] as Row[] };
stub("server-only", {});
stub("next/navigation", { redirect: (u: string) => { throw new Error(`redirect ${u}`); }, useRouter: () => ({}), usePathname: () => "/", useSearchParams: () => new URLSearchParams() });
stub("next/headers", {
  cookies: async () => ({ get: (k: string) => (k === "q_locale" && S.cookie ? { value: S.cookie } : undefined), getAll: () => [] }),
  headers: async () => new Headers({ host: S.host, "accept-language": S.al }),
});
const q = (table: string) => {
  const rows = () => (table === "workspaces" ? S.ws : table === "accounts" ? [{ id: "u", email: "a@b.c", locale: S.acc }] : []);
  const b: any = new Proxy({}, { get: (_t, k) =>
    k === "then" ? (a: any, c: any) => Promise.resolve({ data: rows(), count: rows().length, error: null }).then(a, c)
      : k === "single" || k === "maybeSingle" ? async () => ({ data: rows()[0] ?? null, error: null }) : () => b });
  return b;
};
stub("../src/lib/db", { db: () => ({ from: q }), rpc: async () => [], must: (r: Row) => r.data });
stub("../src/lib/auth-user", { AuthUnavailable: class extends Error {}, resolveUser: async () => ({ id: "u", email: "a@b.c" }) });
stub("../src/lib/proxy-session", { serverAuthClient: () => ({}) });
stub("../src/lib/keep-free", { keepCandidates: async () => [] });
stub("../src/lib/avatar-sign", { signAvatar: async (a: unknown) => a });

(async () => {
  const root = require("../src/app/layout"), home = require("../src/app/console/page"), forbidden = require("../src/app/console/forbidden/page"), oauth = require("../src/app/api/oauth/authorize/page");
  const W = (slug: string) => ({ id: slug, slug, name: slug, theme: null, widgets: [], owner_account_id: "u", locked_at: null, keep_required_at: null });
  const sp = { searchParams: Promise.resolve({}) };
  // Next 가 루트 틀과 합치는 규칙: absolute 는 그대로, 문자열은 틀에 넣고, 없으면 기본값. og:site_name 은 화면 것이 이긴다
  const meta = async (page: Row) => {
    const r = await root.generateMetadata(), m = page.generateMetadata ? await page.generateMetadata(sp) : {};
    return [m.title?.absolute ?? (m.title ? r.title.template.replace("%s", m.title) : r.title.default), (m.openGraph ?? r.openGraph).siteName];
  };
  const KO: Row = { "chat.quiry.me": "콰이어리 문의", "form.quiry.me": "콰이어리 설문", "link.quiry.me": "콰이어리 링크", "send.quiry.me": "콰이어리 발송", "term.quiry.me": "콰이어리 약관과 동의", "lead.quiry.me": "콰이어리 고객", "quiry.me": "콰이어리" };
  for (const [host, ko] of Object.entries(KO)) for (const acc of ["ko", "en"]) for (const al of ["ko", "en"]) for (const cookie of ["", "ko", "en"]) {
    Object.assign(S, { host, acc, al: al === "ko" ? "ko-KR,ko;q=0.9" : "en-US,en", cookie, ws: [W("a"), W("b")] });
    const at = `${host} 계정 ${acc} 브라우저 ${al} 쿠키 ${cookie || "없음"}`;
    const L = cookie || al, brand = L === "en" ? "quiry" : ko;
    assert.equal((await home.default(sp)).props.lang, L, at);
    assert.deepEqual(await meta(home), [`${L === "en" ? "Workspaces" : "워크스페이스"} - ${brand}`, brand], at);
    assert.equal((await forbidden.default()).props.locale, L, at);
    assert.deepEqual(await meta(forbidden), [brand, brand], at);
    assert.equal((await oauth.default(sp)).props.lang, L, at);
    assert.deepEqual(await meta(oauth), [brand, brand], at);
    if (host !== "quiry.me") continue;
    S.ws = [W("a")]; // 하나뿐이고 열려 있으면 포털. 본문이 계정 언어로 그려지므로 제목도 계정 언어
    assert.equal((await home.default(sp)).props.home, "/console", at);
    assert.deepEqual(await meta(home), acc === "en" ? ["quiry family - quiry", "quiry"] : ["패밀리 - 콰이어리", "콰이어리"], at);
  }
  console.log("test-console-title-locale ok");
})().catch((e) => { console.error(e); process.exit(1); });

import "server-only";
import { db, must } from "./db";
import { t, type Locale } from "./i18n";
import { COL_ROLES, parseLocalTime, readAgree, readImport, isParseError, type ColInfo, type ColRole } from "./import-csv";
import { buildPlan, isConsented, isFail, type ConsentOp, type Op, type Plan, type PlanFail, type PlanProbe } from "./import";
import { adPlans, isConsentRole, isTermsName, type Answers, type ImportCan } from "./import-consent";
import { loadPlanTable } from "./plan-load";
import { planLimit } from "./plan-table";
import { servicesOn } from "./services-on";
import { kstToday } from "./term-public";

// 고객 가져오기의 질문과 숫자(계약 docs/import.md 3절). 파일과 답을 받아 화면에 줄 것(PlanView)과 반영할 계획을 함께 만든다.
// 콘솔과 MCP 가 이 함수 하나를 쓴다. 파일에서 알 수 있는 것은 묻지 않고, 답하지 않은 필수 질문은 ready: false 로 막는다.

export type ImportFrom = "lead" | "term" | "set";
export type Question = {
  id: string; required: boolean; count: number | null; text: string;
  options: { value: string; label: string; hint?: string; count?: number }[];
  answer: string | null;
};
// null 은 답을 기다리는 숫자
export type Numbers = {
  contacts: number; new: number; existing: number;
  consents_saved: number | null; consents_existing: number | null;
  ad_mail: number | null; ad_sms: number | null; opted_out: number | null; terms: number | null;
  items_new: string[]; texts_new: number; tags_new: number; tag_names: string[]; fields_new: string[];
  mail_off: number; old_consents: number | null;
  total_after: number; skipped: number; no_consent: number;
};
// 계약의 PlanView 에서 token, expires_at 을 뺀 것. 그 둘은 계획을 저장하는 쪽이 붙인다
export type PlanView = {
  file: { name: string; rows: number; stibee: boolean };
  columns: { i: number; header: string; example: string; to: string; to_label: string; choices: { value: string; label: string }[]; dest: string; dests: { value: string; label: string }[] }[];
  found: string[]; // "파일에서 찾은 정보" 줄에 적을 이름
  questions: Question[];
  left: number; ready: boolean; nothing_to_save: boolean;
  numbers: Numbers;
  pending: (keyof Numbers)[]; // 답을 기다려 null 이지만 줄은 보여야 하는 숫자("-")
  skipped: { row: number; reason: string }[];
  no_consent: { row: number; reason: string }[];
  unread: { row: number; reason: string }[];
  notices: { code: "no_term_permission" | "term_off" | "consents_dropped"; text: string }[];
  limit: { over: boolean; after: number; max: number | null; consented_only: { contacts: number; after: number } | null };
  errors: { field: string; code: string; text: string }[];
};

const SHOWN = 200;
// 다른 열을 보태기만 하는 자리. "찾은 정보" 줄에 적지 않는다
const SUPPORT = new Set(["send_mail_off_at", "consent_status", "consent_at", "consent_version", "ad_at", "ad_off_at", "terms_at", "consent_at_for", "consent_ip", "consent_path", "reason"]);
const TWO_YEARS = 2 * 365.25 * 86400_000;

// 답은 화면과 MCP 가 보내는 값이라 아는 모양만 남긴다
export function cleanAnswers(raw: unknown): Answers {
  const o = (x: unknown): Record<string, unknown> => (x && typeof x === "object" && !Array.isArray(x) ? (x as Record<string, unknown>) : {});
  const r = o(raw), out: Answers = {};
  const one = <T extends string>(v: unknown, list: readonly T[]) => (list.includes(v as T) ? (v as T) : undefined);
  if (typeof r.site === "string") out.site = r.site.slice(0, 40);
  out.enable_term = one(r.enable_term, ["on", "skip"]);
  out.stibee_mail = one(r.stibee_mail, ["on", "off"]);
  out.ad_channel = one(r.ad_channel, ["mail", "sms", "both"]);
  out.no_date = one(r.no_date, ["join", "drop"]);
  out.terms = one(r.terms, ["text", "none"]);
  if (Array.isArray(r.terms_texts)) out.terms_texts = r.terms_texts.slice(0, 20).map((x) => {
    const p = o(x);
    return { body: typeof p.body === "string" ? p.body.slice(0, 100_000) : "", effective_on: typeof p.effective_on === "string" ? p.effective_on.slice(0, 10) : "" };
  });
  out.extra = Object.fromEntries(Object.entries(o(r.extra)).filter(([, v]) => v === "field" || v === "memo" || v === "skip" || (typeof v === "string" && /^field:[\w-]{1,40}$/.test(v)))) as Answers["extra"];
  out.columns = Object.fromEntries(Object.entries(o(r.columns)).filter(([k, v]) => /^\d{1,4}$/.test(k) && (COL_ROLES as readonly unknown[]).includes(v))) as Record<string, string>;
  out.consented_only = r.consented_only === true;
  return out;
}

const isDay = (s: string) => /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(`${s}T00:00:00Z`)) && new Date(`${s}T00:00:00Z`).toISOString().slice(0, 10) === s;
// 한국어 조사 은/는. 영어 사전의 문장에는 {josa} 자리가 없다
const josaKey = (word: string) => {
  const c = word.charCodeAt(word.length - 1) - 0xac00;
  return c < 0 || c > 11171 ? "josa.either" : c % 28 ? "josa.closed" : "josa.open";
};
const longDay = (L: Locale, day: string) => new Intl.DateTimeFormat(L === "en" ? "en-US" : "ko-KR", { timeZone: "UTC", year: "numeric", month: "long", day: "numeric" }).format(new Date(`${day}T00:00:00Z`));

type Site = { id: string; name: string | null; display_name: string | null };
type Ws = { plan: string; plan_override: unknown; settings: Record<string, unknown> | null; workspace_app_packs?: { pack: string }[] };

export async function askImport(a: {
  ws: string; text: string; name?: string; L: Locale; tz?: string; answers?: unknown; can: ImportCan; from?: ImportFrom; site?: string | null;
}): Promise<{ plan: Plan; view: PlanView } | PlanFail> {
  const { ws, text, L, can } = a, tz = a.tz ?? "Asia/Seoul", from = a.from ?? "lead";
  const T = (k: string, v?: Record<string, string | number>) => t(L, `import.ask.${k}`, v);
  const ans = cleanAnswers(a.answers);
  const file = readImport("contacts", text, ans.columns);
  if (isParseError(file)) return { error: file.error, message: t(L, `import.err.${file.error}`, { columns: file.columns ?? "", limit: String(file.limit ?? "") }) };
  // 열 바꾸기를 하기 전에 알아본 자리. 열 표의 "알아본 기본 자리"다
  const auto = Object.keys(ans.columns ?? {}).length ? readImport("contacts", text) : file;
  const autoRole = (i: number): ColRole => (isParseError(auto) ? file : auto).columns.find((c) => c.i === i)?.role ?? "extra";
  await loadPlanTable();
  const [sites, wsRow] = await Promise.all([
    db().from("widgets").select("id,name,display_name").eq("workspace_id", ws).order("created_at").order("id").then((r) => must(r) as Site[]),
    db().from("workspaces").select("plan,plan_override,settings,workspace_app_packs(pack)").eq("id", ws).limit(1).then((r) => (must(r) as Ws[])[0]),
  ]);

  // ---- 무엇을 물어야 하는지 ----
  const roles = file.columns.map((c) => c.role);
  // 템플릿에는 동의 열이 늘 있어서 열이 아니라 값을 본다
  const hasConsent = file.columns.some((c) => isConsentRole(c.role) && [...file.cells.values()].some((cells) => !!(cells[c.i] ?? "").trim()));
  const given = from === "term" ? a.site ?? ans.site : ans.site;
  const chosen = sites.some((s) => s.id === given) ? given! : null;
  const askSite = from !== "term" && sites.length > 1 && !("site" in file.cols);
  const site = chosen ?? (sites.length === 1 ? sites[0].id : null);
  const consentish = hasConsent || from === "term";
  const termOff = !servicesOn(wsRow?.settings).term;
  const askEnable = consentish && termOff && can.term && can.settings;
  const dropped = !consentish ? null : !can.term ? "no_term_permission" as const : termOff && !can.settings ? "term_off" as const : termOff && ans.enable_term === "skip" ? "consents_dropped" as const : null;
  const askStibee = !!file.stibee && !("send_mail" in file.cols);
  const mailOffFile = askStibee && ans.stibee_mail === "off";
  const unknownAd = adPlans(file.columns.filter((c) => isConsentRole(c.role)), undefined);
  const loose = unknownAd.unknown ? unknownAd.ads.at(-1)! : null;
  const joined = file.columns.find((c) => c.role === "joined_at");

  // ---- 계획 ----
  const today = kstToday(new Date());
  const pasted = ans.terms === "text" ? ans.terms_texts ?? [] : [];
  const usable = pasted.filter((p) => p.body.trim() && isDay(p.effective_on));
  // 답이 없는 질문은 가장 그럴듯한 값으로 가정해 대상 수를 센다. 그 답에 달린 숫자는 null 로 내고 ready 로 막는다
  let probe: PlanProbe | undefined;
  const plan = await buildPlan(ws, "contacts", text, L, a.name ?? "", tz, {
    can, probe: (p) => { probe = p; },
    answers: {
      ...ans,
      site: site ?? (askSite ? sites[0].id : undefined),
      enable_term: ans.enable_term ?? "on",
      stibee_mail: ans.stibee_mail ?? "on",
      ad_channel: ans.ad_channel ?? "mail",
      no_date: mailOffFile ? "drop" : ans.no_date ?? (joined ? "join" : "drop"),
      terms: usable.length ? "text" : "none",
      terms_texts: usable,
    },
  });
  if (isFail(plan)) return plan;
  const P = probe!;
  const ops = plan.chunks.flat().filter((o): o is Extract<Op, { t: "c_new" | "c_upd" | "c_same" }> => o.t === "c_new" || o.t === "c_upd" || o.t === "c_same");
  const consentsOf = (o: Op): ConsentOp[] => (o.t === "c_new" || o.t === "c_upd" ? o.consents ?? [] : []);
  const info = new Map<string, { key: string | null; terms: boolean }>();
  const itemOf = (c: ConsentOp) => {
    const ref = c.item_id ?? c.item_ref!;
    return info.get(ref) ?? info.set(ref, P.itemInfo(ref)).get(ref)!;
  };

  // ---- 사람 수 ----
  const cellsOf = (row: number) => file.cells.get(row) ?? [];
  const cell = (row: number, c: ColInfo | undefined) => (c ? (cellsOf(row)[c.i] ?? "").trim() : "");
  const people = (test: (row: number) => boolean) => new Set([...P.person].filter(([row]) => test(row)).map(([, who]) => who)).size;
  const everyone = people(() => true);
  // 상태가 동의로 남는 동의(이력으로만 남는 것과, 같은 파일의 더 늦은 철회가 이긴 것은 뺀다)
  const granted = (o: Op, is: (i: { key: string | null; terms: boolean }) => boolean) => consentsOf(o).some((c) => c.kind === "granted" && !c.history_only && is(itemOf(c))
    && !consentsOf(o).some((w) => w.kind === "withdrawn" && (w.item_id ?? w.item_ref) === (c.item_id ?? c.item_ref) && w.at > c.at));
  const countOps = (test: (o: Op) => boolean) => ops.filter(test).length;
  const consentPeople = new Set([...ops.filter((o) => consentsOf(o).length).map((o) => (o.t === "c_new" ? o.ref : o.id)), ...[...P.person].filter(([row]) => P.noDate.has(row)).map(([, who]) => who)]).size;
  const nAd = loose ? people((row) => (loose.st ? readAgree(cell(row, loose.st)) === "yes" : !!cell(row, loose.on))) : 0;
  const adValue = loose?.st ? [...P.person.keys()].map((row) => cell(row, loose.st)).find((v) => readAgree(v) === "yes") ?? "" : "";
  const nNoDate = people((row) => P.noDate.has(row));
  const nJoin = people((row) => {
    const at = P.noDate.has(row) ? parseLocalTime(cell(row, joined), tz) : null;
    return !!at && Date.parse(at) <= Date.now();
  });
  const termsCols = file.columns.filter((c) => c.role === "terms" || c.role === "terms_at");
  const nTerms = people((row) => termsCols.some((c) => (c.role === "terms" ? readAgree(cell(row, c)) === "yes" : !!cell(row, c))))
    || countOps((o) => consentsOf(o).some((c) => itemOf(c).terms));

  // ---- 질문 ----
  const questions: Question[] = [];
  const ask = (q: Omit<Question, "required"> & { required?: boolean }) => questions.push({ required: true, ...q });
  const opt = (value: string, label: string, hint?: string, count?: number) => ({ value, label, ...(hint ? { hint } : {}), ...(count === undefined ? {} : { count }) });
  if (askEnable) ask({ id: "enable_term", count: consentPeople, text: T("q.enable_term"), options: [opt("on", T("enable.on")), opt("skip", T("enable.skip"))], answer: ans.enable_term ?? null });
  if (askSite) ask({ id: "site", count: everyone, text: T("q.site"), options: sites.map((s) => opt(s.id, s.display_name || s.name || s.id)), answer: chosen });
  // 넣을 자리를 모르는 열. 스티비의 구독 해지 사유는 늘 메모라 묻지 않는다
  for (const x of P.xcols) {
    // 알아본 열을 사람이 열 표에서 옮긴 것은 표에서 이미 답했다
    if (x.def || file.stibee?.memo.has(x.i) || ((autoRole(x.i) !== "extra" || P.defs.some((d) => d.name.toLowerCase() === x.h.toLowerCase())) && ans.columns?.[x.i] === "extra" && ans.extra?.[x.h])) continue;
    const answer = ans.extra?.[x.h] ?? null;
    ask({ id: `extra:${x.h}`, count: people((row) => !!(cellsOf(row)[x.i] ?? "").trim()), text: T("q.extra", { name: x.h, josa: T(josaKey(x.h)) }), options: [
      ...(x.h.length <= 40 ? [opt("field", T("extra.field"), T("extra.field.hint", { name: x.h }))] : []),
      opt("memo", T("extra.memo")), opt("skip", T("extra.skip")),
    ], answer });
  }
  if (askStibee) ask({ id: "stibee_mail", count: everyone, text: T("q.stibee_mail"), options: [opt("on", T("sub.on"), T("sub.on.hint")), opt("off", T("sub.off"), T("sub.off.hint"))], answer: ans.stibee_mail ?? null });
  if (!dropped) {
    if (nAd) ask({ id: "ad_channel", count: nAd, text: adValue ? T("q.ad_channel", { n: nAd, v: adValue }) : T("q.ad_channel.dated", { n: nAd }), options: (["mail", "sms", "both"] as const).map((v) => opt(v, T(`channel.${v}`))), answer: ans.ad_channel ?? null });
    if (nNoDate && !mailOffFile) {
      const date = T(file.stibee ? "subscribed" : "joined");
      ask({ id: "no_date", count: nNoDate, text: T("q.no_date", { n: nNoDate }), options: [
        ...(joined ? [opt("join", T("date.join", { date }), T(nJoin === nNoDate ? "date.join.all" : "date.join.some", { n: nNoDate, k: nJoin, date }), nJoin)] : []),
        opt("drop", T("date.drop"), T("date.drop.hint", { n: nNoDate })),
      ], answer: ans.no_date === "join" && !joined ? null : ans.no_date ?? null });
    }
    if (from === "term" || nTerms) ask({ id: "terms", required: from === "term", count: nTerms || everyone, text: T("q.terms"),
      options: [opt("text", T("terms.text")), opt("none", T("terms.none"), T("terms.none.hint"))], answer: ans.terms === "none" || (ans.terms === "text" && pasted.length && usable.length === pasted.length) ? ans.terms : null });
  }
  // ---- 문구 날짜 ----
  const errors: PlanView["errors"] = [];
  const fail = (i: number, key: string, code: string, v?: Record<string, string>) => errors.push({ field: `terms_texts.${i}.${key}`, code, text: T(`err.${code}`, v) });
  if (pasted.length && !dropped) {
    // 이 가져오기가 문구를 넣는 이용약관 항목: 파일의 동의가 가리키는 것과 고른 사이트의 것
    const items = must(await db().from("consent_items").select("id,name,widget_id").eq("workspace_id", ws)) as { id: string; name: string; widget_id: string }[];
    const used = new Set(ops.flatMap(consentsOf).map((c) => c.item_id));
    const ids = items.filter((i) => isTermsName(i.name) && (used.has(i.id) || i.widget_id === site)).map((i) => i.id);
    const texts = ids.length ? must(await db().from("consent_texts").select("item_id,effective_on,body").eq("workspace_id", ws).in("item_id", ids).not("published_at", "is", null)) as { item_id: string; effective_on: string; body: string }[] : [];
    pasted.forEach((p, i) => {
      if (!p.body.trim() || !isDay(p.effective_on)) return fail(i, !p.body.trim() ? "body" : "effective_on", "terms_text_incomplete");
      // 항목마다 가장 늦은 시행일보다 앞서야 한다. 이미 있는 같은 문구는 날짜를 따지지 않고 그대로 쓴다.
      // 여러 항목에 걸리면 그중 가장 이른 날짜를 알려야 그보다 앞선 날짜가 모두를 통과한다
      const late = ids.flatMap((id) => {
        const mine = texts.filter((x) => x.item_id === id);
        const max = mine.map((x) => x.effective_on).sort().at(-1);
        return max && p.effective_on >= max && !mine.some((x) => x.effective_on === p.effective_on && x.body === p.body) ? [max] : [];
      }).sort()[0];
      if (p.effective_on > today) fail(i, "effective_on", "terms_date_future");
      else if (late) fail(i, "effective_on", "terms_date_not_before_current", { date: longDay(L, late) });
    });
  }

  // ---- 숫자 ----
  const unanswered = (id: string) => questions.some((q) => q.id === id && q.answer === null);
  const waitTerm = unanswered("enable_term");
  const wait = !dropped && (waitTerm || unanswered("ad_channel") || unanswered("no_date") || unanswered("stibee_mail") || (unanswered("site") && hasConsent));
  const w = <V,>(v: V) => (wait ? null : v);
  const nNew = countOps((o) => o.t === "c_new"), existing = ops.length - nNew;
  const all = ops.flatMap(consentsOf);
  const fresh = all.filter((c) => !P.existing.has(c));
  const saved = fresh.filter((c) => c.kind === "granted").length;
  const old = countOps((o) => consentsOf(o).some((c) => c.kind === "granted" && !c.history_only && /^marketing_/.test(itemOf(c).key ?? "") && Date.now() - Date.parse(c.at) > TWO_YEARS));
  const current = (await db().from("contacts").select("id", { count: "exact", head: true }).eq("workspace_id", ws).is("merged_into", null).is("deleted_at", null).eq("draft", false));
  if (current.error) throw current.error;
  const have = current.count ?? 0;
  const max = wsRow ? planLimit(wsRow, "contact_limit") : null;
  const over = max !== null && have + nNew > max;
  const fields = [...new Set(ops.flatMap((o) => ("fields" in o ? Object.keys(o.fields ?? {}) : [])).filter((k) => k.startsWith("n:")).map((k) => k.slice(2)))];
  const noConsent = people((row) => P.noConsent.has(row));
  // 이 파일로 발송 메일이 꺼지는 고객은 광고 메일을 받지 않는다(그 광고 메일 동의는 이력으로만 저장한다)
  const offPeople = new Set([...P.person].filter(([row]) => P.mailOff.has(row)).map(([, who]) => who));
  const adMail = countOps((o) => !offPeople.has(o.t === "c_new" ? o.ref : (o as { id: string }).id) && granted(o, (i) => i.key === "marketing_email"));
  const summary = plan.summary.contact!;
  const numbers: Numbers = {
    contacts: ops.length, new: nNew, existing,
    consents_saved: w(saved), consents_existing: w(all.length - fresh.length),
    ad_mail: w(adMail), ad_sms: w(countOps((o) => granted(o, (i) => i.key === "marketing_sms"))),
    opted_out: w(plan.consent!.opted_out), terms: waitTerm ? null : countOps((o) => granted(o, (i) => i.terms)),
    items_new: unanswered("site") ? [] : plan.consent!.items_new, texts_new: plan.consent!.texts_new,
    tags_new: summary.new_tags, tag_names: summary.new_tag_names, fields_new: fields,
    mail_off: offPeople.size, old_consents: w(old),
    total_after: have + nNew, skipped: plan.skips.length, no_consent: noConsent,
  };

  // 답에 달린 숫자 중 가정한 답으로 셌을 때 0 이 아닌 것. 화면은 이 줄을 "-" 로 보인다
  const assumed = {
    consents_saved: saved, consents_existing: all.length - fresh.length,
    ad_mail: adMail, ad_sms: countOps((o) => granted(o, (i) => i.key === "marketing_sms")),
    opted_out: plan.consent!.opted_out, terms: countOps((o) => granted(o, (i) => i.terms)), old_consents: old,
  };
  const pending = (Object.keys(assumed) as (keyof typeof assumed)[]).filter((k) => numbers[k] === null && assumed[k] > 0);

  // 한도를 넘을 때: 동의한 고객만 가져오면 들어가는지
  let consentedOnly: PlanView["limit"]["consented_only"] = null;
  if (over && !wait) {
    const kept = ops.filter(isConsented);
    const after = have + kept.filter((o) => o.t === "c_new").length;
    if (kept.some((o) => o.t === "c_new") && after <= max!) consentedOnly = { contacts: kept.length, after };
  }

  // 저장할 것: 새 고객, 바뀌는 값, 새 동의(철회 포함), 새 문구
  const changes = (o: Op) => o.t === "c_new" || (o.t === "c_upd" && (!!(o.name || o.memo || o.external_id || o.emails.length || o.phones.length || o.tags?.length || o.sites?.length || o.mail_off || Object.keys(o.fields ?? {}).length) || consentsOf(o).some((c) => !P.existing.has(c))));
  const nothing = !ops.some(changes) && !plan.consent!.texts_new;

  // ---- 열 ----
  const choices = COL_ROLES.filter((r) => r !== "consent_at_for" && r !== "reason").map((r) => ({ value: r as string, label: T(`col.${r}`) }));
  const toLabel = (c: ColInfo): { to: ColRole; to_label: string } => {
    const x = P.xcols.find((y) => y.i === c.i);
    if (x) return { to: "extra", to_label: x.def ? T("to.field", { name: x.def.name }) : T(`to.${x.to}`) };
    if (file.stibee?.memo.has(c.i)) return { to: c.role, to_label: T("to.memo_append") };
    if (c.role === "extra") return { to: c.role, to_label: T("to.skip") };
    return { to: c.role, to_label: c.role === "consent_at_for" ? T("col.consent_at_for", { item: c.item ?? "" }) : c.role === "joined_at" && file.stibee ? T("subscribed") : T(`col.${c.role}`) };
  };
  // 화면의 열 표: 알아본 기본 자리, 새 추가 필드, 이미 있는 추가 필드, 고객 메모, 가져오지 않기(번호 13)
  const roleLabel = (c: ColInfo, role: ColRole) => role === "consent_at_for" ? T("col.consent_at_for", { item: c.item ?? "" }) : role === "joined_at" && file.stibee ? T("subscribed") : T(`col.${role}`);
  const destOf = (c: ColInfo): { dest: string; dests: { value: string; label: string }[] } => {
    const x = P.xcols.find((y) => y.i === c.i), base = autoRole(c.i);
    const dest = x ? (x.def ? `field:${x.def.id}` : x.to === "new_field" ? "new" : x.to === "memo_append" ? "memo" : "skip")
      : file.stibee?.memo.has(c.i) ? "memo" : c.role === "extra" ? "skip" : c.role;
    const taken = new Set(P.xcols.flatMap((y) => (y.i !== c.i && y.def ? [y.def.id] : [])));
    return { dest, dests: [
      // 알아본 자리가 없는데 고객 열로 옮겨 둔 것(MCP 의 columns)은 지금 자리를 그대로 보인다
      ...[...new Set([base, c.role])].filter((r) => r !== "extra").map((r) => ({ value: r as string, label: roleLabel(c, r) })),
      ...(c.header.length <= 40 && !P.defs.some((d) => d.name.toLowerCase() === c.header.toLowerCase()) ? [{ value: "new", label: T("to.new_field") }] : []),
      ...P.defs.filter((d) => !taken.has(d.id) || dest === `field:${d.id}`).map((d) => ({ value: `field:${d.id}`, label: d.name })),
      { value: "memo", label: T("col.memo") }, { value: "skip", label: T("extra.skip") },
    ].filter((d, i, all) => all.findIndex((y) => y.value === d.value) === i) };
  };
  const columns = file.columns.map((c) => {
    const to = toLabel(c);
    return { i: c.i, header: c.header, example: c.example, ...to, choices: c.role === "consent_at_for" || c.role === "reason" ? [{ value: c.role, label: to.to_label }, ...choices] : choices, ...destOf(c) };
  });
  // 찾은 정보: 메모와 건너뛰는 열, 날짜와 증빙을 보태는 열, 아래 질문으로 묻는 열은 적지 않는다
  const asked = new Set(questions.map((q) => q.id));
  const found = [...new Set(columns.filter((c) => !asked.has(`extra:${c.header}`) && c.dest !== "memo" && c.dest !== "skip" && !SUPPORT.has(c.dest))
    .map((c) => (c.dest === "new" ? c.header : c.dests.find((d) => d.value === c.dest)!.label)))];

  const left = questions.filter((q) => q.required && q.answer === null).length;
  const view: PlanView = {
    file: { name: a.name ?? "", rows: file.rows.length, stibee: !!file.stibee },
    columns, found, questions, left,
    ready: left === 0 && !errors.length && !over && !nothing,
    nothing_to_save: nothing, numbers, pending,
    skipped: plan.skips.slice(0, SHOWN).map((s) => ({ row: s.row, reason: s.reason })),
    no_consent: plan.consent!.no_consent.slice(0, SHOWN),
    unread: plan.unread!.slice(0, SHOWN),
    notices: dropped ? [{ code: dropped, text: T(`notice.${dropped}`) }] : [],
    limit: { over, after: have + nNew, max, consented_only: consentedOnly },
    errors,
  };
  return { plan, view };
}

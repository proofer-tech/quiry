import "server-only";
import { isIP } from "node:net";
import { db, must } from "./db";
import { t, type Locale } from "./i18n";
import { adChannelOf, parseLocalTime, readAgree, type Agree, type Channel, type ColInfo, type ParsedFile, type ParsedRow } from "./import-csv";
import { batches } from "./import-match";
import { servicesOn } from "./services-on";
import { kstToday } from "./term-public";
import { versionName } from "./term-version";
import type { ConsentOp, MailOff, Op } from "./import";

// 가져오기의 동의 해석(계약 docs/import.md 2절): 줄마다 여러 동의를 읽어 항목, 시각, 버전, 증빙을 정하고, 없는 항목과 붙여넣은 문구를 만들 목록(setup)으로 모은다.
// 동의를 넣을 수 없는 줄은 동의만 빼고 이유를 돌려준다. 고객은 그대로 가져온다.

// 질문의 답. 콘솔과 MCP 가 같은 모양을 쓴다
export type Answers = {
  site?: string;
  enable_term?: "on" | "skip";
  stibee_mail?: "on" | "off";
  ad_channel?: Channel;
  no_date?: "join" | "drop";
  terms?: "text" | "none";
  terms_texts?: { body: string; effective_on: string }[];
  extra?: Record<string, "field" | "memo" | "skip" | `field:${string}`>; // field:<id> 는 이미 있는 추가 필드(열 바꾸기 표)
  columns?: Record<string, string>;
  consented_only?: boolean;
};
// term: 약관과 동의를 쓸 권한(term.write), settings: 서비스를 켤 권한(workspace.settings). 주지 않으면 없는 것으로 본다
export type ImportCan = { term: boolean; settings: boolean };
export type Dropped = "no_term_permission" | "term_off"; // 파일의 동의를 통째로 뺀 이유
export type SetupOp = { t: "setup"; items: { ref: string; widget_id: string; template_key: string | null; name: string }[]; texts: { ref: string; item: string; effective_on: string; body: string }[] };
// reasons: 동의를 뺀 이유. dropped: 권한이나 서비스 때문에 뺀 동의가 있었는지. no_date: 동의했지만 날짜가 빈 것이 있는지
export type RowConsent = { consents: ConsentOp[]; reasons: string[]; dropped: boolean; no_date: boolean; mail_off?: MailOff };

type AdKey = "marketing_email" | "marketing_sms";
// 템플릿 항목을 새로 만들 때의 이름. DB 의 consent_seed_widget 과 같다
const AD_NAME: Record<AdKey, string> = { marketing_email: "이메일 광고성 정보 수신", marketing_sms: "문자 광고성 정보 수신" };
const AD_KEY = { mail: "marketing_email", sms: "marketing_sms" } as const;
const TERMS = "이용약관";
const ROLES = new Set(["ad", "ad_at", "ad_off_at", "terms", "terms_at", "consent_at_for", "consent_item", "consent_status", "consent_at", "consent_version"]);
const nrm = (s: string) => s.normalize("NFC").toLowerCase().replace(/\s+/g, "");
export const isConsentRole = (role: string) => ROLES.has(role);
export const isTermsName = (name: string) => nrm(name) === nrm(TERMS);

type Item = { id: string; name: string; template_key: string | null; widget_id: string };
type Text = { id?: string; ref?: string; version: string; effective_on: string; seq: number; body: string };
type Slot = { id?: string; ref?: string; site: string; key: string | null; name: string; texts: Text[] };
// ad: 광고 항목의 채널(null 은 모르는 채널), 광고가 아니면 undefined
type Want = { key?: AdKey; name: string; ad?: Channel | null };
type Cell = { v: string; h: string };
type Read = { kind: "granted" | "withdrawn"; at: string; at_missing?: true; col?: string };

// 광고 열을 채널로 나눈다. 채널을 모르는 열은 답(ad_channel)을 따르고, 채널이 적힌 짝(동의일과 표시)이 있으면 그 채널로 읽는다
type AdPlan = { want: Want; st?: ColInfo; on?: ColInfo; off?: ColInfo };
export function adPlans(cols: ColInfo[], channel: Channel | undefined): { ads: AdPlan[]; unknown: boolean } {
  const of = (role: ColInfo["role"], ch: Channel | null) => cols.find((c) => c.role === role && (c.channel ?? null) === ch);
  const ads: AdPlan[] = [];
  const covers = (ch: "mail" | "sms") => channel === ch || channel === "both";
  for (const ch of ["mail", "sms"] as const) {
    const own = (r: "ad" | "ad_at" | "ad_off_at") => of(r, ch) ?? of(r, "both");
    const st = own("ad") ?? (covers(ch) || own("ad_at") || own("ad_off_at") ? of("ad", null) : undefined);
    const date = (r: "ad_at" | "ad_off_at") => own(r) ?? (st || covers(ch) ? of(r, null) : undefined);
    const on = date("ad_at"), off = date("ad_off_at");
    if (st || on || off) ads.push({ want: { key: AD_KEY[ch], name: AD_NAME[AD_KEY[ch]], ad: ch }, st, on, off });
  }
  const used = new Set(ads.flatMap((x) => [x.st?.i, x.on?.i, x.off?.i]));
  const loose = (r: "ad" | "ad_at" | "ad_off_at") => { const c = of(r, null); return c && !used.has(c.i) ? c : undefined; };
  const unknown = !!(loose("ad") || loose("ad_at") || loose("ad_off_at"));
  if (unknown) ads.push({ want: { name: "", ad: null }, st: loose("ad"), on: loose("ad_at"), off: loose("ad_off_at") });
  return { ads, unknown };
}

export async function loadConsentReader(a: { ws: string; file: ParsedFile; columns: ColInfo[]; L: Locale; tz: string; answers: Answers; can: ImportCan; fileSite: string | null; joinTerms?: boolean }) {
  const { ws, file, L, tz, answers } = a;
  const cols = a.columns.filter((c) => ROLES.has(c.role));
  const pasted = answers.terms === "text" ? answers.terms_texts ?? [] : [];
  const has = cols.length > 0 || pasted.length > 0;
  const [items, texts, wsRow] = has ? await Promise.all([
    db().from("consent_items").select("id,name,template_key,widget_id").eq("workspace_id", ws).order("created_at").order("id"),
    db().from("consent_texts").select("id,item_id,version,effective_on,seq,body").eq("workspace_id", ws).not("published_at", "is", null), // 초안에는 붙이지 않는다
    db().from("workspaces").select("settings").eq("id", ws).limit(1),
  ]).then((r) => [must(r[0]) as Item[], must(r[1]) as (Text & { id: string; item_id: string })[], (must(r[2]) as { settings: Record<string, unknown> | null }[])[0]] as const) : [[], [], undefined] as const;
  const termOn = servicesOn(wsRow?.settings).term || (answers.enable_term === "on" && a.can.settings);
  const dropped: Dropped | null = !has ? null : !a.can.term ? "no_term_permission" : !termOn ? "term_off" : null;

  const now = Date.now(), nowIso = new Date(now).toISOString();
  const slots = new Map<string, Slot>();

  // 항목은 그 사이트 안에서만 찾는다. 이름, template_key, 광고 이름의 채널 순이고 없으면 만들 항목(ref)이다
  function slotOf(site: string, w: Want): Slot {
    const mine = items.filter((i) => i.widget_id === site);
    const byKey = (k: string) => mine.find((i) => i.template_key === k);
    const key = w.key ?? (w.ad === "mail" || w.ad === "sms" ? AD_KEY[w.ad] : undefined);
    const it = (w.key ? undefined : mine.find((i) => nrm(i.name) === nrm(w.name)) ?? byKey(w.name.trim().toLowerCase()))
      ?? (key ? byKey(key) ?? mine.find((i) => nrm(i.name) === nrm(AD_NAME[key])) : undefined);
    const k = it ? it.id : `${site}|${key ?? nrm(w.name)}`;
    const old = slots.get(k);
    if (old) return old;
    const name = it?.name ?? (key ? AD_NAME[key] : w.name.trim());
    const s: Slot = { ...(it ? { id: it.id } : { ref: `i${slots.size + 1}` }), site, key: it ? it.template_key : key ?? null, name, texts: texts.filter((x) => x.item_id === it?.id).map((x) => ({ ...x })) };
    // 붙여넣은 문구도 동의한 날의 버전을 고를 때 함께 본다. 시행일과 본문이 같은 배포본이 있으면 그것을 쓴다
    if (nrm(name) === nrm(TERMS)) pasted.forEach((p, i) => {
      if (s.texts.some((x) => x.effective_on === p.effective_on && x.body === p.body)) return;
      s.texts.push({ ref: `${s.ref ?? s.id}:t${i + 1}`, version: "", effective_on: p.effective_on, seq: 1 + Math.max(0, ...s.texts.filter((x) => x.effective_on === p.effective_on).map((x) => x.seq)), body: p.body });
    });
    slots.set(k, s);
    return s;
  }
  // 버전: 파일의 이름, 동의한 날에 시행 중이던 문구, 모름 순. 가장 새 버전을 대신 넣지 않는다
  function textOf(s: Slot, r: Read, version: string): { text_id: string | null; text_ref?: string; version_name?: string } {
    if (version) {
      const x = s.texts.find((y) => y.id && (y.version || versionName(y.effective_on, y.seq)) === version);
      return x ? { text_id: x.id! } : { text_id: null, version_name: version.slice(0, 100) };
    }
    if (r.kind === "withdrawn") return { text_id: null };
    const day = kstToday(new Date(r.at));
    const x = s.texts.filter((y) => y.effective_on <= day).sort((p, q) => (p.effective_on === q.effective_on ? q.seq - p.seq : p.effective_on < q.effective_on ? 1 : -1))[0];
    return !x ? { text_id: null } : x.id ? { text_id: x.id } : { text_id: null, text_ref: x.ref };
  }

  const of = (role: ColInfo["role"], ch?: Channel | null) => cols.find((c) => c.role === role && (ch === undefined || (c.channel ?? null) === ch));
  const joined = a.columns.find((c) => c.role === "joined_at"), ipCol = a.columns.find((c) => c.role === "consent_ip"), pathCol = a.columns.find((c) => c.role === "consent_path");
  const { ads, unknown: adUnknown } = adPlans(cols, answers.ad_channel);

  function read(p: ParsedRow, site: { id: string | null; missing: string | null }): RowConsent {
    const out: RowConsent = { consents: [], reasons: [], dropped: false, no_date: false };
    if (!has) return out;
    const cells = file.cells.get(p.row) ?? [];
    const cell = (c: ColInfo | undefined): Cell | undefined => (c ? { v: (cells[c.i] ?? "").trim(), h: c.header } : undefined);
    const why = (k: string, v = "") => { const s = t(L, k, { value: v.slice(0, 40) }); if (!out.reasons.includes(s)) out.reasons.push(s); };
    const when = (s: string): { iso: string } | { bad: string } => {
      const iso = parseLocalTime(s, tz);
      return !iso ? { bad: "import.skip.consentTime" } : Date.parse(iso) > now ? { bad: "import.skip.consentFuture" } : { iso };
    };
    const ok = (c: Cell | undefined): { iso: string; h: string } | null => { const w = c?.v ? when(c.v) : null; return w && "iso" in w ? { iso: w.iso, h: c!.h } : null; };

    // 표시(st), 동의한 날(on), 거부한 날(off)로 동의 하나를 읽는다. 표시 열이 없으면 날짜가 있는 것이 동의다
    function one(st: Cell | undefined, on: Cell | undefined, off: Cell | undefined, terms = false): Read | null {
      let word: Agree | null = null; // 날짜 칸에 날짜 대신 적힌 말
      if (on?.v && !ok(on)) { const w = readAgree(on.v); if (w !== "unknown") { word = w; on = undefined; } }
      const s: Agree = word === "withdrawn" ? "withdrawn" : st ? readAgree(st.v) : word ?? (on?.v ? "yes" : "no");
      const offAt = ok(off), onAt = ok(on);
      const refused = !!off?.v && !offAt && readAgree(off.v) !== "no"; // 거부한 날을 읽을 수 없어도 거부는 거부다
      if (s === "withdrawn" || refused || (offAt && !(s === "yes" && onAt && Date.parse(onAt.iso) > Date.parse(offAt.iso)))) {
        const at = offAt ?? (file.stibee?.at != null ? ok({ v: (cells[file.stibee.at] ?? "").trim(), h: file.header[file.stibee.at].replace(/^\uFEFF/, "").trim() }) : null);
        return at ? { kind: "withdrawn", at: at.iso, col: at.h } : { kind: "withdrawn", at: nowIso, at_missing: true };
      }
      if (s === "no") return null;
      if (s === "unknown") { why("import.skip.consentStatus", st!.v); return null; }
      if (onAt) return { kind: "granted", at: onAt.iso, col: onAt.h };
      if (on?.v) { why((when(on.v) as { bad: string }).bad, on.v); return null; }
      // 이용약관은 가입할 때 동의한 것이라 날짜가 비면 가입일이다. 동의한 날 질문은 광고 수신만 묻는다
      const auto = terms && !!a.joinTerms;
      if (!auto) {
        out.no_date = true;
        if (answers.no_date === "drop") return null; // 사람이 빼기를 골랐다: 이유를 남기지 않는다
      }
      const j = cell(joined);
      if ((!auto && answers.no_date !== "join") || !j?.v) { why("import.noConsent.noDate"); return null; }
      const ja = ok(j);
      if (!ja) { why((when(j.v) as { bad: string }).bad, j.v); return null; }
      return { kind: "granted", at: ja.iso, col: ja.h };
    }

    const found: { want: Want; r: Read; version: string }[] = [];
    const add = (want: Want, r: Read | null, version = "") => { if (r) found.push({ want, r, version }); };
    for (const x of ads) add(x.want, one(cell(x.st), cell(x.on), cell(x.off)));
    const [ts, ta] = [of("terms"), of("terms_at")];
    if (ts || ta) add({ name: TERMS }, one(cell(ts), cell(ta), undefined, true));
    for (const c of cols) if (c.role === "consent_at_for" && c.item) add(named(c.item), one(undefined, cell(c), undefined));
    const [ci, cs, ca, cv] = [cell(of("consent_item")), cell(of("consent_status")), cell(of("consent_at")), cell(of("consent_version"))];
    if (ci || cs || ca) {
      const off = cs && readAgree(cs.v) === "withdrawn"; // 한 줄에 동의 하나인 파일은 시각 열 하나가 철회한 날도 된다
      const r = one(cs, off ? undefined : ca, off ? ca : undefined, !!ci && isTermsName(ci.v));
      if (r && !ci?.v) why("import.noConsent.noItem");
      else if (r && ci!.v.length > 80) why("import.skip.consentItem", ci!.v);
      else if (r) add(named(ci!.v), r, cv?.v ?? "");
    }
    if (dropped) { out.dropped = found.length > 0 || out.reasons.length > 0; out.reasons = []; } // 통째로 뺄 때는 줄마다의 이유가 필요 없다

    const ip = cell(ipCol)?.v ?? "", path = (cell(pathCol)?.v ?? "") || (file.stibee ? "스티비 가져오기" : "");
    for (const { want, r, version } of found) {
      const lost = dropped || !site.id || (want.ad === null && !want.name);
      if (lost) {
        if (dropped) { /* 이유는 plan 의 dropped 가 말한다 */ }
        else if (!site.id) why(site.missing ? "import.noConsent.siteMissing" : "import.noConsent.noSite", site.missing ?? "");
        else why("import.noConsent.adChannel");
        // 동의를 빼도 메일의 거부는 발송 메일을 끄는 값으로 남긴다. 채널을 모르는 거부도 메일을 끈다
        if (r.kind === "withdrawn" && want.ad !== undefined && want.ad !== "sms") out.mail_off ??= { at: r.at_missing ? null : r.at };
        continue;
      }
      const s = slotOf(site.id!, want), { version_name, ...text } = textOf(s, r, version);
      const meta = { ...(path ? { path: path.slice(0, 200) } : {}), ...(r.col ? { date_column: r.col.slice(0, 100) } : {}), ...(version_name ? { version_name } : {}), ...(isIP(ip) ? { subject_ip: ip } : {}) };
      out.consents.push({ ...(s.id ? { item_id: s.id } : { item_ref: s.ref! }), kind: r.kind, at: r.at, ...(r.at_missing ? { at_missing: true as const } : {}), ...text, meta });
    }
    return out;
  }
  // 파일이 직접 적은 항목 이름. 이름을 바꾼 메일 항목도 알아본다
  function named(name: string): Want {
    const it = items.find((i) => nrm(i.name) === nrm(name) || i.template_key === name.trim().toLowerCase());
    const ad = it?.template_key === "marketing_email" ? "mail" : it?.template_key === "marketing_sms" ? "sms" : adChannelOf(name);
    return ad === undefined ? { name } : { name, ad };
  }

  // 실제로 쓰는 것만 만든다: 작업에 남은 동의의 항목과, 이용약관 동의가 있는 사이트(없으면 고른 사이트)의 붙여넣은 문구
  function setup(ops: Op[]): SetupOp | null {
    if (dropped) return null;
    const refs = new Set<string>();
    for (const o of ops) if ("consents" in o) for (const c of o.consents ?? []) refs.add(c.item_id ?? c.item_ref!);
    const isTerms = (s: Slot) => nrm(s.name) === nrm(TERMS);
    let used = [...slots.values()].filter((s) => refs.has(s.id ?? s.ref!));
    if (pasted.length && a.fileSite && !used.some(isTerms)) used = [...used, slotOf(a.fileSite, { name: TERMS })];
    const out: SetupOp = {
      t: "setup",
      items: used.filter((s) => s.ref).map((s) => ({ ref: s.ref!, widget_id: s.site, template_key: s.key, name: s.name })),
      texts: used.flatMap((s) => s.texts.filter((x) => x.ref).map((x) => ({ ref: x.ref!, item: s.id ?? s.ref!, effective_on: x.effective_on, body: x.body }))),
    };
    return out.items.length || out.texts.length ? out : null;
  }

  // 거부한 고객의 동의에 history_only 를 표시하고, 전에 거부한 고객의 작업(past)을 돌려준다. 규칙은 DB 의 cmd_consent 와 같다:
  // 지금 상태가 그 항목의 철회이거나, 광고 메일 항목인데 발송 메일을 끈 고객(전에 끈 고객과 이번 가져오기가 끄는 고객). 이번에 처음 끄는 고객은 past 에 넣지 않는다.
  // DB 는 이 표시를 읽지 않고 스스로 다시 정한다.
  // existing 은 DB 가 넣지 않을 동의(같은 고객, 항목, 종류, 시각이 있거나, 시각 없는 철회인데 이미 철회)다
  async function markPast(ops: Op[], mailOff: (id: string) => boolean): Promise<{ past: Set<Op>; existing: Set<ConsentOp> }> {
    const upd = ops.filter((o): o is Extract<Op, { t: "c_upd" }> => o.t === "c_upd" && !!o.consents?.length);
    const off = new Set<string>(), seen = new Set<string>(), existing = new Set<ConsentOp>();
    const at = (c: { kind: string }, id: string, item: string, when: string) => `${id}|${item}|${c.kind}|${Date.parse(when)}`;
    for (const b of batches(upd.map((o) => o.id), 100)) {
      const r = must(await db().from("consents").select("contact_id,item_id").eq("workspace_id", ws).eq("status", "withdrawn").in("contact_id", b)) as { contact_id: string; item_id: string }[];
      for (const x of r) off.add(`${x.contact_id}|${x.item_id}`);
      for (let from = 0; ; from += 1000) {
        const e = must(await db().from("consent_events").select("contact_id,item_id,kind,occurred_at").eq("workspace_id", ws).in("contact_id", b).is("undone_at", null).order("id").range(from, from + 999)) as { contact_id: string; item_id: string; kind: string; occurred_at: string }[];
        for (const x of e) seen.add(at(x, x.contact_id, x.item_id, x.occurred_at));
        if (e.length < 1000) break;
      }
    }
    const mail = new Set([...slots.values()].filter((s) => s.key === "marketing_email").map((s) => s.id ?? s.ref!));
    const past = new Set<Op>();
    for (const o of ops) {
      if (o.t !== "c_new" && o.t !== "c_upd") continue;
      const id = o.t === "c_upd" ? o.id : null; // 새 고객은 저장된 것이 없다
      for (const c of o.consents ?? []) {
        if (id && c.item_id && ((c.kind === "withdrawn" && c.at_missing && off.has(`${id}|${c.item_id}`)) || seen.has(at(c, id, c.item_id, c.at)))) existing.add(c);
        if (c.kind !== "granted") continue;
        const isMail = mail.has(c.item_id ?? c.item_ref!);
        const before = !!id && (off.has(`${id}|${c.item_id}`) || (isMail && mailOff(id)));
        if (before) past.add(o);
        if (before || (isMail && !!o.mail_off)) c.history_only = true;
      }
    }
    return { past, existing };
  }
  // 동의의 항목이 어느 것인지(템플릿 키, 이용약관)
  const itemInfo = (ref: string) => { const s = [...slots.values()].find((x) => (x.id ?? x.ref) === ref); return { key: s?.key ?? null, terms: !!s && isTermsName(s.name) }; };

  return { has, dropped, adUnknown, read, setup, markPast, itemInfo };
}

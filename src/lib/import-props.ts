import "server-only";
import { db, must } from "@/lib/db";
import { t as tr, tn, type Locale } from "@/lib/i18n";
import type { FileStepLabels } from "@/components/import/ImportWindow";
import type { NumbersLabels } from "@/components/import/ImportPlanPane";
import type { AskLabels } from "@/components/import/ImportAsk";
import type { DialogLabels } from "@/components/import/ImportDialog";
import type { UndoLabels } from "@/components/import/ImportUndo";
import { recentImport } from "@/lib/import";
import { recentImports, type RecentImport } from "@/lib/import-store";
import type { ConsoleCtx } from "@/lib/console-auth";

const importKeys = ["title", "hint", "contacts.title", "contacts.cols", "conversations.title", "conversations.cols", "template", "upload", "uploading", "undo", "undoHint", "undoConfirm", "cancel", "consent", "nothing", "progress",
    "preview.contacts", "preview.conversations", "preview.rows", "preview.other", "preview.new", "preview.updated", "preview.skipped", "preview.newConv", "preview.messages", "preview.newContacts",
    "preview.ruleContacts", "preview.ruleConversations", "preview.first", "preview.firstHead", "preview.lockedConv", "preview.noteConv", "preview.locked", "preview.rowCol", "preview.reasonCol", "preview.moreSkips", "preview.download", "preview.site", "preview.siteNone", "preview.siteNote", "preview.siteMissing", "preview.colFile", "preview.colTo", "preview.toBase", "preview.toTags", "preview.toField", "preview.toSite", "preview.toMemo", "preview.newTags", "preview.pickField", "preview.pickMemo", "preview.pickSkip", "preview.noteCols",
    "preview.stibee", "preview.stibeeWho", "preview.stibeeOn", "preview.stibeeOnSub", "preview.stibeeOff", "preview.stibeeOffSub", "preview.stibeeNote", "preview.stibeeBlockSite", "preview.stibeeConsent", "preview.stibeeNoDate", "preview.mailOff", "preview.toSendMail", "preview.consentRecord", "preview.toConsent", "preview.stibeeMoved",
    "err.planGone", "err.undoExpired", "err.undoDone", "err.notFound", "err.tooLarge", "err.failed", "apply.contacts", "apply.conversations"] as const;

// ImportSection 의 labels 타입. 화면이 쓰는 L 키가 여기 없으면 tsc 가 잡는다.
export type ImportLabels = Record<(typeof importKeys)[number] | "apply.contacts.one" | "apply.conversations.one", string>;

// 데이터 가져오기 화면(고객 가져오기, 설정 > 기본의 대화 기록 가져오기)이 같이 쓰는 문구, 사이트 목록, 최근 가져오기.
// 문구를 서버에서 골라 클라이언트 컴포넌트(ImportSection)에 내린다.
export async function importProps(ctx: ConsoleCtx) {
  const importLabels = Object.fromEntries(importKeys.map((k) => [k, tr(ctx.locale, `import.${k}`)])) as ImportLabels;
  for (const k of ["apply.contacts", "apply.conversations"] as const) importLabels[`${k}.one`] = tn(ctx.locale, `import.${k}`, 1, { n: "{n}" });
  const importSites = ((must(await db().from("widgets").select("id,name,display_name").eq("workspace_id", ctx.workspace.id).order("created_at")) as unknown) as { id: string; name: string | null; display_name: string | null }[]).map((x) => ({ id: x.id, name: x.display_name || x.name || x.id.slice(0, 8) }));
  const rec = await recentImport(ctx.workspace.id);
  const recent = rec && {
    id: rec.id, undoable: rec.undoable,
    text: tr(ctx.locale, "import.recent", {
      at: new Intl.DateTimeFormat(ctx.locale === "en" ? "en-US" : "ko-KR", { dateStyle: "medium", timeStyle: "short" }).format(new Date(rec.at)),
      summary: tr(ctx.locale, `import.recent.${rec.kind}`, { n: rec.kind === "contacts" ? (rec.counts.contacts_new ?? 0) + (rec.counts.contacts_updated ?? 0) : rec.counts.conversations ?? 0 }),
    }),
  };
  return { importLabels, importSites, recent };
}

// 가져오기 공용 창의 오른쪽 숫자 칸과 버튼 문구. {n}, {reason} 은 화면이 채운다
export function importNumbersText(L: Locale): NumbersLabels {
  const keys = ["cap.contacts", "cap.term", "people", "count", "items", "lines", "more", "line", "new", "existing", "existing.value", "ad_mail", "ad_sms", "opted_out", "opted_out.value", "terms", "consents_existing", "old_consents", "items_new", "tags_new", "fields_new", "mail_off", "total", "no_consent", "skipped", "open", "close", "download", "limit", "plan", "consentedOnly", "all", "left", "quiet", "nothing", "empty", "go"] as const;
  return { locale: L === "en" ? "en-US" : "ko-KR", ...Object.fromEntries(keys.map((k) => [k, tr(L, `import.num.${k}`)])) } as NumbersLabels;
}

// 가져오기 공용 창(components/import)의 머리와 파일 단계 문구. from: 여는 자리. 약관과 동의에서 열면 제목과 안내가 다르다
export function importWindowText(L: Locale, from: "lead" | "term" | "set") {
  const k = from === "term" ? "term" : "contacts";
  const T = (key: string) => tr(L, `import.${key}`);
  const file: FileStepLabels = {
    drop: T(`win.${k}.drop`), hint: T(`win.${k}.hint`), template: T("win.template"), pick: T("win.pick"), reading: T("win.reading"),
    errors: { format: T("file.format"), xlsx: T("file.xlsx"), tooLarge: T("file.tooLarge"), tooManyRows: T("file.tooManyRows"), missingColumn: T("file.missingColumn"), empty: T("file.empty"), failed: T("file.failed") },
  };
  return { title: T(`win.${k}.title`), close: T("win.close"), file };
}

// 가져오기 창의 질문 칸 문구. {name}, {n}, {title} 은 화면이 채운다
export function importAskText(L: Locale): AskLabels {
  const keys = ["file", "fileRows", "other", "otherAria", "found", "foundStibee", "change", "changeAria", "keep", "colAria", "paste", "textAria", "since", "use", "add", "needBody", "needDate", "saved", "noText", "termsTitle", "failed"] as const;
  return { ...Object.fromEntries(keys.map((k) => [k, tr(L, `import.q.${k}`)])), savedOne: tn(L, "import.q.saved", 1, { n: "{n}" }) } as AskLabels;
}

// 목록의 더 보기에 두는 "가져온 고객 되돌리기": 24시간 안에 가져와 되돌릴 수 있는 것 가운데 가장 최근
export async function undoableImport(ctx: ConsoleCtx): Promise<{ id: string; contacts: number } | null> {
  const canTerm = ctx.can("term.write");
  const r = (await recentImports({ ws: ctx.workspace.id, canTerm, canEnableTerm: canTerm && ctx.can("workspace.settings") })).find((x) => x.undo_until && x.contacts);
  return r ? { id: r.import_id, contacts: r.contacts } : null;
}

// 되돌리기 확인(ImportUndo)의 문구. 목록, 약관, 설정에서도 쓴다
export function importUndoText(L: Locale): UndoLabels {
  const keys = ["ask", "keep", "undo", "undoN", "cancel", "busy", "undone", "failed", "forbidden"] as const;
  return {
    locale: L === "en" ? "en-US" : "ko-KR", ...Object.fromEntries(keys.map((k) => [k, tr(L, `import.back.${k}`)])),
    undo_expired: tr(L, "import.err.undoExpired"), undo_done: tr(L, "import.err.undoDone"), not_found: tr(L, "import.err.notFound"),
  } as UndoLabels;
}

// 고객 가져오기 창 하나(ImportDialog)의 문구 전부
export function importDialogText(L: Locale, from: "lead" | "term" | "set"): DialogLabels {
  const keys = ["opening", "after", "progress", "bar", "stopped", "resume", "stopAsk", "stop", "go", "stopping", "done", "keepSource", "undo", "result", "view", "close", "until", "failed", "forbidden"] as const;
  return {
    win: importWindowText(L, from), ask: importAskText(L), num: importNumbersText(L), undo: importUndoText(L),
    run: { ...Object.fromEntries(keys.map((k) => [k, tr(L, `import.run.${k}`)])), planGone: tr(L, "import.err.planGone") } as DialogLabels["run"],
  };
}

// 고객 설정의 최근 가져오기 줄(원문 8). 날짜와 "오늘, 내일"은 워크스페이스 시간대로 적는다
export function importRecentText(L: Locale, r: Pick<RecentImport, "status" | "at" | "contacts" | "undo_until">, timeZone: string, now = new Date()): { text: string; sub: string | null } {
  const tag = L === "en" ? "en-US" : "ko-KR", n = r.contacts.toLocaleString(tag);
  const time = { hour: "numeric", minute: "2-digit", timeZone } as const, day = (d: Date) => d.toLocaleDateString("en-CA", { timeZone });
  const text = r.status === "running" ? tr(L, "import.set.stopped", { n })
    : tr(L, "import.set.done", { at: new Date(r.at).toLocaleString(tag, { month: "long", day: "numeric", ...time }), n });
  if (!r.undo_until) return { text, sub: null };
  const until = new Date(r.undo_until);
  return { text, sub: tr(L, "import.set.until", { day: tr(L, day(until) === day(now) ? "import.set.today" : "import.set.tomorrow"), time: until.toLocaleTimeString(tag, time) }) };
}

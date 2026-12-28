import "server-only";
import { t as tr, tn, type Locale } from "@/lib/i18n";
import type { FileStepLabels } from "@/components/import/ImportWindow";
import type { NumbersLabels } from "@/components/import/ImportPlanPane";
import type { AskLabels } from "@/components/import/ImportAsk";
import type { DialogLabels } from "@/components/import/ImportDialog";
import type { UndoLabels } from "@/components/import/ImportUndo";
import type { ResponsesLabels } from "@/components/import/ImportResponses";
import type { ConversationImportLabels } from "@/components/import/ConversationImport";
import type { SendImportLabels } from "@/components/import/SendImportDialog";
import { recentImport } from "@/lib/import";
import { recentImports, type RecentImport } from "@/lib/import-store";
import type { ConsoleCtx } from "@/lib/console-auth";

const importKeys = ["title", "hint", "conversations.title", "conversations.cols", "template", "upload", "uploading", "undo", "undoHint", "undoConfirm", "cancel", "nothing", "progress",
    "preview.conversations", "preview.rows", "preview.other", "preview.skipped", "preview.newConv", "preview.messages", "preview.newContacts",
    "preview.ruleConversations", "preview.first", "preview.firstHead", "preview.lockedConv", "preview.noteConv", "preview.rowCol", "preview.reasonCol", "preview.moreSkips", "preview.download",
    "err.planGone", "err.undoExpired", "err.undoDone", "err.notFound", "err.tooLarge", "err.failed", "apply.conversations"] as const;

// ImportSection 의 labels 타입. 화면이 쓰는 L 키가 여기 없으면 tsc 가 잡는다.
export type ImportLabels = Record<(typeof importKeys)[number] | "apply.conversations.one", string>;

// 문의 설정 > 기본의 대화 기록 가져오기가 쓰는 문구와 최근 가져오기.
// 문구를 서버에서 골라 클라이언트 컴포넌트(ImportSection)에 내린다.
export async function importProps(ctx: ConsoleCtx) {
  const importLabels = Object.fromEntries(importKeys.map((k) => [k, tr(ctx.locale, `import.${k}`)])) as ImportLabels;
  importLabels["apply.conversations.one"] = tn(ctx.locale, "import.apply.conversations", 1, { n: "{n}" });
  const rec = await recentImport(ctx.workspace.id);
  const recent = rec && {
    id: rec.id, undoable: rec.undoable,
    text: tr(ctx.locale, "import.recent", {
      at: new Intl.DateTimeFormat(ctx.locale === "en" ? "en-US" : "ko-KR", { dateStyle: "medium", timeStyle: "short" }).format(new Date(rec.at)),
      summary: tr(ctx.locale, "import.recent.conversations", { n: rec.counts.conversations ?? 0 }),
    }),
  };
  return { importLabels, recent };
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

// 설문 응답 가져오기 창(ImportResponses)의 문구. 숫자 줄, 건너뛰는 줄, 한도, 진행 중 닫기는 고객 가져오기 창과 같은 문구를 쓴다
export function importResponsesText(L: Locale): ResponsesLabels {
  const T = (key: string) => tr(L, `import.${key}`);
  const base = importWindowText(L, "lead");
  const pick = (prefix: string, keys: string[]) => Object.fromEntries(keys.map((k) => [k, T(`${prefix}.${k}`)]));
  return {
    num: importNumbersText(L),
    win: {
      title: T("win.responses.title"), close: base.close,
      file: { ...base.file, drop: T("win.responses.drop"), hint: T("win.responses.hint"), errors: { ...base.file.errors, empty: T("resp.empty"), tooLarge: T("resp.tooLarge") } },
    },
    resp: pick("resp", ["first", "colFile", "colValue", "colTo", "cap", "count", "existing", "quiet", "allExisting", "nothing", "go", "progress", "stopped"]) as ResponsesLabels["resp"],
    run: pick("run", ["after", "bar", "resume", "stopAsk", "stop", "go", "stopping", "failed", "forbidden"]) as ResponsesLabels["run"],
    other: T("q.otherAria"), planGone: T("err.planGone"),
  };
}

// 지난 발송 가져오기 창(SendImportDialog)의 문구 전부
export function importSendText(L: Locale): SendImportLabels {
  const own = ["title", "after", "look", "subject", "date", "recipients", "openRate", "clickRate", "people", "cap", "count", "period", "avg", "existing", "existingValue", "quiet", "nothing", "go", "going", "retry", "otherFile"] as const;
  const base = importWindowText(L, "lead"), num = importNumbersText(L);
  return {
    locale: num.locale, close: base.close,
    file: { ...base.file, drop: tr(L, "import.send.drop"), hint: tr(L, "import.send.hint"), errors: { ...base.file.errors, missingColumn: tr(L, "import.send.missingColumn"), tooManyRows: tr(L, "import.send.tooManyRows"), empty: tr(L, "import.send.empty") } },
    ...Object.fromEntries(own.map((k) => [k, tr(L, `import.send.${k}`)])),
    skipped: num.skipped, lines: num.lines, line: num.line, more: num.more, open: num.open, closeSkips: num.close, download: num.download,
    planGone: tr(L, "import.err.planGone"), forbidden: tr(L, "import.run.forbidden"), failed: tr(L, "import.run.failed"),
  } as SendImportLabels;
}

// 발송 목록의 여는 자리(빈 화면, 더 보기, 토스트) 문구
export function importSendListText(L: Locale) {
  const keys = ["title", "emptyTitle", "emptySub", "menu", "menuUndo", "done"] as const;
  const undo = importUndoText(L);
  return {
    ...(Object.fromEntries(keys.map((k) => [k, tr(L, `import.send.${k}`)])) as Record<(typeof keys)[number], string>),
    close: tr(L, "import.run.close"), undoBack: tr(L, "import.back.undo"),
    undo: { ...undo, ask: tr(L, "import.send.undoAsk") },
  };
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

// 지난 대화 가져오기 창(ConversationImport)의 문구 전부. {n}, {reason} 은 화면이 채운다
export function importConversationText(L: Locale): ConversationImportLabels {
  const T = (key: string) => tr(L, `import.${key}`);
  const base = importWindowText(L, "lead");
  const from: Record<Exclude<keyof ConversationImportLabels["text"], "locale" | "goOne">, string> = {
    opening: "run.opening", after: "run.after", look: "conv.look", who: "conv.who", body: "conv.body", at: "conv.at", site: "conv.site", cap: "conv.cap",
    count: "num.items", messages: "conv.messages", new: "num.new", existing: "conv.existing", people: "num.people", total: "num.total", skipped: "num.skipped",
    line: "num.line", lines: "num.lines", more: "num.more", open: "num.open", close: "num.close", download: "num.download", limit: "num.limit", plan: "num.plan",
    quiet: "num.quiet", nothing: "conv.nothing", empty: "conv.empty", go: "conv.go", progress: "conv.progress", bar: "run.bar", stopped: "conv.stopped",
    resume: "run.resume", stopAsk: "run.stopAsk", stop: "run.stop", continue: "run.go", stopping: "run.stopping", failed: "run.failed", forbidden: "run.forbidden", planGone: "err.planGone",
  };
  return {
    place: { head: T("conv.placeHead"), title: T("conv.title"), sub: T("conv.placeSub"), done: T("conv.done"), doneOne: tn(L, "import.conv.done", 1, { n: "{n}" }) },
    win: {
      title: T("conv.title"), close: base.close,
      file: { ...base.file, drop: T("conv.drop"), hint: T("conv.hint"), errors: { ...base.file.errors, missingColumn: T("conv.missingColumn"), empty: T("conv.fileEmpty") } },
    },
    text: {
      locale: L === "en" ? "en-US" : "ko-KR", goOne: tn(L, "import.conv.go", 1, { n: "{n}" }),
      ...Object.fromEntries(Object.entries(from).map(([k, key]) => [k, T(key)])),
    } as ConversationImportLabels["text"],
  };
}

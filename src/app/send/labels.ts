import { t, type Locale } from "@/lib/i18n";

// 화면 문구를 한 번에 골라 클라이언트 컴포넌트에 넘긴다. 이름 -> `${prefix}.${이름}` 사전 키
export const labels = (L: Locale, prefix: string, names: readonly string[]): Record<string, string> => Object.fromEntries(names.map((n) => [n, t(L, `${prefix}.${n}`)]));

export const COMPOSE_LABELS = [
  "addBelow", "addLine", "allAria", "audAll", "audCond", "audList", "audTouched", "autoSave",
  "back", "blockedTitle", "bodyLabel", "bold", "bounceLabel", "btnColor", "btnColorCode", "btnColorHint", "btnColorLabel", "btnLink", "btnUrlHint", "bubLabel",
  "cancel", "changePick", "close", "checkAlt", "checkBody", "checkButton", "checkImage", "checkSender", "checkSenderMissing",
  "checkSubject", "checkTest", "checkUnsub", "cond", "condAdd", "condAnd", "condClear", "condEditHint",
  "condItems", "condOr", "condRemove", "decide", "decide0", "desktop", "drag", "editLabel",
  "emptyAll", "emptySearch", "emptyView", "err.auth", "err.disabled", "err.fail", "err.no_recipients", "err.not_draft",
  "err.not_found", "err.past", "errCheck", "errDisabled", "errFail", "errTest", "excludeNote", "excluded",
  "fileCount", "fileHint", "fileUpload", "from", "g.contact", "g.field", "g.insert", "g.mail",
  "g.seen", "hdBtn", "hdImg", "hdSp", "g.sendTag", "g.site", "g.src", "g.tag", "g.text", "html", "imageFail",
  "imgAlt", "imgAltHint", "imgEmpty", "imgUploading", "inboxLabel", "italic", "k.btn", "k.btn.d",
  "k.btn.kw", "k.h1", "k.h1.d", "k.h1.kw", "k.h2", "k.h2.d", "k.h2.kw", "k.hr",
  "k.hr.d", "k.hr.kw", "k.img", "k.img.d", "k.img.kw", "k.ol", "k.ol.d", "k.ol.kw",
  "k.p", "k.p.d", "k.p.kw", "k.quote", "k.quote.d", "k.quote.kw", "k.sp", "k.sp.d",
  "k.sp.kw", "k.ul", "k.ul.d", "k.ul.kw", "later", "link", "linkPrompt", "lint.alt",
  "lint.btnUrl", "lint.forbidden", "lint.imgEmpty", "lint.size", "lint.struct", "lint.subject", "lint.title", "listed",
  "manualHint", "manualNote", "mobile", "nameFallback", "nextPage", "noEmailTitle", "noSubject", "noTag",
  "noTags", "now", "o.30d", "o.7d", "o.bounced", "o.channeltalk", "o.email", "o.import",
  "o.off", "o.on", "optBtn", "optImg", "optSp", "o.phone", "o.today", "o.widget", "offLabel", "offSub", "people",
  "ph.btn", "ph.h1", "ph.h2", "ph.ol", "ph.p", "ph.quote", "ph.ul", "pick.contacts",
  "pick.file", "pick.manual", "pickSub", "pickTitle", "popApply", "popHintField", "popHintMail", "popHintSite",
  "popNoMatch", "popPre", "popRule", "popSearch", "popSearchLabel", "preheader", "preheaderHint", "prevPage",
  "previewLabel", "previewTitle", "product", "range", "recipients", "replyNote", "rowAria", "sampleName",
  "save", "saveFail", "saved", "seen.days", "seen.today", "sel.add", "sel.manual", "sel.out",
  "sel.page", "spSize", "spText", "sel.pageReset", "sel.reset", "send", "sendAt", "sendLater", "sendNow", "sendTitle",
  "senderAddress", "senderCompany", "senderContact", "senderEdit", "senderName", "senderNote", "senderReply", "senderTitle",
  "sentBy", "slashFoot", "slashLabel", "slashNone", "sp16", "sp32", "sp48", "spLabel",
  "st.add", "st.bounced", "st.cond", "st.noemail", "st.off", "st.ok", "st.out", "subject",
  "subjectHint", "sum.add", "sum.bounced", "sum.cond", "sum.noEmail", "sum.off", "sum.out", "tableFail",
  "tableSearch", "tableSearchLabel", "test", "testDone", "testSent", "thCustomer", "thRecv", "thSeen",
  "thTags", "to", "unsubLabel", "varLabel", "view.all", "view.in", "view.out", "viewLabel",
  "when",
  "tplSave", "tplTitle", "tplUpdate", "tplUpdateSub", "tplNew", "tplNewSub", "tplName", "tplKeeps", "tplKeepsV", "tplDrops", "tplDropsV", "tplFileNote", "tplDone", "tplFail",
] as const;

import { t, type Locale } from "@/lib/i18n";

// 화면 문구를 한 번에 골라 클라이언트 컴포넌트에 넘긴다. 이름 -> `${prefix}.${이름}` 사전 키
export const labels = (L: Locale, prefix: string, names: readonly string[]): Record<string, string> => Object.fromEntries(names.map((n) => [n, t(L, `${prefix}.${n}`)]));

export const COMPOSE_LABELS = [
  "addLabel", "audAll", "audList", "audTags", "autoSave", "b.button", "b.divider", "b.heading", "b.image", "b.text", "back", "bounceLabel", "buttonLabel", "buttonUrl", "cancel", "changePick",
  "checkBody", "checkSender", "checkSenderMissing", "checkSubject", "checkTest", "checkUnsub", "cond", "decide", "decide0", "desktop", "down", "editLabel",
  "err.auth", "err.disabled", "err.fail", "err.no_recipients", "err.not_draft", "err.not_found", "err.past", "errCheck", "errDisabled", "errFail", "errTest", "excludeNote", "excluded",
  "fileCount", "fileHint", "fileUpload", "from", "hasEmail", "headingHint", "imageAlt", "imageFail", "imageUpload", "imageUrl", "later", "linkNote", "listed", "manualHint", "manualNote",
  "matched", "mobile", "nameFallback", "noTags", "now", "offLabel", "offSub", "people", "pick", "pick.contacts", "pick.file", "pick.manual", "pickTitle", "preheader", "preheaderHint",
  "previewLabel", "previewTitle", "product", "recipients", "remove", "replyNote", "sampleName", "save", "saveFail", "saved", "send", "sendAt", "sendLater", "sendNow", "sendTitle",
  "senderAddress", "senderCompany", "senderContact", "senderEdit", "senderName", "senderNote", "senderReply", "senderTitle", "sentBy", "subject", "subjectHint", "tag", "test", "testDone",
  "testSent", "textHint", "to", "unsubLabel", "up", "when",
] as const;

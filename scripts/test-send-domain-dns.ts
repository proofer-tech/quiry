import assert from "node:assert/strict";
import { visibleRecords, bindZone, copyAll, shownValue, recStatus, type Rec } from "../src/lib/send-domain-dns";

const d = "pofol.works";
const rs: Rec[] = [
  ...["k7q3x2", "p9m4wd", "f2hz8a"].map((t): Rec => ({ type: "CNAME", name: `${t}._domainkey.${d}`, value: `${t}.dkim.amazonses.com`, purpose: "dkim", required: true })),
  { type: "MX", name: `mail.${d}`, value: "feedback-smtp.ap-northeast-2.amazonses.com", priority: 10, purpose: "mail_from", required: false },
  { type: "TXT", name: `mail.${d}`, value: "v=spf1 include:amazonses.com ~all", purpose: "spf", required: false },
  { type: "TXT", name: `_dmarc.${d}`, value: "v=DMARC1; p=none;", purpose: "dmarc", required: false },
];
const base = visibleRecords(rs, false);
assert.equal(base.length, 4);
assert.deepEqual(base.map((r) => r.purpose), ["dkim", "dkim", "dkim", "dmarc"]);
assert.equal(visibleRecords(rs, true).length, 6);
const lines = bindZone(base).split("\n");
assert.equal(lines.length, base.length);
assert.equal(lines[0], "k7q3x2._domainkey.pofol.works. IN 3600 CNAME k7q3x2.dkim.amazonses.com.");
assert.equal(lines[3], '_dmarc.pofol.works. IN 3600 TXT "v=DMARC1; p=none;"');
base.forEach((r, i) => assert.ok(lines[i].startsWith(`${r.name}. IN `) && lines[i].includes(` ${r.type} `)));
assert.ok(bindZone(rs).includes("mail.pofol.works. IN 3600 MX 10 feedback-smtp.ap-northeast-2.amazonses.com."));
assert.equal(copyAll(base).split("\n").length, 4);
assert.equal(shownValue(base[3]), '"v=DMARC1; p=none;"');
assert.equal(recStatus("dkim", "success", "pending"), "success");
assert.equal(recStatus("dkim", "pending", "success"), "pending");
assert.equal(recStatus("dkim", null, null), "pending");
assert.equal(recStatus("mail_from", "success", "failed"), "failed");
assert.equal(recStatus("spf", "pending", "success"), "success");
assert.equal(recStatus("dmarc", "success", "success"), null);
console.log("send-domain-dns ok");

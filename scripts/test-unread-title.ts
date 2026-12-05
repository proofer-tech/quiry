import assert from "node:assert/strict";
import { withUnread } from "../src/components/console/unread-title";

assert.equal(withUnread("받은 문의 | quiry", 3), "(3) 받은 문의 | quiry");
assert.equal(withUnread("(3) 받은 문의 | quiry", 5), "(5) 받은 문의 | quiry");
assert.equal(withUnread("(5) 받은 문의 | quiry", 0), "받은 문의 | quiry");
assert.equal(withUnread("고객 | quiry", 0), "고객 | quiry");
assert.equal(withUnread("(3) 고객 | quiry", 3), "(3) 고객 | quiry");
console.log("unread-title ok");

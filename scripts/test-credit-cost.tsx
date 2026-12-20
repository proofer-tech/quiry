// 공통 크레딧 표기(src/components/CreditCost.tsx)가 시안 CmpCreditCost 와 같은 표기 규칙을 따르는지 고정한다.
import assert from "node:assert/strict";
import React from "react";
import { renderToStaticMarkup as r } from "react-dom/server";
import CreditCost from "../src/components/CreditCost";

assert.equal(r(<CreditCost n={undefined} />), "", "단가를 모르면 표기를 숨긴다");
assert.match(r(<CreditCost n={10} />), /data-tone="default".*aria-label="10 크레딧".*>10</);
assert.match(r(<CreditCost n={12840} tone="dark" />), /data-tone="dark".*>12,840</);
assert.match(r(<CreditCost n={10} per="통마다" />), /aria-label="통마다 10 크레딧".*ccc-u">통마다</);
assert.match(r(<CreditCost n={0} tone="dark" />), /data-tone="none".*크레딧이 빠지지 않아요.*무료/, "0 이면 none");
assert.match(r(<CreditCost n={10} locale="en" />), /aria-label="10 credits"/);
console.log("credit-cost ok");

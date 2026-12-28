# 가져오기: 규칙과 응답 계약

요구 a1a7919e(가져오기 1/4)의 구현 계약이다. 규칙의 원문은 그 요구의 `## 할 일`이고, 아래 "번호"는 그 번호다. 이 문서와 원문이 다르게 읽히면 원문을 따르고 이 문서를 고친다. 다음 장(2/4)의 가져오기 창은 "콘솔 API" 절의 응답을 그대로 쓴다.

시안: `design/snapshot/boards/ImportGuide*.dc.html`

## 1. DB

한 함수는 한 마이그레이션만 고친다. 같은 함수를 두 곳에서 다시 만들면 뒤 파일이 앞의 변경을 지운다.

| 파일 | 담는 것 |
|---|---|
| `20261228010000_import_consent_ledger.sql` | 아래 표와 열 전부, `cmd_consent`, `consent_events_append_only`, `consent_follow_merge`, `consent_recompute`(새로), `credit_on_consent_event`, `credit_on_form_response`, `credits_unlock` |
| `20261228020000_import_apply.sql` | `cmd_import_begin`, `cmd_import_chunk`, `cmd_import_finish`, `import_apply_extras`, `import_extras_events` |
| `20261228030000_import_undo.sql` | `cmd_import_undo`, `cmd_import_undo_preview`(새로) |
| `20261228040000_import_limit_notice.sql` | `contacts_plan_notify`: 가져온 고객으로 한도에 닿을 때는 운영자 메일 이벤트를 남기지 않는다(번호 30) |
| `20261228070000_import_mail_off_history.sql` | `import_apply_extras` 를 다시 만든다(020000 정의에서 발송 메일 끄기를 동의 저장 앞으로 옮김). 이 함수를 고칠 때는 이 파일이 최신이다 |
| `20261228100000_import_conv_key.sql` | `conversations.import_key`, `import_conv_key`, `cmd_import_conv_existing`(새로), 되돌릴 때 열쇠를 비우는 트리거, `cmd_import_chunk` |
| `20261228111000_import_resp_no_time.sql` | `form_responses.import_no_time`, `cmd_import_chunk`(최신 정의) |
| `20261228130000_import_conv_preview.sql` | `cmd_import_conv_found`(새로: 이미 있는 대화와 그 메시지 수), `cmd_import_conv_existing`, `cmd_import_undo_preview`(지워질 대화, 남는 대화 수 추가) |

표와 열:

- `consent_events`: `import_id uuid`, `undone_at timestamptz`, `history_only boolean not null default false`
- `imports`: `plan_token uuid`, `plan_expires_at timestamptz`, `file_sha256 text`, `file_rows int`, `setup jsonb`(만든 항목과 문구: `{"items": {ref: id}, "texts": {ref: id}, "item_names": []}`). 올린 사람과 시각은 이미 있는 `account_id`, `created_at` 이다
- `import_contacts (import_id, contact_id, outcome)`: 가져온 고객 전부. outcome 은 `new`(새로 만듦), `undraft`(임시 저장을 풂), `filled`(빈칸을 채움), `same`(그대로). RLS 를 켜고 정책은 두지 않는다

규칙:

- **import_id 를 채우는 길은 하나다.** `import_apply_extras` 가 트랜잭션 설정 `quiry.import_id` 를 켜고 `cmd_consent` 를 부른다. `cmd_consent` 는 그 설정만 보고 `p_args` 의 import_id, meta 의 import_id, source 는 믿지 않는다(번호 5).
- 유효한 이력은 `undone_at is null and not history_only` 인 이벤트다. 상태를 이력에서 계산하는 곳(`consent_recompute`, `consent_follow_merge`)은 모두 이 조건을 쓰고, `occurred_at desc, id desc` 의 첫 줄이 상태다. 유효한 이력이 없으면 `consents` 줄을 지운다.
- `history_only` 는 `cmd_consent` 가 가져오기의 동의(granted)를 넣을 때 정한다. 이 가져오기의 이벤트를 뺀 지금 상태가 그 항목의 철회이거나, 항목이 marketing_email 이고 `send_mail_off_at` 이 차 있으면 참이다(번호 12). 전에 끈 고객과 이번 가져오기가 끄는 고객이 모두 해당한다(757b95fa). `consents` 는 바꾸지 않는다. 광고 문자와 이용약관 동의는 발송 메일 끄기와 상관없다.
- 가져오기의 동의는 고객, 항목, 종류, 시각이 같고 되돌리지 않은 이벤트가 있으면 넣지 않고 `{"existing": true}` 를 돌려준다. 시각이 없던 철회(`at_missing: true`)는 이미 철회 상태면 넣지 않는다(번호 7).
- append only 트리거는 지금 예외를 그대로 두고, 설정 `quiry.import_undo` 가 켜졌을 때 `undone_at` 을 null 에서 값으로 한 번 바꾸는 것만 더 허용한다.
- 되돌리기가 `undone_at` 을 채울 때는 `quiry.import_undo` 와 동의 쓰기 표지 `quiry.consent_cmd` 를 둘 다 `'1'` 로 켠다. 뒤의 것이 없으면 `consent_write_guard` 가 막는다. 상태는 `consent_recompute(p_ws, p_contact, p_item)` 로 다시 계산한다(돌려주는 값 `granted`, `withdrawn`, 이력이 없으면 null).
- `credits_unlock` 의 잠금 값 고치기는 `quiry.consent_cmd` 와 `quiry.credits_unlock` 을 함수가 스스로 켠다.
- `cmd_consent` 는 시각이 없던 철회를 `p_args` 의 `at_missing: true` 로 받는다. 이미 있는 동의는 `{"existing": true, "event_id", "status"}`, 이력으로만 남긴 동의는 `{"event_id", "history_only": true, "status"}` 를 돌려준다. `history_only` 는 고객의 `send_mail_off_at` 을 보므로, `import_apply_extras` 는 파일의 발송 메일 끄기를 동의를 넣기 전에 적용한다. 계획은 한 고객의 여러 줄을 작업 하나로 합치므로 줄의 순서나 반영 묶음과 상관없이 결과가 같다.
- 크레딧: `import_id` 가 있는 동의와 응답은 `deduct_state = 'none'` 이다. `credits_unlock` 은 가져온 행과 되돌린 행을 차감하지 않고 잠금만 푼다. 열이 생기기 전에 가져온 이벤트(`consent_import_legacy_max()` 이하의 id)는 `meta->>'import_id'` 가 그 워크스페이스의 imports 에 있으면 가져온 것으로 본다. 장부와 지난 차감은 고치지 않는다.
- 예전 앱 코드가 새 DB 에서 그대로 돌아야 한다. 함수에 인자를 더할 때는 기본값을 주고 옛 시그니처를 지워 겹쳐 남지 않게 한다. 새 앱 코드는 새 DB 가 필요하므로 마이그레이션을 먼저 적용한다.

가져오기 함수:

- **같은 파일**(`20261228140000_import_same_file.sql`): `cmd_import_begin` 의 `p_planned`(계획을 만든 시각) 뒤에 시작했거나 끝난 가져오기 가운데 워크스페이스, 종류, `file_sha256` 이 같고(설문 응답은 `form_id` 까지) 되돌리지 않은 것이 있으면 `import_same_file` 로 거절한다. 뒤의 계획을 고쳐 합치지 않는다. 파일 해시로 잠그고 판정해 동시에 온 시작은 하나만 통과한다. 같은 `p_token` 의 시작이 겹쳐 오면 앞의 가져오기를 돌려준다. 이어서 하기와 조각 재전송은 시작 함수를 부르지 않는다. 콘솔은 만료 시각에서 24시간을 뺀 값(처음 올린 때)을, MCP 는 계획을 만들기 직전 시각을 넘긴다. 콘솔은 409 `same_file` 로 답하고 창은 계획을 버린 뒤 파일 단계에서 알린다. MCP 는 `{error: "same_file", message}` 를 돌려준다.
- 판정하지 않는 것: 내용이 같아도 바이트가 다른 파일, A 가 시작한 뒤 끝나기 전에 만든 계획 B(A 가 아직 반영 중일 때 B 를 시작하는 경우), B 가 반영된 뒤에 멈춰 있던 A 를 이어서 하는 경우.
- `cmd_import_begin(... p_token, p_expires, p_sha256, p_rows, p_new)`: 뒤 인자는 모두 기본값 null. `p_new` 는 새로 세게 되는 고객 수(new + undraft)다. `contacts_unlock` 과 같은 잠금과 같은 조건(`merged_into is null and not draft and deleted_at is null`)으로 세어 `지금 수 + p_new > plan_value(ws, 'contact_limit')` 이면 `over_limit:<가져온 뒤 수>:<한도>` 로 거절한다. 한도가 null 이면 막지 않는다(번호 25).
- `cmd_import_chunk` 의 작업(op):
  - `{t:"setup", items:[{ref, widget_id, template_key, name}], texts:[{ref, item, effective_on, body}]}`: 0번 조각의 첫 작업. 같은 사이트에 같은 template_key 나 이름의 항목이 있으면 그것을 쓴다. 문구는 시행일과 본문이 같은 배포본이 있으면 그것을 쓴다. 만든 것은 `imports.setup` 에 둔다(뒤 조각이 ref 로 찾는다).
  - `c_new`, `c_upd`: 지금 모양에 `consents[]` 의 `item_ref`, `text_ref`, `at_missing` 을 더한다. `c_upd` 의 `memo_add` 는 덧붙일 글이다. `memo` 에는 덧붙인 뒤의 글 전체를 함께 보낸다(`memo_add` 를 모르는 DB 함수가 쓴다). 빈칸 채우기(번호 11)는 DB 가 한 번 더 확인한다: `fill: true` 면 지금 값이 비어 있을 때만 쓴다. 대화와 응답 가져오기, 옛 코드의 작업에는 `fill` 이 없고 지금처럼 동작한다.
  - `{t:"c_same", id}`: 바뀌는 것이 없는 고객. `import_contacts` 에만 적는다.
  - 동의가 든 작업과 `setup` 작업은 `term.write` 도 확인한다. 없으면 `forbidden:term.write` 다.
  - `consents[]` 한 줄은 `{item_id | item_ref, text_id | text_ref, kind, at, at_missing, meta}` 다. `meta` 의 `path`, `date_column`, `version_name`, `subject_ip` 는 그대로 두고, `import_id`, `imported`, `imported_at`, `file_name` 은 DB 가 덮어쓴다. 만들지 않은 ref 를 쓰면 `import_ref_missing` 이다.
  - `setup` 의 `texts[].item` 은 `items[].ref` 이거나 이미 있는 항목 id 다.
  - 대화와 응답 가져오기에서 맞은 고객도 `import_contacts` 에 `same` 으로 잇는다.
- `import_changes`: `before`, `after` 는 지금 모양이고, `after.memo_added`(덧붙인 글)와 `before.draft` 를 더한다.
- `counts` 에 더하는 키: `consents_saved`(동의 이벤트 수, history_only 포함), `withdrawals_saved`, `consents_existing`, `items_created`, `texts_created`. `import.applied` 에도 같은 키가 나간다. `cmd_import_finish` 의 반환에는 새로 만든 항목이 있을 때 `item_names` 가 더 있다. `import_extras_events` 는 호출자가 넘기는 payload 에 `imported`, `import_id` 가 이미 있어 고치지 않는다.
- 가져오기가 내는 모든 이벤트의 payload 에 `imported: true`, `import_id` 가 있다. 이력으로만 남긴 동의는 `history_only: true` 도 있다.

대화의 중복과 사이트(가져오기 3/4, 요구 f6ef7bb1 번호 5, 7):

- 같은 고객(`contact_id`)에게 `import_key`(첫 메시지 시각과 그 시각의 메시지 내용)가 같은 대화가 있으면 만들지 않는다. 고객은 반영 앞에서 이메일, 휴대폰, 회원 번호 순으로 찾는다. 대화 번호는 보지 않는다. 열쇠는 DB 가 계산하므로 예전 코드의 반영도 거른다.
- 거른 수는 `counts.conversations_existing` 이다. 거른 대화의 메시지는 `messages` 에 세지 않는다.
- 미리 보기의 수는 `cmd_import_conv_existing(p_ws, p_ops)` 로 센다. `p_ops` 는 계획의 작업 전체(`plan.chunks.flat()`)다. 반영과 같은 판정이고, 파일 안에서 겹치는 대화도 센다.
- 마이그레이션은 `import_id` 가 있고 가져온 메시지가 남은 기존 대화에만 열쇠를 채운다. 되돌리면 남는 대화의 열쇠는 비운다.
- 고른 사이트는 `conv` 작업의 `widget_id` 로 넘긴다. 없으면 앱에 표시하는 사이트, 그다음 먼저 만든 사이트다. 워크스페이스의 사이트가 아니면 `site_not_found` 다. 멤버가 볼 수 있는 사이트인지는 서버가 확인한다.

설문 응답의 중복과 미리 보기(가져오기 3/4, 요구 f6ef7bb1 번호 16, 18):

- 중복은 `buildFormPlan` 이 거른다. 콘솔과 MCP 가 같이 쓴다. 같은 설문의 가져온 응답(`import_id` 가 있고 임시 저장이 아닌 것) 가운데 제출 시각과 답이 모두 같은 것이 있으면 넣지 않는다. 이메일과 휴대폰 답은 정규화해서 견주고 여러 선택은 순서를 보지 않는다.
- 제출 시각이 빈 줄은 `resp` 작업에 `no_time: true` 를 넣고 `form_responses.import_no_time` 에 저장한다. 이렇게 저장한 응답과 시각이 빈 줄은 답만 견준다. 마이그레이션은 기존의 가져온 응답 가운데 제출 시각에 초 아래 자리가 있는 것을 채운다.
- 한 파일의 똑같은 줄은 모두 넣는다. 다시 올리면 저장된 수만큼만 이미 있는 것으로 본다. 되돌린 응답은 지워지므로 다시 가져올 수 있다.
- 중복 판정은 미리 보기 때 한다. 그래서 같은 파일의 계획 둘을 미리 만들면 뒤의 것은 `cmd_import_begin` 이 거절한다(아래 "같은 파일").
- `summary` 의 응답 값: `responses`(가져오는 응답), `contacts_created`(새 고객), `contacts_existing`(이미 있는 고객), `skipped`(건너뛰는 줄), `existing_responses`(이미 있는 응답), `rows`(앞의 `responses`, `skipped`, `existing_responses` 의 합), `first_row`, `limit`(`{over, after, max}`, Free 고객 한도. `over` 면 창이 가져오기 버튼을 끈다).
- `first_row`: 가져오는 첫 응답(없으면 읽은 첫 줄)의 열마다 `{header, value, to, to_label}`. `to` 는 `submitted`(제출 시각, `to_label` 은 "제출". `value` 는 파일 원문이 아니라 읽은 시각을 `2025. 11. 3. 10:12` 꼴로 적은 것이고 칸이 비면 빈 값), `question`(`to_label` 은 질문 이름), `skip`("가져오지 않음")이다. 머리글이 빈 열은 뺀다.
- MCP `import_form_responses_csv` 는 같은 값을 돌려준다. 모두 이미 있는 응답이면 가져오기 기록을 만들지 않고 `{import_id: null, applied: {responses: 0}}` 다.

되돌리기:

- `cmd_import_undo(p_account, p_import)`: running 과 applied 모두 된다. 24시간은 `coalesce(applied_at, created_at)` 부터다. 새 고객을 남기는 조건과 이전 값으로 돌리는 규칙은 번호 27 이다. 되돌릴 동의가 있으면 `term.write` 도 확인한다(없으면 `forbidden:term.write`, 미리 보기도 같다).
- 되돌리기는 요청 하나로 끝낸다. API 역할의 `statement_timeout`(8초)으로는 1만 명을 되돌리지 못해 함수에 `statement_timeout = 55s` 를 두고, 고객 삭제의 외래 키 색인 `contacts_merged_into_idx`, `contact_identities_contact_idx` 를 같은 마이그레이션에서 만든다.
  - 남기는 새 고객: 합쳐졌거나, 합쳐 받았거나, 기기가 붙었거나, 가져오기 밖의 대화나 응답(임시 저장 응답 제외)이 있거나, `send_recipients` 가 `queued`, `sending`, `sent` 이거나, 이 가져오기의 것이 아닌 유효한 동의 이력이 있거나, `imported` 가 아닌 `contact.updated`, `contact.tags_changed`, `contact.fields_changed`, `contact.send_pref_changed` 이벤트가 있거나, 되돌리지 않은 다른 가져오기가 값을 채운(`import_contacts.outcome` 이 `filled` 나 `undraft`, `same` 은 아님) 고객. 남는 고객의 태그, 사이트, 추가 필드 값은 그대로 둔다.
  - 지우는 새 고객의 동의 이력은 지금 고객을 지울 때처럼 `consent_events` 에 남는다.
  - 반환에는 지금 키에 `voided_consents` 가 더 있다. `revert_contacts` 와 `reverted_contacts` 는 `import_contacts` 가 `same` 인 고객을 세지 않는다.
- `cmd_import_undo_preview(p_account, p_import)`: 쓰지 않고 `{remove_contacts, keep_contacts, revert_contacts, void_consents}` 를 준다. 판정은 undo 와 같은 함수를 쓴다.
- `import.undone` 에 `voided_consents`, `kept_contacts` 가 있고, 이벤트마다 `consent.voided` `{item_id, event_id, import_id, status, imported: true, visibility: "internal"}` 를 낸다. status 는 되돌린 뒤 상태(`granted`, `withdrawn`, `none`)다.

동의 이벤트 meta(번호 22, 32): `import_id`, `imported: true`, `imported_at`, `file_name`, `path`, `date_column`(시각으로 쓴 열 이름), `version_name`(파일에 적힌 버전이 quiry 에 없을 때), `subject_ip`(동의한 사람의 IP). `ip` 와 `ua` 는 지금처럼 요청한 쪽의 것이고 `subject_ip` 와 섞지 않는다.

고객 상세 수신 동의 탭은 `date_column` 이 있는 이력의 증빙에 열 이름을 보이고, `history_only` 이력에는 `거부 그대로` 칩을 붙인다(되돌린 이력은 `되돌림` 만 붙인다). 동의 CSV(`contacts/:id/consent.csv`)의 열은 `at, item, kind, source, version, deploy_note, path, evidence, notice_kind, notice_to, notice_result, body, body_sha256, ip, ua, actor, subject_ip, state, date_column` 순서다. `state` 는 `되돌림` 이나 `거부 그대로` 또는 빈칸이고, `date_column` 은 `meta.date_column` 이 없으면 빈칸이다.

## 2. 계획 (서버 TypeScript)

| 파일 | 맡는 일 |
|---|---|
| `src/lib/import-csv.ts` | 바이트와 머리글, 값 읽기(순수 함수) |
| `src/lib/import-match.ts`(새로) | 고객 찾기, 섞지 않는 줄, 빈칸 채우기 |
| `src/lib/import-consent.ts`(새로) | 줄에서 동의를 읽어 항목, 시각, 버전, 증빙을 정하고 만들 항목과 문구를 모은다 |
| `src/lib/import-ask.ts`(새로) | 질문, 답 검사, 숫자, `PlanView` |
| `src/lib/import-store.ts`(새로) | 올린 파일과 계획의 보관, 이어서 하기, 결과 파일, 파기 |
| `src/lib/import.ts` | 위를 묶는 buildPlan, 대화와 응답 계획, 반영 |

읽은 결과(`ParsedFile`)에 더하는 것:

```ts
type ColRole = ContactCol | "joined_at" | "ad" | "ad_at" | "ad_off_at" | "terms" | "terms_at" | "consent_at_for" | "consent_ip" | "consent_path" | "reason" | "extra";
type ColInfo = { i: number; header: string; example: string; role: ColRole; channel?: "mail" | "sms" | "both" | null; item?: string };
// channel: ad 계열 열 이름에서 알아낸 채널(모르면 null). item: consent_at_for 의 항목 이름
type Agree = "yes" | "no" | "withdrawn" | "unknown"; // no 는 동의 없음(기록하지 않음), withdrawn 은 철회
```

- `reason` 은 결과로 내려준 파일의 "건너뛴 이유" 열이다. 묻지 않고 무시한다. 결과 파일의 이유 열 머리글은 사전의 `import.skipReasonCol` 을 써야 다시 올렸을 때 무시된다.
- `readImport(kind, text, columns?)` 가 `ParsedFile.columns: ColInfo[]` 를 채운다(고객 파일만). `cols` 는 `ContactCol` 만 담고, `extras` 는 지금처럼 `cols` 에 없는 열 전부라 새 자리의 열도 든다. 계획이 새 자리를 쓸 때는 `columns` 의 role 이 `extra` 인 열만 묻는다. 추가 필드 이름과 같은 열은 role 과 상관없이 그 필드인지 먼저 본다.
- 같은 자리(ad 계열은 채널까지, `consent_at_for` 는 항목까지)를 두 열이 가리키면 `columns` 로 고른 열, 우리 머리글(ko, en), 별칭과 흔한 이름 순이고 같은 순위면 왼쪽 열이다. 밀린 열은 `extra` 다. `reason` 과 `extra` 는 여러 열일 수 있다.
- 동의 칸의 값은 `readAgree(값): Agree` 로 읽는다. 발송 메일 받기의 "수신거부", "unsubscribed" 열은 읽을 때 예, 아니오를 받기 값(off, on)으로 뒤집어 `rows[].v.send_mail` 에 둔다.
- 열 자리를 사람이 바꾸면 `columns: { "<열 번호>": "<자리>" }` 로 받는다.

답(`Answers`). 콘솔과 MCP 가 같은 모양을 쓴다.

```ts
type Answers = {
  site?: string;                          // 사이트 id
  enable_term?: "on" | "skip";
  stibee_mail?: "on" | "off";
  ad_channel?: "mail" | "sms" | "both";
  no_date?: "join" | "drop";
  terms?: "text" | "none";
  terms_texts?: { body: string; effective_on: string }[]; // terms 가 text 일 때
  extra?: Record<string, "field" | "memo" | "skip" | `field:${string}`>; // 열 이름 -> 처리. field:<id> 는 이미 있는 추가 필드. 이름이 같은 필드가 있어도 고른 처리가 먼저다
  columns?: Record<string, string>;       // 열 번호 -> 자리
  consented_only?: boolean;
};
```

`buildPlan` 은 답을 `opts.answers`, 올린 사람의 권한을 `opts.can`(`{term: term.write, settings: workspace.settings}`)으로 받는다. `answers` 를 주지 않으면 아래의 `legacy` 다. 고객 계획의 `Plan.consent` 가 동의 해석의 결과다.

```ts
type ConsentPlan = {
  no_consent: { row: number; reason: string }[]; // 동의 없이 가져오는 고객. 사람이 빼기를 고른 고객은 없다
  items_new: string[]; texts_new: number;        // 0번 조각 첫 작업(setup)이 만드는 항목 이름과 문구 수
  dropped: "no_term_permission" | "term_off" | null; // 파일의 동의를 통째로 뺀 이유(줄마다의 이유는 두지 않는다)
  ad_unknown: boolean;                           // 채널을 모르는 광고 열이 남았는지
  no_date: number;                               // 동의했지만 동의한 날이 빈 줄 수
  opted_out: number;                             // 전에 거부해 이력으로만 남는 고객 수. 이번에 처음 발송 메일을 끄는 고객은 세지 않는다(그 광고 메일 동의에도 history_only: true 는 있고, 수는 mail_off 에만 센다)
};
```

읽는 날짜와 시각(`parseLocalTime`, 고객, 대화, 응답 가져오기가 같이 쓴다). 워크스페이스 시간대의 값으로 읽고, 시각이 없으면 0시다.

| 날짜 | 뒤에 붙일 수 있는 시각 |
|---|---|
| `2026-03-01`, `2026/3/1`, `2026.3.1` | `14:30`, `14:30:05` (`T` 로 이어도 되고 `오전/오후 h:mm(:ss)` 도 된다) |
| `2026. 3. 1.` (끝 점은 없어도 된다) | 빈칸을 띄고 `오전/오후 h:mm(:ss)` 나 `HH:mm(:ss)` |
| `2026년 3월 1일` | 위와 같다 |
| `20260301` (숫자 8자리만) | 없다 |

`오전 12:00` 은 0시, `오후 12:00` 은 12시다. `3/1/2026` 처럼 연도가 뒤인 형식과 없는 날짜(`2026년 2월 31일`)는 읽지 않는다.

동의를 읽는 규칙:

- 사이트가 하나뿐이면 고르지 않아도 동의는 그 사이트의 것이다. 여러 사이트가 적힌 줄에서 처음 적힌 곳을 찾을 수 없으면 뒤의 곳에 넣지 않고 동의를 뺀다.
- 항목은 이름, template_key 순으로 찾는다. 이름이 메일이나 문자의 광고 수신이면 그 사이트의 marketing_email, marketing_sms 항목을 쓴다.
- 표시 열 없이 날짜 열만 있으면 날짜가 있는 줄이 동의다. 광고의 동의한 날과 거부한 날이 함께 있으면 늦은 쪽을 쓰되, 표시가 거부면 거부다.
- 거부한 날을 읽을 수 없거나 오늘보다 뒤여도 거부는 빼지 않는다. 날이 없는 거부처럼 가져온 시각을 쓰고 `at_missing: true` 다. 스티비는 그 전에 마지막 업데이트일을 본다.
- 발송 메일 받기도 같다. 끄는 줄의 시각을 읽을 수 없거나 미래면 가져온 시각으로 끈다. 받음인지 안 받음인지 알 수 없는 값이면 고객은 가져오고 발송 메일 받기는 바꾸지 않는다. 그 줄과 이유는 `Plan.unread` 와 결과 파일의 이유 열에 남고, `legacy` 에서는 `skips` 목록에도 넣는다(`imported: true`).
- 발송 메일 받기의 값은 `readSendMail(값)` 이 읽는다(대소문자, 빈칸, `_`, `-` 는 무시한다). 안 받음: 동의 열이 철회로 읽는 낱말 전부(`거부`, `거부함`, `철회`, `철회함`, `수신거부`, `수신거부함`, `withdrawn`, `withdraw`, `revoked`, `revoke`, `unsubscribed`, `optout`, `optedout`)와 `안받음`, `받지않음`, `구독취소`, `구독해지`, `해지`, `unsubscribe`, `notreceiving`, `no`, `n`, `false`, `off`, `0`, `x`. "수신거부", "unsubscribed" 열의 `y`, `yes`, `true`, `1`, `o`, `예`, `네` 는 안 받음이고 `n`, `no`, `false`, `0`, `x`, `아니오`, `아니요` 는 받음이다. `동의안함`, `미동의`, `모름` 처럼 목록에 없는 값은 모르는 값이다.
- 발송 메일을 끄는 판정은 발송 메일 받기(`send_mail`)가 먼저고 그다음이 메일 끈 시각(`send_mail_off_at`)이다. 안 받음이면 끈다. 받음이면 날짜가 있어도 켜 둔다(다시 구독한 사람의 지난 거부일일 수 있다). 스티비 파일에 구독 상태 열이 없고 창에서 "구독 중"(`stibee_mail: on`)을 고른 것도 받음이다. 열이 없거나, 칸이 비었거나, 모르는 값이면 메일 끈 시각 칸에 값이 있을 때 끈다(`hasOffAt`). 빈 칸, `readAgree` 가 동의 없음으로 읽는 말, 자리 채움 값(`-`, `없음`, `해당 없음`, `N/A`, `null`, `0000-00-00`)은 값이 없는 것이다. 모르는 값이 날짜 때문에 꺼진 줄에는 발송 메일 받기를 바꾸지 않았다는 이유를 남기지 않는다.
- 동의를 뺄 때(권한, 서비스, 사이트, 채널을 모름) 메일의 거부와 채널을 모르는 거부는 `mail_off` 로 남긴다. 문자의 거부는 메일을 끄지 않는다.

질문과 숫자(`src/lib/import-ask.ts`). 콘솔과 MCP 가 이 함수 하나를 쓴다.

```ts
askImport({ ws, text, name?, L, tz?, answers?, can, from?, site? }): Promise<{ plan: Plan; view: Omit<PlanView, "token" | "expires_at"> } | PlanFail>
```

- `answers` 는 받은 값 그대로 넘긴다. 함수가 `cleanAnswers` 로 아는 모양만 남긴다. `site` 는 from=term 일 때만 쓴다.
- 반영할 계획은 `plan` 이고 `cmd_import_begin` 의 `p_new` 는 `plan.summary.contacts_created` 다. 임시 저장(draft) 고객은 이름, 회원 번호, 이메일, 휴대폰이 모두 없어 파일의 고객과 맞을 수 없으므로 새 고객 수에 따로 더할 것이 없다.
- 답하지 않은 질문은 그럴듯한 값을 가정해 대상 수를 센다. 그 답에 달린 숫자(`consents_saved`, `consents_existing`, `ad_mail`, `ad_sms`, `opted_out`, `old_consents`)는 null 이다. `terms` 는 `enable_term` 을 답하기 전에만 null 이다. 따라서 `ready` 가 거짓인 계획은 반영하지 않는다.
- 고객 가져오기의 `import.previewed` payload 에는 `import.applied` 와 같은 이름의 `consents_saved`, `consents_existing`, `items_created`, `texts_created` 가 있다. 콘솔은 처음 올릴 때(`plan`, `preview`), MCP 는 `dry_run` 마다 남긴다. 답하지 않은 질문 때문에 `consents_saved` 가 null 이면 네 수 모두 null 이다. 0 으로 적지 않는다. `from=term` 에서 `terms` 를 답하지 않았으면 `texts_created` 도 null 이다. `items_created`, `texts_created` 는 `items_new` 의 개수와 `texts_new` 다. 대화와 설문 응답 가져오기의 `import.previewed` 에는 네 키가 없다.
- `consents_saved` 는 새로 저장하는 동의(granted)이고 이력으로만 남는 것도 센다. 철회는 세지 않는다.
- 이용약관 동의는 동의한 날이 비면 가입일을 쓴다. 동의한 날 질문은 광고 수신 등 나머지 동의만 묻는다(답 없이 부르는 `preview` 는 그대로 뺀다).
- 스티비 파일을 수신 거부한 사람의 것으로 답하면 동의한 날을 묻지 않고, 날이 빈 광고 동의는 뺀다.
- `consented_only` 는 저장할 동의가 있는 고객을 남긴다. 이미 있는 고객의 거부(철회, 발송 메일 끄기)는 한도에 세지 않고 빠지면 광고가 계속 나가므로 함께 남긴다.
- `ready` 는 남은 필수 질문과 오류가 없고, 한도 안이고, 저장할 것이 있을 때 참이다.
- `columns[].to` 는 `answers.columns` 에 넣는 자리 값이다. 어디에 넣을지 모르는 열과 추가 필드로 가는 열은 `extra` 이고 `to_label` 이 지금 갈 곳이다.
- `columns[].dest`, `dests` 는 화면의 열 표다. 값은 알아본 자리(ColRole), `new`(새 추가 필드), `field:<id>`, `memo`, `skip` 이다. 알아본 자리를 고르면 화면은 `columns`, `extra` 에서 그 열을 지우고, 나머지는 `columns[i] = "extra"` 와 `extra[열 이름]` = `field`, `field:<id>`, `memo`, `skip` 을 보낸다. 알아봤거나 필드 이름과 같은 열을 이렇게 옮기면 `extra:<열 이름>` 질문은 만들지 않는다.
- `found` 는 `columns` 의 `dest` 이름이다(`new` 는 열 이름). 메모, 가져오지 않는 열, 날짜와 증빙을 보태는 열, 질문으로 묻는 열은 빠진다.
- `ad_channel` 질문의 문장은 파일에 적힌 동의 값(Y 등)을 넣는다. 표시 열 없이 날짜 열만 있으면 값이 없는 문장이다.

질문 순서: `enable_term`, `site`, `extra:<열 이름>`, `stibee_mail`, `ad_channel`, `no_date`, `terms`. 조건은 번호 15, 23 이고, `enable_term` 이 `skip` 이면 동의 질문(`ad_channel`, `no_date`, `terms`)은 나오지 않는다. 답하지 않은 필수 질문은 `ready: false` 로 막는다. 동의 열이 있어도 값이 모두 비면 동의가 없는 파일로 보고 `enable_term` 질문과 동의 안내를 내지 않는다(`from=term` 은 동의를 가져오러 연 창이라 그대로 낸다).

`preview` 와의 호환: 고객 가져오기 창은 `plan` 과 `answer` 를 쓰고 `preview` 는 대화 기록 가져오기 화면이 쓴다. `kind=contacts` 의 `preview` 는 질문을 하지 않는 방식(`legacy`)으로 부른다. 이때 `no_date` 는 `drop`, `enable_term` 은 `skip`, `terms` 는 `none`, `extra` 는 지금 기본값(건너뛰기)이고 `ready` 로 막지 않는다. 사이트를 모르면 동의를 빼고 고객만 가져온다. 스티비 파일에서 사이트를 고르지 않으면 지금처럼 `import_blocked`(site_missing)이고, 항목이 없는 것은 더는 막지 않고 만든다. 동의를 뺀 줄은 이유와 함께 `skips` 목록에도 넣고(`imported: true`), 가져오기 기록의 건너뛴 수에는 세지 않는다. 약관과 동의가 꺼져 있거나 권한이 없어 뺀 줄도 이 목록에 있다. 동의를 뺄 때의 동의 열과 가입일 열은 지금처럼 새 필드나 메모로 고를 수 있다.

## 3. 콘솔 API

`/api/console/[ws]/import`. 지금 있는 `preview`, `apply`, `undo`, `cancel`, `?template`, `?skips` 는 그대로 쓰고 아래를 더한다.

| 요청 | 하는 일 |
|---|---|
| `POST ?action=plan&kind=contacts&from=lead\|term\|set&name=&site=` (본문: 파일) | 파일을 올리고 `PlanView` 를 받는다. from=term 이면 site 가 필수이고 사이트를 묻지 않는다 |
| `POST ?action=answer` `{token, answers?}` | 답 전체를 보내고 다시 계산한 `PlanView` 를 받는다. 파일은 다시 올리지 않는다. `answers` 를 빼면 보관한 답 그대로 계산한다(다시 열기) |
| `GET` (질의 없음) | 최근 고객 가져오기 `{recent: RecentImport[]}` |
| `GET ?template=contacts&from=term&site=<id>` | 약관 템플릿 CSV |
| `POST ?action=apply` `{token, n, import_id}` | 지금 응답에 `saved`(지금까지 저장한 고객 수)를 더한다. 필수 질문이 남았으면 409 `not_ready`, 한도를 넘으면 409 `over_limit` `{after, limit}` |
| `GET ?open=1&kind=` | 이어서 할 수 있는 것: 올린 사람의 시작 전 계획과, 같은 권한이 있는 멤버의 멈춘 가져오기 `{token, import_id, next, total, file_name, at, by, from, site, mine, contacts}` |
| `POST ?action=undo_preview` `{import_id}` | `{remove_contacts, keep_contacts, revert_contacts, void_consents, remove_conversations, keep_conversations, until}`. `keep_conversations` 는 가져온 뒤 새 메시지가 있어 남는 대화다 |
| `GET ?result=<import_id>` | 결과 CSV. 24시간이 지났거나 되돌렸으면 410 |
| `GET ?skips=<token>` | 건너뛰는 줄 CSV(지금과 같다) |

```ts
type PlanView = {
  token: string; expires_at: string;
  file: { name: string; rows: number; stibee: boolean };
  columns: { i: number; header: string; example: string; to: string; to_label: string; choices: { value: string; label: string }[]; dest: string; dests: { value: string; label: string }[] }[];
  found: string[];                         // "파일에서 찾은 정보" 줄의 이름
  questions: Question[];                   // 물을 순서
  left: number;                            // 답하지 않은 필수 질문 수
  ready: boolean;                          // 가져오기를 누를 수 있는지
  nothing_to_save: boolean;                // 고객도 동의도 그대로
  numbers: Numbers;
  pending: (keyof Numbers)[];              // 답을 기다려 null 이지만 0 이 아닐 숫자. 화면은 이 줄을 "-" 로 보이고, 여기 없는 null 줄은 숨긴다
  skipped: { row: number; reason: string }[];     // 건너뛰는 줄(앞 200줄)
  no_consent: { row: number; reason: string }[];  // 동의 없이 가져오는 고객(앞 200줄)
  unread: { row: number; reason: string }[];      // 고객은 가져오고 모르는 발송 메일 받기 값은 반영하지 않은 줄(앞 200줄)
  notices: { code: "no_term_permission" | "term_off" | "consents_dropped"; text: string }[];
  limit: { over: boolean; after: number; max: number | null; consented_only: { contacts: number; after: number } | null };
  errors: { field: string; code: string; text: string }[]; // 문구 날짜 같은 답의 오류. 있으면 ready 는 false
};
type Question = {
  id: string; required: boolean; count: number | null; text: string; // text 는 사전에서 고른 문장(MCP 도 같은 문장)
  options: { value: string; label: string; hint?: string; count?: number }[];
  answer: string | null;
};
type Numbers = {                          // null 은 답을 기다리는 숫자(화면은 "-")
  contacts: number; new: number; existing: number;  // contacts = new + existing. 줄이 아니라 사람
  consents_saved: number | null; consents_existing: number | null;
  ad_mail: number | null; ad_sms: number | null; opted_out: number | null; terms: number | null;
  items_new: string[]; texts_new: number; tags_new: number; tag_names: string[]; fields_new: string[];
  mail_off: number; old_consents: number | null;    // old_consents: 동의한 지 2년이 지난 고객
  total_after: number; skipped: number; no_consent: number;
};
```

- `action=plan` 은 읽지 못한 파일에 422 `{error, message}` 를 준다(`empty`, `missingColumn`, `tooManyRows`, `tooLarge`). 고객 줄이 하나도 없는 파일(머리글과 예시 줄뿐)도 `empty` 다. 창의 파일 단계(`ImportFileStep`)는 이 `error` 값으로 문장을 고른다.
- `plan` 과 `answer` 의 응답에는 `answers`(보관한 답에서 아는 모양만 남긴 `Answers`)도 있다. 다시 연 화면은 붙여넣은 문구, 고른 열 자리, `consented_only` 를 여기서 되살린다. MCP dry_run 에는 없다.
- `limit.max` 가 null 이면 한도가 없다. `consented_only` 는 저장할 동의가 있는 고객만 가져오면 한도에 들어갈 때만 채운다.
- `ad_mail`, `ad_sms` 는 가져온 뒤 그 항목이 동의 상태인 고객 수다. 거부를 그대로 둔 고객은 빼고 `opted_out` 에 센다. 이 파일로 발송 메일이 꺼지는 고객(`mail_off`)은 동의가 저장돼도 `ad_mail` 에서 뺀다. 그 광고 메일 동의는 이력으로만 저장한다. 이번에 처음 끄는 고객은 `opted_out` 에 세지 않는다.
- 오류 코드: `terms_date_not_before_current`(지금 쓰는 문구보다 앞선 날짜가 아님), `terms_date_future`, `terms_text_incomplete`(문구나 날짜가 비었거나 날짜가 아님). 문장은 번호 20 을 그대로 쓴다. 이미 있는 같은 문구(시행일과 본문이 같음)는 날짜를 따지지 않고 그대로 쓴다.
- 보관: `attachments` 버킷 `<ws>/imports/<token>.src`(올린 파일과 답), `<token>.json`(계획), `<import_id>.result.csv`(결과). 원본과 계획은 반영을 마치거나 취소하면 바로, 아니면 24시간 뒤에 지운다. 결과는 24시간 뒤에 지운다.
- 약관과 동의 켜기: 연동 화면의 저장 동작을 공통 함수로 꺼내 쓴다(`workspaces.settings.services`, 이벤트 `workspace.services_updated`, 권한 `workspace.settings`). `cmd_import_begin` 이 통과한 뒤, 0번 조각 전에 켠다. 되돌려도 끄지 않는다.

대화 기록의 확인 단계(3/4). `POST ?action=preview&kind=conversations&name=&site=<id>`(본문: 파일)의 응답이다. 사이트를 바꾸면 `site=` 를 주고 파일을 다시 올린다.

```ts
type ConversationPreview = {
  token: string; file_name: string; chunks: number;
  skips: { row: number; reason: string }[];          // 건너뛰는 줄(앞 50줄). 전체는 ?skips=<token>
  sites: { id: string; name: string; domain: string }[]; // 멤버가 문의를 볼 수 있는 사이트(만든 순서). 1개 이하이면 고르기를 보이지 않는다
  site: string | null;                                // 대화가 붙을 사이트. 목록이 비면 null
  summary: {
    conversations: number; messages: number;          // 가져오는 수. 이미 있는 대화와 그 메시지는 뺀다
    conversations_existing: number;                   // 이미 있는 대화
    contacts_created: number;                         // 새 고객
    skipped: number;                                  // 건너뛰는 줄
    limit: { over: boolean; after: number; max: number | null }; // over 이면 apply 가 409 over_limit 이다
    first?: {                                         // 첫 대화의 앞 다섯 줄(시각 순)
      conv: string; name: string; status: string;
      msgs: { who: string; body: string; at: string; note: boolean }[]; // at 은 "2025. 11. 3. 10:12" 모양(워크스페이스 시간대), note 는 운영자 메모
    };
  };
};
```

- 처음 값은 앱에 표시하는 사이트, 없으면 먼저 만든 사이트다(볼 수 있는 것 가운데). `site=` 가 목록에 없으면 403 `forbidden` 이다.
- 워크스페이스에 사이트가 없으면 사이트 없이 들어간다. 사이트는 있는데 볼 수 있는 것이 하나도 없으면 목록이 비고, 지금처럼 기본 규칙의 사이트에 붙는다.
- 볼 수 있는 사이트는 계정의 `conversation.read.all`, `conversation.read.assigned` 로 판정한다. 콘솔과 MCP 가 같다.

구현에서 정한 것:

- `GET ?open=1&kind=` 의 응답은 `{open: [{token, import_id, next, total, file_name, at, by, from, site, mine, contacts}]}` 다. `by` 는 올린 사람의 이름, `mine` 은 내가 올렸는지, `contacts` 는 저장한 고객 수다. 시작 전 계획은 `import_id` 가 null, `next` 가 0 이고, `from`, `site` 는 올린 화면이다(화면은 같은 곳에서 올린 것만 다시 연다). 멈춘 가져오기도 `plan` 으로 올렸으면 `from`, `site` 가 있고, `preview` 로 올린 것은 null 이다. `kind=form_responses` 는 `form_id` 도 받는다. 동의가 든 가져오기는 `term.write` 가 있어야 보인다.
- 다시 열기: `open` 에서 시작 전 토큰을 찾아 `answer` 를 `answers` 없이 부른다. 올린 지 24시간까지다.
- `plan` 으로 새 파일을 올리면 그 사람의 시작 전 계획은 모두 버린다(어느 화면에서 올렸든). 새 파일을 읽지 못하면(422) 앞의 것을 둔다.
- 올린 사람이 아닌 사람이 시작 전 토큰을 쓰면 404 `not_found`, 없거나 만료됐으면 410 `plan_gone`, 시작한 계획의 답을 바꾸면 409 `order` 다.
- 시작한 계획에 `answers` 없이 `answer` 를 부르면 다시 계산하지 않고 시작할 때의 `PlanView` 를 준다(이어서 하는 화면이 같은 숫자를 보인다). 이어서 할 권한이 있는 멤버도 받는다. 동의가 들었는데 `term.write` 가 없으면 403 이다.
- 마지막 조각의 응답을 못 받고 `apply` 를 다시 보내면, 계획은 이미 지웠지만 끝난 가져오기의 `{done: true, import_id, counts, saved}` 를 준다.
- `over_limit` 과 `not_ready` 의 409 에는 화면에 그대로 보일 `message` 가 있다.
- 0번 조각을 다시 보내면 같은 토큰의 가져오기를 이어 간다(새로 만들지 않는다).
- 24시간이 지난 원본과 계획은 열 때 바로 지우고, 열지 않은 것은 매시 크론(`/api/cron/collect`)과 파기 크론이 지운다.

최근 가져오기(`contact.edit`, 고객 가져오기만, 새것부터):

```ts
type RecentImport = {
  import_id: string; status: "applied" | "running"; file_name: string; at: string; by: string | null;
  contacts: number;              // 저장한 고객 수
  undo_until: string | null;     // 되돌릴 수 있을 때만. 지난 것이거나, 동의가 들었는데 term.write 가 없으면 null
  token: string | null; next: number | null; total: number | null; // 이 사람이 이어서 할 수 있는 멈춘 가져오기만
};
```

- `at` 은 `coalesce(applied_at, created_at)` 이다. 이 시각에서 24시간 안의 것은 모두(100개까지), 지난 것은 가장 최근 하나를 준다. 되돌린 것은 없다.
- 이어서 하기는 `apply` 에 `{token, n: next, import_id}` 를 `total` 까지 차례로 보낸다.

템플릿(UTF-8 BOM, 예시 두 줄은 "(예시)"로 시작해 건너뛴다). 사이트 언어의 머리글이다.

- 고객(`?template=contacts`): 지금 열에 "이용약관 동의일", "이메일 광고성 정보 수신 동의일", "문자 광고성 정보 수신 동의일"을 더하고 추가 필드가 뒤에 온다.
- 약관(`from=term&site=`, `contact.edit` 와 `term.write`): 이름, 이메일, 휴대폰, 회원 번호, 위의 세 동의일, 그 사이트의 나머지 항목마다 "<항목 이름> 동의일", 그 뒤에 메모, 태그, 발송 메일 받기, 메일 끈 시각, 추가 필드다. 사이트 열과 한 줄에 동의 하나인 열(동의 항목, 상태, 시각, 문구 버전)은 없다. 항목의 동의일로 읽히지 않는 이름은 뺀다.
- 예전 템플릿으로 만든 파일은 그대로 읽힌다.

건너뛰는 줄 CSV(`?skips=`)는 고쳐서 그대로 다시 올릴 수 있다. 이유 열은 늘 마지막이고 다시 읽을 때 무시한다. 고객 파일을 읽을 때는 `csvCell` 이 수식 막기로 붙인 `'` 를 뗀다.

결과 CSV 열: 줄 번호, 결과(새 고객, 이미 있는 고객, 건너뜀), 이유, 저장한 동의, 이메일 또는 휴대폰. `csvCell` 의 엑셀 수식 막기를 쓴다.

- 고객 가져오기만 만든다. 마지막 조각을 반영할 때 콘솔과 MCP 모두 만든다(`import-store.ts` 의 `writeResult`, 줄 정보는 `Plan.lines`). 언어는 계획을 만든 사람의 것이다.
- 파일의 데이터 줄이 한 번씩 나온다(빈 줄과 예시 줄은 뺀다). 화면의 숫자는 사람 수라서, 같은 고객의 둘째 줄부터는 이유에 "N번 줄과 같은 고객이에요"가 붙는다. 이 표시가 없는 "새 고객", "이미 있는 고객" 줄 수가 `new`, `existing` 과 같다. 저장한 동의도 처음 줄에만 적는다.
- "저장한 동의"는 이 가져오기가 실제로 넣은 이력이다(철회는 "항목(거부)").
- 끝나지 않았거나 고객 가져오기가 아니면 404 `not_found`, 24시간이 지났거나 되돌렸으면 410 `result_gone` 이다.

## 4. MCP 와 공개 API

- `import_contacts_csv`: 지금 인자(`csv`, `dry_run`, `site_id`, `stibee_mail`, `extra_columns`)에 `enable_term`, `ad_channel`, `no_date`, `terms`, `terms_texts`, `columns`, `consented_only` 를 더한다. 값은 `Answers` 와 같고 `site_id` 는 `site`, `extra_columns` 는 `extra` 다. dry_run 은 `PlanView` 에서 token 과 expires_at 을 뺀 것을 돌려준다. 필수 질문이 남은 채 반영하면 쓰지 않고 `{"error": "questions_left", "questions": [...]}`, 한도를 넘으면 `{"error": "over_limit", "after", "limit"}` 다. 질문과 숫자는 콘솔의 from=lead 와 같다. 거절 응답은 도구 오류이고 본문과 `structuredContent` 에 같은 값을 둔다. 문구 날짜 같은 답의 오류가 있으면 `{"error": "invalid_answers", "errors": [...]}`, 동의한 고객만 가져오면 한도에 들어갈 때 `over_limit` 에 `consented_only` 도 둔다. 대화와 설문 응답 도구의 반영도 `over_limit` `{after, limit}` 다. `enable_term: "on"` 은 콘솔처럼 시작이 통과한 뒤에 약관과 동의를 켠다. 지금 인자만 쓰는 호출은 남은 필수 질문이 없으면 그대로 반영되고, 사이트가 여럿인데 `site_id` 가 없거나 넣을 자리를 모르는 열의 처리를 적지 않은 호출은 `questions_left` 다.
- `import_conversations_csv`: 인자 `csv`, `dry_run`, `site_id`(대화를 붙일 사이트, 볼 수 없는 사이트면 권한 거부). 응답은 `{dry_run, ...summary, sites, site, skipped_rows, skipped_rows_truncated}` 이고 `summary` 는 콘솔 preview 와 같은 값이다. 반영하면 `import_id` 와 `applied`(DB 의 counts, `conversations_existing` 포함)를 더한다.
- `undo_import`: `dry_run`(기본 false)이 참이면 undo_preview 와 같은 수를 돌려준다. 응답은 `{dry_run: true, import_id, remove_contacts, keep_contacts, revert_contacts, void_consents, remove_conversations, keep_conversations, until}` 다. DB 함수는 계정의 권한만 보므로, 되돌릴 동의가 있으면 MCP 가 토큰의 `term.write` 도 확인한다.
- `search_contacts` 와 콘솔 고객 목록: `import_id`(콘솔 주소는 `?imp=<id>`)로 거른다. 기준은 `import_contacts` 다. uuid 가 아니거나 없는 id 는 0명이다. 다음 쪽은 콘솔 `?page=<n>`(가져오기 조건이 있을 때, 300명씩), MCP `page`(`limit` 명씩)다.
- `record_consent`, `POST /api/v1/consents`: 항목마다 `path`(200자), `evidence`(1000자), `ip` 를 받는다. meta 의 `path`, `evidence`, `subject_ip` 에 둔다. `source: "import"` 는 표시일 뿐이고 크레딧은 지금처럼 빠진다.
- 동의 조회의 `at` 은 `consents.event_id` 가 가리키는 이벤트의 `occurred_at` 이다.

## 고객 목록의 자리(2/4)

- 돌아온 목록은 `?imp=<가져오기 id>` 로 연다. 열은 고객, 사이트, 광고 수신, 이용약관 동의, 유입이다.
- 광고 수신과 이용약관 동의 칸의 값은 `importCells`(`src/lib/crm-data.ts`)가 지금 `consents` 에서 읽는다. 광고 수신은 메일, 문자 항목(template_key)만 보고 야간 광고는 세지 않는다. 받는 채널이 없고 거부한 것이 있으면 "수신 거부"다.
- "가져온 고객 되돌리기"는 `undo_until` 이 있는 가장 최근 가져오기 하나를 되돌린다.

## 5. 지난 발송 (4/4)

DB 는 `20261228090000_import_sends.sql` 하나다. 앱 코드보다 먼저 적용한다. 가져온 발송은 `sends.import_id` 가 있는 발송이고, 본문과 받는 사람 줄이 없다.

| 열 | 뜻 |
|---|---|
| `sends.import_id` | 가져오기 id. 있으면 가져온 발송이다 |
| `sends.imported_recipients` | 파일의 받은 사람 수(int, 없으면 null). `recipient_count` 는 0 이다 |
| `sends.imported_open_rate`, `sends.imported_click_rate` | 열람률, 클릭률. 0-100 의 % 값(numeric(5,2), 없으면 null) |

`cmd_import_sends(p_account, p_ws, p_file, p_rows, p_skipped=0, p_via='console', p_token=null, p_sha256=null, p_file_rows=null)`

- `p_rows`: 계획이 건너뛰지 않은 줄 전부(`[{subject, date: "YYYY-MM-DD", time: "HH:MM" | null, recipients, open_rate, click_rate}]`). 날짜와 시각은 한국 시각이다. 이미 있는 줄도 그대로 넘긴다. DB 가 센다. 조각으로 나누지 않고 한 번에 부른다.
- 반환: `{import_id, sends_created, sends_existing, skipped}`. 새로 넣을 것이 없으면 `import_id` 는 null 이고 `imports` 에 남기지 않는다.
- 같은 `p_token` 으로 다시 부르면 처음 결과를 준다.
- 같은 제목(200자로 자른 값)과 보낸 날의 가져온 발송이 n 개 있으면 파일의 같은 줄 가운데 n 개를 건너뛴다.
- `sent_at`: 파일의 날짜와 시각. 시각이 없으면 정오이고, 아직 안 된 시각이면 가져온 시각이다.
- 오류: `forbidden:send.write`, `bad_import_row`(제목이나 날짜가 비었거나 오늘보다 뒤). 비율이 0-100 밖이면 check 제약 위반이다.

되돌리기는 `cmd_import_undo(p_account, p_import)` 그대로다. 반환은 `{removed_sends}` 다. `cmd_import_undo_preview` 는 발송 수를 주지 않으므로 `imports.counts.sends_created` 를 읽는다.

이벤트: `import.applied`, `import.undone` 에 `kind: "sends"`, `sends_created`, `sends_existing`, `skipped`(undone 은 `removed_sends` 도). 발송마다 `send.imported` `{send_id, import_id, sent_at, imported: true, visibility: "internal"}`. `import.previewed` 는 앱 서버가 낸다.

`cmd_send_create` 의 `p_from` 과 `cmd_send_test_sent` 는 가져온 발송이면 `send_imported` 로 거절한다.


### 콘솔 API

`/api/console/[ws]/import`. 권한은 `send.write` 다. 권한이 없으면 403, 잠긴 워크스페이스는 콘솔의 다른 쓰기와 같이 POST 401(GET 은 리다이렉트)이다. 요금제와 고객 한도는 보지 않는다. 고객 가져오기와 달리 질문, 조각, 이어서 하기가 없다.

| 요청 | 응답 |
|---|---|
| `GET ?template=sends` | 템플릿 CSV |
| `GET ?kind=sends` | `{recent: [{import_id, sends, at, undo_until}]}`. 24시간 안의 반영한 가져오기, 새것부터. 되돌린 것은 없다. "가져온 발송 되돌리기"는 `recent[0]` 을 되돌린다 |
| `POST ?action=preview&kind=sends&name=` (본문: 파일, `x-gzip: 1` 이면 gzip) | `SendsView` 와 `token`, `file_name`. 읽지 못하면 422 `{error: "empty" \| "missingColumn" \| "tooManyRows", message}`, 10MB 를 넘으면 413 `{error: "too_large", message}` |
| `POST ?action=apply` `{token}` | `{import_id, n: 0, total: 1, done: true, counts: {sends_created, sends_existing, skipped}, saved}`. `saved` 는 `sends_created` 다. 새로 넣을 것이 없으면 `import_id` 는 null 이다. 올린 사람이 아니면 404, 계획이 없으면 410 `plan_gone` |
| `POST ?action=cancel` `{token}` | `{ok: true}` |
| `GET ?skips=<token>` | 건너뛰는 줄 CSV(원래 열과 이유). 반영하면 계획과 함께 지워진다 |
| `POST ?action=undo_preview` `{import_id}` | `{remove_sends, until}` |
| `POST ?action=undo` `{import_id}` | `{ok: true, removed_sends}`. 24시간이 지나면 409 `undo_expired`, 이미 되돌렸으면 409 `undo_done` |

```ts
type SendsView = {
  count: number; existing: number;               // 가져오는 발송, 이미 있는 발송
  from: string | null; to: string | null; period: string | null; // "2025. 3. - 2026. 11."
  avg_open_rate: number | null;                  // 없으면 줄을 보이지 않는다
  preview: { row: number; subject: string; date: string; recipients: number | null; open_rate: number | null; click_rate: number | null }[]; // 늦은 7개
  skipped: number; skips: { row: number; reason: string }[];  // 앞 200줄(MCP 는 100줄)
};
```

### MCP

- `get_import_template` `{kind: "sends"}`: 템플릿 CSV.
- `import_sends_csv` `{csv, dry_run}`(기본 true): `{dry_run: true, ...SendsView, skips_truncated}`. 반영하면 `{dry_run: false, import_id, applied: {sends_created, sends_existing, skipped}, ...SendsView, skips_truncated}`. 읽지 못한 파일은 도구 오류다.
- `undo_import`: 발송 가져오기의 `dry_run` 은 `{dry_run: true, import_id, remove_sends, until}`, 되돌리면 `{undone: true, import_id, removed_sends}` 다.

`import.previewed` 의 payload 는 `{kind: "sends", via, rows, sends_created, sends_existing, skipped}` 다. 미리 보기와 `dry_run` 마다 남긴다.

## 설문 가져오기의 기록과 되돌리기 (가져오기 3/4, 요구 f6ef7bb1 번호 12, 21, 23)

`20261228120000_import_form.sql` 에 있다. `imports.kind` 는 `form`, 권한 키는 `form.manage` 이고 그 설문의 사이트 범위까지 확인한다. 일반 설문 지우기의 `form.delete` 는 그대로다.

- 만들기: `cmd_form_import(p_ws, p_site, p_title, p_questions, p_account, p_import, p_via, p_file, p_meta)`. `p_import` 는 호출자가 정하는 가져오기 id 다(null 이면 DB 가 정한다). 같은 id 로 다시 부르면 새로 만들지 않고 처음 결과를 준다. 반환은 `{form_id, count, import_id}`. `p_import` 는 null 이어도 키를 보내야 새 서명이 골라진다.
- 새 서명은 `form.created` `{form_id, via: "import", import_id, imported: true}`(`p_meta` 를 덧씌운다)와 `import.applied` `{import_id, kind: "form", via, form_id, questions}` 를 같은 트랜잭션에서 낸다. **새 서명을 쓰는 앱 코드는 `formOp` 의 `form.created` 를 내지 않아야 한다.**
- 예전 서명(4개 인자)은 배포가 끝날 때까지 남긴다. 기록과 이벤트가 없다.
- `imports.form_id` 가 만든 설문이다. 응답 가져오기의 기록을 읽는 곳은 `kind = 'form_responses'` 로 거른다.
- 되돌리기: `cmd_import_undo` 가 설문을 지우고 `form.deleted` `{form_id, form_name, site_id, import_id, imported: true}` 와 `import.undone` `{import_id, kind: "form", form_id, questions, removed_forms: 1}` 를 낸다. 반환은 `{removed_forms: 1, questions}`.
- 되돌리지 않는 경우(위에서부터 먼저 걸리는 코드): `import_already_undone`, `import_undo_expired`(24시간), `form_not_found`(이미 지움), `forbidden:form.manage`, `import_form_has_responses`(임시 저장이 아닌 응답, 가져온 응답 포함), `import_form_published`(한 번이라도 공개), `import_form_edited`(이름, 질문, 설정, 사이트를 바꿈). 보관은 고친 것이 아니고, 값을 바꾸지 않고 저장한 것도 고친 것이 아니다.
- 되돌릴 수 있는지만 볼 때는 `cmd_import_undo_preview` 를 부른다. 같은 코드로 거절하고, 되돌릴 수 있으면 수가 모두 0 이다.
- `import.previewed` 는 서버가 낸다(DB 는 미리 보기를 기록하지 않는다).

### 앱 서버 (티켓 b4f0c018)

`/api/console/[ws]/form-import`. 만들기와 미리 보기는 `site_id` 가 필요하고 그 사이트의 `form.manage` 를 본다.

| 요청 | 응답 |
|---|---|
| `POST ?action=preview&site_id=` (본문: CSV) | `{total, required, changed, lines, questions, warnings}`. `questions` 는 전부이고, 유형을 바꾼 질문은 `from`(파일에 적힌 원래 유형, 칸이 비면 `""`, 바꾸지 않았으면 `null`)과 `note`(이유)가 있다. `warnings` 는 건너뛰는 줄(질문이 빈 줄) 전부다. `import.previewed` `{kind: "form", via, questions}` 를 낸다 |
| `POST ?action=create&site_id=&title=&name=&import_id=` | `{ok, form_id, count, import_id}`. `name`(파일 이름)과 `import_id`(호출자가 정하는 uuid)는 없어도 된다 |
| `POST ?action=undo&import_id=` | `{ok, removed_forms, questions}`. 되돌릴 수 없으면 409 `{error, message}`. `error` 는 `undo_done`, `undo_expired`, `form_gone`, `form_has_responses`, `form_published`, `form_edited` |

- `formImports(ctx, forms)` (`src/lib/forms-data.ts`): `forms` 는 `loadSiteForms` 결과 전체(보관 포함)다. `fresh` 는 가져온 지 24시간 안이고 응답이 없는 설문 id, `undo` 는 가장 최근 가져오기를 되돌릴 수 있으면 `{import_id, form_id}`, 아니면 `null` 이다.
- `formQuota(ws)`: `{limit, used, blocked}`. DB 트리거처럼 워크스페이스 전체 설문을 보관한 것까지 센다. `limit: null` 은 무제한이다.
- MCP: `import_form_csv` 는 `import_id` 도 돌려주고, `undo_import` 가 설문을 지운다. 설문의 `dry_run` 은 `{dry_run, import_id, removed_forms, questions, until}` 이다.

# Claude, ChatGPT, Cursor에서 문의 확인하고 답하기

quiry는 MCP 서버를 제공해요. AI 도구에 연결하면 그 도구 안에서 문의를 읽고 답장할 수 있어요. 지금 연결 방법을 확인한 도구는 Claude Code 하나예요. 나머지 도구는 확인하는 대로 이 장에 더해요.

## 연결 방법을 확인한 도구

| 도구 | 상태 | 방법 |
|---|---|---|
| Claude Code | 명령어로 연결 | 아래 순서 |
| Claude, ChatGPT, Cursor 앱 | 확인 전 | 직접 연결해 본 결과가 아직 없어요 |

## Claude Code에 연결하기

1. 콘솔 **설정**에서 **API 토큰**을 열고 토큰을 만들어요. 문의를 읽고 답하는 데 필요한 권한만 줘요. 만드는 순서는 [API 토큰과 MCP](/docs/tokens)에 있어요.
2. **MCP 연결**의 **명령 복사**를 눌러요.
3. `<토큰>` 자리에 만든 토큰을 넣어 터미널에서 실행해요.

```
claude mcp add --transport http quiry https://quiry.me/api/mcp --header "Authorization: Bearer <토큰>"
```

연결한 뒤 Claude Code에 "quiry의 진행 중인 문의를 보여 줘"처럼 말하면 돼요. 할 수 있는 일은 토큰에 준 권한까지예요.

## MCP로 할 수 있는 일

콘솔에서 할 수 있는 일은 MCP로도 할 수 있어요. 권한도 콘솔과 같아서, 토큰에 없는 권한이 필요한 도구는 거절돼요.

| 영역 | 도구 |
|---|---|
| 문의 | `list_conversations` `get_conversation` `get_inbox_summary` `mark_conversation_read` `reply` `add_note` `upload_attachment` `set_typing` `set_status` `assign` |
| 고객 | `search_contacts` `get_contact` `update_contact` `add_contact_tags` `remove_contact_tags` `list_contact_fields` `list_merge_candidates` `merge_contacts` `delete_contact` `list_saved_searches` `save_search` `delete_search` |
| 설문 | `list_forms` `get_form` `create_form` `update_form` `set_form_status` `delete_form` `list_form_responses` `get_form_response` `export_form_responses_csv` `get_form_install_status` |
| 워크스페이스 | `update_workspace` `set_workspace_logo` `set_workspace_theme` `set_workspace_intro` `set_workspace_contact_fields` `set_workspace_faq` `set_workspace_notify` `delete_workspace` |
| 사이트 | `list_sites` `add_site` `delete_site` `update_site_info` `set_site_agent_display` `set_site_intro` `set_site_contact_fields` `set_site_faq` `set_site_theme` `set_site_notify` `set_site_override` `set_site_app_visibility` `set_site_origins` `set_site_page` `rotate_site_identity_secret` |
| 멤버와 권한 | `list_members` `list_invitations` `invite_member` `cancel_invitation` `set_member_status` `list_permission_groups` `save_permission_group` `delete_permission_group` `assign_member_groups` |
| 알림 | `list_notification_settings` `save_notification_rules` `set_notify_sites` `save_email_subscription` `update_subscription` `remove_subscription` `send_test_notification` `subscribe_web_push` `unsubscribe_web_push` `set_adapter_enabled` |
| 발송 | `list_sends` `create_send` `update_send` `send_test` `schedule_send` `cancel_send` `get_send_report` `get_send_settings` `update_send_settings` `list_senders` `create_sender` `update_sender` `list_send_domains` `add_send_domain` `check_send_domain` `remove_send_domain` |
| 웹훅 | `add_webhook` `update_webhook_url` `save_webhook_config` `delete_webhook` `preview_webhook` `test_webhook` `list_webhook_deliveries` `reveal_webhook_secret` `rotate_webhook_secret` |
| 토큰과 앱 | `list_api_tokens` `create_api_token` `update_api_token` `revoke_api_token` `list_oauth_clients` `create_oauth_client` `revoke_oauth_client` `list_connected_apps` `revoke_connected_app` |
| 내 계정 | `get_my_profile` `save_my_profile` `upload_avatar` `set_presence` `clear_presence` `delete_my_account` |
| 기록과 내보내기 | `list_events` `export_workspace` `export_contacts_csv` |
| 가져오기 | `get_import_template` `import_contacts_csv` `import_conversations_csv` `get_form_question_template` `import_form_csv` `get_form_import_template` `import_form_responses_csv` `import_sends_csv` `undo_import` |
| 약관 항목 | `list_consent_items` `get_consent_item` `create_consent_draft` `update_consent_draft` `publish_consent_text` `notify_consent_text` `preview_consent_notice` `copy_consent_items` `get_term_notice` `update_term_notice` |

발송 메일의 버튼 블록(`btn`)에는 `color`(예: `#3A79E3`)를 넣을 수 있어요. 형식이 틀린 값은 버려지고, 비우면 발송 설정의 기본 버튼 색을 써요. 기본 버튼 색은 `get_send_settings`, `update_send_settings`의 `btn_color`로 읽고 바꿔요. 버튼 글자는 버튼 색에 맞춰 흰색이나 검정으로 정해져요.

사이트별 보내는 사람은 `list_senders`, `create_sender`, `update_sender`로 다뤄요. 읽기는 `send.read`, 만들기와 고치기는 `send.write` 권한이 필요해요(`list_senders`는 `send.write`나 `send.deliver`만 있어도 돼요). 삭제 도구는 없어서 지우기는 콘솔에서 해요.

| 인자 | 뜻 |
|---|---|
| `name` | 보내는 이름 |
| `local_part` | 주소에서 `@` 앞부분 |
| `domain_id` | 인증한 메일 도메인의 id. `list_send_domains`로 확인해요 |
| `sites` | 연결할 사이트 id 목록. 하나 이상이어야 해요. id는 `list_sites`로 확인하고, 이 도구에는 `site.settings.read` 권한이 필요해요 |
| `reply_to` | 답장 받을 주소 |
| `company`, `footer_address`, `contact` | 꼬리말의 회사 이름, 주소, 연락처 |

`create_sender`에는 `name`, `local_part`, `domain_id`, `sites`를 꼭 넣어요. `update_sender`는 `sender_id`와 바꿀 값만 넘기면 나머지는 그대로예요. `sites`를 넘기면 연결한 사이트 전체가 그 목록으로 바뀌어요. 답장 주소와 꼬리말 값은 빈 문자열을 넘기면 지워져요.

거절되면 이런 오류가 나요.

| 오류 | 까닭 |
|---|---|
| `sender_domain_required` | 도메인이 인증 전이거나 이 워크스페이스의 도메인이 아니에요 |
| `sender_site_taken` | 고른 사이트에 이미 다른 보내는 사람이 있어요 |
| `sender_forbidden` | 사이트 둘 이상을 한 사람에게 묶는 것은 Business 요금제에서만 돼요 |
| `sender_not_found` | 이 워크스페이스에 없는 보내는 사람이나 사이트예요 |
| `sender_invalid` | 이름, 주소 앞부분, 사이트 목록이 비었거나 형식이 틀렸어요 |

`send_test`는 이 워크스페이스 멤버의 주소로만 시험 메일을 보내요. 주소는 `list_members`로 확인해요. 멤버가 아닌 주소가 하나라도 섞이면 아무에게도 가지 않고 `send_not_member` 오류가 나요. 초대를 아직 받아들이지 않은 사람은 `list_members`에 나와도 멤버가 아닌 주소로 봐요. 사람 수 제한은 없고 크레딧은 빠지지 않아요.

발송 도메인은 `list_send_domains`, `check_send_domain`이 레코드마다 `status`(`success`, `failed`, `pending`)를 돌려줘요. 소유 확인 TXT(`_quiry.<도메인>`, `purpose`가 `ownership`)가 맨 앞에 와요. 이 TXT를 먼저 넣고 확인하면 DKIM 값 세 줄이 나오고, DKIM까지 통과하면 도메인이 verified예요. 도메인마다 `txt_state`, `dkim_state`가 따로 오고, 인증 전에는 `reason`이 `txt_unverified`나 `dkim_unverified`예요. MAIL FROM은 선택이에요. `check_send_domain`은 MAIL FROM 확인도 다시 시작해요.

`get_conversation`의 `conversation.notify_declined_at`은 고객이 알림 연락처 카드에서 "다음에 할게요"를 누른 시각이고, 누르면 `list_events`에 `conversation.notify_declined`가 한 줄 남아요.

`search_contacts`는 이름, 이메일, 휴대폰, 회원 번호가 모두 없는 임시 고객을 기본으로 뺀 목록을 돌려줘요. `total`과 `matched`에도 세지 않아요. 임시 고객까지 보려면 `include_drafts: true`를 넘기세요. 이때 고객마다 `draft` 값이 붙고, `get_contact`로 임시 고객을 열어도 `draft: true`가 보여요. `save_search`도 같은 `include_drafts` 옵션을 받아요.

설문으로 시작한 문의는 `list_conversations`의 `started_via`와 `form_id` 필터로 거를 수 있어요. 기록(`list_events`)과 웹훅 이벤트에는 `conversation.created`에 `started_via`, `form_id`, `response_id`가 붙고, 설문 이벤트로 `form.created`, `form.updated`, `form.status_changed`, `form.deleted`, `form.locked`, `form.unlocked`가 있어요. 웹훅에서는 **설문 변경**을 켜야 설문 이벤트를 받아요.

`list_conversations`에 `grouped=true`를 주면 결과에 `form_groups`가 더해져요. 콘솔 목록과 같은 규칙으로 묶은 값이고, 설문으로 시작해 아직 답장도 추가 메시지도 없는 진행 중 문의를 같은 설문끼리 2개부터 묶어요. 각 묶음에는 `form_id`, `form_title`, `count`, `unread`, `latest_at`, `conversation_ids`가 들어 있어요. `q`로 검색하면 `form_groups`는 비어 있어요. 묶음의 문의를 한꺼번에 종료할 때는 `conversation_ids`를 `set_status`에 넘겨요(한 번에 100개까지).

파일을 보낼 때는 `upload_attachment`로 먼저 올리고, 받은 경로를 `reply`나 `add_note`에 붙여요. 한 메시지에 5개, 파일 하나에 10MB까지예요.

`reply`에는 `ai`를 꼭 넣어요. AI가 쓴 글이면 `true`, 사람이 쓴 글을 대신 보내면 `false`예요. `true`면 고객에게 **AI 답변** 표시가 붙고, 이름 자리에는 토큰 이름이 들어가요.

## MCP로 고객과 동의 가져오기

`import_contacts_csv`에 CSV 내용을 `csv`로 넘겨요. 한 번에 1,000,000자까지예요. `dry_run`은 빼면 `true`라서 먼저 무엇이 저장되는지만 알려 줘요. 파일을 준비하는 방법과 저장 규칙은 [고객](/docs/contacts)의 **고객 가져오기**에 있어요.

| 인자 | 값 | 뜻 |
|---|---|---|
| `site_id` | 사이트 id | 파일 전체의 사이트 |
| `enable_term` | `on`, `skip` | 꺼져 있는 약관과 동의를 켤지 |
| `stibee_mail` | `on`, `off` | 구독 상태 열이 없는 스티비 파일이 구독 중인지 수신 거부인지 |
| `ad_channel` | `mail`, `sms`, `both` | 광고 수신 표시가 메일인지 문자인지 |
| `no_date` | `join`, `drop` | 동의한 날이 빈 고객은 가입일(스티비는 구독일)을 쓸지, 광고 동의를 뺄지 |
| `terms` | `text`, `none` | 이용약관 문구를 함께 넘길지 |
| `terms_texts` | `[{ "body": "...", "effective_on": "2025-03-01" }]` | `terms`가 `text`일 때 문구와 쓰기 시작한 날 |
| `extra_columns` | `{ "열 이름": "field" }` | 넣을 자리를 모르는 열. `field`(새 추가 필드), `memo`(메모에 붙이기), `skip`(가져오지 않기) |
| `columns` | `{ "열 번호": "자리" }` | 알아본 열 자리 바꾸기. 열 번호와 고를 수 있는 자리는 dry_run 결과의 `columns`에 있어요 |
| `consented_only` | `true`, `false` | 저장할 동의가 있는 고객만 가져오기 |

`dry_run` 결과에는 열마다 들어가는 자리, `questions`(답해야 하는 질문과 선택지, 대상 수), `numbers`(고객 수, 동의 건수, 새로 만드는 약관 등), 건너뛰는 줄, 동의 없이 가져오는 고객, 한도가 담겨요. 답을 인자로 넣고 다시 부르면 숫자를 다시 계산해요. 답이 필요한 질문이 남은 채 `dry_run: false`로 부르면 아무것도 쓰지 않고 이렇게 돌려줘요.

```
{ "error": "questions_left", "questions": [ ... ] }
```

Free 한도를 넘으면 `{ "error": "over_limit", "after": 1001, "limit": 1000 }`이에요. `after`는 가져온 뒤의 전체 고객 수예요. 동의를 기록하려면 토큰에 `contact.edit`와 함께 `term.write`가 있어야 해요. 없으면 고객만 가져와요. 문구의 날짜가 맞지 않으면 결과의 `errors`에 `terms_date_not_before_current`나 `terms_date_future`가 담기고, 고치기 전에는 가져올 수 없어요.

되돌릴 때는 `undo_import`에 `import_id`를 넘겨요. `dry_run: true`를 주면 되돌리지 않고 `remove_contacts`(지울 고객), `keep_contacts`(남길 고객), `revert_contacts`(이전 값으로 돌릴 고객), `void_consents`(되돌릴 동의) 수를 돌려줘요. `dry_run`을 빼면 바로 되돌려요.

가져온 고객만 보려면 `search_contacts`에 `import_id`를 넘겨요.

## MCP로 대화, 설문, 응답 가져오기

셋 다 `dry_run`은 빼면 `true`라서 먼저 계획만 알려 줘요. 되돌릴 때는 받은 `import_id`를 `undo_import`에 넘기고, 24시간 안에 해야 해요.

| 도구 | 주요 인자 | 알아 둘 것 |
|---|---|---|
| `import_conversations_csv` | `csv`, `site_id` | `site_id`를 빼면 앱에 표시하는 사이트, 그다음 먼저 만든 사이트에 붙여요. 이미 있는 대화 수는 `conversations_existing`이에요 |
| `import_form_csv` | `site_id`, `title`, `csv` | 비공개 설문을 만들고 `form_id`와 `import_id`를 돌려줘요 |
| `import_form_responses_csv` | `form_id`, `csv` | 이미 가져온 응답은 다시 넣지 않고 `existing_responses`로 알려 줘요 |

`import_form_csv`로 만든 설문을 되돌리면 설문이 지워져요. 응답을 받았거나, 한 번이라도 공개했거나, 질문, 이름, 설정을 고쳤으면 되돌리지 않아요. 템플릿은 `get_import_template`(`kind`: `conversations`), `get_form_question_template`, `get_form_import_template`로 받아요.

## MCP로 지난 발송 가져오기

다른 서비스에서 보낸 메일의 기록을 발송 목록으로 옮겨요. 메일을 다시 보내지는 않아요. 열 적는 방법과 건너뛰는 줄은 [메일 만들어 보내고 결과 확인하기](/docs/send-newsletter)의 **지난 발송 옮기기**에 있어요. 토큰에는 `send.write` 권한이 있어야 해요.

| 도구 | 하는 일 | 넘기는 값 |
|---|---|---|
| `get_import_template` | 템플릿 CSV 받기 | `kind`: `sends` |
| `import_sends_csv` | 계획 보기, 가져오기 | `csv`, `dry_run` |
| `undo_import` | 24시간 안에 되돌리기 | `import_id`, `dry_run` |

`import_sends_csv`도 `dry_run`을 빼면 `true`예요. 가져올 수(`count`), 이미 있는 수(`existing`), 기간(`period`), 평균 열람률(`avg_open_rate`), 늦은 발송 일곱 개(`preview`), 건너뛰는 줄(`skipped`, `skips`)을 먼저 알려 줘요. `skips`는 100줄까지 담고 더 있으면 `skips_truncated`가 `true`예요. `dry_run: false`로 부르면 가져오고 `import_id`를 돌려줘요. 새로 넣을 발송이 없으면 `import_id`는 `null`이에요.

`undo_import`에 `dry_run: true`를 주면 지울 발송 수(`remove_sends`)만 알려 줘요. 빼면 바로 되돌려요.

발송을 읽는 도구도 달라졌어요.

- `list_sends`: 한 번에 200개까지 돌려줘요. 더 있으면 결과의 둘째 조각에 `next_cursor`가 오고, `cursor`에 넘기면 이어서 읽어요. `imported`에 `true`를 주면 가져온 발송만, `false`를 주면 가져오지 않은 발송만 읽어요.
- 가져온 발송: `list_sends`와 `get_send_report`가 `imported: true`와 `imported_recipients`, `imported_open_rate`, `imported_click_rate`를 돌려줘요. 비율은 0에서 100 사이의 % 값이고 없으면 `null`이에요. 사람별 열람 기록이 없어서 `delivered`, `opened`, `clicked` 같은 값은 오지 않아요.
- 가져온 발송은 본문이 없어서 `update_send`, `send_test`, `schedule_send`에 쓸 수 없어요.

## MCP로 동의 기록하기

`record_consent`의 `entries`마다 동의를 받은 상황을 함께 남길 수 있어요. 셋 다 빼도 돼요.

| 값 | 뜻 | 길이 |
|---|---|---|
| `path` | 동의를 받은 경로 | 200자 |
| `evidence` | 증빙 설명 | 1,000자 |
| `ip` | 동의한 사람의 IP(v4, v6) | |

`ip`는 호출한 컴퓨터의 IP와 따로 저장해요. 형식이 틀리거나 길이를 넘으면 그 항목만 `bad_request`로 거절해요. `source`를 `import`로 적어도 크레딧은 빠져요. 공개 API로 기록하는 방법은 [약관과 동의](/docs/term-consent)에 있어요.

## MCP로 약관 쓰고 배포하기

읽는 도구는 토큰에 `term.read` 권한이 있어야 하고, 쓰는 도구는 `term.write` 권한이 있어야 해요.

| 도구 | 하는 일 | 권한 | 넘기는 값 |
|---|---|---|---|
| `list_consent_items` | 사이트 하나의 약관 항목 목록 | `term.read` | `site` |
| `get_consent_item` | 항목 하나와 그 초안 | `term.read` | `item_id` |
| `create_consent_draft` | 새 초안 만들기 | `term.write` | `item_id`, `effective_on`, `body` |
| `update_consent_draft` | 초안 본문 고치기 | `term.write` | `text_id`, `body` |
| `publish_consent_text` | 초안 배포 | `term.write` | `text_id`, `deploy_note`, `agreed: true`, `notify`, `unfavorable`, `notice_message`, `reason`, `reason_text` |
| `notify_consent_text` | 게시한 판에 고객 고지 붙이기 | `term.write` | `text_id`, `unfavorable`, `send_at`, `message`, `reason`, `reason_text` |
| `preview_consent_notice` | 고지 메일 미리보기(저장하지 않음) | `term.read` | `text_id`, `unfavorable`, `message`, `reason`, `reason_text` |
| `copy_consent_items` | 다른 사이트의 항목을 초안으로 가져오기 | `term.write` | `from_site`, `to_site`, `item_ids`, `overwrite_item_ids` |

약관 항목은 사이트마다 따로 있어요. `list_consent_items`에는 사이트 키를 `site`로 꼭 넘겨요. 빠뜨리면 `site_required`, 없는 키면 `site_not_found` 오류가 나요. `get_consent_item`, `create_consent_draft`, `update_consent_draft`, `publish_consent_text`는 항목 id나 문구 id로 부르므로 `site`가 필요 없어요.

`get_consent_status`와 `record_consent`는 `item`에 항목 id 대신 `marketing` 같은 이름을 넣으면 `site`로 사이트 키를 함께 넘겨야 해요. 그 사이트의 항목에서만 찾아요. 이름을 넣고 `site`를 빠뜨리면 `site_required` 오류가 나요.

`copy_consent_items`는 `from_site`에서 마지막으로 배포한 문구를 `to_site`의 초안으로 복사해요. `item_ids`는 원본 사이트의 항목 id이고 1개에서 50개까지 넘겨요. `to_site`에 같은 기본 템플릿이 있으면 그 항목의 새 초안이 되고, 없으면 새 항목이 만들어져요. 배포한 적 없는 항목은 가져올 수 없어요. `to_site`의 항목에 쓰는 중인 초안이 있으면 건드리지 않고, 그 초안을 바꾸려는 항목 id만 `overwrite_item_ids`에 넣어요. 동의 기록과 배포 기록은 가져오지 않고, 가져온 초안은 `publish_consent_text`로 따로 배포해야 해요.

`effective_on`은 `2026-12-31`처럼 날짜로 쓰고, `body`는 1,000,000자까지예요. 배포 전까지는 `update_consent_draft`로 얼마든지 고칠 수 있어요.

배포할 때는 `agreed: true`와 비어 있지 않은 `deploy_note`(배포 메모, 500자까지)를 꼭 넘겨요. 빠뜨리면 배포되지 않고, 기본값으로 채워 주지도 않아요. 시행일을 바꾸려면 `effective_on`을 같이 넘겨요. 과거 날짜도 되니 날짜를 잘못 넣지 않았는지 확인하세요.

고객에게 알리려면 `notify`에 `consenters`를, 알리지 않으려면 `none`을 넘겨요. 빼면 `none`이에요. 다만 아래 세 가지가 모두 맞으면 `notify`를 꼭 적어야 해요. 빼고 배포하면 배포되지 않고 `notify_required` 오류가 동의한 고객 수와 함께 나와요.

- 이 항목에 동의한 고객이 있어요.
- 시행일이 7일 이상 남았어요.
- 시행일이 앞선 판 가운데 가장 최근 판과 본문이 달라요.

`posted_on`을 넘겨 과거 약관을 옮길 때는 `notify`를 빼도 돼요.

고객에게 불리한 변경이면 `unfavorable: true`도 함께 넘겨요. 시행일이 7일(불리한 변경은 30일)보다 가까우면 `notify_too_close` 오류가 나요.

배포하면서 고객 안내문을 같이 보내려면 `notice_message`를 넣어요. 3,000자까지이고, 빈 줄은 문단, `- `로 시작하는 줄은 목록, `[글](https://...)`와 https 주소는 링크가 돼요. 그 밖의 HTML은 글자 그대로 나가요. `deploy_note`와 달리 `notice_message`는 고객이 읽어요. `notify: consenters`를 고르면 배포와 함께 동의자마다 메일 한 통이 예약돼요. 약관 항목은 안내문을 안 넣어도 메일에 바뀐 조항이 들어가요.

바뀌는 이유를 메일에 한 문장으로 넣으려면 `reason`을 넘겨요. 값은 `feature`(기능이나 요금제 추가), `law`(법령 반영), `wording`(표현 정리), `custom`(직접 쓰기) 가운데 하나예요. `custom`이면 `reason_text`에 200자까지 적어요. 값이 맞지 않으면 `notice_reason_invalid` 오류가 나요. 광고 수신 동의 항목의 메일에는 이유가 들어가지 않아요.

알리지 않고 배포한 판에는 나중에 `notify_consent_text`로 고지를 붙여요. 시행일이 지나지 않은 판에만 되고, 한 판에 한 번이에요. 이미 알렸다면 `notice_exists` 오류가 나요. 시행일이 같은 판을 더 나중에 게시했다면 옛 판에는 붙일 수 없어요. 이때는 `text_superseded: 20270131-2`처럼 최신 판 이름이 담긴 오류가 나니, `get_consent_item`의 `versions`에서 그 판의 `id`를 찾아 `text_id`로 넘겨 다시 불러요.

- `text_id`: 배포한 문구 id예요.
- `unfavorable`: 고객에게 불리한 변경이면 `true`예요. 보내는 날짜가 시행일 31일 전 기준이 돼요(알릴 수 있는 마지막 날은 30일 전이에요).
- `send_at`: `now` 또는 ISO 시각이에요. 비우면 시행일 8일 전(불리한 변경은 31일 전) 오전 10시(한국 시각)이고, 그 시각이 지났으면 지금이에요. 이 시각보다 늦게 잡으면 `notify_too_close` 오류가 나요. 지난 시각을 넣으면 지금 보내요.
- `message`: 고객 안내문이에요. 형식은 `notice_message`와 같아요.
- `reason`, `reason_text`: 바뀌는 이유예요. 배포할 때와 값이 같아요. 이미 게시한 판에도 여기서 줄 수 있어요.

보내기 전에 `preview_consent_notice`로 메일을 확인해요. `text_id`와 `unfavorable`, `message`, `reason`, `reason_text`를 넘기면 제목, 본문, 보내는 사람, 받는 사람 수를 돌려줘요. 저장하거나 보내지는 않아요. 이 도구는 `term.read` 권한만 있으면 돼요. `message`를 비우면 저장된 안내문으로 만들어요.

약관 항목(개인정보, 이용약관, 직접 만든 항목)과 광고 수신 동의 항목(마케팅 메일, 마케팅 문자, 야간 광고)은 메일 문구가 달라요. 약관 항목에는 시행일, 바뀌는 이유(정했을 때), 바뀐 조항 제목, 새 약관 전문 링크, 시행일까지 거부하지 않으면 동의한 것으로 본다는 문장, 거부 연락처가 들어가요. 개인정보 수집·이용 동의(`privacy`) 항목에는 이 간주 문장 대신 새로 동의해야 적용된다는 문장이 들어가고, `publish_consent_text`, `notify_consent_text`, `preview_consent_notice` 결과에 `reconsent_required`가 붙어요. 수신 동의 철회 문장은 광고 수신 동의 항목에만 있어요.

> 배포는 되돌릴 수 없어요. 배포한 문구는 고칠 수 없으니, 고쳐야 하면 새 초안을 만들어 다시 배포해요.

## MCP로 약관 통지 설정 읽고 바꾸기

동의 처리 결과 통지, 재확인 안내, quiry 표시, 약관 메일의 보내는 주소는 `get_term_notice`로 읽고 `update_term_notice`로 바꿔요. 두 도구 모두 토큰에 `workspace.settings` 권한이 있어야 해요. 보내는 주소를 뺀 나머지는 Business+ 요금제나 term 개별팩에서 바꿔요. 약관을 바꿨다고 알리는 고지는 여기가 아니라 배포할 때의 `notify`나 `notify_consent_text`로 정해요.

| 도구 | 하는 일 | 넘기는 값 |
|---|---|---|
| `get_term_notice` | 현재 설정 읽기 | 없음 |
| `update_term_notice` | 설정 바꾸기 | `show_quiry`, `auto_notice`, `reconfirm`, `with_send`, `site`, `from` |

`get_term_notice`는 `plan`, `partner`, `show_quiry`, `auto_notice`, `reconfirm`을 돌려줘요. `reconfirm`에는 켜짐 여부(`on`)와 켠 사람(`by`), 켠 시각(`at`)이 들어 있어요. 통지 시점은 `result_when`, 재확인 안내 기간은 `reconfirm_lead_days`로 읽어요.

`sites`에는 사이트마다 약관 메일의 보내는 주소가 들어 있어요. 토큰에 `site.settings.read` 권한이 닿는 사이트만 나와요.

| 값 | 뜻 |
|---|---|
| `site` | 사이트 키 |
| `name` | 사이트 이름 |
| `from` | 저장한 선택. `site_domain`(사이트 도메인, 기본) 또는 `term`(`noreply@term.quiry.me`) |
| `address` | 지금 실제로 나가는 주소. 보낼 수 있는 주소가 없으면 `null` |
| `site_domain_address` | 사이트 도메인을 골랐을 때 쓰는 주소. 인증한 도메인이 없으면 `null` |

`update_term_notice`의 `show_quiry`, `auto_notice`, `reconfirm`, `with_send`는 `true`나 `false`예요. 보내는 주소는 `site`(사이트 키)와 `from`(`site_domain` 또는 `term`)을 함께 넘겨 사이트 하나씩 바꿔요. `show_quiry`, `auto_notice`, `reconfirm`, 또는 `site`와 `from` 가운데 하나는 꼭 넘겨야 하고, 넘긴 항목만 바뀌어요. 바뀌면 `list_events`에 `workspace.settings_updated`가 한 줄 남아요.

- `show_quiry`: 약관 화면에 quiry 표시를 보일지 정해요. 끄려면 Business+나 term 개별팩이 필요해요.
- `auto_notice`: 광고 메일(`marketing_email`), 광고 문자(`marketing_sms`), 야간 광고(`night_ad`) 수신 동의를 받거나 철회하면 그 처리 결과를 고객에게 메일로 알릴지 정해요. 콘솔의 **처리 결과 통지**예요. 약관을 배포하는 것과는 상관없어요.
- `reconfirm`: 위 세 항목에 동의한 날부터 2년마다 고객에게 재확인 안내를 보낼지 정해요.
- `with_send`: 발송이 꺼져 있을 때 발송도 함께 켤지 정해요.
- `site`, `from`: 한 사이트의 약관 메일 보내는 주소를 정해요. `site_domain`이어도 인증한 도메인이 없으면 `noreply@term.quiry.me`로 나가요. 요금제와는 상관없고 토큰에 그 사이트의 `site.settings.read` 권한이 있어야 해요. 없는 사이트나 권한 밖 사이트는 `site_not_found`로 거절해요.

Free에서 자동 통지, 재확인을 켜거나 quiry 표시를 끄면 `partner_only` 오류가 나고 아무것도 바뀌지 않아요. 읽기는 Free에서도 돼요. 요금제는 맞는데 발송이 꺼져 있으면 `needs_send` 오류가 나요. `with_send: true`를 함께 넘기면 발송도 켜지고 설정이 저장돼요.

## 크레딧이 없을 때 나는 오류

API와 MCP 호출은 크레딧이 빠지지 않아서 호출 자체는 막히지 않아요. 다만 메일 발송처럼 크레딧이 드는 도구는 남은 크레딧이 모자라면 `credit_exhausted` 오류를 돌려주고 아무것도 보내지 않아요. 발송을 시작하는 `schedule_send`에서 만날 수 있어요. 받는 사람 수만큼 크레딧이 모자라면 일부만 보내지 않고 시작하지 않아요.

이 오류가 나면 **설정 > 요금제**에서 남은 크레딧을 확인하고 충전하거나 다음 달 1일의 크레딧 채움을 기다려요. 크레딧이 채워지면 같은 호출을 다시 보내면 돼요. 자세한 내용은 [요금제와 크레딧](/docs/plan-credits)에 있어요.

## MCP로 할 수 없는 것

사이트 설정 도구는 그 섹션을 워크스페이스와 같게 따르는 사이트에는 쓸 수 없고 `section_follows_workspace` 오류를 돌려줘요. 먼저 `set_site_override`로 그 섹션을 따로 켜세요. 따로를 켤 때 사이트에 값이 이미 있으면 그 값을 쓰고, 비어 있을 때만 워크스페이스 값을 복사해요. 따르기로 돌아가도 사이트 값은 지워지지 않아요.

아래 네 가지는 본인이 직접 해야 해서 콘솔에서만 해요.

- 약관 동의
- MCP 연결 승인
- 로그인과 로그아웃
- 워크스페이스 만들기

## 다른 도구

MCP 주소는 `https://quiry.me/api/mcp`이고 토큰은 `Authorization: Bearer` 헤더로 보내요. 토큰 대신 로그인으로 연결하는 앱은 연결할 API 토큰을 골라서 하고, [API 토큰과 MCP](/docs/tokens)의 **연결된 앱**에 보여요. Claude 연결은 API 토큰을 골라서 하고, 토큰 권한을 바꾸면 연결에도 반영돼요. 도구마다 연결 화면이 다르므로, 연결이 확인된 도구만 위 표에 더해 갈게요.

> 토큰은 비밀번호처럼 다뤄요. 저장소나 채팅에 붙여 넣지 마세요.

다음은 [약관과 데이터](/docs/legal)예요.

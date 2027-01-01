# Check and reply to conversations from Claude, ChatGPT and Cursor

quiry provides an MCP server. Connect it to an AI tool and you can read and reply to conversations inside that tool. Claude Code is the only tool whose connection steps are confirmed so far. I will add the others to this chapter as they are confirmed.

## Tools with confirmed steps

| Tool | Status | How |
|---|---|---|
| Claude Code | Connect with a command | Steps below |
| Claude, ChatGPT and Cursor apps | Unconfirmed | No connection result yet |

## Connect Claude Code

1. In the console, open **Settings**, then **API tokens**, and create a token. Give it only the permissions needed to read and reply to conversations. The steps are in [API tokens and MCP](/docs/tokens).
2. Under **MCP connection**, choose **Copy command**.
3. Replace `<token>` with the token you created and run it in a terminal.

```
claude mcp add --transport http quiry https://quiry.me/api/mcp --header "Authorization: Bearer <token>"
```

After connecting, tell Claude Code something like "show me quiry's open conversations". What it can do is limited to the permissions you gave the token.

## What you can do with MCP

Anything you can do in the console, you can also do through MCP. Permissions are the same as in the console, so a tool that needs a permission the token does not have is refused.

| Area | Tools |
|---|---|
| Conversations | `list_conversations` `get_conversation` `get_inbox_summary` `mark_conversation_read` `reply` `add_note` `upload_attachment` `set_typing` `set_status` `assign` |
| Customers | `search_contacts` `get_contact` `update_contact` `add_contact_tags` `remove_contact_tags` `list_contact_fields` `list_merge_candidates` `merge_contacts` `delete_contact` `list_saved_searches` `save_search` `delete_search` |
| Surveys | `list_forms` `get_form` `create_form` `update_form` `set_form_status` `delete_form` `list_form_responses` `get_form_response` `export_form_responses_csv` `get_form_install_status` |
| Workspace | `update_workspace` `set_workspace_logo` `set_workspace_theme` `set_workspace_intro` `set_workspace_contact_fields` `set_workspace_faq` `set_workspace_notify` `delete_workspace` |
| Sites | `list_sites` `add_site` `delete_site` `update_site_info` `set_site_agent_display` `set_site_intro` `set_site_contact_fields` `set_site_faq` `set_site_theme` `set_site_notify` `set_site_override` `set_site_app_visibility` `set_site_origins` `set_site_page` `rotate_site_identity_secret` |
| Members and permissions | `list_members` `list_invitations` `invite_member` `cancel_invitation` `set_member_status` `list_permission_groups` `save_permission_group` `delete_permission_group` `assign_member_groups` |
| Notifications | `list_notification_settings` `save_notification_rules` `set_notify_sites` `save_email_subscription` `update_subscription` `remove_subscription` `send_test_notification` `subscribe_web_push` `unsubscribe_web_push` `set_adapter_enabled` |
| Send | `list_sends` `create_send` `update_send` `send_test` `schedule_send` `cancel_send` `get_send_report` `get_send_settings` `update_send_settings` `list_senders` `create_sender` `update_sender` `list_send_domains` `add_send_domain` `check_send_domain` `remove_send_domain` |
| Webhooks | `add_webhook` `update_webhook_url` `save_webhook_config` `delete_webhook` `preview_webhook` `test_webhook` `list_webhook_deliveries` `reveal_webhook_secret` `rotate_webhook_secret` |
| Tokens and apps | `list_api_tokens` `create_api_token` `update_api_token` `revoke_api_token` `list_oauth_clients` `create_oauth_client` `revoke_oauth_client` `list_connected_apps` `revoke_connected_app` |
| My account | `get_my_profile` `save_my_profile` `upload_avatar` `set_presence` `clear_presence` `delete_my_account` |
| History and export | `list_events` `export_workspace` `export_contacts_csv` |
| Import | `get_import_template` `import_contacts_csv` `import_conversations_csv` `get_form_question_template` `import_form_csv` `get_form_import_template` `import_form_responses_csv` `import_sends_csv` `undo_import` |
| Terms items | `list_consent_items` `get_consent_item` `create_consent_draft` `update_consent_draft` `publish_consent_text` `notify_consent_text` `preview_consent_notice` `copy_consent_items` `get_term_notice` `update_term_notice` |

A Send button block (`btn`) can take `color` (for example `#3A79E3`). Invalid values are dropped, and without it the default button color from Send settings is used. Read and change the default with `btn_color` in `get_send_settings` and `update_send_settings`. Button text turns white or black to match the button color.

Per-site senders are handled with `list_senders`, `create_sender` and `update_sender`. Reading needs `send.read`, and creating and editing need `send.write` (`list_senders` also works with only `send.write` or `send.deliver`). There is no delete tool, so delete senders in the console.

| Argument | Meaning |
|---|---|
| `name` | Sender name |
| `local_part` | The part of the address before `@` |
| `domain_id` | Id of a verified mail domain. Find it with `list_send_domains` |
| `sites` | Ids of the sites to link, at least one. Find them with `list_sites`, which needs `site.settings.read` |
| `reply_to` | Reply-to address |
| `company`, `footer_address`, `contact` | Company name, address and contact in the footer |

`create_sender` requires `name`, `local_part`, `domain_id` and `sites`. For `update_sender`, pass `sender_id` and only the values to change; the rest stay. Passing `sites` replaces the whole list of linked sites. Pass an empty string to clear the reply address or a footer value.

A refused call returns one of these errors.

| Error | Reason |
|---|---|
| `sender_domain_required` | The domain is not verified yet, or it isn't this workspace's domain |
| `sender_site_taken` | A chosen site already has another sender |
| `sender_forbidden` | Linking two or more sites to one sender needs the Business plan |
| `sender_not_found` | The sender or a site isn't in this workspace |
| `sender_invalid` | The name, local part or site list is empty or malformed |

`send_test` sends a test email only to addresses of members of this workspace. Check the addresses with `list_members`. If even one address is not a member's, nothing goes to anyone and you get a `send_not_member` error. Someone who has not accepted their invitation yet counts as not a member, even though `list_members` shows them. There is no limit on the number of members, and no credits are used.

`list_send_domains` and `check_send_domain` return a `status` for each DNS record (`success`, `failed`, `pending`). The ownership TXT (`_quiry.<domain>`, `purpose` `ownership`) comes first. Add it and check first; the three DKIM records then appear, and the domain is verified once DKIM passes too. Each domain has `txt_state` and `dkim_state`, and until it is verified `reason` is `txt_unverified` or `dkim_unverified`. MAIL FROM is optional. `check_send_domain` also restarts the MAIL FROM check.

In `get_conversation`, `conversation.notify_declined_at` is when the customer chose "Maybe later" on the notification contact card. Choosing it also adds one `conversation.notify_declined` entry to `list_events`.

`search_contacts` leaves out draft customers by default, meaning customers with no name, email, phone, or member number. They are not counted in `total` or `matched` either. Pass `include_drafts: true` to include them. Each customer then carries a `draft` value, and `get_contact` shows `draft: true` when you open a draft customer. `save_search` accepts the same `include_drafts` option.

Conversations started by a survey can be filtered with `started_via` and `form_id` in `list_conversations`. In the history (`list_events`) and webhook events, `conversation.created` carries `started_via`, `form_id`, and `response_id`, and the survey events are `form.created`, `form.updated`, `form.status_changed`, `form.deleted`, `form.locked`, and `form.unlocked`. A webhook receives survey events only when **Form changes** is turned on.

Pass `grouped=true` to `list_conversations` and the result gains `form_groups`. They follow the same rule as the console list: open conversations that started from a form, with no reply and no extra message yet, grouped per form from 2 up. Each group has `form_id`, `form_title`, `count`, `unread`, `latest_at`, and `conversation_ids`. While you search with `q`, `form_groups` is empty. To close a whole group, pass its `conversation_ids` to `set_status` (up to 100 at a time).

To send a file, upload it first with `upload_attachment`, then add the returned path to `reply` or `add_note`. Up to 5 files per message, 10MB each.

Always pass `ai` to `reply`: `true` if an AI wrote the reply, `false` if you are sending words a person wrote. When `true`, customers see an **AI reply** badge and the token name in place of a person's name.

## Import customers and consent with MCP

Pass the CSV text to `import_contacts_csv` as `csv`, up to 1,000,000 characters. `dry_run` is `true` unless you say otherwise, so the first call only tells you what would be saved. How to prepare the file and how it is saved are under **Import customers** in [Customers](/docs/contacts).

| Argument | Values | Meaning |
|---|---|---|
| `site_id` | site id | The site for the whole file |
| `enable_term` | `on`, `skip` | Whether to turn on Terms and consent if it is off |
| `stibee_mail` | `on`, `off` | Whether a Stibee file without a subscription status column is subscribed or unsubscribed |
| `ad_channel` | `mail`, `sms`, `both` | Whether the ad consent mark means email or SMS |
| `no_date` | `join`, `drop` | For customers with no consent date, use the sign-up date (subscription date for Stibee) or leave out ad consent |
| `terms` | `text`, `none` | Whether you pass terms of service text |
| `terms_texts` | `[{ "body": "...", "effective_on": "2025-03-01" }]` | When `terms` is `text`, each text and the date you started using it |
| `extra_columns` | `{ "column name": "field" }` | Columns with no place. `field` (new custom field), `memo` (add to the memo), `skip` (leave out) |
| `columns` | `{ "column number": "place" }` | Change where a column goes. Column numbers and the places you can pick are in `columns` of the dry run |
| `consented_only` | `true`, `false` | Import only customers who have consent to save |

A dry run returns where each column goes, `questions` (what you need to answer, with options and counts), `numbers` (customers, consents, new terms items and so on), skipped rows, customers imported without consent, and the limit. Pass your answers as arguments and call again to get new numbers. If you call with `dry_run: false` while a required question is unanswered, nothing is written and you get this.

```
{ "error": "questions_left", "questions": [ ... ] }
```

Over the Free limit you get `{ "error": "over_limit", "after": 1001, "limit": 1000 }`, where `after` is the total number of customers after the import. To record consent the token needs `term.write` as well as `contact.edit`. Without it only customers are imported. If a text date does not fit, `errors` in the result holds `terms_date_not_before_current` or `terms_date_future`, and you can't import until you fix it.

To undo, pass `import_id` to `undo_import`. With `dry_run: true` nothing is undone and you get the counts `remove_contacts` (to delete), `keep_contacts` (to keep), `revert_contacts` (to restore to earlier values) and `void_consents` (consents to undo). Without `dry_run`, it undoes right away.

To see only the imported customers, pass `import_id` to `search_contacts`.

## Import conversations, surveys, and responses with MCP

For all three, `dry_run` is `true` when omitted, so you get the plan first. To undo, pass the `import_id` you got to `undo_import` within 24 hours.

| Tool | Main arguments | Good to know |
|---|---|---|
| `import_conversations_csv` | `csv`, `site_id` | Without `site_id`, conversations go to the site shown in the app, then the oldest site. The number you already have is `conversations_existing` |
| `import_form_csv` | `site_id`, `title`, `csv` | Creates a private survey and returns `form_id` and `import_id` |
| `import_form_responses_csv` | `form_id`, `csv` | Responses already imported are not added again and are reported in `existing_responses` |

Undoing a survey made with `import_form_csv` deletes the survey. It is refused if it has responses, was ever published, or its questions, name, or settings were edited. Get the templates with `get_import_template` (`kind`: `conversations`), `get_form_question_template`, and `get_form_import_template`.

## Import past sends with MCP

Move the records of emails you sent with another service into the send list. No email is sent again. How to write the columns and which rows are skipped are under **Bring over past sends** in [Send an email and check the results](/docs/send-newsletter). The token needs `send.write`.

| Tool | What it does | What you pass |
|---|---|---|
| `get_import_template` | Get the template CSV | `kind`: `sends` |
| `import_sends_csv` | See the plan, import | `csv`, `dry_run` |
| `undo_import` | Undo within 24 hours | `import_id`, `dry_run` |

`dry_run` is `true` for `import_sends_csv` too when you leave it out. It first tells you the number to import (`count`), the number you already have (`existing`), the period (`period`), the average open rate (`avg_open_rate`), the seven latest sends (`preview`) and the skipped rows (`skipped`, `skips`). `skips` holds up to 100 rows, and `skips_truncated` is `true` when there are more. Calling with `dry_run: false` imports and returns `import_id`. If there is nothing new to add, `import_id` is `null`.

With `dry_run: true`, `undo_import` only tells you how many sends it would delete (`remove_sends`). Without it, it undoes right away.

The tools that read sends have changed too.

- `list_sends`: returns up to 200 at a time. If there are more, `next_cursor` comes in the second part of the result. Pass it as `cursor` to keep reading. `imported: true` reads only imported sends, and `false` reads only the others.
- Imported sends: `list_sends` and `get_send_report` return `imported: true` with `imported_recipients`, `imported_open_rate` and `imported_click_rate`. Rates are percentages from 0 to 100, or `null` when missing. There are no per-person records, so values such as `delivered`, `opened` and `clicked` are not returned.
- Imported sends have no body, so you can't use them with `update_send`, `send_test` or `schedule_send`.

## Record consent with MCP

Each of the `entries` in `record_consent` can say how the consent was collected. All three are optional.

| Value | Meaning | Length |
|---|---|---|
| `path` | Where you collected the consent | 200 characters |
| `evidence` | A description of the evidence | 1,000 characters |
| `ip` | The IP of the person who consented (v4 or v6) | |

`ip` is stored separately from the IP of the computer making the call. A wrong format or a value that is too long rejects that entry only with `bad_request`. Setting `source` to `import` still uses credits. To record through the public API, see [Terms and consent](/docs/term-consent).

## Write and publish terms with MCP

You can write and publish the text of a terms item through MCP. The reading tools need the `term.read` permission on the token, and the writing tools need `term.write`.

| Tool | What it does | Permission | Arguments |
|---|---|---|---|
| `list_consent_items` | List the terms items of one site | `term.read` | `site` |
| `get_consent_item` | One item and its draft | `term.read` | `item_id` |
| `create_consent_draft` | Create a new draft | `term.write` | `item_id`, `effective_on`, `body` |
| `update_consent_draft` | Edit a draft's body | `term.write` | `text_id`, `body` |
| `publish_consent_text` | Publish a draft | `term.write` | `text_id`, `deploy_note`, `agreed: true`, `notify`, `unfavorable`, `notice_message`, `reason`, `reason_text` |
| `notify_consent_text` | Attach a customer notice to a published version | `term.write` | `text_id`, `unfavorable`, `send_at`, `message`, `reason`, `reason_text` |
| `preview_consent_notice` | Preview the notice mail (saves nothing) | `term.read` | `text_id`, `unfavorable`, `message`, `reason`, `reason_text` |
| `copy_consent_items` | Import items from another site as drafts | `term.write` | `from_site`, `to_site`, `item_ids`, `overwrite_item_ids` |

Terms items belong to a site. Always pass the site key as `site` to `list_consent_items`. If you leave it out you get a `site_required` error, and a key that doesn't exist gives `site_not_found`. `get_consent_item`, `create_consent_draft`, `update_consent_draft` and `publish_consent_text` are called by item id or text id, so they need no `site`.

For `get_consent_status` and `record_consent`, if you give `item` as a name such as `marketing` instead of an item id, also pass the site key as `site`. The name is looked up only among that site's items. A name without `site` gives a `site_required` error.

`copy_consent_items` copies the last text published on `from_site` into a draft on `to_site`. `item_ids` are item ids on the source site, 1 to 50 of them. If `to_site` has the same default template, the text becomes a new draft of that item; if not, a new item is created. An item that was never published can't be imported. A draft in progress on a `to_site` item is left alone; put only the ids of items whose draft you want replaced in `overwrite_item_ids`. Consent records and publish records are not imported, and you publish the imported drafts separately with `publish_consent_text`.

Write `effective_on` as a date such as `2026-12-31`. `body` can be up to 1,000,000 characters. Until you publish, you can edit the draft with `update_consent_draft` as often as you like.

To publish, always pass `agreed: true` and a non-empty `deploy_note` (the deploy memo, up to 500 characters). Without them nothing is published, and neither is filled in by default. To change the effective date, pass `effective_on` too. A past date is accepted, so check that you did not enter the wrong one.

To tell customers, pass `consenters` as `notify`; to tell no one, pass `none`. If you leave it out, it is `none`. But when all three of these are true, you must pass `notify`. Without it nothing is published, and you get a `notify_required` error with the number of customers who agreed.

- Customers have agreed to this item.
- The effective date is at least 7 days away.
- The body differs from the latest version with an earlier effective date.

When you bring over old terms with `posted_on`, you can leave `notify` out.

If the change is unfavorable to customers, also pass `unfavorable: true`. When the effective date is less than 7 days away (30 days for an unfavorable change), you get a `notify_too_close` error.

To send a customer message along with publishing, pass `notice_message`. It can be up to 3,000 characters: a blank line starts a paragraph, a line starting with `- ` becomes a list item, and `[text](https://...)` and https addresses become links. Other HTML is sent as the characters you typed. Unlike `deploy_note`, customers read `notice_message`. If you choose `notify: consenters`, one email per customer who agreed is scheduled together with the publish. For a terms item, the email lists the changed clauses even without a customer message.

To add one sentence about why the terms change, pass `reason`. It is one of `feature` (new features or plans), `law` (changes in law), `wording` (clearer wording) or `custom` (your own). With `custom`, write up to 200 characters in `reason_text`. A value that doesn't fit gives a `notice_reason_invalid` error. Emails for ad-consent items don't include the reason.

For a version published without a notice, attach one later with `notify_consent_text`. It works only before the effective date and only once per version. If the version already has a notice you get a `notice_exists` error. If you later published another version with the same effective date, the old one can't take a notice. The error names the latest version, as in `text_superseded: 20270131-2`, so find that version's `id` in the `versions` returned by `get_consent_item` and call the tool again with it as `text_id`.

- `text_id`: the id of the published text.
- `unfavorable`: `true` if the change is unfavorable to customers. The send date is then counted 31 days before the effective date (the last day you can still notify is 30 days before).
- `send_at`: `now` or an ISO time. If empty, it is 10:00 a.m. Korea time, 8 days before the effective date (31 days for an unfavorable change), or now if that time has passed. A later time than that gives a `notify_too_close` error. A time in the past sends now.
- `message`: the customer message, in the same format as `notice_message`.
- `reason`, `reason_text`: why the terms change, with the same values as at publish. You can also give them here for a version that is already published.

Before sending, check the email with `preview_consent_notice`. Pass `text_id`, `unfavorable`, `message`, `reason` and `reason_text`, and it returns the subject, body, sender and the number of recipients. It saves nothing and sends nothing. It needs only the `term.read` permission. If you leave `message` empty, it uses the stored message.

The email wording differs between terms items (personal data, terms of service, items you created) and ad-consent items (marketing email, marketing SMS, night-time ads). A terms item email has the effective date, the reason for the change (if you set one), the titles of the changed clauses, a link to the full new terms, a sentence saying that no objection by the effective date counts as agreement, and a contact for objections. For the personal data (`privacy`) item that sentence is replaced by one saying the change applies only with new consent, and the results of `publish_consent_text`, `notify_consent_text` and `preview_consent_notice` carry `reconsent_required`. The sentence about withdrawing consent is only in the ad-consent items' email.

> Publishing cannot be undone. Published text cannot be edited, so to change it, create a new draft and publish again.

## Read and change terms notice settings with MCP

Settings for consent result notices, reconfirmation, the quiry mark and the sender address of terms emails are read with `get_term_notice` and changed with `update_term_notice`. Both tools need the `workspace.settings` permission on the token. Changing anything but the sender address needs the Business+ plan or the term app pack. The notice that your terms changed is not set here: use `notify` at publish, or `notify_consent_text`.

| Tool | What it does | Arguments |
|---|---|---|
| `get_term_notice` | Read the current settings | none |
| `update_term_notice` | Change settings | `show_quiry`, `auto_notice`, `reconfirm`, `with_send`, `site`, `from` |

`get_term_notice` returns `plan`, `partner`, `show_quiry`, `auto_notice`, and `reconfirm`. `reconfirm` holds whether it is on (`on`), who turned it on (`by`), and when (`at`). Read the notice timing in `result_when` and the reconfirmation lead time in `reconfirm_lead_days`.

`sites` holds the sender address of terms emails for each site. Only sites the token can reach with `site.settings.read` are listed.

| Field | Meaning |
|---|---|
| `site` | Site key |
| `name` | Site name |
| `from` | The saved choice: `site_domain` (the site's domain, default) or `term` (`noreply@term.quiry.me`) |
| `address` | The address in use now, or `null` if there is none |
| `site_domain_address` | The address used with the site domain, or `null` if there is no verified domain |

In `update_term_notice`, `show_quiry`, `auto_notice`, `reconfirm` and `with_send` are `true` or `false`. To change the sender address, pass `site` (site key) and `from` (`site_domain` or `term`) together, one site at a time. Pass at least one of `show_quiry`, `auto_notice`, `reconfirm`, or `site` with `from`; only the values you pass change. A change adds one `workspace.settings_updated` entry to `list_events`.

- `show_quiry`: whether the terms screen shows the quiry mark. Turning it off needs Business+ or the term app pack.
- `auto_notice`: whether to email a customer the result when they agree to or withdraw marketing email (`marketing_email`), marketing SMS (`marketing_sms`) or night-time ad (`night_ad`) consent. In the console this is **Result notice**. It has nothing to do with publishing terms.
- `reconfirm`: whether to send a reconfirmation notice every two years from the date a customer agreed to any of those three items.
- `with_send`: whether to turn sending on too when it is off.
- `site`, `from`: Set the sender address of terms emails for one site. Even with `site_domain`, mail goes out from `noreply@term.quiry.me` if there is no verified domain. It works on any plan and the token needs `site.settings.read` for that site. An unknown site or one out of reach is refused with `site_not_found`.

On Free, turning on auto notice or reconfirmation, or turning off the quiry mark, stops with a `partner_only` error and nothing changes. Reading works on Free too. If your plan allows it but sending is off, you get a `needs_send` error. Pass `with_send: true` along with it and sending is turned on and the settings are saved.

## The error when credits run out

API and MCP calls use no credits, so the call itself is never blocked. A tool that does use credits, such as sending mail, returns a `credit_exhausted` error and sends nothing when your remaining credits are short. You can run into it in `schedule_send`, which starts a send. If credits are short for the number of recipients, it does not send to some of them. It does not start at all.

When you see it, check your remaining credits under **Settings > Plan**, then top up or wait for the refill on the 1st of next month. Once credits are back, send the same call again. See [Plans and credits](/docs/plan-credits) for details.

## What you can't do with MCP

Site setting tools cannot write to a site that follows the workspace for that section; they return a `section_follows_workspace` error. Turn that section to own first with `set_site_override`. When you turn it on, the site keeps its existing value and the workspace value is copied only if the site value is empty. Going back to following does not erase the site value.

These four need you in person, so they stay in the console.

- Agreeing to the terms
- Approving an MCP connection
- Signing in and out
- Creating a workspace

## Other tools

The MCP address is `https://quiry.me/api/mcp` and the token goes in an `Authorization: Bearer` header. Apps that connect through sign-in instead of a token connect with an API token you choose, and appear under **Connected apps** in [API tokens and MCP](/docs/tokens). Claude connects with an API token you choose, and changing the token's permissions carries over to the connection. Each tool has its own connection screen, so I will add a tool to the table above only once its connection is confirmed.

> Treat a token like a password. Do not paste it into a repository or a chat.

Next is [Policies and data](/docs/legal).

# Create terms and consent and add them to your site

Create consent to collect personal data, marketing consent, and terms pages at term.quiry.me. Add them to your site by adding `term` to `data-modules` in the install code, and check who agreed to which version and when on the customer detail page.

## Create

1. At term.quiry.me, pick a **Site**. Items are stored separately for each site.
2. Add items.
   - **Add from template**, then **Create the 4 default templates**: personal data collection and use, marketing and advertising information (email, text), and night-time advertising go in as drafts. Items that already exist stay as they are, and only the missing ones are added.
   - **Create your own**: type an **Item name** and click **Create**. Use this for anything not in the templates, such as terms of service or event photo consent.
3. On the item's row click **Edit text**, write the **Body (Markdown)** and the **Effective date**, and click **Save draft**. The templates are not legal advice. Adapt them to your business.
4. Click **Publish** at the top right. Write a **Publish note**, check the responsibility confirmation, and the new version is live. A published version cannot be edited, so to change the text, create a new draft and publish again.

Until an item is published, you can't pick it in forms, the widget, or Send. Once it is published, click **Open public page** in the **Versions** table on the item's detail page to open the terms page. The public address looks like this.

```
https://term.quiry.me/<workspace address>/<item key>
```

For a template, the item key is one of `privacy`, `marketing_email`, `marketing_sms`, and `night_ad`. For an item you created, it is the item id in the item's detail page address.

## Add to your site

In the quiry install code on your site, add `term` to `data-modules`. If you also use the inquiry widget and surveys, it is `chat,form,term`. If you don't have an install code yet, do [Install the widget](/docs/install) first.

```
<script src="https://quiry.me/core.js" data-workspace="my-team" data-modules="term" data-widget="my-site" data-ref="docs-term-consent" async></script>
```

### Open the terms

Add `data-quiry-term` and the item key to the element that opens the terms when clicked. No code needed.

```
<a href="#" data-quiry-term="privacy">View the personal data consent</a>
```

Choose how it opens with `data-mode`. The default is `modal` (a centered modal, full screen on phones). You can also use `layer` (a full layer), `page` (a move to the public address), and `embed` (placed in that spot). To open an item from another site, put the site key in `data-site`.

```
<div data-quiry-term="privacy" data-mode="embed"></div>
```

From a script, call `Quiry.term.open("privacy", { mode: "layer" })` to open and `Quiry.term.close()` to close.

### Collect consent with a checkbox

To put a consent checkbox next to a sign-up or inquiry form, list the item keys in `data-quiry-consent`, separated by commas. Each item gets a checkbox and a **View full text** link. Checking records consent and unchecking records a withdrawal.

```
<div data-quiry-consent="privacy,marketing_email"></div>
```

To record from code, call `Quiry.term.consent("marketing_email", true)`. A second value of `false` is a withdrawal. For a signed-in member, tell quiry who they are with `Quiry.identify` first so the record attaches to that member's customer record. Otherwise it stays with a visitor customer.

## Check the records

- **Customer detail**: Open a customer and look at the **Consent** tab for the current state. Under **Other terms and consent** you see each item's state and the version agreed to, and **History** lists consents and withdrawals in time order. Each history line shows the text version, the publish note, and where it was received.
- **Where it was received**: Checkboxes from the install code show as **Widget**, code calls as **API**, and consent taken from a survey response as **Form response**.
- **Item side**: At term.quiry.me, the item table shows **Customers who agreed**, and the **Versions** table on the item's detail page shows **Consents under this text** for each version.
- **Download**: Use **Download history** on the customer detail page for a CSV. For consent taken by phone or on paper, use **Add consent manually** and leave an evidence note. Entries you add cannot be deleted.

Customers who agreed to an earlier version are not moved to the new one. They stay as they agreed, and you can pick them with a customer list filter to ask again.

## Record from your server with the API

Record consent you collected on your own server with `POST https://quiry.me/api/v1/consents`. Send an API token with the `term.write` permission in an `Authorization: Bearer` header. The customer must already exist in quiry. Up to 100 entries at a time.

```
{ "site": "my-site", "entries": [ {
  "external_id": "member-1024",
  "item": "marketing_email",
  "action": "grant",
  "occurred_at": "2025-03-02T14:30:00+09:00",
  "path": "sign-up screen",
  "evidence": "optional consent checkbox on the sign-up form",
  "ip": "203.0.113.7"
} ] }
```

- Point to the customer with either `external_id` or `contact_id`. `item` and `action` (`grant`, `withdraw`) are required.
- `site` is the site key, the `data-widget` value in the install code. Item keys exist separately on each site, so with two or more sites put `site` next to `entries`. If the same key exists on more than one site and you leave it out, you get `site_required`; an unknown site key gives `site_not_found`. You can leave it out if `item` is an item id or you have one site.
- When reading, add it too: `GET https://quiry.me/api/v1/consents?external_id=member-1024&item=marketing_email&site=my-site`. With `site` and no `item`, only that site's items are returned.
- `occurred_at` is when they consented, and defaults to now. You can also pass `text_version` and `source` (`api`, `import`).
- `path` (200 characters), `evidence` (1,000 characters) and `ip` (the IP of the person who consented) are optional. `ip` is kept apart from your server's IP. A wrong format or a value that is too long makes that entry alone `bad_request`.
- Each record uses credits, also with `source` set to `import`. To move past consent without credits, use **Move consent you already have** below.
- When you read with `GET`, `at` is when the customer consented or withdrew, not when quiry recorded it.

## Move consent you already have

Bring over consent collected elsewhere with its original consent date. Pick a site on term.quiry.me, then start.

- If the site has no consent yet, select **Import customers who consented** in the **Do you have consents collected elsewhere?** box under the item table.
- If it already has consent, select **Import customers who consented** under **More** at the top.

Fill the file from **Download template** with customer contacts and the consent date for each item, then upload it. Write dates year first, such as `2026-03-01`. The site is the one you picked, so the window does not ask. **Import customers: {n}** turns on once every question is answered. After saving, the number of consented customers in the item table changes right away.

You need both the **Edit customer details** and **Write Terms and consent** permissions. To undo within 24 hours, use **Undo the import** under **More**.

### Paste your terms of service text

When the file has terms of service consent, you must answer **Do you have the terms of service text shown at sign-up?** If you choose **Paste the text**, enter the text and **In use since**, then select **Use this text**. If the text changed over time, add each one with **Add text from another period**. It becomes a published text effective on that date, and customers are not notified. If you have no text, choose **Import without the text**.

## Check imported consent

Imported consent keeps the file name, where it was collected and the column used as the consent date in its evidence. The **Consent** tab on the customer detail page also shows **Date column** and **Still opted out**. Undoing an import does not delete it from history; it is marked as undone. The file to prepare and the saving rules are in [Customers](/docs/contacts).

## Tell customers about published terms

If you published without notifying, you can still notify later, as long as the effective date hasn't passed. A version past its effective date and an unpublished draft can't take a notice.

- **When it goes out**: 10:00 a.m. Korea time, 8 days before the effective date, or 31 days before if the change is unfavorable to customers. This is one day ahead of the last day you can still notify (7 days, or 30 for unfavorable changes). If that time has passed, it goes out right away. Notices already scheduled or sent keep their time. If you set the time yourself with `now` or a date, it has to fall between now and that rule time.
- **Who gets it**: one email for each customer who agreed and has an email address. Customers without an email address or whose address bounced are skipped. A notice for a terms item also reaches customers who turned on **Stop all email**; a notice for an ad-consent item does not.
- **Once only**: a version takes one notice. Attaching a second one returns a `notice_exists` error. The body, effective date and version stay as they are.

### Notify when you publish

When all three of these are true, **Notify customers who agreed** is already selected in the console publish dialog. To tell no one, select **Don't notify**.

- Customers have agreed to this item.
- The effective date is at least 7 days away.
- The body differs from the latest version with an earlier effective date.

Under the same conditions, MCP `publish_consent_text` without `notify` publishes nothing and returns a `notify_required` error. Pass `consenters` as `notify` to tell them, or `none` to tell no one. When you bring over old terms with `posted_on`, you can leave it out.

### What the email includes by itself

For a terms item, the notice is complete without a customer message.

- **Changed clauses**: the version each recipient agreed to is compared with the new one, and the email lists added, changed and removed clauses with their title and the text that differs. A changed clause shows **Before** and **Now** together, and text longer than about 160 characters is cut. **Compare with the previous terms** in the email shows everything. The addenda show the title only. If the version they agreed to doesn't take effect earlier than the new one, the latest earlier version is used. A clause that only got a new number is not counted. Up to 10 clauses are shown for each kind, and the rest are summed up in one line. If the document can't be split into clauses or there is no version to compare with, the list is left out.
- **Reason for the change**: when you publish or add a notice, choose **New features or plans**, **Changes in law**, **Clearer wording** or **Write my own** under **Reason for the change (optional)**, and the summary at the top of the email gets one line. **Write my own** takes up to 200 characters. With MCP, pass `reason` and `reason_text`.

### Customer message and deploy note

They are two different fields. The **deploy note** is an internal record that only your team sees. The **customer message** goes into the notice email and customers read it. You can leave the message empty. The effective date, changed clauses, chosen reason and links are still sent.

A message can be up to 3,000 characters.

- A blank line starts a new paragraph.
- A line that starts with `- ` becomes a list item.
- `[text](https://...)` and a bare https address become links.
- Any other HTML is not interpreted and shows as the characters you typed.

The message is stored together with the notice record.

### Terms items and ad-consent items get different emails

| | Terms item | Ad-consent item |
|---|---|---|
| Which items | Personal data collection and use, terms of service, items you created | Marketing email, marketing SMS, night-time ads |
| What the email has | Your message, effective date, reason for the change, changed clauses with the text that differs, links to the full new terms and a comparison, a contact for objections | A note that the consent text changed and a link to withdraw consent |
| Deemed consent | "If you do not object by the effective date, you are deemed to have agreed to the changed terms." Not included for the personal data consent item | None |

For the **personal data collection and use** (`privacy`) item, the change needs new consent from each customer. The email says the change applies only if they consent again, and that what they agreed to before stays in effect otherwise. A notice alone does not apply the change, so collect consent to the new text in your sign-up form or service.

For a terms item, the contact for objections is the **Reply-to address** of the sender of that notice, or the sending address if there is no reply address. When the sending address is `noreply@term.quiry.me`, which can't receive replies, the **Contact** in the footer is used first, and that address appears only if there is no contact either.

### Result notices and 2-year reconfirmation

These apply to marketing email (`marketing_email`), marketing SMS (`marketing_sms`) and night-time ad (`night_ad`) consents. Turn them on with Business+ or the term app pack. Text sending is not available yet, so all three are handled by email.

- **Result notice**: sent when a consent or withdrawal is recorded. Several items from one customer go in one email. It also reaches customers who turned on **Stop all email**, including those who withdrew with the unsubscribe link.
- **Reconfirmation**: sent every 2 years from the consent date (year 2, 4, 6 and so on). Consenting again restarts the count. An imported consent that is already more than 2 years old is not sent right away; it starts at the next due date. Customers who turned on **Stop all email** don't get it.
- The unsubscribe link in these two emails withdraws marketing email consent and any marketing SMS or night-time ad consent listed in that email.
- **Customers who could not be reached**: choose **Needs reconfirmation** in the consent filter of the customer list to find customers without an email address or whose mail failed, and tell them yourself.

### Who the automatic terms emails come from

Terms and consent sends three emails by itself: the notice of a change to the terms, the notice of how a consent or withdrawal was handled, and the reconfirmation sent every two years. The sender name, the reply address and the footer at the bottom come from the sender linked to the site the item belongs to. The top of the email shows the site icon, or the workspace logo if the site has none (an SVG logo is left out). How to fill in the fields is in [Send an email and check the results](/docs/send-newsletter).

If the linked sender's domain is no longer verified, the values depend on the address the email goes out from (see below). From the workspace's default sending domain, the sender name, reply address and footer are the workspace's shared values, not the linked sender's. From `noreply@term.quiry.me`, they are the linked sender's.

You may leave **Reply-to address**, **Company name**, **Address** or **Contact** empty. An empty field takes the workspace's shared value, which is the field of the sender you created first. Under **Senders** in **settings**, edit or clear the fields of the sender marked **Default** and press **Save**, and the shared values change with them. A value saved earlier is copied over only when you save that sender again. What remains when you delete that sender is covered in [Send an email and check the results](/docs/send-newsletter). If you have two or more sites, though, shared values are not borrowed on a site in either of these two cases.

- The sender you created first is linked only to other sites.
- The sender you created first is not linked to any site, and the earliest-created sender with a verified domain is linked only to other sites.

In those cases the reply address becomes the workspace's reply address for inquiries, set under **Notifications** in **settings**, the company name becomes the workspace name, and address and contact stay empty.

### When no sender is linked to the site

If the site falls under one of the two cases above, the address and name of a sender linked to another site are not used. The email goes out like this.

| Field | Value |
|---|---|
| Sending address | `noreply@term.quiry.me` |
| Sender name | The site's display name |
| Reply address | The workspace's reply address for inquiries. None if you haven't set one |
| Company name in the footer | The workspace name |
| Address and contact in the footer | Empty |

If neither case applies, the email uses the workspace's shared values. That is so when you have only one site or no sender at all. It is also so when neither the sender you created first nor the earliest-created sender with a verified domain is linked to any site, even if you linked a sender created later to another site. The email comes from your verified domain if you have one, and from `noreply@term.quiry.me` if you don't.

To send from an address on your own domain, register a sender for the site.

1. If you have no verified mail domain, [connect a mail domain](/docs/send-newsletter) first.
2. Under **Senders** in **settings**, select **Add a sender**.
3. Enter the sender name and address, choose the site, and save. Enter the reply-to address and footer values here too.
4. Check that the **Sender address** setting below is **Site domain**.

### Which address terms emails come from

You can send terms emails even if you haven't verified a mail domain. The address is decided per site.

| Verified domain | Your choice | Sent from |
|---|---|---|
| Yes | **Site domain** (default) | An address on your domain |
| Yes | `noreply@term.quiry.me` | `noreply@term.quiry.me` |
| No | Either | `noreply@term.quiry.me` |

The verified domain here is the domain of the sender linked to the site. If no sender is linked, or that sender's domain isn't verified, the workspace's default sending domain is used. It is the domain of the earliest-created sender with a verified domain. It is not used either if that sender is linked only to other sites, or if the site falls under one of the two cases above. When mail goes out from `noreply@term.quiry.me`, the linked sender's name, reply address and footer are used even if their domain is no longer verified. A temporary workspace that isn't connected to an account can't use this address.

Change the address in the console.

1. In **Settings**, under **Terms settings**, open **Auto notices and badge**.
2. Find the site under **Sender address**. It also shows the address in use now (**Currently sent from**). A site that goes out from `noreply@term.quiry.me` because it has no sender says so and shows an **Add a sender** link.
3. Choose **Site domain** or `noreply@term.quiry.me`. Your choice is saved right away.

To change the address you need permission to view that site's settings and to change workspace settings. It works on any plan. The choice applies to terms emails only. Mail you send from the same site with [Send](/docs/send-newsletter) keeps its address, and Send always needs a verified domain.

### Preview before you send

Before attaching a notice, preview what will go out: the **subject**, the **body**, the **sender** and the **number of recipients**. A preview saves nothing and sends nothing. The scheduled email is the same as the one you previewed.

### Schedule a notice on a published version

In the console, find the version marked **No notice** in the **Versions** table of the item detail and select **Add notice**. If you later published another version with the same effective date, the old one shows neither **No notice** nor **Add notice**. The newer version has replaced it, so attach the notice to the one published last. With MCP, follow these steps.

1. Pass `text_id` to `preview_consent_notice` and check the email. If you have a customer message, pass it as `message`, and to say why the terms change, pass `reason`.
2. If the change is unfavorable to customers, pass `unfavorable: true`.
3. Pass the same values to `notify_consent_text` to schedule it. To send right away, set `send_at` to `now`.

Once scheduled, one send is queued for each customer who agreed. You get `notice_exists` if the version already had a notice, `text_effective_passed` if the effective date has passed, and `notify_too_close` if the send date has passed. Arguments and errors are in [API tokens and MCP](/docs/tokens).

## Ask an AI

If you build your site with a tool like Cursor, Claude Code, or Lovable, give it the address of this chapter.

```
Read quiry.me/docs/term-consent and add `term` to `data-modules` in the quiry install code.
Put a `data-quiry-consent="privacy,marketing_email"` checkbox under the sign-up form and a `data-quiry-term="privacy"` link in the footer.
```

You can also create items, write drafts, and publish over MCP. The available tools are in [API tokens and MCP](/docs/tokens).

## When it doesn't work

- **The checkbox isn't drawn**: Check that `data-modules` includes `term` and that the item key is right. A key that doesn't exist on that site isn't drawn.
- **The terms don't open**: In the **Versions** table on the item's detail page, check that a published version exists. The `data-quiry-term` value can only use letters, digits, `_`, and `-`.
- **Consent doesn't show in the history**: An item that isn't published yet has no text version. Also check that the site and the item key are the right ones.
- **Terms and consent are off**: Turn on Terms and consent under Integrations in settings.

Next: [Members and permission groups](/docs/members).

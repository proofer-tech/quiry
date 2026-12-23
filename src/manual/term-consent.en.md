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

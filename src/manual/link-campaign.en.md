# Make, place and check a link

Short links, QR codes and campaign links with UTM tags are made at link.quiry.me. When someone who clicked a link later starts a conversation or submits a form, their customer activity shows which link they came from.

## Make a link

1. At link.quiry.me, open **Links** for the workspace you picked at the top and press **New link**.
2. In **Address to shorten**, enter the destination starting with `https://`.
3. In **Name**, write a name that tells you where the link is used.
4. Under **Marketing tags (UTM)**, fill in the required keys `utm_source`, `utm_medium` and `utm_campaign`. Values are saved in lowercase.
5. Press **Create**. The link is made and its short address is copied.

| Key | Example value |
|---|---|
| `utm_source` | `newsletter`, `instagram` |
| `utm_medium` | `email`, `cpc`, `qr` |
| `utm_campaign` | `spring_sale` |

Required keys can't be removed. To tell links apart further, use **Add key** to add a reserved UTM key such as `utm_content` or `utm_term`, or a key of your own. You can add up to 30 keys, and a value can be up to 500 characters. `qlk` is used by quiry and can't be used.

Pick the **Editing mode** from **Table**, **Query** or **JSON**. Check the final address with the UTM tags under **Redirects to**.

### Redirect screen

On Free, visitors see the destination domain for 3 seconds before they are sent on. Turning off the **quiry redirect screen** for each link and sending visitors straight through is only on Business. Either way, visits are recorded the same.

## Place the link

Copy the short address with **Copy** in the list or on the detail page. It's already copied right after you create the link. The short address doesn't change even if you edit the destination later, so it's safe to print.

- In email, text messages, ads and posts, paste the short address as it is.
- For posters, business cards and slides, open **QR code**. **Copy QR image to clipboard** copies the image. Download the **SVG** if you need vectors, or the **PNG** otherwise. Under **Center**, choose **Workspace logo** or **None**.
- Visits through the QR code are recorded as `QR` under **Came from** in the visit log.

> Nothing here is irreversible. **Pause** a link on its detail page and bring it back with **Resume**. If you **Delete** it, visitors to the short address and QR code see an inactive link screen, and the records so far stay.

### Recording it in customer activity

The destination site needs the quiry install code so that a visitor who came through the link is connected to a customer when they later start a conversation or submit a form. The core alone is enough. The connection needs a conversation, form or sign-in from the same browser within 30 days. Copy the install code as described in [Install the widget](/docs/install).

```
<script src="https://quiry.me/core.js" data-workspace="my-team" data-ref="docs-link-campaign" async></script>
```

Use the install code exactly as you copy it from the screen. The example above only shows the shape with the core alone.

## Check where visitors came from

Open a link to see these on its detail page.

- **Clicks**: how many times it was clicked, and the increase over the last 7 days.
- **Visitors**: repeat taps from one device count once.
- **Customers**: people identified by conversation, form or sign-in.
- **Conversations and forms**: how many of each.
- **Clicks by day**: the last 14 days, in Korea time.
- **Came from**, **Device** and **Region**: split by site and UTM, device and browser, and city and country.
- **Visit log**: one row per visit. When a visitor becomes a customer, the **quiry customer** column shows their name, and pressing it opens the customer detail. IPs are not stored.

In the list, change **Period** to Last 7 days, Last 30 days, Last 90 days or All time, and **Sort** to Recently made, Most clicks or Most customers. **Search links** looks through names, original addresses and UTM values.

On the customer side, [Customers](/docs/contacts) shows **Came from a link** in their activity, with the first and last link, where they came from and the UTM tags.

## Ask your AI

If you connected MCP in a tool such as Cursor or Claude Code, give it this chapter's address. It makes links with `create_link`, reads visits with `list_links` and `list_link_clicks`, and gets the QR with `get_link_qr`. Making and reading links need keys with the **Manage links** and **View links** permissions.

```
Read quiry.me/en/docs/link-campaign and make a link to https://example.com/event.
Use utm_source=newsletter, utm_medium=email, utm_campaign=spring_sale, and get the QR image too.
```

> Tokens and how to connect are in [API tokens and MCP](/docs/tokens).

Next: [Create terms and consent and add them to your site](/docs/term-consent).

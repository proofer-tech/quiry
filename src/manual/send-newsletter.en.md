# Send an email and check the results

How to send a newsletter, an announcement or an ad email to your customers. The console steps come first, and the same job through MCP in an AI tool comes after. Text messages are not covered in this chapter.

## Before you start

1. Send opens at send.quiry.me. If you see a notice instead of the list, turn on quiry Send under **Integrations** in **settings**. While it is off, sending and test sends are refused.
2. Email goes out from an address on your own verified domain. Connect a domain first. [Terms emails](/docs/term-consent) go out from a quiry address without one, but the mail you create here needs a verified domain.
3. Fill in the sender details. Press **Sender details** on the writing screen. If you have created a sender, the **Senders** screen in settings opens. If not, a window opens where you type them. Without company (**Company name** on the settings screen), address and contact you can't send. They are added to the bottom of every email.

### Give each sender its own reply address and footer

You can create a separate sender for each site. Open a sender under **Senders** in **settings**. Below **Sender name** and **Sender address** you will find **Reply-to address**, **Company name**, **Address** and **Contact**. The reply-to address is where a customer's reply arrives. The other three go into the footer at the bottom of the email.

Which fields go into a message depends on the email.

| Email | Name, reply address and footer |
|---|---|
| General or ad email | The fields of the sender picked on the writing screen. If you don't pick one, the fields of the sender you created first |
| [Terms emails](/docs/term-consent) | The fields of the sender linked to the site. If that sender's domain is no longer verified and the email goes out from the workspace's default sending domain, the workspace's shared values |

Only the fields you leave empty take the workspace's shared value. The shared reply address, company name, address and contact are the fields of the sender you created first, the one marked **Default** in the list.

To change them, edit that sender's fields and press **Save**. The shared values change with them, and saving an empty field also removes the shared value. Saving fails while that sender's domain is not verified, so verify it first. If that sender's field is empty and a shared value exists, the field opens already filled with it. A value you saved in that sender's field earlier may differ from the shared one. Open the sender and press **Save** once to copy it over. Changes apply from the next send.

If you press **Delete** on your first sender, shared values that match its fields are removed and the others stay. The next sender becomes the first, and its fields reach the shared values only when you save it.

Before you create a sender, type the shared values under **Sender details** on the writing screen. `update_send_settings` in MCP can change them too, but it does not change any sender's fields. If your first sender has a value in a field, its emails use that value, and saving that sender again in the console replaces the shared value with it.

Shared values do not always fill the empty fields of other senders. If you have two or more sites and your first sender is linked only to other sites, they are not borrowed. The same applies if your first sender is not linked to any site and the earliest sender with a verified domain is linked only to other sites. With two or more senders, the first case usually applies. This holds for general, ad and terms emails. The company name then becomes the workspace name, the reply address becomes the workspace's reply address for inquiries (if set), and address and contact stay empty. General and ad emails need company, address and contact, so be sure to fill in **Address** and **Contact** on that sender.

### Connect a mail domain

1. Open **Mail domain** under **Send settings** in **settings**.
2. Press **Add domain**, type a domain such as `example.com`, and press **Add**.
3. Add the ownership TXT at the top of the table (`_quiry.example.com`) where you manage the domain, then press **Check now**. Once the TXT is found, three DKIM records appear in the table.
4. Add the rest of the **DNS records** from the table. **Copy all** copies them in one go. Hosts that support automatic setup, such as Cloudflare, Vercel and GoDaddy, show their own button.
5. Press **Check now** after adding them. They are also checked automatically four times a day, and it can take minutes to a day. Next to the status you can see whether the TXT and DKIM are each found.

When the status becomes **Verified**, you're done. The ownership TXT and the three DKIM rows are required, and DMARC is recommended. If the records of a verified domain disappear, sending on that domain stops, and it reopens once you restore them. For an email left on your first sender, **Send a test** goes out from a quiry address even before verification. The test is refused, though, if that sender is linked to a site, their domain is not verified, and the next sender on a verified domain is linked only to other sites. For an email with another sender picked, the test also goes out from that sender's address, so its domain must be verified.

> Free allows 1 domain.

### Move from Stibee

Bring your Stibee subscribers in as customers, then choose them as recipients.

1. Download your subscriber list from Stibee as a CSV.
2. Select **Import customers** if the customer list is empty, or **Import customers** under **More** if it has customers, and upload the file. It is recognized as it is.
3. Answer the questions in the window. If the file has no subscription status column, choose **Current subscribers** or **Unsubscribed people** for **Which people did you download in this file?** Unsubscribed people are added as customers who do not receive mail. Even if the file says they agreed to ads, the marketing email consent is kept in history only. Marketing SMS and terms of service consent are saved.
4. If some people have no consent date, choose whether to use the subscription date as the consent date or to import without the marketing consent.

If you downloaded subscribers and unsubscribed people separately, import each file once. The saving rules and undo are in [Customers](/docs/contacts).

### Bring over past sends

You can bring the subject, send date and results of emails you sent with another service into the send list and see them in one place. Only the records move, and no email is sent again. Email bodies, recipient lists, per-person open records and text message history are not moved.

1. If the send list is empty, press **Import past sends**. If it has emails, open **More** next to **New email** and press **Import past sends**.
2. Press **Download template**, write one email per row, save it as CSV and upload it.
3. Check the values in **Preview of recent sends**. On the right, check the number of sends to import, the period, the average open rate and the skipped rows.
4. Press **Import sends: {n}**.

| Template column | Required | How to write it |
|---|---|---|
| **Subject** | Yes | Cut off after 200 characters |
| **Sent on** | Yes | Like `2025-11-20` or `2025-11-06 10:00`. Times are Korea time |
| **Recipients** | No | `1204` |
| **Open rate** | No | `44%` or `44` |
| **Click rate** | No | `9%` or `9` |

Rows that start with `(Example)` are not imported, so you can leave them in. A file can be up to 10MB and 5,000 rows. Headings such as **Sent date**, **Delivered**, **Opens rate** and **CTR** in files from other services are recognized too. If there is an open count instead of an open rate, or a click count instead of a click rate, it is divided by the number of recipients, and left empty when there are no recipients. A rate written like `0.44` is read as 44% only when every value in the open rate column is 1 or less with no `%`. Click rates are then multiplied by 100 as well.

A row is skipped if the subject or send date is empty, the date can't be read or is after today, the number of recipients can't be read, or a rate can't be read or is outside 0 to 100. Read the reason, get those rows with **Download these rows**, fix them and upload again. A row with the same subject and send date as a send you already imported is counted, up to that many, under **Sends you already have** and is not added again.

Imported sends are mixed with your other emails by send date and marked **Imported**. They have no body, so selecting one does not open anything. They are left out of the numbers below.

| Not counted in | What it means |
|---|---|
| **Average open rate, last 3**, **Average click rate, last 3** | Calculated only from emails actually sent with quiry |
| **Emails sent this month** | Not counted, even if the date you import is in this month |
| Sending limit and credits | The limit is not used up and no credits are taken |
| First ad email check | After an import, you are still asked the first time you send an ad with quiry |

You can undo an import within 24 hours. Press **Undo** on the notice that appears when it finishes, or **Undo imported sends** under **More**, then press **Undo** once more. **More** undoes the most recent import. Undoing deletes only the imported sends, and emails you sent with quiry stay. After 24 hours, imported sends can't be deleted.

Only members with the **Write in Send** permission can import and undo. It works on every plan and creates no customers.

## Write it

1. In the send list, press **New email**. A draft is created.
2. Fill in the **Subject** and **Preview text**. Preview text shows next to the subject in the inbox list.
3. Write the body. Type `/` on a line to open the **Add a block** menu. You can add text, a big heading, a small heading, a bulleted list, a numbered list, a quote, an image, a button, a divider and a spacer.
4. Select text to use **Bold**, **Italic** and **Link**. To insert the recipient's name, type `{name}` or pick it with **{ } Insert variable**.
5. Images must be PNG, JPG, WEBP or GIF up to 5MB, and they need **alt text**. A button needs button text and a link that starts with `https://`.
6. In the preview on the right, switch between **Phone**, **Computer** and **HTML**, and check that **Email standards check** shows no warnings. Gmail cuts off the end of an email over 102KB.

Your changes are saved automatically. Links in the body become quiry links, so clicks are recorded, only while quiry links are turned on. If they are off, links stay as they are and **Clicks by link** stays empty.

### Choose the sender

On the writing screen, press the **From** field below **Preview text** and pick a sender from the list. The name and footer in the preview change to that sender's, and your choice is saved automatically. The test send and the real send also use that sender's name, reply address and footer. If you pick anyone other than your first sender, the sending address is theirs too.

If you don't pick one, the email goes out as the sender you created first. The address is theirs, or, if its domain is not verified, that of the next sender on a verified domain. If your first sender is linked to a site and that next sender is linked only to other sites, though, that address is not used, and both the test send and the send are refused. Even when another sender's address is used, the name, reply address and footer are your first sender's.

- The list shows your first sender and senders linked to a site. If someone is missing, link them to a site under **Manage senders** at the bottom of the list.
- When you pick another sender, their site becomes the site of the email. Ad consent and unsubscribes are checked for that site. For a sender linked to several sites, it is one of them.
- **Sender details** takes you to the Senders screen in settings. Pick the sender to edit there.
- An email made with **Copy and write new** starts over. The sender you picked is not copied.

### Choose recipients

Press **Choose recipients** to see three ways.

| Way | When to use it |
|---|---|
| **From quiry customers** | Narrow by site, tag, contact, receiving, last seen, source and custom fields with **Add condition**, then check people in the table |
| **Upload a file** | Upload a CSV or text file. Put one address per line, and a name on the same line if you like |
| **Type addresses** | One person per line, like `kim@example.com, Seoyeon Kim` |

Addresses from a file or typed in are kept as customers when you send. Customers who turned off email and bounced addresses can't be checked in the table, and they are left out once more right before sending. When you're done, press **Choose {n} people**.

## Send it

1. Press **Send a test** at the top to receive a copy first. In the window, pick the members who should get it and press **Send to {n}**. Only you are picked at first. You can pick any number of members of this workspace, and if someone is not in the list, search by name or email. People who have not accepted their invitation yet can't be picked. `[Test]` is added to the subject, and no credits are used.
2. Press **Send settings**.
3. Under **What kind of email is this?**, choose **General** or **Advertising**. There is no default, so you can't send until you choose.
4. Under **When**, choose **Send now** or **Schedule**. For a schedule, set the time. A time in the past is refused.
5. Check **Will receive** and **Credits this send needs**, then press **Send to {n}**.

An email gets a site when you schedule or send it. If you then delete or unlink that site's sender and your remaining senders are linked only to other sites, sending and test sends of that email are refused. You see "This site has no sender. Add one under Senders in settings". An email with a sender other than your first one is also refused if the domain of that sender's address is no longer verified. So is an email left on your first sender (including one with no site picked) if that sender's domain is no longer verified and the next sender on a verified domain is linked only to other sites. When the refusal is about the domain, you see "There is no verified sending domain. Verify one under sending domains in settings". The email is not sent from another address instead. If any of this happens after you scheduled, the email is not sent at that time and goes back to a draft.

| Kind | Who gets it | Added automatically |
|---|---|---|
| **General** | You can send without consent. Notices such as service status, policy changes and sign-up confirmations | Unsubscribe link, sender details |
| **Advertising** | Only people who agreed to ads | `(광고)` (Korean for "advertisement") before the subject, consent date, an unsubscribe link that needs no login |

Advertising needs **Terms & Consent** to be on, and asks you to confirm once the first time you send. Between 9 pm and 8 am, you choose for people without night ad consent: **Postpone to 8 am** or **Leave them out of this send**. If the body has wording that looks like promotion, a prompt shows **Change to ad**.

### Credits and the limit

An email costs 10 credits each. If credits fall short, it never sends to only some people, so everyone waits. Top up with **Top up** and it sends right away. There is no monthly cap on the number of emails, so you can send as many as your credits cover. Pricing and top-ups are in [Plans and credits](/docs/plan-credits).

Cancel a scheduled email with **Cancel schedule** on the result screen. It goes back to a draft and you choose recipients again. For a terms change notice, expand its row in the send list, check the email with **View email**, and cancel it with **Cancel schedule**. That version goes back to having no notice, and you set the notice again in Terms & Consent.

## Check the results

Open an email from the send list. The status is **Draft**, **Scheduled**, **Sending** or **Sent**. While it sends, the count of people sent refreshes every 5 seconds. Sending continues if you close the window.

After sending, the result screen shows these numbers.

| Item | Meaning |
|---|---|
| **Received** | People the email reached, and the bounce count |
| **Opened** | People who opened it |
| **Clicked** | People who pressed a link in the body |
| **Replied** | People who replied. Replies come into your inbox |
| **Opted out** | People who pressed the unsubscribe link |

Below that, see **Opens by hour after sending** (the first 48 hours), **Clicks by link** and **Replies**. **Open conversation** on a reply goes to that conversation in your inbox. **Records by recipient** shows, per person, whether they received it, when they opened it, which links they pressed and whether they replied, and you can filter by status. **Copy and write new** makes the same email again.

A customer who opted out gets **Opted out** under **Receive email** in the customer detail, and is left out of every later send.

## Send with MCP

You can do the same jobs with MCP tools. Connecting is in [Check and reply to conversations from Claude, ChatGPT and Cursor](/docs/mcp-clients). Give the token `send.read` to read, `send.write` to write and test, and `send.deliver` to send, schedule and cancel. A tool without its permission is refused.

| Job | Tool |
|---|---|
| See domains and DNS records | `list_send_domains` |
| Add, recheck or remove a domain | `add_send_domain` `check_send_domain` `remove_send_domain` |
| Read and change the workspace's shared sender details (used when a sender's field is empty) and the default button color | `get_send_settings` `update_send_settings` |
| See, create and edit per-site senders | `list_senders` `create_sender` `update_sender` |
| Create or edit an email | `create_send` `update_send` |
| Send a test to members | `send_test` |
| Send now or schedule | `schedule_send` |
| Cancel a schedule | `cancel_send` |
| See the list and results | `list_sends` `get_send_report` |
| Import past sends and undo | `get_import_template` `import_sends_csv` `undo_import` |

Tell the AI tool to go in this order.

1. Check for a verified domain with `list_send_domains`. If there is none, put the ownership TXT that `add_send_domain` returns into your DNS host and confirm with `check_send_domain`. Then add the DKIM records that appear and check again with `check_send_domain`.
2. Check the company, address and contact of your first sender (first in the list) with `list_senders`. An empty field is filled by the shared value from `get_send_settings`. If both are empty, fill that sender with `update_sender`. If you have not created a sender yet (`id` is `legacy`), use `update_send_settings`.
3. Give `create_send` the `subject`, `blocks` and `audience`. Block types are `p` `h1` `h2` `quote` `ul` `ol` `img` `btn` `hr` `sp`. `img` needs `alt`, and `btn` needs a `label` and an https `url`. For recipients, give conditions in `cond` of `audience`, or give addresses directly in `emails`.
4. Ask it to send a test to you or other members with `send_test` first. `send_test` sends only to addresses of members of this workspace. If even one address is not a member's, nothing is sent to anyone and it returns `send_not_member`. An invitation that has not been accepted yet counts as not a member. There is no limit on the number of members, and no credits are used.
5. `schedule_send` without `at` sends right away, and with an ISO 8601 time it schedules. It really sends to customers, so have a person confirm before you ask for it.
6. After sending, read `delivered`, `opened`, `clicked`, `replied`, `unsubscribed` and clicks by link with `get_send_report`.

MCP tools can't pick a sender. An email made with `create_send` goes out as the sender you created first. To send as someone else, pick them on the writing screen in the console.

If credits fall short, `schedule_send` returns `credit_exhausted`. It is also refused with an error code that starts with `send_` when sender details are empty or Send is off. A refusal because the site has no sender is `send_sender_required`. Create one for that site with `create_sender`. A refusal because the sender's domain is no longer verified is `send_domain_required`.

Next: [Create terms and consent and add them to your site](/docs/term-consent).

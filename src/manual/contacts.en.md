# Customers

This screen gathers everyone who has contacted you. Use it to see who is waiting for an answer and which records are the same person.

## Find a customer

- **Search** by name or contact info.
- Under **Filters**, narrow by conversation status, assignee, site, first visit and last seen, and whether an email or mobile number exists.
- **Sort** by most recent conversation, last seen, first visit, or name.

## Quick views and saved searches

**Quick views** are ready-made filters for common conditions.

| Quick view | Customers shown |
|---|---|
| Open conversations | Customers with an open conversation |
| New in last 7 days | Customers who first came in the last 7 days |
| Verified contact info | Customers who confirmed their contact info with a verification code |
| Possible duplicates | Customers who share an email or mobile number with another record |

To reuse your own filters, select **Save search**. It gets a name under **Saved searches**.

## Customer detail

Select a customer to open their detail.

- **Overview**: number of conversations, average first response time, notifications sent, and recent activity.
- **Activity**: conversation started, first reply, snoozes and closes, and notifications sent, in time order.
- **Go to open conversation**: jumps to that conversation in the Inbox.

## Merge the same customer

One person contacting you from two devices can end up as two customers. When the email or mobile number matches, "possible duplicates" appears at the top of the detail.

1. Open the detail of the customer you want to keep.
2. Select **Merge into this customer** next to the candidate.
3. Select once more to confirm.

> A merge cannot be undone.

## Import customers

Move customers and the consent you collected from another tool with a CSV file. An import on its own sends no email, text, push, or webhook to customers or to your team.

### Where to start an import

| Where | What to select |
|---|---|
| The customer list, when it is empty | **Import customers** |
| The customer list, when it has customers | **Import customers** under **More** above the list |
| **Import and export** in **Contacts settings** | **Upload file**. **Download template** next to it gets you an empty file |
| **Terms and consent** | **Import customers who consented** in [Terms and consent](/docs/term-consent) |

You need the **Edit customer details** permission to import customers. To start from **Terms and consent** you also need **Write Terms and consent**. Without permission the import buttons are hidden.

### Prepare your file

Fill the file from **Download template** with one customer per row. In the **Terms consent date**, **Email marketing consent date** and **SMS marketing consent date** columns, write the day that customer consented. A list downloaded from another tool can be uploaded as it is.

- Write dates year first: `2026-03-01`, `2026.3.1`, `2026. 3. 1.`, `2026/3/1`, `2026년 3월 1일` or `20260301`. A date with the year last, such as `3/1/2026`, is not read.
- To include a time, write `2026-03-01 14:30` or `2026년 3월 1일 오후 2:30`. `20260301` cannot take a time. Without a time it is midnight of that day.
- A column named with an item name followed by "consent date" or "동의일" is read as the date of consent to that item.
- A file with one consent item per row also works. It uses the **Consent item**, **Consent status**, **Consent time** and **Text version** columns.
- In a consent cell, Y, 예, 동의, 동의함, true, 1 and O mean consent. N, 아니오, 미동의, false, 0, X and an empty cell mean no consent and are not recorded as a withdrawal. 거부, 철회 and 수신거부 mean withdrawal.
- A column named **수신거부** or unsubscribed reads the other way around. Y means the customer does not want email.
- Unknown values and unreadable dates do not count as consent. The customer is imported without that consent.
- One file can hold up to 10,000 customer rows and 10MB. Save an Excel file as CSV UTF-8 before you upload it.

### Answer the questions and import

1. Drop the file in, or select **Choose a CSV file**.
2. The window opens one question at a time. It does not ask what the file already tells. It asks things such as which site the customers belong to, what the people marked Y for marketing agreed to receive, and what to do with people who have no consent date.
3. **Change** on **Found in the file** lets you change where each column goes. A column that has no place can become a new custom field, be added to the memo, or be left out.
4. Under **Customers to import** on the right, check how many are new customers, existing customers and skipped rows. If you started from **Terms and consent**, this heading is **Consents to save**. **View** on skipped rows shows the reasons. **Download these rows** saves them so you can fix them and upload again.
5. Select **Import customers: {n}**. The button stays off while a required question is open.

If you close the window while answering, open it again on the same screen within 24 hours to carry on. Closing it during an import asks whether to stop. If the import stops or the connection drops, the customers already saved stay. **Continue importing** carries on from there.

When it finishes, the result screen offers **Undo** and **Download results**. If you started from the customer list, **View imported customers** shows only the ones you just brought in. Clear the filter to get the full list back.

Cancel your old service only after you check the result, and keep the original file somewhere safe.

For moving a subscriber file downloaded from Stibee, see [Send an email and check the results](/docs/send-newsletter).

### How the same customer is found

quiry looks by member number first, then email, then mobile number. The rows below can't be matched to one person, so they are not imported and are listed as skipped rows with the reason.

- The member number and the email point to different customers.
- The email is the same but the member numbers differ.
- Only the mobile number matches and the names differ.

### Existing customers only get blanks filled

Values in your file do not replace values already in quiry.

- Name, member number and custom fields are added only when empty.
- Email and mobile number are added only when missing.
- Tags and sites are only added.
- The memo is appended. Text that is already there is not added again.

A customer with nothing to change counts as an existing customer, not as a skipped row. Uploading the same file again adds no customers and no consent history.

### How consent is saved

- **Opt-outs stay.** A customer who opted out before stays opted out, even if the file says consent with a later date. The consent from the file is kept in history only. For a customer who does not receive mail, only the marketing email consent from the file is kept in history this way; marketing SMS and terms of service consent are saved. This applies whether Receive mail was already off or this file turns it off. When one file has both consent and withdrawal for the same item, the later date wins.
- **The consent date is the date in the file.** A consent with an unreadable or future date is left out and the customer is imported. When the marketing consent date is empty, you choose whether to use the sign-up date as the consent date or to import without the marketing consent. An empty terms consent date takes the sign-up date. Without a sign-up date it is left out. The import time is never written as the consent date. An empty withdrawal date uses the import time.
- **Items are looked up on the customer's site.** A missing item is created there. Ad consent goes to the marketing email and marketing SMS template items, and terms of service consent goes to an item named "이용약관". You see the names of new items before you import.
- **Text version** is the version written in the file. Without one, it is the published text in effect on the consent date. Without that either, the version is unknown.
- If Terms and consent is off, or you don't have permission to record consent, only customers are imported. Receive mail is still turned off for customers who opted out.
- Imported consent uses no credits and sends no result notice. The two-year reconfirmation counts from the original consent date.

### Check imported consent

Open the customer and look at the history on the **Consent** tab.

- **Date column {column}**: which column of the file was used as the consent date. If the sign-up date filled it in, you see the name of that column.
- **Still opted out**: the file says consent, but the status was not changed to consented. You see it on consent from a customer who opted out before, and on marketing email consent from a customer who does not receive mail.

The CSV from **Download history** has a **Date column** column, and **Still opted out** is written in the **Status** column.

### Bring your terms of service text

When the file has terms of service consent, the window asks **Do you have the terms of service text shown at sign-up?** Choose **Paste the text**, enter your earlier text and **In use since**, then select **Use this text**. If the text changed over time, add each one with **Add text from another period**. **Import without the text** keeps only the consent date.

The pasted text becomes a published text effective on that date, and customers are not notified. For an item that already has published text, only a date before the latest of those effective dates is accepted, so the text customers see now does not change. A future date is not accepted. You can import consent without any text. With MCP you can pass the text along too.

### Free limit

On Free, an import does not start if it would take you over 1,000 customers. A draft customer that matches a row in the file counts as a new customer. If importing only customers with consent fits within the limit, the window offers **Import only the {n} who consented**. MCP can do the same.

### Undo

You can undo an import within 24 hours. An import that stopped partway can be undone too.

- **Undo** on the result screen
- **Undo the import** under **More** in the customer list and in **Terms and consent**. It undoes the latest one
- **Undo** on the recent import row in **Import and export** in **Contacts settings**. Several imports within 24 hours each have their own row

You are asked once more. If some customers will stay, you see how many.

| What | When you undo |
|---|---|
| New customers | Deleted. A customer is kept if since then they received email, have a conversation or a new response, gave or withdrew consent, or someone edited their details. A customer is also kept if a later import filled in or added values |
| Existing customers | Values the import changed go back only if they are still the same. Only the appended part of a memo is removed |
| Consent | History is not deleted. It is marked as undone, and the status is worked out again from what remains |
| New terms items and text | Kept. A later import uses them |
| Terms and consent, if the import turned it on | Stays on |

If you undo the later import first, the values it filled in no longer keep the customer. With no other reason to keep them, undoing the earlier import deletes the customer.

With MCP you can check before undoing how many customers would be deleted and how many kept.

### Result file

The result is kept as a CSV with one line per row: row number, outcome (new customer, existing customer, skipped), reason, consent saved, and email or mobile number. It is kept only for the 24 hours in which you can undo, then deleted. The uploaded file is deleted once the import finishes.

## Export customers

Get every customer as a CSV from **More** in the customer list or from **Import and export** in **Contacts settings**. Only members with the **Export data** permission see it.

## Delete a customer

**Delete customer** in the detail removes their contact info, devices, conversations, messages, and notification records. It cannot be undone. Use it when a customer asks you to erase their data.

## When contact info is masked

"Some contact info is hidden." means you do not have permission to view full contact info. If you need it, ask an admin for a permission group.

Next: [My notifications](/docs/my-notifications).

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

Move customers and consent from another tool with a CSV file. An import on its own sends no email, text, push, or webhook to customers or to your team.

### Prepare your file

Use one of two shapes.

| Shape | When | How to write it |
|---|---|---|
| quiry template | You move consent one item at a time | One consent per row, in the **Consent item**, **Consent status**, **Consent time** and **Text version** columns |
| Customer list | You use a list downloaded from another tool | One customer per row, with columns side by side such as ad consent, the date of ad consent, the date of terms consent, and the sign-up date |

- A column named with an item name followed by "동의일" or "동의한 날" is read as the date of consent to that item.
- In a consent cell, Y, 예, 동의, 동의함, true, 1 and O mean consent. N, 아니오, 미동의, false, 0, X and an empty cell mean no consent and are not recorded as a withdrawal. 거부, 철회 and 수신거부 mean withdrawal.
- A column named **수신거부** or unsubscribed reads the other way around. Y means the customer does not want email.
- Unknown values and unreadable dates do not count as consent. The customer is imported without that consent.
- One file can hold up to 10,000 customer rows and 10MB.
- A column that has no place can become a new custom field, be added to the memo, or be left out.
- A subscriber file downloaded from Stibee is recognized as it is. If it has no subscription status column, you choose whether the whole file is subscribed or unsubscribed.

### How the same customer is found

quiry looks by member number (external ID) first, then email, then mobile number. The rows below can't be matched to one person, so they are not imported and are listed as skipped rows with the reason.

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

- **Opt-outs stay.** A customer who opted out before stays opted out, even if the file says consent with a later date. The consent from the file is kept in history only. A customer who turned off Receive mail is treated this way for marketing email only; marketing SMS and terms of service consent are saved. When one file has both consent and withdrawal for the same item, the later date wins.
- **The consent date is the date in the file.** A consent with an empty, unreadable or future date is left out and the customer is imported. You get those rows and the reasons. With MCP you can choose to fill an empty date with the sign-up date. The import time is never written as the consent date. An empty withdrawal date uses the import time.
- **Items are looked up on the customer's site.** A missing item is created there. Ad consent goes to the marketing email and marketing SMS template items, and terms of service consent goes to an item named "이용약관". You see the names of new items before you import.
- **Text version** is the version written in the file. Without one, it is the published text in effect on the consent date. Without that either, the version is unknown.
- If Terms and consent is off, or you don't have permission to record consent, only customers are imported. Receive mail is still turned off for customers who opted out.
- Imported consent uses no credits and sends no result notice. The two-year reconfirmation counts from the original consent date.

### Bring your terms of service text

With MCP you can pass your earlier terms of service text and the date you started using it. It becomes a published text effective on that date, and customers are not notified. For an item that already has published text, only a date before the latest of those effective dates is accepted, so the text customers see now does not change. A future date is not accepted. You can import consent without any text.

### Free limit

On Free, an import does not start if it would take you over 1,000 customers. A draft customer that matches a row in the file counts as a new customer. With MCP, if importing only customers with consent fits within the limit, you can choose that.

### Undo

You can undo an import within 24 hours. An import that stopped partway can be undone too.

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

## Delete a customer

**Delete customer** in the detail removes their contact info, devices, conversations, messages, and notification records. It cannot be undone. Use it when a customer asks you to erase their data.

## When contact info is masked

"Some contact info is hidden." means you do not have permission to view full contact info. If you need it, ask an admin for a permission group.

Next: [My notifications](/docs/my-notifications).

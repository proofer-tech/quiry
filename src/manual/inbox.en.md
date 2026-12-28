# Inbox

This is the first screen you see in the console. The conversation list is on the left, the selected conversation is in the middle, and that customer's details are on the right.

## Find a conversation

- **Search**: by name, email, or message.
- **Status**: choose **Open**, **Snoozed**, or **Closed**.
- **Assigned to me**: only conversations assigned to you.
- **Unread**: only conversations with a customer message you have not read.
- **Sites**: with several sites, show conversations from one site only.

## Form response groups

When responses to the same form arrive in a burst, the list shows them as one row. Conversations are grouped when they started from a form, are open, have no member reply yet, and the customer has sent nothing after submitting the form, and there are 2 or more of them for the same form. A single one looks like a normal conversation.

The group sits where the most recent response arrived. It shows the response count and the unread count, and **Expand** lists the conversations one by one. In the expanded list, **View response table** opens the responses screen, and **Close all** closes every grouped conversation.

When a member replies or the customer sends more, that conversation leaves the group and goes to its place in time order. Conversations are not grouped while you **search**. The **Assigned to me**, **Unread**, and **Sites** filters apply before grouping. The numbers on the tabs and the side panel count conversations, not groups.

Groups and conversation rows carry a **Form** badge. The badge on a group opens that form, and the badge on a conversation row opens that customer's response detail.

## Reply

Select a conversation and type in the box at the bottom. `Enter` sends, and `Shift`+`Enter` starts a new line.

If the customer still has the widget open, they see your reply right away. If they closed it, a reply notification goes to the email they left, and "Sent Email notification to customer" appears in the conversation. If it went out through several channels, such as email and app push, they share one line ("Sent Email, App push notification to customer"), and hovering shows the time for each channel. You set when that notification goes out in [Notifications](/docs/notifications). Once the customer reads your last reply, " · Read" is added to the end of that notification line (its icon gets a check mark), or "Read by customer" appears on its own if no notification went out. And no email notification goes out for a reply they have read.

## Send and receive files

Photos and files from a customer show up in the conversation. Click a photo to open it larger, press `←` and `→` for the next photo, and `Esc` to close. **Download original** saves it. For other files, click the name to download.

To attach files to a reply, click the clip (**Attach files**) in the input box, drag files onto it, or paste a copied image. Files upload right away and appear in a row above the input box. Remove a wrong pick from the row. Click **Send** and they go along with your text. You can send files without any text, too.

- You can send up to 5 files at a time, each up to 10MB.
- Executables and scripts are blocked with "This file type can't be sent."

Files exchanged in this conversation are collected under **N files in this conversation** in the right panel. Click a name to download, or click a photo to see it larger.

## Internal notes

You can leave a note inside a conversation that only your team sees. Choose **Internal note** above the box, or press `Tab` to switch between reply and note. Customers never see notes.

## Assignee

Select the assignee above the conversation and pick a member. Once conversations have assignees, the **Assigned to me** filter shows just yours.

When another member has the same conversation open, you see "… are viewing". It keeps two people from answering the same conversation at once.

## Snooze and close

| Button | When to use it | What happens |
|---|---|---|
| Snooze | You cannot answer now and need to come back later | The conversation is **Snoozed** until the time you pick: 1 hour, 3 hours, Tomorrow at 9 AM, or 3 days |
| Close | The conversation is finished | It becomes **Closed** |
| Reopen | You need a snoozed or closed conversation again | It goes back to **Open** |

## Customer details

The panel on the right shows this customer's contact info, the page where they started, their devices, and their other conversations. You can edit the name and customer note right there. **Email verified** next to an address means the customer confirmed it with a verification code.

## Import past conversations

You can bring the conversations you had with customers in another tool into the inbox. There are two places to start.

- **Before your first inquiry**: in the getting started panel on the right, under the team invite, click **Import past conversations** in **Move from your old tool**.
- **Any time**: in **Settings**, open Inbox settings **Basics** and click **Upload file** under **Import past conversations**.

You need the **Workspace settings** permission. Without it, or while the workspace is locked, the import is not shown.

1. Fill one message per row into the file you get from **Download template**. You can also download it from the same place in Settings.
2. Drag the file into the dialog, or click **Choose a CSV file**.
3. Check in **Preview of the first conversation** that the first five lines of the first conversation were read correctly. If you have two or more sites, also answer **Which site are these conversations from?**
4. On the right, check the numbers of conversations to import, messages, new customers, conversations you already have, and skipped rows, then click **Import N conversations**.

| Column | What to enter |
|---|---|
| Conversation ID | Required. Rows with the same ID become one conversation |
| Customer email, Customer phone, Customer member number | Enter at least one. Missing customers are created |
| Sender | Required. One of `Customer`, `Operator`, `Note` |
| Operator name | For rows an operator sent |
| Sent at | Required. Write it like `2025-11-03 10:12` |
| Message | Required |
| Status | `Open` or `Closed`. Empty means closed |

One import takes up to 50,000 message rows and 10 MB. On Free, you can't import if the total number of customers would go over 1,000.

After the import, the **Closed** tab of the inbox opens and imported conversations carry an **Imported** mark. Conversations you marked `Open` are under Open. Customers are not notified. A conversation with the same customer, first message time, and first message text already exists, so it is not created again.

### Undo imported conversations

You can undo within 24 hours of the import. Click **Undo** in the message that appears when it finishes, or **Undo** on the recent import line in Inbox settings **Basics**. You are asked once more. A conversation that got a new message since then stays, and only the imported messages are deleted. New customers created by the import are deleted too if nothing changed for them since.

## When it says you lack permission

Replying, notes, assigning, and changing status each have their own permission. If you see a message like "You don't have permission to reply", ask an admin for a permission group. Permissions are covered in [Members and permission groups](/docs/members).

Next: [Customers](/docs/contacts).

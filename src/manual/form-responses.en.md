# Responses and conversations

One survey response becomes one new conversation in your inbox. You review responses together as a table at form.quiry.me, and you reply in the inbox of the quiry console.

## Response table

Open a survey and click the **Responses** tab. Each row is one response, and each question has a column. The small text under a column name is the question's key.

- **quiry customer**: The customer the respondent is linked to. Hover over the name to see the same summary card as in the inbox, and click it to go to the customer's details.
- A green check next to an email means the email was verified with a code.
- **Conversation**: The reply status (Needs reply, Replied, Closed) of the conversation started by that response. A closed conversation shows as Closed instead of a reply status and is not counted as needing a reply. Click **View conversation** to open it in the inbox.

## Search and filter

- **Search responses** looks through every answer.
- Click **Filter** to add criteria. You can filter by the same conversation status as the inbox (Open, Snoozed, Closed) and reply (Needs reply, Replied), plus question, quiry customer, and submitted date. To see only responses you haven't answered yet, pick **Needs reply** under reply.
- For choice questions, you see the response count for each option and pick from them. For text questions, you enter a condition such as Contains or Equals, and a value.
- For submitted date, use a quick pick such as Today or Last 7 days, or click a start and end date on the calendar.
- Added filters stay above the table as chips. Click a chip to edit it, and click × to remove it.

## Download CSV

**Download CSV** downloads exactly the results you have filtered. The number next to the button is how many responses you will download. Column names are the question keys.

## Move from another tool

### Import a survey

You don't have to rebuild the questions you already use. Click **Import** in the survey list and the question template creates a new survey. Don't upload a file exported from another tool as is. Copy your questions into the template.

1. Click **Get template** in the dialog.
2. Fill in one question per row. The dialog lists what goes in each column.
3. Drag the filled CSV into the dialog, or choose it.
4. Check the questions in the preview, then click **Create survey with N questions**.

Fill in the columns like this. **Question** and **Type** are required.

- **Question** is the question name. It becomes the column name in the response table.
- **Type** is one of Name, Email, Phone, Short text, Long text, Choose one, Choose several. Use the Korean labels shown in the dialog.
- **Key** uses lowercase English letters and `_`. If you leave it empty, it is made from the question name. A duplicate key gets `_2`, `_3` added at the end.
- **Required** is `예` (yes) for a required question and empty otherwise.
- **Options** are for choice questions only, separated by `|`, for example `Diagnosis|Leadership training`.
- **Hint** is the small text under the question.
- **Hidden** set to `예` makes a hidden question that your site fills in.

Headers can be Korean or English. Rows that start with `(예시)` are not read, and you can upload up to 200 questions.

The preview first shows the number of questions, required questions, and questions whose type changed, then lists each question in a table. A type quiry doesn't know becomes Short text. For example, if you write `date` as the type, there is no date type, so that row gets **Changed to short text** with the reason. Click **Upload another file** to swap the file, or **Cancel** to stop.

The survey is created as private. Check the questions in the editor before you publish it. If you created it by mistake, delete the survey instead of undoing. See [Archive and delete](/docs/forms).

You can also hand it to the AI you already use. Give an AI connected through MCP your list of questions and have it create the survey with `create_form`. Tokens and setup are in [API tokens and MCP](/docs/tokens).

Responses move after the survey exists. Continue with Import responses right below.

### Import responses

Responses you already collected elsewhere don't need to be collected again. Click **Import** in the response table. The only format is the quiry template, so don't upload a CSV exported from another tool as is. Copy the answers into the template. For Tally, see [Move from Tally](https://form.quiry.me/tally).

1. Click **Get template** in the dialog. It has a column for each question in this survey.
2. Fill in one response per row. The dialog lists what goes in each column.
3. Drag the CSV into the dialog, or choose it.
4. Check the preview, then click **Import N responses**.

#### Filling in the columns

- Write **Submitted at** like `2026-11-27 13:52`. If you leave it empty, the time of the import is used.
- A header can be the question name or the question key.
- Text answers go in as written, line breaks included.
- For choice questions, write the option name exactly. Separate several options with `|`, for example `Email|Phone`.
- You can also add a column for a hidden question.
- Columns that match no question are skipped, so set up your questions first and then get the template.
- Rows that start with `(example)` are not read.
- One import takes up to 5,000 rows and 10 MB.

quiry finds the customer from the email in the contact question and links to them. If there is no matching customer, it creates a new one. When email is a required question, rows with an empty email are not imported.

#### Preview

After you upload, a preview comes first instead of an import. It shows the number of responses, new customers, linked customers, and rows to skip, plus how the first response will look. If any rows are skipped, a table lists each row number and the reason: a malformed email, a malformed submit time, or an empty required question.

**Download N skipped rows as CSV** downloads only the skipped rows. Fix them and upload again. To swap the file, click **Upload another file**.

#### Import and undo

Click **Import N responses** and they go into the response table. Imported responses carry an **Imported** mark, and their submit time is the one in your CSV.

Imported responses don't open a conversation. No notifications, webhooks, or reply emails are sent either. For a response that needs a reply, click **Open conversation** to start one.

If you imported the wrong file, click **Undo** in the notice above the table. You can undo within 24 hours of the import, and the notice shows the deadline.

#### Import with MCP

You can do the same without the screen, through MCP. Get the template with `get_form_import_template` and upload the filled CSV with `import_form_responses_csv`. To undo, use `undo_import`. Tokens and setup are in [API tokens and MCP](/docs/tokens).

## In the inbox

- A conversation started by a survey shows **Survey** in the inbox list.
- The first message of the conversation is a survey card. It previews up to 4 questions, and you see the rest in the form.quiry.me responses with **View all responses**.
- Replying works the same as for any other conversation. The customer gets the alert at the contact they entered in the reply contact question.

## Where customers get your reply

When a customer who asked through a survey clicks the button in a reply email or text, the conversation opens in the widget window on the start page if that page exists and the install code is confirmed on that site. Otherwise it opens in quiry's customer conversation screen.

## Link to a quiry customer

When we can tell who responded, the response is attached to the quiry customer who already exists.

- A response from a signed-in member: It joins the same customer as the member your site reported with `Quiry.identify`. The method is under connecting signed-in sites in [Install the widget](/docs/install).
- A survey with contact verification on: The response attaches to the customer with the same verified email.
- A response that isn't verified isn't merged automatically, even with the same email. It becomes a new customer. If it's the same person, merge them in [Customers](/docs/contacts).

> Viewing responses and downloading them as CSV needs the **View responses** permission. Without the permission to see full contacts, email and phone answers are masked. How to read responses over MCP is in [API tokens and MCP](/docs/tokens).

Next: [Add a waitlist form to your Lovable app](/docs/lovable-form).

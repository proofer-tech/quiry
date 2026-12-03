# Responses and conversations

One survey response becomes one new conversation in your inbox. You review responses together as a table at form.quiry.me, and you reply in the inbox of the quiry console.

## Response table

Open a survey and click the **Responses** tab. Each row is one response, and each question has a column. The small text under a column name is the question's key.

- **quiry customer**: The customer the respondent is linked to. Hover over the name to see the same summary card as in the inbox, and click it to go to the customer's details.
- A green check next to an email means the email was verified with a code.
- **Conversation**: The reply status (Needs reply, Replied) of the conversation started by that response. Click **View conversation** to open it in the inbox.

## Search and filter

- **Search responses** looks through every answer.
- Click **Filter** to add criteria. You can filter by the same conversation status as the inbox (Open, Snoozed, Closed) and reply (Needs reply, Replied), plus question, quiry customer, and submitted date. To see only responses you haven't answered yet, pick **Needs reply** under reply.
- For choice questions, you see the response count for each option and pick from them. For text questions, you enter a condition such as Contains or Equals, and a value.
- For submitted date, use a quick pick such as Today or Last 7 days, or click a start and end date on the calendar.
- Added filters stay above the table as chips. Click a chip to edit it, and click × to remove it.

## Download CSV

**Download CSV** downloads exactly the results you have filtered. The number next to the button is how many responses you will download. Column names are the question keys.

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

Next: [Members and permission groups](/docs/members).

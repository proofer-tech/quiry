# Add a support chat to a Next.js app

You can add a support chat to a Next.js app without signing up. The agent creates a temporary workspace and puts the install code once before `</body>` in `app/layout.tsx`, and later you connect it to your account with a connect link. Messages from visitors arrive in the console under **Inbox** once you have connected, and if a visitor closes the window, they get an email when you reply.

## Add it without an account

Paste this prompt into an agent such as Cursor, Claude Code or Codex. Installing the quiry skill is covered in [Add a support chat with Cursor, Claude Code or Codex](/docs/cursor).

```
Add the quiry support chat to this Next.js app.
1. If you have the quiry skill, follow it. If not, read https://quiry.me/llms.txt.
2. I do not have a quiry account yet, so create a temporary workspace with POST https://quiry.me/api/v1/claimable. The body is JSON with origin (this app's address), modules (["chat"]) and ref ("docs-add-chat-nextjs").
3. Add the install code from the response once, just before </body> in app/layout.tsx. Do not add it per page or per component.
4. Follow tell_user and claim_url_handling in the response exactly. Tell me the connect link only. Do not write it into files, commits, issues or logs.
```

When the agent is done, it gives you a connect link. Four things are left for you.

1. Open the connect link.
2. Open the app on localhost or a preview address. A banner above the widget shows a 6-digit **connect code**. The code is only on this banner.
3. Enter the connect code on the link page, sign in, and finish **Connect to account**.
4. Click the chat button at the bottom right and send a test message. After you connect, if it shows up in the console under **Inbox**, you are done.

Before you connect, only 50 new conversations are kept and sending is off. If you do not connect within 7 days, the widget turns off and the messages are deleted. A temporary workspace already allows the app address and preview addresses, so you do not need to fill in **Allowed domains**.

## If you already have an account

1. In the quiry console, open **Settings**, choose **Add site** to create a site, and put your app address in **Allowed domains**. The full steps are in [Install the widget](/docs/install).
2. On the **Install** tab, choose **Copy code**.
3. Paste it just before `</body>` in the root layout, `app/layout.tsx`.
4. Open the app, click the chat button at the bottom right, and send a test message. If it shows up in the console under **Inbox**, you are done.

```
<script src="https://quiry.me/core.js" data-workspace="my-team" data-modules="chat" data-widget="my-site" data-ref="docs-add-chat-nextjs" async></script>
```

Use the `data-workspace` and `data-widget` values from your own **Install code**. `my-team` and `my-site` above are examples. To hand it to an agent, ask it to read `https://quiry.me/en/docs/install.md` and add the code once in `app/layout.tsx`.

## Why only once

In an app that moves between pages, like Next.js, putting the install code in every route can make the widget appear twice. Put it once in the root layout. Call `Quiry.identify` again only when the member's info changes. To link signed-in members, see [Identify logged-in users in the support chat](/docs/identify-users).

## Show a survey too

To show a survey inside your site, change `data-modules` in the install code to `chat,form`. The steps are in [Show a survey on your site](/docs/form-install). Add `Read quiry.me/docs/form-install and turn on the survey module too` to the prompt.

For a waitlist form, see [Add a waitlist form to your Next.js app](/docs/nextjs-form). To collect newsletter subscribers, see [Collect newsletter subscribers](/docs/newsletter-signup).

Next is [Identify logged-in users in the support chat](/docs/identify-users).

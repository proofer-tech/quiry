# Add a support chat with Cursor, Claude Code or Codex

For an app built with a coding agent such as Cursor, Claude Code or Codex, you can add a support chat without signing up. The agent creates a temporary workspace and installs the widget, and later you connect it to your account with a connect link. Messages from visitors arrive in the console under **Inbox** once you have connected.

## Add it without an account

First install the quiry skill in your agent, which makes the prompt below shorter. It is one line in a terminal.

```
npx skills add proofer-tech/quiry
```

In Claude Code you can also install it as a plugin.

```
/plugin install quiry --marketplace proofer-tech/quiry
```

Then paste this prompt into the agent.

```
Add the quiry support chat to this app.
1. If you have the quiry skill, follow it. If not, read https://quiry.me/llms.txt.
2. I do not have a quiry account yet, so create a temporary workspace with POST https://quiry.me/api/v1/claimable. The body is JSON with origin (this app's address), modules (["chat"]) and ref ("docs-cursor").
3. Add the install code from the response once, just before </body> in the file every page shares (the layout or index.html). Do not add it again on route changes.
4. Follow tell_user and claim_url_handling in the response exactly. Tell me the connect link only. Do not write it into files, commits, issues or logs.
5. Tell me which file you changed.
```

When the agent is done, it gives you a connect link. Three things are left for you.

1. Open the connect link the agent gave you.
2. Open the app on localhost or a preview address. A banner appears above the widget with a 6-digit **connect code**. The code is not in the link or in the agent's reply. It is only on this banner.
3. Enter the connect code on the link page, sign in with Google or email, and finish **Connect to account**.

Before you connect, only 50 new conversations and 100 form responses are kept, and sending is off. If you do not connect within 7 days, the widget turns off and the messages are deleted. After you connect, the install code keeps working and the messages received so far arrive in your **Inbox**. The link locks after 5 wrong codes.

## Check that it works

1. Reload the app. A chat button appears at the bottom right.
2. Click the button and send a test message.
3. After you connect, if it shows up in the console under **Inbox**, you are done.

A temporary workspace already allows the app address, localhost and preview addresses, so you do not need to fill in **Allowed domains**. If the button does not appear, see [Troubleshooting](/docs/troubleshooting).

## If you already have an account

With an account, you can create the site yourself and paste in the install code.

1. In the quiry console, open **Settings** and choose **Add site** to create a site. The full steps are in [Install the widget](/docs/install).
2. Put the app address in **Allowed domains**. If the preview address and the live address differ, add both.
3. Open the site's **Install** tab and choose **Copy code** to copy the install code.
4. Paste the install code into the prompt below and give it to the agent.

```
Add the quiry support chat to this app.
1. Read https://quiry.me/docs/install.md and follow it as written.
2. Add the install code below once, just before </body> in the file every page shares (the layout or index.html). Do not add it again on route changes.
3. Tell me which file you changed.

<paste the copied install code here>
```

## Show a survey too

To show a survey inside your site, add one survey module line right below the install code. The steps are in [Show a survey on your site](/docs/form-install). Add `Read quiry.me/docs/form-install and add the survey module too` to the prompt.

To collect newsletter subscribers, see [Collect newsletter subscribers](/docs/newsletter-signup).

## Identify signed-in members

If your app has sign-in, you can link the signed-in member to a quiry customer. Create the signature on the server only. The prompt and the rules to give a coding AI are in [Identify logged-in users in the support chat](/docs/identify-users).

> I have not yet tested this prompt in the agent myself (unconfirmed). If the chat button does not appear, ask the agent again which file the install code should go in.

Next is [Add a support chat to your Bolt app](/docs/bolt).

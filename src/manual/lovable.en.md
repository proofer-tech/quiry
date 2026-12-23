# Add a support chat to your Lovable app

To add a support chat to your Lovable app, add one line of the quiry widget. You do not need an account. Paste the prompt below into Lovable and it creates a temporary workspace and adds the code. Messages from visitors arrive in the console under **Inbox**.

## Start without an account

If you have no account, take this path. Paste the prompt below into Lovable.

```
Add the quiry support chat to this app.
1. Read https://quiry.me/llms.txt and follow it as written.
2. I have no quiry account, so create a temporary workspace with POST https://quiry.me/api/v1/claimable. Use this app's preview address as origin, ["chat"] as modules and "docs-lovable" as ref.
3. Add the install_code from the response once, just before </body> in the file every page shares (the layout or index.html). Do not add it again on route changes.
4. Do not write the connect link (claim_url) from the response into files, commits, logs or the install code. Tell me only.
5. Tell me which file you changed.
```

Now it is your turn.

1. Open the connect link Lovable gave you. The link is only in Lovable's reply.
2. The link page asks for a connect code. Open the app on localhost or the preview address and the strip above the widget shows a 6-digit connect code. Enter it.
3. Sign in to connect it to your account. If you have none, create one on that screen.

Until you connect, the workspace is temporary: it keeps only a limited number of new conversations and survey responses, and sending is off. Connect within the time limit and everything moves to your account as it is. In a temporary workspace, the origin the AI sent and the preview address are already open under allowed domains, so you do not need to add them.

## If you already have an account

This path creates the site in the console and pastes a copied install code.

1. In the quiry console, open **Settings** and choose **Add site** to create a site. The full steps are in [Install the widget](/docs/install).
2. Put the app address in **Allowed domains**. If the preview address and the live address differ, add both.
3. Open the site's **Install** tab and choose **Copy code** to copy the install code. It looks like this. `data-ref` records which guide you installed from.

```html
<script src="https://quiry.me/core.js" data-workspace="<workspace>" data-modules="chat" data-widget="<site>" data-ref="docs-lovable" async></script>
```

4. Paste the copied install code into Lovable together with the prompt below.

```
Add the quiry support chat to this app.
1. Read https://quiry.me/docs/install.md and follow it as written.
2. Add the install code below once, just before </body> in the file every page shares (the layout or index.html). Do not add it again on route changes.
3. Tell me which file you changed.

<paste the copied install code here>
```

## Check that it works

1. Reload the app. A chat button appears at the bottom right.
2. Click the button and send a test message.
3. If it shows up in the console under **Inbox**, you are done.

If the button does not appear, first check that **Allowed domains** includes the address you opened. The rest is in [Troubleshooting](/docs/troubleshooting).

## Show a survey too

To show a survey inside your site, add one survey module line right below the install code. The steps are in [Show a survey on your site](/docs/form-install). Add `Read quiry.me/docs/form-install and add the survey module too` to the prompt.

For a waitlist form, see [Add a waitlist form to your Lovable app](/docs/lovable-form). To collect newsletter subscribers, see [Collect newsletter subscribers](/docs/newsletter-signup).

## Identify signed-in members

Lovable apps often use Supabase Auth for sign-in. Use the Supabase user id (`user.id`) as the member id, and create the signature on the server side where the secret can stay private, such as a Supabase Edge Function. The prompt and the rules to give a coding AI are in [Identify logged-in users in the support chat](/docs/identify-users).

> I have not yet tested this prompt in Lovable myself (unconfirmed). If the chat button does not appear, ask Lovable again which file the install code should go in.

Next is [Add a support chat with Cursor, Claude Code or Codex](/docs/cursor).

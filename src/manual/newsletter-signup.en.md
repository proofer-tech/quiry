# Collect newsletter subscribers

The steps to put a signup form on your site, get and record marketing consent, and send a newsletter only to people who agreed. Forms, terms and consent, and sending are separate screens in quiry, so this chapter links the three into one line. Each step links to the chapter with the details.

## Start without an account

If you have no account, take this path. Paste the prompt below into your AI tool.

```
Add a newsletter signup to this site.
1. Read https://quiry.me/llms.txt and follow it as written. If a skill is available, read the skill.
2. I have no quiry account, so create a temporary workspace with POST https://quiry.me/api/v1/claimable. Use this site's address as origin, ["form","term"] as modules and "docs-newsletter-signup" as ref.
3. Add the install_code from the response once, just before </body> in the file every page shares. Leave data-ref in the install code as docs-newsletter-signup.
4. Do not write the connect link (claim_url) from the response into files, commits, logs or the install code. Tell me only.
5. Tell me which file you changed.
```

Now it is your turn.

1. Open the connect link the AI gave you. The link is only in the AI's reply.
2. The link page asks for a connect code. Open the site on localhost or the preview address and the strip above the widget shows a 6-digit code. Enter it.
3. Sign in to connect it to your account. If you have none, create one on that screen.

Until you connect, the workspace is temporary: it keeps only 100 survey responses and sending is off. If you do not connect within 7 days, the responses are deleted. So create the signup form and the consent text in the order below after you connect, and send the newsletter after you connect.

## If you already have an account

Create a site in the console, then copy the install code and paste it. The steps are in [Install the widget](/docs/install). Put `form,term` in `data-modules` of the install code. If you already use the support widget, it is `chat,form,term`. The three steps below are the same.

## 1. Create the signup form and add it

At form.quiry.me, press **New survey** and make a form with one email question. Set the question type to email and the key to `email`. Add a name question if you want names too. This email becomes the address the newsletter goes to.

On your site, add `data-quiry-form` and the survey id to a button to open it as a modal.

```
<button data-quiry-form="7Kp2xQ">Subscribe</button>
```

The survey id is in the survey's **Share** window. Opening as a modal, a layer or an embed is in [Show a survey on your site](/docs/form-install), and questions and keys are in [Create a survey](/docs/forms).

## 2. Get marketing consent

Ad email can only go to people who agreed to receive it. Consent is collected from an item at term.quiry.me, separate from the form.

1. At term.quiry.me, press **Create the 4 default templates**. The marketing and advertising email item has the key `marketing_email`.
2. Press **Edit text** to adjust the text to who sends and what you send, then press **Publish**. You cannot add consent to your site before you publish.
3. Put a consent check right above the subscribe button.

```
<div data-quiry-consent="marketing_email"></div>
<button data-quiry-form="7Kp2xQ">Subscribe</button>
```

A checked box is recorded as consent and an unchecked box as withdrawal. Who agreed to which version and when is on the **Consent** tab of the customer detail. Creating items, publishing and downloading consent records are in [Create terms and consent and add them to your site](/docs/term-consent).

> Someone who submits the form without the check is still saved as a customer, but is not included in the people who receive ad email.

## 3. Send to the people who agreed

After you connect, send from send.quiry.me.

1. Press **New email** and write the subject and body.
2. In **Choose recipients**, use **From quiry customers**, add a condition and narrow it with the receiving-email condition.
3. In **Send settings**, under **What kind of email is this?**, choose **Advertising**. Advertising goes only to people who agreed, and two things are added automatically: `(광고)`, Korean for "advertisement", before the subject, and a sign-in-free unsubscribe link. The label stays in Korean even when your email is written in English.
4. Press **Send a test** to receive it first. Only you are picked in the window, and you can add other members. A test uses no credits. Once you have checked the email, press **Send to {n}** on the screen to send it to customers.

Connecting a mail domain, sender details, credits and checking results are in [Send an email and check the results](/docs/send-newsletter). To send from an AI tool, use the MCP tools in the same chapter, and have a person confirm before `schedule_send`, which really goes out to customers.

## When it does not work

- **The check does not appear**: Check that `data-modules` has `term` and that you published the `marketing_email` item.
- **The survey does not open**: Check that `data-modules` has `form`, and that **Who can submit** in the survey's **Share** window is not set to private.
- **There are 0 recipients**: On the **Consent** tab of the customer detail, check whether anyone turned the check on. Sending as advertising leaves out people who did not agree.
- **Sending is refused**: You may not have connected to your account yet, or sending may be off. Finish connecting, then turn on quiry send under **Settings** > **Integrations**.

Next is [Create terms and consent and add them to your site](/docs/term-consent).

# Add a waitlist form to your Next.js app

To collect a waitlist or applications in your Next.js app, you need one line of the quiry form module and one button. Let an AI attach it first without an account, and connect it to your account once you like it. Submitted responses collect in a table under the **Responses** tab on form.quiry.me.

## Add it without signing up

Paste the prompt below into Next.js. The AI gets a temporary workspace and adds the form module to your app.

```
Use claimable to get a temporary workspace and add a quiry waitlist form (form module) to this app.
1. POST {"origin": "<app address>", "modules": ["form"], "ref": "docs-nextjs-form"} to https://quiry.me/api/v1/claimable.
2. Add the install_code from the response once, in the root layout `app/layout.tsx`, just before `</body>`. Do not add it again on route changes.
3. Follow tell_user and claim_url_handling in the response as written. Tell me claim_url in chat only and do not write it into files or commits.
4. Tell me which file you changed.
```

The install code looks like this. The `data-workspace` and `data-widget` values are in the response.

```
<script src="https://quiry.me/core.js" data-workspace="<workspace>" data-modules="form" data-widget="<site>" data-ref="docs-nextjs-form" async></script>
```

A temporary workspace stays for 7 days and takes 1 site and up to 100 form responses. It sends no email or text until it is connected. Open the `localhost` address (for example `localhost:3000`) and a strip with a 6-digit **connect code** appears above the widget. Open the link the AI gave you and enter the code to **connect to your account**. The screens where you create a form and read responses open after you connect.

## If you already have an account

With an account you can skip the temporary workspace.

1. In the quiry console, open **Settings**, choose **Add site**, and put the app address in **Allowed domains**. The steps are in [Install the widget](/docs/install).
2. Open the **Install** tab and choose **Copy code**. For a form only, set `data-modules` to `form`.
3. Paste the copied code into the root layout `app/layout.tsx`, just before `</body>`.

## Attach the form to a button

You create the form on form.quiry.me. How to write the questions is in [Create a survey](/docs/forms). Copy the form id from the form's **Share** window. `7Kp2xQ` below is an example.

```
<button data-quiry-form="7Kp2xQ">Join the waitlist</button>
```

Tell your agent: `Put data-quiry-form="7Kp2xQ" on the join button. A server component is fine, it is only an attribute`. Opening it from script or embedding it in the page is in [Show a survey on your site](/docs/form-install).

## Check the responses

1. Open your app, click the button and submit the form once yourself.
2. Open the form on form.quiry.me and choose the **Responses** tab.
3. If your response shows as one row, you are done.

Each response opens one conversation in the inbox, so you can reply too. Filtering and downloading CSV are in [Responses and conversations](/docs/form-responses).

If the button does not open the form, check that `data-modules` in the install code includes `form`. The rest is in [Troubleshooting](/docs/troubleshooting).

Next is [Make, place and check a link](/docs/link-campaign).

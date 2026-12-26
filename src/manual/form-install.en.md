# Show a survey on your site

A survey works right away with its standalone address and QR code. To show it inside your site as a modal or a layer, add `form` to `data-modules` in the quiry install code.

## Install code and modules

The quiry install code is one core. With the core alone, customer identification and link visits are recorded, and the core loads only the modules named in `data-modules`, such as the inquiry widget or surveys.

| Feature | Code to add | Name to call |
|---|---|---|
| Customer identification, link records | The core (install code) | `Quiry.identify` |
| Inquiry widget | `data-modules="chat"` | `Quiry.open`, and more |
| Survey | `data-modules="form"` | `Quiry.form` |

If you don't have an install code yet, do [Install the widget](/docs/install) first.

## Add the survey module

1. Find the quiry install code on your site.
2. Add `form` to `data-modules`. If you also use the inquiry widget, it is `chat,form`.

```
<script src="https://quiry.me/core.js" data-workspace="my-team" data-modules="chat,form" data-widget="my-site" data-ref="docs-form-install" async></script>
```

If you prefer a separate script tag, you can add `https://quiry.me/m/form.js` directly. Sites that already include `m/form.js` keep working as they are.

Open your site once, then click **Check again** under **Install on site** at form.quiry.me. When a checked time appears next to the survey module, you're done.

## Open a survey

### Attach it to a button

You don't need code. Add `data-quiry-form` and the survey id to the element that opens the survey when clicked. The survey id is in the survey's **Share** window.

```
<button data-quiry-form="7Kp2xQ">Request a consultation</button>
```

### Open it from a script

```
Quiry.form.open("7Kp2xQ", {
  mode: "modal",
  values: { email: user.email, plan: "partner" },
  onSubmit: (r) => console.log(r.conversationId)
});
```

| Option | Value | Description |
|---|---|---|
| `mode` | `modal`, `layer`, `page`, `embed` | A centered modal (full screen on phones), a layer that covers the site, a move to the standalone address, or an embed placed inside the page. The default is `modal` |
| `target` | Selector or element | The spot where an `embed` survey is drawn |
| `values` | Keys and values | Prefill by question key. Hidden questions are submitted with these values as they are |
| `onSubmit` | Function | Called when the submit finishes. It receives the response id and conversation id |

To close it, call `Quiry.form.close()`.

### Embed it in a page

To put a survey in a spot you choose on the page, open it with `embed`. It is drawn on the Business+ and Partner plans only. The form app pack does not unlock it.

```
<div id="survey"></div>
Quiry.form.open("7Kp2xQ", { mode: "embed", target: "#survey", values: { email: user.email } });
```

The survey grows in height with its content. You can also place just `<div data-quiry-form="7Kp2xQ" data-mode="embed">` with no code. A modal button and an embed can share a page. On Free, or on a workspace with only app packs, nothing is drawn and only a console message appears.

## Where customers get your reply

When a customer who asked through a survey clicks the button in a reply email, the conversation opens in the widget window on the start page if that page exists and the install code is confirmed on that site. Otherwise it opens in quiry's customer conversation screen. Confirming the install code brings customers back to your site.

## Ask an AI

If you build your site with a tool like Cursor, Claude Code, or Lovable, give it the address of this chapter.

```
Read quiry.me/docs/form-install and add `form` to `data-modules` in the quiry install code.
When the "Request a consultation" button is clicked, open survey 7Kp2xQ as a modal, and prefill the email if the member is signed in.
```

## When it doesn't work

- **The survey doesn't open**: Check the browser developer tools console for a quiry message. Calling `Quiry.form` without `form` in `data-modules` tells you to add the module. Adding only the module file without the core tells you the install code is needed first.
- **The survey is locked**: Free includes 1 survey. Visitors who open a locked survey see that it isn't accepting responses now.
- **It says the survey isn't accepting responses now**: In the survey's **Share** window, check whether **Who can submit** is set to **Not public**. Archived surveys don't accept responses either.

> You can also create surveys and read responses over MCP. The available tools are in [API tokens and MCP](/docs/tokens).

Next: [Responses and conversations](/docs/form-responses).

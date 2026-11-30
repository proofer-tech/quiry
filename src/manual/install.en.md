# Install the widget

Add a site, copy the install code, and paste it into your website. It works on any site that lets you add code.

## Add a site

1. Open **Settings** and select **Add site** under **Sites** on the left.
2. Enter a **Name**. It appears in the widget and in notification emails.
3. Enter a **Key**. Use lowercase letters, numbers, and hyphens, 2 to 40 characters. It goes into the install code and console URLs.
4. In **Allowed domains**, enter the address of the site that will carry the widget.

If you do not see Add site, you do not have permission to manage sites. Ask an admin for a permission group.

## Paste the install code

1. Select the site you added and open the **Install** tab.
2. Under **Install code**, select **Copy code**.
3. Paste it where it will load on every page of your website, just before `</body>`.

Reload your site and the contact button (the launcher) appears at the bottom right. Send a test message and check that it arrives in the console **Inbox**.

## Allowed domains

The widget only loads on addresses listed under **Allowed domains**. Enter one per line, starting with `https://`.

```
https://example.com
https://*.example.com
```

A `*` allows every subdomain at once. Add new addresses here when your site moves or grows.

## Contact page

To take conversations where a widget cannot go (messengers, business cards, print), turn on the **Contact page**.

1. Under **Contact page** in the **Install** tab, choose an **Address**. Use lowercase letters, numbers, and hyphens, 3 to 40 characters.
2. After you save, the contact screen opens at `quiry.me/c/address`. Save the **QR code** to put it on printed material.
3. With **Show in the quiry app inbox** on, customers can find your service in the quiry app and contact you from there.

## Connect logged-in users

If your site has accounts, you can link a logged-in user to their quiry customer record. Customers do not have to type their email again, and they show as **Registered user** in the customer detail. A developer needs to set this up once.

1. Under **Connect logged-in users** in the **Install** tab, copy the **Signing secret** into an environment variable on your site's server.
2. On the server, sign the user id.
3. In the browser, call `Quiry.identify` with that signature.

```
import { createHmac } from "node:crypto";
const hash = createHmac("sha256", process.env.QUIRY_IDENTITY_SECRET).update(String(user.id)).digest("hex");
// Browser: Quiry.identify({ id: user.id, email: user.email, name: user.name, hash })
```

> Never put the signing secret in browser code. If it leaks, select **Regenerate secret** and update the value on your server. Regenerating makes existing signatures invalid immediately.

Next: [Move from Channel Talk](/docs/from-channeltalk).

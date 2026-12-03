# When something goes wrong

Common problems and where to look first.

## The widget does not show on my site

1. Check that the site's current address is under **Allowed domains** in the **Install** tab. `https://www.example.com` and `https://example.com` are different addresses.
2. Check that the install code is really on that page. If you added it to some pages only, it will not load on the others.
3. Select the **Widget page URL** in the **Install** tab. If the widget opens there, quiry is fine and the installation on your site needs a look.
4. The widget may be hidden behind another button. Try increasing the offset in [Design](/docs/design).

## I cannot log in

- **The login link has expired**: links work for 15 minutes only. Get a new one.
- **The link does not log me in**: open the link in the browser where you asked for it. If your mail app opened another browser, copy the address into the original one.
- **No workspace to enter**: you logged in with a different address from the invited one. Log in again with the address that received the invite.
- **The invite has expired**: invites expire after 14 days. Ask the member who invited you to send it again.

## New conversation alerts do not arrive

1. In **Settings > My notifications**, check that **Receive** is on and that the site is included under **Sites to get alerts for**.
2. Select **Send test notification**. For each method you see the result, and the reason if it was not sent.
3. Browser notifications need quiry.me allowed in both the browser and the operating system. Check Do Not Disturb too.
4. On a phone, notifications come only after you turn them on in the quiry app added to your home screen. iPhone needs iOS 16.4 or later.
5. You are not notified about a conversation while you have it open.

## A customer says the reply email never came

- Check the customer details in the [Inbox](/docs/inbox) to see whether they left an email. Without one there is nowhere to send it.
- Look for "Sent Email notification to customer" in the conversation. If it is missing, the customer already read the reply in the widget, or the delay under [Notification intervals](/docs/notifications) has not passed yet.
  - Once the customer reads your last reply, " · Read" is added to the end of the notification line (or "Read by customer" if none went out), and no email notification goes out for a reply they have read.
- If it was sent but not received, ask them to check their spam folder.
- Check that **Customer email notification** is not turned off under **Outgoing notifications**.

## A webhook does not go out

Look at the result and response under **Recent deliveries** on the webhook's edit screen. **Send test** sends another one right away. If error responses continue, check that the webhook URL has not been removed on the receiving service.

## I see "You don't have permission"

Permission groups decide what you can do. Ask an admin to add you to a group with the permission you need. Admins change this in [Members and permission groups](/docs/members).

## A survey won't open

If a survey doesn't open on your site, look for a quiry message in the browser developer tools console.

- Check that the survey module line is under the install code. Without it, calling `Quiry.form` doesn't open anything.
- In the survey's **Share** window, check that the **survey module** is confirmed. If not, open your site once and click **Check again**.
- A locked survey shows visitors that it isn't accepting responses now. Free includes 1 survey.

The full steps are in [Show a survey on your site](/docs/form-install).

## If your problem is not here

Tell us through the contact button at the bottom right of [quiry.me](https://quiry.me). quiry takes its own conversations through quiry.

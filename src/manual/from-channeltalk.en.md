# Moving from Channel Talk

If you've been using Channel Talk, all you change is the install code. Proofer imports your past chats and customer contacts for you.

Have questions about moving? Ask on the [Channel Talk migration page](/en/channeltalk).

## Steps

1. Add a site as in [Install the widget](/en/docs/install). Put every domain that ran Channel Talk in **Allowed domains**.
2. Download your Channel Talk chat history and send it to Proofer. See **Sending past chats** below.
3. Remove the Channel Talk code from your site and add the quiry install code. Change the calls on your contact buttons using the table below.
4. Send a test inquiry and check that it lands in **Inbox**. Imported chats are in the same list.
5. Make sure no new chats came into Channel Talk in the meantime, then turn Channel Talk off.

## Changing the code

Delete the Channel Talk boot code (the `<script>` with `ChannelIO('boot', …)`) and put the quiry install code in its place. Change calls like contact buttons as follows.

| Channel Talk | quiry |
|---|---|
| `ChannelIO('boot', { pluginKey })` | `data-workspace`, `data-widget` in the install code |
| `ChannelIO('showMessenger')` | `Quiry.open()` |
| `ChannelIO('openChat')` | `Quiry.open({ spot: "button name" })` |
| `ChannelIO('hideMessenger')` | `Quiry.close()` |
| `ChannelIO('boot', { memberId, memberHash })` | `Quiry.identify({ id, email, name, hash })` |
| `ChannelIO('onBadgeChanged', cb)` | `Quiry.onUnread(cb)` |
| `ChannelIO('onBoot', cb)` | `Quiry.onReady(cb)`, failures with `Quiry.onError(cb)` |
| `hideChannelButtonOnBoot: true` | `data-launcher="false"` in the install code |

Put the button name in `spot` and the chat records which button it came from. The member signature works like Channel Talk's `memberHash` (HMAC-SHA256) but uses a different secret. Make it again with the quiry signing secret, as in **Connect logged-in users** in [Install the widget](/en/docs/install).

## Sending past chats

Download your chat history from the Channel Talk admin and send it to us. Proofer imports it.

- **Paid plans**: In **Inbox**, select all chats and choose **Action** > **Data download**. Get it as JSON with chat history included. Send the file password you set separately from the file.
- **Free plan**: Data download isn't available, and chats older than 30 days can't be opened (as of November 2026). We can only move what's on screen: the list, each chat's last message, and customer contacts.

Imported chats and customers are marked **Migrated from Channel Talk** and arrive closed. No email or text goes to customers during the import. Importing the same file again creates no duplicates, so you can download once more right before turning Channel Talk off and bring in the chats from the gap.

> A chat without its body shows **Earlier messages not available**. The customer's contact and last message are kept, so you can still reply.

## What doesn't move

Tags, workflows, support bots, marketing messages, team chat, phone, and Kakao channels aren't in quiry, so they don't move. They stay in the file you downloaded.

## Before turning Channel Talk off

- In your privacy policy, change the processor from Channel Talk to quiry (Proofer Inc.). The wording is in [Policies and data](/en/docs/legal).
- Click every contact button and check that the quiry window opens.
- Turn off Channel Talk app notifications so nobody answers in two places.

Next is [Inbox](/en/docs/inbox).

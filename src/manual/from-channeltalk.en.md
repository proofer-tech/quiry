# Channel Talk alternative: moving from Channel Talk

If you are looking for a Channel Talk alternative or a free replacement, you can move to quiry. Swap the Channel Talk code for the quiry install code, and send your past inquiries and customer contacts to Proofer.

## Steps

1. Add a site as in [Install the widget](/en/docs/install). Put every domain that ran Channel Talk in **Allowed domains**.
2. Download your Channel Talk inquiry history and send it to Proofer.
3. Remove the Channel Talk code from your site and add the quiry install code. Change the calls on your inquiry buttons using the table below.
4. Send a test inquiry and check that it lands in **Inbox** in the console.
5. Make sure no new inquiries came into Channel Talk in the meantime, then turn Channel Talk off.

## Changing the code

Delete the `<script>` with `ChannelIO('boot', …)` and put the quiry install code in its place.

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

Make the member signature again with the quiry signing secret. See **Connect logged-in users** in [Install the widget](/en/docs/install).

## Sending past inquiries

Download your inquiry history from the Channel Talk admin and send it to Proofer.

- **Paid plans**: In **Inbox**, select all chats and choose **Action** > **Data download**. Get it as JSON with chat history included. Send the file password separately.
- **Free plan**: Data download isn't available. We move the list on screen, last messages, and customer contacts, and for inquiries older than 30 days only the last message. This is as of November 2026 on Channel Talk.

Imported inquiries and customers are marked **Migrated from Channel Talk**, and inquiries arrive closed. No email or text goes to customers during the import. Send the file once more right before you turn Channel Talk off, and we'll bring in the inquiries from the gap.

> An inquiry without its body shows **Earlier messages not available**. You can still reply.

Conversations from tools other than Channel Talk you can import yourself with the CSV template. See **Import past conversations** in [Inbox](/docs/inbox).

## What doesn't move

Tags, workflows, support bots, marketing messages, team chat, phone, and Kakao channels don't move. They stay in the file you downloaded.

## Before turning Channel Talk off

- In your privacy policy, change the processor from Channel Talk to Proofer Inc. The wording is in [Policies and data](/en/docs/legal).
- Click every inquiry button and check that the quiry window opens.
- Turn off Channel Talk app notifications.

Next is [Add a support chat to your Lovable app](/docs/lovable).

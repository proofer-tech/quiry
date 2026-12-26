# Notifications

Decide when and how customers and members are notified. Set the values for every site in **Settings > Workspace > Notifications**, and override them in a site's **Notifications** tab.

Each member picks their own notifications in [My notifications](/docs/my-notifications).

## Notification intervals

| Value | Meaning | Starts at |
|---|---|---|
| Customer notification delay after a reply | After a member replies, the customer is notified if they still have not read it when this time is up. Replies sent in between are bundled into one notification | 180 seconds |
| Minimum gap between customer notifications | After one notification to a customer, the wait before the next | 1800 seconds |
| Active viewing window | If the customer was looking at the widget within this time, the notification is postponed | 45 seconds |
| Member notification batching window | Messages a customer sends in a row are grouped for this long and members are notified once | 60 seconds |

A shorter delay tells customers sooner, but sends more email. If your team tends to answer in several short messages, leave the delay generous.

**How to notify customers** is **Email** for now. Text messages are coming soon.

## Outgoing notifications

This is the list of notifications quiry sends. Turn each row on or off under **Enabled**.

| Name | Sent when | Recipient |
|---|---|---|
| Member email notification | New conversation, customer message | Members |
| Member browser notification | New conversation, customer message | Members |
| Customer email notification | Member reply | Customer |

Survey changes come only by webhook. Member email notifications and member browser notifications do not include them.

In a site tab, each row is marked **Workspace** or **This site**. Notifications created on the workspace go out for conversations on every site, and those created on a site go out only for that site.

## Send to other services with webhooks

You can receive new conversations and customer messages in another service such as Slack. You can also receive survey changes.

1. Select **Add webhook** (on the workspace, **Add webhook to all sites**).
2. Under **Preset**, choose Slack, Discord, Google Chat, or Microsoft Teams. For a service not listed, choose **Custom**.
3. Paste the webhook URL that service gave you.
4. Save, then select **Send test** to confirm it actually arrives.

Free includes 1 webhook per workspace. To have more, you need Business+ or Partner. App packs do not raise this limit.

- Under **Send when**, choose what to receive. **New conversation** and **Customer message** are on from the start, and **Form changes** is off. Turn on **Form changes** to be notified when a survey is created, edited, has its status changed, is deleted, is locked, or is unlocked. The event names are `form.created`, `form.updated`, `form.status_changed`, `form.deleted`, `form.locked`, and `form.unlocked`. Presets send a message with the survey name and an open link.
- Turn off **Include the customer's name and contact info** to leave customer details out. Do this for channels many people can see.
- With **Custom** you set the method, headers, query parameters, and body, and use **Insert variable** to add things like the customer's name or message. For a conversation started by a survey, `{{started_via}}` is `form`, and `{{form.id}}` and `{{form.name}}` hold that survey's ID and name. In a survey change notification, `{{form.id}}` and `{{form.name}}` point to the survey that changed. Use the **HMAC-SHA256 signature** if the receiving side needs to verify the sender.
- **Recent deliveries** shows when each was sent, the result, and the response. If failures continue, check that the URL has not changed.

## Notification email

Set the **Sender name** and **Reply-to address** of notification emails to customers. If you leave **Sender name** empty, the responder display name is used. If you enter a **Reply-to address**, a customer who replies directly to a notification email reaches that address. If you leave it empty, replies from customers are not received.

Next: [Plans and credits](/docs/plan-credits).

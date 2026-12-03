# Members and permission groups

Decide who enters the console and what they can do. A member needs to be in a permission group to do anything.

## Invite a member

1. Open **Settings > Members**.
2. Under **Invite**, enter an email and choose **Permission groups**.
3. Select **Send invite**.

Invites expire after 14 days. The person becomes a member as soon as they log in with that address. Invites not yet accepted are listed under **Pending invites**, and **Cancel invite** withdraws one.

## Manage members

Each row in the member list offers these.

| Button | What it does |
|---|---|
| Change | Changes the member's permission groups |
| Suspend | Keeps the member out of the workspace even if they log in. **Reactivate** reverses it |
| Remove | Takes the member out of the workspace |

The **Owner** has every permission and cannot be suspended or removed.

## Create a permission group

1. In **Settings > Permission groups**, select **New group**.
2. Write a **Group name** and **Description**.
3. Choose **Sites it applies to**: **All sites** or **Selected sites only**.
4. Choose the permissions.
5. Use **Add members** to put members in the group.

There are 32 permissions in all, in three groups.

- **Site permissions**: apply only to the sites chosen under **Sites it applies to**. Viewing and replying to conversations, internal notes, assigning, changing status, viewing and editing customers, site settings and design, and notifications are here.
- **Survey permissions**: site permissions. There are four: View surveys (the survey list and questions), Manage surveys (create, edit questions and settings, archive), View responses (the response table and CSV download), and Delete surveys (delete a survey and its responses, which can't be undone).
- **Workspace permissions**: apply to the whole workspace. Inviting and removing members, managing permission groups, API tokens, workspace settings, and data export are here.

A member in several groups has the permissions of all of them.

## Common setups

| Group | Permissions |
|---|---|
| Support | View all conversations, Reply to customers, Write internal notes, Change conversation status, View customers, Manage my notifications |
| Outside partner | View assigned conversations, Reply to customers. Applies only to the sites they handle |
| Admin | Everything |

- With only **View assigned conversations**, a member sees just the conversations assigned to them.
- Without **View full contact info**, customer emails and mobile numbers are partly masked.
- Deleting customers, conversations, or the workspace cannot be undone, so give those only to people who need them.

> Deleting a group takes its permissions away from the group's members.

Next: [API tokens and MCP](/docs/tokens).

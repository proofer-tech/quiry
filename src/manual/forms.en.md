# Create a survey

Create a survey, fill in its questions, and open it for responses. You manage surveys in the **Surveys** list in **quiry Form**. To view and edit surveys you need the View surveys and Manage surveys permissions.

## Create a survey

1. In the **Surveys** list, click **New survey**.
2. Enter a **Survey name** at the top.
3. Fill in the questions on the **Questions** tab.
4. Click **Save**.

Free includes 1 survey. Archived surveys count, and the default survey does not. When you reach the limit, **Learn about Partner** appears.

## Questions and keys

Click **Add question** and choose a question type: Name, Email, Phone, Short text, Long text, Choose one, or Choose many.

Click a question to edit it in place. Drag the handle above it to reorder.

| Field | Used for |
|---|---|
| Question | The text visitors see |
| Example text | Faint text shown before typing |
| Help text | Text shown under the question |
| Required | The visitor cannot submit without it |
| Key | Passing values from your site, and the CSV column name |

A **Key** starts with a lowercase letter and may use lowercase letters, digits, and `_`. It can be up to 40 characters, and each key is used once per survey. Set one question as the **Reply contact** to send reply notifications to the customer. That question is required when reply notifications are on.

For questions with choices, add items with **Add option**.

## Hidden questions

Click **Make it a hidden question** to hide a question from visitors. When you open the survey, the `values` you pass are submitted as they are. Use it to keep the traffic source. To show it again, click **Show to visitors**.

## After submit

Set these under **After submit** on the **Settings** tab.

- **Done message**: the text shown when the submit finishes
- **Close popup**: close after 3 seconds, close after 5 seconds, or don't close

## Collect responses

Set these under **Collecting responses** on the **Settings** tab.

- **Verify contact**: the visitor enters the 6-digit code from their email before writing
- **One response per person**: each verified contact can submit once
- **Save drafts**: if the visitor leaves midway, reopening with the same contact continues where they stopped

**One response per person** and **Save drafts** need **Verify contact** turned on.

## Notifications

Choose **Same as site** or **This survey only**. With **This survey only**, you turn each row on or off. Turning on customer notifications makes the reply contact question required.

## Open it

Click **Share** at the top right of the survey and choose **Who can submit**.

| Choice | Who can submit |
|---|---|
| Anyone with the link | Anyone who gets the link |
| People who verified their contact | People who enter the 6-digit code from their email |
| Workspace members only | Members signed in to quiry |
| Not public | No one. It opens only as a preview |

Share the standalone address with **Copy link** and **QR code**. To show the survey inside your site, see [Show a survey on your site](/docs/form-install). An open survey shows **Open** in the list.

## Archive

Click **Archive** under **Manage survey** on the **Settings** tab to stop receiving responses and remove the survey from the list. Received responses and conversations stay. Click **Take out** in the **Archive** to bring it back. On Free, archived surveys count toward the limit of 1.

**Delete survey** deletes the survey and all its responses. It can't be undone. Conversations started from responses stay in your inbox.

> Delete appears only if you have the Delete surveys permission.

Next: [Show a survey on your site](/docs/form-install).

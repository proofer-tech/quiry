# Create a survey

You create surveys at form.quiry.me. Surveys belong to a site, and when someone submits one, it lands in that site's inbox. You sign in with the same account as the quiry console.

## Survey list

When you open form.quiry.me, you see the surveys of the site picked at the top. To switch to another site's surveys, click the site name.

- The **Default survey** comes with every site from the start. It collects a name and contact in the widget, so it stays pinned to the top of the list. You can try editing it, but changes aren't saved, and it doesn't count toward your survey limit.
- Click **New survey** to create an empty survey. Free includes 1 survey. Archived surveys count too.
- A survey marked **Locked** is over the Free limit of 1 survey. You can still view the responses it received, and it opens again with Business+, Partner, or the form app pack.

### Import a survey you already use

Bring a survey you used elsewhere with the question template.

- If the site has no survey you made, click **Import a form** below the list.
- If it has surveys, choose **Import a form** from **More** next to **New survey**.

How to fill in the template and undo within 24 hours is under **Import a survey** in [Responses and the inbox](/docs/form-responses).

## Build questions

1. Open a survey and you see the **Questions** tab, exactly as visitors will see it.
2. Click the question you want to change and it expands in place. Set the question text, type, example text, help text, and key.
3. Drag the handle above a question to reorder. Add a new question with **Add question** at the bottom.
4. When you're done, click **Save** at the top.

| Type | What the visitor does |
|---|---|
| Name | Enters their name |
| Email, Phone | Enters a contact. It can serve as the reply contact |
| Short text, Long text | Writes in one line, or in several lines |
| Choose one, Choose many | Picks from the options |

### Key

A key is the name used when your site passes values and as the CSV column name. For example, a question with the key `email` can be prefilled with `values: { email: … }`.

### Hidden questions

Turn on hide in the row below an expanded question and visitors no longer see it. The value your site passes is submitted as it is. Use it for values the visitor doesn't need to type, such as the traffic source or the plan they were looking at. How to pass values is in [Show a survey on your site](/docs/form-install).

### Reply contact

Turn it on for the email or phone question that reply notifications go to. In a survey with customer notifications on, this question becomes required.

## Header

When a visitor opens a survey, an icon and a name appear at the top. When the survey is opened at its own link, the browser tab title is `Survey title - Name`. Choose this name and icon under **Header** at the top of the **Settings** tab.

| Choice | Top of the survey | Tab title |
|---|---|---|
| Workspace | Workspace name and logo | `Survey title - Workspace name` |
| Site | Site name and favicon | `Survey title - Site name` |
| This form only | A name and icon you enter | `Survey title - Name you entered` |

New surveys start with **Site**. If there is no logo or favicon, the first letter of the name shows in place of the icon. You change the site name and favicon in the quiry console, and the link under Header takes you straight to that site's basics.

Choose **This form only** and two fields open below.

- **Display name**: up to 40 characters. If you leave it empty, the survey doesn't save and you see "Enter a name to show this form's own header."
- **Icon**: upload a file with **Change**. Square PNG, JPG, or SVG files up to 1MB are accepted. Click **Remove** and the first letter of the name shows in place of the icon.

Then click **Save** at the top.

Header is set separately from the site's [Responder display](/docs/basic). Responder display decides how the person who replied appears in the widget, and Header only decides the top of the survey. Changing one leaves the other as it is.

## Settings

- **After submit**: Set the done message, and how many seconds before a modal closes.
- **Collecting responses**: Turn on **Verify contact** and the visitor enters the 6-digit code from their email before writing. With verification on, you can also use **One response per person** and **Save drafts**.
- **Notifications**: When a survey is submitted, one new conversation appears in your inbox, and the alert goes out once, as a new conversation alert. Usually keep **Same as site**, and choose **This survey only** when you want this survey to differ.

## Share

Click **Share** at the top of the survey.

- **Who can edit**: Every workspace member can edit the survey. Manage members in the quiry console.
- **Who can submit**: Choose from Anyone with the link, People who verified their contact, Workspace members only, and Not public. If it's Not public, no one can submit.
- Share the standalone address with **Copy link** and **QR code**. Save the QR as PNG or SVG.
- To show the survey inside your site, see [Show a survey on your site](/docs/form-install).

## Archive and delete

Both are under **Manage survey** at the bottom of the **Settings** tab.

- **Archive**: Stops receiving responses and hides the survey from the list. Received responses and conversations stay, and you can take it out again from the list's **Archive**. On Free, archived surveys count toward the limit of 1.
- **Delete survey**: Deletes the survey and all its responses. It can't be undone. Conversations started from responses stay in your inbox.

This is what a survey that isn't taking responses looks like when opened. If sharing is Not public, or the survey is archived or deleted, every visitor sees the same screen saying the survey isn't taking responses right now. It doesn't say why, and a deleted survey doesn't show its name.

> Creating and editing surveys needs the **Manage surveys** permission, and deleting needs **Delete surveys**. You set permissions in [Members and permission groups](/docs/members).

Next: [Show a survey on your site](/docs/form-install).

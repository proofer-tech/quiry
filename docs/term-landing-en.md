# term.quiry.me/en copy

Source: the TermLanding board in `design/snapshot/boards` (PR #195) and the canvas memo n-term-landing. The section order matches the ko landing. Use the copy as written.

Purpose: a visitor who searches for terms pages or consent records for a vibe-coded site understands in one screen that quiry keeps who agreed to which version, and starts free.
Reader: someone who built a site with a coding AI and collects names and emails on it.

A `/` in a heading or sentence marks the line break on the board (`<br>`). A `|` inside a screen string stands for the middle dot separator on the ko board; keep the board's separator in the markup.

## Meta

- title: Terms Pages and Consent Records for Vibe-Coded Sites - quiry term
- og:title: same as title
- description: Add terms of service and privacy consent to your site. Each customer's record shows who agreed to which version and when, and changes can be emailed to them.

## Header

- Logo aria-label: quiry Terms and consent
- Nav aria-label: Main menu
- Nav: Consent records / Add with AI / Pricing / FAQ
- Buttons: Log in / Start free

## Hero

Bubbles:

- Seoyeon Kim | 1:52 PM: I agreed to the terms of service and signed up
- Jiwon Lee | 2:14 PM: So that consent was given under the Dec 14 terms.

H1: Your terms are online. / Is there a record of consent?

The second line is the highlighted one.

Lead: Add a terms page and consent checkboxes to your site. / Each customer's record shows who agreed to which version, and when.

Buttons: Start free / See sample terms

## Demo

Figure aria-label: A consent checked on a sign-up screen, saved to the quiry customer record with the version of the terms

Sign-up card:

- Title: Sign up
- Site: hanbit.kr
- Name: Seoyeon Kim
- Email: seoyeon@hanbit.kr
- Checkboxes, each with "View full text":
  - Terms of service
  - Personal data collection and use
  - Marketing and advertising information (email)
- Button: Sign up

Customer card:

- Header: Seoyeon Kim / seoyeon@hanbit.kr / Consent
- Table head: Item / Status / Version consented

| Item | Status | Version consented |
|---|---|---|
| Terms of service | Consented | 20261214-1 |
| Personal data collection and use | Consented | 20261120-1 |
| Marketing and advertising information (email) | Consented | 20261210-1 |

- Section: History
  - Consent | Terms of service / Dec 20, 2026, 1:52 PM | Text 20261214-1 | Widget | hanbit.kr/signup
  - Consent | Marketing and advertising information (email) / Dec 20, 2026, 1:52 PM | Text 20261210-1 | Widget | hanbit.kr/signup
- Button: Replay

## Three scenes

Section title: From writing terms / to collecting consent

### 1

- Label: Write the terms
- Heading: Edit a template draft / and publish your terms
- Body: Personal data and advertising consent start from template drafts. Write your terms of service yourself, or have the AI you already use draft them. Publishing gives you a public address.

Picture:

- Table title: Terms and consent / hanbit.kr / button: Add from template
- Columns: Item / Current version / Customers who agreed

| Item | Current version | Customers who agreed |
|---|---|---|
| Night-time advertising | Draft | - |
| Terms of service | 20261214-1 | 1,640 |
| Personal data collection and use | 20261120-1 | 1,902 |
| Marketing and advertising information (email) | 20261210-1 | 1,284 |

### 2

- Label: Collect consent
- Heading: Read and agree / without leaving the page
- Body: "View full text" opens the terms in a modal. Checking the box records consent, and unchecking it records a withdrawal. The version, the time, and where it was received are saved with it.

Picture:

- Modal header: Terms of service / 20261214-1 | Effective Dec 14, 2026
- Article 1 (Purpose): These terms set out the conditions for using the recruiting service that Hanbit provides.
- Article 2 (Applications and confirmation): An application is received when the form is submitted and is confirmed when the company sends a confirmation email.
- Article 3 (Cancellation and refunds): Cancel at least 7 days before the start date for a full refund.
- Foot left: See past versions | Open the public page
- Foot right: Published with quiry Terms and consent

### 3

- Label: Change the terms
- Heading: When terms change, / tell the people who agreed
- Body: Choose to notify when you publish a new version, and the email goes out 7 days before it takes effect. Changes that are unfavorable to customers go out 30 days before. The changed clauses are added to the email automatically.

Picture:

- Email subject: [Hanbit] Terms of service is changing
- Sender and time: Hanbit | Jan 8, 2027, 10:00 AM
- First line: Hanbit Terms of service changes on Jan 15, 2027.
- Block title: Changed sections | Article 3 (Cancellation and refunds)
- Before: Cancel at least 7 days before the start date for a full refund.
- Now: Cancel at least 3 days before the start date for a full refund.
- Links: Read the full new terms / Compare with the previous terms

## Big-type band

Section aria-label: Back when your terms lived in the code

Kicker: Back when your terms lived in the code

| Big line | Note |
|---|---|
| Terms stuck in code | To fix one sentence, you redeployed the site. |
| Old text written over | You couldn't find the terms a customer saw at sign-up. |
| Only a checked box | Asked who agreed and when, you had no record to show. |
| Change notices by hand | You found each changed clause and copied it into an email. |

Closing line: Now every version is kept

## Add with a coding AI

- Label: Add with a coding AI
- Heading: Add terms and consent / to your vibe-coded site
- Body: If you built your site with Cursor, Claude Code, or Lovable, send the sentence below to your coding AI. It puts consent checkboxes on the sign-up screen and a link to your terms at the bottom of the site.
- Tabs (aria-label: How to add it): Ask the AI / Add with code
- Copy button: Copy, then Copied

Prompt:

```text
Read quiry.me/docs/term-consent and add the quiry Terms and consent module. Put privacy and marketing_email consent checkboxes under the sign-up form, and a privacy terms link in the footer. If a member is logged in, tell quiry who they are.
```

`quiry.me/docs/term-consent` is styled like the ko board (underlined), and `privacy` and `marketing_email` are highlighted.

Code:

```html
<!-- Add term to data-modules in your install code -->
<script src="https://quiry.me/core.js"
  data-workspace="my-team" data-modules="term"
  data-widget="my-site" async></script>

<!-- Sign-up form: consent checkboxes -->
<div data-quiry-consent=
  "privacy,marketing_email"></div>

<!-- Footer: open the terms -->
<a href="#" data-quiry-term="privacy">
  Personal data collection and use</a>
```

Picture:

- aria-label: Consent checkboxes on a sign-up screen and terms links at the bottom of the site
- Card: Sign up / Email: seoyeon@hanbit.kr / Password: 8 masked characters, as on the board
- Checkboxes, each with "View full text": Personal data collection and use (checked) / Marketing and advertising information (email) (unchecked)
- Button: Sign up
- Site footer: Hanbit / Terms of service / Personal data collection and use

## Pricing

Heading: Start your terms and consent records / for free

Note: Teams using the quiry inquiry widget or quiry form / keep their current workspace and plan.

"quiry inquiry widget" links to https://quiry.me and "quiry form" to https://form.quiry.me.

### Free

- Price: KRW 0
- For: Teams adding terms and consent for the first time
- 100,000 credits a month (small: Consent records only: 100,000)
- Write terms, manage versions, public address
- 4 default templates (small: Personal data collection and use, marketing email, marketing text, night-time advertising)
- Consent checkboxes, plus terms as a modal, full layer, or embed
- Consent history for each customer, with CSV download
- quiry mark under your terms
- Button: Start with Free

### Business

The name is the "term" wordmark followed by "Business".

- Price: KRW 9,900 (small: /month, excl. VAT)
- For: Teams collecting consent and managing the records
- Everything in Free
- 250,000 credits a month, top up if you run short (small: Consent records only: 250,000)
- 100,000 customer contacts
- Turn off the quiry mark under your terms
- Automatic result notices and 2-year reconfirmation (small: Sent only with quiry send turned on too)
- Button: Start Business
- Link below: Using other apps too? Business+

### Partner

- Price: Billed separately
- For: Companies that need a contract and dedicated support
- Everything in Business+
- Credits and workspaces as contracted
- Customer contact limit by agreement
- Order-form contract, billing and settlement terms by agreement
- Button: Contact us

### Credits

Heading: Credits

Body: Each consent record uses 1 credit. API and MCP calls use no credits. Consent and withdrawals are still saved when credits run out. Topping up or the 1st of next month lets you see the saved records, in the order they arrived.

## FAQ

Heading: Before you start. / Frequently asked questions

The first item is open.

1. Q: How do I create terms for a vibe-coded site?
   A: In quiry Terms and consent, edit a template draft or write your own, then publish it. Next, send the install sentence to your coding AI, and it adds consent checkboxes to the sign-up screen and a terms link at the bottom of the site. It works the same way for sites built with Cursor, Claude Code, Lovable, or v0.

2. Q: Does a small vibe-coded site need terms too?
   A: If you take names and emails through sign-up or inquiries, you need to say how you use that personal data. To send advertising email or text, you also need separate consent. The wording for both is in the default templates.

3. Q: Is there a template for terms of service?
   A: The default templates are personal data collection and use, marketing email, marketing text, and night-time advertising. Write terms of service with "Create your own". If you connect quiry to the AI you already use, you can save its draft right away. Adapt templates and drafts to your business before you publish.

4. Q: If I change my terms, what happens to customers who already agreed?
   A: Their records keep the version they saw when they agreed. Past versions stay available at the same address. In the customer list you can also pick only the people who agreed to an old version and ask them again.

5. Q: Can I move consent I collected before?
   A: Yes. Upload a file with customer contacts and the date each one agreed, and they move over with that date. For consent taken by phone or on paper, add it on the customer screen and leave an evidence note.

6. Q: Can I record consent collected on our own server?
   A: Yes. Send up to 100 at a time through the API. Pass the member ID, the item, and the time of consent, and it is added to that customer's history.

## Closing band

Heading: From your next sign-up, / keep a record of consent

Body: Publish your terms and add consent checkboxes to your sign-up screen. / When a customer agrees, it goes straight into their record.

Buttons: Start free / Contact us

## Text changed by motion

The demo types and swaps these. Use the same strings in the script and in the reduced-motion end state.

| Where | Start | End |
|---|---|---|
| Name field | empty | Seoyeon Kim (typed) |
| Email field | empty | seoyeon@hanbit.kr (typed) |
| Demo button | Sign up | Signed up |
| Copy buttons | Copy | Copied, then back to Copy after 1.6s |

## Terms

- quiry Terms and consent: the app name on screen, as in the English console and manual. "quiry term" appears only in the title.
- Consent item names follow `src/manual/term-consent.en.md`.
- quiry form and quiry send: the names used on the other English landings.

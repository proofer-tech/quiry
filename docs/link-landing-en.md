# link.quiry.me/en copy

Source: the LinkLanding board on the design canvas (version 1796485854-fa5b), which includes the keyword edits from ticket ef2adef0. The section order matches the ko landing. Ticket 1a1521be uses this copy as written.

Purpose: a visitor who searches "URL shortener" or "shorten URL" understands in one screen that quiry link is free and shows which link brought each customer.
Reader: someone who shares links in ads, print, or QR codes and wants to know who came from where.

## Meta

- title: Free URL Shortener with QR Codes | quiry link
- description: Shorten URLs and make QR codes for free. When a visitor from your link sends an inquiry, quiry shows which link brought them.

## Header

- Logo text: Links to customers
- Nav: Make with AI / Pricing / FAQ
- Buttons: Log in / Start free

## Hero

Chat sample (the sticker next to the headline):

- Seoyeon Kim, 1:40 PM: I scanned the QR on your card
- Jiwon Lee, 2:14 PM: You're the one I met at the expo, right? I'll send the quote now.

H1: Do you know if the people who clicked your link became customers?

Description: Shorten a URL, make a QR code, and keep where each visitor came from. When that visitor sends an inquiry, the link is attached to their customer record.

Buttons: Start free / Try the sample link

## Three steps

Section title: After the click

1. Label: The moment of the click
   Heading: See who came from where, right away
   Body: Every click records the time, source, device, region, and UTM values. Ad click IDs and whether the visitor scanned a QR code are saved too. IP addresses are not stored.
2. Label: When they send an inquiry
   Heading: The first link they clicked follows the inquiry
   Body: When a visitor from a link submits a survey or starts a chat, that click shows up in the customer's activity. Even if they come back and write to you within 30 days, it still connects to the first link they clicked.
3. Label: Compare links
   Heading: Compare by customers, not clicks
   Body: Next to each link's click count, you see how many people became customers. Select the number to open those customers' records.

## Comparison

Title: When you used another URL shortener

- Heading: Stats that stopped at clicks
  Body: You knew how many clicks you got. You didn't know who wrote to you.
- Heading: UTM tags typed by hand
  Body: You typed utm_source after the address yourself, and sometimes mistyped it.
- Heading: A QR code made somewhere else
  Body: With a QR generator image, changing the address meant reprinting.
- Heading: Asking visitors how they found you
  Body: In the middle of a conversation, you had to ask the customer where they saw you.

Closing line: Keep the link in your customer record too

## Make with AI

Label: Make with a coding AI
Heading: Leave links and QR codes to your AI
Body: Send the sentence below to Claude or Cursor connected to quiry, and it makes the short link and the QR code. If your site already has the quiry install code, there is nothing more to do to connect visitors who arrive by link.

Tabs: Ask the AI / Code for your site (button: Copy)

Prompt sample:

> Make a short link for quiry link to proofer.tech/pricing. Set the source to card, the medium to qr, and the campaign to 2026-kfair. Give me the QR code for my business card as an SVG with a logo in the center.

Code sample (code as on the board, comments translated):

```html
<!-- The quiry install code you already use is enough -->
<script src="https://quiry.me/w.js" data-workspace="my-team" data-widget="my-site" async></script>
```

```text
// Clicking link.quiry.me/Ev2rH5 takes the visitor to
// proofer.tech/pricing?utm_source=card&qlk=c_8f2a
// The install code remembers qlk for 30 days and removes it from the address bar
```

Result card sample: Jiwon Lee, Proofer, Customer Success / proofer.tech / Business card QR / 214 clicks / link.quiry.me/Ev2rH5 / SVG, PNG

## Pricing

Title: Make your first link for free
Note: If your site already uses the quiry inquiry widget, you keep your current workspace and plan.

Free, 0 KRW
For teams measuring link traffic for the first time

- Short URLs and QR codes (SVG, PNG)
- UTM input helper and click log
- Keep the incoming link in customer activity
- A quiry screen shows briefly before the redirect
- You go to the original address after 3 seconds

Button: Start with Free

Partner, priced after a talk
For teams that use many links in ads and print

- Everything in Free
- Turn off the quiry screen per link and go straight to the destination
- Your own logo in the center of the QR code

Button: Contact us about Partner

## FAQ

Title: Before you start. Frequently asked questions

1. Q: How is it different from a URL shortener like Bitly?
   A: Click counts, regions, and devices look much the same. The difference is that when a visitor sends an inquiry or a survey, quiry link adds the link they came from to the customer record. A feature to use your own domain as the short address is not available yet.

2. Q: Is the URL shortener free?
   A: Yes. On the Free plan you shorten URLs, make QR codes, and see the click log. On Free, a quiry screen shows for 3 seconds before the redirect.

3. Q: What is the quiry screen on Free?
   A: When someone clicks your link, the quiry link screen shows for 3 seconds, then they go to the original address. It also shows the domain they are headed to, so visitors can proceed with confidence. Partner can turn this screen off for each link and send visitors straight through.

4. Q: Can I send visitors to a site that doesn't have the quiry install code?
   A: Yes. Clicks and UTM values are recorded wherever the link goes. Attaching the link to a customer record works only when the destination is a site with the quiry install code, a quiry form, or a quiry chat page.

5. Q: How are UTM values added?
   A: The source, medium, and campaign you pick when you make the link are added after the destination address. For common values you just choose them, and they are lowercased so your GA4 report doesn't split into two rows. If the original address already has UTM values, they are left as they are.

6. Q: How do you handle visitor privacy?
   A: IP addresses are not stored. Visitors are counted with a value that changes every day. A visitor is connected to a customer only when they leave contact details themselves in an inquiry or a survey.

7. Q: Can I change the destination after printing?
   A: Yes. You can change the destination whenever you want. The short URL and the QR code stay the same, so the business cards and posters you already printed keep working.

## Closing

Heading: Take your next campaign link all the way to the customer
Body: Make a link and download the QR code. When an inquiry arrives, you see in the customer record which link it came from.
Buttons: Start free / Contact us

## quiry family

Title: quiry family
Heading: One account for all of it
Body: Workspaces, sites, and customers are shared. There is nothing to sign up for separately and nothing to move over.

- quiry.me: Add an inquiry widget to your site. Replies reach customers by email and text even after they close the window. (Button: Explore)
- form.quiry.me: Show a survey over the page your visitor is on. Each answer opens a conversation in your inbox. (Button: Explore)
- link.quiry.me: Connect visitors from short links and QR codes to the customer record. (Label: You are here)

## Terms

- short URL: the address like link.quiry.me/Ev2rH5. "Link" is the thing the user manages.
- "URL shortener" and "shorten URL" appear in the comparison title, the Hero description, and the FAQ.
- QR code: always "QR code".
- customer record and customer activity match the ko "고객 기록" and "고객 활동".

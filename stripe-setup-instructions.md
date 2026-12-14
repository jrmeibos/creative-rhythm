# Stripe setup — instructions for Claude in the browser

Paste this whole file into a Claude session that has browser access, with me
(Julia) signed in to the Stripe Dashboard.

---

## Who you are and what this is

You're setting up **three monthly membership products** in Stripe for The
Creative's Garden, a small course platform. The app code is already written and
expects what you create here. Work carefully and slowly — I'd rather you stop
and ask than guess.

## Hard rules — read these before you touch anything

1. **Work in TEST MODE only.** There's a test/live toggle in the Stripe
   Dashboard. Confirm you're in test mode in a screenshot before creating
   anything. **Never switch to live mode.** I'll do that myself.
2. **Never touch any existing product, price, or subscription.** You are only
   adding new things. If you see an existing product that looks like a conflict,
   stop and tell me.
3. **Never use any "update existing subscriptions", "migrate prices", or bulk
   price-change tool.** My members are promised a founding rate they keep
   forever, and those tools are the one thing that breaks it.
4. **Don't copy, read aloud, or paste any secret.** That means the secret API
   key (`sk_...`) and the webhook signing secret (`whsec_...`). Tell me where
   they are and I'll copy them myself. Price IDs (`price_...`) and publishable
   keys (`pk_...`) are *not* secret — those you can report back.
5. **Don't enter bank details, tax IDs, or business verification info**, and
   don't complete account activation.
6. **Don't enable anything that charges real money.** If a step would start
   live billing, stop and ask.
7. If a screen asks you to accept terms or agreements, **stop and ask me.**

---

## Task 1 — Confirm test mode

Open the Stripe Dashboard and confirm the test/live toggle is set to **test**.
Screenshot it. If you can't tell, stop and ask.

## Task 2 — Create three products

Go to **Product catalogue → Add product**. Create these three, one at a time.
Each gets a **recurring, monthly, USD** price.

| Product name | Price | Billing |
|---|---|---|
| Grow Solo | 39.00 USD | Recurring, monthly |
| Grow in Community | 89.00 USD | Recurring, monthly |
| Grow With Me | 299.00 USD | Recurring, monthly |

Descriptions (use exactly):

- **Grow Solo** — The whole garden, at your own pace.
- **Grow in Community** — The garden, plus people to walk through it with.
- **Grow With Me** — Everything, and a standing hour with Julia.

If the price form offers a **price description / nickname** field, set it to
`Founding — $39/mo`, `Founding — $89/mo`, `Founding — $299/mo`. This matters:
when prices go up later I'll add new prices alongside these, and I need to tell
them apart.

### Tax behaviour — get this right, it can't be undone

Each price has a **tax behaviour** setting, usually worded as something like
"Include tax in price" vs "Add tax on top" (or inclusive / exclusive).

**Set all three to INCLUSIVE** — tax included in the price.

This one matters more than it looks: once a Stripe price's tax behaviour is set
to inclusive or exclusive, **it cannot be changed**. Getting it wrong means
deleting the price and making a new one, and if anyone has subscribed by then
it's a real mess. So check each of the three before you save, and screenshot
them.

If you can't find the setting, **stop and ask me** rather than saving with a
default.

## Task 3 — Report the price IDs

For each product, open it and find the **price ID** — it looks like
`price_1Qx...`. Give me all three, clearly labelled. These are not secret.

## Task 4 — Tax: investigate, don't enable

I sell to customers in the **EU and UK**, so VAT applies from the first sale —
there's no threshold for cross-border digital services. I've decided prices are
**tax-inclusive** (that's Task 2), but I still need the VAT registrations before
any of this goes live, and those aren't something you can do.

**Do not turn on tax collection.** Gather facts and report back:

1. Go to **Settings → Tax** (may be "Tax" in the sidebar). Screenshot the
   current state — is Stripe Tax active or not?
2. Find where the default tax behaviour for new prices is set, and tell me what
   it's currently set to. Don't change it unless it's trivially a default for
   future prices and setting it to **inclusive** saves me mistakes later — if
   you're unsure whether changing it affects anything existing, leave it and
   tell me.
3. Find where **tax registrations** are listed. Tell me which registrations, if
   any, are already on the account. I expect none.
4. Report what Stripe says it will and won't do — specifically whether it
   **files and remits** returns, or only calculates and collects.
5. Tell me whether Stripe offers anything for **EU OSS** and **UK VAT**
   registration specifically, and what it would cost.

Then stop.

## Task 5 — Customer portal

Go to **Settings → Billing → Customer portal**.

Turn **on**:
- Customers can cancel subscriptions
- Customers can update payment methods
- Invoice history

Turn **OFF** (important):
- **Customers can switch plans / change pricing.** If a founding member
  switched tiers through the portal they'd land on whatever the current price
  is and silently lose their founding rate. I'll handle tier changes by hand.

Save, and screenshot the final configuration so I can check it.

## Task 6 — Webhook endpoint

Go to **Developers → Webhooks → Add endpoint**.

- **Endpoint URL:** ask me for it. It's my Railway domain followed by
  `/webhooks/stripe`. Don't guess it.
- **Events to send** — add exactly these six:
  - `checkout.session.completed`
  - `customer.subscription.updated`
  - `customer.subscription.deleted`
  - `invoice.paid`
  - `invoice.payment_failed`
  - `payment_intent.succeeded`  ← already used by the existing 3-week challenge checkout; keep it

After saving, **do not reveal or copy the signing secret.** Just tell me the
endpoint is created and that I need to copy the signing secret myself.

---

## When you're done, report back

1. The three price IDs, labelled.
2. What you found about tax (all four points from Task 4).
3. Confirmation the customer portal is configured, with plan-switching **off**.
4. Confirmation the webhook endpoint exists, and a reminder for me to copy the
   signing secret.
5. Anything you skipped or stopped on, and why.

Please don't do anything beyond these six tasks. If something seems like an
obvious improvement, tell me about it instead of doing it.

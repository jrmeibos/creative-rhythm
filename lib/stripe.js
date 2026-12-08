// Stripe SDK wrapper. Single source of truth for Stripe config so the rest
// of the app stays out of the Stripe.js constructor + mode-detection logic.
//
// Configuration is read from env at boot:
//   STRIPE_SECRET_KEY       — sk_test_... or sk_live_...
//   STRIPE_PUBLISHABLE_KEY  — pk_test_... or pk_live_... (view templates need this)
//   STRIPE_WEBHOOK_SECRET   — whsec_... (Phase B webhook route uses this)
//
// The mode ("test" or "live") is derived from the secret key prefix. Nothing
// in the app switches behavior based on the mode — it just gets logged so
// you can eyeball the deploy logs and confirm you're running the right one.

const STRIPE_SECRET_KEY      = process.env.STRIPE_SECRET_KEY      || '';
const STRIPE_PUBLISHABLE_KEY = process.env.STRIPE_PUBLISHABLE_KEY || '';
const STRIPE_WEBHOOK_SECRET  = process.env.STRIPE_WEBHOOK_SECRET  || '';

// Payment currency. USD unless overridden via env.
const CURRENCY = (process.env.STRIPE_UPGRADE_CURRENCY || 'usd').toLowerCase();

// Membership tiers. Single source of truth for prices + copy — the /upgrade
// view, the server-side validator, and the webhook all pull from here so
// they can't drift.
//
// These are MONTHLY memberships (Dec 2026). They replaced a set of one-time
// course purchases ($397 / $899 / $1,111 with "lifetime access"), which were
// never sold — /upgrade sat in coming_soon mode the whole time. The old
// tier ids are kept (solo / community / coaching) so nothing downstream has
// to change; only `coaching` has a new display name, "Grow With Me".
//
// The 3-week challenge is the gateway: you come through it before you can
// join the garden. The challenge price lives separately (getChallengePriceCents).
//
// FEATURES is the canonical list of everything a membership offers, in the
// visual order the pricing table shows them. Each tier declares which
// features it `includes`; the view renders a checkmark for included and
// a dimmed dash for excluded — so higher tiers visibly "contain" lower.
//
// To add a feature: add an entry here, then include its id on every tier
// that gets it. To adjust a price: edit priceCents on the tier.

const FEATURES = [
  { id: 'platform',   label: 'Full access to The Creative’s Garden platform' },
  { id: 'seasons',    label: 'All four seasons — Winter, Spring, Summer, Autumn' },
  { id: 'resources',  label: 'New resources as they land, like “Watch Yourself: A Guide”' },
  { id: 'archive',    label: 'Your recordings archive — yours to keep, even if you pause' },
  { id: 'self_paced', label: 'Go at your own pace' },
  { id: 'chat',       label: 'The community group chat' },
  { id: 'group_call', label: 'A monthly group call with Julia' },
  { id: 'one_on_one', label: 'A monthly 1-on-1 call with Julia' },
];

// `labelOverrides` lets a tier replace the default label for one of the
// features it includes. Used so the same feature slot ("how you move
// through the material") can read as "Go at your own pace" on Solo and
// "Stay on track with group pacing" on the group tiers — one row per card,
// no need to split into two separate features.

const TIERS = [
  {
    id:          'solo',
    name:        'Grow Solo',
    priceCents:  3900,
    interval:    'month',
    tagline:     'The whole garden, at your own pace',
    includes:    ['platform', 'seasons', 'resources', 'archive', 'self_paced'],
  },
  {
    id:          'community',
    name:        'Grow in Community',
    priceCents:  8900,
    interval:    'month',
    tagline:     'The garden, plus people to walk through it with',
    includes:    ['platform', 'seasons', 'resources', 'archive', 'self_paced',
                  'chat', 'group_call'],
  },
  {
    id:          'coaching',
    name:        'Grow With Me',
    priceCents:  29900,
    interval:    'month',
    // Julia's own time is the constraint, so this one is capped. The number is
    // real, not a tactic — see seatsRemaining in the /upgrade route, which
    // counts live memberships against it.
    seatCap:     3,
    tagline:     'Everything, and a standing hour with Julia',
    includes:    ['platform', 'seasons', 'resources', 'archive', 'self_paced',
                  'chat', 'group_call', 'one_on_one'],
  },
];

function findTier(tierId) {
  return TIERS.find(t => t.id === tierId) || null;
}

function formatPrice(priceCents) {
  // Simple USD formatting. Adjust if you support other currencies later.
  return '$' + (priceCents / 100).toLocaleString('en-US', {
    minimumFractionDigits: (priceCents % 100 === 0) ? 0 : 2,
    maximumFractionDigits: 2,
  });
}

let stripe = null;
let mode   = 'none';

if (STRIPE_SECRET_KEY) {
  const Stripe = require('stripe');
  stripe = new Stripe(STRIPE_SECRET_KEY, {
    // Pinned to match the webhook's API version so the PaymentIntent shape
    // Stripe sends us in payment_intent.succeeded matches what we created.
    // Update deliberately (both here AND the webhook destination in Stripe)
    // when you're ready to move to a newer version.
    apiVersion: '2026-06-24.dahlia',
    // Reasonable default; retries idempotent calls, avoids retrying non-
    // idempotent ones by default.
    maxNetworkRetries: 2,
    timeout: 15_000,
  });
  mode = STRIPE_SECRET_KEY.startsWith('sk_live_') ? 'live'
       : STRIPE_SECRET_KEY.startsWith('sk_test_') ? 'test'
       : 'unknown';

  if (mode === 'live') {
    console.log('✓ Stripe running in LIVE mode (real charges will process)');
  } else if (mode === 'test') {
    console.log('✓ Stripe running in TEST mode (payments will not be real)');
  } else {
    console.warn('⚠ Stripe key format not recognized — expected sk_test_... or sk_live_...');
  }
} else {
  console.log('ℹ Stripe not configured (STRIPE_SECRET_KEY missing — /api/checkout and /webhooks/stripe return 503)');
}

function isConfigured() {
  return !!stripe;
}

function getPublishableKey() {
  return STRIPE_PUBLISHABLE_KEY;
}

function getMode() {
  return mode;
}

function getTiers() {
  return TIERS;
}

function getFeatures() {
  return FEATURES;
}

function getCurrency() {
  return CURRENCY;
}

// Create a PaymentIntent for the selected tier. userId + tier both go into
// metadata so the webhook can identify who paid AND which tier they picked,
// without trusting the client's own POST.
async function createUpgradePaymentIntent(userId, userEmail, tierId) {
  if (!stripe) throw new Error('Stripe not configured');
  const tier = findTier(tierId);
  if (!tier) throw new Error('Unknown tier: ' + tierId);
  return stripe.paymentIntents.create({
    amount:   tier.priceCents,
    currency: CURRENCY,
    metadata: {
      app:     'creatives-garden',
      purpose: 'winter-to-full-upgrade',
      user_id: String(userId),
      tier:    tier.id,
    },
    receipt_email: userEmail || undefined,
    automatic_payment_methods: { enabled: true },
  });
}

// ─── 3-Week Winter Challenge (paid beta) ───────────────────────────────────
// One-time $299 to join the challenge; fully refunded if the student
// completes it (handled manually in Stripe by Julia — the platform just
// tracks who qualifies).
const CHALLENGE_PRICE_CENTS = 19900;

function getChallengePriceCents() { return CHALLENGE_PRICE_CENTS; }

async function createChallengePaymentIntent(userId, userEmail) {
  if (!stripe) throw new Error('Stripe not configured');
  return stripe.paymentIntents.create({
    amount:   CHALLENGE_PRICE_CENTS,
    currency: CURRENCY,
    metadata: {
      app:     'creatives-garden',
      purpose: 'winter-challenge',
      user_id: String(userId),
    },
    receipt_email: userEmail || undefined,
    automatic_payment_methods: { enabled: true },
  });
}

// Fetch a PaymentIntent to confirm its status server-side after the client
// reports success — so we grant access immediately instead of waiting on the
// webhook (which stays as an idempotent backstop).
async function retrievePaymentIntent(id) {
  if (!stripe) throw new Error('Stripe not configured');
  return stripe.paymentIntents.retrieve(id);
}

// Verify + parse a webhook event using the raw request body + signature
// header. Throws if the signature doesn't match — caller returns 400.
function constructWebhookEvent(rawBody, signatureHeader) {
  if (!stripe) throw new Error('Stripe not configured');
  if (!STRIPE_WEBHOOK_SECRET) {
    throw new Error('STRIPE_WEBHOOK_SECRET not set — cannot verify webhook signature');
  }
  return stripe.webhooks.constructEvent(rawBody, signatureHeader, STRIPE_WEBHOOK_SECRET);
}

module.exports = {
  isConfigured,
  getPublishableKey,
  getMode,
  getTiers,
  getFeatures,
  findTier,
  formatPrice,
  getCurrency,
  createUpgradePaymentIntent,
  createChallengePaymentIntent,
  getChallengePriceCents,
  retrievePaymentIntent,
  constructWebhookEvent,
};

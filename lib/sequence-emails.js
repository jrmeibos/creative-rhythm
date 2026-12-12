// The cohort email sequence — the letter series Julia sends across a cohort's
// three weeks (welcome → why → kick-off → daily nudges → closing → thanks).
//
// Called from:
//   • server.js  POST /admin/run-daily-reminders  (folded into the hourly cron)
//   • server.js  POST /admin/run-sequence-emails   (standalone cron / manual)
//   • server.js  POST /api/onboarding/complete     (the welcome email, inline)
//   • bin/send-sequence-emails.js                   (CLI dry-run testing)
//
// ─── SAFETY (read before touching) ──────────────────────────────────────────
// This feature is DARK BY DEFAULT. Nothing sends unless the admin explicitly
// flips the master switch:  settings key `sequence_emails_enabled` === '1'.
// Two more guards sit under that:
//   1. Per-(user, email) milestone ledger (notification_log) → each email goes
//      to each gardener at most once, ever, even under a double-fired cron.
//   2. A 2-day fire window → turning the switch on mid-challenge CANNOT dump the
//      backlog of already-past emails on everyone. Only today's / yesterday's
//      are eligible.
// Recipients are scoped to a cohort (students only, onboarding done). A $0
// public signup with no cohort gets nothing. Admins never receive these.

const db = require('../db');
const { brandEmailShell, sendSequenceEmail } = require('../email');
const { getDateInTimezone, getHourInTimezone } = require('./daily-reminders');

const SITE        = (process.env.APP_URL || 'https://www.creativesgarden.com').replace(/\/$/, '');
const SEQUENCE_TZ = process.env.SEQUENCE_TZ || 'America/Denver';   // reference tz for "what day is it"
const SEND_HOUR   = parseInt(process.env.SEQUENCE_SEND_HOUR || '9', 10); // local hour sends go out at/after
const ENABLED_KEY = 'sequence_emails_enabled';

// ─── Links ───────────────────────────────────────────────────────────────────
// Platform paths resolve against APP_URL (production in prod). Video/call links
// are absolute. The review link is trimmed to the stable business-reviews
// fragment (the volatile Google search-session tokens Julia pasted — sxsrf/ei/
// gs_lp — expire, so they're dropped; the 0x…:0x… business id is the durable bit).
const L = {
  home:        SITE,
  dashboard:   `${SITE}/dashboard`,
  videos:      `${SITE}/videos`,
  trialClose:  `${SITE}/trial-closing`,
  tour:        'https://youtu.be/B44LI0Sx-xs',
  meetGuide:   'https://youtu.be/VqB26R339-Q',
  why:         'https://youtu.be/qprPPoxPmDw',
  values:      'https://youtu.be/astdQC-eI-c',
  talk:        'https://youtu.be/PQf720_2woU',
  seedPackets: `${SITE}/seed-packets`,
  insta:       'https://www.instagram.com/p/DdIECKMvhHq/',
  kickoffCall: 'https://meet.google.com/cxf-afoc-tgm',
  weekCall:    'https://meet.google.com/zbf-fhbi-fpa',
  finalCall:   'https://meet.google.com/jvx-vncx-rsm',
  review:      'https://www.google.com/search?q=meibos+touch#lrd=0x846250915bef1565:0xbf3bcd50436ad24b,1,,,,',
};

// ─── The sequence ─────────────────────────────────────────────────────────────
// `offset` = days from the cohort's start_date (day 0 = Day 1 of the challenge).
// `trigger: 'onboarding'` = sent inline when a gardener finishes onboarding,
// not by the cron. Blocks use a tiny markup: **bold**, *italic*, [label](url),
// and \n for a line break inside a paragraph. One source → HTML + plain text.
const SEQUENCE = [
  {
    key: 'welcome', trigger: 'onboarding', title: 'Welcome',
    subject: "Welcome to the Creative’s Garden 🪴",
    blocks: [
      ['p', `Hello, gardener!`],
      ['p', `I’m so glad you’re here. Big things happen in small changes. I’m so intrigued to see what this daily 3- to 5-minute routine can shift in your life.`],
      ['p', `Let me introduce you to the online platform: [creativesgarden.com](${L.home})`],
      ['p', `When you have a few quiet minutes, these two short introduction videos will help you settle in:`],
      ['ul', [
        `[**A Tour of the Garden**](${L.tour}) — where everything lives and how to make the most of it.`,
        `[**Meet Your Guide**](${L.meetGuide}) — a proper hello from me.`,
      ]],
      ['p', `Our challenge officially begins **{{start}}**. Join the live call the day before, on **{{kickoff:short}}**, to get any questions you have answered. Until then, you don’t need to do a thing except get excited with me. However, if you feel inspired, please feel free to start the daily recording today. You can log your recordings now, even before the challenge has begun.`],
      ['p', `I’m only an email away if you have any questions.`],
      ['p', `With gratitude,\nJulia`],
    ],
  },
  {
    key: 'why', offset: -3, title: 'Why record every day?',
    subject: "Why record a video every day? 🪴",
    blocks: [
      ['p', `Hello, gardeners!`],
      ['p', `Before we begin, let’s chat about *why* we're doing this strange little task: talking to a camera every day, for ourselves, with no expectation to ever share it.`],
      ['p', `When I started recording daily, [something loosened](${L.insta}). The practice wasn't about making content; instead, it was about lowering the invisible bar to entry I had set for myself. This process helped make those expectations viewable, so I can consider whether or not I wanted to remain defined by them. (spoiler: I didn’t)`],
      ['p', `It all starts with being seen by yourself. That's the whole idea behind the garden: visibility that feels like a return to yourself, not a performance. The best way to find out what is authentic for you is to do it just for yourself.`],
      ['ul', [
        `[**Why We're Doing This**](${L.why}) — my own experience, and the journeys of a few gardeners before you.`,
        `[**Values in the Garden**](${L.values}) — what our little corner of the internet stands for.`,
      ]],
      ['p', `This process is magic because it helps you see yourself. I’m hoping to see you, too. And on that note… I’ll see you at our kick-off call on {{kickoff:short}}?`],
      ['p', `With gratitude,\nJulia`],
    ],
  },
  {
    key: 'kickoff', offset: -1, title: 'Kick-off call today',
    subject: "Today’s Kick-off Call 🪴",
    blocks: [
      ['p', `Hello, gardeners!`],
      ['p', `Our **kick-off call is today** — I'll walk you through how to use the platform and how to log your daily recordings, and we'll meet each other properly.`],
      ['p', `👉 [Join the call here.](${L.kickoffCall})`],
      ['p', `Can't make it? No worries at all — I'll post the recording afterward.`],
      ['p', `One thing to know before tomorrow: **you don't upload any videos.** You record on your phone (or any device), and then you log a short **written entry** for each recording here: [creativesgarden.com](${L.home}). Easy peasy!`],
      ['p', `The 21-day visibility workshop officially begins **tomorrow, {{start:short}}.**`],
      ['p', `With gratitude,\nJulia`],
      ['p', `P.S. Always here if anything comes up. Simply reply to this email.`],
    ],
  },
  {
    key: 'day1', offset: 0, title: 'Day 1 — it starts today',
    subject: "Daily recording workshop starts today! 🪴",
    blocks: [
      ['p', `Hello, gardeners!`],
      ['p', `Today is **Day 1.** For the next three weeks, record a video on your phone (or any recording device), and then log it here: [creativesgarden.com](${L.home})`],
      ['p', `That's it.`],
      ['p', `It seems like a small ask, but don’t let it deceive you. You will learn so much about yourself and your energy fluctuations by committing to this daily practice. I am so curious what it will reveal for each of you.`],
      ['p', `As always, please don't hesitate to reach out with any questions or any resistance you bump into. Growth happens so much faster when we do it together.`],
      ['p', `With gratitude,\nJulia`],
    ],
  },
  {
    key: 'talk', offset: 2, title: 'What should I talk about?',
    subject: "What should I talk about? 🪴",
    blocks: [
      ['p', `Hi gardeners,`],
      ['p', `By now you might be hitting the most common question of the whole challenge: *what do I even talk about?*`],
      ['ol', [
        `I made a short video just for this — [**What to Talk About**](${L.talk}) — It walks you through your [**Seed Packets**](${L.seedPackets}), a little tool for seeing and gathering what's already alive in you.`,
        `Remember your *why.* When you signed up, you made yourself a promise and named what you hoped would feel different by the end. Let that be your north star on the blank-brain days.`,
      ]],
      ['p', `And remember, these recordings are not meant to be good. You don't have to be interesting. You just have to be honest. Even if all that comes to mind is how much you don’t want to do this… Start there.`],
      ['p', `Hugs,\nJulia`],
    ],
  },
  {
    key: 'week1', offset: 6, title: 'One week in',
    subject: "One week in 🪴",
    blocks: [
      ['p', `Hi gardeners,`],
      ['p', `You're a week into this. However it's going — easy, awkward, inconsistent, revelatory — I want to hear about it.`],
      ['p', `When you log in today, there's a **short video from me** and a **quick check-in** waiting on your dashboard. The check-in is just a few questions to help me get a sense of where you’re at before our first call together on **Thursday**. The more I know, the better I can speak to your unique needs.`],
      ['p', `👉 [Open your dashboard](${L.dashboard})`],
      ['p', `Thank you for showing up for yourself this week.`],
      ['p', `With gratitude,\nJulia`],
    ],
  },
  {
    // +7, not +9: one week in to the day. At the old +9 this landed on a
    // Saturday once the cohort moved to a Thursday start.
    key: 'call1', offset: 7, title: 'First group call today',
    subject: "Group Call Today 🪴",
    blocks: [
      ['p', `Hi gardeners,`],
      ['p', `I'll see you very soon at our **group call**. Please consider this permission to show up as you are, even if that means being off-camera. We'll talk about what's surprising us in this process, what's been hard, and the common themes in what we're all noticing.`],
      ['p', `👉 [Join here.](${L.weekCall})`],
      ['p', `Can't make it? I'll be sure to post the recording in the [videos section](${L.videos}) of the Garden afterward.`],
      ['p', `With gratitude,\nJulia`],
    ],
  },
  {
    key: 'sticky', offset: 11, title: 'The sticky part',
    subject: "The part where it gets a little sticky 🪴",
    blocks: [
      ['p', `Hi gardeners,`],
      ['p', `Can I be honest with you? Around this point in the challenge, the novelty wears off. The first few days have a spark; around now, it becomes some*thing you have to do.* If that's where you are, nothing has gone wrong. You've arrived at the real work.`],
      ['p', `I'll tell on myself: in my own round, there was a week I barely recorded at all. I was working with a body that *really *didn't want to be on camera. The kindest thing I learned is that the practice doesn't ask for a perfect streak. It asks you to keep returning, even when you need a break.`],
      ['p', `So if you missed a day (or three), there's no shame spiral required. Just open the app and log today. Let this be a practice in the art of coming back.`],
      ['p', `It sounds easy, but let me be frank with you… You're doing something hard, and you're still here. That counts for so much.`],
      ['p', `In this with you,\nJulia`],
    ],
  },
  {
    key: 'recordings', offset: 16, title: 'What happens to the recordings?',
    subject: "What happens to all these recordings? 🪴",
    blocks: [
      ['p', `Hi gardeners,`],
      ['p', `You might be wondering what on earth you're supposed to *do* with all these daily recordings. First of all, I need you to hear this: it’s okay if you *never *get anything usable out of these recordings. The goal of this process was NEVER to get anything usable. We were always using this tool as a mind-dump: a safe environment in which to get to know our most authentic selves.`],
      ['p', `There are pay-offs to this work that you will never see in the vanity metrics. As a gardener from the first round put it, “Improved mental health might be one of the ROIs of these videos.”`],
      ['p', `Others of you may have noticed a stir of interest after you’ve recorded something. “Ooo, that’s interesting.” And perhaps it feels like something that isn’t yours to keep. Something you might perhaps… share?`],
      ['p', `Ah! Fear at the thought.`],
      ['p', `And yet…`],
      ['p', `Here you are. In the Garden. Working on being seen. Is it possible you want to work towards being seen by others, too?`],
      ['p', `This challenge is only the first season. And that’s intentional. *Creating* and *sharing* are very different energetically, and deserve to be investigated individually.`],
      ['p', `The garden is built around the four seasons of creativity:`],
      ['ul', [
        `**Winter** — turning inward, the daily recording (you're here now).`,
        `**Spring** — watching your recordings back and scanning for what's alive.`,
        `**Summer** — shaping what you found into something to make.`,
        `**Autumn** — sharing it with the world, on your terms.`,
      ]],
      ['p', `When the challenge wraps, if you'd like to keep going through the seasons with me in the garden, that door is open. Together, we’ll figure out which season you’re currently in.`],
      ['p', `I wanted to give you a peek at what’s to come. But please know that there is absolutely no pressure. The investigative work you’re doing in these three weeks is plenty.`],
      ['p', `With gratitude,\nJulia`],
    ],
  },
  {
    key: 'wrap', offset: 20, title: "That's a wrap (Day 21)",
    subject: "That's a wrap 🪴",
    blocks: [
      ['p', `Hi gardeners,`],
      ['p', `You did it. Three weeks of showing up to a quiet, daily conversation with yourself. BIG congratulations!!! Especially if you managed to keep the promise you made to yourself when you signed up.`],
      ['p', `A few things for your final day:`],
      ['ul', [
        `There's a **closing video** from me waiting on your [dashboard](${L.dashboard}). 🌿`,
        `When you're ready, fill out your **closing reflection**: [creativesgarden.com/trial-closing](${L.trialClose}). It re-asks the questions from your very first day, so we can see your before-and-after.`,
        `If you recorded on at least **18 of the 21 days** and share that feedback, you've earned a **free bonus 1-on-1 call with me** ($175 value). If you qualify, I’ll be in touch soon with a booking link.`,
        `Our **final group call is {{finalcall}}.** I'd love to see you there: [join here](${L.finalCall}).`,
      ]],
      ['p', `I'll say more soon, but for now — just let yourself feel proud.`],
      ['p', `With gratitude,\nJulia`],
    ],
  },
  {
    key: 'grown', offset: 21, title: "See how you've grown",
    subject: "Let's see how you've grown 🪴",
    blocks: [
      ['p', `Hi gardeners,`],
      ['p', `Yesterday you finished something a lot of people never start. Today, I'd love to help you see how far you've come.`],
      ['p', `If you haven't yet, take a few minutes with your **closing reflection**: [creativesgarden.com/trial-closing](${L.trialClose}). It puts your first-day answers next to today's. It’s interesting to see the shifts and fluctuations in energy during the process. It's also the most valuable thing you can give me as I shape what the garden becomes next.`],
      ['p', `And remember: completing it (with your 18+ days of recording) unlocks your **free bonus 1-on-1 call** with me. I'd genuinely love that time with you.`],
      ['p', `Thank you for growing this with me.\nJulia`],
    ],
  },
  {
    key: 'finalcall', offset: 22, title: 'Final gathering today',
    subject: "Our final garden gathering is today 🪴",
    blocks: [
      ['p', `Hello, gardeners,`],
      ['p', `Our last call together is today — I'm so eager to hear how these three weeks landed for you. Come as you are. 🌿`],
      ['p', `👉 [Join here.](${L.finalCall})`],
      ['p', `If you can't make it, I'll post the recording afterward.`],
      ['p', `Warmly,\nJulia`],
    ],
  },
  {
    key: 'thankyou', offset: 27, title: 'Thank you for growing this',
    subject: "Thank you for growing this with me 🪴",
    blocks: [
      ['p', `Hi gardeners,`],
      ['p', `I've had a few days to sit with everything now, and I keep coming back to the same feeling: gratitude. Each week, I got to spend time with some of the most thoughtful, creative people I've met online. Your reflections are already shaping what this garden becomes. And more, they've shaped *me.*`],
      ['p', `Two small asks, both completely optional:`],
      ['ul', [
        `**If the challenge gave you something,** would you share a few words about it? A short review helps the next round of gardeners decide to take the leap. [Leave a review](${L.review})`,
        `**If you'd like to keep going,** I'm offering a membership into the full garden. You get access to all seasons in the garden so you can tackle the different phases of being seen.`,
      ]],
      ['p', `Whatever you choose, please don't be a stranger. This corner of the internet is better with you in it.`],
      ['p', `With so much gratitude,\nJulia`],
    ],
  },
];

// ─── Tiny markup → HTML / text ─────────────────────────────────────────────
function escapeHtml(s) {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}
// escape → bold → italic → links → line breaks. (Order matters: bold is
// processed before links so a link LABEL can contain **bold**; both bold and
// italic are safe to run before the link step because URLs carry no * or \n.)
function inlineHtml(s) {
  let out = escapeHtml(s);
  out = out.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
  out = out.replace(/\*([^*]+)\*/g, '<em>$1</em>');
  out = out.replace(/\[([^\]]+)\]\(([^)]+)\)/g,
    '<a href="$2" style="color:#705C6C;text-decoration:underline;">$1</a>');
  out = out.replace(/\n/g, '<br>');
  return out;
}
function inlineText(s) {
  return s
    .replace(/\[([^\]]+)\]\(([^)]+)\)/g, '$1 ($2)')
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/\*([^*]+)\*/g, '$1');
}

function blocksToHtml(blocks) {
  const parts = [];
  for (const [type, payload] of blocks) {
    if (type === 'p') {
      parts.push(`<p style="margin:0 0 18px;">${inlineHtml(payload)}</p>`);
    } else if (type === 'ul' || type === 'ol') {
      const tag = type === 'ol' ? 'ol' : 'ul';
      const items = payload.map(i => `<li style="margin:0 0 10px;">${inlineHtml(i)}</li>`).join('\n');
      parts.push(`<${tag} style="margin:0 0 18px;padding-left:22px;">\n${items}\n</${tag}>`);
    }
  }
  return parts.join('\n');
}
function blocksToText(blocks) {
  const parts = [];
  for (const [type, payload] of blocks) {
    if (type === 'p') {
      parts.push(inlineText(payload));
    } else if (type === 'ul') {
      parts.push(payload.map(i => `  - ${inlineText(i)}`).join('\n'));
    } else if (type === 'ol') {
      parts.push(payload.map((i, n) => `  ${n + 1}. ${inlineText(i)}`).join('\n'));
    }
  }
  return parts.join('\n\n');
}

// ─── Build one email ──────────────────────────────────────────────────────────
function getDef(key) { return SEQUENCE.find(d => d.key === key); }

// ─── Dates in the copy ───────────────────────────────────────────────────────
// Email copy refers to real days — "our kick-off call on January 4th". Written
// out by hand those go stale the moment a second cohort runs, and they were
// already wrong once: the welcome email said "Monday, January 5th" when the
// 5th is a Tuesday.
//
// So the copy carries tokens instead, and they resolve against whichever
// cohort the email is actually being sent to:
//
//   {{start}}          Tuesday, January 5th
//   {{start:short}}    January 5th
//   {{kickoff}} {{call1}} {{lastday}} {{finalcall}}   …and :short for each
//
// Each anchor is just another email's offset, so there's no second schedule to
// keep in step: move an email in SEQUENCE and every mention of its date moves
// with it.
const DATE_ANCHORS = {
  kickoff:   'kickoff',
  start:     'day1',
  call1:     'call1',
  lastday:   'wrap',
  finalcall: 'finalcall',
};

function ordinal(n) {
  const s = ['th', 'st', 'nd', 'rd'], v = n % 100;
  return n + (s[(v - 20) % 10] || s[v] || s[0]);
}

function formatAnchorDate(startYmd, offset, style) {
  const d = new Date(ymdAddDays(startYmd, offset) + 'T00:00:00');
  if (isNaN(d)) return '';
  const month = d.toLocaleDateString('en-US', { month: 'long' });
  const day   = ordinal(d.getDate());
  if (style === 'short') return `${month} ${day}`;
  const weekday = d.toLocaleDateString('en-US', { weekday: 'long' });
  return `${weekday}, ${month} ${day}`;
}

// Replace every {{anchor}} / {{anchor:short}} in a string. With no start date
// (a preview before any cohort exists) the token is left untouched rather than
// resolved to a wrong date — visible beats quietly incorrect.
function renderDates(str, startYmd) {
  if (typeof str !== 'string' || !startYmd) return str;
  return str.replace(/\{\{(\w+)(?::(\w+))?\}\}/g, (whole, name, style) => {
    const seqKey = DATE_ANCHORS[name];
    if (!seqKey) return whole;
    const def = SEQUENCE.find(d => d.key === seqKey);
    if (!def || typeof def.offset !== 'number') return whole;
    return formatAnchorDate(startYmd, def.offset, style) || whole;
  });
}

// Walk a block tree replacing dates in every string it contains.
function renderBlockDates(blocks, startYmd) {
  if (!startYmd) return blocks;
  return blocks.map(b => Array.isArray(b)
    ? b.map(part => Array.isArray(part)
        ? part.map(s => renderDates(s, startYmd))
        : renderDates(part, startYmd))
    : b);
}

function buildEmail(def, startYmd) {
  const blocks    = renderBlockDates(def.blocks, startYmd);
  const subject   = renderDates(def.subject, startYmd);
  const innerHtml = blocksToHtml(blocks);
  const html = brandEmailShell({ subject, innerHtml });
  const text = `${blocksToText(blocks)}\n\n🌿 The Creative's Garden`;
  return { subject, html, text };
}
// The start date whose schedule a given person's emails should speak in.
// Their own cohort first; their personal course_start_date as a fallback for
// anyone not in one. Null when neither exists, which leaves the date tokens
// unresolved rather than inventing a day.
function cohortStartFor(user) {
  if (!user) return null;
  try {
    if (user.cohort_id) {
      const c = db.getCohortById(user.cohort_id);
      if (c && c.start_date) return String(c.start_date).slice(0, 10);
    }
    const full = db.getUserById(user.id);
    if (full && full.course_start_date) return String(full.course_start_date).slice(0, 10);
  } catch (_) {}
  return null;
}

function buildEmailByKey(key, startYmd) {
  const def = getDef(key);
  if (!def) return null;
  return buildEmail(def, startYmd);
}

// ─── Date helpers (calendar math on YYYY-MM-DD strings) ────────────────────────
function ymdAddDays(ymd, n) {
  return new Date(Date.parse(`${ymd}T00:00:00Z`) + n * 86400000).toISOString().slice(0, 10);
}
function ymdDiff(a, b) { // a - b, in whole days
  return Math.round((Date.parse(`${a}T00:00:00Z`) - Date.parse(`${b}T00:00:00Z`)) / 86400000);
}

// For the admin page: given a cohort start date, what date does each email land?
function describeSchedule(startYmd) {
  return SEQUENCE.map(d => ({
    key: d.key,
    title: d.title,
    subject: d.subject,
    trigger: d.trigger || null,
    offset: d.offset ?? null,
    date: d.trigger === 'onboarding' ? null : (startYmd ? ymdAddDays(startYmd, d.offset) : null),
  }));
}

function isEnabled() { return db.getSetting(ENABLED_KEY) === '1'; }

// ─── Per-email switches ──────────────────────────────────────────────────────
// The master switch above is all-or-nothing. These let one letter be held back
// without silencing the series — useful when a single email isn't ready, or
// when Julia would rather send that one by hand.
//
// Stored as a JSON array of DISABLED keys, so the default (an absent setting)
// means every email is on. A new email added to SEQUENCE is therefore live by
// default, which matches how the sequence is meant to grow.
const DISABLED_KEY = 'sequence_disabled_keys';

function disabledKeys() {
  try {
    const raw = db.getSetting(DISABLED_KEY);
    const arr = raw ? JSON.parse(raw) : [];
    return Array.isArray(arr) ? arr : [];
  } catch (_) {
    // A malformed setting must not silently disable the whole series, nor
    // crash the runner — treat it as "nothing disabled" and say so.
    console.warn('[sequence] could not parse', DISABLED_KEY, '— treating all emails as enabled');
    return [];
  }
}

function isEmailEnabled(key) { return !disabledKeys().includes(key); }

function setEmailEnabled(key, on) {
  const set = new Set(disabledKeys());
  if (on) set.delete(key); else set.add(key);
  db.setSetting(DISABLED_KEY, JSON.stringify([...set]));
  return isEmailEnabled(key);
}

// ─── The welcome email (inline, on onboarding-complete) ────────────────────────
async function trySendWelcomeEmail(user) {
  if (!isEnabled()) return { ok: false, skipped: 'disabled' };
  if (!isEmailEnabled('welcome')) return { ok: false, skipped: 'email-off' };
  if (!user || user.role !== 'student' || !user.email) return { ok: false, skipped: 'ineligible' };
  const milestone = 'seq-welcome';
  if (!db.tryClaimMilestone(user.id, milestone)) return { ok: false, skipped: 'already-sent' };
  const { subject, html, text } = buildEmailByKey('welcome', cohortStartFor(user));
  const r = await sendSequenceEmail(user.email, { subject, html, text });
  if (!r.ok) db.releaseMilestone(user.id, milestone); // let a later attempt retry
  else console.log(`[sequence] welcome sent to ${user.email}`);
  return r;
}

// ─── Welcome, sent after the fact ────────────────────────────────────────────
// The welcome fires the instant someone finishes onboarding. Anyone who
// onboarded while sending was off therefore missed it permanently: the
// scheduled runner skips onboarding-triggered emails, so nothing ever picks
// them up. This is how they get it.
//
// Deliberately NOT gated on the master switch. Julia clicking "send now" on a
// named list of people IS the explicit ask her rule requires, and requiring
// the master switch would mean turning the whole series on just to send one
// welcome — which could release other due emails as a side effect. Narrow and
// deliberate beats broad and incidental.
//
// Scoped to one cohort for the same reason: a global version could mail every
// gardener who ever onboarded, which is precisely the accident worth designing
// out. The milestone ledger still applies, so nobody can be sent it twice.
async function sendWelcomeNow(cohortId, { dryRun = false } = {}) {
  const pending = db.getSequenceRecipients(cohortId)
    .filter(u => u.role === 'student' && u.email && u.onboarding_completed)
    .filter(u => !db.hasMilestoneBeenClaimed(u.id, 'seq-welcome'));

  const out = { candidates: pending.map(u => ({ id: u.id, name: u.name, email: u.email })),
                sent: 0, failed: 0, dryRun: !!dryRun, errors: [] };
  if (dryRun) return out;

  for (const u of pending) {
    if (!db.tryClaimMilestone(u.id, 'seq-welcome')) continue; // raced
    const built = buildEmailByKey('welcome', cohortStartFor(u));
    const r = await sendSequenceEmail(u.email, built);
    if (r.ok) { out.sent++; console.log(`[sequence] welcome (backfill) → ${u.email}`); }
    else {
      out.failed++;
      out.errors.push(r.error || 'unknown');
      db.releaseMilestone(u.id, 'seq-welcome'); // so a retry can work
      console.error(`[sequence] welcome (backfill) failed → ${u.email}: ${r.error}`);
    }
  }
  return out;
}

// ─── Send one email to a single address, no milestone (admin "test to self") ──
async function sendTestEmail(toEmail, key, startYmd) {
  const built = buildEmailByKey(key, startYmd);
  if (!built) return { ok: false, error: `unknown email key: ${key}` };
  const r = await sendSequenceEmail(toEmail, built);
  return r;
}

// ─── The scheduled runner (date-anchored emails 2–13) ──────────────────────────
async function runSequenceEmails({ now, dryRun = false, log, force = false } = {}) {
  const _log = log || console.log;
  const _now = now || new Date();
  const summary = {
    enabled: false, cohorts: 0, candidates: 0, claimed: 0,
    sent: 0, failed: 0, dryRun: !!dryRun,
  };

  if (!isEnabled() && !force) {
    _log('✋ Sequence emails are OFF (sequence_emails_enabled ≠ 1). Nothing will send.');
    return summary;
  }
  summary.enabled = isEnabled();

  const todayKey = getDateInTimezone(_now, SEQUENCE_TZ);
  const hour     = getHourInTimezone(_now, SEQUENCE_TZ);

  const cohorts = db.getAllCohorts().filter(c =>
    c.start_date && ['active', 'upcoming'].includes((c.status || '').toLowerCase()));
  _log(`Reference ${todayKey} ${String(hour).padStart(2, '0')}:00 ${SEQUENCE_TZ}. Cohorts in scope: ${cohorts.length}.`);

  for (const c of cohorts) {
    summary.cohorts++;
    const startYmd = String(c.start_date).slice(0, 10);
    const members = db.getSequenceRecipients(c.id)
      .filter(u => u.role === 'student' && u.email && u.onboarding_completed);
    _log(`Cohort "${c.name}" (start ${startYmd}): ${members.length} eligible gardener(s).`);

    for (const def of SEQUENCE) {
      if (def.trigger === 'onboarding') continue; // welcome is inline-only
      // Held back individually from the admin page. Checked here rather than
      // when building the list so the dry run reports it the same way a real
      // run would behave.
      if (!isEmailEnabled(def.key)) {
        _log(`  — "${def.key}" is switched off; skipping`);
        continue;
      }
      const target = ymdAddDays(startYmd, def.offset);
      const diff = ymdDiff(todayKey, target); // today − target
      if (diff < 0 || diff > 1) continue;              // outside the 2-day window
      if (diff === 0 && hour < SEND_HOUR) continue;    // not yet this morning

      const built = buildEmail(def, startYmd);
      const milestone = `seq-${def.key}`;
      for (const u of members) {
        if (db.hasMilestoneBeenClaimed(u.id, milestone)) continue;
        summary.candidates++;
        if (dryRun) {
          _log(`  ✓ WOULD send "${def.key}" → ${u.email} (target ${target}, diff ${diff})`);
          continue;
        }
        if (!db.tryClaimMilestone(u.id, milestone)) continue; // raced
        summary.claimed++;
        try {
          const r = await sendSequenceEmail(u.email, built);
          if (r.ok) { summary.sent++; _log(`  ✉ ${def.key} → ${u.email}`); }
          else { summary.failed++; db.releaseMilestone(u.id, milestone); _log(`  ✗ ${def.key} → ${u.email}: ${r.error}`); }
        } catch (err) {
          summary.failed++; db.releaseMilestone(u.id, milestone);
          _log(`  ✗ ${def.key} → ${u.email}: ${err.message}`);
        }
      }
    }
  }

  _log(`Done. candidates ${summary.candidates}, claimed ${summary.claimed}, sent ${summary.sent}, failed ${summary.failed}.`);
  return summary;
}

module.exports = {
  SEQUENCE,
  ENABLED_KEY,
  runSequenceEmails,
  trySendWelcomeEmail,
  sendTestEmail,
  buildEmailByKey,
  sendWelcomeNow,
  describeSchedule,
  isEnabled,
  isEmailEnabled,
  setEmailEnabled,
  disabledKeys,
  DISABLED_KEY,
};

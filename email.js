const { Resend } = require('resend');

// Lazy-init so `require('./email')` doesn't crash in environments where
// RESEND_API_KEY is unset (e.g. local cron-script dry-runs). In production
// (Railway) the key is always set and getResend() returns a real client.
let _resend = null;
function getResend() {
  if (_resend) return _resend;
  if (!process.env.RESEND_API_KEY) return null;
  _resend = new Resend(process.env.RESEND_API_KEY);
  return _resend;
}

// Turn a Resend response into our { ok, id } / { ok, error } shape.
//
// This exists because the Resend SDK reports API failures by RETURNING
// { error } rather than throwing — a rejected key, an unverified sending
// domain, a bad address, a rate limit. A try/catch around the call sees
// nothing wrong, so without this check every send reports success.
//
// That mattered most in the sequence runner: a false success keeps the
// milestone claimed, so the person silently never receives that email, the
// send log says they did, and nothing ever retries. Found when a test send
// against a dummy local key cheerfully returned ok.
function settleSend(result, context) {
  if (result && result.error) {
    const msg = result.error.message || String(result.error);
    console.error(`[email] Resend refused${context ? ` ${context}` : ''}: ${msg}`);
    return { ok: false, error: msg };
  }
  return { ok: true, id: result && result.data ? result.data.id : undefined };
}

async function sendPasswordResetEmail(toEmail, resetLink, displayName) {
  const fromAddress = process.env.EMAIL_FROM || 'hello@creativesgarden.com';
  const subject = "Reset your password — The Creative's Garden";
  const name = displayName || 'there';

  const text = `Hi ${name},

Someone requested a password reset for your account at The Creative's Garden.

If this was you, click the link below to set a new password. The link expires in 1 hour.

${resetLink}

If you didn't request this, you can safely ignore this email — your password won't change.

🌿
The Creative's Garden`;

  const html = `<!DOCTYPE html>
<html>
<head><meta charset="utf-8"><title>Reset your password</title></head>
<body style="font-family: Georgia, serif; background: #FAFAFA; margin: 0; padding: 32px;">
  <div style="max-width: 560px; margin: 0 auto; background: #F2EEE3; padding: 40px; border-radius: 8px;">
    <div style="text-align: center; margin-bottom: 32px;">
      <img src="https://www.creativesgarden.com/images/brand/email-badge-green.png"
           alt="The Creative's Garden"
           width="96"
           height="96"
           style="display: inline-block; width: 96px; max-width: 96px; height: auto; border-radius: 50%;" />
    </div>
    <h1 style="font-family: Georgia, serif; color: #100F10; font-weight: 400; margin: 0 0 24px; font-size: 24px;">
      Reset your password
    </h1>
    <p style="color: #100F10; font-size: 16px; line-height: 1.6; margin: 0 0 16px;">
      Hi ${name},
    </p>
    <p style="color: #100F10; font-size: 16px; line-height: 1.6; margin: 0 0 16px;">
      Someone requested a password reset for your account at The Creative's Garden.
    </p>
    <p style="color: #100F10; font-size: 16px; line-height: 1.6; margin: 0 0 24px;">
      If this was you, click the button below to set a new password. The link expires in 1 hour.
    </p>
    <p style="margin: 32px 0; text-align: center;">
      <a href="${resetLink}"
         style="background: #705C6C; color: #F2EEE3; text-decoration: none; padding: 14px 28px; border-radius: 6px; font-family: Georgia, serif; display: inline-block;">
        Set a new password
      </a>
    </p>
    <p style="color: #76856C; font-size: 14px; line-height: 1.6; margin: 24px 0 0; font-style: italic;">
      If you didn't request this, you can safely ignore this email — your password won't change.
    </p>
    <p style="margin: 32px 0 0; text-align: center;">
      <img src="https://www.creativesgarden.com/images/brand/Favicon_3.png"
           alt="The Creative's Garden"
           width="32"
           height="32"
           style="display: inline-block; width: 32px; max-width: 32px; height: auto;" />
    </p>
  </div>
</body>
</html>`;

  try {
    const client = getResend();
    if (!client) {
      console.warn('[email] RESEND_API_KEY not set — skipping send');
      return { ok: false, error: 'RESEND_API_KEY not set' };
    }
    const result = await client.emails.send({
      from: `The Creative's Garden <${fromAddress}>`,
      to: toEmail,
      subject,
      text,
      html,
    });
    return settleSend(result);
  } catch (err) {
    console.error('[email] Failed to send password reset:', err);
    return { ok: false, error: err.message };
  }
}

// ─── Admin milestone notifications ──────────────────────────────────────────
// Fires when a student crosses a meaningful checkpoint in the course (finishes
// onboarding, advances to naming seeds, etc.). The relevant content is attached
// as a PDF so Julia can read what the student wrote without logging in.
//
// The email body itself is intentionally calm — one line of context plus the
// brand sign-off — so the inbox doesn't feel demanding. Visual treatment mirrors
// the password-reset email above (pearl panel, Georgia, the brand bee badge).
async function sendAdminMilestoneEmail({ studentName, subject, bodyLine, pdf }) {
  const fromAddress = process.env.EMAIL_FROM || 'hello@creativesgarden.com';
  const adminEmail  = process.env.ADMIN_EMAIL || 'julia@meibostouch.com';
  const name        = studentName || 'A student';

  const hasPdf = !!(pdf && pdf.buffer && pdf.filename);
  const text = `Hi Julia,

${bodyLine}${hasPdf ? '\n\nA PDF copy is attached.' : ''}

🌿
The Creative's Garden`;

  const html = `<!DOCTYPE html>
<html>
<head><meta charset="utf-8"><title>${subject}</title></head>
<body style="font-family: Georgia, serif; background: #FAFAFA; margin: 0; padding: 32px;">
  <div style="max-width: 560px; margin: 0 auto; background: #F2EEE3; padding: 40px; border-radius: 8px;">
    <div style="text-align: center; margin-bottom: 32px;">
      <img src="https://www.creativesgarden.com/images/brand/email-badge-green.png"
           alt="The Creative's Garden"
           width="96"
           height="96"
           style="display: inline-block; width: 96px; max-width: 96px; height: auto; border-radius: 50%;" />
    </div>
    <p style="color: #100F10; font-size: 16px; line-height: 1.6; margin: 0 0 16px;">
      Hi Julia,
    </p>
    <p style="color: #100F10; font-size: 16px; line-height: 1.7; margin: 0 0 20px;">
      ${bodyLine}
    </p>
    ${hasPdf ? `<p style="color: #76856C; font-size: 14px; line-height: 1.6; margin: 0 0 24px; font-style: italic;">
      A PDF copy is attached.
    </p>` : ''}
    <p style="margin: 32px 0 0; text-align: center;">
      <img src="https://www.creativesgarden.com/images/brand/Favicon_3.png"
           alt="The Creative's Garden"
           width="32"
           height="32"
           style="display: inline-block; width: 32px; max-width: 32px; height: auto;" />
    </p>
  </div>
</body>
</html>`;

  const payload = {
    from: `The Creative's Garden <${fromAddress}>`,
    to: adminEmail,
    subject,
    text,
    html,
  };

  if (hasPdf) {
    payload.attachments = [{
      filename: pdf.filename,
      content: pdf.buffer.toString('base64'),
    }];
  }

  try {
    const client = getResend();
    if (!client) {
      console.warn('[email] RESEND_API_KEY not set — skipping send');
      return { ok: false, error: 'RESEND_API_KEY not set' };
    }
    const result = await client.emails.send(payload);
    console.log(`[email] Milestone "${subject}" sent for ${name}, id=${result.data?.id}`);
    return settleSend(result);
  } catch (err) {
    console.error(`[email] Failed milestone "${subject}" for ${name}:`, err);
    return { ok: false, error: err.message };
  }
}

// ─── Daily reminder (student opt-in email channel) ──────────────────────────
// The email twin of the daily push. Sent by lib/daily-reminders.js to students
// who turned on "Email me the reminder." Calm, one gentle nudge + a link back
// to the dashboard, with a note on how to turn it off.
async function sendDailyReminderEmail(toEmail, displayName, nudge) {
  const fromAddress  = process.env.EMAIL_FROM || 'hello@creativesgarden.com';
  const appUrl       = (process.env.APP_URL || 'https://www.creativesgarden.com').replace(/\/$/, '');
  const dashboardUrl = `${appUrl}/dashboard`;
  const name         = displayName || 'there';
  const subject      = 'Your daily recording reminder 🪴';
  // The daily-reminder job rotates this line; fall back to a default if called
  // without one so the email still reads correctly.
  const line         = nudge || 'A gentle nudge — have you logged your recording for today?';

  const text = `Hi ${name},

${line}

Tend your Garden: ${dashboardUrl}

You can change or turn off these reminders anytime from your profile: ${appUrl}/profile

🌿
The Creative's Garden`;

  const html = `<!DOCTYPE html>
<html>
<head><meta charset="utf-8"><title>${subject}</title></head>
<body style="font-family: Georgia, serif; background: #FAFAFA; margin: 0; padding: 32px;">
  <div style="max-width: 560px; margin: 0 auto; background: #F2EEE3; padding: 40px; border-radius: 8px;">
    <div style="text-align: center; margin-bottom: 32px;">
      <img src="https://www.creativesgarden.com/images/brand/email-badge-green.png"
           alt="The Creative's Garden"
           width="96"
           height="96"
           style="display: inline-block; width: 96px; max-width: 96px; height: auto; border-radius: 50%;" />
    </div>
    <p style="color: #100F10; font-size: 16px; line-height: 1.6; margin: 0 0 16px;">
      Hi ${name},
    </p>
    <p style="color: #100F10; font-size: 16px; line-height: 1.7; margin: 0 0 24px;">
      ${line}
    </p>
    <p style="margin: 32px 0; text-align: center;">
      <a href="${dashboardUrl}"
         style="background: #705C6C; color: #F2EEE3; text-decoration: none; padding: 14px 28px; border-radius: 6px; font-family: Georgia, serif; display: inline-block;">
        Tend your Garden
      </a>
    </p>
    <p style="color: #76856C; font-size: 14px; line-height: 1.6; margin: 24px 0 0; font-style: italic;">
      You can change or turn off these reminders anytime from your
      <a href="${appUrl}/profile" style="color: #705C6C;">profile</a>.
    </p>
    <p style="margin: 32px 0 0; text-align: center;">
      <img src="https://www.creativesgarden.com/images/brand/Favicon_3.png"
           alt="The Creative's Garden"
           width="32"
           height="32"
           style="display: inline-block; width: 32px; max-width: 32px; height: auto;" />
    </p>
  </div>
</body>
</html>`;

  try {
    const client = getResend();
    if (!client) {
      console.warn('[email] RESEND_API_KEY not set — skipping send');
      return { ok: false, error: 'RESEND_API_KEY not set' };
    }
    const result = await client.emails.send({
      from: `The Creative's Garden <${fromAddress}>`,
      to: toEmail,
      subject,
      text,
      html,
    });
    return settleSend(result);
  } catch (err) {
    console.error('[email] Failed to send daily reminder:', err);
    return { ok: false, error: err.message };
  }
}

// ─── Weekly reminder (Monday "set your intentions" nudge) ───────────────────
// Sent by lib/weekly-reminders.js to students who opted into the weekly email.
// Points at /weekly-intentions rather than the dashboard.
async function sendWeeklyReminderEmail(toEmail, displayName, nudge) {
  const fromAddress = process.env.EMAIL_FROM || 'hello@creativesgarden.com';
  const appUrl      = (process.env.APP_URL || 'https://www.creativesgarden.com').replace(/\/$/, '');
  const link        = `${appUrl}/weekly-intentions`;
  const name        = displayName || 'there';
  const subject     = 'Time to set your weekly intentions 🪴';
  const line        = nudge || 'It’s a new week. What would you like to tend to over the next few days?';

  const text = `Hi ${name},

${line}

Let's Get Intentional: ${link}

You can change or turn off these reminders anytime from your profile: ${appUrl}/profile

🌿
The Creative's Garden`;

  const html = `<!DOCTYPE html>
<html>
<head><meta charset="utf-8"><title>${subject}</title></head>
<body style="font-family: Georgia, serif; background: #FAFAFA; margin: 0; padding: 32px;">
  <div style="max-width: 560px; margin: 0 auto; background: #F2EEE3; padding: 40px; border-radius: 8px;">
    <div style="text-align: center; margin-bottom: 32px;">
      <img src="https://www.creativesgarden.com/images/brand/email-badge-green.png"
           alt="The Creative's Garden"
           width="96"
           height="96"
           style="display: inline-block; width: 96px; max-width: 96px; height: auto; border-radius: 50%;" />
    </div>
    <p style="color: #100F10; font-size: 16px; line-height: 1.6; margin: 0 0 16px;">
      Hi ${name},
    </p>
    <p style="color: #100F10; font-size: 16px; line-height: 1.7; margin: 0 0 24px;">
      ${line}
    </p>
    <p style="margin: 32px 0; text-align: center;">
      <a href="${link}"
         style="background: #705C6C; color: #F2EEE3; text-decoration: none; padding: 14px 28px; border-radius: 6px; font-family: Georgia, serif; display: inline-block;">
        Let's Get Intentional
      </a>
    </p>
    <p style="color: #76856C; font-size: 14px; line-height: 1.6; margin: 24px 0 0; font-style: italic;">
      You can change or turn off these reminders anytime from your
      <a href="${appUrl}/profile" style="color: #705C6C;">profile</a>.
    </p>
    <p style="margin: 32px 0 0; text-align: center;">
      <img src="https://www.creativesgarden.com/images/brand/Favicon_3.png"
           alt="The Creative's Garden"
           width="32"
           height="32"
           style="display: inline-block; width: 32px; max-width: 32px; height: auto;" />
    </p>
  </div>
</body>
</html>`;

  try {
    const client = getResend();
    if (!client) {
      console.warn('[email] RESEND_API_KEY not set — skipping send');
      return { ok: false, error: 'RESEND_API_KEY not set' };
    }
    const result = await client.emails.send({
      from: `The Creative's Garden <${fromAddress}>`,
      to: toEmail,
      subject,
      text,
      html,
    });
    return settleSend(result);
  } catch (err) {
    console.error('[email] Failed to send weekly reminder:', err);
    return { ok: false, error: err.message };
  }
}

// ─── Check-in (admin-approved nudge to a quiet participant) ─────────────────
// Sent ONLY when Julia clicks "Send check-in" for a specific gardener who has
// gone quiet during an active challenge. Never automated — one warm, no-pressure
// note, from the admin panel, per quiet spell.
async function sendCheckinEmail(toEmail, displayName) {
  const fromAddress  = process.env.EMAIL_FROM || 'hello@creativesgarden.com';
  const appUrl       = (process.env.APP_URL || 'https://www.creativesgarden.com').replace(/\/$/, '');
  const dashboardUrl = `${appUrl}/dashboard`;
  const name         = displayName || 'there';
  const subject      = 'Just checking in 🌱';

  const text = `Hi ${name},

I noticed it's been a few days since your last recording, and I wanted to check in — no pressure at all. Some days (and weeks) are just like that, and the garden will be here whenever you're ready to come back to it.

If something's getting in the way and I can help, just hit reply. Rooting for you.

Tend your Garden: ${dashboardUrl}

🌿
Julia — The Creative's Garden`;

  const html = `<!DOCTYPE html>
<html>
<head><meta charset="utf-8"><title>${subject}</title></head>
<body style="font-family: Georgia, serif; background: #FAFAFA; margin: 0; padding: 32px;">
  <div style="max-width: 560px; margin: 0 auto; background: #F2EEE3; padding: 40px; border-radius: 8px;">
    <div style="text-align: center; margin-bottom: 32px;">
      <img src="https://www.creativesgarden.com/images/brand/email-badge-green.png"
           alt="The Creative's Garden"
           width="96" height="96"
           style="display: inline-block; width: 96px; max-width: 96px; height: auto; border-radius: 50%;" />
    </div>
    <p style="color: #100F10; font-size: 16px; line-height: 1.6; margin: 0 0 16px;">Hi ${name},</p>
    <p style="color: #100F10; font-size: 16px; line-height: 1.7; margin: 0 0 16px;">
      I noticed it's been a few days since your last recording, and I wanted to check in — no pressure at all. Some days (and weeks) are just like that, and the garden will be here whenever you're ready to come back to it.
    </p>
    <p style="color: #100F10; font-size: 16px; line-height: 1.7; margin: 0 0 24px;">
      If something's getting in the way and I can help, just hit reply. Rooting for you.
    </p>
    <p style="margin: 32px 0; text-align: center;">
      <a href="${dashboardUrl}"
         style="background: #705C6C; color: #F2EEE3; text-decoration: none; padding: 14px 28px; border-radius: 6px; font-family: Georgia, serif; display: inline-block;">
        Tend your Garden
      </a>
    </p>
    <p style="color: #76856C; font-size: 14px; line-height: 1.6; margin: 24px 0 0; font-style: italic;">🌿 Julia</p>
    <p style="margin: 32px 0 0; text-align: center;">
      <img src="https://www.creativesgarden.com/images/brand/Favicon_3.png"
           alt="The Creative's Garden"
           width="32" height="32"
           style="display: inline-block; width: 32px; max-width: 32px; height: auto;" />
    </p>
  </div>
</body>
</html>`;

  try {
    const client = getResend();
    if (!client) {
      console.warn('[email] RESEND_API_KEY not set — skipping send');
      return { ok: false, error: 'RESEND_API_KEY not set' };
    }
    const result = await client.emails.send({
      from: `The Creative's Garden <${fromAddress}>`,
      to: toEmail,
      subject,
      text,
      html,
    });
    return settleSend(result);
  } catch (err) {
    console.error('[email] Failed to send check-in:', err);
    return { ok: false, error: err.message };
  }
}

// ─── Sequence emails (the cohort onboarding/challenge letter series) ────────
// These are the long-form, letter-style emails from Julia that run across a
// cohort's three weeks (welcome → kick-off → daily nudges → closing → thanks).
// The CONTENT + scheduling live in lib/sequence-emails.js; this module owns
// only the brand shell + the Resend transport, so every email in the app keeps
// one consistent look and one send path.
//
// IMPORTANT: this transport sends whatever it's handed. The dark-by-default
// master switch and the once-only milestone ledger are enforced UPSTREAM in
// lib/sequence-emails.js — nothing here should be called except by that lib
// (or an explicit admin "send me a test" action).

// Wrap a block of inner HTML (already-rendered paragraphs/lists) in the brand
// panel: pearl card, Georgia, the green badge up top, favicon at the foot.
// Mirrors the visual treatment of the transactional emails above so the whole
// inbox feels like one garden.
function brandEmailShell({ subject, innerHtml }) {
  return `<!DOCTYPE html>
<html>
<head><meta charset="utf-8"><title>${subject}</title></head>
<body style="font-family: Georgia, serif; background: #FAFAFA; margin: 0; padding: 32px;">
  <div style="max-width: 560px; margin: 0 auto; background: #F2EEE3; padding: 40px; border-radius: 8px;">
    <div style="text-align: center; margin-bottom: 32px;">
      <img src="https://www.creativesgarden.com/images/brand/email-badge-green.png"
           alt="The Creative's Garden"
           width="96" height="96"
           style="display: inline-block; width: 96px; max-width: 96px; height: auto; border-radius: 50%;" />
    </div>
    <div style="color: #100F10; font-size: 16px; line-height: 1.7;">
${innerHtml}
    </div>
    <p style="margin: 36px 0 0; text-align: center;">
      <img src="https://www.creativesgarden.com/images/brand/Favicon_3.png"
           alt="The Creative's Garden"
           width="32" height="32"
           style="display: inline-block; width: 32px; max-width: 32px; height: auto;" />
    </p>
  </div>
</body>
</html>`;
}

// Generic transport for a pre-built sequence email. Replies route to Julia so
// "just hit reply" in the copy actually reaches her. Returns {ok, id} / {ok:false}.
async function sendSequenceEmail(toEmail, { subject, html, text }) {
  const fromAddress = process.env.EMAIL_FROM || 'hello@creativesgarden.com';
  const replyTo     = process.env.EMAIL_REPLY_TO || process.env.ADMIN_EMAIL || 'julia@meibostouch.com';
  try {
    const client = getResend();
    if (!client) {
      console.warn('[email] RESEND_API_KEY not set — skipping sequence send');
      return { ok: false, error: 'RESEND_API_KEY not set' };
    }
    const result = await client.emails.send({
      from: `The Creative's Garden <${fromAddress}>`,
      to: toEmail,
      replyTo,
      subject,
      text,
      html,
    });
    return settleSend(result, `"${subject}" to ${toEmail}`);
  } catch (err) {
    console.error(`[email] Failed to send sequence email "${subject}" to ${toEmail}:`, err);
    return { ok: false, error: err.message };
  }
}

module.exports = { sendPasswordResetEmail, sendAdminMilestoneEmail, sendDailyReminderEmail, sendWeeklyReminderEmail, sendCheckinEmail, brandEmailShell, sendSequenceEmail };

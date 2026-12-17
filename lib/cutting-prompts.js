// Daily cutting field definitions — single source of truth for the
// reflection prompts. Imported by:
//   - server.js /dashboard/cutting route (validates payload by key)
//   - views/partials/cutting-field.ejs (renders one field of the log form)
//   - views/partials/day-view.ejs, views/calendar.ejs, views/tending.ejs
//     (the three places a recording can be logged — all via that partial)
//   - views/greenhouse-cuttings.ejs (archive cards)
//   - views/exports/cuttings-pdf.ejs (PDF entries)
// Add a new prompt by appending here; everything else picks it up.
// `key` must match the column name on the cuttings table.
//
// ORDER MATTERS: this array is the order the questions appear on the log
// form. The ease rating sits first on purpose (Julia, Dec 2026) — it's the
// quickest one to answer, so the form opens with a single tap rather than a
// blank textarea.
//
// Field types:
//   (none)  — free text. Stored as TEXT, rendered as a textarea.
//   'scale' — an integer min..max. Stored as INTEGER, rendered as a row of
//             tappable numbers with a word at each end. Needs `min`, `max`,
//             `minLabel`, `maxLabel`. Render stored values through the
//             `cuttingValue` helper (app.locals) so "7 / 10" reads the same
//             everywhere a cutting is shown.
//   'check' — a single optional checkbox. Stored as 1 when ticked and NULL
//             when not (never 0): every display path filters to "populated"
//             fields by `!= null && String(v).trim() !== ''`, and a stored 0
//             would sail through that filter and render as a bare "0".
//             Needs `checkedLabel` for how a ticked box reads back.
//
// `retired: true` — no longer asked on the form, but still shown wherever a
// past answer exists. Keeps real student answers readable without collecting
// any more of them. The form loops skip retired prompts; the display loops
// deliberately don't.
//
// `followUp: '<key>'` on a check, and `dependsOn: '<key>'` on the prompt it
// names — a text field that only exists while the box above it is ticked.
// The two halves are separate entries rather than one nested object because
// everything that DISPLAYS a cutting walks this array looking for populated
// fields; a nested follow-up would be invisible to all of it. Being its own
// entry means it shows up in the Greenhouse, the day view and the PDF for
// free. In return the FORM loop has to skip it (`.active` does that), since
// it's rendered by its parent check rather than on its own.
//
// Note: the cuttings.reflection_text column still exists in the schema
// (non-destructive removal — see commit history). It's just no longer
// collected or rendered. Legacy rows with reflection_text populated
// won't surface anywhere; that was the explicit decision (test data
// only at removal time).
const CUTTING_PROMPTS = [
  {
    key: 'ease_rating',
    label: 'How easy was it to record today?',
    type: 'scale',
    min: 1,
    max: 10,
    minLabel: 'Nearly impossible',
    maxLabel: 'Easy as pie',
  },
  { key: 'talked_about', label: 'What did you talk about today?' },
  { key: 'how_it_felt',  label: 'How did it go? How did it feel?' },
  // The idea-catcher. "Revisit" was the original wording and it meant three
  // things at once — an idea worth making something of, a feeling worth
  // sitting with, or just "watch this one back". Julia's intent was always
  // the first (Dec 2026), so the copy now says so, and the follow-up gives
  // the idea somewhere to live while it's still fresh. Ticking it also makes
  // the entry findable: /greenhouse/cuttings has an `idea` filter.
  {
    key: 'revisit',
    label: "There's an idea in here I want to come back to",
    type: 'check',
    // Stands alone: display paths render a ticked box as this one line with
    // no label above it, so it has to say what it is by itself. The leaf is
    // the marker, the way the Tending categories carry theirs.
    checkedLabel: "🌿 There's an idea in here",
    followUp: 'revisit_note',
  },
  {
    key: 'revisit_note',
    label: "What's the idea?",
    help: 'Just enough to remember what you meant when you come back to it.',
    dependsOn: 'revisit',
  },
  // Retired Dec 2026 (Julia's call). Past answers still render; the question
  // is no longer asked. See `retired` above.
  {
    key: 'takeaway',
    label: 'Any takeaways you want to remember for later?',
    retired: true,
  },
];

// The questions the form loop renders, in form order. Retired prompts are
// gone, and so are follow-ups — a follow-up IS asked, but its parent check
// renders it, so a form loop that also rendered it would put a second copy
// on the page with a duplicate id.
const ACTIVE_CUTTING_PROMPTS = CUTTING_PROMPTS.filter(p => !p.retired && !p.dependsOn);

// Every prompt the save route is allowed to write — the form's questions
// plus the follow-ups they own. Distinct from `.active` on purpose: the
// route needs to accept `revisit_note`, which `.active` leaves out.
const WRITABLE_CUTTING_PROMPTS = CUTTING_PROMPTS.filter(p => !p.retired);

// Look up one prompt by key. Used where a field has to reach its partner —
// a check finding the follow-up it owns, a follow-up finding its check.
const CUTTING_PROMPT_BY_KEY = CUTTING_PROMPTS.reduce((m, p) => {
  m[p.key] = p;
  return m;
}, Object.create(null));

module.exports = CUTTING_PROMPTS;
module.exports.active   = ACTIVE_CUTTING_PROMPTS;
module.exports.writable = WRITABLE_CUTTING_PROMPTS;
module.exports.byKey    = CUTTING_PROMPT_BY_KEY;

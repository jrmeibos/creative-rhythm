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
  {
    key: 'revisit',
    label: "Something in this recording I'd like to revisit",
    type: 'check',
    checkedLabel: 'Yes — worth coming back to',
  },
  // Retired Dec 2026 (Julia's call). Past answers still render; the question
  // is no longer asked. See `retired` above.
  {
    key: 'takeaway',
    label: 'Any takeaways you want to remember for later?',
    retired: true,
  },
];

// The questions actually asked on the log form, in form order.
const ACTIVE_CUTTING_PROMPTS = CUTTING_PROMPTS.filter(p => !p.retired);

module.exports = CUTTING_PROMPTS;
module.exports.active = ACTIVE_CUTTING_PROMPTS;

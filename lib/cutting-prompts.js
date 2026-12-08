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
// Field types:
//   (none)  — free text. Stored as TEXT, rendered as a textarea.
//   'scale' — an integer min..max. Stored as INTEGER, rendered as a row of
//             tappable numbers with a word at each end. Needs `min`, `max`,
//             `minLabel`, `maxLabel`. Render stored values through the
//             `cuttingValue` helper (app.locals) so "7 / 10" reads the same
//             everywhere a cutting is shown.
//
// Note: the cuttings.reflection_text column still exists in the schema
// (non-destructive removal — see commit history). It's just no longer
// collected or rendered. Legacy rows with reflection_text populated
// won't surface anywhere; that was the explicit decision (test data
// only at removal time).
const CUTTING_PROMPTS = [
  { key: 'talked_about', label: 'What did you talk about today?' },
  { key: 'how_it_felt',  label: 'How did it go? How did it feel?' },
  {
    key: 'ease_rating',
    label: 'How easy was it to record today?',
    type: 'scale',
    min: 1,
    max: 10,
    minLabel: 'Nearly impossible',
    maxLabel: 'Easy as pie',
  },
  { key: 'takeaway',     label: 'Any takeaways you want to remember for later?' },
];

module.exports = CUTTING_PROMPTS;

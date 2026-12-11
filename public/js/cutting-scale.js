/* Scale answers on the "log a recording" form (e.g. "How easy was it to
   record today?", 1-10).

   Three separate pages render this control — the dashboard day-view, the
   calendar backdating form and the "log a missing recording" modal on
   /tending — so reading and clearing live here rather than in each one.

   Listeners are delegated off `document` so they survive the day-view
   fragment being swapped out by a day-nav fetch. */
(function () {
  var GROUP = '[data-cutting-scale]';

  /* Copy every scale answer under `root` into `payload`, keyed by
     data-cutting-key. An untouched scale sends '' — the same "nothing here"
     the textareas send. Returns true if any scale was answered, so callers
     can fold it into their own any-content check. */
  function readCuttingScales(root, payload) {
    var any = false;
    if (!root) return any;
    groupsIn(root).forEach(function (group) {
      var key = group.getAttribute('data-cutting-key');
      if (!key) return;
      var checked = group.querySelector('input[type="radio"]:checked');
      payload[key] = checked ? checked.value : '';
      if (checked) any = true;
    });
    return any;
  }

  /* Every scale group in or under `root`. querySelectorAll never matches the
     element it's called on, so a `root` that is itself a group is added by
     hand — callers pass both whole forms and single groups. */
  function groupsIn(root) {
    var found = Array.prototype.slice.call(root.querySelectorAll(GROUP));
    if (root.matches && root.matches(GROUP)) found.unshift(root);
    return found;
  }

  /* Reset one scale back to unanswered. */
  function clearGroup(group) {
    if (!group) return;
    group.querySelectorAll('input[type="radio"]').forEach(function (input) {
      input.checked = false;
    });
    syncClearBtn(group);
  }

  /* Reset every scale in or under `root` — used when a form is cancelled or
     cleared after a successful save, so the next entry doesn't inherit the
     last one's rating. */
  function clearCuttingScales(root) {
    if (!root) return;
    groupsIn(root).forEach(clearGroup);
  }

  /* The Clear button only exists once there's something to clear. */
  function syncClearBtn(group) {
    var btn = group.querySelector('[data-cutting-scale-clear]');
    if (!btn) return;
    btn.hidden = !group.querySelector('input[type="radio"]:checked');
  }

  document.addEventListener('change', function (ev) {
    var input = ev.target;
    if (!input.matches || !input.matches(GROUP + ' input[type="radio"]')) return;
    syncClearBtn(input.closest(GROUP));
  });

  document.addEventListener('click', function (ev) {
    var btn = ev.target.closest('[data-cutting-scale-clear]');
    if (!btn) return;
    clearCuttingScales(btn.closest(GROUP));
  });

  /* ── Checkbox answers ("something here I'd like to revisit") ────────────
     Same three-forms problem as the scales, so reading and clearing live
     here too. Deliberately NOT folded into readCuttingScales: a ticked box
     is content *about* an entry rather than an entry in itself, so it must
     not make an otherwise-empty form look worth saving. These helpers return
     nothing for that reason — callers can't accidentally count them. */
  var CHECK = '[data-cutting-check]';

  function checksIn(root) {
    var found = Array.prototype.slice.call(root.querySelectorAll(CHECK));
    if (root.matches && root.matches(CHECK)) found.unshift(root);
    return found;
  }

  /* Copy every checkbox under `root` into `payload`, keyed by
     data-cutting-key. Sends '1' or '' — the same "nothing here" the
     textareas and untouched scales send. */
  function readCuttingChecks(root, payload) {
    if (!root) return;
    checksIn(root).forEach(function (box) {
      var key = box.getAttribute('data-cutting-key');
      if (!key) return;
      payload[key] = box.checked ? '1' : '';
    });
  }

  /* Reset every checkbox in or under `root` — used when a form is cancelled
     or cleared after a save, so the next entry doesn't inherit the last
     one's tick. */
  function clearCuttingChecks(root) {
    if (!root) return;
    checksIn(root).forEach(function (box) { box.checked = false; });
  }

  window.readCuttingScales  = readCuttingScales;
  window.clearCuttingScales = clearCuttingScales;
  window.readCuttingChecks  = readCuttingChecks;
  window.clearCuttingChecks = clearCuttingChecks;
})();

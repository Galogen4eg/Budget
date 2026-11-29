# Budget personal layout

## Scope and compatibility
- Personal navigation settings: a separate “Блоки бюджета” card, six configurable blocks. Visibility applies to both devices; ordering is independent and desktop columns can be changed. Keep the financial summary, month selector and member filter reachable. Empty layouts have a recovery action. Reset removes only budget-prefixed configuration entries. Default order and existing account widget preferences remain unchanged. No ledger, category, reserve or Firestore rules changes.
- History: both native selects retain their keyboard and touch behavior, but use an inset, non-interactive chevron. Forced-colors mode retains the native arrow. Geometry checks verify the icon inset, right padding, native appearance and target height.
- Focused layout helper tests were executed in an isolated Node copy: 5/5 passed. Real browser test exercises settings persistence, separate mobile/desktop order, hide/show, column move, reload, all-hidden state, reset, ledger invariance and two independent accounts. Exact-head full CI and actual screenshots required before merge. Physical Android/iOS not yet tested.
- Chart touch issue remains in separate PR #148; this change does not claim to resolve that defect.

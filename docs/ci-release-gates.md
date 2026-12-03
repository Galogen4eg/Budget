# Budget CI — release gate (2026-11-23)

## Root cause documented
A previous PR for mobile plans triggered a red **Budget CI / check** job because `components/SettingsModal.tsx` directly read `result.error` on a Telegram success/failure union. Vite build and source-level regression tests alone did not reject this: Vite transpiles TypeScript without a complete `tsc` diagnostic pass. The current implementation uses `'error' in result` and passes typecheck. A historical red run is not evidence that the latest commit is failing.

The Node.js 20 deprecation warning was from older JavaScript action runtimes, not from the app's configured Node.js version. We upgraded `checkout` and `setup-node` to v5 (Node.js 24 runtimes) and `upload-artifact` to v6.

## What runs while developing

- **Fast profile:** a PR whose verified Git merge diff changes only the four allowlisted CSS files. Run TypeScript, targeted UI and financial/CI regressions, Vite, and ordinary Chromium smoke. The full unit suite and Firestore rules/CRUD are intentionally not run on this profile.
- **Full profile:** any other path, any mixed or unverified diff, and any manual workflow run. This includes TS/TSX, financial logic, authorization, rules, persistence, synchronization, dependencies, and CI itself. The full PR profile retains all five workflows. The existing main-push triggers also retain full coverage for the workflows they already trigger.
- Existing PR workflow/job names stay the same. A skipped heavy job is **not** release evidence, even if GitHub shows that check as green. The selected profile is recorded in the scope job summary.
- `tests/ciWorkflowGuard.test.mjs` and `tests/budgetCiScope.test.mjs` protect the routing and release gates.

`npm install` is retained because this repository has `bun.lock`, not `package-lock.json`; `npm ci` would fail without the npm lockfile. Do not silently switch package managers during a UI or release fix.

## GitHub branch protection (recommended, not a release prerequisite)
Repository owner decision (2026-11-30): GitHub branch protection and rulesets targeting `main` are recommended defense in depth, not mandatory release gates. Absence of branch protection or rulesets alone must not block an otherwise accepted release or require manual owner intervention. The release agent may merge an accepted PR into `main` using its authorized GitHub access without an additional confirmation solely for branch protection. Existing GitHub protections, if configured, must be respected; do not disable or bypass them.

- Keep the pull request workflow and Vercel production deployments triggered only by GitHub merges to `main`.
- Verify all mandatory CI and applicable acceptance gates on the exact candidate revision before merging, even when GitHub does not enforce them as required status checks.
- If branch protection is configured, recommended required checks are **Budget CI / check**, **Budget checks / test-and-build**, and **Budget browser smoke / chromium-smoke**; require PRs and disallow bypasses.
- A missing protection setting is informational only. Missing, failed or cancelled mandatory CI, unaccepted mandatory visual scope, and other open release gates still block release.

A failing / cancelled / missing required check means **do not merge**. A local successful `npm run build` never overrides a red GitHub run. If the branch already merged, treat the GitHub failure as a production follow-up, not proof of a successful release.

## Before each release
For a completed candidate, validate **all five actual jobs** on the exact PR head: Budget CI, Budget checks, browser smoke, Firestore rules, and the authenticated CRUD emulator. Reuse an already passing full-profile PR run; do not start a duplicate. For a fast-profile candidate, run **Budget release validation** once via Actions → Run workflow, selecting the PR branch, and verify that the final `release-gate` and each underlying test job actually passed. Missing, skipped, cancelled, failed, or stale checks block merging. This validation never deploys and never writes production data. If the branch changes, revalidate the new exact head.

Verify **exact PR head SHA** against the passing workflow run and run summary, not against an earlier commit or a preview build. Confirm the Vercel production deployment is `READY`, its `githubCommitSha` matches the actual `main` merge commit, and the production alias points to that deployment. Check browser UI and two-account/financial scenarios separately; CI does not replace user-data end-to-end verification.

Issue: https://github.com/Galogen4eg/Budget/issues/53

## Visual acceptance (Terra v2.1)
For UI changes, reread docs/ui-design-contract.md VA-01–VA-16 before starting and before release. Review all reachable modified screen/dialog/menu/editor/transition states, not just page screenshots. Require measured geometry, contrast, actual before/after screenshot review and functional browser scenarios with synthetic family data, on the exact candidate SHA. Record missing coverage explicitly; do not merge on a red required check or unaccepted visual scope. This is a review requirement, not a claim that CI can judge subjective visual quality.

### Browser geometry precision
The nominal touch target remains 44 × 44 CSS px. For DOMRect/bounding-box measurements, use `tests/touchTargetGeometry.mjs` with a 1/1024 CSS px numerical epsilon (smaller than a Chromium layout unit). Do not use this to accept real shrinking transitions or undersized controls. Regression cases include the observed 43.999996 px floating-point error and actual 43.89/41.72 px undersized targets. Keep checking both dimensions and preserve real interaction tests.

### Per-state acceptance evidence (VA-09–VA-16)
A page passing a smoke test is not acceptance of its reachable dialogs or data classes. Require a traceable matrix of applicable equivalence classes, boundaries, negative cases, decision rules, transitions and selected pairwise combinations, plus measured alignment/contrast, screenshot review and exploratory UX checks. Report missing device/keyboard/zoom/landscape coverage explicitly. Use independently expected synthetic values; never copy real finances into fixtures. Review actual screenshots for the changed SHA, not only artifact generation. Diverse fixtures and browser assertions are mandatory where applicable; pending profiles or unreviewed new screenshots block final acceptance of the affected scope.

For VA-13–VA-16 capture the initial viewport, measure primary content visibility, natural card and empty-state heights, actual hit targets vs painted surfaces, and verify DOM/focus order. Inspect both collapsed and expanded details, normal and long data, and compare the changed layout with the prior SHA. Do not equate absence of overflow with useful density.

### Mobile visual acceptance: independent review and batched execution (2026-12-03)
Use the existing authenticated Playwright/Firebase emulator harness, never production family records. For each changed mobile section capture actual initial viewport and scrolled/interactive states at 320, 360, 390 and 430 CSS px in both themes. Include sparse and populated months, long merchant/category names, large signed amounts, privacy mode and selected dates. Record exact SHA, viewport, fixture, state and artifact path. Inspect images at native scale; artifact existence, source assertions and green CI are not visual acceptance. A separate review pass must assess hierarchy, density, typography, spacing, clipping, hit targets, contrast and consistency; log defects with screenshot evidence and repeat affected scenarios after fixes. Desktop regression and reduced-motion checks remain applicable. Physical Android/iOS coverage must be explicitly distinguished from emulation.
Batch related UI changes on a development branch before opening the release PR. Run focused browser checks for affected sections during development; reuse a passing full run on the final candidate rather than repeatedly triggering the full suite. Existing financial, security and release gates remain unchanged. No merge while required visual evidence is missing or blocking defects remain.

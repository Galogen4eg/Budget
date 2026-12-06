# Budget / Terra — repository instructions

Before working on any UI section or interaction, reread [docs/ui-design-contract.md](docs/ui-design-contract.md), particularly VA-01–VA-16, and [docs/ci-release-gates.md](docs/ci-release-gates.md). Apply the project AI DevKit / Superpowers methodology and Motion guidance when available. Start with current sources, use focused tests, preserve existing architecture, financial correctness and two-user shared family data. Review the entire user journey including all windows, menus, editor states and transitions. Use actual screenshots and measured geometry, not only source assertions. Do not merge a PR with red or unverified required checks or missing visual acceptance. Use Git for deployment and verify the production SHA/alias. Never test with production data. Calendar is for plans and events only. Report incomplete coverage and decisions explicitly.

Apply equivalence classes, boundaries, decision tables, state transitions, representative pairwise combinations, negative and exploratory testing to every reachable screen, dialog, menu, editor and state; document actual evidence and missing checks. Require independently expected financial values, measured layout/contrast and human visual review; green CI alone is not UX acceptance.

For every section and reachable window, review first-screen information density, task priority, painted button size vs touch target and composition under diverse content (VA-13–VA-16). Keep DOM reading order consistent with visible order.

Use varied deterministic synthetic data profiles, not just one large ledger, for visual acceptance. Document representative combinations and explicitly report missing coverage.

## BL → QA impact handoff (mandatory before DEV/QA)

BL identifies direct behavior, affected user journeys, invariants and possible collateral regressions; DEV reconciles actual touched paths. QA reviews the handoff independently against the diff and expands scope where necessary. For narrowly scoped local UI PRs, generate `.qa/navigation-impact.json` using the contract in docs/ci-release-gates.md and the conservative map in scripts/navigationImpact.mjs. Never use focused coverage for unknown/shared dependencies or semantic/data/security changes. Record expected and actual scenario evidence. Full release validation remains mandatory; no production write for tests.

## Version and release depth
BL and ARCH classify the accumulated product changes and risks in `.qa/release-plan.json`. Explicitly distinguish infrastructure (no product release, no bump), development (candidate work, no bump) and product (actual release, one SemVer bump). DEV reconciles actual diff; never bump for CI, tests, individual commits or retries. Use the higher size and risk, QA can widen. Focused patch/local, related minor/related, full major/systemic/unknown. Infrastructure changes to acceptance gates require full QA without a version bump. See docs/ci-release-gates.md. Record actual product releases only after exact version, merge SHA, and live deployment are verified; intermediate deployment and test revisions are not product releases.

## Visual acceptance, not only geometry
For every changed UI journey compare actual current-revision screenshots at representative widths, themes and content states against VA-13–16 and VA-28. BL/ARCH supply direct and related effects, UI-LEAD chooses meaningful measurable density targets, QA verifies rendered geometry and actual screenshots before publication. Green automated checks are not subjective visual sign-off. Do not invent universal occupancy percentages or remove meaningful states for compactness. Explicitly record unreviewed screens/states, and reject known density regressions.

#!/usr/bin/env bash
# Run in the existing Chromium smoke job after the standard cases.
# All tests use synthetic local demo/controlled fixtures and loopback only.
set -eu
export CI=true
root="${BUDGET_NATIVE_EVIDENCE_ROOT:-artifacts/budget-browser/native-budget}"
mkdir -p "$root"
: > "$root/summary.txt"
scripts=(
  budgetPrivacyLimitBrowser
  overviewDailyPrivacyBrowser
  transactionPeriodSelectionBrowser
  bulkTransactionDeleteBrowser
  bulkDuplicatePendingBrowser
  mandatoryPaymentTotalsBrowser
  futureManualPaymentBrowser
  budgetHistoryDateBrowser
  futureBookedPresentationBrowser
  operationsLedgerFeedScopeBrowser
  operationsCatalogReturnBrowser
  operationsAlfaAmbiguousBrowser
)
failed=0
for script in "${scripts[@]}"; do
  evidence="$root/$script"
  mkdir -p "$evidence"
  echo "::group::$script"
  # A hung browser/server is terminated as a process group; bounded fallback
  # SIGKILL also covers crashes before the script's normal finally cleanup.
  if (
    set -o pipefail
    timeout --signal=TERM --kill-after=15s 180s env \
      PILOT_EVIDENCE="$evidence" BUDGET_HISTORY_DATE_EVIDENCE="$evidence" BUDGET_FUTURE_EVIDENCE="$evidence" QA_EVIDENCE="$evidence" OPS_FEED_EVIDENCE="$evidence" OPS_CATALOG_EVIDENCE="$evidence" \
      node "tests/$script.mjs" 2>&1 | tee "$evidence/run.log"
  ); then
    outcome=PASS
  else
    outcome=FAIL
    failed=1
  fi
  printf '%s %s\n' "$outcome" "$script" | tee -a "$root/summary.txt"
  if [[ -n "${GITHUB_STEP_SUMMARY:-}" ]]; then printf '%s — %s\n' "$outcome" "$script" >> "$GITHUB_STEP_SUMMARY"; fi
  echo '::endgroup::'
done
exit "$failed"

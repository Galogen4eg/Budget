import { cents } from './budgetFinancialMath.ts';

// Presentation only: does not update a goal, account balance or ledger.
export function savingsGoalProgress(targetAmount: number, currentAmount: number) {
  if (!Number.isFinite(targetAmount) || !Number.isFinite(currentAmount) || currentAmount < 0) return null;
  const target = cents(targetAmount), current = cents(currentAmount);
  if (!Number.isSafeInteger(target) || !Number.isSafeInteger(current) || target <= 0) return null;
  const complete = current >= target;
  const percent = complete ? 100 : current / target * 100;
  const displayPercent = complete ? 100 : Math.min(99, Math.floor(percent));
  return { percent, displayPercent, complete, remainingCents: Math.max(0, target - current) };
}

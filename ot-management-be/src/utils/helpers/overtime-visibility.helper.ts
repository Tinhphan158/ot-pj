/**
 * Accounts that may not see other people's Saturday and Sunday overtime. Their
 * own weekend entries stay visible to them.
 */
const WEEKEND_OVERTIME_HIDDEN_FROM: ReadonlySet<string> = new Set(['minhpq@v-takeuchi.vn']);

/** Whether a date-only value is a Saturday or Sunday, public holiday or not. */
export function isWeekend(date: Date): boolean {
  const dow = date.getUTCDay();
  return dow === 0 || dow === 6;
}

export function isWeekendOvertimeHiddenFrom(viewer: { email: string }): boolean {
  return WEEKEND_OVERTIME_HIDDEN_FROM.has(viewer.email.trim().toLowerCase());
}

export function canSeeOvertime(
  viewer: { id: string; email: string },
  overtime: { userId: string; date: Date },
): boolean {
  return overtime.userId === viewer.id || !isWeekend(overtime.date) || !isWeekendOvertimeHiddenFrom(viewer);
}

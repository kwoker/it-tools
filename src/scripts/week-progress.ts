export function weekProgress(weekday: number, secondsToday: number): number {
  // Date.getDay() 从周日开始编号，这里的进度从周一开始。
  const daysSinceMonday = (weekday + 6) % 7;
  const elapsedDays = daysSinceMonday + secondsToday / 86_400;
  return Math.round(elapsedDays / 7 * 100);
}

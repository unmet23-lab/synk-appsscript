export const KST_OFFSET_MS = 9 * 3600 * 1000;

export function formatKstDate(epochMs = Date.now()) {
  return new Date(epochMs + KST_OFFSET_MS).toISOString().slice(0, 10);
}

export function kstDayOfWeek(epochMs = Date.now()) {
  return new Date(epochMs + KST_OFFSET_MS).getUTCDay();
}

export function kstWindowStartDate(epochMs, days = 14) {
  return formatKstDate(epochMs - (days - 1) * 86400_000);
}

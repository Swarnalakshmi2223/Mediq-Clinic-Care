export const CLINIC_TIMEZONE = 'Asia/Kolkata';

export function getClinicTodayDate(now = new Date()): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: CLINIC_TIMEZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(now);
  const y = parts.find((p) => p.type === 'year')?.value;
  const m = parts.find((p) => p.type === 'month')?.value;
  const d = parts.find((p) => p.type === 'day')?.value;
  return `${y}-${m}-${d}`;
}

export function getUpcomingClinicDates(days = 7): Array<{
  dateStr: string;
  shortLabel: string;
}> {
  const result: Array<{ dateStr: string; shortLabel: string }> = [];
  const base = new Date();
  for (let i = 0; i < days; i++) {
    const d = new Date(base.getTime() + i * 24 * 60 * 60 * 1000);
    const dateStr = getClinicTodayDate(d);
    const shortLabel =
      i === 0
        ? 'Today'
        : i === 1
          ? 'Tomorrow'
          : d.toLocaleDateString('en-US', {
              weekday: 'short',
              month: 'short',
              day: 'numeric',
              timeZone: CLINIC_TIMEZONE,
            });
    result.push({ dateStr, shortLabel });
  }
  return result;
}

export function formatClinicTime(isoOrDate: string | Date): string {
  const dt = typeof isoOrDate === 'string' ? new Date(isoOrDate) : isoOrDate;
  if (Number.isNaN(dt.getTime())) return '—';
  return dt.toLocaleTimeString('en-US', {
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
    timeZone: CLINIC_TIMEZONE,
  });
}

export function normalizeExpoPath(href: string): string {
  const clean = href.replace(/\/\([^)]+\)/g, '');
  return clean || '/';
}

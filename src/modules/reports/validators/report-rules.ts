import { BadRequestException } from '@nestjs/common';
import { colomboDay } from '../../products/services/availability.js';

const DAY = 86_400_000;
/** Days in Sri Lanka. Both are included. Without dates: the last 30 days. */
export function period(from?: string, to?: string, now = new Date()) {
  const end = to ?? colomboDay(now);
  const start = from ?? new Date(Date.parse(end) - 29 * DAY).toISOString().slice(0, 10);
  if (start > end) throw new BadRequestException({ code: 'DATES', message: 'The first day must be before the last day.' });
  if (Date.parse(end) - Date.parse(start) > 2 * 366 * DAY) throw new BadRequestException({ code: 'DATES', message: 'Choose 2 years or less.' });
  return { from: start, to: end };
}
export const percent = (part: number, all: number) => (all ? Math.round((part / all) * 1000) / 10 : 0);

const NUMBER = /^-?\d+(\.\d+)?$/;
function cell(v: unknown) {
  let s = v == null ? '' : String(v);
  // A name such as "=HYPERLINK(…)" would run as a formula in Excel.
  if (/^[\s]*[=+\-@\t\r]/.test(s) && !NUMBER.test(s)) s = `'${s}`;
  return /[",\r\n]/.test(s) ? `"${s.replaceAll('"', '""')}"` : s;
}
/** The first letter tells Excel that Sinhala and Tamil letters may come. */
export const toCsv = (head: string[], rows: unknown[][]) => `\uFEFF${[head, ...rows].map((r) => r.map(cell).join(',')).join('\r\n')}\r\n`;

/*
 * ISO 8601 values of the data model, and the zone-less values native date and time inputs take.
 */

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const TIME = /^(\d{2}:\d{2})(?::(\d{2})(?:[.,]\d+)?)?(?:Z|[+-]\d{2}:?\d{2})?$/i;
const DATE_TIME = /^(\d{4}-\d{2}-\d{2})[T ](\d{2}:\d{2})(?::\d{2}(?:[.,]\d+)?)?(Z|[+-]\d{2}:?\d{2})?$/i;

export type DateTimeKind = 'date' | 'time' | 'datetime-local';

const pad = (n: number, width = 2) => String(Math.abs(n)).padStart(width, '0');

const localDate = (d: Date) => `${pad(d.getFullYear(), 4)}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const localTime = (d: Date) => `${pad(d.getHours())}:${pad(d.getMinutes())}`;

/** The ISO 8601 value as a native input of this kind takes it, in the reader's time zone; '' when it has no such part. */
export function toNativeValue(iso: string, kind: DateTimeKind): string {
  const raw = iso.trim();
  const full = DATE_TIME.exec(raw);
  if (full) {
    let [, date, time] = full;
    if (full[3]) {
      const at = new Date(raw.replace(' ', 'T').replace(',', '.').replace(/([+-]\d{2})(\d{2})$/, '$1:$2'));
      if (Number.isNaN(at.getTime())) return '';
      date = localDate(at);
      time = localTime(at);
    }
    return kind === 'date' ? date : kind === 'time' ? time : `${date}T${time}`;
  }
  if (DATE.test(raw)) return kind === 'date' ? raw : kind === 'datetime-local' ? `${raw}T00:00` : '';
  const time = TIME.exec(raw);
  return time && kind === 'time' ? time[1] : '';
}

/**
 * What an input's value is written back as. A date and a time are ISO 8601 as they are. A date with a time gets the
 * reader's UTC offset, so the agent knows which moment is meant, unless `previous` had no zone: then neither does this.
 */
export function fromNativeValue(value: string, kind: DateTimeKind, previous: string): string {
  if (!value || kind !== 'datetime-local') return value;
  const withSeconds = /T\d{2}:\d{2}$/.test(value) ? `${value}:00` : value;
  const before = DATE_TIME.exec(previous.trim());
  if (before && !before[3]) return withSeconds;
  const at = new Date(withSeconds);
  if (Number.isNaN(at.getTime())) return value;
  const offset = -at.getTimezoneOffset();
  return `${withSeconds}${offset < 0 ? '-' : '+'}${pad(Math.trunc(offset / 60))}:${pad(offset % 60)}`;
}

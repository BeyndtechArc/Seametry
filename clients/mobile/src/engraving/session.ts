// The US market day in New York time, read from the phone's clock. The tide on
// Today follows it. The holiday list covers 2027 and needs its next year added
// before 2028; early closes are not modelled.
export type Session = "shut" | "night" | "rising" | "open" | "falling";

const clock = new Intl.DateTimeFormat("en-US", {
  timeZone: "America/New_York", weekday: "short", hour: "numeric", minute: "numeric", hourCycle: "h23", month: "numeric", day: "numeric",
});
/** NYSE full-day closures from 25 December 2026 to the end of 2027. */
const holidays = new Set(["12/25", "1/1", "1/18", "2/15", "3/26", "5/31", "6/18", "7/5", "9/6", "11/25", "12/24"]);

export function sessionAt(at: Date): Session {
  const part = Object.fromEntries(clock.formatToParts(at).map(({ type, value }) => [type, value]));
  const minute = Number(part.hour) * 60 + Number(part.minute);
  const weekend = part.weekday === "Sat" || (part.weekday === "Sun" && minute < 1200) || (part.weekday === "Fri" && minute >= 1200);
  if (weekend || holidays.has(`${part.month}/${part.day}`)) return "shut";
  if (part.weekday === "Sun") return "night";
  if (minute >= 570 && minute < 960) return "open";
  if (minute >= 240 && minute < 570) return "rising";
  return minute >= 960 && minute < 1200 ? "falling" : "night";
}

/** Sample levels, in powers of ten above the overnight reading. */
const level: Record<Session, number> = { shut: -0.301, night: 0, rising: 0.3, open: 1, falling: 0.4 };

export const waterName: Record<Session, string> = { shut: "Low water", night: "Low water", rising: "Rising", open: "High water", falling: "Falling" };
export const waterReason: Record<Session, string> = {
  shut: "US markets are shut. Little can move at once.",
  night: "Overnight. Less can move at once.",
  rising: "Before the US open. Room is returning.",
  open: "US markets are open. The most can move.",
  falling: "After the US close. Room is shrinking.",
};

const HOUR = 3_600_000;
export const hoursFrom = (from: Date, hours: number) => new Date(from.getTime() + hours * HOUR);

/** The tide over the hours ahead, one reading per quarter hour, eased over two hours so it turns rather than steps. */
export function tideTable(from: Date) {
  const kept = new Map<number, number>();
  return (hours: number) => {
    const key = Math.round(hours * 4);
    const known = kept.get(key);
    if (known !== undefined) return known;
    let sum = 0;
    for (let i = -4; i <= 4; i += 1) sum += level[sessionAt(hoursFrom(from, key / 4 + i * 0.25))];
    kept.set(key, sum / 9);
    return sum / 9;
  };
}

/** The next quarter hour the US market is open. It is never more than six days away. */
export function nextOpen(from: Date) {
  const quarter = HOUR / 4;
  const first = Math.ceil(from.getTime() / quarter) * quarter;
  for (let i = 0; i < 24 * 4 * 6; i += 1) {
    const at = new Date(first + i * quarter);
    if (sessionAt(at) === "open") return at;
  }
  throw new Error(`No US market session found within six days of ${from.toISOString()}. Check the holiday list in session.ts.`);
}

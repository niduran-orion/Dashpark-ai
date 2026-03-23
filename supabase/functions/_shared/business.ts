const TZ = "America/Santiago";
const formatter = new Intl.DateTimeFormat("en-CA", {
  timeZone: TZ,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  weekday: "short",
});

export function companyDateParts(date = new Date()) {
  const parts = formatter.formatToParts(date);
  const lookup = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  return {
    isoDate: `${lookup.year}-${lookup.month}-${lookup.day}`,
    weekday: lookup.weekday,
  };
}

export function isBusinessDay(date: Date) {
  const weekday = companyDateParts(date).weekday;
  return weekday !== "Sat" && weekday !== "Sun";
}

export function addDays(date: Date, days: number) {
  const next = new Date(date);
  next.setUTCDate(next.getUTCDate() + days);
  return next;
}

export function bookingWindowDates(anchor = new Date(), futureBusinessDays = 2) {
  const dates: string[] = [];
  let current = new Date(anchor);
  while (dates.length < futureBusinessDays + 1) {
    if (isBusinessDay(current)) {
      dates.push(companyDateParts(current).isoDate);
    }
    current = addDays(current, 1);
  }
  return dates;
}

export function nextBusinessDay(anchor = new Date()) {
  const dates = bookingWindowDates(anchor, 1);
  return dates[1] ?? dates[0];
}

export function companyNowIso() {
  const { isoDate } = companyDateParts(new Date());
  return isoDate;
}

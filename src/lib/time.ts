import { appConfig } from "@/lib/config";
import { TIME_BLOCKS, type TimeBlock } from "@/lib/types";

export function getTodayInTimeZone(timeZone: string = appConfig.timeZone): string {
  const formatter = new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  });
  const parts = formatter.formatToParts(new Date());
  const year = parts.find((part) => part.type === "year")?.value ?? "0000";
  const month = parts.find((part) => part.type === "month")?.value ?? "01";
  const day = parts.find((part) => part.type === "day")?.value ?? "01";
  return `${year}-${month}-${day}`;
}

export function formatDateLabel(date: string): string {
  const parsed = parseIsoDate(date);
  return new Intl.DateTimeFormat("es-CL", {
    timeZone: "UTC",
    weekday: "short",
    day: "2-digit",
    month: "short",
  }).format(parsed);
}

export function formatLongDate(date: string): string {
  const parsed = parseIsoDate(date);
  return new Intl.DateTimeFormat("es-CL", {
    timeZone: "UTC",
    weekday: "long",
    day: "2-digit",
    month: "long",
    year: "numeric",
  }).format(parsed);
}

export function formatTimeBlock(block: TimeBlock): string {
  return block;
}

export function addDays(date: string, amount: number): string {
  const parsed = parseIsoDate(date);
  parsed.setUTCDate(parsed.getUTCDate() + amount);
  return toIsoDate(parsed);
}

export function isWeekend(date: string): boolean {
  const day = parseIsoDate(date).getUTCDay();
  return day === 0 || day === 6;
}

export function getNextBusinessDays(startDate: string, count: number): string[] {
  const dates: string[] = [];
  let cursor = startDate;

  while (dates.length < count) {
    if (!isWeekend(cursor)) {
      dates.push(cursor);
    }
    cursor = addDays(cursor, 1);
  }

  return dates;
}

export function getBoardDates(count = 3): string[] {
  return getNextBusinessDays(getTodayInTimeZone(), count);
}

export function isSameOrAfter(dateA: string, dateB: string): boolean {
  return parseIsoDate(dateA).getTime() >= parseIsoDate(dateB).getTime();
}

export function isAfter(dateA: string, dateB: string): boolean {
  return parseIsoDate(dateA).getTime() > parseIsoDate(dateB).getTime();
}

export function isSameDate(dateA: string, dateB: string): boolean {
  return dateA === dateB;
}

export function parseIsoDate(date: string): Date {
  return new Date(`${date}T00:00:00.000Z`);
}

export function toIsoDate(date: Date): string {
  return date.toISOString().slice(0, 10);
}

export function getTimeBlockWindow(block: TimeBlock): { startsAt: string; endsAt: string } {
  if (block === "AM") {
    return { startsAt: "09:00", endsAt: "13:00" };
  }

  return { startsAt: "14:00", endsAt: "18:00" };
}

export function getReadableTimeBlockWindow(block: TimeBlock): string {
  const window = getTimeBlockWindow(block);
  return `${window.startsAt}-${window.endsAt}`;
}

export function getCurrentLocalTime(timeZone: string = appConfig.timeZone): string {
  return new Intl.DateTimeFormat("en-GB", {
    timeZone,
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(new Date());
}

export function isCheckinWindowOpen(date: string, block: TimeBlock, timeZone: string = appConfig.timeZone): boolean {
  if (!isSameDate(date, getTodayInTimeZone(timeZone))) {
    return false;
  }

  const currentTime = getCurrentLocalTime(timeZone);
  const window = getTimeBlockWindow(block);
  return currentTime >= window.startsAt && currentTime <= window.endsAt;
}

export function getDeadlineLabel(block: TimeBlock): string {
  return block === "AM" ? "13:00" : "18:00";
}

export function isAllowedBoardDate(date: string): boolean {
  const horizon = getBoardDates(3);
  return horizon.includes(date);
}

export function isValidBusinessDate(date: string): boolean {
  return !isWeekend(date);
}

export function hasSelectedBlocks(blocks: TimeBlock[]): boolean {
  return blocks.length > 0 && new Set(blocks).size === blocks.length && blocks.every((block) => TIME_BLOCKS.includes(block));
}

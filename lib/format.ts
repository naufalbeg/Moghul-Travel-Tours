import { INTL_LOCALE, type Locale } from "@/lib/i18n/config";

const ringgit = new Intl.NumberFormat("en-MY", { maximumFractionDigits: 0 });
const ringgitAndSen = new Intl.NumberFormat("en-MY", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/**
 * 9800 → "RM 9,800", 1234.5 → "RM 1,234.50". Accepts Prisma Decimals. The space is a non-breaking
 * one, so a price never splits across two lines ("RM" / "9,800").
 */
export function formatPrice(value: number | { toString(): string }) {
  const amount = Number(value.toString());
  return `RM\u00a0${(Number.isInteger(amount) ? ringgit : ringgitAndSen).format(amount)}`;
}

/**
 * Formats a calendar date (Postgres DATE, stored as UTC midnight) as
 * "14 Mar 2027" ("14 Mac 2027" in Malay) without shifting it across time
 * zones. The admin portal uses English.
 */
export function formatDate(date: Date, options: Intl.DateTimeFormatOptions = {}, locale: Locale = "en") {
  return date.toLocaleDateString(INTL_LOCALE[locale], {
    day: "2-digit",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
    ...options,
  });
}

/**
 * A trip's dates from its departure and length: "11–21 Sep 2027". Just the
 * departure date when the length isn't known.
 */
export function formatTripDates(departure: Date, days: number | null, locale: Locale = "en") {
  if (!days || days < 2) return formatDate(departure, {}, locale);
  const end = new Date(departure.getTime() + (days - 1) * 86_400_000);
  return new Intl.DateTimeFormat(INTL_LOCALE[locale], {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  }).formatRange(departure, end);
}

/** Today's calendar date in Malaysia, as UTC midnight (comparable to DATE columns). */
export function todayInMalaysia() {
  const ymd = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kuala_Lumpur" }).format(
    new Date(),
  );
  return new Date(`${ymd}T00:00:00Z`);
}

/** "Nurul Huda binti Rahman" → "NH" (skips bin/binti). */
export function initials(name: string) {
  const words = name.split(/\s+/).filter((w) => w && !/^(bin|binti|bte|bt|a\/l|a\/p)$/i.test(w));
  return ((words[0]?.[0] ?? "") + (words[1]?.[0] ?? "")).toUpperCase();
}

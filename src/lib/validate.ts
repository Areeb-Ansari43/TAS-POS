import { z } from "zod";

/** Shared form helpers: trimmed values, UK postcodes, phones, friendly DB errors. */

export type ActionResult<T = undefined> = {
  ok?: boolean;
  error?: string;
  fieldErrors?: Record<string, string>;
  data?: T;
  savedAt?: number;
} | null;

export const blank = (v: FormDataEntryValue | null | undefined) => {
  const s = typeof v === "string" ? v.trim() : "";
  return s === "" ? null : s;
};

const UK_POSTCODE = /^[A-Z]{1,2}\d[A-Z\d]?\s?\d[A-Z]{2}$/;

export function checkPostcode(raw: string | null): { value: string | null; error?: string } {
  if (!raw) return { value: null };
  const c = raw.toUpperCase().replace(/\s+/g, "");
  if (!UK_POSTCODE.test(c)) return { value: raw, error: "Enter a UK postcode, e.g. B12 0AA." };
  return { value: `${c.slice(0, -3)} ${c.slice(-3)}` };
}

export function checkEmail(raw: string | null): { value: string | null; error?: string } {
  if (!raw) return { value: null };
  const v = raw.toLowerCase();
  return z.string().email().safeParse(v).success ? { value: v } : { value: raw, error: "That email address doesn't look right." };
}

/** Accepts UK numbers in any common format; stores them tidily (07700 900123, 0121 496 0000, +44 ...). */
export function checkPhone(raw: string | null): { value: string | null; error?: string } {
  if (!raw) return { value: null };
  const digits = raw.replace(/[^\d+]/g, "");
  if (!/^\+?\d{10,15}$/.test(digits)) return { value: raw, error: "That phone number doesn't look right." };
  let d = digits.startsWith("+44") ? `0${digits.slice(3)}` : digits;
  if (/^0\d{10}$/.test(d)) {
    if (d.startsWith("07")) d = `${d.slice(0, 5)} ${d.slice(5)}`;
    else if (/^0(1\d1|11\d)/.test(d)) d = `${d.slice(0, 4)} ${d.slice(4, 7)} ${d.slice(7)}`;
    else if (d.startsWith("02")) d = `${d.slice(0, 3)} ${d.slice(3, 7)} ${d.slice(7)}`;
    else d = `${d.slice(0, 5)} ${d.slice(5)}`;
    return { value: d };
  }
  return { value: digits };
}

export function checkInt(raw: string | null, label: string, min: number, max: number): { value: number | null; error?: string } {
  if (!raw) return { value: null };
  const n = Number(raw.replace(/[,\s]/g, ""));
  if (!Number.isInteger(n) || n < min || n > max) return { value: null, error: `Enter a valid ${label}.` };
  return { value: n };
}

/** Turns a Postgres/PostgREST error into something a person can act on. */
export function friendlyDbError(e: { message?: string; code?: string } | null | undefined, fallback = "Something went wrong saving that. Try again."): string {
  if (!e) return fallback;
  if (e.code === "P0001" && e.message) return e.message.endsWith(".") ? e.message : `${e.message}.`;
  if (e.code === "23505") return "That's already on record.";
  if (e.code === "42501") return "You don't have permission to do that. Try signing in again.";
  if (e.code === "23514") return "Some of the details aren't valid. Check them and try again.";
  return fallback;
}

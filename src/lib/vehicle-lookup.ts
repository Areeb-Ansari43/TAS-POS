import "server-only";
import { env } from "@/lib/env";
import { normaliseReg } from "@/lib/reg";
import type { MotTest, SourceResult, VehicleLookup } from "@/lib/vehicle-lookup-types";

export type { MotTest, SourceResult, VehicleLookup };

/**
 * Official UK vehicle lookups, both optional and both free:
 *  - DVLA Vehicle Enquiry Service: POST {registrationNumber} with an x-api-key header.
 *    Gives make, colour, year, engine size, fuel, tax and MOT status.
 *  - DVSA MOT History API: OAuth2 client credentials, then GET /registration/{reg}
 *    with Authorization: Bearer + X-API-Key. Gives model and every MOT with mileage.
 * Every field is treated as optional; anything missing is typed in by staff.
 */

const TIMEOUT_MS = 8000;

const str = (v: unknown): string | null => (typeof v === "string" && v.trim() ? v.trim() : null);
const num = (v: unknown): number | null => {
  const n = typeof v === "number" ? v : typeof v === "string" && v.trim() ? Number(v) : NaN;
  return Number.isFinite(n) ? n : null;
};
const date = (v: unknown): string | null => {
  const s = str(v);
  if (!s) return null;
  const m = s.match(/^(\d{4})[-.](\d{2})[-.](\d{2})/);
  return m ? `${m[1]}-${m[2]}-${m[3]}` : null;
};

/** "FORD" -> "Ford", "LAND ROVER" -> "Land Rover", keeps short acronyms like "BMW", "MG". */
export function titleCase(s: string | null): string | null {
  if (!s) return s;
  return s
    .toLowerCase()
    .split(/(\s+|-)/)
    .map((w) => (/^(bmw|mg|vw|ds|gmc|ldv|amg|gt|gti|tdi|tsi|ev|phev|hev)$/i.test(w) ? w.toUpperCase() : w.charAt(0).toUpperCase() + w.slice(1)))
    .join("");
}

async function dvlaLookup(reg: string): Promise<{ result: SourceResult; data?: Record<string, unknown> }> {
  const { key, url } = env.dvla;
  if (!key) return { result: "not_configured" };
  try {
    const res = await fetch(url, {
      method: "POST",
      headers: { "x-api-key": key, "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify({ registrationNumber: reg }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
      cache: "no-store",
    });
    if (res.status === 404) return { result: "not_found" };
    if (!res.ok) {
      console.error("[lookup] DVLA", res.status, (await res.text()).slice(0, 300));
      return { result: "error" };
    }
    return { result: "ok", data: (await res.json()) as Record<string, unknown> };
  } catch (e) {
    console.error("[lookup] DVLA request failed", e);
    return { result: "error" };
  }
}

let motToken: { value: string; expiresAt: number } | null = null;

async function getMotToken(): Promise<string | null> {
  const m = env.mot;
  if (!m.configured) return null;
  if (motToken && motToken.expiresAt > Date.now() + 60_000) return motToken.value;
  const res = await fetch(m.tokenUrl!, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "client_credentials",
      client_id: m.clientId!,
      client_secret: m.clientSecret!,
      scope: m.scope,
    }),
    signal: AbortSignal.timeout(TIMEOUT_MS),
    cache: "no-store",
  });
  if (!res.ok) {
    console.error("[lookup] MOT token", res.status, (await res.text()).slice(0, 300));
    return null;
  }
  const body = (await res.json()) as { access_token?: string; expires_in?: number };
  if (!body.access_token) return null;
  motToken = { value: body.access_token, expiresAt: Date.now() + (body.expires_in ?? 3600) * 1000 };
  return motToken.value;
}

async function motLookup(reg: string): Promise<{ result: SourceResult; data?: Record<string, unknown> }> {
  const m = env.mot;
  if (!m.configured) return { result: "not_configured" };
  try {
    const token = await getMotToken();
    if (!token) return { result: "error" };
    const res = await fetch(`${m.url}/registration/${encodeURIComponent(reg)}`, {
      headers: { Authorization: `Bearer ${token}`, "X-API-Key": m.apiKey!, Accept: "application/json" },
      signal: AbortSignal.timeout(TIMEOUT_MS),
      cache: "no-store",
    });
    if (res.status === 404) return { result: "not_found" };
    if (res.status === 401) motToken = null;
    if (!res.ok) {
      console.error("[lookup] MOT", res.status, (await res.text()).slice(0, 300));
      return { result: "error" };
    }
    const body = (await res.json()) as unknown;
    const data = Array.isArray(body) ? body[0] : body; // older versions returned an array
    return { result: "ok", data: (data ?? {}) as Record<string, unknown> };
  } catch (e) {
    console.error("[lookup] MOT request failed", e);
    return { result: "error" };
  }
}

function parseMotTests(raw: unknown): MotTest[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .map((t: Record<string, unknown>) => {
      const unitRaw = (str(t.odometerUnit) ?? "").toLowerCase();
      const defectsRaw = Array.isArray(t.defects) ? t.defects : Array.isArray(t.rfrAndComments) ? t.rfrAndComments : [];
      return {
        date: date(t.completedDate),
        result: str(t.testResult),
        expiry: date(t.expiryDate),
        mileage: str(t.odometerResultType) && str(t.odometerResultType) !== "READ" ? null : num(t.odometerValue),
        unit: unitRaw.startsWith("k") ? ("km" as const) : unitRaw.startsWith("m") ? ("mi" as const) : null,
        testNumber: str(t.motTestNumber),
        defects: (defectsRaw as Record<string, unknown>[])
          .map((d) => ({ text: str(d.text) ?? "", type: str(d.type), dangerous: d.dangerous === true }))
          .filter((d) => d.text),
      };
    })
    .sort((a, b) => (b.date ?? "").localeCompare(a.date ?? ""))
    .slice(0, 30);
}

export async function lookupVehicle(input: string): Promise<VehicleLookup> {
  const reg = normaliseReg(input);
  const [dvla, mot] = await Promise.all([dvlaLookup(reg), motLookup(reg)]);
  const d = dvla.data ?? {};
  const m = mot.data ?? {};
  const motTests = parseMotTests(m.motTests);
  const firstReg = str(d.monthOfFirstRegistration) ?? date(m.firstUsedDate)?.slice(0, 7) ?? date(m.registrationDate)?.slice(0, 7) ?? null;
  const latestWithMileage = motTests.find((t) => t.mileage !== null);

  let message: string | null = null;
  if (dvla.result === "not_configured" && mot.result === "not_configured") {
    message = "Vehicle lookup isn't set up yet. Type the details in.";
  } else if (dvla.result === "not_found" && (mot.result === "not_found" || mot.result === "not_configured")) {
    message = "No vehicle found with that registration. Check it, or type the details in.";
  } else if (dvla.result === "error" || mot.result === "error") {
    message =
      dvla.result === "ok" || mot.result === "ok"
        ? "Some details couldn't be fetched. Check and fill in the rest."
        : "The vehicle lookup isn't responding right now. Type the details in.";
  }

  return {
    reg,
    make: titleCase(str(d.make) ?? str(m.make)),
    model: titleCase(str(m.model)),
    colour: titleCase(str(d.colour) ?? str(m.primaryColour)),
    year: num(d.yearOfManufacture) ?? num(date(m.manufactureDate)?.slice(0, 4)) ?? null,
    fuelType: titleCase(str(d.fuelType) ?? str(m.fuelType)),
    engineCc: num(d.engineCapacity) ?? num(m.engineSize),
    firstRegistered: firstReg && /^\d{4}-\d{2}$/.test(firstReg) ? firstReg : null,
    taxStatus: str(d.taxStatus),
    taxDueDate: date(d.taxDueDate),
    motStatus: str(d.motStatus),
    motExpiryDate: date(d.motExpiryDate) ?? motTests[0]?.expiry ?? date(m.motTestDueDate),
    motTests,
    lastMileage: latestWithMileage ? (latestWithMileage.unit === "km" ? Math.round(latestWithMileage.mileage! / 1.609344) : latestWithMileage.mileage) : null,
    sources: { dvla: dvla.result, mot: mot.result },
    message,
  };
}

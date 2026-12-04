/** Shapes returned by the vehicle lookup (safe to import in client components). */
export type MotTest = {
  date: string | null;
  result: string | null;
  expiry: string | null;
  mileage: number | null;
  unit: "mi" | "km" | null;
  testNumber: string | null;
  defects: { text: string; type: string | null; dangerous: boolean }[];
};

export type SourceResult = "ok" | "not_found" | "not_configured" | "error";

export type VehicleLookup = {
  reg: string;
  make: string | null;
  model: string | null;
  colour: string | null;
  year: number | null;
  fuelType: string | null;
  engineCc: number | null;
  firstRegistered: string | null; // YYYY-MM
  taxStatus: string | null;
  taxDueDate: string | null; // YYYY-MM-DD
  motStatus: string | null;
  motExpiryDate: string | null; // YYYY-MM-DD
  motTests: MotTest[];
  lastMileage: number | null;
  sources: { dvla: SourceResult; mot: SourceResult };
  message: string | null;
};


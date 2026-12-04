"use client";

import { createBrowserClient } from "@supabase/ssr";

/** Browser client (used for Realtime later). Only the public anon key ships to the browser. */
export function createClient() {
  return createBrowserClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
  );
}

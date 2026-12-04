import type { Metadata } from "next";
import { Suspense } from "react";
import { redirect } from "next/navigation";
import { StepIndicator } from "@/components/auth/step-indicator";
import { Skeleton } from "@/components/ui/skeleton";
import { getClaims } from "@/lib/auth/session";
import { createAdminClient } from "@/lib/supabase/admin";
import { CODE_TTL_MINUTES, CODE_RESEND_COOLDOWN_SECONDS } from "@/lib/auth/constants";
import { VerifyForm } from "./verify-form";

export const metadata: Metadata = { title: "Enter your code" };

export default function VerifyPage() {
  return (
    <div className="animate-rise">
      <StepIndicator step={2} />
      <h2 className="font-display text-4xl font-extrabold uppercase italic">Check your email</h2>
      <Suspense
        fallback={
          <div className="mt-4 grid gap-6">
            <Skeleton className="h-5 w-3/4" />
            <Skeleton className="h-[4.5rem] w-full" />
            <Skeleton className="h-14 w-full" />
          </div>
        }
      >
        <VerifyContent />
      </Suspense>
    </div>
  );
}

async function VerifyContent() {
  const claims = await getClaims();
  if (!claims) redirect("/login");

  const admin = createAdminClient();
  const [{ data: profile }, { data: last }] = await Promise.all([
    admin.from("staff_profiles").select("name, email").eq("id", claims.sub).maybeSingle(),
    admin
      .from("login_challenges")
      .select("created_at")
      .eq("session_id", claims.session_id)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle(),
  ]);
  if (!profile) redirect("/login");

  const [user, domain] = profile.email.split("@");
  const masked = `${user.slice(0, 2)}${"•".repeat(Math.max(1, user.length - 2))}@${domain}`;
  const lastSentAt = last ? new Date(last.created_at).getTime() : 0;

  return (
    <>
      <p className="mt-2 mb-8 text-[15px] leading-relaxed text-muted-foreground">
        Hi {profile.name.split(" ")[0]}. We sent a 6-digit code to{" "}
        <span className="font-semibold text-foreground">{masked}</span>. It expires in {CODE_TTL_MINUTES} minutes.
      </p>
      <VerifyForm lastSentAt={lastSentAt} cooldownSeconds={CODE_RESEND_COOLDOWN_SECONDS} />
    </>
  );
}

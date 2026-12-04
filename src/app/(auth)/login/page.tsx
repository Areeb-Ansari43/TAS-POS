import type { Metadata } from "next";
import { Suspense } from "react";
import { LoginForm } from "./login-form";
import { StepIndicator } from "@/components/auth/step-indicator";

export const metadata: Metadata = { title: "Sign in" };

export default function LoginPage() {
  return (
    <div className="animate-rise">
      <StepIndicator step={1} />
      <h2 className="font-display text-4xl font-extrabold uppercase italic">Staff sign-in</h2>
      <p className="mt-2 mb-8 text-[15px] text-muted-foreground">
        Sign in with your work email. We&apos;ll email you a code to finish.
      </p>
      <Suspense>
        <LoginForm />
      </Suspense>
    </div>
  );
}

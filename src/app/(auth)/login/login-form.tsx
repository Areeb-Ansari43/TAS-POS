"use client";

import { useActionState, useState } from "react";
import { useSearchParams } from "next/navigation";
import { ArrowRightIcon, EyeIcon, EyeOffIcon, LoaderCircleIcon, LockIcon, MailIcon, CircleAlertIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { FieldError } from "@/components/auth/field-error";
import { signInAction, type FormState } from "./actions";

export function LoginForm() {
  const params = useSearchParams();
  const [state, action, pending] = useActionState<FormState, FormData>(signInAction, null);
  const [show, setShow] = useState(false);
  const fe = state?.fieldErrors ?? {};

  return (
    <form action={action} className="grid gap-5" noValidate>
      <input type="hidden" name="next" value={params.get("next") ?? ""} />

      {state?.error && (
        <div
          role="alert"
          key={state.error}
          className="flex items-start gap-3 rounded-xl border border-destructive/30 bg-destructive/10 px-4 py-3 text-sm font-medium text-destructive animate-shake"
        >
          <CircleAlertIcon className="mt-0.5 size-4 shrink-0" />
          {state.error}
        </div>
      )}

      <div className="grid gap-2">
        <Label htmlFor="email">Work email</Label>
        <div className="relative">
          <MailIcon className="pointer-events-none absolute top-1/2 left-4 size-[18px] -translate-y-1/2 text-muted-foreground" />
          <Input
            id="email"
            name="email"
            type="email"
            inputMode="email"
            autoComplete="username"
            autoCapitalize="none"
            spellCheck={false}
            required
            autoFocus
            defaultValue={state?.email ?? ""}
            placeholder="you@theautosurgeon.co.uk"
            aria-invalid={!!fe.email || undefined}
            aria-describedby={fe.email ? "email-error" : undefined}
            className="h-14 pl-11 text-base"
          />
        </div>
        <FieldError id="email-error" message={fe.email} />
      </div>

      <div className="grid gap-2">
        <Label htmlFor="password">Password</Label>
        <div className="relative">
          <LockIcon className="pointer-events-none absolute top-1/2 left-4 size-[18px] -translate-y-1/2 text-muted-foreground" />
          <Input
            id="password"
            name="password"
            type={show ? "text" : "password"}
            autoComplete="current-password"
            required
            placeholder="••••••••••"
            aria-invalid={!!fe.password || undefined}
            aria-describedby={fe.password ? "password-error" : undefined}
            className="h-14 pr-14 pl-11 text-base"
          />
          <button
            type="button"
            onClick={() => setShow((s) => !s)}
            className="absolute top-1/2 right-1.5 grid size-11 -translate-y-1/2 place-items-center rounded-lg text-muted-foreground transition-colors hover:bg-white/5 hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none"
            aria-label={show ? "Hide password" : "Show password"}
            aria-pressed={show}
          >
            {show ? <EyeOffIcon className="size-[18px]" /> : <EyeIcon className="size-[18px]" />}
          </button>
        </div>
        <FieldError id="password-error" message={fe.password} />
      </div>

      <Button type="submit" size="lg" disabled={pending} className="group mt-2 w-full text-base">
        {pending ? (
          <>
            <LoaderCircleIcon className="size-5 animate-spin" /> Checking…
          </>
        ) : (
          <>
            Continue
            <ArrowRightIcon className="size-5 transition-transform duration-200 group-hover:translate-x-0.5" />
          </>
        )}
      </Button>

      <p className="text-center text-sm text-muted-foreground">
        Forgotten your password? Ask the owner to reset it from Settings.
      </p>
    </form>
  );
}

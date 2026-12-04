"use client";

import { useActionState, useRef, useState, useSyncExternalStore, startTransition } from "react";
import { REGEXP_ONLY_DIGITS } from "input-otp";
import { CircleAlertIcon, LoaderCircleIcon, MailCheckIcon, RotateCwIcon, ShieldCheckIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { InputOTP, InputOTPGroup, InputOTPSeparator, InputOTPSlot } from "@/components/ui/input-otp";
import { FieldError } from "@/components/auth/field-error";
import { TRUSTED_DEVICE_DAYS } from "@/lib/auth/constants";
import { resendCodeAction, signOutAction, verifyCodeAction, type FormState } from "../actions";

const getSecond = () => Math.floor(Date.now() / 1000) * 1000;
function subscribeSecond(onChange: () => void) {
  const id = setInterval(onChange, 1000);
  return () => clearInterval(id);
}

export function VerifyForm({ lastSentAt, cooldownSeconds }: { lastSentAt: number; cooldownSeconds: number }) {
  const [state, verify, verifying] = useActionState<FormState, FormData>(verifyCodeAction, null);
  const [resendState, resend, resending] = useActionState<FormState>(resendCodeAction, null);
  const [code, setCode] = useState("");
  const [trust, setTrust] = useState(false);
  const formRef = useRef<HTMLFormElement>(null);

  const sentAt = resendState?.resentAt ?? lastSentAt;
  const now = useSyncExternalStore(subscribeSecond, getSecond, () => sentAt);
  const wait = Math.max(0, Math.ceil(cooldownSeconds - (now - sentAt) / 1000));

  // Clear the boxes after a wrong code so staff can retype straight away.
  const codeError = state?.fieldErrors?.code;
  const [seenState, setSeenState] = useState(state);
  if (state !== seenState) {
    setSeenState(state);
    if (codeError) setCode("");
  }

  const submit = (value: string) => {
    const fd = new FormData();
    fd.set("code", value);
    fd.set("trust", String(trust));
    startTransition(() => verify(fd));
  };

  const error = state?.error ?? resendState?.error;

  return (
    <div className="grid gap-6">
      <form
        ref={formRef}
        onSubmit={(e) => {
          e.preventDefault();
          if (code.length === 6) submit(code);
        }}
        className="grid gap-6"
      >
        {error && (
          <div
            role="alert"
            className="flex items-start gap-3 rounded-xl border border-destructive/30 bg-destructive/10 px-4 py-3 text-sm font-medium text-destructive animate-fade"
          >
            <CircleAlertIcon className="mt-0.5 size-4 shrink-0" />
            {error}
          </div>
        )}
        {!error && resendState?.notice && (
          <div
            role="status"
            className="flex items-start gap-3 rounded-xl border border-success/30 bg-success/10 px-4 py-3 text-sm font-medium text-success animate-fade"
          >
            <MailCheckIcon className="mt-0.5 size-4 shrink-0" />
            {resendState.notice}
          </div>
        )}

        <div className="grid gap-3">
          <Label htmlFor="code" className="sr-only">
            6-digit code
          </Label>
          <div key={codeError ? `${codeError}-${state ? 1 : 0}` : "ok"} className={codeError ? "animate-shake" : undefined}>
            <InputOTP
              id="code"
              maxLength={6}
              pattern={REGEXP_ONLY_DIGITS}
              inputMode="numeric"
              autoComplete="one-time-code"
              autoFocus
              value={code}
              onChange={setCode}
              onComplete={submit}
              disabled={verifying}
              aria-invalid={!!codeError || undefined}
              aria-describedby={codeError ? "code-error" : undefined}
              containerClassName="justify-between"
            >
              <InputOTPGroup>
                <InputOTPSlot index={0} aria-invalid={!!codeError || undefined} />
                <InputOTPSlot index={1} aria-invalid={!!codeError || undefined} />
                <InputOTPSlot index={2} aria-invalid={!!codeError || undefined} />
              </InputOTPGroup>
              <InputOTPSeparator />
              <InputOTPGroup>
                <InputOTPSlot index={3} aria-invalid={!!codeError || undefined} />
                <InputOTPSlot index={4} aria-invalid={!!codeError || undefined} />
                <InputOTPSlot index={5} aria-invalid={!!codeError || undefined} />
              </InputOTPGroup>
            </InputOTP>
          </div>
          <FieldError id="code-error" message={codeError} />
        </div>

        <label
          htmlFor="trust"
          className="flex min-h-14 cursor-pointer items-center gap-3.5 rounded-xl border bg-white/[0.02] px-4 py-3 transition-colors hover:bg-white/[0.04] has-[[data-state=checked]]:border-primary/40 has-[[data-state=checked]]:bg-primary/[0.06]"
        >
          <Checkbox id="trust" checked={trust} onCheckedChange={(v) => setTrust(v === true)} />
          <span className="grid gap-0.5">
            <span className="text-sm font-semibold">Trust this device for {TRUSTED_DEVICE_DAYS} days</span>
            <span className="text-xs text-muted-foreground">Only on the shop&apos;s own till or tablet. Never on a shared computer.</span>
          </span>
          <ShieldCheckIcon className="ml-auto size-5 text-muted-foreground" />
        </label>

        <Button type="submit" size="lg" className="w-full text-base" disabled={verifying || code.length !== 6}>
          {verifying ? (
            <>
              <LoaderCircleIcon className="size-5 animate-spin" /> Verifying…
            </>
          ) : (
            "Verify and sign in"
          )}
        </Button>
      </form>

      <div className="flex flex-wrap items-center justify-between gap-2 border-t pt-5">
        <form action={resend}>
          <Button type="submit" variant="ghost" disabled={wait > 0 || resending} className="-ml-3">
            <RotateCwIcon className={resending ? "animate-spin" : undefined} />
            {wait > 0 ? <span className="tabular">Send a new code in {wait}s</span> : "Send a new code"}
          </Button>
        </form>
        <form action={signOutAction}>
          <Button type="submit" variant="ghost" className="-mr-3 text-muted-foreground">
            Use a different account
          </Button>
        </form>
      </div>
    </div>
  );
}

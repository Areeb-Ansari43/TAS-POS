"use client";

import { useActionState, useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { KeyRoundIcon, LoaderCircleIcon, RefreshCwIcon, ShieldIcon, UserPlusIcon } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { NativeSelect } from "@/components/ui/select";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Field, fieldProps, Section } from "@/components/form/field";
import { keepValuesOnSubmit } from "@/components/form/submit";
import { cn } from "@/lib/utils";
import { createStaffAction, resetStaffPasswordAction, updateStaffAction, type ActionState } from "./actions";
import type { StaffRow } from "./settings-form";

/** 12 random characters from an unambiguous alphabet (~68 bits), grouped for reading aloud. */
function suggestPassword() {
  const alphabet = "abcdefghjkmnpqrstuvwxyzACDEFGHJKLMNPQRTUVWXY346789";
  const bytes = crypto.getRandomValues(new Uint32Array(12));
  const chars = Array.from(bytes, (b) => alphabet[b % alphabet.length]).join("");
  return `${chars.slice(0, 4)}-${chars.slice(4, 8)}-${chars.slice(8)}`;
}

export function StaffPanel({ staff, meId }: { staff: StaffRow[]; meId: string }) {
  const router = useRouter();
  const [pending, start] = useTransition();

  const update = (input: Parameters<typeof updateStaffAction>[0], ok: string) =>
    start(async () => {
      const res = await updateStaffAction(input);
      if (res?.ok) {
        toast.success(ok);
        router.refresh();
      } else toast.error(res?.error ?? "Couldn't update that staff member.");
    });

  return (
    <Section title="Staff accounts" description="Everyone signs in with their own email, password and an emailed code. Switching someone off signs them out everywhere at once.">
      <div className="mb-5 flex justify-end">
        <AddStaffDialog onDone={() => router.refresh()} />
      </div>
      <ul className="grid gap-3">
        {staff.map((p) => {
          const me = p.id === meId;
          return (
            <li
              key={p.id}
              className={cn(
                "grid gap-4 rounded-xl border bg-black/20 p-4 sm:grid-cols-[1fr_auto] sm:items-center",
                !p.active && "opacity-60",
              )}
            >
              <div className="flex min-w-0 items-center gap-3">
                <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-white/5 font-display text-base font-bold">
                  {p.name
                    .split(/\s+/)
                    .map((x) => x[0])
                    .slice(0, 2)
                    .join("")
                    .toUpperCase()}
                </span>
                <div className="min-w-0">
                  <p className="flex flex-wrap items-center gap-2 font-semibold">
                    {p.name}
                    {me && <Badge variant="secondary">You</Badge>}
                    {p.role === "admin" && (
                      <Badge>
                        <ShieldIcon /> Admin
                      </Badge>
                    )}
                    {!p.active && <Badge variant="destructive">Switched off</Badge>}
                  </p>
                  <p className="truncate text-sm text-muted-foreground">{p.email}</p>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-3">
                <NativeSelect
                  aria-label={`Role for ${p.name}`}
                  value={p.role}
                  disabled={pending || me}
                  onChange={(e) =>
                    update({ id: p.id, role: e.target.value as "admin" | "staff" }, `${p.name} is now ${e.target.value}`)
                  }
                  className="w-32"
                >
                  <option value="staff">Staff</option>
                  <option value="admin">Admin</option>
                </NativeSelect>
                <ResetPasswordDialog id={p.id} name={p.name} />
                <label className="flex h-11 items-center gap-2.5 rounded-lg px-2 text-sm font-medium">
                  <Switch
                    checked={p.active}
                    disabled={pending || me}
                    onCheckedChange={(v) => update({ id: p.id, active: v }, v ? `${p.name} switched on` : `${p.name} switched off and signed out`)}
                    aria-label={`${p.name} can sign in`}
                  />
                  Can sign in
                </label>
              </div>
            </li>
          );
        })}
      </ul>
    </Section>
  );
}

function AddStaffDialog({ onDone }: { onDone: () => void }) {
  const [open, setOpen] = useState(false);
  const [state, action, pending] = useActionState<ActionState, FormData>(createStaffAction, null);
  const [password, setPassword] = useState("");
  const fe = state?.fieldErrors ?? {};

  const [seenState, setSeenState] = useState(state);
  if (state !== seenState) {
    setSeenState(state);
    if (state?.ok) setOpen(false);
  }
  useEffect(() => {
    if (state?.ok) {
      toast.success("Staff account created. Give them their password in person.");
      onDone();
    }
  }, [state, onDone]);

  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        setOpen(o);
        if (o) setPassword(suggestPassword());
      }}
    >
      <DialogTrigger asChild>
        <Button>
          <UserPlusIcon /> Add staff
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Add a staff member</DialogTitle>
          <DialogDescription>They&apos;ll sign in with this email and password, then a code sent to the email.</DialogDescription>
        </DialogHeader>
        <form onSubmit={keepValuesOnSubmit(action)} className="grid gap-4" noValidate>
          {state?.error && <p className="rounded-lg bg-destructive/10 px-3 py-2 text-sm font-medium text-destructive">{state.error}</p>}
          <Field id="name" label="Full name" required error={fe.name}>
            <Input {...fieldProps("name", fe.name)} autoComplete="off" />
          </Field>
          <Field id="new_email" label="Work email" required error={fe.email}>
            <Input id="new_email" name="email" type="email" aria-invalid={!!fe.email || undefined} autoComplete="off" />
          </Field>
          <Field id="role" label="Role" hint="Admins can change settings, staff and refunds.">
            <NativeSelect id="role" name="role" defaultValue="staff">
              <option value="staff">Staff</option>
              <option value="admin">Admin</option>
            </NativeSelect>
          </Field>
          <Field id="new_password" label="Starting password" error={fe.password} hint="At least 10 characters. Share it in person, not by text.">
            <div className="flex gap-2">
              <Input id="new_password" name="password" value={password} onChange={(e) => setPassword(e.target.value)} className="font-mono" autoComplete="new-password" />
              <Button type="button" variant="secondary" size="icon" aria-label="Suggest a password" onClick={() => setPassword(suggestPassword())}>
                <RefreshCwIcon />
              </Button>
            </div>
          </Field>
          <DialogFooter className="mt-2">
            <Button type="button" variant="ghost" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={pending}>
              {pending && <LoaderCircleIcon className="animate-spin" />}
              Create account
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function ResetPasswordDialog({ id, name }: { id: string; name: string }) {
  const [open, setOpen] = useState(false);
  const [state, action, pending] = useActionState<ActionState, FormData>(resetStaffPasswordAction, null);
  const [password, setPassword] = useState("");

  const [seenState, setSeenState] = useState(state);
  if (state !== seenState) {
    setSeenState(state);
    if (state?.ok) setOpen(false);
  }
  useEffect(() => {
    if (state?.ok) toast.success(`Password reset. ${name} has been signed out everywhere.`);
  }, [state, name]);

  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        setOpen(o);
        if (o) setPassword(suggestPassword());
      }}
    >
      <DialogTrigger asChild>
        <Button variant="secondary" aria-label={`Reset password for ${name}`}>
          <KeyRoundIcon /> <span className="hidden sm:inline">Reset password</span>
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Reset {name}&apos;s password</DialogTitle>
          <DialogDescription>They&apos;ll be signed out of every device and need this new password plus an emailed code.</DialogDescription>
        </DialogHeader>
        <form onSubmit={keepValuesOnSubmit(action)} className="grid gap-4">
          <input type="hidden" name="id" value={id} />
          {state?.error && <p className="rounded-lg bg-destructive/10 px-3 py-2 text-sm font-medium text-destructive">{state.error}</p>}
          <Field id={`pw-${id}`} label="New password" error={state?.fieldErrors?.password}>
            <div className="flex gap-2">
              <Input id={`pw-${id}`} name="password" value={password} onChange={(e) => setPassword(e.target.value)} className="font-mono" autoComplete="new-password" />
              <Button type="button" variant="secondary" size="icon" aria-label="Suggest a password" onClick={() => setPassword(suggestPassword())}>
                <RefreshCwIcon />
              </Button>
            </div>
          </Field>
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={pending}>
              {pending && <LoaderCircleIcon className="animate-spin" />}
              Reset password
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

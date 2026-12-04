"use client";

import { useActionState, useEffect } from "react";
import { LoaderCircleIcon, SaveIcon } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Field, fieldProps } from "@/components/form/field";
import { keepValuesOnSubmit } from "@/components/form/submit";
import type { Customer } from "@/lib/records";
import type { ActionResult } from "@/lib/validate";
import { createCustomerAction, updateCustomerAction } from "./actions";

export function CustomerForm({ customer }: { customer?: Customer }) {
  const [state, action, pending] = useActionState<ActionResult, FormData>(customer ? updateCustomerAction : createCustomerAction, null);
  const fe = state?.fieldErrors ?? {};

  useEffect(() => {
    if (state?.ok) toast.success("Customer saved");
    else if (state?.error && !state.fieldErrors) toast.error(state.error);
  }, [state]);

  return (
    <form onSubmit={keepValuesOnSubmit(action)} noValidate className="grid gap-5">
      {customer && <input type="hidden" name="id" value={customer.id} />}
      {state?.error && state.fieldErrors && (
        <p role="alert" className="rounded-lg bg-destructive/10 px-3 py-2 text-sm font-medium text-destructive">
          {state.error}
        </p>
      )}
      <div className="grid gap-5 sm:grid-cols-2">
        <Field id="name" label="Full name" required error={fe.name} className="sm:col-span-2">
          <Input {...fieldProps("name", fe.name)} defaultValue={customer?.name} autoComplete="off" autoCapitalize="words" />
        </Field>
        <Field id="phone" label="Mobile or phone" error={fe.phone}>
          <Input {...fieldProps("phone", fe.phone)} defaultValue={customer?.phone ?? ""} type="tel" inputMode="tel" autoComplete="off" />
        </Field>
        <Field id="email" label="Email" error={fe.email} hint="Estimates and invoices are emailed here.">
          <Input {...fieldProps("email", fe.email, true)} defaultValue={customer?.email ?? ""} type="email" inputMode="email" autoComplete="off" />
        </Field>
        <Field id="address" label="Address" error={fe.address} className="sm:col-span-2">
          <Textarea {...fieldProps("address", fe.address)} defaultValue={customer?.address ?? ""} rows={2} autoComplete="off" />
        </Field>
        <Field id="postcode" label="Postcode" error={fe.postcode}>
          <Input {...fieldProps("postcode", fe.postcode)} defaultValue={customer?.postcode ?? ""} autoCapitalize="characters" autoComplete="off" className="uppercase" />
        </Field>
        <Field id="notes" label="Notes" hint="Only staff see these." className="sm:col-span-2">
          <Textarea {...fieldProps("notes", undefined, true)} defaultValue={customer?.notes ?? ""} rows={2} />
        </Field>
      </div>
      <div className="flex justify-end">
        <Button type="submit" size="lg" disabled={pending}>
          {pending ? <LoaderCircleIcon className="animate-spin" /> : <SaveIcon />}
          {customer ? "Save changes" : "Add customer"}
        </Button>
      </div>
    </form>
  );
}

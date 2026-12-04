"use client";

import { useActionState, useEffect, useState, useTransition } from "react";
import { LoaderCircleIcon, RefreshCwIcon, SaveIcon } from "lucide-react";
import { toast } from "sonner";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Field, fieldProps } from "@/components/form/field";
import { keepValuesOnSubmit } from "@/components/form/submit";
import { CustomerPicker, type PickedCustomer } from "@/components/records/customer-picker";
import type { Vehicle } from "@/lib/records";
import type { ActionResult } from "@/lib/validate";
import { refreshVehicleAction, updateVehicleAction } from "../actions";

export function VehicleForm({ vehicle, owner }: { vehicle: Vehicle; owner: PickedCustomer | null }) {
  const [state, action, pending] = useActionState<ActionResult, FormData>(updateVehicleAction, null);
  const [picked, setPicked] = useState<PickedCustomer | null>(owner);
  const fe = state?.fieldErrors ?? {};

  useEffect(() => {
    if (state?.ok) toast.success("Vehicle saved");
    else if (state?.error && !state.fieldErrors) toast.error(state.error);
  }, [state]);

  return (
    <form onSubmit={keepValuesOnSubmit(action)} noValidate className="grid gap-5">
      <input type="hidden" name="id" value={vehicle.id} />
      {state?.error && state.fieldErrors && (
        <p role="alert" className="rounded-lg bg-destructive/10 px-3 py-2 text-sm font-medium text-destructive">
          {state.error}
        </p>
      )}
      <div className="grid gap-5 sm:grid-cols-2">
        <Field id="make" label="Make">
          <Input {...fieldProps("make")} defaultValue={vehicle.make ?? ""} autoComplete="off" />
        </Field>
        <Field id="model" label="Model">
          <Input {...fieldProps("model")} defaultValue={vehicle.model ?? ""} autoComplete="off" />
        </Field>
        <Field id="colour" label="Colour">
          <Input {...fieldProps("colour")} defaultValue={vehicle.colour ?? ""} autoComplete="off" />
        </Field>
        <Field id="year" label="Year" error={fe.year}>
          <Input {...fieldProps("year", fe.year)} defaultValue={vehicle.year ?? ""} inputMode="numeric" autoComplete="off" />
        </Field>
        <Field id="last_mileage" label="Last mileage" error={fe.last_mileage}>
          <Input {...fieldProps("last_mileage", fe.last_mileage)} defaultValue={vehicle.last_mileage ?? ""} inputMode="numeric" autoComplete="off" />
        </Field>
        <Field id="vin" label="VIN" error={fe.vin}>
          <Input {...fieldProps("vin", fe.vin)} defaultValue={vehicle.vin ?? ""} autoCapitalize="characters" autoComplete="off" className="font-mono uppercase" />
        </Field>
        <Field id="owner" label="Owner" className="sm:col-span-2" hint="Change this when the car is sold to someone else.">
          <CustomerPicker value={picked} onChange={setPicked} />
        </Field>
        <Field id="notes" label="Notes" hint="Only staff see these." className="sm:col-span-2">
          <Textarea {...fieldProps("notes", undefined, true)} defaultValue={vehicle.notes ?? ""} rows={2} />
        </Field>
      </div>
      <div className="flex justify-end">
        <Button type="submit" size="lg" disabled={pending}>
          {pending ? <LoaderCircleIcon className="animate-spin" /> : <SaveIcon />} Save changes
        </Button>
      </div>
    </form>
  );
}

export function RefreshLookupButton({ id }: { id: string }) {
  const [pending, start] = useTransition();
  const router = useRouter();
  return (
    <Button
      variant="outline"
      size="lg"
      disabled={pending}
      onClick={() =>
        start(async () => {
          const r = await refreshVehicleAction(id);
          if (r?.ok) {
            toast.success("MOT and tax details updated");
            router.refresh();
          } else toast.error(r?.error ?? "Couldn't update the details.");
        })
      }
    >
      <RefreshCwIcon className={pending ? "animate-spin" : undefined} /> Refresh MOT &amp; tax
    </Button>
  );
}

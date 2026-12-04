"use client";

import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { ImageUpIcon, LoaderCircleIcon, Trash2Icon } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Section } from "@/components/form/field";
import { removeLogoAction, uploadLogoAction } from "./actions";

/** Not a <form>: it lives inside the settings form, so it calls the actions directly. */
export function LogoUploader({ logo }: { logo: string | null }) {
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const [pending, start] = useTransition();
  const [preview, setPreview] = useState<string | null>(null);
  const shown = preview ?? logo;

  const upload = (file: File) => {
    if (file.size > 2 * 1024 * 1024) {
      toast.error("That image is over 2 MB. Use a smaller one.");
      return;
    }
    setPreview(URL.createObjectURL(file));
    const fd = new FormData();
    fd.set("logo", file);
    start(async () => {
      const res = await uploadLogoAction(fd);
      if (res?.ok) {
        toast.success("Logo updated");
        router.refresh();
      } else {
        setPreview(null);
        toast.error(res?.error ?? "Couldn't upload the logo.");
      }
    });
  };

  return (
    <Section title="Logo" description="PNG with a transparent background works best. Max 2 MB. Appears on invoices and emails.">
      <div className="flex flex-wrap items-center gap-6">
        <div className="grid h-32 w-72 place-items-center overflow-hidden rounded-xl border border-dashed border-white/15 bg-[repeating-conic-gradient(#ffffff08_0_25%,transparent_0_50%)] bg-[length:16px_16px] p-3">
          {shown ? (
            // eslint-disable-next-line @next/next/no-img-element -- user-uploaded, from Supabase Storage
            <img src={shown} alt="Current logo" className="max-h-full max-w-full object-contain" />
          ) : (
            <span className="text-sm text-muted-foreground">No logo yet</span>
          )}
        </div>
        <div className="flex flex-wrap gap-2">
          <input
            ref={input}
            type="file"
            accept="image/png,image/jpeg,image/webp"
            className="sr-only"
            tabIndex={-1}
            aria-hidden
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) upload(f);
              e.target.value = "";
            }}
          />
          <Button type="button" variant="secondary" disabled={pending} onClick={() => input.current?.click()}>
            {pending ? <LoaderCircleIcon className="animate-spin" /> : <ImageUpIcon />}
            {logo ? "Replace logo" : "Upload logo"}
          </Button>
          {logo && (
            <Button
              type="button"
              variant="ghost"
              disabled={pending}
              onClick={() =>
                start(async () => {
                  const res = await removeLogoAction();
                  if (res?.ok) {
                    setPreview(null);
                    toast.success("Logo removed");
                    router.refresh();
                  } else toast.error(res?.error ?? "Couldn't remove the logo.");
                })
              }
            >
              <Trash2Icon /> Remove
            </Button>
          )}
        </div>
      </div>
    </Section>
  );
}

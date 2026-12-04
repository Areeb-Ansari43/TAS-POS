"use client";

import { useTransition } from "react";
import { LoaderCircleIcon, XIcon } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { revokeDeviceAction } from "./actions";

export function RevokeButton({ id }: { id: string }) {
  const [pending, start] = useTransition();
  return (
    <Button
      variant="ghost"
      size="sm"
      disabled={pending}
      onClick={() =>
        start(async () => {
          const res = await revokeDeviceAction(id);
          if (res.ok) toast.success("Device removed. It will need a code next time.");
          else toast.error(res.error);
        })
      }
    >
      {pending ? <LoaderCircleIcon className="animate-spin" /> : <XIcon />}
      Forget
    </Button>
  );
}

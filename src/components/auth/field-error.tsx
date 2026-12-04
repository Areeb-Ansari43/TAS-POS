import { CircleAlertIcon } from "lucide-react";

export function FieldError({ id, message }: { id: string; message?: string }) {
  if (!message) return null;
  return (
    <p id={id} className="flex items-center gap-1.5 text-sm font-medium text-destructive animate-fade">
      <CircleAlertIcon className="size-4 shrink-0" />
      {message}
    </p>
  );
}

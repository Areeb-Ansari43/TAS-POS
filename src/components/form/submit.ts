import { startTransition, type FormEvent } from "react";

/**
 * React resets a <form action={fn}> after every submission, which would wipe
 * what staff typed when the server rejects it. Submitting through this
 * handler keeps the values on screen.
 */
export function keepValuesOnSubmit(action: (fd: FormData) => void) {
  return (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    startTransition(() => action(fd));
  };
}

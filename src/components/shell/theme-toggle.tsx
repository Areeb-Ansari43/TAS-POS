"use client";

import { useSyncExternalStore } from "react";
import { MoonIcon, SunIcon } from "lucide-react";
import { DropdownMenuItem } from "@/components/ui/dropdown-menu";

export const THEME_KEY = "tas-theme";

/** Runs in <head> before the page paints, so light mode never flashes dark. */
export const THEME_SCRIPT = `try{if(localStorage.getItem("${THEME_KEY}")==="light"){var h=document.documentElement;h.classList.remove("dark");h.classList.add("light")}}catch(e){}`;

const listeners = new Set<() => void>();
function subscribe(cb: () => void) {
  listeners.add(cb);
  return () => listeners.delete(cb);
}
const isLight = () => document.documentElement.classList.contains("light");

export function setTheme(light: boolean) {
  const h = document.documentElement;
  h.classList.add("theme-switching");
  h.classList.toggle("light", light);
  h.classList.toggle("dark", !light);
  try {
    localStorage.setItem(THEME_KEY, light ? "light" : "dark");
  } catch {}
  listeners.forEach((l) => l());
  setTimeout(() => h.classList.remove("theme-switching"), 400);
}

/** Dark / light switch for the account menu. Saved on this device only. */
export function ThemeMenuItem() {
  const light = useSyncExternalStore(subscribe, isLight, () => false);
  return (
    <DropdownMenuItem
      onSelect={(e) => {
        e.preventDefault();
        setTheme(!light);
      }}
    >
      {light ? <MoonIcon /> : <SunIcon />} {light ? "Dark mode" : "Light mode"}
    </DropdownMenuItem>
  );
}

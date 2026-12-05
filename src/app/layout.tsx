import type { Metadata, Viewport } from "next";
import { headers } from "next/headers";
import { Barlow, Barlow_Condensed, JetBrains_Mono } from "next/font/google";
import { Toaster } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { PwaProvider } from "@/components/pwa/pwa-provider";
import { THEME_SCRIPT } from "@/components/shell/theme-toggle";
import "./globals.css";

const barlow = Barlow({
  variable: "--font-barlow",
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  display: "swap",
});
const barlowCondensed = Barlow_Condensed({
  variable: "--font-barlow-condensed",
  subsets: ["latin"],
  weight: ["600", "700", "800"],
  style: ["normal", "italic"],
  display: "swap",
});
const jetbrains = JetBrains_Mono({
  variable: "--font-jetbrains",
  subsets: ["latin"],
  weight: ["500", "700"],
  display: "swap",
});

export const metadata: Metadata = {
  title: { default: "The Auto Surgeon POS", template: "%s · The Auto Surgeon" },
  description: "Point of sale, job cards and invoicing for The Auto Surgeon.",
  applicationName: "The Auto Surgeon POS",
  formatDetection: { telephone: false, email: false, address: false },
  robots: { index: false, follow: false },
  appleWebApp: { capable: true, title: "Auto Surgeon", statusBarStyle: "black" },
};

export const viewport: Viewport = {
  themeColor: "#121214",
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export default async function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  const h = await headers();
  // Set by the proxy for every request (and stripped from anything a browser sends).
  const nonce = h.get("x-nonce") ?? undefined;
  const customerInvoice = h.get("x-public-invoice") === "1";
  const fonts = `${barlow.variable} ${barlowCondensed.variable} ${jetbrains.variable}`;

  if (customerInvoice) {
    // The customer's invoice page: always light, no staff app, no service worker.
    return (
      <html lang="en-GB" className={`light ${fonts}`}>
        <body className="min-h-dvh font-sans">{children}</body>
      </html>
    );
  }

  return (
    <html lang="en-GB" suppressHydrationWarning className={`dark ${fonts}`}>
      <head>
        <script nonce={nonce} suppressHydrationWarning dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }} />
      </head>
      <body className="min-h-dvh pr-[env(safe-area-inset-right)] pl-[env(safe-area-inset-left)] font-sans">
        <PwaProvider />
        <TooltipProvider delayDuration={300}>{children}</TooltipProvider>
        <Toaster />
      </body>
    </html>
  );
}

import {
  BarChart3Icon,
  CarFrontIcon,
  ClipboardListIcon,
  CreditCardIcon,
  FileTextIcon,
  GaugeIcon,
  PackageIcon,
  SettingsIcon,
  UsersIcon,
  type LucideIcon,
} from "lucide-react";

export type NavItem = { href: string; label: string; icon: LucideIcon; adminOnly?: boolean; shortcut?: string };

export const NAV_ITEMS: NavItem[] = [
  { href: "/", label: "Dashboard", icon: GaugeIcon, shortcut: "G D" },
  { href: "/jobs", label: "Job cards", icon: ClipboardListIcon, shortcut: "G J" },
  { href: "/invoices", label: "Invoices", icon: FileTextIcon, shortcut: "G I" },
  { href: "/payments", label: "Payments", icon: CreditCardIcon, shortcut: "G P" },
  { href: "/customers", label: "Customers", icon: UsersIcon, shortcut: "G C" },
  { href: "/vehicles", label: "Vehicles", icon: CarFrontIcon, shortcut: "G V" },
  { href: "/stock", label: "Stock", icon: PackageIcon, shortcut: "G S" },
  { href: "/reports", label: "Reports", icon: BarChart3Icon, shortcut: "G R" },
  { href: "/settings", label: "Settings", icon: SettingsIcon, adminOnly: true },
];

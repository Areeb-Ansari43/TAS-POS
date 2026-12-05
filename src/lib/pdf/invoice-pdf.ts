import "server-only";
import { PDFDocument, StandardFonts, rgb, degrees, type PDFFont, type PDFPage, type PDFImage } from "pdf-lib";
import { bpToPercent, formatPence } from "@/lib/money";
import { documentTotals, LINE_TYPE_LABELS } from "@/lib/vat";
import { formatReg } from "@/lib/reg";
import { formatDate, formatMileage, PAYMENT_METHOD_LABELS } from "@/lib/records";
import type { BusinessSettings } from "@/lib/settings";
import { logoUrl } from "@/lib/settings";
import { successfulPayments, type LoadedInvoice } from "@/lib/invoices";

/**
 * The invoice as an A4 PDF. Built with pdf-lib's standard fonts so it runs on
 * Cloudflare Workers with no native code and no font files.
 */

const A4 = { w: 595.28, h: 841.89 };
const M = 42; // margin
const ORANGE = rgb(0xf5 / 255, 0x64 / 255, 0x04 / 255);
const INK = rgb(0.09, 0.09, 0.09);
const GREY = rgb(0.42, 0.42, 0.42);
const RULE = rgb(0.85, 0.85, 0.85);
const GREEN = rgb(0.09, 0.55, 0.27);

/** Helvetica can only draw WinAnsi characters: swap the common ones and drop the rest. */
export function pdfSafe(s: string | null | undefined): string {
  if (!s) return "";
  return s
    .replace(/[‘’‛]/g, "'")
    .replace(/[“”‟]/g, '"')
    .replace(/[–—−]/g, "-")
    .replace(/…/g, "...")
    .replace(/[   ]/g, " ")
    .replace(/\r/g, "")
    .replace(/[^\n\x20-\x7E£©®°±·À-ÿ€]/g, "");
}

function money(p: number) {
  // Intl's £ is WinAnsi-safe; the minus sign isn't.
  return pdfSafe(formatPence(p));
}

function wrap(text: string, font: PDFFont, size: number, width: number): string[] {
  const out: string[] = [];
  for (const para of pdfSafe(text).split("\n")) {
    const words = para.split(/\s+/).filter(Boolean);
    if (!words.length) {
      out.push("");
      continue;
    }
    let line = "";
    for (const word of words) {
      const next = line ? `${line} ${word}` : word;
      if (font.widthOfTextAtSize(next, size) <= width) {
        line = next;
        continue;
      }
      if (line) out.push(line);
      // A single word longer than the column gets broken by characters.
      let w = word;
      while (font.widthOfTextAtSize(w, size) > width && w.length > 1) {
        let cut = w.length - 1;
        while (cut > 1 && font.widthOfTextAtSize(w.slice(0, cut), size) > width) cut--;
        out.push(w.slice(0, cut));
        w = w.slice(cut);
      }
      line = w;
    }
    if (line) out.push(line);
  }
  return out;
}

async function loadLogo(pdf: PDFDocument, path: string | null): Promise<PDFImage | null> {
  const url = logoUrl(path);
  if (!url) return null;
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(4000) });
    if (!res.ok) return null;
    const bytes = new Uint8Array(await res.arrayBuffer());
    if (bytes.length > 3_000_000) return null;
    if (bytes[0] === 0x89 && bytes[1] === 0x50) return await pdf.embedPng(bytes);
    if (bytes[0] === 0xff && bytes[1] === 0xd8) return await pdf.embedJpg(bytes);
  } catch {
    // No logo is better than no invoice.
  }
  return null;
}

export async function renderInvoicePdf({ invoice: inv, lines, payments, refunds }: LoadedInvoice, live: Partial<BusinessSettings>): Promise<Uint8Array> {
  // Issued invoices always show the business details as they were when issued.
  const biz = { ...live, ...(inv.business_snapshot ?? {}) } as BusinessSettings & { footer?: string | null };
  const vatRegistered = Boolean(biz.vat_registered);

  const pdf = await PDFDocument.create();
  pdf.setTitle(`Invoice ${inv.invoice_number ?? ""}`.trim());
  pdf.setAuthor(pdfSafe(biz.trading_name ?? biz.business_name));
  pdf.setCreator("The Auto Surgeon POS");
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const logo = await loadLogo(pdf, biz.logo_path ?? null);

  let page: PDFPage = pdf.addPage([A4.w, A4.h]);
  let y = A4.h - M;

  const text = (s: string, x: number, yy: number, size = 9.5, f: PDFFont = font, color = INK) => page.drawText(pdfSafe(s), { x, y: yy, size, font: f, color });
  const right = (s: string, xr: number, yy: number, size = 9.5, f: PDFFont = font, color = INK) => {
    const t = pdfSafe(s);
    page.drawText(t, { x: xr - f.widthOfTextAtSize(t, size), y: yy, size, font: f, color });
  };
  const label = (s: string, x: number, yy: number) => text(s.toUpperCase(), x, yy, 7, bold, GREY);

  // ---- Letterhead -------------------------------------------------------
  const top = y;
  if (logo) {
    const h = 46;
    const w = Math.min(190, (logo.width / logo.height) * h);
    page.drawRectangle({ x: M, y: top - h - 12, width: w + 16, height: h + 12, color: rgb(0.09, 0.09, 0.09) });
    page.drawImage(logo, { x: M + 8, y: top - h - 6, width: w, height: h });
    y = top - h - 26;
  } else {
    text((biz.trading_name ?? biz.business_name ?? "").toUpperCase(), M, top - 20, 18, bold);
    y = top - 36;
  }
  const address = [biz.address_line1, biz.address_line2, biz.town, biz.county, biz.postcode].filter(Boolean).join(", ");
  for (const l of wrap(address, font, 9, 300)) {
    text(l, M, y, 9, font, GREY);
    y -= 12;
  }
  const contact = [biz.phone, biz.email, biz.website].filter(Boolean).join("  ·  ");
  if (contact) {
    text(contact, M, y, 9, font, GREY);
    y -= 12;
  }
  if (vatRegistered && biz.vat_number) {
    text(`VAT reg. ${biz.vat_number}`, M, y, 9, font, GREY);
    y -= 12;
  }

  const xr = A4.w - M;
  right("INVOICE", xr, top - 22, 24, bold);
  right(inv.invoice_number ?? "Draft", xr, top - 40, 12, bold, ORANGE);
  let ry = top - 56;
  if (inv.issue_date) {
    right(`Date ${formatDate(inv.issue_date)}`, xr, ry, 9, font, GREY);
    ry -= 12;
  }
  if (inv.due_date && inv.status !== "paid") {
    right(`Due ${formatDate(inv.due_date)}`, xr, ry, 9, font, GREY);
    ry -= 12;
  }
  y = Math.min(y, ry) - 6;
  page.drawRectangle({ x: M, y, width: A4.w - 2 * M, height: 3, color: ORANGE });
  y -= 24;

  // ---- Bill to / vehicle ------------------------------------------------
  const col2 = A4.w / 2 + 10;
  label("Bill to", M, y);
  label("Vehicle", col2, y);
  y -= 14;
  let ly = y;
  text(inv.customer_name, M, ly, 11, bold);
  ly -= 13;
  for (const l of [...wrap(inv.customer_address ?? "", font, 9, 230), inv.customer_phone ?? "", inv.customer_email ?? ""].filter(Boolean)) {
    text(l, M, ly, 9, font, GREY);
    ly -= 12;
  }
  let vy = y;
  // Number plate in ink.
  const reg = pdfSafe(formatReg(inv.vehicle_reg));
  const regW = bold.widthOfTextAtSize(reg, 12) + 14;
  page.drawRectangle({ x: col2, y: vy - 5, width: regW, height: 18, color: rgb(0.97, 0.78, 0), borderColor: INK, borderWidth: 1.2 });
  text(reg, col2 + 7, vy, 12, bold);
  const mm = inv.vehicle_make_model ?? [inv.vehicle?.make, inv.vehicle?.model].filter(Boolean).join(" ");
  if (mm) text(mm, col2 + regW + 8, vy, 10, bold);
  vy -= 17;
  if (inv.mileage !== null) {
    text(`Mileage ${formatMileage(inv.mileage)}`, col2, vy, 9, font, GREY);
    vy -= 12;
  }
  if (inv.job) {
    text(`Job ${inv.job.job_number}`, col2, vy, 9, font, GREY);
    vy -= 12;
  }
  y = Math.min(ly, vy) - 16;

  // ---- Lines table ------------------------------------------------------
  const cQty = xr - 230;
  const cUnit = xr - 160;
  const cVat = xr - 95;
  const descW = (vatRegistered ? cQty - 40 : cUnit - 60) - M;

  const header = () => {
    label("Description", M, y);
    right("QTY", vatRegistered ? cQty : cUnit - 40, y, 7, bold, GREY);
    right("UNIT", cUnit, y, 7, bold, GREY);
    if (vatRegistered) right("VAT", cVat, y, 7, bold, GREY);
    right("NET", xr, y, 7, bold, GREY);
    y -= 6;
    page.drawLine({ start: { x: M, y }, end: { x: xr, y }, thickness: 1.5, color: INK });
    y -= 14;
  };
  const newPage = () => {
    page = pdf.addPage([A4.w, A4.h]);
    y = A4.h - M;
    text(`${inv.invoice_number ?? "Invoice"} continued`, M, y, 9, bold, GREY);
    y -= 24;
  };
  header();

  for (const l of lines) {
    const desc = wrap(`${l.description}${l.part_number ? `  (${l.part_number})` : ""}`, font, 9.5, descW - 46);
    const h = desc.length * 12 + 8;
    if (y - h < M + 40) {
      newPage();
      header();
    }
    text(LINE_TYPE_LABELS[l.type].toUpperCase(), M, y, 6.5, bold, GREY);
    desc.forEach((d, i) => text(d, M + 46, y - i * 12, 9.5));
    const qty = `${Number(l.quantity)}${l.type === "labour" ? " h" : ""}`;
    right(qty, vatRegistered ? cQty : cUnit - 40, y);
    right(money(l.unit_price_pence), cUnit, y);
    if (vatRegistered) right(l.vat_rate_bp ? `${bpToPercent(l.vat_rate_bp)}%` : "-", cVat, y, 9.5, font, GREY);
    right(money(l.line_total_pence ?? 0), xr, y);
    y -= h - 4;
    page.drawLine({ start: { x: M, y: y + 6 }, end: { x: xr, y: y + 6 }, thickness: 0.5, color: RULE });
    y -= 6;
  }

  // ---- Totals -----------------------------------------------------------
  const totals = documentTotals(
    lines.map((l) => ({ quantity: Number(l.quantity), unit_price_pence: l.unit_price_pence, vat_rate_bp: l.vat_rate_bp })),
    inv.discount_pence,
  );
  const paid = successfulPayments(payments);
  const rows: [string, string, boolean?][] = [["Subtotal", money(totals.subtotal)]];
  if (vatRegistered) for (const v of totals.vatByRate) rows.push([v.rateBp ? `VAT ${bpToPercent(v.rateBp)}% on ${money(v.net)}` : `No VAT on ${money(v.net)}`, money(v.vat)]);
  if (inv.discount_pence > 0) rows.push(["Discount", `-${money(inv.discount_pence)}`]);
  const needed = rows.length * 14 + 40 + (paid.length + refunds.length) * 13 + 30;
  if (y - needed < M + 60) newPage();
  y -= 4;
  const tl = xr - 220;
  for (const [k, v] of rows) {
    text(k, tl, y, 9.5, font, GREY);
    right(v, xr, y);
    y -= 14;
  }
  page.drawLine({ start: { x: tl, y: y + 8 }, end: { x: xr, y: y + 8 }, thickness: 1.5, color: INK });
  y -= 8;
  text("Total", tl, y, 13, bold);
  right(money(inv.total_pence), xr, y, 13, bold);
  y -= 18;
  for (const p of paid) {
    const card = p.card_type ? ` ${p.card_type}${p.last_4 ? ` ${p.last_4}` : ""}` : "";
    text(`Paid by ${PAYMENT_METHOD_LABELS[p.method].toLowerCase()}${card} ${p.paid_at ? formatDate(p.paid_at) : ""}`, tl, y, 9, font, GREEN);
    right(`-${money(p.amount_pence)}`, xr, y, 9, font, GREEN);
    y -= 13;
  }
  for (const r of refunds.filter((x) => x.status === "successful")) {
    text(`Refunded ${formatDate(r.created_at)}`, tl, y, 9, font, rgb(0.8, 0.1, 0.1));
    right(`+${money(r.amount_pence)}`, xr, y, 9, font, rgb(0.8, 0.1, 0.1));
    y -= 13;
  }
  if (inv.status !== "void" && inv.status !== "refunded") {
    text("Balance due", tl, y - 2, 11, bold);
    right(money(inv.balance_due_pence), xr, y - 2, 11, bold, inv.balance_due_pence > 0 ? ORANGE : GREEN);
    y -= 20;
  }

  // ---- Stamp ------------------------------------------------------------
  const stamp =
    inv.status === "paid"
      ? { t: "PAID", c: GREEN }
      : inv.status === "void"
        ? { t: "VOID", c: rgb(0.8, 0.1, 0.1) }
        : inv.status === "refunded"
          ? { t: "REFUNDED", c: rgb(0.8, 0.1, 0.1) }
          : null;
  if (stamp) {
    const sy = y + 70;
    const sw = bold.widthOfTextAtSize(stamp.t, 34) + 24;
    page.drawRectangle({ x: M + 20, y: sy - 10, width: sw, height: 46, borderColor: stamp.c, borderWidth: 3, rotate: degrees(-8), opacity: 0, borderOpacity: 0.85 });
    page.drawText(stamp.t, { x: M + 32, y: sy - 1, size: 34, font: bold, color: stamp.c, rotate: degrees(-8), opacity: 0.85 });
    if (inv.status === "paid" && inv.paid_at) text(`on ${formatDate(inv.paid_at)}`, M + 34, sy - 36, 9, font, stamp.c);
    if (inv.status === "void" && inv.void_reason) text(inv.void_reason.slice(0, 80), M + 34, sy - 36, 9, font, stamp.c);
  }

  // ---- Notes, payment details, terms -------------------------------------
  const blocks: { title: string; body: string }[] = [];
  if (inv.notes) blocks.push({ title: "Notes", body: inv.notes });
  if (inv.balance_due_pence > 0 && inv.status !== "void") {
    const bank = [
      biz.bank_account_name && `Account name: ${biz.bank_account_name}`,
      biz.bank_sort_code && `Sort code: ${biz.bank_sort_code}`,
      biz.bank_account_number && `Account number: ${biz.bank_account_number}`,
      inv.invoice_number && `Reference: ${inv.invoice_number}`,
    ].filter(Boolean);
    const body = [biz.payment_terms, bank.join("\n")].filter(Boolean).join("\n");
    if (body) blocks.push({ title: "How to pay", body });
  }
  if (biz.terms_and_conditions) blocks.push({ title: "Terms", body: biz.terms_and_conditions });
  y -= 10;
  for (const b of blocks) {
    const small = b.title === "Terms";
    const size = small ? 7.5 : 9;
    const ls = wrap(b.body, font, size, A4.w - 2 * M);
    if (y - 14 < M + 30) newPage();
    label(b.title, M, y);
    y -= 12;
    for (const l of ls) {
      if (y < M + 24) newPage();
      text(l, M, y, size, font, small ? GREY : INK);
      y -= size + 3;
    }
    y -= 10;
  }

  // ---- Footer on every page ---------------------------------------------
  const pages = pdf.getPages();
  const footer = pdfSafe([biz.footer, biz.company_number && `Company no. ${biz.company_number}`].filter(Boolean).join("  ·  "));
  pages.forEach((p, i) => {
    p.drawRectangle({ x: 0, y: 0, width: A4.w, height: 4, color: ORANGE });
    if (footer) p.drawText(footer.slice(0, 140), { x: M, y: 16, size: 7.5, font, color: GREY });
    const n = `Page ${i + 1} of ${pages.length}`;
    p.drawText(n, { x: A4.w - M - font.widthOfTextAtSize(n, 7.5), y: 16, size: 7.5, font, color: GREY });
  });

  return pdf.save();
}

export function invoiceFileName(number: string | null, reg: string) {
  return `${(number ?? "invoice").replace(/[^A-Za-z0-9-]/g, "")}-${reg.replace(/[^A-Z0-9]/gi, "")}.pdf`;
}

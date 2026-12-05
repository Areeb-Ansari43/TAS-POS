import "server-only";
import { PDFDocument, StandardFonts, rgb, degrees, type PDFFont, type PDFPage, type PDFImage } from "pdf-lib";
import { bpToPercent, formatPence } from "@/lib/money";
import { documentTotals, LINE_TYPE_LABELS } from "@/lib/vat";
import { formatReg } from "@/lib/reg";
import { formatDate, formatMileage, PAYMENT_METHOD_LABELS } from "@/lib/records";
import type { BusinessSettings } from "@/lib/settings";
import { logoUrl } from "@/lib/settings";
import { successfulPayments, type LoadedInvoice } from "@/lib/invoices";
import qrcode from "qrcode-generator";

/**
 * The invoice as an A4 PDF. Built with pdf-lib's standard fonts so it runs on
 * Cloudflare Workers with no native code and no font files.
 */

const A4 = { w: 595.28, h: 841.89 };
const M = 40; // margin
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

const DARK = rgb(0.078, 0.078, 0.078);
const TINT = rgb(0.996, 0.937, 0.894); // light orange
const ZEBRA = rgb(0.972, 0.972, 0.972);
const PANEL = rgb(0.955, 0.955, 0.955);
const RED = rgb(0.78, 0.12, 0.12);
const WHITE = rgb(1, 1, 1);
const MUTED_ON_DARK = rgb(0.68, 0.68, 0.68);

/** QR code drawn as squares, so it stays sharp at any print size. */
function drawQr(page: PDFPage, value: string, x: number, y: number, size: number) {
  const qr = qrcode(0, "M");
  qr.addData(value);
  qr.make();
  const n = qr.getModuleCount();
  const cell = size / n;
  for (let r = 0; r < n; r++) {
    for (let c = 0; c < n; c++) {
      if (qr.isDark(r, c)) page.drawRectangle({ x: x + c * cell, y: y + size - (r + 1) * cell, width: cell + 0.05, height: cell + 0.05, color: DARK });
    }
  }
}

/** A filled rectangle with rounded corners (pdf-lib has no radius option for rectangles). */
function roundRect(page: PDFPage, x: number, y: number, w: number, h: number, r: number, color: ReturnType<typeof rgb>, border?: ReturnType<typeof rgb>) {
  const k = 0.5523 * r;
  const path = [
    `M ${r} 0`,
    `L ${w - r} 0`,
    `C ${w - r + k} 0 ${w} ${r - k} ${w} ${r}`,
    `L ${w} ${h - r}`,
    `C ${w} ${h - r + k} ${w - r + k} ${h} ${w - r} ${h}`,
    `L ${r} ${h}`,
    `C ${r - k} ${h} 0 ${h - r + k} 0 ${h - r}`,
    `L 0 ${r}`,
    `C 0 ${r - k} ${r - k} 0 ${r} 0`,
    "Z",
  ].join(" ");
  // drawSvgPath's y axis points down from (x, y): start at the top-left corner.
  page.drawSvgPath(path, { x, y: y + h, color, borderColor: border, borderWidth: border ? 0.8 : 0, scale: 1 });
}

export type InvoicePdfOptions = { publicUrl?: string | null };

export async function renderInvoicePdf({ invoice: inv, lines, payments, refunds }: LoadedInvoice, live: Partial<BusinessSettings>, opts: InvoicePdfOptions = {}): Promise<Uint8Array> {
  // Issued invoices always show the business details as they were when issued.
  const biz = { ...live, ...(inv.business_snapshot ?? {}) } as BusinessSettings & { footer?: string | null };
  const vatRegistered = Boolean(biz.vat_registered);
  const bizName = biz.trading_name || biz.business_name || "The Auto Surgeon";

  const pdf = await PDFDocument.create();
  pdf.setTitle(`Invoice ${inv.invoice_number ?? ""} - ${bizName}`.trim());
  pdf.setAuthor(pdfSafe(bizName));
  pdf.setCreator("The Auto Surgeon POS");
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const black = await pdf.embedFont(StandardFonts.HelveticaBoldOblique);
  const logo = await loadLogo(pdf, biz.logo_path ?? null);

  const W = A4.w;
  const xr = W - M;
  const FOOT = 46; // footer band height
  let page: PDFPage = pdf.addPage([A4.w, A4.h]);
  let y = 0;

  const text = (s: string, x: number, yy: number, size = 9.5, f: PDFFont = font, color = INK) => page.drawText(pdfSafe(s), { x, y: yy, size, font: f, color });
  const right = (s: string, xRight: number, yy: number, size = 9.5, f: PDFFont = font, color = INK) => {
    const t = pdfSafe(s);
    page.drawText(t, { x: xRight - f.widthOfTextAtSize(t, size), y: yy, size, font: f, color });
  };
  const center = (s: string, cx: number, yy: number, size = 9.5, f: PDFFont = font, color = INK) => {
    const t = pdfSafe(s);
    page.drawText(t, { x: cx - f.widthOfTextAtSize(t, size) / 2, y: yy, size, font: f, color });
  };
  const label = (s: string, x: number, yy: number, color = GREY) => text(s.toUpperCase(), x, yy, 7, bold, color);

  const status = inv.status;
  const pill =
    status === "paid"
      ? { t: "PAID", bg: GREEN }
      : status === "void"
        ? { t: "VOID", bg: RED }
        : status === "refunded"
          ? { t: "REFUNDED", bg: RED }
          : status === "draft"
            ? { t: "DRAFT", bg: GREY }
            : status === "part_paid"
              ? { t: "PART PAID", bg: ORANGE }
              : { t: "PAYMENT DUE", bg: ORANGE };

  // ---- Header band ------------------------------------------------------
  const BAND = 126;
  page.drawRectangle({ x: 0, y: A4.h - BAND, width: W, height: BAND, color: DARK });
  page.drawRectangle({ x: 0, y: A4.h - BAND - 5, width: W, height: 5, color: ORANGE });
  // Subtle diagonal stripes on the right of the band.
  for (let i = 0; i < 7; i++) {
    const sx = W - 210 + i * 30;
    page.drawLine({ start: { x: sx, y: A4.h - BAND }, end: { x: sx + 60, y: A4.h }, thickness: 10, color: rgb(1, 1, 1), opacity: 0.025 });
  }
  if (logo) {
    const h = 84;
    const w = Math.min(230, (logo.width / logo.height) * h);
    page.drawImage(logo, { x: M - 4, y: A4.h - BAND / 2 - h / 2, width: w, height: h });
  } else {
    page.drawText(pdfSafe(bizName.toUpperCase()), { x: M, y: A4.h - 66, size: 24, font: black, color: WHITE });
    page.drawRectangle({ x: M, y: A4.h - 80, width: 46, height: 3, color: ORANGE });
  }
  right(status === "draft" ? "DRAFT INVOICE" : "INVOICE", xr, A4.h - 54, 30, black, WHITE);
  right(inv.invoice_number ?? "Not issued yet", xr, A4.h - 74, 13, bold, ORANGE);
  {
    const pw = bold.widthOfTextAtSize(pill.t, 8) + 18;
    roundRect(page, xr - pw, A4.h - 104, pw, 17, 8.5, pill.bg);
    text(pill.t, xr - pw + 9, A4.h - 98.5, 8, bold, WHITE);
  }
  y = A4.h - BAND - 5 - 30;

  // ---- From / Bill to / Vehicle -----------------------------------------
  const colW = (W - 2 * M - 30) / 3;
  const c1 = M;
  const c2 = M + colW + 15;
  const c3 = M + 2 * (colW + 15);
  label("From", c1, y, ORANGE);
  label("Bill to", c2, y, ORANGE);
  label("Vehicle", c3, y, ORANGE);
  y -= 15;
  const column = (x: number, first: string, rest: string[]) => {
    let yy = y;
    for (const l of wrap(first, bold, 10.5, colW)) {
      text(l, x, yy, 10.5, bold);
      yy -= 13;
    }
    for (const r of rest.filter(Boolean)) {
      for (const l of wrap(r, font, 8.5, colW)) {
        text(l, x, yy, 8.5, font, GREY);
        yy -= 11;
      }
    }
    return yy;
  };
  const fromEnd = column(c1, bizName, [
    [biz.address_line1, biz.address_line2].filter(Boolean).join(", "),
    [biz.town, biz.county, biz.postcode].filter(Boolean).join(", "),
    biz.phone ?? "",
    biz.email ?? "",
    vatRegistered && biz.vat_number ? `VAT reg. ${biz.vat_number}` : "",
  ]);
  const billEnd = column(c2, inv.customer_name, [inv.customer_address ?? "", inv.customer_phone ?? "", inv.customer_email ?? ""]);
  let vy = y - 6;
  const reg = pdfSafe(formatReg(inv.vehicle_reg));
  const regW = Math.max(86, bold.widthOfTextAtSize(reg, 14) + 26);
  roundRect(page, c3, vy - 7, regW, 22, 3, rgb(0.98, 0.8, 0.05), INK);
  page.drawRectangle({ x: c3 + 0.8, y: vy - 6.2, width: 10, height: 20.4, color: rgb(0.0, 0.25, 0.65) });
  text("UK", c3 + 1.6, vy - 1, 5, bold, WHITE);
  center(reg, c3 + 10 + (regW - 10) / 2, vy - 1, 14, bold);
  vy -= 24;
  const mm = inv.vehicle_make_model ?? [inv.vehicle?.make, inv.vehicle?.model].filter(Boolean).join(" ");
  if (mm) {
    for (const l of wrap(mm, bold, 10.5, colW)) {
      text(l, c3, vy, 10.5, bold);
      vy -= 13;
    }
  }
  if (inv.mileage !== null) {
    text(`Mileage ${formatMileage(inv.mileage)}`, c3, vy, 8.5, font, GREY);
    vy -= 11;
  }
  y = Math.min(fromEnd, billEnd, vy) - 14;

  // ---- Details strip ----------------------------------------------------
  const facts: [string, string][] = [
    ["Invoice no.", inv.invoice_number ?? "Draft"],
    ["Issued", inv.issue_date ? formatDate(inv.issue_date) : "-"],
    status === "paid" && inv.paid_at ? ["Paid on", formatDate(inv.paid_at)] : ["Due", inv.due_date ? formatDate(inv.due_date) : "On receipt"],
    ["Job", inv.job?.job_number ?? "-"],
  ];
  roundRect(page, M, y - 34, W - 2 * M, 40, 6, PANEL);
  const fw = (W - 2 * M) / facts.length;
  facts.forEach(([k, v], i) => {
    const fx = M + 14 + i * fw;
    label(k, fx, y - 8);
    text(v, fx, y - 23, 10.5, bold);
    if (i) page.drawLine({ start: { x: M + i * fw, y: y - 28 }, end: { x: M + i * fw, y: y - 0 }, thickness: 0.6, color: RULE });
  });
  y -= 58;

  // ---- Lines table ------------------------------------------------------
  const cNet = xr - 10;
  const cVat = xr - 78;
  const cUnit = vatRegistered ? xr - 120 : xr - 90;
  const cQty = cUnit - 70;
  const descX = M + 62;
  const descW = cQty - 30 - descX;

  const header = () => {
    roundRect(page, M, y - 8, W - 2 * M, 22, 4, DARK);
    text("ITEM", M + 10, y - 1, 7.5, bold, WHITE);
    text("DESCRIPTION", descX, y - 1, 7.5, bold, WHITE);
    right("QTY", cQty, y - 1, 7.5, bold, WHITE);
    right("UNIT PRICE", cUnit, y - 1, 7.5, bold, WHITE);
    if (vatRegistered) right("VAT", cVat, y - 1, 7.5, bold, WHITE);
    right("AMOUNT", cNet, y - 1, 7.5, bold, WHITE);
    y -= 28;
  };
  const newPage = () => {
    page = pdf.addPage([A4.w, A4.h]);
    page.drawRectangle({ x: 0, y: A4.h - 44, width: W, height: 44, color: DARK });
    page.drawRectangle({ x: 0, y: A4.h - 47, width: W, height: 3, color: ORANGE });
    text(pdfSafe(bizName.toUpperCase()), M, A4.h - 27, 11, black, WHITE);
    right(`${inv.invoice_number ?? "Invoice"} continued`, xr, A4.h - 27, 9, bold, MUTED_ON_DARK);
    y = A4.h - 76;
  };
  const room = (h: number) => {
    if (y - h < FOOT + 24) {
      newPage();
      return true;
    }
    return false;
  };
  header();

  lines.forEach((l, i) => {
    const desc = wrap(`${l.description}${l.part_number ? `  (${l.part_number})` : ""}`, font, 9.5, descW);
    const h = Math.max(1, desc.length) * 12 + 12;
    if (room(h)) header();
    if (i % 2 === 1) page.drawRectangle({ x: M, y: y - h + 12, width: W - 2 * M, height: h, color: ZEBRA });
    const tag = LINE_TYPE_LABELS[l.type].toUpperCase();
    const tw = bold.widthOfTextAtSize(tag, 6.5) + 10;
    roundRect(page, M + 8, y - 3.5, tw, 12, 6, TINT);
    text(tag, M + 13, y, 6.5, bold, ORANGE);
    desc.forEach((d, j) => text(d, descX, y - j * 12, 9.5));
    const qty = `${Number(l.quantity)}${l.type === "labour" ? " hr" : ""}`;
    right(qty, cQty, y);
    right(money(l.unit_price_pence), cUnit, y);
    if (vatRegistered) right(l.vat_rate_bp ? `${bpToPercent(l.vat_rate_bp)}%` : "0%", cVat, y, 9.5, font, GREY);
    right(money(l.line_total_pence ?? 0), cNet, y, 9.5, bold);
    y -= h;
  });
  if (!lines.length) {
    text("No items on this invoice.", descX, y, 9.5, font, GREY);
    y -= 20;
  }
  page.drawLine({ start: { x: M, y: y + 6 }, end: { x: xr, y: y + 6 }, thickness: 1, color: RULE });
  y -= 10;

  // ---- Totals (right) + payments (left) ---------------------------------
  const totals = documentTotals(
    lines.map((l) => ({ quantity: Number(l.quantity), unit_price_pence: l.unit_price_pence, vat_rate_bp: l.vat_rate_bp })),
    inv.discount_pence,
  );
  const paid = successfulPayments(payments);
  const doneRefunds = refunds.filter((x) => x.status === "successful");
  const rows: [string, string][] = [["Subtotal", money(totals.subtotal)]];
  if (inv.discount_pence > 0) rows.push(["Discount", `-${money(inv.discount_pence)}`]);
  if (vatRegistered) for (const v of totals.vatByRate) rows.push([v.rateBp ? `VAT ${bpToPercent(v.rateBp)}%` : "No VAT", money(v.vat)]);

  const boxW = 230;
  const tl = xr - boxW;
  const totalsH = rows.length * 16 + 34 + 62;
  const leftH = (paid.length + doneRefunds.length) * 14 + (paid.length || doneRefunds.length ? 24 : 0);
  room(Math.max(totalsH, leftH) + 10);
  const topY = y;
  for (const [k, v] of rows) {
    text(k, tl + 4, y, 9.5, font, GREY);
    right(v, xr - 4, y, 9.5);
    y -= 16;
  }
  page.drawLine({ start: { x: tl, y: y + 8 }, end: { x: xr, y: y + 8 }, thickness: 1.2, color: INK });
  y -= 10;
  text("Total", tl + 4, y, 13, bold);
  right(money(inv.total_pence), xr - 4, y, 13, bold);
  y -= 20;

  // Big amount-due box.
  const owing = inv.balance_due_pence > 0 && status !== "void" && status !== "draft";
  const settled = status === "paid";
  const boxColor = status === "void" || status === "refunded" ? RED : settled ? GREEN : status === "draft" ? GREY : ORANGE;
  roundRect(page, tl, y - 40, boxW, 50, 8, boxColor);
  if (settled) {
    text("PAID IN FULL", tl + 14, y - 10, 8, bold, WHITE);
    text("Thank you!", tl + 14, y - 28, 15, black, WHITE);
    right(money(inv.total_pence), xr - 14, y - 26, 18, bold, WHITE);
  } else if (status === "void") {
    text("THIS INVOICE IS VOID", tl + 14, y - 10, 8, bold, WHITE);
    text(pdfSafe(inv.void_reason ?? "Not payable").slice(0, 38), tl + 14, y - 27, 10, bold, WHITE);
  } else if (status === "refunded") {
    text("REFUNDED", tl + 14, y - 10, 8, bold, WHITE);
    right(money(inv.refunded_pence ?? 0), xr - 14, y - 26, 18, bold, WHITE);
  } else {
    text(owing ? "AMOUNT DUE" : "BALANCE", tl + 14, y - 10, 8, bold, WHITE);
    if (inv.due_date && owing) text(`by ${formatDate(inv.due_date)}`, tl + 14, y - 27, 9, font, WHITE);
    right(money(inv.balance_due_pence), xr - 14, y - 26, 20, bold, WHITE);
  }
  const totalsEnd = y - 52;

  // Payments received, on the left.
  let py = topY;
  if (paid.length || doneRefunds.length) {
    label("Payments received", M, py, GREEN);
    py -= 15;
    for (const p of paid) {
      const card = p.card_type ? ` ${p.card_type}${p.last_4 ? ` **** ${p.last_4}` : ""}` : "";
      text(`${PAYMENT_METHOD_LABELS[p.method]}${card}`, M, py, 9, bold);
      text(p.paid_at ? formatDate(p.paid_at) : "", M + 150, py, 8.5, font, GREY);
      right(money(p.amount_pence), tl - 24, py, 9, bold, GREEN);
      py -= 14;
    }
    for (const r of doneRefunds) {
      text("Refund", M, py, 9, bold, RED);
      text(formatDate(r.created_at), M + 150, py, 8.5, font, GREY);
      right(`-${money(r.amount_pence)}`, tl - 24, py, 9, bold, RED);
      py -= 14;
    }
  }
  y = Math.min(totalsEnd, py) - 14;

  // ---- Notes ------------------------------------------------------------
  if (inv.notes) {
    const ls = wrap(inv.notes, font, 9, W - 2 * M - 24);
    room(ls.length * 12 + 34);
    const h = ls.length * 12 + 26;
    roundRect(page, M, y - h + 10, W - 2 * M, h, 6, TINT);
    label("Notes", M + 12, y - 4, ORANGE);
    ls.forEach((l, i) => text(l, M + 12, y - 18 - i * 12, 9));
    y -= h + 10;
  }

  // ---- How to pay + QR --------------------------------------------------
  const qrUrl = opts.publicUrl && status !== "draft" ? opts.publicUrl : null;
  const bank: [string, string][] = owing
    ? ([
        ["Account name", biz.bank_account_name ?? ""],
        ["Sort code", biz.bank_sort_code ?? ""],
        ["Account no.", biz.bank_account_number ?? ""],
        ["Reference", inv.invoice_number ?? ""],
      ].filter(([, v]) => v) as [string, string][])
    : [];
  const termsLines = owing && biz.payment_terms ? wrap(biz.payment_terms, font, 8.5, 260) : [];
  let thanked = false;
  if (bank.length > 1 || termsLines.length || qrUrl) {
    const bankH = 46 + (bank.length > 1 ? bank.length * 13 : 0) + Math.min(termsLines.length, bank.length > 1 ? 1 : 4) * 11;
    const h = qrUrl ? 104 : Math.max(64, bankH);
    room(h + 10);
    const leftW = qrUrl ? W - 2 * M - 168 : W - 2 * M;
    if (bank.length > 1 || termsLines.length) {
      roundRect(page, M, y - h, leftW, h, 8, rgb(1, 1, 1), RULE);
      page.drawRectangle({ x: M + 0.8, y: y - h + 10, width: 3, height: h - 20, color: ORANGE });
      label("How to pay", M + 16, y - 18, ORANGE);
      let by = y - 34;
      if (bank.length > 1) {
        for (const [k, v] of bank) {
          text(k, M + 16, by, 8.5, font, GREY);
          text(v, M + 96, by, 9.5, bold);
          by -= 13;
        }
      }
      for (const l of termsLines.slice(0, bank.length > 1 ? 1 : 4)) {
        text(l, M + 16, by - 2, 8.5, font, GREY);
        by -= 11;
      }
    } else {
      thanked = true;
      roundRect(page, M, y - h, leftW, h, 8, TINT);
      text("Thanks for choosing", M + 18, y - 40, 11, font, GREY);
      text(pdfSafe(bizName), M + 18, y - 62, 20, black, INK);
      text("Keep this invoice for your service history.", M + 18, y - 82, 9, font, GREY);
    }
    if (qrUrl) {
      const qx = xr - 156;
      roundRect(page, qx, y - h, 156, h, 8, rgb(1, 1, 1), RULE);
      drawQr(page, qrUrl, qx + 10, y - h + 12, 80);
      text("Save this", qx + 98, y - 36, 9, bold);
      text("invoice", qx + 98, y - 48, 9, bold);
      text("Scan to", qx + 98, y - 66, 7.5, font, GREY);
      text("download", qx + 98, y - 76, 7.5, font, GREY);
      text("the PDF", qx + 98, y - 86, 7.5, font, GREY);
    }
    y -= h + 16;
  }

  // ---- Thank you + terms ------------------------------------------------
  if (!thanked) {
    room(30);
    center(`Thank you for your business - ${pdfSafe(bizName)}`, W / 2, y - 4, 10, black, ORANGE);
    y -= 24;
  }
  if (biz.terms_and_conditions) {
    const ls = wrap(biz.terms_and_conditions, font, 7, W - 2 * M);
    room(Math.min(ls.length, 6) * 9 + 14);
    label("Terms", M, y);
    y -= 11;
    for (const l of ls) {
      room(9);
      text(l, M, y, 7, font, GREY);
      y -= 9;
    }
  }

  // ---- Watermark for void / draft ---------------------------------------
  if (status === "void" || status === "draft") {
    const t = status === "void" ? "VOID" : "DRAFT";
    for (const pg of pdf.getPages()) {
      const size = 130;
      const tw = black.widthOfTextAtSize(t, size);
      pg.drawText(t, { x: W / 2 - (tw / 2) * 0.82, y: A4.h / 2 - tw * 0.3, size, font: black, color: status === "void" ? RED : GREY, rotate: degrees(35), opacity: 0.08 });
    }
  }

  // ---- Footer band on every page ----------------------------------------
  const pages = pdf.getPages();
  const foot1 = pdfSafe([bizName, [biz.address_line1, biz.town, biz.postcode].filter(Boolean).join(", "), biz.phone, biz.website].filter(Boolean).join("   |   "));
  const foot2 = pdfSafe([biz.footer ?? live.invoice_footer, biz.company_number && `Company no. ${biz.company_number}`, vatRegistered && biz.vat_number && `VAT ${biz.vat_number}`].filter(Boolean).join("   |   "));
  pages.forEach((p, i) => {
    p.drawRectangle({ x: 0, y: 0, width: W, height: FOOT, color: DARK });
    p.drawRectangle({ x: 0, y: FOOT, width: W, height: 3, color: ORANGE });
    const t1 = foot1.slice(0, 120);
    p.drawText(t1, { x: M, y: foot2 ? 26 : 19, size: 7.5, font: bold, color: WHITE });
    if (foot2) p.drawText(foot2.slice(0, 140), { x: M, y: 13, size: 7, font, color: MUTED_ON_DARK });
    const n = `Page ${i + 1} of ${pages.length}`;
    p.drawText(n, { x: W - M - font.widthOfTextAtSize(n, 7.5), y: 19, size: 7.5, font, color: MUTED_ON_DARK });
  });

  return pdf.save();
}

export function invoiceFileName(number: string | null, reg: string) {
  return `${(number ?? "invoice").replace(/[^A-Za-z0-9-]/g, "")}-${reg.replace(/[^A-Z0-9]/gi, "")}.pdf`;
}

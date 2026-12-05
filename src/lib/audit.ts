import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";

export type AuditAction =
  | "auth.login"
  | "auth.login_failed"
  | "auth.code_sent"
  | "auth.code_failed"
  | "auth.logout"
  | "auth.device_trusted"
  | "auth.device_revoked"
  | "staff.create"
  | "staff.update"
  | "settings.logo"
  | "settings.update"
  | "customer.create"
  | "customer.update"
  | "vehicle.update"
  | "vehicle.lookup"
  | "job.create"
  | "job.update"
  | "job.status"
  | "job.mot"
  | "cash.count"
  | "stock.part"
  | "stock.adjust"
  | "report.export"
  | "estimate.create"
  | "estimate.issue"
  | "estimate.approve"
  | "estimate.decline"
  | "invoice.create"
  | "invoice.issue"
  | "invoice.void"
  | "payment.record"
  | "payment.card_start"
  | "payment.card_cancel"
  | "payment.card_manual"
  | "payment.refund"
  | "reader.pair"
  | "reader.unpair";

/** Append to the audit log. Never throws: auditing must not break the till. */
export async function audit(
  action: AuditAction,
  entity: string,
  entityId: string | null,
  userId: string | null,
  details: Record<string, unknown> = {},
) {
  try {
    const admin = createAdminClient();
    const { error } = await admin
      .from("audit_log")
      .insert({ action, entity, entity_id: entityId, user_id: userId, details });
    if (error) console.error("[audit] failed", action, error.message);
  } catch (e) {
    console.error("[audit] failed", action, e);
  }
}

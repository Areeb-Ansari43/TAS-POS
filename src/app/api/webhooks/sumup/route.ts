import { checkWebhookSignature, verifyCardPayment } from "@/lib/sumup/card-payments";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * SumUp calls this when a reader payment finishes (event solo.transaction.updated).
 * SumUp says to always confirm a webhook with its API, so the body is never
 * trusted: it only tells us which payment to re-check with SumUp.
 */
export async function POST(req: Request) {
  const url = new URL(req.url);
  const id = url.searchParams.get("p") ?? "";
  const sig = url.searchParams.get("s") ?? "";
  if (!UUID.test(id) || !(await checkWebhookSignature(id, sig))) return new Response(null, { status: 404 });

  try {
    const body = (await req.json().catch(() => null)) as { event_type?: string } | null;
    if (body?.event_type && body.event_type !== "solo.transaction.updated") return new Response(null, { status: 204 });
    const r = await verifyCardPayment(id);
    // Still pending at SumUp: a non-2xx makes SumUp retry later. The till also checks.
    return new Response(null, { status: r.status === "pending" ? 503 : 204 });
  } catch {
    return new Response(null, { status: 503 });
  }
}

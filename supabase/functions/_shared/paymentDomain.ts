export type FeeRule = {
  verified: boolean;
  rateBps: number;
  fixedCents: number;
  taxBps: number;
  paymentTypes: string[];
  installments: number;
  validUntil: string;
};
export function splitQuote(
  totalCents: number,
  rule: FeeRule,
  now = Date.now(),
) {
  if (!Number.isSafeInteger(totalCents) || totalCents <= 0)
    throw Error("Importe de renta inválido.");
  if (
    !rule?.verified ||
    ![rule.rateBps, rule.fixedCents, rule.taxBps].every(
      (n) => Number.isSafeInteger(n) && n >= 0,
    ) ||
    !rule.paymentTypes?.length ||
    rule.paymentTypes.some(
      (t) =>
        ![
          "credit_card",
          "debit_card",
          "prepaid_card",
          "account_money",
        ].includes(t),
    ) ||
    rule.installments !== 1 ||
    !(Date.parse(rule.validUntil) > now)
  )
    throw Error("La tarifa de cobro de este anfitrión aún no está verificada.");
  const administrationCents = Math.round((totalCents * 2000) / 10000);
  const processingBase =
    Math.round((totalCents * rule.rateBps) / 10000) + rule.fixedCents;
  const processingCents =
    processingBase + Math.round((processingBase * rule.taxBps) / 10000);
  if (processingCents > administrationCents)
    throw Error("La tarifa de procesamiento supera la comisión de Oficia.");
  return {
    totalCents,
    administrationCents,
    processingCents,
    marketplaceCents: administrationCents - processingCents,
    ownerNetCents: totalCents - administrationCents,
  };
}
export function cents(value: unknown) {
  const n = Number(value);
  return Number.isFinite(n) ? Math.round(n * 100) : NaN;
}
export function matchesPayment(
  order: {
    id: string;
    total_cents: number;
    collector_id: string;
    marketplace_cents: number;
    sandbox: boolean;
    payment_types: string[];
  },
  p: Record<string, any>,
) {
  const fee = (p.fee_details ?? [])
    .filter((f: any) => f.type === "application_fee")
    .reduce((sum: number, f: any) => sum + cents(f.amount), 0);
  return (
    String(p.external_reference) === order.id &&
    p.currency_id === "MXN" &&
    cents(p.transaction_amount) === order.total_cents &&
    String(p.collector_id) === order.collector_id &&
    typeof p.live_mode === "boolean" &&
    p.live_mode !== order.sandbox &&
    order.payment_types.includes(p.payment_type_id) &&
    Number(p.installments ?? 1) === 1 &&
    (p.status !== "approved" || fee === order.marketplace_cents)
  );
}
export async function hash(value: string) {
  return hex(
    await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value)),
  );
}
function hex(value: ArrayBuffer) {
  return [...new Uint8Array(value)]
    .map((x) => x.toString(16).padStart(2, "0"))
    .join("");
}
export async function validSignature(
  id: string,
  requestId: string,
  signature: string,
  secret: string,
  now = Date.now(),
) {
  const fields = Object.fromEntries(
    signature.split(",").map((x) => x.trim().split("=")),
  );
  if (
    !secret ||
    !id ||
    !requestId ||
    !/^\d+$/.test(fields.ts ?? "") ||
    !/^[a-f0-9]{64}$/i.test(fields.v1 ?? "")
  )
    return false;
  const stamp = Number(fields.ts);
  if (Math.abs(now - (stamp > 1e12 ? stamp : stamp * 1000)) > 600000)
    return false;
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["verify"],
  );
  const bytes = Uint8Array.from(fields.v1.match(/../g)!, (x) =>
    parseInt(String(x), 16),
  );
  return crypto.subtle.verify(
    "HMAC",
    key,
    bytes,
    new TextEncoder().encode(
      `id:${id.toLowerCase()};request-id:${requestId};ts:${fields.ts};`,
    ),
  );
}

import test from "node:test";
import assert from "node:assert/strict";
import {
  splitQuote,
  matchesPayment,
  validSignature,
} from "../supabase/functions/_shared/paymentDomain.ts";
import { paymentMetrics } from "../src/paymentMetrics.ts";
const rule = {
  verified: true,
  rateBps: 350,
  fixedCents: 400,
  taxBps: 1600,
  paymentTypes: ["credit_card"],
  installments: 1,
  validUntil: "2030-01-01T00:00:00Z",
};
test("Oficia absorbe pasarela dentro del 20%, dueño conserva 80%", () => {
  const q = splitQuote(10000, rule);
  assert.equal(q.ownerNetCents, 8000);
  assert.equal(q.processingCents, 870);
  assert.equal(q.marketplaceCents, 1130);
  assert.equal(q.ownerNetCents + q.processingCents + q.marketplaceCents, 10000);
});
test("centavos conservados para muchos importes", () => {
  for (let n = 5000; n < 20000; n += 17) {
    const q = splitQuote(n, rule);
    assert.equal(q.ownerNetCents + q.processingCents + q.marketplaceCents, n);
    assert.equal(q.ownerNetCents, n - Math.round(n * 0.2));
  }
});
test("rechaza tarifa no verificada, vencida, costosa o cuotas", () => {
  for (const bad of [
    { ...rule, verified: false },
    { ...rule, validUntil: "2020-01-01" },
    { ...rule, rateBps: 4000 },
    { ...rule, installments: 12 },
  ])
    assert.throws(() => splitQuote(10000, bad));
  assert.throws(() => splitQuote(NaN, rule));
});
const order = {
  id: "order",
  collector_id: "222",
  sandbox: true,
  total_cents: 10000,
  marketplace_cents: 1130,
  payment_types: ["credit_card"],
};
const payment = {
  id: "123",
  external_reference: "order",
  collector_id: 222,
  live_mode: false,
  currency_id: "MXN",
  transaction_amount: 100,
  status: "approved",
  payment_type_id: "credit_card",
  installments: 1,
  fee_details: [{ type: "application_fee", amount: 11.3 }],
};
test("no confirma pagos ajenos, alterados, sin comisión o de otro ambiente", () => {
  assert.ok(matchesPayment(order, payment));
  for (const patch of [
    { external_reference: "other" },
    { collector_id: 3 },
    { transaction_amount: 90 },
    { currency_id: "USD" },
    { live_mode: true },
    { fee_details: [] },
    { payment_type_id: "ticket" },
    { installments: 12 },
  ])
    assert.equal(matchesPayment(order, { ...payment, ...patch }), false);
});
test("firma webhook válida, caducidad, repetición con id distinto y firma falsa", async () => {
  const now = Date.now(),
    ts = String(now),
    secret = "only-for-unit-tests";
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const bytes = new Uint8Array(
    await crypto.subtle.sign(
      "HMAC",
      key,
      new TextEncoder().encode(`id:123;request-id:req;ts:${ts};`),
    ),
  );
  const sig = `ts=${ts},v1=${[...bytes].map((n) => n.toString(16).padStart(2, "0")).join("")}`;
  assert.equal(await validSignature("123", "req", sig, secret, now), true);
  assert.equal(await validSignature("124", "req", sig, secret, now), false);
  assert.equal(
    await validSignature("123", "req", sig, secret, now + 700000),
    false,
  );
  assert.equal(
    await validSignature("123", "req", "ts=1,v1=bad", secret, now),
    false,
  );
});
test("ingresos excluyen reservas impagadas, ajenas, reembolsadas y desfases", () => {
  const p = {
    owner_id: "owner",
    booking_id: "b",
    status: "approved",
    total_cents: 10000,
    administration_cents: 2000,
    owner_net_cents: 8000,
    actual_net_cents: 8000,
    refunded_cents: 0,
    paid_at: "2026-12-04T12:00:00Z",
  };
  const r = paymentMetrics(
    [
      p,
      { ...p, owner_id: "other" },
      { ...p, status: "pending" },
      { ...p, refunded_cents: 100 },
      { ...p, actual_net_cents: 7500 },
      { ...p, paid_at: null },
    ],
    "owner",
    "day",
    new Date("2026-12-04T20:00:00Z"),
  );
  assert.equal(r.netCents, 8000);
  assert.equal(r.settled.length, 1);
});

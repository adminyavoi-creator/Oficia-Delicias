export type SettledPayment = {
  owner_id: string;
  booking_id: string;
  status: string;
  total_cents: number;
  administration_cents: number;
  owner_net_cents: number;
  actual_net_cents: number | null;
  refunded_cents: number;
  paid_at: string | null;
};
export const chihuahuaDate = (date: Date) =>
  new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Chihuahua",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date);
export function paymentMetrics<T extends SettledPayment>(
  payments: T[],
  ownerId: string,
  period: "day" | "week" | "month",
  now = new Date(),
) {
  const today = chihuahuaDate(now),
    start = new Date(`${today}T12:00:00Z`);
  if (period === "week")
    start.setUTCDate(start.getUTCDate() - ((start.getUTCDay() + 6) % 7));
  if (period === "month") start.setUTCDate(1);
  const from = start.toISOString().slice(0, 10);
  const settled = payments.filter(
    (p) =>
      p.owner_id === ownerId &&
      p.status === "approved" &&
      p.refunded_cents === 0 &&
      p.actual_net_cents === p.owner_net_cents &&
      p.paid_at &&
      chihuahuaDate(new Date(p.paid_at)) >= from &&
      chihuahuaDate(new Date(p.paid_at)) <= today,
  );
  return {
    settled,
    grossCents: settled.reduce((a, p) => a + p.total_cents, 0),
    feeCents: settled.reduce((a, p) => a + p.administration_cents, 0),
    netCents: settled.reduce((a, p) => a + p.owner_net_cents, 0),
  };
}

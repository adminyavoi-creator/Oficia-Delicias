import { chihuahuaDate, type SettledPayment } from './paymentMetrics.ts';
export type Period = 'day' | 'week' | 'month';
export function periodStart(period: Period, now = new Date()) {
  const date = new Date(`${chihuahuaDate(now)}T12:00:00Z`);
  if (period === 'week') date.setUTCDate(date.getUTCDate() - ((date.getUTCDay() + 6) % 7));
  if (period === 'month') date.setUTCDate(1);
  return date.toISOString().slice(0, 10);
}
export type FinanceRow = SettledPayment & {
  id: string; sandbox: boolean; processing_cents: number; marketplace_cents: number;
  created_at: string; payment_id: string | null;
  bookings: { space_id: string; spaces: { name: string } | null } | null;
};
export function financeAnalytics(rows: FinanceRow[], period: Period, sandbox: boolean, spaceId = '', now = new Date()) {
  const from = periodStart(period, now), today = chihuahuaDate(now);
  const inPeriod = (date: string | null) => Boolean(date && chihuahuaDate(new Date(date)) >= from && chihuahuaDate(new Date(date)) <= today);
  const scope = rows.filter(p => p.sandbox === sandbox && (!spaceId || p.bookings?.space_id === spaceId));
  const settled = scope.filter(p => p.status === 'approved' && p.refunded_cents === 0 && p.actual_net_cents === p.owner_net_cents && inPeriod(p.paid_at));
  const activity = scope.filter(p => inPeriod(p.created_at) || inPeriod(p.paid_at));
  const sum = (key: 'total_cents' | 'owner_net_cents' | 'administration_cents' | 'processing_cents' | 'marketplace_cents') => settled.reduce((s,p) => s+p[key], 0);
  const byDate = new Map<string, { label: string; gross: number; net: number }>();
  for (let d = new Date(`${from}T12:00:00Z`); d.toISOString().slice(0,10) <= today; d.setUTCDate(d.getUTCDate()+1)) {
    const key = d.toISOString().slice(0,10); byDate.set(key,{label:key,gross:0,net:0});
  }
  const bySpace = new Map<string,{ id: string; name: string; net: number; count: number }>();
  for (const p of settled) {
    const point = byDate.get(chihuahuaDate(new Date(p.paid_at!)));
    if (point) { point.gross += p.total_cents; point.net += p.owner_net_cents; }
    const id=p.bookings?.space_id ?? 'removed'; const space=bySpace.get(id) ?? { id, name:p.bookings?.spaces?.name ?? 'Espacio retirado',net:0,count:0 };
    space.net+=p.owner_net_cents;space.count++;bySpace.set(id,space);
  }
  return {settled,activity,gross:sum('total_cents'),net:sum('owner_net_cents'),fee:sum('administration_cents'),processing:sum('processing_cents'),marketplace:sum('marketplace_cents'),series:[...byDate.values()],spaces:[...bySpace.values()].sort((a,b)=>b.net-a.net)};
}

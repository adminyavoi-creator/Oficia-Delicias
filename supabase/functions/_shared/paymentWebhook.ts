// Notification fields locate a record; only the provider GET authorizes any change.
export async function resolveWebhookPayment(
  orderId: string | null,
  collectorId: unknown,
  paymentId: string,
  deps: {
    findOrder: (id: string) => Promise<any>;
    findCollectorOrder: (collector: string) => Promise<any>;
    credentials: (owner: string) => Promise<{token: string}>;
    fetchPayment: (id: string, token: string) => Promise<any>;
  },
) {
  if (orderId && !/^[0-9a-f]{8}-[0-9a-f-]{27}$/i.test(orderId)) return null;
  if (!orderId && !/^\d+$/.test(String(collectorId ?? ''))) return null;
  const candidate = orderId ? await deps.findOrder(orderId) : await deps.findCollectorOrder(String(collectorId));
  if (!candidate) return null;
  const credentials = await deps.credentials(candidate.owner_id);
  const payment = await deps.fetchPayment(paymentId, credentials.token);
  const order = orderId ? candidate : await deps.findOrder(String(payment.external_reference ?? ''));
  if (!order || String(payment.id) !== paymentId || String(payment.collector_id) !== order.collector_id || order.owner_id !== candidate.owner_id || order.id !== String(payment.external_reference)) {
    throw Error('La notificación no corresponde a una reserva de esta cuenta.');
  }
  return {order, payment};
}

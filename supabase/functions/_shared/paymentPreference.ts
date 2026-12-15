export function checkoutPreferenceURL(preference: Record<string, any>) {
  if (typeof preference.init_point !== 'string') throw Error('Mercado Pago no devolvió un enlace de pago.');
  const url = new URL(preference.init_point);
  if (url.protocol !== 'https:' || !['www.mercadopago.com.mx','www.mercadopago.com'].includes(url.hostname) || url.username || url.password || url.port || url.pathname !== '/checkout/v1/redirect') {
    throw Error('No se pudo generar un enlace seguro.');
  }
  return url.href;
}
export function restoredPreferenceURL(order: Record<string, any>, preference: Record<string, any>) {
  if (String(preference.id) !== order.preference_id || String(preference.external_reference) !== order.id || String(preference.collector_id) !== order.collector_id || Math.round(Number(preference.marketplace_fee)*100) !== order.marketplace_cents) {
    throw Error('La preferencia no coincide con tu reserva. Contacta a Oficia.');
  }
  const total = (preference.items ?? []).reduce((sum: number,item: any) => {
    if (item.currency_id !== 'MXN' || !Number.isSafeInteger(item.quantity) || item.quantity<1 || !Number.isFinite(Number(item.unit_price))) throw Error('La cotización de Mercado Pago cambió.');
    return sum + Math.round(Number(item.unit_price)*100)*item.quantity;
  },0);
  if (total !== order.total_cents) throw Error('La cotización de Mercado Pago cambió.');
  return checkoutPreferenceURL(preference);
}

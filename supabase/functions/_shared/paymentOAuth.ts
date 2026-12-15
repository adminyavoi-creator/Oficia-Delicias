// Only allow-listed diagnostic codes may cross the callback boundary.
export type OAuthReason = "marketplace_account" | "account_environment" | "invalid_client" | "invalid_grant" | "invalid_scope" | "invalid_request" | "unauthorized_client" | "forbidden" | "invalid_response" | "provider_unavailable";
export function oauthFailure(value: unknown): OAuthReason {
  return ["invalid_client", "invalid_grant", "invalid_scope", "invalid_request", "unauthorized_client", "forbidden"].includes(String(value)) ? value as OAuthReason : "provider_unavailable";
}
export class OAuthFailure extends Error {
  reason: OAuthReason;
  constructor(reason: OAuthReason) { super("No se completó la vinculación de Mercado Pago."); this.reason = reason; }
}
export function oauthReturn(origin: string, status: string, native = false) {
  const target = new URL(native ? "oficia://payment-return" : "/app/", origin);
  target.searchParams.set("mp_link", status);
  return target.href;
}

// MP documents TEST and APP_USR credential types; live_mode is not always returned.
// Never infer the environment from the requested mode or from a client parameter.
export function normalizeOAuthToken(d: Record<string, any>) {
  if (typeof d.access_token !== "string" || !d.access_token ||
      typeof d.refresh_token !== "string" || !d.refresh_token ||
      !/^\d+$/.test(String(d.user_id ?? "")) || !(Number(d.expires_in) > 0) ||
      (d.token_type !== undefined && String(d.token_type).toLowerCase() !== "bearer")) {
    throw new OAuthFailure("invalid_response");
  }
  if (d.live_mode !== undefined && typeof d.live_mode !== "boolean") throw new OAuthFailure("invalid_response");
  return { ...d };
}
// A test user can have APP_USR credentials. The provider's account record, not
// a token prefix or client flag, determines whether this is a test merchant.
export function verifySellerAccount(account: Record<string, any>, collectorId: unknown, sandbox: boolean) {
  if (String(account.id) !== String(collectorId) || account.site_id !== "MLM" || !Array.isArray(account.tags)) throw new OAuthFailure("invalid_response");
  const isTestAccount = account.tags.includes("test_user");
  if (isTestAccount !== sandbox) throw new OAuthFailure("account_environment");
  return isTestAccount;
}

import { checkoutPreferenceURL, restoredPreferenceURL } from "../_shared/paymentPreference.ts";
import { resolveWebhookPayment } from "../_shared/paymentWebhook.ts";
import { OAuthFailure, oauthFailure, oauthReturn, normalizeOAuthToken, verifySellerAccount } from "../_shared/paymentOAuth.ts";
import { createClient } from "npm:@supabase/supabase-js@2.117.3";
import {
  hash,
  validSignature,
  matchesPayment,
  splitQuote,
} from "../_shared/paymentDomain.ts";
const env = (n: string) => Deno.env.get(n) ?? "";
const base = env("SUPABASE_URL"),
  origin = env("OFICIA_ORIGIN") || "https://oficia-delicias.vercel.app",
  callback = `${base}/functions/v1/oficia-payments/callback`,
  sandbox = env("MP_SANDBOX") !== "false";
const admin = createClient(base, env("SUPABASE_SERVICE_ROLE_KEY"), {
  auth: { persistSession: false },
});
const baseHeaders = {
  "Access-Control-Allow-Origin": origin,
  "Access-Control-Allow-Headers":
    "authorization, apikey, content-type, x-client-info",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Cache-Control": "no-store",
};
async function service(action: string, data: Record<string, unknown>) {
  const r = await admin.rpc("mp_service", { p_action: action, p_data: data });
  if (r.error) {
    console.error(JSON.stringify({event: "mp_storage_failed", action, code: r.error.code ?? "unknown"}));
    throw Error("No se pudo actualizar la cuenta de cobro.");
  }
  return r.data;
}
const encode = (b: Uint8Array) =>
  btoa(String.fromCharCode(...b))
    .replaceAll("+", "-")
    .replaceAll("/", "_")
    .replaceAll("=", "");
const decode = (s: string) =>
  Uint8Array.from(atob(s.replaceAll("-", "+").replaceAll("_", "/")), (c) =>
    c.charCodeAt(0),
  );
async function key() {
  const bytes = decode(env("MP_TOKEN_ENCRYPTION_KEY"));
  if (bytes.length !== 32)
    throw Error("La vinculación de cobros aún no está configurada.");
  return crypto.subtle.importKey("raw", bytes, "AES-GCM", false, [
    "encrypt",
    "decrypt",
  ]);
}
async function seal(v: string) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  return `${encode(iv)}.${encode(new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv }, await key(), new TextEncoder().encode(v))))}`;
}
async function open(v: string) {
  const [iv, data] = v.split(".");
  return new TextDecoder().decode(
    await crypto.subtle.decrypt(
      { name: "AES-GCM", iv: decode(iv) },
      await key(),
      decode(data),
    ),
  );
}
async function mp(path: string, token: string, body?: unknown, id?: string) {
  const r = await fetch(`https://api.mercadopago.com${path}`, {
    method: body ? "POST" : "GET",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
      ...(id ? { "X-Idempotency-Key": id } : {}),
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
    signal: AbortSignal.timeout(15000),
  });
  const d = await r.json();
  if (!r.ok)
    throw Error(
      "Mercado Pago no pudo completar la operación. Intenta de nuevo.",
    );
  return d;
}
async function exchange(body: Record<string, unknown>) {
  const r = await fetch("https://api.mercadopago.com/oauth/token", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      client_id: env("MP_CLIENT_ID"),
      client_secret: env("MP_CLIENT_SECRET"),
      ...body,
    }),
    signal: AbortSignal.timeout(15000),
  });
  const d = await r.json();
  if (!r.ok) {
    const reason = oauthFailure(d.error);
    console.error(JSON.stringify({ event: "mp_oauth_exchange_failed", status: r.status, reason }));
    throw new OAuthFailure(reason);
  }
  try { return normalizeOAuthToken(d); }
  catch (error) {
    console.error(JSON.stringify({ event: "mp_oauth_invalid_response", fields: {
      access: typeof d.access_token === "string" && d.access_token.length > 0,
      refresh: typeof d.refresh_token === "string" && d.refresh_token.length > 0,
      user: Boolean(d.user_id), expiry: Number(d.expires_in) > 0,
      liveModeType: typeof d.live_mode,
    }}));
    throw error;
  }
}

async function save(ownerId: string, d: any) {
  if (String(d.user_id) === env("MP_MARKETPLACE_USER_ID"))
    throw new OAuthFailure("marketplace_account");
  const seller = await mp("/users/me", d.access_token);
  verifySellerAccount(seller, d.user_id, sandbox);
  await service("save_connection", {
    owner_id: ownerId,
    collector_id: String(d.user_id),
    sandbox,
    access_cipher: await seal(d.access_token),
    refresh_cipher: await seal(d.refresh_token),
    expires_at: new Date(Date.now() + d.expires_in * 1000).toISOString(),
  });
}
async function credentials(ownerId: string) {
  let c = await service("get_connection", { owner_id: ownerId });
  if (!c?.active || c.sandbox !== sandbox)
    throw Error("El anfitrión debe vincular Mercado Pago.");
  const existingToken = await open(c.access_cipher);
  // Retire static TEST credentials used by the old Checkout Pro implementation.
  // Refreshing preserves the same seller grant and verifies its canonical account.
  if (existingToken.startsWith("TEST-") || Date.parse(c.expires_at) < Date.now() + 60000) {
    const lock = await service("lock_refresh", { owner_id: ownerId });
    if (!lock)
      throw Error("Cuenta de cobro actualizándose. Intenta en unos segundos.");
    const d = await exchange({
      grant_type: "refresh_token",
      refresh_token: await open(lock.refresh_cipher),
      test_token: "false",
    });
    if (String(d.user_id) !== c.collector_id)
      throw Error("La cuenta de cobro cambió. Vuelve a vincularla.");
    await save(ownerId, d);
    c = await service("get_connection", { owner_id: ownerId });
  }
  return { ...c, token: await open(c.access_cipher) };
}
async function reconcile(order: any, payment: any) {
  if (!matchesPayment(order, payment)) {
    if (String(payment.external_reference) === order.id && String(payment.collector_id) === order.collector_id && payment.status === 'approved') {
      await admin.from('booking_payments').update({status:'review', review_reason:'provider_mismatch',provider_status:payment.status}).eq('id',order.id);
    }
    throw Error("El pago no coincide con la reserva. Contacta a Oficia.");
  }
  const r = await admin.rpc("mp_apply_payment", {
    p_order_id: order.id,
    p_payment: payment,
  });
  if (r.error)
    throw Error(
      "No se pudo conciliar el pago. Conserva tu referencia y contacta a Oficia.",
    );
  return r.data;
}
function returnToApp(status: string, native = false) {
  return new Response(null, { status: 303, headers: {
    Location: oauthReturn(origin, status, native),
    "Cache-Control": "no-store", "Referrer-Policy": "no-referrer",
  }});
}
Deno.serve(async (req) => {
  const incoming = req.headers.get("Origin") ?? "";
  const allowed = [origin, "https://localhost", "http://localhost"];
  if (incoming && !allowed.includes(incoming))
    return new Response(null, { status: 403 });
  const headers = {
    ...baseHeaders,
    "Access-Control-Allow-Origin": incoming || origin,
    Vary: "Origin",
  };
  if (req.method === "OPTIONS") return new Response(null, { headers });
  const url = new URL(req.url),
    route = url.pathname.split("/").pop();
  try {
    if (route === "callback") {
      if (req.method !== "GET") return new Response(null, { status: 405 });
      const code = url.searchParams.get("code"), state = url.searchParams.get("state");
      // Target is part of the hashed, one-use state, never a supplied redirect URL.
      const native = state?.startsWith("a.") ?? false;
      try {
        if (!state || state.length > 200) return returnToApp("expired");
        const s = await service("consume_state", { state_hash: await hash(state) });
        if (!s || s.sandbox !== sandbox) return returnToApp("expired", native);
        if (url.searchParams.has("error")) return returnToApp("cancelled", native);
        if (!code || code.length > 2000) return returnToApp("expired", native);
        await save(s.owner_id, await exchange({
          grant_type: "authorization_code", code, redirect_uri: callback,
          code_verifier: await open(s.verifier_cipher), test_token: "false",
        }));
        return returnToApp("connected", native);
      } catch (error) {
        const reason = error instanceof OAuthFailure ? error.reason : "save_failed";
        // No code, state, token, verifier, email or provider response is logged.
        console.error(JSON.stringify({ event: "mp_oauth_callback_failed", reason }));
        return returnToApp(reason, native);
      }
    }
    if (route === "webhook") {
      const id = url.searchParams.get("data.id") ?? "";
      const signatures = await Promise.all([env("MP_WEBHOOK_SECRET"), env("MP_WEBHOOK_SECRET_PRODUCTION")]
        .filter(Boolean).map(secret => validSignature(id,
          req.headers.get("x-request-id") ?? "", req.headers.get("x-signature") ?? "", secret)));
      if (!/^\d+$/.test(id) || !signatures.some(Boolean))
        return new Response(null, { status: 401 });
      let notification: Record<string, unknown> = {};
      try { notification = await req.json(); } catch { /* per-preference callbacks may have no JSON */ }
      if (notification.type && notification.type !== "payment") return new Response(null, {status: 204});
      const findOrder = async (id: string) => {
        if (!/^[0-9a-f]{8}-[0-9a-f-]{27}$/i.test(id)) return null;
        const result = await admin.from("booking_payments").select("*").eq("id", id).maybeSingle();
        if (result.error) throw Error("No se pudo consultar la reserva del pago.");
        return result.data;
      };
      const resolved = await resolveWebhookPayment(url.searchParams.get("order"), notification.user_id, id, {
        findOrder,
        findCollectorOrder: async collector => {
          const result = await admin.from("booking_payments").select("*").eq("collector_id", collector)
            .order("created_at", {ascending:false}).limit(1).maybeSingle();
          if (result.error) throw Error("No se pudo consultar la cuenta receptora.");
          return result.data;
        },
        credentials,
        fetchPayment: (paymentId, token) => mp(`/v1/payments/${paymentId}`, token),
      });
      if (!resolved) return new Response(null, {status: 204});
      await reconcile(resolved.order, resolved.payment);
      return Response.json({ ok: true });
    }
    if (req.method !== "POST")
      return new Response(null, { status: 405, headers });
    const token =
      req.headers.get("Authorization")?.replace(/^Bearer /, "") ?? "";
    if (!token) return Response.json({message: "Inicia sesión para continuar."}, {status:401, headers});
    const { data: auth, error: authError } = await admin.auth.getUser(token);
    if (authError || !auth.user)
      return Response.json(
        { message: "Inicia sesión para continuar." },
        { status: 401, headers },
      );
    const user = auth.user,
      client = createClient(base, env("SUPABASE_ANON_KEY"), {
        global: { headers: { Authorization: `Bearer ${token}` } },
        auth: { persistSession: false },
      }),
      body = await req.json();
    if (body.action === "connect") {
      if (
        !env("MP_CLIENT_ID") ||
        !env("MP_CLIENT_SECRET") ||
        !env("MP_MARKETPLACE_USER_ID")
      )
        throw Error("La vinculación de Mercado Pago aún no está habilitada.");
      const state = (body.platform === "android" || incoming === "https://localhost" || incoming === "http://localhost" ? "a." : "w.") + encode(crypto.getRandomValues(new Uint8Array(32))),
        verifier = encode(crypto.getRandomValues(new Uint8Array(48)));
      await service("save_state", {
        state_hash: await hash(state),
        owner_id: user.id,
        verifier_cipher: await seal(verifier),
        sandbox,
      });
      const challenge = encode(
          new Uint8Array(
            await crypto.subtle.digest(
              "SHA-256",
              new TextEncoder().encode(verifier),
            ),
          ),
        ),
        target = new URL("https://auth.mercadopago.com.mx/authorization");
      Object.entries({
        client_id: env("MP_CLIENT_ID"),
        response_type: "code",
        platform_id: "mp",
        redirect_uri: callback,
        state,
        code_challenge: challenge,
        code_challenge_method: "S256",
      }).forEach(([k, v]) => target.searchParams.set(k, v));
      return Response.json({ url: target.href }, { headers });
    }
    if (body.action === "quote") {
      const r = await client.rpc("mp_quote", {p_space_id: body.spaceId, p_unit: body.unit, p_quantity: body.quantity});
      if (r.error) throw Error(r.error.message);
      const quote = r.data;
      if (env("MP_SPLIT_ENABLED") !== "true" || (quote.ready && quote.sandbox !== sandbox))
        return Response.json({...quote, ready:false, reason:"Los pagos electrónicos están en preparación. No se realizará ningún cargo."}, {headers});
      return Response.json(quote, {headers});
    }
    if (body.action === "checkout" || body.action === "resume") {
      if (env("MP_SPLIT_ENABLED") !== "true")
        throw Error(
          "Los pagos electrónicos aún están en preparación. No se realizará ningún cargo.",
        );
      let order;
      if (body.action === "checkout") {
        const r = await client.rpc("start_mp_booking", {
          p_space_id: body.spaceId,
          p_local_date: body.date,
          p_local_time: body.time,
          p_unit: body.unit,
          p_quantity: body.quantity,
          p_request_key: body.requestKey,
          p_expected_total_cents: body.expectedTotalCents,
        });
        if (r.error) throw Error(r.error.message);
        order = r.data;
      } else {
        const r = await client
          .from("booking_payments")
          .select("*")
          .eq("booking_id", body.bookingId)
          .eq("client_id", user.id)
          .single();
        if (r.error) throw Error("No encontramos tu pago.");
        order = r.data;
      }
      if (
        order.client_id !== user.id ||
        Date.parse(order.expires_at) <= Date.now() ||
        !["creating", "pending", "rejected"].includes(order.status)
      )
        throw Error(
          "Este enlace venció o el pago ya está en revisión. Consulta tu reserva.",
        );
      if (order.checkout_url) {
        // Older app versions persisted the retired sandbox redirect. Repair using
        // the canonical provider preference, never by rewriting a client URL.
        try { checkoutPreferenceURL({init_point:order.checkout_url}); }
        catch {
          if (!order.preference_id) throw Error("Solicita un nuevo enlace de pago.");
          const c = await credentials(order.owner_id);
          const preference = await mp(`/checkout/preferences/${encodeURIComponent(order.preference_id)}`, c.token);
          const target = restoredPreferenceURL(order, preference);
          const updated = await admin.from("booking_payments").update({checkout_url:target}).eq("id",order.id);
          if (updated.error) throw Error("No se pudo actualizar el enlace de pago.");
          order.checkout_url = target;
        }
        return Response.json(
          { bookingId: order.booking_id, url: order.checkout_url },
          { headers },
        );
      }
      const lease = await admin
        .from("booking_payments")
        .update({
          checkout_lock_until: new Date(Date.now() + 45000).toISOString(),
        })
        .eq("id", order.id)
        .or(
          "checkout_lock_until.is.null,checkout_lock_until.lt." +
            new Date().toISOString(),
        )
        .select("id")
        .maybeSingle();
      if (lease.error || !lease.data)
        throw Error(
          "Estamos preparando tu enlace de pago. Intenta en unos segundos.",
        );
      try {
        const c = await credentials(order.owner_id),
          q = splitQuote(order.total_cents, c.fee_rule);
        if (
          c.collector_id !== order.collector_id ||
          q.marketplaceCents !== order.marketplace_cents
        )
          throw Error("La configuración de cobro cambió. Contacta a Oficia.");
        const types = [
          "credit_card",
          "debit_card",
          "prepaid_card",
          "account_money",
          "ticket",
          "atm",
          "bank_transfer",
          "digital_currency",
          "digital_wallet",
        ];
        const p = await mp(
          "/checkout/preferences",
          c.token,
          {
            items: [
              {
                id: order.booking_id,
                title: "Reserva de espacio · Oficia",
                quantity: 1,
                currency_id: "MXN",
                unit_price: order.total_cents / 100,
              },
            ],
            external_reference: order.id,
            marketplace_fee: order.marketplace_cents / 100,
            back_urls: {
              success: `${origin}/pago/?mp_return=1`,
              pending: `${origin}/pago/?mp_return=1`,
              failure: `${origin}/pago/?mp_return=1`,
            },
            auto_return: "approved",
            notification_url: `${base}/functions/v1/oficia-payments/webhook?order=${order.id}`,
            expires: true,
            expiration_date_to: order.expires_at,
            payment_methods: {
              installments: 1,
              excluded_payment_types: types
                .filter((t) => !order.payment_types.includes(t))
                .map((id) => ({ id })),
            },
            metadata: { oficia_booking: order.booking_id },
          },
          order.id,
        );
        // Checkout Pro test users use init_point too; sandbox redirects are retired.
        const target = checkoutPreferenceURL(p);
        const saved = await admin
          .from("booking_payments")
          .update({
            preference_id: p.id,
            checkout_url: target,
            status: "pending",
          })
          .eq("id", order.id);
        if (saved.error)
          throw Error("No se pudo guardar el enlace. Intenta de nuevo.");
        return Response.json(
          { bookingId: order.booking_id, url: target },
          { headers },
        );
      } finally {
        await admin
          .from("booking_payments")
          .update({ checkout_lock_until: null })
          .eq("id", order.id);
      }
    }
    if (body.action === "sync") {
      const r = await client
        .from("booking_payments")
        .select("*")
        .eq("booking_id", body.bookingId)
        .single();
      if (r.error) throw Error("No encontramos esta reserva.");
      const order = r.data,
        c = await credentials(order.owner_id),
        result = await mp(
          `/v1/payments/search?external_reference=${encodeURIComponent(order.id)}&sort=date_created&criteria=desc&limit=10`,
          c.token,
        );
      for (const p of result.results ?? []) await reconcile(order, p);
      return Response.json({ ok: true }, { headers });
    }
    throw Error("Acción no disponible.");
  } catch (error) {
    return Response.json(
      {
        message:
          error instanceof Error
            ? error.message
            : "No se completó la operación.",
      },
      { status: 409, headers },
    );
  }
});

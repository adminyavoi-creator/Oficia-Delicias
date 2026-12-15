import { Capacitor } from "@capacitor/core";
import { Linking } from "react-native";
import { supabase } from "./backend";
export type Payment = {
  id: string;
  booking_id: string;
  owner_id: string;
  status: string;
  total_cents: number;
  administration_cents: number;
  processing_cents: number;
  marketplace_cents: number;
  owner_net_cents: number;
  actual_net_cents: number | null;
  refunded_cents: number;
  payment_id: string | null;
  review_reason: string | null;
  expires_at: string;
  paid_at: string | null;
  created_at: string;
};
export const paymentLabel = (status: string) =>
  ({
    creating: "Preparando pago",
    pending: "Pendiente de pago",
    approved: "Pago acreditado",
    rejected: "Pago rechazado",
    cancelled: "Pago cancelado",
    expired: "Enlace vencido",
    review: "Pago en revisión",
    refunded: "Reembolsado",
    charged_back: "Contracargo",
  })[status] ?? "Consultando pago";
export async function paymentAction(body: Record<string, unknown>) {
  if (!supabase) throw Error("Inicia sesión para continuar.");
  const { data, error } = await supabase.functions.invoke("oficia-payments", {
    body,
  });
  if (error) {
    let message = "No se pudo completar la operación. Intenta de nuevo.";
    try {
      message = (await error.context.json()).message ?? message;
    } catch {}
    throw Error(message);
  }
  return data as { url?: string; bookingId?: string; ok?: boolean; ready?: boolean; reason?: string; totalCents?: number; currency?: string };
}
export async function openPaymentURL(url: string) {
  const parsed = new URL(url);
  if (
    parsed.protocol !== "https:" ||
    ![
      "auth.mercadopago.com.mx",
      "www.mercadopago.com.mx",
      "www.mercadopago.com",
      "sandbox.mercadopago.com.mx",
      "sandbox.mercadopago.com",
    ].includes(parsed.hostname)
  )
    throw Error("No se pudo abrir el enlace seguro de Mercado Pago.");
  await Linking.openURL(url);
}

// Browser visibility and native lifecycle both refresh state after external checkout.
export async function listenForPaymentReturn(onReturn: (status?: string) => void) {
  const web = () => {
    if (document.visibilityState === "visible") onReturn();
  };
  document.addEventListener("visibilitychange", web);
  window.addEventListener("focus", web);
  const listeners: { remove: () => Promise<void> }[] = [];
  if (Capacitor.isNativePlatform()) {
    const { App } = await import("@capacitor/app");
    listeners.push(
      await App.addListener("appStateChange", ({ isActive }) => {
        if (isActive) onReturn();
      }),
    );
    listeners.push(
      await App.addListener("appUrlOpen", ({ url }) => {
        if (
          url === "oficia://payment-return" ||
          url.startsWith("oficia://payment-return?")
        )
          onReturn(new URL(url).searchParams.get("mp_link") ?? undefined);
      }),
    );
  }
  return () => {
    document.removeEventListener("visibilitychange", web);
    window.removeEventListener("focus", web);
    for (const listener of listeners) void listener.remove();
  };
}

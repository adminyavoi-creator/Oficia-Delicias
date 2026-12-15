import React, { useCallback, useEffect, useState } from "react";
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { supabase } from "../backend";
import { formatMoney } from "../data";
import {
  paymentAction,
  paymentLabel,
  openPaymentURL,
  type Payment,
} from "../payments";
import { palette } from "../theme";
export function ElectronicPayment({
  bookingId,
  customer,
  onChanged,
}: {
  bookingId: string;
  customer: boolean;
  onChanged?: () => void;
}) {
  const [payment, setPayment] = useState<Payment | null>(null),
    [busy, setBusy] = useState(false),
    [loading, setLoading] = useState(true),
    [notice, setNotice] = useState("");
  const refresh = useCallback(async () => {
    const r = await supabase
      ?.from("booking_payments")
      .select("*")
      .eq("booking_id", bookingId)
      .maybeSingle();
    if (r?.error)
      setNotice(
        "No pudimos consultar el pago. Actualiza para volver a intentar.",
      );
    else setPayment(r?.data ?? null);
    setLoading(false);
  }, [bookingId]);
  const sync = useCallback(async () => {
    setBusy(true);
    setNotice("");
    try {
      await paymentAction({ action: "sync", bookingId });
      await refresh();
      onChanged?.();
    } catch (e) {
      setNotice(e instanceof Error ? e.message : "Intenta de nuevo.");
    } finally {
      setBusy(false);
    }
  }, [bookingId, refresh, onChanged]);
  useEffect(() => {
    void refresh();
    const channel = supabase
      ?.channel("mp-payment-" + bookingId)
      .on(
        "postgres_changes",
        {
          event: "UPDATE",
          schema: "public",
          table: "booking_payments",
          filter: "booking_id=eq." + bookingId,
        },
        () => {
          void refresh();
          onChanged?.();
        },
      )
      .subscribe();
    const resume = () => {
      if (document.visibilityState === "visible") void refresh();
    };
    document.addEventListener("visibilitychange", resume);
    return () => {
      document.removeEventListener("visibilitychange", resume);
      if (channel) void supabase?.removeChannel(channel);
    };
  }, [bookingId, refresh, onChanged]);
  const pay = async () => {
    setBusy(true);
    setNotice("");
    try {
      const r = await paymentAction({ action: "resume", bookingId });
      if (!r.url) throw Error("El enlace de pago no está disponible.");
      await openPaymentURL(r.url);
    } catch (e) {
      setNotice(e instanceof Error ? e.message : "Intenta de nuevo.");
    } finally {
      setBusy(false);
    }
  };
  if (loading) return <ActivityIndicator color={palette.action} />;
  if (!payment) return null;
  const expired = Date.parse(payment.expires_at) <= Date.now();
  return (
    <View style={s.panel}>
      <Text style={s.title}>
        {paymentLabel(
          payment.status === "pending" && expired ? "expired" : payment.status,
        )}
      </Text>
      <Text selectable style={s.reference}>
        Referencia {payment.id}
      </Text>
      <Text style={s.amount}>{formatMoney(payment.total_cents / 100)}</Text>
      {!customer && payment.review_reason ? <Text style={s.text}>Revisión: {({duplicate_payment:'Pago duplicado',net_mismatch:'Neto del anfitrión distinto del acordado',late_payment:'Pago fuera de plazo',availability_changed:'Cambió la disponibilidad',provider_mismatch:'Datos del pago no coinciden'} as Record<string,string>)[payment.review_reason] ?? 'Verificar con Mercado Pago'}</Text> : null}
      {payment.payment_id ? (
        <Text selectable style={s.text}>
          Pago Mercado Pago · {payment.payment_id}
        </Text>
      ) : null}
      <Text style={s.text}>
        {payment.status === "approved"
          ? "Tu reserva está confirmada. Puedes coordinar la entrega con el anfitrión."
          : payment.status === "review"
            ? "Tu pago requiere seguimiento de Oficia. Conserva la referencia; no pagues de nuevo."
            : expired
              ? "El horario ya no está apartado. Elige otra fecha para reservar."
              : "La reserva se confirma únicamente cuando Mercado Pago acredita el pago. No envíes transferencias ni comprobantes."}
      </Text>
      {customer &&
      !expired &&
      ["creating", "pending", "rejected"].includes(payment.status) ? (
        <Pressable
          accessibilityRole="button"
          disabled={busy}
          onPress={() => void pay()}
          style={[s.button, busy && { opacity: 0.5 }]}
        >
          <Text style={s.buttonText}>
            {busy ? "Abriendo…" : "Pagar con Mercado Pago"}
          </Text>
        </Pressable>
      ) : null}
      <Pressable
        accessibilityRole="button"
        disabled={busy}
        onPress={() => void sync()}
        style={s.refresh}
      >
        <Text style={s.link}>{busy ? "Consultando…" : "Actualizar pago"}</Text>
      </Pressable>
      {notice ? (
        <Text accessibilityRole="alert" style={s.text}>
          {notice}
        </Text>
      ) : null}
    </View>
  );
}
const s = StyleSheet.create({
  panel: {
    backgroundColor: palette.white,
    borderWidth: 1,
    borderColor: palette.line,
    borderRadius: 18,
    padding: 18,
    gap: 10,
  },
  title: { color: palette.plum, fontWeight: "900", fontSize: 20 },
  reference: { color: palette.muted, fontSize: 12 },
  amount: { color: palette.action, fontSize: 26, fontWeight: "900" },
  text: { color: palette.muted, fontSize: 13, lineHeight: 20 },
  button: {
    backgroundColor: palette.action,
    borderRadius: 15,
    minHeight: 48,
    justifyContent: "center",
    alignItems: "center",
    padding: 14,
  },
  buttonText: { color: palette.white, fontWeight: "800" },
  refresh: { padding: 12, alignItems: "center" },
  link: { color: palette.action, fontWeight: "800" },
});

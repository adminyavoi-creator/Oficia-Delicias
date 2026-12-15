import React, { useEffect, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { supabase } from "../backend";
import { formatMoney } from "../data";
import { type Payment, paymentLabel } from "../payments";
import { palette } from "../theme";
export function CustomerPayments({
  userId,
  onOpen,
}: {
  userId: string;
  onOpen: (id: string) => void;
}) {
  const [payments, setPayments] = useState<Payment[]>([]);
  useEffect(() => {
    let active = true;
    void supabase
      ?.from("booking_payments")
      .select("*")
      .eq("client_id", userId)
      .order("created_at", { ascending: false })
      .limit(10)
      .then((r) => {
        if (active && !r.error) setPayments(r.data ?? []);
      });
    return () => {
      active = false;
    };
  }, [userId]);
  return (
    <View style={s.section}>
      <Text style={s.title}>Tus pagos</Text>
      <Text style={s.text}>
        Paga con tarjeta o con tu cuenta de Mercado Pago al reservar. La
        conexión con tu cuenta se realiza en Checkout Pro; Oficia no guarda
        contraseñas ni datos de tu tarjeta.
      </Text>
      {payments.map((p) => (
        <Pressable
          key={p.id}
          accessibilityRole="button"
          accessibilityLabel={"Ver pago " + p.id}
          onPress={() => onOpen(p.booking_id)}
          style={s.row}
        >
          <View style={{ flex: 1 }}>
            <Text style={s.label}>{paymentLabel(p.status)}</Text>
            <Text style={s.text}>{p.payment_id ?? p.id.slice(0, 8)}</Text>
          </View>
          <Text style={s.label}>{formatMoney(p.total_cents / 100)}</Text>
        </Pressable>
      ))}
    </View>
  );
}
const s = StyleSheet.create({
  section: {
    padding: 18,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: palette.line,
    backgroundColor: palette.white,
    marginVertical: 16,
    gap: 12,
  },
  title: { fontSize: 20, fontWeight: "900", color: palette.plum },
  text: { fontSize: 13, lineHeight: 20, color: palette.muted },
  label: { fontSize: 14, color: palette.action, fontWeight: "800" },
  row: {
    minHeight: 52,
    borderTopWidth: 1,
    borderColor: palette.line,
    paddingTop: 12,
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },
});

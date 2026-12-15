import { paymentLinkNotice } from "../paymentReturn";
import { Capacitor } from "@capacitor/core";
import React, { useCallback, useEffect, useState } from "react";
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { supabase } from "../backend";
import {
  openPaymentURL,
  paymentAction,
  listenForPaymentReturn,
} from "../payments";
import { palette } from "../theme";
type Account = {
  connected: boolean;
  collectorId: string | null;
  enabled: boolean;
  feeVerified: boolean;
  sandbox: boolean;
};
export function MercadoPagoAccount() {
  const [account, setAccount] = useState<Account | null>(null),
    [busy, setBusy] = useState(false),
    [notice, setNotice] = useState("");
  const refresh = useCallback(async () => {
    const r = await supabase?.rpc("mp_account_status");
    if (r?.error) {
      setNotice("No pudimos consultar tu cuenta. Vuelve a intentar.");
      return;
    }
    setAccount(r?.data ?? null);
    if (r?.data?.connected) setNotice("");
  }, []);
  useEffect(() => {
    let active = true;
    let remove = () => {};
    const params = new URLSearchParams(window.location.search);
    const linkStatus = params.get("mp_link");
    if (linkStatus) {
      setNotice(paymentLinkNotice(linkStatus));
      params.delete("mp_link");
      window.history.replaceState(null, "", window.location.pathname + (params.size ? "?" + params : "") + window.location.hash);
    }
    void refresh();
    void listenForPaymentReturn((status) => {
      if (status) setNotice(paymentLinkNotice(status));
      void refresh();
    }).then((cleanup) => {
      if (active) remove = cleanup;
      else cleanup();
    });
    return () => {
      active = false;
      remove();
    };
  }, [refresh]);
  const connect = async () => {
    setBusy(true);
    setNotice("");
    try {
      const r = await paymentAction({ action: "connect", platform: Capacitor.isNativePlatform() ? "android" : "web" });
      if (!r.url) throw Error("No se pudo generar la vinculación.");
      await openPaymentURL(r.url);
    } catch (e) {
      setNotice(e instanceof Error ? e.message : "Intenta de nuevo.");
    } finally {
      setBusy(false);
    }
  };
  return (
    <View style={s.section}>
      <Text style={s.title}>Tu cuenta de cobro</Text>
      <Text style={s.text}>
        {account?.connected
          ? "Mercado Pago vinculado"
          : "Vincula Mercado Pago para recibir tus rentas."}
      </Text>
      {account?.connected ? (
        <Text style={s.text}>
          Cuenta {account.collectorId} ·{" "}
          {account.sandbox ? "Pruebas" : "Producción"}
          {!account.feeVerified ? " · Tarifa pendiente de verificación" : ""}
        </Text>
      ) : null}
      <View style={s.split}>
        <View>
          <Text style={s.number}>80%</Text>
          <Text style={s.text}>Para ti</Text>
        </View>
        <View>
          <Text style={s.number}>20%</Text>
          <Text style={s.text}>Administración Oficia</Text>
        </View>
      </View>
      <Text style={s.text}>
        Oficia cubre la pasarela y los impuestos de su comisión dentro del 20%.
        Tus impuestos sobre la renta dependen de tu situación fiscal.
      </Text>
      <Pressable
        accessibilityRole="button"
        disabled={busy}
        onPress={() => void connect()}
        style={[s.button, busy && { opacity: 0.5 }]}
      >
        {busy ? (
          <ActivityIndicator color={palette.white} />
        ) : (
          <Text style={s.buttonText}>
            {account?.connected ? "Volver a vincular" : "Vincular Mercado Pago"}
          </Text>
        )}
      </Pressable>
      <Pressable
        accessibilityRole="button"
        onPress={() => void refresh()}
        style={s.refresh}
      >
        <Text style={s.link}>Actualizar estado</Text>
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
  section: {
    padding: 18,
    backgroundColor: palette.white,
    borderWidth: 1,
    borderColor: palette.line,
    borderRadius: 18,
    marginVertical: 15,
    gap: 10,
  },
  title: { fontSize: 20, fontWeight: "900", color: palette.plum },
  text: { fontSize: 13, lineHeight: 20, color: palette.muted },
  split: {
    flexDirection: "row",
    justifyContent: "space-between",
    paddingVertical: 14,
    borderTopWidth: 1,
    borderBottomWidth: 1,
    borderColor: palette.line,
  },
  number: { fontSize: 28, fontWeight: "900", color: palette.action },
  button: {
    minHeight: 48,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: palette.action,
    borderRadius: 15,
    paddingHorizontal: 16,
  },
  buttonText: { color: palette.white, fontWeight: "800", fontSize: 14 },
  refresh: { padding: 12, alignItems: "center" },
  link: { color: palette.action, fontWeight: "800" },
});

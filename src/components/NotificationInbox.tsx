import React, { useEffect, useState } from 'react';
import { Modal, Pressable, ScrollView, Text, View } from 'react-native';
import { supabase } from '../backend';
import { palette } from '../theme';
type Notice = { id: string; title: string; body: string; data: Record<string, unknown>; read_at: string | null };
export function NotificationInbox({ userId, visible, onClose, onOpen }: { userId: string; visible: boolean; onClose: () => void; onOpen: (data: Record<string, unknown>) => void }) {
  const [items, setItems] = useState<Notice[]>([]);
  const [failed, setFailed] = useState(false);
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    if (!visible || !supabase) return;
    let active = true;
    setItems([]); setLoading(true);
    const refresh = async () => {
      const result = await supabase!.from('notification_inbox').select('id,title,body,data,read_at').eq('user_id', userId).order('created_at', { ascending: false }).limit(50);
      if (!active) return;
      setFailed(Boolean(result.error)); setLoading(false);
      if (!result.error) setItems(result.data ?? []);
    };
    void refresh();
    const channel = supabase.channel(`inbox-${userId}`).on('postgres_changes', { event: '*', schema: 'public', table: 'notification_inbox', filter: `user_id=eq.${userId}` }, () => { void refresh(); }).subscribe();
    const timer = setInterval(() => { void refresh(); }, 30000);
    return () => { active = false; clearInterval(timer); void supabase?.removeChannel(channel); };
  }, [visible, userId]);
  return <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}><View style={{ flex: 1, backgroundColor: '#0008', justifyContent: 'flex-end' }}><View style={{ backgroundColor: palette.cream, padding: 24, borderTopLeftRadius: 24, borderTopRightRadius: 24, maxHeight: '85%' }}><Pressable accessibilityRole="button" onPress={onClose}><Text style={{ color: palette.action, textAlign: 'right', padding: 12 }}>Cerrar</Text></Pressable><Text style={{ fontSize: 24, color: palette.plum, fontWeight: '800' }}>Tus avisos</Text><ScrollView>{loading ? <Text>Cargando avisos…</Text> : failed ? <Text>No pudimos cargar los avisos. Vuelve a abrir esta pantalla.</Text> : !items.length ? <Text style={{ paddingVertical: 24 }}>Aquí verás las novedades de tus solicitudes.</Text> : items.map(item => <Pressable key={item.id} accessibilityRole="button" onPress={async () => { if (!item.read_at) await supabase?.from('notification_inbox').update({ read_at: new Date().toISOString() }).eq('id', item.id).eq('user_id', userId); onClose(); onOpen(item.data); }} style={{ padding: 16, marginTop: 12, backgroundColor: item.read_at ? palette.white : palette.blush, borderRadius: 16 }}><Text style={{ color: palette.plum, fontWeight: '800' }}>{item.title}</Text><Text style={{ color: palette.plum, marginTop: 6 }}>{item.body}</Text></Pressable>)}</ScrollView></View></View></Modal>;
}

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { supabase } from '../backend';
import { palette } from '../theme';

type ReviewRow = { id: string; space_id: string; rating: number; comment: string; created_at: string; is_published: boolean; spaces: { name: string } | null };

export function OperationsReviews() {
  const [rows, setRows] = useState<ReviewRow[]>([]);
  const [rating, setRating] = useState(0);
  const [visibility, setVisibility] = useState('all');
  const [space, setSpace] = useState('');
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [message, setMessage] = useState('');
  const refresh = useCallback(async () => {
    if (!supabase) return;
    setLoading(true);
    const all: ReviewRow[] = [];
    for (let page = 0;; page++) {
      const { data, error } = await supabase.from('space_reviews')
        .select('id,space_id,rating,comment,created_at,is_published,spaces(name)')
        .order('created_at', { ascending: false }).order('id').range(page * 500, page * 500 + 499);
      if (error) { setMessage('No se pudieron cargar las opiniones.'); setLoading(false); return; }
      all.push(...(data ?? []) as unknown as ReviewRow[]);
      if (data.length < 500) break;
    }
    setRows(all); setMessage(''); setLoading(false);
  }, []);
  useEffect(() => { void refresh(); }, [refresh]);

  const moderate = async (row: ReviewRow) => {
    if (!supabase || busyId) return;
    setBusyId(row.id); setMessage('');
    const { error } = await supabase.from('space_reviews').update({ is_published: !row.is_published }).eq('id', row.id);
    if (error) setMessage('No se pudo actualizar la opinión.');
    else { await refresh(); setMessage(row.is_published ? 'Opinión oculta.' : 'Opinión publicada.'); }
    setBusyId(null);
  };

  const selected = useMemo(() => rows.filter(row => (!space || row.space_id === space) && (visibility === 'all' || row.is_published === (visibility === 'visible'))), [rows,space,visibility]);
  const filtered = selected.filter(row => !rating || row.rating === rating);
  const spaces = [...new Map(rows.map(row => [row.space_id,row.spaces?.name ?? 'Espacio retirado'])).entries()];
  return <View style={styles.wrap}>
    <Text style={styles.heading}>Opiniones recientes</Text>
    <Text style={styles.subheading}>Las calificaciones se publican después de una renta real completada.</Text>
    <label className="finance-select">Espacio<select value={space} onChange={e => setSpace(e.target.value)}><option value="">Todos</option>{spaces.map(([id,name]) => <option key={id} value={id}>{name}</option>)}</select></label>
    <label className="finance-select">Visibilidad<select value={visibility} onChange={e => setVisibility(e.target.value)}><option value="all">Todas</option><option value="visible">Publicadas</option><option value="hidden">Ocultas</option></select></label>
    <Text style={styles.space}>{selected.length ? (selected.reduce((sum,row) => sum+row.rating,0)/selected.length).toFixed(1) : '—'} / 5 · {selected.length} opiniones</Text>
    {[5,4,3,2,1].map(stars => { const count = selected.filter(row => row.rating === stars).length; return <Pressable key={stars} accessibilityRole="button" accessibilityLabel={`Filtrar ${stars} estrellas: ${count} opiniones`} accessibilityState={{selected:rating === stars}} onPress={() => setRating(rating === stars ? 0 : stars)} style={styles.ratingRow}><Text style={styles.score}>{stars} / 5</Text><View style={styles.ratingTrack}><View style={{height:8,backgroundColor:palette.action,width:`${selected.length ? count/selected.length*100 : 0}%`}}/></View><Text style={styles.meta}>{count}</Text></Pressable>; })}
    {rating > 0 && <Pressable accessibilityRole="button" onPress={() => setRating(0)} style={styles.button}><Text style={styles.buttonText}>Quitar filtro de estrellas</Text></Pressable>}
    <Text style={styles.meta}>{filtered.length} resultados{filtered.length > 50 ? ' · mostrando 50 recientes' : ''}</Text>
    {loading ? <Text style={styles.empty}>Cargando opiniones…</Text> : filtered.length ? filtered.slice(0,50).map(row => <View key={row.id} style={styles.card}>
      <View style={styles.top}><Text style={styles.space}>{row.spaces?.name ?? 'Espacio retirado'}</Text><Text style={styles.score}>★ {row.rating}/5</Text></View>
      <Text style={styles.comment}>{row.comment}</Text><Text style={styles.meta}>{new Intl.DateTimeFormat('es-MX', { day: 'numeric', month: 'short', year: 'numeric' }).format(new Date(row.created_at))} · {row.is_published ? 'Visible' : 'Oculta'}</Text>
      <Pressable accessibilityRole="button" disabled={Boolean(busyId)} onPress={() => void moderate(row)} style={styles.button}><Text style={styles.buttonText}>{busyId === row.id ? 'Guardando…' : row.is_published ? 'Ocultar opinión' : 'Publicar opinión'}</Text></Pressable>
    </View>) : <Text style={styles.empty}>No hay opiniones para estos filtros.</Text>}
<Pressable accessibilityRole="button" onPress={() => void refresh()} style={styles.button}><Text style={styles.buttonText}>Actualizar opiniones</Text></Pressable>
    {message ? <Text accessibilityRole="alert" style={styles.message}>{message}</Text> : null}
  </View>;
}

const styles = StyleSheet.create({
  ratingRow: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 44 }, ratingTrack: { flex: 1, height: 8, backgroundColor: palette.blush, borderRadius: 6, overflow: 'hidden' }, wrap: { marginTop: 28, gap: 12 }, eyebrow: { color: palette.action, fontSize: 10, fontWeight: '900', letterSpacing: 2 }, heading: { color: palette.plum, fontSize: 23, fontWeight: '900', marginTop: 6 }, subheading: { color: palette.muted, fontSize: 12, lineHeight: 18, marginTop: 5, marginBottom: 13 },
  card: { backgroundColor: palette.white, borderWidth: 1, borderColor: palette.line, borderRadius: 16, padding: 14, marginBottom: 10 }, top: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 }, space: { color: palette.plum, fontSize: 13, fontWeight: '900', flex: 1 }, score: { color: palette.action, fontSize: 12, fontWeight: '900' }, comment: { color: palette.plum, fontSize: 12, lineHeight: 18, marginTop: 8 }, meta: { color: palette.muted, fontSize: 10, marginTop: 7 }, button: { borderWidth: 1, borderColor: palette.action, borderRadius: 10, minHeight: 38, alignItems: 'center', justifyContent: 'center', marginTop: 10 }, buttonText: { color: palette.action, fontSize: 11, fontWeight: '900' }, empty: { color: palette.muted, fontSize: 12, padding: 14, textAlign: 'center' }, message: { color: palette.action, fontSize: 11, textAlign: 'center', marginTop: 6 },
});

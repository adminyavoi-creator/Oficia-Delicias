import { Capacitor } from '@capacitor/core';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { supabase } from '../backend';
import { formatMoney } from '../data';
import { paymentLabel } from '../payments';
import { chihuahuaDate } from '../paymentMetrics';
import { financeAnalytics, periodStart, type FinanceRow, type Period } from '../financeAnalytics';
import { palette } from '../theme';

export function PaymentDashboard({ ownerId, operations = false }: { ownerId?: string; operations?: boolean }) {
  const request = useRef(0);
  const [period,setPeriod]=useState<Period>('month');
  const [rows,setRows]=useState<FinanceRow[]>([]),[busy,setBusy]=useState(true),[error,setError]=useState('');
  const [sandbox,setSandbox]=useState(false),[space,setSpace]=useState(''),[status,setStatus]=useState('');
  const refresh=useCallback(async()=>{
    if (!supabase || (!operations && !ownerId)) { setBusy(false); return; }
    const requestId = ++request.current;
    setBusy(true);setError('');
    // Wider UTC boundary; final period filtering uses Chihuahua time, including DST history.
    const from=new Date(`${periodStart(period)}T00:00:00Z`);from.setUTCDate(from.getUTCDate()-1);
    const result: FinanceRow[]=[];
    try {
      for(let page=0;;page++) {
        let query=supabase.from('booking_payments').select('id,booking_id,owner_id,status,sandbox,total_cents,administration_cents,processing_cents,marketplace_cents,owner_net_cents,actual_net_cents,refunded_cents,paid_at,created_at,payment_id,bookings(space_id,spaces(name))')
          .eq('sandbox',sandbox).or(`created_at.gte.${from.toISOString()},paid_at.gte.${from.toISOString()}`).order('id').range(page*500,page*500+499);
        if(ownerId) query=query.eq('owner_id',ownerId);
        const r=await query;
        if(r.error) throw r.error;
        result.push(...(r.data as unknown as FinanceRow[]));
        if(r.data.length<500) break;
      }
      if (requestId === request.current) setRows(result);
    } catch { if (requestId === request.current) setError('No pudimos consultar los pagos. Intenta actualizar.'); }
    finally { if (requestId === request.current) setBusy(false); }
  },[ownerId,operations,period,sandbox]);
  useEffect(()=>{ void refresh(); return () => { request.current++; }; },[refresh]);
  useEffect(()=>{
    const channel=supabase?.channel('finance-'+(ownerId??'operations'))
      .on('postgres_changes',{event:'*',schema:'public',table:'booking_payments',...(ownerId?{filter:'owner_id=eq.'+ownerId}:{})},()=>void refresh()).subscribe();
    const interval=window.setInterval(()=>{ if(document.visibilityState==='visible') void refresh(); },60000);
    const resume=()=>{ if(document.visibilityState==='visible') void refresh(); };
    document.addEventListener('visibilitychange',resume);
    return()=>{window.clearInterval(interval);document.removeEventListener('visibilitychange',resume);if(channel) void supabase?.removeChannel(channel);};
  },[ownerId,refresh]);
  const data=useMemo(()=>financeAnalytics(rows,period,sandbox,space),[rows,period,sandbox,space]);
  const spaces=useMemo(()=>[...new Map(rows.filter(p=>p.bookings).map(p=>[p.bookings!.space_id,p.bookings!.spaces?.name??'Espacio retirado'])).entries()],[rows]);
  const activity=data.activity.filter(p=>!status||p.status===status).sort((a,b)=>b.created_at.localeCompare(a.created_at));
  const exportCSV = () => {
    const quote = (value: unknown) => '"' + String(value ?? '').replace(/"/g, '""') + '"';
    const content = [
      ['Reserva','Pago MP','Espacio','Estado','Ambiente','Fecha de pago','Total MXN','Comisión Oficia MXN','Pasarela MXN','Neto dueño MXN','Reembolsado MXN'],
      ...activity.map(p => [p.booking_id,p.payment_id,p.bookings?.spaces?.name,paymentLabel(p.status),p.sandbox?'Pruebas':'Real',p.paid_at,p.total_cents/100,p.administration_cents/100,p.processing_cents/100,p.owner_net_cents/100,p.refunded_cents/100])
    ].map(row => row.map(value => quote(typeof value === 'string' && /^[=+@\-]/.test(value) ? "'"+value : value)).join(',')).join('\r\n');
    const url = URL.createObjectURL(new Blob(['\ufeff'+content], {type:'text/csv;charset=utf-8'}));
    const link = document.createElement('a'); link.href=url;link.download=`oficia-${sandbox?'pruebas':'ingresos'}-${period}.csv`;link.click();window.setTimeout(()=>URL.revokeObjectURL(url),1000);
  };
  const max=Math.max(1,...data.series.map(p=>operations?p.gross:p.net));
  return <View style={s.panel}>
    <Text style={s.title}>{operations?'Finanzas · Mercado Pago':'Tus ingresos · Mercado Pago'}</Text>
    <View style={s.filters}>{([['day','Hoy'],['week','Semana'],['month','Mes']] as const).map(([id,label])=><Chip key={id} label={label} active={period===id} onPress={()=>setPeriod(id)}/>)}</View>
    <View style={s.filters}><Chip label="Ingresos reales" active={!sandbox} onPress={()=>setSandbox(false)}/><Chip label="Pruebas" active={sandbox} onPress={()=>setSandbox(true)}/></View>
    <label className="finance-select">Espacio<select value={space} onChange={e=>setSpace(e.target.value)}><option value="">Todos los espacios</option>{spaces.map(([id,name])=><option key={id} value={id}>{name}</option>)}</select></label>
    {sandbox&&<Text style={s.hint}>Ambiente de pruebas · sin ingresos reales.</Text>}
    {busy?<ActivityIndicator accessibilityLabel="Consultando ingresos" color={palette.action}/>:error?<View><Text accessibilityRole="alert" style={s.hint}>{error}</Text></View>:<>
      <View style={s.cards}>
        <Metric label={operations?'Rentas acreditadas':'Tu neto'} cents={operations?data.gross:data.net}/>
        <Metric label={operations?'Dueños · 80%':'Administración · 20%'} cents={operations?data.net:data.fee}/>
        {!operations&&<Metric label="Total de rentas" cents={data.gross}/>}
        {operations&&<><Metric label="Comisión Oficia · 20%" cents={data.fee}/><Metric label="Costo de pasarela" cents={data.processing}/><Metric label="Comisión menos pasarela" cents={data.marketplace}/></>}
      </View>
      <Text style={s.hint}>{data.settled.length} rentas acreditadas · horario de Chihuahua</Text>
      <Text style={s.heading}>{operations?'Rentas acreditadas por día':'Neto por día'}</Text>
      <div className="finance-chart" role="img" aria-label={`Gráfica de ${operations?'rentas':'neto'}: ${data.series.map(p=>p.label+': '+formatMoney((operations?p.gross:p.net)/100)).join('; ')}`}>
        {data.series.map(p=><div className="finance-bar-column" key={p.label} title={`${p.label}: ${formatMoney((operations?p.gross:p.net)/100)}`}><div className="finance-bar" style={{height:`${(operations?p.gross:p.net)/max*100}%`}}/><span>{p.label.slice(8)}</span></div>)}
      </div>
      {!data.settled.length&&<Text style={s.hint}>Cuando se acredite una renta, verás aquí sus ingresos.</Text>}
      {data.spaces.map(p=><View key={p.id} style={s.line}><Text style={s.text}>{p.name} · {p.count} rentas</Text><Text style={s.value}>{formatMoney(p.net/100)} neto</Text></View>)}
      <Text style={s.heading}>Seguimiento de pagos</Text>
      <label className="finance-select">Estado<select value={status} onChange={e=>setStatus(e.target.value)}><option value="">Todos</option>{['pending','approved','review','rejected','cancelled','expired','refunded','charged_back','creating'].map(id=><option key={id} value={id}>{paymentLabel(id)}</option>)}</select></label>
      {!Capacitor.isNativePlatform() && <Pressable accessibilityRole="button" onPress={exportCSV} style={s.refresh}><Text style={s.action}>Descargar CSV</Text></Pressable>}
      <Text style={s.hint}>{activity.length} pagos{activity.length>50?' · mostrando los 50 más recientes':''}</Text>
      {activity.slice(0,50).map(p=><View key={p.id} style={s.line}><View style={{flex:1,gap:4}}><Text style={s.value}>{p.bookings?.spaces?.name??'Espacio'}</Text><Text style={s.text}>{paymentLabel(p.status)} · {chihuahuaDate(new Date(p.paid_at??p.created_at))}</Text><Text style={s.hint}>Reserva {p.booking_id.slice(0,8).toUpperCase()} · Pago {p.payment_id??'pendiente'}</Text>{p.refunded_cents>0&&<Text style={s.hint}>Reembolsado: {formatMoney(p.refunded_cents/100)}</Text>}</View><Text style={s.value}>{formatMoney(p.total_cents/100)}</Text></View>)}
      <Text style={s.hint}>Solo sumamos pagos acreditados, sin devolución y con reparto verificado. El saldo disponible y las liberaciones se consultan en Mercado Pago.{operations?' La comisión menos pasarela no es utilidad fiscal neta.':' Tus impuestos sobre la renta se calculan por separado.'}</Text>
    </>}
    <Pressable accessibilityRole="button" disabled={busy} onPress={()=>void refresh()} style={s.refresh}><Text style={s.action}>{busy?'Actualizando…':'Actualizar'}</Text></Pressable>
  </View>;
}
function Chip({label,active,onPress}:{label:string;active:boolean;onPress:()=>void}) {return <Pressable accessibilityRole="button" accessibilityState={{selected:active}} onPress={onPress} style={[s.chip,active&&s.active]}><Text style={[s.action,active&&{color:palette.white}]}>{label}</Text></Pressable>;}
function Metric({label,cents}:{label:string;cents:number}) {return <View style={s.metric}><Text style={s.total}>{formatMoney(cents/100)}</Text><Text style={s.text}>{label}</Text></View>;}
const s=StyleSheet.create({
  panel:{backgroundColor:palette.white,padding:18,borderRadius:18,borderWidth:1,borderColor:palette.line,gap:14,marginVertical:14},
  title:{fontSize:21,fontWeight:'900',color:palette.plum},heading:{fontSize:16,fontWeight:'800',color:palette.plum,marginTop:10},
  filters:{flexDirection:'row',flexWrap:'wrap',gap:8},chip:{minHeight:44,paddingHorizontal:16,borderRadius:14,backgroundColor:palette.cream,justifyContent:'center'},active:{backgroundColor:palette.action},action:{color:palette.action,fontWeight:'800'},
  cards:{flexDirection:'row',flexWrap:'wrap',gap:12},metric:{flexGrow:1,flexBasis:150,paddingVertical:12,borderBottomWidth:1,borderColor:palette.line,gap:6},total:{fontSize:24,fontWeight:'900',color:palette.plum},
  hint:{color:palette.muted,fontSize:12,lineHeight:19},text:{color:palette.ink,fontSize:13,lineHeight:20,flexShrink:1},value:{color:palette.plum,fontSize:13,fontWeight:'800'},line:{flexDirection:'row',justifyContent:'space-between',gap:12,paddingVertical:12,borderTopWidth:1,borderColor:palette.line},refresh:{padding:12,alignItems:'center'}
});

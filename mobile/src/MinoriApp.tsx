import { useEffect, useState } from 'react';
import { Alert, BackHandler, KeyboardAvoidingView, Pressable, RefreshControl, ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { currentMonth } from '../../frontend/src/domain/finance';
import { newMovementDraft } from '../../frontend/src/domain/movements';
import { randomUUID } from 'expo-crypto';
import type { Transaction } from '../../frontend/src/domain/models';
import { useMinoriSession } from './session';
import { brand, useTheme } from './theme';
import { Accounts, Commitments, MonthSelector, MovementDetail, Movements, ProductDetail, Projection, Summary } from './screens';
import { Button, ErrorNotice, Field, Icon, IconButton, Label, Loading, Logo, Panel, type Glyph } from './ui';
import { productName } from './selectors';
import { installedVersion, UpdateNotice, useAndroidUpdates } from './UpdateNotice';
import { MovementForm, type NewMovement } from './MovementForm';

type Tab = 'summary'|'accounts'|'movements'|'projection'|'commitments';
const tabs: {id:Tab; title:string; icon:Glyph}[]=[{id:'summary',title:'Resumen',icon:'home'}, {id:'accounts',title:'Cuentas',icon:'wallet'}, {id:'movements',title:'Movimientos',icon:'movements'}, {id:'projection',title:'Proyección',icon:'calendar'}, {id:'commitments',title:'Compromisos',icon:'commitments'}];
type Detail={kind:'product'|'movement';id:string}|{kind:'settings'|'new-movement'};

export default function MinoriApp() {
  const t=useTheme();const session=useMinoriSession();
  const updates=useAndroidUpdates();
  const [email,setEmail]=useState('');const [password,setPassword]=useState('');
  const [tab,setTab]=useState<Tab>('summary');const [month,setMonth]=useState(currentMonth);
  const [details,setDetails]=useState<Detail[]>([]);
  const [entry,setEntry]=useState<NewMovement|null>(null);
  const detail=details[details.length-1];
  const owner=session.account?.user.id;
  useEffect(()=>{setDetails([]);setEntry(null);setTab('summary');setMonth(currentMonth());setPassword('');},[owner]);
  useEffect(()=>{const sub=BackHandler.addEventListener('hardwareBackPress',()=>{
    if(detail?.kind==='new-movement'&&session.busy)return true;
    if(details.length){setDetails(previous=>previous.slice(0,-1));return true;}
    if(tab!=='summary'){setTab('summary');return true;}
    return false;
  });return()=>sub.remove();},[details.length,tab,detail?.kind,session.busy]);
  const showMovement=(id:string)=>setDetails(previous=>[...previous,{kind:'movement',id}]);
  const showProduct=(id:string)=>setDetails(previous=>[...previous,{kind:'product',id}]);
  const data=session.snapshot?.data;
  const openNewMovement=()=>{
    if(!data)return;
    if(!entry)setEntry({draft:newMovementDraft(data),id:randomUUID(),counterpartId:randomUUID()});
    setDetails(previous=>[...previous,{kind:'new-movement'}]);
  };
  const saveMovement=async(transactions:Transaction[])=>{
    if(await session.createMovement(transactions)){
      setEntry(null);setMonth(transactions[0].date.slice(0,7));setDetails([{kind:'movement',id:transactions[0].id}]);setTab('movements');
    }
  };
  const discardMovement=()=>Alert.alert('Descartar borrador','Se perderán los datos de este formulario.',[
    {text:'Continuar editando',style:'cancel'},
    {text:'Descartar',style:'destructive',onPress:()=>{setEntry(null);setDetails(previous=>previous.slice(0,-1));}},
  ]);
  const product=detail?.kind==='product'?data?.products.find(p=>p.id===detail.id):undefined;
  const movement=detail?.kind==='movement'?data?.transactions.find(m=>m.id===detail.id):undefined;
  const title=detail?.kind==='settings'?'Configuración':detail?.kind==='new-movement'?'Nuevo movimiento':product?productName(product):movement?movement.name:tabs.find(item=>item.id===tab)!.title;
  return <SafeAreaView style={{flex:1,backgroundColor:t.background}}><StatusBar style={t.dark?'light':'dark'}/>
    {updates.update&&<UpdateNotice update={updates.update} dismiss={updates.dismiss}/>}
    {!session.account?<KeyboardAvoidingView behavior="height" style={{flex:1}}><ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{flexGrow:1,justifyContent:'center',padding:24,gap:22}}>
      <View style={{alignItems:'center',gap:12}}><Logo size={94}/><Label bold size={38}>Minori</Label><Label muted>Gestiona tus finanzas, estés donde estés.</Label></View>
      <Panel style={{padding:20,gap:18}}><Label bold size={24}>Iniciar sesión</Label><Label muted>Usa la misma cuenta que tienes en Minori web.</Label>
        {session.pendingLogout?<><ErrorNotice message={session.error||'Queda pendiente cerrar la sesión anterior.'}/><Button title="Reintentar cierre de sesión" disabled={session.busy} onPress={()=>void session.logout()}/></>:<><Field label="Correo electrónico" autoCapitalize="none" keyboardType="email-address" autoComplete="email" value={email} onChangeText={setEmail} editable={!session.busy}/><Field label="Contraseña" secureTextEntry autoCapitalize="none" autoComplete="current-password" value={password} onChangeText={setPassword} editable={!session.busy}/><ErrorNotice message={session.error}/><Button title={session.busy?'Conectando…':'Ingresar'} disabled={session.busy||!email.trim()||!password} onPress={()=>{const value=password;setPassword('');void session.login(email,value);}}/></>}
      </Panel><Label muted size={12}>Minori {installedVersion} · Android</Label>
    </ScrollView></KeyboardAvoidingView>:<>
      <View style={{paddingHorizontal:18,paddingVertical:10,flexDirection:'row',alignItems:'center',gap:10}}>
        {detail?<IconButton name="back" label="Volver" disabled={detail.kind==='new-movement'&&session.busy} onPress={()=>setDetails(previous=>previous.slice(0,-1))}/>:<Logo size={42}/>}
        <View style={{flex:1,gap:2}}><Label size={13} muted>{detail?'Minori':tab==='summary'?`Hola, ${session.account.user.name}`:'Minori'}</Label><Label bold size={25}>{title}</Label></View>
        <IconButton name="refresh" label="Actualizar datos" disabled={session.busy} onPress={()=>void session.refresh()}/>
        {!detail&&<IconButton name="settings" label="Configuración" onPress={()=>setDetails([{kind:'settings'}])}/>}
      </View>
      <ScrollView key={detail?`${detail.kind}:${'id' in detail?detail.id:''}`:tab} keyboardShouldPersistTaps="handled" style={{flex:1}} contentContainerStyle={{padding:18,paddingTop:8,gap:16,paddingBottom:26}} refreshControl={detail?.kind==='new-movement'?undefined:<RefreshControl refreshing={session.busy} onRefresh={()=>void session.refresh()} tintColor={t.accent}/> }>
        <ErrorNotice message={session.error}/>
        {detail?.kind==='settings'?<Panel><Label bold size={20}>{session.account.user.name}</Label><Label muted>{session.account.user.email}</Label><Label muted>Versión {installedVersion}</Label><Button title={updates.checking?'Buscando…':'Buscar actualizaciones'} disabled={updates.checking} secondary onPress={()=>void updates.check(true)}/>{updates.status&&<Label muted>{updates.status}</Label>}<Button title="Cerrar sesión" disabled={session.busy} secondary onPress={()=>void session.logout()}/></Panel>:!data?<View style={{padding:28,gap:20}}>{session.busy?<Loading/>:<><Label muted>No se pueden mostrar los datos hasta comprobar la sesión y recuperar el perfil.</Label><Button title="Reintentar" onPress={()=>void session.refresh()}/><Button title="Cerrar sesión" secondary onPress={()=>void session.logout()}/></>}</View>:<>
          {!movement&&(!!product||(!detail&&tab!=='accounts'))&&<MonthSelector month={month} change={setMonth}/>}
          {detail?.kind==='new-movement'&&entry?<><MovementForm data={data} entry={entry} change={draft=>setEntry(previous=>previous?{...previous,draft}:null)} busy={session.busy} submit={saveMovement}/><Button secondary title="Descartar borrador" disabled={session.busy} onPress={discardMovement}/></>:product?<ProductDetail data={data} p={product} month={month} onMovement={showMovement}/>:movement?<MovementDetail data={data} item={movement}/>:detail?<Label muted>El registro ya no está disponible.</Label>:tab==='summary'?<Summary data={data} month={month} onMovement={showMovement}/>:tab==='accounts'?<Accounts data={data} onProduct={showProduct}/>:tab==='movements'?<><Button title={entry?'Continuar borrador':'Nuevo movimiento'} disabled={session.busy} onPress={openNewMovement}/><Movements data={data} month={month} onMovement={showMovement}/></>:tab==='projection'?<Projection data={data} month={month}/>:<Commitments data={data} month={month}/>}
        </>}
      </ScrollView>
      <View style={{flexDirection:'row',alignItems:'center',paddingHorizontal:8,paddingVertical:10,backgroundColor:t.surface,borderTopWidth:1,borderColor:t.border}}>{tabs.map(item=>{const selected=tab===item.id&&!detail;const center=item.id==='movements';return <Pressable key={item.id} accessibilityRole="tab" accessibilityLabel={item.title} accessibilityState={{selected}} disabled={detail?.kind==='new-movement'&&session.busy} onPress={()=>{setDetails([]);setTab(item.id);}} style={{flex:1,minHeight:52,alignItems:'center',justifyContent:'center'}}><View style={{backgroundColor:center?brand:selected?t.tint:'transparent',borderRadius:32,width:center?58:46,height:center?58:46,alignItems:'center',justifyContent:'center',marginTop:center?-20:0,borderWidth:center&&selected?2:0,borderColor:t.accent}}><Icon name={item.icon} color={center?'#FFFFFF':selected?t.accent:t.muted} size={center?29:24}/></View>{selected&&<View style={{height:3,width:18,borderRadius:2,backgroundColor:t.accent,marginTop:3}}/>}</Pressable>;})}</View>
    </>}
  </SafeAreaView>;
}

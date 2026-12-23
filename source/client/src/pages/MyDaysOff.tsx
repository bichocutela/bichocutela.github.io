import {useEffect,useState,type FormEvent} from "react";
import {onAuthStateChanged,signInWithEmailAndPassword,signOut,type User} from "firebase/auth";
import {Link} from "wouter";
import {nrdAuth} from "@/lib/firebase";
import {releaseRemoteSession} from "@/lib/nrdRemote";
import {currentMonth,daysInMonth,ensurePersonalAccess,loadDays,loginEmail,registeredEmail,saveDays,syncMessage,syncWalletAfterSave,validateWalletLink,walletRequest,type MonthSnapshot} from "@/lib/daysOffWallet";
import "./MyDaysOff.css";

function PersonalDays({user,onLogout}:{user:User;onLogout:()=>Promise<void>}) {
  const uid=user.uid;
  const [month,setMonth]=useState(currentMonth);
  const [loaded,setLoaded]=useState<MonthSnapshot|null>(null);
  const [days,setDays]=useState<number[]>([]);
  const [busy,setBusy]=useState(false);
  const [available,setAvailable]=useState(false);
  const [message,setMessage]=useState("");
  const [confirm,setConfirm]=useState(false);
  const [reload,setReload]=useState(0);
  useEffect(()=>{
    let active=true;
    setLoaded(null);setDays([]);setMessage("");setConfirm(false);setAvailable(false);
    if(!month)return;
    (async()=>{
      try {
        await ensurePersonalAccess(uid);
        const snapshot=await loadDays(uid,month);
        if(!active)return;setLoaded(snapshot);setDays(snapshot.days);
        try {
          const status=await walletRequest(uid,"status");
          if(active)setAvailable(status.enabled===true);
        }catch { if(active)setAvailable(false); }
      }catch(e){if(active)setMessage(e instanceof Error?e.message:"Não foi possível consultar as folgas.");}
    })();
    return ()=>{active=false;};
  },[uid,month,reload]);
  async function save(){
    if(!loaded)return;
    setBusy(true);setMessage("");
    try{
      const result=await saveDays(uid,month,days,loaded);
      setLoaded(result);setDays(result.days);setMessage("Folgas salvas na sua conta NRD.");
      try { const sync=await syncWalletAfterSave(uid);setMessage("Folgas salvas. "+syncMessage(sync.result)); }
      catch {setMessage("Folgas salvas. A sincronização do cartão tentará novamente automaticamente.");}
    } catch(e){setMessage(e instanceof Error?e.message:"Não foi possível salvar.");}
    finally{setBusy(false);}
  }
  async function wallet(add:boolean){
    setBusy(true);setMessage("");setConfirm(false);
    try {
      const result=await walletRequest(uid,add?"add":"sync-saved");
      if(!add)setMessage(syncMessage(result.result));
      else if(result.alreadySaved)setMessage("Seu cartão já está salvo e atualizado no servidor.");
      else if(!result.hasUpcoming)setMessage("Cadastre e salve ao menos uma próxima folga antes de adicionar.");
      else window.location.assign(validateWalletLink(result.saveUrl));
    }catch(e){setMessage(e instanceof Error?e.message:"Não foi possível acessar a Carteira.");}
    finally{setBusy(false);}
  }
  async function logout(){setBusy(true);try{await onLogout();}catch{setMessage("Não foi possível sair agora. Tente novamente conectado à internet.");}finally{setBusy(false);}}
  const dirty=loaded!==null&&JSON.stringify([...days].sort((a,b)=>a-b))!==JSON.stringify(loaded.days);
  return <>
    <div className="days-off-session"><span>Conta NRD conectada</span><button disabled={busy} onClick={logout}>Sair da conta</button></div>
    <section className="days-off-card">
      <h2>Escolha suas folgas</h2>
      <label>Mês <input type="month" value={month} min="2000-01" max="2099-12" disabled={busy||dirty} onChange={e=>{setLoaded(null);setMonth(e.target.value);}}/></label>
      {loaded?<div className="days-off-grid" aria-label="Selecione as datas do mês">{Array.from({length:daysInMonth(month)},(_,i)=>i+1).map(day=><button type="button" key={day} aria-pressed={days.includes(day)} disabled={busy} onClick={()=>setDays(old=>old.includes(day)?old.filter(d=>d!==day):[...old,day])}>{day}</button>)}</div>:<button disabled={busy||!month} onClick={()=>setReload(n=>n+1)}>Atualizar folgas</button>}
      {loaded&&<div className="days-off-actions"><button className="days-off-primary" disabled={busy||!dirty} onClick={save}>{busy?"Aguarde…":"Salvar folgas"}</button>{dirty?<button disabled={busy} onClick={()=>setDays(loaded.days)}>Cancelar alterações</button>:<button disabled={busy} onClick={()=>setReload(n=>n+1)}>Atualizar folgas</button>}</div>}
    </section>
    {available&&<section className="days-off-card">
      <h2>Carteira do Google</h2><p>Adicione uma única vez. O mesmo cartão acompanha suas folgas salvas ou removidas no NRD. A Carteira pode levar alguns instantes para mostrar as mudanças.</p>
      {confirm?<><p>Você autoriza enviar somente suas próximas folgas cadastradas à Carteira do Google. Escolha sua própria conta Google.</p><div className="days-off-actions"><button className="days-off-primary" disabled={busy} onClick={()=>wallet(true)}>Continuar</button><button onClick={()=>setConfirm(false)}>Cancelar</button></div></>:<div className="days-off-actions"><button className="days-off-wallet" disabled={busy||dirty||!loaded} onClick={()=>setConfirm(true)}><img width={220} src="/wallet-assets/adicionar-wallet-pt.png" alt="Adicionar à Carteira do Google"/></button><button disabled={busy||dirty} onClick={()=>wallet(false)}>Sincronizar agora</button></div>}
    </section>}
    {message&&<p role="status" className="days-off-message">{message}</p>}
  </>;
}
export default function MyDaysOff(){
  const [user,setUser]=useState<User|null>(null);
  const [ready,setReady]=useState(false);
  const [login,setLogin]=useState("");const [password,setPassword]=useState("");
  const [busy,setBusy]=useState(false);const [message,setMessage]=useState("");
  useEffect(()=>onAuthStateChanged(nrdAuth,value=>{setUser(value);setReady(true);}),[]);
  async function enter(e:FormEvent){
    e.preventDefault();setBusy(true);setMessage("");
    try{
      if(nrdAuth.currentUser&&!nrdAuth.currentUser.isAnonymous)throw Error("Saia da conta atual antes de entrar com outra.");
      const email=loginEmail(login);
      if(!registeredEmail(email))throw Error("Use seu usuário cadastrado no NRD.");
      await signInWithEmailAndPassword(nrdAuth,email,password);setPassword("");
    }catch(e){setMessage(e instanceof Error&&!e.message.includes("Firebase")?e.message:"Confira seu usuário e sua senha.");}
    finally{setBusy(false);}
  }
  async function logout(){if(nrdAuth.currentUser&&!nrdAuth.currentUser.isAnonymous)await releaseRemoteSession();await signOut(nrdAuth);setMessage("");}
  return <main className="days-off-page"><Link href="/" className="days-off-back">← Voltar ao início</Link><h1>Minhas Folgas</h1><p>Consulte suas datas pessoais e leve-as na Carteira do Google.</p>
    {!ready?<p role="status">Carregando…</p>:user&&!user.isAnonymous&&registeredEmail(user.email)?<PersonalDays key={user.uid} user={user} onLogout={logout}/>:user&&!user.isAnonymous?<button onClick={()=>void logout().catch(()=>setMessage("Não foi possível sair."))}>Sair da conta atual</button>:<form className="days-off-card" onSubmit={enter}><h2>Entre na sua conta NRD</h2><label>Usuário NRD<input value={login} onChange={e=>setLogin(e.target.value)} autoComplete="username" required/></label><label>Senha<input type="password" value={password} onChange={e=>setPassword(e.target.value)} autoComplete="current-password" required/></label><button className="days-off-primary" disabled={busy}>{busy?"Entrando…":"Entrar"}</button></form>}
    {message&&<p role="alert" className="days-off-message">{message}</p>}
  </main>;
}

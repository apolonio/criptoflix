"use client";
import { useCallback, useRef, useEffect, useState, type FormEvent } from "react";
import { walletInput, networks, walletNames, type WalletEntry, type WalletInput } from "@/lib/crypto-address";

const explorers: Record<WalletInput["network"],string> = {
  Bitcoin:"https://mempool.space/address/",
  Solana:"https://solscan.io/account/",
  Cardano:"https://cardanoscan.io/address/",
  Ethereum:"https://etherscan.io/address/",
  Stacks:"https://explorer.hiro.so/address/",
};
export default function WalletRegistry(){
  const [items,setItems]=useState<WalletEntry[]>([]);
  const [wallet,setWallet]=useState<WalletInput["wallet"]>("BlueWallet");
  const [network,setNetwork]=useState<WalletInput["network"]>("Bitcoin");
  const [address,setAddress]=useState("");
  const [message,setMessage]=useState("");
  const [busy,setBusy]=useState(false);
  const [loaded,setLoaded]=useState(false);
  const [loading,setLoading]=useState(true);
  const [loadError,setLoadError]=useState("");
  const [saving,setSaving]=useState(false);
  const revision=useRef(0);
  const load=useCallback(async()=>{
    const version=++revision.current;
    setLoading(true);setLoadError("");
    try {
      const response=await fetch("/api/crypto/wallets",{cache:"no-store",signal:AbortSignal.timeout(15000)});
      if(!response.ok) throw new Error();
      const data=await response.json() as {wallets: WalletEntry[]};
      if(!Array.isArray(data.wallets)) throw new Error();
      if(version===revision.current){setItems(data.wallets);setLoaded(true);}
    } catch {
      if(version===revision.current)setLoadError("Não foi possível atualizar a lista de carteiras.");
    } finally {if(version===revision.current)setLoading(false);}
  },[]);
  useEffect(()=>{void load();return ()=>{revision.current++;};},[load]);
  async function submit(e:FormEvent<HTMLFormElement>){
    e.preventDefault();
    if(busy)return;
    const parsed=walletInput.safeParse({wallet,network,address});
    if(!parsed.success){
      setMessage(network==="Solana"?"Confira o endereço público Solana. Use de 32 a 44 caracteres em Base58, sem espaços internos ou prefixo solana:.":
        "Endereço incompatível com "+network+". Confira a rede e o endereço público.");
      return;
    }
    setBusy(true);setSaving(true);setMessage("");
    try{
      const r=await fetch("/api/crypto/wallets",{method:"POST",signal:AbortSignal.timeout(15000),headers:{"Content-Type":"application/json"},body:JSON.stringify(parsed.data)});
      const result=await r.json().catch(()=>null) as {saved?:boolean,id?:string,error?:string}|null;
      if(!r.ok){setMessage(result?.error || "Falha no cadastro ("+r.status+"). Confira sua sessão e tente novamente.");return;}
      if(!result?.saved || !result.id || !/^[a-f0-9]{64}$/.test(result.id))throw new Error();
      const entry={...parsed.data,id:result.id};
      setItems(list=>[entry,...list.filter(item=>item.id!==entry.id)]);
      setAddress("");
      setMessage(items.some(item=>item.id===entry.id)?"Este endereço já estava cadastrado.":"Endereço confirmado em "+wallet+" · "+network+".");
      if(!loaded || loadError)void load();
    }catch{setMessage("Não foi possível confirmar o cadastro. Recarregue a lista ou tente novamente com o mesmo endereço.");}
    finally{setBusy(false);setSaving(false);}
  }
  async function remove(id:string){
    if(!window.confirm("Excluir este endereço do inventário? Isso não altera a blockchain."))return;
    setBusy(true);setMessage("");
    try{
      const r=await fetch("/api/crypto/wallets?id="+encodeURIComponent(id),{method:"DELETE"});
      if(!r.ok)throw new Error("Erro ao excluir.");
      await load();setMessage("Registro removido.");
    }catch(e){setMessage(e instanceof Error?e.message:"Erro ao excluir.");}finally{setBusy(false);}
  }
  return <section className="rounded-xl border border-emerald-200 bg-white p-5 text-slate-900">
    <h2 className="text-xl font-bold">Carteiras e endereços públicos</h2>
    <p className="my-3 text-sm">Somente endereços públicos de redes principais. Não cole palavras de recuperação, chaves privadas ou XPUB. A validação inicial verifica formato, não confirma titularidade nem checksum.</p>
    <form onSubmit={submit} className="grid gap-3 sm:grid-cols-2">
      <label>Carteira<select className="block w-full rounded border p-2" disabled={busy} value={wallet} onChange={e=>{
        const next=e.target.value as WalletInput["wallet"];
        setWallet(next);setMessage("");
        if(next==="Phantom")setNetwork("Solana");
        if(next==="BlueWallet")setNetwork("Bitcoin");
        if(next==="Lace")setNetwork("Cardano");
        if(next==="MetaMask")setNetwork("Ethereum");
      }}>{walletNames.map(w=><option key={w}>{w}</option>)}</select></label>
      <label>Rede<select className="block w-full rounded border p-2" disabled={busy} value={network} onChange={e=>{setNetwork(e.target.value as WalletInput["network"]);setMessage("");}}>{networks.map(n=><option key={n}>{n}</option>)}</select></label>
      <label className="sm:col-span-2">Endereço público<input required maxLength={120} autoComplete="off" spellCheck={false} className="block w-full rounded border p-2 font-mono" disabled={busy} placeholder={"Endereço público da rede "+network} value={address} onChange={e=>{setAddress(e.target.value);setMessage("");}}/></label>
      <button type="submit" disabled={busy} className="rounded bg-emerald-900 p-3 text-white disabled:opacity-50">{saving?"Cadastrando…":"Cadastrar endereço"}</button>
    </form>
    <p role="status" className="my-3">{message}</p>
    {loading&&<p>Atualizando carteiras…</p>}
    {loadError&&<p role="alert">{loadError}</p>}
    {!loading&&<button type="button" disabled={busy} onClick={()=>void load()}>Recarregar lista</button>}
    {loaded&&!loading&&!loadError&&items.length===0&&<p>Nenhum endereço cadastrado.</p>}
    <div className="grid gap-3">{items.map(item=><article key={item.id} className="rounded border p-3">
      <strong>{item.wallet} · {item.network}</strong><p className="break-all font-mono text-sm">{item.address}</p>
      <div className="flex flex-wrap gap-4 text-sm mt-2">
        <a className="underline" target="_blank" rel="noopener noreferrer" href={explorers[item.network]+encodeURIComponent(item.address)}>Consultar blockchain</a>
        <button type="button" onClick={()=>navigator.clipboard.writeText(item.address).then(()=>setMessage("Endereço copiado.")).catch(()=>setMessage("Não foi possível copiar."))}>Copiar</button>
        <button disabled={busy} type="button" className="text-red-700" onClick={()=>remove(item.id)}>Excluir</button>
      </div>
    </article>)}</div>
  </section>;
}

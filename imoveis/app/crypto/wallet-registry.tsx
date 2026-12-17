"use client";
import { useCallback, useEffect, useState, type FormEvent } from "react";
import { networks, walletNames, type WalletEntry, type WalletInput } from "@/lib/crypto-address";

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
  const load=useCallback(async()=>{
    const response=await fetch("/api/crypto/wallets",{cache:"no-store"});
    if(!response.ok) throw new Error("Não foi possível carregar os registros.");
    const data=await response.json();
    setItems(data.wallets);setLoaded(true);
  },[]);
  useEffect(()=>{load().catch(()=>setMessage("Não foi possível carregar os registros."));},[load]);
  async function submit(e:FormEvent<HTMLFormElement>){
    e.preventDefault();setBusy(true);setMessage("");
    try{
      const r=await fetch("/api/crypto/wallets",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({wallet,network,address})});
      if(!r.ok)throw new Error((await r.json()).error || "Erro ao salvar.");
      setAddress("");await load();setMessage("Endereço registrado.");
    }catch(e){setMessage(e instanceof Error?e.message:"Erro ao salvar.");}finally{setBusy(false);}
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
      <label>Carteira<select className="block w-full rounded border p-2" value={wallet} onChange={e=>setWallet(e.target.value as WalletInput["wallet"])}>{walletNames.map(w=><option key={w}>{w}</option>)}</select></label>
      <label>Rede<select className="block w-full rounded border p-2" value={network} onChange={e=>setNetwork(e.target.value as WalletInput["network"])}>{networks.map(n=><option key={n}>{n}</option>)}</select></label>
      <label className="sm:col-span-2">Endereço público<input required maxLength={120} autoComplete="off" spellCheck={false} className="block w-full rounded border p-2 font-mono" value={address} onChange={e=>setAddress(e.target.value)}/></label>
      <button disabled={busy||!loaded} className="rounded bg-emerald-900 p-3 text-white disabled:opacity-50">Cadastrar endereço</button>
    </form>
    <p role="status" className="my-3">{message}</p>
    {loaded&&items.length===0&&<p>Nenhum endereço cadastrado.</p>}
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

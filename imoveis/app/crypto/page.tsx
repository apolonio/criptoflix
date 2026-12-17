import { requireAppProfile } from "@/lib/app-auth";
import { chatGPTSignInPath } from "@/app/chatgpt-auth";

export const dynamic = "force-dynamic";

export default async function CryptoPage() {
  try { await requireAppProfile(); }
  catch {
    return <main className="access-screen"><section className="access-panel"><h1>Acesso restrito</h1><a className="access-button" href={chatGPTSignInPath("/crypto")}>Entrar</a></section></main>;
  }
  return <main style={{maxWidth:1100,margin:"auto",padding:32}}>
    <a href="/">← Gestão Casa</a>
    <h1>Gestão de criptomoedas</h1>
    <p>Inventário patrimonial e autocustódia</p>
    <p>Em desenvolvimento — nenhum saldo cadastrado.</p>
    <section style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(210px,1fr))",gap:16}}>
      {["Patrimônio atual","Capital investido","Rentabilidade","Aportes DCA"].map(label=><article key={label} style={{border:"1px solid #42604f",borderRadius:12,padding:20}}><h2>{label}</h2><p>—</p></article>)}
    </section>
    <h2>Carteiras e endereços públicos</h2>
    <p>O cadastro será disponibilizado após validação do armazenamento e das permissões familiares.</p>
    <h2>Manual da família</h2>
    <p>Endereços públicos permitem consultar transações e saldos, mas não recuperar ou movimentar os ativos. Nunca informe frases de recuperação, senhas ou chaves privadas neste sistema.</p>
  </main>;
}

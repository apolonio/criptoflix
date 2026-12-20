import { chatGPTSignInPath, getChatGPTUser } from "@/app/chatgpt-auth";
import { AppAccessError, requireAppProfile } from "@/lib/app-auth";

export const dynamic = "force-dynamic";

function AccessScreen({
  title,
  message,
  action,
}: {
  title: string;
  message: string;
  action?: React.ReactNode;
}) {
  return (
    <main className="access-screen">
      <section className="access-story" aria-label="Kasa 360">
        <div className="access-brand"><span>K</span><strong>Kasa 360<small>GESTÃO PATRIMONIAL</small></strong></div>
        <div className="access-story-content">
          <p className="access-kicker">CLAREZA PARA CUIDAR DO SEU PATRIMÔNIO</p>
          <h2>Seu patrimônio.<br />Uma visão completa.</h2>
          <p>Acompanhe seus imóveis, investimentos e criptomoedas em um só lugar.</p>
          <div className="access-features"><span>Imóveis</span><span>Investimentos</span><span>Criptomoedas</span></div>
        </div>
        <svg className="access-buildings" viewBox="0 0 600 160" fill="none" aria-hidden="true">
          <path d="M0 150H600M35 150V75L110 25L185 75V150M75 150V90H145V150M230 150V15H365V150M260 45H280M315 45H335M260 75H280M315 75H335M260 105H280M315 105H335M420 150V65L490 20L560 65V150M455 150V85H525V150" stroke="currentColor" strokeWidth="1.5" />
        </svg>
        <p className="access-story-footer">Informação organizada. Decisões com mais clareza.</p>
      </section>
      <section className="access-entry">
        <div className="access-panel">
          <span className="access-badge">ACESSO DA EQUIPE</span>
          <h1>{title}</h1>
          <p className="access-message">{message}</p>
          {action}
          <div className="access-help"><strong>Acesso para usuários autorizados</strong><p>Use a conta vinculada ao seu cadastro. Se precisar de acesso, entre em contato com o administrador.</p></div>
        </div>
        <footer className="access-entry-footer">Kasa 360 · Gestão de imóveis e patrimônio</footer>
      </section>
    </main>
  );
}

export default async function Home() {
  const identity = await getChatGPTUser();
  if (!identity) {
    return (
      <AccessScreen
        title="Bem-vindo ao Kasa 360"
        message="Entre com sua conta autorizada para consultar seu patrimônio e acompanhar as movimentações."
        action={
          <a className="access-button" href={chatGPTSignInPath("/")} target="_top">
            Entrar com ChatGPT
          </a>
        }
      />
    );
  }

  try {
    await requireAppProfile();
  } catch (error) {
    const message =
      error instanceof AppAccessError
        ? error.message
        : "Não foi possível validar seu acesso.";
    return <AccessScreen title="Acesso ainda não liberado" message={message} />;
  }

  return (
    <main className="app-frame-shell">
      <iframe title="Kasa 360" src="/gestao/index.html?v=finance-37" className="app-frame" />
    </main>
  );
}

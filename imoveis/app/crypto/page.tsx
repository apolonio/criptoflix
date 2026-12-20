import Panel from "./panel";
import "./panel.css";
import { requireAdminProfile } from "@/lib/app-auth";
import { chatGPTSignInPath } from "@/app/chatgpt-auth";

export const dynamic = "force-dynamic";

export default async function CryptoPage() {
  try {
    await requireAdminProfile();
  } catch {
    return (
      <main className="access-screen">
        <section className="access-panel">
          <h1>Acesso restrito</h1>
          <a className="access-button" href={chatGPTSignInPath("/crypto")}>
            Entrar
          </a>
        </section>
      </main>
    );
  }
  return <Panel />;
}

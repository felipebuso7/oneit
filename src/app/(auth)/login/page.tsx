import { login } from "./actions";
import Image from "next/image";
import { PasswordInput } from "./password-input";
import { LoginSubmitButton } from "./submit-button";
import brandStyles from "./login-brand.module.css";

type LoginPageProps = {
  searchParams: Promise<{ message?: string; error?: string }>;
};

export default async function LoginPage({ searchParams }: LoginPageProps) {
  const { message, error } = await searchParams;
  const selfHosted = process.env.ONEIT_DEPLOYMENT_MODE === "self_hosted";

  return (
    <main className="oneit-login-shell">
      <section className="oneit-login-context" aria-label="OneIT Gestão de Serviços e Operações">
        <div className="oneit-login-context-inner">
          <div className={`oneit-login-brand-row ${brandStyles.desktopRow}`}>
            <Image src="/brand/oneit-white.png" alt="OneIT" width={280} height={112} priority className={`oneit-login-logo ${brandStyles.oneitLogo}`} />
            <Image src="/servicia-logo-field-white.png" alt="Servicia Facilities Services" width={1582} height={376} priority className={`oneit-login-partner-logo ${brandStyles.serviciaLogo}`} />
          </div>
          <p className="oneit-login-kicker">OneIT · operações de campo</p>
          <h2>Controle o chamado do registro ao atendimento</h2>
          <p>Acompanhe equipes, agendas e execução no mesmo fluxo operacional</p>
          <div className="oneit-login-route" aria-label="Fluxo operacional: chamado, agenda e atendimento">
            <span><i />Chamado</span><b aria-hidden="true" /><span><i />Agenda</span><b aria-hidden="true" /><span><i />Atendimento</span>
          </div>
        </div>
      </section>
      <form action={login} className="oneit-login-card" aria-labelledby="login-title">
        <div className="oneit-login-brand-mobile">
          <div className={`oneit-login-brand-row oneit-login-brand-row-mobile ${brandStyles.mobileRow}`}>
            <Image src="/brand/oneit-white.png" alt="OneIT" width={280} height={112} priority className={`oneit-login-logo oneit-login-logo-dark ${brandStyles.mobileOneitLogo}`} />
            <Image src="/servicia-logo-field-white.png" alt="Servicia Facilities Services" width={1582} height={376} priority className={`oneit-login-partner-logo oneit-login-partner-logo-mobile ${brandStyles.mobileServiciaLogo}`} />
          </div>
        </div>
        <p className="oneit-login-kicker oneit-login-kicker-dark">Acesso corporativo</p>
        <h1 id="login-title">Acessar a operação</h1>
        <p className="oneit-login-subtitle">Use sua conta autorizada para continuar</p>
        {message ? <p className="oneit-login-message oneit-login-message-info" role="status">{message}</p> : null}
        {error === "environment" ? <p className="oneit-login-message oneit-login-message-error" role="alert">O ambiente de produção não está configurado para autenticação. Contate o administrador.</p> : error ? <p className="oneit-login-message oneit-login-message-error" role="alert">Não foi possível concluir a autenticação. Tente novamente ou contate o administrador.</p> : null}
        {selfHosted ? <a href="/api/auth/oidc/login?next=/portal" className="oneit-login-submit oneit-login-submit-link">Entrar com OneIT ID</a> : <>
          <label className="oneit-login-label" htmlFor="email">E-mail</label>
          <input autoFocus className="oneit-login-input oneit-login-input-standalone" id="email" name="email" type="email" autoComplete="email" placeholder="Seu e-mail corporativo" required aria-describedby="email-hint" />
          <span id="email-hint" className="sr-only">Informe seu e-mail corporativo</span>
          <label className="oneit-login-label oneit-login-label-spaced" htmlFor="password">Senha</label>
          <PasswordInput />
          <span id="password-hint" className="sr-only">Informe sua senha. Use o botão ao lado para mostrar ou ocultar o texto.</span>
          <LoginSubmitButton />
          <a className="oneit-login-recovery" href="/forgot-password">Esqueci minha senha</a>
        </>}
      </form>
    </main>
  );
}

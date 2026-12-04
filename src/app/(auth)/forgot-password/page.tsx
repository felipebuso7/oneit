import Image from "next/image";

import { requestPasswordRecovery } from "../login/actions";

type ForgotPasswordPageProps = {
  searchParams: Promise<{ message?: string }>;
};

export default async function ForgotPasswordPage({ searchParams }: ForgotPasswordPageProps) {
  const { message } = await searchParams;

  return (
    <main className="oneit-login-shell">
      <section className="oneit-login-context" aria-hidden="true"><div className="oneit-login-context-inner"><Image src="/brand/oneit-white.png" alt="" width={200} height={112} priority className="h-12 w-40 object-contain object-left" /><p className="oneit-login-kicker">Acesso seguro</p><h2>Recupere o acesso à operação.</h2><div className="oneit-login-route"><span /><span /><span /></div></div></section>
      <form action={requestPasswordRecovery} aria-labelledby="forgot-title" className="oneit-login-card">
        <div className="oneit-login-brand-mobile"><Image src="/brand/oneit-color.png" alt="OneIT" width={200} height={112} priority className="h-12 w-40 object-contain object-left" /></div>
        <p className="oneit-login-kicker oneit-login-kicker-dark">Recuperação de acesso</p>
        <h1 id="forgot-title">Redefinir senha</h1>
        <p className="oneit-login-subtitle">Informe o e-mail corporativo. A confirmação será sempre a mesma.</p>
        {message ? <p className="oneit-login-message oneit-login-message-info" role="status">{message}</p> : null}
        <label className="oneit-login-label" htmlFor="email">E-mail</label>
        <input className="oneit-login-input mt-2 w-full" id="email" name="email" type="email" autoComplete="email" required aria-describedby="email-hint" />
        <span id="email-hint" className="sr-only">Informe seu e-mail corporativo</span>
        <button className="oneit-login-submit" type="submit">Enviar instruções</button>
        <a className="oneit-login-recovery" href="/login">Voltar para o acesso</a>
      </form>
    </main>
  );
}

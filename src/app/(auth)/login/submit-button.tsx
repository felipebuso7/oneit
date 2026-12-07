"use client";

import { useFormStatus } from "react-dom";

export function LoginSubmitButton() {
  const { pending } = useFormStatus();
  return <button className="oneit-login-submit" type="submit" disabled={pending}>{pending ? "Entrando…" : "Entrar na operação"}</button>;
}

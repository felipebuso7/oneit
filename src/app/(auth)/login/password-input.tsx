"use client";

import { useState } from "react";

export function PasswordInput() {
  const [visible, setVisible] = useState(false);

  return (
    <div className="relative mt-2">
      <input
        className="oneit-login-input"
        id="password"
        name="password"
        type={visible ? "text" : "password"}
        autoComplete="current-password"
        placeholder="Sua senha"
        required
        aria-describedby="password-hint"
      />
      <button
        type="button"
        className="oneit-password-toggle"
        aria-label={visible ? "Ocultar senha" : "Mostrar senha"}
        aria-pressed={visible}
        onClick={() => setVisible((current) => !current)}
      >
        <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
          {visible ? <><path d="M3 3l18 18" /><path d="M10.6 10.6a2 2 0 0 0 2.8 2.8" /><path d="M9.9 4.3A11.4 11.4 0 0 1 12 4c5.2 0 8.5 4 9.7 6-.5.9-1.4 2.1-2.7 3.1" /><path d="M6.2 6.2C4.7 7.2 3.5 8.6 2.3 10c1.2 2 4.5 6 9.7 6 1 0 1.9-.2 2.7-.5" /></> : <><path d="M2.3 12S5.6 6 12 6s9.7 6 9.7 6-3.3 6-9.7 6-9.7-6-9.7-6Z" /><circle cx="12" cy="12" r="2.5" /></>}
        </svg>
      </button>
    </div>
  );
}

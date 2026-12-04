import type { ButtonHTMLAttributes, ReactNode } from "react";

type OneitButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: "primary" | "secondary" | "action" | "danger";
  loading?: boolean;
  children: ReactNode;
};

const variants = { primary: "oneit-button--primary", secondary: "oneit-button--secondary", action: "oneit-button--action", danger: "oneit-button--danger" } as const;

export function OneitButton({ variant = "primary", loading = false, disabled, children, className = "", ...props }: OneitButtonProps) {
  return <button {...props} disabled={disabled || loading} className={`oneit-btn oneit-button ${variants[variant]} inline-flex items-center justify-center gap-2 ${className}`} aria-busy={loading || undefined}>{loading && <span className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-current border-r-transparent" aria-hidden="true" />}{loading ? "Processando" : children}</button>;
}

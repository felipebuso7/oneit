import type { ButtonHTMLAttributes, ReactNode } from "react";

type OneitButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: "primary" | "secondary" | "action" | "danger";
  loading?: boolean;
  loadingLabel?: string;
  children: ReactNode;
};

const variants = { primary: "oneit-button--primary", secondary: "oneit-button--secondary", action: "oneit-button--action", danger: "oneit-button--danger" } as const;

export function OneitButton({ variant = "primary", loading = false, loadingLabel, disabled, children, className = "", ...props }: OneitButtonProps) {
  return <button {...props} disabled={disabled || loading} className={`oneit-button ${variants[variant]} ${className}`} aria-busy={loading || undefined}>
    {loading && <span className="size-4 shrink-0 rounded-full border-2 border-current border-r-transparent motion-safe:animate-spin" aria-hidden="true" />}
    {loading ? loadingLabel ?? children : children}
  </button>;
}

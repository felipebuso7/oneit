import { cloneElement, isValidElement, type InputHTMLAttributes, type ReactElement, type ReactNode, type SelectHTMLAttributes, type TextareaHTMLAttributes } from "react";

type OneitFieldProps = {
  label: string;
  id: string;
  hint?: string;
  error?: string;
  children: ReactNode;
};

export function OneitField({ label, id, hint, error, children }: OneitFieldProps) {
  const describedBy = error ? `${id}-error` : hint ? `${id}-hint` : undefined;
  return <div className="oneit-field">
    <label className="oneit-field__label" htmlFor={id}>{label}</label>
    {isValidElement(children) ? cloneElement(children as ReactElement<Record<string, unknown>>, { "aria-describedby": describedBy, "aria-invalid": Boolean(error) }) : children}
    {hint && !error ? <p className="oneit-field__hint" id={`${id}-hint`}>{hint}</p> : null}
    {error ? <p className="oneit-field__error" id={`${id}-error`} role="alert">{error}</p> : null}
  </div>;
}

export function OneitInput(props: InputHTMLAttributes<HTMLInputElement>) {
  return <input {...props} className={`oneit-control w-full px-3 ${props.className ?? ""}`} />;
}

export function OneitSelect(props: SelectHTMLAttributes<HTMLSelectElement>) {
  return <select {...props} className={`oneit-control w-full px-3 ${props.className ?? ""}`} />;
}

export function OneitTextarea(props: TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return <textarea {...props} className={`oneit-control w-full px-3 py-2 ${props.className ?? ""}`} />;
}

import {useId} from 'react';
import type { ButtonHTMLAttributes, ReactNode } from 'react';

export function Panel({ title, children }: { title: string; children: ReactNode }) {
  const heading=useId();
  return <section className="panel" aria-labelledby={heading}><h2 id={heading}>{title}</h2>{children}</section>;
}
export function Button({ children, className = '', ...props }: ButtonHTMLAttributes<HTMLButtonElement>) {
  return <button className={'button ' + className} {...props}>{children}</button>;
}
export function Field({ label, children }: { label: string; children: ReactNode }) {
  return <label className="field"><span>{label}</span>{children}</label>;
}
export function Notice({ children, error = false }: { children: ReactNode; error?: boolean }) {
  return <p className={error ? 'notice error' : 'notice'} role={error ? 'alert' : 'status'}>{children}</p>;
}
export function Result({ value }: { value: unknown }) {
  return value === null || value === undefined ? null : <pre className="result" aria-live="polite">{JSON.stringify(value, null, 2)}</pre>;
}
export function EmptyState({ children }: { children: ReactNode }) {
  return <div className="empty">{children}</div>;
}

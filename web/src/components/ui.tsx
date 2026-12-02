import {
  Children,
  cloneElement,
  createContext,
  useContext,
  useEffect,
  isValidElement,
  useId,
  useRef,
  type ButtonHTMLAttributes,
  type InputHTMLAttributes,
  type ReactNode,
  type SelectHTMLAttributes,
  type TextareaHTMLAttributes,
} from "react";
import { Link } from "react-router-dom";
import type { ApiFieldError } from "../lib/api";
import { useDocumentTitle } from "../lib/document-title";

export function cx(...parts: Array<string | false | null | undefined>): string {
  return parts.filter(Boolean).join(" ");
}

export function PageHeader({ title, description, actions }: { title: string; description?: string; actions?: ReactNode }) {
  useDocumentTitle(title);
  return (
    <div className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-slate-900">{title}</h1>
        {description && <p className="mt-1 max-w-3xl text-sm text-slate-600">{description}</p>}
      </div>
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </div>
  );
}

export function Card({ children, className, title, actions }: { children: ReactNode; className?: string; title?: string; actions?: ReactNode }) {
  return (
    <section className={cx("rounded-lg border border-slate-200 bg-surface shadow-sm", className)}>
      {(title || actions) && (
        <header className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 px-4 py-3">
          {title && <h2 className="text-sm font-semibold text-slate-900">{title}</h2>}
          {actions}
        </header>
      )}
      <div className="p-4">{children}</div>
    </section>
  );
}

export function Button({
  variant = "primary",
  className,
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: "primary" | "secondary" | "danger" | "ghost" | "destructive" }) {
  const styles = {
    primary: "bg-teal-700 text-white hover:bg-teal-800 disabled:bg-slate-200 disabled:text-slate-600",
    secondary: "border border-slate-500 bg-surface text-slate-800 hover:bg-slate-50 disabled:text-slate-400",
    danger: "bg-red-700 text-white hover:bg-red-800 disabled:bg-slate-200 disabled:text-slate-600",
    ghost: "text-slate-700 hover:bg-slate-100 disabled:text-slate-400",
    // Red text for actions that remove something (for example Remove, Delete, Deactivate).
    destructive: "font-semibold text-red-800 hover:bg-red-50 hover:text-red-900 disabled:text-slate-400",
  } as const;
  return (
    <button
      {...props}
      className={cx(
        "inline-flex items-center justify-center gap-2 rounded-md px-3.5 py-2 text-sm font-medium transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-teal-600 focus-visible:ring-offset-2 disabled:cursor-not-allowed",
        styles[variant],
        className,
      )}
    />
  );
}

export function ButtonLink({ to, children, variant = "secondary" }: { to: string; children: ReactNode; variant?: "primary" | "secondary" }) {
  const styles = variant === "primary" ? "bg-teal-700 text-white hover:bg-teal-800" : "border border-slate-500 bg-surface text-slate-800 hover:bg-slate-50";
  return (
    <Link
      to={to}
      className={cx(
        "inline-flex shrink-0 items-center justify-center gap-2 whitespace-nowrap rounded-md px-3.5 py-2 text-sm font-medium focus:outline-none focus-visible:ring-2 focus-visible:ring-teal-600 focus-visible:ring-offset-2",
        styles,
      )}
    >
      {children}
    </Link>
  );
}

// Shared look for every text-like control, so custom controls (such as the product picker) match.
export const fieldClass =
  "mt-1 block w-full rounded-md border border-slate-500 bg-surface px-3 py-2 text-sm text-slate-900 shadow-sm placeholder:text-slate-500 focus:border-teal-600 focus:outline-none focus:ring-1 focus:ring-teal-600 disabled:bg-slate-100 aria-[invalid=true]:border-red-600";

// Lets inputs inside a <Field> point at its hint and error text (aria-describedby), so screen
// readers announce the message together with the field.
const FieldContext = createContext<{ describedBy?: string } | null>(null);

export function Field({
  label,
  hint,
  error,
  children,
  htmlFor,
}: {
  label: string;
  hint?: string;
  error?: string;
  children: ReactNode;
  htmlFor: string;
}) {
  const hintId = `${htmlFor}-hint`;
  const errorId = `${htmlFor}-error`;
  const describedBy = [hint && !error ? hintId : null, error ? errorId : null].filter(Boolean).join(" ") || undefined;
  return (
    <div>
      <label htmlFor={htmlFor} className="block text-sm font-medium text-slate-800">
        {label}
      </label>
      <FieldContext.Provider value={{ describedBy }}>{children}</FieldContext.Provider>
      {hint && !error && (
        <p id={hintId} className="mt-1 text-xs text-slate-500">
          {hint}
        </p>
      )}
      {error && (
        <p id={errorId} role="alert" className="mt-1 text-xs text-red-700">
          {error}
        </p>
      )}
    </div>
  );
}

// Combines an explicit aria-describedby with the one supplied by the surrounding Field.
export function useDescribedBy(explicit: string | undefined): string | undefined {
  const field = useContext(FieldContext);
  return explicit ?? field?.describedBy;
}

export function TextInput(props: InputHTMLAttributes<HTMLInputElement> & { invalid?: boolean }) {
  const { invalid, className, ...rest } = props;
  const describedBy = useDescribedBy(rest["aria-describedby"]);
  return <input {...rest} aria-describedby={describedBy} aria-invalid={invalid || undefined} className={cx(fieldClass, className)} />;
}

export function TextArea(props: TextareaHTMLAttributes<HTMLTextAreaElement> & { invalid?: boolean }) {
  const { invalid, className, ...rest } = props;
  const describedBy = useDescribedBy(rest["aria-describedby"]);
  return <textarea {...rest} aria-describedby={describedBy} aria-invalid={invalid || undefined} className={cx(fieldClass, "min-h-20", className)} />;
}

export function Select(props: SelectHTMLAttributes<HTMLSelectElement> & { invalid?: boolean }) {
  const { invalid, className, children, ...rest } = props;
  const describedBy = useDescribedBy(rest["aria-describedby"]);
  return (
    <select {...rest} aria-describedby={describedBy} aria-invalid={invalid || undefined} className={cx(fieldClass, "pr-8", className)}>
      {children}
    </select>
  );
}

// Maps server field errors (e.g. "quantity") onto a form field's error text.
export function fieldError(fields: ApiFieldError[] | undefined, name: string): string | undefined {
  return fields?.find((f) => f.path === name)?.message;
}

export function Alert({ tone = "error", children }: { tone?: "error" | "success" | "info" | "warning"; children: ReactNode }) {
  const styles = {
    error: "border-red-200 bg-red-50 text-red-900",
    success: "border-emerald-200 bg-emerald-50 text-emerald-900",
    info: "border-sky-200 bg-sky-50 text-sky-900",
    warning: "border-amber-200 bg-amber-50 text-amber-900",
  } as const;
  return (
    <div role={tone === "error" ? "alert" : "status"} className={cx("rounded-md border px-3 py-2 text-sm", styles[tone])}>
      {children}
    </div>
  );
}

export function Badge({ children, tone = "neutral" }: { children: ReactNode; tone?: "neutral" | "success" | "danger" | "warning" | "info" }) {
  const styles = {
    neutral: "bg-slate-100 text-slate-700 ring-slate-200",
    success: "bg-emerald-50 text-emerald-800 ring-emerald-200",
    danger: "bg-red-50 text-red-800 ring-red-200",
    warning: "bg-amber-50 text-amber-900 ring-amber-200",
    info: "bg-sky-50 text-sky-900 ring-sky-200",
  } as const;
  return (
    <span className={cx("inline-flex items-center whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-medium ring-1 ring-inset", styles[tone])}>
      {children}
    </span>
  );
}

export function Spinner({ label = "Loading" }: { label?: string }) {
  return (
    <div role="status" className="flex items-center gap-2 py-8 text-sm text-slate-600">
      <span className="h-4 w-4 animate-spin rounded-full border-2 border-slate-500 border-t-teal-700" aria-hidden="true" />
      {label}…
    </div>
  );
}

export function EmptyState({ title, children, action }: { title: string; children?: ReactNode; action?: ReactNode }) {
  return (
    <div className="rounded-lg border border-dashed border-slate-500 bg-surface px-6 py-10 text-center">
      <p className="text-sm font-semibold text-slate-900">{title}</p>
      {children && <div className="mx-auto mt-1 max-w-md text-sm text-slate-600">{children}</div>}
      {action && <div className="mt-4 flex justify-center">{action}</div>}
    </div>
  );
}

// Native <dialog>: the browser traps focus, closes on Escape and returns focus to the trigger.
export function Dialog({
  open,
  onClose,
  title,
  description,
  children,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  description?: ReactNode;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);

  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      onClose={onClose}
      className="m-auto w-[calc(100%-2rem)] max-w-lg rounded-lg border border-slate-200 bg-surface p-0 text-slate-900 shadow-xl backdrop:bg-slate-900/50"
    >
      <div className="p-5">
        <h2 id={titleId} className="text-base font-semibold text-slate-900">
          {title}
        </h2>
        {description && <div className="mt-1 text-sm text-slate-600">{description}</div>}
        <div className="mt-4">{children}</div>
      </div>
    </dialog>
  );
}

// Replaces window.confirm with an in-app dialog. Cancel comes first so it receives initial focus.
export function ConfirmDialog({
  open,
  title,
  message,
  confirmLabel,
  pending = false,
  error,
  onConfirm,
  onCancel,
}: {
  open: boolean;
  title: string;
  message: ReactNode;
  confirmLabel: string;
  pending?: boolean;
  error?: string | null;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  return (
    <Dialog open={open} onClose={onCancel} title={title} description={message}>
      {error && <Alert>{error}</Alert>}
      <div className={cx("flex flex-wrap justify-end gap-2", error && "mt-4")}>
        <Button variant="secondary" onClick={onCancel} disabled={pending}>
          Cancel
        </Button>
        <Button variant="danger" onClick={onConfirm} disabled={pending}>
          {pending ? "Working…" : confirmLabel}
        </Button>
      </div>
    </Dialog>
  );
}

// On wide screens this is a normal table. On phones each row becomes a card, and each cell shows its
// column name above its value, so every column stays visible without sideways scrolling.
export function DataTable({ head, children, caption }: { head: ReactNode[]; children: ReactNode; caption: string }) {
  return (
    <div className="sm:overflow-x-auto sm:rounded-lg sm:border sm:border-slate-200 sm:bg-surface">
      <table className="block w-full text-sm text-slate-800 sm:table sm:min-w-full sm:divide-y sm:divide-slate-200">
        <caption className="sr-only">{caption}</caption>
        <thead className="hidden bg-slate-50 sm:table-header-group">
          <tr>
            {head.map((h, i) => (
              <th key={i} scope="col" className="whitespace-nowrap px-3 py-2.5 text-left text-xs font-semibold uppercase tracking-wide text-slate-600">
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="block sm:table-row-group sm:divide-y sm:divide-slate-100">
          {Children.map(children, (row) => {
            if (!isValidElement<{ children?: ReactNode; className?: string }>(row) || row.type !== "tr") return row;
            // Give each cell the label of its column, taken from the header at the same position.
            const cells = Children.map(row.props.children, (cell, i) => {
              const label = typeof head[i] === "string" ? (head[i] as string) : undefined;
              return isValidElement<{ "data-label"?: string }>(cell) && label ? cloneElement(cell, { "data-label": label }) : cell;
            });
            return cloneElement(
              row,
              { className: cx("mb-3 block rounded-lg border border-slate-200 bg-surface p-3 sm:mb-0 sm:table-row sm:rounded-none sm:border-0 sm:p-0", row.props.className) },
              cells,
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

// Cells in a table row. On phones, data-label (set by DataTable) is shown above the value.
export function Td({
  children,
  className,
  numeric,
  "data-label": label,
}: {
  children: ReactNode;
  className?: string;
  numeric?: boolean;
  "data-label"?: string;
}) {
  return (
    <td
      data-label={label}
      className={cx(
        "block px-0 py-1.5 align-top sm:table-cell sm:px-3 sm:py-2.5",
        label && "before:mb-0.5 before:block before:text-xs before:font-semibold before:uppercase before:tracking-wide before:text-slate-500 before:content-[attr(data-label)] sm:before:hidden",
        "empty:hidden sm:empty:table-cell",
        numeric && "tabular-nums sm:text-right",
        className,
      )}
    >
      {children}
    </td>
  );
}

export function Pager({
  page,
  totalPages,
  total,
  onPage,
}: {
  page: number;
  totalPages: number;
  total: number;
  onPage: (p: number) => void;
}) {
  return (
    <nav aria-label="Pagination" className="mt-3 flex flex-wrap items-center justify-between gap-2 text-sm text-slate-600">
      <span aria-live="polite">
        {total} record{total === 1 ? "" : "s"} · page {page} of {totalPages}
      </span>
      <div className="flex gap-2">
        <Button variant="secondary" disabled={page <= 1} onClick={() => onPage(page - 1)}>
          Previous
        </Button>
        <Button variant="secondary" disabled={page >= totalPages} onClick={() => onPage(page + 1)}>
          Next
        </Button>
      </div>
    </nav>
  );
}

export function fmtInt(n: number): string {
  return new Intl.NumberFormat("en-GB").format(n);
}

export function fmtDateTime(iso: string): string {
  return new Date(iso).toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short" });
}

export function signed(n: number): string {
  return n > 0 ? `+${fmtInt(n)}` : fmtInt(n);
}

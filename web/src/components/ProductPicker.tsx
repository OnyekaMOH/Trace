import { useEffect, useId, useState, type KeyboardEvent } from "react";
import { useQuery } from "@tanstack/react-query";
import { api, qs } from "../lib/api";
import { orgKey } from "../lib/org-context";
import type { Product } from "../lib/types";
import { Button, cx, fieldClass, fmtInt, useDescribedBy } from "./ui";

interface Props {
  id: string;
  orgId: string;
  value: string;
  onChange: (productId: string) => void;
  invalid?: boolean;
  // "ACTIVE" for recording stock, "ALL" for filters over history.
  status?: "ACTIVE" | "ALL";
  allowClear?: boolean;
  placeholder?: string;
}

// Searchable product picker. Products are searched on the server, so the list is not limited to the
// first page of products. Implements the WAI-ARIA combobox pattern (arrow keys, Enter, Escape).
export function ProductPicker({ id, orgId, value, onChange, invalid, status = "ACTIVE", allowClear, placeholder = "Type a name, SKU or barcode" }: Props) {
  const listId = useId();
  const describedBy = useDescribedBy(undefined);
  const [text, setText] = useState<string | null>(null); // null = show the selected product's name
  const [debounced, setDebounced] = useState("");
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);

  const selected = useQuery({
    queryKey: orgKey(orgId, "product", value),
    queryFn: () => api<{ product: Product }>(`/orgs/${orgId}/products/${value}`),
    enabled: !!value,
  });
  const selectedLabel = selected.data ? `${selected.data.product.name} (${selected.data.product.sku})` : "";

  // Wait for a pause in typing before searching.
  useEffect(() => {
    if (text === null) return;
    const timer = window.setTimeout(() => setDebounced(text.trim()), 250);
    return () => window.clearTimeout(timer);
  }, [text]);

  const results = useQuery({
    queryKey: orgKey(orgId, "product-search", status, debounced),
    queryFn: () => api<{ products: Product[] }>(`/orgs/${orgId}/products${qs({ q: debounced, status, pageSize: 20 })}`),
    enabled: open,
  });
  // While the typed text is newer than the last search, the list on screen belongs to an older query.
  // Hide it so Enter can never pick a product the user did not see for the current text.
  const pending = text !== null && text.trim() !== debounced;
  const options = pending ? [] : results.data?.products ?? [];

  function choose(product: Product) {
    onChange(product.id);
    setText(null);
    setOpen(false);
  }

  function onKeyDown(e: KeyboardEvent<HTMLInputElement>) {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setOpen(true);
      setActive((i) => Math.min(i + 1, Math.max(options.length - 1, 0)));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActive((i) => Math.max(i - 1, 0));
    } else if (e.key === "Enter" && open && options[active]) {
      e.preventDefault();
      choose(options[active]);
    } else if (e.key === "Escape" && open) {
      e.preventDefault();
      setOpen(false);
      setText(null);
    }
  }

  const activeOption = open && options[active] ? `${listId}-${options[active].id}` : undefined;

  return (
    <div className="relative">
      <div className="flex gap-2">
        <input
          id={id}
          type="text"
          role="combobox"
          autoComplete="off"
          aria-expanded={open}
          aria-controls={listId}
          aria-autocomplete="list"
          aria-activedescendant={activeOption}
          aria-describedby={describedBy}
          aria-invalid={invalid || undefined}
          placeholder={placeholder}
          value={text ?? selectedLabel}
          onFocus={() => {
            setOpen(true);
            setActive(0);
          }}
          onChange={(e) => {
            setText(e.target.value);
            setOpen(true);
            setActive(0);
          }}
          onBlur={() => {
            setOpen(false);
            setText(null);
          }}
          onKeyDown={onKeyDown}
          className={cx(fieldClass, "mt-1 min-w-0 flex-1")}
        />
        {allowClear && value && (
          <Button variant="secondary" className="mt-1" onClick={() => onChange("")}>
            Clear
          </Button>
        )}
      </div>

      {open && (
        <ul id={listId} role="listbox" aria-label="Matching products" className="absolute z-20 mt-1 max-h-72 w-full overflow-y-auto rounded-md border border-slate-500 bg-surface py-1 shadow-lg">
          {(pending || results.isPending) && <li className="px-3 py-2 text-sm text-slate-600">Searching…</li>}
          {results.error && <li className="px-3 py-2 text-sm text-red-800">Could not search products. {results.error.message}</li>}
          {!pending && results.data && options.length === 0 && <li className="px-3 py-2 text-sm text-slate-600">No products match “{debounced}”.</li>}
          {options.map((p, i) => (
            <li
              key={p.id}
              id={`${listId}-${p.id}`}
              role="option"
              aria-selected={i === active}
              // mousedown keeps focus in the input; the click then chooses the product.
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => choose(p)}
              onMouseEnter={() => setActive(i)}
              className={cx("cursor-pointer px-3 py-2 text-sm", i === active ? "bg-teal-50 text-teal-900" : "text-slate-800")}
            >
              <span className="font-medium">{p.name}</span> <span className="text-xs text-slate-500">{p.sku}</span>
              <span className="ml-2 text-xs text-slate-500">
                {fmtInt(p.onHand)} {p.unitOfMeasure}
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

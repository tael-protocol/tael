import { cn } from "@/lib/utils";

/**
 * FIELD — the app's text input style.
 *
 * Promoted here from a local const in AddWebpagesModal once a second screen
 * needed it. One definition means a field added later cannot quietly drift:
 * the shadow-hairline resting state and shadow-btn focus state are what make
 * an input read as part of this app rather than a browser default.
 *
 * Height is not baked in — inputs are h-9, textareas size to content — so the
 * caller supplies it alongside.
 */
export const fieldClass =
  "w-full rounded-[8px] bg-page px-3 text-[13px] text-ink shadow-hairline outline-none placeholder:text-ink-3 focus:shadow-btn";

export function Field({
  label,
  hint,
  className,
  ...props
}: React.InputHTMLAttributes<HTMLInputElement> & { label: string; hint?: string }) {
  return (
    <label className="flex flex-col gap-1.5">
      <span className="text-[12.5px] font-medium text-ink-2">{label}</span>
      <input className={cn("h-9", fieldClass, className)} {...props} />
      {hint ? <span className="text-[12px] text-ink-3">{hint}</span> : null}
    </label>
  );
}

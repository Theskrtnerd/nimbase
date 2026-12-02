import { Search, X } from "lucide-react";
import { useRef } from "react";
import { Input } from "./input";
export function SearchField({
  placeholder,
  value,
  change,
}: {
  placeholder: string;
  value: string;
  change: (value: string) => void;
}) {
  const ref = useRef<HTMLInputElement>(null);
  return (
    <div className="relative min-w-48 flex-1">
      <Search
        aria-hidden
        className="text-ink-faint pointer-events-none absolute top-2 left-3 size-4"
      />
      <Input
        ref={ref}
        className="w-full pr-8 pl-9"
        aria-label={placeholder}
        placeholder={placeholder}
        value={value}
        onChange={(e) => change(e.target.value)}
      />
      {value && (
        <button
          aria-label="Clear search"
          className="text-ink-faint absolute top-0 right-0 grid size-8 place-items-center"
          onClick={() => {
            change("");
            ref.current?.focus();
          }}
        >
          <X className="size-4" />
        </button>
      )}
    </div>
  );
}

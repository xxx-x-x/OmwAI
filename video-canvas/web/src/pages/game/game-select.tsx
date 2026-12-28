import { Select } from "@base-ui/react/select";
import type { ReactNode } from "react";
import { ChevronDown, Check } from "lucide-react";
import { DURATION, EASE_OUT_CSS, ms } from "@/lib/motion";
import { cn } from "@/lib/utils";

type Option = { value: string; label: string; detail?: string; icon?: ReactNode };
export function GameSelect({
  label,
  value,
  options,
  onChange,
  disabled,
  placeholder,
  className = "",
}: {
  label: string;
  value: string;
  options: Option[];
  onChange: (value: string) => void;
  disabled?: boolean;
  placeholder?: string;
  className?: string;
}) {
  const selected = options.find((item) => item.value === value);
  const timing = { transitionDuration: ms(DURATION.base), transitionTimingFunction: EASE_OUT_CSS };
  return (
    <Select.Root
      items={options}
      value={selected?.value ?? null}
      disabled={disabled || !options.length}
      onValueChange={(next) => {
        if (typeof next === "string") onChange(next);
      }}
    >
      <Select.Trigger
        aria-label={label}
        className={cn(
          "group inline-flex h-9 min-w-0 max-w-full items-center gap-2 rounded-full border border-chrome-border bg-chrome px-3 text-sm hover:bg-chrome-hover focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-60",
          className,
        )}
      >
        {selected?.icon && (
          <span aria-hidden="true" className="grid size-5 shrink-0 place-items-center">
            {selected.icon}
          </span>
        )}
        <span className="min-w-0 flex-1 truncate text-left" title={selected?.label}>
          {selected?.label ?? placeholder ?? label}
        </span>
        <ChevronDown
          style={timing}
          className="size-4 shrink-0 text-muted-foreground transition-transform group-aria-expanded:rotate-180 motion-reduce:transition-none"
        />
      </Select.Trigger>
      <Select.Portal>
        <Select.Positioner
          alignItemWithTrigger={false}
          align="start"
          sideOffset={6}
          className="z-50"
        >
          <Select.Popup
            style={timing}
            className="max-h-[min(20rem,var(--available-height))] w-max max-w-[min(24rem,var(--available-width))] min-w-[min(var(--anchor-width),var(--available-width))] origin-(--transform-origin) overflow-y-auto overscroll-contain rounded-2xl [corner-shape:squircle] ring-1 ring-chrome-border bg-chrome backdrop-blur-xl backdrop-saturate-150 p-1.5 text-foreground shadow-lg transition-[transform,opacity,scale] data-starting-style:scale-95 data-starting-style:opacity-0 data-ending-style:scale-95 data-ending-style:opacity-0 motion-reduce:transition-none motion-reduce:scale-100!"
          >
            <Select.List>
              {options.map((item) => (
                <Select.Item
                  key={item.value}
                  value={item.value}
                  label={item.label}
                  className="flex min-h-10 cursor-pointer items-center gap-3 rounded-lg px-3 py-2 text-sm outline-none select-none data-selected:bg-accent data-selected:font-medium data-selected:text-accent-foreground data-highlighted:bg-foreground/10 data-highlighted:ring-1 data-highlighted:ring-inset data-highlighted:ring-foreground/10"
                >
                  {item.icon && (
                    <span aria-hidden="true" className="grid size-5 shrink-0 place-items-center">
                      {item.icon}
                    </span>
                  )}
                  <span className="min-w-0 flex-1">
                    <Select.ItemText className="block truncate" title={item.label}>
                      {item.label}
                    </Select.ItemText>
                    {item.detail && (
                      <span className="block truncate text-xs text-muted-foreground">
                        {item.detail}
                      </span>
                    )}
                  </span>
                  <span className="size-4 shrink-0">
                    <Select.ItemIndicator>
                      <Check className="size-4" />
                    </Select.ItemIndicator>
                  </span>
                </Select.Item>
              ))}
            </Select.List>
          </Select.Popup>
        </Select.Positioner>
      </Select.Portal>
    </Select.Root>
  );
}

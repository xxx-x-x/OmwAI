import { motion } from "motion/react";
import { ArrowUp, Coins, Loader2 } from "lucide-react";
import { TAP } from "@/lib/motion";
import { cn } from "@/lib/utils";

export function ComposerSubmit({
  credits,
  costTitle,
  insufficient,
  label,
  hint,
  disabled,
  sending,
  onClick,
}: {
  credits: number | null | undefined;
  costTitle: string;
  insufficient: boolean;
  label: string;
  hint?: string | null;
  disabled: boolean;
  sending: boolean;
  onClick?: () => void;
}) {
  return (
    <div className="ml-auto inline-flex shrink-0 items-center gap-0.5">
      <span
        title={costTitle}
        className={cn(
          "mr-1 inline-flex items-center gap-1 text-[13px] tabular-nums",
          insufficient ? "text-destructive font-medium" : "text-muted-foreground",
        )}
      >
        <Coins className="size-3.5" />
        {credits ?? "–"}
      </span>
      <motion.button
        type={onClick ? "button" : "submit"}
        onClick={onClick}
        whileTap={TAP}
        disabled={disabled}
        aria-label={label}
        title={hint || label}
        className="bg-foreground text-background focus-visible:ring-ring/50 disabled:bg-muted disabled:text-muted-foreground grid size-9 shrink-0 place-items-center rounded-full outline-none transition-colors duration-120 hover:opacity-90 focus-visible:ring-3 disabled:opacity-100"
      >
        {sending ? <Loader2 className="size-4.5 animate-spin" /> : <ArrowUp className="size-4.5" />}
      </motion.button>
    </div>
  );
}

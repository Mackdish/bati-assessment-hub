import type { ReactNode } from "react";
import { Info } from "lucide-react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { GLOSSARY, type GlossaryKey } from "@/features/bati/glossary";

/** A score term with a plain-language explanation on click or tap (works on touch screens). */
export function Term({ k, children }: { k: GlossaryKey; children?: ReactNode }) {
  const entry = GLOSSARY[k];
  return (
    <span className="inline-flex items-center gap-1">
      {children ?? entry.term}
      <Popover>
        <PopoverTrigger
          type="button"
          aria-label={`What is ${entry.term}?`}
          className="inline-flex rounded-full text-muted-foreground hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2"
        >
          <Info size={13} aria-hidden />
        </PopoverTrigger>
        <PopoverContent className="w-72 text-sm leading-relaxed" side="top">
          <p className="font-semibold">{entry.term}</p>
          <p className="mt-1 text-muted-foreground">{entry.short}</p>
          <a href="/guide#glossary" className="mt-2 inline-block text-xs underline">
            More in the user guide
          </a>
        </PopoverContent>
      </Popover>
    </span>
  );
}

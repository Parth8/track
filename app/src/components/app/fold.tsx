import { ChevronDownIcon } from "lucide-react";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { Panel } from "./bits";

/** A card that opens in place: what it's about, and the answer in one line while it's shut. */
export const FoldCard = ({ title, sub, children, open }: { title: React.ReactNode; sub?: React.ReactNode; children: React.ReactNode; open?: boolean }) => (
  <Collapsible defaultOpen={open} asChild>
    <Panel className="gap-0 p-0">
      <CollapsibleTrigger className="group/f flex w-full items-center gap-3 rounded-3xl p-5 text-left outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50">
        <span className="min-w-0 flex-1"><b className="block font-semibold tracking-tight">{title}</b>{sub ? <span className="block text-[0.8125rem] text-muted-foreground">{sub}</span> : null}</span>
        <ChevronDownIcon aria-hidden className="size-5 shrink-0 text-muted-foreground transition-transform duration-300 group-data-[state=open]/f:rotate-180" />
      </CollapsibleTrigger>
      <CollapsibleContent className="overflow-hidden data-[state=closed]:animate-collapsible-up data-[state=open]:animate-collapsible-down"><div className="px-5 pb-5">{children}</div></CollapsibleContent>
    </Panel>
  </Collapsible>
);

/** The evidence behind an answer, folded away until asked for. */
export function Sure({ lines }: { lines: (string | null | undefined | false)[] }) {
  const l = lines.filter(Boolean) as string[];
  if (!l.length) return null;
  return (
    <Collapsible className="text-[0.8125rem] text-muted-foreground">
      <CollapsibleTrigger className="group/s tap flex items-center gap-1 rounded-md font-semibold text-foreground outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50">How sure?<ChevronDownIcon aria-hidden className="size-4 transition-transform group-data-[state=open]/s:rotate-180" /></CollapsibleTrigger>
      <CollapsibleContent className="overflow-hidden data-[state=closed]:animate-collapsible-up data-[state=open]:animate-collapsible-down"><div className="space-y-1.5 pt-2">{l.map((t) => <p key={t}>{t}</p>)}</div></CollapsibleContent>
    </Collapsible>
  );
}

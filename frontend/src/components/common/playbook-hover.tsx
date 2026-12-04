import { useState, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { ArrowRight, ChevronRight, FileText, Flag, type LucideIcon } from "lucide-react";
import { APP_NAVIGATION } from "@/app/navigation";
import { ICON_GRADIENT } from "@/components/ui/app-icon";
import { cn } from "@/utils/cn";

/** A step's icon: the sidebar's icon for that page, else a file. */
const NAV_ICON = new Map(Object.values(APP_NAVIGATION).flatMap((groups) => groups.flatMap((g) => g.items.map((i) => [i.to.split("?")[0], i.icon] as const))));
const stepIcon = (to: string): LucideIcon => (NAV_ICON.get(to.split("?")[0]) as LucideIcon | undefined) ?? FileText;

/**
 * An app icon with its playbook: the usual flow as numbered steps, shown on hover / keyboard focus and kept open while
 * the pointer is over it. Used by the Desktop (/home) and the real-estate home (/re/home).
 */
export function PlaybookHover({ label, title, icon: Icon, hue, steps, openTo, children }: {
  label: string;
  title: string;
  icon: LucideIcon;
  /** colour key of ICON_GRADIENT (same as the icon's hue) */
  hue: string;
  steps: { label: string; to: string }[];
  openTo: string;
  children: ReactNode;
}) {
  // keep the 320px card on screen: align it to the tile's left / right edge near the sides of the content area
  const [align, setAlign] = useState<"center" | "start" | "end">("center");
  // open above the tile when there is not room for the card below it (icons near the bottom of the screen)
  const [above, setAbove] = useState(false);
  const place = (el: HTMLElement) => {
    const r = el.getBoundingClientRect();
    // align within the nearest box that clips (a scrolling page area, e.g. the real-estate layout), else <main>
    let clip: HTMLElement | null = el.parentElement;
    while (clip && clip !== document.body && !/(auto|scroll|hidden|clip)/.test(getComputedStyle(clip).overflowX)) clip = clip.parentElement;
    const box = (clip && clip !== document.body ? clip : el.closest("main") ?? document.body).getBoundingClientRect();
    const mid = r.left + r.width / 2;
    setAlign(mid - 160 < box.left + 8 ? "start" : mid + 160 > box.right - 8 ? "end" : "center");
    const cardH = 120 + steps.length * 46; // header + footer + one row per step
    const bottom = Math.min(window.innerHeight, box.bottom);
    const top = Math.max(0, box.top);
    const below = bottom - r.bottom, room = r.top - top;
    setAbove(below < cardH && room > below);
  };
  const gradient = ICON_GRADIENT[hue] ?? ICON_GRADIENT.slate;
  return (
    // the hovered tile is lifted above its neighbours, so the card is not covered by the icons in the next row
    <div className="group/tile relative hover:z-40 focus-within:z-40" onMouseEnter={(e) => place(e.currentTarget)} onFocus={(e) => place(e.currentTarget)}>
      {children}
      {steps.length > 0 && (
        <div className={cn("invisible absolute z-30 w-80", above ? "bottom-full pb-2 -translate-y-1" : "top-full pt-2 translate-y-1",
          align === "start" ? "left-0" : align === "end" ? "right-0" : "left-1/2 -translate-x-1/2",
          "opacity-0 transition-all delay-150 duration-200 group-hover/tile:visible group-hover/tile:translate-y-0 group-hover/tile:opacity-100 group-focus-within/tile:visible group-focus-within/tile:opacity-100")}>
          <span aria-hidden className={cn("absolute z-10 h-3 w-3 rotate-45 rounded-sm border-border bg-popover",
            above ? "bottom-[3px] border-b border-r" : "top-[3px] border-l border-t",
            align === "start" ? "left-12" : align === "end" ? "right-12" : "left-1/2 -translate-x-1/2")} />
          <div className="relative overflow-hidden rounded-2xl border border-border bg-popover/95 text-popover-foreground shadow-2xl backdrop-blur">
            {/* header in the app's colours */}
            <div className={cn("relative overflow-hidden bg-gradient-to-br px-4 py-3 text-white", gradient)}>
              <span aria-hidden className="pointer-events-none absolute -right-6 -top-10 h-28 w-28 rounded-full bg-white/15 blur-2xl" />
              <div className="relative flex items-center gap-3">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-white/20 shadow-inner ring-1 ring-inset ring-white/30 backdrop-blur">
                  <Icon className="h-5 w-5" />
                </span>
                <div className="min-w-0 flex-1">
                  <div className="truncate text-sm font-bold leading-tight">{label} playbook</div>
                  <div className="truncate text-[11px] text-white/80">{title}</div>
                </div>
                <span className="shrink-0 rounded-full bg-white/20 px-2 py-0.5 text-[10px] font-semibold ring-1 ring-inset ring-white/30">{steps.length} steps</span>
              </div>
            </div>
            {/* stepper */}
            <ol className="relative p-2">
              {steps.map((st, i) => {
                const last = i === steps.length - 1;
                const StepIcon = stepIcon(st.to);
                return (
                  <li key={st.to + i} className="relative">
                    {!last && <span aria-hidden className="absolute left-[23px] top-9 h-[calc(100%-22px)] w-px bg-gradient-to-b from-border to-border/30" />}
                    <Link to={st.to} className="group/step flex items-center gap-3 rounded-xl px-2 py-1.5 transition-colors hover:bg-muted/70">
                      <span className={cn("relative z-10 flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-gradient-to-br text-[11px] font-bold text-white shadow-md ring-2 ring-popover transition-transform group-hover/step:scale-110", gradient)}>
                        {last ? <Flag className="h-3.5 w-3.5" /> : i + 1}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[13px] font-semibold leading-tight group-hover/step:text-primary">{st.label}</span>
                        <span className="block truncate text-[10px] text-muted-foreground">{last ? "Final step" : `Step ${i + 1} · then ${steps[i + 1].label}`}</span>
                      </span>
                      <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-muted/60 text-muted-foreground transition-colors group-hover/step:bg-primary/10 group-hover/step:text-primary">
                        <StepIcon className="h-3.5 w-3.5" />
                      </span>
                      <ChevronRight className="h-3.5 w-3.5 shrink-0 text-muted-foreground transition-transform group-hover/step:translate-x-0.5 group-hover/step:text-primary" />
                    </Link>
                  </li>
                );
              })}
            </ol>
            <Link to={openTo} className="flex items-center justify-between border-t border-border bg-muted/30 px-4 py-2 text-xs font-semibold text-muted-foreground transition-colors hover:text-primary">
              Open {label} <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>
        </div>
      )}
    </div>
  );
}

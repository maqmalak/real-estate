/**
 * New khasra: pre-fills the due-diligence checklist (realestate.land_setup.checklist — the standard items with their
 * mandatory flags, all Pending) as soon as the form opens, so the land manager sees and works the list before saving.
 */
import { useEffect, useRef } from "react";
import type { ExtraContext } from "@/components/doc/doc-config";
import { get } from "@/re/lib/api";

export function ChecklistAutoload({ ctx }: { ctx: ExtraContext }) {
  const done = useRef(false);
  const empty = !((ctx.rows.checks ?? []) as unknown[]).length;
  useEffect(() => {
    if (!ctx.isNew || !empty || done.current) return;
    done.current = true;
    void get<{ item: string; mandatory: number; status: string }[]>("realestate.land_setup.checklist").then((rows) => {
      if (rows.length) ctx.patch({ checks: rows });
    });
  }, [ctx, empty]);
  return null;
}

/**
 * New land deal: fills the contract clauses and terms (from the latest deal — the company's own wording) and the transfer
 * cost rows from the current rate table (realestate.land_setup.new_deal_defaults). Only empty fields are filled; the
 * cost amounts then follow the deal's value and area as the owner lines are entered (see the deal's compute).
 */
import { useEffect, useRef } from "react";
import type { ExtraContext } from "@/components/doc/doc-config";
import { get } from "@/re/lib/api";

export function DealDefaultsAutoload({ ctx }: { ctx: ExtraContext }) {
  const done = useRef(false);
  useEffect(() => {
    if (!ctx.isNew || done.current) return;
    done.current = true;
    void get<{ values: Record<string, unknown>; costs: Record<string, unknown>[] }>("realestate.land_setup.new_deal_defaults").then((d) => {
      const patch: Record<string, unknown> = {};
      Object.entries(d.values).forEach(([k, v]) => {
        const cur = ctx.values[k];
        if (cur === undefined || cur === null || cur === "" || (k === "installment_months" && Number(cur) <= 1)) patch[k] = v;
      });
      if (!((ctx.rows.costs ?? []) as unknown[]).length && d.costs.length) patch.costs = d.costs;
      if (Object.keys(patch).length) ctx.patch(patch);
    });
  }, [ctx]);
  return null;
}

"use client";

import { useState } from "react";
import { formatPHP } from "@/lib/money";

export interface UnitPlan {
  id: string;
  code: string;
  name: string;
  summary: string | null;
  unitName: string;
  unitPlural: string;
  minMonthlyUnits: number | null;
  /** Centavos for each unit: a month on monthly billing, a year on yearly billing. */
  monthly: number | null;
  annual: number | null;
}

/** Plans sold per unit (MailTide: per mailbox). The monthly or yearly switch sits above the plans, and the prices follow it. */
export function UnitPlanPicker({ plans, chosen }: { plans: UnitPlan[]; chosen?: string }) {
  const first = plans.find((p) => p.code === chosen) ?? plans[0]!;
  const [planId, setPlanId] = useState(first.id);
  const [cycle, setCycle] = useState<"ANNUAL" | "MONTHLY">(first.annual ? "ANNUAL" : "MONTHLY");
  const [qty, setQty] = useState(String(first.minMonthlyUnits ?? 1));
  const plan = plans.find((p) => p.id === planId) ?? first;
  const n = Number(qty);
  const valid = Number.isInteger(n) && n >= 1;
  const min = cycle === "MONTHLY" ? (plan.minMonthlyUnits ?? 1) : 1;
  const saving = plan.monthly && plan.annual ? Math.round((1 - plan.annual / 12 / plan.monthly) * 100) : 0;
  const perMonth = (p: UnitPlan) => (cycle === "ANNUAL" ? (p.annual ?? 0) / 12 : (p.monthly ?? 0));
  const total = valid ? n * (cycle === "ANNUAL" ? (plan.annual ?? 0) : (plan.monthly ?? 0)) : 0;
  const word = (k: number) => (k === 1 ? plan.unitName : plan.unitPlural);
  const tab = "flex-1 cursor-pointer rounded-s px-4 py-2 text-center text-sm font-semibold has-[:checked]:bg-ink has-[:checked]:text-white";
  return (
    <>
      <fieldset>
        <legend className="label">Billing</legend>
        <div className="flex max-w-md gap-1 rounded-s p-1 ring-1 ring-ink/15">
          <label className={tab}>
            <input className="sr-only" type="radio" name="cycle" value="ANNUAL" checked={cycle === "ANNUAL"} onChange={() => setCycle("ANNUAL")} disabled={!plan.annual} />
            Yearly{saving > 0 ? `, save ${saving}%` : ""}
          </label>
          <label className={tab}>
            <input className="sr-only" type="radio" name="cycle" value="MONTHLY" checked={cycle === "MONTHLY"} onChange={() => setCycle("MONTHLY")} disabled={!plan.monthly} />
            Monthly
          </label>
        </div>
      </fieldset>
      <fieldset>
        <legend className="label">Plan</legend>
        <div className="grid gap-3">
          {plans.map((p) => (
            <label key={p.id} className="flex gap-3 rounded-s p-3 ring-1 ring-ink/15 has-[:checked]:ring-2 has-[:checked]:ring-ink">
              <input type="radio" name="planId" value={p.id} checked={planId === p.id} onChange={() => setPlanId(p.id)} required />
              <span>
                <strong>{p.name}</strong> {formatPHP(perMonth(p))} a month for each {p.unitName}
                <span className="muted block text-xs">
                  {cycle === "ANNUAL"
                    ? `Billed once a year: ${formatPHP(p.annual ?? 0)} for each ${p.unitName}. No minimum.`
                    : `Billed every month.${p.minMonthlyUnits ? ` Starts at ${p.minMonthlyUnits} ${p.unitPlural} (${formatPHP((p.monthly ?? 0) * p.minMonthlyUnits)} a month).` : ""}`}
                </span>
                <span className="muted block text-xs">{p.summary}</span>
              </span>
            </label>
          ))}
        </div>
      </fieldset>
      <div>
        <label className="block max-w-xs">
          <span className="label">How many {plan.unitPlural}?</span>
          <input className="input" type="number" name="quantity" min={min} max={500} step={1} value={qty} onChange={(e) => setQty(e.target.value)} required />
        </label>
        <p className="mt-2 text-sm" aria-live="polite">
          {valid && n >= min ? (
            <>
              <strong>{formatPHP(total)}</strong> {cycle === "ANNUAL" ? "for the year" : "a month"} ({n} {word(n)} x {formatPHP(cycle === "ANNUAL" ? (plan.annual ?? 0) : (plan.monthly ?? 0))})
            </>
          ) : (
            <span className="muted">{cycle === "MONTHLY" && plan.minMonthlyUnits ? `Monthly billing starts at ${plan.minMonthlyUnits} ${plan.unitPlural}. Choose yearly billing for fewer.` : `Enter how many ${plan.unitPlural} you need.`}</span>
          )}
        </p>
      </div>
    </>
  );
}

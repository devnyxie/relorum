"use client";

import { Check } from "lucide-react";
import { CATEGORIES } from "@/lib/domain";
import { cn } from "@/lib/utils";
import { Input } from "@/components/ui/input";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { Field } from "../item-form-field";
import {
  CATEGORY_ACTIVITY,
  MIN_KEYWORD_LENGTH,
  SKETCH_PAYMENTS,
  money,
  paymentsMatching,
  type SketchBinding,
  type SketchPayment,
} from "./sketch-domain";
import { KindGlyph, kindTint } from "./sketch-fields";

const OPTIONS: { value: SketchBinding["kind"]; label: string }[] = [
  { value: "payment", label: "Payment" },
  { value: "category", label: "Category" },
  { value: "keyword", label: "Keyword" },
];

const HINT: Record<SketchBinding["kind"], string> = {
  payment: "Follows one recurring payment and every charge in it.",
  category: "Counts everything you spend in a category.",
  keyword: "Counts every transaction whose description contains a word.",
};

function emptyBinding(kind: SketchBinding["kind"]): SketchBinding {
  if (kind === "payment") return { kind, paymentId: null };
  return kind === "category" ? { kind, category: "" } : { kind, keyword: "" };
}

function PaymentList({ selected, onPick }: { selected: string | null; onPick: (payment: SketchPayment) => void }) {
  return (
    <div role="radiogroup" aria-label="Detected payments" className="flex flex-col gap-1.5">
      {SKETCH_PAYMENTS.map((payment) => {
        const checked = payment.id === selected;
        return (
          <button
            key={payment.id}
            type="button"
            role="radio"
            aria-checked={checked}
            onClick={() => onPick(payment)}
            className={cn(
              "flex items-center gap-3 rounded-lg px-3 py-2 text-left outline-none transition-colors hover:bg-card focus-visible:ring-3 focus-visible:ring-ring/50 active:scale-[0.99]",
              checked && "bg-card",
            )}
            style={checked ? { boxShadow: `inset 0 0 0 1px ${kindTint(payment.kind, 40)}` } : undefined}
          >
            <KindGlyph kind={payment.kind} className="size-8" />
            <span className="flex min-w-0 flex-1 flex-col">
              <span className="truncate text-callout text-foreground">{payment.merchant}</span>
              <span className="truncate text-caption text-muted-foreground">
                {payment.charges} payments, {money(payment.amount)}
              </span>
            </span>
            {checked && <Check className="size-4 text-accent" aria-hidden />}
          </button>
        );
      })}
    </div>
  );
}

function KeywordMatches({ keyword }: { keyword: string }) {
  const matches = paymentsMatching(keyword);
  if (keyword.trim().length < MIN_KEYWORD_LENGTH) return <p className="text-footnote text-faint">Type at least {MIN_KEYWORD_LENGTH} letters.</p>;
  if (!matches.length) return <p className="text-footnote text-muted-foreground">Nothing matches yet. New transactions that do will count.</p>;
  return (
    <p className="text-footnote text-muted-foreground">
      Matches {matches.length} {matches.length === 1 ? "payment" : "payments"}: {matches.map((m) => m.merchant).join(", ")}.
    </p>
  );
}

export function BankBindingPicker({
  binding,
  onChange,
  onPayment,
}: {
  binding: SketchBinding;
  onChange: (binding: SketchBinding) => void;
  onPayment: (payment: SketchPayment) => void;
}) {
  return (
    <div className="flex flex-col gap-3">
      <SegmentedControl ariaLabel="What to follow" value={binding.kind} options={OPTIONS} onChange={(kind) => onChange(emptyBinding(kind))} />
      <p className="text-footnote text-muted-foreground">{HINT[binding.kind]}</p>

      {binding.kind === "payment" && (
        <PaymentList
          selected={binding.paymentId}
          onPick={(payment) => {
            onChange({ kind: "payment", paymentId: payment.id });
            onPayment(payment);
          }}
        />
      )}

      {binding.kind === "category" && (
        <div className="flex flex-col gap-2">
          <Field label="Category" htmlFor="binding-category">
            <NativeSelect className="w-full" id="binding-category" value={binding.category} onChange={(e) => onChange({ kind: "category", category: e.target.value })}>
              <NativeSelectOption value="">Choose a category</NativeSelectOption>
              {CATEGORIES.map((category) => (
                <NativeSelectOption key={category.id} value={category.id}>
                  {category.name}
                </NativeSelectOption>
              ))}
            </NativeSelect>
          </Field>
          {binding.category && <p className="text-footnote text-muted-foreground">{CATEGORY_ACTIVITY[binding.category]} transactions in the last 30 days.</p>}
        </div>
      )}

      {binding.kind === "keyword" && (
        <div className="flex flex-col gap-2">
          <Field label="Word or phrase" htmlFor="binding-keyword">
            <Input id="binding-keyword" value={binding.keyword} onChange={(e) => onChange({ kind: "keyword", keyword: e.target.value })} />
          </Field>
          <KeywordMatches keyword={binding.keyword} />
        </div>
      )}
    </div>
  );
}

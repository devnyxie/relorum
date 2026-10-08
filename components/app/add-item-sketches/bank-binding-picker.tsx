"use client";

import { SegmentedControl } from "@/components/ui/segmented-control";
import {
  BINDING_HINT,
  BINDING_OPTIONS,
  CategoryBindingField,
  KeywordBindingField,
  PaymentOption,
  emptyBinding,
} from "./bank-binding-fields";
import { SKETCH_PAYMENTS, type SketchBinding, type SketchPayment } from "./sketch-domain";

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
      <SegmentedControl ariaLabel="What to follow" value={binding.kind} options={BINDING_OPTIONS} onChange={(kind) => onChange(emptyBinding(kind))} />
      <p className="text-footnote text-muted-foreground">{BINDING_HINT[binding.kind]}</p>

      {binding.kind === "payment" && (
        <div role="radiogroup" aria-label="Detected payments" className="flex flex-col gap-1.5">
          {SKETCH_PAYMENTS.map((payment) => (
            <PaymentOption
              key={payment.id}
              payment={payment}
              checked={payment.id === binding.paymentId}
              onPick={() => {
                onChange({ kind: "payment", paymentId: payment.id });
                onPayment(payment);
              }}
            />
          ))}
        </div>
      )}
      {binding.kind === "category" && <CategoryBindingField category={binding.category} onChange={onChange} />}
      {binding.kind === "keyword" && <KeywordBindingField keyword={binding.keyword} onChange={onChange} />}
    </div>
  );
}

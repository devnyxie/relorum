import { InputGroupAddon, InputGroupText } from "@/components/ui/input-group";
import { currencyAffix } from "@/lib/domain";

// The currency symbol beside an amount input, on the side the locale uses.
export function MoneyAddon({ currency, className }: { currency: string; className?: string }) {
  const { symbol, position } = currencyAffix(currency);
  return (
    <InputGroupAddon align={position === "start" ? "inline-start" : "inline-end"}>
      <InputGroupText className={className}>{symbol}</InputGroupText>
    </InputGroupAddon>
  );
}

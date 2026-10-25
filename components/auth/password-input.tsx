"use client";

import { useState } from "react";
import { ArrowBigUpDash, Eye, EyeOff } from "lucide-react";
import { InputGroup, InputGroupAddon, InputGroupButton, InputGroupInput } from "@/components/ui/input-group";

// A password box that can be revealed and says when Caps Lock is on.
// Reveal is controllable so a password and its repeat flip together.
export function PasswordInput({
  revealed: revealedProp,
  onRevealedChange,
  showToggle = true,
  className,
  ...props
}: Omit<React.ComponentProps<"input">, "type"> & {
  revealed?: boolean;
  onRevealedChange?: (revealed: boolean) => void;
  showToggle?: boolean;
}) {
  const [revealedState, setRevealedState] = useState(false);
  const [capsLock, setCapsLock] = useState(false);
  const revealed = revealedProp ?? revealedState;
  const checkCaps = (e: React.KeyboardEvent) => setCapsLock(e.getModifierState?.("CapsLock") ?? false);

  return (
    <InputGroup className={className}>
      <InputGroupInput
        {...props}
        type={revealed ? "text" : "password"}
        autoCapitalize="none"
        autoCorrect="off"
        spellCheck={false}
        onKeyDown={(e) => {
          checkCaps(e);
          props.onKeyDown?.(e);
        }}
        onKeyUp={checkCaps}
        onBlur={(e) => {
          setCapsLock(false);
          props.onBlur?.(e);
        }}
      />
      {(capsLock || showToggle) && (
        <InputGroupAddon align="inline-end">
          {capsLock && (
            <span role="status" className="flex items-center text-muted-foreground" title="Caps Lock is on">
              <ArrowBigUpDash className="size-4" />
              <span className="sr-only">Caps Lock is on</span>
            </span>
          )}
          {showToggle && (
            <InputGroupButton
              size="icon-xs"
              aria-label={revealed ? "Hide password" : "Show password"}
              aria-pressed={revealed}
              onClick={() => {
                setRevealedState(!revealed);
                onRevealedChange?.(!revealed);
              }}
            >
              {revealed ? <EyeOff /> : <Eye />}
            </InputGroupButton>
          )}
        </InputGroupAddon>
      )}
    </InputGroup>
  );
}

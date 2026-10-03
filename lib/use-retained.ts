import { useRef } from "react";

// The last non-null value, so a sheet's content survives the frame its
// source goes null - the exit transition needs something to animate out.
export function useRetained<T>(value: T | null | undefined): T | null {
  const ref = useRef<T | null>(null);
  if (value != null) ref.current = value;
  return ref.current;
}

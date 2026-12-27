export function CategoryDot({ color, className = "size-2" }: { color: string; className?: string }) {
  return <span className={`${className} shrink-0 rounded-full`} style={{ backgroundColor: color }} />;
}

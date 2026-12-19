import { cn } from "@/lib/cn";

/** The line's own bullet. Deliberately not any real transit system's mark. */
export function LineBullet({ className }: { className?: string }) {
  return (
    <span aria-hidden className={cn("line-bullet", className)}>
      E
    </span>
  );
}

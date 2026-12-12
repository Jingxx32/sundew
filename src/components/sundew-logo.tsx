import Image from "next/image";

import { cn } from "@/lib/utils";

type SundewLogoProps = {
  /** Size the logo with a text-size class; the symbol and wordmark scale with it. */
  className?: string;
  priority?: boolean;
  /** Set false for the duck symbol alone. */
  wordmark?: boolean;
};

/** Flat line-art Sundew beret duck + custom vintage serif SUNDEW wordmark. */
export function SundewLogo({ className, priority = false, wordmark = true }: SundewLogoProps) {
  const symbol = (
    <Image
      src="/assets/sundew-logo-assets/sundew-duck-512.png"
      alt={wordmark ? "" : "Sundew"}
      width={128}
      height={128}
      priority={priority}
      className={cn("size-[1.95em] shrink-0 object-contain", !wordmark && cn("text-2xl", className))}
    />
  );
  if (!wordmark) return symbol;
  return (
    <span className={cn("inline-flex items-center gap-[0.22em] text-2xl", className)}>
      {symbol}
      <Image
        src="/assets/sundew-logo-assets/sundew-wordmark.png"
        alt="Sundew"
        width={640}
        height={150}
        priority={priority}
        className="h-[0.94em] w-auto shrink-0 object-contain"
      />
    </span>
  );
}

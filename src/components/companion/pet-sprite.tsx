import type { PetMood } from "./state";

export type PetSpriteMood = PetMood | "think";

/**
 * The Sundew companion: the flat line-art French beret duck holding an espresso cup
 * (`sundew-duck-512.png`), paired with subtle hand-drawn ink mood accents.
 * Animations come from `data-mood` and `.pet-*` rules in globals.css.
 */
export function PetSprite({
  mood,
  facing = "left",
  shadow = true,
  animated = true,
}: {
  mood: PetSpriteMood;
  /** The artwork naturally faces left; `right` mirrors it toward chat bubbles or right-side words. */
  facing?: "left" | "right";
  /** Subtle flat ground shadow beneath the floating pet; omit for inline avatars. */
  shadow?: boolean;
  /** Disable ambient animations on static chat history avatars. */
  animated?: boolean;
}) {
  return (
    <div data-mood={mood} data-static={animated ? undefined : "true"} className="relative size-full select-none">
      <div className="pet-walker relative size-full">
        {shadow && (
          <span
            aria-hidden="true"
            className="pet-shadow pointer-events-none absolute inset-x-[18%] bottom-[2%] h-[9%] rounded-full bg-foreground/12"
          />
        )}

        <div className="relative size-full" style={{ transform: facing === "right" ? "scaleX(-1)" : undefined }}>
          <div className="pet-body relative size-full">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src="/assets/sundew-logo-assets/sundew-duck-512.png"
              alt=""
              aria-hidden="true"
              draggable={false}
              className="size-full object-contain"
            />

            {/* Rising coffee steam curls above the espresso cup while the tutor is thinking */}
            {mood === "think" && animated && (
              <svg
                viewBox="0 0 24 24"
                aria-hidden="true"
                className="pet-steam pointer-events-none absolute left-[4%] top-[14%] h-[28%] w-[28%] overflow-visible text-primary"
              >
                <path
                  d="M8 19 C6 15, 11 12, 8.5 7"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.2"
                  strokeLinecap="round"
                />
                <path
                  d="M15 20 C13 16.5, 18 13.5, 15.5 9"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  opacity="0.75"
                />
              </svg>
            )}

            {/* Tiny flat vermilion ink burst above the beret when a word is saved/marked */}
            {mood === "hop" && animated && (
              <svg
                viewBox="0 0 24 24"
                aria-hidden="true"
                className="pet-sparkle pointer-events-none absolute left-[34%] -top-[6%] h-[24%] w-[24%] overflow-visible text-brand-flower"
              >
                <path
                  d="M12 3 V8 M5 7 L8.5 10 M19 7 L15.5 10"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.4"
                  strokeLinecap="round"
                />
              </svg>
            )}
          </div>
        </div>
      </div>

      {mood === "sleep" && (
        <span className="pet-zz pointer-events-none absolute -top-2 right-0 text-[11px] font-semibold tracking-wider text-subtle-foreground">
          z z
        </span>
      )}
    </div>
  );
}

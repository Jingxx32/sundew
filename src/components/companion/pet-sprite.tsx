import type { PetMood } from "./state";

/**
 * The Sundew pet: the logo's blue leaf as a body with two eyes, the dew drop as its arm
 * and the red flower on top (mockup B, 2026-11-30). Animations come from `data-mood`
 * and the `.pet-*` rules in globals.css.
 */
export function PetSprite({ mood, facing }: { mood: PetMood; facing: "left" | "right" }) {
  return (
    <div data-mood={mood} className="relative size-full">
      <div className="pet-walker size-full">
        <svg viewBox="0 0 100 100" aria-hidden="true" className="size-full overflow-visible" style={{ transform: facing === "left" ? "scaleX(-1)" : undefined }}>
          <g className="pet-flower fill-brand-flower">
            <circle cx="72" cy="12" r="6" />
            <circle cx="82" cy="18" r="6" />
            <circle cx="81" cy="29" r="6" />
            <circle cx="71" cy="34" r="6" />
            <circle cx="62" cy="27" r="6" />
            <circle cx="63" cy="16" r="6" />
            <circle cx="72" cy="23" r="7" />
          </g>
          <path className="pet-arm fill-primary" d="M62 54 C 64 44, 76 37, 90 37 C 87 46, 77 54, 62 54 Z" />
          <g className="pet-body">
            <path className="fill-primary" d="M28 30 C 44 20, 60 28, 54 46 C 51 56, 60 66, 74 63 C 88 60, 94 76, 82 86 C 66 99, 28 99, 15 82 C 4 67, 10 40, 28 30 Z" />
            <ellipse className="pet-eye fill-surface" cx="34" cy="70" rx="5" ry="6.5" />
            <ellipse className="pet-eye fill-surface" cx="50" cy="73" rx="5" ry="6.5" />
            {mood !== "sleep" && (
              <>
                <circle className="fill-foreground" cx="35.5" cy="71" r="2.6" />
                <circle className="fill-foreground" cx="51.5" cy="74" r="2.6" />
              </>
            )}
          </g>
        </svg>
      </div>
      {mood === "sleep" && <span className="pet-zz pointer-events-none absolute -top-2 right-0 text-xs font-semibold text-subtle-foreground">z z</span>}
    </div>
  );
}

import { useId } from "react";
import type { PetMood } from "./state";

export type PetSpriteMood = PetMood | "think";

/**
 * The Sundew companion: sculpted soft-clay 3D-shaded SVG derived from the Sundew logo
 * (French-blue curved leaf body, floating dewdrop arm, coral-red 6-petal flower) with
 * expressive mood faces. Animations come from `data-mood` and `.pet-*` rules in globals.css.
 */
export function PetSprite({
  mood,
  facing = "left",
  shadow = true,
  animated = true,
}: {
  mood: PetSpriteMood;
  facing?: "left" | "right";
  /** Ground shadow beneath the floating pet; omit for compact inline avatars. */
  shadow?: boolean;
  /** Disable idle/ambient animations on static chat history avatars. */
  animated?: boolean;
}) {
  const uid = useId().replace(/:/g, "");
  const bodyGrad = `${uid}-body`;
  const sheenGrad = `${uid}-sheen`;
  const bounceGrad = `${uid}-bounce`;
  const armGrad = `${uid}-arm`;
  const flowerGrad = `${uid}-flower`;
  const flowerCenterGrad = `${uid}-flower-center`;
  const shadowGrad = `${uid}-shadow`;
  const eyeShine = `${uid}-eye`;

  const pupilDx = mood === "reach" ? 1.5 : mood === "think" ? 1.2 : 0.6;
  const pupilDy = mood === "think" ? -1.4 : mood === "reach" ? -0.4 : 0.2;

  return (
    <div data-mood={mood} data-static={animated ? undefined : "true"} className="relative size-full">
      <div className="pet-walker size-full">
        <svg
          viewBox="0 0 100 104"
          aria-hidden="true"
          className="size-full overflow-visible"
          style={{ transform: facing === "left" ? "scaleX(-1)" : undefined }}
        >
          <defs>
            {/* Soft-clay French blue volume matching sundew-symbol-3d-512.png */}
            <radialGradient id={bodyGrad} cx="32%" cy="28%" r="72%" fx="26%" fy="22%">
              <stop offset="0%" stopColor="#6190ff" />
              <stop offset="34%" stopColor="#2e5ff0" />
              <stop offset="72%" stopColor="#1f4ed8" />
              <stop offset="100%" stopColor="#122f91" />
            </radialGradient>

            {/* Subtle top-left velvet highlight */}
            <linearGradient id={sheenGrad} x1="15%" y1="10%" x2="75%" y2="85%">
              <stop offset="0%" stopColor="#ffffff" stopOpacity="0.42" />
              <stop offset="55%" stopColor="#a9c5ff" stopOpacity="0.12" />
              <stop offset="100%" stopColor="#ffffff" stopOpacity="0" />
            </linearGradient>

            {/* Cool sky bounce light along the lower belly */}
            <linearGradient id={bounceGrad} x1="0%" y1="100%" x2="0%" y2="0%">
              <stop offset="0%" stopColor="#9ec2ff" stopOpacity="0.32" />
              <stop offset="100%" stopColor="#9ec2ff" stopOpacity="0" />
            </linearGradient>

            {/* Matching clay gradient for the dewdrop arm */}
            <radialGradient id={armGrad} cx="35%" cy="28%" r="74%">
              <stop offset="0%" stopColor="#6594ff" />
              <stop offset="45%" stopColor="#2758e6" />
              <stop offset="100%" stopColor="#143299" />
            </radialGradient>

            {/* Warm coral-red 3D clay gradient for the 6-petal flower */}
            <radialGradient id={flowerGrad} cx="34%" cy="26%" r="72%" fx="28%" fy="20%">
              <stop offset="0%" stopColor="#ff7b7e" />
              <stop offset="44%" stopColor="#e5383b" />
              <stop offset="84%" stopColor="#c22029" />
              <stop offset="100%" stopColor="#96141d" />
            </radialGradient>

            {/* Soft warm highlight at the flower's center */}
            <radialGradient id={flowerCenterGrad} cx="38%" cy="32%" r="65%">
              <stop offset="0%" stopColor="#ff9496" stopOpacity="0.7" />
              <stop offset="100%" stopColor="#e5383b" stopOpacity="0" />
            </radialGradient>

            {/* Grounding contact shadow */}
            <radialGradient id={shadowGrad} cx="50%" cy="50%" r="50%">
              <stop offset="0%" stopColor="#0f2747" stopOpacity="0.22" />
              <stop offset="65%" stopColor="#1f4ed8" stopOpacity="0.08" />
              <stop offset="100%" stopColor="#0f2747" stopOpacity="0" />
            </radialGradient>

            {/* Glossy deep-navy eye gradient */}
            <radialGradient id={eyeShine} cx="35%" cy="30%" r="70%">
              <stop offset="0%" stopColor="#243f6b" />
              <stop offset="55%" stopColor="#0f2747" />
              <stop offset="100%" stopColor="#08162b" />
            </radialGradient>
          </defs>

          {shadow && <ellipse className="pet-shadow" cx="48" cy="99" rx="31" ry="4.8" fill={`url(#${shadowGrad})`} />}

          {/* Floating coral-red 6-petal flower */}
          <g className="pet-flower">
            <g transform="translate(72 21) rotate(-8)">
              {[0, 60, 120, 180, 240, 300].map((angle) => (
                <rect
                  key={angle}
                  x="-4.6"
                  y="-14.6"
                  width="9.2"
                  height="16.4"
                  rx="4.6"
                  fill={`url(#${flowerGrad})`}
                  transform={`rotate(${angle})`}
                />
              ))}
              <circle cx="0" cy="0" r="6.4" fill={`url(#${flowerGrad})`} />
              <circle cx="-1.4" cy="-1.6" r="4.8" fill={`url(#${flowerCenterGrad})`} />
              {/* Subtle top-left clay gleam */}
              <ellipse cx="-1.5" cy="-9.5" rx="2.1" ry="3.2" fill="#ffffff" opacity="0.26" />
              <ellipse cx="-8.2" cy="-4.6" rx="2.2" ry="1.6" fill="#ffffff" opacity="0.2" transform="rotate(-30 -8.2 -4.6)" />
            </g>
          </g>

          {/* Floating dewdrop arm */}
          <g className="pet-arm">
            <path
              fill={`url(#${armGrad})`}
              d="M64 47.5 C66.5 39, 77.5 32.5, 89 34.5 C93.5 35.5, 94.5 40.5, 90.2 45.2 C84 51.5, 72 54.5, 65 51.4 C63.2 50.5, 63.1 49, 64 47.5 Z"
            />
            <path
              d="M72 41.2 C76.5 37.6, 82.8 36, 87.5 37.2"
              fill="none"
              stroke="#ffffff"
              strokeWidth="2.1"
              strokeLinecap="round"
              opacity="0.34"
            />
          </g>

          {/* Plump curved leaf body + expressive face */}
          <g className="pet-body">
            <path
              fill={`url(#${bodyGrad})`}
              d="M46 21 C58 21, 61 33, 54 44 C49 51, 51 56, 59 56 C67 56, 76 51, 86 57 C95 62, 94 79, 80 88 C64 98, 29 97, 15 83 C3 70, 5 46, 18 33 C27 24, 37 21, 46 21 Z"
            />

            {/* Soft sculptural light accents */}
            <path
              fill={`url(#${sheenGrad})`}
              d="M44 25.5 C34 26, 25 32, 18.5 42 C13.5 50, 12.5 59, 15.5 67 C16 54, 21.5 42.5, 31 35 C36.5 30.8, 42 28.5, 47.5 27.8 C47.2 26.2, 45.8 25.4, 44 25.5 Z"
            />
            <ellipse cx="79" cy="63.5" rx="6.5" ry="3.2" fill="#ffffff" opacity="0.2" transform="rotate(16 79 63.5)" />
            <path
              fill={`url(#${bounceGrad})`}
              d="M25 86 C38 93.5, 61 94, 75 86 C62 91, 39 91, 25 86 Z"
            />

            {/* Warm rosy cheeks linking the flower's coral warmth into the face */}
            <ellipse
              cx="26"
              cy="75.5"
              rx="4.6"
              ry="2.6"
              fill="#ff8fa3"
              opacity={mood === "hop" ? 0.52 : mood === "sleep" ? 0.28 : 0.36}
            />
            <ellipse
              cx="60"
              cy="77.5"
              rx="4.6"
              ry="2.6"
              fill="#ff8fa3"
              opacity={mood === "hop" ? 0.52 : mood === "sleep" ? 0.28 : 0.36}
            />

            {/* Mood-specific eyes & mouth */}
            {mood === "sleep" ? (
              <g className="pet-face-sleep">
                <path
                  d="M29.8 70.2 Q34.5 74.2 39.2 70.6"
                  fill="none"
                  stroke="#eef4ff"
                  strokeWidth="2.6"
                  strokeLinecap="round"
                />
                <path
                  d="M47.8 72.2 Q52.5 76.2 57.2 72.6"
                  fill="none"
                  stroke="#eef4ff"
                  strokeWidth="2.6"
                  strokeLinecap="round"
                />
                <path
                  d="M41.2 77.6 Q43.4 79.1 45.6 77.8"
                  fill="none"
                  stroke="#dbe8ff"
                  strokeWidth="1.9"
                  strokeLinecap="round"
                  opacity="0.85"
                />
              </g>
            ) : mood === "hop" ? (
              <g className="pet-face-hop">
                <path
                  d="M29.8 71.8 Q34.5 66.2 39.2 72.2"
                  fill="none"
                  stroke="#ffffff"
                  strokeWidth="2.9"
                  strokeLinecap="round"
                />
                <path
                  d="M47.8 73.8 Q52.5 68.2 57.2 74.2"
                  fill="none"
                  stroke="#ffffff"
                  strokeWidth="2.9"
                  strokeLinecap="round"
                />
                <path
                  d="M40.2 76.4 Q43.4 81.4 46.8 76.8 Z"
                  fill="#ffffff"
                  opacity="0.95"
                />
              </g>
            ) : (
              <g className="pet-face-awake">
                {/* Left eye */}
                <g className="pet-eye">
                  <ellipse cx="34.5" cy="70.2" rx="4.9" ry="5.6" fill="#ffffff" />
                  <circle cx={34.5 + pupilDx} cy={70.2 + pupilDy} r="3.45" fill={`url(#${eyeShine})`} />
                  <circle cx={33.3 + pupilDx * 0.5} cy={68.5 + pupilDy * 0.5} r="1.45" fill="#ffffff" />
                  <circle cx={36.2 + pupilDx * 0.5} cy={71.9 + pupilDy * 0.5} r="0.65" fill="#ffffff" opacity="0.85" />
                </g>

                {/* Right eye */}
                <g className="pet-eye">
                  <ellipse cx="52.2" cy="72.2" rx="4.9" ry="5.6" fill="#ffffff" />
                  <circle cx={52.2 + pupilDx} cy={72.2 + pupilDy} r="3.45" fill={`url(#${eyeShine})`} />
                  <circle cx={51.0 + pupilDx * 0.5} cy={70.5 + pupilDy * 0.5} r="1.45" fill="#ffffff" />
                  <circle cx={53.9 + pupilDx * 0.5} cy={73.9 + pupilDy * 0.5} r="0.65" fill="#ffffff" opacity="0.85" />
                </g>

                {/* Mouth */}
                {mood === "reach" ? (
                  <ellipse cx="43.2" cy="77.8" rx="2.1" ry="2.4" fill="#0f2747" opacity="0.82" />
                ) : mood === "think" ? (
                  <path
                    d="M40.8 77.6 Q43.2 76.8 45.6 78.1"
                    fill="none"
                    stroke="#eef4ff"
                    strokeWidth="2"
                    strokeLinecap="round"
                  />
                ) : (
                  <path
                    d="M40.4 76.8 Q43.3 79.8 46.2 77.2"
                    fill="none"
                    stroke="#eef4ff"
                    strokeWidth="2.1"
                    strokeLinecap="round"
                  />
                )}
              </g>
            )}
          </g>
        </svg>
      </div>

      {mood === "sleep" && (
        <span className="pet-zz pointer-events-none absolute -top-2 right-0 text-[11px] font-semibold tracking-wider text-subtle-foreground">
          z z
        </span>
      )}
      {mood === "think" && animated && (
        <span aria-hidden="true" className="pet-sparkle pointer-events-none absolute -right-0.5 -top-1 flex gap-0.5">
          <span className="size-1.5 rounded-full bg-brand-flower/85" />
          <span className="mt-1 size-1 rounded-full bg-primary/70" />
        </span>
      )}
    </div>
  );
}

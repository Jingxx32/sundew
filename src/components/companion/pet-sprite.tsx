import { DuckArt } from "./duck-art";
import type { PetMood } from "./state";

/** The Sundew companion: the French beret duck holding an espresso cup, posed by its mood. */
export function PetSprite({
  mood,
  facing = "left",
  shadow = true,
  animated = true,
}: {
  mood: PetMood;
  /** The artwork naturally faces left; `right` mirrors it toward chat bubbles or right-side words. */
  facing?: "left" | "right";
  /** The flat shadow under the feet of the floating pet; omit for inline avatars. */
  shadow?: boolean;
  /** False on static avatars, such as past answers in the chat: the pose stays, nothing moves. */
  animated?: boolean;
}) {
  return (
    <div className="relative size-full select-none">
      <div className="size-full" style={{ transform: facing === "right" ? "scaleX(-1)" : undefined }}>
        <DuckArt mood={mood} shadow={shadow} animated={animated} />
      </div>
      {mood === "sleep" && (
        <span className="pet-zz pointer-events-none absolute -top-2 right-0 text-[11px] font-semibold tracking-wider text-subtle-foreground">
          z z
        </span>
      )}
    </div>
  );
}

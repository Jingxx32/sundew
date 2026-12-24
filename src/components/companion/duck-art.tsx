import type { ReactNode } from "react";
import type { PetMood } from "./state";

/** A movable part: the outer group holds the pose, the inner one its loop (`.pet-duck` in globals.css). */
function Part({ name, children }: { name: string; children: ReactNode }) {
  return (
    <g className={name}>
      <g className={`${name}-l`}>{children}</g>
    </g>
  );
}

/** A feather stroke. Widths are inline styles because the `.ln` rule beats SVG attributes. */
function Mark({ d, width = 7 }: { d: string; width?: number }) {
  return <path className="ln" d={d} style={{ strokeWidth: width }} />;
}

/** The far leg. Each foot is its own part, hinged at the heel, so the sole stays flat while the leg swings. */
function FarLeg() {
  return (
    <Part name="far">
      <path className="fl" d="M294.5 325 L293 436 L315 440 L315 325 Z" />
      <Part name="foot">
        <path className="sh" d="M293 424 L273 417 L280 434 L273 444 L259 458 C276 461 292 460 304 458 C313 456 315 450 315 440" />
      </Part>
      <path className="ln" d="M294.5 325 L293 424" />
      <path className="ln" d="M315 325 L315 440" />
    </Part>
  );
}

function NearLeg() {
  return (
    <Part name="near">
      <path className="fl" d="M256 325 L252 438 L276 450 L278 325 Z" />
      <Part name="foot">
        <path className="sh" d="M252 426 L215 416 L238 436 C221 436 205 439 193 446 C203 450 216 451 229 453 L199 467 C221 471 246 470 263 468 C273 467 276 460 276 448" />
      </Part>
      <path className="ln" d="M256 325 L252 426" />
      <path className="ln" d="M278 325 L276 448" />
    </Part>
  );
}

function Tail() {
  return (
    <Part name="tail">
      <path
        className="sh"
        d="M368 221 C398 219 412 211 428 205 C444 199 461 205 460 217 C458 226 450 229 439 229.5 C452 230 460 223 468 223.5 C480 228 476 240 468 245 C462 249 456 251 449 251.5 C460 252 470 246 476 249 C482 258 474 266 460 270.5 C444 275 434 278 424 286 C408 297 392 303 372 312"
      />
      <Mark d="M409 231 L421 227.5" width={6} />
      <Mark d="M411 252 L427 244" width={6} />
      <Mark d="M404 272 L423 261" width={6} />
    </Part>
  );
}

function Arm() {
  return (
    <Part name="arm">
      <path className="fl" d="M236 214 L118 213 L104 222 L70 272 L80 282 L130 273 L236 280 Z" />
      <path className="ln" d="M236 214 L196 214 C165 215 135 210 120 214 C112 216 108 219 103 220" />
      <path className="ln" d="M236 284 L196 280 C170 275 145 271 128 273 C112 276 95 283 80 282 C71 280 69.5 275 69.5 266" />
      <Mark d="M147 234.5 L159 238" />
      <Mark d="M154 253 L164 256.5" />
      <Part name="cup">
        <g className="steam">
          <path d="M54 192 C46 178 62 168 54 150" />
          <path d="M76 190 C68 174 86 164 77 142" />
        </g>
        <path className="sh" d="M33.5 216 C33 245 37 270 67 270 C97 270 101 245 100.5 216" />
        <ellipse className="sh" cx="67" cy="214" rx="33.5" ry="11" />
        <ellipse className="ink" cx="67" cy="219.5" rx="31" ry="9" />
        <g className="drops">
          <circle cx="38" cy="222" r="6" />
          <circle cx="50" cy="226" r="4.5" />
          <circle cx="28" cy="230" r="4" />
        </g>
      </Part>
      <g className="fingers">
        <path className="sh" d="M102 218 C112 216 118 222 119 229 L102 234 Z" />
        <ellipse className="sh" cx="110" cy="259" rx="17" ry="8.5" transform="rotate(-3 110 259)" />
        <ellipse className="sh" cx="114" cy="246.5" rx="16" ry="7" transform="rotate(-6 114 246)" />
        <ellipse className="sh" cx="113" cy="235" rx="16.5" ry="8.5" transform="rotate(-13 113 235)" />
      </g>
    </Part>
  );
}

function Body() {
  return (
    <>
      <path
        className="fl"
        d="M173 130 L173 170 C172 195 176 215 179 235 C181 262 179 280 187 300 C200 332 230 345 265 345 C310 344 335 330 360 318.5 L386 307 L386 226 L290 209 C262 208 248 200 244 178 C240 160 242 140 243.5 100 Z"
      />
      <path
        className="ln"
        d="M173 145 L173 170 C172 195 176 215 179 235 C181 262 179 280 187 300 C200 332 230 345 265 345 C310 344 335 329 360 318 C372 312 380 310 386 306.5"
      />
      <path className="ln" d="M243.5 98 C243 118 240 140 243 165 C245 188 250 199 262 204 C274 209 284 209 294 208 C320 214 350 216 384 222" />
      <Mark d="M232 186 L236 201.5" width={6.5} />
      <Mark d="M198 239 L198 255" />
      <Mark d="M217 269 L223 289" width={6.5} />
      <Mark d="M202 279 L206.5 294" width={6} />
      <Mark d="M241 281 L249 294" width={5.5} />
      <Mark d="M238 305 L252 318" width={6.5} />
      <Mark d="M221 309 L234 321" width={6.5} />
      <Mark d="M278 324 L291 324" />
    </>
  );
}

function Wing() {
  return (
    <Part name="wing">
      <path
        className="fl"
        d="M272 212 C300 206 325 198 348 198 C372 199 385 220 384 240 C382 250 374 257 364 261 C356 276 342 281 330 280 C320 278 316 274 316 274 C308 286 296 288 290 285 C278 281 272 270 271 262 Z"
      />
      <path
        className="ln"
        d="M288 208.5 C308 206 325 198 348 198 C372 199 385 220 384 240 C382 250 374 257 364 261 C350 266 344 249 355 247.5 C368 247 368 264 356 272 C343 283 328 281 316 272 C304 262 312 256 316 264 C320 272 312 285 299 285.5 C284 285 275 275 272 263"
      />
      <Mark d="M339 230.5 L356 233.5" width={6.5} />
      <Mark d="M320 249 L333 256.5" width={6} />
    </Part>
  );
}

function Head() {
  return (
    <Part name="head">
      <path className="fl" d="M154 127 C156 98 172 80 205 76 C226 80 236 92 234 128 L200 165 L176 160 Z" />
      <path className="ln" d="M154 128 C154 102 166 90 182 82 C205 70 238 80 243 108" />
      <Part name="look">
        <g className="open">
          <ellipse className="ink" cx="176.5" cy="109" rx="5.6" ry="7" transform="rotate(28 176.5 109)" />
          <ellipse className="ink" cx="204.5" cy="113" rx="6" ry="7.8" transform="rotate(18 204.5 113)" />
        </g>
        <g className="happy">
          <path className="ln" d="M169 112 Q176 101 184 111" />
          <path className="ln" d="M196 116 Q205 103 213 115" />
        </g>
        <g className="shut">
          <path className="ln" d="M169 108 Q176 116 184 109" />
          <path className="ln" d="M196 112 Q205 121 213 114" />
        </g>
      </Part>
      <Part name="jaw">
        <path className="sh red" d="M174 150 C150 146 122 150 108 159 C112 174 138 180 160 174 C174 169 180 160 174 150 Z" />
      </Part>
      <Part name="beak">
        <path
          className="sh red"
          d="M101.5 153 C112 144 136 146 153.5 128 C162 131 166 124 174 124.5 C185 127 187 143 180 157 C170 169 147 175 133 175 C112 174 97 165 101.5 153 Z"
        />
        <ellipse className="ink" cx="141" cy="149.5" rx="5.3" ry="3.7" transform="rotate(-20 141 149.5)" />
      </Part>
      <Part name="beret">
        <path
          className="red"
          d="M172 82 C156 72 154 50 178 43 C204 37 228 48 238 56 C258 72 272 96 270 110 C267 124 256 126 246 121 L251 113 C236 106 220 91 198 82 C188 78 182 78 172 82 Z"
        />
        <path className="ln" d="M172 83 C156 72 154 50 178 43.5 C204 37 226 47 238 56 C258 72 272 96 270 110 C267 124 256 126 247 124" />
        <path className="ln" d="M248 113 C234 105 220 91 198 82 C188 78 180 77 176 71" />
        <Mark d="M239 53 L243.5 48.5" width={21} />
        <Mark d="M239 55 L233.5 62.5" />
        <path d="M239 51.5 L243.5 48" style={{ stroke: "var(--brand-flower)", strokeWidth: 4.5, strokeLinecap: "round" }} />
      </Part>
    </Part>
  );
}

/**
 * The Sundew duck as separate movable parts, traced from the logo duck with its feet flat on the
 * ground. `mood` only sets `data-mood`: every pose and movement lives in globals.css.
 */
export function DuckArt({ mood, shadow, animated }: { mood: PetMood; shadow: boolean; animated: boolean }) {
  return (
    <svg
      viewBox="0 0 512 512"
      aria-hidden="true"
      className="pet-duck size-full"
      data-mood={mood}
      data-static={animated ? undefined : "true"}
    >
      <Part name="walk">
        {shadow && <ellipse className="ground" cx="256" cy="465" rx="104" ry="12" />}
        <FarLeg />
        <NearLeg />
        <Part name="upper">
          <Tail />
          <Arm />
          <Body />
          <Wing />
          <Head />
        </Part>
      </Part>
      <g className="burst">
        <path d="M18 96 L4 78" />
        <path d="M50 82 L48 58" />
        <path d="M84 92 L98 74" />
      </g>
      <g className="puddle">
        <ellipse cx="70" cy="470" rx="34" ry="6" />
      </g>
    </svg>
  );
}

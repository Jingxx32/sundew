import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { ImageResponse } from "next/og";

// The link preview for every page (LinkedIn, Slack, iMessage). Public in the proxy.
export const alt = "Sundew — Prepare for your French test";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default async function OpengraphImage() {
  const logo = await readFile(join(process.cwd(), "public/assets/sundew-logo-assets/sundew-duck-512.png"));
  const logoSrc = `data:image/png;base64,${logo.toString("base64")}`;

  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          alignItems: "center",
          gap: 64,
          padding: "0 88px",
          background: "radial-gradient(circle at 78% 30%, rgba(30,70,158,0.09) 0%, rgba(216,67,46,0.05) 38%, #fcfbf8 70%)",
          color: "#15294f",
        }}
      >
        <div style={{ display: "flex", flexDirection: "column", flex: 1 }}>
          <div style={{ fontSize: 34, color: "#1e469e", letterSpacing: "-0.01em", fontWeight: 700 }}>SUNDEW</div>
          <div style={{ marginTop: 20, fontSize: 70, lineHeight: 1.05, letterSpacing: "-0.035em" }}>
            Prepare for your French test.
          </div>
          <div style={{ marginTop: 28, fontSize: 30, color: "#5a6375" }}>
            TCF Canada practice
          </div>
          <div style={{ marginTop: 40, fontSize: 24, color: "#5a6375" }}>sundew.jingxuanxu.com</div>
        </div>
        <img src={logoSrc} width={300} height={300} alt="" />
      </div>
    ),
    size,
  );
}

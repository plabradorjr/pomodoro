import { ImageResponse } from "next/og";
import { NAME } from "./site";

export const alt = "A dark screen with a 25:00 countdown inside a red circle";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default function OpenGraphImage() {
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          gap: 80,
          background: "#0b0b0c",
          color: "#f3efec",
        }}
      >
        <div
          style={{
            width: 430,
            height: 430,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            border: "8px solid #e5533d",
            borderRadius: 215,
            fontSize: 130,
            letterSpacing: -5,
          }}
        >
          25:00
        </div>
        <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
          <div style={{ fontSize: 68, letterSpacing: -2 }}>{NAME}</div>
          <div style={{ fontSize: 34, color: "#96908c" }}>Focus. Break. Repeat.</div>
        </div>
      </div>
    ),
    size,
  );
}

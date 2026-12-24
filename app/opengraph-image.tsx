import { ImageResponse } from "next/og";
import { DRISHO_WORDMARK_CELLS } from "@/lib/brand";

export const alt = "DRISHO — Bengali Screenwriting Studio";
export const size = {
  width: 1200,
  height: 630,
};
export const contentType = "image/png";

export default function OpenGraphImage() {
  const scale = 1.85;
  const svgW = Math.round(462 * scale);
  const svgH = Math.round(70 * scale);

  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "center",
          background: "#1e1f29",
          color: "#f8f8f2",
          border: "2px solid #44475a",
          position: "relative",
        }}
      >
        <div
          style={{
            display: "flex",
            padding: "56px 72px",
            borderRadius: "24px",
            background: "#282a36",
            border: "1px solid #44475a",
            flexDirection: "column",
            alignItems: "center",
            gap: "28px",
          }}
        >
          <svg
            xmlns="http://www.w3.org/2000/svg"
            viewBox="0 0 462 70"
            width={svgW}
            height={svgH}
          >
            {DRISHO_WORDMARK_CELLS.map((cell) => (
              <rect
                key={cell.key}
                x={cell.x}
                y={cell.y}
                width={5.5}
                height={9.1}
                fill="#f8f8f2"
                fillOpacity={cell.opacity}
              />
            ))}
          </svg>

          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: "16px",
              fontSize: "24px",
              color: "#aab5d1",
              letterSpacing: "0.14em",
            }}
          >
            <span style={{ color: "#bd93f9" }}>BANGLISH SCREENPLAY STUDIO</span>
          </div>
        </div>
      </div>
    ),
    {
      ...size,
    },
  );
}


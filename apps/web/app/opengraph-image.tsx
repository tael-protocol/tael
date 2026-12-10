import { ImageResponse } from "next/og";

export const alt = "Tael — Conversational agents for human and AI";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

const INK = "#0C0A08";
const TAEL_MARK =
  "M200.597 0.194215C202.465 0.0577291 204.918 -0.276766 206.588 0.466176C207.707 2.54305 207.223 34.8701 207.276 39.3412C201.427 39.475 194.793 39.6024 188.997 40.1917C152.794 43.7424 118.9 58.7909 92.7667 82.9146C81.0716 93.5592 72.1757 103.3 64.1909 116.782C60.4566 123.088 56.8924 128.161 54.119 135.254C52.1555 139.543 51.0897 144.24 49.4097 148.598C43.1025 164.961 41.325 180.191 40.9257 197.63C27.4093 197.388 13.8895 197.395 0.373456 197.654C-0.934863 178.736 4.86502 154.574 9.91084 136.408C11.7483 130.935 14.216 126.099 16.4796 120.819C21.0637 110.123 25.5288 101.641 32.1717 92.0233C43.9229 75.0082 57.1088 59.2904 73.95 46.5044C76.1254 44.8528 80.2388 41.6669 82.0322 39.7709L81.8063 39.4969C79.5575 39.1227 75.479 39.3409 73.0367 39.3439L56.3671 39.3473C38.1742 39.3453 18.0125 38.9203 0.0218507 39.3903C-0.0480487 26.3596 0.0497294 13.3285 0.315559 0.300439C5.17639 -0.0192616 13.4824 0.237913 18.7094 0.241274L54.6214 0.24901L149.825 0.230851C166.336 0.236566 184.188 0.594598 200.597 0.194215Z";

/** Social preview card: the landing page's look on a white ground. */
export default function OpengraphImage() {
  return new ImageResponse(
    <div
      style={{
        width: "100%",
        height: "100%",
        display: "flex",
        flexDirection: "column",
        justifyContent: "space-between",
        padding: "72px 80px",
        background: "#ffffff",
        color: INK,
        fontFamily: "sans-serif",
      }}
    >
      {/* Mark, and one exchange that shows what Tael does: explain the error, prepare the fix */}
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start" }}>
        <svg width="150" height="143" viewBox="0 0 208 198">
          <path d={TAEL_MARK} fill={INK} />
        </svg>
        <div style={{ display: "flex", flexDirection: "column", alignItems: "flex-start" }}>
          <div
            style={{
              display: "flex",
              background: "#F3F0EA",
              padding: "8px 16px",
              fontSize: 28,
              color: "#54524D",
            }}
          >
            <span style={{ color: INK, marginRight: 10 }}>@Tael</span>
            <span>I can&apos;t receive USDC.</span>
          </div>
          <div
            style={{
              display: "flex",
              flexDirection: "column",
              marginTop: 12,
              fontSize: 28,
              lineHeight: 1.35,
              color: "#6D6A65",
            }}
          >
            <span>Your wallet needs a USDC trustline.</span>
            <span>I&apos;ve prepared it for you to sign.</span>
          </div>
        </div>
      </div>

      {/* Headline */}
      <div style={{ display: "flex", flexDirection: "column" }}>
        <div style={{ fontSize: 84, fontWeight: 600, lineHeight: 1.04, letterSpacing: "-0.03em" }}>
          Conversational agents
        </div>
        <div style={{ fontSize: 84, fontWeight: 600, lineHeight: 1.04, letterSpacing: "-0.03em" }}>
          for human and AI.
        </div>
      </div>

      {/* Call to action and address */}
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
        <div
          style={{
            display: "flex",
            background: "#FFF78B",
            borderRadius: 12,
            padding: "16px 28px",
            fontSize: 30,
          }}
        >
          Apply for early access
        </div>
        <div style={{ display: "flex", fontSize: 30, color: "#6D6A65" }}>taelprotocol.xyz</div>
      </div>
    </div>,
    { ...size },
  );
}

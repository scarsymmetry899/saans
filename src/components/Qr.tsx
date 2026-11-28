"use client";
import QRCode from "qrcode";
import { useEffect, useState } from "react";

/** QR rendered locally from our own deep link (no third-party QR service). */
export function Qr({ value, label }: { value: string; label: string }) {
  const [svg, setSvg] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    QRCode.toString(value, { type: "svg", margin: 0, errorCorrectionLevel: "M", color: { dark: "#1A1711", light: "#FFFFFF" } }).then((s) => live && setSvg(s));
    return () => {
      live = false;
    };
  }, [value]);
  return (
    <div className="qr" style={{ padding: 18, alignSelf: "center" }} role="img" aria-label={label}>
      {svg ? <div dangerouslySetInnerHTML={{ __html: svg }} /> : <div className="skel" style={{ width: 188, height: 188 }} />}
    </div>
  );
}

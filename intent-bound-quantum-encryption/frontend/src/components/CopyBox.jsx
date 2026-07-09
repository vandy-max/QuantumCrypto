import { useState } from "react";
export default function CopyBox({ value, label }) {
  const [copied, setCopied] = useState(false);
  const copy = () => {
    navigator.clipboard.writeText(value).then(() => {
      setCopied(true); setTimeout(() => setCopied(false), 2000);
    });
  };
  return (
    <div className="copy-box">
      {label && <span className="copy-lbl">{label}</span>}
      <div className="copy-wrap">
        <code className="copy-text">{value}</code>
        <button className="copy-btn" onClick={copy}>{copied ? "✓ Copied" : "Copy"}</button>
      </div>
    </div>
  );
}

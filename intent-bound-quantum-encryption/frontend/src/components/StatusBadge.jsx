export default function StatusBadge({ label, type = "default" }) {
  const m = { success:"b-success", danger:"b-danger", warning:"b-warning", info:"b-info", default:"b-default", mock:"b-mock" };
  return <span className={`badge ${m[type]||m.default}`}>{label}</span>;
}

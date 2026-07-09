export default function GlowCard({ children, className = "", onClick, accent = "indigo" }) {
  const map = { indigo:"c-indigo", violet:"c-violet", mint:"c-mint", peach:"c-peach",
    sky:"c-sky", amber:"c-amber", rose:"c-rose", blue:"c-indigo", green:"c-mint",
    cyan:"c-sky", purple:"c-violet", gold:"c-amber", coral:"c-rose",
    emerald:"c-mint", ice:"c-sky", danger:"c-rose" };
  return (
    <div className={`card ${map[accent]||"c-indigo"} ${className} ${onClick?"clickable":""}`} onClick={onClick}>
      {children}
    </div>
  );
}

import { useEffect, useState } from "react";
import { getDashboardStats } from "../services/api";

const CARDS = [
  { id:"encrypt",  icon:"🔐", title:"Encrypt Message",     desc:"Quantum-bind a message using BB84 + face-api.js emotion + intent hash", tag:"AES-256-GCM",    color:"c-indigo" },
  { id:"decrypt",  icon:"🔓", title:"Decrypt Message",     desc:"Re-verify all three factors and recover the plaintext instantly",         tag:"Intent-Bound",   color:"c-violet" },
  { id:"face",     icon:"👁️",  title:"Face Authentication", desc:"Live browser emotion analysis — no server, no image upload required",    tag:"face-api.js",    color:"c-sky"    },
  { id:"security", icon:"📊", title:"Security Dashboard",  desc:"Monitor QBER trends, risk scores, and all adaptive security events",      tag:"Real-time",      color:"c-amber"  },
];

export default function Dashboard({ navigate, user }) {
  const [stats, setStats]   = useState(null);
  const [visible, setVis]   = useState(false);

  useEffect(() => {
    getDashboardStats().then(setStats).catch(console.error);
    setTimeout(() => setVis(true), 60);
  }, []);

  const fade = (delay = 0) => ({
    opacity: visible ? 1 : 0,
    transform: visible ? "none" : "translateY(14px)",
    transition: `opacity .5s ${delay}s, transform .5s ${delay}s`,
  });

  return (
    <div className="page">
      <div className="ph" style={fade(0)}>
        <h1>Welcome, <span className="grad">{user?.username}</span> 👋</h1>
        <p style={{color:"var(--text2)",marginTop:6,fontSize:15}}>
          Your quantum-secured communication command center
        </p>
      </div>

      {stats && (
        <div className="stats-row" style={fade(0.08)}>
          {[
            { label:"Messages Encrypted", value: stats.total_messages,                             icon:"🔐" },
            { label:"Security Events",    value: stats.total_security_events,                      icon:"⚡" },
            { label:"Avg QBER",           value: `${(stats.average_qber * 100).toFixed(2)}%`,      icon:"⬡" },
            { label:"Total Users",        value: stats.total_users,                                icon:"◉" },
          ].map(s => (
            <div key={s.label} className="stat-card">
              <span className="stat-icon">{s.icon}</span>
              <span className="stat-value">{s.value}</span>
              <span className="stat-label">{s.label}</span>
            </div>
          ))}
        </div>
      )}

      <div className="card-grid" style={fade(0.14)}>
        {CARDS.map((card, i) => (
          <div
            key={card.id}
            className={`card ${card.color} clickable`}
            onClick={() => navigate(card.id)}
            style={{ transitionDelay: `${i * 0.05}s` }}
          >
            <div className="ac-icon">{card.icon}</div>
            <h3 className="ac-title">{card.title}</h3>
            <p className="ac-desc">{card.desc}</p>
            <div className="ac-footer">
              <span className="ac-tag">{card.tag}</span>
              <div className="ac-arr">→</div>
            </div>
          </div>
        ))}
      </div>

      {/* face-api.js badge */}
      <div className="card c-mint" style={{...fade(0.2), display:"flex", alignItems:"center", gap:16, padding:20}}>
        <span style={{fontSize:32}}>🧠</span>
        <div>
          <div style={{fontWeight:700,fontSize:15,marginBottom:4}}>
            Browser-Native Face Authentication Active
          </div>
          <div style={{fontSize:13,color:"var(--text2)"}}>
            Your uploaded model files (TinyFaceDetector + FaceExpressionNet) run entirely in the browser.
            No face data is ever sent to a server — 100% private, zero latency.
          </div>
        </div>
      </div>

      {stats?.recent_events?.length > 0 && (
        <div className="card c-indigo" style={fade(0.22)}>
          <h2>Recent Security Events</h2>
          <div className="ev-list">
            {stats.recent_events.slice(0, 7).map(ev => (
              <div key={ev.id} className="ev-row">
                <span className={`ev-dot ${ev.risk_level.toLowerCase()}`}></span>
                <span className="ev-type">{ev.event_type.replace(/_/g, " ")}</span>
                <span className={`sp-pill sp-${ev.status.toLowerCase()}`}>{ev.status}</span>
                <span className="ev-time">{new Date(ev.timestamp).toLocaleTimeString()}</span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

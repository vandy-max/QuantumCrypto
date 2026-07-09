import { useEffect, useState } from "react";
import {
  PieChart, Pie, Cell, Tooltip, ResponsiveContainer,
  BarChart, Bar, XAxis, YAxis, CartesianGrid,
} from "recharts";
import { getLogs, getDashboardStats, calculateRisk } from "../services/api";

const RISK_COLORS = { LOW:"#059669", MEDIUM:"#d97706", HIGH:"#e11d48" };
const TT = { background:"#fff", border:"1px solid #e5e7eb", borderRadius:8, color:"#111827", fontSize:12, boxShadow:"0 2px 8px rgba(0,0,0,.08)" };

export default function SecurityDashboard() {
  const [stats, setStats]   = useState(null);
  const [logs, setLogs]     = useState([]);
  const [riskResult, setRR] = useState(null);
  const [riskInput, setRI]  = useState({
    qber:0.05, failed_logins:0, emotion_valid:true,
    session_expired:false, device_match:true, rapid_access_attempts:0,
  });

  useEffect(() => {
    getDashboardStats().then(setStats).catch(console.error);
    getLogs(50).then(d => setLogs(d.logs)).catch(console.error);
  }, []);

  const calcRisk = async () => {
    try { setRR(await calculateRisk(riskInput)); } catch(e){ console.error(e); }
  };

  const pieData = stats
    ? Object.entries(stats.risk_distribution || {}).map(([name, value]) => ({ name, value }))
    : [];

  const eventMap = logs.reduce((acc, l) => {
    acc[l.event_type] = (acc[l.event_type] || 0) + 1; return acc;
  }, {});
  const barData = Object.entries(eventMap)
    .map(([type, count]) => ({ type: type.replace(/_/g, " "), count }))
    .sort((a, b) => b.count - a.count).slice(0, 8);

  const scoreColor = riskResult
    ? riskResult.level === "LOW" ? "var(--mint)"
    : riskResult.level === "MEDIUM" ? "var(--amber)" : "var(--rose)"
    : "var(--indigo)";

  return (
    <div className="page">
      <div className="ph">
        <h1>Security <span className="grad">Dashboard</span></h1>
        <p style={{color:"var(--text2)",marginTop:6,fontSize:15}}>Real-time threat monitoring and adaptive risk analytics</p>
      </div>

      {stats && (
        <div className="stats-row">
          {[
            { label:"Total Events",    value: stats.total_security_events,               icon:"⚡" },
            { label:"Messages",        value: stats.total_messages,                       icon:"🔐" },
            { label:"Avg QBER",        value: `${(stats.average_qber*100).toFixed(2)}%`, icon:"⬡"  },
            { label:"Users",           value: stats.total_users,                          icon:"◉"  },
          ].map(s => (
            <div key={s.label} className="stat-card">
              <span className="stat-icon">{s.icon}</span>
              <span className="stat-value">{s.value}</span>
              <span className="stat-label">{s.label}</span>
            </div>
          ))}
        </div>
      )}

      {/* Charts */}
      <div className="charts-grid">
        <div className="card c-indigo">
          <h2>Risk Distribution</h2>
          {pieData.length > 0 ? (
            <ResponsiveContainer width="100%" height={200}>
              <PieChart>
                <Pie data={pieData} dataKey="value" nameKey="name"
                  cx="50%" cy="50%" outerRadius={75} innerRadius={32} paddingAngle={3}>
                  {pieData.map(e => (
                    <Cell key={e.name} fill={RISK_COLORS[e.name] || "#6366f1"} />
                  ))}
                </Pie>
                <Tooltip contentStyle={TT} />
              </PieChart>
            </ResponsiveContainer>
          ) : (
            <div className="empty-t" style={{height:200,display:"flex",alignItems:"center",justifyContent:"center"}}>
              No events yet — start encrypting!
            </div>
          )}
        </div>

        <div className="card c-amber">
          <h2>Events by Type</h2>
          {barData.length > 0 ? (
            <ResponsiveContainer width="100%" height={200}>
              <BarChart data={barData} margin={{top:5,right:5,bottom:44,left:0}}>
                <CartesianGrid strokeDasharray="3 3" stroke="#f0f0f0" />
                <XAxis dataKey="type" tick={{fill:"#9ca3af",fontSize:9}} angle={-35} textAnchor="end" />
                <YAxis tick={{fill:"#9ca3af",fontSize:10}} />
                <Tooltip contentStyle={TT} />
                <Bar dataKey="count" fill="#4f46e5" radius={[4,4,0,0]} />
              </BarChart>
            </ResponsiveContainer>
          ) : (
            <div className="empty-t" style={{height:200,display:"flex",alignItems:"center",justifyContent:"center"}}>
              No events recorded yet.
            </div>
          )}
        </div>
      </div>

      {/* Live Risk Calculator */}
      <div className="card c-violet">
        <h2>⚡ Live Risk Calculator</h2>
        <p className="card-desc">Simulate threat signals to see how the adaptive engine responds.</p>

        <div className="risk-calc-grid">
          {[
            ["QBER Level",            "qber",                  0, 1,  0.01],
            ["Failed Login Count",    "failed_logins",         0, 20, 1   ],
            ["Rapid Access (last 60s)","rapid_access_attempts",0, 50, 1   ],
          ].map(([label,key,min,max,step]) => (
            <div key={key} className="fg">
              <label>{label}: <strong style={{color:"var(--indigo)"}}>{riskInput[key]}</strong></label>
              <input type="range" min={min} max={max} step={step}
                value={riskInput[key]} className="range-in"
                onChange={e => setRI(r => ({...r,[key]:parseFloat(e.target.value)}))} />
            </div>
          ))}
          {[
            ["Emotion Valid",  "emotion_valid"   ],
            ["Session Active", "session_expired" ],
            ["Device Match",   "device_match"    ],
          ].map(([label,key]) => (
            <div key={key} className="fg tog-row">
              <label style={{textTransform:"none",letterSpacing:0,fontSize:13}}>{label}</label>
              <button className={`tog ${riskInput[key]?"on":"off"}`}
                onClick={() => setRI(r => ({...r,[key]:!r[key]}))}>
                {riskInput[key] ? "YES" : "NO"}
              </button>
            </div>
          ))}
        </div>

        <button className="btn btn-primary" onClick={calcRisk}>Calculate Risk Score</button>

        {riskResult && (
          <div className="risk-result-box" style={{borderColor: scoreColor + "44"}}>
            <div style={{display:"flex",alignItems:"baseline",gap:6,marginBottom:10}}>
              <span className="risk-num" style={{color:scoreColor}}>{riskResult.score}</span>
              <span style={{fontSize:18,color:"var(--text3)"}}>/&nbsp;100</span>
            </div>
            <div className="risk-meta">
              <span className={`risk-badge rb-${riskResult.level.toLowerCase()}`}>{riskResult.level}</span>
              <span className="risk-action-txt">
                → Action: <strong>{riskResult.action}</strong>
              </span>
            </div>
            {riskResult.factors?.length > 0 && (
              <div className="risk-factors">
                {riskResult.factors.map(f => (
                  <div key={f.factor} className="rf-chip">
                    <span className="rf-name">{f.factor.replace(/_/g," ")}</span>
                    <span className="rf-pts">+{f.points}pts</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Log table */}
      <div className="card c-indigo">
        <h2>Security Event Log</h2>
        <div className="log-wrap">
          <table className="log-table">
            <thead>
              <tr>
                <th>Time</th><th>Event</th><th>Risk</th><th>Score</th><th>Status</th>
              </tr>
            </thead>
            <tbody>
              {logs.map(log => (
                <tr key={log.id}>
                  <td className="mono">{new Date(log.timestamp).toLocaleString()}</td>
                  <td>{log.event_type.replace(/_/g," ")}</td>
                  <td><span className={`risk-badge rb-${log.risk_level.toLowerCase()}`}>{log.risk_level}</span></td>
                  <td className="mono">{log.risk_score != null ? log.risk_score.toFixed(1) : "—"}</td>
                  <td><span className={`sp-pill sp-${log.status.toLowerCase()}`}>{log.status}</span></td>
                </tr>
              ))}
              {logs.length === 0 && (
                <tr><td colSpan={5} className="empty-t">No security events yet.</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

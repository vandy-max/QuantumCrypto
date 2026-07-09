import { useEffect, useRef } from "react";

export default function LandingPage({ navigate, isAuthenticated }) {
  const canvasRef = useRef(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    let frame;
    const resize = () => { canvas.width = window.innerWidth; canvas.height = window.innerHeight; };
    resize();
    window.addEventListener("resize", resize);

    const DOTS = 70;
    const dots = Array.from({ length: DOTS }, () => ({
      x: Math.random() * canvas.width, y: Math.random() * canvas.height,
      vx: (Math.random() - 0.5) * 0.5, vy: (Math.random() - 0.5) * 0.5,
      r: Math.random() * 2.5 + 1,
    }));

    const draw = () => {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      dots.forEach(d => {
        d.x += d.vx; d.y += d.vy;
        if (d.x < 0 || d.x > canvas.width)  d.vx *= -1;
        if (d.y < 0 || d.y > canvas.height) d.vy *= -1;
        ctx.beginPath();
        ctx.arc(d.x, d.y, d.r, 0, Math.PI * 2);
        ctx.fillStyle = "rgba(79,70,229,0.22)";
        ctx.fill();
      });
      for (let i = 0; i < dots.length; i++)
        for (let j = i + 1; j < dots.length; j++) {
          const dx = dots[i].x - dots[j].x, dy = dots[i].y - dots[j].y;
          const dist = Math.sqrt(dx*dx + dy*dy);
          if (dist < 130) {
            ctx.beginPath();
            ctx.moveTo(dots[i].x, dots[i].y);
            ctx.lineTo(dots[j].x, dots[j].y);
            ctx.strokeStyle = `rgba(79,70,229,${0.11 * (1 - dist/130)})`;
            ctx.lineWidth = 0.8;
            ctx.stroke();
          }
        }
      frame = requestAnimationFrame(draw);
    };
    draw();
    return () => { cancelAnimationFrame(frame); window.removeEventListener("resize", resize); };
  }, []);

  const pills = [
    { icon:"⬡", label:"BB84 Quantum Keys" },
    { icon:"◈", label:"Intent Binding" },
    { icon:"◉", label:"Face-api.js Biometrics" },
    { icon:"▲", label:"AES-256-GCM" },
    { icon:"⬟", label:"Adaptive Risk Engine" },
  ];

  return (
    <div className="landing">
      <canvas ref={canvasRef} style={{ position:"fixed", inset:0, zIndex:0, pointerEvents:"none" }} />
      <div className="landing-blobs">
        <div className="blob blob1"></div>
        <div className="blob blob2"></div>
        <div className="blob blob3"></div>
      </div>

      <div className="landing-content">
        <div className="landing-chip">
          <span className="chip-dot"></span>
          Quantum-Grade Security System
        </div>

        <div className="lock-anim">
          <div className="lock-box">🔐</div>
        </div>

        <h1 className="landing-title">
          <span className="grad">Intent-Bound</span><br />Quantum Cipher
        </h1>

        <p className="landing-sub">
          The first system that binds encryption keys to <strong>who you are</strong>,{" "}
          <strong>what you intend</strong>, and <strong>how you feel</strong> —
          powered by IBM Qiskit BB84 and browser-native face-api.js biometrics.
        </p>

        <div className="pills">
          {pills.map(p => (
            <div key={p.label} className="pill">
              <span style={{fontSize:15}}>{p.icon}</span>
              <span>{p.label}</span>
            </div>
          ))}
        </div>

        <div className="landing-cta">
          {isAuthenticated ? (
            <button className="btn btn-primary" onClick={() => navigate("dashboard")}>
              Open Dashboard →
            </button>
          ) : (
            <>
              <button className="btn btn-primary" onClick={() => navigate("register")}>
                Get Started →
              </button>
              <button className="btn btn-ghost" onClick={() => navigate("login")}>
                Sign In
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

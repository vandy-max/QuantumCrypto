import { useState } from "react";
import { login, register } from "../services/api";

export default function AuthPage({ mode, saveAuth, navigate }) {
  const isLogin = mode === "login";
  const [form, setForm] = useState({ username:"", email:"", password:"" });
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const set = k => e => setForm(f => ({ ...f, [k]: e.target.value }));

  const submit = async ev => {
    ev.preventDefault(); setError(""); setLoading(true);
    try {
      const data = await (isLogin ? login : register)(form);
      saveAuth(data.token, data.user);
      navigate("dashboard");
    } catch(e) { setError(e.message); }
    finally { setLoading(false); }
  };

  return (
    <div className="auth-page">
      <div className="landing-blobs">
        <div className="blob blob1"></div>
        <div className="blob blob2"></div>
      </div>
      <div className="auth-card">
        <div className="auth-header">
          <div className="brand-icon large">Q</div>
          <h2>{isLogin ? "Welcome back" : "Create account"}</h2>
          <p>{isLogin ? "Sign in to your secure quantum session" : "Begin your quantum-secure journey"}</p>
        </div>

        <form onSubmit={submit}>
          <div className="fg">
            <label>Username</label>
            <input type="text" placeholder="Enter username" value={form.username}
              onChange={set("username")} required autoComplete="username" />
          </div>
          {!isLogin && (
            <div className="fg">
              <label>Email</label>
              <input type="email" placeholder="Enter email" value={form.email}
                onChange={set("email")} required />
            </div>
          )}
          <div className="fg">
            <label>Password</label>
            <input type="password" placeholder="Enter password" value={form.password}
              onChange={set("password")} required
              autoComplete={isLogin ? "current-password" : "new-password"} />
          </div>
          {error && <div className="err">⚠ {error}</div>}
          <button className="btn btn-primary btn-full" disabled={loading} style={{ marginTop:8 }}>
            {loading ? "Processing…" : isLogin ? "Sign In →" : "Create Account →"}
          </button>
        </form>

        <p className="auth-switch">
          {isLogin ? "No account? " : "Have an account? "}
          <button className="link-btn" onClick={() => navigate(isLogin ? "register" : "login")}>
            {isLogin ? "Register" : "Sign in"}
          </button>
        </p>
      </div>
    </div>
  );
}

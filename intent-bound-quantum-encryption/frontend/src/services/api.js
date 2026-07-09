const BASE_URL = import.meta.env.VITE_API_URL || "http://localhost:5000/api";

function getToken() { return localStorage.getItem("qe_token"); }
function headers() {
  const h = { "Content-Type": "application/json" };
  const t = getToken(); if (t) h["Authorization"] = `Bearer ${t}`;
  return h;
}
async function request(path, options = {}) {
  const res  = await fetch(`${BASE_URL}${path}`, { headers: headers(), ...options });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
  return data;
}

export const register       = body => request("/register",        { method:"POST", body:JSON.stringify(body) });
export const login          = body => request("/login",           { method:"POST", body:JSON.stringify(body) });
export const generateKey    = ()   => request("/generate-key",    { method:"POST", body:JSON.stringify({}) });
export const detectEmotion  = img  => request("/capture-face",    { method:"POST", body:JSON.stringify({ image:img }) });
export const generateIntent = body => request("/generate-intent", { method:"POST", body:JSON.stringify(body) });
export const validateIntent = body => request("/validate-intent", { method:"POST", body:JSON.stringify(body) });
export const encryptMessage = body => request("/encrypt",         { method:"POST", body:JSON.stringify(body) });
export const decryptMessage = body => request("/decrypt",         { method:"POST", body:JSON.stringify(body) });
export const calculateRisk  = body => request("/calculate-risk",  { method:"POST", body:JSON.stringify(body) });
export const getLogs        = (n=50) => request(`/logs?limit=${n}`);
export const getDashboardStats = () => request("/dashboard-stats");

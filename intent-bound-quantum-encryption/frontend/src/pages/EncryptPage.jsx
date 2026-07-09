/**
 * EncryptPage.jsx — Multi-step encryption with browser-native face detection.
 * Step 1: Quantum key  →  Step 2: Face auth (face-api.js)
 * Step 3: Intent       →  Step 4: Encrypt  →  Step 5: Result
 */
import { useState, useRef, useCallback, useEffect } from "react";
import { loadModels, faceapi } from "../services/faceApi";
import { generateKey, detectEmotion, generateIntent, encryptMessage } from "../services/api";
import GlowCard from "../components/GlowCard";
import CopyBox from "../components/CopyBox";
import StatusBadge from "../components/StatusBadge";
import Loader from "../components/Loader";

const STEPS = ["Quantum Key","Face Auth","Intent","Encrypt","Result"];
const ALLOWED = new Set(["neutral","happy"]);
const EMOJI = { happy:"😊", neutral:"😐", angry:"😠", fearful:"😨", sad:"😢", disgusted:"🤢", surprised:"😲", unknown:"❓" };

export default function EncryptPage() {
  const [step, setStep]     = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError]   = useState("");

  // Face detection refs
  const videoRef  = useRef(null);
  const canvasRef = useRef(null);
  const rafRef    = useRef(null);
  const streamRef = useRef(null);
  const [camActive, setCamActive] = useState(false);
  const [liveExpr,  setLiveExpr]  = useState(null);
  const [modelReady, setModelReady] = useState(false);

  // State collected across steps
  const [quantumKey, setQK]   = useState(null);
  const [emoResult,  setEmo]  = useState(null);
  const [intentResult, setInt] = useState(null);
  const [encResult, setEnc]   = useState(null);

  const [message,  setMessage]  = useState("");
  const [purpose,  setPurpose]  = useState("");
  const [rcvId,    setRcvId]    = useState("");

  useEffect(() => {
    loadModels().then(() => setModelReady(true)).catch(console.error);
    return () => stopCam();
  }, []);

  const go = async (fn) => { setError(""); setLoading(true); try { await fn(); } catch(e){ setError(e.message); } finally { setLoading(false); }};

  // ── Step 0: Quantum key ───────────────────────────────────
  const handleGenKey = () => go(async () => {
    const d = await generateKey();
    if (d.session_aborted) throw new Error(`QBER too high (${(d.qber*100).toFixed(1)}%) — eavesdropping detected. Try again.`);
    setQK(d); setStep(1);
    startCam();
  });

  // ── Camera for Step 1 ─────────────────────────────────────
  const startCam = useCallback(async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video:{width:640,height:480,facingMode:"user"} });
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
        setCamActive(true);
        runDetection();
      }
    } catch(e) { setError("Camera access denied — allow camera permissions."); }
  }, []);

  const stopCam = useCallback(() => {
    cancelAnimationFrame(rafRef.current);
    streamRef.current?.getTracks().forEach(t=>t.stop());
    setCamActive(false); setLiveExpr(null);
  }, []);

  const runDetection = useCallback(() => {
    const loop = async () => {
      if (!videoRef.current || videoRef.current.paused) return;
      const video  = videoRef.current;
      const canvas = canvasRef.current;
      if (!canvas) { rafRef.current = requestAnimationFrame(loop); return; }

      const opts = new faceapi.TinyFaceDetectorOptions({ inputSize:320, scoreThreshold:.3 });
      try {
        const det = await faceapi.detectSingleFace(video, opts).withFaceExpressions();
        canvas.width  = video.videoWidth  || video.clientWidth;
        canvas.height = video.videoHeight || video.clientHeight;
        const ctx = canvas.getContext("2d");
        ctx.clearRect(0,0,canvas.width,canvas.height);

        if (det) {
          const {x,y,width,height} = det.detection.box;
          const sx = canvas.width  / (video.videoWidth  || canvas.width);
          const sy = canvas.height / (video.videoHeight || canvas.height);
          const exprs = det.expressions;
          const [emo, conf] = Object.entries(exprs).sort(([,a],[,b])=>b-a)[0];
          const ok = ALLOWED.has(emo) && conf >= 0.30;
          ctx.strokeStyle = ok ? "#4f46e5" : "#e11d48";
          ctx.lineWidth   = 2.5;
          ctx.strokeRect(x*sx, y*sy, width*sx, height*sy);
          const lbl = `${emo} ${(conf*100).toFixed(0)}%`;
          ctx.font = "bold 13px Outfit,sans-serif";
          const tw = ctx.measureText(lbl).width;
          ctx.fillStyle = ok ? "#4f46e5" : "#e11d48";
          ctx.fillRect(x*sx, y*sy-22, tw+12, 22);
          ctx.fillStyle = "#fff";
          ctx.fillText(lbl, x*sx+6, y*sy-6);
          const scores = {};
          Object.entries(exprs).forEach(([k,v])=>{ scores[k]=Math.round(v*1000)/1000; });
          setLiveExpr({ emotion:emo, confidence:conf, all_scores:scores, access_granted:ok });
        } else { setLiveExpr(null); ctx.clearRect(0,0,canvas.width,canvas.height); }
      } catch(_) {}
      rafRef.current = requestAnimationFrame(loop);
    };
    rafRef.current = requestAnimationFrame(loop);
  }, []);

  // ── Step 1: Capture face ──────────────────────────────────
  const handleCapture = useCallback(() => go(async () => {
    if (!liveExpr) throw new Error("No face detected yet — wait for detection to appear.");
    if (!liveExpr.access_granted) throw new Error(`Access denied: "${liveExpr.emotion}" is not a permitted emotion.`);

    // Snapshot for backend logging
    const snap = document.createElement("canvas");
    snap.width  = videoRef.current?.videoWidth  || 640;
    snap.height = videoRef.current?.videoHeight || 480;
    snap.getContext("2d").drawImage(videoRef.current, 0, 0);
    const b64 = snap.toDataURL("image/jpeg", .85);
    try { await detectEmotion(b64); } catch(_) {}

    setEmo(liveExpr);
    stopCam();
    setStep(2);
  }), [liveExpr]);

  // ── Step 2: Intent ────────────────────────────────────────
  const handleIntent = () => go(async () => {
    if (!purpose.trim()) throw new Error("Please enter a communication purpose.");
    const d = await generateIntent({ receiver_id: rcvId?parseInt(rcvId):0, purpose, device_id: navigator.userAgent.slice(0,64), emotion: emoResult?.emotion });
    setInt(d); setStep(3);
  });

  // ── Step 3: Encrypt ───────────────────────────────────────
  const handleEncrypt = () => go(async () => {
    if (!message.trim()) throw new Error("Message cannot be empty.");
    const d = await encryptMessage({ message, quantum_key_hex:quantumKey.quantum_key_hex, intent_hash:intentResult.intent_hash, emotion:emoResult.emotion, receiver_id:rcvId?parseInt(rcvId):0 });
    setEnc(d); setStep(4);
  });

  const reset = () => { setStep(0);setQK(null);setEmo(null);setInt(null);setEnc(null);setMessage("");setPurpose("");setRcvId("");setError(""); stopCam(); };
  const LOADERS = ["Running BB84 quantum protocol…","Analyzing expression…","Binding intent hash…","Encrypting with AES-256-GCM…",""];

  return (
    <div className="page">
      <div className="ph"><h1>Encrypt <span className="grad">Message</span></h1><p style={{color:"var(--text2)",marginTop:6,fontSize:15}}>Four-factor quantum-bound encryption</p></div>

      {/* Steps */}
      <div className="steps">
        {STEPS.map((s,i)=>(
          <div key={s} className={`sd ${i<step?"done":""} ${i===step?"active":""}`}>
            <div className="sn">{i<step?"✓":i+1}</div>
            <span className="sl">{s}</span>
          </div>
        ))}
      </div>

      {loading && <Loader label={LOADERS[step]} />}
      {error   && <div className="err">⚠ {error}</div>}

      {/* Step 0 */}
      {step===0 && !loading && (
        <div className="card c-indigo">
          <h2>⬡ Step 1 — Quantum Key Generation</h2>
          <p className="card-desc">BB84 protocol via IBM Qiskit Aer simulator. 256 qubits encoded, sifted by basis matching. QBER measured — aborts if above 11%.</p>
          <div style={{display:"flex",gap:9,flexWrap:"wrap",marginBottom:22}}>
            {[["256 qubits","⬡"],["QBER < 11%","◉"],["Qiskit Aer","△"],["AES-256","🔐"]].map(([l,i])=>(
              <span key={l} style={{display:"inline-flex",alignItems:"center",gap:6,padding:"6px 13px",borderRadius:999,background:"var(--indigo-lt)",color:"var(--indigo)",fontSize:12,fontWeight:600,border:"1px solid rgba(79,70,229,.2)"}}>
                {i} {l}
              </span>
            ))}
          </div>
          <button className="btn btn-primary" onClick={handleGenKey}>⬡ Generate Quantum Key</button>
        </div>
      )}

      {/* Step 1 — Face with live canvas */}
      {step===1 && !loading && (
        <div className="card c-violet">
          <h2>◉ Step 2 — Facial Emotion Authentication</h2>
          <p className="card-desc">Face-api.js detects your expression live in the browser. Show a <strong style={{color:"var(--mint)"}}>neutral</strong> or <strong style={{color:"var(--indigo)"}}>happy</strong> expression.</p>
          {quantumKey && (
            <div className="intent-row" style={{marginBottom:16}}>
              <span className="badge b-success">✓ Quantum Key Ready</span>
              <code>{quantumKey.quantum_key_hex?.slice(0,20)}…</code>
              <span className="badge b-info">QBER {(quantumKey.qber*100).toFixed(1)}%</span>
            </div>
          )}
          {!modelReady && <div style={{padding:"12px 0",fontSize:13,color:"var(--indigo)"}}>⌛ Loading face detection models…</div>}
          <div className="cam-wrap">
            <video ref={videoRef} autoPlay muted playsInline style={{width:"100%",transform:"scaleX(-1)",display:camActive?"block":"none"}} />
            <canvas ref={canvasRef} style={{position:"absolute",top:0,left:0,width:"100%",height:"100%",transform:"scaleX(-1)",pointerEvents:"none",display:camActive?"block":"none"}} />
            <div className="corner tl"></div><div className="corner tr"></div>
            <div className="corner bl"></div><div className="corner br"></div>
            {camActive && (
              <div className="cam-status-bar">
                <div className="cam-dot"></div>
                <span className="cam-label">{liveExpr ? `${liveExpr.emotion} — ${(liveExpr.confidence*100).toFixed(0)}%` : "Scanning…"}</span>
                {liveExpr && <span className={`badge ${liveExpr.access_granted?"b-success":"b-danger"}`} style={{marginLeft:"auto"}}>{liveExpr.access_granted?"✓ Pass":"✗ Blocked"}</span>}
              </div>
            )}
            {!camActive && <div style={{display:"flex",alignItems:"center",justifyContent:"center",minHeight:200,fontSize:13,color:"var(--text3)"}}>Initialising camera…</div>}
          </div>
          <button className="btn btn-violet btn-full" onClick={handleCapture} disabled={!liveExpr || !liveExpr.access_granted}>
            {liveExpr?.access_granted ? `📸 Capture — ${liveExpr.emotion}` : "Waiting for valid expression…"}
          </button>
          <p className="hint">Face the camera directly. The button enables when a valid emotion is detected.</p>
        </div>
      )}

      {/* Step 2 — Intent */}
      {step===2 && !loading && (
        <div className="card c-peach">
          <h2>◈ Step 3 — Communication Intent</h2>
          <p className="card-desc">Your intent is SHA-256 hashed and bound to the key. This ties decryption to the exact purpose and session window.</p>
          {emoResult && (
            <div className="emo-confirmed">
              <span className="badge b-success">✓ {emoResult.emotion} {(emoResult.confidence*100).toFixed(0)}%</span>
              <span className="badge b-info">Face-api.js verified</span>
            </div>
          )}
          <div className="fg"><label>Communication Purpose *</label><input type="text" placeholder="e.g. Financial transaction, Medical data, Secure briefing…" value={purpose} onChange={e=>setPurpose(e.target.value)} /></div>
          <div className="fg"><label>Receiver User ID (optional)</label><input type="number" placeholder="Receiver's user ID" value={rcvId} onChange={e=>setRcvId(e.target.value)} /></div>
          <button className="btn btn-peach" onClick={handleIntent} disabled={!purpose.trim()}>◈ Generate Intent Hash</button>
        </div>
      )}

      {/* Step 3 — Encrypt */}
      {step===3 && !loading && (
        <div className="card c-violet">
          <h2>🔐 Step 4 — Encrypt Your Message</h2>
          <p className="card-desc">AES-256-GCM with key = SHA-256(quantum_key + intent_hash + emotion).</p>
          {intentResult && (
            <div className="intent-row" style={{marginBottom:18}}>
              <span className="badge b-success">✓ Intent Bound</span>
              <code>{intentResult.intent_hash?.slice(0,24)}…</code>
            </div>
          )}
          <div className="fg"><label>Message to Encrypt *</label><textarea rows={6} placeholder="Type your secret message here…" value={message} onChange={e=>setMessage(e.target.value)} style={{resize:"vertical"}} /></div>
          <button className="btn btn-primary" onClick={handleEncrypt} disabled={!message.trim()}>🔐 Encrypt Securely</button>
        </div>
      )}

      {/* Step 4 — Result */}
      {step===4 && encResult && (
        <div className="card c-mint">
          <h2>✓ Encryption Complete</h2>
          <div className="suc">Message secured with AES-256-GCM. Key bound to quantum session + intent + facial emotion.</div>
          <CopyBox label="Ciphertext (hex)"    value={encResult.ciphertext} />
          <CopyBox label="Nonce (hex)"          value={encResult.nonce} />
          <CopyBox label="Auth Tag (hex)"       value={encResult.tag} />
          <CopyBox label="Quantum Key (hex)"    value={quantumKey?.quantum_key_hex} />
          <CopyBox label="Intent Hash (sha256)" value={intentResult?.intent_hash} />
          <div className="note">💾 Save all five values. Emotion used: <strong>{emoResult?.emotion}</strong> (verified by face-api.js)</div>
          <div style={{marginTop:18}}><button className="btn btn-ghost" onClick={reset}>Encrypt another →</button></div>
        </div>
      )}
    </div>
  );
}

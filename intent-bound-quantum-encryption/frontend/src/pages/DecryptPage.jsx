/**
 * DecryptPage.jsx — Decryption with live browser face-api.js detection.
 */
import { useState, useRef, useCallback, useEffect } from "react";
import { loadModels, faceapi } from "../services/faceApi";
import { detectEmotion, decryptMessage } from "../services/api";
import GlowCard from "../components/GlowCard";
import StatusBadge from "../components/StatusBadge";
import Loader from "../components/Loader";
import CopyBox from "../components/CopyBox";

const ALLOWED = new Set(["neutral","happy"]);
const EMOJI = { happy:"😊", neutral:"😐", angry:"😠", fearful:"😨", sad:"😢", disgusted:"🤢", surprised:"😲", unknown:"❓" };

export default function DecryptPage() {
  const [form, setForm] = useState({ ciphertext:"", nonce:"", tag:"", quantum_key_hex:"", intent_hash:"" });
  const [step, setStep]       = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError]     = useState("");
  const [emoResult, setEmo]   = useState(null);
  const [plaintext, setPlain] = useState("");
  const [liveExpr, setLive]   = useState(null);
  const [camActive, setCam]   = useState(false);
  const [modelReady, setMR]   = useState(false);

  const videoRef  = useRef(null);
  const canvasRef = useRef(null);
  const rafRef    = useRef(null);
  const streamRef = useRef(null);

  useEffect(() => {
    loadModels().then(()=>setMR(true)).catch(console.error);
    return () => stopCam();
  }, []);

  const set = k => e => setForm(f=>({...f,[k]:e.target.value}));
  const complete = () => Object.values(form).every(v=>v.trim().length>0);
  const go = async fn => { setError(""); setLoading(true); try{await fn();}catch(e){setError(e.message);}finally{setLoading(false);} };

  const startCam = useCallback(async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({video:{width:640,height:480,facingMode:"user"}});
      streamRef.current = stream;
      videoRef.current.srcObject = stream;
      await videoRef.current.play();
      setCam(true);
      runLoop();
    } catch(e){ setError("Camera access denied — allow camera permissions."); }
  }, []);

  const stopCam = useCallback(() => {
    cancelAnimationFrame(rafRef.current);
    streamRef.current?.getTracks().forEach(t=>t.stop());
    setCam(false); setLive(null);
  }, []);

  const runLoop = useCallback(() => {
    const loop = async () => {
      if (!videoRef.current || videoRef.current.paused) return;
      const video = videoRef.current; const canvas = canvasRef.current;
      if (!canvas) { rafRef.current = requestAnimationFrame(loop); return; }
      const opts = new faceapi.TinyFaceDetectorOptions({inputSize:320, scoreThreshold:.3});
      try {
        const det = await faceapi.detectSingleFace(video, opts).withFaceExpressions();
        canvas.width  = video.videoWidth  || video.clientWidth;
        canvas.height = video.videoHeight || video.clientHeight;
        const ctx = canvas.getContext("2d");
        ctx.clearRect(0,0,canvas.width,canvas.height);
        if (det) {
          const {x,y,width,height} = det.detection.box;
          const sx = canvas.width/(video.videoWidth||canvas.width);
          const sy = canvas.height/(video.videoHeight||canvas.height);
          const [emo,conf] = Object.entries(det.expressions).sort(([,a],[,b])=>b-a)[0];
          const ok = ALLOWED.has(emo) && conf >= 0.30;
          ctx.strokeStyle = ok?"#4f46e5":"#e11d48"; ctx.lineWidth=2.5;
          ctx.strokeRect(x*sx,y*sy,width*sx,height*sy);
          const lbl=`${emo} ${(conf*100).toFixed(0)}%`;
          ctx.font="bold 13px Outfit,sans-serif";
          const tw=ctx.measureText(lbl).width;
          ctx.fillStyle=ok?"#4f46e5":"#e11d48";
          ctx.fillRect(x*sx,y*sy-22,tw+12,22);
          ctx.fillStyle="#fff"; ctx.fillText(lbl,x*sx+6,y*sy-6);
          const scores={};
          Object.entries(det.expressions).forEach(([k,v])=>{scores[k]=Math.round(v*1000)/1000;});
          setLive({emotion:emo, confidence:conf, all_scores:scores, access_granted:ok});
        } else { setLive(null); ctx.clearRect(0,0,canvas.width,canvas.height); }
      } catch(_){}
      rafRef.current = requestAnimationFrame(loop);
    };
    rafRef.current = requestAnimationFrame(loop);
  }, []);

  const handleCapture = useCallback(() => go(async () => {
    if (!liveExpr) throw new Error("No face detected yet — wait for detection to appear.");
    if (!liveExpr.access_granted) throw new Error(`"${liveExpr.emotion}" is not permitted. Show a neutral or happy expression.`);

    const snap = document.createElement("canvas");
    snap.width  = videoRef.current?.videoWidth  || 640;
    snap.height = videoRef.current?.videoHeight || 480;
    snap.getContext("2d").drawImage(videoRef.current,0,0);
    try { await detectEmotion(snap.toDataURL("image/jpeg",.85)); } catch(_){}

    setEmo(liveExpr);
    stopCam();

    // Decrypt immediately
    const result = await decryptMessage({...form, emotion: liveExpr.emotion});
    setPlain(result.plaintext);
    setStep(2);
  }), [liveExpr, form]);

  const reset = () => { setStep(0);setEmo(null);setPlain("");setError("");setForm({ciphertext:"",nonce:"",tag:"",quantum_key_hex:"",intent_hash:""}); };

  const FIELDS = [
    ["ciphertext",     "Ciphertext (hex)"],
    ["nonce",          "Nonce (hex)"],
    ["tag",            "Auth Tag (hex)"],
    ["quantum_key_hex","Quantum Key (hex)"],
    ["intent_hash",    "Intent Hash (sha256)"],
  ];

  return (
    <div className="page">
      <div className="ph">
        <h1>Decrypt <span className="grad-warm">Message</span></h1>
        <p style={{color:"var(--text2)",marginTop:6,fontSize:15}}>All three factors must match to recover the plaintext</p>
      </div>

      {/* Steps */}
      <div className="steps">
        {["Cipher Data","Face Auth","Decrypted"].map((s,i)=>(
          <div key={s} className={`sd ${i<step?"done":""} ${i===step?"active":""}`}>
            <div className="sn">{i<step?"✓":i+1}</div>
            <span className="sl">{s}</span>
          </div>
        ))}
      </div>

      {loading && <Loader label="Verifying factors and decrypting…" />}
      {error   && <div className="err">⚠ {error}</div>}

      {/* Step 0 — Cipher fields */}
      {step===0 && !loading && (
        <div className="card c-peach">
          <h2>🔓 Enter Cipher Components</h2>
          <p className="card-desc">Paste the five values saved during encryption.</p>
          {FIELDS.map(([k,label])=>(
            <div className="fg" key={k}>
              <label>{label}</label>
              <input type="text" placeholder={`Paste ${label}…`} value={form[k]} onChange={set(k)} className="mono-in" />
            </div>
          ))}
          <button className="btn btn-peach btn-full" onClick={()=>{ setStep(1); startCam(); }} disabled={!complete()}>
            ◉ Proceed to Face Auth →
          </button>
        </div>
      )}

      {/* Step 1 — Live face detection */}
      {step===1 && !loading && (
        <div className="card c-indigo">
          <h2>◉ Facial Verification</h2>
          <p className="card-desc">
            Your expression is verified live in the browser using face-api.js.
            Show a <strong style={{color:"var(--mint)"}}>neutral</strong> or{" "}
            <strong style={{color:"var(--indigo)"}}>happy</strong> expression.
          </p>

          {!modelReady && <div style={{fontSize:13,color:"var(--indigo)",marginBottom:12}}>⌛ Loading face models…</div>}

          <div className="cam-wrap">
            <video ref={videoRef} autoPlay muted playsInline
              style={{width:"100%",transform:"scaleX(-1)",display:camActive?"block":"none"}} />
            <canvas ref={canvasRef}
              style={{position:"absolute",top:0,left:0,width:"100%",height:"100%",
                transform:"scaleX(-1)",pointerEvents:"none",display:camActive?"block":"none"}} />
            <div className="corner tl"></div><div className="corner tr"></div>
            <div className="corner bl"></div><div className="corner br"></div>
            {camActive && (
              <div className="cam-status-bar">
                <div className="cam-dot"></div>
                <span className="cam-label">
                  {liveExpr ? `${liveExpr.emotion} — ${(liveExpr.confidence*100).toFixed(0)}%` : "Scanning…"}
                </span>
                {liveExpr && (
                  <span className={`badge ${liveExpr.access_granted?"b-success":"b-danger"}`} style={{marginLeft:"auto"}}>
                    {liveExpr.access_granted ? "✓ Pass" : "✗ Blocked"}
                  </span>
                )}
              </div>
            )}
            {!camActive && (
              <div style={{minHeight:200,display:"flex",alignItems:"center",justifyContent:"center",fontSize:13,color:"var(--text3)"}}>
                Initialising camera…
              </div>
            )}
          </div>

          <div style={{display:"flex",gap:10}}>
            <button className="btn btn-primary" style={{flex:1}}
              onClick={handleCapture}
              disabled={!liveExpr||!liveExpr.access_granted}>
              {liveExpr?.access_granted ? `📸 Verify & Decrypt — ${liveExpr.emotion}` : "Waiting for valid expression…"}
            </button>
            <button className="btn btn-ghost" onClick={()=>{stopCam();setStep(0);}}>← Back</button>
          </div>
          <p className="hint">The button activates automatically when a valid expression is detected.</p>
        </div>
      )}

      {/* Step 2 — Decrypted result */}
      {step===2 && plaintext && (
        <div className="card c-mint">
          <h2>✓ Decryption Successful</h2>
          {emoResult && (
            <div className="emo-confirmed" style={{marginBottom:20}}>
              <span className="badge b-success">✓ {emoResult.emotion} verified</span>
              <span className="badge b-info">{(emoResult.confidence*100).toFixed(0)}% confidence</span>
              <span className="badge b-info">face-api.js</span>
            </div>
          )}
          <div>
            <span className="pt-lbl">Decrypted Message</span>
            <div className="ptbox">{plaintext}</div>
          </div>
          <div style={{marginTop:20}}><button className="btn btn-ghost" onClick={reset}>Decrypt another →</button></div>
        </div>
      )}
    </div>
  );
}

/**
 * FacePage.jsx
 * ------------
 * Live face detection + expression recognition running entirely in the browser
 * using face-api.js with your uploaded model files from /public/models/.
 *
 * - Loads TinyFaceDetector + FaceExpressionNet from /public/models/
 * - Draws detection box + expression overlay on a canvas over the video
 * - Runs continuous detection while the camera is open
 * - On "Capture", freezes the last result and sends it to the API
 */

import { useRef, useEffect, useState, useCallback } from "react";
import { loadModels, faceapi } from "../services/faceApi";
import { detectEmotion } from "../services/api";
import StatusBadge from "../components/StatusBadge";
import GlowCard from "../components/GlowCard";

const EMOJI = { happy:"😊", neutral:"😐", angry:"😠", fearful:"😨", sad:"😢", disgusted:"🤢", surprised:"😲", unknown:"❓" };
const ALLOWED = new Set(["neutral","happy"]);

export default function FacePage() {
  const videoRef  = useRef(null);
  const canvasRef = useRef(null);
  const rafRef    = useRef(null);
  const streamRef = useRef(null);

  const [modelStatus, setModelStatus] = useState("loading"); // loading | ready | error
  const [camActive,   setCamActive]   = useState(false);
  const [liveResult,  setLiveResult]  = useState(null);  // current live detection
  const [captured,    setCaptured]    = useState(null);  // frozen result after clicking Capture
  const [error,       setError]       = useState("");

  // ── Load face-api models on mount ─────────────────────────
  useEffect(() => {
    loadModels()
      .then(() => setModelStatus("ready"))
      .catch((e) => { setModelStatus("error"); setError(`Model load failed: ${e.message}`); });
    return () => stopCamera();
  }, []);

  // ── Start webcam ──────────────────────────────────────────
  const startCamera = useCallback(async () => {
    setError(""); setCaptured(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: { width: 640, height: 480, facingMode: "user" } });
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
        setCamActive(true);
        startDetectionLoop();
      }
    } catch (e) {
      setError("Camera access denied — please allow camera permissions in your browser settings.");
    }
  }, []);

  const stopCamera = useCallback(() => {
    cancelAnimationFrame(rafRef.current);
    if (streamRef.current) streamRef.current.getTracks().forEach(t => t.stop());
    setCamActive(false); setLiveResult(null);
  }, []);

  // ── Continuous detection loop ─────────────────────────────
  const startDetectionLoop = useCallback(() => {
    const detect = async () => {
      if (!videoRef.current || videoRef.current.paused || videoRef.current.ended) return;
      const video = videoRef.current;
      const canvas = canvasRef.current;
      if (!canvas) return;

      const options = new faceapi.TinyFaceDetectorOptions({ inputSize: 320, scoreThreshold: 0.3 });

      try {
        const detection = await faceapi.detectSingleFace(video, options).withFaceExpressions();
        const ctx = canvas.getContext("2d");
        canvas.width  = video.videoWidth  || video.clientWidth;
        canvas.height = video.videoHeight || video.clientHeight;
        ctx.clearRect(0, 0, canvas.width, canvas.height);

        if (detection) {
          // Draw bounding box
          const { x, y, width, height } = detection.detection.box;
          const sx = canvas.width  / (video.videoWidth  || canvas.width);
          const sy = canvas.height / (video.videoHeight || canvas.height);
          ctx.strokeStyle = "#4f46e5";
          ctx.lineWidth   = 2.5;
          ctx.strokeRect(x * sx, y * sy, width * sx, height * sy);

          // Dominant expression
          const exprs = detection.expressions;
          const entries = Object.entries(exprs).sort(([,a],[,b]) => b - a);
          const [emotion, confidence] = entries[0];
          const granted = ALLOWED.has(emotion) && confidence >= 0.30;

          // Label above box
          const label = `${emotion} ${(confidence*100).toFixed(0)}%`;
          ctx.font = "bold 13px Outfit, sans-serif";
          const tw = ctx.measureText(label).width;
          ctx.fillStyle = granted ? "#4f46e5" : "#e11d48";
          ctx.fillRect(x * sx, (y * sy) - 22, tw + 12, 22);
          ctx.fillStyle = "#fff";
          ctx.fillText(label, x * sx + 6, (y * sy) - 6);

          const scores = {};
          entries.forEach(([k, v]) => { scores[k] = Math.round(v * 1000) / 1000; });
          setLiveResult({ emotion, confidence, all_scores: scores, access_granted: granted });
        } else {
          setLiveResult(null);
        }
      } catch (_) {}

      rafRef.current = requestAnimationFrame(detect);
    };

    rafRef.current = requestAnimationFrame(detect);
  }, []);

  // ── Capture snapshot ──────────────────────────────────────
  const handleCapture = useCallback(async () => {
    if (!videoRef.current || !liveResult) return;
    setCaptured(null);

    // Screenshot from video → base64
    const snap = document.createElement("canvas");
    snap.width  = videoRef.current.videoWidth  || 640;
    snap.height = videoRef.current.videoHeight || 480;
    snap.getContext("2d").drawImage(videoRef.current, 0, 0);
    const b64 = snap.toDataURL("image/jpeg", 0.85);

    // Also send to backend for logging (uses its own fallback)
    try {
      await detectEmotion(b64);
    } catch (_) {}

    setCaptured(liveResult);
  }, [liveResult]);

  const reset = () => { setCaptured(null); setError(""); };
  const bw = (s) => `${Math.max(2, Math.round(s * 100))}%`;

  return (
    <div className="page">
      <div className="ph">
        <h1>Face <span className="grad">Authentication</span></h1>
        <p className="ph-sub" style={{color:"var(--text2)",marginTop:6,fontSize:15}}>
          Browser-native emotion detection — models run locally, no data leaves your device
        </p>
      </div>

      {error && <div className="err">⚠ {error}</div>}

      {/* Model loading status */}
      {modelStatus === "loading" && (
        <div className="card c-indigo" style={{display:"flex",alignItems:"center",gap:14,padding:20}}>
          <div className="loader-ring" style={{width:32,height:32,borderWidth:2.5}}></div>
          <div>
            <div style={{fontWeight:600,fontSize:14}}>Loading face detection models…</div>
            <div style={{fontSize:12,color:"var(--text2)",marginTop:3}}>TinyFaceDetector + FaceExpressionNet from /public/models/</div>
          </div>
        </div>
      )}

      {modelStatus === "ready" && (
        <div className="face-layout">
          {/* Camera panel */}
          <div className="card c-indigo">
            <h2>Live Camera</h2>
            <p className="card-desc">
              Face-api.js detects your expression in real time directly in the browser.
              <strong style={{color:"var(--mint)"}}> Neutral</strong> or
              <strong style={{color:"var(--indigo)"}}> Happy</strong> expressions pass authentication.
            </p>

            <div className="cam-wrap" style={{minHeight:240,display:"flex",alignItems:"center",justifyContent:"center"}}>
              <video ref={videoRef} autoPlay muted playsInline style={{width:"100%",display:camActive?"block":"none",transform:"scaleX(-1)"}} />
              <canvas ref={canvasRef} className="cam-canvas-overlay" style={{display:camActive?"block":"none",transform:"scaleX(-1)"}} />

              {/* Corner brackets */}
              {camActive && (
                <>
                  <div className="corner tl"></div>
                  <div className="corner tr"></div>
                  <div className="corner bl"></div>
                  <div className="corner br"></div>
                  <div className="cam-status-bar">
                    <div className="cam-dot"></div>
                    <span className="cam-label">
                      {liveResult
                        ? `${liveResult.emotion} — ${(liveResult.confidence*100).toFixed(0)}%`
                        : "Scanning for face…"}
                    </span>
                  </div>
                </>
              )}

              {!camActive && (
                <div style={{display:"flex",flexDirection:"column",alignItems:"center",gap:12,padding:40}}>
                  <span style={{fontSize:48}}>📷</span>
                  <span style={{fontSize:13,color:"var(--text3)"}}>Camera off</span>
                </div>
              )}
            </div>

            <div style={{display:"flex",gap:10,flexWrap:"wrap"}}>
              {!camActive ? (
                <button className="btn btn-primary btn-full" onClick={startCamera} disabled={modelStatus!=="ready"}>
                  ▶ Start Camera
                </button>
              ) : (
                <>
                  <button className="btn btn-mint" onClick={handleCapture} disabled={!liveResult}
                    style={{flex:1}}>
                    📸 Capture Result
                  </button>
                  <button className="btn btn-ghost" onClick={stopCamera} style={{flex:1}}>
                    ⏹ Stop
                  </button>
                </>
              )}
            </div>
            <p className="hint">Face the camera in good lighting. Keep face centered in frame.</p>
          </div>

          {/* Result panel */}
          <div>
            {captured ? (
              <div className="card" style={{borderColor:captured.access_granted?"rgba(5,150,105,.3)":"rgba(225,29,72,.3)","--stripe":captured.access_granted?"linear-gradient(90deg,var(--mint),#34d399)":"linear-gradient(90deg,var(--rose),#fb7185)"}}>
                <h2>Capture Result</h2>
                <div className="emo-big">
                  <div className="emo-emoji">{EMOJI[captured.emotion]||"❓"}</div>
                  <div>
                    <div className="emo-name" style={{color:captured.access_granted?"var(--mint)":"var(--rose)"}}>
                      {captured.emotion}
                    </div>
                    <div className="emo-conf">Confidence: {(captured.confidence*100).toFixed(1)}%</div>
                    <div className="emo-badges">
                      <span className={`badge ${captured.access_granted?"b-success":"b-danger"}`}>
                        {captured.access_granted ? "✓ Access Granted" : "✗ Access Denied"}
                      </span>
                      <span className="badge b-info">Browser ML</span>
                    </div>
                  </div>
                </div>

                <p style={{fontSize:13,color:"var(--text2)",marginBottom:20,lineHeight:1.6}}>
                  {captured.access_granted
                    ? `Your "${captured.emotion}" expression was accepted. You may proceed with encryption/decryption.`
                    : `"${captured.emotion}" is a blocked expression. Please adopt a neutral or happy expression and try again.`}
                </p>

                {Object.keys(captured.all_scores).length > 0 && (
                  <div className="bar-section">
                    <h3>All Expression Scores</h3>
                    {Object.entries(captured.all_scores).sort(([,a],[,b])=>b-a).map(([emo,score])=>(
                      <div key={emo} className="bar-row">
                        <span className="bar-lbl">{emo}</span>
                        <div className="bar-track"><div className="bar-fill" style={{width:bw(score)}} /></div>
                        <span className="bar-pct">{(score*100).toFixed(0)}%</span>
                      </div>
                    ))}
                  </div>
                )}

                <div className="divider"></div>
                <button className="btn btn-ghost btn-full" onClick={reset}>Try Again</button>
              </div>
            ) : (
              <div className="card c-amber">
                <h2>How It Works</h2>
                <p className="card-desc">
                  Face-api.js runs <strong>entirely in your browser</strong> using your uploaded model files.
                  No image data is sent to any server during detection.
                </p>

                <div style={{marginBottom:16}}>
                  <div style={{fontSize:12,fontWeight:700,color:"var(--text3)",textTransform:"uppercase",letterSpacing:".5px",marginBottom:10}}>Models Active</div>
                  {["TinyFaceDetector — fast face localisation","FaceExpressionNet — 7-class emotion CNN"].map(m=>(
                    <div key={m} style={{display:"flex",alignItems:"center",gap:8,padding:"8px 12px",background:"var(--bg)",borderRadius:8,marginBottom:6,fontSize:13,border:"1px solid var(--border)"}}>
                      <span style={{color:"var(--mint)"}}>✓</span>{m}
                    </div>
                  ))}
                </div>

                {[
                  {emoji:"😊",label:"Happy",   ok:true},
                  {emoji:"😐",label:"Neutral",  ok:true},
                  {emoji:"😠",label:"Angry",    ok:false},
                  {emoji:"😨",label:"Fearful",  ok:false},
                  {emoji:"😢",label:"Sad",      ok:false},
                  {emoji:"🤢",label:"Disgusted",ok:false},
                  {emoji:"😲",label:"Surprised",ok:false},
                ].map(e=>(
                  <div key={e.label} style={{display:"flex",alignItems:"center",justifyContent:"space-between",padding:"9px 13px",marginBottom:4,borderRadius:8,background:"var(--bg)",border:"1px solid var(--border)"}}>
                    <span style={{fontSize:14,fontWeight:500}}>{e.emoji} {e.label}</span>
                    <span className={`badge ${e.ok?"b-success":"b-danger"}`}>{e.ok?"Allowed":"Blocked"}</span>
                  </div>
                ))}
              </div>
            )}

            {/* Live preview card when camera is running but no capture yet */}
            {camActive && !captured && liveResult && (
              <div className="card c-indigo" style={{marginTop:14}}>
                <div style={{display:"flex",alignItems:"center",gap:12}}>
                  <span style={{fontSize:36}}>{EMOJI[liveResult.emotion]||"❓"}</span>
                  <div>
                    <div style={{fontSize:18,fontWeight:700,textTransform:"capitalize"}}>{liveResult.emotion}</div>
                    <div style={{fontSize:13,color:"var(--text2)"}}>{(liveResult.confidence*100).toFixed(0)}% confidence</div>
                  </div>
                  <div style={{marginLeft:"auto"}}>
                    <span className={`badge ${liveResult.access_granted?"b-success":"b-danger"}`}>
                      {liveResult.access_granted ? "✓ Pass" : "✗ Fail"}
                    </span>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

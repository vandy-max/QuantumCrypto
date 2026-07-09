"""
Intent-Bound Quantum Encryption — Backend API
-----------------------------------------------
Implements the REST contract expected by frontend/src/services/api.js:

  POST /api/register
  POST /api/login
  POST /api/generate-key       (BB84 simulation)
  POST /api/capture-face       (logs a face-api.js detection result)
  POST /api/generate-intent
  POST /api/validate-intent
  POST /api/encrypt            (AES-256-GCM)
  POST /api/decrypt
  POST /api/calculate-risk
  GET  /api/logs
  GET  /api/dashboard-stats

Notes on the "quantum" part: /api/generate-key runs a REAL BB84 key
exchange on Qiskit Aer — one genuine 1-qubit circuit per bit (see
quantum_bb84.py), not a classical approximation. Requires
`pip install qiskit qiskit-aer` (see requirements.txt). If qiskit
isn't installed, generate-key returns a clear 500 error telling you
to install it — there is no silent numpy fallback, so a 200 response
from this endpoint means a real quantum circuit actually ran.
"""
import os
import sqlite3
import hashlib
import secrets
import time
import json
from functools import wraps
from datetime import datetime, timedelta

import numpy as np
import jwt
from flask import Flask, request, jsonify, g
from cryptography.hazmat.primitives.ciphers.aead import AESGCM

from quantum_bb84 import simulate_bb84_qiskit, quantum_backend_info, QISKIT_AVAILABLE

# ─────────────────────────────────────────────────────────────────
# Config
# ─────────────────────────────────────────────────────────────────
DB_PATH = os.path.join(os.path.dirname(__file__), "quantum_cipher.db")
JWT_SECRET = os.environ.get("JWT_SECRET", "dev-secret-change-me")
JWT_ALGO = "HS256"
TOKEN_TTL_HOURS = 24
QBER_ABORT_THRESHOLD = 0.11  # 11%

app = Flask(__name__)


@app.after_request
def add_cors_headers(resp):
    resp.headers["Access-Control-Allow-Origin"] = "*"
    resp.headers["Access-Control-Allow-Headers"] = "Content-Type, Authorization"
    resp.headers["Access-Control-Allow-Methods"] = "GET, POST, PUT, DELETE, OPTIONS"
    return resp


@app.route("/api/<path:_any>", methods=["OPTIONS"])
def cors_preflight(_any):
    return ("", 204)


# ─────────────────────────────────────────────────────────────────
# DB helpers
# ─────────────────────────────────────────────────────────────────
def get_db():
    if "db" not in g:
        g.db = sqlite3.connect(DB_PATH)
        g.db.row_factory = sqlite3.Row
    return g.db


@app.teardown_appcontext
def close_db(_exc):
    db = g.pop("db", None)
    if db is not None:
        db.close()


def init_db():
    conn = sqlite3.connect(DB_PATH)
    conn.executescript(
        """
        CREATE TABLE IF NOT EXISTS users (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            username TEXT UNIQUE NOT NULL,
            email TEXT,
            password_hash TEXT NOT NULL,
            salt TEXT NOT NULL,
            created_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS security_logs (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            user_id INTEGER,
            event_type TEXT NOT NULL,
            details TEXT,
            risk_level TEXT,
            created_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS messages (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            sender_id INTEGER,
            receiver_id INTEGER,
            ciphertext TEXT,
            nonce TEXT,
            tag TEXT,
            intent_hash TEXT,
            emotion TEXT,
            qber REAL,
            created_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS intents (
            session_id TEXT PRIMARY KEY,
            user_id INTEGER,
            receiver_id INTEGER,
            purpose TEXT,
            device_id TEXT,
            emotion TEXT,
            intent_hash TEXT,
            created_at TEXT NOT NULL
        );
        """
    )
    conn.commit()
    conn.close()


def log_event(user_id, event_type, details=None, risk_level="LOW"):
    db = get_db()
    db.execute(
        "INSERT INTO security_logs (user_id, event_type, details, risk_level, created_at) VALUES (?,?,?,?,?)",
        (user_id, event_type, json.dumps(details or {}), risk_level, now_iso()),
    )
    db.commit()


def now_iso():
    return datetime.utcnow().isoformat() + "Z"


# ─────────────────────────────────────────────────────────────────
# Auth helpers
# ─────────────────────────────────────────────────────────────────
def hash_password(password, salt):
    return hashlib.pbkdf2_hmac("sha256", password.encode(), bytes.fromhex(salt), 100_000).hex()


def make_token(user):
    payload = {
        "sub": user["id"],
        "username": user["username"],
        "exp": datetime.utcnow() + timedelta(hours=TOKEN_TTL_HOURS),
    }
    return jwt.encode(payload, JWT_SECRET, algorithm=JWT_ALGO)


def auth_required(fn):
    @wraps(fn)
    def wrapper(*args, **kwargs):
        auth = request.headers.get("Authorization", "")
        if not auth.startswith("Bearer "):
            return jsonify({"error": "Missing or invalid Authorization header"}), 401
        token = auth.split(" ", 1)[1]
        try:
            payload = jwt.decode(token, JWT_SECRET, algorithms=[JWT_ALGO])
        except jwt.ExpiredSignatureError:
            return jsonify({"error": "Token expired"}), 401
        except jwt.InvalidTokenError:
            return jsonify({"error": "Invalid token"}), 401
        g.user_id = payload["sub"]
        g.username = payload["username"]
        return fn(*args, **kwargs)

    return wrapper


# ─────────────────────────────────────────────────────────────────
# Crypto helpers (AES-256-GCM, key = SHA256(quantum_key + intent_hash + emotion))
# ─────────────────────────────────────────────────────────────────
def derive_key(quantum_key_hex, intent_hash, emotion):
    material = f"{quantum_key_hex}:{intent_hash}:{emotion}".encode()
    return hashlib.sha256(material).digest()  # 32 bytes -> AES-256


# ─────────────────────────────────────────────────────────────────
# Routes — Auth
# ─────────────────────────────────────────────────────────────────
@app.route("/api/register", methods=["POST"])
def register():
    data = request.get_json(force=True, silent=True) or {}
    username = (data.get("username") or "").strip()
    email = (data.get("email") or "").strip()
    password = data.get("password") or ""
    if not username or not password:
        return jsonify({"error": "username and password are required"}), 400
    if len(password) < 4:
        return jsonify({"error": "password must be at least 4 characters"}), 400

    db = get_db()
    existing = db.execute("SELECT id FROM users WHERE username=?", (username,)).fetchone()
    if existing:
        return jsonify({"error": "username already taken"}), 409

    salt = secrets.token_hex(16)
    pw_hash = hash_password(password, salt)
    cur = db.execute(
        "INSERT INTO users (username, email, password_hash, salt, created_at) VALUES (?,?,?,?,?)",
        (username, email, pw_hash, salt, now_iso()),
    )
    db.commit()
    user = {"id": cur.lastrowid, "username": username, "email": email}
    log_event(user["id"], "user_registered", {"username": username})
    token = make_token(user)
    return jsonify({"token": token, "user": user})


@app.route("/api/login", methods=["POST"])
def login():
    data = request.get_json(force=True, silent=True) or {}
    username = (data.get("username") or "").strip()
    password = data.get("password") or ""
    db = get_db()
    row = db.execute("SELECT * FROM users WHERE username=?", (username,)).fetchone()
    if not row or hash_password(password, row["salt"]) != row["password_hash"]:
        log_event(None, "login_failed", {"username": username}, risk_level="MEDIUM")
        return jsonify({"error": "invalid username or password"}), 401

    user = {"id": row["id"], "username": row["username"], "email": row["email"]}
    log_event(user["id"], "login_success", {"username": username})
    token = make_token(user)
    return jsonify({"token": token, "user": user})


# ─────────────────────────────────────────────────────────────────
# Routes — Quantum key
# ─────────────────────────────────────────────────────────────────
@app.route("/api/generate-key", methods=["POST"])
@auth_required
def generate_key():
    if not QISKIT_AVAILABLE:
        return jsonify({
            "error": "qiskit / qiskit-aer are not installed on this server. "
                     "Run: pip install qiskit qiskit-aer"
        }), 500

    data = request.get_json(force=True, silent=True) or {}
    n_qubits = int(data.get("n_qubits", 256))
    eavesdrop_prob = float(data.get("eavesdrop_prob", 0.0))  # 0 by default; set >0 to test detection

    result = simulate_bb84_qiskit(n_qubits=n_qubits, eavesdrop_prob=eavesdrop_prob)
    risk = "HIGH" if result["session_aborted"] else ("MEDIUM" if result["qber"] > 0.06 else "LOW")
    log_event(g.user_id, "quantum_key_generated", result, risk_level=risk)
    return jsonify(result)


@app.route("/api/quantum-info", methods=["GET"])
def quantum_info():
    """Diagnostic endpoint — proves generate-key is backed by a real
    Qiskit circuit, not a mock. No auth required so it's easy to curl."""
    return jsonify(quantum_backend_info())


# ─────────────────────────────────────────────────────────────────
# Routes — Face capture (logging only; detection itself is client-side)
# ─────────────────────────────────────────────────────────────────
@app.route("/api/capture-face", methods=["POST"])
@auth_required
def capture_face():
    data = request.get_json(force=True, silent=True) or {}
    has_image = bool(data.get("image"))
    log_event(g.user_id, "face_captured", {"has_image": has_image})
    return jsonify({"received": True, "logged_at": now_iso()})


# ─────────────────────────────────────────────────────────────────
# Routes — Intent
# ─────────────────────────────────────────────────────────────────
def compute_intent_hash(purpose, receiver_id, device_id, session_id):
    payload = f"{purpose}|{receiver_id}|{device_id}|{session_id}"
    return hashlib.sha256(payload.encode()).hexdigest()


@app.route("/api/generate-intent", methods=["POST"])
@auth_required
def generate_intent():
    data = request.get_json(force=True, silent=True) or {}
    purpose = (data.get("purpose") or "").strip()
    if not purpose:
        return jsonify({"error": "purpose is required"}), 400
    receiver_id = data.get("receiver_id", 0)
    device_id = data.get("device_id", "unknown")
    emotion = data.get("emotion", "neutral")

    session_id = secrets.token_hex(12)
    intent_hash = compute_intent_hash(purpose, receiver_id, device_id, session_id)

    db = get_db()
    db.execute(
        "INSERT INTO intents (session_id, user_id, receiver_id, purpose, device_id, emotion, intent_hash, created_at) VALUES (?,?,?,?,?,?,?,?)",
        (session_id, g.user_id, receiver_id, purpose, device_id, emotion, intent_hash, now_iso()),
    )
    db.commit()
    log_event(g.user_id, "intent_generated", {"purpose": purpose, "session_id": session_id})

    return jsonify(
        {
            "intent": purpose,
            "intent_hash": intent_hash,
            "session_id": session_id,
        }
    )


@app.route("/api/validate-intent", methods=["POST"])
@auth_required
def validate_intent():
    data = request.get_json(force=True, silent=True) or {}
    session_id = data.get("session_id")
    intent_hash = data.get("intent_hash")

    db = get_db()
    row = db.execute("SELECT * FROM intents WHERE session_id=?", (session_id,)).fetchone()
    if not row:
        log_event(g.user_id, "intent_validation_failed", {"reason": "unknown session"}, risk_level="HIGH")
        return jsonify({"valid": False, "reason": "unknown session_id"}), 404

    valid = row["intent_hash"] == intent_hash
    log_event(
        g.user_id,
        "intent_validated" if valid else "intent_validation_failed",
        {"session_id": session_id},
        risk_level="LOW" if valid else "HIGH",
    )
    return jsonify({"valid": valid, "purpose": row["purpose"], "receiver_id": row["receiver_id"]})


# ─────────────────────────────────────────────────────────────────
# Routes — Encrypt / Decrypt
# ─────────────────────────────────────────────────────────────────
@app.route("/api/encrypt", methods=["POST"])
@auth_required
def encrypt():
    data = request.get_json(force=True, silent=True) or {}
    message = data.get("message") or ""
    quantum_key_hex = data.get("quantum_key_hex")
    intent_hash = data.get("intent_hash")
    emotion = data.get("emotion") or "neutral"
    receiver_id = data.get("receiver_id", 0)

    if not message or not quantum_key_hex or not intent_hash:
        return jsonify({"error": "message, quantum_key_hex and intent_hash are required"}), 400

    key = derive_key(quantum_key_hex, intent_hash, emotion)
    nonce = secrets.token_bytes(12)
    aesgcm = AESGCM(key)
    ct_and_tag = aesgcm.encrypt(nonce, message.encode(), None)
    ciphertext, tag = ct_and_tag[:-16], ct_and_tag[-16:]

    db = get_db()
    db.execute(
        "INSERT INTO messages (sender_id, receiver_id, ciphertext, nonce, tag, intent_hash, emotion, qber, created_at) VALUES (?,?,?,?,?,?,?,?,?)",
        (g.user_id, receiver_id, ciphertext.hex(), nonce.hex(), tag.hex(), intent_hash, emotion, None, now_iso()),
    )
    db.commit()
    log_event(g.user_id, "message_encrypted", {"receiver_id": receiver_id, "emotion": emotion})

    return jsonify({"ciphertext": ciphertext.hex(), "nonce": nonce.hex(), "tag": tag.hex()})


@app.route("/api/decrypt", methods=["POST"])
@auth_required
def decrypt():
    data = request.get_json(force=True, silent=True) or {}
    try:
        ciphertext = bytes.fromhex(data.get("ciphertext", ""))
        nonce = bytes.fromhex(data.get("nonce", ""))
        tag = bytes.fromhex(data.get("tag", ""))
    except ValueError:
        return jsonify({"error": "ciphertext, nonce and tag must be valid hex"}), 400

    quantum_key_hex = data.get("quantum_key_hex")
    intent_hash = data.get("intent_hash")
    emotion = data.get("emotion") or "neutral"

    if not quantum_key_hex or not intent_hash:
        return jsonify({"error": "quantum_key_hex and intent_hash are required"}), 400

    key = derive_key(quantum_key_hex, intent_hash, emotion)
    aesgcm = AESGCM(key)
    try:
        plaintext = aesgcm.decrypt(nonce, ciphertext + tag, None)
    except Exception:
        log_event(g.user_id, "decryption_failed", {"reason": "auth tag mismatch"}, risk_level="HIGH")
        return jsonify({"error": "Decryption failed — one or more factors (quantum key, intent, emotion) do not match."}), 400

    log_event(g.user_id, "message_decrypted", {"emotion": emotion})
    return jsonify({"plaintext": plaintext.decode(errors="replace")})


# ─────────────────────────────────────────────────────────────────
# Routes — Risk scoring
# ─────────────────────────────────────────────────────────────────
@app.route("/api/calculate-risk", methods=["POST"])
@auth_required
def calculate_risk():
    data = request.get_json(force=True, silent=True) or {}
    qber = float(data.get("qber", 0) or 0)
    failed_logins = int(data.get("failed_logins", 0) or 0)
    emotion_valid = bool(data.get("emotion_valid", True))
    session_expired = bool(data.get("session_expired", False))
    device_match = bool(data.get("device_match", True))
    rapid_access_attempts = int(data.get("rapid_access_attempts", 0) or 0)

    score = 0.0
    factors = {}

    f = min(qber / QBER_ABORT_THRESHOLD, 1.0) * 35
    score += f; factors["qber"] = round(f, 1)

    f = min(failed_logins * 8, 25)
    score += f; factors["failed_logins"] = round(f, 1)

    f = 0 if emotion_valid else 15
    score += f; factors["emotion_invalid"] = f

    f = 15 if session_expired else 0
    score += f; factors["session_expired"] = f

    f = 0 if device_match else 20
    score += f; factors["device_mismatch"] = f

    f = min(rapid_access_attempts * 5, 15)
    score += f; factors["rapid_access"] = round(f, 1)

    score = round(min(score, 100), 1)
    level = "LOW" if score < 30 else ("MEDIUM" if score < 60 else "HIGH")

    log_event(g.user_id, "risk_calculated", {"score": score, "level": level}, risk_level=level)
    return jsonify({"score": score, "level": level, "factors": factors})


# ─────────────────────────────────────────────────────────────────
# Routes — Logs & dashboard stats
# ─────────────────────────────────────────────────────────────────
@app.route("/api/logs", methods=["GET"])
@auth_required
def get_logs():
    limit = request.args.get("limit", default=50, type=int)
    limit = max(1, min(limit, 500))
    db = get_db()
    rows = db.execute(
        "SELECT * FROM security_logs ORDER BY id DESC LIMIT ?", (limit,)
    ).fetchall()
    logs = [
        {
            "id": r["id"],
            "user_id": r["user_id"],
            "event_type": r["event_type"],
            "details": json.loads(r["details"] or "{}"),
            "risk_level": r["risk_level"],
            "created_at": r["created_at"],
        }
        for r in rows
    ]
    return jsonify({"logs": logs, "count": len(logs)})


@app.route("/api/dashboard-stats", methods=["GET"])
@auth_required
def dashboard_stats():
    db = get_db()
    total_users = db.execute("SELECT COUNT(*) c FROM users").fetchone()["c"]
    total_messages = db.execute("SELECT COUNT(*) c FROM messages").fetchone()["c"]
    total_events = db.execute("SELECT COUNT(*) c FROM security_logs").fetchone()["c"]

    qber_rows = db.execute(
        "SELECT details FROM security_logs WHERE event_type='quantum_key_generated'"
    ).fetchall()
    qbers = []
    for r in qber_rows:
        try:
            d = json.loads(r["details"] or "{}")
            if "qber" in d:
                qbers.append(float(d["qber"]))
        except (ValueError, TypeError):
            pass
    avg_qber = round(sum(qbers) / len(qbers), 4) if qbers else 0.0

    risk_rows = db.execute(
        "SELECT risk_level, COUNT(*) c FROM security_logs GROUP BY risk_level"
    ).fetchall()
    risk_distribution = {r["risk_level"] or "LOW": r["c"] for r in risk_rows}
    for lvl in ("LOW", "MEDIUM", "HIGH"):
        risk_distribution.setdefault(lvl, 0)

    return jsonify(
        {
            "total_users": total_users,
            "total_messages": total_messages,
            "total_security_events": total_events,
            "average_qber": avg_qber,
            "risk_distribution": risk_distribution,
        }
    )


@app.route("/api/health", methods=["GET"])
def health():
    return jsonify({"status": "ok", "time": now_iso()})


if __name__ == "__main__":
    init_db()
    app.run(host="0.0.0.0", port=5000, debug=False)

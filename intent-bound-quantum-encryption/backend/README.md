# Backend — Intent-Bound Quantum Encryption

Flask API implementing every endpoint the frontend's `src/services/api.js` calls.

## Run

```bash
cd backend
pip install -r requirements.txt
python3 app.py
```

Server starts on **http://localhost:5000** (the frontend's `vite.config.js` already
proxies `/api` → `http://localhost:5000`, so no `.env` changes are needed).

## What it implements

| Endpoint | Description |
|---|---|
| `POST /api/register`, `/api/login` | Username/password auth, PBKDF2-HMAC-SHA256 hashing, JWT (24h) |
| `POST /api/generate-key` | Simulated BB84 quantum key exchange (numpy) — random bases, sifting, QBER estimate, aborts above 11% |
| `POST /api/capture-face` | Logs a face-api.js detection result sent from the browser (detection itself is client-side) |
| `POST /api/generate-intent`, `/api/validate-intent` | SHA-256 intent hash bound to purpose + receiver + device + session |
| `POST /api/encrypt`, `/api/decrypt` | AES-256-GCM, key = SHA-256(quantum_key + intent_hash + emotion) |
| `POST /api/calculate-risk` | Weighted risk score (QBER, failed logins, emotion validity, session/device checks) |
| `GET /api/logs`, `/api/dashboard-stats` | Security event log + aggregate stats, backed by SQLite |

Data is stored in `backend/quantum_cipher.db` (SQLite, created automatically on first run).

## Real Qiskit quantum backend

`POST /api/generate-key` now runs an actual quantum circuit — see `quantum_bb84.py`.

**How it's implemented:** for every single bit of the key, a real 1-qubit
`QuantumCircuit` is built and executed on Qiskit Aer's `AerSimulator`:

1. **Alice encodes** — applies an `X` gate if her random bit is 1, then an `H` gate
   if her random basis is diagonal (X-basis) instead of rectilinear (Z-basis).
2. **(Optional) Eve intercepts** — if you pass `eavesdrop_prob > 0`, Eve measures the
   qubit in her own random basis (a real quantum measurement — this actually collapses
   the state) and re-sends a freshly prepared qubit encoding what she saw. This is the
   real physical mechanism, not injected classical noise, that produces detectable
   errors when her basis disagrees with Alice's.
3. **Bob measures** — applies `H` first if his random basis is diagonal, then measures.
4. Repeat for all `n_qubits` (default 256) → **256 separate quantum circuits actually
   executed**, one per bit.
5. **Sifting** — classically compare Alice's and Bob's basis choices (never the bits);
   keep only the bits where bases matched.
6. **QBER estimate** — publicly reveal ~20% of the sifted key to measure the error
   rate. Above 11% → abort (this is BB84's actual security check: high QBER = someone
   was listening).
7. The remaining sifted bits are hashed (SHA-256) into a 256-bit AES key.

This is genuinely different from an earlier numpy-only draft: errors now emerge from
real quantum state collapse when Eve is simulated, not from a random-flip probability
injected by hand.

**This requires `qiskit` and `qiskit-aer` to be installed** (`pip install -r
requirements.txt`). I could not install or run these packages myself in the sandbox
I built this in (no internet access there), so **you should verify it on your own
machine** — see "How to verify" below.

## How to verify Qiskit is actually being used

1. **Confirm the packages are installed:**
   ```bash
   pip show qiskit qiskit-aer
   ```

2. **Hit the diagnostic endpoint** (no login needed) — this proves the backend can
   build and inspect a real circuit:
   ```bash
   curl http://localhost:5000/api/quantum-info
   ```
   A working install returns something like:
   ```json
   {
     "qiskit_available": true,
     "qiskit_version": "1.x.x",
     "simulator": "aer_simulator",
     "sample_circuit_diagram": "...ascii circuit diagram..."
   }
   ```
   If qiskit isn't installed, you'll see `{"qiskit_available": false}` instead —
   and `/api/generate-key` will return a `500` with an explicit "install qiskit"
   error rather than silently faking a result.

3. **Call `/api/generate-key` and check `circuits_run`** in the response — with the
   default 256 qubits and no eavesdropper, `circuits_run` will be 256 (one real
   circuit execution per bit). Set `"eavesdrop_prob": 1.0` in the request body and
   you'll see `circuits_run` roughly double (Eve's intercept + Bob's measurement each
   run their own circuit) **and** `qber` jump to roughly 25% — the real, physical
   signature of an intercept-resend attack under BB84, not a hardcoded number:
   ```bash
   curl -X POST http://localhost:5000/api/generate-key \
     -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json" \
     -d '{"n_qubits": 256, "eavesdrop_prob": 1.0}'
   ```

4. **Where it's used in the app:** `backend/app.py`'s `generate_key()` route (bound to
   `POST /api/generate-key`) imports and calls `simulate_bb84_qiskit()` from
   `backend/quantum_bb84.py`. That's the only place quantum code runs — everything
   else (auth, AES-256-GCM encrypt/decrypt, intent hashing, risk scoring) is ordinary
   classical code. In the frontend, this is triggered from `EncryptPage.jsx`'s
   "⬡ Generate Quantum Key" button (Step 1 of the encryption flow).

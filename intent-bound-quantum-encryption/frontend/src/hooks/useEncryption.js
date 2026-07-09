import { useState } from "react";
const INIT = { quantumKey:null, emotion:null, intent:null, intentHash:null, sessionId:null, ciphertext:null, nonce:null, tag:null };
export function useEncryption() {
  const [state, setState] = useState(INIT);
  const setQuantumKey = d => setState(s => ({...s, quantumKey:d.quantum_key_hex}));
  const setEmotion    = d => setState(s => ({...s, emotion:d.emotion}));
  const setIntent     = d => setState(s => ({...s, intent:d.intent, intentHash:d.intent_hash, sessionId:d.session_id}));
  const setEncrypted  = d => setState(s => ({...s, ciphertext:d.ciphertext, nonce:d.nonce, tag:d.tag}));
  const reset = () => setState(INIT);
  return { state, setQuantumKey, setEmotion, setIntent, setEncrypted, reset };
}

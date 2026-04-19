import { useState } from "react";
import { supabase } from "./supabase";

export default function Login() {
  const [email, setEmail] = useState("");
  const [loading, setLoading] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState("");

  const handleLogin = async () => {
    if (!email.trim()) return;
    setLoading(true);
    setError("");
    const { error } = await supabase.auth.signInWithOtp({
      email: email.trim(),
      options: { emailRedirectTo: window.location.origin },
    });
    setLoading(false);
    if (error) {
      setError(error.message);
    } else {
      setSent(true);
    }
  };

  return (
    <div style={S.root}>
      <div style={S.card}>
        <h1 style={S.logo}>panik<span style={S.dot}>.</span></h1>
        <p style={S.tagline}>Multi-university deadline tracker</p>

        {sent ? (
          <div style={S.sentBox}>
            <div style={S.sentIcon}>✉</div>
            <p style={S.sentText}>Check your email</p>
            <p style={S.sentHint}>We sent a login link to <strong>{email}</strong>. Click it and you're in.</p>
            <button style={S.retryBtn} onClick={() => setSent(false)}>Use a different email</button>
          </div>
        ) : (
          <>
            <label style={S.label}>Email</label>
            <input
              style={S.input}
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@university.se"
              onKeyDown={(e) => { if (e.key === "Enter") handleLogin(); }}
              autoFocus
            />
            {error && <p style={S.error}>{error}</p>}
            <button
              style={{ ...S.btn, ...(email.trim() && !loading ? {} : S.btnDisabled) }}
              onClick={handleLogin}
              disabled={!email.trim() || loading}
            >
              {loading ? "Sending..." : "Send magic link"}
            </button>
            <p style={S.hint}>No password needed. We'll email you a login link.</p>
          </>
        )}
      </div>
    </div>
  );
}

const S = {
  root: { fontFamily: "'DM Sans', -apple-system, sans-serif", background: "#121316", color: "#c8ccd2", minHeight: "100vh", display: "flex", alignItems: "center", justifyContent: "center", padding: 20 },
  card: { background: "#1e2026", border: "1px solid #282c33", borderRadius: 14, padding: "40px 28px", width: "100%", maxWidth: 380, textAlign: "center" },
  logo: { fontFamily: "'JetBrains Mono', monospace", fontSize: 28, fontWeight: 600, letterSpacing: "-0.5px", marginBottom: 4 },
  dot: { color: "#c49060", fontWeight: 700 },
  tagline: { fontSize: 13, color: "#5a5f68", marginBottom: 28 },
  label: { display: "block", textAlign: "left", fontSize: 11, color: "#5a5f68", fontWeight: 600, textTransform: "uppercase", letterSpacing: "0.8px", marginBottom: 6 },
  input: { width: "100%", padding: "11px 12px", borderRadius: 8, border: "1px solid #282c33", background: "#121316", color: "#c8ccd2", fontSize: 14, fontFamily: "'DM Sans', sans-serif", outline: "none", boxSizing: "border-box" },
  btn: { width: "100%", marginTop: 14, padding: "12px", borderRadius: 10, border: "none", background: "#c49060", color: "#1a1410", fontSize: 15, fontWeight: 600, fontFamily: "'DM Sans', sans-serif", cursor: "pointer" },
  btnDisabled: { background: "#282c33", color: "#5a5f68", cursor: "not-allowed", opacity: 0.45 },
  hint: { fontSize: 12, color: "#5a5f68", marginTop: 14, lineHeight: 1.4 },
  error: { fontSize: 13, color: "#d07878", marginTop: 8, textAlign: "left" },
  sentBox: { padding: "10px 0" },
  sentIcon: { fontSize: 32, marginBottom: 10 },
  sentText: { fontSize: 17, fontWeight: 600, marginBottom: 6 },
  sentHint: { fontSize: 13, color: "#8a8f98", lineHeight: 1.5, marginBottom: 16 },
  retryBtn: { background: "none", border: "1px solid #282c33", borderRadius: 8, padding: "8px 16px", color: "#8a8f98", fontSize: 13, fontFamily: "'DM Sans', sans-serif", cursor: "pointer" },
};

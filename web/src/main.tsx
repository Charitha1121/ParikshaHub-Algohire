import React from "react";
import ReactDOM from "react-dom/client";

function App() {
  const [role, setRole] = React.useState("CANDIDATE");
  const [applicantId, setApplicantId] = React.useState("CAND-001");
  const [message, setMessage] = React.useState("");
  const registrationUrl = (import.meta as any).env?.VITE_REGISTRATION_URL ?? "http://localhost:3001";
  const allocationUrl = (import.meta as any).env?.VITE_ALLOCATION_URL ?? "http://localhost:3002";
  const scanningUrl = (import.meta as any).env?.VITE_SCANNING_URL ?? "http://localhost:3003";

  async function login() {
    const response = await fetch(`${registrationUrl}/auth/login`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ userId: applicantId, role, password: "assessment-demo" }),
    });
    setMessage(response.ok ? "Signed in successfully" : "Sign-in failed");
  }

  async function requestAdmitCard() {
    const response = await fetch(`${allocationUrl}/admit-card-requests`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ applicantId }),
    });
    const body = await response.json();
    setMessage(`${body.state ?? "REQUESTED"}: ${body.objectKey ?? ""}`);
  }

  async function lookupResult() {
    const response = await fetch(`${scanningUrl}/results/${encodeURIComponent(applicantId)}`);
    const body = await response.json();
    setMessage(body ? `Revision ${body.latest_revision}, marks ${body.marks}` : "No published result");
  }

  return (
    <main style={{ maxWidth: 860, margin: "40px auto", fontFamily: "system-ui", padding: "0 20px" }}>
      <h1>ParikshaHub</h1>
      <section style={{ display: "grid", gap: 12, border: "1px solid #ddd", padding: 20, borderRadius: 8 }}>
        <label>Applicant or user ID
          <input value={applicantId} onChange={(event) => setApplicantId(event.target.value)} style={{ width: "100%", marginTop: 6, padding: 8 }} />
        </label>
        <label>Role
          <select value={role} onChange={(event) => setRole(event.target.value)} style={{ width: "100%", marginTop: 6, padding: 8 }}>
            <option value="CANDIDATE">Candidate</option>
            <option value="ADMIN">Administrator</option>
            <option value="EXAM_CONTROLLER">Examination controller</option>
            <option value="FINANCE">Finance officer</option>
            <option value="SCANNING_OPERATOR">Scanning operator</option>
            <option value="REVIEWER">Reviewer</option>
            <option value="DEPARTMENT">Recruiting department</option>
          </select>
        </label>
        <button onClick={login}>Sign in with demo credentials</button>
      </section>
      <section style={{ display: "grid", gridTemplateColumns: "repeat(2, 1fr)", gap: 12, marginTop: 20 }}>
        {["CANDIDATE","FINANCE","ADMIN"].includes(role) && <button onClick={requestAdmitCard}>Request admit card</button>}
        {["CANDIDATE","DEPARTMENT","ADMIN","EXAM_CONTROLLER"].includes(role) && <button onClick={lookupResult}>Lookup published result</button>}
      </section>
      {message && <p role="status" style={{ marginTop: 20, padding: 12, background: "#f4f4f4" }}>{message}</p>}
      <p>Use demo password: <code>assessment-demo</code></p>
      <p>System services:</p>
      <ul>
        <li><a href={`${registrationUrl}/health`}>Registration and payments</a></li>
        <li><a href={`${allocationUrl}/health`}>Allocation</a></li>
        <li><a href={`${scanningUrl}/health`}>Scanning and scoring</a></li>
      </ul>
    </main>
  );
}

ReactDOM.createRoot(document.getElementById("root")!).render(<React.StrictMode><App/></React.StrictMode>);

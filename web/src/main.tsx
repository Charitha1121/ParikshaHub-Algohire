import React from "react";
import ReactDOM from "react-dom/client";

function App() {
  const [role, setRole] = React.useState("Applicant");
  return (
    <main>
      <h1>ParikshaHub</h1>
      <label>
        Role{" "}
        <select value={role} onChange={(event) => setRole(event.target.value)}>
          <option>Applicant</option>
          <option>Examiner</option>
          <option>Operations</option>
          <option>Admin</option>
        </select>
      </label>
      <p>Signed in as: {role}</p>
      <p>System services:</p>
      <ul>
        <li><a href="http://localhost:3001/health">Registration and payments</a></li>
        <li><a href="http://localhost:3002/health">Allocation</a></li>
        <li><a href="http://localhost:3003/health">Scanning and scoring</a></li>
      </ul>
    </main>
  );
}

ReactDOM.createRoot(document.getElementById("root")!).render(<React.StrictMode><App/></React.StrictMode>);

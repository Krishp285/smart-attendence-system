import { useState } from "react";
import { loginTeacher } from "../api";
import TeacherDashboard from "./TeacherDashboard";

export default function TeacherPortal() {
  const [username, setUsername] = useState(sessionStorage.getItem("teacherUsername") || "");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState(null);
  const [loggedIn, setLoggedIn] = useState(!!sessionStorage.getItem("teacherToken"));

  const flash = (text, type = "error") => setMessage({ text, type });

  const handleLogin = async (event) => {
    event.preventDefault();
    if (!username.trim() || !password.trim()) {
      flash("Enter teacher username and password.");
      return;
    }

    setLoading(true);
    setMessage(null);
    try {
      const data = await loginTeacher(username.trim(), password);
      sessionStorage.setItem("teacherToken", data.token);
      sessionStorage.setItem("teacherUsername", data.username);
      setUsername(data.username);
      setPassword("");
      setLoggedIn(true);
    } catch (error) {
      flash(error.message);
    } finally {
      setLoading(false);
    }
  };

  const logout = () => {
    sessionStorage.removeItem("teacherToken");
    sessionStorage.removeItem("teacherUsername");
    setLoggedIn(false);
    setPassword("");
    setMessage(null);
  };

  if (loggedIn) {
    return <TeacherDashboard username={username} onLogout={logout} />;
  }

  return (
    <div className="page teacher-login-page">
      <div className="portal-topbar">
        <a href="#/" className="back-link">← Back to portals</a>
      </div>

      <div className="card teacher-login-card">
        <div className="card-header">
          <div className="logo-mark">✦</div>
          <h1>Teacher Login</h1>
          <p className="subtitle">Access the teacher dashboard</p>
        </div>

        <form onSubmit={handleLogin} className="form">
          <div className="field-group">
            <label>Username</label>
            <input
              type="text"
              value={username}
              onChange={(event) => setUsername(event.target.value)}
              autoFocus
            />
          </div>

          <div className="field-group">
            <label>Password</label>
            <input
              type="password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
            />
          </div>

          {message && <div className={`alert alert-${message.type}`}>{message.text}</div>}

          <button type="submit" className="btn-primary" disabled={loading}>
            {loading ? <span className="spinner" /> : "Open Teacher Dashboard"}
          </button>
        </form>
      </div>
    </div>
  );
}
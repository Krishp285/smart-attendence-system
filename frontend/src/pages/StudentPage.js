/**
 * StudentPage.js
 * --------------
 * Two-phase UI:
 *  Phase 1 — Login  (roll number + name → JWT stored in sessionStorage)
 *  Phase 2 — Submit (enter the 6-digit code shown on the projector)
 */

import { useEffect, useState } from "react";
import { getMyAttendance, loginStudent, submitAttendance } from "../api";

const IST_TIMEZONE = "Asia/Kolkata";

function parseApiTimestamp(timestamp) {
  if (!timestamp) return null;
  const hasTimezone = /[zZ]|[+-]\d{2}:?\d{2}$/.test(timestamp);
  return new Date(hasTimezone ? timestamp : `${timestamp}Z`);
}

function formatDateTimeIST(timestamp) {
  const date = parseApiTimestamp(timestamp);
  if (!date || Number.isNaN(date.getTime())) return "-";
  return new Intl.DateTimeFormat("en-IN", {
    timeZone: IST_TIMEZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  }).format(date);
}

export default function StudentPage() {
  // ── Auth state ──────────────────────────────────────────────────
  const [loggedIn, setLoggedIn] = useState(!!sessionStorage.getItem("studentToken"));
  const [rollNumber, setRollNumber] = useState(sessionStorage.getItem("studentRoll") || "");
  const [studentName, setStudentName] = useState(sessionStorage.getItem("studentName") || "");

  // ── Form fields ─────────────────────────────────────────────────
  const [loginRoll, setLoginRoll]   = useState("");
  const [loginName, setLoginName]   = useState("");
  const [code, setCode]             = useState("");

  // ── UI state ────────────────────────────────────────────────────
  const [loading, setLoading]       = useState(false);
  const [message, setMessage]       = useState(null);   // { text, type }
  const [history, setHistory]       = useState([]);
  const [historyLoading, setHistoryLoading] = useState(false);

  const flash = (text, type = "error") => setMessage({ text, type });

  const loadHistory = async () => {
    if (!sessionStorage.getItem("studentToken")) {
      setHistory([]);
      return;
    }
    setHistoryLoading(true);
    try {
      const data = await getMyAttendance();
      setHistory(data.records);
    } catch (err) {
      flash(err.message);
    } finally {
      setHistoryLoading(false);
    }
  };

  useEffect(() => {
    if (loggedIn) {
      loadHistory();
    }
  }, [loggedIn]);

  // ── Login handler ───────────────────────────────────────────────
  const handleLogin = async (e) => {
    e.preventDefault();
    if (!loginRoll.trim() || !loginName.trim()) {
      flash("Please enter both roll number and name.");
      return;
    }
    setLoading(true);
    setMessage(null);
    try {
      const data = await loginStudent(loginRoll.trim(), loginName.trim());
      sessionStorage.setItem("studentToken", data.token);
      sessionStorage.setItem("studentRoll", data.roll_number);
      sessionStorage.setItem("studentName", data.name);
      setRollNumber(data.roll_number);
      setStudentName(data.name);
      setLoggedIn(true);
    } catch (err) {
      flash(err.message);
    } finally {
      setLoading(false);
    }
  };

  // ── Attendance submission handler ────────────────────────────────
  const handleSubmit = async (e) => {
    e.preventDefault();
    if (code.trim().length !== 6) {
      flash("Please enter the 6-digit attendance code.");
      return;
    }
    setLoading(true);
    setMessage(null);
    try {
      const data = await submitAttendance(rollNumber, studentName, code.trim());
      flash(data.message, "success");
      setCode("");
      await loadHistory();
    } catch (err) {
      flash(err.message);
    } finally {
      setLoading(false);
    }
  };

  const logout = () => {
    sessionStorage.removeItem("studentToken");
    sessionStorage.removeItem("studentRoll");
    sessionStorage.removeItem("studentName");
    setLoginRoll("");
    setLoginName("");
    setLoggedIn(false);
    setCode("");
    setMessage(null);
    setHistory([]);
  };

  // ── Render ───────────────────────────────────────────────────────
  return (
    <div className="page student-page">
      <div className="portal-topbar">
        <a href="#/" className="back-link">← Back to portals</a>
        {loggedIn && (
          <button type="button" className="btn-ghost" onClick={logout}>
            Logout
          </button>
        )}
      </div>
      <div className="card">
        <div className="card-header">
          <div className="logo-mark">✦</div>
          <h1>Attendance Portal</h1>
          <p className="subtitle">Smart Classroom System</p>
        </div>

        {!loggedIn ? (
          /* ── Phase 1: Login ── */
          <form onSubmit={handleLogin} className="form">
            <div className="field-group">
              <label>Roll Number</label>
              <input
                type="text"
                placeholder="e.g. CS2024001"
                value={loginRoll}
                onChange={(e) => setLoginRoll(e.target.value)}
                maxLength={20}
                autoFocus
              />
            </div>
            <div className="field-group">
              <label>Full Name</label>
              <input
                type="text"
                placeholder="Enter your full name"
                value={loginName}
                onChange={(e) => setLoginName(e.target.value)}
                maxLength={100}
              />
            </div>
            {message && (
              <div className={`alert alert-${message.type}`}>{message.text}</div>
            )}
            <button type="submit" className="btn-primary" disabled={loading}>
              {loading ? <span className="spinner" /> : "Continue →"}
            </button>
          </form>
        ) : (
          /* ── Phase 2: Submit Attendance ── */
          <form onSubmit={handleSubmit} className="form">
            <div className="student-badge">
              <div className="badge-roll">{rollNumber}</div>
              <div className="badge-name">{studentName}</div>
            </div>

            <div className="field-group">
              <label>Attendance Code</label>
              <input
                className="code-input"
                type="text"
                placeholder="_ _ _ _ _ _"
                value={code}
                onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))}
                maxLength={6}
                inputMode="numeric"
                pattern="\d{6}"
                autoFocus
              />
              <span className="field-hint">Enter the 6-digit code shown by your teacher. College Wi-Fi can also be required when enabled by the admin.</span>
            </div>

            {message && (
              <div className={`alert alert-${message.type}`}>{message.text}</div>
            )}

            <button type="submit" className="btn-primary" disabled={loading}>
              {loading ? <span className="spinner" /> : "Mark Attendance ✓"}
            </button>
            <button type="button" className="btn-ghost" onClick={logout}>
              Logout
            </button>
          </form>
        )}
      </div>

      {loggedIn && (
        <section className="table-section history-section student-history">
          <div className="table-header">
            <h2>My Attendance Sessions</h2>
            <button className="btn-refresh" onClick={loadHistory} title="Refresh">↺</button>
          </div>

          {historyLoading ? (
            <div className="empty-state"><p>Loading attendance history...</p></div>
          ) : history.length === 0 ? (
            <div className="empty-state"><p>No attendance marked yet.</p></div>
          ) : (
            <div className="table-wrap">
              <table className="attendance-table">
                <thead>
                  <tr>
                    <th>#</th>
                    <th>Date</th>
                    <th>Session</th>
                    <th>Marked At</th>
                  </tr>
                </thead>
                <tbody>
                  {history.map((record, index) => (
                    <tr key={`${record.lecture_id}-${record.timestamp}`} className={index % 2 === 0 ? "row-even" : "row-odd"}>
                      <td className="row-index">{index + 1}</td>
                      <td>{record.session_date}</td>
                      <td className="roll-cell">Lecture #{record.lecture_id}</td>
                      <td className="time-cell">{formatDateTimeIST(record.timestamp)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}
    </div>
  );
}

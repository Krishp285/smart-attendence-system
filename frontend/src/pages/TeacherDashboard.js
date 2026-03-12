/**
 * TeacherDashboard.js
 * -------------------
 * Teacher view with:
 *  - Generate Code button
 *  - Live 20-second countdown ring
 *  - Attendance count badge
 *  - Scrollable attendance records table
 *
 * Polls /current-code every 2 s and /attendance-list every 5 s.
 */

import { useState, useEffect, useRef, useCallback } from "react";
import { deleteAttendanceRecord, generateCode, getCurrentCode, getAttendanceList, getAttendanceSheet, stopSession, updateAttendanceRecord, updateAttendanceSheetStatus, updateStudentRecord } from "../api";

const CODE_DURATION = 20; // seconds — must match backend

const getToday = () => new Date().toISOString().slice(0, 10);
const IST_TIMEZONE = "Asia/Kolkata";

function parseApiTimestamp(timestamp) {
  if (!timestamp) return null;
  const hasTimezone = /[zZ]|[+-]\d{2}:?\d{2}$/.test(timestamp);
  return new Date(hasTimezone ? timestamp : `${timestamp}Z`);
}

function formatTimeIST(timestamp) {
  const date = parseApiTimestamp(timestamp);
  if (!date || Number.isNaN(date.getTime())) return "-";
  return new Intl.DateTimeFormat("en-IN", {
    timeZone: IST_TIMEZONE,
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  }).format(date);
}

function escapeCsvCell(value) {
  const stringValue = String(value ?? "");
  return `"${stringValue.replace(/"/g, '""')}"`;
}

function formatCsvTextCell(value) {
  const stringValue = String(value ?? "").replace(/"/g, '""');
  return `="${stringValue}"`;
}

export default function TeacherDashboard({ username, onLogout }) {
  const [codeData, setCodeData]     = useState(null);   // { code, expiry_time, lecture_id }
  const [timeLeft, setTimeLeft]     = useState(0);
  const [records, setRecords]       = useState([]);
  const [count, setCount]           = useState(0);
  const [generating, setGenerating] = useState(false);
  const [stopping, setStopping] = useState(false);
  const [status, setStatus]         = useState("");     // status toast
  const [selectedDate, setSelectedDate] = useState(getToday());
  const [sheetDates, setSheetDates] = useState([]);
  const [sheetRows, setSheetRows] = useState([]);

  const countdownRef = useRef(null);

  // ── Countdown tick ────────────────────────────────────────────
  const startCountdown = useCallback((expiryISO) => {
    clearInterval(countdownRef.current);
    const tick = () => {
      const secs = Math.max(
        0,
        Math.round((new Date(expiryISO) - Date.now()) / 1000)
      );
      setTimeLeft(secs);
      if (secs === 0) clearInterval(countdownRef.current);
    };
    tick();
    countdownRef.current = setInterval(tick, 500);
  }, []);

  // ── Fetch current code ────────────────────────────────────────
  const fetchCode = useCallback(async () => {
    try {
      const data = await getCurrentCode();
      setCodeData(data);
      startCountdown(data.expiry_time);
    } catch {
      // No active code yet — that's fine
      setCodeData(null);
      setTimeLeft(0);
    }
  }, [startCountdown]);

  // ── Fetch attendance list ─────────────────────────────────────
  const fetchList = useCallback(async () => {
    try {
      const data = await getAttendanceList();
      setRecords(data.records);
      setCount(data.count);
    } catch {
      /* ignore */
    }
  }, []);

  const fetchSheet = useCallback(async () => {
    try {
      const data = await getAttendanceSheet();
      setSheetDates(data.dates);
      setSheetRows(data.rows);
    } catch {
      setSheetDates([]);
      setSheetRows([]);
    }
  }, []);

  // ── Setup polling ─────────────────────────────────────────────
  useEffect(() => {
    fetchCode();
    fetchList();
    fetchSheet();
    const codePoll = setInterval(fetchCode, 2000);
    const listPoll = setInterval(fetchList, 5000);
    return () => {
      clearInterval(codePoll);
      clearInterval(listPoll);
      clearInterval(countdownRef.current);
    };
  }, [fetchCode, fetchList, fetchSheet]);

  useEffect(() => {
    if (codeData && timeLeft === 0) {
      fetchCode();
    }
  }, [codeData, timeLeft, fetchCode]);

  // ── Generate new code ─────────────────────────────────────────
  const handleGenerate = async () => {
    setGenerating(true);
    setStatus("");
    try {
      const data = await generateCode();
      setCodeData(data);
      startCountdown(data.expiry_time);
      setStatus("✓ New 20-second rotation started");
      await fetchList();
      await fetchSheet();
    } catch (err) {
      setStatus(`Error: ${err.message}`);
    } finally {
      setGenerating(false);
      setTimeout(() => setStatus(""), 3000);
    }
  };

  const refreshAllTeacherData = async () => {
    await fetchCode();
    await fetchList();
    await fetchSheet();
  };

  const handleStopSession = async () => {
    setStopping(true);
    setStatus("");
    try {
      const data = await stopSession();
      setCodeData(null);
      setTimeLeft(0);
      setStatus(`✓ ${data.message}`);
      await refreshAllTeacherData();
    } catch (err) {
      setStatus(`Error: ${err.message}`);
    } finally {
      setStopping(false);
      setTimeout(() => setStatus(""), 3000);
    }
  };

  const handleEditRecord = async (record) => {
    const nextRoll = window.prompt("Edit roll number", record.roll_number);
    if (!nextRoll) return;
    const nextName = window.prompt("Edit student name", record.name);
    if (!nextName) return;

    try {
      const data = await updateAttendanceRecord(record.id, nextRoll.trim(), nextName.trim());
      setStatus(`✓ ${data.message}`);
      await refreshAllTeacherData();
    } catch (err) {
      setStatus(`Error: ${err.message}`);
    } finally {
      setTimeout(() => setStatus(""), 3000);
    }
  };

  const handleDeleteRecord = async (record) => {
    const confirmed = window.confirm(`Delete attendance for ${record.roll_number} (${record.name})?`);
    if (!confirmed) return;

    try {
      const data = await deleteAttendanceRecord(record.id);
      setStatus(`✓ ${data.message}`);
      await refreshAllTeacherData();
    } catch (err) {
      setStatus(`Error: ${err.message}`);
    } finally {
      setTimeout(() => setStatus(""), 3000);
    }
  };

  const handleEditStudentRow = async (row) => {
    const nextRoll = window.prompt("Edit student roll number", row.roll_number);
    if (!nextRoll) return;
    const nextName = window.prompt("Edit student name", row.name);
    if (!nextName) return;

    try {
      const data = await updateStudentRecord(row.roll_number, nextRoll.trim(), nextName.trim());
      setStatus(`✓ ${data.message}`);
      await refreshAllTeacherData();
    } catch (err) {
      setStatus(`Error: ${err.message}`);
    } finally {
      setTimeout(() => setStatus(""), 3000);
    }
  };

  const handleSheetStatusChange = async (row, day, nextStatus) => {
    const actionLabel = nextStatus === "present" ? "mark present for all sessions" : "mark absent for all sessions";
    const confirmed = window.confirm(
      `Are you sure you want to ${actionLabel} on ${day} for ${row.roll_number} (${row.name})?`
    );
    if (!confirmed) return;

    try {
      const data = await updateAttendanceSheetStatus(row.roll_number, day, nextStatus);
      setStatus(`✓ ${data.message}`);
      await refreshAllTeacherData();
    } catch (err) {
      setStatus(`Error: ${err.message}`);
    } finally {
      setTimeout(() => setStatus(""), 3000);
    }
  };

  const handleDownloadSheet = () => {
    if (sheetRows.length === 0) {
      setStatus("Error: No attendance sheet data to download.");
      setTimeout(() => setStatus(""), 3000);
      return;
    }

    const header = ["Roll Number", "Name", ...sheetDates];
    const rows = sheetRows.map((row) => [
      formatCsvTextCell(row.roll_number),
      row.name,
      ...sheetDates.map((day) => row.attendance[day]?.status || "-"),
    ]);

    const csv = [header, ...rows]
      .map((line) => line.map(escapeCsvCell).join(","))
      .join("\r\n");

    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = window.URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `attendance-sheet-${selectedDate}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    window.URL.revokeObjectURL(url);
    setStatus("✓ Attendance sheet downloaded");
    setTimeout(() => setStatus(""), 3000);
  };

  // ── SVG countdown ring ────────────────────────────────────────
  const radius    = 54;
  const circ      = 2 * Math.PI * radius;
  const fraction  = codeData ? timeLeft / CODE_DURATION : 0;
  const dashOffset = circ * (1 - fraction);
  const ringColor = timeLeft > 10 ? "#22c55e" : timeLeft > 5 ? "#f59e0b" : "#ef4444";
  const hasSelectedDay = sheetDates.includes(selectedDate);
  const selectedDayRows = hasSelectedDay
    ? sheetRows.map((row) => {
        const cell = row.attendance[selectedDate];
        return {
          roll_number: row.roll_number,
          name: row.name,
          status: cell?.status || "Absent",
          canMarkPresent: Boolean(cell?.total_sessions) && (cell?.sessions_attended || 0) < (cell?.total_sessions || 0),
          canMarkAbsent: (cell?.sessions_attended || 0) > 0,
        };
      })
    : [];
  const selectedDayPresentCount = selectedDayRows.filter((row) => row.status === "Present").length;
  const selectedDayAbsentCount = selectedDayRows.length - selectedDayPresentCount;

  // ── Render ────────────────────────────────────────────────────
  return (
    <div className="page teacher-page">
      <div className="portal-topbar teacher-topbar">
        <a href="#/" className="back-link">← Back to portals</a>
        <div className="teacher-session-bar">
          <span className="teacher-user">{username}</span>
          <button type="button" className="btn-ghost" onClick={onLogout}>Logout</button>
        </div>
      </div>

      {/* ── Header ── */}
      <header className="teacher-header">
        <div className="header-left">
          <div className="logo-mark">✦</div>
          <div>
            <h1>Teacher Dashboard</h1>
            <p className="subtitle">Smart Attendance System</p>
          </div>
        </div>
        <div className="attendance-badge">
          <span className="badge-number">{count}</span>
          <span className="badge-label">Present</span>
        </div>
      </header>

      {/* ── Code Panel ── */}
      <section className="code-panel">
        <div className="code-block">
          {/* Countdown ring */}
          <div className="countdown-ring">
            <svg width="128" height="128" viewBox="0 0 128 128">
              <circle cx="64" cy="64" r={radius} fill="none" stroke="rgba(255,255,255,.08)" strokeWidth="8"/>
              <circle
                cx="64" cy="64" r={radius}
                fill="none"
                stroke={ringColor}
                strokeWidth="8"
                strokeLinecap="round"
                strokeDasharray={circ}
                strokeDashoffset={dashOffset}
                style={{ transform: "rotate(-90deg)", transformOrigin: "50% 50%", transition: "stroke-dashoffset .5s linear, stroke .3s" }}
              />
              <text x="64" y="64" textAnchor="middle" dominantBaseline="central"
                    fill={ringColor} fontSize="28" fontWeight="700" fontFamily="monospace">
                {codeData ? timeLeft : "—"}
              </text>
            </svg>
          </div>

          {/* Code display */}
          <div className="code-display">
            <div className="code-label">ATTENDANCE CODE</div>
            <div className="code-value">
              {codeData && timeLeft > 0
                ? codeData.code.split("").map((d, i) => (
                    <span key={i} className="code-digit">{d}</span>
                  ))
                : <span className="code-expired">EXPIRED</span>}
            </div>
            {codeData && timeLeft > 0 && (
              <div className="code-meta">Session #{codeData.lecture_id} • rotates every 20s</div>
            )}
          </div>
        </div>

        <div className="session-actions">
          <button
            className="btn-generate"
            onClick={handleGenerate}
            disabled={generating}
          >
            {generating ? <span className="spinner spinner-sm" /> : "⟳"}
            {generating ? " Starting…" : " Start New Session"}
          </button>

          <button
            className="btn-stop"
            onClick={handleStopSession}
            disabled={stopping}
          >
            {stopping ? <span className="spinner spinner-sm" /> : "■"}
            {stopping ? " Stopping…" : " Stop Session"}
          </button>
        </div>

        {status && <div className="status-toast">{status}</div>}
      </section>

      {/* ── Attendance Table ── */}
      <section className="table-section">
        <div className="table-header">
          <h2>Current Session Attendance</h2>
          <button className="btn-refresh" onClick={fetchList} title="Refresh">↺</button>
        </div>

        {records.length === 0 ? (
          <div className="empty-state">
            <div className="empty-icon">📋</div>
            <p>No attendance records yet for this session.</p>
          </div>
        ) : (
          <div className="table-wrap">
            <table className="attendance-table">
              <thead>
                <tr>
                  <th>#</th>
                  <th>Roll Number</th>
                  <th>Name</th>
                  <th>Time</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {records.map((r, i) => (
                  <tr key={r.id} className={i % 2 === 0 ? "row-even" : "row-odd"}>
                    <td className="row-index">{i + 1}</td>
                    <td className="roll-cell">{r.roll_number}</td>
                    <td>{r.name}</td>
                    <td className="time-cell">
                      {formatTimeIST(r.timestamp)}
                    </td>
                    <td className="actions-cell">
                      <button type="button" className="btn-inline" onClick={() => handleEditRecord(r)}>Edit</button>
                      <button type="button" className="btn-inline btn-inline-danger" onClick={() => handleDeleteRecord(r)}>Delete</button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="table-section reports-section">
        <div className="table-header reports-header">
          <h2>Day-wise Attendance</h2>
          <div className="day-filter">
            <label htmlFor="attendance-day">Date</label>
            <input
              id="attendance-day"
              type="date"
              value={selectedDate}
              onChange={(event) => setSelectedDate(event.target.value)}
            />
          </div>
        </div>

        <div className="report-stats">
          <div className="stat-card">
            <span className="stat-value">{selectedDayPresentCount}</span>
            <span className="stat-label">Present</span>
          </div>
          <div className="stat-card">
            <span className="stat-value">{selectedDayAbsentCount}</span>
            <span className="stat-label">Absent</span>
          </div>
        </div>

        {!hasSelectedDay ? (
          <div className="empty-state"><p>No attendance sessions for this day.</p></div>
        ) : (
          <div className="table-wrap">
            <table className="attendance-table">
              <thead>
                <tr>
                  <th>Roll Number</th>
                  <th>Name</th>
                  <th>Status</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {selectedDayRows.map((row, index) => {
                  const nextStatus = row.canMarkAbsent ? "absent" : "present";
                  const toggleLabel = row.canMarkAbsent ? "Set Absent" : "Set Present";
                  return (
                  <tr key={`${row.roll_number}-${selectedDate}`} className={index % 2 === 0 ? "row-even" : "row-odd"}>
                    <td className="roll-cell">{row.roll_number}</td>
                    <td>{row.name}</td>
                    <td>
                      <span className={row.status === "Present" ? "sheet-status-pill sheet-status-pill-present" : "sheet-status-pill sheet-status-pill-absent"}>
                        {row.status}
                      </span>
                    </td>
                    <td className="actions-cell">
                      <button type="button" className="btn-inline btn-inline-compact" onClick={() => handleEditStudentRow(row)}>Correct Student</button>
                      <button
                        type="button"
                        className={row.canMarkAbsent ? "btn-inline btn-inline-compact btn-inline-danger" : "btn-inline btn-inline-compact"}
                        onClick={() => handleSheetStatusChange(row, selectedDate, nextStatus)}
                      >
                        {toggleLabel}
                      </button>
                    </td>
                  </tr>
                );})}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="table-section reports-section">
        <div className="table-header">
          <h2>Day-wise Attendance Sheet</h2>
          <div className="table-actions">
            <button className="btn-download" onClick={handleDownloadSheet} title="Download sheet">Download CSV</button>
            <button className="btn-refresh" onClick={fetchSheet} title="Refresh">↺</button>
          </div>
        </div>

        {sheetRows.length === 0 ? (
          <div className="empty-state"><p>No attendance sheet data yet.</p></div>
        ) : (
          <div className="table-wrap">
            <table className="attendance-table summary-table">
              <thead>
                <tr>
                  <th>Roll Number</th>
                  <th>Name</th>
                  {sheetDates.map((day) => (
                    <th key={day}>{day}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {sheetRows.map((row, index) => (
                  <tr key={row.roll_number} className={index % 2 === 0 ? "row-even" : "row-odd"}>
                    <td className="roll-cell">{row.roll_number}</td>
                    <td className="sheet-student-cell">
                      <div className="sheet-student-name">{row.name}</div>
                      <button
                        type="button"
                        className="btn-inline btn-inline-compact"
                        onClick={() => handleEditStudentRow(row)}
                      >
                        Correct Student
                      </button>
                    </td>
                    {sheetDates.map((day) => {
                      const cell = row.attendance[day];
                      const canMarkPresent = Boolean(cell?.total_sessions) && (cell?.sessions_attended || 0) < (cell?.total_sessions || 0);
                      const canMarkAbsent = (cell?.sessions_attended || 0) > 0;
                      const nextStatus = canMarkAbsent ? "absent" : "present";
                      const toggleLabel = canMarkAbsent ? "Set Absent" : "Set Present";
                      return (
                        <td key={`${row.roll_number}-${day}`} className={cell?.status === "Present" ? "sheet-cell sheet-present" : "sheet-cell sheet-absent"}>
                          <div className="sheet-cell-inner">
                            <div className={cell?.status === "Present" ? "sheet-status-pill sheet-status-pill-present" : "sheet-status-pill sheet-status-pill-absent"}>
                              {cell?.status || "-"}
                            </div>
                            {cell?.total_sessions > 0 && (
                              <div className="sheet-cell-actions">
                                <button
                                  type="button"
                                  className={canMarkAbsent ? "btn-inline btn-inline-compact btn-inline-danger" : "btn-inline btn-inline-compact"}
                                  onClick={() => handleSheetStatusChange(row, day, nextStatus)}
                                >
                                  {toggleLabel}
                                </button>
                              </div>
                            )}
                          </div>
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}

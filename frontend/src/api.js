/**
 * api.js
 * ------
 * Centralised API layer. All fetch calls go through here.
 * Base URL is read from the CRA env variable REACT_APP_API_URL.
 */

const BASE = process.env.REACT_APP_API_URL || "http://localhost:8000";

const TOKEN_KEYS = {
  student: "studentToken",
  teacher: "teacherToken",
};

const getToken = (tokenType) =>
  tokenType ? sessionStorage.getItem(TOKEN_KEYS[tokenType]) : null;

/** Generic fetch helper with JSON content-type + optional Bearer token */
async function request(path, options = {}) {
  const { tokenType, ...fetchOptions } = options;
  const headers = { "Content-Type": "application/json", ...fetchOptions.headers };
  const token = getToken(tokenType);
  if (token) headers["Authorization"] = `Bearer ${token}`;

  const res = await fetch(`${BASE}${path}`, { ...fetchOptions, headers });
  const data = await res.json().catch(() => ({}));

  if (!res.ok) {
    // Surface the FastAPI detail string as an error message
    throw new Error(data.detail || `HTTP ${res.status}`);
  }
  return data;
}

// ── Auth ──────────────────────────────────────────────────────────

/** POST /auth/login — returns { token, roll_number, name } */
export const loginStudent = (roll_number, name) =>
  request("/auth/login", {
    method: "POST",
    body: JSON.stringify({ roll_number, name }),
  });

export const loginTeacher = (username, password) =>
  request("/auth/teacher-login", {
    method: "POST",
    body: JSON.stringify({ username, password }),
  });

// ── Attendance ────────────────────────────────────────────────────

/**
 * POST /submit-attendance
 * Student submits their roll_number, name, and the 6-digit code.
 */
export const submitAttendance = (roll_number, name, attendance_code) =>
  request("/submit-attendance", {
    tokenType: "student",
    method: "POST",
    body: JSON.stringify({ roll_number, name, attendance_code }),
  });

export const getMyAttendance = () =>
  request("/my-attendance", { tokenType: "student" });

/** GET /attendance-list — teacher view */
export const getAttendanceList = () =>
  request("/attendance-list", { tokenType: "teacher" });

export const getAttendanceDayList = (day) =>
  request(`/attendance-day-list?day=${encodeURIComponent(day)}`, {
    tokenType: "teacher",
  });

export const getAttendanceSheet = () =>
  request("/attendance-sheet", { tokenType: "teacher" });

export const updateAttendanceRecord = (attendanceId, roll_number, name) =>
  request(`/attendance-record/${attendanceId}`, {
    method: "PUT",
    tokenType: "teacher",
    body: JSON.stringify({ roll_number, name }),
  });

export const updateStudentRecord = (currentRollNumber, roll_number, name) =>
  request(`/student-record/${encodeURIComponent(currentRollNumber)}`, {
    method: "PUT",
    tokenType: "teacher",
    body: JSON.stringify({ roll_number, name }),
  });

export const updateAttendanceSheetStatus = (roll_number, day, status) =>
  request(`/attendance-sheet-status/${encodeURIComponent(roll_number)}`, {
    method: "PUT",
    tokenType: "teacher",
    body: JSON.stringify({ day, status }),
  });

export const deleteAttendanceRecord = (attendanceId) =>
  request(`/attendance-record/${attendanceId}`, {
    method: "DELETE",
    tokenType: "teacher",
  });

// ── Lecture / Code ────────────────────────────────────────────────

/** GET /current-code — returns { code, expiry_time, lecture_id } */
export const getCurrentCode = () =>
  request("/current-code", { tokenType: "teacher" });

/** POST /generate-code — teacher generates a new code */
export const generateCode = () =>
  request("/generate-code", { method: "POST", tokenType: "teacher" });

export const stopSession = () =>
  request("/stop-session", { method: "POST", tokenType: "teacher" });

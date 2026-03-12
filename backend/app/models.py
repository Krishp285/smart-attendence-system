"""
models.py
---------
Pydantic request / response schemas.
These are purely for API serialisation — DB interaction uses raw SQL.
"""

from datetime import date, datetime
from pydantic import BaseModel, Field


# ── Auth ──────────────────────────────────────────────────────────

class LoginRequest(BaseModel):
    roll_number: str = Field(..., min_length=1, max_length=20)
    name: str        = Field(..., min_length=1, max_length=100)


class LoginResponse(BaseModel):
    token: str
    roll_number: str
    name: str
    message: str


class TeacherLoginRequest(BaseModel):
    username: str = Field(..., min_length=1, max_length=100)
    password: str = Field(..., min_length=1, max_length=100)


class TeacherLoginResponse(BaseModel):
    token: str
    username: str
    message: str


# ── Attendance ────────────────────────────────────────────────────

class AttendanceRequest(BaseModel):
    roll_number:     str = Field(..., min_length=1, max_length=20)
    name:            str = Field(..., min_length=1, max_length=100)
    attendance_code: str = Field(..., min_length=6, max_length=6)


class AttendanceResponse(BaseModel):
    success: bool
    message: str


# ── Teacher / Code ────────────────────────────────────────────────

class CodeResponse(BaseModel):
    code:        str
    expiry_time: datetime      # ISO-8601 UTC
    lecture_id:  int


class AttendanceRecord(BaseModel):
    id: int
    roll_number: str
    name:        str
    timestamp:   datetime


class AttendanceListResponse(BaseModel):
    lecture_id: int
    count:      int
    records:    list[AttendanceRecord]


class StudentAttendanceRecord(BaseModel):
    lecture_id: int
    session_date: date
    timestamp: datetime


class StudentAttendanceHistoryResponse(BaseModel):
    roll_number: str
    count: int
    records: list[StudentAttendanceRecord]


class DailyAttendanceRecord(BaseModel):
    id: int
    lecture_id: int
    roll_number: str
    name: str
    session_date: date
    timestamp: datetime


class SessionControlResponse(BaseModel):
    success: bool
    message: str


class AttendanceUpdateRequest(BaseModel):
    roll_number: str = Field(..., min_length=1, max_length=20)
    name: str = Field(..., min_length=1, max_length=100)


class AttendanceSheetStatusUpdateRequest(BaseModel):
    day: date
    status: str = Field(..., pattern="^(present|absent)$")


class DailyAttendanceResponse(BaseModel):
    date: date
    total_sessions: int
    count: int
    records: list[DailyAttendanceRecord]


class AttendanceSheetCell(BaseModel):
    sessions_attended: int
    total_sessions: int
    status: str
    label: str
    records: list[DailyAttendanceRecord]


class AttendanceSheetRow(BaseModel):
    roll_number: str
    name: str
    attendance: dict[str, AttendanceSheetCell]


class AttendanceSheetResponse(BaseModel):
    dates: list[date]
    rows: list[AttendanceSheetRow]

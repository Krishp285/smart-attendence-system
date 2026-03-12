"""
routes/attendance.py
--------------------
POST /submit-attendance  — student marks themselves present
GET  /attendance-list    — teacher views all records for active lecture
"""

import aiomysql
from ipaddress import ip_address
from datetime import date, datetime, timezone
from fastapi import APIRouter, Depends, HTTPException, Query, Request, status
from app.config import settings
from app.database import get_db
from app.models import AttendanceRequest, AttendanceResponse, AttendanceListResponse, AttendanceRecord, StudentAttendanceHistoryResponse, StudentAttendanceRecord, DailyAttendanceResponse, DailyAttendanceRecord, AttendanceSheetResponse, AttendanceSheetRow, AttendanceSheetCell, AttendanceUpdateRequest, AttendanceSheetStatusUpdateRequest, SessionControlResponse
from app.auth import get_current_student, get_current_teacher
from app.routes.lecture import _get_or_rotate_active_lecture

router = APIRouter(tags=["attendance"])


def _client_ip_from_request(request: Request) -> str | None:
    forwarded_for = request.headers.get("x-forwarded-for", "")
    if forwarded_for:
        first_hop = forwarded_for.split(",", 1)[0].strip()
        if first_hop:
            return first_hop

    if request.client:
        return request.client.host

    return None


def _is_on_college_wifi(request: Request) -> bool:
    if not settings.REQUIRE_COLLEGE_WIFI:
        return True

    client_ip = _client_ip_from_request(request)
    if not client_ip:
        return False

    try:
        parsed_ip = ip_address(client_ip)
    except ValueError:
        return False

    return any(parsed_ip in network for network in settings.college_wifi_networks)


@router.post("/submit-attendance", response_model=AttendanceResponse)
async def submit_attendance(
    body: AttendanceRequest,
    request: Request,
    conn=Depends(get_db),
    # JWT required — student must have logged in first
    current: dict = Depends(get_current_student),
):
    """
    Anti-cheat checks (in order):
      1. Does an active, non-expired lecture exist?
      2. Does the submitted code match the current lecture's code?
      3. Has this roll_number already marked attendance for this lecture?

    If all checks pass → INSERT into attendance table.
    The UNIQUE constraint on (roll_number, lecture_id) provides a
    final DB-level safety net against race conditions.
    """

    # Validate that the roll_number in the body matches the JWT owner
    if current["sub"] != body.roll_number:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Token roll number does not match submission",
        )

    if not _is_on_college_wifi(request):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Attendance can only be marked from the college Wi-Fi network with the current code.",
        )

    now_utc = datetime.now(timezone.utc)

    async with conn.cursor(aiomysql.DictCursor) as cur:
        # Keep the active session rotating until the teacher stops it.
        lecture = await _get_or_rotate_active_lecture(cur, now_utc)

        if not lecture:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="No active attendance session. Ask your teacher to generate a code.",
            )

        # ── Step 2: Code match check ──────────────────────────────────
        if lecture["attendance_code"] != body.attendance_code.strip():
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Incorrect attendance code.",
            )

        lecture_id = lecture["lecture_id"]

        # ── Step 3: Duplicate submission check ───────────────────────
        await cur.execute(
            """
            SELECT id FROM attendance
            WHERE roll_number = %s AND lecture_id = %s
            LIMIT 1
            """,
            (body.roll_number, lecture_id),
        )
        existing = await cur.fetchone()

        if existing:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="Attendance already marked for this session.",
            )

        # ── All checks passed: record attendance ──────────────────────
        try:
            await cur.execute(
                """
                INSERT INTO attendance (roll_number, lecture_id, timestamp)
                VALUES (%s, %s, %s)
                """,
                (body.roll_number, lecture_id, now_utc),
            )
            await conn.commit()
        except Exception:
            # UNIQUE constraint violation — concurrent duplicate request
            await conn.rollback()
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="Attendance already marked (duplicate request).",
            )

    return AttendanceResponse(success=True, message="Attendance marked successfully!")


@router.get("/attendance-list", response_model=AttendanceListResponse)
async def attendance_list(conn=Depends(get_db), _: dict = Depends(get_current_teacher)):
    """
    Returns all attendance records for the most recent active lecture.
    No auth required — teachers open this on the dashboard.
    (Add teacher-role JWT if needed in production.)
    """
    async with conn.cursor(aiomysql.DictCursor) as cur:
        # Get the latest lecture (active or expired — teacher always sees last one)
        await cur.execute(
            "SELECT lecture_id FROM lectures ORDER BY lecture_id DESC LIMIT 1"
        )
        row = await cur.fetchone()
        if not row:
            return AttendanceListResponse(lecture_id=0, count=0, records=[])

        lecture_id = row["lecture_id"]

        await cur.execute(
            """
            SELECT a.id, a.roll_number, s.name, a.timestamp
            FROM   attendance a
            JOIN   students   s ON s.roll_number = a.roll_number
            WHERE  a.lecture_id = %s
            ORDER BY a.timestamp ASC
            """,
            (lecture_id,),
        )
        rows = await cur.fetchall()

    records = [
        AttendanceRecord(
            id=r["id"],
            roll_number=r["roll_number"],
            name=r["name"],
            timestamp=r["timestamp"],
        )
        for r in rows
    ]
    return AttendanceListResponse(
        lecture_id=lecture_id,
        count=len(records),
        records=records,
    )


@router.get("/my-attendance", response_model=StudentAttendanceHistoryResponse)
async def my_attendance(
    conn=Depends(get_db),
    current: dict = Depends(get_current_student),
):
    async with conn.cursor(aiomysql.DictCursor) as cur:
        await cur.execute(
            """
            SELECT a.lecture_id, DATE(l.created_at) AS session_date, a.timestamp
            FROM attendance a
            JOIN lectures l ON l.lecture_id = a.lecture_id
            WHERE a.roll_number = %s
            ORDER BY a.timestamp DESC
            """,
            (current["sub"],),
        )
        rows = await cur.fetchall()

    records = [
        StudentAttendanceRecord(
            lecture_id=row["lecture_id"],
            session_date=row["session_date"],
            timestamp=row["timestamp"],
        )
        for row in rows
    ]
    return StudentAttendanceHistoryResponse(
        roll_number=current["sub"],
        count=len(records),
        records=records,
    )


@router.get("/attendance-day-list", response_model=DailyAttendanceResponse)
async def attendance_day_list(
    day: date | None = Query(default=None),
    conn=Depends(get_db),
    _: dict = Depends(get_current_teacher),
):
    target_day = day or datetime.now().date()

    async with conn.cursor(aiomysql.DictCursor) as cur:
        await cur.execute(
            "SELECT COUNT(*) AS total_sessions FROM lectures WHERE DATE(created_at) = %s",
            (target_day,),
        )
        session_row = await cur.fetchone()

        await cur.execute(
            """
             SELECT a.id,
                 a.lecture_id,
                   s.roll_number,
                   s.name,
                   DATE(l.created_at) AS session_date,
                   a.timestamp
            FROM attendance a
            JOIN students s ON s.roll_number = a.roll_number
            JOIN lectures l ON l.lecture_id = a.lecture_id
            WHERE DATE(l.created_at) = %s
            ORDER BY a.lecture_id DESC, a.timestamp ASC
            """,
            (target_day,),
        )
        rows = await cur.fetchall()

    records = [
        DailyAttendanceRecord(
            id=row["id"],
            lecture_id=row["lecture_id"],
            roll_number=row["roll_number"],
            name=row["name"],
            session_date=row["session_date"],
            timestamp=row["timestamp"],
        )
        for row in rows
    ]
    return DailyAttendanceResponse(
        date=target_day,
        total_sessions=session_row["total_sessions"] if session_row else 0,
        count=len(records),
        records=records,
    )


@router.get("/attendance-sheet", response_model=AttendanceSheetResponse)
async def attendance_sheet(
    conn=Depends(get_db),
    _: dict = Depends(get_current_teacher),
):
    async with conn.cursor(aiomysql.DictCursor) as cur:
        await cur.execute(
            "SELECT DATE(created_at) AS session_date, COUNT(*) AS total_sessions FROM lectures GROUP BY DATE(created_at) ORDER BY DATE(created_at) ASC"
        )
        date_rows = await cur.fetchall()

        await cur.execute(
            "SELECT roll_number, name FROM students ORDER BY roll_number ASC"
        )
        students = await cur.fetchall()

        await cur.execute(
            """
             SELECT a.id,
                 a.roll_number,
                 a.lecture_id,
                 a.timestamp,
                 DATE(l.created_at) AS session_date
            FROM attendance a
            JOIN lectures l ON l.lecture_id = a.lecture_id
             ORDER BY DATE(l.created_at) ASC, a.roll_number ASC, a.timestamp ASC
            """
        )
        attendance_rows = await cur.fetchall()

    dates = [row["session_date"] for row in date_rows]
    sessions_per_day = {
        row["session_date"]: row["total_sessions"]
        for row in date_rows
    }
    attendance_map: dict[tuple[str, date], list[dict]] = {}
    for row in attendance_rows:
        key = (row["roll_number"], row["session_date"])
        attendance_map.setdefault(key, []).append(row)

    rows = []
    for student in students:
        attendance = {}
        for session_date in dates:
            total_sessions = sessions_per_day.get(session_date, 0)
            cell_records = attendance_map.get(
                (student["roll_number"], session_date),
                [],
            )
            sessions_attended = len(cell_records)
            status_label = (
                f"P ({sessions_attended}/{total_sessions})"
                if sessions_attended
                else f"A (0/{total_sessions})"
            )
            attendance[session_date.isoformat()] = AttendanceSheetCell(
                sessions_attended=sessions_attended,
                total_sessions=total_sessions,
                status="Present" if sessions_attended else "Absent",
                label=status_label,
                records=[
                    DailyAttendanceRecord(
                        id=record["id"],
                        lecture_id=record["lecture_id"],
                        roll_number=student["roll_number"],
                        name=student["name"],
                        session_date=session_date,
                        timestamp=record["timestamp"],
                    )
                    for record in cell_records
                ],
            )

        rows.append(
            AttendanceSheetRow(
                roll_number=student["roll_number"],
                name=student["name"],
                attendance=attendance,
            )
        )

    return AttendanceSheetResponse(dates=dates, rows=rows)


@router.put("/attendance-record/{attendance_id}", response_model=SessionControlResponse)
async def update_attendance_record(
    attendance_id: int,
    body: AttendanceUpdateRequest,
    conn=Depends(get_db),
    _: dict = Depends(get_current_teacher),
):
    async with conn.cursor(aiomysql.DictCursor) as cur:
        try:
            await cur.execute(
                "SELECT id FROM attendance WHERE id = %s LIMIT 1",
                (attendance_id,),
            )
            existing = await cur.fetchone()
            if not existing:
                raise HTTPException(
                    status_code=status.HTTP_404_NOT_FOUND,
                    detail="Attendance record not found.",
                )
            await cur.execute(
                """
                INSERT INTO students (roll_number, name)
                VALUES (%s, %s) AS new_student
                ON DUPLICATE KEY UPDATE name = new_student.name
                """,
                (body.roll_number, body.name),
            )
            await cur.execute(
                "UPDATE attendance SET roll_number = %s WHERE id = %s",
                (body.roll_number, attendance_id),
            )
            await conn.commit()
        except HTTPException:
            await conn.rollback()
            raise
        except Exception:
            await conn.rollback()
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="Unable to update this attendance record.",
            )

    return SessionControlResponse(success=True, message="Attendance record updated.")


@router.put("/student-record/{current_roll_number}", response_model=SessionControlResponse)
async def update_student_record(
    current_roll_number: str,
    body: AttendanceUpdateRequest,
    conn=Depends(get_db),
    _: dict = Depends(get_current_teacher),
):
    async with conn.cursor(aiomysql.DictCursor) as cur:
        try:
            await cur.execute(
                "SELECT roll_number FROM students WHERE roll_number = %s LIMIT 1",
                (current_roll_number,),
            )
            existing = await cur.fetchone()
            if not existing:
                raise HTTPException(
                    status_code=status.HTTP_404_NOT_FOUND,
                    detail="Student record not found.",
                )
            await cur.execute(
                """
                UPDATE students
                SET roll_number = %s, name = %s
                WHERE roll_number = %s
                """,
                (body.roll_number, body.name, current_roll_number),
            )
            await conn.commit()
        except HTTPException:
            await conn.rollback()
            raise
        except Exception:
            await conn.rollback()
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="Unable to update this student record.",
            )

    return SessionControlResponse(success=True, message="Student record updated.")


@router.put("/attendance-sheet-status/{roll_number}", response_model=SessionControlResponse)
async def update_attendance_sheet_status(
    roll_number: str,
    body: AttendanceSheetStatusUpdateRequest,
    conn=Depends(get_db),
    _: dict = Depends(get_current_teacher),
):
    target_status = body.status.lower()

    async with conn.cursor(aiomysql.DictCursor) as cur:
        await cur.execute(
            "SELECT roll_number FROM students WHERE roll_number = %s LIMIT 1",
            (roll_number,),
        )
        student = await cur.fetchone()
        if not student:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Student record not found.",
            )

        await cur.execute(
            "SELECT lecture_id, created_at FROM lectures WHERE DATE(created_at) = %s ORDER BY lecture_id ASC",
            (body.day,),
        )
        lectures = await cur.fetchall()
        if not lectures:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="No sessions exist for the selected date.",
            )

        try:
            if target_status == "present":
                await cur.execute(
                    """
                    INSERT INTO attendance (roll_number, lecture_id, timestamp)
                    SELECT %s, l.lecture_id, l.created_at
                    FROM lectures l
                    LEFT JOIN attendance a
                      ON a.lecture_id = l.lecture_id
                     AND a.roll_number = %s
                    WHERE DATE(l.created_at) = %s
                      AND a.id IS NULL
                    """,
                    (roll_number, roll_number, body.day),
                )
                message = "Attendance marked present for the selected date."
            else:
                await cur.execute(
                    """
                    DELETE a
                    FROM attendance a
                    JOIN lectures l ON l.lecture_id = a.lecture_id
                    WHERE a.roll_number = %s
                      AND DATE(l.created_at) = %s
                    """,
                    (roll_number, body.day),
                )
                message = "Attendance marked absent for the selected date."

            await conn.commit()
        except Exception:
            await conn.rollback()
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="Unable to update attendance for the selected date.",
            )

    return SessionControlResponse(success=True, message=message)


@router.delete("/attendance-record/{attendance_id}", response_model=SessionControlResponse)
async def delete_attendance_record(
    attendance_id: int,
    conn=Depends(get_db),
    _: dict = Depends(get_current_teacher),
):
    async with conn.cursor(aiomysql.DictCursor) as cur:
        await cur.execute(
            "DELETE FROM attendance WHERE id = %s",
            (attendance_id,),
        )
        deleted = cur.rowcount
        await conn.commit()

    if deleted == 0:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Attendance record not found.",
        )

    return SessionControlResponse(success=True, message="Attendance record deleted.")

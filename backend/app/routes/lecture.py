"""
routes/lecture.py
-----------------
GET  /current-code    — get the current 6-digit code, auto-rotating every 20 s
POST /generate-code   — teacher starts a new attendance session
"""

import secrets
import string
import aiomysql
from datetime import datetime, timedelta, timezone
from fastapi import APIRouter, Depends, HTTPException, status
from app.auth import get_current_teacher
from app.database import get_db
from app.models import CodeResponse, SessionControlResponse

router = APIRouter(tags=["lecture"])

CODE_VALID_SECONDS = 20   # Each code is valid for 20 seconds


def _random_code() -> str:
    """Generate a cryptographically-adequate random 6-digit code."""
    return "".join(secrets.choice(string.digits) for _ in range(6))


async def _get_or_rotate_active_lecture(cur, now_utc: datetime) -> dict | None:
    """
    Return the active lecture row.

    If the active lecture exists but its code has expired, rotate the code in-place
    for the same lecture session so the attendance list is preserved.
    """
    await cur.execute(
        """
        SELECT lecture_id, attendance_code, expiry_time
        FROM   lectures
        WHERE  is_active = 1
        ORDER BY lecture_id DESC
        LIMIT 1
        """
    )
    lecture = await cur.fetchone()

    if not lecture:
        return None

    expiry_time = lecture["expiry_time"].replace(tzinfo=timezone.utc)
    if expiry_time > now_utc:
        lecture["expiry_time"] = expiry_time
        return lecture

    new_code = _random_code()
    new_expiry = now_utc + timedelta(seconds=CODE_VALID_SECONDS)

    await cur.execute(
        """
        UPDATE lectures
        SET attendance_code = %s,
            expiry_time = %s
        WHERE lecture_id = %s
          AND is_active = 1
        """,
        (new_code, new_expiry, lecture["lecture_id"]),
    )

    lecture["attendance_code"] = new_code
    lecture["expiry_time"] = new_expiry
    return lecture


@router.get("/current-code", response_model=CodeResponse)
async def current_code(conn=Depends(get_db), _: dict = Depends(get_current_teacher)):
    """
    Returns the current active attendance code for the session.
    If the previous code has expired, a new one is generated automatically
    for the same active lecture.
    """
    now_utc = datetime.now(timezone.utc)

    async with conn.cursor(aiomysql.DictCursor) as cur:
        row = await _get_or_rotate_active_lecture(cur, now_utc)
        if row and row["expiry_time"] <= now_utc:
            row["expiry_time"] = now_utc + timedelta(seconds=CODE_VALID_SECONDS)
        if row:
            await conn.commit()

    if not row:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="No active attendance code at the moment.",
        )

    return CodeResponse(
        code=row["attendance_code"],
        expiry_time=row["expiry_time"].replace(tzinfo=timezone.utc),
        lecture_id=row["lecture_id"],
    )


@router.post("/generate-code", response_model=CodeResponse, status_code=status.HTTP_201_CREATED)
async def generate_code(conn=Depends(get_db), _: dict = Depends(get_current_teacher)):
    """
        Teacher starts a new attendance session:
            1. Mark ALL existing lectures as inactive.
            2. Insert one new active lecture row.
            3. Return the first 20-second code for that session.

        Future calls to GET /current-code rotate the code automatically every 20 s
        while keeping the same lecture_id active.

    In production, protect this with a teacher-role JWT.
    """
    now_utc    = datetime.now(timezone.utc)
    expiry     = now_utc + timedelta(seconds=CODE_VALID_SECONDS)
    new_code   = _random_code()

    async with conn.cursor(aiomysql.DictCursor) as cur:
        # Deactivate all previous codes atomically
        await cur.execute("UPDATE lectures SET is_active = 0")

        # Create the new active lecture
        await cur.execute(
            """
            INSERT INTO lectures (attendance_code, expiry_time, is_active)
            VALUES (%s, %s, 1)
            """,
            (new_code, expiry),
        )
        new_id = cur.lastrowid
        await conn.commit()

    return CodeResponse(
        code=new_code,
        expiry_time=expiry,
        lecture_id=new_id,
    )


@router.post("/stop-session", response_model=SessionControlResponse)
async def stop_session(conn=Depends(get_db), _: dict = Depends(get_current_teacher)):
    async with conn.cursor(aiomysql.DictCursor) as cur:
        await cur.execute(
            """
            UPDATE lectures
            SET is_active = 0
            WHERE is_active = 1
            """
        )
        stopped = cur.rowcount
        await conn.commit()

    if stopped == 0:
        return SessionControlResponse(success=True, message="No active session to stop.")

    return SessionControlResponse(success=True, message="Current session stopped.")

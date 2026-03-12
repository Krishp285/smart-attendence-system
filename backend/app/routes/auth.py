"""
routes/auth.py
--------------
Student login uses roll number + name.
Teacher login uses configured credentials from the environment.
"""

import aiomysql
from fastapi import APIRouter, Depends, HTTPException, status
from app.config import settings
from app.database import get_db
from app.models import LoginRequest, LoginResponse, TeacherLoginRequest, TeacherLoginResponse
from app.auth import create_student_token, create_teacher_token

router = APIRouter(prefix="/auth", tags=["auth"])


@router.post("/login", response_model=LoginResponse)
async def login(body: LoginRequest, conn=Depends(get_db)):
    """
    Student login endpoint.

    Strategy:
      1. Try to INSERT the student (first-time registration).
      2. If the roll_number already exists, UPDATE the name so a student
         can correct a typo without needing an admin.
      3. Return a JWT — no password needed.
    """
    async with conn.cursor(aiomysql.DictCursor) as cur:
        # Upsert: register new students automatically
        await cur.execute(
            """
          INSERT INTO students (roll_number, name)
          VALUES (%s, %s) AS new_student
          ON DUPLICATE KEY UPDATE name = new_student.name
            """,
            (body.roll_number, body.name),
        )
        await conn.commit()

    token = create_student_token(body.roll_number, body.name)
    return LoginResponse(
        token=token,
        roll_number=body.roll_number,
        name=body.name,
        message="Login successful",
    )

@router.post("/teacher-login", response_model=TeacherLoginResponse)
async def teacher_login(body: TeacherLoginRequest):
    if (
        body.username != settings.TEACHER_USERNAME
        or body.password != settings.TEACHER_PASSWORD
    ):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid teacher credentials",
        )

    return TeacherLoginResponse(
        token=create_teacher_token(body.username),
        username=body.username,
        message="Teacher login successful",
    )

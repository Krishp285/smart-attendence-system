# ✦ Smart Attendance System

A scalable, production-ready attendance system designed for large classrooms
(up to **800 concurrent students**).

---

## Tech Stack

| Layer     | Technology                        |
|-----------|-----------------------------------|
| Backend   | Python · FastAPI · async/await    |
| Database  | MySQL (InnoDB, async pool)        |
| Frontend  | React 18 · functional components  |
| Auth      | JWT (student + teacher portals)   |
| API       | REST · JSON                       |

---

## Attendance Rules

- Student attendance now requires both conditions:
- The student must enter the current 6-digit attendance code.
- The attendance request must come from the configured college network IP range.

This is configured in [backend/.env.example](d:/smart-attendance/backend/.env.example) with:

```env
REQUIRE_COLLEGE_WIFI=true
COLLEGE_WIFI_CIDRS=127.0.0.1/32,::1/128
```

Replace `COLLEGE_WIFI_CIDRS` with your actual college Wi-Fi subnet ranges in production, for example `10.20.0.0/16,10.21.0.0/16`.

---

## Project Structure

```
smart-attendance/
├── schema.sql                      ← MySQL DDL (run first)
│
├── backend/
│   ├── main.py                     ← FastAPI app + lifespan hooks
│   ├── requirements.txt
│   ├── .env.example                ← copy to .env and fill in
│   └── app/
│       ├── config.py               ← pydantic-settings config
│       ├── database.py             ← async aiomysql pool
│       ├── models.py               ← pydantic request/response schemas
│       ├── auth.py                 ← JWT helpers + FastAPI dependency
│       └── routes/
│           ├── auth.py             ← POST /auth/login
│           ├── attendance.py       ← POST /submit-attendance  GET /attendance-list
│           └── lecture.py          ← GET /current-code  POST /generate-code
│
└── frontend/
    ├── package.json
    ├── .env.example                ← copy to .env and set API URL
    └── src/
        ├── index.js
        ├── App.js                  ← hash-based routing (no library)
        ├── api.js                  ← all fetch calls in one place
        ├── styles.css              ← global dark-industrial theme
        └── pages/
            ├── StudentPage.js      ← login → submit code
            └── TeacherDashboard.js ← generate code + live table
```

---

## API Endpoints

| Method | Path                  | Auth    | Description                        |
|--------|-----------------------|---------|------------------------------------|
| POST   | `/auth/login`         | None    | Student login with roll number + name |
| POST   | `/auth/teacher-login` | None    | Teacher login with configured credentials |
| POST   | `/generate-code`      | Teacher | Teacher starts a rotating attendance session |
| GET    | `/current-code`       | Teacher | Get active code + expiry time      |
| POST   | `/submit-attendance`  | Bearer  | Student marks attendance           |
| GET    | `/my-attendance`      | Student | Student views their attendance history |
| GET    | `/attendance-list`    | Teacher | Teacher views current session records |
| GET    | `/attendance-day-list`| Teacher | Teacher views all marked students for a day |
| GET    | `/attendance-sheet`   | Teacher | Teacher views day-wise sheet for all students |

Teacher credentials are configured in [backend/.env.example](d:/smart-attendance/backend/.env.example):

```env
TEACHER_USERNAME=teacher
TEACHER_PASSWORD=teacher123
```

### Request / Response Examples

**POST /auth/login**
```json
// Request
{ "roll_number": "CS2024001", "name": "Alice Kumar" }

// Response
{ "token": "eyJ...", "roll_number": "CS2024001", "name": "Alice Kumar", "message": "Login successful" }
```

**POST /submit-attendance**
```json
// Request  (Authorization: Bearer <token>)
{ "roll_number": "CS2024001", "name": "Alice Kumar", "attendance_code": "483921" }

// Success
{ "success": true, "message": "Attendance marked successfully!" }

// Error examples
{ "detail": "Incorrect attendance code." }
{ "detail": "Attendance already marked for this session." }
{ "detail": "No active attendance session. Ask your teacher to generate a code." }
```

**POST /generate-code**
```json
// Response
{ "code": "739104", "expiry_time": "2024-09-01T10:05:00Z", "lecture_id": 42 }
```

---

## Anti-Cheat Logic

```
Student submits code
        │
        ▼
  JWT token valid?  ──NO──▶  401 Unauthorized
        │YES
        ▼
  JWT roll == body roll?  ──NO──▶  403 Forbidden
        │YES
        ▼
  Request from college Wi-Fi?  ──NO──▶  403 Forbidden
        │YES
        ▼
  Active lecture exists & not expired?  ──NO──▶  400 Bad Request
        │YES
        ▼
  Submitted code == active code?  ──NO──▶  400 Bad Request
        │YES
        ▼
  Already marked this lecture?  ──YES──▶  409 Conflict
        │NO
        ▼
  INSERT attendance row
  (UNIQUE constraint as final guard)  ──FAIL──▶  409 Conflict
        │OK
        ▼
  ✓ Attendance marked
```

---

## Database Schema

```sql
-- Students — auto-registered on first login
CREATE TABLE students (
    id          INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    roll_number VARCHAR(20)  NOT NULL UNIQUE,
    name        VARCHAR(100) NOT NULL,
    created_at  DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
    INDEX idx_roll_number (roll_number)
);

-- Lectures — one row per attendance session
CREATE TABLE lectures (
    lecture_id      INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    attendance_code CHAR(6)      NOT NULL,
    expiry_time     DATETIME     NOT NULL,
    created_at      DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
    is_active       TINYINT(1)   NOT NULL DEFAULT 1,
    INDEX idx_code_active (attendance_code, is_active),
    INDEX idx_expiry (expiry_time)
);

-- Attendance — UNIQUE prevents double-marking
CREATE TABLE attendance (
    id          INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    roll_number VARCHAR(20)  NOT NULL,
    lecture_id  INT UNSIGNED NOT NULL,
    timestamp   DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE KEY uq_roll_lecture (roll_number, lecture_id),
    FOREIGN KEY (roll_number) REFERENCES students(roll_number),
    FOREIGN KEY (lecture_id)  REFERENCES lectures(lecture_id)
);
```

---

## How to Run Locally

### Prerequisites

- Python 3.11+
- Node.js 18+
- MySQL 8.0+

---

### Step 1 — MySQL setup

```bash
# Start MySQL and log in
mysql -u root -p

# Run the schema
source /path/to/smart-attendance/schema.sql
```

---

### Step 2 — Backend

```bash
cd smart-attendance/backend

# Create virtual environment
python -m venv venv
source venv/bin/activate        # Windows: venv\Scripts\activate

# Install dependencies
pip install -r requirements.txt

# Configure environment
cp .env.example .env
# Edit .env → set DB_PASSWORD, SECRET_KEY, etc.

# Run (auto-reloads on file changes)
uvicorn main:app --reload --host 0.0.0.0 --port 8000

# Interactive API docs available at:
# http://localhost:8000/docs
```

---

### Step 3 — Frontend

```bash
cd smart-attendance/frontend

# Configure environment
cp .env.example .env
# .env should contain: REACT_APP_API_URL=http://localhost:8000

# Install and start
npm install
npm start

# Opens at http://localhost:3000
```

---

### Step 4 — Usage

1. **Teacher** opens `http://localhost:3000/#/teacher`
2. Teacher clicks **Generate New Code** — a 6-digit code appears with a 60 s countdown
3. **Students** open `http://localhost:3000` (or `/#/`)
4. Each student enters their Roll Number + Name → clicks Continue
5. Students type the displayed code → click **Mark Attendance ✓**
6. Teacher dashboard updates every 5 seconds showing new arrivals

---

## High-Traffic Design (800 Students)

| Concern            | Solution                                                      |
|--------------------|---------------------------------------------------------------|
| DB connections     | aiomysql pool (min 10, max 100) — shared across all coroutines|
| Async I/O          | All route handlers are `async def` — no thread blocking       |
| Duplicate guard    | DB-level `UNIQUE KEY (roll_number, lecture_id)` — race-safe   |
| Minimal payload    | Only 3 fields submitted per attendance request                |
| Index strategy     | Composite indexes on hot query columns                        |
| Concurrency        | uvicorn with multiple workers: `--workers 4`                  |

For production at scale, also consider:
- **Redis** for in-memory active code caching (reduces DB reads)
- **Load balancer** (nginx / AWS ALB) in front of multiple uvicorn instances
- **MySQL replica** for read queries (attendance-list)

---

## Production Checklist

- [ ] Change `SECRET_KEY` to a long random string (`openssl rand -hex 32`)
- [ ] Restrict `ALLOWED_ORIGINS` to your actual frontend domain
- [ ] Add teacher-role JWT to `/generate-code` route
- [ ] Run uvicorn with `--workers 4` (or use gunicorn + uvicorn workers)
- [ ] Enable MySQL SSL connections
- [ ] Set `DB_PASSWORD` to a strong password
- [ ] Put behind HTTPS (Let's Encrypt / AWS ACM)

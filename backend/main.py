"""
main.py
-------
FastAPI application entry point.

Startup:  creates the async MySQL connection pool.
Shutdown: gracefully closes the pool.
"""

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from contextlib import asynccontextmanager

from app.config import settings
from app.database import create_pool, close_pool
from app.routes.auth import router as auth_router
from app.routes.attendance import router as attendance_router
from app.routes.lecture import router as lecture_router


@asynccontextmanager
async def lifespan(app: FastAPI):
    """Create DB pool on startup; close it on shutdown."""
    await create_pool()
    yield
    await close_pool()


app = FastAPI(
    title="Smart Attendance System",
    description="Scalable async attendance system for large classrooms (800+ students)",
    version="1.0.0",
    lifespan=lifespan,
)

# ── CORS ──────────────────────────────────────────────────────────
app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.origins_list,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# ── Routers ───────────────────────────────────────────────────────
app.include_router(auth_router)        # POST /auth/login
app.include_router(lecture_router)     # GET  /current-code, POST /generate-code
app.include_router(attendance_router)  # POST /submit-attendance, GET /attendance-list


@app.get("/health")
async def health():
    """Simple health check endpoint."""
    return {"status": "ok", "service": "Smart Attendance System"}

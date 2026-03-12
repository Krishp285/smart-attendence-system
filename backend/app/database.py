"""
database.py
-----------
Manages a shared async MySQL connection pool using aiomysql.

A single pool (sized for 800 concurrent users) is created at
startup and cleanly closed at shutdown.  All route handlers
acquire a connection from the pool via `get_db()`.
"""

import aiomysql
from app.config import settings

# Module-level pool reference shared across the process
_pool: aiomysql.Pool | None = None


async def create_pool() -> None:
    """Create the connection pool.  Called once during app startup."""
    global _pool
    _pool = await aiomysql.create_pool(
        host=settings.DB_HOST,
        port=settings.DB_PORT,
        user=settings.DB_USER,
        password=settings.DB_PASSWORD,
        db=settings.DB_NAME,
        charset="utf8mb4",
        autocommit=False,        # explicit commits for safety
        minsize=10,              # keep 10 connections warm
        maxsize=100,             # up to 100 concurrent DB connections
        pool_recycle=3600,       # recycle stale connections every hour
        connect_timeout=5,
    )


async def close_pool() -> None:
    """Gracefully close all pool connections on shutdown."""
    global _pool
    if _pool:
        _pool.close()
        await _pool.wait_closed()


async def get_db():
    """
    FastAPI dependency — yields an aiomysql connection.

    Usage in a route:
        async def my_route(conn = Depends(get_db)):
            async with conn.cursor(aiomysql.DictCursor) as cur:
                await cur.execute(...)
    """
    if _pool is None:
        raise RuntimeError("Database pool is not initialised")
    async with _pool.acquire() as conn:
        try:
            yield conn
        finally:
            # Reset any open transaction before returning the connection to the pool.
            await conn.rollback()

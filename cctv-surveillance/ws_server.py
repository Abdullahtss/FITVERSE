"""
Standalone FastAPI + Socket.IO server for this service.

Deliberately its own server rather than reusing copy_avatar_new1's Node
Socket.IO instance — wiring a Python alert straight into that server would
mean editing socketHandlers.js (an existing file this project was asked
not to touch). Any dashboard (the existing trainer dashboard, a new
"Command Center" page, or just this repo's included debug viewer) can
connect to this server directly and listen for the `cctv:alert` event.
"""

import asyncio

import socketio
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from alerts import Alert, AlertLog

sio = socketio.AsyncServer(async_mode="asgi", cors_allowed_origins="*")
app = FastAPI(title="FitVerse CCTV Surveillance")
app.add_middleware(CORSMiddleware, allow_origins=["*"], allow_methods=["*"], allow_headers=["*"])

socket_app = socketio.ASGIApp(sio, other_asgi_app=app)

alert_log = AlertLog()

# Captured at startup so worker threads can safely schedule emits onto the
# asyncio loop FastAPI/uvicorn is running (python-socketio's AsyncServer
# must only be driven from within that loop).
_main_loop: asyncio.AbstractEventLoop | None = None


@app.on_event("startup")
async def _capture_loop():
    global _main_loop
    _main_loop = asyncio.get_running_loop()


@app.get("/health")
def health():
    return {"status": "ok"}


@app.get("/alerts")
def get_alerts(limit: int = 50):
    return {"alerts": alert_log.recent(limit)}


@sio.event
async def connect(sid, environ):
    print(f"[ws] dashboard connected: {sid}")


@sio.event
async def disconnect(sid):
    print(f"[ws] dashboard disconnected: {sid}")


def dispatch_alert(alert: Alert):
    """Thread-safe: call this from a camera worker thread."""
    alert_log.record(alert)
    print(f"[ALERT] camera={alert.camera_id} person#{alert.track_id} "
          f"exercise={alert.exercise_name} score={alert.score} joints={alert.flagged_joints}")

    if _main_loop is None:
        return  # server not up yet (e.g. during local testing of main.py alone)
    asyncio.run_coroutine_threadsafe(sio.emit("cctv:alert", alert.to_dict()), _main_loop)

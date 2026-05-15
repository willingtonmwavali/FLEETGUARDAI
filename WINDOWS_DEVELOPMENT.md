# Windows Development

This project has two useful development modes:

- Live dashboard mode: `live_backend.py` plus the Next.js app in `frontend/`.
- Full stack mode: the larger FastAPI/ML modules under `app/`, intended for Python 3.11.

## Prerequisites

- Node.js 18.17 or newer.
- Python 3.11 for the full stack.
- Python 3.12+ is acceptable for live dashboard mode.

PowerShell may block `npm.ps1` on some machines. Use `npm.cmd` or the included PowerShell scripts.

## Setup

```powershell
.\setup_windows.cmd
```

For the full ML/API dependency set:

```powershell
.\setup_windows.cmd -Full
```

Full mode intentionally requires Python 3.11 because `requirements.txt` pins older scientific packages.

## Run

Start the backend:

```powershell
.\start_backend_windows.cmd
```

Start the frontend in another terminal:

```powershell
.\start_frontend_windows.cmd
```

Open:

```text
http://localhost:3000
```

The backend health endpoint is:

```text
http://localhost:8001/health
```

Stop both dev servers:

```powershell
.\stop_dev_windows.cmd
```

## Useful Checks

```powershell
venv\Scripts\python.exe -m pip check
venv\Scripts\python.exe -c "import live_backend; print('backend import ok')"
npm.cmd run build --prefix frontend
```

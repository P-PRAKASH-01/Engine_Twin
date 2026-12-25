# ENGINE-TWIN — AI-Enabled Digital Twin for Aero Piston Engines (MALE UAV)

**Project:** ENGINE-TWIN  
**Domain:** AI-Enabled Digital Twin for Health Monitoring, Fault Prediction, and Mission Reliability Enhancement of Aero Piston Engines used in Medium-Altitude Long-Endurance (MALE) Unmanned Aerial Vehicles (UAVs).  
**Active Production Digital Twin Root:** [`Engine/v0.2/`](./Engine/v0.2/)  
**Status:** Full-Stack Operational (FastAPI Diagnostic Service + React/Three.js 3D Cockpit & Simulation)

---

> [!IMPORTANT]
> **SIMULATION-FIRST RESEARCH & DEVELOPMENT DISCLAIMER**  
> All engine models, telemetry data, thermal responses, sensor readings, and fault signatures in this project are generated using a physics-informed synthetic aero piston engine simulator (Dataset v0.2.0, 960 flight scenarios across 30 engines).  
> These models and indices **do not** claim validation on physical aircraft engines, FAA/EASA airworthiness certification, or production Remaining Useful Life (RUL) prognostic clearance.

---

## 1. System Architecture Overview

The workspace is organized into a modular full-stack digital twin architecture:

```text
Digital Twin/                                  # Workspace Root
├── README.md                                  # (This file) Project entry point
├── PROJECT_STRUCTURE.md                       # Comprehensive directory blueprint
├── requirements.txt                           # Shared ML & backend dependencies
├── run_backend.bat                            # Windows batch launch script for FastAPI backend
├── run_backend.ps1                            # PowerShell launch script for FastAPI backend
│
├── models/                                    # CONSOLIDATED MODELS & RESEARCH PHASES
│   ├── README.md                              # Model guide & phase summary
│   ├── scenario_heldout_classifier.joblib     # Production 80-tree Random Forest Multi-Class Classifier
│   ├── engine_heldout_classifier.joblib       # Production Engine-Held-Out Classifier Pipeline
│   └── phases/                                # Phase-by-phase directories (phase1 – phase4)
│
├── config/                                    # Workspace configuration
│   └── workspace_config.json
│
├── docs/                                    # System Architecture & Technical Specifications
│   ├── architecture/overview.md               # Digital twin mathematical formulation
│   ├── dataset/dataset_spec.md                # 960-scenario synthetic dataset specification
│   ├── experiments/phase_summary.md           # Progression from Phase 1 through Phase 4C
│   └── frontend-backend-contract.md           # REST & WebSocket streaming protocol
│
├── backend/                                   # FastAPI Digital Twin Backend (port 8000)
│   ├── README.md                              # Backend developer guide
│   └── app/main.py                            # /api/health, /api/predict, /api/scenarios, /api/engines
│
├── frontend/                                  # React + Vite + TypeScript + Three.js Cockpit (port 3000)
│   ├── package.json                           # React 18, Vite, Tailwind, Recharts, Three.js
│   ├── public/models/                         # 3D glTF 2.0 (.glb) MALE UAV 4-Stroke Boxer Engine
│   └── src/                                   # Real-time cockpit, 3D GLB twin, kinematics, charts
│
├── scripts/                                   # Workspace Automation
│   └── validate_workspace.py                  # Automated architecture & test verification
│
├── Engine/                                    # Synthetic Aero-Piston Dataset v0.2 Generation
│   ├── configs/                               # Parameter limits & diagnostic thresholds
│   ├── metadata/                              # Scenario manifests, engine pool, dataset card
│   └── v0.2/                                  # v0.2 baseline telemetry data, scripts, and tests
│
└── report/                                    # Academic & Research Deliverables
    └── ENGINE_TWIN_Project_Report.pdf         # Comprehensive project technical report
```

---

## 2. Key Capabilities

### 2.1. Interactive 3D CAD & Kinematic Digital Twin
1. **Home Page 3D GLB Viewer ([`EngineGlbViewer.tsx`](./frontend/src/components/EngineGlbViewer.tsx)):**  
   Renders the 4-stroke horizontally opposed turbocharged boxer engine ([`male_uav_4stroke_engine.glb`](./frontend/public/models/male_uav_4stroke_engine.glb)) with PBR studio lighting, damped orbit controls, and live floating telemetry badges.
2. **Hybrid 3D Simulation Twin ([`Engine3DCanvas.tsx`](./frontend/src/features/simulation/Engine3DCanvas.tsx)):**  
   Combines the 11-assembly glTF 2.0 CAD exterior with live internal 4-stroke kinematics inside translucent cylinder bores (crankshaft, 4 pistons, connecting rods, valves, spark flashes, and stroke-colored combustion gas), CHT/EGT thermal heating glow, a 3-blade aerodynamic propeller (`2.43` reduction ratio), **X-Ray** mode, **Explode** view, and camera presets.

### 2.2. Health Monitoring, Telemetry & Fault Diagnostics
1. **Engine Health Index (EHI, 0–100):**  
   Tracks deviation across 10 physical channels (`RPM`, `MAP`, `CHT`, `EGT`, `Oil Temp`, `Oil Pressure`, `Fuel Flow`, `Power`, `Torque`, `Vibration`) against a dynamic healthy baseline conditioned on operating inputs.
2. **Sensor Data Quality Index (SDQI, 0–100):**  
   Evaluates sensor plausibility, rate-of-change, stuck signals, and dropout (`NaN`-safe handling in `/api/predict`) with clear `OK` / `WARN` / `FAULT` indicators in [`ChannelGrid.tsx`](./frontend/src/components/instruments/ChannelGrid.tsx).
3. **Interactive Telemetry & Baseline Trends ([`LiveTelemetryChart.tsx`](./frontend/src/features/simulation/LiveTelemetryChart.tsx)):**  
   Supports normalized multi-channel overview with engineering-unit tooltips, single-channel focus (`°C`, `bar`, `mm/s`, `RPM`, `kg/h`), and a **Predicted Trend** overlay comparing live readings against the Digital Twin baseline.
4. **8-Class Fault Diagnosis Classifier:**  
   Random Forest pipeline (`39` features) detecting:
   - `normal`
   - `combustion_irregularity`
   - `thermal_abnormality`
   - `efficiency_degradation`
   - `sensor_bias`
   - `sensor_drift`
   - `sensor_stuck`
   - `sensor_dropout`

---

## 3. Quickstart & Verification

### 3.1. Install Dependencies
```bash
# Python backend & ML dependencies
pip install -r requirements.txt

# Frontend dependencies
cd frontend
npm install
```

### 3.2. Run the Full-Stack Application
Start the FastAPI backend (`http://127.0.0.1:8000`) and Vite frontend (`http://127.0.0.1:3000`):
```bash
# Terminal 1 — Backend API (from workspace root)
python -m uvicorn backend.app.main:app --host 127.0.0.1 --port 8000

# Terminal 2 — Frontend UI
cd frontend
npm run dev -- --host 127.0.0.1 --port 3000
```
Open `http://127.0.0.1:3000/` in your browser (Vite proxies `/api` and `/ws` requests to `localhost:8000`).

### 3.3. Run Automated Tests & Builds
```bash
# Frontend unit tests (25 tests across 5 files) & production build
cd frontend
npx vitest run
npm run build

# Dataset & core engine unit tests (from workspace root)
python scripts/validate_workspace.py
python -m unittest discover -s Engine/v0.2/tests
```

---

## 4. Key Documentation Links
- **System Architecture:** [`docs/architecture/overview.md`](./docs/architecture/overview.md)
- **API & Streaming Contract:** [`docs/frontend-backend-contract.md`](./docs/frontend-backend-contract.md)
- **Dataset Specification:** [`docs/dataset/dataset_spec.md`](./docs/dataset/dataset_spec.md)
- **Phase 1–4C Experimental Summary:** [`docs/experiments/phase_summary.md`](./docs/experiments/phase_summary.md)
- **Phase 4C Audit Report:** [`Engine/v0.2/reports/diagnostics_v0.2/phase_4c/phase4c_audit_report.md`](./Engine/v0.2/reports/diagnostics_v0.2/phase_4c/phase4c_audit_report.md)
- **File Inventory:** [`Engine/v0.2/FILE_INVENTORY.csv`](./Engine/v0.2/FILE_INVENTORY.csv)

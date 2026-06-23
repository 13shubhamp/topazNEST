# ADR 001: Stack choices and coordinate origin

**Status:** Accepted  
**Date:** 2026-06-20

## Context

TopazNEST is local-first sheet nesting for a 2500×6500 mm fiber laser bed. We need stack decisions that support browser demo + desktop production, sub-0.1 mm fidelity, and phased delivery.

## Decisions

| Item | Choice | Rationale |
|------|--------|-----------|
| UI framework | **Vite + React + TypeScript (strict)** | Canvas-heavy nesting UI; simpler than Expo for desktop-first shop floor |
| Session state | **Zustand** | Nest editor undo/redo, selection — lightweight |
| Persistence | **SQLite** via repository abstraction | Browser: sql.js (MVP) → wa-sqlite + OPFS (hardening). Desktop: better-sqlite3 via Tauri |
| Nest engine | **WASM stub → jagua-rs / Sparrow** | Client-only anytime algorithm; stub enables vertical slice |
| Geometry | Custom mm types + future clipper-lib | Precision-first; clipper added when kerf/offset needed |
| Desktop | **Tauri 2** (deferred wiring) | Preferred per PRD; web build is demo/estimating |
| DXF export | Custom minimal writer (MVP) | Layered CUT/MARK output; replace with dedicated lib if CAM needs more |
| SVG parse | Custom contour assembler | svg-path d-string parsing + shape primitives |

### Coordinate origin

**Internal canonical space: millimeters, bottom-left origin, +X right, +Y up.**

Rationale:
- Matches DXF/CAM convention used by laser post-processors.
- Machine bed origin aligns with bottom-left corner of sheet.
- SVG import converts from SVG top-left viewport to bottom-left mm.
- Canvas preview applies a Y-flip transform so operators see familiar top-down view while internal numbers stay CAM-compatible.

Precision: store coordinates as IEEE doubles; round only at export boundary to 3 decimal places (0.001 mm << 0.1 mm tolerance).

## Consequences

- All geometry services use `Point2d { x, y }` in mm, bottom-left.
- SVG import must document unit detection and apply scale factors explicitly.
- Preview canvas uses `ctx.scale(zoom, -zoom)` with translate for Y-flip.
- Export reads the same mm values as preview — no re-layout at export time.

## Alternatives considered

- **Top-left origin:** Rejected — forces Y-flip at every DXF export.
- **Expo RN Web:** Rejected for MVP — nesting canvas + Tauri path is cleaner with Vite.

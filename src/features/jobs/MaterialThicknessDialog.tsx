import { useEffect, useMemo, useState } from 'react'
import type { SheetMaterialSpec } from './materialSpecs'

interface MaterialThicknessDialogProps {
  open: boolean
  fileCount: number
  subtitle?: string
  specs: SheetMaterialSpec[]
  initialSpec: SheetMaterialSpec
  onConfirm: (spec: SheetMaterialSpec) => void
  onCancel: () => void
}

export function MaterialThicknessDialog({
  open,
  fileCount,
  subtitle,
  specs,
  initialSpec,
  onConfirm,
  onCancel,
}: MaterialThicknessDialogProps) {
  const materials = useMemo(
    () => [...new Set(specs.map((s) => s.material))].sort(),
    [specs],
  )

  const [material, setMaterial] = useState(initialSpec.material)
  const [thicknessMm, setThicknessMm] = useState(initialSpec.thicknessMm)

  useEffect(() => {
    if (open) {
      setMaterial(initialSpec.material)
      setThicknessMm(initialSpec.thicknessMm)
    }
  }, [open, initialSpec.material, initialSpec.thicknessMm])

  const thicknessOptions = useMemo(
    () => specs.filter((s) => s.material === material),
    [specs, material],
  )

  useEffect(() => {
    if (!open) return
    if (!thicknessOptions.some((s) => s.thicknessMm === thicknessMm)) {
      setThicknessMm(thicknessOptions[0]?.thicknessMm ?? initialSpec.thicknessMm)
    }
  }, [open, material, thicknessOptions, thicknessMm, initialSpec.thicknessMm])

  if (!open) return null

  const selected =
    specs.find((s) => s.material === material && s.thicknessMm === thicknessMm) ??
    thicknessOptions[0] ??
    initialSpec

  return (
    <div className="dialog-backdrop" role="presentation" onClick={onCancel}>
      <div
        className="dialog-panel"
        role="dialog"
        aria-modal="true"
        aria-labelledby="material-dialog-title"
        onClick={(e) => e.stopPropagation()}
      >
        <h2 id="material-dialog-title">Sheet type</h2>
        <p className="dialog-subtitle">
          {subtitle ??
            `${fileCount} file${fileCount === 1 ? '' : 's'} — match inventory stock.`}
        </p>

        {specs.length === 0 ? (
          <p className="status-text">No stock in inventory. Upload inventory CSV first.</p>
        ) : (
          <>
            <label className="field">
              Material
              <select value={material} onChange={(e) => setMaterial(e.target.value)}>
                {materials.map((m) => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                ))}
              </select>
            </label>
            <label className="field">
              Thickness (mm)
              <select
                value={thicknessMm}
                onChange={(e) => setThicknessMm(Number(e.target.value))}
              >
                {thicknessOptions.map((s) => (
                  <option key={s.thicknessMm} value={s.thicknessMm}>
                    {s.thicknessMm} mm
                  </option>
                ))}
              </select>
            </label>
            <p className="dialog-selection">{selected.label}</p>
          </>
        )}

        <div className="btn-row">
          <button
            type="button"
            className="btn btn-primary"
            disabled={specs.length === 0}
            onClick={() => onConfirm(selected)}
          >
            Add parts
          </button>
          <button type="button" className="btn btn-secondary" onClick={onCancel}>
            Cancel
          </button>
        </div>
      </div>
    </div>
  )
}

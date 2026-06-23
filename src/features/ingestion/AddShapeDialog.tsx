import { useEffect, useMemo, useState } from 'react'
import {
  buildPrimitiveShape,
  type LengthUnit,
  type PrimitiveShapeKind,
  type PrimitiveShapeParams,
} from './primitiveShapes'

interface AddShapeDialogProps {
  open: boolean
  onConfirm: (params: PrimitiveShapeParams) => void
  onCancel: () => void
}

const SHAPE_OPTIONS: { kind: PrimitiveShapeKind; label: string; hint: string }[] = [
  { kind: 'square', label: 'Square', hint: 'Equal side length' },
  { kind: 'rectangle', label: 'Rectangle', hint: 'Length and width' },
  { kind: 'triangle', label: 'Triangle', hint: 'Right triangle — base and height' },
]

export function AddShapeDialog({ open, onConfirm, onCancel }: AddShapeDialogProps) {
  const [kind, setKind] = useState<PrimitiveShapeKind>('square')
  const [unit, setUnit] = useState<LengthUnit>('mm')
  const [primary, setPrimary] = useState('50')
  const [secondary, setSecondary] = useState('30')
  const [error, setError] = useState('')

  useEffect(() => {
    if (open) {
      setKind('square')
      setUnit('mm')
      setPrimary('50')
      setSecondary('30')
      setError('')
    }
  }, [open])

  const previewLabel = useMemo(() => {
    const p = Number(primary)
    const s = Number(secondary)
    if (!Number.isFinite(p) || p <= 0) return ''
    if (kind !== 'square' && (!Number.isFinite(s) || s <= 0)) return ''
    try {
      return buildPrimitiveShape({
        kind,
        unit,
        primary: p,
        secondary: kind === 'square' ? undefined : s,
      }).label
    } catch {
      return ''
    }
  }, [kind, unit, primary, secondary])

  if (!open) return null

  const primaryLabel =
    kind === 'square' ? 'Side length' : kind === 'rectangle' ? 'Length' : 'Base'
  const secondaryLabel = kind === 'rectangle' ? 'Width' : 'Height'

  const handleConfirm = () => {
    const p = Number(primary)
    const s = Number(secondary)
    if (!Number.isFinite(p) || p <= 0) {
      setError('Enter a positive dimension')
      return
    }
    if (kind !== 'square' && (!Number.isFinite(s) || s <= 0)) {
      setError('Enter positive length and width')
      return
    }
    try {
      buildPrimitiveShape({
        kind,
        unit,
        primary: p,
        secondary: kind === 'square' ? undefined : s,
      })
      onConfirm({
        kind,
        unit,
        primary: p,
        secondary: kind === 'square' ? undefined : s,
      })
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Invalid dimensions')
    }
  }

  return (
    <div className="dialog-backdrop" role="presentation" onClick={onCancel}>
      <div
        className="dialog-panel"
        role="dialog"
        aria-modal="true"
        aria-labelledby="shape-dialog-title"
        onClick={(e) => e.stopPropagation()}
      >
        <h2 id="shape-dialog-title">Add shape</h2>
        <p className="dialog-subtitle">Draw a basic cut outline — dimensions are converted to mm for nesting.</p>

        <div className="shape-type-grid">
          {SHAPE_OPTIONS.map((option) => (
            <button
              key={option.kind}
              type="button"
              className={`btn btn-secondary shape-type-btn${kind === option.kind ? ' btn-active' : ''}`}
              onClick={() => setKind(option.kind)}
            >
              <span className="shape-type-label">{option.label}</span>
              <span className="shape-type-hint">{option.hint}</span>
            </button>
          ))}
        </div>

        <label className="field">
          Unit
          <select value={unit} onChange={(e) => setUnit(e.target.value as LengthUnit)}>
            <option value="mm">Millimeters (mm)</option>
            <option value="cm">Centimeters (cm)</option>
            <option value="in">Inches (in)</option>
          </select>
        </label>

        <label className="field">
          {primaryLabel}
          <input
            type="number"
            min={0.01}
            step="any"
            value={primary}
            onChange={(e) => setPrimary(e.target.value)}
          />
        </label>

        {kind !== 'square' && (
          <label className="field">
            {secondaryLabel}
            <input
              type="number"
              min={0.01}
              step="any"
              value={secondary}
              onChange={(e) => setSecondary(e.target.value)}
            />
          </label>
        )}

        {previewLabel && <p className="dialog-selection">{previewLabel}</p>}
        {error && <p className="status-text dialog-error">{error}</p>}

        <div className="btn-row">
          <button type="button" className="btn btn-primary" onClick={handleConfirm}>
            Continue
          </button>
          <button type="button" className="btn btn-secondary" onClick={onCancel}>
            Cancel
          </button>
        </div>
      </div>
    </div>
  )
}

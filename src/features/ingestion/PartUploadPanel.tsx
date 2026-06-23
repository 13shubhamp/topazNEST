import { useMemo, useState } from 'react'
import { pickPartFilesWeb, readPartFile, type PickedPartFile } from './pickPartFile'
import { parsePartFile } from './parsePartFile'
import { validateParsedParts } from './svgValidator'
import { useNestEditorStore } from '../nesting/nestEditorStore'
import type { DbHandle } from '../../services/db/connection'
import {
  savePart,
  saveSourceFile,
} from '../../services/db/repositories/instances'
import { persistDb } from '../../services/db/connection'
import type { ParsedPart } from './partTypes'
import { MaterialThicknessDialog } from '../jobs/MaterialThicknessDialog'
import {
  defaultMaterialSpec,
  formatMaterialSpec,
  type SheetMaterialSpec,
} from '../jobs/materialSpecs'
import { listInventoryMaterialSpecs } from '../jobs/inventoryMaterialSpecs'
import { getCuttingInstance } from '../../services/db/repositories/instances'
import { groupPartsByMaterial } from '../jobs/materialGrouping'
import { HelpTip } from '../../components/HelpTip'

interface PartUploadPanelProps {
  db: DbHandle
  instanceId: string
  inventoryVersion: number
  onMaterialChange?: () => void
}

export function PartUploadPanel({
  db,
  instanceId,
  inventoryVersion,
  onMaterialChange,
}: PartUploadPanelProps) {
  const [status, setStatus] = useState<string>('')
  const [warnings, setWarnings] = useState<string[]>([])
  const [pendingFiles, setPendingFiles] = useState<PickedPartFile[]>([])
  const [dialogOpen, setDialogOpen] = useState(false)

  const addParts = useNestEditorStore((s) => s.addParts)
  const removePart = useNestEditorStore((s) => s.removePart)
  const parts = useNestEditorStore((s) => s.parts)
  const quantities = useNestEditorStore((s) => s.quantities)
  const setQuantity = useNestEditorStore((s) => s.setQuantity)

  const inventorySpecs = useMemo(
    () => listInventoryMaterialSpecs(db),
    [db, inventoryVersion],
  )

  const instance = getCuttingInstance(db, instanceId)
  const currentSpec: SheetMaterialSpec = instance
    ? {
        material: instance.material,
        thicknessMm: instance.thickness_mm,
        label: formatMaterialSpec(instance.material, instance.thickness_mm),
      }
    : defaultMaterialSpec()

  const processFiles = async (files: PickedPartFile[], spec: SheetMaterialSpec) => {
    const newParts: ParsedPart[] = []
    const newWarnings: string[] = []
    const errors: string[] = []

    for (const file of files) {
      try {
        setStatus(`Parsing ${file.filename}…`)
        const { text, bytes } = await readPartFile(file.file)
        const parsed = parsePartFile(text, file.filename)
        const validation = validateParsedParts(parsed.parts)

        newWarnings.push(
          ...parsed.warnings.map((w) => `${file.filename}: ${w.message}`),
          ...validation.warnings.map((w) => `${file.filename}: ${w.message}`),
        )

        if (!validation.valid) {
          errors.push(
            `${file.filename}: ${validation.errors.map((e) => e.message).join('; ')}`,
          )
          continue
        }

        const sourceFileId = saveSourceFile(
          db,
          instanceId,
          file.filename,
          bytes,
          [
            ...parsed.warnings.map((w) => w.message),
            ...validation.warnings.map((w) => w.message),
          ],
        )

        for (const part of parsed.parts) {
          const partId = savePart(
            db,
            sourceFileId,
            instanceId,
            part.label,
            JSON.stringify(part.geometry),
            1,
            part.layer,
          )
          newParts.push({
            ...part,
            id: partId,
            label: `${part.label} (${file.filename})`,
            material: spec.material,
            thicknessMm: spec.thicknessMm,
          })
        }
      } catch (err) {
        errors.push(
          `${file.filename}: ${err instanceof Error ? err.message : 'Parse failed'}`,
        )
      }
    }

    if (newParts.length > 0) {
      addParts(newParts)
      persistDb(db)
      onMaterialChange?.()
    }

    setWarnings((prev) => [...prev, ...newWarnings])

    if (errors.length > 0 && newParts.length === 0) {
      setStatus(`Failed: ${errors.join(' · ')}`)
      return
    }

    const fileWord = files.length === 1 ? 'file' : 'files'
    const partWord = newParts.length === 1 ? 'part' : 'parts'
    const summary = `Added ${newParts.length} ${partWord} for ${formatMaterialSpec(spec.material, spec.thicknessMm)} from ${files.length} ${fileWord}`
    setStatus(errors.length > 0 ? `${summary} (${errors.length} failed)` : summary)
  }

  const handleUpload = async () => {
    setStatus('Opening file picker…')
    const picked = await pickPartFilesWeb()
    if (picked.length === 0) {
      setStatus('Upload cancelled')
      return
    }
    setPendingFiles(picked)
    setDialogOpen(true)
  }

  const handleDialogConfirm = async (spec: SheetMaterialSpec) => {
    setDialogOpen(false)
    const files = pendingFiles
    setPendingFiles([])
    await processFiles(files, spec)
  }

  const handleDialogCancel = () => {
    setDialogOpen(false)
    setPendingFiles([])
    setStatus('Upload cancelled')
  }

  const materialGroups = groupPartsByMaterial(parts)

  return (
    <section className="panel upload-panel">
      <h2 className="panel-title-with-tip">
        Part upload
        <HelpTip text="Each upload batch is tagged with sheet material from inventory. Mixed materials nest on separate sheets when you run nest." />
      </h2>
      <button type="button" className="btn btn-primary btn-large" onClick={handleUpload}>
        Add SVG or DXF files
      </button>
      {status && <p className="status-text">{status}</p>}
      {warnings.length > 0 && (
        <ul className="warnings-list">
          {warnings.map((w, i) => (
            <li key={i}>{w}</li>
          ))}
        </ul>
      )}
      {parts.length > 0 && (
        <div className="parts-list">
          <h3>Parts ({parts.length})</h3>
          {materialGroups.map((group) => (
            <div key={group.key} className="parts-material-group">
              <h4>{group.label}</h4>
              {group.parts.map((p) => (
                <label key={p.id} className="part-row">
                  <span>{p.label}</span>
                  <span className="part-area">{p.areaMm2.toFixed(0)} mm²</span>
                  <input
                    type="number"
                    min={1}
                    value={quantities[p.id] ?? 1}
                    onChange={(e) => setQuantity(p.id, parseInt(e.target.value, 10) || 1)}
                    aria-label={`Quantity for ${p.label}`}
                  />
                  <button
                    type="button"
                    className="btn btn-secondary btn-small"
                    onClick={() => removePart(p.id)}
                    aria-label={`Remove ${p.label}`}
                  >
                    ×
                  </button>
                </label>
              ))}
            </div>
          ))}
        </div>
      )}

      <MaterialThicknessDialog
        open={dialogOpen}
        fileCount={pendingFiles.length}
        specs={inventorySpecs}
        initialSpec={currentSpec}
        onConfirm={handleDialogConfirm}
        onCancel={handleDialogCancel}
      />
    </section>
  )
}

/** @deprecated Use PartUploadPanel */
export const SvgUploadPanel = PartUploadPanel

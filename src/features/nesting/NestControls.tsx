import { useEffect, useMemo, useRef, useState } from 'react'
import { useNestEditorStore, type MaterialNestPreview } from '../nesting/nestEditorStore'
import { getNestEngine } from '../../services/nest-engine/nestBridge'
import type { NestPartInput } from '../../services/nest-engine/nestBridge'
import {
  DEFAULT_NEST_LAYOUT,
  type NestLayoutConfig,
  type RotationStepDeg,
} from '../../services/nest-engine/nestConfig'
import {
  getActiveEngineInfo,
  probeSparrowWasm,
} from '../../services/nest-engine/engineRegistry'
import { nestFulfillsOrder } from '../../services/nest-engine/nestFulfillment'
import { describeSelectedSheet, nestOnSheet, planSheetAndNest } from '../../services/nest-engine/sheetPlanner'
import type { DbHandle } from '../../services/db/connection'
import { persistDb } from '../../services/db/connection'
import {
  findQueuedJobForMaterial,
  getQueuedPartIds,
  loadNestInputsForQueuedJob,
  submitMaterialGroupsToQueue,
} from '../../services/jobs/jobQueue'
import type { CutExportFormat } from '../../services/export/downloadNestCut'
import { nestProgressToDxf } from '../../services/export/dxfWriter'
import { nestProgressToSvg } from '../../services/export/svgWriter'
import { downloadTextFile } from '../../utils/downloadFile'
import { groupPartsByMaterial } from '../jobs/materialGrouping'
import { HelpTip } from '../../components/HelpTip'
import { templatePartIdFromPlacement } from '../../services/geometry/placementEdit'
import {
  buildNestInputsWithFixedOrientations,
  isFixedOrientPartId,
} from '../../services/nest-engine/nestInputs'

interface NestControlsProps {
  db: DbHandle
  instanceId: string
  inventoryVersion: number
  onJobQueued: () => void
}

export function NestControls({
  db,
  instanceId,
  inventoryVersion: _inventoryVersion,
  onJobQueued,
}: NestControlsProps) {
  const parts = useNestEditorStore((s) => s.parts)
  const quantities = useNestEditorStore((s) => s.quantities)
  const progress = useNestEditorStore((s) => s.progress)
  const pendingNest = useNestEditorStore((s) => s.pendingNest)
  const nestPreviews = useNestEditorStore((s) => s.nestPreviews)
  const activePreviewKey = useNestEditorStore((s) => s.activePreviewKey)
  const cutLines = useNestEditorStore((s) => s.cutLines)
  const isNesting = useNestEditorStore((s) => s.isNesting)
  const cutLineMode = useNestEditorStore((s) => s.cutLineMode)
  const cutLineAxis = useNestEditorStore((s) => s.cutLineAxis)
  const selectedPlacementId = useNestEditorStore((s) => s.selectedPlacementId)
  const setProgress = useNestEditorStore((s) => s.setProgress)
  const setPendingNest = useNestEditorStore((s) => s.setPendingNest)
  const setNestPreviews = useNestEditorStore((s) => s.setNestPreviews)
  const selectMaterialPreview = useNestEditorStore((s) => s.selectMaterialPreview)
  const setIsNesting = useNestEditorStore((s) => s.setIsNesting)
  const setCutLineMode = useNestEditorStore((s) => s.setCutLineMode)
  const setCutLineAxis = useNestEditorStore((s) => s.setCutLineAxis)
  const removeCutLine = useNestEditorStore((s) => s.removeCutLine)
  const clearCutLines = useNestEditorStore((s) => s.clearCutLines)
  const rotatePlacement = useNestEditorStore((s) => s.rotatePlacement)
  const fixedOrientationsByTemplate = useNestEditorStore((s) => s.fixedOrientationsByTemplate)
  const placementFixedSlot = useNestEditorStore((s) => s.placementFixedSlot)
  const clearFixedOrientations = useNestEditorStore((s) => s.clearFixedOrientations)
  const undo = useNestEditorStore((s) => s.undo)
  const redo = useNestEditorStore((s) => s.redo)

  const [fillSheet, setFillSheet] = useState(false)
  const [cutExportFormat, setCutExportFormat] = useState<CutExportFormat>('dxf')
  const [nestLayout, setNestLayout] = useState<NestLayoutConfig>({ ...DEFAULT_NEST_LAYOUT })
  const [engineInfo, setEngineInfo] = useState(getActiveEngineInfo())
  const [statusMessage, setStatusMessage] = useState('')
  const abortRef = useRef<AbortController | null>(null)

  useEffect(() => {
    probeSparrowWasm().then(() => setEngineInfo(getActiveEngineInfo()))
  }, [])

  const materialGroups = useMemo(() => groupPartsByMaterial(parts), [parts])

  const hasPreview = nestPreviews.length > 0 && Boolean(pendingNest && progress?.complete)
  const selectedPlacement = progress?.placements.find((p) => p.partId === selectedPlacementId)

  const buildInputsForGroup = (groupParts: typeof parts): NestPartInput[] =>
    buildNestInputsWithFixedOrientations(
      groupParts,
      quantities,
      fixedOrientationsByTemplate,
      nestLayout.partSpacingMm,
      fillSheet,
    )

  const handleNest = async () => {
    if (parts.length === 0 || materialGroups.length === 0) return
    setIsNesting(true)
    setStatusMessage('')
    setProgress(null)
    setPendingNest(null)
    setNestPreviews([])
    clearCutLines()
    abortRef.current = new AbortController()

    const engine = await getNestEngine()
    const previews: MaterialNestPreview[] = []
    const messages: string[] = []

    try {
      for (const group of materialGroups) {
        const newPartIds = group.parts.map((p) => p.id)
        const newInputs = buildInputsForGroup(group.parts)
        const queuedJob = findQueuedJobForMaterial(db, group.material, group.thicknessMm)

        let selection
        let mergeIntoInstanceId: string | undefined
        let allPartIds = newPartIds

        if (queuedJob) {
          mergeIntoInstanceId = queuedJob.instance.id
          const queuedPartIds = getQueuedPartIds(db, queuedJob)
          const queuedInputs = loadNestInputsForQueuedJob(db, queuedJob, nestLayout.partSpacingMm)
          const inputs = [...queuedInputs, ...newInputs]
          allPartIds = [...new Set([...queuedPartIds, ...newPartIds])]
          selection = await nestOnSheet(
            queuedJob.payload.sheet,
            inputs,
            engine,
            { fillSheet, layout: nestLayout },
            (p) => setProgress(p),
            abortRef.current.signal,
          )
        } else {
          selection = await planSheetAndNest(
            db,
            group.material,
            group.thicknessMm,
            newInputs,
            engine,
            { fillSheet, layout: nestLayout },
            (p) => setProgress(p),
            abortRef.current.signal,
          )
        }

        const fulfilled = nestFulfillsOrder(selection.result, [
          ...(queuedJob
            ? loadNestInputsForQueuedJob(db, queuedJob, nestLayout.partSpacingMm)
            : []),
          ...newInputs,
        ])
        previews.push({
          key: group.key,
          material: group.material,
          thicknessMm: group.thicknessMm,
          label: group.label,
          partIds: allPartIds,
          newPartIds,
          mergeIntoInstanceId,
          progress: selection.result,
          sheet: selection.sheet,
          cutLines: queuedJob?.payload.cutLines ?? [],
        })

        const sheetDesc = describeSelectedSheet(selection.sheet).toLowerCase()
        if (queuedJob) {
          messages.push(
            `${group.label}: ${fulfilled ? 'all parts placed' : 'partial fit'} — merged with queued job on ${sheetDesc}`,
          )
        } else {
          messages.push(
            `${group.label}: ${fulfilled ? 'all parts placed' : 'partial fit'} on ${sheetDesc}`,
          )
        }
      }

      setNestPreviews(previews)
      setStatusMessage(
        previews.length > 1
          ? `Nested ${previews.length} material groups — ${messages.join(' · ')}`
          : `${messages[0]} — adjust, then submit to queue`,
      )
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        setStatusMessage('Nesting stopped')
      } else {
        setStatusMessage(err instanceof Error ? err.message : 'Nesting failed')
      }
    } finally {
      setIsNesting(false)
      abortRef.current = null
    }
  }

  const handleSubmitToQueue = () => {
    if (nestPreviews.length === 0) return

    const { created, updated } = submitMaterialGroupsToQueue(
      db,
      instanceId,
      nestPreviews,
      cutExportFormat,
    )
    persistDb(db)

    const labels = nestPreviews.map((p) => p.label).join(', ')
    const mergeNote =
      updated > 0
        ? ` · ${updated} merged into existing queue job${updated === 1 ? '' : 's'}`
        : ''
    setStatusMessage(
      `${created + updated} job${created + updated === 1 ? '' : 's'} updated (${labels})${mergeNote} — execute CUT from Job Queue`,
    )
    onJobQueued()
  }

  const handleDiscardPreview = () => {
    setProgress(null)
    setPendingNest(null)
    setNestPreviews([])
    clearCutLines()
    clearFixedOrientations()
    setStatusMessage('Nest preview discarded')
  }

  const handleStop = () => {
    abortRef.current?.abort()
    setIsNesting(false)
  }

  const handleExportDxf = () => {
    if (!progress?.complete) return
    const dxf = nestProgressToDxf(progress, { cutLines })
    downloadTextFile(`topaznest-${instanceId.slice(0, 8)}.dxf`, dxf, 'application/dxf')
    setStatusMessage('DXF downloaded')
  }

  const handleExportSvg = () => {
    if (!progress?.complete) return
    const svg = nestProgressToSvg(progress, cutLines)
    downloadTextFile(`topaznest-${instanceId.slice(0, 8)}.svg`, svg, 'image/svg+xml')
    setStatusMessage('SVG downloaded')
  }

  const selectedTemplateId = selectedPlacement
    ? templatePartIdFromPlacement(selectedPlacement.partId)
    : null
  const selectedPartLocked = Boolean(
    selectedPlacement &&
      (isFixedOrientPartId(selectedPlacement.partId) ||
        (placementFixedSlot[selectedPlacement.partId] !== undefined &&
          (fixedOrientationsByTemplate[selectedTemplateId ?? '']?.[
            placementFixedSlot[selectedPlacement.partId]
          ]?.rotationDeg ?? 0) !== 0)),
  )

  return (
    <section className="panel nest-controls">
      <h2 className="panel-title-with-tip">
        Nest
        <HelpTip
          text={`Parts group by material and thickness. Queued jobs for the same material merge onto one sheet. Engine: ${engineInfo.name} — ${engineInfo.description}`}
        />
      </h2>

      {hasPreview && nestPreviews.length > 1 && (
        <div className="material-preview-tabs">
          {nestPreviews.map((preview) => (
            <button
              key={preview.key}
              type="button"
              className={`btn btn-secondary${activePreviewKey === preview.key ? ' btn-active' : ''}`}
              onClick={() => selectMaterialPreview(preview.key)}
            >
              {preview.label}
            </button>
          ))}
        </div>
      )}

      <details className="nest-settings">
        <summary>Layout settings</summary>
        <label className="field">
          Sheet margin (mm)
          <input
            type="number"
            min={0}
            step={1}
            value={nestLayout.sheetMarginMm}
            onChange={(e) =>
              setNestLayout((s) => ({ ...s, sheetMarginMm: Number(e.target.value) || 0 }))
            }
            disabled={hasPreview}
          />
        </label>
        <label className="field">
          Part spacing (mm)
          <input
            type="number"
            min={0}
            step={0.5}
            value={nestLayout.partSpacingMm}
            onChange={(e) =>
              setNestLayout((s) => ({ ...s, partSpacingMm: Number(e.target.value) || 0 }))
            }
            disabled={hasPreview}
          />
        </label>
        <label className="field">
          Rotation step
          <select
            value={nestLayout.rotationStepDeg}
            onChange={(e) =>
              setNestLayout((s) => ({
                ...s,
                rotationStepDeg: Number(e.target.value) as RotationStepDeg,
              }))
            }
            disabled={hasPreview}
          >
            <option value={90}>90° (fast)</option>
            <option value={45}>45° (better fit)</option>
            <option value={15}>15° (best of heuristic)</option>
          </select>
        </label>
        <label className="field">
          Optimization budget (ms)
          <input
            type="number"
            min={0}
            step={100}
            value={nestLayout.optimizationBudgetMs}
            onChange={(e) =>
              setNestLayout((s) => ({
                ...s,
                optimizationBudgetMs: Number(e.target.value) || 0,
              }))
            }
            disabled={hasPreview}
          />
        </label>
      </details>

      <label className="field">
        Cut file format
        <select
          value={cutExportFormat}
          onChange={(e) => setCutExportFormat(e.target.value as CutExportFormat)}
        >
          <option value="dxf">DXF (recommended)</option>
          <option value="svg">SVG</option>
          <option value="both">Both DXF and SVG</option>
        </select>
      </label>

      <label className="field checkbox-field">
        <input
          type="checkbox"
          checked={fillSheet}
          onChange={(e) => setFillSheet(e.target.checked)}
          disabled={hasPreview}
        />
        Fill sheet (repeat each part up to its quantity until the sheet is full)
      </label>

      <div className="btn-row">
        <button
          type="button"
          className="btn btn-primary btn-large"
          onClick={handleNest}
          disabled={isNesting || parts.length === 0}
        >
          {isNesting ? 'Nesting…' : hasPreview ? 'Re-run Nest' : 'Run Nest'}
        </button>
        {isNesting && (
          <button type="button" className="btn btn-secondary" onClick={handleStop}>
            Stop
          </button>
        )}
      </div>

      {hasPreview && (
        <div className="preview-actions">
          <div className="btn-row">
            <button type="button" className="btn btn-primary btn-large" onClick={handleSubmitToQueue}>
              Submit to Queue ({nestPreviews.length})
            </button>
            <button type="button" className="btn btn-secondary" onClick={handleDiscardPreview}>
              Discard
            </button>
          </div>
        </div>
      )}

      {statusMessage && <p className="status-text">{statusMessage}</p>}

      {progress && (
        <>
          <p className="utilization">
            Utilization: <strong>{progress.utilizationPct.toFixed(1)}%</strong>
            {' · '}
            {progress.placements.length} placed
            {progress.complete ? ' ✓' : ' …'}
          </p>

          {hasPreview && selectedPlacement && (
            <div className="rotation-panel">
              <h3>Selected: {selectedPlacement.label}</h3>
              {selectedPartLocked && (
                <p className="status-text">Orientation fixed — Re-run Nest keeps this shape.</p>
              )}
              <div className="btn-row">
                {[90, 180, 270].map((angle) => (
                  <button
                    key={angle}
                    type="button"
                    className={`btn btn-secondary${selectedPlacement.rotationDeg === angle ? ' btn-active' : ''}`}
                    onClick={() => rotatePlacement(selectedPlacement.partId, angle)}
                  >
                    {angle}°
                  </button>
                ))}
              </div>
            </div>
          )}

          {hasPreview && (
            <div className="cut-line-panel">
              <h3 className="panel-title-with-tip">
                Remnant cut lines
                <HelpTip text="Optional straight cuts to keep rectangular offcuts. Enable cut-line mode, then click the canvas. Drag lines to reposition." />
              </h3>
              <label className="field checkbox-field">
                <input
                  type="checkbox"
                  checked={cutLineMode}
                  onChange={(e) => setCutLineMode(e.target.checked)}
                />
                Cut-line mode (click canvas)
              </label>
              <div className="btn-row">
                <button
                  type="button"
                  className={`btn btn-secondary${cutLineAxis === 'y' ? ' btn-active' : ''}`}
                  onClick={() => setCutLineAxis('y')}
                >
                  Horizontal
                </button>
                <button
                  type="button"
                  className={`btn btn-secondary${cutLineAxis === 'x' ? ' btn-active' : ''}`}
                  onClick={() => setCutLineAxis('x')}
                >
                  Vertical
                </button>
                {cutLines.length > 0 && (
                  <button type="button" className="btn btn-secondary" onClick={clearCutLines}>
                    Clear lines
                  </button>
                )}
              </div>
              {cutLines.length > 0 && (
                <ul className="cut-line-list">
                  {cutLines.map((line) => (
                    <li key={line.id}>
                      {line.axis === 'x' ? 'Vertical' : 'Horizontal'} @{' '}
                      {Math.round(line.positionMm)} mm
                      <button
                        type="button"
                        className="btn btn-secondary btn-small"
                        onClick={() => removeCutLine(line.id)}
                        aria-label="Remove cut line"
                      >
                        ×
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}

          {hasPreview && (
            <div className="btn-row">
              <button type="button" className="btn btn-secondary" onClick={undo} disabled={!hasPreview}>
                Undo
              </button>
              <button type="button" className="btn btn-secondary" onClick={redo} disabled={!hasPreview}>
                Redo
              </button>
            </div>
          )}

          {progress.complete && hasPreview && (
            <div className="export-panel">
              <h3>Export preview</h3>
              <div className="btn-row">
                <button type="button" className="btn btn-secondary" onClick={handleExportDxf}>
                  Download DXF
                </button>
                <button type="button" className="btn btn-secondary" onClick={handleExportSvg}>
                  Download SVG
                </button>
              </div>
            </div>
          )}
        </>
      )}
    </section>
  )
}

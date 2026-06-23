import { useMemo, useState } from 'react'
import type { DbHandle } from '../../services/db/connection'
import { persistDb } from '../../services/db/connection'
import {
  acceptQueuedJob,
  cancelQueuedJob,
  groupQueuedJobs,
  listQueuedJobs,
  type QueuedJob,
} from '../../services/jobs/jobQueue'
import { describeSelectedSheet } from '../../services/nest-engine/sheetPlanner'
import { computeRemnantWithCutLines, type RectRemnant } from '../../services/geometry/remnant'
import { downloadNestCutFiles } from '../../services/export/downloadNestCut'
import { NestCanvas } from '../nesting/NestCanvas'
import { useNestEditorStore } from '../nesting/nestEditorStore'

interface JobQueuePanelProps {
  db: DbHandle
  queueVersion: number
  onQueueChange: () => void
  onInventoryChange: () => void
}

export function JobQueuePanel({
  db,
  queueVersion,
  onQueueChange,
  onInventoryChange,
}: JobQueuePanelProps) {
  const [selectedJobId, setSelectedJobId] = useState<string | null>(null)
  const [cutStage, setCutStage] = useState<'review' | 'finalize'>('review')
  const [saveRemnant, setSaveRemnant] = useState(true)
  const [remnantWidth, setRemnantWidth] = useState('')
  const [remnantHeight, setRemnantHeight] = useState('')
  const [expectedRemnant, setExpectedRemnant] = useState<RectRemnant | null>(null)
  const [statusMessage, setStatusMessage] = useState('')

  const selectPlacement = useNestEditorStore((s) => s.selectPlacement)
  const selectCutLine = useNestEditorStore((s) => s.selectCutLine)
  const selectedId = useNestEditorStore((s) => s.selectedPlacementId)
  const selectedCutLineId = useNestEditorStore((s) => s.selectedCutLineId)

  const jobs = useMemo(() => listQueuedJobs(db), [db, queueVersion])
  const grouped = useMemo(() => groupQueuedJobs(jobs), [jobs])

  const selectedJob = jobs.find((j) => j.instance.id === selectedJobId) ?? jobs[0] ?? null

  const resetFinalize = () => {
    setCutStage('review')
    setExpectedRemnant(null)
    setRemnantWidth('')
    setRemnantHeight('')
    setSaveRemnant(true)
  }

  const handleSelectJob = (job: QueuedJob) => {
    setSelectedJobId(job.instance.id)
    resetFinalize()
    setStatusMessage('')
  }

  const handleCut = () => {
    if (!selectedJob) return
    const { payload, instance } = selectedJob
    const serial = payload.sheet.serialNumber ?? instance.id.slice(0, 8)
    const stamp = new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-')
    const baseName = `topaznest-cut-${serial}-${stamp}`
    const downloaded = downloadNestCutFiles(
      payload.progress,
      payload.cutLines,
      baseName,
      payload.cutExportFormat,
    )

    const calculated = computeRemnantWithCutLines(
      payload.progress.sheetWidthMm,
      payload.progress.sheetHeightMm,
      payload.progress.placements,
      payload.cutLines,
    )
    setExpectedRemnant(calculated)
    setSaveRemnant(Boolean(calculated))
    setRemnantWidth(calculated ? String(Math.round(calculated.widthMm)) : '')
    setRemnantHeight(calculated ? String(Math.round(calculated.heightMm)) : '')
    setCutStage('finalize')
    setStatusMessage(
      `${downloaded.join(' & ')} downloaded — confirm remnant to update inventory`,
    )
  }

  const handleConfirmCut = () => {
    if (!selectedJob) return

    let remnantOverride: { widthMm: number; heightMm: number } | null = null
    if (saveRemnant && expectedRemnant) {
      const widthMm = Number(remnantWidth)
      const heightMm = Number(remnantHeight)
      if (!Number.isFinite(widthMm) || widthMm <= 0 || !Number.isFinite(heightMm) || heightMm <= 0) {
        setStatusMessage('Enter valid remnant width and height (mm)')
        return
      }
      remnantOverride = { widthMm, heightMm }
    }

    const result = acceptQueuedJob(db, selectedJob.instance.id, remnantOverride, saveRemnant)
    persistDb(db)

    const messages = ['Cut recorded — inventory updated']
    if (result.remnantSaved) {
      messages.push(
        `Remnant ${result.remnantSaved.serialNumber ?? ''} ${Math.round(result.remnantSaved.widthMm)}×${Math.round(result.remnantSaved.heightMm)} mm saved`.trim(),
      )
    }
    setStatusMessage(messages.join(' · '))
    resetFinalize()
    setSelectedJobId(null)
    onQueueChange()
    onInventoryChange()
  }

  const handleCancelJob = () => {
    if (!selectedJob) return
    cancelQueuedJob(db, selectedJob.instance.id)
    persistDb(db)
    setSelectedJobId(null)
    resetFinalize()
    setStatusMessage('Job removed from queue')
    onQueueChange()
  }

  if (jobs.length === 0) {
    return (
      <div className="queue-empty">
        <h2>Job queue</h2>
        <p className="status-text">No jobs in queue.</p>
      </div>
    )
  }

  const payload = selectedJob?.payload
  const sheetSummary = payload ? describeSelectedSheet(payload.sheet) : ''

  return (
    <div className="queue-layout">
      <aside className="queue-sidebar">
        <h2>Job queue</h2>
        <p className="status-text">{jobs.length} ready</p>
        {[...grouped.entries()].map(([label, groupJobs]) => (
          <div key={label} className="queue-group">
            <h3>{label}</h3>
            <ul className="queue-list">
              {groupJobs.map((job) => (
                <li key={job.instance.id}>
                  <button
                    type="button"
                    className={`queue-item${selectedJob?.instance.id === job.instance.id ? ' queue-item-active' : ''}`}
                    onClick={() => handleSelectJob(job)}
                  >
                    <span className="queue-item-title">
                      {job.partCount} part{job.partCount === 1 ? '' : 's'} ·{' '}
                      {job.payload.progress.utilizationPct.toFixed(0)}% util
                    </span>
                    <span className="queue-item-meta">
                      {new Date(job.instance.created_at).toLocaleString()}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </aside>

      {selectedJob && payload && (
        <>
          <section className="queue-review panel">
            <h2>Review nest</h2>
            <p className="status-text">
              {selectedJob.materialLabel} · {sheetSummary} ·{' '}
              {payload.progress.utilizationPct.toFixed(1)}%
            </p>
            {statusMessage && <p className="status-text">{statusMessage}</p>}

            {cutStage === 'review' && (
              <div className="btn-row">
                <button type="button" className="btn btn-primary btn-large" onClick={handleCut}>
                  CUT
                </button>
                <button type="button" className="btn btn-secondary" onClick={handleCancelJob}>
                  Remove from queue
                </button>
              </div>
            )}

            {cutStage === 'finalize' && (
              <div className="finalize-panel">
                <p className="status-text preview-banner">
                  Cut file sent to downloads. Confirm remnant dimensions, then update inventory.
                </p>
                {expectedRemnant ? (
                  <>
                    <p className="hint-text">
                      Expected offcut origin {Math.round(expectedRemnant.x)}×{Math.round(expectedRemnant.y)} mm
                    </p>
                    <label className="field">
                      Remnant width (mm)
                      <input
                        type="number"
                        min={1}
                        value={remnantWidth}
                        onChange={(e) => setRemnantWidth(e.target.value)}
                        disabled={!saveRemnant}
                      />
                    </label>
                    <label className="field">
                      Remnant height (mm)
                      <input
                        type="number"
                        min={1}
                        value={remnantHeight}
                        onChange={(e) => setRemnantHeight(e.target.value)}
                        disabled={!saveRemnant}
                      />
                    </label>
                  </>
                ) : (
                  <p className="hint-text">No usable offcut was calculated for this nest.</p>
                )}
                <label className="field checkbox-field">
                  <input
                    type="checkbox"
                    checked={saveRemnant}
                    onChange={(e) => setSaveRemnant(e.target.checked)}
                    disabled={!expectedRemnant}
                  />
                  Save remnant to inventory
                </label>
                <div className="btn-row">
                  <button type="button" className="btn btn-primary btn-large" onClick={handleConfirmCut}>
                    Confirm cut &amp; update inventory
                  </button>
                  <button type="button" className="btn btn-secondary" onClick={resetFinalize}>
                    Back
                  </button>
                </div>
              </div>
            )}
          </section>

          <section className="canvas-area">
            <NestCanvas
              progress={payload.progress}
              selectedId={selectedId}
              selectedCutLineId={selectedCutLineId}
              cutLines={payload.cutLines}
              editable={false}
              onSelectPlacement={selectPlacement}
              onSelectCutLine={selectCutLine}
            />
          </section>
        </>
      )}
    </div>
  )
}

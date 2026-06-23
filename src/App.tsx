import { useEffect, useState } from 'react'
import { initDb, type DbHandle } from './services/db/connection'
import { createCuttingInstance, listCuttingInstances } from './services/db/repositories/instances'
import { PartUploadPanel } from './features/ingestion/PartUploadPanel'
import { InventoryPanel } from './features/inventory/InventoryPanel'
import { JobQueuePanel } from './features/jobs/JobQueuePanel'
import { NestControls } from './features/nesting/NestControls'
import { NestCanvas } from './features/nesting/NestCanvas'
import { useNestEditorStore } from './features/nesting/nestEditorStore'
import { defaultMaterialSpec } from './features/jobs/materialSpecs'
import { listQueuedJobs } from './services/jobs/jobQueue'

type AppTab = 'new-job' | 'queue' | 'inventory'

export function AppShell() {
  const [db, setDb] = useState<DbHandle | null>(null)
  const [instanceId, setInstanceId] = useState<string | null>(null)
  const [dbError, setDbError] = useState<string | null>(null)
  const [storageWarning] = useState(() => typeof indexedDB === 'undefined')
  const [inventoryVersion, setInventoryVersion] = useState(0)
  const [queueVersion, setQueueVersion] = useState(0)
  const [activeTab, setActiveTab] = useState<AppTab>('new-job')

  const progress = useNestEditorStore((s) => s.progress)
  const pendingNest = useNestEditorStore((s) => s.pendingNest)
  const cutLines = useNestEditorStore((s) => s.cutLines)
  const cutLineMode = useNestEditorStore((s) => s.cutLineMode)
  const cutLineAxis = useNestEditorStore((s) => s.cutLineAxis)
  const selectedId = useNestEditorStore((s) => s.selectedPlacementId)
  const selectedCutLineId = useNestEditorStore((s) => s.selectedCutLineId)
  const selectPlacement = useNestEditorStore((s) => s.selectPlacement)
  const selectCutLine = useNestEditorStore((s) => s.selectCutLine)
  const setPlacementPosition = useNestEditorStore((s) => s.setPlacementPosition)
  const setCutLinePosition = useNestEditorStore((s) => s.setCutLinePosition)
  const addCutLine = useNestEditorStore((s) => s.addCutLine)
  const resetJob = useNestEditorStore((s) => s.resetJob)

  useEffect(() => {
    initDb()
      .then((handle) => {
        setDb(handle)
        startNewDraftJob(handle)
      })
      .catch((err) => setDbError(err instanceof Error ? err.message : 'DB init failed'))
  }, [])

  const startNewDraftJob = (handle: DbHandle) => {
    const spec = defaultMaterialSpec()
    const inst = createCuttingInstance(handle, spec.material, spec.thicknessMm)
    setInstanceId(inst.id)
    resetJob()
  }

  const queuedCount = db ? listQueuedJobs(db).length : 0

  const handleJobQueued = () => {
    if (!db) return
    startNewDraftJob(db)
    setQueueVersion((v) => v + 1)
    setActiveTab('queue')
  }

  const handleNewJob = () => {
    if (!db) return
    startNewDraftJob(db)
    setActiveTab('new-job')
  }

  if (dbError) {
    return (
      <div className="app-error">
        <h1>TopazNEST</h1>
        <p>Database error: {dbError}</p>
      </div>
    )
  }

  if (!db || !instanceId) {
    return (
      <div className="app-loading">
        <h1>TopazNEST</h1>
        <p>Loading local database…</p>
      </div>
    )
  }

  return (
    <div className="app">
      <header className="app-header">
        <div className="brand">
          <h1>TopazNEST</h1>
          <span className="tagline">Local-first sheet nesting</span>
        </div>
        <nav className="app-tabs" aria-label="Main views">
          <button
            type="button"
            className={`app-tab${activeTab === 'new-job' ? ' app-tab-active' : ''}`}
            onClick={() => setActiveTab('new-job')}
          >
            New Job
          </button>
          <button
            type="button"
            className={`app-tab${activeTab === 'queue' ? ' app-tab-active' : ''}`}
            onClick={() => setActiveTab('queue')}
          >
            Job Queue{queuedCount > 0 ? ` (${queuedCount})` : ''}
          </button>
          <button
            type="button"
            className={`app-tab${activeTab === 'inventory' ? ' app-tab-active' : ''}`}
            onClick={() => setActiveTab('inventory')}
          >
            Inventory
          </button>
        </nav>
        <div className="header-actions">
          {activeTab === 'new-job' && (
            <button type="button" className="btn btn-secondary" onClick={handleNewJob}>
              Clear Job
            </button>
          )}
        </div>
      </header>

      {storageWarning && (
        <div className="banner banner-warning" role="alert">
          Browser storage may be cleared — use desktop build for production floor persistence.
        </div>
      )}

      <main className={`app-main${activeTab === 'inventory' ? ' app-main-inventory' : ''}${activeTab === 'queue' ? ' app-main-queue' : ''}`}>
        {activeTab === 'new-job' && (
          <>
            <aside className="sidebar">
              <PartUploadPanel
                db={db}
                instanceId={instanceId}
                inventoryVersion={inventoryVersion}
                onMaterialChange={() => setInventoryVersion((v) => v + 1)}
              />
              <NestControls
                db={db}
                instanceId={instanceId}
                inventoryVersion={inventoryVersion}
                onJobQueued={handleJobQueued}
              />
            </aside>
            <section className="canvas-area">
              <NestCanvas
                progress={progress}
                selectedId={selectedId}
                selectedCutLineId={selectedCutLineId}
                cutLines={cutLines}
                editable={Boolean(pendingNest && progress?.complete)}
                cutLineMode={cutLineMode && Boolean(pendingNest)}
                cutLineAxis={cutLineAxis}
                onSelectPlacement={selectPlacement}
                onSelectCutLine={selectCutLine}
                onPlacementMove={setPlacementPosition}
                onCutLineMove={setCutLinePosition}
                onAddCutLine={addCutLine}
              />
            </section>
          </>
        )}

        {activeTab === 'queue' && (
          <JobQueuePanel
            db={db}
            queueVersion={queueVersion}
            onQueueChange={() => setQueueVersion((v) => v + 1)}
            onInventoryChange={() => setInventoryVersion((v) => v + 1)}
          />
        )}

        {activeTab === 'inventory' && (
          <div className="inventory-view">
            <InventoryPanel
              db={db}
              inventoryVersion={inventoryVersion}
              onInventoryChange={() => setInventoryVersion((v) => v + 1)}
              expanded
            />
          </div>
        )}
      </main>
    </div>
  )
}

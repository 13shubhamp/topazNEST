import { useEffect, useRef, useState } from 'react'
import type { DbHandle } from '../../services/db/connection'
import { persistDb } from '../../services/db/connection'
import {
  exportInventoryCsv,
  importInventoryCsv,
  listActiveInventorySheets,
  listInventorySheets,
  type InventorySheetRecord,
} from '../../services/inventory/inventoryRepository'
import { downloadTextFile } from '../../utils/downloadFile'
import { readFileAsText } from '../../utils/readBlob'

interface InventoryPanelProps {
  db: DbHandle
  inventoryVersion: number
  onInventoryChange: () => void
  expanded?: boolean
}

export function InventoryPanel({ db, inventoryVersion, onInventoryChange, expanded = false }: InventoryPanelProps) {
  const [status, setStatus] = useState('')
  const [showAll, setShowAll] = useState(false)
  const [sheets, setSheets] = useState<InventorySheetRecord[]>([])
  const fileInputRef = useRef<HTMLInputElement>(null)

  const reloadSheets = () => {
    setSheets(showAll ? listInventorySheets(db) : listActiveInventorySheets(db))
  }

  useEffect(() => {
    reloadSheets()
  }, [db, inventoryVersion, showAll])

  const allSheets = listInventorySheets(db)
  const availableCount = allSheets.filter((s) => s.status === 'available').length
  const visibleSheets = sheets

  const handleDownloadCurrent = () => {
    const csv = exportInventoryCsv(db)
    downloadTextFile('topaznest-inventory.csv', csv, 'text/csv')
    setStatus('Inventory downloaded')
  }

  const handleDownloadSample = () => {
    window.open('/inventory.sample.csv', '_blank')
    setStatus('Sample template opened — save and edit locally')
  }

  const handleUploadClick = () => {
    fileInputRef.current?.click()
  }

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return

    try {
      const text = await readFileAsText(file)
      const result = importInventoryCsv(db, text)
      if (result.errors.length > 0) {
        setStatus(`Import failed: ${result.errors.slice(0, 3).join('; ')}`)
        return
      }
      persistDb(db)
      reloadSheets()
      onInventoryChange()
      setStatus(
        `Inventory updated — ${result.inserted} added, ${result.updated} updated, ${result.removed} removed`,
      )
    } catch (err) {
      setStatus(err instanceof Error ? err.message : 'Import failed')
    }
  }

  return (
    <section className={`panel inventory-panel${expanded ? ' inventory-panel-expanded' : ''}`}>
      <h2>Sheet inventory</h2>
      <p className="hint-text">
        {availableCount} available · {sheets.length} total · tracked by serial number
      </p>

      <div className="btn-row">
        <button type="button" className="btn btn-secondary" onClick={handleDownloadSample}>
          Sample CSV
        </button>
        <button type="button" className="btn btn-secondary" onClick={handleDownloadCurrent}>
          Download inventory
        </button>
      </div>

      <button type="button" className="btn btn-secondary btn-large" onClick={handleUploadClick}>
        Upload inventory CSV
      </button>
      <input
        ref={fileInputRef}
        type="file"
        accept=".csv,text/csv"
        hidden
        onChange={handleFileChange}
      />

      <label className="field checkbox-field">
        <input type="checkbox" checked={showAll} onChange={(e) => setShowAll(e.target.checked)} />
        Show consumed / scrap rows
      </label>

      {status && <p className="status-text">{status}</p>}

      {visibleSheets.length > 0 && (
        <div className="inventory-table-wrap" key={inventoryVersion}>
          <table className="inventory-table">
            <thead>
              <tr>
                <th>Serial</th>
                <th>Type</th>
                <th>Size</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              {(expanded ? visibleSheets : visibleSheets.slice(0, 20)).map((sheet) => {
                const boundary = JSON.parse(sheet.boundary_geometry_json) as {
                  widthMm: number
                  heightMm: number
                }
                return (
                  <tr key={`${sheet.serial_number ?? sheet.id}-${sheet.status}-${boundary.widthMm}-${boundary.heightMm}`}>
                    <td>{sheet.serial_number ?? '—'}</td>
                    <td>{sheet.type}</td>
                    <td>
                      {Math.round(boundary.widthMm)}×{Math.round(boundary.heightMm)}
                    </td>
                    <td>{sheet.status}</td>
                  </tr>
                )
              })}
            </tbody>
          </table>
          {!expanded && visibleSheets.length > 20 && (
            <p className="hint-text">{visibleSheets.length - 20} more — open Inventory tab for full list</p>
          )}
        </div>
      )}
    </section>
  )
}

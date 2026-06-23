import { useRef, useEffect, useCallback, useState } from 'react'
import { v4 as uuid } from 'uuid'
import type { NestProgress } from '../../services/nest-engine/nestBridge'
import { mmToCanvas } from '../../services/geometry/transforms'
import { boundsFromGeometry } from '../../services/geometry/types'
import type { CutLine } from './nestEditorStore'
import { clientToMm, getCanvasTransform, type CanvasTransform } from './canvasCoords'

const CUT_LINE_HIT_MM = 12

interface NestCanvasProps {
  progress: NestProgress | null
  selectedId?: string | null
  selectedCutLineId?: string | null
  cutLines?: CutLine[]
  editable?: boolean
  cutLineMode?: boolean
  cutLineAxis?: 'x' | 'y'
  onSelectPlacement?: (partId: string | null) => void
  onSelectCutLine?: (lineId: string | null) => void
  onPlacementMove?: (partId: string, x: number, y: number, recordUndo: boolean) => void
  onCutLineMove?: (lineId: string, positionMm: number) => void
  onAddCutLine?: (line: CutLine) => void
}

type DragState =
  | { kind: 'part'; partId: string; offsetX: number; offsetY: number }
  | { kind: 'cutLine'; lineId: string }

export function NestCanvas({
  progress,
  selectedId,
  selectedCutLineId,
  cutLines = [],
  editable = false,
  cutLineMode = false,
  cutLineAxis = 'y',
  onSelectPlacement,
  onSelectCutLine,
  onPlacementMove,
  onCutLineMove,
  onAddCutLine,
}: NestCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const dragRef = useRef<DragState | null>(null)
  const [dragTick, setDragTick] = useState(0)

  const findCutLineAt = (mmX: number, mmY: number, zoom: number) => {
    const tolerance = Math.max(CUT_LINE_HIT_MM, CUT_LINE_HIT_MM / zoom)
    let best: { line: CutLine; distance: number } | null = null
    for (const line of cutLines) {
      const distance =
        line.axis === 'x'
          ? Math.abs(mmX - line.positionMm)
          : Math.abs(mmY - line.positionMm)
      if (distance <= tolerance && (!best || distance < best.distance)) {
        best = { line, distance }
      }
    }
    return best?.line ?? null
  }

  const draw = useCallback(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return

    const dpr = window.devicePixelRatio || 1
    const rect = canvas.getBoundingClientRect()
    canvas.width = rect.width * dpr
    canvas.height = rect.height * dpr
    ctx.scale(dpr, dpr)

    ctx.fillStyle = '#1a1a2e'
    ctx.fillRect(0, 0, rect.width, rect.height)

    if (!progress) {
      ctx.fillStyle = '#888'
      ctx.font = '16px system-ui'
      ctx.fillText('Upload SVG or DXF parts and run nest to preview', 24, 40)
      return
    }

    const { sheetWidthMm, sheetHeightMm, placements } = progress
    const transform = getCanvasTransform(rect.width, rect.height, progress)
    const { padding, zoom, offsetX, offsetY } = transform

    const sheetCorners = [
      { x: 0, y: 0 },
      { x: sheetWidthMm, y: 0 },
      { x: sheetWidthMm, y: sheetHeightMm },
      { x: 0, y: sheetHeightMm },
    ]
    ctx.beginPath()
    sheetCorners.forEach((p, i) => {
      const c = mmToCanvas(p, sheetHeightMm, zoom, offsetX, offsetY)
      if (i === 0) ctx.moveTo(c.x, c.y)
      else ctx.lineTo(c.x, c.y)
    })
    ctx.closePath()
    ctx.fillStyle = '#2d2d44'
    ctx.fill()
    ctx.strokeStyle = '#666'
    ctx.lineWidth = 1
    ctx.stroke()

    for (const line of cutLines) {
      const isSelected = line.id === selectedCutLineId
      ctx.beginPath()
      ctx.setLineDash([8, 6])
      ctx.strokeStyle = isSelected ? '#ffb400' : '#ff6b6b'
      ctx.lineWidth = isSelected ? 3 : 2
      if (line.axis === 'x') {
        const top = mmToCanvas({ x: line.positionMm, y: sheetHeightMm }, sheetHeightMm, zoom, offsetX, offsetY)
        const bottom = mmToCanvas({ x: line.positionMm, y: 0 }, sheetHeightMm, zoom, offsetX, offsetY)
        ctx.moveTo(top.x, top.y)
        ctx.lineTo(bottom.x, bottom.y)
      } else {
        const left = mmToCanvas({ x: 0, y: line.positionMm }, sheetHeightMm, zoom, offsetX, offsetY)
        const right = mmToCanvas({ x: sheetWidthMm, y: line.positionMm }, sheetHeightMm, zoom, offsetX, offsetY)
        ctx.moveTo(left.x, left.y)
        ctx.lineTo(right.x, right.y)
      }
      ctx.stroke()
      ctx.setLineDash([])
    }

    for (const placement of placements) {
      const isSelected = placement.partId === selectedId
      const pts = placement.geometry.outer.points.map((p) =>
        mmToCanvas(
          { x: p.x + placement.x, y: p.y + placement.y },
          sheetHeightMm,
          zoom,
          offsetX,
          offsetY,
        ),
      )

      ctx.beginPath()
      pts.forEach((p, i) => {
        if (i === 0) ctx.moveTo(p.x, p.y)
        else ctx.lineTo(p.x, p.y)
      })
      ctx.closePath()
      ctx.fillStyle = isSelected ? 'rgba(255, 180, 0, 0.5)' : 'rgba(0, 180, 255, 0.35)'
      ctx.fill()
      ctx.strokeStyle = isSelected ? '#ffb400' : '#00b4ff'
      ctx.lineWidth = isSelected ? 2 : 1
      ctx.stroke()

      for (const hole of placement.geometry.holes) {
        const hpts = hole.points.map((p) =>
          mmToCanvas(
            { x: p.x + placement.x, y: p.y + placement.y },
            sheetHeightMm,
            zoom,
            offsetX,
            offsetY,
          ),
        )
        ctx.beginPath()
        hpts.forEach((p, i) => {
          if (i === 0) ctx.moveTo(p.x, p.y)
          else ctx.lineTo(p.x, p.y)
        })
        ctx.closePath()
        ctx.fillStyle = '#1a1a2e'
        ctx.fill()
      }
    }

    ctx.fillStyle = '#ccc'
    ctx.font = '13px system-ui'
    if (!editable) {
      const hint = `${sheetWidthMm} × ${sheetHeightMm} mm · ${progress.utilizationPct.toFixed(1)}% utilized`
      ctx.fillText(hint, padding, rect.height - padding / 2)
    }
  }, [progress, selectedId, selectedCutLineId, cutLines, editable, dragTick])

  useEffect(() => {
    draw()
    window.addEventListener('resize', draw)
    return () => window.removeEventListener('resize', draw)
  }, [draw])

  const findPlacementAt = (mmX: number, mmY: number) => {
    if (!progress) return null
    for (let i = progress.placements.length - 1; i >= 0; i--) {
      const p = progress.placements[i]
      const b = boundsFromGeometry(p.geometry)
      const minX = b.minX + p.x
      const maxX = b.maxX + p.x
      const minY = b.minY + p.y
      const maxY = b.maxY + p.y
      if (mmX >= minX && mmX <= maxX && mmY >= minY && mmY <= maxY) {
        return p
      }
    }
    return null
  }

  const pointerToMm = (
    clientX: number,
    clientY: number,
    rect: DOMRect,
    transform: CanvasTransform,
  ) => clientToMm(clientX, clientY, rect, transform)

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!progress) return
    const canvas = canvasRef.current
    if (!canvas) return
    const rect = canvas.getBoundingClientRect()
    const transform = getCanvasTransform(rect.width, rect.height, progress)
    const { mmX, mmY } = pointerToMm(e.clientX, e.clientY, rect, transform)

    const cutLineHit = editable ? findCutLineAt(mmX, mmY, transform.zoom) : null
    if (cutLineHit && onCutLineMove) {
      dragRef.current = { kind: 'cutLine', lineId: cutLineHit.id }
      onSelectCutLine?.(cutLineHit.id)
      canvas.setPointerCapture(e.pointerId)
      return
    }

    if (cutLineMode && onAddCutLine) {
      const positionMm =
        cutLineAxis === 'x'
          ? Math.max(0, Math.min(progress.sheetWidthMm, mmX))
          : Math.max(0, Math.min(progress.sheetHeightMm, mmY))
      onAddCutLine({ id: uuid(), axis: cutLineAxis, positionMm })
      return
    }

    const hit = findPlacementAt(mmX, mmY)
    if (hit && editable && onPlacementMove) {
      dragRef.current = {
        kind: 'part',
        partId: hit.partId,
        offsetX: mmX - hit.x,
        offsetY: mmY - hit.y,
      }
      onSelectPlacement?.(hit.partId)
      onPlacementMove(hit.partId, hit.x, hit.y, true)
      canvas.setPointerCapture(e.pointerId)
    } else {
      onSelectPlacement?.(hit?.partId ?? null)
      if (!hit) onSelectCutLine?.(null)
    }
  }

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!progress || !dragRef.current) return
    const canvas = canvasRef.current
    if (!canvas) return
    const rect = canvas.getBoundingClientRect()
    const transform = getCanvasTransform(rect.width, rect.height, progress)
    const { mmX, mmY } = pointerToMm(e.clientX, e.clientY, rect, transform)

    if (dragRef.current.kind === 'cutLine') {
      const line = cutLines.find((l) => l.id === dragRef.current!.lineId)
      if (!line || !onCutLineMove) return
      const positionMm =
        line.axis === 'x'
          ? Math.max(0, Math.min(progress.sheetWidthMm, mmX))
          : Math.max(0, Math.min(progress.sheetHeightMm, mmY))
      onCutLineMove(line.id, positionMm)
      setDragTick((t) => t + 1)
      return
    }

    if (!onPlacementMove) return
    const b = progress.placements.find((p) => p.partId === dragRef.current!.partId)
    if (!b || dragRef.current.kind !== 'part') return
    const geom = boundsFromGeometry(b.geometry)
    const newX = mmX - dragRef.current.offsetX
    const newY = mmY - dragRef.current.offsetY
    const x = Math.max(-geom.minX, Math.min(progress.sheetWidthMm - geom.maxX, newX))
    const y = Math.max(-geom.minY, Math.min(progress.sheetHeightMm - geom.maxY, newY))
    onPlacementMove(dragRef.current.partId, x, y, false)
    setDragTick((t) => t + 1)
  }

  const handlePointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (dragRef.current) {
      dragRef.current = null
      canvasRef.current?.releasePointerCapture(e.pointerId)
    }
  }

  return (
    <canvas
      ref={canvasRef}
      className={`nest-canvas${editable ? ' nest-canvas-editable' : ''}${cutLineMode ? ' nest-canvas-cut-mode' : ''}`}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerLeave={handlePointerUp}
      aria-label="Nest layout preview"
    />
  )
}

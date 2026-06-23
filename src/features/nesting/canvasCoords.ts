import { mmToCanvas } from '../../services/geometry/transforms'
import type { NestProgress } from '../../services/nest-engine/nestBridge'

export interface CanvasTransform {
  padding: number
  zoom: number
  offsetX: number
  offsetY: number
  sheetHeightMm: number
  sheetWidthMm: number
}

export function getCanvasTransform(
  canvasWidth: number,
  canvasHeight: number,
  progress: NestProgress,
): CanvasTransform {
  const padding = 24
  const zoom = Math.min(
    (canvasWidth - padding * 2) / progress.sheetWidthMm,
    (canvasHeight - padding * 2) / progress.sheetHeightMm,
  )
  return {
    padding,
    zoom,
    offsetX: padding,
    offsetY: padding,
    sheetHeightMm: progress.sheetHeightMm,
    sheetWidthMm: progress.sheetWidthMm,
  }
}

export function clientToMm(
  clientX: number,
  clientY: number,
  canvasRect: DOMRect,
  transform: CanvasTransform,
): { mmX: number; mmY: number } {
  const clickX = clientX - canvasRect.left
  const clickY = clientY - canvasRect.top
  return {
    mmX: (clickX - transform.padding) / transform.zoom,
    mmY: transform.sheetHeightMm - (clickY - transform.padding) / transform.zoom,
  }
}

export function mmToClient(
  mmX: number,
  mmY: number,
  transform: CanvasTransform,
): { x: number; y: number } {
  return mmToCanvas(
    { x: mmX, y: mmY },
    transform.sheetHeightMm,
    transform.zoom,
    transform.offsetX,
    transform.offsetY,
  )
}

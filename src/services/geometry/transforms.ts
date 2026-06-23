import type { Point2d } from './types'

/** Convert SVG viewport coords (top-left origin) to internal mm (bottom-left). */
export function svgToMm(
  point: Point2d,
  viewBoxHeight: number,
  scaleToMm: number,
): Point2d {
  return {
    x: point.x * scaleToMm,
    y: (viewBoxHeight - point.y) * scaleToMm,
  }
}

/** Canvas screen coords from internal mm (bottom-left) for preview. */
export function mmToCanvas(
  point: Point2d,
  sheetHeightMm: number,
  zoom: number,
  offsetX: number,
  offsetY: number,
): Point2d {
  return {
    x: offsetX + point.x * zoom,
    y: offsetY + (sheetHeightMm - point.y) * zoom,
  }
}

const PX_TO_MM = 25.4 / 96

export function detectSvgScale(
  viewBoxWidth: number,
  viewBoxHeight: number,
  widthAttr: string | null,
  heightAttr: string | null,
): { scaleToMm: number; unitWarning?: string } {
  const parseLength = (value: string | null): { num: number; unit: string } | null => {
    if (!value) return null
    const match = value.trim().match(/^([\d.]+)\s*(mm|cm|m|in|px)?$/i)
    if (!match) return null
    return { num: parseFloat(match[1]), unit: (match[2] ?? 'px').toLowerCase() }
  }

  const w = parseLength(widthAttr)
  const h = parseLength(heightAttr)
  if (w?.unit === 'mm') {
    return { scaleToMm: w.num / viewBoxWidth }
  }
  if (h?.unit === 'mm') {
    return { scaleToMm: h.num / viewBoxHeight }
  }
  if (w?.unit === 'cm') {
    return { scaleToMm: (w.num * 10) / viewBoxWidth }
  }
  if (w?.unit === 'in') {
    return { scaleToMm: (w.num * 25.4) / viewBoxWidth }
  }
  if (w?.unit === 'px' && viewBoxWidth > 0) {
    return {
      scaleToMm: (w.num * PX_TO_MM) / viewBoxWidth,
      unitWarning: 'SVG px units converted at 96 DPI — confirm scale if incorrect.',
    }
  }
  if (h?.unit === 'px' && viewBoxHeight > 0) {
    return {
      scaleToMm: (h.num * PX_TO_MM) / viewBoxHeight,
      unitWarning: 'SVG px units converted at 96 DPI — confirm scale if incorrect.',
    }
  }

  // Assume viewBox units are mm if no unit declared
  return {
    scaleToMm: 1,
    unitWarning: 'SVG units assumed to be millimeters — confirm scale if incorrect.',
  }
}

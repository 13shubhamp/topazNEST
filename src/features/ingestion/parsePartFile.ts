import { parseDxf } from './dxfParser'
import { parseSvg } from './svgParser'
import type { PartParseResult } from './partTypes'

export function parsePartFile(text: string, filename: string): PartParseResult {
  const lower = filename.toLowerCase()
  if (lower.endsWith('.dxf')) {
    return parseDxf(text)
  }
  if (lower.endsWith('.svg')) {
    const result = parseSvg(text)
    return { parts: result.parts, warnings: result.warnings }
  }
  throw new Error(`Unsupported file type: ${filename}`)
}

export function isSupportedPartFilename(filename: string): boolean {
  const lower = filename.toLowerCase()
  return lower.endsWith('.svg') || lower.endsWith('.dxf')
}

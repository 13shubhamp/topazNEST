import type { CutLine } from '../../features/nesting/nestEditorStore'
import type { NestProgress } from '../nest-engine/nestBridge'
import { nestProgressToDxf } from './dxfWriter'
import { nestProgressToSvg } from './svgWriter'
import { downloadTextFile } from '../../utils/downloadFile'

export type CutExportFormat = 'dxf' | 'svg' | 'both'

export function downloadNestCutFiles(
  progress: NestProgress,
  cutLines: CutLine[],
  baseName: string,
  format: CutExportFormat,
): string[] {
  const downloaded: string[] = []

  if (format === 'dxf' || format === 'both') {
    const dxf = nestProgressToDxf(progress, { cutLines })
    downloadTextFile(`${baseName}.dxf`, dxf, 'application/dxf')
    downloaded.push('DXF')
  }

  if (format === 'svg' || format === 'both') {
    const svg = nestProgressToSvg(progress, cutLines)
    downloadTextFile(`${baseName}.svg`, svg, 'image/svg+xml')
    downloaded.push('SVG')
  }

  return downloaded
}

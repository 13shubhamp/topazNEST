import { describe, it, expect } from 'vitest'
import { svgToMm, detectSvgScale } from '../../services/geometry/transforms'

describe('transforms', () => {
  it('converts SVG top-left to mm bottom-left', () => {
    const mm = svgToMm({ x: 10, y: 20 }, 100, 1)
    expect(mm.x).toBe(10)
    expect(mm.y).toBe(80)
  })

  it('detects mm from width attribute', () => {
    const { scaleToMm } = detectSvgScale(100, 50, '200mm', '100mm')
    expect(scaleToMm).toBe(2)
  })

  it('converts px width to mm at 96 DPI', () => {
    const { scaleToMm } = detectSvgScale(512, 512, '512px', '512px')
    expect(scaleToMm).toBeCloseTo(0.264583, 4)
  })
})

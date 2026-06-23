import { describe, it, expect } from 'vitest'
import { parseSvg } from '../features/ingestion/svgParser'
import { validateParsedParts } from '../features/ingestion/svgValidator'

const RECT_SVG = `<?xml version="1.0"?>
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 50" width="100mm" height="50mm">
  <rect id="part-a" x="10" y="10" width="30" height="20" />
</svg>`

const HOLE_SVG = `<?xml version="1.0"?>
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 200" width="200mm" height="200mm">
  <rect id="outer" x="20" y="20" width="160" height="160" />
  <circle id="hole" cx="100" cy="100" r="30" />
</svg>`

const BEZIER_SVG = `<?xml version="1.0"?>
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" width="100mm" height="100mm">
  <path id="curved" d="M 10 50 C 10 10, 90 10, 90 50 C 90 90, 10 90, 10 50 Z" />
</svg>`

describe('svgParser', () => {
  it('parses a closed rect into mm geometry', () => {
    const result = parseSvg(RECT_SVG)
    expect(result.parts).toHaveLength(1)
    expect(result.parts[0].label).toBe('part-a')
    expect(result.parts[0].geometry.outer.closed).toBe(true)
    expect(result.parts[0].areaMm2).toBeGreaterThan(0)
  })

  it('detects inner circle as hole', () => {
    const result = parseSvg(HOLE_SVG)
    expect(result.parts).toHaveLength(1)
    expect(result.parts[0].geometry.holes.length).toBeGreaterThanOrEqual(1)
  })

  it('validates parsed parts', () => {
    const result = parseSvg(RECT_SVG)
    const validation = validateParsedParts(result.parts)
    expect(validation.valid).toBe(true)
  })

  it('samples bezier curves into closed contours', () => {
    const result = parseSvg(BEZIER_SVG)
    expect(result.parts).toHaveLength(1)
    expect(result.parts[0].geometry.outer.points.length).toBeGreaterThan(8)
    expect(result.parts[0].areaMm2).toBeGreaterThan(1000)
  })
})

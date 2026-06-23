import { describe, it, expect } from 'vitest'
import {
  parsePlacedPolygonsFromSparrowSvg,
  polygonsToPlacements,
} from '../../services/nest-engine/sparrowLayoutParser'

describe('sparrowLayoutParser', () => {
  it('parses translated polygons from layout SVG', () => {
    const svg = `
      <svg viewBox="0 0 500 300" xmlns="http://www.w3.org/2000/svg">
        <polygon points="0,0 50,0 50,40 0,40" transform="translate(100 80)" />
        <polygon points="0,0 30,0 30,30 0,30" transform="translate(200 150) rotate(90)" />
      </svg>
    `
    const polygons = parsePlacedPolygonsFromSparrowSvg(svg)
    expect(polygons).toHaveLength(2)
    expect(polygons[0][0]).toEqual({ x: 100, y: 80 })
  })

  it('builds placements with sheet margin offset', () => {
    const templates = [
      {
        partId: 'p1',
        label: 'Part 1',
        geometry: {
          outer: { closed: true, points: [{ x: 0, y: 0 }, { x: 50, y: 0 }, { x: 50, y: 40 }, { x: 0, y: 40 }] },
          holes: [],
        },
      },
    ]
    const placements = polygonsToPlacements(
      [[{ x: 100, y: 80 }, { x: 150, y: 80 }, { x: 150, y: 120 }, { x: 100, y: 120 }]],
      templates,
      5,
    )
    expect(placements).toHaveLength(1)
    expect(placements[0].x).toBe(105)
    expect(placements[0].y).toBe(85)
  })
})

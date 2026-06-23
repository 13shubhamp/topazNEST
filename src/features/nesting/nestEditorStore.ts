import { create } from 'zustand'
import type { Placement, NestProgress } from '../../services/nest-engine/nestBridge'
import { clampPlacementToSheet, rotatePlacementToAngle, templatePartIdFromPlacement } from '../../services/geometry/placementEdit'
import type { SheetOption } from '../inventory/sheetOptions'
import type { ParsedPart } from '../ingestion/partTypes'
import type { FixedOrientation } from '../../services/nest-engine/nestInputs'
import { materialKey } from '../jobs/materialGrouping'

export interface CutLine {
  id: string
  axis: 'x' | 'y'
  positionMm: number
}

export interface PendingNest {
  sheet: SheetOption
}

export interface MaterialNestPreview {
  key: string
  material: string
  thicknessMm: number
  label: string
  /** All part ids included in this nest layout. */
  partIds: string[]
  /** Parts added from the current draft (reassigned on submit). */
  newPartIds: string[]
  /** When set, submit updates this queued instance instead of creating a new job/sheet. */
  mergeIntoInstanceId?: string
  progress: NestProgress
  sheet: SheetOption
  cutLines: CutLine[]
}

export interface NestEditorState {
  parts: ParsedPart[]
  quantities: Record<string, number>
  progress: NestProgress | null
  pendingNest: PendingNest | null
  nestPreviews: MaterialNestPreview[]
  activePreviewKey: string | null
  cutLines: CutLine[]
  isNesting: boolean
  selectedPlacementId: string | null
  selectedCutLineId: string | null
  cutLineMode: boolean
  cutLineAxis: 'x' | 'y'
  past: Placement[][]
  future: Placement[][]
  /** Per-template fixed orientations (one entry per manually rotated instance). */
  fixedOrientationsByTemplate: Record<string, FixedOrientation[]>
  /** Maps a canvas placement id to its slot in fixedOrientationsByTemplate. */
  placementFixedSlot: Record<string, number>

  setParts: (parts: ParsedPart[]) => void
  addParts: (parts: ParsedPart[]) => void
  removePart: (partId: string) => void
  setQuantity: (partId: string, qty: number) => void
  updatePart: (partId: string, patch: Partial<ParsedPart>) => void
  setProgress: (progress: NestProgress | null) => void
  setPendingNest: (pending: PendingNest | null) => void
  setNestPreviews: (previews: MaterialNestPreview[]) => void
  selectMaterialPreview: (key: string) => void
  setIsNesting: (v: boolean) => void
  selectPlacement: (id: string | null) => void
  selectCutLine: (id: string | null) => void
  setCutLineMode: (enabled: boolean) => void
  setCutLineAxis: (axis: 'x' | 'y') => void
  addCutLine: (line: CutLine) => void
  setCutLinePosition: (id: string, positionMm: number) => void
  removeCutLine: (id: string) => void
  clearCutLines: () => void
  pushUndo: (placements: Placement[]) => void
  undo: () => void
  redo: () => void
  setPlacementPosition: (partId: string, x: number, y: number, recordUndo?: boolean) => void
  rotatePlacement: (partId: string, angleDeg: number, recordUndo?: boolean) => void
  clearFixedOrientations: () => void
  resetJob: () => void
}

function clearFixedOrientationState() {
  return {
    fixedOrientationsByTemplate: {} as Record<string, FixedOrientation[]>,
    placementFixedSlot: {} as Record<string, number>,
  }
}

function clearNestPreview() {
  return {
    progress: null,
    pendingNest: null,
    nestPreviews: [] as MaterialNestPreview[],
    activePreviewKey: null as string | null,
    cutLines: [],
    past: [],
    future: [],
    selectedPlacementId: null,
    selectedCutLineId: null,
    cutLineMode: false,
    placementFixedSlot: {} as Record<string, number>,
  }
}

function patchActivePreview(
  previews: MaterialNestPreview[],
  activeKey: string | null,
  patch: Partial<Pick<MaterialNestPreview, 'progress' | 'cutLines'>>,
): MaterialNestPreview[] {
  if (!activeKey) return previews
  return previews.map((p) => (p.key === activeKey ? { ...p, ...patch } : p))
}

export const useNestEditorStore = create<NestEditorState>((set, get) => ({
  parts: [],
  quantities: {},
  progress: null,
  pendingNest: null,
  nestPreviews: [],
  activePreviewKey: null,
  cutLines: [],
  isNesting: false,
  selectedPlacementId: null,
  selectedCutLineId: null,
  cutLineMode: false,
  cutLineAxis: 'y',
  past: [],
  future: [],
  fixedOrientationsByTemplate: {},
  placementFixedSlot: {},

  setParts: (parts) => {
    const quantities: Record<string, number> = {}
    for (const p of parts) {
      quantities[p.id] = 1
    }
    set({ parts, quantities, ...clearNestPreview(), ...clearFixedOrientationState() })
  },

  addParts: (incoming) =>
    set((s) => {
      const quantities = { ...s.quantities }
      for (const p of incoming) {
        quantities[p.id] = quantities[p.id] ?? 1
      }
      return {
        parts: [...s.parts, ...incoming],
        quantities,
        ...clearNestPreview(),
        ...clearFixedOrientationState(),
      }
    }),

  removePart: (partId) =>
    set((s) => {
      const { [partId]: _, ...quantities } = s.quantities
      const { [partId]: __, ...fixedOrientationsByTemplate } = s.fixedOrientationsByTemplate
      return {
        parts: s.parts.filter((p) => p.id !== partId),
        quantities,
        fixedOrientationsByTemplate,
        ...clearNestPreview(),
      }
    }),

  setQuantity: (partId, qty) =>
    set((s) => ({ quantities: { ...s.quantities, [partId]: Math.max(1, qty) } })),

  updatePart: (partId, patch) =>
    set((s) => ({
      parts: s.parts.map((p) => (p.id === partId ? { ...p, ...patch } : p)),
    })),

  setProgress: (progress) =>
    set((s) => ({
      progress,
      nestPreviews: progress
        ? patchActivePreview(s.nestPreviews, s.activePreviewKey, { progress })
        : s.nestPreviews,
    })),

  setPendingNest: (pendingNest) => set({ pendingNest }),

  setNestPreviews: (previews) => {
    const first = previews[0]
    set({
      nestPreviews: previews,
      activePreviewKey: first?.key ?? null,
      progress: first?.progress ?? null,
      pendingNest: first ? { sheet: first.sheet } : null,
      cutLines: first?.cutLines ?? [],
      past: [],
      future: [],
      selectedPlacementId: null,
      selectedCutLineId: null,
      cutLineMode: false,
      placementFixedSlot: {},
    })
  },

  selectMaterialPreview: (key) => {
    const preview = get().nestPreviews.find((p) => p.key === key)
    if (!preview) return
    set({
      activePreviewKey: key,
      progress: preview.progress,
      pendingNest: { sheet: preview.sheet },
      cutLines: preview.cutLines,
      past: [],
      future: [],
      selectedPlacementId: null,
      selectedCutLineId: null,
    })
  },

  setIsNesting: (v) => set({ isNesting: v }),
  selectPlacement: (id) => set({ selectedPlacementId: id, selectedCutLineId: null }),
  selectCutLine: (id) => set({ selectedCutLineId: id, selectedPlacementId: null }),
  setCutLineMode: (cutLineMode) => set({ cutLineMode }),
  setCutLineAxis: (cutLineAxis) => set({ cutLineAxis }),

  addCutLine: (line) =>
    set((s) => {
      const cutLines = [...s.cutLines, line]
      return {
        cutLines,
        nestPreviews: patchActivePreview(s.nestPreviews, s.activePreviewKey, { cutLines }),
        selectedCutLineId: line.id,
        selectedPlacementId: null,
      }
    }),

  setCutLinePosition: (id, positionMm) =>
    set((s) => {
      if (!s.progress) return s
      const cutLines = s.cutLines.map((line) => {
        if (line.id !== id) return line
        const clamped =
          line.axis === 'x'
            ? Math.max(0, Math.min(s.progress!.sheetWidthMm, positionMm))
            : Math.max(0, Math.min(s.progress!.sheetHeightMm, positionMm))
        return { ...line, positionMm: clamped }
      })
      return {
        cutLines,
        nestPreviews: patchActivePreview(s.nestPreviews, s.activePreviewKey, { cutLines }),
      }
    }),

  removeCutLine: (id) =>
    set((s) => {
      const cutLines = s.cutLines.filter((l) => l.id !== id)
      return {
        cutLines,
        nestPreviews: patchActivePreview(s.nestPreviews, s.activePreviewKey, { cutLines }),
        selectedCutLineId: s.selectedCutLineId === id ? null : s.selectedCutLineId,
      }
    }),

  clearCutLines: () =>
    set((s) => ({
      cutLines: [],
      nestPreviews: patchActivePreview(s.nestPreviews, s.activePreviewKey, { cutLines: [] }),
    })),

  pushUndo: (placements) =>
    set((s) => ({
      past: [...s.past, placements],
      future: [],
    })),

  undo: () => {
    const { past, progress, future, activePreviewKey, nestPreviews } = get()
    if (past.length === 0 || !progress) return
    const previous = past[past.length - 1]
    const nextProgress = { ...progress, placements: previous }
    set({
      past: past.slice(0, -1),
      future: [progress.placements, ...future],
      progress: nextProgress,
      nestPreviews: patchActivePreview(nestPreviews, activePreviewKey, { progress: nextProgress }),
    })
  },

  redo: () => {
    const { future, progress, past, activePreviewKey, nestPreviews } = get()
    if (future.length === 0 || !progress) return
    const next = future[0]
    const nextProgress = { ...progress, placements: next }
    set({
      future: future.slice(1),
      past: [...past, progress.placements],
      progress: nextProgress,
      nestPreviews: patchActivePreview(nestPreviews, activePreviewKey, { progress: nextProgress }),
    })
  },

  setPlacementPosition: (partId, x, y, recordUndo = false) => {
    const { progress, pushUndo, activePreviewKey, nestPreviews } = get()
    if (!progress) return
    if (recordUndo) pushUndo(progress.placements)
    const placements = progress.placements.map((p) =>
      p.partId === partId ? { ...p, x, y } : p,
    )
    const nextProgress = { ...progress, placements }
    set({
      progress: nextProgress,
      nestPreviews: patchActivePreview(nestPreviews, activePreviewKey, { progress: nextProgress }),
    })
  },

  rotatePlacement: (partId, angleDeg, recordUndo = true) => {
    const {
      progress,
      pushUndo,
      activePreviewKey,
      nestPreviews,
      fixedOrientationsByTemplate,
      placementFixedSlot,
    } = get()
    if (!progress) return
    const target = progress.placements.find((p) => p.partId === partId)
    if (!target) return
    if (recordUndo) pushUndo(progress.placements)

    const rotated = clampPlacementToSheet(
      rotatePlacementToAngle(target, angleDeg),
      progress.sheetWidthMm,
      progress.sheetHeightMm,
    )
    const placements = progress.placements.map((p) => (p.partId === partId ? rotated : p))
    const nextProgress = { ...progress, placements }

    const templateId = templatePartIdFromPlacement(partId)
    const nextFixed = { ...fixedOrientationsByTemplate }
    const slots = [...(nextFixed[templateId] ?? [])]
    let slotIndex = placementFixedSlot[partId]
    if (slotIndex === undefined) {
      slotIndex = slots.length
    }
    slots[slotIndex] = { geometry: rotated.geometry, rotationDeg: rotated.rotationDeg }
    nextFixed[templateId] = slots

    set({
      progress: nextProgress,
      fixedOrientationsByTemplate: nextFixed,
      placementFixedSlot: { ...placementFixedSlot, [partId]: slotIndex },
      nestPreviews: patchActivePreview(nestPreviews, activePreviewKey, { progress: nextProgress }),
    })
  },

  clearFixedOrientations: () => set(clearFixedOrientationState()),

  resetJob: () =>
    set({
      parts: [],
      quantities: {},
      isNesting: false,
      ...clearNestPreview(),
      ...clearFixedOrientationState(),
    }),
}))

export function previewKeyFromPart(part: ParsedPart): string {
  return materialKey(part.material, part.thicknessMm)
}

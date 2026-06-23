import type { InstanceStatus } from '../services/db/repositories/instances'

const STATUS_LABELS: Record<InstanceStatus, string> = {
  draft: 'Draft',
  nested: 'Nested',
  approved: 'Approved',
  cut: 'Cut',
  closed: 'Closed',
}

interface StatusChipProps {
  status: InstanceStatus
}

export function StatusChip({ status }: StatusChipProps) {
  return <span className={`status-chip status-${status}`}>{STATUS_LABELS[status]}</span>
}

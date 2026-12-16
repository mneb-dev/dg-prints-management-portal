import { DotBadge } from "@/components/dot-badge"
import type { PayrollStatus } from "@/lib/payroll"

export function PayrollStatusBadge({ status }: { status: PayrollStatus }) {
  return status === "approved" ? (
    <DotBadge dotClassName="bg-order-status-teal">Approved</DotBadge>
  ) : (
    <DotBadge dotClassName="bg-order-status-gold">Draft</DotBadge>
  )
}

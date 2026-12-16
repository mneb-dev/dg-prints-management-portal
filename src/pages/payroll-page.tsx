import { HandCoinsIcon } from "lucide-react"

import { PageHeader } from "@/components/page-header"
import { MyPayslipsView } from "@/components/payroll/my-payslips-view"
import { PayrollAdminView } from "@/components/payroll/payroll-admin-view"
import { Empty, EmptyDescription, EmptyMedia, EmptyTitle } from "@/components/ui/empty"
import { useAuth } from "@/lib/auth"
import { SHOW_PAYROLL } from "@/lib/payroll"

/** Admin/superadmin run and approve payroll; staff see only their own approved payslips. */
export function PayrollPage() {
  const { role } = useAuth()
  if (!SHOW_PAYROLL) return <PayrollComingSoon />
  return role === "admin" || role === "superadmin" ? <PayrollAdminView /> : <MyPayslipsView />
}

function PayrollComingSoon() {
  return (
    <div className="flex flex-col gap-4">
      <PageHeader title="Payroll" description="Coming soon" />
      <Empty className="border">
        <EmptyMedia variant="icon">
          <HandCoinsIcon />
        </EmptyMedia>
        <EmptyTitle>Coming soon</EmptyTitle>
        <EmptyDescription>
          Soon you'll be able to view your payslips here, including your days worked, basic pay, layout commissions,
          deductions and net pay for each pay period.
        </EmptyDescription>
      </Empty>
    </div>
  )
}

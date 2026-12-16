import { MyPayslipsView } from "@/components/payroll/my-payslips-view"
import { PayrollAdminView } from "@/components/payroll/payroll-admin-view"
import { useAuth } from "@/lib/auth"

/** Admin/superadmin run and approve payroll; staff see only their own approved payslips. */
export function PayrollPage() {
  const { role } = useAuth()
  return role === "admin" || role === "superadmin" ? <PayrollAdminView /> : <MyPayslipsView />
}

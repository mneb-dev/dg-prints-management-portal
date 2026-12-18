import { lazy } from "react"
import { Navigate, Route, Routes } from "react-router-dom"

import { AppLayout } from "@/layouts/app-layout"
import { ProtectedRoute, PublicOnlyRoute } from "@/lib/route-guards"
import { DashboardPage } from "@/pages/dashboard-page"
import { LoginPage } from "@/pages/login-page"
import { NotFoundPage } from "@/pages/not-found-page"

// Every other page is split into its own chunk and downloaded the first time it's opened (the
// Suspense fallback lives in AppLayout). Login and Dashboard stay in the main bundle: they're the
// first screens anyone sees.
function lazyPage<K extends string>(load: () => Promise<Record<K, React.ComponentType>>, name: K) {
  return lazy(() => load().then((module) => ({ default: module[name] })))
}

const CalculatorPage = lazyPage(() => import("@/pages/calculator-page"), "CalculatorPage")
const CreateOrderPage = lazyPage(() => import("@/pages/create-order-page"), "CreateOrderPage")
const EditOrderPage = lazyPage(() => import("@/pages/edit-order-page"), "EditOrderPage")
const ExpensesPage = lazyPage(() => import("@/pages/expenses-page"), "ExpensesPage")
const FinancePage = lazyPage(() => import("@/pages/finance-page"), "FinancePage")
const IncentivesPage = lazyPage(() => import("@/pages/incentives-page"), "IncentivesPage")
const OrderDetailsPage = lazyPage(() => import("@/pages/order-details-page"), "OrderDetailsPage")
const OrdersPage = lazyPage(() => import("@/pages/orders-page"), "OrdersPage")
const OrderTrashPage = lazyPage(() => import("@/pages/order-trash-page"), "OrderTrashPage")
const PayrollPage = lazyPage(() => import("@/pages/payroll-page"), "PayrollPage")
const ProductsPage = lazyPage(() => import("@/pages/products-page"), "ProductsPage")
const ProfilePage = lazyPage(() => import("@/pages/profile-page"), "ProfilePage")
const RecurringExpensesPage = lazyPage(() => import("@/pages/recurring-expenses-page"), "RecurringExpensesPage")
const SettingsPage = lazyPage(() => import("@/pages/settings-page"), "SettingsPage")
const UsersPage = lazyPage(() => import("@/pages/users-page"), "UsersPage")

function App() {
  return (
    <Routes>
      <Route
        path="/login"
        element={
          <PublicOnlyRoute>
            <LoginPage />
          </PublicOnlyRoute>
        }
      />

      <Route
        element={
          <ProtectedRoute>
            <AppLayout />
          </ProtectedRoute>
        }
      >
        <Route path="/dashboard" element={<DashboardPage />} />
        <Route path="/calculator" element={<CalculatorPage />} />
        <Route path="/orders" element={<OrdersPage />} />
        <Route
          path="/orders/new"
          element={
            <ProtectedRoute permission="manage_orders">
              <CreateOrderPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/orders/trash"
          element={
            <ProtectedRoute roles={["admin", "superadmin"]}>
              <OrderTrashPage />
            </ProtectedRoute>
          }
        />
        <Route path="/orders/:id" element={<OrderDetailsPage />} />
        <Route
          path="/orders/:id/edit"
          element={
            <ProtectedRoute permission="manage_orders">
              <EditOrderPage />
            </ProtectedRoute>
          }
        />
        <Route path="/products" element={<ProductsPage />} />
        <Route
          path="/expenses"
          element={
            <ProtectedRoute permission="manage_expenses">
              <ExpensesPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/expenses/recurring"
          element={
            <ProtectedRoute roles={["admin", "superadmin"]}>
              <RecurringExpensesPage />
            </ProtectedRoute>
          }
        />
        {/* Everyone: staff see their own payslips, admin/superadmin run payroll. */}
        <Route path="/payroll" element={<PayrollPage />} />
        <Route
          path="/finance"
          element={
            <ProtectedRoute roles={["admin", "superadmin"]}>
              <FinancePage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/incentives"
          element={
            <ProtectedRoute permission="manage_incentives">
              <IncentivesPage />
            </ProtectedRoute>
          }
        />
        <Route path="/profile" element={<ProfilePage />} />
        <Route
          path="/settings"
          element={
            <ProtectedRoute permission="manage_settings" bypassPermissionRoles={["superadmin"]}>
              <SettingsPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/users"
          element={
            <ProtectedRoute roles={["admin", "superadmin"]}>
              <UsersPage />
            </ProtectedRoute>
          }
        />
        <Route path="*" element={<NotFoundPage />} />
      </Route>

      <Route path="/" element={<Navigate to="/dashboard" replace />} />
    </Routes>
  )
}

export default App

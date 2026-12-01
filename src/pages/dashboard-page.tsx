import { PlusIcon } from "lucide-react"
import { Link } from "react-router-dom"

import { PageHeader } from "@/components/page-header"
import { RefreshButton } from "@/components/refresh-button"
import { Button } from "@/components/ui/button"
import { ChannelMixCard } from "@/components/dashboard/channel-mix-card"
import { HotProductsCard } from "@/components/dashboard/hot-products-card"
import { PaymentSummaryCard } from "@/components/dashboard/payment-summary-card"
import { RecentOrdersCard } from "@/components/dashboard/recent-orders-card"
import { SalesChartCard } from "@/components/dashboard/sales-chart-card"
import { StatusPipelineCard } from "@/components/dashboard/status-pipeline-card"
import { TopCustomersCard } from "@/components/dashboard/top-customers-card"
import { useAuth } from "@/lib/auth"
import { useDashboardRefresh } from "@/lib/orders"

export function DashboardPage() {
  const { hasPermission } = useAuth()
  const { refresh, isRefreshing } = useDashboardRefresh()

  return (
    <div className="flex flex-col gap-8">
      <PageHeader
        title="Dashboard"
        description="Snapshot of orders, payments, and demand."
        actions={
          <>
            <RefreshButton onRefresh={refresh} isRefreshing={isRefreshing} />
            {hasPermission("manage_orders") ? (
              <Button render={<Link to="/orders/new" />} nativeButton={false}>
                <PlusIcon data-icon="inline-start" />
                <span className="hidden sm:inline">New Order</span>
              </Button>
            ) : undefined}
          </>
        }
      />

      {/* Order status first — the pipeline replaced the old per-status tile row. */}
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-3">
        <StatusPipelineCard />
        <PaymentSummaryCard />
      </div>

      <SalesChartCard />

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-3">
        <RecentOrdersCard />
        <TopCustomersCard />
      </div>

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-3">
        <HotProductsCard className="xl:col-span-2" />
        <ChannelMixCard />
      </div>
    </div>
  )
}

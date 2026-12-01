import { Suspense, useEffect } from "react"
import { Link, Outlet, useLocation } from "react-router-dom"

import { AppSidebar } from "@/components/app-sidebar"
import { SalesVisibilityToggle } from "@/components/sales-visibility-toggle"
import { ThemeToggle } from "@/components/theme-toggle"
import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from "@/components/ui/breadcrumb"
import { Separator } from "@/components/ui/separator"
import { Skeleton } from "@/components/ui/skeleton"
import { SidebarInset, SidebarProvider, SidebarTrigger } from "@/components/ui/sidebar"
import { TooltipProvider } from "@/components/ui/tooltip"
import { useAuth } from "@/lib/auth"
import { getBreadcrumbSegments } from "@/lib/breadcrumbs"
import { NavGuardProvider } from "@/lib/nav-guard"
import { useOrderChannels } from "@/lib/order-channels"
import { usePaymentMethods } from "@/lib/payment-methods"
import { useSettings } from "@/lib/settings"

/** Placeholder while a lazy-loaded page's code downloads: a title line and a content block. */
function PageLoading() {
  return (
    <div className="flex flex-col gap-4" aria-busy="true" aria-label="Loading page">
      <Skeleton className="h-8 w-48" />
      <Skeleton className="h-64 w-full" />
    </div>
  )
}

export function AppLayout() {
  const location = useLocation()
  const segments = getBreadcrumbSegments(location.pathname)
  const { refreshCurrentUser } = useAuth()
  // Warms these fetches here so the order form's payment/channel pickers and
  // shipping fee prefill don't flicker empty while they load.
  useSettings()
  usePaymentMethods()
  useOrderChannels()

  useEffect(() => {
    refreshCurrentUser()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  return (
    <TooltipProvider>
      <NavGuardProvider>
        <SidebarProvider>
          <AppSidebar />
          <SidebarInset>
            <header className="sticky top-0 z-20 flex h-14 shrink-0 items-center gap-2 border-b border-border bg-card/80 pr-[max(1rem,env(safe-area-inset-right))] pl-[max(1rem,env(safe-area-inset-left))] backdrop-blur-sm md:h-16">
              <SidebarTrigger className="-ml-1 max-md:size-10" />
              <Separator orientation="vertical" className="mr-2 h-4" />
              {segments.length > 0 && (
                <Breadcrumb className="min-w-0">
                  <BreadcrumbList className="flex-nowrap">
                    {segments.map((segment, index) => {
                      const isLast = index === segments.length - 1
                      return (
                        // Phones only have room for the current page; earlier crumbs show from md.
                        <div
                          key={segment.label}
                          className={
                            isLast
                              ? "flex min-w-0 items-center gap-1.5"
                              : "hidden items-center gap-1.5 md:flex"
                          }
                        >
                          {index > 0 && <BreadcrumbSeparator className="max-md:hidden" />}
                          <BreadcrumbItem className="min-w-0">
                            {segment.href ? (
                              <BreadcrumbLink render={<Link to={segment.href} />}>
                                {segment.label}
                              </BreadcrumbLink>
                            ) : (
                              <BreadcrumbPage className="truncate">{segment.label}</BreadcrumbPage>
                            )}
                          </BreadcrumbItem>
                        </div>
                      )
                    })}
                  </BreadcrumbList>
                </Breadcrumb>
              )}
              <div className="ml-auto flex shrink-0 items-center gap-1">
                <SalesVisibilityToggle />
                <ThemeToggle />
              </div>
            </header>
            <div className="mx-auto flex w-full min-w-0 max-w-[1600px] flex-1 flex-col gap-4 p-4 md:p-6">
              {/* Pages are lazy-loaded (App.tsx); this shows while a page's code downloads. */}
              <Suspense fallback={<PageLoading />}>
                <Outlet />
              </Suspense>
            </div>
          </SidebarInset>
        </SidebarProvider>
      </NavGuardProvider>
    </TooltipProvider>
  )
}

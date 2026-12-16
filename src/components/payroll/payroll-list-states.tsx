import type { ReactNode } from "react"
import { HandCoinsIcon, TriangleAlertIcon } from "lucide-react"

import { TABLE_SURFACE_CLASS } from "@/components/table-surface"
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty"
import { Skeleton } from "@/components/ui/skeleton"

/** Loading, error and empty states shared by the admin and staff payroll lists. */
export function PayrollTableSkeleton() {
  return (
    <div className={TABLE_SURFACE_CLASS} aria-busy>
      {Array.from({ length: 5 }).map((_, index) => (
        <div key={index} className="flex items-center justify-between gap-4 border-b px-4 py-4 last:border-b-0">
          <Skeleton className="h-4 w-40" />
          <Skeleton className="h-4 w-20" />
        </div>
      ))}
    </div>
  )
}

export function PayrollError({ title, error }: { title: string; error: string | null }) {
  return (
    <Empty className={TABLE_SURFACE_CLASS}>
      <EmptyHeader>
        <EmptyMedia variant="icon">
          <TriangleAlertIcon />
        </EmptyMedia>
        <EmptyTitle>{title}</EmptyTitle>
        <EmptyDescription>{error ?? "Something went wrong."}</EmptyDescription>
      </EmptyHeader>
    </Empty>
  )
}

export function PayrollEmpty({
  title,
  description,
  action,
}: {
  title: string
  description: string
  action?: ReactNode
}) {
  return (
    <Empty className={TABLE_SURFACE_CLASS}>
      <EmptyHeader>
        <EmptyMedia variant="icon">
          <HandCoinsIcon />
        </EmptyMedia>
        <EmptyTitle>{title}</EmptyTitle>
        <EmptyDescription>{description}</EmptyDescription>
      </EmptyHeader>
      {action ? <EmptyContent>{action}</EmptyContent> : null}
    </Empty>
  )
}

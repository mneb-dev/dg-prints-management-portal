export type BreadcrumbSegment = {
  label: string
  href?: string
}

const ROUTES: { pattern: RegExp; segments: BreadcrumbSegment[] }[] = [
  { pattern: /^\/dashboard$/, segments: [{ label: "Dashboard" }] },
  { pattern: /^\/calculator$/, segments: [{ label: "Calculator" }] },
  { pattern: /^\/orders$/, segments: [{ label: "Orders" }] },
  {
    pattern: /^\/orders\/new$/,
    segments: [{ label: "Orders", href: "/orders" }, { label: "New Order" }],
  },
  {
    pattern: /^\/orders\/[^/]+\/edit$/,
    segments: [{ label: "Orders", href: "/orders" }, { label: "Edit Order" }],
  },
  {
    pattern: /^\/orders\/[^/]+$/,
    segments: [{ label: "Orders", href: "/orders" }, { label: "Order Details" }],
  },
  { pattern: /^\/products$/, segments: [{ label: "Products" }] },
  { pattern: /^\/expenses$/, segments: [{ label: "Expenses" }] },
  {
    pattern: /^\/expenses\/recurring$/,
    segments: [{ label: "Expenses", href: "/expenses" }, { label: "Recurring" }],
  },
  { pattern: /^\/payroll$/, segments: [{ label: "Payroll" }] },
  { pattern: /^\/finance$/, segments: [{ label: "Finance" }] },
  { pattern: /^\/incentives$/, segments: [{ label: "Incentives" }] },
  { pattern: /^\/settings$/, segments: [{ label: "Settings" }] },
  { pattern: /^\/users$/, segments: [{ label: "Users" }] },
  { pattern: /^\/profile$/, segments: [{ label: "Profile" }] },
]

export function getBreadcrumbSegments(pathname: string): BreadcrumbSegment[] {
  const match = ROUTES.find((route) => route.pattern.test(pathname))
  return match?.segments ?? []
}

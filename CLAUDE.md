# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project layout

This repo is a single frontend app at the repo root (`dg-prints-management-portal`). It talks to the sibling
`dg-prints-management-server` repo (Express + Supabase) over HTTP — see that repo's own CLAUDE.md for the API side.

## Commands

- `npm install` — install dependencies
- `npm run dev` — start the Vite dev server with HMR
- `npm run build` — type-check (`tsc -b`) then production-build with Vite (output in `dist/`)
- `npm run preview` — preview the production build locally
- `npm run lint` — run Oxlint, then `scripts/check-spacing.mjs` (`npm run check:spacing` alone)

There is no test runner configured yet.

## Architecture

- **Stack**: React 19 + TypeScript, built with Vite 8, using `@vitejs/plugin-react` (Oxc-based Fast Refresh).
- **Linting**: Oxlint (not ESLint) configured via `.oxlintrc.json`, currently with plugins `react`, `typescript`, `oxc` and rules for `react/rules-of-hooks` and `react/only-export-components`. Type-aware linting is not yet enabled (would require `oxlint-tsgolint` and `"options": { "typeAware": true }` in that config).
- **TypeScript project structure**: split config via `tsconfig.json` (solution file) referencing `tsconfig.app.json` (app source) and `tsconfig.node.json` (Vite config/tooling) — standard Vite `react-ts` template layout.
- **Entry point**: `src/main.tsx` mounts `App` into `index.html`'s `#root`. `App.tsx` defines all routes with `react-router-dom`; authenticated pages render inside `AppLayout` behind `ProtectedRoute`, `/login` is wrapped in `PublicOnlyRoute` (see `src/lib/route-guards.tsx`).
- **Code splitting**: every page except Login, Dashboard and NotFound is `React.lazy`-loaded in `App.tsx` (the `lazyPage` helper), with one `<Suspense>` around `AppLayout`'s `<Outlet/>`. New pages should be added the same way; heavy, rarely opened dialogs can be lazy too (see the SPX dialogs in `orders-page.tsx`).
- **UI**: shadcn/ui (`base-nova` style) on top of `@base-ui/react` primitives (**not** Radix — see `.agents/skills/shadcn/rules/base-vs-radix.md` and the `migrate-radix-to-base` skill before using Radix-style APIs), Tailwind v4.
- **Spacing**: padding and gaps only use 4/8/16/24/32/48px (Tailwind `1 2 4 6 8 12`); the lint step enforces it. Rules for picking a step: `docs/design-system.md` → "Spacing".

### State management: Redux Toolkit behind hook facades

Global state lives in a Redux Toolkit store (`src/lib/store.ts`) with one slice per domain: `auth-slice.ts`,
`theme-slice.ts`, `products-slice.ts`, `orders-slice.ts`. Components never import the slices or `useAppSelector`/
`useAppDispatch` (`src/lib/hooks.ts`) directly — each domain has a same-named `.tsx` facade file
(`auth.tsx`, `theme.tsx`, `products.tsx`, `orders.tsx`) that re-exports the slice's types/constants and exposes a
single hook (`useAuth`, `useTheme`, `useProducts`, `useOrders`). Always go through the facade, and add new
domain types/constants to the slice, re-exporting them from the facade rather than duplicating them.

- **Persistence**: `src/lib/persist-subscribe.ts` subscribes to the store and mirrors `auth`, `theme` and
  `salesVisibility` to `localStorage`, writing only when one of those slices changes (theme is a
  `"light" | "dark" | "system"` preference; `ThemeSync` in `theme.tsx` resolves it and follows the OS live)
  (there is no `redux-persist`; it's a hand-rolled subscriber). Server-backed data (orders, products, …) is not persisted.
- **Everything is wired to the real backend**: thunks in the `*-slice.ts` files call `apiClient`
  (`src/lib/api-client.ts`, an axios instance pointed at `VITE_API_BASE_URL`, default `http://localhost:3000/api`).
  Login is a real credential check (`loginThunk` → JWT); orders, numbers and ids come from the server.
- **Fetch-once reference data**: list thunks for reference data (categories, order statuses, payment methods,
  settings, incentive tiers, order stats, …) carry a `condition` that skips the request unless the slice's status
  is `"idle"` — this dedupes sibling components mounting together. Follow that pattern for new ones; reset the
  status to `"idle"` to force a refetch (e.g. `markOrdersChanged` / `markDashboardStale` in `orders-slice.ts`).
- **Dashboard sales chart** reads slim rows from `GET /orders/sales-points` (`SalesPoint`), cached per date range
  (`salesKey`) and cleared by `markOrdersChanged` after any order write.

### Pricing and order domain logic

- `src/lib/pricing-resolver.ts` decides, given a product and the option values a user picked, whether pricing is
  a manual package choice (`kind: "package"`, multiple same-type candidates), an automatically resolved single
  entry (`kind: "auto"`), or unresolvable (`kind: "none"`), and computes line totals per `pricingType`
  (`Package` / `Per Unit` / `Fixed` / `Manual`). `Per Unit` multiplies by `width * height` when both are set.
- `src/lib/order-status.ts` defines the status flow per `ProductCategory` and which statuses are terminal/refundable.
- `src/lib/sticker-quotation.ts` and `src/lib/length-units.ts` support sticker-specific quoting math in the order form.

### Viewing an order

- The order read view is `src/components/orders/order-details-view.tsx` (`OrderDetailsView`, `layout="page" | "sheet"`),
  used by both the full page `/orders/:id` (`order-details-page.tsx` — the link staff share; "Copy link" copies it)
  and the Orders page's right-side slide-over (`order-details-sheet.tsx`). Clicking a row/card or the order number
  on the Orders page opens the sheet via `?order=<id>` (Back closes it); ctrl/middle-click the number for the full page.
  The sheet renders instantly from the list row (list rows are full orders) and refreshes via `useOrder`.
- The view's **Activity** card shows the order's full change history (`useOrderActivity` → `GET /orders/:id/activity`,
  refetched when `updatedAt`/`arrangedAt`/`orRequest.updatedAt` change). `src/lib/order-activity.ts` turns the stored
  dotted field paths into text (`FIELD_LABELS`, money/date/user fields); unknown fields fall back to a humanized name.

### Toasts and Undo

- Toast look (type colors, 5 s countdown bar) is global — see `docs/design-system.md` → "Toasts".
- Every delete goes through `deleteWithUndo` (`src/lib/undo-delete.ts`): hidden at once, sent after a 6 s Undo
  window. A list showing a deletable record must filter it with `useWithoutPendingDeletes(items, kind)`
  (done in the facade hooks: orders, products, expenses, recurring, users, payrolls; settings lists do it themselves).

### Order Trash

- Deleting an order moves it to Trash (`DeleteOrderDialog` requires a reason, sent as `DELETE /orders/:id` body `{ reason }`).
  Admin/superadmin review it at `/orders/trash` (`order-trash-page.tsx`, opened from the Orders page's "Trash" button with
  its count): preview, **Restore** (same order number, everything as it was) or **Delete forever**. Data hooks live in
  `src/lib/order-trash.ts` (local state, no slice). Trashed orders are out of every list and total until restored.

### Payroll

- `SHOW_PAYROLL` (`src/lib/payroll.tsx`) is on everywhere; set it to `import.meta.env.DEV` to show "Coming soon" on deployed sites.
- The daily bonus is called **Daily Team Bonus** on screen (code names stay `dailyBonus`) and everyone sees it. It earns from `DAILY_BONUS_START_DATE`
  (2027-01-01, mirrors the server's `daily_bonus_start_date()`); before that the Incentives page shows a start banner and a preview.
- `/payroll` is open to every signed-in user: admin/superadmin get `PayrollAdminView` (list, Run payroll form, side sheet at
  `?payroll=<id>` with Approve / Edit / Delete / Reopen), staff get `MyPayslipsView` (`GET /payroll/mine`: own, approved only, **no amounts**). Opening a payslip asks for the
  password every time (`openMyPayslip` → `POST /payroll/mine/:id/open`; wrong = 403, so the 401 sign-out interceptor isn't hit);
  the opened payslip lives only in the view's local state, never in the store, and is dropped when the sheet closes.
- Saving only makes a draft; approval pays. The run form's totals are a preview (`usePayrollEarnings`) and the server computes the
  real ones. `GET /payroll/staff` lists who can be paid (not `/users`, which needs `manage_users`). Approving sends the total on screen and is refused if it changed.
- Each payroll expense's note holds the full pay breakdown, written by the server on approval; its notes field allows 5,000 characters
  (`PAYROLL_EXPENSE_NOTES_MAX_LENGTH`), other expenses 300.
- Adjustments (extra pay) and deductions are the same `PayrollItem` shape, both always positive; the run form edits both with
  `PayItemsCell`.
- `PayslipDetails` (both views) expands days worked; commissions and bonus show only a total and count, to keep payslips small.
- Absent days earn no Daily Team Bonus (half days do). The run form applies this itself from `usePayrollEarnings`' per-day `bonusItems`;
  keep it in step with the server's `payroll_bonus_owed`. `late` items (before the period, completed by a late payment) always count.
- `payroll-slice.ts` resets itself on `loggedOut`, so pay never stays in memory for the next person on a shared computer.
- Payroll pays layout commissions and daily bonuses, so the Incentives page shows those as "Paid in payroll". The daily bonus has no
  Release button (payroll only, user decision 2026-12-17): its month table shows what's still `owed`, and Undo for months released before.

### Delivery address (SPX-style)

- The order form's delivery section stores `shippingAddress.parts` (`detail`, `barangay`, `city`, `province`,
  `zip`) next to the one-line `address` (composed by `composeAddress` in `src/lib/ph-address.ts`, mirrored by
  the server). Orders/drafts without `parts` show their free text read-only and save it unchanged.
  Exception: picking a repeat customer on a new order whose last address has no `parts` Autofills it
  automatically (`convertLegacyAddress` in `order-form.tsx`, address fields only, "Filled in from their last
  order" line + warning when uncertain). Editing an old order never converts on its own.
- Location data: `public/ph-address/` (index.json + one file per province, towns carry SPX's postal code),
  generated from SPX's own mass order template `public/spx/mass_order_creation_template_ph_V2.xlsx` by
  `node scripts/build-ph-address.mjs` — don't hand-edit. Names are SPX's exact spellings (some older, e.g.
  "Compostela Valley", "North Cotabato"); the server accepts them via `SPX_PROVINCE_ALIASES` (the script
  checks). The SPX zone (North Luzon etc.) comes from the template and is only displayed. Picking a town or
  Autofill fills the postal code unless one was typed.
- `src/components/orders/address-location-picker.tsx` is the Province → City → Barangay picker;
  `src/lib/ph-address-parse.ts` is Paste & Autofill (local matching; ambiguous levels are left empty and
  flagged, never guessed).
- "Copy all" uses `formatShippingForSpx` — one line for SPX's Paste & Autofill.
- **Export to SPX** (Orders page, admin/superadmin with `manage_orders`): `spx-export-dialog.tsx` lists paid, unarranged orders with
  a delivery address and status "To Pack" (found by label, falling back to `pack`), prefilled from Settings →
  Shipping "SPX export defaults" (`settings.spxExportDefaults`: weight, L/W/H, item type) and editable per order; `src/lib/spx-workbook.ts` writes the rows into a copy of
  the SPX template (only the Order Sheet's rows change — other sheets and drop-downs are kept). COD is always
  "N", payer defaults to Sender Pay, item name = "Product: notes" per item (product only when no notes), joined with " | ", parcel value = order total minus the shipping fee. After downloading, staff can mark the exported orders arranged. When SPX
  publishes a new template, replace the file in `public/spx/` and re-run the build script.
- **SPX tracking**: SPX finds a parcel by its Customer Reference No. = our order number, so arranged orders have SPX tracking links to
  `spx.ph/track?DGP-…` (older orders: `ORD-…`) (`spxTrackingUrl`; the orders-list truck chip copies it, `spx-track-link.tsx` on the order page opens or copies it).
  SPX's own tracking number isn't stored. **Import SPX bookings** (Orders page, admin/superadmin only —
  server enforces it too) reads SPX's order report (`src/lib/spx-tracking-import.ts`, columns found by header)
  and marks the orders in its Customer Reference No. arranged; parcels booked directly in SPX have "-" there and
  are skipped. Dry run first, then marks the picked rows. The same report's shipping fees are logged from the Expenses page instead:
- **Import SPX fees** (Expenses page, `manage_expenses`; `src/components/expenses/spx-fees-import-button.tsx`, parser
  `src/lib/spx-fees-import.ts`, both parsers share `src/lib/xlsx-read.ts`) opens the normal expense form prefilled:
  sum of "Actual Shipping Fee" (non-numbers such as "Confirm later" are skipped and counted), dated the latest "Create Time"
  (SPX writes it day-first, `30-11-2026 18:21`), Professional Services, GCash, notes `SPX Fees (Nov 1 – Nov 30, 2026)`.
  Warns when an expense with that note already exists. Staff check it and save.

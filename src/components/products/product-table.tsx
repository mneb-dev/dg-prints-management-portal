import { useState, type MouseEvent, type ReactNode } from "react"
import {
  ExternalLinkIcon,
  ImagesIcon,
  Loader2Icon,
  MoreHorizontalIcon,
  PackageSearchIcon,
  PencilIcon,
  PlusIcon,
  Trash2Icon,
  TriangleAlertIcon,
  XIcon,
} from "lucide-react"

import { DataCardItem, DataCardList, DataCardListSkeleton } from "@/components/data-card-list"
import { CategoryTile } from "@/components/products/category-tile"
import { NewBadge } from "@/components/new-badge"
import { Badge } from "@/components/ui/badge"
import { TABLE_HEAD_CLASS, TABLE_HEADER_CLASS, TABLE_SURFACE_CLASS } from "@/components/table-surface"
import { Button } from "@/components/ui/button"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty"
import { Skeleton } from "@/components/ui/skeleton"
import { Switch } from "@/components/ui/switch"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip"
import { isNewProduct } from "@/lib/new-products"
import { cn, formatCurrency } from "@/lib/utils"
import { summarizePricing, type Product } from "@/lib/products"
import { SHOP_URL } from "@/lib/shop-url"
import type { Role } from "@/lib/users-slice"

/** Neutral chip + dot, like every other status chip in the app (docs/design-system.md). */
function ProductStatusBadge({ status }: { status: Product["status"] }) {
  const isActive = status === "Active"
  return (
    <Badge variant="secondary" className="gap-1.5">
      <span
        aria-hidden
        className={cn(
          "size-2 shrink-0 translate-y-px rounded-full",
          isActive ? "bg-order-status-teal" : "bg-muted-foreground/40"
        )}
      />
      <span className="leading-tight">{status}</span>
    </Badge>
  )
}

/** "₱120 – ₱850" across a product's configured prices, or a single price. */
function priceRange(product: Product): string | null {
  const prices = product.pricing.map((entry) => entry.price).filter((price) => Number.isFinite(price) && price > 0)
  if (prices.length === 0) return null
  const min = Math.min(...prices)
  const max = Math.max(...prices)
  return min === max ? formatCurrency(min) : `${formatCurrency(min)} – ${formatCurrency(max)}`
}

function stopRowClick(event: MouseEvent) {
  event.stopPropagation()
}

/** One-click "list in online shop" switch. Flips optimistically and snaps back if the save fails
 * (the caller toasts). Read-only for people who can't manage products. */
function ShopToggle({
  product,
  onToggle,
  readOnly,
}: {
  product: Product
  onToggle?: (product: Product, showInShop: boolean) => Promise<void>
  readOnly: boolean
}) {
  const [pending, setPending] = useState<boolean | null>(null)
  const checked = pending ?? product.showInShop

  async function handleChange(next: boolean) {
    if (!onToggle) return
    setPending(next)
    try {
      await onToggle(product, next)
    } catch {
      // Error already surfaced by the caller; dropping `pending` reverts to the saved value.
    } finally {
      setPending(null)
    }
  }

  // Only for a saved listing — the shop 404s on a product that isn't shown there yet.
  const shopProductUrl = SHOP_URL && product.showInShop ? `${SHOP_URL}/shop/${product.id}` : null

  return (
    <span className="inline-flex items-center gap-1">
      <label className="inline-flex items-center gap-1.5 text-xs text-muted-foreground" onClick={stopRowClick}>
        <Switch
          size="sm"
          checked={checked}
          disabled={readOnly || !onToggle || pending !== null}
          onCheckedChange={(next) => handleChange(!!next)}
          aria-label={`Show ${product.name} in online shop`}
        />
        <span className="leading-tight">{checked ? "Listed" : "Hidden"}</span>
      </label>
      {shopProductUrl && (
        <Tooltip>
          <TooltipTrigger
            render={
              <a
                href={shopProductUrl}
                target="_blank"
                rel="noopener noreferrer"
                onClick={stopRowClick}
                aria-label={`View ${product.name} in the online shop (opens in a new tab)`}
                className="inline-flex size-6 items-center justify-center rounded-md text-muted-foreground outline-none transition-colors hover:bg-accent hover:text-accent-foreground focus-visible:ring-3 focus-visible:ring-ring/50"
              />
            }
          >
            <ExternalLinkIcon className="size-3.5" />
          </TooltipTrigger>
          <TooltipContent>View in online shop</TooltipContent>
        </Tooltip>
      )}
    </span>
  )
}

const THUMB_CLASS = "size-10 shrink-0 rounded-lg"

/** The product's main image as a small thumbnail, or its category placeholder tile (the same one
 *  the online shop shows) when it has no image or the image fails to load. */
function ProductThumb({ product }: { product: Product }) {
  const url = product.images[0]?.url
  // Remember which URL failed rather than a boolean, so a replaced main image gets a fresh attempt.
  const [failedUrl, setFailedUrl] = useState<string | null>(null)

  if (!url || failedUrl === url) {
    return <CategoryTile category={product.category} className={THUMB_CLASS} iconClassName="size-5" />
  }
  return (
    <img
      src={url}
      alt=""
      loading="lazy"
      decoding="async"
      onError={() => setFailedUrl(url)}
      className={`${THUMB_CLASS} border bg-muted object-cover`}
    />
  )
}

/** Edit button + "more" menu — the same in a table row and a phone card. */
function RowActions({
  product,
  onEdit,
  onDelete,
  onManageImages,
}: {
  product: Product
  onEdit: (product: Product) => void
  onDelete: (product: Product) => void
  onManageImages?: (product: Product) => void
}) {
  return (
    <div className="flex justify-end gap-1">
      <Tooltip>
        <TooltipTrigger
          render={
            <Button variant="ghost" size="icon-sm" aria-label={`Edit ${product.name}`} onClick={() => onEdit(product)} />
          }
        >
          <PencilIcon />
        </TooltipTrigger>
        <TooltipContent>Edit product</TooltipContent>
      </Tooltip>
      <DropdownMenu>
        <DropdownMenuTrigger
          render={
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label={`More actions for ${product.name}`}
              className="data-popup-open:bg-accent data-popup-open:text-accent-foreground"
            />
          }
        >
          <MoreHorizontalIcon />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="min-w-44">
          {onManageImages && (
            <>
              <DropdownMenuItem onClick={() => onManageImages(product)}>
                <ImagesIcon />
                <span className="leading-tight">
                  Manage images
                  {product.images.length > 0 && (
                    <span className="text-muted-foreground"> · {product.images.length}</span>
                  )}
                </span>
              </DropdownMenuItem>
              <DropdownMenuSeparator />
            </>
          )}
          <DropdownMenuItem variant="destructive" onClick={() => onDelete(product)}>
            <Trash2Icon />
            <span className="leading-tight">Delete product</span>
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  )
}

/** The only row action for staff with manage_products — they view products read-only but can manage images. */
function ImagesAction({ product, onManageImages }: { product: Product; onManageImages: (product: Product) => void }) {
  return (
    <div className="flex justify-end">
      <Tooltip>
        <TooltipTrigger
          render={
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label={`Manage images for ${product.name}`}
              onClick={() => onManageImages(product)}
            />
          }
        >
          <ImagesIcon />
        </TooltipTrigger>
        <TooltipContent>
          Manage images{product.images.length > 0 && ` · ${product.images.length}`}
        </TooltipContent>
      </Tooltip>
    </div>
  )
}

function Columns({ showActions }: { showActions: boolean }) {
  return (
    <TableHeader className={TABLE_HEADER_CLASS}>
      <TableRow className="hover:bg-transparent">
        <TableHead className={TABLE_HEAD_CLASS}>Product</TableHead>
        <TableHead className={TABLE_HEAD_CLASS}>Pricing</TableHead>
        <TableHead className={TABLE_HEAD_CLASS}>Status</TableHead>
        <TableHead className={TABLE_HEAD_CLASS}>Online shop</TableHead>
        {showActions && (
          <TableHead className={cn(TABLE_HEAD_CLASS, "text-right")}>
            <span className="sr-only">Actions</span>
          </TableHead>
        )}
      </TableRow>
    </TableHeader>
  )
}

export function ProductTable({
  footer,
  products,
  isLoading,
  isFetching,
  isError,
  error,
  hasActiveFilters,
  searchTerm,
  canManage,
  role,
  onClearFilters,
  onCreate,
  onEdit,
  onView,
  onDelete,
  onManageImages,
  onToggleShop,
}: {
  /** Rendered inside the table surface, below the rows (the pager). Hidden in loading/empty/error states. */
  footer?: ReactNode
  products: Product[]
  isLoading?: boolean
  isFetching?: boolean
  isError?: boolean
  error?: string | null
  hasActiveFilters?: boolean
  searchTerm?: string
  canManage?: boolean
  role?: Role | null
  onClearFilters?: () => void
  onCreate?: () => void
  onEdit: (product: Product) => void
  /** Read-only details, for people who can't edit (staff). */
  onView?: (product: Product) => void
  onDelete: (product: Product) => void
  /** Admin/superadmin or manage_products — omit to hide the "Manage images" action. */
  onManageImages?: (product: Product) => void
  /** Saves the online-shop flag; should reject on failure so the switch reverts. */
  onToggleShop?: (product: Product, showInShop: boolean) => Promise<void>
}) {
  const showActions = role !== "staff" && !!canManage
  // Staff who can manage images get just that one action in an otherwise read-only row.
  const imagesOnly = !showActions && !!onManageImages
  const showActionsColumn = showActions || imagesOnly
  // Same fixed "now" approach as useNewProducts (the sidebar count): "new" is measured in days.
  const [now] = useState(() => Date.now())

  if (isLoading) {
    return (
      <div className={TABLE_SURFACE_CLASS}>
        <DataCardListSkeleton />
        <Table className="max-md:hidden">
          <Columns showActions={showActionsColumn} />
          <TableBody>
            {Array.from({ length: 10 }).map((_, index) => (
              <TableRow key={index}>
                <TableCell className="px-4">
                  <div className="flex items-center gap-3">
                    <Skeleton className="size-10 shrink-0 rounded-lg" />
                    <div className="flex flex-col gap-1.5">
                      <Skeleton className="h-4 w-40" />
                      <Skeleton className="h-3 w-24" />
                    </div>
                  </div>
                </TableCell>
                <TableCell className="px-4">
                  <Skeleton className="h-4 w-28" />
                  <Skeleton className="mt-1.5 h-3 w-20" />
                </TableCell>
                <TableCell className="px-4">
                  <Skeleton className="h-5 w-16 rounded-full" />
                </TableCell>
                <TableCell className="px-4">
                  <Skeleton className="h-4 w-16" />
                </TableCell>
                {showActionsColumn && (
                  <TableCell className="px-4">
                    <div className="flex justify-end gap-1">
                      <Skeleton className="size-7 rounded-md" />
                      {showActions && <Skeleton className="size-7 rounded-md" />}
                    </div>
                  </TableCell>
                )}
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
    )
  }

  if (isError) {
    return (
      <Empty className={TABLE_SURFACE_CLASS}>
        <EmptyHeader>
          <EmptyMedia variant="icon">
            <TriangleAlertIcon />
          </EmptyMedia>
          <EmptyTitle>Couldn't load products</EmptyTitle>
          <EmptyDescription>{error ?? "Something went wrong."}</EmptyDescription>
        </EmptyHeader>
      </Empty>
    )
  }

  if (products.length === 0) {
    if (hasActiveFilters) {
      return (
        <Empty className={TABLE_SURFACE_CLASS}>
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <PackageSearchIcon />
            </EmptyMedia>
            <EmptyTitle>No products match your {searchTerm ? "search" : "filters"}</EmptyTitle>
            <EmptyDescription>
              {searchTerm
                ? `No results for "${searchTerm}". Try a different search or clear your filters.`
                : "Try adjusting or clearing your filters."}
            </EmptyDescription>
          </EmptyHeader>
          <EmptyContent>
            <Button variant="outline" size="sm" onClick={onClearFilters}>
              <XIcon data-icon="inline-start" />
              Clear filters
            </Button>
          </EmptyContent>
        </Empty>
      )
    }
    return (
      <Empty className={TABLE_SURFACE_CLASS}>
        <EmptyHeader>
          <EmptyMedia variant="icon">
            <PackageSearchIcon />
          </EmptyMedia>
          <EmptyTitle>No products yet</EmptyTitle>
          <EmptyDescription>Get started by adding your first product.</EmptyDescription>
        </EmptyHeader>
        {canManage && (
          <EmptyContent>
            <Button size="sm" onClick={onCreate}>
              <PlusIcon data-icon="inline-start" />
              Add product
            </Button>
          </EmptyContent>
        )}
      </Empty>
    )
  }

  return (
    <div className="relative" aria-busy={isFetching}>
      <div className={cn(TABLE_SURFACE_CLASS, isFetching && "opacity-60 transition-opacity duration-150")}>
        <div className="hidden md:block">
          <Table>
            <Columns showActions={showActionsColumn} />
            <TableBody>
              {products.map((product) => {
                const isInactive = product.status !== "Active"
                const optionCount = product.options.length
                const range = priceRange(product)
                return (
                  <TableRow
                    key={product.id}
                    // Clicking a row opens the product: the editor for managers, read-only details
                    // for everyone else (staff) — same row-click pattern as Orders.
                    onClick={() => {
                      if (window.getSelection()?.toString()) return
                      if (showActions) onEdit(product)
                      else onView?.(product)
                    }}
                    className="cursor-pointer transition-colors duration-150 hover:bg-accent/40"
                  >
                    <TableCell className="px-4">
                      <div className="flex items-center gap-3">
                        <ProductThumb product={product} />
                        <div className="flex min-w-0 flex-col gap-0.5">
                          <span className="flex min-w-0 items-center gap-2">
                            <span className={cn("truncate font-medium", isInactive && "text-muted-foreground")}>
                              {product.name}
                            </span>
                            {isNewProduct(product, now) && <NewBadge />}
                          </span>
                          <span className="text-xs text-muted-foreground">
                            {product.category}
                            {optionCount > 0 && ` · ${optionCount} ${optionCount === 1 ? "option" : "options"}`}
                          </span>
                        </div>
                      </div>
                    </TableCell>
                    <TableCell className="px-4">
                      <div className="tabular-nums">{range ?? "—"}</div>
                      <div className="text-xs text-muted-foreground">
                        {summarizePricing(product.pricing)}
                        {product.pricing.length > 0 &&
                          ` · ${product.pricing.length} ${product.pricing.length === 1 ? "price" : "prices"}`}
                      </div>
                    </TableCell>
                    <TableCell className="px-4">
                      <ProductStatusBadge status={product.status} />
                    </TableCell>
                    <TableCell className="px-4">
                      <ShopToggle product={product} onToggle={onToggleShop} readOnly={!showActions} />
                    </TableCell>
                    {showActions && (
                      <TableCell className="px-4" onClick={stopRowClick}>
                        <RowActions product={product} onEdit={onEdit} onDelete={onDelete} onManageImages={onManageImages} />
                      </TableCell>
                    )}
                    {imagesOnly && (
                      <TableCell className="px-4" onClick={stopRowClick}>
                        <ImagesAction product={product} onManageImages={onManageImages} />
                      </TableCell>
                    )}
                  </TableRow>
                )
              })}
            </TableBody>
          </Table>
        </div>

        <DataCardList>
          {products.map((product) => {
            const isInactive = product.status !== "Active"
            const optionCount = product.options.length
            const range = priceRange(product)
            return (
              <DataCardItem
                key={product.id}
                aria-label={product.name}
                onOpen={() => (showActions ? onEdit(product) : onView?.(product))}
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="flex min-w-0 items-center gap-3">
                    <ProductThumb product={product} />
                    <div className="flex min-w-0 flex-col gap-0.5">
                      <span className="flex min-w-0 items-center gap-2">
                        <span className={cn("font-medium", isInactive && "text-muted-foreground")}>{product.name}</span>
                        {isNewProduct(product, now) && <NewBadge />}
                      </span>
                      <span className="text-xs text-muted-foreground">
                        {product.category}
                        {optionCount > 0 && ` · ${optionCount} ${optionCount === 1 ? "option" : "options"}`}
                      </span>
                    </div>
                  </div>
                  {showActions && (
                    <div className="-mt-1 -mr-2 shrink-0" onClick={stopRowClick}>
                      <RowActions product={product} onEdit={onEdit} onDelete={onDelete} onManageImages={onManageImages} />
                    </div>
                  )}
                  {imagesOnly && (
                    <div className="-mt-1 -mr-2 shrink-0" onClick={stopRowClick}>
                      <ImagesAction product={product} onManageImages={onManageImages} />
                    </div>
                  )}
                </div>
                <div className="flex items-end justify-between gap-3">
                  <div className="min-w-0">
                    <div className="tabular-nums">{range ?? "—"}</div>
                    <div className="text-xs text-muted-foreground">
                      {summarizePricing(product.pricing)}
                      {product.pricing.length > 0 &&
                        ` · ${product.pricing.length} ${product.pricing.length === 1 ? "price" : "prices"}`}
                    </div>
                  </div>
                  <div className="flex shrink-0 flex-col items-end gap-2">
                    <ProductStatusBadge status={product.status} />
                    <ShopToggle product={product} onToggle={onToggleShop} readOnly={!showActions} />
                  </div>
                </div>
              </DataCardItem>
            )
          })}
        </DataCardList>
        {footer}
      </div>
      {isFetching && (
        <div className="absolute top-3 right-3 flex items-center gap-1.5 rounded-full bg-background/90 px-2 py-1 text-xs text-muted-foreground shadow-sm ring-1 ring-border">
          <Loader2Icon className="size-3.5 animate-spin" />
          Updating…
        </div>
      )}
    </div>
  )
}

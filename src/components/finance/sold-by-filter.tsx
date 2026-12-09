import { ChevronDownIcon, UserXIcon } from "lucide-react"

import { Button } from "@/components/ui/button"
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { cn } from "@/lib/utils"
import type { UserOption } from "@/lib/users"

function sellerName(user: UserOption): string {
  return `${user.firstName} ${user.lastName}`
}

type SoldByFilterProps = {
  /** Everyone, inactive included (so a former staff member's past sales can still be checked). */
  users: UserOption[]
  isLoading?: boolean
  value: string[]
  onChange: (ids: string[]) => void
  className?: string
}

/** Multi-select "Sold by" filter (orders.created_by) for the Finance page. Empty = everyone. */
export function SoldByFilter({ users, isLoading, value, onChange, className }: SoldByFilterProps) {
  // Active people first, former staff after them; otherwise the server's order.
  const sorted = [...users].sort(
    (a, b) => Number(a.status !== "active") - Number(b.status !== "active")
  )

  const triggerLabel =
    value.length === 0
      ? "All"
      : value.length === 1
        ? (() => {
            const user = users.find((candidate) => candidate.id === value[0])
            return user ? sellerName(user) : "1 person"
          })()
        : `${value.length} people`

  function toggle(id: string, checked: boolean) {
    onChange(checked ? [...value, id] : value.filter((existing) => existing !== id))
  }

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={isLoading}
            className={cn("max-w-64 justify-between gap-2", className)}
          />
        }
      >
        <span className="truncate">
          <span className="text-muted-foreground">Sold by:</span> {triggerLabel}
        </span>
        <ChevronDownIcon className="size-3.5 shrink-0 opacity-60" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="max-h-80 w-60">
        <DropdownMenuGroup>
          <DropdownMenuLabel>Filter by who sold it</DropdownMenuLabel>
        </DropdownMenuGroup>
        <DropdownMenuSeparator />
        <DropdownMenuCheckboxItem checked={value.length === 0} onCheckedChange={() => onChange([])}>
          All
        </DropdownMenuCheckboxItem>
        <DropdownMenuSeparator />
        {sorted.map((user) => (
          <DropdownMenuCheckboxItem
            key={user.id}
            checked={value.includes(user.id)}
            onCheckedChange={(checked) => toggle(user.id, !!checked)}
          >
            <span className="truncate">{sellerName(user)}</span>
            {user.status !== "active" ? (
              <UserXIcon className="size-3.5 shrink-0 text-muted-foreground" aria-label="Inactive user" />
            ) : null}
          </DropdownMenuCheckboxItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

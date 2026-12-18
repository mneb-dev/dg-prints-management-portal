import { Toaster as Sonner, type ToasterProps } from "sonner"

import { useTheme } from "@/lib/theme"

/** Every toast closes itself after this long, with a countdown bar (index.css → "Toasts"). */
export const TOAST_DURATION_MS = 5000

function Toaster(props: ToasterProps) {
  const { theme } = useTheme()

  return (
    <Sonner
      theme={theme}
      className="toaster group"
      duration={TOAST_DURATION_MS}
      closeButton
      {...props}
    />
  )
}

export { Toaster }

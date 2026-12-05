import { apiClient } from "@/lib/api-client"

/** Has an expense with exactly this note been logged already? Lets a re-import of the same SPX report
 * avoid adding its fees twice. Only a hint: any error counts as "no". (The list search is a substring match.) */
export async function spxFeesNoteExists(note: string): Promise<boolean> {
  try {
    const { data } = await apiClient.get<{ items: { notes: string }[] }>("/expenses", {
      params: { search: note, page: 1, pageSize: 20 },
    })
    return data.items.some((item) => item.notes.trim() === note)
  } catch {
    return false
  }
}

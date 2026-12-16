import { useEffect } from "react"

import { useAppDispatch, useAppSelector } from "@/lib/hooks"
import {
  createDailyBonusTierThunk,
  deleteDailyBonusTierThunk,
  fetchDailyBonusTiersThunk,
  updateDailyBonusTierThunk,
} from "@/lib/daily-bonus-tiers-slice"

export type { DailyBonusTier } from "@/lib/daily-bonus-tiers-slice"

/** Daily sales bonus tier list, threshold-ascending, fetched once per session — for App Settings
 * (the Incentives page gets its tiers, with today's progress, from useDailyBonusSummary). */
export function useDailyBonusTiers() {
  const items = useAppSelector((state) => state.dailyBonusTiers.items)
  const status = useAppSelector((state) => state.dailyBonusTiers.status)
  const error = useAppSelector((state) => state.dailyBonusTiers.error)
  const dispatch = useAppDispatch()

  useEffect(() => {
    if (status === "idle") dispatch(fetchDailyBonusTiersThunk())
  }, [dispatch, status])

  return {
    tiers: items,
    isLoading: status === "idle" || status === "loading",
    isError: status === "failed",
    error,
  }
}

/** Tier create/edit/delete — for the App Settings page. Admin/superadmin only server-side. */
export function useDailyBonusTierActions() {
  const dispatch = useAppDispatch()

  async function addDailyBonusTier(threshold: number, amount: number) {
    await dispatch(createDailyBonusTierThunk({ threshold, amount })).unwrap()
  }

  async function updateDailyBonusTier(id: string, input: { threshold?: number; amount?: number }) {
    await dispatch(updateDailyBonusTierThunk({ id, input })).unwrap()
  }

  async function deleteDailyBonusTier(id: string) {
    await dispatch(deleteDailyBonusTierThunk(id)).unwrap()
  }

  return { addDailyBonusTier, updateDailyBonusTier, deleteDailyBonusTier }
}

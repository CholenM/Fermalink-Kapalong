import { supabase } from "./supabase";

const PAGE_SIZE = 1000;

export async function fetchAllBatchReadings(batchId) {
  if (!batchId) return [];

  const allRows = [];
  let from = 0;

  while (true) {
    const { data, error } = await supabase
      .from("readings")
      .select("*")
      .eq("batch_id", batchId)
      .order("recorded_at", { ascending: true })
      .range(from, from + PAGE_SIZE - 1);

    if (error) throw error;
    if (!data || data.length === 0) break;

    allRows.push(...data);
    if (data.length < PAGE_SIZE) break;
    from += PAGE_SIZE;
  }

  return allRows;
}

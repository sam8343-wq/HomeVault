import { supabase } from '@/lib/supabase';

type EmbeddedName = { name: string } | { name: string }[] | null;

type InventoryRow = {
  id: string;
  name: string;
  category: EmbeddedName;
  room: EmbeddedName;
  quantity: number;
  created_at: string;
};

type InventoryCategory = {
  id: string;
  name: string;
};

export async function fetchHouseholdInventory(householdId: string) {
  try {
    const [itemResult, categoryResult] = await Promise.all([
      supabase
        .from('items')
        .select('id, name, quantity, created_at, category:categories(name), room:rooms(name)')
        .eq('household_id', householdId),
      supabase
        .from('categories')
        .select('id, name')
        .eq('household_id', householdId)
        .order('name'),
    ]);

    const error = itemResult.error?.message ?? categoryResult.error?.message ?? null;
    if (error) return { items: [] as InventoryRow[], categories: [] as InventoryCategory[], error };

    return {
      items: (itemResult.data ?? []) as unknown as InventoryRow[],
      categories: (categoryResult.data ?? []) as InventoryCategory[],
      error: null,
    };
  } catch (caught) {
    return {
      items: [] as InventoryRow[],
      categories: [] as InventoryCategory[],
      error: caught instanceof Error ? caught.message : 'Could not load inventory.',
    };
  }
}

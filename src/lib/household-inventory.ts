import { supabase } from '@/lib/supabase';
import { deleteItemAttachmentFiles, listItemAttachments } from '@/lib/item-attachments';
import { deleteItemPhoto } from '@/lib/item-photos';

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

/**
 * Permanently delete one item: its database row (attachment rows cascade via the
 * foreign key) and its stored photo and receipt files. Row-level security ensures
 * only a member of the household can delete it.
 *
 * The row is removed first; the storage files are only cleaned up afterwards, so a
 * failed delete never leaves the item gone but its files dangling. If the row is
 * deleted but a later file cleanup fails, the item is still gone and we succeed —
 * at worst a storage object is orphaned.
 */
export async function deleteItem(itemId: string, householdId: string): Promise<{ error: string | null }> {
  try {
    // Gather file paths while the rows still exist.
    const { data: itemRow, error: readError } = await supabase
      .from('items')
      .select('photo_path')
      .eq('id', itemId)
      .maybeSingle();
    if (readError) return { error: readError.message };

    let attachmentPaths: string[] = [];
    try {
      const attachments = await listItemAttachments(itemId, householdId);
      attachmentPaths = attachments.map((attachment) => attachment.storage_path);
    } catch {
      // If we can't list attachments we still delete the item; files may be orphaned.
      attachmentPaths = [];
    }

    const { error: deleteError } = await supabase
      .from('items')
      .delete()
      .eq('id', itemId)
      .eq('household_id', householdId);
    if (deleteError) return { error: deleteError.message };

    // Best-effort cleanup of storage; the item is already gone.
    const photoPath = (itemRow as { photo_path?: string | null } | null)?.photo_path;
    if (photoPath) {
      try {
        await deleteItemPhoto(photoPath);
      } catch {
        /* orphaned photo, ignore */
      }
    }
    if (attachmentPaths.length > 0) {
      try {
        await deleteItemAttachmentFiles(attachmentPaths);
      } catch {
        /* orphaned attachment files, ignore */
      }
    }

    return { error: null };
  } catch (caught) {
    return { error: caught instanceof Error ? caught.message : 'Could not delete the item.' };
  }
}

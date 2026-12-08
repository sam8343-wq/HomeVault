import { Platform } from 'react-native';
import { supabase } from '@/lib/supabase';
import { File } from 'expo-file-system';

const BUCKET = 'item-attachments';

export type ItemAttachment = {
  id: string;
  item_id: string;
  household_id: string;
  storage_path: string;
  file_name: string;
  content_type: 'application/pdf' | 'image/jpeg';
  created_at: string;
};

export type AttachmentUpload = {
  itemId: string;
  householdId: string;
  uri: string;
  fileName: string;
  contentType: ItemAttachment['content_type'];
};

export async function uploadItemAttachment({
  itemId,
  householdId,
  uri,
  fileName,
  contentType,
}: AttachmentUpload): Promise<ItemAttachment> {
  // Read the local file as bytes. On web a blob: URL reads fine via fetch, but on
  // native (Android especially) fetch(uri).arrayBuffer() yields an empty buffer and
  // uploads a 0-byte file, so read through expo-file-system instead.
  const body =
    Platform.OS === 'web'
      ? await (await fetch(uri)).arrayBuffer()
      : await new File(uri).arrayBuffer();
  const extension = contentType === 'application/pdf' ? 'pdf' : 'jpg';
  const storagePath = `${householdId}/${itemId}/${Date.now()}-${Math.random().toString(36).slice(2, 10)}.${extension}`;

  const { error: uploadError } = await supabase.storage.from(BUCKET).upload(storagePath, body, {
    contentType,
    upsert: false,
  });
  if (uploadError) throw uploadError;

  const { data, error: recordError } = await supabase
    .from('item_attachments')
    .insert({
      item_id: itemId,
      household_id: householdId,
      storage_path: storagePath,
      file_name: fileName,
      content_type: contentType,
    })
    .select('id, item_id, household_id, storage_path, file_name, content_type, created_at')
    .single();

  if (recordError) {
    await supabase.storage.from(BUCKET).remove([storagePath]);
    throw recordError;
  }

  return data as ItemAttachment;
}

export async function listItemAttachments(itemId: string, householdId: string): Promise<ItemAttachment[]> {
  const { data, error } = await supabase
    .from('item_attachments')
    .select('id, item_id, household_id, storage_path, file_name, content_type, created_at')
    .eq('item_id', itemId)
    .eq('household_id', householdId)
    .order('created_at', { ascending: false });

  if (error) throw error;
  return (data ?? []) as ItemAttachment[];
}

export async function getItemAttachmentUrl(storagePath: string): Promise<string> {
  const { data, error } = await supabase.storage.from(BUCKET).createSignedUrl(storagePath, 3600);
  if (error) throw error;
  return data.signedUrl;
}

export async function deleteItemAttachment(attachment: Pick<ItemAttachment, 'id' | 'storage_path'>): Promise<void> {
  const { error: storageError } = await supabase.storage.from(BUCKET).remove([attachment.storage_path]);
  if (storageError) throw storageError;

  const { error: recordError } = await supabase.from('item_attachments').delete().eq('id', attachment.id);
  if (recordError) throw recordError;
}

export async function deleteItemAttachmentFiles(storagePaths: string[]): Promise<void> {
  for (let offset = 0; offset < storagePaths.length; offset += 100) {
    const batch = storagePaths.slice(offset, offset + 100);
    if (batch.length === 0) continue;

    const { error } = await supabase.storage.from(BUCKET).remove(batch);
    if (error) throw error;
  }
}

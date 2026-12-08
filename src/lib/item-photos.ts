import { Platform } from 'react-native';
import { supabase } from '@/lib/supabase'; // adjust to wherever your client lives
import { File } from 'expo-file-system';

const BUCKET = 'item-photos';

export async function uploadItemPhoto(householdId: string, uri: string): Promise<string> {
  const body =
    Platform.OS === 'web'
      ? await (await fetch(uri)).arrayBuffer()
      : await new File(uri).arrayBuffer();

  const path = `${householdId}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.jpg`;

  const { error } = await supabase.storage.from(BUCKET).upload(path, body, {
    contentType: 'image/jpeg',
  });
  if (error) throw error;

  return path;
}

export async function getItemPhotoUrl(path: string, expiresInSeconds = 3600): Promise<string | null> {
  const { data, error } = await supabase.storage.from(BUCKET).createSignedUrl(path, expiresInSeconds);
  return error ? null : data.signedUrl;
}
export async function deleteItemPhoto(path: string): Promise<void> {
  await supabase.storage.from(BUCKET).remove([path]);
}
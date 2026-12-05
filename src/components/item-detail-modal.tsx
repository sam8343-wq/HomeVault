import { useEffect, useState, type ReactNode } from 'react';
import { ActivityIndicator, Image, Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';

import { getItemPhotoUrl } from '@/lib/item-photos';
import { supabase } from '@/lib/supabase';

/** What the inventory list already knows about the item. Shown instantly. */
export type ItemSummary = {
  id: string;
  name: string;
  quantity: number;
  created_at: string;
  category?: string;
  room?: string;
};

type Colors = {
  background: string;
  card: string;
  border: string;
  text: string;
  muted: string;
  accent: string;
  error: string;
};

type Props = {
  item: ItemSummary | null;
  visible: boolean;
  onClose: () => void;
  colors: Colors;
};

type ItemRow = Record<string, unknown> & { id: string; photo_path?: string | null };

export function ItemDetailModal({ item, visible, onClose, colors }: Props) {
  const itemId = item?.id;
  const [row, setRow] = useState<ItemRow | null>(null);
  const [photoUrl, setPhotoUrl] = useState<string | null>(null);
  const [photoFailed, setPhotoFailed] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Load the full item row (every column) and a fresh photo link each time the sheet opens.
  useEffect(() => {
    if (!visible || !itemId) return;
    let active = true;
    setLoading(true);
    setError(null);

    const load = async () => {
      const { data, error: fetchError } = await supabase
        .from('items')
        .select('*')
        .eq('id', itemId)
        .maybeSingle();
      if (!active) return;

      if (fetchError) {
        setError(fetchError.message);
        setLoading(false);
        return;
      }
      if (!data) {
        setError('This item no longer exists.');
        setLoading(false);
        return;
      }

      setRow(data);
      setPhotoFailed(false);
      if (data.photo_path) {
        const url = await getItemPhotoUrl(data.photo_path);
        if (!active) return;
        setPhotoUrl(url);
      } else {
        setPhotoUrl(null);
      }
      setLoading(false);
    };

    void load();
    return () => {
      active = false;
    };
  }, [visible, itemId]);

  const detail = row && row.id === itemId ? row : null;

  const rows: { label: string; value: string }[] = item
    ? [
        { label: 'Quantity', value: String(item.quantity) },
        { label: 'Category', value: item.category || 'Not set' },
        { label: 'Room', value: item.room || 'Not set' },
        { label: 'Added', value: formatDate(item.created_at) },
        ...extraRows(detail),
      ]
    : [];

  let photoContent: ReactNode;
  if (loading && !detail) {
    photoContent = <ActivityIndicator />;
  } else if (error) {
    photoContent = (
      <Text style={[styles.photoMessage, { color: colors.error }]}>Could not load details: {error}</Text>
    );
  } else if (!detail?.photo_path) {
    photoContent = (
      <Text style={[styles.photoMessage, { color: colors.muted }]}>No photo added for this item.</Text>
    );
  } else if (!photoUrl || photoFailed) {
    photoContent = (
      <Text style={[styles.photoMessage, { color: colors.muted }]}>Could not load the photo.</Text>
    );
  } else {
    photoContent = (
      <Image
        source={{ uri: photoUrl }}
        style={styles.photo}
        resizeMode="contain"
        onError={() => setPhotoFailed(true)}
        accessibilityLabel={`Photo of ${item?.name ?? 'item'}`}
      />
    );
  }

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      <SafeAreaProvider>
        <SafeAreaView style={[styles.root, { backgroundColor: colors.background }]}>
          <View style={styles.header}>
            <Text style={[styles.headerTitle, { color: colors.text }]} numberOfLines={2}>
              {item?.name ?? ''}
            </Text>
            <Pressable onPress={onClose} hitSlop={8} accessibilityRole="button" accessibilityLabel="Close">
              <Text style={[styles.close, { color: colors.accent }]}>Close</Text>
            </Pressable>
          </View>

          <ScrollView contentContainerStyle={styles.body} showsVerticalScrollIndicator={false}>
            <View style={[styles.photoBox, { backgroundColor: colors.card, borderColor: colors.border }]}>
              {photoContent}
            </View>

            <View style={[styles.list, { backgroundColor: colors.card, borderColor: colors.border }]}>
              {rows.map((entry, index) => (
                <View
                  key={`${entry.label}-${index}`}
                  style={[
                    styles.detailRow,
                    index > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
                  ]}
                >
                  <Text style={[styles.detailLabel, { color: colors.muted }]}>{entry.label}</Text>
                  <Text style={[styles.detailValue, { color: colors.text }]}>{entry.value}</Text>
                </View>
              ))}
            </View>
          </ScrollView>
        </SafeAreaView>
      </SafeAreaProvider>
    </Modal>
  );
}

function formatDate(value: string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleString(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

function humanize(key: string) {
  const text = key.replace(/_/g, ' ');
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/**
 * Any other column on the item (notes, price, updated_at, ...) shows up automatically.
 * Ids, empty values and anything that isn't plain text, a number or a yes/no are skipped.
 */
function extraRows(row: ItemRow | null): { label: string; value: string }[] {
  if (!row) return [];
  const skip = new Set(['id', 'name', 'quantity', 'created_at', 'photo_path']);

  return Object.entries(row)
    .filter(
      ([key, value]) =>
        !skip.has(key) &&
        !key.endsWith('_id') &&
        value !== null &&
        value !== '' &&
        (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean')
    )
    .map(([key, value]) => ({
      label: humanize(key),
      value:
        typeof value === 'boolean'
          ? value
            ? 'Yes'
            : 'No'
          : key.endsWith('_at') && typeof value === 'string'
            ? formatDate(value)
            : String(value),
    }));
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  headerTitle: { flex: 1, fontSize: 24, fontWeight: '700' },
  close: { fontSize: 16, fontWeight: '600' },
  body: { padding: 16, paddingTop: 4, gap: 16 },
  photoBox: {
    height: 320,
    borderWidth: 1,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  photo: { width: '100%', height: '100%' },
  photoMessage: { textAlign: 'center', fontSize: 15, padding: 16 },
  list: { borderWidth: 1, borderRadius: 12, overflow: 'hidden' },
  detailRow: { paddingHorizontal: 14, paddingVertical: 12, gap: 2 },
  detailLabel: { fontSize: 13 },
  detailValue: { fontSize: 16, fontWeight: '600' },
});

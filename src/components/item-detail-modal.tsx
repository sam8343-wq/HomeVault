import { useEffect, useState, type ReactNode } from 'react';
import { ActivityIndicator, Alert, Image, Linking, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { CameraView } from 'expo-camera';

import { deleteItem } from '@/lib/household-inventory';
import {
  getItemAttachmentUrl,
  listItemAttachments,
  uploadItemAttachment,
  type ItemAttachment,
} from '@/lib/item-attachments';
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
  /** Called after the item has been permanently deleted, so the list can refresh. */
  onDeleted?: (itemId: string) => void;
};

type ItemRow = Record<string, unknown> & {
  id: string;
  household_id: string;
  photo_path?: string | null;
};

export function ItemDetailModal({ item, visible, onClose, colors, onDeleted }: Props) {
  const itemId = item?.id;
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [row, setRow] = useState<ItemRow | null>(null);
  const [photoUrl, setPhotoUrl] = useState<string | null>(null);
  const [photoFailed, setPhotoFailed] = useState(false);
  const [loadError, setLoadError] = useState<{ itemId: string; message: string } | null>(null);
  const [attachmentsVersion, setAttachmentsVersion] = useState(0);
  const [attachmentState, setAttachmentState] = useState<{
    key: string;
    attachments: ItemAttachment[];
    error: string | null;
  } | null>(null);
  const [attachmentBusy, setAttachmentBusy] = useState(false);
  const [attachmentMessage, setAttachmentMessage] = useState<{
    kind: 'error' | 'success' | 'info';
    text: string;
  } | null>(null);

  // Load the full item row (every column) and a fresh photo link each time the sheet opens.
  useEffect(() => {
    if (!visible || !itemId) return;
    let active = true;

    const load = async () => {
      const { data, error: fetchError } = await supabase
        .from('items')
        .select('*')
        .eq('id', itemId)
        .maybeSingle();
      if (!active) return;

      if (fetchError) {
        setLoadError({ itemId, message: fetchError.message });
        return;
      }
      if (!data) {
        setLoadError({ itemId, message: 'This item no longer exists.' });
        return;
      }

      setLoadError(null);
      setDeleteError(null);
      setRow(data);
      setPhotoFailed(false);
      if (data.photo_path) {
        const url = await getItemPhotoUrl(data.photo_path);
        if (!active) return;
        setPhotoUrl(url);
      } else {
        setPhotoUrl(null);
      }
    };

    void load();
    return () => {
      active = false;
    };
  }, [visible, itemId]);

  const detail = row && row.id === itemId ? row : null;
  const householdId = detail?.household_id;
  const error = loadError && loadError.itemId === itemId ? loadError.message : null;
  const detailsLoading = Boolean(visible && itemId && !detail && !error);
  const attachmentLoadKey = `${itemId ?? ''}:${attachmentsVersion}`;

  useEffect(() => {
    if (!visible || !itemId || !householdId) return;
    let active = true;

    void listItemAttachments(itemId, householdId)
      .then((attachments) => {
        if (active) setAttachmentState({ key: attachmentLoadKey, attachments, error: null });
      })
      .catch((loadError: unknown) => {
        if (active) {
          setAttachmentState({
            key: attachmentLoadKey,
            attachments: [],
            error: loadError instanceof Error ? loadError.message : 'Could not load attachments.',
          });
        }
      });

    return () => {
      active = false;
    };
  }, [visible, itemId, householdId, attachmentLoadKey]);

  const attachments = attachmentState?.key === attachmentLoadKey ? attachmentState.attachments : [];
  const attachmentError = attachmentState?.key === attachmentLoadKey ? attachmentState.error : null;
  const attachmentsLoading = Boolean(visible && itemId && attachmentState?.key !== attachmentLoadKey);

  const scanReceipt = async () => {
    if (Platform.OS === 'web') {
      setAttachmentMessage({ kind: 'info', text: 'Receipt scanning is available in the Android and iOS app.' });
      return;
    }
    if (!itemId || !householdId || attachmentBusy) return;

    setAttachmentBusy(true);
    setAttachmentMessage(null);
    try {
      const result = await CameraView.scanDocumentAsync({ requestPdf: true });
      if (!result) {
        setAttachmentMessage({ kind: 'info', text: 'No scan was returned. It may have been cancelled or is unavailable on this device.' });
        return;
      }

      const timestamp = new Date().toISOString().slice(0, 10);
      const files = result.pdfUri
        ? [{ uri: result.pdfUri, fileName: `receipt-${timestamp}.pdf`, contentType: 'application/pdf' as const }]
        : result.pages.map((uri, index) => ({
            uri,
            fileName: `receipt-${timestamp}-page-${index + 1}.jpg`,
            contentType: 'image/jpeg' as const,
          }));

      if (files.length === 0) {
        setAttachmentMessage({ kind: 'info', text: 'The scanner did not return a page. Try scanning again.' });
        return;
      }

      for (const file of files) {
        await uploadItemAttachment({
          itemId,
          householdId,
          uri: file.uri,
          fileName: file.fileName,
          contentType: file.contentType,
        });
      }

      setAttachmentsVersion((version) => version + 1);
      setAttachmentMessage({
        kind: 'success',
        text: files.length === 1 ? 'Receipt attached.' : `Attached ${files.length} receipt pages.`,
      });
    } catch (scanError) {
      setAttachmentsVersion((version) => version + 1);
      setAttachmentMessage({
        kind: 'error',
        text: scanError instanceof Error ? `Could not attach the receipt: ${scanError.message}` : 'Could not attach the receipt.',
      });
    } finally {
      setAttachmentBusy(false);
    }
  };

  const openAttachment = async (attachment: ItemAttachment) => {
    setAttachmentMessage(null);
    try {
      const url = await getItemAttachmentUrl(attachment.storage_path);
      await Linking.openURL(url);
    } catch (openError) {
      setAttachmentMessage({
        kind: 'error',
        text: openError instanceof Error ? `Could not open the attachment: ${openError.message}` : 'Could not open the attachment.',
      });
    }
  };

  const performDelete = async () => {
    if (!itemId || !householdId || deleteBusy) return;
    setDeleteBusy(true);
    setDeleteError(null);
    const { error: delError } = await deleteItem(itemId, householdId);
    setDeleteBusy(false);
    if (delError) {
      setDeleteError(delError);
      return;
    }
    onDeleted?.(itemId);
    onClose();
  };

  const confirmDelete = () => {
    if (!itemId || !householdId || deleteBusy) return;
    const name = item?.name ?? 'this item';
    const message = `Delete "${name}"? This also removes its photo and receipts and cannot be undone.`;
    if (Platform.OS === 'web') {
      if (typeof window !== 'undefined' && window.confirm(message)) void performDelete();
      return;
    }
    Alert.alert('Delete item', message, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Delete', style: 'destructive', onPress: () => void performDelete() },
    ]);
  };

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
  if (detailsLoading) {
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

            <View style={[styles.attachmentSection, { backgroundColor: colors.card, borderColor: colors.border }]}>
              <View style={styles.attachmentHeader}>
                <Text style={[styles.sectionTitle, { color: colors.text }]}>Receipts & attachments</Text>
                {Platform.OS === 'web' ? null : (
                  <Pressable
                    onPress={() => void scanReceipt()}
                    disabled={attachmentBusy || !detail}
                    accessibilityRole="button"
                    style={[styles.actionButton, { backgroundColor: colors.accent, opacity: attachmentBusy || !detail ? 0.55 : 1 }]}
                  >
                    <Text style={styles.actionButtonText}>{attachmentBusy ? 'Scanning…' : 'Scan receipt'}</Text>
                  </Pressable>
                )}
              </View>

              {Platform.OS === 'web' ? (
                <Text style={[styles.attachmentMessage, { color: colors.muted }]}>Receipt scanning is available in the Android and iOS app.</Text>
              ) : null}
              {attachmentsLoading ? (
                <ActivityIndicator color={colors.accent} />
              ) : attachmentError ? (
                <Text style={[styles.attachmentMessage, { color: colors.error }]}>Could not load attachments: {attachmentError}</Text>
              ) : attachments.length === 0 ? (
                <Text style={[styles.attachmentMessage, { color: colors.muted }]}>No receipts or attachments yet.</Text>
              ) : (
                attachments.map((attachment) => (
                  <View key={attachment.id} style={[styles.attachmentRow, { borderColor: colors.border }]}>
                    <View style={styles.attachmentInfo}>
                      <Text style={[styles.attachmentName, { color: colors.text }]} numberOfLines={2}>{attachment.file_name}</Text>
                      <Text style={[styles.attachmentMessage, { color: colors.muted }]}>
                        {attachment.content_type === 'application/pdf' ? 'PDF' : 'Image'} · {formatDate(attachment.created_at)}
                      </Text>
                    </View>
                    <Pressable
                      onPress={() => void openAttachment(attachment)}
                      accessibilityRole="button"
                      style={[styles.actionButton, { backgroundColor: colors.accent }]}
                    >
                      <Text style={styles.actionButtonText}>Open</Text>
                    </Pressable>
                  </View>
                ))
              )}
              {attachmentMessage ? (
                <Text style={[styles.attachmentMessage, { color: attachmentMessage.kind === 'error' ? colors.error : attachmentMessage.kind === 'success' ? colors.accent : colors.muted }]}>
                  {attachmentMessage.text}
                </Text>
              ) : null}
            </View>

            <Pressable
              onPress={confirmDelete}
              disabled={deleteBusy || !detail}
              accessibilityRole="button"
              accessibilityLabel="Delete item"
              style={[styles.deleteButton, { borderColor: colors.error, opacity: deleteBusy || !detail ? 0.5 : 1 }]}
            >
              {deleteBusy ? (
                <ActivityIndicator color={colors.error} />
              ) : (
                <Text style={[styles.deleteButtonText, { color: colors.error }]}>Delete item</Text>
              )}
            </Pressable>
            {deleteError ? (
              <Text style={[styles.deleteErrorText, { color: colors.error }]}>Could not delete: {deleteError}</Text>
            ) : null}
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
  attachmentSection: { borderWidth: 1, borderRadius: 12, padding: 14, gap: 12 },
  attachmentHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 12 },
  sectionTitle: { fontSize: 18, fontWeight: '700', flex: 1 },
  attachmentRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12, borderTopWidth: StyleSheet.hairlineWidth, paddingTop: 10 },
  attachmentInfo: { flex: 1, gap: 3 },
  attachmentName: { fontSize: 15, fontWeight: '600' },
  attachmentMessage: { fontSize: 13 },
  actionButton: { borderRadius: 999, paddingHorizontal: 14, paddingVertical: 9, alignItems: 'center' },
  actionButtonText: { color: '#ffffff', fontWeight: '600' },
  deleteButton: {
    borderWidth: 1,
    borderRadius: 12,
    paddingVertical: 13,
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 48,
  },
  deleteButtonText: { fontSize: 16, fontWeight: '700' },
  deleteErrorText: { fontSize: 13, textAlign: 'center' },
});

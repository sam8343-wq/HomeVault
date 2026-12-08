import { useFocusEffect } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import {
  KeyboardAvoidingView,
  Linking,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  useColorScheme,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { BarcodeScannerModal } from '@/components/barcode-scanner-modal';
import { HouseholdSwitcher } from '@/components/household-switcher';
import { ItemPhotoField } from '@/components/item-photo-field';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { BottomTabInset, MaxContentWidth, Spacing } from '@/constants/theme';
import { deleteItemPhoto, uploadItemPhoto } from '@/lib/item-photos';
import { findMatchingHouseholdCategory, lookupProductByBarcode } from '@/lib/product-catalog';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/providers/auth-provider';

type Room = {
  id: string;
  name: string;
  items: { count: number }[] | null;
};

type Category = {
  id: string;
  name: string;
};

type CatalogLookupStatus = 'idle' | 'loading' | 'found' | 'notFound' | 'unavailable' | 'unsupported';

export default function HomeScreen() {
  const dark = useColorScheme() === 'dark';
  const c = dark ? darkColors : lightColors;
  const { currentHousehold } = useAuth();
  const householdId = currentHousehold?.id;

  const [rooms, setRooms] = useState<Room[]>([]);
  const [roomsHouseholdId, setRoomsHouseholdId] = useState<string | null>(null);
  const displayedRooms = roomsHouseholdId === householdId ? rooms : [];
  const [categories, setCategories] = useState<Category[]>([]);
  const displayedCategories = roomsHouseholdId === householdId ? categories : [];
  const [error, setError] = useState<string | null>(null);
  const [mode, setMode] = useState<'rooms' | 'addItem'>('rooms');
  const [activeRoomId, setActiveRoomId] = useState<string | null>(null);
  const [activeRoomHouseholdId, setActiveRoomHouseholdId] = useState<string | null>(null);
  const activeRoom = displayedRooms.find((room) => room.id === activeRoomId) ?? null;

  const [newRoom, setNewRoom] = useState('');
  const [savingRoom, setSavingRoom] = useState(false);
  const [itemName, setItemName] = useState('');
  const [itemCategoryId, setItemCategoryId] = useState('');
  const [itemQty, setItemQty] = useState('1');
  const [itemBarcode, setItemBarcode] = useState('');
  const [itemBarcodeFormat, setItemBarcodeFormat] = useState('');
  const [barcodeScanVisible, setBarcodeScanVisible] = useState(false);
  const [catalogLookupStatus, setCatalogLookupStatus] = useState<CatalogLookupStatus>('idle');
  const catalogLookupRequestId = useRef(0);
  const itemNameEditCount = useRef(0);
  const itemCategoryEditCount = useRef(0);
  const [itemPhotoUri, setItemPhotoUri] = useState<string | null>(null);
  const [savingItem, setSavingItem] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  const loadHouseholdData = useCallback(async () => {
    if (!householdId) {
      setRooms([]);
      setRoomsHouseholdId(null);
      setCategories([]);
      return;
    }

    const [roomResult, categoryResult] = await Promise.all([
      supabase
        .from('rooms')
        .select('id, name, items(count)')
        .eq('household_id', householdId)
        .order('name'),
      supabase
        .from('categories')
        .select('id, name')
        .eq('household_id', householdId)
        .order('name'),
    ]);

    if (roomResult.error || categoryResult.error) {
      setError(roomResult.error?.message ?? categoryResult.error?.message ?? 'Could not load household data.');
      return;
    }

    setRooms((roomResult.data ?? []) as Room[]);
    setCategories((categoryResult.data ?? []) as Category[]);
    setRoomsHouseholdId(householdId);
    setError(null);
  }, [householdId]);

  useFocusEffect(
    useCallback(() => {
      void loadHouseholdData();
    }, [loadHouseholdData])
  );

  const addRoom = async () => {
    const name = newRoom.trim();
    if (!name || !householdId) return;
    if (displayedRooms.some((room) => room.name.toLowerCase() === name.toLowerCase())) {
      setError(`You already have a room called "${name}".`);
      return;
    }

    setSavingRoom(true);
    setError(null);
    const { error: insertError } = await supabase
      .from('rooms')
      .insert({ name, household_id: householdId });
    setSavingRoom(false);
    if (insertError) {
      setError(insertError.message);
      return;
    }
    setNewRoom('');
    await loadHouseholdData();
  };

  const openRoom = (room: Room) => {
    catalogLookupRequestId.current += 1;
    itemNameEditCount.current = 0;
    itemCategoryEditCount.current = 0;
    setActiveRoomId(room.id);
    setActiveRoomHouseholdId(householdId ?? null);
    setItemName('');
    setItemCategoryId(displayedCategories[0]?.id ?? '');
    setItemQty('1');
    setItemBarcode('');
    setItemBarcodeFormat('');
    setCatalogLookupStatus('idle');
    setNotice(null);
    setError(null);
    setItemBarcode('');
    setItemBarcodeFormat('');
    setItemPhotoUri(null);
    setMode('addItem');
  };

  const closeRoom = () => {
    catalogLookupRequestId.current += 1;
    setMode('rooms');
    setActiveRoomId(null);
    setActiveRoomHouseholdId(null);
    setNotice(null);
    setError(null);
    setItemPhotoUri(null);
    setCatalogLookupStatus('idle');
    void loadHouseholdData();
  };

  const handleBarcodeScanned = async (value: string, format: string) => {
    const requestId = catalogLookupRequestId.current + 1;
    catalogLookupRequestId.current = requestId;
    const nameEditCountAtStart = itemNameEditCount.current;
    const categoryEditCountAtStart = itemCategoryEditCount.current;
    const canAutoSelectCategory = categoryEditCountAtStart === 0;
    const fallbackCategoryId =
      displayedCategories.find((category) => category.name.trim().toLowerCase() === 'other')?.id ?? '';
    const canPrefillName = nameEditCountAtStart === 0 && !itemName.trim();

    setItemBarcode(value);
    setItemBarcodeFormat(format);
    setBarcodeScanVisible(false);
    setCatalogLookupStatus('loading');
    if (canAutoSelectCategory) setItemCategoryId('');

    const result = await lookupProductByBarcode(value, format);
    if (catalogLookupRequestId.current !== requestId) return;

    if (result.kind !== 'found') {
      if (canAutoSelectCategory && itemCategoryEditCount.current === categoryEditCountAtStart) {
        setItemCategoryId(fallbackCategoryId);
      }
      setCatalogLookupStatus(result.kind === 'notFound' ? 'notFound' : result.kind);
      return;
    }

    if (canPrefillName && itemNameEditCount.current === nameEditCountAtStart && result.name) {
      setItemName(result.name);
    }

    if (canAutoSelectCategory && itemCategoryEditCount.current === categoryEditCountAtStart) {
      const matchingCategory = findMatchingHouseholdCategory(result.categories, displayedCategories);
      setItemCategoryId(matchingCategory?.id ?? fallbackCategoryId);
    }

    setCatalogLookupStatus('found');
  };

  const addItem = async () => {
    const name = itemName.trim();
    if (!name || !activeRoom || !householdId) return;
    if (!itemCategoryId) {
      setError('Choose a category for this item.');
      return;
    }
    const quantity = Number(itemQty);
    if (!Number.isInteger(quantity) || quantity < 0) {
      setError('Quantity must be a whole number of zero or more.');
      return;
    }
    catalogLookupRequestId.current += 1;
    setCatalogLookupStatus('idle');
    setSavingItem(true);
    setError(null);
     let photoPath: string | null = null;
    if (itemPhotoUri) {
      try {
        photoPath = await uploadItemPhoto(householdId, itemPhotoUri);
      } catch (uploadError) {
        setSavingItem(false);
        setNotice(null);
        setError(
          uploadError instanceof Error
            ? `Could not upload the photo: ${uploadError.message}`
            : 'Could not upload the photo.'
        );
        return;
      }
    }
    const { error: insertError } = await supabase.from('items').insert({
      name,
      category_id: itemCategoryId,
      quantity,
      room_id: activeRoom.id,
      household_id: householdId,
      photo_path: photoPath,
      barcode_value: itemBarcode.trim() || null,
      barcode_format: itemBarcode.trim() ? itemBarcodeFormat || null : null,
    });
    setSavingItem(false);

  if (insertError) {
    if (photoPath) void deleteItemPhoto(photoPath);
    setError(insertError.message);
    setNotice(null);
    return;
  }
    setNotice(`Added ${name} (qty ${quantity}) to ${activeRoom.name}.`);
    setItemName('');
    setItemCategoryId(displayedCategories[0]?.id ?? '');
    setItemQty('1');
    setItemBarcode('');
    setItemBarcodeFormat('');
    itemNameEditCount.current = 0;
    itemCategoryEditCount.current = 0;
    setCatalogLookupStatus('idle');
    await loadHouseholdData();
  };

  const inputStyle = [
    styles.input,
    { color: c.text, borderColor: c.border, backgroundColor: c.field },
  ];

  return (
    <ThemedView style={styles.container}>
      <SafeAreaView style={styles.safeArea}>
        <KeyboardAvoidingView
          style={styles.flex}
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        >
          <ScrollView
            contentContainerStyle={styles.scroll}
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
          >
            <ThemedText type="title" style={styles.title}>
              HomeVault
            </ThemedText>
            <ThemedText type="small" style={styles.subtitle}>
              Add rooms, then record categorized items in them.
            </ThemedText>
            <HouseholdSwitcher colors={c} />

            <ThemedView type="backgroundElement" style={styles.panel}>
              {mode === 'rooms' || !activeRoom || activeRoomHouseholdId !== householdId ? (
                <>
                  <ThemedText style={styles.panelTitle}>Rooms</ThemedText>

                  <View style={styles.inputRow}>
                    <TextInput
                      value={newRoom}
                      onChangeText={setNewRoom}
                      placeholder="New room, e.g. Kitchen"
                      placeholderTextColor={c.muted}
                      onSubmitEditing={addRoom}
                      returnKeyType="done"
                      maxLength={100}
                      style={[inputStyle, styles.flex]}
                    />
                    <Pressable
                      onPress={addRoom}
                      disabled={savingRoom || !newRoom.trim() || !householdId}
                      style={[
                        styles.button,
                        {
                          backgroundColor: c.accent,
                          opacity: savingRoom || !newRoom.trim() || !householdId ? 0.5 : 1,
                        },
                      ]}
                    >
                      <Text style={[styles.buttonText, { color: c.onAccent }]}>Add room</Text>
                    </Pressable>
                  </View>

                  {error && <Text style={[styles.error, { color: c.error }]}>{error}</Text>}

                  {displayedRooms.length === 0 ? (
                    <ThemedText type="small" style={styles.empty}>
                      No rooms yet. Add the first room for this household.
                    </ThemedText>
                  ) : (
                    displayedRooms.map((room) => {
                      const count = room.items?.[0]?.count ?? 0;
                      return (
                        <Pressable
                          key={room.id}
                          onPress={() => openRoom(room)}
                          accessibilityRole="button"
                          style={({ pressed }) => [
                            styles.roomRow,
                            {
                              backgroundColor: c.field,
                              borderColor: c.border,
                              opacity: pressed ? 0.7 : 1,
                            },
                          ]}
                        >
                          <View style={styles.flex}>
                            <Text style={[styles.roomName, { color: c.text }]}>{room.name}</Text>
                            <Text style={[styles.roomMeta, { color: c.muted }]}>
                              {count} {count === 1 ? 'item' : 'items'}
                            </Text>
                          </View>
                          <Text style={[styles.chevron, { color: c.muted }]}>›</Text>
                        </Pressable>
                      );
                    })
                  )}
                </>
              ) : (
                <>
                  <Pressable onPress={closeRoom} hitSlop={8}>
                    <Text style={[styles.back, { color: c.accent }]}>‹ Back to rooms</Text>
                  </Pressable>

                  <ThemedText style={styles.panelTitle}>Add item to {activeRoom?.name}</ThemedText>

                  <TextInput
                    value={itemName}
                    onChangeText={(value) => {
                      itemNameEditCount.current += 1;
                      setItemName(value);
                    }}
                    placeholder="Item name"
                    placeholderTextColor={c.muted}
                    maxLength={200}
                    style={inputStyle}
                  />

                  <Text style={[styles.fieldLabel, { color: c.text }]}>Barcode (optional)</Text>
                  <View style={styles.inputRow}>
                    <TextInput
                      value={itemBarcode}
                      onChangeText={(value) => {
                        catalogLookupRequestId.current += 1;
                        setCatalogLookupStatus('idle');
                        setItemBarcode(value);
                        setItemBarcodeFormat('');
                      }}
                      placeholder="UPC or EAN"
                      placeholderTextColor={c.muted}
                      autoCapitalize="characters"
                      maxLength={100}
                      style={[inputStyle, styles.flex]}
                    />
                    <Pressable
                      onPress={() => setBarcodeScanVisible(true)}
                      accessibilityRole="button"
                      style={[styles.button, styles.scanButton, { backgroundColor: c.field, borderColor: c.border }]}
                    >
                      <Text style={{ color: c.text, fontWeight: '600' }}>Scan</Text>
                    </Pressable>
                  </View>
                  {itemBarcodeFormat ? (
                    <Text style={[styles.roomMeta, { color: c.muted }]}>Detected format: {itemBarcodeFormat}</Text>
                  ) : null}
                  {catalogLookupStatus !== 'idle' ? (
                    <View>
                      <Text style={[styles.roomMeta, { color: c.muted }]}>
                        {catalogLookupStatus === 'loading'
                          ? 'Looking up product details…'
                          : catalogLookupStatus === 'found'
                            ? 'Product found. Review and edit the suggested details.'
                            : catalogLookupStatus === 'notFound'
                              ? 'No catalog match. Enter the item details manually.'
                              : catalogLookupStatus === 'unsupported'
                                ? 'This barcode format is not supported for lookup. Enter the item details manually.'
                                : 'Catalog lookup is unavailable. Your barcode is saved; enter the item details manually.'}
                      </Text>
                      {catalogLookupStatus === 'found' ? (
                        <Pressable
                          onPress={() => void Linking.openURL('https://world.openfoodfacts.org').catch(() => {})}
                          accessibilityRole="link"
                        >
                          <Text style={[styles.roomMeta, { color: c.accent }]}>Product data from Open Food Facts</Text>
                        </Pressable>
                      ) : null}
                    </View>
                  ) : null}

                  <Text style={[styles.fieldLabel, { color: c.text }]}>Category</Text>
                  {displayedCategories.length === 0 ? (
                    <Text style={[styles.roomMeta, { color: c.muted }]}>No categories are available.</Text>
                  ) : (
                    <View style={styles.categoryRow}>
                      {displayedCategories.map((category) => {
                        const selected = itemCategoryId === category.id;
                        return (
                          <Pressable
                            key={category.id}
                            onPress={() => {
                              itemCategoryEditCount.current += 1;
                              setItemCategoryId(category.id);
                            }}
                            accessibilityRole="button"
                            accessibilityState={{ selected }}
                            style={[
                              styles.categoryChip,
                              {
                                backgroundColor: selected ? c.accent : c.field,
                                borderColor: selected ? c.accent : c.border,
                              },
                            ]}
                          >
                            <Text style={{ color: selected ? c.onAccent : c.text }}>{category.name}</Text>
                          </Pressable>
                        );
                      })}
                    </View>
                  )}

                  <TextInput
                    value={itemQty}
                    onChangeText={setItemQty}
                    placeholder="Quantity"
                    placeholderTextColor={c.muted}
                    keyboardType="number-pad"
                    style={inputStyle}
                  />
                  <Text style={[styles.fieldLabel, { color: c.text }]}>Photo (optional)</Text>
                  <ItemPhotoField uri={itemPhotoUri} onChange={setItemPhotoUri} colors={c} />
                  <Pressable
                    onPress={addItem}
                    disabled={savingItem || !itemName.trim() || !itemCategoryId}
                    style={[
                      styles.button,
                      styles.fullButton,
                      {
                        backgroundColor: c.accent,
                        opacity: savingItem || !itemName.trim() || !itemCategoryId ? 0.5 : 1,
                      },
                    ]}
                  >
                    <Text style={[styles.buttonText, { color: c.onAccent }]}>
                      {savingItem ? 'Saving…' : 'Add item'}
                    </Text>
                  </Pressable>

                  {notice && <Text style={[styles.notice, { color: c.success }]}>{notice}</Text>}
                  {error && <Text style={[styles.error, { color: c.error }]}>{error}</Text>}
                </>
              )}
            </ThemedView>
          </ScrollView>
        </KeyboardAvoidingView>
      </SafeAreaView>
      <BarcodeScannerModal
        visible={barcodeScanVisible}
        colors={{ ...c, background: c.field }}
        onClose={() => setBarcodeScanVisible(false)}
        onScanned={handleBarcodeScanned}
      />
    </ThemedView>
  );
}

const lightColors = {
  field: '#ffffff',
  border: '#d9dce1',
  text: '#15181d',
  muted: '#6b7280',
  accent: '#1f4fd8',
  onAccent: '#ffffff',
  error: '#b42318',
  success: '#127a3f',
};

const darkColors = {
  field: '#101216',
  border: '#2c3038',
  text: '#f2f3f5',
  muted: '#9aa1ad',
  accent: '#6d93ff',
  onAccent: '#0b1020',
  error: '#ff8a80',
  success: '#6ee7a0',
};

const styles = StyleSheet.create({
  flex: { flex: 1 },
  container: { flex: 1, justifyContent: 'center', flexDirection: 'row' },
  safeArea: {
    flex: 1,
    paddingHorizontal: Spacing.four,
    paddingBottom: BottomTabInset + Spacing.three,
    maxWidth: MaxContentWidth,
  },
  scroll: {
    flexGrow: 1,
    justifyContent: 'center',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 16,
  },
  title: { textAlign: 'center' },
  subtitle: { textAlign: 'center', marginBottom: 4 },
  panel: { alignSelf: 'stretch', borderRadius: Spacing.four, padding: Spacing.three, gap: 12 },
  panelTitle: { fontSize: 20, fontWeight: '700' },
  inputRow: { flexDirection: 'row', gap: 8, alignItems: 'center' },
  input: { borderWidth: 1, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 10, fontSize: 16 },
  button: { borderRadius: 10, paddingHorizontal: 16, paddingVertical: 11, alignItems: 'center' },
  scanButton: { borderWidth: 1 },
  fullButton: { alignSelf: 'stretch' },
  buttonText: { fontSize: 16, fontWeight: '600' },
  roomRow: { flexDirection: 'row', alignItems: 'center', borderWidth: 1, borderRadius: 12, paddingHorizontal: 14, paddingVertical: 12 },
  roomName: { fontSize: 16, fontWeight: '600' },
  roomMeta: { fontSize: 13, marginTop: 2 },
  chevron: { fontSize: 26, marginLeft: 8 },
  back: { fontSize: 16, fontWeight: '600' },
  empty: { textAlign: 'center', paddingVertical: 12 },
  error: { fontSize: 14 },
  notice: { fontSize: 14, fontWeight: '600' },
  fieldLabel: { fontSize: 14, fontWeight: '600' },
  categoryRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  categoryChip: { paddingHorizontal: 12, paddingVertical: 8, borderWidth: 1, borderRadius: 999 },
});


import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import {
  KeyboardAvoidingView,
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

import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { BottomTabInset, MaxContentWidth, Spacing } from '@/constants/theme';

// If your export in src/lib/supabase.ts is a default export, use:
//   import supabase from '../lib/supabase';
import { supabase } from '../lib/supabase';

type Room = {
  id: number;
  name: string;
  // Supabase returns an embedded count as [{ count: n }]
  items: { count: number }[] | null;
};

export default function HomeScreen() {
  const dark = useColorScheme() === 'dark';
  const c = dark ? darkColors : lightColors;

  const [rooms, setRooms] = useState<Room[]>([]);
  const [error, setError] = useState<string | null>(null);

  // The panel shows either the room list or the add-item form for one room.
  const [mode, setMode] = useState<'rooms' | 'addItem'>('rooms');
  const [activeRoom, setActiveRoom] = useState<Room | null>(null);

  const [newRoom, setNewRoom] = useState('');
  const [savingRoom, setSavingRoom] = useState(false);

  const [itemName, setItemName] = useState('');
  const [itemCategory, setItemCategory] = useState('');
  const [itemQty, setItemQty] = useState('1');
  const [savingItem, setSavingItem] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  const loadRooms = useCallback(async () => {
    const { data, error } = await supabase
      .from('rooms')
      .select('id, name, items(count)')
      .order('name');
    if (error) {
      setError(error.message);
    } else {
      setRooms((data ?? []) as Room[]);
      setError(null);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      loadRooms();
    }, [loadRooms])
  );

  const addRoom = async () => {
    const name = newRoom.trim();
    if (!name) return;
    if (rooms.some((r) => r.name.toLowerCase() === name.toLowerCase())) {
      setError(`You already have a room called "${name}".`);
      return;
    }
    setSavingRoom(true);
    const { error } = await supabase.from('rooms').insert({ name });
    setSavingRoom(false);
    if (error) {
      setError(error.message);
      return;
    }
    setNewRoom('');
    await loadRooms();
  };

  const openRoom = (room: Room) => {
    setActiveRoom(room);
    setItemName('');
    setItemCategory('');
    setItemQty('1');
    setNotice(null);
    setError(null);
    setMode('addItem');
  };

  const closeRoom = () => {
    setMode('rooms');
    setActiveRoom(null);
    setNotice(null);
    setError(null);
    loadRooms();
  };

  const addItem = async () => {
    const name = itemName.trim();
    if (!name || !activeRoom) return;
    const quantity = Math.max(1, parseInt(itemQty, 10) || 1);

    setSavingItem(true);
    const { error } = await supabase.from('items').insert({
      name,
      category: itemCategory.trim() || null,
      quantity,
      room_id: activeRoom.id,
    });
    setSavingItem(false);

    if (error) {
      setError(error.message);
      setNotice(null);
      return;
    }
    setError(null);
    setNotice(`Added ${name} (qty ${quantity}) to ${activeRoom.name}.`);
    setItemName('');
    setItemCategory('');
    setItemQty('1');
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
              Create a room, then tap it to add items.
            </ThemedText>

            <ThemedView type="backgroundElement" style={styles.panel}>
              {mode === 'rooms' ? (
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
                      style={[inputStyle, styles.flex]}
                    />
                    <Pressable
                      onPress={addRoom}
                      disabled={savingRoom || !newRoom.trim()}
                      style={[
                        styles.button,
                        {
                          backgroundColor: c.accent,
                          opacity: savingRoom || !newRoom.trim() ? 0.5 : 1,
                        },
                      ]}
                    >
                      <Text style={[styles.buttonText, { color: c.onAccent }]}>
                        Add room
                      </Text>
                    </Pressable>
                  </View>

                  {error && (
                    <Text style={[styles.error, { color: c.error }]}>
                      {error}
                    </Text>
                  )}

                  {rooms.length === 0 ? (
                    <ThemedText type="small" style={styles.empty}>
                      No rooms yet. Add your first one above.
                    </ThemedText>
                  ) : (
                    rooms.map((room) => {
                      const count = room.items?.[0]?.count ?? 0;
                      return (
                        <Pressable
                          key={room.id}
                          onPress={() => openRoom(room)}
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
                            <Text style={[styles.roomName, { color: c.text }]}>
                              {room.name}
                            </Text>
                            <Text style={[styles.roomMeta, { color: c.muted }]}>
                              {count} {count === 1 ? 'item' : 'items'}
                            </Text>
                          </View>
                          <Text style={[styles.chevron, { color: c.muted }]}>
                            ›
                          </Text>
                        </Pressable>
                      );
                    })
                  )}
                </>
              ) : (
                <>
                  <Pressable onPress={closeRoom} hitSlop={8}>
                    <Text style={[styles.back, { color: c.accent }]}>
                      ‹ Back to rooms
                    </Text>
                  </Pressable>

                  <ThemedText style={styles.panelTitle}>
                    Add item to {activeRoom?.name}
                  </ThemedText>

                  <TextInput
                    value={itemName}
                    onChangeText={setItemName}
                    placeholder="Item name"
                    placeholderTextColor={c.muted}
                    style={inputStyle}
                  />
                  <TextInput
                    value={itemCategory}
                    onChangeText={setItemCategory}
                    placeholder="Category (optional)"
                    placeholderTextColor={c.muted}
                    style={inputStyle}
                  />
                  <TextInput
                    value={itemQty}
                    onChangeText={setItemQty}
                    placeholder="Quantity"
                    placeholderTextColor={c.muted}
                    keyboardType="number-pad"
                    style={inputStyle}
                  />

                  <Pressable
                    onPress={addItem}
                    disabled={savingItem || !itemName.trim()}
                    style={[
                      styles.button,
                      styles.fullButton,
                      {
                        backgroundColor: c.accent,
                        opacity: savingItem || !itemName.trim() ? 0.5 : 1,
                      },
                    ]}
                  >
                    <Text style={[styles.buttonText, { color: c.onAccent }]}>
                      {savingItem ? 'Saving…' : 'Add item'}
                    </Text>
                  </Pressable>

                  {notice && (
                    <Text style={[styles.notice, { color: c.success }]}>
                      {notice}
                    </Text>
                  )}
                  {error && (
                    <Text style={[styles.error, { color: c.error }]}>
                      {error}
                    </Text>
                  )}
                </>
              )}
            </ThemedView>
          </ScrollView>
        </KeyboardAvoidingView>
      </SafeAreaView>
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
  container: {
    flex: 1,
    justifyContent: 'center',
    flexDirection: 'row',
  },
  safeArea: {
    flex: 1,
    paddingHorizontal: Spacing.four,
    paddingBottom: BottomTabInset + Spacing.three,
    maxWidth: MaxContentWidth,
  },
  // flexGrow + justifyContent centers the panel vertically when it is short,
  // and lets the page scroll when the keyboard or a long room list needs space.
  scroll: {
    flexGrow: 1,
    justifyContent: 'center',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 16,
  },
  title: { textAlign: 'center' },
  subtitle: { textAlign: 'center', marginBottom: 12 },
  panel: {
    alignSelf: 'stretch',
    borderRadius: Spacing.four,
    padding: Spacing.three,
    gap: 12,
  },
  panelTitle: { fontSize: 20, fontWeight: '700' },
  inputRow: { flexDirection: 'row', gap: 8, alignItems: 'center' },
  input: {
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 16,
  },
  button: {
    borderRadius: 10,
    paddingHorizontal: 16,
    paddingVertical: 11,
    alignItems: 'center',
  },
  fullButton: { alignSelf: 'stretch' },
  buttonText: { fontSize: 16, fontWeight: '600' },
  roomRow: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  roomName: { fontSize: 16, fontWeight: '600' },
  roomMeta: { fontSize: 13, marginTop: 2 },
  chevron: { fontSize: 26, marginLeft: 8 },
  back: { fontSize: 16, fontWeight: '600' },
  empty: { textAlign: 'center', paddingVertical: 12 },
  error: { fontSize: 14 },
  notice: { fontSize: 14, fontWeight: '600' },
});
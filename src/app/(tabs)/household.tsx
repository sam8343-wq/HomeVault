import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import {
    Alert,
    KeyboardAvoidingView,
    Platform,
    Pressable,
    RefreshControl,
    ScrollView,
    StyleSheet,
    Text,
    TextInput,
    useColorScheme,
    View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { HouseholdSwitcher } from '@/components/household-switcher';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { BottomTabInset, MaxContentWidth, Spacing } from '@/constants/theme';
import { deleteItemPhoto } from '@/lib/item-photos';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/providers/auth-provider';

type Room = {
  id: string;
  name: string;
  items: { count: number }[] | null;
};

type Member = {
  user_id: string;
  display_name: string | null;
  email: string | null;
  role: string | null;
  joined_at: string | null;
};

type Message = { kind: 'error' | 'success'; text: string } | null;

export default function HouseholdScreen() {
  const dark = useColorScheme() === 'dark';
  const c = dark ? darkColors : lightColors;
  const { currentHousehold } = useAuth();
  const householdId = currentHousehold?.id;

  const [rooms, setRooms] = useState<Room[]>([]);
  const [members, setMembers] = useState<Member[]>([]);
  const [loadedFor, setLoadedFor] = useState<string | null>(null);
  const [currentUserId, setCurrentUserId] = useState<string | null>(null);
  const [roomsError, setRoomsError] = useState<string | null>(null);
  const [membersError, setMembersError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const [newRoom, setNewRoom] = useState('');
  const [savingRoom, setSavingRoom] = useState(false);
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState('');
  const [savingRename, setSavingRename] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [message, setMessage] = useState<Message>(null);

  const loaded = loadedFor === householdId;
  const shownRooms = loaded ? rooms : [];
  const shownMembers = loaded ? members : [];
  const loading = Boolean(householdId) && !loaded;

  const load = useCallback(async () => {
    if (!householdId) {
      setRooms([]);
      setMembers([]);
      setLoadedFor(null);
      return;
    }

    const [roomResult, memberResult, userResult] = await Promise.all([
      supabase
        .from('rooms')
        .select('id, name, items(count)')
        .eq('household_id', householdId)
        .order('name'),
      supabase.rpc('get_household_members', { p_household_id: householdId }),
      supabase.auth.getUser(),
    ]);

    setCurrentUserId(userResult.data.user?.id ?? null);
    setRoomsError(roomResult.error?.message ?? null);
    setMembersError(memberResult.error?.message ?? null);
    setRooms(roomResult.error ? [] : ((roomResult.data ?? []) as Room[]));
    setMembers(memberResult.error ? [] : ((memberResult.data ?? []) as Member[]));
    setLoadedFor(householdId);
  }, [householdId]);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load])
  );

  const onRefresh = async () => {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  };

  const fail = (text: string) => setMessage({ kind: 'error', text });

  // Add
  const addRoom = async () => {
    const name = newRoom.trim();
    if (!name || !householdId || savingRoom) return;
    if (shownRooms.some((room) => room.name.toLowerCase() === name.toLowerCase())) {
      fail(`You already have a room called "${name}".`);
      return;
    }

    setSavingRoom(true);
    setMessage(null);
    const { error } = await supabase.from('rooms').insert({ name, household_id: householdId });
    setSavingRoom(false);
    if (error) {
      fail(error.message);
      return;
    }
    setNewRoom('');
    setMessage({ kind: 'success', text: `Added ${name}.` });
    await load();
  };

  // Rename
  const startRename = (room: Room) => {
    setRenamingId(room.id);
    setRenameDraft(room.name);
    setMessage(null);
  };

  const cancelRename = () => {
    setRenamingId(null);
    setRenameDraft('');
  };

  const saveRename = async () => {
    if (!renamingId || savingRename) return;
    const name = renameDraft.trim();
    if (!name) {
      fail('Enter a room name.');
      return;
    }
    const current = shownRooms.find((room) => room.id === renamingId);
    if (current && current.name === name) {
      cancelRename();
      return;
    }
    if (shownRooms.some((room) => room.id !== renamingId && room.name.toLowerCase() === name.toLowerCase())) {
      fail(`You already have a room called "${name}".`);
      return;
    }

    setSavingRename(true);
    setMessage(null);
    const { data, error } = await supabase
      .from('rooms')
      .update({ name })
      .eq('id', renamingId)
      .select('id');
    setSavingRename(false);

    if (error) {
      fail(error.message);
      return;
    }
    if (!data?.length) {
      fail('Could not rename the room. You may not have permission to change it.');
      return;
    }
    cancelRename();
    setMessage({ kind: 'success', text: `Renamed to ${name}.` });
    await load();
  };

  // Delete
  const deleteRoom = async (room: Room) => {
    if (deletingId) return;
    setDeletingId(room.id);
    setMessage(null);

    const itemResult = await supabase
      .from('items')
      .delete()
      .eq('room_id', room.id)
      .select('id, photo_path');
    if (itemResult.error) {
      setDeletingId(null);
      fail(`Could not delete the items in ${room.name}: ${itemResult.error.message}`);
      return;
    }

    const roomResult = await supabase.from('rooms').delete().eq('id', room.id).select('id');
    if (roomResult.error || !roomResult.data?.length) {
      setDeletingId(null);
      fail(
        `Could not delete ${room.name}${roomResult.error ? `: ${roomResult.error.message}` : '. You may not have permission.'}`
      );
      await load();
      return;
    }

    // Remove stored photos only for items that were actually deleted.
    const photoPaths = (itemResult.data ?? [])
      .map((row) => row.photo_path)
      .filter((path): path is string => Boolean(path));
    await Promise.allSettled(photoPaths.map((path) => deleteItemPhoto(path)));

    setDeletingId(null);
    if (renamingId === room.id) cancelRename();
    setMessage({ kind: 'success', text: `Deleted ${room.name}.` });
    await load();
  };

  const confirmDeleteRoom = (room: Room) => {
    const count = room.items?.[0]?.count ?? 0;
    const detail =
      count > 0
        ? `This also deletes its ${count} ${count === 1 ? 'item' : 'items'} and their photos for everyone in the household. This cannot be undone.`
        : 'This cannot be undone.';
    Alert.alert(`Delete ${room.name}?`, detail, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Delete room', style: 'destructive', onPress: () => void deleteRoom(room) },
    ]);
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
            refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
          >
            <ThemedText type="title" style={styles.title}>
              Household
            </ThemedText>
            <HouseholdSwitcher colors={c} />

            {/* Members */}
            <ThemedView type="backgroundElement" style={styles.panel}>
              <ThemedText style={styles.panelTitle}>
                Members{shownMembers.length > 0 ? ` (${shownMembers.length})` : ''}
              </ThemedText>

              {loading && <Text style={[styles.helper, { color: c.muted }]}>Loading…</Text>}
              {membersError && (
                <Text style={[styles.message, { color: c.error }]}>
                  Could not load members: {membersError}
                </Text>
              )}
              {loaded && !membersError && shownMembers.length === 0 && (
                <Text style={[styles.helper, { color: c.muted }]}>No members found.</Text>
              )}

              {shownMembers.map((member) => (
                <MemberRow
                  key={member.user_id}
                  member={member}
                  isYou={member.user_id === currentUserId}
                  colors={c}
                />
              ))}
            </ThemedView>

            {/* Rooms */}
            <ThemedView type="backgroundElement" style={styles.panel}>
              <ThemedText style={styles.panelTitle}>Rooms</ThemedText>

              <View style={styles.inputRow}>
                <TextInput
                  value={newRoom}
                  onChangeText={setNewRoom}
                  placeholder="New room, e.g. Garage"
                  placeholderTextColor={c.muted}
                  onSubmitEditing={addRoom}
                  returnKeyType="done"
                  maxLength={100}
                  style={[inputStyle, styles.flex]}
                />
                <Pressable
                  onPress={addRoom}
                  disabled={savingRoom || !newRoom.trim() || !householdId}
                  accessibilityRole="button"
                  style={[
                    styles.button,
                    {
                      backgroundColor: c.accent,
                      opacity: savingRoom || !newRoom.trim() || !householdId ? 0.5 : 1,
                    },
                  ]}
                >
                  <Text style={[styles.buttonText, { color: c.onAccent }]}>
                    {savingRoom ? 'Adding…' : 'Add room'}
                  </Text>
                </Pressable>
              </View>

              {roomsError && (
                <Text style={[styles.message, { color: c.error }]}>Could not load rooms: {roomsError}</Text>
              )}
              {loaded && !roomsError && shownRooms.length === 0 && (
                <Text style={[styles.helper, { color: c.muted }]}>
                  No rooms yet. Add the first room for this household.
                </Text>
              )}

              {shownRooms.map((room) => {
                const count = room.items?.[0]?.count ?? 0;

                if (renamingId === room.id) {
                  return (
                    <View
                      key={room.id}
                      style={[styles.roomCard, styles.editCard, { backgroundColor: c.field, borderColor: c.border }]}
                    >
                      <Text style={[styles.fieldLabel, { color: c.text }]}>Room name</Text>
                      <TextInput
                        value={renameDraft}
                        onChangeText={setRenameDraft}
                        onSubmitEditing={saveRename}
                        returnKeyType="done"
                        autoFocus
                        maxLength={100}
                        placeholder="Room name"
                        placeholderTextColor={c.muted}
                        style={inputStyle}
                      />
                      <View style={styles.buttonRow}>
                        <Pressable
                          onPress={cancelRename}
                          accessibilityRole="button"
                          style={[styles.button, styles.flex, { borderColor: c.border }]}
                        >
                          <Text style={[styles.buttonText, { color: c.text }]}>Cancel</Text>
                        </Pressable>
                        <Pressable
                          onPress={saveRename}
                          disabled={savingRename || !renameDraft.trim()}
                          accessibilityRole="button"
                          style={[
                            styles.button,
                            styles.flex,
                            {
                              backgroundColor: c.accent,
                              borderColor: c.accent,
                              opacity: savingRename || !renameDraft.trim() ? 0.5 : 1,
                            },
                          ]}
                        >
                          <Text style={[styles.buttonText, { color: c.onAccent }]}>
                            {savingRename ? 'Saving…' : 'Save'}
                          </Text>
                        </Pressable>
                      </View>
                    </View>
                  );
                }

                return (
                  <View
                    key={room.id}
                    style={[
                      styles.roomCard,
                      styles.roomRow,
                      {
                        backgroundColor: c.field,
                        borderColor: c.border,
                        opacity: deletingId === room.id ? 0.5 : 1,
                      },
                    ]}
                  >
                    <View style={styles.flex}>
                      <Text style={[styles.roomName, { color: c.text }]} numberOfLines={1}>
                        {room.name}
                      </Text>
                      <Text style={[styles.roomMeta, { color: c.muted }]}>
                        {count} {count === 1 ? 'item' : 'items'}
                      </Text>
                    </View>
                    <Pressable
                      onPress={() => startRename(room)}
                      disabled={deletingId !== null}
                      hitSlop={8}
                      accessibilityRole="button"
                      accessibilityLabel={`Rename ${room.name}`}
                    >
                      <Text style={[styles.link, { color: c.accent }]}>Rename</Text>
                    </Pressable>
                    <Pressable
                      onPress={() => confirmDeleteRoom(room)}
                      disabled={deletingId !== null}
                      hitSlop={8}
                      accessibilityRole="button"
                      accessibilityLabel={`Delete ${room.name}`}
                    >
                      <Text style={[styles.link, { color: c.error }]}>
                        {deletingId === room.id ? 'Deleting…' : 'Delete'}
                      </Text>
                    </Pressable>
                  </View>
                );
              })}

              {message && (
                <Text style={[styles.message, { color: message.kind === 'error' ? c.error : c.success }]}>
                  {message.text}
                </Text>
              )}
            </ThemedView>
          </ScrollView>
        </KeyboardAvoidingView>
      </SafeAreaView>
    </ThemedView>
  );
}

type Colors = typeof lightColors;

function capitalize(value: string) {
  return value.charAt(0).toUpperCase() + value.slice(1);
}

function MemberRow({ member, isYou, colors }: { member: Member; isYou: boolean; colors: Colors }) {
  const name = member.display_name?.trim() || member.email?.split('@')[0] || 'Member';
  const joined = member.joined_at ? new Date(member.joined_at) : null;
  const joinedText =
    joined && !Number.isNaN(joined.getTime())
      ? `Joined ${joined.toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' })}`
      : null;

  return (
    <View style={[styles.roomCard, styles.roomRow, { backgroundColor: colors.field, borderColor: colors.border }]}>
      <View style={[styles.avatar, { backgroundColor: colors.accent }]}>
        <Text style={[styles.avatarText, { color: colors.onAccent }]}>{name.charAt(0).toUpperCase()}</Text>
      </View>
      <View style={styles.flex}>
        <Text style={[styles.roomName, { color: colors.text }]} numberOfLines={1}>
          {name}
          {isYou ? ' (you)' : ''}
        </Text>
        {member.email ? (
          <Text style={[styles.roomMeta, { color: colors.muted }]} numberOfLines={1}>
            {member.email}
          </Text>
        ) : null}
        {joinedText ? <Text style={[styles.roomMeta, { color: colors.muted }]}>{joinedText}</Text> : null}
      </View>
      {member.role ? (
        <View style={[styles.badge, { borderColor: colors.border }]}>
          <Text style={[styles.badgeText, { color: colors.text }]}>{capitalize(member.role)}</Text>
        </View>
      ) : null}
    </View>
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
  scroll: { flexGrow: 1, gap: 16, paddingVertical: 16 },
  title: { textAlign: 'center' },
  panel: { alignSelf: 'stretch', borderRadius: Spacing.four, padding: Spacing.three, gap: 12 },
  panelTitle: { fontSize: 20, fontWeight: '700' },
  helper: { fontSize: 14, lineHeight: 20 },
  message: { fontSize: 14, lineHeight: 20 },
  inputRow: { flexDirection: 'row', gap: 8, alignItems: 'center' },
  input: { borderWidth: 1, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 10, fontSize: 16 },
  button: {
    borderWidth: 1,
    borderColor: 'transparent',
    borderRadius: 10,
    paddingHorizontal: 16,
    paddingVertical: 11,
    alignItems: 'center',
  },
  buttonText: { fontSize: 16, fontWeight: '600' },
  buttonRow: { flexDirection: 'row', gap: 8 },
  fieldLabel: { fontSize: 14, fontWeight: '600' },
  roomCard: { borderWidth: 1, borderRadius: 12, paddingHorizontal: 14, paddingVertical: 12 },
  roomRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  editCard: { gap: 10 },
  roomName: { fontSize: 16, fontWeight: '600' },
  roomMeta: { fontSize: 13, marginTop: 2 },
  link: { fontSize: 15, fontWeight: '600' },
  avatar: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  avatarText: { fontSize: 18, fontWeight: '700' },
  badge: { borderWidth: 1, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 4 },
  badgeText: { fontSize: 13 },
});

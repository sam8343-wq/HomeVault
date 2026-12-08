import { useCallback, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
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
import { ItemDetailModal, type ItemSummary } from '@/components/item-detail-modal';
import { fetchHouseholdInventory } from '@/lib/household-inventory';
import { useAuth } from '@/providers/auth-provider';
import { useFocusEffect } from 'expo-router';
import Fuse from 'fuse.js';

type EmbeddedName = { name: string } | { name: string }[] | null;

type Item = {
  id: string;
  name: string;
  category: EmbeddedName;
  room: EmbeddedName;
  quantity: number;
  created_at: string;
};

type Category = {
  id: string;
  name: string;
};

type SortKey = 'name' | 'quantity' | 'created_at';

const SORT_OPTIONS: { key: SortKey; label: string }[] = [
  { key: 'name', label: 'Name' },
  { key: 'quantity', label: 'Quantity' },
  { key: 'created_at', label: 'Date added' },
];

export default function InventoryScreen() {
  const dark = useColorScheme() === 'dark';
  const c = dark ? darkColors : lightColors;
  const { currentHousehold } = useAuth();
  const householdId = currentHousehold?.id;

  const [items, setItems] = useState<Item[]>([]);
  const [availableCategories, setAvailableCategories] = useState<Category[]>([]);
  const [loadedForHouseholdId, setLoadedForHouseholdId] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState<string | null>(null);
  const [sortKey, setSortKey] = useState<SortKey>('name');
  const [ascending, setAscending] = useState(true);
  const [selectedItem, setSelectedItem] = useState<ItemSummary | null>(null);
  const [detailVisible, setDetailVisible] = useState(false);

  useFocusEffect(
  useCallback(() => {
    if (!householdId) return;
    let active = true;

    void fetchHouseholdInventory(householdId).then((result) => {
      if (!active) return;
      setItems(result.items);
      setAvailableCategories(result.categories);
      setLoadedForHouseholdId(householdId);
      setError(result.error);
    });

    return () => {
      active = false;
    };
  }, [householdId])
);

  const onRefresh = async () => {
    if (!householdId) return;
    setRefreshing(true);
    const result = await fetchHouseholdInventory(householdId);
    setItems(result.items);
    setAvailableCategories(result.categories);
    setLoadedForHouseholdId(householdId);
    setError(result.error);
    setRefreshing(false);
  };

  const householdItems = useMemo(
    () => (loadedForHouseholdId === householdId ? items : []),
    [loadedForHouseholdId, householdId, items]
  );
  const householdCategories = useMemo(
    () => (loadedForHouseholdId === householdId ? availableCategories : []),
    [loadedForHouseholdId, householdId, availableCategories]
  );
  const loading = Boolean(householdId) && loadedForHouseholdId !== householdId;
  const selectedCategory = householdCategories.some((option) => option.name === category) ? category : null;

  const searchableItems = useMemo(
    () =>
      householdItems.map((item) => ({
        item,
        name: item.name,
        categoryName: relationName(item.category) ?? '',
        roomName: relationName(item.room) ?? '',
      })),
    [householdItems]
  );

  const fuse = useMemo(
    () =>
      new Fuse(searchableItems, {
        keys: [
          { name: 'name', weight: 3 },
          { name: 'categoryName', weight: 2 },
          { name: 'roomName', weight: 1 },
        ],
        threshold: 0.35,
        ignoreLocation: true,
        minMatchCharLength: 2,
        useTokenSearch: true,
      }),
    [searchableItems]
  );

  const visible = useMemo(() => {
        const q = search.trim();
    const searchMatches = q
      ? fuse.search(q).map(({ item }) => item.item)
      : householdItems;

    const filtered = searchMatches.filter(
      (item) =>
        !selectedCategory ||
        relationName(item.category) === selectedCategory
    );

    return filtered.sort((a, b) => {
      const cmp =
        sortKey === 'quantity'
          ? a.quantity - b.quantity
          : String(a[sortKey] ?? '').localeCompare(String(b[sortKey] ?? ''));
      return ascending ? cmp : -cmp;
    });
  }, [householdItems, search, selectedCategory, sortKey, ascending]);
  const onPressSort = (key: SortKey) => {
    if (key === sortKey) {
      setAscending((previous) => !previous);
    } else {
      setSortKey(key);
      setAscending(true);
    }
  };
  const openItem = (item: Item) => {
  setSelectedItem({
    id: item.id,
    name: item.name,
    quantity: item.quantity,
    created_at: item.created_at,
    category: relationName(item.category),
    room: relationName(item.room),
  });
  setDetailVisible(true);
  };

  if (loading) {
    return (
      <View style={[styles.center, { backgroundColor: c.background }]}>
        <ActivityIndicator />
      </View>
    );
  }

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: c.background }]}>
      <Text style={[styles.title, { color: c.text }]}>Inventory</Text>
      <HouseholdSwitcher colors={c} />

      <TextInput
        value={search}
        onChangeText={setSearch}
        placeholder="Search items, categories, or rooms"
        placeholderTextColor={c.muted}
        autoCorrect={false}
        clearButtonMode="while-editing"
        style={[styles.search, { color: c.text, borderColor: c.border, backgroundColor: c.card }]}
      />

      <View style={styles.row}>
        <ScrollView horizontal showsHorizontalScrollIndicator={false}>
          <Chip label="All" active={category === null} onPress={() => setCategory(null)} colors={c} />
          {householdCategories.map((option) => (
            <Chip
              key={option.id}
              label={option.name}
              active={category === option.name}
              onPress={() => setCategory(option.name === category ? null : option.name)}
              colors={c}
            />
          ))}
        </ScrollView>
      </View>

      <View style={styles.row}>
        <ScrollView horizontal showsHorizontalScrollIndicator={false}>
          {SORT_OPTIONS.map((option) => {
            const active = option.key === sortKey;
            const arrow = active ? (ascending ? ' ↑' : ' ↓') : '';
            return (
              <Chip
                key={option.key}
                label={`${option.label}${arrow}`}
                active={active}
                onPress={() => onPressSort(option.key)}
                colors={c}
              />
            );
          })}
        </ScrollView>
      </View>

      {error && <Text style={[styles.error, { color: c.error }]}>Could not load items: {error}</Text>}

      <FlatList
        data={visible}
        keyExtractor={(item) => item.id}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
        contentContainerStyle={styles.list}
        ListEmptyComponent={
          <Text style={[styles.empty, { color: c.muted }]}>
            {householdItems.length === 0 ? 'No items yet.' : 'No items match your search or filter.'}
          </Text>
        }
        renderItem={({ item }) => (
          <Pressable
            onPress={() => openItem(item)}
            accessibilityRole="button"
            accessibilityLabel={`View details for ${item.name}`}
            style={({ pressed }) => [
              styles.card,
              { backgroundColor: c.card, borderColor: c.border, opacity: pressed ? 0.7 : 1 },
          ]}
          >
            <View style={styles.cardMain}>
              <Text style={[styles.itemName, { color: c.text }]}>{item.name}</Text>
              <Text style={[styles.itemMeta, { color: c.muted }]}>
                {[relationName(item.category), relationName(item.room)].filter(Boolean).join(' · ')}
              </Text>
            </View>
            <Text style={[styles.qty, { color: c.text }]}>{item.quantity}</Text>
          </Pressable>
        )}
      />
      <ItemDetailModal
        key={selectedItem?.id}
        item={selectedItem}
        visible={detailVisible}
        onClose={() => setDetailVisible(false)}
        onDeleted={(deletedId) => {
          setItems((current) => current.filter((entry) => entry.id !== deletedId));
          setDetailVisible(false);
          setSelectedItem(null);
        }}
        colors={c}
      />
    </SafeAreaView>
  );
}

function relationName(value: EmbeddedName) {
  return Array.isArray(value) ? value[0]?.name : value?.name;
}

function Chip({
  label,
  active,
  onPress,
  colors,
}: {
  label: string;
  active: boolean;
  onPress: () => void;
  colors: typeof lightColors;
}) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityState={{ selected: active }}
      style={[
        styles.chip,
        { backgroundColor: active ? colors.accent : colors.card, borderColor: active ? colors.accent : colors.border },
      ]}
    >
      <Text style={{ color: active ? colors.onAccent : colors.text }}>{label}</Text>
    </Pressable>
  );
}

const lightColors = {
  field: '#f4f5f7',
  background: '#ffffff',
  card: '#f4f5f7',
  border: '#d9dce1',
  text: '#15181d',
  muted: '#6b7280',
  accent: '#1f4fd8',
  onAccent: '#ffffff',
  error: '#b42318',
};

const darkColors = {
  field: '#1b1e24',
  background: '#101216',
  card: '#1b1e24',
  border: '#2c3038',
  text: '#f2f3f5',
  muted: '#9aa1ad',
  accent: '#6d93ff',
  onAccent: '#0b1020',
  error: '#ff8a80',
};

const styles = StyleSheet.create({
  screen: { flex: 1, paddingHorizontal: 16 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  title: { fontSize: 28, fontWeight: '700', marginTop: 8, marginBottom: 4 },
  search: { borderWidth: 1, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 10, fontSize: 16, marginBottom: 12 },
  row: { marginBottom: 10 },
  chip: { borderWidth: 1, borderRadius: 999, paddingHorizontal: 14, paddingVertical: 7, marginRight: 8 },
  list: { paddingBottom: 24, paddingTop: 4 },
  card: { flexDirection: 'row', alignItems: 'center', borderWidth: 1, borderRadius: 12, padding: 14, marginBottom: 10 },
  cardMain: { flex: 1 },
  itemName: { fontSize: 16, fontWeight: '600' },
  itemMeta: { fontSize: 13, marginTop: 3 },
  qty: { fontSize: 20, fontWeight: '700', marginLeft: 12 },
  empty: { textAlign: 'center', marginTop: 40, fontSize: 15 },
  error: { marginBottom: 8 },
});
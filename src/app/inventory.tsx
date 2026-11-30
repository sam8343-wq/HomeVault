import { useCallback, useEffect, useMemo, useState } from 'react';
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

// If your export in src/lib/supabase.ts is a default export, use:
//   import supabase from '../lib/supabase';
import { supabase } from '../lib/supabase';

// ---------------------------------------------------------------------------
// CHANGE THESE to match your real table. Find them in the Supabase dashboard
// under Table Editor, or run:  git grep -n "supabase.from"
// ---------------------------------------------------------------------------
const TABLE = 'items';

type Item = {
  id: string | number;
  name: string;
  category: string | null;
  quantity: number | null;
  created_at: string;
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

  const [items, setItems] = useState<Item[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [search, setSearch] = useState('');
  const [category, setCategory] = useState<string | null>(null);
  const [sortKey, setSortKey] = useState<SortKey>('name');
  const [ascending, setAscending] = useState(true);

  const loadItems = useCallback(async () => {
    const { data, error } = await supabase.from(TABLE).select('*');
    if (error) {
      setError(error.message);
    } else {
      setItems((data ?? []) as Item[]);
      setError(null);
    }
  }, []);

  useEffect(() => {
    loadItems().finally(() => setLoading(false));
  }, [loadItems]);

  const onRefresh = async () => {
    setRefreshing(true);
    await loadItems();
    setRefreshing(false);
  };

  const categories = useMemo(
    () =>
      Array.from(
        new Set(items.map((i) => i.category).filter((x): x is string => !!x))
      ).sort(),
    [items]
  );

  const visible = useMemo(() => {
    const q = search.trim().toLowerCase();

    const filtered = items.filter(
      (i) =>
        (!category || i.category === category) &&
        (!q || (i.name ?? '').toLowerCase().includes(q))
    );

    return filtered.sort((a, b) => {
      const cmp =
        sortKey === 'quantity'
          ? (a.quantity ?? 0) - (b.quantity ?? 0)
          : String(a[sortKey] ?? '').localeCompare(String(b[sortKey] ?? ''));
      return ascending ? cmp : -cmp;
    });
  }, [items, search, category, sortKey, ascending]);

  const onPressSort = (key: SortKey) => {
    if (key === sortKey) {
      setAscending((prev) => !prev);
    } else {
      setSortKey(key);
      setAscending(true);
    }
  };

  if (loading) {
    return (
      <View style={[styles.center, { backgroundColor: c.bg }]}>
        <ActivityIndicator />
      </View>
    );
  }

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: c.bg }]}>
      <Text style={[styles.title, { color: c.text }]}>Inventory</Text>

      <TextInput
        value={search}
        onChangeText={setSearch}
        placeholder="Search by name"
        placeholderTextColor={c.muted}
        autoCorrect={false}
        clearButtonMode="while-editing"
        style={[
          styles.search,
          { color: c.text, borderColor: c.border, backgroundColor: c.card },
        ]}
      />

      {/* Category filter */}
      <View style={styles.row}>
        <ScrollView horizontal showsHorizontalScrollIndicator={false}>
          <Chip
            label="All"
            active={category === null}
            onPress={() => setCategory(null)}
            colors={c}
          />
          {categories.map((cat) => (
            <Chip
              key={cat}
              label={cat}
              active={category === cat}
              onPress={() => setCategory(cat === category ? null : cat)}
              colors={c}
            />
          ))}
        </ScrollView>
      </View>

      {/* Sort controls: tap the active one again to flip direction */}
      <View style={styles.row}>
        <ScrollView horizontal showsHorizontalScrollIndicator={false}>
          {SORT_OPTIONS.map((opt) => {
            const active = opt.key === sortKey;
            const arrow = active ? (ascending ? ' ↑' : ' ↓') : '';
            return (
              <Chip
                key={opt.key}
                label={`${opt.label}${arrow}`}
                active={active}
                onPress={() => onPressSort(opt.key)}
                colors={c}
              />
            );
          })}
        </ScrollView>
      </View>

      {error && (
        <Text style={[styles.error, { color: c.error }]}>
          Could not load items: {error}
        </Text>
      )}

      <FlatList
        data={visible}
        keyExtractor={(item) => String(item.id)}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={onRefresh} />
        }
        contentContainerStyle={styles.list}
        ListEmptyComponent={
          <Text style={[styles.empty, { color: c.muted }]}>
            {items.length === 0
              ? 'No items yet.'
              : 'No items match your search or filter.'}
          </Text>
        }
        renderItem={({ item }) => (
          <View
            style={[
              styles.card,
              { backgroundColor: c.card, borderColor: c.border },
            ]}
          >
            <View style={styles.cardMain}>
              <Text style={[styles.itemName, { color: c.text }]}>
                {item.name}
              </Text>
              {item.category ? (
                <Text style={[styles.itemMeta, { color: c.muted }]}>
                  {item.category}
                </Text>
              ) : null}
            </View>
            <Text style={[styles.qty, { color: c.text }]}>
              {item.quantity ?? 0}
            </Text>
          </View>
        )}
      />
    </SafeAreaView>
  );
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
      style={[
        styles.chip,
        {
          backgroundColor: active ? colors.accent : colors.card,
          borderColor: active ? colors.accent : colors.border,
        },
      ]}
    >
      <Text style={{ color: active ? colors.onAccent : colors.text }}>
        {label}
      </Text>
    </Pressable>
  );
}

const lightColors = {
  bg: '#ffffff',
  card: '#f4f5f7',
  border: '#d9dce1',
  text: '#15181d',
  muted: '#6b7280',
  accent: '#1f4fd8',
  onAccent: '#ffffff',
  error: '#b42318',
};

const darkColors = {
  bg: '#101216',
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
  title: { fontSize: 28, fontWeight: '700', marginTop: 8, marginBottom: 12 },
  search: {
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 16,
    marginBottom: 12,
  },
  row: { marginBottom: 10 },
  chip: {
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 14,
    paddingVertical: 7,
    marginRight: 8,
  },
  list: { paddingBottom: 24, paddingTop: 4 },
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderRadius: 12,
    padding: 14,
    marginBottom: 10,
  },
  cardMain: { flex: 1 },
  itemName: { fontSize: 16, fontWeight: '600' },
  itemMeta: { fontSize: 13, marginTop: 2 },
  qty: { fontSize: 20, fontWeight: '700', marginLeft: 12 },
  empty: { textAlign: 'center', marginTop: 40, fontSize: 15 },
  error: { marginBottom: 8 },
});
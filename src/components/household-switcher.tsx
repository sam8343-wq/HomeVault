import { router } from 'expo-router';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { useAuth } from '@/providers/auth-provider';

type Palette = {
  field: string;
  border: string;
  text: string;
  muted: string;
  accent: string;
  onAccent: string;
};

export function HouseholdSwitcher({ colors }: { colors: Palette }) {
  const { households, currentHousehold, selectHousehold } = useAuth();

  return (
    <View style={styles.container}>
      <View style={styles.headingRow}>
        <View style={styles.details}>
          <Text style={[styles.name, { color: colors.text }]}>
            {currentHousehold?.name ?? 'Loading household…'}
          </Text>
          {currentHousehold && (
            <Text selectable style={[styles.invite, { color: colors.muted }]}>
              Invite code: {currentHousehold.join_code}
            </Text>
          )}
        </View>
        <Pressable
          onPress={() => router.push('/households')}
          style={[styles.manageButton, { borderColor: colors.border, backgroundColor: colors.field }]}
        >
          <Text style={{ color: colors.accent, fontWeight: '600' }}>Manage</Text>
        </Pressable>
      </View>

      {households.length > 1 && (
        <ScrollView horizontal showsHorizontalScrollIndicator={false}>
          <View style={styles.householdRow}>
            {households.map((household) => {
              const active = household.id === currentHousehold?.id;
              return (
                <Pressable
                  key={household.id}
                  onPress={() => selectHousehold(household.id)}
                  style={[
                    styles.householdChip,
                    {
                      backgroundColor: active ? colors.accent : colors.field,
                      borderColor: active ? colors.accent : colors.border,
                    },
                  ]}
                >
                  <Text style={{ color: active ? colors.onAccent : colors.text, fontWeight: '600' }}>
                    {household.name}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </ScrollView>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { alignSelf: 'stretch', gap: 8, marginVertical: 8 },
  headingRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  details: { flex: 1, gap: 3 },
  name: { fontSize: 16, fontWeight: '700' },
  invite: { fontSize: 12 },
  manageButton: { paddingHorizontal: 12, paddingVertical: 8, borderWidth: 1, borderRadius: 9 },
  householdRow: { flexDirection: 'row', gap: 8 },
  householdChip: { paddingHorizontal: 12, paddingVertical: 8, borderWidth: 1, borderRadius: 999 },
});
